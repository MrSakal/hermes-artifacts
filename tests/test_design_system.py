"""The design-system type: its runtime renders the example, the page may save only its own paths,
other artifacts get a system through ds.get, and dsKit compiles tokens.json as the format says."""

import base64
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import _tmp  # noqa: F401  (this run's temporary files go in one folder, removed at exit)
import types
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
PLUGIN = ROOT / "plugin"
sys.path.insert(0, str(PLUGIN))
os.environ.setdefault("HERMES_ARTIFACTS_DIR", tempfile.mkdtemp(prefix="hermes-artifacts-test-"))

from hermes_artifacts import api, dsbuild, render, store  # noqa: E402

PNG = base64.b64encode(bytes.fromhex(
    "89504e470d0a1a0a0000000d4948445200000001000000010806000000"
    "1f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082")).decode()
EXAMPLE = ROOT / "examples" / "design-system"


def op(aid, name, **args):
    return api.handle("POST", f"artifacts/{aid}/op", {}, {"op": name, "args": args})


def content(html):
    start = html.index('id="hermes-artifact-content">') + len('id="hermes-artifact-content">')
    return json.loads(html[start:html.index("</script>", start)])


class RenderTests(unittest.TestCase):
    def test_example_renders_through_the_runtime(self):
        m = store.publish(path=str(EXAMPLE), title="Kiln", type="design-system")
        html = render.render(m, store.version_dir(m["id"]))
        c = content(html)
        self.assertEqual(c["type"], "design-system")
        for p in ("design-system.json", "tokens.json", "README.md", "layout.md", "components/bundle.js",
                  "components/Cover/preview.html", "components/Button/preview.html", "assets/Marks/kiln-mark.svg"):
            self.assertIn(p, c["files"])
        self.assertIn('id="ds-nav"', html)          # the runtime's page
        self.assertIn("window.dsKit =", html)       # the shared helper, inlined
        self.assertIn("window.md =", html)          # the markdown renderer
        self.assertNotIn('src="ds-page.js"', html)  # everything inlined
        self.assertTrue(c["files"]["components/Button/preview.html"].startswith("<!-- @dsCard"))
        self.assertEqual(json.loads(c["files"]["design-system.json"])["namespace"], "Kiln")

    def test_thumbnail(self):
        m = store.publish(path=str(EXAMPLE), title="Kiln", type="design-system")
        c = content(render.render(m, store.version_dir(m["id"]), thumb=True))
        self.assertTrue(c["thumb"])

    def test_needs_its_index(self):
        with self.assertRaises(ValueError):
            store.publish(title="x", type="design-system", files={"tokens.json": "{}"})

    def test_guide(self):
        g = (PLUGIN / "hermes_artifacts" / "types" / "design-system" / "GUIDE.md").read_text("utf-8")
        for s in ("design-system.json", "tokens.json", "default_design_system", "base=true", "README.md"):
            self.assertIn(s, g)

    def test_content_is_in_the_users_language(self):
        import importlib.util
        spec = importlib.util.spec_from_file_location("hermes_artifacts_plugin", PLUGIN / "__init__.py",
                                                      submodule_search_locations=[str(PLUGIN)])
        plugin = sys.modules.get("hermes_artifacts_plugin")
        if plugin is None:
            plugin = importlib.util.module_from_spec(spec)
            sys.modules["hermes_artifacts_plugin"] = plugin
            spec.loader.exec_module(plugin)
        for kind in ("page", "dashboard", "slides", "doc", "sheet", "design", "motion", "design-system"):
            out = json.loads(plugin._guide({"type": kind}))
            self.assertIn("language the user asked in", out["language"], kind)
        pub = [t for t in plugin.TOOLS if t[0] == "ha_publish"][0][1]
        self.assertIn("language the user asked in", json.dumps(pub))

    def test_the_system_while_coding(self):
        import importlib.util
        plugin = sys.modules.get("hermes_artifacts_plugin")
        if plugin is None:
            spec = importlib.util.spec_from_file_location("hermes_artifacts_plugin", PLUGIN / "__init__.py",
                                                          submodule_search_locations=[str(PLUGIN)])
            plugin = importlib.util.module_from_spec(spec)
            sys.modules["hermes_artifacts_plugin"] = plugin
            spec.loader.exec_module(plugin)
        store.settings_set("default_design_system", None)
        try:
            self.assertIsNone(plugin._view_context(session_id="none-open"))
            self.assertTrue(json.loads(plugin._ds_get({}))["design_system"]["none"])  # only a call shows it
            kiln = store.publish(path=str(ROOT / "examples" / "design-system"), title="Kiln", type="design-system")["id"]
            store.settings_set("default_design_system", kiln)
            self.assertIsNone(plugin._view_context(session_id="none-open"))  # no line per turn
            ds = json.loads(plugin._ds_get({}))["design_system"]
            self.assertTrue(ds["default"])
            self.assertIn("--ink", ds["tokens_css"])
            self.assertIn("components/bundle.js", ds["files"])
            work, saved = Path(tempfile.mkdtemp()), plugin._ctx
            plugin._ctx = types.SimpleNamespace(session_cwd=lambda: str(work))  # the chat's working directory
            out = work / "src" / "design-system"
            r = json.loads(plugin._ds_export({"dir": str(out)}))
            self.assertTrue(r["ok"], r)
            self.assertTrue((out / "tokens.css").is_file() and (out / "components" / "bundle.js").is_file())
            self.assertFalse(json.loads(plugin._ds_export({"dir": str(out)}))["ok"])  # not empty: no overwrite
            (out / "mine.txt").write_text("keep", encoding="utf-8")
            r = json.loads(plugin._ds_export({"dir": str(out), "overwrite": True, "only": ["tokens.css"]}))
            self.assertEqual(r["files"], ["tokens.css"])
            self.assertEqual((out / "mine.txt").read_text(encoding="utf-8"), "keep")
            self.assertIn("ha_design_system_get", [t[0] for t in plugin.TOOLS])
        finally:
            plugin._ctx = saved if "saved" in locals() else plugin._ctx
            store.settings_set("default_design_system", None)

    def test_a_card_saved_before_the_rename_reads_with_the_new_tool_name(self):
        import importlib.util
        plugin = sys.modules.get("hermes_artifacts_plugin")
        if plugin is None:
            spec = importlib.util.spec_from_file_location("hermes_artifacts_plugin", PLUGIN / "__init__.py",
                                                          submodule_search_locations=[str(PLUGIN)])
            plugin = importlib.util.module_from_spec(spec)
            sys.modules["hermes_artifacts_plugin"] = plugin
            spec.loader.exec_module(plugin)
        kiln = store.publish(path=str(EXAMPLE), title="Kiln", type="design-system")["id"]
        card = next(p for p in store.list_files(kiln) if p.startswith("api/assets/"))
        f = store.version_dir(kiln, 1) / card
        self.assertIn("(`ha_read` with `path`)", f.read_text("utf-8"))  # a new save writes the new name
        f.write_text(f.read_text("utf-8").replace("`ha_read`", "`artifact_read`"), encoding="utf-8")
        text = json.loads(plugin._read({"id": kiln, "path": card}))["content"]
        self.assertIn("(`ha_read` with `path`)", text)
        self.assertNotIn("artifact_read", text)

    def test_an_artifact_keeps_the_version_it_was_built_on(self):
        import importlib.util
        plugin = sys.modules.get("hermes_artifacts_plugin")
        if plugin is None:
            spec = importlib.util.spec_from_file_location("hermes_artifacts_plugin", PLUGIN / "__init__.py",
                                                          submodule_search_locations=[str(PLUGIN)])
            plugin = importlib.util.module_from_spec(spec)
            sys.modules["hermes_artifacts_plugin"] = plugin
            spec.loader.exec_module(plugin)
        store.settings_set("default_design_system", None)
        try:
            ds = store.publish(path=str(ROOT / "examples" / "design-system"), title="Kiln", type="design-system")["id"]
            t1 = json.loads(store.read_file(ds, "tokens.json").decode("utf-8"))
            t2 = json.loads(json.dumps(t1)); t2["color"]["tokens"][0]["value"] = {"light": "#000000", "dark": "#111111"}
            store.publish(aid=ds, base=True, files={"tokens.json": t2})
            v1 = api.design_system(ds, 1)
            self.assertEqual((v1["version"], v1["latest"]), (1, 2))
            self.assertEqual(v1["tokens"]["color"]["tokens"][0]["value"], t1["color"]["tokens"][0]["value"])
            self.assertEqual(api.design_system(ds)["version"], 2)
            self.assertEqual(api.design_system(ds, 99)["version"], 2)  # a version no longer kept: the latest
            deck = store.publish(title="D", type="slides", files={"deck.json": {"title": "D", "slides": [], "designSystem": {"id": ds, "version": 1}}})["id"]
            moved = json.loads(plugin._read({"id": deck}))["design_system_changed"]
            self.assertEqual((moved["built_on"], moved["latest"]), (1, 2))
            store.publish(aid=deck, base=True, files={"deck.json": {"title": "D", "slides": [], "designSystem": {"id": ds, "version": 2}}})
            self.assertNotIn("design_system_changed", json.loads(plugin._read({"id": deck})))
            dash = store.publish(title="B", type="dashboard", files={"dashboard.json": {"title": "B", "look": {"system": {"name": "Kiln", "id": ds, "version": 1}}}})["id"]
            self.assertIn("design_system_changed", json.loads(plugin._read({"id": dash})))
            g = json.loads(plugin._guide({"type": "slides"}))["design_system"]  # none default: name them
            self.assertTrue(g["none"])
            self.assertIn(ds, [s["id"] for s in g["systems"]])
            self.assertIn("ask", g["rule"])
        finally:
            store.settings_set("default_design_system", None)

    def test_the_guide_hands_over_the_default_system(self):
        import importlib.util
        plugin = sys.modules.get("hermes_artifacts_plugin")
        if plugin is None:
            spec = importlib.util.spec_from_file_location("hermes_artifacts_plugin", PLUGIN / "__init__.py",
                                                          submodule_search_locations=[str(PLUGIN)])
            plugin = importlib.util.module_from_spec(spec)
            sys.modules["hermes_artifacts_plugin"] = plugin
            spec.loader.exec_module(plugin)
        store.settings_set("default_design_system", None)
        try:
            self.assertTrue(json.loads(plugin._guide({"type": "slides"}))["design_system"]["none"])
            kiln = store.publish(path=str(ROOT / "examples" / "design-system"), title="Kiln", type="design-system")["id"]
            store.settings_set("default_design_system", kiln)
            ds = json.loads(plugin._guide({"type": "design"}))["design_system"]
            self.assertEqual(ds["id"], kiln)
            self.assertIn("Kiln", ds["readme"])
            self.assertNotIn("@generated", ds["readme"])
            self.assertIn("--ink", ds["tokens"])
            self.assertIn("Button", ds["components"].split(", "))  # names only: a card is one read away
            self.assertIn("never made-up", ds["rule"])
            self.assertNotIn("design_system", json.loads(plugin._guide({"type": "doc"})))
            out = json.loads(plugin._publish({"type": "slides", "title": "d", "open": False,
                                              "files": {"deck.json": {"title": "d", "slides": []}}}))
            self.assertEqual(out["design_system"]["id"], kiln)
            # each type is handed only what it uses: a dashboard and a film take values, a deck no components
            dash = json.loads(plugin._guide({"type": "dashboard"}))["design_system"]
            self.assertEqual(sorted(dash), ["id", "rule", "title", "tokens", "version"])
            film = json.loads(plugin._guide({"type": "motion"}))["design_system"]
            self.assertNotIn("readme", film)
            deck = json.loads(plugin._guide({"type": "slides"}))["design_system"]
            self.assertIn("readme", deck)
            self.assertNotIn("components", deck)
            self.assertLess(len(json.dumps(dash)), len(json.dumps(deck)))
            self.assertLess(len(json.dumps(deck)), len(json.dumps(ds)))
            # a deck that wears a system gets no reminder
            out = json.loads(plugin._publish({"type": "slides", "title": "d2", "open": False,
                                              "files": {"deck.json": {"title": "d", "slides": [], "designSystems": [kiln]}}}))
            self.assertNotIn("design_system", out)
        finally:
            store.settings_set("default_design_system", None)

    def test_a_publish_shown_in_the_desktop_hands_over_its_chat_card(self):
        import importlib.util
        plugin = sys.modules.get("hermes_artifacts_plugin")
        if plugin is None:
            spec = importlib.util.spec_from_file_location("hermes_artifacts_plugin", PLUGIN / "__init__.py",
                                                          submodule_search_locations=[str(PLUGIN)])
            plugin = importlib.util.module_from_spec(spec)
            sys.modules["hermes_artifacts_plugin"] = plugin
            spec.loader.exec_module(plugin)
        real = plugin._broadcast
        try:
            plugin._broadcast = lambda event, payload: True
            out = json.loads(plugin._publish({"title": "Card", "html": "<p>x</p>"}))
            self.assertIn(f'::artifact{{id="{out["id"]}"}}', out["card"])
            plugin._broadcast = lambda event, payload: False  # no desktop: no card line to print raw
            self.assertNotIn("card", json.loads(plugin._publish({"title": "Card 2", "html": "<p>x</p>"})))
            self.assertNotIn("card", json.loads(plugin._publish({"title": "Card 3", "html": "<p>x</p>", "open": False})))
        finally:
            plugin._broadcast = real

    def test_the_system_is_copied_into_what_wears_it(self):
        kiln = store.publish(path=str(EXAMPLE), title="Kiln", type="design-system")["id"]
        canvas = store.publish(title="C", type="design", files={
            "canvas.json": {"v": 3, "title": "C", "boards": {}, "order": [], "designSystems": [kiln]},
            "Main.dc.html": "<!doctype html><p>x</p>"})["id"]
        rec = json.loads(store.read_file(canvas, "canvas.json").decode("utf-8"))["designSystems"][0]
        self.assertEqual((rec["artifact"], rec["version"], rec["namespace"], rec["title"]), (kiln, 1, "kiln", "Kiln"))
        self.assertTrue(rec["copiedAt"])
        files = store.list_files(canvas)
        for p in ("ds/kiln/tokens.json", "ds/kiln/tokens.css", "ds/kiln/components/bundle.css",
                  "ds/kiln/components/bundle.js", "ds/kiln/assets/Marks/kiln-mark.svg"):
            self.assertIn(p, files)
        # the system moves on (and is then deleted): the copy stays as it was
        t = json.loads(store.read_file(kiln, "tokens.json").decode("utf-8"))
        before = store.read_file(canvas, "ds/kiln/tokens.json")
        t["color"]["tokens"][0]["value"] = {"light": "#000000", "dark": "#111111"}
        store.publish(aid=kiln, base=True, files={"tokens.json": t})
        store.publish(aid=canvas, base=True, files={"Main.dc.html": "<!doctype html><p>y</p>"})
        self.assertEqual(store.read_file(canvas, "ds/kiln/tokens.json"), before)
        self.assertEqual(json.loads(store.read_file(canvas, "canvas.json").decode("utf-8"))["designSystems"][0], rec)
        # named again, by id alone, even in a publish that brings every file anew: the copy and its version stay
        store.publish(aid=canvas, base=True, files={"canvas.json": {"v": 3, "title": "C", "boards": {}, "order": [], "designSystems": [kiln]}})
        self.assertEqual(json.loads(store.read_file(canvas, "canvas.json").decode("utf-8"))["designSystems"][0], rec)
        store.publish(aid=canvas, files={"canvas.json": {"v": 3, "title": "C", "boards": {}, "order": [], "designSystems": [kiln]},
                                         "Main.dc.html": "<!doctype html><p>z</p>"})
        self.assertEqual(json.loads(store.read_file(canvas, "canvas.json").decode("utf-8"))["designSystems"][0], rec)
        self.assertEqual(store.read_file(canvas, "ds/kiln/tokens.json"), before)
        # asked to update: the latest version
        store.publish(aid=canvas, base=True, files={"canvas.json": {"v": 3, "title": "C", "boards": {}, "order": [], "designSystems": [{"artifact": kiln, "update": True}]}})
        self.assertEqual(json.loads(store.read_file(canvas, "canvas.json").decode("utf-8"))["designSystems"][0]["version"], 2)
        self.assertNotEqual(store.read_file(canvas, "ds/kiln/tokens.json"), before)
        # a deck: no component bundle (slides cannot run one); an older index is brought over
        deck = store.publish(title="D", type="slides", files={"deck.json": {"title": "D", "slides": [], "designSystem": {"id": kiln, "version": 1, "theme": "dark"}}})["id"]
        d = json.loads(store.read_file(deck, "deck.json").decode("utf-8"))
        self.assertNotIn("designSystem", d)
        self.assertEqual((d["designSystems"][0]["version"], d["designSystems"][0]["theme"]), (1, "dark"))
        self.assertNotIn("ds/kiln/components/bundle.js", store.list_files(deck))
        self.assertIn("ds/kiln/tokens.json", store.list_files(deck))
        store.delete(kiln)
        store.publish(aid=deck, base=True, files={"notes.txt": "x"})
        self.assertIn("ds/kiln/tokens.json", store.list_files(deck))
        # dropping the record drops the copy
        store.publish(aid=deck, base=True, files={"deck.json": {"title": "D", "slides": []}})
        self.assertFalse([f for f in store.list_files(deck) if f.startswith("ds/")])

    def test_a_type_may_have_its_own_default_or_none(self):
        import importlib.util
        plugin = sys.modules.get("hermes_artifacts_plugin")
        if plugin is None:
            spec = importlib.util.spec_from_file_location("hermes_artifacts_plugin", PLUGIN / "__init__.py",
                                                          submodule_search_locations=[str(PLUGIN)])
            plugin = importlib.util.module_from_spec(spec)
            sys.modules["hermes_artifacts_plugin"] = plugin
            spec.loader.exec_module(plugin)
        try:
            a = store.publish(path=str(EXAMPLE), title="Kiln", type="design-system")["id"]
            b = store.publish(path=str(EXAMPLE), title="Other", type="design-system")["id"]
            store.settings_set("default_design_system", a)
            r = api.handle("POST", "design-system-for", {}, {"type": "slides", "id": b})
            self.assertEqual(r["design_system_for"], {"slides": b})
            self.assertEqual(json.loads(plugin._guide({"type": "slides"}))["design_system"]["id"], b)
            self.assertEqual(json.loads(plugin._guide({"type": "design"}))["design_system"]["id"], a)
            api.handle("POST", "design-system-for", {}, {"type": "motion", "id": "none"})
            self.assertNotIn("design_system", json.loads(plugin._guide({"type": "motion"})))  # nothing to read, nothing offered
            with self.assertRaises(api.ApiError):
                api.handle("POST", "design-system-for", {}, {"type": "doc", "id": a})
            store.delete(b)
            self.assertEqual(store.default_design_system("slides"), a)
            api.handle("POST", "design-system-for", {}, {"type": "motion", "id": None})
            self.assertEqual(store.default_design_system("motion"), a)
        finally:
            store.settings_set("default_design_system", None)
            store.settings_set("design_system_for", None)


