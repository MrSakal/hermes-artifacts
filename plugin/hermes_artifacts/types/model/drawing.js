/* hermes-artifacts: how a 3D model is drawn with little work. A model of 2,000 parts is 4,000 objects (each part and its
   edge line); drawn one by one they cost more than their triangles. So what wears the same material is put together here
   into chunks, each one draw call; the parts' own objects stay in the scene for picking, boxes and exports, on a layer no
   camera draws. Big meshes get a coarse copy for the frames in which something moves.
   Classic script: window.modelDrawing. */
(function (root) {
  "use strict";

  var DRAWN = 0, KEPT = 1;        // layers: what the camera draws, what is only kept for picking
  var LEAST_TOGETHER = 8;         // fewer objects of one material are drawn as they are
  var CHUNK_VERTICES = 16000;     // a chunk is made again whole when one part of it changes
  var MOST_VERTICES = 6000;       // a bigger mesh is worth a draw call of its own
  var COARSE_FROM = 20000;        // triangles from which a mesh gets a coarse copy
  var COARSE_IN_ALL = 80000;      // triangles all coarse copies on screen may have together
  var COARSE_LEAST = 2000;        // and what each keeps at least
  var SMALLEST_SHOWN = 3;         // px across on screen, in the frames in which something moves

  function triangleCount(geometry) { return (geometry.index ? geometry.index.count : geometry.attributes.position.count) / 3; }

  /** A coarse copy of a mesh: its corners gathered in cells of one size, triangles that fall together left out. A
      generator, so a page makes it in slices; flat shaded by its own normals. */
  function* coarseCopy(THREE, geometry, triangles) {
    var pos = geometry.attributes.position, index = geometry.index, corners = index ? index.count : pos.count, i, c;
    var ax, ay, az, bx, by, bz, cx, cy, cz, area = 0;
    for (i = 0; i + 2 < corners; i += 3) {
      var a = index ? index.getX(i) : i, b = index ? index.getX(i + 1) : i + 1, d = index ? index.getX(i + 2) : i + 2;
      ax = pos.getX(a); ay = pos.getY(a); az = pos.getZ(a);
      bx = pos.getX(b) - ax; by = pos.getY(b) - ay; bz = pos.getZ(b) - az;
      cx = pos.getX(d) - ax; cy = pos.getY(d) - ay; cz = pos.getZ(d) - az;
      area += Math.hypot(by * cz - bz * cy, bz * cx - bx * cz, bx * cy - by * cx) / 2;
      if (i % 12288 === 0) yield;
    }
    // a surface keeps about two triangles in every cell it passes
    var cell = Math.sqrt(2 * area / triangles) || 1, cells = new Map(), sums = [], corner = [0, 0, 0], kept = [], seen = new Set();
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    var low = geometry.boundingBox.min, high = geometry.boundingBox.max;
    var nx = Math.floor((high.x - low.x) / cell) + 1, ny = Math.floor((high.y - low.y) / cell) + 1;
    for (i = 0; i + 2 < corners; i += 3) {
      for (c = 0; c < 3; c++) {
        var v = index ? index.getX(i + c) : i + c, x = pos.getX(v), y = pos.getY(v), z = pos.getZ(v);
        var key = Math.floor((x - low.x) / cell) + nx * (Math.floor((y - low.y) / cell) + ny * Math.floor((z - low.z) / cell)), at = cells.get(key);
        if (at === undefined) { at = sums.length / 4; cells.set(key, at); sums.push(0, 0, 0, 0); }
        sums[at * 4] += x; sums[at * 4 + 1] += y; sums[at * 4 + 2] += z; sums[at * 4 + 3]++;
        corner[c] = at;
      }
      if (corner[0] !== corner[1] && corner[1] !== corner[2] && corner[0] !== corner[2]) {
        var least = Math.min(corner[0], corner[1], corner[2]), most = Math.max(corner[0], corner[1], corner[2]);
        var name = least + "," + (corner[0] + corner[1] + corner[2] - least - most) + "," + most;
        if (!seen.has(name)) { seen.add(name); kept.push(corner[0], corner[1], corner[2]); }
      }
      if (i % 12288 === 0) yield;
    }
    var places = new Float32Array(sums.length / 4 * 3);
    for (i = 0; i < sums.length / 4; i++) for (c = 0; c < 3; c++) places[i * 3 + c] = sums[i * 4 + c] / sums[i * 4 + 3];
    var coarse = new THREE.BufferGeometry();
    coarse.setAttribute("position", new THREE.BufferAttribute(places, 3));
    coarse.setIndex(kept);
    coarse.computeVertexNormals();
    coarse.boundingSphere = geometry.boundingSphere;
    return coarse;
  }

  /** Puts a chunk's members into one geometry, its corners counted from the first member's place (so far-off coordinates
      keep their precision). */
  function putTogether(THREE, chunk) {
    var members = chunk.members, vertices = 0, corners = 0;
    members.forEach(function (m) { vertices += m.geometry.attributes.position.count; corners += m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count; });
    var place = new Float32Array(vertices * 3), normal = chunk.lines ? null : new Float32Array(vertices * 3), index = new Uint16Array(corners);
    var e0 = members[0].matrix, ox = e0[12], oy = e0[13], oz = e0[14], first = 0, next = 0, turn = new THREE.Matrix3(), matrix = new THREE.Matrix4();
    members.forEach(function (m) {
      var pos = m.geometry.attributes.position, nor = m.geometry.attributes.normal, own = m.geometry.index, e = m.matrix, n = pos.count, i, x, y, z;
      var tx = e[12] - ox, ty = e[13] - oy, tz = e[14] - oz, at = first * 3;
      for (i = 0; i < n; i++, at += 3) {
        x = pos.getX(i); y = pos.getY(i); z = pos.getZ(i);
        place[at] = e[0] * x + e[4] * y + e[8] * z + tx; place[at + 1] = e[1] * x + e[5] * y + e[9] * z + ty; place[at + 2] = e[2] * x + e[6] * y + e[10] * z + tz;
      }
      if (normal) {
        var t = turn.getNormalMatrix(matrix.fromArray(e)).elements;
        for (i = 0, at = first * 3; i < n; i++, at += 3) {
          x = nor.getX(i); y = nor.getY(i); z = nor.getZ(i);
          var nx = t[0] * x + t[3] * y + t[6] * z, ny = t[1] * x + t[4] * y + t[7] * z, nz = t[2] * x + t[5] * y + t[8] * z, long = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
          normal[at] = nx / long; normal[at + 1] = ny / long; normal[at + 2] = nz / long;
        }
      }
      var count = own ? own.count : n, mirrored = !chunk.lines && matrix.determinant() < 0; // a mirrored triangle turns round
      for (i = 0; i < count; i++) {
        var from = mirrored ? i - i % 3 + 2 - i % 3 : i;
        index[next++] = first + (own ? own.getX(from) : from);
      }
      first += n;
    });
    var geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(place, 3));
    if (normal) geometry.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    geometry.computeBoundingSphere();
    chunk.object.geometry.dispose();
    chunk.object.geometry = geometry;
    chunk.object.position.set(ox, oy, oz);
    chunk.object.updateMatrixWorld(true);
  }

  root.modelDrawing = function (THREE) {
    var group = new THREE.Group(), capGroup = new THREE.Group(), chunks = new Set(), memberOf = new Map(), alone = [], turn = 0;
    var coarse = new WeakMap(), making = null; // a big geometry -> its coarse copy
    group.name = "drawing"; group.add(capGroup);

    function canJoin(object, material) {
      var g = object.geometry, a = g.attributes;
      if (Array.isArray(material) || !a.position || a.position.count > MOST_VERTICES || object.isInstancedMesh || object.isSkinnedMesh || g.morphAttributes.position) return false;
      if (g.drawRange.start !== 0 || g.drawRange.count !== Infinity || object.renderOrder !== 0) return false;
      if (object.isLineSegments) return !material.vertexColors;
      if (!object.isMesh || !a.normal || material.vertexColors || material.flatShading) return false;
      if (material.transparent && material.depthWrite) return false; // these need their order from far to near
      return !material.map && !material.normalMap && !material.roughnessMap && !material.metalnessMap && !material.emissiveMap && !material.aoMap && !material.alphaMap && !material.bumpMap;
    }
    function sameNumbers(a, b) { for (var i = 0; i < 16; i++) if (a[i] !== b[i]) return false; return true; }
    function leave(member) {
      var chunk = member.chunk;
      chunk.members.splice(chunk.members.indexOf(member), 1);
      chunk.vertices -= member.geometry.attributes.position.count;
      chunk.stale = true;
    }
    function newChunk(material, lines) {
      var object = lines ? new THREE.LineSegments(new THREE.BufferGeometry(), material) : new THREE.Mesh(new THREE.BufferGeometry(), material);
      object.castShadow = !lines; object.userData.edges = lines;
      var chunk = { material: material, lines: lines, object: object, members: [], vertices: 0, stale: true };
      group.add(object); chunks.add(chunk);
      return chunk;
    }

    /** Brings the drawing up to the model as it is now: its places (matrixWorld is up to date), what shows, the materials
        worn. Only the chunks something changed in are made again. capOf(material): the material of the cut faces, or null. */
    function sync(top, capOf) {
      var wearing = new Map(), entering = new Map();
      turn++; alone = [];
      if (top) (function walk(object, moves) {
        if (!object.visible) return;
        moves = moves || !!(object.animations && object.animations.length); // an animated file's shapes stay their own
        if (object.isMesh || object.isLineSegments) {
          var list = !moves && canJoin(object, object.material) ? wearing.get(object.material) || [] : null;
          if (list) { list.push(object); wearing.set(object.material, list); } else alone.push(object);
        }
        for (var i = 0; i < object.children.length; i++) walk(object.children[i], moves);
      })(top, false);
      wearing.forEach(function (objects, material) {
        if (objects.length < LEAST_TOGETHER) { alone.push.apply(alone, objects); return; }
        objects.forEach(function (object) {
          var member = memberOf.get(object);
          object.layers.set(KEPT);
          if (member && member.chunk.material === material && member.geometry === object.geometry && sameNumbers(member.matrix, object.matrixWorld.elements)) { member.turn = turn; return; }
          if (member) leave(member);
          member = { object: object, geometry: object.geometry, matrix: object.matrixWorld.elements.slice(), chunk: null, turn: turn };
          memberOf.set(object, member);
          if (!entering.has(material)) entering.set(material, []);
          entering.get(material).push(member);
        });
      });
      alone.forEach(function (object) { object.layers.set(DRAWN); });
      memberOf.forEach(function (member, object) { if (member.turn !== turn) { leave(member); memberOf.delete(object); } });
      entering.forEach(function (members, material) {
        var room = Array.from(chunks).filter(function (c) { return c.material === material; }).sort(function (a, b) { return b.stale - a.stale; });
        members.forEach(function (member) {
          var n = member.geometry.attributes.position.count, lines = !!member.object.isLineSegments;
          var chunk = room.find(function (c) { return c.lines === lines && c.vertices + n <= CHUNK_VERTICES; });
          if (!chunk) { chunk = newChunk(material, lines); room.unshift(chunk); }
          chunk.members.push(member); chunk.vertices += n; chunk.stale = true; member.chunk = chunk;
        });
      });
      chunks.forEach(function (chunk) {
        if (!chunk.members.length) { chunk.object.geometry.dispose(); group.remove(chunk.object); chunks.delete(chunk); }
        else if (chunk.stale) { putTogether(THREE, chunk); chunk.stale = false; }
      });
      drawCaps(capOf);
    }
    /** The faces of a cut: every drawn mesh's back faces in a flat colour, seen through the opening. */
    function drawCaps(capOf) {
      capGroup.clear();
      if (!capOf) return;
      Array.from(chunks).map(function (c) { return c.object; }).concat(alone).forEach(function (object) {
        var material = object.isMesh && capOf(Array.isArray(object.material) ? object.material[0] : object.material), cap;
        if (!material) return;
        if (object.isInstancedMesh) { cap = new THREE.InstancedMesh(object.geometry, material, object.count); cap.instanceMatrix = object.instanceMatrix; cap.boundingSphere = object.boundingSphere; }
        else cap = new THREE.Mesh(object.geometry, material);
        cap.matrixWorld = object.matrixWorld; // the same one: it goes where its mesh goes
        cap.matrixWorldAutoUpdate = false; cap.matrixAutoUpdate = false; cap.userData.of = object;
        capGroup.add(cap);
      });
    }

    /** One slice of work on the coarse copies still to be made: false once none is missing. */
    function growCoarse(until) {
      if (!making) {
        var bigs = alone.filter(function (o) { return o.isMesh && !o.isSkinnedMesh && !o.geometry.morphAttributes.position && triangleCount(o.geometry) >= COARSE_FROM; });
        var next = bigs.find(function (o) { return !coarse.has(o.geometry); });
        if (!next) return false;
        var all = bigs.reduce(function (sum, o) { return sum + triangleCount(o.geometry) * (o.isInstancedMesh ? o.count : 1); }, 0);
        making = { geometry: next.geometry, work: coarseCopy(THREE, next.geometry, Math.max(COARSE_LEAST, triangleCount(next.geometry) * Math.min(1, COARSE_IN_ALL / all))) };
      }
      do {
        var step = making.work.next();
        if (step.done) {
          var copy = step.value, of = making.geometry;
          coarse.set(of, copy); making = null;
          of.addEventListener("dispose", function () { copy.dispose(); });
          return true;
        }
      } while (performance.now() < until);
      return true;
    }
    /** Runs draw() with less to draw: coarse copies, no edge lines, nothing too small to see. Everything is as before
        when it returns: picking and measuring never meet a coarse copy. */
    function drawLess(camera, heightPx, less, draw) {
      var put = [], perspective = camera.isPerspectiveCamera, centre = new THREE.Vector3();
      var pxPerUnit = perspective ? heightPx / 2 / Math.tan(camera.fov * Math.PI / 360) : heightPx * camera.zoom / (camera.top - camera.bottom);
      function wear(object) {
        var copy = less.coarse && coarse.get(object.geometry);
        if (copy) { put.push([object, object.geometry]); object.geometry = copy; }
      }
      if (!less.edges) chunks.forEach(function (c) { if (c.lines) c.object.visible = false; });
      alone.forEach(function (object) {
        if (object.isLineSegments) { if (!less.edges) object.layers.set(KEPT); return; }
        if (!object.isInstancedMesh && !object.isSkinnedMesh) {
          if (!object.geometry.boundingSphere) object.geometry.computeBoundingSphere();
          var ball = object.geometry.boundingSphere, size = 2 * ball.radius * object.matrixWorld.getMaxScaleOnAxis() * pxPerUnit;
          if (perspective) size /= Math.max(1e-6, centre.copy(ball.center).applyMatrix4(object.matrixWorld).distanceTo(camera.position));
          if (size < SMALLEST_SHOWN) { object.layers.set(KEPT); return; }
        }
        wear(object);
      });
      capGroup.children.forEach(wear);
      try { draw(); } finally {
        put.forEach(function (pair) { pair[0].geometry = pair[1]; });
        alone.forEach(function (object) { object.layers.set(DRAWN); });
        chunks.forEach(function (c) { c.object.visible = true; });
      }
    }
    /** The model as pieces of about `most` triangles, for a whole picture that never holds up the page: each piece is a
        function that runs draw() with that piece alone on the camera's layer. What is see-through is left for the last
        one, rest(draw), which the page draws its own things with. */
    function pieces(most) {
      var things = Array.from(chunks).map(function (c) { return c.object; }).concat(alone, capGroup.children), solid = [], clear = [];
      things.forEach(function (object) {
        var material = Array.isArray(object.material) ? object.material[0] : object.material;
        (material.transparent && object.isMesh ? clear : solid).push(object);
      });
      function only(shown, draw) {
        things.forEach(function (object) { object.layers.set(KEPT); });
        shown.forEach(function (object) { object.layers.set(DRAWN); });
        try { draw(); } finally { things.forEach(function (object) { object.layers.set(DRAWN); }); }
      }
      function range(object, first, count) {
        return function (draw) {
          var geometry = object.geometry, was = Object.assign({}, geometry.drawRange);
          geometry.setDrawRange(first, count);
          try { only([object], draw); } finally { geometry.setDrawRange(was.start, was.count); }
        };
      }
      function copies(object, first, count) {
        return function (draw) {
          var some = new THREE.InstancedMesh(object.geometry, object.material, count);
          some.instanceMatrix = new THREE.InstancedBufferAttribute(object.instanceMatrix.array.slice(first * 16, (first + count) * 16), 16);
          some.matrixAutoUpdate = false; some.matrixWorld = object.matrixWorld;
          group.add(some);
          try { only([some], draw); } finally { group.remove(some); some.dispose(); }
        };
      }
      var out = [], together = [], held = 0;
      function close() { if (together.length) out.push(only.bind(null, together)); together = []; held = 0; }
      solid.forEach(function (object) {
        var each = object.isMesh ? triangleCount(object.geometry) : object.geometry.attributes.position.count / 6, n = object.isInstancedMesh ? object.count : 1, from;
        if (each * n > most * 1.5 && n > 1) {
          var step = Math.max(1, Math.floor(most / each));
          for (from = 0; from < n; from += step) out.push(copies(object, from, Math.min(step, n - from)));
        } else if (each > most * 1.5 && n === 1 && object.isMesh) {
          for (from = 0; from < each; from += most) out.push(range(object, from * 3, Math.min(most, each - from) * 3));
        } else {
          if (held + each * n > most) close();
          together.push(object); held += each * n;
        }
      });
      close();
      return { solid: out, rest: only.bind(null, clear) };
    }
    return { group: group, pieces: pieces, sync: sync, growCoarse: growCoarse, drawLess: drawLess, chunkCount: function () { return chunks.size; } };
  };
})(typeof window !== "undefined" ? window : globalThis);
