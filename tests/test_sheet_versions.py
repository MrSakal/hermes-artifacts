"""Restoring a version of a workbook, and bringing a deleted sheet back: no formula may point to the wrong cells."""

import copy
import os
import sys
import tempfile
import _tmp  # noqa: F401  (this run's temporary files go in one folder, removed at exit)
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "plugin"))
os.environ.setdefault("HERMES_ARTIFACTS_DIR", tempfile.mkdtemp(prefix="hermes-artifacts-test-"))

from hermes_artifacts import asks, sheets, store  # noqa: E402

LIST = [["Door", "Qty"], ["A", 2], ["B", 3], ["C", 4]]


def pub(*more, **first):
    spec = {"title": "Doors", "sheets": [{"name": "List", "rows": LIST, **first}, {"name": "Sum", "rows": [["=SUM(List!B2:B4)", "=List!B3"]]}, *more]}
    return store.publish(title="Doors", type="sheet", files={"sheet.json": spec})["id"]


def edit(aid, *ops, sheet="List", by="user"):
    rev = next(s["rev"] for s in sheets.load(aid)["sheets"] if s["name"] == sheet)
    return sheets.apply(aid, list(ops), by=by, sheet=sheet, base_rev=rev)


def whole(aid):
    """Everything a version brings back, sheet by sheet in their order."""
    keep = ("name", "cells", "fmt", "cols", "freeze", "charts", "rules", "merges", "look")
    return copy.deepcopy([{k: s[k] for k in keep if s.get(k)} for s in sheets.load(aid)["sheets"]])


def versions(aid, sheet=None):
    return sheets.history(aid, sheet)["book"]


class RestoreTheWorkbook(unittest.TestCase):
    def test_formulas_of_the_other_sheets_go_back_too(self):
        for by in ("user", "hermes"):
            aid = pub()
            before = whole(aid)
            edit(aid, {"op": "insert_rows", "at": 2, "n": 1}, by=by)
            self.assertEqual(sheets.read(aid, "Sum")["rows"], [["=SUM(List!B3:B5)", "=List!B4"]])
            after = whole(aid)
            sheets.restore(aid, "List", -versions(aid)[-1]["n"])
            self.assertEqual(whole(aid), before)
            sheets._CACHE.clear()
            self.assertEqual(whole(aid), before)  # from the disk
            sheets.restore(aid, "List", -versions(aid)[0]["n"])  # the version before the restore: it undoes it
            self.assertEqual(whole(aid), after)

    def test_everything_of_the_workbook_goes_back(self):
        aid = pub({"name": "Plan", "rows": [["Step"], ["Dig"]], "formats": {"A2": {"options": ["Dig", "Pour"]}},
                   "charts": [{"type": "bar", "range": "A1:A2", "at": "D2"}], "look": {"hidden_sheet": True}},
                  look={"names": {"Qty": "B2:B4"}, "tables": {"Doors": {"range": "A1:B4"}}, "groups": {"rows": [{"at": "2:3"}]}})
        edit(aid, {"op": "set", "range": "C1", "values": [["=SUM(Qty)"]]}, sheet="Sum")
        sheets.load(aid)["windows"]["book"]["start"] = 0  # the next edits are a version of their own
        before = whole(aid)
        edit(aid, {"op": "rename_name", "name": "Qty", "to": "Amount"}, {"op": "look", "tables": {"Doors": None}, "groups": None, "gridlines": False})
        edit(aid, {"op": "rename_sheet", "name": "Doors list"})
        edit(aid, {"op": "delete_cols", "at": "A", "n": 1}, sheet="Doors list")
        edit(aid, {"op": "look", "hidden_sheet": False}, {"op": "delete_chart", "id": "c1"}, {"op": "format", "range": "A2", "options": None}, sheet="Plan")
        edit(aid, {"op": "move_sheet", "to": 0}, sheet="Plan")
        edit(aid, {"op": "add_sheet", "name": "New", "rows": [["=Plan!A1"]]}, sheet="Plan")
        edit(aid, {"op": "delete_sheet"}, sheet="Sum")
        after, seen = whole(aid), {s["id"]: s["rev"] for s in sheets.load(aid)["sheets"]}
        answer = sheets.restore(aid, "Plan", -versions(aid)[0]["n"])
        self.assertEqual(whole(aid), before)
        self.assertEqual([s["name"] for s in answer["sheets"]], ["List", "Sum", "Plan"])
        for s in sheets.load(aid)["sheets"]:
            self.assertGreaterEqual(s["rev"], seen.get(s["id"], 0))  # a rev is never used for something else
        self.assertEqual(sheets.at_rev(aid, "Plan", -versions(aid)[0]["n"])["name"], "Plan")
        sheets.restore(aid, "Plan", -versions(aid)[0]["n"])
        self.assertEqual(whole(aid), after)

    def test_a_dropdowns_list_dropped_since_comes_back(self):
        aid = pub(formats={"A2": {"options": ["A", "B"]}})
        before = sheets.with_lists(aid, sheets.read(aid))["lists"].copy()
        with mock.patch.object(sheets, "MAX_LISTS", 2):
            for options in (["1"], ["2"], ["3"]):
                edit(aid, {"op": "format", "range": "A2", "options": options})
        sheets.restore(aid, None, -versions(aid)[-1]["n"])
        got = sheets.with_lists(aid, sheets.read(aid))
        self.assertEqual(got["lists"][got["fmt"]["A2"]["opt"]], before[got["fmt"]["A2"]["opt"]])

    def test_a_sheet_unchanged_since_keeps_its_rev(self):
        aid = pub({"name": "Notes", "rows": [["x"]]})
        edit(aid, {"op": "set", "range": "B2", "values": [[9]]})
        sheets.restore(aid, None, -versions(aid)[-1]["n"])
        self.assertEqual([s["rev"] for s in sheets.load(aid)["sheets"]], [3, 1, 1])

    def test_hermes_edit_on_what_was_there_before_the_restore_is_refused(self):
        aid = pub()
        edit(aid, {"op": "insert_rows", "at": 2})
        read = sheets.read(aid, "Sum")["rev"]
        sheets.restore(aid, None, -versions(aid)[-1]["n"])
        with self.assertRaises(sheets.SheetError) as e:
            sheets.apply(aid, [{"op": "set", "range": "A1", "values": [["=List!B5"]]}], by="hermes", sheet="Sum", base_rev=read)
        self.assertEqual(e.exception.code, "conflict")

    def test_what_is_kept_is_bounded_and_every_version_listed_can_be_restored(self):
        aid = pub()
        with mock.patch.object(sheets, "MAX_SNAPS", 5):
            for i in range(12):
                edit(aid, {"op": "insert_rows", "at": 2}, by="user" if i % 2 else "hermes")
            listed = versions(aid)
            self.assertLessEqual(len(listed), 5)
            files = list((store._dir(aid) / "sheet" / "history").glob("*.json"))
            self.assertEqual(len(files), len(sheets.load(aid)["snaps"]))
            sheets.restore(aid, None, -listed[-1]["n"])  # the oldest one, dropped by the version this makes
        first, last = sheets.read(aid)["rows"], sheets.read(aid, "Sum")["rows"][0][1]
        self.assertEqual(first[sheets.parse_key(last[len("=List!"):])[0]][1], 3)

    def test_the_history_of_an_older_plugin_never_leaves_wrong_formulas(self):
        aid = pub()
        edit(aid, {"op": "set", "range": "B2", "values": [[9]]})
        edit(aid, {"op": "insert_rows", "at": 2})
        st = sheets.load(aid)
        del st["books"]  # only the sheet itself was kept then
        st["snaps"] = [x for x in st["snaps"] if x["sheet"] == st["sheets"][0]["id"]]
        sheets._save(aid, st)
        sheets._CACHE.clear()
        self.assertEqual(versions(aid), [{**versions(aid)[0], "n": -1}])
        self.assertEqual(sheets.restore(aid, "List", 1), {"ok": False, "why": "links"})
        edit(aid, {"op": "set", "range": "A1:B1", "values": [[1, 2]]}, sheet="Sum")  # nothing refers to the other now
        self.assertTrue(sheets.restore(aid, "List", 1)["ok"])
        self.assertEqual(sheets.read(aid, "List")["rows"], LIST)

    def test_undo_of_a_request_to_hermes_leaves_no_wrong_formula(self):
        aid = pub({"name": "Notes", "rows": [["x"]]})
        before = whole(aid)
        mark = asks.mark(aid)
        edit(aid, {"op": "insert_rows", "at": 2}, by="hermes")
        asks.undo(aid, mark)
        self.assertEqual(whole(aid), before)
        self.assertNotIn(["=SUM(List!B2:B4)", "=List!B4"], [sheets.at_rev(aid, "Sum", -v["n"])["rows"][0] for v in versions(aid, "Sum")])


