"""Words being typed on the board are never lost: every field that takes text, right after the last letter, through a
reload, a closed window, another artifact, another page, a press on the empty board and Hermes' own edit, at three widths.

The fields are opened by made-up events: were the page to ask before it leaves, Chrome would show the question only after a
person's own press, and hold the reload up."""

import json
import sys
import unittest
from pathlib import Path

import _tmp  # noqa: F401  (this run's temporary files go in one folder, removed at exit)

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tests"))
sys.path.insert(0, str(ROOT / "plugin"))
import _browser as B  # noqa: E402
from hermes_artifacts import boards, store  # noqa: E402

PAGES = [{"name": "First", "items": [
    {"id": "sticky", "type": "note", "text": "Sticky", "x": 0, "y": 0}, {"id": "shape", "type": "box", "text": "Shape", "x": 300, "y": 0, "w": 180, "h": 80},
    {"id": "words", "type": "text", "text": "Words", "x": 0, "y": 260}, {"id": "frame", "type": "section", "text": "Frame", "x": 300, "y": 240, "w": 300, "h": 200},
    {"id": "grid", "type": "table", "rows": [["A", "B"], ["1", "2"]], "x": 0, "y": 480}, {"id": "linked", "type": "box", "text": "Linked", "x": 600, "y": 0, "w": 180, "h": 80},
    {"id": "line", "type": "arrow", "from": "shape", "to": "linked", "label": "Line"}]},
    {"name": "Second", "items": [{"id": "other", "type": "box", "text": "Other", "x": 0, "y": 0, "w": 180, "h": 80}]}]
