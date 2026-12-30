"""Tables, named ranges, pivot tables, sparklines, protection, groups, hidden sheets and links of a sheet: checked, computed
under node, moved with rows and columns, told to Hermes in few words, and guarded from its edits."""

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
sys.path.insert(0, str(ROOT / "tests"))
os.environ.setdefault("HERMES_ARTIFACTS_DIR", tempfile.mkdtemp(prefix="hermes-artifacts-test-"))

from hermes_artifacts import sheets, store  # noqa: E402
from test_sheet_looks import bad, edit  # noqa: E402
from test_sheet_xlsx import NODE  # noqa: E402

ROWS = [["Item", "Category", "Date", "Total"],
        ["Wall", "Build", "2026-01-05", 100], ["Paint", "Finish", "2026-01-20", 40],
        ["Floor", "Build", "2026-02-02", 60], ["Lamp", "Finish", "2026-02-10", 25]]


def pub(rows=ROWS, **sheet):
    return store.publish(title="Costs", type="sheet", files={"sheet.json": {"sheets": [{"name": "Items", "rows": rows, **sheet}]}})["id"]


def book(aid):
    return sheets.load(aid)["sheets"]


def values(aid, rng, tab=None):
    """What the cells of a range show, as Hermes reads them (formulas computed)."""
    read = sheets.read(aid, tab, range=rng, agent=True)
    r1, c1, r2, c2 = sheets.parse_range(rng)
    shown, rows = read.get("values") or {}, read["rows"]
    typed = {sheets.key(r1 + i, c1 + j): v for i, row in enumerate(rows) for j, v in enumerate(row)}
    keys = [[sheets.key(r, c) for c in range(c1, c2 + 1)] for r in range(r1, r2 + 1)]
    return [[shown.get(k, typed.get(k)) for k in row] for row in keys]


class NameTests(unittest.TestCase):
    @unittest.skipUnless(NODE, "node is not on PATH")
    def test_named_ranges_and_table_columns_in_formulas(self):
        aid = pub()
        edit(aid, {"op": "look", "names": {"Sales": "D2:D5"}, "tables": {"Costs": {"range": "A1:D5"}}}, by="hermes")
        edit(aid, {"op": "set", "range": "F1", "values": [["=SUM(Sales)"], ["=AVERAGE(costs.total)"], ['=COUNTIF(Costs.Category,"Build")'], ["=SUM(Nope)"], ['="Sales"&1']]})
        self.assertEqual(values(aid, "F1:F5"), [[225], [56.25], [2], [{"error": "#NAME?"}], ["Sales1"]])
        edit(aid, {"op": "insert_rows", "at": 3, "n": 1})
        self.assertEqual(book(aid)[0]["look"]["names"], {"Sales": "D2:D6"})
        edit(aid, {"op": "rename_name", "name": "Sales", "to": "Income"}, by="hermes")
        self.assertEqual(book(aid)[0]["cells"]["F1"], "=SUM(Income)")
        edit(aid, {"op": "rename_name", "name": "Costs", "to": "Spend"})
        self.assertEqual(book(aid)[0]["cells"]["F2"], "=AVERAGE(Spend.total)")
        self.assertEqual(book(aid)[0]["cells"]["F6"], '="Sales"&1')

    def test_refused_with_a_reason(self):
        aid = pub()
        edit(aid, {"op": "look", "names": {"Sales": "D2:D5"}, "tables": {"Costs": {"range": "A1:B5"}}})
        for look, word in (({"names": {"B2": "A1"}}, "no name"), ({"names": {"1st": "A1"}}, "no name"), ({"names": {"costs": "A1"}}, "taken"),
                           ({"tables": {"Other": {"range": "B3:D5"}}}, "overlap"), ({"tables": {"Other": {"range": "F1:F1"}}}, "header"),
                           ({"hidden_sheet": True}, "at least one"), ({"groups": {"rows": [{"at": "2:5"}, {"at": "4:8"}]}}, "cuts across"),
                           ({"format": {"check": True}}, "only")):
            with self.subTest(look=look):
                bad(self, lambda: edit(aid, {"op": "look", **look}), word)
        self.assertEqual(set(book(aid)[0]["look"]["names"]), {"Sales"})

    def test_a_table_takes_in_what_hermes_writes_under_it(self):
        aid = pub()
        edit(aid, {"op": "look", "tables": {"Costs": {"range": "A1:D5"}}})
        rev = book(aid)[0]["rev"]
        edit(aid, {"op": "set", "range": "A6", "values": [["Door", "Build", "2026-03-01", 80], ["Sink", "Build", "2026-03-02", 70]]}, by="hermes", base_rev=rev)
        self.assertEqual(book(aid)[0]["look"]["tables"], {"Costs": {"range": "A1:D7"}})
        sheets._CACHE.clear()  # as after a restart: read back from the disk
        self.assertEqual(book(aid)[0]["look"]["tables"], {"Costs": {"range": "A1:D7"}})

    def test_a_copy_of_the_sheet_gets_a_table_of_its_own(self):
        aid = pub([*ROWS, [None, None, None, "=SUM(Costs.Total)"]])
        edit(aid, {"op": "look", "names": {"Sales": "D2:D5"}, "tables": {"Costs": {"range": "A1:D5"}}})
        edit(aid, {"op": "duplicate_sheet", "name": "Copy"})
        copy = book(aid)[1]
        self.assertEqual((copy["look"], copy["cells"]["D6"]), ({"tables": {"Costs_2": {"range": "A1:D5"}}}, "=SUM(Costs_2.Total)"))


