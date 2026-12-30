"""Ask Hermes over a free-form page in the whole viewer (headless Chrome): the round button, pointing at a part, the
running card with Stop, and Undo of what the request changed. The chat's gateway is a stand-in; the plugin's REST
routes are the real ones."""

import json
import os
import unittest
from unittest import mock

import _browser as B
import _dom as D
from hermes_artifacts import asks, docs, store
from test_page_comments import BOOT, FIRST
from test_type_pages_browser import MONTHS

EXPORTS = """
export { Viewer, openArtifact, $list, $panel, $picking, $draft, $asks, $askBox, STRINGS, host }
export function begin(ctx) {
  CTX = ctx
  const on = {}
  ctx.onEvent = (type, fn) => { (on[type] = on[type] || []).push(fn) }
  ctx.i18n = { t: (k, ...a) => { const v = STRINGS.en[k]; return typeof v === 'function' ? v(...a) : v ?? k } }
  T = ctx.i18n.t
  window.__sent = []
  host.request = async (method, args) => { window.__sent.push([method, args]); return method === 'session.create' || method === 'session.resume' ? { session_id: 'run1', stored_session_id: 'chat1' } : {} }
  window.__say = (type, payload) => (on[type] || []).forEach(fn => fn({ type, session_id: 'run1', payload }))
  watchAsks(ctx)
}
"""
START = BOOT.replace("M.openArtifact", "M.begin(ctx); M.openArtifact") + """
  const top = api.top, button = name => `[...document.querySelectorAll('[data-ha-ask-panel] button')].find(b => b.getAttribute('aria-label') === window.__STRINGS.${name})`
  const words = () => top('(document.querySelector("[data-ha-ask-panel]") || { innerText: "" }).innerText')
  const press = async find => { const r = await top(`(() => { const r = (${find}).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })()`); await api.mouse(...r); await api.sleep(150) }
  const submitted = () => top('window.__sent.filter(x => x[0] === "prompt.submit").map(x => x[1])')
"""


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class PageAsk(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.host = B.Host()
        cls.host.files.update(D.viewer_files(EXPORTS))

    @classmethod
    def tearDownClass(cls):
        cls.host.close()

    def drive(self, aid, body):
        url = f"http://127.0.0.1:{self.host.port}/dom/index.html"
        r = B.drive(f"const URL = {json.dumps(url)}, AID = {json.dumps(aid)};" + START + body)
        self.assertIsNone(r.get("err"), r)
        return r.get("out")

    def test_a_part_pointed_at_is_asked_about_and_the_run_stopped(self):
        aid = store.publish(title="Ask", type="page", files={"index.html": FIRST})["id"]
        shots = os.environ.get("HA_SHOTS")
        shot = (lambda name: f"await api.shot({json.dumps(os.path.join(shots, name))});") if shots else lambda name: ""
        out = self.drive(aid, shot("ask-0.png") + """
          await press('document.querySelector("[data-ha-ask]")'); await press(button('askPoint')); await api.sleep(300)
          const at = await boxOf('document.querySelectorAll("p")[1]'); await api.mouse(...await inTop(at[0] + 20, at[1] + 8)); await api.sleep(400)
          const ring = await api.frame('Boolean(document.querySelector("[data-hermes-ring]"))'), draft = await top('Boolean(window.H.M.$draft.get())')
          await api.type('Say June'); await api.sleep(100); """ + shot("ask-1.png") + """
          await api.press('Enter', 'Enter', 13, '\\r'); await until(async () => (await submitted()).length)
          const sent = (await submitted())[0]
          await top('window.__say("message.delta", { text: "of another turn" })'); const before = await words()
          await top('window.__say("message.start", {}); window.__say("tool.start", { name: "ha_publish" })'); await api.sleep(100); const step = await words()
          await top('window.__say("message.delta", { text: "Now it says June" })'); await api.sleep(100); const running = await words(); """ + shot("ask-2.png") + """
          await press(button('askStop')); const stopped = await top('window.__sent.some(x => x[0] === "session.interrupt" && x[1].session_id === "run1")')
          return { ring, draft, sent, before, step, running, stopped }""")
        self.assertTrue(out["ring"])
        self.assertFalse(out["draft"])
        self.assertEqual((out["sent"]["session_id"], out["sent"]["text"]), ("run1", 'In "Ask" (Costs rise in May.): Say June'))
        self.assertNotIn("of another turn", out["before"])
        self.assertIn("Changing it…", out["step"])
        self.assertIn("Now it says June", out["running"])
        self.assertTrue(out["stopped"])

    def test_undo_takes_the_requests_change_back(self):
        aid = store.publish(title="Undo", type="page", files={"index.html": FIRST})["id"]

        def marked_then_changed(artifact, mark=asks.mark):  # Hermes' turn, once the request is marked
            before = mark(artifact)
            store.publish(aid=artifact, title="Undo", type="page", files={"index.html": FIRST.replace("May", "June")})
            return before

        with mock.patch.object(asks, "mark", marked_then_changed):
            out = self.drive(aid, """
              await press('document.querySelector("[data-ha-ask]")'); await api.type('Say June'); await api.press('Enter', 'Enter', 13, '\\r')
              await until(async () => (await submitted()).length)
              await top('window.__say("message.start", {}); window.__say("message.complete", { text: "I changed May to June.", status: "complete" })')
              const changed = await until(() => api.frame('document.body.textContent.includes("June")')), done = await words()
              await press(button('undo')); const back = await until(() => api.frame('document.body.textContent.includes("May")'))
              await api.sleep(200); return { changed, done, back, undone: await words(), text: await top('window.H.M.$askBox.get().text') }""")
        self.assertTrue(out["changed"] and out["back"], out)
        self.assertIn("I changed May to June.", out["done"])
        self.assertIn("Undone.", out["undone"])
        self.assertEqual(out["text"], "")

    # type -> what to publish, what to click first (frame JS), the type's Ask button, then what the composer says it is
    # about, the chat's message for "Double it", what its reference names, and what the inbox keeps
    EXAMPLES = D.ROOT / "examples"
    OWN_ASKS = {
        "design": (str(EXAMPLES / "design"), [], ".dc-ask-btn", "Lumen Coffee: first round", 'In "Own" (Lumen Coffee: first round): Double it', '"artboard":null', None),
        "dashboard": (MONTHS, ['document.querySelectorAll(".dash-pill button")[1]', 'document.querySelector(".c-chart")'], ".dash-ask-btn", "Value per month", 'In "Own" (Value per month): Double it', '"part":"Value per month"', None),
        "design-system": (str(EXAMPLES / "design-system"), ['document.querySelector("[data-nav=colors]")'], ".ds-ask", "Colors", 'In "Own" (Colors): Double it', '"section":"colors"', None),
        "doc": (str(EXAMPLES / "doc"), [], ".doc-pill > :last-child", "Own", 'In "Own" (Own): Double it', '"tab":', None),
        "slides": (str(EXAMPLES / "slides"), [], ".sl-ask", "Slide 1", 'In "Own" (Slide 1): Double it', '"slide":', None),
        "motion": (str(EXAMPLES / "motion"), [], ".mo-ask", "Harbor Lights", 'In "Own" (Harbor Lights): Double it', '"filmTime":', None),
        "model": ({"parts": [{"id": "slab", "kind": "box", "size": [1000, 800, 200]}]}, [], ".md-ask", "Own", 'In "Own" (Own): Double it', '"file":"model.json"', None),
        "board": ({"items": [{"id": "n1", "type": "note", "text": "Survey"}]}, ['document.querySelector(".bd-it")'], ".bd-asktb",
                  "Sticky note: Survey", 'About "Own": Double it', "items n1", {"ids": ["n1"]}),
        "sheet": ({"sheets": [{"name": "Costs", "rows": [["Item", "Cost"], ["Panels", 182]]}]},
                  ['[...document.querySelectorAll("#sh-grid .sh-c")].find(c => c.textContent.trim() === "182")'], "#sh-tools .sh-ask",
                  "B2", 'About "Own" (B2): Double it', "range B2", {"range": "B2", "selection": "182"}),
    }

    def test_a_types_own_ask_opens_the_composer_about_its_selection_and_sends_what_it_did(self):
        for kind, (content, parts, button, label, text, ref, kept) in self.OWN_ASKS.items():
            with self.subTest(kind=kind):
                aid = store.publish(title="Own", type=kind, **({"path": content} if isinstance(content, str) else {"files": {f"{kind}.json": content}}))["id"]
                shots = os.environ.get("HA_SHOTS")
                shot = f"await api.shot({json.dumps(os.path.join(shots, f'ask-{kind}.png'))});" if shots else ""
                out = self.drive(aid, f"const PARTS = {json.dumps(parts)}, BUTTON = {json.dumps(f'document.querySelector({json.dumps(button)})')};" + """
                  const click = async find => { const at = await boxOf(find); await api.mouse(...await inTop(at[0] + at[2] / 2, at[1] + at[3] / 2)); await api.sleep(300) }
                  await until(() => api.frame(`Boolean(${[BUTTON, ...PARTS].join(' && ')})`), 30000); await until(() => top('Boolean(document.querySelector("[data-frame=shown] iframe"))'), 30000); await api.sleep(1200)
                  for (const part of PARTS) { await click(part); await api.sleep(900) } // (a page scrolls to the part)
                  await click(BUTTON); await api.type('Double it'); await api.sleep(150)
                  const typed = await top('window.H.M.$askBox.get()'), draft = await top('window.H.ctx.storage.get("askDrafts")'); """ + shot + """
                  await press(button('close')); const gone = await top('window.H.ctx.storage.get("askDrafts")'), unsent = (await submitted()).length
                  await top(`window.H.ctx.storage.set("askDrafts", { ${JSON.stringify(AID)}: "Double it" })`)  // as a reload leaves it
                  await click(BUTTON); const again = await top('window.H.M.$askBox.get().text'), waiting = (await submitted()).length
                  await api.mouse(...await inTop(700, 260)); await api.sleep(300); const outside = await top('(window.H.M.$askBox.get() || {}).text') // a click beside it keeps the words
                  await top('document.querySelector("[data-ha-ask-panel] input").focus()')
                  await api.press('Enter', 'Enter', 13, '\\r'); await until(async () => (await submitted()).length)
                  const running = await until(() => top('(document.querySelector("[data-ha-ask-entry]") || {}).innerText'))
                  return { typed, draft, outside, gone, unsent, again, waiting, sent: await submitted(), running }""")
                self.assertEqual((out["typed"]["target"]["label"], out["typed"]["text"], out["draft"][aid]), (label, "Double it", "Double it"))
                self.assertEqual((out["outside"], out["gone"].get(aid), out["unsent"], out["again"], out["waiting"]), ("Double it", None, 0, "Double it", 0))
                self.assertEqual([sent["text"] for sent in out["sent"]], [text])
                self.assertIn(ref, store.chat_note_take(text, "chat1"))
                if kept:
                    item = store.inbox_list(aid)[-1]
                    self.assertEqual({name: item["data"][name] for name in kept}, kept)
                self.assertIn(label, out["running"])

    def test_a_docs_ask_about_selected_words_goes_as_its_edit_request(self):
        aid = store.publish(title="Own", type="doc", files={"doc.md": "# Head\n\nSome words"})["id"]
        out = self.drive(aid, """
          await until(() => api.frame('document.querySelectorAll(".doc-blk[data-block]").length === 2')); await until(() => top('Boolean(document.querySelector("[data-frame=shown] iframe"))')); await api.sleep(800)
          const block = await boxOf('document.querySelectorAll(".doc-blk[data-block]")[1]'); await api.mouse(...await inTop(block[0] + 20, block[1] + 10)); await api.sleep(300)
          await api.frame('getSelection().selectAllChildren(document.querySelectorAll(".doc-blk[data-block]")[1].firstElementChild)'); await api.sleep(400)
          const ask = await boxOf('document.querySelector(".doc-pill > :last-child")'); await api.mouse(...await inTop(ask[0] + 10, ask[1] + 10)); await api.sleep(300)
          const target = await top('window.H.M.$askBox.get().target'); await api.type('Shorter'); await api.press('Enter', 'Enter', 13, '\\r')
          await until(async () => (await submitted()).length); return { target, sent: await submitted() }""")
        block = docs.read(aid)["blocks"][1]["id"]
        self.assertEqual((out["target"]["label"], out["target"]["selector"]), ("Some words", "#blk-" + block))
        item = store.inbox_list(aid)[-1]
        self.assertEqual((item["text"], item["data"]["kind"], item["data"]["blocks"], item["data"]["selection"]), ("Shorter", "edit", [block], "Some words"))
        self.assertIn(block, store.chat_note_take(out["sent"][0]["text"], "chat1"))

    def test_the_button_stays_where_it_is_dragged_and_a_page_opens_the_composer(self):
        aid = store.publish(title="Drag", type="page", files={"index.html": FIRST.replace("Intro words", "<button onclick='hermes.askHere({label: &quot;Total&quot;})'>Why</button>")})["id"]
        out = self.drive(aid, """
          const spot = () => top('(() => { const r = document.querySelector("[data-ha-ask]").getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)] })()')
          const from = await spot(); await api.drag(from[0] + 20, from[1] + 20, from[0] - 280, from[1] - 180); await api.sleep(200)
          const to = await spot(), opened = await top('Boolean(window.H.M.$askBox.get())')
          const why = await boxOf('document.querySelector("button")'); await api.mouse(...await inTop(why[0] + 8, why[1] + 8))
          const box = await until(() => top('window.H.M.$askBox.get()'))
          return { moved: [to[0] - from[0], to[1] - from[1]], opened, label: box.target.label }""")
        self.assertEqual(out, {"moved": [-300, -200], "opened": False, "label": "Total"})


if __name__ == "__main__":
    unittest.main()
