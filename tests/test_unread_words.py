"""Hermes never removes words of the person's that it has not read: an op that takes more than it names (a tab, a sheet, the
arrows on a box) counts all of it, and one odd entry of a batch never takes the good ones with it."""

import json
import os
import sys
import tempfile
import time
import _tmp  # noqa: F401  (this run's temporary files go in one folder, removed at exit)
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "plugin"))
os.environ.setdefault("HERMES_ARTIFACTS_DIR", tempfile.mkdtemp(prefix="hermes-artifacts-test-"))

from hermes_artifacts import api, boards, docs, sheets, store  # noqa: E402


def refused(test, code, call):
    with test.assertRaises((docs.DocError, sheets.SheetError, boards.BoardError)) as refusal:
        call()
    test.assertEqual(refusal.exception.code, code)
    return refusal.exception


class DocTests(unittest.TestCase):
    def setUp(self):
        self.aid = store.publish(files={"doc.md": "x", "doc.json": json.dumps({"tabs": [{"title": "One", "markdown": "a"}, {"title": "Two", "markdown": "b\n\nc"}]})},
                                 title="D", type="doc")["id"]
        self.tab = self.two()["id"]

    def two(self):
        return docs.load(self.aid)["tabs"][1]

    def hermes(self, *ops, base=None):
        return docs.apply(self.aid, list(ops), by="hermes", tab=self.tab, base_rev=base)

    def test_a_tab_with_words_hermes_has_not_read_stays(self):
        read = self.two()["rev"]
        docs.apply(self.aid, [{"op": "insert", "after": self.two()["blocks"][0]["id"], "md": "THE PERSON'S WORDS"}], by="user", tab=self.tab)
        self.assertIn("base_rev", refused(self, "missing_guard", lambda: self.hermes({"op": "delete_tab"})).message)
        met = refused(self, "conflict", lambda: self.hermes({"op": "delete_tab"}, base=read))
        self.assertIn("THE PERSON'S WORDS", json.dumps(met.extra["current"]))
        self.assertTrue(self.hermes({"op": "delete_tab"}, base=met.extra["rev"])["ok"])  # read now

    def test_a_tab_or_block_with_a_suggestion_hermes_has_not_read_stays(self):
        for op in ({"op": "delete_tab"}, {"op": "delete", "block": self.two()["blocks"][1]["id"]}):
            with self.subTest(op["op"]):
                read = self.two()["rev"]
                docs.suggest(self.aid, [{"op": "replace", "block": self.two()["blocks"][1]["id"], "md": f"MINE {op['op']}"}], by="user", tab=self.tab)
                met = refused(self, "conflict", lambda: self.hermes(op, base=read))
                self.assertIn(f"MINE {op['op']}", met.extra["current"][0]["suggested"])

    def test_no_open_suggestion_is_pushed_out(self):
        docs.apply(self.aid, [{"op": "insert", "after": None, "md": "\n\n".join(f"p{i}" for i in range(320))}], by="user", tab=self.tab)
        blocks = [b["id"] for b in self.two()["blocks"]]
        suggest = lambda ids, by: docs.suggest(self.aid, [{"op": "replace", "block": b, "md": by} for b in ids], by=by, tab=self.tab)  # noqa: E731
        suggest(blocks[:1], "user")
        suggest(blocks[1:301], "hermes")
        refused(self, "too_large", lambda: suggest(blocks[301:302], "hermes"))
        kept = docs.load(self.aid)["suggestions"]
        self.assertEqual((len(kept), kept[0]["md"]), (301, "user"))
        docs.apply(self.aid, [{"op": "delete", "block": blocks[5]}], by="user", tab=self.tab)  # its suggestion waits for an undo, unlisted
        suggest(blocks[301:302], "hermes")
        self.assertEqual([s["md"] for s in docs.load(self.aid)["suggestions"]].count("user"), 1)

    def test_accepting_on_a_long_changed_paragraph_answers_at_once(self):
        words = " ".join(f"w{i % 97}" for i in range(8000))
        block = self.two()["blocks"][0]["id"]
        docs.apply(self.aid, [{"op": "replace", "block": block, "md": words}], by="user", tab=self.tab)
        made = docs.suggest(self.aid, [{"op": "replace", "block": block, "md": words.replace("w9 ", "q ")}], by="hermes", tab=self.tab)["suggestions"][0]
        docs.apply(self.aid, [{"op": "replace", "block": block, "md": words.replace("w5 ", "z ")}], by="user", tab=self.tab)
        started = time.monotonic()
        refused(self, "conflict", lambda: docs.decide(self.aid, made, "accept"))
        self.assertLess(time.monotonic() - started, 3)
        self.assertEqual(len(docs.load(self.aid)["suggestions"]), 1)  # still open

    def test_blank_lines_in_a_list(self):
        self.assertEqual(docs.split_markdown("- a\n\n\n  code\n\n- b\n\n\n- c\n\n"), ["- a\n\n\n  code\n\n- b", "- c"])
        started = time.monotonic()
        self.assertEqual(len(docs.split_markdown("- a\n" + "\n" * 20000 + "  code")), 1)
        self.assertLess(time.monotonic() - started, 2)

    def test_one_odd_entry_leaves_the_others(self):
        entries = [{"cid": f"p.{i}", "via": "edit", "ops": [{"op": "insert", "after": None, "md": f"good{i}"}], "tab": self.tab, **more}
                   for i, more in enumerate(({}, {"base": "x"}, {"ops": [{"op": "replace", "block": ["b"], "md": "x"}], "base": 1}, {}))]
        answers = docs.apply_batch(self.aid, entries, by="user")["batch"]
        self.assertEqual([a["ok"] for a in answers], [True, False, False, True])
        self.assertEqual([a["refused"] for a in answers[1:3]], ["invalid", "invalid"])
        self.assertIn("good3", json.dumps(self.two()))

    def test_a_live_artifact_does_not_go_back_to_its_files(self):
        docs.suggest(self.aid, [{"op": "insert", "after": None, "md": "MINE"}], by="user", tab=self.tab)
        with self.assertRaises(api.ApiError) as refusal:
            api.handle("POST", f"artifacts/{self.aid}/op", {}, {"op": "history.restore", "args": {"version": 1}})
        self.assertEqual(refusal.exception.status, 400)
        self.assertEqual(len(docs.load(self.aid)["suggestions"]), 1)


