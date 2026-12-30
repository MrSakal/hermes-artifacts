"""A doc page's own undo and redo: what a step does (types/doc/steps.js, under node), and the page's steps in a real
browser: typing runs, block, table, settings and tab actions, what Hermes changed meanwhile, Suggesting mode."""

import json
import os
import subprocess
import sys
import tempfile
import _tmp  # noqa: F401  (this run's temporary files go in one folder, removed at exit)
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PLUGIN = ROOT / "plugin"
sys.path.insert(0, str(PLUGIN))
sys.path.insert(0, str(ROOT / "tests"))
os.environ.setdefault("HERMES_ARTIFACTS_DIR", tempfile.mkdtemp(prefix="hermes-artifacts-test-"))

import _browser as B  # noqa: E402
from hermes_artifacts import docs, store  # noqa: E402

STEPS_JS = PLUGIN / "hermes_artifacts" / "types" / "doc" / "steps.js"


@unittest.skipUnless(B.NODE, "node is not installed")
class StepTests(unittest.TestCase):
    def between(self, before, after, now):
        script = ("global.window = {}; require(process.argv[1]); const [a, b, c] = JSON.parse(process.argv[2]).map(list => list.map(([id, md]) => ({ id, md })));"
                  "console.log(JSON.stringify(window.docSteps.between(a, b, c)))")
        r = subprocess.run([B.NODE, "-e", script, str(STEPS_JS), json.dumps([before, after, now])], capture_output=True, text=True, encoding="utf-8", timeout=30)
        self.assertEqual(r.returncode, 0, r.stderr)
        return json.loads(r.stdout)

    def test_text_a_new_block_and_a_removed_one(self):
        self.assertEqual(self.between([["a", "new"]], [["a", "old"]], [["a", "new"]]), [{"op": "replace", "block": "a", "md": "old"}])
        self.assertEqual(self.between([["a", "1"], ["b", "2"]], [["a", "1"]], [["a", "1"], ["b", "2"]]), [{"op": "delete", "block": "b"}])
        self.assertEqual(self.between([["a", "1"], ["c", "3"]], [["a", "1"], ["b", "2"], ["c", "3"]], [["a", "1"], ["x", "Hermes"], ["c", "3"]]),
                         [{"op": "insert", "after": "a", "md": "2", "id": "b", "tmp": "b"}])

    def test_a_moved_block_goes_back_in_one_move(self):
        for before, after in (("abcd", "bcda"), ("abcd", "dabc"), ("abcd", "acbd")):
            ops = self.between([[c, c] for c in after], [[c, c] for c in before], [[c, c] for c in after])
            self.assertEqual([o["op"] for o in ops], ["move"], (before, after, ops))
            order = [c for c in after if c != ops[0]["block"]]
            order.insert(order.index(ops[0]["after"]) + 1 if ops[0]["after"] else 0, ops[0]["block"])
            self.assertEqual("".join(order), before)

    def test_what_someone_changed_since_is_never_written_over(self):
        self.assertIsNone(self.between([["a", "mine"]], [["a", "old"]], [["a", "Hermes'"]]))
        self.assertIsNone(self.between([["a", "1"], ["b", "mine"]], [["a", "1"]], [["a", "1"], ["b", "Hermes'"]]))
        self.assertIsNone(self.between([["a", "mine"], ["b", "2"]], [["a", "old"], ["b", "2"]], [["b", "2"]]))
        # another block of Hermes' is no reason to refuse
        self.assertEqual(len(self.between([["a", "mine"], ["b", "2"]], [["a", "old"], ["b", "2"]], [["a", "mine"], ["b", "Hermes'"]])), 1)


