"""The dashboard's History, its saves and looks (an existing Dashboard type, done the Hermes way)."""

import json
import os
import shutil
import subprocess
import sys
import tempfile
import _tmp  # noqa: F401  (this run's temporary files go in one folder, removed at exit)
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PLUGIN = ROOT / "plugin"
sys.path.insert(0, str(PLUGIN))
os.environ.setdefault("HERMES_ARTIFACTS_DIR", tempfile.mkdtemp(prefix="hermes-artifacts-test-"))

from hermes_artifacts import api, history, store  # noqa: E402

NODE = shutil.which("node")
SPEC = {"title": "Orders", "params": {"region": ""},
        "datasets": {"monthly": {"title": "Orders per month", "source": {"kind": "file", "path": "data/m.csv"}}}}


def op(aid, name, **args):
    return api.handle("POST", f"artifacts/{aid}/op", {}, {"op": name, "args": args})


class HistoryTests(unittest.TestCase):
    def setUp(self):
        self.aid = store.publish(title="H", type="dashboard", files={"dashboard.json": SPEC, "index.html": "<h1>A</h1>\n<p>one</p>",
                                                                     "data/m.csv": "m,n\n1,2\n"})["id"]

    def test_who_and_what_changed(self):
        s2 = json.loads(json.dumps(SPEC))
        s2["datasets"]["regions"] = {"title": "By region", "source": {"kind": "rows", "rows": []}}
        s2["params"] = {"region": "South"}
        store.publish(aid=self.aid, base=True, files={"dashboard.json": s2}, by="hermes")
        store.publish(aid=self.aid, base=True, files={"index.html": "<h1>A</h1>\n<p>two</p>"}, by="user")
        vs = history.versions(self.aid)
        self.assertEqual([v["n"] for v in vs], [3, 2, 1])
        self.assertEqual(vs[0]["by"], "user")
        self.assertEqual(vs[0]["summary"], {"what": "edited", "things": [{"t": "page"}]})
        self.assertEqual(vs[1]["summary"]["things"], [{"t": "source", "name": "By region", "kind": "added"}, {"t": "filters"}])
        self.assertEqual(vs[2]["summary"], {"what": "created"})
        d = history.diff(self.aid, 3)
        self.assertEqual(d["changes"][0]["name"], "index.html")
        self.assertIn("-<p>one</p>", d["changes"][0]["lines"])
        self.assertIn("+<p>two</p>", d["changes"][0]["lines"])

    def test_a_look_saved_by_the_page_is_only_the_look(self):
        # The page writes dashboard.json back through JSON.stringify: 198.0 comes back as 198, which is no change.
        s1 = json.loads(json.dumps(SPEC))
        s1["datasets"]["monthly"]["rows"] = [{"n": 198.0}]
        store.publish(aid=self.aid, base=True, files={"dashboard.json": json.dumps(s1)}, by="hermes")
        s2 = json.loads(json.dumps(s1).replace("198.0", "198"))
        s2["look"] = {"system": {"name": "Ocean"}}
        store.publish(aid=self.aid, base=True, files={"dashboard.json": json.dumps(s2)}, by="user")
        self.assertEqual(history.versions(self.aid)[0]["summary"], {"what": "edited", "things": [{"t": "look"}]})

    def test_restore_is_a_new_version(self):
        store.publish(aid=self.aid, base=True, files={"index.html": "<p>gone</p>"})
        r = op(self.aid, "history.restore", version=1)
        self.assertEqual((r["version"], r["restored"]), (3, 1))
        self.assertIn("one", store.read_file(self.aid, "index.html").decode())
        self.assertEqual(history.versions(self.aid)[0]["summary"], {"what": "restored", "restored": 1})

    def test_an_old_drafts_files_are_files_never_the_page(self):
        # Versions before 0.20.0 wrote drafts beside the page; History names them as the files they are.
        store.publish(aid=self.aid, base=True, files={"drafts/d1/request.json": {"format": "scrollyteller"}}, by="user")
        self.assertEqual(history.versions(self.aid)[0]["summary"]["things"], [{"t": "files", "n": 1, "name": "drafts/d1/request.json"}])
        store.publish(aid=self.aid, base=True, files={"drafts/d1/index.html": "<p>d</p>"}, by="hermes")
        self.assertEqual(history.versions(self.aid)[0]["summary"]["things"], [{"t": "files", "n": 1, "name": "drafts/d1/index.html"}])


