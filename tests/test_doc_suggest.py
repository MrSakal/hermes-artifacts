"""A suggestion in a doc: accepting it never loses or overwrites words written since it was made (docs.py)."""

import os
import sys
import tempfile
import _tmp  # noqa: F401  (this run's temporary files go in one folder, removed at exit)
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "plugin"))
os.environ.setdefault("HERMES_ARTIFACTS_DIR", tempfile.mkdtemp(prefix="hermes-artifacts-test-"))

from hermes_artifacts import docs, store  # noqa: E402


class SuggestionTests(unittest.TestCase):
    def setUp(self):
        self.aid = store.publish(title="S", type="doc", files={"doc.md": "# Title\n\none two three four five\n\nlast words"})["id"]
        self.title, self.words, self.last = [b["id"] for b in docs.read(self.aid)["blocks"]]

    def suggest(self, **op):
        return docs.suggest(self.aid, [op], by="hermes")["suggestions"][0]

    def write(self, **op):
        return docs.apply(self.aid, [op], by="user")

    def texts(self):
        return [b["md"] for b in docs.read(self.aid)["blocks"]]

    def open(self):
        return [s["id"] for s in docs.read(self.aid).get("suggestions", [])]

    def edit(self, *ops, base_rev=None):
        return docs.apply(self.aid, list(ops), by="hermes", base_rev=base_rev)

    def test_hermes_takes_back_its_own_suggestion_and_no_one_elses(self):
        sid = self.suggest(op="delete", block=self.words)
        theirs = docs.suggest(self.aid, [{"op": "delete", "block": self.last}], by="user")["suggestions"][0]
        self.edit({"op": "withdraw", "suggestion": sid})
        self.assertEqual(self.open(), [theirs])
        with self.assertRaises(docs.DocError):
            self.edit({"op": "withdraw", "suggestion": theirs})

    def test_hermes_changes_words_of_a_block_the_user_goes_on_writing(self):
        self.write(op="replace", block=self.words, md="one two three four five, {{date:2026-01-01}} user's")
        self.edit({"op": "replace", "block": self.words, "old": "2026-01-01", "new": "2026-02-02"}, {"op": "replace", "block": self.words, "old": "two", "new": "2"})
        self.assertEqual(self.texts()[1], "one 2 three four five, {{date:2026-02-02}} user's")
        for old in ("two", "e", "", None):  # gone, several, none
            with self.assertRaises(docs.DocError) as refused:
                self.edit({"op": "replace", "block": self.words, "old": old, "new": "x"})
            self.assertEqual(refused.exception.code, "invalid")
        docs.suggest(self.aid, [{"op": "replace", "block": self.words, "old": "one", "new": "1"}], by="hermes")
        self.assertTrue(docs.read(self.aid)["suggestions"][0]["md"].startswith("1 2 three"))

    def test_hermes_writes_one_cell(self):
        self.write(op="replace", block=self.words, md="| []{.col-90} A | B |\n|---|:-:|\n| `x|y` | 1 |\n| a\\|b |")
        rev = docs.read(self.aid)["rev"]
        self.edit({"op": "replace", "block": self.words, "cell": [0, 0], "md": "Head"}, {"op": "replace", "block": self.words, "cell": [1, 1], "md": "p|q\nr"},
                  {"op": "replace", "block": self.words, "cell": [2, 1], "md": "2"}, base_rev=rev)
        self.assertEqual(self.texts()[1], "| []{.col-90} Head | B |\n|---|:-:|\n| `x|y` | p\\|q r |\n| a\\|b | 2 |")
        for cell, code in (([3, 0], "absent"), ([0, 2], "absent"), ([1], "invalid"), ("a", "invalid")):
            with self.assertRaises(docs.DocError) as refused:
                self.edit({"op": "replace", "block": self.words, "cell": cell, "md": "z"}, base_rev=rev + 1)
            self.assertEqual(refused.exception.code, code)

    def test_accepting_keeps_words_written_elsewhere_in_the_block(self):
        sid = self.suggest(op="replace", block=self.words, md="ONE two three four five")
        self.write(op="replace", block=self.words, md="one two three four five six")
        docs.decide(self.aid, sid, "accept")
        self.assertEqual(self.texts()[1], "ONE two three four five six")
        self.assertEqual(self.open(), [])

    def test_accepting_over_a_newer_wording_is_refused_and_the_suggestion_stays(self):
        for op in ({"op": "replace", "md": "one 2 three four five"}, {"op": "delete"}):
            sid = self.suggest(block=self.words, **op)
            self.write(op="replace", block=self.words, md="one TWO three four five")
            with self.assertRaises(docs.DocError) as refused:
                docs.decide(self.aid, sid, "accept")
            self.assertEqual(refused.exception.code, "conflict")
            self.assertEqual(self.texts()[1], "one TWO three four five")
            self.assertEqual(self.open(), [sid])
            docs.decide(self.aid, sid, "reject")
            self.write(op="replace", block=self.words, md="one two three four five")

    def test_a_suggestion_made_again_is_on_the_text_as_it_is_then(self):
        self.suggest(op="replace", block=self.words, md="one 2 three four five")
        self.write(op="replace", block=self.words, md="one TWO three four five")
        sid = self.suggest(op="replace", block=self.words, md="one 2 three four five")
        docs.decide(self.aid, sid, "accept")
        self.assertEqual(self.texts()[1], "one 2 three four five")

    def test_the_page_types_on_in_its_own_suggestion(self):
        def mine(**op):
            return docs.suggest(self.aid, [op], by="user")["suggestions"][0]
        line = mine(op="insert", after=self.last, md="new", key="line-1")
        self.assertEqual(mine(op="insert", after=self.last, md="new line", key="line-1"), line)
        self.assertNotEqual(mine(op="insert", after=self.last, md="another", key="line-2"), line)
        typed = mine(op="replace", block=self.words, md="one two three four five six")
        self.edit({"op": "replace", "block": self.words, "old": "one", "new": "1"})
        self.assertEqual(mine(op="replace", block=self.words, md="one two three four five seven", was="one two three four five"), typed)
        docs.decide(self.aid, typed, "accept")
        docs.decide(self.aid, line, "accept")
        self.assertEqual(self.texts()[1:4], ["1 two three four five seven", "last words", "new line"])
        again = mine(op="replace", block=self.last, md="last")
        self.assertEqual(mine(op="delete", block=self.last), again)  # one open proposal per block and author
        self.assertEqual([s["kind"] for s in docs.read(self.aid)["suggestions"] if s["id"] == again], ["delete"])

    def test_a_failed_accept_keeps_the_suggestion(self):
        sid = self.suggest(op="delete", block=self.last)
        for block in (self.title, self.words):
            self.write(op="delete", block=block)
        with self.assertRaises(docs.DocError):
            docs.decide(self.aid, sid, "accept")  # a tab keeps one block
        self.assertEqual(self.open(), [sid])

    def test_a_new_block_suggested_after_a_removed_one_keeps_its_place(self):
        sid = self.suggest(op="insert", after=self.words, md="new")
        self.write(op="delete", block=self.words)
        docs.decide(self.aid, sid, "accept")
        self.assertEqual(self.texts(), ["# Title", "new", "last words"])

    def test_a_suggestion_on_a_removed_block_is_not_listed_and_is_back_with_it(self):
        sid = self.suggest(op="replace", block=self.words, md="other")
        self.write(op="delete", block=self.words)
        self.assertEqual(self.open(), [])
        self.write(op="insert", after=self.title, md="one two three four five", id=self.words)  # the delete undone
        self.assertEqual(self.open(), [sid])

    def test_a_move_is_suggested_and_accepted(self):
        sid = self.suggest(op="move", block=self.last, after=None)
        self.assertEqual(self.texts()[-1], "last words")
        self.assertEqual(docs.read(self.aid)["suggestions"][0]["after"], None)
        docs.decide(self.aid, sid, "accept")
        self.assertEqual(self.texts()[0], "last words")

    def test_a_rejected_suggestion_is_a_new_rev(self):
        sid = self.suggest(op="delete", block=self.last)
        before = docs.read(self.aid)["rev"]
        self.assertGreater(docs.decide(self.aid, sid, "reject")["rev"], before)


if __name__ == "__main__":
    unittest.main()
