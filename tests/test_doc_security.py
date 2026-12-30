"""Foreign content in a doc runs nothing and restyles nothing: pasted and dropped HTML, imported Markdown, and the
SVG drawings of a doc's blocks. Each payload only notes its own name in the page (window.__ran)."""

import json
import unittest

import _browser as B


def note(name):
    return f"(window.__ran=window.__ran||[]).push('{name}')"


SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40">{}</svg>'
DRAWINGS = {
    "comment": SVG.format(f"<!--><img src=x onerror=\"{note('comment')}\"/>--><rect width='9' height='9'/>"),
    "instruction": SVG.format(f"<?x ><img src=x onerror=\"{note('instruction')}\"/>?><rect width='9' height='9'/>"),
    "cdata": SVG.format(f"<title><![CDATA[<img src=x onerror=\"{note('cdata')}\"/>]]></title><rect width='9' height='9'/>"),
    "title": SVG.format(f"<title><img xmlns='http://www.w3.org/1999/xhtml' src='x' onerror=\"{note('title')}\"/></title>"),
    "prefixed": SVG.format(f"<s:script xmlns:s='http://www.w3.org/2000/svg'>{note('prefixed')}</s:script>"),
    "root": SVG.format("<rect width='9' height='9'/>").replace("<svg ", f"<svg onload=\"{note('root')}\" "),
    "link": SVG.format(f"<a href=\"java&#9;script:{note('link')}\"><text y='20'>x</text></a>"),
    "set": SVG.format(f"<a><set attributeName='href' to=\"java&#9;script:{note('set')}\"/><text y='20'>x</text></a>"),
    "animate": SVG.format(f"<a><animate attributeName='href' dur='9s' values=\"java&#9;script:{note('animate')};#\"/><text y='20'>x</text></a>"),
}
HTML = (f"<p>One <b>bold</b><img src=x onerror=\"{note('img')}\"></p><svg onload=\"{note('svg')}\"></svg>"
        f"<script>{note('script')}</script><style>body {{ display: none }}</style>"
        f"<details open ontoggle=\"{note('toggle')}\"><summary>Sum</summary></details><p>Two</p>")


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class DocForeignContent(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from hermes_artifacts import store
        cls.store = store
        cls.host = B.Host()

    @classmethod
    def tearDownClass(cls):
        cls.host.close()

    def page(self, markdown, body):
        aid = self.store.publish(files={"doc.md": markdown}, title="Foreign", type="doc")["id"]
        r = B.drive(f"await api.size(1000, 760); await api.go({json.dumps(self.host.url(aid))}, 1800)\n"
                    "const ran = () => api.frame('window.__ran || []')\n" + body)
        self.assertIsNone(r.get("err"), r)
        return r["out"]

    def fence(self, svg):
        return f"```svg\n{svg}\n```\n\n"

    def test_a_drawing_runs_nothing(self):
        o = self.page("# T\n\n" + "".join(map(self.fence, DRAWINGS.values())), """
          await api.frame('document.querySelectorAll("#doc-page svg a").forEach(a => a.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })))')
          await api.sleep(500)
          return { ran: await ran(), drawn: await api.frame('document.querySelectorAll("#doc-page svg.w-svg").length') }
        """)
        self.assertEqual(o["ran"], [])
        self.assertEqual(o["drawn"], len(DRAWINGS))  # each still a drawing, without the payload

    def test_a_drawing_keeps_its_own_style_to_itself(self):
        styled = SVG.format("<style>rect { fill: rgb(1, 2, 3) } p { color: rgb(9, 9, 9) } @import 'x'; svg { position: fixed; inset: 0 }</style>"
                            "<rect id='mine' width='9' height='9'/>")
        o = self.page("# T\n\nWords\n\n" + self.fence(styled) + self.fence(SVG.format("<rect id='other' width='9' height='9'/>")), """
          const colour = (sel, what) => api.frame(`getComputedStyle(document.querySelector('${sel}')).${what}`)
          return { mine: await colour('#mine', 'fill'), other: await colour('#other', 'fill'), words: await colour('#doc-page p', 'color'),
            top: await api.frame('(() => { const s = document.querySelector("#mine").ownerSVGElement.getBoundingClientRect(), f = document.querySelector("#mine").closest("figure").getBoundingClientRect(); return s.top - f.top })()') }
        """)
        self.assertEqual(o["mine"], "rgb(1, 2, 3)")
        self.assertNotEqual(o["other"], "rgb(1, 2, 3)")
        self.assertNotEqual(o["words"], "rgb(9, 9, 9)")
        self.assertEqual(o["top"], 0)  # fixed to its own frame, not over the page

    TEXT = "api.frame('document.getElementById(\"doc-page\").innerText')"
    EDITS = "api.top('window.__ops.filter(o => o.op === \"doc.edit\").flatMap(o => o.args.ops.map(x => x.md))')"

    def check_words(self, o):
        self.assertEqual(o["ran"], [])
        self.assertIn("Two", o["text"])
        self.assertNotIn("display: none", o["text"])
        self.assertIn("**bold**", "\n".join(x or "" for x in o["edits"]))

    def test_pasted_html_runs_nothing(self):
        o = self.page("# T\n\nWords", """
          await api.clickIn('document.querySelector("#doc-page p")')
          await api.frame('(() => { const d = new DataTransfer(); d.setData("text/html", %s); d.setData("text/plain", "x"); document.activeElement.dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true })) })()')
          await api.sleep(1500)
          return { ran: await ran(), text: await %s, edits: await %s }
        """ % (json.dumps(HTML).replace("\\", "\\\\").replace("'", "\\'"), self.TEXT, self.EDITS))
        self.check_words(o)

    def test_dropped_html_runs_nothing_and_becomes_the_docs_own_words(self):
        o = self.page("# T\n\nWords", """
          const at = await api.frame('(() => { const b = document.querySelector("#doc-page p").getBoundingClientRect(); return [b.left + 10, b.top + 10] })()')
          await api.dropIn(at[0], at[1], { 'text/html': %s, 'text/plain': 'x' })
          await api.sleep(2000)
          return { ran: await ran(), text: await %s, edits: await %s, foreign: await api.frame('document.querySelectorAll("#doc-page details, #doc-page style, #doc-page [style]").length') }
        """ % (json.dumps(HTML), self.TEXT, self.EDITS))
        self.check_words(o)
        self.assertEqual(o["foreign"], 0)

    def test_words_the_server_refused_can_be_copied(self):
        out = self.page("# T\n\nStart.\n", """
          await api.top('window.__real = send; window.send = (op, a) => op === "doc.edit" ? Promise.resolve({ ok: false, refused: "too_long", message: "Too long" }) : __real(op, a); 1')
          await api.frame('window.__copied = null; kit.copy = text => { window.__copied = text; return Promise.resolve() }; 1')
          await api.clickIn('document.querySelectorAll(".doc-blk[data-block] p")[0]'); await api.key("End", "End", 35); await api.type(" MY OWN WORDS")
          for (let i = 0; i < 60 && !(await api.frame('!!document.querySelector(".kit-toast-act")')); i++) await api.sleep(100)
          await api.clickIn('document.querySelector(".kit-toast-act")'); return await api.frame('window.__copied')
        """)
        self.assertEqual(out, "Start. MY OWN WORDS")

    def test_a_pictures_words_run_nothing_in_a_doc_or_a_design_systems_readme(self):
        # "$`" in a replacement string puts in what stands before the match, quotes included
        words = "$` onloadstart=window.__ran=1 onerror=window.__ran=1 x"
        for address, kind, files in (("doc:a.mp4", "doc", {}), ("a.mp4", "design-system", {"tokens.json": "{}", "design-system.json": '{"title": "S"}'})):
            with self.subTest(kind):
                name = "doc.md" if kind == "doc" else "README.md"
                aid = self.store.publish(files={**files, name: f'# T\n\n![{words}]({address} "cap")\n'}, title="Foreign", type=kind)["id"]
                r = B.drive(f"await api.go({json.dumps(self.host.url(aid))}, 2000); return [await api.frame('window.__ran || 0'), await api.frame('[...document.querySelectorAll(\"video\")].map(v => v.getAttributeNames().filter(n => /^on/.test(n)).length)')]")
                self.assertIsNone(r.get("err"), r)
                self.assertEqual(r["out"], [0, [0]])

    def test_markdown_with_html_in_it_shows_it_as_text(self):
        o = self.page("# T\n\n" + HTML.replace("\n", " ") + f"\n\n[x](javascript:{note('mdlink')})\n\n![x](x\" onerror=\"{note('mdimg')})", """
          await api.frame('document.querySelectorAll("#doc-page a").forEach(a => a.click())'); await api.sleep(400)
          return { ran: await ran() }
        """)
        self.assertEqual(o["ran"], [])


if __name__ == "__main__":
    unittest.main()
