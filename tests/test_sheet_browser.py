"""A sheet in a real browser (headless Chrome, driven from node; skipped without them): its bars, menus and cards, a
view of one's own, charts, what an edit's undo brings back, errors, the history, and a drag held past an edge."""

import json
import re
import unittest

import _browser as B

READY = "await api.sleep(300); for (let i = 0; i < 60; i++) { if (await api.top('window.__events.some(e => e.event === \"ready\")')) break; await api.sleep(150) }"
# helpers in the driver: a button of the bars by its title (English or Hungarian), a menu item by its words, the menu of
# what is at a place, a command of the header's menu, the sheet as the server holds it, its A column
HELP = r"""
  const hit = async (sel, re, what) => { const r = await api.frame('(() => { const b = [...document.querySelectorAll(' + JSON.stringify(sel) + ')].filter(b => ' + re + '.test(b.title || b.textContent) && b.offsetWidth && !b.disabled).pop(); if (!b) return null; b.scrollIntoView({ block: "nearest" }); const q = b.getBoundingClientRect(); return [q.left + q.width / 2, q.top + q.height / 2] })()'); if (!r) throw new Error('no ' + what + ' ' + re); await api.mouse(r[0], r[1]); await api.sleep(300) }
  const btn = re => hit('#sh-tools button, #sh-fbar button, #sh-foot button, .sh-card button, .sh-preview button, .sh-chart button', re, 'button')
  const item = re => hit('.kit-menu button', re, 'menu item')
  const menuAt = async (x, y) => { await api.frame('document.elementFromPoint(' + x + ', ' + y + ').dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: ' + x + ', clientY: ' + y + ' }))'); await api.sleep(300) }
  const command = async id => { await api.top('window.__post("view-command", { id: "' + id + '" })'); await api.sleep(400) }
  const rowKeys = async del => { await api.key(' ', 'Space', 32, 8); await api.key(del ? '-' : '=', del ? 'Minus' : 'Equal', del ? 189 : 187, 3); await api.sleep(100) }  // the active row: a row above it, or it deleted
  const ctrl = async (k, code, vk) => { await api.frame('document.getElementById("sh-grid").focus()'); await api.key(k, code, vk, 2); await api.sleep(100) }
  const server = () => api.top('fetch("/op/" + location.pathname.split("/")[2], { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "sheet.read", args: {} }) }).then(r => r.json())')
  const colA = async () => { const r = await server(); const out = []; for (let i = 0; i < 8; i++) { const row = (r.rows || [])[i]; out.push(row && row[0] != null && row[0] !== "" ? row[0] : null) } return { a: out, charts: (r.charts || []).length, rev: r.rev } }
  const cellAt = async t => { const r = await api.frame('(() => { const c = [...document.querySelectorAll("#sh-grid .sh-c")].find(x => x.textContent.trim() === ' + JSON.stringify(t) + '); if (!c) return null; const b = c.getBoundingClientRect(); return [b.left + 8, b.top + b.height / 2] })()'); if (!r) throw new Error('no cell ' + t); await api.mouse(r[0], r[1]); await api.sleep(200) }
  const settle = async () => { for (let i = 0; i < 40; i++) { await api.sleep(250); if (await api.frame('!document.querySelector(".sh-status") || !/Ment|Sav/.test(document.querySelector(".sh-status").textContent) || /Elmentve|Saved/.test(document.querySelector(".sh-status").textContent)')) break } await api.sleep(600) }
"""


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class SheetInTheBrowser(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from hermes_artifacts import store, sheets
        cls.store, cls.sheets = store, sheets
        cls.host = B.Host()

    @classmethod
    def tearDownClass(cls):
        cls.host.close()

    def pub(self, rows, charts=None, extra=None):
        sh = {"name": "Costs", "rows": rows}
        if charts:
            sh["charts"] = charts
        return self.store.publish(title="Budget", type="sheet", files={"sheet.json": {"title": "Budget", "sheets": [sh] + (extra or [])}})["id"]

    def run_page(self, aid, body, w=1500):
        r = B.drive(f"await api.size({w}, 800); await api.go({json.dumps(self.host.url(aid))}, 800); {READY}\n await api.sleep(1500)\n" + HELP + body)
        self.assertIsNone(r.get("err"), r)
        self.assertEqual(r.get("logs"), [], r.get("logs"))
        return r["out"]

    def test_every_toolbar_popover_closes_on_esc_with_nothing_in_it_focused(self):
        # V6l: the colour popovers took Esc only with the focus inside them (none of their swatches is focused when
        # they open): Text colour pressed, then Esc, stayed open
        aid = self.pub([["Item", "Cost"], ["Bolts", 3]])
        o = self.run_page(aid, """
          const out = {}, shown = () => api.frame('!!document.querySelector(".sh-pop, .kit-menu")')
          for (const re of ['/^(Text colour|Betűszín)/', '/^(Fill colour|Kitöltőszín)/', '/^(Borders|Szegélyek)/', '/^(More|Továbbiak)/']) {
            await cellAt('Bolts'); await btn(re); const open = await shown()
            await api.key('Escape', 'Escape', 27); await api.sleep(300); out[re] = [open, await shown()]
          }
          return out
        """)
        for k, v in o.items():
            self.assertEqual(v, [True, False], (k, o))

    def test_structural_edits_are_undo_steps_and_keep_the_history(self):
        rows = [["Item", "Cost"], ["Bolts", 3], ["Anchors", 9], ["Clamps", 5], ["Rails", 24]]
        aid = self.pub(rows, charts=[{"type": "bar", "range": "A1:B5", "at": "D2"}])
        o = self.run_page(aid, """
          const out = {}, undo = async () => { await ctrl('z', 'KeyZ', 90); await settle() }, redo = async () => { await ctrl('y', 'KeyY', 89); await settle() }
          await cellAt('Clamps'); await rowKeys(); await settle(); out.inserted = await colA()
          await cellAt('Rails'); await rowKeys(true); await settle(); out.deleted = await colA()
          await undo(); out.undo1 = await colA(); await undo(); out.undo2 = await colA(); await redo(); out.redo1 = await colA(); await undo()
          // a chart: deleted from its own button, undone, redone
          await api.clickIn('document.querySelector(".sh-plot")'); await btn('/^(Delete chart|Diagram törlése)/'); await settle(); out.chartGone = await colA()
          await undo(); out.chartBack = await colA(); await redo(); out.chartGoneAgain = await colA(); await undo(); out.chartBackAgain = await colA()
          return out
        """)
        orig = ["Item", "Bolts", "Anchors", "Clamps", "Rails", None, None, None]
        self.assertEqual(o["inserted"]["a"], ["Item", "Bolts", "Anchors", None, "Clamps", "Rails", None, None])
        self.assertEqual(o["deleted"]["a"], ["Item", "Bolts", "Anchors", None, "Clamps", None, None, None])
        self.assertEqual(o["undo1"]["a"], o["inserted"]["a"])
        self.assertEqual(o["undo2"]["a"], orig)
        self.assertEqual(o["redo1"]["a"], o["inserted"]["a"])
        self.assertEqual([o[k]["charts"] for k in ("chartGone", "chartBack", "chartGoneAgain", "chartBackAgain")], [0, 1, 0, 1])
        self.assertEqual(o["chartBackAgain"]["a"], orig)

    def test_a_view_is_named_switched_left_renamed_and_deleted(self):
        aid = self.pub([["Item", "Cost"], ["Bolts", 3], ["Anchors", 9], ["Clamps", 5]])
        o = self.run_page(aid, """
          const out = {}, look = async () => { await settle(); return (await server()).look || {} }
          const shown = () => api.frame('[...document.querySelectorAll("#sh-grid .sh-h.row")].filter(h => h.offsetParent).map(h => [+h.textContent, h.getBoundingClientRect().top]).sort((a, b) => a[1] - b[1]).slice(0, 4).map(h => h[0])')
          const name = () => api.frame('(document.querySelector(".sh-myview:not([hidden]) .sh-viewname") || {}).textContent || ""')
          const type = async t => { await api.key('a', 'KeyA', 65, 2); await api.type(t); await api.key('Enter', 'Enter', 13); await api.sleep(300) }
          await btn('/^(Views|Nézetek)/'); out.menu = await api.frame('[...document.querySelectorAll(".kit-menu button")].map(b => b.textContent)')
          await item('/^(New view|Új nézet)/'); await type('Dear first'); out.empty = [await name(), (await look()).views]
          await cellAt('9'); const p = await api.frame('(() => { const b = [...document.querySelectorAll("#sh-grid .sh-c")].find(x => x.textContent.trim() === "9").getBoundingClientRect(); return [b.left + 9, b.top + 9] })()')
          await menuAt(p[0], p[1]); await item('/^(Sort|Rendezés)/'); await item('/^(Largest|Descending|Csökkenő)/'); out.changed = [await shown(), (await look()).views]
          await btn('/^(Save view|Nézet mentése)/'); out.saved = (await look()).views; out.cells = (await colA()).a
          await btn('/^(Leave this|Kilépés)/'); out.left = [await name(), await shown()]
          await btn('/^(Views|Nézetek)/'); await item('/^Dear first/'); out.back = [await name(), await shown()]
          await btn('/^(Views|Nézetek)/'); await item('/^(Rename|Nézet átnev)/'); await type('By cost'); out.renamed = [await name(), Object.keys((await look()).views)]
          await btn('/^(Views|Nézetek)/'); await item('/^(Delete|Nézet törl)/'); out.deleted = [await name(), (await look()).views || null, await shown()]
          await ctrl('z', 'KeyZ', 90); out.undone = Object.keys((await look()).views)
          return out
        """)
        self.assertEqual(len(o["menu"]), 1, o["menu"])
        self.assertEqual(o["empty"], ["Dear first", {"Dear first": {}}])
        self.assertEqual(o["changed"], [[1, 3, 4, 2], {"Dear first": {}}])
        self.assertEqual(o["saved"], {"Dear first": {"sort": [{"col": "B", "desc": True}]}})
        self.assertEqual(o["cells"][:4], ["Item", "Bolts", "Anchors", "Clamps"])
        self.assertEqual(o["left"], ["", [1, 2, 3, 4]])
        self.assertEqual(o["back"], ["Dear first", [1, 3, 4, 2]])
        self.assertEqual(o["renamed"], ["By cost", ["By cost"]])
        self.assertEqual(o["deleted"], ["", None, [1, 2, 3, 4]])
        self.assertEqual(o["undone"], ["By cost"])
        # a reload keeps them, and so does going back to a version that had them
        again = self.run_page(aid, """await btn('/^(Views|Nézetek)/'); await item('/^By cost/'); return await api.frame('document.querySelector(".sh-viewname").textContent')""")
        self.assertEqual(again, "By cost")

    def test_a_tab_visited_and_left_keeps_the_open_view_and_shows_no_other(self):
        # LR8-sheets-02: the place left on a tab and the name of the view open on it were kept under one name
        aid = self.pub([["Item", "Cost"], ["Bolts", 3], ["Anchors", 9]], extra=[{"name": "Sums", "rows": [["Total", 12]]}])
        o = self.run_page(aid, """
          const out = {}, tab = async i => { await api.frame('document.querySelectorAll(".sh-tab")[' + i + '].click()'); await api.sleep(400) }
          const chip = () => api.frame('(document.querySelector(".sh-myview:not([hidden]) .sh-viewname") || {}).textContent || ""')
          await cellAt('9'); await tab(1); await tab(0); out.none = await chip(); out.at = await api.frame('document.querySelector(".sh-name").value')
          await btn('/^(Views|Nézetek)/'); await item('/^(New view|Új nézet)/'); await api.key('a', 'KeyA', 65, 2); await api.type('Mine'); await api.key('Enter', 'Enter', 13); await api.sleep(300)
          await tab(1); out.other = await chip(); await tab(0); out.named = await chip(); await settle(); return out
        """)
        self.assertEqual(o, {"none": "", "at": "B3", "other": "", "named": "Mine"})
        self.assertEqual(self.sheets.load(aid)["sheets"][0]["look"]["views"], {"Mine": {}})

    def test_a_key_whose_sign_has_its_own_command_does_not_run_the_one_of_its_place(self):
        # LR8-sheets-03: a Hungarian keyboard has "/" on the 6 key, "0" left of 1; another layout may have a letter on the ; key
        aid = self.pub([["Item", "Cost"]] + [["Bolts", n] for n in range(3, 9)] + [["Sum", "=40+2"]])
        o = self.run_page(aid, """
          const out = {}, press = async (cell, key, code, vk, modifiers) => { await cellAt(cell); await api.key(key, code, vk, modifiers); await api.sleep(200) }
          await press('3', '/', 'Digit6', 54, 10); out.shortcuts = await api.top('window.__events.filter(e => e.event === "shortcuts").length')
          await press('4', '/', 'Digit7', 55, 10); await press('5', 's', 'Semicolon', 186, 2); await press('6', '0', 'Backquote', 192, 2)
          await settle(); out.formulas = await api.frame('document.getElementById("sh-grid").textContent.includes("=40+2")')
          await press('6', '^', 'Digit6', 54, 10); await press('7', '+', 'Digit3', 51, 10); await press('8', '=', 'Digit7', 55, 10); await settle(); return out
        """)
        sheet = self.sheets.load(aid)["sheets"][0]
        self.assertEqual(o, {"shortcuts": 1, "formulas": False})
        self.assertEqual([sheet["cells"][f"B{r}"] for r in range(2, 8)], [3, 4, 5, 6, 7, 8])
        self.assertEqual(sorted(sheet["fmt"]), ["B5", "B6", "B7"], sheet["fmt"])  # a sign with no command of its own: its place's
        self.assertEqual(sheet["fmt"]["B5"], {"num": "0.00E+00"})

    def test_a_character_made_with_altgr_or_a_dead_key_starts_typing(self):
        # LR9-sheets-01. Chrome on Windows sends AltGr's characters with AltGraph on and Ctrl and Alt off (platform_key_map_win.cc);
        # other programs that press keys may leave Ctrl and Alt on. api.key cannot set AltGraph, so these are made in the page.
        # A Hungarian keyboard's AltGr keys, the ones on the places of the sheet's own Ctrl+Alt commands (L, M, 9, 0) and of paste among them
        keys = [["@", "KeyV"], ["€", "KeyU"], ["{", "KeyB"], ["}", "KeyN"], ["[", "KeyF"], ["]", "KeyG"], ["#", "KeyX"], ["&", "KeyC"], ["\\", "KeyQ"], ["|", "KeyW"],
                ["Ł", "KeyL"], ["<", "KeyM"], [";", "Comma"], [">", "Period"], ["*", "Slash"], ["$", "Semicolon"], ["ß", "Quote"], ["Dead", "Digit9"], ["Dead", "Digit0"]]
        o = self.run_page(self.pub([["Item", "Cost"], ["Bolts", 3]]), """
          const out = [], editor = () => api.frame('(() => { const wrap = document.querySelector(".sh-edwrap"); return wrap.hidden ? null : wrap.querySelector(".sh-ed").value })()')
          await cellAt('Bolts')
          for (const still of [false, true]) for (const [key, code] of KEYS) {
            await api.frame('document.getElementById("sh-grid").dispatchEvent(new KeyboardEvent("keydown", ' + JSON.stringify({ key, code, modifierAltGraph: true, ctrlKey: still, altKey: still, bubbles: true, cancelable: true }) + '))')
            out.push([key, still, await editor()]); await api.key('Escape', 'Escape', 27); await api.sleep(30)
          }
          // the character a dead key ends in is put into the editor that its first press opened
          await cellAt('Bolts'); await api.key('Dead', 'Digit9', 57); await api.type('é'); await api.type('l'); await api.key('Enter', 'Enter', 13); await api.sleep(100)
          await settle(); return { out, a: (await colA()).a }
        """.replace("KEYS", json.dumps(keys)))
        self.assertEqual(o["out"], [[key, still, "" if key == "Dead" else key] for still in (False, True) for key, _ in keys])
        self.assertEqual(o["a"][:2], ["Item", "él"])

    def test_enter_that_ends_a_composition_leaves_the_editor_open(self):
        o = self.run_page(self.pub([["Item", "Cost"], ["Bolts", 3]]), """
          await cellAt('Bolts'); await api.key('Process', 'KeyA', 229); await api.type('か')
          await api.frame('document.querySelector(".sh-ed").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", isComposing: true, bubbles: true, cancelable: true }))')
          return await api.frame('[document.querySelector(".sh-edwrap").hidden, document.querySelector(".sh-ed").value]')
        """)
        self.assertEqual(o, [False, "か"])

    def test_a_message_leaves_the_sheet_tabs_free(self):
        # LR8-sheets-04
        o = self.run_page(self.pub([["Item", "Cost"], ["Bolts", 3]]), """
          await api.frame('window.kit.toast("Said", 0, "info", { label: "Do", run() {} })')
          return await api.frame('[document.querySelector(".kit-toast").getBoundingClientRect().bottom, document.getElementById("sh-foot").getBoundingClientRect().top]')
        """)
        self.assertLess(o[0], o[1])

    def test_filter_and_chart_stand_beside_the_data(self):
        o = self.run_page(self.pub([["Item", "Cost"], ["Bolts", 3], ["Anchors", 9]]), """
          const beside = () => api.frame('[...document.querySelectorAll(".sh-beside")].filter(b => b.offsetWidth).map(b => { const q = b.getBoundingClientRect(); return [Math.round(q.left), Math.round(q.top)] })')
          const out = {}; await ctrl('f', 'KeyF', 70); await api.key('Escape', 'Escape', 27)
          out.unfrozen = await beside(); await cellAt('9'); out.bare = await beside()
          await api.top('fetch("/op/" + location.pathname.split("/")[2], { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "sheet.edit", args: { ops: [{ op: "freeze", rows: 1, cols: 0 }] } }) }).then(r => r.json())')
          await api.sleep(5000); await cellAt('9'); out.on = await beside(); await hit('.sh-beside', '/^(Filter|Szűr)/', 'filter chip'); out.filter = await api.frame('!!document.querySelector(".sh-flt")')
          await api.key('Escape', 'Escape', 27); await api.sleep(200); await hit('.sh-beside', '/^(Chart|Diagram)/', 'chart chip'); out.chart = await api.frame('!!document.querySelector(".kit-menu")')
          await api.key('Escape', 'Escape', 27); await api.mouse(900, 500); await api.sleep(200); out.off = await beside()
          return out
        """)
        self.assertEqual((o["bare"], len(o["on"]), o["filter"], o["chart"], o["off"]), ([], 2, True, True, []), o)

    def test_a_sort_and_a_filter_are_ones_own_until_set_for_everyone(self):
        aid = self.pub([["Item", "Cost"], ["Bolts", 3], ["Anchors", 9], ["Clamps", 5]])
        shown = '[...document.querySelectorAll("#sh-grid .sh-h.row")].filter(h => h.offsetParent).map(h => [+h.textContent, h.getBoundingClientRect().top]).sort((a, b) => a[1] - b[1]).slice(0, 4).map(h => h[0])'
        o = self.run_page(aid, """
          const out = {}, shown = () => api.frame(%s), bar = () => api.frame('[...document.querySelectorAll("#sh-fbar button, .sh-myview")].filter(b => b.offsetWidth).length')
          out.bare = await bar()
          await cellAt('9'); const p = await api.frame('(() => { const b = [...document.querySelectorAll("#sh-grid .sh-c")].find(x => x.textContent.trim() === "9").getBoundingClientRect(); return [b.left + 9, b.top + 9] })()')
          await menuAt(p[0], p[1]); await item('/^(Sort|Rendezés)/'); await item('/^(Largest|Descending|Csökkenő)/'); out.sorted = await shown(); out.server = (await colA()).a
          await menuAt(p[0], p[1]); await item('/^(Filter|Szűrő)/'); await item('/^(Leave out|Ez ne)/'); out.filtered = await shown(); out.rows = await api.frame('document.querySelector(".sh-rowsn").textContent')
          out.mine = await bar(); out.look0 = (await server()).look || null
          await btn('/^(Set as default view|Beállítás alapnézetnek)/'); await settle(); out.look = (await server()).look; out.after = await shown()
          return out
        """ % json.dumps(shown))
        self.assertEqual(o["sorted"], [1, 3, 4, 2])
        self.assertEqual(o["server"][:4], ["Item", "Bolts", "Anchors", "Clamps"])   # nobody else's rows moved
        self.assertEqual(len(o["filtered"]), 4)
        self.assertRegex(o["rows"], r"2\D+3|3\D+2")
        self.assertGreater(o["mine"], o["bare"])
        self.assertFalse(o["look0"])
        self.assertEqual(o["look"]["view"]["sort"], [{"col": "B", "desc": True}])
        self.assertEqual(o["look"]["view"]["filter"][0]["col"], "B")
        self.assertEqual(o["after"], o["filtered"])
        self.assertEqual(self.run_page(aid, "return await api.frame(%s)" % json.dumps(shown)), o["filtered"])   # the next to open it

    def test_a_chart_moves_grows_and_changes_kind_by_mouse_and_keyboard(self):
        aid = self.pub([["Item", "Cost"]] + [[f"P{n}", n + 1] for n in range(12)], charts=[{"type": "bar", "range": "A1:B13", "at": "D2"}])
        o = self.run_page(aid, """
          const out = {}, chart = async () => { await settle(); return (await server()).charts[0] }
          const box = sel => api.frame('(() => { const b = document.querySelector("' + sel + '").getBoundingClientRect(); return [b.left, b.top, b.width, b.height] })()')
          const b = await box('.sh-chart'); await api.drag(b[0] + 60, b[1] + 14, b[0] + 60 + 96, b[1] + 14 + 56); out.moved = await chart()
          const g = await box('.sh-grip.se'); await api.drag(g[0] + 4, g[1] + 4, g[0] + 104, g[1] + 54); out.grown = await chart(); out.size = (await box('.sh-chart')).slice(2)
          await api.key('ArrowLeft', 'ArrowLeft', 37); out.stepped = await chart()
          await api.key('ArrowDown', 'ArrowDown', 40, 8); out.taller = await chart()
          await api.press('Enter', 'Enter', 13, '\\r'); await api.sleep(300); await item('/^(Pie|Kör)/'); out.pie = await chart()
          out.fills = await api.frame('[...document.querySelectorAll(".sh-plot path")].map(p => getComputedStyle(p).fill)')
          out.legend = await api.frame('[...document.querySelectorAll(".sh-legend span")].map(p => p.textContent)')
          await ctrl('z', 'KeyZ', 90); out.back = await chart(); return out
        """)
        self.assertEqual((o["moved"]["at"], o["moved"]["id"]), ("E4", o["pie"]["id"]))   # changed, never made anew: its comments stay on it
        self.assertEqual((o["grown"]["w"], o["grown"]["h"]), tuple(o["size"]))
        self.assertAlmostEqual(o["grown"]["w"], 480, delta=2)
        self.assertEqual(o["stepped"]["at"], "D4")
        self.assertEqual(o["taller"]["h"], o["grown"]["h"] + 20)
        self.assertEqual((o["pie"]["type"], o["back"]["type"]), ("pie", "bar"))
        self.assertEqual((len(o["fills"]), len(set(o["fills"]))), (12, 12), o["fills"])   # each slice its own colour
        self.assertEqual([x for x in o["legend"] if re.match(r"P\d", x)], [f"P{n}" for n in range(len(o["legend"]) - (len(o["legend"]) < 12))])

    def test_hidden_columns_sizes_borders_and_bars_are_drawn_the_same_on_a_fresh_open_and_undone(self):
        aid = self.pub([["Item", "Cost", "Note", "Left"], ["Bolts", 3, "a long note that needs more than a line of its cell", 1], ["Anchors", 9, "b", 2]])
        before = self.sheets.load(aid)["sheets"][0]
        sig = r"""(() => [...document.querySelectorAll("#sh-grid .sh-c, #sh-grid .sh-h")].filter(c => c.offsetParent && c.textContent).map(c => { const b = c.getBoundingClientRect(), s = getComputedStyle(c); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height), c.textContent, s.fontSize, s.backgroundImage, s.boxShadow, s.borderBottom].join("|") }).sort())()"""
        o = self.run_page(aid, """
          const head = t => api.frame('(() => { const b = [...document.querySelectorAll("#sh-grid .sh-h")].find(h => h.textContent.trim() === "' + t + '").getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2] })()')
          const out = {}; let n = 0; const did = async () => { n++; await settle() }
          let p = await head('D'); await menuAt(p[0], p[1]); await item('/^(Hide column|Oszlop elrejtése)/'); await did()
          await cellAt('b'); await api.key('ArrowUp', 'ArrowUp', 38); await btn('/^(Wrap|Text wrap|Sortörés|Tördelés|Szöveg)/'); await item('/^(Wrap|Több sorba)/'); await did()
          p = await head('3'); await menuAt(p[0], p[1]); await item('/^(Resize row|Sor méretezése)/'); await api.frame('document.activeElement.select()'); await api.type('60'); await api.press('Enter', 'Enter', 13, '\\r'); await did()
          await cellAt('9'); await btn('/^(Borders|Szegélyek)/'); await api.clickIn('[...document.querySelectorAll(".sh-borders .sh-seg button")].pop()'); await api.clickIn('document.querySelector(".sh-bdp button")'); await did()
          p = await head('B'); await api.mouse(p[0], p[1]); await btn('/^(Conditional|Feltételes)/'); await item('/^(Data bar|Adatsáv)/'); await did(); await btn('/^(Close|Bezárás)$/')
          await api.frame('document.activeElement.blur()'); await cellAt('Item'); await api.sleep(500); out.sig = await api.frame(%s)
          const sh = (await server()); out.look = sh.look; out.rules = sh.rules
          for (let i = 0; i < 12; i++) await ctrl('z', 'KeyZ', 90)
          await settle(); return out
        """ % json.dumps(sig))
        self.assertEqual((o["look"]["hidden"], o["look"]["heights"]["3"]), ({"cols": ["D:D"]}, 60))
        self.assertGreater(o["look"]["heights"]["2"], 28)   # grown to its wrapped text
        self.assertEqual(len(o["rules"]), 1)
        after = self.sheets.load(aid)["sheets"][0]
        self.assertEqual([after.get(k) for k in ("cells", "fmt", "look", "rules")], [before.get(k) for k in ("cells", "fmt", "look", "rules")])
        self.sheets.apply(aid, [{"op": "look", **o["look"]}, {"op": "rules", "rules": o["rules"]}, {"op": "format", "range": "C2", "wrap": True},
                                {"op": "format", "range": "B3", "border": "all", "border_width": 3}], by="hermes", sheet=after["id"], base_rev=after["rev"])
        self.assertEqual(self.run_page(aid, "await cellAt('Item'); await api.sleep(300); return await api.frame(%s)" % json.dumps(sig)), o["sig"])

    def test_the_bars_are_walked_by_keyboard_and_a_name_taken_stays_as_it_was(self):
        aid = self.pub([["Item", "Cost"], ["Bolts", 3]], extra=[{"name": "Sums", "rows": [[1]]}])
        o = self.run_page(aid, """
          const out = {}, where = () => api.frame('(e => (e.closest("#sh-tools, #sh-foot, #sh-fbar, #sh-grid") || {}).id)(document.activeElement)')
          await cellAt('Bolts'); out.walk = []
          for (let i = 0; i < 4; i++) { await api.key('F6', 'F6', 117); await api.sleep(100); out.walk.push(await where()) }
          const tab = i => api.frame('(() => { const b = document.querySelectorAll(".sh-tab")[' + i + '].getBoundingClientRect(); return [b.left + 12, b.top + 12] })()')
          const p = await tab(1); await menuAt(p[0], p[1]); await item('/^(Rename|Átnevezés)/')
          await api.frame('document.activeElement.select && document.activeElement.select()'); await api.type('Costs'); await api.press('Enter', 'Enter', 13, '\\r'); await settle()
          out.names = await api.frame('[...document.querySelectorAll(".sh-tab")].map(t => t.title || t.textContent)'); return out
        """)
        self.assertEqual(sorted(set(o["walk"])), ["sh-fbar", "sh-foot", "sh-grid", "sh-tools"])
        self.assertEqual(o["names"], ["Costs", "Sums"])
        self.assertEqual([s["name"] for s in self.sheets.load(aid)["sheets"]], ["Costs", "Sums"])

    def test_fast_edits_while_hermes_writes_stay_on_screen(self):
        # defect 21: a second save waiting while the first is on its way was drawn over by the read a rev jump brings
        aid = self.pub([["Item", "Cost"], ["Bolts", 3]])
        sid = self.sheets.load(aid)["sheets"][0]["id"]
        self.host.hooks["far"] = lambda: self.sheets.apply(aid, [{"op": "set", "range": "D9", "values": [["far"]]}], by="hermes", sheet=sid,
                                                           base_rev=self.sheets.load(aid)["sheets"][0]["rev"])
        o = self.run_page(aid, """
          await cellAt('Bolts')
          for (let i = 0; i < 6; i++) { await api.press(String(i + 1), 'Digit' + (i + 1), 49 + i, String(i + 1)); await api.press('Enter', 'Enter', 13, '\\r'); if (i % 2) await api.top('fetch("/hook/far")') }
          const now = await api.frame('[...document.querySelectorAll("#sh-grid .sh-c")].map(c => c.textContent.trim()).filter(t => /^[1-6]$/.test(t)).sort().join("")'); await settle(); return { now, a: (await colA()).a }
        """)
        self.assertEqual(o["now"], "123456".replace("3", "33", 1))   # B2's 3 beside them
        self.assertEqual(o["a"][:7], ["Item", 1, 2, 3, 4, 5, 6])

    def test_the_toolbar_keeps_its_places_and_an_errors_callout_stays_in_view(self):
        aid = self.pub([["Item", "Cost", None, None, None, None, None, None, None, None, None, None, "=1/0"], ["Bolts", 3]])
        o = self.run_page(aid, """
          // the buttons every selection has keep their order; the ones before the numbers' own keep their distance too
          const pos = () => api.frame('(() => { const bs = [...document.querySelectorAll("#sh-tools button")].filter(b => b.offsetWidth && !b.closest(".sh-ctx")), x0 = bs[0].getBoundingClientRect().left; return bs.map(b => b.title + "@" + Math.round(b.getBoundingClientRect().left - x0)).slice(0, 9) })()')
          const out = {}
          await cellAt('Bolts'); out.filled = await pos()
          await api.key('ArrowDown', 'ArrowDown', 40); await api.key('ArrowDown', 'ArrowDown', 40); await api.sleep(300); out.empty = await pos()
          await cellAt('3'); out.number = await pos()
          // the error cell far right: its callout inside the frame; scrolled away: no callout
          await api.size(400, 800); await api.sleep(600)
          await api.frame('(() => { const g = document.getElementById("sh-grid"); g.scrollLeft = 900 })()'); await api.sleep(400)
          await cellAt('#DIV/0!'); await api.sleep(500)
          out.tip = await api.frame('(() => { const t = document.querySelector(".sh-errtip"); if (t.hidden) return null; const r = t.getBoundingClientRect(); return [r.left, r.right, innerWidth] })()')
          await api.frame('document.getElementById("sh-grid").scrollLeft = 0'); await api.sleep(150)
          await api.size(420, 800); await api.sleep(600)   // laid out again with the active cell scrolled away
          out.tipAway = await api.frame('document.querySelector(".sh-errtip").hidden')
          out.bar = await api.frame('(() => { const r = document.getElementById("sh-tools").getBoundingClientRect(), f = document.getElementById("sh-foot").getBoundingClientRect(); return [r.left, innerWidth - r.right, f.top - r.bottom, document.documentElement.scrollWidth - innerWidth] })()')
          return out
        """)
        self.assertEqual(o["filled"], o["empty"])
        self.assertEqual(o["filled"], o["number"])
        self.assertIsNotNone(o["tip"])
        self.assertGreaterEqual(o["tip"][0], 8)
        self.assertLessEqual(o["tip"][1], o["tip"][2] - 8)
        self.assertTrue(o["tipAway"])
        self.assertGreaterEqual(min(o["bar"][:3]), 0, o["bar"])   # narrow: the toolbar inside the page, over the sheet bar
        self.assertEqual(o["bar"][3], 0)

    def test_a_restored_state_draws_as_a_fresh_open(self):
        aid = self.pub([["Item", "Qty", "Price", "Total"]])
        sid = self.sheets.load(aid)["sheets"][0]["id"]
        self.sheets.apply(aid, [{"op": "set", "range": "A2", "values": [["Notebook", 5, 4.5, "=B2*C2"], ["Pen", 12, 1.25, "=1/0"]]},
                                {"op": "col_width", "col": "A", "w": 200}, {"op": "freeze", "rows": 1, "cols": 0},
                                {"op": "add_chart", "type": "bar", "range": "A1:B3", "title": "Qty", "at": "F2"}],
                          by="hermes", sheet=sid, base_rev=self.sheets.load(aid)["sheets"][0]["rev"])
        sig = r"""(() => ({
          cells: [...document.querySelectorAll("#sh-grid .sh-c")].filter(c => c.style.display !== "none" && c.textContent).map(c => { const b = c.getBoundingClientRect(); return Math.round(b.left) + "," + Math.round(b.top) + ":" + c.textContent }).sort(),
          charts: [...document.querySelectorAll(".sh-chart")].map(c => { const b = c.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top)] }),
          panes: [...document.querySelectorAll("#sh-grid .sh-vp > div")].filter(d => d.style.display !== "none").map(d => d.style.cssText).sort() }))()"""
        o = self.run_page(aid, """
          await command('history'); await api.sleep(600); await api.clickIn('[...document.querySelectorAll(".sh-snap")].pop()'); await api.sleep(1000)
          await btn('/^(Restore|Verzió visszaállítása)/')
          for (let i = 0; i < 60 && await api.frame('!document.querySelector(".sh-preview").hidden'); i++) await api.sleep(150)
          await settle(); await api.sleep(800)
          return await api.frame(%s)
        """ % json.dumps(sig))
        fresh = self.run_page(aid, "return await api.frame(%s)" % json.dumps(sig))
        self.assertEqual(o, fresh)
        self.assertEqual(sorted(c.split(":", 1)[1] for c in fresh["cells"]), ["Item", "Price", "Qty", "Total"])
        self.assertEqual(fresh["charts"], [])

    def test_a_drag_held_at_or_past_an_edge_scrolls_and_grows_the_selection(self):
        # V6: a selection dragged to the grid's right or bottom edge and held there did not scroll (only the last
        # 4 px or the scrollbar did, at one speed)
        def col(c):
            s = ""
            c += 1
            while c:
                c, m = divmod(c - 1, 26)
                s = chr(65 + m) + s
            return s
        aid = self.pub([[f"{col(c)}{r + 1}" for c in range(40)] for r in range(200)])
        # the pane's box, its scroll, the name box, the last column and row in sight, and how far any cell in
        # sight sits from its column letter and row number
        probe = r"""(() => {
          const g = document.getElementById("sh-grid"), v = g.querySelector(".sh-vp").getBoundingClientRect()
          const shown = e => { const b = e.getBoundingClientRect(); return e.offsetParent && b.left + b.width / 2 > v.left && b.left + b.width / 2 < v.right && b.top + b.height / 2 > v.top && b.top + b.height / 2 < v.bottom }
          const ci = t => [...t].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0)
          const cols = {}, rows = {}
          document.querySelectorAll("#sh-grid .sh-h.col").forEach(h => { if (shown(h)) cols[h.textContent.trim()] = h.getBoundingClientRect() })
          document.querySelectorAll("#sh-grid .sh-h.row").forEach(h => { if (shown(h)) rows[h.textContent.trim()] = h.getBoundingClientRect() })
          let n = 0, off = 0
          document.querySelectorAll("#sh-grid .sh-c").forEach(c => {
            const m = /^([A-Z]+)(\d+)$/.exec(c.textContent.trim()); if (!m || !shown(c) || !cols[m[1]] || !rows[m[2]]) return
            const b = c.getBoundingClientRect(); n++
            off = Math.max(off, Math.abs(b.left - cols[m[1]].left), Math.abs(b.top - rows[m[2]].top))
          })
          return { l: v.left, t: v.top, r: v.right, b: v.bottom, iw: innerWidth, ih: innerHeight, sl: g.scrollLeft, st: g.scrollTop,
            sel: document.querySelector(".sh-name").value, lastCol: Math.max(...Object.keys(cols).map(ci)), lastRow: Math.max(...Object.keys(rows).map(Number)), n, off }
        })()"""
        o = self.run_page(aid, """
          const out = {}, geo = () => api.frame(%s)
          const hold = async (x, y) => { await api.pointer('mouseMoved', x, y, true); await api.sleep(700) }
          const at = t => api.frame('(() => { const c = [...document.querySelectorAll("#sh-grid .sh-c, #sh-grid .sh-h.row")].find(x => x.textContent.trim() === ' + JSON.stringify(t) + '); const b = c.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2] })()')
          out.start = await geo()
          const s = out.start, p = await at('C3')
          await api.pointer('mouseMoved', p[0], p[1], false); await api.pointer('mousePressed', p[0], p[1], true)
          for (let i = 1; i <= 6; i++) await api.pointer('mouseMoved', p[0] + (s.r - 30 - p[0]) * i / 6, p[1], true)
          await hold(s.r - 8, p[1]); out.nearRight = await geo()
          await hold(Math.min(s.r + 12, s.iw - 1), p[1]); out.right = await geo()
          await hold(s.r - 30, s.b - 8); out.nearBottom = await geo()
          await hold(s.r - 30, Math.min(s.b + 12, s.ih - 1)); out.bottom = await geo()
          await api.pointer('mouseReleased', s.r - 30, Math.min(s.b + 12, s.ih - 1), false); await api.sleep(150); out.released = await geo()
          await api.sleep(600); out.after = await geo()
          // a row number dragged down past the bottom: the rows follow
          await api.frame('document.getElementById("sh-grid").scrollTop = 0'); await api.sleep(300)
          const q = await at('5')
          await api.pointer('mouseMoved', q[0], q[1], false); await api.pointer('mousePressed', q[0], q[1], true)
          await api.pointer('mouseMoved', q[0], s.b - 10, true); await hold(q[0], Math.min(s.b + 12, s.ih - 1)); out.rows = await geo()
          await api.pointer('mouseReleased', q[0], Math.min(s.b + 12, s.ih - 1), false); await api.sleep(150)
          return out
        """ % json.dumps(probe), w=900)
        s, nr, right, nb, bottom = o["start"], o["nearRight"], o["right"], o["nearBottom"], o["bottom"]
        end = lambda g: re.match(r"C3:([A-Z]+)(\d+)$", g["sel"]).groups()
        ci = lambda t: sum((ord(ch) - 64) * 26 ** i for i, ch in enumerate(reversed(t)))
        self.assertEqual((s["sl"], s["st"]), (0, 0), s)
        self.assertGreater(nr["sl"], 0, nr)                                   # held at the right edge: it scrolled
        self.assertGreater(ci(end(nr)[0]), s["lastCol"], nr)                  # and the selection took columns out of sight before
        self.assertGreater(right["sl"], nr["sl"], right)                      # past it: on
        self.assertGreater(ci(end(right)[0]), ci(end(nr)[0]), right)
        self.assertGreater(nb["st"], 0, nb)                                   # at the bottom
        self.assertGreater(int(end(nb)[1]), s["lastRow"], nb)
        self.assertGreater(bottom["st"], nb["st"], bottom)                    # past it
        self.assertGreater(int(end(bottom)[1]), int(end(nb)[1]), bottom)
        for g in (s, nr, right, nb, bottom, o["after"]):
            self.assertGreater(g["n"], 10, g)
            self.assertLessEqual(g["off"], 1, g)                              # every cell under its letter and number
        self.assertEqual((o["released"]["sl"], o["released"]["st"]), (o["after"]["sl"], o["after"]["st"]))   # let go: it stops
        self.assertEqual(o["after"]["sel"], o["released"]["sel"])
        self.assertGreater(o["rows"]["st"], 0, o["rows"])
        self.assertRegex(o["rows"]["sel"], r"^5:\d+$")
        self.assertGreater(int(re.search(r"(\d+)$", o["rows"]["sel"]).group(1)), s["lastRow"], o["rows"])


if __name__ == "__main__":
    unittest.main()
