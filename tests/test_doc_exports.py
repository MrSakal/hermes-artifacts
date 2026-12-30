"""What a doc leaves as (types/doc/exports.js, word.js): each format with every block and mark, its pictures in it, hostile
content harmless, tall blocks over several PDF pages."""

import base64
import io
import json
import re
import subprocess
import unittest
import zipfile
from xml.etree import ElementTree

import _browser as B
from hermes_artifacts import docs, store
import test_doc_steps as steps

DOC = steps.PLUGIN / "hermes_artifacts" / "types" / "doc"
W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
CODE = "```js\nconst chip = '{{@Anna}}' // [x](javascript:1)\n```"
RICH = "\n\n".join([
    "# Title", "## [Centred]{.center}", "[right **bold** ==marked==]{.right}", "x[2]{.sup} H[2]{.sub}O [big]{.fs-20} [red]{.red} [on teal]{.bg-teal} [u]{.underline} ~~gone~~ *leaning* `code`",
    "Due {{date:2026-11-20}} by {{@Anna}}, {{select:Status=Done}}.", "> [!WARNING]\n> Careful", "> plain quote", "> [!toggle]- More\n> inside", "3. three\n4. four", "Between", "1. one\n   1. deep\n2. two",
    "- [x] done\n- [ ] open", "| []{.col-230} A | B |\n| --- | --: |\n| [f]{.bg-red} | 1 |\n| a<br> | 2 |", CODE, "```toc\n```", "[to it](#centred) and [out](https://a.hu) and [bad](javascript:alert)", "Said[^1].", "[^1]: The note", "---", "Árvíztűrő tükörfúrógép"])


@unittest.skipUnless(B.NODE, "node is not installed")
class FormatTests(unittest.TestCase):
    def node(self, body, *args):
        script = ("global.window = global; for (const f of ['markdown.js', 'widgets.js', 'word.js', 'exports.js']) require(process.argv[1] + '/' + f);"
                  "const [text, urls] = JSON.parse(process.argv[2]), tree = md.parse(text), date = v => 'D' + v; console.log(JSON.stringify((() => {" + body + "})()))")
        r = subprocess.run([B.NODE, "-e", script, str(DOC), json.dumps(args)], capture_output=True, text=True, encoding="utf-8", timeout=30)
        self.assertEqual(r.returncode, 0, r.stderr)
        return json.loads(r.stdout)

    def test_markdown_for_elsewhere(self):
        got = self.node("return docExports.portable(text, urls, date)", RICH + "\n\n![P](doc:a.png)", {"doc:a.png": "data:image/png;base64,AA"})
        self.assertIn("Due D2026-11-20 by @Anna, Done.", got)
        self.assertIn(CODE, got)
        self.assertIn("- [Title](#title)\n  - [Centred](#centred)", got)
        self.assertIn("[bad](#)\n", got)
        self.assertIn("![P](data:image/png;base64,AA)", got)
        self.assertIn("| A | B |", got)
        self.assertIn("x[2]{.sup}", got)

    def test_plain_text(self):
        got = self.node("return docExports.plainText(tree, date)", RICH, {})
        for part in ("Title\n\nCentred\n\nright bold marked\n", "x2 H2O", "by @Anna, Done.", "More\n  inside", "3. three\n4. four", "1. one\n  1. deep\n2. two", "[x] done\n[ ] open", "A\tB\nf\t1", "out (https://a.hu) and bad\n", "Said[1].", "[1] The note"):
            self.assertIn(part, got)

    def word(self, text, images="{}"):
        files = self.node(f"return docWord({{tree, title: 'T <&>', lang: 'hu', formatDate: date, look: {{body: 'Calibri', head: 'Georgia', accent: '112233'}}, images: {images}, widgets: new Map()}}).files", text, {})
        for name, xml in files.items():
            ElementTree.fromstring(xml.split("?>", 1)[1])
        return files

    def test_word_has_every_mark_and_is_well_formed(self):
        files = self.word(RICH)
        body = files["word/document.xml"]
        for part in ('<w:jc w:val="center"/>', '<w:jc w:val="right"/>', '<w:vertAlign w:val="superscript"/>', '<w:vertAlign w:val="subscript"/>', '<w:sz w:val="40"/>', '<w:color w:val="C4362B"/>',
                     'w:fill="CFEFEB"', 'w:color="A68A0A"', 'w:fill="F9D6D5"', "<w:strike/>", "D2026-11-20", "Árvíztűrő tükörfúrógép", '<w:lang w:val="hu-HU"/>'):
            self.assertIn(part, body + files["word/styles.xml"])
        names = set(re.findall(r'w:bookmarkStart w:id="\d+" w:name="(\w+)"', body))
        self.assertTrue(names and set(re.findall(r'w:anchor="(\w+)"', body)) <= names)
        self.assertNotIn("javascript", re.sub(r"const chip.*?</w:t>", "", body) + files["word/_rels/document.xml.rels"])

    def test_names_every_object_has_are_only_names(self):
        text = "# Constructor\n\n# Constructor\n\n[to it](#constructor-2)"
        self.assertEqual([head["id"] for head in self.node("return md.headings(tree)", text, {})], ["constructor", "constructor-2"])
        self.assertIn('id="constructor"', self.node("return md.html(tree, u => u)", text, {}))
        body = self.word(text)["word/document.xml"]
        self.assertIn(re.search(r'w:anchor="(\w+)"', body)[1], re.findall(r'w:name="(\w+)"', body))

    def test_line_spacing_justified_words_and_a_video(self):
        text = "[Wide]{.justify .lh-200}\n\n![Clip](doc:a.mp4)"
        body = self.word(text)["word/document.xml"]
        self.assertIn('<w:spacing w:line="480" w:lineRule="auto"/>', body)
        self.assertIn('<w:jc w:val="both"/>', body)
        self.assertIn("Clip", body)
        self.assertNotIn("doc:a.mp4", self.node("return docExports.portable(text, urls, date)", text, {}))
        self.assertIn("Clip", self.node("return docExports.plainText(tree, date)", text, {}))

    def test_each_numbered_list_of_word_counts_from_its_own_start(self):
        files = self.word("3. three\n4. four\n\nBetween\n\n1. one\n2. two")
        self.assertEqual(re.findall(r'<w:numId w:val="(\d+)"/>', files["word/document.xml"]), ["2", "2", "3", "3"])
        self.assertEqual(re.findall(r'<w:lvlOverride w:ilvl="0"><w:startOverride w:val="(\d+)"', files["word/numbering.xml"]), ["3", "1"])


