"""A page's save that meets a version Hermes published meanwhile: no file type loses the person's edit."""

import json
import os
import sys
import tempfile
import _tmp  # noqa: F401  (this run's temporary files go in one folder, removed at exit)
import threading
import time
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "plugin"))
os.environ.setdefault("HERMES_ARTIFACTS_DIR", tempfile.mkdtemp(prefix="hermes-artifacts-test-"))

from hermes_artifacts import api, dsbuild, history, merge, store  # noqa: E402

INDEX = {"v": 3, "title": "DS", "namespace": "DS", "libraries": [], "groups": [], "assetGroups": {}}
COLORS = [{"name": "ink", "value": "#111111"}, {"name": "paper", "value": "#ffffff"}, {"name": "clay", "value": "#aa5533"}]
README = "# DS\n\nFirst rule.\n\nSecond rule.\n"


def op(aid, name, **args):
    return api.handle("POST", f"artifacts/{aid}/op", {}, {"op": name, "args": args})


def tokens(*changes, added=()):
    """tokens.json with (name, field, value) changes, and tokens added at its end."""
    colors = [dict(c) for c in COLORS]
    for name, field, value in changes:
        next(c for c in colors if c["name"] == name)[field] = value
    return json.dumps({"color": {"tokens": colors + list(added)}})


def index(note, **changes):
    return json.dumps({**INDEX, **changes, "lastChange": {"by": "user", "at": "2026-12-25T10:00:00Z", "note": note}})


class SentAgainLaterTests(unittest.TestCase):
    def test_a_save_that_had_landed_is_not_made_again_over_what_came_since(self):
        aid = store.publish(title="DS", type="design-system", files={"design-system.json": INDEX, "tokens.json": tokens(), "README.md": README})["id"]
        mine = {"tokens.json": tokens(("ink", "value", "#222222"))}
        op(aid, "save", base_version=1, files=mine, edit="e1")
        store.publish(aid=aid, base=True, files={"tokens.json": tokens(("ink", "value", "#333333"))}, by="hermes")
        before = len(store.get_meta(aid)["versions"])
        answer = op(aid, "save", base_version=1, files=mine, edit="e1", late=True)
        self.assertEqual((answer["ok"], answer["version"], len(store.get_meta(aid)["versions"])), (True, before, before))

    # A page saved twice; what the host held from before the second save comes after both.
    def deck(self, first, second):
        aid = store.publish(title="Deck", type="slides", files={"deck.json": {"order": ["a"]}, "slides/a.html": "<h1>One</h1>"})["id"]
        self.save(aid, "One", 1, **first)
        self.save(aid, "One two three", 2, **second)
        return aid

    def save(self, aid, words, base, **more):
        return op(aid, "save", base_version=base, files={"slides/a.html": f"<h1>{words}</h1>"}, **{"edit": "e1", **more})

    def words(self, aid, n=None):
        return store.read_file(aid, "slides/a.html", n).decode("utf-8")[4:-5]

    def test_an_older_copy_of_the_same_session_never_goes_over_its_newer_save(self):
        aid = self.deck({"seq": 1}, {"seq": 3})
        for late in (1, 2, 3):
            answer = self.save(aid, "One two", 1, seq=late, late=True)
            self.assertEqual((answer, self.words(aid)), ({"ok": True, "version": 3}, "One two three"))

    def test_a_newer_copy_of_the_same_session_goes_on_top(self):
        aid = self.deck({"seq": 1}, {"seq": 3})
        self.assertTrue(self.save(aid, "One two three four", 1, seq=4, late=True)["ok"])
        self.assertEqual(self.words(aid), "One two three four")
        self.assertEqual(self.save(aid, "One two", 1, seq=2, late=True)["version"], 4)  # the count stays with the session
        self.assertEqual(self.words(aid), "One two three four")

    def test_the_count_outlives_a_save_that_says_none(self):
        aid = self.deck({"seq": 5}, {})
        self.save(aid, "One two", 1, seq=4, late=True)
        self.assertEqual(self.words(aid), "One two three")

    def test_a_copy_that_does_not_say_when_it_is_from_is_kept_beside_what_came_since(self):
        for first, second, late in (({}, {}, {}), ({}, {}, {"seq": 2}), ({}, {"edit": "e2"}, {}), ({}, {"edit": "e2"}, {"seq": True})):
            aid = self.deck(first, second)
            answer = self.save(aid, "One and only here", 1, late=True, **late)
            self.assertEqual(self.words(aid), "One two three", (first, second, late))
            self.assertEqual(self.words(aid, answer["kept"]), "One and only here")
            count = len(store.get_meta(aid)["versions"])
            self.assertTrue(self.save(aid, "One and only here", 1, late=True, **late)["ok"])  # sent once more: it is there
            self.assertEqual((len(store.get_meta(aid)["versions"]), self.words(aid)), (count, "One two three"))

    def test_a_late_copy_does_not_take_the_sessions_own_kept_edit_away(self):
        aid = store.publish(title="Deck", type="slides", files={"deck.json": {"order": ["a"]}, "slides/a.html": "<h1>One</h1>"})["id"]
        store.publish(aid=aid, base=True, files={"slides/a.html": "<h1>Hermes</h1>"})
        kept = self.save(aid, "Mine, the newer", 1)["kept"]
        late = self.save(aid, "Mine", 1, late=True)["kept"]
        self.assertEqual([self.words(aid), self.words(aid, kept), self.words(aid, late)], ["Hermes", "Mine, the newer", "Mine"])