class SheetTests(unittest.TestCase):
    def setUp(self):
        self.aid = store.publish(files={"sheet.json": {"sheets": [{"name": "A", "rows": [["a", 1], ["b", 2], ["c", 3]], "merges": ["A5:B5"]}, {"name": "B", "rows": []}]}},
                                 title="S", type="sheet")["id"]

    def edit(self, *ops, by="user", sheet="A", base=None):
        return sheets.apply(self.aid, list(ops), by=by, sheet=sheet, base_rev=base)

    def rev(self, sheet="A"):
        return next(s["rev"] for s in sheets.load(self.aid)["sheets"] if s["name"] == sheet)

    def test_what_hermes_replaces_or_removes_whole_was_read(self):
        rule, chart = {"range": "B1:B3", "if": "=B1>1", "bold": True}, {"op": "add_chart", "type": "bar", "range": "A2:B3", "at": "D2"}
        for theirs, ours, sheet in (({"op": "rules", "rules": [rule]}, {"op": "rules", "rules": []}, "A"), (chart, {"op": "delete_chart", "id": "c1"}, "A"),
                                    ({"op": "change_chart", "id": "c1", "title": "Mine"}, {"op": "delete_rows", "at": 2, "n": 2}, "A"),
                                    ({"op": "add_chart", "type": "bar", "range": "A!A1:B2", "at": "A1"}, {"op": "delete_sheet"}, "B")):
            with self.subTest(ours["op"]):
                read = self.rev(sheet)
                self.edit(theirs, sheet=sheet)
                refused(self, "missing_guard", lambda: self.edit(ours, by="hermes", sheet=sheet))
                met = refused(self, "conflict", lambda: self.edit(ours, by="hermes", sheet=sheet, base=read))
                self.assertIn("ha_live_read", met.next)
        self.assertTrue(self.edit({"op": "delete_sheet"}, by="hermes", sheet="B", base=self.rev("B"))["ok"])

    def test_a_rev_the_log_no_longer_reaches_is_no_leave_to_write_over(self):
        read = self.rev()
        self.edit({"op": "set", "range": "A1", "values": [["MINE"]]})
        for i in range(sheets.MAX_LOG + 1):
            self.edit({"op": "set", "range": "H9", "values": [[i]]})
        refused(self, "conflict", lambda: self.edit({"op": "set", "range": "A1", "values": [["x"]]}, by="hermes", base=read))

    def test_what_a_merged_cell_takes_no_value_of_is_told(self):
        paste = {"op": "set", "range": "A5", "values": [["one", "MINE"]]}
        r = self.edit(paste)
        self.assertEqual(r["dropped"], {"B5": "MINE"})
        entry = {"cid": "c1", "sheet": "A", "base": self.rev(), "ops": [paste]}
        for _ in range(2):  # sent again: told again
            self.assertEqual(self.edit({"op": "batch", "entries": [entry]})["batch"][0]["dropped"], {"B5": "MINE"})
        self.assertNotIn("dropped", self.edit(paste, by="hermes", base=self.rev()))

    def test_one_odd_entry_leaves_the_others(self):
        good = lambda cell: {"sheet": "A", "ops": [{"op": "set", "range": cell, "values": [["good"]]}]}  # noqa: E731
        odd = ({**good("F2"), "base": "x"}, {**good("F3"), "ops": [{"op": "delete_rows", "at": {}}]}, {**good("F4"), "ops": [{"op": ["set"]}]})
        answers = self.edit({"op": "batch", "entries": [{"cid": f"c{i}", **e} for i, e in enumerate((good("F1"), *odd, good("F5")))]})["batch"]
        self.assertEqual(["refused" in a for a in answers], [False, True, True, True, False])
        cells = sheets.load(self.aid)["sheets"][0]["cells"]
        self.assertEqual((cells["F1"], cells["F5"]), ("good", "good"))


