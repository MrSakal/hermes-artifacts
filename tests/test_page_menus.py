"""The title menu's rows that come from the page itself, in the whole viewer with the real type pages (headless Chrome):
a sheet's imports and its version history, a design's hand-off."""

import json
import unittest

import _browser as B
import _dom as D
from hermes_artifacts import store
from test_page_comments import BOOT, EXPORTS

MENU = """
  const all = () => api.top('[...document.querySelectorAll("button")].map(b => b.textContent)')
  const open = async () => { await api.top('document.querySelector("[aria-haspopup=menu]").click()'); await api.sleep(200); return all() }
  const pick = label => api.top(`[...document.querySelectorAll('button')].find(b => b.textContent.startsWith(${JSON.stringify(label)})).click()`)
"""

@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class PageMenus(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.host = B.Host()
        cls.host.files.update(D.viewer_files(EXPORTS))

    @classmethod
    def tearDownClass(cls):
        cls.host.close()

    def drive(self, aid, body):
        url = f"http://127.0.0.1:{self.host.port}/dom/index.html"
        r = B.drive(f"const URL = {json.dumps(url)}, AID = {json.dumps(aid)};" + BOOT.replace("Boolean(window.hermes)", "Boolean(window.kit || document.body.children.length > 1)") + "await api.sleep(1200);" + MENU + body)
        self.assertIsNone(r.get("err"), r)
        return r.get("out")

    def test_a_sheets_import_and_history_are_rows_of_the_title_menu(self):
        aid = store.publish(title="Book", type="sheet", files={"sheet.json": json.dumps({"sheets": [{"name": "A", "rows": [["1"]]}]})})["id"]
        out = self.drive(aid, "const main = await open(); await pick('Import'); await api.sleep(150); return { main, imports: await all() }")
        self.assertIn("Import", out["main"])
        self.assertTrue([label for label in out["main"] if label.startswith("Version history")], out)
        self.assertEqual(len([label for label in out["imports"] if "sheet" in label.lower()]), 2, out)

    def test_a_designs_hand_off_is_a_row_of_the_title_menu(self):
        aid = store.publish(path=str(B.ROOT / "examples" / "design"), title="Lumen", type="design")["id"]
        out = self.drive(aid, """const main = await open(); await pick('Hand off'); await api.sleep(300)
          return { main, prompt: await api.frame('Boolean(document.querySelector(".dc-handoff"))') }""")
        self.assertTrue([label for label in out["main"] if label.startswith("Hand off")], out)
        self.assertTrue(out["prompt"])


if __name__ == "__main__":
    unittest.main()
