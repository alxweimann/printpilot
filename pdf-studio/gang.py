"""Quantity-aware mixed-format guillotine gang forms. One stock/print setup per group."""
import csv,json,re
from collections import Counter
from decimal import Decimal as D
from pathlib import Path
from pypdf import PdfReader
from inspection import inspect_pdf,decimal
from correction import ensure_supported,is_proven_blank
from pdf_color import metadata_actions
from bleed import check_artwork,rect,strings
from geometry import pt_to_mm
from impose import (EPS,normalize,values,linear,transformed,page_geometry,placement,source_record,validate_positions)
from impose_marks import inset,reserve,reflect_box,mark_plan,reflected_marks

MAX_JOBS=24
MAX_FORMS=200
MAX_SLOTS=250
MAX_QTY=1_000_000

def normalize_options(o):
    allowed={'mode','jobs','sheet_mm','margins_mm','gap_mm','bleed_mm','rotation','marks','metadata_policy','sheet_grain','duplex','turn','back_offset_mm'}
    if not isinstance(o,dict) or set(o)-allowed or o.get('mode')!='gang' or not isinstance(o.get('jobs'),list) or not 1<=len(o['jobs'])<=MAX_JOBS:raise ValueError('invalid gang settings or job count')
    duplex=o.get('duplex',False)
    if type(duplex) is not bool:raise ValueError('invalid duplex mode')
    base={k:o[k] for k in ('sheet_mm','margins_mm','gap_mm','bleed_mm','rotation','marks','metadata_policy','sheet_grain') if k in o}
    base.update(page=1)
    if duplex:base.update(back_page=2,turn=o.get('turn'),back_offset_mm=o.get('back_offset_mm',[0,0]))
    elif 'turn' in o or 'back_offset_mm' in o:raise ValueError('turn and back offset require duplex')
    g=normalize(base)
    for k in ('page','back_page','duplex_layout','product_grain'):g.pop(k,None)
    jobs=[];pages=set();labels=set()
    for i,j in enumerate(o['jobs'],1):
        if not isinstance(j,dict) or not {'page','quantity'}<=j.keys() or set(j)-{'name','page','back_page','quantity','bleed_mm','rotation','grain'}:raise ValueError('invalid gang job')
        name=j.get('name',f'Job {i}')
        if not isinstance(name,str) or not name.strip() or len(name)>80 or any(ord(c)<32 for c in name) or name in labels:raise ValueError('job names must be distinct (1–80 printable characters)')
        labels.add(name);page=j['page'];qty=j['quantity']
        if type(page) is not int or page<1 or type(qty) is not int or not 1<=qty<=MAX_QTY:raise ValueError('invalid job page or quantity')
        back=j.get('back_page')
        if duplex and (type(back) is not int or back<1 or back==page):raise ValueError('every duplex job requires a distinct back page')
        if not duplex and 'back_page' in j:raise ValueError('back page requires duplex')
        chosen=[page]+([back] if duplex else [])
        if any(p in pages for p in chosen):raise ValueError('each source page may be assigned to only one job face')
        pages.update(chosen)
        r=j.get('rotation',g['rotation']);grain=j.get('grain','any')
        if r not in ('auto','0','90') or grain not in ('any','width','height'):raise ValueError('invalid job rotation/grain')
        if grain!='any':
            sg=g['sheet_grain']
            if sg=='unknown':raise ValueError('sheet grain must be set for constrained job grain')
            needed='0' if sg==grain else '90'
            if r not in ('auto',needed):raise ValueError('job rotation conflicts with grain direction')
            r=needed
        # A global fixed rotation is a default; explicit per-job settings may override it.
        job={'name':name,'page':page,'quantity':qty,'bleed_mm':str(values([j.get('bleed_mm',g['bleed_mm'])],1,0,30)[0]),'rotation':r,'grain':grain}
        if duplex:job['back_page']=back
        jobs.append(job)
    return {**g,'mode':'gang','duplex':duplex,'jobs':jobs}

def dimensions(g,r):
    bbox=transformed(g['clip'],(*linear((g['rotation']+r)%360,g['unit']),0,0))
    return pt_to_mm(bbox[2]-bbox[0]),pt_to_mm(bbox[3]-bbox[1])

