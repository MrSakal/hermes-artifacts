"""A film edited by hand: its records saved over a newer version (put together, or kept), and the page it is edited on."""

import json
import os
import sys
import tempfile
import _tmp  # noqa: F401  (this run's temporary files go in one folder, removed at exit)
import unittest
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "plugin"))
os.environ.setdefault("HERMES_ARTIFACTS_DIR", tempfile.mkdtemp(prefix="hermes-artifacts-test-"))

from hermes_artifacts import api, history, merge, store  # noqa: E402

EXAMPLE = ROOT / "examples" / "motion"
FACE = {"v": 1, "slots": {"sans": {"was": None, "v": "manrope"}}}
LONGER_LAMP = {"id": "lamp", "dur": {"was": 4, "v": 5}}


def op(aid, name, **args):
    return api.handle("POST", f"artifacts/{aid}/op", {}, {"op": name, "args": args})


def record(list_key, *entries):
    return json.dumps({"v": 1, list_key: list(entries)})


class RecordMergeTests(unittest.TestCase):
    def merged(self, name, *sides):
        text = merge.merge_record(f"modules/{name}.json", *sides)
        return text and json.loads(text)

    def test_entries_of_both_sides_go_together(self):
        tag, sub = {"id": "harbor-1/p", "px": {"was": 30, "v": 50}}, {"id": "harbor-2/p", "px": {"was": 40, "v": 60}}
        out = self.merged("retouched", record("layers", tag), record("layers", {**tag, "hidden": {"was": 0, "v": 1}}), record("layers", tag, sub))
        self.assertEqual({layer["id"]: sorted(layer) for layer in out["layers"]}, {"harbor-1/p": ["hidden", "id", "px"], "harbor-2/p": ["id", "px"]})
        self.assertEqual(out["v"], 1)
        fonts = self.merged("refaced", None, json.dumps(FACE), json.dumps({"v": 1, "slots": {"display": {"was": None, "v": "inter"}}}))
        self.assertEqual(sorted(fonts["slots"]), ["display", "sans"])

    def test_a_record_gone(self):
        mine = record("scenes", LONGER_LAMP)
        self.assertIsNone(self.merged("recut", mine, None, mine))  # reset here, untouched there
        self.assertEqual(self.merged("recut", None, mine, None)["scenes"], [LONGER_LAMP])

    def test_the_same_entry_changed_twice_clashes(self):
        with self.assertRaises(merge.Clash):
            self.merged("recut", None, record("scenes", LONGER_LAMP), record("scenes", {"id": "lamp", "dur": {"was": 4, "v": 7}}))
        with self.assertRaises(merge.Clash):
            self.merged("recut", None, record("scenes", LONGER_LAMP), "not json")


class SaveOverTests(unittest.TestCase):
    def setUp(self):
        self.aid = store.publish(path=str(EXAMPLE), title="Film", type="motion")["id"]

    def save(self, name, text, base=1):
        return op(self.aid, "save", base_version=base, files={f"modules/{name}.json": text}, edit="e1")

    def stored(self, path):
        text = store.read_file(self.aid, path, store.get_meta(self.aid)["versions"][-1]["n"])
        return json.loads(text) if path.endswith(".json") else text.decode("utf-8")

    def test_records_go_on_top_of_a_newer_film(self):
        base_css = (EXAMPLE / "modules/base.css").read_text(encoding="utf-8")
        store.publish(aid=self.aid, base=True, files={"modules/base.css": base_css + "/* theirs */"})
        for seconds in (4.5, 5):  # changed on: the page still knows only the version it opened
            r = self.save("recut", record("scenes", {"id": "lamp", "dur": {"was": 4, "v": seconds}}))
            self.assertTrue(r["ok"] and r["merged"], r)
        self.assertIn("/* theirs */", self.stored("modules/base.css"))
        self.assertEqual(self.stored("modules/recut.json")["scenes"], [LONGER_LAMP])
        self.assertEqual(len(store.get_meta(self.aid)["versions"]), 3)  # one session, one version

    def test_two_entries_of_one_record_go_together(self):
        longer_harbor = {"id": "harbor", "dur": {"was": 4.5, "v": 6}}
        store.publish(aid=self.aid, base=True, files={"modules/recut.json": record("scenes", longer_harbor)})
        self.assertTrue(self.save("recut", record("scenes", LONGER_LAMP))["merged"])
        self.assertEqual(sorted(s["id"] for s in self.stored("modules/recut.json")["scenes"]), ["harbor", "lamp"])

    def test_the_same_entry_changed_is_kept_as_a_version(self):
        store.publish(aid=self.aid, base=True, files={"modules/recut.json": record("scenes", {"id": "lamp", "dur": {"was": 4, "v": 7}})})
        r = self.save("recut", record("scenes", LONGER_LAMP))
        self.assertEqual(json.loads(store.read_file(self.aid, "modules/recut.json", r["kept"]))["scenes"], [LONGER_LAMP])
        self.assertEqual(self.stored("modules/recut.json")["scenes"][0]["dur"]["v"], 7)


