"""Conservative local PDF correction: exact-revision plans, separate copy, recheck.
No color management, bleed generation, PDF/X certification or production approval.
"""
import argparse
import hashlib
import json
import tempfile
from decimal import Decimal as D
from pathlib import Path
from pypdf import PdfReader, PdfWriter
from pypdf.generic import ArrayObject, DictionaryObject, StreamObject, NameObject, RectangleObject, NumberObject
from pypdf.errors import PdfReadError
from geometry import mm_to_pt, plan_trim
from inspection import contains
from inspection import inspect_pdf, MAX_BYTES, MAX_PAGES

BLOCK_CATALOG = ('/AcroForm','/Perms','/DSS','/StructTreeRoot','/Outlines','/Names','/OpenAction','/AA','/Collection','/Threads','/OCProperties')
BLOCK_PAGE = ('/Annots','/AA','/PresSteps','/PieceInfo','/StructParents','/B','/Metadata')
EPSILON = D('0.0001')  # mm-geometry check separately below; PDF coordinates compared in points


def digest(path):
    with Path(path).open('rb') as stream:
        h=hashlib.sha256()
        for chunk in iter(lambda:stream.read(1024*1024),b''): h.update(chunk)
        return h.hexdigest()


def signature(obj):
    """Hash content/resource graph values (not PDF object numbers), fail on cycles.
    Raw stream bytes are compared, and stream Length is serialization metadata.
    This is not a full semantic PDF comparison or a proof of visual equivalence.
    """
    h=hashlib.sha256(); active=set(); budget=100000
    def emit(value, depth=0):
        nonlocal budget
        budget-=1
        if budget<0 or depth>60: raise ValueError('object verification limit exceeded')
        value=value.get_object() if hasattr(value,'get_object') else value
        if isinstance(value,(DictionaryObject,ArrayObject)):
            if id(value) in active: raise ValueError('cyclic object graph cannot be verified')
            active.add(id(value))
            if isinstance(value,DictionaryObject):
                h.update(b'{')
                for key in sorted(value.keys(),key=str):
                    if isinstance(value,StreamObject) and str(key)=='/Length': continue
                    emit(key,depth+1);emit(value.raw_get(key),depth+1)
                if isinstance(value,StreamObject):
                    data=value._data  # exact serialized stream payload, no decompression
                    h.update(b'stream'+len(data).to_bytes(8,'big'));h.update(data)
                h.update(b'}')
            else:
                h.update(b'[')
                for item in value: emit(item,depth+1)
                h.update(b']')
            active.remove(id(value))
        else:
            data=(type(value).__name__+':'+repr(value)).encode('utf-8',errors='backslashreplace')
            h.update(len(data).to_bytes(8,'big'));h.update(data)
    emit(obj);return h.hexdigest()


def page_fingerprint(page):
    # Compare every original page dictionary entry except the explicitly editable
    # geometry keys and page tree link. This includes raw artwork and resources.
    skip={'/Parent','/TrimBox','/Rotate','/MediaBox','/CropBox','/BleedBox','/ArtBox'}
    return signature(DictionaryObject({key:page.raw_get(key) for key in page.keys() if str(key) not in skip}))


def catalog_fingerprint(reader):
    root=reader.root_object
    return signature(DictionaryObject({key:root.raw_get(key) for key in root.keys() if str(key)!='/Pages'}))


def ensure_supported(reader, *, allow_layers=False):
    if reader.is_encrypted: raise ValueError('encrypted PDF cannot be corrected')
    if not 1<=len(reader.pages)<=MAX_PAGES: raise ValueError('unsupported page count')
    for key in BLOCK_CATALOG:
        if allow_layers and key=='/OCProperties': continue
        if key in reader.root_object: raise ValueError(f'unsupported document feature: {key}')
    for page in reader.pages:
        for key in BLOCK_PAGE:
            if key in page: raise ValueError(f'unsupported page feature: {key}')


def is_proven_blank(page):
    contents=page.get_contents()
    return not page.get('/Annots') and (contents is None or len(contents.operations)==0)


