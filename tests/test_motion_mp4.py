"""MP4 of a film in Hermes Desktop: the page's frame (a data: URL) has no encoders, so its pictures and sound are encoded in the
host's window (plugin.js, mp4.*). The whole viewer in headless Chrome; the film's page is agent code, so what the host takes is
checked here too. Skipped without Chrome or node."""

import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import _browser as B  # noqa: E402
import _dom as D  # noqa: E402
from hermes_artifacts import store  # noqa: E402

EXPORTS = "\nexport { Viewer, openArtifact, reloadShown, mp4Step, mp4Job, $list, STRINGS }\n"
SETTINGS = {"width": 320, "height": 180, "fps": 30, "bitrate": 200000, "codecs": ["avc1.42e02a"]}

OPEN = """
  await api.size(1300, 860); await api.go(URL, 400)
  for (let i = 0; i < 50 && !(await api.top('Boolean(window.__ready)')); i++) await api.sleep(100)
  // every picture the host's window makes a frame of, counted until it is closed
  await api.top(`(() => { window.__frames = { made: 0, closed: 0 }; const Frame = VideoFrame, close = Frame.prototype.close; Frame.prototype.close = function () { __frames.closed++; return close.call(this) }
    window.VideoFrame = new Proxy(Frame, { construct(...a) { __frames.made++; return Reflect.construct(...a) } }) })()`)
"""
VIEW = OPEN + """
  await api.top(`(async () => { const { M, R, jsx, ctx } = window.H; M.$list.set((await ctx.rest('/artifacts')).artifacts)
    M.openArtifact(ctx, ${JSON.stringify(AID)}); R.mount(() => jsx(M.Viewer, { ctx }), document.getElementById('root')) })()`)
  const until = async (where, expr, ms) => { for (let i = 0; i < ms / 100; i++) { try { if (await api[where](expr)) return true } catch (_) {} await api.sleep(100) } return false }
  await until('frame', '!!(window.__motion && __motion.total > 0)', 15000); await api.sleep(1500)
  await api.frame('window.__made = [], kit.download = (name, blob) => { __made.push([name, blob]) }, 1')
  const press = async sel => {
    const off = await api.top('(() => { const r = document.querySelector("[data-frame=shown] iframe").getBoundingClientRect(); return [r.left, r.top] })()')
    const at = await api.frame('(() => { const b = (' + sel + ').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2] })()')
    await api.mouse(off[0] + at[0], off[1] + at[1]); await api.sleep(250)
  }
  const choice = words => '[...document.querySelectorAll(".mo-dialog [role=radio]")].find(b => ' + words + '.test(b.textContent))'
  // Export is in the host's title menu
  const pick = async (sel, words) => { await api.top(`[...document.querySelectorAll(${JSON.stringify(sel)})].filter(b => b.getClientRects().length && ${words}.test(b.textContent.trim())).pop().click()`); await api.sleep(300) }
  const ask = async (...choices) => { await pick('[aria-haspopup=menu][aria-expanded]', /./); await pick('button', /^Export$/); await pick('button', /MP4/); for (const words of ['/MP4/', ...choices]) await press(choice(words)); await press('document.querySelector(".mo-primary")') }
  const drawing = () => until('frame', '/^[1-9]\\\\d* \\\\//.test((document.querySelector(".mo-busy .row span") || {}).textContent)', 15000)
  const idle = () => until('frame', '!document.querySelector(".mo-busy")', 60000)
  const state = async () => ({ job: await api.top('window.H.M.mp4Job'), notes: await api.top('window.__notes || []'), frames: await api.top('__frames') })
"""


