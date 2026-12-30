"""The next letters appear where the caret stands: Hermes changing the words around it (in every kind of block), and every
key of Suggesting mode, where a change is only proposed. What is typed next is read from the doc itself."""

import json
import unittest

import _browser as B
from hermes_artifacts import docs, store
import test_doc_steps as steps
from test_doc_blocks import HELPERS

# kind: (its Markdown, the text node the caret goes into, the letters before the caret, what stands around the caret at the end)
KINDS = {
    "paragraph": ("One small two end.", "two", "two", "twoABC end."),
    "heading": ("## One small two end", "two", "two", "twoABC end"),
    "list": ("- One small\n- other two end", "two", "two", "twoABC end"),
    "a line's start": ("- One small\n- other", "other", "", "- ABCother"),
    "cell": ("| One small | b |\n|---|---|\n| x | two end |", "two", "two", "twoABC end"),
    "empty cell": ("| One small | b | c |\n|---|---|---|\n| x |  | y |", None, "td:nth-child(2)", "| x | ABC | y |"),
    "callout": ("> [!NOTE]\n> One small two end", "two", "two", "twoABC end"),
    "code": ("```py\nOne small\ntwo end\n```", "two", "two", "twoABC end"),
    "quote": ("> One small\n>\n> two end", "two", "two", "twoABC end"),
    "toggle": ("> [!toggle]+ One small\n> two end", "two", "two", "twoABC end"),
    "behind a chip": ("One small {{date:2026-01-01}} end", " end", "", "{{date:2026-01-01}}ABC end"),
    "bold": ("One small **two** end", "two", "two", "twoABC"),
}
CARET = r"""
  const putCaret = (n, words, before) => api.frame(`(() => { const b = ${block(n)}, words = ${JSON.stringify(words)}, before = ${JSON.stringify(before)}; b.scrollIntoView({ block: 'center' });
    let node, at; if (words === null) { node = b.querySelector(before); at = 0 } else { const w = document.createTreeWalker(b, 4); while ((node = w.nextNode()) && !(node.nodeValue.includes(words) && !node.parentNode.closest('.chip, [data-ui]'))); at = node.nodeValue.indexOf(words) + before.length }
    (b.isContentEditable ? b : b.querySelector('[contenteditable]')).focus(); getSelection().collapse(node, at) })()`)
  const hermes = async name => { await api.top('fetch("/hook/' + name + '").then(r => r.json())'); await api.top('window.__post("doc", {})'); await api.sleep(700) }
  // the server has the letters, and the page its answer: on a busy machine that takes longer than any fixed wait
  const stored = async (n, letters) => { for (let i = 0; i < 100 && !(await api.top('fetch("/hook/text' + n + '").then(r => r.text())')).includes(letters); i++) await api.sleep(200); await api.sleep(300) }
  const suggesting = async () => { await api.clickIn('document.querySelector(".doc-mode")'); await item('Suggesting — Your edits become suggestions') }
"""


