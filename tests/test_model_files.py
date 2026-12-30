"""Mesh files in the 3D model page, in headless Chrome: FBX, Collada, 3MF and glTF with their elements, files made to do harm,
and what of the page's state lasts (selection, camera, section, hidden parts) when Hermes writes a new version."""

import base64
import io
import json
import struct
import unittest
import zipfile
import zlib

import _browser as B
from hermes_artifacts import model_reads, store

CORNERS = [(x, y, z) for z in (0, 1) for y in (0, 1) for x in (0, 1)]
FACES = [(0, 2, 1), (1, 2, 3), (4, 5, 6), (5, 7, 6), (0, 1, 4), (1, 5, 4), (2, 6, 3), (3, 6, 7), (0, 4, 2), (2, 4, 6), (1, 3, 5), (3, 7, 5)]


def gltf(nodes, roots, meshes=None, buffer_uri=None, **more):
    """A glTF of 1 m boxes: mesh 0 one piece, mesh 1 two (each material its own primitive)."""
    points = b"".join(struct.pack("<3f", *c) for c in CORNERS)
    faces = b"".join(struct.pack("<3H", *f) for f in FACES)
    doc = {"asset": {"version": "2.0"}, "scene": 0, "scenes": [{"nodes": roots}], "nodes": nodes,
           "meshes": meshes or [{"primitives": [{"attributes": {"POSITION": 0}, "indices": 1}]},
                                {"name": "Two", "primitives": [{"attributes": {"POSITION": 0}, "indices": 1}, {"attributes": {"POSITION": 0}, "indices": 1}]}],
           "accessors": [{"bufferView": 0, "componentType": 5126, "count": 8, "type": "VEC3", "min": [0, 0, 0], "max": [1, 1, 1]},
                         {"bufferView": 1, "componentType": 5123, "count": 36, "type": "SCALAR"}],
           "bufferViews": [{"buffer": 0, "byteLength": len(points)}, {"buffer": 0, "byteOffset": len(points), "byteLength": len(faces)}],
           "buffers": [{"byteLength": len(points + faces), "uri": buffer_uri or "data:application/octet-stream;base64," + base64.b64encode(points + faces).decode()}], **more}
    return json.dumps(doc).encode()


def glb(text):
    doc = json.loads(text)
    body = base64.b64decode(doc["buffers"][0].pop("uri").split(",")[1])
    head = json.dumps(doc).encode()
    head += b" " * (-len(head) % 4)
    body += b"\0" * (-len(body) % 4)
    return (struct.pack("<4sII", b"glTF", 2, 28 + len(head) + len(body)) + struct.pack("<I4s", len(head), b"JSON") + head
            + struct.pack("<I4s", len(body), b"BIN\0") + body)


FRAME = glb(gltf([
    {"name": "Frame", "children": [1, 2, 3, 4], "extras": {"Mark": "W-01", "part": True, "edges": True, "partId": "evil"}},
    {"name": "Glass", "mesh": 0},
    {"name": "Glass", "mesh": 0, "translation": [2, 0, 0], "extras": {"Pset": {"FireRating": "EI 60"}}},
    {"name": "a/b", "mesh": 1, "translation": [4, 0, 0]},
    {"name": "Empty"},
    {"mesh": 1, "translation": [0, 3, 0]}], [0, 5]))
FRAME_KEYS = ["Frame", "Frame/Glass", "Frame/Glass~2", "Frame/a_b", "Two"]


def fbx_node(name, props=(), children=()):
    return (name, props, children)


def fbx_bytes(nodes, version=7400):
    """A binary FBX of nodes (name, props, children); a bytes prop is written as it is (a ready-made array)."""
    def prop(v):
        if isinstance(v, bytes):
            return v
        if isinstance(v, str):
            return b"S" + struct.pack("<I", len(v.encode())) + v.encode()
        return (b"D" + struct.pack("<d", v)) if isinstance(v, float) else b"L" + struct.pack("<q", v)

    def write(node, at):
        name, props, children = node
        body = b"".join(prop(v) for v in props)
        start = at + 13 + len(name)
        inner, pos = b"", start + len(body)
        for child in children:
            piece = write(child, pos)
            inner += piece
            pos += len(piece)
        if children:
            inner += b"\0" * 13
            pos += 13
        return struct.pack("<IIIB", pos, len(props), len(body), len(name)) + name.encode() + body + inner
    out = b"Kaydara FBX Binary  \0\x1a\0" + struct.pack("<I", version)
    for node in nodes:
        out += write(node, len(out))
    return out + b"\0" * 200  # the end mark and the footer


def fbx_array(kind, values, stated=None, packed=None):
    raw = b"".join(struct.pack("<" + {"d": "d", "i": "i", "l": "q", "f": "f"}[kind], v) for v in values)
    data = zlib.compress(raw) if packed is None else packed
    return kind.encode() + struct.pack("<III", len(values) if stated is None else stated, 1, len(data)) + data


