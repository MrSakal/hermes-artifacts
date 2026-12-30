"""A dashboard's CSV download (separated in types/dashboard/dash-logic.js) is RFC 4180: a cell with a comma, a quote or
a line break is quoted (its quotes doubled), lines end with CRLF, and the dashboard's own reader
(parseDelimited, cut out of dashboard.js) reads it back cell for cell. Text a spreadsheet would run is kept as text."""

import json
import shutil
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DASH = ROOT / "plugin" / "hermes_artifacts" / "types" / "dashboard" / "dashboard.js"
LOGIC = DASH.with_name("dash-logic.js")
NODE = shutil.which("node")


def cut(src: str, name: str) -> str:
    """The source of `function name(...) {...}` (braces matched; these two hold no braces in strings)."""
    i = src.index("function " + name + "(")
    k = src.index("{", i)
    depth = 0
    for j in range(k, len(src)):
        if src[j] == "{":
            depth += 1
        elif src[j] == "}":
            depth -= 1
            if depth == 0:
                return src[i:j + 1]
    raise ValueError(name)


ROWS = [
    {"name": "plain", "note": "a, b", "n": 1},
    {"name": 'say "hi"', "note": "line one\nline two", "n": 2.5},
    {"name": "crlf\r\ninside", "note": '"', "n": None},
    {"name": " spaced ", "note": ",", "n": -3},
    {"name": "trailing quote\"", "note": "\"lead", "n": 0},
    {"name": "Ünïcödé · ő", "note": "tab\there", "n": 10},
]