class SaveTests(unittest.TestCase):
    def setUp(self):
        self.aid = store.publish(title="DS", type="design-system", files={
            "design-system.json": {"v": 3, "title": "DS", "namespace": "DS", "libraries": [], "groups": [], "assetGroups": {}},
            "tokens.json": {"color": {"tokens": [{"name": "ink", "value": "#111111"}]}},
            "README.md": "# DS\n"})["id"]

    def test_the_page_saves_its_own_paths(self):
        r = op(self.aid, "save", base_version=1, files={
            "tokens.json": json.dumps({"color": {"tokens": [{"name": "ink", "value": "#222222", "usage": "Text."}]}}),
            "README.md": "# DS\n\nNew rules.\n",
            "voice.md": "# Voice\n",
            "components/Button/README.md": "# Button\n\nOne action.\n",
            "assets/Logos/mark.png": "data:image/png;base64," + PNG,
            "assets/Photo_shoots/studio-1.webp": "data:image/webp;base64," + PNG,
            "design-system.json": json.dumps({"v": 3, "title": "DS", "groups": ["Logos"],
                                              "assetGroups": {"Logos": {"name": "Logos", "order": ["mark.png"]}}})})
        self.assertTrue(r["ok"], r)
        self.assertEqual(r["version"], 2)
        vdir = store.version_dir(self.aid)
        self.assertEqual((vdir / "assets" / "Logos" / "mark.png").read_bytes()[:4], b"\x89PNG")  # stored as binary
        self.assertIn("New rules.", (vdir / "README.md").read_text("utf-8"))
        self.assertTrue((vdir / "voice.md").is_file())
        c = render.content_json(vdir)
        self.assertTrue(c["assets/Logos/mark.png"].startswith("data:image/png;base64,"))

    def test_line_endings_are_stored_as_sent(self):
        # Live 0.20.1 (Windows): an undo sent a README's "\r\n" back, stored as "\r\r\n" and read as doubled breaks.
        op(self.aid, "save", base_version=1, files={"voice.md": "# Voice\r\n\r\nWarm.\r\n", "README.md": "# DS\r\n\r\nRules.\r\n"})
        vdir = store.version_dir(self.aid)
        self.assertEqual((vdir / "voice.md").read_bytes(), b"# Voice\r\n\r\nWarm.\r\n")
        self.assertEqual((vdir / "tokens.css").read_bytes().count(b"\r"), 0)  # what the server writes: "\n" on every OS
        self.assertTrue((vdir / "README.md").read_bytes().startswith(b"# DS\n\nRules.\n"))

    def test_what_the_page_may_not_save(self):
        for files in ({"components/bundle.js": "window.x=1"}, {"components/Button/preview.html": "<p>x</p>"},
                      {"components/bundle.css": "a{}"}, {"tokens.css": ":root{}"}, {"fonts/a.exe": "data:font/woff2;base64,AA"},
                      {"assets/Logos/brief.pdf": "data:application/pdf;base64,AA"}, {"assets/Logos/x/README.md": "x"},
                      {"assets/Logos/mark.png": "data:text/html;base64,PGI+"}, {"assets/Logos/mark.png": "not a data uri"},
                      {"assets/mark.png": "data:image/png;base64," + PNG}, {"docs/notes.md": "x"}, {"../x.md": "x"},
                      {"components/Button/x/README.md": "x"}, {"index.html": "<p>x</p>"}, {".env.md": "x"},
                      {"assets/Photo shoots/a.png": "data:image/png;base64," + PNG}):  # no spaces in stored paths
            with self.assertRaises(api.ApiError, msg=files):
                op(self.aid, "save", files=files)

    SVG = ('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10">'
           '<defs><linearGradient id="g"><stop offset="0"/></linearGradient></defs>'
           '<rect width="10" height="10" fill="url(#g)"/><use xlink:href="#g"/>'
           '<image href="data:image/png;base64,' + PNG + '"/></svg>')

    def test_a_static_svg_saves_as_text(self):
        uri = "data:image/svg+xml;base64," + base64.b64encode(self.SVG.encode()).decode()
        r = op(self.aid, "save", base_version=1, files={"assets/Logos/mark.svg": uri, "assets/Logos/plain.svg": self.SVG,
                                                         "assets/Logos/mark.png": "data:image/png;base64," + PNG})
        self.assertTrue(r["ok"], r)
        vdir = store.version_dir(self.aid)
        self.assertEqual((vdir / "assets" / "Logos" / "mark.svg").read_text("utf-8"), self.SVG)
        self.assertEqual((vdir / "assets" / "Logos" / "plain.svg").read_text("utf-8"), self.SVG)
        self.assertEqual((vdir / "assets" / "Logos" / "mark.png").read_bytes()[:4], b"\x89PNG")
        c = render.content_json(vdir)
        self.assertIn("assets/Logos/mark.svg", c)
        self.assertIn("<svg", c["assets/Logos/mark.svg"] if not c["assets/Logos/mark.svg"].startswith("data:")
                      else base64.b64decode(c["assets/Logos/mark.svg"].split(",", 1)[1]).decode())

    def test_an_unsafe_svg_is_refused(self):
        ns = 'xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"'
        bad = [f'<svg {ns}><script>alert(1)</script></svg>',
               f'<svg {ns}><foreignObject><div/></foreignObject></svg>',
               f'<svg {ns}><iframe src="x"/></svg>', f'<svg {ns}><embed src="x"/></svg>', f'<svg {ns}><object data="x"/></svg>',
               f'<svg {ns} onload="alert(1)"/>', f'<svg {ns}><rect onClick="alert(1)"/></svg>',
               f'<svg {ns}><a href="javascript:alert(1)"><rect/></a></svg>',
               f'<svg {ns}><a xlink:href="  JaVaScRiPt:alert(1)"><rect/></a></svg>',
               f'<svg {ns}><a href="java&#9;script:alert(1)"><rect/></a></svg>',
               f'<svg {ns}><use href="https://evil.example/x.svg#a"/></svg>',
               f'<svg {ns}><image href="data:text/html;base64,PGI+"/></svg>',
               f'<svg {ns}><set attributeName="href" to="javascript:alert(1)"/></svg>',
               '<!DOCTYPE svg [<!ENTITY x "y">]><svg xmlns="http://www.w3.org/2000/svg">&x;</svg>',
               '<?xml-stylesheet href="https://evil.example/a.css"?><svg xmlns="http://www.w3.org/2000/svg"/>',
               '<html xmlns="http://www.w3.org/1999/xhtml"/>', '<svg><rect></svg>', "not xml",
               "data:image/svg+xml;base64,!!!", "data:text/html;base64,PGI+"]
        for svg in bad:
            with self.assertRaises(api.ApiError, msg=svg):
                op(self.aid, "save", files={"assets/Logos/x.svg": svg})
        self.assertEqual(len(store.get_meta(self.aid)["versions"]), 1)

    def test_an_svg_over_the_cap_is_refused(self):
        big = '<svg xmlns="http://www.w3.org/2000/svg"><desc>' + "x" * (2 * 1024 * 1024) + "</desc></svg>"
        with self.assertRaises(api.ApiError):
            op(self.aid, "save", files={"assets/Logos/big.svg": big})
        with self.assertRaises(api.ApiError):
            op(self.aid, "save", files={"assets/Logos/big.svg": "data:image/svg+xml;base64," + base64.b64encode(big.encode()).decode()})

    def test_only_design_system_assets_take_svg(self):
        svg = '<svg xmlns="http://www.w3.org/2000/svg"/>'
        for path in ("fonts/a.svg", "a.svg", "components/Button/a.svg"):
            with self.assertRaises(api.ApiError, msg=path):
                op(self.aid, "save", files={path: svg})
        import re
        for typ, pat in api._SAVE_PATHS.items():  # no other type's save paths take an SVG
            if typ != "design-system":
                for path in ("img/a.svg", "uploads/a.svg", "a.svg", "assets/Logos/a.svg"):
                    self.assertIsNone(re.match(pat, path), (typ, path))

    def test_the_page_comments_through_the_host(self):
        js = (PLUGIN / "hermes_artifacts" / "types" / "design-system" / "ds-page.js").read_text("utf-8")
        self.assertIn("window.hermes.comment({ selector: anchor", js)
        self.assertIn('window.hermes.on("flash"', js)
        for kind in ("token:", "style:", "component:", "asset:", "section:"):
            self.assertIn('"' + kind, js)

    def test_a_save_answers_what_the_server_generated(self):
        r = op(self.aid, "save", base_version=1, files={
            "tokens.json": json.dumps({"color": {"tokens": [{"name": "paper", "value": "#fafafa"}]}}),
            "assets/Logos/README.md": "Marks on paper only.\n"})
        self.assertTrue(r["ok"], r)
        self.assertIn("--paper: #fafafa;", r["generated"]["tokens.css"])
        self.assertIn("api/tokens.md", r["generated"])
        self.assertIn(dsbuild.README_MARK, r["generated"]["README.md"])
        self.assertTrue((store.version_dir(self.aid) / "assets" / "Logos" / "README.md").is_file())  # a set's notes save
        r = op(self.aid, "save", base_version=2, files={"assets/Logos/README.md": None})
        self.assertFalse((store.version_dir(self.aid) / "assets" / "Logos" / "README.md").exists())

    def test_a_rename_is_the_index_title(self):
        api.handle("POST", f"artifacts/{self.aid}/meta", {}, {"title": "Kiln"})
        vdir = store.version_dir(self.aid)
        self.assertEqual(json.loads((vdir / "design-system.json").read_text("utf-8"))["title"], "Kiln")
        self.assertTrue((vdir / "tokens.css").read_text("utf-8").startswith("/* Kiln — generated"))
        self.assertEqual(store.get_meta(self.aid)["title"], "Kiln")
        self.assertTrue((vdir / "README.md").read_text("utf-8").startswith("# Kiln\n"))  # live 0.20.1: "# DS" stayed
        store.publish(aid=self.aid, base=True, files={"README.md": "# Our brand\n"})
        api.handle("POST", f"artifacts/{self.aid}/meta", {}, {"title": "Clay"})  # a heading of its own is left as written
        self.assertTrue((store.version_dir(self.aid) / "README.md").read_text("utf-8").startswith("# Our brand\n"))
        store.publish(aid=self.aid, base=True, files={"README.md": "# x\n"}, title="Ember")  # an agent's title too
        self.assertEqual(json.loads((store.version_dir(self.aid) / "design-system.json").read_text("utf-8"))["title"], "Ember")

    def test_an_edit_leaves_the_artifacts_name_alone(self):
        store.update_meta(self.aid, title="Shop brand")  # the index still says its own
        tokens = json.dumps({"color": {"tokens": [{"name": "paper", "value": "#fafafa"}]}})
        self.assertTrue(op(self.aid, "save", base_version=1, files={"tokens.json": tokens})["ok"])
        self.assertEqual(store.get_meta(self.aid)["title"], "Shop brand")
        index = json.loads((store.version_dir(self.aid) / "design-system.json").read_text("utf-8"))
        store.publish(aid=self.aid, base=True, files={"design-system.json": {**index, "title": "Kiln"}})  # its title edited
        self.assertEqual(store.get_meta(self.aid)["title"], "Kiln")

    def test_a_system_without_a_readme_gets_one_marked_generated(self):
        m = store.publish(title="Bare", type="design-system", files={
            "design-system.json": {"v": 3, "title": "Bare"}, "tokens.json": {"color": {"tokens": [{"name": "ink", "value": "#111"}]}}})
        self.assertIn(dsbuild.README_MARK, (store.version_dir(m["id"]) / "README.md").read_text("utf-8"))
        self.assertIn("README.md", store.get_meta(m["id"])["versions"][-1].get("derived", []))

    def test_tokens_metadata_is_not_a_name_to_value_map(self):
        m = store.publish(title="Meta", type="design-system", files={
            "design-system.json": {"v": 3, "title": "Meta"},
            "tokens.json": {"meta": {"source": "repo"}, "color": {"tokens": [{"name": "ink", "value": "#111"}]}}})
        self.assertEqual(m["type"], "design-system")
        with self.assertRaises(ValueError):
            store.publish(title="Map", type="design-system", files={
                "design-system.json": {"v": 3, "title": "Map"}, "tokens.json": {"color": {"brand": {"$value": "#f00"}}}})

    def test_stale_base_is_a_conflict(self):
        op(self.aid, "save", base_version=1, files={"README.md": "# a\n"})
        r = op(self.aid, "save", base_version=1, files={"README.md": "# b\n"})
        self.assertTrue(r["conflict"])


