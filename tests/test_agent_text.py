"""What the agent is told: the always-on budget of the ha_ tools, the first sentences Hermes' Tool Search lists,
the one check a publish result names, the conduct rule every guide carries, a film's guide for changes."""

import json
import os
import re
import sys
import tempfile
import _tmp  # noqa: F401  (this run's temporary files go in one folder, removed at exit)
import unittest
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "plugin"))
sys.path.insert(0, str(ROOT / "tests"))
os.environ.setdefault("HERMES_ARTIFACTS_DIR", tempfile.mkdtemp(prefix="hermes-artifacts-test-"))

from hermes_artifacts import render, store  # noqa: E402
from test_types import load_plugin  # noqa: E402

# Characters of the ha_ tools' descriptions, and of their whole schemas as compact JSON: every chat may carry
# them. Growing either is a decision: raise the number in the same change, with the reason.
# 2026-12-25: edits (ha_publish), lines, search and storage (ha_read) added ~190 and ~325; each saves a whole file
# sent or read. 2026-12-26: the doc ops only the guide needs left ha_live_edit (-117).
DESCRIPTIONS_MAX = 3600
SCHEMAS_MAX = 7111
# Hermes' Tool Search lists a deferred tool by its description's first sentence, cut at 80 characters
# (tools/tool_search_catalog.py: _SENTENCE_END_RE, CATALOG_SUMMARY_MAX_CHARS).
SENTENCE_END = re.compile(r"(?<!\be\.g)(?<!\bi\.e)(?<!\betc)[.!?](?=\s|$)")
LISTED_MAX = 80


def chat():
    s = "s-" + uuid.uuid4().hex[:10]
    return {"task_id": s, "session_id": s}


class AlwaysOnTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.p = load_plugin()

    def test_the_budget_does_not_grow_unnoticed(self):
        schemas = [schema for _name, schema, _handler, _emoji in self.p.TOOLS]
        self.assertLessEqual(sum(len(s["description"]) for s in schemas), DESCRIPTIONS_MAX)
        self.assertLessEqual(sum(len(json.dumps(s, ensure_ascii=False, separators=(",", ":"))) for s in schemas),
                             SCHEMAS_MAX)

    def test_each_listed_sentence_fits_and_publish_names_every_type(self):
        for name, schema, _handler, _emoji in self.p.TOOLS:
            text = schema["description"]
            end = SENTENCE_END.search(text)
            first = text[:end.end()] if end else text
            self.assertLessEqual(len(first), LISTED_MAX, name)
        publish = next(s["description"] for n, s, _h, _e in self.p.TOOLS if n == "ha_publish")
        first = publish[:SENTENCE_END.search(publish).end()]
        for cue in ("doc", "sheet", "slides", "board", "design", "dashboard", "motion", "3D model", "page", "artifact"):
            self.assertIn(cue, first)


class PublishResultTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.p = load_plugin()

    def publish(self, kw, **args):
        return json.loads(self.p._publish({"open": False, **args}, **kw))

    def test_a_type_whose_page_can_fail_names_the_one_check(self):
        kw = chat()
        self.p._guide({"type": "slides"}, **kw)
        deck = {"deck.json": {"order": ["a"], "slides": [{"id": "a", "layout": "title", "title": "A"}]}}
        r = self.publish(kw, type="slides", title="D", files=deck)
        self.assertEqual(r["next"], self.p.CHECK_NEXT.format(id=r["id"]))
        self.assertIn("ha_check", r["next"])
        self.assertEqual(self.publish(kw, id=r["id"], base=True, files=deck)["next"], r["next"])  # every change

    def test_a_type_the_plugin_draws_from_data_names_none(self):
        kw = chat()
        self.p._guide({"type": "board"}, **kw)
        r = self.publish(kw, type="board", title="B", files={"board.json": {"items": [{"type": "box", "text": "A"}]}})
        self.assertTrue(r["ok"], r)
        self.assertNotIn("next", r)

    def test_every_main_guide_carries_the_conduct_rule(self):
        for kind in store.TYPES:
            with self.subTest(kind=kind):
                out = json.loads(self.p._guide({"type": kind}))
                self.assertEqual(out["conduct"], self.p.CONDUCT_RULE)
                self.assertEqual(out["language"], self.p.LANG_RULE)
        refused = json.loads(self.p._publish({"type": "sheet", "title": "S", "open": False,
                                              "files": {"sheet.json": {"sheets": []}}}, **chat()))
        self.assertEqual((refused["code"], refused["conduct"]), ("guide_first", self.p.CONDUCT_RULE))
        page = json.loads(self.p._publish({"title": "P", "html": "<p>x</p>", "open": False}, **chat()))
        self.assertEqual(page["conduct"], self.p.CONDUCT_RULE)  # the first page's short guide


class GuideTests(unittest.TestCase):
    def test_a_film_that_exists_has_its_own_topic(self):
        main = (render.TYPES_DIR / "motion" / "GUIDE.md").read_text("utf-8")
        changes = (render.TYPES_DIR / "motion" / "guides" / "changes.md").read_text("utf-8")
        self.assertIn("`ha_guide type=motion topic=changes` first", main)
        self.assertIn("Continue the animation", changes)
        for needle in ("topic=hand-edits", "topic=rough", "@t=12.40", "View context"):
            self.assertIn(needle, changes)
            self.assertNotIn(needle, main.split("## Later turns")[1])  # the main guide only names the topic

    def test_the_guides_without_one_have_a_workflow(self):
        for kind in ("board", "model", "sheet", "slides"):
            with self.subTest(kind=kind):
                self.assertIn("## Workflow", (render.TYPES_DIR / kind / "GUIDE.md").read_text("utf-8"))


if __name__ == "__main__":
    unittest.main()
