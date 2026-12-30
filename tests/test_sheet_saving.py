"""What a person does in a sheet is never lost or put in the wrong place (headless Chrome, driven from node; skipped
without them): a save that fails, is answered late or refused, a page that closes, rows Hermes moves under an open
editor, and an undo after Hermes changed the same cells."""

import json
import unittest
from unittest import mock

import _browser as B
from test_sheet_browser import HELP, READY

MORE = r"""
  // the page's saves: 'fail' (an error), 'lose' (made, its answer lost), 'hold' (made after a moment), else as they are
  await api.top(`(() => { const f = window.fetch; window.fetch = (u, o) => {
    const save = String(u).startsWith('/op/') && /"sheet.edit"/.test((o || {}).body || ''), how = save && window.__saves;
    if (how === 'fail') return Promise.reject(new Error('down'));
    if (how === 'lose') return f(u, o).then(() => { throw new Error('cut') });
    if (how === 'hold') return new Promise(r => setTimeout(r, 4000)).then(() => f(u, o));
    return f(u, o) } })()`)
  const saves = how => api.top('window.__saves = ' + JSON.stringify(how || ''))
  const hook = name => api.top('fetch("/hook/' + name + '").then(r => r.json())')
  const hermes = async name => { await hook(name); await api.top('window.__post("sheet", {})'); await api.sleep(500) }
  const status = () => api.frame('document.querySelector(".sh-status").textContent')
  const said = () => api.top('window.__ops.filter(o => o.op === "notify").map(o => o.args.message)')
  const lost = () => api.frame('(document.querySelector(".sh-lost > span") || {}).textContent || ""')
  const keys = async t => { for (const ch of t) { await api.press(ch, 'Key', 0, ch); await api.sleep(15) } }
  const enter = () => api.press('Enter', 'Enter', 13, '\r')
  const at = async (ref) => { await api.frame('(() => { const n = document.querySelector(".sh-name"); n.focus(); n.value = "' + ref + '"; n.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })) })()'); await api.sleep(60) }
  const put = async (ref, t) => { await at(ref); await keys(t); await enter() }
  const undo = async () => { await api.frame('document.getElementById("sh-grid").focus()'); await api.key('z', 'KeyZ', 90, 2); await api.sleep(100) }
  const paste = async (ref, text) => { await at(ref); await api.frame(`(() => { const d = new DataTransfer(); d.setData("text/plain", ${JSON.stringify(text)}); document.dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true })) })()`); await api.sleep(200) }
  const copy = async (ref, kind) => { await at(ref); await api.frame(`(() => { window.__clip = new DataTransfer(); document.dispatchEvent(new ClipboardEvent("${kind}", { clipboardData: window.__clip, bubbles: true, cancelable: true })) })()`) }
  const pasteClip = async ref => { await at(ref); await api.frame('document.dispatchEvent(new ClipboardEvent("paste", { clipboardData: window.__clip, bubbles: true, cancelable: true }))'); await api.sleep(200) }
  const importFile = async (place, name, text) => { await api.frame('HTMLInputElement.prototype.click = () => {}'); await command(place)
    await api.frame(`(() => { const d = new DataTransfer(), i = document.querySelector("input[type=file]"); d.items.add(new File([${text}], "${name}")); i.files = d.files; i.dispatchEvent(new Event("change")) })()`); await api.sleep(700) }
  const dialog = () => api.frame('[...document.querySelectorAll(".sh-cuts li")].map(l => l.textContent)')
  const answer = async i => { await api.frame('document.querySelectorAll(".sh-dlg button")[' + i + '].click()'); await api.sleep(300) }
  const typed = () => api.frame('(() => { const e = document.querySelector(".sh-edwrap"); return e.hidden ? null : document.querySelector(".sh-ed").value })()')
"""


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class SavingInTheBrowser(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from hermes_artifacts import store, sheets
        cls.store, cls.sheets = store, sheets
        cls.host = B.Host()

    @classmethod
    def tearDownClass(cls):
        cls.host.close()

    def setUp(self):
        self.aid = self.store.publish(title="Budget", type="sheet", files={"sheet.json": {"title": "Budget", "sheets": [
            {"name": "Costs", "rows": [["Item", "Cost"], ["Bolts", 3], ["Anchors", 9], ["Clamps", 5], ["Rails", 24]]},
            {"name": "Sums", "rows": [["=SUM(Costs!B2:B5)"]]}]}})["id"]

    def hermes(self, name, *ops):
        def go():
            sheet = self.sheets.load(self.aid)["sheets"][0]
            with mock.patch.object(self.store, "typing_hits", return_value=[]):  # as when the page's word that it types is late
                return self.sheets.apply(self.aid, list(ops), by="hermes", sheet=sheet["id"], base_rev=sheet["rev"])
        self.host.hooks[name] = go

    def page(self, body):
        r = B.drive(f"await api.size(1500, 800); await api.go({json.dumps(self.host.url(self.aid))}, 800); {READY}\n" + HELP + MORE + body)
        self.assertIsNone(r.get("err"), r)
        self.assertEqual(r.get("logs"), [], r.get("logs"))
        return r["out"]

    def cells(self, sheet=0):
        return self.sheets.load(self.aid)["sheets"][sheet]["cells"]

    def test_a_failed_save_is_kept_and_made_once(self):
        o = self.page("""
          const out = {}
          await saves('fail'); await put('A2', 'nuts'); await api.sleep(700); out.failing = await status()
          await put('A3', 'pins'); await api.sleep(1200); out.still = await status(); out.said = (await said()).length
          await saves('lose'); await at('A5'); await rowKeys(); await api.sleep(1500); out.lost = await status()
          await saves(''); for (let i = 0; i < 40 && !/^(Saved|Elmentve)$/.test(await status()); i++) await api.sleep(150)
          out.end = await status(); return out
        """)
        for k in ("failing", "still", "lost"):
            self.assertRegex(o[k], "^(Not saved yet|Még nincs mentve)", o)
        self.assertEqual(o["said"], 1, o)
        self.assertRegex(o["end"], "^(Saved|Elmentve)$")
        c = self.cells()
        self.assertEqual([c.get(f"A{r}") for r in range(1, 8)], ["Item", "nuts", "pins", "Clamps", None, "Rails", None])  # one row, not one per try

    def test_a_page_that_closes_sends_everything_in_order(self):
        self.page("""
          await saves('hold'); await put('A2', 'nuts'); await at('A4'); await rowKeys()
          await put('A5', 'last'); await at('B2'); await keys('77')
          await api.top('window.__saves = ""; document.getElementById("f").remove()'); await api.sleep(5000); return 1
        """)
        c = self.cells()
        self.assertEqual([c.get(f"A{r}") for r in range(1, 7)], ["Item", "nuts", "Anchors", None, "Clamps", "last"])
        self.assertEqual(c["B2"], 77)

    def test_one_conflicting_cell_costs_neither_the_rest_nor_the_undo_steps(self):
        self.hermes("other", {"op": "set", "range": "B3", "values": [[90]]})
        o = self.page("""
          const out = {}
          await put('A2', 'nuts'); await settle()
          await hook('other'); await put('B3', '10'); await put('B4', '11'); await settle()
          out.said = await lost(); out.saved = (await server()).rows
          await undo(); await undo(); await undo(); await settle(); out.back = (await server()).rows; return out
        """)
        self.assertEqual([r[1] for r in o["saved"]], ["Cost", 3, 90, 11, 24])
        self.assertRegex(o["said"], r"B3[^\n]*\n10$")
        self.assertEqual([r[:2] for r in o["back"]], [["Item", "Cost"], ["Bolts", 3], ["Anchors", 90], ["Clamps", 5], ["Rails", 24]])

    def test_a_refused_edit_is_named_and_the_others_stay(self):
        o = self.page("""
          const out = {}
          await api.top(`(() => { const f = window.fetch; window.fetch = (u, o) => { if (o && /"sheet.edit"/.test(o.body || '')) o.body = o.body.replace('"[[bad]]"', JSON.stringify('x'.repeat(5000))); return f(u, o) } })()`)
          await saves('fail'); await put('A2', '[[bad]]'); await put('A3', 'pins'); await saves(''); await api.sleep(4500)  // both in one request
          out.status = await status(); out.said = await lost()
          out.shown = await api.frame('[...document.querySelectorAll("#sh-grid .sh-c")].map(c => c.textContent)'); return out
        """)
        self.assertRegex(o["status"], "^(Not everything|Nem minden)")
        self.assertRegex(o["said"], r"A2[^\n]*\n\[\[bad\]\]$")
        self.assertIn("Bolts", o["shown"])
        self.assertNotIn("[[bad]]", o["shown"])
        self.assertEqual((self.cells()["A2"], self.cells()["A3"]), ("Bolts", "pins"))

    def test_words_that_could_not_be_saved_are_kept_whole_until_copied_or_closed(self):
        note = "A note of more than forty characters, typed while the saves fail, with its end $& here"
        self.hermes("other", {"op": "set", "range": "A2:B3", "values": [["Nuts", 1], ["Pins", 2]]})
        self.hermes("gone", {"op": "delete_sheet"})
        o = self.page(f"const note = {json.dumps(note)}\n" + """
          const out = {}, take = () => api.frame('document.querySelector(".sh-lost .kit-toast-act").click()')
          await api.frame('Object.defineProperty(navigator, "clipboard", { value: { writeText: t => { window.__copied = t; return window.__noCopy ? Promise.reject(new Error("no")) : Promise.resolve() } } }); document.execCommand = () => false')
          await saves('fail'); await paste('A2', note + '\\t7\\nsecond\\t8'); await hook('other'); await saves(''); await api.sleep(4500)
          out.first = await lost()
          await api.frame('kit.undoToast("over it", "Undo", () => {})'); await api.sleep(100); out.covered = await lost()
          await api.frame('document.querySelector(".kit-toast-undo [aria-label]").click()'); await api.sleep(100); out.again = await lost()
          await api.frame('window.__noCopy = true'); await take(); await api.sleep(200); out.failed = await lost()
          await saves('fail'); await put('A5', note); await hook('gone'); await saves(''); await api.sleep(4500)
          out.both = await lost()
          await api.frame('window.__noCopy = false'); await take(); await api.sleep(200)
          out.copied = await api.frame('window.__copied'); out.after = await lost(); return out
        """)
        block = f"{note}\t7\nsecond\t8"
        self.assertTrue(o["first"].endswith("\n" + block), o)
        self.assertEqual((o["covered"], o["again"], o["failed"]), ("", o["first"], o["first"]))
        self.assertTrue(o["both"].startswith(o["first"]) and o["both"].endswith("\n" + note), o)
        self.assertRegex(o["both"], "deleted meanwhile|Közben törölték")
        self.assertEqual((o["copied"], o["after"]), (f"{block}\n{note}", ""))

    def test_values_pasted_under_a_merged_cell_are_named_and_can_be_copied(self):
        self.aid = self.store.publish(title="M", type="sheet", files={"sheet.json": {"title": "M", "sheets": [
            {"name": "S", "rows": [["one", "two"], ["three", "four"]], "merges": ["D2:E3"]}]}})["id"]
        o = self.page("""
          const out = {}, close = () => api.frame('document.querySelector(".sh-lost button:last-child").click()')
          await paste('D1', 'a\\tb\\nc\\td\\ne\\tf'); await settle(); out.text = await lost(); out.rows = (await server()).rows; await close()
          await copy('A1:B2', 'copy'); await pasteClip('D2'); await settle(); out.cells = await lost(); await close()
          await copy('A1', 'copy'); await pasteClip('D1:E3'); await settle(); out.one = await lost()
          return out
        """)
        self.assertRegex(o["text"], r"\(E2, D3, E3\):\nd\ne\tf$")
        self.assertEqual([r[3:] for r in o["rows"]], [["a", "b"], ["c"], []][:len(o["rows"])])
        self.assertRegex(o["cells"], r"\(E2, D3, E3\):\ntwo\nthree\tfour$")
        self.assertEqual(o["one"], "")

    def test_an_open_editor_follows_its_cell(self):
        self.hermes("row", {"op": "insert_rows", "at": 1})
        self.hermes("sort", {"op": "sort", "range": "A3:B6", "col": "A"})
        self.hermes("gone", {"op": "delete_rows", "at": 3})
        self.hermes("cell", {"op": "set", "range": "D1:D3", "values": [["a"], ["b"], ["c"]]})
        o = self.page("""
          const out = {}
          await at('B2'); await keys('=B3*2'); await hermes('cell'); await hermes('row'); out.f = await typed(); await enter(); await settle()
          await at('B4'); await keys('10'); await hermes('sort'); out.t = await typed(); await enter(); await settle()
          await at('A3'); await keys('lost words'); await hermes('gone'); out.g = await typed(); out.said = [await lost()]
          return out
        """)
        self.assertEqual((o["f"], o["t"], o["g"]), ("=B4*2", "10", None))
        c = self.cells()  # Bolts' formula and Anchors' 10, each beside its name; then the row of Anchors went
        self.assertEqual([[c.get(f"A{r}"), c.get(f"B{r}")] for r in range(2, 6)], [["Item", "Cost"], ["Bolts", c["B3"]], ["Clamps", 5], ["Rails", 24]])
        self.assertTrue(any("lost words" in t for t in o["said"]), o["said"])

    def test_the_browsers_undo_of_a_formula_being_typed_goes_all_the_way(self):
        self.hermes("cell", {"op": "set", "range": "D1:D3", "values": [["a"], ["b"], ["c"]]})
        o = self.page("""
          await at('C2'); await keys('=SUM(B2:B4)+B5'); await hermes('cell'); await keys('*2')
          for (let i = 0; i < 3; i++) await api.key('z', 'KeyZ', 90, 2)
          return await typed()
        """)
        self.assertIn(o, ("", "="))  # the first letter opened the editor

    def test_undo_leaves_what_hermes_changed_since(self):
        self.hermes("cell", {"op": "set", "range": "B2", "values": [[50]]})
        self.hermes("row", {"op": "insert_rows", "at": 1}, {"op": "set", "range": "A1", "values": [["Title"]]})
        o = self.page("""
          const out = {}, col = async () => (await server()).rows.map(r => r.slice(0, 2))
          await paste('B2', '3\\t\\n5\\n9'); await settle()
          await hermes('cell'); await hermes('row'); await undo(); await settle(); out.back = await col(); out.said = await said()
          return out
        """)
        self.assertEqual(o["back"], [["Title"], ["Item", "Cost"], ["Bolts", 50], ["Anchors", 9], ["Clamps", 5], ["Rails", 24]])
        self.assertTrue(any("B3" in t for t in o["said"]), o["said"])

    def test_a_deleted_sheet_comes_back_with_the_formulas_on_it(self):
        o = self.page("""
          const out = {}, tabs = () => api.frame('[...document.querySelectorAll(".sh-tab")].map(t => t.title)')
          await api.frame('document.querySelector(".sh-tab.on").dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 40, clientY: 780 }))'); await api.sleep(300)
          await item('/^(Delete sheet|Munkalap törlése)/'); await item('/^(Delete|Törlés)$/'); await settle(); out.gone = await tabs()
          await undo(); await settle(); out.back = await tabs(); return out
        """)
        self.assertEqual((o["gone"], o["back"]), (["Sums"], ["Costs", "Sums"]))
        self.assertEqual((self.cells()["B2"], self.cells(1)["A1"]), (3, "=SUM(Costs!B2:B5)"))

    def test_an_import_says_what_does_not_fit_and_can_be_undone(self):
        o = self.page("""
          const out = {}, big = '"Name;Qty\\\\n" + "a;1\\\\n".repeat(5001)'
          await importFile('import-replace', 'stock.csv', big); out.asked = await dialog(); await answer(0); await settle(); out.kept = await colA()
          await importFile('import-replace', 'stock.csv', big); await answer(1); await settle(); out.saved = await colA(); out.said = await said()
          await undo(); await settle(); out.back = await colA()
          await importFile('import-replace', 'small.csv', '"Name;Qty\\\\nb;2"'); out.plain = await dialog(); await settle(); out.small = await colA(); return out
        """)
        self.assertEqual(len(o["asked"]), 1, o)
        self.assertRegex(o["asked"][0], r"stock: 4\b")
        self.assertEqual(o["kept"]["a"][:3], ["Item", "Bolts", "Anchors"])
        self.assertEqual(o["saved"]["a"][:3], ["Name", "a", "a"])
        self.assertTrue(any("mport" in t for t in o["said"]), o["said"])
        self.assertEqual(o["back"]["a"][:5], ["Item", "Bolts", "Anchors", "Clamps", "Rails"])
        self.assertEqual((o["plain"], o["small"]["a"][:3]), ([], ["Name", "b", None]))

    def test_a_paste_past_the_edge_and_text_stay_as_they_are(self):
        o = self.page("""
          const out = {}
          await paste('CU1', '1\\t2\\t3\\n4\\t5'); await settle(); out.edge = await said()
          await paste('D1', "007\\t+36301234567\\t'=1+1"); await at('F1'); await api.key('F2', 'F2', 113); await api.sleep(100); out.edit = await typed(); await enter(); await settle()
          out.shown = await api.frame('[...document.querySelectorAll("#sh-grid .sh-c")].map(c => c.textContent)'); return out
        """)
        self.assertTrue(any(t.startswith("1 ") for t in o["edge"]), o["edge"])
        c = self.cells()
        self.assertEqual([c.get(k) for k in ("CU1", "CV1", "CU2", "CV2", "D1", "E1", "F1")], [1, 2, 4, 5, "007", "+36301234567", "'=1+1"])
        self.assertEqual(o["edit"], "'=1+1")
        self.assertIn("=1+1", o["shown"])

    def test_a_cut_takes_the_cells_as_they_are_now(self):
        self.hermes("cell", {"op": "set", "range": "B2", "values": [[50]]})
        o = self.page("""
          const out = {}
          await copy('A2:B2', 'cut'); await hermes('cell'); await pasteClip('D1'); await settle(); out.moved = (await server()).rows
          await undo(); await settle(); out.back = (await server()).rows; return out
        """)
        self.assertEqual((o["moved"][0], o["moved"][1][:2]), (["Item", "Cost", None, "Bolts", 50], []))
        self.assertEqual([r[:2] for r in o["back"][:2]], [["Item", "Cost"], ["Bolts", 50]])

    def test_a_large_formatted_column_deleted_comes_back_and_text_cells_take_what_is_typed(self):
        rows = [["N", "V"] + ["h"] * 4] + [[(r * 7) % 1200, r] + ["x"] * 4 for r in range(1200)]  # 7206 formatted cells
        self.aid = self.store.publish(title="Big", type="sheet", files={"sheet.json": {"title": "Big", "sheets": [
            {"name": "Data", "rows": rows, "formats": {"A2:F1201": {"bg": "#ffeeaa"}, "H1:H3": {"num": "@"}}}, {"name": "Other", "rows": [["o"]]}]}})["id"]
        o = self.page("""
          const out = {}
          await at('A3'); await api.key(' ', 'Space', 32, 2); await api.key('-', 'Minus', 189, 3); await settle(); out.gone = await colA()
          await undo(); await settle(); out.back = await colA()
          await put('H1', '=1+1'); await put('H2', '1/2/2026'); await settle()
          await copy('A1:B1', 'cut'); await api.frame('document.querySelectorAll(".sh-tab")[1].click()'); await api.sleep(500); await pasteClip('C3'); await settle()
          return out
        """)
        self.assertEqual(o["gone"]["a"][:3], ["V", 0, 1])
        self.assertEqual(o["back"]["a"][:4], ["N", 0, 7, 14])
        self.assertEqual(self.sheets.load(self.aid)["sheets"][0]["fmt"]["A1201"], {"bg": "#ffeeaa"})
        self.assertEqual((self.cells()["H1"], self.cells()["H2"]), ("'=1+1", "1/2/2026"))
        self.assertNotIn("A1", self.cells())
        self.assertEqual((self.cells(1)["C3"], self.cells(1)["D3"]), ("N", "V"))

    def test_a_cut_to_another_sheet_is_one_step(self):
        self.page("""
          await copy('A2', 'cut'); await api.frame('document.querySelectorAll(".sh-tab")[1].click()'); await api.sleep(500); await pasteClip('C3'); await settle()
          await undo(); await settle(); return 1
        """)
        self.assertEqual(self.cells().get("A2"), "Bolts")
        self.assertNotIn("C3", self.cells(1))

    def moved(self, *ops, before="", after="", sheet=1):
        """What the page said and showed, and each sheet's cells on the server, after A2:B2 was cut and pasted into C3:D3 of
        the other sheet, while the ops (Hermes') are made there before the paste is saved."""
        def go():
            sh = self.sheets.load(self.aid)["sheets"][sheet]
            with mock.patch.object(self.store, "typing_hits", return_value=[]):
                self.sheets.apply(self.aid, list(ops), by="hermes", sheet=sh["id"], base_rev=sh["rev"])
        self.host.hooks["there"] = go
        o = self.page(f"""
          const shown = () => api.frame('[...document.querySelectorAll("#sh-grid .sh-c")].map(c => c.textContent).filter(Boolean)')
          const tab = async i => {{ await api.frame('document.querySelectorAll(".sh-tab")[' + i + '].click()'); await api.sleep(500) }}
          const out = {{}}
          {before}
          await copy('A2:B2', 'cut'); await tab(1); await saves('fail'); await pasteClip('C3'); await hook('there'); await saves(''); await api.sleep(3500); await settle()
          out.said = (await said()).concat(await api.frame('[...document.querySelectorAll(".kit-toast span")].map(t => t.textContent)')); out.shown = await shown()
          {after}
          return out""")
        cells = [self.cells(i) if i < len(self.sheets.load(self.aid)["sheets"]) else {} for i in (0, 1)]
        return o, cells

    def test_replace_all_over_two_sheets_is_one_step(self):
        # LR8-sheets-01; the sheet in view stays in view
        self.sheets.apply(self.aid, [{"op": "set", "range": "B2", "values": [["Bolts"]]}], by="user", sheet=self.sheets.load(self.aid)["sheets"][1]["id"])
        o = self.page("""
          const out = {}, fill = async (i, text) => { await api.frame('(() => { const f = document.querySelectorAll(".dc-find input")[' + i + ']; f.focus(); f.value = "' + text + '"; f.dispatchEvent(new Event("input", { bubbles: true })) })()'); await api.sleep(150) }
          const both = async () => { await settle(); return api.frame('[document.querySelector(".sh-tab[aria-selected=true]").textContent, [...document.querySelectorAll("#sh-grid .sh-c")].some(c => c.textContent === "Nuts")]') }
          await ctrl('h', 'KeyH', 72); await fill(0, 'Bolts'); await fill(1, 'Nuts'); await hit('.dc-find button', '/^(Replace all|Mind|Összes)/', 'button'); out.done = await both()
          await undo(); out.undone = await both(); await api.key('y', 'KeyY', 89, 2); out.redone = await both(); await undo(); out.end = await both(); return out
        """)
        self.assertEqual(o, {"done": ["Costs", True], "undone": ["Costs", False], "redone": ["Costs", True], "end": ["Costs", False]})
        self.assertEqual((self.cells()["A2"], self.cells(1)["B2"]), ("Bolts", "Bolts"))

    def test_a_text_too_long_is_refused_whole(self):
        # a field that takes at most so many characters never keeps the first part of a longer text
        self.sheets.apply(self.aid, [{"op": "set", "range": "A5:A6", "values": [["Rails" + "x" * 3995], ["Rails"]]}], by="user", sheet=self.sheets.load(self.aid)["sheets"][0]["id"])
        o = self.page("""
          const out = {}, long = 'x'.repeat(70), dlg = () => api.frame('(document.querySelector(".sh-dlg .sh-q-in") || {}).value')
          const close = async () => { await api.key('Escape', 'Escape', 27); await api.sleep(200) }
          await at('A2'); await btn('/^(Views|Nézetek)/'); await item('/^(New view|Új nézet)/'); const was = await dlg(); await api.type(long); out.view = (await dlg()) === was; await close()
          await api.frame('document.querySelector(".sh-tab").dispatchEvent(new MouseEvent("dblclick", { bubbles: true }))'); await api.sleep(200)
          await api.type(long); out.tab = await api.frame('(document.querySelector(".sh-tab input") || {}).value'); await close()
          out.said = await said()
          const list = async text => { await at('D2'); await btn('/^(Dropdown|Legördülő)/'); await api.frame('document.querySelector(".sh-dlg textarea").select()'); await api.type(text) }
          await list('one\\n' + long); await api.frame('document.querySelector(".sh-dlg .pri").click()'); await api.sleep(200); out.open = await dlg(); out.told = (await said()).pop()
          await api.mouse(700, 600); await api.sleep(300); out.lost = await lost(); await ctrl('h', 'KeyH', 72)
          await api.frame('document.querySelectorAll(".dc-find input").forEach((f, i) => { f.focus(); f.value = ["Rails", "Railings"][i]; f.dispatchEvent(new Event("input", { bubbles: true })) })'); await api.sleep(200)
          await hit('.dc-find button', '/^(Replace all|Mind)/', 'button'); out.replaced = await said(); await settle(); return out
        """)
        self.assertEqual((o["view"], o["tab"]), (True, "Costs"), o)
        self.assertEqual(len(o["said"]), 2, o)
        self.assertRegex(o["said"][0], "60")
        self.assertRegex(o["said"][1], "40")
        self.assertEqual(o["open"], "one\n" + "x" * 70)
        self.assertRegex(o["told"], "50.*60")
        self.assertRegex(o["lost"], r"\none\nx{70}$")
        self.assertNotIn("D2", self.sheets.load(self.aid)["sheets"][0]["fmt"])
        self.assertTrue(any(t.endswith(": A5") for t in o["replaced"]), o["replaced"])
        self.assertEqual((len(self.cells()["A5"]), self.cells()["A6"]), (4000, "Railings"))

    def test_a_cut_is_moved_whole_or_not_at_all(self):
        theirs = {"op": "set", "range": "D3", "values": [["theirs"]]}
        cases = {"changed": ([theirs], "Hermes"), "merged": ([{"op": "merge", "range": "C3:D3"}], ""), "gone": ([{"op": "delete_sheet"}], "")}
        for case, (ops, word) in cases.items():
            with self.subTest(case=case):
                self.setUp()
                o, cells = self.moved(*ops)
                self.assertEqual((cells[0].get("A2"), cells[0].get("B2")), ("Bolts", 3), o)
                self.assertNotIn("C3", cells[1])
                self.assertEqual(cells[1].get("D3"), "theirs" if case == "changed" else None)
                self.assertTrue(any(t.startswith(("Not moved", "Nem helyeztem")) and word in t for t in o["said"]), o["said"])

    def test_a_cut_the_page_knows_cannot_land_leaves_the_source(self):
        for op in ({"op": "look", "protect": ["C3"]}, {"op": "merge", "range": "C3:D3"}):
            with self.subTest(op=op["op"]):
                self.setUp()
                sh = self.sheets.load(self.aid)["sheets"][1]
                self.sheets.apply(self.aid, [op], by="user", sheet=sh["id"], base_rev=sh["rev"])
                o, cells = self.moved({"op": "set", "range": "H9", "values": [[1]]})
                self.assertEqual((cells[0].get("A2"), cells[0].get("B2"), cells[1].get("C3")), ("Bolts", 3, None), o)

    def test_a_cut_from_cells_hermes_changed_meanwhile_or_undone_after_it_loses_nothing(self):
        _, cells = self.moved({"op": "set", "range": "B2", "values": [[50]]}, sheet=0)
        self.assertEqual((cells[0].get("A2"), cells[0].get("B2"), cells[1].get("C3"), cells[1].get("D3")), ("Bolts", 50, None, None))
        self.setUp()
        self.hermes("late", {"op": "set", "range": "B2", "values": [[50]]})
        far = {"op": "set", "range": "H9", "values": [[1]]}
        _, cells = self.moved(far, after="await hermes('late'); await undo(); await settle()")
        self.assertEqual((cells[0].get("A2"), cells[0].get("B2"), cells[1].get("C3"), cells[1].get("D3")), (None, 50, "Bolts", 3))
        self.setUp()
        _, cells = self.moved(far, after="await undo(); await settle(); await redo(); await settle()", before="const redo = async () => { await api.key('y', 'KeyY', 89, 2); await api.sleep(100) }")
        self.assertEqual((cells[0].get("A2"), cells[0].get("B2"), cells[1].get("C3"), cells[1].get("D3")), (None, None, "Bolts", 3))

    def test_values_computed_in_slices_are_those_of_the_last_edit(self):
        rows = [["Rate", 1]] + [[f"Item {i}", f"=B$1*{i}", f"=ROUND(B{i}*1.27,0)"] for i in range(2, 5001)]
        self.aid = self.store.publish(title="Budget", type="sheet", files={"sheet.json": {"title": "Budget", "sheets": [{"name": "Costs", "rows": rows}]}})["id"]
        out = self.page("""
          const sent = () => api.top('Object.assign({}, ...window.__ops.filter(o => o.op === "sheet.vals").map(o => o.args.vals))')
          await put('B1', '2'); await api.sleep(850)   // the computing after this edit is under way
          await put('B1', '3'); await api.sleep(3000)
          const v = await sent(); return [Object.keys(v).length, v.B2, v.B5000, v.C5000]
        """)
        self.assertEqual(out, [9998, 6, 15000, 19050])


if __name__ == "__main__":
    unittest.main()
