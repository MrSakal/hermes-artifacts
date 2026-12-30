"""What is typed on the 3D page is never lost: every text and number field through a reload soon after the typing, another
artifact, a click elsewhere and an edit by Hermes; typed with real key input in headless Chrome."""

import json
import time
import unittest
import unittest.mock

import _browser as B
from hermes_artifacts import store

MODEL = {"title": "Typing", "params": {"w": {"v": 1000, "min": 10, "max": 3000, "label": "Width"}},
         "parts": [{"id": "a", "kind": "box", "size": ["w", 500, 300], "name": "Plate"}, {"id": "b", "kind": "box", "size": [100, 100, 100], "at": [0, 0, 600]}],
         "dims": [{"from": [0, 0, 0], "to": [1000, 0, 0], "offset": 100}], "views": [{"id": "v1", "name": "Front", "cam": [0, -4000, 300], "target": [500, 0, 150]}]}
# field: what is typed in it, and where it is then: a path in model.json, or in what the page keeps of its state
FIELDS = {"name": ("Lemez", ["parts", 0, "name"], "Lemez"), "tag": ("skin", ["parts", 0, "tag"], "skin"), "number": ("w/2", ["parts", 0, "size", 1], "w/2"), "place": ("25", ["parts", 0, "at", 0], 25),
          "param": ("1234", ["params", "w", "v"], 1234), "view": ("Elev", ["views", 0, "name"], "Elev"), "dim": ("about 1 m", ["dims", 0, "text"], "about 1 m"),
          "json": ('{"half": ', ["state", "drafts", "a", "typed"], '{"half": '), "find": ("plate", ["state", "search"], "plate"), "cut": ("120", ["state", "view", "section", "at"], 120)}
