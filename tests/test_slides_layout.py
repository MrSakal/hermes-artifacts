"""The slide editor's layout and menus, the layout faults it tells Hermes, and the colours of its files with a design system."""

import base64
import io
import json
import re
import unittest
import zipfile

import test_slides_edit as shared  # its driver helpers; first: it finds the plugin and the tests' folder

import _browser as B
from hermes_artifacts import store

WORDS = '<h1 id="head" style="position:absolute;left:200px;top:200px;width:800px;margin:0;font-size:80px">Head</h1>'


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class LayoutTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.host = B.Host()

    @classmethod
    def tearDownClass(cls):
        cls.host.close()

    def run_deck(self, body, slides=None, theme=None, **deck):
        slides = slides or {"one": WORDS, "two": "<h2>Second</h2>", "three": "<h2>Third</h2>"}
        files = {f"slides/{name}.html": f'<section id="{name}">{inner}</section>' for name, inner in slides.items()}
        aid = store.publish(title="Layout", type="slides", files={"deck.json": {"title": "Layout", "order": list(slides), **deck}, **files})["id"]
        r = B.drive(f"await api.size(1300, 800); await api.go({json.dumps(self.host.url(aid, theme=theme))}, 800); {shared.READY}\n await api.sleep(800); {shared.DO}" + """
          const rect = sel => api.frame('(b => [b.left, b.top, b.width, b.height])(document.querySelector("' + sel + '").getBoundingClientRect())')
          const menu = () => api.frame('[...document.querySelectorAll(".kit-menu [role^=menuitem]")].map(b => (b.querySelector("span:not([class*=icon])") || b).textContent.trim() || b.textContent.trim())')
          const rightClick = async (sel, dx, dy) => { const b = await rect(sel); await api.frame('document.querySelector("' + sel + '").dispatchEvent(new MouseEvent("contextmenu", {bubbles: true, cancelable: true, clientX: ' + (b[0] + dx) + ', clientY: ' + (b[1] + dy) + '}))'); await api.sleep(250); const found = await menu(); await api.key("Escape", "Escape", 27); await api.sleep(150); return found }
          const view = async re => { await click(VIEW); await item(re) }
        """ + body)
        self.assertIsNone(r.get("err"), r)
        return aid, r["out"]

    def ordered(self, found, *patterns):
        """Each pattern is in one entry of the menu, in this order."""
        at = [next((i for i, words in enumerate(found) if re.search(pattern, words)), None) for pattern in patterns]
        self.assertNotIn(None, at, (patterns, found))
        self.assertEqual(at, sorted(at), found)

    def test_a_guide_is_dragged_out_of_a_ruler_and_goes_with_the_rulers(self):
        aid, out = self.run_deck("""
          const rules = () => api.frame('document.querySelectorAll(".sl-rule").length'), ruler = () => api.frame('!!document.querySelector(".sl-ruler").getClientRects().length'), seen = [await ruler()]
          await view('/^(Rulers|Vonalzók)/'); seen.push(await ruler())
          const s = await rect("#sl-stage"), k = s[2] / 1920
          await api.drag(s[0] + 300, s[1] - 10, s[0] + 320, s[1] + 540 * k); await api.sleep(300)
          await api.drag(s[0] - 10, s[1] + 200, s[0] + 960 * k, s[1] + 210); await api.sleep(300); const two = await rules()
          await api.drag(s[0] - 10, s[1] + 200, s[0] - 14, s[1] + 210); await api.sleep(300); const beside = await rules()
          await keys("z", { ctrlKey: true }); const undone = await rules(); await keys("y", { ctrlKey: true })
          await api.clickIn('document.querySelector(".sl-clip #head")'); await api.sleep(300)
          const ends = await api.frame('[...document.querySelectorAll(".is-x .sl-rspan b")].map(b => +b.textContent)')
          await api.sleep(2500); await view('/^(Rulers|Vonalzók)/')
          return { seen, two, beside, undone, ends, off: [await ruler(), await rules()] }
        """)
        self.assertEqual((out["seen"], out["two"], out["beside"], out["undone"], out["off"]), ([False, True], 2, 2, 1, [False, 0]), out)
        self.assertEqual(out["ends"], [200, 1000], out)
        guides = json.loads((store.version_dir(aid) / "deck.json").read_text(encoding="utf-8"))["guides"]
        self.assertEqual([g["axis"] for g in guides], ["y", "x"])
        for guide, middle in zip(guides, (540, 960)):
            self.assertAlmostEqual(guide["at"], middle, delta=4)

    def test_a_deck_with_guides_opens_with_its_rulers(self):
        _, out = self.run_deck("""return await api.frame('[document.querySelectorAll(".sl-rule").length, !!document.querySelector(".sl-ruler").getClientRects().length]')""",
                               guides=[{"axis": "x", "at": 500}])
        self.assertEqual(out, [1, True])

    def test_the_menus_have_their_entries_in_order(self):
        _, out = self.run_deck("""
          await api.clickIn(thumb(0)); const o = { element: await rightClick(".sl-clip #head", 20, 20), empty: await rightClick(".sl-clip section", 5, 5), rail: await rightClick("#sl-rail .sl-thumb", 20, 20) }
          await click(VIEW); o.view = await menu(); await api.key("Escape", "Escape", 27); await api.sleep(200); await view('/^(Grid|Rács)/'); o.grid = await rightClick("#sl-grid .sl-thumb", 20, 20)
          await click(VIEW); o.gridView = await menu(); await api.key("Escape", "Escape", 27); await api.sleep(200); await view('/^(One slide|Egy dia)/')
          const zoomed = () => api.frame('document.querySelector(".kit-step-n").textContent'); await click(VIEW); o.zoom = [await zoomed()]; await api.clickIn('document.querySelectorAll(".kit-step button")[1]'); await api.sleep(200); o.zoom.push(await zoomed()); await api.key("Escape", "Escape", 27)
          await api.clickIn('document.querySelector(".sl-clip #flow")'); await api.sleep(300); o.flow = await rightClick(".sl-clip #flow", 10, 10)
          o.face = await api.frame('[...document.querySelectorAll(".sl-tface span")].map(s => s.textContent)'); return o
        """, slides={"one": WORDS + '<h2 id="flow" style="font-size:70px">Flow</h2>', "two": "<h2>Second</h2>", "three": "<h2>Third</h2>"})
        self.assertGreater(int(out["zoom"][1][:-1]), int(out["zoom"][0][:-1]), out["zoom"])
        self.assertRegex(" ".join(out["face"]), "^(Heading|Címsor) 2 70$")
        self.assertFalse([words for words in out["flow"] if re.search("Order|Sorrend|Align|Igazítás|Free position|Szabad elhelyezés|Paste properties|Tulajdonságok beillesztése", words)], out["flow"])
        self.ordered(out["element"], "^(Order|Sorrend)", "^(Align|Igazítás)")
        self.ordered(out["element"], "Cut|Kivágás", "^(Copy|Másolás)", "link", "^(Paste|Beillesztés)", "Paste to replace|a helyére", "Duplicate|^Másolat", "Lock|Zárolás",
                     "Copy properties|Tulajdonságok másolása", "Scale|Méretezés", "Delete|Törlés")
        self.ordered(out["empty"], "Paste|Beillesztés", "Select all|Összes kijelölése", "link", "Fit|illesztése")
        self.assertEqual(len(out["empty"]), 4, out["empty"])
        self.ordered(out["rail"], "Duplicate|másolata", "Cut|kivágása", "Copy slide|Dia másolása", "Paste|beillesztése", "link", "Skip|kihagyása", "thumbnail|bélyegkép", "Add slide|Új dia", "Move|Áthelyezés", "Delete|törlése")
        self.ordered(out["grid"], "Duplicate|másolata", "Copy slide|Dia másolása", "link", "Skip|kihagyása", "thumbnail|bélyegkép", "new section|új szakasz", "Add slide|Új dia", "Delete|törlése")
        self.assertFalse([words for words in out["grid"] if re.search("Cut|kivágása|Paste|beillesztése", words)], out["grid"])
        self.ordered(out["view"], "One slide|Egy dia", "Grid|Rács", "thumbnails|bélyegképei", "notes|jegyzetek", "Rulers|Vonalzók", "^\u2212$", r"^\+$", "Fit|illesztése", "100%", "shortcuts|parancsok")
        self.ordered(out["gridView"], "all slides|Összes dia", "selection|kijelöltre", "100%")

    def test_the_grid_selects_on_a_click_opens_on_two_and_edits_the_notes(self):
        aid, out = self.run_deck("""
          await view('/^(Grid|Rács)/'); const grid = i => 'document.querySelectorAll("#sl-grid .sl-thumb")[' + i + ']', open = () => api.frame('!!document.getElementById("sl-grid")')
          await api.clickIn(grid(1)); await api.sleep(200); const clicked = [await open(), await api.frame(grid(1) + '.classList.contains("on")')]
          await view('/Speaker notes|Előadói jegyzetek/'); await api.clickIn('document.querySelectorAll("#sl-grid textarea")[2]'); await api.type("Say this"); await api.sleep(200)
          await api.frame('document.activeElement.blur()'); await api.sleep(2500)
          const b = await api.frame('(b => [b.left + 40, b.top + 40])(' + grid(1) + '.getBoundingClientRect())'); await api.mouse(b[0], b[1], 2); await api.sleep(400)
          return { clicked, open: await open(), current: await api.frame('document.querySelector(".sl-clip section").id'), notes: await api.frame('!!document.querySelector("#sl-notes textarea").offsetWidth') }
        """)
        self.assertEqual(out, {"clicked": [True, True], "open": False, "current": "two", "notes": True})
        self.assertIn("Say this", (store.version_dir(aid) / "slides" / "three.html").read_text(encoding="utf-8"))

    def test_hermes_hears_how_many_edits_there_were(self):
        _, out = self.run_deck("""
          const edits = async () => { await api.sleep(1100); return api.top('(JSON.stringify(window.__ops.filter(o => o.op === "view")).match(/"edits":\\\\d+/g) || []).pop()') }, seen = [await edits()]
          await api.clickIn('document.querySelector(".sl-clip #head")'); await api.key("ArrowRight", "ArrowRight", 39); seen.push(await edits())
          await api.sleep(1500); await keys("d", { ctrlKey: true }); seen.push(await edits()); return seen
        """)
        self.assertEqual(out, ['"edits":0', '"edits":1', '"edits":2'])

    def test_an_edit_after_a_merged_save_does_not_write_over_hermes_slide(self):
        aid, out = self.run_deck("""
          const saves = 'window.__ops.filter(o => o.op === "save").length', heading = 'document.querySelector(".sl-clip h1, .sl-clip h2")'
          const edit = async i => { const n = await api.top(saves); await api.clickIn(thumb(i)); await api.clickIn(heading); await api.sleep(200); await api.key("ArrowRight", "ArrowRight", 39); for (let k = 0; k < 40 && (await api.top(saves)) === n; k++) await api.sleep(100); await api.sleep(800) }
          // Hermes changes the second slide; this page has not loaded it
          await api.top(`fetch(document.getElementById("f").src.replace("/frame/", "/op/").split("?")[0], { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "save", args: { files: { "slides/two.html": '<section id="two"><h2>By Hermes</h2></section>' } } }) }).then(r => r.json())`)
          await edit(0); await edit(1); await edit(0)
          return await api.top('window.__ops.filter(o => o.op === "save").map(o => [Object.keys(o.args.files).join(), o.args.base_version])')
        """)
        versions = store.get_meta(aid)["versions"]
        slide = lambda name, n=None: store.read_file(aid, f"slides/{name}.html", n).decode("utf-8")
        self.assertIn("By Hermes", slide("two"), out)
        self.assertIn("201px", slide("one"), out)  # the edit before it is in the newest version
        kept = [v["n"] for v in versions if v.get("kept")]
        self.assertEqual(len(kept), 1, versions)  # the later ones are kept beside it, together
        self.assertIn("202px", slide("one", kept[0]))
        self.assertRegex(slide("two", kept[0]), "1px.*Second")

    def test_undo_leaves_the_other_slides_as_they_are(self):
        _, out = self.run_deck("""
          await api.clickIn(thumb(0)); await api.frame('document.querySelectorAll("#sl-rail .sl-thumb")[2].scrollIntoView()'); await api.clickIn('document.querySelector(".sl-clip #head")')
          const left = () => api.frame('document.querySelector(".sl-clip #head").style.left'), was = await left(); await api.key("ArrowRight", "ArrowRight", 39); await api.sleep(300); const moved = await left()
          await keys("z", { ctrlKey: true }); const back = await left(); await keys("y", { ctrlKey: true }); const again = await left()
          await api.clickIn(thumb(2)); return { was, moved, back, again, third: await api.frame('document.querySelector(".sl-clip section").textContent'), count: await count() }
        """)
        self.assertEqual(out, {"was": "200px", "moved": "201px", "back": "200px", "again": "201px", "third": "Third", "count": 3})

    def test_a_nudged_flow_text_keeps_its_place_in_the_flow(self):
        flow = ('<div style="display:flex;flex-direction:column;gap:20px;width:900px;margin:100px"><h1 style="margin:0;font-size:80px">Head</h1>'
                '<p id="under" style="margin:0;font-size:40px">Under</p></div><p id="old" style="position:absolute;left:300px;top:800px;width:500px;margin:0;font-size:40px">Pinned</p>')
        aid, out = self.run_deck("""
          const s = await rect("#sl-stage"), k = s[2] / 1920, head = 'document.querySelector(".sl-clip h1")'
          const at = async sel => { const b = await rect(".sl-clip " + sel); return [Math.round((b[0] - s[0]) / k), Math.round((b[1] - s[1]) / k)] }
          const both = async () => [await at("h1"), await at("#under"), await at("#old")], was = await both()
          await api.clickIn(head); await api.key("ArrowRight", "ArrowRight", 39, 8); await api.key("ArrowDown", "ArrowDown", 40, 8); await api.key("ArrowDown", "ArrowDown", 40); const moved = await both()
          await keys("z", { ctrlKey: true }); const undone = await both(); await keys("y", { ctrlKey: true }); const again = await both()
          await api.sleep(2500); const faults = await api.top('window.__ops.filter(o => /diag|layout/.test(o.op)).map(o => JSON.stringify(o.args))')
          return { was, moved, undone, again, faults, parent: await api.frame(head + '.parentElement.tagName') }
        """, slides={"one": flow})
        (head, under, old), moved = out["was"], out["moved"]
        self.assertEqual(moved, [[head[0] + 10, head[1] + 11], under, old], out)
        self.assertEqual((out["undone"], out["again"], out["parent"]), (out["was"], moved, "DIV"), out)
        saved = (store.version_dir(aid) / "slides" / "one.html").read_text(encoding="utf-8")
        self.assertRegex(saved, "<h1[^>]*position: ?relative")
        self.assertIn("left:300px;top:800px", saved.replace(": ", ":").replace("; ", ";"))

    def test_a_new_slide_takes_the_look_of_the_deck(self):
        look = lambda bg, fg: f'style="background:{bg};color:{fg};font-family:Georgia"'
        light, dark = look("#fbfcf8", "#1b2a4a"), look("#12203f", "#ffffff")
        files = {f"slides/{name}.html": f'<section id="{name}" {style}><h1 style="font-family:Verdana">{name}</h1><p style="color:#c2410c">x</p></section>'
                 for name, style in (("one", dark), ("two", light), ("three", light))}
        script = f"{shared.READY}\n await api.sleep(800); {shared.DO}" + """
          await click(ADD); await api.sleep(900)
          const look = s => api.frame('(s => { const c = getComputedStyle(s); return [c.backgroundColor, c.color, c.fontFamily, getComputedStyle(s.querySelector("h1")).fontFamily, !!s.querySelector("[data-deco]")] })(' + s + ')')
          const shown = await look('document.querySelectorAll(".sl-newitem")[1].querySelector("section")')
          await api.frame('document.querySelectorAll(".sl-newitem")[1].click()'); await api.sleep(500)
          return [shown, await look('document.querySelector(".sl-clip section")')]
        """
        for extra, want in ({}, ["rgb(251, 252, 248)", "rgb(27, 42, 74)", "Georgia", "Verdana", False]), ({"theme": {"bg": "#000000", "fg": "#ffffff"}}, ["rgb(0, 0, 0)", "rgb(255, 255, 255)", None, None, True]):
            aid = store.publish(title="Look", type="slides", files={"deck.json": {"title": "Look", "order": ["one", "two", "three"], **extra}, **files})["id"]
            r = B.drive(f"await api.size(1300, 800); await api.go({json.dumps(self.host.url(aid))}, 800); " + script)
            self.assertIsNone(r.get("err"), r)
            for got in r["out"]:
                self.assertEqual([g if w is not None else None for g, w in zip(got, want)], want, r["out"])

    def test_layout_faults_are_told_once_and_intended_overlaps_are_not(self):
        at = "position:absolute;margin:0;font-size:60px;"
        slides = {
            "good": f'<img alt="" src="data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22900%22 height=%22600%22/%3E" style="position:absolute;left:0;top:0;width:900px;height:600px">'
                    f'<p style="{at}left:100px;top:100px;width:600px">On the picture</p>'
                    f'<div style="position:absolute;left:1000px;top:500px;width:500px;height:300px;background:#dddddd"><p style="{at}left:20px;top:20px">On a card</p></div>',
            "over": f'<p style="{at}left:100px;top:100px;width:900px">First words here</p><p style="{at}left:120px;top:110px;width:900px">Second words here</p>',
            "cut": f'<div style="position:absolute;left:100px;top:100px;width:400px;height:50px;overflow:hidden"><p style="{at}position:static">One line and then many more words of it</p></div>',
            "off": f'<p style="{at}left:1700px;top:900px;width:900px">Words that leave the slide at its right</p>'}
        _, out = self.run_deck("""return await api.top('JSON.stringify(window.__events.filter(e => e.event === "diag"))')""", slides=slides)
        lines = re.findall(r"Layout: (\w+): ", out)
        self.assertEqual(set(lines), {"over", "cut", "off"}, out)
        self.assertLessEqual(len(lines), 10)

    def test_the_files_have_the_slides_own_colours_with_a_design_system(self):
        system = store.publish(path=str(shared.ROOT / "examples" / "design-system"), title="Kiln", type="design-system")["id"]
        slides = {"own": '<p id="said" style="position:absolute;left:200px;top:100px;margin:0;font-size:60px;color:var(--clay)">Said</p>'
                         '<div id="box" style="position:absolute;left:400px;top:400px;width:600px;height:400px;background:var(--glaze)"></div>'}
        for theme, app in (("dark", "light"), ("light", "dark")):
            with self.subTest(theme=theme):
                _, out = self.run_deck("""
                  const look = '(q => { const s = q("section").ownerDocument.defaultView.getComputedStyle.bind(q("section").ownerDocument.defaultView); return [s(q("section")).backgroundColor, s(q("#said")).color, s(q("#box")).backgroundColor] })'
                  const own = await api.frame(look + '(x => document.querySelector(".sl-clip " + x))'), files = {}
                  for (const id of ["pptx", "pdf", "html"]) {
                    const n = await api.top('window.__ops.filter(o => o.op === "download").length'); await api.top('window.__post("export", {id: "' + id + '"})')
                    for (let i = 0; i < 160 && (await api.top('window.__ops.filter(o => o.op === "download").length')) === n; i++) await api.sleep(250)
                  }
                  await api.top('window.sent = window.__ops.filter(o => o.op === "download").map(o => new Blob([o.args.content]))')
                  files.pptx = await api.top('sent[0].arrayBuffer().then(b => { let s = ""; new Uint8Array(b).forEach(c => { s += String.fromCharCode(c) }); return btoa(s) })')
                  files.pdf = await api.top(`sent[1].arrayBuffer().then(async b => {
                    const bytes = new Uint8Array(b); let from = 0; while (!(bytes[from] === 255 && bytes[from + 1] === 216 && bytes[from + 2] === 255)) from++
                    const picture = await createImageBitmap(new Blob([bytes.slice(from)], { type: "image/jpeg" })), c = document.createElement("canvas"); c.width = picture.width; c.height = picture.height
                    const g = c.getContext("2d"), k = picture.width / 1920; g.drawImage(picture, 0, 0); return [[40, 40], [700, 600]].map(p => [...g.getImageData(p[0] * k, p[1] * k, 1, 1).data].slice(0, 3)) })`)
                  files.html = await api.top('sent[2].text().then(t => { const f = document.createElement("iframe"); document.body.appendChild(f); const d = f.contentDocument; d.open(); d.write(t); d.close(); return ' + look + '(x => d.querySelector(x)) })')
                  return { own, files }
                """, slides=slides, theme={"mode": app, "vars": {}}, designSystem={"id": system, "theme": theme})
                own = [[int(n) for n in re.findall(r"\d+", colour)[:3]] for colour in out["own"]]
                self.assertEqual(own[1:], [[224, 128, 92], [127, 186, 179]] if theme == "dark" else [[168, 74, 40], [47, 107, 102]])
                self.assertEqual(out["files"]["html"], out["own"])
                for seen, wanted in zip(out["files"]["pdf"], (own[0], own[2])):
                    for a, b in zip(seen, wanted):
                        self.assertAlmostEqual(a, b, delta=4, msg=out["files"]["pdf"])  # a JPEG
                with zipfile.ZipFile(io.BytesIO(base64.b64decode(out["files"]["pptx"]))) as pptx:
                    xml = pptx.read("ppt/slides/slide1.xml").decode("utf-8")
                ground, words, box = ("%02X%02X%02X" % tuple(colour) for colour in own)
                self.assertRegex(xml, rf'(?s)<p:bg>.*?srgbClr val="{ground}".*?</p:bg>')
                self.assertRegex(xml, rf'(?s)prst="rect".*?srgbClr val="{box}"')
                self.assertRegex(xml, rf'(?s)<a:rPr[^>]*>.{{0,80}}srgbClr val="{words}"')


if __name__ == "__main__":
    unittest.main()