class PageCase(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.host = B.Host()
        cls.addClassCleanup(cls.host.close)

    def run_page(self, md, body):
        self.aid = store.publish(title="Caret", type="doc", files={"doc.md": md})["id"]
        r = B.drive(f"await api.size(1200, 800); await api.go({json.dumps(self.host.url(self.aid, lang='en'))}, 800); {steps.READY}await api.sleep(700)\n{steps.HELPERS}{HELPERS}{CARET}{body}", timeout=300)
        self.assertIsNone(r.get("err"), r)
        self.assertEqual(r["logs"], [])
        return r.get("out")

    def hermes(self, name, nth, *changes):
        """GET /hook/<name>: Hermes puts new words for old ones in block nth."""
        def edit():
            block = docs.read(self.aid)["blocks"][nth]["id"]
            store._typing_path().unlink(missing_ok=True)  # as after a pause of 4 s: until then Hermes is refused
            return docs.apply(self.aid, [{"op": "replace", "block": block, "old": old, "new": new} for old, new in changes], by="hermes")
        self.host.hooks[name] = edit

    def texts(self):
        return [b["md"] for b in docs.read(self.aid)["blocks"]]


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class HermesWritesBesideTheCaret(PageCase):
    def test_the_caret_stays_with_the_words_around_it(self):
        body = []
        for n, (_, words, before, _) in enumerate(KINDS.values()):
            self.hermes(f"first{n}", 2 * n, ("small", "quite a lot longer"))
            self.hermes(f"second{n}", 2 * n, ("One", "1"), ("longer", "more, and more"))
            self.host.hooks[f"text{n}"] = lambda nth=2 * n: docs.read(self.aid)["blocks"][nth]["md"]
            body.append(f"await putCaret({2 * n}, {json.dumps(words)}, {json.dumps(before)}); await api.type('A'); await stored({n}, 'A'); await hermes('first{n}');"
                        f"await api.type('B'); await stored({n}, 'AB'); await hermes('second{n}'); await api.type('C'); await stored({n}, 'ABC');")
        self.run_page("\n\n---\n\n".join(kind[0] for kind in KINDS.values()), "await caretAt(0);" + "\n".join(body))
        texts = self.texts()[::2]
        wrong = {name: text for (name, kind), text in zip(KINDS.items(), texts) if kind[3] not in text or "1 quite a lot more, and more" not in text}
        self.assertFalse(wrong, json.dumps(wrong))

    def test_words_picked_stay_picked_and_a_composition_is_left_alone(self):
        self.hermes("before", 0, ("One", "Number one"))
        self.hermes("composing", 1, ("One", "Number one"))
        out = self.run_page("One two three\n\nOne two three", """
          await caretAt(0); await putCaret(0, 'two', ''); await api.frame('getSelection().modify("extend", "forward", "word")'); const was = await api.frame('String(getSelection()).trim()')
          await hermes('before'); const is = await api.frame('String(getSelection()).trim()')
          await putCaret(1, 'two', 'two'); await api.frame('document.activeElement.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }))')
          await hermes('composing'); const during = await api.frame(block(1) + '.textContent')
          await api.frame('document.activeElement.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true }))'); await api.type('X'); await api.sleep(3500)
          return { was, is, during, after: await api.frame(block(1) + '.textContent') }""")
        self.assertEqual((out["was"], out["is"], out["during"]), ("two", "two", "One two three"))
        self.assertIn("twoX three", out["after"])

    def test_a_request_not_sent_is_a_line_like_any_other(self):
        # live round 8: after Cancel in the send dialog the @Hermes line took no caret, and could not be sent or deleted again
        out = self.run_page("One\n\nlast", """
          await api.top('window.__asks = []; window.__real = window.send; window.send = (op, a) => op === "doc.ask" ? (window.__asks.push(a.text), Promise.resolve({ mode: "declined" })) : __real(op, a); 1')
          await caretAt(0); await putCaret(0, 'One', 'One'); await enter(); await api.type('@Hermes draw this'); await enter(); await api.sleep(1300)
          await putCaret(1, 'this', 'this'); await api.type(' now'); await api.sleep(1300)
          const line = await api.frame(`${block(1)}.querySelector(".doc-ask").textContent`); await enter(); await api.sleep(1300)
          const asks = await api.top('window.__asks')
          await putCaret(1, 'now', ''); await api.frame(`getSelection().selectAllChildren(${block(1)})`); await api.key('Backspace', 'Backspace', 8); await api.key('Backspace', 'Backspace', 8); await api.sleep(1300)
          return { line, asks }""")
        self.assertEqual(out["asks"], ["draw this", "draw this now"])
        self.assertEqual(out["line"], "@Hermes draw this now")
        self.assertEqual(self.texts(), ["One", "last"])

    def test_a_new_tab_has_the_caret(self):
        self.run_page("One", "await api.clickIn('[...document.querySelectorAll(\"#doc-toc button\")].find(b => b.textContent.trim() === \"New tab\")'); await api.type('Second'); await enter(); await api.sleep(1500); await api.type('cZ'); await api.sleep(1200)")
        new = next(t["id"] for t in docs.read(self.aid)["tabs"] if t["title"] == "Second")
        self.assertEqual([b["md"] for b in docs.read(self.aid, tab=new)["blocks"]], ["cZ"])


# Suggesting mode. key: (Markdown, what is done, the doc once every suggestion is accepted)
SUGGESTED = {
    "typing": ("One two", "await putCaret(0, 'two', 'two'); await z()", ["One twoZ"]),
    "Enter": ("One two", "await putCaret(0, 'two', ''); await enter(); await z()", ["One", "Ztwo"]),
    "Enter after a save": ("One two", "await putCaret(0, 'two', ''); await z(); await api.sleep(1300); await enter(); await z()", ["One Z", "Ztwo"]),
    "Enter at the end": ("One two\n\nlast", "await putCaret(0, 'two', 'two'); await enter(); await z(); await enter(); await api.type('more')", ["One two", "Z", "more", "last"]),
    "Enter at the start": ("One two", "await putCaret(0, 'One', ''); await enter(); await z()", ["ZOne two"]),
    "Enter, a pause, on": ("One two", "await putCaret(0, 'two', ''); await enter(); await api.sleep(1500); await z(); await api.sleep(1500); await z()", ["One", "ZZtwo"]),
    "Enter and back": ("One two", "await putCaret(0, 'two', ''); await enter(); await api.sleep(1300); await back(); await z()", ["One Ztwo"]),
    "Enter in a heading": ("## One two", "await putCaret(0, 'two', ''); await enter(); await z()", ["## One", "Ztwo"]),
    "Enter in a list": ("- One two", "await putCaret(0, 'two', ''); await enter(); await z()", ["- One\n- Ztwo"]),
    "out of a list": ("- One", "await putCaret(0, 'One', 'One'); await enter(); await enter(); await z()", ["- One", "Z"]),
    "out of a quote": ("> One", "await putCaret(0, 'One', 'One'); await enter(); await enter(); await z()", ["> One", "Z"]),
    "a rule": ("One two\n\n.", "await putCaret(1, '.', '.'); await back(); await api.type('---'); await enter(); await z()", ["One two", "---", "Z"]),
    "a code block": ("One\n\n.", "await putCaret(1, '.', '.'); await back(); await api.type('```'); await enter(); await z()", ["One", "```\nZ\n```"]),
    "Backspace joins": ("One\n\ntwo", "await putCaret(1, 'two', ''); await back(); await z()", ["OneZtwo"]),
    "Backspace in a heading": ("One\n\n## two", "await putCaret(1, 'two', ''); await back(); await z()", ["One", "Ztwo"]),
    "Backspace in a quote": ("One\n\n> two", "await putCaret(1, 'two', ''); await back(); await z()", ["One", "Ztwo"]),
    "Backspace in a list": ("One\n\n- two\n- three", "await putCaret(1, 'two', ''); await back(); await z()", ["One", "Ztwo", "- three"]),
    "Backspace, an empty block": ("One\n\nt", "await putCaret(1, 't', 't'); await back(); await back(); await z()", ["OneZ"]),
    "a shortcut after a save": ("One", "await putCaret(0, 'One', 'One'); await z(); await api.sleep(1300); await putCaret(0, 'One', ''); await api.type('#'); await api.type(' '); await z()", ["# ZOneZ"]),
    "Tab in a list": ("- One\n- two", "await putCaret(0, 'two', 'two'); await key('Tab', 9); await z()", ["- One\n  - twoZ"]),
    "a cell": ("| a | b |\n|---|---|\n| c | d |", "await putCaret(0, 'c', 'c'); await key('Tab', 9); await key('End', 35); await z(); await key('Tab', 9); await z()", ["| a | b |\n| --- | --- |\n| c | dZ |\n| Z |  |"]),
    "words pasted": ("One two", "await putCaret(0, 'two', ''); await paste('new'); await z()", ["One newZtwo"]),
    "blocks pasted": ("One two\n\nlast", "await putCaret(0, 'two', ''); await paste('# A\\n\\nB'); await z()", ["One Ztwo", "# A", "B", "last"]),
    "undo": ("One two", "await putCaret(0, 'two', 'two'); await z(); await api.sleep(1300); await undo(); await api.sleep(600); await api.type('Y')", ["One twoY"]),
    "undo of Enter": ("One two", "await putCaret(0, 'two', ''); await enter(); await api.sleep(1300); await undo(); await api.sleep(600); await z()", ["One Ztwo"]),
    "undo and redo": ("One two", "await putCaret(0, 'two', 'two'); await z(); await api.sleep(1300); await undo(); await api.sleep(600); await redo(); await api.sleep(600); await api.type('Y')", ["One twoZY"]),
    "undo of a join": ("One\n\ntwo", "await putCaret(1, 'two', ''); await back(); await z(); await api.sleep(1300); await undo(); await api.sleep(600); await api.type('Y')", ["OneY", "two"]),
    "made a list": ("One two", "await putCaret(0, 'two', 'two'); await api.key('8', 'Digit8', 56, 10); await api.sleep(300); await z()", ["- One twoZ"]),
    "under the last block": ("One two", "await below(); await api.type('Z'); await api.type('ed'); await api.sleep(1300); await enter(); await api.type('on')", ["One two", "Zed", "on"]),
    "a line under a code block": ("```\ncode\n```\n\nlast", "await putCaret(0, 'code', 'code'); await enter(2); await z(); await z()", ["```\ncode\n```", "ZZ", "last"]),
    "blocks deleted": ("One\n\ntwo\n\nthree", "await putCaret(1, 'two', 'two'); await key('ArrowDown', 40, 8); await key('Delete', 46); await api.sleep(500); await z()", ["OneZ"]),
    "moved": ("One\n\ntwo", "await putCaret(0, 'One', 'One'); await key('ArrowDown', 40, 10); await api.sleep(600); await z()", ["two", "OneZ"]),
}
KEYS = r"""
  const z = () => api.type('Z'), back = () => key('Backspace', 8)
  const paste = text => api.frame('(() => { const d = new DataTransfer(); d.setData("text/plain", ' + JSON.stringify(text) + '); document.activeElement.dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true })) })()')
  const below = async () => { const at = await api.frame('(() => { const b = document.querySelector("#doc-page").getBoundingClientRect(); return [b.left + 120, b.bottom + 40] })()'); await api.mouse(at[0], at[1]); await api.sleep(200) }
"""


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class SuggestingKeys(PageCase):
    def accepted(self):
        for sug in list(docs.read(self.aid).get("suggestions", [])):
            docs.decide(self.aid, sug["id"], "accept")
        return self.texts()

    def test_the_next_letters_stand_where_the_caret_is(self):
        wrong = {}
        for name, (md, keys, wanted) in SUGGESTED.items():
            self.run_page(md, KEYS + f"await suggesting(); {keys}; await api.sleep(300); const now = await texts(); await api.key('Escape', 'Escape', 27); await api.frame('document.activeElement.blur()'); await api.sleep(1500); return now")
            was = self.texts()
            if was != docs.split_markdown(md):
                wrong[name] = ["the doc itself changed", was]
            else:
                got = self.accepted()
                if got != wanted:
                    wrong[name] = got
        self.assertFalse(wrong, json.dumps(wrong))

    def test_hermes_writes_in_a_block_with_words_being_suggested(self):
        self.hermes("edit", 0, ("One", "Number one"))
        self.run_page("One two three", "await suggesting(); await putCaret(0, 'two', 'two'); await api.type('A'); await api.sleep(1300); await hermes('edit'); await api.type('B'); await api.sleep(1300)")
        self.assertEqual(self.texts(), ["Number one two three"])
        self.assertEqual(self.accepted(), ["Number one twoAB three"])


if __name__ == "__main__":
    unittest.main()
