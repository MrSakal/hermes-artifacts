"""A design system's generated files, as the Design System type writes them on every save."""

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
PLUGIN = ROOT / "plugin"
sys.path.insert(0, str(PLUGIN))
os.environ.setdefault("HERMES_ARTIFACTS_DIR", tempfile.mkdtemp(prefix="hermes-artifacts-test-"))

from hermes_artifacts import dsbuild, store  # noqa: E402

NODE = shutil.which("node")
TOKENS = {"name": "T", "color": {"themes": [{"id": "light", "name": "Light"}, {"id": "dark", "name": "Dark"}],
                                  "tokens": [{"name": "bg", "value": {"light": "#FFF", "dark": "#111111"}, "usage": "Page."},
                                             {"name": "ink", "value": {"light": "#222", "dark": "#eee"}, "usage": "Text on bg."},
                                             {"name": "focus", "value": "{ink}"}, {"name": "bad", "value": "red"},
                                             {"name": "loop", "value": "{loop}"}, {"name": "ok.5", "value": "rgb(1 2 3 / 50%)"}]},
          "type": {"fonts": [{"family": "Acme", "file": "Acme.woff2", "weight": "300 800"}],
                   "families": {"Sans": '"Acme", system-ui, sans-serif'},
                   "groups": [{"name": "Text", "family": "sans", "styles": [{"name": "body", "fontSize": 15, "lineHeight": 1.4, "fontWeight": "bold"},
                                                                            {"name": "2xl", "fontSize": "2rem"}]}]},
          "spacing": {"tokens": [{"name": "space-1", "value": 4}, {"name": "space-x", "value": "big"}]},
          "radius": {"tokens": [{"name": "r", "value": "8px"}]},
          "shadow": {"tokens": [{"name": "s1", "value": {"light": "0 1px 2px #0003", "dark": "0 1px 2px #000"}}]},
          "zIndex": {"tokens": [{"name": "z-top", "value": "100"}]}}

# The page's compiler as the page runs it (no browser globals stubbed): each token set's CSS and problems, and markers.
PARITY = r"""
global.window = {};
eval(require('fs').readFileSync(process.argv[1], 'utf8'));
const input = JSON.parse(require('fs').readFileSync(0, 'utf8'));
console.log(JSON.stringify({
  compiled: input.tokens.map((t) => { const r = window.dsKit.compile(t); return { css: r.css, problems: r.problems, titles: r.model.families.map((f) => f.title) }; }),
  markers: input.markers.map((s) => window.dsKit.marker(s)) }));
"""
# Where the two compilers parted before: numbers JavaScript writes without ".0", per-theme values in the themes'
# order (a null, a key in capitals, a list), an optical size that is no number, a type with no groups, the fonts cap.
EDGES = [{"color": {"themes": [{"id": "light"}, {"id": "dark"}, {"id": "hc"}],
                    "tokens": [{"name": "late", "value": {"hc": "#000", "dark": "#111"}}, {"name": "nul", "value": {"light": "#fff", "dark": None}},
                               {"name": "caps", "value": {"Dark": "#222", "light": "#333"}}, {"name": "listed", "value": ["#fff"]}]},
          "type": {"families": {"sans": "system-ui"},
                   "groups": [{"name": "T", "styles": [{"name": "a", "fontSize": 15.0, "lineHeight": 1.0, "opticalSize": "14"},
                                                       {"name": "b", "fontSize": 15.5, "opticalSize": True},
                                                       {"name": "9up", "fontSize": "1rem", "letterSpacing": 0.0}]}]},
          "shadow": {"tokens": [{"name": "s", "value": {"light": "0 1px 2px #000", "dark": None, "HC": "0 0 0 #fff"}}]}},
         # further families keyed like the page's sections: titled apart from them
         {"type": {"sizes": {"body": "15px"}}, "typography": {"tokens": [{"name": "lead", "value": "1.5"}]},
          "Colors": {"tokens": [{"name": "c1", "value": "1"}]}},
         {"type": {"fonts": [{"family": f"F{i}", "file": f"f{i}.woff2"} for i in range(4097)]}}]