def fbx_box(array=None):
    corners = fbx_array("d", [float(v) for c in CORNERS for v in c])
    faces = fbx_array("i", [i for a, b, c in FACES for i in (a, b, ~c)])
    unit = fbx_node("Properties70", (), [fbx_node("P", ("UnitScaleFactor", "double", "Number", "", 100.0)), fbx_node("P", ("UpAxis", "int", "Integer", "", 1))])
    return fbx_bytes([
        fbx_node("GlobalSettings", (), [unit]),
        fbx_node("Objects", (), [
            fbx_node("Geometry", (1, "Box\0\x01Geometry", "Mesh"), [fbx_node("Vertices", (array or corners,)), fbx_node("PolygonVertexIndex", (faces,))]),
            fbx_node("Model", (2, "Mullion 1\0\x01Model", "Mesh"), [fbx_node("Properties70", (), [fbx_node("P", ("Lcl Translation", "Lcl Translation", "", "A", 0.0, 0.0, 0.0))])])]),
        fbx_node("Connections", (), [fbx_node("C", ("OO", 1, 2)), fbx_node("C", ("OO", 2, 0))])])


def fbx_turning(angle):
    """A box that turns by `angle` degrees between its two keys."""
    def curve(number, value):
        return fbx_node("AnimationCurve", (number, "\0\x01AnimCurve", ""), [
            fbx_node("KeyTime", (fbx_array("l", [0, 46186158000]),)), fbx_node("KeyValueFloat", (fbx_array("f", [0, value]),))])
    return fbx_bytes([
        fbx_node("Objects", (), [
            fbx_node("Geometry", (1, "Box\0\x01Geometry", "Mesh"), [fbx_node("Vertices", (fbx_array("d", [float(v) for c in CORNERS for v in c]),)),
                                                                     fbx_node("PolygonVertexIndex", (fbx_array("i", [i for a, b, c in FACES for i in (a, b, ~c)]),))]),
            fbx_node("Model", (2, "Door\0\x01Model", "Mesh"), [fbx_node("Properties70", (), [fbx_node("P", ("Lcl Translation", "Lcl Translation", "", "A", 0.0, 0.0, 0.0))])]),
            fbx_node("AnimationStack", (3, "Take\0\x01AnimStack", ""), [fbx_node("Version", (100,))]), fbx_node("AnimationLayer", (4, "Layer\0\x01AnimLayer", ""), [fbx_node("Version", (100,))]),
            fbx_node("AnimationCurveNode", (5, "R\0\x01AnimCurveNode", ""), [fbx_node("Version", (100,))]), curve(6, angle), curve(7, 0), curve(8, 0)]),
        fbx_node("Connections", (), [fbx_node("C", c) for c in [
            ("OO", 1, 2), ("OO", 2, 0), ("OO", 4, 3), ("OO", 5, 4), ("OP", 5, 2, "Lcl Rotation"), ("OP", 6, 5, "d|X"), ("OP", 7, 5, "d|Y"), ("OP", 8, 5, "d|Z")]])])


def ply(kind, vertices=None, faces=None, body=None):
    """A PLY box; vertices, faces: the counts its header gives."""
    head = f"ply\nformat {kind} 1.0\nelement vertex {len(CORNERS) if vertices is None else vertices}\n" + "".join(f"property float {axis}\n" for axis in "xyz")
    head += f"element face {len(FACES) if faces is None else faces}\nproperty list uchar int vertex_indices\nend_header\n"
    if body is None and kind == "ascii":
        body = "".join("%d %d %d\n" % c for c in CORNERS).encode() + "".join("3 %d %d %d\n" % f for f in FACES).encode()
    elif body is None:
        body = b"".join(struct.pack("<3f", *c) for c in CORNERS) + b"".join(struct.pack("<B3i", 3, *f) for f in FACES)
    return head.encode() + body


def dae(library_nodes="", scene='<node id="n" name="Column A"><instance_geometry url="#g"/></node>', head=""):
    points = " ".join(str(v) for c in CORNERS for v in c)
    faces = " ".join(str(i) for f in FACES for i in f)
    return f"""<?xml version="1.0"?>{head}<COLLADA xmlns="http://www.collada.org/2005/11/COLLADASchema" version="1.4.1"><asset><unit name="meter" meter="1"/><up_axis>Z_UP</up_axis></asset>
<library_images><image id="im"><init_from>textures/brick%20wall.png</init_from></image></library_images>
<library_effects><effect id="e"><profile_COMMON><newparam sid="s"><surface type="2D"><init_from>im</init_from></surface></newparam><newparam sid="t"><sampler2D><source>s</source></sampler2D></newparam>
<technique sid="c"><lambert><diffuse><texture texture="t" texcoord="UV"/></diffuse></lambert></technique></profile_COMMON></effect></library_effects>
<library_materials><material id="m" name="Brick"><instance_effect url="#e"/></material></library_materials>
<library_geometries><geometry id="g"><mesh><source id="p"><float_array id="pa" count="24">{points}</float_array><technique_common><accessor source="#pa" count="8" stride="3"><param name="X" type="float"/><param name="Y" type="float"/><param name="Z" type="float"/></accessor></technique_common></source>
<vertices id="v"><input semantic="POSITION" source="#p"/></vertices><triangles count="12" material="mm"><input semantic="VERTEX" source="#v" offset="0"/><p>{faces}</p></triangles></mesh></geometry></library_geometries>
<library_nodes>{library_nodes}</library_nodes><library_visual_scenes><visual_scene id="s">{scene}</visual_scene></library_visual_scenes><scene><instance_visual_scene url="#s"/></scene></COLLADA>""".encode()