class SaveTests(unittest.TestCase):
    def setUp(self):
        self.aid = store.publish(title="S", type="dashboard", files={"dashboard.json": SPEC, "index.html": "<p>x</p>", "data/m.csv": "m\n1\n"})["id"]

    def test_what_a_dashboard_page_may_save(self):
        for files in ({"dashboard.json": json.dumps(SPEC)}, {"index.html": "<p>y</p>"}, {"data/m.csv": "m\n2\n", "data/m2.json": "[]"}):
            self.assertTrue(op(self.aid, "save", files=files)["ok"], files)
        for files in ({"data/../x.csv": "a"}, {"drafts/d1/index.html": "a"}, {"drafts/d1/request.json": "{}"}, {"run.py": "a"}, {"data/x.exe": "a"}):
            with self.assertRaises(api.ApiError, msg=files):
                op(self.aid, "save", files=files)


DESIGN = r"""
const fs = require('fs');
const hex = (c) => { const m = /^#([0-9a-f]{6})$/i.exec(c.trim()); if (!m) return ''; const v = parseInt(m[1], 16); return 'rgb(' + (v >> 16) + ', ' + ((v >> 8) & 255) + ', ' + (v & 255) + ')'; };
const el = () => ({ style: {}, setAttribute() {}, appendChild() {} });
global.document = { createElement: () => { const e = el(); const s = {}; Object.defineProperty(e.style, 'color', { get: () => s.c || '', set: (v) => { s.c = hex(v) ? v : ''; } }); return e; },
  documentElement: { appendChild() {}, style: { setProperty() {} }, getAttribute: () => null, setAttribute() {} }, head: { appendChild() {} } };
global.getComputedStyle = (e) => ({ color: hex(e.style.color) });
global.window = { kit: { hostTheme() {} } };
eval(fs.readFileSync(process.argv[1], 'utf8'));
const K = window.dashDesignKit;
const KEYS = ['ground', 'card', 'text', 'muted', 'border', 'good', 'warning', 'bad'];
const asIs = (set, out) => !!out && KEYS.every((k) => out[k] === set[k]) && JSON.stringify(out.charts) === JSON.stringify(set.charts);
const looks = {};
Object.keys(K.LOOKS).forEach((n) => { const c = K.check(K.LOOKS[n]); looks[n] = { light: asIs(K.LOOKS[n].light, c && c.light), dark: asIs(K.LOOKS[n].dark, c && c.dark) }; });
const bad = K.check({ light: { ground: '#333333', text: '#000000' } });
const fixed = K.check({ light: { ground: '#dddddd', card: '#111111', text: '#dddddd', charts: ['#dddddd', '#0d9488'] } });
const min = 60 * 1000;
const refresh = {
  off: K.refreshDue('off', 0, 120 * min, false), open: K.refreshDue(undefined, 0, 120 * min, false), junk: K.refreshDue('2s', 0, 120 * min, false),
  fiveEarly: K.refreshDue('5m', 0, 4 * min, false), fiveDue: K.refreshDue('5m', 0, 5 * min, false), fiveHidden: K.refreshDue('5m', 0, 50 * min, true),
  hourEarly: K.refreshDue('1h', 0, 59 * min, false), hourDue: K.refreshDue('1h', 0, 61 * min, false), settings: Object.keys(K.REFRESH) };
const ocean = K.tweak(K.LOOKS.Mist, { charts: 'Ocean' }), sized = K.tweak(ocean, { size: 'large' }), round = K.tweak(sized, { corners: 99 });
const props = {
  oceanCharts: ocean.light.charts[0], oceanGround: ocean.light.ground, oceanWorn: !!K.check(ocean),
  serif: K.tweak(null, { font: 'serif' }).fonts.text, fontBack: K.tweak(K.tweak(null, { font: 'mono' }), { font: 'default' }).fonts,
  ground: ['#eef2ff', '#102030'].map(ground => (l => [l.light.ground, l.dark.ground])(K.tweak(K.LOOKS.Mist, { ground }))),
  corners: round.corners, cornersWorn: K.check(round).corners, junk: JSON.stringify(K.tweak(null, { font: 'Comic', size: 'huge', charts: 'Nope' })) === JSON.stringify(K.tweak(null, {})),
  alone: [{ charts: 'Ocean' }, { ground: '#eef2ff' }, { ground: '#102030' }, { font: 'serif' }, { corners: 4 }, { size: 'small' }, { size: 'default' }].map(c => { const l = K.tweak(null, c); return [Object.keys(l), Object.keys(l.light || {}), Object.keys(l.dark || {}), !!K.check(l)]; }),
  current: K.current(round), currentNone: K.current(null), currentOwn: K.current({ light: { ground: '#ffffff', charts: ['#123456'] }, fonts: { text: 'Inter' } }),
  sizesWorn: K.check(sized).sizes };
const charts = {};
Object.keys(K.LOOKS).forEach((n) => { charts[n] = { light: K.LOOKS[n].light.charts, dark: K.LOOKS[n].dark.charts }; });
console.log(JSON.stringify({ looks, charts, mist: K.LOOKS.Mist, bad, fixed: fixed && fixed.light, refresh, props }));
"""