class DefaultTests(unittest.TestCase):
    def setUp(self):
        store.settings_set("default_design_system", None)
        self.ds = store.publish(path=str(EXAMPLE), title="Kiln", type="design-system")["id"]
        self.page = store.publish(title="p", files={"index.html": "<p>x</p>"})["id"]

    def tearDown(self):
        store.settings_set("default_design_system", None)

    def test_get_and_default(self):
        self.assertEqual(op(self.page, "ds.get"), {"none": True})
        got = op(self.page, "ds.get", id=self.ds)  # any page may build on a named system
        self.assertEqual(got["id"], self.ds)
        self.assertEqual(got["title"], "Kiln")
        self.assertIn(".kl-btn", got["css"])
        self.assertEqual(got["tokens"]["color"]["themes"][0]["id"], "light")
        self.assertIn("Content fundamentals", got["readme"])

        self.assertEqual(op(self.ds, "ds.default", on=True)["default"], self.ds)
        self.assertEqual(op(self.page, "ds.get")["id"], self.ds)  # no id: the default
        self.assertEqual(store.settings()["default_design_system"], self.ds)

        self.assertIsNone(op(self.ds, "ds.default", on=False)["default"])
        self.assertEqual(op(self.page, "ds.get"), {"none": True})

    def test_only_a_design_system_can_be_the_default(self):
        with self.assertRaises(api.ApiError):
            op(self.page, "ds.default", on=True)

    def test_artifact_list_names_the_default(self):
        import importlib.util
        spec = importlib.util.spec_from_file_location("hermes_artifacts_plugin", PLUGIN / "__init__.py",
                                                      submodule_search_locations=[str(PLUGIN)])
        p = importlib.util.module_from_spec(spec)
        sys.modules["hermes_artifacts_plugin"] = p
        spec.loader.exec_module(p)
        op(self.ds, "ds.default", on=True)
        out = json.loads(p._list({"type": "design-system"}))
        self.assertEqual(out["default_design_system"], self.ds)
        self.assertTrue(all(a["type"] == "design-system" for a in out["artifacts"]))
        self.assertNotIn("design_system_for", out)
        try:
            store.settings_set("design_system_for", {"slides": "none"})
            self.assertEqual(json.loads(p._list({"type": "design-system"}))["design_system_for"], {"slides": "none"})
        finally:
            store.settings_set("design_system_for", None)

    def test_the_page_asks_whether_it_is_the_default(self):
        self.assertIsNone(op(self.ds, "ds.default")["default"])  # no `on`: a question, nothing set
        op(self.ds, "ds.default", on=True)
        self.assertEqual(op(self.ds, "ds.default")["default"], self.ds)
        self.assertEqual(store.settings()["default_design_system"], self.ds)

    def test_a_publish_lists_what_it_dropped(self):
        import importlib.util
        spec = importlib.util.spec_from_file_location("hermes_artifacts_plugin", PLUGIN / "__init__.py",
                                                      submodule_search_locations=[str(PLUGIN)])
        p = sys.modules.get("hermes_artifacts_plugin") or importlib.util.module_from_spec(spec)
        if "hermes_artifacts_plugin" not in sys.modules:
            sys.modules["hermes_artifacts_plugin"] = p
            spec.loader.exec_module(p)
        tokens = {"color": {"tokens": [{"name": "ok", "value": "#111"}, {"name": "bad", "value": "red"}]
                            + [{"name": f"n{i}", "value": "var(--x)"} for i in range(25)]}}
        m = store.publish(title="Drops", type="design-system", files={"design-system.json": {"v": 3, "title": "Drops"}, "tokens.json": tokens})
        out = p._ds_dropped(m["id"])
        self.assertEqual(len(out["dropped"]), 20)
        self.assertTrue(any(d.startswith("bad") or "bad" in d for d in out["dropped"]))
        self.assertTrue(out["dropped_more"].startswith("6 more"))


