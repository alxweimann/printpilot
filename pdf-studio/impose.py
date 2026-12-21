"""Step & Repeat: deterministic band packing and vector PDF sheets, no fit scaling."""
import argparse,json,tempfile
from decimal import Decimal as D
from pathlib import Path
from pypdf import PdfReader,PdfWriter
from pypdf.generic import NameObject as N,DictionaryObject as Dict,RectangleObject as Rect,DecodedStreamObject as Stream,NumberObject as Num
from geometry import mm_to_pt,pt_to_mm
from inspection import inspect_pdf,contains,decimal,MAX_BYTES
from correction import ensure_supported,signature,digest,same_box,is_proven_blank
from pdf_color import metadata_actions,metadata_fingerprint,res,copy_dict
from bleed import check_artwork,fmt,strings,rect
from impose_marks import inset,reflect_box,reserve,mark_plan,reflected_marks,symmetric_marks,registration_space,mark_commands

MAX_PLACEMENTS=1000
EPS=D('0.00001')  # mm: tolerance for PDF box serialization and nominal sheet fit

def values(v,n,lo,hi):
    if not isinstance(v,(list,tuple)) or len(v)!=n:raise ValueError('invalid dimensions')
    a=tuple(decimal(i) for i in v)
    if any(not lo<=i<=hi for i in a):raise ValueError('dimensions outside supported limits')
    return a

def normalize(o):
    required={'page','sheet_mm','margins_mm','bleed_mm','gap_mm','rotation'}
    if not isinstance(o,dict) or not required<=o.keys() or o.keys()-required-{'grid','limit','metadata_policy','back_page','turn','back_offset_mm','marks','sheet_grain','product_grain','duplex_layout'}:raise ValueError('invalid layout settings')
    if type(o['page']) is not int or o['page']<1:raise ValueError('invalid source page')
    if o['rotation'] not in ('auto','0','90'):raise ValueError('invalid orientation')
    out={'page':o['page'],'sheet_mm':strings(values(o['sheet_mm'],2,10,2000)),'margins_mm':strings(values(o['margins_mm'],4,0,1000)),
        'bleed_mm':str(values([o['bleed_mm']],1,0,30)[0]),'gap_mm':strings(values(o['gap_mm'],2,0,1000)),
        'rotation':o['rotation'],'metadata_policy':o.get('metadata_policy','preserve')}
    if 'back_page' in o:
        if type(o['back_page']) is not int or o['back_page']<1 or o['back_page']==o['page']:raise ValueError('distinct valid back page required')
        if o.get('turn') not in ('left_right','top_bottom'):raise ValueError('explicit sheet turn required')
        out.update(back_page=o['back_page'],turn=o['turn'],back_offset_mm=strings(values(o.get('back_offset_mm',[0,0]),2,-20,20)))
        mode=o.get('duplex_layout','separate')
        if mode not in ('separate','shared'):raise ValueError('invalid duplex layout')
        if mode=='shared' and any(D(x)!=0 for x in out['back_offset_mm']):raise ValueError('shared forme requires zero back offset')
        out['duplex_layout']=mode
    elif 'turn' in o or 'back_offset_mm' in o or 'duplex_layout' in o:raise ValueError('back page required for turn or offset')
    marks=o.get('marks',{})
    if not isinstance(marks,dict) or set(marks)-{'crop','registration','length_mm','offset_mm','crop_color'}:raise ValueError('invalid mark settings')
    crop,reg=marks.get('crop',False),marks.get('registration',False)
    color=marks.get('crop_color','black')
    if type(crop) is not bool or type(reg) is not bool or color not in ('black','registration'):raise ValueError('invalid mark settings')
    out['marks']={'crop':crop,'registration':reg,'length_mm':str(values([marks.get('length_mm',3)],1,1,15)[0]),'offset_mm':str(values([marks.get('offset_mm','0.5')],1,D('.2'),10)[0]),'crop_color':color}
    sg,pg=o.get('sheet_grain','unknown'),o.get('product_grain','any')
    if sg not in ('unknown','width','height') or pg not in ('any','width','height') or (pg!='any' and sg=='unknown'):raise ValueError('explicit sheet and product grain required')
    out['sheet_grain']=sg;out['product_grain']=pg
    if pg!='any':
        wanted='0' if sg==pg else '90'
        if o['rotation'] not in ('auto',wanted):raise ValueError('rotation conflicts with grain direction')
        out['rotation']=wanted
    if 'limit' in o:
        if type(o['limit']) is not int or not 1<=o['limit']<=MAX_PLACEMENTS:raise ValueError('invalid placement limit')
        out['limit']=o['limit']
    if 'grid' in o:
        g=o['grid']
        if not isinstance(g,list) or len(g)!=2 or any(type(i) is not int or i<1 for i in g) or g[0]*g[1]>MAX_PLACEMENTS:raise ValueError('invalid columns/rows')
        if out['rotation']=='auto':raise ValueError('grid requires fixed orientation')
        if 'limit' in o:raise ValueError('grid and limit cannot be combined')
        out['grid']=g
    return out

