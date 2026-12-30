"""A dashboard as its reader uses it: numbers that stay through a failed refresh, filters (the mouse on a chart, a date
range), the keyboard, finding words and the exports. Real presses and keys in headless Chrome; live queries answered here."""

import base64
import io
import json
import os
import re
import sys
import tempfile
import time
import time
import _tmp  # noqa: F401  (this run's temporary files go in one folder, removed at exit)
import unittest
import zipfile
import zlib
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "plugin"))
sys.path.insert(0, str(ROOT / "tests"))
os.environ.setdefault("HERMES_ARTIFACTS_DIR", tempfile.mkdtemp(prefix="hermes-artifacts-test-"))

from hermes_artifacts import api, history, live, store  # noqa: E402
from test_dash_edit import STEPS  # noqa: E402

DAYS = [{"day": f"2026-01-{d:02d}", "region": r, "orders": n, "returns": back}
        for d, r, n, back in ((5, "North", 10, 1), (12, "South", 30, 2), (19, "North", None, 3), (26, "West", 5, 4))]


def rows(title, data):
    return {"title": title, "source": {"kind": "rows", "rows": data}}


def call(title, **args):
    return {"title": title, "source": {"kind": "call", "tool": "mcp_x_run", "args": args or {"q": "a"}}}


def dashboard(layout, datasets=None, **more):
    return {"dashboard.json": {"title": "Orders", "datasets": datasets or {"days": rows("Days", DAYS)}, "layout": layout, **more}}