class OneEncoderTests(unittest.TestCase):
    def test_both_windows_encode_with_the_same_function(self):
        page, host = (D.PLUGIN / p for p in ("hermes_artifacts/types/motion/encode.js", "desktop/plugin.js"))
        lines = {}
        for path in (page, host):
            rows = path.read_text("utf-8").split("\n")
            start = next(i for i, row in enumerate(rows) if "async function mp4Encoder(" in row)
            margin = len(rows[start]) - len(rows[start].lstrip())
            end = next(i for i in range(start + 1, len(rows)) if rows[i] == " " * margin + "}")
            lines[path] = [row[margin:] for row in rows[start:end + 1]]
        self.assertGreater(len(lines[host]), 40)
        self.assertEqual(lines[page], lines[host])


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class FilmInTheHostsWindow(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.host = B.Host()
        cls.host.files.update(D.viewer_files(EXPORTS))

    @classmethod
    def tearDownClass(cls):
        cls.host.close()

    def drive(self, script, aid=""):
        r = B.drive(f"const URL = {json.dumps(f'http://127.0.0.1:{self.host.port}/dom/index.html')}, AID = {json.dumps(aid)}, SETTINGS = {json.dumps(SETTINGS)};" + script, timeout=170)
        self.assertIsNone(r.get("err"), r)
        return r["out"]

    def film(self):
        return store.publish(path=str(D.ROOT / "examples" / "motion"), title="Harbor film", type="motion")["id"]

    def test_a_marked_stretch_becomes_a_video(self):
        out = self.drive(VIEW + """
          const out = { encoders: await api.frame('[typeof VideoEncoder, typeof AudioEncoder]') }
          await press('document.querySelector(".mo-tl")'); await api.frame('__motion.seek(2), 1'); await api.key('i', 'KeyI', 73); await api.sleep(200)
          await ask('/0:0/', '/^720p/', '/^15 fps/'); await idle()
          out.film = await api.frame(`(async () => {
            if (!__made.length) return null
            const [name, blob] = __made[0], text = new TextDecoder('latin1').decode(await blob.arrayBuffer()), video = document.createElement('video')
            video.muted = true; video.src = URL.createObjectURL(blob)
            await new Promise((done, fail) => { video.onloadeddata = done; video.onerror = () => fail(new Error(video.error.message)) })
            const canvas = document.createElement('canvas'), size = [canvas.width = video.videoWidth, canvas.height = video.videoHeight], g = canvas.getContext('2d')
            await video.play(); await new Promise(done => { video.onended = done })
            g.drawImage(video, 0, 0); const seen = new Set(g.getImageData(0, 0, ...size).data).size
            return { name, type: blob.type, size, seconds: video.duration, sound: text.includes('mp4a'), heard: video.webkitAudioDecodedByteCount > 0, seen: seen > 20, frames: video.getVideoPlaybackQuality().totalVideoFrames }
          })()`)
          return Object.assign(out, await state())""", self.film())
        self.assertEqual(out["encoders"], ["undefined", "undefined"])  # else nothing here goes through the host
        film = out["film"]
        self.assertIsNotNone(film, out)
        self.assertAlmostEqual(film.pop("seconds"), 1, delta=0.1)
        self.assertGreater(film.pop("frames"), 8)
        self.assertEqual(film, {"name": "Harbor Lights.mp4", "type": "video/mp4", "size": [1280, 720], "sound": True, "heard": True, "seen": True})
        self.assertIsNone(out["job"])
        self.assertEqual(out["frames"], {"made": 15, "closed": 15})

    def test_cancelled_in_the_middle(self):
        out = self.drive(VIEW + """
          await ask(); const drew = await drawing(), during = await api.top('!!window.H.M.mp4Job'); await api.top('window.__encoder = window.H.M.mp4Job.encoder, 1')
          await api.key('Escape', 'Escape', 27); await idle(); await api.sleep(300)
          return Object.assign({ drew, during, made: await api.frame('__made.length'), after: await api.top('__encoder.finish().then(() => "goes on", e => String(e.message))') }, await state())""", self.film())
        self.assertEqual((out["drew"], out["during"], out["made"], out["job"], out["after"]), (True, True, 0, None, "cancelled"), out)
        self.assertIn("Export cancelled", out["notes"][-1])
        self.assertEqual(out["frames"]["made"], out["frames"]["closed"])

    def test_the_page_goes_in_the_middle(self):
        for leave in ("window.H.M.openArtifact(window.H.ctx, OTHER)", "window.H.M.reloadShown(window.H.ctx, AID)", "window.H.R.unmount()"):
            with self.subTest(leave=leave):
                aid, other = self.film(), store.publish(title="Other", type="page", html="<!doctype html><title>Other</title>")["id"]
                out = self.drive(VIEW + f"""
                  await ask(); await drawing(); await api.top({json.dumps(leave.replace("OTHER", json.dumps(other)).replace("AID", json.dumps(aid)))}); await until('top', '!window.H.M.mp4Job', 15000)
                  return Object.assign(await state(), {{ job: await api.top('!!window.H.M.mp4Job') }})""", aid)
                self.assertFalse(out["job"], out)
                self.assertRegex(out["notes"][-1], "mp4Gone|closed or loaded again")
                self.assertEqual(out["frames"]["made"], out["frames"]["closed"])

    def test_the_encoder_fails_in_the_middle(self):
        out = self.drive(VIEW + """
          await api.top(`(() => { let n = 0; const encode = VideoEncoder.prototype.encode; VideoEncoder.prototype.encode = function (...a) { if (++n === 5) throw new Error('the graphics driver went away'); return encode.apply(this, a) } })()`)
          await ask(); await idle(); await api.sleep(300); return Object.assign({ made: await api.frame('__made.length'), usable: await api.frame('!document.querySelector("#mo-app").inert') }, await state())""", self.film())
        self.assertEqual((out["made"], out["usable"], out["job"]), (0, True, None), out)
        self.assertIn("the graphics driver went away", out["notes"][-1])
        self.assertEqual(out["frames"], {"made": 5, "closed": 5})

    def test_the_colours_are_the_films(self):
        """Live round 2: the host's window encoded in BT.601 and said so nowhere, so an HD film was read in other colours."""
        colours = ["#0f2233", "#2f6f8f", "#22aa99", "#4466cc", "#dd3333", "#f6f1e9", "#1b1916", "#ffffff", "#000000", "#f2b544", "#808080", "#dd2288"]  # no strong violet: without a GPU, Chrome reads BT.709 blue up to 11 low
        tiles = "".join(f'<i style="position:absolute;left:{i % 4 * 480}px;top:{i // 4 * 360}px;width:480px;height:360px;background:{colour}"></i>' for i, colour in enumerate(colours))
        scenes = {"v": 1, "stage": "final", "width": 1920, "height": 1080, "fps": 30, "background": "#000000", "scenes": [{"id": "tiles", "name": "Tiles", "dur": 1}]}
        aid = store.publish(title="Tiles", type="motion", files={"film.json": {"v": 1, "title": "Tiles"}, "modules/scenes.json": scenes,
                            "modules/scene-tiles.js": f"kit.scene('tiles', {{ init(kit) {{ kit.stage.append(kit.h('<div>{tiles}</div>')) }}, render() {{}} }});"})["id"]
        read = """`(async () => {
          const bytes = await __made[0][1].arrayBuffer(), text = new TextDecoder('latin1').decode(bytes), video = document.createElement('video'); video.muted = true; video.src = URL.createObjectURL(__made[0][1])
          await new Promise(done => { video.onseeked = done; video.onloadeddata = () => { video.currentTime = 0.5 } })
          const canvas = document.createElement('canvas'); canvas.width = video.videoWidth; canvas.height = video.videoHeight; const g = canvas.getContext('2d'); g.drawImage(video, 0, 0)
          return { seen: Array.from({ length: 12 }, (_, i) => [...g.getImageData((i % 4 + .5) * canvas.width / 4, (Math.floor(i / 4) + .5) * canvas.height / 3, 1, 1).data].slice(0, 3)), said: [...new Uint8Array(bytes, text.indexOf('colrnclx') + 8, 7)] }
        })()`"""
        there = self.drive(VIEW + f"await ask('/^720p/', '/^15 fps/'); await idle(); return api.frame({read})", aid)
        here = self.drive("await api.go(" + json.dumps(self.host.url(aid, lang="en")) + ", 2500); await api.frame('window.__made = [], kit.download = (name, blob) => { __made.push([name, blob]) }, 1'); await api.frame('__motion.exportMp4({ res: 720, fps: 15 })'); return api.frame(" + read + ")")
        for way, out in (("host", there), ("page", here)):
            self.assertEqual(out["said"], [0, 1, 0, 1, 0, 1, 0], way)
            for colour, seen in zip(colours, out["seen"]):
                asked = [int(colour[i:i + 2], 16) for i in (1, 3, 5)]
                self.assertLessEqual(max(abs(a - b) for a, b in zip(asked, seen)), 6, (way, colour, seen))

    def test_cancelled_while_the_sound_is_made(self):
        out = self.drive(VIEW + """
          await api.frame('window.__render = MotionSound.render, MotionSound.render = () => new Promise(() => {}), 1')
          await press('document.querySelector(".mo-tl")'); await api.frame('__motion.seek(2), 1'); await api.key('i', 'KeyI', 73); await ask('/0:0/', '/^720p/', '/^15 fps/')
          const reached = await until('frame', '/AAC/.test(document.querySelector(".mo-busy .row span").textContent)', 30000); await api.key('Escape', 'Escape', 27)
          const over = await until('frame', '!document.querySelector(".mo-busy")', 1000); await api.sleep(300); return Object.assign({ reached, over, made: await api.frame('__made.length') }, await state())""", self.film())
        self.assertEqual((out["reached"], out["over"], out["made"], out["job"]), (True, True, 0, None), out)
        self.assertIn("Export cancelled", out["notes"][-1])

    def test_the_persons_export_wins_over_the_films_code(self):
        out = self.drive(VIEW + """
          await press('document.querySelector(".mo-tl")'); const taken = await api.frame('hermes.mp4("start", ' + JSON.stringify(SETTINGS) + ').then(r => window.__theirs = r)')
          await api.frame('(async () => { try { for (;;) { await hermes.mp4("picture", { job: __theirs.job, planes: new Uint8Array(86400) }); await new Promise(next => setTimeout(next, 40)) } } catch (error) { window.__over = error.message } })(), 1'); await api.sleep(300)
          await press('document.querySelector(".mo-tl")'); await api.frame('__motion.seek(2), 1'); await api.key('i', 'KeyI', 73); await ask('/0:0/', '/^720p/', '/^15 fps/'); await idle()
          return Object.assign({ taken: taken.ok, over: await api.frame('__over'), made: await api.frame('__made.length') }, await state())""", self.film())
        self.assertEqual((out["taken"], out["over"], out["made"], out["job"]), (True, "another export took its place", 1, None), out)

    def test_a_page_on_its_own_gets_nothing(self):
        out = self.drive(VIEW + """
          const said = step => api.frame('hermes.mp4(' + JSON.stringify(step) + ', ' + JSON.stringify(SETTINGS) + ').then(r => JSON.stringify(r), e => e.message)')
          await api.sleep(5500); const out = { start: await said('start'), picture: await said('picture') }; return Object.assign(out, await state())""", self.film())
        self.assertIn("needs a click", out["start"])
        self.assertIn("no MP4 export is running", out["picture"])
        self.assertIsNone(out["job"])

    def test_another_type_gets_nothing_even_with_a_press(self):
        aid = store.publish(title="Page", type="page", html="<!doctype html><title>P</title><button style='position:fixed;inset:0' onclick='hermes.mp4(\"start\", " + json.dumps(SETTINGS) + ").then(r => said = JSON.stringify(r), e => said = e.message)'>x</button>")["id"]
        out = self.drive(VIEW.replace("await until('frame', '!!(window.__motion && __motion.total > 0)', 15000)", "").replace("await api.frame('window.__made", "0 && await api.frame('window.__made") + """
          await api.mouse(600, 500); await api.sleep(1000); return Object.assign({ said: await api.frame('window.said') }, await state())""", aid)
        self.assertNotIn('"ok":true', out["said"])
        self.assertIsNone(out["job"])

    def test_what_the_host_refuses(self):
        out = self.drive(OPEN + """
          return api.top(`(async () => {
            const { M } = window.H, SETTINGS = ${JSON.stringify(SETTINGS)}, mine = {}, other = {}, says = p => p.then(r => r, e => e.message)
            const step = (name, args, rec = mine, press = true) => says(M.mp4Step(rec, 'Film', name, name === 'start' ? args : { job: M.mp4Job && M.mp4Job.id, planes: args }, press))
            const picture = (w = 320, h = 180) => new Uint8Array(w * h * 1.5), out = { settings: [] }
            for (const bad of [{ width: 8192 }, { width: 321 }, { width: 4096, height: 4096 }, { height: '180' }, { fps: 120 }, { fps: 0 }, { fps: 29.97 }, { bitrate: 1e9 }, { codecs: 'avc1.42e02a' }, { codecs: ['vp8'] }, { codecs: Array(11).fill('avc1.42e02a') }])
              out.settings.push(await step('start', { ...SETTINGS, ...bad }), M.mp4Job)
            out.nothing = await step('start', null)
            const running = async fn => { const opened = await step('start', SETTINGS); await step('picture', picture()); const said = await fn(); return [opened.ok, said, M.mp4Job && 'goes on'] }
            out.other = await running(async () => [await step('picture', picture(), other), await step('finish', null, other), await step('cancel', null, other), await step('start', SETTINGS, other)])
            await step('cancel')
            const early = await step('start', SETTINGS); out.early = [early.ok, (await step('start', SETTINGS, other)).ok, await step('finish')] // one with no picture yet gives way
            await step('cancel', null, other); out.refused = {}
            for (const [name, args] of [['picture', picture(640, 180)], ['picture', new Float32Array(86400)], ['picture', 'x'], ['picture', null], ['sound', new Float32Array(9602)], ['sound', new Float32Array(3)], ['sound', [1, 2]], ['delete', null]])
              (out.refused[name] = out.refused[name] || []).push(await running(() => step(name, args)))
            // more sound than the one picture lasts (and a second over)
            out.long = await running(async () => { let said; for (let i = 0; i < 12 && typeof said !== 'string'; i++) said = await step('sound', new Float32Array(9600)); return said })
            out.flood = await running(async () => (await Promise.all([picture(), picture()].map(p => step('picture', p)))).filter(r => typeof r === 'string'))
            const wait = window.setTimeout; window.setTimeout = (fn, ms, ...more) => wait(fn, ms === 60000 ? 300 : ms, ...more)
            out.quiet = await running(async () => { await new Promise(done => wait(done, 800)); return step('finish') })
            return out
          })()`)""")
        self.assertEqual(out["settings"], ["mp4.start: settings out of range", None] * 11)
        self.assertEqual(out["nothing"], "mp4.start: settings out of range")
        opened, said, after = out["other"]
        self.assertEqual((opened, after, said[2]), (True, "goes on", {"ok": True}))
        self.assertEqual(said[:2], ["no MP4 export is running"] * 2)
        self.assertRegex(said[3], "mp4Busy|Another MP4")
        self.assertEqual(out["early"], [True, True, "another export took its place"])
        for name, tries in out["refused"].items():
            for opened, said, after in tries:
                self.assertEqual((opened, after), (True, None), name)
                self.assertTrue(isinstance(said, str) and said.startswith("mp4"), said)
        self.assertEqual(out["long"][0::2], [True, None])
        self.assertIn("mp4.sound", out["long"][1])
        self.assertEqual((out["flood"][0], out["flood"][2], out["flood"][1][0]), (True, None, "mp4: one step at a time"))
        self.assertEqual(out["quiet"][0::2], [True, None])
        self.assertRegex(out["quiet"][1], "mp4Idle|nothing happened")


if __name__ == "__main__":
    unittest.main()
