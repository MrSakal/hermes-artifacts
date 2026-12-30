"""The slide editor's pure rules (types/slides/slides-logic.js), run in node: slides or layers moved together, the section
a deleted slide hands on, what Copy properties takes along, builds that play together, and a connector's line."""

import json
import shutil
import subprocess
import unittest
from pathlib import Path

LOGIC = Path(__file__).resolve().parent.parent / "plugin" / "hermes_artifacts" / "types" / "slides" / "slides-logic.js"
NODE = shutil.which("node")
RUN = r"""
global.window = {};
eval(require('fs').readFileSync(process.argv[1], 'utf8'));
const L = window.slidesLogic, calls = JSON.parse(require('fs').readFileSync(0, 'utf8'));
console.log(JSON.stringify(calls.map(([fn, ...args]) => L[fn](...args))));
"""


def run(*calls):
    out = subprocess.run([NODE, "-e", RUN, str(LOGIC)], input=json.dumps(calls), capture_output=True, text=True, encoding="utf-8", check=True)
    return json.loads(out.stdout)


@unittest.skipUnless(NODE, "node is not installed")
class SlidesLogicTests(unittest.TestCase):
    def test_a_drop_puts_the_picked_ones_together_in_their_order(self):
        deck = list("abcde")
        up, down, end, onto_itself = run(["moveTogether", deck, ["d", "b"], 0], ["moveTogether", deck, ["a", "c"], 4],
                                         ["moveTogether", deck, ["a"], 5], ["moveTogether", deck, ["b", "c"], 2])
        self.assertEqual(["".join(x) for x in (up, down, end, onto_itself)], ["bdace", "bdace", "bcdea", "abcde"])

    def test_a_step_goes_past_one_neighbour_and_stops_at_the_ends(self):
        deck = list("abcd")
        moved = run(["moveStep", deck, ["b"], "prev"], ["moveStep", deck, ["b"], "next"], ["moveStep", deck, ["b"], "first"], ["moveStep", deck, ["b"], "last"],
                    ["moveStep", deck, ["a"], "prev"], ["moveStep", deck, ["d"], "next"], ["moveStep", deck, ["b", "c"], "next"], ["moveStep", deck, ["x"], "next"])
        self.assertEqual(["".join(x) for x in moved], ["bacd", "acbd", "bacd", "acdb", "abcd", "abcd", "adbc", "abcd"])

    def test_a_section_goes_to_its_next_slide_that_stays(self):
        slides = [{"id": "a", "section": "One"}, {"id": "b", "section": None}, {"id": "c", "section": None}, {"id": "d", "section": "Two"}, {"id": "e", "section": None}]
        first, two, whole, other = run(["inheritedSections", slides, ["a"]], ["inheritedSections", slides, ["a", "b", "d"]],
                                       ["inheritedSections", slides, ["a", "b", "c"]], ["inheritedSections", slides, ["b"]])
        self.assertEqual((first, two, whole, other), ({"b": "One"}, {"c": "One", "e": "Two"}, {}, {}))

    def test_a_bracket_steps_the_layers_on_a_hungarian_keyboard_too(self):
        ctrl, shift, alt = {"ctrlKey": True}, {"shiftKey": True}, {"altKey": True}
        us = run(["layerKey", {"key": "]", "code": "BracketRight", **ctrl}], ["layerKey", {"key": "[", "code": "BracketLeft", **ctrl}],
                 ["layerKey", {"key": "}", "code": "BracketRight", **ctrl, **shift}], ["layerKey", {"key": "{", "code": "BracketLeft", **ctrl, **shift}],
                 ["layerKey", {"key": "]", "code": "BracketRight"}])
        self.assertEqual(us, ["next", "prev", "last", "first", "last"])
        hungarian = run(["layerKey", {"key": "ú", "code": "BracketRight", **ctrl}], ["layerKey", {"key": "Ő", "code": "BracketLeft", **ctrl, **shift}],
                        ["layerKey", {"key": "[", "code": "KeyF", **ctrl, **alt}], ["layerKey", {"key": "]", "code": "KeyG"}],
                        ["layerKey", {"key": "ú", "code": "BracketRight"}])
        self.assertEqual(hungarian, ["next", "first", "first", "last", None])

    def test_a_tables_columns_keep_their_proportions(self):
        even, gone, moved = run(["columnShares", [50, 25, 25], "insertColumn", 1], ["columnShares", [50, 25, 25], "deleteColumn", 0], ["columnShares", [50, 30, 20], "moveColumn", 0, 2])
        self.assertEqual([round(x, 2) for x in even], [37.5, 25, 18.75, 18.75])
        self.assertEqual((gone, moved), ([50, 50], [30, 20, 50]))

    def test_a_builds_timing_is_read_in_any_order_and_written_short(self):
        plain, full, odd = run(["parseBuild", "rise"], ["parseBuild", "wipe ease-in after 1s 0.5s"], ["parseBuild", "pop later 900s"])
        self.assertEqual(plain, {"effect": "rise", "start": "click", "duration": None, "delay": 0, "easing": ""})
        self.assertEqual(full, {"effect": "wipe", "start": "after", "duration": 1, "delay": 0.5, "easing": "ease-in"})
        self.assertEqual((odd["start"], odd["duration"]), ("click", 60))
        self.assertEqual(run(["formatBuild", plain, 0.36], ["formatBuild", full, 0.36], ["formatBuild", {**plain, "delay": 2}, 0.36]), ["rise", "wipe after 1s 0.5s ease-in", "rise 0.36s 2s"])

    def test_the_word_at_a_place_in_a_text(self):
        text = "alpha béta-gamma, vége"
        found = run(["wordAt", text, 1], ["wordAt", text, 8], ["wordAt", text, 20])
        self.assertEqual([text[word["from"]:word["to"]] for word in found], ["alpha", "béta", "vége"])

    def test_builds_play_by_click_with_and_after_each_other(self):
        def build(start, duration=1, delay=0):
            return {"start": start, "duration": duration, "delay": delay}
        groups, = run(["buildGroups", [build("after"), build("click", 2, 0.5), build("with"), build("after", 1, 0.25), build("click"), build("open")]])
        self.assertEqual([[(part["index"], part["at"]) for part in group] for group in groups], [[(0, 0), (5, 0)], [(1, 0.5), (2, 0), (3, 1.25)], [(4, 0)]])

    def test_a_connector_runs_corner_to_corner_along_its_route(self):
        c, short = run(["parseConnector", "elbow nw dot open 25% 4 dashed"], ["parseConnector", "filled"])
        self.assertEqual(run(["formatConnector", c], ["formatConnector", short]), ["elbow nw dot open 25% 4 dashed", "straight se none filled 50% 2 solid"])
        elbow, upright, across, level = ([(p["x"], p["y"]) for p in points] for points in run(["connectorPoints", c, 100, 40], ["connectorPoints", c, 40, 100],
                                         ["connectorPoints", {**c, "route": "across", "towards": "se"}, 100, 40], ["connectorPoints", c, 100, 0]))
        self.assertEqual(elbow, [(100, 40), (75, 40), (75, 0), (0, 0)])
        self.assertEqual(upright, [(40, 100), (40, 75), (0, 75), (0, 0)])
        self.assertEqual((across, level), ([(0, 0), (100, 0), (100, 40)], [(100, 0), (0, 0)]))
        drawing, = run(["connectorDrawing", short, 100, 0])
        self.assertEqual(drawing, {"line": "M0 0L88.8 0", "filled": "M100 0L86 6.3L86 -6.3Z", "open": ""})  # the line ends inside its arrowhead
        box, kept = run(["connectorBox", {"x": 50, "y": 80}, {"x": 10, "y": 90}, "ne"], ["connectorBox", {"x": 50, "y": 80}, {"x": 90, "y": 80}, "nw"])
        self.assertEqual((box, kept["towards"]), ({"x": 10, "y": 80, "w": 40, "h": 10, "towards": "sw"}, "ne"))

    def test_a_copied_look_leaves_place_size_and_outline(self):
        look, = run(["lookFrom", [["position", "absolute"], ["left", "4px"], ["min-width", "1px"], ["margin-top", "0px"], ["clip-path", "circle()"],
                                  ["color", "red"], ["border-top-left-radius", "8px"], ["font-size", "32px"]]])
        self.assertEqual(look, {"color": "red", "border-top-left-radius": "8px", "font-size": "32px"})

    def test_the_grid_shows_every_slide_and_a_ruler_counts_from_its_zero(self):
        room, slide = {"w": 1400, "h": 600}, {"w": 1920, "h": 1080}
        few, sections, many = run(["gridScale", room, slide, [4], 20, 20], ["gridScale", room, slide, [2, 2], 20, 20], ["gridScale", room, slide, [300], 20, 20])
        self.assertAlmostEqual(few, (600 / 2 - 40) / 1080)  # two rows of two
        self.assertAlmostEqual(sections, ((600 - 2 * 45) / 2 - 40) / 1080)  # two and two, a heading over each
        self.assertEqual(many, 0.1)
        self.assertEqual(run(["rulerStep", 0.5], ["rulerStep", 0.1], ["rulerStep", 0.01]), [200, 1000, 1000])
        self.assertEqual(run(["rulerMarks", 1920, 800, 960])[0], [{"at": 160, "value": -800}, {"at": 960, "value": 0}, {"at": 1760, "value": 800}])


if __name__ == "__main__":
    unittest.main()
