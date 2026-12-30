"""The slide editor's saves (slides, deck.json, uploaded images) and versions that share files."""

import base64
import io
import json
import os
import sys
import tempfile
import zipfile
import _tmp  # noqa: F401  (this run's temporary files go in one folder, removed at exit)
import unittest
from pathlib import Path
from xml.dom import minidom

ROOT = Path(__file__).resolve().parent.parent
PLUGIN = ROOT / "plugin"
sys.path.insert(0, str(PLUGIN))
os.environ.setdefault("HERMES_ARTIFACTS_DIR", tempfile.mkdtemp(prefix="hermes-artifacts-test-"))

from hermes_artifacts import api, render, store  # noqa: E402

PNG = base64.b64encode(bytes.fromhex(
    "89504e470d0a1a0a0000000d4948445200000001000000010806000000"
    "1f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082")).decode()


def op(aid, name, **args):
    return api.handle("POST", f"artifacts/{aid}/op", {}, {"op": name, "args": args})


class SaveTests(unittest.TestCase):
    def setUp(self):
        deck = {"title": "D", "order": ["a", "b"], "slides": [{"id": "a", "layout": "title", "title": "A"},
                                                                {"id": "b", "layout": "bullets", "title": "B"}]}
        self.aid = store.publish(title="Deck", type="slides", files={"deck.json": deck})["id"]

    def test_editor_save_with_an_image(self):
        r = op(self.aid, "save", base_version=1, files={
            "slides/s-new1.html": '<section id="s-new1"><img src="img/ab12.png" style="position:absolute"></section>\n',
            "img/ab12.png": "data:image/png;base64," + PNG,
            "deck.json": json.dumps({"title": "D", "order": ["a", "s-new1"], "slides": [{"id": "a", "layout": "title"}]})})
        self.assertTrue(r["ok"])
        vdir = store.version_dir(self.aid)
        self.assertEqual((vdir / "img" / "ab12.png").read_bytes()[:4], b"\x89PNG")
        c = render.content_json(vdir)
        self.assertTrue(c["img/ab12.png"].startswith("data:image/png;base64,"))
        self.assertEqual(json.loads(c["deck.json"])["order"], ["a", "s-new1"])

    def test_what_the_page_may_not_save(self):
        for files in ({"img/x.png": "data:text/html;base64,PGI+"}, {"img/x.svg": "data:image/svg+xml;base64,PHN2Zz4="},
                      {"img/x.png": "not a data uri"}, {"index.html": "<p>x</p>"}, {"slides/../x.html": "x"}):
            with self.assertRaises(api.ApiError, msg=files):
                op(self.aid, "save", files=files)

    def test_stale_base_is_a_conflict(self):
        op(self.aid, "save", base_version=1, files={"slides/a.html": '<section id="a"></section>'})
        r = op(self.aid, "save", base_version=1, files={"slides/a.html": '<section id="a"><p>x</p></section>'})
        self.assertTrue(r["conflict"])

    def test_the_same_save_sent_again_is_one_version(self):
        # The host resends a save whose connection dropped before the answer: it may have landed already.
        files = {"slides/a.html": '<section id="a"><p>x</p></section>', "img/ab12.png": "data:image/png;base64," + PNG,
                 "slides/b.html": None,
                 "deck.json": json.dumps({"title": "D", "order": ["a"], "slides": [{"id": "a", "layout": "title"}]})}
        first = op(self.aid, "save", base_version=1, files=files)
        again = op(self.aid, "save", base_version=1, files=files)
        self.assertEqual(first, {"ok": True, "version": 2})
        self.assertEqual(again, {"ok": True, "version": 2})
        self.assertEqual([v["n"] for v in store.get_meta(self.aid)["versions"]], [1, 2])

    def text(self, rel, n=None):
        n = n or store.get_meta(self.aid)["versions"][-1]["n"]
        return store.read_file(self.aid, rel, n).decode("utf-8")

    def test_an_edit_of_a_slide_nobody_else_changed_goes_on_top_of_the_newer_version(self):
        store.publish(aid=self.aid, base=True, files={"slides/b.html": '<section id="b"><p>theirs</p></section>'})
        mine = {"slides/a.html": '<section id="a"><p>mine</p></section>'}
        landed = {"ok": True, "version": 3, "merged": True}
        self.assertEqual(op(self.aid, "save", base_version=1, files=mine, edit="e1"), landed)
        self.assertEqual(op(self.aid, "save", base_version=1, files=mine, edit="e1"), landed)  # sent again: the same version
        self.assertIn("mine", self.text("slides/a.html"))
        self.assertIn("theirs", self.text("slides/b.html"))
        self.assertEqual([v["n"] for v in store.get_meta(self.aid)["versions"]], [1, 2, 3])

    def test_an_edit_of_a_slide_changed_meanwhile_is_kept_as_a_version_of_its_own(self):
        store.publish(aid=self.aid, base=True, files={"slides/a.html": '<section id="a"><p>theirs</p></section>',
                                                      "slides/b.html": '<section id="b"><p>theirs too</p></section>'})
        mine = {"slides/a.html": '<section id="a"><p>mine</p></section>'}
        kept = {"ok": False, "conflict": True, "kept": 3, "version": 4}
        self.assertEqual(op(self.aid, "save", base_version=1, files=mine, edit="e1"), kept)
        self.assertEqual(op(self.aid, "save", base_version=1, files=mine, edit="e1"), kept)  # sent again: no third one
        self.assertIn("mine", self.text("slides/a.html", 3))
        self.assertNotIn("theirs", self.text("slides/b.html", 3) if "slides/b.html" in store.list_files(self.aid, 3) else "")
        self.assertIn("theirs", self.text("slides/a.html"))  # the newest is what loads
        self.assertEqual([(v["n"], v["by"], v.get("restored")) for v in store.get_meta(self.aid)["versions"]],
                         [(1, "hermes", None), (2, "hermes", None), (3, "user", None), (4, "user", 2)])
        op(self.aid, "history.restore", version=3)  # by the person: the only one that says so
        self.assertEqual([r["summary"] for r in op(self.aid, "history.list")["versions"][:3]],
                         [{"what": "restored", "restored": 3}, {"what": "again", "restored": 2}, {"what": "kept"}])

    def test_a_deck_without_a_title_is_named_by_its_own(self):
        slide = '<section id="a"><h2 class="x">Cost &amp; <b>scope</b></h2></section>'
        named = lambda deck, files=None: store.publish(type="slides", files={"deck.json": deck, **(files or {})})["title"]
        self.assertEqual(named({"order": ["a"]}, {"slides/a.html": slide}), "Cost & scope")
        self.assertEqual(named({"order": ["a"], "slides": [{"id": "a", "layout": "title", "title": "Plan"}]}), "Plan")
        self.assertEqual(named({"title": "Deck of mine", "order": ["a"]}, {"slides/a.html": slide}), "Deck of mine")
        self.assertRegex(named({"order": []}), "^artifact-")

    def test_the_saves_of_one_edit_keep_one_version(self):
        theirs = {"slides/a.html": '<section id="a"><p>theirs</p></section>'}
        store.publish(aid=self.aid, base=True, files=theirs)
        for words in ("m", "mi", "mine"):
            r = op(self.aid, "save", base_version=1, files={"slides/a.html": f'<section id="a"><p>{words}</p></section>'}, edit="e1")
        versions = store.get_meta(self.aid)["versions"]
        self.assertEqual([(v["n"], v.get("kept"), v.get("restored")) for v in versions],
                         [(1, None, None), (2, None, None), (r["kept"], ["slides/a.html"], None), (r["version"], None, 2)])
        self.assertIn("<p>mine</p>", self.text("slides/a.html", r["kept"]))
        self.assertIn("theirs", self.text("slides/a.html"))
        # another edit keeps a version of its own beside it
        other = op(self.aid, "save", base_version=1, files={"slides/a.html": '<section id="a"><p>later</p></section>'}, edit="e2")
        self.assertIn("<p>mine</p>", self.text("slides/a.html", r["kept"]))
        self.assertIn("<p>later</p>", self.text("slides/a.html", other["kept"]))

    def test_an_edit_is_no_conflict_with_its_own_earlier_saves(self):
        # A page's last save, sent as it goes, names the version the save before it was typed on.
        deck = json.loads(self.text("deck.json"))
        mine = lambda words: {"slides/a.html": f'<section id="a"><p>{words}</p></section>', "deck.json": json.dumps({**deck, "cover": "a"})}
        self.assertEqual(op(self.aid, "save", base_version=1, files=mine("m"), edit="e1"), {"ok": True, "version": 2})
        self.assertEqual(op(self.aid, "save", base_version=1, files=mine("mine"), edit="e1"), {"ok": True, "version": 3})
        store.publish(aid=self.aid, base=True, files={"slides/b.html": '<section id="b"><p>theirs</p></section>'})
        self.assertEqual(op(self.aid, "save", base_version=1, files=mine("mine."), edit="e1"), {"ok": True, "version": 5, "merged": True})
        self.assertIn("mine.", self.text("slides/a.html"))
        # and one that a newer version did change leaves the merged one, which comes back as the newest
        store.publish(aid=self.aid, base=True, files={"deck.json": {**deck, "cover": "b"}})
        r = op(self.aid, "save", base_version=5, files=mine("mine.."), edit="e1")
        self.assertIn("mine..", self.text("slides/a.html", r["kept"]))
        self.assertIn("theirs", self.text("slides/b.html"))

    def test_a_layout_slide_changed_in_deck_json_is_the_same_slide(self):
        deck = json.loads(self.text("deck.json"))
        deck["slides"] = [{"id": "a", "layout": "title", "title": "Theirs"}]
        store.publish(aid=self.aid, base=True, files={"deck.json": deck})
        r = op(self.aid, "save", base_version=1, files={"slides/a.html": '<section id="a"><p>mine</p></section>'})
        self.assertEqual((r.get("kept"), r["version"]), (3, 4))
        self.assertNotIn("slides/a.html", store.list_files(self.aid, 4))

    def test_an_edit_on_a_version_no_longer_kept_is_not_lost(self):
        store.publish(aid=self.aid, base=True, files={"slides/b.html": '<section id="b"></section>'})
        r = op(self.aid, "save", base_version=77, files={"slides/a.html": '<section id="a"><p>mine</p></section>'})
        self.assertIn("mine", self.text("slides/a.html", r["kept"]))

    def test_a_page_that_loads_the_newest_has_its_edit_kept_beside_it(self):
        aid = store.publish(title="F", type="design", files={"canvas.json": {"artboards": []}})["id"]
        store.publish(aid=aid, base=True, files={"canvas.json": {"artboards": [], "title": "x"}})
        r = op(aid, "save", base_version=1, files={"canvas.json": '{"artboards": [], "title": "mine"}'})
        self.assertEqual(r, {"ok": False, "conflict": True, "kept": 3, "version": 4})


class UnreadEditTests(unittest.TestCase):
    """Hermes' publish over a version the person saved, which Hermes hasn't read, is refused."""

    def test_publish_needs_a_read_after_the_persons_save(self):
        sys.path.insert(0, str(ROOT / "tests"))
        from test_types import load_plugin
        p = load_plugin()
        deck = {"title": "D", "order": ["a"], "slides": [{"id": "a", "layout": "title", "title": "A"}]}
        kw = {"session_id": "chat-1"}
        p._guide({"type": "slides"}, **kw)
        aid = json.loads(p._publish({"title": "D", "type": "slides", "files": {"deck.json": deck}, "open": False}, **kw))["id"]
        self.assertTrue(json.loads(p._publish({"id": aid, "files": {"deck.json": deck}, "open": False}, **kw))["ok"])
        op(aid, "save", base_version=2, files={"slides/a.html": '<section id="a"><p>mine</p></section>'})
        r = json.loads(p._publish({"id": aid, "files": {"deck.json": deck}, "open": False}, **kw))
        self.assertFalse(r["ok"])
        # A whole publish of deck.json alone would delete the slide the person saved, never shown to Hermes.
        self.assertEqual((r["code"], r["would_delete"]), ("would_delete", ["slides/a.html"]))
        self.assertIn("mine", json.loads(p._read({"id": aid, "path": "slides/a.html"}, **kw))["content"])
        self.assertTrue(json.loads(p._publish({"id": aid, "files": {"deck.json": deck}, "open": False}, **kw))["ok"])


    def test_publish_needs_a_read_after_an_edit_kept_beside_the_newest(self):
        sys.path.insert(0, str(ROOT / "tests"))
        from test_types import load_plugin
        p = load_plugin()
        kw = {"session_id": "chat-1", "task_id": "kept-1"}
        slide = lambda words: f'<section id="a"><p>{words}</p></section>'

        def publish(words):
            return json.loads(p._publish({"id": aid, "base": True, "files": {"slides/a.html": slide(words)}, "open": False}, **kw))
        p._guide({"type": "slides"}, **kw)
        aid = json.loads(p._publish({"title": "K", "type": "slides", "files": {"deck.json": {"title": "K", "order": ["a"]}, "slides/a.html": slide("one")}, "open": False}, **kw))["id"]
        self.assertTrue(publish("two")["ok"])
        op(aid, "save", base_version=1, files={"slides/a.html": slide("mine")}, edit="e1")
        refused = publish("three")
        self.assertEqual(refused["code"], "stale_version")
        self.assertIn("slides/a.html", refused["live"]["kept_edit"])
        self.assertIn("ha_read version=3", refused["live"]["kept_edit"])
        landed = publish("three")  # told once, then its own to decide
        self.assertTrue(landed["ok"])
        self.assertNotIn("kept_edit", landed)
        other = {"session_id": "chat-2", "task_id": "kept-2"}
        self.assertIn("only in v3", json.loads(p._read({"id": aid}, **other))["kept_edit"])
        self.assertNotIn("kept_edit", json.loads(p._read({"id": aid}, **other)))


class SharedFileTests(unittest.TestCase):
    """A new version links the files it doesn't change; writing one must never touch an older version."""

    def test_older_versions_stay_as_they_were(self):
        aid = store.publish(title="Img", type="slides", files={"deck.json": {"order": []}, "img/a.png": {"base64": PNG},
                                                              "slides/a.html": "<section id=a>one</section>"})["id"]
        store.publish(aid=aid, base=True, files={"slides/a.html": "<section id=a>two</section>"})
        store.publish(aid=aid, base=True, files={"img/a.png": {"base64": base64.b64encode(b"GIF89a").decode()}})
        v1, v2, v3 = (store.version_dir(aid, n) for n in (1, 2, 3))
        self.assertIn("one", (v1 / "slides" / "a.html").read_text())
        self.assertIn("two", (v2 / "slides" / "a.html").read_text())
        self.assertEqual((v2 / "img" / "a.png").read_bytes()[:4], b"\x89PNG")
        self.assertEqual((v3 / "img" / "a.png").read_bytes(), b"GIF89a")

    def test_publishing_a_folder_over_a_base(self):
        aid = store.publish(title="F", html="<p>old</p>")["id"]
        src = Path(tempfile.mkdtemp()) / "site"
        src.mkdir()
        (src / "index.html").write_text("<p>new</p>", encoding="utf-8")
        store.publish(aid=aid, base=True, path=str(src))
        self.assertIn("old", (store.version_dir(aid, 1) / "index.html").read_text())
        self.assertIn("new", (store.version_dir(aid, 2) / "index.html").read_text())
        store.publish(aid=aid, base=True, html="<p>third</p>")
        self.assertIn("new", (store.version_dir(aid, 2) / "index.html").read_text())


