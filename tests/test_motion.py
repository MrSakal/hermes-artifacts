"""Motion films: the example renders through the motion runtime, and the page may save only its own records."""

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

from hermes_artifacts import api, render, store  # noqa: E402

EXAMPLE = ROOT / "examples" / "motion"


def op(aid, name, **args):
    return api.handle("POST", f"artifacts/{aid}/op", {}, {"op": name, "args": args})


def content(html):
    start = html.index('id="hermes-artifact-content">') + len('id="hermes-artifact-content">')
    return json.loads(html[start:html.index("</script>", start)])


class MotionRenderTests(unittest.TestCase):
    def test_example_renders_with_the_runtime(self):
        m = store.publish(path=str(EXAMPLE), title="Harbor Lights", type="motion")
        html = render.render(m, store.version_dir(m["id"]))
        c = content(html)
        self.assertEqual(c["type"], "motion")
        for f in ("film.json", "modules/scenes.json", "modules/base.css", "modules/shared.js", "modules/score.js",
                  "modules/scene-harbor.js", "modules/scene-lamp.js", "modules/scene-walk.js"):
            self.assertIn(f, c["files"])
        # The runtime's own scripts are inlined, not referenced.
        for marker in ("window.FilmKit =", "window.MotionSound =", "window.MotionEncode =", "window.__motion =", 'id="stage"', 'id="mo-fx"'):
            self.assertIn(marker, html)
        for src in ('src="filmkit.js"', 'src="motion.js"', 'href="motion.css"'):
            self.assertNotIn(src, html)

    def test_example_is_a_valid_film(self):
        sj = json.loads((EXAMPLE / "modules" / "scenes.json").read_text("utf-8"))
        self.assertEqual(sj["stage"], "final")
        total = sum(s["dur"] for s in sj["scenes"])
        self.assertTrue(12 <= total <= 15, total)
        self.assertEqual(len(sj["scenes"]), 3)
        for s in sj["scenes"]:
            self.assertRegex(s["id"], r"^[a-z][a-z0-9-]{0,31}$")
            self.assertGreaterEqual(s["dur"], 1)
            self.assertTrue((EXAMPLE / "modules" / f"scene-{s['id']}.js").is_file(), s["id"])
        for p in sj["palettes"]:
            self.assertEqual(len(p), 4)
            for col in p:
                self.assertRegex(col, r"^#[0-9A-Fa-f]{6}$")
        base = (EXAMPLE / "modules" / "base.css").read_text("utf-8")
        for var in ("--ground", "--main", "--second", "--accent"):
            self.assertIn(var + ":#", base)

    def test_thumbnail_is_the_poster(self):
        m = store.publish(path=str(EXAMPLE), title="Harbor Lights", type="motion")
        html = render.render(m, store.version_dir(m["id"]), thumb=True)
        self.assertTrue(content(html)["thumb"])

    def test_guide(self):
        g = (render.TYPES_DIR / "motion" / "GUIDE.md").read_text("utf-8")
        for needle in ("modules/scenes.json", "kit.scene(", "kit.score(", "base=true", "three times a second", "retyped.json"):
            self.assertIn(needle, g)


@unittest.skipUnless(shutil.which("node"), "node is not installed")
class MotionRatioTests(unittest.TestCase):
    """The transport's read-only aspect ratio: the usual names, else the stage size."""

    def test_ratio_names(self):
        script = ("global.window = {}; require(process.argv[1]); const r = window.FilmKit.ratioName;"
                  "process.stdout.write(JSON.stringify([r(1920,1080), r(1080,1080), r(1080,1350), r(1080,1920), r(1000,700)]));")
        run = subprocess.run(["node", "-e", script, str(PLUGIN / "hermes_artifacts" / "types" / "motion" / "filmkit.js")],
                             capture_output=True, text=True, encoding="utf-8", timeout=60)
        self.assertEqual(run.returncode, 0, run.stderr)
        self.assertEqual(json.loads(run.stdout), ["16:9", "1:1", "4:5", "9:16", "1000×700"])