def make_edit_plan(source, operation, *, target=None, tolerance='0.25', page=None, degrees=None, position=None, size_mm=None):
    source=Path(source)
    report=inspect_pdf(source,target,tolerance)
    with source.open('rb') as stream:
        reader=PdfReader(stream,strict=True);ensure_supported(reader)
        if any('INVALID_PAGE_GEOMETRY' in p['issues'] for p in report['pages']): raise ValueError('invalid page geometry')
        if operation=='trim':
            if target is None: raise ValueError('target required')
            actions=report['correction_plan']['actions']
            params={'target':list(map(str,target)), 'tolerance':str(tolerance)}
        elif operation=='define_trim':
            if type(page) is not int or not 0<=page<=len(reader.pages):
                raise ValueError('invalid page')
            if size_mm is not None and (not isinstance(size_mm,(list,tuple)) or len(size_mm)!=2 or
                    not all(D('0.01')<=D(str(v))<=100000 for v in size_mm)):
                raise ValueError('invalid trim size')
            params={'page':page,'size_mm':None if size_mm is None else list(map(str,size_mm))}
            actions=[]
            for item in report['pages']:
                if page and item['page']!=page: continue
                boxes=item['boxes']
                crop=tuple(map(D,boxes['CropBox']['coordinates_pdf']))
                size=params['size_mm'] or boxes['CropBox']['size_mm']
                raw=size[::-1] if item['rotation']%180 else size
                box=plan_trim(crop,raw,user_unit=item['user_unit'])['proposed_box'] if size_mm else crop
                # Snap sub-micron PDF rounding at the crop boundary.
                box=tuple(b if abs(a-b)*D(item['user_unit'])<EPSILON else a for a,b in zip(box,crop))
                for name in ('CropBox','MediaBox','BleedBox'):
                    if not contains(tuple(map(D,boxes[name]['coordinates_pdf'])),box):
                        raise ValueError(f"Seite {item['page']} – Endformat liegt außerhalb der {name}.")
                old=boxes['TrimBox']
                if old['source']=='defined' and same_box(old['coordinates_pdf'],box,item['user_unit']): continue
                actions.append({'operation':'set_trim_box','page':item['page'],'target_mm':size,
                                'expected_box_pdf':old['coordinates_pdf'],'proposed_box_pdf':list(map(str,box)),
                                'content_scaled':False})
            if not actions: raise ValueError('Das Endformat ist bereits so definiert.')
        elif operation=='rotate':
            if type(page) is not int or not 1<=page<=len(reader.pages) or type(degrees) is not int or degrees not in (90,180,270): raise ValueError('invalid page or rotation')
            old=report['pages'][page-1]['rotation'];actions=[{'operation':'rotate_page','page':page,'before':old,'after':(old+degrees)%360}];params={'page':page,'degrees':degrees}
        elif operation=='insert_blank':
            if type(position) is not int or not 1<=position<=len(reader.pages)+1 or len(reader.pages)>=MAX_PAGES: raise ValueError('invalid insertion position')
            if not isinstance(size_mm,(tuple,list)) or len(size_mm)!=2 or not all(D('0.01')<=D(str(v))<=D('100000') for v in size_mm): raise ValueError('invalid blank size')
            params={'position':position,'size_mm':list(map(str,size_mm))};actions=[{'operation':'insert_blank','position':position,'size_mm':params['size_mm']}]
        elif operation=='remove_blank':
            if type(page) is not int or not 1<=page<=len(reader.pages) or len(reader.pages)<=1: raise ValueError('invalid deletion page')
            if not is_proven_blank(reader.pages[page-1]): raise ValueError('page is not proven blank')
            params={'page':page};actions=[{'operation':'remove_blank','page':page}]
        else: raise ValueError('unsupported correction')
    if not actions: raise ValueError('no eligible correction found')
    return {'version':2,'source_sha256':report['source_sha256'],'operation':operation,'parameters':params,'actions':actions,'requires_explicit_approval':True,'requires_content_review':True,'applied':False}


def same_box(a,b,unit=1):
    return len(a)==len(b)==4 and all(abs(D(str(x))-D(str(y)))*D(str(unit))<=EPSILON for x,y in zip(a,b))


