"""What is typed when the window goes (headless Chrome, the whole viewer): stored when Hermes reloads or closes right
after the last key, and nobody asks the person to stay. The plugin's REST routes are the real ones; ctx.rest is a
fetch here, where Hermes has its own way to the backend."""

import json
import time
import unittest

import _browser as B
import _dom as D
from hermes_artifacts import sheets, store
from test_page_comments import BOOT

EXPORTS = """
export { Viewer, openArtifact, $list, STRINGS }
export const start = ctx => { CTX = ctx }
// as register does
window.addEventListener('beforeunload', () => FRAME_SETS.forEach(F => postToPage(F.view, 'finish', null)))
"""
# The window's store as Hermes keeps it; window.__gone: the window is as good as closed, nothing leaves it any more.
STORE = """api.top(`(() => { const s = window.H.ctx.storage, rest = window.H.ctx.rest
  s.get = (k, other) => JSON.parse(localStorage.getItem('t.' + k)) ?? other ?? null
  s.set = (k, v) => { if (!window.__gone) localStorage.setItem('t.' + k, JSON.stringify(v)) }
  s.remove = k => { if (!window.__gone) localStorage.removeItem('t.' + k) }
  window.H.ctx.rest = (url, o) => window.__lost && o && o.body ? new Promise(() => {}) : rest(url, o) })()`)"""
EXAMPLES = D.ROOT / "examples"
BOARD = {"title": "Flow", "items": [{"id": "a", "type": "box", "text": "Survey"}]}
SHEET = {"title": "Budget", "sheets": [{"name": "Budget", "rows": [["Item", "Cost"], ["Panels", 182]]}]}
# type -> what to publish, the part to open for typing (frame JS), how many clicks open it
CASES = {
    "doc": ({"files": {"doc.md": "# Doc\n\nFirst words.\n"}}, 'document.querySelectorAll(".doc-blk")[1]', 1),
    "sheet": ({"files": {"sheet.json": SHEET}}, '[...document.querySelectorAll("#sh-grid .sh-c")].find(c => c.textContent.trim() === "Panels")', 2),
    "board": ({"files": {"board.json": BOARD}}, 'document.querySelector(".bd-it")', 2),
    "slides": ({"path": str(EXAMPLES / "slides")}, 'document.querySelector(".sl-clip .sl-canvas h1")', 2),
}
PART = {"id": "a", "kind": "box", "size": [1000, 500, 300], "name": "Plate"}
CANVAS = {"v": 3, "boards": {"Main.dc.html": {"x": 0, "y": 0, "w": 400, "h": 300}}, "order": ["Main.dc.html"],
          "notes": {"note": {"x": 0, "y": -160, "text": "Old", "kind": "title1", "size": 40}}}
HELD = {**CASES,
        "dashboard": ({"path": str(EXAMPLES / "dashboard")}, 'document.querySelector("[data-dash-field]")', 2),
        "design-system": ({"path": str(EXAMPLES / "design-system")}, 'document.querySelector(".ds-row[data-token] .ds-cin")', 1),
        "design": ({"files": {"canvas.json": CANVAS, "Main.dc.html": "<x-dc><p>Hello</p></x-dc>"}}, 'document.querySelector("[data-note=note]")', 2),
        "motion": ({"path": str(EXAMPLES / "motion")}, 'document.querySelector(".harbor-sub")', 2),
        "model": ({"files": {"model.json": {"title": "M", "parts": [PART]}}}, 'window.__model && __model.built() && (document.querySelector("[data-k=name]") || document.body)', 3)}
WORDS = {"design-system": "#1a2b3c"}
FIRST = {"dashboard": """[...document.querySelectorAll('.dash-pill button, #dash-bar button')].find(b => /Edit/.test(b.textContent + b.title + b.ariaLabel)).click()""",
         "motion": "__motion.pause(); __motion.seek(2.5)", "model": "__model.setSel(['a']); __model.panel.show('props')"}