class DesignSystemTests(unittest.TestCase):
    def setUp(self):
        self.aid = store.publish(title="DS", type="design-system", files={
            "design-system.json": INDEX, "tokens.json": tokens(), "README.md": README})["id"]

    def read(self, rel, n=None):
        return store.read_file(self.aid, rel, n).decode("utf-8")

    def values(self, n=None):
        return {t["name"]: t["value"] for t in json.loads(self.read("tokens.json", n))["color"]["tokens"]}

    def hermes(self, **files):
        store.publish(aid=self.aid, base=True, files={"design-system.json": index("by Hermes"), **files})

    def save(self, files, base=1, edit="e1", note="mine"):
        return op(self.aid, "save", base_version=base, files={"design-system.json": index(note), **files}, edit=edit)

    def test_changes_of_both_sides_stay_and_the_generated_files_follow(self):
        self.hermes(**{"tokens.json": tokens(("paper", "value", "#fafafa"), added=[{"name": "moss", "value": "#335533"}])})
        answer = self.save({"tokens.json": tokens(("ink", "value", "#222222"))})
        self.assertTrue(answer["ok"] and answer["merged"], answer)
        self.assertEqual(self.values(), {"ink": "#222222", "paper": "#fafafa", "clay": "#aa5533", "moss": "#335533"})
        for css in (answer["generated"]["tokens.css"], self.read("tokens.css")):
            self.assertIn("--ink: #222222", css)
            self.assertIn("--moss: #335533", css)
        self.assertEqual(json.loads(self.read("design-system.json"))["lastChange"]["note"], "mine")

    def test_the_next_saves_of_the_page_hold_all_of_its_edits_and_put_in_nothing_twice(self):
        self.hermes(**{"tokens.json": tokens(added=[{"name": "moss", "value": "#335533"}])})
        mine = [{"name": "sand", "value": "#ddccaa"}, {"name": "sky", "value": "#88aaff"}]
        self.save({"tokens.json": tokens(added=mine[:1])})
        self.assertTrue(self.save({"tokens.json": tokens(added=mine)})["merged"])
        self.assertEqual(list(self.values()), ["ink", "paper", "clay", "moss", "sand", "sky"])
        self.assertEqual(len(store.get_meta(self.aid)["versions"]), 3)

    def test_the_readme_is_put_together_without_its_generated_part(self):
        self.hermes(**{"README.md": README.replace("First", "Hermes' first"),
                       "tokens.json": tokens(added=[{"name": "moss", "value": "#335533"}])})
        typed = self.read("README.md", 1).replace("Second rule.", "Second rule, half ty")
        self.assertTrue(self.save({"README.md": typed})["merged"])
        readme = self.read("README.md")
        self.assertIn("Hermes' first rule.\n\nSecond rule, half ty\n", readme)
        self.assertEqual(readme.count(dsbuild.README_MARK), 1)

    def test_a_true_clash_keeps_the_edit_as_its_own_version(self):
        self.hermes(**{"tokens.json": tokens(("ink", "value", "#000000"))})
        answer = self.save({"tokens.json": tokens(("ink", "value", "#222222"))})
        self.assertTrue(answer["conflict"], answer)
        self.assertEqual((self.values(answer["kept"])["ink"], self.values()["ink"]), ("#222222", "#000000"))
        self.assertEqual(history.versions(self.aid)[1]["summary"], {"what": "kept"})

    def test_an_index_changed_by_both_keeps_both_changes(self):
        store.publish(aid=self.aid, base=True, files={"design-system.json": index("by Hermes", groups=["Forms"])})
        answer = self.save({"design-system.json": index("mine", assetGroups={"Logos": {"name": "Logos"}})})
        self.assertTrue(answer["ok"], answer)
        stored = json.loads(self.read("design-system.json"))
        self.assertEqual((stored["groups"], list(stored["assetGroups"])), (["Forms"], ["Logos"]))

    def test_a_token_moved_here_and_changed_there_is_not_mixed_with_its_neighbour(self):
        base = [{"name": "a", "value": "1", "usage": ""}, {"name": "b", "value": "2", "usage": ""}]
        mine = [base[1], {**base[0], "value": "9"}]
        theirs = [{**base[0], "usage": "Text"}, base[1]]
        with self.assertRaises(merge.Clash):
            merge.merge_lists(base, mine, theirs)


