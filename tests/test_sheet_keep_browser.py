"""A sheet in a real browser: a version brings the whole workbook back, undo leads to the right cells of other sheets,
and what is typed and not yet kept outlives the page (headless Chrome, driven from node; skipped without them)."""

import json
import unittest

import _browser as B
from test_sheet_browser import HELP, READY
from test_sheet_tables_browser import MORE

DOORS = {"name": "Doors", "rows": [["Door", "Qty"], ["A", 2], ["B", 3], ["C", 4]]}
SUM = {"name": "Sum", "rows": [["=SUM(Doors!B2:B4)", "=Doors!B3"]]}
PIVOT = '=PIVOT(Doors!A1:B4,"rows","Door","sum","Qty")'
COLUMN_A = """[...document.querySelectorAll("#sh-grid .sh-c")].filter(c => c.style.display !== "none" && c.textContent).map(c => c.textContent)"""
DOUBLE = """.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true }))"""
# {what is typed in: [how it is opened, what is typed, the field, what the server then holds]}
TYPED = {
    "cell": ["await at('A6'); await api.key('F2', 'F2', 113)", "Late", ".sh-ed", "(await read('Doors')).rows[5]?.[0]"],
    "formula field": ["await at('A7'); await api.clickIn('document.querySelector(\".sh-fx\")')", "=1+2", ".sh-fx", "(await read('Doors')).rows[6]?.[0]"],
    "name box": ["await at('B2:B4'); await api.frame('document.querySelector(\".sh-name\").select()'); await api.clickIn('document.querySelector(\".sh-name\")'); await api.frame('document.querySelector(\".sh-name\").select()')",
                 "Amount", ".sh-name", "(await read('Doors')).look.names?.Amount"],
    "sheet name": [f"await api.frame('document.querySelector(\".sh-tab.on\"){DOUBLE}')", "Gates", ".sh-tab input", "(await read('')).name"],
    "chart title": [f"await api.frame('document.querySelector(\".sh-chart-t\"){DOUBLE}')", "Late title", ".sh-dlg input", "(await read('')).charts[0].title"],
    "pivot heading": ["await at('D1'); await menuAt(460, 90); await item(/[Pp]ivot/); await hit('.sh-pv-t', /Door/, 'field'); await api.clickIn('document.querySelector(\".sh-pv input[type=text]\")')",
                      "Gate", ".sh-pv input[type=text]", "/Gate/.test((await read('')).rows[0][3])"],
}
KEPT = {"cell": "Late", "formula field": "=1+2", "name box": "B2:B4", "sheet name": "Gates", "chart title": "Late title", "pivot heading": True}

FULL = {**DOORS, "rows": [[*DOORS["rows"][0], None, PIVOT], *DOORS["rows"][1:]], "charts": [{"type": "bar", "range": "A1:B4", "title": "Doors", "at": "H2"}], "formats": {"A3": {"options": ["B", "C"]}},
        "rules": [{"range": "B2:B4", "if": "=B2>2", "bg": "#ffcc00"}], "look": {"tables": {"Stock": {"range": "A1:B4"}}, "names": {"Count": "B2:B4"}, "views": {"Mine": {}}}}