def threemf(objects=None, build='<item objectid="1"/>', head="", extra=None):
    points = "".join(f'<vertex x="{x * 10}" y="{y * 10}" z="{z * 10}"/>' for x, y, z in CORNERS)
    faces = "".join(f'<triangle v1="{a}" v2="{b}" v3="{c}"/>' for a, b, c in FACES)
    objects = objects or f'<object id="1" type="model" name="Bracket"><mesh><vertices>{points}</vertices><triangles>{faces}</triangles></mesh></object>'
    model = f'<?xml version="1.0"?>{head}<model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources>{objects}</resources><build>{build}</build></model>'
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("_rels/.rels", '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="r" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>')
        z.writestr("3D/3dmodel.model", model)
        for name, data in (extra or {}).items():
            z.writestr(name, data)
    return out.getvalue()


OPEN = "for (let i = 0; i < 400; i++) { if (await api.top('!!window.__events && window.__events.some(e => e.event === \"ready\")')) break; await api.sleep(50) }\nif (!await api.frame('__model.state().glOK')) return null\n"
READ = r"""
const files = FILES_, out = {}
for (const [name, data] of Object.entries(files)) out[name] = await api.frame(`(async () => {
  const bytes = Uint8Array.from(atob(${JSON.stringify(data)}), c => c.charCodeAt(0)), t = performance.now()
  try {
    const r = await modelKit.importMesh(${JSON.stringify(name.split(':').pop())}, bytes), s = r.bbox.max.map((v, i) => Math.round((v - r.bbox.min[i]) * 1000) / 1000)
    const again = await modelFiles.parse(r.kept.ext, r.kept.bytes, new THREE.MeshStandardMaterial())
    return { triangles: r.triangles, size: s, unit: r.unit, outside: r.outside, keys: r.elements.map(e => e.key), props: r.elements.map(e => e.props), kept: r.kept.ext, keptKeys: again.elements.map(e => e.key) }
  } catch (e) { return { code: e.code || null, error: String(e.message).slice(0, 200), ms: Math.round(performance.now() - t) } }
})()`)
return out
"""


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
class ModelFilesTests(unittest.TestCase):
    def setUp(self):
        self.host = B.Host()
        self.addCleanup(self.host.close)

    def run_page(self, aid, script, **query):
        r = B.drive(f"await api.size(1000, 700); await api.go({json.dumps(self.host.url(aid, **query))}, 0)\n" + OPEN + script)
        self.assertIsNone(r.get("err"), r)
        if r["out"] is None:
            self.skipTest("no WebGL in this Chrome")
        self.assertEqual(r["logs"], [])
        return r["out"]

    def read(self, files):
        aid = store.publish(type="model", title="Files", files={"model.json": {"parts": [{"id": "b", "kind": "box", "size": [1, 1, 1]}]}})["id"]
        return self.run_page(aid, READ.replace("FILES_", json.dumps({k: base64.b64encode(v).decode() for k, v in files.items()})))

    def test_formats(self):
        nodes = [{"name": "Wall", "mesh": 0}]
        out = self.read({
            "a.gltf": gltf(nodes, [0]), "a.fbx": fbx_box(), "a.dae": dae(), "a.3mf": threemf(), "frame.glb": FRAME,
            "a.obj": b"mtllib shop/steel.mtl\no Post\nv 0 0 0\nv 10 0 0\nv 0 10 0\nf 1 2 3\no Rail\nv 0 0 5\nv 10 0 5\nv 0 10 5\nf 4 5 6\n",
            "tex.gltf": gltf(nodes, [0], meshes=[{"primitives": [{"attributes": {"POSITION": 0}, "indices": 1, "material": 0}]}],
                             images=[{"uri": "https://example.com/x/secret%20wall.png?token=1"}], textures=[{"source": 0}], materials=[{"pbrMetallicRoughness": {"baseColorTexture": {"index": 0}}}])})
        def is_box(name, size, keys, **more):
            got = out[name]
            self.assertNotIn("error", got, name)
            self.assertEqual((got["triangles"], got["keys"], got["keptKeys"]), (12, keys, keys), name)
            for a, b in zip(got["size"], size):
                self.assertAlmostEqual(a, b, delta=0.01, msg=name)
            for key, value in more.items():
                self.assertEqual(got[key], value, name)
        is_box("a.gltf", [1000] * 3, ["Wall"], kept="glb", outside=[])
        is_box("a.fbx", [1000] * 3, ["Mullion 1"], kept="glb", outside=[])
        is_box("a.dae", [1000] * 3, ["Column A"], kept="glb", outside=["brick wall.png"])
        is_box("a.3mf", [10] * 3, ["Bracket"], kept="3mf", outside=[])
        is_box("tex.gltf", [1000] * 3, ["Wall"], outside=["secret wall.png"])
        self.assertEqual((out["a.obj"]["keys"], out["a.obj"]["outside"]), (["Post", "Rail"], ["steel.mtl"]))
        self.assertEqual(out["frame.glb"]["keys"], FRAME_KEYS)
        self.assertEqual(out["frame.glb"]["props"][0], {"Mark": "W-01", "part": True, "edges": True, "partId": "evil"})
        self.assertEqual([e["key"] for e in model_reads.gltf_elements(model_reads.gltf_json(FRAME))], FRAME_KEYS)  # the same keys on both sides

    def test_files_made_to_do_harm(self):
        doubling = "".join(f'<node id="n{i}"><instance_node url="#n{i + 1}"/><instance_node url="#n{i + 1}"/></node>' for i in range(30)) + '<node id="n30"><instance_geometry url="#g"/></node>'
        doubled = "".join(f'<object id="{i}" type="model"><components><component objectid="{i + 1}"/><component objectid="{i + 1}"/></components></object>' for i in range(2, 32))
        big = json.loads(gltf([{"mesh": 0}], [0]))
        big["accessors"][0]["count"] = 2 ** 31
        deep = [{"children": [i + 1]} for i in range(200)] + [{"mesh": 0}]
        out = self.read({
            "own child:x.glb": glb(gltf([{"children": [1]}, {"children": [0], "mesh": 0}], [0])), "huge count:x.glb": glb(json.dumps(big)), "deep:x.glb": glb(gltf(deep, [0])),
            "outside buffer:x.gltf": gltf([{"mesh": 0}], [0], buffer_uri="shapes.bin"), "short:x.stl": b"\0" * 80 + struct.pack("<I", 4_000_000_000) + b"\0" * 50,
            "doubling:x.dae": dae(doubling, '<node><instance_node url="#n0"/></node>'), "itself:x.dae": dae('<node id="a"><instance_node url="#a"/></node>', '<node><instance_node url="#a"/></node>'),
            "entity:x.dae": dae(head='<!DOCTYPE x [<!ENTITY a "aaaa">]>'), "doubling:x.3mf": threemf(doubled + '<object id="32" type="model"><mesh><vertices/><triangles/></mesh></object>', '<item objectid="2"/>'),
            "entity:x.3mf": threemf(head='<!DOCTYPE x [<!ENTITY a "aaaa">]>'), "bomb:x.3mf": threemf(extra={"Metadata/x.bin": b"\0" * (260 * 1024 * 1024)}),
            "stated:x.fbx": fbx_box(fbx_array("d", [], stated=2 ** 31)), "bomb:x.fbx": fbx_box(fbx_array("d", [], stated=24, packed=zlib.compress(b"\0" * (300 * 1024 * 1024), 9))),
            "cut:x.fbx": fbx_box()[:200], "native:x.rvt": b"\0" * 100, "junk:x.3mf": b"PK junk"})
        want = {"own child:x.glb": "broken", "huge count:x.glb": "tooComplex", "deep:x.glb": "tooComplex", "outside buffer:x.gltf": "outsideBuffer", "short:x.stl": "cutShort",
                "doubling:x.dae": "tooComplex", "itself:x.dae": "broken", "entity:x.dae": "xml", "doubling:x.3mf": "tooComplex", "entity:x.3mf": "xml", "bomb:x.3mf": "tooComplex",
                "stated:x.fbx": "tooComplex", "bomb:x.fbx": "tooComplex", "cut:x.fbx": "broken", "native:x.rvt": "native", "junk:x.3mf": "broken"}
        self.assertEqual({k: v.get("code", v) for k, v in out.items()}, want)
        slow = {k: v["ms"] for k, v in out.items() if v["ms"] > 3000}
        self.assertEqual(slow, {})

    def test_a_count_the_file_can_not_hold(self):
        """A number in the file is checked before memory is taken for it, or a loop runs to it."""
        def changed(change, build=lambda doc: json.dumps(doc).encode()):
            doc = json.loads(gltf([{"mesh": 0}], [0]))
            change(doc)
            return build(doc)

        negative = changed(lambda d: (d["accessors"][0].update(count=40_000_000), d["accessors"].append({"componentType": 5126, "count": -40_000_000, "type": "VEC3"})))
        half = changed(lambda d: d["accessors"][0].update(count=7.5))
        zeros = changed(lambda d: d["accessors"].append({"componentType": 5126, "count": 6_000_000, "type": "VEC3"}))
        packed = changed(lambda d: d["bufferViews"].append({"buffer": 0, "byteLength": 1, "extensions": {"EXT_meshopt_compression": {"buffer": 0, "byteLength": 1, "count": -5, "byteStride": 4, "mode": "TRIANGLES"}}}))
        box = dae().decode()
        polygons = box.replace('<triangles count="12"', '<polylist count="12"').replace("</triangles>", "</polylist>").replace("<p>", "<vcount>" + "3 " * 12 + "</vcount><p>")
        weights = '<library_controllers><controller id="c"><skin source="#g"><vertex_weights count="1"><vcount>4000000000</vcount><v>0 0</v></vertex_weights></skin></controller></library_controllers><library_nodes>'
        good = {"ply:x.ply": ply("binary_little_endian"), "text:x.ply": ply("ascii"), "polygons:x.dae": polygons.encode(), "turn:x.fbx": fbx_turning(720)}
        bad = {
            "negative:x.gltf": (negative, "broken"), "negative:x.glb": (glb(negative), "broken"), "half:x.gltf": (half, "broken"), "zeros:x.gltf": (zeros, "tooComplex"), "packed:x.gltf": (packed, "broken"),
            "no properties:x.ply": (b"ply\nformat binary_little_endian 1.0\nelement vertex 100000000\nend_header\n", "cutShort"),
            "vertices:x.ply": (ply("binary_little_endian", vertices=100_000_000), "cutShort"), "faces:x.ply": (ply("binary_big_endian", faces=2 ** 40), "cutShort"),
            "text:x.ply": (ply("ascii", faces=10 ** 9), "cutShort"), "negative:x.ply": (ply("ascii", vertices=-5), "broken"), "no header:x.ply": (b"ply\n" + b"comment\n" * 20_000, "broken"),
            "triangles:x.dae": (box.replace('count="12"', 'count="4000000"').encode(), "cutShort"), "negative:x.dae": (box.replace('count="12"', 'count="-12"').encode(), "broken"),
            "count:x.dae": (polygons.replace('count="12"', 'count="999999999999"').encode(), "cutShort"), "corners:x.dae": (polygons.replace("<vcount>3 ", "<vcount>4000000000 ").encode(), "cutShort"),
            "offset:x.dae": (box.replace('source="#v" offset="0"', 'source="#v" offset="-1"').encode(), "broken"), "stride:x.dae": (box.replace('stride="3"', 'stride="900000000"').encode(), "broken"),
            "weights:x.dae": (box.replace("<library_nodes>", weights).encode(), "cutShort"), "turn:x.fbx": (fbx_turning(1e15), "tooComplex")}
        for name, out in self.read(good).items():
            self.assertEqual(out.get("triangles"), 12, (name, out))
        out = self.read({name: data for name, (data, _) in bad.items()})
        self.assertEqual({name: got.get("code", got) for name, got in out.items()}, {name: code for name, (_, code) in bad.items()})
        self.assertEqual({name: got["ms"] for name, got in out.items() if got["ms"] > 1000}, {})

    def test_elements_and_state(self):
        model = {"parts": [{"id": "frame", "kind": "file", "src": "meshes/frame.glb", "mirror": "x"}, {"id": "box", "kind": "box", "size": [100, 100, 100], "tag": "skin", "mirror": "y"},
                           {"id": "other", "kind": "box", "size": [100, 100, 100], "at": [0, 0, 9000]}]}
        aid = store.publish(type="model", title="Frame", files={"model.json": model, "meshes/frame.glb": {"base64": base64.b64encode(FRAME).decode()}})["id"]
        script = r"""
await api.sleep(600)
const page = e => api.frame('(async () => { const M = __model, vis = id => M.objectsOf(id).map(o => { for (; o; o = o.parent) if (!o.visible) return false; return true }), wait = ms => new Promise(r => setTimeout(r, ms));' + e + '})()')
const out = {}
out.copies = await page('return [M.objectsOf("frame").length, M.objectsOf("frame/Frame/Glass~2").length, M.exists("frame/Frame/nothing")]')
out.isolate = await page('M.setSel(["frame/Frame/Glass"]); M.isolate(); return { glass: vis("frame/Frame/Glass"), second: vis("frame/Frame/Glass~2"), two: vis("frame/Two"), box: vis("box") }')
out.unisolate = await page('M.isolate(); return vis("box")')
await page('M.setSel(["frame/Frame/Glass~2"]); M.toggleHidden(["frame/Frame/Glass~2"]); await wait(500)')
out.hidden = await page('return { hide: M.model().parts[0].hide, vis: vis("frame/Frame/Glass~2"), other: vis("frame/Frame/Glass") }')
out.undo = await page('M.undo(); await wait(500); const r = { hide: M.model().parts[0].hide || null, vis: vis("frame/Frame/Glass~2") }; M.redo(); await wait(500); return r')
out.explode = await page('const y = () => M.objectsOf("box").map(o => o.position.y), a = y(); M.explode(1); const b = y(); M.explode(0); return [a, b, y()]')
out.view = await page('M.setSel(["frame/Frame/Glass"]); M.applyView({ cam: [9000, -9000, 7000], target: [1000, 0, 500], section: { axis: "z", at: 700 }, layersOff: ["skin"], hide: ["other"] }, false); await wait(200); return M.viewState()')
await page('M.saveView("Glass detail"); await wait(200)')
out.saved = await page('return M.model().views')
await api.sleep(2500)
out.saves = await api.top('window.__ops.filter(o => o.op === "save").length')
out.dirty = await page('return M.state().dirty')
return out
"""
        out = self.run_page(aid, script)
        self.assertEqual(out["copies"], [2, 2, False])
        self.assertEqual(out["isolate"], {"glass": [True, True], "second": [False, False], "two": [False, False], "box": [False, False]})
        self.assertEqual(out["unisolate"], [True, True])
        self.assertEqual(out["hidden"], {"hide": ["Frame/Glass~2"], "vis": [False, False], "other": [True, True]})
        self.assertEqual(out["undo"], {"hide": None, "vis": [True, True]})
        before, apart, after = out["explode"]
        self.assertEqual(before, after)
        self.assertGreater(abs(apart[0] - before[0]), 1)
        self.assertGreater(abs(apart[1] - before[1]), 1)  # the mirrored copy moves too
        view = out["view"]
        self.assertEqual((view["select"], view["hide"], view["layersOff"], view["section"]["axis"], round(view["section"]["at"])), (["frame/Frame/Glass"], ["other"], ["skin"], "z", 700))
        self.assertEqual([round(v) for v in view["cam"]], [9000, -9000, 7000])
        self.assertEqual((out["saved"][0]["name"], out["saved"][0]["section"], out["saved"][0]["layersOff"]), ("Glass detail", {"axis": "z", "at": 700}, ["skin"]))
        self.assertGreater(out["saves"], 0)
        self.assertFalse(out["dirty"])

        # Hermes edits: the next page gets the last one's snapshot; what is gone falls away, the rest stays
        model["parts"] = [{**model["parts"][0]}, {**model["parts"][1], "size": [200, 100, 100]}]
        store.publish(aid=aid, type="model", files={"model.json": model}, base=True)
        carried = json.dumps({"view": {**view, "dims": False}, "show": "null", "tab": "props", "opened": {"frame": True}})
        look = "await api.sleep(500)\nreturn { view: await api.frame('__model.viewState()'), dims: await api.frame('__model.state().dims'), rows: await api.frame('[...document.querySelectorAll(\".md-orow\")].map(r => r.dataset.id)') }"
        out = self.run_page(aid, look, hot=carried)
        self.assertEqual((out["view"]["select"], out["view"]["hide"], out["view"]["layersOff"]), (["frame/Frame/Glass"], [], ["skin"]))
        self.assertEqual([round(v) for v in out["view"]["cam"]], [9000, -9000, 7000])
        self.assertEqual(round(out["view"]["section"]["at"]), 700)
        self.assertFalse(out["dims"])
        self.assertEqual(out["rows"], ["frame", "frame/Frame", "frame/Two", "box"])

        # the outline finds an element by a property of its file; of many rows only those in view are drawn
        find = """
const rows = () => api.frame('[...document.querySelectorAll(".md-orow")].map(r => r.dataset.id)')
await api.frame('(() => { const f = document.querySelector(".md-find"); f.value = "ei 60"; f.dispatchEvent(new Event("input")) })()')
const found = await rows()
await api.frame('(() => { const f = document.querySelector(".md-find"); f.value = ""; f.dispatchEvent(new Event("input")); for (let i = 0; i < 500; i++) __model.model().parts.push({ id: "n" + i, kind: "box", size: [1, 1, 1] }); __model.setSel(["n0"], true) })()')
const top = (await rows()).length
await api.frame('document.querySelector(".md-treebox").scrollTop = 1e6'); await api.sleep(300)
return { found, top, end: (await rows()).pop() }
"""
        out = self.run_page(aid, find, hot=carried)
        self.assertEqual((out["found"], out["end"]), (["frame/Frame/Glass~2"], "n499"))
        self.assertLess(out["top"], 100)

        # ... unless it asks for a view: that one goes on top
        model["show"] = {"cam": [100, -5000, 100], "target": [0, 0, 0], "isolate": ["frame/Two"], "section": None}
        store.publish(aid=aid, type="model", files={"model.json": model}, base=True)
        out = self.run_page(aid, "await api.sleep(1000)\n" + look, hot=carried)
        self.assertEqual((out["view"]["isolate"], out["view"]["section"], [round(v) for v in out["view"]["cam"]]), (["frame/Two"], None, [100, -5000, 100]))

    def test_the_cut_is_picked_not_what_it_removed(self):
        aid = store.publish(type="model", title="Cut", files={"model.json": {"parts": [{"id": "low", "kind": "box", "size": [1000, 1000, 1000]}, {"id": "high", "kind": "box", "size": [1000, 1000, 1000], "at": [0, 0, 1500]}]}})["id"]
        out = self.run_page(aid, r"""
return await api.frame(`(async () => { const M = __model, wait = ms => new Promise(r => setTimeout(r, ms)); M.setView('top'); await wait(700); const c = document.querySelector('.md-canvas').getBoundingClientRect(), at = () => { const p = M.pick(c.left + c.width / 2, c.top + c.height / 2); return p && [p.id, Math.round(p.hit.point.z), !!p.hit.cut] };
const whole = at(); M.applyView({ section: { axis: 'z', at: 2000 } }); const high = at(); M.applyView({ section: { axis: 'z', at: 1200 } }); const between = at(); M.applyView({ section: { axis: 'z', at: 400 } }); return { whole, high, between, low: at() } })()`)
""")
        self.assertEqual(out, {"whole": ["high", 2500, False], "high": ["high", 2000, True], "between": ["low", 1000, False], "low": ["low", 400, True]})

    def test_amounts_reach_hermes(self):
        aid = store.publish(type="model", title="Amounts", files={"model.json": {"parts": [
            {"id": "beam", "kind": "box", "size": [2000, 100, 200], "tag": "steel", "mat": "steel", "array": {"n": 3, "d": [0, 500, 0]}},
            {"id": "frame", "kind": "file", "src": "meshes/frame.glb"}]}, "meshes/frame.glb": {"base64": base64.b64encode(FRAME).decode()}})["id"]
        self.assertRaises(store.Refusal, model_reads.table, aid, model_reads.TAKEOFF, 1)
        self.run_page(aid, "for (let i = 0; i < 40 && !await api.top('window.__ops.some(o => o.op === \"storage.set\" && o.args.key === \"model:quantities\")'); i++) await api.sleep(200)\nawait api.sleep(300)\nreturn true")
        rows = [line.split("\t") for line in model_reads.table(aid, model_reads.TAKEOFF, 1).splitlines()]
        beam = next(r for r in rows if r[0] == "beam")
        self.assertEqual(beam[2:10], ["box", "steel", "steel", "3", "0.04", "1.24", "2", "2000 x 100 x 200"])
        glass = next(r for r in rows if r[0] == "frame/Frame/Glass~2")
        self.assertEqual((glass[2], glass[6], glass[9]), ("element", "1", "1000 x 1000 x 1000"))
        self.assertIn(["steel", "3", "0.12", "3.72", "6", "", ""], rows)

    def test_built_round_shapes_are_exact_everywhere(self):
        """The panel, takeoff.tsv and what ha_check gets of the selection hold the radii's figures; a shape without a formula says it is rough."""
        aid = store.publish(type="model", title="Round", files={"model.json": {"parts": [
            {"id": "post", "kind": "cyl", "r": 200, "h": 3000}, {"id": "bent", "kind": "sweep", "profile": {"circle": [0, 0, 50]}, "path": [[1000, 0, 0], [2000, 0, 0], [2000, 1000, 0]]}]}})["id"]
        out = self.run_page(aid, r"""
const page = e => api.frame('(async () => { const M = __model, wait = ms => new Promise(r => setTimeout(r, ms)); ' + e + '})()')
for (let i = 0; i < 40 && !await api.top('window.__ops.some(o => o.op === "storage.set" && o.args.key === "model:quantities")'); i++) await api.sleep(200)
const shown = id => page(`M.setSel(["${id}"]); await wait(300); return document.body.innerText`)
const out = { post: await shown('post'), bent: await shown('bent') }
await page('M.setSel(["post", "bent"])'); await api.sleep(1500)
out.view = await api.top('window.__ops.filter(o => o.op === "view").pop()')
return out
""", lang="en")
        self.assertIn("0.376991", out["post"])
        self.assertIn("4.02124", out["post"])
        self.assertNotIn("\u2248", out["post"])
        self.assertIn("\u2248", out["bent"])
        self.assertIn("are approximate", out["bent"])
        post, bent = out["view"]["args"]["context"]["selection"]
        self.assertEqual((post["size_mm"], post["area_m2"], post["volume_m3"], post.get("approximate")), ([400, 400, 3000], 4.02124, 0.376991, None))
        self.assertTrue(bent["approximate"])
        rows = {line.split("\t")[0]: line.split("\t") for line in model_reads.table(aid, model_reads.TAKEOFF, 1).splitlines()}
        self.assertEqual(rows["post"][6:10], ["0.376991", "4.02124", "3", "400 x 400 x 3000"])
        self.assertTrue(rows["bent"][6].startswith("~"), rows["bent"])

    def test_a_reference_counts_every_copy(self):
        """A reference to a group of three posts, set four times: the panel, takeoff.tsv and what ha_check gets of the selection say
        how many and give the totals; the size is one piece's."""
        aid = store.publish(type="model", title="Copies", files={"model.json": {"parts": [
            {"id": "bay", "kind": "group", "parts": [{"id": "post", "kind": "box", "size": [100, 100, 1000], "array": {"n": 3, "d": [500, 0, 0]}}, {"id": "spare", "kind": "box", "size": [100, 100, 1000], "at": [0, 300, 0], "hidden": True}]},
            {"id": "bays", "kind": "ref", "of": "bay", "at": [0, 2000, 0], "tag": "steel", "array": {"n": 2, "d": [0, 900, 0]}, "mirror": "x"}]}})["id"]
        text = self.run_page(aid, r"""
for (let i = 0; i < 40 && !await api.top('window.__ops.some(o => o.op === "storage.set" && o.args.key === "model:quantities")'); i++) await api.sleep(200)
const text = await api.frame('(async () => { __model.setSel(["bays"]); await new Promise(r => setTimeout(r, 300)); return document.querySelector("#md-panel").innerText })()')
await api.sleep(1500)
return [text, await api.top('window.__ops.filter(o => o.op === "view").pop().args.context.selection[0]')]
""", lang="en")
        text, selected = text
        self.assertRegex(text, r"Count\s+4\s+Size of one\s+1,100 \u00d7 100 \u00d7 1,000 mm\s+Total area \(m\u00b2\)\s+5\.04\s+Total volume \(m\u00b3\)\s+0\.12\s")
        self.assertEqual({k: v for k, v in selected.items() if k not in ("id", "kind", "tag")}, {"count": 4, "size_of_one_mm": [1100, 100, 1000], "total_area_m2": 5.04, "total_volume_m3": 0.12})
        rows = [line.split("\t") for line in model_reads.table(aid, model_reads.TAKEOFF, 1).splitlines()]
        self.assertEqual(next(r for r in rows if r[0] == "bays")[5:10], ["4", "0.03", "1.26", "1.1", "1100 x 100 x 1000"])
        self.assertEqual(next(r for r in rows if r[0] == "bays")[12:], ["0.12", "5.04"])
        self.assertIn(["steel", "4", "0.12", "5.04", "4.4", "", ""], rows)

    def test_objects_of_an_obj_file_move_apart(self):
        corners = [(x, y, z) for z in (0, 100) for y in (0, 200) for x in (0, 300)]
        faces = [(1, 3, 4, 2), (5, 6, 8, 7), (1, 2, 6, 5), (3, 7, 8, 4), (1, 5, 7, 3), (2, 4, 8, 6)]
        blocks = ""
        for name, shift, start in (("Block", 0, 0), ("T\u00f6mb2", 400, 8)):
            blocks += f"o {name}\n" + "".join(f"v {x + shift} {y} {z}\n" for x, y, z in corners)
            blocks += "".join("f " + " ".join(str(corner + start) for corner in face) + "\n" for face in faces)
        aid = store.publish(type="model", title="Blocks", files={"model.json": {"parts": [{"id": "blocks", "kind": "file", "src": "meshes/blocks.obj"}]}, "meshes/blocks.obj": blocks})["id"]
        out = self.run_page(aid, r"""
return await api.frame(`(async () => { const M = __model, ids = M.built()._records[0].elements.map(e => 'blocks/' + e.key), at = () => ids.map(id => Math.round(new THREE.Box3().setFromObject(M.objectsOf(id)[0]).min.x));
const home = at(); M.explode(1); const apart = at(), card = document.querySelector('.md-dock').innerText; M.explode(0); return { home, apart, back: at(), card } })()`)
""", lang="en")
        self.assertEqual(out["home"], [0, 400])
        self.assertEqual(out["back"], out["home"])
        self.assertGreater(out["apart"][1] - out["apart"][0], 500)
        self.assertNotIn("only one piece", out["card"])


