"""The cut a person makes of a film (modules/recut.json: order, trims, parts, transitions, what is out) and the text and
shapes they put on it (modules/added.json)."""

import json
import os
import subprocess
import sys
import tempfile
import _tmp  # noqa: F401  (this run's temporary files go in one folder, removed at exit)
import unittest
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "plugin"))
sys.path.insert(0, str(ROOT / "tests"))
os.environ.setdefault("HERMES_ARTIFACTS_DIR", tempfile.mkdtemp(prefix="hermes-artifacts-test-"))

from hermes_artifacts import calc, merge  # noqa: E402
import test_motion_edit as edit  # noqa: E402

record = edit.record
SCENES = json.loads((edit.EXAMPLE / "modules/scenes.json").read_text(encoding="utf-8"))
TITLE = {"id": "item-1", "kind": "text", "text": "Hello", "scene": "lamp", "start": 1, "dur": 2, "x": 20, "y": 40, "w": 60, "size": 90, "z": 1}


class RecordMergeTests(unittest.TestCase):
    def merged(self, name, *sides):
        return json.loads(merge.merge_record(f"modules/{name}.json", *sides))

    def test_parts_and_items_numbered_alike_on_both_sides_all_stay(self):
        mine = record("scenes", {"id": "lamp~2", "trim": {"was": 4, "v": [2, 4]}}, {"id": "walk", "after": "lamp~2"})
        theirs = record("scenes", {"id": "lamp~2", "out": "hidden"}, {"id": "lamp~3"})
        out = {scene["id"]: scene for scene in self.merged("recut", None, mine, theirs)["scenes"]}
        self.assertEqual(sorted(out), ["lamp~2", "lamp~3", "lamp~4", "walk"])
        self.assertEqual((out["lamp~2"]["out"], out["lamp~4"]["trim"]["v"], out["walk"]["after"]), ("hidden", [2, 4], "lamp~4"))
        items = self.merged("added", None, record("items", TITLE, {**TITLE, "id": "item-2"}), record("items", {**TITLE, "text": "Theirs"}))["items"]
        self.assertEqual({item["id"]: item["text"] for item in items}, {"item-1": "Theirs", "item-2": "Hello", "item-3": "Hello"})

    def test_a_scene_whose_name_ends_in_a_number_is_no_numbered_part(self):
        with self.assertRaises(merge.Clash):
            self.merged("recut", None, record("scenes", {"id": "shot-1", "out": "hidden"}), record("scenes", {"id": "shot-1", "out": "deleted"}))

    def test_moves_of_different_scenes_go_together(self):
        base = record("scenes", {"id": "walk", "transition": "fade"})
        out = self.merged("recut", base, record("scenes", {"id": "walk", "transition": "fade", "after": ""}), record("scenes", {"id": "walk", "transition": "wipe"}))
        self.assertEqual(out["scenes"], [{"id": "walk", "transition": "wipe", "after": ""}])

    def test_the_page_may_save_added_items(self):
        aid = edit.store.publish(path=str(edit.EXAMPLE), title="Film", type="motion")["id"]
        self.assertTrue(edit.op(aid, "save", base_version=1, files={"modules/added.json": record("items", TITLE)})["ok"])


