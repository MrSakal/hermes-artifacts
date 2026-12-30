"""The IFC reader's WebAssembly (ifc_reader.py): downloaded only when asked to, only npm's very file kept, and no binary in the
plugin itself. npm is a server of the test's own; nothing here uses the network."""

import _tmp  # noqa: F401  (this run's temporary files go in one folder, removed at exit)
import base64
import hashlib
import io
import os
import socket
import sys
import tarfile
import tempfile
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "plugin"))
os.environ.setdefault("HERMES_ARTIFACTS_DIR", tempfile.mkdtemp(prefix="hermes-artifacts-test-"))

from hermes_artifacts import api, ifc_reader, store  # noqa: E402

WASM = b"\0asm\1\0\0\0" + bytes(range(256)) * 40


def package(data=WASM):
    """An npm package holding the file, and one beside it that must never be written out."""
    out = io.BytesIO()
    with tarfile.open(fileobj=out, mode="w:gz") as files:
        for name, content in (("../outside.txt", b"x"), (ifc_reader.MEMBER, data)):
            entry = tarfile.TarInfo(name)
            entry.size = len(content)
            files.addfile(entry, io.BytesIO(content))
    return out.getvalue()


class Npm:
    """A registry on a free port. ``answer(handler)`` writes the response; ``asked``: each request's headers."""

    def __init__(self, answer):
        self.asked = asked = []

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *_):
                pass

            def do_GET(self):
                asked.append(dict(self.headers))
                try:
                    answer(self)
                except OSError:  # the plugin hung up
                    pass

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.url = f"http://127.0.0.1:{self.server.server_address[1]}/web-ifc-0.0.81.tgz"
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def close(self):
        self.server.shutdown()
        self.server.server_close()


def sends(data, says=None, status=200, **headers):
    """An answer with ``data``; ``says``: the length it claims (0: none)."""
    def answer(handler):
        handler.send_response(status)
        for name, value in headers.items():
            handler.send_header(name, value)
        if says != 0:
            handler.send_header("Content-Length", str(says or len(data)))
        handler.end_headers()
        handler.wfile.write(data)
    return answer


