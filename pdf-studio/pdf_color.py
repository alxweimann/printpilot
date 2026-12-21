"""Conservative PDF color correction for flat, directly painted page objects.
Unsupported pages are left unchanged; no document-wide color certification.
"""
import argparse
import hashlib
import io
import warnings
import xml.etree.ElementTree as ET
import json
import tempfile
from pathlib import Path
from pypdf import PdfReader,PdfWriter
from pypdf.generic import (NameObject as N, DictionaryObject as Dict, ArrayObject as Arr,
                           NumberObject as Num, FloatObject as Float, DecodedStreamObject as Stream,
                           ContentStream, TextStringObject)
from correction import ensure_supported, signature, catalog_fingerprint, digest
from inspection import inspect_pdf, MAX_BYTES
from color_engine import describe, read_profile, convert, convert_rgb_pixels, INTENTS

OPS=set(b'q Q cm w J j M d i m l c v y h re S s f F f* B B* b b* n W W* BT ET Tc Tw Tz TL Tf Tr Ts Td TD Tm T* Tj TJ'.split())|{b"'",b'"',b'rg',b'RG',b'g',b'G',b'k',b'K',b'Do'}
COLORS={b'rg':('fill','rgb'),b'RG':('stroke','rgb'),b'k':('fill','cmyk'),b'K':('stroke','cmyk'),b'g':('fill','gray'),b'G':('stroke','gray')}
MODES={'rgb_vectors','rgb_text','rgb_images','rgb_all','rich_black_text','assign_output_intent'}
MAX_ACTIONS=10000


def res(page):return page.get('/Resources',Dict()).get_object()
def mapping(resources,key):return resources.get(key,Dict()).get_object()
def copy_dict(value):return Dict({key:value.raw_get(key) for key in value.keys()})
def sha(data):return hashlib.sha256(data).hexdigest()

def image_supported(obj):
    if str(obj.get('/Subtype'))!='/Image' or str(obj.get('/ColorSpace'))!='/DeviceRGB' or int(obj.get('/BitsPerComponent',0))!=8:return False
    if any(key in obj for key in ('/SMask','/Mask','/Decode','/Alternates','/Intent','/Matte','/ImageMask','/SMaskInData','/F','/FFilter','/FDecodeParms','/OPI','/StructParent')):return False
    filters=obj.get('/Filter');names=[] if filters is None else list(filters) if isinstance(filters,Arr) else [filters]
    return len(names)<=1 and all(str(f) in ('/FlateDecode','/DCTDecode') for f in names) and not (any(str(f)=='/DCTDecode' for f in names) and '/DecodeParms' in obj)


def image_bytes(obj):
    width,height=int(obj['/Width']),int(obj['/Height'])
    if min(width,height)<=0 or width*height>20_000_000:raise ValueError('image dimensions exceed limit')
    data=obj.get_data()
    filters=obj.get('/Filter');names=list(filters) if isinstance(filters,Arr) else [filters]
    if any(str(f)=='/DCTDecode' for f in names):
        from PIL import Image
        with warnings.catch_warnings():
            warnings.simplefilter('error',Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(data)) as im:
                if im.format!='JPEG' or im.mode!='RGB' or im.size!=(width,height) or im.info.get('icc_profile') or im.getexif().get(274,1)!=1:raise ValueError('JPEG metadata, dimensions or color encoding not supported')
                im.load();data=im.tobytes()
    if len(data)!=width*height*3:raise ValueError('unexpected decoded RGB raster size')
    return data,width,height


