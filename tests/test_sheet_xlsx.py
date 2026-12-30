"""The sheet page's xlsx and CSV reader/writer (types/sheet/xlsx.js), run under node."""

import base64
import datetime
import io
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "plugin"))
from hermes_artifacts import xlsx_in  # noqa: E402

XLSX_JS = ROOT / "plugin" / "hermes_artifacts" / "types" / "sheet" / "xlsx.js"
FFLATE = ROOT / "plugin" / "hermes_artifacts" / "types" / "vendor" / "fflate.umd.js"
NODE = shutil.which("node")
M = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"

# stdin: {"mode", "arg"}; stdout: JSON
SCRIPT = r"""
const X = require(process.argv[1]), F = require(process.argv[2]);
const inp = JSON.parse(require('fs').readFileSync(0, 'utf8'));
const b64 = (u) => Buffer.from(u).toString('base64');
let out;
if (inp.mode === 'write') {
  const places = inp.arg.places;
  if (places) inp.arg.place = (word) => places[word.toLowerCase()] || null;
  const bytes = X.write(inp.arg);
  const z = F.unzipSync(bytes), xml = {};
  for (const k of Object.keys(z)) xml[k] = F.strFromU8(z[k]);
  out = {parts: Object.keys(z), xml, back: X.read(bytes), b64: b64(bytes)};
} else if (inp.mode === 'words') {  // the page's own words: its "series", its label text (here "<key=value>")
  const sh = Object.assign({}, inp.arg.sheet, inp.arg.label ? { label: (k, v) => '<' + k + '=' + v + '>' } : {});
  const z = F.unzipSync(X.write({ series: inp.arg.series, sheets: [sh] }));
  out = F.strFromU8(z['xl/charts/chart1.xml']);
} else if (inp.mode === 'read') {
  out = X.read(new Uint8Array(Buffer.from(inp.arg, 'base64')));
} else if (inp.mode === 'csv') {
  out = {comma: X.toCsv(inp.arg.sheet, inp.arg.sheet.vals, ','), semi: X.toCsv(inp.arg.sheet, null, ';'),
         parsed: inp.arg.texts.map((t) => X.fromCsv(t).cells)};
} else if (inp.mode === 'shift') {
  out = inp.arg.map((a) => X.shiftFormula(a[0], a[1], a[2]));
} else if (inp.mode === 'structured') {
  const costs = {name: 'Costs', sheet: 'S', r1: 0, c1: 0, r2: 3, c2: 2, heads: ['item', 'qty', 'unit price']};
  out = inp.arg.map((a) => X.structured(a[0], {costs}, a[1]));
} else if (inp.mode === 'bad') {
  out = inp.arg.map((s) => { try { X.read(new Uint8Array(Buffer.from(s, 'base64'))); return null; } catch (e) { return e.message; } });
}
process.stdout.write(JSON.stringify(out));
"""


def node(mode, arg):
    r = subprocess.run([NODE, "-e", SCRIPT, str(XLSX_JS), str(FFLATE)], input=json.dumps({"mode": mode, "arg": arg}),
                       capture_output=True, text=True, encoding="utf-8", timeout=60)
    if r.returncode:
        raise AssertionError(r.stderr)
    return json.loads(r.stdout)


def serial(y, m, d, h=0, mi=0):
    return (datetime.date(y, m, d) - datetime.date(1899, 12, 30)).days + (h * 60 + mi) / 1440


