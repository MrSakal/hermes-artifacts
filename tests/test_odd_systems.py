"""A design system with odd content (a title that ends a comment, families and groups of another shape, token names every
object has) still compiles, opens its version list and dresses what wears it; one stuck by it before recovers."""

import json
import os
import shutil
import subprocess
import sys
import tempfile
import _tmp  # noqa: F401  (this run's temporary files go in one folder, removed at exit)
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "plugin"))
os.environ.setdefault("HERMES_ARTIFACTS_DIR", tempfile.mkdtemp(prefix="hermes-artifacts-test-"))

from hermes_artifacts import dsbuild, history, store  # noqa: E402


def tokens(*colors):
    return {"color": {"themes": [{"id": "light", "name": "Light"}], "tokens": list(colors)}}


INK = {"name": "ink", "value": {"light": "#111111"}}


def system(title="S", index=None, **files):
    return store.publish(files={"design-system.json": json.dumps({"title": title, **(index or {})}), "tokens.json": json.dumps(tokens(INK)), "README.md": "# S", **files},
                         title=title, type="design-system")["id"]


def css(aid):
    return store.read_file(aid, "tokens.css").decode("utf-8")


class OddSystemTests(unittest.TestCase):
    def recolor(self, aid, value="#abcdef"):
        store.publish(aid=aid, base=True, files={"tokens.json": json.dumps(tokens({**INK, "value": {"light": value}}))})
        return css(aid)

    def test_a_title_neither_ends_the_comment_nor_stops_the_stylesheet(self):
        for title in ("A * B", "x */ body{display:none} /*"):
            with self.subTest(title):
                aid = system(title)
                self.assertEqual(css(aid).split("generated from")[0].count("*/"), 0)
                self.assertIn("#abcdef", self.recolor(aid))

    def test_a_stylesheet_stuck_by_its_title_is_written_again_and_an_authors_own_is_not(self):
        old = "/* x */ body{display:none} /* \u2014 generated from tokens.json */\n:root {}\n"
        files = {"tokens.json": json.dumps(tokens(INK)), "tokens.css": old}
        self.assertNotIn("display:none", dsbuild.build(files, {"title": "x"})["tokens.css"].split("*/")[1])
        own = "/* mine */\n:root { --ink: red }\n/* not generated from tokens.json */\n"
        self.assertNotIn("tokens.css", dsbuild.build({**files, "tokens.css": own}, {"title": "x"}))

    def test_odd_groups_publish(self):
        for groups in (5, [{"name": "Logos"}], "ab", ["Logos", None]):
            with self.subTest(groups):
                aid = system(index={"groups": groups}, **{"assets/Logos/a.svg": "<svg xmlns='http://www.w3.org/2000/svg'/>"})
                self.assertIn("api/assets/Logos.md", store.list_files(aid))

    def test_versions_open_whatever_the_tokens_were(self):
        for odd in ({"color": "red"}, {"color": [1]}, {"type": {"groups": [{"styles": 5}]}}, {"type": {"groups": 5}}):
            with self.subTest(odd):
                aid = system()
                store.publish(aid=aid, base=True, files={"tokens.json": json.dumps(odd)})
                self.assertEqual(len(history.versions(aid)), 2)
                self.recolor(aid)
                self.assertEqual(history.versions(aid)[0]["summary"]["what"], "edited")

    @unittest.skipUnless(shutil.which("node"), "node is not on PATH")
    def test_names_every_object_has_are_names(self):
        odd = tokens({"name": "constructor", "value": "#222222"}, {"name": "x", "value": "{toString}"}, {"name": "y", "value": "{constructor}"})
        odd["type"] = {"families": {"body": "Arial"}, "groups": [{"family": "valueOf", "styles": [{"name": "constructor", "fontSize": 12}]}]}
        script = """
globalThis.window = globalThis;
(0, eval)(require('fs').readFileSync(process.argv[1], 'utf8'));
const made = window.dsKit.compile(JSON.parse(process.argv[2]));
console.log(JSON.stringify({ css: made.css, dropped: made.problems.map(p => p.name) }));
"""
        ran = subprocess.run(["node", "-e", script, str(ROOT / "plugin/hermes_artifacts/types/_kit/ds.js"), json.dumps(odd)],
                             capture_output=True, text=True, encoding="utf-8", timeout=60)
        self.assertEqual(ran.returncode, 0, ran.stderr)
        page, (server, model) = json.loads(ran.stdout), dsbuild.compile_css(odd)
        self.assertEqual(page["dropped"], [p["name"] for p in model["problems"]])
        self.assertIn("--constructor: #222222", page["css"])
        self.assertIn("--constructor: #222222", server)


if __name__ == "__main__":
    unittest.main()