def inspect_operators(page,reader=None,form=False):
    if '/Group' in page:raise ValueError('page transparency group')
    resources=res(page);spaces=mapping(resources,'/ColorSpace')
    if any(key in spaces for key in ('/DefaultRGB','/DefaultCMYK','/DefaultGray')):raise ValueError('default color-space override')
    contents=ContentStream(page,reader) if form else page.get_contents();ops=contents.operations if contents is not None else []
    if len(ops)>200000:raise ValueError('content operation limit')
    state={'fill':None,'stroke':None,'textmode':0,'font':None};stack=[];roles={};colors={};used_images={};used_forms={};in_text=False
    def mark(channel,role):
        index=state[channel]
        if index is not None:roles.setdefault(index,set()).add(role)
    for index,(operands,operator) in enumerate(ops):
        if operator not in OPS:raise ValueError('unsupported operator '+operator.decode(errors='replace'))
        if operator==b'q':stack.append(dict(state))
        elif operator==b'Q':
            if not stack:raise ValueError('unbalanced graphics state')
            state=stack.pop()
        elif operator in COLORS:
            channel,kind=COLORS[operator];values=[float(v) for v in operands]
            if len(values)!={'rgb':3,'cmyk':4,'gray':1}[kind] or not all(0<=v<=1 for v in values):raise ValueError('invalid direct color')
            colors[index]=(channel,kind,values);state[channel]=index
        elif operator==b'BT':
            if in_text:raise ValueError('nested text object')
            in_text=True
        elif operator==b'ET':
            if not in_text:raise ValueError('unbalanced text object')
            in_text=False
        elif operator==b'Tf':
            font=mapping(resources,'/Font').get(operands[0]);font=font.get_object() if font is not None else None
            if font is None or str(font.get('/Subtype'))=='/Type3':raise ValueError('unsupported font or Type3 glyph program')
            state['font']=str(operands[0])
        elif operator==b'Tr':
            mode=int(operands[0]);
            if mode not in (0,1,2,3):raise ValueError('text clipping rendering mode')
            state['textmode']=mode
        elif operator in (b'Tj',b'TJ',b"'",b'"'):
            if not in_text or not state['font']:raise ValueError('unresolved text state')
            if state['textmode'] in (0,2):mark('fill','text')
            if state['textmode'] in (1,2):mark('stroke','text')
        elif operator in (b'f',b'F',b'f*',b'b',b'b*',b'B',b'B*'):
            mark('fill','vector')
            if operator in (b'b',b'b*',b'B',b'B*'):mark('stroke','vector')
        elif operator in (b'S',b's'):mark('stroke','vector')
        elif operator==b'Do':
            name=operands[0];obj=mapping(resources,'/XObject').get(name);obj=obj.get_object() if obj is not None else None
            if obj is None or in_text:raise ValueError('unresolved XObject or XObject inside text')
            if str(obj.get('/Subtype'))=='/Form':
                # A nested form might consume the parent's direct color state.
                # Do not rewrite any such shared assignment as text/vector-only.
                mark('fill','form');mark('stroke','form');used_forms[str(name)]=obj
            elif str(obj.get('/Subtype'))=='/Image':
                if any(k in obj for k in ('/ImageMask','/SMask','/Mask','/SMaskInData')):raise ValueError('masked image or stencil')
                used_images[str(name)]=obj
            else:raise ValueError('unsupported XObject subtype')
    if stack or in_text:raise ValueError('unbalanced content state')
    return ops,colors,roles,used_images,used_forms


def nested_images(reader,images,forms,number,skipped,prefix=(),active=frozenset(),depth=0):
    for key,obj in images.items():yield prefix+(key,),obj
    for key,obj in forms.items():
        path=prefix+(key,)
        if depth>=8 or id(obj) in active or '/Resources' not in obj or any(k in obj for k in ('/Group','/OC','/Ref','/OPI','/StructParent','/StructParents','/Metadata','/F','/FFilter','/FDecodeParms')) or int(obj.get('/FormType',1))!=1:
            skipped.append({'page':number,'resource':'/'.join(path),'reason':'complex form, inherited resources, cycle or depth limit'});continue
        try:_,_,_,child_images,child_forms=inspect_operators(obj,reader,form=True)
        except (ValueError,TypeError,KeyError,AttributeError) as error:skipped.append({'page':number,'resource':'/'.join(path),'reason':str(error)});continue
        yield from nested_images(reader,child_images,child_forms,number,skipped,path,active|{id(obj)},depth+1)