class ModelReadsTests(unittest.TestCase):
    def test_elements_table(self):
        aid = store.publish(type="model", title="Frame", files={"model.json": {"parts": [{"id": "frame", "kind": "file", "src": "meshes/frame.glb"}]},
                                                                "meshes/frame.glb": {"base64": base64.b64encode(FRAME).decode()}})["id"]
        rows = [line.split("\t") for line in model_reads.table(aid, model_reads.ELEMENTS, 1).splitlines()]
        self.assertEqual([r[0] for r in rows[2:]], ["frame/" + k for k in FRAME_KEYS])
        self.assertEqual(rows[4], ["frame/Frame/Glass~2", "Glass", "12", "1000 x 1000 x 1000", "Pset.FireRating=EI 60"])
        self.assertEqual(rows[2][2:4], ["48", "5000 x 1000 x 1000"])

    def test_a_file_that_holds_itself_is_said(self):
        doc = json.loads(gltf([{"children": [1]}, {"children": [0], "mesh": 0}], [0]))
        with self.assertRaises(ValueError):
            model_reads.gltf_elements(doc)

    def test_on_screen_is_of_this_artifact_only(self):
        a, b = (store.publish(type="model", title=t, files={"model.json": {"parts": []}})["id"] for t in "ab")
        store.view_set("s-model", a, {"mode": "model", "selected": ["x"], "camera": {"cam": [1, 2, 3]}})
        self.assertEqual(model_reads.on_screen(a, "s-model"), {"camera": {"cam": [1, 2, 3]}})
        self.assertIsNone(model_reads.on_screen(b, "s-model"))
        self.assertIsNone(model_reads.on_screen(a, None))


if __name__ == "__main__":
    unittest.main()
