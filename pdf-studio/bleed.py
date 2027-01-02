"""Conservative vector-preserving bleed planning/generation on a separate PDF.
Mirrored edge zones are synthetic artwork, never proof of a production-ready bleed.
"""
import argparse,json,tempfile
from decimal import Decimal as D
from pathlib import Path
from pypdf import PdfReader,PdfWriter
from pypdf.generic import NameObject as N,DictionaryObject as Dict,ArrayObject as Arr,RectangleObject as Rect,DecodedStreamObject as Stream,ContentStream,NumberObject as Num
from correction import ensure_supported,signature,digest,same_box
from geometry import mm_to_pt
from bleed_edges import stretches,background,marks,without_marks
from inspection import inspect_pdf,contains,MAX_BYTES,decimal
from pdf_color import metadata_actions,metadata_fingerprint,copy_dict,res,mapping

MAX_BLEED_MM=D('30')
OPS=set(b'q Q cm w J j M d i m l c v y h re S s f F f* B B* b b* n W W* BT ET Tc Tw Tz TL Tf Tr Ts Td TD Tm T* Tj TJ rg RG g G k K cs CS sc SC scn SCN Do'.split())|{b"'",b'"'}


def display_to_pdf(margins,rotation):
    l,t,r,b=margins
    return {0:(l,b,r,t),90:(t,l,b,r),180:(r,t,l,b),270:(b,r,t,l)}[rotation]


def union(a,b):return (min(a[0],b[0]),min(a[1],b[1]),max(a[2],b[2]),max(a[3],b[3]))
def fmt(v):return format(D(str(v)).quantize(D('0.00000001')),'f').rstrip('0').rstrip('.') if v else '0'
def strings(box):return [str(v) for v in box]
def rect(box):return tuple(D(v) for v in box)
def equal(a,b):return all(abs(x-y)<=D('0.000001') for x,y in zip(a,b))


def mirrors(inner,outer):
    """Disjoint rectangular clips outside protected inner rect, reflected onto it."""
    l,b,r,t=inner;ol,ob,orr,ot=outer
    if max(l-ol,orr-r)>r-l or max(b-ob,ot-t)>t-b:raise ValueError('requested extension exceeds mirrorable source span')
    gridx=[(ol,l,-1,2*l),(l,r,1,0),(r,orr,-1,2*r)]
    gridy=[(ob,b,-1,2*b),(b,t,1,0),(t,ot,-1,2*t)]
    result=[]
    for i,(x0,x1,sx,tx) in enumerate(gridx):
        for j,(y0,y1,sy,ty) in enumerate(gridy):
            if (i,j)==(1,1) or x1<=x0 or y1<=y0:continue
            result.append({'clip_pdf':strings((x0,y0,x1,y1)),'matrix':strings((sx,0,0,sy,tx,ty))})
    return result


def check_artwork(owner,reader,form=False,active=frozenset(),depth=0,reserved_name=True):
    if depth>8 or id(owner) in active or '/Group' in owner:raise ValueError('complex transparency group or form recursion')
    resources=res(owner);spaces=mapping(resources,'/ColorSpace')
    if '/Pattern' in resources or '/Shading' in resources:raise ValueError('pattern, shading or graphics-state resources require separate verification')
    if reserved_name and '/PPBleedOriginal' in mapping(resources,'/XObject'):raise ValueError('reserved bleed resource name exists')
    content=ContentStream(owner,reader) if form else owner.get_contents();ops=content.operations if content is not None else []
    if not ops or len(ops)>200000:raise ValueError('blank or excessive content operations')
    stack=0;in_text=False
    for operands,op in ops:
        if op==b'gs':raise ValueError('Verwendeter Grafikzustand erfordert eine gesonderte Prüfung.')
        if op not in OPS:raise ValueError('unsupported artwork operator '+op.decode(errors='replace'))
        if op==b'q':stack+=1
        elif op==b'Q':
            stack-=1
            if stack<0:raise ValueError('unbalanced graphics stack')
        elif op==b'BT':
            if in_text:raise ValueError('nested text object')
            in_text=True
        elif op==b'ET':
            if not in_text:raise ValueError('unbalanced text object')
            in_text=False
        elif op in (b'cs',b'CS'):
            name=operands[0];space=spaces.get(name)
            if str(name)=='/Pattern' or (space is not None and isinstance(space.get_object(),Arr) and str(space.get_object()[0])=='/Pattern'):raise ValueError('pattern color space')
        elif op==b'Tf':
            font=mapping(resources,'/Font').get(operands[0]);font=font.get_object() if font else None
            if font is None or str(font.get('/Subtype'))=='/Type3':raise ValueError('unresolved or Type3 font')
        elif op==b'Do':
            obj=mapping(resources,'/XObject').get(operands[0]);obj=obj.get_object() if obj is not None else None
            if obj is None:raise ValueError('unresolved XObject')
            kind=str(obj.get('/Subtype'))
            if kind=='/Image':
                if any(k in obj for k in ('/Mask','/SMask','/ImageMask','/SMaskInData','/OC','/F')):raise ValueError('masked or external image')
            elif kind=='/Form':
                if '/Resources' not in obj or any(k in obj for k in ('/Group','/OC','/Ref','/Metadata','/StructParent','/StructParents','/F')):raise ValueError('complex form')
                check_artwork(obj,reader,True,active|{id(owner)},depth+1,reserved_name)
            else:raise ValueError('unsupported XObject')
    if stack or in_text:raise ValueError('unbalanced artwork state')


