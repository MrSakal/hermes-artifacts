"""types/_kit/layout-check.js: the faults it names in a drawn layout, and what is on purpose and not named; its lines on
their way to ha_check (diagnostics.page_view). Skipped without Chrome or node."""

import json
import unittest

import _browser as B
from hermes_artifacts import diagnostics, store

HEAD = '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>X</title><script src="./support.js"></script></head><body><x-dc><div style="position: relative; width: 600px; height: 400px; font: 16px/1.4 Arial">'
TAIL = '</div></x-dc><script type="text/x-dc" data-dc-script>class Component extends DCLogic { renderVals() { return {}; } }</script></body></html>'


def box(style, words, tag="p"):
    return f'<{tag} style="position: absolute; margin: 0; {style}">{words}</{tag}>'


FAULTS = {
    "overlap": box("left: 20px; top: 20px", "Total orders") + box("left: 60px; top: 26px", "Last month"),
    "cut": '<div style="position: absolute; left: 20px; top: 20px; width: 90px; height: 24px; overflow: hidden; white-space: nowrap">A label far too long</div>',
    "edge": box("left: 540px; top: 20px; white-space: nowrap", "Past the right edge"),
    "off": box("left: 700px; top: 20px", "Nobody sees this"),
}
ON_PURPOSE = {
    "text on a picture": '<img alt="Sea" style="position: absolute; left: 0; top: 0; width: 600px; height: 200px" src="data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22/%3E">' + box("left: 20px; top: 20px", "Over the sea"),
    "a card over words": box("left: 20px; top: 20px", "Words under the card") + '<div style="position: absolute; left: 10px; top: 10px; width: 200px; height: 60px; background: #fff">' + box("left: 12px; top: 12px", "On the card") + "</div>",
    "ellipsis": '<div style="position: absolute; left: 20px; top: 20px; width: 90px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">A label far too long</div>',
    "a watermark": box("left: 0; top: 0; font-size: 60px; opacity: .1", "DRAFT") + box("left: 20px; top: 20px", "Words over it"),
    "a list that scrolls": '<div style="position: absolute; left: 20px; top: 20px; width: 200px; height: 40px; overflow: auto">One<br>Two<br>Three<br>Four</div>',
    "a carousel's next slide": '<div style="position: absolute; left: 20px; top: 20px; width: 200px; height: 40px; overflow: hidden">' + box("left: 0; top: 0", "First") + box("left: 200px; top: 0", "Second") + "</div>",
    "tight headings": '<h1 style="margin: 0; font-size: 60px; line-height: .95">Two lines of a heading set tight</h1>',
    "words with a part in bold": "<p>One <b>two</b> three</p>",
    "a shape over the edge": '<div style="position: absolute; left: 500px; top: 300px; width: 300px; height: 300px; border-radius: 50%; background: #ccc"></div>',
}


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class LayoutCheckTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.host = B.Host()

    @classmethod
    def tearDownClass(cls):
        cls.host.close()

    def lines_of(self, parts):
        """{name: the lines the page logged for that artboard}"""
        names = {f"B{i}.dc.html": name for i, name in enumerate(parts)}
        files = {path: HEAD + parts[name] + TAIL for path, name in names.items()}
        files["canvas.json"] = {"v": 3, "boards": {p: {"x": i * 700, "y": 0, "w": 600, "h": 400} for i, p in enumerate(names)}, "order": list(names)}
        aid = store.publish(title="Layout", type="design", files=files)["id"]
        r = B.drive(f"""await api.size(1300, 760); await api.go({json.dumps(self.host.url(aid))}, 800)
          for (let i = 0; i < 100 && !(await api.frame('window.__design && Object.values(__design.boards).every(b => b.frame && b.frame.ready)')); i++) await api.sleep(100)
          await api.sleep(1500); return await api.top('window.__events ? window.__events.filter(e => e.event === "diag").flatMap(e => e.detail.entries.map(x => x.m)) : null')""")
        self.assertIsNone(r.get("err"), r)
        out = {name: [] for name in parts}
        for m in r["out"] or [x for x in r["logs"]]:
            m = str(m)
            if "Layout: " in m:
                path, line = m.split("Layout: ", 1)[1].split(": ", 1)
                out[names[path]].append(line)
        return out

    def test_faults_are_named(self):
        out = self.lines_of(FAULTS)
        self.assertEqual(out["overlap"], ['p "Total orders" and p "Last month" overlap'])
        self.assertRegex(out["cut"][0], r'^div "A label far too long" is cut at the right \(\d+ px\)$')
        self.assertRegex(out["edge"][0], r'^p "Past the right edge" is cut at the right \(\d+ px\)$')
        self.assertRegex(out["off"][0], r'^p "Nobody sees this" is off the page, past its right \(\d+ px\)$')
        self.assertEqual([len(v) for v in out.values()], [1, 1, 1, 1], out)

    def test_what_is_on_purpose_is_not(self):
        self.assertEqual(self.lines_of(ON_PURPOSE), {name: [] for name in ON_PURPOSE})


class LayoutLinesTests(unittest.TestCase):
    def test_ha_check_gets_them_beside_the_errors(self):
        meta = {"versions": [{"n": 1}]}
        op = diagnostics.parse_diag(meta, {"version": 1, "entries": [{"k": "console", "m": f"Layout: A.dc.html: p {i} is cut", "at": "x:1"} for i in range(12)]
                                           + [{"k": "error", "m": "boom"}]}, "desktop")
        rec = {}
        diagnostics._apply(rec, op, 1.0)
        page = diagnostics.page_view(rec["v1"])
        self.assertEqual(page["layout"], [f"A.dc.html: p {i} is cut" for i in range(10)])
        self.assertEqual(([e["m"] for e in page["errors"]], page["more"]), (["boom"], 0))
        self.assertNotIn("layout", diagnostics.page_view({"entries": [{"k": "error", "m": "x", "n": 1}]}))


if __name__ == "__main__":
    unittest.main()