@unittest.skipUnless(calc.node_path(), "node is not installed")
class CutTests(unittest.TestCase):
    """cut.js on its own."""

    def run_cut(self, body):
        source = (ROOT / "plugin/hermes_artifacts/types/motion/cut.js").read_text(encoding="utf-8")
        script = ("const window = {};\n" + source + """
          const scenes = [{ id: "a", dur: 4 }, { id: "b", dur: 4 }, { id: "c", dur: 4 }, { id: "d", dur: 4 }], CUT = window.motionCut;
          const read = (...entries) => CUT.read(scenes, { v: 1, scenes: entries }), keys = clips => clips.map(c => c.key).join(" ");
          console.log(JSON.stringify((() => {""" + body + "})()));")
        done = subprocess.run([calc.node_path(), "-"], input=script, capture_output=True, text=True, encoding="utf-8", timeout=60)
        self.assertEqual(done.returncode, 0, done.stderr)
        return json.loads(done.stdout)

    def test_order(self):
        out = self.run_cut("""
          const moved = read({ id: "d", after: "" }), back = moved.slice(); back.push(back.shift());
          return { untouched: keys(CUT.read(scenes, null)), first: keys(moved), written: structuredClone(CUT.write(scenes, moved, null)), undone: CUT.write(scenes, back, null),
            gone: keys(read({ id: "b", after: "zebra" })), ring: keys(read({ id: "b", after: "c" }, { id: "c", after: "b" })), self: keys(read({ id: "b", after: "b" })),
            copy: keys(read({ id: "b~2" })), both: keys(read({ id: "b", after: "d" }, { id: "b~2" })), late: keys(CUT.read(scenes.concat({ id: "e", dur: 1 }), { scenes: [{ id: "a", after: "d" }] })) };""")
        self.assertEqual(out["written"], {"v": 1, "scenes": [{"id": "d", "after": ""}]})
        self.assertIsNone(out["undone"])
        del out["written"], out["undone"]
        self.assertEqual(out, {"untouched": "a b c d", "first": "d a b c", "gone": "a b c d", "ring": "a d b c", "self": "a b c d", "copy": "a b b~2 c d",
                               "both": "a c d b b~2", "late": "b c d a e"})

    def test_every_order_reads_back_as_it_was_written(self):
        self.assertEqual(self.run_cut("""
          const wrong = [], all = read({ id: "b~2" });
          (function mix(done, left) {
            if (!left.length) { const again = CUT.read(scenes, CUT.write(scenes, done.map(c => ({ ...c, entry: { ...c.entry } })), null)); if (keys(again) !== keys(done)) wrong.push([keys(done), keys(again)]); }
            left.forEach((c, i) => mix(done.concat(c), left.filter((x, j) => j !== i)));
          })([], all);
          return wrong;"""), [])

    def test_a_trim_after_the_code_changed_the_scene(self):
        out = self.run_cut("""
          const part = (was, from, to, id) => { const c = read({ id: id || "a", trim: { was, v: [from, to] } }).find(c => c.key === (id || "a")); return c ? [c.from, c.to] : null };
          return { same: part(4, 1, 3), toItsEnd: part(3, 1, 3), shorter: part(8, 1, 6), away: part(9, 5, 8), copyAway: part(9, 5, 8, "a~2") };""")
        self.assertEqual(out, {"same": [1, 3], "toItsEnd": [1, 4], "shorter": [1, 4], "away": [0, 4], "copyAway": None})

    def test_no_part_is_left_out_or_lost(self):
        """Review 19: parts past the hundredth were not shown, and the next edit wrote the record without them."""
        out = self.run_cut("""
          const many = { v: 1, scenes: Array.from({ length: 120 }, (_, i) => ({ id: "a~" + (i + 2) })) }, all = CUT.read(scenes, many);
          const away = { v: 1, scenes: [{ id: "a~2", trim: { was: 9, v: [5, 8] } }, { id: "a~3" }] }, shown = CUT.read(scenes, away); // the code's scene is shorter now: a~2 has nothing to play
          return { all: all.length, written: CUT.write(scenes, all, many).scenes.length, kept: CUT.write(scenes, shown, away).scenes.map(s => s.id), deleted: CUT.write(scenes, shown.filter(c => c.key !== "a~3"), away).scenes.map(s => s.id) };""")
        self.assertEqual(out, {"all": 124, "written": 120, "kept": ["a~3", "a~2"], "deleted": ["a~2"]})

    def test_what_anyone_may_have_written_does_no_harm(self):
        out = self.run_cut("""
          const odd = [null, 7, { id: "a", after: {}, trim: { was: 4, v: "x" }, transition: "url(x)", out: "gone", name: { v: 3 }, dur: { was: 4, v: 1e9 } }, { id: "__proto__" }, { id: "a~2~3" }, { id: "b", after: "__proto__" }, { id: "b" }];
          const a = CUT.read(scenes, { scenes: odd });
          return { keys: keys(a), a: [a[0].from, a[0].to, a[0].transition, a[0].out, a[0].name, a[0].rate], none: keys(CUT.read(scenes, { scenes: "x" })),
            allOut: keys(CUT.played(read(...["a", "b", "c", "d"].map(id => ({ id, out: "hidden" }))))),
            kept: CUT.write(scenes, read({ id: "a", out: "hidden" }), { scenes: [{ id: "gone~2" }, { id: "gone", out: "hidden" }] }).scenes.map(s => s.id), next: [CUT.nextKey(null, "a"), CUT.nextKey({ scenes: [{ id: "a~7" }, { id: "b~9" }] }, "a")] };""")
        self.assertEqual(out, {"keys": "a b c d", "a": [0, 4, "", "", "", 1], "none": "a b c d", "allOut": "a b c d", "kept": ["a", "gone~2", "gone"], "next": ["a~2", "a~8"]})

    def test_sound_follows_the_cut(self):
        out = self.run_cut("""
          const lay = parts => { let at = 0; return parts.map(([start, from, to, played]) => { const c = { start, from, to, pstart: at, pdur: played || to - from }; at += c.pdur; return c }) };
          const heard = (parts, t, dur, note) => CUT.places(CUT.runs(lay(parts), 12), t, dur, note);
          const whole = [[0, 0, 4], [4, 0, 4], [8, 0, 4]], swapped = [[4, 0, 4], [0, 0, 4], [8, 0, 4]];
          return { uncut: heard(whole, 3, 3, true), ringsOut: heard(whole, 11, 5, true), swapped: heard(swapped, 5, 1, true), cutOff: heard(swapped, 3, 3, true), hit: heard(swapped, 3, null), gone: heard([[0, 0, 4]], 6, 1),
            split: heard([[0, 0, 2], [0, 2, 4]], 1, 2, true), twice: heard([[0, 0, 4], [0, 0, 4]], 1, 1, true), faster: heard([[0, 0, 4, 2]], 2, 1, true) };""")
        self.assertEqual(out, {"uncut": [{"t": 3, "dur": 3}], "ringsOut": [{"t": 11, "dur": 5}], "swapped": [{"t": 1, "dur": 1}], "cutOff": [{"t": 0, "dur": 2}, {"t": 7, "dur": 1}],
                               "hit": [{"t": 7, "dur": None}], "gone": [], "split": [{"t": 1, "dur": 2}], "twice": [{"t": 1, "dur": 1}, {"t": 5, "dur": 1}], "faster": [{"t": 1, "dur": 0.5}]})


HELPERS = r"""
const names = () => api.frame('[...document.querySelectorAll(".mo-seg-t b")].map(e => e.textContent)'), total = () => api.frame('+__motion.total.toFixed(2)');
const mid = async s => { const b = await box(q(s)); return [b[0] + b[2] / 2, b[1] + b[3] / 2] };
const pull = async (from, dx, dy, during) => { await api.pointer('mousePressed', from[0], from[1]); await api.pointer('mouseMoved', from[0] + dx / 2, from[1] + dy / 2, true); await api.pointer('mouseMoved', from[0] + dx, from[1] + dy, true); await api.sleep(80);
  const seen = during && await during(); await api.pointer('mouseReleased', from[0] + dx, from[1] + dy); await api.sleep(250); return seen };
const scene = async n => { await click(q('.mo-seg:nth-child(' + n + ')'), 250); await props('Properties') }, clip = '__motion.timeline.filter(c => __motion.t >= c.pstart - 1e-6).pop()';
const film = async () => { await escape(); await escape(); await props('Properties') };
const sceneAct = async (...labels) => { await click(q('.mo-seg.on .mo-more'), 250); for (const label of labels) await option(label) }; // the current block's menu
const second = async () => (await box(q('.mo-tl')))[2] / await total(), act = label => click(named('#mo-props button', label), 250), at = () => api.frame('+__motion.t.toFixed(2)');
const list = async () => ((await records()).added || { items: [] }).items, cuts = async () => ((await records()).recut || { scenes: [] }).scenes;
const undoNote = async () => { const label = await text('.kit-toast'); await click(named('.kit-toast button', 'Undo'), 300); return label };
"""


class InTheBrowser(unittest.TestCase):
    stored, versions = edit.EditInTheBrowser.stored, edit.EditInTheBrowser.versions

    def drive(self, script, **options):
        return edit.EditInTheBrowser.drive(self, HELPERS + script, **options)


