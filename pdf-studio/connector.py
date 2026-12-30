"""Loopback-only bridge for the protected PrintPilot 2.1 test site."""
import re
import secrets
import threading
import webbrowser
from pathlib import Path
from http.server import ThreadingHTTPServer
from service import Handler

ORIGIN = 'https://printpilot-mini-v21-test.alex-weimann.workers.dev'


class Connector(Handler):
    def trusted(self):
        return (self.headers.get_all('Host') == [f'127.0.0.1:{self.server.server_port}']
                and self.headers.get_all('Origin') == [ORIGIN])

    def allowed(self):
        token = self.headers.get('X-PrintPilot-Session', '').encode()
        key = self.headers.get('X-PrintPilot-Workspace', '')
        if not (self.trusted() and secrets.compare_digest(token, self.server.token.encode())
                and re.fullmatch('[a-f0-9]{64}', key)):
            return False
        with self.server.lock:
            if self.server.workspace is None and self.path == '/api/connection' and self.command == 'GET':
                self.server.icc_root = self.server.base / key
                self.server.workspace = key
            return self.server.workspace == key

    def log_message(self, *args):
        pass

    def end_headers(self):
        if hasattr(self, 'headers') and self.trusted():
            self.send_header('Access-Control-Allow-Origin', ORIGIN)
            self.send_header('Access-Control-Expose-Headers', 'X-PrintPilot-Failed, X-PrintPilot-Page-Counts')
            self.send_header('Vary', 'Origin')
        super().end_headers()

    def do_OPTIONS(self):
        if (not self.trusted() or not self.path.startswith('/api/')
                or self.headers.get('Access-Control-Request-Method') not in ('GET', 'POST')):
            return self.error(403, 'Zugriff verweigert')
        self.send_response(204)
        self.send_header('Access-Control-Allow-Methods', 'GET, POST')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, X-PrintPilot-Session, X-PrintPilot-Workspace')
        self.send_header('Access-Control-Allow-Private-Network', 'true')
        self.end_headers()

    def do_GET(self):
        if not self.allowed():
            return self.error(403, 'Verbindung prüfen')
        if self.path == '/api/connection':
            return self.respond(200, b'{"connected":true,"geometry":true,"trim":true}', 'application/json')
        if self.path == '/api/icc':
            return super().do_GET()
        self.error(404, 'Unbekannter Dienst')


def make_connector(port=8766):
    server = ThreadingHTTPServer(('127.0.0.1', port), Connector)
    server.token = secrets.token_hex(8)
    server.base = Path.home() / '.printpilot' / 'studio-21' / 'icc'
    server.lock = threading.Lock()
    server.workspace = None
    return server


def main():
    with make_connector() as server:
        print('PrintPilot 2.1 · PDF Studio 7.7', ORIGIN + '/pdf-studio/', flush=True)
        print('Verbindungscode für diesen Rechner:', server.token, flush=True)
        print('Fenster geöffnet lassen. Zum Beenden Strg+C drücken.', flush=True)
        webbrowser.open(ORIGIN + '/pdf-studio/')
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == '__main__':
    main()
