"""IFC files brought into a 3D model (types/model/ifc.js with the vendored web-ifc): the building's tree, what the file says of
its elements, units, openings, shared shapes, a site far from the origin, the limits, and files made to do harm. The files
are written here; none comes from another program. The converter runs under node, the page's own part in headless Chrome."""

import base64
import hashlib
import json
import math
import re
import shutil
import struct
import subprocess
import tarfile
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import _browser as B
from hermes_artifacts import api, ifc_reader, model_reads, store
from test_ifc_reader import Npm, sends

ROOT = Path(__file__).resolve().parent.parent
TYPES = ROOT / "plugin" / "hermes_artifacts" / "types"
NODE = shutil.which("node")
LIBRARY = TYPES / "vendor" / "web-ifc-api-iife.js"
PACKAGE = ROOT / "tools" / "ifc-bundle" / "web-ifc-0.0.81.tgz"  # not in git: tools/ifc-bundle/README.md says how to get it
NO_PACKAGE = "the web-ifc package is not in tools/ifc-bundle (npm pack web-ifc@0.0.81 there)"


def reader():
    """The IFC reader's WebAssembly, from the package beside the tool."""
    with tarfile.open(PACKAGE) as files:
        return files.extractfile(ifc_reader.MEMBER).read()
GUID = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$"


def guid(number):
    """The number as an IFC GlobalId (22 characters)."""
    out = ""
    for _ in range(22):
        number, digit = divmod(number, 64)
        out = GUID[digit] + out
    return out


def text(value):
    """A STEP string: characters outside ASCII as \\X2\\ escapes."""
    out = "".join(c if " " <= c <= "~" else "\\X2\\%04X\\X0\\" % ord(c) for c in value.replace("\\", "\\\\").replace("'", "''"))
    return f"'{out}'"


def refs(ids):
    return "(" + ",".join(f"#{i}" for i in ids) + ")"


