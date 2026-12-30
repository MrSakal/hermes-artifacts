"""Live queries of a profile whose HTTP API never saw register() (issue 18): the coded answer it gives, and the RPC
methods (live_rpc.py) that run the query where register() did run, for that profile only and never past its approvals."""

import contextvars
import json
import os
import shutil
import subprocess
import sys
import tempfile
import _tmp  # noqa: F401  (this run's temporary files go in one folder, removed at exit)
import threading
import time
import types
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
PLUGIN = ROOT / "plugin"
sys.path.insert(0, str(PLUGIN))
os.environ.setdefault("HERMES_ARTIFACTS_DIR", tempfile.mkdtemp(prefix="hermes-artifacts-test-"))

from hermes_artifacts import api, live, live_rpc, store  # noqa: E402

SPEC = {"title": "Live", "datasets": {"d": {"source": {"kind": "call", "tool": "mcp__db__rows", "args": {"n": 1}}}}}
FILES = {"dashboard.json": SPEC, "index.html": "<p>x</p>"}

# What a plugin host does for a secondary profile: the API is imported, register() is not called.
NO_REGISTER = """
import json, sys
sys.path.insert(0, sys.argv[1])
sys.argv[0] = sys.argv[2]
from hermes_artifacts import api, live, store
aid = store.publish(title="Live", type="dashboard", files=json.loads(sys.argv[3]))["id"]
post = lambda path, body: api.handle("POST", f"artifacts/{aid}/{path}", {}, body)
post("approval", {"id": "d", "call": post("approval", {"id": "d"})["call"], "allowed": True})
answers = [post("op", {"op": "dataset.run", "args": {"id": "d"}}),
           post("op", {"op": "dataset.call", "args": {"id": "d", "tool": "mcp__db__rows", "args": {"n": 1}}}),
           post("op", {"op": "dataset.test", "args": {"id": "d", "args": {"n": 1}}})]
print(json.dumps({"answers": answers, "tag": live.home_tag()}))
"""


class AllowCommandProfileTests(unittest.TestCase):
    def test_the_command_writes_to_the_profile_that_lacks_the_server(self):
        for name, start in (("work", "hermes -p work config set "), ("default", "hermes config set "),
                            ("custom", "hermes config set "), ("a; b", "hermes config set ")):
            profiles = types.ModuleType("hermes_cli.profiles")
            profiles.get_active_profile_name = lambda: name
            with mock.patch.dict(sys.modules, {"hermes_cli": types.ModuleType("hermes_cli"), "hermes_cli.profiles": profiles}), \
                    mock.patch.object(live, "_granted", lambda: []), mock.patch.object(live, "_managed", lambda: False):
                self.assertTrue(live.allow_command(["db"]).startswith(start + live.ALLOWLIST_KEY), name)


class NoRegisterTests(unittest.TestCase):
    def answers(self, argv0):
        env = {**os.environ, "HERMES_ARTIFACTS_DIR": tempfile.mkdtemp(prefix="ha-noreg-")}
        r = subprocess.run([sys.executable, "-c", NO_REGISTER, str(PLUGIN), argv0, json.dumps(FILES)],
                           capture_output=True, text=True, encoding="utf-8", timeout=60, env=env)
        self.assertEqual(r.returncode, 0, r.stderr)
        return json.loads(r.stdout.strip().splitlines()[-1])

    def test_each_query_op_answers_with_the_code_the_desktop_keys_on(self):
        out = self.answers("hermes")
        for a in out["answers"]:
            self.assertEqual((a["status"], a["no_ctx"]), ("error", out["tag"]))
            self.assertIn("ctx.call_mcp", a["message"])

    def test_in_a_plugin_host_it_names_the_setting_and_its_cost(self):
        message = self.answers("x/plugin_host_child.py")["answers"][0]["message"]
        self.assertIn("plugins.isolation to host", message)
        self.assertIn("every third-party plugin", message)


PROFILE = contextvars.ContextVar("profile")


class Mcp:
    """ctx.call_mcp reading the calling context's profile and allowlist, as Hermes' own does."""

    def __init__(self, allow):
        self.allow, self.calls, self.hold = allow, [], None

    def call_mcp(self, server, tool, arguments=None, timeout=30):
        who = PROFILE.get().name
        if server not in self.allow[who]:
            raise PermissionError(server)
        self.calls.append(who)
        if self.hold:
            self.hold.wait(10)
        return {"ok": True, "result": json.dumps([{"profile": who}])}


