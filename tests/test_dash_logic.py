"""The dashboard editor's pure rules (types/dashboard/dash-logic.js), run in node: a text's marks and figures read and
written back, where a tile is, and what a new one starts with."""

import json
import shutil
import subprocess
import time
import unittest
from pathlib import Path

LOGIC = Path(__file__).resolve().parent.parent / "plugin" / "hermes_artifacts" / "types" / "dashboard" / "dash-logic.js"
NODE = shutil.which("node")
RUN = r"""
global.window = {};
eval(require('fs').readFileSync(process.argv[1], 'utf8'));
const L = window.dashLogic, calls = JSON.parse(require('fs').readFileSync(0, 'utf8'));
console.log(JSON.stringify(calls.map(([fn, ...args]) => { const r = L[fn](...args); return r === undefined ? args[0] : r; })));
"""
FUZZ = r"""
global.window = {};
eval(require('fs').readFileSync(process.argv[1], 'utf8'));
const L = window.dashLogic;
let seed = 7;
const pick = list => list[(seed = (seed * 1103515245 + 12345) % 2147483648) % list.length];
const look = r => [!!r.bold, !!r.italic, r.href || ''];
const shape = runs => { const out = []; runs.forEach(r => { const last = out[out.length - 1];
  if (r.text != null && last && last[0] != null && JSON.stringify(last.slice(2)) === JSON.stringify(look(r))) last[0] += r.text; else out.push([r.text ?? null, r.token ?? null, ...look(r)]); }); return JSON.stringify(out); };
const bad = [];
for (let i = 0; i < 20000; i++) {
  const marks = i % 4 !== 0, runs = [];
  for (let n = 1 + i % 4; n; n--) {
    const run = i % 7 === n ? { token: pick(['{orders}', '{param:region}']) } : { text: Array.from({ length: 1 + i % 5 }, () => pick([...'ab *[]{}\\()', '{x}'])).join('') };
    if (marks) { if (pick([0, 1])) run.bold = true; if (pick([0, 1])) run.italic = true; if (pick([0, 0, 1])) run.href = 'https://example.com/' + pick(['a', 'b*c', 'd]']); }
    runs.push(run);
  }
  const text = L.writeRuns(runs, marks), back = L.parseRuns(text, marks);
  if (shape(back) !== shape(runs)) bad.push([runs, text, back]);
}
console.log(JSON.stringify({ bad: bad.length, some: bad.slice(0, 3) }));
"""


def node(script, given=""):
    out = subprocess.run([NODE, "-e", script, str(LOGIC)], input=given, capture_output=True, text=True, encoding="utf-8", check=True)
    return json.loads(out.stdout)


def run(*calls):
    return node(RUN, json.dumps(calls))


