"""Words being typed on a film's page are never lost: the words on the picture and every field of the page, right after the
last letter, through a real reload of the window, a closed window, another artifact and a press elsewhere."""

import json
import unittest

import _browser as B
from hermes_artifacts import store
import test_motion_edit as edit

FIELDS = ["line", "cardline", "item", "number", "seconds", "scene", "color", "find"]
ON_LEAVE = ["line", "cardline", "item", "number", "find"]  # one of each kind
HELPERS = r"""
  const until = async e => { for (let t = 0; t < 15000; t += 50) { try { const v = await api.frame(e); if (v) return v } catch (_) {} await api.sleep(50) } throw new Error('never: ' + e) }
  const go = async () => { await api.go(URL_, 100); await until('window.__motion && document.querySelector(".harbor-sub") && document.querySelector(".mo-seg")'); await api.sleep(1200) }
  const intoField = async js => { await until(js); await api.frame('(f => { f.focus(); f.select() })(' + js + ')'); await api.sleep(100) }
  const addText = async () => { await seek(5); await click(named('.mo-pill button', 'Text'), 300) }
  const cardField = label => 'document.querySelector(' + JSON.stringify('#mo-props input[aria-label="' + label + '"]') + ')'
  const itemField = async label => { await addText(); await api.type('Added'); await enter(); await saved(1); await props(); await intoField(cardField(label)) }
  const OPEN = {
    line: async () => { await seek(2.5); await on(q('.harbor-sub')); await on(q('.harbor-sub'), 2) },
    cardline: async () => { await props(); await click(q('.mo-seg')); await seek(2.5); await intoField(cardField('Words on screen 3')) },
    item: addText, number: () => itemField('Width'), seconds: () => itemField('Starts at'),
    scene: async () => { await click(q('.mo-seg .mo-more, .mo-more')); await option('Rename scene'); await until('document.activeElement.matches("#mo-props input")') },
    color: async () => { await itemField('Width'); await tool('Color'); await click(named('.dc-pop button', 'Custom')); await intoField('[...document.querySelectorAll(".dc-pop input")].find(f => /^#?[0-9a-f]{6}$/i.test(f.value))') },
    find: async () => { await api.frame('document.querySelector(".mo-tl").focus()'); await ctrl('h', 72) }
  }
  const WORDS = { number: '33', seconds: '6', color: '#123456' }
  const FIELD = { find: '.dc-find input' }
  const LEAVE = {
    reload: () => api.top('location.reload()'), close: () => api.go('about:blank', 0), switch: () => api.top('document.getElementById("f").remove()'),
    elsewhere: async () => { await api.clickIn('document.querySelector(".mo-time")'); await api.sleep(900) },
    picture: async () => { const b = await box(q('.harbor-sub, .mo-item')); await api.mouse(b[0] + 300, b[1] + 250); await api.sleep(900) }
  }
"""


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class TypedWordsStay(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.host = B.Host()
        cls.addClassCleanup(cls.host.close)

    def stay(self, way, names, wait=0):
        """One film for each field: what the page saved of it is read from its own records."""
        films = {name: store.publish(path=str(edit.EXAMPLE), title="Typing", type="motion")["id"] for name in names}
        urls = {name: self.host.url(aid, lang="en") for name, aid in films.items()}
        r = B.drive(f"let URL_; const URLS = {json.dumps(urls)}, WAY = '{way}', WAIT = {wait}, STAYS = {json.dumps(way in ('elsewhere', 'picture'))}\n" + edit.STEPS + HELPERS + r"""
          await api.size(1280, 860)
          const kept = {}, broken = []
          for (const name of Object.keys(URLS)) {
            URL_ = URLS[name]; await go()
            try {
              await OPEN[name](); await api.sleep(150); if (name === 'line') await api.frame('getSelection().selectAllChildren(document.activeElement)')
              await api.type(WORDS[name] || 'Typed ' + name)
              if (name === 'find') { await api.frame('document.querySelectorAll(".dc-find input")[1].focus()'); await api.type('Typed new') }
              await api.sleep(WAIT)
            } catch (e) { broken.push(name + ': ' + e.message.slice(0, 300)); continue }
            await LEAVE[WAY](); await api.sleep(400)
            if (FIELD[name]) { if (!STAYS) { await go(); await OPEN[name]() } await api.sleep(200); kept[name] = await api.frame('[...document.querySelectorAll("' + FIELD[name] + '")].map(f => f.value).join("|")') }
          }
          return Object.assign(kept, { broken })""")
        self.assertIsNone(r.get("err"), r)
        self.assertEqual((r["logs"], r["out"]["broken"]), ([], []))
        wanted = {"line": '"Typed line"', "cardline": '"Typed cardline"', "item": '"Typed item"', "number": '"w": 33', "seconds": '"start": 1.5', "scene": '"Typed scene"', "color": "#123456"}
        lost, records = [], {}
        for name, aid in films.items():
            if name == "find":
                held = r["out"][name] == "Typed find|Typed new"
            else:
                texts = [path.read_text(encoding="utf-8") for path in (store.version_dir(aid) / "modules").glob("*.json") if path.name != "scenes.json"]
                records[name] = [json.dumps(json.loads(text)) for text in texts]
                held = any(wanted[name] in text for text in records[name])
            if not held:
                lost.append(name)
        self.assertEqual(lost, [], [r["out"], {name: records.get(name) for name in lost}])

    def test_a_reload_right_after_the_last_letter(self):
        self.stay("reload", FIELDS)

    def test_a_reload_a_moment_later(self):
        self.stay("reload", ON_LEAVE, 300)
        self.stay("reload", ON_LEAVE, 900)

    def test_a_closed_window(self):
        self.stay("close", ON_LEAVE)

    def test_another_artifact(self):
        self.stay("switch", FIELDS)

    def test_a_press_elsewhere(self):
        self.stay("elsewhere", FIELDS)
        self.stay("picture", FIELDS)


if __name__ == "__main__":
    unittest.main()