@unittest.skipUnless(shutil.which("node"), "node is not installed")
class CompileTests(unittest.TestCase):
    """dsKit.compile against the format's drop rules (run in node)."""

    def run_js(self, tokens, expr):
        js = ("global.window = global; require(%s); var t = %s; var r = dsKit.compile(t); "
              "process.stdout.write(JSON.stringify(%s));") % (
            json.dumps(str(PLUGIN / "hermes_artifacts" / "types" / "_kit" / "ds.js")), json.dumps(tokens), expr)
        out = subprocess.run(["node", "-e", js], capture_output=True, text=True, timeout=30)
        self.assertEqual(out.returncode, 0, out.stderr)
        return json.loads(out.stdout)

    def test_example_compiles_clean(self):
        tokens = json.loads((EXAMPLE / "tokens.json").read_text("utf-8"))
        r = self.run_js(tokens, "{css: r.css, problems: r.problems, themes: dsKit.themes(t)}")
        self.assertEqual(r["problems"], [])
        self.assertEqual(r["themes"], [{"id": "light", "name": "Light"}, {"id": "dark", "name": "Dark"}])
        css = r["css"]
        self.assertIn(':root, [data-theme="light"] {\n  --bone: #f6f1e9;', css)
        self.assertIn('[data-theme="dark"] {\n  --bone: #1b1916;', css)
        self.assertIn("--focus: var(--ink);", css.split('[data-theme="dark"]')[1])  # aliases re-declared per theme
        self.assertIn("--space-4: 16px;", css)
        self.assertIn("--font-serif:", css)
        self.assertIn(".label {", css)

    def test_drops(self):
        tokens = {"color": {"themes": [{"id": "light"}, {"id": "dark"}], "tokens": [
            {"name": "ok", "value": {"light": "#ABC", "dark": "rgb(1 2 3 / 50%)"}},
            {"name": "named", "value": "red"}, {"name": "v", "value": "var(--x)"}, {"name": "mix", "value": "color-mix(in srgb, #fff, #000)"},
            {"name": "self", "value": "{self}"}, {"name": "missing", "value": "{nope}"}, {"name": "ok", "value": "#000"},
            {"name": "bad name", "value": "#000"}, {"name": "later", "value": {"dark": "#123456"}}]},
            "type": {"families": {"Sans": "Inter, sans-serif", "bad": "x;y"},
                     "groups": [{"name": "T", "family": "sans", "styles": [{"name": "body", "fontSize": 15, "lineHeight": 1.4, "fontWeight": "bold"},
                                                                         {"name": "big", "fontSize": "huge"}]}]},
            "spacing": {"tokens": [{"name": "space-1.5", "value": "6px"}, {"name": "ok", "value": "4px"}, {"name": "auto", "value": "auto"}]},
            "zIndex": {"tokens": [{"name": "z-top", "value": "100"}, {"name": "z-url", "value": "url(x)"}]},
            "opacity": {"brand": {"$value": 1}}}
        r = self.run_js(tokens, "{css: r.css, dropped: r.problems.map(function (p) { return p.family + '/' + p.name; })}")
        css, dropped = r["css"], r["dropped"]
        for name in ("color/named", "color/v", "color/mix", "color/self", "color/missing", "color/ok", "color/bad name",
                     "type/bad", "type/big", "spacing/ok", "spacing/auto", "zIndex/z-url", "opacity/"):
            self.assertIn(name, dropped)
        self.assertIn("--ok: #abc;", css)                    # hex lowercased
        self.assertIn("--later: #123456;", css)              # a value only in a later theme is borrowed for the first
        self.assertIn("--space-1\\.5: 6px;", css)            # dots escaped
        self.assertIn("--z-top: 100;", css)
        self.assertIn("font-size: 15px;", css)
        self.assertIn("line-height: 1.4;", css)
        self.assertIn("font-weight: 700;", css)
        self.assertNotIn("--named", css)
        self.assertNotIn("--self", css)


class VersionWordsTests(unittest.TestCase):
    """Live 0.20.1: a design system's Versions rows said "Changed 1 files"; they say what the edit did."""

    def test_a_versions_row_says_what_changed_in_the_system(self):
        from hermes_artifacts import history
        aid = store.publish(path=str(EXAMPLE), title="Kiln", type="design-system")["id"]
        tokens = json.loads((EXAMPLE / "tokens.json").read_text(encoding="utf-8"))
        color = tokens["color"]["tokens"]

        def edit(fn=None, readme=None):
            if fn:
                fn()
            files = {"tokens.json": json.dumps(tokens)}
            if readme:
                files["README.md"] = readme
            store.publish(aid=aid, base=True, files=files, by="user")
            return history.versions(aid)[0]["summary"]["things"]

        def recolor():
            ink = next(t for t in color if t["name"] == "ink-muted")
            ink["value"] = dict(ink["value"], dark="#123456")
        self.assertEqual(edit(recolor), [{"t": "ds-changed", "name": "ink-muted", "theme": "Dark"}])

        def rename():
            next(t for t in color if t["name"] == "ink")["name"] = "ink-strong"
        self.assertEqual(edit(rename), [{"t": "ds-renamed", "name": "ink", "to": "ink-strong"}])

        def drop_glaze():
            color[:] = [t for t in color if not t["name"].startswith("glaze")]
        self.assertEqual(edit(drop_glaze), [{"t": "ds-group-deleted", "name": "glaze"}])
        own = (EXAMPLE / "README.md").read_text(encoding="utf-8")
        self.assertEqual(edit(readme=own.replace("\n", "\n\nA new line.\n", 1)), [{"t": "ds-readme"}])

        def many():
            color.extend({"name": f"extra-{i}", "value": "#000000"} for i in range(5))
        self.assertEqual(edit(many)[-1], {"t": "ds-more", "n": 2})

        # A publish that says what it did (a new description) is said in its own words; the same one again is not.
        store.publish(aid=aid, base=True, files={"notes.md": "# Notes\n"}, description="  Added the notes  ")
        self.assertEqual(history.versions(aid)[0]["summary"], {"what": "described", "text": "Added the notes"})
        store.publish(aid=aid, base=True, files={"notes.md": "# Notes 2\n"}, description="  Added the notes  ")
        self.assertEqual(history.versions(aid)[0]["summary"]["what"], "edited")


class LiveFixTests(unittest.TestCase):
    """Live 0.20.1: the Add colour dialog took a Dark value that is no colour, the README editor kept a typed "## "
    as text and Enter at a block's end made a bare div, and a group's delete asked in a small menu."""

    def test_the_colour_dialog_the_readme_shortcuts_and_the_delete_dialog(self):
        sys.path.insert(0, str(ROOT / "tests"))
        import _browser as B
        if not B.AVAILABLE:
            self.skipTest("Chrome or node is not installed")
        host = B.Host()
        try:
            aid = store.publish(path=str(EXAMPLE), title="Kiln", type="design-system")["id"]
            r = B.drive(f"await api.size(1280, 760); await api.go({json.dumps(host.url(aid))}, 800); await api.sleep(1500)\n" + """
              const out = {}
              const set = (i, v) => api.frame(`(() => { const x = [...document.querySelectorAll(".ds-dlg-b input.ds-in")].filter(e => e.offsetParent)[${i}];
                x.value = ${JSON.stringify(v)}; x.dispatchEvent(new Event("input", {bubbles: true})) })()`)
              const addOff = () => api.frame('[...document.querySelectorAll(".ds-dlg-f button")].pop().disabled')
              await api.frame('document.querySelector(".ds-card[data-section=colors] .ds-head .ds-btn").click()'); await api.sleep(400)
              await set(0, "probe"); await set(1, "#112233"); await set(2, "zzz"); await api.sleep(200)
              out.badDark = [await addOff(), await api.frame('document.querySelector(".ds-dlg-note").textContent')]
              await set(2, "#445566"); await api.sleep(200)
              out.goodDark = await addOff()
              await api.key("Escape"); await api.sleep(300)
              await api.frame('document.querySelector(".ds-card[data-section=colors] .ds-h2row .ds-ib").click()'); await api.sleep(400)  // a group's delete (then its Add)
              out.deleteAsk = await api.frame('[!!document.querySelector(".ds-dlg"), !!document.querySelector(".kit-menu"), document.activeElement === document.querySelector(".ds-dlg-f button")]')
              await api.key("Escape"); await api.sleep(300)
              await api.clickIn('document.querySelector(".ds-card[data-section=overview] .ds-live p")')
              await api.frame(`(() => { const p = document.querySelector(".ds-card[data-section=overview] .ds-live p"), r = document.createRange();
                r.selectNodeContents(p); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r) })()`)
              await api.press("Enter", "Enter", 13, "\\r"); await api.type("## "); await api.type("Typed heading")
              await api.press("Enter", "Enter", 13, "\\r"); await api.type("- "); await api.type("typed item"); await api.sleep(200)
              out.readme = await api.frame('document.querySelector(".ds-card[data-section=overview] .ds-live").innerHTML')
              return out
            """)
        finally:
            host.close()
        self.assertIsNone(r.get("err"), r)
        out = r["out"]
        self.assertTrue(out["badDark"][0], out)
        self.assertIn("zzz", out["badDark"][1])
        self.assertFalse(out["goodDark"], out)
        self.assertEqual(out["deleteAsk"], [True, False, True])  # the shared dialog, Cancel focused
        self.assertIn("<h2>Typed heading</h2>", out["readme"])
        self.assertIn("<ul><li>typed item</li></ul>", out["readme"])


class RecheckFixTests(unittest.TestCase):
    """Live re-check 0.20.1: Enter in a README code block was saved without its line break, Backspace at the start of
    the paragraph after it deleted that paragraph, the type family list ignored the arrows and its Escape closed the
    whole dialog, and a component preview with no ground of its own was drawn on white in a dark theme."""

    README = "# Kiln\n\nBefore.\n\n```js\nconst a = 1;\nconst b = 2;\n```\n\nFinal paragraph.\n"

    def test_code_lines_block_edges_the_family_list_and_the_preview_ground(self):
        sys.path.insert(0, str(ROOT / "tests"))
        import _browser as B
        if not B.AVAILABLE:
            self.skipTest("Chrome or node is not installed")
        host = B.Host()
        try:
            aid = store.publish(path=str(EXAMPLE), title="Kiln", type="design-system")["id"]
            store.publish(aid=aid, base=True, files={"README.md": self.README})
            r = B.drive(f"await api.size(1280, 760); await api.scheme('dark'); await api.go({json.dumps(host.url(aid))}, 800); await api.sleep(1500)\n" + """
              const out = {}
              const caret = (sel, atEnd) => api.frame(`(() => { const live = document.querySelector(".ds-card[data-section=overview] .ds-live"); live.focus();
                const el = ${sel}, r = document.createRange(); r.selectNodeContents(el); r.collapse(${!atEnd});
                const s = getSelection(); s.removeAllRanges(); s.addRange(r) })()`)
              const blur = async () => { await api.frame('document.activeElement.blur()'); await api.sleep(1800) }
              await caret('live.querySelector("pre code")', true)
              await api.press("Enter", "Enter", 13, "\\r"); await api.type("const c = 3;")
              await api.press("Enter", "Enter", 13, "\\r"); await api.press("Tab", "Tab", 9); await api.type("x();")
              await blur()
              await caret('live.querySelector("pre").nextElementSibling', false)
              await api.key("Backspace", "Backspace", 8); await api.type("Z")
              await blur()
              out.ground = await api.frame('document.querySelector(".ds-frame").srcdoc.includes(":where(html[data-theme=\\\\"dark\\\\"]){background:")')
              await api.frame('document.querySelector(".ds-card[data-section=type] .ds-btn-add").click()'); await api.sleep(400)
              await api.frame('document.querySelector(".ds-dlg .kit-combo-btn").focus()')
              await api.press("Enter", "Enter", 13, "\\r"); await api.sleep(200)
              const at = () => api.frame('[document.activeElement.getAttribute("role"), document.activeElement.getAttribute("aria-activedescendant"), !!document.querySelector(".ds-dlg"), !!document.querySelector(".kit-combo-pop")]')
              out.opened = await at()
              await api.key("ArrowDown", "ArrowDown", 40); out.down = await at()
              await api.key("Escape", "Escape", 27); await api.sleep(200)
              out.escaped = await api.frame('[!!document.querySelector(".ds-dlg"), document.activeElement.classList.contains("kit-combo-btn"), !document.querySelector(".kit-combo-pop")]')
              await api.key("Escape", "Escape", 27); await api.sleep(200)
              await api.frame('document.querySelector("[data-nav=files]").click()'); await api.sleep(300)
              out.lit = await api.frame('[...document.querySelectorAll(".ds-nav-i.on")].map(b => b.dataset.nav)')
              return out
            """)
            readme = (store.version_dir(aid) / "README.md").read_text("utf-8")
        finally:
            host.close()
        self.assertIsNone(r.get("err"), r)
        out = r["out"]
        self.assertIn("const b = 2;\nconst c = 3;\n  x();Z\n```", readme)
        self.assertIn("\n\nFinal paragraph.\n", readme)
        self.assertTrue(out["ground"], out)
        self.assertEqual(out["opened"][0], "combobox")
        self.assertNotEqual(out["down"][1], out["opened"][1])  # the arrow moved the active option
        self.assertEqual(out["escaped"], [True, True, True])  # the list closed, the dialog stayed, the picker has the focus
        self.assertEqual(out["lit"], ["files"])  # Files open: the section under it is not lit as well