@unittest.skipUnless(NODE, "node is not installed")
class DashLogicTests(unittest.TestCase):
    def test_whatever_is_typed_reads_back_the_same(self):
        self.assertEqual(node(FUZZ), {"bad": 0, "some": []})

    def test_a_long_text_of_signs_is_read_at_once(self):
        texts = ["\\" * 100_000, "*a* " * 50_000, "[" * 40_000, "[a](https://" * 4_000, "**a" * 50_000]
        started = time.time()
        read = run(*(["parseRuns", text] for text in texts))
        run(*(["writeRuns", [{"text": text}]] for text in texts))
        self.assertLess(time.time() - started, 12)
        self.assertEqual(read[0], [{"text": texts[0]}])
        self.assertEqual(read[1][:2], [{"text": "a", "italic": True}, {"text": " "}])
        self.assertEqual(len(read[1]), 100_000)

    def test_a_text_is_stored_as_plainly_as_it_can_be(self):
        text = "**Note:** {orders} orders, *see* [the docs](https://example.com/a) 2 * 3 C:\\temp\\"
        self.assertEqual(run(["writeRuns", run(["parseRuns", text])[0]])[0], text)
        self.assertEqual(run(["writeRuns", [{"text": "5*4*3"}]], ["writeRuns", [{"text": "a {b} c"}], False], ["writeRuns", [{"text": "2*3*4"}], False]),
                         ["5\\*4\\*3", "a \\{b} c", "2*3*4"])

    def test_a_tile_is_found_by_its_path(self):
        layout = [{"type": "header"}, {"type": "grid", "items": [{"type": "kpis", "items": [{"id": "a"}, {"id": "b"}]}]}]
        inner, top, gone = run(["placeOf", layout, "1.items.0.items.1"], ["placeOf", layout, "0"], ["placeOf", layout, "1.items.4"])
        self.assertEqual((inner["block"], inner["index"], len(inner["list"]), top["index"], gone), ({"id": "b"}, 1, 2, 0, None))

    def test_a_width_is_written_only_where_it_is_not_the_blocks_own(self):
        self.assertEqual(run(["setWidth", {"type": "chart", "width": "full"}, "half"], ["setWidth", {"type": "text"}, "half"], ["widthOf", {"type": "chart"}],
                             ["widthOf", {"type": "kpis"}]), [{"type": "chart"}, {"type": "text", "width": "half"}, "half", None])

    def test_a_new_tile_starts_with_fields_that_show_something(self):
        rows = [{"month": "2026-01", "region": "North", "year": 2026, "orders": "1 200"}, {"month": "2026-01", "region": "South", "year": 2026, "orders": "80,5"}]
        source = {"id": "m", "title": "Monthly", "columns": ["month", "region", "year", "orders"], "rows": rows}
        chart, kpi, table = run(["starterTile", "chart", source], ["starterTile", "kpi", source], ["starterTile", "table", source])
        self.assertEqual((chart["kind"], chart["x"], chart["y"], chart["agg"]), ("line", "month", "orders", "sum"))
        self.assertEqual((kpi["field"], kpi["agg"]), ("orders", "sum"))
        self.assertEqual(table["columns"][-1], {"field": "orders", "format": "number"})
        words_only = {"id": "w", "title": "Words", "columns": ["name"], "rows": [{"name": "a"}, {"name": "b"}]}
        self.assertEqual(run(["starterTile", "chart", words_only])[0]["agg"], "count")

    def test_a_series_is_a_column_its_aggregation_can_use(self):
        columns = ["id", "day", "orders", "none"]
        rows = [{"id": "a-1", "day": "2026-01-05", "orders": None}, {"id": "a-2", "day": "2026-01-12", "orders": "1,234.5"}]
        usable = lambda *more: run(["valueColumns", columns, *more])[0]
        self.assertEqual([usable(rows, agg) for agg in ("sum", "avg", "min", "max", "first", "last", None)], [["orders"]] * 7)
        self.assertEqual([usable(rows, agg) for agg in ("count", "countDistinct")], [columns] * 2)
        self.assertEqual(usable([], "sum"), columns)  # nothing read yet: nothing to tell them apart by

    def test_a_new_filter_is_followed_by_the_tiles_of_its_source(self):
        made = run(["starterFilter", "m", "Sales region", ["Sales_region"]])[0]
        self.assertEqual(made["param"], "Sales_region2")
        blocks = [{"type": "chart", "source": "m", "where": {"year": 2026}}, {"type": "table", "source": "other"},
                  {"type": "kpis", "items": [{"source": "m"}, {"source": "m", "where": {"Sales region": "North"}}]}]
        out = run(["applyFilter", blocks, made])[0]
        self.assertEqual(out[0]["where"], {"year": 2026, "Sales region": "{Sales_region2}"})
        self.assertNotIn("where", out[1])
        self.assertEqual([k["where"] for k in out[2]["items"]], [{"Sales region": "{Sales_region2}"}, {"Sales region": "North"}])
        self.assertEqual(run(["dropParam", out, "Sales_region2"])[0], blocks)

    def test_a_dragged_tile_lands_beside_or_across_its_neighbours(self):
        box = lambda left, top, right, bottom: {"left": left, "top": top, "right": right, "bottom": bottom}
        page = [box(0, 0, 200, 50), box(0, 60, 95, 160), box(105, 60, 200, 160), box(0, 170, 200, 220)]
        places = run(["dropPlace", page, 100, 10], ["dropPlace", page, 90, 100], ["dropPlace", page, 110, 100], ["dropPlace", page, 50, 400])
        self.assertEqual([p["index"] for p in places], [0, 2, 2, 4])
        self.assertEqual([p["line"] for p in places[1:]], [{"left": 95, "top": 60, "width": 0, "height": 100}, {"left": 105, "top": 60, "width": 0, "height": 100},
                                                          {"left": 0, "top": 220, "width": 200, "height": 0}])

    def test_another_source_keeps_the_fields_it_has(self):
        columns = {"id": "b", "columns": ["month", "orders"], "rows": [{"month": "2026-01", "orders": 1}, {"month": "2026-02", "orders": 2}]}
        chart = {"type": "chart", "source": "a", "x": "month", "y": "orders", "sort": "-orders", "where": {"region": "{region}"}, "title": "Mine"}
        kept, fresh = run(["setSource", chart, "chart", columns], ["setSource", dict(chart, y="sales", sort="sales"), "chart", columns])
        self.assertEqual(kept, {"type": "chart", "source": "b", "x": "month", "y": "orders", "sort": "-orders", "title": "Mine"})
        self.assertEqual((fresh["y"], fresh["title"], "sort" in fresh), ("orders", "Mine", False))

    def test_a_date_range(self):
        inside = [("2026-01-05", "2026-01-05", "2026-01-05"), ("2026-01", "2026-01-20", ""), ("2026-01-31T23:00:00", "", "2026-01-31"), ("2026", "2026-05-01", "2026-06-01")]
        outside = [("2026-01-04", "2026-01-05", ""), ("2026-02", "", "2026-01-31"), (None, "2026-01-01", ""), ("soon", "", "2026-01-01")]
        self.assertEqual(run(*[["inRange", *case] for case in inside + outside]), [True] * 4 + [False] * 4)
        days, layout = [{"day": "2026-01-05", "n": 1}], [{"type": "table", "source": "s", "where": {"region": "x"}}, {"type": "table", "source": "s"}]
        made = run(["starterFilter", "s", "day", ["day"], days])[0]
        self.assertEqual((made["param"], made["to"], made["input"]), ("day2", "day2_to", "daterange"))
        self.assertNotIn("to", run(["starterFilter", "s", "n", [], days])[0])
        followed = run(["applyFilter", layout, made])[0]
        self.assertEqual(followed[1]["where"], {"day": {"from": "{day2}", "to": "{day2_to}"}})
        self.assertEqual(run(["dropParam", run(["dropParam", followed, "day2"])[0], "day2_to"])[0][1].get("where", {}), {})

    def test_the_filter_a_chart_sets(self):
        filters = {"type": "filters", "items": [{"param": "from", "to": "until", "input": "daterange", "options": {"source": "s", "field": "day"}},
                                                {"param": "area", "input": "select", "options": ["North"]}, {"param": "kind", "input": "select", "options": {"source": "s", "field": "kind"}}]}
        layout = [filters, {"type": "grid", "items": [{"type": "chart", "source": "s", "x": "region", "where": {"region": "{area}"}}]}]
        got = run(["filterFor", layout, "s", "region"], ["filterFor", layout, "s", "kind"], ["filterFor", layout, "s", "day"], ["filterFor", layout, "other", "kind"])
        self.assertEqual([f and f.get("param") for f in got], ["area", "kind", None, None])

    def test_the_bar_covers_no_words_where_it_has_room(self):
        def box(left, top, right, bottom):
            return {"left": left, "top": top, "right": right, "bottom": bottom}
        room, size = box(8, 48, 1192, 830), {"width": 120, "height": 36}
        tile = box(400, 300, 780, 420)
        above, value = box(400, 180, 780, 290), box(420, 320, 500, 360)
        at = run(["barPlace", size, tile, [], room], ["barPlace", size, tile, [above, value], room], ["barPlace", size, tile, [above, value, box(400, 430, 780, 600)], room])
        self.assertEqual([(p["left"], p["top"]) for p in at], [(400, 256), (400, 428), (656, 304)])
        self.assertEqual(run(["barPlace", size, box(400, 10, 780, 1200), [], room])[0], {"left": 400, "top": 48})


if __name__ == "__main__":
    unittest.main()