class MotionPageSourceTests(unittest.TestCase):
    """What is plain to see in the page's source: the host gets its Edit commands, the film's text can be copied and saved."""

    @classmethod
    def setUpClass(cls):
        cls.src = (PLUGIN / "hermes_artifacts" / "types" / "motion" / "motion.js").read_text("utf-8")

    def test_the_host_gets_edit_commands_and_shortcuts(self):
        self.assertIn('window.hermes.chrome({ edit: editable ? ["undo", "redo", "find"] : ["find"], shortcuts:', self.src)
        self.assertIn("if (typesWords(tg) && fieldUndo(e)) return;", self.src)

    def test_read_as_text_copies_and_saves(self):
        self.assertIn('{ id: "txt", label: T.txt, run: saveText }', self.src)
        dialog = self.src[self.src.index("function textDialog(opener)"):self.src.index("function textParts()")]
        self.assertIn("onclick: copyText", dialog)
        self.assertIn("onclick: saveText", dialog)
        self.assertIn('kit.download(nameBase() + ".txt", filmText(), "text/plain")', self.src)


class MotionSaveTests(unittest.TestCase):
    def setUp(self):
        self.aid = store.publish(path=str(EXAMPLE), title="Harbor Lights", type="motion")["id"]

    def test_the_page_saves_its_records(self):
        rec = {"retyped": {"v": 1, "lines": [{"scene": "harbor", "was": "Harbor Lights", "v": "Pier Lights"}]},
               "recolored": {"v": 1, "colors": [{"name": "--ground", "was": "#0F2233", "v": "#1D1B2E"}], "palette": 3},
               "refaced": {"v": 1, "slots": {"sans": {"was": None, "v": "manrope"}}},
               "recut": {"v": 1, "scenes": [{"id": "lamp", "dur": {"was": 4, "v": 5}}]},
               "retouched": {"v": 1, "layers": [{"id": "walk-1/h2", "cls": "line", "at": 2, "kin": [0, 1], "ink": {"was": "#f4e9d8", "v": "#ffcc00"}}]}}
        files = {f"modules/{k}.json": json.dumps(v) for k, v in rec.items()}
        r = op(self.aid, "save", base_version=1, files=files)
        self.assertTrue(r["ok"], r)
        self.assertEqual(r["version"], 2)
        vdir = store.version_dir(self.aid)
        self.assertEqual(json.loads((vdir / "modules" / "recut.json").read_text("utf-8"))["scenes"][0]["dur"]["v"], 5)
        # The film's own code is still there, unchanged.
        self.assertEqual((vdir / "modules" / "scene-harbor.js").read_text("utf-8"),
                         (EXAMPLE / "modules" / "scene-harbor.js").read_text("utf-8"))
        # Reset all: null removes a record.
        r = op(self.aid, "save", base_version=2, files={"modules/recut.json": None})
        self.assertTrue(r["ok"], r)
        self.assertFalse((store.version_dir(self.aid) / "modules" / "recut.json").exists())

    def test_what_the_page_may_not_save(self):
        for files in ({"modules/scene-harbor.js": "kit.scene('harbor', {render(){}})"}, {"modules/scenes.json": "{}"},
                      {"modules/base.css": "#stage{}"}, {"modules/score.js": ""}, {"film.json": "{}"},
                      {"modules/fetched-fonts.json": "{}"}, {"modules/retyped~1.json": "{}"}, {"modules/../film.json": "{}"},
                      {"assets/logo.png": "data:image/png;base64,AAAA"}, {"modules/retyped.json": 5}):
            with self.assertRaises(api.ApiError, msg=files):
                op(self.aid, "save", files=files)


