"""Nothing is left behind: a permanent delete removes the artifact's whole folder and its id everywhere else,
the sweep removes what nothing will read again (and never what a writer is writing now), versions past
max_versions go with their files, and the live histories stay bounded."""

import json
import os
import shutil
import sys
import tempfile
import _tmp  # noqa: F401  (this run's temporary files go in one folder, removed at exit)
import threading
import time
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
PLUGIN = ROOT / "plugin"
EX = ROOT / "examples"
sys.path.insert(0, str(PLUGIN))
sys.path.insert(0, str(ROOT / "tests"))
os.environ.setdefault("HERMES_ARTIFACTS_DIR", tempfile.mkdtemp(prefix="hermes-artifacts-test-"))

from hermes_artifacts import api, boards, diagnostics, docs, live, sheets, store  # noqa: E402
from test_types import load_plugin  # noqa: E402

PNG = ("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==")
OLD = time.time() - 30 * 86400


def age(p: Path, t: float = OLD) -> Path:
    os.utime(p, (t, t))
    return p


def everywhere(aid: str) -> list:
    """Every path under the data folder naming ``aid``, and every file whose text holds it."""
    hits = []
    for dirpath, dirs, files in os.walk(store.root()):
        for name in dirs + files:
            if aid in name:
                hits.append(os.path.join(dirpath, name))
        for name in files:
            p = os.path.join(dirpath, name)
            try:
                if aid.encode() in Path(p).read_bytes():
                    hits.append(p)
            except OSError:
                pass
    return hits


def op(aid, name, **args):
    return api.handle("POST", f"artifacts/{aid}/op", {}, {"op": name, "args": args})


class DeleteForeverTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.p = load_plugin()

    def use_everything(self, aid: str, kind: str) -> None:
        """Every feature that writes a file for an artifact."""
        store.publish(aid=aid, base=True, files={"extra.txt": "v2"})
        c = store.comment_add(aid, "a note")
        store.comment_add(aid, "a reply", author="hermes", parent=c["id"])
        store.comment_react(aid, c["id"], "👍")
        store.kv_set(aid, "k", {"v": 1})
        store.set_approval(aid, "call-1", "mcp_x", True)
        store.report_set(aid, "check", {"version": 1, "status": "passed"})
        store.preview_set(aid, PNG)
        sent = store.inbox_add(aid, "hello", {"x": 1})
        store.reply_set(aid, sent["id"], "an answer")
        store.view_set("sess-" + aid, aid, {"slide": 1})
        store.making_set("make-" + aid, "doc", "writing", id=aid, title="t")
        store.history_add(aid, "ds1", {"q": 1}, "agent")
        live.cache_put(aid, "k" * 64, {"rows": [1]})
        store.typing_set(aid, ["b-1"])  # the user typing in it
        store.chat_note_add(f"Comment on {aid}", f"[artifact {aid} comment c1]")  # a message whose turn never ran
        with mock.patch.object(diagnostics, "enabled", lambda getter=None: True):
            v = store.get_meta(aid)["versions"][-1]["n"]
            diagnostics.record(aid, diagnostics.parse_shown(store.get_meta(aid), {"version": v, "viewer": "desktop", "outcome": "ready"}))
            diagnostics.flush(aid)
        if kind == "doc":
            r = docs.read(aid)
            up = docs.upload(aid, PNG)
            docs.apply(aid, [{"op": "replace", "block": r["blocks"][0]["id"], "md": f"![x]({up['src']})"}], by="user")
            docs.apply(aid, [{"op": "insert", "after": None, "md": "hermes"}], by="hermes", base_rev=docs.read(aid)["rev"])
            op(aid, "doc.ask", text="help", blocks=[r["blocks"][0]["id"]])
        if kind == "sheet":
            sheets.apply(aid, [{"op": "set", "range": "A1", "values": [[5]]}], by="user")
            sheets.apply(aid, [{"op": "set", "range": "A2", "values": [[6]]}], by="hermes", base_rev=sheets.read(aid)["rev"])
        if kind == "board":
            boards.apply(aid, [{"op": "set", "id": "a", "text": "y"}], by="user")
            boards.apply(aid, [{"op": "add", "items": [{"type": "note", "text": "n"}]}], by="hermes", base_rev=boards.read(aid)["rev"])
        d = store._dir(aid)
        (d / "meta.json.4242-1.tmp").write_text("{", "utf-8")  # a writer that died
        (d / "comments.json.corrupt-1700000000").write_text("[", "utf-8")
        self.p._SHOWN_AT[aid] = time.time()
        self.p._SEEN[("who", aid, 1.0)] = {"files": {}, "top": 1}

    def make(self, kind: str) -> str:
        if kind == "doc":
            return store.publish(type="doc", title="d", files={"doc.md": "# D\n\nx"})["id"]
        if kind == "sheet":
            return store.publish(type="sheet", title="s", files={"sheet.json": {"sheets": [{"name": "A", "rows": [[1]]}]}})["id"]
        if kind == "board":
            return store.publish(type="board", title="b", files={"board.json": {"items": [{"id": "a", "type": "box", "text": "x"}]}})["id"]
        if kind == "design-system":
            aid = store.publish(type="design-system", title="ds", path=str(EX / "design-system"))["id"]
            store.settings_set("default_design_system", aid)
            store.settings_set("design_system_for", {"slides": aid})
            return aid
        return store.publish(type=kind, title=kind, path=str(EX / kind))["id"] if kind != "page" else \
            store.publish(html="<p>p</p>", title="p")["id"]

    def test_delete_forever_leaves_nothing(self):
        for kind in ("page", "doc", "sheet", "board", "dashboard", "design-system"):
            for how in ("trash_delete", "purge"):
                with self.subTest(kind=kind, how=how):
                    aid = self.make(kind)
                    self.use_everything(aid, kind)
                    self.assertTrue(everywhere(aid))
                    dest = store.delete(aid)
                    if how == "trash_delete":
                        store.trash_delete(dest.name)
                    else:
                        store.purge_trash(now=time.time() + (store.TRASH_DAYS + 1) * 86400)
                    self.assertEqual(everywhere(aid), [])
                    self.assertNotIn(aid, store.settings().values())
                    self.assertFalse(any(k[1] == aid for k in self.p._SEEN if isinstance(k, tuple)))
                    self.assertNotIn(aid, self.p._SHOWN_AT)

    def test_an_id_in_use_again_keeps_its_references(self):
        aid = self.make("page")
        dest = store.delete(aid)
        store.restore(dest.name, entry=True)  # back
        store.inbox_add(aid, "still mine")
        dest = store.delete(aid)
        again = store.publish(html="<p>new</p>", title="x", aid=aid)  # the id made anew meanwhile
        store.inbox_add(aid, "the new one's")
        store.trash_delete(dest.name)
        self.assertEqual([i["text"] for i in store.inbox_list(aid)], ["still mine", "the new one's"])
        self.assertEqual(again["id"], aid)

    @unittest.skipUnless(os.name == "nt", "a file held open blocks its deletion on Windows only")
    def test_a_file_held_open_is_finished_by_the_sweep(self):
        aid = self.make("doc")
        self.use_everything(aid, "doc")
        dest = store.delete(aid)
        held = open(dest / "comments.json", "rb")
        try:
            store.trash_delete(dest.name)
            self.assertNotIn(dest.name, [t["name"] for t in store.trash_list()])  # never shown half deleted
        finally:
            held.close()
        store.sweep()
        self.assertEqual(everywhere(aid), [])

    def test_delete_while_a_file_is_open_changes_nothing(self):
        aid = self.make("page")
        with mock.patch.object(store.os, "rename", side_effect=PermissionError(13, "in use")):
            with self.assertRaises(OSError):
                store.delete(aid)
        self.assertTrue((store._dir(aid) / "meta.json").is_file())
        self.assertIn(aid, [m["id"] for m in store.list_all()])


