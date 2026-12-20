"""Cut & Stack for precomposed variable-data PDFs: one or two consecutive pages per record."""
import csv
from decimal import Decimal as D
from pathlib import Path
from pypdf import PdfReader
from inspection import inspect_pdf
from correction import ensure_supported,is_proven_blank
from bleed import check_artwork,rect
from impose import (EPS,MAX_PLACEMENTS,normalize,page_geometry,placement,source_record,
                    validate_positions,make_plan as step_plan)
from impose_marks import line_bounds,intersection

EXTRA={'mode','start_page','end_page','record_sides','stack_height','slot_order','sheet_order'}
GEOMETRY={'sheet_mm','margins_mm','bleed_mm','gap_mm','rotation','grid','limit','metadata_policy','marks','sheet_grain','product_grain','turn','back_offset_mm'}

def normalize_options(options):
    if not isinstance(options,dict) or options.get('mode')!='cut_stack' or set(options)-EXTRA-GEOMETRY:raise ValueError('invalid Cut & Stack settings')
    start=options.get('start_page');end=options.get('end_page');faces=options.get('record_sides',1)
    if type(start) is not int or type(end) is not int or not 1<=start<=end:raise ValueError('invalid source page range')
    if type(faces) is not int or faces not in (1,2) or (end-start+1)%faces:raise ValueError('record range must contain complete 1- or 2-page records')
    height=options.get('stack_height',100)
    order=options.get('slot_order','row');sheet_order=options.get('sheet_order','ascending')
    if type(height) is not int or not 1<=height<=1000 or order not in ('row','column') or sheet_order not in ('ascending','descending'):raise ValueError('invalid stack order or height')
    geometry={k:v for k,v in options.items() if k in GEOMETRY}
    geometry['page']=start
    if faces==2:
        geometry['back_page']=start+1;geometry['duplex_layout']='separate'
    g=normalize(geometry)
    for k in ('page','back_page','duplex_layout'):g.pop(k,None)
    return {**g,'mode':'cut_stack','start_page':start,'end_page':end,'record_sides':faces,'stack_height':height,'slot_order':order,'sheet_order':sheet_order}

def uniform_template(source,o,report):
    """Reuse the existing sheet, duplex, grain and marks engine, but prohibit mixed rotation."""
    geometry={k:o[k] for k in GEOMETRY if k in o};geometry['page']=o['start_page']
    if o['record_sides']==2:geometry['back_page']=o['start_page']+1;geometry['duplex_layout']='separate'
    if geometry['rotation']=='auto' and 'grid' in geometry:raise ValueError('fixed grid requires fixed orientation')
    allowed=('0','90') if geometry['rotation']=='auto' else (geometry['rotation'],)
    candidates=[];errors=[]
    for r in allowed:
        try:candidates.append(step_plan(source,{**geometry,'rotation':r},allow_blank=True,inspection=report))
        except ValueError as exc:errors.append(str(exc))
    if not candidates:raise ValueError('no uniform Cut & Stack template: '+'; '.join(errors))
    return max(candidates,key=lambda p:(p['count'],p['options']['rotation']=='0'))

def ordered_slots(template,order):
    # Round only the sorting coordinates to avoid nominally equal rows sorting by serialization noise.
    def key(p):
        x,y,_,_=rect(p['trim_mm']);x=x.quantize(EPS);y=y.quantize(EPS)
        return (-y,x) if order=='row' else (x,-y)
    return sorted(template['placements'],key=key)

def batches(records,slots,max_height,sheet_order):
    """Each batch is a complete cut stack. Record ordinals are 1-based in the selected range."""
    remaining=records;first=1;batch=0;print_no=0
    while remaining:
        batch+=1;size=min(remaining,slots*max_height);height=(size+slots-1)//slots
        rows=[]
        for k in (range(height) if sheet_order=='ascending' else range(height-1,-1,-1)):
            print_no+=1
            rows.append({'sheet':print_no,'stack_position':k+1,'records':[first+j*height+k if j*height+k<size else None for j in range(slots)]})
        yield {'number':batch,'first_record':first,'last_record':first+size-1,'sheet_count':height,'sheets':rows}
        first+=size;remaining-=size

def verify_schedule(groups,record_count,slots):
    reconstructed=[]
    for group in groups:
        rows=sorted(group['sheets'],key=lambda r:r['stack_position'])
        if [r['stack_position'] for r in rows]!=list(range(1,group['sheet_count']+1)):raise ValueError('invalid physical stack positions')
        for j in range(slots):
            reconstructed.extend(r['records'][j] for r in rows if r['records'][j] is not None)
    if reconstructed!=list(range(1,record_count+1)):raise ValueError('Cut & Stack sequence verification failed')

