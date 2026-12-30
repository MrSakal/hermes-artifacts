"""The Motion page in use: the movement sliders, the storyboard, find and replace, the timeline up close, the keyboard, exports."""

import json
import os
import sys
import tempfile
import _tmp  # noqa: F401  (this run's temporary files go in one folder, removed at exit)
import shutil
import subprocess
import time
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "plugin"))
sys.path.insert(0, str(ROOT / "tests"))
os.environ.setdefault("HERMES_ARTIFACTS_DIR", tempfile.mkdtemp(prefix="hermes-artifacts-test-"))

from hermes_artifacts import store  # noqa: E402
import test_motion_cut as cut  # noqa: E402
import test_motion_edit as edit  # noqa: E402

record = edit.record
TITLE = {**cut.TITLE, "text": "Lights over water"}
# What a system's own CSS may say of the whole page, and of a mode by the root's data-theme or the system's.
SYSTEM_CSS = """body { margin: 0; background: var(--bone); font-size: 16px } .kl-word { color: rgb(1, 2, 3) } [data-theme="dark"] .kl-word { color: rgb(4, 5, 6) }
@media (prefers-color-scheme: dark) { .kl-word { letter-spacing: 9px } }"""
KEYS = r"""
const press = async (key, code, vk, held) => { await api.key(key, code || key, vk || 0, held || 0); await api.sleep(150) };
const now = expr => api.frame(expr), holder = n => now('__motion.timeline[' + n + '].holder.getAttribute("style") || ""'), shown = s => now('!!(' + q(s) + ' && ' + q(s) + '.offsetParent)');
const focus = s => now(q(s) + '.focus()'), slider = name => q('#mo-props input[type=range][aria-label="' + name + '"]');
"""


class MovementTests(unittest.TestCase):
    """cut.js on its own."""

    run_cut = cut.CutTests.run_cut

    def test_only_what_makes_sense_is_read(self):
        out = self.run_cut("""
          return ["x", { ease: 50 }, { ease: "50", push: -3, shake: 500, other: 9 }, { ease: 0 }, null].map(motion => read({ id: "a", motion })[0].motion);
        """)
        self.assertEqual(out, [None, {"ease": 50}, {"shake": 100}, None, None])

    def test_the_eased_clock_goes_both_ways(self):
        out = self.run_cut("""
          const clip = { from: 1, to: 3, pstart: 10, pdur: 4, motion: { ease: 100 } }, plain = Object.assign({}, clip, { motion: null });
          return [[10, 11, 12, 13, 14].map(t => CUT.localAt(clip, t)), [10.3, 11, 12.9].map(t => +CUT.playedAt(clip, CUT.localAt(clip, t)).toFixed(4)), CUT.localAt(plain, 11), CUT.playedAt(plain, 1.5)];
        """)
        self.assertEqual(out, [[1, 1.125, 2, 2.875, 3], [10.3, 11, 12.9], 1.5, 11])

    def test_push_and_shake(self):
        out = self.run_cut("return [null, { ease: 40 }, { push: 100 }, { shake: 100 }].map(motion => [CUT.movedAt(motion, 0, 0.4), CUT.movedAt(motion, 1, 0.4)]);")
        self.assertEqual(out[:2], [[None, None]] * 2)
        self.assertEqual([side["scale"] for side in out[2]], [1, 1.14])
        still, shaken = out[2][0], out[3][0]
        self.assertEqual((still["x"], still["y"], still["turn"]), (0, 0, 0))
        self.assertNotEqual(shaken["x"], 0)
        # a corner turned and shifted stays covered by the larger scale
        self.assertGreater((shaken["scale"] - 1) / 2, 1.2 / 100)


class GifPaletteTests(unittest.TestCase):
    @unittest.skipUnless(shutil.which("node"), "node is not installed")
    def test_flat_colours_stay_what_they_are(self):
        """Live round 3: every colour of a GIF was the middle of its 5 bits, up to 4 off."""
        script = """global.window = {}; require(process.argv[1]); const gif = new window.MotionEncode.Gif(8, 3), flat = [[15, 34, 51], [244, 233, 216], [242, 181, 68], [255, 255, 255], [0, 0, 0], [192, 38, 211]];
          const frame = new Uint8ClampedArray(flat.concat(flat).slice(0, 12).flatMap(c => [...c, 255, ...c, 255])); gif.setPalette([frame]);
          const file = (gif.addFrame(frame, 10), gif.finish()); const table = []; for (let i = 13; i < 13 + 768; i += 3) table.push([...file.slice(i, i + 3)].join()); process.stdout.write(JSON.stringify(flat.map(c => table.includes(c.join()))));"""
        run = subprocess.run(["node", "-e", script, str(ROOT / "plugin/hermes_artifacts/types/motion/encode.js")], capture_output=True, text=True, encoding="utf-8", timeout=60)
        self.assertEqual((run.returncode, run.stdout), (0, json.dumps([True] * 6).replace(", ", ",").replace("True", "true")), run.stderr)


