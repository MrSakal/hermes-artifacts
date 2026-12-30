"""The design canvas: the example renders through its runtime, and what its editor may save."""

import base64
import json
import os
import sys
import tempfile
import _tmp  # noqa: F401  (this run's temporary files go in one folder, removed at exit)
import time
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
PLUGIN = ROOT / "plugin"
sys.path.insert(0, str(PLUGIN))
os.environ.setdefault("HERMES_ARTIFACTS_DIR", tempfile.mkdtemp(prefix="hermes-artifacts-test-"))

from hermes_artifacts import api, history, render, store  # noqa: E402

PNG = base64.b64encode(bytes.fromhex(
    "89504e470d0a1a0a0000000d4948445200000001000000010806000000"
    "1f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082")).decode()
DC = ('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>X</title><script src="./support.js"></script>'
      '</head><body><x-dc><div style="padding: 8px">Hi</div></x-dc><script type="text/x-dc" data-dc-script>'
      'class Component extends DCLogic { renderVals() { return {}; } }</script></body></html>')


def op(aid, name, **args):
    return api.handle("POST", f"artifacts/{aid}/op", {}, {"op": name, "args": args})


def content(html):
    start = html.index('id="hermes-artifact-content">') + len('id="hermes-artifact-content">')
    return json.loads(html[start:html.index("</script>", start)])


class RenderTests(unittest.TestCase):
    def test_example_renders_with_the_runtime(self):
        m = store.publish(path=str(ROOT / "examples" / "design"), title="design", type="design")
        html = render.render(m, store.version_dir(m["id"]))
        c = content(html)
        self.assertEqual(c["type"], "design")
        canvas = json.loads(c["files"]["canvas.json"])
        for p in canvas["order"]:
            self.assertIn(p, c["files"])
            self.assertIn("<x-dc>", c["files"][p])
        self.assertTrue(c["files"]["uploads/hero.png"].startswith("data:image/png;base64,"))
        self.assertEqual(canvas["boards"]["Main.dc.html"]["expand"], "fill")
        self.assertTrue(canvas["boards"]["Order.dc.html"]["is_interactive"])
        self.assertIn('href="Checkout.dc.html"', c["files"]["Order.dc.html"])
        self.assertIn('"accent":{"editor":"color"', c["files"]["Poster.dc.html"])
        kinds = {n.get("kind", "sticky") for n in canvas["notes"].values()}
        self.assertEqual(kinds, {"title1", "sticky"})
        # The runtime, inlined: the template runtime, the artboard agent (inert in the page), the kit and ds kit.
        self.assertIn("window.DC = {", html)
        self.assertRegex(html, r'<script type="text/x-dc-frame" data-dc="frame"\s*>')
        self.assertRegex(html, r'<script data-dc="kit"\s*>')
        self.assertIn("window.dsKit", html)
        self.assertIn("window.__design", html)
        for marker in ("var FIRST_SIZES", "function toggleGuides()", ".dc-noguides .dc-guides"):  # empty-canvas sizes, guides toggle
            self.assertIn(marker, html)
        for ref in ('src="design.js"', 'src="dc.js"', 'src="frame.js"', 'href="design.css"'):
            self.assertNotIn(ref, html)

    def test_thumbnail(self):
        m = store.publish(path=str(ROOT / "examples" / "design"), title="design", type="design")
        c = content(render.render(m, store.version_dir(m["id"]), thumb=True))
        self.assertTrue(c["thumb"])

    def test_guide_documents_the_format(self):
        g = (render.TYPES_DIR / "design" / "GUIDE.md").read_text("utf-8")
        for word in ("canvas.json", "<x-dc>", "<sc-for", "<sc-if", "<dc-import", "data-props", "DCLogic",
                     "is_interactive", "expand", "designSystems", "ha_guide` returns `design_system", "base=true",
                     "visibleArtboards", "print"):
            self.assertIn(word, g, word)


class SaveTests(unittest.TestCase):
    def setUp(self):
        self.aid = store.publish(title="Canvas", type="design", files={
            "canvas.json": {"v": 3, "boards": {"Main.dc.html": {"x": 0, "y": 0, "w": 400, "h": 300}}, "order": ["Main.dc.html"]},
            "Main.dc.html": DC})["id"]

    def test_editor_saves_the_index_artboards_and_uploads(self):
        r = op(self.aid, "save", base_version=1, files={
            "canvas.json": json.dumps({"v": 3, "boards": {"Main.dc.html": {"x": 80, "y": 0, "w": 400, "h": 300, "props": {"accent": "#ff0000"}}}}),
            "Main.dc.html": DC.replace("Hi", "Hello"),
            "screens/app/flow/Deep.dc.html": DC,
            "uploads/ab12cd34.png": "data:image/png;base64," + PNG})
        self.assertTrue(r["ok"], r)
        vdir = store.version_dir(self.aid)
        self.assertEqual((vdir / "uploads" / "ab12cd34.png").read_bytes()[:4], b"\x89PNG")
        files = render.content_json(vdir)
        self.assertIn("Hello", files["Main.dc.html"])
        self.assertIn("screens/app/flow/Deep.dc.html", files)
        self.assertEqual(json.loads(files["canvas.json"])["boards"]["Main.dc.html"]["props"]["accent"], "#ff0000")
        self.assertTrue(files["uploads/ab12cd34.png"].startswith("data:image/png;base64,"))

    def test_an_artboard_can_be_removed(self):
        op(self.aid, "save", base_version=1, files={"Other.dc.html": DC})
        r = op(self.aid, "save", base_version=2, files={"Other.dc.html": None})
        self.assertTrue(r["ok"])
        self.assertNotIn("Other.dc.html", render.content_json(store.version_dir(self.aid)))

    def test_what_the_page_may_not_save(self):
        for files in ({"index.html": "<p>x</p>"}, {"Main.html": DC}, {"../x.dc.html": DC}, {"/x.dc.html": DC},
                      {"a/b/c/d/Deep.dc.html": DC}, {".hidden.dc.html": DC}, {"has space.dc.html": DC},
                      {"ds/ember/tokens.json": "{}"}, {"uploads/x.svg": "data:image/svg+xml;base64,PHN2Zz4="},
                      {"uploads/x.png": "data:text/html;base64,PGI+"}, {"uploads/x.png": "not a data uri"},
                      {"img/x.png": "data:image/png;base64," + PNG}, {"uploads/sub/x.png": "data:image/png;base64," + PNG},
                      {"canvas.json": {"v": 3}}):
            with self.assertRaises(api.ApiError, msg=files):
                op(self.aid, "save", files=files)

    def test_stale_base_is_a_conflict(self):
        op(self.aid, "save", base_version=1, files={"Main.dc.html": DC.replace("Hi", "One")})
        r = op(self.aid, "save", base_version=1, files={"Main.dc.html": DC.replace("Hi", "Two")})
        self.assertTrue(r["conflict"])
        self.assertIn("One", render.content_json(store.version_dir(self.aid))["Main.dc.html"])

    def test_one_editing_sessions_saves_make_one_version(self):
        # autosaves were each a version: 30 kept, the agent's own work pushed out of Versions within minutes
        def save(base, word, edit):
            return op(self.aid, "save", base_version=base, files={"Main.dc.html": DC.replace("Hi", word)}, edit=edit)
        self.assertEqual(save(1, "One", "s1")["version"], 2)
        self.assertEqual(save(2, "Two", "s1")["version"], 3)
        self.assertEqual(save(3, "Three", "s1")["version"], 4)
        ns = [v["n"] for v in store.get_meta(self.aid)["versions"]]
        self.assertEqual(ns, [1, 4])  # the first stays; the session's latest replaced its earlier ones
        self.assertFalse((store._dir(self.aid) / "v2").exists())  # its folder went too
        self.assertTrue(save(4, "Three", "s1")["ok"])  # the same save sent again lands (resend tolerance)
        store.publish(aid=self.aid, base=True, files={"Main.dc.html": DC.replace("Hi", "Agent")})  # Hermes publishes
        latest = store.get_meta(self.aid)["versions"][-1]["n"]
        save(latest, "Four", "s1")
        save(latest + 1, "Five", "s2")  # a new session
        by = [(v["by"], v.get("edit")) for v in store.get_meta(self.aid)["versions"]]
        self.assertEqual(by[-4:], [("user", "s1"), ("hermes", None), ("user", "s1"), ("user", "s2")])

    def test_a_design_system_left_out_is_said(self):
        # an unknown id or a fifth system was dropped without a word
        canvas = {"v": 3, "boards": {"Main.dc.html": {"x": 0, "y": 0, "w": 400, "h": 300}},
                  "designSystems": ["nope-1", "nope-2", "nope-3", "nope-4", "nope-5"]}
        meta = store.publish(aid=self.aid, base=True, files={"canvas.json": canvas})
        self.assertIn("only the first 4 of designSystems worn", meta["note"])
        self.assertIn("'nope-1' is no design system", meta["note"])


try:
    import _browser as B
except ImportError:  # run from elsewhere
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import _browser as B

READY = "await api.sleep(300); for (let i = 0; i < 60; i++) { if (await api.top('window.__events.some(e => e.event === \"ready\")')) break; await api.sleep(150) }"
# an element of the Landing page picked as a person does: a click on its words
PICK = ("const q = await api.frame('(() => { const r = __design.boards[\"Main.dc.html\"].el.querySelector(\"iframe\").getBoundingClientRect();"
        " return [r.left + r.width * 0.25, r.top + r.height * 0.35] })()'); await api.mouse(q[0], q[1]); await api.sleep(900)\n")
# the Properties card, closed until its button is pressed
OPEN_CARD = ("await api.frame('document.getElementById(\"dc-panel\").hidden && [...document.querySelectorAll(\"#dc-bar button\")]"
             ".find(b => /^(Properties|Tulajdonságok)$/.test(b.getAttribute(\"aria-label\"))).click()'); await api.sleep(500)\n")