class UndoNoteTests(unittest.TestCase):
    def test_the_deleted_note_goes_with_its_step(self):
        sys.path.insert(0, str(ROOT / "tests"))
        import _browser as B
        if not B.AVAILABLE:
            self.skipTest("Chrome or node is not installed")
        host = B.Host()
        try:
            aid = store.publish(path=str(EXAMPLE), title="Kiln", type="design-system")["id"]
            r = B.drive(f"await api.size(1300, 800); await api.go({json.dumps(host.url(aid))}, 800); await api.sleep(1500)\n" + """
              const rows = () => api.frame('document.querySelectorAll(".ds-row-del").length'), note = () => api.frame('!!document.querySelector(".kit-toast-act")')
              // the rows are drawn again once the save is through, which takes longer on a busy machine
              const until = async (count, noted) => { for (let i = 0; i < 100 && (await rows() !== count || await note() !== noted); i++) await api.sleep(100) }
              const drop = async () => { const before = await rows(); await api.clickIn('document.querySelector(".ds-row-del")'); await until(before - 1, true) }
              const n = await api.frame('document.querySelectorAll(".ds-nav-i").length')
              for (let i = 0; i < n && !(await rows()); i++) { await api.frame('document.querySelectorAll(".ds-nav-i")[' + i + '].click()'); await api.sleep(300) }
              const seen = [], all = await rows(); await drop(); seen.push(await rows() - all, await note())
              await api.frame('document.activeElement.blur()'); await api.key('z', 'KeyZ', 90, 2); await until(all, false); seen.push(await rows() - all, await note())
              await drop(); await drop(); await api.frame('document.querySelector(".kit-toast-act").click()'); await until(all - 1, false); seen.push(await rows() - all, await note())
              return seen
            """)
        finally:
            host.close()
        self.assertIsNone(r.get("err"), r)
        self.assertEqual(r["out"], [-1, True, 0, False, -1, False])