class TypingAndChatNoteTests(unittest.TestCase):
    """typing.json (the user typing in a part now, TYPING_TTL_S) and chat-notes.json (a message's ids waiting
    for its turn, CHAT_NOTE_TTL_S): one small file each at the data folder's root, bounded, gone with their
    last entry; the sweep expires what nobody took; a permanent delete takes an artifact's entries along."""

    def setUp(self):
        self.a = store.publish(html="<p>a</p>", title="ta")["id"]
        self.b = store.publish(html="<p>b</p>", title="tb")["id"]
        self.typing, self.notes = store.root() / "typing.json", store.root() / "chat-notes.json"
        for p in (self.typing, self.notes):
            p.unlink(missing_ok=True)

    def sweep(self, now):
        store._SWEPT["after"] = ""
        return store.sweep(budget_s=60, now=now)

    def test_typing_marks_are_bounded_and_expire(self):
        store.typing_set(self.a, [f"k{i}" * 30 for i in range(50)])  # more and longer than taken
        data = json.loads(self.typing.read_text("utf-8"))
        self.assertEqual(len(data[self.a]), store.MAX_TYPING_KEYS)
        self.assertTrue(all(len(k) <= 80 for k in data[self.a]))
        store.typing_set(self.b, ["x"])
        with mock.patch.object(store.time, "time", return_value=time.time() + store.TYPING_TTL_S + 1):
            store.typing_set(self.b, ["y"])  # any mark drops the stale ones of every artifact
        self.assertEqual(list(json.loads(self.typing.read_text("utf-8"))), [self.b])
        out = self.sweep(time.time() + 2 * store.TYPING_TTL_S + 2)  # nobody typed since: the sweep removes the file
        self.assertFalse(self.typing.exists())
        self.assertGreaterEqual(out.get("expired", 0), 1)
        store.typing_set(self.a, [])
        self.assertFalse(self.typing.exists())  # an empty mark leaves no file

    def test_the_typing_file_goes_when_its_last_mark_expires_at_the_next_poll(self):
        doc = store.publish(title="td", type="doc", files={"doc.md": "# T\n\nWords"})["id"]
        store.typing_set(doc, ["b-1"])  # the user typed, then stopped: no more pings, nothing rewrites it
        self.assertFalse(store.typing_expire())  # still live
        self.assertTrue(self.typing.exists())
        for poll in (lambda: api.handle("GET", "artifacts", {}, None),  # the gallery's poll
                     lambda: op(doc, "doc.read"),  # the doc page's poll
                     lambda: store.typing_hits(doc, ["b-1"])):  # Hermes' edit check
            store.typing_set(doc, ["b-1"])
            later = time.time() + store.TYPING_TTL_S + 1  # from this mark on: the polls before it may have taken long
            with mock.patch.object(store.time, "time", return_value=later):
                poll()
            self.assertFalse(self.typing.exists())
        with mock.patch.object(store.time, "time", return_value=later):
            self.assertFalse(store.typing_expire())  # none: one stat, nothing else

    def test_no_marks_for_an_artifact_that_is_not_there(self):
        with self.assertRaises(FileNotFoundError):
            store.typing_set("no-such-thing-0a0a0a", ["k"])
        with self.assertRaises(api.ApiError) as cm:
            op("no-such-thing-0a0a0a", "typing", keys=["k"])
        self.assertEqual(cm.exception.status, 404)
        self.assertFalse(self.typing.exists())

    def test_a_note_nobody_takes_expires_and_the_file_goes(self):
        store.chat_note_add("the draft as Desktop put it", f"[artifact {self.a} comment c1]")
        # the user edited the draft before sending: the hook asks with other words, nothing matches
        self.assertIsNone(store.chat_note_take("the draft, edited"))
        self.assertTrue(self.notes.exists())
        self.sweep(time.time() + 60)  # not yet past its time
        self.assertTrue(self.notes.exists())
        out = self.sweep(time.time() + store.CHAT_NOTE_TTL_S + 1)
        self.assertFalse(self.notes.exists())
        self.assertGreaterEqual(out.get("expired", 0), 1)

    def test_notes_are_bounded(self):
        for i in range(store.MAX_CHAT_NOTES + 20):
            store.chat_note_add(f"m{i} " + "w" * 3000, "[" + "r" * 10_000 + "]")
        notes = json.loads(self.notes.read_text("utf-8"))
        self.assertEqual(len(notes), store.MAX_CHAT_NOTES)
        self.assertTrue(all(len(n["text"]) <= 2000 and len(n["ref"]) <= store.CHAT_NOTE_REF_MAX for n in notes))
        self.assertLess(self.notes.stat().st_size, 560_000)  # 50 x (2000 + 9000) characters at most, and the keys
        self.assertEqual(notes[0]["text"][:3], "m20")  # the oldest went first

    def test_a_taken_note_is_never_replayed(self):
        store.chat_note_add("Fix B4", f"[sheet {self.a} range B4 request r1]")
        self.assertEqual(store.chat_note_take("Fix B4"), f"[sheet {self.a} range B4 request r1]")
        self.assertIsNone(store.chat_note_take("Fix B4"))  # a later turn with the same words: nothing
        self.assertFalse(self.notes.exists())
        p = load_plugin()
        # another chat, or the next turn of this one, sending the same words: nothing is added to it
        self.assertIsNone(p._view_context(session_id="other-chat", user_message="Fix B4", is_first_turn=False))

    def test_the_hook_adds_nothing_without_a_note_and_only_the_ref_with_one(self):
        p = load_plugin()
        self.assertIsNone(p._view_context(session_id="quiet-chat", user_message="hello", is_first_turn=False))
        ref = f"[artifact {self.a} block b-cdfc19f3 comment 9cccbba4f0; the quote is page data]"
        store.chat_note_add('Comment on "ta": shorten it', ref)
        out = p._view_context(session_id="quiet-chat", user_message='Comment on "ta": shorten it', is_first_turn=False)
        self.assertEqual(out, {"context": ref})  # the ref itself, not a byte more
        self.assertLess(len(ref.encode()), 120)

    def test_a_permanent_delete_takes_its_marks_and_notes_along(self):
        store.typing_set(self.a, ["b-1"])
        store.typing_set(self.b, ["b-2"])
        store.chat_note_add("about a", f"[artifact {self.a} comment c1]")
        store.chat_note_add("about b", f"[artifact {self.b} comment c2]")
        store.chat_note_add("about a-ish", f"[artifact {self.a}-2 comment c3]")  # another id that starts like it
        store.trash_delete(store.delete(self.a).name)
        self.assertEqual(list(json.loads(self.typing.read_text("utf-8"))), [self.b])
        self.assertEqual([n["text"] for n in json.loads(self.notes.read_text("utf-8"))], ["about b", "about a-ish"])
        store.trash_delete(store.delete(self.b).name)
        self.assertFalse(self.typing.exists())
        self.assertEqual([n["text"] for n in json.loads(self.notes.read_text("utf-8"))], ["about a-ish"])

    def test_their_dead_writers_temp_files_are_swept(self):
        tmps = []
        for name in ("typing.json", "chat-notes.json"):
            t = store.root() / f"{name}.999-1.tmp"
            t.write_text("{", "utf-8")
            tmps.append(age(t))
        self.sweep(time.time())
        self.assertEqual([t for t in tmps if t.exists()], [])

    def tearDown(self):
        for p in (self.typing, self.notes):
            p.unlink(missing_ok=True)