def candidate(area,items,remaining,gaps,strategy,split):
    """Place into disjoint free rectangles; each split is guillotine-separable."""
    gx,gy=gaps;x,y,r,t=area;free=[(x,y,r-x+gx,t-y+gy)];placed=[];counts=Counter();used=D(0)
    while free and len(placed)<MAX_SLOTS:
        best=None
        for fi,(fx,fy,fw,fh) in enumerate(free):
            for i,variants in enumerate(items):
                if counts[i]>=remaining[i]:continue
                for rot,(w,h) in variants.items():
                    a,b=w+gx,h+gy
                    if a>fw+EPS or b>fh+EPS:continue
                    # Candidate policies compare large pieces, fit waste, or high outstanding pieces.
                    short=min(fw-a,fh-b);waste=fw*fh-a*b
                    if strategy=='area':score=(-w*h,waste,short)
                    elif strategy=='fit':score=(short,waste,-w*h)
                    else:score=(-remaining[i]*w*h,waste,-w*h)
                    key=(*score,fy,fx,i,rot,fi)
                    if best is None or key<best[0]:best=(key,fi,i,rot,w,h,a,b)
        if best is None:break
        _,fi,i,rot,w,h,a,b=best;fx,fy,fw,fh=free.pop(fi)
        placed.append((i,rot,fx,fy));counts[i]+=1;used+=w*h
        # Horizontal-first or vertical-first slicing; footprint contains
        # trailing gap, so actual artwork sep is at least that gap.
        if split=='horizontal':new=[(fx+a,fy,fw-a,b),(fx,fy+b,fw,fh-b)]
        else:new=[(fx+a,fy,fw-a,fh),(fx,fy+b,a,fh-b)]
        free.extend(z for z in new if z[2]>EPS and z[3]>EPS)
    return placed,counts,used

