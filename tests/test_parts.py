"""Parts of files, for the agent: ha_publish's edits (one exact place each, all or nothing, on top of what others
changed), ha_read's parts and search, and the Versions list, told from what each publish stored."""

import base64
import json
import os
import sys
import tempfile
import _tmp  # noqa: F401  (this run's temporary files go in one folder, removed at exit)
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "plugin"))
sys.path.insert(0, str(Path(__file__).resolve().parent))
os.environ.setdefault("HERMES_ARTIFACTS_DIR", tempfile.mkdtemp(prefix="hermes-artifacts-test-"))

from hermes_artifacts import diagnostics, history, parts, store  # noqa: E402
from test_guards import _Base, chat  # noqa: E402

PAGE = "<h1>Plan</h1>\n<p>one</p>\n<p>two</p>\n<footer>end</footer>\n"
PICTURE = "data:image/png;base64," + base64.b64encode(bytes(range(256)) * 4).decode()


class _Parts(_Base):
    def text(self, aid, rel="index.html", n=None):
        return store.read_file(aid, rel, n).decode("utf-8")

    def edit(self, kw, aid, *edits, **more):
        return self.pub(kw, id=aid, edits=[dict(zip(("path", "old", "new"), e)) for e in edits], **more)

    def read(self, kw, aid, **args):
        return json.loads(self.p._read({"id": aid, **args}, **kw))

    def page(self, kw, body=PAGE, **files):
        return self.pub(kw, type="page", title="P", files={"index.html": body, **files})["id"]