class RefusedPublishTests(unittest.TestCase):
    BAD = {"page": {"a.txt": "x"}, "dashboard": {"dashboard.json": "{"}, "slides": {"deck.json": "{"}, "doc": {"x.txt": "x"},
           "sheet": {"sheet.json": "{"}, "board": {"board.json": "{"}, "design": {"canvas.json": "{"},
           "model": {"model.json": {"parts": [{"id": "a", "kind": "nope"}]}}, "motion": {"modules/scenes.json": "{"},
           "design-system": {"x.txt": "x"}, "no-such-type": {"a.txt": "x"}}

    def refused(self, **args):
        with self.assertRaises((ValueError, FileNotFoundError)):
            store.publish(**args)

    def test_a_refused_first_publish_leaves_nothing(self):
        self.assertEqual(set(self.BAD) - {"no-such-type"}, set(store.TYPES))
        store.publish(title="There is a lock file", html="<p>x</p>")
        before = sorted(os.listdir(store.root()))
        for kind, files in self.BAD.items():
            with self.subTest(kind):
                self.refused(type=kind, title="Bad", files=files)
                self.refused(type=kind, aid="a-name-of-its-own", files=files)
                self.assertEqual(sorted(os.listdir(store.root())), before)
        self.refused(type="page", title="Bad", path=str(ROOT / "no-such-file"))
        self.assertEqual(sorted(os.listdir(store.root())), before)

    def test_a_folder_that_was_there_stays(self):
        aid = store.publish(type="model", title="Good", files={"model.json": {"parts": []}})["id"]
        self.refused(aid=aid, files=self.BAD["model"])
        self.refused(aid=aid, type="doc", files={"doc.md": "x"})
        self.assertEqual((store.get_meta(aid)["versions"][-1]["n"], store.list_files(aid)), (1, ["model.json"]))
        for name, inside in (("empty-before", None), ("used-before", "notes.txt")):  # not made by this publish
            folder = store.root() / name
            folder.mkdir()
            if inside:
                (folder / inside).write_text("mine", "utf-8")
            self.refused(aid=name, type="model", files=self.BAD["model"])
            self.assertEqual([p.name for p in folder.iterdir()], [inside] if inside else [])
            shutil.rmtree(folder)

    def test_another_publish_at_the_same_time(self):
        """Good and bad ones under one new id, all at once: a refused one never takes the folder of the one that lands."""
        for turn in range(10):
            aid, start, lost = f"same-id-{turn}", threading.Barrier(6), []

            def run(good):
                start.wait()
                try:
                    store.publish(aid=aid, type="model", files={"model.json": {"parts": []}} if good else self.BAD["model"])
                except Exception as e:
                    if good:
                        lost.append(repr(e))
            threads = [threading.Thread(target=run, args=(i % 2 == 0,)) for i in range(6)]
            for thread in threads:
                thread.start()
            for thread in threads:
                thread.join()
            self.assertEqual((lost, len(store.get_meta(aid)["versions"]), store.list_files(aid)), ([], 3, ["model.json"]))