class MotionInTheBrowser(unittest.TestCase):
    """Round 4: Esc on the Export dialog left the focus nowhere, Speed offered 0.5x and 2x with no 1x and
    none picked, the Original palette came again as #1. Esc gives the focus to "…"; 0.5x / 1x / 2x with the one
    playing checked; the palette the film was made with is listed once."""

    def test_export_esc_speed_and_palettes(self):
        sys.path.insert(0, str(ROOT / "tests"))
        import _browser as B
        if not B.AVAILABLE:
            self.skipTest("Chrome or node is not installed")
        host = B.Host()
        try:
            aid = store.publish(path=str(EXAMPLE), title="Film", type="motion")["id"]
            r = B.drive(f"await api.size(1200, 760); await api.go({json.dumps(host.url(aid))}, 800); await api.sleep(3000)\n" + """
              await api.top('window.__post("export", { id: "gif" })'); await api.sleep(400)
              const open = await api.frame('!!document.querySelector(".mo-dialog")')
              await api.key('Escape', 'Escape', 27); await api.sleep(200)
              const back = await api.frame('document.activeElement === document.querySelector(".mo-trans [aria-haspopup=menu]")')
              await api.frame('[...document.querySelectorAll("#mo-bar button")].find(b => /^(Properties|Tulajdonságok)$/.test(b.title)).click()'); await api.sleep(300)
              await api.frame('document.querySelectorAll("#mo-props .dc-dd")[0].click()'); await api.sleep(200)
              const speed = await api.frame('[...document.querySelectorAll(".kit-menu button")].map(b => [b.querySelector(".kit-ml").textContent.split(" ")[0], b.getAttribute("aria-checked")])')
              return { open, back, speed }
            """)
        finally:
            host.close()
        self.assertIsNone(r.get("err"), r)
        o = r["out"]
        self.assertTrue(o["open"])
        self.assertTrue(o["back"], "the focus was left nowhere")
        # the half speed in the app's number shape (round V2: one shape on the blocks, the field and the speeds)
        half = "0,5×" if o["speed"] and o["speed"][0][0] == "0,5×" else "0.5×"
        self.assertEqual(o["speed"], [[half, "false"], ["1×", "true"], ["2×", "false"]])
        src = (PLUGIN / "hermes_artifacts" / "types" / "motion" / "motion.js").read_text("utf-8")
        self.assertIn('if (i > 0 && p.slice(0, cols.length).join().toLowerCase() === palList[0].join().toLowerCase()) return;', src)

    def test_undo_redo_a_hand_edit(self):
        """A scene sped up by hand (modules/recut.json) is undone by Ctrl+Z and redone by Ctrl+Shift+Z, each saved."""
        sys.path.insert(0, str(ROOT / "tests"))
        import _browser as B
        if not B.AVAILABLE:
            self.skipTest("Chrome or node is not installed")
        host = B.Host()
        try:
            aid = store.publish(path=str(EXAMPLE), title="Film", type="motion")["id"]
            r = B.drive(f"await api.size(1200, 760); await api.go({json.dumps(host.url(aid))}, 800); await api.sleep(3000)\n" + """
              const recut = 'kit.content.files["modules/recut.json"] != null'
              const press = (shift) => api.frame('document.body.dispatchEvent(new KeyboardEvent("keydown", {key: "' + (shift ? 'Z' : 'z') +
                '", ctrlKey: true, shiftKey: ' + shift + ', bubbles: true, cancelable: true}))')
              await api.frame('[...document.querySelectorAll("#mo-bar button")].find(b => /^(Properties|Tulajdonságok)$/.test(b.title)).click()'); await api.sleep(300)
              await api.frame('document.querySelectorAll("#mo-props .dc-dd")[0].click()'); await api.sleep(200)
              await api.frame('document.querySelectorAll(".kit-menu button")[2].click()'); await api.sleep(800)
              const edited = await api.frame(recut)
              await press(false); await api.sleep(800)
              const undone = await api.frame(recut)
              await press(true); await api.sleep(800)
              const redone = await api.frame(recut)
              return { edited, undone, redone }
            """)
        finally:
            host.close()
        self.assertIsNone(r.get("err"), r)
        self.assertEqual(r["out"], {"edited": True, "undone": False, "redone": True})
        self.assertTrue((store.version_dir(aid) / "modules" / "recut.json").exists(), "the redo was not saved")


if __name__ == "__main__":
    unittest.main()
