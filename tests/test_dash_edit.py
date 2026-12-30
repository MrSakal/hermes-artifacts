"""A dashboard edited by hand: its saves over a newer version (put together, or kept), and the page's edit mode."""

import json
import os
import sys
import tempfile
import _tmp  # noqa: F401  (this run's temporary files go in one folder, removed at exit)
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "plugin"))
os.environ.setdefault("HERMES_ARTIFACTS_DIR", tempfile.mkdtemp(prefix="hermes-artifacts-test-"))

from hermes_artifacts import api, history, merge, store  # noqa: E402

ROWS = [{"month": "2026-01", "orders": 10, "region": "North"}, {"month": "2026-02", "orders": 30, "region": "South"}]
SPEC = {"title": "Orders", "datasets": {"monthly": {"title": "Monthly", "source": {"kind": "rows", "rows": ROWS}},
                                        "live": {"title": "Live", "source": {"kind": "call", "tool": "mcp_x_run", "args": {"q": "a"}}}},
        "layout": [{"type": "header", "title": "Orders 2026", "subtitle": "{orders} orders so far"},
                   {"type": "kpis", "items": [{"id": "orders", "label": "Orders", "source": "monthly", "field": "orders", "agg": "sum", "format": "int"},
                                              {"id": "most", "label": "Most", "source": "monthly", "field": "orders", "agg": "max", "format": "int"}]},
                   {"type": "chart", "kind": "bar", "title": "Per month", "source": "monthly", "x": "month", "y": "orders"},
                   {"type": "table", "title": "By month", "source": "monthly", "columns": [{"field": "month", "label": "Month"}, {"field": "orders", "format": "int"}]},
                   {"type": "text", "text": "**Note:** counted at *noon*, see [the docs](https://example.com/a).\n\nSecond paragraph."}]}


def op(aid, name, **args):
    return api.handle("POST", f"artifacts/{aid}/op", {}, {"op": name, "args": args})


def copy(value):
    return json.loads(json.dumps(value))


class MergeTests(unittest.TestCase):
    def test_different_blocks_and_keys_go_together(self):
        mine, theirs = copy(SPEC), copy(SPEC)
        mine["layout"][2]["title"] = "Mine"
        mine["layout"].append({"type": "text", "text": "added here"})
        theirs["layout"][2]["kind"] = "line"
        theirs["layout"][0]["title"] = "Theirs"
        theirs["datasets"]["new"] = {"title": "New"}
        del theirs["layout"][3]
        out = merge.merge_values(SPEC, mine, theirs)
        self.assertEqual([b["type"] for b in out["layout"]], ["header", "kpis", "chart", "text", "text"])
        self.assertEqual((out["layout"][0]["title"], out["layout"][2]["title"], out["layout"][2]["kind"]), ("Theirs", "Mine", "line"))
        self.assertIn("new", out["datasets"])

    def test_the_same_part_changed_twice_clashes(self):
        mine, theirs = copy(SPEC), copy(SPEC)
        mine["layout"][2]["title"], theirs["layout"][2]["title"] = "Mine", "Theirs"
        with self.assertRaises(merge.Clash):
            merge.merge_values(SPEC, mine, theirs)
        with self.assertRaises(merge.Clash):  # deleted here, changed there
            merge.merge_lists(["a", "b"], ["a"], ["a", "B"])
        with self.assertRaises(merge.Clash):
            merge.merge_values({"on": 1}, {"on": True}, {"on": 2})

    def test_lists(self):
        merged = merge.merge_lists
        self.assertEqual(merged(list("abc"), list("cab"), list("abcd")), list("cabd"))  # moved here, added there
        self.assertEqual(merged(list("ab"), list("abx"), list("aby")), list("abyx"))  # both added at the end
        self.assertEqual(merged(list("ab"), list("abx"), list("abx")), list("abx"))  # the same addition, once
        self.assertEqual(merge.merge_file("index.html", "<p>a</p>\n<p>b</p>\n", "<p>A</p>\n<p>b</p>\n", "<p>a</p>\n<p>B</p>\n"), "<p>A</p>\n<p>B</p>\n")