class LateFonts(unittest.TestCase):
    """A web font slower than the opening: the film is on show without it, and is measured again once it is in."""

    def open(self, delay, script, silent=False, refuse=False):
        import _browser as B
        if not B.AVAILABLE:
            self.skipTest("Chrome or node is not installed")
        host, refusing = B.Host(), [True] if refuse else []
        host.hooks["fonts-back"] = lambda: refusing.clear() or {}
        handler = host.httpd.RequestHandlerClass
        plain_get, fonts, delays = handler.do_GET, "https://fonts.googleapis.com/css2?", [delay]
        face = b'@font-face { font-family: "Inter"; src: local("Courier New"); font-weight: 100 900; }'

        def do_get(request):
            if request.path.startswith("/fonts?") and refusing:
                return request._send(500, b"", "text/css")
            if request.path.startswith("/fonts?"):
                time.sleep(delays.pop() if delays else delay if silent else 0)  # the first request only: an export asks once more
                return request._send(200, face, "text/css")
            if request.path.startswith("/frame/"):
                send = request._send
                request._send = lambda code, body, ctype: send(code, body.replace(fonts.encode(), f"http://127.0.0.1:{host.port}/fonts?".encode()), ctype)
            return plain_get(request)
        handler.do_GET = do_get
        scene = """kit.scene("one", { init() { kit.stage.innerHTML = '<p style="position:absolute;font:80px var(--sans)">Will it fit in</p>'; const text = kit.stage.firstChild;
          (window.widths = window.widths || []).push(Math.round(kit.srect(text).w)); }, render() {} });"""
        cut_list = {"v": 1, "stage": "final", "width": 1280, "height": 720, "fps": 30, "fonts": {"sans": {"family": "Inter"}}, "scenes": [{"id": "one", "name": "One", "dur": 9}]}
        try:
            aid = store.publish(title="Film", type="motion", files={"modules/scenes.json": cut_list, "modules/scene-one.js": scene})["id"]
            out = B.drive(f"await api.go({json.dumps(host.url(aid, lang='en'))}, 500);\n" + script)
        finally:
            host.close()
        self.assertIsNone(out.get("err"), out)
        self.assertEqual(out["logs"], [])
        return out["out"]

    WIDTHS = "await api.frame('[...widths, Math.round(document.querySelector(\".mo-scene p\").getBoundingClientRect().width / document.querySelector(\"#stage\").getBoundingClientRect().width * 1280)]')"

    def test_the_text_is_measured_again_with_the_font(self):
        out = self.open(3, "await api.sleep(1500); const ready = await api.top('window.__events.some(e => e.event === \"ready\")'), before = " + self.WIDTHS + "; await api.sleep(3500); return { ready, before, after: " + self.WIDTHS + " };")
        self.assertTrue(out["ready"])  # shown before the font is in
        self.assertEqual(len(out["before"]), 2, out)
        self.assertEqual(len(out["after"]), 3, out)  # built once more, and only once
        self.assertNotEqual(out["after"][0], out["after"][1])
        self.assertAlmostEqual(out["after"][1], out["after"][2], delta=2)

    def test_an_export_waits_for_the_font(self):
        out = self.open(3, "await api.sleep(1000); await api.frame('__motion.exportPng()'); return " + self.WIDTHS + ";")
        self.assertEqual(len(out), 3, out)

    def test_an_export_goes_on_without_a_font_that_never_comes(self):
        out = self.open(60, """await api.sleep(500); const from = Date.now(); await api.frame('__motion.exportPng()');
          return { seconds: (Date.now() - from) / 1000, said: await api.top('JSON.stringify(window.__ops.filter(o => o.op === "notify")).includes("fallback fonts")'), files: await api.top('window.__ops.filter(o => o.op === "download").length') };""", silent=True)
        self.assertTrue(14 <= out["seconds"] < 30, out)
        self.assertEqual((out["said"], out["files"]), (True, 1))

    def test_after_a_silence_the_next_export_waits_only_a_moment(self):
        out = self.open(90, """await api.sleep(500); const out = []; for (let i = 0; i < 3; i++) { const from = Date.now(); await api.frame('__motion.exportPng()'); out.push((Date.now() - from) / 1000) }
          return { out, files: await api.top('window.__ops.filter(o => o.op === "download").length') };""", silent=True)
        self.assertGreaterEqual(out["out"][0], 14, out)
        self.assertTrue(all(2 <= seconds < 9 for seconds in out["out"][1:]), out)
        self.assertEqual(out["files"], 3)

    def test_fonts_refused_once_are_asked_for_again(self):
        out = self.open(0, """await api.sleep(1500); const said = () => api.top('window.__ops.filter(o => o.op === "notify" && /fallback fonts/.test(JSON.stringify(o.args))).length'), out = {};
          await api.frame('__motion.exportPng()'); out.first = await said(); await api.top('fetch("/hook/fonts-back").then(r => r.json())');
          await api.frame('__motion.exportPng()'); out.second = await said(); out.widths = """ + self.WIDTHS + "; return out;", refuse=True)
        self.assertEqual((out["first"], out["second"]), (1, 1), out)
        self.assertNotEqual(out["widths"][0], out["widths"][-1])  # the page wears them too, and is measured with them
        self.assertAlmostEqual(out["widths"][-2], out["widths"][-1], delta=2)

    def test_the_page_stays_in_use_while_a_picture_waits(self):
        out = self.open(60, """await api.sleep(700); const out = {}, files = () => api.top('window.__ops.filter(o => o.op === "download").length');
          const at = await api.frame('(b => [b.left + b.width / 2, b.top + b.height / 2])(document.querySelector(".mo-scene p").getBoundingClientRect())');
          await api.frame('void __motion.exportPng()'); await api.sleep(800); out.note = await api.frame('document.querySelector(".mo-aside").innerText.includes("Waiting for the web fonts")');
          await api.mouse(at[0], at[1]); await api.sleep(200); await api.mouse(at[0], at[1], 2); await api.sleep(300);
          await api.frame('getSelection().selectAllChildren(document.activeElement)'); await api.type('Typed'); await api.sleep(16000); await api.type(' on');
          out.typed = await api.frame('[document.activeElement.isContentEditable, document.activeElement.textContent]'); out.before = await files();
          await api.key('Escape', 'Escape', 27); await api.sleep(3000); out.after = await files(); out.gone = await api.frame('!document.querySelector(".mo-busy")');
          await api.frame('void __motion.exportPng()'); await api.sleep(800); await api.frame('document.querySelector(".mo-aside button").click()'); await api.sleep(3000); out.cancelled = await files(); return out;""", silent=True)
        self.assertEqual(out, {"note": True, "typed": [True, "Typed on"], "before": 0, "after": 1, "gone": True, "cancelled": 1})

    def test_a_font_that_comes_while_someone_types_waits_for_them(self):
        out = self.open(5, """
          const typed = () => api.frame('(e => [e.isContentEditable, e.textContent, getSelection().anchorOffset, widths.length])(document.activeElement)'), out = {};
          await api.sleep(700);
          const at = await api.frame('(b => [b.left + b.width / 2, b.top + b.height / 2])(document.querySelector(".mo-scene p").getBoundingClientRect())');
          await api.mouse(at[0], at[1]); await api.sleep(200); await api.mouse(at[0], at[1], 2); await api.sleep(300);
          await api.frame('getSelection().selectAllChildren(document.activeElement)'); await api.type('Typed'); out.before = await typed();
          for (let i = 0; i < 100 && !(await api.frame('[...document.fonts].some(f => f.family.includes("Inter") && f.status === "loaded")')); i++) await api.sleep(100);
          await api.sleep(1000); out.during = await typed(); await api.type(' on'); out.after = await typed();
          await api.key('Escape', 'Escape', 27); await api.sleep(2000);
          out.done = await api.frame('[document.querySelector(".mo-scene p").textContent, widths.length > 1, widths[0] !== widths[widths.length - 1]]'); return out;
        """)
        self.assertEqual(out["before"], [True, "Typed", 5, 1])
        self.assertEqual(out["during"], out["before"])
        self.assertEqual(out["after"], [True, "Typed on", 8, 1])
        self.assertEqual(out["done"], ["Typed on", True, True])

    def test_a_font_that_comes_while_the_film_plays_waits_for_its_pause(self):
        out = self.open(3, """
          const now = () => api.frame('[__motion.playing, __motion.t, widths.length]'), out = {}; await api.sleep(700); await api.frame('__motion.play()');
          await api.sleep(4500); out.playing = await now(); await api.frame('__motion.pause()'); const stopped = await now(); await api.sleep(1500); out.paused = await now(); out.kept = stopped[1] === out.paused[1]; return out;
        """)
        self.assertEqual((out["playing"][0], out["playing"][2]), (True, 1), out)
        self.assertGreater(out["playing"][1], 3)
        self.assertEqual((out["paused"][0], out["paused"][2], out["kept"]), (False, 2, True), out)