def oklab_distance(hex_a, hex_b):
    """How far apart two #rrggbb colours look: Euclidean distance in OKLab (0.15 and more reads as clearly different)."""
    def oklab(hex_color):
        linear = []
        for i in (1, 3, 5):
            c = int(hex_color[i:i + 2], 16) / 255
            linear.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
        r, g, b = linear
        l = (0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b) ** (1 / 3)
        m = (0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b) ** (1 / 3)
        s = (0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b) ** (1 / 3)
        return (0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
                1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
                0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s)
    return sum((p - q) ** 2 for p, q in zip(oklab(hex_a), oklab(hex_b))) ** 0.5


@unittest.skipIf(NODE is None, "node not installed")
class DesignKitTests(unittest.TestCase):
    def test_looks(self):
        r = subprocess.run([NODE, "-e", DESIGN, str(PLUGIN / "hermes_artifacts" / "types" / "dashboard" / "design.js")],
                           capture_output=True, text=True, timeout=60)
        self.assertEqual(r.returncode, 0, r.stderr)
        out = json.loads(r.stdout.strip().splitlines()[-1])
        # Every ready-made look is worn exactly as written, in light and dark (no value fixed or dropped).
        self.assertEqual(out["looks"], {n: {"light": True, "dark": True} for n in ("Mist", "Ocean", "Meadow")})
        # Mist is the kit's own palette (types/_kit/kit.css), the plugin's one fallback family.
        self.assertEqual((out["mist"]["light"]["ground"], out["mist"]["light"]["charts"][0], out["mist"]["dark"]["charts"][0]),
                         ("#f5f7fa", "#0d9488", "#2dd4bf"))
        # Neighbouring series (1 and 2 above all: a two-line chart) can be told apart in every ready-made look.
        for name, modes in out["charts"].items():
            for mode, colors in modes.items():
                for first, second in zip(colors, colors[1:]):
                    self.assertGreaterEqual(oklab_distance(first, second), 0.15, (name, mode, first, second))
        self.assertIsNone(out["bad"])  # a light ground far too dark drops the set
        f = out["fixed"]
        self.assertGreater(int(f["ground"][1:3], 16), 0xdd)  # moved toward white until it fits
        self.assertEqual(f["card"], f["ground"])  # a card darker than #ccc is the ground
        self.assertEqual(f["text"], "#000000")  # text without 4.5:1 becomes black
        self.assertEqual(f["charts"][0], None)  # a chart color without 1.5:1 is left to the dashboard
        self.assertEqual(f["charts"][1], "#0d9488")
        # Load new data: only the timed settings run again by themselves, after their interval, never while hidden.
        rf = out["refresh"]
        self.assertEqual(rf.pop("settings"), ["off", "open", "5m", "1h"])
        self.assertEqual(rf, {"off": False, "open": False, "junk": False, "fiveEarly": False, "fiveDue": True, "fiveHidden": False,
                              "hourEarly": False, "hourDue": True})
        # Properties: a change is a whole, checked look; ready-made chart colors on the dashboard's own ground.
        # A page colour goes into the theme shown (light here); one that theme cannot have changes nothing.
        self.assertEqual(out["props"]["ground"], [["#eef2ff", "#0e131a"], ["#f5f7fa", "#0e131a"]])
        p = out["props"]
        self.assertEqual((p["oceanCharts"], p["oceanGround"], p["oceanWorn"]), ("#1d4e89", "#f5f7fa", True))
        self.assertEqual(p["serif"], "Georgia, Times New Roman, serif")
        self.assertIsNone(p.get("fontBack"))  # Default removes the fonts: the dashboard's own
        self.assertEqual((p["corners"], p["cornersWorn"]), ("32px", "32px"))  # clamped to what the look allows
        self.assertTrue(p["junk"])  # unknown values change nothing
        self.assertEqual(p["sizesWorn"], {"caption": "13px", "body": "16px", "heading": "17px", "title": "30px"})
        self.assertEqual(p["current"], {"charts": "Ocean", "font": "default", "size": "large", "corners": 32})
        # With no look, each change is stored alone (light is the theme shown here).
        self.assertEqual(p["alone"], [[["light", "dark"], ["charts"], ["charts"], True], [["light"], ["ground"], [], True], [[], [], [], False], [["fonts"], [], [], True],
                                      [["corners"], [], [], True], [["sizes"], [], [], True], [[], [], [], False]])
        self.assertEqual(p["currentNone"], {"charts": "", "font": "default", "size": "default", "corners": None})
        self.assertEqual(p["currentOwn"], {"charts": "", "font": "", "size": "default", "corners": None})