@unittest.skipUnless(NODE, "node is not installed")
class DashboardCsv(unittest.TestCase):
    def test_its_history_names_every_kind_of_version(self):
        """The title menu has only this history for a dashboard, so it says what the host's own list would."""
        script = cut(DASH.read_text(encoding="utf-8").replace("\r\n", "\n"), "summaryText") + """
const T = { hKept: "kept", hAgain: "{when} again", hRestored: "back to {when}", hNoChange: "nothing" };
console.log(JSON.stringify([{ what: "kept" }, { what: "again", restored: 2 }, { what: "restored", restored: 2 }, { what: "described", text: "Adds May" }].map(s => summaryText(s, []))));
"""
        out = subprocess.run([NODE, "-e", script], capture_output=True, text=True, encoding="utf-8", timeout=60)
        self.assertEqual(json.loads(out.stdout), ["kept", "v2 again", "back to v2", "Adds May"], out.stderr)

    def test_round_trip_and_quoting(self):
        src = DASH.read_text(encoding="utf-8").replace("\r\n", "\n")
        script = LOGIC.read_text(encoding="utf-8").replace("window.", "globalThis.") + "\n" + cut(src, "parseDelimited") + """
const r = { columns: ["name", "note", "n"], rows: %s };
const text = dashLogic.separated(r, ",");
const back = parseDelimited("\\ufeff" + text, ",");
process.stdout.write(JSON.stringify({ text, back }));
""" % json.dumps(ROWS)
        out = subprocess.run([NODE, "-e", script], capture_output=True, text=True, encoding="utf-8", timeout=60)
        self.assertEqual(out.returncode, 0, out.stderr)
        got = json.loads(out.stdout)
        text, back = got["text"], got["back"]
        lines = text.split("\r\n")
        self.assertEqual(lines[0], "name,note,n")
        self.assertEqual(lines[1], 'plain,"a, b",1')
        self.assertIn('"say ""hi"""', text)
        self.assertEqual(back["columns"], ["name", "note", "n"])
        want = [{k: ("" if v is None else str(v)) for k, v in r.items()} for r in ROWS]
        self.assertEqual(back["rows"], want)

    def test_a_given_file_is_stored_as_the_reader_expects_it(self):
        """What "Replace with a file" keeps: the separator and the decimal comma told as the sheet's import tells them."""
        hungarian = 'Név;Összeg;Kód;Megjegyzés\r\nKő, Űr;1 234,5;1,2;"a ""b""; c"\r\nFő;-0,125;A1;=x\r\nŐr;12\u00a0345,678;B2;\r\nNő;7;C3;+36 30 123 4567\r\n'
        files = {"hungarian": [hungarian, ","], "tab": ["n\tv\nő\t2,75\nű\t1 000,5\n", "\t"], "tab as csv": ["n\tv\na, b\t2,75\n", ","], "one column": ["name\nKő, nagy\n", "\t"],
                 "comma": ['n,v\na,"1,234"\nb,"2,5"\n', ","], "point": ["n;v\na;1.5\nb;01,5\n", ","]}
        src = DASH.read_text(encoding="utf-8").replace("\r\n", "\n")
        sheet = LOGIC.parent.parent / "sheet" / "xlsx.js"
        script = LOGIC.read_text(encoding="utf-8").replace("window.", "globalThis.") + "\n" + cut(src, "parseDelimited") + """
const sheet = require(%s), out = {};
for (const [name, [text, own]] of Object.entries(%s)) {
  const read = dashLogic.givenTable(text, own, parseDelimited);
  out[name] = { text: read.text, rows: parseDelimited(read.text, own).rows.map(Object.values), told: read.table.rows.map(Object.values), cells: sheet.fromCsv(text).cells };
}
process.stdout.write(JSON.stringify(out));
""" % (json.dumps(str(sheet)), json.dumps(files))
        out = subprocess.run([NODE, "-"], input=script, capture_output=True, text=True, encoding="utf-8", timeout=60)
        self.assertEqual(out.returncode, 0, out.stderr)
        got = json.loads(out.stdout)
        self.assertEqual(got["hungarian"]["rows"], [["Kő, Űr", "1234.5", "1,2", 'a "b"; c'], ["Fő", "-0.125", "A1", "=x"], ["Őr", "12345.678", "B2", ""], ["Nő", "7", "C3", "+36 30 123 4567"]])
        self.assertEqual(got["tab"]["rows"], [["ő", "2.75"], ["ű", "1000.5"]])
        self.assertEqual(got["tab as csv"]["rows"], [["a, b", "2.75"]])
        self.assertEqual(got["point"]["rows"], [["a", "1.5"], ["b", "01,5"]])
        for name in ("comma", "one column"):  # in the reader's own form already: not touched
            self.assertEqual(got[name]["text"], files[name][0])
        for name, read in got.items():
            self.assertEqual(read["rows"], read["told"], name)
        # the same cells as the sheet's import finds, its numbers too
        self.assertEqual([got["hungarian"]["cells"][at] for at in ("A2", "B3", "D2")], ["Kő, Űr", -0.125, 'a "b"; c'])
        self.assertEqual(got["tab"]["cells"]["B2"], 2.75)

    def test_no_cell_becomes_a_formula(self):
        cells = ["=1+1", "+cmd|' /C calc'!A0", "-2+3", "@SUM(A1)", "\t=1", "\uff1dA1", "-5", "+36 30 123", "-1,234.5%", "-1e-5", "a=b", ""]
        script = LOGIC.read_text(encoding="utf-8").replace("window.", "globalThis.") + """
const table = { columns: ["=x"], rows: %s.map(v => ({ "=x": v })) };
process.stdout.write(JSON.stringify([dashLogic.separated(table, "\\t").split("\\n"), dashLogic.separated({ columns: ["n"], rows: [{ n: -7 }] }, ",")]));
""" % json.dumps(cells)
        out = subprocess.run([NODE, "-e", script], capture_output=True, text=True, encoding="utf-8", timeout=60)
        self.assertEqual(out.returncode, 0, out.stderr)
        lines, number = json.loads(out.stdout)
        self.assertEqual(lines, ["'=x", "'=1+1", "'+cmd|' /C calc'!A0", "'-2+3", "'@SUM(A1)", "' =1", "'\uff1dA1", "-5", "+36 30 123", "-1,234.5%", "-1e-5", "a=b", ""])
        self.assertEqual(number, "n\r\n-7")


if __name__ == "__main__":
    unittest.main()