def make_side(slot_templates,record_ids,geometries,face,o,base,safe,sheet,batch):
    actual=[];slots=[];sources=[]
    for idx,(p,record) in enumerate(zip(slot_templates,record_ids),1):
        info={'slot':idx,'record':record,'page':None,'rotation':p['rotation'],'trim_mm':p['trim_mm'],'bleed_mm':p['bleed_mm']}
        if record is not None:
            number=o['start_page']+(record-1)*o['record_sides']+face
            g=geometries[number];target=rect(p['trim_mm'])
            q=placement(g,idx,p['rotation'],target[0],target[1],align_trim=True)
            if any(abs(a-b)>EPS for a,b in zip(target,rect(q['trim_mm']))):raise ValueError(f'page {number}: trim alignment differs')
            q.update(record=record,slot=idx);actual.append(q);sources.append(source_record(g));info['page']=number
        slots.append(info)
    validate_positions(actual,safe)
    # Template marks remain identical even on incomplete sheets, but no actual artwork may touch them.
    bleed_rects=[rect(q['bleed_mm']) for q in actual]
    for m in base['marks']['segments']:
        if any(intersection(line_bounds(rect(m['line_mm'])),r) for r in bleed_rects):raise ValueError('mark intersects variable artwork')
    return {'side':'front' if face==0 else 'back','sheet':sheet['sheet'],'batch':batch,'stack_position':sheet['stack_position'],'page':sources[0]['page'] if sources else None,'sources':sources,'placements':actual,'slots':slots,'marks':base['marks']}

def make_plan(source,options):
    o=normalize_options(options);report=inspect_pdf(source)
    if o['end_page']>report['page_count']:raise ValueError('source page range exceeds PDF')
    template=uniform_template(source,o,report);count=(o['end_page']-o['start_page']+1)//o['record_sides']
    front_slots=ordered_slots(template['sides'][0],o['slot_order']);n=len(front_slots)
    if not 1<=n<=MAX_PLACEMENTS:raise ValueError('invalid template slot count')
    back_slots=[]
    if o['record_sides']==2:
        backs={p['number']:p for p in template['sides'][1]['placements']}
        back_slots=[backs[p['number']] for p in front_slots]
    groups=list(batches(count,n,o['stack_height'],o['sheet_order']));verify_schedule(groups,count,n)
    geometries={};size=tuple(map(D,template['source_trim_mm']))
    with Path(source).open('rb') as f:
        reader=PdfReader(f,strict=True);ensure_supported(reader)
        for page in range(o['start_page'],o['end_page']+1):
            try:
                g=page_geometry(report,page,D(o['bleed_mm']))
                if any(abs(a-b)>EPS for a,b in zip(g['size'],size)):raise ValueError('displayed TrimBox differs from template; no scaling')
                if not is_proven_blank(reader.pages[page-1]):check_artwork(reader.pages[page-1],reader,reserved_name=False)
                geometries[page]=g
            except (ValueError,TypeError,KeyError,AttributeError) as e:raise ValueError(f'page {page}: {e}') from e
    w,h=map(D,o['sheet_mm']);l,t,r,b=map(D,o['margins_mm']);safe=(l,b,w-r,h-t)
    sides=[]
    for group in groups:
        for sheet in group['sheets']:
            for face,slots in enumerate([front_slots,back_slots] if o['record_sides']==2 else [front_slots]):
                side=make_side(slots,sheet['records'],geometries,face,o,template['sides'][face],safe,sheet,group['number'])
                side['output_page']=len(sides)+1;sides.append(side)
    if len([p for s in sides for p in s['placements']])!=o['end_page']-o['start_page']+1 or sorted(p['page'] for s in sides for p in s['placements'])!=list(range(o['start_page'],o['end_page']+1)):raise ValueError('source page allocation verification failed')
    sheets=sum(g['sheet_count'] for g in groups);blank=sheets*n-count
    return {'version':1,'kind':'cut_stack','options':o,'source_sha256':report['source_sha256'],'source_trim_mm':template['source_trim_mm'],'metadata_changes':template['metadata_changes'],'algorithm':'uniform_cut_stack','fit_tolerance_mm':str(EPS),'placements':front_slots,'count':n,'record_count':count,'sheet_count':sheets,'output_page_count':len(sides),'blank_slots':blank,'trim_utilization_percent':template['trim_utilization_percent'],'shared_printable_mm':template['shared_printable_mm'],'batches':groups,'sides':sides,'sequence_verified':True,'artwork_coverage_verified':False,'production_approved':False,'requires_explicit_approval':True}

def export_map(plan,path):
    if plan.get('kind')!='cut_stack':raise ValueError('Cut & Stack map required')
    fields=['batch','print_sheet','stack_position_top_first','slot_cut_order','record','front_source_page','back_source_page','front_output_page','back_output_page','front_trim_left_mm','front_trim_bottom_mm','front_trim_right_mm','front_trim_top_mm']
    with Path(path).open('x',encoding='utf-8-sig',newline='') as f:
        writer=csv.writer(f,delimiter=';');writer.writerow(fields)
        for i in range(0,len(plan['sides']),plan['options']['record_sides']):
            front=plan['sides'][i];back=plan['sides'][i+1] if plan['options']['record_sides']==2 else None
            for j,s in enumerate(front['slots']):
                b=back['slots'][j] if back else None
                writer.writerow([front['batch'],front['sheet'],front['stack_position'],s['slot'],s['record'],s['page'],b['page'] if b else None,front['output_page'],back['output_page'] if back else None,*s['trim_mm']])