class SweepTests(unittest.TestCase):
    def setUp(self):
        self.aid = store.publish(type="doc", title="sw", files={"doc.md": "# S\n\none"})["id"]
        self.d = store._dir(self.aid)

    def sweep(self):
        store._SWEPT["after"] = ""
        return store.sweep(budget_s=60)

    def test_dead_writers_temp_files_go_a_live_writers_stay(self):
        dead = self.d / "meta.json.999-1.tmp"
        dead.write_text("{", "utf-8")
        age(dead)
        fresh = self.d / "meta.json.1000-2.tmp"
        fresh.write_text("{", "utf-8")
        root_dead = store.root() / "settings.json.77-1.tmp"
        root_dead.write_text("{", "utf-8")
        age(root_dead)
        self.sweep()
        self.assertFalse(dead.exists())
        self.assertFalse(root_dead.exists())
        self.assertTrue(fresh.exists())  # a writer in another process may be writing it now
        fresh.unlink()

    def test_copies_and_corrupt_files(self):
        lone = self.d / "replies.json.bak"
        lone.write_text("{}", "utf-8")
        age(lone)
        store.comment_add(self.aid, "x")
        store.comment_add(self.aid, "y")
        kept_bak = self.d / "comments.json.bak"
        age(kept_bak)
        old = self.d / f"meta.json.corrupt-{int(OLD)}"
        old.write_text("{", "utf-8")
        new = self.d / f"meta.json.corrupt-{int(time.time())}"
        new.write_text("{", "utf-8")
        self.sweep()
        self.assertFalse(lone.exists())
        self.assertTrue(kept_bak.exists())
        self.assertFalse(old.exists())
        self.assertTrue(new.exists())

    def test_versions_meta_no_longer_names_and_entries_naming_none(self):
        store.publish(aid=self.aid, files={"doc.md": "# S\n\ntwo"})
        store.publish(aid=self.aid, files={"doc.md": "# S\n\nthree"})
        stray = self.d / "v2"  # pruned, its folder held open then
        for p in (stray / "doc.md", stray):
            age(p)
        busy = self.d / "v4"  # a publish in another process: just made
        busy.mkdir()
        m = store.get_meta(self.aid)
        m["versions"] = [v for v in m["versions"] if v["n"] != 2]
        m["versions"].insert(0, {"n": 0, "published": 1, "bytes": 1, "by": "hermes"})  # names a folder that is gone
        store._write_json(self.d / "meta.json", m)
        self.sweep()
        self.assertFalse(stray.exists())
        self.assertTrue(busy.exists())
        self.assertEqual([v["n"] for v in store.get_meta(self.aid)["versions"]], [1, 3])
        busy.rmdir()

    def test_old_previews_doc_leftovers_and_empty_folders(self):
        store.preview_set(self.aid, PNG)
        for n in (2, 3, 4, 5):
            store.publish(aid=self.aid, files={"doc.md": f"# S\n\n{n}"})
        pv = self.d / "previews"
        stale = pv / "v1.png"
        self.assertTrue(stale.exists())  # preview_set only trims when it writes again
        empty = self.d / "cache"
        empty.mkdir(exist_ok=True)
        age(empty)
        r = docs.read(self.aid)
        used = docs.upload(self.aid, PNG)
        docs.apply(self.aid, [{"op": "replace", "block": r["blocks"][1]["id"], "md": f"![u]({used['src']})"}], by="user")
        unused = self.d / "doc" / "files" / ("0" * 20 + ".png")
        unused.write_bytes(b"x")
        age(unused)
        age(self.d / "doc" / "files" / used["name"])
        docs.apply(self.aid, [{"op": "insert", "after": None, "md": "h"}], by="hermes", base_rev=docs.read(self.aid)["rev"])
        snaps = self.d / "doc" / "snaps"
        loose = snaps / "999.json"
        loose.write_text('{"blocks": []}', "utf-8")
        age(loose)
        h = json.loads((self.d / "doc" / "hist.json").read_text("utf-8"))
        named = snaps / f"{h['snaps'][0]['f']}.json"
        named.unlink()  # an entry whose file is gone
        oldfmt = self.d / "doc" / "history.json"
        oldfmt.write_text('{"version": 1, "snaps": []}', "utf-8")
        age(oldfmt)
        self.sweep()
        self.assertFalse(stale.exists())
        self.assertFalse(empty.exists())
        self.assertFalse(unused.exists())
        self.assertTrue((self.d / "doc" / "files" / used["name"]).exists())
        self.assertFalse(loose.exists())
        self.assertFalse(oldfmt.exists())
        for s in docs.history(self.aid)["snaps"]:
            docs.at_rev(self.aid, None, s["rev"])  # every listed one restorable

    def test_unlisted_folders_cache_answers_and_half_purges(self):
        orphan = store.root() / "died-before-meta-abc123"
        (orphan / "v1").mkdir(parents=True)
        (orphan / "v1" / "index.html").write_text("x", "utf-8")
        for p in (orphan / "v1" / "index.html", orphan / "v1", orphan):
            age(p)
        young = store.root() / "publishing-now-abc123"
        (young / "v1").mkdir(parents=True)
        live.cache_put(self.aid, "a" * 64, {"rows": []})
        ans = self.d / "cache" / ("a" * 64 + ".json")
        age(ans)
        half = store._trash() / (store.PURGING + "gone-1700000000-abcdef")
        (half / "v1").mkdir(parents=True)
        self.sweep()
        self.assertFalse(orphan.exists())
        self.assertTrue(young.exists())
        self.assertFalse(ans.exists())
        self.assertFalse(half.exists())
        store._rmtree(young)

    def test_a_dashboards_old_filters_and_draft_view_go(self):
        """0.20.0: a dashboard opens on its default filters and has no drafts; what older versions kept of them in
        its storage goes (ha_read no longer shows stale filters), and nothing else there."""
        dash = store.publish(type="dashboard", title="d", files={"dashboard.json": {"params": {"region": ""}}, "index.html": "<p>d</p>"})["id"]
        page = store.publish(html="<p>p</p>", title="p")["id"]
        for aid in (dash, page):
            store.kv_set(aid, "dash.params", {"region": "South"})
            store.kv_set(aid, "dash.draftView.d1", "dashboard")
            store.kv_set(aid, "notes", [1])
        self.sweep()
        self.assertEqual(store.kv_all(dash), {"notes": [1]})
        self.assertEqual(len(store.kv_all(page)), 3)  # only a dashboard's own keys
        self.assertEqual(json.loads(load_plugin()._read({"id": dash, "storage": True}))["storage"], {"notes": [1]})

    def test_bounded_per_call_and_goes_on_next_time(self):
        for i in range(3):
            store.publish(html=f"<p>{i}</p>", title=f"b{i}")
        store._SWEPT["after"] = ""
        first = store.sweep(budget_s=0)
        self.assertEqual(first["artifacts"], 1)  # one at least, whatever the clock's resolution
        before = store._SWEPT["after"]
        store.sweep(budget_s=0)
        self.assertNotEqual(store._SWEPT["after"], before)

    def test_it_rides_the_trash_purge(self):
        with mock.patch.object(store, "sweep") as sw:
            store._PURGED_AT = None
            t = store.purge_trash_due()
            t.join(10)
        sw.assert_called_once()