@unittest.skipUnless(B.NODE, "node is not installed")
class CutTests(unittest.TestCase):
    """Text over what one block takes (docs.MAX_OP_CHARS) as several: nothing of it goes missing."""

    def cut(self, text, most):
        script = "global.window = {}; require(process.argv[1]); let t = ''; process.stdin.on('data', d => t += d).on('end', () => console.log(JSON.stringify(window.md.cut(t, +process.argv[2]))))"
        r = subprocess.run([B.NODE, "-e", script, str(STEPS_JS.with_name("markdown.js")), str(most)], input=text, capture_output=True, text=True, encoding="utf-8", timeout=30)
        self.assertEqual(r.returncode, 0, r.stderr)
        pieces = json.loads(r.stdout)
        self.assertLessEqual(max(map(len, pieces)), most)
        return pieces

    def test_words_and_one_run_of_letters(self):
        self.assertEqual(self.cut("short\n\ntext", 100), ["short\n\ntext"])
        words = "word " * 99 + "end"
        self.assertEqual(" ".join(self.cut(words, 100)), words)
        self.assertEqual("".join(self.cut("x" * 950, 100)), "x" * 950)
        faces = "\U0001F600" * 200
        self.assertEqual("".join(self.cut("a" + faces, 101)), "a" + faces)  # no character is cut in two
        lines = "\n\n".join(f"Paragraph {n}" for n in range(60))
        self.assertEqual("\n\n".join(p.strip("\n") for p in self.cut(lines, 100)), lines)

    def test_a_head_wider_than_a_piece_does_not_hang(self):
        self.assertIn("| last |", self.cut("| " + "A" * 150 + " |\n|---|\n" + "| row |\n" * 40 + "| last |", 100)[-1])

    def test_code_stays_code_and_a_table_keeps_its_head(self):
        code = "\n".join(f"line {n}" for n in range(60))
        pieces = self.cut("Before\n\n```py\n" + code + "\n```\n\nAfter", 100)
        inside = [docs.split_markdown(p) for p in pieces]
        fenced = [b for blocks in inside for b in blocks if b.startswith("```")]
        self.assertEqual("\n".join(b.removeprefix("```py\n").removesuffix("\n```") for b in fenced), code)
        self.assertEqual((inside[0][0], inside[-1][-1]), ("Before", "After"))
        pieces = self.cut("| A | B |\n|---|---|\n" + "\n".join(f"| {n} | x |" for n in range(60)), 100)
        self.assertTrue(all(p.startswith("| A | B |\n|---|---|\n| ") for p in pieces), pieces)
        self.assertEqual([row for p in pieces for row in p.split("\n")[2:]], [f"| {n} | x |" for n in range(60)])


