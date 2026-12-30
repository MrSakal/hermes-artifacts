"""Which element a comment is on after a new version (assets/anchor.js), run in node: known by its words, or by what
stands beside it; its place gone rather than another element."""

import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "plugin"))
sys.path.insert(0, str(Path(__file__).resolve().parent))

ANCHOR = ROOT / "plugin" / "hermes_artifacts" / "assets" / "anchor.js"
NODE = shutil.which("node")
RUN = r"""
global.window = {};
eval(require('fs').readFileSync(process.argv[1], 'utf8'));
const A = window.hermesAnchor, asked = JSON.parse(require('fs').readFileSync(0, 'utf8'));
const elements = asked.elements.map(([words, near]) => ({ words, near: () => near || '' }));
console.log(JSON.stringify(asked.tags ? asked.tags.map(A.placeTag) : A.find(asked.anchor, elements, asked.place)));
"""


def ask(**asked):
    out = subprocess.run([NODE, "-e", RUN, str(ANCHOR)], input=json.dumps({"elements": [], **asked}), capture_output=True,
                         text=True, encoding="utf-8", check=True)
    return json.loads(out.stdout)


def find(text, near, place, *elements):
    return ask(anchor={"text": text, "near": near}, place=place, elements=elements)


@unittest.skipUnless(NODE, "node is not installed")
class AnchorTests(unittest.TestCase):
    def test_only_a_place_is_looked_for(self):
        self.assertEqual(ask(tags=["#plan > p:nth-of-type(3)", "td:nth-of-type(1)", "#plan", ".card:nth-child(2)", "#a > p:nth-of-type(1) b", "", None]),
                         ["p", "td", None, None, None, None, None])

    def test_a_paragraph_put_before_it_does_not_take_its_comment(self):
        self.assertEqual(find("Costs rise in May.", "Plan\nRisks", 1, ["Intro"], ["A new one"], ["Costs  rise in\nMay."]), 2)
        self.assertEqual(find("Costs rise in May.", "", 1, ["Intro"], ["A new one"], ["COSTS RISE IN MAY."]), 2)  # kept before near was

    def test_one_that_was_removed_is_gone(self):
        self.assertEqual(find("Costs rise in May.", "Intro\nRisks", 1, ["Intro"], ["Risks are few", "Intro\nEnd"]), -1)
        self.assertEqual(find("Costs rise in May.", "", 1, ["Intro"], ["Risks are few"]), -1)
        self.assertEqual(find("Costs rise in May.", "", -1), -1)

    def test_new_words_in_its_place_keep_it(self):
        self.assertEqual(find("Costs rise in May.", "", 1, ["Intro"], ["Costs rise in June."]), 1)
        self.assertEqual(find("$1.2M", "Revenue\n", 1, ["$9.8M", "Costs\n"], ["41", "Users\n"], ["$1.4M", "Revenue\n"]), 2)

    def test_of_several_alike_the_one_beside_the_same(self):
        cards = [["Details", "Basic\n"], ["Details", "New\n"], ["Details", "Pro\n"]]
        self.assertEqual(find("Details", "Pro\n", 1, *cards), 2)
        self.assertEqual(find("Details", "Team\n", 1, *cards), -1)
        self.assertEqual(find("Details", "", 1, *cards), 1)  # nothing kept to tell them apart

    def test_long_words_are_compared_as_far_as_they_were_kept(self):
        long = "One long paragraph. " * 20
        self.assertEqual(find(long[:200], "", 0, ["Other"], [long]), 1)

    def test_a_picture_is_known_by_what_is_beside_it(self):
        self.assertEqual(find("", "Fig 2\n", 0, ["", "Fig 1\n"], ["", "Fig 2\n"]), 1)
        self.assertEqual(find("", "", 0, ["", "Fig 1\n"], ["", "Fig 2\n"]), 0)

    def test_what_stands_beside_it_is_read_off_the_page_and_kept(self):
        import _tmp  # noqa: F401
        import _browser as B
        if not B.AVAILABLE:
            self.skipTest("Chrome or node is not installed")
        page = "<!doctype html><script>%s</script><h2>Plan</h2><div><p id=a>One</p></div><script>1</script><p id=b> </p><p id=c>Two  words</p>" % ANCHOR.read_text("utf-8")
        with tempfile.TemporaryDirectory() as folder:
            file = Path(folder) / "p.html"
            file.write_text(page, encoding="utf-8")
            r = B.drive("await api.go(%s, 300); return await api.top('[\"a\", \"b\", \"c\"].map(i => hermesAnchor.nearOf(document.getElementById(i)))')" % json.dumps(file.as_uri()))
        self.assertEqual(r["out"], ["Plan\nTwo words", "One\nTwo words", "One\n"])


if __name__ == "__main__":
    unittest.main()