class LayoutTests(unittest.TestCase):
    """The page laid out as its reference: the comments' top row, the nav, Files in 60 : 40, a row's menu on a right
    click, the Ask Hermes pill; an edit redraws the row it changed and loads no preview again."""

    def drive(self, script, hooks=None):
        sys.path.insert(0, str(ROOT / "tests"))
        import _browser as B
        if not B.AVAILABLE:
            self.skipTest("Chrome or node is not installed")
        host = B.Host()
        try:
            aid = self.aid = store.publish(path=str(EXAMPLE), title="Kiln", type="design-system")["id"]
            host.hooks["files"] = lambda: "".join(store.read_file(aid, name).decode() for name in ("tokens.json", "README.md"))
            for name, hook in (hooks or {}).items():
                host.hooks[name] = lambda hook=hook: hook(aid)
            r = B.drive(f"await api.size(1280, 760); await api.go({json.dumps(host.url(aid))}, 800); await api.sleep(1500); const out = {{}}\n" + """
              const set = (token, nth, value) => api.frame(`(() => { const x = document.querySelectorAll('.ds-row[data-token="${token}"] .ds-cin')[${nth}];
                x.focus(); x.value = ${JSON.stringify(value)}; x.dispatchEvent(new Event("change", {bubbles: true})); x.blur() })()`)
              const value = (token, nth) => api.frame(`document.querySelectorAll('.ds-row[data-token="${token}"] .ds-cin')[${nth}].value`)
              const until = async (expr) => { for (let i = 0; i < 300 && !(await api.frame(expr)); i++) await api.sleep(100) }
              // nothing is being saved or waits to be ("Saved" goes after 2 s)
              const settled = () => until('/^(Saved|Elmentve|$)/.test(document.querySelector(".ds-status").textContent)')
              // the words are in the latest version on the server (also when the page is gone)
              const stored = async (...words) => { for (let i = 0; i < 300; i++) { const now = await api.top('fetch("/hook/files").then(r => r.text())'); if (words.every(w => now.includes(w))) return; await api.sleep(100) } }
              // the page's nth save sent and stored, which takes longer on a busy machine
              const sent = async n => { for (let i = 0; i < 150 && await api.top('window.__ops.filter(o => o.op === "save").length') < n; i++) await api.sleep(100); await settled() }
              await until('!!document.querySelector(".ds-live p") && !!document.querySelector(".ds-row .ds-cin")')
              """ + script + "\nreturn out")
            tokens = json.loads((store.version_dir(aid) / "tokens.json").read_text("utf-8"))
        finally:
            host.close()
        self.assertIsNone(r.get("err"), r)
        self.assertEqual(r["logs"], [])
        return r["out"], {t["name"]: t["value"] for t in tokens["color"]["tokens"]}

    def test_edits_in_quick_succession_are_all_saved_and_only_their_rows_change(self):
        out, saved = self.drive("""
          await api.frame('document.querySelector("[data-nav=components]").click()'); await api.sleep(1500)
          await api.frame('window.__was = [...document.querySelectorAll(".ds-row, .ds-frame")]; window.__loads = 0; document.querySelectorAll(".ds-frame").forEach(f => f.addEventListener("load", () => window.__loads++))')
          await set("ink", 0, "#111111"); await set("clay", 0, "#222222"); await set("bone", 0, "#fefefe")
          out.now = [await value("ink", 0), await value("clay", 0), await value("bone", 0)]
          await api.sleep(3000); await settled()
          out.kept = await api.frame('[window.__was.every(e => e.isConnected), window.__loads]')
          await api.key("z", "KeyZ", 90, 2); await api.sleep(1200); await settled()
          out.undone = [await value("bone", 0), await value("clay", 0)]
        """)
        self.assertEqual([v.upper() for v in out["now"]], ["#111111", "#222222", "#FEFEFE"])
        self.assertEqual(out["kept"], [True, 0])
        self.assertEqual(out["undone"], ["#F6F1E9", "#222222"])
        self.assertEqual([saved["ink"]["light"], saved["clay"]["light"], saved["bone"]["light"].lower()], ["#111111", "#222222", "#f6f1e9"])

    # window.send of the test host answers a save as `how` says until heal(); typed(words): at the README's first text
    FAILING = """
          const fail = how => api.top(`window.__real = window.__real || send; window.send = (op, a) => op === "save" ? ${how} : __real(op, a); 1`), heal = () => api.top('window.send = window.__real; 1')
          const typed = async words => { await api.clickIn('document.querySelector(".ds-live p")'); await api.key("End", "End", 35); await api.type(words) }
          const shows = words => api.frame(`document.querySelector(".ds-live").textContent.includes("${words}")`), says = () => api.frame('document.querySelector(".ds-status").textContent')
          """

    def test_words_stay_and_are_sent_again_when_a_save_fails(self):
        out, saved = self.drive(self.FAILING + """
          await fail('Promise.reject(new Error("gateway unreachable"))')
          await typed(" MY OWN WORDS"); await api.sleep(2500); await until('/^(Not saved|Nincs mentve)/.test(document.querySelector(".ds-status").textContent)')
          out.down = [await shows("MY OWN WORDS"), await says(), await api.top('Object.values(localStorage).join().includes("MY OWN WORDS")')]
          await set("ink", 0, "#111111"); await api.sleep(300)
          out.next = [await value("ink", 0), await says()]
          await heal(); await settled()
          out.up = [await shows("MY OWN WORDS"), await value("ink", 0)]
          out.sessions = await api.top('[...new Set(window.__ops.filter(o => o.op === "save").map(o => o.args.edit))].length')
        """)
        self.assertEqual((out["down"][0], out["down"][2]), (True, True), out)
        self.assertRegex(out["down"][1] + out["next"][1], "^(Not saved|Nincs mentve){2}$")
        self.assertEqual((out["next"][0], out["up"]), ("#111111", [True, "#111111"]))
        self.assertIn("MY OWN WORDS", (store.version_dir(self.aid) / "README.md").read_text("utf-8"))
        self.assertEqual((saved["ink"]["light"], out["sessions"], len(store.get_meta(self.aid)["versions"])), ("#111111", 1, 2))

    def test_an_undo_takes_back_what_no_save_can_hold(self):
        out, saved = self.drive(self.FAILING + """
          await fail('JSON.stringify(a.files).includes("#111111") ? Promise.reject(new Error("too large")) : __real(op, a)')
          await set("ink", 0, "#111111"); await api.sleep(600); await set("clay", 0, "#222222"); await api.sleep(300)
          await api.key("z", "KeyZ", 90, 2); await api.sleep(200); await api.key("z", "KeyZ", 90, 2); await api.sleep(200); await set("bone", 0, "#fefefe")
          await settled()
          out.shown = [await value("ink", 0), await value("bone", 0)]
        """)
        self.assertNotEqual(out["shown"][0], "#111111")
        self.assertEqual((saved["ink"]["light"].lower(), saved["bone"]["light"]), (out["shown"][0].lower(), "#fefefe"))

    def test_names_every_object_has_are_only_names(self):
        import _browser as B
        if not B.AVAILABLE:
            self.skipTest("Chrome or node is not installed")
        host = B.Host()
        self.addCleanup(host.close)
        color = {"name": "constructor", "group": "constructor", "value": {"light": "#112233"}}
        files = {"tokens.json": json.dumps({"color": {"tokens": [color, {**color, "name": "constructor-2"}]}}), "README.md": "# K\n\n## Constructor\n\nSee [x][constructor].\n",
                 "design-system.json": json.dumps({"title": "K", "groups": ["constructor"]}), "assets/constructor/a.svg": '<svg xmlns="http://www.w3.org/2000/svg"/>',
                 "components/constructor/README.md": "# constructor\n\nText.\n"}
        aid = store.publish(files=files, title="K", type="design-system")["id"]
        r = B.drive(f"await api.go({json.dumps(host.url(aid))}, 1500);" + """
          const out = []
          for (const id of ["overview", "colors", "components", "assets"]) { await api.frame(`(document.querySelector("[data-nav=${id}]") || document.body).click()`); await api.sleep(500); out.push(await api.frame('document.querySelector(".ds-main, main, body").innerText')) }
          return { out, anchor: await api.frame('[...document.querySelectorAll("[data-ds-anchor]")].map(e => e.dataset.dsAnchor).filter(a => /constructor/.test(a))') }""")
        self.assertIsNone(r.get("err"), r)
        self.assertEqual(r["logs"], [])
        for text in r["out"]["out"]:
            self.assertNotRegex(text, "native code|NaN|undefined")
        self.assertIn("section:README.md#constructor", r["out"]["anchor"])

    def test_only_the_edit_the_server_refused_is_taken_back(self):
        out, saved = self.drive(self.FAILING + """
          await fail('Promise.reject(new Error("503: busy"))')
          await set("ink", 0, "#111111"); await set("clay", 0, "#222222"); await api.sleep(300)
          await fail('/222222/.test(JSON.stringify(a.files)) ? Promise.reject(new Error("400: no")) : __real(op, a)')
          await until('!!document.querySelector(".ds-status") && ![...document.querySelectorAll(".ds-row[data-token=clay] .ds-cin")].some(e => e.value === "#222222")'); await settled()
          out.shown = [await value("ink", 0), await value("clay", 0)]
        """)
        self.assertEqual((out["shown"][0], saved["ink"]["light"]), ("#111111", "#111111"))
        self.assertEqual(out["shown"][1].lower(), saved["clay"]["light"].lower())

    def test_more_than_the_window_can_keep_is_said_before_it_is_left(self):
        out, _ = self.drive(self.FAILING + """
          await fail('Promise.reject(new Error("503: busy"))'); await typed("x"); await api.frame('document.execCommand("insertText", false, "word ".repeat(110000))')
          await until('/Too much to keep|sok ahhoz/.test((document.querySelector(".kit-toast.is-error") || {}).textContent)')
          out.says = await api.frame('(document.querySelector(".kit-toast.is-error") || { textContent: "" }).textContent')
        """)
        self.assertRegex(out["says"], "Too much to keep if you leave now|sok ahhoz")

    def test_words_the_server_refused_can_be_copied(self):
        out, _ = self.drive(self.FAILING + """
          await fail('Promise.resolve({ ok: false, conflict: true })')
          await api.frame('window.__copied = null; kit.copy = text => { window.__copied = text; return Promise.resolve() }; 1')
          await typed(" MY OWN WORDS"); await until('!!document.querySelector(".kit-toast-act")')
          out.shows = await shows("MY OWN WORDS"); await api.clickIn('document.querySelector(".kit-toast-act")'); out.copied = await api.frame('window.__copied')
        """)
        self.assertFalse(out["shows"])
        self.assertIn("MY OWN WORDS", out["copied"])

    # opens a field and types in it, the file that holds it, what is held
    INTO = """const at = async s => { await api.clickIn(s); await api.sleep(400); await api.key('a', 'KeyA', 65, 2) }
          const nav = async id => { await api.frame(`document.querySelector('[data-nav="${id}"]').click()`); await api.sleep(1200) }
          const words = () => api.frame(`(() => { const p = document.querySelector('.ds-live[data-path="README.md"] p'), r = document.createRange(); p.closest('.ds-live').focus(); r.setStart(p.firstChild, 0); r.setEnd(p.firstChild, 4); getSelection().removeAllRanges(); getSelection().addRange(r) })()`)
          """
    FIELDS = {
        "a value": ("""await at('document.querySelector(".ds-row[data-token=ink] .ds-cin")'); await api.type('#123456')""", "tokens.json", "#123456"),
        "a usage note": ("""await at('document.querySelector(".ds-row[data-token=ink] .ds-ib.has")'); await api.type('Typed note')""", "tokens.json", "Typed note"),
        "a group's name": ("""await nav('type'); await at('document.querySelector(".ds-ib[aria-label^=Rename], .ds-ib[aria-label$=nevezése]")'); await api.type('Typed group')""", "tokens.json", "Typed group"),
        "a size": ("""await nav('fam:spacing'); await at('document.querySelector(".ds-row[data-token=space-1] .ds-cin")'); await api.type('77')""", "tokens.json", "77px"),
        "a token's name": ("""await api.frame(`document.querySelector('.ds-row[data-token=ink] .ds-cname').dispatchEvent(new MouseEvent("contextmenu", {bubbles: true, cancelable: true, clientX: 420, clientY: 300}))`); await api.sleep(300)
          await api.clickIn('[...document.querySelectorAll(".kit-menu button")].find(b => /^(Rename|Átnevezés)/.test(b.textContent.trim()))'); await api.sleep(300); await api.type('typed-name')""", "tokens.json", '"typed-name"'),
        "a colour's text": ("""await api.clickIn('document.querySelector(".ds-row[data-token=ink] .ds-ccell button")'); await api.sleep(400); await at('document.querySelector(".ds-cp > .ds-in")'); await api.type('#123457')""", "tokens.json", "#123457"),
        "a text style": ("""await nav('type'); await api.clickIn('document.querySelector(".ds-chip-t")'); await until('!!document.querySelector(".ds-textpop .ds-measure .ds-cin")'); await at('document.querySelector(".ds-textpop .ds-measure .ds-cin")'); await api.type('47')""", "tokens.json", '"47px"'),
        "the brand book's title": ("""await at('document.querySelector("h1[contenteditable]")'); await api.type('Typed title')""", "README.md", "# Typed title"),
        "the brand book": ("""await words(); await api.type('Typed words')""", "README.md", "Typed words is a small"),
        "a link": ("""await words(); await api.sleep(300); await api.clickIn('document.querySelector(".ds-prose-bar [data-tool=link]")'); await api.sleep(300); await api.type('https://typed.org')""", "README.md", "[Kiln](https://typed.org)"),
    }

    def test_a_window_gone_before_it_heard_the_last_message_has_them_already(self):
        # only what the host was told while the person typed counts
        lost = []
        for name, (steps, path, held) in self.FIELDS.items():
            opening, typing = steps[:steps.rindex("await api.type(")], steps[steps.rindex("await api.type("):]
            typed = typing[typing.index("'") + 1:typing.rindex("'")]
            # a first press: on a busy machine a window never pressed before takes the focus back from the frame after it
            self.drive(self.INTO + "await api.mouse(1270, 750); await until('document.hasFocus()'); await api.sleep(500);" + opening
                       + "await until('document.activeElement.matches(\"input, textarea, [contenteditable=true]\")'); " + typing + "; const typed = " + json.dumps(typed) + """
              // told while the field is still open, never by leaving it: on a busy machine later than the usual 200 ms
              for (let i = 0; i < 100 && !(await api.top('localStorage.getItem(UNSENT) || ""')).includes(typed); i++) await api.sleep(100)
              if (await api.frame('document.activeElement === document.body')) throw new Error('the field was left')
              await api.top('port.onmessage = null; location.reload()'); await api.sleep(2500); await stored(typed)""")
            if held not in store.read_file(self.aid, path).decode():
                lost.append(name)
        self.assertEqual(lost, [])

    def test_a_value_tried_out_changes_nothing_until_the_field_is_left(self):
        # what the host is told of a field being typed in is only worked out: nothing is stored or drawn, and there is nothing to undo
        for name in ("a size", "a token's name", "a text style", "the brand book's title", "a link", "a usage note"):
            with self.subTest(name):
                steps = self.FIELDS[name][0]
                opening, typing = steps[:steps.rindex("await api.type(")], steps[steps.rindex("await api.type("):]
                out, _ = self.drive(self.INTO + """await set("clay", 0, "#222222"); await sent(1) // the one step there is to undo
                  const all = () => api.frame('[...document.querySelectorAll(".ds-live, .ds-row")].map(n => n.innerHTML).join() + document.activeElement.className')
                  const stands = () => api.top('fetch("/hook/files").then(r => r.text())')
                  """ + opening + "await api.sleep(400); const was = await all(), files = await stands(); await api.top('window.__ops.length = 0'); " + typing + """; await api.sleep(700)
                  out.same = await all() === was && await stands() === files
                  out.saves = await api.top('window.__ops.filter(o => o.op === "save").length')
                  await api.key('Escape', 'Escape', 27); await api.sleep(300); await api.frame('document.activeElement.blur()'); await api.key("z", "KeyZ", 90, 2); await sent(1); out.clay = await api.top('fetch("/hook/files").then(r => r.text())')
                """)
                self.assertEqual((out["same"], out["saves"]), (True, 0))
                self.assertNotIn("#222222", out["clay"])

    def test_what_is_typed_stays_however_the_page_goes(self):
        # Live round 4: a token's value typed and not put in was lost on a reload and when another artifact was opened
        goes = {"taken away": "await api.top('document.getElementById(\"f\").remove()')",
                "loaded again": "await api.top('window.addEventListener(\"beforeunload\", () => window.__post(\"finish\")); setTimeout(() => { location.href = \"/hook/next\" }, 0)')",
                "pressed elsewhere": "await api.mouse(1270, 750)"}
        lost = []
        for name, (steps, path, held) in list(self.FIELDS.items())[:3]:
            for how, leave in goes.items():
                self.drive(self.INTO + steps + "; await api.sleep(200); " + leave + "; await api.sleep(1500); await stored(" + json.dumps(held) + ")", {"next": lambda aid: time.sleep(0.3)})
                if held not in store.read_file(self.aid, path).decode():
                    lost.append((name, how))
        self.assertEqual(lost, [])

    def test_a_change_made_while_a_save_is_on_its_way_outlives_a_reload(self):
        handle = api.handle

        def slow(method, path, query, body):
            answer = handle(method, path, query, body)
            if (body or {}).get("op") == "save":
                time.sleep(2)
            return answer
        with mock.patch.object(api, "handle", slow):
            _, saved = self.drive("""await set("ink", 0, "#111111"); await api.sleep(500); await set("clay", 0, "#222222"); await api.sleep(100)
              await api.top('location.reload()'); await api.sleep(4500); await stored("#111111", "#222222")""")
        self.assertEqual([saved[name]["light"] for name in ("ink", "clay")], ["#111111", "#222222"])

    def hermes_edits(self, name, value, readme=None):
        def edit(aid):
            tokens = json.loads(store.read_file(aid, "tokens.json"))
            next(t for t in tokens["color"]["tokens"] if t["name"] == name)["value"]["light"] = value
            files = {"tokens.json": tokens}
            if readme:
                files["README.md"] = store.read_file(aid, "README.md").decode().replace(*readme)
            store.publish(aid=aid, base=True, files=files)
            return {"ok": True}
        return {"edit": edit}

    def test_edits_over_a_newer_version_are_put_together_with_it(self):
        out, saved = self.drive("""
          await api.top('fetch("/hook/edit").then(r => r.json())')
          await set("ink", 0, "#111111"); await sent(1); await set("clay", 0, "#222222"); await sent(2)
          out.value = await value("ink", 0)
          out.saves = await api.top('window.__ops.filter(o => o.op === "save").map(o => [o.args.base_version, o.args.edit])')
          await api.frame('document.activeElement.blur()'); await api.key("z", "KeyZ", 90, 2); await sent(3)
        """, self.hermes_edits("bone", "#fefefe"))
        self.assertEqual(out["value"], "#111111")
        self.assertEqual([base for base, _ in out["saves"]], [1, 1])
        self.assertEqual(len({edit for _, edit in out["saves"]}), 1)
        self.assertEqual([saved[name]["light"].lower() for name in ("ink", "bone")], ["#111111", "#fefefe"])
        self.assertNotEqual(saved["clay"]["light"], "#222222")  # undone

    def test_an_edit_that_clashes_stays_on_the_page_and_in_a_version_of_its_own(self):
        kept = []
        out, saved = self.drive("""
          await api.top('fetch("/hook/edit").then(r => r.json())')
          await set("ink", 0, "#111111"); await sent(1)
          out.value = await value("ink", 0); out.toast = await api.frame('!!document.querySelector(".kit-toast.error")')
          await api.top('fetch("/hook/versions").then(r => r.json())')
        """, {**self.hermes_edits("ink", "#000000"), "versions": lambda aid: kept.extend(
            json.loads(store.read_file(aid, "tokens.json", v["n"])) for v in store.get_meta(aid)["versions"] if v.get("kept")) or {}})
        self.assertEqual((out["value"], out["toast"]), ("#111111", False))
        self.assertEqual(saved["ink"]["light"], "#000000")
        self.assertEqual([t["value"]["light"] for t in kept[0]["color"]["tokens"] if t["name"] == "ink"], ["#111111"])

    def test_words_half_typed_in_the_readme_meet_a_newer_version(self):
        readme = (EXAMPLE / "README.md").read_text("utf-8")
        paragraphs = [p for p in readme.split("\n\n") if p[:1].isalpha()]
        stored = []
        out, _ = self.drive("""
          await api.clickIn('document.querySelector(".ds-card[data-section=overview] .ds-live p")'); await api.type("Zz")
          await api.top('fetch("/hook/edit").then(r => r.json())')
          await sent(1); await api.type("Yy"); await sent(2)
          out.shown = await api.frame('document.querySelector(".ds-card[data-section=overview] .ds-live").textContent.includes("ZzYy")')
          out.saves = await api.top('window.__ops.filter(o => o.op === "save").length')
          await api.top('fetch("/hook/readme").then(r => r.json())')
        """, {**self.hermes_edits("bone", "#fefefe", (paragraphs[-1], paragraphs[-1] + "\n\nFrom Hermes.")),
              "readme": lambda aid: stored.append(store.read_file(aid, "README.md").decode()) or {}})
        self.assertEqual((out["shown"], out["saves"]), (True, 2))
        self.assertIn("ZzYy", stored[0])
        self.assertIn("From Hermes.", stored[0])

    def test_a_page_that_goes_sends_what_waits_behind_a_save_on_its_way(self):
        _, saved = self.drive("""
          await set("ink", 0, "#111111"); await set("clay", 0, "#222222"); await set("bone", 0, "#fefefe")
          await api.top('document.getElementById("f").remove()'); await api.sleep(1500); await stored("#111111", "#222222", "#fefefe")
        """)
        self.assertEqual([saved[name]["light"] for name in ("ink", "clay", "bone")], ["#111111", "#222222", "#fefefe"])

    def test_a_newer_version_waits_while_something_is_being_edited(self):
        out, _ = self.drive("""
          const told = () => api.top('window.__events.filter(e => e.event === "editing").map(e => e.detail.on)')
          const toldTimes = async n => { for (let i = 0; i < 300 && (await told()).length < n; i++) await api.sleep(100) }
          await api.clickIn('document.querySelector(".ds-card[data-section=overview] .ds-live p")'); await api.type("Zz"); await api.sleep(200); await toldTimes(1)
          out.typing = await told()
          await api.top('window.__post("finish")'); await api.sleep(1500); await toldTimes(2)
          out.finished = await told()
          out.readme = await api.frame('document.querySelector(".ds-card[data-section=overview] .ds-live").textContent.includes("Zz")')
          out.saves = await api.top('window.__ops.filter(o => o.op === "save").length')
        """)
        self.assertEqual(out, {"typing": [True], "finished": [True, False], "readme": True, "saves": 1})

    def test_a_preview_that_was_away_or_loaded_again_gets_the_tokens_of_now(self):
        # Live round 7: no window in the frame yet, a TypeError in syncFrame, and the preview kept the old tokens
        out, _ = self.drive("""
          const got = () => api.frame('window.__got.filter(css => css.includes("#111111")).length')
          const loaded = () => api.frame('window.dispatchEvent(new MessageEvent("message", { source: window, data: { dsFrame: window.__id, loaded: 1 } })); 1')
          await api.frame('document.querySelector("[data-nav=components]").click()'); await until('!!document.querySelector(".ds-frame[srcdoc]") && !document.querySelector(".ds-frame[srcdoc]").closest(".ds-skel")')
          await api.frame(`(() => { const f = document.querySelector(".ds-frame[srcdoc]"); window.__id = /var ID="(f[0-9]+)"/.exec(f.srcdoc)[1]; window.__got = []; window.__there = null;
            addEventListener("message", e => { if (e.data && e.data.dsCss) window.__got.push(e.data.dsCss) });
            Object.defineProperty(f, "contentWindow", { get: () => window.__there }) })()`)
          await set("ink", 0, "#111111"); await sent(1); out.away = await got()
          await api.frame('window.__there = window; 1'); await loaded(); await api.sleep(300); out.there = await got()
          await loaded(); await api.sleep(300); out.again = await got()
        """)
        self.assertEqual(out, {"away": 0, "there": 1, "again": 2})

    def test_a_rows_menu_the_files_view_and_the_ask_pill(self):
        out, _ = self.drive("""
          await api.frame('document.querySelector("[data-nav=colors]").click()'); await api.sleep(1500)
          await api.frame(`document.querySelector('.ds-row[data-token=ink] .ds-cname').dispatchEvent(new MouseEvent("contextmenu", {bubbles: true, cancelable: true, clientX: 420, clientY: 300}))`)
          out.menu = await api.frame('[...document.querySelectorAll(".kit-menu .kit-ml")].map(e => e.textContent)')
          await api.frame('[...document.querySelectorAll(".kit-menu button")][1].click()'); await api.sleep(200)
          await api.type("ink-main"); await api.press("Enter", "Enter", 13, "\\r"); await api.sleep(900); await until('!!document.querySelector(".ds-row[data-token=ink-main]")')
          out.renamed = await api.frame('!!document.querySelector(".ds-row[data-token=ink-main]") && !document.querySelector(".ds-row[data-token=ink]")')
          await api.frame('document.querySelector("[data-nav=files]").click()'); await api.sleep(300)
          out.files = await api.frame(`(() => { const w = s => document.querySelector(s).getBoundingClientRect().width, all = w(".ds-fb");
            return [Math.round(100 * w(".ds-fl") / all), document.querySelector(".ds-fl-i.on").dataset.path, document.querySelectorAll('[data-path^="components/"]').length] })()`)
          await api.frame('document.querySelector(\\'.ds-fl-row:has([data-path="components/"]) .ds-fl-c\\').click()'); await api.sleep(200)
          out.unfolded = await api.frame('document.querySelectorAll(\\'[data-path^="components/"]\\').length > 1')
          await api.frame('document.querySelector(".ds-ask").click()'); await api.sleep(200)
          out.asked = await api.top('window.__ops.filter(o => o.op === "ask.open").map(o => o.args)')
        """)
        self.assertEqual(len(out["menu"]), 5, out)  # inherit, rename, copy, comment, delete
        self.assertTrue(out["renamed"], out)
        self.assertEqual(out["files"], [60, "tokens.css", 1])
        self.assertTrue(out["unfolded"])
        self.assertEqual([(asked["label"], asked["data"]) for asked in out["asked"]], [("tokens.css", {"file": "tokens.css"})])