class CutInTheBrowser(InTheBrowser):
    def test_a_block_dragged_elsewhere(self):
        out = self.drive("""
          const out = { before: await names() }, from = await mid('.mo-seg:nth-child(3)');
          out.during = await pull(from, -await second() * 11, 0, () => api.frame('[!document.querySelector(".mo-drop").hidden, document.querySelector(".mo-drop").offsetLeft]'));
          out.after = await names(); out.saved = await saves(); await seek(1); out.first = await api.frame(clip + '.id');
          await ctrl('z', 90); out.undone = await names(); await ctrl('z', 90, true); out.redone = await names();
          await saved(1); out.scenes = await cuts(); return out;
        """)
        self.assertTrue(out["during"][0] and out["during"][1] <= 0, out["during"])  # the line stands before the first block
        self.assertEqual((out["before"], out["undone"]), (["The harbor", "The lamp", "Come along"],) * 2)
        self.assertEqual((out["after"], out["redone"]), (["Come along", "The harbor", "The lamp"],) * 2)
        self.assertEqual((out["first"], out["saved"]), ("walk", 1))
        self.assertEqual(self.stored("recut")["scenes"], [{"id": "walk", "after": ""}])
        self.assertEqual(self.versions(), self.before + 1)

    def test_both_edges_trim(self):
        out = self.drive("""
          const out = {}, s = await second(), say = () => api.frame('[document.querySelector(".mo-delta").textContent, document.querySelector(".mo-time").textContent]');
          const grip = async (n, side) => { const b = await box(q('.mo-seg:nth-child(' + n + ') .grip' + side)); return [b[0] + 3, b[1] + b[3] / 2] };
          out.end = await pull(await grip(2, ':not(.at-start)'), -s, 0, say); out.total = await total();
          out.start = await pull(await grip(2, '.at-start'), s / 2, 0, say); out.after = await total();
          out.past = await pull(await grip(1, '.at-start'), s * 40, 0, say); out.least = await total(); await ctrl('z', 90);
          await seek(4.5); out.lamp = await api.frame('(c => [c.id, +Object.getPrototypeOf(c).local.toFixed(1)])(' + clip + ')');
          await saved(1); out.badge = await api.frame('document.querySelector(".mo-delta").hidden'); return out;
        """)
        self.assertEqual((out["total"], out["after"], out["badge"]), (12.5, 12, True))
        self.assertTrue(out["end"][0].startswith("-1 s"), out["end"])
        self.assertIn("/ 0:12.5", out["end"][1])
        self.assertTrue(out["start"][0].startswith("-0.5 s"), out["start"])
        self.assertAlmostEqual(out["least"], 12 - 4.4, places=1)
        self.assertEqual(out["lamp"], ["lamp", 0.5])
        self.assertEqual(self.stored("recut")["scenes"], [{"id": "lamp", "trim": {"was": 4, "v": [0.5, 3]}}])

    def test_split_duplicate_and_comments(self):
        out = self.drive("""
          const out = {}; await api.frame('__motion.host("pins", [{ n: 1, selector: "@t=5.00 @scene=lamp:0.50" }, { n: 2, selector: "@t=7.50 @scene=lamp:3.00" }, { n: 3, selector: "@t=7.50 @scene=lamp~9:3.00" }])');
          const pins = () => api.frame('[...document.querySelectorAll(".mo-pin")].map(p => +(parseFloat(p.style.left) / 100 * __motion.total).toFixed(2))');
          await seek(4.5); out.edge = await api.frame(named('.mo-pill button', 'Split the scene here') + '.disabled');
          await seek(6.5); await click(named('.mo-pill button', 'Split the scene here'), 300); out.split = [await names(), await total(), await at(), await pins()];
          await seek(7.5); out.second = await api.frame('(c => [c.clip, +Object.getPrototypeOf(c).local.toFixed(2)])(' + clip + ')');
          await api.frame('__motion.comment()'); await api.sleep(200); out.comment = await api.top('JSON.stringify(window.__events)');
          await scene(3); await sceneAct('Move', 'Move earlier'); await sceneAct('Move', 'Move earlier'); out.order = [await cuts(), await pins()];
          await sceneAct('Duplicate'); out.copies = [await names(), await total(), (await cuts()).map(c => c.id)]; out.picked = await api.frame(clip + '.clip');
          await saved(1); return out;
        """)
        self.assertTrue(out["edge"])
        self.assertEqual(out["split"], [["The harbor", "The lamp", "The lamp", "Come along"], 13.5, 6.5, [5, 7.5, 7.5]])
        self.assertEqual(out["second"], ["lamp~2", 3])
        self.assertIn("@scene=lamp~2:3.00", out["comment"])
        self.assertEqual(out["order"][1], [7, 1, 1])  # the pin goes with the part that shows its moment
        self.assertEqual(out["copies"], [["The lamp", "The lamp", "The harbor", "The lamp", "Come along"], 15.5, ["lamp~2", "lamp~3", "lamp"]])
        self.assertEqual(out["picked"], "lamp~3")

    def test_hidden_and_deleted_scenes_can_come_back(self):
        out = self.drive("""
          const out = {}; await scene(2); await sceneAct('Hide scene'); out.hidden = await names(); out.hiddenNote = await undoNote(); out.back = await names();
          await scene(2); await sceneAct('Delete scene'); out.deleted = await names(); await api.sleep(200);
          await scene(1); await sceneAct('Hide scene'); await click(q('.mo-seg.on .mo-more'), 250);
          out.last = [await names(), await api.frame('[...document.querySelectorAll(".kit-menu button:disabled .kit-ml")].map(e => e.textContent)')]; await escape();
          await film(); out.sections = await sections(); await act('Put back: The harbor'); out.put = await names(); await api.sleep(1500);
          await saved(1); return out;
        """)
        self.assertEqual((out["hidden"], out["back"], out["deleted"]), (["The harbor", "Come along"], ["The harbor", "The lamp", "Come along"], ["The harbor", "Come along"]))
        self.assertIn("Hidden", out["hiddenNote"])
        self.assertEqual(out["last"][0], ["Come along"])
        self.assertEqual(out["last"][1], ["Hide scene", "Delete scene"])
        self.assertEqual(out["sections"][-1], "Not in the animation")
        self.assertEqual(out["put"], ["The harbor", "Come along"])
        self.assertEqual(self.stored("recut")["scenes"], [{"id": "lamp", "out": "deleted"}])

    def test_transitions(self):
        cut = {"modules/recut.json": record("scenes", {"id": "lamp", "transition": "push"}, {"id": "lamp~2", "trim": {"was": 4, "v": [2, 4]}, "transition": "fade"}, {"id": "walk", "transition": "iris"})}
        out = self.drive("""
          const out = {}, seen = () => api.frame('[...document.querySelectorAll("#stage > .mo-clip")].filter(c => !c.firstElementChild.hidden).map(c => [c.firstElementChild.dataset.id || "", c.getAttribute("style") || ""])');
          await seek(4.75); out.push = await seen(); await seek(5.2); out.done = await seen(); await seek(8.75); out.fade = await seen(); await seek(10.75); out.iris = await seen(); await seek(1); out.none = await seen(); out.total = await total();
          await scene(2); await click(q('#mo-props button[aria-label^="Transition"]'), 250); await click(named('[role^=menuitem]', 'Wipe'), 300); await seek(4.75); out.wipe = await seen(); await saved(1); return out;
        """, files=cut)
        styles = {name: " ".join(style for _, style in out[name]) for name in ("push", "fade", "iris", "wipe")}
        self.assertEqual({name: len(out[name]) for name in ("push", "done", "fade", "iris", "none")}, {"push": 2, "done": 1, "fade": 2, "iris": 2, "none": 1})
        self.assertIn("translateX(-50%)", styles["push"])
        self.assertIn("translateX(50%)", styles["push"])
        self.assertIn("opacity:0.5", styles["fade"])
        self.assertIn("circle(35.5%", styles["iris"])
        self.assertIn("inset(0 50% 0 0)", styles["wipe"])
        self.assertEqual((out["done"][0][1], out["total"]), ("", 15.5))

    def test_exports_text_and_sound_are_of_the_cut(self):
        cut = {"modules/recut.json": record("scenes", {"id": "walk", "after": ""}, {"id": "lamp", "out": "hidden"}), "modules/added.json": record("items", {**TITLE, "scene": "harbor", "text": "Added <b>words</b>"})}
        out = self.drive("""
          const out = { text: await api.frame('__motion.text()'), total: await total() }; await seek(6.5); // 1.5 s into Harbor: the added words are on
          out.picture = await api.frame('__motion.snapshot().then(img => decodeURIComponent(img.src).replace(/base64,[^"\\')]+/g, ""))');
          out.sound = await api.frame('__motion.score ? [__motion.score.end, Math.max(...__motion.score.events.map(e => e.t)) <= __motion.total] : null'); return out;
        """, files=cut)
        self.assertLess(out["text"].index("Come along"), out["text"].index("The harbor"))
        self.assertNotIn("The lamp", out["text"])
        self.assertIn("Added <b>words</b>", out["text"])
        self.assertIn("Added &lt;b&gt;words&lt;/b&gt;", out["picture"])
        self.assertEqual((out["total"], out["sound"]), (9.5, [9.5, True]))

    def test_the_scenes_away_never_catch_the_pointer(self):
        out = self.drive("""
          await seek(2.5); const word = '[...document.querySelectorAll("h1.line .mo-word")].pop()'; await on(word, 2); const marked = await api.frame('String(getSelection())'); await escape(); return marked;
        """)
        self.assertEqual(out, "Lights")

    def test_hermes_changes_the_scenes_under_a_cut(self):
        fewer = {**SCENES, "scenes": [scene for scene in reversed(SCENES["scenes"]) if scene["id"] != "lamp"]}
        cut = record("scenes", {"id": "harbor", "after": "lamp"}, {"id": "lamp", "out": "hidden"}, {"id": "lamp~2", "trim": {"was": 4, "v": [0, 2]}})
        out = self.drive("""
          const out = { before: await names(), items: (await list()).length }; await scene(1); await sceneAct('Move', 'Move later'); await film(); out.sections = await sections(); out.after = await names(); await saved(1); return out;
        """, files={"modules/scenes.json": json.dumps(fewer), "modules/recut.json": cut, "modules/added.json": record("items", TITLE)})
        self.assertEqual((out["before"], out["after"]), (["Come along", "The harbor"], ["The harbor", "Come along"]))
        self.assertEqual(out["sections"][-1], "Not in the animation")  # the text stood on the scene that is gone
        self.assertEqual({scene["id"] for scene in self.stored("recut")["scenes"]} & {"lamp", "lamp~2"}, {"lamp", "lamp~2"})  # it may come back

    def test_a_version_published_while_a_scene_is_dragged(self):
        out = self.drive("""
          const from = await mid('.mo-seg:nth-child(3)'); const s = await second();
          await api.pointer('mousePressed', from[0], from[1]); await api.pointer('mouseMoved', from[0] - s * 5, from[1], true); await api.pointer('mouseMoved', from[0] - s * 11, from[1], true);
          await api.top('fetch("/hook/publish").then(r => r.json())'); await api.sleep(1200); await api.pointer('mouseReleased', from[0] - s * 11, from[1]); await saved(1); await api.sleep(1500);
          return await names();
        """, publish={"modules/recut.json": record("scenes", {"id": "lamp", "name": {"was": "The lamp", "v": "Lantern"}})})
        self.assertEqual({scene["id"]: sorted(scene) for scene in self.stored("recut")["scenes"]}, {"lamp": ["id", "name"], "walk": ["after", "id"]})