class RuntimeTests(unittest.TestCase):
    def test_editor_presenter_and_text_layer_ship(self):
        m = store.publish(path=str(ROOT / "examples" / "slides-layout"), title="L", type="slides")
        html = render.render(m, store.version_dir(m["id"]))
        for marker in ("function magicMove", "function setPresenter", "kit.pdfText(PDFLib", "function itemOf(t)", "function reorder(el, ev)", "function detach()", "function drawProps()",
                       "window.slideTheme", "L.blank", "data-deco", "function layoutGrid(onPick", "sl-first"):
            self.assertIn(marker, html)


try:
    import _browser as B
except ImportError:  # run from elsewhere
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import _browser as B

READY = "await api.sleep(300); for (let i = 0; i < 60; i++) { if (await api.top('window.__events.some(e => e.event === \"ready\")')) break; await api.sleep(150) }"
# a button of the page by its words (English or Hungarian), shown
BTN = ("window.BTN = labs => [...document.querySelectorAll('button')].find(b => labs.includes(b.getAttribute('aria-label') || b.title)"
       " && b.getClientRects().length && getComputedStyle(b).visibility !== 'hidden')")
PROPS, CLOSE = '["Properties", "Tulajdonságok"]', '["Close", "Bezárás"]'
# what the page tests' bodies use: a button by its words, a menu's item by its text, a shortcut on what has the focus, a press on an element
DO = f"""await api.frame({json.dumps(BTN)})
const VIEW = '["View", "Nézet"]', ADD = '["Add slide", "Új dia"]'
const click = async labs => {{ await api.frame('BTN(' + labs + ').click()'); await api.sleep(400) }}
const item = async re => {{ await api.frame('[...document.querySelectorAll(".kit-menu button")].find(b => ' + re + '.test(b.textContent)).click()'); await api.sleep(600) }}
const keys = async (key, how) => {{ await api.frame('document.activeElement.dispatchEvent(new KeyboardEvent("keydown", ' + JSON.stringify(Object.assign({{ key, bubbles: true, cancelable: true }}, how)) + '))'); await api.sleep(300) }}
const thumb = i => 'document.querySelectorAll("#sl-rail .sl-thumb")[' + i + ']'
const words = re => '[...document.querySelectorAll(".sl-clip p, .sl-clip h1, .sl-clip h2")].find(p => ' + re + '.test(p.textContent))'
const pressOn = async js => {{ const at = await api.frame('(() => {{ const b = ' + js + '.getBoundingClientRect(); return [b.left + 40, b.top + b.height / 2] }})()'); await api.mouse(at[0], at[1]); await api.sleep(300) }}
const cardRow = labels => '[...document.querySelectorAll("#sl-props .dc-row")].find(r => ' + JSON.stringify(labels) + '.includes(r.firstChild.textContent))'
const choose = async (labels, re) => {{ await api.clickIn(cardRow(labels) + '.querySelector(".dc-dd")'); await api.sleep(200); await item(re) }}
const count = () => api.frame('document.querySelectorAll("#sl-rail .sl-thumb").length')
"""
# every shown control of the chrome inside the window, and no two pills on one another
FITS = r"""(() => { const bad = [], vw = innerWidth
  const shown = el => { const r = el.getBoundingClientRect(); if (r.width < 1) return null; for (let e = el; e; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') return null } return r }
  document.querySelectorAll('button, select, input').forEach(el => { if (el.closest('#sl-strip, #sl-stage')) return; const r = shown(el); if (r && (r.left < -0.5 || r.right > vw + 0.5)) bad.push('off: ' + (el.getAttribute('aria-label') || el.textContent).trim()) })
  const pills = [...document.querySelectorAll('.sl-pill')].map(shown).filter(Boolean)
  for (let i = 0; i < pills.length; i++) for (let j = i + 1; j < pills.length; j++) { const a = pills[i], b = pills[j]; if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) bad.push('pills meet') }
  return bad })()"""


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class PageTests(unittest.TestCase):
    """Round 4: the properties column went blank after All slides -> One slide; a thumbnail kept its "picked" outline;
    at 400 px the pills ran off the window and over the properties column."""

    @classmethod
    def setUpClass(cls):
        cls.host = B.Host()
        cls.aid = store.publish(path=str(ROOT / "examples" / "slides"), title="Deck", type="slides")["id"]

    @classmethod
    def tearDownClass(cls):
        cls.host.close()

    def run_page(self, body, w=1000):
        r = B.drive(f"await api.size({w}, 760); await api.go({json.dumps(self.host.url(self.aid))}, 800); {READY}\n"
                    f"await api.sleep(800); {DO}" + body)
        self.assertIsNone(r.get("err"), r)
        return r["out"]

    def test_properties_come_back_after_all_slides(self):
        out = self.run_page(f"""
          await click({json.dumps(PROPS)})
          const before = await api.frame('document.getElementById("sl-props").querySelectorAll(".dc-row").length')
          await click(VIEW); await item('/^(Grid|Rács)/')
          const grid = await api.frame('[document.getElementById("sl-props").hidden, BTN({PROPS}).disabled]')
          await click(VIEW); await item('/One slide|Egy dia/')
          const after = await api.frame('[document.getElementById("sl-props").hidden, document.getElementById("sl-props").querySelectorAll(".dc-row").length, BTN({PROPS}).getAttribute("aria-pressed")]')
          return {{ before, grid, after }}
        """)
        self.assertGreater(out["before"], 0)
        self.assertEqual(out["grid"], [True, True])  # all slides: no column, the button off
        self.assertEqual(out["after"], [False, out["before"], "true"])

    def test_one_current_slide_and_no_stale_pick(self):
        out = self.run_page("""
          await api.clickIn(thumb(0))
          await api.frame(thumb(1) + '.dispatchEvent(new MouseEvent("contextmenu", {bubbles: true, cancelable: true}))'); await api.sleep(300)
          await api.key('Escape', 'Escape', 27); await api.sleep(200)
          await api.clickIn(thumb(2)); await api.sleep(300)
          return await api.frame('[...document.querySelectorAll("#sl-rail .sl-thumb")].map(b => (b.classList.contains("on") ? "on" : "") + (b.classList.contains("picked") && !b.classList.contains("on") ? "picked" : ""))')
        """)
        self.assertEqual(out, ["", "", "on", ""])

    def test_a_narrow_window(self):
        for w in (360, 400, 560):
            out = self.run_page(f"""
              const open = await api.frame({json.dumps(FITS)})
              await click({json.dumps(PROPS)})
              const sheet = await api.frame('(() => {{ const p = document.getElementById("sl-props"), r = p.getBoundingClientRect(); return [p.hidden, getComputedStyle(p).position, Math.round(r.right), !!BTN({CLOSE}), [...document.querySelectorAll(".sl-pill")].filter(x => x.getClientRects().length).length] }})()')
              const inSheet = await api.frame({json.dumps(FITS)})
              await click({json.dumps(CLOSE)})
              const closed = await api.frame('[document.getElementById("sl-props").hidden, document.activeElement && document.activeElement.getAttribute("aria-label")]')
              const first = await api.frame('document.querySelector("button").closest("#sl-top") !== null')
              return {{ open, sheet, inSheet, closed, first }}
            """, w=w)
            self.assertEqual(out["open"], [], w)
            self.assertEqual(out["sheet"], [False, "absolute", w, True, 0], w)  # a sheet over the stage, its Close; the pills under it step aside
            self.assertEqual(out["inSheet"], [], w)
            self.assertTrue(out["closed"][0], w)
            self.assertIn(out["closed"][1], ("Properties", "Tulajdonságok"))  # the focus back on its button
            self.assertTrue(out["first"])  # the toolbar first in the tab order

    def test_a_double_click_on_a_text_boxs_handle_edits_its_words(self):
        # Round 7h: at 19 % a text box is about as tall as its handles: a double click on its middle hit the centre
        # handle and started no editing. A double click on a handle edits as one on the box; a drag still sizes it.
        P = '[...document.querySelectorAll(".sl-clip p")].find(p => /Where orders/.test(p.textContent))'
        out = self.run_page(f"""
          const P = {json.dumps(P)}
          const hd = n => api.frame('(() => {{ const b = document.querySelector(".sl-handle[data-h=' + n + ']").getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2] }})()')
          const state = () => api.frame('(() => {{ const a = document.activeElement, s = getSelection(); return [document.querySelectorAll(".sl-handle").length, a.isContentEditable && a === ' + P + ', !!s.rangeCount && s.isCollapsed && a.contains(s.anchorNode)] }})()')
          const at = await api.frame('(() => {{ const b = ' + P + '.getBoundingClientRect(); return [b.left + 40, b.top + b.height / 2] }})()')
          await api.mouse(at[0], at[1]); await api.sleep(300)
          const n = await hd("n")
          await api.mouse(n[0], n[1]); await api.sleep(300)
          const once = await state()
          await api.mouse(n[0], n[1], 2); await api.sleep(300)
          const selected = await state()
          await api.type("Z"); await api.sleep(200)
          const typed = await api.frame(P + '.textContent.split("Z").length - 1')
          const box = await api.frame('(() => {{ const b = document.querySelector(".sl-clip section:not([hidden])").getBoundingClientRect(); return [b.left + 3, b.bottom - 3] }})()')
          await api.mouse(box[0], box[1]); await api.sleep(300)
          const none = await state()
          await api.mouse(n[0], n[1] + 7, 2); await api.sleep(300) // in the box, by its handle once drawn (outside so small a box: round 8)
          const unselected = await state()
          await api.key("Escape", "Escape", 27); await api.sleep(300)
          await api.mouse(at[0], at[1]); await api.sleep(300)
          const w0 = await api.frame(P + '.getBoundingClientRect().width')
          const e2 = await hd("e"); await api.drag(e2[0], e2[1], e2[0] - 40, e2[1]); await api.sleep(300)
          return {{ once, selected, typed, none, unselected, w: [w0, await api.frame(P + '.getBoundingClientRect().width')], drag: await state() }}
        """)
        self.assertEqual(out["once"], [8, False, False])  # a click on a handle: still selected, no editing
        self.assertEqual(out["selected"], [0, True, True])  # the selected box's handle: its words, a caret in them
        self.assertEqual(out["typed"], 1)
        self.assertEqual(out["none"][0], 0)
        self.assertEqual(out["unselected"], [0, True, False])  # the first click selects, the second is on the box, not on a handle: its word is picked
        self.assertLess(out["w"][1], out["w"][0] - 20)  # a drag sizes it
        self.assertEqual(out["drag"][:2], [8, False])

    def test_words_typed_just_before_the_frame_goes_are_saved_once(self):
        # Round 7f: Hermes takes the frame away (the gallery opened) under a second after the last key: the frame
        # gets pagehide, never beforeunload, so the edit waiting for its pause was lost.
        aid = store.publish(path=str(ROOT / "examples" / "slides"), title="Deck", type="slides")["id"]
        r = B.drive(f"await api.size(1000, 760); await api.go({json.dumps(self.host.url(aid))}, 800); {READY}\n"
                    "await api.sleep(800)\n"
                    "const at = await api.frame('(() => { const p = [...document.querySelectorAll(\".sl-clip p\")].find(p => /Where orders/.test(p.textContent)); const b = p.getBoundingClientRect(); return [b.left + 40, b.top + b.height / 2] })()')\n"
                    "await api.mouse(at[0], at[1], 2); await api.sleep(300)\n"
                    "await api.key('End', 'End', 35); await api.type(' typed late'); await api.sleep(400)\n"
                    "await api.top('document.getElementById(\"f\").remove()'); await api.sleep(2500)\n"
                    "return await api.top('window.__ops.filter(o => o.op === \"save\").map(o => JSON.stringify(o.args.files).includes(\"typed late\"))')")
        self.assertIsNone(r.get("err"), r)
        self.assertEqual(r["out"], [True])
        self.assertEqual(len(store.get_meta(aid)["versions"]), 2)
        self.assertIn("typed late", (store.version_dir(aid) / "slides" / "cover.html").read_text(encoding="utf-8"))

    def test_an_empty_deck_offers_its_layouts_and_a_pick_adds_the_first_slide(self):
        aid = store.publish(title="Empty", type="slides", files={"deck.json": {"title": "E", "order": []}})["id"]
        r = B.drive(f"await api.size(1000, 760); await api.go({json.dumps(self.host.url(aid))}, 800); {READY}\n"
                    "await api.sleep(800)\n"
                    "const presentOff = () => api.frame('document.querySelector(\"#sl-top [aria-label=Present], #sl-top [aria-label=Vetítés]\").disabled'); const before = await presentOff(); const offered = await api.frame('document.querySelectorAll(\".sl-first .sl-newitem\").length')\n"
                    "await api.frame('document.querySelector(\".sl-first .sl-newitem\").click()'); await api.sleep(3000)\n"
                    "const presentable = await presentOff(); const after = await api.frame('[!!document.querySelector(\".sl-first\"), document.querySelectorAll(\"#sl-rail .sl-thumb\").length]')\n"
                    "return { offered, after, off: [before, presentable], saves: await api.top('window.__ops.filter(o => o.op === \"save\").length') }")
        self.assertIsNone(r.get("err"), r)
        self.assertEqual(r["out"]["offered"], 4)
        self.assertEqual(r["out"]["off"], [True, False])  # Present, before and after
        self.assertEqual(r["out"]["after"], [False, 1])
        self.assertGreaterEqual(r["out"]["saves"], 1)
        self.assertEqual(len(json.loads((store.version_dir(aid) / "deck.json").read_text(encoding="utf-8"))["order"]), 1)

    def run_fresh(self, body):
        """body on a deck of its own (it saves), the page's BTN and click as in run_page."""
        aid = store.publish(path=str(ROOT / "examples" / "slides"), title="Deck", type="slides")["id"]
        r = B.drive(f"await api.size(1000, 760); await api.go({json.dumps(self.host.url(aid))}, 800); {READY}\n"
                    f"await api.sleep(800); {DO}" + body)
        self.assertIsNone(r.get("err"), r)
        return aid, r["out"]

    def test_the_host_edit_menu_undoes_wherever_the_focus_is(self):
        # The deck declares Undo/Redo and its shortcuts; the host's Undo comes as a key press on the focused field of the
        # properties (the slide's transition), which the deck's own keys leave alone.
        _, out = self.run_fresh(f"""
          const declared = await api.top('window.__ops.filter(o => o.op === "chrome" && o.args.edit).map(o => [o.args.edit, o.args.shortcuts.some(s => s.keys === "B / W")])')
          await click({json.dumps(PROPS)})
          await choose(["Transition", "Áttűnés"], "/^(Push|Betolás)/")
          const transition = 'document.querySelector(".sl-clip section").getAttribute("data-transition")'
          const set = await api.frame(transition)
          const focused = await api.frame('document.activeElement.tagName')
          await api.top('window.__post("edit", {{command: "undo"}})'); await api.sleep(400)
          return {{ declared, set, focused, after: await api.frame(transition) }}
        """)
        self.assertEqual(out["declared"], [[["undo", "redo", "find"], True]])
        self.assertEqual([out["set"], out["focused"]], ["push", "BUTTON"])
        self.assertEqual(out["after"], "fade")  # the example's cover fades in

    def test_the_animate_section_sets_a_build_saved_and_undoable(self):
        P = '[...document.querySelectorAll(".sl-clip p")].find(p => /Where orders/.test(p.textContent))'
        _, out = self.run_fresh(f"""
          const P = {json.dumps(P)}
          const at = await api.frame('(() => {{ const b = ' + P + '.getBoundingClientRect(); return [b.left + 40, b.top + b.height / 2] }})()')
          await api.mouse(at[0], at[1]); await api.sleep(300)
          await click({json.dumps(PROPS)})
          await api.frame('document.querySelectorAll("#sl-props .dc-tabs button")[1].click()')
          await click('["Add an animation", "Animáció hozzáadása"]'); await item("/^(Rise|Felemelkedés)/")
          await api.sleep(2500)
          const set = await api.frame('[' + P + '.getAttribute("data-build-in"), document.querySelectorAll("#sl-props .dc-orow").length]')
          const sent = await api.top('window.__ops.filter(o => o.op === "save").map(o => o.args.files["slides/cover.html"])')
          await api.top('window.__post("edit", {{command: "undo"}})'); await api.sleep(400)
          return {{ set, sent, undone: await api.frame(P + '.hasAttribute("data-build-in")') }}
        """)
        self.assertEqual(out["set"], ["rise", 1])  # the build, the slide's list of one
        self.assertFalse(out["undone"])
        self.assertIn('data-build-in="rise"', out["sent"][0])

    def test_present_from_the_beginning_and_a_black_screen(self):
        _, out = self.run_fresh("""
          await api.clickIn('document.querySelectorAll("#sl-rail .sl-thumb")[2]'); await api.sleep(300)
          await click('["Ways to present", "Vetítési módok"]')
          await item('/From the beginning|Az elejétől/')
          const shown = () => api.frame('document.querySelector("#sl-present .sl-count").textContent')
          const black = () => api.frame('!document.querySelector("#sl-present .sl-pblack").hidden')
          const first = await shown()
          await api.key("b", "KeyB", 66); await api.sleep(200)
          const on = await black()
          await api.key("ArrowRight", "ArrowRight", 39); await api.sleep(300)
          const back = [await black(), await shown()]
          await api.key("Escape", "Escape", 27); await api.sleep(300)
          return { first, on, back }
        """)
        self.assertEqual(out["first"], "1 / 4")
        self.assertTrue(out["on"])
        self.assertEqual(out["back"], [False, "1 / 4"])  # the key only brought the slide back

    def test_the_counter_counts_only_the_slides_presented(self):
        _, out = self.run_fresh("""
          await api.frame('document.querySelectorAll("#sl-rail .sl-thumb")[1].dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }))'); await api.sleep(300)
          await item('/Skip slide|Dia kihagyása/')
          await click('["Ways to present", "Vetítési módok"]')
          await item('/From the beginning|Az elejétől/')
          const shown = () => api.frame('document.querySelector("#sl-present .sl-count").textContent')
          const seen = [await shown()]
          await api.key("ArrowRight", "ArrowRight", 39); await api.sleep(300)
          seen.push(await shown())
          await api.key("3", "Digit3", 51); await api.sleep(300)
          seen.push(await shown())
          await api.key("Escape", "Escape", 27); await api.sleep(300)
          return seen
        """)
        self.assertEqual(out, ["1 / 3", "2 / 3", "3 / 3"])  # slide 2 skipped: 1, then the deck's third, and 3 is the last one shown

    def test_pptx_as_pictures_has_one_picture_per_slide(self):
        _, out = self.run_fresh("""
          const sent = 'window.__ops.find(o => o.op === "download")'
          await api.top('window.__post("export", {id: "pptx-pictures"})')
          for (let i = 0; i < 160 && !(await api.top('!!' + sent)); i++) await api.sleep(250)
          return await api.top(sent + '.args.content.arrayBuffer().then(b => [' + sent + '.args.name, new Set(new TextDecoder("latin1").decode(new Uint8Array(b))'
            + '.match(/ppt\\\\/media\\\\/[^\\\\x00-\\\\x1f"<]+?\\\\.png/g)).size])')
        """)
        self.assertTrue(out[0].endswith(".pptx"))
        self.assertEqual(out[1], 4)  # the example deck's four slides, each one picture

    def test_delete_takes_the_selected_element_never_its_slide(self):
        # the press on an element left the focus on the thumbnail pressed before, whose Delete took the whole slide
        _, out = self.run_fresh("""
          await api.clickIn(thumb(0)); await pressOn(words('/Where orders/'))
          await api.key("Delete", "Delete", 46); await api.sleep(300)
          const element = [await count(), await api.frame('!!' + words('/Where orders/'))]
          await api.clickIn(thumb(1)); await api.key("Delete", "Delete", 46); await api.sleep(300)
          return { element, slide: await count() }
        """)
        self.assertEqual(out, {"element": [4, False], "slide": 3})

    def test_bold_in_a_text_edit_is_an_undo_step(self):
        _, out = self.run_fresh("""
          const html = () => api.frame(words('/Where orders/') + '.innerHTML')
          const before = await html()
          await pressOn(words('/Where orders/')); await keys("Enter")
          await click('["Bold", "Félkövér"]')
          const bold = await html()
          await api.top('window.__post("edit", {command: "undo"})'); await api.sleep(400)
          return [bold !== before, (await html()) === before]
        """)
        self.assertEqual(out, [True, True])

    def test_the_saves_of_one_editing_session_are_one_version(self):
        aid, out = self.run_fresh("""
          await pressOn(words('/Where orders/')); await keys("ArrowRight"); await api.sleep(2200)
          await keys("ArrowDown"); await api.sleep(2200)
          return await api.top('window.__ops.filter(o => o.op === "save").length')
        """)
        self.assertEqual(out, 2)
        self.assertEqual(len(store.get_meta(aid)["versions"]), 2)

    def test_an_earlier_version_is_looked_at_not_edited(self):
        aid, out = self.run_fresh("""
          await pressOn(words('/Where orders/'))
          await api.top('window.__post("versions", {latest: 2, shown: 1})'); await api.sleep(400)
          const chrome = await api.frame('[document.querySelectorAll(".sl-pill, .sl-railadd, .sl-selbox").length, !!BTN(' + ADD + '), document.querySelector(".sl-status").textContent !== ""]')
          await pressOn(words('/Where orders/')); await api.key("Delete", "Delete", 46)
          await api.clickIn(thumb(1)); await api.key("Delete", "Delete", 46); await keys("d", {ctrlKey: true}); await keys("r"); await api.sleep(2000)
          return { chrome, slides: await count(), at: await api.frame('[...document.querySelectorAll("#sl-rail .sl-thumb")].findIndex(b => b.classList.contains("on"))'),
            saves: await api.top('window.__ops.filter(o => o.op === "save").length') }
        """)
        self.assertEqual(out, {"chrome": [0, False, True], "slides": 4, "at": 1, "saves": 0})
        self.assertEqual(len(store.get_meta(aid)["versions"]), 1)

    def test_the_html_export_shows_one_slide_at_a_time(self):
        # a layout's section has a display of its own, which kept every slide shown, the first on top
        aid = store.publish(path=str(ROOT / "examples" / "slides-layout"), title="Layouts", type="slides")["id"]
        r = B.drive(f"await api.size(1000, 760); await api.go({json.dumps(self.host.url(aid))}, 800); {READY}\n"
                    """await api.top('window.__post("export", {id: "html"})'); await api.sleep(800)
          await api.top(`window.__ops.find(o => o.op === "download").args.content.text ? window.__ops.find(o => o.op === "download").args.content.text().then(t => { window.__doc = t }) : (window.__doc = window.__ops.find(o => o.op === "download").args.content, 1)`)
          await api.sleep(300)
          return await api.top(`(() => { const f = document.createElement("iframe"); f.style.cssText = "width:900px;height:500px"; document.body.appendChild(f); const d = f.contentDocument; d.open(); d.write(window.__doc); d.close()
            const shown = () => [...d.querySelectorAll("#c > section")].map(s => f.contentWindow.getComputedStyle(s).display !== "none" ? 1 : 0).join("")
            const first = shown(); f.contentWindow.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" })); return [first, shown()] })()`)""")
        self.assertIsNone(r.get("err"), r)
        first, second = r["out"]
        self.assertEqual((first[:2], second[:2], first.count("1"), second.count("1")), ("10", "01", 1, 1))

    def test_a_comment_mark_in_the_grid_is_on_the_grids_thumbnail(self):
        _, out = self.run_fresh("""
          await click(VIEW); await item('/^(Grid|Rács)/')
          await api.top('window.__post("comment-mode", {on: true})'); await api.sleep(300)
          await api.clickIn('document.querySelectorAll("#sl-grid .sl-thumb")[1]'); await api.sleep(300)
          const at = await api.frame('(() => { const b = document.querySelectorAll("#sl-grid .sl-thumb")[1].getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top)] })()')
          return { at, rect: await api.top('window.__events.filter(e => e.event === "comment").map(e => e.detail.rect).pop()') }
        """)
        self.assertEqual([round(out["rect"]["x"]), round(out["rect"]["y"])], out["at"])

    def test_picked_slides_are_moved_copied_and_deleted_together(self):
        _, out = self.run_fresh("""
          const ids = () => api.frame('[...document.querySelectorAll("#sl-rail .sl-thumb")].map(b => b.title.split(" · ")[0])')
          const start = await ids()
          await api.clickIn(thumb(1)); await api.frame(thumb(2) + '.dispatchEvent(new MouseEvent("click", {bubbles: true, shiftKey: true}))')
          await keys("ArrowUp", {ctrlKey: true, shiftKey: true})
          const moved = await ids()
          await keys("d", {ctrlKey: true})
          const copied = await ids()
          await keys("Backspace")
          const deleted = await ids()
          await keys("z", {ctrlKey: true}); await keys("z", {ctrlKey: true}); await keys("z", {ctrlKey: true})
          return { start, moved, copied, deleted, back: await ids() }
        """)
        a, b, c, d = out["start"]
        self.assertEqual(out["moved"], [b, c, a, d])
        self.assertEqual(out["copied"], [b, c, b, c, a, d])
        self.assertEqual(out["deleted"], [b, c, a, d])  # the copies, which were picked
        self.assertEqual(out["back"], out["start"])

    def test_a_slide_added_goes_in_after_the_current_one_and_a_cut_one_is_pasted(self):
        aid, out = self.run_fresh("""
          const place = () => api.frame('[...document.querySelectorAll("#sl-rail .sl-thumb")].findIndex(b => b.classList.contains("on"))')
          await api.clickIn(thumb(1)); await click(ADD)
          await api.frame('[...document.querySelectorAll(".sl-newitem")].find(b => /Title . body|Cím . szöveg/.test(b.textContent)).click()'); await api.sleep(400)
          const added = [await count(), await place(), await api.frame('!!document.querySelector(".dc-pop")')]
          await api.clickIn(thumb(2))
          const menu = async re => { await api.frame('document.querySelectorAll("#sl-rail .sl-item")[' + await place() + '].querySelector(".sl-itemmore").click()'); await api.sleep(200); await item(re) }
          await menu('/Cut slide|Dia kivágása/')
          const cut = await count()
          await api.clickIn(thumb(3 - 0)); await menu('/Paste slide after|Dia beillesztése utána/')
          await menu('/Set as thumbnail|Legyen ez a bélyegkép/'); await api.sleep(2500)
          return { added, cut, pasted: [await count(), await place()] }
        """)
        self.assertEqual(out, {"added": [5, 2, False], "cut": 4, "pasted": [5, 4]})
        deck = json.loads((store.version_dir(aid) / "deck.json").read_text(encoding="utf-8"))
        self.assertEqual(deck["cover"], deck["order"][4])

    def test_group_lock_order_and_align(self):
        _, out = self.run_fresh("""
          const section = 'document.querySelector(".sl-clip section")'
          await api.clickIn(thumb(1))
          await keys("r"); await keys("o")
          const kinds = () => api.frame('[...' + section + '.querySelectorAll("[data-shape]")].map(e => e.dataset.shape)')
          const oval = await api.frame(section + '.querySelector("[data-shape=ellipse]").style.borderRadius')
          await keys("[")
          const back = await kinds()
          await keys("a", {code: "KeyA", altKey: true})
          const left = await api.frame(section + '.querySelector("[data-shape=ellipse]").style.left')
          const picks = await api.frame('[...' + section + '.querySelectorAll("[data-shape]")].map(e => { const b = e.getBoundingClientRect(); return [b.left + 8, b.top + b.height / 2] })')
          await api.frame('document.querySelector(".sl-clip [data-shape=rect]").dispatchEvent(new PointerEvent("pointerdown", {bubbles: true, cancelable: true, shiftKey: true}))'); await api.sleep(200)
          await keys("g", {ctrlKey: true})
          const group = await api.frame('(() => { const g = ' + section + '.querySelector("[data-group]"); return [g.children.length, g.style.left, document.querySelectorAll(".sl-selbox").length] })()')
          await keys("l", {ctrlKey: true, shiftKey: true}); await keys("ArrowRight")
          const locked = await api.frame('[' + section + '.querySelector("[data-group]").style.left, document.querySelectorAll(".sl-handle").length]')
          await keys("l", {ctrlKey: true, shiftKey: true}); await keys("ArrowRight")
          const nudged = await api.frame(section + '.querySelector("[data-group]").style.left')
          await keys("g", {ctrlKey: true, shiftKey: true})
          return { oval, back, left, group, locked, nudged, after: await api.frame('[' + section + '.querySelectorAll("[data-group]").length, ' + section + '.querySelector("[data-shape=ellipse]").style.left]') }
        """)
        self.assertEqual(out["oval"], "50%")
        self.assertEqual(out["back"][0], "ellipse")  # sent under the rectangle
        self.assertEqual((out["left"], out["group"]), ("0px", [2, "0px", 1]))
        self.assertEqual((out["locked"], out["nudged"], out["after"]), (["0px", 0], "1px", [0, "1px"]))

    def test_a_locked_element_takes_no_change_until_it_is_unlocked(self):
        _, out = self.run_fresh("""
          await click('["Properties", "Tulajdonságok"]')
          const box = words('/Where orders/'), html = () => api.frame('(p => p ? p.outerHTML : null)(' + box + ')'), kept = {}
          await pressOn(box); await keys("c", {ctrlKey: true, altKey: true, code: "KeyC"}); await keys("l", {ctrlKey: true, shiftKey: true})
          const locked = await html(), parts = () => api.frame('document.querySelectorAll(".sl-clip section *").length'), n = await parts()
          for (const [name, key, how] of [["delete", "Delete"], ["enter", "Enter"], ["duplicate", "d", {ctrlKey: true}], ["look", "v", {ctrlKey: true, altKey: true, code: "KeyV"}], ["nudge", "ArrowRight"], ["colour", "a", {altKey: true, code: "KeyA"}], ["order", "["]]) {
            await keys(key, how); kept[name] = (await html()) === locked && (await parts()) === n
          }
          await api.frame('document.dispatchEvent(new ClipboardEvent("cut", {bubbles: true, cancelable: true, clipboardData: new DataTransfer()}))'); kept.cut = (await html()) === locked
          const at = await api.frame('(() => { const b = ' + box + '.getBoundingClientRect(); return [b.left + 40, b.top + b.height / 2] })()')
          await api.mouse(at[0], at[1], 2); await api.sleep(300); kept.dblclick = (await html()) === locked
          const tools = await api.frame('document.querySelectorAll(".sl-tools button").length')
          const open = await api.frame('document.querySelectorAll("#sl-props :is(input, .dc-dd):enabled").length')
          await keys("a", {ctrlKey: true}); await keys("Delete")
          const left = await api.frame('[...document.querySelectorAll(".sl-clip section > :not(aside):not([data-deco])")].map(e => e.contains(' + box + '))')
          await keys("l", {ctrlKey: true, shiftKey: true}); await keys("Delete")
          return { kept, tools, open, left, unlocked: await html() }
        """)
        self.assertEqual([name for name, kept in out["kept"].items() if not kept], [], out)
        self.assertLessEqual(out["tools"], 3, out)  # Ask Hermes, Comment and the menu
        self.assertEqual(out["open"], 0, out)
        self.assertEqual(out["left"], [True], out)  # of all of them, only the locked one stays
        self.assertIsNone(out["unlocked"], out)

    def test_an_element_stays_on_its_slide_and_selected_after_undo(self):
        _, out = self.run_fresh("""
          await click('["Properties", "Tulajdonságok"]'); await keys("r"); await keys("o")
          const oval = 'document.querySelector(".sl-clip [data-shape=ellipse]")', left = () => api.frame(oval + '.style.left')
          const middle = await api.frame('(() => { const b = ' + oval + '.getBoundingClientRect(), s = document.querySelector(".sl-clip").getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2, s.left] })()')
          await api.drag(middle[0], middle[1], middle[2] - 60, middle[1]); await api.sleep(300)
          const dragged = await left()
          await keys("z", {ctrlKey: true})
          const undone = [await left(), await api.frame('document.querySelectorAll(".sl-selbox").length')]
          await keys("[", {ctrlKey: true, code: "BracketLeft"}); await keys("z", {ctrlKey: true}); await keys("ArrowRight")
          const layer = [await left(), await api.frame('document.querySelector(".sl-clip [data-shape=rect]").style.left')]
          const typed = await api.frame('(() => { const i = document.querySelector("#sl-props input[aria-label=X]"); i.value = "-5000"; i.dispatchEvent(new Event("change")); return [' + oval + '.style.left, document.querySelector("#sl-props input[aria-label=X]").value] })()')
          // released where the page never hears of it: the next move comes with no button down
          await keys("z", {ctrlKey: true})
          await api.pointer("mouseMoved", middle[0], middle[1]); await api.pointer("mousePressed", middle[0], middle[1], true)
          await api.pointer("mouseMoved", middle[0] + 30, middle[1], true); await api.pointer("mouseMoved", middle[0] + 60, middle[1], true); await api.sleep(200)
          const held = await left()
          await api.pointer("mouseMoved", middle[0] + 120, middle[1], false); await api.pointer("mouseMoved", middle[0] + 150, middle[1], false); await api.sleep(200)
          const lost = await left(); await api.pointer("mouseReleased", middle[0] + 150, middle[1], false)
          return { dragged, undone, layer, typed, held, lost }
        """)
        self.assertEqual(out["dragged"], "-292px", out)  # 300 px wide: 8 of them stay
        self.assertEqual(out["undone"], ["810px", 1], out)
        self.assertEqual(out["layer"], ["811px", "810px"], out)  # still the oval, though its place among the layers changed
        self.assertEqual(out["typed"], ["-292px", "-292px"], out)
        self.assertNotEqual(out["held"], "811px", out)
        self.assertEqual(out["lost"], out["held"], out)

    def test_thumbnails_fill_their_boxes_at_any_width_and_carry_the_marks(self):
        _, out = self.run_fresh("""
          const fits = root => api.frame('[...document.querySelectorAll("' + root + ' .sl-box")].map(b => [b.clientWidth, Math.round(b.firstChild.getBoundingClientRect().width)])')
          const wide = await fits("#sl-rail"); await api.size(740, 700); await api.sleep(500)
          const narrow = await fits("#sl-rail")
          await click(VIEW); await item('/^(Grid|Rács)/')
          const grid = await fits("#sl-grid"); await api.size(1000, 760); await api.sleep(500)
          const gridWide = await fits("#sl-grid")
          await api.top('window.__post("pins", [{selector: "#cover", n: 1}])'); await api.sleep(600)
          const mark = await api.frame('(() => { const m = [...document.querySelectorAll("[data-hermes-pin]")].filter(p => p.getClientRects().length).map(p => p.getBoundingClientRect()), t = document.querySelector("#sl-grid .sl-thumb").getBoundingClientRect(); return [m.length, Math.abs(m[0].left - t.right) < 24, Math.abs(m[0].top - t.top) < 40] })()')
          await click(VIEW); await item('/One slide|Egy dia/')
          return { wide, narrow, grid, gridWide, back: await fits("#sl-rail"), mark }
        """)
        for name in ("wide", "narrow", "grid", "gridWide", "back"):
            for box, picture in out[name]:
                self.assertAlmostEqual(box, picture, delta=1, msg=f"{name}: {out}")
        self.assertLess(out["narrow"][0][0], out["wide"][0][0])
        self.assertEqual(out["mark"], [1, True, True], out)

    def test_the_text_tool_places_a_box_where_the_slide_is_clicked(self):
        _, out = self.run_fresh("""
          await api.clickIn('BTN(["Text box", "Szövegdoboz"])')
          const at = await api.frame('(() => { const b = document.querySelector(".sl-clip").getBoundingClientRect(); return [b.left + b.width * 0.25, b.top + b.height * 0.25] })()')
          await api.mouse(at[0], at[1]); await api.sleep(300); await api.type("Hello"); await api.sleep(200)
          return await api.frame('(() => { const s = ' + words('/^Hello$/') + '.style; return [Math.abs(parseFloat(s.left) - 480) < 4, Math.abs(parseFloat(s.top) - 248) < 4, s.width] })()')
        """)
        self.assertEqual(out, [True, True, "800px"])

    def test_ask_hermes_names_the_slide_or_the_selected_element(self):
        _, out = self.run_fresh("""
          const ask = async () => { await click('["Ask Hermes", "Kérdezd a Hermest"]'); await api.sleep(300) }
          await ask()
          await pressOn(words('/Where orders/')); await ask()
          return await api.top('window.__ops.filter(o => o.op === "ask.open").map(o => [o.args.label, o.args.data.slide, !!o.args.data.element])')
        """)
        self.assertEqual([x[1:] for x in out], [["cover", False], ["cover", True]])
        self.assertEqual(out[0][0], "Dia 1")
        self.assertTrue(out[1][0].startswith("Dia 1 · Where orders"), out)

    def test_a_titles_comment_mark_is_by_its_words(self):
        _, out = self.run_fresh("""
          const title = 'document.querySelector(".sl-clip h1, .sl-clip h2")'
          const selector = await api.frame('(() => { const t = ' + title + '; t.style.width = "1500px"; return "#cover " + t.tagName.toLowerCase() })()')
          await api.top('window.__post("pins", [{selector: ' + JSON.stringify(selector) + ', n: 1}])'); await api.sleep(600)
          return await api.frame('(() => { const words = document.createRange(), t = ' + title + '; words.selectNodeContents(t); const end = words.getBoundingClientRect().right;' +
            ' return [Math.round(t.getBoundingClientRect().right - end), Math.min(...[...document.querySelectorAll("[data-hermes-pin]")].map(p => Math.abs(p.getBoundingClientRect().left - end)))] })()')
        """)
        self.assertGreater(out[0], 40, out)
        self.assertLess(out[1], 12, out)

    def test_a_link_to_a_slide_is_copied_and_opens_it(self):
        _, out = self.run_fresh("""
          await api.clickIn(thumb(2)); await keys("l", {code: "KeyL", ctrlKey: true, altKey: true})
          const part = await api.top('window.__ops.filter(o => o.op === "link").map(o => o.args.part)')
          await api.clickIn(thumb(0)); await api.top('window.__post("goto", {part: ' + JSON.stringify(part[0]) + '})'); await api.sleep(300)
          return [part.length, await api.frame(thumb(2) + '.classList.contains("on")')]
        """)
        self.assertEqual(out, [1, True])


