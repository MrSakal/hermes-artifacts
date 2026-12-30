/* hermes-artifacts: the shapes a measurement in a 3D model needs: the flat face round a triangle, the outline of a cut
   through a mesh, what is a real edge of a triangle, areas and angles. Points are [x, y, z] in world mm, an outline is a
   list of them (closed, the first not repeated); a hole goes round the other way than what it is in.
   Classic script: window.modelMeasuring; under node: module.exports. */
(function (root) {
  'use strict';

  var SAME_WAY = 0.9999; // the cosine from which two triangles lie in one flat face
  var LEAST_TURN = 0.005, MOST_TURN = 0.45; // rad between the facets of a round face
  var FACETS = 8;        // a round face has at least so many turns; a roof has fewer
  var SMOOTH = 0.9063;   // ... and from which a line between two is no edge: 25 degrees, as the builder draws edges

  function minus(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function unit(a) { var long = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / long, a[1] / long, a[2] / long]; }
  function placed(e, p) {
    return [e[0] * p[0] + e[4] * p[1] + e[8] * p[2] + e[12], e[1] * p[0] + e[5] * p[1] + e[9] * p[2] + e[13], e[2] * p[0] + e[6] * p[1] + e[10] * p[2] + e[14]];
  }
  function triangleCount(geometry) { return Math.floor((geometry.index ? geometry.index.count : geometry.attributes.position.count) / 3); }
  function cornerOf(geometry, i) {
    var pos = geometry.attributes.position, v = geometry.index ? geometry.index.getX(i) : i;
    return [pos.getX(v), pos.getY(v), pos.getZ(v)];
  }
  /** The degrees at `vertex` between the ways to a and to b. */
  function angle(a, vertex, b) { return Math.acos(Math.max(-1, Math.min(1, dot(unit(minus(a, vertex)), unit(minus(b, vertex)))))) * 180 / Math.PI; }
  /** The area inside outlines, holes taken off. */
  function areaOf(outlines) {
    var sum = [0, 0, 0];
    outlines.forEach(function (points) {
      for (var i = 1; i + 1 < points.length; i++) {
        var part = cross(minus(points[i], points[0]), minus(points[i + 1], points[0]));
        sum[0] += part[0]; sum[1] += part[1]; sum[2] += part[2];
      }
    });
    return Math.hypot(sum[0], sum[1], sum[2]) / 2;
  }
  /** Where a label for outlines goes: the middle of the longest one. */
  function middleOf(outlines) {
    var points = outlines.slice().sort(function (a, b) { return areaOf([b]) - areaOf([a]); })[0], sum = [0, 0, 0];
    points.forEach(function (p) { sum[0] += p[0]; sum[1] += p[1]; sum[2] += p[2]; });
    return sum.map(function (v) { return v / points.length; });
  }
  function withoutStraightCorners(points) {
    var kept = points.filter(function (p, i) {
      var before = unit(minus(p, points[(i + points.length - 1) % points.length])), after = unit(minus(points[(i + 1) % points.length], p));
      return dot(before, after) < 0.999999;
    });
    return kept.length >= 3 ? kept : points;
  }
  /** Directed edges [from key, to key, from point] joined into outlines; null when one does not close. */
  function joined(edges) {
    var from = new Map(), outlines = [];
    edges.forEach(function (edge) { if (!from.has(edge[0])) from.set(edge[0], []); from.get(edge[0]).push(edge); });
    for (var i = 0; i < edges.length; i++) {
      if (edges[i].used) continue;
      var points = [], edge = edges[i], start = edge[0];
      while (edge) {
        edge.used = true; points.push(edge[2]);
        if (edge[1] === start) break;
        edge = (from.get(edge[1]) || []).find(function (next) { return !next.used; });
      }
      if (!edge) return null;
      if (points.length >= 3) outlines.push(withoutStraightCorners(points));
    }
    return outlines.length ? outlines : null;
  }
  function keyer(size) { return function (p) { return Math.round(p[0] / size) + ',' + Math.round(p[1] / size) + ',' + Math.round(p[2] / size); }; }
  function sizeOf(geometry) {
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    return geometry.boundingSphere.radius || 1;
  }

  /** The flat face a triangle is in: its outlines in the world, or null when they do not close. matrix: 16 numbers. */
  function faceAround(geometry, triangle, matrix) {
    var close = sizeOf(geometry) * 1e-5, key = keyer(close), corners = [0, 1, 2].map(function (k) { return cornerOf(geometry, triangle * 3 + k); });
    var normal = unit(cross(minus(corners[1], corners[0]), minus(corners[2], corners[0]))), height = dot(normal, corners[0]);
    var flat = new Map(), byEdge = new Map(), n = triangleCount(geometry);
    for (var t = 0; t < n; t++) {
      var a = cornerOf(geometry, t * 3);
      if (Math.abs(dot(normal, a) - height) > close) continue;
      var b = cornerOf(geometry, t * 3 + 1), c = cornerOf(geometry, t * 3 + 2);
      if (Math.abs(dot(normal, b) - height) > close || Math.abs(dot(normal, c) - height) > close) continue;
      if (dot(normal, unit(cross(minus(b, a), minus(c, a)))) < SAME_WAY) continue;
      var points = [a, b, c], keys = points.map(key);
      flat.set(t, { points: points, keys: keys });
      keys.forEach(function (from, k) { byEdge.set(from + '|' + keys[(k + 1) % 3], t); });
    }
    if (!flat.has(triangle)) return null;
    var inside = new Set([triangle]), waiting = [triangle], edges = [];
    while (waiting.length) {
      var at = flat.get(waiting.pop());
      at.keys.forEach(function (from, k) {
        var to = at.keys[(k + 1) % 3], beside = byEdge.get(to + '|' + from);
        if (beside === undefined) edges.push([from, to, placed(matrix, at.points[k])]);
        else if (!inside.has(beside)) { inside.add(beside); waiting.push(beside); }
      });
    }
    return joined(edges);
  }
  /** The outlines of a mesh where a plane (normal, constant: normal . p + constant = 0) cuts it; null when it is not cut or
      not closed. */
  function cutThrough(geometry, matrix, normal, constant) {
    var n = triangleCount(geometry), key = keyer(sizeOf(geometry) * Math.hypot(matrix[0], matrix[1], matrix[2]) * 1e-5), edges = [];
    for (var t = 0; t < n; t++) {
      var points = [], sides = [], above = 0, k;
      for (k = 0; k < 3; k++) {
        points[k] = placed(matrix, cornerOf(geometry, t * 3 + k));
        sides[k] = dot(normal, points[k]) + constant;
        if (sides[k] >= 0) above++;
      }
      if (above === 0 || above === 3) continue;
      var enter = null, leave = null;
      for (k = 0; k < 3; k++) {
        var m = (k + 1) % 3;
        if ((sides[k] >= 0) === (sides[m] >= 0)) continue;
        // from the same end whichever triangle asks, so both of an edge give the same point
        var up = sides[k] >= 0 ? k : m, low = up === k ? m : k, share = sides[up] / (sides[up] - sides[low]);
        var point = [0, 1, 2].map(function (x) { return points[up][x] + (points[low][x] - points[up][x]) * share; });
        if (up === k) enter = point; else leave = point;
      }
      var from = key(enter), to = key(leave);
      if (from !== to) edges.push([from, to, enter]);
    }
    return joined(edges);
  }
  /** Runs visit(point) on the ends of what planes leave of every side of a mesh. */
  function eachUncutEnd(geometry, matrix, planes, visit) {
    for (var t = 0, n = triangleCount(geometry); t < n; t++) {
      var corners = [0, 1, 2].map(function (k) { return placed(matrix, cornerOf(geometry, t * 3 + k)); });
      for (var k = 0; k < 3; k++) {
        var a = corners[k], way = minus(corners[(k + 1) % 3], a), from = 0, to = 1;
        planes.forEach(function (plane) {
          var normal = [plane.normal.x, plane.normal.y, plane.normal.z], start = dot(normal, a) + plane.constant, rise = dot(normal, way);
          if (Math.abs(rise) < 1e-9) { if (start < 0) to = -1; } else if (rise > 0) from = Math.max(from, -start / rise); else to = Math.min(to, -start / rise);
        });
        if (from > to) continue;
        [from, to].forEach(function (share) { visit([a[0] + way[0] * share, a[1] + way[1] * share, a[2] + way[2] * share]); });
      }
    }
  }
  /** Which sides of a triangle (corner k to k + 1) are edges of the shape, not lines inside a flat or a round face. */
  function realEdges(geometry, triangle) {
    var corners = [0, 1, 2].map(function (k) { return cornerOf(geometry, triangle * 3 + k); }), real = [true, true, true];
    var normal = unit(cross(minus(corners[1], corners[0]), minus(corners[2], corners[0]))), n = triangleCount(geometry);
    function which(p) {
      for (var k = 0; k < 3; k++) if (p[0] === corners[k][0] && p[1] === corners[k][1] && p[2] === corners[k][2]) return k;
      return -1;
    }
    for (var t = 0; t < n; t++) {
      if (t === triangle) continue;
      var points = [cornerOf(geometry, t * 3), cornerOf(geometry, t * 3 + 1), cornerOf(geometry, t * 3 + 2)], shared = points.map(which).filter(function (k) { return k >= 0; });
      if (shared.length !== 2 || dot(normal, unit(cross(minus(points[1], points[0]), minus(points[2], points[0])))) < SMOOTH) continue;
      real[(shared[0] + 1) % 3 === shared[1] ? shared[0] : shared[1]] = false;
    }
    return real;
  }

  function turnBetween(a, b) { var c = cross(a, b); return Math.atan2(Math.hypot(c[0], c[1], c[2]), dot(a, b)); }
  function isFacetTurn(turn) { return turn > LEAST_TURN && turn < MOST_TURN; }

  var roundOf = new WeakMap(); // geometry -> rounds()
  /** The round faces of a mesh, worked out once: {corners: a point's key -> the way of the straight lines on the round face
      there, or null when it has none; keyOf(point)}. */
  function rounds(geometry) {
    if (roundOf.has(geometry)) return roundOf.get(geometry);
    var keyOf = keyer(sizeOf(geometry) * 1e-5), firstOf = new Map(), folds = [], n = triangleCount(geometry), above = new Map();
    function top(key) { while (above.has(key) && above.get(key) !== key) key = above.get(key); return key; }
    for (var t = 0; t < n; t++) {
      var points = [cornerOf(geometry, t * 3), cornerOf(geometry, t * 3 + 1), cornerOf(geometry, t * 3 + 2)], keys = points.map(keyOf), normal = cross(minus(points[1], points[0]), minus(points[2], points[0]));
      for (var k = 0; k < 3; k++) {
        var m = (k + 1) % 3, other = firstOf.get(keys[m] + '|' + keys[k]);
        if (!other) firstOf.set(keys[k] + '|' + keys[m], { normal: normal, triangle: t });
        else if (isFacetTurn(turnBetween(normal, other.normal))) folds.push({ ends: [keys[k], keys[m]], way: unit(minus(points[m], points[k])), triangles: [t, other.triangle] });
      }
    }
    // folds whose ends are joined by a side of the mesh lie on one round face; enough of them make it one
    folds.forEach(function (fold) { fold.ends.forEach(function (key) { above.set(key, key); }); });
    firstOf.forEach(function (_, edge) { var ends = edge.split('|'); if (above.has(ends[0]) && above.has(ends[1])) above.set(top(ends[0]), top(ends[1])); });
    var many = new Map(), corners = new Map();
    folds.forEach(function (fold) { var of = top(fold.ends[0]); many.set(of, (many.get(of) || 0) + 1); });
    folds.forEach(function (fold) {
      if (many.get(top(fold.ends[0])) < FACETS) return;
      fold.ends.forEach(function (key) {
        var way = corners.get(key);
        corners.set(key, way === undefined ? fold.way : way && Math.abs(dot(way, fold.way)) > 0.9999 ? way : null);
      });
    });
    var found = { corners: corners, keyOf: keyOf };
    roundOf.set(geometry, found);
    return found;
  }
  /** The corners of a triangle that lie on a round face: for each {along: the way of the face's straight lines in the world,
      or null}, or null for a corner that does not. */
  function roundCorners(geometry, triangle, matrix) {
    var known = rounds(geometry);
    return [0, 1, 2].map(function (k) {
      var way = known.corners.get(known.keyOf(cornerOf(geometry, triangle * 3 + k)));
      return way === undefined ? null : { along: way && unit(minus(placed(matrix, way), placed(matrix, [0, 0, 0]))) };
    });
  }
  /** The round face a triangle itself is a facet of ({along}), or null: a disc's corners are on one too, but the disc is flat. */
  function roundFace(geometry, triangle, matrix) {
    var round = roundCorners(geometry, triangle, matrix), corners = [0, 1, 2].map(function (k) { return placed(matrix, cornerOf(geometry, triangle * 3 + k)); });
    if (!round.every(Boolean)) return null;
    var normal = unit(cross(minus(corners[1], corners[0]), minus(corners[2], corners[0])));
    return round[0].along && Math.abs(dot(round[0].along, normal)) > 0.01 ? null : round[0];
  }
  /** Whether an outline is a circle or an arc drawn with short straight sides. */
  function isRoundOutline(points) {
    return points.filter(function (p, i) {
      return isFacetTurn(turnBetween(minus(p, points[(i + points.length - 1) % points.length]), minus(points[(i + 1) % points.length], p)));
    }).length >= FACETS;
  }
  /** Whether the length between two points is only near the shape's: an end lies on a round face, and the length does not run
      along its straight lines. rounds: what each end lies on ({along}), or null. */
  function isRoughLength(a, b, rounds) {
    var way = unit(minus(b, a));
    return rounds.some(function (round) { return round && !(round.along && Math.abs(dot(round.along, way)) > 0.999999); });
  }

  var api = { eachUncutEnd: eachUncutEnd, roundCorners: roundCorners, roundFace: roundFace, isRoundOutline: isRoundOutline, isRoughLength: isRoughLength, angle: angle, areaOf: areaOf, middleOf: middleOf, faceAround: faceAround, cutThrough: cutThrough, realEdges: realEdges, triangleCount: triangleCount, cornerOf: cornerOf, placed: placed };
  if (root) root.modelMeasuring = api;
  if (typeof module === 'object' && module && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