class ItemsInTheBrowser(InTheBrowser):
    def test_a_text_added_typed_moved_and_sized(self):
        out = self.drive("""
          const out = {}; await seek(5); await click(named('.mo-pill button', 'Text'), 300); await api.type('Good evening'); await enter(); out.typed = await text('.mo-item');
          out.track = await api.frame('[...document.querySelectorAll(".mo-bit")].map(e => e.getAttribute("aria-label"))'); out.first = (await list())[0];
          await pull(await mid('.mo-item'), 60, -40); out.moved = (await list())[0]; await pull(await mid('.mo-handle.is-se'), -50, -20); out.sized = (await list())[0];
          await on(q('.mo-item'), 2); await api.type('Night'); await enter(); out.again = await text('.mo-item');
          await ctrl('z', 90); out.undone = await text('.mo-item'); await saved(1); await seek(3); out.away = await api.frame('document.querySelector(".mo-item").hidden'); return out;
        """)
        first, moved, sized = out["first"], out["moved"], out["sized"]
        self.assertEqual((out["typed"], out["again"], out["undone"], out["away"]), ("Good evening", "Night", "Good evening", True))
        self.assertEqual(out["track"], ["Good evening, 0:05.0–0:08.5"])
        self.assertEqual((first["id"], first["scene"], first["start"], first["dur"]), ("item-1", "lamp", 0.5, 3.5))
        self.assertNotIn("color", first)  # the film's look
        self.assertGreater(moved["x"], first["x"])
        self.assertLess(moved["y"], first["y"])
        self.assertLess(sized["w"], moved["w"])
        self.assertLess(sized["size"], moved["size"])
        self.assertEqual((sized["x"], sized["y"]), (moved["x"], moved["y"]))
        self.assertEqual(self.versions(), self.before + 1)

    def test_shapes_their_fields_and_their_time(self):
        out = self.drive("""
          const out = {}; await seek(1); await click(named('.mo-pill button', 'Shape'), 250); await click(named('[role^=menuitem]', 'Arrow'), 300); await bar('Properties'); out.sections = await sections();
          await pull(await mid('.mo-handle.is-end'), -30, -60); out.arrow = (await list())[0]; await field('Width', '20'); await field('Starts at', '2'); out.set = (await list())[0];
          await act('Duplicate'); await act('Send to back'); out.order = (await list()).map(i => [i.id, i.z]);
          const s = await second(); await pull(await mid('.mo-bit[data-item="item-1"]'), s * 4, 0); out.later = (await list())[0];
          const g = await box(q('.mo-bit[data-item="item-1"] .grip:not(.at-start)')); await pull([g[0] + 3, g[1] + 8], -s, 0); out.shorter = (await list())[0].dur;
          await click(q('.mo-bit[data-item="item-2"]'), 300); await act('Delete'); out.deleted = (await list()).length; await ctrl('z', 90); out.back = (await list()).length;
          await click(q('.mo-bit[data-item="item-1"]'), 300); await click(q('#mo-props input[type=checkbox]'), 300); out.locked = await sections(); const before = (await list())[0]; await pull(await mid('.mo-bit[data-item="item-1"]'), s, 0); out.still = JSON.stringify((await list())[0]) === JSON.stringify(before);
          await saved(1); return out;
        """)
        self.assertEqual(out["sections"], ["Arrow", "Place", "Timing"])
        self.assertLess(out["arrow"]["h"], 0)
        self.assertEqual((out["arrow"]["x"], out["set"]["w"], out["set"]["scene"], out["set"]["start"]), (35, 20, "harbor", 2))
        self.assertEqual(out["order"], [["item-1", 1], ["item-2", 0]])
        self.assertEqual((out["later"]["scene"], out["later"]["start"]), ("lamp", 1.5))
        self.assertAlmostEqual(out["shorter"], 2, places=1)
        self.assertEqual((out["deleted"], out["back"], out["locked"], out["still"]), (1, 2, ["Arrow"], True))

    def test_an_item_stays_in_reach_and_its_words_whole(self):
        out = self.drive("""
          const out = {}; await seek(6); await on(q('.mo-item')); await bar('Properties'); await field('X', '500'); out.right = [(await list())[0].x, await api.frame(q('#mo-props input[aria-label=X]') + '.value')];
          await field('X', '-500'); out.left = (await list())[0].x; await field('Y', '300'); out.low = (await list())[0].y; await field('X', '20'); await field('Y', '40'); await field('Width', '5');
          out.lines = await api.frame('(() => { const words = document.createRange(), node = document.querySelector(".mo-item"); words.selectNodeContents(node); return [new Set([...words.getClientRects()].map(r => Math.round(r.top))).size, node.scrollWidth <= node.clientWidth + 1] })()'); return out;
        """, files={"modules/added.json": record("items", {**TITLE, "text": "Second label", "w": 60})})
        self.assertEqual((out["right"], out["left"], out["low"]), ([98, "98%"], -58, 98))
        self.assertEqual(out["lines"], [2, True])  # a line for each word, none cut in two

    def test_hermes_takes_out_the_scene_of_the_picked_item(self):
        fewer = {**SCENES, "scenes": [scene for scene in SCENES["scenes"] if scene["id"] != "lamp"]}
        out = self.drive("""
          await api.sleep(300);
          return [await sections(), await api.top('JSON.stringify(window.__ops)') + await api.frame('(document.querySelector(".kit-toast") || {}).textContent || ""')];
        """, files={"modules/added.json": record("items", TITLE), "modules/scenes.json": json.dumps(fewer)}, hot=quote(json.dumps(
            {"at": "@t=6 @scene=lamp:1.5", "playing": False, "loop": False, "speed": 1, "card": True, "picked": {"scene": None, "place": None, "item": "item-1"}})))
        self.assertEqual(out[0][-1], "Not in the animation")
        self.assertIn("Hermes took out the scene of", out[1])

    def test_marks_close_together_and_titles_of_moved_moments(self):
        out = self.drive("""
          await api.frame('__motion.host("pins", [{ n: 1, id: "a", label: "The lamp · 0:06", selector: "@t=6.00 @scene=lamp:1.50 @xy=10%,10%" }, { n: 2, id: "b", selector: "@t=6.10 @scene=lamp:1.60" }, { n: 3, id: "c", selector: "@t=13.50 @scene=walk:5.00" }, { n: 4, id: "d", selector: "@t=13.40 @scene=walk:4.90" }, { n: 5, id: "e", selector: "@t=1.00 @scene=gone:1.00" }])');
          const marks = await api.frame('[...document.querySelectorAll(".mo-pin")].map(p => p.getBoundingClientRect()).map(b => [b.left, b.right, b.top]).sort((a, b) => a[0] - b[0])'), foot = await box(q('.mo-segs')), head = await box(q('.mo-head b'));
          await scene(2); await sceneAct('Move', 'Move earlier'); return { marks, foot: foot[1] + foot[3], wide: await api.frame('innerWidth'), said: await api.top('window.__events.filter(e => e.event === "pinLabels").pop().detail') };
        """)
        self.assertTrue(all(b[0] >= a[1] for a, b in zip(out["marks"], out["marks"][1:])), out)
        self.assertLessEqual(out["marks"][-1][1], out["wide"])
        self.assertGreaterEqual(out["marks"][0][2], out["foot"])  # under the blocks: never over the playhead's time
        self.assertEqual(out["said"], {"a": "The lamp · 0:01", "b": "0:01", "c": "0:13", "d": "0:13"})

    def test_an_item_goes_along_with_its_scene(self):
        out = self.drive("""
          const out = {}, bit = () => api.frame('document.querySelector(".mo-bit").getAttribute("aria-label")'); out.first = await bit();
          await scene(2); await sceneAct('Move', 'Move earlier'); out.moved = await bit(); await sceneAct('Hide scene'); out.lost = await api.frame('document.querySelectorAll(".mo-bit").length');
          await film(); await seek(1); await act('Put back: Hello'); out.back = [await bit(), (await list())[0].scene]; await saved(1); return out;
        """, files={"modules/added.json": record("items", TITLE)})
        self.assertEqual(out, {"first": "Hello, 0:05.5–0:07.5", "moved": "Hello, 0:01.0–0:03.0", "lost": 0, "back": ["Hello, 0:01.0–0:03.0", "harbor"]})

    def test_what_anyone_may_have_written_is_only_text(self):
        bad = {**TITLE, "id": "item-2", "text": "<img src=x onerror=alert(1)>", "color": "red;position:fixed", "background": "url(//x)", "size": "9px;top:0", "weight": "x", "x": None}
        odd = [None, 5, {"id": "item-3"}, {"id": "../x", "kind": "text"}, {"id": "item-4", "kind": "script"}, {**TITLE, "id": "item-2", "text": "twice"}]
        out = self.drive("""
          await seek(6); return await api.frame('[...document.querySelectorAll(".mo-item")].map(e => [e.textContent, e.childElementCount, getComputedStyle(e).position, e.getAttribute("style").includes("url") || e.getAttribute("style").includes("fixed")])');
        """, files={"modules/added.json": json.dumps({"v": 1, "items": [TITLE, bad, *odd]})})
        self.assertEqual(sorted(out), [["<img src=x onerror=alert(1)>", 0, "absolute", False], ["Hello", 0, "absolute", False]])

    def test_a_film_of_one_script_takes_items_too(self):
        out = self.drive("""
          const out = {}; await seek(1); out.pill = await api.frame('[...document.querySelectorAll(".mo-pill button")].filter(b => b.offsetParent).map(b => b.getAttribute("aria-label"))');
          await click(named('.mo-pill button', 'Text'), 300); await api.type('Over it'); await enter(); out.item = (await list())[0]; out.text = await api.frame('__motion.text()'); out.color = await api.frame('getComputedStyle(document.querySelector(".mo-item")).color'); await saved(1); return out;
        """, only={**edit.SCRIPT_FILM, "modules/script.js": edit.SCRIPT_FILM["modules/script.js"].replace("duration: 4", "duration: 4, background: '#10202c'")})
        self.assertNotIn("Split the scene here", out["pill"])
        self.assertEqual((out["item"]["start"], out["item"]["dur"], out["item"].get("scene")), (1, 3, None))
        self.assertIn("Over it", out["text"])
        self.assertEqual(out["color"], "rgb(255, 255, 255)")  # read on this film's own background

    def test_a_narrow_page(self):
        out = self.drive("""
          const out = {}; await seek(1); await click(named('.mo-pill button', 'Text'), 300); await api.type('Hi'); await enter(); await bar('Properties'); await api.sleep(300);
          out.wide = await api.frame('document.documentElement.scrollWidth <= innerWidth'); out.pill = await api.frame('[...document.querySelectorAll(".mo-pill button")].every(b => !b.offsetParent || (b.getBoundingClientRect().left >= 0 && b.getBoundingClientRect().right <= innerWidth))');
          out.sections = await sections(); await saved(1); return out;
        """, size=(420, 800))
        self.assertEqual(out, {"wide": True, "pill": True, "sections": ["Text", "Place", "Timing"]})