class ReaderTests(unittest.TestCase):
    def setUp(self):
        self.package = package()
        sha256 = lambda data: hashlib.sha256(data).hexdigest()  # noqa: E731
        patched = mock.patch.multiple(ifc_reader, PACKAGE_BYTES=len(self.package), PACKAGE_SHA256=sha256(self.package), WASM_SHA256=sha256(WASM))
        patched.start()
        self.addCleanup(patched.stop)
        self.path = ifc_reader._path()
        self.addCleanup(self.path.unlink, missing_ok=True)
        self.path.unlink(missing_ok=True)
        self.aid = store.publish(type="model", title="M", files={"model.json": {"parts": []}})["id"]

    def npm(self, answer):
        npm = Npm(answer)
        self.addCleanup(npm.close)
        patched = mock.patch.object(ifc_reader, "URL", npm.url)
        patched.start()
        self.addCleanup(patched.stop)
        return npm

    def ask(self, aid=None, **args):
        return api.handle("POST", f"/artifacts/{aid or self.aid}/op", {}, {"op": "ifc.reader", "args": args})

    def refused(self, code):
        self.assertEqual(self.ask(fetch=True), {"wasm": None, "failed": code})
        self.assertEqual([p.name for p in self.path.parent.glob("*")], [])  # nothing kept, no temporary file

    def test_nothing_is_downloaded_until_the_person_agreed(self):
        npm = self.npm(sends(self.package))
        for args in ({}, {"fetch": False}, {"fetch": "true"}, {"fetch": 1}, {"url": "http://example.com"}):
            self.assertEqual(self.ask(**args), {"wasm": None})
        self.assertEqual(npm.asked, [])

    def test_the_right_file_is_kept_and_asked_for_once(self):
        npm = self.npm(sends(self.package))
        there = {"wasm": base64.b64encode(WASM).decode()}
        self.assertEqual(self.ask(fetch=True), there)
        self.assertEqual((self.ask(), self.ask(fetch=True), len(npm.asked)), (there, there, 1))
        self.assertEqual([p.name for p in self.path.parent.iterdir()], ["web-ifc-0.0.81.wasm"])
        self.assertFalse((store.root() / "outside.txt").exists())
        self.assertEqual({k: v for k, v in npm.asked[0].items() if k != "Host"},
                         {"Accept-Encoding": "identity", "User-Agent": "hermes-artifacts", "Connection": "close"})
        self.assertNotIn(store.TOOLS, [a["id"] for a in store.list_all()])

    def test_a_changed_or_cut_file_is_removed_and_fetched_again(self):
        npm = self.npm(sends(self.package))
        for wrong in (WASM[:-1], b"", b"\0asm other"):
            self.ask(fetch=True)
            self.path.write_bytes(wrong)
            self.assertEqual(self.ask(), {"wasm": None})
            self.assertFalse(self.path.exists())
        self.assertTrue(self.ask(fetch=True)["wasm"])
        self.assertEqual(len(npm.asked), 4)

    def test_another_file_is_not_kept(self):
        self.npm(sends(self.package[:-1] + b"!"))
        self.refused("wrong")

    def test_another_file_in_the_right_package_is_not_kept(self):
        self.npm(sends(self.package))
        with mock.patch.object(ifc_reader, "WASM_SHA256", "0" * 64):
            self.refused("wrong")

    def test_a_longer_answer_is_not_read_to_its_end(self):
        sent = []

        def endless(handler):
            sends(b"", says=0)(handler)
            for _ in range(2000):
                handler.wfile.write(b"x" * 65536)
                sent.append(1)
        self.npm(endless)
        self.refused("wrong")
        self.assertLess(len(sent), 1000)

    def test_a_cut_answer(self):
        self.npm(sends(self.package[:100], says=len(self.package)))
        self.refused("wrong")

    def test_offline(self):
        with socket.socket() as free:
            free.bind(("127.0.0.1", 0))
            port = free.getsockname()[1]
        with mock.patch.object(ifc_reader, "URL", f"http://127.0.0.1:{port}/x.tgz"):
            self.refused("offline")

    def test_too_slow(self):
        def slow(handler):
            sends(b"", says=len(self.package))(handler)
            for byte in self.package:
                handler.wfile.write(bytes([byte]))
                time.sleep(0.02)
        self.npm(slow)
        with mock.patch.object(ifc_reader, "TOTAL_S", 0.3):
            self.refused("offline")
        with mock.patch.object(ifc_reader, "SILENT_S", 0.2):
            self.npm(lambda handler: time.sleep(1))
            self.refused("offline")

    def test_an_answer_of_no_and_a_redirect(self):
        elsewhere = Npm(sends(self.package))
        self.addCleanup(elsewhere.close)
        for answer in (sends(b"no", status=404), sends(b"", status=302, Location=elsewhere.url), sends(b"", status=308, Location=elsewhere.url)):
            self.npm(answer)
            self.refused("refused")
        self.assertEqual(elsewhere.asked, [])

    def test_a_disk_that_takes_nothing(self):
        self.npm(sends(self.package))
        with mock.patch.object(store, "write_atomic", side_effect=OSError("full")):
            self.refused("disk")

    def test_two_at_once_download_once(self):
        def slow(handler):
            time.sleep(0.3)
            sends(self.package)(handler)
        npm = self.npm(slow)
        got = []
        both = [threading.Thread(target=lambda: got.append(self.ask(fetch=True))) for _ in range(4)]
        for thread in both:
            thread.start()
        for thread in both:
            thread.join()
        self.assertEqual((len(npm.asked), [bool(a["wasm"]) for a in got]), (1, [True] * 4))

    def test_only_a_model_asks(self):
        page = store.publish(html="<p>x</p>", title="P")["id"]
        npm = self.npm(sends(self.package))
        with self.assertRaises(api.ApiError):
            self.ask(aid=page, fetch=True)
        self.assertEqual(npm.asked, [])

    def test_the_sweep_takes_a_dead_writers_file_only(self):
        self.npm(sends(self.package))
        self.ask(fetch=True)
        dead = self.path.with_name(self.path.name + ".77-1.tmp")
        dead.write_bytes(b"x")
        for p in (dead, self.path):
            os.utime(p, (time.time() - 86400 * 30,) * 2)
        store.sweep(budget_s=60)
        self.assertEqual((dead.exists(), self.path.exists()), (False, True))


class PluginTests(unittest.TestCase):
    def test_the_address_is_npms_own(self):
        self.assertEqual(ifc_reader.URL, "https://registry.npmjs.org/web-ifc/-/web-ifc-0.0.81.tgz")

    def test_no_binary_in_the_plugin(self):
        """The plugin catalog's rule 17: no native program or WebAssembly, told by a file's first bytes, nor one as base64."""
        headers = (b"\0asm", b"\x7fELF", b"MZ", b"\xfe\xed\xfa\xce", b"\xfe\xed\xfa\xcf", b"\xce\xfa\xed\xfe", b"\xcf\xfa\xed\xfe", b"\xca\xfe\xba\xbe")
        for path in (ROOT / "plugin").rglob("*"):
            if path.is_file() and "__pycache__" not in path.parts:
                data = path.read_bytes()
                self.assertFalse(data.startswith(headers), path)
                self.assertNotRegex(data, rb"AGFzbQEAAAA", path)


if __name__ == "__main__":
    unittest.main()