class UseInTheBrowser(cut.InTheBrowser):
    def drive(self, script, **options):
        return super().drive(KEYS + script, **options)

    # ---- the sliders

    def test_a_slider_shows_then_plays_the_scene(self):
        out = self.drive("""
          const out = {}; await scene(2); await props('Tweaks'); await seek(6.5); const b = await box(slider('Push in')), y = b[1] + b[3] / 2;
          await api.pointer('mousePressed', b[0] + 8, y); await api.pointer('mouseMoved', b[0] + b[2] / 2, y, true); await api.pointer('mouseMoved', b[0] + b[2] - 1, y, true); await api.sleep(80);
          out.dragged = [await holder(1), (await records()).recut || null, await now('__motion.playing')];
          await api.pointer('mouseReleased', b[0] + b[2] - 1, y); await api.sleep(300); out.released = await now('[__motion.playing, __motion.t < 6]'); await api.sleep(4600);
          out.ended = await now('[__motion.playing, __motion.t > 8.4, ' + clip + '.id]'); out.word = await now(slider('Push in') + '.getAttribute("aria-valuetext")');
          out.scenes = await cuts(); await act('Use in every scene'); out.every = (await cuts()).map(c => c.motion.push); await seek(2.2); out.first = await holder(0);
          await ctrl('z', 90); await ctrl('z', 90); out.undone = (await records()).recut || null; await ctrl('y', 89); await saved(1); return out;
        """)
        self.assertIn("scale(1.07", out["dragged"][0])
        self.assertEqual((out["dragged"][1:], out["released"], out["ended"]), ([None, False], [True, True], [False, True, "lamp"]))
        self.assertEqual((out["word"], out["scenes"]), ("Strong, 100%", [{"id": "lamp", "motion": {"push": 100}}]))
        self.assertEqual((out["every"], out["undone"]), ([100, 100, 100], None))
        self.assertIn("scale(1.068", out["first"])
        self.assertEqual(self.stored("recut")["scenes"], [{"id": "lamp", "motion": {"push": 100}}])

    def test_pictures_wear_the_movement(self):
        moved = {"modules/recut.json": record("scenes", {"id": "harbor", "motion": {"ease": 100, "push": 100}})}
        out = self.drive("""
          await seek(1); const local = await now('Object.getPrototypeOf(__motion.timeline[0]).local'); await seek(4.4);
          return [local, await now('__motion.snapshot().then(img => decodeURIComponent(img.src))'), await now('getComputedStyle(document.querySelector("#mo-fx")).transform')];
        """, files=moved)
        self.assertLess(out[0], 0.3)  # eased in: the drawing has hardly begun
        self.assertRegex(out[1], r"scale\(1\.13")
        self.assertIn("1.13", out[2])

    # ---- the storyboard

    def test_storyboard(self):
        out = self.drive("""
          const out = {}, view = label => more(label);
          await api.sleep(1500); await view('Storyboard'); await api.sleep(2500); out.cards = await now('[...document.querySelectorAll(".mo-shot")].map(e => [e.getAttribute("aria-label"), e.firstElementChild.style.backgroundImage.slice(0, 15)])');
          await click(q('.mo-shot:nth-child(2)'), 300); out.picked = await now('[__motion.t, document.querySelector(".mo-shot.is-picked b").textContent, document.querySelector(".mo-seg.is-picked b").textContent]');
          await click(q('.mo-shot:nth-child(2)'), 300); out.opened = await shown('.mo-board');
          await view('Storyboard'); await escape(); out.left = await shown('.mo-board'); await view('Storyboard'); await press(' ', 'Space', 32); out.playing = [await shown('.mo-board'), await now('__motion.playing')]; return out;
        """)
        self.assertEqual([card[0] for card in out["cards"]], ["1. The harbor, 4.5 s", "2. The lamp, 4 s", "3. Come along, 5 s"])
        self.assertEqual({card[1] for card in out["cards"]}, {'url("data:image'})
        self.assertEqual((out["picked"], out["opened"], out["left"], out["playing"]), ([4.5, "The lamp", "The lamp"], False, False, [False, True]))

    # ---- find and replace

    def test_find_and_replace(self):
        out = self.drive("""
          const out = {}, count = () => text('.dc-findn'); await focus('.mo-tl'); await ctrl('f', 70); await api.type('lights'); await api.sleep(400);
          out.found = [await count(), await now('!document.querySelector(".mo-sel").hidden')];
          await enter(); out.second = [await count(), await at(), await now(clip + '.id')];
          await ctrl('h', 72); await api.type('Lamps'); await click(named('.dc-find button', 'Replace all'), 900);
          out.replaced = [await count(), await records()]; await escape(); out.closed = [await shown('.dc-find'), await now('document.querySelector(".mo-sel").hidden')];
          await ctrl('z', 90); await api.sleep(600); out.undone = await records(); await ctrl('y', 89); await api.sleep(600); await saved(1); await api.sleep(1200); return out;
        """, files={"modules/added.json": record("items", TITLE), "modules/retyped.json": record("lines", {"scene": "harbor", "was": "A lantern walk at blue hour", "v": "City lights at blue hour"})})
        self.assertEqual(out["found"], ["1/4", True])
        self.assertEqual((out["second"][0], out["second"][2]), ("2/4", "harbor"))
        self.assertGreater(out["second"][1], 0.5)  # the playhead goes to where that line is seen
        self.assertEqual(out["replaced"][0], "0/0")
        lines = {line["was"]: line["v"] for line in out["replaced"][1]["retyped"]["lines"]}
        self.assertEqual(lines, {"A lantern walk at blue hour": "City Lamps at blue hour", "Harbor Lights": "Harbor Lamps"})
        self.assertEqual(out["replaced"][1]["added"]["items"][0]["text"], "Lamps over water")
        self.assertEqual(out["closed"], [False, True])
        self.assertEqual((len(out["undone"]["retyped"]["lines"]), out["undone"]["added"]["items"][0]["text"]), (1, "Lights over water"))
        self.assertEqual(self.stored("added")["items"][0]["text"], "Lamps over water")
        self.assertEqual(self.versions(), self.before + 1)

    def test_words_typed_over_show_whatever_the_markup(self):
        scene = """const { TextFx } = kit; kit.scene('lamp', { init(kit) { this.el = kit.stage;
          kit.stage.append(kit.h('<div>' + ['High water<br>at seven', 'Low water<br>at noon', 'Slack water', 'Spring tide', 'Neap <em>tide</em>', 'Ebb<br>and flow', 'High again'].map((words, i) => '<h2 class="l' + i + '">' + words + '</h2>').join('') + '</div>'));
          TextFx.words(this.el.querySelector('.l5')); },
          render(t) { [0, 2, 4, 5].forEach(i => TextFx.fadeFromRight(this.el.querySelector('.l' + i), t, 0)); } });"""
        out = self.drive("""
          const out = {}, lines = () => now('[0,1,2,3,4,5,6].map(i => document.querySelector(".l" + i).textContent)'); await seek(7.5);
          out.spoken = await now('__motion.text()'); out.broken = await now('[0, 5].map(i => document.querySelectorAll(".l" + i + " br").length)');
          await now(`__motion.saveRecords({ retyped: { v: 1, lines: [["High waterat seven", "Zero"], ["Low water at noon", "One"], ["Slack water", "Two"], ["Spring tide", "Three"], ["Neap tide", "Four"], ["Ebb and flow", "Five"], ["High", "wrong"]].map(([was, v]) => ({ scene: "lamp", was, v })) } })`);
          await api.sleep(1000); out.shown = await lines(); await now('__motion.saveRecords({ retyped: null })'); await api.sleep(1000);
          await on(q('.l0'), 2); await ctrl('a', 65); await api.type('Low tide'); await enter(); await api.sleep(800); out.typed = [(await lines())[0], (await records()).retyped.lines[0].was];
          await escape(); await focus('.mo-tl'); await ctrl('h', 72); await api.type('water at'); await click(q('.dc-find input[aria-label="Replace with"]')); await api.type('tide by'); await click(named('.dc-find button', 'Replace all'), 900);
          out.replaced = (await lines())[1]; return out;
        """, files={"modules/scene-lamp.js": scene})
        for words in ("High water at seven", "Low water at noon", "Ebb and flow"):
            self.assertIn(words, out["spoken"])
        self.assertEqual(out["broken"], [1, 1])  # the picture keeps the line's break
        self.assertEqual(out["shown"], ["Zero", "One", "Two", "Three", "Four", "Five", "High again"])  # the first by a record of before, its words run together
        self.assertEqual((out["typed"], out["replaced"]), (["Low tide", "High water at seven"], "Low tide by noon"))

    def test_a_line_with_tags_in_it_is_one_line(self):
        """Live round 2: Read as text and the card gave the link of a line alone, and a retype lost the words round it."""
        scene = """const { TextFx } = kit; kit.scene('lamp', { init(kit) { this.el = kit.stage;
          kit.stage.append(kit.h('<div><p class="a">Ask at <a href="#">the north kiosk</a> for <b>two</b> maps</p><p class="b">Doors <em>open</em> early</p><p class="c">Read <a href="#">the notice</a> now</p><p class="d">See <span>old words</span> here</p><p class="e"><b>Bold</b> <i>only</i></p><p class="f">Tickets at <a href="#">the north kiosk</a> tonight</p></div>'));
          TextFx.words(this.el.querySelector('.b')); }, render(t) {} });"""
        out = self.drive("""
          const out = {}, html = name => now(`document.querySelector(".${name}").innerHTML`); await seek(7.5);
          out.spoken = await now('__motion.text()'); out.words = await now('[document.querySelectorAll(".b .mo-word").length, document.querySelector(".b em").textContent]');
          await now(`__motion.saveRecords({ retyped: { v: 1, lines: [{ scene: "lamp", was: "old words", v: "new words" }, { scene: "lamp", was: "Doors open early", v: "Doors open late" }] } })`); await api.sleep(1000);
          out.fragment = await html('d'); out.split = await now('[document.querySelector(".b").textContent, document.querySelector(".b em").textContent]');
          const retype = async (name, words) => { await escape(); await escape(); await on(q('.' + name), 2); await ctrl('a', 65); await api.type(words); await enter(); await api.sleep(900); return html(name) };
          out.inside = await retype('a', 'Ask at the south kiosk for two maps'); out.was = (await records()).retyped.lines.map(line => line.was);
          out.outside = await retype('a', 'Ask at the south kiosk for two free maps'); out.over = await retype('a', 'Ask us for two free maps'); out.whole = await retype('c', 'Closed');
          await retype('f', 'Tickets at the south kiosk tonight'); out.again = await retype('f', 'Tickets near my south kiosk tonight');
          await escape(); await focus('.mo-tl'); await ctrl('h', 72); await api.type('us for two'); await click(q('.dc-find input[aria-label="Replace with"]')); await api.type('them for two'); await click(named('.dc-find button', 'Replace all'), 900);
          out.replaced = await html('a'); return out;
        """, files={"modules/scene-lamp.js": scene})
        for line in ("Ask at the north kiosk for two maps", "Doors open early", "Read the notice now"):
            self.assertIn(line, out["spoken"])
        self.assertEqual((out["words"], out["split"]), ([3, "open"], ["Doors open late", "open"]))
        self.assertEqual(out["fragment"], "See <span>new words</span> here")  # a record from when the tag was a line of its own
        self.assertEqual(out["inside"], 'Ask at <a href="#">the south kiosk</a> for <b>two</b> maps')
        self.assertIn("Ask at the north kiosk for two maps", out["was"])
        self.assertEqual(out["outside"], 'Ask at <a href="#">the south kiosk</a> for <b>two</b> free maps')
        self.assertEqual((out["over"], out["whole"]), ("Ask us for <b>two</b> free maps", "Closed"))
        self.assertEqual(out["again"], 'Tickets near my <a href="#">south kiosk</a> tonight')  # the words typed before stay in the link
        self.assertEqual(out["replaced"], "Ask them for <b>two</b> free maps")

    # ---- saving

    def test_a_finished_step_is_stored_at_once_and_typing_after_a_pause(self):
        out = self.drive("""
          const out = [], count = async () => { out.push(await saves()) }, rest = () => api.sleep(700);
          const g = await box(q('.mo-seg:nth-child(2) .grip:not(.at-start)')); await pull([g[0] + 3, g[1] + 10], -40, 0); await api.sleep(150); await count(); await rest();
          await focus('.mo-seg:nth-child(3)'); await enter(); await rest(); await press('Delete', 'Delete', 46); await count(); await rest();
          await seek(2.5); await on(q('h1.line'), 2); await ctrl('a', 65); await api.type('Quay'); await api.sleep(500); await count(); await enter(); await count(); await rest();
          await click(q('.mo-seg')); await props('Tweaks'); const b = await box(slider('Push in')); await api.mouse(b[0] + b[2] / 2, b[1] + b[3] / 2, 1); await api.sleep(250); await count(); await rest();
          await props('Properties'); await field('Length', '6'); await count(); return out;
        """)
        self.assertEqual(out, [1, 2, 2, 3, 4, 5])
        self.assertEqual((self.versions(), self.stored("retyped")["lines"][0]["v"]), (self.before + 1, "Quay"))

    def test_a_step_is_sent_before_the_film_is_drawn_again(self):
        """Live round 2: a slider let go and the window reloaded within a third of a second lost it, the save stood behind the build."""
        out = self.drive("""
          const out = [], said = async () => { out.push(await now('__said')); await api.sleep(1200) };
          await now('window.__look = () => { window.__said = document.querySelector(".mo-status").textContent }, addEventListener("change", __look), addEventListener("keydown", __look), addEventListener("pointerdown", () => addEventListener("pointerup", __look, { once: true })), 1'); // after the page's own
          await click(q('.mo-seg')); await props('Tweaks'); const b = await box(slider('Push in')); await api.mouse(b[0] + b[2] / 2, b[1] + b[3] / 2, 1); await said();
          await escape(); await seek(6); 
          const i = await box(q('.mo-item')); await pull([i[0] + i[2] / 2, i[1] + i[3] / 2], 60, 30); await said(); await ctrl('d', 68); await said(); return out;
        """, files={"modules/added.json": record("items", TITLE)})
        self.assertEqual(out, ["Saving…"] * 3)

    # ---- the timeline

    def test_the_timeline_up_close(self):
        out = self.drive("""
          const out = {}, widths = () => now('[document.querySelector(".mo-tlbox").clientWidth, document.querySelector(".mo-tl").offsetWidth, document.querySelector(".mo-tlbox").scrollLeft]');
          const b = await box(q('.mo-tl')); await api.pointer('mouseMoved', b[0] + b[2] / 2, b[1] + 40); await api.sleep(80); out.hover = await now('[document.querySelector(".mo-hover").hidden, document.querySelector(".mo-hover b").textContent, __motion.t]');
          await seek(6); for (let i = 0; i < 3; i++) await click(named('.mo-trans button', 'Zoom the timeline in')); out.near = await widths(); const head = await box(q('.mo-head:not(.mo-hover)')), t = await box(q('.mo-tlbox')); out.head = head[0] > t[0] && head[0] < t[0] + t[2];
          await seek(13); const far = await box(q('.mo-head:not(.mo-hover)')); out.followed = far[0] < t[0] + t[2]; await press('0', 'Digit0', 48); out.whole = await widths();
          await more('Review tools', 'Timecode'); await seek(6.5); out.time = await text('.mo-time'); out.read = await now('document.querySelector(".mo-head[role=slider]").getAttribute("aria-valuetext")');
          await more('Review tools', 'Safe zones'); out.safe = [await now('!document.querySelector(".mo-safe").hidden'), await now('__motion.snapshot().then(img => decodeURIComponent(img.src).includes("mo-safe"))')]; return out;
        """)
        self.assertEqual((out["hover"][0], out["hover"][2]), (False, 0))
        self.assertAlmostEqual(float(out["hover"][1].split(":")[1]), 6.75, delta=0.1)
        self.assertGreater(out["near"][1], out["near"][0] * 3)
        self.assertTrue(out["head"] and out["followed"], out)
        self.assertEqual(out["whole"][2], 0)
        self.assertEqual((out["time"].split(), out["read"]), (["00:06:15", "/", "00:13:15"], "00:06:15 / 00:13:15, The lamp"))
        self.assertEqual(out["safe"], [True, False])

    def test_the_pictures_are_drawn_once_and_again_only_where_the_film_changed(self):
        out = self.drive("""
          const out = {}, drawn = () => now('__drawn.splice(0)'), missing = () => now('[...document.querySelectorAll(".mo-strip i")].filter(e => !e.style.backgroundImage).length');
          const done = async () => { for (let i = 0; i < 60 && await missing(); i++) await api.sleep(200); await api.sleep(1500) };
          await now(`(() => { window.__drawn = []; const made = HTMLCanvasElement.prototype.toDataURL; HTMLCanvasElement.prototype.toDataURL = function (type) { if (type === "image/webp") __drawn.push(+__motion.t.toFixed(2)); return made.apply(this, arguments) } })()`);
          await done(); await drawn(); out.tiles = await now('[...document.querySelectorAll(".mo-seg")].map(e => e.querySelectorAll(".mo-strip i").length)');
          for (let i = 0; i < 30; i++) await now('__motion.seek(' + i * 0.4 + ')'); await api.sleep(1500); out.scrubbed = (await drawn()).length;
          await seek(3); await now(`__motion.saveRecords({ retyped: { v: 1, lines: [{ scene: "harbor", was: "A lantern walk at blue hour", v: "A walk" }] } })`); await api.sleep(1200); await done(); out.retyped = (await drawn()).length;
          for (let i = 0; i < 3; i++) await click(named('.mo-trans button', 'Zoom the timeline in')); await done(); out.near = await now('[document.querySelectorAll(".mo-strip i").length, !document.querySelector(".mo-window").hidden]'); return out;
        """)
        self.assertTrue(all(n >= 3 for n in out["tiles"]), out)
        self.assertEqual((out["scrubbed"], out["retyped"]), (0, out["tiles"][0]))  # the other scenes keep theirs
        self.assertLess(out["near"][0], 20)  # only those in sight
        self.assertTrue(out["near"][1])

    def test_the_pictures_leave_the_opening_film_alone(self):
        """Speed round 2026-12-27: they were drawn from the moment the film showed, a blocked 50 ms each, one after the other."""
        out = self.drive("""
          for (let i = 0; i < 60 && !await now('window.__pictured'); i++) await api.sleep(200); return now('__pictured - __began');
        """, files={"modules/shared.js": (edit.EXAMPLE / "modules" / "shared.js").read_text("utf-8") + """
          if (!window.__began) { window.__began = performance.now(); const made = HTMLCanvasElement.prototype.toDataURL;
            HTMLCanvasElement.prototype.toDataURL = function (type) { if (type === "image/webp" && !window.__pictured) window.__pictured = performance.now(); return made.apply(this, arguments) } }
        """})
        self.assertGreater(out or 0, 1000)

    # ---- the panel and the menus

    def test_properties_push_the_film_and_come_back_on_their_tab(self):
        out = self.drive("""
          const out = {}, layout = () => now('[document.querySelector("#mo-main").getBoundingClientRect().right, document.querySelector("#mo-props").getBoundingClientRect().left, document.querySelector("#mo-props").offsetWidth]');
          await props('Theme'); out.docked = await layout(); await focus('#mo-props [aria-selected=true]'); await press('ArrowLeft', 'ArrowLeft', 37); out.tab = await text('#mo-props [aria-selected=true]');
          await api.go(await api.top('location.href'), 800); await api.sleep(2500); out.kept = await now('[document.getElementById("mo-props").hidden, (document.querySelector("#mo-props [aria-selected=true]") || {}).textContent]'); return out;
        """)
        self.assertEqual((out["docked"][0], out["docked"][2]), (out["docked"][1], 336))
        self.assertEqual((out["tab"], out["kept"]), ("Tweaks", [False, "Tweaks"]))

    def test_menus_of_a_scene_and_of_an_added_text(self):
        out = self.drive("""
          const out = {}, right = s => now(`(e => { const b = e.getBoundingClientRect(); e.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: b.left + b.width / 2, clientY: b.top + b.height / 2 })) })(document.querySelector(${JSON.stringify(s)}))`).then(() => api.sleep(250));
          const labels = () => now('[...document.querySelectorAll(".kit-menu .kit-ml")].map(e => e.textContent)');
          await right('.mo-seg:nth-child(3)'); out.scene = [await labels(), await now('document.querySelector(".mo-seg.is-picked b").textContent')]; await option('Rename scene'); await ctrl('a', 65); await api.type('Walk'); await enter(); await api.sleep(400); out.renamed = await names();
          await seek(6); await right('.mo-item'); out.item = await labels(); await option('Lock'); out.locked = (await list())[0].locked; await right('.mo-bit'); await option('Unlock'); out.unlocked = (await list())[0].locked || null;
          await now('__motion.host("pins", [{ n: 1, selector: "@t=6.00 @scene=lamp:1.50 @xy=10%,10%" }])'); const pins = () => now('document.querySelectorAll(".mo-pin, .mo-spin").length'); out.pins = [await pins()]; await now('__motion.host("pins-hidden", { on: true })'); out.pins.push(await pins()); return out;
        """, files={"modules/added.json": record("items", TITLE)})
        self.assertEqual(out["scene"], [["Properties", "Rename scene", "Duplicate", "Copy", "Add after", "Hide scene", "Move", "Delete scene"], "Come along"])
        self.assertEqual(out["renamed"][2], "Walk")
        self.assertEqual(out["item"], ["Duplicate", "Copy", "Lock", "Bring to front", "Bring forward", "Send backward", "Send to back", "Properties", "Delete"])
        self.assertEqual((out["locked"], out["unlocked"], out["pins"]), (1, None, [2, 0]))

    # ---- the keyboard

    def test_a_dialog_keeps_the_keys(self):
        out = self.drive("""
          const out = {}, tab = back => press('Tab', 'Tab', 9, back ? 8 : 0), word = () => now('(document.activeElement.getAttribute("aria-label") || document.activeElement.title || document.activeElement.textContent).slice(0, 14)'), inside = () => now('!!document.activeElement.closest(".mo-dialog")');
          await focus('.mo-seg'); await api.top('window.__post("export", { id: "gif" })'); await api.sleep(400); out.at = await word(); await tab(); out.round = await word(); await tab(true); out.back = await word();
          await click(q('.mo-est')); await tab(); out.ground = await inside(); await escape(); out.closed = [await shown('.mo-dialog'), await word()];
          await focus('.mo-trans [aria-haspopup=menu]'); await enter(); await now(named('[role^=menuitem]', 'Read as text') + '.focus()'); await enter(); await tab(true); out.read = [await word(), await inside()]; await tab(); out.top = await word(); await escape(); out.opener = await word();
          return out;
        """)
        self.assertEqual(out, {"at": "Export", "round": "Close", "back": "Export", "ground": True, "closed": [False, "The harbor, 4."], "read": ["Save as .txt", True], "top": "Close", "opener": "Playback optio"})

    def test_the_storyboard_opened_by_the_keys_has_the_focus(self):
        out = self.drive("""
          await seek(5); await focus('.mo-trans [aria-haspopup=menu]'); await enter(); await now(named('[role^=menuitem]', 'Storyboard') + '.focus()'); await enter(); const card = await now('document.activeElement.getAttribute("aria-label")'); await escape(); return [card, await now('document.activeElement.className')];
        """)
        self.assertEqual(out, ["2. The lamp, 4 s", "mo-tl kit-surface has-strips"])

    def test_an_item_picked_on_its_bar_is_nudged(self):
        out = self.drive("""
          await seek(6); await focus('.mo-bit'); await enter(); await press('ArrowRight', 'ArrowRight', 39); await press('ArrowDown', 'ArrowDown', 40, 8); const item = (await list())[0]; return [item.x > 20, item.y > 40, await at()];
        """, files={"modules/added.json": record("items", TITLE)})
        self.assertEqual(out, [True, True, 6])

    def test_scenes_by_the_keys(self):
        out = self.drive("""
          const out = {}; await focus('.mo-seg:nth-child(2)'); await enter(); out.picked = await now('[document.querySelector(".mo-seg.is-picked b").textContent, __motion.t]');
          await focus('.mo-seg:nth-child(2) .grip:not(.at-start)'); for (let i = 0; i < 3; i++) await press('ArrowLeft', 'ArrowLeft', 37); await press('ArrowLeft', 'ArrowLeft', 37, 8);
          out.trimmed = [await total(), await cuts(), await now('[document.activeElement.className, document.activeElement.getAttribute("aria-valuetext")]')];
          await ctrl('z', 90); out.undone = await total(); await focus('.mo-seg:nth-child(2)'); await ctrl('d', 68); out.copy = await names();
          await press('Delete', 'Delete', 46); out.gone = (await names()).length; await seek(6); await focus('.mo-tl'); await press('s', 'KeyS', 83); out.split = (await names()).length;
          await press('PageDown', 'PageDown', 34); out.next = await at(); return out;
        """)
        self.assertEqual(out["picked"], ["The lamp", 4.5])
        self.assertEqual((out["trimmed"][0], out["trimmed"][1]), (12.2, [{"id": "lamp", "trim": {"was": 4, "v": [0, 2.7]}}]))
        self.assertEqual(out["trimmed"][2][0], "grip")
        self.assertIn("2.7 s", out["trimmed"][2][1])
        self.assertEqual((out["undone"], out["copy"], out["gone"], out["split"]), (13.5, ["The harbor", "The lamp", "The lamp", "Come along"], 3, 4))
        self.assertEqual(out["next"], 8.5)

    def test_items_by_the_keys(self):
        out = self.drive("""
          const out = {}, item = async () => (await list())[0]; await seek(6); await on(q('.mo-item'));
          for (let i = 0; i < 4; i++) await press('ArrowRight', 'ArrowRight', 39); await press('ArrowDown', 'ArrowDown', 40, 8); out.moved = await item(); out.time = await at();
          await ctrl('z', 90); await ctrl('z', 90); out.back = (await item()).x; await ctrl('l', 76, true); out.locked = (await item()).locked; await press('ArrowRight', 'ArrowRight', 39); out.held = (await item()).x; await ctrl('l', 76, true);
          await ctrl('d', 68); out.two = (await list()).length; await press('Delete', 'Delete', 46); out.one = (await list()).length;
          await escape(); await focus('.mo-bit'); await enter(); await focus('.mo-bit .grip:not(.at-start)'); await press('ArrowLeft', 'ArrowLeft', 37, 8); out.shorter = (await item()).dur; return out;
        """, files={"modules/added.json": record("items", TITLE)})
        self.assertAlmostEqual(out["moved"]["x"], 20 + 4 / 19.2, places=2)
        self.assertAlmostEqual(out["moved"]["y"], 40 + 10 / 10.8, places=2)
        self.assertEqual((out["time"], out["back"], out["locked"], out["held"]), (6, 20, 1, 20))
        self.assertEqual((out["two"], out["one"], out["shorter"]), (2, 1, 1))

    def test_space_plays_after_a_press_and_presses_a_button_reached_by_tab(self):
        out = self.drive("""
          const out = {}; await click(q('.mo-seg')); await click(named('.mo-trans button', 'Loop')); await press(' ', 'Space', 32); out.after = [await now('__motion.playing'), await now(named('.mo-trans button', 'Loop') + '.classList.contains("is-on")')];
          await seek(1); await now(named('.mo-trans button', 'Loop') + '.focus()'); await api.press(' ', 'Space', 32, ' '); await api.sleep(200); out.held = [await now('__motion.playing'), await now(named('.mo-trans button', 'Loop') + '.classList.contains("is-on")')];
          await ctrl('f', 70); await api.type(' s.'); await press('Delete', 'Delete', 46); out.typed = [await now('__motion.playing'), await now('document.querySelector(".dc-find input").value'), (await names()).length]; return out;
        """)
        self.assertEqual(out["after"], [True, True])
        self.assertEqual(out["held"], [False, False])
        self.assertEqual(out["typed"], [False, " s.", 3])

    def test_a_link_in_the_film_leads_nowhere(self):
        linked = """kit.scene('harbor', { init(kit) { kit.stage.append(kit.h('<a class="link" href="/elsewhere" style="font-size:90px">Tickets</a>')) }, render() {} });"""
        out = self.drive("""await seek(1); await on(q('a.link')); await api.sleep(500); return await now('[location.pathname !== "/elsewhere", __motion.total, __motion.playing]');""", files={"modules/scene-harbor.js": linked})
        self.assertEqual(out, [True, 13.5, False])

    def test_earlier_defects_stay_away(self):
        out = self.drive("""
          const out = {}; await seek(2.5); await now('document.querySelector(".harbor-sub").style.fontWeight = 100'); await on(q('.harbor-sub')); await bar('Properties');
          out.weight = await now('[...document.querySelectorAll("#mo-props button")].some(b => b.textContent.trim() === "Thin")');
          await click(q('#mo-props input[aria-label="Size"]')); await ctrl('a', 65); await api.key('Backspace', 'Backspace', 8); await enter(); out.size = [await size('.harbor-sub'), (await records()).retouched || null]; await escape(); await escape();
          await now(`__motion.saveRecords({ retyped: { v: 1, lines: [{ scene: "harbor", was: "Harbor Lights", v: "Both" }] } })`); await api.sleep(1000); await scene(3); out.reset = await now('!!document.querySelector("#mo-props .mo-wordrow button")');
          const grip = await box(q('.mo-seg:nth-child(3) .grip:not(.at-start)')); await api.pointer('mousePressed', grip[0] + 3, grip[1] + 10); await api.pointer('mouseMoved', grip[0] - 60, grip[1] + 10, true); await api.sleep(80);
          await now('document.querySelector(".mo-seg:nth-child(3) .grip:not(.at-start)").dispatchEvent(new PointerEvent("pointercancel", { bubbles: true, pointerId: 1 }))'); await api.sleep(400); const cancelled = await total();
          await api.pointer('mouseMoved', grip[0] - 160, grip[1] + 10, true); await api.pointer('mouseReleased', grip[0] - 160, grip[1] + 10); await api.sleep(300); out.cancelled = [await total() === cancelled, await now('document.querySelectorAll(".grip.on").length')]; return out;
        """)
        self.assertEqual(out, {"weight": True, "size": ["40px", None], "reset": True, "cancelled": [True, 0]})

    # ---- a design system

    def test_a_film_wears_its_design_system_alone_and_in_one_mode(self):
        """Live round 2: Hermes' dark mode turned the film dark on the page and not in its pictures, and the system restyled the page."""
        system = edit.store.publish(path=str(ROOT / "examples" / "design-system"), title="Kiln", type="design-system")["id"]
        edit.store.publish(aid=system, base=True, files={"components/bundle.css": SYSTEM_CSS})
        scene = """kit.scene('harbor', { init(kit) { kit.stage.append(kit.h('<div class="kl-card" style="position:absolute;inset:0;background:var(--bone)"><p class="title kl-word">Kiln</p></div>')) }, render() {} });"""
        for worn, ground, word, spaced in (({}, [246, 241, 233], "rgb(1, 2, 3)", "normal"), ({"theme": "dark"}, [27, 25, 22], "rgb(4, 5, 6)", "9px")):
            for mode in ("light", "dark"):
                with self.subTest(worn=worn, mode=mode):
                    scenes = {**cut.SCENES, "designSystems": [{"artifact": system, **worn}]}
                    out = self.drive("""
                      await api.scheme(MODE); await seek(1); const root = await now('(s => [s.getPropertyValue("--bone"), s.getPropertyValue("--space-1"), s.getPropertyValue("--font-sans").includes("Avenir")])(getComputedStyle(document.documentElement))');
                      const page = await now('(s => [s.backgroundColor === getComputedStyle(document.querySelector("#mo-bar")).backgroundColor, s.fontSize])(getComputedStyle(document.body))');
                      const pixel = image => now(`(async () => { const img = await ${image}, c = document.createElement('canvas'); c.width = 1920; c.height = 1080; const g = c.getContext('2d'); g.drawImage(img, 0, 0); return [...g.getImageData(1500, 900, 1, 1).data].slice(0, 3) })()`);
                      return { root, page, film: await now('(e => [getComputedStyle(e).backgroundColor, getComputedStyle(e.firstChild).fontSize, getComputedStyle(e.firstChild).color, getComputedStyle(e.firstChild).letterSpacing])(document.querySelector(".kl-card"))'), picture: await pixel('__motion.snapshot()') };
                    """.replace("MODE", json.dumps(mode)), files={"modules/scenes.json": scenes, "modules/scene-harbor.js": scene}, theme={"mode": mode})
                    self.assertEqual((out["root"], out["page"]), (["", "", False], [True, "14px"]))
                    self.assertEqual(out["film"], [f"rgb({ground[0]}, {ground[1]}, {ground[2]})", "28px", word, spaced])
                    self.assertEqual(out["picture"], ground)

    # ---- exports

    def test_a_link_looks_the_same_on_the_page_and_in_a_picture(self):
        scene = """kit.scene('harbor', { init(kit) { kit.stage.append(kit.h('<div style="position:absolute;left:100px;top:100px;color:#d01020;font-size:300px"><a href="#">&nbsp;&nbsp;&nbsp;&nbsp;</a></div>')) }, render() {} });"""
        out = self.drive("""
          await seek(1); const picture = await now(`(async () => { const img = await __motion.snapshot(), c = document.createElement('canvas'); c.width = 1920; c.height = 1080; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
            const d = g.getImageData(200, 100, 1, 500).data; let red = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 190 && d[i + 1] < 40) red++; return red > 5 })()`);
          return [picture, await now('(s => [s.color, s.textDecorationLine])(getComputedStyle(document.querySelector("#stage a")))')];
        """, files={"modules/scene-harbor.js": scene})
        self.assertEqual(out, [True, ["rgb(208, 16, 32)", "underline"]])

    def test_the_marked_stretch_is_exported_alone(self):
        out = self.drive("""
          const out = {}; await now(`(() => { window.made = []; kit.download = (name, blob) => made.push([name, blob.size]); __motion.range = [5, 5.35] })()`); await seek(2);
          await now(`(() => { window.moments = []; const drawn = CanvasRenderingContext2D.prototype.drawImage; CanvasRenderingContext2D.prototype.drawImage = function () { if (this.canvas.width === 640) moments.push(+__motion.t.toFixed(2)); return drawn.apply(this, arguments); } })()`);
          await api.top('window.__post("export", { id: "gif" })'); await api.sleep(400); out.whole = await text('.mo-est'); await click('[...document.querySelectorAll(".mo-dialog button")].find(b => /^Marked stretch/.test(b.textContent))'); out.part = await text('.mo-est');
          await click(q('.mo-primary'), 60); out.held = await now('[document.querySelector("#mo-app").inert, document.activeElement.textContent]'); await press('Delete', 'Delete', 46);
          for (let i = 0; i < 80 && !(await now('made.length')); i++) await api.sleep(100); await api.sleep(200);
          out.made = await now('[made[0][0], Math.min(...moments), Math.max(...moments), __motion.t, document.querySelector("#mo-app").inert]'); out.scenes = (await names()).length; return out;
        """)
        self.assertIn("193 frames", out["whole"])
        self.assertIn(" 5 frames", out["part"])
        self.assertEqual((out["held"], out["scenes"]), ([True, "Cancel"], 3))
        self.assertTrue(out["made"][0].endswith(".gif"))
        self.assertEqual(out["made"][1:], [5, 5.35, 2, False])

    def test_escape_cancels_an_export(self):
        out = self.drive("""
          await now('(() => { window.made = 0; kit.download = () => made++; __motion.exportGif() })()'); await api.sleep(700); await escape(); await api.sleep(1200); return await now('[made, !document.querySelector(".mo-busy"), document.querySelector("#mo-app").inert]');
        """)
        self.assertEqual(out, [0, True, False])

    def test_the_hosts_list_opens_the_settings(self):
        out = self.drive("""
          await api.top('window.__post("export", { id: "gif" })'); await api.sleep(400); return await now('[...document.querySelectorAll(".mo-dialog [aria-checked=true]")].map(b => b.textContent)');
        """)
        self.assertEqual(out[0], "GIF")

    def test_a_format_that_is_missing_says_why(self):
        out = self.drive("""
          const out = {}, seen = () => now('[document.querySelector(".mo-dialog [aria-checked=true]").textContent, document.querySelector(".mo-est").textContent, document.querySelector(".mo-primary").disabled]');
          await now('delete window.VideoEncoder'); await api.top('window.__post("export", { id: "mp4" })'); await api.sleep(400); out.asked = await seen(); out.focus = await now('document.activeElement.textContent');
          await press('Tab', 'Tab', 9); await enter(); out.gif = await seen(); return out;
        """)
        self.assertEqual((out["asked"][0], out["asked"][2], out["focus"]), ("MP4 video", True, "MP4 video"))
        self.assertIn("no H.264 video encoder", out["asked"][1])
        self.assertEqual((out["gif"][0], out["gif"][2]), ("GIF", False))

    def test_a_window_with_encoders_makes_its_own_mp4(self):
        out = self.drive("""
          return await now(`(async () => {
            let made = null; kit.download = (name, blob) => { made = blob }; await __motion.exportMp4({ res: 360, fps: 10, q: 'low' });
            const video = document.createElement('video'); video.src = URL.createObjectURL(made); await new Promise((done, fail) => { video.onloadeddata = done; video.onerror = fail });
            return [typeof VideoEncoder, video.videoWidth, video.videoHeight, Math.round(video.duration * 10) / 10] })()`).then(async seen => [seen, await api.top('window.__ops.some(o => o.op.startsWith("mp4."))')]);
        """, only=edit.SCRIPT_FILM)
        self.assertEqual(out, [["function", 640, 360, 4], False])

    def test_presenting_ends_the_undo_note(self):
        out = self.drive("""
          await scene(3); await press('Escape', 'Escape', 27); await focus('.mo-seg:nth-child(3)'); await enter(); await press('Delete', 'Delete', 46); const note = await now('!!document.querySelector(".kit-toast-undo")');
          await click(named('#mo-bar button', 'Present'), 300); return [note, await now('!!document.querySelector(".kit-toast")')];
        """)
        self.assertEqual(out, [True, False])

    def test_a_clear_film_stays_clear_in_a_png(self):
        clear = {"film.json": {"title": "Clear"}, "modules/scenes.json": {"v": 1, "background": "transparent", "scenes": [{"id": "one", "dur": 2, "name": "One"}]},
                 "modules/scene-one.js": "kit.scene('one', { init(kit) { kit.stage.append(kit.h('<div style=\"position:absolute;left:900px;top:400px;width:200px;height:200px;background:#f00\"></div>')) }, render() {} });"}
        out = self.drive("""
          return await now(`(async () => { const alpha = async clear => { const c = document.createElement("canvas"); c.width = 192; c.height = 108; await __motion.drawFrame(1, c, clear); const g = c.getContext("2d"); return [g.getImageData(5, 5, 1, 1).data[3], g.getImageData(100, 50, 1, 1).data[0]] }; return [await alpha(true), await alpha(false)] })()`);
        """, only=clear)
        self.assertEqual(out, [[0, 255], [255, 255]])

    def test_sound_of_a_stretch(self):
        out = self.drive("""
          return await now(`(async () => { const loud = (data, from, to) => { let sum = 0; for (let i = from; i < to; i++) sum += data[i] * data[i]; return Math.sqrt(sum / (to - from)) };
            const late = Object.assign({}, __motion.score, { events: __motion.score.events.filter(e => e.t >= 5.1) }), all = await MotionSound.render(late, 7, 8000, 0), part = await MotionSound.render(late, 2, 8000, 5); return [part.length, loud(all.getChannelData(0), 40000, 56000), loud(part.getChannelData(0), 0, 16000)] })()`);
        """)
        self.assertEqual(out[0], 16000)
        self.assertGreater(out[1], 0)
        self.assertAlmostEqual(out[2] / out[1], 1, delta=0.35)

    def test_a_film_of_one_script(self):
        out = self.drive("""
          const out = {}; await more(); out.view = await now('[...document.querySelectorAll("[role^=menuitem]")].map(e => e.textContent)'); await escape();
          await ctrl('h', 72); await api.type('whole'); await click(q('.dc-find input[aria-label="Replace with"]')); await api.type('Entire'); await click(named('.dc-find button', 'Replace all'), 900); out.shown = await text('.big'); await escape();
          await focus('.mo-seg'); await enter(); await press('Delete', 'Delete', 46); await press('s', 'KeyS', 83); out.cut = [(await records()).recut || null, await total()]; return out;
        """, only=edit.SCRIPT_FILM)
        self.assertNotIn("Storyboard", out["view"])
        self.assertEqual((out["shown"], out["cut"]), ("Entire film", [None, 4]))

    # ---- small rooms

    def test_a_narrow_page(self):
        out = self.drive("""
          const out = {}, inside = s => now('[...document.querySelectorAll(' + JSON.stringify(s) + ')].filter(e => e.offsetParent).every(e => { const b = e.getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth })');
          out.zoom = await shown('.mo-trans .mo-wide'); await ctrl('h', 72); out.find = await inside('.dc-find, .dc-find *'); await escape();
          await click(q('.mo-seg')); await props('Tweaks'); await now(slider('Push in') + '.scrollIntoView()'); out.sliders = await inside('#mo-props input[type=range], #mo-props .mo-amount'); await escape(); await escape();
          await more('Storyboard'); out.board = await inside('.mo-shot'); return out;
        """, size=(420, 800))
        self.assertEqual(out, {"zoom": False, "find": True, "sliders": True, "board": True})


if __name__ == "__main__":
    unittest.main()