class BoardTests(unittest.TestCase):
    def test_the_persons_arrow_does_not_go_unread(self):
        items = [{"type": "box", "id": i, "text": i} for i in "abc"]
        for ours in ({"op": "delete", "ids": ["a"]}, {"op": "move", "ids": ["a"], "page": "p2"}):
            with self.subTest(ours["op"]):
                aid = store.publish(files={"board.json": {"items": items}}, title="B", type="board")["id"]
                read = boards.apply(aid, [{"op": "page", "id": "p2"}], by="user")["rev"]
                boards.apply(aid, [{"op": "add", "items": [{"type": "arrow", "id": "ar1", "from": "a", "to": "b", "label": "MINE"}]}], by="user")
                met = refused(self, "conflict", lambda: boards.apply(aid, [ours], by="hermes", base_rev=read))
                self.assertIn("MINE", json.dumps(met.extra["current"]))
                boards.apply(aid, [{"op": "set", "id": "ar1", "locked": True}], by="user")
                refused(self, "invalid", lambda: boards.apply(aid, [ours], by="hermes", base_rev=boards.load(aid)["rev"]))

    def test_the_persons_group_is_not_taken_apart_unread(self):
        aid = store.publish(files={"board.json": {"items": [{"type": "box", "id": i, "text": i} for i in "abc"]}}, title="B", type="board")["id"]
        read = boards.load(aid)["rev"]
        boards.apply(aid, [{"op": "group", "ids": ["a", "b"]}], by="user")
        for ours in ({"op": "ungroup", "ids": ["a"]}, {"op": "group", "ids": ["b", "c"]}):
            refused(self, "missing_guard", lambda: boards.apply(aid, [ours], by="hermes"))
            refused(self, "conflict", lambda: boards.apply(aid, [ours], by="hermes", base_rev=read))


if __name__ == "__main__":
    unittest.main()