class EditTests(_Parts):
    def test_several_edits_make_one_version_and_leave_the_rest(self):
        kw = chat()
        aid = self.page(kw, **{"app.js": "let a = 1\n", "style.css": "a{}"})
        r = self.edit(kw, aid, ("index.html", "<p>one</p>", "<p>1</p>"), ("index.html", "<p>1</p>\n", "<p>1</p>\n<p>1b</p>\n"),
                      ("app.js", "a = 1", "a = 2"))
        self.assertTrue(r["ok"], r)
        self.assertEqual(r["version"], 2)
        self.assertNotIn("note", r)
        self.assertEqual(self.text(aid), PAGE.replace("<p>one</p>\n", "<p>1</p>\n<p>1b</p>\n"))
        self.assertEqual((self.text(aid, "app.js"), self.text(aid, "style.css")), ("let a = 2\n", "a{}"))
        self.assertTrue(self.pub(kw, id=aid, base=True, files={"index.html": "x"})["ok"])  # it knows the file whole

    def test_every_file_type_takes_edits(self):
        entries = {"design-system": ({"design-system.json": {"title": "Kiln", "namespace": "Kiln"}, "README.md": "# Kiln\n\nWarm."},
                                     "README.md", "Warm.", "Cool."),
                   "design": ({"canvas.json": {"v": 3, "boards": {}, "order": []}, "Main.dc.html": "<p>a</p>"}, "Main.dc.html", "a<", "b<"),
                   "slides": ({"deck.json": {"order": ["a"], "slides": [{"id": "a", "layout": "title", "title": "A"}]}},
                              "deck.json", '"title": "A"', '"title": "B"'),
                   "dashboard": ({"dashboard.json": {"title": "D", "layout": []}}, "dashboard.json", '"D"', '"E"'),
                   "motion": ({"modules/scenes.json": {"v": 1, "scenes": []}, "modules/base.css": "a{}"}, "modules/base.css", "a{", "b{"),
                   "model": ({"model.json": {"parts": [{"id": "b", "kind": "box", "size": [1, 2, 3]}]}}, "model.json", '"b"', '"c"')}
        for kind, (files, rel, old, new) in entries.items():
            with self.subTest(kind=kind):
                kw = chat()
                self.guide(kw, kind)
                aid = self.pub(kw, type=kind, title="T", files=files)["id"]
                r = self.edit(kw, aid, (rel, old, new))
                self.assertTrue(r["ok"], r)
                self.assertIn(new, self.text(aid, rel))

    def test_a_refused_edit_says_which_why_and_shows_the_place(self):
        kw = chat()
        aid = self.page(kw)
        r = self.refused(self.edit(kw, aid, ("index.html", "<h1>Plan", "<h1>Map"), ("index.html", "<p>two</b>", "x")), "edit_failed")
        self.assertIn("edit 2 of 2: its old text is not in the file. No edit was made", r["error"])
        self.assertEqual((r["edit"], r["path"]), (2, "index.html"))
        self.assertIn("<p>two</p>", r["near"][0]["text"])
        r = self.refused(self.edit(kw, aid, ("index.html", "<p>", "<b>")), "edit_failed")
        self.assertIn("more than once", r["error"])
        self.assertEqual([place["line"] for place in r["near"]], [1, 1])
        self.assertEqual(self.text(aid), PAGE)  # all or nothing: the first edit of the first call was not made
        self.assertEqual(len(store.get_meta(aid)["versions"]), 1)
        overlapping = self.page(kw, "aaa")
        self.refused(self.edit(kw, overlapping, ("index.html", "aa", "b")), "edit_failed")

    def test_what_is_no_edit_is_refused(self):
        kw = chat()
        aid = self.page(kw, **{"x.bin": {"base64": "/w=="}})
        for edits in ([("index.html", "", "x")], [("index.html", "one", "one")], [("index.html", "one", None)], [("../meta.json", "a", "b")],
                      [("nope.html", "a", "b")], [("x.bin", "a", "b")], [("index.html", "one", "1")] * (parts.EDITS_MAX + 1)):
            with self.subTest(edits=edits[0]):
                self.assertFalse(self.edit(kw, aid, *edits)["ok"])
        self.assertFalse(self.pub(kw, id=aid, edits="one")["ok"])
        self.assertFalse(self.edit(kw, aid, ("index.html", "one", "1"), html="<p>x</p>")["ok"])
        self.assertFalse(self.edit(kw, aid, ("index.html", "one", "1"), files={"./index.html": "x"})["ok"])
        self.assertEqual(self.edit(kw, "no-such-page", ("index.html", "one", "1"))["code"], "not_found")
        self.assertFalse(self.pub(kw, type="page", edits=[{"path": "index.html", "old": "a", "new": "b"}])["ok"])
        self.assertEqual(len(store.get_meta(aid)["versions"]), 1)

    def test_the_edited_version_is_checked_as_any_publish(self):
        kw = chat()
        self.guide(kw, "slides")
        aid = self.pub(kw, type="slides", title="D", files={"deck.json": {"order": []}})["id"]
        self.assertEqual(self.edit(kw, aid, ("deck.json", "[]", "["))["code"], "bad_json")
        self.guide(kw, "dashboard")
        dash = self.pub(kw, type="dashboard", title="D", files={"dashboard.json": {"title": "D", "datasets": {}}})["id"]
        query = '"datasets": {"q": {"live": {"tool": "mcp__db__run", "args": {"sql": "DROP TABLE a"}}}}'
        whole = self.pub(kw, id=dash, base=True, files={"dashboard.json": '{"title": "D", ' + query + "}"})
        self.assertEqual(self.edit(kw, dash, ("dashboard.json", '"datasets": {}', query)).get("code"), whole.get("code"))

    def test_the_persons_edit_beside_it_stays_and_is_told(self):
        kw = chat()
        aid = self.page(kw)
        store.publish(aid=aid, base=True, files={"index.html": PAGE.replace("two", "THEIRS")}, by="user")
        r = self.edit(kw, aid, ("index.html", "one", "mine"))
        self.assertTrue(r["ok"], r)
        self.assertIn("Edits made on v2 (by the user, in the page)", r["note"])
        self.assertEqual(self.text(aid), PAGE.replace("one", "mine").replace("two", "THEIRS"))
        # It has not seen THEIRS: the whole file from it is still refused, after a restart too.
        self.p._SEEN.clear()
        r = self.refused(self.pub(kw, id=aid, base=True, files={"index.html": PAGE}), "stale_version")
        self.assertIn("THEIRS", r["live"]["content"]["index.html"])

    def test_text_the_person_changed_is_not_written_over(self):
        kw = chat()
        aid = self.page(kw)
        store.publish(aid=aid, base=True, files={"index.html": PAGE.replace("<p>one</p>", "<p>one, theirs</p>")}, by="user")
        r = self.refused(self.edit(kw, aid, ("index.html", "<p>one</p>", "<p>mine</p>")), "edit_failed")
        self.assertIn("someone changed its old text since you read the file", r["error"])
        self.assertIn("one, theirs", r["near"][0]["text"])
        # Two such places when it read the file, one now: which it meant is not known.
        twice = self.page(kw, "<i>a</i>\n<i>a</i>\n")
        store.publish(aid=twice, base=True, files={"index.html": "<b>b</b>\n<i>a</i>\n"}, by="user")
        self.refused(self.edit(kw, twice, ("index.html", "<i>a</i>", "<i>c</i>")), "edit_failed")

    def test_a_save_between_the_check_and_the_write_is_kept(self):
        kw = chat()
        aid = self.page(kw)
        publish, saved = self.p.store.publish, []

        def with_a_save_before(**args):
            if not saved:
                saved.append(publish(aid=aid, base=True, files={"index.html": PAGE.replace("two", "THEIRS")}, by="user"))
            return publish(**args)
        with mock.patch.object(self.p.store, "publish", with_a_save_before):
            r = self.edit(kw, aid, ("index.html", "one", "mine"))
        self.assertEqual(r.get("version"), 3, r)
        self.assertEqual(self.text(aid), PAGE.replace("one", "mine").replace("two", "THEIRS"))

    def test_new_files_come_with_edits_and_their_guard_stays(self):
        kw = chat()
        self.guide(kw, "slides")
        slide = {"id": "a", "layout": "title", "title": "A"}
        aid = self.pub(kw, type="slides", title="D", files={"deck.json": {"order": ["a", "b"], "slides": [slide]}})["id"]
        r = self.edit(kw, aid, ("deck.json", '"slides": [', '"slides": [{"id": "b", "layout": "image", "image": "img/x.svg"},'),
                      files={"img/x.svg": "<svg/>"})  # how the guide adds a batch of slides
        self.assertTrue(r["ok"], r)
        self.assertEqual([s["id"] for s in json.loads(self.text(aid, "deck.json"))["slides"]], ["b", "a"])
        store.publish(aid=aid, base=True, files={"img/x.svg": "<svg id='t'/>"}, by="user")
        self.refused(self.edit(kw, aid, ("deck.json", '"A"', '"B"'), files={"img/x.svg": "<svg/>"}), "stale_version")

    def test_windows_line_ends_stay(self):
        kw = chat()
        aid = self.page(kw, PAGE.replace("\n", "\r\n"))
        self.assertTrue(self.edit(kw, aid, ("index.html", "<p>one</p>\n<p>two</p>", "<p>1</p>\n<p>2</p>"))["ok"])
        self.assertEqual(self.text(aid), PAGE.replace("one", "1").replace("two", "2").replace("\n", "\r\n"))


