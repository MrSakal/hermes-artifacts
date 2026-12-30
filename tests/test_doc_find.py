"""Find and replace in a doc page (types/doc/find.js on the kit's bar): words read across their marks, one step for all of
them, other tabs, and what is found but never rewritten."""

import json
import unittest

import _browser as B
from hermes_artifacts import docs, store
import test_doc_steps as steps
from test_doc_blocks import HELPERS

FIND = r"""
const fill = async (n, text) => { await api.frame(`(() => { const i = document.querySelectorAll('.dc-find input')[${n}]; i.focus(); i.select() })()`); await api.type(text); await api.sleep(200) }
const count = () => api.frame('document.querySelector(".dc-findn").textContent')
const press = async words => { await api.clickIn(`[...document.querySelectorAll('.dc-find button')].find(b => b.textContent === ${JSON.stringify(words)})`); await api.sleep(500) }
const marked = () => api.frame('[...CSS.highlights.get("doc-find-cur")].map(String).concat([...CSS.highlights.get("doc-find")].map(String))')
"""
MD = "# Plan\n\nThe plan is a **pl**an, planned by {{@plan}}\n\n- plan\n- an other\n\n| plan | b |\n| --- | --- |\n| [plan](https://a.hu/plan) | 2 |\n\n```csv\nplan,b\n1,2\n```"


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class FindTests(unittest.TestCase):
    setUpClass = steps.PageUndoTests.__dict__["setUpClass"]
    tearDownClass = steps.PageUndoTests.__dict__["tearDownClass"]

    def page(self, body, md=MD, setup=None):
        return steps.PageUndoTests.run_page(self, HELPERS + FIND + "const out = []\n" + body + "\nawait saved(); return out", md=md, setup=setup)

    def test_words_are_found_across_marks_and_replaced_in_one_step(self):
        stored, out, _ = self.page("""
          await caretAt(1, false); await letter('h', 2); await fill(0, 'plan'); out.push(await count()); await fill(1, 'idea')
          await press('Replace'); await press('Replace all'); await saved(); out.push(await texts(), await said() + await toast(), await count())
          await key('Escape', 27); await undo(); await saved(); out.push(await texts()); await undo()""")
        self.assertRegex(out[0], r"^2/9 · 2 can't be replaced$")  # from the caret's block on
        self.assertEqual(out[1], ["idea", "The idea is a idea, ideaned by @plan", "idea an other", "idea b idea 2", out[1][4]])
        self.assertIn("Replaced 6", out[2])
        self.assertEqual(out[4][:2], ["Plan", "The idea is a plan, planned by @plan"])
        self.assertEqual(stored, docs.split_markdown(MD))

    def test_case_a_closed_section_and_the_caret_back(self):
        stored, out, _ = self.page("""
          await caretAt(1); await key('ArrowLeft', 37); await caretAt(2); await key('Enter', 13, 3); await caretAt(1); await key('ArrowLeft', 37)
          await letter('f', 2); await fill(0, 'In'); out.push(await count()); await api.clickIn('document.querySelector(".dc-find [aria-pressed]")'); await api.sleep(200); out.push(await count(), await marked(), await shown())
          await key('Escape', 27); await api.type('X')""", "# T\n\nin\n\n## Part\n\nInside")
        self.assertEqual(out, ["1/2", "1/1", ["In"], ["T", "in", "Part", "Inside"]])
        self.assertEqual(stored[1], "iXn")

    def test_all_tabs_as_the_server_has_them_now(self):
        aid = store.publish(title="Tabs", type="doc", files={"doc.md": "x", "doc.json": {"tabs": [{"title": "One", "markdown": "Alpha word"}, {"title": "Two", "markdown": "old"}]}})["id"]
        two = docs.read(aid)["tabs"][1]["id"]

        def hermes():
            state = docs.read(aid, two)
            docs.apply(aid, [{"op": "replace", "block": state["blocks"][0]["id"], "md": "a new word"}], by="hermes", tab=two, base_rev=state["rev"])
            return {"ok": True}
        self.host.hooks["hermes"] = hermes
        r = B.drive(f"await api.size(1200, 800); await api.go({json.dumps(self.host.url(aid, lang='en'))}, 800); {steps.READY}await api.sleep(700)\n{steps.HELPERS}{HELPERS}{FIND}" + """
          const out = []
          await api.top('fetch("/hook/hermes").then(r => r.json())'); await caretAt(0); await letter('h', 2); await fill(0, 'word'); await fill(1, 'term'); out.push(await count())
          await api.clickIn('document.querySelector(".dc-find [title=\\'Search in\\']")'); await api.sleep(200); await item('This tab'); out.push(await count())
          await api.clickIn('document.querySelector(".dc-find [title=\\'Search in\\']")'); await api.sleep(200); await item('All tabs')
          await press('Replace all'); await saved(); out.push(await count()); await key('Escape', 27); return out""")
        self.assertIsNone(r.get("err"), r)
        self.assertEqual(r["out"], ["1/2", "1/1", "0/0"])
        self.assertEqual([docs.read(aid)["blocks"][0]["md"], docs.read(aid, two)["blocks"][0]["md"]], ["Alpha term", "a new term"])


if __name__ == "__main__":
    unittest.main()
