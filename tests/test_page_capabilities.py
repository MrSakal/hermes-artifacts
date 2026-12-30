"""What a free-form page may do beyond storage (types/page/GUIDE.md): its user's files (hermes.files, kept beside the
versions and counted in Storage), and one model question (hermes.sample: the grant route and sample.py's RPC
handler, which refuses an artifact the user did not allow and a page over its rate)."""

import base64
import os
import sys
import tempfile
import _tmp  # noqa: F401  (this run's temporary files go in one folder, removed at exit)
import time
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PLUGIN = ROOT / "plugin"
sys.path.insert(0, str(PLUGIN))
os.environ.setdefault("HERMES_ARTIFACTS_DIR", tempfile.mkdtemp(prefix="hermes-artifacts-test-"))

from hermes_artifacts import api, sample, store  # noqa: E402


def op(aid, which, **args):
    return api.handle("POST", f"artifacts/{aid}/op", {}, {"op": which, "args": args})


class PageFilesTests(unittest.TestCase):
    def setUp(self):
        d = Path(tempfile.mkdtemp(prefix="ha-page-"))
        (d / "index.html").write_text("<!doctype html><title>t</title><p>x</p>", "utf-8")
        self.aid = store.publish(path=str(d), title="Files", type="page")["id"]

    def test_a_file_is_kept_listed_read_counted_and_removed(self):
        before = api.handle("GET", f"artifacts/{self.aid}", {}, None)["size"]
        data = base64.b64encode(b"a,b\n1,2\n").decode()
        self.assertEqual(op(self.aid, "files.add", name="számla 1.csv", data=data), {"name": "számla 1.csv", "size": 8, "type": "text/csv"})
        self.assertEqual(op(self.aid, "files.list")["files"], [{"name": "számla 1.csv", "size": 8, "type": "text/csv"}])
        self.assertEqual(op(self.aid, "files.read", name="számla 1.csv")["base64"], data)
        self.assertEqual(api.handle("GET", f"artifacts/{self.aid}", {}, None)["size"], before + 8)
        store.publish(aid=self.aid, base=True, files={"index.html": "<!doctype html><title>t</title><p>y</p>"}, by="user")
        self.assertEqual(len(op(self.aid, "files.list")["files"]), 1)  # a new version sees it
        self.assertEqual(op(self.aid, "files.remove", name="számla 1.csv"), {"ok": True, "removed": True})
        self.assertEqual(op(self.aid, "files.list")["files"], [])

    def test_a_program_a_path_or_an_oversize_file_is_refused(self):
        data = base64.b64encode(b"x").decode()
        for name in ("run.exe", "page.html", "x.svg", "../up.png", "a/b.png", ".png", "noext"):
            with self.assertRaises(api.ApiError, msg=name) as e:
                op(self.aid, "files.add", name=name, data=data)
            self.assertEqual(e.exception.status, 400, name)
        big = base64.b64encode(b"0" * (store.UPLOAD_MAX_BYTES + 1)).decode()
        with self.assertRaises(api.ApiError):
            op(self.aid, "files.add", name="big.png", data=big)
        with self.assertRaises(api.ApiError):
            op(self.aid, "files.add", name="ok.png", data="not base64!")
        self.assertEqual(op(self.aid, "files.list")["files"], [])

    def test_the_files_go_with_the_artifact(self):
        op(self.aid, "files.add", name="a.png", data=base64.b64encode(b"png").decode())
        folder = store._dir(self.aid)
        self.assertTrue((folder / "uploads" / "a.png").is_file())
        store.delete(self.aid)
        self.assertFalse(folder.exists())


class FakeCtx:
    def __init__(self):
        self.rpc, self.events = {}, []

    def register_rpc(self, name, fn):
        self.rpc[name] = fn

    def register_auxiliary_task(self, *a, **k):
        pass

    def emit_to_session(self, session, event, payload):
        self.events.append((session, event, payload))

    class llm:
        @staticmethod
        def complete(messages, **kw):
            return type("R", (), {"text": "answer to " + messages[-1]["content"]})


class PageSampleTests(unittest.TestCase):
    def setUp(self):
        d = Path(tempfile.mkdtemp(prefix="ha-page-"))
        (d / "index.html").write_text("<!doctype html><title>t</title>", "utf-8")
        self.aid = store.publish(path=str(d), title="Ask", type="page")["id"]
        self.ctx = FakeCtx()
        self.assertTrue(sample.register(self.ctx))
        self.call = self.ctx.rpc["page.sample"]

    def test_an_artifact_not_allowed_gets_not_granted_and_no_call(self):
        self.assertEqual(api.handle("GET", f"artifacts/{self.aid}/grants", {}, None), {"sample": False})
        self.assertEqual(self.call({"artifact": self.aid, "prompt": "hi"}, session_id="s1"), {"error": "not_granted"})
        self.assertEqual(self.ctx.events, [])

    def test_an_allowed_artifact_gets_its_answer_until_the_grant_is_taken_back(self):
        api.handle("POST", f"artifacts/{self.aid}/grants", {}, {"sample": True})
        job = self.call({"artifact": self.aid, "prompt": "hi"}, session_id="s1")["job"]
        for _ in range(100):
            if self.ctx.events:
                break
            time.sleep(0.02)
        self.assertEqual(self.ctx.events, [("s1", "page.sampled", {"job": job, "text": "answer to hi"})])
        api.handle("POST", f"artifacts/{self.aid}/grants", {}, {"sample": False})
        self.assertEqual(self.call({"artifact": self.aid, "prompt": "hi"}, session_id="s1"), {"error": "not_granted"})

    def test_bad_requests_and_the_rate(self):
        api.handle("POST", f"artifacts/{self.aid}/grants", {}, {"sample": True})
        for bad in ({"artifact": self.aid, "prompt": ""}, {"artifact": self.aid, "prompt": "x" * (sample.PROMPT_MAX + 1)},
                    {"artifact": self.aid, "prompt": "x", "max_tokens": 10 ** 6}, {"artifact": "BAD", "prompt": "x"}):
            with self.assertRaises(ValueError):
                self.call(bad, session_id="s1")
        aid = "rate-" + self.aid
        self.assertEqual([sample.take(aid, 100.0 + i) and sample.release(aid) is None for i in range(sample.PER_MINUTE)],
                         [True] * sample.PER_MINUTE)
        self.assertFalse(sample.take(aid, 130.0))  # the 11th within the minute
        self.assertTrue(sample.take(aid, 161.0))  # the first one's minute is over

    def test_a_hermes_without_plugin_rpc_registers_nothing(self):
        self.assertFalse(sample.register(object()))


if __name__ == "__main__":
    unittest.main()