def valid_margins(value):
    if not isinstance(value,(list,tuple)) or len(value)!=4:raise ValueError('four margins in display order left/top/right/bottom required')
    vals=tuple(decimal(v) for v in value)
    if any(v<0 or v>MAX_BLEED_MM for v in vals):raise ValueError('bleed margins must be 0–30 mm')
    return vals


def make_plan(source,mode,margins,pages=None,per_page=None,metadata_policy='preserve'):
    if mode not in ('mirror','stretch','background','marks','box_only'):raise ValueError('unsupported bleed mode')
    source=Path(source);before=inspect_pdf(source);default=valid_margins(margins)
    if pages is not None and (not isinstance(pages,list) or not pages or any(type(i) is not int or not 1<=i<=before['page_count'] for i in pages) or len(set(pages))!=len(pages)):raise ValueError('invalid page selection')
    selected=sorted(pages) if pages else list(range(1,before['page_count']+1))
    if per_page is None:per_page={}
    if not isinstance(per_page,dict) or any(str(i) not in {str(n) for n in selected} for i in per_page):raise ValueError('invalid page override')
    overrides={str(i):valid_margins(v) for i,v in per_page.items()};actions=[];skipped=[]
    with source.open('rb') as stream:
        reader=PdfReader(stream,strict=True);ensure_supported(reader);meta=metadata_actions(reader,metadata_policy)
        for number in selected:
            item=before['pages'][number-1];boxes=item.get('boxes',{});issues=set(item['issues'])
            if not boxes or boxes['TrimBox']['source']!='defined' or issues-{'BLEEDBOX_MISSING'}:
                skipped.append({'page':number,'reason':'missing explicit TrimBox or invalid geometry'});continue
            unit=D(item['user_unit']);trim=rect(boxes['TrimBox']['coordinates_pdf']);media=rect(boxes['MediaBox']['coordinates_pdf']);crop=rect(boxes['CropBox']['coordinates_pdf'])
            requested=overrides.get(str(number),default);l,b,r,t=(mm_to_pt(v)/unit for v in display_to_pdf(requested,item['rotation']))
            wanted=(trim[0]-l,trim[1]-b,trim[2]+r,trim[3]+t)
            explicit=boxes['BleedBox']['source']=='defined';existing=rect(boxes['BleedBox']['coordinates_pdf']) if explicit else trim
            target=union(wanted,existing)
            color=None
            indices=[]
            page=reader.pages[number-1]
            if mode=='marks':
                indices=marks(page,trim,existing,unit)
                if not indices:
                    skipped.append(dict(page=number,reason='Kein eindeutiger Satz aus acht Schnittmarken'))
                    continue
                target=existing
                bands=[]
                new_media,new_crop=media,crop
            elif mode=='background':
                if explicit and equal(existing,target) and background(page,target):
                    skipped.append(dict(page=number,reason='Hintergrund reicht bereits bis zur BleedBox'))
                    continue
                if not equal(crop,media) and not contains(crop,target):
                    skipped.append(dict(page=number,reason='Erweiterung würde verdeckte Seiteninhalte freilegen'))
                    continue
                color=background(page,trim)
                if not color or equal(target,trim):
                    skipped.append(dict(page=number,reason='Keine eindeutige farbige Hintergrundfläche oder kein Zielrand'))
                    continue
                bands=[]
                new_media,new_crop=union(media,target),union(crop,target)
            elif explicit and equal(existing,target):skipped.append({'page':number,'reason':'existing declared bleed box already meets request (artwork not verified)'});continue
            elif mode=='box_only':
                if not contains(media,target) or not contains(crop,target):skipped.append({'page':number,'reason':'requested box exceeds existing media/crop; no artwork generated in box-only mode'});continue
                bands=[];new_media=media;new_crop=crop
            else:
                # Preserve all previously accessible artwork and avoid overwriting marks
                # or silently declaring unknown content as real bleed.
                if not equal(media,existing) or not equal(crop,existing):skipped.append({'page':number,'reason':'media/crop do not match protected trim/declared bleed; existing surrounding artwork ambiguous'});continue
                try:
                    bands=stretches(existing,target,unit) if mode=='stretch' else mirrors(existing,target)
                    if bands:check_artwork(reader.pages[number-1],reader)
                except (ValueError,TypeError,KeyError,AttributeError) as exc:skipped.append({'page':number,'reason':str(exc)});continue
                new_media=union(media,target);new_crop=union(crop,target)
            actions.append({'page':number,'requested_mm_display_ltrb':strings(requested),'rotation':item['rotation'],'user_unit':str(unit),'protected_pdf':strings(existing),'trim_pdf':strings(trim),'old_media_pdf':strings(media),'old_crop_pdf':strings(crop),'new_media_pdf':strings(new_media),'new_crop_pdf':strings(new_crop),'new_bleed_pdf':strings(target),'bands':bands,'background':color,'mark_strokes':indices,'synthetic_bleed':bool(bands or color),'artwork_coverage_verified':False})
    return {'version':1,'kind':'bleed','mode':mode,'source_sha256':before['source_sha256'],'default_margins_mm_ltrb':strings(default),'pages':selected,'per_page':{k:strings(v) for k,v in overrides.items()},'metadata_changes':meta,'actions':actions,'skipped':skipped,'requires_explicit_approval':True,'production_approved':False}