class OtherTypesTests(unittest.TestCase):
    """Where both sides changed the same file, the edit is kept beside the newest version; else both changes are in it."""

    def check(self, kind, first, theirs, mine, read):
        aid = store.publish(title=kind, type=kind, files=first)["id"]
        store.publish(aid=aid, base=True, files=theirs)
        for edit in ({"edit": "e1"}, {}):  # with an editing session named, and without
            answer = op(aid, "save", base_version=1, files=mine, **edit)
            self.assertTrue(answer["conflict"], answer)
            for rel, content in mine.items():
                self.assertEqual(json.loads(store.read_file(aid, rel, answer["kept"])) if rel.endswith(".json")
                                 else store.read_file(aid, rel, answer["kept"]).decode(), read(content))
            for rel, content in theirs.items():
                self.assertNotEqual(store.read_file(aid, rel), store.read_file(aid, rel, answer["kept"]))
            self.assertIn({"what": "kept"}, [v["summary"] for v in history.versions(aid)])

    def test_design(self):
        board = "<x-dc><div>%s</div></x-dc>"
        canvas = {"v": 1, "boards": {"a.dc.html": {"x": 0, "y": 0, "w": 100, "h": 100}, "b.dc.html": {"x": 200, "y": 0, "w": 100, "h": 100}},
                  "order": ["a.dc.html", "b.dc.html"]}
        first = {"canvas.json": canvas, "a.dc.html": board % "a", "b.dc.html": board % "b"}
        self.check("design", first, {"b.dc.html": board % "Hermes"}, {"b.dc.html": board % "mine"}, lambda text: text)
        # another artboard changed there: both changes are in the newest version
        aid = store.publish(title="design", type="design", files=first)["id"]
        store.publish(aid=aid, base=True, files={"a.dc.html": board % "Hermes"})
        self.assertTrue(op(aid, "save", base_version=1, files={"b.dc.html": board % "mine"}, edit="e1")["merged"])
        self.assertEqual([store.read_file(aid, rel).decode() for rel in ("a.dc.html", "b.dc.html")], [board % "Hermes", board % "mine"])

    def test_a_design_is_put_together_element_by_element(self):
        # Live round 4: Hermes changed another element of the artboard typed in, and the words went to a side version
        def board(title="Title", text="Text <b>bold</b>", box="red", more="", script="1"):
            return (f'<!doctype html><html><body><x-dc>\n<div style="padding: 8px"><h1>{title}</h1>\n<p>{text}</p><br><img src="a>b.png">\n'
                    f'  <div style="background: {box}"></div>{more}</div>\n</x-dc><script type="text/x-dc">if (1 < 2) {{ {script} }}</script></body></html>')
        canvas = {"v": 1, "boards": {"a.dc.html": {"x": 0, "y": 0, "w": 100, "h": 100}, "b.dc.html": {"x": 200, "y": 0, "w": 100, "h": 100}}, "order": ["a.dc.html", "b.dc.html"]}

        def both(theirs, mine):
            aid = store.publish(title="design", type="design", files={"canvas.json": canvas, "a.dc.html": board(), "b.dc.html": board()})["id"]
            store.publish(aid=aid, base=True, files={"a.dc.html": theirs})
            answer = op(aid, "save", base_version=1, files={"a.dc.html": mine}, edit="e1")
            return aid, answer, store.read_file(aid, "a.dc.html").decode()
        for theirs, mine, whole in (
            (board(box="blue"), board(title="Mine"), board(title="Mine", box="blue")),
            (board(more="<p>New</p>"), board(title="Mine", script="2"), board(title="Mine", more="<p>New</p>", script="2")),
            (board(text="Text <b>Hermes</b>"), board(box="mine"), board(text="Text <b>Hermes</b>", box="mine")),
            (board(title="Same"), board(title="Same", box="mine"), board(title="Same", box="mine")),
        ):
            _, answer, stored = both(theirs, mine)
            self.assertTrue(answer.get("merged"), answer)
            self.assertEqual(stored, whole)
        for theirs, mine in ((board(title="Hermes"), board(title="Mine")),  # the same element
                             (board().replace("<h1>", '<h1 class="x">'), board(title="Mine")),
                             (board().replace("<h1>Title</h1>", ""), board(title="Mine")),  # gone there
                             (board(box="blue") + "</p>", board(title="Mine"))):  # tags that do not pair up
            aid, answer, stored = both(theirs, mine)
            self.assertEqual(store.read_file(aid, "a.dc.html", answer["kept"]).decode(), mine)
            self.assertEqual(stored, theirs)
        # typed on after it was put together: the page sends all its edits again, on the version it knows whole
        aid, _, _ = both(board(box="blue"), board(title="Mine"))
        op(aid, "save", base_version=1, files={"a.dc.html": board(title="Mine, on")}, edit="e1")
        self.assertEqual(store.read_file(aid, "a.dc.html").decode(), board(title="Mine, on", box="blue"))
        # a wrapper on each side that would cross: not put together
        crossed = [board().replace("<h1>", "<i><h1>").replace("</p>", "</p></i>", 1), board().replace("<p>", "<u><p>").replace("<br>", "<br></u>")]
        _, answer, _ = both(*crossed)
        self.assertIn("kept", answer)

    def test_model(self):
        def model(size):
            return {"title": "M", "parts": [{"id": "box", "kind": "box", "size": [size, 1, 1]}]}
        self.check("model", {"model.json": model(1)}, {"model.json": model(2)}, {"model.json": json.dumps(model(3))}, json.loads)
        # Hermes brought in a mesh meanwhile: both changes are in the newest version
        aid = store.publish(title="model", type="model", files={"model.json": model(1), "meshes/a.obj": "v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n"})["id"]
        store.publish(aid=aid, base=True, files={"meshes/a.obj": "v 0 0 0\nv 2 0 0\nv 0 2 0\nf 1 2 3\n"})
        self.assertTrue(op(aid, "save", base_version=1, files={"model.json": json.dumps(model(3))}, edit="e1")["merged"])
        self.assertEqual(json.loads(store.read_file(aid, "model.json"))["parts"][0]["size"][0], 3)
        self.assertIn(b"v 2 0 0", store.read_file(aid, "meshes/a.obj"))


class SaveDuringAPublishTests(unittest.TestCase):
    def test_a_save_that_waited_for_a_publish_does_not_write_over_it(self):
        aid = store.publish(title="DS", type="design-system", files={
            "design-system.json": INDEX, "tokens.json": tokens(), "README.md": README})["id"]
        building, answers = threading.Event(), []
        build = store._ds_build

        def slow_build(*args):
            if threading.current_thread() is hermes:
                building.set()
                time.sleep(0.3)
            return build(*args)
        hermes = threading.Thread(target=lambda: store.publish(
            aid=aid, base=True, files={"tokens.json": tokens(("paper", "value", "#fafafa"))}))
        with mock.patch.object(store, "_ds_build", slow_build):
            hermes.start()
            building.wait(5)
            answers.append(op(aid, "save", base_version=1, files={"tokens.json": tokens(("ink", "value", "#222222"))}, edit="e1"))
            hermes.join()
        self.assertTrue(answers[0].get("merged"), answers)
        stored = {t["name"]: t["value"] for t in json.loads(store.read_file(aid, "tokens.json"))["color"]["tokens"]}
        self.assertEqual((stored["ink"], stored["paper"]), ("#222222", "#fafafa"))


if __name__ == "__main__":
    unittest.main()
