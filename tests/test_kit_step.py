"""kit.menu's "label - value +" row, and kit.fileText (headless Chrome)."""

import json
import unittest

import _browser as B
from hermes_artifacts import store


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class KitStepRow(unittest.TestCase):
    def test_a_step_changes_the_value_and_keeps_the_menu_open(self):
        host = B.Host()
        self.addCleanup(host.close)
        aid = store.publish(title="Step", type="board", files={"board.json": {"title": "Step", "items": []}})["id"]
        r = B.drive(f"await api.go({json.dumps(host.url(aid, lang='en'))}, 1500);" + """
          await api.frame(`(() => { let zoom = 100; kit.menu(document.querySelector('button'), [{ label: 'Zoom', value: () => zoom + '%', step: by => { zoom += by * 25 } }]) })()`)
          const press = i => api.frame(`document.querySelectorAll('.kit-step button')[${i}].click()`), shown = () => api.frame(`document.querySelector('.kit-step-n').textContent`)
          await press(1); const more = await shown(); await press(0); await press(0); return [more, await shown()]""")
        self.assertIsNone(r.get("err"), r)
        self.assertEqual(r["out"], ["125%", "75%"])

    def test_a_file_the_artifact_does_not_have_is_none_whatever_its_name(self):
        host = B.Host()
        self.addCleanup(host.close)
        aid = store.publish(title="Step", type="board", files={"board.json": {"title": "Step", "items": []}})["id"]
        r = B.drive(f"await api.go({json.dumps(host.url(aid, lang='en'))}, 1500);" + """
          return api.frame(`[kit.fileText('constructor'), kit.fileUrl('toString'), typeof kit.fileText('board.json')]`)""")
        self.assertIsNone(r.get("err"), r)
        self.assertEqual(r["out"], [None, None, "string"])

    def test_without_single_key_shortcuts_a_letter_still_types_where_typing_starts(self):
        host = B.Host()
        self.addCleanup(host.close)
        items = [{"id": "words", "type": "box", "text": "", "x": 0, "y": 0, "w": 180, "h": 80}]
        board = store.publish(title="Keys", type="board", files={"board.json": {"title": "Keys", "items": items}})["id"]
        sheet = store.publish(title="Keys", type="sheet", files={"sheet.json": {"sheets": [{"name": "One", "rows": [["", ""]]}]}})["id"]
        r = B.drive(f"const BOARD = {json.dumps(host.url(board, lang='en'))}, SHEET = {json.dumps(host.url(sheet, lang='en'))};" + """
          const press = async (place, key, more) => { await api.frame(`(() => { const place = document.querySelector('${place}'); place.focus();
            place.dispatchEvent(new KeyboardEvent('keydown', Object.assign({ key: '${key}', bubbles: true, cancelable: true }, ${JSON.stringify(more || {})}))) })()`); await api.sleep(150) }
          const list = () => api.frame(`(() => { document.body.append(kit.combobox({ label: 'Font', value: 'a', groups: [{ items: [{ value: 'a', label: 'A' }] }], onPick() {} })) })()`)
          const value = field => api.frame(`(document.querySelector('${field}') || {}).value`), out = {}
          const tool = () => api.frame(`document.querySelector('.bd-tb[aria-pressed=true]').getAttribute('aria-label')`)
          await api.go(BOARD, 1500); await api.top('__post("single-keys", { on: false })'); await api.sleep(100)
          const before = await tool(); await press('.bd-view', 'r'); out.toolStays = before === await tool()
          await api.top('__post("goto", { part: "words" })'); await api.sleep(500)
          await press('.bd-view', 'r'); out.boardItem = await value('.bd-edit')
          await list()
          await press('.kit-combo-btn', '@', { ctrlKey: true, altKey: true, modifierAltGraph: true }); out.listAltGr = await value('.kit-combo-search')
          await api.go(BOARD, 1500); await api.top('__post("single-keys", { on: false })'); await api.sleep(100)
          await list()
          await press('.kit-combo-btn', 'c'); out.list = await value('.kit-combo-search')
          await api.go(SHEET, 1500); await api.top('__post("single-keys", { on: false })'); await api.sleep(100)
          await press('#sh-grid', 'c'); out.cell = await api.frame(`document.activeElement.value`)
          return out""")
        self.assertIsNone(r.get("err"), r)
        self.assertEqual(r["out"], {"toolStays": True, "boardItem": "r", "listAltGr": "@", "list": "c", "cell": "c"})


if __name__ == "__main__":
    unittest.main()
