"""A table in a doc page: a range of cells, the cell menu, a column's width, the add buttons, and what of it the stored
Markdown keeps (types/doc/tables.js, markdown.js, editor.js)."""

import json
import unittest

import _browser as B
from hermes_artifacts import docs
import test_doc_steps as steps

MD = "# T\n\n| Name | Count | Note |\n|---|---|---|\n| b | 2 | x |\n| a | 10 | y |\n| c |  | z |\n\nEnd"
HELPERS = r"""
const cell = (r, c) => `document.querySelectorAll("#doc-page tr")[${r}].children[${c}]`
const at = async (r, c) => api.frame(`(() => { const b = ${cell(r, c)}.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2] })()`)
const drag = async (a, b) => { await api.drag(...a, ...b); await api.sleep(150) }
const right = async p => { await api.pointer('mouseMoved', ...p); await api.frame(`document.elementFromPoint(${p[0]}, ${p[1]}).dispatchEvent(new MouseEvent("contextmenu", {bubbles: true, cancelable: true, clientX: ${p[0]}, clientY: ${p[1]}}))`); await api.sleep(250) }
const labels = () => api.frame('[...document.querySelectorAll(".doc-rmenu:not([hidden])")].map(m => [...m.querySelectorAll(".doc-rm-item > span:not(.doc-rm-noicon)")].map(x => x.textContent))')
const chosen = () => api.frame('[...document.querySelectorAll("#doc-page .is-sel")].map(c => c.textContent)')
const range = async (a, b) => drag(await at(...a), await at(...b))
"""


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class TableTests(unittest.TestCase):
    setUpClass = steps.PageUndoTests.__dict__["setUpClass"]
    tearDownClass = steps.PageUndoTests.__dict__["tearDownClass"]

    def table(self, body, md=MD):
        stored, out, _ = steps.PageUndoTests.run_page(self, HELPERS + body + "\nawait api.sleep(900); return typeof out === 'undefined' ? null : out", md=md)
        return stored[1], out

    def test_the_cell_menu_has_the_references_entries(self):
        _, out = self.table("await right(await at(1, 0)); const out = [await labels()]; await item('Fill colour'); out.push(await labels())")
        self.assertEqual(out[0], [["Comment", "Copy", "Insert", "Move", "Sort column ascending", "Sort column descending", "Align", "Fill colour", "Set column width",
                                   "Distribute columns", "Dropdown", "Date", "Delete"]])
        self.assertEqual(out[1][1], ["None", "Gray", "Red", "Orange", "Yellow", "Green", "Teal", "Blue", "Purple", "Pink"])

    def test_a_range_is_filled_emptied_and_undone(self):
        stored, out = self.table("""
          await range([1, 0], [2, 1]); const out = [await chosen()]
          await right(await at(2, 1)); await item('Fill colour'); await item('Teal'); out.push((await api.frame('[...document.querySelectorAll("#doc-page .md-bg-teal")].length')))
          await range([1, 1], [2, 2]); await api.key('Delete', 'Delete', 46); await api.sleep(300); out.push((await texts())[1])
          await undo(); out.push((await texts())[1])""")
        self.assertEqual(out, [["b", "2", "a", "10"], 4, "Name Count Note b a c z", "Name Count Note b 2 x a 10 y c z"])
        self.assertIn("| [b]{.bg-teal} | [2]{.bg-teal} | x |", stored)

    def test_rows_and_columns_of_a_range_move_and_go(self):
        stored, _ = self.table("""
          await range([1, 0], [2, 0]); await right(await at(2, 0)); await item('Move'); await item('Move row down')
          await range([1, 1], [1, 2]); await right(await at(1, 2)); await item('Delete'); await item('Delete 2 columns')""")
        self.assertEqual(stored, "| Name |\n| --- |\n| c |\n| b |\n| a |")

    def test_sorting_puts_blanks_last_both_ways(self):
        for label, order in (("Sort column ascending", "bac"), ("Sort column descending", "abc")):
            stored, _ = self.table(f"await right(await at(1, 1)); await item('{label}')")
            self.assertEqual("".join(line[2] for line in stored.split("\n")[2:]), order, stored)

    def test_a_dragged_border_is_kept_and_read_back(self):
        stored, out = self.table("""
          const width = c => api.frame(cell(0, c) + '.offsetWidth'), edge = async c => api.frame(`(() => { const b = ${cell(1, c)}.getBoundingClientRect(); return [b.right - 2, b.top + 20] })()`)
          const before = [await width(0), await width(1)], from = await edge(0)
          await api.pointer('mouseMoved', ...from); await api.sleep(150)
          await drag(from, [from[0] + 90, from[1]]); await api.sleep(900)
          const out = [before, [await width(0), await width(1)]]
          await api.clickIn('document.querySelectorAll("#doc-page .doc-blk")[2]'); await api.sleep(300); out.push([await width(0), await width(1)])""")
        self.assertAlmostEqual(out[1][0], out[0][0] + 90, delta=2)
        self.assertEqual(out[1][1], out[0][1])
        self.assertEqual(out[1], out[2])
        self.assertRegex(stored, r"^\| \[\]\{\.col-\d+\} Name \| \[\]\{\.col-\d+\} Count \|")
        stored, _ = self.table("await right(await at(1, 1)); await item('Set column width'); await item('Equal, across the page')", md="# T\n\n" + stored)
        self.assertTrue(stored.startswith("| Name | Count | Note |\n| --- | --- | --- |"), stored)

    def test_a_wide_table_scrolls_by_itself(self):
        md = "# T\n\n|" + " A column with words |" * 9 + "\n|" + "---|" * 9 + "\n|" + " word |" * 9
        _, out = self.table("const out = await api.frame('(() => { const t = document.querySelector(\"#doc-page table\"); return [t.scrollWidth > t.clientWidth, t.offsetWidth <= document.getElementById(\"doc-page\").offsetWidth, document.documentElement.scrollWidth <= innerWidth] })()')", md=md)
        self.assertEqual(out, [True, True, True])

    def test_a_table_spans_the_page_in_equal_columns_whatever_is_typed(self):
        _, out = self.table("""
          const widths = () => api.frame('[...document.querySelectorAll("#doc-page th")].map(c => Math.round(c.getBoundingClientRect().width))'), out = [await widths()]
          await api.clickIn(cell(1, 0)); await api.type(' a long phrase that needs more than a line of its cell'); out.push(await widths())
          await api.clickIn('document.querySelector("#doc-page h1")'); await api.sleep(1500); out.push(await widths(), await api.frame('document.querySelector("#doc-page h1").offsetWidth'))""")
        self.assertEqual(out[1:3], [out[0], out[0]])
        self.assertLessEqual(max(out[0]) - min(out[0]), 1, out)
        self.assertAlmostEqual(sum(out[0]), out[3], delta=3)

    def test_shift_arrows_select_and_the_buttons_add(self):
        stored, out = self.table("""
          await api.clickIn(cell(1, 0)); await api.key('ArrowDown', 'ArrowDown', 40, 8); await api.key('ArrowRight', 'ArrowRight', 39, 8); await api.sleep(100); const out = [await chosen()]
          await api.key('Escape', 'Escape', 27); await api.sleep(100); out.push(await chosen())
          await api.pointer('mouseMoved', ...await at(1, 1)); await api.sleep(150)
          await api.clickIn('document.querySelector(".doc-tui-add[title=\\'Add a row\\']")'); await api.type('new'); await api.sleep(200)
          await api.clickIn('document.querySelector(".doc-tui-add[title=\\'Add a column\\']")'); await api.type('More')""")
        self.assertEqual(out, [["b", "2", "a", "10"], []])
        lines = stored.split("\n")
        self.assertEqual((lines[0], lines[-1]), ("| Name | Count | Note | More |", "| new |  |  |  |"))

    def test_copied_cells_go_over_the_cells(self):
        paste = """const data = new DataTransfer(); data.setData("text/plain", "1\\t2\\n3\\t4"); document.activeElement.dispatchEvent(new ClipboardEvent("paste", {bubbles: true, cancelable: true, clipboardData: data}))"""
        stored, _ = self.table(f"await api.clickIn(cell(3, 1)); await api.frame({json.dumps(paste)}); await api.sleep(300)")
        self.assertEqual(stored.split("\n")[-2:], ["| c | 1 | 2 |", "|  | 3 | 4 |"])

    def test_a_table_copied_as_html_goes_over_the_cells_harmless(self):
        html = '<meta charset="utf-8"><table><tr><td><b>1</b></td><td>2</td></tr><tr><td>3<script>window.bad=1</script></td><td><b onclick="window.bad=1"></b><a href="javascript:window.bad=1">4</a></td></tr></table>'
        paste = f"""const data = new DataTransfer(); data.setData("text/html", {json.dumps(html)}); data.setData("text/plain", "1 2 3 4"); document.activeElement.dispatchEvent(new ClipboardEvent("paste", {{bubbles: true, cancelable: true, clipboardData: data}}))"""
        stored, out = self.table(f"await api.clickIn(cell(3, 1)); await api.frame({json.dumps(paste)}); await api.sleep(300); const out = await api.frame('typeof window.bad')")
        self.assertEqual(stored.split("\n")[-2:], ["| c | **1** | 2 |", "|  | 3 | 4 |"])
        self.assertEqual(out, "undefined")

    def test_a_long_tables_columns_hold_while_typing_and_fit_at_a_pause(self):
        md = "# T\n\n| Item | []{.col-90} Note |\n| --- | --- |\n" + "\n".join(f"| i{i} | words |" for i in range(40))
        stored, out = self.table("""
          const widths = () => api.frame('[...document.querySelectorAll("#doc-page th")].map(c => c.offsetWidth)'), layout = () => api.frame('getComputedStyle(document.querySelector("#doc-page table")).tableLayout')
          const out = [await widths()]; await api.clickIn(cell(1, 0)); await api.key('End', 'End', 35)
          await api.type('a'); out.push(await widths(), await layout())
          await api.type(' long tail of words'); out.push(await widths()); await api.sleep(1200); out.push(await widths(), await layout())
          await undo(); await api.sleep(300); out.push(await widths())""", md=md)
        self.assertEqual(out[1:3], [out[0], "fixed"])
        self.assertGreater(out[3][0], out[0][0])
        self.assertEqual(out[3][1], out[0][1])
        self.assertGreater(out[4][0], out[0][0] + 60)
        self.assertEqual([out[5], out[6]], ["auto", out[0]])
        self.assertTrue(stored.startswith("| Item | []{.col-90} Note |\n| --- | --- |\n| i0 | words |"), stored[:80])


class StoredTests(unittest.TestCase):
    def test_a_width_mark_stays_in_one_table_block(self):
        text = "| []{.col-230} A | B |\n| --- | --- |\n| []{.bg-red} | 1 |"
        self.assertEqual(docs.split_markdown(text), [text])
        self.assertEqual(docs.block_kind(text), "table")


if __name__ == "__main__":
    unittest.main()
