/* hermes-artifacts: measuring in the 3D page: distances, angles and areas, on the model and on a cut, with a mark that shows
   which corner, middle, edge or face the pointer holds on to; and the dimensions the model keeps (model.dims).
   A measurement and a dimension are the same data: {from, to}, {angle: [a, vertex, b]} or {area: [outlines]} (also in
   model.dims: {part, axis}, text and offset); one becomes the other with "Keep as a dimension".
   Classic script: window.modelMeasure(page, its card's element) -> the tool. page: what model.js hands over. */
(function () {
  'use strict';
  var NEEDS = { distance: 2, angle: 3 }, AXIS = { x: 0, y: 1, z: 2 }, MOST_DIMS = 500;
  var CORNER_PX = 12, MIDDLE_PX = 10, EDGE_PX = 8, BESIDE_PX = 6;
  // shortcut: in a denser mesh every triangle's side is held on to, lines inside its faces too; index the edges when that disturbs
  var EDGES_KNOWN = 20000; // ... and all its corners count as round, so its lengths as approximate

  window.modelMeasure = function (page, cardEl) {
    var kit = window.kit, h = kit.h, T = page.T, SHAPES = window.modelMeasuring;
    var on = false, mode = 'distance', points = [], roundAt = new WeakMap(), // a point taken -> the round face it lies on, or null
      kept = [], held = null, shown = true, exploded = 0; // how far the parts are moved apart (0 to 1)
    var lineEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), markEl = h('div', { 'class': 'md-snap', hidden: true }), lengthEl = h('div', { 'class': 'md-meas md-live', hidden: true });
    lineEl.setAttribute('class', 'md-rubber'); lineEl.setAttribute('aria-hidden', 'true');
    page.viewEl.append(lineEl, markEl, lengthEl);

    function vector(p) { return new (page.THREE()).Vector3().fromArray(p); }
    function tidy(p) { return p.map(function (v) { return page.round(v, 2); }); }
    function distance(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }

    // ---- words of a size, in the model's units (model.lengths) or, without them, mm to one decimal
    function lengths() { return page.isObj(page.model().lengths) ? page.model().lengths : null; }
    function lengthText(mm, bare) {
      var units = lengths();
      if (units) { var unit = window.modelKit.LENGTH_UNITS[units.unit] ? units.unit : 'mm'; return page.fmt(mm / window.modelKit.LENGTH_UNITS[unit], units.digits == null ? 1 : units.digits) + ' ' + unit; }
      if (bare) return page.fmt(mm, 1);
      return page.fmt(mm, 1) + ' mm' + (Math.abs(mm) >= 1000 ? ' (' + page.fmt(mm / 1000, 3) + ' m)' : '');
    }
    function areaText(mm2) {
      var units = lengths(), unit = units && window.modelKit.LENGTH_UNITS[units.unit] ? units.unit : null;
      if (unit) return page.fmt(mm2 / Math.pow(window.modelKit.LENGTH_UNITS[unit], 2), units.digits == null ? 1 : units.digits) + ' ' + unit + '\u00b2';
      return mm2 < 1e4 ? page.fmt(mm2, 1) + ' mm\u00b2' : page.fmt(mm2 / 1e6, 4) + ' m\u00b2';
    }

    // ---- what a dimension or a measurement is, in the world
    /** {kind, points (or outlines), text}; null for one that cannot be shown (its part is gone). */
    function resolved(d) {
      if (!page.isObj(d)) return null;
      var said = typeof d.text === 'string' && d.text ? d.text : null;
      if (d.angle != null) {
        var a = (Array.isArray(d.angle) ? d.angle : []).map(function (p) { return page.ev3(p, NaN); });
        return a.length === 3 && a.every(finite) ? { kind: 'angle', points: a, text: said || about(d.approximate, page.fmt(SHAPES.angle(a[0], a[1], a[2]), 1) + '\u00b0'), rough: !!d.approximate } : null;
      }
      if (d.area != null) {
        var outlines = window.modelKit.areaOutlines(d.area).map(function (outline) { return (Array.isArray(outline) ? outline : []).map(function (p) { return page.ev3(p, NaN); }); });
        return outlines.length && outlines.every(function (o) { return o.length > 2 && o.every(finite); }) ? { kind: 'area', outlines: outlines, text: said || about(d.approximate, areaText(SHAPES.areaOf(outlines))), rough: !!d.approximate } : null;
      }
      var ends;
      if (d.part != null) {
        var box = page.boxOf(d.part), axis = AXIS[d.axis] || 0;
        if (!box) return null;
        ends = [box.min.toArray(), box.min.toArray()]; ends[1][axis] = box.max.getComponent(axis);
      } else ends = [page.ev3(d.from, NaN), page.ev3(d.to, NaN)];
      var long = distance(ends[0], ends[1]);
      return ends.every(finite) && long > 1e-6 ? { kind: 'distance', points: ends, text: said || about(d.approximate, lengthText(long, true)), length: long, rough: !!d.approximate } : null;
    }
    function finite(p) { return p.every(isFinite); }
    function about(rough, text) { return (rough ? '\u2248 ' : '') + text; }

    // ---- lines and labels in the scene
    function pushLine(into, a, b) { into.push(a[0], a[1], a[2], b[0], b[1], b[2]); }
    function label(group, cls, text, small, at, entry) {
      var THREE = page.THREE(), el = h('div', { 'class': cls, text: text });
      if (small) el.appendChild(h('small', { text: small }));
      var object = new THREE.CSS2DObject(el);
      object.position.fromArray(at); object.userData.entry = entry;
      group.add(object);
    }
    /** The two ways of an angle, the arc between them, and where its label goes. */
    function angleLines(into, p) {
      var a = vector(p[0]).sub(vector(p[1])), b = vector(p[2]).sub(vector(p[1])), reach = Math.min(a.length(), b.length()) / 3, last = null;
      pushLine(into, p[1], p[0]); pushLine(into, p[1], p[2]);
      a.normalize(); b.normalize();
      var turn = Math.acos(page.clamp(a.dot(b), -1, 1)), middle = p[1];
      for (var i = 0; i <= 16 && turn > 1e-6 && turn < Math.PI - 1e-6; i++) {
        var t = i / 16, way = a.clone().multiplyScalar(Math.sin((1 - t) * turn)).addScaledVector(b, Math.sin(t * turn)).divideScalar(Math.sin(turn));
        var at = vector(p[1]).addScaledVector(way, reach).toArray();
        if (last) pushLine(into, last, at);
        if (i === 8) middle = vector(p[1]).addScaledVector(way, reach * 1.25).toArray();
        last = at;
      }
      return middle;
    }
    function areaLines(into, outlines) {
      outlines.forEach(function (outline) { outline.forEach(function (p, i) { pushLine(into, p, outline[(i + 1) % outline.length]); }); });
      return SHAPES.middleOf(outlines);
    }
    /** A length beside what it measures: the line, its two helpers and ticks; answers where its label goes. */
    function dimensionLines(into, ends, offset) {
      var THREE = page.THREE(), whole = page.box(), size = whole ? whole.getSize(new THREE.Vector3()).length() : 1000, centre = whole ? whole.getCenter(new THREE.Vector3()) : new THREE.Vector3();
      var a = vector(ends[0]), b = vector(ends[1]), dir = b.clone().sub(a).normalize(), mid = a.clone().lerp(b, 0.5), out;
      if (Math.abs(dir.z) < 0.9) out = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 0, 1)).normalize();
      else { out = mid.clone().sub(centre); out.z = 0; out.addScaledVector(dir, -out.dot(dir)); if (out.lengthSq() < 1e-9) out.set(-1, 0, 0); out.normalize(); }
      if (out.dot(mid.clone().sub(centre)) < 0 && Math.abs(dir.z) < 0.9) out.negate();
      var off = page.ev(offset, size * 0.05);
      if (off < 0) { out.negate(); off = -off; }
      var tick = Math.max(size * 0.008, 1), gap = Math.min(off * 0.15, tick * 2), over = tick * 1.5, slant = dir.clone().add(out).normalize().multiplyScalar(tick);
      var line = function (u, v) { pushLine(into, u.toArray(), v.toArray()); };
      var beside = [a, b].map(function (end) {
        var p = end.clone().addScaledVector(out, off);
        line(end.clone().addScaledVector(out, gap), end.clone().addScaledVector(out, off + over));
        line(p.clone().sub(slant), p.clone().add(slant));
        return p;
      });
      line(beside[0], beside[1]);
      return beside[0].lerp(beside[1], 0.5).toArray();
    }
    function dims() { return Array.isArray(page.model().dims) ? page.model().dims : []; }
    function drawDims() {
      var group = page.dimsGroup(), lines = [];
      if (!group) return;
      page.clearGroup(group);
      if (!shown || !page.built() || exploded) return; // they stand where the parts are at home
      dims().slice(0, MOST_DIMS).forEach(function (d, i) {
        var r = resolved(d);
        if (!r) return;
        var at = r.kind === 'angle' ? angleLines(lines, r.points) : r.kind === 'area' ? areaLines(lines, r.outlines) : dimensionLines(lines, r.points, d.offset);
        label(group, 'md-dim', r.text, null, at, { dim: i });
      });
      if (lines.length) group.add(page.fatLine(lines, page.colors().fg2, 1.25, false));
    }
    function drawKept() {
      var group = page.measureGroup(), lines = [];
      if (!group) return;
      page.clearGroup(group);
      kept.forEach(function (d, i) {
        var r = resolved(d), small = null, at;
        if (!r || (d.exploded || 0) !== exploded) return; // taken with the parts elsewhere
        if (r.kind === 'angle') at = angleLines(lines, r.points);
        else if (r.kind === 'area') at = areaLines(lines, r.outlines);
        else {
          var a = r.points[0], b = r.points[1];
          pushLine(lines, a, b);
          at = [0, 1, 2].map(function (k) { return (a[k] + b[k]) / 2; });
          small = 'dx ' + lengthText(b[0] - a[0], true) + ' \u00b7 dy ' + lengthText(b[1] - a[1], true) + ' \u00b7 dz ' + lengthText(b[2] - a[2], true);
          r.text = about(r.rough, lengthText(r.length));
        }
        label(group, 'md-meas', r.text, small, at, { measure: i });
        (r.points || []).forEach(function (p) { label(group, 'md-mpt', '', null, p, null); });
      });
      points.forEach(function (p) { label(group, 'md-mpt', '', null, p, null); });
      if (lines.length) group.add(page.fatLine(lines, page.colors().accent, 2.5, true));
    }
    /** After anything about the measurements changed. */
    function redraw() { drawKept(); drawCard(); place(); page.measured(); }

    // ---- what the pointer holds on to
    var edgesOf = { geometry: null, triangle: -1, real: null }, cutOf = { key: '', outlines: null };
    function matrixOf(hit) {
      var matrix = hit.object.matrixWorld;
      if (!hit.object.isInstancedMesh || hit.instanceId == null) return matrix;
      var own = new (page.THREE()).Matrix4();
      hit.object.getMatrixAt(hit.instanceId, own);
      return own.premultiply(matrix);
    }
    /** The outlines of the shape hit on a cut, kept while the pointer stays on the same one. */
    function cutOutlines(hit) {
      var key = [hit.object.id, hit.instanceId].concat(hit.cut.normal.toArray(), hit.cut.constant).join();
      if (cutOf.key !== key) cutOf = { key: key, outlines: SHAPES.cutThrough(hit.object.geometry, matrixOf(hit).elements, hit.cut.normal.toArray(), hit.cut.constant) };
      return cutOf.outlines;
    }
    /** The edges near a hit: [a point, a point, what round face each lies on or null (measuring.js roundCorners)]. */
    function edgesNear(hit) {
      if (hit.cut) return [].concat.apply([], (cutOutlines(hit) || []).map(function (outline) { var round = SHAPES.isRoundOutline(outline) ? { along: null } : null; return outline.map(function (p, i) { return [p, outline[(i + 1) % outline.length], round, round]; }); }));
      if (hit.triangle === undefined) return [];
      var geometry = hit.object.geometry, matrix = matrixOf(hit).elements;
      if (edgesOf.geometry !== geometry || edgesOf.triangle !== hit.triangle)
        edgesOf = { geometry: geometry, triangle: hit.triangle, real: SHAPES.triangleCount(geometry) > EDGES_KNOWN ? [true, true, true] : SHAPES.realEdges(geometry, hit.triangle) };
      var round = roundOn(hit);
      var corners = [0, 1, 2].map(function (k) { return SHAPES.placed(matrix, SHAPES.cornerOf(geometry, hit.triangle * 3 + k)); });
      return corners.map(function (p, k) { return [p, corners[(k + 1) % 3], round[k], round[(k + 1) % 3]]; }).filter(function (edge, k) { return edgesOf.real[k]; });
    }
    /** What round face each corner of the triangle hit lies on. */
    function roundOn(hit) {
      if (SHAPES.triangleCount(hit.object.geometry) > EDGES_KNOWN) return [{ along: null }, { along: null }, { along: null }];
      return SHAPES.roundCorners(hit.object.geometry, hit.triangle, matrixOf(hit).elements);
    }
    function roundFaceAt(hit) {
      return SHAPES.triangleCount(hit.object.geometry) > EDGES_KNOWN ? { along: null } : SHAPES.roundFace(hit.object.geometry, hit.triangle, matrixOf(hit).elements);
    }
    /** What a click at a place in the window takes: {point, kind: "corner" | "middle" | "edge" | "face", hit, round (the round
        face it lies on, or null)}, or null. */
    function snapAt(x, y) {
      var picked = page.pick(x, y);
      [[BESIDE_PX, 0], [-BESIDE_PX, 0], [0, BESIDE_PX], [0, -BESIDE_PX]].forEach(function (off) { picked = picked || page.pick(x + off[0], y + off[1]); });
      if (!picked) return null;
      var hit = picked.hit, best = { point: hit.point.toArray(), kind: 'face', hit: hit, round: null };
      if (mode === 'area') return best;
      var view = page.canvas().getBoundingClientRect(), sx = x - view.left, sy = y - view.top, nearest = CORNER_PX, edges = edgesNear(hit);
      if (!hit.cut && hit.triangle !== undefined) {
        best.round = roundFaceAt(hit);
      }
      var offer = function (p, kind, within, round) {
        if (page.cutPlanes().some(function (plane) { return plane.distanceToPoint(p) < -1e-3; })) return;
        var at = page.screenOf(p), far = Math.hypot(at.x - sx, at.y - sy);
        if (far < within && far < nearest) { nearest = far; best = { point: p.toArray(), kind: kind, hit: hit, round: round }; }
      };
      edges.forEach(function (edge) { offer(vector(edge[0]), 'corner', CORNER_PX, edge[2]); offer(vector(edge[1]), 'corner', CORNER_PX, edge[3]); });
      if (best.kind === 'face') edges.forEach(function (edge) { offer(vector(edge[0]).lerp(vector(edge[1]), 0.5), 'middle', MIDDLE_PX, edge[2] && edge[3]); });
      if (best.kind === 'face') {
        var ray = page.rayAt(x, y), onEdge = vector([0, 0, 0]);
        edges.forEach(function (edge) { ray.distanceSqToSegment(vector(edge[0]), vector(edge[1]), null, onEdge); offer(onEdge.clone(), 'edge', EDGE_PX, edge[2] && edge[3]); });
      }
      return best;
    }
    function hover(x, y) {
      held = on ? snapAt(x, y) : null;
      place();
    }
    /** The mark, the line from the last point and its length, where the camera now shows them. They lie over the picture,
        so a moving pointer draws no frame of the model. */
    function place() {
      var from = points[points.length - 1], show = on && !!held && !!page.camera();
      markEl.hidden = !show; lengthEl.hidden = !show || !from; lineEl.style.display = show && from ? '' : 'none';
      if (!show) return;
      var at = page.screenOf(vector(held.point));
      markEl.className = 'md-snap is-' + held.kind;
      markEl.style.transform = 'translate(' + at.x.toFixed(1) + 'px,' + at.y.toFixed(1) + 'px)';
      if (!from) return;
      var start = page.screenOf(vector(from));
      lineEl.innerHTML = '<line x1="' + start.x.toFixed(1) + '" y1="' + start.y.toFixed(1) + '" x2="' + at.x.toFixed(1) + '" y2="' + at.y.toFixed(1) + '"/>';
      roundAt.set(held.point, held.round);
      lengthEl.textContent = points.length === 2 ? page.fmt(SHAPES.angle(points[0], points[1], held.point), 1) + '\u00b0' : about(isRough(from, held.point), lengthText(distance(from, held.point)));
      lengthEl.style.transform = 'translate(' + (at.x + 14).toFixed(1) + 'px,' + (at.y - 34).toFixed(1) + 'px)';
    }
    function isRough(a, b) { return SHAPES.isRoughLength(a, b, [roundAt.get(a), roundAt.get(b)]); }
    function marked(measurement, rough) { if (rough) measurement.approximate = true; if (exploded) measurement.exploded = exploded; return measurement; }
    function click(x, y) {
      var taken = snapAt(x, y);
      if (!taken) return;
      if (mode === 'area') {
        var hit = taken.hit, outlines = hit.cut ? cutOutlines(hit) : hit.triangle === undefined ? null : SHAPES.faceAround(hit.object.geometry, hit.triangle, matrixOf(hit).elements);
        if (!outlines) return kit.toast(T.noArea);
        var rough = outlines.some(SHAPES.isRoundOutline) || (!hit.cut && !!roundFaceAt(hit));
        kept.push(marked({ area: outlines }, rough));
      } else {
        points.push(taken.point);
        roundAt.set(taken.point, taken.round);
        if (points.length === NEEDS[mode]) {
          kept.push(mode === 'angle' ? marked({ angle: points }, points.some(function (p) { return roundAt.get(p); })) : marked({ from: points[0], to: points[1] }, isRough(points[0], points[1])));
          points = [];
        }
      }
      redraw();
    }

    // ---- the card over the tools
    var ICON_HINT = { distance: ['measureHint', 'measureHint2'], angle: ['angleHint', 'measureHint2', 'measureHint3'], area: ['areaHint'] };
    function drawCard() {
      cardEl.hidden = !on;
      if (!on) return;
      kit.keepFocus(cardEl, function () {
        var modes = h('span', { 'class': 'kit-seg', role: 'group', 'aria-label': T.measure }, [['distance', T.distance], ['angle', T.angle], ['area', T.area]].map(function (m) {
          return h('button', { type: 'button', 'class': 'kit-btn', 'aria-pressed': String(mode === m[0]), text: m[1], onclick: function () { setMode(m[0]); } });
        }));
        var last = kept.length && !points.length ? resolved(kept[kept.length - 1]) : null, size = page.selectionSize();
        if (last && last.kind === 'distance') last.text = about(last.rough, lengthText(last.length));
        var keep = page.btn('md-dims', T.keepDim, function () { keepAsDimension(kept.length - 1); });
        keep.disabled = !last || !page.editable() || !!kept[kept.length - 1].exploded;
        var gone = page.btn('trash', T.clearAll, clear);
        gone.disabled = !kept.length && !points.length;
        cardEl.replaceChildren.apply(cardEl, [modes, h('span', { 'class': 'md-hintline', role: 'status', text: last ? last.text : T[ICON_HINT[mode][points.length]] }),
          size && h('span', { 'class': 'md-card-val', text: T.selSize + ': ' + size }), keep, gone, page.btn('close', T.close, function () { set(false); })].filter(Boolean));
      });
    }
    /** The parts were moved apart, or back. */
    function explodedTo(amount) {
      if (amount === exploded) return;
      exploded = amount; points = [];
      drawDims(); drawKept(); drawCard(); place();
    }
    function setMode(next) { mode = next; points = []; redraw(); }
    function set(next) { on = next; points = []; held = null; page.viewEl.classList.toggle('is-measure', on); redraw(); }
    function clear() { points = []; kept = []; redraw(); }
    /** Esc: the unfinished points first, then the tool; the measurements stay. */
    function back() { if (points.length) { points = []; redraw(); } else set(false); }

    // ---- dimensions of the model
    function keepAsDimension(index) {
      var d = kept[index];
      if (!d || !page.editable() || d.exploded) return;
      var out = d.angle ? { angle: d.angle.map(tidy) } : d.area ? { area: d.area.map(function (outline) { return outline.map(tidy); }) } : { from: tidy(d.from), to: tidy(d.to) };
      if (out.area && out.area.some(function (outline) { return outline.length > window.modelKit.LIMITS.areaPoints; })) return kit.toast(T.areaTooLong);
      if (out.area && out.area.length === 1) out.area = out.area[0];
      marked(out, d.approximate);
      kept.splice(index, 1); shown = true;
      page.editAside(function (model) { model.dims = dims().concat([out]); });
      redraw();
    }
    function removeDim(index) {
      page.editAside(function (model) { model.dims = dims().filter(function (d, i) { return i !== index; }); if (!model.dims.length) delete model.dims; });
      kit.undoToast(T.dimGone, T.undo, page.undo);
    }
    /** A dimension's own words and, for a length, how far beside what it measures it stands. */
    function editDim(index, anchor) {
      var d = dims()[index], card = page.card();
      if (!d) return;
      var write = function (key, value) { page.editAside(function (model) { if (value === undefined) delete model.dims[index][key]; else model.dims[index][key] = value; }); };
      var field = function (key, name, placeholder, read) {
        var input = h('input', { type: 'text', value: d[key] == null ? '' : String(d[key]), placeholder: placeholder, 'aria-label': name, spellcheck: 'false' });
        input.giveTyped = function () { var v = read(input.value.trim()); if (v !== null) write(key, v); };
        input.addEventListener('change', function () { input.defaultValue = input.value; var v = read(input.value.trim()); if (v === null) input.setAttribute('aria-invalid', 'true'); else { input.removeAttribute('aria-invalid'); write(key, v); } });
        card.fieldKeys(input, function () { input.value = d[key] == null ? '' : String(d[key]); });
        return card.row(name, input);
      };
      var now = resolved(d), rows = [field('text', T.dimText, now ? now.text : '', function (v) { return v || undefined; })];
      if (!d.angle && !d.area) rows.push(field('offset', T.dimOffset, 'mm', function (v) { return !v ? undefined : isFinite(page.ev(v.replace(',', '.'), NaN)) ? (isFinite(+v.replace(',', '.')) ? +v.replace(',', '.') : v) : null; }));
      card.popover(anchor, T.dims, rows);
    }
    function setLengths(unit, digits) {
      page.editAside(function (model) { if (unit === '') delete model.lengths; else model.lengths = { unit: unit, digits: digits }; });
      redraw();
    }
    function show(next) { shown = next; drawDims(); }
    /** The label at a place in the window: {dim: index} or {measure: index}. */
    function labelAt(x, y) {
      var found = null;
      [page.dimsGroup(), page.measureGroup()].forEach(function (group) {
        (group ? group.children : []).forEach(function (object) {
          if (!object.userData.entry || !object.element.isConnected || object.element.style.display === 'none') return;
          var r = object.element.getBoundingClientRect();
          if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) found = object.userData.entry;
        });
      });
      return found;
    }
    function listed(list) { return list.map(function (d) { var r = resolved(d); return { kind: r ? r.kind : 'distance', text: r ? r.text : T.dimLost, points: r ? r.points || [].concat.apply([], r.outlines) : null }; }); }
    /** The last finished measurement of a kind, for Hermes: {value (mm, degrees or mm2), approximate}, or null. */
    function lastOf(kind) {
      var last = kept.map(resolved).filter(function (r) { return r && r.kind === kind; }).pop();
      return last && { value: kind === 'distance' ? last.length : kind === 'angle' ? SHAPES.angle(last.points[0], last.points[1], last.points[2]) : SHAPES.areaOf(last.outlines), approximate: last.rough };
    }

    return { explodedTo: explodedTo, set: set, setMode: setMode, click: click, hover: hover, leave: function () { held = null; place(); }, place: place, back: back, clear: clear, isOn: function () { return on; },
      add: function (d) { kept.push(d); redraw(); }, remove: function (index) { kept.splice(index, 1); redraw(); }, keepAsDimension: keepAsDimension, redraw: function () { drawKept(); drawCard(); }, drawCard: drawCard, drawDims: drawDims,
      show: show, isShown: function () { return shown; }, taken: function () { return kept.slice(); }, removeDim: removeDim, editDim: editDim, setLengths: setLengths, lengths: lengths, lengthText: lengthText, labelAt: labelAt, lastOf: lastOf,
      dims: function () { return listed(dims()); }, measurements: function () { return listed(kept); } };
  };
})();
