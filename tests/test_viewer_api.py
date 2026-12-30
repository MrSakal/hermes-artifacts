"""What the viewer's title menu calls: the artifact with its size, Duplicate and Rename."""

import os
import sys
import tempfile
import _tmp  # noqa: F401  (this run's temporary files go in one folder, removed at exit)
import unittest
from unittest import mock
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PLUGIN = ROOT / "plugin"
sys.path.insert(0, str(PLUGIN))
os.environ.setdefault("HERMES_ARTIFACTS_DIR", tempfile.mkdtemp(prefix="hermes-artifacts-test-"))

from hermes_artifacts import api, store  # noqa: E402


class ViewerApiTests(unittest.TestCase):
    def setUp(self):
        self.aid = store.publish(path=str(ROOT / "examples" / "dashboard"), title="Orders", type="dashboard",
                                 session="20261106_x")["id"]

    def test_one_artifact_carries_its_size(self):
        r = api.handle("GET", f"artifacts/{self.aid}", {}, None)
        self.assertGreater(r["size"], 500)
        self.assertEqual(r["session"], "20261106_x")

    def test_duplicate_copies_files_type_and_chat(self):
        r = api.handle("POST", f"artifacts/{self.aid}/duplicate", {}, {})
        self.assertNotEqual(r["id"], self.aid)
        self.assertEqual((r["title"], r["type"], r["session"], r["version"]), ("Orders (copy)", "dashboard", "20261106_x", 1))
        self.assertEqual(store.list_files(r["id"]), store.list_files(self.aid))

    def test_a_copy_of_a_copy_counts_on(self):
        dup = lambda aid, **b: api.handle("POST", f"artifacts/{aid}/duplicate", {}, b)
        title = "Copies " + self.aid  # a title no other test makes
        store.update_meta(self.aid, title=title)
        first = dup(self.aid)
        self.assertEqual(first["title"], f"{title} (copy)")
        self.assertEqual(dup(first["id"])["title"], f"{title} (copy 2)")  # not "(copy) (copy)"
        self.assertEqual(dup(self.aid)["title"], f"{title} (copy 3)")
        second = [a for a in store.list_all() if a["title"] == f"{title} (copy 2)"][0]
        self.assertEqual(dup(second["id"])["title"], f"{title} (copy 4)")
        hu = dup(self.aid, word="másolat")
        self.assertEqual(hu["title"], f"{title} (másolat)")
        self.assertEqual(dup(hu["id"], word="másolat")["title"], f"{title} (másolat 2)")
        self.assertEqual(dup(self.aid, word="a)b")["title"], f"{title} (copy 5)")  # a word that is no word: copy

    def test_copy_title(self):
        T = api.copy_title
        self.assertEqual(T("X", "copy", ["X"]), "X (copy)")
        self.assertEqual(T("X", "copy", ["X", "X (copy)"]), "X (copy 2)")
        self.assertEqual(T("X (copy)", "copy", ["X", "X (copy)"]), "X (copy 2)")
        self.assertEqual(T("X (copy 2)", "copy", ["X", "X (copy)", "X (copy 2)"]), "X (copy 3)")
        self.assertEqual(T("X (copy 2)", "copy", ["X (copy 2)"]), "X (copy)")  # the free one first
        self.assertEqual(T("X", "copy", ["X", "X (copy 2)"]), "X (copy)")
        self.assertEqual(T("(copy)", "copy", []), "(copy) (copy)")  # nothing before it: the whole title
        self.assertEqual(T("X (copyist)", "copy", []), "X (copyist) (copy)")
        self.assertLessEqual(len(T("y" * 300, "copy", [])), 200)

    def test_rename(self):
        self.assertEqual(api.handle("POST", f"artifacts/{self.aid}/meta", {}, {"title": "Orders ✓"})["title"], "Orders ✓")

    def test_source_view_gets_text_files_and_names_binaries_without_text(self):
        folder = Path(tempfile.mkdtemp(prefix="ha-source-"))
        (folder / "index.html").write_text("<h1>Hé</h1>", "utf-8")
        (folder / "logo.png").write_bytes(b"\x89PNG\r\n\x1a\n\0\0")
        aid = store.publish(path=str(folder), title="Source")["id"]
        files = api.handle("GET", f"artifacts/{aid}/files", {"text": "1"}, None)["files"]
        self.assertEqual(files, [{"name": "index.html", "text": "<h1>Hé</h1>"}, {"name": "logo.png", "text": None}])
        self.assertEqual(api.handle("GET", f"artifacts/{aid}/files", {}, None)["files"], ["index.html", "logo.png"])

    def test_versions_panel_lists_diffs_and_restores_as_a_new_version(self):
        """The title menu's Versions for a file-based type: dated rows, a per-file diff, Restore keeps every version."""
        op = lambda aid, name, **args: api.handle("POST", f"artifacts/{aid}/op", {}, {"op": name, "args": args})
        aid = store.publish(files={"index.html": "<h1>One</h1>\n<p>a</p>", "app.js": "let n = 1"}, title="Versions", type="page")["id"]
        store.publish(aid=aid, files={"index.html": "<h1>Two</h1>\n<p>a</p>", "logo.png": {"base64": "iVBORw0KGgo="}})
        rows = op(aid, "history.list")["versions"]
        self.assertEqual([(r["n"], r["current"]) for r in rows], [(2, True), (1, False)])
        self.assertTrue(all(isinstance(r["at"], (int, float)) for r in rows))
        changes = {c["name"]: (c["kind"], c["added"], c["removed"]) for c in op(aid, "history.diff", version=2)["changes"]}
        self.assertEqual(changes, {"index.html": ("edited", 1, 1), "app.js": ("removed", 0, 1), "logo.png": ("added", 0, 0)})
        r = op(aid, "history.restore", version=1)
        self.assertEqual((r["ok"], r["version"]), (True, 3))
        self.assertEqual([v["n"] for v in store.get_meta(aid)["versions"]], [1, 2, 3])
        self.assertEqual(store.list_files(aid, 3), ["app.js", "index.html"])
        self.assertEqual(op(aid, "history.list")["versions"][0]["summary"], {"what": "restored", "restored": 1})