def stream(writer,data):
    obj=Stream();obj.set_data(data);return writer._add_object(obj)


def clip_command(box):
    x0,y0,x1,y1=rect(box);return (' '.join(fmt(v) for v in (x0,y0,x1-x0,y1-y0))+' re W n\n').encode()


def mirror_commands(action):
    result=b''
    for band in action['bands']:
        matrix=' '.join(fmt(D(v)) for v in band['matrix']).encode()
        result+=b'q\n'+clip_command(band['clip_pdf'])+matrix+b' cm\n/PPBleedOriginal Do\nQ\n'
    return result


def underlay(action):
    commands=['q']
    color=action['background']
    commands.append(' '.join(map(fmt,color['values']))+' '+color['op'])
    for key in ('new_bleed_pdf','trim_pdf'):
        l,b,r,t=rect(action[key])
        commands.append(' '.join(map(fmt,(l,b,r-l,t-b)))+' re')
    return ('\n'.join(commands)+' f*\nQ\nq\n').encode()+clip_command(action['old_media_pdf'])


def raw_stream_refs(page):
    obj=page.raw_get('/Contents') if '/Contents' in page else None
    if obj is None:return []
    resolved=obj.get_object()
    return list(resolved) if isinstance(resolved,Arr) else [obj]


def apply(source,plan,output,audit,approved=False):
    if approved is not True:raise ValueError('explicit approval required')
    source,output,audit=map(Path,(source,output,audit))
    if len({x.resolve() for x in (source,output,audit)})!=3 or output.exists() or audit.exists():raise ValueError('new separate output and audit required')
    with tempfile.TemporaryDirectory(prefix='printpilot-bleed-') as name:
        root=Path(name);snapshot=root/'source.pdf';candidate=root/'output.pdf'
        with source.open('rb') as inp:snapshot.write_bytes(inp.read(MAX_BYTES+1))
        if snapshot.stat().st_size>MAX_BYTES or digest(snapshot)!=plan.get('source_sha256'):raise ValueError('source revision differs')
        expected=make_plan(snapshot,plan['mode'],plan['default_margins_mm_ltrb'],plan['pages'],plan['per_page'],plan['metadata_changes']['policy'])
        if expected!=plan or not plan['actions']:raise ValueError('plan mismatch or no eligible pages')
        before=inspect_pdf(snapshot);actions={a['page']:a for a in plan['actions']};changes=plan['metadata_changes']
        with snapshot.open('rb') as inp:
            reader=PdfReader(inp,strict=True);writer=PdfWriter(clone_from=reader,strict=True,keep_initial_header=True)
            if changes['remove_xmp']:writer.root_object.pop(N('/Metadata'),None)
            for k in changes['remove_info_keys']:
                if writer._info is not None:writer._info.get_object().pop(N(k),None)
            for n,a in actions.items():
                page=writer.pages[n-1]
                if a['mark_strokes']:
                    cleaned=without_marks(page,a['mark_strokes'])
                    if cleaned is None:raise ValueError('Schnittmarken nicht eindeutig')
                    page[N('/Contents')]=stream(writer,cleaned)
                    continue
                if a['background']:
                    page[N('/Contents')]=Arr([stream(writer,underlay(a)),*raw_stream_refs(page),stream(writer,b'Q\n')])
                    page[N('/MediaBox')]=Rect(rect(a['new_media_pdf']))
                    page[N('/CropBox')]=Rect(rect(a['new_crop_pdf']))
                if a['bands']:
                    resources=copy_dict(res(page));objects=copy_dict(mapping(resources,'/XObject'));form=Stream();form.set_data(page.get_contents().get_data());form.update(Dict({N('/Type'):N('/XObject'),N('/Subtype'):N('/Form'),N('/FormType'):Num(1),N('/BBox'):Rect(rect(a['protected_pdf'])),N('/Resources'):copy_dict(resources)}));objects[N('/PPBleedOriginal')]=writer._add_object(form.flate_encode());resources[N('/XObject')]=objects;page[N('/Resources')]=resources
                    original=raw_stream_refs(page);prefix=stream(writer,mirror_commands(a)+b'q\n'+clip_command(a['protected_pdf']));suffix=stream(writer,b'Q\n');page[N('/Contents')]=Arr([prefix,*original,suffix])
                    page[N('/MediaBox')]=Rect(rect(a['new_media_pdf']));page[N('/CropBox')]=Rect(rect(a['new_crop_pdf']))
                page[N('/BleedBox')]=Rect(rect(a['new_bleed_pdf']))
            writer.write(candidate)
        after=inspect_pdf(candidate)
        if before['page_count']!=after['page_count']:raise ValueError('page count changed')
        with snapshot.open('rb') as a,candidate.open('rb') as b:
            old=PdfReader(a,strict=True);new=PdfReader(b,strict=True)
            if metadata_fingerprint(old,changes)!=metadata_fingerprint(new,changes):raise ValueError('unexpected catalog/metadata change')
            if changes['remove_xmp'] and '/Metadata' in new.root_object:raise ValueError('active XMP not removed')
            if any(k in (new.metadata or {}) for k in changes['remove_info_keys']):raise ValueError('PDF/X declaration not removed')
            for number,(p,q) in enumerate(zip(old.pages,new.pages),1):
                action=actions.get(number);old_geo=before['pages'][number-1];new_geo=after['pages'][number-1]
                if not action:
                    def unchanged(page):d=copy_dict(page);d.pop(N('/Parent'),None);return signature(d)
                    if unchanged(p)!=unchanged(q):raise ValueError('untouched page changed')
                    continue
                if action['mark_strokes']:
                    if old_geo!=new_geo or q.get_contents().get_data()!=without_marks(p,action['mark_strokes']):
                        raise ValueError('Schnittmarkenprüfung fehlgeschlagen')
                    def other(page):
                        return signature(Dict({k:page.raw_get(k) for k in page if k not in ('/Parent','/Contents')}))
                    if other(p)!=other(q):raise ValueError('Seiteneigenschaften verändert')
                    continue
                if new_geo['issues'] or old_geo['rotation']!=new_geo['rotation'] or old_geo['user_unit']!=new_geo['user_unit']:raise ValueError('output geometry recheck failed')
                for key,expected_box in (('TrimBox',action['trim_pdf']),('MediaBox',action['new_media_pdf']),('CropBox',action['new_crop_pdf']),('BleedBox',action['new_bleed_pdf'])):
                    if not same_box(expected_box,new_geo['boxes'][key]['coordinates_pdf'],action['user_unit']):raise ValueError(f'{key} mismatch')
                if old_geo['boxes']['ArtBox']['source']=='defined' and old_geo['boxes']['ArtBox']!=new_geo['boxes']['ArtBox']:raise ValueError('defined ArtBox changed')
                def rest(page):
                    d=copy_dict(page)
                    for key in ('/Parent','/Contents','/Resources','/MediaBox','/CropBox','/BleedBox'):d.pop(N(key),None)
                    return signature(d)
                if rest(p)!=rest(q):raise ValueError('unexpected page dictionary change')
                if action['background']:
                    refs=raw_stream_refs(q)
                    if (refs[0].get_object().get_data()!=underlay(action) or
                        refs[-1].get_object().get_data()!=b'Q\n' or
                        signature(Arr(refs[1:-1]))!=signature(Arr(raw_stream_refs(p))) or
                        signature(res(q))!=signature(res(p))):
                        raise ValueError('Hintergrundprüfung fehlgeschlagen')
                elif action['bands']:
                    refs=raw_stream_refs(q);original=raw_stream_refs(p)
                    if len(refs)!=len(original)+2 or signature(Arr(refs[1:-1]))!=signature(Arr(original)):raise ValueError('original stream bytes changed')
                    if refs[0].get_object().get_data()!=mirror_commands(action)+b'q\n'+clip_command(action['protected_pdf']) or refs[-1].get_object().get_data()!=b'Q\n':raise ValueError('generated clipping/mirror commands changed')
                    resources=copy_dict(res(q));objects=copy_dict(mapping(resources,'/XObject'));form=objects.pop(N('/PPBleedOriginal')).get_object()
                    if objects or '/XObject' in res(p):resources[N('/XObject')]=objects
                    else:resources.pop(N('/XObject'),None)
                    if signature(resources)!=signature(res(p)) or signature(res(form))!=signature(res(p)) or form.get_data()!=p.get_contents().get_data():raise ValueError('original content or resources changed')
                    if not same_box(action['protected_pdf'],form['/BBox'],action['user_unit']):raise ValueError('mirror source bounding box changed')
                elif signature(Arr(raw_stream_refs(p)))!=signature(Arr(raw_stream_refs(q))) or signature(res(p))!=signature(res(q)):raise ValueError('box-only operation changed content')
        report={'plan':plan,'applied':True,'source_sha256':before['source_sha256'],'output_sha256':after['source_sha256'],'before':before,'after':after,'verification':'geometry, resources, planned stream changes and untouched pages verified','artwork_coverage_verified':False,'production_approved':False}
        created=[]
        try:
            for path,data in ((output,candidate.read_bytes()),(audit,json.dumps(report,indent=2).encode())):
                with path.open('xb') as f:created.append(path);f.write(data)
        except BaseException:
            for p in created:p.unlink(missing_ok=True)
            raise
        return report


