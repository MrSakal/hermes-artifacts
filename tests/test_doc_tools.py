"""The doc's reading tools and new blocks (types/doc): word count, zoom steps, Markdown/text import,
the table of contents and footnotes. Pure logic runs under node; the page wiring is checked in its source."""
import json
import shutil
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DOC = ROOT / "plugin" / "hermes_artifacts" / "types" / "doc"
NODE = shutil.which("node")

PURE_SCRIPT = r"""
const fs = require('fs');
const src = fs.readFileSync(process.argv[1], 'utf8').replace(/\r\n/g, '\n');
const a = src.indexOf('// >>> pure'), b = src.indexOf('// <<< pure');
const P = new Function(src.slice(a, b) + '\nreturn PURE;')();
const cases = JSON.parse(process.argv[2]);
console.log(JSON.stringify(cases.map(([name, args]) => P[name](...args))));
"""

MD_SCRIPT = r"""
global.window = {};
require(process.argv[1]); require(process.argv[2]);
const md = window.md, wg = window.docWidgets;
const out = {};
const notes = 'See this[^1] and that[^note].\n\n[^1]: The first note.\n\n[^note]: A *named* one.';
out.notesAst = md.parse(notes).map((b) => b.t);
out.notesHtml = md.html(md.parse(notes));
const doc = '# Title\n\n```toc\n```\n\n## Intro\n\ntext\n\n### Detail $1\n\n## Intro\n\n#### Deep';
out.headings = md.headings(md.parse(doc));
out.tocMd = md.tocMd(md.parse(doc));
out.tocHtml = wg.html('toc', '', { bare: true, headings: md.headings(md.parse(doc)) });
out.tocEmpty = wg.html('toc', '', { bare: true, headings: [], labels: { tocEmpty: 'none yet' } });
out.tocBox = wg.html('toc', '', { headings: [] });
out.tocIsWidget = !!wg.kinds.toc;
console.log(JSON.stringify(out));
"""


def node(script, *args):
    r = subprocess.run([NODE, "-e", script, *args], capture_output=True, text=True, encoding="utf-8", timeout=60)
    if r.returncode != 0:
        raise AssertionError(r.stderr[-3000:])
    return json.loads(r.stdout)


@unittest.skipUnless(NODE, "node is not installed")
class DocToolsPureTests(unittest.TestCase):
    def pure(self, *cases):
        return node(PURE_SCRIPT, str(DOC / "doc.js"), json.dumps(list(cases)))

    def test_word_and_character_count_reads_words_not_markup(self):
        got = self.pure(["countText", [[]]], ["countText", [["Hello world"]]],
                        ["countText", [["don't stop", "e-mail 3.5 kg", "  spaced   out  "]]],
                        ["countText", [["Árvíztűrő tükörfúrógép"]]], ["countText", [["— · —"]]])
        self.assertEqual(got[0], {"words": 0, "chars": 0})
        self.assertEqual(got[1], {"words": 2, "chars": 11})
        self.assertEqual(got[2], {"words": 7, "chars": 10 + 13 + 10})  # runs of white space count once, edges none
        self.assertEqual(got[3]["words"], 2)
        self.assertEqual(got[4]["words"], 0)

    def test_zoom_steps_from_any_zoom(self):
        got = self.pure(["zoomStep", [1, 1]], ["zoomStep", [1, -1]], ["zoomStep", [1.37, 1]], ["zoomStep", [1.37, -1]],
                        ["zoomStep", [2, 1]], ["zoomStep", [0.5, -1]])
        self.assertEqual(got, [1.1, 0.9, 1.5, 1.25, 2, 0.5])

    def test_markdown_import_keeps_markdown_and_text_import_escapes_it(self):
        got = self.pure(["importMd", ["notes.md", "\ufeff# Title\r\n\r\n- a\r\n- b\r\n"]],
                        ["importMd", ["notes.txt", "# 3 items\n- one\n1. two\n*star* [x] ---\n\n\nnext para"]],
                        ["importMd", ["empty.txt", " \n\n "]])
        self.assertEqual(got[0], "# Title\n\n- a\n- b")
        self.assertEqual(got[1], "\\# 3 items\\\n\\- one\\\n1\\. two\\\n\\*star\\* \\[x\\] ---\n\nnext para")
        self.assertEqual(got[2], "")


@unittest.skipUnless(NODE, "node is not installed")
class DocBlocksTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.out = node(MD_SCRIPT, str(DOC / "markdown.js"), str(DOC / "widgets.js"))

    def test_footnotes_parse_and_draw_with_their_source(self):
        self.assertEqual(self.out["notesAst"], ["p", "fndef", "fndef"])
        html = self.out["notesHtml"]
        self.assertIn('<sup class="fn-ref" data-md="[^1]" contenteditable="false"><a href="#fn-1">1</a></sup>', html)
        self.assertIn('<p class="fn-def" id="fn-note"><span class="fn-num" data-md="[^note]:" contenteditable="false">note</span> A <em>named</em> one.</p>', html)

    def test_table_of_contents_lists_headings_with_the_html_ids(self):
        self.assertTrue(self.out["tocIsWidget"])
        self.assertEqual(self.out["headings"], [
            {"level": 1, "text": "Title", "id": "title"}, {"level": 2, "text": "Intro", "id": "intro"},
            {"level": 3, "text": "Detail $1", "id": "detail-1"}, {"level": 2, "text": "Intro", "id": "intro-2"}])
        self.assertEqual(self.out["tocMd"], "- [Title](#title)\n  - [Intro](#intro)\n    - [Detail $1](#detail-1)\n  - [Intro](#intro-2)")
        self.assertIn('<li class="l2"><a href="#intro-2">Intro</a></li>', self.out["tocHtml"])
        self.assertEqual(self.out["tocEmpty"], '<p class="w-toc-none">none yet</p>')
        self.assertNotIn("w-src", self.out["tocBox"])  # a toc has no source to open


class DocPageWiringTests(unittest.TestCase):
    """What only the live page shows, held to its source: Viewing mode, the "…" menu, import."""

    @classmethod
    def setUpClass(cls):
        cls.src = (DOC / "doc.js").read_text("utf-8").replace("\r\n", "\n")

    def test_viewing_mode_is_read_only_and_hides_suggestions_and_comments(self):
        self.assertIn('if (!live || mode === "view" || pendingOf(b.md) !== null', self.src)  # editable()
        self.assertIn('if (mode === "view" || id === drawnAs) return [];', self.src)  # sugFor
        self.assertIn('return mode === "view" ? [] : suggestions.filter(', self.src)  # sugAfter
        self.assertIn('if (mode === "view") return null; // Viewing hides the threads\' numbered marks too', self.src)
        self.assertIn('setMode("view")', self.src)
        self.assertIn('if (m !== "view") try { localStorage.setItem(MODE_KEY, m); }', self.src)  # never reopened in Viewing

    def test_import_is_wired(self):
        self.assertIn("ask(T.importAsk, undefined, T.importInsert, T.importReplace)", self.src)


if __name__ == "__main__":
    unittest.main()