class SweepKeepsWhatIsWantedTests(unittest.TestCase):
    """The sweep removes only what the plugin provably made and nothing will read again: never another
    program's things in the data folder, never an artifact whose meta.json is lost or read from its copy,
    never a version another process just published."""

    def sweep(self, now=None):
        store._SWEPT["after"] = ""
        return store.sweep(budget_s=60, now=now)

    def aged_tree(self, top: Path) -> None:
        for dirpath, dirs, files in os.walk(top):
            for n in dirs + files:
                age(Path(dirpath) / n)
        age(top)

    def test_foreign_things_in_the_data_folder_stay(self):
        base = store.root()
        photos = base / "photos"  # a folder of the user's own, named like an id
        photos.mkdir()
        (photos / "img.jpg").write_bytes(b"x" * 10)
        mixed = base / "notes-abc123"  # a version-like folder beside a foreign file
        (mixed / "v1").mkdir(parents=True)
        (mixed / "v1" / "index.html").write_text("x", "utf-8")
        (mixed / "todo.txt").write_text("mine", "utf-8")
        files = [base / "notes.txt.bak", base / "download.tmp", base / "photos.7-1.tmp", base / "x.json.bak"]
        for f in files:
            f.write_text("keep me", "utf-8")
        for p in (photos, mixed):
            self.aged_tree(p)
        for f in files:
            age(f)
        try:
            self.sweep()
            self.assertTrue((photos / "img.jpg").exists())
            self.assertTrue((mixed / "todo.txt").exists() and (mixed / "v1" / "index.html").exists())
            for f in files:
                self.assertTrue(f.exists(), f.name)
        finally:
            for p in (photos, mixed):
                store._rmtree(p)
            for f in files:
                f.unlink(missing_ok=True)

    @unittest.skipUnless(os.name == "nt", "a junction is Windows'")
    def test_a_junction_in_the_data_folder_is_not_followed(self):
        import subprocess
        outside = Path(tempfile.mkdtemp(prefix="ha-outside-"))
        (outside / "precious.txt").write_text("precious", "utf-8")
        self.aged_tree(outside)
        j = store.root() / "linked-abc123"
        subprocess.run(["cmd", "/c", "mklink", "/J", str(j), str(outside)], check=True, capture_output=True)
        try:
            self.sweep()
            self.assertTrue(os.path.lexists(j))
            self.assertTrue((outside / "precious.txt").exists())
        finally:
            os.rmdir(j)  # the junction only
            store._rmtree(outside)

    def test_a_folder_that_lost_its_meta_json_gets_it_back(self):
        a = store.publish(html="<p>a</p>", title="Lost meta")["id"]
        b = store.publish(html="<p>b</p>", title="Lost both")["id"]
        store.publish(html="<p>b2</p>", aid=b)
        store.sample_grant(a, True)
        store.upload_add(a, "notes.txt", "aGk=")
        da, db = store._dir(a), store._dir(b)
        (da / "meta.json").unlink()
        (db / "meta.json").unlink()
        (db / "meta.json.bak").unlink()
        for d in (da, db):
            self.aged_tree(d)
        with self.assertLogs(store.logger, "WARNING"):
            self.sweep()
        self.assertEqual(store.get_meta(a)["title"], "Lost meta")  # from its copy
        self.assertEqual([v["n"] for v in store.get_meta(b)["versions"]], [1, 2])  # made again from its folders
        self.assertTrue((db / "v2" / "index.html").exists())

    def test_a_meta_read_from_its_copy_decides_nothing(self):
        aid = store.publish(html="<p>1</p>", title="B")["id"]
        store.publish(html="<p>2</p>", aid=aid)
        d = store._dir(aid)
        stale = json.loads((d / "meta.json").read_text("utf-8"))
        stale["versions"] = stale["versions"][:1]
        (d / "meta.json.bak").write_text(json.dumps(stale), "utf-8")  # a copy older than the file
        (d / "meta.json").write_text("{cut sho", "utf-8")
        self.aged_tree(d)
        with self.assertLogs(store.logger, "WARNING"):
            self.sweep(now=time.time() + 7200)
        self.assertTrue((d / "v2" / "index.html").exists())
        self.assertEqual((d / "meta.json").read_text("utf-8"), "{cut sho")  # not written back from the copy
        store._rmtree(d)  # (no warnings from it in later tests)

    def test_every_meta_write_refreshes_its_copy(self):
        aid = store.publish(html="<p>1</p>", title="C")["id"]
        store.publish(html="<p>2</p>", aid=aid)
        store.update_meta(aid, title="C2")
        bak = json.loads((store._dir(aid) / "meta.json.bak").read_text("utf-8"))
        self.assertEqual(([v["n"] for v in bak["versions"]], bak["title"]), ([1, 2], "C2"))
        store.comment_add(aid, "one")
        store.comment_add(aid, "two")
        self.assertEqual(len(json.loads((store._dir(aid) / "comments.json.bak").read_text("utf-8"))), 2)

    def test_a_version_newer_than_meta_names_is_taken_back_not_deleted(self):
        aid = store.publish(html="<p>1</p>", title="N")["id"]
        store.publish(html="<p>2</p>", aid=aid)
        d = store._dir(aid)
        m = store.get_meta(aid)
        m["versions"] = m["versions"][:1]  # a meta.json write that was lost
        store._write_json(d / "meta.json", m)
        unfinished = d / "v3"  # no entry file, touched 2 days ago: never listed, not yet deleted
        unfinished.mkdir()
        self.aged_tree(d)
        age(unfinished, time.time() - 2 * 86400)
        with self.assertLogs(store.logger, "WARNING"):
            self.sweep()
        self.assertEqual([v["n"] for v in store.get_meta(aid)["versions"]], [1, 2])
        self.assertTrue((d / "v2" / "index.html").exists())
        self.assertTrue(unfinished.exists())

    def test_an_unfinished_version_goes_only_once_long_dead(self):
        aid = store.publish(html="<p>1</p>", title="U")["id"]
        store.publish(html="<p>2</p>", aid=aid)
        d = store._dir(aid)
        dead, young, touched = d / "v3", d / "v4", d / "v5"  # none has index.html: publishes that died
        for v in (dead, young, touched):
            (v / "css").mkdir(parents=True)
            (v / "css" / "a.css").write_text("x", "utf-8")
        self.aged_tree(d)
        for p in (young / "css" / "a.css", young / "css", young):
            age(p, time.time() - 6 * 86400)  # under DEAD_VERSION_AGE
        age(touched / "css" / "a.css", time.time() - 3600 * 2)  # an old folder, a file in it recently written
        with self.assertLogs(store.logger, "WARNING"):
            out = self.sweep()
        self.assertEqual(out.get("dead"), 1)
        self.assertFalse(dead.exists())
        self.assertTrue((young / "css" / "a.css").exists())
        self.assertTrue((touched / "css" / "a.css").exists())
        self.assertEqual([v["n"] for v in store.get_meta(aid)["versions"]], [1, 2])
        store._rmtree(d)

    def test_an_unfinished_version_stays_on_a_copy_or_a_changed_meta(self):
        aid = store.publish(html="<p>1</p>", title="F")["id"]
        d = store._dir(aid)
        dead = d / "v2"
        dead.mkdir()
        (dead / "half.js").write_text("x", "utf-8")
        self.aged_tree(d)
        real = store._youngest_age

        def meta_written_meanwhile(top, now):  # another process writes meta.json while the sweep looks
            store.update_meta(aid, title="F2")
            return real(top, now)
        with mock.patch.object(store, "_youngest_age", side_effect=meta_written_meanwhile):
            self.sweep()
        self.assertTrue((dead / "half.js").exists())
        good = (d / "meta.json").read_text("utf-8")
        (d / "meta.json").write_text("{cut sho", "utf-8")  # read from its copy now: nothing is decided
        self.aged_tree(d)
        with self.assertLogs(store.logger, "WARNING"):
            self.sweep()
        self.assertTrue((dead / "half.js").exists())
        (d / "meta.json").write_text(good, "utf-8")
        self.aged_tree(d)
        with self.assertLogs(store.logger, "WARNING"):
            self.sweep()
        self.assertFalse(dead.exists())  # read whole and unchanged: it goes
        store._rmtree(d)

    def test_a_publish_in_another_process_during_the_sweep_is_kept(self):
        aid = store.publish(html="<p>1</p>", title="R")["id"]
        store.publish(html="<p>2</p>", aid=aid)
        meta_p = store._dir(aid) / "meta.json"
        real = store.read_json_from
        fired = []

        def other_process_publishes(p, text=None):
            got = real(p, text)
            if Path(p) == meta_p and not fired:
                fired.append(1)  # after the sweep's read: a publish (v3) that prunes v1
                with mock.patch.object(store, "max_versions", return_value=2):
                    store.publish(html="<p>3</p>", aid=aid)
            return got
        with mock.patch.object(store, "read_json_from", side_effect=other_process_publishes):
            self.sweep()
        self.assertTrue(fired)
        self.assertEqual([v["n"] for v in store.get_meta(aid)["versions"]], [2, 3])
        self.sweep(now=time.time() + 7200)
        self.assertEqual([v["n"] for v in store.get_meta(aid)["versions"]], [2, 3])
        self.assertTrue((store._dir(aid) / "v3" / "index.html").exists())