def verify(source, output, plan, before_report, after_report):
    operation=plan['operation'];actions=plan['actions'];mapping=list(range(before_report['page_count']))
    if operation=='insert_blank': mapping.insert(actions[0]['position']-1,None)
    if operation=='remove_blank': mapping.pop(actions[0]['page']-1)
    if len(mapping)!=after_report['page_count']: raise ValueError('output page count mismatch')
    trim_actions={a['page']-1:a for a in actions} if operation in ('trim','define_trim') else {}
    with source.open('rb') as original, output.open('rb') as edited:
        a=PdfReader(original,strict=True);b=PdfReader(edited,strict=True)
        ensure_supported(b)
        if catalog_fingerprint(a)!=catalog_fingerprint(b): raise ValueError('document catalog changed unexpectedly')
        if signature(a.metadata)!=signature(b.metadata): raise ValueError('document information changed unexpectedly')
        for index,old_index in enumerate(mapping):
            newpage=after_report['pages'][index]
            if 'boxes' not in newpage: raise ValueError('invalid output page geometry')
            if old_index is None:
                if not is_proven_blank(b.pages[index]): raise ValueError('inserted page is not blank')
                target=actions[0]['size_mm'];size=newpage['boxes']['TrimBox']['size_mm']
                if any(abs(D(x)-D(y))>D('0.0001') for x,y in zip(target,size)): raise ValueError('blank size mismatch')
                continue
            oldpage=before_report['pages'][old_index]
            if page_fingerprint(a.pages[old_index])!=page_fingerprint(b.pages[index]): raise ValueError('page content or resources changed unexpectedly')
            if oldpage['user_unit']!=newpage['user_unit']: raise ValueError('UserUnit changed')
            rotation=actions[0]['after'] if operation=='rotate' and actions[0]['page']-1==old_index else oldpage['rotation']
            if rotation!=newpage['rotation']: raise ValueError('rotation mismatch')
            for box,old_box in oldpage['boxes'].items():
                action=trim_actions.get(old_index) if box=='TrimBox' else None
                expected=action['proposed_box_pdf'] if action else old_box['coordinates_pdf']
                actual=newpage['boxes'][box]
                # Default ArtBox follows CropBox, not TrimBox. Other boxes must be unchanged.
                if not same_box(expected,actual['coordinates_pdf'],newpage['user_unit']): raise ValueError(f'{box} mismatch')
                if not action and old_box['source']!=actual['source']: raise ValueError(f'{box} definition changed')
            if old_index in trim_actions:
                target=trim_actions[old_index]['target_mm'];size=newpage['boxes']['TrimBox']['size_mm']
                if any(abs(D(x)-D(y))>D('0.0001') for x,y in zip(target,size)): raise ValueError('normalized target mismatch')
                if newpage['boxes']['TrimBox']['source']!='defined': raise ValueError('missing TrimBox')
                allowed={'BLEEDBOX_MISSING'} if operation=='define_trim' else set()
                if set(newpage['issues'])-allowed: raise ValueError('corrected page failed geometry recheck')
    return {'page_mapping_original_1based':[i+1 if i is not None else None for i in mapping], 'geometry_verified':True,'page_content_and_resource_fingerprints_verified':True,'catalog_fingerprint_verified':True,'production_approved':False}


