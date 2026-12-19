"""Build and serve the static site using only the Python standard library."""

import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import shutil

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"


def build():
    # Copy only public files; tools, virtual environments and tests stay private.
    DIST.mkdir(exist_ok=True)
    shutil.copy2(ROOT / "index.html", DIST / "index.html")
    shutil.copy2(ROOT / "FONT-LICENSES.txt", DIST / "FONT-LICENSES.txt")
    shutil.copytree(ROOT / "assets", DIST / "assets", dirs_exist_ok=True)
    print(f"Built static site: {DIST}")


class SiteHandler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".html": "text/html; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".js": "text/javascript; charset=utf-8",
        ".svg": "image/svg+xml",
        ".woff": "font/woff",
    }

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()

    def list_directory(self, path):
        self.send_error(404)
        return None

    def do_GET(self):
        # Do not expose tools, tests or local files through the development server.
        from urllib.parse import unquote, urlsplit

        path = unquote(urlsplit(self.path).path)
        candidate = (DIST / path.lstrip("/")).resolve()
        if not candidate.is_relative_to(DIST.resolve()):
            self.send_error(404)
            return
        super().do_GET()


def serve(port=8000):
    if not (DIST / "index.html").exists():
        build()
    handler = partial(SiteHandler, directory=str(DIST))
    with ThreadingHTTPServer(("127.0.0.1", port), handler) as server:
        print(f"NovaSkill: http://127.0.0.1:{port} (Ctrl+C to stop)", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("build", "dev", "preview"))
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()
    if args.command in ("build", "dev"):
        build()
    if args.command in ("dev", "preview"):
        serve(args.port)