STEPS = r"""
const q = s => 'document.querySelector(' + JSON.stringify(s) + ')', named = (scope, words) => '[...document.querySelectorAll(' + JSON.stringify(scope) + ')].find(e => (e.getAttribute("aria-label") || e.textContent).trim() === ' + JSON.stringify(words) + ')';
const click = async (el, ms) => { await api.clickIn(el); await api.sleep(ms || 150) }, bar = words => click(named('#mo-bar button', words), 250), tool = words => click(named('.mo-tools button', words), 250);
const box = el => api.frame('(() => { const b = ' + el + '.getBoundingClientRect(); return [b.left, b.top, b.width, b.height] })()');
// on the picture a thing is pressed where it is: layers over it are part of the film
const on = async (el, times) => { const b = await box(el); await api.mouse(b[0] + Math.min(20, b[2] / 2), b[1] + b[3] / 2, times || 1); await api.sleep(250) };
const seek = t => api.frame('__motion.pause(), __motion.seek(' + t + ')').then(() => api.sleep(200));
const ctrl = (key, vk, shift) => api.key(key, 'Key' + key.toUpperCase(), vk, 2 + (shift ? 8 : 0)).then(() => api.sleep(250));
const enter = () => api.press('Enter', 'Enter', 13, '\r').then(() => api.sleep(250)), escape = () => api.key('Escape', 'Escape', 27).then(() => api.sleep(200));
const saves = () => api.top('window.__ops.filter(o => o.op === "save").length'), saved = async n => { for (let i = 0; i < 80 && await saves() < n; i++) await api.sleep(100); await api.sleep(500) };
const waits = () => api.top('(window.__events.filter(e => e.event === "editing").pop() || { detail: {} }).detail.on === true');
const text = s => api.frame(q(s) + '.textContent'), records = () => api.frame('JSON.parse(JSON.stringify(__motion.records()))'), size = s => api.frame('getComputedStyle(' + q(s) + ').fontSize');
const field = async (label, value) => { await click(q('#mo-props input[aria-label="' + label + '"]')); await ctrl('a', 65); await api.type(value); await enter(); await api.sleep(200) };
const props = async tab => { if (await api.frame('document.getElementById("mo-props").hidden')) await bar('Properties'); if (tab) await click(named('#mo-props [role=tab]', tab), 250) };
const option = label => click('[...document.querySelectorAll(".kit-menu .kit-ml")].find(e => e.textContent === ' + JSON.stringify(label) + ')', 300);
const more = async (...labels) => { await click(q('.mo-trans [aria-haspopup=menu]'), 250); for (const label of labels) await option(label) }; // the transport's "…"
const about = () => api.frame('(e => [e.firstChild.textContent, (e.lastChild.value || e.lastChild.textContent)])(document.querySelector(".dc-aboutname"))');
const sections = () => api.frame('[...document.querySelectorAll("#mo-props h3")].map(e => e.textContent)');
"""