class DashboardInUse(unittest.TestCase):
    def answers(self, answer):
        """Live queries answered by answer(id, params); the ids asked for, in order, in self.asked."""
        self.asked = []
        real = live.run_dataset

        def run(aid, dsid, params, *, version=None, mode="live"):
            self.asked.append(dsid)
            return answer(dsid, params)
        live.run_dataset = run
        self.addCleanup(setattr, live, "run_dataset", real)

    def drive(self, script, files, size=(1200, 900), hooks=None, **query):
        import _browser as B
        if not B.AVAILABLE:
            self.skipTest("Chrome or node is not installed")
        host = B.Host()
        host.hooks.update(hooks or {})
        try:
            self.aid = store.publish(title="Orders", type="dashboard", files=files)["id"]
            helpers = STEPS + r"""
              const all = s => api.frame('[...document.querySelectorAll(' + JSON.stringify(s) + ')].map(e => e.textContent)');
              const downloads = () => api.top('window.__ops.filter(o => o.op === "download").map(o => ({ name: o.args.name, text: typeof o.args.content === "string" ? o.args.content : null }))');
              const downloaded = async n => { for (let i = 0; i < 150 && (await downloads()).length < n; i++) await api.sleep(100); return downloads() };
              const exportAs = id => api.top('window.__post("export", { id: ' + JSON.stringify(id) + ' })');
              const offered = () => api.top('window.__ops.filter(o => o.op === "chrome" && o.args.exports).pop().args.exports');
              const bytes = i => api.top('(async () => { const b = new Uint8Array(await new Blob([window.__ops.filter(o => o.op === "download")[' + i + '].args.content]).arrayBuffer()); let s = ""; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s) })()');
              const hover = async (el, dx) => { const b = await box(el); await api.pointer('mouseMoved', b[0] + (dx || b[2] / 2), b[1] + b[3] / 2); await api.sleep(80) };
              const esc = () => api.key('Escape', 'Escape', 27).then(() => api.sleep(150)), tab = back => api.press('Tab', 'Tab', 9).then(() => api.sleep(80));
            """
            url = json.dumps(host.url(self.aid, **{"lang": "en", **query}))
            out = B.drive(f"await api.size({size[0]}, {size[1]}); await api.go({url}, 800); await api.sleep(1500)\n" + helpers + script)
        finally:
            host.close()
        self.assertIsNone(out.get("err"), out)
        self.assertEqual(out["logs"], [])
        return out.get("out")

    # ------------------------------------------------------------------ the opening
    def test_the_page_is_drawn_once_as_it_opens(self):
        """Every drawing of the chart puts a new svg in; what changes the picture later still draws it again."""
        from hermes_artifacts import api
        counting = """<script>window.__drawings = 0; new MutationObserver(function (changes) { changes.forEach(function (change) {
          change.addedNodes.forEach(function (node) { if (node.nodeName === "svg" && node.closest(".c-block") && !node.closest("button")) window.__drawings++; }); });
        }).observe(document, { childList: true, subtree: true });</script>"""
        real = api.handle

        def handle(method, path, query, body):
            answer = real(method, path, query, body)
            return {**answer, "html": answer["html"].replace("<head>", "<head>" + counting, 1)} if path.endswith("/html") else answer
        api.handle = handle
        self.addCleanup(setattr, api, "handle", real)
        chart = {"type": "chart", "kind": "bar", "title": "Per day", "source": "days", "x": "day", "y": "orders"}
        steps = """
          const drawn = async () => { await api.sleep(600); return api.frame('(n => { window.__drawings = 0; return n })(window.__drawings)') }, out = { opening: await drawn() };
          await api.size(900, 900); out.resize = await drawn();
          await api.top('window.__post("theme", { mode: "dark", vars: { font: "Courier New" } })'); out.font = await drawn();
          return out;
        """
        out = self.drive(steps, dashboard([chart]))
        self.assertEqual(out["opening"], 1)
        self.assertGreaterEqual(out["resize"], 1)
        self.assertGreaterEqual(out["font"], 1)

        def late(dsid, params):
            time.sleep(1)
            return {"status": "ok", "rows": [{"day": "a", "orders": 7}], "columns": ["day", "orders"]}
        self.answers(late)
        out = self.drive("await api.sleep(1500); return api.frame('document.querySelectorAll(\".c-block svg [class*=bar], .c-block svg rect\").length');",
                         dashboard([{**chart, "source": "live"}], {"live": call("Live")}))
        self.assertGreaterEqual(out, 1)

    # ------------------------------------------------------------------ live numbers
    def test_the_last_numbers_stay_through_every_failed_refresh(self):
        state = {"ok": True}

        def answer(dsid, params):
            if state["ok"]:
                return {"status": "ok", "rows": [{"n": 40}], "columns": ["n"], "at": 1767000000}
            return {"status": "reauth", "server": "db", "message": "Sign in again"}
        self.answers(answer)
        out = self.drive(r"""
          const seen = [await text('.c-kpi-value')], again = async () => { await api.frame('dash.refresh("n")'); await api.sleep(500); seen.push(await text('.c-kpi-value')) };
          await fetch(HOOK + 'down'); await again(); await again();
          return { seen, state: await api.frame('document.querySelector(".c-kpi-value").getAttribute("data-dash-source-state")'), why: await api.frame('!!document.querySelector(".dash-conn")') }
        """.replace("HOOK", "new URL('/hook/', await api.top('location.href')).href"),
                         dashboard([{"type": "kpis", "items": [{"label": "N", "source": "n", "field": "n"}]}], {"n": call("N")}),
                         hooks={"down": lambda: state.update(ok=False)})
        self.assertEqual(out["seen"], ["40", "40", "40"])
        self.assertEqual((out["state"], out["why"]), ("stale", True))

    def test_the_numbers_of_another_filter_never_stand_in(self):
        self.answers(lambda dsid, p: {"status": "ok", "rows": [{"n": 40}], "columns": ["n"]} if p.get("year") == "2026" else {"status": "failed", "message": "no such year"})
        out = self.drive(r"""
          const first = await text('.c-kpi-value'); await api.frame('dash.setParams({ year: "1999" })'); await api.sleep(500);
          return [first, await text('.c-kpi-value')]
        """, dashboard([{"type": "kpis", "items": [{"label": "N", "source": "n", "field": "n"}]}], {"n": call("N", year="{{year}}")}, params={"year": "2026"}))
        self.assertEqual(out, ["40", "—"])

    def test_a_filter_left_as_it_was_runs_nothing(self):
        self.answers(lambda dsid, p: {"status": "ok", "rows": [{"n": 1}], "columns": ["n"]})
        layout = [{"type": "filters", "items": [{"param": "year", "label": "Year", "input": "text"}]}, {"type": "kpis", "items": [{"label": "N", "source": "n", "field": "n"}]}]
        self.drive(r"""
          await fetch(HOOK + 'mark'); await click(q('.c-filter input')); await click(q('.c-kpi-value')); await click(q('.c-btn')); await api.sleep(300);
          await fetch(HOOK + 'still'); await click(q('.c-filter input')); await ctrl('a', 65); await api.type('2025'); await api.press('Enter', 'Enter', 13, '\r'); await click(q('.c-kpi-value')); await api.sleep(300);
        """.replace("HOOK", "new URL('/hook/', await api.top('location.href')).href"),
                   dashboard(layout, {"n": call("N", year="{{year}}"), "other": call("Other")}, params={"year": 2026}),
                   hooks={"mark": lambda: self.asked.clear(), "still": lambda: self.asked.append("still")})
        self.assertEqual(self.asked, ["still", "n"])

    # ------------------------------------------------------------------ charts
    def test_a_missing_value_is_no_zero_and_a_series_has_its_label(self):
        chart = {"type": "chart", "source": "days", "x": "day", "y": ["orders", "returns"], "labels": {"orders": "Signed orders"}}
        out = self.drive(r"""
          await hover('document.querySelectorAll(".c-chart")[1].querySelectorAll("rect[fill=transparent]")[0]');
          return { bars: await api.frame('document.querySelectorAll(".c-chart")[0].querySelectorAll("rect.c-mark").length'), dots: await api.frame('document.querySelectorAll(".c-chart")[1].querySelectorAll("circle").length'), tip: await text('.c-tip') }
        """, dashboard([dict(chart, kind="bar"), dict(chart, kind="line")]))
        self.assertEqual((out["bars"], out["dots"]), (7, 7))  # four days of two series, one without orders
        self.assertEqual(out["tip"], "2026-01-05Signed orders: 10returns: 1")

    # ------------------------------------------------------------------ keyboard, dialogs
    def test_a_table_sorts_and_a_chart_reads_by_the_keyboard(self):
        out = self.drive(r"""
          await api.frame('document.querySelector(".c-table th:nth-child(2)").focus()'); await api.press('Enter', 'Enter', 13, '\r'); await api.press('Enter', 'Enter', 13, '\r'); await api.sleep(100);
          const sorted = [await api.frame('document.activeElement.textContent'), await api.frame('document.activeElement.getAttribute("aria-sort")'), await text('.c-table td')];
          await api.frame('document.querySelector(".c-chart svg").focus()'); await api.key('ArrowRight', 'ArrowRight', 39); await api.key('ArrowRight', 'ArrowRight', 39); await api.sleep(80);
          return { sorted, tip: await text('.c-tip'), said: await text('.c-chart [aria-live]') }
        """, dashboard([{"type": "chart", "kind": "bar", "title": "Per day", "source": "days", "x": "day", "y": "orders"},
                        {"type": "table", "source": "days", "columns": [{"field": "day"}, {"field": "orders", "format": "int"}]}]))
        self.assertEqual(out["sorted"], ["orders ↓", "descending", "2026-01-12"])
        self.assertEqual((out["tip"], out["said"]), ("2026-01-1230", "2026-01-12, 30"))

    def test_sources_open_by_the_keyboard_and_escape_goes_one_level_out(self):
        out = self.drive(r"""
          await api.frame(named('#dash-bar button', 'Sources') + '.focus()'); await api.press('Enter', 'Enter', 13, '\r'); await api.sleep(200);
          const inside = await api.frame('!!document.activeElement.closest(".dash-drawer")');
          await api.frame('document.querySelector(".c-kpi-value").focus()'); await api.press('Enter', 'Enter', 13, '\r'); await api.sleep(200);
          const open = await text('.src-title'); await api.frame('document.querySelector(".src-ib[aria-label=Expand]").focus()'); await api.press('Enter', 'Enter', 13, '\r'); await api.sleep(200);
          const modal = await api.frame('(() => { const m = document.querySelector("[role=dialog]"); return !!m && m.contains(document.activeElement) && m.getAttribute("aria-label") })()');
          for (let i = 0; i < 8; i++) await tab(); const kept = await api.frame('!!document.activeElement.closest("[role=dialog]")');
          const left = []; for (let i = 0; i < 3; i++) { await esc(); left.push(await api.frame('[!!document.querySelector("[role=dialog]"), !!document.querySelector(".src-title"), !!document.querySelector(".dash-drawer")]')) }
          return { inside, open, modal, kept, left, back: await api.frame('document.activeElement.getAttribute("aria-label")') }
        """, dashboard([{"type": "kpis", "items": [{"label": "N", "source": "days", "field": "orders", "agg": "sum"}]}]))
        self.assertEqual((out["inside"], out["open"], out["modal"], out["kept"]), (True, "Days", "Days", True))
        self.assertEqual(out["left"], [[False, True, True], [False, False, True], [False, False, False]])
        self.assertEqual(out["back"], "Sources")

    # ------------------------------------------------------------------ exports
    def test_what_the_page_never_read_is_exported_too(self):
        self.answers(lambda dsid, p: {"status": "failed", "message": "table is gone"} if dsid == "gone" else {"status": "ok", "rows": [{"a": "=1+1", "b": -5}], "columns": ["a", "b"]})
        files = dashboard([{"type": "text", "text": "Hello"}], {"unread": call("Unread"), "gone": call("Gone")})
        files["index.html"] = '<p>x</p><script>dash.calc("twice", { inputs: ["unread"], title: "Twice", fn: r => r.map(x => ({ b: x.b * 2 })) })</script>'
        out = self.drive(r"""
          const list = await offered(); await exportAs('csv:unread'); await downloaded(1); await exportAs('csv:twice'); let got = await downloaded(2);
          await exportAs('csv:gone'); await api.sleep(800); const why = (await api.top('window.__ops.filter(o => o.op === "notify").map(o => JSON.stringify(o.args))')).join();
          await exportAs('json'); got = await downloaded(3);
          return { ids: list.map(x => x.id), got, why }
        """, files)
        self.assertTrue({"csv:unread", "csv:gone", "csv:twice"} <= set(out["ids"]), out["ids"])
        self.assertEqual([f["text"] for f in out["got"][:2]], ["\ufeffa,b\r\n'=1+1,-5", "\ufeffb\r\n-10"])
        self.assertIn("table is gone", out["why"])
        whole = json.loads(out["got"][2]["text"])
        self.assertEqual([(s["id"], s["status"], s["rows"]) for s in whole["sources"]], [("unread", "ok", [{"a": "=1+1", "b": -5}]), ("gone", "error", []), ("twice", "ok", [{"b": -10}])])

    def test_the_json_export_carries_the_tiles_or_the_own_page(self):
        layout = [{"type": "text", "text": "Hello"}, {"type": "chart", "kind": "bar", "title": "Per day", "note": "Whole orders", "source": "days", "x": "day", "y": "orders"}]
        exported = "await exportAs('json'); return JSON.parse((await downloaded(1))[0].text);"
        out = self.drive("await edit(); await click(q('.c-text p')); await api.key('End', 'End', 35); await api.type(' again'); " + exported, dashboard(layout))
        self.assertEqual(out.get("layout"), [{**layout[0], "text": "Hello again"}, layout[1]])  # words still being typed too
        self.assertIsNone(out["html"])

        files = {"dashboard.json": {"title": "Orders", "datasets": {"days": rows("Days", DAYS)}}, "index.html": "<p>Own page</p>"}
        out = self.drive(exported, files)
        self.assertEqual(out["html"], "<p>Own page</p>")
        self.assertEqual(set(out), {"version", "title", "exported_at", "inputs", "sources", "html"})

    def test_formulas_that_read_each_other_do_not_hang_an_export(self):
        files = dashboard([{"type": "text", "text": "Hello"}])
        files["index.html"] = """<p>x</p><script>
          dash.calc("a", { inputs: ["b"], fn: r => r }); dash.calc("b", { inputs: ["a"], fn: r => r });
          for (let i = 39; i; i--) dash.calc("f" + i, { inputs: ["f" + (i - 1), "f" + (i - 1)], fn: r => [{ n: r[0].n + 1 }] });
          dash.calc("f0", { inputs: ["days"], fn: r => [{ n: 1 }] });
        </script>"""
        out = self.drive(self.TOLD + r"""
          await exportAs('csv:f39'); const [last] = await downloaded(1); await exportAs('csv:a'); await api.sleep(800);
          return { last: last.text, why: await api.top('window.__ops.filter(o => o.op === "notify").map(o => o.args.message || JSON.stringify(o.args)).join()'), told: !!(await told()) }
        """, files)
        self.assertEqual(out["last"], "\ufeffn\r\n40")
        self.assertIn("read each other", out["why"])
        self.assertTrue(out["told"])

    def test_an_export_gives_up_on_a_source_that_never_answers(self):
        files = dashboard([{"type": "text", "text": "Hello"}])
        files["index.html"] = '<p>x</p><script>dash.loader("days", { fn: () => new Promise(() => {}) })</script>'
        out = self.drive(r"""
          await exportAs('json'); await api.sleep(500); const early = (await downloads()).length;
          await api.frame('(() => { const now = Date.now; Date.now = () => now() + 180000; })()');
          const [made] = await downloaded(1); await api.sleep(300);
          return { early, sources: JSON.parse(made.text).sources, why: await api.top('window.__ops.filter(o => o.op === "notify").map(o => JSON.stringify(o.args)).join()') }
        """, files)
        self.assertEqual((out["early"], out["sources"][0]["status"]), (0, "error"))
        self.assertIn("Days", out["why"])

    def test_words_typed_on_while_a_query_saves_stay_a_draft(self):
        self.answers(lambda dsid, p: {"status": "ok", "rows": [{"a": 1}], "columns": ["a"]})
        files = dashboard([{"type": "table", "source": "live", "columns": [{"field": "a"}]}], {"live": call("Live")})
        real = api.handle

        def slow(method, path, query, body):
            answer = real(method, path, query, body)
            if (body or {}).get("op") == "dataset.edit":
                time.sleep(1.5)
            return answer
        api.handle = slow
        self.addCleanup(setattr, api, "handle", real)
        for field, first, more, sent, left in ((".src-arg", "new", " and more", "new", "new and more"), (".src-edit", '{"q": "new"}', " ", "new", '{"q": "new"} ')):
            with self.subTest(field):
                out = self.drive(r"""
                  await click(named('#dash-bar button', 'Sources'), 300); await click(named('.src-li', 'Live'), 300);
                  if (FIELD === '.src-edit') await click(named('.src-detail button', 'Edit query'), 300);
                  await click(q(FIELD)); await ctrl('a', 65); await api.type(FIRST); await tab(); await click(named('.src-detail button', 'Save'), 100);
                  await click(q(FIELD)); await ctrl('a', 65); await api.key('End', 'End', 35); await api.type(MORE); await api.sleep(2200);
                  const typing = await api.frame('document.activeElement.className'); await tab(); await api.sleep(300);
                  return { typing, value: await api.frame(q(FIELD) + '.value'), asks: await api.frame('!!document.querySelector(".src-newer")'), buttons: await all('.src-detail .kit-btn') }
                """.replace("FIELD", json.dumps(field)).replace("FIRST", json.dumps(first)).replace("MORE", json.dumps(more)), files)
                stored = json.loads((store.version_dir(self.aid) / "dashboard.json").read_text(encoding="utf-8"))
                self.assertEqual(stored["datasets"]["live"]["source"]["args"], {"q": sent})
                self.assertEqual((out["value"], out["asks"], out["typing"]), (left, False, field[1:]))
                self.assertIn("Save", out["buttons"])

    def test_a_file_from_a_hungarian_excel_keeps_its_letters(self):
        files = dashboard([{"type": "table", "source": "costs", "columns": [{"field": "név"}]}], {"costs": {"title": "Costs", "source": {"kind": "file", "path": "data/costs.csv"}}})
        files["data/costs.csv"] = "név\nrégi\n"
        for encoding in ("cp1250", "utf-8-sig"):
            with self.subTest(encoding):
                given = list("név,fűtés\r\nKő,3\r\n".encode(encoding))
                self.drive(r"""
                  await click(named('#dash-bar button', 'Sources'), 300); await click(named('.src-li', 'Costs'), 300); await click(named('.src-detail button', 'File'), 300);
                  await api.frame('(() => { const field = document.querySelector(".src-detail input[type=file]"), d = new DataTransfer(); d.items.add(new File([new Uint8Array(GIVEN)], "costs.csv")); field.files = d.files; field.dispatchEvent(new Event("change")) })()');
                  await api.sleep(400); await click(named('.src-detail button', 'Save'), 300); await saved(1); await api.sleep(500)
                """.replace("GIVEN", json.dumps(given)), files)
                self.assertEqual((store.version_dir(self.aid) / "data/costs.csv").read_text(encoding="utf-8").splitlines(), ["név,fűtés", "Kő,3"])

    def test_a_hungarian_export_replaces_a_file_with_its_numbers(self):
        layout = [{"type": "kpis", "items": [{"label": "Sum", "source": "costs", "field": "Összeg", "agg": "sum", "format": "number:2"}]}]
        files = dashboard(layout, {"costs": {"title": "Costs", "source": {"kind": "file", "path": "data/costs.csv"}}})
        files["data/costs.csv"] = "Név,Összeg\nrégi,1\n"
        export = "Név;Összeg\r\nKő, Űr;1 234,5\r\nFő;0,125\r\n"
        for encoding in ("cp1250", "utf-8-sig"):
            with self.subTest(encoding):
                out = self.drive(r"""
                  await click(named('#dash-bar button', 'Sources'), 300); await click(named('.src-li', 'Costs'), 300); await click(named('.src-detail button', 'File'), 300);
                  await api.frame('(() => { const field = document.querySelector(".src-detail input[type=file]"), d = new DataTransfer(); d.items.add(new File([new Uint8Array(GIVEN)], "export.csv")); field.files = d.files; field.dispatchEvent(new Event("change")) })()');
                  await api.sleep(400); await click(named('.src-detail button', 'Save'), 300); await saved(1); await api.sleep(500); return await text('.c-kpi-value')
                """.replace("GIVEN", json.dumps(list(export.encode(encoding)))), files)
                self.assertEqual(out, "1,234.63")
                self.assertEqual((store.version_dir(self.aid) / "data/costs.csv").read_text(encoding="utf-8").splitlines(), ["Név,Összeg", '"Kő, Űr",1234.5', "Fő,0.125"])

    def test_a_replaced_file_stays_while_another_source_reads_it(self):
        """costs and plan read one file: costs gets a .tsv (beside another source's own .tsv), then plan too."""
        def source(title, path):
            return {"title": title, "source": {"kind": "file", "path": path}}

        def kpi(name):
            return {"label": name, "source": name, "field": "n", "agg": "sum"}
        files = dashboard([{"type": "kpis", "items": [kpi("costs"), kpi("plan"), kpi("other")]}],
                          {"costs": source("Costs", "data/both.csv"), "plan": source("Plan", "data/both.csv"), "other": source("Other", "data/both.tsv")})
        files.update({"data/both.csv": "n\n1\n", "data/both.tsv": "n\n5\n"})
        out = self.drive(r"""
          const sums = () => all('.c-kpi-value'), seen = [];
          const replace = async (title, n, count) => {
            await click(named('.src-li', title), 300); await click(named('.src-detail button', 'File'), 300);
            await api.frame('(() => { const field = document.querySelector(".src-detail input[type=file]"), d = new DataTransfer(); d.items.add(new File(["n\\n' + n + '\\n"], "new.tsv")); field.files = d.files; field.dispatchEvent(new Event("change")) })()');
            await api.sleep(400); await click(named('.src-detail button', 'Save'), 300); await saved(count); await click(q('.src-head button[aria-label^="Back"]'), 200); seen.push(await sums());
          };
          await click(named('#dash-bar button', 'Sources'), 300);
          await replace('Costs', 2, 1); await replace('Plan', 3, 2);
          await ctrl('z', 90); await saved(3); seen.push(await sums());
          await ctrl('z', 90); await saved(4); seen.push(await sums());
          await ctrl('z', 90, true); await saved(5); await ctrl('z', 90, true); await saved(6); seen.push(await sums());
          return { seen, sent: await api.top('window.__ops.filter(o => o.op === "save").map(o => Object.keys(o.args.files).filter(p => o.args.files[p] === null))') };
        """, files)
        self.assertEqual(out["seen"], [["2", "1", "5"], ["2", "3", "5"], ["2", "1", "5"], ["1", "1", "5"], ["2", "3", "5"]])
        self.assertEqual(out["sent"][:2], [[], ["data/both.csv"]])  # gone with its last reader
        data = store.version_dir(self.aid) / "data"
        self.assertEqual(sorted(p.name for p in data.iterdir()), ["both-2.tsv", "both-3.tsv", "both.tsv"])
        history.restore(self.aid, 1)
        data = store.version_dir(self.aid) / "data"
        self.assertEqual({p.name: p.read_text(encoding="utf-8") for p in data.iterdir()}, {"both.csv": "n\n1\n", "both.tsv": "n\n5\n"})

    def test_a_file_the_page_cannot_save_has_no_replace_button(self):
        files = dashboard([{"type": "table", "source": "costs", "columns": [{"field": "n"}]}], {"costs": {"title": "Costs", "source": {"kind": "file", "path": "costs.csv"}}})
        files["costs.csv"] = "n\n1\n"
        out = self.drive(r"""
          await click(named('#dash-bar button', 'Sources'), 300); await click(named('.src-li', 'Costs'), 300); await click(named('.src-detail button', 'File'), 300);
          return await api.frame('({ field: !!document.querySelector(".src-detail input[type=file]"), text: document.querySelector(".src-detail").innerText })')
        """, files)
        self.assertFalse(out["field"])
        self.assertNotIn("Replace with a file", out["text"])
        self.assertIn("can't be replaced here", out["text"])

    def test_a_dashboard_with_many_sources_goes_into_one_zip(self):
        datasets = {f"s{i}": rows(f"Source {i}", [{"n": i}]) for i in range(12)}
        out = self.drive(r"""const list = await offered(); await exportAs('zip'); await downloaded(1); return { ids: list.map(x => x.id), zip: await bytes(0) }""",
                         dashboard([{"type": "text", "text": "Hello"}], datasets))
        self.assertEqual(out["ids"], ["pdf", "png", "snapshot", "json", "zip"] + [f"csv:s{i}" for i in range(7)])
        with zipfile.ZipFile(io.BytesIO(base64.b64decode(out["zip"]))) as made:
            self.assertEqual(sorted(made.namelist()), sorted(f"s{i}.csv" for i in range(12)))
            self.assertEqual(made.read("s11.csv").decode("utf-8"), "\ufeffn\r\n11")

    def test_the_whole_page_goes_into_a_picture_and_a_pdf(self):
        many = [{"day": f"row {i}", "n": i} for i in range(60)]
        layout = [{"type": "header", "title": "Orders"}, {"type": "filters", "items": [{"param": "day", "label": "Day", "options": {"source": "many", "field": "day"}}]},
                  {"type": "chart", "kind": "bar", "source": "days", "x": "day", "y": "returns"}, {"type": "table", "source": "many", "width": "full", "columns": [{"field": "day"}, {"field": "n"}]}]
        out = self.drive(r"""
          await click(named('#dash-bar button', 'Sources'), 300); const before = await box(q('.c-table-wrap'));
          await api.frame('dash.setParams({ day: "row 7" })'); await api.sleep(200);
          await exportAs('png'); await downloaded(1); await exportAs('pdf'); await downloaded(2); await exportAs('snapshot'); const files = await downloaded(3);
          return { files: files.map(f => f.name), png: await bytes(0), pdf: await bytes(1), html: files[2].text, same: JSON.stringify(before) === JSON.stringify(await box(q('.c-table-wrap'))), exporting: await api.frame('document.documentElement.hasAttribute("data-dash-export")') }
        """, dashboard(layout, {"days": rows("Days", DAYS), "many": rows("Many", many)}))
        if os.environ.get("HA_SHOTS"):
            for name in ("png", "pdf"):
                (Path(os.environ["HA_SHOTS"]) / ("export." + name)).write_bytes(base64.b64decode(out[name]))
        self.assertEqual(out["files"], ["Orders.png", "Orders.pdf", "Orders.html"])
        self.assertEqual((out["same"], out["exporting"]), (True, False))
        png = base64.b64decode(out["png"])
        width, height = (int.from_bytes(png[at:at + 4], "big") for at in (16, 20))
        self.assertGreater(width, 2 * 1150)   # the page's full width, not what the panel left of it
        self.assertGreater(height, 2 * 60 * 30)  # every row, not the table's scroll box
        pdf = base64.b64decode(out["pdf"])
        inside = pdf + b"".join(self.inflated(part) for part in re.findall(rb"stream\r?\n(.*?)\r?\nendstream", pdf, re.S))
        boxes = re.findall(rb"/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)", inside)
        self.assertEqual(len(boxes), 1)  # one long page
        self.assertAlmostEqual(float(boxes[0][1]) / float(boxes[0][0]), height / width, places=2)
        self.assertIn('<option value="row 7" selected="">', out["html"])
        self.assertNotIn("kit-drawer", re.sub(r"<style.*?</style>", "", out["html"], flags=re.S))

    def test_the_picture_has_the_styles_of_the_page(self):
        """Every element of the picture (the SVG it is drawn from) looks as on the page, a page's own CSS too."""
        layout = [{"type": "header", "title": "Orders", "subtitle": "Per *day*"}, {"type": "filters", "items": [{"param": "region", "label": "Region", "options": {"source": "days", "field": "region"}}]},
                  {"type": "kpis", "items": [{"label": "Orders", "source": "days", "field": "orders", "agg": "sum", "unit": "M USD", "note": "All", "delta": {"value": 0.1}}, {"label": "Gone", "source": "gone", "field": "n"}]},
                  {"type": "text", "text": "**Bold** and [a link](https://example.com)"}, {"type": "chart", "kind": "bar", "title": "Per day", "note": "A note", "source": "days", "x": "day", "y": "orders"},
                  {"type": "chart", "kind": "line", "source": "days", "x": "day", "y": ["orders", "returns"]}, {"type": "chart", "kind": "donut", "source": "days", "x": "region", "y": "orders"},
                  {"type": "table", "title": "All", "source": "days", "search": True, "columns": [{"field": "day"}, {"field": "orders", "format": "int", "bar": True}]}]
        page = """<style>:root { --own: #345; } .own { background: var(--own); background-size: 9px 9px; font: 700 20px/1.2 var(--font-display); font-variant-numeric: tabular-nums; padding: var(--pad-md); padding-left: 3px; }</style>
          <p class="own">Own words</p><p class="big" data-source="days">12</p>"""
        compare = r"""
          await api.frame(`(() => { const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src");
            Object.defineProperty(HTMLImageElement.prototype, "src", { ...src, set(v) { if (v.startsWith("data:image/svg+xml;charset=utf-8,")) window.__svg = decodeURIComponent(v.slice(33)); src.set.call(this, v); } }); })()`);
          await click(named('#dash-bar button', 'Sources'), 300); await click(named('.src-li', 'Days'), 300);
          await exportAs('png'); await downloaded(1); await click(named('#dash-bar button', 'Sources'), 300);
          const looks = `(doc => [...doc.querySelectorAll("#dash-main *")].filter(e => !e.matches("script, style, option, .dash-grip")).map(e => { const s = doc.defaultView.getComputedStyle(e), look = {};
            for (const p of PROPS) look[p] = s.getPropertyValue(p); return [e.localName + "." + (e.getAttribute("class") || ""), look]; }))`
            .replace('PROPS', JSON.stringify(["display", "font-family", "font-size", "font-weight", "font-style", "line-height", "letter-spacing", "font-variant-numeric", "text-transform", "text-align", "text-decoration-line", "white-space", "color", "fill", "stroke", "stroke-width",
              "opacity", "background-color", "background-image", "background-size", "padding", "margin", "gap", "border-width", "border-style", "border-color", "border-radius", "box-shadow", "outline-style", "position"]));
          const exporting = on => api.frame('document.documentElement.toggleAttribute("data-dash-export", ' + on + ')');
          await exporting(true); const page = await api.frame(looks + '(document)'); await exporting(false); const svg = await api.frame('window.__svg');
          await api.top(`new Promise(done => { const f = document.createElement("iframe"); f.id = "picture"; f.style.cssText = "position:fixed;left:0;top:0;width:1200px;height:900px"; f.onload = done; f.src = URL.createObjectURL(new Blob([SVG], { type: "image/svg+xml" })); document.body.append(f); }).then(() => 1)`.replace("SVG", () => JSON.stringify(svg)));
          const picture = await api.top(looks + '(document.getElementById("picture").contentDocument)'), lost = [];
          page.forEach(([name, look], i) => { const [twin, other] = picture[i] || ["none", {}]; if (twin !== name) lost.push([i, name, twin]); else for (const p in look) if (look[p] !== other[p]) lost.push([name, p, look[p], other[p]]); });
          return { count: [page.length, picture.length], lost };
        """
        self.answers(lambda dsid, p: {"status": "failed", "message": "table is gone"})
        sets = {"days": rows("Days", DAYS), "gone": call("Gone")}
        for files in (dashboard(layout, sets), {**dashboard([], sets), "index.html": page}):
            with self.subTest("index.html" in files):
                out = self.drive(compare, files)
                self.assertGreater(out["count"][0], 1)
                self.assertEqual(out["lost"], [], json.dumps(out["lost"]))
                self.assertEqual(*out["count"])

    @staticmethod
    def inflated(part):
        try:
            return zlib.decompress(part)
        except zlib.error:
            return b""

    # ------------------------------------------------------------------ filters
    FILTERED = [{"type": "filters", "items": [{"param": "region", "label": "Region", "options": {"source": "days", "field": "region"}},
                                              {"param": "since", "to": "until", "label": "Days", "input": "daterange"}]},
                {"type": "kpis", "items": [{"label": "Returns", "source": "days", "field": "returns", "agg": "sum", "where": {"region": "{region}", "day": {"from": "{since}", "to": "{until}"}}}]},
                {"type": "chart", "kind": "bar", "source": "days", "x": "region", "y": "returns", "agg": "sum", "where": {"region": "{region}"}},
                {"type": "chart", "kind": "donut", "source": "days", "x": "region", "y": "returns", "agg": "sum"}]

    def test_a_press_on_a_chart_sets_the_filter_of_its_field(self):
        out = self.drive(r"""
          const now = () => api.frame('[document.querySelector(".c-kpi-value").textContent, document.querySelector(".c-filter select").value, [...document.querySelectorAll(".c-chart")].map(c => [c.querySelectorAll("rect.c-mark, path.c-mark").length, c.querySelectorAll("rect.c-dim, path.c-dim").length].join("/")).join(" ")]');
          const seen = [await now()], at = 'document.querySelectorAll("rect.c-mark")[1]';
          await click(at, 200); seen.push(await now()); await click(at, 200); seen.push(await now());
          await click('[...document.querySelectorAll(".c-chart")][1].querySelectorAll("g.c-mark")[0]', 200); seen.push(await now());
          await api.frame('document.querySelector(".c-chart svg").focus()'); await api.key('End', 'End', 35); await api.press('Enter', 'Enter', 13, '\r'); await api.sleep(200); seen.push(await now());
          return seen
        """, dashboard(self.FILTERED))
        self.assertEqual(out, [["10", "", "3/0 3/0"], ["2", "South", "3/2 3/2"], ["10", "", "3/0 3/0"], ["4", "North", "3/2 3/2"], ["4", "West", "3/2 3/2"]])

    def test_a_date_range_and_the_filters_kept_for_the_next_version(self):
        files = dashboard(self.FILTERED)
        out = self.drive(r"""
          const set = (i, day) => api.frame('(() => { const c = document.querySelectorAll(".c-range input")[' + i + ']; c.value = "' + day + '"; c.dispatchEvent(new Event("change")); return document.querySelector(".c-range") && 1 })()').then(() => api.sleep(200));
          const seen = []; await set(0, '2026-01-12'); seen.push(await text('.c-kpi-value')); await set(1, '2026-01-19'); seen.push(await text('.c-kpi-value'));
          await set(1, '2026-01-06'); seen.push(await text('.c-kpi-value'), await api.frame('[...document.querySelectorAll(".c-range input")].map(c => c.value).join()'));
          await api.top('window.__post("hot-take")'); await api.sleep(200);
          return { seen, hot: await api.top('window.__events.filter(e => e.event === "hot").pop().detail.json') }
        """, files)
        self.assertEqual(out["seen"], ["9", "5", "2", "2026-01-06,2026-01-12"])
        kept = json.loads(out["hot"])["filters"]
        self.assertEqual(kept, {"since": "2026-01-06", "until": "2026-01-12"})
        again = self.drive("return [await text('.c-kpi-value'), await api.frame('dash.params()')]", files, hot=quote(json.dumps({"filters": {**kept, "gone": 1}})))
        self.assertEqual(again, ["2", kept])

    # ------------------------------------------------------------------ find
    def test_find_goes_over_texts_charts_and_tables(self):
        out = self.drive(r"""
          const found = async words => { await ctrl('a', 65); await api.type(words); await api.sleep(150); return [await text('.dc-findn'), await api.frame('CSS.highlights.get("dash-found").size + CSS.highlights.get("dash-found-now").size'), await api.frame('[...[...CSS.highlights.get("dash-found-now")][0].startContainer.parentElement.closest("svg, table, p, h3").tagName].join("")')] };
          await click(q('.c-text')); await ctrl('f', 70);
          const seen = [await found('north')]; await api.press('Enter', 'Enter', 13, '\r'); await api.press('Enter', 'Enter', 13, '\r'); await api.sleep(200);
          seen.push([await text('.dc-findn'), await api.frame('(() => { const r = document.querySelector(".c-table td").getBoundingClientRect(); return r.top > 40 && r.bottom < innerHeight })()')]);
          await click(named('.dc-find button', 'Match case')); seen.push(await text('.dc-findn')); await esc();
          return { seen, closed: await api.frame('document.querySelector(".dc-find").hidden && !CSS.highlights.get("dash-found").size') }
        """, dashboard([{"type": "text", "text": "The north is first."}, {"type": "chart", "kind": "hbar", "title": "By region", "source": "days", "x": "region", "y": "returns", "height": 900},
                        {"type": "table", "source": "days", "width": "full", "columns": [{"field": "region"}]}]))
        self.assertEqual(out["seen"], [["1/4", 4, "P"], ["3/4", True], "1/1"])
        self.assertTrue(out["closed"])

    # ------------------------------------------------------------------ Edit mode by the keyboard
    def test_tiles_are_worked_on_without_a_mouse(self):
        layout = [{"type": "header", "title": "Orders"}, {"type": "kpis", "items": [{"label": "A", "source": "days", "field": "orders", "agg": "sum"}, {"label": "B", "source": "days", "field": "returns", "agg": "sum"}]},
                  {"type": "chart", "title": "Chart", "kind": "bar", "source": "days", "x": "day", "y": "orders"}, {"type": "text", "text": "Words"}]
        out = self.drive(r"""
          const at = () => api.frame('[(document.querySelector("[data-dash-on]") || document.body).getAttribute("data-dash-tile"), document.activeElement === document.querySelector("[data-dash-on]")].join()');
          const enter = () => api.press('Enter', 'Enter', 13, '\r').then(() => api.sleep(200)), arrow = (key, vk) => api.key(key, key, vk, 2).then(() => api.sleep(250));
          await api.frame(named('.dash-pill button', 'Edit') + '.focus()'); await enter(); const seen = [await at()];
          await tab(); await tab(); seen.push(await at()); await enter(); await ctrl('a', 65); await api.type('First'); await esc(); seen.push(await at());
          await tab(); await tab(); seen.push(await at()); await ctrl('d', 68); seen.push(await at()); await arrow('ArrowDown', 40); seen.push(await at());
          await api.key('Delete', 'Delete', 46); await api.sleep(250); seen.push(await tiles()); await tab(); seen.push(await at());
          await api.key('Tab', 'Tab', 9, 8); await api.sleep(100); seen.push(await at()); await esc(); await esc(); seen.push(await api.frame('document.documentElement.hasAttribute("data-dash-editing")'));
          await saved(1); return seen
        """, dashboard(layout))
        self.assertEqual(out[:6], ["0,true", "1.items.0,true", "1.items.0,true", "2,true", "3,true", "4,true"])
        self.assertEqual(out[6], ["Orders", "First", "Chart", "Words"])
        self.assertEqual(out[7:], ["3,true", "2,true", False])
        kept = json.loads((store.version_dir(self.aid) / "dashboard.json").read_text(encoding="utf-8"))["layout"]
        self.assertEqual((kept[1]["items"][0]["label"], [b["type"] for b in kept]), ("First", ["header", "kpis", "chart", "text"]))

    def test_the_selections_bar_covers_no_figure_and_the_chart_card_names_each_field(self):
        layout = [{"type": "header", "title": "Orders", "subtitle": "A subtitle under it"}, {"type": "kpis", "items": [{"label": f"Figure {i}", "source": "days", "field": "returns", "agg": "sum"} for i in range(4)]},
                  {"type": "kpis", "items": [{"label": f"Lower {i}", "source": "days", "field": "returns", "agg": "sum"} for i in range(4)]},
                  {"type": "chart", "title": "Chart", "kind": "bar", "source": "days", "x": "day", "y": "orders"}]
        out = self.drive(r"""
          await edit(); const hidden = [];
          for (let i = 0; i < 8; i++) { await click('document.querySelectorAll(".c-kpi")[' + i + ']');
            hidden.push(await api.frame('(() => { const b = document.querySelector(".dash-tools").getBoundingClientRect(); return [...document.querySelectorAll(".c-kpi-value, .c-label, .c-title, .c-sub, .c-h")].filter(e => { const range = document.createRange(); range.selectNodeContents(e); const r = range.getBoundingClientRect(); return b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top }).length })()')) }
          await click(q('.c-chart')); await click(named('#dash-bar button', 'Properties'), 300);
          return { hidden, labels: await api.frame('[...document.querySelectorAll("#dash-props .dc-row > span:first-child")].map(e => e.textContent).filter(t => /^X/.test(t))') }
        """, dashboard(layout))
        self.assertEqual(out["hidden"], [0] * 8)
        self.assertEqual(out["labels"], ["X", "X labels"])

    def test_a_series_is_picked_from_the_columns_that_draw_something(self):
        out = self.drive(r"""
          await edit(); await click(q('.c-chart')); await click(named('#dash-bar button', 'Properties'), 300);
          const items = async () => { const words = await all('.kit-ml'); await api.key('Escape', 'Escape', 27); await api.sleep(200); return words };
          const pickers = async () => { await click(named('#dash-props button', 'Add a series'), 300); const more = await items(); await click(named('#dash-props button', 'Series 1'), 300); return [more, await items()] };
          const summed = await pickers();
          await click(named('#dash-props button', 'Summary')); await menu('Count of rows'); return [summed, await pickers()]
        """, dashboard([{"type": "chart", "title": "Chart", "kind": "bar", "source": "days", "x": "day", "y": "orders", "agg": "sum"}]))
        self.assertEqual(out, [[["returns"], ["orders", "returns"]], [["region", "returns"], ["day", "region", "orders", "returns"]]])

    # ------------------------------------------------------------------ what the page tells Hermes
    TOLD = r"""
      const told = async () => { for (let i = 0; i < 60; i++) { const all = await api.top('window.__ops.filter(o => o.op === "report" && o.args.kind === "check").map(o => o.args.data)'); if (all.length) return all.pop(); await api.sleep(100) } };
    """

    def test_the_check_holds_the_figures_the_tiles_show(self):
        many = [{"type": "chart", "kind": kind, "title": kind, "source": "days", "x": "day", "y": ["orders", "returns"]} for kind in ("hbar", "donut", "line")]
        layout = [{"type": "filters", "items": [{"param": "region", "label": "Region", "options": ["North", "South"]}]},
                  {"type": "kpis", "items": [{"label": "Orders", "source": "days", "field": "orders", "agg": "sum", "unit": "pcs", "where": {"region": "{region}"}},
                                             {"label": "Nobody", "source": "days", "field": "orders", "agg": "avg", "where": {"region": "East"}}]},
                  *many, {"type": "table", "title": "All", "source": "days", "columns": [{"field": "day"}, {"field": "returns", "format": "int"}]}]
        out = self.drive(self.TOLD + r"""
          await told(); await api.frame('dash.setParams({ region: "North" })'); await api.top('window.__ops.length = 0'); await api.sleep(2500);
          return { told: await told(), bars: await api.frame('document.querySelectorAll(".c-chart")[0].querySelectorAll("rect").length'), note: await text('.c-note') }
        """, dashboard(layout, params={"region": ""}))
        tiles = {tile["title"]: tile for tile in out["told"]["tiles"]}
        self.assertEqual(out["told"]["filters"], {"region": "North"})
        self.assertEqual(tiles["Orders"]["value"], "10 pcs")
        self.assertIn("empty", tiles["Nobody"]["problem"])
        self.assertEqual([(s["name"], s["total"]) for s in tiles["hbar"]["series"]], [("orders", "45"), ("returns", "10")])
        self.assertEqual([s["name"] for s in tiles["donut"]["series"]], ["orders"])
        self.assertEqual(tiles["donut"]["notShown"], ["returns"])
        self.assertEqual((tiles["line"]["points"], tiles["line"]["series"][0]["missing"]), (4, 1))
        self.assertEqual((tiles["All"]["rows"], tiles["All"]["totals"]), (4, {"returns": "10"}))
        self.assertGreaterEqual(out["bars"], 7)  # both series: 4 and the 3 with a number
        self.assertIn("returns", out["note"])

    def test_figures_of_a_query_not_allowed_for_hermes_are_not_told(self):
        self.answers(lambda dsid, p: {"asked": {"status": "approval"}, "refused": {"status": "declined"}, "fine": {"status": "ok", "rows": [{"n": 77}], "columns": ["n"]}}[dsid])
        out = self.drive(self.TOLD + "await api.sleep(1500); return told()",
                         dashboard([{"type": "kpis", "items": [{"label": name, "source": name, "field": "n"} for name in ("asked", "refused", "fine")]}],
                                   {name: call(name, token="hidden-" + name) for name in ("asked", "refused", "fine")}))
        tiles = {tile["title"]: tile for tile in out["tiles"]}
        self.assertEqual(tiles["fine"]["value"], "77")
        for name in ("asked", "refused"):
            self.assertEqual((tiles[name].get("value"), tiles[name]["problem"]), (None, "not allowed for Hermes"))
        self.assertNotIn("hidden-", json.dumps(out))  # a query's own parameters are never told

    def test_a_withdrawn_source_hides_only_the_tiles_made_of_it(self):
        self.answers(lambda dsid, p: {"status": "ok", "rows": [{"n": 70 if dsid == "kept" else 35}], "columns": ["n"]})
        layout = [{"type": "kpis", "items": [{"label": "Kept", "source": "kept", "field": "n"}, {"label": "Taken", "source": "taken", "field": "n"},
                                             {"label": "Compared", "source": "kept", "field": "n", "delta": {"source": "taken", "field": "n"}}]},
                  {"type": "table", "title": "Rows", "source": "taken", "columns": [{"field": "n", "format": "int"}]}]
        told = self.drive(self.TOLD + "await api.sleep(1500); return told()", dashboard(layout, {name: call(name, q=name) for name in ("kept", "taken")}))
        self.assertEqual({t["title"]: t["sources"] for t in told["tiles"]},
                         {"Kept": ["kept"], "Taken": ["taken"], "Compared": ["kept", "taken"], "Rows": ["taken"]})
        shown = live.pending(self.aid, "kept")
        live.set_approval(self.aid, shown["call"], shown["tool"], True)  # "taken" is not allowed any more
        stored = store.reports(self.aid)
        read = live.for_agent(self.aid, stored["check"], stored.get("runs"))
        self.assertEqual([t.get("value") for t in read["tiles"]], ["70", None, None, None])
        self.assertEqual([t.get("title") for t in read["tiles"]], ["Kept", None, None, None])
        self.assertNotIn("35", json.dumps(read["tiles"]))

    def test_the_report_stays_small(self):
        items = [{"label": f"Figure {i} " + "long name " * 8, "source": "days", "field": "orders", "agg": "sum"} for i in range(60)]
        out = self.drive(self.TOLD + "return told()", dashboard([{"type": "kpis", "items": items}]))
        self.assertLessEqual(len(out["tiles"]), 40)
        self.assertLessEqual(len(json.dumps(out["tiles"], ensure_ascii=False)), 4400)
        self.assertEqual(len(out["tiles"]) + out["tilesLeftOut"], 60)

    def test_a_long_table_draws_as_it_is_scrolled_and_is_found_and_taken_whole(self):
        data = [{"n": i, "name": f"row {i}"} for i in range(900)]
        out = self.drive(r"""
          const count = () => api.frame('document.querySelectorAll(".c-table tbody tr:not(.c-more)").length'), first = await count(), more = await text('.c-more');
          await api.frame('document.querySelector(".c-more").scrollIntoView()'); await api.sleep(500); const scrolled = await count();
          await click(q('.c-table th')); await ctrl('f', 70); await api.type('row 899'); await api.sleep(1000);
          return { first, more, scrolled, found: await count() }
        """, dashboard([{"type": "table", "title": "All", "source": "long", "columns": [{"field": "n"}, {"field": "name"}]}], {"long": rows("Long", data)}))
        self.assertEqual((out["first"], out["scrolled"], out["found"]), (300, 600, 900))
        self.assertIn("900", out["more"])

    def test_a_long_table_is_exported_whole(self):
        data = [{"n": i, "name": f"<row {i}>"} for i in range(900)]
        out = self.drive(r"""
          const drawn = await api.frame('document.querySelectorAll(".c-table tbody tr:not(.c-more)").length');
          await exportAs('csv:long'); await downloaded(1); await exportAs('snapshot'); return { drawn, got: await downloaded(2) }
        """, dashboard([{"type": "table", "title": "All", "source": "long", "columns": [{"field": "n"}, {"field": "name"}]}], {"long": rows("Long", data)}))
        self.assertEqual(out["drawn"], 300)
        csv, page = (f["text"] for f in out["got"])
        self.assertEqual(len(csv.splitlines()), 901)
        self.assertEqual(len(re.findall(r"<td[^>]*>&lt;row \d+&gt;</td>", page)), 900)
        self.assertNotIn('class="c-more"', page)

    def test_the_bottom_toolbar_hides_and_comes_back(self):
        out = self.drive(r"""
          const shown = () => api.frame('document.querySelector(".dash-pill").checkVisibility()'), pick = async () => { await api.top('window.__post("view-command", { id: "tools" })'); await api.sleep(200) };
          const before = await shown(); await pick(); const hidden = await shown(); await pick(); return [before, hidden, await shown()]
        """, dashboard([{"type": "text", "text": "Words"}]))
        self.assertEqual(out, [True, False, True])

    # ------------------------------------------------------------------ states
    def test_every_state_says_why_and_what_next(self):
        self.answers(lambda dsid, p: {"status": "failed", "message": "table is gone"} if dsid == "gone" else {"status": "ok", "rows": [], "columns": ["n"]})
        layout = [{"type": "filters", "items": [{"param": "region", "label": "Region", "input": "text"}]}, {"type": "chart", "source": "gone", "x": "a", "y": "b"}, {"type": "table", "source": "none", "columns": [{"field": "n"}]},
                  {"type": "table", "source": "days", "where": {"region": "{region}"}, "columns": [{"field": "day"}]}]
        out = self.drive(r"""
          const said = [await all('.dash-failed')]; await click(named('.dash-failed button', 'See why'), 300); const opened = await text('.src-title'); await esc(); await esc();
          await click(named('.dash-failed button', 'Reset the filters'), 300); said.push(await all('.dash-failed'));
          return { said, opened, notice: await all('.dash-notice button') }
        """, dashboard(layout, {"gone": call("Gone"), "none": call("None"), "days": rows("Days", DAYS)}, params={"region": ""}), hot=quote(json.dumps({"filters": {"region": "Moon"}})))
        self.assertEqual(out["said"][0], ["Didn’t load: table is goneSee why", "The source has no rowsSee the source", "Nothing matches the filtersReset the filters"])
        self.assertEqual((out["opened"], len(out["said"][1])), ("Gone", 2))
        self.assertIn("Try again", out["notice"])

    def test_a_press_on_see_why_outlives_a_drawing(self):
        """An answer that lands between the button's down and up draws the page again: the click still counts."""
        self.answers(lambda dsid, p: {"status": "failed", "message": "table is gone"})
        out = self.drive(r"""
          const at = await box(named('.dash-failed button', 'See why')), x = at[0] + 10, y = at[1] + 10;
          await api.pointer('mouseMoved', x, y); await api.pointer('mousePressed', x, y);
          await api.frame('dash.setParams({ any: "1" })'); await api.sleep(300);
          await api.pointer('mouseReleased', x, y); await api.sleep(300);
          return await all('.src-title');
        """, dashboard([{"type": "chart", "source": "gone", "x": "a", "y": "b"}], {"gone": call("Gone")}))
        self.assertEqual(out, ["Gone"])

    def test_a_press_in_the_panel_outlives_the_history_that_arrives(self):
        real = api.handle

        def late(method, path, query, body):
            if (body or {}).get("op") == "history.list":
                time.sleep(1.5)
            return real(method, path, query, body)
        api.handle = late
        self.addCleanup(setattr, api, "handle", real)
        out = self.drive(r"""
          await api.top('window.__post("view-command", { id: "history" })'); await api.sleep(300);
          const at = await box(named('.kit-drawer.dash-drawer button', 'Close')), x = at[0] + at[2] / 2, y = at[1] + at[3] / 2;
          await api.pointer('mouseMoved', x, y); await api.pointer('mousePressed', x, y);
          const waiting = await text('.kit-drawer.dash-drawer'); await api.sleep(2200);
          await api.pointer('mouseReleased', x, y); await api.sleep(300);
          return [waiting.includes('Loading'), await api.frame('!!document.querySelector(".kit-drawer.dash-drawer")')];
        """, dashboard([{"type": "text", "text": "Words"}]))
        self.assertEqual(out, [True, False])

    def test_live_data_turned_down_can_be_asked_for_again(self):
        self.answers(lambda dsid, p: {"status": "approval", "tool": "mcp_x_run", "args": {}})
        out = self.drive(r"""
          await click(named('.dash-ask button', 'Not now'), 300); const said = [await all('.dash-ask'), await all('.dash-failed')];
          await click(named('.dash-failed button', 'Ask me again'), 500); said.push((await all('.dash-ask')).length);
          await api.frame('dash.setLink("a b")');
          const keys = await api.top('window.__ops.filter(o => o.op === "chrome" && o.args.shortcuts).pop().args.shortcuts.map(s => s.keys)');
          return { said, keys, link: await api.frame('location.hash') }
        """, dashboard([{"type": "chart", "source": "live", "x": "a", "y": "b"}], {"live": call("Live")}))
        self.assertEqual(out["said"], [[], ["Live data was not allowedAsk me again"], 1])
        self.assertLessEqual({"Ctrl+F", "Tab / Shift+Tab", "Enter", "Delete", "Ctrl+D"}, set(out["keys"]))
        self.assertEqual(out["link"], "#a%20b")

    def test_an_edit_just_made_is_saved_as_the_page_goes(self):
        self.drive(r"""
          await edit(); await click(q('.c-title')); await ctrl('a', 65); await api.type('Kept'); await api.top('document.getElementById("f").remove()'); await api.sleep(1000);
        """, dashboard([{"type": "header", "title": "Orders"}]))
        self.assertEqual(json.loads((store.version_dir(self.aid) / "dashboard.json").read_text(encoding="utf-8"))["layout"][0]["title"], "Kept")

    def test_no_figure_is_ever_cut(self):
        # Live round 4: at 700-760 px a figure ran out of its card, which hides what is out of it: "1 234 567 8" reads as a smaller number
        long = [{"name": f"Nagyon hosszú megnevezés {i}", "sum": 1234567890.0 + i, "less": -98765432.5, "part": 123456.789} for i in range(5)]
        kpis = [{"id": f"k{i}", "label": "Összeg", "source": "long", "field": "sum", "agg": "sum", **more} for i, more in enumerate((
            {"format": "currency:HUF"}, {"format": "int", "unit": "m²"}, {"format": "number:2", "unit": "kWh/év"}, {"format": "percent", "delta": {"field": "less"}}))]
        charts = [{"type": "chart", "kind": kind, "title": kind, "source": "long", "x": "name", "y": y, "format": f}
                  for kind, y, f in (("donut", "sum", "currency:HUF"), ("hbar", "sum", "currency:HUF"), ("hbar", ["sum", "less"], "currency:HUF"), ("bar", ["less", "part", "sum"], "currency:HUF"), ("bar", "less", "currency:HUF"), ("line", "sum", "number"))]
        layout = [{"type": "kpis", "items": kpis}, {"type": "grid", "columns": 4, "items": charts[:4]}, {"type": "grid", "columns": 2, "items": charts[4:]}, *charts,
                  {"type": "table", "source": "long", "width": "half", "columns": [{"field": "name"}, {"field": "sum", "format": "currency:HUF"}]}]
        out = self.drive(r"""
          const cut = () => api.frame(`(() => {
            const bad = [], say = (e, why) => bad.push(why + ": " + e.textContent.slice(0, 60)), kpi = [...document.querySelectorAll(".c-kpi-value")];
            kpi.forEach(e => { if (e.scrollWidth > e.clientWidth) say(e, "kpi"); if (parseFloat(getComputedStyle(e).fontSize) < 18) say(e, "small") });
            document.querySelectorAll(".c-chart").forEach(e => { if (!e.querySelector("svg text")) say(e.closest(".c-card"), "not drawn") });
            document.querySelectorAll(".c-chart svg text").forEach(e => { const r = e.getBoundingClientRect(), c = e.closest(".c-card").getBoundingClientRect(); if (r.width && (r.left < c.left || r.right > c.right)) say(e, "chart " + e.closest(".c-card").textContent.slice(0, 5)) });
            // a bar's value stands beside its bar, never over it
            document.querySelectorAll(".c-chart").forEach(c => { if (!/^hbar/.test(c.closest(".c-card").textContent)) return; const bars = [...c.querySelectorAll("rect.c-mark")].map(e => e.getBoundingClientRect());
              c.querySelectorAll(".c-value").forEach(e => { const r = e.getBoundingClientRect(); if (bars.some(b => r.left < b.right - 1 && b.left < r.right - 1 && r.top + r.height / 2 > b.top && r.top + r.height / 2 < b.bottom)) say(e, "over its bar") }) });
            document.querySelectorAll(".c-donut-total").forEach(e => { const ring = e.parentNode.getBoundingClientRect(), r = e.getBoundingClientRect(); if (r.width > ring.width * 0.62) say(e, "ring") });
            document.querySelectorAll(".c-table td.num").forEach(e => { if (e.getClientRects().length > 1 || getComputedStyle(e).whiteSpace !== "nowrap") say(e, "cell") });
            return { bad, kpi: kpi.map(e => [e.textContent, e.title]) } })()`);
          const seen = {};
          for (const w of [1500, 1000, 760, 730, 700, 520, 360]) { await api.size(w, 900); await api.sleep(900); seen[w] = await cut() }
          return seen
        """, dashboard(layout, {"long": rows("Long", long)}, lang="hu-HU"), size=(1500, 900))
        self.assertEqual({w: seen["bad"] for w, seen in out.items() if seen["bad"]}, {})
        whole = out["1500"]["kpi"][0][0]
        self.assertTrue(all(whole in seen["kpi"][0] for seen in out.values()), out)  # in the card, or in its tooltip

    def test_a_big_number_of_a_page_of_hermes_own_is_not_cut(self):
        files = {**dashboard([]), "index.html": '<div class="kpis"><div class="card"><div class="big">1\u00a0234\u00a0567\u00a0890,00\u00a0Ft</div></div>'
                 '<div class="card"><div class="big">42</div></div><div class="card"><div class="big">42</div></div></div>'}
        spec = json.loads(json.dumps(files["dashboard.json"]))
        del spec["layout"]
        out = self.drive("return api.frame('[...document.querySelectorAll(\".big\")].map(e => [e.scrollWidth <= e.clientWidth, e.style.fontSize])')",
                         {**files, "dashboard.json": spec}, size=(700, 700))
        self.assertEqual([fits for fits, _ in out], [True] * 3)
        self.assertTrue(out[0][1])
        self.assertEqual(out[1][1], "")

    def test_what_is_typed_stays_however_the_page_goes(self):
        # Live round 4: a title typed 0.6 s before the window was loaded again was lost; a field of the card is no other
        layout = [{"type": "header", "title": "Orders"}, {"type": "kpis", "items": [{"id": "n", "label": "Orders", "source": "days", "field": "orders", "agg": "sum"}]}, {"type": "text", "text": "Words"}]
        into = "await click(named('#dash-bar button', 'Properties'), 300); await click(%s); await ctrl('a', 65); await api.type('%s');"
        opened = {
            "title": ("await click(q('.c-title')); await ctrl('a', 65); await api.type('Kept');", '"title": "Kept"'),
            "label": ("await click(q('.c-kpi-value'));" + into % ("named('#dash-props input', 'Unit')", "Kept"), '"unit": "Kept"'),
            "corners": (into % ("named('#dash-props input', 'Corners')", "7"), '"look": {'),
            "link": ("await click(q('.c-text p')); await ctrl('a', 65); await ctrl('k', 75); await api.type('kept.org/a');", "https://kept.org/a"),
        }
        goes = {"taken away": "await api.top('document.getElementById(\"f\").remove()')",
                "loaded again": "await api.top('window.addEventListener(\"beforeunload\", () => window.__post(\"finish\")); setTimeout(() => { location.href = \"/hook/next\" }, 0)')",
                "reloaded": "await api.top('location.reload()')", "pressed elsewhere": "await click(q('.c-kpi-value'))"}
        lost = []
        for name, (steps, held) in opened.items():
            for how, leave in goes.items():
                self.drive(("await edit();" if name != "corners" else "") + steps + "await api.sleep(300);" + leave + "; await api.sleep(1500)", dashboard(layout), hooks={"next": lambda: time.sleep(0.3)})
                if (name, how) != ("corners", "pressed elsewhere") and held not in store.read_file(self.aid, "dashboard.json").decode():  # the look's draft waits for its own button
                    lost.append((name, how))
        self.assertEqual(lost, [])

    # ------------------------------------------------------------------ the first live round (2026-12-24)
    def test_the_deleted_note_undoes_that_deletion_only(self):
        layout = [{"type": "header", "title": "Orders"}, {"type": "text", "text": "One"}, {"type": "text", "text": "Two"}]
        out = self.drive(r"""
          const note = () => api.frame('!!document.querySelector(".kit-toast-act")'), drop = () => api.key('Delete', 'Delete', 46).then(() => api.sleep(250)), seen = [];
          await edit(); await click(q('.c-title')); await api.key('End', 'End', 35); await api.type(' typed'); await esc();
          await click('document.querySelectorAll(".c-text")[1]'); await esc(); await drop(); seen.push(await note());
          await ctrl('z', 90); seen.push(await note(), await tiles());
          await ctrl('z', 90, true); seen.push(await note()); await ctrl('z', 90);
          await click('document.querySelectorAll(".c-text")[1]'); await esc(); await drop(); await click(q('.c-title')); await api.type('X'); await api.sleep(200); seen.push(await note());
          await esc(); await click(q('.c-text')); await esc(); await drop(); await esc(); await esc(); seen.push(await note());
          await click(named('.kit-toast-act', 'Undo'), 300); seen.push(await tiles());
          await edit(); await click(q('.c-text')); await esc(); await drop(); await esc(); await click(named('#dash-bar button', 'Properties'), 300); await click(named('#dash-props button', 'Text size')); await menu('Large'); seen.push(await note());
          return seen
        """, dashboard(layout))
        self.assertEqual(out[0:4], [True, False, ["Orders typed", "One", "Two"], False])
        self.assertEqual(out[4:6], [False, True])  # typed on: gone; Edit mode left with nothing newer: still that step's
        self.assertIn("One", out[6])
        self.assertEqual((len(out[6]), out[7]), (2, False))

    def test_one_change_of_the_look_changes_nothing_else(self):
        layout = [{"type": "header", "title": "Orders"}, {"type": "chart", "kind": "bar", "title": "Per day", "source": "days", "x": "day", "y": "returns"}]
        theme = {"mode": "dark", "vars": {"bg": "#07071a", "panel": "#0d0d20", "fg": "#ffffff", "muted": "#9a9ab0", "line": "#2a2a40", "accent": "rgb(133, 133, 255)"}}
        pick = "await click(named('#dash-props button', %s)); await menu(%s);"
        kept = {"size": (pick % ("'Text size'", "'Large'"), ["--size-body", "--size-caption", "--size-heading", "--size-title"], {"sizes": {"caption": "13px", "body": "16px", "heading": "17px", "title": "30px"}}),
                "font": (pick % ("'Font'", "'Serif'"), ["--font-display", "--font-sans"], {"fonts": {"text": "Georgia, Times New Roman, serif", "display": "Georgia, Times New Roman, serif"}}),
                "corners": ("await click(q('#dash-props input[aria-label=\"Corners\"]')); await ctrl('a', 65); await api.type('2'); await api.press('Enter', 'Enter', 13, '\\r'); await api.sleep(200);", ["--radius"], {"corners": "2px"}),
                "ground": ("await click(q('#dash-props .dc-colorbtn'), 300); await click(named('.dc-tabs button', 'Custom'), 200); await click(q('.kit-cp-hex')); await ctrl('a', 65); await api.type('#101820'); await api.press('Enter', 'Enter', 13, '\\r'); await esc();", ["--color-bg"], {"dark": {"ground": "#101820"}})}
        for name, (change, expected, stored) in kept.items():
            with self.subTest(name):
                out = self.drive(r"""
                  const VARS = ["bg", "panel", "fg", "fg-secondary", "fg-muted", "border-line", "border-strong", "hover", "accent", "accent-soft", "ok", "warn", "bad"].map(v => "--color-" + v).concat([1, 2, 3, 4, 5, 6, 7, 8].map(i => "--chart-" + i), ["--chart-grid", "--radius", "--size-caption", "--size-body", "--size-heading", "--size-title", "--font-sans", "--font-display"]);
                  const worn = () => api.frame('(() => { const c = getComputedStyle(document.getElementById("dash-main")); return ' + JSON.stringify(VARS) + '.map(v => [v, c.getPropertyValue(v).trim()]) })()');
                  await click(named('#dash-bar button', 'Properties'), 300); const before = await worn(); CHANGE
                  const after = await worn(), name = await text('.dash-system b');
                  await click(named('#dash-props button', 'Save'), 300); await saved(1); await api.sleep(800);
                  return { changed: after.filter((v, i) => v[1] !== before[i][1]).map(v => v[0]).sort(), name }
                """.replace("CHANGE", change), dashboard(layout), theme=theme)
                self.assertEqual((out["changed"], out["name"]), (expected, "Default look"))
                self.assertEqual(json.loads((store.version_dir(self.aid) / "dashboard.json").read_text(encoding="utf-8")).get("look"), stored)

    def test_a_draft_on_an_older_query_asks_which_one_stays(self):
        self.answers(lambda dsid, p: {"status": "ok", "rows": [{"a": 1}], "columns": ["a"]})
        files = dashboard([{"type": "table", "source": "live", "columns": [{"field": "a"}]}], {"live": call("Live")})
        newer = r"""
          await click(named('#dash-bar button', 'Sources'), 300); await click(named('.src-li', 'Live'), 300);
          const said = await text('.src-newer'), buttons = () => all('.src-detail .kit-btn'); const seen = [said, await buttons()];
          await ctrl('s', 83); CHOOSE
          seen.push(await api.frame('!!document.querySelector(".src-newer")'), await api.frame('(document.querySelector(".src-edit") || document.querySelector(".src-arg")).value'), await buttons());
          return seen
        """
        for draft, choice, value, save in (({"text": {"live": '{"q": "mine"}'}}, "Keep my edit", '{"q": "mine"}', True), ({"args": {"live": {"q": "mine"}}}, "Use the new query", "newest", False)):
            with self.subTest(choice):
                real = store.publish
                self.addCleanup(setattr, store, "publish", real)

                def publish(**given):  # a draft made on q=a, then a version of Hermes' with another query
                    made = real(**given)
                    store.kv_set(made["id"], "drafts", {**draft, "base": {"live": '{"q":"a"}'}})
                    again = json.loads(json.dumps(files))
                    again["dashboard.json"]["datasets"]["live"]["source"]["args"] = {"q": "newest"}
                    real(aid=made["id"], base=True, files=again)
                    return made
                store.publish = publish
                try:
                    out = self.drive(newer.replace("CHOOSE", f"await click(named('.src-newer button', '{choice}'), 300);"), files)
                finally:
                    store.publish = real
                self.assertIn("Hermes changed this query", out[0])
                self.assertIn("newest", out[0])
                self.assertNotIn("Save", out[1])  # nothing to save before the choice
                self.assertEqual((out[2], out[3], "Save" in out[4]), (False, value, save))
                self.assertEqual(json.loads((store.version_dir(self.aid) / "dashboard.json").read_text(encoding="utf-8"))["datasets"]["live"]["source"]["args"], {"q": "newest"})

    def test_a_save_that_came_too_late_loads_the_newer_version(self):
        self.answers(lambda dsid, p: {"status": "ok", "rows": [{"a": 1}], "columns": ["a"]})
        files = dashboard([{"type": "table", "source": "live", "columns": [{"field": "a"}]}], {"live": call("Live")})

        def theirs():
            again = json.loads(json.dumps(files))
            again["dashboard.json"]["datasets"]["live"]["source"]["args"] = {"q": "newest"}
            store.publish(aid=self.aid, base=True, files=again)
            return {"ok": True}
        out = self.drive(r"""
          await click(named('#dash-bar button', 'Sources'), 300); await click(named('.src-li', 'Live'), 300); await click(named('.src-detail button', 'Edit query'), 300);
          await click(q('.src-edit')); await ctrl('a', 65); await api.type('{"q": "mine"}'); await api.sleep(700); await api.top('fetch("/hook/theirs").then(r => r.json())');
          const held = await waits(); await ctrl('s', 83); await api.sleep(500);
          await click(named('.src-newer button', 'Load the new version'), 500);
          return { held, after: await waits(), shown: await api.top('window.__ops.filter(o => /^history/.test(o.op)).map(o => o.op)') }
        """, files, hooks={"theirs": theirs})
        self.assertEqual((out["held"], out["after"]), (True, False))
        kept = store.kv_all(self.aid)["drafts"]
        self.assertEqual((kept["text"], kept["base"]), ({"live": '{"q": "mine"}'}, {"live": '{"q":"a"}'}))

    def test_the_next_version_stands_where_the_page_stood(self):
        many = [{"day": f"row {i}", "n": i} for i in range(60)]
        layout = [{"type": "table", "source": "many", "search": True, "maxHeight": 1500, "columns": [{"field": "day"}, {"field": "n"}]}, {"type": "table", "source": "many", "maxHeight": 1500, "columns": [{"field": "day"}]}]
        files = dashboard(layout, {"many": rows("Many", many)})
        hot = self.drive(r"""
          await click(q('.c-search')); await api.type('row 1'); await api.frame('scrollTo(0, 420)'); await api.sleep(200);
          await api.top('window.__post("hot-take")'); await api.sleep(200); return api.top('window.__events.filter(e => e.event === "hot").pop().detail.json')
        """, files)
        out = self.drive("return [await api.frame('scrollY'), await api.frame('document.querySelector(\".c-search\").value'), await api.frame('document.querySelector(\"tbody\").rows.length')]", files, hot=quote(hot))
        self.assertEqual(out, [420, "row 1", 11])

    def test_a_source_waiting_for_approval_says_so_and_offers_it(self):
        self.answers(lambda dsid, p: {"status": "approval", "tool": "mcp_x_run", "args": {}})
        out = self.drive(r"""
          const tile = await all('.dash-failed'); await click(named('#dash-bar button', 'Sources'), 300); const list = await text('.src-li .src-tag');
          await click(q('.src-li'), 300); const card = [await text('.src-fail b'), await all('.src-fail .kit-btn')];
          await click(named('.src-fail button', 'Allow'), 300); return { tile, list, card, asked: await api.top('window.__ops.filter(o => o.op === "dataset.approve").length') }
        """, dashboard([{"type": "chart", "source": "live", "x": "a", "y": "b"}], {"live": call("Live")}))
        self.assertEqual((out["tile"], out["list"]), (["Waiting for approvalAllow"], "Waiting for approval"))
        self.assertEqual((out["card"], out["asked"]), (["Waiting for approval", ["Allow", "Not now"]], 1))

    def test_a_long_error_is_cut_on_the_tile_and_whole_in_sources(self):
        long = "relation orders_old is missing " * 12
        self.answers(lambda dsid, p: {"status": "failed", "message": long})
        out = self.drive(r"""
          const tile = await text('.dash-failed span'); await click(named('.dash-failed button', 'See why'), 400);
          const tops = await api.frame('[...document.querySelectorAll(".src-fail .kit-btn")].map(b => b.getBoundingClientRect().height)');
          return { tile, whole: await text('.src-fail'), tops }
        """, dashboard([{"type": "chart", "source": "live", "x": "a", "y": "b"}], {"live": call("Live")}))
        self.assertLess(len(out["tile"]), 200)
        self.assertIn(long.strip(), out["whole"])
        self.assertLess(max(out["tops"]), 34)  # the buttons wrap as wholes, their words on one line

    def test_a_gallery_card_says_nothing_of_the_bridge_it_has_not(self):
        import _browser as B
        if not B.AVAILABLE:
            self.skipTest("Chrome or node is not installed")
        host = B.Host()
        try:
            aid = store.publish(title="Orders", type="dashboard", files=dashboard([{"type": "chart", "source": "live", "x": "a", "y": "b"}, {"type": "kpis", "items": [{"label": "N", "source": "live", "field": "a"}]}], {"live": call("Live")}))["id"]
            out = B.drive(f"await api.go('http://127.0.0.1:{host.port}/frame/{aid}?thumb=true', 800); await api.sleep(9000); return api.top('document.getElementById(\"dash-main\").innerText')")
        finally:
            host.close()
        self.assertIsNone(out.get("err"), out)
        self.assertNotRegex(out["out"], "(?i)bridge|load|Hermes")

    def test_charts_are_drawn_at_their_size_beside_the_card(self):
        chart = {"type": "chart", "kind": "bar", "source": "days", "x": "day", "y": "returns"}
        out = self.drive(r"""
          const scale = () => api.frame('[...document.querySelectorAll(".c-chart svg")].map(s => s.getBoundingClientRect().width / s.viewBox.baseVal.width)');
          const seen = [await scale()]; await click(named('#dash-bar button', 'Properties'), 600); seen.push(await scale()); return seen
        """, dashboard([{"type": "header", "title": "Orders"}, chart, chart]), size=(1000, 900))
        for scales in out:
            self.assertGreater(min(scales), 0.98, out)

    def test_the_tables_bars_stay_under_its_head(self):
        many = [{"day": f"row {i}", "n": 100} for i in range(60)]
        out = self.drive(r"""
          const seen = await api.frame('[getComputedStyle(document.querySelector(".c-table")).borderCollapse]'); await edit();
          return seen.concat(await api.frame('(() => { const c = document.createElement("canvas").getContext("2d"); c.fillStyle = getComputedStyle(document.querySelector(".c-table th")).backgroundColor; c.fillRect(0, 0, 1, 1); return c.getImageData(0, 0, 1, 1).data[3] })()'))
        """, dashboard([{"type": "table", "source": "many", "columns": [{"field": "day"}, {"field": "n", "bar": True}]}], {"many": rows("Many", many)}))
        self.assertEqual(out, ["separate", 255])  # collapsed, a bar covers the head's half of their shared line; Edit mode's tint is no hole

    def test_a_link_that_is_refused_says_why_by_its_field(self):
        out = self.drive(r"""
          await edit(); await click(q('.c-text p')); await ctrl('a', 65); await ctrl('k', 75); await api.type('javascript:alert(1)'); await api.press('Enter', 'Enter', 13, '\r'); await api.sleep(200);
          const said = [await text('.dc-linkbad'), await api.frame('document.activeElement.getAttribute("aria-invalid")')];
          await ctrl('a', 65); await api.type('example.com'); said.push(await api.frame('document.querySelector(".dc-linkbad").textContent')); return said
        """, dashboard([{"type": "text", "text": "Words here"}]))
        self.assertEqual(out, ["A link starts with http://, https:// or mailto:", "true", ""])

    def test_the_first_series_never_look_alike(self):
        from test_dash_design import oklab_distance
        chart = {"type": "chart", "kind": "bar", "source": "days", "x": "day", "y": "returns"}
        for mode, accents in (("dark", ("rgb(133, 133, 255)", "#ffbd38", "#2dd4bf", "#7aa2ff", "color(srgb 0.95 0.55 0.6)")), ("light", ("#4f46e5", "#0053fd", "#0d9488", "#b45309"))):
            colors = self.drive(f"""
              const seen = []; for (const accent of {json.dumps(accents)}) {{ await api.top('window.__post("theme", ' + JSON.stringify({{ mode: "{mode}", vars: {{ accent }} }}) + ')'); await api.sleep(150);
                seen.push(await api.frame('(() => {{ const c = document.createElement("canvas").getContext("2d", {{ willReadFrequently: true }}); return dash.colorValues().map(v => {{ c.fillStyle = v; c.fillRect(0, 0, 1, 1); return "#" + [...c.getImageData(0, 0, 1, 1).data].slice(0, 3).map(x => x.toString(16).padStart(2, "0")).join("") }}) }})()')) }}
              return seen
            """, dashboard([chart]))
            for accent, shown in zip(accents, colors):
                self.assertEqual((len(shown), len(set(shown))), (8, 8))
                for i in range(4):
                    for j in range(i):
                        self.assertGreaterEqual(oklab_distance(shown[i], shown[j]), 0.12, (mode, accent, shown))
                for first, second in zip(shown[:3], shown[1:4]):
                    self.assertGreaterEqual(oklab_distance(first, second), 0.15, (mode, accent, shown))

    # ------------------------------------------------------------------ an index.html's links
    def test_a_link_that_runs_code_does_not_reach_the_page(self):
        files = {"dashboard.json": {"title": "x", "datasets": {}}, "data.svg": "<svg xmlns='http://www.w3.org/2000/svg'/>",
                 "index.html": '<a id="a" href="java\tscript:alert(1)">a</a><a id="b" href="data:text/html,x">b</a><svg><a id="c" xlink:href="vbscript:x"><animate attributeName="href" to="javascript:1"/></a></svg>'
                               '<a id="d" href="https://example.com/">d</a><img id="e" src="data.svg"><button id="f" formaction="javascript:1">f</button>'}
        out = self.drive(r"""return api.frame('[..."abcdef"].map(id => { const e = document.getElementById(id); return [...e.attributes].filter(a => a.name !== "id" && !/^data-/.test(a.name)).map(a => a.name + "=" + a.value.slice(0, 20)).join() }).concat(document.querySelectorAll("animate[attributeName]").length)')""", files)
        self.assertEqual(out, ["", "", "", "href=https://example.com/", "src=data:image/svg+xml;c", "", 0])


if __name__ == "__main__":
    unittest.main()