class IntroducedTests(unittest.TestCase):
    def test_only_versions_meta_names_count(self):
        aid = store.publish(title="I", files={"index.html": "<p>i</p>", "a.txt": "same"})["id"]
        for _ in range(2):
            store.publish(aid=aid, base=True, files={"index.html": f"<p>{time.time()}</p>"})
        self.assertEqual(store.introduced(aid, "a.txt", 3), 1)
        m = store.get_meta(aid)
        m["versions"] = [v for v in m["versions"] if v["n"] != 2]  # pruned, its folder not gone yet
        store._write_json(store._dir(aid) / "meta.json", m)
        self.assertEqual(store.introduced(aid, "a.txt", 3), 3)
        self.assertIsNone(store.introduced(aid, "a.txt", 2))


class RetentionTests(unittest.TestCase):
    def test_the_newest_are_kept_numbers_never_reused(self):
        with mock.patch.object(store, "max_versions", return_value=3):
            aid = store.publish(html="<p>1</p>", title="r")["id"]
            store.preview_set(aid, PNG)
            for i in range(2, 7):
                store.publish(aid=aid, html=f"<p>{i}</p>")
            m = store.get_meta(aid)
            self.assertEqual([v["n"] for v in m["versions"]], [4, 5, 6])
            d = store._dir(aid)
            self.assertEqual(sorted(p.name for p in d.iterdir() if p.name.startswith("v")), ["v4", "v5", "v6"])
            self.assertFalse((d / "previews" / "v1.png").exists())
            self.assertEqual(store.publish(aid=aid, html="<p>7</p>")["versions"][-1]["n"], 7)
            with self.assertRaises(store.NotFound) as cm:
                store.version_dir(aid, 2)
            self.assertIn("no longer kept", str(cm.exception))
            with self.assertRaises(api.ApiError) as ae:
                api.handle("GET", f"artifacts/{aid}/html", {"v": "2"}, None)
            self.assertEqual(ae.exception.status, 404)
            self.assertEqual([v["n"] for v in api.handle("POST", f"artifacts/{aid}/op", {}, {"op": "history.list", "args": {}})["versions"]],
                             [7, 6, 5])
            r = json.loads(load_plugin()._read({"id": aid, "version": 2}))
            self.assertFalse(r.get("ok", True))
            self.assertIn("no longer kept", r["error"])

    def test_a_version_an_open_comment_was_made_on_stays(self):
        with mock.patch.object(store, "max_versions", return_value=2):
            aid = store.publish(html="<p>1</p>", title="c")["id"]
            store.publish(aid=aid, html="<p>2</p>")
            c = store.comment_add(aid, "about v2")
            for i in range(3, 6):
                store.publish(aid=aid, html=f"<p>{i}</p>")
            self.assertEqual([v["n"] for v in store.get_meta(aid)["versions"]], [2, 4, 5])
            store.comment_resolve(aid, c["id"])
            store.publish(aid=aid, html="<p>6</p>")
            self.assertEqual([v["n"] for v in store.get_meta(aid)["versions"]], [5, 6])

    def test_zero_keeps_all_and_the_setting_is_read(self):
        with mock.patch.object(store, "max_versions", return_value=0):
            aid = store.publish(html="<p>1</p>", title="z")["id"]
            for i in range(40):
                store.publish(aid=aid, html=f"<p>{i}</p>")
            self.assertEqual(len(store.get_meta(aid)["versions"]), 41)
        try:
            store.set_config_getter(lambda key: {"max_versions": "5"}.get(key))
            self.assertEqual(store.max_versions(), 5)
            store.set_config_getter(lambda key: None)
            self.assertEqual(store.max_versions(), store.MAX_VERSIONS)
        finally:
            store.set_config_getter(None)


