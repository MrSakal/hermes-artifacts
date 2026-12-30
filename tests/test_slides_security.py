"""A slide's markup runs nothing: not where it is shown, not where it is parsed again (a list made of it), not in the web
page exported from it. That page still works when it is opened from the disk. Each payload notes its name in window.__ran."""

import json
import tempfile
import unittest
from pathlib import Path

import _browser as B
from hermes_artifacts import store


def note(name):
    return f"(window.__ran=window.__ran||[]).push('{name}')"


def picture(name):
    return f'<img src=x onerror="{note(name)}">'


# Each is harmless as it is first read, and a picture that runs script when what became of it is read again
PAYLOADS = {
    "noscript": f"<noscript><!-- </noscript>{picture('noscript')} --></noscript>",
    "comment": f"<svg><desc><!-- </desc></svg>{picture('comment')} --></desc></svg>",
    "template": f"<template>{picture('template')}</template>",
    "math": f'<math><mtext><table><mglyph><style><!--</style><img title="--&gt;{picture("math").replace(chr(34), "&quot;").replace("<", "&lt;").replace(">", "&gt;")}">',
    "break": f'<b title="<br>{picture("break").replace(chr(34), "&quot;")}">bold</b>',
}
READY = 'for (let i = 0; i < 40 && !(await api.frame(\'!!document.querySelector(".sl-clip #note")\')); i++) await api.sleep(100)'


def deck(words):
    slides = {name: f'<section id="{name}"><p id="note" style="position:absolute;left:200px;top:200px;width:700px;font-size:40px">First<br>Second{words}</p></section>' for name in ("one", "two")}
    return {"deck.json": {"title": "Foreign", "order": list(slides)}, **{f"slides/{name}.html": html for name, html in slides.items()}}


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class SlideForeignContent(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.host = B.Host()

    @classmethod
    def tearDownClass(cls):
        cls.host.close()

    def drive(self, words, body):
        aid = store.publish(title="Foreign", type="slides", files=deck(words))["id"]
        r = B.drive(f"await api.size(1280, 800); await api.go({json.dumps(self.host.url(aid))}, 800); {READY}; await api.sleep(500)\n{body}")
        self.assertIsNone(r.get("err"), r)
        return r["out"]

    def test_a_list_made_of_a_text_runs_nothing_and_keeps_its_words(self):
        for name, payload in PAYLOADS.items():
            with self.subTest(name):
                out = self.drive(payload, """
                  const shape = () => api.frame('(e => [e.tagName, e.children.length, e.textContent])(document.querySelector(".sl-clip #note"))')
                  const button = labels => '[...document.querySelectorAll(".sl-tools button")].find(b => b.offsetParent && ' + JSON.stringify(labels) + '.includes(b.getAttribute("aria-label")))'
                  const make = async words => { await api.clickIn(button(["List", "Lista"])); await api.sleep(300); await api.clickIn('[...document.querySelectorAll(".kit-menu button")].find(b => ' + words + '.test(b.textContent))'); await api.sleep(500); return shape() }
                  const at = await api.frame('(b => [b.left + 20, b.top + 20])(document.querySelector(".sl-clip #note").getBoundingClientRect())')
                  await api.mouse(at[0], at[1]); await api.sleep(300)
                  const list = await make('/Bulleted|Felsorolás/'), plain = await make('/None|Nincs/')
                  return { list, plain, ran: await api.frame('window.__ran || []') }
                """)
                self.assertEqual(out["ran"], [])
                self.assertEqual((out["list"][0], out["list"][1], out["plain"][0]), ("UL", 2, "P"), out)
                self.assertRegex(out["plain"][2], "^First.*Second")

    def test_names_every_object_has_are_only_names(self):
        aid = store.publish(title="Names", type="slides", files={"deck.json": {"title": "Names", "order": ["toString", "note"], "slides": [{"id": "note", "layout": "title", "title": "Real"}]}})["id"]
        r = B.drive(f"await api.go({json.dumps(self.host.url(aid))}, 2000); return await api.frame('[document.querySelectorAll(\"#sl-rail .sl-thumb\").length, document.querySelector(\".sl-clip\").textContent.trim()]')")
        self.assertIsNone(r.get("err"), r)
        self.assertEqual((r["logs"], r["out"]), ([], [1, "Real"]))

    def test_the_exported_page_runs_only_its_own_script_and_works_from_the_disk(self):
        for name, payload in PAYLOADS.items():
            with self.subTest(name):
                page = self.drive(payload, """
                  await api.top('window.__post("export", {id: "html"})'); await api.sleep(1000)
                  return await api.top('Promise.resolve(window.__ops.find(o => o.op === "download").args.content).then(c => c.text ? c.text() : c)')
                """)
                self.assertNotIn("script-src 'unsafe-inline'", page)
                with tempfile.TemporaryDirectory() as folder:
                    # an inline handler that got past the cleaning: the page's own policy stops it
                    file = Path(folder) / "deck.html"
                    file.write_text(page.replace("</section>", picture("policy") + "</section>", 1), encoding="utf-8")
                    r = B.drive(f"await api.go({json.dumps(file.as_uri())}, 1000);" + """
                      const shown = () => api.top('[...document.querySelectorAll("#c > section")].map(s => getComputedStyle(s).display !== "none" ? 1 : 0).join("")')
                      const first = await shown(); await api.key('ArrowRight', 'ArrowRight', 39); await api.sleep(200)
                      return { first, next: await shown(), scaled: await api.top('document.getElementById("c").style.transform'), ran: await api.top('window.__ran || []') }""")
                self.assertIsNone(r.get("err"), r)
                self.assertEqual((r["out"]["first"], r["out"]["next"], r["out"]["ran"]), ("10", "01", []))
                self.assertIn("scale(", r["out"]["scaled"])


if __name__ == "__main__":
    unittest.main()
