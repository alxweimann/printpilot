"""Private, explicitly non-certified PDF compilation for gang-form sources."""
import argparse,json,re
from contextlib import ExitStack
from pathlib import Path
from pypdf import PdfReader,PdfWriter
from pypdf.generic import NameObject as N,DictionaryObject as Dict
from correction import ensure_supported,signature,digest
from inspection import MAX_BYTES,MAX_PAGES
from pdf_color import metadata_actions

MAX_FILES=24

def page_signature(page):
    return signature(Dict({key:page.raw_get(key) for key in page.keys() if str(key)!='/Parent'}))

def version(reader):
    values=[reader.pdf_header.removeprefix('%PDF-')]
    if '/Version' in reader.root_object:values.append(str(reader.root_object['/Version']).lstrip('/'))
    if any(not re.fullmatch(r'[12]\.[0-9]',v) for v in values):raise ValueError('unsupported PDF version')
    return max(tuple(map(int,v.split('.'))) for v in values)

def compile_sources(paths,output,approved=False):
    if approved is not True:raise ValueError('explicit non-certified compilation approval required')
    paths=list(map(Path,paths));output=Path(output)
    if not 2<=len(paths)<=MAX_FILES or output.exists() or output.resolve() in {p.resolve() for p in paths}:raise ValueError('invalid compilation input/output')
    if sum(p.stat().st_size for p in paths)>MAX_BYTES:raise ValueError('combined source exceeds 100 MiB')
    with ExitStack() as stack:
        readers=[];manifest=[];expected=[];pages=0;intent=None;ver=(1,3)
        for i,path in enumerate(paths,1):
            reader=PdfReader(stack.enter_context(path.open('rb')),strict=True);ensure_supported(reader);metadata_actions(reader,'working_copy')
            if set(reader.root_object)-{'/Type','/Pages','/OutputIntents','/Metadata','/Version','/Lang'}:raise ValueError('unsupported document feature in source '+str(i))
            profile=signature(reader.root_object.get('/OutputIntents'))
            if i==1:intent=profile
            elif profile!=intent:raise ValueError('source OutputIntents differ; harmonize output conditions first')
            ver=max(ver,version(reader));n=len(reader.pages);manifest.append({'source':i,'sha256':digest(path),'first_page':pages+1,'last_page':pages+n});pages+=n
            if pages>MAX_PAGES:raise ValueError('compiled PDF exceeds 1000 pages')
            expected.extend(page_signature(p) for p in reader.pages);readers.append(reader)
        w=PdfWriter();w.pdf_header=f'%PDF-{ver[0]}.{ver[1]}'
        for reader in readers:
            for p in reader.pages:w.add_page(p)
        if '/OutputIntents' in readers[0].root_object:w.root_object[N('/OutputIntents')]=readers[0].root_object.raw_get('/OutputIntents').clone(w)
        w.add_metadata({'/PPGangSources':json.dumps(manifest,separators=(',',':'))})
        created=False
        try:
            with output.open('xb') as f:created=True;w.write(f)
            if output.stat().st_size>MAX_BYTES:raise ValueError('compiled PDF exceeds 100 MiB')
            with output.open('rb') as f:
                out=PdfReader(f,strict=True)
                if [page_signature(p) for p in out.pages]!=expected or signature(out.root_object.get('/OutputIntents'))!=intent or '/Metadata' in out.root_object:raise ValueError('compiled artwork/resources/geometry verification failed')
                if json.loads(out.metadata['/PPGangSources'])!=manifest:raise ValueError('compiled source map verification failed')
        except BaseException:
            if created:output.unlink(missing_ok=True)
            raise
        return manifest

def main():
    parser=argparse.ArgumentParser();parser.add_argument('output');parser.add_argument('sources',nargs='+');parser.add_argument('--approve',action='store_true');a=parser.parse_args()
    try:print(json.dumps(compile_sources(a.sources,a.output,a.approve)))
    except (OSError,ValueError,TypeError,KeyError,AttributeError,ArithmeticError) as e:parser.exit(2,f'Compilation stopped: {e}\n')

if __name__=='__main__':main()