# where every head-row control is, whether it is the topmost thing at its centre
HEAD = ("[...document.querySelectorAll('.dc-fhead button')].map(b => { const r = b.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);"
        " return [b.getAttribute('aria-label') || b.textContent.trim(), !!t && b.contains(t), b.disabled] })")


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class PageTests(unittest.TestCase):
    """Round 4: an opened artboard sat under the canvas's pills (Back, its title and Previous / Next covered);
    at 400 px a pick wrapped "Ask Hermes" on two lines, the breadcrumb lay under the drawing tools and the panel
    (its close named "Properties") covered the canvas."""

    @classmethod
    def setUpClass(cls):
        cls.host = B.Host()
        cls.aid = store.publish(path=str(ROOT / "examples" / "design"), title="Lumen", type="design")["id"]

    @classmethod
    def tearDownClass(cls):
        cls.host.close()

    def run_page(self, body, w=1000):
        r = B.drive(f"await api.size({w}, 760); await api.go({json.dumps(self.host.url(self.aid))}, 800); {READY}\n await api.sleep(1500)\n" + body)
        self.assertIsNone(r.get("err"), r)
        return r["out"]

    def test_an_opened_artboard_has_its_own_head_row(self):
        for w in (400, 1000):
            out = self.run_page(f"""
              await api.frame('__design.openFocus("Main.dc.html")'); await api.sleep(1200)
              return {{ head: await api.frame({json.dumps(HEAD)}),
                       pills: await api.frame('[...document.querySelectorAll(".dc-crumbs, .dc-tools")].filter(x => x.getClientRects().length).length'),
                       tools: await api.frame('document.querySelector(".dc-pill-b").getClientRects().length'),
                       back: await (async () => {{ await api.frame('document.querySelector(".dc-fhead button").click()'); await api.sleep(300); return api.frame('[...document.querySelectorAll("#dc-bar .dc-rowend button")].length') }})() }}
            """, w=w)
            self.assertEqual(len(out["head"]), 8, out)  # Back, the artboard switcher, full screen, Fit, Fill, Tweaks, Comment and its menu
            self.assertTrue(all(b[1] for b in out["head"]), out)  # nothing over any of them
            self.assertEqual((out["pills"], out["tools"]), (0, 1), w)  # the selection's chrome is away, the drawing tools stay
            self.assertEqual(out["back"], 3, out)  # Properties and Comment are in the canvas's row again

    def test_the_row_over_the_canvas_has_the_page_play_properties_and_comment(self):
        out = self.run_page("""
          const row = await api.frame('[...document.querySelectorAll("#dc-bar button")].filter(b => b.getClientRects().length).map(b => (b.getAttribute("aria-label") || b.title) + "|" + b.textContent.trim())')
          const said = (await api.top('window.__ops.filter(o => o.op === "chrome").map(o => o.args)'))
          await api.top('window.__post("view-command", { id: "zoom-100" })'); await api.sleep(500)
          await api.frame('document.querySelectorAll("#dc-bar .dc-caretonly")[0].click()'); await api.sleep(200)
          const boards = await api.frame('[...document.querySelectorAll(".kit-menu button")].map(b => [b.querySelector(".kit-ml").textContent, (b.querySelector(".kit-mk") || {}).textContent])')
          await api.frame('document.querySelector(".kit-menu").close()')
          return { row, boards, exports: said.filter(a => a.exports).map(a => a.exports.map(e => e.id)), view: said.filter(a => a.view).map(a => a.view.map(e => e.id))[0], z: await api.frame('__design.state().z'),
                   last: await api.frame('[...document.querySelectorAll(".dc-pill-b button")].pop().getAttribute("aria-label")') }
        """, w=1400)
        self.assertEqual(len(out["row"]), 6, out)  # the page; Play and its menu, Properties, Comment and its menu
        self.assertRegex(out["row"][0], r"\|(Page 1|1\. oldal)$")
        self.assertIn(["Landing page", "Ctrl+Enter"], out["boards"], out)
        self.assertEqual(out["exports"], [["png", "pdf", "pdf-all", "html", "zip"]], out)
        self.assertTrue({"zoom-in", "zoom-out", "fit", "guides"} <= set(out["view"]), out)
        self.assertEqual(out["z"], 1, out)  # a command of the title menu is done here
        self.assertIn(out["last"], ("Ask Hermes", "Kérdezd a Hermest"))

    def test_a_pick_in_a_narrow_window(self):
        out = self.run_page(PICK + """
          const tools = await api.frame('(() => { const t = document.querySelector(".dc-tools"), r = t.getBoundingClientRect(); return [r.left >= 0, r.right <= innerWidth, Math.max(...[...t.querySelectorAll("button")].map(b => b.getBoundingClientRect().height))] })()')
          const crumbs = await api.frame('document.querySelector(".dc-crumbs").getBoundingClientRect().bottom <= document.querySelector(".dc-pill-b").getBoundingClientRect().top')
          const panel = await api.frame('document.getElementById("dc-panel").hidden')
          await api.frame('[...document.querySelectorAll("#dc-bar button")].find(b => /Properties|Tulajdonságok/.test(b.getAttribute("aria-label"))).click()'); await api.sleep(500)
          const sheet = await api.frame('[document.getElementById("dc-panel").hidden, [...document.querySelectorAll("#dc-panel .dc-tabs button")].pop().getAttribute("aria-label"), document.querySelector(".dc-tools").getClientRects().length, (() => { const p = document.getElementById("dc-panel").getBoundingClientRect(); return ["#dc-bar", ".dc-pill-b"].every(s => { const r = document.querySelector(s).getBoundingClientRect(); return r.height > 0 && (r.bottom <= p.top || r.top >= p.bottom || r.right <= p.left) }) })()]')
          await api.frame('[...document.querySelectorAll("#dc-panel .dc-tabs button")].pop().click()'); await api.sleep(400)
          return { tools, crumbs, panel, sheet, after: await api.frame('[document.getElementById("dc-panel").hidden, document.querySelector(".dc-tools").getClientRects().length > 0]') }
        """, w=400)
        self.assertEqual(out["tools"][:2], [True, True], out)
        self.assertLessEqual(out["tools"][2], 32, out)  # one line: no word wrapped
        self.assertTrue(out["crumbs"], out)
        self.assertTrue(out["panel"], out)  # a pick opens no sheet over the canvas
        self.assertEqual(out["sheet"][0], False)
        self.assertIn(out["sheet"][1], ("Close", "Bezárás"))
        self.assertEqual(out["sheet"][2], 0)  # the element toolbar steps aside under the sheet
        self.assertTrue(out["sheet"][3], out)  # the top and bottom pills stay in view, clear of it (D-6)
        self.assertEqual(out["after"], [True, True])

    def test_an_artboard_moved_just_before_the_frame_goes_is_saved_once(self):
        # Round 7h: Hermes takes the frame away under 1.2 s after the move: the frame gets pagehide, never
        # beforeunload, so the move waiting for its pause was lost.
        aid = store.publish(path=str(ROOT / "examples" / "design"), title="Moved", type="design")["id"]
        r = B.drive(f"await api.size(1000, 760); await api.go({json.dumps(self.host.url(aid))}, 800); {READY}\n"
                    "await api.sleep(1500)\n"
                    "const at = await api.frame('(() => { const b = document.querySelector(\".dc-board[data-path=\\\\\"Main.dc.html\\\\\"] .dc-name\").getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2] })()')\n"
                    "await api.drag(at[0], at[1], at[0] + 60, at[1]); await api.sleep(400)\n"
                    "const x = await api.frame('__design.canvas().boards[\"Main.dc.html\"].x')\n"
                    "await api.top('document.getElementById(\"f\").remove()'); await api.sleep(2500)\n"
                    "return { x, saves: await api.top('window.__ops.filter(o => o.op === \"save\").map(o => JSON.parse(o.args.files[\"canvas.json\"]).boards[\"Main.dc.html\"].x)') }")
        self.assertIsNone(r.get("err"), r)
        self.assertNotEqual(r["out"]["x"], 0)
        self.assertEqual(r["out"]["saves"], [r["out"]["x"]])
        self.assertEqual(len(store.get_meta(aid)["versions"]), 2)
        saved = json.loads(render.content_json(store.version_dir(aid))["canvas.json"])
        self.assertEqual(saved["boards"]["Main.dc.html"]["x"], r["out"]["x"])

    def test_an_empty_canvas_offers_first_artboard_sizes(self):
        aid = store.publish(title="Empty", type="design", files={"canvas.json": {"v": 3, "boards": {}, "order": []}})["id"]
        r = B.drive(f"await api.size(1000, 760); await api.go({json.dumps(self.host.url(aid))}, 800); {READY}\n"
                    "await api.sleep(800)\n"
                    "const offered = await api.frame('[document.querySelector(\".dc-first\").hidden, document.querySelectorAll(\".dc-firstitem\").length]')\n"
                    "await api.frame('document.querySelectorAll(\".dc-firstitem\")[1].click()'); await api.sleep(600)\n"
                    "const after = await api.frame('[document.querySelector(\".dc-first\").hidden, Object.values(__design.canvas().boards).map(b => [b.w, b.h])]')\n"
                    "return { offered, after }")
        self.assertIsNone(r.get("err"), r)
        self.assertEqual(r["out"]["offered"], [False, 5])
        self.assertEqual(r["out"]["after"], [True, [[390, 844]]])  # Phone

    def run_fresh(self, body, w=1000):
        """run_page on a canvas of its own: the body changes it."""
        aid = store.publish(path=str(ROOT / "examples" / "design"), title="Edited", type="design")["id"]
        r = B.drive(f"await api.size({w}, 760); await api.go({json.dumps(self.host.url(aid))}, 800); {READY}\n await api.sleep(1500)\n" + body)
        self.assertIsNone(r.get("err"), r)
        return r["out"]

    def test_an_artboards_name_has_a_menu_and_f2_renames_it_in_place(self):
        out = self.run_fresh("""
          await api.frame('__design.boards["Main.dc.html"].strip.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }))'); await api.sleep(300)
          const items = await api.frame('[...document.querySelectorAll(".kit-menu button")].map(b => b.querySelector(".kit-ml").textContent)')
          await api.frame('document.querySelector(".kit-menu").close()')
          await api.frame('__design.boards["Main.dc.html"].strip.focus()')
          await api.key("F2", "F2", 113); await api.sleep(200)
          const editing = await api.frame('document.activeElement.classList.contains("dc-name") && document.activeElement.isContentEditable')
          await api.type("Landing"); await api.press("Enter", "Enter", 13, "\\r"); await api.sleep(300)
          return { items, editing, title: await api.frame('__design.canvas().boards["Main.dc.html"].title') }
        """)
        self.assertTrue(any(x.startswith(("Rename", "Átnevezés")) for x in out["items"]), out)
        self.assertTrue({"Duplicate", "Delete"} <= set(out["items"]) or {"Duplikálás", "Törlés"} <= set(out["items"]), out)
        self.assertTrue(out["editing"], out)
        self.assertEqual(out["title"], "Landing")

    def test_deleting_an_artboard_asks_saves_its_file_away_and_undoes(self):
        out = self.run_fresh("""
          const del = 'Array.from(document.querySelectorAll(".kit-menu button")).find(b => /^(Delete|Törlés)$/.test(b.querySelector(".kit-ml").textContent)).click()'
          await api.frame('__design.boards["Poster.dc.html"].strip.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }))'); await api.sleep(300)
          await api.frame(del); await api.sleep(300)
          const asked = await api.frame('[!!document.querySelector(".kit-menu .kit-hint"), document.activeElement.textContent.trim()]')
          await api.frame(del); await api.sleep(2000)
          const gone = await api.frame('["Poster.dc.html" in __design.cur, !!__design.boards["Poster.dc.html"], "Poster.dc.html" in __design.canvas().boards]')
          const saved = await api.top('window.__ops.filter(o => o.op === "save").map(o => o.args.files["Poster.dc.html"])')
          await api.frame('__design.undo()'); await api.sleep(600)
          return { asked, gone, saved, back: await api.frame('[!!__design.boards["Poster.dc.html"], "Poster.dc.html" in __design.canvas().boards]') }
        """)
        self.assertTrue(out["asked"][0], out)
        self.assertIn(out["asked"][1], ("Cancel", "Mégse"))  # the destructive choice is not the one in focus
        self.assertEqual(out["gone"], [False, False, False])
        self.assertIn(None, out["saved"])  # the file goes with the save
        self.assertEqual(out["back"], [True, True])

    def test_a_duplicated_artboard_lands_clear_of_its_neighbours(self):
        out = self.run_fresh("""
          await api.frame('__design.duplicateBoard("Order.dc.html")'); await api.sleep(400)
          return await api.frame('(() => { const c = __design.canvas(); return Object.keys(c.boards).map(p => [p, c.boards[p].x, c.boards[p].y, c.boards[p].w, c.boards[p].h]) })()')
        """)
        copy = next(b for b in out if b[0] == "Order-2.dc.html")
        self.assertEqual(copy[1:], [3476, 0, 390, 844])  # Checkout, Poster and Tag sit to Order's right: past them, 80 px on
        for other in out:
            if other[0] != copy[0]:
                apart = copy[1] >= other[1] + other[3] + 80 or other[1] >= copy[1] + copy[3] + 80
                self.assertTrue(apart, (copy, other))

    def test_select_all_takes_the_pages_artboards_together(self):
        out = self.run_page("""
          const at = () => api.frame('Object.values(__design.canvas().boards).map(b => b.x)'), out = {}
          await api.frame('document.getElementById("dc-view").dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 40, clientY: 640 }))'); await api.sleep(300)
          await api.frame('[...document.querySelectorAll(".kit-menu button")].find(b => /^(Select all|Összes kijelölése)/.test(b.textContent)).click()'); await api.sleep(300)
          out.boxes = await api.frame('document.querySelectorAll(".dc-selbox.is-board").length')
          const before = await at(); await api.key('ArrowRight', 'ArrowRight', 39); await api.sleep(300); out.moved = (await at()).map((x, i) => x - before[i])
          await api.key('Delete', 'Delete', 46); await api.sleep(500); out.left = (await at()).length
          await api.key('z', 'KeyZ', 90, 2); await api.sleep(1000); out.back = (await at()).length; out.were = before.length
          return out
        """)
        self.assertGreater(out["were"], 1)
        self.assertEqual((out["boxes"], out["moved"], out["left"], out["back"]), (out["were"], [1] * out["were"], 0, out["were"]), out)

    def test_the_host_edit_menu_undoes_wherever_the_focus_is(self):
        out = self.run_fresh(OPEN_CARD + """
          const chrome = await api.top('window.__ops.filter(o => o.op === "chrome" && o.args.edit).map(o => [o.args.edit, o.args.shortcuts.some(s => s.keys === "F2")])')
          const before = await api.frame('Object.keys(__design.cur).length')
          await api.frame('__design.duplicateBoard("Main.dc.html")'); await api.sleep(400)
          const copied = await api.frame('Object.keys(__design.cur).length')
          const field = await api.frame('(() => { const i = document.querySelector("#dc-panel input[type=text]"); i.focus(); return document.activeElement === i })()')
          await api.frame('document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "z", code: "KeyZ", ctrlKey: true, bubbles: true, cancelable: true }))'); await api.sleep(400)
          return { chrome, field, added: copied - before, undone: await api.frame('Object.keys(__design.cur).length') - before }
        """)
        self.assertEqual(out["chrome"], [[["undo", "redo", "find"], True]], out)
        self.assertTrue(out["field"], out)
        self.assertEqual([out["added"], out["undone"]], [1, 0])

    def test_the_properties_panel_sets_opacity_border_shadow_and_type(self):
        out = self.run_fresh(PICK + OPEN_CARD + """
          const labels = await api.frame('Array.from(document.querySelectorAll("#dc-panel .dc-row > span:first-child, #dc-panel .dc-sec h3, #dc-panel .dc-field input")).map(s => s.textContent || s.getAttribute("aria-label"))')
          await api.frame('(() => { const r = Array.from(document.querySelectorAll("#dc-panel .dc-row")).find(r => /^(Opacity|Átlátszatlanság)$/.test(r.firstChild.textContent)); const i = r.querySelector("input"); i.value = "50"; i.dispatchEvent(new Event("change")) })()'); await api.sleep(500)
          return { labels, style: await api.frame('(() => { const s = __design.state().sel; return __design.files[s.path].nodes[s.tids[0]].getAttribute("style") })()') }
        """)
        for en, hu in (("Opacity", "Átlátszatlanság"), ("Border", "Szegély"), ("Effects", "Effektek"), ("Font", "Betűtípus"),
                       ("Line height", "Sormagasság"), ("Letter spacing", "Betűköz"), ("Margin", "Külső margó")):
            self.assertTrue(en in out["labels"] or hu in out["labels"], (en, out))
        self.assertIn("opacity: 0.5", out["style"])  # the field reads per cent

    def test_k_pressed_on_an_artboard_opens_scale_without_typing_its_letter(self):
        out = self.run_fresh("""
          const q = await api.frame('(() => { const r = __design.boards["Main.dc.html"].el.querySelector("iframe").getBoundingClientRect(); return [r.left + r.width * 0.25, r.top + r.height * 0.2] })()')
          await api.mouse(q[0], q[1]); await api.sleep(900); await api.press("k", "KeyK", 75, "k"); await api.sleep(500)
          return await api.frame('(i => i && i.value)(document.querySelector(".dc-pop input"))')
        """, w=1400)
        self.assertEqual(out, "100%")

    def test_the_toolbars_border_popover_has_its_fields(self):
        out = self.run_fresh("""
          await api.frame('(() => { const f = __design.files["Main.dc.html"]; __design.select("Main.dc.html", [f.tpl.querySelector("header").__dcTid]) })()'); await api.sleep(900)
          await api.frame('(b => b && b.click())([...document.querySelectorAll("#dc-panel .dc-tabs button")].pop())'); await api.sleep(400)
          await api.frame('[...document.querySelectorAll(".dc-tools button")].find(b => /^(Border|Szegély)$/.test(b.getAttribute("aria-label"))).click()'); await api.sleep(400)
          return await api.frame('document.querySelectorAll(".dc-pop .dc-row").length')
        """, w=1400)
        self.assertGreaterEqual(out, 1)

    def test_the_properties_card_shows_the_sections_of_each_kind(self):
        out = self.run_fresh(OPEN_CARD + """
          const sel = async q => { await api.frame('(() => { const f = __design.files["Main.dc.html"]; __design.select("Main.dc.html", [...f.tpl.querySelectorAll(' + JSON.stringify(q) + ')].slice(0, 2).map(n => n.__dcTid)) })()'); await api.sleep(900) }
          const card = 'document.getElementById("dc-panel")'
          const read = () => api.frame('(() => { const p = ' + card + ', r = p.getBoundingClientRect(), v = document.getElementById("dc-view").getBoundingClientRect(); return { secs: [...p.querySelectorAll(".dc-sec h3")].map(h => h.textContent), tree: p.querySelectorAll(".dc-tree [role=treeitem]").length, aligns: p.querySelectorAll(".dc-aligns button").length, floats: getComputedStyle(p).position === "absolute" && Math.round(r.width) === 334 && r.right <= v.right, mixed: [...p.querySelectorAll("input")].some(i => /^(Mixed|Vegyes)$/.test(i.placeholder)) } })()')
          await sel("h1"); const text = await read()
          await sel("header"); const box = await read()
          await sel("section p"); const multi = await read()
          await api.frame('__design.select(null, [])'); await api.sleep(600)
          const empty = await api.frame('(() => { const p = ' + card + '; return p.hidden ? null : (p.querySelector(".dc-pnote b") || {}).textContent })()')
          return { text, box, multi, empty }
        """, w=1400)
        # sections in the reference's order, by kind (en or hu, as the test browser's language)
        self.assertIn(out["text"]["secs"][:2], (["Text", "Size"], ["Szöveg", "Méret"]), out)
        self.assertTrue(out["text"]["floats"] and out["text"]["tree"] > 3 and out["text"]["aligns"] >= 6, out)
        self.assertIn(out["box"]["secs"], (["Size", "Layout", "Appearance", "Effects", "Export", "Advanced"],
                                           ["Méret", "Elrendezés", "Kinézet", "Effektek", "Exportálás", "Haladó"]), out)
        self.assertTrue(out["multi"]["mixed"], out)  # two paragraphs of different sizes read "Mixed"
        self.assertIn(out["empty"], ("Nothing selected", "Nincs kijelölés"), out)

    def test_the_colour_popover_picks_a_swatch_or_a_custom_colour(self):
        out = self.run_fresh(OPEN_CARD + """
          await api.frame('(() => { const f = __design.files["Main.dc.html"]; __design.select("Main.dc.html", [f.tpl.querySelector("h1").__dcTid]) })()'); await api.sleep(900)
          const style = () => api.frame('(() => { const s = __design.state().sel; return __design.files[s.path].nodes[s.tids[0]].getAttribute("style") })()')
          const row = '[...document.querySelectorAll("#dc-panel .dc-row")].find(r => /^(Color|Szín)$/.test(r.firstChild.textContent))'
          await api.frame(row + '.querySelector(".dc-colorbtn").click()'); await api.sleep(300)
          const tabs = await api.frame('[...document.querySelectorAll(".dc-colorpop [role=tab]")].map(b => b.textContent)')
          await api.frame('[...document.querySelectorAll(".dc-colorpop .dc-swi")].find(b => /#7A3E12/i.test(b.getAttribute("aria-label"))).click()'); await api.sleep(700)
          const swatch = await style()
          await api.frame(row + '.querySelector(".dc-colorbtn").click()'); await api.sleep(300)
          await api.frame('document.querySelectorAll(".dc-colorpop [role=tab]")[1].click()'); await api.sleep(200)
          const custom = await api.frame('[!!document.querySelector(".dc-colorpop .kit-cp-sv"), (document.querySelector(".dc-colorpop .dc-contrast-l") || {}).textContent]')
          await api.frame('(() => { const i = document.querySelector(".dc-colorpop .kit-cp-hex"); i.value = "#336699"; i.dispatchEvent(new Event("input", { bubbles: true })) })()'); await api.sleep(700)
          const typed = await style()
          await api.frame('document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))'); await api.sleep(200)
          return { tabs, swatch, custom, typed, closed: await api.frame('!document.querySelector(".dc-colorpop") && document.activeElement.classList.contains("dc-colorbtn")') }
        """, w=1400)
        self.assertIn(out["tabs"], (["Colors", "Custom"], ["Színek", "Egyéni"]), out)
        self.assertIn("color: #7a3e12", out["swatch"].lower(), out)
        self.assertTrue(out["custom"][0] and ":1" in out["custom"][1], out)  # its contrast on the heading's ground
        self.assertIn("color: #336699", out["typed"], out)
        self.assertTrue(out["closed"], out)

    def test_an_elements_menu_copies_and_pastes_in_the_page(self):
        out = self.run_fresh(PICK + """
          const menu = 'document.body.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }))'
          const pick = re => 'Array.from(document.querySelectorAll(".kit-menu button")).find(b => /^(' + re + ')/.test(b.textContent.trim())).click()'
          const n0 = await api.frame('__design.files["Main.dc.html"].nodes.length')
          await api.frame(menu); await api.sleep(300)
          const items = await api.frame('Array.from(document.querySelectorAll(".kit-menu button")).map(b => [b.querySelector(".kit-ml").textContent, b.disabled])')
          const focused = await api.frame('!!document.activeElement.closest(".kit-menu")')
          await api.frame(pick("Copy|Másolás")); await api.sleep(200)
          await api.frame(menu); await api.sleep(300)
          await api.frame(pick("Paste|Beillesztés")); await api.sleep(600)
          return { items, focused, grew: await api.frame('__design.files["Main.dc.html"].nodes.length') - n0 }
        """)
        self.assertIn(out["items"].pop(0)[0], ("Edit text", "Szöveg szerkesztése"))
        names = [x[0] for x in out["items"]]
        self.assertTrue(names[:3] in (["Cut", "Copy", "Paste"], ["Kivágás", "Másolás", "Beillesztés"]), out)
        self.assertTrue(out["items"][2][1], out)  # nothing copied yet: Paste is off
        self.assertTrue(out["focused"], out)
        self.assertGreater(out["grew"], 0)

    def test_the_design_exports_its_files_as_a_zip(self):
        out = self.run_fresh("""
          await api.frame('__design.exportZip()'); await api.sleep(2500)
          return await api.top('window.__ops.filter(o => o.op === "download").map(o => [o.args.name, o.args.type])')
        """)
        self.assertEqual(len(out), 1, out)
        self.assertTrue(out[0][0].endswith(".zip") and out[0][1] == "application/zip", out)

    def test_shift_g_hides_and_shows_the_layout_guides(self):
        out = self.run_page("""
          const shown = () => api.frame('getComputedStyle(document.querySelector(".dc-guides")).display !== "none"')
          const shiftG = 'document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "G", code: "KeyG", shiftKey: true, bubbles: true }))'
          const before = await shown()
          await api.frame(shiftG); await api.sleep(200)
          const hidden = await shown()
          await api.frame(shiftG); await api.sleep(200)
          return [before, hidden, await shown()]
        """)
        self.assertEqual(out, [True, False, True])

    def test_replace_all_skips_locked_text_and_undoes_in_one_step(self):
        out = self.run_fresh("""
          const word = await api.frame('__design.files["Main.dc.html"].tpl.querySelector("h1").textContent.trim().split(/\\\\s+/)[0]')
          await api.frame('(() => { const f = __design.files["Main.dc.html"]; f.tpl.querySelector("h1").setAttribute("data-dc-locked", "true") })()')
          await api.frame('document.dispatchEvent(new KeyboardEvent("keydown", { key: "h", code: "KeyH", ctrlKey: true, bubbles: true, cancelable: true }))'); await api.sleep(200)
          const fill = (i, v) => api.frame('(() => { const x = document.querySelectorAll(".dc-find input")[' + i + ']; x.value = ' + JSON.stringify(v) + '; x.dispatchEvent(new Event("input")) })()')
          await fill(0, word); await fill(1, "QQ"); await api.sleep(600)
          const found = await api.frame('[document.querySelector(".dc-findn").textContent, document.querySelectorAll(".dc-found").length]')
          await api.frame('[...document.querySelectorAll(".dc-find button")].pop().click()'); await api.sleep(600)
          const text = () => api.frame('Object.keys(__design.files).map(p => __design.files[p].tpl.textContent).join(" ")')
          const replaced = await text()
          await api.frame('__design.undo()'); await api.sleep(500)
          return { word, found, replaced, undone: await text() }
        """)
        self.assertRegex(out["found"][0], r"^1/\d+ · 1 (locked|zárolt)$", out)  # the locked match counts and is said (R2-7)
        self.assertIn(out["word"], out["replaced"])  # the locked heading keeps its word
        self.assertIn("QQ", out["replaced"])
        self.assertNotIn("QQ", out["undone"])  # one undo step takes every replacement back

    def test_c_comments_esc_closes_the_box_and_play_asks_for_full_screen(self):
        out = self.run_fresh("""
          const events = () => api.top('window.__events.map(e => e.event)')
          await api.frame('document.dispatchEvent(new KeyboardEvent("keydown", { key: "c", code: "KeyC", bubbles: true, cancelable: true }))'); await api.sleep(300)
          const c = (await events()).includes("pick-start")
          await api.top('window.__post("comment-open", { on: true })'); await api.sleep(200)
          await api.frame('window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }))'); await api.sleep(300)
          const esc = (await events()).includes("press-out")
          await api.top('window.__post("comment-open", { on: false })')
          await api.frame('__design.openFocus("Main.dc.html")'); await api.sleep(1200)
          await api.frame('[...document.querySelectorAll(".dc-fhead button")].find(b => /^(Full screen|Teljes képernyő)$/.test(b.getAttribute("aria-label"))).click()'); await api.sleep(400)
          return { c, esc, present: await api.top('window.__ops.filter(o => o.op === "present").map(o => o.args.on)') }
        """)
        self.assertTrue(out["c"], out)  # C: the host's comment mode (D-1)
        self.assertTrue(out["esc"], out)  # Esc closes the new comment's box, a popover (D-2)
        self.assertEqual(out["present"], [True], out)  # the host's full screen, never the frame's own (R2-2)

    def test_a_locked_element_is_selected_never_moved_and_fit_to_content_sizes_its_artboard(self):
        out = self.run_fresh("""
          const text = () => api.frame('__design.cur["Main.dc.html"]')
          await api.frame('(() => { const f = __design.files["Main.dc.html"]; __design.select("Main.dc.html", [f.tpl.querySelector("h1").__dcTid]) })()'); await api.sleep(700)
          const above = await api.frame('(() => { const t = document.querySelector(".dc-tools").getBoundingClientRect(), s = document.querySelector(".dc-selbox").getBoundingClientRect(); return t.height > 0 && (t.bottom <= s.top + 1 || t.left >= s.right - 1 || t.right <= s.left + 1) })()')
          await api.frame('document.dispatchEvent(new KeyboardEvent("keydown", { key: "l", code: "KeyL", ctrlKey: true, bubbles: true, cancelable: true }))'); await api.sleep(600)
          const locked = await text()
          await api.frame('document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", code: "ArrowDown", bubbles: true, cancelable: true }))'); await api.sleep(500)
          const after = await text()
          const lockState = await api.frame('[document.querySelectorAll(".dc-handle").length, [...document.querySelectorAll(".dc-tools button")].some(b => /^(Unlock|Feloldás)$/.test(b.getAttribute("aria-label")))]')
          await api.frame('(() => { const f = __design.files["Main.dc.html"]; __design.select("Main.dc.html", [...f.tpl.querySelectorAll("h1, p")].slice(0, 2).map(n => n.__dcTid)) })()'); await api.sleep(700)
          const groupBox = await api.frame('document.querySelectorAll(".dc-selbox.is-group").length')
          await api.frame('__design.selectBoard("Main.dc.html")'); await api.sleep(300)
          const h0 = await api.frame('__design.canvas().boards["Main.dc.html"].h')
          await api.frame('[...document.querySelectorAll("#dc-bar button")].find(b => /^(Properties|Tulajdonságok)$/.test(b.getAttribute("aria-label"))).click()'); await api.sleep(400)
          await api.frame('document.querySelector("#dc-panel [aria-label=More], #dc-panel [aria-label=Továbbiak]").click()'); await api.sleep(200)
          await api.frame('[...document.querySelectorAll(".kit-menu button")].find(b => /^(Fit to content|Igazítás a tartalomhoz)$/.test(b.querySelector(".kit-ml").textContent)).click()'); await api.sleep(800)
          return { above, kept: locked.includes("data-dc-locked") && after === locked, lockState, groupBox, h: [h0, await api.frame('__design.canvas().boards["Main.dc.html"].h')] }
        """)
        self.assertTrue(out["above"], out)  # a heading at its artboard's top: its toolbar above or beside it, never over the next block (D-3)
        self.assertTrue(out["kept"], out)  # an arrow key moves no locked element (D-4)
        self.assertEqual(out["lockState"], [0, True], out)  # no size handles; its toolbar says Unlock
        self.assertEqual(out["groupBox"], 1, out)  # several selected: one box round them (D-7)
        self.assertGreater(out["h"][1], 0, out)
        self.assertNotEqual(out["h"][1], out["h"][0], out)  # Fit to content changed the height (R2-1)

    def test_an_artboard_submenu_flies_out_beside_its_item_and_a_guide_row_stays_one_line(self):
        out = self.run_fresh("""
          await api.frame('__design.boards["Main.dc.html"].strip.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }))'); await api.sleep(300)
          const fly = await api.frame(`(() => {
            const item = [...document.querySelectorAll(".kit-menu button")].find(b => /^(Move|Áthelyezés)$/.test(b.querySelector(".kit-ml").textContent))
            const r = item.getBoundingClientRect(); item.click()
            const m = document.querySelector(".kit-menu.is-sub").getBoundingClientRect(), parentStays = document.querySelectorAll(".kit-menu").length === 2 && item.getAttribute("aria-expanded") === "true"
            return { beside: parentStays && m.left >= r.right - 8 && Math.abs(m.top - r.top) <= 12, keys: [...document.querySelectorAll(".kit-menu.is-sub .kit-mk")].map(k => k.textContent) }
          })()`)
          await api.frame('document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))'); await api.sleep(200)  // Esc closes the submenu, then the menu
          await api.frame('__design.selectBoard("Tag.dc.html")'); await api.sleep(300)
          await api.frame('document.getElementById("dc-panel").hidden && [...document.querySelectorAll("#dc-bar button")].find(b => /^(Properties|Tulajdonságok)$/.test(b.getAttribute("aria-label"))).click()'); await api.sleep(400)
          await api.frame('[...document.querySelectorAll("#dc-panel button")].find(b => /^(Add a layout guide|Segédvonal hozzáadása)$/.test(b.getAttribute("aria-label"))).click()'); await api.sleep(200)
          await api.frame('document.querySelector(".kit-menu button").click()'); await api.sleep(400)
          const rowH = await api.frame('document.querySelector("#dc-panel .dc-dd[aria-haspopup=dialog]").getBoundingClientRect().height')
          await api.frame('document.querySelector("#dc-panel .dc-dd[aria-haspopup=dialog]").click()'); await api.sleep(300)
          const color = await api.frame('[...document.querySelectorAll(".dc-pop .dc-row")].find(r => /^(Color|Szín)$/.test(r.firstChild.textContent)).textContent')
          return { fly, rowH, color }
        """)
        self.assertTrue(out["fly"]["beside"], out)  # Move opens beside its item, as the element menu's do (R2-4)
        self.assertEqual(out["fly"]["keys"], ["]", "["], out)  # its shortcuts muted at the right, never "(])"
        self.assertLessEqual(out["rowH"], 30, out)  # "Columns · 12 · Stretch" on one line (R2-5)
        self.assertIn("FF00001A", out["color"].upper(), out)  # the default colour the row's swatch shows, never "None"

    def test_pages_are_renamed_reordered_and_deleted_with_their_artboards(self):
        out = self.run_fresh("""
          const pages = () => api.frame('(__design.canvas().pages || []).map(p => p.name)')
          const pick = re => api.frame('[...document.querySelectorAll(".kit-menu button")].find(b => /^(' + re + ')$/.test(b.textContent.trim())).click()')
          const open = () => api.frame('document.querySelector("#dc-bar .dc-page").click()')
          await open(); await api.sleep(200); await pick("New page|Új oldal"); await api.sleep(500)
          await open(); await api.sleep(200); await pick("Rename…|Átnevezés…"); await api.sleep(200)
          await api.frame('(() => { const i = document.querySelector(".dc-pop input"); i.value = "Mobile"; i.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })) })()'); await api.sleep(300)
          const renamed = await pages()
          await open(); await api.sleep(200); await pick("Move up|Feljebb"); await api.sleep(300)
          const moved = await pages()
          const boards = () => api.frame('Object.keys(__design.boards).length')
          const before = await boards()
          await open(); await api.sleep(200); await pick("Delete page…|Oldal törlése…"); await api.sleep(200)
          const asked = await api.frame('document.activeElement.textContent.trim()')
          await pick("Delete page|Oldal törlése"); await api.sleep(500)
          return { renamed, moved, asked, left: await pages(), boards: [before, await boards()] }
        """)
        self.assertEqual(out["renamed"][1], "Mobile", out)
        self.assertEqual(out["moved"][0], "Mobile", out)
        self.assertIn(out["asked"], ("Cancel", "Mégse"))
        self.assertEqual(len(out["left"]), 1, out)
        self.assertEqual(out["boards"][0], out["boards"][1])  # the new page had no artboards: the others stay