def shape(name, x, y, w, h, more=""):
    return (f'<div id="{name}" data-shape="rect" {more} style="position:absolute;box-sizing:border-box;margin:0;left:{x}px;top:{y}px;'
            f'width:{w}px;height:{h}px;background:#2563eb"></div>')


SHAPES = {
    "one": shape("mid", 700, 700, 500, 200) + shape("off", -592, 300, 600, 200),
    "two": '<div id="grp" data-group="" style="position:absolute;left:300px;top:200px;width:700px;height:300px">'
           + shape("ga", 0, 0, 300, 300) + shape("gb", 400, 0, 300, 300, 'data-locked=""') + "</div>",
    "turned": shape("tilt", 800, 400, 300, 100, 'data-x=""').replace("background", "transform:rotate(90deg);background") + shape("same", 100, 100, 200, 100)
              + '<div id="plain" style="position:absolute;left:300px;top:600px;width:400px;height:200px">' + shape("held", 0, 0, 100, 100, 'data-locked=""') + "</div>",
    "again": shape("same", 1200, 700, 200, 100),
    "three": '<p id="said" style="position:absolute;left:120px;top:400px;width:900px;margin:0">The commented words</p>'}


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class PlacedElementsTests(unittest.TestCase):
    """Live round 8: comments on another slide's element, an element sized off its slide, a locked part of a group, the
    handles over a thin strip, the keys after a field."""

    @classmethod
    def setUpClass(cls):
        cls.host = B.Host()

    @classmethod
    def tearDownClass(cls):
        cls.host.close()

    def run_shapes(self, body):
        files = {f"slides/{name}.html": f'<section id="{name}">{inner}</section>' for name, inner in SHAPES.items()}
        aid = store.publish(title="Shapes", type="slides", files={"deck.json": {"title": "Shapes", "order": list(SHAPES)}, **files})["id"]
        r = B.drive(f"await api.size(1200, 760); await api.go({json.dumps(self.host.url(aid))}, 800); {READY}\n await api.sleep(800); {DO}" + """
          const el = id => '.sl-clip #' + id
          const at = (x, y) => api.frame('(() => { const b = document.querySelector(".sl-clip").getBoundingClientRect(), k = b.width / 1920; return [b.left + ' + x + ' * k, b.top + ' + y + ' * k, k] })()')
          const pick = async (x, y) => { const p = await at(x, y); await api.mouse(p[0], p[1]); await api.sleep(300) }
          const styleOf = id => api.frame('(e => e && [e.style.left, e.style.top, e.style.width, e.style.height].join(" "))(document.querySelector("' + el(id) + '"))')
          const grip = h => api.frame('(() => { const b = document.querySelector(".sl-handle[data-h=' + h + ']").getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2] })()')
          const pull = async (h, dx, dy) => { const p = await grip(h), k = (await at(0, 0))[2]; await api.drag(p[0], p[1], p[0] + dx * k, p[1] + dy * k); await api.sleep(300) }
          const undo = async () => { await api.frame('document.activeElement.blur()'); await keys("z", { ctrlKey: true }) }
          const field = label => cardRow(label) + '.querySelector("input, .dc-dd")'
          const typeIn = async (label, value) => { await api.clickIn(field(label)); await api.frame(field(label) + '.select()'); await api.type(value) }
          const WIDTH = ["Width", "Szélesség"]
        """ + body)
        self.assertIsNone(r.get("err"), r)
        return r["out"]

    def test_a_comment_on_another_slides_element_is_marked_and_shown_on_the_slide_itself(self):
        out = self.run_shapes("""
          // where the marks are: over the big slide's words, or by a thumbnail
          const marks = () => api.frame('(() => { const s = document.querySelector(".sl-clip #said"), w = s && s.getBoundingClientRect(); return [...document.querySelectorAll("[data-hermes-pin]")].filter(b => b.style.display !== "none").map(b => { const r = b.getBoundingClientRect(); return w && w.width && r.top < w.bottom && r.bottom > w.top - 12 && r.left > w.left + 40 && r.left <= w.right + 20 ? "words" : "thumb" }).sort() })()')
          const ring = () => api.frame('(() => { const s = document.querySelector(".sl-clip #said"), w = s && s.getBoundingClientRect(); return !!w && [...document.querySelectorAll("html > [data-hermes-ui]")].some(b => { const r = b.getBoundingClientRect(); return b.style.position === "fixed" && Math.abs(r.left - w.left) < 12 && Math.abs(r.width - w.width) < 24 }) })()')
          const current = () => api.frame('[...document.querySelectorAll("#sl-rail .sl-thumb")].findIndex(b => b.classList.contains("on"))')
          const show = async () => { await api.top('window.__post("flash", {selector: "#said"})'); await api.sleep(400) }
          await api.top('window.__post("pins", [{selector: "#said", n: 1}])'); await api.sleep(500)
          const first = [await current(), await marks()]
          await show(); const shown = [await current(), await ring(), await marks()]
          await api.clickIn(thumb(0)); await click(VIEW); await item('/^(Grid|Rács)/')
          const grid = await marks()
          await show(); return { first, shown, grid, fromGrid: [await current(), await api.frame('!!document.getElementById("sl-grid")'), await marks()] }
        """)
        self.assertEqual(out["first"], [0, ["thumb"]], out)
        self.assertEqual(out["shown"], [4, True, ["thumb", "words"]], out)
        self.assertEqual(out["grid"], ["thumb"], out)
        self.assertEqual(out["fromGrid"], [4, False, ["thumb", "words"]], out)

    def test_sizing_an_element_leaves_a_part_of_it_on_the_slide_and_a_thin_part_is_dragged(self):
        out = self.run_shapes(f"""
          await click({json.dumps(PROPS)})
          await pick(3, 400); await pull("e", -60, 0); const dragged = await styleOf("off"); await undo()
          await pick(3, 400); await typeIn(WIDTH, "50"); await api.key("Tab", "Tab", 9); await api.sleep(300); const typed = await styleOf("off"); await undo()
          const strip = await at(3, 400); await api.mouse(strip[0], strip[1]); await api.sleep(300)
          await api.drag(strip[0], strip[1], strip[0] + 200 * strip[2], strip[1]); await api.sleep(300)
          return {{ dragged, typed, moved: await styleOf("off") }}
        """)
        left, _, width, _ = [float(v[:-2]) for v in out["dragged"].split()]
        self.assertAlmostEqual(left + width, 8, delta=1, msg=out)  # 8 px of it stay, as after a drag
        self.assertLess(width, 560, out)
        self.assertEqual(out["typed"], "-42px 300px 50px 200px", out)
        left, _, width, _ = out["moved"].split()
        self.assertEqual(width, "600px", out)  # moved, not sized
        self.assertGreater(float(left[:-2]), -450, out)

    def test_a_group_with_a_locked_part_takes_no_change_until_unlocked(self):
        out = self.run_shapes("""
          await api.clickIn(thumb(1)); await pick(400, 300)
          const html = () => api.frame('(e => e && e.outerHTML)(document.querySelector("' + el("grp") + '"))'), start = await html(), kept = {}
          kept.handles = !(await api.frame('document.querySelectorAll(".sl-handle").length'))
          for (const [name, key, how] of [["nudge", "ArrowRight"], ["delete", "Delete"], ["ungroup", "g", {ctrlKey: true, shiftKey: true}]]) { await keys(key, how); kept[name] = (await html()) === start }
          await api.frame('document.dispatchEvent(new ClipboardEvent("cut", {bubbles: true, cancelable: true, clipboardData: new DataTransfer()}))'); kept.cut = (await html()) === start
          const p = await at(400, 300); await api.drag(p[0], p[1], p[0] + 40, p[1] + 20); await api.sleep(300); kept.drag = (await html()) === start
          await keys("l", {ctrlKey: true, shiftKey: true}); const locks = await api.frame('document.querySelectorAll(".sl-clip [data-locked]").length')
          await keys("ArrowRight"); return { kept, locks, after: await styleOf("grp") }
        """)
        self.assertEqual([name for name, kept in out["kept"].items() if not kept], [], out)
        self.assertEqual((out["locks"], out["after"]), (0, "301px 200px 700px 300px"), out)

    def test_a_turned_element_is_sized_along_its_own_axis(self):
        out = self.run_shapes("""
          await api.clickIn(thumb(2)); await pick(950, 450)
          const box = () => api.frame('(() => { const s = document.querySelector(".sl-clip").getBoundingClientRect(), k = s.width / 1920, b = document.querySelector("' + el("tilt") + '").getBoundingClientRect(); return [b.left - s.left, b.top - s.top, b.width, b.height].map(v => Math.round(v / k)) })()')
          const before = await box(), handles = await api.frame('document.querySelector(".sl-handle[data-h=e]").style.cursor')
          await pull("e", 0, 100)
          return { before, handles, after: await box(), style: await styleOf("tilt") }
        """)
        self.assertEqual((out["before"], out["handles"]), ([900, 300, 100, 300], "ns-resize"), out)  # turned a quarter: its right side is below
        for now, expected in zip(out["after"], [900, 300, 100, 400]):  # longer downwards, its upper end where it was
            self.assertAlmostEqual(now, expected, delta=6, msg=out)

    def test_a_container_with_a_locked_part_takes_no_change_until_unlocked(self):
        out = self.run_shapes("""
          await api.clickIn(thumb(2)); await pick(600, 750)
          const before = await styleOf("plain"); await keys("ArrowRight"); await keys("Delete")
          const kept = (await styleOf("plain")) === before
          await keys("l", {ctrlKey: true, shiftKey: true}); await keys("ArrowRight")
          return { kept, locks: await api.frame('document.querySelectorAll(".sl-clip [data-locked]").length'), after: await styleOf("plain") }
        """)
        self.assertEqual(out, {"kept": True, "locks": 0, "after": "301px 600px 400px 200px"})

    def test_a_comment_names_its_slide_when_two_use_one_id(self):
        out = self.run_shapes("""
          await api.clickIn(thumb(3)); await api.top('window.__post("comment-mode", {on: true})'); await api.sleep(300)
          const p = await at(1300, 750); await api.mouse(p[0], p[1]); await api.sleep(300)
          const anchor = await api.top('window.__events.filter(e => e.event === "picked").map(e => e.detail.selector).pop()')
          await api.top('window.__post("comment-mode", {on: false})'); await api.clickIn(thumb(0))
          const current = async selector => { await api.top('window.__post("flash", {selector: "' + selector + '"})'); await api.sleep(400); return api.frame('[...document.querySelectorAll("#sl-rail .sl-thumb")].findIndex(b => b.classList.contains("on"))') }
          return { anchor, scoped: await current(anchor), old: await current("#same") }
        """)
        self.assertEqual(out, {"anchor": "#again #same", "scoped": 3, "old": 2})  # one saved before slides were named: the first match, as then

    def test_a_menu_is_over_a_comments_mark(self):
        out = self.run_shapes("""
          await api.top('window.__post("pins", [{selector: "#off", n: 1}])'); await api.sleep(400)
          const mark = 'document.querySelector("html > [data-hermes-pin]")'
          await click(VIEW)
          return await api.frame('(() => { const z = e => +getComputedStyle(e).zIndex; return [z([...document.querySelectorAll("[data-hermes-pin]")][0]), z(document.querySelector(".kit-menu")), z(document.querySelector(".sl-pill"))] })()')
        """)
        self.assertLess(out[0], min(out[1:]), out)

    def test_the_keys_go_to_the_element_after_a_handle_and_stay_on_a_drawn_again_field(self):
        out = self.run_shapes(f"""
          await click({json.dumps(PROPS)}); await pick(900, 800); await typeIn(WIDTH, "450")
          const g = await grip("se"); await api.mouse(g[0], g[1]); await api.sleep(300)
          const pressed = [await styleOf("mid"), await api.frame('document.activeElement === document.body')]
          await api.key("ArrowRight", "ArrowRight", 39); await api.sleep(300); const nudged = await styleOf("mid")
          await api.clickIn(field(WIDTH)); await api.key("ArrowUp", "ArrowUp", 38); await api.sleep(400)
          return {{ pressed, nudged, redrawn: await api.frame('document.activeElement === ' + field(WIDTH) + ' && document.activeElement.value') }}
        """)
        self.assertEqual(out["pressed"], ["700px 700px 450px 200px", True], out)
        self.assertEqual(out["nudged"], "701px 700px 450px 200px", out)
        self.assertEqual(out["redrawn"], "451px", out)