def apply_edit(source, plan, output, audit, *, approved=False, profile=None, profile_settings=None):
    if approved is not True: raise ValueError('explicit approval required')
    source,output,audit=map(Path,(source,output,audit))
    if len({p.resolve() for p in (source,output,audit)})!=3 or output.exists() or audit.exists(): raise ValueError('output and audit must be new separate paths')
    if not source.is_file() or source.stat().st_size>MAX_BYTES: raise ValueError('invalid source file')
    if not isinstance(plan,dict) or plan.get('version')!=2: raise ValueError('unsupported correction plan')
    # Copy to a private, bounded snapshot; verify hash before any edit.
    with tempfile.TemporaryDirectory(prefix='printpilot-correction-') as name:
        folder=Path(name);snapshot=folder/'source.pdf';candidate=folder/'candidate.pdf'
        with source.open('rb') as inp,snapshot.open('wb') as out:
            remaining=MAX_BYTES+1
            while remaining:
                chunk=inp.read(min(remaining,1024*1024))
                if not chunk: break
                out.write(chunk);remaining-=len(chunk)
            if not remaining: raise ValueError('source too large')
        if digest(snapshot)!=plan.get('source_sha256'): raise ValueError('source revision differs')
        # Never trust client-proposed coordinates or identifiers: reproduce the whole plan.
        expected=make_edit_plan(snapshot,plan['operation'],**plan['parameters'])
        if expected!=plan: raise ValueError('plan no longer matches validated proposal')
        target=plan["parameters"].get("target") if plan["operation"]=="trim" else None
        tolerance=plan["parameters"].get("tolerance","0.25")
        before=inspect_pdf(snapshot,target,tolerance,profile,profile_settings)
        with snapshot.open('rb') as stream:
            reader=PdfReader(stream,strict=True);ensure_supported(reader)
            writer=PdfWriter(clone_from=reader,strict=True,keep_initial_header=True)
            for action in plan['actions']:
                op=action['operation']
                if op=='set_trim_box': writer.pages[action['page']-1][NameObject('/TrimBox')]=RectangleObject([D(v) for v in action['proposed_box_pdf']])
                elif op=='rotate_page': writer.pages[action['page']-1][NameObject('/Rotate')]=NumberObject(action['after'])
                elif op=='insert_blank':
                    width,height=map(mm_to_pt,action['size_mm']);blank=writer.insert_blank_page(width,height,index=action['position']-1)
                    blank[NameObject('/TrimBox')]=RectangleObject([0,0,width,height]);blank[NameObject('/BleedBox')]=RectangleObject([0,0,width,height])
                elif op=='remove_blank': writer.remove_page(action['page']-1,clean=True)
            writer.write(candidate)
        after=inspect_pdf(candidate,target,tolerance,profile,profile_settings)
        verification=verify(snapshot,candidate,plan,before,after)
        audit_data={'version':1,'plan':plan,'applied':True,'source_sha256':before['source_sha256'],'output_sha256':after['source_sha256'],'before':before,'after':after,'verification':verification,'production_approved':False}
        # Exclusive destination creation avoids overwriting even if a path appears during work.
        created=[]
        try:
            for path,data in ((output,candidate.read_bytes()),(audit,json.dumps(audit_data,indent=2).encode())):
                with path.open('xb') as handle: created.append(path);handle.write(data)
        except BaseException:
            for path in created: path.unlink(missing_ok=True)
            raise
        return audit_data


def main():
    parser=argparse.ArgumentParser(description='PrintPilot PDF Studio — correction engine')
    sub=parser.add_subparsers(dest='command',required=True)
    pre=sub.add_parser('plan');pre.add_argument('source');pre.add_argument('operation',choices=('define_trim','trim','rotate','insert_blank','remove_blank'));pre.add_argument('--target',nargs=2);pre.add_argument('--tolerance',default='0.25');pre.add_argument('--page',type=int);pre.add_argument('--degrees',type=int);pre.add_argument('--position',type=int);pre.add_argument('--size-mm',nargs=2)
    apply=sub.add_parser('apply');apply.add_argument('source');apply.add_argument('plan');apply.add_argument('output');apply.add_argument('audit');apply.add_argument('--approve',action='store_true');apply.add_argument('--profile',choices=('offset','digital'));apply.add_argument('--profile-settings')
    args=parser.parse_args()
    try:
        if args.command=='plan': print(json.dumps(make_edit_plan(args.source,args.operation,target=args.target,tolerance=args.tolerance,page=args.page,degrees=args.degrees,position=args.position,size_mm=args.size_mm),indent=2))
        else: apply_edit(args.source,json.loads(Path(args.plan).read_text()),args.output,args.audit,approved=args.approve,profile=args.profile,profile_settings=json.loads(args.profile_settings) if args.profile_settings else None)
    except (OSError,ValueError,TypeError,KeyError,ArithmeticError,PdfReadError) as error:
        parser.exit(2,f'Correction stopped: {error}\n')


if __name__=='__main__': main()
