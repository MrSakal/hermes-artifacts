"""A person's text is never cut without a word (live round 8b): a field over its limit keeps all of it, says how many
characters are too many and does not save or send; the server refuses what it would not keep whole."""

import json
import unittest

import _browser as B
import _dom as D
import test_words_kept as words_kept
from hermes_artifacts import api, store
from test_design_system import EXAMPLE
from test_page_comments import FIRST

EXPORTS = words_kept.EXPORTS.replace("export { $kept,", "export { RenameDialog, $kept,")
HELPERS = """
  const say = over => top(`window.__STRINGS.tooLong(${over})`)
  const shows = async over => (await top('document.body.innerText')).includes(await say(over))
  const erase = async n => { for (let i = 0; i < n; i++) await api.press('Backspace', 'Backspace', 8) ; await api.sleep(200) }
  const off = find => top(`(${find}).disabled`)
"""


class ServerLimits(unittest.TestCase):
    def test_what_would_not_be_kept_whole_is_refused(self):
        aid = store.publish(title="Long", type="page", files={"index.html": FIRST})["id"]
        whole = store.comment_add(aid, "x" * store.COMMENT_MAX)
        self.assertEqual(len(whole["text"]), store.COMMENT_MAX)
        for add in (lambda: store.comment_add(aid, "x" * (store.COMMENT_MAX + 1)), lambda: store.comment_edit(aid, whole["id"], "y" * (store.COMMENT_MAX + 1))):
            with self.assertRaises(store.Refusal):
                add()
        self.assertEqual([c["text"] for c in store.comments_list(aid)], [whole["text"]])
        for field in ("title", "description"):
            api.handle("POST", f"artifacts/{aid}/meta", {}, {field: "n" * api.META_TEXT_MAX})
            with self.assertRaises(api.ApiError):
                api.handle("POST", f"artifacts/{aid}/meta", {}, {field: "n" * (api.META_TEXT_MAX + 1)})
            self.assertEqual(store.get_meta(aid)[field], "n" * api.META_TEXT_MAX)

    def test_what_goes_along_with_a_request_reaches_hermes_whole(self):
        ref = "[page a " + "d" * 8000 + "]"
        store.chat_note_add("about this", ref, "chat")
        self.assertEqual(store.chat_note_take("about this", "chat"), ref)


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class LongWords(unittest.TestCase):
    page = words_kept.WordsKept.page

    @classmethod
    def setUpClass(cls):
        cls.host = B.Host()
        cls.host.files.update(D.viewer_files(EXPORTS))

    @classmethod
    def tearDownClass(cls):
        cls.host.close()

    def drive(self, aid, body):
        return words_kept.WordsKept.drive(self, aid, HELPERS + body)

    def test_a_comment_over_the_limit_stays_whole_and_waits(self):
        aid = self.page()
        out = self.drive(aid, """
          await act('M.$picking.set(true)'); await api.sleep(300)
          const at = await boxOf('document.querySelectorAll("p")[1]'); await api.mouse(...await inTop(at[0] + 20, at[1] + 8)); await api.sleep(400)
          await api.type('c'.repeat(4003)); await api.sleep(300)
          const kept = (await valueOf(commentBox)).length, said = await shows(3), saveOff = await off(byText('Save'))
          await api.press('Enter', 'Enter', 13, '\\r'); await api.sleep(600); const still = (await valueOf(commentBox) || '').length
          await erase(3); const quiet = !(await shows(3)); await press(byText('Save')); await until(async () => await valueOf(commentBox) === null)
          return { kept, said, saveOff, still, quiet }""")
        self.assertEqual(out, {"kept": 4003, "said": True, "saveOff": True, "still": 4003, "quiet": True})
        self.assertEqual([len(c["text"]) for c in store.comments_list(aid)], [4000])

    def test_an_edited_comment_over_the_limit_stays_whole_and_waits(self):
        aid = self.page()
        store.comment_add(aid, "First")
        out = self.drive(aid, """
          await act('M.$panel.set(true)'); await until(() => top(`Boolean(${byText('Reply')})`))
          await press('document.querySelector("[aria-label=\\'" + window.__STRINGS.commentActions + "\\']")')
          await press('[...document.querySelectorAll("button, [role=menuitem]")].find(b => b.textContent.trim() === window.__STRINGS.editComment)')
          await press('document.querySelector("aside textarea")'); await api.type('e'.repeat(4000)); await api.sleep(300)
          return { kept: (await valueOf('document.querySelector("aside textarea")')).length, said: await shows(5), saveOff: await off(byText('Save')) }""")
        self.assertEqual(out, {"kept": 4005, "said": True, "saveOff": True})

    def test_a_request_over_the_limit_stays_whole_and_waits(self):
        out = self.drive(self.page(), """
          await press('document.querySelector("[data-ha-ask]")'); await api.sleep(200); await api.type('a'.repeat(4002)); await api.sleep(300)
          const asked = 'document.querySelector("[data-ha-ask-panel] input")', kept = (await valueOf(asked)).length, said = await shows(2), sendOff = await off(button('askSend'))
          await api.press('Enter', 'Enter', 13, '\\r'); await api.sleep(500); const none = (await submitted()).length
          await erase(2); await api.press('Enter', 'Enter', 13, '\\r'); await until(async () => (await submitted()).length)
          return { kept, said, sendOff, none, sent: (await submitted())[0].text.endsWith('a'.repeat(4000)) }""")
        self.assertEqual(out, {"kept": 4002, "said": True, "sendOff": True, "none": 0, "sent": True})

    def test_a_title_and_a_description_over_the_limit_stay_whole_and_wait(self):
        aid = self.page()
        out = self.drive(aid, """
          await act('window.H.R.mount(() => window.H.jsx(M.RenameDialog, { ctx, art: M.$list.get().find(a => a.title === "Kept"), details: true, onClose: () => { window.__closed = true } }), document.getElementById("root"))')
          await until(() => top('Boolean(document.querySelector("[role=dialog] textarea"))'))
          await press('document.querySelector("[role=dialog] textarea")'); await api.type('d'.repeat(304)); await api.sleep(300)
          const about = (await valueOf('document.querySelector("[role=dialog] textarea")')).length, said = await shows(4), saveOff = await off('[...document.querySelectorAll("[role=dialog] button")].at(-1)')
          await erase(4); await press('document.querySelector("[role=dialog] input")'); await api.type('t'.repeat(304)); await api.sleep(300)
          const title = (await valueOf('document.querySelector("[role=dialog] input")')).length, titleSaid = await shows(4)
          await api.press('Enter', 'Enter', 13, '\\r'); await api.sleep(300)
          return { about, said, saveOff, title, titleSaid, closed: await top('Boolean(window.__closed)') }""")
        self.assertEqual(out, {"about": 304, "said": True, "saveOff": True, "title": 304, "titleSaid": True, "closed": False})

    def test_the_headers_title_over_the_limit_stays_whole_and_waits(self):
        aid = store.publish(path=str(EXAMPLE), title="Kept", type="design-system")["id"]  # others are renamed in Edit details
        out = self.drive(aid, """
          await press('document.querySelector("[aria-haspopup=menu][title=Kept]")'); await press(byText('Rename', 'button, [role=menuitem]')); await api.sleep(200)
          const name = 'document.querySelector("input[aria-label=Rename]")'
          await press(name); await api.type('t'.repeat(300)); await api.sleep(300)
          const kept = (await valueOf(name)).length, said = await shows(4)
          await api.press('Enter', 'Enter', 13, '\\r'); await api.sleep(300); const still = (await valueOf(name) || '').length
          await erase(4); await api.press('Enter', 'Enter', 13, '\\r'); await until(async () => await valueOf(name) === null)
          await api.sleep(500); return { kept, said, still }""")
        self.assertEqual(out, {"kept": 304, "said": True, "still": 304})
        self.assertEqual(len(store.get_meta(aid)["title"]), 300)


if __name__ == "__main__":
    unittest.main()
