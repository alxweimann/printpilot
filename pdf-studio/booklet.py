"""Left-bound saddle-stitch spreads with fold-aware clipping and independent components."""
import csv
from decimal import Decimal as D
from pathlib import Path
from pypdf import PdfReader,PdfWriter
from inspection import inspect_pdf,contains
from correction import ensure_supported,is_proven_blank
from pdf_color import metadata_actions
from geometry import mm_to_pt,pt_to_mm
from bleed import check_artwork,rect,strings,display_to_pdf
from impose import (EPS,normalize,values,linear,transformed,page_geometry,placement,source_record,validate_positions,packing)
from impose_marks import inset,reserve,reflect_box,mark_plan,reflected_marks,fold_marks

def normalize_options(o):
    required={'mode','start_page','end_page','sheet_mm','margins_mm','bleed_mm','gap_mm','rotation','turn'}
    allowed=required|{'padding','cover_pages','cover_sheet_mm','cover_margins_mm','cover_bleed_mm','cover_rotation','cover_grid','cover_limit','grid','limit','metadata_policy','marks','back_offset_mm','sheet_grain','cover_sheet_grain','grain_along_fold','creep','quantity','content_stock','cover_stock'}
    if not isinstance(o,dict) or not required<=o.keys() or set(o)-allowed or o['mode']!='booklet':raise ValueError('invalid booklet settings')
    first,last=o['start_page'],o['end_page']
    if type(first) is not int or type(last) is not int or not 1<=first<=last:raise ValueError('invalid booklet page range')
    cover=o.get('cover_pages')
    if cover is not None and (not isinstance(cover,list) or len(cover)!=4 or any(type(p) is not int or p<1 or first<=p<=last for p in cover) or len(set(cover))!=4):raise ValueError('cover requires four distinct pages outside the content range, ordered C1/C2/C3/C4')
    if cover is None and last-first+1<2:raise ValueError('self-cover booklet requires at least two source pages')
    if cover is None and any(k.startswith('cover_') for k in o):raise ValueError('separate cover pages required for cover settings')
    padding=o.get('padding','end' if cover else 'before_last')
    if padding not in ('end','before_last','before_last_two','reject'):raise ValueError('invalid blank padding policy')
    if padding=='before_last_two' and last-first+1<2:raise ValueError('at least two pages required for this padding policy')
    quantity=o.get('quantity',1)
    if type(quantity) is not int or not 1<=quantity<=1_000_000:raise ValueError('invalid booklet quantity')
    grain=o.get('grain_along_fold',False)
    if type(grain) is not bool:raise ValueError('invalid grain constraint')
    # Reuse the physical input validation from Step & Repeat.
    base={k:o[k] for k in ('sheet_mm','margins_mm','bleed_mm','gap_mm','rotation','turn','back_offset_mm','metadata_policy','marks','sheet_grain','grid','limit') if k in o};base.update(page=1,back_page=2)
    if grain:base['product_grain']='height'  # fold runs along displayed page height
    g=normalize(base)
    out={k:v for k,v in g.items() if k not in ('page','back_page','duplex_layout','product_grain')}
    out.update(mode='booklet',start_page=first,end_page=last,padding=padding,quantity=quantity,grain_along_fold=grain)
    for k in ('content_stock','cover_stock'):
        if k in o:
            v=o[k]
            if not isinstance(v,str) or len(v)>100 or any(ord(c)<32 for c in v):raise ValueError('invalid stock label')
            out[k]=v
    if cover:
        cb={**base,'sheet_mm':o.get('cover_sheet_mm',g['sheet_mm']),'margins_mm':o.get('cover_margins_mm',g['margins_mm']),'bleed_mm':o.get('cover_bleed_mm',g['bleed_mm']),'rotation':o.get('cover_rotation','auto'),'sheet_grain':o.get('cover_sheet_grain',g['sheet_grain'])}
        cb.pop('grid',None);cb.pop('limit',None)
        if 'cover_grid' in o:cb['grid']=o['cover_grid']
        if 'cover_limit' in o:cb['limit']=o['cover_limit']
        normalized=normalize(cb)
        out['cover_pages']=cover
        for k in ('sheet_mm','margins_mm','bleed_mm','rotation','sheet_grain','grid','limit'):
            if k in normalized:out['cover_'+k]=normalized[k]
    creep=o.get('creep',{'mode':'max','max_mm':0})
    if not isinstance(creep,dict) or creep.get('mode') not in ('max','caliper'):raise ValueError('invalid creep settings')
    if creep['mode']=='max':
        if set(creep)-{'mode','max_mm'}:raise ValueError('invalid creep settings')
        out['creep']={'mode':'max','max_mm':str(values([creep.get('max_mm',0)],1,0,5)[0])}
    else:
        if set(creep)-{'mode','content_mm','cover_mm'} or ('cover_mm' in creep and not cover):raise ValueError('invalid caliper settings')
        out['creep']={'mode':'caliper','content_mm':str(values([creep.get('content_mm')],1,D('.01'),D('1'))[0])}
        if cover:out['creep']['cover_mm']=str(values([creep.get('cover_mm')],1,D('.01'),D('1'))[0])
    return out