SHEET1 = {
    "name": 'Costs & <Q1> "draft"',
    "cells": {
        "A1": "Item", "B1": "Price", "C1": "Qty", "D1": "Total",
        "A2": 'Wall <panels> & "co"', "B2": 1200.5, "C2": 3, "D2": "=B2*C2",
        "A3": "  leading space", "B3": True, "C3": False, "D3": '=IF(B3,"yes","no")',
        "A4": "2026-03-15", "B4": "2026-03-15T08:30", "C4": "1900-02-28", "D4": "=1/0",
        "A5": "line1\nline2", "B5": 0.25, "C5": "=SUM(B2:C2)", "D5": "=B4>0",
        "A6": "bad\u0001char", "B6": -1.5e-7, "C6": '=TEXTJOIN(",";TRUE;A1:B1)', "D6": "#N/A",
        "A7": "2026-12-24", "B7": "00123", "C7": "1900-03-01",
        "B8": 1234567, "C8": "ünïcödé ✓ 😀",
    },
    "fmt": {
        "A1": {"bold": True}, "B1": {"italic": True, "underline": True}, "C1": {"strike": True},
        "D1": {"align": "center", "bg": "#ffeeaa", "fg": "#aa0000"},
        "B2": {"num": "#,##0.00"}, "A5": {"wrap": True}, "B5": {"num": "0%"}, "A7": {"num": "dd/mm/yyyy"},
        "B7": {"num": "@", "align": "right"}, "B8": {"num": '#,##0 "Ft"'}, "E1": {"bold": True},
    },
    "vals": {"D2": 3601.5, "D3": "yes", "D4": {"error": "#DIV/0!"}, "D5": True},
    "cols": {"A": 180, "C": 64},
    "freeze": {"rows": 1, "cols": 1},
}
BOOK = {"sheets": [
    SHEET1,
    {"name": "A rather long sheet name that is cut", "cells": {"A1": 1, "B3": "x"}, "freeze": {"rows": 2, "cols": 0}},
    {"name": "A rather long sheet name that is cut too", "cells": {}},
]}