class Ifc:
    """Writes a small IFC file: one project, site and building; lengths in `unit` (mm, m or ft)."""

    PER_METRE = {"mm": 1000.0, "m": 1.0, "ft": 1 / 0.3048}

    def __init__(self, schema="IFC4", unit="mm", site_at=(0, 0, 0)):
        self.schema, self.lines, self.guids = schema, [], 0
        self.k = self.PER_METRE[unit]
        zero = self.point(0, 0, 0)
        self.z, self.x = self.add("IFCDIRECTION((0.,0.,1.))"), self.add("IFCDIRECTION((1.,0.,0.))")
        self.axis = self.add(f"IFCAXIS2PLACEMENT3D(#{zero},#{self.z},#{self.x})")
        self.flat = self.add(f"IFCAXIS2PLACEMENT2D(#{self.add('IFCCARTESIANPOINT((0.,0.))')},$)")
        self.context = self.add(f"IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#{self.axis},$)")
        metre = self.add("IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)")
        length = {"m": metre}.get(unit) or (self.add("IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.)") if unit == "mm" else self.add(
            f"IFCCONVERSIONBASEDUNIT(#{self.add('IFCDIMENSIONALEXPONENTS(1,0,0,0,0,0,0)')},.LENGTHUNIT.,'FOOT',#{self.add(f'IFCMEASUREWITHUNIT(IFCLENGTHMEASURE(0.3048),#{metre})')})"))
        units = [length, self.add("IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)"), self.add("IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)"), self.add("IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)")]
        self.project = self.add(f"IFCPROJECT({self.guid()},$,{text('Próba ház')},$,$,$,$,(#{self.context}),#{self.add(f'IFCUNITASSIGNMENT({refs(units)})')})")
        self.site_place = self.place(site_at)
        self.site = self.add(f"IFCSITE({self.guid()},$,'Site',$,$,#{self.site_place},$,$,.ELEMENT.,$,$,$,$,$)")
        self.building = self.add(f"IFCBUILDING({self.guid()},$,{text('Főépület')},$,$,#{self.place((0, 0, 0), self.site_place)},$,$,.ELEMENT.,$,$,$)")
        self.under(self.project, [self.site])
        self.under(self.site, [self.building])
        self.storeys = []

    def add(self, line):
        self.lines.append(line)
        return len(self.lines)

    def guid(self):
        self.guids += 1
        return f"'{guid(self.guids)}'"

    def number(self, metres):
        return f"{metres * self.k:.6f}"

    def point(self, *at):
        return self.add(f"IFCCARTESIANPOINT(({','.join(map(self.number, at))}))")

    def place(self, at, below=None, along=None):
        axis = self.add(f"IFCAXIS2PLACEMENT3D(#{self.point(*at)},#{self.z},#{along or self.x})")
        return self.add(f"IFCLOCALPLACEMENT({f'#{below}' if below else '$'},#{axis})")

    def under(self, above, below):
        return self.add(f"IFCRELAGGREGATES({self.guid()},$,$,$,#{above},{refs(below)})")

    def storey(self, name, height):
        place = self.place((0, 0, height), self.site_place)
        storey = self.add(f"IFCBUILDINGSTOREY({self.guid()},$,{text(name)},$,$,#{place},$,$,.ELEMENT.,{self.number(height)})")
        self.under(self.building, [storey])
        self.storeys.append((storey, place))
        return storey, place

    def inside(self, storey, elements):
        return self.add(f"IFCRELCONTAINEDINSPATIALSTRUCTURE({self.guid()},$,$,$,{refs(elements)},#{storey[0]})")

    # shapes
    def box(self, x, y, z):
        profile = self.add(f"IFCRECTANGLEPROFILEDEF(.AREA.,$,#{self.flat},{self.number(x)},{self.number(y)})")
        return self.add(f"IFCEXTRUDEDAREASOLID(#{profile},#{self.axis},#{self.z},{self.number(z)})")

    def cylinder(self, r, h):
        profile = self.add(f"IFCCIRCLEPROFILEDEF(.AREA.,$,#{self.flat},{self.number(r)})")
        return self.add(f"IFCEXTRUDEDAREASOLID(#{profile},#{self.axis},#{self.z},{self.number(h)})")

    def extruded(self, profile, h, along=None):
        return self.add(f"IFCEXTRUDEDAREASOLID(#{profile},#{along or self.axis},#{self.z},{self.number(h)})")

    def pipe(self, r, wall, h, along=None):
        return self.extruded(self.add(f"IFCCIRCLEHOLLOWPROFILEDEF(.AREA.,$,#{self.flat},{self.number(r)},{self.number(wall)})"), h, along)

    def arc_wall(self, r, wall, h):
        """A quarter of a ring, its outer radius `r`, as trimmed circles and lines."""
        point = lambda x, y: self.add(f"IFCCARTESIANPOINT(({self.number(x)},{self.number(y)}))")
        inner = r - wall
        arcs = [self.add(f"IFCTRIMMEDCURVE(#{self.add(f'IFCCIRCLE(#{self.flat},{self.number(x)})')},(IFCPARAMETERVALUE(0.)),(IFCPARAMETERVALUE({math.pi / 2:.9f})),.T.,.PARAMETER.)") for x in (r, inner)]
        lines = [self.add(f"IFCPOLYLINE((#{point(*a)},#{point(*b)}))") for a, b in (((0, r), (0, inner)), ((inner, 0), (r, 0)))]
        pieces = [self.add(f"IFCCOMPOSITECURVESEGMENT(.CONTINUOUS.,{way},#{curve})") for curve, way in ((arcs[0], ".T."), (lines[0], ".T."), (arcs[1], ".F."), (lines[1], ".T."))]
        return self.extruded(self.add(f"IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#{self.add(f'IFCCOMPOSITECURVE({refs(pieces)},.F.)')})"), h)

    def folded(self, h, thick):
        """A plate with shallow folds, no curve."""
        top = [(0, 0), (1, 0.2), (2, 0.3), (3, 0.3), (4, 0.2), (5, 0)]
        points = [self.add(f"IFCCARTESIANPOINT(({self.number(x)},{self.number(y)}))") for x, y in top + [(x, y - thick) for x, y in reversed(top)]]
        return self.extruded(self.add(f"IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#{self.add('IFCPOLYLINE(' + refs(points + points[:1]) + ')')})"), h)

    def faceted_column(self, r, h, sides=24):
        """A round column the file itself holds as flat faces."""
        rings = [[self.point(r * math.cos(2 * math.pi * i / sides), r * math.sin(2 * math.pi * i / sides), z) for i in range(sides)] for z in (0, h)]
        faces = [rings[0][::-1], rings[1]] + [[rings[0][i], rings[0][(i + 1) % sides], rings[1][(i + 1) % sides], rings[1][i]] for i in range(sides)]
        shell = [self.add(f"IFCFACE((#{self.add('IFCFACEOUTERBOUND(#%d,.T.)' % self.add('IFCPOLYLOOP(' + refs(face) + ')'))}))") for face in faces]
        return self.add(f"IFCFACETEDBREP(#{self.add(f'IFCCLOSEDSHELL({refs(shell)})')})")

    def colour(self, item, r, g, b, transparency=0.0):
        rgb = self.add(f"IFCCOLOURRGB($,{r:.4f},{g:.4f},{b:.4f})")
        rendering = self.add(f"IFCSURFACESTYLERENDERING(#{rgb},{transparency:.2f},$,$,$,$,$,$,.NOTDEFINED.)")
        style = self.add(f"IFCSURFACESTYLE('c',.BOTH.,(#{rendering}))")
        assigned = style if self.schema != "IFC2X3" else self.add(f"IFCPRESENTATIONSTYLEASSIGNMENT((#{style}))")
        self.add(f"IFCSTYLEDITEM(#{item},(#{assigned}),$)")
        return item

    def shape(self, items, kind="SweptSolid"):
        rep = self.add(f"IFCSHAPEREPRESENTATION(#{self.context},'Body','{kind}',{refs(items)})")
        return self.add(f"IFCPRODUCTDEFINITIONSHAPE($,$,(#{rep}))")

    def element(self, kind, name, place, shape=None, tail="", tag="$"):
        return self.add(f"{kind}({self.guid()},$,{text(name)},$,$,#{place},{f'#{shape}' if shape else '$'},{tag}{tail})")

    def wall(self, name, at, storey, size=(4, 0.2, 3), items=None, tail=None):
        tail = (",$" if self.schema != "IFC2X3" else "") if tail is None else tail
        return self.element("IFCWALL", name, self.place(at, storey[1]), self.shape(items or [self.box(*size)]), tail)

    def opening(self, wall, at, size, item=None):
        hole = self.element("IFCOPENINGELEMENT", "Hole", self.place(at, None), self.shape([item or self.box(*size)]), "" if self.schema == "IFC2X3" else ",.OPENING.")
        self.add(f"IFCRELVOIDSELEMENT({self.guid()},$,$,$,#{wall},#{hole})")
        return hole

    # what is said of an element
    def single(self, name, value, unit="$"):
        return self.add(f"IFCPROPERTYSINGLEVALUE({text(name)},$,{value},{unit})")

    def properties(self, elements, name, values):
        made = self.add(f"IFCPROPERTYSET({self.guid()},$,{text(name)},$,{refs([v if isinstance(v, int) else self.single(*v) for v in values])})")
        self.add(f"IFCRELDEFINESBYPROPERTIES({self.guid()},$,$,$,{refs(elements)},#{made})")
        return made

    def amounts(self, elements, name, values):
        end = "" if self.schema == "IFC2X3" else ",$"
        made = self.add(f"IFCELEMENTQUANTITY({self.guid()},$,{text(name)},$,$,{refs([self.add(f'IFCQUANTITY{kind}({text(n)},$,$,{v}{end})') for kind, n, v in values])})")
        self.add(f"IFCRELDEFINESBYPROPERTIES({self.guid()},$,$,$,{refs(elements)},#{made})")

    def material(self, elements, name):
        end = "" if self.schema == "IFC2X3" else ",$,$"
        self.add(f"IFCRELASSOCIATESMATERIAL({self.guid()},$,$,$,{refs(elements)},#{self.add(f'IFCMATERIAL({text(name)}{end})')})")

    def layers(self, elements, layers):
        end = "" if self.schema == "IFC2X3" else ",$,$"
        rows = [self.add(f"IFCMATERIALLAYER(#{self.add(f'IFCMATERIAL({text(n)}{end})')},{self.number(t)},$" + ("" if self.schema == "IFC2X3" else ",$,$,$,$") + ")") for n, t in layers]
        layer_set = self.add(f"IFCMATERIALLAYERSET({refs(rows)},'Set'" + ("" if self.schema == "IFC2X3" else ",$") + ")")
        usage = self.add(f"IFCMATERIALLAYERSETUSAGE(#{layer_set},.AXIS2.,.POSITIVE.,0." + ("" if self.schema == "IFC2X3" else ",$") + ")")
        self.add(f"IFCRELASSOCIATESMATERIAL({self.guid()},$,$,$,{refs(elements)},#{usage})")

    def bytes(self):
        head = f"ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('ViewDefinition [CoordinationView]'),'2;1');\nFILE_NAME('t.ifc','2026-01-01T00:00:00',(''),(''),'','','');\nFILE_SCHEMA(('{self.schema}'));\nENDSEC;\nDATA;\n"
        return (head + "\n".join(f"#{i + 1}={line};" for i, line in enumerate(self.lines)) + "\nENDSEC;\nEND-ISO-10303-21;\n").encode("ascii")


