"""The 3D page's parts that need no browser, run under node: measuring shapes, drawing in few calls, how good a moving frame
is, picking through several sections, and the views as data."""

import json
import shutil
import subprocess
import tempfile
import _tmp  # noqa: F401  (this run's temporary files go in one folder, removed at exit)
import unittest
from pathlib import Path

TYPES = Path(__file__).resolve().parent.parent / "plugin" / "hermes_artifacts" / "types"
NODE = shutil.which("node")

SCRIPT = r"""
globalThis.window = globalThis; globalThis.self = globalThis;
const [bundle, folder] = process.argv.slice(2);
require(bundle);
const K = require(folder + '/build.js'), M = require(folder + '/measuring.js'), P = require(folder + '/picking.js'), Q = require(folder + '/quality.js'), S = require(folder + '/view-state.js');
require(folder + '/drawing.js');
const out = {}, round = (v, d = 1) => Array.isArray(v) ? v.map(x => round(x, d)) : Math.round(v * 10 ** d) / 10 ** d;
const meshOf = o => { let m = null; o.traverse(x => { if (!m && x.isMesh) m = x; }); return m; };
const same = new THREE.Matrix4().elements;
(async () => {
  const built = await K.build({ parts: [
    { id: 'box', kind: 'box', size: [100, 200, 300] },
    { id: 'plate', kind: 'extrude', profile: { rect: [400, 200] }, holes: [{ points: [[150, 70], [200, 70], [200, 120], [150, 120]] }], depth: 10 },
    { id: 'open', kind: 'mesh', v: [[0, 0, 0], [10, 0, 0], [0, 10, 0], [0, 0, 10]], f: [[0, 1, 2], [0, 1, 3]] }] }, {});
  const box = meshOf(built.byId.box), faces = [0, 1, 2, 3, 4, 5].map(k => M.faceAround(box.geometry, k * 2, same));
  out.boxFaces = faces.map(f => [f.length, f[0].length, round(M.areaOf(f))]).sort((a, b) => a[2] - b[2]);
  const plate = meshOf(built.byId.plate);
  let widest = null;
  for (let t = 0; t < M.triangleCount(plate.geometry); t++) { const f = M.faceAround(plate.geometry, t, same); if (f && (!widest || M.areaOf(f) > M.areaOf(widest))) widest = f; }
  out.plateFace = [widest.length, round(M.areaOf(widest))];
  out.twice = round(M.areaOf(M.faceAround(box.geometry, 0, new THREE.Matrix4().makeScale(2, 2, 2).elements)) / M.areaOf(faces[0]));
  const cut = M.cutThrough(box.geometry, same, [0, 0, -1], 120), holed = M.cutThrough(plate.geometry, same, [0, 0, -1], 5);
  out.cut = [cut.length, cut[0].length, round(M.areaOf(cut)), round(M.middleOf(cut))];
  out.holedCut = [holed.length, round(M.areaOf(holed))];
  out.noCut = [M.cutThrough(box.geometry, same, [0, 0, -1], 900), M.cutThrough(meshOf(built.byId.open).geometry, same, [0, 0, -1], 5)];
  out.realEdges = M.realEdges(box.geometry, 0).filter(Boolean).length;
  out.angle = round(M.angle([10, 0, 0], [0, 0, 0], [0, 5, 0]));

  // lengths on a round face: between corners across it only near the true one, along it exact; a disc's face is flat; folds are no round face
  const shapes = await K.build({ parts: [{ id: 'post', kind: 'cyl', r: 100, h: 500 }, { id: 'roof', kind: 'extrude', profile: [[0, 0], [1000, 200], [2000, 0], [2000, -50], [1000, 150], [0, -50]], depth: 300 }] }, {});
  const post = meshOf(shapes.byId.post).geometry, roof = meshOf(shapes.byId.roof).geometry;
  let side = -1, disc = -1;
  for (let t = 0; t < M.triangleCount(post); t++) { if (M.roundFace(post, t, same)) side = t; else disc = t; }
  const lies = M.roundCorners(post, disc, same)[0];
  out.round = [side >= 0, disc >= 0, round(lies.along.map(Math.abs)), M.isRoughLength([0, 0, 0], [0, 0, 500], [lies, lies]), M.isRoughLength([-100, 0, 0], [100, 0, 0], [lies, lies]), M.isRoughLength([0, 0, 0], [100, 0, 0], [null, null])];
  out.roundOutlines = [M.isRoundOutline(M.faceAround(post, disc, same)[0]), M.isRoundOutline(M.cutThrough(post, same, [0, 0, -1], 250)[0]), M.isRoundOutline(faces[0][0])];
  out.folded = Array.from({ length: M.triangleCount(roof) }, (_, t) => M.roundCorners(roof, t, same)).flat().filter(Boolean).length;
  // what a section leaves of a mesh, side by side: also the middle of sides whose ends are both cut away
  const left5 = { normal: new THREE.Vector3(1, 0, 0), constant: -40 }, right5 = { normal: new THREE.Vector3(-1, 0, 0), constant: 60 }, xs = [];
  M.eachUncutEnd(box.geometry, same, [left5, right5], q => xs.push(q[0]));
  out.uncut = [round(Math.min(...xs)), round(Math.max(...xs))];

  // two planes: the ray from above meets the first cut open solid on the plane that opened it
  const ray = new THREE.Raycaster(new THREE.Vector3(40, 90, 1000), new THREE.Vector3(0, 0, -1));
  const plane = (x, y, z, c) => new THREE.Plane(new THREE.Vector3(x, y, z), c), low = plane(0, 0, -1, 120), left = plane(-1, 0, 0, 80), away = plane(1, 0, 0, -90);
  built.root.updateMatrixWorld(true);
  const pick = planes => { const hit = P.pick(built.byId.box, ray, planes, o => !!o.userData.edges); return hit && [round(hit.point.z), hit.cut === low]; };
  out.picks = [pick(null), pick([low]), pick([left, low]), pick([low, away])];
  out.skipped = P.pick(built.root, ray, null, o => o === built.byId.box || !!o.userData.edges).object.name;

  // a big mesh: its picking tree and its coarse copy grow in slices, and its own geometry is back after a cheap frame
  const ball = new THREE.Mesh(new THREE.SphereGeometry(500, 200, 100), new THREE.MeshStandardMaterial()), top = new THREE.Group();
  top.add(ball);
  let slices = 1; while (!P.growTree(ball.geometry, 0)) slices++;
  out.grown = [slices > 5, P.missingTrees(top).length];
  const drawing = window.modelDrawing(THREE), grid = await K.build({ parts: Array.from({ length: 300 }, (_, i) => ({ id: 'p' + i, kind: 'box', size: [10, 10, 10 + i % 7], at: [i * 20, 0, 0], mat: 'steel', mirror: i === 5 ? 'x' : undefined })) }, {});
  const drawn = () => { let n = 0; drawing.group.traverse(o => { if (o.geometry && o.geometry.index) n += o.geometry.index.count; }); return n; };
  grid.root.updateMatrixWorld(true); drawing.sync(grid.root, null);
  const all = drawn();
  grid.byId.p7.visible = false; drawing.sync(grid.root, null);
  out.joined = [drawing.chunkCount() < 10, all - drawn() > 0];
  let kept = 0; grid.root.traverse(o => { if (o.isMesh && o.layers.mask === 2) kept++; });
  out.keptForPicking = kept >= 299;
  drawing.sync(top, null); while (drawing.growCoarse(0));
  const own = ball.geometry, camera = new THREE.PerspectiveCamera(40, 1, 1, 1e5); camera.position.set(0, 0, 3000);
  let during = 0; drawing.drawLess(camera, 900, { edges: false, coarse: true }, () => { during = M.triangleCount(ball.geometry); });
  out.coarse = [during > 500 && during < 39000, ball.geometry === own];

  // the steps go down while frames are slow, never up within a movement, and back only after an easy one
  const q = Q('auto'), steps = [];
  for (let i = 0; i < 9; i++) q.gap(50, i * 50);
  steps.push(q.step()); for (let i = 0; i < 30; i++) q.gap(16, 1000 + i * 16);
  steps.push(q.step()); q.ended(2000); steps.push(q.step());
  for (let i = 0; i < 30; i++) q.gap(16, 90000 + i * 16);
  q.ended(91000); steps.push(q.step());
  const high = Q('high'); high.gap(500, 1); high.rested(900, 2);
  out.quality = [steps, high.moving(), high.heavy(), Q('fast').moving().ratio < 0.5];

  const state = { cam: [1.001, 2, 3], target: [0, 0, 0], section: [{ axis: 'z', at: 5 }, { box: [[0, 0, 0], [1, 1, 1]] }], hide: ['a'], ghost: ['b'], isolate: [], layersOff: [], explode: 0, display: 'shaded', dims: false };
  out.view = S.toView(state, 'v1', 'One');
  out.sections = [S.sections(null).length, S.sections({ axis: 'x', at: 1 }).length, S.sections([{ axis: 'q' }, { normal: [1, 1, 0], at: 2 }]).length, S.sectionOf([]), S.sectionOf([{ axis: 'x' }])];
  const wrong = K.validate({ parts: [], dims: [{ angle: [[0, 0, 0]] }, { area: [[0, 0, 0], [1, 0, 0]] }, { area: [[0, 0, 0], [1, 0, 0], [0, 1, 0]] }], lengths: { unit: 'mile' }, views: [{ section: [{ axis: 'z', at: 1 }, { box: [[0, 0, 0]] }] }] }, {});
  out.refused = wrong.map(p => p.path);
  process.stdout.write(JSON.stringify(out));
})().catch(e => { console.error(e); process.exit(1); });
"""


