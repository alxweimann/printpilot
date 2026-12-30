from local_render import renderer
"""Local development PDF service. Not a network-facing production service."""
import argparse
import base64
import hashlib
import os
import zipfile
import json
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit, parse_qs
from decimal import Decimal, InvalidOperation
from profiles import get_profile
from color_engine import MAX_ICC_BYTES

ROOT = Path(__file__).resolve().parent
MAX_BYTES = 100 * 1024 * 1024
SLOTS = threading.BoundedSemaphore(2)


class WorkError(Exception):
    pass


def run_inspection(path, target=None, profile=None, settings=None, tolerance="0.25"):
    command = [sys.executable, str(ROOT / 'cli.py'), str(path)]
    if target:
        command.extend(['--target-mm', *target])
    command.extend(["--tolerance-mm", tolerance])
    if profile:
        command.extend(["--profile", profile])
    if settings is not None:
        command.extend(["--profile-settings", json.dumps(settings, allow_nan=False)])
    result = subprocess.run(command, capture_output=True, timeout=30)
    if result.returncode not in (0, 1):
        raise WorkError('PDF konnte nicht gelesen werden.')
    try:
        return json.loads(result.stdout)
    except (ValueError, UnicodeError) as exc:
        raise WorkError('Ungültiger Prüfbericht.') from exc


def render_page(path, report, page_number, directory, pixels=1600):
    if not 1 <= page_number <= report['page_count']:
        raise WorkError('Ungültige Seitennummer.')
    if 'boxes' not in report['pages'][page_number - 1]:
        raise WorkError('Seitengeometrie ist ungültig.')
    executable = renderer()
    if executable is None:
        raise WorkError('Poppler (pdftoppm) ist nicht installiert.')
    prefix = directory / ('preview-'+str(page_number))
    result = subprocess.run([*executable, '-f', str(page_number), '-l', str(page_number),
                             '-singlefile', '-scale-to', str(pixels), '-png', '-hide-annotations',
                             str(path), str(prefix)], capture_output=True, timeout=30)
    png = prefix.with_suffix('.png')
    if result.returncode or not png.is_file() or png.stat().st_size > 16 * 1024 * 1024:
        raise WorkError('Seitenvorschau konnte nicht erzeugt werden.')
    data = png.read_bytes()
    if not data.startswith(b'\x89PNG\r\n\x1a\n'):
        raise WorkError('Ungültige Bildvorschau.')
    return data


def plan_token(plan):
    return hashlib.sha256(json.dumps(plan,sort_keys=True,separators=(',',':'),ensure_ascii=True).encode()).hexdigest()


def run_edit_plan(path, options):
    command=[sys.executable,str(ROOT/'correction.py'),'plan',str(path),options['operation']]
    for key in ('target','tolerance','page','degrees','position','size_mm'):
        if key in options:
            value=options[key]
            command.extend(['--'+key.replace('_','-'),*map(str,value if isinstance(value,list) else [value])])
    result=subprocess.run(command,capture_output=True,timeout=30)
    if result.returncode:
        raise WorkError('Korrektur nicht möglich: '+result.stderr.decode(errors='replace')[-350:].strip())
    return json.loads(result.stdout)


def run_edit(path,directory,plan,profile,settings):
    plan_path=directory/'plan.json';plan_path.write_text(json.dumps(plan))
    output=directory/'corrected.pdf';audit=directory/'correction-report.json'
    command=[sys.executable,str(ROOT/'correction.py'),'apply',str(path),str(plan_path),str(output),str(audit),'--approve']
    if profile: command.extend(['--profile',profile])
    if settings is not None: command.extend(['--profile-settings',json.dumps(settings,allow_nan=False)])
    result=subprocess.run(command,capture_output=True,timeout=60)
    if result.returncode: raise WorkError('Korrektur abgebrochen: '+result.stderr.decode(errors='replace')[-350:].strip())
    archive=directory/'correction.zip'
    with zipfile.ZipFile(archive,'w',compression=zipfile.ZIP_DEFLATED) as z:
        z.write(output,'corrected.pdf');z.write(audit,'correction-report.json')
    if archive.stat().st_size>MAX_BYTES*2: raise WorkError('Ausgabepaket zu groß.')
    return archive.read_bytes()