def house(schema="IFC4", unit="mm", site_at=(0, 0, 0)):
    """Two storeys: a wall with an opening, two equal walls, a curtain wall of a panel and two mullions, a column of a
    mapped shape used twice, a slab with a hole cut by a boolean."""
    f = Ifc(schema, unit, site_at)
    ground, upper = f.storey("Földszint", 0), f.storey("Emelet", 3)
    cut = f.wall("Fal nyílással", (0, 0, 0), ground)
    f.opening(cut, (site_at[0], site_at[1], site_at[2] + 1), (1, 1, 1))
    twins = [f.wall(f"Fal {n}", (0, 5 * n, 0), ground, items=[f.colour(f.box(4, 0.2, 3), 0.8, 0.2, 0.2)]) for n in (1, 2)]
    wall_type = f.add(f"IFCWALLTYPE({f.guid()},$,{text('Tégla 20')},$,$,({'#%d' % f.add(f'IFCPROPERTYSET({f.guid()},$,{chr(39)}Pset_WallCommon{chr(39)},$,(#%d))' % f.single('ThermalTransmittance', 'IFCREAL(0.24)'))}),$,$,$,.STANDARD.)")
    f.add(f"IFCRELDEFINESBYTYPE({f.guid()},$,$,$,{refs(twins)},#{wall_type})")
    f.properties([twins[0]], "Pset_WallCommon", [("FireRating", "IFCLABEL('EI 60')"), ("IsExternal", "IFCBOOLEAN(.T.)"), ("Width", f"IFCLENGTHMEASURE({f.number(0.2)})"), ("Sign", "IFCLABEL('T')")])
    f.amounts([twins[0]], "Qto_WallBaseQuantities", [("VOLUME", "NetVolume", "2.4"), ("LENGTH", "Length", f.number(4))])
    f.layers(twins, [("Tégla", 0.15), ("Vakolat", 0.05)])
    glass, bar = f.colour(f.box(1, 0.02, 2), 0.5, 0.7, 0.9, 0.6), f.box(0.05, 0.1, 2)
    curtain = f.element("IFCCURTAINWALL", "Függönyfal", f.place((8, 0, 0), ground[1]), tail="" if schema == "IFC2X3" else ",$")
    pieces = [f.element("IFCPLATE", "Üveg", f.place((8.5, 0, 0), ground[1]), f.shape([glass]), "" if schema == "IFC2X3" else ",$")]
    pieces += [f.element("IFCMEMBER", f"Borda {n}", f.place((8 + n, 0, 0), ground[1]), f.shape([bar]), "" if schema == "IFC2X3" else ",$") for n in (0, 1)]
    f.under(curtain, pieces)
    f.material([pieces[0]], "Üveg 6 mm")
    mapped = f.add(f"IFCREPRESENTATIONMAP(#{f.axis},#{f.add(f'IFCSHAPEREPRESENTATION(#{f.context},{chr(39)}Body{chr(39)},{chr(39)}SweptSolid{chr(39)},(#{f.cylinder(0.2, 3)}))')})")
    here = f.add(f"IFCCARTESIANTRANSFORMATIONOPERATOR3D($,$,#{f.point(0, 0, 0)},$,$)")
    columns = [f.element("IFCCOLUMN", f"Oszlop {n}", f.place((n * 3, 0, 0), upper[1]), f.shape([f.add(f"IFCMAPPEDITEM(#{mapped},#{here})")], "MappedRepresentation"), "" if schema == "IFC2X3" else ",$") for n in (1, 2)]
    slab = f.element("IFCSLAB", "Födém", f.place((4, 4, 0), upper[1]), f.shape([f.add(f"IFCBOOLEANRESULT(.DIFFERENCE.,#{f.box(8, 8, 0.2)},#{f.box(2, 2, 0.2)})")], "CSG"), ",.FLOOR.")
    f.inside(ground, [cut, *twins, curtain])
    f.inside(upper, [*columns, slab])
    return f


def round_shapes(unit="mm"):
    """Round elements of known sizes, {name: (size x, y, z in m with Y up, area m2, volume m3)}; None: the mesh is all there is."""
    f, pi = Ifc("IFC4", unit), math.pi
    ground = f.storey("Ground", 0)
    turned = f.add("IFCDIRECTION((0.8,0.6,0.))")
    lying = f.add(f"IFCAXIS2PLACEMENT3D(#{f.point(0, 0, 0)},#{f.add('IFCDIRECTION((0.,1.,0.))')},#{f.x})")  # its circle stands
    made = {
        "Column": f.element("IFCCOLUMN", "Column", f.place((0, 0, 0), ground[1]), f.shape([f.cylinder(0.2, 3)]), ",$"),
        "Turned column": f.element("IFCCOLUMN", "Turned column", f.place((2, 0, 0), ground[1], turned), f.shape([f.cylinder(0.15, 2)]), ",$"),
        "Pipe": f.element("IFCPIPESEGMENT", "Pipe", f.place((4, 0, 0), ground[1]), f.shape([f.pipe(0.1, 0.004, 6, lying)]), ",$"),
        "Slab": f.element("IFCSLAB", "Slab", f.place((10, 10, 0), ground[1]), f.shape([f.box(4, 4, 0.2)]), ",.FLOOR."),
        "Blind": f.element("IFCFOOTING", "Blind", f.place((20, 10, 0), ground[1]), f.shape([f.box(2, 2, 0.5)]), ",$"),
        "Sleeve": f.wall("Sleeve", (30, 10, 0), ground),
        "Arc wall": f.element("IFCWALL", "Arc wall", f.place((40, 0, 0), ground[1]), f.shape([f.arc_wall(5, 0.2, 3)]), ",$"),
        "Faceted": f.element("IFCCOLUMN", "Faceted", f.place((50, 0, 0), ground[1]), f.shape([f.faceted_column(0.2, 3)], "Brep"), ",$"),
        "Crossed": f.element("IFCCOLUMN", "Crossed", f.place((60, 0, 0), ground[1]), f.shape([f.cylinder(0.2, 3)]), ",$"),
        "Folded roof": f.element("IFCROOF", "Folded roof", f.place((70, 0, 0), ground[1]), f.shape([f.folded(6, 0.2)]), ",$"),
    }
    f.opening(made["Crossed"], (60, -1, 1.5), None, f.extruded(f.add(f"IFCCIRCLEPROFILEDEF(.AREA.,$,#{f.flat},{f.number(0.1)})"), 2, lying))
    f.opening(made["Slab"], (10, 10, -0.1), None, f.cylinder(0.5, 0.4))
    f.opening(made["Blind"], (20, 10, 0.3), None, f.cylinder(0.25, 1))
    f.opening(made["Sleeve"], (30, 9, 1.5), None, f.extruded(f.add(f"IFCCIRCLEPROFILEDEF(.AREA.,$,#{f.flat},{f.number(0.3)})"), 2, lying))
    f.inside(ground, list(made.values()))
    circle = lambda r: pi * r * r
    return f, {
        "Column": ((0.4, 3, 0.4), 2 * circle(0.2) + 2 * pi * 0.2 * 3, circle(0.2) * 3),
        "Turned column": ((0.3, 2, 0.3), 2 * circle(0.15) + 2 * pi * 0.15 * 2, circle(0.15) * 2),
        "Pipe": ((0.2, 0.2, 6), 2 * (circle(0.1) - circle(0.096)) + 2 * pi * 0.196 * 6, (circle(0.1) - circle(0.096)) * 6),
        "Slab": ((4, 0.2, 4), 2 * (16 - circle(0.5)) + 16 * 0.2 + 2 * pi * 0.5 * 0.2, (16 - circle(0.5)) * 0.2),
        "Blind": ((2, 0.5, 2), 2 * 4 + 8 * 0.5 + 2 * pi * 0.25 * 0.2, 2 - circle(0.25) * 0.2),
        "Sleeve": ((4, 3, 0.2), 2 * (12 - circle(0.3)) + 14 * 0.2 + 2 * pi * 0.3 * 0.2, (12 - circle(0.3)) * 0.2),
        "Arc wall": ((5, 3, 5), (circle(5) - circle(4.8)) / 2 + pi / 2 * 9.8 * 3 + 2 * 0.2 * 3, (circle(5) - circle(4.8)) / 4 * 3),
        "Faceted": None,
        "Crossed": None,  # a round hole through a round column: its edge is no circle
    }


