"""A plain page's exports in the whole viewer (headless Chrome): the Markdown as a file and the PDF on A4 sheets, with
its words, its pictures and breaks that cut no line."""

import base64
import json
import os
import unittest
from pathlib import Path

import _browser as B
import _dom as D
from hermes_artifacts import store
from test_page_comments import BOOT

EXPORTS = "\nexport { Viewer, openArtifact, $list, $paper, savePagePdf, savePageMarkdown, STRINGS }\n"
START = BOOT + """
  await api.top(`(() => { window.__files = []; const make = URL.createObjectURL.bind(URL)
    URL.createObjectURL = blob => { if (blob.type === 'application/pdf' || blob.type === 'text/markdown') window.__files.push(blob); return make(blob) } })()`)
  const pressed = label => until(() => api.top(`(() => { const b = [...document.querySelectorAll('button')].find(b => b.textContent.startsWith(${JSON.stringify(label)})); if (!b) return false; b.click(); return true })()`))
  const chosen = async label => { await api.top('document.querySelector("[aria-haspopup=menu]").click()'); await pressed('Export'); await pressed(label) }
  const file = () => until(() => api.top(`(async () => { const b = window.__files[0]; if (!b) return null; const r = new FileReader(); return new Promise(ok => { r.onload = () => ok(r.result.split(',')[1]); r.readAsDataURL(b) }) })()`), 30000)
"""
ROWS = "".join(f"<tr><td>Row {i}</td><td>{i * 3}</td></tr>" for i in range(1, 121))
PAGE = f"""<!doctype html><html><head><title>t</title><style>:root[data-theme=dark]{{--ink:#eee;--ground:#111}} :root{{--ink:#123;--ground:#fff}}
body{{margin:24px;color:var(--ink);background:var(--ground);font:16px/1.5 sans-serif}} td{{border:1px solid #999;padding:4px 12px}} .screen{{color:red}}
@media print{{.screen{{display:none}}}} .chapter{{break-before:page}}</style></head><body><h1>Árvíztűrő report</h1><p class="screen">Only on screen</p>
<input value="old"><canvas width="80" height="40"></canvas><table>{ROWS}</table><h2 class="chapter">Last chapter</h2><p>The end.</p>
<script>document.querySelector('input').value='typed'; const g=document.querySelector('canvas').getContext('2d'); g.fillStyle='#0a0'; g.fillRect(0,0,80,40)</script></body></html>"""


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class PageExports(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.host = B.Host()
        cls.host.files.update(D.viewer_files(EXPORTS))
        cls.aid = store.publish(title="Report", type="page", files={"index.html": PAGE})["id"]

    @classmethod
    def tearDownClass(cls):
        cls.host.close()

    def drive(self, body, aid=None):
        url = f"http://127.0.0.1:{self.host.port}/dom/index.html"
        r = B.drive(f"const URL = {json.dumps(url)}, AID = {json.dumps(aid or self.aid)};" + START + body)
        self.assertIsNone(r.get("err"), r)
        return r.get("out")

    def test_the_markdown_is_saved_as_a_file(self):
        text = base64.b64decode(self.drive("await chosen('Markdown'); return file()")).decode("utf-8")
        self.assertIn("# Árvíztűrő report", text)
        self.assertIn("| Row 120 | 360 |", text)

    def test_the_pdf_has_the_pages_sheets_and_words_and_the_view_comes_back(self):
        out = self.drive("""
          const wide = () => api.top('Math.round(document.querySelector("[data-frame=shown] iframe").getBoundingClientRect().width)')
          const before = await wide(); await chosen('PDF'); const pdf = await file(); await api.sleep(300)
          return { pdf, before, after: await wide(), covered: await api.top('window.H.M.$paper.get()'), notes: await api.top('window.__notes'), theme: await api.frame('document.documentElement.getAttribute("data-theme")'), styles: await api.frame('document.querySelectorAll("style[data-hermes-ui]").length') }""")
        data = base64.b64decode(out["pdf"])
        if os.environ.get("HA_SHOTS"):
            Path(os.environ["HA_SHOTS"], "page.pdf").write_bytes(data)
        self.assertTrue(data.startswith(b"%PDF"))
        self.assertEqual((out["after"], out["covered"]), (out["before"], False))
        self.assertGreater(len(data), 40_000)
        self.assertNotIn("pdfMissing", out["notes"])
        self.assertEqual(data.count(b"/Subtype /Image"), 6)  # five sheets of rows, and the chapter that asks for its own

    def test_every_picture_is_in_the_pdf_and_one_that_cannot_be_is_said(self):
        """Review: pictures past the 80th were left out without a word."""
        pictures = "".join('<img width="20" height="20">' for n in range(90))
        aid = store.publish(title="Many", type="page", html=f"<!doctype html><title>Many</title><body>{pictures}<iframe src='about:blank' width=40 height=40></iframe></body>")["id"]
        first = self.drive("""
          await api.frame(`(() => { window.asked = 0; const dot = document.createElement('canvas'); dot.width = dot.height = 20; dot.getContext('2d').fillRect(0, 0, 20, 20); const data = dot.toDataURL();
            document.querySelectorAll('img').forEach((img, i) => { img.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(data.split(',')[1]), c => c.charCodeAt(0)), String(i)], { type: 'image/png' })) });
            const load = window.fetch; window.fetch = function (url) { asked++; return asked === 85 ? Promise.reject(new Error('gone')) : load.apply(this, arguments) } })()`); await api.sleep(500);
          await chosen('PDF'); await file(); await api.sleep(300);
          return { asked: await api.frame('asked'), said: await api.top('(window.__notes || []).join("|")') }""", aid)
        self.assertGreaterEqual(first["asked"], 90)
        self.assertIn("pdfMissing", first["said"])


if __name__ == "__main__":
    unittest.main()
