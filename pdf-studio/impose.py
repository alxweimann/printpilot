"""Step & Repeat: deterministic band packing and vector PDF sheets, no fit scaling."""
import argparse,json,tempfile
from decimal import Decimal as D
from pathlib import Path
from pypdf import PdfReader,PdfWriter
from pypdf.generic import NameObject as N,DictionaryObject as Dict,RectangleObject as Rect,DecodedStreamObject as Stream,NumberObject as Num
from geometry import mm_to_pt,pt_to_mm
from inspection import inspect_pdf,contains,decimal,MAX_BYTES
from correction import ensure_supported,signature,digest,same_box
from pdf_color import metadata_actions,metadata_fingerprint,res,copy_dict
from bleed import check_artwork,fmt,strings,rect

MAX_PLACEMENTS=1000
EPS=D('0.00001')  # mm: tolerance for PDF box serialization and nominal sheet fit

def values(v,n,lo,hi):
    if not isinstance(v,(list,tuple)) or len(v)!=n:raise ValueError('invalid dimensions')
    a=tuple(decimal(i) for i in v)
    if any(not lo<=i<=hi for i in a):raise ValueError('dimensions outside supported limits')
    return a

def normalize(o):
    required={'page','sheet_mm','margins_mm','bleed_mm','gap_mm','rotation'}
    if not isinstance(o,dict) or not required<=o.keys() or o.keys()-required-{'grid','limit','metadata_policy'}:raise ValueError('invalid layout settings')
    if type(o['page']) is not int or o['page']<1:raise ValueError('invalid source page')
    if o['rotation'] not in ('auto','0','90'):raise ValueError('invalid orientation')
    out={'page':o['page'],'sheet_mm':strings(values(o['sheet_mm'],2,10,2000)),'margins_mm':strings(values(o['margins_mm'],4,0,1000)),
        'bleed_mm':str(values([o['bleed_mm']],1,0,30)[0]),'gap_mm':strings(values(o['gap_mm'],2,0,1000)),
        'rotation':o['rotation'],'metadata_policy':o.get('metadata_policy','preserve')}
    if 'limit' in o:
        if type(o['limit']) is not int or not 1<=o['limit']<=MAX_PLACEMENTS:raise ValueError('invalid placement limit')
        out['limit']=o['limit']
    if 'grid' in o:
        g=o['grid']
        if not isinstance(g,list) or len(g)!=2 or any(type(i) is not int or i<1 for i in g) or g[0]*g[1]>MAX_PLACEMENTS:raise ValueError('invalid columns/rows')
        if o['rotation']=='auto':raise ValueError('grid requires fixed orientation')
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

