"""The design canvas's pure rules (types/design/design-logic.js), run in node: a resize by a handle (Shift, Alt),
align and distribute, where a dragged flow element lands, the markup each tool makes, the next artboard's name,
and the undo steps handed over to a new version (packed, then rebased so an undo never takes back its change)."""

import json
import shutil
import subprocess
import unittest
from pathlib import Path

LOGIC = Path(__file__).resolve().parent.parent / "plugin" / "hermes_artifacts" / "types" / "design" / "design-logic.js"
NODE = shutil.which("node")
RUN = r"""
global.window = {};
eval(require('fs').readFileSync(process.argv[1], 'utf8'));
const L = window.designLogic, calls = JSON.parse(require('fs').readFileSync(0, 'utf8'));
console.log(JSON.stringify(calls.map(([fn, ...args]) => L[fn](...args))));
"""


def run(*calls):
    out = subprocess.run([NODE, "-e", RUN, str(LOGIC)], input=json.dumps(calls), capture_output=True, text=True, encoding="utf-8", check=True)
    return json.loads(out.stdout)


BOX = {"x": 10, "y": 20, "w": 100, "h": 50}


@unittest.skipUnless(NODE, "node is not installed")
class DesignLogicTests(unittest.TestCase):
    def test_a_handle_resizes_from_its_side_shift_keeps_the_ratio_alt_grows_from_the_centre(self):
        corner, left, ratio, centre, tiny = run(["resizeBox", BOX, "se", 20, 10, False, False], ["resizeBox", BOX, "w", 30, 0, False, False],
                                                ["resizeBox", BOX, "e", 100, 0, True, False], ["resizeBox", BOX, "e", 10, 0, False, True],
                                                ["resizeBox", BOX, "nw", 500, 500, False, False])
        self.assertEqual(corner, {"x": 10, "y": 20, "w": 120, "h": 60})
        self.assertEqual(left, {"x": 40, "y": 20, "w": 70, "h": 50})
        self.assertEqual(ratio, {"x": 10, "y": -5, "w": 200, "h": 100})  # a side handle: the other side follows, centred
        self.assertEqual(centre, {"x": 0, "y": 20, "w": 120, "h": 50})
        self.assertEqual((tiny["w"], tiny["h"]), (1, 1))

    def test_a_turned_shape_keeps_a_strip_of_itself_in_the_artboard(self):
        half = 0.7071
        off = {"x": -30, "y": -30, "w": 200, "h": 40, "turn": {"a": half, "b": -half, "c": half, "d": half}}  # its bounding box reaches the artboard, the bar passes its corner by
        seen, back = run(["shapeInSight", {**off, "x": 300, "y": 300}, 600, 600], ["shapeInSight", off, 600, 600])
        self.assertEqual(seen, {"dx": 0, "dy": 0})
        near_edge = half * 20  # from the bar's middle to its side, on each axis
        self.assertAlmostEqual(off["x"] + back["dx"] + near_edge, 8, delta=1.1, msg=back)
        self.assertAlmostEqual(off["y"] + back["dy"] + near_edge, 8, delta=1.1, msg=back)

    def test_a_turned_element_is_sized_along_its_own_axes_its_opposite_edge_still(self):
        quarter, tilt = {"a": 0, "b": 1, "c": -1, "d": 0}, {"a": 0.8, "b": 0.6, "c": -0.6, "d": 0.8}
        self.assertEqual(run(["turnOf", "none"], ["turnOf", "matrix(1, 0, 0, 1, 30, 4)"], ["turnOf", "matrix(0, 1, -1, 0, 0, 0)"], ["turnOf", "matrix3d(1)"]),
                         [None, None, quarter, None])
        size = {"w": 200, "h": 100}
        for turn, handle, dx, dy in ((quarter, "e", 0, 40), (tilt, "e", 80, 60), (tilt, "nw", 30, -50), (tilt, "s", 5, 45)):
            box = run(["turnedResize", size, turn, handle, dx, dy, False, False])[0]
            shift = run(["turnedShift", size, box, turn])[0]
            # the corner opposite the handle, from the middle, before and after
            ax, ay = (0.5 if "w" in handle else -0.5), (0.5 if "n" in handle else -0.5)
            at = lambda w, h: (turn["a"] * ax * w + turn["c"] * ay * h, turn["b"] * ax * w + turn["d"] * ay * h)
            before, after = at(200, 100), at(box["w"], box["h"])
            mid = shift["dx"] + (box["w"] - 200) / 2, shift["dy"] + (box["h"] - 100) / 2
            self.assertAlmostEqual(before[0], after[0] + mid[0], delta=1, msg=(handle, box, shift))
            self.assertAlmostEqual(before[1], after[1] + mid[1], delta=1, msg=(handle, box, shift))
        self.assertEqual(run(["turnedResize", size, quarter, "e", 0, 40, False, False])[0], {"x": 0, "y": 0, "w": 240, "h": 100})
        self.assertEqual(run(["turnedHandle", size, quarter, 1, 0])[0], {"x": 0, "y": 100, "cursor": "ns-resize"})

    def test_align_to_each_other_or_the_parent_and_distribute_equal_gaps(self):
        boxes = [{"x": 0, "y": 0, "w": 10, "h": 10}, {"x": 50, "y": 30, "w": 20, "h": 10}, {"x": 20, "y": 5, "w": 10, "h": 40}]
        right, middle, in_parent, spread, two = run(["alignBoxes", boxes, "right"], ["alignBoxes", boxes, "vcenter"],
                                                    ["alignBoxes", boxes[:1], "hcenter", {"x": 0, "y": 0, "w": 100, "h": 100}],
                                                    ["distributeBoxes", boxes, "x"], ["distributeBoxes", boxes[:2], "x"])
        self.assertEqual([b["x"] for b in right], [60, 50, 60])
        self.assertEqual([b["y"] for b in middle], [18, 18, 3])
        self.assertEqual(in_parent[0]["x"], 45)
        self.assertEqual([b["x"] for b in spread], [0, 50, 25])  # gaps of 15 between 0-10, 25-35, 50-70
        self.assertEqual(two, boxes[:2])

    def test_a_dragged_flow_element_goes_before_the_first_sibling_past_its_middle(self):
        row = [{"x": 0, "y": 0, "w": 100, "h": 20}, {"x": 100, "y": 0, "w": 100, "h": 20}, {"x": 200, "y": 0, "w": 100, "h": 20}]
        self.assertEqual(run(["insertIndex", row, 10, 5, "x"], ["insertIndex", row, 160, 5, "x"], ["insertIndex", row, 290, 5, "x"],
                             ["insertIndex", row, 290, 5, "y"]), [0, 2, 3, 0])

    def test_a_drag_keeps_a_grabbable_part_of_each_element_in_the_artboard(self):
        # R5-1: released below the artboard or over the Properties card, an element was saved out of sight
        far, near, tiny = {"x": 700, "y": 200, "w": 100, "h": 50}, {"x": 10, "y": 20, "w": 100, "h": 50}, {"x": 50, "y": 50, "w": 4, "h": 4}
        out = {"x": 1500, "y": 20, "w": 100, "h": 50}
        drag = lambda boxes, dx, dy: ["clampDrag", boxes, dx, dy, 1280, 720]
        self.assertEqual(run(drag([far], 30.4, -20), drag([far], 5000, 5000), drag([far], -5000, -5000), drag([far, near], -5000, 0),
                             drag([tiny], -5000, 5000), drag([out], 300, 0), drag([out], -300, 0)),
                         [{"dx": 30, "dy": -20}, {"dx": 572, "dy": 512}, {"dx": -792, "dy": -242}, {"dx": -102, "dy": 0},
                          {"dx": -50, "dy": 666}, {"dx": 0, "dy": 0}, {"dx": -300, "dy": 0}])

    def test_an_element_sized_smaller_keeps_a_grabbable_part_in_the_artboard(self):
        left, right = {"x": -392, "y": 200, "w": 400, "h": 120}, {"x": 1272, "y": 200, "w": 400, "h": 120}
        gone, inside = {"x": -500, "y": 200, "w": 400, "h": 120}, {"x": 100, "y": 100, "w": 400, "h": 120}
        kept = lambda was, **now: ["keepInSight", was, {**was, **now}, 1280, 720]
        self.assertEqual(run(kept(left, w=50), kept(right, x=1622, w=50), kept(left, w=4), kept(gone, w=50), kept(inside, w=1), kept(left, w=900)),
                         [{"dx": 350, "dy": 0}, {"dx": -350, "dy": 0}, {"dx": 392, "dy": 0}, {"dx": 350, "dy": 0}, {"dx": 0, "dy": 0}, {"dx": 0, "dy": 0}])

    def test_a_scaled_element_stays_large_enough_to_grab(self):
        self.assertEqual(run(["scaledSize", 300, 0.5], ["scaledSize", 300, 0.01], ["scaledSize", 2, 0.5]), [150, 8, 2])

    def test_a_typed_length_in_px_is_measured_an_expression_is_not(self):
        self.assertEqual(run(["lengthPx", "-900px", 400, 20], ["lengthPx", "10%", 400, 20], ["lengthPx", "2em", 400, 20], ["lengthPx", "2rem", 400, 20],
                             ["lengthPx", "calc(1px + 2px)", 400, 20], ["lengthPx", "auto", 400, 20], ["lengthPx", "", 400, 20]),
                         [-900, 40, 40, 32, None, None, None])

    def test_tools_make_the_reference_markup_placed_in_the_artboard(self):
        text, rect, oval, pen, braces = run(["toolMarkup", "text", {"x": 5, "y": 6}, {"text": "Your text here"}],
                                            ["toolMarkup", "rect", {"x": 1, "y": 2, "w": 30, "h": 40}],
                                            ["toolMarkup", "oval", {"x": 1, "y": 2, "w": 30, "h": 40}],
                                            ["toolMarkup", "pen", {}, {"points": [[10, 10], [10.5, 10.5], [40, 30]], "width": 4, "dash": "dashed", "color": "red"}],
                                            ["toolMarkup", "text", {"x": 0, "y": 0}, {"text": "{{x}} <b>"}])
        self.assertEqual(text, '<div style="font-size: 16px; line-height: 1; position: absolute; left: 5px; top: 6px">Your text here</div>')
        self.assertIn("width: 30px; height: 40px; background-color: #c2c2c2; border-radius: 8px; position: absolute; left: 1px; top: 2px", rect)
        self.assertIn("border-radius: 50%", oval)
        self.assertIn('stroke="#e5484d" stroke-width="4"', pen)
        self.assertIn('stroke-dasharray="12 8"', pen)
        self.assertIn('d="M6 6L36 26"', pen)  # the near point dropped, moved by the box's corner
        self.assertNotIn("{{", braces)
        self.assertIn("&lt;b&gt;", braces)
        for kind in ("table", "section", "line", "arrow"):
            self.assertTrue(run(["toolMarkup", kind, {"x": 0, "y": 0, "w": 50, "h": 50, "x2": 40, "y2": 0}])[0].startswith("<"), kind)

    def test_new_artboards_take_the_lowest_free_number(self):
        self.assertEqual(run(["nextTitle", ["Artboard 1", "Artboard 3", "Main"], "Artboard"], ["nextTitle", [], "Rajzlap"]),
                         ["Artboard 2", "Rajzlap 1"])

    def test_undo_steps_pack_their_texts_once_and_drop_the_oldest_to_fit(self):
        snap = {"files": {"a.dc.html": "A" * 50, "b.dc.html": "B"}, "canvas": "{}"}
        packed, small = run(["packHistory", [snap, snap, snap], [snap], 100000], ["packHistory", [snap, snap, snap], [], 160])
        self.assertEqual(len(packed["texts"]), 3)
        back = run(["unpackHistory", packed])[0]
        self.assertEqual(back["undos"], [snap] * 3)
        self.assertLess(len(small["undos"]), 3)

    def test_a_steps_selection_is_packed_and_goes_with_a_file_the_new_version_changed(self):
        step = {"files": {"a.dc.html": "A"}, "canvas": "{}", "sel": {"path": "a.dc.html", "tids": [2]}}
        saved = {"a.dc.html": run(["textHash", "A"])[0], "canvas.json": run(["textHash", "{}"])[0]}
        packed = run(["packHistory", [step], [], 100000])[0]
        self.assertEqual(run(["unpackHistory", packed])[0]["undos"], [step])
        same, changed = run(["rebaseHistory", [step], saved, {"a.dc.html": "A"}, "{}"], ["rebaseHistory", [step], saved, {"a.dc.html": "agent A"}, "{}"])
        self.assertEqual(same[0]["sel"], step["sel"])
        self.assertIsNone(changed[0]["sel"])

    def test_a_page_slow_to_start_says_ready_before_the_host_gives_it_up(self):
        self.assertEqual(run(["readyWait", 900], ["readyWait", 5000], ["readyWait", 9000]), [4000, 2000, 0])

    def test_a_rebase_takes_the_new_versions_changes_into_every_step(self):
        hashes = run(["textHash", "old A"], ["textHash", "B"], ["textHash", "{}"])
        saved = {"a.dc.html": hashes[0], "b.dc.html": hashes[1], "canvas.json": hashes[2]}
        steps = [{"files": {"a.dc.html": "my A", "b.dc.html": "B"}, "canvas": "{}"}]
        # the agent changed a, added c; b and the canvas as the page saved them: the step keeps its own b
        out = run(["rebaseHistory", steps, saved, {"a.dc.html": "agent A", "b.dc.html": "B", "c.dc.html": "C"}, "{}"])[0][0]
        self.assertEqual(out["files"], {"a.dc.html": "agent A", "b.dc.html": "B", "c.dc.html": "C"})
        gone = run(["rebaseHistory", steps, saved, {"b.dc.html": "B"}, "{\"x\":1}"])[0][0]
        self.assertEqual(gone, {"files": {"b.dc.html": "B"}, "canvas": "{\"x\":1}"})

    def test_a_field_keeps_its_unit_steps_its_number_and_passes_keywords_through(self):
        split, kw, typed, own, bare, word, up, down, none = run(
            ["splitUnit", "60px"], ["splitUnit", "normal"], ["fieldValue", "16", "px"], ["fieldValue", "2 REM", "px"], ["fieldValue", "1.1", ""],
            ["fieldValue", "var(--space-4)", "px"], ["stepValue", "16px", 1, "px"], ["stepValue", "1.1", -0.1, ""], ["stepValue", "auto", 1, "px"])
        self.assertEqual(split, {"n": "60", "unit": "px"})
        self.assertEqual(kw, {"n": "normal", "unit": ""})
        self.assertEqual((typed, own, bare, word), ("16px", "2rem", "1.1", "var(--space-4)"))
        self.assertEqual((up, down, none), ("17px", "1", None))

    def test_mixed_values_and_four_sides_round_trip(self):
        same, mixed, two, four, short, empty = run(["common", ["8px", "8px"]], ["common", ["8px", "4px"]], ["sides", "8px 16px"],
                                                   ["joinSides", ["8px", "16px", "8px", "16px"]], ["joinSides", ["4px", "4px", "4px", "4px"]], ["joinSides", ["", "", "", ""]])
        self.assertEqual(same, "8px")
        self.assertIsNone(mixed)
        self.assertEqual(two, ["8px", "16px", "8px", "16px"])
        self.assertEqual((four, short, empty), ("8px 16px", "4px", ""))

    def test_hug_fixed_fill_read_and_written_by_the_parent_kind(self):
        block, absolute, row = {"abs": False, "inFlex": False, "axis": "y"}, {"abs": True, "inFlex": False, "axis": "y"}, {"abs": False, "inFlex": True, "axis": "x"}
        modes = run(["sizeMode", "width", {"width": "169px"}, absolute], ["sizeMode", "width", {}, block], ["sizeMode", "height", {}, block],
                    ["sizeMode", "width", {"width": "fit-content"}, block], ["sizeMode", "width", {"flex": "1 1 0"}, row], ["sizeMode", "width", {}, absolute])
        self.assertEqual(modes, ["fixed", "fill", "hug", "hug", "fill", "hug"])
        fixed, fill_block, fill_main, fill_cross, hug_main = run(["sizeModeStyles", "fixed", "width", 168.6, block], ["sizeModeStyles", "fill", "width", 0, block],
                                                                 ["sizeModeStyles", "fill", "width", 0, row], ["sizeModeStyles", "fill", "height", 0, row],
                                                                 ["sizeModeStyles", "hug", "width", 0, row])
        self.assertEqual(fixed, {"width": "169px"})
        self.assertEqual(fill_block, {"width": "100%"})
        self.assertEqual(fill_main, {"width": "", "flex": "1 1 0"})
        self.assertEqual(fill_cross, {"height": "", "align-self": "stretch"})
        self.assertEqual(hug_main, {"width": "fit-content", "flex": ""})

    def test_token_references_and_a_systems_colour_groups(self):
        name, dotted, fallback, literal, value = run(["tokenRef", "var(--brand-500)"], ["tokenRef", "var(--space\\.4)"], ["tokenRef", "var(--ink, #000)"],
                                                     ["tokenRef", "#1b1b1f"], ["tokenValue", "space.4"])
        self.assertEqual((name, dotted, fallback, literal), ("brand-500", "space.4", "ink", None))
        self.assertEqual(value, "var(--space\\.4)")
        groups = run(["colorGroups", [{"name": "brand-100"}, {"name": "brand-500"}, {"name": "ink"}, {"name": "bg", "group": "Surfaces"}]])[0]
        self.assertEqual(groups, [{"title": "brand", "names": ["brand-100", "brand-500"]}, {"title": "", "names": ["ink"]}, {"title": "Surfaces", "names": ["bg"]}])

    def test_a_toolbar_goes_above_its_selection_and_flips_below_without_room(self):
        view = {"left": 0, "top": 0, "right": 800, "bottom": 600}
        above, below, popover = run(["placeBy", {"left": 100, "top": 200, "right": 300, "bottom": 260}, 200, 36, view],
                                    ["placeBy", {"left": 700, "top": 20, "right": 780, "bottom": 60}, 200, 36, view],
                                    ["placeBy", {"left": 100, "top": 500, "right": 130, "bottom": 528}, 260, 300, view, "below"])
        self.assertEqual(above, {"x": 100, "y": 156, "flipped": False})
        self.assertEqual(below, {"x": 596, "y": 68, "flipped": True})  # no room above: under it, kept in the view
        self.assertEqual(popover["y"], 192)  # no room below: above its swatch
        self.assertTrue(popover["flipped"])

    def test_find_and_replace_as_typed_or_in_any_case_with_special_characters_literal(self):
        any_case, exact, dots, none, replaced, dollars = run(["findAll", "Card, card, CARD", "card", False], ["findAll", "Card, card", "card", True],
                                                             ["findAll", "a.b axb", "a.b", False], ["findAll", "abc", "", False],
                                                             ["replaceAll", "Card card", "card", "Tile", False], ["replaceAll", "price", "price", "$&1", True])
        self.assertEqual((any_case, exact, dots, none), ([0, 6, 12], [6], [0], []))
        self.assertEqual(replaced, "Tile Tile")
        self.assertEqual(dollars, "$&1")  # the replacement as typed, never a pattern

    def test_reading_order_flips_copied_looks_and_pasting_at_a_point(self):
        boxes = [{"x": 900, "y": 0, "w": 100, "h": 400}, {"x": 0, "y": 10, "w": 100, "h": 100}, {"x": 0, "y": 600, "w": 100, "h": 100}]
        order, flipped, back, kept = run(["readingOrder", boxes], ["flipTransform", "rotate(5deg)", "x"], ["flipTransform", "rotate(5deg) scaleX(-1)", "x"],
                                         ["flipTransform", "none", "y"])
        self.assertEqual(order, [1, 0, 2])  # one row (10 is above the first's middle), then the next
        notch, lines, back_out, pinch = run(["wheelZoom", -100, 0], ["wheelZoom", -48, 1], ["wheelZoom", 100, 0], ["wheelZoom", -4, 0])
        self.assertAlmostEqual(notch, 1.1)
        self.assertAlmostEqual(lines, 1.1)
        self.assertAlmostEqual(back_out, 1 / 1.1)
        self.assertTrue(1 < pinch < 1.02)  # a trackpad's small step, smoothly
        self.assertEqual((flipped, back, kept), ("rotate(5deg) scaleX(-1)", "rotate(5deg)", "scaleY(-1)"))
        look, at = run(["lookOf", [["position", "absolute"], ["left", "4px"], ["color", "red"], ["width", "{{ w }}"]]],
                       ["placeAt", [{"x": 10, "y": 20}, None, {"x": 30, "y": 5}], 100, 100])
        self.assertEqual(look, {"color": "red"})
        self.assertEqual(at, [{"x": 100, "y": 115}, None, {"x": 120, "y": 100}])

    def test_the_hungarian_words_are_translated_and_short_enough(self):
        # the canvas's word table (design.js pickLang({...})) and its card's (_kit/card.js), read as the page reads them
        table = r"""
        const src = require('fs').readFileSync(process.argv[1], 'utf8'), at = src.indexOf('var T = pickLang(');
        const words = Function('return ' + src.slice(src.indexOf('{', at), src.indexOf('}, L);', at) + 1))();
        global.window = { kit: {} };
        require(process.argv[2]);
        ['en', 'hu'].forEach(k => Object.assign(words[k], window.kitCard.words[k]));
        console.log(JSON.stringify(words));
        """
        out = subprocess.run([NODE, "-e", table, str(LOGIC.parent / "design.js"), str(LOGIC.parent.parent / "_kit" / "card.js")], capture_output=True, text=True, encoding="utf-8", check=True)
        words = json.loads(out.stdout)
        en, hu = words["en"], words["hu"]
        same = [k for k, v in en.items() if isinstance(v, str) and hu.get(k) == v and k not in ("size_letter", "size_a4", "flex")]
        self.assertEqual(same, [])  # nothing left in English (names and sizes aside)
        self.assertLessEqual(len(hu["fixIt"]), 24, hu["fixIt"])  # one line on its button


if __name__ == "__main__":
    unittest.main()