TABLE = ('<table id="grid" style="position:absolute;left:300px;top:300px;width:900px;border-collapse:collapse;font-size:32px"><tr><th>A</th><th>B</th></tr>'
         '<tr><td>1</td><td>2</td></tr><tr><td>3</td><td>4</td></tr></table>')
WORDS = ('<p id="note" style="position:absolute;left:200px;top:200px;width:700px;margin:0;font-size:40px">First line<br>Second line</p>'
         '<div id="pad" data-shape="rect" style="position:absolute;box-sizing:border-box;left:1200px;top:600px;width:300px;height:200px;padding:60px;background:#2563eb"></div>')


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class CardTests(unittest.TestCase):
    """The Properties card, the toolbars by kind, tables, layers, guides and builds."""

    @classmethod
    def setUpClass(cls):
        cls.host = B.Host()

    @classmethod
    def tearDownClass(cls):
        cls.host.close()

    def run_deck(self, body, **deck):
        files = {"deck.json": {"title": "Cards", "order": ["words", "table"], **deck},
                 "slides/words.html": f'<section id="words">{WORDS}</section>', "slides/table.html": f'<section id="table">{TABLE}</section>'}
        aid = store.publish(title="Cards", type="slides", files=files)["id"]
        r = B.drive(f"await api.size(1280, 800); await api.go({json.dumps(self.host.url(aid))}, 800); {READY}\n await api.sleep(800); {DO}" + """
          const one = id => 'document.querySelector(".sl-clip #' + id + '")'
          const pick = async (id, dx = 20, dy = 20) => { const p = await api.frame('(() => { const b = ' + one(id) + '.getBoundingClientRect(); return [b.left + ' + dx + ', b.top + ' + dy + '] })()'); await api.mouse(p[0], p[1]); await api.sleep(300) }
          const typeIn = async (labels, value) => { await api.clickIn(cardRow(labels) + '.querySelector("input")'); await api.frame(cardRow(labels) + '.querySelector("input").select()'); await api.type(value); await api.key("Enter", "Enter", 13); await api.sleep(400) }
          const undo = async () => { await api.frame('document.activeElement.blur()'); await keys("z", { ctrlKey: true }) }
          const props = async () => { await click(%s) }
          const rows = () => api.frame('[...' + one("grid") + '.rows].map(r => [...r.cells].map(c => c.textContent).join("")).join("/")')
        """ % json.dumps(PROPS) + body)
        self.assertIsNone(r.get("err"), r)
        return aid, r["out"]

    def test_a_tables_rows_and_columns_change_in_one_undo_step_each(self):
        aid, out = self.run_deck("""
          await api.clickIn(thumb(1)); await pick("grid"); const grips = await api.frame('document.querySelectorAll(".sl-grip").length'), seen = []
          await api.clickIn('document.querySelectorAll(".sl-grip.is-col")[0]'); await item('/right|jobbra/'); seen.push(await rows()); await undo(); seen.push(await rows())
          await api.clickIn('document.querySelectorAll(".sl-grip.is-row")[1]'); await item('/Move row down|Sor lejjebb/'); seen.push(await rows())
          await api.clickIn('document.querySelectorAll(".sl-grip.is-row")[2]'); await item('/Delete row|Sor törlése/'); seen.push(await rows())
          await api.clickIn('document.querySelectorAll(".sl-grip.is-add")[1]'); await api.sleep(300); seen.push(await rows())
          await props(); await typeIn(["Columns", "Oszlopok"], "4"); seen.push(await rows()); await undo(); seen.push(await rows())
          await choose(["Cell role", "Cella szerepe"], "/^(Caption|Felirat)/")
          const role = await api.frame('(c => [c.dataset.cellRole, c.style.fontSize])(' + one("grid") + '.rows[1].cells[0])')
          await api.sleep(2500); return { grips, seen, role }
        """)
        self.assertEqual(out["grips"], 7, out)  # two columns, three rows, two +
        self.assertEqual(out["seen"], ["AB/12/34", "AB/12/34", "AB/34/12", "AB/34", "AB/34/", "AB/34/", "AB/34/"], out)
        self.assertEqual(out["role"], ["caption", "24px"], out)
        self.assertIn('data-cell-role="caption"', (store.version_dir(aid) / "slides" / "table.html").read_text(encoding="utf-8"))

    def test_guides_are_kept_in_the_deck_and_undone(self):
        aid, out = self.run_deck("""
          await props(); await click(VIEW); await item('/^(Rulers|Vonalzók)/'); const rules = () => api.frame('[...document.querySelectorAll(".sl-rule")].length')
          await click('["Add a guide", "Segédvonal hozzáadása"]'); await item('/Vertical|Függőleges/')
          await typeIn(["Vertical", "Függőleges"], "500"); const added = await rules(); await undo(); await undo(); const undone = await rules()
          await keys("y", { ctrlKey: true }); await keys("y", { ctrlKey: true }); await api.sleep(2500)
          return { added, undone, again: await rules() }
        """)
        self.assertEqual(out, {"added": 1, "undone": 0, "again": 1})
        self.assertEqual(json.loads((store.version_dir(aid) / "deck.json").read_text(encoding="utf-8"))["guides"], [{"axis": "x", "at": 500}])

    def test_layers_select_lock_and_the_card_shows_the_size_drawn(self):
        _, out = self.run_deck("""
          await props(); await api.clickIn('document.querySelectorAll(".sl-layers .dc-orow")[2]'); await api.sleep(300)
          await typeIn(["Width", "Szélesség"], "50"); const field = await api.frame(cardRow(["Width", "Szélesség"]) + '.querySelector("input").value')
          const drawn = await api.frame(one("pad") + '.offsetWidth')
          await undo(); await api.clickIn('document.querySelectorAll(".sl-layer > .kit-btn")[1]'); await api.sleep(300)
          return { field, drawn, locked: await api.frame(one("pad") + '.hasAttribute("data-locked")'), open: await api.frame('document.querySelectorAll("#sl-props :is(input, .dc-dd):enabled").length') }
        """)
        self.assertEqual(out, {"field": "120px", "drawn": 120, "locked": True, "open": 0})  # its padding asks for more than the 50 typed

    def test_a_press_on_a_disabled_button_keeps_the_focus_in_the_card(self):
        _, out = self.run_deck("""
          await pick("pad"); await props(); await keys("l", { ctrlKey: true, shiftKey: true })
          await api.clickIn('[...document.querySelectorAll("#sl-props .dc-pbody button")].filter(b => b.disabled).pop()'); await api.key("Tab", "Tab", 9); await api.sleep(200)
          return await api.frame('[document.getElementById("sl-props").contains(document.activeElement), document.querySelectorAll(".sl-selbox").length]')
        """)
        self.assertEqual(out, [True, 1])

    def test_a_whole_texts_link_highlight_and_list(self):
        _, out = self.run_deck("""
          await pick("note"); await keys("k", { ctrlKey: true }); await api.type("example.com"); await api.key("Enter", "Enter", 13); await api.sleep(400)
          const link = await api.frame('(a => a && [a.href, a.rel, a.target])(' + one("note") + '.querySelector("a"))'); await undo()
          await pick("note"); await keys("k", { ctrlKey: true }); await api.type("javascript:alert(1)"); await api.key("Enter", "Enter", 13); await api.sleep(400)
          const bad = await api.frame('!!' + one("note") + '.querySelector("a")'); await api.key("Escape", "Escape", 27); await api.sleep(200)
          await click('["List", "Lista"]'); await item('/Bulleted|Felsorolás/')
          const list = await api.frame('[' + one("note") + '.tagName, ' + one("note") + '.children.length, getComputedStyle(' + one("note") + '.firstChild).fontSize]')
          await undo(); return { link, bad, list, back: await api.frame(one("note") + '.tagName') }
        """)
        self.assertEqual(out["link"], ["https://example.com/", "noopener noreferrer", "_blank"], out)
        self.assertFalse(out["bad"], out)
        self.assertEqual((out["list"], out["back"]), (["UL", 2, "40px"], "P"), out)

    def test_a_text_shrinks_to_its_box_and_k_scales_it(self):
        _, out = self.run_deck("""
          await pick("note"); await props(); await choose(["Resize", "Átméretezés"], "/Shrink|zsugorodik/")
          await typeIn(["Height", "Magasság"], "50"); const small = await api.frame('(p => [p.offsetHeight, parseFloat(getComputedStyle(p).fontSize) < 40, p.scrollHeight <= p.clientHeight + 1])(' + one("note") + ')')
          await undo(); await undo(); await api.frame('document.activeElement.blur()'); await keys("k"); await api.type("50"); await api.key("Enter", "Enter", 13); await api.sleep(400)
          return { small, scaled: await api.frame('(p => [p.offsetWidth, getComputedStyle(p).fontSize])(' + one("note") + ')') }
        """)
        self.assertEqual(out, {"small": [50, True, True], "scaled": [350, "20px"]})

    def test_slides_wear_the_chosen_theme_of_their_design_system(self):
        system = store.publish(path=str(ROOT / "examples" / "design-system"), title="Kiln", type="design-system")["id"]
        _, out = self.run_deck("""
          const ground = where => api.frame('(c => { const p = document.createElement("i"); p.style.color = "var(--bone)"; c.appendChild(p); const v = getComputedStyle(p).color; p.remove(); return v })(document.querySelector("' + where + '"))')
          return { slides: [await ground(".sl-clip .sl-canvas"), await ground("#sl-rail .sl-canvas")], page: await api.frame('[getComputedStyle(document.documentElement).getPropertyValue("--bone"), getComputedStyle(document.body).fontSize]') }
        """, designSystem={"id": system, "theme": "dark"})
        self.assertEqual(out, {"slides": ["rgb(27, 25, 22)"] * 2, "page": ["", "14px"]})  # the editor around them keeps Hermes' look

    def test_tab_walks_the_cells_and_keeps_what_was_typed(self):
        aid, out = self.run_deck("""
          await api.clickIn(thumb(1)); await pick("grid"); await keys("Enter"); const tab = async shiftKey => { await api.key("Tab", "Tab", 9, shiftKey ? 8 : 0); await api.sleep(150) }
          await api.type("Q"); await tab(); await api.type("R"); const two = await rows(); await tab(true); await api.type("S"); const back = await rows()
          for (let i = 0; i < 5; i++) await tab()
          await api.type("T"); await tab(); await api.type("New"); const added = await rows(); await api.key("Escape", "Escape", 27); await api.sleep(2500)
          return { two, back, added, after: await rows() }
        """)
        self.assertEqual(out, {"two": "QR/12/34", "back": "SR/12/34", "added": "SR/12/3T/New", "after": "SR/12/3T/New"})
        self.assertIn(">New</td>", (store.version_dir(aid) / "slides" / "table.html").read_text(encoding="utf-8"))

    def test_undo_from_a_box_ticked_and_an_untouched_field(self):
        _, out = self.run_deck("""
          const head = () => api.frame(one("grid") + '.rows[0].cells[0].tagName'), z = async () => { await api.key("z", "KeyZ", 90, 2); await api.sleep(300) }
          await api.clickIn(thumb(1)); await pick("grid"); await props(); const before = await head()
          await api.clickIn('document.querySelector("#sl-props .dc-tick input")'); await api.sleep(300); const ticked = await head(); await z(); const undone = await head()
          await api.clickIn(thumb(0)); await pick("note"); const width = () => api.frame(one("note") + '.offsetWidth'), was = await width()
          await typeIn(["Width", "Szélesség"], "300"); const on = await api.frame('document.activeElement.getAttribute("aria-label")'), typed = await width(); await z()
          return { before, ticked, undone, on, same: (await width()) === was, typed }
        """)
        self.assertNotEqual(out["before"], out["ticked"], out)
        self.assertEqual((out["undone"], out["on"], out["typed"], out["same"]), (out["before"], out["on"], 300, True), out)
        self.assertIn(out["on"], ("Width", "Szélesség"))

    def test_escape_closes_the_innermost_then_the_card(self):
        _, out = self.run_deck("""
          const esc = async () => { await api.key("Escape", "Escape", 27); await api.sleep(250); return api.frame('[!!document.querySelector(".kit-combo-pop"), !!document.querySelector(".dc-pop"), !document.getElementById("sl-props").hidden]') }
          await pick("note"); await click('["Text style", "Szövegstílus"]'); await api.clickIn('[...document.querySelectorAll(".dc-pop .dc-tabs button")][1]'); await api.sleep(200)
          await api.clickIn('document.querySelector(".dc-pop .kit-combo-btn")'); await api.sleep(200)
          const list = await esc(), pop = await esc(); await props(); await api.clickIn('document.querySelector("#sl-props [role=tab]")')
          const card = await esc(); return { list, pop, card, on: await api.frame('document.activeElement.getAttribute("aria-label")') }
        """)
        self.assertEqual((out["list"], out["pop"], out["card"]), ([False, True, False], [False, False, False], [False, False, False]), out)
        self.assertIn(out["on"], ("Properties", "Tulajdonságok"))

    def test_a_turned_element_keeps_a_strip_of_its_own_shape_on_the_slide(self):
        _, out = self.run_deck("""
          await api.frame(one("pad") + '.style.transform = "rotate(30deg)"'); await pick("pad", 80, 70); await props()
          for (const side of ["X", "Y"]) { const field = `document.querySelector('#sl-props input[aria-label="${side}"]')`; await api.clickIn(field); await api.frame(field + ".select()"); await api.type("-5000"); await api.key("Enter", "Enter", 13); await api.sleep(300) }
          return await api.frame(`(() => { const s = document.querySelector(".sl-clip section").getBoundingClientRect(), el = ${one("pad")}
            for (let x = 1; x < 60; x++) for (let y = 1; y < 60; y++) if (el.contains(document.elementsFromPoint(s.left + x / 4, s.top + y / 4).find(n => el.contains(n)))) return true
            return false })()`)
        """)
        self.assertTrue(out)

    def test_only_web_mail_and_deck_links_stay(self):
        links = ["java&#9;script:x()", "&#1;javascript:x()", "data:text/html,x", "vbscript:x", "file:///c:/x", "//host/x", "https://a.hu/", "mailto:a@a.hu", "#table"]
        files = {"deck.json": {"title": "Links", "order": ["words", "table"]}, "slides/table.html": f'<section id="table">{TABLE}</section>',
                 "slides/words.html": '<section id="words"><p id="note" style="position:absolute;left:100px;top:100px;width:900px;font-size:40px">' + "".join(f'<a href="{a}">x</a> ' for a in links) +
                 '</p><svg width="10" height="10"><a xlink:href="java&#9;script:x()"><animate attributeName="href" values="javascript:x()"/></a></svg><button formaction="javascript:x()">b</button></section>'}
        aid = store.publish(title="Links", type="slides", files=files)["id"]
        r = B.drive(f"await api.size(1280, 800); await api.go({json.dumps(self.host.url(aid))}, 800); {READY}\n await api.sleep(800); {DO}" + """
          const kept = await api.frame('[...document.querySelectorAll(".sl-clip #note a")].map(a => a.getAttribute("href"))')
          const other = await api.frame('document.querySelector(".sl-clip").innerHTML.match(/xlink:href|attributeName|formaction/gi)')
          await api.clickIn(thumb(0)); await api.key("Enter", "Enter", 13, 10); await api.sleep(700); const at = () => api.frame('document.querySelector("#sl-present .sl-pbox section").id')
          const first = await at(); await api.clickIn('[...document.querySelectorAll("#sl-present #note a")].pop()'); await api.sleep(400)
          return { kept, other, first, then: await at() }""")
        self.assertIsNone(r.get("err"), r)
        self.assertEqual(r["out"], {"kept": [None] * 6 + ["https://a.hu/", "mailto:a@a.hu", "#table"], "other": None, "first": "words", "then": "table"})

    def test_a_locked_text_has_no_open_field_and_a_colour_is_named(self):
        _, out = self.run_deck("""
          await pick("note"); await props(); await api.clickIn('document.querySelector("#sl-props .dc-colorbtn")'); await api.sleep(250)
          const names = await api.frame('[...document.querySelectorAll(".dc-pop .dc-swi")].map(b => b.getAttribute("aria-label"))'); await api.key("Escape", "Escape", 27)
          await keys("l", { ctrlKey: true, shiftKey: true })
          return { names, open: await api.frame('document.querySelectorAll("#sl-props .dc-pbody :is(input, .dc-dd, .kit-combo-btn, .dc-colorbtn):enabled").length'),
            heads: await api.frame('[...document.querySelectorAll("#sl-props :is(.dc-ptitle, h3)")].map(e => e.textContent)') }
        """)
        self.assertEqual(out["open"], 0, out)
        self.assertEqual(len([t for t in out["heads"] if t in ("Text", "Szöveg")]), 1, out)
        self.assertTrue(out["names"] and all(" #" in n for n in out["names"] if n not in ("None", "Nincs")), out)

    def test_the_toolbar_gives_way_to_the_open_card(self):
        _, out = self.run_deck("""
          const names = () => api.frame('[...document.querySelectorAll(".sl-tools button")].map(b => b.getAttribute("aria-label"))')
          await pick("note"); const closed = await names(); await props(); return { closed: closed.length, open: (await names()).length, room: await api.frame('document.querySelector(".sl-clip").getBoundingClientRect().right <= document.getElementById("sl-props").getBoundingClientRect().left') }
        """)
        self.assertGreater(out["closed"], out["open"] + 5, out)
        self.assertTrue(out["room"], out)

    def test_replace_all_changes_slides_and_notes_in_one_undo_step(self):
        aid, out = self.run_deck("""
          const note = 'document.querySelector("#sl-notes textarea")', both = () => api.frame('[' + one("note") + '.textContent, ' + note + '.value]')
          await click(VIEW); await item('/Speaker notes|Előadói jegyzetek/'); await api.clickIn(note); await api.type("A line to say"); await api.frame('document.activeElement.blur()'); await api.sleep(300)
          const before = await both(); await keys("h", { ctrlKey: true }); await api.clickIn('document.querySelectorAll(".dc-find input")[0]'); await api.type("line"); await api.sleep(400)
          const found = await api.frame('document.querySelector(".dc-findn").textContent')
          await api.clickIn('document.querySelectorAll(".dc-find input")[1]'); await api.type("row"); await api.clickIn('[...document.querySelectorAll(".dc-find button")].pop()'); await api.sleep(500); const after = await both()
          await api.key("Escape", "Escape", 27); const closed = await api.frame('document.querySelector(".dc-find").hidden'); await undo(); return { before, found, after, closed, back: await both() }
        """)
        self.assertTrue(out["found"].endswith("/3"), out)
        self.assertEqual(out["after"], ["First rowSecond row", "A row to say"], out)
        self.assertTrue(out["closed"], out)
        self.assertEqual(out["back"], out["before"], out)

    def test_a_narrow_window_has_a_sheet_with_layers_and_a_rail_of_dashes(self):
        _, out = self.run_deck("""
          await api.size(700, 760); await api.sleep(400); await props()
          const box = id => api.frame('(e => { const r = e.getBoundingClientRect(); return e.getClientRects().length ? [r.left, r.top, r.right, r.bottom].map(Math.round) : null })(document.getElementById("' + id + '"))')
          const tabs = await api.frame('[...document.querySelectorAll("#sl-props [role=tab]")].length'), card = await box("sl-props"), stage = await box("sl-stage"), rail = await box("sl-strip")
          await api.clickIn('document.querySelectorAll("#sl-props [role=tab]")[1]'); await api.sleep(200); const layers = await api.frame('document.querySelectorAll("#sl-props .dc-pbody .sl-layer").length')
          await click('["Close", "Bezárás"]'); await api.size(480, 760); await api.sleep(400)
          const current = () => api.frame('[...document.querySelectorAll(".sl-dot")].map(b => b.getAttribute("aria-current") || "").join("|")'), first = await current()
          await api.top('window.__post("pins", [{selector: "#grid", n: 1}])'); await api.sleep(400)
          const marked = await api.frame('[...document.querySelectorAll(".sl-dot")].map(b => [b.classList.contains("has-comment"), /open comment|nyitott megjegyzés/.test(b.getAttribute("aria-label"))])')
          await api.clickIn('document.querySelector("#sl-dots .kit-btn:last-child")'); await api.sleep(300)
          return { tabs, card, stage, rail, layers, marked, first, then: await current(), thumbs: await box("sl-rail") }
        """)
        self.assertEqual((out["tabs"], out["rail"], out["layers"]), (3, None, 2), out)
        self.assertEqual((out["card"][0], out["card"][2:]), (0, [700, 760]), out)
        self.assertLessEqual(out["stage"][3], out["card"][1], out)  # the slide is above the sheet
        self.assertEqual((out["first"], out["then"], out["thumbs"]), ("true|", "|true", None), out)
        self.assertEqual(out["marked"], [[False, False], [True, True]], out)

    def test_this_window_white_grid_end_and_notes_edited_while_presenting(self):
        aid, out = self.run_deck("""
          const S = 'document.getElementById("sl-present")', ways = async re => { await click('["Ways to present", "Vetítési módok"]'); await item(re) }
          const cover = () => api.frame('(c => c.hidden ? "" : c.className + "|" + c.textContent)(' + S + '.querySelector(".sl-pblack"))'), at = () => api.frame(S + '.querySelector(".sl-count").textContent')
          await ways('/This window|Ebben az ablakban/'); const asked = await api.top('window.__ops.filter(o => o.op === "present" && o.args.on).length')
          await api.key("w", "KeyW", 87); const white = await cover(); await api.key("ArrowRight", "ArrowRight", 39); const kept = [await cover(), await at()]
          await api.key("g", "KeyG", 71); await api.sleep(200); await api.clickIn(S + '.querySelectorAll(".sl-pgrid button")[1]'); await api.sleep(200); const jumped = await at()
          await api.key("ArrowRight", "ArrowRight", 39); await api.sleep(200); const end = await cover(); await api.clickIn(S); await api.sleep(300); const closed = await api.frame('!' + S)
          await ways('/Speaker notes|Előadói jegyzetek/'); await ways('/Presenter view|Előadói nézet/'); await api.sleep(300)
          await api.frame('[...' + S + '.querySelectorAll("button")].find(b => /Edit notes|Jegyzet szerk/.test(b.getAttribute("aria-label"))).click()'); await api.sleep(200)
          await api.clickIn(S + '.querySelector("textarea.sl-pnotes")'); await api.type("g b w said"); const still = [await cover(), await at()]
          await api.key("Escape", "Escape", 27); await api.sleep(2500); return { asked, white, kept, jumped, end, closed, still }
        """)
        self.assertEqual(out["asked"], 0, out)  # this window: no full screen asked of the host
        self.assertIn("is-white", out["white"], out)
        self.assertEqual(out["kept"], ["", "1 / 2"], out)  # the key only brought the slide back
        self.assertEqual(out["jumped"], "2 / 2", out)
        self.assertRegex(out["end"], "End of|Vége")
        self.assertTrue(out["closed"], out)
        self.assertEqual(out["still"], ["", "2 / 2"], out)  # letters typed in the notes are no shortcuts
        self.assertIn("g b w said", (store.version_dir(aid) / "slides" / "table.html").read_text(encoding="utf-8"))

    def test_another_size_keeps_places_and_goes_back_in_one_step(self):
        aid, out = self.run_deck("""
          const look = () => api.frame('(s => [s.offsetWidth, s.offsetHeight, getComputedStyle(' + one("note") + ').fontSize, Math.round(' + one("note") + '.offsetLeft + ' + one("note") + '.offsetWidth / 2)])(document.querySelector(".sl-clip section"))')
          await props(); const before = await look(); await choose(["Size", "Méret"], "/4:3/"); const after = await look(); await undo(); const back = await look()
          await keys("y", { ctrlKey: true }); await api.sleep(2500); return { before, after, back }
        """)
        width, height, size, middle = out["before"]
        self.assertEqual((width, height), (1920, 1080))
        self.assertEqual(out["after"][:2], [1440, 1080], out)
        self.assertAlmostEqual(float(out["after"][2][:-2]), float(size[:-2]) * 0.75, delta=0.1)
        self.assertAlmostEqual(out["after"][3], middle * 0.75, delta=2)
        self.assertEqual(out["back"], out["before"])
        self.assertEqual(json.loads((store.version_dir(aid) / "deck.json").read_text(encoding="utf-8"))["size"], "4:3")

    def test_going_back_to_a_size_gives_its_places_back_but_keeps_an_edit(self):
        aid, out = self.run_deck("""
          await props(); const looks = () => api.frame('["note", "pad"].map(id => (s => [s.left, s.top, s.width, s.height, s.fontSize].join(" "))(document.querySelector(".sl-clip #" + id).style))')
          const size = async re => { await choose(["Size", "Méret"], re); return looks() }, WIDE = "/16:9/", TALL = "/9:16/"
          const first = await looks(), tall = await size(TALL), back = await size(WIDE), again = await size(TALL); await size(WIDE); await size(TALL)
          await pick("pad"); await api.key("ArrowRight", "ArrowRight", 39); await api.sleep(300); await api.key("Escape", "Escape", 27); await api.sleep(300); const moved = await looks()
          const wide = await size(WIDE), then = await size(TALL); await api.sleep(2500); return { first, tall, back, again, moved, wide, then }
        """)
        self.assertNotEqual(out["tall"], out["first"], out)
        self.assertEqual((out["back"], out["again"]), (out["first"], out["tall"]), out)
        self.assertNotEqual(out["moved"][1], out["tall"][1], out)
        self.assertEqual(out["wide"][0], out["first"][0], out)  # the one not touched: its original
        # the one moved at 9:16: its place from there, on that axis only, and its size as it was
        first, wide = out["first"][1].split(" "), out["wide"][1].split(" ")
        self.assertNotEqual(wide[0], first[0], out)
        self.assertEqual(wide[1:], first[1:], out)
        for then, moved in zip(" ".join(out["then"]).split(), " ".join(out["moved"]).split()):
            self.assertAlmostEqual(float(then[:-2]), float(moved[:-2]), delta=0.6, msg=out)
        self.assertIn("data-sized", (store.version_dir(aid) / "slides" / "words.html").read_text(encoding="utf-8"))  # so a reload can go back too

    def test_a_colour_changed_at_another_size_is_all_that_changes_in_the_original(self):
        aid = store.publish(title="S", type="slides", files={"deck.json": {"title": "S", "order": ["a"], "guides": [{"axis": "x", "at": 960}]}, "slides/a.html":
            '<section id="a"><p id="t" style="position:absolute;left:101px;top:203px;width:333px;font-size:41px;letter-spacing:1px">Words</p>'
            '<div id="c" data-connector="straight se none filled 50% 5 solid" style="position:absolute;left:900px;top:500px;width:301px;height:99px"></div></section>'})["id"]
        r = B.drive(f"await api.size(1400, 860); await api.go({json.dumps(self.host.url(aid))}, 800); {READY}\n" + f"await api.sleep(800); {DO}" + """
          const middle = await api.frame('(() => { const s = document.getElementById("sl-stage").getBoundingClientRect(), g = document.querySelector(".sl-rule").getBoundingClientRect(); return (g.left + g.width / 2 - s.left) / s.width })()')
          await click(PROPS); const size = re => choose(["Size", "Méret"], re)
          const look = () => api.frame('["t", "c"].map(id => { const e = document.querySelector(".sl-clip #" + id); return [e.getAttribute("style"), e.getAttribute("data-connector")] })')
          await size("/4:3/")
          await api.frame('(() => { const t = document.querySelector(".sl-clip #t"), c = document.querySelector(".sl-clip #c"); t.style.color = "red"; t.style.fontSize = "60px"; c.setAttribute("data-connector", c.getAttribute("data-connector").replace("50%", "30%")) })()')
          await size("/16:9/"); const wide = await look()
          const c = await api.frame('(() => { const b = document.querySelector(".sl-clip #c").getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2] })()')
          await api.mouse(c[0], c[1]); await api.sleep(300); await keys("k"); await api.type("50"); await api.key("Enter", "Enter", 13); await api.sleep(400)
          return { middle, wide, half: (await look())[1][1] }""".replace("PROPS", json.dumps(PROPS)))
        self.assertIsNone(r.get("err"), r)
        self.assertAlmostEqual(r["out"]["middle"], 0.5, delta=0.003)  # a guide, on a deck just opened with nothing selected
        (words, _), (_, line) = r["out"]["wide"]
        for part in ("left: 101px", "top: 203px", "width: 333px", "letter-spacing: 1px", "color: red", "font-size: 80px"):
            self.assertIn(part, words)
        self.assertEqual(line, "straight se none filled 30% 5 solid")
        self.assertEqual(r["out"]["half"], "straight se none filled 30% 2.5 solid")  # K scales the line with it

    def test_typing_on_is_saved_and_the_last_words_go_out_though_a_save_is_on_its_way(self):
        _, out = self.run_deck("""
          const at = await api.frame('(() => { const b = document.querySelector(".sl-clip #note").getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2] })()')
          await api.mouse(at[0], at[1], 2); await api.sleep(200); await api.key("End", "End", 35)
          await api.top('(() => { const real = fetch; fetch = (url, o) => o && /"op":"save"/.test(o.body) ? new Promise(r => setTimeout(r, 4000)).then(() => real(url, o)) : real(url, o) })()')
          const saves = 'window.__ops.filter(o => o.op === "save").map(o => JSON.stringify(o.args))'
          for (let i = 0; i < 26 && !(await api.top(saves + '.length')); i++) { await api.type("."); await api.sleep(300) }
          const on = await api.top('window.__events.filter(e => e.event === "editing").pop().detail.on'), early = await api.top(saves + '.length')
          await api.type("LAST"); await api.top('document.getElementById("f").remove()'); await api.sleep(500)
          return { on, early, saves: await api.top(saves) }""")
        first, last = map(json.loads, out["saves"])
        self.assertEqual((out["on"], out["early"], "LAST" in json.dumps(last)), (True, 1, True), out)
        self.assertEqual(first["edit"], last["edit"])  # one session: else the last words met a version of somebody else's

    def test_escape_leaves_the_notes_and_nothing_holds_a_newer_version_any_more(self):
        _, out = self.run_deck("""
          const TA = 'document.querySelector("#sl-notes textarea")', told = () => api.top('window.__events.filter(e => e.event === "editing").pop().detail.on')
          if (!(await api.frame(TA + '.offsetWidth'))) { await click('["View", "Nézet"]'); await item('/Speaker notes|Előadói jegyzetek/') }
          await api.clickIn(TA); await api.type("say this"); await api.sleep(300); const typing = await told()
          await api.key("Escape", "Escape", 27); await api.sleep(2500)
          return { typing, over: await told(), focused: await api.frame('document.activeElement === ' + TA), words: await api.frame(TA + '.value') }""")
        self.assertEqual(out, {"typing": True, "over": False, "focused": False, "words": "say this"})

    def test_a_font_picked_while_typing_gives_the_keyboard_back_to_the_words(self):
        _, out = self.run_deck("""
          await props(); await api.sleep(200); const NOTE = 'document.querySelector(".sl-clip #note")'
          const at = await api.frame('(() => { const b = ' + NOTE + '.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2] })()')
          const o = {}
          for (const [name, opener, pick] of [["font", '.kit-combo-btn', '.kit-combo-i:nth-of-type(2)'], ["weight", '.kit-combo-btn:is([aria-label="Weight"], [aria-label="Vastagság"])', '.kit-combo-i:nth-of-type(2)'], ["align", '.dc-colorbtn', '.dc-swi']]) {
            await api.mouse(at[0], at[1], 2); await api.sleep(250)
            await api.clickIn("document.querySelector(" + JSON.stringify("#sl-props " + opener) + ")"); await api.clickIn('document.querySelector("' + pick + '")'); await api.sleep(300)
            const inWords = await api.frame('document.activeElement === ' + NOTE)
            await api.key("Escape", "Escape", 27); await api.sleep(200)
            o[name] = [inWords, await api.frame('!document.querySelector(".sl-clip [contenteditable]")')]
          }
          return o""")
        self.assertEqual(set(map(tuple, out.values())), {(True, True)}, out)

    def test_a_text_is_edited_only_while_the_keyboard_is_in_it_or_its_controls(self):
        _, out = self.run_deck("""
          await props(); await api.sleep(200); const NOTE = 'document.querySelector(".sl-clip #note")', o = {}
          const field = label => 'document.querySelector("#sl-props input:is(' + label.map(l => "[aria-label='" + l + "']").join(",") + ')")'
          const at = await api.frame('(() => { const b = ' + NOTE + '.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2] })()')
          const place = () => api.frame('(() => { const s = getSelection(); return [s.anchorOffset, s.focusOffset] + "" })()'); let caret
          const begin = async () => { await api.mouse(at[0], at[1], 2); await api.sleep(250); caret = await place() }
          const esc = async () => { await api.key("Escape", "Escape", 27); await api.sleep(250) }
          const state = () => api.frame('[document.activeElement === ' + NOTE + ', !!document.querySelector(".sl-clip [contenteditable]"), !document.getElementById("sl-props").hidden]')
          const done = async name => { const s = await state(), same = (await place()) === caret; await api.type("Q"); const typed = await api.frame(NOTE + '.textContent.includes("Q")'); await esc(); o[name] = [...s, same, typed, (await state())[1]] }
          for (const [name, label] of [["size", ["Size", "Méret"]], ["x", ["X"]]]) {
            await begin(); await api.clickIn(field(label)); await esc(); await done(name)
            await begin(); await api.clickIn(field(label)); await api.frame(field(label) + '.select()'); await api.type("40"); await api.key("Enter", "Enter", 13); await api.sleep(300); await esc(); await done(name + " set")
          }
          await begin(); await api.clickIn('document.querySelector("#sl-props h3")'); await api.sleep(250); await done("card ground")
          await begin(); await api.clickIn('[...document.querySelectorAll("#sl-props .dc-tabs button")].pop()'); await api.sleep(250); await done("card closed")
          await props(); await begin(); await api.clickIn('document.querySelector("#sl-top .sl-gap")'); await api.sleep(250); await done("bar ground")
          await begin(); await api.clickIn('[...document.querySelectorAll("#sl-top button")].find(b => ["View", "Nézet"].includes(b.getAttribute("aria-label")))'); await api.sleep(250); o.elsewhere = await state()
          return o""")
        self.assertEqual(out.pop("elsewhere"), [False, False, True], out)
        self.assertEqual(out.pop("card closed"), [True, True, False, True, True, False], out)
        self.assertEqual((len(out), set(map(tuple, out.values()))), (6, {(True, True, True, True, True, False)}), out)

    def test_the_text_tool_by_keyboard_the_rails_ends_and_no_tab_stop_in_a_slide(self):
        aid = store.publish(title="K", type="slides", files={"deck.json": {"title": "K", "order": ["a", "b", "c"]},
            **{f"slides/{i}.html": f'<section id="{i}"><p><a href="https://example.com/">link {i}</a></p></section>' for i in "abc"}})["id"]
        r = B.drive(f"await api.size(1300, 820); await api.go({json.dumps(self.host.url(aid))}, 800); {READY}\n" + f"await api.sleep(800); {DO}" + """
          const at = () => api.frame('[...document.querySelectorAll("#sl-rail .sl-thumb")].indexOf(document.activeElement)'), o = { rail: [] }
          await api.clickIn(thumb(0)); for (const k of ["End", "Home"]) { await api.key(k, k, k === "End" ? 35 : 36); await api.sleep(150); o.rail.push(await at()) }
          o.links = await api.frame('[...document.querySelectorAll(".sl-clip a")].map(a => a.tabIndex)')
          for (const [key, code, vk, text] of [["Enter", "Enter", 13, "\\r"], [" ", "Space", 32, " "]]) {
            for (let i = 0; i < 40 && !(await api.frame('["Text box", "Szövegdoboz"].includes(document.activeElement.getAttribute("aria-label"))')); i++) await api.key("Tab", "Tab", 9)
            await api.press(key, code, vk, text); await api.sleep(300); await api.type("Typed" + vk); await api.key("Escape", "Escape", 27); await api.key("Escape", "Escape", 27); await api.sleep(200)
          }
          o.boxes = await api.frame('[...document.querySelectorAll(".sl-clip section > p")].slice(1).map(p => [p.textContent, p.style.left])')
          await api.sleep(1500)
          await api.clickIn(thumb(0)); await api.key("Enter", "Enter", 13, 2); await api.sleep(1200); o.presented = await api.frame('[...document.querySelectorAll("#sl-present a")].map(a => a.tabIndex)[0]')
          return o""")
        self.assertIsNone(r.get("err"), r)
        out = r["out"]
        self.assertEqual((out["rail"], out["links"], out["presented"]), ([2, 0], [-1], 0), out)
        self.assertEqual(out["boxes"], [["Typed13", "560px"], ["Typed32", "560px"]], out)
        self.assertNotIn("tabindex", (store.version_dir(aid) / "slides" / "a.html").read_text(encoding="utf-8"))

    def test_a_timed_build_plays_by_itself_once_the_slide_opens(self):
        aid, out = self.run_deck("""
          await props(); await pick("note"); await api.clickIn('document.querySelectorAll("#sl-props [role=tab]")[1]'); await api.sleep(200)
          await click('["Add an animation", "Animáció hozzáadása"]'); await item('/^(Rise|Felemelkedés)/')
          await choose(["Starts", "Kezdés"], "/slide opens|megnyílásakor/"); await typeIn(["Delay", "Késleltetés"], "0.8")
          const written = await api.frame(one("note") + '.getAttribute("data-build-in")')
          await click('["Ways to present", "Vetítési módok"]'); await item('/This window|Ebben az ablakban/')
          const hidden = () => api.frame('document.querySelector("#sl-present #note").hasAttribute("data-build-hidden")'), first = await hidden(); await api.sleep(1200)
          return { written, first, then: await hidden() }
        """)
        self.assertEqual(out, {"written": "rise open 0.36s 0.8s", "first": True, "then": False})

    def test_a_connector_is_dragged_by_its_ends_and_drawn_again(self):
        aid, out = self.run_deck("""
          await api.clickIn(thumb(0)); await api.key("L", "KeyL", 76, 8); await api.sleep(300)
          const line = 'document.querySelector(".sl-clip [data-connector]")', says = () => api.frame('(e => [e.dataset.connector, parseInt(e.style.width) > 480, parseInt(e.style.height) > 0, e.querySelectorAll("path")[1].getAttribute("d")])(' + line + ')')
          const end = await api.frame('(b => [b.left + b.width / 2, b.top + b.height / 2])(document.querySelector("#sl-ov [data-h=end]").getBoundingClientRect())')
          await api.drag(end[0], end[1], end[0] + 60, end[1] + 70); await api.sleep(300); const dragged = await says()
          await undo(); const level = await says(); await api.sleep(2500); return { dragged, level }
        """)
        self.assertEqual(out["dragged"][:3], ["straight se none filled 50% 2 solid", True, True], out)
        self.assertEqual(out["level"][3], "M0 0L468.8 0", out)
        self.assertIn("data-connector", (store.version_dir(aid) / "slides" / "words.html").read_text(encoding="utf-8"))

    def test_the_powerpoint_file_keeps_spans_turns_links_and_a_drawn_ground(self):
        def slide(name, inner):
            return f'<section id="{name}">{inner}</section>'
        files = {"deck.json": {"title": "File", "order": ["one", "grid", "intro"], "slides": [{"id": "intro", "layout": "title", "title": "Glow"}]},
                 "slides/one.html": slide("one", '<p style="position:absolute;left:100px;top:100px;width:600px;margin:0;font-size:40px;transform:rotate(-20deg)">Turned <a href="#grid">to the grid</a><br>second</p>'
                                         '<div data-shape="connector" data-connector="elbow se dot open 2 dashed" style="position:absolute;left:100px;top:500px;width:400px;height:200px;color:#ff0000"></div>'
                                         '<div data-shape="connector" data-connector="straight ne none filled" style="position:absolute;left:700px;top:500px;width:400px;height:0;color:#ff0000"></div>'),
                 "slides/grid.html": slide("grid", '<table style="position:absolute;left:100px;top:100px;width:800px"><tr><td>a</td><td>b</td></tr><tr><td colspan="2">both</td></tr></table>')}
        aid = store.publish(title="File", type="slides", files=files)["id"]
        r = B.drive(f"await api.size(1280, 800); await api.go({json.dumps(self.host.url(aid))}, 800); {READY}\n await api.sleep(800)" + """
          const sent = 'window.__ops.find(o => o.op === "download")'; await api.top('window.__post("export", {id: "pptx"})')
          for (let i = 0; i < 160 && !(await api.top('!!' + sent)); i++) await api.sleep(250)
          return await api.top(sent + '.args.content.arrayBuffer().then(b => { let s = ""; new Uint8Array(b).forEach(c => { s += String.fromCharCode(c) }); return btoa(s) })')""")
        self.assertIsNone(r.get("err"), r)
        with zipfile.ZipFile(io.BytesIO(base64.b64decode(r["out"]))) as pptx:
            parts = {name: pptx.read(name).decode("utf-8") for name in pptx.namelist() if name.endswith((".xml", ".rels"))}
        for text in parts.values():
            minidom.parseString(text)
        first, grid, intro = (parts[f"ppt/slides/slide{n}.xml"] for n in (1, 2, 3))
        self.assertIn('rot="20400000"', first)  # 340 degrees, in 1/60000ths
        self.assertRegex(first, r'(?s)<a:custGeom>.*<a:prstDash val="dash"/><a:headEnd type="oval"/><a:tailEnd type="arrow"/>')
        self.assertRegex(first, r'(?s)<a:ext cx="2540000" cy="0"/>.*prst="line".*<a:tailEnd type="triangle"/>')
        self.assertIn("slide2.xml", parts["ppt/slides/_rels/slide1.xml.rels"])
        self.assertNotRegex(first, r"</a:r><a:pPr")  # PowerPoint calls such a file damaged
        self.assertIn('gridSpan="2"', grid)
        self.assertRegex(intro, r"<p:bg>.*<a:blip ")  # the layout's gradient is a picture behind the words, no flat tint over them