# what is no value yet, or would build a wrong model: never handed over
UNFINISHED = {"number": ("w/", "w*q", "0", ""), "place": ("-", "12x", ""), "param": ("12x", ""), "view": ("",)}
SCRIPT = r"""
const wait = ms => api.sleep(ms), page = e => api.frame('(async () => { const M = __model, q = s => document.querySelector(s), all = s => [...document.querySelectorAll(s)]; ' + e + ' })()')
const until = async test => { for (let i = 0; i < 300; i++) { if (await api.frame(test).catch(() => false)) return true; await wait(50) } return false }
const ready = () => until('!!(window.__model && (__model.built() || !__model.state().glOK) && document.querySelector("#md-panel"))')
async function typeAndLeave({ url: URL_, name: NAME, typed: TYPED, pause: PAUSE, hook }) {
await api.go(URL_, 0); await ready(); await wait(500)
if (!await page('return M.state().glOK')) return null
const OPEN = {
  name: ['props', "[data-k=name]"], tag: ['props', "[data-k=tag]"], number: ['props', '[data-k="size1"]'], place: ['props', '[data-k="at0"]'], param: ['params', '[data-k="pn-w"]'], json: ['props', '[data-k=json]'],
  view: ['views', '.md-vname'], dim: ['views', '.dc-pop input'], find: ['props', '.md-find'], cut: ['props', '.md-dock input[type=text]'] }
const field = OPEN[NAME][1]
await page(`M.setSel(['a']); M.panel.show('${OPEN[NAME][0]}'); await new Promise(r => setTimeout(r, 200))`)
if (NAME === 'json') await page(`if (!q('[data-k=json]')) all('#md-panel button, #md-panel summary').find(b => b.textContent.trim().startsWith('Edit as JSON') || b.getAttribute('aria-label') === 'Edit as JSON').click()`)
if (NAME === 'view') await page(`all('[data-k^=view-]')[0].focus(); (document.activeElement).dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true, cancelable: true }))`)
if (NAME === 'dim') await page(`M.measuring.editDim(0, q('#md-panel'))`)
if (NAME === 'cut') await page(`M.sections.set([{ axis: 'z', at: 200 }]); if (!M.sections.isOpen()) M.sections.toggle()`)
await wait(300)
const at = await page(`const f = ${'q(' + JSON.stringify(field) + ')'}; if (!f) return null; f.scrollIntoView({ block: 'center' }); f.focus(); f.select(); return document.activeElement === f`)
if (!at) return 'no field for ' + NAME + ': ' + await page('return q("#md-panel").innerText.slice(0, 400)')
const inPage = () => page('return JSON.stringify([M.model(), M.state().dirty, document.activeElement.localName])'), was = await inPage()
if (WAY === 'held' && !TYPED) await api.key('Backspace', 'Backspace', 8)
if (WAY === 'redraw') { // the card drawn again and a whole new build shown, before the first letter and between two
  const again = async () => page(`const f = document.activeElement, was = [f.value, f.selectionStart, f.selectionEnd], build = M.built();
M.toggleHidden(['b']); M.panel.draw(); await new Promise(r => setTimeout(r, 30)); for (let i = 0; i < 200 && M.built() === build; i++) await new Promise(r => setTimeout(r, 25));
M.panel.draw(); await new Promise(r => setTimeout(r, 150)); const now = document.activeElement;
return [M.built() !== build, now === f && f.isConnected, JSON.stringify(was) === JSON.stringify([now.value, now.selectionStart, now.selectionEnd]), was, [now.localName, now.value, now.selectionStart, now.selectionEnd]]`)
  const before = await again(), half = Math.ceil(TYPED.length / 2)
  await api.type(TYPED.slice(0, half)); const between = await again(); await api.type(TYPED.slice(half))
  for (const seen of [before, between]) if (!seen[0] || !seen[1] || !seen[2]) return 'redrawn under the caret: ' + JSON.stringify([before, between])
} else await api.type(TYPED)
await wait(PAUSE)
if (WAY === 'held') return { was, now: await inPage(), shown: await page('return document.activeElement.value'), held: await api.top(`localStorage.getItem('unsent.${hook}')`) }
if (WAY === 'reload') { await api.top('location.reload()'); await wait(700); await ready() }
if (WAY === 'switch') { await api.top('document.getElementById("f").remove()'); await wait(500); await api.go(URL_, 0); await ready() }
if (WAY === 'click' || WAY === 'redraw') await api.mouse(420, 640)
if (WAY === 'hermes') { await api.top('fetch("/hook/' + hook + '").then(r => r.json())'); await api.top('__post("finish", {})'); await wait(900); await api.go(URL_, 0); await ready() }
await wait(WAY === 'click' || WAY === 'redraw' ? 2600 : 900)
// what the page keeps of its state comes back a moment after the model is drawn: later on a busy machine
const back = { json: 'state.drafts.a', find: 'state.search', cut: 'state.view.section' }[NAME]
if (back) await until(`(() => { const state = __model.pageState(); return !!(${back}) })()`)
return page('return { state: M.pageState() }')
}
await api.size(1300, 860)
const outs = []; for (const one of CASES) outs.push(await typeAndLeave(one)); return outs
"""


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class TypedOnTheModelPage(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.host = B.Host()
        cls.addClassCleanup(cls.host.close)

    def leave(self, way, pauses=(0,), names=tuple(FIELDS)):
        cases = []
        for name in names:
            for pause in pauses:
                aid = store.publish(type="model", title="Typing", files={"model.json": MODEL})["id"]
                self.host.hooks[aid] = lambda aid=aid: store.publish(aid=aid, base=True, files={"model.json": {**self.model_of(aid), "title": "By Hermes"}}) and {}
                cases.append({"aid": aid, "url": self.host.url(aid, lang="en"), "name": name, "typed": FIELDS[name][0], "pause": pause, "hook": aid})
        r = B.drive(f"const CASES = {json.dumps(cases)}, WAY = '{way}'\n" + SCRIPT, timeout=400)
        self.assertIsNone(r.get("err"), r)
        if r["out"][0] is None:
            self.skipTest("no WebGL in this Chrome")
        self.assertEqual(r["logs"], [])
        for case, out in zip(cases, r["out"]):
            with self.subTest(way=way, field=case["name"], pause=case["pause"]):
                self.assertIsInstance(out, dict, out)
                aid, (_, path, wanted), versions = case["aid"], FIELDS[case["name"]], [None]
                if way == "hermes":  # both changed model.json: the typed one is a version of its own, Hermes' stays the newest
                    self.assertEqual(self.model_of(aid)["title"], "By Hermes")
                    versions = [v["n"] for v in store.get_meta(aid)["versions"]]
                self.assertIn(wanted, [self.at(path, {**self.model_of(aid, n), "state": out["state"]}) for n in versions])

    def test_a_draft_of_a_part_that_hermes_changed_says_so(self):
        """Kept whole, shown with a warning once the part is another; Apply still puts it in, or it is dropped."""
        aid = store.publish(type="model", title="Typing", files={"model.json": MODEL})["id"]
        changed = {**MODEL, "parts": [{**MODEL["parts"][0], "size": ["w", 500, 999]}, MODEL["parts"][1]]}
        self.host.hooks[aid] = lambda: store.publish(aid=aid, base=True, files={"model.json": changed}) and {}
        script = f"const URL_ = {json.dumps(self.host.url(aid, lang='en'))}, HOOK = {json.dumps(aid)}\n" + SCRIPT.split("async function typeAndLeave")[0] + r"""
const open = async () => { await api.go(URL_, 0); await ready(); await wait(500); await page(`M.setSel(['a']); M.panel.show('props'); await new Promise(r => setTimeout(r, 200));
if (!q('[data-k=json]')) all('#md-panel button, #md-panel summary').find(b => b.textContent.trim().startsWith('Edit as JSON') || b.getAttribute('aria-label') === 'Edit as JSON').click(); await new Promise(r => setTimeout(r, 200))`) }
const type = text => page(`const f = q('[data-k=json]'); f.value = ${text}; f.dispatchEvent(new Event('input', { bubbles: true }))`)
const seen = () => page(`const shown = t => all('#md-panel .md-hint').some(n => !n.hidden && n.textContent.startsWith(t)); return { text: q('[data-k=json]').value, old: shown('This part has changed since'), long: shown('This text is too long'), drop: all('#md-panel button').some(b => b.textContent === 'Discard my text') }`)
await open()
if (!await page('return M.state().glOK')) return null
const mine = JSON.stringify({ id: 'a', kind: 'box', size: [1, 2, 3], name: 'M'.repeat(30000) })
await type(JSON.stringify(mine)); await wait(2200); await open()
const same = await seen()
await api.top('fetch("/hook/' + HOOK + '").then(r => r.json())'); await open()
const after = await seen()
await page(`all('#md-panel button').find(b => b.textContent === 'Discard my text').click(); await new Promise(r => setTimeout(r, 200))`)
const dropped = await seen()
await type(`'{' + ' '.repeat(100001)`)
return { mine, same, after, dropped, long: await seen(), kept: await page('return Object.keys(M.pageState().drafts)') }"""
        r = B.drive(script, timeout=120)
        self.assertIsNone(r.get("err"), r)
        out = r["out"]
        if out is None:
            self.skipTest("no WebGL in this Chrome")
        self.assertEqual(out["same"], {"text": out["mine"], "old": False, "long": False, "drop": False})
        self.assertEqual(out["after"], {"text": out["mine"], "old": True, "long": False, "drop": True})
        self.assertEqual(json.loads(out["dropped"]["text"])["size"], ["w", 500, 999])
        self.assertFalse(out["dropped"]["old"] or out["dropped"]["drop"])
        self.assertEqual((out["long"]["long"], out["kept"]), (True, []))

    def test_a_draft_comes_back_when_the_kept_state_is_slow(self):
        """The model opens without waiting for it, and must not write an empty state over it."""
        answer, asked = self.host.api.handle, []

        def slow(method, path, query, body, *more, **named):
            if b"storage.get" in (body if isinstance(body, bytes) else json.dumps(body).encode()):
                asked.append(path)
                if len(asked) == 2:  # the second opening's
                    time.sleep(2.5)
            return answer(method, path, query, body, *more, **named)
        with unittest.mock.patch.object(self.host.api, "handle", slow):
            self.leave("reload", names=["json"])
        self.assertGreaterEqual(len(asked), 2)

    def held(self, typed):
        """What the host holds for each (field, words) while the field is still in use: the model.json, or None."""
        cases = []
        for name, words in typed:
            aid = store.publish(type="model", title="Typing", files={"model.json": MODEL})["id"]
            cases.append({"aid": aid, "url": self.host.url(aid, lang="en"), "name": name, "typed": words, "pause": 700, "hook": aid})
        r = B.drive(f"const CASES = {json.dumps(cases)}, WAY = 'held'\n" + SCRIPT, timeout=400)
        self.assertIsNone(r.get("err"), r)
        if r["out"][0] is None:
            self.skipTest("no WebGL in this Chrome")
        found = []
        for (name, words), out in zip(typed, r["out"]):
            self.assertIsInstance(out, dict, out)
            self.assertEqual(out["shown"], words)
            self.assertEqual(out["was"], out["now"], (name, words))  # the page's own model is as it was
            found.append((name, words, json.loads(json.loads(out["held"])[0]["args"]["files"]["model.json"]) if out["held"] else None))
        return found

    def test_words_still_in_a_field_are_handed_to_the_host(self):
        for name, words, model in self.held([(name, FIELDS[name][0]) for name in FIELDS if FIELDS[name][1][0] != "state"]):
            wanted = json.loads(json.dumps(MODEL))
            _, path, value = FIELDS[name]
            place = wanted
            for step in path[:-1]:
                place = place.setdefault(step, [0, 0, 0]) if isinstance(place, dict) else place[step]
            place[path[-1]] = value
            with self.subTest(field=name):
                self.assertEqual(model, wanted)

    def test_an_unfinished_value_is_not_handed_over(self):
        for name, words, model in self.held([(name, words) for name in UNFINISHED for words in UNFINISHED[name]] + [("json", '{"half": ')]):
            with self.subTest(field=name, typed=words):
                self.assertIsNone(model)

    def at(self, path, found):
        for step in path:
            if found is None or (isinstance(step, str) and step not in found):
                return None
            found = found[step]
        return found

    def model_of(self, aid, version=None):
        return json.loads(store.read_file(aid, "model.json", version))

    def test_a_reload_at_once_and_a_little_later(self):
        self.leave("reload", (0, 300, 900))

    def test_another_artifact(self):
        self.leave("switch")

    def test_a_click_elsewhere(self):
        self.leave("click")

    def test_a_redraw_between_two_letters(self):
        self.leave("redraw")

    def test_an_edit_by_hermes(self):
        self.leave("hermes", names=[name for name in FIELDS if name != "cut"])  # a cut is of the view: the host hands it to the next version (hermes.hot)


if __name__ == "__main__":
    unittest.main()
