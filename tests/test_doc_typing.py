"""Words being typed in a doc are never lost: its text and every field over it, right after the last letter, through a real
reload of the window, a closed window, another artifact and a press elsewhere. Leaving is never held up by a question."""

import json
import unittest

import _browser as B
from hermes_artifacts import docs, store
import test_doc_steps as steps
from test_doc_blocks import HELPERS, PIXEL

MD = "\n\n".join(["# Title", "Words", "```py\ncode\n```", "| cell | b |\n| --- | --- |\n| 1 | 2 |", "[linked](https://old.org)", "bare",
                  f"![alt]({PIXEL})", f"![pic]({PIXEL})", "{{select:Status=Open}}", "{{select:Size=S}}", "Person", "Drop",
                  "```latex\nsource\n```", "```csv\nname,b\n1,2\n```", '```chart\n{"type": "bar", "x": "a", "y": "b", "data": [{"a": "one", "b": 1}]}\n```'])
SELECTS = {"Status": ["Open", "Shut"], "Size": ["S", "L"]}
FIELDS = ["words", "code", "cell", "link", "newlink", "alt", "caption", "tab", "options", "option", "mention", "dropdown", "source", "data", "chart", "find"]
ON_LEAVE = ["words", "tab", "link", "caption", "options", "data", "find"]  # one of each kind
HELPERS_HERE = r"""
  const until = async e => { for (let t = 0; t < 10000; t += 50) { try { const v = await api.frame(e); if (v) return v } catch (_) {} await api.sleep(50) } throw new Error('never: ' + e) }
  const go = async () => { await api.go(URL_, 100); await until('document.querySelectorAll("#doc-page .doc-blk[data-block]").length > 14'); await api.sleep(500) }
  const chip = async (n, label) => { await api.clickIn(block(n) + '.querySelector(".chip")'); await api.sleep(250); await item(label) }
  const over = async (n, sel) => { await api.frame(block(n) + '.scrollIntoView({block: "center"})'); await api.clickIn(block(n) + '.querySelector("' + sel + '")'); await api.sleep(250) }
  const insert = async (n, words) => { await caretAt(n); await api.type(' '); await api.type('@'); await api.sleep(250); await api.type(words); await api.sleep(250); await key('Enter', 13); await until('document.querySelector(".doc-dlg-in")') }
  const OPEN = {
    words: () => caretAt(1), code: async () => { await api.clickIn(block(2) + '.querySelector("pre code")'); await key('End', 35) }, cell: async () => { await api.clickIn(block(3) + '.querySelector("th")'); await key('End', 35) },
    link: async () => { await caretAt(4); await key('ArrowLeft', 37); await letter('k', 2) }, newlink: async () => { await caretAt(5, false); await key('End', 35, 8); await letter('k', 2) },
    alt: async () => { await menuOf(6); await item('Description') }, caption: async () => { await menuOf(7); await item('Caption') },
    tab: async () => { await api.clickIn('document.querySelector(".doc-railtab.is-on .kit-btn:last-child")'); await item('Rename tab') },
    options: () => chip(8, 'Edit options…'), option: () => chip(9, 'Add option'), mention: () => insert(10, 'Someone'), dropdown: () => insert(11, 'Dropdown'),
    source: async () => { await over(12, '.w-src'); await api.frame('document.activeElement.select()') }, data: async () => { await over(13, '.w-edit'); await api.frame('document.activeElement.select()') }, chart: () => over(14, '.w-edit'),
    find: async () => { await caretAt(1); await letter('h', 2) }
  }
  const WORDS = { words: ' typed', code: ' typed', cell: ' typed', link: 'new.org/a', newlink: 'bare.org/b', options: 'Open, Typed' }
  const FIELD = { find: '.dc-find input' }
  const LEAVE = {
    reload: () => api.top('location.reload()'), deaf: async () => { await api.top('port.onmessage = null; location.reload()'); await api.sleep(700) }, close: () => api.go('about:blank', 0), switch: () => api.top('document.getElementById("f").remove()'),
    elsewhere: async () => { for (let n = 0; n < 2; n++) await api.clickIn(block(0) + '.querySelector("h1")'); await api.sleep(900) } // twice: a dropdown's name asks for its options
  }
"""


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class TypedWordsStay(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.host = B.Host()
        cls.addClassCleanup(cls.host.close)

    def publish(self):
        aid = store.publish(title="Typing", type="doc", files={"doc.md": MD})["id"]
        docs.apply(aid, [{"op": "set_select", "name": name, "options": options} for name, options in SELECTS.items()], by="user")
        return aid

    def stay(self, way, names, wait=0):
        aid = self.publish()
        r = B.drive(f"const URL_ = {json.dumps(self.host.url(aid, lang='en'))}, WAY = '{way}', WAIT = {wait}, NAMES = {json.dumps(names)}\n" + steps.HELPERS + HELPERS + HELPERS_HERE + r"""
          await api.size(1200, 800)
          const kept = {}
          for (const name of NAMES) {
            await go()
            try {
              await OPEN[name](); await api.sleep(150)
              await api.type(WORDS[name] || 'Typed ' + name)
              if (name === 'find') { await api.frame('document.querySelectorAll(".dc-find input")[1].focus()'); await api.type('Typed new') }
              await api.sleep(WAIT)
            } catch (e) { throw new Error(name + ': ' + e.message) }
            await LEAVE[WAY](); await api.sleep(500)
            if (FIELD[name] && WAY !== 'elsewhere') { await go(); await OPEN[name](); await api.sleep(200); kept[name] = await api.frame('[...document.querySelectorAll("' + FIELD[name] + '")].map(f => f.value).join("|")') }
          }
          return kept""")
        self.assertIsNone(r.get("err"), r)
        self.assertEqual(r["logs"], [])
        state = docs.read(aid)
        text = "\n\n".join(b["md"] for b in state["blocks"])
        wanted = {"words": "Words typed", "code": "code typed", "cell": "| cell typed |", "link": "[linked](https://new.org/a)", "newlink": "[bare](https://bare.org/b)",
                  "alt": "![Typed alt](", "caption": '"Typed caption"', "option": "{{select:Size=Typed option}}", "mention": "{{@Typed mention}}",
                  "dropdown": "{{select:Typed dropdown=", "source": "```latex\nTyped source", "data": "```csv\nTyped data,b", "chart": '"title": "Typed chart"'}
        got = {name: words in text for name, words in wanted.items() if name in names}
        if "tab" in names:
            got["tab"] = state["tabs"][0]["title"] == "Typed tab"
        if "options" in names:
            got["options"] = docs.load(aid)["selects"]["Status"] == ["Open", "Typed"]
        if "find" in names:
            got["find"] = r["out"]["find"] == "Typed find|Typed new"
        self.assertEqual([name for name in got if not got[name]], [], [r["out"], text])

    def test_a_reload_right_after_the_last_letter(self):
        self.stay("reload", FIELDS)

    def test_a_window_gone_before_it_heard_the_last_message(self):
        # only what the host was told while the person typed counts
        self.stay("deaf", [name for name in FIELDS if name != "find"], 400)

    def test_a_value_tried_out_changes_nothing_until_the_field_is_left(self):
        # what the host is told of a field being typed in is only worked out: the page, its fields and its undo stay as they were
        aid = self.publish()
        before = docs.read(aid)["blocks"]
        names = [name for name in FIELDS if name not in ("words", "code", "cell", "find")]
        r = B.drive(f"const URL_ = {json.dumps(self.host.url(aid, lang='en'))}, NAMES = {json.dumps(names)}\n" + steps.HELPERS + HELPERS + HELPERS_HERE + r"""
          await api.size(1200, 800); await go(); await caretAt(1); await api.type(' one'); await api.sleep(1200) // the one step there is to undo
          const changed = [], held = [], page = () => api.frame('(() => { const c = document.getElementById("doc-page").cloneNode(true); c.querySelectorAll("textarea").forEach(t => t.removeAttribute("style")); return c.innerHTML + document.getElementById("doc-toc").textContent + document.activeElement.className })()')
          await api.top('window.HELDS = []; const heard = port.onmessage; port.onmessage = ev => { if (JSON.stringify(ev.data).includes("batch")) HELDS.push(ev.data); return heard(ev) }')
          for (const name of NAMES) {
            await OPEN[name](); await api.sleep(1000); const was = await page(); await api.top('HELDS.length = 0')
            await api.type(WORDS[name] || 'Typed'); await api.sleep(500)
            if (await page() !== was) changed.push(name)
            if (await api.top('HELDS.length')) held.push(name)
            if (/source|data|chart/.test(name)) { await api.frame('document.activeElement.value = document.activeElement.defaultValue'); if (name === 'source') await api.frame('document.activeElement.value = "source"') }
            await key('Escape', 27); await api.sleep(300)
          }
          return { changed, missed: NAMES.filter(name => !held.includes(name)) }""")
        self.assertEqual((r.get("err"), r["logs"], r.get("out")), (None, [], {"changed": [], "missed": []}))
        after = [b["md"] for b in docs.read(aid)["blocks"]]
        self.assertEqual([md for md in after if "Typed" in md or "new.org" in md or "bare.org" in md], [])
        self.assertEqual(len(after), len(before))

    def test_a_reload_a_moment_later(self):
        self.stay("reload", ON_LEAVE, 300)
        self.stay("reload", ON_LEAVE, 900)

    def test_a_closed_window(self):
        self.stay("close", ON_LEAVE)

    def test_another_artifact(self):
        self.stay("switch", FIELDS)

    def test_a_press_elsewhere(self):
        self.stay("elsewhere", ["words", "code", "cell", "link", "newlink", "alt", "caption", "tab", "options", "option", "mention", "dropdown"])

    def test_nothing_typed_changes_nothing_and_nothing_is_asked(self):
        aid = self.publish()
        before = docs.read(aid)["blocks"]
        r = B.drive(f"const URL_ = {json.dumps(self.host.url(aid, lang='en'))}\n" + steps.HELPERS + HELPERS + HELPERS_HERE + r"""
          await api.size(1200, 800)
          for (const name of ['link', 'alt', 'tab', 'options', 'dropdown', 'source', 'data', 'chart']) { await go(); if (name !== 'dropdown') await OPEN[name](); await api.sleep(150); await LEAVE.reload(); await api.sleep(400) }
          await go(); await caretAt(1); await api.type(' last')
          return api.frame('window.dispatchEvent(new Event("beforeunload", { cancelable: true }))')""")
        self.assertEqual((r.get("err"), r.get("out")), (None, True))
        after = docs.read(aid)
        self.assertEqual([b["md"] for b in after["blocks"]], [b["md"].replace("Words", "Words last") for b in before])


if __name__ == "__main__":
    unittest.main()