MARKERS = ["<!-- @dsCard group='Actions' height=88 floor -->", '<!-- @dsCard\n group="Two words" page subtitle="a b" -->', "<p>none</p>"]


SCOPED = r"""
global.window = {};
eval(require('fs').readFileSync(process.argv[1], 'utf8'));
const { dsKit } = window, { tokens, css } = JSON.parse(require('fs').readFileSync(0, 'utf8')), ds = { tokens, css };
console.log(JSON.stringify([dsKit.scoped(ds, 'film', 'light'), dsKit.scoped(ds, 'film', 'dark'), dsKit.worn(ds, null), dsKit.worn(ds, { theme: 'dark' }), dsKit.worn(ds, { theme: 'none' })]));
"""


@unittest.skipUnless(NODE, "node is not installed")
class ScopedTests(unittest.TestCase):
    """A system's CSS on a page that is not the system's own: its content alone wears it."""

    def scoped(self, css):
        done = subprocess.run([NODE, "-e", SCOPED, str(PLUGIN / "hermes_artifacts/types/_kit/ds.js")], input=json.dumps({"tokens": TOKENS, "css": css}),
                              capture_output=True, text=True, encoding="utf-8", timeout=60)
        self.assertEqual(done.returncode, 0, done.stderr)
        return json.loads(done.stdout)

    def test_every_selector_stays_in_the_content(self):
        within, at = ":where(.film, .film *)", ":where(.film) "
        for selector, expected in ((".btn, a:is(.x, .y)", f"{at}.btn, {at}a:is(.x, .y)"), ("html, body", ":where(.film), :where(.film)"), ("html.wide > body .x", ":where(.film).wide .x"),
                                   (':root[data-theme="dark"] .x', f'.film[data-theme="dark"]{within} .x'), ("[data-theme=dark] .x", f"[data-theme=dark]{within} .x"),
                                   (".body-text .html", f"{at}.body-text .html"), (".a\\,b", f"{at}.a\\,b"), ('[title="a,b{"]', f'{at}[title="a,b{{"]')):
            with self.subTest(selector=selector):
                self.assertEqual(self.scoped(selector + " { color: red }")[0].split("}\n")[-1].strip(), expected + " { color: red }")

    def test_what_is_no_rule_is_left_alone(self):
        css = """/* a { } */ @layer base; @font-face { font-family: X; src: url(data:font/woff2;base64,AA) }
@keyframes in { from { opacity: 0 } to { opacity: 1 } }
.card { background: url("a;{}.png"); --x: 1px; & .t { color: red } [data-theme="dark"] & { color: blue } }"""
        out = self.scoped(css)[0]
        for kept in ("@font-face { font-family: X; src: url(data:font/woff2;base64,AA) }", "@keyframes in { from { opacity: 0 } to { opacity: 1 } }",
                     ':where(.film) .card { background: url("a;{}.png"); --x: 1px;', "& .t { color: red }", '[data-theme="dark"]:where(.film, .film *) & { color: blue }'):
            self.assertIn(kept, out)

    def test_the_theme_is_the_contents_own(self):
        light, dark, *worn = self.scoped("@media (prefers-color-scheme: dark) and (width > 9px) { b { color: red } }")
        self.assertIn("@media (max-width: 0) and (width > 9px) {\n:where(.film) b", light)
        self.assertIn("@media (min-width: 0) and (width > 9px) {", dark)
        self.assertIn('.film, [data-theme="light"]:where(.film, .film *) {', light)
        self.assertEqual(worn, ["light", "dark", "light"])


