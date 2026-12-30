"""A connector that's out: expired login, turned off, not connected — named as such, not as a failure."""

import json
import os
import sys
import tempfile
import _tmp  # noqa: F401  (this run's temporary files go in one folder, removed at exit)
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PLUGIN = ROOT / "plugin"
sys.path.insert(0, str(PLUGIN))
os.environ.setdefault("HERMES_ARTIFACTS_DIR", tempfile.mkdtemp(prefix="hermes-artifacts-test-"))

from hermes_artifacts import live, store  # noqa: E402

SPEC = {"datasets": {"w": {"title": "Work logs", "source": {"kind": "call", "tool": "mcp__erp_platform__list_work_logs", "args": {}}}}}


class Ctx:
    """ctx.call_mcp answering with the envelope Hermes makes of the MCP handler's result."""

    def __init__(self, env=None, raises=None):
        self.env, self.raises = env, raises

    def call_mcp(self, server, tool, arguments=None, timeout=30):
        if self.raises:
            raise self.raises
        return self.env


class StateTests(unittest.TestCase):
    def setUp(self):
        self.aid = store.publish(title="s", type="dashboard", files={"dashboard.json": SPEC, "index.html": "x"})["id"]
        d = live.dataset(self.aid, "w")
        store.set_approval(self.aid, live.call_id(d["tool"], d["args"], d["rules"]), d["tool"], True)
        live._cache.clear()
        self._saved = live._CTX, live._known_servers
        live._known_servers = lambda: ["erp_platform"]

    def tearDown(self):
        live._CTX, live._known_servers = self._saved

    def use(self, ctx):
        live.set_ctx(ctx)

    def test_reauth_from_hermes(self):
        self.use(Ctx({"ok": False, "error": "MCP server 'erp_platform' requires re-authentication."}))
        r = live.run_dataset(self.aid, "w", {})
        self.assertEqual((r["status"], r["server"]), ("reauth", "erp_platform"))

    def test_a_tools_own_error_is_never_read_for_its_words(self):
        for error in ("HTTP 401 Unauthorized: token expired", "database unreachable: timeout after 30s", "the warehouse is not configured",
                      "the replica is not connected", "unknown server db7", "MCP server 'other' is not connected"):
            for env in ({"ok": False, "error": error}, {"ok": True, "result": json.dumps({"error": error})}):
                live._cache.clear()
                self.use(Ctx(env))
                r = live.run_dataset(self.aid, "w", {})
                self.assertEqual((r["status"], r["message"]), ("failed", error))

    def test_a_tools_long_error_is_cut(self):
        self.use(Ctx({"ok": False, "error": "x" * 5000}))
        self.assertLessEqual(len(live.run_dataset(self.aid, "w", {})["message"]), 601)

    def test_hermes_own_sentences_are_told_in_plain_words(self):
        says = "MCP server 'erp_platform' "
        for sentence, status, words in (
                ("requires re-authentication. Run `hermes mcp login erp_platform`. Do NOT retry this tool — ask the user to re-authenticate.", "reauth", "Sign in"),
                ("transport is down; reconnect requested. Do NOT retry this tool immediately — give it a few seconds to come back.", "absent", "not connected"),
                ("is unreachable after 3 consecutive failures. Auto-retry available in ~50s. Do NOT retry this tool yet — use alternative approaches.", "absent", "not connected"),
                ("rejected the last 3 calls (it is reachable; see the error text those calls returned). Paused for ~50s. Do NOT repeat the same call — fix the arguments/URL/target.", "failed", "50 seconds"),
                ("lost its stdio subprocess after the tool call began. Do NOT retry automatically; inspect the external state first.", "failed", "lost its stdio")):
            live._cache.clear()
            self.use(Ctx({"ok": False, "error": says + sentence}))
            r = live.run_dataset(self.aid, "w", {})
            self.assertEqual(r["status"], status, sentence)
            self.assertIn(words, r["message"])
            self.assertNotRegex(r["message"], "(?i)do not|hermes mcp")
        live._cache.clear()
        self.use(Ctx({"ok": False, "error": "The user did not approve running MCP tool 'run' on untrusted server 'erp_platform'. The command was NOT run. Do not retry without explicit user direction."}))
        r = live.run_dataset(self.aid, "w", {})
        self.assertEqual((r["status"], r["message"]), ("failed", "Hermes asked whether erp_platform may run this tool, and nobody allowed it."))

    def test_server_not_connected(self):
        self.use(Ctx({"ok": False, "error": "MCP server 'erp_platform' is not connected"}))
        r = live.run_dataset(self.aid, "w", {})
        self.assertEqual(r["status"], "absent")
        self.assertIn("not connected", r["message"])

    def test_an_ordinary_failure_stays_a_failure(self):
        self.use(Ctx({"ok": False, "error": "column 'x' does not exist"}))
        self.assertEqual(live.run_dataset(self.aid, "w", {})["status"], "failed")
        live._cache.clear()
        self.use(Ctx(raises=RuntimeError("boom")))
        self.assertEqual(live.run_dataset(self.aid, "w", {})["status"], "failed")

    def test_structured_content_is_the_answer(self):
        self.use(Ctx({"ok": True, "result": "ignored", "structuredContent": [{"a": 1}]}))
        self.assertEqual(live.run_dataset(self.aid, "w", {})["rows"], [{"a": 1}])

    def test_server_name_from_the_tool_name(self):
        self.assertEqual(live.server_of("mcp__microsoft_learn__microsoft_docs_search"), "microsoft_learn")
        self.assertEqual(live.split_tool("mcp__erp_platform__list_work_logs"), ("erp_platform", "list_work_logs"))
        self.assertEqual(live.split_tool("terminal"), (None, None))


