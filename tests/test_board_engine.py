"""The board page's engine in a real browser: no edit is lost while Hermes is away or refuses one, undo and an open
editor leave what Hermes changed since alone, and an edit draws and routes only what it touched."""

import json
import sys
import time
import unittest
from unittest import mock

import _tmp  # noqa: F401  (this run's temporary files go in one folder, removed at exit)
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tests"))
sys.path.insert(0, str(ROOT / "plugin"))
import _browser as B  # noqa: E402
from hermes_artifacts import api, boards, store  # noqa: E402

ITEMS = [{"id": "a", "type": "box", "text": "Alpha", "x": 0, "y": 0, "w": 180, "h": 80}, {"id": "b", "type": "note", "text": "Beta", "x": 400, "y": 0},
         {"id": "c", "type": "box", "text": "Gamma", "x": 0, "y": 300, "w": 180, "h": 80}, {"id": "ab", "type": "arrow", "from": "a", "to": "b", "label": "to"},
         {"id": "t", "type": "table", "rows": [["h1", "h2"], ["one", "two"], ["three", "four"]], "x": 400, "y": 300}]
# what every script starts with
HELPERS = """
  const hook = n => api.top('fetch("/hook/' + n + '").then(r => r.json())')
  const until = async (e, ms) => { for (let t = 0; t < (ms || 6000); t += 50) { const v = await api.frame(e).catch(() => null); if (v) return v; await api.sleep(50) } return api.frame(e) }
  const at = sel => api.frame('(() => { const b = document.querySelector(' + JSON.stringify(sel) + ').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2] })()')
  const open = async sel => { const p = await at(sel); await api.mouse(p[0], p[1], 2); await until('!!document.querySelector(".bd-edit")') }
  const pick = async id => { const p = await at('[data-id=' + id + ']'); await api.mouse(p[0], p[1]); await api.sleep(600) }
  const undo = async () => { await api.key('z', 'KeyZ', 90, 2); await api.sleep(400) }
  const pill = '(() => { const p = document.querySelector(".bd-pill"); return !p.hidden && p.textContent })()'
  const jammed = 'document.querySelector(".bd-pill").classList.contains("bd-unsaved")'
  const shown = id => api.frame('document.querySelector("[data-id=' + id + '] .bd-tx").textContent')
  const typed = 'document.querySelector(".bd-edit").value'
  const words = async (sel, text) => { await open(sel); await api.key('a', 'KeyA', 65, 2); await api.type(text); await api.mouse(1000, 700); await api.sleep(400) }
  const lost = '(() => { const c = document.querySelector(".bd-lost"); return c && c.querySelector("pre").textContent })()'
  // all the words the card holds, taken as a person does: with its Copy (which closes it)
  const copyLost = () => api.frame('(async () => { const b = document.querySelector(".bd-lost button"); if (!b) return null; navigator.clipboard.writeText = t => { window.__copied = t; return Promise.resolve() }; b.click(); await new Promise(r => setTimeout(r, 100)); return window.__copied })()')
  const toasts = () => api.top('__ops.filter(o => o.op === "notify").map(o => JSON.stringify(o.args)).join("|")')
"""