class AddedAtThePlayhead(InTheBrowser):
    """What a person adds is on the picture at that moment, wherever between two frames the playhead stands."""
    SHOWN = "const shown = () => api.frame('[...document.querySelectorAll(\".mo-item\")].pop().hidden === false');"
    # as made; the lamp twice as long, eased, from its 1.5th second on
    CUTS = (None, {"id": "lamp", "trim": {"was": 4, "v": [1.5, 4]}, "dur": {"was": 4, "v": 8}, "motion": {"was": None, "v": {"ease": 100}}})

    def test_text_and_paste(self):
        for cut in self.CUTS:
            with self.subTest(cut):
                out = self.drive(self.SHOWN + """
                  const out = []; await click(q('.mo-bit')); await ctrl('c', 67);
                  for (const moment of [2.13942, 5.13942, 6.00061, 7.77777, '__motion.total']) {
                    await escape(); await escape(); await api.frame('__motion.seek(' + moment + ')'); await ctrl('v', 86); await api.sleep(200); out.push(await shown());
                    await escape(); await escape(); await click(named('.mo-pill button', 'Text'), 300); out.push(await shown());
                  }
                  return out.concat((await list()).length);
                """, files={"modules/added.json": record("items", {**TITLE, "kind": "rectangle", "dur": 0.1, "w": 10, "h": 10}), **({"modules/recut.json": record("scenes", cut)} if cut else {})})
                self.assertEqual(out, [True] * 10 + [11])

    def test_a_text_ends_with_its_scene_and_a_stretched_one_with_the_film(self):
        out = self.drive(self.SHOWN + """
          const out = {}, go = moment => api.frame('__motion.seek(' + moment + ')'); await go(2.13942); await click(named('.mo-pill button', 'Text'), 300); await escape();
          const end = '__motion.timeline[0].pdur'; await go(end + ' - 0.0005'); out.last = await shown(); await go(end); out.next = await shown();
          await click(q('.mo-bit')); await props('Properties'); await field('Ends at', '999'); await go('__motion.total'); out.film = await shown(); return out;
        """)
        self.assertEqual(out, {"last": True, "next": False, "film": True})

    def test_a_text_out_of_its_time_keeps_its_layout(self):
        """Laid out anew each time it shows, a very long one stops the page for seconds."""
        out = self.drive("""
          await seek(6); await seek(1); const away = await api.frame('(() => { const node = document.querySelector(".mo-item"); return [node.hidden, node.checkVisibility({ visibilityProperty: true }), node.offsetHeight > 0] })()');
          return away;
        """, files={"modules/added.json": record("items", TITLE)})
        self.assertEqual(out, [True, False, True])


