"""User-positioned rectangular sheet editor; no fit scaling or silent clipping."""
import csv
from decimal import Decimal as D
from pathlib import Path
from pypdf import PdfReader
from inspection import inspect_pdf
from correction import ensure_supported,is_proven_blank
from pdf_color import metadata_actions
from bleed import rect,strings,check_artwork
from impose import EPS,normalize,values,page_geometry,placement,source_record,validate_positions
from impose_marks import reflect_box,reflect_line,mark_plan,reflected_marks,line_bounds,contained,intersection

MAX_SLOTS=250
MAX_GUIDES=100

def normalize_options(o):
    required={'mode','slots','sheet_mm','margins_mm','bleed_mm','gap_mm','duplex'}
    allowed=required|{'turn','back_offset_mm','marks','metadata_policy','sheet_grain','guides','print_count'}
    if not isinstance(o,dict) or not required<=o.keys() or set(o)-allowed or o['mode']!='manual' or type(o['duplex']) is not bool:raise ValueError('invalid manual layout settings')
    base={k:o[k] for k in ('sheet_mm','margins_mm','bleed_mm','gap_mm','marks','metadata_policy','sheet_grain') if k in o};base.update(page=1,rotation='0')
    if o['duplex']:base.update(back_page=2,turn=o.get('turn'),back_offset_mm=o.get('back_offset_mm',[0,0]))
    elif 'turn' in o or 'back_offset_mm' in o:raise ValueError('turn requires duplex')
    g=normalize(base);g={k:v for k,v in g.items() if k not in ('page','back_page','duplex_layout','product_grain','rotation')}
    count=o.get('print_count',1)
    if type(count) is not int or not 1<=count<=1000000:raise ValueError('invalid print count')
    slots=o['slots'];out=[]
    if not isinstance(slots,list) or not 1<=len(slots)<=MAX_SLOTS:raise ValueError('manual sheet requires 1–250 slots')
    for s in slots:
        if not isinstance(s,dict) or not {'page','xy_mm','rotation'}<=s.keys() or set(s)-{'page','back_page','xy_mm','rotation','back_rotation','grain'}:raise ValueError('invalid slot')
        front=s['page'];back=s.get('back_page');r=s['rotation'];br=s.get('back_rotation',0);grain=s.get('grain','any')
        if any(p is not None and (type(p) is not int or p<1) for p in (front,back)) or front is None and back is None:raise ValueError('slot needs a valid source page on at least one side')
        if not o['duplex'] and (front is None or 'back_page' in s or 'back_rotation' in s):raise ValueError('back or blank front requires duplex')
        if type(r) is not int or r not in (0,90,180,270) or type(br) is not int or br not in (0,90,180,270):raise ValueError('rotation must be 0, 90, 180 or 270 degrees')
        if front is None and br!=0:raise ValueError('blank front requires zero additional back rotation')
        if grain not in ('any','width','height'):raise ValueError('invalid grain constraint')
        if grain!='any':
            sg=g['sheet_grain']
            if sg=='unknown' or (r%180==0)!=(sg==grain):raise ValueError('slot rotation conflicts with grain direction')
            if br%180:raise ValueError('back rotation conflicts with grain direction')
        slot={'page':front,'xy_mm':strings(values(s['xy_mm'],2,0,2000)),'rotation':r,'grain':grain}
        if o['duplex']:slot.update(back_page=back,back_rotation=br)
        out.append(slot)
    guides=o.get('guides',[]);go=[]
    if not isinstance(guides,list) or len(guides)>MAX_GUIDES:raise ValueError('invalid guide list')
    w,h=map(D,g['sheet_mm'])
    for line in guides:
        if not isinstance(line,dict) or set(line)!={'kind','line_mm','print'} or line['kind'] not in ('crop','fold') or type(line['print']) is not bool:raise ValueError('invalid guide')
        a=values(line['line_mm'],4,0,2000);x,y,r,t=a
        if x>w or r>w or y>h or t>h or (x,y)==(r,t) or (x!=r and y!=t):raise ValueError('guide must be a nonzero horizontal or vertical line inside sheet')
        go.append({'kind':line['kind'],'line_mm':strings(a),'print':line['print']})
    return {**g,'mode':'manual','duplex':o['duplex'],'slots':out,'guides':go,'print_count':count}

def validate_gap(slots,gap):
    gx,gy=map(D,gap);boxes=[rect(s['bleed_mm']) for s in slots]
    for i,(l,b,r,t) in enumerate(boxes):
        for x,y,z,u in boxes[:i]:
            if max(x-r,l-z)<gx-EPS and max(y-t,b-u)<gy-EPS:raise ValueError('manual slot clearance smaller than configured gap')

def add_guides(marks,guides,slots,safe):
    blocked=[rect(p['bleed_mm']) for p in slots]
    segments=list(marks['segments']);fold=0;custom_crop=0
    for g in guides:
        if not g['print']:continue
        line=tuple(map(D,g['line_mm']));bounds=line_bounds(line)
        if not contained(safe,bounds) or any(intersection(bounds,z) for z in blocked):raise ValueError('printed custom guide intersects a reserved slot or leaves printable area; use preview-only guide or move mark')
        if any(intersection(bounds,line_bounds(tuple(map(D,m['line_mm'])))) for m in segments):raise ValueError('printed custom guide intersects existing mark')
        segments.append({'kind':g['kind'],'line_mm':g['line_mm']})
        fold+=g['kind']=='fold';custom_crop+=g['kind']=='crop'
    return {**marks,'segments':segments,'fold_segments':fold,'crop_segments':marks['crop_segments']+custom_crop}