class ChatTests(unittest.TestCase):
    """The Chat button: the artifact's chat while it exists and isn't archived, else a new one it moves to."""

    def setUp(self):
        self.aid = store.publish(html="<p>x</p>", title="P", session="s-old")["id"]

    def fake_db(self, rows):
        import types
        class DB:
            def __init__(self, read_only=False):
                assert read_only
            def get_session_list_row(self, sid):
                return rows.get(sid)
            def close(self):
                pass
        mod = types.ModuleType("hermes_state")
        mod.SessionDB = DB
        return mock.patch.dict(sys.modules, {"hermes_state": mod})

    def test_status(self):
        with self.fake_db({"s-old": {"id": "s-old", "archived": 0}}):
            self.assertEqual(api.handle("GET", f"artifacts/{self.aid}/chat", {}, None),
                             {"session": "s-old", "known": True, "exists": True, "archived": False})
        with self.fake_db({"s-old": {"id": "s-old", "archived": 1}}):
            self.assertTrue(api.handle("GET", f"artifacts/{self.aid}/chat", {}, None)["archived"])
        with self.fake_db({}):
            self.assertFalse(api.handle("GET", f"artifacts/{self.aid}/chat", {}, None)["exists"])

    def test_moves_to_the_new_chat(self):
        self.assertEqual(api.handle("POST", f"artifacts/{self.aid}/meta", {}, {"session": "s-new"})["session"], "s-new")
        with self.assertRaises(api.ApiError):
            api.handle("POST", f"artifacts/{self.aid}/meta", {}, {"session": "../x y"})

    def test_a_page_cannot_relink(self):
        with self.assertRaises(api.ApiError):
            api.handle("POST", f"artifacts/{self.aid}/op", {}, {"op": "meta", "args": {"session": "s-evil"}})
        self.assertEqual(store.get_meta(self.aid)["session"], "s-old")


if __name__ == "__main__":
    unittest.main()
