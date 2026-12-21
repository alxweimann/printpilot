"""Equal-panel offset folding models. Fold simulation uses physical layer order,
not hard-coded pagination tables. Final sequence is read after cutting open
non-binding edges. Machine-specific folding/trim allowances are not certified.
"""
import csv
from decimal import Decimal as D
from pathlib import Path
from pypdf import PdfReader
from inspection import inspect_pdf
from correction import ensure_supported,is_proven_blank
from pdf_color import metadata_actions
from geometry import mm_to_pt,pt_to_mm
from bleed import check_artwork,rect,strings,display_to_pdf
from impose import EPS,normalize,page_geometry,placement,source_record,validate_positions,transformed
from booklet import component_geometry,transform_spread
from impose_marks import reflect_box,reflect_line,mark_plan,reflected_marks,line_bounds,contained,intersection

# axis, crease coordinate in original grid, moving side (-1 low/+1 high), over?
PRESETS={
 '4_parallel':(2,1,[('x',1,-1,False)]),
 '8_parallel':(4,1,[('x',2,-1,False),('x',3,-1,False)]),
 '8_cross':(2,2,[('x',1,-1,False),('y',1,-1,False)]),
 '12_zigzag_cross':(3,2,[('x',1,-1,False),('x',2,1,True),('y',1,-1,False)]),
 '12_roll_cross':(3,2,[('x',1,-1,True),('x',2,1,True),('y',1,-1,False)]),
 '16_combined':(4,2,[('x',2,-1,False),('x',3,-1,False),('y',1,-1,False)]),
 '24_zigzag_cross':(3,4,[('x',1,-1,False),('x',2,1,True),('y',2,-1,False),('y',3,-1,False)]),
 '24_roll_cross':(3,4,[('x',1,-1,True),('x',2,1,True),('y',2,-1,False),('y',3,-1,False)]),
 '32_combined':(4,4,[('x',2,-1,False),('x',3,-1,False),('y',2,-1,False),('y',3,-1,False)]),
}

def simulate(cols,rows,steps):
    # Cell values are bottom-to-top layers: original coordinates, face up,
    # and sign of original vertical direction in folded coordinates.
    grid={(x,y):[(x,y,'front',1)] for y in range(rows) for x in range(cols)}
    for axis,crease,side,over in steps:
        a=0 if axis=='x' else 1
        moving={p:s for p,s in grid.items() if (p[a]<crease)==(side<0)}
        fixed={p:s for p,s in grid.items() if p not in moving}
        if not moving or not fixed:raise ValueError('empty fold flap')
        for p,stack in moving.items():
            dest=list(p);dest[a]=2*crease-1-p[a];dest=tuple(dest)
            if dest not in fixed:raise ValueError('fold flap projects outside stationary panels')
            flipped=[(x,y,'back' if f=='front' else 'front',-sy if a==1 else sy) for x,y,f,sy in reversed(stack)]
            fixed[dest]=fixed[dest]+flipped if over else flipped+fixed[dest]
        grid=fixed
    if len(grid)!=1:raise ValueError('fold model does not end at one panel')
    stack=next(iter(grid.values()))
    if len(stack)!=cols*rows or len({(x,y) for x,y,_,_ in stack})!=cols*rows:raise ValueError('fold model lost panels')
    order=[]
    for x,y,face,sy in reversed(stack):
        order.extend([(x,y,face,0 if sy==1 else 180),(x,y,'back' if face=='front' else 'front',0 if sy==1 else 180)])
    return order

def normalize_options(o):
    required={'mode','preset','start_page','end_page','sheet_mm','margins_mm','bleed_mm','gap_mm','rotation','turn'}
    allowed=required|{'padding','quantity','grid','limit','metadata_policy','marks','back_offset_mm','sheet_grain'}
    if not isinstance(o,dict) or not required<=o.keys() or set(o)-allowed or o['mode']!='fold_signature' or o['preset'] not in PRESETS:raise ValueError('invalid fold signature settings')
    first,last=o['start_page'],o['end_page'];qty=o.get('quantity',1);pad=o.get('padding','end')
    if type(first) is not int or type(last) is not int or not 1<=first<=last or type(qty) is not int or not 1<=qty<=1000000 or pad not in ('end','reject'):raise ValueError('invalid signature range, quantity or padding')
    base=normalize({**{k:v for k,v in o.items() if k not in ('mode','preset','start_page','end_page','quantity','padding')},'page':1,'back_page':2})
    return {**{k:v for k,v in base.items() if k not in ('page','back_page','duplex_layout','product_grain')},'mode':'fold_signature','preset':o['preset'],'start_page':first,'end_page':last,'quantity':qty,'padding':pad}

