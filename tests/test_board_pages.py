"""The board's pages in a real browser: the list under the top left button, one page drawn at a time, what goes from one
page to another, undo of each page action as one step, and Hermes at work on another page."""

import json
import sys
import unittest
from pathlib import Path

import _tmp  # noqa: F401  (this run's temporary files go in one folder, removed at exit)

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tests"))
sys.path.insert(0, str(ROOT / "plugin"))
import _browser as B  # noqa: E402
from hermes_artifacts import boards, store  # noqa: E402

PAGES = [{"name": "", "items": [{"id": "a", "type": "box", "text": "Alpha", "x": 0, "y": 0, "w": 180, "h": 80}, {"id": "b", "type": "box", "text": "Beta", "x": 400, "y": 0, "w": 180, "h": 80},
                                {"id": "c", "type": "box", "text": "Gamma", "x": 0, "y": 300, "w": 180, "h": 80}, {"id": "ab", "type": "arrow", "from": "a", "to": "b"},
                                {"id": "ac", "type": "arrow", "from": "a", "to": "c"}]},
         {"name": "Second", "items": [{"id": "d", "type": "box", "text": "Alpha two", "x": 0, "y": 0, "w": 180, "h": 80, "locked": True},
                                      {"id": "e", "type": "note", "text": "Echo", "x": 400, "y": 0}, {"id": "de", "type": "arrow", "from": "d", "to": "e"}]},
         {"name": "Third", "items": []}]