@unittest.skipUnless(NODE, "node is not on PATH")
class XlsxTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.w = node("write", BOOK)

    def test_round_trip(self):
        back = self.w["back"]["sheets"]
        self.assertEqual([s["name"] for s in back], ['Costs & <Q1> "draft"', "A rather long sheet name that i",
                                                    "A rather long sheet name th (2)"])
        s = back[0]
        want = dict(SHEET1["cells"], A6="badchar", C6='=TEXTJOIN(",",TRUE,A1:B1)')
        self.assertEqual(s["cells"], want)
        self.assertEqual(s["vals"], SHEET1["vals"])
        self.assertEqual(s["fmt"], SHEET1["fmt"])
        self.assertEqual(s["cols"], {"A": 180, "C": 64})
        self.assertEqual(s["freeze"], {"rows": 1, "cols": 1})
        self.assertEqual(back[1]["cells"], {"A1": 1, "B3": "x"})
        self.assertEqual(back[1]["freeze"], {"rows": 2, "cols": 0})
        self.assertEqual(back[2]["cells"], {})

    def test_written_parts_are_wellformed_ooxml(self):
        xml = self.w["xml"]
        for p in ("[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/styles.xml",
                  "xl/sharedStrings.xml", "xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml", "xl/worksheets/sheet3.xml"):
            self.assertIn(p, self.w["parts"])
        trees = {p: ET.fromstring(x.encode("utf-8")) for p, x in xml.items()}  # every part parses
        # Python's zipfile opens it too, and the content types cover every part
        z = zipfile.ZipFile(io.BytesIO(base64.b64decode(self.w["b64"])))
        self.assertIsNone(z.testzip())
        ct = {o.get("PartName") for o in trees["[Content_Types].xml"]}
        for p in self.w["parts"]:
            if p.endswith(".xml") and p != "[Content_Types].xml":
                self.assertIn("/" + p, ct)

        wb = trees["xl/workbook.xml"]
        names = [s.get("name") for s in wb.iter(M + "sheet")]
        self.assertTrue(all(len(n) <= 31 for n in names))
        self.assertEqual(len({n.lower() for n in names}), 3)
        self.assertEqual(wb.find(M + "calcPr").get("fullCalcOnLoad"), "1")  # C5 has no cached value

        sh = trees["xl/worksheets/sheet1.xml"]
        cells = {c.get("r"): c for c in sh.iter(M + "c")}
        self.assertEqual(sh.find(M + "dimension").get("ref"), "A1:E8")
        self.assertEqual((cells["D2"].findtext(M + "f"), cells["D2"].findtext(M + "v")), ("B2*C2", "3601.5"))
        self.assertEqual((cells["D3"].get("t"), cells["D3"].findtext(M + "v")), ("str", "yes"))
        self.assertEqual((cells["D4"].get("t"), cells["D4"].findtext(M + "v")), ("e", "#DIV/0!"))
        self.assertEqual((cells["D5"].get("t"), cells["D5"].findtext(M + "v")), ("b", "1"))
        self.assertIsNone(cells["C5"].find(M + "v"))
        self.assertEqual(cells["C6"].findtext(M + "f"), '_xlfn.TEXTJOIN(",",TRUE,A1:B1)')
        self.assertEqual((cells["B3"].get("t"), cells["B3"].findtext(M + "v")), ("b", "1"))
        self.assertEqual(cells["D6"].get("t"), "e")
        self.assertEqual(cells["A1"].get("t"), "s")
        self.assertAlmostEqual(float(cells["A4"].findtext(M + "v")), serial(2026, 3, 15))
        self.assertAlmostEqual(float(cells["B4"].findtext(M + "v")), serial(2026, 3, 15, 8, 30))
        self.assertEqual(cells["C4"].findtext(M + "v"), "59")  # before Excel's phantom 1900-02-29
        self.assertEqual(cells["C7"].findtext(M + "v"), "61")
        self.assertIsNone(cells["E1"].find(M + "v"))
        pane = sh.find(f"{M}sheetViews/{M}sheetView/{M}pane")
        self.assertEqual((pane.get("state"), pane.get("xSplit"), pane.get("ySplit"), pane.get("topLeftCell")),
                         ("frozen", "1", "1", "B2"))
        cols = {c.get("min"): float(c.get("width")) for c in sh.iter(M + "col")}
        self.assertEqual(cols, {"1": 25.0, "3": 8.43})
        # rows and cells in order
        rows = [int(r.get("r")) for r in sh.iter(M + "row")]
        self.assertEqual(rows, sorted(rows))

        st = trees["xl/styles.xml"]
        xfs = st.find(M + "cellXfs")
        self.assertEqual(int(xfs.get("count")), len(xfs))
        ids = {int(x.get("numFmtId")) for x in xfs}
        self.assertTrue({4, 9, 49} <= ids)
        custom = {int(n.get("numFmtId")): n.get("formatCode") for n in st.iter(M + "numFmt")}
        self.assertIn('#,##0 "Ft"', custom.values())
        self.assertIn("yyyy-mm-dd", custom.values())
        self.assertTrue(all(i >= 164 for i in custom))
        self.assertEqual(st.find(M + "fills")[1][0].get("patternType"), "gray125")
        self.assertIn('rgb="FFFFEEAA"', xml["xl/styles.xml"])
        sst = trees["xl/sharedStrings.xml"]
        self.assertEqual(int(sst.get("uniqueCount")), len(sst))
        self.assertIn('<t xml:space="preserve">  leading space</t>', xml["xl/sharedStrings.xml"])
        self.assertIn("Wall &lt;panels&gt; &amp; &quot;co&quot;", xml["xl/sharedStrings.xml"])

    def test_a_chart_speaks_the_pages_words(self):
        """An unnamed series is named in the page's language, a label is the text the sheet shows for it."""
        sheet = {"name": "S", "cells": {"A1": "2026-01-05", "B1": 3, "A2": "2026-02-05", "B2": 4},
                 "charts": [{"id": "c1", "type": "bar", "range": "A1:B2", "title": "", "at": "D2"}]}
        hu = node("words", {"sheet": sheet, "series": "Adatsor", "label": True})
        self.assertIn("<c:v>Adatsor 1</c:v>", hu)
        self.assertIn("<c:v>&lt;A1=2026-01-05&gt;</c:v>", hu)
        self.assertIn("<c:v>&lt;A2=2026-02-05&gt;</c:v>", hu)
        bare = node("words", {"sheet": sheet})  # a caller without them: as before
        self.assertIn("<c:v>Series 1</c:v>", bare)
        self.assertIn("<c:v>2026-01-05</c:v>", bare)
        page = (ROOT / "plugin" / "hermes_artifacts" / "types" / "sheet" / "sheet.js").read_text("utf-8")
        self.assertIn("out.series = T.series;", page)
        out = (ROOT / "plugin" / "hermes_artifacts" / "types" / "sheet" / "fileout.js").read_text("utf-8")
        self.assertIn("label: function (k, v) { return app.display(s, k, v); }", out)

    def test_tables_names_groups_links_and_protection_go_both_ways(self):
        look = {"tables": {"Tételek": {"range": "A1:C5", "total": True}}, "names": {"Qty": "B2:B4"}, "protect": True,
                "groups": {"rows": [{"at": "2:4"}, {"at": "3:4", "closed": True}], "cols": [{"at": "B:C", "closed": True}]}}
        cells = {"A1": "Item", "B1": "Qty", "C1": "Unit price", "A2": "a", "B2": 1, "C2": 5, "A3": "b", "B3": 2, "C3": 6, "A4": "c", "B4": 3, "C4": 0.5,
                 "A5": "Total", "B5": "=SUM(Tételek.Qty)", "E1": "=SUM(Qty)", "E2": "=SPARKLINE(B2:B4)", "E3": '=PIVOT(Tételek,"rows","Item")'}
        places = {"tételek.qty": {"sheet": "One", "r1": 1, "c1": 1, "r2": 3, "c2": 1}}
        book = {"places": places, "sheets": [
            {"name": "Gone", "cells": {"A1": "x"}, "look": {"hidden_sheet": True}},
            {"name": "One", "cells": cells, "vals": {"B5": 6, "E1": 6, "E2": "▁▅█", "E3": "Item", "E4": "a", "E5": "2026-01-02"}, "look": look,
             "fmt": {"A2": {"link": "https://example.com/?a=1&b=2"}, "A3": {"link": "#Gone!A1"}, "C4": {"progress": True}},
             "charts": [{"type": "hbar", "range": "A1:B4", "at": "G2"}, {"type": "board", "range": "A1:B4", "at": "G20"}]}]}
        out = node("write", book)
        gone, one = out["back"]["sheets"]
        self.assertEqual(gone["look"], {"hidden_sheet": True})
        self.assertEqual(one["look"], {**look, "tables": {"Tételek": {"range": "A1:C4"}}})  # the totals row goes as cells under the table
        self.assertEqual({k: one["cells"].get(k) for k in ("B5", "E1", "E2", "E3", "E4", "E5")},
                         {"B5": "=SUM('One'!$B$2:$B$4)", "E1": "=SUM(Qty)", "E2": "▁▅█", "E3": "Item", "E4": "a", "E5": "2026-01-02"})
        self.assertEqual([one["fmt"]["A2"], one["fmt"]["A3"], one["fmt"]["C4"]],
                         [{"link": "https://example.com/?a=1&b=2"}, {"link": "#Gone!A1"}, {"num": "0%", "progress": True}])
        self.assertIn('barDir val="bar"', out["xml"]["xl/charts/chart1.xml"])
        self.assertNotIn("xl/charts/chart2.xml", out["xml"])
        for name, xml in out["xml"].items():
            ET.fromstring(xml.encode("utf-8"))
        self.assertIn('activeTab="1"', out["xml"]["xl/workbook.xml"])

        # the other reader (ha_publish of a file) gives the same
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "both.xlsx"
            p.write_bytes(base64.b64decode(out["b64"]))
            hidden, py = xlsx_in.to_sheet_json(p)["sheets"]
        self.assertEqual(hidden["look"], gone["look"])
        self.assertEqual(py["look"], one["look"])
        self.assertEqual(py["rows"][4][1], one["cells"]["B5"])
        self.assertEqual({k: py["formats"].get(k) for k in ("A2", "A3")}, {k: one["fmt"][k] for k in ("A2", "A3")})
        self.assertTrue(py["formats"]["C4"]["progress"])

    def test_a_workbooks_structured_references_are_read(self):
        out = node("structured", [["SUM(Costs[Unit price])+Costs[[#This Row],[Qty]]", 3], ["ROWS(Costs)&\"Costs[Qty]\"&Other[Qty]", 0], ["SUM(Costs[#All])", 0]])
        self.assertEqual(out, ["SUM(Costs.unit_price)+B4", 'ROWS(Costs)&"Costs[Qty]"&Other[Qty]', "SUM('S'!$A$1:$C$4)"])
        tables = {"costs": {"name": "Costs", "sheet": "S", "box": (0, 0, 3, 2), "total": False, "heads": ["item", "qty", "unit price"]}}
        self.assertEqual([xlsx_in.structured(f, tables, row) for f, row in (("SUM(Costs[Unit price])+Costs[[#This Row],[Qty]]", 3), ("SUM(Costs[#All])", 0))],
                         [out[0], out[2]])

    def test_charts_go_into_the_file(self):
        """A sheet's charts are DrawingML charts on the same ranges (the export used to drop them)."""
        sheet = {"name": "Budget's", "cells": {"A1": "Item", "B1": "Cost", "C1": "Qty", "A2": "Panels", "B2": 182, "C2": "=B2*2",
                                               "A3": "Rails", "B3": 24, "C3": 48},
                 "vals": {"C2": 364},
                 "charts": [{"id": "c1", "type": "bar", "range": "A1:C3", "title": "Costs & qty", "at": "E2"},
                            {"id": "c2", "type": "pie", "range": "A1:B3", "title": "", "at": "E20"},
                            {"id": "c3", "type": "line", "range": "B2:B3", "title": "Trend", "at": "M2"}]}
        w = node("write", {"sheets": [{"name": "Empty", "cells": {"A1": 1}}, sheet]})
        xml, parts = w["xml"], w["parts"]
        trees = {p: ET.fromstring(x.encode("utf-8")) for p, x in xml.items()}  # every part parses
        for p in ("xl/drawings/drawing2.xml", "xl/drawings/_rels/drawing2.xml.rels", "xl/worksheets/_rels/sheet2.xml.rels",
                  "xl/charts/chart1.xml", "xl/charts/chart2.xml", "xl/charts/chart3.xml"):
            self.assertIn(p, parts)
        self.assertNotIn("xl/worksheets/_rels/sheet1.xml.rels", parts)  # a sheet without charts has no drawing
        ct = {o.get("PartName"): o.get("ContentType") for o in trees["[Content_Types].xml"]}
        self.assertEqual(ct["/xl/drawings/drawing2.xml"], "application/vnd.openxmlformats-officedocument.drawing+xml")
        self.assertEqual(ct["/xl/charts/chart1.xml"], "application/vnd.openxmlformats-officedocument.drawingml.chart+xml")
        # sheet -> drawing -> charts: every relationship's target is a part of the file
        R = "{http://schemas.openxmlformats.org/package/2006/relationships}"
        for rels, base in (("xl/worksheets/_rels/sheet2.xml.rels", "xl/worksheets/"), ("xl/drawings/_rels/drawing2.xml.rels", "xl/drawings/")):
            for rel in trees[rels].iter(R + "Relationship"):
                target = (Path(base) / rel.get("Target")).as_posix()
                while "/../" in target:
                    a, b = target.split("/../", 1)
                    target = a.rsplit("/", 1)[0] + "/" + b
                self.assertIn(target, parts)
        sh = trees["xl/worksheets/sheet2.xml"]
        self.assertEqual(list(sh)[-1].tag, M + "drawing")  # after pageMargins, last
        C = "{http://schemas.openxmlformats.org/drawingml/2006/chart}"
        bar = trees["xl/charts/chart1.xml"]
        self.assertIsNotNone(bar.find(f".//{C}barChart"))
        refs = [f.text for f in bar.iter(C + "f")]
        self.assertEqual(refs, ["'Budget''s'!$B$1", "'Budget''s'!$A$2:$A$3", "'Budget''s'!$B$2:$B$3",
                                "'Budget''s'!$C$1", "'Budget''s'!$A$2:$A$3", "'Budget''s'!$C$2:$C$3"])
        self.assertEqual([v.text for v in bar.iter(C + "v")][:4], ["Cost", "Panels", "Rails", "182"])
        self.assertIn("364", [v.text for v in bar.iter(C + "v")])  # a formula's computed value is cached
        self.assertEqual("".join(t.text for t in bar.iter("{http://schemas.openxmlformats.org/drawingml/2006/main}t")), "Costs & qty")
        self.assertEqual(len(trees["xl/charts/chart2.xml"].findall(f".//{C}ser")), 1)  # a pie: its first series
        line = trees["xl/charts/chart3.xml"]
        self.assertIsNotNone(line.find(f".//{C}lineChart"))
        self.assertIsNone(line.find(f".//{C}cat"))  # one column: no labels
        X = "{http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing}"
        anchors = trees["xl/drawings/drawing2.xml"].findall(X + "oneCellAnchor")
        self.assertEqual([(a.find(f"{X}from/{X}col").text, a.find(f"{X}from/{X}row").text) for a in anchors], [("4", "1"), ("4", "19"), ("12", "1")])
        # the reader still reads the workbook (it does not read charts back)
        self.assertEqual(w["back"]["sheets"][1]["cells"]["B2"], 182)

    def test_reads_a_hand_built_workbook(self):
        sst = ('<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
               '<si><r><t>Hel</t></r><r><rPr><b/></rPr><t>lo</t></r><rPh><t>X</t></rPh></si>'
               '<si><t>A &amp; B_x000D_</t></si></sst>')
        styles = ('<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
                  '<numFmts count="1"><numFmt numFmtId="165" formatCode="[$-409]DD/MM/YYYY;@"/></numFmts>'
                  '<fonts><font><sz val="11"/></font><font><b/><color theme="1"/></font><font><i val="0"/><color rgb="FF00AA00"/></font></fonts>'
                  '<fills><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
                  '<fill><patternFill patternType="solid"><fgColor rgb="FFFF0000"/></patternFill></fill>'
                  '<fill><patternFill patternType="solid"><fgColor theme="4"/></patternFill></fill></fills>'
                  '<cellXfs><xf numFmtId="0" fontId="0" fillId="0"/><xf numFmtId="14" fontId="0" fillId="0"/>'
                  '<xf numFmtId="165" fontId="0" fillId="0"/><xf numFmtId="0" fontId="1" fillId="2"/>'
                  '<xf numFmtId="22" fontId="0" fillId="0"/><xf numFmtId="3" fontId="2" fillId="3"><alignment horizontal="right" wrapText="1"/></xf>'
                  '</cellXfs></styleSheet>')
        sheet1 = ('<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
                  '<sheetViews><sheetView workbookViewId="0"><pane ySplit="2" topLeftCell="A3" state="frozen"/></sheetView></sheetViews>'
                  '<cols><col min="1" max="2" width="20" customWidth="1"/><col min="3" max="3" width="9" hidden="1"/></cols>'
                  '<sheetData>'
                  '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="G1" s="3" t="inlineStr"><is><t>B</t></is></c></row>'
                  '<row r="2"><c r="A2"><v>1</v></c><c r="B2"><v>2</v></c><c r="C2"><f t="shared" ref="C2:C4" si="0">A2+$B$2*B2</f><v>5</v></c>'
                  '<c r="D2"><f t="shared" si="7"/><v>9</v></c></row>'
                  '<row r="3"><c r="A3"><v>3</v></c><c r="B3"><v>4</v></c><c r="C3"><f t="shared" si="0"/><v>11</v></c></row>'
                  '<row r="4"><c r="C4"><f t="shared" si="0"/><v>0</v></c></row>'
                  f'<row r="5"><c r="A5" s="1"><v>{serial(2026, 3, 15)}</v></c><c r="B5" s="2"><v>{serial(2026, 3, 15, 12)}</v></c>'
                  f'<c r="C5" s="4"><v>{serial(2026, 3, 15, 18)}</v></c><c r="D5" s="5"><v>1234.5</v></c></row>'
                  '<row r="6"><c r="A6" t="b"><v>1</v></c><c r="B6" t="e"><v>#DIV/0!</v></c>'
                  '<c r="C6" t="str"><f>"x"&amp;"y"</f><v>xy</v></c><c r="D6" t="inlineStr"><is><t>inl</t></is></c>'
                  '<c r="E6"><f>_xlfn.IFS(A6,1)</f><v>1</v></c><c r="F6" t="inlineStr"><is><t><![CDATA[a<b]]></t></is></c>'
                  '<c r="G6" t="e"><f>1/0</f><v>#DIV/0!</v></c></row>'
                  '<row r="7"><c t="inlineStr"><is><t>noref</t></is></c><c><v>7</v></c></row>'
                  '</sheetData></worksheet>')
        sheet2 = ('<x:worksheet xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><x:sheetData>'
                  '<x:row r="1"><x:c r="A1"><x:v>42</x:v></x:c></x:row></x:sheetData></x:worksheet>')
        R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
            z.writestr("[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>')
            z.writestr("_rels/.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                                      f'<Relationship Id="rId1" Type="{R}/officeDocument" Target="xl/workbook.xml"/></Relationships>')
            z.writestr("xl/workbook.xml", f'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="{R}">'
                                          '<sheets><sheet name="Data &amp; more" sheetId="1" r:id="rId1"/>'
                                          '<sheet name="Second" sheetId="2" r:id="rId2"/></sheets></workbook>')
            z.writestr("xl/_rels/workbook.xml.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                       f'<Relationship Id="rId1" Type="{R}/worksheet" Target="worksheets/sheet1.xml"/>'
                       f'<Relationship Id="rId2" Type="{R}/worksheet" Target="/xl/worksheets/sheet2.xml"/>'
                       f'<Relationship Id="rId3" Type="{R}/sharedStrings" Target="sharedStrings.xml"/>'
                       f'<Relationship Id="rId4" Type="{R}/styles" Target="styles.xml"/></Relationships>')
            z.writestr("xl/sharedStrings.xml", sst)
            z.writestr("xl/styles.xml", styles)
            z.writestr("xl/worksheets/sheet1.xml", sheet1)
            z.writestr("xl/worksheets/sheet2.xml", sheet2)
            z.writestr("xl/media/junk.bin", b"\x00\x01")
        book = node("read", base64.b64encode(buf.getvalue()).decode())
        self.assertEqual([s["name"] for s in book["sheets"]], ["Data & more", "Second"])
        s = book["sheets"][0]
        self.assertEqual(s["cells"], {
            "A1": "Hello", "B1": "A & B\r", "G1": "B",
            "A2": 1, "B2": 2, "C2": "=A2+$B$2*B2", "D2": 9,
            "A3": 3, "B3": 4, "C3": "=A3+$B$2*B3", "C4": "=A4+$B$2*B4",
            "A5": "2026-03-15", "B5": "2026-03-15", "C5": "2026-03-15T18:00", "D5": 1234.5,
            "A6": True, "B6": "#DIV/0!", "C6": '="x"&"y"', "D6": "inl", "E6": "=IFS(A6,1)", "F6": "a<b", "G6": "=1/0",
            "A7": "noref", "B7": 7,
        })
        self.assertEqual(s["vals"], {"C2": 5, "C3": 11, "C4": 0, "C6": "xy", "E6": 1, "G6": {"error": "#DIV/0!"}})
        self.assertEqual(s["fmt"], {"G1": {"bold": True, "bg": "#ff0000"}, "B5": {"num": "dd/mm/yyyy"},
                                    "D5": {"num": "#,##0", "fg": "#00aa00", "align": "right", "wrap": True}})
        self.assertEqual(s["cols"], {"A": 145, "B": 145, "C": 68})
        self.assertEqual(s["look"], {"hidden": {"cols": ["C:C"]}})
        self.assertEqual(s["freeze"], {"rows": 2, "cols": 0})
        self.assertEqual(book["sheets"][1]["cells"], {"A1": 42})

    def test_reference_shifter(self):
        got = node("shift", [["A1+$B$2*B$3+$C4", 2, 1], ["SUM(A1:B2)+'My sheet'!A1&\"A1\"", 1, 0],
                             ["SUM(A:A)+SUM(1:1)+LOG10(A1)", 1, 1], ["A1", -1, 0], ["Sheet1!B2+TRUE", 0, -1]])
        self.assertEqual(got, ["B3+$B$2*C$3+$C6", "SUM(A2:B3)+'My sheet'!A2&\"A1\"", "SUM(B:B)+SUM(2:2)+LOG10(B2)",
                               None, "Sheet1!A2+TRUE"])

    def test_a_small_file_that_unpacks_to_a_huge_one_is_not_unpacked_or_is_refused(self):
        huge = b" " * (201 * 1024 * 1024)
        checks = "".join(f'<dataValidation type="list" sqref="{refs}"><formula1>"a,b"</formula1></dataValidation>'
                         for refs in ("A1:A3", " ".join(["B2"] * 30000), "C1:CV4999", "C1:CV4999", "D9"))
        checks = f'<dataValidation type="list" sqref="A9"><formula1>"a,{"b" * 61}"</formula1></dataValidation>' + checks
        sheet = f'<worksheet><sheetData/><dataValidations>{checks}</dataValidations></worksheet>'

        def workbook(sheet_xml, **others):
            buf = io.BytesIO()
            with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
                z.writestr("xl/workbook.xml", '<workbook><sheets><sheet name="S" sheetId="1" id="rId1"/></sheets></workbook>')
                z.writestr("xl/_rels/workbook.xml.rels", '<Relationships><Relationship Id="rId1" Type="x/worksheet" Target="worksheets/sheet1.xml"/></Relationships>')
                z.writestr("xl/worksheets/sheet1.xml", sheet_xml)
                for name, data in others.items():
                    z.writestr(f"xl/{name}.xml", data)
            return base64.b64encode(buf.getvalue()).decode()
        got = node("read", workbook(sheet, unused=huge))["sheets"][0]
        self.assertEqual(got["fmt"]["A3"], {"options": ["a", "b"]})
        self.assertNotIn("A9", got["fmt"])  # an option too long for a dropdown: left out and counted, never cut
        self.assertEqual(got["lost"]["lists"], 5)  # past the first 20,000 ranges nothing more is read
        self.assertEqual(node("bad", [workbook(huge), workbook(sheet, styles=huge)]), ["Not opened: unpacked, this workbook is over 200 MB"] * 2)

    def test_not_an_xlsx_throws_one_clear_error(self):
        empty_zip = io.BytesIO()
        zipfile.ZipFile(empty_zip, "w").writestr("hello.txt", "hi")
        got = node("bad", [base64.b64encode(b"just some text").decode(), base64.b64encode(empty_zip.getvalue()).decode()])
        self.assertEqual(got, ["Not an xlsx file: it is not a zip archive", "Not an xlsx file: no workbook inside"])

    def test_csv_both_ways(self):
        sheet = {"cells": {"A1": "a,b", "B1": 'say "hi"', "C1": 1.5, "A2": "=C1*2", "B2": True, "C2": "line\nbreak",
                           "A3": "=1/0", "C3": "a;b", "B4": "=C9"},
                 "vals": {"A2": 3, "A3": {"error": "#DIV/0!"}}}
        texts = ['﻿Name;Price;Date\r\n"Smith; J";1,5;2026-01-02\r\n"multi\nline";-3;007\r\n',
                 'a,b,c\n1.25,"x,y",\n,"q ""z""",1e3\n',
                 "a\tb\n1,5\t2.5\n",
                 "solo\n12\n"]
        got = node("csv", {"sheet": sheet, "texts": texts})
        self.assertEqual(got["comma"], '"a,b","say ""hi""",1.5\r\n3,TRUE,"line\nbreak"\r\n#DIV/0!,,a;b\r\n,=C9,\r\n')
        self.assertEqual(got["semi"], 'a,b;"say ""hi""";1,5\r\n3;TRUE;"line\nbreak"\r\n#DIV/0!;;"a;b"\r\n;=C9;\r\n')
        semi, comma, tab, solo = got["parsed"]
        self.assertEqual(semi, {"A1": "Name", "B1": "Price", "C1": "Date", "A2": "Smith; J", "B2": 1.5, "C2": "2026-01-02",
                                "A3": "multi\nline", "B3": -3, "C3": "007"})
        self.assertEqual(comma, {"A1": "a", "B1": "b", "C1": "c", "A2": 1.25, "B2": "x,y", "B3": 'q "z"', "C3": 1000})
        self.assertEqual(tab, {"A1": "a", "B1": "b", "A2": 1.5, "B2": 2.5})
        self.assertEqual(solo, {"A1": "solo", "A2": 12})

    def test_text_that_looks_like_a_formula_stays_text(self):
        cells = {"A1": "=1+1", "B1": "'=1+1", "C1": "-5", "A2": "+cmd|' /C calc'!A0", "B2": "@SUM(A1)", "C2": -5, "A3": "+36 30 123 4567", "B3": "-12,5 %"}
        got = node("csv", {"sheet": {"cells": cells, "vals": {"A1": 2}}, "texts": ["a,'+x\n+36301234567,007\n"]})
        self.assertEqual(got["comma"], "2,'=1+1,-5\r\n'+cmd|' /C calc'!A0,'@SUM(A1),-5\r\n+36 30 123 4567,\"-12,5 %\",\r\n")
        self.assertEqual(got["parsed"][0], {"A1": "a", "B1": "+x", "A2": "+36301234567", "B2": "007"})
        w = node("write", {"sheets": [{"name": "S", "cells": cells, "vals": {"A1": 2}}]})
        self.assertEqual(w["back"]["sheets"][0]["cells"], cells)
        self.assertEqual(w["xml"]["xl/worksheets/sheet1.xml"].count("<f>"), 1)

    def test_what_is_not_read_is_counted(self):
        w = node("write", {"sheets": [{"name": "S", "cells": {"A1": 1}}]})
        out = io.BytesIO()
        with zipfile.ZipFile(io.BytesIO(base64.b64decode(w["b64"]))) as old, zipfile.ZipFile(out, "w") as new:
            for n in old.namelist():
                part = old.read(n)
                if n == "xl/worksheets/sheet1.xml":
                    part = part.replace(b"</sheetData>", b'</sheetData><conditionalFormatting sqref="A1"><cfRule type="dataBar" priority="1"/>'
                                        b'</conditionalFormatting><dataValidations><dataValidation type="whole" sqref="A1"><formula1>1</formula1>'
                                        b'</dataValidation></dataValidations><drawing/>')
                new.writestr(n, part)
        lost = node("read", base64.b64encode(out.getvalue()).decode())["sheets"][0]["lost"]
        self.assertEqual(lost, {"drawings": True, "rules": 1, "lists": 1, "merges": 0, "tables": 0, "protect": 0})


if __name__ == "__main__":
    unittest.main()