class BuildTests(unittest.TestCase):
    def test_tokens_css_matches_the_pages_compiler(self):
        css, m = dsbuild.compile_css(TOKENS, "T")
        self.assertTrue(css.startswith("/* T — generated from tokens.json */\n"))
        self.assertIn("--focus: var(--ink);", css)
        self.assertNotIn("--bad", css)
        self.assertNotIn("--loop", css)
        self.assertIn("--space-1: 4px;", css)
        self.assertIn("--ok\\.5: rgb(1 2 3 / 50%);", css)
        self.assertIn(".\\32 xl {", css)
        names = {(p["family"], p["name"]) for p in m["problems"]}
        self.assertTrue({("color", "bad"), ("color", "loop"), ("spacing", "space-x")} <= names)
        _, fonts = dsbuild.compile_css(EDGES[2])
        self.assertEqual(fonts["problems"][-1]["reason"], "at most 4096 fonts")
        self.assertEqual(dsbuild.model(EDGES[1])["problems"][0]["name"], "")
        self.assertEqual([f["title"] for f in dsbuild.model(EDGES[1])["families"]], ["Typography tokens", "Colors tokens"])
        self.assertEqual([f["title"] for f in dsbuild.model(TOKENS)["families"]][-1], "Z index")
        if not NODE:
            self.skipTest("node is not installed")
        sets = [TOKENS] + EDGES
        r = subprocess.run([NODE, "-e", PARITY, str(PLUGIN / "hermes_artifacts" / "types" / "_kit" / "ds.js")],
                           input=json.dumps({"tokens": sets, "markers": MARKERS}), capture_output=True, text=True, timeout=60)
        self.assertEqual(r.returncode, 0, r.stderr)
        js = json.loads(r.stdout)
        for i, tokens in enumerate(sets):
            css, m = dsbuild.compile_css(tokens, "T")
            self.assertEqual(css.split("\n", 1)[1], js["compiled"][i]["css"], i)
            self.assertEqual(m["problems"], js["compiled"][i]["problems"], i)
            self.assertEqual([f["title"] for f in m["families"]], js["compiled"][i]["titles"], i)
        self.assertEqual([dsbuild._marker(s) for s in MARKERS], js["markers"])

    def test_the_catalogue_is_the_pages(self):
        files = {"components/Button/README.md": "A button.", "components/lib/preview.html": "x", "components/src/README.md": "x",
                 "components/Cover/preview.html": "<svg/>", "components/Tag/preview.html": "<!-- @dsCard group='Status' -->"}
        self.assertEqual([c["name"] for c in dsbuild.components(files)], ["Button", "Tag"])
        self.assertEqual(dsbuild.components(files)[1]["group"], "Status")
        files["components/Cover/README.md"] = "A cover component."  # a Cover with guidelines is a component
        self.assertIn("Cover", [c["name"] for c in dsbuild.components(files)])

    def test_a_system_without_a_readme_gets_its_generated_part(self):
        out = dsbuild.build({"design-system.json": "{}", "tokens.json": json.dumps(TOKENS)}, {"title": "N"})
        self.assertTrue(out["_readme_generated"])
        self.assertTrue(out["README.md"].startswith("\n---\n" + dsbuild.README_MARK))
        again = dsbuild.build({"tokens.json": json.dumps(TOKENS), "README.md": out["README.md"]}, {"title": "N"})
        self.assertEqual(again["README.md"], out["README.md"])
        self.assertTrue(again["_readme_generated"])
        self.assertIn("fonts/Acme.woff2 is not in the system: no @font-face", again["api/tokens.md"])

    def test_publish_writes_the_generated_files_once(self):
        m = store.publish(path=str(ROOT / "examples" / "design-system"), title="Kiln", type="design-system")
        aid = m["id"]
        files = store.list_files(aid)
        for p in ("tokens.css", "manifest.json", "api/tokens.md", "api/components/Button.md", "api/assets/Marks.md"):
            self.assertIn(p, files)
        man = json.loads(store.read_file(aid, "manifest.json"))
        self.assertEqual((man["manifestVersion"], man["namespace"]), (3, "Kiln"))
        self.assertIn("Button", [c["name"] for c in man["components"]])
        card = store.read_file(aid, "api/components/Button.md").decode()
        self.assertIn('<x-import component-from-global-scope="Kiln.Button">', card)
        self.assertIn("| `label` (required) | `string` |", card)
        store.publish(aid=aid, base=True, files={"design-system.json": store.read_file(aid, "design-system.json").decode()})
        readme = store.read_file(aid, "README.md").decode()
        self.assertEqual(readme.count("## Consuming this system"), 1)
        self.assertEqual(readme.count(dsbuild.README_MARK), 1)

    def test_a_windows_readme_keeps_one_generated_part(self):
        files = {"design-system.json": '{"v": 3, "title": "W"}', "tokens.json": json.dumps(TOKENS), "README.md": "Brand.\r\n"}
        once = dsbuild.build(files, {"title": "W"})["README.md"]
        twice = dsbuild.build({**files, "README.md": once.replace("\n", "\r\n")}, {"title": "W"})["README.md"]
        self.assertEqual(twice.count(dsbuild.README_MARK), 1)
        self.assertEqual(twice.count("## Consuming this system"), 1)
        self.assertTrue(twice.startswith("Brand.\n"))

    def test_gallery_folders_and_last_opened(self):
        from hermes_artifacts import api
        a = store.publish(title="F1", html="<p>x</p>")["id"]
        v = api.handle("POST", f"artifacts/{a}/meta", {}, {"opened": True, "folder": "  Q4   reports "})
        self.assertEqual(v["folder"], "Q4 reports")
        self.assertIsInstance(v["opened"], float)
        self.assertIn("Q4 reports", api.handle("GET", "artifacts", {}, None)["folders"])
        api.handle("POST", "folders", {}, {"name": "Empty one"})
        self.assertIn("Empty one", api.handle("GET", "artifacts", {}, None)["folders"])
        self.assertIsNone(api.handle("POST", f"artifacts/{a}/meta", {}, {"folder": ""})["folder"])
        # Edit details (the title menu): the title and the description in one change
        details = api.handle("POST", f"artifacts/{a}/meta", {}, {"title": "F2", "description": "For the launch"})
        self.assertEqual((details["title"], details["description"]), ("F2", "For the launch"))
        api.handle("POST", "folders", {}, {"name": "Empty one", "delete": True})
        self.assertNotIn("Empty one", api.handle("GET", "artifacts", {}, None)["folders"])
        with self.assertRaises(api.ApiError):
            api.handle("POST", "folders", {}, {"name": "  "})

    def test_a_folder_is_renamed_and_deleted_with_what_is_in_it(self):
        # Round 1: an empty folder stayed for good (the gallery could neither rename nor delete it).
        from hermes_artifacts import api
        a = store.publish(title="R1", html="<p>x</p>")["id"]
        b = store.publish(title="R2", html="<p>y</p>")["id"]
        for name in ("Alpha", "Beta", "Gamma"):
            api.handle("POST", "folders", {}, {"name": name})
        api.handle("POST", f"artifacts/{a}/meta", {}, {"folder": "Beta"})
        api.handle("POST", f"artifacts/{b}/meta", {}, {"folder": "Beta"})
        out = api.handle("POST", "folders", {}, {"name": "Beta", "rename": "  Beta   two "})
        self.assertEqual([f for f in out["folders"] if f in ("Alpha", "Beta", "Beta two", "Gamma")], ["Alpha", "Beta two", "Gamma"])  # in its place
        self.assertEqual({store.get_meta(x).get("folder") for x in (a, b)}, {"Beta two"})
        api.handle("POST", "folders", {}, {"name": "Gamma", "rename": "Alpha"})  # into a folder there is: one entry
        self.assertEqual(api.handle("GET", "artifacts", {}, None)["folders"].count("Alpha"), 1)
        with self.assertRaises(api.ApiError):
            api.handle("POST", "folders", {}, {"name": "Alpha", "rename": " "})
        api.handle("POST", "folders", {}, {"name": "Beta two", "delete": True})  # what was in it: No folder
        self.assertEqual({store.get_meta(x).get("folder") for x in (a, b)}, {None})
        self.assertNotIn("Beta two", api.handle("GET", "artifacts", {}, None)["folders"])
        api.handle("POST", "folders", {}, {"name": "Alpha", "delete": True})
        self.assertNotIn("Alpha", api.handle("GET", "artifacts", {}, None)["folders"])

    def test_a_new_folder_name_is_at_most_40_characters_and_says_so(self):
        # V5: a 39-character name wrapped the gallery's chips onto three lines at 400 px (the chip is cut now);
        # a new name, made or renamed to, is at most 40, refused in words; one already there keeps working.
        from hermes_artifacts import api
        api.handle("POST", "folders", {}, {"name": "x" * 40})
        with self.assertRaises(api.ApiError) as e:
            api.handle("POST", "folders", {}, {"name": "y" * 41})
        self.assertIn("at most 40 characters", str(e.exception))
        with self.assertRaises(api.ApiError):
            api.handle("POST", "folders", {}, {"name": "x" * 40, "rename": "z" * 41})
        old = "o" * 50
        store.settings_set("folders", list(store.settings().get("folders") or []) + [old])
        api.handle("POST", "folders", {}, {"name": old, "rename": "Short"})  # an older, longer one renames
        self.assertIn("Short", api.handle("GET", "artifacts", {}, None)["folders"])

    def test_a_stylesheet_of_their_own_stays(self):
        m = store.publish(title="Own", type="design-system", files={
            "design-system.json": {"v": 3, "title": "Own"}, "tokens.json": TOKENS, "README.md": "Use it.",
            "tokens.css": ":root { --x: 1px; }"})
        self.assertEqual(store.read_file(m["id"], "tokens.css").decode(), ":root { --x: 1px; }")

    def test_the_page_uploads_fonts_and_deletes_files(self):
        from hermes_artifacts import api
        aid = store.publish(title="F", type="design-system", files={
            "design-system.json": {"v": 3, "title": "F"}, "tokens.json": TOKENS, "README.md": "x", "notes.md": "n"})["id"]
        op = lambda files: api.handle("POST", f"artifacts/{aid}/op", {}, {"op": "save", "args": {"files": files}})
        self.assertTrue(op({"fonts/Acme.woff2": "data:font/woff2;base64,d09GMgABAAAA"})["ok"])
        self.assertEqual(store.read_file(aid, "fonts/Acme.woff2")[:4], b"wOF2")
        for bad in ({"fonts/x.woff2": "not a data uri"}, {"fonts/x.exe": "data:font/woff2;base64,AAAA"}, {"api/tokens.md": "mine"}):
            with self.assertRaises(api.ApiError, msg=bad):
                op(bad)
        self.assertTrue(op({"notes.md": None})["ok"])
        self.assertNotIn("notes.md", store.list_files(aid))

    def test_the_gallery_sees_and_sets_the_default(self):
        from hermes_artifacts import api
        a = store.publish(title="A", type="design-system", files={"design-system.json": {"v": 3, "title": "A"}, "tokens.json": TOKENS, "README.md": "a"})["id"]
        b = store.publish(title="B", type="design-system", files={"design-system.json": {"v": 3, "title": "B"}, "tokens.json": TOKENS, "README.md": "b"})["id"]
        op = lambda aid, on: api.handle("POST", f"artifacts/{aid}/op", {}, {"op": "ds.default", "args": {"on": on}})
        try:
            self.assertEqual(op(a, True)["default"], a)
            self.assertEqual(api.handle("GET", "artifacts", {}, None)["default_design_system"], a)
            self.assertEqual(op(b, True)["default"], b)  # one default at a time
            self.assertIsNone(op(b, False)["default"])
            self.assertIsNone(api.handle("GET", "artifacts", {}, None)["default_design_system"])
        finally:
            store.settings_set("default_design_system", None)

    def test_a_system_from_claude_comes_up_from_project(self):
        src = Path(tempfile.mkdtemp()) / "sys"
        (src / "project" / "components" / "Tag").mkdir(parents=True)
        (src / "artifact-type").mkdir()
        (src / "SKILL.md").write_text("type's", encoding="utf-8")
        (src / "artifact-type" / "app.js").write_text("x", encoding="utf-8")
        (src / "project" / "design-system.json").write_text(json.dumps({"v": 3, "title": "Moved"}), encoding="utf-8")
        (src / "project" / "tokens.json").write_text(json.dumps(TOKENS), encoding="utf-8")
        (src / "project" / "README.md").write_text("Brand.", encoding="utf-8")
        (src / "project" / "components" / "Tag" / "README.md").write_text("A tag marks a state.", encoding="utf-8")
        m = store.publish(path=str(src), title="Moved", type="design-system")
        files = store.list_files(m["id"])
        self.assertIn("design-system.json", files)
        self.assertIn("api/components/Tag.md", files)
        self.assertFalse(any(f.startswith(("project/", "artifact-type/")) or f == "SKILL.md" for f in files))


if __name__ == "__main__":
    unittest.main()