@unittest.skipUnless(NODE, "node is not installed")
class ModelViewTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with tempfile.TemporaryDirectory() as folder:
            script = Path(folder) / "view.cjs"
            script.write_text(SCRIPT, encoding="utf-8")
            run = subprocess.run([NODE, str(script), str(TYPES / "vendor" / "three.bundle.js"), (TYPES / "model").as_posix()],
                                 capture_output=True, text=True, encoding="utf-8", timeout=120)
        if run.returncode:
            raise AssertionError(run.stderr[-3000:])
        cls.out = json.loads(run.stdout)

    def test_faces_and_cuts_are_measured(self):
        out = self.out
        self.assertEqual(out["boxFaces"], [[1, 4, 20000], [1, 4, 20000], [1, 4, 30000], [1, 4, 30000], [1, 4, 60000], [1, 4, 60000]])
        self.assertEqual(out["plateFace"], [2, 77500])  # the hole is an outline of its own and taken off
        self.assertEqual(out["twice"], 4)
        self.assertEqual(out["cut"], [1, 4, 20000, [50, 100, 120]])
        self.assertEqual(out["holedCut"], [2, 77500])
        self.assertEqual(out["noCut"], [None, None])  # not reached; not closed
        self.assertEqual(out["realEdges"], 2)  # the third is the line across the flat face
        self.assertEqual(out["angle"], 90)

    def test_round_faces_are_told_from_flat_ones(self):
        self.assertEqual(self.out["round"], [True, True, [0, 0, 1], False, True, False])
        self.assertEqual(self.out["roundOutlines"], [True, True, False])
        self.assertEqual(self.out["folded"], 0)
        self.assertEqual(self.out["uncut"], [40, 60])

    def test_several_sections_are_picked_through(self):
        self.assertEqual(self.out["picks"], [[300, False], [120, True], [120, True], None])
        self.assertEqual(self.out["skipped"], "plate")

    def test_a_model_is_drawn_in_few_calls_and_picked_whole(self):
        self.assertEqual(self.out["joined"], [True, True])
        self.assertTrue(self.out["keptForPicking"])
        self.assertEqual(self.out["coarse"], [True, True])
        self.assertEqual(self.out["grown"], [True, 0])

    def test_quality_goes_down_while_moving_and_back_only_later(self):
        down, same, soon, later = self.out["quality"][0]
        self.assertGreater(down, 1)
        self.assertEqual((same, soon), (down, down))  # one that was too slow is not tried again for a minute
        self.assertEqual(later, down - 1)
        self.assertEqual(self.out["quality"][1:], [None, False, True])

    def test_views_as_data(self):
        view = self.out["view"]
        self.assertEqual((view["cam"], view["ghost"], view["dims"], len(view["section"])), ([1, 2, 3], ["b"], False, 2))
        self.assertEqual(self.out["sections"], [0, 1, 1, None, {"axis": "x"}])
        self.assertEqual(self.out["refused"], ["dims[0].angle", "dims[1].area[0]", "lengths.unit", "views[0].section[1].box"])


if __name__ == "__main__":
    unittest.main()