def make_plan(source,options):
    o=normalize(options);report=inspect_pdf(source);n=o['page']
    if n>report['page_count']:raise ValueError('source page does not exist')
    g=report['pages'][n-1]
    if any(i!='BLEEDBOX_MISSING' for i in g['issues']):raise ValueError('explicit valid TrimBox and page geometry required')
    boxes=g['boxes'];trim=rect(boxes['TrimBox']['coordinates_pdf']);unit=D(g['user_unit']);base=g['rotation'];margin=D(o['bleed_mm'])
    if margin and boxes['BleedBox']['source']!='defined':raise ValueError('positive bleed requires explicitly defined BleedBox')
    bleed=rect(boxes['BleedBox']['coordinates_pdf']) if margin else trim
    if not contains(rect(boxes['CropBox']['coordinates_pdf']),bleed):raise ValueError('source bleed outside CropBox')
    avail=(trim[0]-bleed[0],trim[1]-bleed[1],bleed[2]-trim[2],bleed[3]-trim[3]);wanted=mm_to_pt(margin)/unit
    if any(pt_to_mm((wanted-i)*unit)>EPS for i in avail):raise ValueError('requested bleed exceeds declared source bleed; use Bleed Engine first')
    l,b,r,t=(min(i,wanted) for i in avail);clip=(trim[0]-l,trim[1]-b,trim[2]+r,trim[3]+t)
    with Path(source).open('rb') as f:
        reader=PdfReader(f,strict=True);ensure_supported(reader);meta=metadata_actions(reader,o['metadata_policy'])
        # Fail closed for non-print page features and complex graphics until tested.
        check_artwork(reader.pages[n-1],reader,reserved_name=False)
        if set(reader.root_object)-{'/Type','/Pages','/OutputIntents','/Metadata','/Version','/Lang'}:raise ValueError('unsupported catalog features for imposition')
    sw,sh=map(D,o['sheet_mm']);ml,mt,mr,mb=map(D,o['margins_mm']);gx,gy=map(D,o['gap_mm']);w=sw-ml-mr;h=sh-mt-mb
    if w<=0 or h<=0:raise ValueError('margins leave no printable area')
    raw={};sizes={}
    for r in (0,90):
        m=(*linear((base+r)%360,unit),0,0);box=transformed(clip,m);raw[r]=(m,box);sizes[r]=(pt_to_mm(box[2]-box[0]),pt_to_mm(box[3]-box[1]))
    if min(*sizes[0])<D('.1'):raise ValueError('source too small')
    layout,algorithm=packing(w,h,sizes,gx,gy,o['rotation'],o.get('grid'),o.get('limit'))
    extent_x=max(x+sizes[r][0] for x,y,r in layout);extent_y=max(y+sizes[r][1] for x,y,r in layout)
    ox=ml+(w-extent_x)/2;oy=mb+(h-extent_y)/2;placements=[]
    for i,(x,y,r) in enumerate(layout,1):
        m,box=raw[r];a,b,c,d,_,_=m;e=mm_to_pt(x+ox)-box[0];f=mm_to_pt(y+oy)-box[1];m=(a,b,c,d,e,f)
        placements.append({'number':i,'page':n,'rotation':r,'matrix':strings(m),'trim_mm':strings(pt_to_mm(v) for v in transformed(trim,m)),'bleed_mm':strings(pt_to_mm(v) for v in transformed(clip,m))})
    # Explicit all-pairs check of bounds and non-overlap; unit conversion noise only.
    tol=D('0.00000001');safe=(ml,mb,sw-mr,sh-mt)
    rects=[rect(p['bleed_mm']) for p in placements]
    for i,(x0,y0,x1,y1) in enumerate(rects):
        if x0<safe[0]-EPS or y0<safe[1]-EPS or x1>safe[2]+EPS or y1>safe[3]+EPS:raise ValueError('placement outside printable area')
        for a,b,c,d in rects[:i]:
            if min(x1,c)-max(x0,a)>tol and min(y1,d)-max(y0,b)>tol:raise ValueError('overlapping placement')
    tw,th=map(D,boxes['TrimBox']['size_mm']);util=100*tw*th*len(placements)/(sw*sh)
    return {'version':1,'kind':'step_repeat','options':o,'source_sha256':report['source_sha256'],'source_trim_mm':strings((tw,th)),'source_clip_pdf':strings(clip),'source_rotation':base,'source_user_unit':str(unit),'metadata_changes':meta,'algorithm':algorithm,'fit_tolerance_mm':str(EPS),'placements':placements,'count':len(placements),'trim_utilization_percent':str(util.quantize(D('.01'))),'artwork_coverage_verified':False,'production_approved':False,'requires_explicit_approval':True}

def commands(plan):
    return b''.join(('q\n'+' '.join(fmt(v) for v in p['matrix'])+' cm\n/PPImposeSource Do\nQ\n').encode() for p in plan['placements'])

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
            old=PdfReader(f,strict=True);writer=PdfWriter(clone_from=old,strict=True,keep_initial_header=True);meta=plan['metadata_changes'];page=writer.pages[plan['options']['page']-1]
            form=Stream();form.set_data(page.get_contents().get_data());form.update(Dict({N('/Type'):N('/XObject'),N('/Subtype'):N('/Form'),N('/FormType'):Num(1),N('/BBox'):Rect(rect(plan['source_clip_pdf'])),N('/Resources'):copy_dict(res(page))}))
            ref=writer._add_object(form.flate_encode())
            for i in range(len(writer.pages)-1,-1,-1):writer.remove_page(i,clean=True)
            sw,sh=(mm_to_pt(v) for v in plan['options']['sheet_mm']);sheet=writer.add_blank_page(float(sw),float(sh))
            for key in ('/MediaBox','/CropBox','/TrimBox','/BleedBox'):sheet[N(key)]=Rect((0,0,sw,sh))
            sheet[N('/Resources')]=Dict({N('/XObject'):Dict({N('/PPImposeSource'):ref})});content=Stream();content.set_data(commands(plan));sheet[N('/Contents')]=writer._add_object(content)
            if meta['remove_xmp']:writer.root_object.pop(N('/Metadata'),None)
            for k in meta['remove_info_keys']:
                if writer._info is not None:writer._info.get_object().pop(N(k),None)
            writer.compress_identical_objects(remove_duplicates=False,remove_unreferenced=True);writer.write(candidate)
            with candidate.open('rb') as cf:
                new=PdfReader(cf,strict=True);p=new.pages[0];orig=old.pages[plan['options']['page']-1];form=res(p)['/XObject']['/PPImposeSource'].get_object()
                if len(new.pages)!=1 or p.rotation or p.user_unit!=1 or any(not same_box((0,0,sw,sh),p[key],1) for key in ('/MediaBox','/TrimBox','/CropBox','/BleedBox')):raise ValueError('output sheet geometry mismatch')
                if p.get_contents().get_data()!=commands(plan) or form.get_data()!=orig.get_contents().get_data() or signature(res(form))!=signature(res(orig)) or not same_box(plan['source_clip_pdf'],form['/BBox'],plan['source_user_unit']):raise ValueError('output artwork verification mismatch')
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