class ReadTests(_Parts):
    def test_a_short_file_comes_whole_with_the_sizes(self):
        kw = chat()
        aid = self.page(kw, **{"app.js": "let a"})
        r = self.read(kw, aid)
        self.assertEqual((r["content"], r["files"]), (PAGE, {"app.js": 5, "index.html": len(PAGE)}))
        self.assertNotIn("rest", r)
        self.assertNotIn("files", self.read(kw, aid, path="app.js"))

    def test_a_long_file_is_read_on_to_its_end_and_only_then_seen(self):
        for name, body in (("lines", "".join(f"<p>line {i}</p>\n" for i in range(5000))), ("one long line", "é" * 70_000)):
            with self.subTest(name):
                kw = chat()
                aid = store.publish(title="Long", files={"index.html": body}, by="user")["id"]
                got, ask = "", {}
                while True:
                    r = self.read(kw, aid, **ask)
                    self.assertLessEqual(len(r["content"]), parts.READ_MAX)
                    got += r["content"]
                    if "rest" not in r:
                        break
                    self.refused(self.pub(kw, id=aid, base=True, files={"index.html": "x"}), "stale_version")
                    ask = {"path": "index.html", "lines": r["rest"].split("lines=")[1].split(";")[0]}
                self.assertEqual(got, body)
                self.assertTrue(self.pub(kw, id=aid, base=True, files={"index.html": "x"})["ok"])

    def test_a_line_range(self):
        kw = chat()
        aid = store.publish(title="P", files={"index.html": PAGE}, by="user")["id"]
        r = self.read(kw, aid, lines="2-3")
        self.assertEqual((r["content"], r["lines"]), ("<p>one</p>\n<p>two</p>\n", "2-3 of 5"))
        self.assertEqual(self.read(kw, aid, lines="4")["content"], "<footer>end</footer>\n")
        self.assertEqual(self.read(kw, aid, lines="3-")["content"], "<p>two</p>\n<footer>end</footer>\n")
        for wrong in ("9-12", "3-2", "x", "0"):
            self.assertFalse(self.read(kw, aid, lines=wrong)["ok"], wrong)
        self.refused(self.pub(kw, id=aid, base=True, files={"index.html": "x"}), "stale_version")  # a part is not the file

    def test_search(self):
        kw = chat()
        long_line = "x" * 5000 + "Needle" + "y" * 5000
        aid = self.page(kw, PAGE + "needle\n", **{"min.js": long_line, "p.png": {"base64": "iVBORw=="}})
        r = self.read(kw, aid, search="NEEDLE")
        self.assertEqual((r["found"], [m["path"] for m in r["matches"]]), (2, ["index.html", "min.js"]))
        self.assertEqual(r["matches"][0], {"path": "index.html", "line": 3, "text": "<p>two</p>\n<footer>end</footer>\nneedle\n"})
        self.assertLess(len(r["matches"][1]["text"]), 500)
        self.assertNotIn("content", r)
        self.assertEqual(self.read(kw, aid, search="needle", path="min.js")["found"], 1)
        self.assertEqual(self.read(kw, aid, search="no such")["matches"], [])
        many = self.page(kw, "word\n" * 50_000)
        self.assertLess(len(json.dumps(self.read(kw, many, search="word"))), 12_000)

    def test_pictures_are_left_out_and_can_not_be_lost(self):
        kw = chat()
        body = f'<p>one</p><img src="{PICTURE}"><p>two</p>'
        aid = store.publish(title="Pic", files={"index.html": body}, by="user")["id"]
        read = self.read(kw, aid)["content"]
        self.assertNotIn(PICTURE, read)
        self.assertIn(f"{store.LEFT_OUT}{len(PICTURE.split(',')[1])} characters]", read)
        self.assertEqual(self.pub(kw, id=aid, base=True, files={"index.html": read})["code"], "left_out")
        r = self.refused(self.edit(kw, aid, ("index.html", read[read.index("<img"):], "x")), "edit_failed")
        self.assertIn("a picture ha_read left out", r["error"])
        self.assertTrue(self.edit(kw, aid, ("index.html", "<p>one</p>", "<p>1</p>"))["ok"])
        self.assertEqual(self.text(aid), body.replace("one", "1"))

    def test_stored_data_only_when_asked(self):
        kw = chat()
        aid = self.page(kw)
        self.assertNotIn("storage", self.read(kw, aid))
        store.kv_set(aid, "notes", ["secret plan"])
        self.assertNotIn("secret plan", json.dumps(self.read(kw, aid)))
        self.assertIn("storage=true", self.read(kw, aid)["storage"])
        self.assertEqual(self.read(kw, aid, storage=True)["storage"], {"notes": ["secret plan"]})