SHOW = {
    "one": '<h2>First</h2><p id="words" style="position:absolute;left:200px;top:300px;width:900px;color:rgb(10, 120, 60)">alpha beta gamma '
           '<a id="go" href="#three">to three</a> <a id="own" href="https://a.hu" style="color:rgb(255, 0, 0)">own</a></p>',
    "two": '<h2>Builds</h2><p id="b1" data-build-in="fade">one</p><p id="b2" data-build-in="rise with 1s 1s">two</p><p id="b3" data-build-in="fade">three</p>',
    "three": '<table id="grid" style="position:absolute;left:300px;top:300px;width:900px"><tr><td>North</td><td>South</td></tr><tr><td>1</td><td>2</td></tr></table>'}


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class FinalRoundTests(unittest.TestCase):
    """Live round 5: keys lost in a show, a pressed button that also stepped, the app's look on a slide, popovers of the
    text toolbar, the rail's one tab stop, names, builds played in the editor, and an edit under a new version."""

    @classmethod
    def setUpClass(cls):
        cls.host = B.Host()

    @classmethod
    def tearDownClass(cls):
        cls.host.close()

    def run_show(self, body):
        files = {f"slides/{name}.html": f'<section id="{name}">{inner}</section>' for name, inner in SHOW.items()}
        aid = store.publish(title="Show", type="slides", files={"deck.json": {"title": "Show", "order": list(SHOW)}, **files})["id"]
        r = B.drive(f"await api.size(1280, 800); await api.go({json.dumps(self.host.url(aid))}, 800); {READY}\n await api.sleep(800); {DO}" + """
          const S = 'document.getElementById("sl-present")', one = id => 'document.querySelector(".sl-clip #' + id + '")'
          const present = async re => { await click('["Ways to present", "Vetítési módok"]'); await item(re); await api.sleep(300) }
          const at = () => api.frame(S + '.querySelector(".sl-count").textContent.trim()')
          const inShow = () => api.frame(S + '.contains(document.activeElement)')
          const press = async (key, vk, modifiers) => { await api.key(key, key, vk, modifiers); await api.sleep(250) }
          const editWord = async () => { const p = await api.frame('(() => { const r = document.createRange(), t = ' + one("words") + '.firstChild; r.setStart(t, 7); r.setEnd(t, 9); const b = r.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2] })()'); await api.mouse(p[0], p[1], 2); await api.sleep(300) }
        """ + body)
        self.assertIsNone(r.get("err"), r)
        return aid, r["out"]

    def test_a_show_keeps_its_keys_after_a_link_and_steps_back_to_a_finished_slide(self):
        _, out = self.run_show("""
          await present('/This window|Ebben az ablakban/')
          const hidden = () => api.frame(S + '.querySelectorAll(".sl-pbox [data-build-hidden]").length')
          await api.clickIn(S + '.querySelector("#go")'); await api.sleep(300)
          const jumped = [await at(), await inShow()]; await press("ArrowLeft", 37); const back = [await at(), await hidden()]
          await press("ArrowLeft", 37); await press("ArrowRight", 39); const forward = [await at(), await hidden()]
          await press("Escape", 27); return { jumped, back, forward, closed: await api.frame('!' + S) }
        """)
        self.assertEqual(out, {"jumped": ["3 / 3", True], "back": ["2 / 3", 0], "forward": ["2 / 3", 3], "closed": True})

    def test_presenter_view_keeps_the_focus_and_its_pause_button_does_not_step(self):
        _, out = self.run_show("""
          await present('/Presenter view|Előadói nézet/')
          const pause = S + '.querySelector("button[aria-label=Pause], button[aria-label=Resume], button[aria-label=Szünet], button[aria-label=Folytatás]")', name = () => api.frame(pause + '.getAttribute("aria-label")')
          const names = [await name()]; await api.clickIn(pause); await api.sleep(200); names.push(await name()); await api.clickIn(pause); await api.sleep(200); names.push(await name())
          const stayed = await at(), inside = []
          for (let i = 0; i < 16; i++) { await press("Tab", 9); inside.push(await inShow()) }
          for (let i = 0; i < 16; i++) { await press("Tab", 9, 8); inside.push(await inShow()) }
          await press("PageDown", 34); return { names, stayed, inside: inside.every(Boolean), then: await at() }
        """)
        self.assertIn(out["names"][1], ("Resume", "Folytatás"))
        self.assertEqual(out["names"][0], out["names"][2])
        self.assertEqual((out["stayed"], out["inside"], out["then"]), ("1 / 3", True, "2 / 3"), out)

    def test_a_slide_looks_the_same_whatever_the_apps_look(self):
        _, out = self.run_show("""
          const look = () => api.frame('[".sl-clip #words", ".sl-clip #go", ".sl-clip #own", "#sl-rail #go"].map(q => { const s = getComputedStyle(document.querySelector(q)); return [s.color, s.colorScheme, s.fontFamily] })')
          const first = await look()
          await api.frame('(r => { r.style.colorScheme = "dark"; r.style.setProperty("--font-sans", "Courier New"); r.style.color = "#fff" })(document.documentElement)')
          const then = await look()
          await api.top('window.__post("export", {id: "html"})'); await api.sleep(900)
          const doc = 'window.__ops.find(o => o.op === "download").args.content'
          const file = await api.top('Promise.resolve(' + doc + '.text ? ' + doc + '.text() : ' + doc + ').then(t => { const f = document.createElement("iframe"); document.body.appendChild(f); const d = f.contentDocument; d.open(); d.write(t); d.close(); return ["#go", "#own"].map(q => f.contentWindow.getComputedStyle(d.querySelector(q)).color) })')
          return { first, then, file }
        """)
        green, red = "rgb(10, 120, 60)", "rgb(255, 0, 0)"
        self.assertEqual([look[0] for look in out["first"]], [green, green, red, green], out)
        self.assertEqual({look[1] for look in out["first"]}, {"light"}, out)
        self.assertEqual(out["then"], out["first"])
        self.assertEqual(out["file"], [green, red])

    def test_a_double_click_picks_the_word_and_a_popovers_esc_gives_the_words_back(self):
        _, out = self.run_show("""
          await editWord(); const picked = await api.frame('getSelection().toString()'), steps = []
          const editing = () => api.frame('[document.activeElement === ' + one("words") + ', !!document.querySelector(".sl-clip [contenteditable=true]")]')
          for (const labels of [["Text color", "Szövegszín"], ["Link", "Hivatkozás"]]) {
            await api.clickIn('[...document.querySelectorAll(".sl-tools button")].find(b => ' + JSON.stringify(labels) + '.includes(b.getAttribute("aria-label")))'); await api.sleep(300)
            const open = await api.frame('document.querySelectorAll(".dc-pop, .kit-menu").length > 0'); await press("Escape", 27); steps.push([open, ...(await editing()), await api.frame('getSelection().toString()')])
          }
          await press("Escape", 27); return { picked, steps, done: await editing() }
        """)
        self.assertEqual(out["picked"], "beta")
        self.assertEqual(out["steps"], [[True, True, True, "beta"]] * 2, out)
        self.assertEqual(out["done"], [False, False], out)

    def test_ctrl_z_takes_back_the_typed_run_not_one_letter(self):
        # The pauses let the thumbnail and the save's words be drawn between two letters.
        aid, out = self.run_show("""
          const text = () => api.frame('document.activeElement.textContent.trim()'), type = async (letters, pause) => { for (const c of letters) { await api.press(c, "Key" + c.toUpperCase(), c.toUpperCase().charCodeAt(0), c); await api.sleep(pause) } }
          const z = async () => { await api.key("z", "KeyZ", 90, 2); await api.sleep(200); return text() }
          await editWord(); await type("quick", 40); await type("slow", 400); await api.sleep(2500); await type("end", 40); await api.sleep(400)
          const typed = await text(), pic = await api.frame(thumb(0) + '.querySelector("#words").textContent.trim()'), undone = await z()
          await api.sleep(1800); await api.clickIn(thumb(2)); await api.sleep(300)
          const cell = await api.frame('(() => { const b = document.querySelectorAll(".sl-clip td")[1].getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2] })()')
          await api.mouse(cell[0], cell[1], 2); await api.sleep(400); await type("west", 350); const table = [await text(), await z()]
          return { typed, pic, undone, table }
        """)
        self.assertEqual((out["typed"], out["pic"]), ("alpha quickslowend gamma to three own",) * 2, out)
        self.assertEqual(out["undone"], "alpha beta gamma to three own")
        self.assertEqual(out["table"], ["Northwest12", "NorthSouth12"])
        self.assertIn("alpha beta gamma", (store.version_dir(aid) / "slides" / "one.html").read_text(encoding="utf-8"))

    def test_the_rail_is_one_tab_stop_and_a_slide_of_a_table_has_a_short_name(self):
        _, out = self.run_show("""
          const stops = () => api.frame('[...document.querySelectorAll("#sl-rail .sl-thumb")].map(b => b.tabIndex)'), first = await stops()
          await api.frame(thumb(0) + '.focus()'); await press("ArrowDown", 40); const second = await stops(), on = await api.frame('document.activeElement === ' + thumb(1))
          await press("Tab", 9); const next = await api.frame('!!document.activeElement.closest("#sl-rail .sl-thumb")')
          return { first, second, on, next, inert: await api.frame('[...document.querySelectorAll("#sl-rail .sl-box")].every(b => b.inert)'), name: await api.frame(thumb(2) + '.title') }
        """)
        self.assertEqual((out["first"], out["second"], out["on"], out["next"], out["inert"]), ([0, -1, -1], [-1, 0, -1], True, False, True), out)
        self.assertIn(out["name"], ("Table", "Táblázat"))

    def test_a_comment_from_a_cell_is_on_the_cell(self):
        _, out = self.run_show("""
          await api.clickIn(thumb(2)); await api.sleep(300)
          const cell = await api.frame('(() => { const b = document.querySelectorAll(".sl-clip td")[1].getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2] })()')
          await api.mouse(cell[0], cell[1], 2); await api.sleep(400)
          await api.clickIn('[...document.querySelectorAll(".sl-tools button")].find(b => /^(Comment|Megjegyzés)/.test(b.getAttribute("aria-label")))'); await api.sleep(500); return await api.top('JSON.stringify([window.__ops, window.__events].flat().filter(o => /comment|pick/.test(o.op || o.event)))')
        """)
        self.assertIn("South", out)
        self.assertNotIn("North", out)

    def test_the_animate_tab_groups_the_builds_and_plays_them_without_an_edit(self):
        aid, out = self.run_show("""
          await api.clickIn(thumb(1)); await click('["Properties", "Tulajdonságok"]'); await api.clickIn('document.querySelectorAll("#sl-props [role=tab]")[1]'); await api.sleep(200)
          const heads = await api.frame('document.querySelectorAll("#sl-props .kit-combo-h").length'), bars = await api.frame('[...document.querySelectorAll("#sl-props .sl-timeline i")].map(i => [Math.round(parseFloat(i.style.left)), Math.round(parseFloat(i.style.left) + parseFloat(i.style.width))])')
          const before = await api.frame(one("b1") + '.parentElement.outerHTML'); await click('["Play the animations", "Animációk lejátszása"]')
          const playing = await api.frame('!!document.querySelector(".sl-clip .sl-preview")'); await api.sleep(6500)
          return { heads, bars, playing, over: await api.frame('!document.querySelector(".sl-preview")'), same: before === await api.frame(one("b1") + '.parentElement.outerHTML'), saves: await api.top('window.__ops.filter(o => o.op === "save").length') }
        """)
        self.assertEqual((out["heads"], len(out["bars"])), (2, 3), out)
        self.assertEqual((out["bars"][0][0], out["bars"][1], out["bars"][2]), (0, [50, 100], [0, 100]), out)  # with the first, a second late
        self.assertEqual((out["playing"], out["over"], out["same"], out["saves"], len(store.get_meta(aid)["versions"])), (True, True, True, 0, 1), out)


if __name__ == "__main__":
    unittest.main()
