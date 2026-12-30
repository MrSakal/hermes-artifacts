"""The 3D page as a person uses it, in headless Chrome: measuring, sections, saved views, what shows, menus, the quality choice,
and the page on a machine that cannot draw 3D."""

import json
import unittest

import _browser as B
from hermes_artifacts import store

BOXES = {"parts": [{"id": "low", "name": "Low", "kind": "box", "size": [1000, 1000, 1000], "tag": "base", "mat": "steel"},
                   {"id": "far", "name": "Far", "kind": "box", "size": [1000, 1000, 1000], "at": [2000, 0, 0], "tag": "top", "mat": "wood"},
                   {"id": "group", "name": "Group", "kind": "group", "parts": [{"id": "inner", "name": "Inner", "kind": "cyl", "r": 300, "h": 1000, "at": [4500, 500, 0]}]}]}
OPEN = r"""
await api.size(1300, 860); await api.go(URL_, 0)
for (let i = 0; i < 400; i++) { if (await api.frame('!!(window.__model && (__model.built() || !__model.state().glOK))').catch(() => false)) break; await api.sleep(50) }
await api.sleep(500)
if (!NO3D && !await api.frame('__model.state().glOK')) return null
const wait = ms => api.sleep(ms), page = e => api.frame('(async () => { const M = __model, q = s => document.querySelector(s), all = s => [...document.querySelectorAll(s)], text = s => { const e = q(s); return e && e.textContent }; ' + e + ' })()')
/** Where a point of the model is in the window. */
const at = (x, y, z) => page(`const { camera } = M.three(), p = new THREE.Vector3(${x}, ${y}, ${z}).project(camera), r = q('.md-canvas').getBoundingClientRect(); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height]`)
const click = async (x, y, z) => { const p = await at(x, y, z); await api.mouse(p[0], p[1]); await wait(120) }
const hover = async (x, y, z) => { const p = await at(x, y, z); await api.pointer('mouseMoved', p[0], p[1]); await wait(200) }
const press = async (name) => { await page(`const b = all('button').filter(b => b.offsetParent && (b.getAttribute('aria-label') || b.textContent.trim()) === ${JSON.stringify(name)}).pop(); if (!b) throw new Error('no button ' + ${JSON.stringify(name)}); b.click()`); await wait(150) }
const pick = async (name) => { const hit = await page(`const i = all('.kit-menu [role^=menuitem]').find(i => i.textContent.trim().startsWith(${JSON.stringify(name)})); if (!i) throw new Error('no item ' + ${JSON.stringify(name)} + ' in ' + all('.kit-menu [role^=menuitem]').map(i => i.textContent)); i.click(); return true`); await wait(200); return hit }
const items = () => page(`return all('.kit-menu [role^=menuitem]').map(i => i.textContent.trim())`)
const key = (k, code, vk, mods) => api.key(k, code, vk, mods)
const right = (x, y) => page(`q('.md-canvas').dispatchEvent(new PointerEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, pointerType: 'mouse', clientX: ${x}, clientY: ${y} }))`)
const out = {}
await page("await document.fonts.ready; (q('.md-canvas') || document.body).focus()")
"""


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class ModelPageTests(unittest.TestCase):
    def setUp(self):
        self.host = B.Host()
        self.addCleanup(self.host.close)

    def publish(self, model=None, **more):
        return store.publish(type="model", title="Boxes", files={"model.json": model or {**json.loads(json.dumps(BOXES)), **more}})["id"]

    def run_page(self, aid, script, no3d=False, **query):
        r = B.drive(f"const URL_ = {json.dumps(self.host.url(aid, lang='en', **query))}, NO3D = {json.dumps(no3d)}\n" + OPEN + script)
        self.assertIsNone(r.get("err"), r)
        if r["out"] is None:
            self.skipTest("no WebGL in this Chrome")
        self.assertEqual(r["logs"], [])
        return r["out"]

    def model_of(self, aid):
        return json.loads((store.version_dir(aid) / "model.json").read_text(encoding="utf-8"))

    def test_measuring(self):
        aid = self.publish()
        out = self.run_page(aid, r"""
await key('m', 'KeyM', 77); await wait(200)
await hover(0, 0, 1000); out.corner = await page("return [q('.md-snap').className, q('.md-snap').hidden]")
await hover(500, 0, 1000); out.middle = await page("return q('.md-snap').className")
await hover(300, 0, 1000); out.edge = await page("return q('.md-snap').className")
await hover(500, 500, 1000); out.face = await page("return q('.md-snap').className")
await click(0, 0, 1000); await hover(1000, 0, 1000); out.live = await page("return [text('.md-live'), !!q('.md-rubber line')]")
await click(1000, 0, 1000); out.length = await page("return text('.md-hintline')")
await press('Angle'); await click(1000, 0, 1000); await click(0, 0, 1000); await click(0, 0, 0); out.angle = await page("return text('.md-hintline')")
await press('Area'); await click(500, 500, 1000); out.area = await page("return text('.md-hintline')")
out.told = await api.top("(() => { const v = window.__ops.filter(o => o.op === 'view').pop(); return v && v.args })()")
await press('Keep as a dimension'); out.kept = await page("return M.model().dims.length + ' ' + all('.md-dim').map(d => d.textContent).join()")
await key('z', 'KeyZ', 90, 2); await wait(300); out.undone = await page("return M.model().dims === undefined")
await key('y', 'KeyY', 89, 2); await wait(300); out.redone = await page("return M.model().dims.length")
await key('Escape', 'Escape', 27); await wait(100); out.off = await page("return [M.state().measuring, all('.md-meas:not(.md-live)').length]")
await page("M.setTab('views')"); out.listed = await page("return all('.md-pbody .md-gname').map(b => b.textContent)")
await page("M.measuring.setLengths('m', 2)"); await wait(200); out.metres = await page("return all('.md-dim, .md-hintline').map(d => d.textContent).concat(all('.md-pbody .md-gname').map(b => b.textContent))")
await page("M.measuring.removeDim(0)"); await wait(200); out.gone = await page("return M.model().dims === undefined")
await page("M.undo()"); await wait(300)
await api.sleep(2500); return out
""")
        self.assertEqual((out["corner"], out["middle"], out["edge"], out["face"]), (["md-snap is-corner", False], "md-snap is-middle", "md-snap is-edge", "md-snap is-face"))
        self.assertEqual((out["live"], out["length"], out["angle"], out["area"]), (["1,000 mm (1 m)", True], "1,000 mm (1 m)", "90\u00b0", "1 m\u00b2"))
        self.assertEqual((out["kept"], out["undone"], out["redone"]), ("1 1 m\u00b2", True, 1))
        self.assertEqual(out["off"], [False, 2])  # the measurements stay when the tool goes
        self.assertEqual(out["listed"], ["1 m\u00b2", "1,000 mm (1 m)".split(" mm")[0], "90\u00b0"])
        self.assertIn("1 m", out["metres"])
        self.assertTrue(out["gone"])
        saved = self.model_of(aid)
        self.assertEqual((len(saved["dims"]), saved["lengths"]), (1, {"unit": "m", "digits": 2}))
        self.assertEqual(len(saved["dims"][0]["area"]), 4)

    def test_sections(self):
        out = self.run_page(self.publish(), r"""
const state = () => page("return M.state().sections")
await key('x', 'KeyX', 88); await wait(400); out.first = await state()
const h = await page("const r = q('.md-handle').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]")
await api.drag(h[0], h[1], h[0], h[1] + 60); await wait(300); out.dragged = (await state())[0].at
await page("const i = q('.md-cutrow input[type=text]'); i.focus(); i.value = '400'; i.dispatchEvent(new Event('change'))"); await wait(200); out.typed = (await state())[0].at
await press('Flip'); out.flipped = await state(); await press('Flip')
const c = await at(500, 500, 400); out.cut = await page(`const p = M.pick(${c[0]}, ${c[1]}); return [p.id, Math.round(p.hit.point.z), !!p.hit.cut]`)
await page("M.measuring.set(true); M.measuring.setMode('area')"); await click(500, 500, 400); out.area = await page("return text('.md-hintline')"); await page("M.measure(false)")
await press('Add a section'); await pick('Plane on a face'); await click(500, 0, 200); out.face = await state()
await press('Add a section'); await pick('Box'); out.box = (await state()).length + ' ' + await page("return M.sections.planes.length + ' ' + all('.md-handle').length")
await page("q('.md-cardhead [aria-label=Close]').click()"); await wait(200); out.closed = await page("return [all('.md-handle').length, M.state().sections.length]")
await key('x', 'KeyX', 88); await wait(200); await press('Remove all sections'); out.cleared = await state()
await press('Undo'); out.back = (await state()).length
return out
""")
        self.assertEqual(out["first"], [{"axis": "z", "at": 500}])
        self.assertLess(out["dragged"], 450)
        self.assertEqual((out["typed"], out["flipped"], out["cut"]), (400, [{"axis": "z", "at": 400, "flip": True}], ["low", 400, True]))
        self.assertEqual(out["area"], "1 m\u00b2")
        self.assertEqual((out["face"][1]["axis"], out["face"][1]["flip"], abs(out["face"][1]["at"]) < 10), ("y", True, True))
        self.assertEqual((out["box"], out["closed"], out["cleared"], out["back"]), ("3 8 8", [0, 3], [], 3))

    def test_views(self):
        aid = self.publish()
        out = self.run_page(aid, r"""
await page("M.setTab('views'); M.setView('front')"); await wait(600)
out.named = await page("return text('.md-viewbtn')")
await press('Save this view'); await wait(100); await api.type('Entrance'); await api.press('Enter', 'Enter', 13, '\r'); await wait(200)
await page("M.setView('top'); M.sections.addAxis('x', 700); M.setSel(['far']); M.toggleHidden(['far'])"); await wait(700)
await page("M.setTab('views')"); await press('Save this view'); await wait(100); await api.type('Cut'); await api.press('Enter', 'Enter', 13, '\r'); await wait(200)
out.names = await page("return M.model().views.map(v => v.name)")
await page("all('.md-pbody .md-gname')[1].focus()"); await key('ArrowUp', 'ArrowUp', 38, 1); await wait(200); out.moved = await page("return [M.model().views.map(v => v.name), document.activeElement.textContent]")
await page("all('.md-pbody .md-gname')[1].click()"); await wait(700); out.opened = await page("return [M.state().sections, M.viewState().cam.map(Math.round)[1] < -2000, text('.md-viewbtn')]")
await page("M.setView('right')"); await wait(600); await press('More: Entrance'); await pick('Update to what is shown'); out.updated = await page("return M.model().views[1].cam[0] > 4000")
await press('More: Entrance'); await pick('Open with this view'); out.show = await page("return M.model().show")
await press('More: Entrance'); await pick('Delete view'); out.deleted = await page("return [M.model().views.length, M.model().show || null]")
await press('Undo'); out.back = await page("return [M.model().views.length, M.model().show]")
await api.sleep(2500); return out
""")
        self.assertEqual((out["named"], out["names"]), ("Front", ["Entrance", "Cut"]))
        self.assertEqual(out["moved"], [["Cut", "Entrance"], "Cut"])
        self.assertEqual(out["opened"], [[], True, "Entrance"])
        self.assertEqual((out["updated"], out["show"], out["deleted"], out["back"]), (True, "view-1", [1, None], [2, "view-1"]))
        cut = next(v for v in self.model_of(aid)["views"] if v["name"] == "Cut")
        self.assertEqual(cut["section"], {"axis": "x", "at": 700})
        self.assertEqual(self.run_page(aid, "return await page('return M.state().sections')"), [])  # the page opens with "Entrance"

    def test_what_shows(self):
        out = self.run_page(self.publish(), r"""
const shown = () => page("return ['low', 'far', 'inner'].map(id => { let o = M.objectsOf(id)[0], faint = !!o.userData.mdGhost; for (; o; o = o.parent) if (!o.visible) return 0; return faint ? .5 : 1 })")
await page("M.setSel(['low'])"); await key('I', 'KeyI', 73, 8); await wait(200); out.others = await shown()
const p = await at(2500, 500, 1000); out.through = await page(`return M.pick(${p[0]}, ${p[1]})`)
await key('i', 'KeyI', 73); await wait(100); out.whole = await shown()
await key('i', 'KeyI', 73); await wait(100); out.alone = await shown(); await key('i', 'KeyI', 73)
await key('h', 'KeyH', 72); await wait(300); out.hidden = [await shown(), await page("return M.model().parts[0].hidden")]
await page("M.setSel([])"); await wait(100)
await press('Hide: top'); out.layer = await shown()
await press('Hide: Default'); out.material = await shown()
await key('H', 'KeyH', 72, 8); await wait(300); out.all = [await shown(), await page("return M.model().parts[0].hidden === undefined")]
await key('z', 'KeyZ', 90, 2); await wait(300); out.undone = await shown()
await key('a', 'KeyA', 65, 2); await wait(100); out.selected = await page("return M.sel()")
await page("M.setSel(['far'])"); await key('ArrowRight', 'ArrowRight', 39); await wait(300); out.nudged = await page("return M.model().parts[1].at")
await key('c', 'KeyC', 67, 2); await key('v', 'KeyV', 86, 2); await wait(300); out.pasted = await page("return M.model().parts.map(p => p.id)")
return out
""")
        self.assertEqual((out["others"], out["through"], out["whole"], out["alone"]), ([1, 0.5, 0.5], None, [1, 1, 1], [1, 0, 0]))
        self.assertEqual((out["hidden"], out["layer"], out["material"]), ([[0, 1, 1], True], [0, 0, 1], [0, 0, 0]))
        self.assertEqual((out["all"], out["undone"], out["selected"]), ([[1, 1, 1], True], [0, 1, 1], ["low", "far", "group"]))
        self.assertEqual(sorted(abs(a - b) for a, b in zip(out["nudged"], [2000, 0, 0])), [0, 0, 10])
        self.assertEqual(out["pasted"], ["low", "far", "far-2", "group"])

    def test_a_part_copied_then_deleted_is_pasted_back(self):
        """As it was, where it was, with its id: what refers to it finds it again. Pasted once more it is a copy; one undo each."""
        out = self.run_page(self.publish(dims=[{"part": "low", "axis": "x"}]), r"""
const parts = () => page("return JSON.stringify(M.model().parts)"), copy = () => key('c', 'KeyC', 67, 2), paste = async () => { await key('v', 'KeyV', 86, 2); await wait(300) }
out.before = await parts()
await page("M.setSel(['low'])"); await copy(); await key('Delete', 'Delete', 46); await wait(300); out.gone = await parts()
await paste(); out.back = await parts(); out.selected = await page("return M.sel()"); out.dims = await page("return all('.md-dim').length")
await paste(); out.again = await page("return M.model().parts.map(p => p.id)")
await key('z', 'KeyZ', 90, 2); await key('z', 'KeyZ', 90, 2); await wait(300); out.undone = await parts()
await key('z', 'KeyZ', 90, 2); await wait(300)
await page("M.setSel(['inner', 'far'])"); await copy(); await key('Delete', 'Delete', 46); await wait(300); await paste(); out.nested = await parts()
return out
""")
        self.assertNotIn('"low"', out["gone"])
        self.assertEqual((out["back"], out["selected"], out["dims"]), (out["before"], ["low"], 1))
        self.assertEqual(out["again"], ["low", "low-2", "far", "group"])
        self.assertEqual(out["undone"], out["gone"])
        self.assertEqual(out["nested"], out["before"])

    def test_dimensions_hide_while_exploded(self):
        """They stand where the parts are at home; so do measurements, which show again at the explosion they were taken in."""
        out = self.run_page(self.publish(dims=[{"part": "low", "axis": "x"}]), r"""
const seen = () => page("return [all('.md-dim').length, all('.md-meas:not(.md-live)').length]")
await page("M.measuring.add({ from: [0, 0, 0], to: [500, 0, 0] })"); await wait(100); out.home = await seen()
await page("M.explode(.6)"); await wait(100); out.apart = await seen()
await page("M.measuring.add({ from: [0, 0, 0], to: [0, 700, 0], exploded: .6 })"); await wait(100); out.taken = await seen()
await page("M.explode(1)"); await wait(100); out.further = await seen()
await page("M.explode(0)"); await wait(100); out.back = await seen()
return out
""")
        self.assertEqual(out, {"home": [1, 1], "apart": [0, 0], "taken": [0, 1], "further": [0, 0], "back": [1, 1]})

    def test_layout_and_menus(self):
        aid = self.publish(dims=[{"part": "low", "axis": "x"}], params={"w": {"v": 100, "min": 0, "max": 500}})
        out = self.run_page(aid, r"""
await page("M.setSel(['low'])"); await wait(700)
const meet = "const box = s => q(s).getBoundingClientRect(), apart = (a, b) => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;"
out.bar = await page(meet + "const s = box('.md-selbar'), v = box('#md-view'); return [apart(s, box('.md-pill-b')), s.left >= v.left && s.right <= v.right && s.top >= v.top, !q('.md-selbar').classList.contains('is-away')]")
// a layer over the whole view that counts as a control would leave a comment's pin no place (the host keeps it off controls)
out.covered = await page("const v = q('#md-view').getBoundingClientRect(); return all('[data-comment-keep]').filter(e => { const r = e.getBoundingClientRect(); return r.width * r.height > v.width * v.height * .6 }).map(e => e.className)")
let p = await at(500, 500, 1000); await right(p[0], p[1]); out.part = await items(); await key('Escape', 'Escape', 27)
await right(400, 80); out.empty = await items(); await key('Escape', 'Escape', 27)
p = await page("const r = q('.md-dim').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]"); await right(p[0], p[1]); out.dim = await items(); await key('Escape', 'Escape', 27)
await page("M.panel.tab('props'); M.setTab('props'); const r = q('.md-orow[data-id=far]'), b = r.getBoundingClientRect(); r.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: b.left + 60, clientY: b.top + 10 }))"); out.row = [(await items()).length > 8, await page("return M.sel()")]; await key('Escape', 'Escape', 27)
out.widths = []
for (const w of [1300, 1000, 760, 400]) {
  await api.size(w, 860); await wait(500)
  out.widths.push(await page(`const v = q('#md-view').getBoundingClientRect(), b = q('.md-pill-b').getBoundingClientRect(); return [${w}, b.left >= v.left && b.right <= v.right, q('#md-bar').scrollWidth <= innerWidth, !!q('.md-ask').offsetParent]`))
}
await page("M.setSel(['far'])"); await wait(200); await page("q('.md-panelbtn').click()"); await wait(400); out.sheet = await page("const s = q('#md-panel').getBoundingClientRect(); return [Math.round(s.width), s.top > 300, !!q('.md-pbody .dc-about')]")
await api.size(1300, 860); await wait(400)
// a field being typed in keeps its text while Hermes' or another change draws the card again
await page("M.setSel(['far']); const i = q('[data-k=name]'); i.focus(); i.select()"); await api.type('Half ty'); await page("M.toggleHidden(['low'])"); await wait(400)
out.typing = await page("const i = document.activeElement; return [i.value, i.dataset.k]")
await api.press('Enter', 'Enter', 13, '\r'); await wait(400); out.typed = await page("return M.model().parts[1].name")
await api.top("window.__post('edit', { command: 'find' })"); await wait(200); out.find = await page("return document.activeElement.className")
const slide = await page("M.setTab('params'); const r = q('.md-param .dc-slider').getBoundingClientRect(); return [r.left, r.top + r.height / 2, r.width]")
await api.drag(slide[0] + slide[2] * .2, slide[1], slide[0] + slide[2] * .8, slide[1]); await wait(400); out.slider = await page("return M.model().params.w.v")
return out
""")
        self.assertEqual(out["bar"], [True, True, True])
        self.assertEqual(out["covered"], [])
        for label in ("Focus", "Isolate selection", "Make the others faint", "Make faint", "Hide", "Show everything", "Select the same layer", "Section at this face", "Copy", "Duplicate", "Delete", "Ask Hermes"):
            self.assertTrue(any(i.startswith(label) for i in out["part"]), (label, out["part"]))
        self.assertTrue(any(i.startswith("Save this view") for i in out["empty"]), out["empty"])
        self.assertEqual(len(out["dim"]), 2)
        self.assertEqual(out["row"], [True, ["far"]])
        self.assertEqual(out["widths"], [[w, True, True, True] for w in (1300, 1000, 760, 400)])
        self.assertEqual(out["sheet"], [400, True, True])
        self.assertEqual((out["typing"], out["typed"]), (["Half ty", "name"], "Half ty"))
        self.assertEqual(out["find"], "md-find")
        self.assertGreater(out["slider"], 300)

    def test_quality_is_chosen_in_the_host_menu_and_remembered(self):
        aid = self.publish()
        out = self.run_page(aid, r"""
await wait(500); const told = () => api.top("(() => { const o = window.__ops.filter(o => o.op === 'chrome' && o.args.view).pop(); return o ? o.args.view.filter(v => v.on).map(v => v.id) : null })()")
out.before = await told(); await api.top("window.__post('view-command', { id: 'quality-fast' })"); await wait(600); out.after = await told()
out.state = await page("return M.quality().choice"); await page("M.setSel(['far'])")
for (let i = 0; i < 60 && !await api.top("window.__ops.some(o => o.op === 'storage.set' && o.args.key === 'view' && JSON.stringify(o.args.value).includes('far'))"); i++) await wait(200)
await wait(300); return out
""")
        self.assertEqual((out["before"], out["after"], out["state"]), (["dims", "quality-auto"], ["dims", "quality-fast"], "fast"))
        self.assertEqual(self.run_page(aid, "return await page('return [M.quality().choice, M.sel()]')"), ["fast", ["far"]])

    def test_what_leaves_the_page_is_in_full_quality_under_fast(self):
        rings = [[300 + (i % 7) * 5, i * 2] for i in range(600)]  # enough triangles in one mesh for its coarse copy
        out = self.run_page(self.publish({"parts": [{"id": "post", "kind": "lathe", "profile": [[0, 0], *rings, [0, 1198]]}]}), r"""
await page("M.setSel([]); M.panel.show('props')"); await wait(300); await page("const tick = q('[data-k=shadow]'); if (tick.checked) tick.click()") // Fast shows no ground shadow: a choice of display, not of quality
const leaves = choice => page(`M.setQuality('${choice}'); await new Promise(r => setTimeout(r, 2500)); const files = {}, was = kit.download; kit.download = (name, data) => { files[name.split('.').pop()] = data }
const chosen = {}; for (const e of M.exports.filter(e => ['png', 'stl'].includes(e.id))) { M.render(true); e.run(); await new Promise(r => setTimeout(r, 400)) } kit.download = was
const sum = async b => [...new Uint8Array(await crypto.subtle.digest('SHA-256', await b.arrayBuffer()))].slice(0, 8).join('.')
M.render(true); const moving = M.three().renderer.info.render.triangles; M.render(false)
return { moving, png: await sum(files.png), stl: await sum(files.stl), preview: (M.render(true), M.picture(640)).length }`)
return { high: await leaves('high'), fast: await leaves('fast') }
""")
        high, fast = out["high"], out["fast"]
        self.assertLess(fast.pop("moving"), high.pop("moving"))  # Fast did draw less while moving
        self.assertEqual(fast, high)

    def test_a_colour_drag_is_one_undo_step(self):
        aid = self.publish()
        out = self.run_page(aid, r"""
await page("M.setSel(['low']); M.panel.show('props')"); await wait(300); out.before = await page("return M.model().parts[0].mat")
await page("q('[data-k=mat-color] .dc-colorbtn, .dc-colorbtn').click()"); await wait(200)
await page("all('.dc-colorpop [role=tab]')[1].click()"); await wait(300)
const area = await page("const b = (q('.dc-colorpop .kit-cp-sv') || document.activeElement).getBoundingClientRect(); return [b.left, b.top, b.width, b.height]")
await api.drag(area[0] + 10, area[1] + 10, area[0] + area[2] - 10, area[1] + area[3] / 2); await wait(400)
out.dragged = await page("return JSON.stringify(M.model().parts[0].mat)"); await page("M.undo()"); await wait(300)
out.undone = await page("return M.model().parts[0].mat"); await page("M.redo()"); await wait(300)
out.redone = await page("return JSON.stringify(M.model().parts[0].mat)"); return out
""")
        self.assertNotEqual(out["dragged"], json.dumps(out["before"]))
        self.assertEqual((out["undone"], out["redone"]), (out["before"], out["dragged"]))

    def test_a_whole_picture_drawn_in_pieces_is_the_same(self):
        out = self.run_page(self.publish(), r"""
await page("M.setQuality('high')"); await wait(2500); return await page(`const { renderer, camera } = M.three(), gl = renderer.getContext(), wait = ms => new Promise(r => setTimeout(r, ms)), px = () => { const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, p = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, p); return p }
let seen = null; const was = renderer.render.bind(renderer); renderer.render = (s, c) => { was(s, c); if (!renderer.getRenderTarget()) seen = px() }
while (gl.getError()); M.render(false); const whole = seen; let pieces = 0; const target = renderer.setRenderTarget.bind(renderer); renderer.setRenderTarget = t => { if (t) pieces++; target(t) }
M.inPieces(); await wait(1500); let differ = 0; for (let i = 0; i < whole.length; i++) if (Math.abs(whole[i] - seen[i]) > 8) differ++
return [pieces > 1, gl.getError(), differ / whole.length < .002]`)
""")
        self.assertEqual(out, [True, 0, True])

    def test_hermes_edits_meanwhile(self):
        aid = self.publish()
        carried = self.run_page(aid, r"""
await page("M.measurePts([0, 0, 0], [0, 0, 1000]); M.measuring.set(true); M.sections.addAxis('x', 700); M.setSel(['low']); M.ghostOthers()"); await wait(300)
return await page("return M.pageState()")
""")
        store.publish(aid=aid, type="model", files={"model.json": {"parts": BOXES["parts"][:1]}}, base=True)
        out = self.run_page(aid, "return await page('return [M.measuring.taken().length, M.state().measuring, M.state().sections, M.state().ghostOthers, M.sel(), !q(\".md-handle\")]')", hot=json.dumps(carried))
        self.assertEqual(out, [1, True, [{"axis": "x", "at": 700}], True, ["low"], False])

    def test_without_webgl(self):
        aid = self.publish()
        api = self.host.api

        class NoWebGL:
            def handle(self, method, path, query, body):
                answer = api.handle(method, path, query, body)
                if path.endswith("/html"):
                    answer["html"] = answer["html"].replace("<head>", "<head><script>HTMLCanvasElement.prototype.getContext = function () { return null }</script>", 1)
                return answer
        self.host.api = NoWebGL()
        out = self.run_page(aid, r"""
await wait(800); out.said = await page("return text('.md-msg')"); out.rows = await page("return all('.md-orow').length")
await page("q('.md-orow[data-id=far]').click()"); await wait(200); out.size = await page("return text('.md-pbody')")
await page("const i = q('[data-k=size0]'); i.focus(); i.value = '3000'; i.dispatchEvent(new Event('change')); i.blur()"); await wait(500); out.edited = await page("return [M.model().parts[1].size[0], modelQuantities.table(modelKit, M.built()).find(r => r.id === 'far').size[0]]")
await key('z', 'KeyZ', 90, 2); await wait(400); out.undone = await page("return M.model().parts[1].size[0]")
out.tools = await page("return all('.md-pill-b button').map(b => b.getAttribute('aria-label'))"); return out
""", no3d=True)
        self.assertIn("can't draw 3D", out["said"])
        self.assertEqual((out["rows"], out["edited"], out["undone"]), (4, [3000, 3000], 1000))
        self.assertIn("1,000 \u00d7 1,000 \u00d7 1,000", out["size"])
        self.assertEqual(out["tools"], ["Undo", "Redo", "Ask Hermes"])


if __name__ == "__main__":
    unittest.main()
