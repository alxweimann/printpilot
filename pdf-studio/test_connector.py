import io
import threading
import unittest
from http.client import HTTPConnection
from pypdf import PdfWriter
from connector import make_connector, ORIGIN


class TestConnector(unittest.TestCase):
    def setUp(self):
        self.server = make_connector(0)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)
        self.headers = {'Origin': ORIGIN, 'X-PrintPilot-Session': self.server.token,
                        'X-PrintPilot-Workspace': 'a'*64, 'Content-Type': 'application/pdf'}

    def call(self, method='GET', path='/api/connection', body=None, **headers):
        conn = HTTPConnection(*self.server.server_address, timeout=15)
        try:
            conn.request(method, path, body, {**self.headers, **headers})
            r = conn.getresponse()
            return r.status, r.headers.get('Access-Control-Allow-Origin'), r.read()
        finally:
            conn.close()

    def test_isolation(self):
        pre = {'Access-Control-Request-Method': 'POST'}
        self.assertEqual(self.call('OPTIONS', **pre)[:2], (204, ORIGIN))
        self.assertEqual(self.call('OPTIONS', Origin='https://invalid.test', **pre)[:2], (403, None))
        for key in ('Origin', 'Host', 'X-PrintPilot-Session', 'X-PrintPilot-Workspace'):
            self.assertEqual(self.call(**{key:'invalid'})[0], 403)
        self.assertEqual(self.call('POST','/api/inspect',b'wrong')[0],403)
        self.assertEqual(self.call()[0],200)
        self.assertEqual(self.call(**{'X-PrintPilot-Workspace':'b'*64})[0],403)
        self.assertEqual(self.call(path='/')[0],404)
        self.assertEqual(self.call('POST','/api/inspect',b'wrong',Origin='null')[0],403)

    def test_local_preflight(self):
        self.assertEqual(self.call()[0],200)
        writer = PdfWriter()
        writer.add_blank_page(100, 100)
        pdf = io.BytesIO()
        writer.write(pdf)
        status, origin, data = self.call('POST','/api/inspect?profile=digital',pdf.getvalue())
        self.assertEqual((status,origin),(200,ORIGIN),data[:200])

    def test_trim_copy_and_reinspect(self):
        import json
        from urllib.parse import urlencode
        self.assertTrue(json.loads(self.call()[2])['trim'])
        pdf=io.BytesIO()
        writer=PdfWriter()
        writer.add_blank_page(350,400)
        writer.add_blank_page(400,500)
        writer.write(pdf)
        source=pdf.getvalue()
        def inspect(data):
            return json.loads(self.call('POST','/api/inspect?profile=offset',data)[2])
        params={'options':json.dumps({'operation':'define_trim','page':0,'size_mm':['85','55']}),
                'source':inspect(source)['source_sha256'],'profile':'offset'}
        status,_,data=self.call('POST','/api/edit-plan?'+urlencode(params),source)
        self.assertEqual(status,200,data[:200])
        params.update(token=json.loads(data)['token'],copy='1',approve='1')
        status,_,copy=self.call('POST','/api/edit?'+urlencode(params),source)
        self.assertEqual(status,200,copy[:200])
        self.assertTrue(copy.startswith(b'%PDF'))
        report=inspect(copy)
        self.assertFalse(any(f['code']=='TRIMBOX_MISSING' for f in report['preflight']['findings']))
        for page in report['pages']:
            self.assertEqual([round(float(v)) for v in page['boxes']['TrimBox']['size_mm']],[85,55])