class BringADeletedSheetBack(unittest.TestCase):
    def deleted(self, name="Sum", *more):
        aid = pub(*more)
        sid = next(s["id"] for s in sheets.load(aid)["sheets"] if s["name"] == name)
        edit(aid, {"op": "delete_sheet"}, sheet=name)
        return aid, {"op": "restore_sheet", "id": sid}

    def test_its_formulas_follow_what_happened_meanwhile(self):
        aid, back = self.deleted()
        edit(aid, {"op": "insert_rows", "at": 2, "n": 2}, by="hermes")
        edit(aid, {"op": "rename_sheet", "name": "Door list"})
        edit(aid, {"op": "add_sheet", "name": "List", "rows": [[1]]}, sheet="Door list")
        edit(aid, back, sheet="List")
        self.assertEqual(sheets.read(aid, "Sum")["rows"], [["=SUM('Door list'!B4:B6)", "='Door list'!B5"]])

    def test_a_formula_into_a_sheet_that_is_gone_says_so(self):
        aid, back = self.deleted("Sum", {"name": "Notes", "rows": [["x"]]})
        edit(aid, {"op": "delete_sheet"})
        edit(aid, {"op": "add_sheet", "name": "List", "rows": LIST}, sheet="Notes")
        edit(aid, back, sheet="Notes")
        self.assertEqual(sheets.read(aid, "Sum")["rows"], [["=SUM(#REF!)", "=#REF!"]])

    def test_the_formulas_that_named_it_come_back_where_they_are_now(self):
        aid, back = self.deleted("List", {"name": "Two", "rows": [["=List!B2*2"], ["=List!B3*2"], ["=List!B4*2"]]})
        edit(aid, {"op": "insert_rows", "at": 1}, sheet="Two", by="hermes")
        edit(aid, back, sheet="Two")
        self.assertEqual(sheets.read(aid, "Two")["rows"], [[], ["=List!B2*2"], ["=List!B3*2"], ["=List!B4*2"]])


if __name__ == "__main__":
    unittest.main()
