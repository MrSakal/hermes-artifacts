"""The kit's colour arithmetic (types/_kit/color.js), shared by the design system page's and the design canvas's
picker, run in node: hex and alpha round trip, a computed rgb() read back, HSV round trip, WCAG contrast."""

import json
import shutil
import subprocess
import unittest
from pathlib import Path

COLOR = Path(__file__).resolve().parent.parent / "plugin" / "hermes_artifacts" / "types" / "_kit" / "color.js"
NODE = shutil.which("node")
RUN = r"""
global.window = {};
eval(require('fs').readFileSync(process.argv[1], 'utf8'));
const C = window.kitColor, calls = JSON.parse(require('fs').readFileSync(0, 'utf8'));
console.log(JSON.stringify(calls.map(([fn, ...args]) => C[fn](...args))));
"""


def run(*calls):
    out = subprocess.run([NODE, "-e", RUN, str(COLOR)], input=json.dumps(calls), capture_output=True, text=True, encoding="utf-8", check=True)
    return json.loads(out.stdout)


@unittest.skipUnless(NODE, "node is not installed")
class KitColorTests(unittest.TestCase):
    def test_hex_and_alpha_round_trip(self):
        parsed, short, bad, opaque, seethrough = run(["parseHex", "#11223380"], ["parseHex", "#abc"], ["parseHex", "red"],
                                                     ["toHex", {"r": 17, "g": 34, "b": 51, "a": 1}], ["toHex", {"r": 17, "g": 34, "b": 51, "a": 0.5}])
        self.assertEqual(parsed, {"r": 17, "g": 34, "b": 51, "a": 0.502})
        self.assertEqual(short, {"r": 170, "g": 187, "b": 204, "a": 1})
        self.assertIsNone(bad)
        self.assertEqual(opaque, "#112233")
        self.assertEqual(seethrough, "#11223380")

    def test_a_computed_rgb_reads_back(self):
        solid, clear, spaced, word = run(["parseColor", "rgb(27, 27, 31)"], ["parseColor", "rgba(0, 0, 0, 0)"], ["parseColor", "rgb(10 20 30 / 50%)"],
                                         ["parseColor", "red"])
        self.assertEqual(solid, {"r": 27, "g": 27, "b": 31, "a": 1})
        self.assertEqual(clear["a"], 0)
        self.assertEqual(spaced, {"r": 10, "g": 20, "b": 30, "a": 0.5})
        self.assertIsNone(word)

    def test_hsv_round_trip_keeps_the_colour(self):
        colours = [{"r": r, "g": g, "b": b, "a": 1} for r, g, b in [(255, 0, 0), (12, 200, 99), (136, 136, 136), (0, 0, 0), (250, 251, 3)]]
        back = run(*[["fromHsv", run(["toHsv", c])[0]] for c in colours])
        self.assertEqual(back, colours)

    def test_contrast_is_wcag_and_a_see_through_colour_is_laid_over_its_ground(self):
        black, white = {"r": 0, "g": 0, "b": 0, "a": 1}, {"r": 255, "g": 255, "b": 255, "a": 1}
        full, same, half = run(["contrastRatio", black, white], ["contrastRatio", white, white], ["contrastRatio", dict(black, a=0.5), white])
        self.assertAlmostEqual(full, 21, places=3)
        self.assertAlmostEqual(same, 1, places=3)
        self.assertTrue(3 < half < 5)


if __name__ == "__main__":
    unittest.main()