def choose_form(area,items,remaining,gaps):
    best=None
    for strategy in ('area','fit','demand'):
        for split in ('horizontal','vertical'):
            p,c,u=candidate(area,items,remaining,gaps,strategy,split)
            if not p:continue
            repeat=min(remaining[i]//n for i,n in c.items())
            score=(u,len(c),repeat,len(p))
            if best is None or score>best[0]:best=(score,p,c,repeat,strategy+'_'+split)
    if best is None:raise ValueError('remaining job does not fit on sheet')
    return best[1:]

def patterns(area,items,requested,gaps,independent=False):
    remaining=list(requested);result=[]
    while any(remaining):
        if len(result)>=MAX_FORMS:raise ValueError('gang exceeds 200 distinct forms; split job group')
        active=remaining if not independent else [n if i==next(j for j,v in enumerate(remaining) if v) else 0 for i,n in enumerate(remaining)]
        layout,counts,repeat,strategy=choose_form(area,items,active,gaps)
        if repeat<1:raise ValueError('invalid form repeat')
        result.append((layout,counts,repeat,strategy))
        for i,n in counts.items():remaining[i]-=n*repeat
    return result

def verify_quantities(forms,requested):
    total=Counter()
    for form in forms:
        for i,n in enumerate(form['copies_per_job']):total[i]+=n*form['print_count']
    if any(total[i]!=n for i,n in enumerate(requested)):raise ValueError('gang quantity verification failed')

def source_manifest(reader):
    raw=(reader.metadata or {}).get('/PPGangSources')
    if raw is None:return []
    if not isinstance(raw,str) or len(raw)>10000:raise ValueError('invalid compilation source map')
    try:items=json.loads(raw)
    except ValueError as e:raise ValueError('invalid compilation source map') from e
    if not isinstance(items,list) or not 2<=len(items)<=MAX_JOBS:raise ValueError('invalid compilation source map')
    start=1
    for i,m in enumerate(items,1):
        if not isinstance(m,dict) or set(m)!={'source','sha256','first_page','last_page'} or m['source']!=i or m['first_page']!=start or type(m['last_page']) is not int or m['last_page']<start or not isinstance(m['sha256'],str) or not re.fullmatch('[0-9a-f]{64}',m['sha256']):raise ValueError('invalid compilation source map')
        start=m['last_page']+1
    if start!=len(reader.pages)+1:raise ValueError('compilation source map has wrong page count')
    return items

def make_plan(source,options):
    o=normalize_options(options);report=inspect_pdf(source);geometries={};jobs=o['jobs'];front=[];backs=[]
    with Path(source).open('rb') as f:
        reader=PdfReader(f,strict=True);ensure_supported(reader);meta=metadata_actions(reader,o['metadata_policy']);manifest=source_manifest(reader)
        if set(reader.root_object)-{'/Type','/Pages','/OutputIntents','/Metadata','/Version','/Lang'}:raise ValueError('unsupported catalog features for imposition')
        for j in jobs:
            try:
                for p in [j['page']]+([j['back_page']] if o['duplex'] else []):
                    g=page_geometry(report,p,D(j['bleed_mm']))
                    if not is_proven_blank(reader.pages[p-1]):check_artwork(reader.pages[p-1],reader,reserved_name=False)
                    geometries[p]=g
                a=geometries[j['page']];front.append(a)
                if o['duplex']:
                    b=geometries[j['back_page']]
                    if any(abs(x-y)>EPS for x,y in zip(a['size'],b['size'])):raise ValueError('front/back TrimBox size differs')
                    backs.append(b)
            except (ValueError,TypeError,KeyError,AttributeError) as e:raise ValueError(f"{j['name']}: {e}") from e
    w,h=map(D,o['sheet_mm']);l,t,r,b=map(D,o['margins_mm']);gaps=tuple(map(D,o['gap_mm']));safe=(l,b,w-r,h-t);shared=safe
    if o['duplex']:
        dx,dy=map(D,o['back_offset_mm']);turn=o['turn']
        inverse=reflect_box((safe[0]-dx,safe[1]-dy,safe[2]-dx,safe[3]-dy),w,h,turn)
        shared=(max(safe[0],inverse[0]),max(safe[1],inverse[1]),min(safe[2],inverse[2]),min(safe[3],inverse[3]))
    area=inset(shared,reserve(o['marks']))
    if area[2]<=area[0] or area[3]<=area[1]:raise ValueError('margins or mark reserve leave no printable area')
    items=[]
    for j,g in zip(jobs,front):
        rots=(0,90) if j['rotation']=='auto' else (int(j['rotation']),)
        v={r:dimensions(g,r) for r in rots}
        if min(*v[rots[0]])<D('.1') or not any(a<=area[2]-area[0]+EPS and b<=area[3]-area[1]+EPS for a,b in v.values()):raise ValueError(f"{j['name']}: no allowed orientation fits")
        items.append(v)
    requested=[j['quantity'] for j in jobs];forms=[];sides=[]
    baseline=patterns(area,items,requested,gaps,independent=True)
    baseline_sheets=sum(p[2] for p in baseline)
    try:mixed=patterns(area,items,requested,gaps)
    except ValueError:mixed=None
    use_mixed=mixed is not None and (sum(p[2] for p in mixed),len(mixed))<=(baseline_sheets,len(baseline))
    chosen=mixed if use_mixed else baseline
    for layout,counts,repeat,strategy in chosen:
        form_number=len(forms)+1;placements=[]
        for n,(i,r,x,y) in enumerate(layout,1):
            p=placement(front[i],n,r,x,y);p.update(job=i+1,job_name=jobs[i]['name']);placements.append(p)
        validate_positions(placements,safe)
        # Recheck configured gap in addition to non-overlap; use actual bleed bounds.
        gx,gy=gaps
        for i,p in enumerate(placements):
            a=rect(p['bleed_mm'])
            for q in placements[:i]:
                b=rect(q['bleed_mm'])
                if not (a[2]+gx<=b[0]+EPS or b[2]+gx<=a[0]+EPS or a[3]+gy<=b[1]+EPS or b[3]+gy<=a[1]+EPS):raise ValueError('gang placement gap verification failed')
        marks=mark_plan(placements,shared,o['marks'])
        order=sorted(counts);front_side={'side':'front','form':form_number,'print_count':repeat,'page':front[order[0]]['page'],'sources':[source_record(front[i]) for i in order],'placements':placements,'marks':marks,'output_page':len(sides)+1};sides.append(front_side)
        if o['duplex']:
            reverse=[]
            for p in placements:
                i=p['job']-1;target=reflect_box(rect(p['trim_mm']),w,h,turn,(dx,dy));r=(-p['rotation'])%360 if turn=='left_right' else (180-p['rotation'])%360
                q=placement(backs[i],p['number'],r,target[0],target[1],align_trim=True);q.update(job=p['job'],job_name=p['job_name'])
                if any(abs(a-b)>EPS for a,b in zip(target,rect(q['trim_mm']))):raise ValueError('gang back trim alignment mismatch')
                reverse.append(q)
            validate_positions(reverse,safe)
            sides.append({'side':'back','form':form_number,'print_count':repeat,'page':backs[order[0]]['page'],'sources':[source_record(backs[i]) for i in order],'placements':reverse,'marks':reflected_marks(marks,reverse,safe,w,h,turn,(dx,dy)),'output_page':len(sides)+1})
        copies=[counts[i] for i in range(len(jobs))];produced=[n*repeat for n in copies]
        area_sum=sum(front[i]['size'][0]*front[i]['size'][1]*n for i,n in counts.items())
        util=(100*area_sum/(w*h)).quantize(D('.01'))
        forms.append({'number':form_number,'print_count':repeat,'copies_per_job':copies,'produced_per_job':produced,'strategy':strategy,'trim_utilization_percent':str(util),'front_output_page':front_side['output_page'],'back_output_page':sides[-1]['output_page'] if o['duplex'] else None})
    verify_quantities(forms,[j['quantity'] for j in jobs])
    sheets=sum(f['print_count'] for f in forms);util=sum(D(f['trim_utilization_percent'])*f['print_count'] for f in forms)/sheets
    return {'version':1,'kind':'gang','options':o,'source_sha256':report['source_sha256'],'metadata_changes':meta,'declared_compilation_sources':manifest,'algorithm':'guillotine_multi_heuristic','fit_tolerance_mm':str(EPS),'placements':sides[0]['placements'],'count':len(sides[0]['placements']),'form_count':len(forms),'sheet_count':sheets,'baseline_sheet_count':baseline_sheets,'baseline_form_count':len(baseline),'sheet_saving':baseline_sheets-sheets,'strategy_selected':'mixed' if use_mixed else 'independent_fallback','output_page_count':len(sides),'total_quantity':sum(j['quantity'] for j in jobs),'quantity_verified':True,'trim_utilization_percent':str(util.quantize(D('.01'))),'shared_printable_mm':strings(shared),'forms':forms,'sides':sides,'artwork_coverage_verified':False,'production_approved':False,'requires_explicit_approval':True}

def safe_cell(value):
    # Prevent spreadsheet formula interpretation of user-defined job labels.
    return "'"+value if isinstance(value,str) and value.lstrip().startswith(('=','+','-','@')) else value

def export_map(plan,path):
    with Path(path).open('x',encoding='utf-8-sig',newline='') as f:
        writer=csv.writer(f,delimiter=';');writer.writerow(['form','print_count_sheets','front_pdf_page','back_pdf_page','job','source_front','source_back','copies_per_sheet','produced_quantity','requested_quantity','front_source_sha256','front_original_page','back_source_sha256','back_original_page'])
        def origin(page):
            for m in plan.get('declared_compilation_sources',[]):
                if page is not None and m['first_page']<=page<=m['last_page']:return m['sha256'],page-m['first_page']+1
            return None,None
        for form in plan['forms']:
            for j,n,qty in zip(plan['options']['jobs'],form['copies_per_job'],form['produced_per_job']):
                if n:writer.writerow([form['number'],form['print_count'],form['front_output_page'],form['back_output_page'],safe_cell(j['name']),j['page'],j.get('back_page'),n,qty,j['quantity'],*origin(j['page']),*origin(j.get('back_page'))])
