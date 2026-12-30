"""What is typed in a doc block comes back as the same block: its stored Markdown never turns words into other
marks, nor drops what a list item or a code block holds (types/doc/editor.js, markdown.js)."""

import json
import unittest

import _browser as B
from hermes_artifacts import docs, store

LINES = ["# not a heading", "2024. was a year", "7) seven", "- dash", "+ plus", "* star", "> more", "---", "***", "___", "===", "a [x] b", "#tag", "3.5 kg"]
HTML = {
    "code in an item": "<ul><li>one<pre><code data-lang='js'>let a\n\n\nlet b</code></pre></li><li>two</li></ul>",
    "table in an item": "<ul><li><p>one</p><table><tr><th>a</th></tr><tr><td>1</td></tr></table></li></ul>",
    "quote in a numbered item": "<ol><li>one<blockquote><p>q</p></blockquote><ul><li>deep</li></ul></li></ol>",
    "two paragraphs in an item": "<ul><li><p>one</p><p>more</p></li></ul>",
    "both fences in code": "<pre><code>```\n~~~~\n````</code></pre>",
}


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class WordsKeptTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.host = B.Host()

    @classmethod
    def tearDownClass(cls):
        cls.host.close()

    def run_page(self, md, body):
        aid = store.publish(title="Words", type="doc", files={"doc.md": md})["id"]
        r = B.drive(f"await api.size(1100, 800); await api.go({json.dumps(self.host.url(aid, lang='en'))}, 1500)\n" + body)
        self.assertIsNone(r.get("err"), r)
        self.assertEqual(r.get("logs"), [], r)
        return [b["md"] for b in docs.read(aid)["blocks"]], r.get("out")

    def test_words_that_look_like_marks_stay_words(self):
        script = """(() => { const again = html => { const d = document.createElement("div"); d.innerHTML = html; const md1 = docEdit.toMd(d); d.innerHTML = md.html(md.parse(md1)); return [md1, d] };
          return { lines: %s.map(t => { const p = document.createElement("p"); p.textContent = t; const [m, d] = again(p.outerHTML); const l = again("<ul><li>" + t.replace(">", "&gt;") + "</li></ul>");
              return [m, d.children.length, d.firstElementChild.tagName, d.textContent, l[1].querySelectorAll("li").length, l[1].querySelector("li").children.length, l[1].textContent.trim()] }),
            second: again("<p>one<br># two<br>---</p>")[1].innerHTML, head: again("<h2>C#</h2>")[1].textContent, head2: again("<h2>C #</h2>")[1].textContent } })()""" % json.dumps(LINES)
        _, out = self.run_page("x", f"return await api.frame({json.dumps(script)})")
        for text, (stored, blocks, tag, shown, items, inside, item) in zip(LINES, out["lines"]):
            self.assertEqual((blocks, tag, shown), (1, "P", text), stored)
            self.assertEqual((items, inside, item), (1, 0, text), stored)
            self.assertEqual(docs.block_kind(stored), "p", stored)
            self.assertEqual(docs.split_markdown(stored), [stored])
        self.assertEqual(out["second"], "<p>one<br># two<br>---</p>")
        self.assertEqual((out["head"], out["head2"]), ("C#", "C #"))

    def test_an_item_and_a_code_block_keep_what_they_hold(self):
        script = """Object.fromEntries(Object.entries(%s).map(([k, html]) => { const d = document.createElement("div"); d.innerHTML = html; const words = d.textContent, stored = docEdit.toMd(d), e = document.createElement("div");
          e.innerHTML = md.html(md.parse(stored)); const kinds = x => [...x.querySelectorAll("pre,table,blockquote,ul,ol,li")].map(n => n.tagName); return [k, [stored, docEdit.toMd(e) === stored, kinds(d).join(), kinds(e).join(), words.replace(/\\s+/g, ""), e.textContent.replace(/\\s+/g, "")]] }))""" % json.dumps(HTML)
        _, out = self.run_page("x", f"return await api.frame({json.dumps(script)})")
        for name, (stored, stable, before, after, words, shown) in out.items():
            self.assertEqual((before, words), (after, shown), (name, stored))
            self.assertTrue(stable, (name, stored))
            self.assertEqual(docs.split_markdown(stored), [stored], name)  # still one block

    def test_a_fence_typed_in_code_does_not_end_it(self):
        stored, _ = self.run_page("```js title=\"a b\"\nlet a\n```\n\nafter", """
          await api.clickIn('document.querySelector(".doc-blk pre code")'); await api.key('End', 'End', 35, 2); await api.press('Enter', 'Enter', 13, '\\r'); await api.type('```'); await api.sleep(1500)""")
        self.assertEqual(len(stored), 2, stored)
        self.assertEqual(stored[0], "````js title=\"a b\"\nlet a\n```\n````")

    def test_a_year_typed_first_stays_and_marks_typed_on_purpose_work(self):
        stored, _ = self.run_page("one", """
          await api.clickIn('document.querySelector(".doc-blk p")'); await api.key('End', 'End', 35); await api.press('Enter', 'Enter', 13, '\\r'); await api.sleep(300)
          await api.type('2024. was good'); await api.press('Enter', 'Enter', 13, '\\r'); await api.sleep(300)
          await api.type('- '); await api.type('item'); await api.press('Enter', 'Enter', 13, '\\r'); await api.press('Enter', 'Enter', 13, '\\r'); await api.sleep(300)
          await api.type('---'); await api.press('Enter', 'Enter', 13, '\\r'); await api.sleep(300); await api.type('end'); await api.sleep(1500)""")
        self.assertEqual(stored, ["one", "2024\\. was good", "- item", "---", "end"])


if __name__ == "__main__":
    unittest.main()
