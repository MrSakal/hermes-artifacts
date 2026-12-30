"""Undo of one request to Hermes (asks.py): back to the state before it, never over the person's later changes."""

import sys
import unittest
from pathlib import Path

import _tmp  # noqa: F401

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "plugin"))
from hermes_artifacts import api, asks, boards, docs, sheets, store

HTML = "<!doctype html><html><body><h1>%s</h1></body></html>"


def publish_page(words, aid=None, by="hermes"):
    return store.publish(aid=aid, title="P", type="page", files={"index.html": HTML % words}, by=by)["id"]


class Undo(unittest.TestCase):
    def test_a_page_goes_back_to_the_version_it_had(self):
        aid = publish_page("One")
        marked = asks.mark(aid)
        publish_page("Two", aid)
        publish_page("Three", aid)
        self.assertTrue(api.handle("POST", f"artifacts/{aid}/ask/undo", {}, marked)["changed"])
        self.assertIn("One", (store.version_dir(aid) / "index.html").read_text("utf-8"))

    def test_after_a_later_request_is_undone_the_one_before_can_be(self):
        aid = publish_page("One")
        first = asks.mark(aid)
        publish_page("Two", aid)
        second = asks.mark(aid)
        publish_page("Three", aid)
        asks.undo(aid, second)
        self.assertTrue(asks.undo(aid, first)["changed"])
        self.assertIn("One", (store.version_dir(aid) / "index.html").read_text("utf-8"))

    def test_nothing_changed_and_the_persons_own_version_stays(self):
        aid = publish_page("One")
        marked = asks.mark(aid)
        self.assertFalse(asks.undo(aid, marked)["changed"])
        publish_page("Two", aid)
        publish_page("Mine", aid, by="user")
        with self.assertRaises(api.ApiError) as refused:
            api.handle("POST", f"artifacts/{aid}/ask/undo", {}, marked)
        self.assertEqual(refused.exception.status, 409)
        self.assertIn("Mine", (store.version_dir(aid) / "index.html").read_text("utf-8"))

    def test_two_requests_of_a_sheet_are_undone_one_by_one(self):
        aid = store.publish(title="S", type="sheet", files={"sheet.json": '{"sheets":[{"name":"A","rows":[["one"]]}]}'})["id"]
        value = lambda: sheets.load(aid)["sheets"][0]["cells"].get("A1")
        write = lambda text, by: sheets.apply(aid, [{"op": "set", "range": "A1", "values": [[text]]}], by=by, base_rev=sheets.load(aid)["sheets"][0]["rev"])
        first = asks.mark(aid)
        write("two", "hermes")
        second = asks.mark(aid)
        write("three", "hermes")
        asks.undo(aid, second)
        self.assertEqual(value(), "two")
        asks.undo(aid, first)
        self.assertEqual(value(), "one")
        third = asks.mark(aid)
        write("four", "hermes")
        write("mine", "user")
        with self.assertRaises(store.Refusal):
            asks.undo(aid, third)
        self.assertEqual(value(), "mine")

    def test_a_workbook_goes_back_whole_and_keeps_what_the_person_did_before_hermes(self):
        rows = {"List": [["Door", 1], ["A", 2], ["B", 3]], "Sum": [["=SUM(List!B2:B3)"]]}
        aid = store.publish(title="S", type="sheet", files={"sheet.json": {"sheets": [{"name": n, "rows": r} for n, r in rows.items()]}})["id"]

        def edit(sheet, by, *ops):
            sheets.apply(aid, list(ops), by=by, sheet=sheet, base_rev=next(s["rev"] for s in sheets.load(aid)["sheets"] if s["name"] == sheet))

        def whole():
            return {s["name"]: dict(s["cells"]) for s in sheets.load(aid)["sheets"]}
        marked = asks.mark(aid)
        edit("Sum", "user", {"op": "set", "range": "C1", "values": [["mine"]]})
        before = whole()
        edit("List", "hermes", {"op": "insert_rows", "at": 1}, {"op": "add_sheet", "name": "New", "rows": [["=List!B3"]]})
        edit("New", "hermes", {"op": "delete_sheet"})
        edit("Sum", "hermes", {"op": "delete_sheet"})
        edit("List", "hermes", {"op": "add_sheet", "name": "Other", "rows": [["=List!B4"]]})
        self.assertEqual(asks.undo(aid, marked), {"ok": True, "changed": True, "left": []})
        self.assertEqual(whole(), before)
        # the person's formula into cells Hermes moved, on a sheet of the person's own: taken back it would be wrong
        marked = asks.mark(aid)
        edit("List", "hermes", {"op": "insert_rows", "at": 1})
        edit("List", "user", {"op": "add_sheet", "name": "Mine", "rows": [["=List!B4"]]})
        after = whole()
        with self.assertRaises(store.Refusal):
            asks.undo(aid, marked)
        self.assertEqual(whole(), after)

    def test_a_board_keeps_every_change_of_the_person(self):
        aid = store.publish(title="B", type="board", files={"board.json": {"items": [{"id": "n1", "type": "note", "text": "one"}, {"id": "n2", "type": "note", "text": "two"}]}})["id"]
        write = lambda item, text, by: boards.apply(aid, [{"op": "set", "id": item, "text": text}], by=by, base_rev=boards.load(aid)["rev"])
        texts = lambda: [item["text"] for item in boards.load(aid)["items"]]
        marked = asks.mark(aid)
        write("n2", "mine", "user")  # while the request waited its turn
        write("n1", "changed", "hermes")
        asks.undo(aid, marked)
        self.assertEqual(texts(), ["one", "mine"])
        marked = asks.mark(aid)
        write("n1", "changed", "hermes")
        write("n2", "later", "user")
        with self.assertRaises(store.Refusal):
            asks.undo(aid, marked)
        self.assertEqual(texts(), ["changed", "later"])

    def test_a_doc_and_a_board_go_back_and_a_new_tab_is_named(self):
        doc = store.publish(title="D", type="doc", files={"doc.md": "First words"})["id"]
        marked = asks.mark(doc)
        tab = docs.load(doc)["tabs"][0]
        docs.apply(doc, [{"op": "replace", "block": tab["blocks"][0]["id"], "md": "Other words"}, {"op": "add_tab", "title": "New"}], by="hermes", base_rev=tab["rev"])
        self.assertEqual(asks.undo(doc, marked)["left"], ["New"])
        self.assertEqual(docs.load(doc)["tabs"][0]["blocks"][0]["md"], "First words")
        board = store.publish(title="B", type="board", files={"board.json": '{"items":[{"id":"n1","type":"note","text":"one","x":0,"y":0}]}'})["id"]
        marked = asks.mark(board)
        boards.apply(board, [{"op": "delete", "ids": [boards.load(board)["items"][0]["id"]]}], by="hermes", base_rev=boards.load(board)["rev"])
        self.assertTrue(asks.undo(board, marked)["changed"])
        self.assertEqual(len(boards.load(board)["items"]), 1)


if __name__ == "__main__":
    unittest.main()