def grouped(actions,depth=0):
    result={}
    for a in actions:result.setdefault(a['resource_path'][depth],[]).append(a)
    return result


def rewrite_images(resources,actions,writer,src,dst,space,plan,depth=0):
    resources=copy_dict(resources);objects=copy_dict(mapping(resources,'/XObject'))
    for key,group in grouped(actions,depth).items():
        obj=objects[N(key)].get_object();new=Stream()
        excluded={'/Length','/Filter','/DecodeParms'}
        if len(group)==1 and len(group[0]['resource_path'])==depth+1:
            a=group[0];data,_,_=image_bytes(obj);converted=convert_rgb_pixels(src,dst,data,intent=plan['intent'],black_point_compensation=plan['bpc'])
            if sha(converted)!=a['after_sha256']:raise ValueError('image transform mismatch')
            new.set_data(converted);excluded.add('/ColorSpace')
            for k in obj.keys():
                if str(k) not in excluded:new[k]=obj.raw_get(k)
            new[N('/ColorSpace')]=space
        else:
            if str(obj.get('/Subtype'))!='/Form':raise ValueError('invalid form path')
            new.set_data(obj.get_data());excluded.add('/Resources')
            for k in obj.keys():
                if str(k) not in excluded:new[k]=obj.raw_get(k)
            new[N('/Resources')]=rewrite_images(res(obj),group,writer,src,dst,space,plan,depth+1)
        objects[N(key)]=writer._add_object(new.flate_encode())
    resources[N('/XObject')]=objects;return resources


def verify_images(old_resources,new_resources,actions,target_hash,depth=0):
    old_objects=mapping(old_resources,'/XObject');new_objects=mapping(new_resources,'/XObject')
    for key,group in grouped(actions,depth).items():
        old_obj=old_objects[N(key)].get_object();obj=new_objects[N(key)].get_object();excluded={'/Length','/Filter','/DecodeParms'}
        if len(group)==1 and len(group[0]['resource_path'])==depth+1:
            action=group[0];excluded.add('/ColorSpace');icc=obj['/ColorSpace'][1].get_object()
            if sha(obj.get_data())!=action['after_sha256'] or sha(icc.get_data())!=target_hash:raise ValueError('image or ICC hash mismatch')
        else:
            excluded.add('/Resources')
            if old_obj.get_data()!=obj.get_data():raise ValueError('form content stream changed')
            # Every untouched form resource remains byte/value-identical.
            def remaining(owner):
                r=copy_dict(res(owner));objects=copy_dict(mapping(r,'/XObject'))
                for name in grouped(group,depth+1):objects.pop(N(name),None)
                r[N('/XObject')]=objects;return signature(r)
            if remaining(old_obj)!=remaining(obj):raise ValueError('untouched form resources changed')
            verify_images(res(old_obj),res(obj),group,target_hash,depth+1)
        if signature(Dict({k:old_obj.raw_get(k) for k in old_obj.keys() if str(k) not in excluded}))!=signature(Dict({k:obj.raw_get(k) for k in obj.keys() if str(k) not in excluded})):raise ValueError('image/form dictionary changed unexpectedly')


def verify_target_intent(reader,target_hash):
    for ref in reader.root_object.get('/OutputIntents',[]):
        intent=ref.get_object();profile=intent.get('/DestOutputProfile')
        if profile is None or sha(profile.get_object().get_data())!=target_hash:raise ValueError('existing Output Intent differs from target; not silently reassigned')


PDFX_INFO_KEYS=('/GTS_PDFXVersion','/GTS_PDFXConformance')


