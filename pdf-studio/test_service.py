import http.client
import hashlib
import io
import zipfile
import json
import shutil
import tempfile
import threading
from urllib.parse import urlencode
import unittest
from pathlib import Path
from pypdf import PdfWriter, PdfReader
from pypdf.generic import RectangleObject, NameObject
from service import make_server


class ServiceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.icc_temp=tempfile.TemporaryDirectory()
        cls.server = make_server(0,icc_root=cls.icc_temp.name)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        with tempfile.TemporaryDirectory() as root:
            path = Path(root) / 'test.pdf'
            writer = PdfWriter()
            page = writer.add_blank_page(216, 303)
            page[NameObject('/TrimBox')] = RectangleObject((3, 3, 213, 300))
            page[NameObject('/BleedBox')] = RectangleObject((0, 0, 216, 303))
            writer.add_blank_page(300, 200)
            writer.write(path)
            cls.pdf = path.read_bytes()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()
        cls.icc_temp.cleanup()

    def request(self, method, path, body=None, headers=None):
        client = http.client.HTTPConnection('127.0.0.1', self.server.server_port, timeout=40)
        try:
            client.request(method, path, body, headers or {})
            response = client.getresponse()
            return response.status, response.read(), dict(response.getheaders())
        finally:
            client.close()

    def post(self, path, body=None):
        return self.request('POST', path, self.pdf if body is None else body, {'Content-Type':'application/pdf'})

    def test_assets(self):
        for path in ('/', '/app.js', '/style.css', '/overlay.mjs', '/color_ui.mjs', '/bleed_ui.mjs','/impose_ui.mjs','/manual_ui.mjs','/press_ui.mjs','/machine_ui.mjs'):
            status, body, headers = self.request('GET', path)
            self.assertEqual(status, 200)
            self.assertTrue(body)
            self.assertEqual(headers['Cache-Control'], 'no-store')

    @unittest.skipUnless(shutil.which('pdftoppm'), 'Poppler missing')
    def test_impose_plan_preview_and_zip(self):
        from pypdf.generic import DecodedStreamObject
        w=PdfWriter();p=w.add_blank_page(80,60);p[NameObject('/TrimBox')]=RectangleObject((0,0,80,60))
        stream=DecodedStreamObject();stream.set_data(b'0 0 1 rg 0 0 80 60 re f');p[NameObject('/Contents')]=w._add_object(stream)
        out=io.BytesIO();w.write(out);pdf=out.getvalue()
        req={'source':hashlib.sha256(pdf).hexdigest(),'options':{'page':1,'sheet_mm':[100,100],'margins_mm':[5,5,5,10],'bleed_mm':0,'gap_mm':[2,2],'rotation':'auto'}}
        call=lambda stage,r:self.post('/api/impose-'+stage+'?'+urlencode({'request':json.dumps(r)}),pdf)
        status,body,_=call('plan',req);self.assertEqual(status,200,body);draft=json.loads(body);self.assertGreater(draft['plan']['count'],1)
        req['token']=draft['token'];status,body,_=call('preview',req);self.assertEqual(status,200,body[:300]);self.assertTrue(body.startswith(b'\x89PNG'))
        self.assertEqual(call('apply',req)[0],400);req['approve']=True
        self.assertEqual(call('apply',{**req,'token':'bad'})[0],422)
        status,body,_=call('apply',req);self.assertEqual(status,200,body[:300])
        with zipfile.ZipFile(io.BytesIO(body)) as z:
            p=z.read('imposed.pdf');audit=json.loads(z.read('impose-report.json'));self.assertEqual(audit['output_sha256'],hashlib.sha256(p).hexdigest());self.assertEqual(len(PdfReader(io.BytesIO(p)).pages),1)

    @unittest.skipUnless(shutil.which('pdftoppm'), 'Poppler missing')
    def test_duplex_marks_preview_both_sides_and_download(self):
        from pypdf.generic import DecodedStreamObject
        w=PdfWriter()
        for color in ('1 0 0','0 0 1'):
            page=w.add_blank_page(80,60);page[NameObject('/TrimBox')]=RectangleObject((0,0,80,60))
            stream=DecodedStreamObject();stream.set_data((color+' rg 0 0 80 60 re f').encode());page[NameObject('/Contents')]=w._add_object(stream)
        out=io.BytesIO();w.write(out);pdf=out.getvalue()
        req={'source':hashlib.sha256(pdf).hexdigest(),'options':{'page':1,'back_page':2,'turn':'top_bottom','sheet_mm':[120,120],'margins_mm':[5,5,5,10],'bleed_mm':0,'gap_mm':[2,2],'rotation':'auto','marks':{'crop':True,'registration':True}}}
        call=lambda stage,r:self.post('/api/impose-'+stage+'?'+urlencode({'request':json.dumps(r)}),pdf)
        status,body,_=call('plan',req);self.assertEqual(status,200,body[:300]);draft=json.loads(body);req['token']=draft['token'];self.assertEqual(len(draft['plan']['sides']),2)
        png=[]
        for i in (1,2):
            status,body,_=call('preview',{**req,'preview_side':i});self.assertEqual(status,200,body[:300]);self.assertTrue(body.startswith(b'\x89PNG'));png.append(body)
        self.assertNotEqual(*png);self.assertEqual(call('preview',{**req,'preview_side':3})[0],422)
        status,body,_=call('apply',{**req,'approve':True});self.assertEqual(status,200,body[:300])
        with zipfile.ZipFile(io.BytesIO(body)) as z:
            p=z.read('imposed.pdf');audit=json.loads(z.read('impose-report.json'));self.assertEqual(audit['output_sha256'],hashlib.sha256(p).hexdigest());self.assertEqual(len(PdfReader(io.BytesIO(p)).pages),2)
    @unittest.skipUnless(shutil.which('pdftoppm'), 'Poppler missing')
    def test_cut_stack_http_plan_preview_and_csv_zip(self):
        from pypdf.generic import DecodedStreamObject
        w=PdfWriter()
        for i in range(10):
            page=w.add_blank_page(80,60);page[NameObject('/TrimBox')]=RectangleObject((0,0,80,60))
            stream=DecodedStreamObject();stream.set_data(f'{i/10} 0 0 rg 0 0 80 60 re f'.encode());page[NameObject('/Contents')]=w._add_object(stream)
        out=io.BytesIO();w.write(out);pdf=out.getvalue()
        req={'source':hashlib.sha256(pdf).hexdigest(),'options':{'mode':'cut_stack','start_page':1,'end_page':10,'record_sides':2,'turn':'left_right','sheet_mm':[100,100],'margins_mm':[5,5,5,10],'bleed_mm':0,'gap_mm':[2,2],'rotation':'0','grid':[2,2]}}
        call=lambda stage,r:self.post('/api/impose-'+stage+'?'+urlencode({'request':json.dumps(r)}),pdf)
        status,body,_=call('plan',req);self.assertEqual(status,200,body[:300]);draft=json.loads(body);req['token']=draft['token'];self.assertEqual(draft['plan']['sheet_count'],2);self.assertEqual(draft['plan']['blank_slots'],3)
        status,body,_=call('preview',{**req,'preview_side':4});self.assertEqual(status,200,body[:300]);self.assertTrue(body.startswith(b'\x89PNG'))
        self.assertEqual(call('apply',req)[0],400)
        status,body,_=call('apply',{**req,'approve':True});self.assertEqual(status,200,body[:300])
        with zipfile.ZipFile(io.BytesIO(body)) as z:
            p=z.read('imposed.pdf');self.assertEqual(len(PdfReader(io.BytesIO(p)).pages),4);self.assertIn('cut-stack-map.csv',z.namelist());self.assertEqual(len(z.read('cut-stack-map.csv').decode('utf-8-sig').splitlines()),9)
    @unittest.skipUnless(shutil.which('pdftoppm'), 'Poppler missing')
    def test_gang_import_plan_preview_and_runlist(self):
        from pypdf.generic import DecodedStreamObject
        parts=[]
        for width,height in ((80,60),(100,150)):
            w=PdfWriter();page=w.add_blank_page(width,height);page[NameObject('/TrimBox')]=RectangleObject((0,0,width,height))
            stream=DecodedStreamObject();stream.set_data(b'0 0 1 rg 0 0 300 300 re f');page[NameObject('/Contents')]=w._add_object(stream)
            out=io.BytesIO();w.write(out);parts.append(out.getvalue())
        query={'sizes':json.dumps([len(p) for p in parts])};headers={'Content-Type':'application/octet-stream'}
        self.assertEqual(self.request('POST','/api/gang-import?'+urlencode(query),b''.join(parts),headers)[0],400)
        query['approve']='1';status,pdf,h=self.request('POST','/api/gang-import?'+urlencode(query),b''.join(parts),headers)
        self.assertEqual(status,200,pdf[:300]);self.assertEqual(json.loads(h['X-PrintPilot-Page-Counts']),[1,1])
        req={'source':hashlib.sha256(pdf).hexdigest(),'options':{'mode':'gang','jobs':[{'name':'A','page':1,'quantity':120},{'name':'B','page':2,'quantity':87}],'sheet_mm':[100,100],'margins_mm':[5,5,5,5],'bleed_mm':0,'gap_mm':[2,2],'rotation':'auto'}}
        call=lambda stage,r:self.post('/api/impose-'+stage+'?'+urlencode({'request':json.dumps(r)}),pdf)
        status,body,_=call('plan',req);self.assertEqual(status,200,body[:300]);draft=json.loads(body);req['token']=draft['token'];self.assertTrue(draft['plan']['quantity_verified']);self.assertEqual(len(draft['plan']['declared_compilation_sources']),2)
        status,body,_=call('preview',{**req,'preview_side':draft['plan']['output_page_count']});self.assertEqual(status,200,body[:300]);self.assertTrue(body.startswith(b'\x89PNG'))
        self.assertEqual(call('apply',req)[0],400);status,body,_=call('apply',{**req,'approve':True});self.assertEqual(status,200,body[:300])
        with zipfile.ZipFile(io.BytesIO(body)) as z:
            p=z.read('imposed.pdf');self.assertEqual(len(PdfReader(io.BytesIO(p)).pages),draft['plan']['output_page_count']);self.assertIn('gang-runlist.csv',z.namelist());self.assertIn(hashlib.sha256(parts[0]).hexdigest(),z.read('gang-runlist.csv').decode('utf-8-sig'))

    @unittest.skipUnless(shutil.which('pdftoppm'), 'Poppler missing')
    def test_booklet_separate_cover_preview_and_component_zip(self):
        from pypdf.generic import DecodedStreamObject
        w=PdfWriter()
        for i in range(12):
            page=w.add_blank_page(80,60);page[NameObject('/TrimBox')]=RectangleObject((0,0,80,60))
            stream=DecodedStreamObject();stream.set_data(f'{i/12} 0 0 rg 0 0 80 60 re f'.encode());page[NameObject('/Contents')]=w._add_object(stream)
        out=io.BytesIO();w.write(out);pdf=out.getvalue()
        req={'source':hashlib.sha256(pdf).hexdigest(),'options':{'mode':'booklet','start_page':5,'end_page':12,'cover_pages':[1,2,3,4],'sheet_mm':[100,100],'cover_sheet_mm':[120,100],'margins_mm':[5,5,5,5],'bleed_mm':0,'gap_mm':[2,2],'rotation':'0','cover_rotation':'0','turn':'left_right','grid':[1,1],'cover_grid':[1,1],'quantity':10}}
        call=lambda stage,r:self.post('/api/impose-'+stage+'?'+urlencode({'request':json.dumps(r)}),pdf)
        status,body,_=call('plan',req);self.assertEqual(status,200,body[:300]);draft=json.loads(body);req['token']=draft['token'];self.assertEqual(draft['plan']['output_page_count'],6);self.assertTrue(draft['plan']['sequence_verified'])
        for i in (1,3):
            status,body,_=call('preview',{**req,'preview_side':i});self.assertEqual(status,200,body[:300]);self.assertTrue(body.startswith(b'\x89PNG'))
        self.assertEqual(call('apply',req)[0],400)
        status,body,_=call('apply',{**req,'approve':True});self.assertEqual(status,200,body[:300])
        with zipfile.ZipFile(io.BytesIO(body)) as z:
            self.assertEqual(len(PdfReader(io.BytesIO(z.read('imposed.pdf'))).pages),6);self.assertEqual(len(PdfReader(io.BytesIO(z.read('umschlag.pdf'))).pages),2);self.assertEqual(len(PdfReader(io.BytesIO(z.read('inhalt.pdf'))).pages),4);self.assertIn('booklet-runlist.csv',z.namelist())

    @unittest.skipUnless(shutil.which('pdftoppm'), 'Poppler missing')
    def test_fold_signature_preview_and_runlist(self):
        from pypdf.generic import DecodedStreamObject
        w=PdfWriter()
        for i in range(12):
            page=w.add_blank_page(80,60);page[NameObject('/TrimBox')]=RectangleObject((0,0,80,60))
            stream=DecodedStreamObject();stream.set_data(f'{i/12} 0 0 rg 0 0 80 60 re f'.encode());page[NameObject('/Contents')]=w._add_object(stream)
        out=io.BytesIO();w.write(out);pdf=out.getvalue()
        req={'source':hashlib.sha256(pdf).hexdigest(),'options':{'mode':'fold_signature','preset':'12_zigzag_cross','start_page':1,'end_page':12,'sheet_mm':[120,100],'margins_mm':[5]*4,'bleed_mm':0,'gap_mm':[2,2],'rotation':'0','turn':'left_right','grid':[1,1],'quantity':10}}
        call=lambda stage,r:self.post('/api/impose-'+stage+'?'+urlencode({'request':json.dumps(r)}),pdf)
        status,body,_=call('plan',req);self.assertEqual(status,200,body[:300]);draft=json.loads(body);req['token']=draft['token'];self.assertEqual(draft['plan']['pages_per_signature'],12)
        for i in (1,2):
            status,body,_=call('preview',{**req,'preview_side':i});self.assertEqual(status,200,body[:300]);self.assertTrue(body.startswith(b'\x89PNG'))
        self.assertEqual(call('apply',req)[0],400)
        status,body,_=call('apply',{**req,'approve':True});self.assertEqual(status,200,body[:300])
        with zipfile.ZipFile(io.BytesIO(body)) as z:
            self.assertEqual(len(PdfReader(io.BytesIO(z.read('imposed.pdf'))).pages),2)
            self.assertIn('fold-signature-runlist.csv',z.namelist())

    @unittest.skipUnless(shutil.which('pdftoppm'), 'Poppler missing')
    def test_binding_preview_and_split_export(self):
        from pypdf.generic import DecodedStreamObject
        w=PdfWriter()
        for i in range(10):
            width=80 if i<8 else 160
            page=w.add_blank_page(width,60);page[NameObject('/TrimBox')]=RectangleObject((0,0,width,60))
            stream=DecodedStreamObject();stream.set_data(f'{i/10} 0 0 rg 0 0 {width} 60 re f'.encode());page[NameObject('/Contents')]=w._add_object(stream)
        out=io.BytesIO();w.write(out);pdf=out.getvalue()
        req={'source':hashlib.sha256(pdf).hexdigest(),'options':{'mode':'binding','binding':'sewn','start_page':1,'end_page':8,'sections':[4,4],'sheet_mm':[120,100],'margins_mm':[5]*4,'bleed_mm':0,'gap_mm':[2,2],'rotation':'0','turn':'left_right','grid':[1,1],'quantity':10,'cover':{'pages':[9,10],'sheet_mm':[140,100],'margins_mm':[5]*4,'bleed_mm':0,'rotation':'0','grid':[1,1]}}}
        call=lambda stage,r:self.post('/api/impose-'+stage+'?'+urlencode({'request':json.dumps(r)}),pdf)
        status,body,_=call('plan',req);self.assertEqual(status,200,body[:300]);draft=json.loads(body);req['token']=draft['token'];self.assertEqual(draft['plan']['section_sizes'],[4,4])
        for i in (2,5):
            status,body,_=call('preview',{**req,'preview_side':i});self.assertEqual(status,200,body[:300]);self.assertTrue(body.startswith(b'\x89PNG'))
        self.assertEqual(call('apply',req)[0],400)
        status,body,_=call('apply',{**req,'approve':True});self.assertEqual(status,200,body[:300])
        with zipfile.ZipFile(io.BytesIO(body)) as z:
            self.assertEqual(len(PdfReader(io.BytesIO(z.read('imposed.pdf'))).pages),6)
            self.assertEqual(len(PdfReader(io.BytesIO(z.read('inhalt.pdf'))).pages),4)
            self.assertEqual(len(PdfReader(io.BytesIO(z.read('umschlag.pdf'))).pages),2)
            self.assertIn('binding-runlist.csv',z.namelist())

    @unittest.skipUnless(shutil.which('pdftoppm'), 'Poppler missing')
    def test_manual_editor_preview_and_runlist(self):
        from pypdf.generic import DecodedStreamObject
        w=PdfWriter()
        for i in range(2):
            page=w.add_blank_page(80,60);page[NameObject('/TrimBox')]=RectangleObject((0,0,80,60))
            stream=DecodedStreamObject();stream.set_data(f'{i} 0 0 rg 0 0 80 60 re f'.encode());page[NameObject('/Contents')]=w._add_object(stream)
        out=io.BytesIO();w.write(out);pdf=out.getvalue()
        req={'source':hashlib.sha256(pdf).hexdigest(),'options':{'mode':'manual','sheet_mm':[120,100],'margins_mm':[5]*4,'bleed_mm':0,'gap_mm':[2,2],'duplex':True,'turn':'left_right','print_count':10,'slots':[{'page':1,'back_page':2,'xy_mm':[10,10],'rotation':90},{'page':2,'back_page':None,'xy_mm':[60,10],'rotation':0}]}}
        call=lambda stage,r:self.post('/api/impose-'+stage+'?'+urlencode({'request':json.dumps(r)}),pdf)
        status,body,_=call('plan',req);self.assertEqual(status,200,body[:300]);draft=json.loads(body);req['token']=draft['token'];self.assertEqual(draft['plan']['count'],2)
        for i in (1,2):
            status,body,_=call('preview',{**req,'preview_side':i});self.assertEqual(status,200,body[:300]);self.assertTrue(body.startswith(b'\x89PNG'))
        self.assertEqual(call('apply',req)[0],400)
        status,body,_=call('apply',{**req,'approve':True});self.assertEqual(status,200,body[:300])
        with zipfile.ZipFile(io.BytesIO(body)) as z:
            self.assertEqual(len(PdfReader(io.BytesIO(z.read('imposed.pdf'))).pages),2)
            self.assertIn('manual-runlist.csv',z.namelist())

    def test_large_manual_binary_request(self):
        slots=[{'page':1,'xy_mm':[10+(i%25)*76,10+(i//25)*106],'grain':'any','rotation':0} for i in range(250)]
        req={'source':hashlib.sha256(self.pdf).hexdigest(),'options':{'mode':'manual','sheet_mm':[1950,1100],'margins_mm':[5]*4,'bleed_mm':0,'gap_mm':[1,1],'duplex':False,'slots':slots}}
        headers={'Content-Type':'application/x-printpilot-impose'}
        def call(stage):
            data=json.dumps(req).encode();self.assertGreater(len(data),12000)
            return self.request('POST','/api/impose-'+stage,len(data).to_bytes(4,'big')+data+self.pdf,headers)
        status,body,_=call('plan');self.assertEqual(status,200,body[:300]);draft=json.loads(body)
        self.assertEqual(draft['plan']['count'],250);req['token']=draft['token'];req['approve']=True
        status,body,_=call('apply');self.assertEqual(status,200,body[:300])
        with zipfile.ZipFile(io.BytesIO(body)) as z:
            self.assertEqual(len(z.read('manual-runlist.csv').splitlines()),251)
            self.assertEqual(len(PdfReader(io.BytesIO(z.read('imposed.pdf'))).pages),1)
        for data in (b'bad',b'xxxxxx',bytes(8)):
            self.assertEqual(self.request('POST','/api/impose-plan',data,headers)[0],400)

    @unittest.skipUnless(shutil.which('pdftoppm'), 'Poppler missing')
    def test_thumbnail_batch_and_source_revision(self):
        import base64
        from PIL import Image
        status,body,_=self.post('/api/thumbnails?pages=2,1')
        self.assertEqual(status,200,body[:200])
        data=json.loads(body)
        self.assertEqual(data['source'],hashlib.sha256(self.pdf).hexdigest())
        self.assertEqual(set(data['images']),{'1','2'})
        for value in data['images'].values():
            with Image.open(io.BytesIO(base64.b64decode(value))) as im:
                self.assertEqual(im.format,'PNG')
                self.assertEqual(max(im.size),384)
        for q in ('0','1,1','1,2,3,4,5,6,7','bad'):
            self.assertEqual(self.post('/api/thumbnails?pages='+q)[0],400)
        self.assertEqual(self.post('/api/thumbnails?pages=3')[0],422)

    def test_press_marks_worker_export(self):
        opts={'mode':'manual','sheet_mm':[300,200],'margins_mm':[5]*4,'bleed_mm':0,'gap_mm':[0,0],'duplex':False,'slots':[{'page':1,'xy_mm':[50,40],'rotation':0}],'press':{'job':'D-26','customer':'Müller','items':[{'kind':'label','xy_mm':[10,10]},{'kind':'offset','xy_mm':[10,22]}]}}
        req={'source':hashlib.sha256(self.pdf).hexdigest(),'options':opts}
        def call(stage):
            data=json.dumps(req,ensure_ascii=False).encode()
            return self.request('POST','/api/impose-'+stage,len(data).to_bytes(4,'big')+data+self.pdf,{'Content-Type':'application/x-printpilot-impose'})
        status,body,_=call('plan');self.assertEqual(status,200,body[:300])
        req.update(token=json.loads(body)['token'],approve=True)
        status,body,_=call('apply');self.assertEqual(status,200,body[:300])
        with zipfile.ZipFile(io.BytesIO(body)) as z:
            self.assertIn('Müller',json.loads(z.read('impose-report.json'))['plan']['sides'][0]['press_items'][0]['text'])
            self.assertIn(b'0 1 1 0 k',PdfReader(io.BytesIO(z.read('imposed.pdf'))).pages[0].get_contents().get_data())

    def test_inspection(self):
        status, body, _ = self.post('/api/inspect?width=210&height=297')
        self.assertEqual(status, 200)
        report = json.loads(body)
        self.assertEqual(report['page_count'], 2)
        self.assertFalse(report['production_approved'])
        self.assertIn('FORMAT_OUTSIDE_TOLERANCE', report['pages'][0]['issues'])

    @unittest.skipUnless(shutil.which('pdftoppm'), 'Poppler missing')
    def test_preview(self):
        status, body, headers = self.post('/api/preview?page=2')
        self.assertEqual(status, 200)
        self.assertEqual(headers['Content-Type'], 'image/png')
        self.assertTrue(body.startswith(b'\x89PNG\r\n\x1a\n'))

    def test_preflight_endpoint(self):
        status, body, _ = self.post('/api/inspect?profile=offset&width=210&height=297')
        self.assertEqual(status, 200)
        report = json.loads(body)
        self.assertEqual(report['preflight']['profile'], 'offset')
        self.assertEqual(report['preflight']['checks']['ink_coverage']['coverage'], 'not_checked')
        self.assertEqual(self.post('/api/inspect?profile=unknown')[0], 400)

    def test_profile_settings_endpoint(self):
        params=urlencode({'profile':'digital','settings':json.dumps({'image_ppi':150,'rgb_level':'error'}),'tolerance':'0.5'})
        status,body,_=self.post('/api/inspect?'+params)
        self.assertEqual(status,200)
        report=json.loads(body);self.assertEqual(report['preflight']['settings']['image_ppi'],150);self.assertEqual(report['tolerance_mm'],'0.5')
        for query in ('profile=offset&settings=null','settings=%7B%7D','profile=offset&settings=%7B%22image_ppi%22%3A0%7D','tolerance=-1'):
            self.assertEqual(self.post('/api/inspect?'+query)[0],400)

    def test_correction_zip_and_guards(self):
        options={'operation':'rotate','page':1,'degrees':90}
        source=hashlib.sha256(self.pdf).hexdigest();query={'options':json.dumps(options),'source':source}
        status,body,_=self.post('/api/edit-plan?'+urlencode(query));self.assertEqual(status,200,body)
        plan=json.loads(body);query['token']=plan['token']
        self.assertEqual(self.post('/api/edit?'+urlencode(query))[0],400)
        query['approve']='1';bad={**query,'token':'0'*64}
        self.assertEqual(self.post('/api/edit?'+urlencode(bad))[0],422)
        self.assertEqual(self.post('/api/edit-plan?'+urlencode({**query,'source':'0'*64}))[0],422)
        status,body,headers=self.post('/api/edit?'+urlencode(query));self.assertEqual(status,200,body[:400]);self.assertEqual(headers['Content-Type'],'application/zip')
        with zipfile.ZipFile(io.BytesIO(body)) as z:
            audit=json.loads(z.read('correction-report.json'));pdf=z.read('corrected.pdf')
            self.assertEqual(audit['output_sha256'],hashlib.sha256(pdf).hexdigest());self.assertEqual(audit['source_sha256'],source)
            self.assertEqual(audit['after']['pages'][0]['rotation'],90);self.assertFalse(audit['production_approved'])

    def test_icc_import_and_convert(self):
        from test_color_engine import AVAILABLE,RGB,CMYK
        if not AVAILABLE:self.skipTest('ICC test profiles unavailable')
        for path in (RGB,CMYK):
            status,body,_=self.request('POST','/api/icc/import',path.read_bytes(),{'Content-Type':'application/octet-stream'});self.assertEqual(status,200,body)
        status,body,_=self.request('GET','/api/icc');self.assertEqual(status,200)
        profiles=json.loads(body);self.assertEqual(len(profiles),2)
        src=next(p['sha256'] for p in profiles if p['color_space']=='RGB ');dst=next(p['sha256'] for p in profiles if p['color_space']=='CMYK')
        request={'source':src,'destination':dst,'values':[0,0,0]}
        status,body,_=self.request('POST','/api/color/convert',json.dumps(request).encode(),{'Content-Type':'application/json'});self.assertEqual(status,200,body);self.assertEqual(json.loads(body)['output_cmyk_percent'],[0,0,0,100])
        self.assertEqual(self.request('POST','/api/icc/import',b'bad',{'Content-Type':'application/octet-stream'})[0],422)

    def test_action_batch(self):
        from test_actions import fixture,profile
        p=profile(dict(action='hair',target=.25),dict(action='white'))
        def send(stage,inputs,approved=False):
            req=dict(profile=p,policy='preserve',approve=approved,
                     files=[dict(name='../Vorlage.pdf',size=len(data),token=token) for data,token in inputs])
            encoded=json.dumps(req).encode()
            body=len(encoded).to_bytes(4,'big')+encoded+b''.join(data for data,_ in inputs)
            return self.request('POST','/api/actions-'+stage,body,{'Content-Type':'application/x-printpilot-actions'})
        self.assertEqual(self.request('GET','/actions.mjs')[0],200)
        self.assertEqual(self.request('POST','/api/actions-validate',json.dumps(p).encode(),
                                      {'Content-Type':'application/json'})[0],200)
        data=fixture()
        status,body,_=send('plan',[(b'broken',None),(data,None),(self.pdf,None)])
        self.assertEqual(status,200,body[:300])
        results=json.loads(body)
        self.assertIn('error',results[0])
        self.assertEqual(results[1]['count'],3)
        self.assertEqual(results[2]['count'],0)
        good=results[1]['token']
        self.assertEqual(send('apply',[(data,good)])[0],400)
        status,body,_=send('apply',[(data,'changed'),(data,good),(self.pdf,results[2]['token'])],True)
        self.assertEqual(status,200,body[:300])
        with zipfile.ZipFile(io.BytesIO(body)) as z:
            self.assertFalse(any('..' in name for name in z.namelist()))
            batch=json.loads(z.read('Stapelbericht.json'))
            self.assertIn('error',batch['files'][0])
            self.assertEqual(len([s for s in z.namelist() if s.endswith('.pdf')]),1,batch)
            html=z.read('02-Vorlage-Protokoll.html').decode()
            self.assertIn('0,25 pt',html)
            self.assertIn('Befunde nach der Bearbeitung',html)
            audit=json.loads(z.read('02-Vorlage-Protokoll.json'))
            self.assertEqual(audit['output_sha256'],hashlib.sha256(z.read('02-Vorlage-Kopie.pdf')).hexdigest())
            self.assertEqual(len(audit['steps'][0]['changes']),3)
            self.assertIn('03-Vorlage-Protokoll.json',z.namelist())

    def test_press_approval(self):
        from test_press_color import sample
        with tempfile.TemporaryDirectory() as name:
            path=Path(name)/'mixed.pdf'
            sample(path)
            data=path.read_bytes()
        req=dict(mode='objects',source=hashlib.sha256(data).hexdigest(),
                 options=dict(page=1,press=dict(kind='all',mode='mono')))
        def post(stage):
            return self.post('/api/pdf-color-'+stage+'?'+urlencode({'request':json.dumps(req)}),data)
        self.assertEqual(self.request('GET','/press_color.mjs')[0],200)
        status,body,_=post('plan')
        self.assertEqual(status,200,body[:300])
        req.update(token=json.loads(body)['token'],approve=True)
        req['options']['press']['kind']='text'
        self.assertEqual(post('apply')[0],422)
        req['options']['press']['kind']='all'
        if shutil.which('pdftoppm'):
            status,body,_=post('preview')
            self.assertEqual(status,200,body[:300])
        status,body,_=post('apply')
        self.assertEqual(status,200,body[:300])
        with zipfile.ZipFile(io.BytesIO(body)) as z:
            report=json.loads(z.read('color-report.json'))
            self.assertEqual(len(report['plan']['actions']),4)
            self.assertEqual(report['output_sha256'],hashlib.sha256(z.read('corrected.pdf')).hexdigest())

    def test_object_api(self):
        from pypdf.generic import DecodedStreamObject
        writer=PdfWriter()
        page=writer.add_blank_page(100,100)
        content=DecodedStreamObject()
        content.set_data(b'0 w 10 10 m 20 20 l S')
        page[NameObject('/Contents')]=writer._add_object(content)
        buf=io.BytesIO()
        writer.write(buf)
        data=buf.getvalue()
        req=dict(source=hashlib.sha256(data).hexdigest(),mode='objects',options=dict(action='hair',scope='page',page=1))
        def post(stage):
            return self.post('/api/pdf-color-'+stage+'?'+urlencode({'request':json.dumps(req)}),data)
        self.assertEqual(self.request('GET','/object_ui.mjs')[0],200)
        status,body,_=post('plan')
        self.assertEqual(status,200,body[:300])
        req.update(token=json.loads(body)['token'],approve=True)
        req['options']['minimum']=1
        self.assertEqual(post('apply')[0],422)
        del req['options']['minimum']
        del req['approve']
        self.assertEqual(post('copy')[0],400)
        if shutil.which('pdftoppm'):
            status,body,_=post('preview')
            self.assertEqual(status,200,body[:300])
            self.assertTrue(body.startswith(b'\x89PNG'))
        req['approve']=True
        status,body,_=post('copy')
        self.assertEqual(status,200,body[:300])
        self.assertTrue(body.startswith(b'%PDF-'))
        status,body,_=post('apply')
        self.assertEqual(status,200,body[:300])
        with zipfile.ZipFile(io.BytesIO(body)) as z:
            self.assertEqual(json.loads(z.read('color-report.json'))['plan']['actions'][0]['width'],0.25)

    def test_pdf_color_plan_and_approved_download(self):
        from pypdf.generic import NameObject as N, DictionaryObject as Dict, DecodedStreamObject as Stream
        writer=PdfWriter();page=writer.add_blank_page(200,300);font=Dict({N('/Type'):N('/Font'),N('/Subtype'):N('/Type1'),N('/BaseFont'):N('/Helvetica')});page[N('/Resources')]=Dict({N('/Font'):Dict({N('/F1'):writer._add_object(font)})});content=Stream();content.set_data(b'0.5 0.5 0.5 1 k BT /F1 12 Tf (Hi) Tj ET');page[N('/Contents')]=writer._add_object(content);buffer=io.BytesIO();writer.write(buffer);data=buffer.getvalue()
        req={'mode':'rich_black_text','source':hashlib.sha256(data).hexdigest()}
        def post(path):return self.post(path+'?'+urlencode({'request':json.dumps(req)}),data)
        status,body,_=post('/api/pdf-color-plan');self.assertEqual(status,200,body);plan=json.loads(body);req['token']=plan['token'];self.assertEqual(post('/api/pdf-color-apply')[0],400)
        req['approve']=True;status,body,_=post('/api/pdf-color-apply');self.assertEqual(status,200,body[:400])
        with zipfile.ZipFile(io.BytesIO(body)) as z:
            report=json.loads(z.read('color-report.json'));self.assertEqual(report['source_sha256'],req['source']);self.assertEqual(report['output_sha256'],hashlib.sha256(z.read('corrected.pdf')).hexdigest());self.assertEqual(report['plan']['actions'][0]['after_cmyk_percent'],[0,0,0,100])

    def test_pdf_color_working_copy_requires_explicit_choice(self):
        from pypdf.generic import NameObject as N, DictionaryObject as Dict, DecodedStreamObject as Stream
        writer=PdfWriter();page=writer.add_blank_page(200,300);font=Dict({N('/Type'):N('/Font'),N('/Subtype'):N('/Type1'),N('/BaseFont'):N('/Helvetica')});page[N('/Resources')]=Dict({N('/Font'):Dict({N('/F1'):writer._add_object(font)})});content=Stream();content.set_data(b'0.5 0.5 0.5 1 k BT /F1 12 Tf (Hi) Tj ET');page[N('/Contents')]=writer._add_object(content);writer.add_metadata({'/GTS_PDFXVersion':'PDF/X-4'});buffer=io.BytesIO();writer.write(buffer);data=buffer.getvalue();req={'mode':'rich_black_text','source':hashlib.sha256(data).hexdigest()}
        def post(path):return self.post(path+'?'+urlencode({'request':json.dumps(req)}),data)
        self.assertEqual(post('/api/pdf-color-plan')[0],422)
        req['metadata_policy']='working_copy';status,body,_=post('/api/pdf-color-plan');self.assertEqual(status,200,body);draft=json.loads(body);self.assertEqual(draft['plan']['metadata_changes']['remove_info_keys'],['/GTS_PDFXVersion'])
        req['token']=draft['token'];req['approve']=True;status,body,_=post('/api/pdf-color-apply');self.assertEqual(status,200,body[:400])
        with zipfile.ZipFile(io.BytesIO(body)) as z:
            self.assertNotIn('/GTS_PDFXVersion',PdfReader(io.BytesIO(z.read('corrected.pdf'))).metadata)

    def test_edges_preview_and_batch(self):
        from test_edge_check import fixture,ART,TEXT
        from test_actions import profile
        with tempfile.TemporaryDirectory() as name:
            path=Path(name)/'edge.pdf'
            fixture(path,ART+TEXT,second=True)
            data=path.read_bytes()
        req=dict(source=hashlib.sha256(data).hexdigest(),mode='inspect_edges',margins=[3]*4,safety=3)
        def post(stage):
            return self.post('/api/bleed-'+stage+'?'+urlencode({'request':json.dumps(req)}),data)
        status,body,_=post('plan')
        self.assertEqual(status,200,body[:300])
        self.assertGreater(json.loads(body)['pages'][0]['warning_count'],0)
        req.pop('safety')
        req['mode']='stretch'
        req['per_page']={'2':[1,2,3,4]}
        status,body,_=post('plan')
        self.assertEqual(status,200,body[:300])
        req['token']=json.loads(body)['token']
        req['preview_page']=2
        if shutil.which('pdftoppm'):
            status,body,_=post('preview')
            self.assertEqual(status,200,body[:300])
            self.assertTrue(body.startswith(b'\x89PNG'))
        p=profile(dict(action='safety',target=3),dict(action='background',target=[3]*4,pages='first'),
                  dict(action='stretch',target=[2]*4,pages='last'))
        def batch(stage,token):
            msg=dict(profile=p,policy='preserve',approve=stage=='apply',files=[dict(name='Demo.pdf',size=len(data),token=token)])
            encoded=json.dumps(msg).encode()
            return self.request('POST','/api/actions-'+stage,len(encoded).to_bytes(4,'big')+encoded+data,
                                {'Content-Type':'application/x-printpilot-actions'})
        status,body,_=batch('plan',None)
        self.assertEqual(status,200,body[:300])
        result=json.loads(body)[0]
        self.assertNotIn('error',result)
        self.assertEqual(result['count'],2)
        status,body,_=batch('apply',result['token'])
        self.assertEqual(status,200,body[:300])
        with zipfile.ZipFile(io.BytesIO(body)) as z:
            self.assertIn('01-Demo-Kopie.pdf',z.namelist(),z.read('Stapelbericht.json')[:400])
            self.assertIn('Abstandsrisiken',z.read('01-Demo-Protokoll.html').decode())

    def test_bleed_plan_preview_and_approved_download(self):
        from pypdf.generic import NameObject as N, RectangleObject as Rect, DecodedStreamObject as Stream
        writer=PdfWriter();page=writer.add_blank_page(80,60);page[N('/TrimBox')]=Rect([0,0,80,60]);content=Stream();content.set_data(b'0 0 1 rg 0 0 80 60 re f 1 0 0 rg 0 0 20 20 re f');page[N('/Contents')]=writer._add_object(content);buffer=io.BytesIO();writer.write(buffer);data=buffer.getvalue();req={'mode':'mirror','source':hashlib.sha256(data).hexdigest(),'margins':[2,3,2,3]}
        def post(path):return self.post(path+'?'+urlencode({'request':json.dumps(req)}),data)
        status,body,_=post('/api/bleed-plan');self.assertEqual(status,200,body);draft=json.loads(body);self.assertEqual(len(draft['plan']['actions'][0]['bands']),8);req['token']=draft['token'];self.assertEqual(post('/api/bleed-apply')[0],400)
        if shutil.which('pdftoppm'):
            status,body,headers=post('/api/bleed-preview');self.assertEqual(status,200,body[:300]);self.assertEqual(headers['Content-Type'],'image/png');self.assertTrue(body.startswith(b'\x89PNG'))
        req['approve']=True;status,body,_=post('/api/bleed-apply');self.assertEqual(status,200,body[:300])
        with zipfile.ZipFile(io.BytesIO(body)) as z:
            audit=json.loads(z.read('bleed-report.json'));self.assertEqual(audit['output_sha256'],hashlib.sha256(z.read('corrected.pdf')).hexdigest());self.assertEqual(audit['source_sha256'],req['source']);self.assertFalse(audit['artwork_coverage_verified']);self.assertFalse(audit['production_approved'])

    def test_invalid_page(self):
        self.assertEqual(self.post('/api/preview?page=3')[0], 422)

    def test_malformed_pdf(self):
        self.assertEqual(self.post('/api/inspect', b'not a PDF')[0], 422)

    def test_invalid_dimensions(self):
        self.assertEqual(self.post('/api/inspect?width=NaN&height=297')[0], 400)

    def test_foreign_origin_and_host(self):
        for h in ({'Origin':'https://example.com'}, {'Host':'example.com'}):
            self.assertEqual(self.request('GET', '/', headers=h)[0], 403)

    def test_no_path_traversal(self):
        self.assertEqual(self.request('GET', '/../../service.py')[0], 404)


if __name__ == '__main__':
    unittest.main()