def main():
    p=argparse.ArgumentParser();sub=p.add_subparsers(dest='command',required=True)
    plan=sub.add_parser('plan');plan.add_argument('source');plan.add_argument('mode',choices=('mirror','stretch','background','marks','box_only'));plan.add_argument('--margins',nargs=4,required=True,metavar=('LEFT','TOP','RIGHT','BOTTOM'));plan.add_argument('--pages',nargs='+',type=int);plan.add_argument('--per-page',help='JSON page-specific four-margin overrides');plan.add_argument('--working-copy',action='store_true')
    edit=sub.add_parser('apply');edit.add_argument('source');edit.add_argument('plan');edit.add_argument('output');edit.add_argument('audit');edit.add_argument('--approve',action='store_true')
    args=p.parse_args()
    try:
        if args.command=='plan':print(json.dumps(make_plan(args.source,args.mode,args.margins,args.pages,json.loads(args.per_page) if args.per_page else None,'working_copy' if args.working_copy else 'preserve'),indent=2))
        else:apply(args.source,json.loads(Path(args.plan).read_text()),args.output,args.audit,args.approve)
    except (OSError,ValueError,TypeError,KeyError,AttributeError,ArithmeticError) as error:p.exit(2,f'Bleed correction stopped: {error}\n')

if __name__=='__main__':main()