class BannerTests(unittest.TestCase):
    def test_banner_words_wrap_clear_of_their_buttons(self):
        # Docked beside the chat the pane is narrow: the words of a connector or failure banner wrap in their own
        # column with a gap, and the buttons ("Show the command", Retry) go under them instead of into them.
        d = PLUGIN / "hermes_artifacts" / "types" / "dashboard"
        js, css = (d / "dashboard.js").read_text("utf-8"), (d / "dashboard.css").read_text("utf-8")
        self.assertEqual(js.count('h("div", { "class": "dash-conn-text" }'), 2)
        self.assertIn('h("span", { "class": "dash-notice-text"', js)
        self.assertNotIn('style: "flex:1;min-width:0"', js[js.index("function connBanner("):js.index("function banner(")])
        self.assertIn(".dash-conn-row { display: flex; align-items: center; gap: 8px 12px; flex-wrap: wrap; }", css)
        self.assertIn(".dash-conn-text { flex: 1 1 260px; min-width: 0; overflow-wrap: anywhere; }", css)
        self.assertIn(".dash-conn-row > .kit-btn { flex-shrink: 0; }", css)
        self.assertIn(".dash-notice-text { flex: 1 1 220px; min-width: 0; overflow-wrap: anywhere; }", css)


KPI4 = {"title": "Orders", "params": {"region": ""},
        "datasets": {"r": {"title": "Regions", "source": {"kind": "rows", "rows": [{"region": "North", "orders": 41}, {"region": "South", "orders": 17}]}}},
        "layout": [{"type": "filters", "items": [{"param": "region", "label": "Region", "input": "select", "options": {"source": "r", "field": "region"}}]},
                   {"type": "kpis", "items": [{"label": "A", "source": "r", "field": "orders", "agg": "sum", "format": "int"},
                                              {"label": "B", "source": "r", "field": "orders", "agg": "sum", "format": "int"},
                                              {"label": "C", "source": "r", "field": "orders", "agg": "sum", "format": "int"},
                                              {"label": "Region selected", "source": "r", "field": "orders", "agg": "sum", "format": "int",
                                               "note": "orders in {param:region}"}]}]}


