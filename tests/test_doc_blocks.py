"""A doc page's blocks, links and chips: toggles, folded sections, quotes, whole blocks picked, pictures, the link field
and card, the "@" and ":" menus, the calendar, and what Suggesting mode proposes or refuses (types/doc/blocks.js,
links.js, chips.js, doc.js)."""

import json
import subprocess
import unittest

import _browser as B
from hermes_artifacts import docs
import test_doc_steps as steps

DOC = steps.PLUGIN / "hermes_artifacts" / "types" / "doc"
PIXEL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
MD = "# Title\n\nFirst words\n\n## Part\n\nInside one\n\nInside two\n\n## Other part\n\nLast words"
HELPERS = r"""
const enter = async mod => { await (mod ? api.key('Enter', 'Enter', 13, mod) : api.press('Enter', 'Enter', 13, '\r')); await api.sleep(250) }
const key = async (name, code, mod) => { await api.key(name, name, code, mod || 0); await api.sleep(200) }
const letter = async (l, mod) => { await api.key(l, 'Key' + l.toUpperCase(), l.toUpperCase().charCodeAt(0), mod); await api.sleep(250) }
const picked = () => api.frame('[...document.querySelectorAll("#doc-page .is-picked")].map(e => e.innerText.trim())')
const shown = () => api.frame('[...document.querySelectorAll("#doc-page .doc-blk[data-block]")].filter(e => e.offsetHeight).map(e => e.innerText.replace(/\\s+/g, " ").trim())')
const labels = () => api.frame('[...document.querySelectorAll(".doc-rmenu:not([hidden]) .doc-rm-item")].map(b => (b.querySelector(":scope > span:not(.doc-rm-noicon)") || b).textContent)')
const saved = () => api.sleep(1100)
const selectWord = async n => { await caretAt(n); await api.key('ArrowLeft', 'ArrowLeft', 37, 10); await api.sleep(300) }
"""