class SaveOverTests(unittest.TestCase):
    def setUp(self):
        self.aid = store.publish(title="Orders", type="dashboard", files={"dashboard.json": SPEC})["id"]

    def spec(self, n=None):
        return json.loads(store.read_file(self.aid, "dashboard.json", n or store.get_meta(self.aid)["versions"][-1]["n"]))

    def save(self, change, base=1, edit="e1"):
        mine = copy(SPEC)
        change(mine["layout"])
        return op(self.aid, "save", base_version=base, files={"dashboard.json": json.dumps(mine)}, edit=edit)

    def theirs(self, change):
        spec = self.spec()
        change(spec["layout"])
        store.publish(aid=self.aid, base=True, files={"dashboard.json": spec})

    def test_an_edit_goes_on_top_of_a_newer_version(self):
        self.theirs(lambda layout: layout[2].update(kind="line"))
        for words in ("Mi", "Mine"):  # typed on: the page still knows only the version it opened
            r = self.save(lambda layout: layout[0].update(title=words))
            self.assertTrue(r["ok"] and r["merged"], r)
        self.assertEqual((self.spec()["layout"][0]["title"], self.spec()["layout"][2]["kind"]), ("Mine", "line"))
        self.assertEqual(len(store.get_meta(self.aid)["versions"]), 3)  # one session, one version

    def test_the_same_part_changed_is_kept_as_a_version(self):
        self.theirs(lambda layout: layout[0].update(title="Theirs"))
        r = self.save(lambda layout: layout[0].update(title="Mine"))
        self.assertEqual((self.spec(r["kept"])["layout"][0]["title"], self.spec()["layout"][0]["title"]), ("Mine", "Theirs"))

    def test_a_query_edit_over_a_version_that_left_the_query_alone(self):
        self.theirs(lambda layout: layout[0].update(title="Theirs"))
        r = op(self.aid, "dataset.edit", id="live", args={"q": "b"}, base_version=1)
        self.assertTrue(r["ok"] and r["merged"], r)
        self.assertEqual((self.spec()["datasets"]["live"]["source"]["args"], self.spec()["layout"][0]["title"]), ({"q": "b"}, "Theirs"))
        self.assertTrue(op(self.aid, "dataset.edit", id="live", args={"q": "c"}, base_version=1)["conflict"])


PAGE = """<style>.card { padding: 10px }</style>
<!-- kept -->
<h1 id="top" onclick="x()">Orders <b class="k">2026</b></h1>
<p>See <a href="https://example.com/" target="_blank">the report</a> of the <em>year</em>.</p>
<div class="grid"><div class="card" id="one"><h2>First</h2><div data-draw="figure" data-source="monthly"></div></div>
<div class="card" id="two"><h2>Second</h2><p id="written"></p></div></div>
<script>dash.draw("figure", el => { el.textContent = "40 orders" }); document.getElementById("written").textContent = "by code"</script>"""

STEPS = r"""
const q = s => 'document.querySelector(' + JSON.stringify(s) + ')', named = (scope, words) => '[...document.querySelectorAll(' + JSON.stringify(scope) + ')].find(e => (e.getAttribute("aria-label") || e.textContent).trim() === ' + JSON.stringify(words) + ')';
const click = async (el, ms) => { await api.clickIn(el); await api.sleep(ms || 150) }, menu = async words => { const at = await box(named('.kit-ml', words)); await api.mouse(at[0] + 20, at[1] + 10); await api.sleep(250) };
// a menu's item is pressed where it is: a scroll closes the menu
const edit = () => click(named('.dash-pill button', 'Edit'), 250), grip = item => click(q('.dash-grip')).then(() => menu(item));
const box = el => api.frame('(() => { const b = ' + el + '.getBoundingClientRect(); return [b.left, b.top, b.width, b.height] })()');
const ctrl = (key, vk, shift) => api.key(key, 'Key' + key.toUpperCase(), vk, 2 + (shift ? 8 : 0)).then(() => api.sleep(200));
const saves = () => api.top('window.__ops.filter(o => o.op === "save").length'), saved = async n => { for (let i = 0; i < 60 && await api.top('window.__ops.filter(o => o.op === "save").length') < n; i++) await api.sleep(100); await api.sleep(400) };
const waits = () => api.top('(window.__events.filter(e => e.event === "editing").pop() || { detail: {} }).detail.on === true');
const text = s => api.frame(q(s) + '.textContent'), tiles = () => api.frame('[...document.querySelectorAll(".c-page > [data-dash-tile]")].map(e => (e.querySelector(".c-h, .c-title, .c-label") || e).textContent.slice(0, 12))');
"""