def metadata_actions(reader,policy):
    if policy not in ('preserve','working_copy'):raise ValueError('invalid metadata policy')
    info=reader.metadata or {};keys=[k for k in PDFX_INFO_KEYS if k in info]
    xmp=reader.root_object.get('/Metadata');xmp_hash=None;declared=bool(keys);unverified=False
    if xmp is not None:
        data=xmp.get_object().get_data();xmp_hash=sha(data)
        # Only parse bounded XML without DTD/entities; UTF-16 also handled by parser,
        # but reject NUL bytes/doctype so a declaration cannot bypass this check.
        try:
            if len(data)>4*1024*1024 or b'\x00' in data or b'<!DOCTYPE' in data.upper() or b'<!ENTITY' in data.upper():raise ValueError('unsupported XMP format')
            root=ET.fromstring(data)
            for node in root.iter():
                values=[str(node.tag),str(node.text or ''),*[str(k)+' '+str(v) for k,v in node.attrib.items()]]
                if any(any(marker in value.upper() for marker in ('PDF/A-','PDFAID','PDFA/NS/ID','PDF/UA-','PDFUAID','PDF/E-')) for value in values):raise RuntimeError('other PDF conformance declaration not supported')
                if any('GTS_PDFX' in value.upper() or 'PDF/X-' in value.upper() or 'PDFXID' in value.upper() for value in values):declared=True
        except RuntimeError as error:raise ValueError(str(error)) from error
        except (ValueError,ET.ParseError):unverified=True
    if policy=='preserve' and (declared or unverified):raise ValueError('PDF/X declaration or unverified XMP requires explicit conformance handling (non-certified working copy)')
    remove_xmp=policy=='working_copy' and xmp_hash is not None and (declared or unverified)
    return {'policy':policy,'pdfx_declared_or_detected':declared,'xmp_unverified':unverified,'original_xmp_sha256':xmp_hash,'remove_xmp':remove_xmp,'remove_info_keys':keys if policy=='working_copy' else []}


def metadata_fingerprint(reader,changes,ignore_intent=False):
    root=copy_dict(reader.root_object);root.pop(N('/Pages'),None)
    if changes['remove_xmp']:root.pop(N('/Metadata'),None)
    if ignore_intent:root.pop(N('/OutputIntents'),None)
    info=reader.metadata
    if info is not None:
        info=copy_dict(info)
        for key in changes['remove_info_keys']:info.pop(N(key),None)
    return signature(root),signature(info)