@unittest.skipUnless(B.NODE, "node is not installed")
class WordsTests(unittest.TestCase):
    """What needs no page: addresses, a picture's parts, the Markdown read back."""

    def node(self, body):
        script = "global.window = {}; for (const f of ['markdown', 'links', 'chips', 'blocks']) require(process.argv[1] + '/' + f + '.js'); console.log(JSON.stringify((() => {" + body + "})()))"
        r = subprocess.run([B.NODE, "-e", script, str(DOC)], capture_output=True, text=True, encoding="utf-8", timeout=30)
        self.assertEqual(r.returncode, 0, r.stderr)
        return json.loads(r.stdout)

    def test_an_address_is_made_whole_or_refused(self):
        got = self.node("return ['example.com', 'example.com/a?b#c', 'localhost:3000', 'https://a.hu', 'anna@example.com', 'mailto:a@b.hu', '#part', 'javascript:alert(1)', 'file:///c:/x', 'data:text/html,x', 'two words', 'word', '', 'https://'].map(window.docLinks.address)")
        self.assertEqual(got, ["https://example.com", "https://example.com/a?b#c", "https://localhost:3000", "https://a.hu", "mailto:anna@example.com", "mailto:a@b.hu", "#part"] + [None] * 7)

    def test_a_pictures_parts_are_kept_as_markdown(self):
        got = self.node("""const {readPicture: read, writePicture: write} = window.docBlocks;
          return [read('![A](doc:x.png)'), write({alt: 'A [b]', src: 'doc:x.png', caption: 'Say "hi"', width: 50, align: 'center'}), read('[![A](doc:x.png "C")]{.w-50 .center}'), read('words ![A](x)'), read('[![A](x)'), write(read('![A](x)'))]""")
        self.assertEqual(got[0], {"alt": "A", "src": "doc:x.png", "caption": "", "width": 0, "align": ""})
        self.assertEqual(got[1], "[![A (b)](doc:x.png \"Say 'hi'\")]{.w-50 .center}")
        self.assertEqual(got[2], {"alt": "A", "src": "doc:x.png", "caption": "C", "width": 50, "align": "center"})
        self.assertEqual(got[3:], [None, None, "![A](x)"])
        for text in ("![A](doc:x.png)", got[1]):
            self.assertEqual(docs.block_kind(text), "image")

    def test_an_export_shows_toggles_and_pictures(self):
        got = self.node("return window.md.html(window.md.parse('> [!toggle]- More\\n> inside\\n\\n[![A](https://a.hu/x.png \"C\")]{.w-50 .center}\\n\\n[go](#more)'))")
        self.assertIn("<details><summary>More</summary><p>inside</p></details>", got)
        self.assertIn('<figure class="pic pic-center"><img data-pic=".w-50 .center" style="width:50%"', got)
        self.assertIn("<figcaption>C</figcaption>", got)
        self.assertIn('<a href="#more">go</a>', got)


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class BlockTests(unittest.TestCase):
    setUpClass = steps.PageUndoTests.__dict__["setUpClass"]
    tearDownClass = steps.PageUndoTests.__dict__["tearDownClass"]

    def page(self, body, md=MD, setup=None):
        return steps.PageUndoTests.run_page(self, HELPERS + "const out = []\n" + body + "\nawait saved(); return out", md=md, setup=setup)

    def test_a_toggle_is_made_filled_left_and_read_back(self):
        stored, out, _ = self.page("""
          await caretAt(1); await enter(); await api.type('/'); await api.type('toggle'); await api.sleep(250); await enter()
          await api.type('More'); await enter(); await api.type('one'); await enter(); await api.type('two'); await enter(); await enter(); await api.type('after')
          await saved(); out.push(await shown())
          await api.clickIn('document.querySelector(".toggle-chev")'); await api.sleep(300); out.push(await shown())""", md="# T\n\nWords")
        self.assertEqual(stored, ["# T", "Words", "> [!toggle]- More\n> one\n> \n> two", "after"])
        self.assertEqual(out, [["T", "Words", "More one two", "after"], ["T", "Words", "More", "after"]])

    def test_enter_and_backspace_in_a_quote_and_a_callout(self):
        stored, _, _ = self.page("""
          await caretAt(1); await enter(); await api.type('more'); await enter(); await enter(); await api.type('out'); await saved()
          await caretAt(3, false); await key('Backspace', 8)""", md="# T\n\n> quoted\n\n> [!TIP]\n> advice")
        self.assertEqual(stored, ["# T", "> quoted\n> \n> more", "out", "advice"])

    def test_ctrl_enter_leaves_code_and_ticks_a_task(self):
        stored, _, _ = self.page("""
          await api.clickIn('document.querySelector("pre code")'); await enter(2); await api.type('after'); await saved()
          await api.clickIn('document.querySelector("li")'); await key('End', 35); await enter(2)""", md="# T\n\n```\ncode\n```\n\n- [ ] task")
        self.assertEqual(stored, ["# T", "```\ncode\n```", "after", "- [x] task"])

    def test_a_section_folds_and_opens_for_what_is_in_it(self):
        stored, out, _ = self.page("""
          const top = () => api.frame(`Math.round(${block(2)}.firstElementChild.getClientRects()[0].top)`)
          await caretAt(2); const before = await top(); await enter(3); out.push(await shown()); out.push(Math.abs(await top() - before) <= 2)
          await letter('f', 2); await api.type('Inside two'); await api.sleep(400); out.push(await shown()); await key('Escape', 27)
          const r = await api.frame(`(() => { const b = ${block(2)}.getBoundingClientRect(); return [b.left + 30, b.top + b.height / 2] })()`)
          await api.pointer('mouseMoved', ...r); await api.sleep(250); await api.clickIn('document.querySelector(".doc-g-fold")'); await api.sleep(200); out.push(await shown())
          await api.clickIn('document.querySelector(".doc-fold-more")'); await api.sleep(200); out.push(await shown())""")
        every = ["Title", "First words", "Part", "Inside one", "Inside two", "Other part", "Last words"]
        folded = ["Title", "First words", "Part", "Other part", "Last words"]
        self.assertTrue(out.pop(1), "the folded heading jumped")
        self.assertEqual(out, [folded, every, folded, every])
        self.assertEqual(stored, docs.split_markdown(MD))

    def test_picked_blocks_move_copy_and_go_together(self):
        stored, out, _ = self.page("""
          await caretAt(3); await api.key('ArrowDown', 'ArrowDown', 40, 8); await api.sleep(200); out.push(await picked())
          await api.key('ArrowUp', 'ArrowUp', 38, 10); await api.sleep(500); out.push(await texts())
          await undo(); out.push(await texts())
          await caretAt(3); await api.key('ArrowDown', 'ArrowDown', 40, 8); await api.sleep(200)
          out.push(await api.frame(`(() => { const d = new DataTransfer(); document.getElementById("doc-page").dispatchEvent(new ClipboardEvent("copy", {bubbles: true, cancelable: true, clipboardData: d})); return d.getData("text/plain") })()`))
          await key('Delete', 46); await api.sleep(400); out.push(await texts())""")
        self.assertEqual(out[0], ["Inside one", "Inside two"])
        self.assertEqual(out[1], ["Title", "First words", "Inside one", "Inside two", "Part", "Other part", "Last words"])
        self.assertEqual(out[2], ["Title", "First words", "Part", "Inside one", "Inside two", "Other part", "Last words"])
        self.assertEqual(out[3], "Inside one\n\nInside two")
        self.assertEqual(out[4], ["Title", "First words", "Part", "Other part", "Last words"])
        self.assertEqual(stored, ["# Title", "First words", "## Part", "## Other part", "Last words"])

    def test_a_drag_over_blocks_and_ctrl_a_twice_pick_them(self):
        _, out, _ = self.page("""
          const spot = n => api.frame(`(() => { const b = (${block(n)}).firstElementChild.getBoundingClientRect(); return [b.left + 20, b.top + b.height / 2] })()`)
          await api.drag(...await spot(1), ...await spot(3)); await api.sleep(200); out.push(await picked(), await api.frame('String(getSelection())'))
          await key('Escape', 27); await caretAt(1); await letter('a', 2); out.push((await picked()).length); await letter('a', 2); out.push((await picked()).length)""")
        self.assertEqual(out, [["First words", "Part", "Inside one"], "", 0, 7])

    def test_a_picture_gets_its_width_place_and_caption(self):
        stored, out, _ = self.page("""
          await api.clickIn('document.querySelector("#doc-page img")'); await api.sleep(200); out.push((await picked()).length)
          await key('ContextMenu', 93); out.push(await labels()); await item('Width'); await item('50%')
          await api.clickIn('document.querySelector("#doc-page img")'); await key('ContextMenu', 93); await item('Align'); await item('Align centre')
          await api.clickIn('document.querySelector("#doc-page img")'); await key('ContextMenu', 93); await item('Caption'); await api.type('The site'); await enter()
          out.push(await api.frame('(() => { const i = document.querySelector("#doc-page img"), p = i.parentNode; return [Math.round(i.offsetWidth / p.offsetWidth * 100), getComputedStyle(p).textAlign, p.innerText.trim()] })()'))""",
                                   md=f"# T\n\n![Plan]({PIXEL})\n\nEnd")
        self.assertEqual(out[0], 1)
        self.assertEqual(out[1][-5:], ["Align", "Width", "Description", "Caption", "Delete"])
        self.assertEqual(out[2], [50, "center", "The site"])
        self.assertEqual(stored[1], f'[![Plan]({PIXEL} "The site")]{{.w-50 .center}}')

    def test_the_width_handle_follows_its_picture(self):
        _, out, _ = self.page("""
          const gap = () => api.frame('(() => { const g = document.querySelector(".doc-pic-size"), i = document.querySelector("#doc-page img"); if (g.hidden) return "hidden"; const a = g.getBoundingClientRect(), b = i.getBoundingClientRect(); return Math.round(Math.abs(a.top + 20 - (b.top + b.height / 2)) + Math.abs(a.left + 12 - b.right)) })()')
          const over = async () => { const r = await api.frame('(() => { const b = document.querySelector("#doc-page img").getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2] })()'); await api.pointer('mouseMoved', ...r); await api.sleep(250) }
          await over(); out.push(await gap()); await api.frame(block(0) + '.style.paddingTop = "60px"'); await api.sleep(200); out.push(await gap())
          await over(); await api.size(1000, 800); await api.sleep(300); out.push(await gap())
          await over(); await api.frame(block(1) + '.innerHTML = "<p>gone</p>"'); await api.sleep(200); out.push(await api.frame('document.querySelector(".doc-pic-size").hidden'))""", md=f"# T\n\n[![Plan]({PIXEL})]{{.w-25}}\n\nEnd")
        self.assertEqual(out[0], 0)
        self.assertIn(out[1], (0, "hidden"))
        self.assertIn(out[2], (0, "hidden"))
        self.assertTrue(out[3])

    def test_a_link_is_made_shown_changed_and_removed(self):
        stored, out, aid = self.page("""
          await selectWord(1); await letter('k', 2); await api.type('javascript:x'); await enter(); out.push(await api.frame('!!document.querySelector(".doc-link.is-bad")'))
          await letter('a', 2); await api.type('example.com'); await enter(); await saved(); out.push(await api.frame('document.querySelector("#doc-page a").getAttribute("href")'))
          await key('Home', 36); await api.clickIn('document.querySelector("#doc-page a")'); await api.sleep(200); out.push(await api.frame('document.querySelector(".doc-link-card").innerText.trim()'))
          await api.clickIn('document.querySelector(".doc-link-card [title=\\'Edit link\\']")'); await api.sleep(200); await letter('a', 2); await api.type('other'); await api.sleep(150)
          out.push(await labels()); await key('ArrowDown', 40); await enter(); await saved(); out.push(await texts())""")
        self.assertEqual(out[:3], [True, "https://example.com", "example.com\nhttps://example.com"])
        self.assertEqual(out[3], ["Other part"])
        self.assertEqual(stored[1], "First [words](#other-part)")
        stored, _, _ = self.page("""await api.clickIn('document.querySelector("#doc-page a")'); await api.sleep(200); await api.clickIn('document.querySelector(".doc-link-card [title=\\'Remove link\\']")')""", md="# T\n\n[words](https://a.hu)")
        self.assertEqual(stored[1], "words")

    def test_the_at_menu_and_its_choices(self):
        stored, out, aid = self.page("""
          await caretAt(1); await api.type(' @'); await api.sleep(250); out.push(await labels())
          await api.type('stat'); await api.sleep(200); await enter(); out.push(await api.frame('document.querySelector("#doc-page .chip").innerText.trim()'), await labels())
          await item('Blocked'); await saved(); out.push(await api.frame('document.querySelector("#doc-page .chip").className'))
          await caretAt(4); await api.type(' @'); await api.type('checkl'); await api.sleep(200); await enter(); await saved()
          await caretAt(6, false); await api.type('@'); await api.type('tod'); await api.sleep(200); await enter()""")
        self.assertEqual(out[0], ["Hermes", "Someone else…", "Date", "Today's date", "Tomorrow's date", "Yesterday's date", "Dropdown", "Status", "Priority", "Yes or no", "Checklist item"])
        self.assertEqual(out[1:3], ["Status\n▾", ["Not started", "In progress", "Blocked", "Done", "Add option", "Edit options…"]])
        self.assertIn("c-red", out[3])
        self.assertEqual(stored[1], "First words {{select:Status=Blocked}}")
        self.assertEqual(stored[4], "- [ ] Inside two")
        self.assertRegex(stored[6], r"^\{\{date:\d{4}-\d\d-\d\d\}\} Last words$")  # what stood after the caret stays
        self.assertEqual(docs.read(aid)["selects"], {"Status": ["Not started", "In progress", "Blocked", "Done"]})

    def test_the_calendar_and_the_emoji_list(self):
        stored, out, _ = self.page("""
          await api.clickIn('document.querySelector("#doc-page .chip")'); await api.sleep(250)
          out.push(await api.frame('document.querySelector(".doc-cal-head").innerText.trim()'), await api.frame('document.activeElement.dataset.day'))
          await key('PageDown', 34); await key('ArrowRight', 39); await enter(); await saved()
          await caretAt(2); await api.type(' :ro'); await api.type('c'); await api.sleep(250); out.push(await labels()); await enter()""", md="# T\n\nBy {{date:2026-01-31}}\n\nGo")
        self.assertEqual(out, ["January 2026", "2026-01-31", [":rocket:"]])
        self.assertEqual(stored[1:], ["By {{date:2026-03-01}}", "Go 🚀"])

    def test_suggesting_proposes_a_move_and_refuses_what_it_cannot(self):
        stored, out, aid = self.page("""
          await api.clickIn('document.querySelector(".doc-mode")'); await api.sleep(200); await api.clickIn('[...document.querySelectorAll(".kit-menu button")].find(b => /Suggesting/.test(b.textContent))'); await api.sleep(400)
          await caretAt(1); await api.key('ArrowDown', 'ArrowDown', 40, 10); await api.sleep(900); out.push(await texts(), await api.frame('[...document.querySelectorAll(".doc-card.is-sug .doc-card-text")].map(e => e.textContent)'))
          await api.key('W', 'KeyW', 87, 9); await api.sleep(300); out.push(await api.frame('document.documentElement.classList.contains("doc-wide")'), await said())
          await api.frame('document.querySelector("[data-decide=accept]").click()'); await api.sleep(900); out.push(await texts())""")
        self.assertEqual(out[0], ["Title", "First words", "Part", "Inside one", "Inside two", "Other part", "Last words"])
        self.assertEqual(out[1], ["Move below “Part”"])
        self.assertFalse(out[2])
        self.assertIn("can't be suggested", out[3])
        self.assertEqual(out[4][:3], ["Title", "Part", "First words"])
        self.assertEqual(stored[:3], ["# Title", "## Part", "First words"])


if __name__ == "__main__":
    unittest.main()