class VersionsListTests(_Parts):
    def test_the_list_opens_without_reading_a_version(self):
        aid = store.publish(title="P", files={"index.html": PAGE})["id"]
        store.publish(aid=aid, base=True, files={"index.html": "x", "a.js": "1"})
        history.restore(aid, 1)
        with mock.patch.object(history, "_compared", side_effect=AssertionError("compared again")):
            rows = history.versions(aid)
        self.assertEqual([row["summary"] for row in rows], [
            {"what": "restored", "restored": 1}, {"what": "edited", "things": [{"t": "files", "n": 2, "name": None}]}, {"what": "created"}])
        self.assertEqual([row["changes"] for row in rows], [2, 2, 1])

    def test_an_older_artifact_is_compared_once(self):
        aid = store.publish(title="P", files={"index.html": PAGE})["id"]
        store.publish(aid=aid, base=True, files={"index.html": "x"})
        rows = history.versions(aid)
        for broken in (None, "[]", "{", '{"1": 5, "2": {"base": 7}}'):
            stored = store._dir(aid) / "changes.json"
            stored.unlink()
            if broken is not None:
                stored.write_text(broken, "utf-8")
            self.assertEqual(history.versions(aid), rows, broken)
            with mock.patch.object(history, "_compared", side_effect=AssertionError("compared again")):
                self.assertEqual(history.versions(aid), rows)

    def test_an_edit_undone_again_is_no_row_of_its_own(self):
        aid = store.publish(title="P", files={"index.html": "1"})["id"]
        store.publish(aid=aid, base=True, files={"index.html": "2"})
        for words in ("3", "2"):  # typed, then taken back, in one editing session
            store.publish(aid=aid, base=True, files={"index.html": words}, by="user", edit="e1")
        self.assertEqual([(r["n"], r["by"], r["changes"], r["current"]) for r in history.versions(aid)], [(4, "hermes", 1, True), (1, "hermes", 1, False)])
        self.assertEqual((history.diff(aid, 4)["before"], len(history.diff(aid, 4)["changes"])), (1, 1))
        store.publish(aid=aid, base=True, files={"index.html": "5"}, by="user", edit="e2")
        self.assertEqual([r["n"] for r in history.versions(aid)], [5, 4, 1])

    def test_a_version_whose_one_before_went_is_compared_with_the_next(self):
        aid = store.publish(title="P", files={"index.html": "1", "a.js": "1"})["id"]
        with mock.patch.object(store, "max_versions", return_value=2):
            for n in range(2, 5):
                store.publish(aid=aid, base=True, files={"index.html": str(n)})
        self.assertEqual([(r["n"], r["summary"]["what"], r["changes"]) for r in history.versions(aid)], [(4, "edited", 1), (3, "created", 2)])
        self.assertEqual(sorted(json.loads((store._dir(aid) / "changes.json").read_text("utf-8"))), ["3", "4"])