GUARDED = DC.replace('<div style="padding: 8px">Hi</div>',
                     '<div style="position: relative; width: 400px; height: 300px"><h1 style="position: absolute; left: 20px; top: 20px; margin: 0; width: 120px; font-size: 20px">Kept</h1>'
                     '<p style="position: absolute; left: 200px; top: 100px; margin: 0; width: 60px; height: 40px; background-color: #ff0000">Box</p></div>')


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class EditGuardTests(unittest.TestCase):
    """Live round 6: a locked element's words could be edited, a drag released outside the frame never ended, arrows and
    typed offsets lost an element, a comment's mark lay over the Properties card, Esc lost a popover's focus."""

    @classmethod
    def setUpClass(cls):
        cls.host = B.Host()

    @classmethod
    def tearDownClass(cls):
        cls.host.close()

    def run_guarded(self, body, artboard=GUARDED):
        aid = store.publish(title="Guarded", type="design", files={
            "canvas.json": {"v": 3, "boards": {"Main.dc.html": {"x": 0, "y": 0, "w": 400, "h": 300}}, "order": ["Main.dc.html"]},
            "Main.dc.html": artboard})["id"]
        r = B.drive(f"await api.size(1300, 760); await api.go({json.dumps(self.host.url(aid))}, 800); {READY}\n await api.sleep(1200)\n" + """
          const text = () => api.frame('__design.cur["Main.dc.html"]')
          const key = (k, mods) => api.frame('document.dispatchEvent(new KeyboardEvent("keydown", Object.assign({ key: ' + JSON.stringify(k) + ', bubbles: true, cancelable: true }, ' + JSON.stringify(mods || {}) + ')))')
          const pick = async tag => { await api.frame('__design.select("Main.dc.html", [__design.files["Main.dc.html"].tpl.querySelector("' + tag + '").__dcTid])'); await api.sleep(500) }
          // where the artboard's x, y (its px) is in the window
          const at = (x, y) => api.frame('(() => { const f = __design.boards["Main.dc.html"].frame.iframe, r = f.getBoundingClientRect(), k = r.width / f.offsetWidth; return [r.left + ' + x + ' * k, r.top + ' + y + ' * k] })()')
          const styleOf = (tag, prop) => api.frame('__design.files["Main.dc.html"].tpl.querySelector("' + tag + '").style.getPropertyValue("' + prop + '")')
          const closeCard = async () => { await api.frame('document.getElementById("dc-panel").hidden || [...document.querySelectorAll("#dc-panel .dc-tabs button")].pop().click()'); await api.sleep(400) }
          const openCard = async () => { await api.frame('document.getElementById("dc-panel").hidden && [...document.querySelectorAll("#dc-bar button")].find(b => /^(Properties|Tulajdonságok)$/.test(b.getAttribute("aria-label"))).click()'); await api.sleep(500) }
        """ + body)
        self.assertIsNone(r.get("err"), r)
        return r["out"]

    def test_a_long_text_is_kept_whole_and_a_paste_over_the_limit_is_refused_whole(self):
        # the artboard's own script pastes what the test posts to it: the frame is not reachable from outside
        paste = """class Component extends DCLogic { renderVals() { return {}; }
          componentDidMount() { window.addEventListener("message", function (e) { if (!e.data || !e.data.pasteLength) return;
            var data = new DataTransfer(); data.setData("text/plain", "x".repeat(e.data.pasteLength));
            document.activeElement.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true })); }); } }"""
        guarded = GUARDED.replace("class Component extends DCLogic { renderVals() { return {}; } }", paste)
        self.assertIn("pasteLength", guarded)
        out = self.run_guarded("""
          const paste = n => api.frame('__design.boards["Main.dc.html"].frame.iframe.contentWindow.postMessage({ pasteLength: ' + n + ' }, "*")')
          const words = () => api.frame('__design.files["Main.dc.html"].tpl.querySelector("h1").textContent.length')
          await api.frame('kit.toast = text => { window.__told = text }; 0')
          const p = await at(40, 30); await api.mouse(p[0], p[1], 2); await api.sleep(500); await api.key("End", "End", 35)
          await paste(250000); await api.sleep(1500); await paste(800000); await api.sleep(1500)
          const told = await api.frame('window.__told || ""')
          await api.frame('__design.select("Main.dc.html", [0])'); await api.sleep(300)
          await api.frame('document.querySelector("#dc-view").focus()'); const q = await at(-20, -60); await api.mouse(q[0], q[1])
          for (let i = 0; i < 60 && await words() < 1000; i++) await api.sleep(100)
          return { told, words: await words() }
        """, guarded)
        self.assertEqual(out["words"], 250004, out)
        self.assertRegex(out["told"], r"1[,\s\u00a0]000[,\s\u00a0]000")

    def test_a_long_artboard_name_is_kept_whole(self):
        out = self.run_guarded("""
          const name = "n".repeat(260)
          await api.frame('__design.selectBoard("Main.dc.html")'); await api.sleep(300); await key("F2"); await api.sleep(300)
          await api.type(name); await api.press("Enter", "Enter", 13, "\\r"); await api.sleep(300)
          return await api.frame('(__design.canvas().boards["Main.dc.html"].title || "").replace(/[^n]/g, "").length')
        """)
        self.assertGreaterEqual(out, 260)

    def test_undo_and_redo_keep_the_selection_on_its_element(self):
        # each step: pick the box (p), edit, undo, redo; what is selected is named by its own words
        out = self.run_guarded("""
          const said = () => api.frame('(() => { const s = __design.state().sel; return s.tids.map(t => { const all = [...__design.files["Main.dc.html"].tpl.querySelectorAll("*")]; const n = all.find(e => e.__dcTid === t); return n ? n.localName + ":" + n.textContent : "?" }) })()')
          const start = await text(), seen = {}
          const step = async (name, tag, edit) => {
            await pick(tag); await edit(); await api.sleep(500); const edited = await said(), changed = await text() !== start
            await key("z", { ctrlKey: true }); const atOnce = await said(); await api.sleep(500); const undone = await said(), back = await text() === start
            await key("y", { ctrlKey: true }); await api.sleep(500); const redone = await said()
            await key("z", { ctrlKey: true }); await api.sleep(500)
            seen[name] = { edited, changed, atOnce, undone, back, redone }
          }
          await step("front", "h1", () => key("]"))
          await step("back", "p", () => key("["))
          await step("duplicate", "h1", () => key("d", { ctrlKey: true }))
          await step("group", "p", async () => { await api.frame('(() => { const all = __design.files["Main.dc.html"].tpl; __design.select("Main.dc.html", ["h1", "p"].map(t => all.querySelector(t).__dcTid)) })()'); await api.sleep(400); await key("g", { ctrlKey: true }) })
          await step("delete", "h1", () => key("Delete"))
          await pick("h1"); await key("]"); await api.sleep(500); await key("z", { ctrlKey: true }); await key("Delete"); await api.sleep(500)
          return { seen, left: (await text()).includes("Box"), gone: !(await text()).includes("Kept") }
        """)
        for name, words in (("front", ["h1:Kept"]), ("back", ["p:Box"]), ("duplicate", ["h1:Kept"]), ("group", ["h1:Kept", "p:Box"]), ("delete", ["h1:Kept"])):
            seen = out["seen"][name]
            self.assertTrue(seen["changed"] and seen["back"], (name, seen))
            self.assertEqual((seen["atOnce"], seen["undone"]), (words, words), (name, seen))
            self.assertEqual(seen["redone"], seen["edited"], (name, seen))
        self.assertTrue(out["left"] and out["gone"], out)

    def test_the_card_opens_by_its_button_and_then_stays(self):
        out = self.run_guarded("""
          const seen = () => api.frame('[!document.getElementById("dc-panel").hidden, document.querySelectorAll(".dc-tools .dc-textra").length > 4]')
          await pick("h1"); const picked = await seen(); await openCard(); const opened = await seen()
          await pick("p"); const next = await seen(); await api.frame('__design.select(null, [])'); await api.sleep(300)
          const none = (await seen())[0]; await closeCard(); await pick("h1"); return { picked, opened, next, none, closed: await seen() }
        """)
        self.assertEqual(out, {"picked": [False, True], "opened": [True, False], "next": [True, False], "none": True, "closed": [False, True]})

    def test_the_text_bar_is_whole_over_its_element_and_lists_and_links_it(self):
        out = self.run_guarded("""
          await pick("h1"); await closeCard()
          const bar = await api.frame('(() => { const t = document.querySelector(".dc-tools").getBoundingClientRect(), s = document.querySelector(".dc-selbox").getBoundingClientRect(); return { over: t.bottom <= s.top || t.top >= s.bottom, labels: [...document.querySelectorAll(".dc-tools .dc-textra")].filter(b => b.getClientRects().length).length } })()')
          await key("b", { ctrlKey: true }); await api.sleep(300); const bold = await styleOf("h1", "font-weight")
          await key("X", { ctrlKey: true, shiftKey: true }); await api.sleep(300); const struck = await styleOf("h1", "text-decoration")
          const link = async address => { await api.frame('[...document.querySelectorAll(".dc-tools button")].find(b => /^(Link|Hivatkozás)$/.test(b.getAttribute("aria-label"))).click()'); await api.sleep(200)
            await api.frame('(() => { const i = document.querySelector(".dc-pop input"); i.value = ' + JSON.stringify(address) + '; i.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })) })()'); await api.sleep(400) }
          await link("javascript:alert(1)"); const refused = !(await text()).includes("<a"); await key("Escape"); await pick("h1")
          await link("example.com"); const linked = (await text()).match(/<a [^>]*>[^<]*<\\/a>/)
          await pick("h1"); await link(""); await pick("p"); await key("8", { code: "Digit8", ctrlKey: true, shiftKey: true }); await api.sleep(500)
          const listed = (await text()).match(/<ul[^]*?<\\/ul>/)
          await key("8", { code: "Digit8", ctrlKey: true, shiftKey: true }); await api.sleep(500)
          return { bar, bold, struck, refused, linked: linked && linked[0], listed: listed && listed[0], back: await text() }
        """)
        self.assertEqual(out["bar"], {"over": True, "labels": 11}, out)
        self.assertEqual((out["bold"], out["struck"]), ("400", "line-through"), out)  # a heading's own bold goes off too
        self.assertTrue(out["refused"], out)
        self.assertEqual(out["linked"], '<a href="https://example.com" style="color: inherit">Kept</a>', out)
        self.assertIn("<li>Box</li>", out["listed"], out)
        self.assertIn("left: 200px", out["listed"], out)
        self.assertNotIn("<ul", out["back"], out)
        self.assertRegex(out["back"], r'<p style="position: absolute; left: 200px[^"]*">Box</p>')

    def test_ctrl_z_takes_back_the_whole_run_typed_through_a_save(self):
        out = self.run_guarded("""
          await pick("p"); await openCard(); await api.frame('__design.setStyle("left", "210px")'); await api.sleep(400) // its redraw done before the typing starts
          await api.frame('(() => { const i = document.querySelector("#dc-panel input[aria-label=Width], #dc-panel input[aria-label=Szélesség]"); i.focus(); i.select() })()')
          for (const digit of "1234567890123456") { await api.press(digit, undefined, digit.charCodeAt(0), digit); await api.sleep(200) } // "Saving…", "Saved" meanwhile
          await api.key("z", "KeyZ", 90, 2); await api.sleep(200)
          return await api.frame('document.activeElement.value')
        """)
        self.assertEqual(out, "60px")

    def test_a_pick_right_after_the_pages_comment_button_is_taken_at_its_press(self):
        # the host here never answers: the element was selected instead; and its release may land on the host's cover
        out = self.run_guarded("""
          const place = await at(30, 30), comments = () => api.top('window.__events.filter(e => e.event === "comment").map(e => e.detail.selector)')
          await api.frame('document.querySelector("#dc-bar .kit-comment button").click()'); await api.sleep(50)
          await api.pointer("mouseMoved", place[0], place[1]); await api.pointer("mousePressed", place[0], place[1], true); await api.sleep(300)
          const pressed = await comments(); await api.pointer("mouseReleased", place[0], place[1]); await api.sleep(300)
          return { pressed, after: (await comments()).length, selected: await api.frame('__design.state().sel.tids.length') }
        """)
        self.assertRegex(out["pressed"][0], r"^Main\.dc\.html#\d+:")
        self.assertEqual((out["after"], out["selected"]), (1, 0), out)

    def test_a_pick_whose_press_was_lost_to_the_hosts_cover_is_taken_at_its_release(self):
        out = self.run_guarded("""
          const place = await at(30, 30)
          await api.frame('document.querySelector("#dc-bar .kit-comment button").click()'); await api.sleep(50)
          await api.pointer("mouseMoved", place[0], place[1]); await api.pointer("mouseReleased", place[0], place[1]); await api.sleep(300)
          return await api.top('window.__events.filter(e => e.event === "comment").map(e => e.detail.selector)')
        """)
        self.assertEqual(len(out), 1, out)
        self.assertRegex(out[0], r"^Main\.dc\.html#\d+:")

    def edited_during_a_save(self, hermes_files):
        """Hermes publishes hermes_files; then an edit here, and one more while its save is on its way. -> the store's id"""
        aid = store.publish(title="Two sides", type="design", files={
            "canvas.json": {"v": 3, "boards": {"Main.dc.html": {"x": 0, "y": 0, "w": 400, "h": 300}, "Other.dc.html": {"x": 500, "y": 0, "w": 400, "h": 300}},
                            "order": ["Main.dc.html", "Other.dc.html"]},
            "Main.dc.html": GUARDED, "Other.dc.html": GUARDED})["id"]
        handle = self.host.api.handle

        def slow_save(method, path, query, body):
            answer = handle(method, path, query, body)
            if (body or {}).get("op") == "save":
                time.sleep(1.5)
            return answer
        self.host.hooks["hermes"] = lambda: {"n": len(store.publish(aid=aid, base=True, files=hermes_files)["versions"])}
        with mock.patch.object(self.host.api, "handle", slow_save):
            r = B.drive(f"await api.size(1300, 760); await api.go({json.dumps(self.host.url(aid))}, 800); {READY}\n await api.sleep(1200)\n" + """
              const saves = () => api.top('window.__ops.filter(o => o.op === "save").length')
              await api.top('fetch("/hook/hermes").then(r => r.json())')
              await api.frame('__design.select("Main.dc.html", [__design.files["Main.dc.html"].tpl.querySelector("h1").__dcTid])'); await api.sleep(400)
              await api.frame('__design.setStyle("color", "rgb(1, 2, 3)")')
              for (let i = 0; i < 60 && !(await saves()); i++) await api.sleep(100)
              await api.frame('__design.setStyle("letter-spacing", "7px")')
              for (let i = 0; i < 80 && (await saves() < 2 || await api.frame('__design.state().pending')); i++) await api.sleep(100)
              await api.sleep(1800); return await saves()
            """)
        self.assertIsNone(r.get("err"), r)
        return aid

    def test_edits_made_during_a_save_go_over_a_newer_version_with_it(self):
        aid = self.edited_during_a_save({"Other.dc.html": GUARDED.replace("<x-dc>", "<x-dc><i>Hermes</i>")})
        mine, theirs = (store.read_file(aid, f).decode() for f in ("Main.dc.html", "Other.dc.html"))
        self.assertIn("rgb(1, 2, 3)", mine)
        self.assertIn("7px", mine)
        self.assertIn("<i>Hermes</i>", theirs)

    def test_edits_beside_a_newer_element_of_the_same_artboard_are_put_together_with_it(self):
        aid = self.edited_during_a_save({"Main.dc.html": GUARDED.replace("<x-dc>", "<x-dc><i>Hermes</i>")})
        stored = store.read_file(aid, "Main.dc.html").decode()
        self.assertEqual([words in stored for words in ("<i>Hermes</i>", "rgb(1, 2, 3)", "7px")], [True] * 3, stored)
        self.assertNotIn({"what": "kept"}, [v["summary"] for v in history.versions(aid)])

    def test_edits_made_during_a_save_that_clashes_are_in_the_version_kept(self):
        aid = self.edited_during_a_save({"Main.dc.html": GUARDED.replace(">Kept<", ">Hermes<")})
        self.assertIn(">Hermes<", store.read_file(aid, "Main.dc.html").decode())
        kept = [v["n"] for v in history.versions(aid) if v["summary"] == {"what": "kept"}]
        self.assertTrue(any("rgb(1, 2, 3)" in t and "7px" in t for t in (store.read_file(aid, "Main.dc.html", n).decode() for n in kept)), kept)

    def test_a_name_never_lies_over_the_artboard_above_it(self):
        # LR4-design-04: 30 artboards fitted in the window, each row's names and icons on the edge of the row above
        boards = {f"b{i}.dc.html": {"x": i % 6 * 440, "y": i // 6 * 340, "w": 400, "h": 300} for i in range(30)}
        aid = store.publish(title="Many", type="design", files={"canvas.json": {"v": 3, "boards": boards, "order": list(boards)}, **{p: DC for p in boards}})["id"]
        r = B.drive(f"await api.size(1300, 760); await api.go({json.dumps(self.host.url(aid))}, 800); {READY}\n await api.sleep(1200)\n" + """
          const shown = () => api.frame('(() => { const bs = Object.values(__design.boards), shown = bs.filter(b => b.strip.style.visibility !== "hidden"); return [shown.length, shown.filter(b => { const s = b.strip.getBoundingClientRect(); return bs.some(o => { const r = o.wrap.getBoundingClientRect(); return o !== b && r.left < s.right - 1 && s.left < r.right - 1 && r.top < s.bottom - 1 && s.top < r.bottom - 1 }) }).length] })()')
          await api.frame('__design.fitAll()'); await api.sleep(400); const fitted = await shown()
          await api.frame('__design.openFocus && document.dispatchEvent(new KeyboardEvent("keydown", { key: ")", code: "Digit0", shiftKey: true, bubbles: true }))'); await api.sleep(500)
          return { fitted, near: await shown() }
        """)
        self.assertIsNone(r.get("err"), r)
        self.assertEqual(r["out"]["fitted"], [6, 0], r["out"])  # the first row has the room
        self.assertEqual(r["out"]["near"], [30, 0], r["out"])  # at 100 % each has

    def test_a_note_left_with_no_words_goes(self):
        # LR4-design-03: an emptied sticky note stayed as a thin yellow bar
        out = self.run_guarded("""
          const view = await api.frame('(() => { const r = document.getElementById("dc-view").getBoundingClientRect(); return [r.left + 40, r.top + 60] })()'), notes = () => api.frame('Object.values(__design.canvas().notes).map(n => n.text)')
          await api.mouse(view[0], view[1]); await api.press('s', 'KeyS', 83, 's'); await api.sleep(150); await api.mouse(view[0], view[1]); await api.sleep(300)
          const seen = [await notes()]; await api.mouse(view[0], view[1] + 400); await api.sleep(300); seen.push(await notes())
          await api.press('s', 'KeyS', 83, 's'); await api.sleep(150); await api.mouse(view[0], view[1]); await api.sleep(300); await api.type('Words'); await api.mouse(view[0], view[1] + 400); await api.sleep(300); seen.push(await notes())
          return seen
        """)
        self.assertEqual(out, [[""], [], ["Words"]])

    def test_scale_takes_the_letter_spacing_along(self):
        out = self.run_guarded("""
          await pick("h1"); await api.frame('__design.setStyle("letter-spacing", "2px")'); await api.sleep(400)
          await key("k"); await api.sleep(200)
          await api.frame('(() => { const i = document.querySelector(".dc-pop input"); i.value = "150%"; i.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })) })()'); await api.sleep(500)
          return [await styleOf("h1", "font-size"), await styleOf("h1", "letter-spacing")]
        """)
        self.assertEqual(out, ["30px", "3px"])

    def test_an_artboard_with_a_locked_element_takes_a_new_one(self):
        out = self.run_guarded("""
          await pick("p"); await key("c", { ctrlKey: true }); await pick("h1"); await key("l", { ctrlKey: true }); await api.sleep(500)
          await pick("p"); await key("v", { ctrlKey: true }); await api.sleep(600)
          return (await text()).split("<p").length - 1
        """)
        self.assertEqual(out, 2)

    def test_a_locked_element_takes_no_change_until_it_is_unlocked(self):
        out = self.run_guarded("""
          await pick("h1"); await key("l", { ctrlKey: true }); await api.sleep(500)
          const locked = await text(), kept = {}
          const same = async name => { await api.sleep(400); kept[name] = (await text()) === locked; if (!kept[name]) { await api.frame("__design.undo()"); await api.sleep(300) } await pick("h1") }
          const type = async () => { await api.sleep(400); await api.type("Changed"); await api.frame('document.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }))') }
          await key("Enter"); await api.sleep(400); kept.editor = !(await api.frame('document.querySelector(".is-editing")')); await type(); await same("enter")
          const p = await at(40, 30); await api.mouse(p[0], p[1], 2); await type(); await same("dblclick")
          for (const [name, k, mods] of [["delete", "Delete"], ["nudge", "ArrowRight"], ["cut", "x", { ctrlKey: true }], ["duplicate", "d", { ctrlKey: true }], ["flip", "H", { shiftKey: true }], ["order", "]"]]) { await key(k, mods); await same(name) }
          await api.frame('__design.setStyle("color", "#00ff00")'); await same("style")
          await closeCard()
          const tools = await api.frame('[...document.querySelectorAll(".dc-tools .dc-textra")].map(b => b.getAttribute("aria-label"))')
          await openCard()
          const open = await api.frame('[...document.querySelectorAll("#dc-panel .dc-pbody :is(button, input, select), #dc-panel .dc-aligns button")].filter(b => !b.disabled && !b.hasAttribute("aria-expanded")).length')
          await key("l", { ctrlKey: true }); await api.sleep(500)
          await api.frame('__design.setStyle("color", "#00ff00")'); await api.sleep(300)
          return { kept, tools, open, locked: locked.includes("data-dc-locked"), after: await styleOf("h1", "color"), unlocked: !(await text()).includes("data-dc-locked") }
        """)
        self.assertTrue(out["locked"], out)
        self.assertEqual([name for name, kept in out["kept"].items() if not kept], [], out)
        self.assertEqual(len(out["tools"]), 3, out)  # Unlock, Comment and Properties
        self.assertEqual(out["open"], 0, out)  # the card reads its styles, none can be set
        self.assertTrue(out["unlocked"], out)
        self.assertTrue(out["after"], out)

    def test_tab_on_a_control_moves_the_focus_and_on_the_canvas_the_selection(self):
        out = self.run_guarded("""
          await pick("h1"); await openCard()
          const chosen = () => api.frame('__design.state().sel.tids.join()'), first = await chosen()
          await api.frame('document.querySelector("#dc-panel .dc-tabs button").focus()')
          await api.key("Tab", "Tab", 9); await api.sleep(300)
          const control = [await chosen(), await api.frame('document.activeElement !== document.body && document.activeElement !== document.querySelector("#dc-panel .dc-tabs button")')]
          await api.frame('document.activeElement.blur()'); await key("Tab"); await api.sleep(300)
          return { first, control, canvas: await chosen() }
        """)
        self.assertEqual(out["control"], [out["first"], True], out)
        self.assertNotEqual(out["canvas"], out["first"], out)

    def test_a_pressed_card_button_keeps_the_focus_as_the_card_is_drawn_again(self):
        out = self.run_guarded("""
          await pick("h1"); await openCard()
          const chosen = () => api.frame('__design.state().sel.tids.join()'), first = await chosen()
          const on = () => api.frame('(a => a.closest("#dc-panel") ? a.getAttribute("aria-label") || a.textContent : a.tagName)(document.activeElement)')
          const tab = i => 'document.querySelectorAll("#dc-panel .dc-tabs button")[' + i + ']', seen = {}
          await api.clickIn(tab(1)); await api.sleep(300); seen.pressed = await on()
          await api.key("Tab", "Tab", 9); await api.sleep(200); seen.tab = await on()
          await api.press("Enter", "Enter", 13, "\\r"); await api.sleep(300); seen.entered = await on()
          await api.clickIn(tab(0)); await api.sleep(300); await pick("h1")
          // one of two buttons of the same name, and one that its own press takes away
          await api.clickIn('[...document.querySelectorAll("#dc-panel .dc-pbody button")].find(b => /^(Centre|Középre)$/.test(b.getAttribute("aria-label")))'); await api.sleep(500); seen.align = await on()
          await api.clickIn('document.querySelector("#dc-panel .dc-reset")'); await api.sleep(500); seen.reset = (await on()) !== "BODY"
          return { seen, tabs: await api.frame('[1, 2].map(i => document.querySelectorAll("#dc-panel .dc-tabs button")[i].textContent)'), kept: (await chosen()) === first }
        """)
        code, tweaks = out["tabs"]
        self.assertEqual((out["seen"]["pressed"], out["seen"]["tab"], out["seen"]["entered"]), (code, tweaks, tweaks), out)
        self.assertIn(out["seen"]["align"], ("Centre", "Középre"), out)
        self.assertTrue(out["seen"]["reset"], out)
        self.assertTrue(out["kept"], out)

    def test_sizing_an_element_leaves_a_part_of_it_in_the_artboard(self):
        out = self.run_guarded("""
          const grip = h => api.frame('(() => { const r = document.querySelector("[data-handle=' + h + ']").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })()')
          const put = async style => { await api.frame('Object.entries(' + JSON.stringify(style) + ').forEach(s => __design.setStyle(s[0], s[1]))'); await api.sleep(500) }
          // the element's box as the artboard's outline shows it (cut at the edges), wide and tall in px of the window
          const shown = () => api.frame('(() => { const r = document.querySelector(".dc-selbox").getBoundingClientRect(), z = __design.state().z; return [r.width / z, r.height / z].map(Math.round) })()')
          await pick("p"); await openCard(); await put({ left: "-60px", width: "60px" })
          const width = async value => { const f = 'document.querySelector("#dc-panel input[aria-label=Width], #dc-panel input[aria-label=Szélesség]")'; await api.frame('(() => { const i = ' + f + '; i.focus(); i.value = "' + value + '"; i.dispatchEvent(new Event("change")); i.blur() })()'); await api.sleep(500) }
          await width("20"); const typed = [await styleOf("p", "left"), await shown()]
          await put({ left: "-60px", width: "60px" })
          const from = await grip("e"), z = await api.frame("__design.state().z")
          await api.drag(from[0], from[1], from[0] - 40 * z, from[1]); await api.sleep(500)
          const dragged = [await styleOf("p", "left"), await styleOf("p", "width"), await shown()]
          await put({ left: "-140px", top: "100px", width: "200px", height: "20px", transform: "rotate(45deg)" })
          const before = await shown(); await width("40")
          return { typed, dragged, before, turned: await shown() }
        """)
        self.assertEqual(out["typed"], ["-20px", [8, 40]], out)  # the artboard's body has an 8 px margin
        self.assertEqual(out["dragged"], ["-20px", "20px", [8, 40]], out)
        self.assertGreater(out["before"][0], 8, out)
        self.assertGreaterEqual(out["turned"][0], 7, out)

    def test_a_group_with_a_locked_part_takes_no_change_until_unlocked(self):
        out = self.run_guarded("""
          await api.frame('(() => { const d = __design, f = d.files["Main.dc.html"].tpl; d.select("Main.dc.html", [f.querySelector("h1").__dcTid, f.querySelector("p").__dcTid]) })()'); await api.sleep(500)
          await key("g", { ctrlKey: true }); await api.sleep(600)
          await pick("p"); await key("l", { ctrlKey: true }); await api.sleep(500)
          const group = () => pick("[data-dc-group]"), locked = await text(), kept = {}
          await group(); kept.handles = !(await api.frame('document.querySelectorAll(".dc-handle").length'))
          for (const [name, k, mods] of [["nudge", "ArrowRight"], ["cut", "x", { ctrlKey: true }], ["delete", "Delete"]]) { await key(k, mods); await api.sleep(400); kept[name] = (await text()) === locked; await group() }
          const from = await at(150, 45), to = await at(180, 60); await api.drag(from[0], from[1], to[0], to[1]); await api.sleep(500); kept.drag = (await text()) === locked
          await pick("h1"); await api.frame('__design.setStyle("color", "#00ff00")'); await api.sleep(400)
          const sibling = await styleOf("h1", "color")
          await group(); await key("l", { ctrlKey: true }); await api.sleep(500)
          const free = !(await text()).includes("data-dc-locked"); await key("Delete"); await api.sleep(400)
          return { kept, sibling, wasLocked: locked.includes("data-dc-locked"), free, deleted: !(await text()).includes("data-dc-group") }
        """)
        self.assertTrue(out["wasLocked"], out)
        self.assertEqual([name for name, kept in out["kept"].items() if not kept], [], out)
        self.assertTrue(out["sibling"], out)  # the part beside the locked one is still the person's to change
        self.assertEqual((out["free"], out["deleted"]), (True, True), out)

    def test_scale_and_hug_leave_a_part_of_an_element_in_the_artboard(self):
        out = self.run_guarded("""
          const put = async style => { await api.frame('Object.entries(' + JSON.stringify(style) + ').forEach(s => __design.setStyle(s[0], s[1]))'); await api.sleep(500) }
          const shown = () => api.frame('(() => { const r = document.querySelector(".dc-selbox").getBoundingClientRect(), z = __design.state().z; return Math.round(r.width / z) })()')
          await pick("p"); await openCard(); await put({ left: "-190px", width: "200px" })
          await key("k"); await api.sleep(300)
          await api.frame('(() => { const i = document.querySelector(".dc-pop input, .dc-scale input"); i.focus(); i.select() })()'); await api.type("25"); await api.press("Enter", "Enter", 13, "\\r"); await api.sleep(600)
          const scaled = [await styleOf("p", "width"), await shown()]
          await put({ left: "-390px", width: "400px" })
          const before = await shown(), steps = await text()
          await api.frame('[...document.querySelectorAll("#dc-panel .dc-row")].find(r => r.querySelector("input[aria-label=Width], input[aria-label=Szélesség]")).querySelector(".dc-unit, .dc-dd").click()'); await api.sleep(300)
          await api.frame('[...document.querySelectorAll(".kit-menu button")].find(b => /Hug|Tartalom/.test(b.textContent)).click()'); await api.sleep(900)
          const hugged = [await styleOf("p", "width"), await shown()]
          await api.frame("__design.undo()"); await api.sleep(500)
          return { scaled, before, hugged, oneStep: (await text()) === steps }
        """)
        self.assertEqual(out["scaled"][0], "50px", out)
        self.assertGreaterEqual(out["scaled"][1], 8, out)
        self.assertGreaterEqual(out["hugged"][1], 8, out)
        self.assertNotEqual(out["hugged"][0], "400px", out)
        self.assertTrue(out["oneStep"], out)

    def test_a_disabled_card_button_pressed_leaves_the_selection_to_tab(self):
        out = self.run_guarded("""
          await pick("p"); await openCard(); await key("l", { ctrlKey: true }); await api.sleep(500)
          const chosen = () => api.frame('__design.state().sel.tids.join()'), first = await chosen()
          await api.clickIn('document.querySelector("#dc-panel .dc-aligns button:disabled")'); await api.sleep(300)
          const on = await api.frame('document.activeElement.id')
          await api.key("Tab", "Tab", 9); await api.sleep(300)
          return { on, kept: (await chosen()) === first, inCard: await api.frame('!!document.activeElement.closest("#dc-panel") && document.activeElement.id !== "dc-panel"') }
        """)
        self.assertEqual(out, {"on": "dc-panel", "kept": True, "inCard": True})

    def test_a_resize_handle_pressed_keeps_the_typed_value_and_gives_the_keys_to_the_element(self):
        out = self.run_guarded("""
          await pick("p"); await openCard()
          const field = 'document.querySelector("#dc-panel input[aria-label=Width], #dc-panel input[aria-label=Szélesség]")'
          const grip = () => api.frame('(() => { const r = document.querySelector("[data-handle=e]").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })()')
          const typeWidth = async value => { await api.clickIn(field); await api.frame(field + '.select()'); await api.type(value); await api.sleep(100) }
          await typeWidth("80"); const g = await grip(); await api.mouse(g[0], g[1]); await api.sleep(500)
          const pressed = [await styleOf("p", "width"), await api.frame('document.activeElement === document.body')]
          await api.key("ArrowRight", "ArrowRight", 39); await api.sleep(400); const left = await styleOf("p", "left")
          await typeWidth("100"); const h = await grip(), z = await api.frame("__design.state().z"); await api.drag(h[0], h[1], h[0] + 20 * z, h[1]); await api.sleep(500)
          const dragged = await styleOf("p", "width")
          return { pressed, left, dragged }
        """)
        self.assertEqual(out["pressed"], ["80px", True], out)
        self.assertEqual(out["left"], "201px", out)
        self.assertEqual(out["dragged"], "120px", out)  # from the value just typed, over the artboard's frame

    def test_a_drag_whose_release_the_page_never_hears_ends_where_it_was(self):
        out = self.run_guarded("""
          const lost = async (from, to) => {  // the button goes up over the host: the next move comes with none down
            await api.pointer("mouseMoved", from[0], from[1]); await api.pointer("mousePressed", from[0], from[1], true); await api.sleep(150)
            for (let i = 1; i <= 4; i++) await api.pointer("mouseMoved", from[0] + (to[0] - from[0]) * i / 4, from[1] + (to[1] - from[1]) * i / 4, true)
            await api.sleep(150)
            await api.pointer("mouseMoved", to[0] + 30, to[1] + 30, false); await api.pointer("mouseMoved", to[0] + 60, to[1] + 60, false); await api.sleep(500)
            await api.pointer("mouseReleased", to[0] + 60, to[1] + 60, false)
          }
          const before = await text()
          await lost(await at(220, 110), await at(260, 110))
          const moved = [await styleOf("p", "left"), await styleOf("p", "top")]
          await api.frame("__design.undo()"); await api.sleep(400)
          const undone = (await text()) === before
          const [from, to] = [await at(220, 110), await at(260, 110)]
          await api.pointer("mouseMoved", from[0], from[1]); await api.pointer("mousePressed", from[0], from[1], true); await api.sleep(150)
          await api.pointer("mouseMoved", to[0], to[1], true); await api.sleep(150); await api.key("Escape", "Escape", 27); await api.sleep(300)
          await api.pointer("mouseReleased", to[0], to[1], false); await api.sleep(300)
          const escaped = (await text()) === before
          await pick("p")
          const grip = await api.frame('(() => { const r = document.querySelector("[data-handle=se]").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })()')
          const scale = await api.frame('__design.state().z')
          await lost(grip, [grip[0] + 240 * scale, grip[1]])  // past the artboard: headless Chrome gives a move over its frame to the frame
          const width = await styleOf("p", "width")
          const corner = await at(-60, -60)
          await lost(corner, await at(-100, -20))
          return { moved, undone, escaped, width, marquee: await api.frame('document.querySelectorAll(".dc-marquee").length') }
        """)
        self.assertEqual(out["moved"], ["240px", "100px"], out)
        self.assertTrue(out["undone"], out)  # one undo step
        self.assertTrue(out["escaped"], out)  # Esc while it is held: nothing moved
        self.assertEqual(out["width"], "300px", out)
        self.assertEqual(out["marquee"], 0, out)

    def test_arrows_and_typed_offsets_keep_an_element_in_its_artboard(self):
        out = self.run_guarded("""
          await pick("p")
          for (let i = 0; i < 25; i++) { await key("ArrowRight", { shiftKey: true }); await api.sleep(90) }
          await api.sleep(400)
          const nudged = await styleOf("p", "left")
          await openCard()
          const typed = async (label, value) => {
            const field = `document.querySelector('#dc-panel input[aria-label="${label}"]')`
            await api.frame(`(() => { const i = ${field}; i.focus(); i.value = "${value}"; i.dispatchEvent(new Event("change")); i.blur() })()`); await api.sleep(500)
            return [await styleOf("p", label === "X" ? "left" : "top"), await api.frame(field + ".value")]
          }
          return { nudged, x: await typed("X", "-900"), y: await typed("Y", "300%"), inside: await typed("X", "10%") }
        """)
        self.assertEqual(out["nudged"], "384px", out)  # 8 px of it stay in the artboard (its body has an 8 px margin), as for a drag
        self.assertEqual(out["x"], ["-60px", "-60px"], out)
        self.assertEqual(out["y"], ["284px", "284px"], out)
        self.assertEqual(out["inside"], ["10%", "10%"], out)  # what fits is kept as typed

    def test_a_comments_mark_lies_under_the_properties_card(self):
        out = self.run_guarded("""
          await openCard()
          await api.top('window.__post("pins", [{ selector: "Main.dc.html", n: 1 }])'); await api.sleep(800)
          const mark = '[...document.querySelectorAll("div[data-hermes-ui]")].find(b => b.textContent === "1")'
          const top = () => api.frame('(() => { const b = ' + mark + ', r = b.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return t === b ? "mark" : t.closest("#dc-panel") ? "card" : t.className })()')
          const free = await top()
          await api.frame('(() => { const b = ' + mark + '.getBoundingClientRect(), p = document.getElementById("dc-panel").getBoundingClientRect(); document.getElementById("dc-view").dispatchEvent(new WheelEvent("wheel", { deltaX: b.left - p.left - 60, deltaY: b.top - p.top - 200, clientX: 20, clientY: 400, bubbles: true, cancelable: true })) })()'); await api.sleep(600)
          return { free, under: await top() }
        """)
        self.assertEqual(out["free"], "mark", out)
        self.assertEqual(out["under"], "card", out)

    def test_esc_gives_a_popovers_focus_back_with_a_ring_only_for_the_keyboard(self):
        out = self.run_guarded("""
          const focused = () => api.frame('[document.activeElement.getAttribute("aria-label"), document.activeElement.matches(":focus-visible")]')
          const byMouse = async sel => { await api.clickIn(sel); await api.sleep(400); await api.key("Escape", "Escape", 27); await api.sleep(400); return focused() }
          const byKeys = async sel => { await api.sleep(400); await api.key("F8", "F8", 119); await api.frame(sel + '.focus()'); await api.press("Enter", "Enter", 13, "\\r"); await api.sleep(400); await api.key("Escape", "Escape", 27); await api.sleep(400); return focused() }
          await pick("p"); await closeCard()
          const tool = '[...document.querySelectorAll(".dc-tools button")].find(b => /^(Color|Szín)$/.test(b.getAttribute("aria-label")))'
          const toolMouse = await byMouse(tool)
          await openCard()
          const color = '[...document.querySelectorAll("#dc-panel .dc-colorbtn")].find(b => /^(Color|Szín)$/.test(b.getAttribute("aria-label")))', font = 'document.querySelector("#dc-panel .kit-combo-btn")'
          return { toolMouse, colorMouse: await byMouse(color), fontMouse: await byMouse(font), colorKeys: await byKeys(color), fontKeys: await byKeys(font) }
        """)
        for opened in ("toolMouse", "colorMouse", "fontMouse"):
            self.assertTrue(out[opened][0], (opened, out))
            self.assertFalse(out[opened][1], (opened, out))
        for opened in ("colorKeys", "fontKeys"):
            self.assertTrue(out[opened][0], (opened, out))
            self.assertTrue(out[opened][1], (opened, out))


# What takes words or a value on the canvas, and how a person gets into it: where its words end up in the files
TWEAKED = GUARDED.replace("data-dc-script>", """data-dc-script data-props='{"word":{"editor":"text","default":"one"},"tone":{"editor":"color","default":"#112233"},"count":{"editor":"int","default":3}}'>""")
CANVAS_FIELDS = {
    "a new text": "await empty(); await tool('T'); await empty()",
    "a new sticky": "await empty(); await tool('S'); await empty()",
    "a text there": "await twice(await middle('[data-note=note]'))",
    "an artboard's name": "await empty(); await api.frame('__design.selectBoard(\"Main.dc.html\")'); await key('F2')",
    "an element's words": "await twice(await at(40, 32))",
    "a page's name": "await api.frame('document.querySelector(\"#dc-bar button\").click()'); await api.sleep(250); await api.frame('[...document.querySelectorAll(\".kit-menu button\")].find(b => /^(Rename|Átnevez)/.test(b.textContent.trim())).click()')",
    "the card's title": "await api.frame('__design.selectBoard(\"Main.dc.html\")'); await card(); await into('.dc-pbody input[type=text]')",
    "a tweak's text": "await tweaks(); await into('.dc-pbody input[type=text]:not(.dc-color input)')",
}
CARD_VALUES = {  # fields that take only a value: what is typed, and what the files then hold
    "a size": ("await api.frame('__design.selectBoard(\"Main.dc.html\")'); await card(); await into('.dc-pbody input[type=number]')", "444", '"w": 444'),
    "a style": ("await pick('p'); await card(); await into('input[aria-label=Width], input[aria-label=Szélesség]')", "77", "width: 77px"),
    "a link": ("await empty(); await pick('p'); await api.key('U', 'KeyU', 85, 10)", "kept.org/a", 'href="https://kept.org/a"'),
    "a scale": ("await empty(); await pick('p'); await api.key('k', 'KeyK', 75)", "50%", "width: 30px"),
    "a tweak's color": ("await tweaks(); await into('.dc-color input[type=text]')", "#abcdef", '"tone": "#abcdef"'),
    "a tweak's number": ("await tweaks(); await into('.dc-pbody input[type=number]')", "12", '"count": 12'),
}


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class TypedWordsStay(unittest.TestCase):
    """Live round 4: words typed on the canvas stayed only after Esc. Whatever takes the person away ends the typing and
    keeps it: a press on the empty canvas, the frame taken away (another artifact), the window loaded again."""

    @classmethod
    def setUpClass(cls):
        cls.host = B.Host()
        cls.host.hooks["next"] = lambda: time.sleep(0.3)

    @classmethod
    def tearDownClass(cls):
        cls.host.close()

    def published(self):
        return store.publish(title="Typed", type="design", files={
            "canvas.json": {"v": 3, "boards": {"Main.dc.html": {"x": 0, "y": 0, "w": 400, "h": 300}}, "order": ["Main.dc.html"],
                            "notes": {"note": {"x": 0, "y": -160, "text": "Old", "kind": "title1", "size": 40}}},
            "Main.dc.html": TWEAKED})["id"]

    def typed(self, fields, leave, size=(1300, 760)):
        """Each of fields ({name: (how it is opened, what is typed)}) typed into on a canvas of its own, then left. -> {name: its files as one text}"""
        steps, aids = [], {}
        for name, (opened, words) in fields.items():
            aids[name] = self.published()
            steps.append(f"""await api.go({json.dumps(self.host.url(aids[name]))}, 800); {READY}; await api.sleep(1000)
              await api.mouse(3, {size[1] - 5}); await api.sleep(500) // headless Chrome's window gets its focus at its first press, a while later on a busy machine, and takes it from the field pressed
              await (async () => {{ {opened} }})(); await api.sleep(350); await api.key('a', 'KeyA', 65, 2); await api.type({json.dumps(words)}); await api.sleep(400); {leave}; await api.sleep(1200)""")
        r = B.drive(f"await api.size({size[0]}, {size[1]})\n" + """
          const key = k => api.key(k, k, { F2: 113 }[k] || k.charCodeAt(0)), tool = async k => { await api.press(k.toLowerCase(), 'Key' + k, k.charCodeAt(0), k.toLowerCase()); await api.sleep(150) }
          const middle = s => api.frame('(() => { const r = document.querySelector(' + JSON.stringify(s) + ').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })()')
          const at = (x, y) => api.frame('(() => { const f = __design.boards["Main.dc.html"].frame.iframe, r = f.getBoundingClientRect(), k = r.width / f.offsetWidth; return [r.left + ' + x + ' * k, r.top + ' + y + ' * k] })()')
          const twice = p => api.mouse(p[0], p[1], 2)
          // a press on the empty canvas: beside everything drawn on it
          const empty = async () => { const p = await api.frame('(() => { const v = document.getElementById("dc-view"); for (let y = 90; y < innerHeight - 90; y += 15) for (let x = 12; x < innerWidth; x += 15) if (document.elementFromPoint(x, y) === v && document.elementFromPoint(x + 60, y + 30) === v) return [x, y] })()'); await api.mouse(p[0], p[1]); await api.sleep(250) }
          const pick = async tag => { await api.frame('__design.select("Main.dc.html", [__design.files["Main.dc.html"].tpl.querySelector("' + tag + '").__dcTid])'); await api.sleep(400) }
          const card = async () => { await api.frame('document.getElementById("dc-panel").hidden && [...document.querySelectorAll("#dc-bar button")].find(b => /^(Properties|Tulajdonságok)$/.test(b.getAttribute("aria-label"))).click()'); await api.sleep(400) }
          const into = s => api.clickIn('document.querySelector("#dc-panel").querySelector(' + JSON.stringify(s) + ')')
          const tweaks = async () => { await api.frame('__design.selectBoard("Main.dc.html")'); await card(); await api.frame('[...document.querySelectorAll("#dc-panel .dc-tabs button")][2].click()'); await api.sleep(300) }
          const gone = () => api.top('document.getElementById("f").remove()')
          // as Hermes Desktop: the page is asked to finish as its window goes, and what comes next takes its time to start
          const reload = async () => { await api.top('window.addEventListener("beforeunload", () => window.__post("finish")); setTimeout(() => { location.href = "/hook/next" }, 0)'); await api.sleep(900) }
        """ + "\n".join(steps), timeout=400)
        self.assertIsNone(r.get("err"), r)
        return {name: "\n".join(store.read_file(aid, rel).decode() for rel in ("canvas.json", "Main.dc.html")) for name, aid in aids.items()}

    def check(self, leave, size=(1300, 760)):
        fields = {name: (opened, "Typed words") for name, opened in CANVAS_FIELDS.items()}
        fields.update({name: (opened, value) for name, (opened, value, _) in CARD_VALUES.items()})
        found = {name: "Typed words" for name in CANVAS_FIELDS} | {name: held for name, (_, _, held) in CARD_VALUES.items()}
        files = self.typed(fields, leave, size)
        self.assertEqual([name for name in fields if found[name] not in files[name]], [])

    def test_a_press_on_the_empty_canvas_keeps_them(self):
        self.check("await empty()")

    def test_the_frame_taken_away_keeps_them(self):
        self.check("await gone()")

    def test_the_window_loaded_again_keeps_them(self):
        self.check("await reload()")

    def test_a_real_reload_right_away_keeps_them(self):
        self.check("await api.top('location.reload()')")

    def test_a_window_gone_before_it_heard_the_last_message_has_them_already(self):
        # a busy window is torn down before what the page says as it goes reaches it: only what it was told while the person typed counts
        self.check("await api.top('port.onmessage = null; location.reload()')")

    def test_the_card_drawn_again_by_itself_keeps_a_value_being_typed(self):
        opened, value, held = CARD_VALUES["a style"]
        files = self.typed({"a style": (opened, value)}, "await api.size(700, 760); await api.sleep(500); await api.size(1300, 760); await api.sleep(500); await gone()")
        self.assertIn(held, files["a style"])

    def test_a_value_tried_out_changes_nothing_until_the_field_is_left(self):
        out = EditGuardTests.run_guarded(self, """
          const all = () => api.frame('JSON.stringify([__design.cur["Main.dc.html"], __design.canvas(), __design.state().sel.tids, __design.state().pending])')
          await pick("p"); await openCard(); const before = await all()
          await api.clickIn('document.querySelector("#dc-panel input[aria-label=X]")'); await api.key("a", "KeyA", 65, 2); await api.type("9"); await api.type("0"); await api.sleep(900)
          const typing = await all(), shown = await api.frame('document.activeElement.value'); await api.press("Enter", "Enter", 13, "\\r"); await api.sleep(900); const left = await text()
          await key("z", { ctrlKey: true }); await api.sleep(600)
          return { same: before === typing, shown, left: left.includes("left: 90px"), undone: (await text()).includes("left: 200px") }
        """)
        self.assertEqual(out, {"same": True, "shown": "90", "left": True, "undone": True})

    def test_a_narrow_window_keeps_them(self):
        self.check("await gone()", size=(700, 760))


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class LongTextTests(unittest.TestCase):
    """Live round 9: two artboards with texts of over 200,000 characters kept the page busy for 45 s as it opened. A long
    text is drawn in pieces, only the first one until the fonts are in, and such artboards boot one after another."""

    def test_a_long_text_edited_before_its_fonts_are_in_keeps_every_word(self):
        words = "árvíztűrő word " * 4000 + "THE END"
        page = GUARDED.replace("<x-dc>", '<x-dc><img src="SLOW" style="position: absolute; width: 1px">', 1)
        host = B.Host()
        self.addCleanup(host.close)
        host.hooks["slow"] = lambda: time.sleep(8)
        slow = "/".join(host.url("x").split("/")[:3]) + "/hook/slow"
        page = page.replace("SLOW", slow).replace(">Kept</h1>", ">" + words + "</h1>", 1)
        boards = {name: {"x": 500 * i, "y": 0, "w": 400, "h": 300} for i, name in enumerate(["Main.dc.html", "Next.dc.html", "Short.dc.html"])}
        aid = store.publish(title="Long", type="design", files={
            "canvas.json": {"v": 3, "boards": boards, "order": list(boards)},
            "Main.dc.html": page, "Next.dc.html": page, "Short.dc.html": GUARDED})["id"]
        r = B.drive(f"await api.size(1300, 760); api.go({json.dumps(host.url(aid))}, 10)\n" + """
          for (let i = 0; i < 100 && !await api.frame('!!(window.__design && __design.boards["Main.dc.html"].frame.mounted)').catch(() => false); i++) await api.sleep(50)
          const booted = await api.frame('Object.keys(__design.boards).map(p => __design.boards[p].frame.iframe.isConnected)')
          await api.mouse(3, 755)
          const at = await api.frame('(() => { const f = __design.boards["Main.dc.html"].frame.iframe, r = f.getBoundingClientRect(), k = r.width / f.offsetWidth; return [r.left + 60 * k, r.top + 60 * k] })()')
          await api.mouse(at[0], at[1], 2); await api.sleep(300)
          const held = await api.frame('!__design.boards["Main.dc.html"].frame.ready')
          await api.type('TYPED'); await api.sleep(300); await api.mouse(3, 755); await api.sleep(1000)
          return { booted, held, text: await api.frame('__design.cur["Main.dc.html"]') }""", timeout=60)
        self.assertIsNone(r.get("err"), r)
        out = r["out"]
        self.assertEqual(out["booted"], [True, False, False])  # the others wait for the long one, and are put in the page only then
        self.assertTrue(out["held"], "the fonts and pictures were in before the edit: the test proves nothing")
        self.assertIn("TYPED", out["text"])
        self.assertIn(words, out["text"].replace("TYPED", "", 1))

    def test_a_long_note_is_drawn_in_pieces_and_keeps_every_word(self):
        # One text node of 250,000 characters whose accented letters come from another font file took 26 s to lay out.
        words = "árvíztűrő word " * 4000 + "THE END"
        host = B.Host()
        self.addCleanup(host.close)
        aid = store.publish(title="Note", type="design", files={
            "canvas.json": {"v": 3, "boards": {"Main.dc.html": {"x": 600, "y": 0, "w": 400, "h": 300}}, "order": ["Main.dc.html"], "notes": {
                "long": {"x": 0, "y": 0, "w": 300, "text": words}, "title": {"x": 0, "y": -200, "kind": "title1", "size": 40, "maxW": 900, "text": words}}},
            "Main.dc.html": GUARDED})["id"]
        r = B.drive(f"await api.size(1300, 760); await api.go({json.dumps(host.url(aid))}, 2500)\n" + """
          const el = 'document.querySelector("[data-note=long]")', words = () => api.frame(el + '.textContent')
          const drawn = await api.frame(`["long", "title"].map(id => { const note = document.querySelector("[data-note=" + id + "]"), walker = document.createTreeWalker(note, NodeFilter.SHOW_TEXT)
            let longest = 0; while (walker.nextNode()) longest = Math.max(longest, walker.currentNode.length)
            return { longest, text: note.textContent, sideBySide: Math.max(...[note, ...note.querySelectorAll("*")].map(n => n.childNodes.length)) } })`)
          const at = await api.frame(`(() => { const r = ${el}.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })()`)
          const pressed = await api.frame(`document.elementFromPoint(${at}).getAttribute("data-note")`)
          await api.mouse(at[0], at[1], 2); await api.sleep(200); await api.press('z', 'KeyZ', 90, 'z'); await api.sleep(200)
          const over = await words(); await api.key('z', 'KeyZ', 90, 2); await api.sleep(200)
          const undone = await words(); await api.key('End', 'End', 35, 2); await api.type(' TYPED'); await api.sleep(200)
          await api.mouse(3, 755); await api.sleep(1500)
          return { drawn, pressed, over, undone, typed: await words(), kept: await api.frame('__design.canvas().notes.long.text') }""", timeout=60)
        self.assertIsNone(r.get("err"), r)
        out = r["out"]
        for note in out["drawn"]:
            self.assertLess(note["longest"], 2100)
            self.assertLessEqual(note["sideBySide"], 4)  # typing over 125 pieces side by side took 5 to 40 s
            self.assertEqual(note["text"], words)
        self.assertEqual((out["pressed"], out["over"]), ("long", "z"))
        self.assertEqual(out["undone"], words)
        self.assertEqual(out["typed"], words + " TYPED")
        self.assertEqual(out["kept"], words + " TYPED")
        self.assertEqual(json.loads(store.read_file(aid, "canvas.json"))["notes"]["long"]["text"], words + " TYPED")

    def test_a_comment_picked_on_an_artboard_still_waiting_lands_on_its_element(self):
        long = GUARDED.replace(">Kept</h1>", ">" + "word " * 12000 + "</h1>", 1)
        host = B.Host()
        self.addCleanup(host.close)
        boards = {name: {"x": 500 * i, "y": 0, "w": 400, "h": 300} for i, name in enumerate(["Main.dc.html", "Next.dc.html"])}
        aid = store.publish(title="Pick", type="design", files={
            "canvas.json": {"v": 3, "boards": boards, "order": list(boards)}, "Main.dc.html": long, "Next.dc.html": GUARDED})["id"]
        r = B.drive(f"await api.size(1300, 760); await api.go({json.dumps(host.url(aid))}, 2500)\n" + """
          return await api.frame(`(async () => {
            const next = __design.boards["Next.dc.html"], frame = next.frame, said = []
            // as it is before its turn: its iframe not in the page, nothing mounted
            frame.iframe.remove(); frame.mounted = frame.loaded = frame.ready = false
            addEventListener("message", e => { if (e.data && e.data.t === "picked") said.push(e.data) }, true)
            return new Promise(done => { window.hermes.on("comment-mode", () => setTimeout(() => {
              const box = next.wrap.getBoundingClientRect(), k = box.width / next.wrap.offsetWidth
              next.wrap.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: box.left + 230 * k, clientY: box.top + 120 * k }))
              frame.boot(); setTimeout(() => done(said), 2500)
            }, 50)); window.parent.__post("comment-mode", { on: true }) })
          })()`)""", timeout=60)
        self.assertIsNone(r.get("err"), r)
        self.assertEqual(len(r["out"]), 1, r)
        self.assertIn("Box", json.dumps(r["out"][0]))


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class SingleKeyTests(unittest.TestCase):
    def test_letters_in_an_artboard_follow_the_hosts_setting_and_altgr_is_no_shortcut(self):
        host = B.Host()
        self.addCleanup(host.close)
        aid = store.publish(title="Keys", type="design", files={
            "canvas.json": {"v": 3, "boards": {"Main.dc.html": {"x": 0, "y": 0, "w": 400, "h": 300}}, "order": ["Main.dc.html"]}, "Main.dc.html": GUARDED})["id"]
        r = B.drive(f"await api.size(1300, 760); await api.go({json.dumps(host.url(aid, lang='en'))}, 2000)\n" + """
          const hand = () => api.frame('document.getElementById("dc-view").classList.contains("is-hand")')
          const letter = async k => { await api.press(k, 'Key' + k.toUpperCase(), k.toUpperCase().charCodeAt(0), k); await api.sleep(200); return hand() }
          const altGr = () => api.frame('(() => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key: String.fromCharCode(92), ctrlKey: true, altKey: true, modifierAltGraph: true, bubbles: true, cancelable: true })); return document.querySelector(".is-bare") !== null })()')
          const at = await api.frame('(() => { const r = __design.boards["Main.dc.html"].frame.iframe.getBoundingClientRect(); return [r.left + r.width * .1, r.top + r.height * .1] })()')
          await api.mouse(3, 755); await api.sleep(500); await api.mouse(at[0], at[1], 2); await api.sleep(500); await api.key('Escape', 'Escape', 27); await api.sleep(300) // a text edit just ended: the focus stays in the artboard
          const inside = await api.frame('document.activeElement.localName'), out = { inside, on: await letter('h'), back: await letter('v') }
          await api.top('__post("single-keys", { on: false })'); await api.sleep(150)
          out.off = await letter('h')
          await api.top('__post("single-keys", { on: true })'); await api.sleep(150)
          out.again = await letter('h'); out.bare = await altGr()
          return out""", timeout=60)
        self.assertIsNone(r.get("err"), r)
        out = r["out"]
        self.assertEqual(out["inside"], "iframe")
        self.assertEqual({k: out[k] for k in ("on", "back", "off", "again", "bare")}, {"on": True, "back": False, "off": False, "again": True, "bare": False})


class PickReadyTests(unittest.TestCase):
    def test_a_pick_waits_for_the_artboards_drawn_not_their_pictures_and_fonts(self):
        # V6n: a click made soon after a design opened was held 4-6 s: until every artboard had settled (its pictures
        # decoded and fonts loaded, up to 4 s each, an artboard out of view never drawing its pictures). It waits for
        # the artboards mounted, which they say before settling.
        types = ROOT / "plugin" / "hermes_artifacts" / "types" / "design"
        frame, design = (types / "frame.js").read_text("utf-8"), (types / "design.js").read_text("utf-8")
        self.assertLess(frame.index('post({ t: "mounted" })'), frame.index("if (!st.ready) settle()"))
        pick = design[design.index("function pickWhenDrawn()"):]
        pick = pick[:pick.index("\n  }\n")]
        self.assertIn("f.whenMounted()", pick)
        self.assertNotIn("whenReady", pick)


if __name__ == "__main__":
    unittest.main()
