"""Words the person wrote are never lost and never sent twice: a new comment, a reply, an edited comment and the chat
box over an artifact outlive another artifact opening; a message whose send failed stays with the person."""

import json
import unittest

import _browser as B
import _dom as D
import test_page_ask
from hermes_artifacts import store
from test_page_comments import FIRST

EXPORTS = test_page_ask.EXPORTS.replace("export { Viewer,", "export { $kept, $chat, $comments, closeArtifact, loadComments, toChat, Viewer,").replace(
    "return method === 'session.create'", """if (method === 'prompt.submit' && window.__fail) throw new Error('timed out')
    return method === 'session.create'""").replace("  watchAsks(ctx)", """  window.__drafts = []
  host.composer.setDraft = (id, text) => { if (window.__noComposer) throw new Error('no composer'); window.__drafts.push([id, text]); return Promise.resolve(true) }
  host.state.focusedSessionId = atom('another'); host.state.activeSessionId = atom(null)
  watchAsks(ctx)""")
HELPERS = """
  const typeIn = async (find, text) => { await press(find); await api.type(text); await api.sleep(150) }
  const act = code => top(`(async () => { const { M, ctx } = window.H; ${code} })()`)
  const go = async id => { await act(`M.openArtifact(ctx, ${JSON.stringify(id)})`)
    await until(() => api.frame('document.readyState === "complete" && Boolean(window.hermes)')); await api.sleep(700) }
  const byText = (text, scope) => `[...document.querySelectorAll('${scope || 'button'}')].find(b => b.textContent.trim() === ${JSON.stringify(text)})`
  const commentBox = 'document.querySelector("textarea[aria-label=Comment]")'
  const valueOf = find => top(`(${find})?.value ?? null`)
  const sendBox = 'document.querySelector("input[type=checkbox]")', ticked = () => top(`${sendBox}.checked`)
  const pins = () => top(`[...document.querySelectorAll('[role=button][title=Comment]')].map(p => { const r = p.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })`)
"""


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class WordsKept(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.host = B.Host()
        cls.host.files.update(D.viewer_files(EXPORTS))

    @classmethod
    def tearDownClass(cls):
        cls.host.close()

    def drive(self, aid, body):
        url = f"http://127.0.0.1:{self.host.port}/dom/index.html"
        r = B.drive(f"const URL = {json.dumps(url)}, AID = {json.dumps(aid)};" + test_page_ask.START + HELPERS + body)
        self.assertIsNone(r.get("err"), r)
        return r.get("out")

    def page(self, title="Kept", html=FIRST):
        return store.publish(title=title, type="page", files={"index.html": html})["id"]

    def test_a_new_comment_waits_at_its_part_while_another_artifact_is_open(self):
        aid, other = self.page(html=FIRST.replace("</body>", "<div style='height:3000px'></div></body>")), self.page("Other")
        out = self.drive(aid, f"const OTHER = {json.dumps(other)};" + """
          await act('M.$picking.set(true)'); await api.sleep(300)
          const at = await boxOf('document.querySelectorAll("p")[1]'); await api.mouse(...await inTop(at[0] + 20, at[1] + 8)); await api.sleep(400)
          await api.type('half a page of comment'); await press(sendBox)
          await go(OTHER); const elsewhere = { pins: (await pins()).length, box: await valueOf(commentBox) }
          await act('M.closeArtifact()'); await go(AID)
          const back = await until(async () => { const found = await pins(); return found.length ? found : null }, 4000) || []
          await api.frame('scrollTo(0, 10)'); await api.sleep(400); const scrolled = await pins()
          if (scrolled.length) await api.mouse(...scrolled[0]); await api.sleep(300)
          return { elsewhere, back, scrolled, words: await valueOf(commentBox), send: await ticked() }""")
        self.assertFalse(out["send"])  # not to Hermes: the person's choice comes back too
        self.assertEqual(out["elsewhere"], {"pins": 0, "box": None})
        self.assertEqual(len(out["back"]), 1, out)
        self.assertAlmostEqual(out["back"][0][1] - out["scrolled"][0][1], 10, delta=2)
        self.assertEqual(out["words"], "half a page of comment")

    def test_a_new_comment_whose_part_is_gone_is_in_the_list(self):
        aid, other = self.page(), self.page("Other")
        out = self.drive(aid, f"const OTHER = {json.dumps(other)};" + """
          await act('M.$picking.set(true)'); await api.sleep(300)
          const at = await boxOf('document.querySelectorAll("p")[1]'); await api.mouse(...await inTop(at[0] + 20, at[1] + 8)); await api.sleep(400)
          await api.type('about May'); await api.sleep(150); await go(OTHER)
          await go(AID); await api.frame('document.querySelectorAll("p")[1].remove()'); await api.sleep(1500)
          const gonePins = (await pins()).length
          await act('M.$panel.set(true)'); await api.sleep(300)
          await press(byText('about May', 'aside button span')); await api.sleep(300)
          return { gonePins, words: await valueOf(commentBox) }""")
        self.assertEqual(out, {"gonePins": 0, "words": "about May"})

    def test_a_reply_an_edit_and_the_chat_box_keep_their_words(self):
        aid, other = self.page(), self.page("Other")
        store.comment_add(aid, "First thought")
        out = self.drive(aid, f"const OTHER = {json.dumps(other)};" + """
          await act('M.$panel.set(true)'); await until(() => top(`Boolean(${byText('Reply')})`))
          await press(byText('Reply')); await typeIn(commentBox, 'my reply'); await press(sendBox)
          await press('document.querySelector("[aria-label=\\'" + window.__STRINGS.commentActions + "\\']")')
          await press('[...document.querySelectorAll("button, [role=menuitem]")].find(b => b.textContent.trim() === window.__STRINGS.editComment)')
          const editBox = 'document.querySelector("textarea[aria-label=\\'" + window.__STRINGS.editComment + "\\']")'
          await typeIn(editBox, ' changed')
          await go(OTHER); await go(AID); await until(() => top(`Boolean(${byText('First thought', 'aside div')} || ${editBox})`))
          const send = await ticked(), reply = await valueOf(commentBox), edit = await valueOf(editBox)
          await act('M.$panel.set(false); M.$chat.set("float")'); const chatBox = 'document.querySelector("[role=dialog] textarea")'
          await until(() => top(`Boolean(${chatBox})`)); await api.sleep(300); await typeIn(chatBox, 'to the chat')
          await act('M.$chat.set("off")'); await go(OTHER); await go(AID); await act('M.$chat.set("float")'); await api.sleep(400)
          return { send, reply, edit, chat: await valueOf(chatBox) }""")
        self.assertEqual((out["reply"], out["send"]), ("my reply", False))
        self.assertIn("changed", out["edit"] or "")
        self.assertEqual(out["chat"], "to the chat")

    def test_a_request_whose_answer_was_lost_goes_to_no_other_chat(self):
        out = self.drive(self.page(), """
          await act('window.__fail = true; window.__mode = await M.toChat("change the title", true, M.$list.get().find(a => a.title === "Kept"))')
          return { mode: await top('window.__mode'), sent: (await submitted()).map(x => x.session_id), drafts: await top('window.__drafts'), notes: await top('window.__notes'), said: await top('window.__STRINGS.sendUnsure') }""")
        self.assertEqual((out["mode"], out["sent"]), ("draft", ["run1"]))
        self.assertEqual(out["drafts"], [["chat1", "change the title"]])
        self.assertIn(out["said"], out["notes"])

    def test_a_chat_message_that_failed_is_back_in_the_box(self):
        out = self.drive(self.page(), """
          await act('window.__fail = true; M.$chat.set("float")'); const chatBox = 'document.querySelector("[role=dialog] textarea")'
          await until(() => top(`Boolean(${chatBox})`)); await api.sleep(300); await typeIn(chatBox, 'make it blue')
          await api.press('Enter', 'Enter', 13, '\\r'); await until(async () => (await submitted()).length); await api.sleep(300)
          return { sent: (await submitted()).length, box: await valueOf(chatBox) }""")
        self.assertEqual(out, {"sent": 1, "box": "make it blue"})

    def test_a_comment_stored_is_not_stored_again_when_its_message_fails(self):
        aid = self.page()
        out = self.drive(aid, """
          await act('window.__fail = window.__noComposer = true; M.$picking.set(true)'); await api.sleep(300)
          const at = await boxOf('document.querySelectorAll("p")[1]'); await api.mouse(...await inTop(at[0] + 20, at[1] + 8)); await api.sleep(400)
          await api.type('only once'); await api.sleep(150); const save = byText('Save')
          await press(save); await until(() => top('(window.__notes || []).length'), 20000); if (await top(`Boolean(${save})`)) { await press(save); await api.sleep(1200) }
          return { box: await valueOf(commentBox), notes: await top('window.__notes'), said: await top('window.__STRINGS.notDelivered') }""")
        self.assertEqual([c["text"] for c in store.comments_list(aid)], ["only once"])
        self.assertIsNone(out["box"])
        self.assertIn(out["said"], out["notes"])


if __name__ == "__main__":
    unittest.main()