class DashboardInTheBrowser(unittest.TestCase):
    """Round 3: Full screen did not end on Esc, a KPI note read "orders in" with the region on All, and four KPIs
    went 3 + 1 at 1000 px. Esc ends full screen, the note names the "all" choice in words ("all regions", not "All"),
    four KPIs go 4 or 2 + 2."""

    def test_esc_note_and_balance(self):
        sys.path.insert(0, str(ROOT / "tests"))
        import _browser as B
        if not B.AVAILABLE:
            self.skipTest("Chrome or node is not installed")
        host = B.Host()
        try:
            aid = store.publish(title="Orders", type="dashboard", files={"dashboard.json": KPI4})["id"]
            out = {}
            for w in (560, 760, 1000, 1500):
                r = B.drive(f"await api.size({w}, 760); await api.go({json.dumps(host.url(aid))}, 800); await api.sleep(2000)\n" + """
                  const rows = await api.frame('(() => { const t = [...document.querySelectorAll(".c-kpi")].map(e => Math.round(e.getBoundingClientRect().top)); const m = {}; t.forEach(x => m[x] = (m[x] || 0) + 1); return Object.values(m) })()')
                  const note = await api.frame('[...document.querySelectorAll(".c-kpi-note")].map(e => e.textContent.trim()).filter(Boolean)')
                  const full = () => api.top('!!window.__ops.filter(o => o.op === "chrome" && o.args.view).pop().args.view.find(row => row.id === "full").on')
                  await api.top('window.__post("view-command", { id: "full" })'); await api.sleep(200)
                  const on = await full(); await api.clickIn('document.querySelector(".c-kpi")'); await api.key('Escape', 'Escape', 27); await api.sleep(200)
                  return { rows, note, on, off: await full() }
                """)
                self.assertIsNone(r.get("err"), r)
                out[w] = r["out"]
        finally:
            host.close()
        for w, o in out.items():
            self.assertNotIn(1, o["rows"][-1:] if len(o["rows"]) > 1 else [], (w, o["rows"]))   # no KPI alone on the last row
            # the "all" choice in words, from the filter's own label (round V2: "orders in All")
            self.assertIn(o["note"], (["orders in all regions"], ["orders in minden region"]), w)
            self.assertEqual((o["on"], o["off"]), (True, False), w)

    def test_every_load_starts_on_the_default_filters(self):
        """0.20.0 (owner: every reopen loads the default view): filters were kept per artifact and came back.
        A load ignores what older versions kept, and a change is no longer kept."""
        sys.path.insert(0, str(ROOT / "tests"))
        import _browser as B
        if not B.AVAILABLE:
            self.skipTest("Chrome or node is not installed")
        host = B.Host()
        try:
            aid = store.publish(title="Kept", type="dashboard", files={"dashboard.json": SPEC, "index.html": "<p id='live'>live</p>", "data/m.csv": "m,n\n1,2\n"})["id"]
            store.kv_set(aid, "dash.params", {"region": "South"})
            r = B.drive(f"await api.size(1000, 700); await api.go({json.dumps(host.url(aid))}, 800); await api.sleep(2000)\n" + """
              const first = await api.frame('dash.params()')
              await api.frame('dash.setParams({ region: "East" })'); await api.sleep(150)
              return { first, now: await api.frame('dash.params()') }
            """)
            self.assertIsNone(r.get("err"), r)
        finally:
            host.close()
        self.assertEqual(r["out"]["first"], {"region": ""})
        self.assertEqual(r["out"]["now"], {"region": "East"})  # a change still works, for this session
        self.assertEqual(store.kv_all(aid).get("dash.params"), {"region": "South"})  # not written by the change

    def test_an_old_draft_left_beside_it_opens_as_the_plain_dashboard(self):
        """0.20.0 (owner): drafts are retired. A dashboard an older version left a draft in (drafts/<id>/ with its
        request, page, filters and sources) opens as the dashboard itself: its page, its filter defaults (Reset goes
        back to them), no draft bar, nothing of the draft drawn."""
        sys.path.insert(0, str(ROOT / "tests"))
        import _browser as B
        if not B.AVAILABLE:
            self.skipTest("Chrome or node is not installed")
        host = B.Host()
        try:
            spec = dict(SPEC, params={"region": "", "year": "2026"})
            aid = store.publish(title="Old", type="dashboard", files={"dashboard.json": spec, "index.html": "<p id='live'>live</p>", "data/m.csv": "m,n\n1,2\n",
                                                                  "drafts/d1/request.json": {"format": "scrollyteller", "at": "2026-11-06T10:00:00Z"},
                                                                  "drafts/d1/index.html": "<p id='dr'>draft</p>",
                                                                  "drafts/d1/params.json": {"region": "West"},
                                                                  "drafts/d1/datasets.json": {"extra": {"title": "Extra", "source": {"kind": "rows", "rows": []}}}})["id"]
            r = B.drive(f"await api.size(1000, 700); await api.go({json.dumps(host.url(aid))}, 800); await api.sleep(2000)\n" + """
              const first = await api.frame('({ params: dash.params(), live: !!document.getElementById("live"), draft: !!document.getElementById("dr"),'
                + ' bars: [...document.querySelectorAll(".dash-notice")].map(e => e.textContent.trim()) })')
              await api.frame('dash.setParams({ region: "East", year: "2025" }); dash.resetParams()')
              return { first, reset: await api.frame('dash.params()') }
            """)
            self.assertIsNone(r.get("err"), r)
        finally:
            host.close()
        want = {"region": "", "year": "2026"}
        self.assertEqual(r["out"]["first"], {"params": want, "live": True, "draft": False, "bars": []})
        self.assertEqual(r["out"]["reset"], want)



if __name__ == "__main__":
    unittest.main()