@unittest.skipUnless(NODE, "node is not on PATH")
class PivotTests(unittest.TestCase):
    def pivot(self, *words, source="Items!$A$1:$D$5"):
        aid = pub()
        edit(aid, {"op": "add_sheet", "name": "Pivot", "rows": [["=PIVOT(" + ",".join([source, *(f'"{w}"' for w in words)]) + ")"]]})
        return aid

    def test_rows_and_values(self):
        aid = self.pivot("rows", "Category", "sum", "Total", "average", "Total", "heading", "Mean", "count", "Item")
        self.assertEqual(values(aid, "A1:D4", "Pivot"), [["Category", "Sum of Total", "Mean", "Count of Item"], ["Total", 225, 56.25, 4],
                                                         ["Build", 160, 80, 2], ["Finish", 65, 32.5, 2]])

    def test_a_column_named_with_a_replacement_pattern_is_named_as_it_is(self):
        aid = pub([["Item", "Cost $& $1"], ["Wall", 100]])
        edit(aid, {"op": "add_sheet", "name": "Pivot", "rows": [['=PIVOT(Items!$A$1:$B$2,"rows","Item","sum","Cost $& $1")']]})
        self.assertEqual(values(aid, "B1:B1", "Pivot"), [["Sum of Cost $& $1"]])

    def test_columns_dates_filters_order_and_share(self):
        aid = self.pivot("rows", "Category", "order", "desc", "columns", "Date", "by", "month", "sum", "Total")
        self.assertEqual(values(aid, "A1:D4", "Pivot"), [["Category", "Sum of Total", "2026-01", "2026-02"], ["Total", 225, 140, 85],
                                                         ["Finish", 65, 40, 25], ["Build", 160, 100, 60]])
        aid = self.pivot("rows", "Item", "sum", "Total", "sortby", "desc", "share", "Total", "filter", "Item", "Wall", "filter", "Item", "Lamp", "filter", "Item", "Paint")
        self.assertEqual(values(aid, "A2:B5", "Pivot"), [["Total", 165], ["Wall", 100], ["Paint", 40], ["Lamp", 25]])
        self.assertAlmostEqual(values(aid, "C3:C3", "Pivot")[0][0], 100 / 165)

    def test_follows_its_source_and_a_table(self):
        aid = self.pivot("rows", "Category", "sum", "Total", source="Costs")
        edit(aid, {"op": "look", "tables": {"Costs": {"range": "A1:D5"}}}, sheet="Items")
        edit(aid, {"op": "set", "range": "A6", "values": [["Tap", "Water", "2026-03-01", 9]]}, by="hermes", sheet="Items", base_rev=book(aid)[0]["rev"])
        self.assertEqual(values(aid, "A2:B5", "Pivot"), [["Total", 234], ["Build", 160], ["Finish", 65], ["Water", 9]])
        edit(aid, {"op": "set", "range": "D1", "values": [["=SUM(B3:B9)"], ["=B2"], ["=SUM(B:B)"]]}, by="hermes", sheet="Pivot", base_rev=book(aid)[1]["rev"])
        self.assertEqual(values(aid, "D1:D3", "Pivot"), [[234], [234], [468]])

    def test_errors(self):
        for words, code in ((("rows", "Nope", "sum", "Total"), "#REF!"), (("rows", "Category", "sum"), "#VALUE!"), (("sums", "Total"), "#VALUE!")):
            with self.subTest(words=words):
                self.assertEqual(values(self.pivot(*words), "A1:A1", "Pivot"), [[{"error": code}]])
        aid = pub()
        edit(aid, {"op": "add_sheet", "name": "P", "rows": [['=PIVOT(Items!A1:D5,"rows","Category","sum","Total")'], [None, "in its way"]]})
        self.assertEqual(values(aid, "A1:A1", "P"), [[{"error": "#SPILL!"}]])

    def test_hermes_cannot_write_over_its_result(self):
        aid = self.pivot("rows", "Category", "sum", "Total")
        values(aid, "A1:B4", "Pivot")
        rev = book(aid)[1]["rev"]
        bad(self, lambda: edit(aid, {"op": "set", "range": "B3", "values": [[1]]}, by="hermes", sheet="Pivot", base_rev=rev), "B3", "pivot table", "A1")
        edit(aid, {"op": "set", "range": "D3", "values": [["a note"]]}, by="hermes", sheet="Pivot", base_rev=rev)

    def test_twenty_thousand_cells_in_time(self):
        rows = [["Item", "Category", "Date", "Total", "Note"]] + [[f"i{i}", f"c{i % 40}", f"2026-{i % 12 + 1:02d}-05", i, "x"] for i in range(3999)]
        aid = pub(rows)
        edit(aid, {"op": "add_sheet", "name": "P", "rows": [['=PIVOT(Items!A1:E4000,"rows","Category","columns","Date","by","month","sum","Total")']]})
        took = []
        for i in range(3):
            edit(aid, {"op": "set", "range": "D2", "values": [[i]]}, sheet="Items", by="hermes", base_rev=book(aid)[0]["rev"])
            start = time.perf_counter()
            values(aid, "A1:C3", "P")
            took.append(time.perf_counter() - start)
        self.assertLess(min(took), 1.0, took)

    def test_sparkline(self):
        aid = pub()
        edit(aid, {"op": "set", "range": "F1", "values": [["=SPARKLINE(D2:D5)"], ['=SPARKLINE(D2:D5,"pie")']]})
        self.assertEqual(values(aid, "F1:F2"), [["█▂▄▁"], [{"error": "#VALUE!"}]])