class TypedAndGone(InTheBrowser):
    """What is typed in a field that gives its value as it is left."""
    TYPE = """const into = async (where, value) => { await click(where); await ctrl('a', 65); await api.type(value) }, input = label => q('#mo-props input[aria-label="' + label + '"]');"""

    def test_a_window_gone_before_it_heard_the_last_message_has_them_already(self):
        searched = self.drive(self.TYPE + """
          const gone = async () => { await api.sleep(400); await api.top('port.onmessage = null; location.reload()'); await api.sleep(3500) };
          const item = async () => { await click(q('.mo-bit')); await props('Properties') };
          await scene(2); await into(q('#mo-props .dc-aboutname input'), 'Lantern'); await gone();
          await scene(2); await into(input('Length'), '5'); await gone();
          for (const [label, value] of [['X', '7'], ['Size', '50'], ['Opacity', '40'], ['Starts at', '6.5'], ['Ends at', '8']]) { await item(); await into(input(label), value); await gone() }
          await item(); await click(q('#mo-props .dc-colorbtn')); await click(named('.dc-pop [role=tab]', 'Custom')); await into(q('.dc-pop .kit-cp-hex'), '#123456'); await gone();
          await seek(6.6); await on(q('.mo-item'), 2); await ctrl('a', 65); await api.type('Typed'); await gone();
          await seek(1); await on(q('.mo-clip h1, .mo-clip h2'), 1); await props('Properties'); await into(input('Size'), '77'); await gone();
          const find = async () => { await scene(1); await ctrl('f', 70) }; await find(); await api.type('harb'); await gone(); await find(); return await api.frame('document.querySelector(".dc-find input").value');
        """, files={"modules/added.json": record("items", {**TITLE, "hug": 1})}, logs=False)
        self.assertEqual(searched, "harb")
        lamp = self.stored("recut")["scenes"][0]
        self.assertEqual((lamp["name"]["v"], lamp["dur"]["v"]), ("Lantern", 5))
        item = self.stored("added")["items"][0]
        self.assertEqual((item["size"], item["opacity"], item["dur"], item["color"].lower(), item["text"]), (50, 40, 1.5, "#123456", "Typed"))
        self.assertEqual(self.stored("retouched")["layers"][0]["px"]["v"], 77)

    def test_a_value_tried_out_changes_nothing_until_the_field_is_left(self):
        out = self.drive(self.TYPE + """
          const now = () => api.frame('JSON.stringify([__motion.records(), __motion.t, __motion.total, document.querySelector(".mo-item").getAttribute("style")])'), value = () => api.frame('document.activeElement.value');
          const out = {}; await click(q('.mo-bit')); await props('Properties'); await seek(6); const before = await now();
          await api.frame('window.drawn = 0; new MutationObserver(all => { drawn += all.length }).observe(document.querySelector(".mo-tl"), { childList: true, subtree: true })');
          await into(input('Size'), '50'); await api.sleep(900); out.same = before === await now(); out.drawn = await api.frame('drawn'); out.shown = await value();
          await enter(); out.size = (await list())[0].size; await api.frame('document.activeElement.blur()'); await ctrl('z', 90); out.undone = before === await now();
          await into(input('Ends at'), '-'); await api.sleep(900); out.unfinished = await value(); await enter(); out.back = await value(); return out;
        """, files={"modules/added.json": record("items", {**TITLE, "hug": 1})})
        self.assertEqual(out, {"same": True, "drawn": 0, "shown": "50", "size": 50, "undone": True, "unfinished": "-", "back": out["back"]})
        self.assertRegex(out["back"], r"^\d")


