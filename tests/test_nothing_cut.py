"""No text is cut without a word: what the server would not keep whole it refuses, or names in the import's list."""

import json
import os
import sys
import tempfile
import _tmp  # noqa: F401  (this run's temporary files go in one folder, removed at exit)
import unittest
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "plugin"))
os.environ.setdefault("HERMES_ARTIFACTS_DIR", tempfile.mkdtemp(prefix="hermes-artifacts-test-"))

from hermes_artifacts import api, boards, docs, dsbuild, sheets, store, xlsx_in  # noqa: E402

LONG = "word " * 60 + "end"


def workbook(options, link=""):
    path = Path(tempfile.mkdtemp()) / ("A long file name " * 8 + "end.xlsx")
    main = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
    rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    lists = "".join(f'<dataValidation type="list" sqref="{cell}"><formula1>"{",".join(o)}"</formula1></dataValidation>' for cell, o in options.items())
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("xl/workbook.xml", f'<workbook {main}><sheets><sheet name="S" sheetId="1" r:id="r1"/></sheets></workbook>')
        z.writestr("xl/_rels/workbook.xml.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                   f'<Relationship Id="r1" Type="{rel}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>')
        z.writestr("xl/worksheets/sheet1.xml", f'<worksheet {main}><sheetData><row r="1"><c r="A1"><v>1</v></c></row></sheetData>'
                   f'<dataValidations>{lists}</dataValidations><hyperlinks><hyperlink ref="A1" location="{link}"/></hyperlinks></worksheet>')
    return path


class NothingCutTests(unittest.TestCase):
    def refused(self, call, code="too_large"):
        with self.assertRaises((docs.DocError, sheets.SheetError)) as refusal:
            call()
        self.assertEqual(refusal.exception.code, code)

    def test_a_doc_keeps_its_titles_and_options(self):
        spec = {"tabs": [{"title": LONG, "markdown": "x"}], "selects": {LONG: [LONG, *map(str, range(40))]}}
        aid = store.publish(files={"doc.md": "x", "doc.json": json.dumps(spec)}, title="D", type="doc")["id"]
        doc = docs.load(aid)
        self.assertEqual((doc["tabs"][0]["title"], len(doc["selects"][LONG])), (LONG, 41))
        tab = doc["tabs"][0]["id"]
        edit = lambda **op: docs.apply(aid, [op], by="user", tab=tab)  # noqa: E731
        edit(op="rename_tab", title=LONG + "!")
        self.assertEqual(docs.load(aid)["tabs"][0]["title"], LONG + "!")
        self.refused(lambda: edit(op="rename_tab", title="x" * (docs.MAX_TAB_TITLE + 1)))
        self.refused(lambda: edit(op="add_tab", title="x" * (docs.MAX_TAB_TITLE + 1), md=""))
        self.refused(lambda: edit(op="set_select", name="S", options=["x" * (docs.MAX_SELECT + 1)]))
        self.refused(lambda: edit(op="set_select", name="S", options=["{a}"]), "invalid")
        for bad in ({"tabs": [{"title": "x" * (docs.MAX_TAB_TITLE + 1)}]}, {"tabs": [], "selects": {"S": ["{a}"]}}):
            with self.assertRaises(store.Refusal):
                store.publish(files={"doc.md": "x", "doc.json": json.dumps(bad)}, title="D", type="doc")

    def test_a_cell_past_the_headings_stays_when_another_is_written(self):
        self.assertEqual(docs._with_cell("| a |\n| --- |\n| 1 | kept |", [1, 0], "2"), "| a |\n| --- |\n| 2 | kept |")

    def test_a_sheet_keeps_chart_titles_and_views(self):
        look = {"view": {"filter": [{"col": "A", "values": [str(i) for i in range(3000)]}, {"col": "B", "conds": [{"op": "is", "val": LONG}] * 12}],
                         "sort": [{"col": c} for c in "ABCD"]}}
        aid = store.publish(files={"sheet.json": {"sheets": [{"name": "S", "rows": [["a", 1]], "look": look, "charts": [{"type": "bar", "range": "A1:B1", "title": LONG}]}]}},
                            title="S", type="sheet")["id"]
        sheet = sheets.load(aid)["sheets"][0]
        view = sheet["look"]["view"]
        self.assertEqual((sheet["charts"][0]["title"], len(view["filter"][0]["values"]), len(view["sort"])), (LONG, 3000, 4))
        self.assertEqual([c["val"] for c in view["filter"][1]["conds"]], [LONG] * 12)
        for op in ({"op": "add_chart", "type": "bar", "range": "A1:B1"}, {"op": "change_chart", "id": sheet["charts"][0]["id"]}):
            self.refused(lambda: sheets.apply(aid, [{**op, "title": "x" * (sheets.MAX_TEXT + 1)}], by="user", sheet="S"))
        self.refused(lambda: sheets._clean_groups({"rows": [f"{i + 1}:{i + 1}" for i in range(sheets.MAX_BANDS + 1)]}, "look"))

    def test_a_workbooks_list_is_taken_whole_or_named(self):
        made = xlsx_in.to_sheet_json(workbook({"A1": ["a", "b"], "B1": ["x" * 61, "y"], "C1": [f"o{i}" for i in range(51)]}, link="x" * 2001))
        formats = made["sheets"][0]["formats"]
        self.assertEqual({cell: f["options"] for cell, f in formats.items()}, {"A1": ["a", "b"]})
        self.assertIn("2 dropdowns or input checks", made["left_out"][0])
        self.assertIn("1 links", made["left_out"][0])
        self.assertTrue(made["title"].endswith("name end"))

    def test_titles_answers_and_usage_stay_whole(self):
        self.assertEqual(boards.from_spec({"title": LONG, "items": []})["title"], LONG)
        aid = store.publish(files={"index.html": "<!doctype html><p>x</p>"}, title="P", type="page")["id"]
        request = store.inbox_add(aid, "hi")["id"]
        with self.assertRaises(store.Refusal):
            store.reply_set(aid, request, "x" * (store.MAX_REPLY_TEXT + 1))
        tokens = {"color": {"themes": [{"id": "light", "name": "Light"}], "tokens": [{"name": "ink", "value": {"light": "#111111"}, "usage": LONG * 5}]}}
        self.assertIn(LONG * 5, dsbuild.build({"tokens.json": json.dumps(tokens)}, {"title": "S"})["api/tokens.md"])

    def test_a_comment_stored_before_the_limit_is_read_whole(self):
        aid = store.publish(files={"index.html": "<!doctype html><p>x</p>"}, title="P", type="page")["id"]
        store.comment_add(aid, "short")
        items = store.comments_list(aid)
        items[0]["text"] = "x" * 9000
        store._write_json(store._comments_path(aid), items, backup=True)
        self.assertEqual(len(store.comments_list(aid)[0]["text"]), 9000)
        store.comment_resolve(aid, items[0]["id"])  # and what is done with it leaves it whole
        self.assertEqual(len(store.comments_list(aid)[0]["text"]), 9000)
        self.assertEqual(api.handle("GET", f"artifacts/{aid}/comments", {}, None)["comments"][0]["text"], "x" * 9000)


if __name__ == "__main__":
    unittest.main()