class GuardTests(unittest.TestCase):
    def test_hermes_is_kept_out_of_protected_cells(self):
        aid = pub()
        edit(aid, {"op": "look", "protect": ["D2:D5"]})

        def hermes(*ops):
            return edit(aid, *ops, by="hermes", base_rev=book(aid)[0]["rev"])
        for op in ({"op": "set", "range": "C2", "values": [[1, 2]]}, {"op": "clear", "range": "A1:Z9"}, {"op": "format", "range": "D3", "bold": True},
                   {"op": "delete_rows", "at": 3}, {"op": "move_cols", "at": "A", "to": "D"}, {"op": "look", "protect": None}, {"op": "look", "protect": ["D2:D4"]}, {"op": "delete_sheet"}):
            with self.subTest(op=op):
                self.assertEqual(bad(self, lambda: hermes(op), "protect", "only the user").code, "protected")
        hermes({"op": "set", "range": "A2", "values": [["Wall 2"]]}, {"op": "look", "protect": ["D2:D5", "A1:D1"]})
        edit(aid, {"op": "look", "protect": True})
        bad(self, lambda: hermes({"op": "set", "range": "Z1", "values": [[1]]}), "the sheet Items is protected")
        edit(aid, {"op": "set", "range": "D2", "values": [[5]]})  # the person's page has its own guard, which they lift

    def test_hidden_sheets_groups_links_and_the_usual_format(self):
        aid = pub()
        edit(aid, {"op": "add_sheet", "name": "Rates"})
        r = edit(aid, {"op": "look", "hidden_sheet": True, "groups": {"rows": [{"at": "2:3", "closed": True}, "2:5"]}, "format": {"size": 12, "num": "0.00"}}, by="hermes")
        self.assertEqual([x.get("hidden") for x in r["sheets"]], [True, None])
        self.assertEqual(book(aid)[0]["look"]["groups"], {"rows": [{"at": "2:3", "closed": True}, {"at": "2:5"}]})
        edit(aid, {"op": "delete_rows", "at": 2, "n": 2})
        self.assertEqual(book(aid)[0]["look"]["groups"], {"rows": [{"at": "2:3"}]})
        edit(aid, {"op": "delete_sheet"}, sheet="Rates")
        self.assertNotIn("hidden_sheet", book(aid)[0]["look"])
        edit(aid, {"op": "format", "range": "A1", "link": "https://example.com/a?b=1"}, {"op": "format", "range": "A2", "link": "#Items!B2"})
        self.assertEqual(book(aid)[0]["fmt"]["A1"]["link"], "https://example.com/a?b=1")
        for address in ("javascript:alert(1)", "data:text/html,x", "java\nscript:x", "file:///c:/x", " vbscript:x", 5):
            with self.subTest(address=address):
                bad(self, lambda: edit(aid, {"op": "format", "range": "A1", "link": address}), "link")


if __name__ == "__main__":
    unittest.main()