def edge_clip(report,g,edges,rotation):
    if rotation==180:edges=(edges[2],edges[3],edges[0],edges[1])
    wanted=[mm_to_pt(v)/g['unit'] for v in display_to_pdf(edges,g['rotation'])]
    trim=g['trim'];boxes=report['pages'][g['page']-1]['boxes']
    if any(wanted) and boxes['BleedBox']['source']!='defined':raise ValueError('explicit outer bleed required')
    avail=rect(boxes['BleedBox']['coordinates_pdf']) if any(wanted) else trim
    crop=rect(boxes['CropBox']['coordinates_pdf'])
    avail=(max(avail[0],crop[0]),max(avail[1],crop[1]),min(avail[2],crop[2]),min(avail[3],crop[3]))
    cap=(trim[0]-avail[0],trim[1]-avail[1],avail[2]-trim[2],avail[3]-trim[3])
    if any(pt_to_mm((v-a)*g['unit'])>EPS for v,a in zip(wanted,cap)):raise ValueError(f"page {g['page']}: insufficient outer bleed")
    l,b,r,t=(min(v,a) for v,a in zip(wanted,cap))
    return {**g,'clip':(trim[0]-l,trim[1]-b,trim[2]+r,trim[3]+t)}

def create_side(report,geos,o,comp,size,cols,rows,order,seq,index,face,output):
    tw,th=size;b=D(o['bleed_mm']);sw,sh=comp['spread_size'];w,h=map(D,comp['sheet_mm'])
    dx,dy=map(D,o['back_offset_mm']);turn=o['turn'];slots=[];placements=[];sources={};spreads=[];lines=[];outside=[]
    for copy,(x,y,r) in enumerate(comp['layout'],1):
        m=transform_spread(sw,sh,r,x,y);box=transformed((0,0,sw,sh),m)
        if face=='back':
            target=reflect_box(box,w,h,turn,(dx,dy));r=(-r)%360 if turn=='left_right' else (180-r)%360
            m=transform_spread(sw,sh,r,target[0],target[1]);box=transformed((0,0,sw,sh),m)
        spreads.append({'number':copy,'rotation':r,'trim_mm':strings(transformed((b,b,sw-b,sh-b),m)),'bleed_mm':strings(box)})
        def line(a,c,d,e):
            A,B,C,F,T,U=m
            return (A*a+C*c+T,B*a+F*c+U,A*d+C*e+T,B*d+F*e+U)
        length=D(o['marks']['length_mm']);gap=D(o['marks']['offset_mm'])
        for j in range(1,cols):
            z=b+j*tw;lines.append(strings(line(z,b,z,sh-b)));outside.extend([line(z,-gap-length,z,-gap),line(z,sh+gap,z,sh+gap+length)])
        for j in range(1,rows):
            z=b+j*th;lines.append(strings(line(b,z,sw-b,z)));outside.extend([line(-gap-length,z,-gap,z),line(sw+gap,z,sw+gap+length,z)])
        for logical,(cx,cy,f,local_r) in enumerate(order,1):
            if f!=face:continue
            source=seq[logical-1];cx=cx if face=='front' else cols-1-cx
            x0=b+cx*tw;y0=b+cy*th;trim=(x0,y0,x0+tw,y0+th)
            edges=(b if cx==0 else D(0),b if cy==rows-1 else D(0),b if cx==cols-1 else D(0),b if cy==0 else D(0))
            l,t,rr,bb=edges;clip=(x0-l,y0-bb,x0+tw+rr,y0+th+t)
            target=transformed(trim,m);outclip=transformed(clip,m)
            slot={'number':len(slots)+1,'copy':copy,'logical_page':(index-1)*len(order)+logical,'page':source,'column':cx+1,'row':cy+1,'rotation':(r+local_r)%360,'trim_mm':strings(target),'bleed_mm':strings(outclip)};slots.append(slot)
            if source is None:continue
            g=edge_clip(report,geos[source],edges,local_r)
            p=placement(g,slot['number'],slot['rotation'],target[0],target[1],align_trim=True)
            if any(abs(a-c)>EPS for a,c in zip(rect(p['bleed_mm']),outclip)):raise ValueError('fold panel geometry does not match clipping')
            p.update(trim_mm=slot['trim_mm'],bleed_mm=slot['bleed_mm'],output_clip_mm=slot['bleed_mm'],logical_page=slot['logical_page'],copy=copy);placements.append(p);sources[source]=source_record(g)
    validate_positions(spreads,comp['safe']);validate_positions(slots,comp['safe'])
    safe=comp['shared'] if face=='front' else comp['safe'];marks=mark_plan(spreads,safe,o['marks']);marks['fold_segments']=0
    bounds=[rect(p['bleed_mm']) for p in spreads]+[line_bounds(tuple(map(D,m['line_mm']))) for m in marks['segments']]
    if o['marks']['crop']:
        for line in outside:
            bound=line_bounds(line)
            if contained(safe,bound) and not any(intersection(bound,z) for z in bounds):
                marks['segments'].append({'kind':'fold','line_mm':strings(line)});marks['fold_segments']+=1;bounds.append(bound)
            else:marks['omitted_segments']+=1
    return {'side':face,'signature':index,'sheet_mm':comp['sheet_mm'],'margins_mm':comp['margins_mm'],'output_page':output,'print_count':comp['print_count'],'copies_per_sheet':comp['copies_per_sheet'],'page':next(iter(sources),None),'sources':list(sources.values()),'slots':slots,'placements':placements,'spreads':spreads,'fold_lines':lines,'marks':marks}

