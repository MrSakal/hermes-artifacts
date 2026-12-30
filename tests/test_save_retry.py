"""A save that fails is sent again by itself (types/_kit/saves.js), with a growing wait: "Not saved" and Save stay meanwhile,
the person types on, and the words are stored once. What the server refused is not sent again."""

import json
import unittest

import _browser as B
from hermes_artifacts import store

SLIDE = '<section id="one"><p style="position:absolute;left:200px;top:200px;width:1400px;font-size:60px">First</p></section>'
# window.send of the test host fails the saves `failing` has an answer for; window.__saves: [when, its words]
STEPS = """
  await api.top(`(() => { const real = send, failing = FAILING; window.__saves = []; window.send = (op, a) => {
    if (op !== "save") return real(op, a)
    window.__saves.push([Math.round(performance.now()), JSON.stringify(a.files)]); const why = failing.shift()
    return why ? Promise.reject(new Error(why)) : real(op, a) } })()`)
  const at = await api.frame('(b => [b.left + 20, b.top + b.height / 2])(document.querySelector(".sl-clip p").getBoundingClientRect())')
  await api.mouse(at[0], at[1], 2); await api.sleep(300); await api.key("End", "End", 35); await api.type(" typed")
  const saves = () => api.top('window.__saves.length'), sent = async n => { for (let i = 0; i < 150 && await saves() < n; i++) await api.sleep(100) }
  const answered = async () => { for (let i = 0; i < 100 && !/^(Saved|Elmentve)$/.test((await state())[0]); i++) await api.sleep(100) }
  const state = () => api.frame('[document.querySelector(".sl-status").textContent, !document.querySelector(".sl-save").hidden]')
"""


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class SaveRetry(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.host = B.Host()
        cls.addClassCleanup(cls.host.close)

    def drive(self, failing, body):
        self.aid = store.publish(title="Deck", type="slides", files={"deck.json": {"title": "Deck", "order": ["one"]}, "slides/one.html": SLIDE})["id"]
        r = B.drive(f"await api.size(1280, 800); await api.go({json.dumps(self.host.url(self.aid))}, 2000);" + STEPS.replace("FAILING", json.dumps(failing)) + body)
        self.assertIsNone(r.get("err"), r)
        return r["out"], [(store.version_dir(self.aid, v["n"]) / "slides" / "one.html").read_text("utf-8") for v in store.get_meta(self.aid)["versions"]]

    def test_three_failures_then_the_words_are_saved_once(self):
        out, versions = self.drive(["503: busy", "Failed to fetch", "503: busy"], """
          await sent(1); await api.sleep(300); const seen = [await state()]
          await sent(2); await api.sleep(300); seen.push(await state()); await sent(4); await answered()
          const then = await state(), typing = await api.frame('!!document.querySelector(".sl-clip [contenteditable=true]")')
          await api.sleep(9000); return { seen, then, typing, saves: await api.top('window.__saves'), shown: await api.frame('document.querySelector(".sl-clip p").textContent') }""")
        for words, button in out["seen"]:
            self.assertRegex(words, "^(Not saved|Nincs mentve)$")
            self.assertTrue(button)
        self.assertRegex(out["then"][0], "^(Saved|Elmentve)$")
        self.assertEqual((out["then"][1], out["typing"], out["shown"], len(out["saves"])), (False, True, "First typed", 4), out)
        times = [when for when, _ in out["saves"]]
        waits = [b - a for a, b in zip(times, times[1:])]
        self.assertTrue(waits[0] >= 1400 and waits[1] > 1.5 * waits[0] and waits[2] > 1.5 * waits[1], waits)
        self.assertEqual((len(versions), sum("First typed" in html for html in versions)), (2, 1))

    def test_more_than_the_window_can_keep_is_said_before_it_is_left(self):
        out, _ = self.drive(["503: busy"] * 9, """
          await api.frame('document.execCommand("insertText", false, "word ".repeat(110000))'); await sent(2); await api.sleep(1500)
          return await api.top('JSON.stringify(window.__ops.filter(o => o.op === "notify").map(o => o.args))')""")
        self.assertRegex(out, "Too much to keep if you leave now|Túl sok ahhoz")

    def test_a_long_text_pasted_on_the_slide_is_kept_whole(self):
        _, versions = self.drive([], """
          await sent(1); await answered(); await api.key("Escape", "Escape", 27); await api.key("Escape", "Escape", 27); await api.sleep(300)
          await api.frame(`(() => { const data = new DataTransfer(); data.setData("text/plain", "word ".repeat(1000) + "end"); (document.activeElement || document.body).dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true })) })()`)
          await sent(2); await api.sleep(1500); await answered(); return 1""")
        self.assertIn("word " * 1000 + "end", versions[-1])

    def test_a_refusal_is_not_repeated_and_the_next_edit_is_sent(self):
        out, versions = self.drive(["Error invoking remote method 'hermes:api': Error: 400: can't save this here"], """
          await sent(1); await api.sleep(5000); const alone = await saves(), held = await state()
          await api.type(" on"); await sent(2); await answered(); return { alone, held, then: await state() }""")
        self.assertEqual((out["alone"], out["held"][1], out["then"][1]), (1, True, False), out)
        self.assertIn("First typed on", versions[-1])


if __name__ == "__main__":
    unittest.main()