class LongSystemTests(unittest.TestCase):
    """A large system's sections past the first ones are drawn after the first paint: what goes to a part of one before
    that still finds it, and all of them stand soon after."""

    @staticmethod
    def files():
        files = {"design-system.json": {"v": 3, "title": "Long", "namespace": "DS", "libraries": [], "groups": [], "assetGroups": {}},
                 "tokens.json": {"color": {"tokens": [{"name": f"c{i}", "value": f"#{i * 9999 % 0xffffff:06x}"} for i in range(300)]}},
                 "README.md": "# Long\n\nUse ink on paper."}
        for i in range(12):
            files[f"part{i:02d}.md"] = f"# Part {i}\n\n" + "\n\n".join(f"Text {j} of part {i}. " + "More words. " * (j * i) for j in range(20))
        for i in range(12):
            files[f"components/Card{i:02d}/preview.html"] = f'<!doctype html><body><div style="height:{90 + 20 * i}px">Card {i}</div>'
        return files

    def test_sections_drawn_after_the_first_paint_are_reached_marked_and_kept_in_place(self):
        sys.path.insert(0, str(ROOT / "tests"))
        import _browser as B
        if not B.AVAILABLE:
            self.skipTest("Chrome or node is not installed")
        host = B.Host()
        try:
            aid = store.publish(title="Long", type="design-system", files=self.files())["id"]
            r = B.drive(f"const AT = {json.dumps(host.url(aid))}; const out = {{}}\n" + """
              const card = id => `document.querySelector('.ds-card[data-section="${id}"]')`, row = n => `document.querySelector('.ds-row[data-token="${n}"]')`
              const top = el => api.frame(`Math.round(${el}.getBoundingClientRect().top)`)
              // it has stood still for half a second
              const still = async () => { let was = null, same = 0; for (let i = 0; i < 100 && same < 5; i++) { const now = await api.frame('scrollY + ":" + document.documentElement.scrollHeight'); same = now === was ? same + 1 : 0; was = now; await api.sleep(100) } }
              const open = async url => { await api.go('about:blank', 100); await api.go(url, 800); for (let i = 0; i < 100 && !(await api.frame('document.querySelectorAll(".ds-card").length > 5')); i++) await api.sleep(100); await still() }
              const lit = () => api.frame('document.querySelector(".ds-nav-i.on").dataset.nav')
              const marks = () => api.frame('[...document.querySelectorAll("[data-hermes-pin]")].filter(b => b.style.display !== "none" && b.getClientRects().length).map(b => Math.round(b.getBoundingClientRect().top))')
              await api.size(1280, 760); await open(AT)
              out.ids = await api.frame('[...document.querySelectorAll(".ds-card")].map(c => c.dataset.section)')
              const last = out.ids.filter(id => id.startsWith("md:")).pop(), mid = out.ids.filter(id => id.startsWith("md:"))[5]
              out.empty = await api.frame('[...document.querySelectorAll(".ds-card")].filter(c => !c.children.length).length')
              out.rows = await api.frame('document.querySelectorAll(".ds-row[data-token]").length')
              // the side list, there and back: the section's top under the bar, itself lit
              out.nav = []
              for (const id of [last, "colors", mid, "components"]) {
                await api.frame(`[...document.querySelectorAll(".ds-nav-i")].find(b => b.dataset.nav === '${id}').click()`); await api.sleep(300); await still()
                out.nav.push([await top(card(id)), await lit() === id])
              }
              // a comment clicked as the page opens: its row in the middle, its mark by it
              await api.go('about:blank', 100); await api.go(AT, 0)
              for (let i = 0; i < 100 && !(await api.top('typeof __post === "function" && !!port').catch(() => 0)); i++) await api.sleep(10)
              await api.top('window.__post("pins", [{selector: "token:color/c290", n: 1}]); window.__post("flash", {selector: "token:color/c290"})'); await api.sleep(1200); await still()
              out.flash = [await top(row("c290")), await marks()]
              // the next version of the page comes back to the same place
              await api.frame(`[...document.querySelectorAll(".ds-nav-i")].find(b => b.dataset.nav === '${last}').click()`); await api.sleep(300); await still()
              await api.wheel(800, 400, 0, 300); await api.sleep(600); await still()
              const place = 'Math.round([...document.querySelectorAll(".ds-card p")].find(p => p.textContent.startsWith("Text 9 of part 11")).getBoundingClientRect().top)'
              out.place = [await api.frame(place)]
              await api.top('window.__post("hot-take")'); await api.sleep(300)
              const kept = await api.top('window.__events.filter(e => e.event === "hot").pop().detail.json')
              await open(AT + (AT.includes("?") ? "&" : "?") + "hot=" + encodeURIComponent(kept)); out.place.push(await api.frame(place))
              // the browser's own Find
              await open(AT)
              out.found = await api.frame('window.find("Text 15 of part 9")'); await still()
              out.foundAt = await api.frame('getSelection().getRangeAt(0).getBoundingClientRect().top')
              return out""", timeout=170)
        finally:
            host.close()
        self.assertIsNone(r.get("err"), r)
        self.assertEqual(r["logs"], [])
        out = r["out"]
        self.assertEqual((out["empty"], out["rows"]), (0, 300))
        for at, lit in out["nav"]:
            self.assertTrue(lit, out)
            self.assertTrue(0 <= at <= 90, out)
        self.assertTrue(200 < out["flash"][0] < 500, out)
        self.assertEqual(len(out["flash"][1]), 1, out)
        self.assertLess(abs(out["flash"][1][0] - out["flash"][0]), 60, out)
        self.assertLess(abs(out["place"][0] - out["place"][1]), 3, out["place"])
        self.assertTrue(out["found"])
        self.assertTrue(0 < out["foundAt"] < 760, out)

    def test_a_find_hit_brings_its_own_line_into_view(self):
        # Live round 10: a hit inside a chapter went to the chapter's heading, the line two screens below it
        sys.path.insert(0, str(ROOT / "tests"))
        import _browser as B
        if not B.AVAILABLE:
            self.skipTest("Chrome or node is not installed")
        fill = "\n\n".join(f"Filler {i}. " + "Words between. " * 30 for i in range(14))
        same = "The **same** [zebra](https://example.com) line."
        files = {**self.files(), "part11.md": f"# Part 11\n\nBefore, a zebra.\n\n{same}\n\n{fill}\n\n{same}\n\n{fill}\n\n| Name | Use |\n|---|---|\n| okapi | in `tables` |\n\n{fill}\n\nOne line\nand a quagga &amp; more."}
        host = B.Host()
        api = host.api

        class Held:
            @staticmethod
            def handle(method, path, *rest):
                answer = api.handle(method, path, *rest)
                return {**answer, "html": answer["html"].replace("<head>", self.HOLD, 1)} if path.endswith("/html") else answer

        host.api = Held
        try:
            aid = store.publish(title="Long", type="design-system", files=files)["id"]
            r = B.drive(f"await api.size(1280, 760); await api.go({json.dumps(host.url(aid))}, 1500); const out = {{}}\n" + """
              const still = async () => { let was = null, same = 0; for (let i = 0; i < 100 && same < 5; i++) { const now = await api.frame('scrollY'); same = now === was ? same + 1 : 0; was = now; await api.sleep(100) } }
              const top = el => api.frame(`Math.round(${el}.getBoundingClientRect().top)`)
              const block = (words, nth) => `[...document.querySelectorAll('.ds-card[data-section="md:part11.md"] :is(p, tr)')].filter(e => e.textContent.includes("${words}"))[${nth}]`
              const pick = async (words, nth) => { await api.frame(`(() => { const s = document.querySelector(".ds-nav-search"); s.value = "${words}"; s.dispatchEvent(new Event("input")); document.querySelectorAll(".ds-hit")[${nth}].click() })()`); await still() }
              for (let i = 0; i < 100 && !(await api.frame('document.querySelectorAll(".ds-card").length > 5').catch(() => 0)); i++) await api.sleep(100)
              out.empty = await api.frame('document.querySelector(\\'.ds-card[data-section="md:part11.md"]\\').children.length')
              await pick("quagga", 0); out.last = await top(block("quagga", 0))
              await pick("okapi", 0); out.table = await top(block("okapi", 0))
              await pick("zebra", 2); out.second = await top(block("same zebra", 1))
              await pick("zebra", 1); out.first = await top(block("same zebra", 0))
              await pick("Part 11", 0); out.title = await top('document.querySelector(\\'.ds-card[data-section="md:part11.md"] h1\\')')
              await api.top('window.__post("flash", { selector: "section:part11.md" })'); await api.sleep(300); await still()
              out.anchor = await top('document.querySelector(\\'.ds-card[data-section="md:part11.md"] h1\\')')
              return out""", timeout=120)
        finally:
            host.close()
        self.assertIsNone(r.get("err"), r)
        out = r["out"]
        self.assertEqual(out.pop("empty"), 0)  # not drawn yet
        for what, at in out.items():
            self.assertTrue(200 < at < 500, (what, out))

    # In the page's head: the sections after the first stay undrawn (no time left in a slice, its next one never comes)
    HOLD = """<head><script>(() => { const later = window.setTimeout, clock = performance.now.bind(performance); let n = 0
      performance.now = () => clock() + (n += 30); window.setTimeout = (f, ...rest) => f && f.name === "drawMore" ? 0 : later(f, ...rest) })()</script>"""

    def test_a_print_and_every_export_hold_the_sections_not_drawn_yet(self):
        sys.path.insert(0, str(ROOT / "tests"))
        import _browser as B
        if not B.AVAILABLE:
            self.skipTest("Chrome or node is not installed")
        host = B.Host()
        api = host.api

        class Held:
            @staticmethod
            def handle(method, path, *rest):
                answer = api.handle(method, path, *rest)
                if path.endswith("/html"):
                    self.assertIn("<head>", answer["html"])
                    answer = {**answer, "html": answer["html"].replace("<head>", self.HOLD, 1)}
                return answer

        host.api = Held
        try:
            aid = store.publish(title="Long", type="design-system", files=self.files())["id"]
            r = B.drive(f"const AT = {json.dumps(host.url(aid))}, ALONE = {json.dumps(f'http://127.0.0.1:{host.port}/frame/{aid}')}; const out = {{}}\n" + """
              const EMPTY = '[...document.querySelectorAll(".ds-card")].filter(c => !c.children.length).length'
              const until = async get => { for (let i = 0; i < 300; i++) { const got = await get(); if (got) return got; await api.sleep(100) } }
              const opened = async (url, on) => { await api.go('about:blank', 100); await api.go(url, 500); await until(() => on('document.readyState === "complete" && document.querySelectorAll(".ds-card").length > 5').catch(() => 0)); await api.sleep(1500) }
              const event = name => until(() => api.top(`(() => { const e = window.__events.filter(e => e.event === "${name}").pop(); return e ? e.detail.text || { sheets: e.detail.sheets, error: e.detail.error } : null })()`))
              await api.size(1280, 760)
              // printed held back, then whole: as many sheets
              await opened(ALONE, api.top); out.print = [await api.top(EMPTY), await api.print(), await api.top(EMPTY), await api.print()]
              await opened(AT, api.frame); const before = await api.frame(EMPTY)
              await api.top('window.__post("export-markdown")'); const text = await event('markdown')
              out.markdown = [before, text.includes('Text 19 of part 11'), text.includes('c299'), await api.frame(EMPTY)]
              const pdf = async () => { await api.top(`(async () => { window.__events.length = 0; const scripts = await Promise.all(['pdf-lib.min.js', 'paper.js'].map(n => fetch('/vendor/' + n).then(r => r.json()).then(f => f.text))); window.__post('export-pdf', { scripts, title: 'Long' }) })()`); return event('pdf') }
              await opened(AT, api.frame); out.pdf = [await api.frame(EMPTY), await pdf(), await api.frame(EMPTY), await pdf()]
              // the page's own: made of the files
              await opened(AT, api.frame)
              for (const id of ['tokens-css', 'tokens-json', 'zip']) { await api.top(`window.__post("export", { id: "${id}" })`); await api.sleep(500) }
              out.own = await until(() => api.top(`(async () => { const all = window.__ops.filter(o => o.op === "download").map(o => o.args); if (all.length < 3) return null
                return Promise.all(all.map(async a => { const c = Object.values(a).find(v => v instanceof Blob); return [a.name || a.filename, c ? new TextDecoder("latin1").decode(await c.arrayBuffer()) : JSON.stringify(a)] })) })()`))
              // its address names a section: open at it, and there it stays
              await opened(ALONE + '#' + await api.frame(`document.querySelector('.ds-card[data-section="md:part11.md"]').id`), api.top)
              out.address = await api.top(`[Math.round(document.querySelector('.ds-card[data-section="md:part11.md"]').getBoundingClientRect().top), document.querySelector(".ds-nav-i.on").dataset.nav, ${EMPTY}]`)
              return out""", timeout=170)
        finally:
            host.close()
        self.assertIsNone(r.get("err"), r)
        out = r["out"]
        self.assertGreater(min(out["print"][0], out["markdown"][0], out["pdf"][0]), 5, out)  # held back, or this proves nothing
        self.assertGreater(out["print"][1], 5)
        self.assertEqual((out["print"][2], out["print"][1]), (0, out["print"][3]))
        self.assertEqual(out["markdown"][1:], [True, True, 0])
        self.assertIsNone(out["pdf"][1].get("error"), out["pdf"])
        self.assertGreater(out["pdf"][1]["sheets"], 5)
        self.assertEqual((out["pdf"][2], out["pdf"][1]), (0, out["pdf"][3]))
        own = [text for _, text in out["own"]]
        self.assertIn("c299", own[0]); self.assertIn("c299", own[1]); self.assertIn("part11.md", own[2])
        self.assertTrue(0 <= out["address"][0] <= 90, out["address"])
        self.assertEqual(out["address"][1:], ["md:part11.md", 0])