def make_plan(source,options):
    o=normalize_options(options);report=inspect_pdf(source)
    if o['end_page']>report['page_count']:raise ValueError('source page does not exist')
    cols,rows,steps=PRESETS[o['preset']];order=simulate(cols,rows,steps);n=len(order)
    seq=list(range(o['start_page'],o['end_page']+1));missing=(-len(seq))%n
    if missing and o['padding']=='reject':raise ValueError('incomplete signature; choose padding or another preset')
    seq.extend([None]*missing);geos={}
    with Path(source).open('rb') as f:
        reader=PdfReader(f,strict=True);ensure_supported(reader);meta=metadata_actions(reader,o['metadata_policy'])
        if set(reader.root_object)-{'/Type','/Pages','/OutputIntents','/Metadata','/Version','/Lang'}:raise ValueError('unsupported catalog features for imposition')
        for p in seq:
            if p is None:continue
            geos[p]=page_geometry(report,p,D(0))
            if not is_proven_blank(reader.pages[p-1]):check_artwork(reader.pages[p-1],reader,reserved_name=False)
    size=next(iter(geos.values()))['size']
    if min(size)<D('.1') or any(any(abs(a-b)>EPS for a,b in zip(g['size'],size)) for g in geos.values()):raise ValueError('matching displayed TrimBoxes required')
    comp=component_geometry(o,'signature',(size[0]*cols/2,size[1]*rows))
    if len(seq)*comp['copies_per_sheet']>20000:raise ValueError('signature exceeds 20,000 placement slots')
    sides=[]
    for i in range(0,len(seq),n):
        section=seq[i:i+n];idx=i//n+1
        a=create_side(report,geos,o,comp,size,cols,rows,order,section,idx,'front',len(sides)+1)
        b=create_side(report,geos,o,comp,size,cols,rows,order,section,idx,'back',len(sides)+2)
        b['marks']=reflected_marks(a['marks'],b['spreads'],comp['safe'],*map(D,comp['sheet_mm']),o['turn'],tuple(map(D,o['back_offset_mm'])))
        sides.extend([a,b])
    assigned=sorted((s['logical_page'],s['page']) for side in sides for s in side['slots'] if s['copy']==1)
    if assigned!=list(enumerate(seq,1)):raise ValueError('signature sequence allocation failed')
    sheets=len(seq)//n*comp['print_count'];util=(D(100)*size[0]*size[1]*cols*rows*comp['copies_per_sheet']/(D(comp['sheet_mm'][0])*D(comp['sheet_mm'][1]))).quantize(D('.01'))
    return {'version':1,'kind':'fold_signature','options':o,'source_sha256':report['source_sha256'],'metadata_changes':meta,'algorithm':'equal_panel_cut_open_fold_model','source_trim_mm':strings(size),'fold_grid':[cols,rows],'fold_steps':[{'axis':a,'crease':c,'moving':'low' if s<0 else 'high','over':over} for a,c,s,over in steps],'pages_per_signature':n,'signature_count':len(seq)//n,'logical_page_count':len(seq),'blank_pages_added':missing,'sheet_count':sheets,'output_page_count':len(sides),'placements':sides[0]['placements'],'count':comp['copies_per_sheet'],'trim_utilization_percent':str(util),'sequence_verified':True,'artwork_coverage_verified':False,'production_approved':False,'requires_explicit_approval':True,'limitations':['Equal panels; non-binding edges must be cut open.','No fold thickness, roll-fold width compensation, internal trim allowance or machine-specific certification. Use a physical folding dummy.'],'sides':sides}

def export_map(plan,path):
    with Path(path).open('x',encoding='utf-8-sig',newline='') as f:
        writer=csv.writer(f,delimiter=';');writer.writerow(['signature','side','output_pdf_page','copy','column','row','logical_page','source_page','rotation_deg','copies_per_press_sheet','print_count'])
        for s in plan['sides']:
            for p in s['slots']:writer.writerow([s['signature'],s['side'],s['output_page'],p['copy'],p['column'],p['row'],p['logical_page'],p['page'],p['rotation'],s['copies_per_sheet'],s['print_count']])