class EditInTheBrowser(unittest.TestCase):
    """Edit mode with real presses and keys, in headless Chrome."""

    def drive(self, script, files=None, title="Orders", size=(1200, 900)):
        sys.path.insert(0, str(ROOT / "tests"))
        import _browser as B
        if not B.AVAILABLE:
            self.skipTest("Chrome or node is not installed")
        host = B.Host()
        try:
            self.aid = store.publish(title=title, type="dashboard", files=files or {"dashboard.json": SPEC})["id"]
            out = B.drive(f"await api.size({size[0]}, {size[1]}); await api.go({json.dumps(host.url(self.aid, lang='en'))}, 800); await api.sleep(1500)\n" + STEPS + script)
        finally:
            host.close()
        self.assertIsNone(out.get("err"), out)
        self.assertEqual(out["logs"], [])
        return out.get("out")

    def stored(self, path="dashboard.json"):
        text = (store.version_dir(self.aid) / path).read_text(encoding="utf-8")
        return json.loads(text) if path.endswith(".json") else text

    def versions(self):
        return len(history.versions(self.aid))

    def test_words_are_typed_over_as_they_are_stored(self):
        out = self.drive(r"""
          const before = await api.frame('document.getElementById("dash-root").innerHTML.length'), rects = await box(q('.c-table'));
          await edit();
          const shift = JSON.stringify(rects) === JSON.stringify(await box(q('.c-table')));
          await click(q('.c-sub')); await api.key('End', 'End', 35); await api.type(' *now* {x} [1]'); await api.sleep(100);
          const mid = [await waits(), await text('.c-sub')];
          await click(q('.c-text p')); await api.key('Home', 'Home', 36, 2); for (let i = 0; i < 5; i++) await api.key('ArrowRight', 'ArrowRight', 39, 8);
          await click(named('.dash-tools button', 'Bold'));
          await api.key('End', 'End', 35, 2); await api.press('Enter', 'Enter', 13, '\r'); await api.type('Third'); await api.sleep(100);
          await click(q('.c-label')); await ctrl('a', 65); await api.type('All of them'); await api.press('Enter', 'Enter', 13, '\r'); await api.sleep(100);
          const ended = await api.frame('!document.querySelector("[contenteditable=true]")');
          await saved(1); await api.sleep(1500);
          return { shift, mid, ended, sub: await text('.c-sub'), label: await text('.c-label'), still: await waits(), paragraphs: await api.frame('[...document.querySelectorAll(".c-text p")].map(p => p.innerHTML)') }
        """)
        layout = self.stored()["layout"]
        self.assertEqual(out["mid"], [True, "40 orders so far *now* {x} [1]"])
        self.assertEqual((out["shift"], out["ended"], out["still"]), (True, True, False))
        self.assertEqual(layout[0]["subtitle"], r"{orders} orders so far \*now\* \{x} \[1\]")
        self.assertEqual(out["sub"], "40 orders so far *now* {x} [1]")
        self.assertEqual(layout[4]["text"], "Note: counted at *noon*, see [the docs](https://example.com/a).\n\nSecond paragraph.\n\nThird")
        self.assertEqual((layout[1]["items"][0]["label"], out["label"]), ("All of them", "All of them"))
        self.assertEqual(self.versions(), 2)  # one session, one version

    def test_a_data_value_is_not_typed_into_and_focus_elsewhere_ends_the_edit(self):
        out = self.drive(r"""
          await edit(); await click(q('.c-kpi-value'));
          const value = await api.frame('[!!document.querySelector("[contenteditable=true]"), document.querySelector("[data-dash-on]").getAttribute("data-dash-tile")]');
          await click(q('.c-title')); await api.type('X'); await click(named('#dash-bar button', 'Properties'), 300);
          const other = await api.frame('!!document.querySelector("[contenteditable=true]")');
          await click(q('#dash-props input')); await ctrl('a', 65); await api.type('Named here'); await click(q('.c-text p'), 300); await api.type('!');
          const both = [await text('.c-title'), await text('.c-text')];
          for (let i = 0; i < 4; i++) { await api.key('Escape', 'Escape', 27); await api.sleep(150) }
          return { value, other, both, mode: await api.frame('[document.documentElement.hasAttribute("data-dash-editing"), document.getElementById("dash-props").hidden]') }
        """)
        self.assertEqual(out["value"], [False, "1.items.0"])
        self.assertFalse(out["other"])
        self.assertEqual(out["both"][0], "Named here")
        self.assertIn("!", out["both"][1])
        self.assertEqual(out["mode"], [False, True])

    def test_tiles_move_copy_widen_and_go_and_undo_brings_them_back(self):
        out = self.drive(r"""
          await edit(); await click(q('.c-block .c-chart')); const seen = [await tiles()];
          await grip('Duplicate'); seen.push(await tiles()); await grip('Move earlier'); await grip('Move earlier'); seen.push(await tiles());
          await click(q('.dash-grip')); const w = await box(named('.kit-ml', 'Width')); await api.mouse(w[0] + 20, w[1] + 10); await api.sleep(250); await menu('Full');
          const wide = (await box(q('[data-dash-on]')))[2] > 900;
          await grip('Delete'); seen.push(await tiles());
          await click(named('.kit-toast-act', 'Undo'), 300); seen.push(await tiles());
          for (let i = 0; i < 4; i++) await ctrl('z', 90); seen.push(await tiles());
          await ctrl('z', 90, true); seen.push(await tiles()); await ctrl('z', 90);
          await click(q('.c-table td')); const g = await box(q('.dash-grip')), to = await box(q('.c-kpis'));
          await api.pointer('mouseMoved', g[0] + 8, g[1] + 8); await api.pointer('mousePressed', g[0] + 8, g[1] + 8, true); await api.pointer('mouseMoved', 300, 300, true); await api.pointer('mouseMoved', 300, to[1] + 5, true); await api.sleep(100);
          const line = await api.frame('!!document.querySelector(".dash-drop")'); await api.pointer('mouseReleased', 300, to[1] + 5); await api.sleep(300);
          seen.push(await tiles()); await saved(1); await api.sleep(1300);
          return { seen, wide, line, left: await api.frame('!!document.querySelector(".dash-drop, .kit-menu")') }
        """)
        first = ["Orders 2026", "Orders", "Per month", "By month", "Note: counte"]
        self.assertEqual(out["seen"], [first, first[:3] + ["Per month"] + first[3:], first[:1] + ["Per month"] + first[1:], first, first[:1] + ["Per month"] + first[1:], first,
                                       first[:3] + ["Per month"] + first[3:], ["Orders 2026", "By month", "Orders", "Per month", "Note: counte"]])
        self.assertEqual((out["wide"], out["line"], out["left"]), (True, True, False))
        self.assertEqual([b["type"] for b in self.stored()["layout"]], ["header", "table", "kpis", "chart", "text"])

    def test_an_empty_dashboard_is_built_in_the_page(self):
        spec = {"title": "New", "datasets": {"monthly": SPEC["datasets"]["monthly"]}, "layout": []}
        out = self.drive(r"""
          await click(named('.dash-start button', 'Add tile')); await menu('Chart');
          const add = async (kind, column) => { await click(named('.dash-pill button', 'Add tile')); if (!column) return menu(kind); const at = await box(named('.kit-ml', kind)); await api.mouse(at[0] + 20, at[1] + 10); await api.sleep(250); await menu(column) };
          await add('Figure'); await add('Table'); await add('Filter', 'region'); await add('Text'); await api.type('Typed at once'); await api.sleep(200);
          await saved(1); await api.sleep(1300);
          return { sum: await text('.c-kpi-value'), bars: await api.frame('document.querySelectorAll(".c-chart rect").length'), state: await text('.dash-status') }
        """, {"dashboard.json": spec}, "New")
        layout = self.stored()["layout"]
        self.assertEqual([b["type"] for b in layout], ["filters", "text", "chart", "kpis", "table"])
        self.assertEqual(layout[1]["text"], "Typed at once")
        self.assertEqual([layout[2]["where"], layout[3]["items"][0]["where"], layout[4]["where"]], [{"region": "{region}"}] * 3)
        self.assertEqual(out["sum"], "40")
        self.assertGreaterEqual(out["bars"], 2)

    def test_the_card_changes_the_selected_tile(self):
        out = self.drive(r"""
          await edit(); await click(q('.c-chart')); await click(named('#dash-bar button', 'Properties'), 300);
          await click(named('#dash-props button', 'Kind')); await menu('Horizontal bars'); await click(named('#dash-props button', 'Sort')); await menu('orders ↓');
          await click(named('#dash-props input', 'Rows')); await api.type('1'); await api.press('Enter', 'Enter', 13, '\r'); await api.sleep(300);
          const focus = await api.frame('document.activeElement.getAttribute("aria-label")'), bars = await api.frame('document.querySelectorAll(".c-chart rect").length');
          await click(q('.c-table td')); await click(named('#dash-props button', 'Remove: month')); await saved(1); await api.sleep(1300);
          return { focus, bars, heads: await api.frame('[...document.querySelectorAll(".c-table th")].map(t => t.textContent)') }
        """)
        chart, table = self.stored()["layout"][2:4]
        self.assertEqual((chart["kind"], chart["sort"], chart["limit"]), ("hbar", "-orders", 1))
        self.assertEqual(out["focus"], "Rows")
        self.assertEqual(table["columns"], [{"field": "orders", "format": "int"}])
        self.assertEqual(len(out["heads"]), 1)

    def test_a_look_is_kept_when_the_card_closes_and_dropped_by_cancel(self):
        worn, saved_while_open = self.drive(r"""
          await click(named('#dash-bar button', 'Properties'), 300);
          await click(named('#dash-props button', 'Text size')); await menu('Large'); await click(named('#dash-props button', 'Cancel'), 300);
          await click(named('#dash-props button', 'Chart colors')); await menu('Ocean');
          const worn = await api.frame('getComputedStyle(document.getElementById("dash-main")).getPropertyValue("--chart-1").trim()'); await click(named('#dash-props button', 'Close'), 300); await saved(1);
          return [worn, await saves()]
        """)
        look = self.stored()["look"]
        self.assertGreaterEqual(saved_while_open, 1)  # by closing the card, not only by leaving the page
        self.assertIn(worn, ("#1d4e89", "#608fcc"))  # shown at once, light or dark
        self.assertEqual((look["light"]["charts"][0], "sizes" in look), ("#1d4e89", False))
        self.assertEqual(self.versions(), 2)

    def test_a_right_click_opens_the_tiles_menu_there(self):
        out = self.drive(r"""
          const right = el => api.frame('(() => { const e = ' + el + ', b = e.getBoundingClientRect(); return !e.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: b.left + 20, clientY: b.top + 10 })) })()');
          const reading = await right(q('.c-table td')); await edit(); const before = await tiles(), taken = await right(q('.c-table td')); await api.sleep(200);
          const at = await box(q('.c-table td')), menuAt = await box(q('.kit-menu')); await menu('Move earlier');
          return { reading, taken, near: Math.abs(menuAt[0] - at[0] - 20) < 12, before, after: await tiles() }
        """)
        self.assertEqual((out["reading"], out["taken"], out["near"]), (False, True, True), out)
        self.assertNotEqual(out["before"], out["after"])
        self.assertEqual(sorted(out["before"]), sorted(out["after"]))

    def test_escape_leaves_a_dragged_tile_where_it_was(self):
        out = self.drive(r"""
          await edit(); await click(q('.c-table td')); const before = await tiles(), g = await box(q('.dash-grip')), to = await box(q('.c-kpis'));
          await api.pointer('mouseMoved', g[0] + 8, g[1] + 8); await api.pointer('mousePressed', g[0] + 8, g[1] + 8, true); await api.pointer('mouseMoved', 300, 300, true); await api.pointer('mouseMoved', 300, to[1] + 5, true); await api.sleep(100);
          await api.key('Escape', 'Escape', 27); await api.sleep(100); await api.pointer('mouseReleased', 300, to[1] + 5); await api.sleep(300);
          return { before, after: await tiles(), line: await api.frame('!!document.querySelector(".dash-drop")') }
        """)
        self.assertEqual((out["after"], out["line"]), (out["before"], False))

    def test_properties_stands_beside_the_page_and_a_look_can_be_taken_back(self):
        dark = {"ground": "#0b1219", "card": "#15202b", "text": "#e6edf5", "muted": "#8796a8", "border": "#222d3a", "good": "#4ade80", "warning": "#fbbf24", "bad": "#f87171", "charts": ["#d8e983", "#ee6a57"]}
        look = {"name": "Own", "dark": dark}
        out = self.drive(r"""
          const wide = (await box(q('#dash-main')))[2]; await click(named('#dash-bar button', 'Properties'), 300);
          const page = await box(q('.c-page')), panel = await box(q('#dash-props')), chart = () => api.frame('getComputedStyle(document.getElementById("dash-main")).getPropertyValue("--chart-1").trim()');
          const own = await chart(); await click(named('#dash-props button', 'Chart colors')); await menu('Ocean'); const changed = await chart();
          await click(named('#dash-props button', 'Reset all'), 300); const back = await chart(); await api.size(700, 800); await api.sleep(300);
          return { apart: page[0] + page[2] <= panel[0], top: panel[1], own, changed, back, sheet: (await box(q('#dash-props')))[2] }
        """, {"dashboard.json": {**SPEC, "look": look}})
        self.assertTrue(out["apart"])
        self.assertEqual(out["own"], out["back"])
        self.assertNotEqual(out["own"], out["changed"])
        self.assertGreater(out["sheet"], 650)  # a sheet at the bottom of a narrow window

    def test_only_what_can_be_reckoned_is_offered_and_kept(self):
        spec = {**SPEC, "layout": [{"type": "kpis", "items": [{"label": "Orders", "source": "monthly", "field": "orders", "agg": "sum"}]},
                                   {"type": "chart", "kind": "bar", "title": "Counted", "source": "monthly", "x": "month", "y": ["orders", "region"], "agg": "count"}]}
        fields = self.drive(r"""
          await edit(); await click(q('.c-kpi-value')); await click(named('#dash-bar button', 'Properties'), 300); await click(named('#dash-props button', 'Field'));
          const fields = await api.frame('[...document.querySelectorAll(".kit-ml")].map(e => e.textContent.trim())'); await api.key('Escape', 'Escape', 27); await api.sleep(200);
          await click(q('.c-chart')); await click(named('#dash-props button', 'Summary')); await menu('Sum'); await saved(1); return fields
        """, {"dashboard.json": spec})
        self.assertEqual(fields, ["orders"])
        chart = self.stored()["layout"][1]
        self.assertEqual((chart["agg"], chart["y"]), ("sum", "orders"))  # the words' series went, and was said

    def test_an_index_html_keeps_all_but_what_was_typed(self):
        files = {"dashboard.json": {k: v for k, v in SPEC.items() if k != "layout"}, "index.html": PAGE}
        out = self.drive(r"""
          await edit(); const add = await api.frame(named('.dash-pill button', 'Add tile') + '.hidden');
          await click(q('#written')); const code = await api.frame('!!document.querySelector("[contenteditable=true]")');
          await click('document.querySelector("#dash-root p a")'); await api.key('End', 'End', 35); await api.type(' & more'); await api.sleep(150);
          await click(q('#two h2')); await grip('Move earlier'); await grip('Delete'); await click(named('.kit-toast-act', 'Undo'), 300); await saved(1); await api.sleep(1300);
          return { add, code, cards: await api.frame('[...document.querySelectorAll(".card")].map(c => c.id)'), figure: await text('[data-draw]') }
        """, files)
        self.assertEqual((out["add"], out["code"], out["cards"], out["figure"]), (True, False, ["two", "one"], "40 orders"))
        page, card_one = self.stored("index.html"), PAGE[PAGE.index('<div class="card" id="one">'):PAGE.index('\n<div class="card" id="two">')]
        card_two = '<div class="card" id="two"><h2>Second</h2><p id="written"></p></div>'
        self.assertEqual(page, PAGE.replace("</em>.</p>", "</em>. &amp; more</p>").replace(card_one + "\n" + card_two, card_two + card_one + "\n"))

    def test_an_earlier_version_is_only_looked_at(self):
        out = self.drive(r"""
          await edit(); await click(q('.c-title')); await api.top('window.__post("versions", { shown: 1, latest: 2 })'); await api.sleep(300);
          return await api.frame('[document.querySelector(".dash-pill").hidden, document.documentElement.hasAttribute("data-dash-editing"), !!document.querySelector("[contenteditable=true]")]')
        """)
        self.assertEqual(out, [True, False, False])

    def test_the_caret_goes_where_a_paragraph_is_pressed(self):
        self.drive("await edit(); await click(q('.c-text p:last-child')); await api.key('End', 'End', 35); await api.type(' End'); await saved(1);")
        self.assertTrue(self.stored()["layout"][4]["text"].endswith("\n\nSecond paragraph. End"))

    # A window torn down before what the page says as it goes reaches it: only what it was told while the person typed counts.
    PROPS = "await click(named('#dash-bar button', 'Properties'), 300);"
    LIVE = """await api.frame('dash.data("live")'); await click(named('#dash-bar button', 'Sources'), 300); await click('[...document.querySelectorAll(".src-li")].find(b => b.textContent.startsWith("Live"))', 300);"""
    LINK = "await api.key('End', 'End', 35); await ctrl('k', 75); await api.sleep(200);"
    TYPED = {  # how a field is opened, what is typed over all it has, where the files (or the page's own store) have it then
        "a title in its place": ("await edit(); await click(q('.c-title'));", "Typed", lambda s: s["layout"][0]["title"]),
        "a chart's title": ("await edit(); await click(q('.c-chart')); " + PROPS + "await click(q('#dash-props input[aria-label=Title]'));", "Typed", lambda s: s["layout"][2]["title"]),
        "a chart's note": ("await edit(); await click(q('.c-chart')); " + PROPS + "await click(q('#dash-props input[aria-label=Note]'));", "Typed", lambda s: s["layout"][2]["note"]),
        "a chart's limit": ("await edit(); await click(q('.c-chart')); " + PROPS + "await click(q('#dash-props input[aria-label=Rows]'));", "7", lambda s: str(s["layout"][2]["limit"])),
        "a figure's unit": ("await edit(); await click(q('.c-kpi-value')); " + PROPS + "await click(q('#dash-props input[aria-label=Unit]'));", "Typed", lambda s: s["layout"][1]["items"][0]["unit"]),
        "a column's label": ("await edit(); await click(q('.c-table td')); " + PROPS + "await click(q('#dash-props .dash-column input'));", "Typed", lambda s: s["layout"][3]["columns"][0]["label"]),
        "the corners": (PROPS + "await click(q('#dash-props input[aria-label=Corners]'));", "3", lambda s: s["look"]["corners"]),
        "the page's color": (PROPS + "await click(q('#dash-props .dc-colorbtn'), 300); await click(named('.dc-tabs button', 'Custom'), 200); await click(q('.kit-cp-hex'));", "#101820", lambda s: (s["look"].get("dark") or s["look"]["light"])["ground"]),
        "a link": ("await edit(); await click(q('.c-text p:last-child')); " + LINK, "kept.org/a", lambda s: s["layout"][4]["text"].split("\n\n")[1]),
        "a query's field": (LIVE + "await click(q('.src-arg'));", "Typed", lambda s: s["drafts"]["args"]["live"]["q"]),
        "a query's text": (LIVE + "await click(named('.src-detail button', 'Edit query'), 300); await click(q('.src-edit'));", '{"q": "Typed"}', lambda s: s["drafts"]["text"]["live"]),
    }

    def test_what_is_typed_outlives_a_window_that_hears_no_last_word(self):
        found = {}
        for name, (opened, words, where) in self.TYPED.items():
            self.drive(opened + "await ctrl('a', 65); await api.type(%s); await api.sleep(300); await api.top('port.onmessage = null; location.reload()'); await api.sleep(1800);" % json.dumps(words))
            try:
                found[name] = where({**self.stored(), **store.kv_all(self.aid)})
            except (KeyError, TypeError) as missing:
                found[name] = "lost: %r" % missing
        self.assertEqual(found, {**{name: words for name, (_, words, _) in self.TYPED.items()}, "the corners": "3px", "a link": "Second [paragraph.](https://kept.org/a)"}, found)

    def test_a_link_typed_on_an_own_page_outlives_it_too(self):
        self.drive("await edit(); await click('document.querySelector(\"#dash-root p a\")'); await api.key('Home', 'Home', 36); await ctrl('k', 75); await api.sleep(200); await api.type('kept.org/a'); await api.sleep(300);"
                   "await api.top('port.onmessage = null; location.reload()'); await api.sleep(1800);", {"dashboard.json": {k: v for k, v in SPEC.items() if k != "layout"}, "index.html": PAGE})
        self.assertEqual(self.stored("index.html"), PAGE.replace("<p>See ", '<p><a href="https://kept.org/a">See</a> '))

    def test_a_value_tried_out_changes_nothing_until_the_field_is_left(self):
        out = self.drive(r"""
          await api.frame('window.__runs = 0; new MutationObserver(m => window.__runs += m.filter(x => !x.target.closest || !x.target.closest("#dash-props")).length).observe(document.getElementById("dash-root"), { childList: true, subtree: true, attributes: true, characterData: true })');
          const seen = () => api.frame('[document.getElementById("dash-root").innerHTML, document.getElementById("dash-main").getAttribute("style")]'), ops = () => api.top('window.__ops.filter(o => o.op !== "report" && o.op !== "view").length');
          const out = {};
          for (const [name, value] of [["corners", "3"], ["limit", "1"], ["link", "kept.org/a"]]) {
            if (name === "corners") { await click(named('#dash-bar button', 'Properties'), 300); await click(q('#dash-props input[aria-label=Corners]')); }
            if (name === "limit") { await edit(); await click(q('.c-chart'), 300); await click(q('#dash-props input[aria-label=Rows]')); }
            if (name === "link") { await click(q('.c-text p:last-child')); await api.key('End', 'End', 35); await ctrl('k', 75); await api.sleep(200); }
            await api.sleep(600); const before = await seen(), asked = await ops(); await api.frame('window.__runs = 0');
            await ctrl('a', 65); await api.type(value); await api.sleep(900);
            out[name] = { same: JSON.stringify(before) === JSON.stringify(await seen()), drawn: await api.frame('window.__runs'), asked: await ops() - asked, held: await api.top('!!localStorage.getItem(UNSENT)') };
            await api.key('Escape', 'Escape', 27); await api.sleep(500); out[name].dropped = await api.top('!localStorage.getItem(UNSENT)');
          }
          await api.sleep(1500);
          return { out, saves: await saves() };
        """)
        self.assertEqual(out["out"], {name: {"same": True, "drawn": 0, "asked": 0, "held": True, "dropped": True} for name in ("limit", "corners", "link")})
        self.assertEqual(out["saves"], 0)
        self.assertEqual(self.stored(), SPEC)

    def test_a_query_edit_left_open_is_there_again(self):
        self.drive(r"""
          await api.frame('dash.data("live")'); await click(named('#dash-bar button', 'Sources'), 300); await click('[...document.querySelectorAll(".src-li")].find(b => b.textContent.startsWith("Live"))', 300);
          await click(q('.src-arg')); await api.type('bc'); await api.sleep(1200);
        """)
        self.assertEqual(store.kv_all(self.aid)["drafts"]["args"], {"live": {"q": "abc"}})


if __name__ == "__main__":
    unittest.main()