HARNESS = r"""
console.log = console.warn = console.error // the answer alone goes to stdout
const fs = require('fs'), vm = require('vm'), [library, wasm, types, ...names] = process.argv.slice(2)
globalThis.WorkerGlobalScope = 1; new Response('') // node's own fetch loads before it is hidden that this is node
Object.defineProperty(process, 'versions', { value: {} }) // web-ifc's browser build, as the page has it
vm.runInThisContext(fs.readFileSync(library, 'utf8'))
const ifc = require(types + '/ifc.js')
;(async () => {
  globalThis.fetch = async () => new Response(fs.readFileSync(wasm), { headers: { 'Content-Type': 'application/wasm' } })
  const out = {}, api = new WebIFC.IfcAPI(); await api.Init(() => 'web-ifc.wasm', true)
  for (const name of names) {
    const [file, limits] = name.split('|'), bytes = new Uint8Array(fs.readFileSync(file)), t = performance.now()
    try {
      const refused = ifc.refusedAtSight(bytes); if (refused) throw refused
      const made = ifc.makeConverter(Object.assign({}, ifc.LIMITS, JSON.parse(limits || '{}')))(api, bytes, () => {})
      fs.writeFileSync(file + '.glb', made.glb); out[name] = { elements: made.elements, shapes: made.shapes, bytes: made.glb.length }
    } catch (e) { out[name] = { code: e.code || null, message: String(e.message).slice(0, 200) } }
    out[name].ms = Math.round(performance.now() - t)
  }
  fs.writeSync(1, JSON.stringify(out))
  process.exit(0)
})()
"""


def convert(files, limits=None):
    """{name: {elements, shapes, bytes, ms, doc (its glTF), rows (model_reads' elements by name)} or {code, message, ms}}."""
    with tempfile.TemporaryDirectory(prefix="ifc-") as folder:
        script, names = Path(folder) / "convert.js", {}
        script.write_text(HARNESS, "utf-8")
        wasm = Path(folder) / "web-ifc.wasm"
        wasm.write_bytes(reader())
        for i, (name, data) in enumerate(files.items()):
            path = Path(folder) / f"{i}.ifc"
            path.write_bytes(data)
            names[name] = f"{path}|{json.dumps(limits or {})}"
        run = subprocess.run([NODE, "--max-old-space-size=4096", str(script), str(LIBRARY), str(wasm), (TYPES / "model").as_posix(), *names.values()],
                             capture_output=True, encoding="utf-8", timeout=300)
        if run.returncode or not run.stdout:
            raise AssertionError(run.stderr[-2000:] or f"node ended with {run.returncode}")
        got = json.loads(run.stdout)
        out = {}
        for name, argument in names.items():
            out[name] = got[argument]
            glb = Path(argument.split("|")[0] + ".glb")
            if glb.is_file():
                out[name]["doc"] = model_reads.gltf_json(glb.read_bytes())
                out[name]["rows"] = {e["name"]: e for e in model_reads.gltf_elements(out[name]["doc"])}
        return out


class LibraryTests(unittest.TestCase):
    def test_the_script_is_upstreams_own(self):
        """Byte for byte what npm's web-ifc 0.0.81 holds (tools/ifc-bundle/README.md)."""
        self.assertEqual(hashlib.sha256(LIBRARY.read_bytes()).hexdigest(), "01d02b57c72c4c6559cfdf95f61b6e8d0a54b42fb8efae8e11b89b4f9c3ad3e4")

    def test_only_the_vendored_script_is_served(self):
        served = api.handle("GET", "/vendor/web-ifc-api-iife.js", {}, None)
        self.assertEqual(served["text"], LIBRARY.read_text("utf-8"))
        for name in ("web-ifc.LICENSE.md", "../model/ifc.js", "..\\model\\ifc.js", str(TYPES / "model" / "ifc.js"), "web-ifc.wasm", "../../../.tools/web-ifc-0.0.81.wasm", ""):
            with self.subTest(name=name), self.assertRaises(api.ApiError) as refused:
                api.handle("GET", "/vendor/" + name, {}, None)
            self.assertEqual(refused.exception.status, 404)