# A scene whose drawing takes a moment to be ready
SLOW = """kit.scene('lamp', { async init(kit) { await new Promise(r => setTimeout(r, 150)); kit.stage.append(kit.h('<h1 class="slow">Slow</h1>')) }, render() {} });"""
SCRIPT_FILM = {"film.json": {"title": "Script"}, "modules/scenes.json": {"v": 1, "scenes": []}, "modules/script.js": """
window.CUT = { duration: 4, chapters: [{ t: 0, label: "One" }, { t: 2, label: "Two" }],
  init(kit) { kit.stage.insertAdjacentHTML("beforeend", '<h1 class="big" style="position:absolute;left:100px;top:100px;font-size:120px;margin:0">Whole film</h1><div class="block" style="position:absolute;left:900px;top:500px;width:300px;height:300px;background:#345"></div>') },
  render(t) { document.querySelector(".big").style.opacity = 1; } };"""}


class EditInTheBrowser(unittest.TestCase):
    """The page with real presses and keys, in headless Chrome."""

    def drive(self, script, files=None, only=None, publish=None, size=(1200, 860), logs=True, **query):
        """files: put over the example film; only: a film of its own; publish: what Hermes publishes at GET /hook/publish."""
        sys.path.insert(0, str(ROOT / "tests"))
        import _browser as B
        if not B.AVAILABLE:
            self.skipTest("Chrome or node is not installed")
        host = B.Host()
        try:
            if only:
                self.aid = store.publish(title="Script", type="motion", files=only)["id"]
            else:
                self.aid = store.publish(path=str(EXAMPLE), title="Film", type="motion")["id"]
            if files:
                store.publish(aid=self.aid, base=True, files=files)
            host.hooks["publish"] = lambda: {"n": store.publish(aid=self.aid, base=True, files=publish)["versions"][-1]["n"]}
            host.hooks["fail"] = lambda: setattr(self, "failing", True) or {}
            handle, self.failing = api.handle, False

            def sometimes(method, path, query, body):
                if self.failing and (body or {}).get("op") == "save":
                    self.failing = False
                    raise RuntimeError("down")
                return handle(method, path, query, body)
            host.api = type("Api", (), {"handle": staticmethod(sometimes)})
            self.before = self.versions()
            out = B.drive(f"await api.size({size[0]}, {size[1]}); await api.go({json.dumps(host.url(self.aid, lang='en', **query))}, 800); await api.sleep(2500)\n" + STEPS + script)
        finally:
            host.close()
        self.assertIsNone(out.get("err"), out)
        if logs:
            self.assertEqual(out["logs"], [])
        return out.get("out")

    def stored(self, name):
        path = store.version_dir(self.aid) / "modules" / f"{name}.json"
        return json.loads(path.read_text(encoding="utf-8")) if path.exists() else None

    def versions(self):
        return len(history.versions(self.aid))

    # ---- saving

    def test_quick_and_failed_saves_lose_nothing(self):
        out = self.drive("""
          await api.top('fetch("/hook/fail").then(r => r.json())');
          await api.frame(`__motion.saveRecords({ refaced: %s })`); await saved(1);
          const failed = [await text('.mo-status'), await api.frame('!document.querySelector(".mo-save").hidden')];
          await api.frame(`__motion.saveRecords({ recut: %s })`); await api.frame('document.querySelector(".mo-save").click()');
          await api.frame(`__motion.saveRecords({ recolored: null, retyped: { v: 1, lines: [{ scene: "harbor", was: "Harbor Lights", v: "Lights" }] } })`);
          await saved(3); await api.sleep(500);
          return { failed, status: await text('.mo-status') };
        """ % (json.dumps(FACE), record("scenes", LONGER_LAMP)))
        self.assertEqual(out["failed"], ["Not saved", True])
        self.assertEqual((self.stored("refaced"), self.stored("recut")["scenes"]), (FACE, [LONGER_LAMP]))
        self.assertEqual(self.stored("retyped")["lines"][0]["v"], "Lights")
        self.assertEqual(self.versions(), self.before + 1)  # one session, one version

    def test_a_version_published_while_words_are_typed(self):
        out = self.drive("""
          await seek(2.5); await on(q('h1.line'), 2); await ctrl('a', 65); await api.type('Typed words');
          await saved(1); await api.sleep(400); const waiting = await waits(); // saved so far, the words still open
          await api.top('fetch("/hook/publish").then(r => r.json())');
          await api.type('!'); await enter(); await saved(2); await api.sleep(600);
          return { waiting, after: await waits(), shown: await text('h1.line') };
        """, publish={"modules/recut.json": record("scenes", LONGER_LAMP)})
        self.assertEqual(out, {"waiting": True, "after": False, "shown": "Typed words!"})
        self.assertEqual((self.stored("retyped")["lines"][0]["v"], self.stored("recut")["scenes"]), ("Typed words!", [LONGER_LAMP]))

    def test_the_film_is_built_once_at_a_time(self):
        out = self.drive("""
          await api.frame(`__motion.saveRecords({ refaced: %s }); __motion.reload(); __motion.saveRecords({ recut: %s }); __motion.reload()`);
          for (let i = 0; i < 60 && !(await api.frame('document.querySelector("h2.line") !== null && __motion.total === 14.5')); i++) await api.sleep(250);
          await api.sleep(2000); // a second build beside it would be done by now
          return await api.frame('[document.querySelectorAll(".mo-scene").length, document.querySelectorAll(".slow").length, document.querySelectorAll("h2.line").length, __motion.timeline.length, __motion.total]');
        """ % (json.dumps(FACE), record("scenes", LONGER_LAMP)), files={"modules/scene-lamp.js": SLOW})
        self.assertEqual(out, [3, 1, 1, 3, 14.5])

    def test_a_scene_that_never_registers_says_so_once(self):
        """Hermes reads the page's errors with ha_check: a scene shown as failed has to have one."""
        said = self.drive("""
          await api.frame('(() => { window.__said = []; const log = console.error; console.error = function () { __said.push([...arguments].join(" ")); return log.apply(this, arguments) } })()');
          await api.frame('__motion.reload().then(() => 1)'); return await api.frame('__said.join(" | ")');
        """, files={"modules/scene-harbor.js": "kit.scene('harbour', { render() {} });", "modules/scene-lamp.js": "kit.scene('lamp', {});", "modules/scene-walk.js": "throw new Error('broken')"})
        self.assertEqual([said.count(words) for words in ("scene harbor: the module never called kit.scene('harbor')", "scene lamp: kit.scene('lamp') has no render(t)", "scene walk:")], [1, 1, 0], said)
        self.assertIn("modules/scene-walk.js", said)

    def test_typing_waits_when_the_page_goes(self):
        self.drive("""
          await seek(2.5); await on(q('h1.line'), 2); await ctrl('a', 65); await api.type('Gone with it');
          await api.top('document.getElementById("f").remove()'); await api.sleep(1200);
        """)
        self.assertEqual(self.stored("retyped")["lines"][0]["v"], "Gone with it")

    def place_of_the_headline(self):
        """Where the example's first headline is in its scene, as the page keeps it."""
        return self.drive("""
          return await api.frame(`(() => { const steps = []; for (let e = document.querySelector("h1.line"); !e.classList.contains("mo-scene"); e = e.parentElement) steps.unshift([...e.parentElement.children].indexOf(e)); return steps })()`);
        """)

    # ---- the words

    def test_words_typed_on_the_picture(self):
        out = self.drive("""
          const out = {}; await seek(2.5); 
          await on(q('h1.line'), 2); await enter(); out.untouched = [await saves(), await api.frame('document.querySelectorAll("h1.line .mo-word").length')];
          await on(q('h1.line'), 2); await api.type('Winter'); await api.sleep(100);
          out.typing = [await text('h1.line'), await api.frame('document.querySelectorAll("#stage [contenteditable]").length')];
          await ctrl('z', 90); out.run = await text('h1.line'); await ctrl('z', 90, true);
          await api.mouse(60, 600); await api.sleep(500); // beside the words: done, and nothing else is picked by it
          out.ended = [await text('h1.line'), await api.frame('!document.querySelector("#stage [contenteditable]")')];
          await escape(); await ctrl('z', 90); await api.sleep(500); out.undone = await text('h1.line');
          await ctrl('y', 89); await api.sleep(500); out.redone = await text('h1.line');
          await on(q('h1.line'), 2); await ctrl('a', 65); await api.key('Backspace', 'Backspace', 8); await enter(); await api.sleep(500);
          out.emptied = await text('h1.line'); await saved(1); await api.sleep(1500);
          return out;
        """)
        self.assertEqual(out["untouched"], [0, 2])
        self.assertEqual((out["typing"], out["run"]), (["Winter Lights", 1], "Harbor Lights"))
        self.assertEqual(out["ended"], ["Winter Lights", True])
        self.assertEqual((out["undone"], out["redone"], out["emptied"]), ("Harbor Lights", "Winter Lights", "Winter Lights"))
        self.assertEqual(self.stored("retyped")["lines"], [{"scene": "harbor", "was": "Harbor Lights", "v": "Winter Lights"}])
        self.assertEqual(self.versions(), self.before + 1)

    def test_words_typed_in_the_card(self):
        out = self.drive("""
          const out = {}, words = n => q('#mo-props input[aria-label="Words on screen ' + n + '"]'); await seek(2.5); await bar('Properties');
          await click(q('.mo-seg')); await seek(2.5); await click(words(3)); await api.key('End', 'End', 35); await api.type('!'); await api.sleep(100);
          out.live = await text('.harbor-sub');
          const outlined = await box(q('.mo-sel')), line = await box(q('.harbor-sub')); out.outlined = Math.abs(outlined[1] + 3 - line[1]) < 1.5;
          await enter(); await api.sleep(600); out.kept = [await text('.harbor-sub'), await api.frame('document.activeElement === ' + words(3))];
          await escape(); await on(q('.harbor-sub')); await props(); out.marked = await api.frame('document.querySelector(".mo-wordrow.is-on input").value');
          await click(named('#mo-props button', 'Reset: Words on screen 3')); await api.sleep(600); out.reset = [await text('.harbor-sub'), (await records()).retyped];
          return out;
        """)
        self.assertEqual(out["live"], "A lantern walk at blue hour!")
        self.assertEqual((out["outlined"], out["kept"], out["marked"]), (True, ["A lantern walk at blue hour!", True], "A lantern walk at blue hour!"))
        self.assertEqual(out["reset"], ["A lantern walk at blue hour", None])

    # ---- the look, the scenes, the film

    def test_the_look_of_a_line(self):
        out = self.drive("""
          const out = {}; await seek(2.5); await on(q('.harbor-tag')); await tool('Properties');
          await field('Size', '50'); await escape(); await props();
          await on(q('.harbor-sub')); await field('Size', '60'); out.both = [await size('.harbor-tag'), await size('.harbor-sub')];
          await on(q('.harbor-tag')); await click(named('#mo-props button', 'Reset: Size')); await field('Size', '20');
          out.again = [await size('.harbor-tag'), await size('.harbor-sub'), (await records()).retouched.layers.map(layer => layer.id)];
          await click(q('#mo-props input[type=checkbox]')); await api.sleep(300); out.hidden = await api.frame('getComputedStyle(document.querySelector(".harbor-tag")).visibility');
          await click(q('.mo-seg')); await seek(2.5); out.listed = await api.frame('[...document.querySelectorAll(".mo-changed span")].map(e => e.textContent)');
          await click(named('#mo-props .mo-changed button', 'Reset: Saturday on the old pier')); out.shown = await api.frame('getComputedStyle(document.querySelector(".harbor-tag")).visibility');
          await saved(1); await api.sleep(1500); return out;
        """)
        self.assertEqual(out["both"], ["50px", "60px"])
        self.assertEqual(out["again"], ["20px", "60px", ["harbor-2/p", "harbor-3/p"]])  # a number once used is not given again
        self.assertEqual((out["hidden"], out["shown"]), ("hidden", "visible"))
        self.assertEqual(sorted(out["listed"]), ["A lantern walk at blue hour · Size", "Saturday on the old pier · Size, Hidden"])
        self.assertEqual([layer["id"] for layer in self.stored("retouched")["layers"]], ["harbor-2/p"])

    def test_the_selection_bar(self):
        out = self.drive("""
          const out = {}; await seek(2.5); await on(q('.harbor-sub'));
          out.playing = await api.frame('__motion.playing'); await tool('Color'); await click('[...document.querySelectorAll(".dc-pop button")].find(b => /^Accent/.test(b.textContent.trim()))');
          out.color = await api.frame('getComputedStyle(document.querySelector(".harbor-sub")).color');
          await tool('Comment on this'); out.comment = await api.top('window.__events.filter(e => e.event === "comment").pop().detail');
          return out;
        """)
        self.assertEqual((out["playing"], out["color"]), (False, "rgb(242, 181, 68)"))
        self.assertRegex(out["comment"]["selector"], r"^@t=2\.50 @scene=harbor:2\.50 @xy=[\d.]+%,[\d.]+%$")
        self.assertIn("A lantern walk at blue hour", out["comment"]["text"])

    def test_a_scene_in_the_card_and_on_the_timeline(self):
        out = self.drive("""
          const out = {}; await click(q('.mo-seg:nth-child(2)')); await props(); out.about = [await about(), await sections()];
          await field('Name', 'Lantern'); await field('Length', '6,5'); await api.sleep(500);
          out.long = await api.frame('[__motion.total, document.querySelector(".mo-seg:nth-child(2) .mo-seg-t").textContent]');
          await click(q('#mo-props button[aria-label^="Speed"]')); await click('[...document.querySelectorAll(".kit-menu .kit-ml, .kit-combo-pop [role=option], .dc-pop button")].find(e => /^2×/.test(e.textContent.trim()))'); await api.sleep(500); out.fast = await api.frame('__motion.total');
          await click(named('#mo-props button', 'Next scene')); await api.sleep(300); out.next = [await about(), await api.frame('__motion.t')];
          const grip = await box(q('.mo-seg:nth-child(3) .grip')), px = await api.frame('document.querySelector(".mo-tl").clientWidth / __motion.total');
          await api.pointer('mousePressed', grip[0] + 3, grip[1] + 10, { buttons: 1 }); await api.pointer('mouseMoved', grip[0] + 3 - px, grip[1] + 10, { buttons: 1 }); await api.sleep(100); out.trimming = [await waits(), await text('.mo-time')];
          await api.pointer('mouseReleased', grip[0] + 3 - px, grip[1] + 10, { buttons: 0 }); await api.sleep(600); out.trimmed = await api.frame('__motion.total');
          await ctrl('z', 90); await api.sleep(600); out.undone = await api.frame('__motion.total'); await saved(1); await api.sleep(1500);
          return out;
        """)
        self.assertEqual(out["about"], [["Scene 2 of 3", "The lamp"], ["Words on screen", "Elsewhere in this scene 2", "Timing"]])
        self.assertEqual((out["long"], out["fast"]), ([16, "Lantern6.5 s"], 11.5))
        self.assertEqual((out["next"][0][0], out["next"][1]), ("Scene 3 of 3", 6.5))
        self.assertEqual(out["trimming"], [True, "Come along: 4 s / 0:10.5"])
        self.assertAlmostEqual(out["trimmed"], 10.5, places=1)
        self.assertEqual(out["undone"], 11.5)
        self.assertEqual(self.stored("recut")["scenes"], [{"id": "lamp", "name": {"was": "The lamp", "v": "Lantern"}, "dur": {"was": 4, "v": 2}}])

    def test_the_look_of_the_film(self):
        out = self.drive("""
          const out = {}; await props('Theme'); out.sections = await sections(); out.reset = await api.frame('document.querySelector(".mo-pfoot").hidden');
          await click(q('.mo-pal:nth-child(2)')); await api.sleep(900); out.palette = (await records()).recolored;
          await click(named('#mo-props button', 'Reset all changes')); await api.sleep(900); out.none = (await records()).recolored;
          await click(named('.kit-toast button', 'Undo')); await api.sleep(900); out.back = (await records()).recolored; await saved(1); await api.sleep(1500);
          return out;
        """)
        self.assertEqual((out["sections"], out["reset"]), (["Colors", "Palette", "Fonts: Headlines", "Fonts: Text", "Animation"], True))
        self.assertEqual(out["palette"]["palette"], 2)  # the first offered is the original one
        self.assertEqual((out["none"], out["back"]), (None, out["palette"]))
        self.assertEqual(self.stored("recolored"), out["palette"])

    # ---- playing, comments, other films and sizes

    def test_a_click_picks_and_the_film_stops_at_its_end(self):
        out = self.drive("""
          const out = {}, playing = () => api.frame('__motion.playing'), space = async () => { await api.press(' ', 'Space', 32, ' '); await api.sleep(250) };
          await click(q('.mo-seg')); await seek(2.5); await space(); out.plays = await playing(); await on(q('h1.line')); out.picked = [await playing(), await api.frame('!document.querySelector(".mo-sel").hidden')]; await escape();
          await seek(13.2); await click(q('.mo-trans button[aria-label^="Play"]')); await api.sleep(900); out.end = [await playing(), await api.frame('__motion.t')];
          await click(named('.mo-trans button', 'Previous scene')); await click(named('.mo-trans button', 'Previous scene')); out.back = await api.frame('__motion.t');
          await bar('Present'); const f = await box(q('#mo-frame')); await api.mouse(f[0] + f[2] / 2, f[1] + f[3] / 2); await api.sleep(250); out.presented = await playing();
          return out;
        """)
        self.assertEqual(out, {"plays": True, "picked": [False, True], "end": [False, 13.5], "back": 4.5, "presented": True})

    def test_a_comment_goes_along_with_its_scene(self):
        out = self.drive("""
          const out = {}; await seek(5); await api.frame('__motion.comment()'); await api.sleep(300);
          const pins = () => api.frame('[...document.querySelectorAll(".mo-pin")].map(p => +(parseFloat(p.style.left) / 100 * __motion.total).toFixed(2))');
          await api.frame('__motion.host("pins", [{ n: 1, selector: "@t=5.00 @scene=lamp:0.50" }, { n: 2, selector: "@t=5.00" }, { n: 3, selector: "@t=9.50 @scene=gone:1.00" }, { n: 4, selector: "@t=3.00-6.00 @scene=harbor:3.00-lamp:1.50" }])');
          out.first = await pins(); await api.frame('__motion.saveRecords({ recut: { v: 1, scenes: [{ id: "harbor", dur: { was: 4.5, v: 9 } }] } })'); await api.sleep(900);
          out.moved = await pins(); await api.frame('__motion.host("flash", { selector: "@t=1.00 @scene=lamp:0.50" })'); out.shown = await api.frame('__motion.t');
          await api.frame('__motion.host("flash", { selector: "@t=3.00-6.00 @scene=harbor:3.00-lamp:1.50" })'); out.range = await api.frame('__motion.range');
          await api.frame('__motion.host("pins", [{ n: 1, selector: "@t=6.00 @scene=gone:1.00 @xy=10%,10%" }])'); await api.frame('__motion.host("flash", { selector: "@t=9.50 @scene=gone:1.00" })'); await api.sleep(100);
          out.gone = await api.frame('[__motion.t, document.querySelectorAll(".mo-pin, .mo-spin").length]'); return out;
        """)
        self.assertEqual(out["first"], [5, 5, 3])  # none of the scene that is gone: it would stand on another
        self.assertEqual(out["moved"], [9.5, 9.5, 6])
        self.assertEqual((out["shown"], out["range"], out["gone"]), (9.5, [6, 10.5], [6, 0]))

    def test_a_film_of_one_script(self):
        out = self.drive("""
          const out = {}; out.chapters = await api.frame('[...document.querySelectorAll(".mo-seg-t b")].map(e => e.textContent)');
          await bar('Properties'); out.sections = await sections(); await props('Theme'); out.sections = out.sections.concat(await sections()); await props('Properties'); out.scenes = await api.frame('document.querySelectorAll(".grip, .mo-more").length');
          await on(q('.block')); out.block = await api.frame('document.querySelector(".mo-tools").hidden');
          await on(q('.big')); out.tools = await api.frame('[...document.querySelectorAll(".mo-tools button")].filter(b => b.offsetParent).map(b => b.title)');
          await on(q('.big'), 2); await ctrl('a', 65); await api.type('Every film'); await enter(); await api.sleep(600); out.typed = await text('.big');
          await escape(); await escape(); await click(named('.mo-trans button', 'Next scene')); out.next = await api.frame('__motion.t'); await saved(1); return out;
        """, only=SCRIPT_FILM)
        self.assertEqual((out["chapters"], out["scenes"], out["block"]), (["One", "Two"], 0, True))
        self.assertEqual(out["sections"], ["Words on screen", "Fonts: Headlines", "Fonts: Text", "Animation"])
        self.assertEqual(out["tools"], ["Comment on this", "Ask Hermes", "Properties"])
        self.assertEqual((out["typed"], out["next"], self.stored("retyped")["lines"][0]["v"]), ("Every film", 2, "Every film"))

    def test_a_newer_version_opens_where_the_page_was(self):
        out = self.drive("""
          await api.sleep(300); return await api.frame(`({ t: __motion.t, tab: document.querySelector("#mo-props [aria-selected=true]").textContent, card: !document.getElementById("mo-props").hidden,
            loop: document.querySelector('.mo-trans button[aria-label="Loop"]').getAttribute("aria-pressed"), marked: document.querySelector(".mo-wordrow.is-on input").value })`);
        """, files={"modules/recut.json": record("scenes", {"id": "harbor", "dur": {"was": 4.5, "v": 9}})}, hot=quote(json.dumps(
            {"at": "@t=2.50 @scene=harbor:2.50", "playing": False, "loop": True, "speed": 1, "card": True, "tab": "props",
             "picked": {"scene": None, "place": {"scene": "harbor", "tag": "H1", "steps": self.place_of_the_headline()}}})))
        self.assertEqual(out, {"t": 5, "tab": "Properties", "card": True, "loop": "true", "marked": "Harbor Lights"})

    def test_keys(self):
        out = self.drive("""
          const out = {}, playing = () => api.frame('__motion.playing'), card = () => api.frame('!document.getElementById("mo-props").hidden');
          await click(q('.mo-seg')); await api.key('\\\\', 'Backslash', 220, 2); await api.sleep(200); out.card = await card();
          await props('Theme'); await click(q('.mo-pal')); await api.press(' ', 'Space', 32, ' '); await api.sleep(200); out.space = await playing(); // on a button of the card: that button's
          await escape(); out.closed = [await card(), await api.frame('document.activeElement.title')];
          await seek(2.5); await on(q('h1.line'), 2); await api.type('k m '); await api.sleep(100); out.typed = [await text('h1.line'), await playing()];
          for (const step of ["words", "selection"]) { await escape(); out[step] = await api.frame('[!!document.querySelector("#stage [contenteditable]"), !document.querySelector(".mo-sel").hidden]'); }
          return out;
        """)
        self.assertEqual((out["card"], out["space"], out["closed"]), (True, False, [False, "Properties"]))
        self.assertEqual(out["typed"], ["k m  Lights", False])
        self.assertEqual((out["words"], out["selection"]), ([False, True], [False, False]))

    def test_a_letter_made_with_altgr_is_no_shortcut(self):
        out = self.drive("""
          const state = () => api.frame('JSON.stringify([__motion.playing, +__motion.t.toFixed(2), document.querySelectorAll(".mo-seg").length, document.body.className, document.documentElement.className, document.querySelector(".mo-tl").innerHTML])');
          await escape(); await seek(2.5); await api.sleep(200); const before = await state(), changed = [];
          for (const key of [...'cmfiolkjtrs']) {
            await api.frame('document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "' + key + '", modifierAltGraph: true, bubbles: true, cancelable: true }))'); await api.sleep(80);
            if (await state() !== before) { changed.push(key); break }
          }
          await api.frame('document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "l", bubbles: true, cancelable: true }))'); await api.sleep(150);
          return { changed, plain: await state() !== before };
        """)
        self.assertEqual(out, {"changed": [], "plain": True})

    def test_a_narrow_page(self):
        out = self.drive("""
          const out = {}, fits = () => api.frame('document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll("#mo-bar button, .mo-trans button, .mo-pill button")].filter(b => b.offsetParent).every(b => b.getBoundingClientRect().right <= innerWidth + 0.5)');
          out.fits = await fits(); await bar('Properties'); const f = await box(q('#mo-frame')), c = await box(q('#mo-props')), t = await box(q('.mo-tl'));
          out.sheet = [c[0], c[2], f[1] + f[3] <= t[1], t[1] + t[3] <= c[1] + 1, f[3] > 60, await api.frame('!document.querySelector(".mo-pill").offsetParent')]; out.still = await fits();
          return out;
        """, size=(420, 760))
        self.assertEqual(out, {"fits": True, "sheet": [0, 420, True, True, True, True], "still": True})


if __name__ == "__main__":
    unittest.main()
