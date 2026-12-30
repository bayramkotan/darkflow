"""``darkflow serve``: a local web interface that runs the engine in the browser."""

from __future__ import annotations

import json
import sys
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from importlib import resources

from . import __version__

# Only these paths are ever served; nothing else on disk is reachable.
FILES = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/index.html": ("index.html", "text/html; charset=utf-8"),
    "/engine.js": ("engine.js", "text/javascript; charset=utf-8"),
    "/favicon.svg": ("favicon.svg", "image/svg+xml"),
}

HEADERS = {
    "Cache-Control": "no-cache",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": (
        "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
        "img-src 'self' data:; connect-src 'self'"
    ),
}


def _read(name: str) -> bytes:
    return resources.files("darkflow").joinpath("web", name).read_bytes()


class Handler(BaseHTTPRequestHandler):
    server_version = "darkflow"

    def log_message(self, *args):  # keep the terminal quiet
        pass

    def _send(self, status: int, ctype: str, body: bytes, head: bool = False) -> None:
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        for k, v in HEADERS.items():
            self.send_header(k, v)
        self.end_headers()
        if not head:
            self.wfile.write(body)

    def _handle(self, head: bool) -> None:
        path = self.path.split("?", 1)[0].split("#", 1)[0]
        if path == "/api/version":
            self._send(200, "application/json", json.dumps({"version": __version__}).encode(), head)
        elif path in FILES:
            name, ctype = FILES[path]
            self._send(200, ctype, _read(name), head)
        else:
            self._send(404, "text/plain; charset=utf-8", b"not found", head)

    def do_GET(self):  # noqa: N802
        self._handle(False)

    def do_HEAD(self):  # noqa: N802
        self._handle(True)

    def _no(self):
        self.send_response(405)
        self.send_header("Allow", "GET, HEAD")
        self.send_header("Content-Length", "0")
        self.end_headers()

    do_POST = do_PUT = do_DELETE = do_PATCH = _no  # noqa: N815


def make_server(host: str = "127.0.0.1", port: int = 8321) -> ThreadingHTTPServer:
    return ThreadingHTTPServer((host, port), Handler)


def run_serve(host: str = "127.0.0.1", port: int = 8321, open_browser: bool = False) -> int:
    try:
        server = make_server(host, port)
    except OSError as exc:
        print(f"darkflow: cannot start the server: {exc}", file=sys.stderr)
        return 1
    shown = "localhost" if host == "0.0.0.0" else host
    url = f"http://{shown}:{server.server_address[1]}/"
    print(f"DarkFlow {__version__} web interface: {url}")
    print("Press Ctrl+C to stop.")
    if open_browser:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print()
    finally:
        server.server_close()
    return 0