class FlakyApi:
    """The plugin's api with the board's edits made to fail as a test says."""

    def __init__(self):
        self.mode = ""      # "away": nothing answers; "deaf": the edit lands, its answer does not come back; a word: it is refused
        self.edits = 0

    def handle(self, method, path, query, body):
        op = (body or {}).get("op", "") if path.endswith("/op") else ""
        if self.mode == "away" and op.startswith("board."):
            raise OSError("Connection lost")
        if self.mode == "locked" and op.startswith("board."):
            raise api.ApiError(503, "another program holds the lock")
        if self.mode == "viewer" and op.startswith("board."):
            raise api.ApiError(404, "unknown op " + op)
        if op == "board.ask":
            self.asked = body["args"]
            return {"ok": True, "id": None, "mode": "declined" if self.mode == "declined" else "sent"}
        if op == "storage.get" and self.mode == "slow":
            time.sleep(3)
        if op == "board.edit":
            self.edits += 1
        answer = api.handle(method, path, query, body)
        if self.mode == "deaf" and op == "board.edit":
            raise OSError("Connection lost")
        return answer


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class BoardEngine(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.host = B.Host()

    @classmethod
    def tearDownClass(cls):
        cls.host.close()

    def setUp(self):
        self.api = self.host.api = FlakyApi()
        self.aid = store.publish(title="Engine", type="board", files={"board.json": {"title": "Engine", "items": ITEMS}})["id"]
        self.host.hooks = {m: (lambda m=m: setattr(self.api, "mode", m) or {}) for m in ("away", "deaf", "back", "viewer", "locked", "declined")}
        self.host.hooks.update(ids=lambda: [it["id"] for it in boards.load(self.aid)["items"]], c=lambda: self.item("c") or {})

    def hermes(self, name, *ops):
        """A hook by which Hermes makes these ops on the board as it is then; the page hears of it."""
        def run():
            with mock.patch.object(boards.store, "typing_hits", return_value=[]):  # what the page said of its typing ran out
                return boards.apply(self.aid, list(ops), by="hermes", base_rev=boards.load(self.aid)["rev"])
        self.host.hooks[name] = run

    def drive(self, script):
        r = B.drive(f"await api.size(1200, 800); await api.go({json.dumps(self.host.url(self.aid, lang='en'))}, 600)\n" + HELPERS
                    + "await until('document.querySelectorAll(\".bd-it\").length > 4'); await api.sleep(300)\n" + script)
        self.assertIsNone(r.get("err"), r)
        self.assertEqual(r["logs"], [])
        return r.get("out")

    def item(self, i):
        return next((it for it in boards.load(self.aid)["items"] if it["id"] == i), None)

    # ---- nothing is lost
    def test_edits_wait_while_hermes_is_away(self):
        out = self.drive("""
          await hook('away'); await pick('a')
          await api.key('ArrowRight', 'ArrowRight', 39, 8); await api.sleep(700)
          await until('document.querySelector(".bd-unsaved")&&1'); const said = await api.frame(pill)
          await pick('b'); await api.key('ArrowDown', 'ArrowDown', 40, 8); await api.sleep(700)
          await hook('back')
          const over = await until('!document.querySelector(".bd-unsaved")', 9000)
          await api.sleep(300)
          await undo(); await undo()
          return { said, over }
        """)
        self.assertIn("Not saved yet", out["said"])
        self.assertTrue(out["over"])
        moves = [e for e in boards.load(self.aid)["log"] if e["by"] == "user"]
        self.assertEqual([sorted(e["ids"]) for e in moves], [["a"], ["b"], ["b"], ["a"]])  # both, once, in order; and both undone
        self.assertEqual((self.item("a")["x"], self.item("b")["y"]), (0, 0))

    def test_an_edit_whose_answer_was_lost_is_made_once(self):
        self.drive("""
          await hook('deaf'); await pick('a')
          await api.key('ArrowRight', 'ArrowRight', 39, 8); await until('!!document.querySelector(".bd-unsaved")')
          await hook('back'); await until('!document.querySelector(".bd-unsaved")', 9000)
        """)
        self.assertEqual((self.item("a")["x"], boards.load(self.aid)["rev"]), (10, 2))

    def test_only_the_refused_edit_is_lost_and_said(self):
        real = boards._one

        def picky(work, o, *rest):
            if o.get("op") == "move" and o["ids"] == ["a"]:
                raise boards.BoardError("invalid", "Not that one")
            return real(work, o, *rest)
        boards._one = picky
        try:
            out = self.drive("""
              await hook('away'); await pick('a')
              await api.key('ArrowRight', 'ArrowRight', 39, 8); await api.sleep(700)
              await pick('b'); await api.key('ArrowDown', 'ArrowDown', 40, 8); await api.sleep(700)
              await hook('back')
              for (let i = 0; i < 40 && !(await toasts()).includes('Not that one'); i++) await api.sleep(200)
              const said = await toasts(); await api.sleep(700)
              const left = await api.frame('document.querySelector("[data-id=a]").style.left')
              await pick('b'); await undo()
              return { said, left }
            """)
        finally:
            boards._one = real
        self.assertIn("Changes not saved: 1. Not that one", out["said"])
        self.assertEqual((out["left"], self.item("a")["x"], self.item("b")["y"]), ("0px", 0, 0))
        self.assertGreaterEqual(boards.load(self.aid)["rev"], 3)  # b's move was saved, and its undo

    def test_a_viewer_that_keeps_no_edits_is_view_only(self):
        self.api.mode = "viewer"
        out = self.drive("""return { ro: await until('document.querySelector(".bd").classList.contains("bd-ro")'), pill: await api.frame(pill) }""")
        self.assertEqual(out, {"ro": True, "pill": False})

    # ---- words that can not go on the board stay reachable
    # ---- arrow keys, then something else before their half second is over; an edit of an item that is gone

    def test_a_nudge_then_delete_is_saved_and_undone(self):
        out = self.drive("""
          await pick('c'); await api.key('ArrowRight', 'ArrowRight', 39); await api.key('Delete', 'Delete', 46); await api.sleep(1500)
          const gone = (await hook('ids')).includes('c'), saying = await api.frame(jammed)
          await words('[data-id=a]', 'after'); await api.sleep(900); const after = (await hook('ids')).join()
          await undo(); await undo(); await api.sleep(900); const back = await hook('c')
          await undo(); await api.sleep(900)
          return { gone, saying, after, back, first: await hook('c'), saying2: await api.frame(jammed) }
        """)
        self.assertEqual((out["gone"], out["saying"], out["saying2"]), (False, False, False))
        self.assertEqual([(out[k]["x"], out[k]["y"]) for k in ("back", "first")], [(1, 300), (0, 300)])

    def test_a_nudge_goes_before_whatever_follows_it(self):
        ctrl, shift = 2, 8
        follows = {"cut": "await api.frame('document.execCommand(\"cut\")')", "duplicate": f"await api.key('d', 'KeyD', 68, {ctrl})",
                   "group": f"await api.key('g', 'KeyG', 71, {ctrl})", "ungroup": f"await api.key('g', 'KeyG', 71, {ctrl | shift})",
                   "order": "await api.key('[', 'BracketLeft', 219)", "style": f"await api.key('b', 'KeyB', 66, {ctrl})",
                   "paste": "await api.frame('(() => { const d = new DataTransfer(); d.setData(\"text/plain\", \"new\"); document.dispatchEvent(new ClipboardEvent(\"paste\", { clipboardData: d, bubbles: true, cancelable: true })) })()')",
                   "undo": f"await api.key('z', 'KeyZ', 90, {ctrl})", "redo": f"await api.key('y', 'KeyY', 89, {ctrl})", "page": "await api.key('PageDown', 'PageDown', 34)"}
        for name, act in follows.items():
            with self.subTest(name):
                items = [{**it, "group": "g1"} if it["id"] in ("a", "c") else it for it in ITEMS] if name == "ungroup" else ITEMS
                self.aid = store.publish(title="Engine", type="board", files={"board.json": {"title": "Engine", "pages": [
                    {"name": "One", "items": items}, {"name": "Two", "items": []}]}})["id"]
                sent, apply = [], boards.apply
                with mock.patch.object(boards, "apply", lambda aid, ops, **k: sent.extend(o["op"] for o in ops) or apply(aid, ops, **k)):
                    out = self.drive("""
                      await pick('a'); const p = await at('[data-id=c]'); if (%s) { await api.key('a', 'KeyA', 65, 2); await api.sleep(300) }
                      await api.key('ArrowDown', 'ArrowDown', 40); %s; await api.sleep(1600); return await api.frame(jammed)
                    """ % (json.dumps(name == "group"), act))
                self.assertEqual((out, sent[0]), (False, "move"))
                here = self.item("a")
                self.assertEqual(here and here["y"], {"cut": None, "undo": 0}.get(name, 1))

    def test_hermes_deletes_the_item_being_nudged(self):
        self.hermes("remove", {"op": "delete", "ids": ["c"]})
        out = self.drive("""
          await pick('c'); await api.key('ArrowRight', 'ArrowRight', 39); await hook('remove'); await api.sleep(2500)
          await words('[data-id=a]', 'after'); await api.sleep(1500)
          return await api.frame(jammed)
        """)
        self.assertFalse(out)
        self.assertEqual((self.item("c"), self.item("a")["text"]), (None, "after"))

    def test_an_edit_of_an_item_that_is_gone_keeps_nothing_else_from_being_saved(self):
        # gone by the person's own hand in another window: no conflict with Hermes, the item is just not there
        self.host.hooks["other"] = lambda: boards.apply(self.aid, {"op": "delete", "ids": ["c"]}, by="user", base_rev=boards.load(self.aid)["rev"])
        out = self.drive("""
          await hook('away'); await words('[data-id=c]', 'lost words'); await words('[data-id=a]', 'kept')
          await pick('b'); await api.key('a', 'KeyA', 65, 2); await api.key('ArrowDown', 'ArrowDown', 40); await api.sleep(700)
          await hook('other'); await hook('back'); await until('!(' + jammed + ')', 15000); await api.sleep(500)
          await words('[data-id=b]', 'later'); await api.sleep(900)
          return { saying: await api.frame(jammed), lost: await api.frame(lost), shown: await api.frame('!!document.querySelector("[data-id=c]")') }
        """)
        self.assertEqual(out, {"saying": False, "lost": "lost words", "shown": False})
        self.assertEqual((self.item("a")["text"], self.item("a")["y"], self.item("b")["text"], self.item("c")), ("kept", 1, "later", None))

    def test_altgr_letters_are_no_shortcuts_and_a_sticker_takes_words(self):
        out = self.drive("""
          const altGr = (key, code) => api.frame('document.querySelector(".bd-view").dispatchEvent(new KeyboardEvent("keydown", { key: "' + key + '", code: "' + code + '", ctrlKey: true, altKey: true, modifierAltGraph: true, bubbles: true, cancelable: true }))')
          const tool = '[...document.querySelectorAll(".bd-tb[aria-pressed=true]")].map(b => b.getAttribute("aria-label")).join()'
          const o = { was: await api.frame(tool) }
          await altGr('h', 'KeyH'); await altGr('t', 'KeyT'); await altGr('s', 'KeyS'); o.is = await api.frame(tool)
          await pick('c'); await altGr('[', 'KeyF'); await api.sleep(700)
          await api.key('Escape', 'Escape', 27); await api.key('e', 'KeyE', 69); await api.sleep(300)
          await api.frame('document.querySelector(".bd-stickers .bd-kind").click()'); await api.sleep(700)
          await api.key('Enter', 'Enter', 13); await api.sleep(300); await api.type(' well done'); await api.sleep(300)
          o.lines = await api.frame('Math.round(document.querySelector(".bd-edit").offsetHeight / 96)')
          return o
        """)
        self.assertEqual(out["is"], out["was"])
        self.assertEqual(boards.load(self.aid)["items"][0]["id"], "c")
        self.assertEqual(out["lines"], 1)

    def test_words_hermes_wrote_over_or_removed_can_be_copied(self):
        self.hermes("writes", {"op": "set", "id": "a", "text": "Hermes' own"}, {"op": "delete", "ids": ["c"]},
                    {"op": "set", "id": "t", "rows": [["h1", "h2"], ["changed", "two"], ["three", "four"]]})
        long = "Mine <b>and</b> long " + "x" * 600
        out = self.drive("""
          await hook('away'); await words('[data-id=a]', LONG); await words('[data-id=c]', 'Mine too')
          await words('[data-id=t] [data-r="1"][data-c="0"]', 'My cell'); await words('[data-id=b]', 'Kept')
          await hook('writes'); await hook('back')
          const all = await until(lost, 20000); await api.sleep(3000)
          const o = { all, stays: await until(lost), a: await shown('a'), b: await shown('b') }
          await api.go(await api.top('location.href'), 600); o.reloaded = await until(lost)
          await api.frame('navigator.clipboard.writeText = t => { window.__copied = t; return Promise.resolve() }; 1')
          const p = await at('.bd-lost button'); await api.mouse(p[0], p[1]); await api.sleep(300)
          return Object.assign(o, { copied: await api.frame('window.__copied'), gone: await api.frame(lost) })
        """.replace("LONG", json.dumps(long)))
        want = long + "\nMine too\nMy cell"
        self.assertEqual(out, {"all": want, "stays": want, "reloaded": want, "copied": want, "gone": None, "a": "Hermes' own", "b": "Kept"})

    def test_refused_words_can_be_copied(self):
        real = boards._one

        def picky(work, o, *rest):
            if str(o.get("text", "")).startswith("Bad"):
                raise boards.BoardError("invalid", "Not that one")
            return real(work, o, *rest)
        with mock.patch.object(boards, "_one", picky):
            out = self.drive("""
              await hook('away'); await words('[data-id=a]', 'Bad words'); await words('[data-id=b]', 'Good'); await words('[data-id=c]', 'Bad again')
              await hook('back')
              await until('(document.querySelector(".bd-lost") || {}).textContent?.includes("again")', 20000)
              return { lost: await api.frame(lost), a: await shown('a'), said: await toasts() }
            """)
        self.assertEqual((out["lost"], out["a"], self.item("b")["text"]), ("Bad words\nBad again", "Alpha", "Good"))
        self.assertIn("Not that one", out["said"])

    def test_words_undo_or_redo_can_not_bring_back_can_be_copied(self):
        self.hermes("writes", {"op": "set", "id": "a", "text": "Hermes' own"})
        self.hermes("removes", {"op": "delete", "ids": ["c"]})
        out = self.drive("""
          const news = async n => { await hook(n); await api.top('__post("board", {})'); await api.sleep(700) }
          await words('[data-id=c]', 'Third'); await words('[data-id=a]', 'Mine'); await api.sleep(500)
          await undo(); await news('writes'); await api.key('z', 'KeyZ', 90, 10); await api.sleep(400)
          const redo = await api.frame(lost)
          await news('removes'); await undo()
          return { redo, undo: await api.frame(lost), a: await shown('a') }
        """)
        self.assertEqual(out, {"redo": "Mine", "undo": "Mine\nGamma", "a": "Hermes' own"})

    def test_words_typed_where_no_edits_are_kept_can_be_copied(self):
        out = self.drive("""await hook('viewer'); await words('[data-id=a]', 'Mine'); return await until(lost)""")
        self.assertEqual(out, "Mine")

    def test_an_edit_waits_while_the_board_is_locked(self):
        out = self.drive("""
          await hook('locked'); await words('[data-id=a]', 'Mine'); await until('!!document.querySelector(".bd-unsaved")')
          await hook('back'); await until('!document.querySelector(".bd-unsaved")', 9000)
          return await api.frame(lost)
        """)
        self.assertEqual((out, self.item("a")["text"]), (None, "Mine"))

    def test_words_over_a_fields_limit_are_kept_whole_and_said(self):
        out = self.drive("""
          const o = {}, big = c => c.repeat(9000)
          // as a paste: the browser itself puts the words in, so a field's own limit would cut them
          const paste = async (sel, text) => { await open(sel); await api.frame('document.querySelector(".bd-edit").select(); document.execCommand("insertText", false, ' + JSON.stringify(text) + ')') }
          const close = async name => {
            await api.mouse(1000, 700); await api.sleep(900); o[name] = await copyLost(); o.tall = Math.max(o.tall || 0, await api.frame('document.querySelector("[data-id=c]").offsetHeight'))
          }
          await paste('[data-id=ab] .bd-albl', big('l')); await close('label')
          await paste('[data-id=t] [data-r="1"][data-c="0"]', big('c')); await close('cell')
          await open('[data-id=a]'); await api.mouse(1000, 700); await api.sleep(300); o.none = await api.frame(lost)
          await api.frame('document.querySelector(".bd-pagebtn").click()'); await api.sleep(300)
          await api.frame('document.querySelector(".bd-pageopen").focus()'); await api.key('F2', 'F2', 113); await api.sleep(200)
          await api.frame('document.querySelector(".bd-pagein").select(); document.execCommand("insertText", false, "p".repeat(9000))')
          await api.key('Enter', 'Enter', 13); await api.sleep(900); await close('page')
          await paste('[data-id=c]', big('n')); await api.sleep(1200); await close('block')
          o.said = (await toasts()).match(/Only the first [0-9,]+ characters fit/g)
          return o
        """)
        self.assertEqual({k: out[k] for k in ("block", "cell", "label", "page", "none")},
                         {"block": "n" * 9000, "cell": "c" * 9000, "label": "l" * 9000, "page": "p" * 9000, "none": None})
        self.assertEqual(out["said"], [f"Only the first {n} characters fit" for n in ("200", "4,000", "80", "4,000")])
        self.assertLess(out["tall"], 13000)  # as tall as what was kept
        self.assertEqual((self.item("c")["text"], self.item("t")["rows"][1][0], self.item("ab")["label"], boards.load(self.aid)["pages"][0]["name"]),
                         ("n" * 4000, "c" * 4000, "l" * 200, "p" * 80))

    def test_a_long_paste_is_cut_before_it_gets_into_the_field(self):
        out = self.drive("""
          const o = {}, long = 'lorem \u0171 '.repeat(40000).slice(0, 250000)
          const paste = text => api.frame('(() => { const a = document.activeElement, dt = new DataTransfer(); dt.setData("text/plain", ' + JSON.stringify(text) + '); const e = new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }); a.dispatchEvent(e); return e.defaultPrevented })()')
          const field = '(() => { const f = document.querySelector(".bd-edit"); return [f.value.length, f.value.slice(0, 11), f.value.slice(-4)] })()'
          await open('[data-id=c]'); o.short = await paste('fits')
          await api.key('Home', 'Home', 36); await paste(long); o.pasted = await api.frame(field)
          o.card = (await api.frame(lost)).length; o.copied = (await copyLost()) === long
          await api.mouse(1000, 700); await api.sleep(900); o.again = await api.frame(lost)
          await open('[data-id=t] [data-r="1"][data-c="0"]'); const p = await at('.bd-edit')
          await api.dropIn(p[0], p[1], { 'text/plain': long }); o.dropped = await api.frame(field); o.whole = (await copyLost()) === long
          await api.key('Escape', 'Escape', 27); await api.sleep(900)
          return o
        """)
        self.assertEqual(out["pasted"], [4000, "lorem \u0171 lor", "amma"])
        self.assertEqual((out["short"], out["card"], out["copied"], out["again"], out["whole"], out["dropped"][0]), (False, 1001, True, None, True, 4000))
        self.assertEqual((len(self.item("c")["text"]), len(self.item("t")["rows"][1][0])), (4000, 4000))

    def test_a_picture_file_dropped_is_put_where_it_was_let_go(self):
        out = self.drive("""
          const drop = (type, body) => api.frame('(async () => { const v = document.querySelector(".bd-view"), dt = new DataTransfer(); dt.items.add(new File([' + body + '], "f", { type: "' + type + '" })); const o = { dataTransfer: dt, bubbles: true, cancelable: true, clientX: 900, clientY: 600 }, over = new DragEvent("dragover", o); v.dispatchEvent(over); v.dispatchEvent(new DragEvent("drop", o)); return over.defaultPrevented })()')
          await drop('text/plain', '"x"'); const said = await toasts()
          const over = await drop('image/svg+xml', JSON.stringify('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="60"><rect width="80" height="60" fill="red"/></svg>'))
          const box = await until('(() => { const n = [...document.querySelectorAll(".bd-it")].find(n => n.querySelector("img")); if (!n) return null; const b = n.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2] })()')
          await api.sleep(900)
          return { said, over, box }
        """)
        self.assertTrue(out["over"])
        self.assertIn("not a picture", out["said"])
        self.assertLess(max(abs(out["box"][0] - 900), abs(out["box"][1] - 600)), 3)
        self.assertEqual([it["type"] for it in boards.load(self.aid)["items"]].count("image"), 1)

    def test_a_request_about_many_items_tells_how_many(self):
        sticker = """
          await api.sleep(500); await api.mouse(1150, 600); await api.sleep(200); await api.key('a', 'KeyA', 65, 2); await api.sleep(300); await api.key('e', 'KeyE', 69); await api.sleep(300); await api.type('zz')
          await api.frame('document.querySelector(".bd-stickers .bd-wide").click()'); await api.sleep(600)
          return (await api.top('__ops.filter(o => o.op === "view").pop()'))?.args
        """
        for start, sent in (("n", 130), ("a-rather-long-name-of-an-item-", None)):
            with self.subTest(start=start):
                items = [{"id": f"{start}{i:03}", "type": "note", "text": "x", "x": i % 20 * 200, "y": i // 20 * 200, "w": 80, "h": 80} for i in range(130 if sent else 400)]
                self.aid = store.publish(title="Many", type="board", files={"board.json": {"title": "Many", "items": items}})["id"]
                view = json.dumps(self.drive(sticker))
                asked = self.api.asked
                self.assertLessEqual(len(json.dumps({k: v for k, v in asked.items() if k != "text"}, separators=(",", ":"))), store.MAX_ASK_DATA)
                self.assertEqual(asked.get("selected", len(asked["ids"])), len(items))
                self.assertIn(f'"selected_total": {len(items)}', view)
                if sent:
                    self.assertEqual((len(asked["ids"]), "selected" in asked), (sent, False))

    def test_a_number_typed_in_a_card_is_taken_by_a_press_outside(self):
        self.drive("""
          await pick('a'); await api.frame('document.querySelector("[data-id=a]").dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 200, clientY: 200 }))'); await api.sleep(300)
          await api.frame('[...document.querySelectorAll("button,[role=menuitem]")].find(b => /^Resize/.test(b.textContent)).click()'); await api.sleep(300)
          await api.frame('document.querySelector(".bd-num input").select()'); await api.type('333'); await api.mouse(1150, 600); await api.sleep(900)
        """)
        self.assertEqual(self.item("a")["w"], 333)

    def test_a_sticker_not_sent_keeps_its_words(self):
        out = self.drive("""
          const field = '(document.querySelector(".bd-popcol input") || {}).value'
          const stickers = async () => { await api.key('e', 'KeyE', 69); await api.sleep(300); return api.frame(field) }
          const ask = async () => { await api.frame('document.querySelector(".bd-stickers .bd-wide").click()'); await api.sleep(500) }
          await pick('a'); await stickers(); await api.type('zzqq')
          await hook('declined'); await ask(); const cancelled = await stickers()
          await hook('back'); await ask(); return { cancelled, sent: await stickers() }
        """)
        self.assertEqual(out, {"cancelled": "zzqq", "sent": ""})

    def test_kept_search_words_that_come_late_still_go_in(self):
        self.api.handle("POST", f"/artifacts/{self.aid}/op", {}, {"op": "storage.set", "args": {"key": "drafts", "value": {"find": ["Alpha", "Omega"]}}})
        self.api.mode = "slow"
        out = self.drive("""
          await pick('a'); await api.key('h', 'KeyH', 72, 2)
          return await until('[...document.querySelectorAll(".dc-find input")].map(f => f.value).join("|") === "Alpha|Omega"')
        """)
        self.assertTrue(out)

    def test_paste_to_replace_says_when_words_are_cut(self):
        out = self.drive("""
          await api.frame('navigator.clipboard.readText = () => Promise.resolve("w".repeat(4001)); 1')
          await pick('a'); await api.key('r', 'KeyR', 82, 10); await api.sleep(700)
          return await toasts()
        """)
        self.assertEqual(self.item("a")["text"], "w" * 4000)
        self.assertIn("Only the first 4,000 characters fit", out)

    # ---- undo
    def test_undo_after_esc_takes_saved_typing_back_on_the_server_too(self):
        self.host.hooks["text"] = lambda: {"text": self.item("a")["text"]}
        out = self.drive("""
          await open('[data-id=a]'); await api.type(' and more'); await api.sleep(1200)
          const saved = (await hook('text')).text
          await api.key('Escape', 'Escape', 27); await api.sleep(500); const kept = (await hook('text')).text
          await undo(); await api.sleep(500)
          return { saved, kept, shown: await shown('a') }
        """)
        self.assertEqual(out, {"saved": "Alpha and more", "kept": "Alpha and more", "shown": "Alpha"})
        self.assertEqual(self.item("a")["text"], "Alpha")

    def test_an_editor_only_opened_changes_nothing(self):
        self.drive("""for (const id of ['a', 'b', 'c']) { await open('[data-id=' + id + ']'); await api.key('Tab', 'Tab', 9); await api.sleep(250) }""")
        self.assertEqual(boards.load(self.aid)["rev"], 1)

    def test_ctrl_z_in_a_text_takes_back_a_run_of_typing(self):
        self.hermes("elsewhere", {"op": "set", "id": "c", "text": "Gamma 2"}, {"op": "set", "id": "ab", "label": "new"})
        out = self.drive("""
          await open('[data-id=a]')
          for (const c of ' sun') await api.press(c, 'Key' + c.toUpperCase(), c.toUpperCase().charCodeAt(0), c)
          await hook('elsewhere'); await api.top('__post("board", {})'); await api.sleep(900)
          for (const c of 'rise') await api.press(c, 'Key' + c.toUpperCase(), c.toUpperCase().charCodeAt(0), c)
          const before = await api.frame(typed)
          await api.key('z', 'KeyZ', 90, 2)
          return { before, after: await api.frame(typed), other: await shown('c') }
        """)
        self.assertEqual(out, {"before": "Alpha sunrise", "after": "Alpha", "other": "Gamma 2"})

    def test_undo_leaves_what_hermes_changed_since(self):
        self.hermes("moves", {"op": "move", "ids": ["a"], "dx": 0, "dy": 40})
        out = self.drive("""
          await pick('a'); await api.key('ArrowRight', 'ArrowRight', 39, 8); await api.sleep(800)
          await pick('c'); await api.key('ArrowRight', 'ArrowRight', 39, 8); await api.sleep(800)
          await hook('moves'); await api.top('__post("board", {})'); await api.sleep(500)
          await undo(); const first = await toasts(); await undo()
          return { first, second: await toasts() }
        """)
        self.assertNotIn("Hermes changed this since", out["first"])
        self.assertIn("Hermes changed this since", out["second"])
        self.assertEqual((self.item("a")["x"], self.item("a")["y"], self.item("c")["x"]), (10, 40, 0))

    # ---- whose words
    def test_an_idle_editor_takes_hermes_words(self):
        for sel, want in (("[data-id=a]", "From Hermes"), ("[data-id=ab] .bd-albl", "by Hermes"), ("[data-id=t] [data-r='1'][data-c='1']", "2")):
            with self.subTest(sel):
                self.setUp()
                self.hermes("writes", {"op": "set", "id": "a", "text": "From Hermes"}, {"op": "set", "id": "ab", "label": "by Hermes"},
                            {"op": "set", "id": "t", "rows": [["h1", "h2"], ["one", "2"], ["three", "four"]]})
                out = self.drive("await open(" + json.dumps(sel) + """)
                  await hook('writes'); await api.top('__post("board", {})'); await api.sleep(500)
                  const now = await api.frame(typed)
                  await api.mouse(1000, 700); await api.sleep(600)
                  return now
                """)
                self.assertEqual(out, want)
                self.assertEqual(boards.load(self.aid)["rev"], 2)
                self.assertEqual((self.item("a")["text"], self.item("ab")["label"], self.item("t")["rows"][1]), ("From Hermes", "by Hermes", ["one", "2"]))

    def test_a_cell_typed_in_follows_its_row(self):
        self.hermes("row", {"op": "set", "id": "t", "rows": [["h1", "h2"], ["new", "row"], ["one", "two"], ["three", "four"]]})
        insert = self.host.hooks["row"]

        def before_hermes_knew_of_the_typing():
            with mock.patch.object(store, "typing_hits", return_value=[]):
                return insert()
        self.host.hooks["row"] = before_hermes_knew_of_the_typing
        self.drive("""
          await open("[data-id=t] [data-r='1'][data-c='0']"); await api.type('mine')
          await hook('row'); await api.top('__post("board", {})'); await api.sleep(500)
          await api.mouse(1000, 700); await api.sleep(700)
        """)
        self.assertEqual(self.item("t")["rows"], [["h1", "h2"], ["new", "row"], ["mine", "two"], ["three", "four"]])

    # ---- the cost of an edit
    def test_an_edit_routes_and_draws_only_what_it_touches(self):
        items = [{"id": f"b{i}", "type": "box", "text": str(i), "x": i % 12 * 260, "y": i // 12 * 200, "w": 160, "h": 80} for i in range(60)]
        items += [{"id": f"r{i}", "type": "arrow", "from": f"b{i}", "to": f"b{i + 1}"} for i in range(59) if i % 12 != 11]
        self.aid = store.publish(title="Wide", type="board", files={"board.json": {"title": "Wide", "items": items}})["id"]
        out = self.drive("""
          await api.frame(`(() => { window.__n = { route: 0, nodes: 0, vars: 0 }
            const G = window.boardGeo, route = G.route; G.route = function () { __n.route++; return route.apply(this, arguments) }
            new MutationObserver(l => l.forEach(m => { __n.nodes += m.addedNodes.length + m.removedNodes.length })).observe(document.querySelector('.bd-world'), { childList: true })
            new MutationObserver(l => { __n.vars += l.length }).observe(document.querySelector('.bd'), { attributes: true, attributeFilter: ['style'] }) })()`)
          await pick('b30')
          await api.frame('Object.assign(__n, { route: 0, nodes: 0, vars: 0 })')
          await api.key('ArrowRight', 'ArrowRight', 39); await api.sleep(1200)
          const nudge = await api.frame('({ ...__n })')
          await api.frame('Object.assign(__n, { route: 0, nodes: 0, vars: 0 })')
          await api.wheel(600, 400, 40, 0); await api.sleep(400)
          return { nudge, pan: await api.frame('({ ...__n })') }
        """)
        self.assertLessEqual(out["nudge"]["route"], 24)  # its two arrows and their neighbours', not all 55 each time
        self.assertLessEqual(out["nudge"]["nodes"], 2)
        self.assertEqual((out["pan"]["route"], out["pan"]["vars"]), (0, 0))


if __name__ == "__main__":
    unittest.main()
