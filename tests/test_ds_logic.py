"""The Design System page's pure rules (types/design-system/ds-logic.js), run in node: where a popover goes,
which card the scroll-spy lights, why a new token's Add stays off, search grouping."""

import json
import shutil
import subprocess
import unittest
from pathlib import Path

LOGIC = Path(__file__).resolve().parent.parent / "plugin" / "hermes_artifacts" / "types" / "design-system" / "ds-logic.js"
NODE = shutil.which("node")
RUN = r"""
global.window = {};
eval(require('fs').readFileSync(process.argv[1], 'utf8'));
const L = window.dsLogic, calls = JSON.parse(require('fs').readFileSync(0, 'utf8'));
console.log(JSON.stringify(calls.map(([fn, ...args]) => L[fn](...args))));
"""


def run(*calls):
    out = subprocess.run([NODE, "-e", RUN, str(LOGIC)], input=json.dumps(calls), capture_output=True, text=True, encoding="utf-8", check=True)
    return json.loads(out.stdout)


@unittest.skipUnless(NODE, "node is not installed")
class DsLogicTests(unittest.TestCase):
    def test_a_popover_goes_below_its_opener_else_above_else_inside_the_frame(self):
        # live 0.20.1: a colour's popover opened mid-frame ran past the frame's foot (its alias field out of reach)
        opener = {"top": 370, "bottom": 396, "right": 600}
        below, above, clamped = run(["placeBeside", opener, 264, 300, 1200, 767], ["placeBeside", dict(opener, top=687, bottom=713), 264, 300, 1200, 767],
                                    ["placeBeside", opener, 264, 400, 1200, 767])
        self.assertEqual(below, {"top": 402, "left": 336})
        self.assertEqual(above, {"top": 381, "left": 336})
        self.assertEqual(clamped["top"], 8)
        self.assertLessEqual(clamped["top"] + 400, 767 - 8)

    def test_setext_headings_and_reference_links_read_as_the_doc_reader_knows_them(self):
        # live 0.20.1: a README with these read as plain paragraphs ("Setext heading ==", "[reference link][r1]")
        src = ("# T\n\nSetext heading\n==============\n\nSub\n---\n\nSee [the site][r1], [r1] and ![logo][Img] and [x][nope] and a note[^1].\n\n"
               "```\nCode\n===\n[a][r1]\n```\n\n[r1]: https://example.com/ref \"Title\"\n[img]: logo.png\n[^1]: The note.\n\n---\n<!-- tail -->")
        out = run(["plainMd", src])[0]
        self.assertIn("\n# Setext heading\n", out)
        self.assertIn("\n## Sub\n", out)
        self.assertIn("See [the site](https://example.com/ref), [r1](https://example.com/ref) and ![logo](logo.png) and [x][nope] and a note[^1].", out)
        self.assertIn("```\nCode\n===\n[a][r1]\n```", out)
        self.assertNotIn("[r1]:", out)
        self.assertIn("[^1]: The note.", out)
        self.assertTrue(out.endswith("\n\n---\n"), out)  # live 0.20.1: the Files preview showed "<!-- @generated … -->"
        self.assertEqual(run(["plainMd", "# Plain\n\nText.\n\n- a\n- b\n"])[0], "# Plain\n\nText.\n\n- a\n- b\n")

    def test_scroll_spy_lights_the_card_at_the_top_line(self):
        tops = [{"id": "overview", "top": -900}, {"id": "colors", "top": 40}, {"id": "type", "top": 700}]
        at, first, end = run(["sectionAt", tops, 120, False], ["sectionAt", [{"id": "overview", "top": 200}], 120, False], ["sectionAt", tops, 120, True])
        self.assertEqual((at, first, end), ("colors", "overview", "type"))

    def test_a_section_has_a_hash_and_back(self):
        ids = ["overview", "md:voice.md", "colors", "fam:spacing", "fam:colors"]
        hashes = run(*[["hashOf", i] for i in ids])
        self.assertEqual(hashes, ["#overview", "#md-voice.md", "#colors", "#spacing", "#fam-colors"])
        self.assertEqual(run(*[["sectionOfHash", hsh, ids] for hsh in hashes + ["#nope", ""]]), ids + [None, None])

    def test_the_new_token_dialog_offers_the_scales_next_step(self):
        # live 0.20.1: Spacing's Add came prefilled (space-7 / 32px), Corner radius' empty
        spacing = [{"name": "space-1", "value": "4px"}, {"name": "space-4", "value": "16px"}, {"name": "space-6", "value": "24px"}]
        radius = [{"name": "radius-sm", "value": "3px"}, {"name": "radius-md", "value": "8px"}, {"name": "radius-pill", "value": "999px"}]
        out = run(["nextStep", spacing, ["space-1", "space-4", "space-6"]], ["nextStep", radius, ["radius-sm", "radius-md", "radius-lg"]],
                  ["nextStep", [{"name": "radius-5xl", "value": "40px"}], []], ["nextStep", [{"name": "soft", "value": "4px"}], []])
        self.assertEqual(out, [{"name": "space-7", "value": "32px"}, {"name": "radius-xl", "value": "13px"}, {"name": "", "value": ""}, {"name": "", "value": ""}])
        # shadows named by role (no scale): the first free size name under the family's stem
        (shadow,) = run(["nextStep", [{"name": "shadow-raised", "value": "0 1px 2px #000"}], ["shadow-raised", "shadow-sm"], "shadow-"])
        self.assertEqual(shadow, {"name": "shadow-md", "value": ""})

    def test_add_stays_off_until_the_new_token_is_valid(self):
        base = {"taken": ["brand-500"], "value": "#888888"}
        cases = [dict(base, name=""), dict(base, name="has space"), dict(base, name="brand-500"), dict(base, name="brand-600", value=""),
                 dict(base, name="space-7", value="big", numeric=True), dict(base, name="space-7", value="12px", numeric=True), dict(base, name="brand-600")]
        self.assertEqual(run(*[["newTokenProblem", c] for c in cases]), ["empty", "bad", "taken", "value", "value", None, None])

    def test_search_hits_are_grouped_by_section_with_a_snippet(self):
        hits = [{"section": "colors", "label": "a"}, {"section": "overview", "label": "b"}, {"section": "colors", "label": "c"}]
        groups, snip, none = run(["groupHits", hits], ["snippet", "Our voice is warm, direct and never shouts at the reader.", "direct", 24],
                                 ["snippet", "nothing here", "zzz"])
        self.assertEqual([(g["section"], [x["label"] for x in g["hits"]]) for g in groups], [("colors", ["a", "c"]), ("overview", ["b"])])
        self.assertIn("direct", snip)
        self.assertTrue(snip.startswith("…") and snip.endswith("…"))
        self.assertEqual(none, "")

    def test_a_snippet_reads_as_text_not_markdown(self):
        # Live 0.20.1: hits showed "`--ink`", "**never**" and "[voice](voice.md)" as typed.
        (snip,) = run(["snippet", "- Use `--ink` for **body** text, _never_ the [voice guide](voice.md) colour", "body", 200])
        self.assertEqual(snip, "Use --ink for body text, never the voice guide colour")


if __name__ == "__main__":
    unittest.main()