class VeryLongTexts(InTheBrowser):
    """250,000 characters in one text node take the browser some 10 seconds to lay out, each time."""

    def test_its_words_stand_in_short_nodes_also_once_typed(self):
        long = "some  words\n" * 1500 + "end"
        out = self.drive("""
          const nodes = () => api.frame('(node => [node.childNodes.length, node.textContent])(document.querySelector(".mo-item"))'), out = []; await seek(6); out.push(await nodes());
          const top = await box(q('.mo-item')); await api.mouse(top[0] + top[2] / 5, top[1] + 120, 2); await api.sleep(300); await api.frame('getSelection().collapseToEnd()'); await api.type('!'); await enter(); return out.concat([await nodes()], (await list())[0].text);
        """, files={"modules/added.json": record("items", {**TITLE, "text": long, "size": 12})})
        self.assertTrue(8 <= out[0][0] <= 10 and 8 <= out[1][0] <= 10, (out[0][0], out[1][0]))
        self.assertEqual([out[0][1], out[1][1], out[2]], [long, long + "!", long + "!"])

    def test_a_picture_takes_only_the_words_on_it(self):
        pictures = []
        for count in (300, 6000):  # both run far out of the picture
            pictures.append(self.drive("""
              await seek(6); await api.sleep(2500);
              return await api.frame(`(async () => { const canvas = document.createElement('canvas'); canvas.width = 480; canvas.height = 270; await __motion.drawFrame(6, canvas, true);
                return [canvas.toDataURL('image/png'), new XMLSerializer().serializeToString(__motion.stageCopy()).length] })()`);
            """, files={"modules/added.json": record("items", {**TITLE, "text": "some words 😀 " * count, "background": "#204060"})}))
        self.assertEqual(pictures[0][0], pictures[1][0])
        self.assertLess(pictures[1][1] - pictures[0][1], 5000)


class CommentPlaces(InTheBrowser):
    """What the host is told of the comments' places (its list says "Its place is gone in this version" of the ones named)."""
    GONE = """const said = async () => (await api.top('JSON.parse(JSON.stringify(window.__events.filter(e => e.event === "pins-gone").map(e => e.detail)))')).pop() || [];
      const post = (event, detail) => api.top('window.__post(' + JSON.stringify(event) + ', ' + JSON.stringify(detail) + ')');
      const asked = async () => (await api.top('JSON.stringify(window.__events.filter(e => e.event === "comment").map(e => e.detail))').then(JSON.parse)).pop().selector;"""

    def test_a_place_is_gone_only_when_it_is(self):
        out = self.drive(self.GONE + """
          const out = {}, shown = async selector => { await post('flash', { selector }); await api.sleep(300); return [await at(), await api.frame('__motion.range')] };
          const pins = [["moment", "@t=5.00"], ["scene", "@t=5.00 @scene=lamp:0.50"], ["stretch", "@t=3.00-6.00 @scene=harbor:3.00-lamp:1.50"], ["point", "@t=5.00 @scene=lamp:0.50 @xy=10%,10%"], ["never", "@t=9.50 @scene=gone:1.00"]].map(([id, selector], i) => ({ id, n: i + 1, selector }));
          await post('pins', pins); await api.sleep(8000); out.first = await said(); out.shown = [await shown(pins[1].selector), await shown(pins[2].selector)];
          await api.frame('__motion.saveRecords({ recut: { v: 1, scenes: [{ id: "lamp", out: "deleted" }] } })'); await api.sleep(8000); out.deleted = await said();
          await scene(1); await ctrl('z', 90); await api.sleep(1500); out.undone = await said();
          await api.top('location.reload()'); await api.sleep(3500); await post('pins', pins); await api.sleep(8000); out.again = await said(); return out;
        """)
        self.assertEqual(out, {"first": ["never"], "shown": [[5, None], [3, [3, 6]]], "deleted": ["scene", "point", "never"], "undone": ["never"], "again": ["never"]})

    def test_a_comment_on_an_added_item_goes_along_with_it(self):
        out = self.drive(self.GONE + """
          const out = {}, pin = () => api.frame('(e => e && [e.style.left, e.style.top].map(parseFloat).map(Math.round))(document.querySelector(".mo-spin"))');
          await seek(6); await on(q('.mo-item')); await click(named('.mo-tools button', 'Comment on this')); const selector = await asked(); await escape();
          await post('pins', [{ id: 'item', n: 1, selector }]); await api.sleep(600); const first = await pin(), middle = await box(q('.mo-item')), stage = await box(q('#mo-view'));
          out.middle = Math.abs(first[0] - (middle[0] + middle[2] / 2 - stage[0])) < 2 && Math.abs(first[1] - (middle[1] + middle[3] / 2 - stage[1])) < 2;
          await click(q('.mo-bit')); await props('Properties'); await field('Y', '10'); out.up = (await pin())[1] < first[1] - 50; await field('Starts at', '1'); await seek(3); await post('flash', { selector }); await api.sleep(300); out.moved = [await at(), !!await pin()];
          await click(q('.mo-bit')); await escape(); await click(q('.mo-bit')); await api.key('Delete', 'Delete', 46); await api.sleep(8000); out.gone = await said();
          await click(named('.mo-pill button', 'Text'), 300); await escape(); await api.sleep(1000); out.another = [(await list()).map(i => i.id), await said()]; return out;
        """, files={"modules/added.json": record("items", TITLE)})
        self.assertEqual(out, {"middle": True, "up": True, "moved": [1.5, True], "gone": ["item"], "another": [["item-2"], ["item"]]})