LEAVE = {"reload": "await api.top('location.reload()'); await api.sleep(1500)", "close": "await api.close()"}


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class PageLeaving(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.host = B.Host()
        cls.host.files.update(D.viewer_files(EXPORTS))
        cls.addClassCleanup(cls.host.close)

    def leave(self, kind, way):
        content, part, clicks = CASES[kind]
        aid = self.aid = store.publish(title=kind, type=kind, **content)["id"]
        url = f"http://127.0.0.1:{self.host.port}/dom/index.html"
        result = B.drive(f"const URL = {json.dumps(url)}, AID = {json.dumps(aid)}, PART = {json.dumps(part)};" + BOOT + f"""
          await until(() => api.frame(`Boolean(${{PART}})`)); await api.sleep(800)
          const box = await boxOf(PART); await api.mouse(...await inTop(box[0] + Math.min(20, box[2] / 2), box[1] + box[3] / 2), {clicks}); await api.sleep(300)
          await api.type('Zebra'); {LEAVE[way]}""")
        self.assertIsNone(result.get("err"), result)
        for _ in range(20):
            if any(b"Zebra" in f.read_bytes() for f in store._dir(aid).rglob("*") if f.is_file()):
                return True
            time.sleep(0.1)
        return False

    def test_words_typed_are_stored_when_the_window_reloads_or_closes(self):
        for kind in CASES:
            for way in LEAVE:
                with self.subTest(kind=kind, way=way):
                    self.assertTrue(self.leave(kind, way))

    def closed_early(self, kind, wait, meanwhile=""):
        """Typed, and nothing gets out of the window from the first key on; `wait` ms later it is gone. Then opened again."""
        content, part, clicks = HELD[kind]
        aid = self.aid = store.publish(title=kind, type=kind, **content)["id"]
        url = f"http://127.0.0.1:{self.host.port}/dom/index.html"
        boot = BOOT.replace("  await api.top(`(async", "  await " + STORE + "\n  await api.top(`(async", 1).replace("const { M, R, jsx, ctx } = window.H;", "const { M, R, jsx, ctx } = window.H; M.start(ctx);")
        again = boot.split("  const until")[0] + "await api.sleep(3500)\n"
        result = B.drive(f"const URL = {json.dumps(url)}, AID = {json.dumps(aid)}, PART = {json.dumps(part)};" + boot + f"""
          await until(() => api.frame(`Boolean(${{PART}})`)); await api.sleep(1200)
          await api.frame({json.dumps(FIRST.get(kind, "0"))}); await api.sleep(500); await api.frame(`${{PART}}.scrollIntoView({{ block: 'center' }})`)
          const box = await boxOf(PART); await api.mouse(...await inTop(box[0] + Math.min(20, box[2] / 2), box[1] + box[3] / 2), {clicks}); await api.sleep(400)
          if ({json.dumps(kind == "design-system")}) await api.key('a', 'KeyA', 65, 2)
          await api.top('window.__lost = true'); await api.type({json.dumps(WORDS.get(kind, "Zebra"))}); await api.sleep({wait})
          await api.top('window.__gone = true'); const held = await api.top('localStorage.getItem("t.unsent")')
          {meanwhile}
          {again}
          return {{ held, notes: await api.top('window.__notes || []'), left: await api.top('localStorage.getItem("t.unsent")') }}""")
        self.assertIsNone(result.get("err"), result)
        word = WORDS.get(kind, "Zebra").encode()
        return result["out"], any(word in f.read_bytes() for f in store._dir(aid).rglob("*") if f.is_file()), aid

    def test_words_the_closing_window_could_not_save_are_saved_at_the_next_opening(self):
        for kind in HELD:
            with self.subTest(kind=kind):
                out, stored, aid = self.closed_early(kind, 450)
                self.assertTrue(stored, out)
                self.assertEqual((out["left"], out["notes"]), (None, []))

    def test_a_field_that_gives_its_words_only_when_left_survives_a_reload_that_cuts_its_save_off(self):
        # Hermes' main process makes a request that got out; in its web app it ends with the page, as here
        aid = store.publish(title="model", type="model", files={"model.json": {"title": "M", "parts": [PART]}})["id"]
        url = f"http://127.0.0.1:{self.host.port}/dom/index.html"
        boot = BOOT.replace("  await api.top(`(async", "  await " + STORE + "\n  await api.top(`(async", 1).replace("const { M, R, jsx, ctx } = window.H;", "const { M, R, jsx, ctx } = window.H; M.start(ctx);")
        field = 'document.querySelector("[data-k=name]")'
        result = B.drive(f"const URL = {json.dumps(url)}, AID = {json.dumps(aid)};" + boot + f"""
          await until(() => api.frame('Boolean(window.__model && __model.built())')); await api.sleep(800)
          await api.frame(`__model.setSel(['a']); __model.panel.show('props')`); await api.sleep(400)
          const box = await boxOf('{field}'); await api.mouse(...await inTop(box[0] + 20, box[1] + box[3] / 2), 1); await api.sleep(200)
          await api.key('a', 'KeyA', 65, 2); await api.type('Zebra'); await api.top('window.__lost = true; location.reload()'); await api.sleep(1500)
          const held = await api.top('localStorage.getItem("t.unsent")')
          {boot.split("  const until")[0]} await api.sleep(3500)
          return [held, await api.top('localStorage.getItem("t.unsent")')]""")
        self.assertIsNone(result.get("err"), result)
        self.assertIn("Zebra", result["out"][0] or "")
        self.assertIsNone(result["out"][1])
        self.assertIn(b"Zebra", store.read_file(aid, "model.json"))

    def test_a_held_copy_older_than_what_was_saved_since_changes_nothing(self):
        content, part, clicks = CASES["slides"]
        aid = store.publish(title="slides", type="slides", **content)["id"]
        url = f"http://127.0.0.1:{self.host.port}/dom/index.html"
        boot = BOOT.replace("  await api.top(`(async", "  await " + STORE + "\n  await api.top(`(async", 1).replace("const { M, R, jsx, ctx } = window.H;", "const { M, R, jsx, ctx } = window.H; M.start(ctx);")
        result = B.drive(f"const URL = {json.dumps(url)}, AID = {json.dumps(aid)}, PART = {json.dumps(part)};" + boot + f"""
          await until(() => api.frame(`Boolean(${{PART}})`)); await api.sleep(1200)
          const box = await boxOf(PART); await api.mouse(...await inTop(box[0] + 20, box[1] + box[3] / 2), {clicks}); await api.sleep(400)
          await api.type('Zebra'); await until(() => api.top('Boolean(localStorage.getItem("t.unsent"))'))
          const old = await api.top('localStorage.getItem("t.unsent")')
          await api.sleep(2500); await api.type('Newer'); await api.sleep(3000); const waits = await api.top('localStorage.getItem("t.unsent")')
          await api.top(`localStorage.setItem('t.unsent', ${{JSON.stringify(old)}})`)
          {boot.split("  const until")[0]} await api.sleep(3500)
          return {{ old, waits, left: await api.top('localStorage.getItem("t.unsent")'), notes: await api.top('window.__notes || []') }}""")
        self.assertIsNone(result.get("err"), result)
        out = result["out"]
        self.assertIn("Zebra", out["old"])
        self.assertNotIn("Newer", out["old"])
        self.assertEqual((out["waits"], out["left"], out["notes"]), (None, None, []))
        newest = "".join(f.read_text("utf-8") for f in (store.version_dir(aid) / "slides").glob("*.html"))
        self.assertIn("ZebraNewer", newest)

    def test_words_hermes_wrote_since_stay_and_the_persons_are_offered(self):
        def theirs():
            aid = self.aid
            sheets.apply(aid, [{"op": "set", "range": "A2", "values": [["Theirs"]]}], by="hermes", sheet="Budget", base_rev=sheets.load(aid)["sheets"][0]["rev"])
            return {}
        self.host.hooks["theirs"] = theirs
        out, _, aid = self.closed_early("sheet", 450, "await api.top('fetch(\"/hook/theirs\").then(r => r.json())')")
        self.assertEqual(sheets.load(aid)["sheets"][0]["cells"]["A2"], "Theirs")
        self.assertEqual(len(out["notes"]), 1)
        self.assertIn("Zebra", out["left"])  # until they are copied

    def test_the_words_of_a_window_still_open_are_left_to_it(self):
        keep = """await api.top(`navigator.locks.request('hermes-artifacts-window-other', () => new Promise(() => {}))
            && void localStorage.setItem('t.unsent', localStorage.getItem('t.unsent').replace(/"[a-z0-9]+[.]1"/, '"other.1"'))`)"""
        out, stored, _ = self.closed_early("sheet", 450, keep + """; const reload = api.go; api.go = async (url, ms) => { await reload(url, ms)
            await api.top(`void navigator.locks.request('hermes-artifacts-window-other', () => new Promise(() => {}))`) }""")
        self.assertFalse(stored)
        self.assertIn("other.1", out["left"])

    def test_words_left_while_the_gateway_is_silent_are_saved_when_the_artifact_is_opened_again(self):
        other = store.publish(title="Other", type="page", files={"index.html": "<p>Other</p>"})["id"]
        away = f"""await api.top('window.__gone = false'); await api.top(`window.H.M.openArtifact(window.H.ctx, {json.dumps(other)})`); await api.sleep(3000)
          const waiting = await api.top('localStorage.getItem("t.unsent")'); await api.top('window.__lost = false')
          await api.top(`window.H.M.openArtifact(window.H.ctx, ${{JSON.stringify(AID)}})`); await api.sleep(3000)
          return {{ held, waiting, left: await api.top('localStorage.getItem("t.unsent")') }}"""
        out, stored, _ = self.closed_early("sheet", 450, away)
        self.assertIn("Zebra", out["waiting"])
        self.assertEqual((stored, out["left"]), (True, None))

    def test_no_page_and_not_the_host_asks_to_stay(self):
        plugin = D.ROOT / "plugin"
        asking = [str(p.relative_to(plugin)) for p in plugin.rglob("*.js") if p.parent.name != "vendor"
                  and "returnValue" in p.read_text(encoding="utf-8")]
        self.assertEqual(asking, [])


if __name__ == "__main__":
    unittest.main()