def pagination(o):
    content=list(range(o['start_page'],o['end_page']+1));missing=(-len(content))%4
    if missing and o['padding']=='reject':raise ValueError('page count is not divisible by four; choose blank padding')
    pos=len(content)-({'before_last':1,'before_last_two':2}.get(o['padding'],0))
    content[pos:pos]=[None]*missing
    cover=o.get('cover_pages')
    sequence=([cover[0],cover[1]]+content+[cover[2],cover[3]]) if cover else content
    return sequence,missing

def sheet_pairs(n):
    if n<4 or n%4:raise ValueError('invalid booklet page count')
    return [((n-2*i,1+2*i),(2+2*i,n-1-2*i)) for i in range(n//4)]

def verify_pairing(pairs,n):
    # Reconstruct the reading-order halves by nesting sheets outside to inside.
    left=[];right=[]
    for front,back in pairs:
        left.extend((front[1],back[0]));right[0:0]=[back[1],front[0]]
    if left+right!=list(range(1,n+1)):raise ValueError('booklet reading order verification failed')

def creep_for(o,depth,total):
    c=o['creep']
    if c['mode']=='max':return D(c['max_mm'])*depth/(total-1) if total>1 else D(0)
    if 'cover_pages' in o and depth:return D(c['cover_mm'])+D(c['content_mm'])*(depth-1)
    return D(c['content_mm'])*depth

def component_geometry(o,component,size):
    cover=component=='cover';get=lambda k:o.get('cover_'+k,o[k]) if cover and k not in ('grid','limit') else o.get('cover_'+k) if cover else o.get(k)
    w,h=map(D,get('sheet_mm'));l,t,r,b=map(D,get('margins_mm'));bleed=D(get('bleed_mm'));gx,gy=map(D,o['gap_mm'])
    dx,dy=map(D,o['back_offset_mm']);turn=o['turn'];safe=(l,b,w-r,h-t)
    inv=reflect_box((safe[0]-dx,safe[1]-dy,safe[2]-dx,safe[3]-dy),w,h,turn)
    shared=(max(safe[0],inv[0]),max(safe[1],inv[1]),min(safe[2],inv[2]),min(safe[3],inv[3]));area=inset(shared,reserve(o['marks']))
    tw,th=size;sw,sh=2*tw+2*bleed,th+2*bleed
    aw,ah=area[2]-area[0],area[3]-area[1]
    if min(aw,ah,sw,sh)<=0:raise ValueError('margins leave no printable area')
    sizes={0:(sw,sh),90:(sh,sw)};rotation=get('rotation');choices=('0','90') if rotation=='auto' else (rotation,)
    candidates=[]
    for r in choices:
        try:
            p,alg=packing(aw,ah,sizes,gx,gy,r,get('grid'),get('limit'));candidates.append((p,alg))
        except ValueError:pass
    if not candidates:raise ValueError(f'{component}: no complete booklet spread fits on sheet')
    layout,alg=max(candidates,key=lambda v:len(v[0]))
    extent_x=max(x+sizes[r][0] for x,y,r in layout);extent_y=max(y+sizes[r][1] for x,y,r in layout)
    ox=area[0]+(aw-extent_x)/2;oy=area[1]+(ah-extent_y)/2
    layout=[(x+ox,y+oy,r) for x,y,r in layout]
    return {'component':component,'sheet_mm':strings((w,h)),'margins_mm':get('margins_mm'),'bleed_mm':str(bleed),'stock':o.get(component+'_stock',''),'safe':safe,'shared':shared,'spread_size':(sw,sh),'layout':layout,'copies_per_sheet':len(layout),'print_count':(o['quantity']+len(layout)-1)//len(layout),'algorithm':alg}

def moved(box,dx):return box[0]+dx,box[1],box[2]+dx,box[3]

def transform_spread(sw,sh,r,x,y):
    m=(*linear(r,1),0,0);box=transformed((D(0),D(0),sw,sh),m)
    return (*m[:4],x-box[0],y-box[1])

def clip_geometry(report,g,side,bleed,creep):
    # Request only the bleed actually needed on the outside; nothing across the spine.
    left=bleed+creep if side=='left' else D(0);right=bleed+creep if side=='right' else D(0)
    requested=display_to_pdf((left,bleed,right,bleed),g['rotation'])
    margins=[mm_to_pt(v)/g['unit'] for v in requested];trim=g['trim'];boxes=report['pages'][g['page']-1]['boxes']
    if any(v>0 for v in margins) and boxes['BleedBox']['source']!='defined':raise ValueError(f"page {g['page']}: explicit bleed required for booklet/creep")
    available=rect(boxes['BleedBox']['coordinates_pdf']) if any(v>0 for v in margins) else trim
    crop=rect(boxes['CropBox']['coordinates_pdf'])
    available=(max(available[0],crop[0]),max(available[1],crop[1]),min(available[2],crop[2]),min(available[3],crop[3]))
    cap=(trim[0]-available[0],trim[1]-available[1],available[2]-trim[2],available[3]-trim[3])
    if any(pt_to_mm((v-a)*g['unit'])>EPS for v,a in zip(margins,cap)):raise ValueError(f"page {g['page']}: insufficient declared outer bleed for requested creep")
    l,b,r,t=(min(v,a) for v,a in zip(margins,cap));return {**g,'clip':(trim[0]-l,trim[1]-b,trim[2]+r,trim[3]+t)}

def create_side(report,geos,o,comp,size,sequence,pair,depth,face,creep,output_no):
    tw,th=size;w,h=map(D,comp['sheet_mm']);b=D(comp['bleed_mm']);sw,sh=comp['spread_size'];dx,dy=map(D,o['back_offset_mm']);turn=o['turn']
    placements=[];slots=[];spreads=[];sources={}
    for copy,(x,y,r) in enumerate(comp['layout'],1):
        m=transform_spread(sw,sh,r,x,y);box=transformed((0,0,sw,sh),m)
        if face=='back':
            target=reflect_box(box,w,h,turn,(dx,dy));r=(-r)%360 if turn=='left_right' else (180-r)%360
            m=transform_spread(sw,sh,r,target[0],target[1]);box=transformed((0,0,sw,sh),m)
        trim_spread=transformed((b,b,b+2*tw,b+th),m)
        spreads.append({'number':copy,'rotation':r,'trim_mm':strings(trim_spread),'bleed_mm':strings(box)})
        for j,logical in enumerate(pair):
            source=sequence[logical-1];name='left' if j==0 else 'right';x0=b+j*tw
            trim=(x0,b,x0+tw,b+th);clip=(D(0) if j==0 else x0,D(0),x0+tw if j==0 else sw,sh)
            target=transformed(trim,m);outclip=transformed(clip,m)
            slot={'number':len(slots)+1,'copy':copy,'logical_page':logical,'page':source,'position':name,'rotation':r,'trim_mm':strings(target),'bleed_mm':strings(outclip)};slots.append(slot)
            if source is None:continue
            g=clip_geometry(report,geos[source],name,b,creep);shift=creep if j==0 else -creep
            moved_trim=transformed(moved(trim,shift),m)
            p=placement(g,slot['number'],r,moved_trim[0],moved_trim[1],align_trim=True)
            # Output geometry is the fixed finishing box; only artwork moves.
            art=rect(p['bleed_mm'])
            if any(z>EPS for z in (art[0]-outclip[0],art[1]-outclip[1],outclip[2]-art[2],outclip[3]-art[3])):raise ValueError('creep artwork clip not covered by source geometry')
            p.update(trim_mm=slot['trim_mm'],bleed_mm=slot['bleed_mm'],output_clip_mm=slot['bleed_mm'],logical_page=logical,copy=copy,position=name,creep_mm=str(creep));placements.append(p);sources[source]=source_record(g)
    validate_positions(spreads,comp['safe']);validate_positions(slots,comp['safe'])
    marks=fold_marks(mark_plan(spreads,comp['shared'] if face=='front' else comp['safe'],o['marks']),spreads,comp['shared'] if face=='front' else comp['safe'],o['marks'])
    return {'side':face,'component':comp['component'],'sheet_index':depth+1,'sheet_mm':comp['sheet_mm'],'margins_mm':comp['margins_mm'],'output_page':output_no,'print_count':comp['print_count'],'copies_per_sheet':comp['copies_per_sheet'],'creep_mm':str(creep),'pair':list(pair),'source_pair':[sequence[p-1] for p in pair],'page':next(iter(sources),None),'sources':list(sources.values()),'slots':slots,'placements':placements,'spreads':spreads,'marks':marks}

def make_plan(source,options):
    o=normalize_options(options);report=inspect_pdf(source);sequence,blank=pagination(o)
    pairs=sheet_pairs(len(sequence));verify_pairing(pairs,len(sequence));geos={}
    with Path(source).open('rb') as f:
        reader=PdfReader(f,strict=True);ensure_supported(reader);meta=metadata_actions(reader,o['metadata_policy'])
        if set(reader.root_object)-{'/Type','/Pages','/OutputIntents','/Metadata','/Version','/Lang'}:raise ValueError('unsupported catalog features for imposition')
        for n in sequence:
            if n is None:continue
            g=page_geometry(report,n,D(0));geos[n]=g
            if not is_proven_blank(reader.pages[n-1]):check_artwork(reader.pages[n-1],reader,reserved_name=False)
    size=next(iter(geos.values()))['size']
    if any(any(abs(a-b)>EPS for a,b in zip(g['size'],size)) for g in geos.values()):raise ValueError('all booklet pages must have matching displayed TrimBoxes')
    if min(size)<D('.1'):raise ValueError('booklet page too small')
    if creep_for(o,len(pairs)-1,len(pairs))>5:raise ValueError('computed creep exceeds 5 mm; split or revise caliper')
    comps={'content':component_geometry(o,'content',size)}
    if 'cover_pages' in o:comps['cover']=component_geometry(o,'cover',size)
    if sum(4*(comps['cover']['copies_per_sheet'] if i==0 and 'cover' in comps else comps['content']['copies_per_sheet']) for i in range(len(pairs)))>20000:raise ValueError('booklet exceeds 20,000 placement slots; reduce open spreads per sheet')
    sides=[]
    for i,(front,back) in enumerate(pairs):
        c='cover' if i==0 and 'cover' in comps else 'content';comp=comps[c];creep=creep_for(o,i,len(pairs))
        a=create_side(report,geos,o,comp,size,sequence,front,i,'front',creep,len(sides)+1)
        b=create_side(report,geos,o,comp,size,sequence,back,i,'back',creep,len(sides)+2)
        # Registration and fold/crop marks match physically after turn.
        w,h=map(D,comp['sheet_mm']);offset=tuple(map(D,o['back_offset_mm']))
        b['marks']=reflected_marks(a['marks'],b['spreads'],comp['safe'],w,h,o['turn'],offset)
        sides.extend((a,b))
    # Verify each logical page appears exactly once per nested sheet pair
    # (copies on a press sheet are deliberate repeated booklets).
    if sorted(p for s in sides for p in s['pair'])!=list(range(1,len(sequence)+1)):raise ValueError('booklet page allocation failed')
    components=[]
    for c,comp in comps.items():
        pages=[s['output_page'] for s in sides if s['component']==c];n=len(pages)//2
        components.append({'component':c,'sheet_mm':comp['sheet_mm'],'stock':comp['stock'],'copies_per_sheet':comp['copies_per_sheet'],'print_count_per_form':comp['print_count'],'nested_sheets':n,'press_sheets':n*comp['print_count'],'overrun_booklets':comp['copies_per_sheet']*comp['print_count']-o['quantity'],'output_pages':pages})
    total_trim=sum(size[0]*size[1]*2*c['copies_per_sheet']*c['press_sheets'] for c in components)
    total_stock=sum(D(c['sheet_mm'][0])*D(c['sheet_mm'][1])*c['press_sheets'] for c in components)
    utilization=(100*total_trim/total_stock).quantize(D('.01'))
    return {'version':1,'kind':'booklet','options':o,'source_sha256':report['source_sha256'],'metadata_changes':meta,'algorithm':'saddle_stitch_left_bound','source_trim_mm':strings(size),'logical_sequence':sequence,'logical_page_count':len(sequence),'blank_pages_added':blank,'nested_sheet_count':len(pairs),'sheet_count':sum(c['press_sheets'] for c in components),'output_page_count':len(sides),'components':components,'placements':sides[0]['placements'],'count':sides[0]['copies_per_sheet'],'trim_utilization_percent':str(utilization),'sequence_verified':True,'sides':sides,'artwork_coverage_verified':False,'production_approved':False,'requires_explicit_approval':True}

def export_map(plan,path):
    with Path(path).open('x',encoding='utf-8-sig',newline='') as f:
        writer=csv.writer(f,delimiter=';');writer.writerow(['component','nested_sheet_outer_first','side','output_pdf_page','logical_left','logical_right','source_left','source_right','creep_mm_per_page','copies_per_press_sheet','print_count','component_pdf_page','component_file'])
        pages={c['component']:c['output_pages'] for c in plan['components']}
        separate=len(pages)>1
        for s in plan['sides']:
            file=('umschlag.pdf' if s['component']=='cover' else 'inhalt.pdf') if separate else 'imposed.pdf'
            writer.writerow([s['component'],s['sheet_index'],s['side'],s['output_page'],*s['pair'],*s['source_pair'],s['creep_mm'],s['copies_per_sheet'],s['print_count'],pages[s['component']].index(s['output_page'])+1,file])

def export_components(master,plan,directory):
    if len(plan['components'])<2:return []
    from gang_import import page_signature
    from correction import catalog_fingerprint,signature
    files=[]
    with Path(master).open('rb') as f:
        reader=PdfReader(f,strict=True)
        for c in plan['components']:
            path=Path(directory)/('umschlag.pdf' if c['component']=='cover' else 'inhalt.pdf')
            wanted={i-1 for i in c['output_pages']};expected=[page_signature(reader.pages[i]) for i in sorted(wanted)]
            writer=PdfWriter(clone_from=reader,strict=True,keep_initial_header=True)
            for i in range(len(writer.pages)-1,-1,-1):
                if i not in wanted:writer.remove_page(i,clean=True)
            writer.compress_identical_objects(remove_duplicates=False,remove_unreferenced=True)
            with path.open('xb') as out:writer.write(out)
            with path.open('rb') as out:
                check=PdfReader(out,strict=True)
                if [page_signature(p) for p in check.pages]!=expected or catalog_fingerprint(check)!=catalog_fingerprint(reader) or signature(check.metadata)!=signature(reader.metadata):raise ValueError('component PDF verification failed')
            files.append(path)
    return files