def make_plan(source,options):
    o=normalize_options(options);report=inspect_pdf(source);geos={};margin=D(o['bleed_mm'])
    with Path(source).open('rb') as f:
        reader=PdfReader(f,strict=True);ensure_supported(reader);meta=metadata_actions(reader,o['metadata_policy'])
        if set(reader.root_object)-{'/Type','/Pages','/OutputIntents','/Metadata','/Version','/Lang'}:raise ValueError('unsupported catalog features for imposition')
        for s in o['slots']:
            for n in (s['page'],s.get('back_page')):
                if n is None or n in geos:continue
                geos[n]=page_geometry(report,n,margin)
                if min(geos[n]['size'])<D('.1'):raise ValueError('source too small')
                if not is_proven_blank(reader.pages[n-1]):check_artwork(reader.pages[n-1],reader,reserved_name=False)
    w,h=map(D,o['sheet_mm']);l,t,r,b=map(D,o['margins_mm']);safe=(l,b,w-r,h-t);shared=safe
    duplex=o['duplex'];turn=o.get('turn');offset=tuple(map(D,o.get('back_offset_mm',[0,0])))
    if duplex:
        dx,dy=offset;inverse=reflect_box((safe[0]-dx,safe[1]-dy,safe[2]-dx,safe[3]-dy),w,h,turn)
        shared=(max(safe[0],inverse[0]),max(safe[1],inverse[1]),min(safe[2],inverse[2]),min(safe[3],inverse[3]))
    fs=[];bs=[];fp=[];bp=[];fsource={};bsource={}
    for i,s in enumerate(o['slots'],1):
        front=s['page'];back=s.get('back_page');r=s['rotation'];x,y=map(D,s['xy_mm']);br=s.get('back_rotation',0)
        # Coordinate refers to lower-left displayed TrimBox, regardless of rotation.
        ref=geos[front if front is not None else back]
        r_ref=r
        p=placement(ref,i,r_ref,x,y,align_trim=True)
        fslot={**p,'page':front,'rotation':r_ref,'slot':i};fs.append(fslot)
        if front is not None:fp.append(p);fsource[front]=source_record(ref)
        if duplex:
            target=reflect_box(rect(p['trim_mm']),w,h,turn,offset)
            base=(-r_ref)%360 if turn=='left_right' else (180-r_ref)%360
            angle=(base+br)%360 if front is not None else base
            q=placement(geos[back] if back is not None else ref,i,angle,target[0],target[1],align_trim=True)
            if any(abs(a-b)>EPS for a,b in zip(target,rect(q['trim_mm']))):raise ValueError(f'slot {i}: back TrimBox does not align with front; no scaling')
            bs.append({**q,'page':back,'slot':i})
            if back is not None:bp.append(q);bsource[back]=source_record(geos[back])
    validate_positions(fs,shared);validate_gap(fs,o['gap_mm'])
    marks=add_guides(mark_plan(fs,shared,o['marks']),o['guides'],fs,shared)
    def side(face,slots,placements,sources,marks,guides):
        return {'side':face,'page':next(iter(sources),None),'sources':list(sources.values()),'slots':slots,'placements':placements,'marks':marks,'guides':guides,'output_page':1 if face=='front' else 2,'print_count':o['print_count']}
    sides=[side('front',fs,fp,fsource,marks,o['guides'])]
    if duplex:
        validate_positions(bs,safe);validate_gap(bs,o['gap_mm'])
        bg=[{**g,'line_mm':strings(reflect_line(tuple(map(D,g['line_mm'])),w,h,turn,offset))} for g in o['guides']]
        bm=reflected_marks(marks,bs,safe,w,h,turn,offset)
        sides.append(side('back',bs,bp,bsource,bm,bg))
    total=sum((rect(s['trim_mm'])[2]-rect(s['trim_mm'])[0])*(rect(s['trim_mm'])[3]-rect(s['trim_mm'])[1]) for s in fs)
    return {'version':1,'kind':'manual','options':o,'source_sha256':report['source_sha256'],'metadata_changes':meta,'algorithm':'manual_registered_slots','placements':fp,'count':len(fs),'sheet_count':o['print_count'],'output_page_count':len(sides),'trim_utilization_percent':str((100*total/(w*h)).quantize(D('.01'))),'sides':sides,'geometry_verified':True,'artwork_coverage_verified':False,'production_approved':False,'requires_explicit_approval':True}

def export_map(plan,path):
    with Path(path).open('x',encoding='utf-8-sig',newline='') as f:
        writer=csv.writer(f,delimiter=';');writer.writerow(['side','slot','page','trim_x_mm','trim_y_mm','rotation','print_count'])
        for s in plan['sides']:
            for p in s['slots']:writer.writerow([s['side'],p['slot'],p['page'],*p['trim_mm'][:2],p['rotation'],s['print_count']])