class NothingStoredIsCut(InTheBrowser):
    """Review 19: what is edited starts from what is stored, all of it."""

    def test_a_long_text_keeps_its_words_and_its_lines(self):
        long = "First line.\nSecond  line. " + "word " * 150 + "LAST lamp"
        out = self.drive("""
          const out = {}, item = async n => (await list())[n].text, end = async words => { await api.frame('getSelection().collapseToEnd()'); await api.type(words) };
          await seek(6); await on(q('.mo-item'), 2); await end('!'); out.typed = await item(0); await enter(); out.shown = await text('.mo-item'); out.label = await text('.mo-bit');
          await ctrl('f', 70); await api.type('LAST lamp'); await api.sleep(500); await ctrl('h', 72); await api.type('END'); await click(named('.dc-find button', 'Replace all'), 900); out.replaced = await item(0); return out;
        """, files={"modules/added.json": record("items", {**TITLE, "text": long, "size": 12})})
        self.assertEqual(out, {"typed": long + "!", "shown": long + "!", "label": long[:79] + "…", "replaced": long.replace("LAST lamp", "END") + "!"})

    def test_every_stored_item_shows_and_no_more_can_be_added(self):
        out = self.drive("""
          const out = {}, count = () => api.frame('document.querySelectorAll(".mo-item").length');
          await seek(6); out.stored = await count(); await click(named('.mo-pill button', 'Text'), 400); out.said = await api.top('JSON.stringify(window.__ops.filter(o => o.op === "notify").map(o => o.args))') + await api.frame('[...document.querySelectorAll(".kit-toast")].map(e => e.textContent).join()'); out.added = (await list()).length;
          await on(q('.mo-item:last-child')); await ctrl('d', 68); out.doubled = (await list()).length; return out;
        """, files={"modules/added.json": record("items", *[{**TITLE, "id": f"item-{n}", "text": f"t{n}", "size": 20, "x": n % 10 * 9, "y": n // 10 * 8, "w": 8} for n in range(1, 102)])})
        self.assertEqual({key: out[key] for key in ("stored", "added", "doubled")}, {"stored": 101, "added": 101, "doubled": 101})
        self.assertIn("100", out["said"])

    def test_a_long_scene_name_is_typed_over_whole(self):
        long = "The lamp on the far side of the old pier, seen from the water at dusk"
        out = self.drive("""
          const name = '#mo-props .dc-aboutname input', end = async words => { await api.frame(q(name) + '.setSelectionRange(999, 999)'); await api.type(words); await enter(); await api.sleep(500) };
          await scene(2); await click(q(name)); const was = await api.frame(q(name) + '.value'); await end(' again'); const now = (await cuts())[0].name.v; await click(q(name)); await end('!'); return [was, now, (await cuts())[0].name.v];
        """, files={"modules/scenes.json": json.dumps({**SCENES, "scenes": [{**s, "name": long} if s["id"] == "lamp" else s for s in SCENES["scenes"]]})})
        self.assertEqual(out, [long, long + " again", long + " again!"])

    def test_a_film_of_an_odd_size_opens(self):
        for size in ("width: 1280.5, height: 720.5", "get width() { return innerWidth && document.getElementById('stage').offsetHeight }, get height() { return document.getElementById('stage').offsetWidth }"):
            film = {**edit.SCRIPT_FILM, "modules/script.js": edit.SCRIPT_FILM["modules/script.js"].replace("duration: 4", "duration: 4, " + size)}
            with self.subTest(size):
                self.assertGreater(self.drive("return [await total(), await api.frame('__motion.playing')]", only=film)[0], 3)


class EarlierDefects(InTheBrowser):
    def test_a_headline_broken_by_br_is_one_line_of_words(self):
        scene = """kit.scene('lamp', { init(kit) { kit.stage.append(kit.h('<h1 class="two">Harbor<br>Lights</h1>')) }, render() {} });"""
        out = self.drive("""
          const out = {}; await seek(6); out.text = await api.frame('__motion.text()'); await on(q('h1.two'), 2); await ctrl('a', 65); await api.type('Quiet harbor'); await enter(); await api.sleep(600);
          out.typed = await text('h1.two'); await saved(1); return out;
        """, files={"modules/scene-lamp.js": scene})
        self.assertIn("Harbor Lights", out["text"])
        self.assertEqual((out["typed"], self.stored("retyped")["lines"][0]["was"]), ("Quiet harbor", "Harbor Lights"))

    def test_the_card_picture_never_moves_the_film(self):
        out = self.drive("""
          await api.top('fetch("/hook/publish").then(r => r.json())'); await api.go(await api.top('location.href'), 800); // a version without its picture
          await api.frame(`{ const drawn = HTMLCanvasElement.prototype.toDataURL; HTMLCanvasElement.prototype.toDataURL = function (type) { if (type === "image/png" && this.width === 640) { window.pictured = true; __motion.seek(5); } return drawn.apply(this, arguments); }; }`);
          await api.sleep(4000); return await api.frame('[window.pictured, __motion.t]');
        """, publish={"modules/shared.js": "// newer"})
        self.assertEqual(out, [True, 5])

    def test_the_host_leaving_full_screen_ends_presenting(self):
        out = self.drive("""
          const shown = () => api.frame('!!document.querySelector(".mo-tl").offsetParent'); await bar('Present'); const during = await shown();
          await api.top('window.__post("present-exit", {})'); await api.sleep(400); return [during, await shown()];
        """)
        self.assertEqual(out, [False, True])

    def test_nothing_moves_a_film_being_exported(self):
        out = self.drive("""
          await seek(2); return await api.frame(`(async () => { const moments = []; kit.download = () => {}; const seen = CanvasRenderingContext2D.prototype.drawImage;
            CanvasRenderingContext2D.prototype.drawImage = function () { __motion.seek(9); __motion.play(); moments.push(__motion.t, __motion.playing); return seen.apply(this, arguments); };
            await __motion.exportPng(); CanvasRenderingContext2D.prototype.drawImage = seen; return [moments.length > 0, [...new Set(moments)], __motion.t]; })()`);
        """)
        self.assertEqual(out, [True, [2, False], 2])


if __name__ == "__main__":
    unittest.main()