def run_icc(root,operation,file=None):
    command=[sys.executable,str(ROOT/'icc_worker.py'),str(root),operation]
    if file is not None:command.append(str(file))
    result=subprocess.run(command,capture_output=True,timeout=25)
    if result.returncode:raise WorkError('ICC: '+result.stderr.decode(errors='replace')[-350:].strip())
    return json.loads(result.stdout)


class Handler(BaseHTTPRequestHandler):
    server_version = 'PrintPilot-PDF-Studio/0.1'
    sys_version = ''

    def setup(self):
        super().setup()
        self.connection.settimeout(15)

    def allowed(self):
        port = self.server.server_port
        hosts = {f'127.0.0.1:{port}', f'localhost:{port}'}
        host = self.headers.get('Host', '')
        origin = self.headers.get('Origin')
        return host in hosts and (origin is None or origin == 'http://' + host)

    def respond(self, status, data, mime, headers=None):
        self.send_response(status)
        self.send_header('Content-Type', mime)
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Content-Security-Policy', "default-src 'self'; img-src 'self' blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'")
        self.send_header('Referrer-Policy', 'no-referrer')
        for key,value in (headers or {}).items():self.send_header(key,value)
        self.end_headers()
        self.wfile.write(data)

    def error(self, status, message):
        self.respond(status, json.dumps({'error': message}).encode(), 'application/json; charset=utf-8')

    def do_GET(self):
        if not self.allowed():
            return self.error(403, 'Nur lokale Aufrufe sind zulässig.')
        if urlsplit(self.path).path=='/api/icc':
            if not SLOTS.acquire(blocking=False):return self.error(503,'Dienst beschäftigt.')
            try:return self.respond(200,json.dumps(run_icc(self.server.icc_root,'list')).encode(),'application/json; charset=utf-8')
            except (WorkError,subprocess.TimeoutExpired):return self.error(422,'ICC-Profile konnten nicht gelesen werden.')
            finally:SLOTS.release()
        assets = {'/preflight_help.mjs': ('preflight_help.mjs', 'text/javascript'), '/press_color.mjs': ('press_color.mjs', 'text/javascript'), '/actions.mjs': ('actions.mjs', 'text/javascript'), '/object_state.mjs': ('object_state.mjs', 'text/javascript'), '/object_ui.mjs': ('object_ui.mjs', 'text/javascript'), '/': ('index.html', 'text/html'), '/app.js': ('app.js', 'text/javascript'), '/style.css': ('style.css', 'text/css'), '/overlay.mjs': ('overlay.mjs', 'text/javascript'), '/color_ui.mjs': ('color_ui.mjs', 'text/javascript'), '/bleed_ui.mjs': ('bleed_ui.mjs', 'text/javascript'), '/impose_ui.mjs': ('impose_ui.mjs', 'text/javascript'), '/machine_ui.mjs': ('machine_ui.mjs', 'text/javascript'), '/press_ui.mjs': ('press_ui.mjs', 'text/javascript'), '/manual_ui.mjs': ('manual_ui.mjs', 'text/javascript')}
        item = assets.get(urlsplit(self.path).path)
        if not item:
            return self.error(404, 'Nicht gefunden.')
        self.respond(200, (ROOT / 'web' / item[0]).read_bytes(), item[1] + '; charset=utf-8')

    def do_POST(self):
        if not self.allowed():
            return self.error(403, 'Nur lokale Aufrufe sind zulässig.')
        parsed = urlsplit(self.path)
        if parsed.path=='/api/actions-validate':
            from action_rules import validate
            try:
                size=int(self.headers.get('Content-Length','0'))
                if (not 0<size<=65536 or self.headers.get('Transfer-Encoding') or
                    self.headers.get('Content-Type')!='application/json'):
                    raise ValueError('Profil als JSON bis 64 KiB erforderlich')
                validate(json.loads(self.rfile.read(size)))
                return self.respond(200,b'{}','application/json')
            except (TypeError,ValueError,RecursionError) as exc:
                return self.error(400,str(exc)[:300])
        if parsed.path in ('/api/actions-plan','/api/actions-apply'):
            return self.do_actions(parsed)
        if parsed.path=='/api/gang-import':return self.do_gang_import(parsed)
        if parsed.path in ('/api/pdf-color-plan','/api/pdf-color-apply','/api/pdf-color-preview','/api/pdf-color-copy','/api/bleed-plan','/api/bleed-preview','/api/bleed-apply','/api/impose-plan','/api/impose-preview','/api/impose-apply'):
            return self.do_pdf_transform(parsed)
        if parsed.path in ('/api/icc/import','/api/color/convert'):
            return self.do_color_post(parsed.path)
        if parsed.path not in ('/api/inspect', '/api/preview', '/api/thumbnails', '/api/edit-plan', '/api/edit'):
            return self.error(404, 'Nicht gefunden.')
        if self.headers.get('Content-Type') != 'application/pdf' or self.headers.get('Transfer-Encoding'):
            return self.error(415, 'PDF als application/pdf erforderlich.')
        try:
            size = int(self.headers.get('Content-Length', '0'))
        except ValueError:
            return self.error(400, 'Ungültige Dateigröße.')
        if not 0 < size <= MAX_BYTES:
            return self.error(413, 'PDF darf maximal 100 MiB groß sein.')
        try:
            params = parse_qs(parsed.query, max_num_fields=10, strict_parsing=True)
            if any(len(values) != 1 for values in params.values()):
                raise ValueError()
            if parsed.path in ('/api/edit-plan','/api/edit'):
                raw_options=params.pop('options',[None])[0]
                if raw_options is None or len(raw_options)>2048: raise ValueError()
                options=json.loads(raw_options)
                if not isinstance(options,dict) or options.get('operation') not in ('define_trim','trim','rotate','insert_blank','remove_blank'): raise ValueError()
                allowed={'define_trim':{'operation','page'} | ({'size_mm'} if 'size_mm' in options else set()),'trim':{'operation','target','tolerance'},'rotate':{'operation','page','degrees'},'insert_blank':{'operation','position','size_mm'},'remove_blank':{'operation','page'}}[options['operation']]
                if set(options)!=allowed: raise ValueError()
                for key in ('target','size_mm'):
                    if key in options and (not isinstance(options[key],list) or len(options[key])!=2 or any(isinstance(v,bool) or not isinstance(v,(str,int,float)) or not Decimal('0.01')<=Decimal(str(v))<=Decimal('100000') for v in options[key])): raise ValueError()
                for key in ('page','degrees','position'):
                    if key in options and type(options[key]) is not int: raise ValueError()
                if 'tolerance' in options and (isinstance(options['tolerance'],bool) or not isinstance(options['tolerance'],(int,float,str)) or not Decimal('0')<=Decimal(str(options['tolerance']))<=Decimal('10')): raise ValueError()
                expected_token=params.pop('token',[None])[0]
                expected_source=params.pop('source',[None])[0]
                if not expected_source or len(expected_source)!=64 or any(c not in '0123456789abcdef' for c in expected_source): raise ValueError()
                copy_only=parsed.path=='/api/edit' and params.pop('copy',['0'])[0]=='1'
                approved=params.pop('approve',[None])[0]
                if parsed.path=='/api/edit' and (approved!='1' or not expected_token or len(expected_token)!=64): raise ValueError()
                profile=params.pop('profile',[None])[0]
                if profile not in (None,'offset','digital'): raise ValueError()
                raw_settings=params.pop('settings',[None])[0];settings=None
                if raw_settings is not None:
                    if profile is None or len(raw_settings)>4096: raise ValueError()
                    settings=json.loads(raw_settings)
                    if not isinstance(settings,dict): raise ValueError()
                    get_profile(profile,settings)
                if params: raise ValueError()
            elif parsed.path == '/api/inspect':
                profile = params.pop('profile', [None])[0]
                if profile not in (None, 'offset', 'digital'):
                    raise ValueError()
                raw_settings = params.pop('settings', [None])[0]
                settings = None
                if raw_settings is not None:
                    if profile is None or len(raw_settings)>4096: raise ValueError()
                    settings = json.loads(raw_settings)
                    if not isinstance(settings,dict): raise ValueError()
                    get_profile(profile,settings)
                tolerance = params.pop('tolerance', ['0.25'])[0]
                if not Decimal('0') <= Decimal(tolerance) <= Decimal('10'): raise ValueError()
                if set(params) not in (set(), {'width', 'height'}):
                    raise ValueError()
                target = [params[k][0] for k in ('width', 'height')] if params else None
                if target and any(not Decimal('0.01') <= Decimal(v) <= Decimal('100000') for v in target):
                    raise ValueError()
            elif parsed.path=='/api/thumbnails':
                if set(params)!={'pages'}:raise ValueError()
                pages=[int(n) for n in params['pages'][0].split(',')]
                if not 1<=len(pages)<=6 or len(set(pages))!=len(pages) or min(pages)<1:raise ValueError()
                target=profile=settings=None
                tolerance='0.25'
            else:
                if set(params) != {'page'}:
                    raise ValueError()
                page = int(params['page'][0])
                target = None
                profile = None
                settings = None
                tolerance = "0.25"
        except (ValueError, InvalidOperation):
            return self.error(400, 'Ungültige Prüfparameter.')
        if not SLOTS.acquire(blocking=False):
            return self.error(503, 'PDF-Dienst beschäftigt. Bitte erneut versuchen.')
        try:
            with tempfile.TemporaryDirectory(prefix='printpilot-pdf-') as name:
                directory = Path(name)
                path = directory / 'input.pdf'
                with path.open('wb') as out:
                    remaining = size
                    while remaining:
                        chunk = self.rfile.read(min(remaining, 65536))
                        if not chunk:
                            raise WorkError('Unvollständige PDF-Datei.')
                        out.write(chunk)
                        remaining -= len(chunk)
                if parsed.path in ('/api/edit-plan','/api/edit'):
                    plan=run_edit_plan(path,options)
                    if plan['source_sha256']!=expected_source: raise WorkError('Dateirevision stimmt nicht mit dem Prüfbericht überein.')
                    token=plan_token(plan)
                    if parsed.path=='/api/edit-plan':
                        self.respond(200,json.dumps({'plan':plan,'token':token}).encode(),'application/json; charset=utf-8')
                    else:
                        if token!=expected_token: raise WorkError('Korrekturplan hat sich geändert. Erneut prüfen und bestätigen.')
                        archive=run_edit(path,directory,plan,profile,settings)
                        if copy_only:
                            self.respond(200,(directory/'corrected.pdf').read_bytes(),'application/pdf')
                        else:
                            self.respond(200,archive,'application/zip')
                    return
                report = run_inspection(path, target, profile, settings, tolerance)
                if parsed.path == '/api/inspect':
                    self.respond(200, json.dumps(report).encode(), 'application/json; charset=utf-8')
                elif parsed.path=='/api/thumbnails':
                    if max(pages)>report['page_count']:raise WorkError('Ungültige Seitennummer.')
                    images={}
                    for n in pages:
                        if 'boxes' in report['pages'][n-1]:
                            images[n]=base64.b64encode(render_page(path,report,n,directory,384)).decode('ascii')
                    self.respond(200,json.dumps({'source':report['source_sha256'],'images':images}).encode(),'application/json')
                else:
                    self.respond(200, render_page(path, report, page, directory), 'image/png')
        except subprocess.TimeoutExpired:
            self.error(504, 'Zeitlimit bei PDF-Verarbeitung erreicht.')
        except WorkError as exc:
            self.error(422, str(exc))
        except (socket.timeout, OSError):
            try:
                self.error(400, 'PDF-Übertragung oder Verarbeitung fehlgeschlagen.')
            except OSError:
                pass
        finally:
            SLOTS.release()

    def do_gang_import(self,parsed):
        if self.headers.get('Content-Type')!='application/octet-stream' or self.headers.get('Transfer-Encoding'):return self.error(415,'PDF-Paket erforderlich.')
        try:
            size=int(self.headers.get('Content-Length','0'));params=parse_qs(parsed.query,max_num_fields=2,strict_parsing=True)
            if set(params)!={'sizes','approve'} or params['approve']!=['1'] or len(params['sizes'])!=1:raise ValueError()
            sizes=json.loads(params['sizes'][0])
            if not isinstance(sizes,list) or not 2<=len(sizes)<=24 or any(type(n) is not int or n<=0 for n in sizes) or sum(sizes)!=size:raise ValueError()
        except (ValueError,TypeError):return self.error(400,'Ungültiges PDF-Paket oder Freigabe fehlt.')
        if size>MAX_BYTES:return self.error(413,'PDF-Paket überschreitet 100 MiB.')
        if not SLOTS.acquire(blocking=False):return self.error(503,'Dienst beschäftigt.')
        try:
            with tempfile.TemporaryDirectory(prefix='printpilot-gang-import-') as name:
                directory=Path(name);paths=[]
                for i,n in enumerate(sizes):
                    p=directory/f'source-{i}.pdf';paths.append(p)
                    with p.open('wb') as out:
                        while n:
                            chunk=self.rfile.read(min(n,65536))
                            if not chunk:raise WorkError('Unvollständige PDF.')
                            out.write(chunk);n-=len(chunk)
                output=directory/'compiled.pdf';command=[sys.executable,str(ROOT/'gang_import.py'),str(output),*map(str,paths),'--approve']
                result=subprocess.run(command,capture_output=True,timeout=60)
                if result.returncode:raise WorkError(result.stderr.decode(errors='replace')[-350:].strip())
                manifest=json.loads(result.stdout);counts=[m['last_page']-m['first_page']+1 for m in manifest]
                self.respond(200,output.read_bytes(),'application/pdf',{'X-PrintPilot-Page-Counts':json.dumps(counts,separators=(',',':'))})
        except WorkError as exc:self.error(422,str(exc))
        except subprocess.TimeoutExpired:self.error(504,'Zeitlimit bei PDF-Zusammenstellung erreicht.')
        except (OSError,ValueError):self.error(400,'PDF-Zusammenstellung fehlgeschlagen.')
        finally:SLOTS.release()

    def do_actions(self,parsed):
        from action_batch import unpack,process
        if parsed.query or self.headers.get('Content-Type')!='application/x-printpilot-actions' or self.headers.get('Transfer-Encoding'):
            return self.error(415,'Aktionsstapel erforderlich.')
        if not SLOTS.acquire(blocking=False):
            return self.error(503,'Dienst beschäftigt.')
        try:
            stage=parsed.path.split('-')[-1]
            req=unpack(self.rfile,int(self.headers.get('Content-Length','0')),stage)
            with tempfile.TemporaryDirectory(prefix='printpilot-actions-') as name:
                results=process(self.rfile,req,stage,Path(name))
                if stage=='plan':
                    self.respond(200,json.dumps(results).encode(),'application/json; charset=utf-8')
                else:
                    failed=sum('error' in r for r in results)
                    self.respond(200,(Path(name)/'actions.zip').read_bytes(),'application/zip',
                                 {'X-PrintPilot-Failed':str(failed)})
        except (ValueError,TypeError,OSError,RecursionError) as exc:
            self.error(400,str(exc)[:300])
        finally:
            SLOTS.release()

    def do_pdf_transform(self,parsed):
        impose=parsed.path.startswith('/api/impose-')
        framed=impose and self.headers.get('Content-Type')=='application/x-printpilot-impose'
        if (not framed and self.headers.get('Content-Type')!='application/pdf') or self.headers.get('Transfer-Encoding'):return self.error(415,'PDF erforderlich.')
        try:
            size=int(self.headers.get('Content-Length','0'))
            if framed:
                # Four-byte big-endian JSON byte length, UTF-8 plan request, then PDF.
                if parsed.query or not 4<size<=MAX_BYTES+131076:raise ValueError()
                length=int.from_bytes(self.rfile.read(4),'big')
                if not 0<length<=131072 or size<=length+4:raise ValueError()
                request=json.loads(self.rfile.read(length).decode('utf-8'))
                size-=length+4
            else:
                params=parse_qs(parsed.query,max_num_fields=1,strict_parsing=True)
                if set(params)!={'request'} or len(params['request'])!=1 or len(params['request'][0])>(12000 if impose else 4096):raise ValueError()
                request=json.loads(params['request'][0])
            bleed=parsed.path.startswith('/api/bleed-');stage=parsed.path.rsplit('-',1)[-1]
            if not isinstance(request,dict) or 'stage' in request:raise ValueError()
            if stage in ('apply','preview','copy') and not isinstance(request.get('token'),str):raise ValueError()
            if stage in ('apply','copy') and request.get('approve') is not True:raise ValueError()
            request['stage']=stage
        except (ValueError,TypeError):return self.error(400,'Ungültige PDF-Bearbeitungsanfrage.')
        if not 0<size<=MAX_BYTES:return self.error(413,'PDF fehlt oder ist zu groß.')
        if not SLOTS.acquire(blocking=False):return self.error(503,'Dienst beschäftigt.')
        try:
            with tempfile.TemporaryDirectory(prefix='printpilot-pdf-color-') as name:
                directory=Path(name);path=directory/'input.pdf';config=directory/'request.json';config.write_text(json.dumps(request))
                with path.open('wb') as out:
                    remaining=size
                    while remaining:
                        chunk=self.rfile.read(min(remaining,65536))
                        if not chunk:raise WorkError('Unvollständige PDF.')
                        out.write(chunk);remaining-=len(chunk)
                command=[sys.executable,str(ROOT/('impose_worker.py' if impose else 'bleed_worker.py')),str(path),str(config),str(directory)] if bleed or impose else [sys.executable,str(ROOT/'pdf_color_worker.py'),str(self.server.icc_root),str(path),str(config),str(directory)]
                result=subprocess.run(command,capture_output=True,timeout=90)
                if result.returncode:raise WorkError(result.stderr.decode(errors='replace')[-350:].strip())
                if stage=='plan':self.respond(200,json.dumps(json.loads(result.stdout)).encode(),'application/json; charset=utf-8')
                elif stage=='copy':
                    pdf=directory/'corrected.pdf'
                    if pdf.stat().st_size>MAX_BYTES:raise WorkError('Arbeitskopie zu groß.')
                    self.respond(200,pdf.read_bytes(),'application/pdf')
                elif stage=='preview' and not (bleed or impose):
                    self.respond(200,(directory/'object-preview.png').read_bytes(),'image/png')
                elif stage=='preview':self.respond(200,(directory/('impose-preview.png' if impose else 'bleed-preview.png')).read_bytes(),'image/png')
                else:
                    archive=directory/('impose.zip' if impose else 'bleed.zip' if bleed else 'color.zip')
                    if archive.stat().st_size>MAX_BYTES*2:raise WorkError('Ausgabepaket zu groß.')
                    self.respond(200,archive.read_bytes(),'application/zip')
        except WorkError as exc:self.error(422,str(exc))
        except subprocess.TimeoutExpired:self.error(504,'Zeitlimit bei PDF-Bearbeitung erreicht.')
        except (OSError,ValueError):self.error(400,'PDF-Bearbeitung fehlgeschlagen.')
        finally:SLOTS.release()

    def do_color_post(self,path):
        importing=path=='/api/icc/import';mime='application/octet-stream' if importing else 'application/json';limit=MAX_ICC_BYTES if importing else 8192
        if self.headers.get('Content-Type')!=mime or self.headers.get('Transfer-Encoding'):return self.error(415,'Ungültiger ICC-Anfragetyp.')
        try:size=int(self.headers.get('Content-Length','0'))
        except ValueError:return self.error(400,'Ungültige Dateigröße.')
        if not 0<size<=limit:return self.error(413,'ICC-Anfrage zu groß oder leer.')
        if not SLOTS.acquire(blocking=False):return self.error(503,'Dienst beschäftigt.')
        try:
            with tempfile.TemporaryDirectory(prefix='printpilot-icc-') as name:
                file=Path(name)/'request';data=self.rfile.read(size)
                if len(data)!=size:raise WorkError('Unvollständige Anfrage.')
                file.write_bytes(data);result=run_icc(self.server.icc_root,'import' if importing else 'convert',file)
                self.respond(200,json.dumps(result).encode(),'application/json; charset=utf-8')
        except WorkError as exc:self.error(422,str(exc))
        except subprocess.TimeoutExpired:self.error(504,'ICC-Verarbeitung hat das Zeitlimit erreicht.')
        except (OSError,ValueError):self.error(400,'ICC-Anfrage konnte nicht verarbeitet werden.')
        finally:SLOTS.release()


def make_server(port=8765,icc_root=None):
    server=ThreadingHTTPServer(('127.0.0.1', port), Handler)
    server.icc_root=Path(icc_root or os.environ.get('PRINTPILOT_ICC_ROOT') or (Path.home()/'.local/share/printpilot/pdf-studio/icc'))
    return server


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=8765)
    args = parser.parse_args()
    with make_server(args.port) as server:
        print(f'PrintPilot PDF Studio: http://127.0.0.1:{server.server_port}', flush=True)
        server.serve_forever()