ON_ITEMS = ["sticky", "shape", "words", "frame", "grid", "line"]
FIELDS = ON_ITEMS + ["linked", "page", "find"]
HELPERS = r"""
  const until = async e => { for (let t = 0; t < 8000; t += 50) { try { const v = await api.frame(e); if (v) return v } catch (_) {} await api.sleep(50) } throw new Error('never: ' + e) }
  const press = (sel, key, code, more) => api.frame('document.querySelector(' + JSON.stringify(sel) + ').dispatchEvent(new KeyboardEvent("keydown", Object.assign({ key: ' + JSON.stringify(key) + ', code: ' + JSON.stringify(code) + ', bubbles: true, cancelable: true }, ' + JSON.stringify(more || {}) + ')))')
  const go = async () => { await api.go(URL_, 100); await until('document.querySelector(".bd-pagebtn .bd-pagecount") && document.querySelectorAll(".bd-it").length > 5'); await api.sleep(350) }
  const open = async field => {
    if (field === 'find') return press('.bd-view', 'h', 'KeyH', { ctrlKey: true })
    if (field === 'page') { await api.frame('document.querySelector(".bd-pagebtn").click()'); return press('.bd-pageopen', 'F2', 'F2') }
    await api.top('__post("goto", { part: "' + ({ size: 'shape', stroke: 'line' }[field] || field) + '" })'); await until('document.querySelector(".bd-sel")')
    const button = name => '[...document.querySelectorAll("button,[role=menuitem]")].find(b => new RegExp("' + name + '").test(b.getAttribute("aria-label") || b.textContent))'
    const click = async name => { await until('!!' + button(name)); await api.frame(button(name) + '.click()'); await until('document.querySelector(".bd-num input")') }
    if (field === 'stroke') {
      await api.sleep(300)
      if (!await api.frame('!!' + button('^(Line width|Vonalvastagság)'))) await api.frame('document.querySelector(".bd-more").click()')   // a narrow bar
      return click('^(Line width|Vonalvastagság)')
    }
    if (field === 'size') { await api.frame('document.querySelector("[data-id=shape]").dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 200, clientY: 200 }))'); return click('^(Resize|Átméretezés)') }
    if (field === 'linked') return press('.bd-view', 'k', 'KeyK', { ctrlKey: true })
    return press('.bd-view', 'Enter', 'Enter')
  }
  const FIELD = { find: '.dc-find input', page: '.bd-pagein', linked: '.bd-linkform input', size: '.bd-num:first-child input', stroke: '.bd-num input' }
  const field = name => FIELD[name] || '.bd-edit'
  const type = async (name, words) => { await until('document.querySelector(' + JSON.stringify(field(name)) + ')')
    await api.frame('document.querySelectorAll(' + JSON.stringify(field(name)) + ').forEach(el => { el.value = ' + JSON.stringify(words) + '; el.dispatchEvent(new Event("input", { bubbles: true })) })') }
  const typed = name => api.frame('[...document.querySelectorAll(' + JSON.stringify(field(name)) + ')].map(el => el.value).join("|")')
  const pressBoard = () => api.frame('(() => { const view = document.querySelector(".bd-view"), b = view.getBoundingClientRect(); for (const type of ["pointerdown", "pointerup"]) view.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, clientX: b.left + b.width / 2, clientY: b.bottom - 90 })) })()')
  const LEAVE = {
    reload: () => api.top('location.reload()'),
    close: () => api.go('about:blank', 0),
    // a busy window is torn down before it hears the page's last message: only what it was told while the person typed counts
    deaf: async () => { await api.sleep(300); await api.top('port.onmessage = null; location.reload()') },
    switch: () => api.top('document.getElementById("f").remove()'),
    page: () => api.top('__post("goto", { part: "page:p2" })'),
    board: pressBoard,
    hermes: async () => { await api.top('fetch("/hook/hermes").then(r => r.json())'); await api.top('__post("board", {})'); await api.sleep(600) }
  }
  const kept = {}
  const leaves = ['reload', 'close', 'switch', 'deaf'].includes(WAY)
  await go()
  for (const name of NAMES) {
    const words = WAY + ' ' + name
    if (leaves && name !== NAMES[0]) await go()
    if (WAY === 'deaf') await api.mouse(8, 500)   // (the host holds words of a page someone pressed in)
    await open(name); await type(name, { linked: 'example.org/' + WAY + WIDTH, size: '333', stroke: '7' }[name] || words)
    await LEAVE[WAY]()
    if (WAY === 'hermes') { kept[name] = await typed(name); await pressBoard() }
    await api.sleep(400)
    if (name === 'find') { if (leaves) await go(); if (WAY !== 'hermes' ) { await open(name); await api.sleep(300); kept[name] = await typed(name) } }
    if (WAY === 'page') { await api.top('__post("goto", { part: "page:p1" })'); await api.sleep(300) }
  }
  return kept
"""


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class TypedWordsStay(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.host = B.Host()
        cls.addClassCleanup(cls.host.close)

    def stay(self, way, more=()):
        for width in (1400, 760, 400):
            with self.subTest(way=way, width=width):
                aid = store.publish(title="Typing", type="board", files={"board.json": {"title": "Typing", "pages": PAGES}})["id"]
                edits = iter(range(1000))
                self.host.hooks = {"hermes": lambda: boards.apply(aid, {"op": "set", "id": "linked", "color": ["blue", "green"][next(edits) % 2]},
                                                                  by="hermes", base_rev=boards.load(aid)["rev"])}
                r = B.drive(f"const URL_ = {json.dumps(self.host.url(aid))}, WAY = '{way}', WIDTH = {width}, NAMES = {json.dumps([*more, *FIELDS])}\n"
                            f"await api.size({width}, 800)\n" + HELPERS)
                self.assertIsNone(r.get("err"), r)
                self.assertEqual(r["logs"], [])
                board = boards.load(aid)
                items = {item["id"]: item for item in board["items"]}
                stored = {name: items[name].get("text") for name in ("sticky", "shape", "words", "frame")}
                stored.update(grid=items["grid"]["rows"][0][0], line=items["line"]["label"], page=board["pages"][0]["name"], linked=items["linked"]["text"])
                wanted = {name: f"{way} {name}" for name in FIELDS}
                wanted["linked"] = f"[Linked](https://example.org/{way}{width})"
                self.assertEqual(stored, {name: wanted[name] for name in stored})
                if more:
                    self.assertEqual((items["shape"]["w"], items["line"].get("width")), (333, 7))
                self.assertEqual(r["out"]["find"], "|".join([wanted["find"]] * 2))

    def test_a_reload(self):
        self.stay("reload")

    def test_leaving_is_never_held_up(self):
        aid = store.publish(title="Typing", type="board", files={"board.json": {"title": "Typing", "pages": PAGES}})["id"]
        script = HELPERS[:HELPERS.index("  const kept = {}")] + """
          await go(); await open('sticky'); await type('sticky', 'No question')
          const goes = await api.frame('window.dispatchEvent(new Event("beforeunload", { cancelable: true }))')
          await api.top('location.reload()'); await api.sleep(400)
          return goes"""
        r = B.drive(f"const URL_ = {json.dumps(self.host.url(aid))}\n" + script)
        self.assertEqual((r.get("err"), r.get("out")), (None, True))
        self.assertIn("No question", [item.get("text") for item in boards.load(aid)["items"]])

    def test_a_closed_window(self):
        self.stay("close")

    def test_a_window_that_did_not_hear_the_last_message(self):
        self.stay("deaf", more=("size", "stroke"))

    def test_another_artifact(self):
        self.stay("switch")

    def test_another_page(self):
        self.stay("page")

    def test_a_press_on_the_empty_board(self):
        self.stay("board")

    def test_an_edit_by_hermes(self):
        self.stay("hermes")


if __name__ == "__main__":
    unittest.main()
