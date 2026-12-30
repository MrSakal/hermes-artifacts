/* hermes-artifacts: an IFC building model brought into a 3D model. It is turned once into a GLB that keeps the building's
   tree and what the file says of every element; the IFC itself is not needed again. web-ifc (vendor/web-ifc-api-iife.js)
   reads the file and cuts the openings, in a worker of its own: the page stays free, and stopping ends it at once.
   Classic script: window.modelIfc; under node: module.exports. */
(function (root) {
  'use strict';

  var LIMITS = {
    fileBytes: 100 * 1024 * 1024, // of the IFC
    bytes: 12 * 1024 * 1024,      // of the GLB (models.py MAX_MESH_BYTES)
    nodes: 20000, triangles: 5000000, depth: 60, // as files.js reads them
    memory: 1536 * 1024 * 1024
  };
  var SILENT_MS = 180000; // no step for this long: the file is given up

  /** What runs in the worker: one function that uses nothing outside itself, as only its text goes there. */
  function makeConverter(LIMITS) {
    var GRID = 100000;                    // points are kept to 0.01 mm
    var FAR = 1000;                       // m from the origin past which a model is brought near it
    var COARSEST_STEP = 0.0005;           // m between the steps of a packed point, at most
    var WORTH_PACKING = 200;              // numbers of a mesh from which packing saves more than saying how
    var TEXT_CHARS = 300, SET_ROWS = 200, SETS = 60, NESTED = 3;
    var ALWAYS = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    var PREFIX = { EXA: 'E', PETA: 'P', TERA: 'T', GIGA: 'G', MEGA: 'M', KILO: 'k', HECTO: 'h', DECA: 'da', DECI: 'd', CENTI: 'c', MILLI: 'm', MICRO: '\u00b5', NANO: 'n' };
    var SYMBOL = { METRE: 'm', SQUARE_METRE: 'm\u00b2', CUBIC_METRE: 'm\u00b3', GRAM: 'g', SECOND: 's', RADIAN: 'rad', DEGREE_CELSIUS: '\u00b0C', KELVIN: 'K', WATT: 'W', PASCAL: 'Pa', NEWTON: 'N', JOULE: 'J', LUX: 'lx', LUMEN: 'lm', VOLT: 'V', AMPERE: 'A', HERTZ: 'Hz',
      FOOT: 'ft', INCH: 'in', 'SQUARE FOOT': 'ft\u00b2', 'SQUARE INCH': 'in\u00b2', 'CUBIC FOOT': 'ft\u00b3', 'CUBIC INCH': 'in\u00b3', DEGREE: '\u00b0' };
    var UNIT_OF = { IFCLENGTHMEASURE: 'LENGTHUNIT', IFCPOSITIVELENGTHMEASURE: 'LENGTHUNIT', IFCNONNEGATIVELENGTHMEASURE: 'LENGTHUNIT', IFCAREAMEASURE: 'AREAUNIT', IFCVOLUMEMEASURE: 'VOLUMEUNIT', IFCPLANEANGLEMEASURE: 'PLANEANGLEUNIT',
      IFCPOSITIVEPLANEANGLEMEASURE: 'PLANEANGLEUNIT', IFCMASSMEASURE: 'MASSUNIT', IFCTIMEMEASURE: 'TIMEUNIT', IFCPOWERMEASURE: 'POWERUNIT', IFCPRESSUREMEASURE: 'PRESSUREUNIT', IFCTHERMODYNAMICTEMPERATUREMEASURE: 'THERMODYNAMICTEMPERATUREUNIT' };
    var QUANTITY = { LengthValue: 'LENGTHUNIT', AreaValue: 'AREAUNIT', VolumeValue: 'VOLUMEUNIT', WeightValue: 'MASSUNIT', TimeValue: 'TIMEUNIT', CountValue: '' };

    function refusal(code, message, more) { return Object.assign(new Error(message), { code: code }, more); }
    function listOf(value) { return Array.isArray(value) ? value : value == null ? [] : [value]; }

    // ------------------------------------------------------------ matrices, column by column
    function times(a, b) {
      var out = new Array(16);
      for (var c = 0; c < 4; c++) for (var r = 0; r < 4; r++) out[c * 4 + r] = a[r] * b[c * 4] + a[r + 4] * b[c * 4 + 1] + a[r + 8] * b[c * 4 + 2] + a[r + 12] * b[c * 4 + 3];
      return out;
    }
    function turns(m) { return m[0] * (m[5] * m[10] - m[9] * m[6]) - m[4] * (m[1] * m[10] - m[9] * m[2]) + m[8] * (m[1] * m[6] - m[5] * m[2]); }
    function inverse(m) {
      var d = turns(m);
      if (!(Math.abs(d) > 1e-18)) return null;
      var o = [(m[5] * m[10] - m[9] * m[6]) / d, (m[9] * m[2] - m[1] * m[10]) / d, (m[1] * m[6] - m[5] * m[2]) / d, 0,
        (m[8] * m[6] - m[4] * m[10]) / d, (m[0] * m[10] - m[8] * m[2]) / d, (m[4] * m[2] - m[0] * m[6]) / d, 0,
        (m[4] * m[9] - m[8] * m[5]) / d, (m[8] * m[1] - m[0] * m[9]) / d, (m[0] * m[5] - m[4] * m[1]) / d, 0, 0, 0, 0, 1];
      for (var r = 0; r < 3; r++) o[12 + r] = -(o[r] * m[12] + o[4 + r] * m[13] + o[8 + r] * m[14]);
      return o;
    }

    /** A placement without its scale (web-ifc leaves a shape in the file's unit and scales it to metres there). */
    function unscaled(m) {
      var scale = Math.cbrt(Math.abs(turns(m)));
      return scale > 0 ? m.map(function (v, i) { return i < 12 ? v / scale : v; }) : null;
    }

    // ------------------------------------------------------------ shapes
    /** A shape's triangles over whole grid steps, each point once, without triangles that fall together. */
    function weld(vertices, indices, matrix) {
      var n = vertices.length / 6, size = 16;
      while (size < n * 2) size *= 2;
      var slots = new Int32Array(size), place = new Int32Array(n), points = new Int32Array(n * 3), count = 0, kept = [], mirrored = turns(matrix) < 0;
      for (var i = 0; i < n; i++) {
        var vx = vertices[i * 6], vy = vertices[i * 6 + 1], vz = vertices[i * 6 + 2];
        var x = Math.round((matrix[0] * vx + matrix[4] * vy + matrix[8] * vz + matrix[12]) * GRID);
        var y = Math.round((matrix[1] * vx + matrix[5] * vy + matrix[9] * vz + matrix[13]) * GRID);
        var z = Math.round((matrix[2] * vx + matrix[6] * vy + matrix[10] * vz + matrix[14]) * GRID);
        if (!(Math.abs(x) < 2e9 && Math.abs(y) < 2e9 && Math.abs(z) < 2e9)) return null; // over 20 km across, or no number
        var slot = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & (size - 1);
        while (slots[slot]) {
          var other = (slots[slot] - 1) * 3;
          if (points[other] === x && points[other + 1] === y && points[other + 2] === z) break;
          slot = (slot + 1) & (size - 1);
        }
        if (!slots[slot]) { points[count * 3] = x; points[count * 3 + 1] = y; points[count * 3 + 2] = z; slots[slot] = ++count; }
        place[i] = slots[slot] - 1;
      }
      for (var t = 0; t + 2 < indices.length; t += 3) {
        var a = place[indices[t]], b = place[indices[t + 1]], c = place[indices[t + 2]];
        if (a !== b && b !== c && a !== c) { if (mirrored) kept.push(a, c, b); else kept.push(a, b, c); }
      }
      return kept.length ? { points: points.slice(0, count * 3), indices: kept } : null;
    }
    function hash(numbers) {
      var a = 0x811c9dc5, b = 0x41c6ce57;
      for (var i = 0; i < numbers.length; i++) { a = Math.imul(a ^ numbers[i], 0x01000193); b = Math.imul(b ^ (numbers[i] + (a >>> 13)), 0x5bd1e995); }
      return (a >>> 0).toString(36) + (b >>> 0).toString(36) + '.' + numbers.length;
    }
    function together(pieces) {
      if (pieces.length === 1) return pieces[0];
      var points = [], indices = [];
      pieces.forEach(function (piece) {
        var first = points.length / 3;
        piece.points.forEach(function (v) { points.push(v); });
        piece.indices.forEach(function (v) { indices.push(v + first); });
      });
      return { points: Int32Array.from(points), indices: indices };
    }

    // ------------------------------------------------------------ round shapes
    // A circle becomes a polygon with its corners on the circle, so its mesh is smaller than the shape. Where the file
    // says the radius, what the flat facets leave out is known exactly and is added back.
    var STEEPEST = 0.45;    // rad: two faces that meet at less may be facets of one round face (web-ifc's coarsest is 2 pi / 16)
    var SLIVER = 20;        // grid steps: a triangle lower than this has no direction to trust
    var FEWEST_FOLDS = 3;   // a roof has a flat fold or two; a round face has more
    var MOST_TRIANGLES = 200000; // shortcut: of a mesh with more, nothing is worked out and it counts as approximate; raise when single elements get there
    function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
    function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
    function plus(a, b, k) { return [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]; }
    function unit(a) { var long = Math.sqrt(dot(a, a)) || 1; return [a[0] / long, a[1] / long, a[2] / long]; }
    function angleBetween(a, b) { return Math.atan2(Math.sqrt(dot(cross(a, b), cross(a, b))), dot(a, b)); }
    function groups(n) {
      var above = new Int32Array(n);
      for (var i = 0; i < n; i++) above[i] = i;
      function top(i) { while (above[i] !== i) i = above[i] = above[above[i]]; return i; }
      return { top: top, join: function (a, b) { above[top(a)] = top(b); } };
    }

    /** What the flat facets of a mesh leave out of its round faces. null: it has none. {exact: false}: it has, and no
        radius of the file explains them all. Else {exact: true, volume, area (of the true shape, m3 and m2), bulges:
        [{normal, half, radius, ends}] for its size}. radii: of the element's circles, in grid steps; others: the file
        also has shapes whose curves are not read. */
    function roundness(points, indices, radii, others) {
      var n = indices.length / 3, t, k;
      if (n > MOST_TRIANGLES) return { exact: false };
      var normals = new Array(n), areas = new Float64Array(n), heights = new Float64Array(n), firstOf = new Map(), folds = [], open = false;
      function at(corner) { var v = indices[corner] * 3; return [points[v], points[v + 1], points[v + 2]]; }
      var faces = groups(n), many = points.length / 3, area = 0, volume = 0;
      for (t = 0; t < n; t++) {
        var a = at(t * 3), b = at(t * 3 + 1), c = at(t * 3 + 2), way = cross(plus(b, a, -1), plus(c, a, -1)), twice = Math.sqrt(dot(way, way));
        var longest = Math.max(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]), Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]));
        normals[t] = way; areas[t] = twice / 2; heights[t] = twice / longest;
        area += twice / 2; volume += dot(plus(a, at(0), -1), cross(plus(b, at(0), -1), plus(c, at(0), -1))) / 6;
      }
      for (t = 0; t < n; t++) for (k = 0; k < 3; k++) {
        var from = indices[t * 3 + k], to = indices[t * 3 + (k + 1) % 3], back = to * many + from, key = from * many + to;
        if (!firstOf.has(back)) { if (firstOf.has(key)) open = true; else firstOf.set(key, t * 3 + k); continue; }
        var other = (firstOf.get(back) / 3) | 0, low = Math.min(heights[t], heights[other]);
        firstOf.delete(back);
        var turn = low < SLIVER ? 0 : angleBetween(normals[t], normals[other]);
        if (low < SLIVER) { if (Math.max(areas[t], areas[other]) > 0 && Math.abs(angleBetween(normals[t], normals[other])) < STEEPEST) faces.join(t, other); continue; }
        if (turn < 0.003 + 2 / low) faces.join(t, other);
        else folds.push({ a: t, b: other, corner: t * 3 + k, turn: turn });
      }
      if (firstOf.size) open = true;
      if (folds.filter(function (f) { return f.turn < STEEPEST; }).length < FEWEST_FOLDS || !others && !radii.length) return null;
      if (open || !radii.length) return { exact: false };

      // each flat face, and which of them are facets: they meet another face at a shallow angle
      var facets = new Map(), normalOf = new Map(), bent = [];
      for (t = 0; t < n; t++) { var f = faces.top(t); normalOf.set(f, plus(normalOf.get(f) || [0, 0, 0], normals[t], 1)); }
      normalOf.forEach(function (v, face) { normalOf.set(face, unit(v)); });
      folds = folds.filter(function (fold) { fold.a = faces.top(fold.a); fold.b = faces.top(fold.b); return fold.a !== fold.b; });
      folds.forEach(function (fold) {
        fold.turn = angleBetween(normalOf.get(fold.a), normalOf.get(fold.b));
        var start = at(fold.corner), end = at(fold.corner - fold.corner % 3 + (fold.corner + 1) % 3);
        fold.edge = plus(end, start, -1);
        fold.convex = dot(cross(normalOf.get(fold.a), normalOf.get(fold.b)), fold.edge) > 0;
        if (fold.turn >= STEEPEST) return;
        bent.push(fold);
        [fold.a, fold.b].forEach(function (face) {
          var facet = facets.get(face);
          if (!facet) facets.set(face, facet = { along: fold.edge, area: 0, low: [Infinity, Infinity], high: [-Infinity, -Infinity], error: null });
          else if (dot(fold.edge, fold.edge) > dot(facet.along, facet.along)) facet.along = fold.edge;
        });
      });
      facets.forEach(function (facet, face) { facet.normal = normalOf.get(face); facet.along = unit(facet.along); facet.across = cross(facet.normal, facet.along); });
      for (t = 0; t < n; t++) {
        var facet = facets.get(faces.top(t));
        if (!facet) continue;
        facet.area += areas[t];
        for (k = 0; k < 3; k++) {
          var p = at(t * 3 + k), reach = [dot(p, facet.across), dot(p, facet.along)];
          facet.height = dot(p, facet.normal);
          for (var i = 0; i < 2; i++) { facet.low[i] = Math.min(facet.low[i], reach[i]); facet.high[i] = Math.max(facet.high[i], reach[i]); }
        }
      }
      facets.forEach(function (facet) { facet.width = facet.high[0] - facet.low[0]; });

      // facets that meet are one round face, of the radius that explains the angles between them best
      var numbers = new Map(), rounds = groups(facets.size), about = new Map(), known = true;
      facets.forEach(function (facet, face) { numbers.set(face, numbers.size); });
      bent.forEach(function (fold) { rounds.join(numbers.get(fold.a), numbers.get(fold.b)); });
      function half(width, radius) { return width >= 2 * radius ? Infinity : Math.asin(width / 2 / radius); }
      bent.forEach(function (fold) {
        var one = facets.get(fold.a), two = facets.get(fold.b), number = rounds.top(numbers.get(fold.a)), round = about.get(number);
        if (!round) about.set(number, round = { convex: fold.convex, off: radii.map(function () { return 0; }), turns: 0, noise: 0 });
        var edge = unit(fold.edge), loose = 0.002 + 4 / Math.sqrt(dot(fold.edge, fold.edge));
        if (round.convex !== fold.convex || Math.abs(dot(edge, one.along)) < 1 - loose || Math.abs(dot(edge, two.along)) < 1 - loose) known = false;
        round.turns += fold.turn; round.noise += 1 / one.width + 1 / two.width;
        radii.forEach(function (radius, r) { round.off[r] += half(one.width, radius) + half(two.width, radius) - fold.turn; });
      });
      about.forEach(function (round) {
        var best = 0;
        round.off.forEach(function (off, r) { if (Math.abs(off) < Math.abs(round.off[best])) best = r; });
        round.radius = radii[best];
        if (!(Math.abs(round.off[best]) <= round.turns * 0.03 + round.noise)) known = false;
      });
      if (!known) return { exact: false };

      var bulges = [];
      facets.forEach(function (facet, face) {
        var round = about.get(rounds.top(numbers.get(face))), h = half(facet.width, round.radius);
        facet.sign = round.convex ? 1 : -1;
        facet.outside = round.radius * round.radius * (h - Math.sin(h) * Math.cos(h)); // between the chord and the circle
        volume += facet.sign * facet.area / facet.width * facet.outside;
        area += facet.area * (h / Math.sin(h) - 1);
        if (!round.convex) return;
        var middle = plus(plus([0, 0, 0], facet.across, (facet.low[0] + facet.high[0]) / 2), facet.normal, facet.height - round.radius * Math.cos(h));
        bulges.push({ normal: facet.normal, half: h, along: facet.along, radius: round.radius / GRID, ends: [facet.low[1], facet.high[1]].map(function (v) { return plus(middle, facet.along, v).map(function (x) { return x / GRID; }); }) });
      });
      // the flat faces a round one ends at: a disc grows by what its polygon left out, the face round a hole shrinks
      folds.forEach(function (fold) {
        if (fold.turn < STEEPEST) return;
        [[fold.a, fold.b], [fold.b, fold.a]].forEach(function (pair) {
          var facet = facets.get(pair[0]), end = facet && normalOf.get(pair[1]), share = facet && Math.abs(dot(fold.edge, facet.across)) / facet.width;
          if (!facet || share < 1e-3) return;
          if (facets.has(pair[1])) { known = false; return; } // two round faces cut each other: a curve no radius says
          area += facet.sign * (fold.convex ? 1 : -1) * facet.outside * share / Math.max(Math.abs(dot(end, facet.along)), 1e-3);
        });
      });
      return known ? { exact: true, volume: Math.abs(volume) / Math.pow(GRID, 3), area: area / GRID / GRID, bulges: bulges } : { exact: false };
    }
    /** The size of a placed shape along the axes, its round faces whole. */
    function trueSize(points, bulges, matrix) {
      var low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity], axis;
      function reach(at, more) { low[axis] = Math.min(low[axis], at - more); high[axis] = Math.max(high[axis], at + more); }
      for (axis = 0; axis < 3; axis++) {
        var way = [matrix[axis], matrix[axis + 4], matrix[axis + 8]];
        for (var i = 0; i < points.length; i += 3) reach((way[0] * points[i] + way[1] * points[i + 1] + way[2] * points[i + 2]) / GRID, 0);
        bulges.forEach(function (bulge) {
          var side = plus(way, bulge.along, -dot(way, bulge.along)), long = Math.sqrt(dot(side, side));
          if (long < 1e-6) return;
          [1, -1].forEach(function (sign) {
            if (angleBetween(side.map(function (v) { return v * sign; }), bulge.normal) > bulge.half + 1e-9) return;
            bulge.ends.forEach(function (end) { var v = dot(way, end) + sign * bulge.radius * long; low[axis] = Math.min(low[axis], v); high[axis] = Math.max(high[axis], v); });
          });
        });
      }
      return high.map(function (v, a) { return v - low[a]; });
    }
    var INNER = ['Representations', 'Items', 'MappingSource', 'MappedRepresentation', 'SweptArea', 'FirstOperand', 'SecondOperand', 'TreeRootExpression', 'OuterCurve', 'InnerCurves', 'Segments', 'ParentCurve', 'BasisCurve', 'ParentProfile', 'Profiles', 'Curve', 'Directrix'];
    var STRAIGHT = /^IFC(PRODUCTDEFINITIONSHAPE|SHAPEREPRESENTATION|REPRESENTATIONMAP|MAPPEDITEM|EXTRUDEDAREASOLID|BOOLEAN(CLIPPING)?RESULT|CSGSOLID|BLOCK|HALFSPACESOLID|POLYGONALBOUNDEDHALFSPACE|BOXEDHALFSPACE|(RECTANGLE|CIRCLE|CIRCLEHOLLOW|ARBITRARYCLOSED|TRAPEZIUM|COMPOSITE|DERIVED)PROFILEDEF|ARBITRARYPROFILEDEFWITHVOIDS|POLYLINE|LINE|CIRCLE|TRIMMEDCURVE|COMPOSITECURVE(SEGMENT)?|INDEXEDPOLYCURVE|SWEPTDISKSOLID|RIGHTCIRCULARCYLINDER)$/i;
    /** The radii of an element's shape and of what is cut from it, in the file's unit: {radii, flat: nothing else can be round}. */
    function radiiOf(file, id, holes) {
      var radii = new Set(), flat = true, seen = new Set(), waiting = [id].concat(holes.get(id) || []).map(function (product) { return (file.line(product) || {}).Representation; });
      function add(value) { value = +plain(value); if (value > 0) radii.add(value); }
      while (waiting.length && seen.size < 2000) {
        var ref = waiting.pop(), line = file.line(ref);
        if (!line || seen.has(ref.value)) continue;
        seen.add(ref.value);
        if (!STRAIGHT.test(file.className(ref.value))) { flat = false; continue; }
        add(line.Radius); add(line.InnerRadius);
        if (line.WallThickness) add(plain(line.Radius) - plain(line.WallThickness));
        if (line.Segments && line.Points) arcRadii(line).forEach(add);
        INNER.forEach(function (name) { listOf(line[name]).forEach(function (inner) { if (inner && typeof inner.value === 'number') waiting.push(inner); }); });
      }
      function arcRadii(curve) {
        var list = listOf((file.line(curve.Points) || {}).CoordList).map(function (point) { return listOf(point).map(function (v) { return +plain(v); }); });
        return listOf(curve.Segments).filter(function (s) { return s && s.name === 'IFCARCINDEX'; }).map(function (arc) {
          var c = listOf(arc.value).map(function (number) { var p = list[plain(number) - 1] || []; return [p[0] || 0, p[1] || 0, p[2] || 0]; });
          if (c.length !== 3) return 0;
          var a = plus(c[1], c[0], -1), b = plus(c[2], c[0], -1), across = cross(a, b), far = plus(b, a, -1);
          return Math.sqrt(dot(a, a) * dot(b, b) * dot(far, far) / dot(across, across)) / 2; // of the circle through three points
        });
      }
      return { radii: Array.from(radii), flat: flat && !waiting.length };
    }
    function readHoles(file) {
      var holes = new Map();
      file.each('IFCRELVOIDSELEMENT', function (relation) {
        var id = (relation.RelatingBuildingElement || {}).value;
        if (relation.RelatedOpeningElement) holes.set(id, (holes.get(id) || []).concat([relation.RelatedOpeningElement.value]));
      });
      return holes;
    }

    /** Every element with a shape: {placed: id -> {mesh, matrix, scale (metres in the file's unit)}, meshes: [[{colour, points, indices}]]}. The same shape
        is kept once, however many elements have it. */
    function readShapes(api, model, say) {
      var placed = new Map(), meshes = [], known = new Map(), triangles = 0, bytes = 0, told = 0;
      api.StreamAllMeshes(model, function (mesh, at, all) {
        if (at - told >= 50 || at === 0) { told = at; say('shapes', at, all); }
        var origin = null, back = null, scale = 1, byColour = new Map(), key = '';
        for (var i = 0; i < mesh.geometries.size(); i++) {
          var part = mesh.geometries.get(i), matrix = Array.from(part.flatTransformation);
          if (!matrix.every(isFinite)) continue;
          if (!origin) { origin = unscaled(matrix); scale = Math.cbrt(Math.abs(turns(matrix))); back = origin && inverse(origin); if (!back) { origin = null; continue; } }
          var geometry = api.GetGeometry(model, part.geometryExpressID);
          var shape = weld(api.GetVertexArray(geometry.GetVertexData(), geometry.GetVertexDataSize()), api.GetIndexArray(geometry.GetIndexData(), geometry.GetIndexDataSize()), times(back, matrix));
          geometry.delete();
          if (!shape) continue;
          triangles += shape.indices.length / 3;
          if (triangles > LIMITS.triangles) throw refusal('ifcTooBig', 'the file has more than ' + LIMITS.triangles + ' triangles');
          var c = part.color, colour = [c.x, c.y, c.z, c.w].map(function (v) { return Math.round(Math.max(0, Math.min(1, v)) * 255); }).join();
          if (!byColour.has(colour)) byColour.set(colour, []);
          byColour.get(colour).push(shape);
          key += colour + ':' + hash(shape.points) + ':' + hash(shape.indices) + ';';
        }
        if (!byColour.size) return;
        if (!known.has(key)) {
          known.set(key, meshes.length);
          meshes.push(Array.from(byColour, function (entry) { return Object.assign({ colour: entry[0] }, together(entry[1])); }));
          meshes[meshes.length - 1].forEach(function (p) { bytes += p.points.length * 2; }); // the least they can take
          if (bytes > LIMITS.bytes) throw refusal('ifcTooBig', 'its shapes alone are over ' + LIMITS.bytes / 1048576 + ' MB');
        }
        placed.set(mesh.expressID, { mesh: known.get(key), matrix: origin, scale: scale });
        if (placed.size > LIMITS.nodes) throw refusal('ifcTooMany', 'more than ' + LIMITS.nodes + ' elements', { count: all });
      });
      return { placed: placed, meshes: meshes };
    }

    // ------------------------------------------------------------ what the file says of its elements
    function reader(api, model) {
      var lines = new Map(), types = new Map();
      /** A line of the file, or null when it is missing or can't be read. */
      function line(ref) {
        var id = ref && typeof ref === 'object' ? ref.value : ref;
        if (typeof id !== 'number') return null;
        if (!lines.has(id)) { var found = null; try { found = api.GetLine(model, id) || null; } catch (e) { /* damaged: as if missing */ } lines.set(id, found); }
        return lines.get(id);
      }
      function idsOf(name, withSubtypes) {
        var found = api.GetLineIDsWithType(model, api.GetTypeCodeFromName(name), !!withSubtypes), ids = [];
        for (var i = 0; i < found.size(); i++) ids.push(found.get(i));
        return ids;
      }
      return {
        line: line, idsOf: idsOf,
        /** Runs visit(line) on every line of a type; they are not kept in memory. */
        each: function (name, visit) {
          idsOf(name).forEach(function (id) { var l = null; try { l = api.GetLine(model, id); } catch (e) { return; } if (l) visit(l); });
        },
        className: function (id) {
          var code = api.GetLineType(model, id);
          if (!types.has(code)) types.set(code, api.GetNameFromTypeCode(code));
          return types.get(code);
        }
      };
    }
    /** A value of the file as text, a number or a yes/no; null when there is none. */
    function plain(value) {
      while (value && typeof value === 'object' && !Array.isArray(value)) {
        if (/^IFC(BOOLEAN|LOGICAL)$/.test(value.name) && /^[TF]$/.test(value.value)) return value.value === 'T'; // .T. and .F.
        value = value.value;
      }
      if (value == null || value === '') return null;
      if (typeof value === 'number') return isFinite(value) ? +value.toPrecision(7) : null;
      return typeof value === 'boolean' ? value : String(value).slice(0, TEXT_CHARS);
    }
    function unitSymbol(unit) {
      if (!unit) return '';
      var name = String(plain(unit.Name) || '').toUpperCase();
      return (PREFIX[plain(unit.Prefix)] || '') + (SYMBOL[name] || (plain(unit.Prefix) || !name ? '' : String(plain(unit.Name))));
    }
    function readUnits(file) {
      var units = {};
      file.idsOf('IFCPROJECT').slice(0, 1).forEach(function (id) {
        var assigned = file.line((file.line(id) || {}).UnitsInContext);
        listOf(assigned && assigned.Units).forEach(function (ref) { var unit = file.line(ref); if (unit && plain(unit.UnitType)) units[plain(unit.UnitType)] = unitSymbol(unit); });
      });
      return units;
    }
    /** The properties and amounts of the file's elements: setsOf(element id) -> numbers of `table`, each [name, {property: value}] there once. */
    function readSets(file, units, wanted, typeOf) {
      var table = [], known = new Map(), read = new Map(), setsOf = new Map();
      function withUnit(value, measure, unitRef) {
        var shown = plain(value), symbol = unitRef ? unitSymbol(file.line(unitRef)) : units[measure];
        return typeof shown === 'number' && symbol ? shown + ' ' + symbol : shown;
      }
      function measured(value, unitRef) { return withUnit(value, UNIT_OF[value && value.name], unitRef); }
      function valueOf(property, depth) {
        if (property.NominalValue !== undefined) return measured(property.NominalValue, property.Unit);
        if (property.EnumerationValues) return listOf(property.EnumerationValues).map(plain).join(', ');
        if (property.ListValues) return listOf(property.ListValues).slice(0, 50).map(function (v) { return measured(v, property.Unit); }).join(', ');
        if (property.UpperBoundValue !== undefined) return [property.LowerBoundValue, property.UpperBoundValue].map(function (v) { var m = measured(v, property.Unit); return m == null ? '' : m; }).join(' \u2013 ');
        for (var field in QUANTITY) if (property[field] !== undefined) return withUnit(property[field], QUANTITY[field], property.Unit);
        var inner = property.HasProperties || property.HasQuantities;
        return inner && depth < NESTED ? rowsOf(inner, depth + 1) : null;
      }
      function rowsOf(refs, depth) {
        var rows = {};
        listOf(refs).slice(0, SET_ROWS).forEach(function (ref) {
          var property = file.line(ref), value = property && property.Name ? valueOf(property, depth) : null;
          if (value != null && value !== '') rows[plain(property.Name)] = value;
        });
        return rows;
      }
      function setNumber(ref) {
        var id = ref && ref.value;
        if (!read.has(id)) {
          var set = file.line(ref), rows = set ? rowsOf(set.HasProperties || set.Quantities, 0) : {}, number = -1;
          if (Object.keys(rows).length) {
            var entry = [String(plain(set.Name) || 'Properties'), rows], text = JSON.stringify(entry);
            if (!known.has(text)) { known.set(text, table.length); table.push(entry); }
            number = known.get(text);
          }
          read.set(id, number);
        }
        return read.get(id);
      }
      function give(id, refs) {
        var own = setsOf.get(id) || [];
        listOf(refs).forEach(function (ref) { var number = setNumber(ref); if (number >= 0 && own.indexOf(number) < 0 && own.length < SETS) own.push(number); });
        if (own.length) setsOf.set(id, own);
      }
      typeOf.forEach(function (type, id) { if (wanted.has(id) && type.HasPropertySets) give(id, type.HasPropertySets); }); // the element's own come after its type's
      file.each('IFCRELDEFINESBYPROPERTIES', function (relation) {
        listOf(relation.RelatedObjects).forEach(function (ref) { if (wanted.has(ref.value)) give(ref.value, relation.RelatingPropertyDefinition); });
      });
      return { table: table, setsOf: setsOf };
    }
    function readMaterials(file, units, wanted) {
      var of = new Map();
      function names(ref, depth) {
        var m = file.line(ref);
        if (!m || depth > 4) return [];
        var layers = m.MaterialLayers || m.MaterialProfiles || m.MaterialConstituents || m.Materials;
        if (layers) return [].concat.apply([], listOf(layers).slice(0, 30).map(function (r) { return names(r, depth + 1); }));
        if (m.ForLayerSet || m.ForProfileSet) return names(m.ForLayerSet || m.ForProfileSet, depth + 1);
        if (m.Material) {
          var thick = plain(m.LayerThickness), inner = names(m.Material, depth + 1);
          return thick ? inner.map(function (n) { return n + ' (' + thick + (units.LENGTHUNIT ? ' ' + units.LENGTHUNIT : '') + ')'; }) : inner;
        }
        return m.Name && plain(m.Name) ? [String(plain(m.Name))] : [];
      }
      file.each('IFCRELASSOCIATESMATERIAL', function (relation) {
        var found = null;
        listOf(relation.RelatedObjects).forEach(function (ref) { if (wanted.has(ref.value)) { found = found || names(relation.RelatingMaterial, 0); of.set(ref.value, found); } });
      });
      return of;
    }
    function readParents(file) {
      var parents = new Map();
      function give(name, above, below) {
        file.each(name, function (relation) {
          var top = relation[above] && relation[above].value;
          listOf(relation[below]).forEach(function (ref) { if (!parents.has(ref.value)) parents.set(ref.value, top); });
        });
      }
      give('IFCRELAGGREGATES', 'RelatingObject', 'RelatedObjects');
      give('IFCRELNESTS', 'RelatingObject', 'RelatedObjects');
      give('IFCRELCONTAINEDINSPATIALSTRUCTURE', 'RelatingStructure', 'RelatedElements');
      return parents;
    }

    // ------------------------------------------------------------ the GLB
    /** The nodes of the building in the file's order, each below what holds it: [{id, parent (a place in the list, or -1)}]. */
    function treeOf(placed, parents) {
      var nodes = [], placeOf = new Map();
      function add(id, depth, open) {
        if (placeOf.has(id)) return placeOf.get(id);
        var above = parents.get(id);
        open.add(id);
        var parent = above == null || open.has(above) || depth > LIMITS.depth ? -1 : add(above, depth + 1, open);
        nodes.push({ id: id, parent: parent });
        placeOf.set(id, nodes.length - 1);
        return nodes.length - 1;
      }
      placed.forEach(function (shape, id) { add(id, 1, new Set()); });
      if (nodes.length > LIMITS.nodes) throw refusal('ifcTooMany', 'more than ' + LIMITS.nodes + ' elements', { count: nodes.length });
      return nodes;
    }
    /** How far the model is moved to stand near the origin, in whole metres ([0, 0, 0]: it does already). */
    function nearOrigin(shapes) {
      var low = [Infinity, Infinity, Infinity], far = [false, false, false];
      shapes.placed.forEach(function (shape) {
        for (var axis = 0; axis < 3; axis++) { var v = shape.matrix[12 + axis]; low[axis] = Math.min(low[axis], v); far[axis] = far[axis] || Math.abs(v) > FAR; }
      });
      return low.map(function (v, axis) { return far[axis] ? Math.floor(v) : 0; }); // a height near zero stays the real one
    }
    function linear(byte) { var v = byte / 255; return +(v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)).toFixed(4); }
    function hex(colour) { return '#' + colour.split(',').slice(0, 3).map(function (v) { return (+v + 256).toString(16).slice(1); }).join(''); }

    function writeGlb(json, body) {
      var text = new TextEncoder().encode(JSON.stringify(json)), textLength = Math.ceil(text.length / 4) * 4;
      var out = new Uint8Array(28 + textLength + body.length).fill(0x20, 20, 20 + textLength), view = new DataView(out.buffer);
      [0x46546C67, 2, out.length, textLength, 0x4E4F534A].forEach(function (v, i) { view.setUint32(i * 4, v, true); });
      out.set(text, 20);
      view.setUint32(20 + textLength, body.length, true); view.setUint32(24 + textLength, 0x004E4942, true);
      out.set(body, 28 + textLength);
      return out;
    }
    /** The meshes as glTF writes them. `packed`: points in 16 bits where that keeps them to half a millimetre; a mesh's
        `frame` then says how its points become metres. Colours of one IFC material make one glTF material. */
    function writeMeshes(json, meshes, packed) {
      var views = new Map(), indexAccessors = new Map(); // each kind of numbers lies in one view; the same indices are kept once
      function add(data, accessor, target, stride) {
        var bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength), kind = accessor.componentType + ':' + target;
        if (!views.has(kind)) views.set(kind, { number: json.bufferViews.push(Object.assign({ buffer: 0, target: target }, stride ? { byteStride: stride } : {})) - 1, length: 0, pieces: [] });
        var view = views.get(kind);
        accessor.bufferView = view.number;
        if (view.length) accessor.byteOffset = view.length;
        view.pieces.push(bytes);
        view.length += Math.ceil(bytes.length / 4) * 4;
        return json.accessors.push(accessor) - 1;
      }
      function addIndices(indices, many) {
        var key = hash(indices) + (many < 65536);
        if (!indexAccessors.has(key)) {
          var data = many < 65536 ? Uint16Array.from(indices) : Uint32Array.from(indices);
          indexAccessors.set(key, add(data, { componentType: many < 65536 ? 5123 : 5125, count: data.length, type: 'SCALAR' }, 34963));
        }
        return indexAccessors.get(key);
      }
      var frames = meshes.map(function (mesh) {
        var low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity], axis;
        mesh.forEach(function (p) { for (var i = 0; i < p.points.length; i++) { axis = i % 3; low[axis] = Math.min(low[axis], p.points[i]); high[axis] = Math.max(high[axis], p.points[i]); } });
        var step = Math.max(high[0] - low[0], high[1] - low[1], high[2] - low[2]) / 65000;
        var numbers = mesh.reduce(function (sum, p) { return sum + p.points.length; }, 0);
        var middle = low.map(function (v, a) { return (v + high[a]) / 2; }), small = packed && numbers >= WORTH_PACKING && step <= COARSEST_STEP * GRID;
        mesh.accessors = mesh.map(function (p) {
          var many = p.points.length / 3, points = small ? new Int16Array(many * 4) : new Float32Array(many * 3), wide = small ? 4 : 3, least = [Infinity, Infinity, Infinity], most = [-Infinity, -Infinity, -Infinity];
          for (var i = 0; i < p.points.length; i++) {
            axis = i % 3;
            var at = (i - axis) / 3 * wide + axis;
            points[at] = small ? Math.round((p.points[i] - middle[axis]) / step) : p.points[i] / GRID;
            least[axis] = Math.min(least[axis], points[at]); most[axis] = Math.max(most[axis], points[at]);
          }
          if (!small) { least = least.map(shortFloat); most = most.map(shortFloat); }
          return { points: add(points, { componentType: small ? 5122 : 5126, count: many, type: 'VEC3', min: least, max: most }, 34962, small ? 8 : 0), indices: addIndices(p.indices, many) };
        });
        if (!small) return null;
        var scale = step / GRID;
        return [scale, 0, 0, 0, 0, scale, 0, 0, 0, 0, scale, 0, middle[0] / GRID, middle[1] / GRID, middle[2] / GRID, 1];
      });
      if (frames.some(Boolean)) json.extensionsUsed = json.extensionsRequired = ['KHR_mesh_quantization'];
      var length = 0;
      views.forEach(function (view) { json.bufferViews[view.number].byteOffset = length; json.bufferViews[view.number].byteLength = view.length; length += view.length; });
      var body = new Uint8Array(length), at = 0;
      views.forEach(function (view) { view.pieces.forEach(function (bytes) { body.set(bytes, at); at += Math.ceil(bytes.length / 4) * 4; }); });
      json.buffers = [{ byteLength: length }];
      return { body: body, frames: frames };
    }
    /** A bound as few digits say it: the points lie on a grid of 0.01 mm. */
    function shortFloat(v) { return +v.toFixed(5); }
    /** An element's placement, as short as it can be said. */
    function placement(matrix) {
      var turned = false, i;
      for (i = 0; i < 12; i++) turned = turned || Math.abs(matrix[i] - ALWAYS[i]) > 1e-7;
      if (turned) return { matrix: matrix.map(function (v, k) { return k > 11 ? +v.toFixed(5) : +v.toPrecision(9); }) };
      var move = matrix.slice(12, 15).map(function (v) { return +v.toFixed(5); });
      return move.some(Boolean) ? { translation: move } : {};
    }

    /** The points of a circle, first and last the same: fewer when the file has many, so its GLB stays small. A multiple
        of four sides, so a circle along the axes keeps its true width. */
    function circlePoints(bytes) {
      var circles = 0, text = new TextDecoder('latin1');
      for (var at = 0; at < bytes.length; at += 1048576) circles += (text.decode(bytes.subarray(at, at + 1048576)).match(/IFC(CIRCLE|ARCINDEX|SWEPTDISK|REVOLVED|RIGHTCIRCULAR)/g) || []).length;
      return 1 + (circles <= 1000 ? 48 : circles <= 4000 ? 32 : 16);
    }

    function convert(api, bytes, say) {
      var points = circlePoints(bytes), fewest = 17;
      function open(circle) {
        say('open', 0, 1);
        var model = api.OpenModel(bytes, { MEMORY_LIMIT: LIMITS.memory, CIRCLE_SEGMENTS: circle });
        if (model < 0) throw refusal('broken', 'the IFC file has no schema this reader knows');
        return model;
      }
      var model = open(points);
      try { return convertModel(api, model, say); } catch (e) {
        if (e.code !== 'ifcTooBig' || points === fewest) throw e;
        api.CloseModel(model);
        return convertModel(api, open(fewest), say);
      }
    }
    function convertModel(api, model, say) {
      var file = reader(api, model);
      var count = file.idsOf('IFCELEMENT', true).length - file.idsOf('IFCFEATUREELEMENT', true).length;
      if (count > LIMITS.nodes) throw refusal('ifcTooMany', count + ' elements', { count: count });
      var shapes = readShapes(api, model, say);
      if (!shapes.placed.size) throw refusal('noTriangles', 'the IFC file has no element with a shape');

      say('data', 0, 1);
      var nodes = treeOf(shapes.placed, readParents(file)), wanted = new Set(nodes.map(function (n) { return n.id; })), typeOf = new Map();
      file.each('IFCRELDEFINESBYTYPE', function (relation) {
        var type = file.line(relation.RelatingType);
        if (type) listOf(relation.RelatedObjects).forEach(function (ref) { if (wanted.has(ref.value)) typeOf.set(ref.value, type); });
      });
      var units = readUnits(file), materials = readMaterials(file, units, wanted), sets = readSets(file, units, wanted, typeOf), moved = nearOrigin(shapes);

      var holes = readHoles(file), rounds = new Map();
      /** What is said of the size of an element with round faces: its true amounts, or that the mesh's are approximate. */
      function trueAmounts(id, shape) {
        if (!rounds.has(shape.mesh)) {
          var whole = together(shapes.meshes[shape.mesh]), said = radiiOf(file, id, holes);
          var round = roundness(whole.points, whole.indices, said.radii.map(function (r) { return r * shape.scale * GRID; }), !said.flat);
          rounds.set(shape.mesh, round && Object.assign(round, { points: whole.points }));
        }
        var found = rounds.get(shape.mesh);
        if (!found) return {};
        if (!found.exact) return { Approximate: true };
        return { Exact: { size: trueSize(found.points, found.bulges, shape.matrix).map(shortFloat), area: +found.area.toPrecision(7), volume: +found.volume.toPrecision(7) } };
      }
      var amounts = new Map();
      shapes.placed.forEach(function (shape, id) { amounts.set(id, trueAmounts(id, shape)); });

      say('write', 0, 1);
      function glb(packed) {
        var json = { asset: { version: '2.0', generator: 'hermes-artifacts, web-ifc 0.0.81' }, scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], accessors: [], bufferViews: [], materials: [], extras: { propertySets: sets.table } };
        var written = writeMeshes(json, shapes.meshes, packed), worlds = [], meshNumbers = new Map(), materialNumbers = new Map(), storeys = [];
        function materialNumber(colour, name) {
          var key = colour + name;
          if (!materialNumbers.has(key)) {
            var c = colour.split(',').map(Number), made = { name: name || hex(colour), pbrMetallicRoughness: { baseColorFactor: [linear(c[0]), linear(c[1]), linear(c[2]), +(c[3] / 255).toFixed(3)], metallicFactor: 0, roughnessFactor: 0.8 }, doubleSided: true };
            if (c[3] < 250) made.alphaMode = 'BLEND';
            materialNumbers.set(key, json.materials.push(made) - 1);
          }
          return materialNumbers.get(key);
        }
        function meshNumber(number, material) {
          var key = number + ':' + material;
          if (!meshNumbers.has(key)) {
            var mesh = shapes.meshes[number];
            meshNumbers.set(key, json.meshes.push({ primitives: mesh.map(function (p, i) { return { attributes: { POSITION: mesh.accessors[i].points }, indices: mesh.accessors[i].indices, material: materialNumber(p.colour, material) }; }) }) - 1);
          }
          return meshNumbers.get(key);
        }
        nodes.forEach(function (item, place) {
          var shape = shapes.placed.get(item.id), l = file.line(item.id) || {}, type = typeOf.get(item.id), made = materials.get(item.id) || (type && materials.get(type.expressID)) || [], world = ALWAYS;
          var className = file.className(item.id), node = { name: String(plain(l.Name) || plain(l.LongName) || (type && plain(type.Name)) || className) };
          storeys[place] = /^IfcBuildingStorey$/i.test(className) ? node.name : item.parent >= 0 ? storeys[item.parent] : null;
          if (shape) {
            world = shape.matrix.slice();
            for (var axis = 0; axis < 3; axis++) world[12 + axis] -= moved[axis];
            if (written.frames[shape.mesh]) world = times(world, written.frames[shape.mesh]);
            node.mesh = meshNumber(shape.mesh, made.length === 1 ? made[0].replace(/ \([^()]*\)$/, '') : '');
          }
          worlds[place] = world;
          Object.assign(node, placement(item.parent >= 0 && worlds[item.parent] !== ALWAYS ? times(inverse(worlds[item.parent]) || ALWAYS, world) : world));
          var says = { GlobalId: plain(l.GlobalId), Class: className, Type: type ? plain(type.Name) || plain(l.ObjectType) : plain(l.ObjectType), Storey: shape ? storeys[place] : null, Material: made.join(', ').slice(0, TEXT_CHARS) || null, Tag: plain(l.Tag), Description: plain(l.Description), LongName: plain(l.LongName) };
          if (l.Elevation != null && plain(l.Elevation) != null) says.Elevation = plain(l.Elevation) + (units.LENGTHUNIT ? ' ' + units.LENGTHUNIT : '');
          if (/^IfcProject$/i.test(className)) {
            says.Schema = api.GetModelSchema(model);
            if (moved.some(Boolean)) says.MovedFrom = 'x ' + moved[0] + ' m, y ' + -moved[2] + ' m, z ' + moved[1] + ' m'; // IFC has Z up
          }
          node.extras = {};
          Object.keys(says).forEach(function (key) { if (says[key] != null) node.extras[key] = says[key]; });
          Object.assign(node.extras, amounts.get(item.id));
          if (sets.setsOf.has(item.id)) node.extras.propertySets = sets.setsOf.get(item.id);
          json.nodes.push(node);
          var above = item.parent >= 0 ? json.nodes[item.parent] : json.scenes[0], field = item.parent >= 0 ? 'children' : 'nodes';
          (above[field] = above[field] || []).push(place);
        });
        return writeGlb(json, written.body);
      }
      var out = glb(false);
      if (out.length > LIMITS.bytes) out = glb(true);
      if (out.length > LIMITS.bytes) throw refusal('ifcTooBig', 'it is ' + (out.length / 1048576).toFixed(1) + ' MB once converted', { megabytes: Math.ceil(out.length / 1048576) });
      return { glb: out, elements: shapes.placed.size, shapes: shapes.meshes.length };
    }
    return convert;
  }

  /** The worker's own end: waits for the file, says each step, and gives the GLB or the reason there is none. */
  function serve(makeConverter, LIMITS) {
    self.onmessage = async function (event) {
      try {
        var wasm = Uint8Array.from(atob(event.data.wasm), function (c) { return c.charCodeAt(0); }), api = new self.WebIFC.IfcAPI();
        var address = URL.createObjectURL(new Blob([wasm], { type: 'application/wasm' }));
        await api.Init(function () { return address; }, true);
        var made = makeConverter(LIMITS)(api, event.data.file, function (step, at, all) { self.postMessage({ step: step, at: at, all: all }); });
        self.postMessage({ made: made }, [made.glb.buffer]);
      } catch (e) {
        self.postMessage({ refused: { code: e.code || 'broken', message: String(e && e.message || e).slice(0, 200), count: e.count, megabytes: e.megabytes } });
      }
    };
  }

  function refusal(code, message, more) { return Object.assign(new Error(message), { code: code }, more); }
  /** Why a file is refused before anything reads it, or null. */
  function refusedAtSight(bytes) {
    if (bytes.length > LIMITS.fileBytes) return refusal('ifcTooBig', 'the IFC file is ' + (bytes.length / 1048576).toFixed(0) + ' MB', { megabytes: Math.ceil(bytes.length / 1048576) });
    var text = function (part) { return new TextDecoder('latin1').decode(part); };
    if (text(bytes.subarray(0, 200)).indexOf('ISO-10303-21') < 0) return refusal('broken', 'not an IFC file (a zipped one has to be unpacked first)');
    if (text(bytes.subarray(-400)).indexOf('END-ISO-10303-21') < 0) return refusal('broken', 'the IFC file is cut short: its end is missing');
    return null;
  }
  /** Turns an IFC file into a GLB: {done: a promise of {glb, elements, shapes}, stop()}. `library`: the text of
      vendor/web-ifc-api-iife.js, `wasm`: web-ifc.wasm as base64 (ifc_reader.py). onStep(step, at, all): 'open', 'shapes', 'data', 'write'. */
  function start(bytes, library, wasm, onStep) {
    var worker, stop, silent;
    var done = new Promise(function (resolve, reject) {
      var refused = refusedAtSight(bytes);
      if (refused) return reject(refused);
      var address = URL.createObjectURL(new Blob([library, '\n;(', serve.toString(), ')(', makeConverter.toString(), ',', JSON.stringify(LIMITS), ')'], { type: 'text/javascript' }));
      function wait() {
        clearTimeout(silent);
        silent = setTimeout(function () { reject(refusal('ifcTooSlow', 'the file could not be read in ' + SILENT_MS / 60000 + ' minutes')); }, SILENT_MS);
      }
      stop = function () { reject(refusal('stopped', 'stopped')); };
      worker = new Worker(address);
      worker.onmessage = function (event) {
        var said = event.data;
        if (said.made) resolve(said.made);
        else if (said.refused) reject(refusal(said.refused.code, said.refused.message, said.refused));
        else { wait(); if (onStep) onStep(said.step, said.at, said.all); }
      };
      worker.onerror = function (event) { event.preventDefault(); reject(refusal('broken', 'the reader stopped: ' + String(event.message || '').slice(0, 120))); };
      wait();
      worker.postMessage({ file: bytes, wasm: wasm });
      URL.revokeObjectURL(address);
    }).finally(function () { clearTimeout(silent); if (worker) worker.terminate(); });
    return { done: done, stop: function () { if (stop) stop(); } };
  }

  var api = { LIMITS: LIMITS, start: start, makeConverter: makeConverter, refusedAtSight: refusedAtSight };
  if (root) root.modelIfc = api;
  if (typeof module === 'object' && module && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