MD = "# Title\n\nFirst words\n\nSecond words\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\nLast words"
READY = "await api.sleep(300); for (let i = 0; i < 60; i++) { if (await api.top('window.__events.some(e => e.event === \"ready\")')) break; await api.sleep(150) }\n"
HELPERS = r"""
const undo = async () => { await api.key('z', 'KeyZ', 90, 2); await api.sleep(500) }
const redo = async () => { await api.key('y', 'KeyY', 89, 2); await api.sleep(500) }
const block = n => `document.querySelectorAll("#doc-page .doc-blk[data-block]")[${n}]`
const caretAt = async (n, end = true) => { await api.clickIn(block(n) + '.querySelector("h1,h2,h3,p,td") || ' + block(n)); await api.key(end ? 'End' : 'Home', end ? 'End' : 'Home', end ? 35 : 36); await api.sleep(80) }
const texts = () => api.frame('[...document.querySelectorAll("#doc-page .doc-blk[data-block]")].map(e => e.innerText.replace(/\\s+/g, " ").trim())')
const toast = () => api.frame('(document.querySelector(".kit-toast") || {}).innerText || ""')
const said = () => api.top('window.__ops.filter(o => o.op === "notify").map(o => o.args.text || o.args.message || "").join("|")')
const item = async label => { await api.clickIn(`[...document.querySelectorAll(".doc-rm-item, .kit-menu button")].find(b => b.textContent.trim() === ${JSON.stringify(label)})`); await api.sleep(500) }
const menuOf = async n => { await api.frame(block(n) + '.scrollIntoView({block: "center"})'); const r = await api.frame(`(() => { const b = ${block(n)}.getBoundingClientRect(); return [b.left + 30, b.top + 10] })()`); await api.pointer('mouseMoved', r[0], r[1]); await api.sleep(200); await api.clickIn('document.querySelector(".doc-g-grip")'); await api.sleep(250) }
"""


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class PageUndoTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.host = B.Host()

    @classmethod
    def tearDownClass(cls):
        cls.host.close()

    def run_page(self, body, md=MD, setup=None):
        aid = store.publish(title="Undo", type="doc", files={"doc.md": md})["id"]
        self.host.hooks.update({"hermes": lambda: setup(aid)} if setup else {})
        r = B.drive(f"await api.size(1200, 800); await api.go({json.dumps(self.host.url(aid, lang='en'))}, 800); {READY}await api.sleep(700)\n{HELPERS}{body}")
        self.assertIsNone(r.get("err"), r)
        self.assertEqual(r.get("logs"), [], r)
        return [b["md"] for b in docs.read(aid)["blocks"]], r["out"], aid

    def test_typing_runs_are_steps_and_the_server_follows(self):
        stored, out, _ = self.run_page("""
          await caretAt(1); await api.type(' one'); await api.sleep(1000); await api.type(' two'); await api.sleep(1000)
          const out = [(await texts())[1]]
          await undo(); out.push((await texts())[1]); await undo(); out.push((await texts())[1])
          await redo(); out.push((await texts())[1]); await redo(); out.push((await texts())[1])
          await undo(); await api.type('!'); await api.sleep(1000); out.push((await texts())[1]); await api.sleep(900); return out""")
        self.assertEqual(out, ["First words one two", "First words one", "First words", "First words one", "First words one two", "First words one!"])
        self.assertEqual(stored[1], "First words one!")

    def test_enter_a_heading_mark_and_bold_are_steps_of_their_own(self):
        stored, out, _ = self.run_page("""
          await caretAt(1); await api.type(' more'); await api.press('Enter', 'Enter', 13, '\\r'); await api.sleep(300)
          await api.type('#'); await api.type(' '); await api.sleep(200); await api.type('Head'); await api.sleep(1000)
          const out = [await texts()]
          for (let i = 0; i < 4; i++) { await undo(); out.push(await texts()) }
          await api.sleep(900); return out""")
        self.assertEqual(out[0][1:4], ["First words more", "Head", "Second words"])
        self.assertEqual(out[-1], ["Title", "First words", "Second words", "A B 1 2", "Last words"])
        self.assertEqual(stored, docs.split_markdown(MD))

    def test_a_deleted_block_comes_back_with_its_id_by_the_toast(self):
        _, out, aid = self.run_page("""
          const id = await api.frame(block(3) + '.dataset.block')
          await menuOf(3); await item('Delete'); const out = [await texts(), await toast()]
          await api.clickIn('document.querySelector(".kit-toast-act")'); await api.sleep(600)
          out.push(await texts(), id === await api.frame(block(3) + '.dataset.block'), await toast()); await api.sleep(700); return out""")
        self.assertEqual(out[0], ["Title", "First words", "Second words", "Last words"])
        self.assertIn("Undo", out[1])
        self.assertEqual(out[2], ["Title", "First words", "Second words", "A B 1 2", "Last words"])
        self.assertEqual(out[3:], [True, ""])
        self.assertEqual([b["md"] for b in docs.read(aid)["blocks"]], docs.split_markdown(MD))

    def test_table_settings_and_tab_actions(self):
        stored, out, aid = self.run_page("""
          const out = []
          await api.clickIn('document.querySelector(".doc-blk td")'); await api.sleep(200); await api.key('F10', 'F10', 121, 8); await api.sleep(300); await item('Insert'); await item('Insert row below')
          out.push(await api.frame('document.querySelectorAll(".doc-blk tr").length')); await undo()
          out.push(await api.frame('document.querySelectorAll(".doc-blk tr").length'))
          await api.key('W', 'KeyW', 87, 9); await api.sleep(500)
          out.push(await api.frame('document.documentElement.classList.contains("doc-wide")')); await undo()
          out.push(await api.frame('document.documentElement.classList.contains("doc-wide")'))
          return out""")
        self.assertEqual(out, [3, 2, True, False])
        self.assertEqual(stored, docs.split_markdown(MD))
        self.assertFalse(docs.read(aid).get("settings", {}).get("wide"))

    def test_a_block_moves_by_the_keyboard_and_back(self):
        stored, out, _ = self.run_page("""
          await caretAt(1); await api.key('ArrowDown', 'ArrowDown', 40, 10); await api.sleep(500); const out = [await texts()]
          await undo(); out.push(await texts()); await api.sleep(700); return out""")
        self.assertEqual(out[0][1:3], ["Second words", "First words"])
        self.assertEqual(out[1][1:3], ["First words", "Second words"])
        self.assertEqual(stored, docs.split_markdown(MD))

    def test_a_deleted_tab_comes_back_whole(self):
        aid = store.publish(title="Tabs", type="doc", files={"doc.md": "x", "doc.json": {"tabs": [{"title": "One", "markdown": "Alpha\n\nBeta"}, {"title": "Two", "markdown": "Gamma"}]}})["id"]
        r = B.drive(f"await api.size(1200, 800); await api.go({json.dumps(self.host.url(aid, lang='en'))}, 800); {READY}await api.sleep(700)\n{HELPERS}" + """
          await api.clickIn('document.querySelector(".doc-railtab.is-on .kit-btn:last-child")'); await item('Delete tab'); await api.sleep(800)
          const tabs = () => api.frame('[...document.querySelectorAll(".doc-railname")].map(b => b.textContent)')
          const out = [await tabs(), await texts(), await toast()]
          await api.clickIn('document.querySelector(".kit-toast-act")'); await api.sleep(1500)
          out.push(await tabs(), await texts()); return out""")
        self.assertIsNone(r.get("err"), r)
        out = r["out"]
        self.assertEqual(out[:2], [["Two"], ["Gamma"]])
        self.assertIn("Undo", out[2])
        self.assertEqual(out[3:], [["One", "Two"], ["Alpha", "Beta"]])
        self.assertEqual([t["title"] for t in docs.read(aid)["tabs"]], ["One", "Two"])

    def test_what_hermes_changed_since_stays_and_the_page_says_so(self):
        def hermes(aid):
            r = docs.read(aid)
            docs.apply(aid, [{"op": "replace", "block": r["blocks"][1]["id"], "md": "Hermes wrote this"}], by="hermes", base_rev=r["rev"])
            return {"ok": True}
        stored, out, _ = self.run_page("""
          await caretAt(1); await api.type(' mine'); await api.sleep(1200); await caretAt(4); await api.sleep(3800)
          await api.top('fetch("/hook/hermes").then(r => r.json())'); await api.sleep(3500)
          await undo(); await api.sleep(300); return [await texts(), await toast(), await said()]""", setup=hermes)
        self.assertEqual(stored[1], "Hermes wrote this")
        self.assertEqual(out[0][1], "Hermes wrote this")
        self.assertIn("not undone", out[1] + out[2])

    def test_in_suggesting_mode_the_doc_keeps_its_text(self):  # a mark typed there changed the doc's text on the page and the proposal was lost
        stored, out, aid = self.run_page("""
          await api.clickIn('document.querySelector(".doc-mode")'); await item('Suggesting — Your edits become suggestions')
          await caretAt(1, false); await api.type('#'); await api.type(' '); await api.sleep(1200)
          await api.key('Escape', 'Escape', 27); await api.sleep(800); const tag = await api.frame(block(1) + '.innerHTML')
          await undo(); await api.sleep(900); return [tag, await texts()]""")
        self.assertEqual(stored, docs.split_markdown(MD))
        self.assertIn("sug-", out[0])
        self.assertEqual(out[1][1], "First words")
        self.assertEqual(docs.read(aid).get("suggestions") or [], [])

    def test_a_lost_server_is_said_and_the_words_are_saved_once_it_is_back(self):
        stored, out, _ = self.run_page("""
          const status = () => api.frame('document.querySelector(".doc-status").textContent')
          await caretAt(1); await api.top('window.__fetch = window.fetch; window.fetch = () => Promise.reject(new Error("down")); 1')
          await api.type(' kept'); await api.sleep(2500); const down = await status()
          await api.top('window.fetch = window.__fetch; 1'); await api.sleep(6000); return [down, await status()]""")
        self.assertIn("Not saved yet", out[0])
        self.assertEqual(out[1], "")  # saved: nothing is said
        self.assertEqual(stored[1], "First words kept")

    # Live round 8: over 200,000 characters in one block were never saved, and gone once the page was left
    PASTE = """const paste = text => api.frame(`(() => { const data = new DataTransfer(); data.setData("text/plain", ${JSON.stringify(text)}); document.activeElement.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true })) })()`)
          const until = async test => { for (let i = 0; i < 150 && !(await test()); i++) await api.sleep(200) }
          const status = () => api.frame('document.querySelector(".doc-status").textContent'), count = () => api.frame('document.querySelectorAll("#doc-page .doc-blk[data-block]").length')
          const saved = async more => { await until(async () => await count() >= more && !(await status()) && !(await api.frame('document.querySelectorAll("[data-block^=tmp-]").length'))); await api.sleep(300) }
          """

    def test_a_long_paste_becomes_blocks_that_are_saved(self):
        for name, text in (("words", "word " * 60000 + "end"), ("one run", "x" * 300000)):
            with self.subTest(name):
                stored, out, _ = self.run_page(self.PASTE + f"const LONG = {json.dumps(text)};" + """
                  await caretAt(1); await paste(LONG); await saved(8); const shown = (await texts()).join('').length
                  await undo(); await saved(5); const undone = await texts(); await redo(); await saved(8); return { shown, undone, toast: await toast() }""")
                gap = " " if " " in text else ""
                self.assertEqual((stored[1], gap.join(stored[2:-3])), ("First words", text))
                self.assertEqual((stored[-3], stored[-1]), ("Second words", "Last words"))
                self.assertGreater(out["shown"], 239000)
                self.assertEqual(out["undone"][:3], ["Title", "First words", "Second words"])

    def test_a_block_typed_too_long_is_split_and_the_caret_stays_at_its_end(self):
        stored, _, _ = self.run_page(self.PASTE + """
          await caretAt(1); await api.type(' ' + 'long '.repeat(41000)); await saved(6); await api.type(' typed on'); await api.sleep(1500); return 1""")
        self.assertEqual(" ".join(stored[1:-3]).split(), ["First", "words"] + ["long"] * 41000 + ["typed", "on"])

    def test_long_words_not_saved_yet_are_there_at_the_next_opening(self):
        stored, _, _ = self.run_page(self.PASTE + """
          await caretAt(1); await api.top('window.fetch = () => new Promise(() => {}); 1'); await api.type(' ' + 'long '.repeat(41000)); await api.sleep(400)
          await until(() => api.top('Object.values(localStorage).join().length > 200000')); await api.top('location.reload()'); await api.sleep(4000); await saved(6); return 1""")
        self.assertEqual(" ".join(stored[1:-3]).split(), ["First", "words"] + ["long"] * 41000)

    def test_more_than_the_window_can_keep_is_said_before_it_is_left(self):
        _, out, _ = self.run_page(self.PASTE + """
          await api.frame('window.__copied = null; kit.copy = text => { window.__copied = text; return Promise.resolve() }; 1')
          await caretAt(1); await api.top('window.fetch = () => Promise.reject(new Error("down")); 1'); await paste('word '.repeat(120000) + 'end')
          await until(() => toast()); const says = await toast(); await api.clickIn('document.querySelector(".kit-toast-act")')
          return [says, await api.frame('window.__copied')]""")
        self.assertIn("Too much text to keep if you leave now", out[0])
        self.assertEqual(out[1].split(), ["word"] * 120000 + ["end"])


if __name__ == "__main__":
    unittest.main()