class NarrowTests(unittest.TestCase):
    """Round 4: at 400 px the token tables ran past the frame's edge (the dark column, its inputs, the row's More and
    comment buttons), "shadow-raised" broke inside the word, a blank band sat between the tabs and a short section's
    heading, and the Markdown editor's Save was below the fold. Rows stack; the README is edited where it reads."""

    def test_every_section_fits_and_the_readme_is_edited_in_place(self):
        sys.path.insert(0, str(ROOT / "tests"))
        import _browser as B
        if not B.AVAILABLE:
            self.skipTest("Chrome or node is not installed")
        host = B.Host()
        try:
            aid = store.publish(path=str(EXAMPLE), title="Kiln", type="design-system")["id"]
            r = B.drive(f"await api.size(400, 760); await api.go({json.dumps(host.url(aid))}, 800); await api.sleep(1500)\n" + """
              const out = {}, list = () => api.frame('document.getElementById("ds-nav").getClientRects().length'), name = () => api.frame('document.querySelector(".ds-sections").textContent')
              const closed = await list(); await api.clickIn('document.querySelector(".ds-sections")'); await api.sleep(200); const open = await list()
              await api.clickIn('document.querySelector("[data-nav=files]")'); await api.sleep(300)
              out.sections = [closed, open, await list(), /^(Files|Fájlok)$/.test(await name())]
              // live round 8: the focus going back to the button stopped the way to the section
              await api.clickIn('document.querySelector(".ds-sections")'); await api.sleep(200); await api.clickIn('document.querySelector("[data-nav=components]")')
              const top = () => api.frame('Math.round(document.querySelector(".ds-card[data-section=components]").getBoundingClientRect().top)')
              for (let i = 0; i < 50 && await top() > 200; i++) await api.sleep(100)
              out.picked = await top()
              const n = await api.frame('document.querySelectorAll(".ds-nav-i").length')
              for (let i = 0; i < n; i++) {
                await api.frame('document.querySelectorAll(".ds-nav-i")[' + i + '].click()'); await api.sleep(400)
                out[i] = await api.frame(`(() => {
                  const vw = innerWidth, bad = []
                  for (const el of document.querySelectorAll(".ds-page button, .ds-page input, .ds-page select, .ds-page td, .ds-page code")) {
                    const r = el.getBoundingClientRect(); if (!r.width) continue
                    if (r.right > vw + 0.5) bad.push("past the edge: " + (el.getAttribute("aria-label") || el.textContent).trim().slice(0, 30))
                  }
                  for (const c of document.querySelectorAll(".ds-tname code")) if (c.getClientRects().length > 1) bad.push("name broken: " + c.textContent)
                  const nav = document.getElementById("ds-nav").getBoundingClientRect(), first = document.querySelector(".ds-page").firstElementChild
                  if (first && first.getBoundingClientRect().top - nav.bottom > 60) bad.push("band above the section")
                  return bad })()`)
              }
              out.live = await api.frame('!!document.querySelector(".ds-card[data-section=overview] .ds-live")')
              return out
            """)
        finally:
            host.close()
        self.assertIsNone(r.get("err"), r)
        self.assertLessEqual(r["out"].pop("picked"), 200)
        self.assertTrue(r["out"].pop("live"), "the README is not edited in place")
        self.assertEqual(r["out"].pop("sections"), [0, 1, 0, True])  # one button opens the list; a pick closes it and names it
        self.assertEqual({k: v for k, v in r["out"].items() if v}, {})


if __name__ == "__main__":
    unittest.main()