HOSTILE = "\n\n".join(["# <script>window.bad=1</script>", '<img src=x onerror="window.bad=1">', "[x](javascript:window.bad=1)", '![" onerror="window.bad=1](https://a.hu/track.png)',
                       "```svg\n<svg xmlns=\"http://www.w3.org/2000/svg\" onload=\"window.bad=1\"><script>window.bad=1</script><rect width=\"9\" height=\"9\"/></svg>\n```", "</style></title><script>window.bad=1</script>", "bell \x07 ]]> end"])
CATCH = r"""
const exported = async (id, scope) => {
  const before = await api.top('window.__ops.filter(o => o.op === "download").length')
  await api.top(`window.__post("export", {id: ${JSON.stringify(id)}})`); await api.sleep(300)
  if (scope) { await api.clickIn(`[...document.querySelectorAll(".doc-dlg button")].find(b => b.textContent === ${JSON.stringify(scope)})`) }
  for (let i = 0; i < 100; i++) { await api.sleep(200); if (await api.top('window.__ops.filter(o => o.op === "download").length') > before) break }
  await api.sleep(200)
  return api.top(`(async () => { const a = window.__ops.filter(o => o.op === "download").pop().args, bytes = new Uint8Array(await new Blob([a.content]).arrayBuffer()); let s = ""; for (let i = 0; i < bytes.length; i += 9999) s += String.fromCharCode(...bytes.subarray(i, i + 9999)); return [a.name, btoa(s)] })()`)
}
"""


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class ExportTests(unittest.TestCase):
    setUpClass = steps.PageUndoTests.__dict__["setUpClass"]
    tearDownClass = steps.PageUndoTests.__dict__["tearDownClass"]

    def page(self, body, md, setup=None):
        out = steps.PageUndoTests.run_page(self, CATCH + "const out = []\n" + body + "\nreturn out", md=md, setup=setup)[1]
        return [(one[0], base64.b64decode(one[1])) if isinstance(one, list) and len(one) == 2 else one for one in out]

    def test_a_tall_table_goes_over_several_pages(self):
        rows = "\n".join(f"| row {i} | words |" for i in range(90))
        out = self.page("out.push(await exported('pdf'), await said())", f"# T\n\nBefore\n\n| A | B |\n| --- | --- |\n{rows}\n\nAfter")
        self.assertEqual(out[0][0], "T.pdf")
        self.assertTrue(out[0][1].startswith(b"%PDF"))
        self.assertGreaterEqual(out[0][1].count(b"/DCTDecode"), 4)
        self.assertIn("pages are pictures", out[1])

    def test_a_picture_with_a_name_every_object_has(self):
        out = self.page("out.push(await exported('docx'))", "# T\n\n![x](constructor)\n")
        with zipfile.ZipFile(io.BytesIO(out[0][1])) as word:
            self.assertNotIn("NaN", word.read("word/document.xml").decode("utf-8"))
            self.assertEqual([name for name in word.namelist() if "undefined" in name], [])

    def test_pictures_of_a_tab_not_opened_and_the_scope(self):
        picture = "data:image/png;base64," + base64.b64encode(PNG).decode()

        def second_tab(aid):
            name = docs.upload(aid, picture)["src"]
            state = docs.read(aid)
            docs.apply(aid, [{"op": "add_tab", "title": "Second", "md": f"Words\n\n![Dot]({name})\n\n{{{{@Anna}}}}"}], by="hermes", base_rev=state["rev"])
            return {}
        out = self.page("""await api.top('fetch("/hook/hermes")'); await api.sleep(2500)
          out.push(await exported('docx', 'All tabs'), await exported('md', 'This tab'), await exported('md', 'All tabs'))""", "# T\n\nFirst", second_tab)
        word = zipfile.ZipFile(io.BytesIO(out[0][1]))
        self.assertEqual(word.read("word/media/image1.png"), PNG)
        self.assertIn(f'cx="{3 * 9525}" cy="{2 * 9525}"', word.read("word/document.xml").decode())
        self.assertNotIn("Second", out[1][1].decode())
        self.assertIn(f"![Dot]({picture})\n\n@Anna", out[2][1].decode())

    def test_hostile_content_stays_harmless_and_dark_is_paper_light(self):
        out = self.page("""await api.top('window.__post("theme", {mode: "dark", vars: {bg: "#101010", fg: "#eeeeee", accent: "#ffaa00"}})'); await api.sleep(300)
          out.push(await exported('html'), await exported('pdf'), await exported('docx'), await api.frame('typeof window.bad'))""", HOSTILE)
        web = out[0][1].decode()
        self.assertEqual(web.count("</style>"), 1)
        self.assertIn("default-src 'none'; img-src data:;", web)
        content = web.split("</head>")[1]
        for part in ("<script", "onload=", 'src="https', "javascript:", "<img"):
            self.assertNotIn(part, content.replace("&lt;", " "))
        self.assertTrue(out[1][1].startswith(b"%PDF"))
        ElementTree.fromstring(zipfile.ZipFile(io.BytesIO(out[2][1])).read("word/document.xml"))
        self.assertEqual(out[3], "undefined")

    def test_the_design_system_goes_along(self):
        def wear(aid):
            system = store.publish(path=str(steps.ROOT / "examples" / "design-system"), title="Look", type="design-system")["id"]
            docs.apply(aid, [{"op": "settings", "set": {"system": system}}], by="hermes")
            return {}
        out = self.page("""await api.top('fetch("/hook/hermes").then(r => r.text())'); await api.sleep(4000)
          out.push(await exported('html'), await exported('docx'), await exported('pdf'), await api.frame('getComputedStyle(document.getElementById("doc-page")).fontFamily.split(",")[0].replace(/"/g, "")'))""", "# T\n\nWords", wear)
        self.assertIn('class="doc-prose doc-worn"', out[0][1].decode())
        self.assertRegex(out[0][1].decode(), r"\.doc-worn \{[^}]*--color-accent")
        self.assertIn(f'w:ascii="{out[3]}"', zipfile.ZipFile(io.BytesIO(out[1][1])).read("word/styles.xml").decode())
        self.assertTrue(out[2][1].startswith(b"%PDF"))


def _png():
    import struct
    import zlib
    chunk = lambda kind, data: struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))  # noqa: E731
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 3, 2, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress((b"\0" + b"\x20\x80\xc0" * 3) * 2)) + chunk(b"IEND", b"")


PNG = _png()

if __name__ == "__main__":
    unittest.main()
