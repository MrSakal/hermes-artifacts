/* hermes-artifacts: what a ray meets first in a 3D model. Every geometry gets a tree of boxes over its triangles, made
   once, so a hover costs a fraction of a millisecond whatever the size. pick() is the only door: another way of
   finding the hit can go behind it. Classic script: window.modelPicking; under node: module.exports. */
(function (root) {
  'use strict';

  var LEAF = 8;              // triangles tested one by one at the end of a branch
  var BIG = 1024;            // triangles from which a tree takes long enough to be made ahead
  var PAUSE = 4096;          // triangles (or boxes) between two moments a tree being made can stop at
  var trees = new WeakMap(); // geometry -> tree
  var started = new WeakMap(); // geometry -> {work, version} of a tree being made

  function THREE() { return root.THREE; }
  function trianglesOf(geometry) {
    var index = geometry.index, pos = geometry.attributes.position;
    return Math.floor((index ? index.count : pos.count) / 3);
  }
  /** The tree of a geometry: `order` holds its triangles, node n covers order[first[n] .. first[n] + count[n]) (count 0: two
      children, at first[n] and first[n] + 1) inside the box bounds[n * 6 ..]. A generator: a big one takes seconds, which a
      page spreads over its idle moments (growTree). */
  function* makeTree(geometry) {
    var pos = geometry.attributes.position, index = geometry.index, n = trianglesOf(geometry);
    var corners = new Float32Array(n * 9), middle = new Float32Array(n * 3), order = new Uint32Array(n), i, a;
    for (i = 0; i < n; i++) {
      if (i % PAUSE === 0) yield;
      order[i] = i;
      for (var c = 0; c < 3; c++) {
        var v = index ? index.getX(i * 3 + c) : i * 3 + c;
        corners[i * 9 + c * 3] = pos.getX(v); corners[i * 9 + c * 3 + 1] = pos.getY(v); corners[i * 9 + c * 3 + 2] = pos.getZ(v);
      }
      for (a = 0; a < 3; a++) middle[i * 3 + a] = (Math.min(corners[i * 9 + a], corners[i * 9 + 3 + a], corners[i * 9 + 6 + a]) + Math.max(corners[i * 9 + a], corners[i * 9 + 3 + a], corners[i * 9 + 6 + a])) / 2;
    }
    var most = Math.max(1, 2 * n), bounds = new Float32Array(most * 6), first = new Uint32Array(most), count = new Uint32Array(most), nodes = 1, todo = [0, 0, n], since = 0;
    while (todo.length) {
      var end = todo.pop(), start = todo.pop(), node = todo.pop();
      since += end - start;
      if (since > PAUSE) { since = 0; yield; }
      var x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      for (i = start; i < end; i++) {
        var m = order[i] * 3, x = middle[m], y = middle[m + 1], z = middle[m + 2];
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
      }
      var wide = Math.max(x1 - x0, y1 - y0, z1 - z0), axis = wide === x1 - x0 ? 0 : wide === y1 - y0 ? 1 : 2;
      if (end - start <= LEAF || !(wide > 0)) { first[node] = start; count[node] = end - start; continue; }
      var half = axis === 0 ? (x0 + x1) / 2 : axis === 1 ? (y0 + y1) / 2 : (z0 + z1) / 2, l = start, r = end - 1;
      while (l <= r) {
        if (middle[order[l] * 3 + axis] < half) l++;
        else { var swap = order[l]; order[l] = order[r]; order[r] = swap; r--; }
      }
      if (l === start || l === end) l = (start + end) >> 1; // rounding put all on one side
      first[node] = nodes; count[node] = 0;
      todo.push(nodes, start, l, nodes + 1, l, end);
      nodes += 2;
    }
    // the boxes from the ends up: a node comes before its children
    for (node = nodes - 1; node >= 0; node--) {
      if (node % PAUSE === 0) yield;
      var at = node * 6, child = first[node] * 6;
      for (a = 0; a < 3; a++) {
        var low = Infinity, high = -Infinity;
        if (!count[node] && n) { low = Math.min(bounds[child + a], bounds[child + 6 + a]); high = Math.max(bounds[child + 3 + a], bounds[child + 9 + a]); }
        for (i = first[node]; i < first[node] + count[node]; i++) {
          for (var k = order[i] * 9 + a, last = k + 6; k <= last; k += 3) { var place = corners[k]; if (place < low) low = place; if (place > high) high = place; }
        }
        bounds[at + a] = low; bounds[at + 3 + a] = high;
      }
    }
    return { corners: corners, order: order, bounds: bounds.slice(0, nodes * 6), first: first.slice(0, nodes), count: count.slice(0, nodes) };
  }
  function treeOf(geometry) {
    var pos = geometry.attributes.position, tree = trees.get(geometry);
    if (!tree || tree.version !== pos.version) { growTree(geometry, Infinity); tree = trees.get(geometry); }
    return tree;
  }
  /** Goes on with a geometry's tree until that moment (performance.now()); true once it is whole. */
  function growTree(geometry, until) {
    var version = geometry.attributes.position.version, begun = started.get(geometry), step;
    if (!begun || begun.version !== version) { begun = { work: makeTree(geometry), version: version }; started.set(geometry, begun); }
    do { step = begun.work.next(); } while (!step.done && performance.now() < until);
    if (!step.done) return false;
    step.value.version = version;
    trees.set(geometry, step.value); started.delete(geometry);
    return true;
  }
  var stack = new Uint32Array(256);
  /** Calls meet(distance, triangle, isBack) for each triangle of `tree` the ray o + t * d meets with t in range [from, to];
      meet returns the new `to` (nearer hits only from then on). */
  function walkTree(tree, o, d, from, to, meet) {
    var bounds = tree.bounds, corners = tree.corners, top = 0;
    stack[top++] = 0;
    while (top) {
      var node = stack[--top], b = node * 6, near = from, far = to;
      for (var a = 0; a < 3 && near <= far; a++) {
        var t1 = (bounds[b + a] - o[a]) / d[a], t2 = (bounds[b + 3 + a] - o[a]) / d[a];
        if (t1 !== t1 || t2 !== t2) continue; // the ray runs in the box's own side
        if (t1 > t2) { var s = t1; t1 = t2; t2 = s; }
        if (t1 > near) near = t1;
        if (t2 < far) far = t2;
      }
      if (near > far * (1 + 1e-6) + 1e-9) continue;
      if (!tree.count[node]) {
        if (top + 2 > stack.length) { var more = new Uint32Array(stack.length * 2); more.set(stack); stack = more; }
        stack[top++] = tree.first[node]; stack[top++] = tree.first[node] + 1;
        continue;
      }
      for (var i = tree.first[node], end = i + tree.count[node]; i < end; i++) {
        var q = tree.order[i] * 9, ax = corners[q], ay = corners[q + 1], az = corners[q + 2];
        var e1x = corners[q + 3] - ax, e1y = corners[q + 4] - ay, e1z = corners[q + 5] - az, e2x = corners[q + 6] - ax, e2y = corners[q + 7] - ay, e2z = corners[q + 8] - az;
        var px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x, det = e1x * px + e1y * py + e1z * pz;
        if (det === 0) continue;
        var sx = o[0] - ax, sy = o[1] - ay, sz = o[2] - az, u = (sx * px + sy * py + sz * pz) / det;
        if (u < 0 || u > 1) continue;
        var qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = (d[0] * qx + d[1] * qy + d[2] * qz) / det;
        if (v < 0 || u + v > 1) continue;
        var t = (e2x * qx + e2y * qy + e2z * qz) / det;
        if (t >= from && t <= to) to = meet(t, tree.order[i], det < 0);
      }
    }
  }

  /** Whether the ray passes the ball round a geometry placed by the 16 numbers at m[at]. */
  function passesBall(geometry, m, at, o, d) {
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    var ball = geometry.boundingSphere, c = ball.center, r = ball.radius;
    var x = m[at] * c.x + m[at + 4] * c.y + m[at + 8] * c.z + m[at + 12] - o[0], y = m[at + 1] * c.x + m[at + 5] * c.y + m[at + 9] * c.z + m[at + 13] - o[1], z = m[at + 2] * c.x + m[at + 6] * c.y + m[at + 10] * c.z + m[at + 14] - o[2];
    var scale = Math.max(m[at] * m[at] + m[at + 1] * m[at + 1] + m[at + 2] * m[at + 2], m[at + 4] * m[at + 4] + m[at + 5] * m[at + 5] + m[at + 6] * m[at + 6], m[at + 8] * m[at + 8] + m[at + 9] * m[at + 9] + m[at + 10] * m[at + 10]);
    var dd = d[0] * d[0] + d[1] * d[1] + d[2] * d[2], along = (x * d[0] + y * d[1] + z * d[2]) / dd;
    var px = x - along * d[0], py = y - along * d[1], pz = z - along * d[2];
    return px * px + py * py + pz * pz <= r * r * scale * 1.0001 + 1e-9;
  }
  function moved(matrix, o, d, outO, outD) {
    var e = matrix.elements;
    for (var i = 0; i < 3; i++) {
      outO[i] = e[i] * o[0] + e[i + 4] * o[1] + e[i + 8] * o[2] + e[i + 12];
      outD[i] = e[i] * d[0] + e[i + 4] * d[1] + e[i + 8] * d[2];
    }
  }
  /** The nearest visible mesh below `top` on a raycaster's ray: {object, instanceId, face: {a, b, c}, point, distance, cut},
      or null. planes: the sections' (or null), what is on the far side of any of them is not there: a solid one cuts open is
      met on the cut itself (cut: that plane). skip(object): a mesh, with all below it, that cannot be picked. */
  function pick(top, raycaster, planes, skip) {
    var three = THREE(), ray = raycaster.ray, o = ray.origin.toArray(), d = ray.direction.toArray(), from = 0, to = Infinity, best = null, opened = null;
    (planes || []).forEach(function (plane) {
      var speed = plane.normal.dot(ray.direction), distance = plane.distanceToPoint(ray.origin);
      if (speed === 0) { if (distance < 0) to = -1; }
      else if (speed > 0) { if (-distance / speed > from) { from = -distance / speed; opened = plane; } }
      else to = Math.min(to, -distance / speed);
    });
    if (to < from) return null;
    var inverse = new three.Matrix4(), place = new three.Matrix4(), lo = [0, 0, 0], ld = [0, 0, 0], mo = [0, 0, 0], md = [0, 0, 0];
    function shape(object, material, tree, ro, rd, instanceId, flipped) {
      var side = planes ? three.DoubleSide : material ? material.side : three.DoubleSide, hit = -1, isBack = false;
      walkTree(tree, ro, rd, from, to, function (t, triangle, back) {
        if (flipped) back = !back;
        if ((side === three.FrontSide && back) || (side === three.BackSide && !back)) return to;
        hit = triangle; isBack = back;
        return (to = t);
      });
      if (hit < 0) return;
      best = { object: object, instanceId: instanceId, triangle: hit, distance: to, cut: null };
      if (!isBack || from === 0) return;
      // The back of a face first: the ray came into this solid before the plane, so what is seen there is the cut.
      var before = 0;
      walkTree(tree, ro, rd, 0, from, function () { before++; return from; });
      if (before % 2) { best.cut = opened; best.distance = from; }
    }
    (function walk(object) {
      if (!object.visible || skip(object)) return;
      if (object.isMesh && object.geometry.attributes.position) {
        var geometry = object.geometry, material = Array.isArray(object.material) ? object.material[0] : object.material;
        if (object.isSkinnedMesh || (geometry.morphAttributes.position && geometry.morphAttributes.position.length)) {
          var found = [];
          object.raycast(raycaster, found); // its corners move: the library works them out
          found.forEach(function (f) { if (f.distance >= from && f.distance <= to) { to = f.distance; best = { object: object, face: f.face, distance: to, cut: null }; } });
        } else if (object.isInstancedMesh) {
          inverse.copy(object.matrixWorld).invert(); moved(inverse, o, d, mo, md);
          var places = object.instanceMatrix.array, flips = object.matrixWorld.determinant() < 0;
          for (var k = 0; k < object.count; k++) {
            if (!passesBall(geometry, places, k * 16, mo, md)) continue;
            place.fromArray(places, k * 16);
            var flip = flips !== (place.determinant() < 0);
            moved(place.invert(), mo, md, lo, ld);
            shape(object, material, treeOf(geometry), lo, ld, k, flip);
          }
        } else if (passesBall(geometry, object.matrixWorld.elements, 0, o, d)) {
          inverse.copy(object.matrixWorld).invert(); moved(inverse, o, d, lo, ld);
          shape(object, material, treeOf(geometry), lo, ld, undefined, object.matrixWorld.determinant() < 0);
        }
      }
      for (var i = 0; i < object.children.length; i++) walk(object.children[i]);
    })(top);
    if (!best) return null;
    if (best.triangle !== undefined) {
      var index = best.object.geometry.index, corner = best.triangle * 3;
      best.face = index ? { a: index.getX(corner), b: index.getX(corner + 1), c: index.getX(corner + 2) } : { a: corner, b: corner + 1, c: corner + 2 };
    }
    best.point = ray.at(best.distance, new three.Vector3());
    return best;
  }
  /** The big geometries below `top` whose tree is still to be made: a page makes them one by one while it is idle. */
  function missingTrees(top) {
    var missing = new Set();
    top.traverse(function (o) { if (o.isMesh && !o.isSkinnedMesh && trianglesOf(o.geometry) >= BIG && !trees.has(o.geometry)) missing.add(o.geometry); });
    return Array.from(missing);
  }

  var api = { pick: pick, missingTrees: missingTrees, growTree: growTree };
  root.modelPicking = api;
  if (typeof module === 'object' && module && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