@unittest.skipUnless(NODE, "node is not on PATH")
@unittest.skipUnless(PACKAGE.is_file(), NO_PACKAGE)
class ConvertTests(unittest.TestCase):
    def sizes(self, row):
        return [round(v, 2) for v in row["size"]]

    def test_a_house_in_each_schema_and_unit(self):
        got = convert({f"{schema} {unit}": house(schema, unit).bytes() for schema, unit in (("IFC4", "mm"), ("IFC2X3", "m"), ("IFC4", "ft"))})
        for name, made in got.items():
            with self.subTest(name):
                self.assertNotIn("code", made, made)
                rows = made["rows"]
                self.assertEqual(list(rows)[:3], ["Próba ház", "Site", "Főépület"])
                self.assertEqual(self.sizes(rows["Fal 1"]), [4, 3, 0.2])  # metres, Y up
                self.assertEqual(self.sizes(rows["Födém"]), [8, 0.2, 8])
                wall = rows["Fal 1"]["props"]
                self.assertEqual({k: wall[k] for k in ("Class", "Type", "Storey", "Material")},
                                 {"Class": "IfcWall", "Type": "Tégla 20", "Storey": "Földszint", "Material": wall["Material"]})
                unit = name.split()[1]
                self.assertIn("Tégla (", wall["Material"])
                self.assertIn(f"{unit})", wall["Material"])
                self.assertEqual(len(wall["GlobalId"]), 22)
                self.assertEqual(rows["Fal 1"]["key"], wall["GlobalId"])
                common = wall["Pset_WallCommon"]
                self.assertEqual((common["FireRating"], common["IsExternal"], common["Sign"], common["ThermalTransmittance"]), ("EI 60", True, "T", 0.24))
                self.assertTrue(common["Width"].endswith(" " + unit), common)
                self.assertEqual(wall["Qto_WallBaseQuantities"]["NetVolume"], "2.4 m\u00b3")
                self.assertEqual(rows["Fal 2"]["props"]["Pset_WallCommon"], {"ThermalTransmittance": 0.24})
                self.assertEqual(rows["Borda 0"]["props"]["Storey"], "Földszint")  # through the curtain wall that holds it
                self.assertEqual(rows["Üveg"]["props"]["Material"], "Üveg 6 mm")
                self.assertGreater(rows["Fal nyílással"]["triangles"], 12)  # the opening is cut
                self.assertGreater(rows["Födém"]["triangles"], 12)
                doc = made["doc"]
                meshes = {n["name"]: n["mesh"] for n in doc["nodes"] if "mesh" in n}
                for one, other in (("Fal 1", "Fal 2"), ("Borda 0", "Borda 1"), ("Oszlop 1", "Oszlop 2")):
                    self.assertEqual(meshes[one], meshes[other])  # one shape, used twice
                glass = [m for m in doc["materials"] if m["name"] == "Üveg 6 mm"]
                self.assertEqual((glass[0]["alphaMode"], glass[0]["pbrMetallicRoughness"]["baseColorFactor"][3]), ("BLEND", 0.4))

    def test_round_shapes_have_their_true_amounts(self):
        """In each unit: from the radii in the file, not from the facets of the mesh; and marked where no radius says it."""
        files = {unit: round_shapes(unit) for unit in ("mm", "m", "ft")}
        got = convert({unit: made[0].bytes() for unit, made in files.items()})
        for unit, (_, expected) in files.items():
            rows = got[unit]["rows"]
            for name, amounts in expected.items():
                with self.subTest(f"{name} in {unit}"):
                    row = rows[name]
                    self.assertEqual(row["approximate"], amounts is None)
                    if not amounts:
                        self.assertIsNone(row["exact"])
                        continue
                    size, area, volume = amounts
                    for one, other in zip(row["size"], size):
                        self.assertAlmostEqual(one, other, delta=2e-5)
                    self.assertAlmostEqual(row["exact"]["area"] / area, 1, delta=1e-4)  # the points lie on a grid of 0.01 mm
                    self.assertAlmostEqual(row["exact"]["volume"] / volume, 1, delta=1e-4)
            self.assertEqual((rows["Folded roof"]["exact"], rows["Folded roof"]["approximate"]), (None, False))  # flat: the mesh is the shape
            self.assertNotIn("Exact", rows["Column"]["props"])

    def test_a_site_far_from_the_origin_keeps_its_shapes_exact(self):
        got = convert({"near": house("IFC4", "m").bytes(), "far": house("IFC4", "m", (650000, 240000, 120)).bytes(),
                       "in the points": self.far_points().bytes()})
        near, far = got["near"]["rows"], got["far"]["rows"]
        for name in ("Fal 1", "Fal nyílással", "Oszlop 1", "Födém"):
            self.assertEqual(self.sizes(far[name]), self.sizes(near[name]), name)
            self.assertEqual(far[name]["triangles"], near[name]["triangles"], name)
        self.assertRegex(far["Próba ház"]["props"]["MovedFrom"], r"^x 65\d{4} m, y 24\d{4} m, z 0 m$")
        self.assertNotIn("MovedFrom", near["Próba ház"]["props"])
        wall = got["in the points"]["rows"]["Far"]
        self.assertEqual(self.sizes(wall), [4, 3, 0.2])

    def far_points(self):
        """A wall whose own points are far off, its placement at zero."""
        f = Ifc("IFC4", "m")
        ground = f.storey("Ground", 0)
        corners = [f.point(650000 + x * 4, 240000 + y * 0.2, z * 3) for z in (0, 1) for y in (0, 1) for x in (0, 1)]
        faces = [f.add(f"IFCFACE((#{f.add('IFCFACEOUTERBOUND(#%d,.T.)' % f.add('IFCPOLYLOOP(' + refs(corners[i] for i in face) + ')'))}))")
                 for face in ((0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5))]
        brep = f.add(f"IFCFACETEDBREP(#{f.add(f'IFCCLOSEDSHELL({refs(faces)})')})")
        f.inside(ground, [f.element("IFCWALL", "Far", f.place((0, 0, 0), ground[1]), f.shape([brep], "Brep"), ",$")])
        return f

    def test_over_the_limits(self):
        many = Ifc()
        ground = many.storey("Ground", 0)
        many.inside(ground, [many.wall(f"W{i}", (i, 0, 0), ground, items=[many.box(0.5 + i / 100, 0.2, 3), *(many.cylinder(0.1 + i / 1000, 3 - n / 10) for n in range(5))]) for i in range(60)])
        data = many.bytes()
        self.assertEqual(convert({"a": data}, {"nodes": 50})["a"]["code"], "ifcTooMany")
        self.assertEqual(convert({"a": data}, {"triangles": 100})["a"]["code"], "ifcTooBig")
        whole = convert({"a": data})["a"]["bytes"]
        packed = convert({"a": data}, {"bytes": whole - 1})["a"]  # one byte too much: the points are packed
        self.assertEqual(packed["doc"]["extensionsRequired"], ["KHR_mesh_quantization"])
        self.assertLess(packed["bytes"], whole)
        self.assertEqual(self.sizes(packed["rows"]["W7"]), [0.57, 3, 0.21])
        coarse = convert({"a": data}, {"bytes": int(packed["bytes"] * 0.7)})["a"]  # too big even so: circles of fewer sides
        self.assertEqual((coarse["elements"], coarse["rows"]["W7"]["triangles"] < packed["rows"]["W7"]["triangles"]), (60, True))
        self.assertEqual(convert({"a": data}, {"bytes": 8000})["a"]["code"], "ifcTooBig")

    def test_files_made_to_do_harm(self):
        good = house().bytes()
        loop = Ifc()
        ground = loop.storey("Ground", 0)
        a, b = (loop.wall(n, (0, 0, 0), ground) for n in ("A", "B"))
        loop.under(a, [b])
        loop.under(b, [a])  # each holds the other
        loop.add(f"IFCPROPERTYSET({loop.guid()},$,'Self',$,(#{len(loop.lines) + 2}))")
        loop.add(f"IFCCOMPLEXPROPERTY('Inside itself',$,'x',(#{len(loop.lines) + 1}))")
        loop.add(f"IFCRELDEFINESBYPROPERTIES({loop.guid()},$,$,$,(#{a}),#{len(loop.lines) - 1})")
        loop.properties([b], "__proto__", [("constructor", "IFCLABEL('<img src=x onerror=alert(1)>')"), ("__proto__", "IFCLABEL('p')")])
        missing = house()
        missing.add(f"IFCRELAGGREGATES({missing.guid()},$,$,$,#999999,(#999998,#{missing.building}))")
        missing.add(f"IFCRELDEFINESBYPROPERTIES({missing.guid()},$,$,$,(#{missing.building}),#999997)")
        huge = good.replace(b"IFCRECTANGLEPROFILEDEF(.AREA.,$,", b"IFCRECTANGLEPROFILEDEF(.AREA.,$,", 1).replace(b"4000.000000", b"1.E300")
        got = convert({"cut short": good[: len(good) // 2], "not ifc": b"hello " * 100, "empty": b"", "loop": loop.bytes(), "missing": missing.bytes(), "huge": huge,
                       "no schema": good.replace(b"IFC4'", b"IFC99'"), "torn": good[:3000] + good[6000:], "no shapes": Ifc().bytes()})
        for name in ("cut short", "not ifc", "empty", "no schema"):
            self.assertEqual(got[name].get("code"), "broken", (name, got[name]))
        self.assertEqual(got["no shapes"]["code"], "noTriangles")
        self.assertIn("B", got["loop"]["rows"])
        self.assertEqual(got["loop"]["rows"]["B"]["props"]["__proto__"]["constructor"], "<img src=x onerror=alert(1)>")
        self.assertIn("Fal 1", got["missing"]["rows"])
        for name, made in got.items():
            self.assertLess(made["ms"], 5000, name)
            self.assertTrue(made.get("code") or made.get("elements"), (name, made))


OPEN = r"""
await api.size(1200, 800); await api.go(URL_, 0)
const wait = ms => api.sleep(ms), page = e => api.frame('(async () => { const M = __model, q = s => document.querySelector(s); ' + e + ' })()')
const until = async (test, ms = 30000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(50)) if (await api.frame(test).catch(() => false)) return true; return false }
if (!await until('!!window.__model') || !await until('!!__model.built() || !!document.querySelector(".md-busy") || !__model.state().glOK')) return 'did not open'
if (!await page('return M.state().glOK')) return null
const drop = (name, data) => page(`const d = new DataTransfer(); d.items.add(new File([Uint8Array.from(atob('${data}'), c => c.charCodeAt(0))], '${name}')); q('#md-view').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: d }))`)
const asked = () => api.top("window.__ops.filter(o => o.op === 'vendor').map(o => o.args.name)")
const fetches = () => api.top("window.__ops.filter(o => o.op === 'ifc.reader').map(o => o.args.fetch)")
const cover = () => page('const b = q(".md-busy"); return b && [b.querySelector("[role=status]").textContent, ...[...b.querySelectorAll("button")].map(x => x.textContent)]')
const press = label => page(`[...document.querySelectorAll('.md-busy button')].find(b => b.textContent === ${JSON.stringify(label)}).click()`)
const said = async (text, ms = 20000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(50)) { const c = await cover().catch(() => null); if (c && c[0].includes(text)) return c } return 'never said: ' + text + ' but ' + JSON.stringify(await cover()) }
const saved = async () => { for (let i = 0; i < 200; i++) { if (await page('return !M.state().dirty')) return true; await wait(50) } return false }
const out = {}
"""
BOX = {"model.json": {"parts": [{"id": "b", "kind": "box", "size": [1000, 1000, 1000]}]}}


@unittest.skipUnless(B.AVAILABLE, "Chrome or node is not installed")
@unittest.skipUnless(PACKAGE.is_file(), NO_PACKAGE)
class PageTests(unittest.TestCase):
    def setUp(self):
        self.kept = ifc_reader._path()  # downloaded before, but in the tests of the question itself
        self.kept.parent.mkdir(exist_ok=True)
        self.kept.write_bytes(reader())
        self.host = B.Host()
        self.addCleanup(self.host.close)

    def run_page(self, aid, script, **query):
        r = B.drive(f"const URL_ = {json.dumps(self.host.url(aid, **{'lang': 'en', **query}))}\n" + OPEN + script)
        self.assertIsNone(r.get("err"), r)
        if r["out"] is None:
            self.skipTest("no WebGL in this Chrome")
        self.assertEqual(r["logs"], [])
        return r["out"]

    def files_of(self, aid):
        return sorted(rel for rel, _ in store.walk_files(store.version_dir(aid)))

    def test_dropped_on_the_page(self):
        aid = store.publish(type="model", title="House", files=BOX)["id"]
        out = self.run_page(aid, f"const HOUSE = '{base64.b64encode(house().bytes()).decode()}', CUT = '{base64.b64encode(house().bytes()[:5000]).decode()}'\n" + r"""
out.before = await asked()
await drop('h\u00e1z 1.ifc', HOUSE)
out.cover = await page('const b = q(".md-busy"); return [!!b, b && b.querySelector("button").textContent]')
out.done = await until('__model.model().parts.length === 2 && __model.built()._records.length > 1 && !document.querySelector(".md-busy")')
await wait(800); out.saved = await saved()
out.asked = await asked(); out.fetches = await fetches()
out.part = await page('return M.model().parts[1]')
out.size = await page('const b = new THREE.Box3().setFromObject(M.objectsOf(M.model().parts[1].id)[0]), s = b.getSize(new THREE.Vector3()); return [Math.round(b.min.z), Math.round(s.z)]')
out.wall = await page('const id = M.model().parts[1].id, wall = M.built()._records[1].elements.find(e => e.name === "Fal 1"); M.setSel([id + "/" + wall.key]); await new Promise(r => setTimeout(r, 300)); return { key: wall.key, fire: wall.props.Pset_WallCommon.FireRating, panel: q("#md-panel").innerText }')
out.together = await page('let all = true; M.objectsOf(M.model().parts[1].id)[0].traverse(o => { if (o.isMesh && (o.material.flatShading || !o.geometry.attributes.normal)) all = false }); return all')
await drop('cut.ifc', CUT); await wait(500)
out.refused = [await page('return M.model().parts.length'), await api.top("window.__ops.filter(o => o.op === 'notify').pop().args.message")]
return out
""")
        self.assertEqual(out["before"], ["three.bundle.js"])
        self.assertEqual((out["cover"], out["done"], out["saved"]), ([True, "Cancel"], True, True))
        self.assertEqual(out["asked"], ["three.bundle.js", "web-ifc-api-iife.js"])
        self.assertEqual(out["fetches"], [False])  # nothing was asked, nothing downloaded
        self.assertEqual((out["part"]["src"], "fit" in out["part"], out["part"]["name"]), ("meshes/h-z-1.glb", False, "h\u00e1z 1.ifc"))
        self.assertEqual(out["size"], [0, 6000])  # real size and height
        self.assertEqual(out["wall"]["fire"], "EI 60")
        self.assertIn("Pset_WallCommon", out["wall"]["panel"])
        self.assertTrue(out["together"])  # nothing keeps its meshes from being drawn together
        self.assertEqual(out["refused"], [2, "This file is damaged or not what its name says."])
        self.assertEqual(self.files_of(aid), ["meshes/h-z-1.glb", "model.json"])
        table = model_reads.table(aid, "elements.tsv", store.get_meta(aid)["versions"][-1]["n"])  # the page may save once more in the same session
        self.assertIn(f"{out['part']['id']}/{out['wall']['key']}\tFal 1\t", table)
        self.assertIn("Pset_WallCommon.FireRating=EI 60", table)

    def test_the_reader_is_asked_for_first(self):
        """Says what comes from where, fetches on Download only; a failure can be tried again without dropping the file again."""
        self.kept.unlink()
        npm = Npm(lambda handler: self.answer(handler))
        self.addCleanup(npm.close)
        self.answer = sends(b"no", status=503)
        self.host.hooks["ok"] = lambda: setattr(self, "answer", sends(PACKAGE.read_bytes())) or {}
        aid = store.publish(type="model", title="House", files=BOX)["id"]
        with mock.patch.object(ifc_reader, "URL", npm.url):
            out = self.run_page(aid, f"const HOUSE = '{base64.b64encode(house().bytes()).decode()}'\n" + r"""
const brought = n => until('__model.model().parts.length === ' + n + ' && __model.built()._records.length === ' + n + ' && !document.querySelector(".md-busy")')
await drop('house.ifc', HOUSE); out.ask = await said('npm')
out.focus = await page('return document.activeElement.textContent')
await press('Cancel'); await wait(300)
out.cancelled = [await cover(), await page('return M.model().parts.length'), await api.top("window.__ops.filter(o => o.op === 'notify').pop().args")]
await drop('house.ifc', HOUSE); await said('npm'); out.before = await fetches()
await press('Download'); out.refused = await said('refused')
await api.top("fetch('/hook/ok').then(r => r.json())")
await press('Try again'); out.done = await brought(2)
out.after = await fetches()
await drop('house.ifc', HOUSE); out.again = await brought(3)
out.last = await fetches(); out.saved = await saved()
return out
""")
        ask, get, cancel = out["ask"]
        self.assertIn("3.7 MB", ask)
        self.assertIn("the machine Hermes runs on", ask)
        self.assertEqual((get, cancel, out["focus"]), ("Download", "Cancel", "Cancel"))
        self.assertEqual(out["cancelled"][:2], [None, 1])
        self.assertIn("was not downloaded", out["cancelled"][2]["message"])
        self.assertEqual(out["before"], [False, False])
        self.assertEqual(out["refused"][1:], ["Try again", "Cancel"])
        self.assertEqual((out["done"], out["after"]), (True, [False, False, True, True]))
        self.assertEqual((out["again"], out["last"]), (True, out["after"]))  # this page has it: nothing is asked
        self.assertTrue(out["saved"])
        self.assertEqual((len(npm.asked), self.kept.is_file()), (2, True))

    def test_published_files_ask_once_when_the_model_is_open(self):
        self.kept.unlink()
        npm = Npm(sends(PACKAGE.read_bytes()))
        self.addCleanup(npm.close)
        aid = store.publish(type="model", title="Two", files={"model.json": {"parts": [{"id": n, "kind": "file", "src": f"meshes/{n}.ifc"} for n in ("a", "b")]},
                                                               "meshes/a.ifc": {"base64": base64.b64encode(house().bytes()).decode()}, "meshes/b.ifc": {"base64": base64.b64encode(house("IFC2X3", "m").bytes()).decode()}})["id"]
        with mock.patch.object(ifc_reader, "URL", npm.url):
            out = self.run_page(aid, r"""
out.ask = await said('npm-r')
const shown = () => page('const m = q(".md-msg"); return [M.state().probs.map(p => p.msg), m.hidden || !m.offsetParent]')
out.waiting = await shown(); await press('Mégse')
out.open = await until('!!__model.built() && !document.querySelector(".md-busy")'); await wait(500)
out.cancelled = await shown(); out.cover = await cover(); out.notes = await api.top("window.__ops.filter(o => o.op === 'notify').map(o => o.args.message)"); out.fetches = await fetches()
return out
""", lang="hu")
            self.assertEqual(out["ask"][1:], ["Let\u00f6lt\u00e9s", "M\u00e9gse"])
            self.assertEqual((out["open"], out["cover"], out["fetches"], npm.asked), (True, None, [False], []))
            self.assertEqual(out["waiting"], [[], True])  # nothing is wrong yet, and nothing is loading
            self.assertEqual(out["cancelled"], [[out["notes"][0]] * 2, True])
            for words in ("nem l\u00e1tszik", "Nyisd meg \u00fajra a modellt", "Let\u00f6lt\u00e9s"):
                self.assertIn(words, out["notes"][0])
            self.assertEqual(self.files_of(aid), ["meshes/a.ifc", "meshes/b.ifc", "model.json"])
            out = self.run_page(aid, r"""
await said('npm'); await press('Download')
out.done = await until('!!__model.built() && __model.built()._records.length === 2 && !document.querySelector(".md-busy")'); await wait(1500); out.saved = await saved()
return out
""")
        self.assertEqual((out["done"], out["saved"], len(npm.asked)), (True, True, 1))
        self.assertEqual(self.files_of(aid), ["meshes/a.glb", "meshes/b.glb", "model.json"])

    def test_published_by_hermes(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "Iroda.ifc"
            path.write_bytes(house("IFC2X3", "m").bytes())
            aid = store.publish(type="model", title="Office", path=str(path))["id"]
        self.assertIn("meshes/Iroda.ifc", self.files_of(aid))
        self.assertIn("becomes a GLB when the model's page is open", model_reads.table(aid, "elements.tsv", 1))
        out = self.run_page(aid, "out.done = await until('__model.built() && __model.built()._records.length'); await wait(1500); out.saved = await saved(); out.src = await page('return M.model().parts[0].src'); return out")
        self.assertEqual(out, {"done": True, "saved": True, "src": "meshes/Iroda.glb"})
        self.assertEqual(self.files_of(aid), ["meshes/Iroda.glb", "model.json"])
        self.assertIn("Storey=F\u00f6ldszint", model_reads.table(aid, "elements.tsv", 2))
        self.run_page(aid, "out.done = await until('__model.built()'); await wait(5000); return out")  # measured a few seconds after it opens
        totals = model_reads.table(aid, "takeoff.tsv", 2).split("# total by storey / class")[1]
        self.assertRegex(totals, r"\nF\u00f6ldszint / IfcWall[a-zA-Z]*\t\d+\t")

    def test_round_shapes_say_what_is_exact(self):
        """On screen, in both tables and under the mouse; and the totals hold the same amounts."""
        made, expected = round_shapes()
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "round.ifc"
            path.write_bytes(made.bytes())
            aid = store.publish(type="model", title="Round", path=str(path))["id"]
        out = self.run_page(aid, r"""
out.done = await until('__model.built() && __model.built()._records.length'); await wait(1500); out.saved = await saved()
const open = `const part = M.model().parts[0].id, elements = M.built()._records[0].elements, idOf = name => part + '/' + elements.find(e => e.name === name).key; const show = async name => { M.setSel([idOf(name)]); await new Promise(r => setTimeout(r, 250)); return q('#md-panel').innerText };`
out.column = await page(open + 'return show("Column")')
out.faceted = await page(open + 'return show("Faceted")')
// the mouse on the top of the column: from one side of the rim to the other, then straight down its side
out.measured = await page(open + `const box = new THREE.Box3().setFromObject(M.objectsOf(idOf('Column'))[0]), c = box.getCenter(new THREE.Vector3());
M.applyView({ cam: [c.x + 1500, c.y - 1500, 6000], target: [c.x, c.y, 2400] }, false); M.measure(true); await new Promise(r => setTimeout(r, 500));
const canvas = q('#md-view canvas').getBoundingClientRect(), at = (x, y, z) => { const p = new THREE.Vector3(x, y, z).project(M.three().camera); return [canvas.left + (p.x + 1) / 2 * canvas.width, canvas.top + (1 - p.y) / 2 * canvas.height] };
M.measuring.click(...at(c.x - 200, c.y, 3000)); M.measuring.click(...at(c.x + 200, c.y, 3000)); const across = M.measuring.measurements(), taken = M.measuring.taken();
M.measuring.setMode('area'); M.measuring.click(...at(c.x, c.y, 3000)); return [across, taken, M.measuring.measurements()[1].text, M.measuring.lastOf('distance')]`)
return out
""")
        self.assertTrue(out["done"] and out["saved"])
        self.assertIn("400 \u00d7 400 \u00d7 3,000 mm", out["column"])
        self.assertNotIn("\u2248", out["column"])
        self.assertIn("IfcColumn", out["column"])
        self.assertIn("\u2248 ", out["faceted"])
        self.assertIn("approximate", out["faceted"])
        across, taken, area, last = out["measured"]
        self.assertEqual((taken[0]["approximate"], across[0]["text"][0], area[0], last["approximate"]), (True, "\u2248", "\u2248", True))
        elements = {line.split("\t")[1]: line.split("\t") for line in model_reads.table(aid, "elements.tsv", 2).splitlines() if line.count("\t") > 2}
        self.assertEqual(elements["Column"][3], "400 x 400 x 3000")
        self.assertRegex(elements["Faceted"][3], r"^~4\d\d|^~3\d\d")
        self.assertNotIn("Exact", elements["Column"][4])
        self.run_page(aid, "out.done = await until('__model.built()'); await wait(5000); return out")  # measured a few seconds after it opens
        table = model_reads.table(aid, "takeoff.tsv", 2)
        amounts = {line.split("\t")[1]: line.split("\t") for line in table.split("# total by")[0].splitlines() if line.count("\t") > 5}
        for name, known in expected.items():
            row = amounts[name]
            if known:
                self.assertAlmostEqual(float(row[6]) / known[2], 1, delta=1e-4, msg=name)
                self.assertAlmostEqual(float(row[7]) / known[1], 1, delta=1e-4, msg=name)
            else:
                self.assertTrue(all(cell.startswith("~") for cell in (row[6], row[7], row[9])), row)
        totals = {line.split("\t")[0]: line.split("\t") for line in table.split("# total by storey / class")[1].splitlines()}
        columns = [float(amounts[name][6].strip("~")) for name in ("Column", "Turned column", "Faceted", "Crossed")]
        self.assertEqual(totals["Ground / IfcColumn"][1:3], ["4", totals["Ground / IfcColumn"][2]])
        self.assertAlmostEqual(float(totals["Ground / IfcColumn"][2].strip("~")), sum(columns), delta=1e-4)
        self.assertEqual((totals["Ground / IfcColumn"][2][0], totals["Ground / IfcColumn"][6]), ("~", "2"))  # two of the four are only near
        self.assertAlmostEqual(float(totals["Ground / IfcSlab"][2]) / expected["Slab"][2], 1, delta=1e-4)

    def test_pieces_pins_and_reasons(self):
        """Explode moves the elements inside a file; a pin goes with what a section cuts away; Cancel gives one reason; a new
        part never takes the id of a deleted one."""
        aid = store.publish(type="model", title="House", files=BOX)["id"]
        out = self.run_page(aid, f"const HOUSE = '{base64.b64encode(house().bytes()).decode()}'\n" + r"""
out.one = await page('M.explode(0.5); return q(".md-dock").innerText')
await page('M.explode(0)')
await drop('house.ifc', HOUSE); await until('__model.model().parts.length === 2 && __model.built()._records.length > 1 && !document.querySelector(".md-busy")')
const open = `const part = M.model().parts[1].id, elements = M.built()._records[1].elements, idOf = name => part + '/' + elements.find(e => e.name === name).key, centre = name => new THREE.Box3().setFromObject(M.objectsOf(idOf(name))[0]).getCenter(new THREE.Vector3());`
out.explode = await page(open + `const names = ['Fal 1', 'Fal 2', 'Oszlop 1', 'Borda 1'], home = names.map(centre), whole = new THREE.Box3().setFromObject(M.built().root).getCenter(new THREE.Vector3());
M.explode(1); const off = names.map((n, i) => centre(n).distanceTo(home[i].clone().multiplyScalar(2).sub(whole))); const card = q('.md-dock').innerText, sliders = q('.md-dock').querySelectorAll('input[type=range]').length;
M.explode(0); return [off.map(v => Math.round(v)), names.map((n, i) => Math.round(centre(n).distanceTo(home[i]))), card, sliders]`)
out.pin = await page(open + `const wall = idOf('Fal 1'), whole = M.pinOf(wall); M.applyView({ section: { axis: 'z', at: 1500 } }, false); const cut = M.pinOf(wall), above = M.pinOf(idOf('Oszlop 1')); M.applyView({ section: null }, false); return [!!whole, cut && cut.y > whole.y + 10, above]`)
out.face = await page(`M.applyView({ section: { axis: 'z', at: 1000, flip: true } }, false); const a = M.sections.planes[0].constant; M.applyView({ section: { axis: 'z', at: 99999 } }, false); const b = M.sections.planes[0].constant; M.applyView({ section: null }, false); return [a < -1000 && a > -1001, b > 99999 && b < 100000]`)
out.ids = await page(`M.setSel(['b']); M.dupSel(); const copy = M.sel()[0]; M.setSel(['b']); M.delSel(); M.setSel([copy]); M.dupSel(); return [copy, M.sel()[0]]`)
return out
""")
        self.assertIn("only one piece", out["one"])
        off, back, card, sliders = out["explode"]
        self.assertEqual((off, back, sliders), ([0, 0, 0, 0], [0, 0, 0, 0], 1))
        self.assertNotIn("only one piece", card)
        self.assertEqual(out["pin"], [True, True, None])
        self.assertEqual(out["face"], [True, True])
        self.assertEqual(out["ids"], ["b-2", "b-3"])
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "house.ifc"
            path.write_bytes(house().bytes())
            aid = store.publish(type="model", title="Stopped", path=str(path))["id"]
        probs = self.run_page(aid, r"""
await until('(b => !!b && (b.click(), true))(document.querySelector(".md-busy button"))')
await until('!document.querySelector(".md-busy")'); await wait(1500); return await page('return M.state().probs.map(p => p.msg)')""")
        self.assertEqual(probs, ["Import stopped"])

    def test_in_the_frame_the_app_shows_it_in(self):
        """A sandboxed data: page with the page's own rules: the worker and the library run there, and stopping ends it."""
        aid = store.publish(type="model", title="x", files=BOX)["id"]
        html = self.host.api.handle("GET", f"/artifacts/{aid}/html", {}, None)["html"]
        probe = """<script>addEventListener('message', async e => { if (!e.data || !e.data.library) return; const say = v => parent.postMessage({ probe: v }, '*'), steps = []
try { const made = await modelIfc.start(e.data.ifc.slice(), e.data.library, e.data.wasm, s => { if (steps[steps.length - 1] !== s) steps.push(s) }).done
const work = modelIfc.start(e.data.ifc.slice(), e.data.library, e.data.wasm, () => work.stop()); const stopped = await work.done.catch(x => x.code)
say({ origin: String(origin), elements: made.elements, steps, stopped }) } catch (x) { say({ error: x.code + ' ' + x.message }) } })</script>"""
        url = "data:text/html;charset=utf-8;base64," + base64.b64encode(html.replace("</body>", probe + "</body>").encode()).decode()
        self.host.files["top"] = f"""<!doctype html><iframe id=f sandbox="allow-scripts allow-forms allow-downloads" src="{url}"></iframe><script>
addEventListener('message', e => {{ if (e.data && e.data.probe) window.__probe = e.data.probe }})
window.go = async () => {{ const [library, wasm] = await Promise.all(['library', 'wasm'].map(async name => (await fetch('/dom/' + name)).text())), ifc = Uint8Array.from(atob('{base64.b64encode(house().bytes()).decode()}'), c => c.charCodeAt(0))
document.getElementById('f').contentWindow.postMessage({{ library, wasm, ifc }}, '*') }}</script>"""
        self.host.files["library"] = LIBRARY.read_text("utf-8")
        self.host.files["wasm"] = base64.b64encode(reader()).decode()
        base = "/".join(self.host.url(aid).split("/")[:3])
        r = B.drive(f"await api.go('{base}/dom/top', 1500); await api.top('window.go()'); for (let i = 0; i < 100; i++) {{ const r = await api.top('window.__probe || null'); if (r) return r; await api.sleep(200) }} return 'no answer'")
        self.assertEqual(r["out"], {"origin": "null", "elements": 9, "steps": ["open", "shapes", "data", "write"], "stopped": "stopped"})


if __name__ == "__main__":
    unittest.main()
