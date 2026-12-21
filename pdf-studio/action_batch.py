"""Bounded batch upload and isolated file workers."""
import json
import re
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path
from action_rules import validate
from inspection import MAX_BYTES


def unpack(stream,size,stage):
    if not 4<size<=MAX_BYTES+131076:
        raise ValueError('Stapel bis 100 MiB möglich')
    length=int.from_bytes(stream.read(4),'big')
    if not 0<length<=131072 or size<length+4:
        raise ValueError('Ungültiger Stapelkopf')
    req=json.loads(stream.read(length).decode())
    if not isinstance(req,dict) or set(req)!={'profile','policy','files','approve'}:
        raise ValueError('Ungültiger Stapel')
    if req['approve'] is not (stage=='apply') or req['policy'] not in ('preserve','working_copy'):
        raise ValueError('Freigabe prüfen')
    validate(req['profile'])
    files=req['files']
    if not isinstance(files,list) or not 1<=len(files)<=30:
        raise ValueError('1 bis 30 Dateien auswählen')
    for item in files:
        if (not isinstance(item,dict) or set(item)!={'name','size','token'} or
            not isinstance(item['name'],str) or not 1<=len(item['name'])<=255 or
            type(item['size'])!=int or item['size']<0 or
            (stage=='apply' and not isinstance(item['token'],str))):
            raise ValueError('Ungültiger Dateieintrag')
    total=sum(item['size'] for item in files)
    if total!=size-4-length or total>MAX_BYTES:
        raise ValueError('Stapelgröße prüfen')
    return req


def process(stream,req,stage,root):
    results=[]
    archive=root/'actions.zip'
    with zipfile.ZipFile(archive,'w',compression=zipfile.ZIP_DEFLATED) as z:
        for i,item in enumerate(req['files'],1):
            with tempfile.TemporaryDirectory(dir=root) as tmp:
                folder=Path(tmp)
                remaining=item['size']
                with (folder/'source.pdf').open('wb') as out:
                    while remaining:
                        chunk=stream.read(min(remaining,65536))
                        if not chunk:
                            raise ValueError('Unvollständige Übertragung')
                        out.write(chunk)
                        remaining-=len(chunk)
                config=dict(profile=req['profile'],policy=req['policy'],approve=req['approve'],stage=stage,**item)
                (folder/'request.json').write_text(json.dumps(config))
                result={'name':item['name']}
                try:
                    worker=subprocess.run([sys.executable,str(Path(__file__).with_name('action_worker.py')),str(folder)],
                                          capture_output=True,timeout=90)
                    if worker.returncode:
                        raise ValueError(worker.stderr.decode(errors='replace')[-350:].strip() or 'PDF-Verarbeitung abgebrochen')
                    data=json.loads(worker.stdout)
                    if stage=='apply':
                        stem=re.sub(r'[^A-Za-z0-9äöüÄÖÜß _-]','_',Path(item['name']).stem)[:100]
                        prefix=f'{i:02d}-{stem}'
                        files=[('report.json','-Protokoll.json'),('report.html','-Protokoll.html')]
                        if data['count']:
                            files.append(('corrected.pdf','-Kopie.pdf'))
                        if sum((folder/f).stat().st_size for f,_ in files)+archive.stat().st_size>MAX_BYTES*2:
                            raise ValueError('Ausgabepaket zu groß')
                        for file,suffix in files:
                            z.write(folder/file,prefix+suffix)
                    result.update(data)
                except subprocess.TimeoutExpired:
                    result['error']='Zeitlimit von 90 Sekunden überschritten'
                except (ValueError,OSError) as exc:
                    result['error']=str(exc)
                results.append(result)
        if stage=='apply':
            z.writestr('Stapelbericht.json',json.dumps(dict(profile=req['profile'],files=results,
                       production_approved=False),indent=2,ensure_ascii=False))
    return results
