"""Motion, what a person puts in a film: pictures and videos (types/motion/media.js), a scene of one after another, copy and
paste, a text's box, places by the keys, and a comment placed on the picture. In headless Chrome."""

import unittest

import test_motion_cut as cut
from hermes_artifacts import store

# The file dialog answers with a picture (200 x 100), or a second of video, made in the page.
GIVE = r"""
const give = kind => api.frame(`(async () => {
  const canvas = document.createElement('canvas'); canvas.width = 200; canvas.height = 100; const g = canvas.getContext('2d'); g.fillStyle = '#c00'; g.fillRect(0, 0, 200, 100);
  let blob;
  if ('${kind}' === 'image') blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
  else {
    const recorder = new MediaRecorder(canvas.captureStream(20), { mimeType: 'video/webm' }), parts = [];
    recorder.ondataavailable = e => parts.push(e.data); recorder.start();
    for (let i = 0; i < 20; i++) { g.fillStyle = i % 2 ? '#c00' : '#b00'; g.fillRect(0, 0, 200, 100); await new Promise(r => setTimeout(r, 50)); }
    await new Promise(r => { recorder.onstop = r; recorder.stop(); }); blob = new Blob(parts, { type: 'video/webm' });
  }
  HTMLInputElement.prototype.click = function () { const all = new DataTransfer(); all.items.add(new File([blob], '${kind}' === 'image' ? 'Red.png' : 'Clip.webm', { type: blob.type })); this.files = all.files; this.dispatchEvent(new Event('change')); };
})()`);
const menuItem = async label => { await click(`[...document.querySelectorAll('.kit-menu button')].find(b => b.querySelector('.kit-ml').textContent === ${JSON.stringify(label)})`, 300) };
const red = t => api.frame(`(async () => { const c = document.createElement('canvas'); c.width = 192; c.height = 108; await __motion.drawFrame(${t}, c); return [...c.getContext('2d').getImageData(96, 54, 1, 1).data].slice(0, 3); })()`);
const added = () => api.frame('(__motion.records().added || { items: [] }).items');
"""


