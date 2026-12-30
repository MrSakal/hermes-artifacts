"""A doc page's own keys: a line's kind, alignment, marks, size, footnotes, tabs and the toolbar (types/doc/keys.js), and
their Markdown read back (markdown.js, editor.js)."""

import json
import subprocess
import unittest

import _browser as B
from hermes_artifacts import docs
import test_doc_steps as steps
from test_doc_blocks import HELPERS

DOC = steps.PLUGIN / "hermes_artifacts" / "types" / "doc"
CTRL_ALT, CTRL_SHIFT = 3, 10
COMBO = r"""
const combo = async (name, code, vk, mod) => { await api.key(name, code, vk, mod); await api.sleep(350) }
"""


@unittest.skipUnless(B.NODE, "node is not installed")
class MarksTests(unittest.TestCase):
    def html(self, *texts):
        script = "global.window = {}; require(process.argv[1]); console.log(JSON.stringify(JSON.parse(process.argv[2]).map(t => window.md.html(window.md.parse(t)))))"
        r = subprocess.run([B.NODE, "-e", script, str(DOC / "markdown.js"), json.dumps(texts)], capture_output=True, text=True, encoding="utf-8", timeout=30)
        self.assertEqual(r.returncode, 0, r.stderr)
        return json.loads(r.stdout)

    def test_scripts_sizes_and_alignment(self):
        got = self.html("x[2]{.sup} H[2]{.sub}O", "[big]{.fs-14 .red}", "[a **b** [c [d]{.red}](https://a.hu)]{.center}", "## [T]{.right}", "[x]{.fs-999}", "[open [words", "\\[a]{.red}", "[x]{.justify .lh-200}", "![clip](doc:a.mp4)")
        self.assertEqual(got[0], "<p>x<sup>2</sup> H<sub>2</sub>O</p>")
        self.assertEqual(got[1], '<p><span class="md-red md-fs-14" style="font-size:14pt">big</span></p>')
        self.assertTrue(got[2].startswith('<p style="text-align:center">a <strong>b</strong> <a href="https://a.hu"'))
        self.assertIn('c <span class="md-red">d</span></a>', got[2])
        self.assertEqual(got[3], '<h2 id="t" style="text-align:right">T</h2>')
        self.assertEqual(got[7], '<p style="text-align:justify;line-height:2.3" data-spacing="200">x</p>')
        self.assertIn('<video controls preload="metadata" contenteditable="false" src="doc:a.mp4"', got[8])
        self.assertEqual(got[4:7], ["<p>x</p>", "<p>[open [words</p>", "<p>[a]{.red}</p>"])


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class KeyTests(unittest.TestCase):
    setUpClass = steps.PageUndoTests.__dict__["setUpClass"]
    tearDownClass = steps.PageUndoTests.__dict__["tearDownClass"]

    def page(self, body, md, setup=None):
        return steps.PageUndoTests.run_page(self, HELPERS + COMBO + "const out = []\n" + body + "\nawait saved(); return out", md=md, setup=setup)

    def test_a_line_changes_its_kind_and_keeps_the_caret(self):
        stored, out, _ = self.page("""
          await caretAt(1); await key('ArrowLeft', 37); await key('ArrowLeft', 37)
          await combo('2', 'Digit2', 50, 3); await api.type('X'); await saved(); out.push((await texts())[1])
          await caretAt(2); await combo('(', 'Digit8', 56, 10); await caretAt(3); await combo('b', 'KeyB', 66, 10)
          await caretAt(4); await combo('c', 'KeyC', 67, 3); await api.type(' // yes'); await saved()
          await caretAt(5); await combo('9', 'Digit9', 57, 10)
          await caretAt(6); await combo('1', 'Digit1', 49, 3)""", "# T\n\nFirst\n\nSecond\n\nThird\n\nvar **x**\n\nTask\n\n| a | b |\n| --- | --- |\n| 1 | 2 |")
        self.assertEqual(out[0], "FirXst")
        self.assertEqual(stored, ["# T", "## FirXst", "- Second", "> Third", "```\nvar x // yes\n```", "- [ ] Task", "| a | b |\n| --- | --- |\n| 1 | 2 |"])

    def test_several_lines_turn_together_and_back_in_one_step(self):
        stored, out, _ = self.page("""
          await caretAt(1); await api.key('ArrowDown', 'ArrowDown', 40, 8); await api.sleep(200); await combo('7', 'Digit7', 55, 10); await saved(); out.push(await api.frame('[...document.querySelectorAll("#doc-page ol")].map(o => o.start)'))
          await undo()""", "# T\n\nOne\n\nTwo")
        self.assertEqual(out, [[1, 2]])
        self.assertEqual(stored, ["# T", "One", "Two"])

    def test_alignment_scripts_size_and_clearing(self):
        stored, out, _ = self.page("""
          await caretAt(1); await combo('e', 'KeyE', 69, 10); await api.type('!'); await saved()
          out.push(await api.frame(`getComputedStyle(${block(1)}.firstElementChild).textAlign`))
          await selectWord(2); await combo('.', 'Period', 190, 2); await saved()
          await selectWord(3); await combo('\\\\', 'Backslash', 220, 2)
          await caretAt(4); await combo('r', 'KeyR', 82, 10); await combo('l', 'KeyL', 76, 10)
          await selectWord(5); await api.clickIn('document.querySelector(".doc-selbar button")'); await api.sleep(200); await item('Size'); await item('18 pt')""",
                                   "# T\n\nMiddle\n\nx 2\n\nall **[loud]{.red .underline}**\n\n[Back]{.center}\n\nsome big")
        self.assertEqual(out, ["center"])
        self.assertEqual(stored, ["# T", "[Middle!]{.center}", "x [2]{.sup}", "all loud", "Back", "some [big]{.fs-18}"])

    def test_the_bar_over_the_words_picked(self):
        stored, out, _ = self.page("""
          const press = async label => { await api.clickIn(`document.querySelector('.doc-selbar button[aria-label="${label}"]')`); await api.sleep(250) }
          await selectWord(0); await api.sleep(350); out.push(await api.frame(`(() => { const b = document.querySelector(".doc-selbar").getBoundingClientRect(), w = getSelection().getRangeAt(0).getBoundingClientRect(); return [b.bottom <= w.top, document.querySelector(".doc-sbsize").textContent, [...document.querySelectorAll(".doc-selbar button")].map(x => x.title)] })()`))
          await selectWord(1); await press('Line spacing'); await item('Double'); await saved()
          await selectWord(1); await press('Align'); await item('Justify'); await saved(); out.push(await api.frame(`(s => [s.textAlign, parseFloat(s.lineHeight) / parseFloat(s.fontSize)])(getComputedStyle(${block(1)}.firstElementChild))`))
          await selectWord(2); await press('Line spacing'); await item('1.15'); await selectWord(2); await press('Line spacing'); await item('1.5'); await saved()
          await selectWord(2); await press('Emoji'); await api.clickIn(`document.querySelector(".doc-rm-signs button[title=':tada:']")`); await saved()
          await selectWord(3); await press('More formatting'); await item('Strikethrough')""", "# Title\n\nSpaced\n\nParty\n\nGone")
        self.assertEqual(out[0], [True, "30", ["Text style", "Bold", "Italic", "Underline", "More formatting", "Code", "Text colour", "Highlight", "List", "Line spacing", "Align", "Link", "Emoji", "Comment"]])
        self.assertEqual(out[1][0], "justify")
        self.assertAlmostEqual(out[1][1], 2.3, places=2)
        self.assertEqual(stored, ["# Title", "[Spaced]{.justify .lh-200}", "Party🎉", "~~Gone~~"])

    def test_the_comment_key_opens_the_form_beside_the_block(self):
        _, out, _ = self.page("""
          await caretAt(1); await combo('m', 'KeyM', 77, 3)
          out.push(await api.top('window.__events.filter(e => e.event === "comment").map(e => e.detail)'), await api.frame(`${block(1)}.getBoundingClientRect().top`))""", "# T\n\nWords")
        self.assertEqual(out[0][0]["text"], "Words")
        self.assertAlmostEqual(out[0][0]["rect"]["y"], out[1], delta=2)

    def test_a_video_goes_in_beside_the_words_and_stays(self):
        stored, out, _ = self.page("""
          await caretAt(1)
          await api.frame(`(() => { const d = new DataTransfer(); d.items.add(new File([new Uint8Array(40)], "My clip.mp4", { type: "video/mp4" })); document.activeElement.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: d })) })()`); await api.sleep(900)
          out.push(await api.frame('(v => v && [v.controls, v.src.slice(0, 22)])(document.querySelector("#doc-page video"))'))
          await caretAt(1); await api.type(' more'); await saved()
          await api.clickIn(`document.querySelector("#doc-foot button[aria-label='Image or video']")`); await api.sleep(200); out.push(await api.frame('[...document.querySelectorAll(".doc-rm-item")].map(b => b.textContent)'))""", "# T\n\nWords")
        self.assertEqual(out, [[True, "data:video/mp4;base64,"], ["Image…", "Video…"]])
        self.assertEqual(stored[1], "Words more")
        self.assertRegex(stored[2], r"^!\[My clip\]\(doc:[0-9a-f]{20}\.mp4\)$")

    def test_a_footnote_is_made_and_both_its_ends_are_reached(self):
        stored, _, _ = self.page("""
          await caretAt(1); await combo('f', 'KeyF', 70, 3); await api.sleep(500); await api.type('The note'); await saved()
          await combo('f', 'KeyF', 70, 3); await api.type('more'); await saved()""", "# T\n\nWords\n\nLast")
        self.assertEqual([stored[1].replace(" ", ""), stored[2], stored[3]], ["Words[^1]more", "Last", "[^1]: The note"])

    def test_the_toolbar_and_back_and_a_chip_opened(self):
        _, out, _ = self.page("""
          await caretAt(1); await combo('F10', 'F10', 121, 1); out.push(await api.frame('!!document.activeElement.closest("#doc-foot")'))
          await key('Escape', 27); out.push(await api.frame('document.activeElement.classList.contains("doc-blk")'))
          await key('Enter', 13, 1); out.push(await api.frame('!!document.querySelector(".doc-cal")'))""", "# T\n\nOn {{date:2026-05-05}}")
        self.assertEqual(out, [True, True, True])

    def test_a_tab_is_renamed_duplicated_and_moved(self):
        tabs = """api.frame('[...document.querySelectorAll(".doc-railname")].map(x => x.textContent)')"""
        _, out, aid = self.page(f"""
          await api.size(1500, 800); await caretAt(1); await api.type(' two'); await key('F2', 113); await api.sleep(300); await api.key('a', 'KeyA', 65, 2); await api.type('First'); await enter(); await api.sleep(600)
          const menu = async label => {{ await api.clickIn('document.querySelector(".doc-railtab.is-on .kit-btn:last-child")'); await api.sleep(250); await item(label); await api.sleep(1200) }}
          await menu('Duplicate tab'); out.push(await {tabs}, await texts()); await menu('Move tab up'); out.push(await {tabs}); await undo(); await api.sleep(1200); out.push(await {tabs})""", "# T\n\nOne")
        self.assertEqual(out, [["First", "First (copy)"], ["T", "One two"], ["First (copy)", "First"], ["First", "First (copy)"]])
        self.assertEqual([t["title"] for t in docs.read(aid)["tabs"]], ["First", "First (copy)"])

    def test_the_cards_in_the_margin_open_by_key(self):
        def review(aid):
            docs.suggest(aid, [{"op": "delete", "block": docs.read(aid)["blocks"][2]["id"]}], by="hermes")
            return {}
        _, out, _ = self.page("""
          await api.top('fetch("/hook/hermes").then(r => r.text())'); await api.size(1500, 800); await api.sleep(3500)
          const id = await api.frame(block(1) + '.dataset.block'); await api.top(`window.__post("pins", [{n: 1, selector: "#blk-${id}", text: "Why?", author: "hermes", at: 1, replies: 0}])`); await api.sleep(400)
          await api.frame('document.addEventListener("click", e => { window.__pressed = (window.__pressed || 0) + !!e.target.closest(".doc-card") }, true)')
          const cards = '[...document.querySelectorAll(".doc-card[role=button]")]'
          out.push(await api.frame(cards + '.length')); await api.frame(cards + '[0].focus()'); await key('Enter', 13); out.push(await api.frame('window.__pressed'))
          await api.size(760, 800); await api.sleep(600); await api.frame('document.querySelector(".doc-card.is-mini").focus()'); await key(' ', 32); await api.sleep(200)
          out.push(await api.frame('(c => [c.className, c.getAttribute("aria-expanded"), c.getAttribute("aria-label")])(document.querySelector(".doc-card.is-mini"))'))""", "# T\n\nOne\n\nTwo", review)
        self.assertEqual(out[:2], [1, 1])
        self.assertIn("is-open", out[2][0])
        self.assertEqual(out[2][1:], ["true", "Suggestion"])

    def test_a_change_in_an_aligned_line_shows_word_by_word(self):
        def proposal(aid):
            docs.suggest(aid, [{"op": "replace", "block": docs.read(aid)["blocks"][1]["id"], "md": "[one 2 three]{.center}"}], by="hermes")
            return {}
        _, out, _ = self.page("""await api.top('fetch("/hook/hermes").then(r => r.text())'); await api.sleep(3500); out.push(await api.frame(block(1) + '.innerHTML'))""", "# T\n\n[one two three]{.center}", proposal)
        self.assertIn('text-align:center', out[0].replace(": ", ":"))
        self.assertIn('<span class="md-sug-del">two</span>', out[0])
        self.assertIn('<span class="md-sug-ins">2</span>', out[0])
        self.assertNotIn(".center", out[0])


if __name__ == "__main__":
    unittest.main()