def make_plan(source,mode,src=None,dst=None,*,intent='relative',bpc=True,preserve_black=True,metadata_policy='preserve'):
    if mode not in MODES or intent not in INTENTS or type(bpc) is not bool or type(preserve_black) is not bool:raise ValueError('invalid PDF color mode/settings')
    source=Path(source);before=inspect_pdf(source)
    if mode=='assign_output_intent':
        if src is not None:raise ValueError('Output Intent assignment is not a color conversion')
        b=describe(dst)
        if b['color_space']!='CMYK' or b['device_class']!='prtr':raise ValueError('CMYK printer profile required')
    elif mode!='rich_black_text':
        a,b=describe(src),describe(dst)
        if a['color_space']!='RGB ' or a['device_class'] not in ('scnr','mntr','spac') or b['color_space']!='CMYK' or b['device_class']!='prtr':raise ValueError('explicit RGB source and CMYK printer profiles required')
    elif src is not None or dst is not None:raise ValueError('rich black rule does not use ICC profiles')
    actions=[];skipped=[];cache={};processed_pixels=0
    with source.open('rb') as stream:
        reader=PdfReader(stream,strict=True);ensure_supported(reader)
        meta=metadata_actions(reader,metadata_policy)
        if mode=='assign_output_intent':
            if '/OutputIntents' in reader.root_object:raise ValueError('existing Output Intent is not replaced')
            actions.append({'page':None,'kind':'output_intent','description':b['description'],'profile_sha256':b['sha256'],'color_values_changed':False})
        elif mode!='rich_black_text':verify_target_intent(reader,sha(dst))
        for number,page in enumerate(reader.pages,1):
            if mode=='assign_output_intent':break
            if 'boxes' not in before['pages'][number-1]:skipped.append({'page':number,'reason':'invalid geometry'});continue
            try:ops,colors,roles,images,forms=inspect_operators(page,reader)
            except (ValueError,TypeError,KeyError,AttributeError) as error:skipped.append({'page':number,'reason':str(error)});continue
            if mode!='rich_black_text' and N('/PPColorCMYK') in mapping(res(page),'/ColorSpace'):
                skipped.append({'page':number,'reason':'reserved ICC resource name already in use'});continue
            if mode in ('rgb_images','rgb_all'):
                for path,obj in nested_images(reader,images,forms,number,skipped):
                    name=' → '.join(path)
                    if not image_supported(obj):skipped.append({'page':number,'resource':name,'reason':'image encoding/color space not supported'});continue
                    try:data,w,h=image_bytes(obj)
                    except (ValueError,OSError,Warning) as error:skipped.append({'page':number,'resource':name,'reason':str(error)});continue
                    processed_pixels+=w*h
                    if processed_pixels>40_000_000:raise ValueError('total image pixel budget exceeded')
                    converted=convert_rgb_pixels(src,dst,data,intent=intent,black_point_compensation=bpc)
                    actions.append({'page':number,'kind':'image','resource':name,'resource_path':list(path),'width':w,'height':h,'source_filter':str(obj.get('/Filter','uncompressed')),'source_encoded_sha256':sha(obj._data),'before_sha256':sha(data),'after_sha256':sha(converted)})
            if mode!='rgb_images':
                for name in forms:skipped.append({'page':number,'resource':name,'reason':'form text/vector content not converted; only eligible nested images supported'})
                for index,(channel,kind,values) in colors.items():
                    use=roles.get(index,set());desired={'vector','text'} if mode=='rgb_all' else {'vector'} if mode=='rgb_vectors' else {'text'}
                    if not use or not use<=desired:
                        if ('form' in use or len(use)>1) and not use<=desired:skipped.append({'page':number,'operator':index,'reason':'shared text/vector or inherited form color state'})
                        continue
                    if mode=='rich_black_text':
                        # Intentionally narrow: equal positive C/M/Y plus exactly K=100, text only.
                        if kind!='cmyk' or not (values[0]==values[1]==values[2]>0 and values[3]==1):continue
                        after=[0,0,0,100];method='equal_cmy_plus_full_k_to_pure_k'
                    else:
                        if kind!='rgb':continue
                        key=tuple(values)
                        if key not in cache:cache[key]=convert(src,dst,[v*100 for v in values],intent=intent,black_point_compensation=bpc,preserve_black=preserve_black)
                        result=cache[key];after=result['output_cmyk_percent'];method=result['conversion_mode']
                    actions.append({'page':number,'kind':'color_operator','index':index,'role':'+'.join(sorted(use)),'channel':channel,'before_operator':ops[index][1].decode(),'before_percent':[v*100 for v in values],'after_cmyk_percent':after,'method':method})
            if len(actions)>MAX_ACTIONS:raise ValueError('action limit exceeded')
    if not actions:raise ValueError('no eligible color objects')
    return {'version':1,'kind':'pdf_color','mode':mode,'source_sha256':before['source_sha256'],'source_icc_sha256':sha(src) if src else None,'target_icc_sha256':sha(dst) if dst else None,'intent':intent,'bpc':bpc,'preserve_black':preserve_black,'actions':actions,'skipped':skipped,'requires_explicit_approval':True,'metadata_changes':meta,'production_approved':False}


def page_noncolor_fingerprint(page,changed_images,changed_space=False):
    d=copy_dict(page);d.pop(N('/Parent'),None);d.pop(N('/Contents'),None);r=copy_dict(res(page));spaces=copy_dict(mapping(r,'/ColorSpace'));
    if changed_space:spaces.pop(N('/PPColorCMYK'),None)
    if spaces:r[N('/ColorSpace')]=spaces
    else:r.pop(N('/ColorSpace'),None)
    objects=copy_dict(mapping(r,'/XObject'))
    for name in changed_images:objects.pop(N(name),None)
    if objects:r[N('/XObject')]=objects
    else:r.pop(N('/XObject'),None)
    d[N('/Resources')]=r
    return signature(d)