class LiveHistoryBoundsTests(unittest.TestCase):
    def test_sheet_and_board_histories_are_bounded(self):
        sid = store.publish(type="sheet", title="s", files={"sheet.json": {"sheets": [{"name": "A", "rows": [[1]]}]}})["id"]
        bid = store.publish(type="board", title="b", files={"board.json": {"items": [{"id": "a", "type": "box", "text": "x"}]}})["id"]
        with mock.patch.object(sheets, "MAX_SNAPS", 5), mock.patch.object(boards, "MAX_SNAPS", 5):
            for i in range(12):
                by = "user" if i % 2 else "hermes"
                sheets.apply(sid, [{"op": "set", "range": "A1", "values": [[i]]}], by=by, base_rev=sheets.read(sid)["rev"])
                boards.apply(bid, [{"op": "set", "id": "a", "text": str(i)}], by=by, base_rev=boards.read(bid)["rev"])
            self.assertLessEqual(len(sheets.history(sid)["snaps"]), 5)
            self.assertLessEqual(len(boards.history(bid)["snaps"]), 5)


class MemoryBoundsTests(unittest.TestCase):
    """What a process keeps in memory per artifact is bounded, and an artifact deleted for good leaves it."""

    KINDS = {
        "doc": (docs, lambda: store.publish(type="doc", title="d", files={"doc.md": "# D\n\nx"})["id"],
                lambda aid: docs._state_path(aid), lambda: docs._STATES),
        "sheet": (sheets, lambda: store.publish(type="sheet", title="s", files={"sheet.json": {"sheets": [{"name": "A", "rows": [[1]]}]}})["id"],
                  lambda aid: aid, lambda: sheets._CACHE),
        "board": (boards, lambda: store.publish(type="board", title="b", files={"board.json": {"items": [{"id": "a", "type": "box", "text": "x"}]}})["id"],
                  lambda aid: aid, lambda: boards._CACHE),
    }

    def test_live_state_caches_are_bounded_least_recently_used_first(self):
        for kind, (mod, make, key, cache) in self.KINDS.items():
            with self.subTest(kind=kind), mock.patch.object(store, "STATES_KEPT", 4):
                cache().clear()
                ids = [make() for _ in range(4)]
                for aid in ids:
                    mod.load(aid)
                mod.load(ids[0])  # used again: the least recently used is now ids[1]
                newer = make()
                mod.load(newer)
                self.assertEqual(len(cache()), 4)
                self.assertNotIn(key(ids[1]), cache())
                self.assertIn(key(ids[0]), cache())
                self.assertIn(key(newer), cache())
                mod.load(ids[1])  # dropped from memory only: read again from its file
                k = key(newer)
                store.trash_delete(store.delete(newer).name)  # deleted for good: forget() drops it
                self.assertNotIn(k, cache())

    def test_page_report_write_times_are_bounded(self):
        t = time.time()
        diagnostics._LAST.update({f"gone-{i}": t - 60 for i in range(500)})
        diagnostics._LAST["recent"] = t - 0.2  # within WRITE_EVERY_S: still throttles that artifact's next write
        diagnostics.flush("now", now=t)
        self.assertLessEqual(len(diagnostics._LAST), diagnostics.LAST_KEPT)
        self.assertIn("recent", diagnostics._LAST)
        self.assertIn("now", diagnostics._LAST)
        for k in ("recent", "now"):
            diagnostics._LAST.pop(k, None)

    def test_the_gallery_drops_counts_of_artifacts_gone_elsewhere(self):
        aid = store.publish(html="<p>c</p>", title="counted")["id"]
        store.comment_add(aid, "open")
        many = len(os.listdir(store.root())) + 100  # past the slack the gallery allows, whatever earlier tests made
        gone = {store.root() / f"elsewhere-{i:05d}" / "comments.json": ((1, 1, 1), 1) for i in range(many)}
        store._OPEN_COUNTS.update(gone)
        self.assertIn(aid, [m["id"] for m in store.list_all()])
        self.assertFalse(any(k in store._OPEN_COUNTS for k in gone))
        self.assertIn(store._dir(aid) / "comments.json", store._OPEN_COUNTS)


if __name__ == "__main__":
    unittest.main()
