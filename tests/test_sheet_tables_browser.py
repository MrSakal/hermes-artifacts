"""Tables, names, pivot tables, links, groups, protection, hidden sheets and chart kinds of a sheet, used in a real
browser (headless Chrome, driven from node; skipped without them): by the person, and with Hermes' edits coming in."""

import base64
import json
import tempfile
import unittest
from pathlib import Path

import _browser as B
from test_sheet_browser import HELP, READY

ROWS = [["Item", "Qty", "Unit price", "Date"], ["Bolts", 120, 1.5, "2026-01-05"], ["Anchors", 44, 3.2, "2026-01-20"],
        ["Bolts", 60, 1.5, "2026-03-09"], ["Clamps", 22, 12, "2026-03-19"]]
PIVOT = '=PIVOT(Costs!A1:D5,"rows","Item","sum","Qty")'
# a cell or range by its address in the name box, words typed into the active cell, a sheet as the server holds it,
# a key with its modifiers (1 Alt, 8 Shift), the tabs shown
MORE = r"""
  const at = async name => { await api.frame('(() => { const n = document.querySelector(".sh-name"); n.focus(); n.value = ' + JSON.stringify(name) + '; n.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })) })()'); await api.sleep(150) }
  const type = async text => { await api.frame('document.getElementById("sh-grid").focus()'); await api.key('F2', 'F2', 113); await api.sleep(60); await api.type(text); await api.key('Enter', 'Enter', 13); await api.sleep(150) }
  const read = sheet => api.top('fetch("/op/" + location.pathname.split("/")[2], { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "sheet.read", args: { sheet: "' + sheet + '" } }) }).then(r => r.json())')
  const undo = async () => { await ctrl('z', 'KeyZ', 90); await api.sleep(200) }
  const tabs = () => api.frame('[...document.querySelectorAll(".sh-tab")].map(x => x.textContent)')
  const shown = () => api.frame('document.getElementById("sh-grid").innerText.replace(/\\s+/g, " ")')
  const hermes = async () => { await api.top('fetch("/hook/hermes").then(r => r.json())'); await api.top('window.__post("sheet", { op: "changed", by: "hermes" })'); await api.sleep(700) }
"""


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class TablesInTheBrowser(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from hermes_artifacts import sheets, store, xlsx_in
        cls.store, cls.sheets, cls.xlsx_in = store, sheets, xlsx_in
        cls.host = B.Host()

    @classmethod
    def tearDownClass(cls):
        cls.host.close()

    def pub(self, *more, **costs):
        spec = {"title": "Budget", "sheets": [{"name": "Costs", "rows": ROWS, **costs}, *more]}
        return self.store.publish(title="Budget", type="sheet", files={"sheet.json": spec})["id"]

    def run_page(self, aid, body, hermes=None):
        def edit():
            self.sheets.apply(aid, hermes, by="hermes", base_rev=self.sheets.load(aid)["sheets"][0]["rev"])
            return {"ok": True}
        self.host.hooks["hermes"] = edit
        r = B.drive(f"await api.size(1500, 800); await api.go({json.dumps(self.host.url(aid, lang='en'))}, 800); {READY}\n await api.sleep(1200)\n" + HELP + MORE + body)
        self.assertIsNone(r.get("err"), r)
        self.assertEqual(r.get("logs"), [], r.get("logs"))
        return r["out"]

    def test_a_table_grows_by_hand_and_with_hermes_edit_and_is_undone(self):
        o = self.run_page(self.pub(), """
          const out = {}
          await at('B2'); await menuAt(200, 110); await item(/^Format/); await item(/as table/); await settle(); out.made = (await read('Costs')).look.tables
          await at('A6'); await type('Rails'); await settle(); out.grown = (await read('Costs')).look.tables
          await hermes(); out.hermes = [(await read('Costs')).look.tables, await shown()]
          await undo(); await undo(); await settle(); const r = await read('Costs'); out.undone = [r.look.tables || null, r.rows[5], r.rows[6]]
          return out
        """, hermes=[{"op": "set", "range": "A7", "values": [["Nuts", 5]]}])
        name = next(iter(o["made"]))
        self.assertEqual(o["made"], {name: {"range": "A1:D5"}})
        self.assertEqual(o["grown"], {name: {"range": "A1:D6"}})
        self.assertEqual(o["hermes"][0], {name: {"range": "A1:D7"}})
        self.assertIn("Nuts", o["hermes"][1])
        self.assertEqual(o["undone"][2][:2], ["Nuts", 5])  # Hermes' row stays

    def test_hermes_edit_draws_the_grid_once_lit_and_the_light_goes_out_by_itself(self):
        o = self.run_page(self.pub(look={"tables": {"Data": {"range": "A1:D5"}}}), """
          await api.frame(`(() => { const cell = [...document.querySelectorAll('#sh-grid .sh-c')].find(c => c.textContent === 'Clamps'); let shows = cell._k; window.__drawn = 0
            Object.defineProperty(cell, '_k', { get: () => shows, set: k => { shows = k; window.__drawn++ } }) })()`)
          const seen = () => api.frame('[window.__drawn, [...document.querySelectorAll("#sh-grid .sh-c.hf")].map(c => c.textContent), document.querySelectorAll(".sh-who").length]')
          const out = {}
          await hermes(); out.lit = await seen()
          await api.sleep(2600); out.after = await seen()
          return out
        """, hermes=[{"op": "set", "range": "A3", "values": [["Nuts", 5]]}])
        self.assertEqual(o["lit"], [1, ["Nuts", "5"], 1])
        self.assertEqual(o["after"], [1, [], 0])

    def test_an_export_works_after_its_library_failed_to_load_once(self):
        o = self.run_page(self.pub(), """
          await api.top(`(() => { const real = window.fetch; let failed = false; window.__asked = 0
            window.fetch = (url, how) => { if (!how || !String(how.body).includes('fflate')) return real(url, how); window.__asked++
              if (failed) return real(url, how); failed = true; return Promise.reject(new Error('gone')) } })()`)
          const out = []
          for (let i = 0; i < 2; i++) { await api.top('window.__post("export", { id: "xlsx" })'); await api.sleep(1200); out.push(await api.frame('!!window.fflate')) }
          return [out, await api.top('window.__asked')]
        """)
        self.assertEqual(o, [[False, True], 2])

    def test_a_name_and_a_tables_column_are_used_in_formulas(self):
        o = self.run_page(self.pub(look={"tables": {"Items": {"range": "A1:D5"}}}), """
          await at('B2:B5'); await at('Amount'); await at('F1'); await type('=SUM(Amount)'); await at('F2'); await type('=SUM(Items.Unit_price)'); await settle()
          await api.sleep(1500); const r = await read('Costs'); return [r.look.names, r.values.F1, r.values.F2]
        """)
        self.assertEqual(o, [{"Amount": "B2:B5"}, 246, 18.2])

    def test_a_pivot_table_follows_its_source_and_is_not_typed_over(self):
        o = self.run_page(self.pub({"name": "Pivot", "rows": [[PIVOT]]}), """
          const out = {}; await hit('.sh-tab', /Pivot/, 'tab'); await api.sleep(500); out.first = await shown()
          await at('B2'); await api.key('Delete', 'Delete', 46); await api.key('5', 'Digit5', 53); await api.sleep(200)
          out.editor = await api.frame('!document.querySelector(".sh-edwrap").hidden')
          await hermes(); out.after = await shown(); out.rows = (await read('Pivot')).rows
          return out
        """, hermes=[{"op": "set", "range": "B2", "values": [[1120]]}])
        self.assertIn("246", o["first"])
        self.assertIn("1246", o["after"].replace(",", ""))
        self.assertFalse(o["editor"])
        self.assertEqual(o["rows"], [[PIVOT]])

    def test_links_groups_moves_protection_and_hidden_sheets(self):
        o = self.run_page(self.pub({"name": "Two", "rows": [["x"]]}), """
          const out = {}
          await at('A2'); await ctrl('k', 'KeyK', 75); await api.sleep(200); await api.type('javascript:alert(1)'); await api.key('Enter', 'Enter', 13); await settle(); out.bad = (await read('Costs')).fmt
          await api.frame('document.querySelector(".sh-link input").value = ""'); await api.type('example.com/x'); await api.key('Enter', 'Enter', 13); await settle(); out.link = (await read('Costs')).fmt.A2
          await at('A3:A4'); await api.key('ArrowRight', 'ArrowRight', 39, 9); await settle(); out.group = (await read('Costs')).look.groups
          await at('B1'); await menuAt(200, 60); await item(/^(Move )?[Cc]olumn right|Move right/); await settle(); out.moved = (await read('Costs')).rows[0]
          await at('C1:C5'); await menuAt(300, 130); await item(/Protect cells/); await settle(); await api.key('Delete', 'Delete', 46); await settle()
          let r = await read('Costs'); out.kept = [r.look.protect, r.rows[1]]
          await api.frame('[...document.querySelectorAll(".sh-tab")].pop().dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 180, clientY: 780 }))'); await api.sleep(200); await item(/Hide/); await settle()
          out.hidden = [await tabs(), (await read('Two')).look]
          return out
        """)
        self.assertEqual(o["bad"], {})
        self.assertEqual(o["link"], {"link": "https://example.com/x"})
        self.assertEqual(o["group"], {"rows": [{"at": "3:4"}]})
        self.assertEqual(o["moved"], ["Item", "Unit price", "Qty", "Date"])
        self.assertEqual(o["kept"], [["C1:C5"], ["Bolts", 1.5, 120, "2026-01-05"]])
        self.assertEqual(o["hidden"], [["Costs"], {"hidden_sheet": True}])

    def test_the_workbook_saved_from_the_page_opens_with_its_tables(self):
        aid = self.pub({"name": "Pivot", "rows": [[PIVOT]]}, look={"tables": {"Items": {"range": "A1:D5"}}, "names": {"Amount": "B2:B5"}})
        o = self.run_page(aid, """
          await api.top('window.__post("export", { id: "xlsx" })')
          const sent = 'window.__ops.filter(o => o.op === "download").map(o => o.args.content)[0]'
          for (let i = 0; i < 40 && !(await api.top('!!' + sent)); i++) await api.sleep(100)
          return api.top('new Response(' + sent + ').arrayBuffer().then(b => btoa([...new Uint8Array(b)].map(x => String.fromCharCode(x)).join("")))')
        """)
        path = Path(tempfile.mkdtemp()) / "a.xlsx"
        path.write_bytes(base64.b64decode(o))
        costs, pivot = self.xlsx_in.to_sheet_json(path)["sheets"]
        self.assertEqual((costs["look"]["tables"], costs["look"]["names"]), ({"Items": {"range": "A1:D5"}}, {"Amount": "B2:B5"}))
        self.assertIn(246, [v for row in pivot["rows"] for v in row])  # a pivot table goes out as its values

    def test_find_takes_whole_cells_and_formulas_and_says_what_it_cannot_replace(self):
        rows = [["Bolt", 5.2, "=LEN(A1)"], ["Bolts", True, "bolt"], ["Bolt", 5, None]]
        aid = self.store.publish(title="F", type="sheet", files={"sheet.json": {"title": "F", "sheets": [
            {"name": "S", "rows": rows, "formats": {"B1": {"num": "0"}}, "look": {"protect": ["A3"]}}]}})["id"]
        o = self.run_page(aid, """
          const out = {}, fill = async (i, text) => { await api.frame('(() => { const f = document.querySelectorAll(".dc-find input")[' + i + ']; f.focus(); f.value = ' + JSON.stringify(text) + '; f.dispatchEvent(new Event("input", { bubbles: true })) })()'); await api.sleep(100) }
          const count = () => api.frame('document.querySelector(".dc-findn").textContent')
          const way = async re => { await hit('.dc-find button', /^Search in/, 'button'); await api.sleep(200); await item(re); await api.sleep(150) }
          await ctrl('h', 'KeyH', 72); await fill(0, 'len('); out.formulaOff = await count(); await way(/Search in formulas/); out.formulaOn = await count()
          await way(/Search in formulas/); await fill(0, 'bolt'); out.part = await count(); await way(/Match entire cell/); out.whole = await count()
          await fill(0, '5'); out.shown = await count()
          await fill(0, 'bolt'); await fill(1, 'Nut'); await hit('.dc-find button', /^Replace all$/, 'button'); await settle(); out.rows = (await read('S')).rows
          return out
        """)
        self.assertEqual({k: v.split("/")[-1] for k, v in o.items() if k != "rows"},
                         {"formulaOff": "0", "formulaOn": "1 · 1 can't be replaced", "part": "4 · 1 can't be replaced", "whole": "3 · 1 can't be replaced",
                          "shown": "2 · 1 can't be replaced"})  # 5.2 shown as 5 is found, and not cut up
        self.assertEqual([r[0] for r in o["rows"]], ["Nut", "Bolts", "Bolt"])
        self.assertEqual((o["rows"][0][1], o["rows"][0][2], o["rows"][1][2]), (5.2, "=LEN(A1)", "Nut"))

    def test_an_earlier_version_brings_its_table_back(self):
        aid = self.pub(look={"tables": {"Items": {"range": "A1:D5"}}})
        self.sheets.apply(aid, [{"op": "look", "tables": {"Items": None}}], by="user")
        self.assertNotIn("tables", self.sheets.read(aid).get("look") or {})
        self.sheets.restore(aid, None, 1)
        self.assertEqual(self.sheets.read(aid)["look"]["tables"], {"Items": {"range": "A1:D5"}})

    def test_each_chart_kind_draws_or_says_why_not(self):
        rows = [["Step", "Start", "End", "State"], ["Dig", "2026-01-05", "2026-01-20", "Done"], ["Pour", "2026-02-01", "2026-02-20", "Doing"]]
        charts = [{"type": "timeline", "range": "A1:C3", "at": "F1"}, {"type": "timeline", "range": "A1:A3", "at": "F18"}]
        aid = self.store.publish(title="Plan", type="sheet", files={"sheet.json": {"title": "Plan", "sheets": [{"name": "S", "rows": rows, "charts": charts}]}})["id"]
        drawn, refused = self.run_page(aid, """return api.frame('[...document.querySelectorAll(".sh-chart")].map(c => [c.textContent, !!c.querySelector(".sh-chart-no")])')""")
        self.assertFalse(drawn[1], drawn)
        self.assertIn("Pour", drawn[0])
        self.assertTrue(refused[1], refused)


if __name__ == "__main__":
    unittest.main()