def replacement(action,mode):
    vals=[Float(v/100) for v in action['after_cmyk_percent']];stroke=action['channel']=='stroke'
    if mode=='rich_black_text':return [(vals,b'K' if stroke else b'k')]
    return [([N('/PPColorCMYK')],b'CS' if stroke else b'cs'),(vals,b'SCN' if stroke else b'scn')]


def apply(source,plan,output,audit,src=None,dst=None,*,approved=False):
    if approved is not True:raise ValueError('explicit approval required')
    source,output,audit=map(Path,(source,output,audit))
    if len({p.resolve() for p in (source,output,audit)})!=3 or output.exists() or audit.exists() or source.stat().st_size>MAX_BYTES:raise ValueError('new separate output/audit required')
    with tempfile.TemporaryDirectory(prefix='printpilot-color-') as name:
        root=Path(name);snapshot=root/'source.pdf';candidate=root/'output.pdf'
        with source.open('rb') as inp:snapshot.write_bytes(inp.read(MAX_BYTES+1))
        if snapshot.stat().st_size>MAX_BYTES or digest(snapshot)!=plan.get('source_sha256'):raise ValueError('source revision differs')
        expected=make_plan(snapshot,plan['mode'],src,dst,intent=plan['intent'],bpc=plan['bpc'],preserve_black=plan['preserve_black'],metadata_policy=plan['metadata_changes']['policy'])
        if expected!=plan:raise ValueError('color plan mismatch')
        before=inspect_pdf(snapshot);mode=plan['mode'];by_page={}
        for a in plan['actions']:
            if a['page'] is not None:by_page.setdefault(a['page'],[]).append(a)
        with snapshot.open('rb') as inp:
            reader=PdfReader(inp,strict=True);writer=PdfWriter(clone_from=reader,strict=True,keep_initial_header=True)
            changes=plan['metadata_changes']
            if changes['remove_xmp']:writer.root_object.pop(N('/Metadata'),None)
            for key in changes['remove_info_keys']:
                if writer._info is not None:writer._info.get_object().pop(N(key),None)
            profile_ref=None
            if dst:
                icc=Stream();icc.set_data(dst);icc[N('/N')]=Num(4);icc[N('/Alternate')]=N('/DeviceCMYK');profile_ref=writer._add_object(icc)
            space=Arr([N('/ICCBased'),profile_ref]) if profile_ref else None
            if mode=='assign_output_intent':
                action=plan['actions'][0];intent_obj=Dict({N('/Type'):N('/OutputIntent'),N('/S'):N('/GTS_PDFX'),N('/OutputConditionIdentifier'):TextStringObject(action['description']),N('/Info'):TextStringObject(action['description']),N('/DestOutputProfile'):profile_ref})
                writer.root_object[N('/OutputIntents')]=Arr([writer._add_object(intent_obj)])
            for number,actions in by_page.items():
                page=writer.pages[number-1];resources=copy_dict(res(page));spots=copy_dict(mapping(resources,'/ColorSpace'))
                if mode!='rich_black_text' and N('/PPColorCMYK') in spots:raise ValueError('reserved ICC resource name already in use')
                edits={a['index']:a for a in actions if a['kind']=='color_operator'}
                if edits:
                    contents=page.get_contents();ops=contents.operations;rewritten=[]
                    for i,op in enumerate(ops):rewritten.extend(replacement(edits[i],mode) if i in edits else [op])
                    contents.operations=rewritten;page[N('/Contents')]=writer._add_object(contents)
                    if space is not None:spots[N('/PPColorCMYK')]=space;resources[N('/ColorSpace')]=spots
                image_edits=[a for a in actions if a['kind']=='image']
                if image_edits:resources=rewrite_images(resources,image_edits,writer,src,dst,space,plan)
                page[N('/Resources')]=resources
            writer.write(candidate)
        after=inspect_pdf(candidate)
        if before['page_count']!=after['page_count'] or any(a['boxes']!=b['boxes'] or a['rotation']!=b['rotation'] or a['user_unit']!=b['user_unit'] for a,b in zip(before['pages'],after['pages'])):raise ValueError('geometry changed unexpectedly')
        with snapshot.open('rb') as a,candidate.open('rb') as b:
            old=PdfReader(a,strict=True);new=PdfReader(b,strict=True)
            if metadata_fingerprint(old,changes,mode=='assign_output_intent')!=metadata_fingerprint(new,changes,mode=='assign_output_intent'):raise ValueError('unexpected catalog or metadata change')
            if mode=='assign_output_intent':
                entries=new.root_object.get('/OutputIntents',[])
                if len(entries)!=1 or sha(entries[0].get_object()['/DestOutputProfile'].get_data())!=plan['target_icc_sha256']:raise ValueError('Output Intent hash mismatch')
            if changes['remove_xmp'] and '/Metadata' in new.root_object:raise ValueError('XMP was not removed')
            if any(k in (new.metadata or {}) for k in changes['remove_info_keys']):raise ValueError('PDF/X declaration was not removed')
            for i,(p,q) in enumerate(zip(old.pages,new.pages),1):
                actions=by_page.get(i,[]);images=[x for x in actions if x['kind']=='image'];edits={x['index']:x for x in actions if x['kind']=='color_operator'}
                if page_noncolor_fingerprint(p,grouped(images),bool(edits and mode!='rich_black_text'))!=page_noncolor_fingerprint(q,grouped(images),bool(edits and mode!='rich_black_text')):raise ValueError('non-color page or resource data changed')
                original=p.get_contents();actual=q.get_contents();expected_ops=[]
                for index,op in enumerate(original.operations if original else []):expected_ops.extend(replacement(edits[index],mode) if index in edits else [op])
                # Compare parsed operator values, independent of serialization precision.
                def op_sig(ops):return [(op,signature(Arr(args))) for args,op in ops]
                # FloatObject write precision may normalize generated floats; parse a reference serialization.
                ref=ContentStream(None,old);ref.operations=expected_ops;reference=ContentStream(ref,old).operations
                if op_sig(reference)!=op_sig(actual.operations if actual else []):raise ValueError('unexpected content operator change')
                if edits and mode!='rich_black_text':
                    icc=mapping(res(q),'/ColorSpace')[N('/PPColorCMYK')][1].get_object()
                    if sha(icc.get_data())!=plan['target_icc_sha256']:raise ValueError('vector ICC hash mismatch')
                verify_images(res(p),res(q),images,plan['target_icc_sha256'])
        report={'plan':plan,'applied':True,'source_sha256':before['source_sha256'],'output_sha256':after['source_sha256'],'before':before,'after':after,'verification':'geometry, catalog, untouched resources, operators and converted image/profile hashes verified','production_approved':False}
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
    for name in ('plan','apply'):
        parser=sub.add_parser(name);parser.add_argument('source');parser.add_argument('--src-icc');parser.add_argument('--dst-icc')
        if name=='plan':parser.add_argument('mode',choices=MODES);parser.add_argument('--intent',choices=INTENTS,default='relative');parser.add_argument('--no-bpc',action='store_true');parser.add_argument('--no-preserve-black',action='store_true');parser.add_argument('--working-copy',action='store_true',help='explicitly remove PDF/X declarations and conflicting/unverified XMP from output')
        else:parser.add_argument('plan');parser.add_argument('output');parser.add_argument('audit');parser.add_argument('--approve',action='store_true')
    args=p.parse_args()
    try:
        src=read_profile(args.src_icc) if args.src_icc else None;dst=read_profile(args.dst_icc) if args.dst_icc else None
        if args.command=='plan':print(json.dumps(make_plan(args.source,args.mode,src,dst,intent=args.intent,bpc=not args.no_bpc,preserve_black=not args.no_preserve_black,metadata_policy='working_copy' if args.working_copy else 'preserve'),indent=2))
        else:apply(args.source,json.loads(Path(args.plan).read_text()),args.output,args.audit,src,dst,approved=args.approve)
    except (OSError,ValueError,TypeError,KeyError,AttributeError) as exc:p.exit(2,f'PDF color correction stopped: {exc}\n')

if __name__=='__main__':main()
