"""Words being typed in the slide editor are never lost: a slide's texts, its notes and every field of the page, right after
the last letter, through a real reload of the window, a closed window, another artifact and a press elsewhere."""

import base64
import json
import time
import unittest
from unittest import mock

import _browser as B
from hermes_artifacts import store
from test_slides_edit import DO, PNG, READY, TABLE

SLIDES = {
    "one": '<section id="one" data-section="Part"><p id="note" style="position:absolute;left:200px;top:120px;width:700px;margin:0;font-size:60px">Words</p>'
           '<p id="linked" style="position:absolute;left:200px;top:720px;width:700px;margin:0;font-size:60px"><a href="https://old.org">linked</a></p>'
           '<p id="bare" style="position:absolute;left:200px;top:860px;width:700px;margin:0;font-size:60px">bare</p>'
           '<div id="pad" data-shape="rect" style="position:absolute;left:1300px;top:600px;width:300px;height:200px;background:#2563eb"></div>'
           '<img id="pic" alt="old" src="img/a.png" style="position:absolute;left:1300px;top:100px;width:300px;height:300px">' + TABLE + "</section>",
    "two": '<section id="two"><p style="position:absolute;left:200px;top:200px;margin:0;font-size:60px">Second</p></section>'}
FIELDS = ["words", "cell", "notes", "gridnotes", "shownotes", "section", "alt", "number", "color", "link", "newlink", "scale", "find"]
ON_LEAVE = ["words", "notes", "section", "number", "link", "find"]  # one of each kind
HELPERS = r"""
  const until = async e => { for (let t = 0; t < 10000; t += 50) { try { const v = await api.frame(e); if (v) return v } catch (_) {} await api.sleep(50) } throw new Error('never: ' + e) }
  const one = id => 'document.querySelector(".sl-clip #' + id + '")'
  const pick = async (id, times, dx = 20, dy = 20) => { const p = await api.frame('(() => { const b = ' + one(id) + '.getBoundingClientRect(); return [b.left + ' + dx + ', b.top + ' + dy + '] })()'); await api.mouse(p[0], p[1], times || 1); await api.sleep(300) }
  const intoField = async js => { await until(js); await api.frame('(f => { f.focus(); f.select() })(' + js + ')'); await api.sleep(100) }
  const linkOf = async id => { await pick(id); await click('["Link"]'); await until('document.querySelector(".dc-linkfield input")'); await api.frame('document.querySelector(".dc-linkfield input").select()') }
  const props = async id => { await pick(id); if (await api.frame('document.getElementById("sl-props").hidden')) await click('["Properties"]') }
  const OPEN = {
    words: async () => { await pick('note', 2); await api.key('End', 'End', 35) }, cell: () => pick('grid', 2),
    notes: async () => { await click(VIEW); await item('/Speaker notes/'); await until('document.querySelector("textarea.sl-notes-ta") === document.activeElement') },
    gridnotes: async () => { if (await api.frame('document.getElementById("sl-notes").hidden')) { await click(VIEW); await item('/Speaker notes/') } await click(VIEW); await item('/^Grid/'); await intoField('document.querySelectorAll("textarea.sl-gnote")[1]') },
    shownotes: async () => { await click('["Ways to present"]'); await item('/Presenter view/'); await click('["Notes"]'); await click('["Edit notes"]'); await until('document.activeElement.matches("textarea.sl-pnotes")') },
    section: () => intoField('document.querySelector("#sl-rail input.sl-sec")'),
    alt: async () => { await props('pic'); await intoField(cardRow(['Alt text']) + '.querySelector("input")') },
    number: async () => { await props('pad'); await intoField(cardRow(['Width']) + '.querySelector("input")') },
    color: async () => { await pick('pad'); await click('["Fill"]'); await api.clickIn('[...document.querySelectorAll(".dc-pop [role=tab]")].find(b => b.textContent === "Custom")'); await intoField('[...document.querySelectorAll(".dc-pop input[type=text], .dc-pop input:not([type])")][0]') },
    link: () => linkOf('linked'), newlink: () => linkOf('bare'),
    scale: async () => { await pick('pad'); await api.key('k', 'KeyK', 75); await intoField('document.querySelector(".dc-pop input")') },
    columns: async () => { await props('grid'); await intoField(cardRow(['Columns']) + '.querySelector("input")') },
    colwidth: async () => { await props('grid'); await intoField(cardRow(['Column widths']) + '.querySelector("input")') },
    opacity: async () => { await props('pad'); await intoField(cardRow(['Opacity']) + '.querySelector("input")') },
    wordslink: async () => { await pick('bare', 2); await click('["Link"]'); await until('document.querySelector(".dc-linkfield input")') },
    find: async () => { await pick('note'); await api.key('h', 'KeyH', 72, 2); await api.sleep(200) }
  }
  const WORDS = { words: ' typed', number: '444', color: '#123456', link: 'new.org/a', newlink: 'bare.org/b', scale: '50%', columns: '5', colwidth: '40', opacity: '50', wordslink: 'words.org/c' }
  for (const name of ['notes', 'gridnotes', 'shownotes', 'section']) WORDS[name] = 'long '.repeat(1000) + 'Typed ' + name // neither has a limit of its own
  const FIELD = { find: '.dc-find input' }
  const LEAVE = {
    reload: () => api.top('location.reload()'), deaf: () => api.top('port.onmessage = null; location.reload()'), close: () => api.go('about:blank', 0), switch: () => api.top('document.getElementById("f").remove()'),
    escape: async () => { await api.key('Escape', 'Escape', 27); await api.sleep(1800) },
    elsewhere: async () => { await pick('note', 1, 20, -60); await api.sleep(900) }
  }
  const go = async () => { await api.go(URL_, 100); await until('document.querySelector(".sl-clip #note")'); await api.sleep(900); await api.frame(BUTTONS) }
"""


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class TypedWordsStay(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.host = B.Host()
        cls.addClassCleanup(cls.host.close)

    def stay(self, way, names, wait=0):
        """One deck for each field: what the page saved of it is read from its own versions."""
        lost, buttons = [], DO[DO.index("(") + 1:DO.index(")\nconst VIEW")]
        decks = {name: store.publish(title="Typing", type="slides", files={"deck.json": {"title": "Typing", "order": list(SLIDES)}, "img/a.png": base64.b64decode(PNG),
                                                                          **{f"slides/{slide}.html": html for slide, html in SLIDES.items()}})["id"] for name in names}
        urls = {name: self.host.url(aid, lang="en") for name, aid in decks.items()}
        r = B.drive(f"let URL_; const BUTTONS = {buttons}, URLS = {json.dumps(urls)}, WAY = '{way}', WAIT = {wait}\n" + DO[DO.index("\nconst VIEW"):] + HELPERS + r"""
          await api.size(1280, 800)
          const kept = {}, broken = []
          for (const name of Object.keys(URLS)) {
            URL_ = URLS[name]; await go()
            try {
              await OPEN[name](); await api.sleep(150); await api.type(WORDS[name] || 'Typed ' + name)
              if (name === 'find') { await api.frame('document.querySelectorAll(".dc-find input")[1].focus()'); await api.type('Typed new') }
              await api.sleep(WAIT)
            } catch (e) { broken.push(name + ': ' + e.message.slice(0, 300)); continue }
            await LEAVE[WAY](); await api.sleep(400)
            if (FIELD[name]) { if (WAY !== 'elsewhere') { await go(); await OPEN[name]() } await api.sleep(200); kept[name] = await api.frame('[...document.querySelectorAll("' + FIELD[name] + '")].map(f => f.value).join("|")') }
          }
          return Object.assign(kept, { broken })""")
        self.assertIsNone(r.get("err"), r)
        self.assertEqual((r["logs"], r["out"]["broken"]), ([], []))
        wanted = {"words": "Words typed", "cell": "Typed cell", "notes": "Typed notes</aside>", "gridnotes": "Typed gridnotes</aside>", "shownotes": "Typed shownotes</aside>",
                  "section": 'data-section="' + "long " * 1000 + 'Typed section"', "alt": 'alt="Typed alt"', "number": "width: 444px", "color": "rgb(18, 52, 86)", "link": 'href="https://new.org/a"',
                  "newlink": 'href="https://bare.org/b"', "scale": "width: 150px", "colwidth": "width: 40%", "opacity": "opacity: 0.5", "wordslink": 'href="https://words.org/c"'}
        for name, aid in decks.items():
            if name == "find":
                held = r["out"][name] == "Typed find|Typed new"
            else:
                last = store.get_meta(aid)["versions"][-1]["n"]
                texts = [store.read_file(aid, f"slides/{slide}.html", last).decode("utf-8") for slide in SLIDES]
                held = texts[0].count("</th>") == 5 if name == "columns" else any(wanted[name] in text for text in texts)
            if not held:
                lost.append(name)
        self.assertEqual(lost, [], r["out"])

    def test_a_reload_right_after_the_last_letter(self):
        self.stay("reload", FIELDS)

    def test_a_window_gone_before_it_heard_the_last_message(self):
        # only what the host was told while the person typed counts
        self.stay("deaf", [name for name in FIELDS if name != "find"] + ["columns", "colwidth", "opacity", "wordslink"], 400)

    def test_a_value_tried_out_changes_nothing_until_the_field_is_left(self):
        # what the host is told of a field being typed in is worked out on the slide itself: nothing of it stays, not even an undo step
        buttons = DO[DO.index("(") + 1:DO.index(")\nconst VIEW")]
        aid = store.publish(title="Typing", type="slides", files={"deck.json": {"title": "Typing", "order": ["one"]}, "img/a.png": base64.b64decode(PNG), "slides/one.html": SLIDES["one"]})["id"]
        r = B.drive(f"const URL_ = {json.dumps(self.host.url(aid, lang='en'))}, BUTTONS = {buttons}\n" + DO[DO.index("\nconst VIEW"):] + HELPERS + r"""
          await api.size(1280, 800); await go()
          const slide = () => api.frame('document.querySelector(".sl-clip section").outerHTML'), changed = [], held = []
          const start = await slide(); await pick('pad'); await api.key('ArrowRight', 'ArrowRight', 39); await api.sleep(300); const nudged = await slide() // the one step there is to undo
          await api.top('window.HELDS = []; const heard = port.onmessage; port.onmessage = ev => { if (JSON.stringify(ev.data).includes("slides/one.html")) HELDS.push(ev.data.op || ev.data.event); return heard(ev) }')
          for (const name of ['section', 'number', 'scale', 'columns', 'colwidth', 'opacity', 'alt', 'newlink', 'wordslink']) {
            await OPEN[name](); await api.sleep(200)
            await api.frame('window.WAS = document.activeElement'); const before = await slide()
            await api.type(name === 'section' ? 'New' : WORDS[name] || 'Typed'); await api.sleep(500)
            if (await slide() !== before || !await api.frame('WAS === document.activeElement')) changed.push(name)
            if (await api.top('HELDS.splice(0).length')) held.push(name)
            await api.key('a', 'KeyA', 65, 2); await api.key('z', 'KeyZ', 90, 2); // the field's own undo still works
            if (await api.frame('WAS.value !== WAS.defaultValue')) changed.push(name + ' field undo')
            await api.key('Escape', 'Escape', 27); await api.sleep(200); await api.key('Escape', 'Escape', 27); await api.sleep(300)
          }
          await pick('note', 1, 20, -60); await api.key('z', 'KeyZ', 90, 2); await api.sleep(400)
          const undone = await slide()
          return { changed, held: held.length, undone: nudged !== start && undone === start }""")
        self.assertIsNone(r.get("err"), r)
        self.assertEqual((r["logs"], r["out"]), ([], {"changed": [], "held": 9, "undone": True}))

    def test_a_character_typed_with_altgr_is_no_command(self):
        # Chrome on Windows says AltGraph alone, elsewhere it comes with Ctrl and Alt
        buttons = DO[DO.index("(") + 1:DO.index(")\nconst VIEW")]
        aid = store.publish(title="Keys", type="slides", files={"deck.json": {"title": "Keys", "order": ["one", "two"]}, "img/a.png": base64.b64decode(PNG),
                                                              **{f"slides/{slide}.html": html for slide, html in SLIDES.items()}})["id"]
        r = B.drive(f"const URL_ = {json.dumps(self.host.url(aid, lang='en'))}, BUTTONS = {buttons}\n" + DO[DO.index("\nconst VIEW"):] + HELPERS + r"""
          await api.size(1280, 800); await go(); await pick('pad')
          const press = (key, code, how) => api.frame('(() => { const e = new KeyboardEvent("keydown", ' + JSON.stringify({ key, code, bubbles: true, cancelable: true, ...how }) + '); (document.activeElement || document.body).dispatchEvent(e); return e.defaultPrevented })()')
          const state = () => api.frame('document.querySelector(".sl-clip section").outerHTML + !!document.querySelector(".dc-pop, .kit-menu") + document.body.className + document.getElementById("sl-props").hidden')
          const was = await state(), did = []
          for (const form of [{}, { ctrlKey: true, altKey: true }]) for (const letter of 'ACDGKLORTVX') {
            const taken = await press('\u0111', 'Key' + letter, { ...form, modifierAltGraph: true }); await api.sleep(60)
            if (taken || await state() !== was) { did.push(letter + (form.ctrlKey ? ' with Ctrl+Alt' : '')); await go(); await pick('pad') }
          }
          const brackets = []
          for (const form of [{}, { ctrlKey: true, altKey: true }]) { await press(']', 'KeyG', { ...form, modifierAltGraph: true }); await api.sleep(200); brackets.push(await state() !== was); await go(); await pick('pad') }
          const plain = await press('d', 'KeyD', {}); await api.sleep(200)
          return { did, brackets, plain: plain && await state() !== was }""")
        self.assertEqual((r.get("err"), r["logs"], r.get("out")), (None, [], {"did": [], "brackets": [True, True], "plain": True}))

    def test_a_reload_a_moment_later(self):
        self.stay("reload", ON_LEAVE, 300)
        self.stay("reload", ON_LEAVE, 900)

    def test_words_typed_while_a_save_is_on_its_way(self):
        # typed, saved after the pause (the answer takes 2 s), typed on and the window loaded again before it comes
        aid = store.publish(title="Typing", type="slides", files={"deck.json": {"title": "Typing", "order": ["one"]}, "slides/one.html": '<section><p id="note">Words</p></section>'})["id"]
        handle = self.host.api.handle

        def slow(method, path, query, body):
            answer = handle(method, path, query, body)
            if (body or {}).get("op") == "save":
                time.sleep(2)
            return answer
        with mock.patch.object(self.host.api, "handle", slow):
            r = B.drive(f"const URL_ = {json.dumps(self.host.url(aid, lang='en'))}, BUTTONS = '0'\n" + HELPERS + """
              await api.size(1280, 800); await go(); await OPEN.words(); await api.type(' first'); await api.sleep(1900)
              const sent = await api.top('window.__ops.filter(o => o.op === "save").length'); await api.type(' second'); await api.top('location.reload()'); await api.sleep(3000); return sent""")
        self.assertEqual((r.get("err"), r["out"]), (None, 1), r)
        self.assertIn("Words first second", store.read_file(aid, "slides/one.html").decode("utf-8"))

    def test_escape_drops_a_link_and_a_scale(self):
        self.assertRaisesRegex(AssertionError, r"\['link', 'scale'\] != \[\]", self.stay, "escape", ["link", "scale"])

    def test_a_closed_window(self):
        self.stay("close", ON_LEAVE)

    def test_another_artifact(self):
        self.stay("switch", FIELDS)

    def test_a_press_elsewhere(self):
        self.stay("elsewhere", [name for name in FIELDS if name not in ("gridnotes", "shownotes")])  # no empty slide to press there


if __name__ == "__main__":
    unittest.main()