class MediaInTheBrowser(cut.InTheBrowser):
    def drive(self, script, **options):
        return super().drive(GIVE + script, **options)

    def assertRed(self, color):
        self.assertTrue(color[0] > 150 and color[1] < 60 and color[2] < 60, color)

    def test_a_picture_is_on_the_film_and_in_its_exports(self):
        out = self.drive("""
          const out = {}; await give('image'); await seek(1);
          await click(named('.mo-pill button', 'Image or video'), 300); out.menu = await api.frame('[...document.querySelectorAll(".kit-menu .kit-ml")].map(e => e.textContent)');
          await menuItem('Image'); await api.sleep(900);
          out.items = await added(); out.tools = await api.frame('[...document.querySelectorAll(".mo-tools button")].filter(b => b.offsetParent).map(b => b.title)'); out.color = await red(1.5);
          await props('Media'); await api.sleep(500); out.given = await api.frame('[...document.querySelectorAll(".mo-given")].map(b => b.textContent)');
          await saved(1); return out;
        """)
        item = out["items"][0]
        self.assertEqual(out["menu"], ["Image", "Video"])
        self.assertEqual((item["kind"], item["file"], item["w"]), ("image", "Red.png", 60))
        self.assertAlmostEqual(item["h"], 53.33, places=1)
        self.assertNotIn("Colour", out["tools"])
        self.assertRed(out["color"])
        self.assertEqual(out["given"], ["Red.png"])
        self.assertEqual([entry["name"] for entry in store.upload_list(self.aid)], ["Red.png"])
        self.assertEqual(self.stored("added")["items"][0]["file"], "Red.png")

    def test_a_video_as_a_scene_after_another(self):
        out = self.drive("""
          const out = {}; await give('video'); await scene(1); await click(q('.mo-seg.on .mo-more'), 250);
          await api.frame(`[...document.querySelectorAll('.kit-menu button')].find(b => /^Add after/.test(b.textContent)).click()`); await api.sleep(250);
          await menuItem('Upload a video'); await api.sleep(1500);
          out.names = await names(); out.at = await at(); out.color = await red(out.at + 0.4); out.clip = await api.frame(clip + '.clip');
          await sceneAct('Duplicate'); out.twice = await names(); await ctrl('z', 90); await ctrl('z', 90); out.undone = await names(); await ctrl('z', 90, true); out.redone = await names();
          await saved(1); return out;
        """)
        self.assertEqual(out["names"], ["The harbor", "Clip", "The lamp", "Come along"])
        self.assertEqual((out["at"], out["clip"]), (4.5, "media-1"))
        self.assertRed(out["color"])
        self.assertEqual(out["twice"], ["The harbor", "Clip", "Clip", "The lamp", "Come along"])
        self.assertEqual((out["undone"], out["redone"]), (["The harbor", "The lamp", "Come along"], out["names"]))
        entry = self.stored("recut")["scenes"][0]
        self.assertEqual((entry["id"], entry["media"], entry["after"]), ("media-1", "Clip.webm", "harbor"))
        self.assertTrue(0.5 < entry["secs"] < 3, entry)

    def test_copy_paste_places_and_a_deleted_text(self):
        out = self.drive("""
          const out = {}; await click(q('.mo-seg')); await escape(); await seek(1); await api.key('t', 'KeyT', 84); await api.sleep(300); await api.type('Hi'); await escape(); await api.sleep(300);
          const width = async () => (await added())[0].w; out.short = await width();
          await api.frame('document.activeElement.blur()'); await ctrl('c', 67); await seek(6); await ctrl('v', 86); await api.sleep(300); out.pasted = (await added()).map(i => [i.text, i.scene]);
          await api.key('a', 'KeyA', 65, 1); await api.sleep(200); await api.key('w', 'KeyW', 87, 1); await api.sleep(200); out.corner = (await added())[1];
          await api.key('Delete', 'Delete', 46); await api.sleep(300); out.left = (await added()).length; out.toast = await api.frame('!!document.querySelector(".kit-toast")');
          await ctrl('z', 90); await api.sleep(300); out.back = [(await added()).length, await api.frame('document.querySelector(".mo-sel").hidden')];
          await escape(); await scene(1); await ctrl('c', 67); await scene(3); await ctrl('v', 86); out.scenes = await names(); return out;
        """)
        self.assertTrue(2 < out["short"] < 12, out)  # as wide as its two letters, not a third of the picture
        self.assertEqual(out["pasted"], [["Hi", "harbor"], ["Hi", "lamp"]])
        self.assertEqual((out["corner"]["x"], out["corner"]["y"]), (0, 0))
        self.assertEqual((out["left"], out["toast"], out["back"]), (1, False, [2, False]))
        self.assertEqual(out["scenes"], ["The harbor", "The lamp", "Come along", "The harbor"])

    def test_c_places_a_comment_on_the_picture(self):
        out = self.drive("""
          const out = {}; await click(q('.mo-seg')); await escape(); await seek(2); await api.key('c', 'KeyC', 67); await api.sleep(300);
          out.asked = await api.top('window.__events.map(e => e.event).filter(e => /^(pick-start|comment)$/.test(e))');
          await api.frame('__motion.host("comment-mode", { on: true })'); const f = await box(q('#mo-frame'));
          await api.pointer('mouseMoved', f[0] + f[2] / 4, f[1] + f[3] / 2); await api.sleep(200); out.point = await text('.mo-pointat');
          await api.mouse(f[0] + f[2] / 4, f[1] + f[3] / 2); await api.sleep(300);
          out.comment = await api.top('window.__events.filter(e => e.event === "comment").map(e => e.detail)'); return out;
        """)
        self.assertEqual(out["asked"], ["pick-start"])
        self.assertRegex(out["point"], r"^x 4[78]\d  y 5[34]\d  \|  0:02")
        self.assertRegex(out["comment"][0]["selector"], r"^@t=2\.00 @scene=harbor:2\.00 @xy=2[45]\.\d+%,(49|50)\.\d+%$")


if __name__ == "__main__":
    unittest.main()
