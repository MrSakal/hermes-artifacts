"""Comments on a plain page in the whole viewer (plugin.js's Viewer, the page in its frame, the plugin's REST routes;
headless Chrome): a comment stays on its element over a new version, or says that its place is gone."""

import json
import unittest

import _browser as B
import _dom as D
from hermes_artifacts import api, store

EXPORTS = "\nexport { Viewer, openArtifact, $list, $panel, $picking, $draft, $comments, STRINGS }\n"
PAGE = "<!doctype html><html><head><title>t</title></head><body><h2>Plan</h2>%s</body></html>"
FIRST = PAGE % "<p>Intro words</p><p>Costs rise in May.</p><p>Ends here</p>"
BOOT = """
  await api.size(1300, 800); await api.go(URL, 300)
  for (let i = 0; i < 50 && !(await api.top('Boolean(window.__ready)')); i++) await api.sleep(100)
  await api.top(`(async () => { const { M, R, jsx, ctx } = window.H; M.$list.set((await ctx.rest('/artifacts')).artifacts)
    M.openArtifact(ctx, ${JSON.stringify(AID)}); R.mount(() => jsx(M.Viewer, { ctx }), document.getElementById('root')) })()`)
  const until = async (ask, ms) => { for (const end = Date.now() + (ms || 9000); Date.now() < end;) { try { const got = await ask(); if (got) return got } catch (_) {} await api.sleep(80) } return null }
  await until(() => api.frame('document.readyState === "complete" && Boolean(window.hermes)')); await api.sleep(400)
  const inTop = async (x, y) => { const r = await api.top('(() => { const r = document.querySelector("[data-frame=shown] iframe").getBoundingClientRect(); return [r.left, r.top] })()'); return [r[0] + x, r[1] + y] }
  const boxOf = find => api.frame(`(() => { const r = (${find}).getBoundingClientRect(); return [r.left, r.top, r.width, r.height] })()`)
  const pinnedOn = () => api.frame(`(() => { const pin = document.querySelector('[data-hermes-pin]'); if (!pin || pin.style.display === 'none') return null
    const y = pin.getBoundingClientRect().top + 9; return [...document.querySelectorAll('p')].map(p => [Math.abs(p.getBoundingClientRect().top - y), p.textContent]).sort((a, b) => a[0] - b[0])[0][1] })()`)
"""


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class PageComments(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.host = B.Host()
        cls.host.files.update(D.viewer_files(EXPORTS))

    @classmethod
    def tearDownClass(cls):
        cls.host.close()

    def drive(self, aid, body):
        url = f"http://127.0.0.1:{self.host.port}/dom/index.html"
        r = B.drive(f"const URL = {json.dumps(url)}, AID = {json.dumps(aid)};" + BOOT + body)
        self.assertIsNone(r.get("err"), r)
        return r.get("out")

    def commented(self):
        """A page with a comment picked on "Costs rise in May." as a person does it."""
        aid = store.publish(title="Marks", type="page", files={"index.html": FIRST})["id"]
        self.drive(aid, """
          await api.top('window.H.M.$picking.set(true)'); await api.sleep(400)
          const at = await boxOf('document.querySelectorAll("p")[1]')
          await api.mouse(...await inTop(at[0] + 20, at[1] + 8)); await until(() => api.top('Boolean(document.querySelector("textarea"))'))
          await api.type('Check this'); await api.top('[...document.querySelectorAll("input[type=checkbox]")].forEach(b => b.checked && b.click())')
          await api.top('[...document.querySelectorAll("button")].find(b => b.textContent.trim() === window.__STRINGS.save).click()'); await api.sleep(500)""")
        return aid

    def test_a_word_is_tinted_and_its_comment_names_the_section_and_its_words(self):
        aid = store.publish(title="Word", type="page", files={"index.html": FIRST})["id"]
        out = self.drive(aid, """
          await api.top('window.H.M.$picking.set(true)'); await api.sleep(400)
          const word = await api.frame(`(() => { const r = document.createRange(), n = document.querySelectorAll('p')[1].firstChild; r.setStart(n, 6); r.setEnd(n, 10); const b = r.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2] })()`)
          const at = await inTop(...word); await api.pointer("mouseMoved", ...at); await api.sleep(150)
          const tinted = () => api.frame('[...(CSS.highlights.get("hermes-comment") || [])].map(String)')
          const hover = await tinted(); await api.mouse(...at); await until(() => api.top('Boolean(window.H.M.$draft.get())'))
          const label = await api.top('window.H.M.$draft.get().anchor.label'), kept = await tinted()
          await api.top('window.H.M.$draft.set(null)'); await api.sleep(200)
          return { hover, label, kept, after: await tinted() }""")
        self.assertEqual(out, {"hover": ["rise"], "label": "Plan \u203a \u201cCosts rise in May.\u201d", "kept": ["rise"], "after": []})

    def test_a_drag_comments_on_the_words_it_covers(self):
        page = FIRST.replace("<p>Intro words</p>", "<div><p>Intro words</p><a href='#x' onclick='window.hit=1'>Link text</a></div>")
        aid = store.publish(title="Region", type="page", files={"index.html": page})["id"]
        out = self.drive(aid, """
          await api.top('window.H.M.$picking.set(true)'); await api.sleep(400)
          const a = await boxOf('document.querySelector("div p")'), b = await boxOf('document.querySelector("a")')
          const from = await inTop(a[0] - 4, a[1] - 3), to = await inTop(b[0] + b[2] + 4, b[1] + b[3] + 3)
          await api.drag(from[0], from[1], to[0], to[1]); await until(() => api.top('Boolean(window.H.M.$draft.get())'))
          const d = await api.top('window.H.M.$draft.get().anchor')
          return { selector: d.selector, label: d.label, hit: await api.frame('window.hit || 0'), tint: await api.frame('[...CSS.highlights.get("hermes-comment")].map(String)') }""")
        self.assertEqual(out, {"selector": "div:nth-of-type(1)", "label": "Plan \u203a \u201cIntro words Link text\u201d", "hit": 0, "tint": ["Intro words", "Link text"]})

    def test_a_comment_follows_its_paragraph_past_3000_new_ones(self):
        aid = self.commented()
        rows = "".join(f"<p>Row {i} of a long page</p>" for i in range(3000))
        store.publish(aid=aid, title="Marks", type="page", files={"index.html": FIRST.replace("<p>Intro", rows + "<p>Intro")})
        out = self.drive(aid, """
          await until(() => api.frame('document.querySelectorAll("[data-hermes-pin]").length')); await api.frame('scrollTo(0, 1e7)'); await api.sleep(300)
          const on = await until(pinnedOn, 3000)
          return { on, off: await api.frame(`(() => { const words = document.createRange(); words.selectNodeContents([...document.querySelectorAll('p')].find(p => p.textContent === 'Costs rise in May.'))
            return Math.round(document.querySelector('[data-hermes-pin]').getBoundingClientRect().left - words.getBoundingClientRect().right) })()`) }""")
        self.assertEqual(out["on"], "Costs rise in May.")
        self.assertLess(abs(out["off"]), 12, out)  # by its words, as the pin was while it was written: not at the paragraph's far end

    def test_a_removed_paragraph_says_its_place_is_gone_and_marks_no_other(self):
        aid = self.commented()
        gone = FIRST.replace("<p>Costs rise in May.</p>", "").replace("Ends here", "Wholly other matter")
        store.publish(aid=aid, title="Marks", type="page", files={"index.html": gone})
        out = self.drive(aid, """
          await api.top('window.H.M.$panel.set(true)')
          const said = await until(() => api.top('document.getElementById("root").innerText.includes("Its place is gone in this version")'), 12000)
          return { said, marks: await api.frame('document.querySelectorAll("[data-hermes-pin]").length'), show: await api.top('[...document.querySelectorAll("aside button")].some(b => b.textContent.trim() === window.__STRINGS.show)') }""")
        self.assertEqual(out, {"said": True, "marks": 0, "show": False})

    def test_one_made_before_its_neighbours_were_kept_stays_with_its_words(self):
        aid = store.publish(title="Old", type="page", files={"index.html": FIRST.replace("<p>Intro", "<p>Put before</p><p>Intro")})["id"]
        api.handle("POST", f"artifacts/{aid}/comments", {}, {"text": "old", "anchor": {"selector": "p:nth-of-type(2)", "text": "Costs rise in May."}})
        self.assertEqual(self.drive(aid, "return await until(pinnedOn)"), "Costs rise in May.")


if __name__ == "__main__":
    unittest.main()