if __name__ == "__main__":
    unittest.main()


class PollTests(unittest.TestCase):
    def setUp(self):
        self._rt = live.run_tool

    def tearDown(self):
        live.run_tool = self._rt

    def test_repeats_until_done_with_backoff(self):
        answers = [{"jobComplete": False, "jobReference": {"jobId": "j1"}}] * 3 + [[{"n": 1}]]
        calls, slept = [], []
        live.run_tool = lambda tool, args: (calls.append((tool, args)), answers[len(calls) - 1])[1]
        out = live.run_polling("mcp_bq_query", {"sql": "SELECT 1"}, None, sleep=slept.append, clock=lambda: 0)
        self.assertEqual(out, [{"n": 1}])
        self.assertEqual(slept, [2.0, 4.0, 8.0])
        self.assertTrue(all(c == ("mcp_bq_query", {"sql": "SELECT 1"}) for c in calls))

    def test_poll_tool_takes_values_from_the_answer(self):
        seq = [{"status": {"state": "RUNNING"}, "statement_id": "s-9"}, {"status": {"state": "SUCCEEDED"}, "rows": [{"a": 1}]}]
        calls = []
        live.run_tool = lambda tool, args: (calls.append((tool, args)), seq[len(calls) - 1])[1]
        live.run_polling("mcp_db_run", {"sql": "SELECT 1"},
                         {"tool": "mcp_db_poll", "args": {"id": "{{answer.statement_id}}"}}, sleep=lambda s: None, clock=lambda: 0)
        self.assertEqual(calls[1], ("mcp_db_poll", {"id": "s-9"}))

    def test_an_answers_id_steps_nowhere_else_in_the_poll_call(self):
        for said, path in (("j-1", "/jobs/j-1"), (7, "/jobs/7"), ("../../other/secret?x=1", None), ("a/../../b", None), ("a?x=1", None), ({"a": 1}, None)):
            calls = []
            live.run_tool = lambda tool, args: (calls.append(args), {"state": "RUNNING", "id": said} if len(calls) == 1 else [])[1]
            poll = {"tool": "mcp_db_poll", "args": {"path": "/jobs/{{answer.id}}"}}
            with self.subTest(said=said):
                if path:
                    live.run_polling("mcp_db_run", {}, poll, sleep=lambda s: None, clock=lambda: 0)
                    self.assertEqual(calls[1], {"path": path})
                else:
                    with self.assertRaises(live.LiveError):
                        live.run_polling("mcp_db_run", {}, poll, sleep=lambda s: None, clock=lambda: 0)
                    self.assertEqual(len(calls), 1)

    def test_gives_up_after_three_minutes(self):
        live.run_tool = lambda tool, args: {"jobComplete": False}
        t = [0.0]
        def clock():
            return t[0]
        def sleep(s):
            t[0] += s
        with self.assertRaises(live.LiveError) as cm:
            live.run_polling("mcp_bq_query", {}, None, sleep=sleep, clock=clock)
        self.assertIn("3 minutes", cm.exception.message)
        self.assertLessEqual(t[0], 180)