CELL_MENU = "await at('A2'); await menuAt(80, 115)"
ONLY_FIELD = "await api.frame('(() => { const f = document.querySelector(%s); f.focus(); f.select() })()')"
# {what is typed in: [how it is opened, what is typed, what the sheet then holds]}: the fields of dialogs, popovers and cards
IN_DIALOGS = {
    "link": ["await at('A2'); await ctrl('k', 'KeyK', 75)", "kept.org/a", lambda s: s["fmt"].get("A2", {}).get("link") == "https://kept.org/a"],
    "table name": [CELL_MENU + "; await item(/^Formatting/); await item(/Rename table/)", "Parts", lambda s: list(s["look"]["tables"]) == ["Parts"]],
    "new view": ["await btn(/^Views/); await item(/^New view/)", "Late", lambda s: sorted(s["look"]["views"]) == ["Late", "Mine"]],
    "view name": ["await btn(/^Views/); await item(/^Mine/); await btn(/^Views/); await item(/^Rename/)", "Late", lambda s: list(s["look"]["views"]) == ["Late"]],
    "number format": [CELL_MENU + "; await item(/^Cell type/); await item(/^Custom format/)", "0.000", lambda s: s["fmt"].get("A2", {}).get("num") == "0.000"],
    "chart range": ["const q = await api.frame('(() => { const q = document.querySelector(\".sh-plot\").getBoundingClientRect(); return [q.left + 40, q.top + 40] })()'); await menuAt(q[0], q[1]); await item(/^Change data range/)", "A1:B3",
                    lambda s: s["charts"][0]["range"] == "A1:B3"],
    "dropdown options": ["await at('A2'); await menuAt(80, 115); await item(/^Cell type/); await item(/^Dropdown/)", "Oak", lambda s: "Oak" in json.dumps(s)],
    "a dropdown's option": ["await at('A3'); await api.key('Enter', 'Enter', 13); await api.sleep(200); await api.frame('document.querySelector(\"[data-m]\").click()')", "Elm", lambda s: '["Elm", "C"]' in json.dumps(s) and s["cells"]["A3"] == "Elm"],
    "new range name": ["await at('B2:B4'); await menuAt(80, 115); await at('A2:A4'); await menuAt(80, 115); await item(/^Named ranges/); await item(/^Name this/)", "Leaves", lambda s: s["look"]["names"].get("Leaves") == "A2:A4"],
    "a name's range": [CELL_MENU + "; await item(/^Named ranges/); await item(/^Manage/); await hit('.sh-card .sh-rc', /Count/, 'name'); " + ONLY_FIELD % '".sh-rp-rng input"', "Doors!B2:B3", lambda s: s["look"]["names"] == {"Count": "B2:B3"}],
    "a rule's value": [CELL_MENU + "; await item(/^Conditional/); await item(/^Show rules/); await hit('.sh-card .sh-rc', /B2:B4/, 'rule'); " + ONLY_FIELD % '".sh-rp-part .sh-q-in"', "3", lambda s: "3" in s["rules"][0]["if"]],
    "row height": ["await at('2:2'); await menuAt(15, 115); await item(/^Resize row/)", "60", lambda s: s["look"].get("heights", {}).get("2") == 60],
    "font size": ["await at('A2'); await btn(/^Font size/); await item(/^Type a size/)", "20", lambda s: s["fmt"].get("A2", {}).get("size") == 20],
    "custom colour": ["await at('A2'); await btn(/^Fill colour/); await hit('.sh-colors button', /^Custom/, 'tab'); " + ONLY_FIELD % '".kit-cp-hex"', "#123456", lambda s: s["fmt"].get("A2", {}).get("bg") == "#123456"],
    "a rule's colour": [CELL_MENU + "; await item(/^Conditional/); await item(/^Show rules/); await hit('.sh-card .sh-rc', /B2:B4/, 'rule'); await api.frame('document.querySelector(\".sh-rp-c\").click()'); await api.sleep(200); await hit('.sh-colors button', /^Custom/, 'tab'); "
                        + ONLY_FIELD % '".kit-cp-hex"', "#123456", lambda s: s["rules"][0]["bg"] == "#123456"],
    "date": [CELL_MENU + "; await item(/^Cell type/); await item(/^Date and time/); await item(/^Pick a date/); await api.frame('(() => { const f = document.querySelector(\".sh-datep input\"); f.value = \"2027-01-02\"; f.dispatchEvent(new Event(\"input\", { bubbles: true })) })()')", "",
             lambda s: s["cells"]["A2"] == "2027-01-02"],
}


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class KeptInTheBrowser(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from hermes_artifacts import sheets, store
        cls.store, cls.sheets = store, sheets
        cls.host = B.Host()

    @classmethod
    def tearDownClass(cls):
        cls.host.close()

    def pub(self, *listed):
        return self.store.publish(title="Doors", type="sheet", files={"sheet.json": {"title": "Doors", "sheets": list(listed)}})["id"]

    def run_page(self, aid, body, hermes=None):
        def edit():
            self.sheets.apply(aid, hermes, by="hermes", sheet="Doors", base_rev=self.sheets.load(aid)["sheets"][0]["rev"])
            return {"ok": True}
        self.host.hooks["hermes"] = edit
        r = B.drive(f"await api.size(1500, 800); await api.go({json.dumps(self.host.url(aid, lang='en'))}, 800); {READY}\n await api.sleep(1200)\n" + HELP + MORE
                    + f"const cells = () => api.frame({json.dumps(COLUMN_A)}); const tab = name => hit('.sh-tab', name, 'tab')\n" + body)
        self.assertIsNone(r.get("err"), r)
        self.assertEqual(r.get("logs"), [], r.get("logs"))
        return r["out"]

    def cells(self, aid, sheet):
        return next(s["cells"] for s in self.sheets.load(aid)["sheets"] if s["name"] == sheet)

    def test_a_version_brings_the_whole_workbook_back_and_is_undone_by_the_one_before(self):
        aid = self.pub(DOORS, SUM)
        o = self.run_page(aid, """
          const out = {}
          await at('A2'); await rowKeys(false); await settle(); await at('B2'); await type('10'); await settle()
          await tab(/Sum/); out.changed = await cells(); await type('note'); await settle()
          const pick = async n => { await command('history'); await api.sleep(600); await api.clickIn('document.querySelectorAll(".sh-snap")[' + n + ']'); await api.sleep(900) }
          await pick(1); out.versions = await api.frame('document.querySelectorAll(".sh-snap").length')
          out.preview = await cells()  // computed from the other sheet as it was then
          await btn(/^Restore/); await api.sleep(1500); out.restored = await cells(); await tab(/Doors/); out.doors = await cells()
          await ctrl('z', 'KeyZ', 90); await settle(); out.undo = await cells()  // the steps are of what is no longer there
          await pick(1); await btn(/^Restore/); await api.sleep(1500); out.back = await cells()
          return out
        """)
        self.assertEqual(o["changed"], ["9", "3"])
        self.assertEqual(o["versions"], 2)
        self.assertEqual(o["preview"], ["9", "3"])
        self.assertEqual(o["restored"], ["9", "3"])
        self.assertEqual(o["doors"], o["undo"])
        self.assertEqual(o["doors"], ["Door", "Qty", "A", "2", "B", "3", "C", "4"])
        self.assertIn("10", o["back"])
        self.assertEqual(self.cells(aid, "Sum")["B1"], "=Doors!B4")

    def test_undo_and_redo_of_a_formula_follow_the_rows_hermes_put_into_the_other_sheet(self):
        aid = self.pub(DOORS, SUM)
        o = self.run_page(aid, """
          const out = {}, row = async () => (await read('Sum')).rows[0]
          await tab(/Sum/); await at('C1'); await type('=Doors!B4*2'); await at('B1'); await api.key('Delete', 'Delete', 46); await settle()
          await at('D1'); await api.key('F2', 'F2', 113); await api.type('=Doors!B2'); await hermes()
          out.typed = await api.frame('document.querySelector(".sh-ed").value'); await api.key('Escape', 'Escape', 27)
          await undo(); await undo(); await settle(); out.undone = await row()
          await ctrl('y', 'KeyY', 89); await settle(); out.redone = await row(); return out
        """, hermes=[{"op": "insert_rows", "at": 2}])
        self.assertEqual(o, {"typed": "=Doors!B3", "undone": ["=SUM(Doors!B3:B5)", "=Doors!B4"], "redone": ["=SUM(Doors!B3:B5)", "=Doors!B4", "=Doors!B5*2"]})

    def test_what_is_typed_outlives_the_page(self):
        ways = {"reloaded": "await api.top('location.reload()')",
                "closed": "await api.top('window.__post(\"finish\"); setTimeout(() => document.querySelector(\"iframe\").remove(), 0)')",
                "switched": "await api.top('document.querySelector(\"iframe\").remove()')"}
        for what, (start, text, _, kept) in TYPED.items():
            for way, leave in ways.items():
                with self.subTest(what=what, way=way):
                    aid = self.pub({**DOORS, "rows": [[*DOORS["rows"][0], None, PIVOT], *DOORS["rows"][1:]], "charts": [{"type": "bar", "range": "A1:B4", "title": "Doors", "at": "H2"}]})
                    o = self.run_page(aid, f"{start}; await api.sleep(200); await api.type({json.dumps(text)}); {leave}; await api.sleep(900); return {kept.replace(chr(39) + 'Doors' + chr(39), chr(39) * 2)}")
                    self.assertEqual(o, KEPT[what])

    def test_a_window_gone_before_it_heard_the_last_message_has_what_is_typed(self):
        # only what the host was told while the person typed counts: it is torn down before the page's last word reaches it
        held = {"cell": lambda s: s["cells"].get("A6") == "Late", "formula field": lambda s: s["cells"].get("A7") == "=1+2", "name box": lambda s: s["look"]["names"].get("Amount") == "B2:B4",
                "sheet name": lambda s: s["name"] == "Gates", "chart title": lambda s: s["charts"][0]["title"] == "Late title", "pivot heading": lambda s: "Gate" in s["cells"]["D1"]}
        fields = {what: (start, text, held[what]) for what, (start, text, _, _) in TYPED.items()} | IN_DIALOGS
        lost = []
        for what, (start, text, kept) in fields.items():
            aid = self.pub(FULL)
            self.run_page(aid, f"{start}; await api.sleep(200); await api.type({json.dumps(text)}); await api.sleep(300); await api.top('port.onmessage = null; location.reload()'); await api.sleep(1200); return 1")
            if not kept(self.sheets.load(aid)["sheets"][0]):
                lost.append(what)
        self.assertEqual(lost, [])

    def test_a_value_being_typed_in_a_dialog_changes_nothing_until_it_is_left(self):
        for what in ("new view", "table name", "a dropdown's option", "a name's range", "font size", "a rule's colour"):
            with self.subTest(what=what):
                aid = self.pub(FULL)
                start, text, _ = IN_DIALOGS[what]
                field = "document.activeElement.value + '|' + document.querySelectorAll('.sh-pop, .sh-card').length + '|' + (document.querySelector('.sh-viewname') || {}).textContent"
                o = self.run_page(aid, f"{start}; await api.sleep(200); const open = await api.frame({json.dumps(field)}), rev = (await read('')).rev; await api.type({json.dumps(text)}); await api.sleep(900); return [open, await api.frame({json.dumps(field)}), (await read('')).rev - rev]")
                self.assertEqual(o[1].split("|"), [text] + o[0].split("|")[1:])
                self.assertEqual(o[2], 0)

    def test_a_dialog_given_up_is_not_kept_by_the_host(self):
        aid = self.pub(FULL)
        self.run_page(aid, f"{TYPED['chart title'][0]}; await api.sleep(200); await api.type('Late title'); await api.sleep(500); await api.key('Escape', 'Escape', 27); await api.sleep(500); await api.top('port.onmessage = null; location.reload()'); await api.sleep(1200); return 1")
        self.assertEqual(self.sheets.load(aid)["sheets"][0]["charts"][0]["title"], "Doors")

    def test_looking_for_what_is_typed_costs_little(self):
        big = {"name": "Big", "rows": [["Door", "Qty"]] + [[f"D{n}", n] for n in range(4000)]}
        o = self.run_page(self.pub(big), """
          await at('A2:A3000'); await btn(/^Font size/); await item(/^Type a size/); await api.sleep(200)
          return await api.frame(`(async () => { const field = document.activeElement, took = []; let longest = 0
            new PerformanceObserver(l => l.getEntries().forEach(e => { longest = Math.max(longest, e.duration) })).observe({ entryTypes: ["longtask"] })
            for (let i = 0; i < 40; i++) { const t = performance.now(); field.value = String(10 + i); field.dispatchEvent(new Event("input", { bubbles: true })); took.push(performance.now() - t); await new Promise(r => setTimeout(r, 30)) }
            await new Promise(r => setTimeout(r, 600)); return [Math.max(...took), longest] })()`)""")
        self.assertLess(max(o), 50)

    def test_what_is_typed_stays_in_a_window_made_narrow(self):
        aid = self.pub({**DOORS, "rows": [[*DOORS["rows"][0], None, PIVOT], *DOORS["rows"][1:]], "charts": [{"type": "bar", "range": "A1:B4", "title": "Doors", "at": "H2"}]})
        steps = "".join(f"await api.size(1500, 800); await api.frame('document.getElementById(\"sh-grid\").scrollLeft = 0'); await api.sleep(400); {start}; await api.sleep(200); await api.type({json.dumps(text)}); await api.size(420, 700); await api.sleep(500); "
                        f"out[{json.dumps(what)}] = await api.frame({json.dumps(f'document.querySelector({json.dumps(field)}).value')}); await api.press('Enter', 'Enter', 13, '\\r'); await settle();\n"
                        for what, (start, text, field, _) in TYPED.items())
        o = self.run_page(aid, "const out = {}\n" + steps + "return out")
        self.assertEqual(o, {what: x[1] for what, x in TYPED.items()})

    def test_leaving_is_never_held_up(self):
        o = self.run_page(self.pub(DOORS), f"{TYPED['cell'][0]}; await api.type('Late'); return await api.frame('dispatchEvent(new Event(\"beforeunload\", {{ cancelable: true }}))')")
        self.assertTrue(o)

    def test_a_click_outside_keeps_a_chart_title_and_esc_and_cancel_drop_it(self):
        ways = {"outside": ("await api.mouse(300, 500)", "Late title"), "esc": ("await api.key('Escape', 'Escape', 27)", "Doors"), "cancel": ("await hit('.sh-dlg button', /Cancel/, 'button')", "Doors")}
        for way, (leave, title) in ways.items():
            with self.subTest(way=way):
                aid = self.pub({**DOORS, "charts": [{"type": "bar", "range": "A1:B4", "title": "Doors", "at": "H2"}]})
                o = self.run_page(aid, f"{TYPED['chart title'][0]}; await api.sleep(200); await api.type('Late title'); {leave}; await settle(); return [(await read('Doors')).charts[0].title, await api.frame('!document.querySelector(\".sh-dlg\")')]")
                self.assertEqual(o, [title, True])

    def test_a_click_on_another_cell_puts_a_dropdowns_options_where_they_were_meant(self):
        aid = self.pub(DOORS)
        o = self.run_page(aid, "await at('A2'); await menuAt(80, 115); await item(/Cell type/); await item(/[Dd]ropdown/); await api.sleep(200); await api.type('Oak'); await api.mouse(300, 500); await settle(); return Object.keys((await read('Doors')).fmt)")
        self.assertEqual(o, ["A2"])

    def test_words_for_hermes_are_never_sent_by_themselves_and_an_unchanged_title_is_no_edit(self):
        aid = self.pub({**DOORS, "charts": [{"type": "bar", "range": "A1:B4", "title": "Doors", "at": "H2"}]})
        self.run_page(aid, f"{TYPED['chart title'][0]}; await api.top('window.__post(\"finish\")'); await settle(); return 1")
        self.assertEqual(self.sheets.load(aid)["edits"], 0)

    def test_a_chart_of_words_says_what_it_needs(self):
        aid = self.pub({**DOORS, "charts": [{"type": kind, "range": "A2:A4", "at": at} for kind, at in (("pie", "D2"), ("bar", "D16"))]})
        o = self.run_page(aid, """return await api.frame('[...document.querySelectorAll(".sh-chart")].map(c => [c.querySelector(".sh-chart-no")?.textContent, !!c.querySelector(".sh-legend"), !!c.querySelector("svg.sh-plot")])')""")
        self.assertEqual(o, [["This kind needs a column of numbers beside the names.", False, False]] * 2)


if __name__ == "__main__":
    unittest.main()
