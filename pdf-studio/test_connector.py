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