class FilmCheckTests(_Parts):
    def film(self, stage):
        return {"modules/scenes.json": {"v": 1, "stage": stage, "scenes": [{"id": "pour", "name": "The pour", "dur": 3}]},
                "modules/scene-pour.js": "kit.scene('pour', {render() { nope() }})"}

    def test_a_scene_that_throws_is_told_with_its_name_and_message(self):
        kw = chat()
        self.guide(kw, "motion")
        r = self.pub(kw, type="motion", title="F", files=self.film("rough"))
        self.assertNotIn("next", r)  # a rough cut grows by a scene a publish: checked once, when it is final
        r = self.edit(kw, r["id"], ("modules/scenes.json", '"rough"', '"final"'))
        self.assertEqual(r["next"], self.p.CHECK_NEXT.format(id=r["id"]))
        meta = store.get_meta(r["id"])
        shown = {"version": 2, "viewer": "desktop", "outcome": "ready"}
        diagnostics.record(meta["id"], diagnostics.parse_shown(meta, shown), meta)
        diagnostics.flush(meta["id"])
        check = {"id": meta["id"], "wait": 0}
        self.assertIn(self.p.CHECK_FILM, json.loads(self.p._check(check, **kw))["note"])
        # what the open film logs of such a scene (motion.js initScene, drawScene) comes as the page's console error
        entry = {"k": "console", "m": "scene pour: ReferenceError: nope is not defined", "at": "modules/scene-pour.js:1:32", "n": 1}
        diagnostics.record(meta["id"], diagnostics.parse_diag(meta, {"version": 2, "viewer": "desktop", "entries": [entry]}), meta)
        diagnostics.flush(meta["id"])
        out = json.loads(self.p._check(check, **kw))
        self.assertEqual(out["page"]["errors"], [entry])
        self.assertNotIn(self.p.CHECK_FILM, out["note"])


if __name__ == "__main__":
    unittest.main()