HELPERS = r"""
  const hook = n => api.top('fetch("/hook/' + n + '").then(r => r.json())')
  const until = async (e, ms) => { for (let t = 0; t < (ms || 6000); t += 50) { const v = await api.frame(e).catch(() => null); if (v) return v; await api.sleep(50) } return api.frame(e) }
  const spot = async sel => { const r = await api.frame('(() => { const r = document.querySelector(' + JSON.stringify(sel) + ').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })()'); return r }
  const click = async (sel, n) => { const p = await spot(sel); await api.mouse(p[0], p[1], n); await api.sleep(250) }
  const key = async (k, code, vk, mods) => { await api.key(k, code, vk, mods); await api.sleep(250) }
  const undo = () => key('z', 'KeyZ', 90, 2), redo = () => key('z', 'KeyZ', 90, 10)
  const row = id => '.bd-pagerow[data-page="' + id + '"]'
  const drawn = () => api.frame('[...document.querySelectorAll(".bd-it")].map(e => e.dataset.id).sort().join()')
  const names = () => api.frame('[...document.querySelectorAll(".bd-pageopen")].map(e => (e.getAttribute("aria-current") ? "*" : "") + e.textContent).join()')
  const button = () => api.frame('document.querySelector(".bd-pagebtn").textContent')
  const choose = async words => { await api.frame('[...document.querySelectorAll(".kit-menu button")].filter(b => b.textContent.startsWith(' + JSON.stringify(words) + ')).pop().click()'); await api.sleep(250) }
  const more = async id => { await click(row(id)); await click(row(id) + ' .kit-btn') }
  const toasts = () => api.top('__ops.filter(o => o.op === "notify").map(o => JSON.stringify(o.args)).join("|")')
  const saved = () => api.sleep(700)
"""


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class BoardPages(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.host = B.Host()
        cls.addClassCleanup(cls.host.close)

    def setUp(self):
        self.aid = store.publish(title="Pages", type="board", files={"board.json": {"title": "Pages", "pages": PAGES}})["id"]
        self.host.hooks = {"pages": self.pages}

    def hermes(self, name, *ops):
        self.host.hooks[name] = lambda: boards.apply(self.aid, list(ops), by="hermes", base_rev=boards.load(self.aid)["rev"])

    def pages(self):
        """{page id: its item ids}, with the names in order."""
        board = boards.load(self.aid)
        return {"names": [p["name"] for p in board["pages"]], **{p["id"]: ",".join(it["id"] for it in board["items"] if it.get("page", "p1") == p["id"]) for p in board["pages"]}}

    def drive(self, script, lang="en"):
        r = B.drive(f"await api.size(1200, 800); await api.go({json.dumps(self.host.url(self.aid, lang=lang))}, 600)\n" + HELPERS
                    + "await until('document.querySelector(\".bd-pagebtn\") && document.querySelector(\".bd-pagebtn\").textContent.startsWith(\"3\")'); await api.sleep(400)\n" + script)
        self.assertIsNone(r.get("err"), r)
        self.assertEqual(r["logs"], [])
        return r.get("out")

    def test_one_page_is_shown_and_the_list_turns_them(self):
        out = self.drive("""
          const o = { first: [await button(), await drawn()] }
          await click('.bd-pagebtn'); o.list = await names()
          await click(row('p2')); o.second = [await button(), await drawn(), await names()]
          await key('Escape', 'Escape', 27); o.closed = await api.frame('!document.querySelector(".bd-pages")')
          await api.mouse(600, 600); await key('PageDown', 'PageDown', 34); o.third = [await button(), await drawn()]
          await key('PageDown', 'PageDown', 34); await key('PageUp', 'PageUp', 33); o.back = await button(); await saved()
          o.view = await api.top('__ops.filter(x => x.op === "view").pop().args.context.page')
          return o""")
        self.assertEqual(out, {"first": ["3Page 1", "a,ab,ac,b,c"], "list": "*Page 1,Second,Third", "second": ["3Second", "d,de,e", "Page 1,*Second,Third"], "closed": True,
                               "third": ["3Third", ""], "back": "3Second", "view": "p2"})
        self.assertEqual(boards.load(self.aid)["rev"], 1)  # looking changes nothing

    def test_add_name_and_undo(self):
        out = self.drive("""
          const o = {}
          await click('.bd-pagebtn'); await click('.bd-newpage')
          o.typing = await api.frame('[document.activeElement.value, document.activeElement.selectionEnd]')
          await api.type('Plans'); await key('Enter', 'Enter', 13); o.named = await names()
          await key('F2', 'F2', 113); await api.type('Nothing'); await key('Escape', 'Escape', 27); o.kept = await names()
          await api.mouse(600, 600); await api.mouse(600, 600); await key('s', 'KeyS', 83); await api.mouse(600, 400); await api.sleep(300); await api.type('On the new page'); await key('Escape', 'Escape', 27)
          await saved(); o.saved = await hook('pages')
          for (let i = 0; i < 4; i++) await undo()
          await saved(); o.undone = [await hook('pages'), await button()]
          await redo(); o.again = await button()
          return o""")
        self.assertEqual((out["typing"], out["named"], out["kept"]), (["Page 4", 6], "Page 1,Second,Third,*Plans", "Page 1,Second,Third,*Plans"))
        self.assertEqual(out["saved"]["names"], ["", "Second", "Third", "Plans"])
        self.assertEqual(len([v for k, v in out["saved"].items() if k not in ("names", "p1", "p2", "p3") and v]), 1)  # the note is on the new page
        self.assertEqual(out["undone"], [{"names": ["", "Second", "Third"], "p1": "a,b,c,ab,ac", "p2": "d,e,de", "p3": ""}, "3Page 1"])
        self.assertEqual(out["again"], "4Page 4")

    def test_reorder_by_drag_and_by_the_keys(self):
        out = self.drive("""
          const o = {}
          await click('.bd-pagebtn'); const from = await spot(row('p3') + ' .bd-pageopen'), to = await spot(row('p1') + ' .bd-pageopen')
          await api.drag(from[0], from[1], to[0], to[1] - 12); await api.sleep(300); o.dragged = await names()
          await click(row('p3')); await key('ArrowDown', 'ArrowDown', 40, 1); o.moved = await names()
          await undo(); await undo(); o.undone = await names(); await saved()
          return o""")
        self.assertEqual(out, {"dragged": "Third,*Page 1,Second", "moved": "Page 1,*Third,Second", "undone": "*Page 1,Second,Third"})
        self.assertEqual([p["id"] for p in boards.load(self.aid)["pages"]], ["p1", "p2", "p3"])

    def test_duplicate_and_delete_bring_all_back(self):
        out = self.drive("""
          const o = {}
          await click('.bd-pagebtn'); await more('p2'); await choose('Duplicate page'); await saved()
          o.copy = [await button(), await hook('pages'), await api.frame('!document.querySelector(".bd-pages")'), (await drawn()).split(',').length]
          await undo(); await saved(); o.uncopied = await hook('pages')
          await click('.bd-pagebtn'); await more('p2'); await choose('Delete page')
          o.asks = await api.frame('document.querySelector(".bd-confirm p").textContent'); await click('.bd-confirm .bd-pri'); await saved()
          o.gone = [await button(), await hook('pages')]
          await more('p3'); await choose('Delete page'); await saved(); o.empty = [await button(), await api.frame('!!document.querySelector(".bd-confirm")')]
          await undo(); await undo(); await saved(); o.back = [await button(), await hook('pages')]
          return o""")
        full = {"names": ["", "Second", "Third"], "p1": "a,b,c,ab,ac", "p2": "d,e,de", "p3": ""}
        self.assertEqual((out["copy"][0], out["copy"][1]["names"], out["copy"][2:]), ("4Second copy", ["", "Second", "Second copy", "Third"], [True, 3]))
        self.assertEqual(out["uncopied"], full)
        self.assertIn("Its 3 items will be deleted too", out["asks"])
        self.assertEqual(out["gone"], ["2Page 1", {"names": ["", "Third"], "p1": "a,b,c,ab,ac", "p3": ""}])
        self.assertEqual(out["empty"], ["Page 1", False])
        self.assertEqual(out["back"], ["3Second", full])
        self.assertTrue(next(it for it in boards.load(self.aid)["items"] if it["id"] == "d")["locked"])

    def test_items_go_to_another_page_with_their_arrows(self):
        out = self.drive("""
          const o = {}
          const a = await spot('[data-id=a]'), b = await spot('[data-id=b]')
          await api.drag(a[0] - 130, a[1] - 70, b[0] + 130, b[1] + 70); await api.sleep(300)
          await key('F10', 'F10', 121, 8); await api.frame('[...document.querySelectorAll(".kit-menu button")].find(b => b.textContent.startsWith("Move")).click()'); await api.sleep(200)
          await choose('To “Second”'); await saved()
          o.moved = [await drawn(), await hook('pages')]
          await undo(); await saved(); o.undone = [await drawn(), await hook('pages')]
          return o""")
        self.assertEqual(out["moved"], ["c", {"names": ["", "Second", "Third"], "p1": "c", "p2": "a,b,ab,d,e,de", "p3": ""}])
        self.assertEqual(out["undone"], ["a,ab,ac,b,c", {"names": ["", "Second", "Third"], "p1": "a,b,c,ab,ac", "p2": "d,e,de", "p3": ""}])

    def test_find_names_the_other_pages(self):
        out = self.drive("""
          const o = {}
          await api.mouse(600, 600); await key('f', 'KeyF', 70, 2); await api.type('Alpha'); await api.sleep(300)
          o.here = [await api.frame('document.querySelectorAll(".bd-found").length'), await api.frame('document.querySelector(".bd-elsewhere").textContent')]
          await click('.bd-elsewhere .kit-btn'); o.there = [await button(), await api.frame('[...document.querySelectorAll(".bd-found")].map(e => e.dataset.id).join()'), await api.frame('document.querySelector(".bd-elsewhere").textContent')]
          return o""")
        self.assertEqual(out, {"here": [1, "On other pages:Second (1)"], "there": ["3Second", "d", "On other pages:Page 1 (1)"]})

    def test_hermes_on_another_page_and_the_page_taken_away(self):
        self.hermes("elsewhere", {"op": "set", "id": "e", "text": "Echo by Hermes"}, {"op": "page", "id": "p2", "name": "Plans"})
        self.hermes("takes", {"op": "delete_page", "id": "p3"})
        self.hermes("moves", {"op": "move", "ids": ["c"], "page": "p2"})
        out = self.drive("""
          const o = {}, news = async n => { await hook(n); await api.top('__post("board", {})'); await api.sleep(700) }
          await click('.bd-pagebtn'); await news('elsewhere'); o.names = await names(); o.same = await drawn()
          await click(row('p3')); await news('takes'); o.taken = [await button(), await drawn()]
          await click(row('p1')); await news('moves'); o.left = await drawn()
          await click(row('p2')); o.there = await drawn()
          return o""")
        self.assertEqual(out, {"names": "*Page 1,Plans,Third", "same": "a,ab,ac,b,c", "taken": ["2Plans", "d,de,e"], "left": "a,ab,b", "there": "c,d,de,e"})

    def test_undo_of_a_page_keeps_what_hermes_did_since(self):
        self.hermes("names", {"op": "page", "id": "p2", "name": "Named by Hermes"})
        self.host.hooks["adds"] = lambda: boards.apply(self.aid, [{"op": "add", "page": "Page 4", "items": [{"id": "h1", "type": "note", "text": "Mine"}]}], by="hermes")
        out = self.drive("""
          const news = async n => { await hook(n); await api.top('__post("board", {})'); await api.sleep(700) }
          await click('.bd-pagebtn'); await click(row('p2')); await key('F2', 'F2', 113); await api.type('Mine'); await key('Enter', 'Enter', 13); await saved()
          await news('names'); await undo(); await saved()
          const o = [await names(), await toasts()]
          await click('.bd-newpage'); await key('Enter', 'Enter', 13); await saved(); await news('adds'); await undo(); await saved()
          return o.concat(await names())""")
        self.assertIn("Named by Hermes", out[0])
        self.assertIn("Hermes changed this since", out[1])
        self.assertIn("Page 4", out[2])
        self.assertIn("h1", [it["id"] for it in boards.load(self.aid)["items"]])

    def test_the_last_page_opens_again_and_links_and_comments_lead_to_theirs(self):
        out = self.drive(f"""
          const o = {{}}
          await click('.bd-pagebtn'); await click(row('p2')); await api.sleep(300)
          await api.go({json.dumps(self.host.url(self.aid, lang='en'))}, 600); await until('!!document.querySelector(".bd-pagebtn") && document.querySelectorAll(".bd-it").length > 0'); await api.sleep(500)
          o.again = [await button(), await drawn()]
          await api.top('__post("goto", {{ part: "b" }})'); await api.sleep(400); o.item = [await button(), await api.frame('document.querySelector(".bd-sel").dataset.id')]
          await api.top('__post("goto", {{ part: "page:p3" }})'); await api.sleep(400); o.page = await button()
          return o""")
        self.assertEqual(out, {"again": ["3Second", "d,de,e"], "item": ["3Page 1", "b"], "page": "3Third"})

    def test_exports_of_the_page_and_of_all(self):
        out = self.drive("""
          const told = await api.top('__ops.filter(x => x.op === "chrome" && x.args.exports).pop().args.exports.map(x => x.label)')
          const before = await drawn()
          for (const id of ['svg', 'svg-all', 'png-all']) { await api.top('__post("export", { id: "' + id + '" })'); await api.sleep(700) }
          const made = await api.top('__ops.filter(x => x.op === "download").map(x => [x.args.name, typeof x.args.content === "string" ? x.args.content : ""])')
          return { told, made, same: before === await drawn() }""")
        self.assertEqual(out["told"], ["PNG picture (this page)", "SVG drawing (this page)", "PNG picture (all pages)", "SVG drawing (all pages)"])
        self.assertTrue(out["same"])
        self.assertEqual(len(out["made"]), 3)
        one, every = out["made"][0][1], out["made"][1][1]
        self.assertTrue("Gamma" in one and "Echo" not in one)
        self.assertTrue(all(word in every for word in ("Gamma", "Echo", "Second")) and "Third" not in every)

    def test_an_earlier_version_has_its_own_pages(self):
        self.hermes("adds", {"op": "page", "name": "Late"}, {"op": "add", "items": [{"id": "z", "type": "note", "text": "Zeta"}]})
        out = self.drive("""
          await hook('adds'); await api.top('__post("board", {})'); await until('document.querySelector(".bd-pagebtn").textContent.startsWith("4")')
          await api.mouse(600, 600); for (let i = 0; i < 3; i++) await key('PageDown', 'PageDown', 34)
          const o = { late: [await button(), await drawn()] }
          await api.top('window.__post("view-command", { id: "history" })'); await api.sleep(600)
          await api.frame('[...document.querySelectorAll(".bd-snap")].pop().click()'); await api.sleep(600); o.then = [await button(), await drawn()]
          await click('.bd-pagebtn'); o.list = [await names(), await api.frame('!!document.querySelector(".bd-newpage,.bd-pagerow .kit-btn")')]; await click(row('p2')); o.turned = await drawn()
          await api.frame('document.querySelectorAll(".bd-banner .kit-btn")[1].click()'); await api.sleep(500); o.now = [await button(), await drawn()]
          return o""")
        self.assertEqual(out, {"late": ["4Late", "z"], "then": ["3Page 1", "a,ab,ac,b,c"], "list": ["*Page 1,Second,Third", False], "turned": "d,de,e", "now": ["4Late", "z"]})

    def test_a_comments_show_opens_the_items_page(self):
        out = self.drive("""
          await api.top(`__post("pins", [{ selector: '[data-id="e"]', n: 1 }])`); await api.sleep(600)
          const o = [await api.frame('document.querySelectorAll("[data-hermes-pin]").length && getComputedStyle(document.querySelector("[data-hermes-pin]")).display')]
          await api.top(`__post("flash", { selector: '[data-id="e"]' })`); await api.sleep(600)
          return o.concat(await button(), await api.frame('getComputedStyle(document.querySelector("[data-hermes-pin]")).display'))""")
        self.assertEqual((out[0] in (0, "none"), out[1], out[2] != "none"), (True, "3Second", True), out)

    def test_hungarian(self):
        self.assertEqual(self.drive("await click('.bd-pagebtn'); return [await button(), await api.frame('document.querySelector(\".bd-newpage\").textContent')]", lang="hu"), ["31. oldal", "Új oldal"])


if __name__ == "__main__":
    unittest.main()