def capacity(span,step,gap):
    return int((span+gap+EPS)//(step+gap)) if span+EPS>=step else 0

def packing(w,h,sizes,gx,gy,rotation,grid=None,limit=None):
    """Best of uniform grids and mixed row/column bands; not arbitrary rectangle nesting."""
    allowed=[0,90] if rotation=='auto' else [int(rotation)]
    if grid:
        r=allowed[0];a,b=sizes[r];cols,rows=grid
        if cols>capacity(w,a,gx) or rows>capacity(h,b,gy):raise ValueError('requested grid does not fit')
        return [(i*(a+gx),j*(b+gy),r) for j in range(rows) for i in range(cols)],'manual_grid'
    best=None
    for transpose in (False,True):
        W,H,X,Y=(h,w,gy,gx) if transpose else (w,h,gx,gy)
        dims={r:sizes[r][::-1] if transpose else sizes[r] for r in allowed}
        rs=allowed if len(allowed)==2 else [allowed[0],allowed[0]]
        r,s=rs;a,b=dims[r];c,d=dims[s];n=capacity(W,a,X);m=capacity(W,c,X)
        # At most 1000 bands need consideration; a higher capacity is not emitted
        # unless a user supplies a smaller limit.
        max_first=capacity(H,b,Y) if n else 0
        if max_first>MAX_PLACEMENTS and limit is None:raise ValueError('capacity exceeds 1000; set placement limit')
        for k in range(min(max_first,MAX_PLACEMENTS)+1):
            remaining=H-k*(b+Y);l=capacity(remaining,d,Y) if m and remaining+EPS>=d and s!=r else 0
            count=k*n+l*m
            if count==0:continue
            if count>MAX_PLACEMENTS and limit is None:raise ValueError('capacity exceeds 1000; set placement limit')
            # Prefer unmixed at equal capacity, then horizontal rows, then original orientation.
            score=(min(count,limit) if limit else count,not(k and l),not transpose,-r,k)
            if best is None or score>best[0]:best=(score,transpose,[(r,k,n,a,b),(s,l,m,c,d)],X,Y)
    if best is None:raise ValueError('no complete use fits on sheet')
    _,transpose,bands,X,Y=best;result=[];y=D(0)
    for r,rows,cols,a,b in bands:
        for j in range(rows):
            for i in range(cols):
                x=i*(a+X);v=y+j*(b+Y);result.append((v,x,r) if transpose else (x,v,r))
                if len(result)==(limit or MAX_PLACEMENTS):return result,'mixed_column_bands' if transpose and len({p[2] for p in result})>1 else 'mixed_row_bands' if len({p[2] for p in result})>1 else 'uniform_grid'
        y+=rows*(b+Y)
    return result,'mixed_column_bands' if transpose and len({p[2] for p in result})>1 else 'mixed_row_bands' if len({p[2] for p in result})>1 else 'uniform_grid'

def linear(rotation,unit):
    return {0:(unit,0,0,unit),90:(0,-unit,unit,0),180:(-unit,0,0,-unit),270:(0,unit,-unit,0)}[rotation]

def transformed(box,m):
    a,b,c,d,e,f=m;x0,y0,x1,y1=box
    pts=[(a*x+c*y+e,b*x+d*y+f) for x in (x0,x1) for y in (y0,y1)]
    return min(x for x,y in pts),min(y for x,y in pts),max(x for x,y in pts),max(y for x,y in pts)

def page_geometry(report,n,margin):
    if n>report['page_count']:raise ValueError('source page does not exist')
    g=report['pages'][n-1]
    if any(i!='BLEEDBOX_MISSING' for i in g['issues']):raise ValueError('explicit valid TrimBox and page geometry required')
    boxes=g['boxes'];trim=rect(boxes['TrimBox']['coordinates_pdf']);unit=D(g['user_unit']);base=g['rotation']
    if margin and boxes['BleedBox']['source']!='defined':raise ValueError('positive bleed requires explicitly defined BleedBox')
    bleed=rect(boxes['BleedBox']['coordinates_pdf']) if margin else trim
    if not contains(rect(boxes['CropBox']['coordinates_pdf']),bleed):raise ValueError('source bleed outside CropBox')
    avail=(trim[0]-bleed[0],trim[1]-bleed[1],bleed[2]-trim[2],bleed[3]-trim[3]);wanted=mm_to_pt(margin)/unit
    if any(pt_to_mm((wanted-i)*unit)>EPS for i in avail):raise ValueError('requested bleed exceeds declared source bleed; use Bleed Engine first')
    l,b,r,t=(min(i,wanted) for i in avail);clip=(trim[0]-l,trim[1]-b,trim[2]+r,trim[3]+t)
    return {'page':n,'trim':trim,'clip':clip,'unit':unit,'rotation':base,'size':tuple(map(D,boxes['TrimBox']['size_mm']))}

def placement(g,n,r,x,y,align_trim=False):
    m=(*linear((g['rotation']+r)%360,g['unit']),0,0);box=transformed(g['trim'] if align_trim else g['clip'],m)
    m=(*m[:4],mm_to_pt(x)-box[0],mm_to_pt(y)-box[1])
    return {'number':n,'page':g['page'],'rotation':r,'matrix':strings(m),'trim_mm':strings(pt_to_mm(v) for v in transformed(g['trim'],m)),'bleed_mm':strings(pt_to_mm(v) for v in transformed(g['clip'],m))}

def validate_positions(placements,safe):
    tol=D('0.00000001');rects=[rect(p['bleed_mm']) for p in placements]
    for i,(x0,y0,x1,y1) in enumerate(rects):
        if x0<safe[0]-EPS or y0<safe[1]-EPS or x1>safe[2]+EPS or y1>safe[3]+EPS:raise ValueError('placement outside printable area')
        for a,b,c,d in rects[:i]:
            if min(x1,c)-max(x0,a)>tol and min(y1,d)-max(y0,b)>tol:raise ValueError('overlapping placement')

def source_record(g):
    return {'page':g['page'],'source_clip_pdf':strings(g['clip']),'source_rotation':g['rotation'],'source_user_unit':str(g['unit'])}

def side_record(g,placements,marks,side,other=None):
    return {'side':side,**source_record(g),'sources':[source_record(g)]+([source_record(other)] if other else []),'placements':placements,'marks':marks}

def make_plan(source,options,*,allow_blank=False,inspection=None):
    if isinstance(options,dict) and "machine" in options:
        base=dict(options);machine=base.pop("machine")
        if (not isinstance(machine,dict) or set(machine)!={'name','checked','modified'}
            or not isinstance(machine['name'],str) or not machine['name'].strip()
            or len(machine['name'])>80 or not machine['name'].isprintable()
            or any(type(machine[k]) is not bool for k in ('checked','modified'))
            or (machine['modified'] and machine['checked'])):
            raise ValueError('invalid machine profile metadata')
        plan=make_plan(source,base,allow_blank=allow_blank,inspection=inspection)
        plan['options']['machine']=dict(machine)
        return plan
    if isinstance(options,dict) and "press" in options:
        from press_marks import decorate
        base=dict(options);raw=base.pop("press")
        return decorate(make_plan(source,base,allow_blank=allow_blank,inspection=inspection),raw)
    if isinstance(options,dict) and options.get("mode")=="cut_stack":
        from cutstack import make_plan as cutstack_plan
        return cutstack_plan(source,options)
    if isinstance(options,dict) and options.get("mode")=="gang":
        from gang import make_plan as gang_plan
        return gang_plan(source,options)
    if isinstance(options,dict) and options.get("mode")=="fold_signature":
        from fold_signature import make_plan as fold_plan
        return fold_plan(source,options)
    if isinstance(options,dict) and options.get("mode")=="manual":
        from manual_impose import make_plan as manual_plan
        return manual_plan(source,options)
    if isinstance(options,dict) and options.get("mode")=="binding":
        from binding import make_plan as binding_plan
        return binding_plan(source,options)
    if isinstance(options,dict) and options.get("mode")=="booklet":
        from booklet import make_plan as booklet_plan
        return booklet_plan(source,options)
    o=normalize(options);report=inspection if inspection is not None else inspect_pdf(source);front=page_geometry(report,o['page'],D(o['bleed_mm']))
    back=page_geometry(report,o['back_page'],D(o['bleed_mm'])) if 'back_page' in o else None
    if back and any(abs(a-b)>EPS for a,b in zip(front['size'],back['size'])):raise ValueError('front and back displayed TrimBox sizes must match; no scaling')
    with Path(source).open('rb') as f:
        reader=PdfReader(f,strict=True);ensure_supported(reader);meta=metadata_actions(reader,o['metadata_policy'])
        for g in (front,back):
            if g:
                page=reader.pages[g['page']-1]
                if not (allow_blank and is_proven_blank(page)):check_artwork(page,reader,reserved_name=False)
        if set(reader.root_object)-{'/Type','/Pages','/OutputIntents','/Metadata','/Version','/Lang'}:raise ValueError('unsupported catalog features for imposition')
    sw,sh=map(D,o['sheet_mm']);ml,mt,mr,mb=map(D,o['margins_mm']);gx,gy=map(D,o['gap_mm'])
    safe=(ml,mb,sw-mr,sh-mt);shared=safe
    if back:
        dx,dy=map(D,o['back_offset_mm']);turn=o['turn']
        inverse=reflect_box((safe[0]-dx,safe[1]-dy,safe[2]-dx,safe[3]-dy),sw,sh,turn)
        shared=(max(safe[0],inverse[0]),max(safe[1],inverse[1]),min(safe[2],inverse[2]),min(safe[3],inverse[3]))
    # Reserve dedicated space for marks before optimizing; both sides respect the same configured print margins.
    area=inset(shared,reserve(o['marks']))
    common=back is not None and o['duplex_layout']=='shared'
    if common:
        # A shared forme places front artwork in one half, back artwork in
        # the reflected half. The central bleed-to-bleed gap is also enforced.
        if turn=='left_right':area=(area[0],area[1],min(area[2],(sw-gx)/2),area[3])
        else:area=(area[0],area[1],area[2],min(area[3],(sh-gy)/2))
    w=area[2]-area[0];h=area[3]-area[1]
    if w<=0 or h<=0:raise ValueError('margins, turn or mark reserve leave no printable area')
    sizes={}
    for r in (0,90):
        m=(*linear((front['rotation']+r)%360,front['unit']),0,0);box=transformed(front['clip'],m)
        sizes[r]=(pt_to_mm(box[2]-box[0]),pt_to_mm(box[3]-box[1]))
    if min(*sizes[0])<D('.1'):raise ValueError('source too small')
    layout,algorithm=packing(w,h,sizes,gx,gy,o['rotation'],o.get('grid'),o.get('limit'))
    extent_x=max(x+sizes[r][0] for x,y,r in layout);extent_y=max(y+sizes[r][1] for x,y,r in layout)
    ox=area[0]+(w-extent_x)/2;oy=area[1]+(h-extent_y)/2
    placements=[placement(front,i,r,x+ox,y+oy) for i,(x,y,r) in enumerate(layout,1)]
    validate_positions(placements,safe)
    marks=mark_plan(placements,shared,o['marks']) if not common else None
    sides=[side_record(front,placements,marks,'front')]
    if back:
        reverse=[]
        for p in placements:
            target=reflect_box(rect(p['trim_mm']),sw,sh,turn,(dx,dy))
            r=(-p['rotation'])%360 if turn=='left_right' else (180-p['rotation'])%360
            q=placement(back,p['number'],r,target[0],target[1],align_trim=True)
            if any(abs(a-b)>EPS for a,b in zip(target,rect(q['trim_mm']))):raise ValueError('back trim alignment mismatch')
            reverse.append(q)
        validate_positions(reverse,safe)
        if common:
            if 2*len(placements)>MAX_PLACEMENTS:raise ValueError('shared forme exceeds 1000 total placements; set limit per half')
            # One physical form prints both halves; after turning, each use
            # receives its opposite face. Number pairs explicitly.
            for i,q in enumerate(reverse,len(placements)+1):q['pair_number']=q['number'];q['number']=i
            for p in placements:p['pair_number']=p['number']
            placements=placements+reverse;validate_positions(placements,safe)
            marks=symmetric_marks(mark_plan(placements,shared,o['marks']),placements,shared,sw,sh,turn)
            sides=[side_record(front,placements,marks,'shared',back)]
        else:sides.append(side_record(back,reverse,reflected_marks(marks,reverse,safe,sw,sh,turn,(dx,dy)),'back'))
    tw,th=front['size'];util=100*tw*th*len(placements)/(sw*sh)
    return {'version':2,'kind':'step_repeat','options':o,'source_sha256':report['source_sha256'],'source_trim_mm':strings((tw,th)),'source_clip_pdf':strings(front['clip']),'source_rotation':front['rotation'],'source_user_unit':str(front['unit']),'metadata_changes':meta,'algorithm':algorithm,'fit_tolerance_mm':str(EPS),'placements':placements,'count':len(placements),'finished_per_sheet':len(placements),'trim_utilization_percent':str(util.quantize(D('.01'))),'shared_printable_mm':strings(shared),'sides':sides,'artwork_coverage_verified':False,'production_approved':False,'requires_explicit_approval':True}

def resource_name(plan,side,page):
    if plan['kind'] in ('cut_stack','gang','booklet','fold_signature','binding','manual'):return '/PPSource'+str(page)
    return '/PPImposeSource' if page==side['page'] else '/PPImposeBack'

def artwork_bytes(page):
    content=page.get_contents()
    return content.get_data() if content is not None else b''

def commands(plan,side=None):
    side=side or plan['sides'][0];result=[]
    for p in side['placements']:
        clip=b''
        if 'output_clip_mm' in p:
            x,y,r,t=map(mm_to_pt,p['output_clip_mm']);clip=(' '.join(fmt(v) for v in (x,y,r-x,t-y))+' re W n\n').encode()
        result.append(b'q\n'+clip+(' '.join(fmt(v) for v in p['matrix'])+' cm\n'+resource_name(plan,side,p['page'])+' Do\nQ\n').encode())
    from press_marks import commands as press_commands
    return b''.join(result)+mark_commands(side['marks'],plan['options']['marks'])+press_commands(side)

def requires_registration(plan,side):
    return any(m['kind']=='registration' or plan['options']['marks']['crop_color']=='registration' for m in side['marks']['segments'])

def apply(source,plan,output,audit,approved=False):
    if approved is not True:raise ValueError('explicit approval required')
    source,output,audit=map(Path,(source,output,audit))
    if len({p.resolve() for p in (source,output,audit)})!=3 or output.exists() or audit.exists():raise ValueError('new separate output and audit required')
    with tempfile.TemporaryDirectory(prefix='printpilot-impose-') as name:
        snap=Path(name)/'source.pdf';candidate=Path(name)/'sheet.pdf'
        with source.open('rb') as f:snap.write_bytes(f.read(MAX_BYTES+1))
        if snap.stat().st_size>MAX_BYTES or digest(snap)!=plan.get('source_sha256'):raise ValueError('source revision differs')
        if make_plan(snap,plan['options'])!=plan:raise ValueError('plan mismatch')
        with snap.open('rb') as f:
            old=PdfReader(f,strict=True);writer=PdfWriter(clone_from=old,strict=True,keep_initial_header=True);meta=plan['metadata_changes'];refs=[];form_cache={}
            for side in plan['sides']:
                objects=Dict()
                for j,src in enumerate(side['sources']):
                    key=(src['page'],tuple(src['source_clip_pdf']))
                    if key not in form_cache:
                        page=writer.pages[src['page']-1]
                        form=Stream();form.set_data(artwork_bytes(page));form.update(Dict({N('/Type'):N('/XObject'),N('/Subtype'):N('/Form'),N('/FormType'):Num(1),N('/BBox'):Rect(rect(src['source_clip_pdf'])),N('/Resources'):copy_dict(res(page))}))
                        form_cache[key]=writer._add_object(form.flate_encode())
                    objects[N(resource_name(plan,side,src['page']))]=form_cache[key]
                refs.append(objects)
            for i in range(len(writer.pages)-1,-1,-1):writer.remove_page(i,clean=True)
            for side,objects in zip(plan['sides'],refs):
                sw,sh=(mm_to_pt(v) for v in side.get('sheet_mm',plan['options']['sheet_mm']))
                sheet=writer.add_blank_page(float(sw),float(sh))
                for key in ('/MediaBox','/CropBox','/TrimBox','/BleedBox'):sheet[N(key)]=Rect((0,0,sw,sh))
                resources=Dict({N('/XObject'):objects})
                if requires_registration(plan,side):resources[N('/ColorSpace')]=Dict({N('/PPRegistration'):registration_space()})
                sheet[N('/Resources')]=resources;content=Stream();content.set_data(commands(plan,side));sheet[N('/Contents')]=writer._add_object(content)
            if meta['remove_xmp']:writer.root_object.pop(N('/Metadata'),None)
            for k in meta['remove_info_keys']:
                if writer._info is not None:writer._info.get_object().pop(N(k),None)
            writer.compress_identical_objects(remove_duplicates=False,remove_unreferenced=True);writer.write(candidate)
            with candidate.open('rb') as cf:
                new=PdfReader(cf,strict=True)
                if len(new.pages)!=len(plan['sides']):raise ValueError('output sheet page count mismatch')
                for p,side in zip(new.pages,plan['sides']):
                    sw,sh=(mm_to_pt(v) for v in side.get('sheet_mm',plan['options']['sheet_mm']))
                    if p.rotation or p.user_unit!=1 or any(not same_box((0,0,sw,sh),p[key],1) for key in ('/MediaBox','/TrimBox','/CropBox','/BleedBox')):raise ValueError('output sheet geometry mismatch')
                    if p.get_contents().get_data()!=commands(plan,side):raise ValueError('output placement command mismatch')
                    for j,src in enumerate(side['sources']):
                        orig=old.pages[src['page']-1];form=res(p)['/XObject'][resource_name(plan,side,src['page'])].get_object()
                        if form.get_data()!=artwork_bytes(orig) or signature(res(form))!=signature(res(orig)) or not same_box(src['source_clip_pdf'],form['/BBox'],src['source_user_unit']):raise ValueError('output artwork verification mismatch')
                    if requires_registration(plan,side) and signature(res(p)['/ColorSpace']['/PPRegistration'])!=signature(registration_space()):raise ValueError('registration color mismatch')
                if metadata_fingerprint(old,meta)!=metadata_fingerprint(new,meta) or (meta['remove_xmp'] and '/Metadata' in new.root_object) or any(k in (new.metadata or {}) for k in meta['remove_info_keys']):raise ValueError('output metadata mismatch')
        report={'plan':plan,'source_sha256':digest(snap),'output_sha256':digest(candidate),'verification':'sheet boxes, form content/resources, placement commands, metadata and source revision verified','production_approved':False}
        created=[]
        try:
            for path,data in ((output,candidate.read_bytes()),(audit,json.dumps(report,indent=2).encode())):
                with path.open('xb') as f:created.append(path);f.write(data)
        except BaseException:
            for path in created:path.unlink(missing_ok=True)
            raise
        return report

def main():
    parser=argparse.ArgumentParser();sub=parser.add_subparsers(dest='command',required=True)
    p=sub.add_parser('plan');p.add_argument('source');p.add_argument('options',help='JSON options file')
    p=sub.add_parser('apply');p.add_argument('source');p.add_argument('plan');p.add_argument('output');p.add_argument('audit');p.add_argument('--approve',action='store_true')
    a=parser.parse_args()
    try:
        if a.command=='plan':print(json.dumps(make_plan(a.source,json.loads(Path(a.options).read_text())),indent=2))
        else:apply(a.source,json.loads(Path(a.plan).read_text()),a.output,a.audit,a.approve)
    except (OSError,ValueError,TypeError,KeyError,AttributeError,ArithmeticError) as e:parser.exit(2,f'Imposition stopped: {e}\n')

if __name__=='__main__':main()
