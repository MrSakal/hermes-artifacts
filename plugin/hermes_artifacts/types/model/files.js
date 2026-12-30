/* hermes-artifacts: reads the mesh files of a 3D model (GLB, glTF, STL, OBJ, PLY, 3MF, FBX, Collada) with three.js' loaders.
   Every file counts as hostile: its counts, nesting and unpacked size are checked before a loader sees it, XML with a
   document type is refused, and nothing a file names outside itself is ever fetched (it is listed in `notes` instead).
   Classic script: window.modelFiles; under node: module.exports. */
(function (root) {
  'use strict';

  var EXTENSIONS = ['glb', 'gltf', 'stl', 'obj', 'ply', '3mf', 'fbx', 'dae'];
  // what the owner's program has to export for formats no one can read here
  var NATIVE = { rvt: 'Revit', rfa: 'Revit', skp: 'SketchUp', dwg: 'AutoCAD', dxf: 'AutoCAD', step: 'STEP', stp: 'STEP', iges: 'IGES', igs: 'IGES', '3dm': 'Rhino', max: '3ds Max', blend: 'Blender' };
  var LIMITS = { triangles: 5000000, nodes: 20000, depth: 64, halfTurns: 1000000, numbers: 64000000, emptyNumbers: 16000000, unpackedBytes: 256 * 1024 * 1024 };
  var INFLATE_MOST = 1032; // deflate never packs tighter than this many bytes into one
  var TEXTURE_WAIT_MS = 5000;
  var FLAT_TRIANGLES = 2000; // three corners each: as many as drawing.js puts together
  var WHITE_PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';
  var elementsKit = (root && root.modelElements) || require('./elements.js');

  function three() {
    var t = (typeof THREE !== 'undefined') ? THREE : (root && root.THREE);
    if (!t) throw new Error('the 3D library is not loaded');
    return t;
  }
  /** An error the page can say in the person's language by its code. */
  function refusal(code, message) { return Object.assign(new Error(message), { code: code }); }
  /** A count or a size in the file that the file itself can not hold: a loader would take memory for it, or never end. */
  function cutShort(format) { return refusal('cutShort', 'the ' + format + ' file says it holds more than it does: it is damaged or cut short'); }
  function isCount(value) { return Number.isInteger(value) && value >= 0; }
  function tooComplex(what) { return refusal('tooComplex', 'the file has too many ' + what + ' to be shown here'); }
  function triangleCount(geometry) {
    if (!geometry || !geometry.attributes || !geometry.attributes.position) return 0;
    return Math.floor((geometry.index ? geometry.index.count : geometry.attributes.position.count) / 3);
  }

  // ---------------------------------------------------------------- bytes and text
  function extOf(name) { var m = /\.([A-Za-z0-9]+)$/.exec(String(name || '')); return m ? m[1].toLowerCase() : ''; }
  function base64Bytes(text) {
    if (typeof atob !== 'function') return new Uint8Array(Buffer.from(text, 'base64'));
    var binary = atob(text), out = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return out;
  }
  function toBytes(data) {
    if (data instanceof ArrayBuffer) return new Uint8Array(data);
    if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    if (typeof data !== 'string') throw new Error('the file content is not bytes or text');
    if (data.slice(0, 5) !== 'data:') return new TextEncoder().encode(data);
    var comma = data.indexOf(','), body = data.slice(comma + 1);
    if (/;base64$/i.test(data.slice(5, comma))) return base64Bytes(body.replace(/\s+/g, ''));
    return new TextEncoder().encode(decodeURIComponent(body));
  }
  function toBuffer(data) { var b = toBytes(data); return b.byteOffset === 0 && b.byteLength === b.buffer.byteLength ? b.buffer : b.slice().buffer; }
  function toText(data) {
    if (typeof data === 'string' && data.slice(0, 5) !== 'data:') return data;
    return new TextDecoder().decode(toBytes(data));
  }
  function parseJson(text) {
    try { return JSON.parse(text.replace(/^\ufeff/, '')); } catch (e) { throw refusal('broken', 'the glTF file is not valid JSON'); }
  }

  // ---------------------------------------------------------------- checks before a loader runs
  /** What `starts` hold together once every use of a shared node is counted ([nodes, triangles]). Throws on a node that
      holds itself, on nesting past the limit and on totals past the limits: a few shared nodes can stand for billions. */
  function checkTree(starts, childrenOf, trianglesOf) {
    var totals = new Map(), open = new Set();
    function total(node, depth) {
      if (depth > LIMITS.depth) throw refusal('tooComplex', 'the file nests its elements deeper than ' + LIMITS.depth + ' levels');
      if (open.has(node)) throw refusal('broken', 'an element of the file contains itself');
      if (totals.has(node)) return totals.get(node);
      open.add(node);
      var sum = childrenOf(node).reduce(function (s, child) {
        var t = total(child, depth + 1);
        return check([s[0] + t[0], s[1] + t[1]]);
      }, [1, trianglesOf(node)]);
      open.delete(node);
      totals.set(node, sum);
      return sum;
    }
    function check(sum) {
      if (!(sum[0] <= LIMITS.nodes)) throw tooComplex('elements');
      if (!(sum[1] <= LIMITS.triangles)) throw tooComplex('triangles');
      return sum;
    }
    starts.reduce(function (s, node) { var t = total(node, 1); return check([s[0] + t[0], s[1] + t[1]]); }, [0, 0]);
  }
  function list(value) { return Array.isArray(value) ? value : []; }
  function checkGltf(json) {
    if (!json || typeof json !== 'object') throw refusal('broken', 'the glTF file is not valid');
    var used = list(json.extensionsUsed).concat(list(json.extensionsRequired));
    if (used.indexOf('KHR_draco_mesh_compression') >= 0) throw refusal('draco', 'Draco-compressed glTF is not supported: export it again without Draco compression');
    list(json.buffers).forEach(function (b) {
      if (b && typeof b.uri === 'string' && b.uri.slice(0, 5) !== 'data:') throw refusal('outsideBuffer', 'this .gltf refers to an outside file (' + baseName(b.uri) + '); use a single .glb');
    });
    var ITEM = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 }, accessors = list(json.accessors), numbers = 0, empty = 0, unpacked = 0;
    accessors.forEach(function (a) {
      if (!a || !isCount(a.count)) throw refusal('broken', 'the glTF file gives a number of points that is no whole number');
      var here = a.count * (ITEM[a.type] || 16);
      numbers += here;
      if (a.bufferView == null) empty += here; // zeros, taken from no bytes of the file
    });
    if (numbers > LIMITS.numbers || empty > LIMITS.emptyNumbers) throw tooComplex('points');
    list(json.bufferViews).forEach(function (v) {
      var packed = v && v.extensions && (v.extensions.EXT_meshopt_compression || v.extensions.KHR_meshopt_compression);
      if (!packed) return;
      if (!isCount(packed.count) || !isCount(packed.byteStride)) throw refusal('broken', 'the glTF file gives a packed size that is no whole number');
      unpacked += packed.count * packed.byteStride;
    });
    if (unpacked > LIMITS.unpackedBytes) throw tooComplex('points');
    var nodes = list(json.nodes), meshes = list(json.meshes);
    var countOf = function (index) { return (accessors[index] || {}).count || 0; };
    checkTree(list(json.scenes).reduce(function (all, scene) { return all.concat(list(scene && scene.nodes)); }, []),
      function (index) { return list((nodes[index] || {}).children); },
      function (index) {
        var node = nodes[index] || {}, mesh = meshes[node.mesh], copies = 1;
        var spread = node.extensions && node.extensions.EXT_mesh_gpu_instancing;
        if (spread && spread.attributes) copies = Math.max.apply(null, [1].concat(Object.keys(spread.attributes).map(function (k) { return countOf(spread.attributes[k]); })));
        return copies * list(mesh && mesh.primitives).reduce(function (sum, p) { return sum + countOf(p.indices != null ? p.indices : (p.attributes || {}).POSITION) / 3; }, 0);
      });
  }
  function glbJson(buffer) {
    var view = new DataView(buffer);
    if (buffer.byteLength < 20 || view.getUint32(0, true) !== 0x46546C67) throw refusal('broken', 'not a GLB file');
    var length = view.getUint32(12, true);
    if (length > buffer.byteLength - 20) throw refusal('broken', 'the GLB file is cut short');
    return parseJson(new TextDecoder().decode(new Uint8Array(buffer, 20, length)));
  }
  /** A binary STL's own count sizes the loader's memory: it has to fit the file. */
  function checkStl(buffer) {
    if (buffer.byteLength < 84) return;
    var head = new TextDecoder().decode(new Uint8Array(buffer, 0, 5)), faces = new DataView(buffer).getUint32(80, true);
    if (head !== 'solid' && 84 + faces * 50 > buffer.byteLength) throw cutShort('STL');
  }
  var PLY_BYTES = { int16: 2, short: 2, uint16: 2, ushort: 2, int32: 4, int: 4, uint32: 4, uint: 4, float32: 4, float: 4, float64: 8, double: 8 }, PLY_HEADER_MOST = 65536;
  /** The loader makes as many points and faces as the header says, whatever follows it. */
  function checkPly(buffer) {
    var head = new TextDecoder('latin1').decode(new Uint8Array(buffer, 0, Math.min(PLY_HEADER_MOST, buffer.byteLength)));
    var end = /[\r\n]end_header[\r\n]/.exec(head), ascii = false, elements = [], needed = 0;
    if (!end) throw refusal('broken', 'the PLY file has no header');
    head.slice(0, end.index).split(/[\r\n]+/).forEach(function (line) {
      var words = line.trim().split(/\s+/), last = elements[elements.length - 1];
      if (words[0] === 'format') ascii = words[1] === 'ascii';
      if (words[0] === 'element') elements.push({ count: parseInt(words[2]), bytes: 0 }); // read as the loader reads it
      if (words[0] === 'property' && last) last.bytes += ascii ? 2 : PLY_BYTES[words[1] === 'list' ? words[2] : words[1]] || 1; // ascii: a digit and a space
    });
    elements.forEach(function (element) {
      if (!isCount(element.count)) throw refusal('broken', 'the PLY file gives a number of points or faces that is no whole number');
      needed += element.count * Math.max(1, element.bytes);
    });
    if (needed > buffer.byteLength - end.index) throw cutShort('PLY');
  }
  function checkXml(text) {
    if (/<!\s*(DOCTYPE|ENTITY)/i.test(text)) throw refusal('xml', 'the file\u0027s XML declares a document type, which is not read here');
    var doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw refusal('broken', 'the file is not valid XML');
    return doc;
  }
  var COLLADA_STRIDE_MOST = 16; // a matrix
  function elementsNamed(node, name) { return Array.prototype.slice.call(node.getElementsByTagName(name)); }
  function childrenNamed(node, name) { return Array.prototype.filter.call(node.children, function (c) { return c.localName === name; }); }
  function check3mf(buffer) {
    var size = 0, entries, objects = new Map(), builds = [];
    try {
      entries = three().unzipSync(new Uint8Array(buffer), { filter: function (entry) {
        size += entry.originalSize;
        if (size > LIMITS.unpackedBytes) throw tooComplex('bytes once unpacked');
        return true;
      } });
    } catch (e) { throw e.code === 'tooComplex' ? e : refusal('broken', 'the 3MF file is not a readable package'); }
    Object.keys(entries).forEach(function (path) {
      if (!/\.(model|rels)$/i.test(path)) return;
      var doc = checkXml(new TextDecoder().decode(entries[path]));
      var target = function (el) { return '/' + (el.getAttribute('p:path') || path).replace(/^\//, '') + '#' + el.getAttribute('objectid'); };
      elementsNamed(doc, 'object').forEach(function (o) {
        objects.set('/' + path + '#' + o.getAttribute('id'), { triangles: elementsNamed(o, 'triangle').length, uses: elementsNamed(o, 'component').map(target) });
      });
      elementsNamed(doc, 'item').forEach(function (item) { builds.push(target(item)); });
    });
    var of = function (key) { return objects.get(key) || { triangles: 0, uses: [] }; };
    checkTree(builds, function (key) { return of(key).uses; }, function (key) { return of(key).triangles; });
  }
  function numbersIn(node, name) {
    var found = childrenNamed(node, name)[0], text = found ? found.textContent.trim() : '';
    return text ? text.split(/\s+/) : [];
  }
  function sum(numbers) {
    return numbers.reduce(function (total, text) {
      if (!isCount(+text)) throw refusal('broken', 'the Collada file gives a number of corners that is no whole number');
      return total + +text;
    }, 0);
  }
  /** The triangles of a list of faces, once its own counts are known to fit the corners it lists. */
  function checkCorners(faces, kind) {
    var count = sum([faces.getAttribute('count') || '0']), perCorner = 1, corners = childrenNamed(faces, 'p').reduce(function (total, p) { return total + p.textContent.trim().split(/\s+/).length; }, 0);
    childrenNamed(faces, 'input').forEach(function (input) { perCorner = Math.max(perCorner, sum([input.getAttribute('offset') || '0']) + 1); });
    corners /= perCorner;
    if (kind === 'triangles') { if (count * 3 > corners) throw cutShort('Collada'); return count; }
    if (kind === 'polylist') {
      var sides = numbersIn(faces, 'vcount');
      if (count > sides.length || sum(sides) > corners) throw cutShort('Collada');
    } else if (count > corners) throw cutShort('Collada');
    return corners;
  }
  function checkCollada(text) {
    var doc = checkXml(text), byId = new Map(), geometryTriangles = new Map();
    elementsNamed(doc, 'accessor').forEach(function (a) { if (sum([a.getAttribute('stride') || '1']) > COLLADA_STRIDE_MOST) throw refusal('broken', 'the Collada file gives a point too many numbers'); });
    elementsNamed(doc, 'vertex_weights').forEach(function (w) { if (sum(numbersIn(w, 'vcount')) * 2 > numbersIn(w, 'v').length) throw cutShort('Collada'); });
    elementsNamed(doc, 'node').forEach(function (n) { byId.set(n.getAttribute('id'), n); });
    elementsNamed(doc, 'geometry').forEach(function (g) {
      var count = 0;
      ['triangles', 'polylist', 'polygons', 'trifans', 'tristrips'].forEach(function (kind) { elementsNamed(g, kind).forEach(function (x) { count += checkCorners(x, kind); }); });
      geometryTriangles.set(g.getAttribute('id'), count);
    });
    var named = function (el) { return String(el.getAttribute('url')).replace(/^#/, ''); };
    checkTree(elementsNamed(doc, 'visual_scene').reduce(function (all, scene) { return all.concat(childrenNamed(scene, 'node')); }, []),
      function (node) { return childrenNamed(node, 'node').concat(childrenNamed(node, 'instance_node').map(function (i) { return byId.get(named(i)); }).filter(Boolean)); },
      function (node) { return childrenNamed(node, 'instance_geometry').reduce(function (sum, i) { return sum + (geometryTriangles.get(named(i)) || 0); }, 0); });
  }
  /** The arrays of a binary FBX that matter here (the packed ones, and the values of its curves): [{at, length, type, isPacked, isCurve}], once their stated sizes and the nesting are in bounds. */
  function fbxArrays(buffer) {
    var view = new DataView(buffer), version = view.getUint32(23, true), wide = version >= 7500, headLength = wide ? 25 : 13;
    var ITEM = { f: 4, d: 8, l: 8, i: 4, b: 1, c: 1 }, FIXED = { C: 1, B: 1, Y: 2, I: 4, F: 4, D: 8, L: 8 };
    var at = 27, ends = [], stated = 0, arrays = [];
    function whole(offset) { return wide ? Number(view.getBigUint64(offset, true)) : view.getUint32(offset, true); }
    while (at + headLength <= buffer.byteLength) {
      while (ends.length && at >= ends[ends.length - 1]) ends.pop();
      var end = whole(at), properties = whole(at + (wide ? 8 : 4));
      if (end === 0) { if (!ends.length) break; at += headLength; continue; }
      ends.push(end);
      if (ends.length > LIMITS.depth) throw refusal('tooComplex', 'the file nests its elements deeper than ' + LIMITS.depth + ' levels');
      var nameLength = view.getUint8(at + headLength - 1), isCurve = new TextDecoder().decode(new Uint8Array(buffer, at + headLength, nameLength)) === 'KeyValueFloat';
      at += headLength + nameLength;
      for (var p = 0; p < properties; p++) {
        var type = String.fromCharCode(view.getUint8(at++));
        if (FIXED[type]) at += FIXED[type];
        else if (type === 'S' || type === 'R') at += 4 + view.getUint32(at, true);
        else if (ITEM[type]) {
          var size = view.getUint32(at, true) * ITEM[type], isPacked = view.getUint32(at + 4, true) === 1, length = isPacked ? view.getUint32(at + 8, true) : size;
          stated += size;
          if (stated > LIMITS.unpackedBytes) throw tooComplex('points');
          at += 12;
          if (isPacked || isCurve) arrays.push({ at: at, length: length, type: type, isPacked: isPacked, isCurve: isCurve });
          at += length;
        } else throw refusal('broken', 'the FBX file is damaged');
      }
    }
    return arrays;
  }
  function isBinaryFbx(buffer) { return new TextDecoder().decode(new Uint8Array(buffer, 0, Math.min(18, buffer.byteLength))) === 'Kaydara FBX Binary'; }
  /** Packed arrays may unpack to far more than they state: past what cannot matter, each is unpacked as a stream and counted. */
  async function checkFbx(buffer) {
    if (!isBinaryFbx(buffer)) return checkTurns(Array.from(new TextDecoder().decode(buffer).matchAll(/KeyValueFloat:([^:]*:)?([^:}]*)/g), function (found) { return found[2].split(',').map(parseFloat); }));
    var arrays;
    try { arrays = fbxArrays(buffer); } catch (e) { throw e.code ? e : refusal('broken', 'the FBX file is cut short'); }
    var bytes = 0;
    function unpacking(block) { return new Blob([new Uint8Array(buffer, block.at, block.length)]).stream().pipeThrough(new DecompressionStream('deflate')); }
    for (var block of arrays) {
      if (!block.isPacked) continue;
      if (bytes + block.length * INFLATE_MOST <= LIMITS.unpackedBytes) { bytes += block.length * INFLATE_MOST; continue; }
      var reader = unpacking(block).getReader(), counted = 0;
      try {
        for (var part = await reader.read(); !part.done; part = await reader.read()) {
          counted += part.value.byteLength;
          if (counted > LIMITS.unpackedBytes / 4) { reader.cancel().catch(function () {}); throw tooComplex('points'); }
        }
      } catch (e) { throw e.code ? e : refusal('broken', 'the FBX file is damaged'); }
    }
    var curves = [];
    for (var curve of arrays) {
      if (!curve.isCurve) continue;
      try {
        var raw = curve.isPacked ? await new Response(unpacking(curve)).arrayBuffer() : buffer.slice(curve.at, curve.at + curve.length);
        curves.push(new (curve.type === 'd' ? Float64Array : Float32Array)(raw));
      } catch (e) { throw refusal('broken', 'the FBX file is damaged'); }
    }
    checkTurns(curves);
  }
  /** The loader makes a key for every half turn between two keys of a curve: one huge angle would never end. */
  function checkTurns(curves) {
    var halfTurns = 0;
    curves.forEach(function (values) {
      for (var i = 1; i < values.length; i++) {
        if (!isNaN(values[i]) && !isNaN(values[i - 1])) halfTurns += Math.abs(values[i] - values[i - 1]) / 180;
      }
    });
    if (!(halfTurns <= LIMITS.halfTurns)) throw refusal('tooComplex', 'the file turns something too far to be shown here');
  }

  // ---------------------------------------------------------------- loading
  function baseName(url) {
    var name = String(url).split(/[\\/]/).pop().split('?')[0];
    try { return decodeURIComponent(name).slice(0, 80); } catch (e) { return name.slice(0, 80); }
  }
  /** A loading manager that lets through only what the file itself holds. Anything else is a white picture and its name
      goes into `outside`. idle(): resolved once the pictures inside the file are there (or failed, or take too long). */
  function sealedManager(outside) {
    var manager = new (three().LoadingManager)(), open = 0, waiting = [];
    var start = manager.itemStart, end = manager.itemEnd;
    manager.itemStart = function (url) { open++; start(url); };
    manager.itemEnd = function (url) { open--; end(url); if (!open) waiting.splice(0).forEach(function (done) { done(); }); };
    manager.setURLModifier(function (url) {
      if (/^(data|blob):/i.test(url)) return url;
      var name = baseName(url);
      if (name && outside.indexOf(name) < 0 && outside.length < 20) outside.push(name);
      return WHITE_PIXEL;
    });
    manager.idle = function () {
      return new Promise(function (done) { if (!open) done(); else { waiting.push(done); setTimeout(done, TEXTURE_WAIT_MS); } });
    };
    return manager;
  }
  /** Normals a file left out, or wrote as zeros (many STL exporters do): computed from the faces. */
  function needNormals(geometry) {
    var normal = geometry.attributes.normal;
    if (normal) {
      var a = normal.array, stride = Math.max(3, Math.floor(a.length / 300 / 3) * 3);
      for (var i = 0; i + 2 < a.length; i += stride) if (a[i] || a[i + 1] || a[i + 2]) return;
    }
    geometry.computeVertexNormals();
  }
  /** glTF draws a mesh without normals flat. A small one gets the corners that make it flat by itself, so that it can be
      drawn together with others (drawing.js), which a flat-shaded material can not. */
  function flatByCorners(mesh, made) {
    if (mesh.geometry.attributes.normal || mesh.isSkinnedMesh || !mesh.material.flatShading || triangleCount(mesh.geometry) > FLAT_TRIANGLES) return;
    if (!made.has(mesh.geometry)) {
      var corners = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
      corners.computeVertexNormals();
      made.set(mesh.geometry, corners);
    }
    if (!made.has(mesh.material)) {
      var smooth = mesh.material.clone();
      smooth.flatShading = false;
      made.set(mesh.material, smooth);
    }
    mesh.geometry = made.get(mesh.geometry); mesh.material = made.get(mesh.material);
  }
  function plainMaterial(geometry, material) {
    if (!geometry.attributes.color) return material;
    var own = material.clone();
    own.vertexColors = true; own.color.set(0xffffff);
    return own;
  }
  /** Old-style shiny materials (FBX, Collada) as the physical ones everything else here is drawn with. */
  function physical(material, made) {
    if (material.isMeshStandardMaterial) return material;
    if (!made.has(material)) {
      var next = new (three().MeshStandardMaterial)({ metalness: 0, roughness: Math.max(0.15, 1 - Math.sqrt(Math.min(100, material.shininess || 0) / 100) * 0.7) });
      ['name', 'color', 'map', 'normalMap', 'aoMap', 'alphaMap', 'emissive', 'emissiveMap', 'opacity', 'transparent', 'alphaTest', 'side', 'vertexColors'].forEach(function (key) {
        if (material[key] != null) next[key] = material[key];
      });
      made.set(material, next);
    }
    return made.get(material);
  }
  function removeAll(object, test) {
    var drop = [];
    object.traverse(function (o) { if (o !== object && test(o)) drop.push(o); });
    drop.forEach(function (o) { if (o.parent) o.parent.remove(o); });
  }
  function isLightOrCamera(o) { return o.isLight || o.isCamera; }
  /** An element of a format whose loader keeps no record of the file's own nodes; a mesh alone in a group of its own name is
      that group's shape, no element (3MF). */
  function ownName(o) {
    var alone = o.parent.children.length === 1 && o.parent.name === o.name && !!o.name;
    return alone ? null : { name: o.userData.originalName || o.name };
  }

  var READERS = {
    gltf: async function (data, ext, manager) {
      // a .gltf goes through a GLB: the loader would fetch its data: buffers, which a page without network may not
      var THREE = three(), input = ext === 'glb' ? toBuffer(data) : packGltf(data).buffer, json = glbJson(input);
      checkGltf(json);
      var loader = new THREE.GLTFLoader(manager);
      loader.setMeshoptDecoder(THREE.MeshoptDecoder);
      var gltf = await loader.parseAsync(input, ''), scene = gltf.scene || (gltf.scenes && gltf.scenes[0]);
      if (!scene) throw refusal('broken', 'the glTF file has no scene');
      removeAll(scene, isLightOrCamera);
      scene.animations = gltf.animations || []; // kept on the scene (clone() copies them): the page plays them
      return { object: scene, sourceOf: function (o) {
        var link = gltf.parser.associations.get(o), node = link && link.nodes != null && json.nodes[link.nodes];
        if (!node) return null; // one of the pieces the loader makes of a node with several materials
        var mesh = node.mesh != null && json.meshes[node.mesh];
        return { name: node.name || (mesh && mesh.name), props: elementsKit.withSets(Object.assign({}, mesh && mesh.extras, node.extras), json.extras && json.extras.propertySets) };
      } };
    },
    stl: async function (data, ext, manager, material) {
      var buffer = toBuffer(data);
      checkStl(buffer);
      var geometry = new (three().STLLoader)().parse(buffer);
      return { object: new (three().Mesh)(geometry, plainMaterial(geometry, material)) };
    },
    ply: async function (data, ext, manager, material) {
      var buffer = toBuffer(data);
      checkPly(buffer);
      var geometry = new (three().PLYLoader)().parse(buffer);
      // PLYLoader gives an indexed geometry when the file has faces
      if (!geometry.index) throw refusal('noTriangles', 'the PLY file has no faces (a point cloud cannot be shown as a solid)');
      return { object: new (three().Mesh)(geometry, plainMaterial(geometry, material)) };
    },
    obj: async function (data, ext, manager, material, outside) {
      var text = toText(data), library = /^\s*mtllib\s+(.+?)\s*$/m.exec(text);
      if (library) outside.push(baseName(library[1]));
      var object = new (three().OBJLoader)().parse(text);
      removeAll(object, function (o) { return o.isLine || o.isPoints; });
      object.traverse(function (o) { if (o.isMesh) o.material = plainMaterial(o.geometry, material); });
      return { object: object };
    },
    '3mf': async function (data, ext, manager) {
      var buffer = toBuffer(data);
      check3mf(buffer);
      return { object: new (three().ThreeMFLoader)(manager).parse(buffer) };
    },
    fbx: async function (data, ext, manager) {
      var buffer = toBuffer(data);
      await checkFbx(buffer);
      var object = new (three().FBXLoader)(manager).parse(buffer, ''), centimetres = +object.userData.unitScaleFactor;
      removeAll(object, function (o) { return isLightOrCamera(o) || o.isLine; });
      return { object: object, scale: centimetres > 0 && isFinite(centimetres) ? centimetres : 1, physical: true };
    },
    dae: async function (data, ext, manager) {
      var text = toText(data);
      checkCollada(text);
      var parsed = new (three().ColladaLoader)(manager).parse(text, '');
      if (!parsed || !parsed.scene) throw refusal('broken', 'the Collada file has no scene');
      removeAll(parsed.scene, function (o) { return isLightOrCamera(o) || o.isLine; });
      return { object: parsed.scene, physical: true };
    }
  };
  /** Reads a file: {object, elements (elements.js), outside (names of files it points to, never fetched)}. `material`: what
      a file without materials wears. */
  /** The page answers between two long steps: a building's file has thousands of elements. */
  function pageTurn() { return new Promise(function (done) { setTimeout(done, 0); }); }
  async function parse(ext, data, material) {
    var reader = READERS[ext === 'glb' ? 'gltf' : ext];
    if (!reader) throw refusal(NATIVE[ext] ? 'native' : 'unsupported', refuseText(ext));
    var THREE = three(), outside = [], manager = sealedManager(outside);
    var read = await reader(data, ext, manager, material, outside).catch(function (e) {
      // a loader's own words for a damaged file mean nothing to the person
      throw typeof e.code === 'string' ? e : refusal('broken', 'the file is damaged (' + String(e && e.message || e).slice(0, 120) + ')');
    });
    await pageTurn();
    var object = read.object, triangles = 0, nodes = 0, made = new Map();
    object.traverse(function (o) {
      if (++nodes > LIMITS.nodes * 4) throw tooComplex('elements');
      if (!o.isMesh) return;
      triangles += triangleCount(o.geometry);
      if (triangles > LIMITS.triangles) throw tooComplex('triangles');
      flatByCorners(o, made);
      needNormals(o.geometry);
      o.geometry.userData = {}; // a file's data never acts as the builder's marks
      if (read.physical) o.material = Array.isArray(o.material) ? o.material.map(function (m) { return physical(m, made); }) : physical(o.material, made);
    });
    if (!triangles) throw refusal('noTriangles', 'the file has no triangles');
    await manager.idle();
    await pageTurn();
    var elements = elementsKit.describe(object, read.sourceOf || ownName, triangleCount), group = new THREE.Group();
    group.add(object);
    if (read.scale) group.scale.setScalar(read.scale);
    await pageTurn();
    return { object: group, elements: elements, outside: outside, triangles: triangles };
  }
  function refuseText(ext) {
    if (NATIVE[ext]) return 'a ' + NATIVE[ext] + ' file (.' + ext + ') can\u0027t be read here: export it as GLB, FBX, OBJ, DAE or STL (GLB keeps names, colours and properties best)';
    return 'unsupported file type ".' + ext + '" (use ' + EXTENSIONS.join(', ') + ')';
  }
  /** The unit and the up axis a format's loader gives its result in. */
  function defaults(ext) {
    if (ext === 'glb' || ext === 'gltf' || ext === 'dae') return { unit: 'm', up: 'y' };
    return ext === 'fbx' ? { unit: 'cm', up: 'y' } : { unit: 'mm', up: 'z' };
  }

  // ---------------------------------------------------------------- one GLB from a file that is brought in
  function glbOf(json, body) {
    var text = new TextEncoder().encode(JSON.stringify(json)), textLength = Math.ceil(text.length / 4) * 4, bodyLength = Math.ceil(body.length / 4) * 4;
    var out = new Uint8Array(28 + textLength + bodyLength).fill(0x20, 20, 20 + textLength), view = new DataView(out.buffer);
    [0x46546C67, 2, out.length, textLength, 0x4E4F534A].forEach(function (v, i) { view.setUint32(i * 4, v, true); });
    out.set(text, 20);
    view.setUint32(20 + textLength, bodyLength, true); view.setUint32(24 + textLength, 0x004E4942, true);
    out.set(body, 28 + textLength);
    return out;
  }
  /** A single-file .gltf as a GLB, everything in it as it was: only its embedded buffers become one. */
  function packGltf(data) {
    var json = parseJson(toText(data)), starts = [], length = 0;
    checkGltf(json);
    var buffers = list(json.buffers).map(function (b) {
      if (!b || typeof b.uri !== 'string') throw refusal('outsideBuffer', 'this .gltf has a buffer that is not in the file; use a single .glb');
      var bytes = toBytes(b.uri);
      starts.push(length); length += Math.ceil(bytes.length / 4) * 4;
      return bytes;
    });
    var body = new Uint8Array(length);
    buffers.forEach(function (bytes, i) { body.set(bytes, starts[i]); });
    list(json.bufferViews).forEach(function (v) {
      [v, v.extensions && v.extensions.EXT_meshopt_compression, v.extensions && v.extensions.KHR_meshopt_compression].forEach(function (x) {
        if (x && x.buffer != null) { x.byteOffset = (x.byteOffset || 0) + starts[x.buffer]; x.buffer = 0; }
      });
    });
    json.buffers = length ? [{ byteLength: length }] : [];
    return glbOf(json, body);
  }
  /** A file read by parse() as a GLB with its tree, names and materials (its animations stay behind). */
  async function exportTree(parsed, ext) {
    var THREE = three(), scene = new THREE.Scene(), toMetres = { mm: 0.001, cm: 0.01, m: 1 }[defaults(ext).unit];
    parsed.object.scale.multiplyScalar(toMetres);
    parsed.object.updateMatrixWorld(true);
    parsed.object.traverse(function (o) {
      var element = parsed.elements[o.userData.element];
      o.userData = element ? element.props : {};
      if (element) o.name = element.name;
    });
    var top = parsed.object.children[0], pieces = top.isMesh ? [top] : top.children.slice();
    pieces.forEach(function (piece) { scene.attach(piece); }); // no step of the loader's own above the file's elements
    return new Uint8Array(await new THREE.GLTFExporter().parseAsync(scene, { binary: true, onlyVisible: false }));
  }
  /** What is kept of a file brought in: {ext, bytes}. A .gltf, an FBX and a Collada file are kept as GLB. */
  async function keep(ext, bytes, parsed) {
    if (ext === 'gltf') return { ext: 'glb', bytes: packGltf(bytes) };
    if (ext === 'fbx' || ext === 'dae') return { ext: 'glb', bytes: await exportTree(parsed, ext) };
    return { ext: ext, bytes: toBytes(bytes) };
  }

  var api = { EXTENSIONS: EXTENSIONS, NATIVE: NATIVE, LIMITS: LIMITS, extOf: extOf, parse: parse, defaults: defaults, keep: keep, triangleCount: triangleCount };
  if (root) root.modelFiles = api;
  if (typeof module === 'object' && module && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