class LiveRpcTests(unittest.TestCase):
    def setUp(self):
        base = Path(tempfile.mkdtemp(prefix="ha-rpc-"))
        self.homes = {n: base / n for n in ("default", "work")}
        for home in self.homes.values():
            home.mkdir()
        self.mcp = Mcp({"default": ["db"], "work": ["db"]})
        for patch in (mock.patch.object(store, "hermes_home", PROFILE.get), mock.patch.object(live, "_CTX", self.mcp),
                      mock.patch.object(live, "_known_servers", lambda: ["db"]), mock.patch.dict(os.environ)):
            patch.start()
            self.addCleanup(patch.stop)
        os.environ.pop("HERMES_ARTIFACTS_DIR", None)
        live._cache.clear()
        # The same artifact in both profiles (a cloned profile has the same ids).
        self.aid = self.within("work", lambda: store.publish(title="Live", type="dashboard", files=FILES)["id"])
        folder = "plugin-data/hermes-artifacts"
        shutil.copytree(self.homes["work"] / folder, self.homes["default"] / folder)

    def within(self, profile, fn):
        def run():
            PROFILE.set(self.homes[profile])
            return fn()
        return contextvars.copy_context().run(run)

    def approve(self, profile):
        def go():
            p = live.pending(self.aid, "d")
            live.decide(self.aid, "d", p["call"], True)
        self.within(profile, go)

    def start(self, profile, op="dataset.run", args=None, home=None):
        return self.within(profile, lambda: live_rpc.start({
            "artifact": self.aid, "op": op, "args": args or {"id": "d"}, "home": home or live.home_tag()}))["job"]

    def answer(self, job):
        until = time.monotonic() + 10
        while time.monotonic() < until:
            r = live_rpc.result({"job": job})
            if not r.get("pending"):
                return r
            time.sleep(0.01)
        self.fail("no answer")

    def test_a_query_runs_in_the_profile_that_asked(self):
        for profile in ("work", "default"):
            self.approve(profile)
            value = self.answer(self.start(profile))["value"]
            self.assertEqual((value["status"], value["rows"]), ("ok", [{"profile": profile}]))
        self.assertEqual(self.mcp.calls, ["work", "default"])

    def test_the_other_profiles_allowlist_and_approvals_do_not_count(self):
        self.approve("default")
        self.assertEqual(self.answer(self.start("work"))["value"]["status"], "approval")
        self.approve("work")
        self.mcp.allow["work"] = []
        self.assertEqual(self.answer(self.start("work"))["value"]["status"], "denied")
        self.assertEqual(self.mcp.calls, [])

    def test_a_call_that_reaches_another_profile_is_refused(self):
        self.approve("default")
        work = self.within("work", live.home_tag)
        self.assertNotEqual(work, self.within("default", live.home_tag))
        with self.assertRaisesRegex(ValueError, "another profile"):
            self.start("default", home=work)
        self.assertEqual(self.mcp.calls, [])

    def test_only_the_three_query_ops_pass(self):
        with mock.patch.object(api, "handle") as handle:
            for op in ("dataset.approve", "dataset.decline", "dataset.edit", "save", "storage.set", "", None, ["dataset.run"]):
                with self.assertRaises(ValueError, msg=op):
                    self.within("work", lambda: live_rpc.start({"artifact": self.aid, "op": op, "args": {}, "home": live.home_tag()}))
            handle.assert_not_called()

    def test_an_id_that_is_not_an_artifact_is_refused(self):
        for aid in (self.aid + "/approval", "../x", "nothing-here", None):
            with self.assertRaises(ValueError, msg=aid):
                self.within("work", lambda: live_rpc.start({"artifact": aid, "op": "dataset.run", "args": {}, "home": live.home_tag()}))

    def test_a_slow_query_does_not_hold_the_call_and_answers_once(self):
        self.approve("work")
        self.mcp.hold = threading.Event()
        job = self.start("work")
        self.assertEqual(live_rpc.result({"job": job}), {"pending": True})
        self.mcp.hold.set()
        self.assertEqual(self.answer(job)["value"]["status"], "ok")
        with self.assertRaisesRegex(ValueError, "unknown job"):
            live_rpc.result({"job": job})

    def test_an_answer_nobody_fetched_goes(self):
        self.approve("work")
        old = self.start("work")
        until = time.monotonic() + 10
        while live_rpc._jobs[old] is None and time.monotonic() < until:
            time.sleep(0.01)
        live_rpc._jobs[old]["at"] -= live_rpc.KEEP_S + 1
        self.answer(self.start("work"))
        self.assertNotIn(old, live_rpc._jobs)

    def test_the_http_process_paints_the_newest_answer_the_other_one_kept(self):
        def go():
            live.cache_put(self.aid, "k" * 64, {"n": 1})
            path = live._cache_dir(self.aid) / ("k" * 64 + ".json")
            path.write_text(json.dumps({"at": time.time(), "payload": {"n": 2}}), "utf-8")
            with mock.patch.object(live, "_plugin_ctx", lambda: None):
                return live.cache_get(self.aid, "k" * 64)["payload"]
        self.assertEqual(self.within("work", go), {"n": 2})

    def test_the_plugin_registers_exactly_these_two_beside_the_pages_question(self):
        code = (
            "import sys, importlib.util as u\n"
            f"s = u.spec_from_file_location('hap', {str(PLUGIN / '__init__.py')!r}, submodule_search_locations=[{str(PLUGIN)!r}])\n"
            "m = u.module_from_spec(s); sys.modules['hap'] = m; s.loader.exec_module(m)\n"
            "names = []\n"
            "class C:\n"
            "    def register_rpc(self, name, fn): names.append(name)\n"
            "    def __getattr__(self, n): return lambda *a, **k: None\n"
            "m.register(C())\n"
            "print(' '.join(names))\n")
        env = {**os.environ, "HERMES_ARTIFACTS_DIR": tempfile.mkdtemp(prefix="ha-reg-")}
        r = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True, timeout=120, env=env)
        self.assertEqual(r.stdout.split(), ["page.sample", "dataset.start", "dataset.result"], r.stderr[-2000:])

    def test_a_hermes_without_plugin_rpc_registers_nothing(self):
        self.assertFalse(live_rpc.register(object()))


if __name__ == "__main__":
    unittest.main()
