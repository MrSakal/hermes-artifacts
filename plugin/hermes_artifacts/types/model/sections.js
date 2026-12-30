/* hermes-artifacts: the section tool of the 3D page: planes on an axis or on a clicked face and boxes, up to six at once, each
   moved by its handle in the view, by its slider or by its number. Closing its card leaves the cut and takes the handles away.
   A cut as data (view-state.js): {axis, at, flip}, {normal, at, flip} or {box: [low, high]}; a plane keeps what is on the
   low side of `at` along its axis or normal, flipped the other side; a box keeps what is inside it.
   Classic script: window.modelSections(page, its card's element) -> the tool. page: what model.js hands over (its `page`). */
(function () {
  'use strict';
  var AXES = ['x', 'y', 'z'], UNIT = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }

  window.modelSections = function (page, cardEl) {
    var kit = window.kit, h = kit.h, T = page.T, clamp = page.clamp;
    var cuts = [], planes = [], open = false, facePicking = false, held = false, handles = [], rowsShown = [], outline = null;
    var handlesEl = h('div', { 'class': 'md-handles' });
    page.viewEl.appendChild(handlesEl);

    function normalOf(cut) { return cut.axis ? UNIT[cut.axis] : cut.normal; }
    function box() { return page.box() || new (page.THREE()).Box3(new (page.THREE()).Vector3(-500, -500, 0), new (page.THREE()).Vector3(500, 500, 500)); }
    function low() { return box().min.toArray(); }
    function high() { return box().max.toArray(); }
    /** How far a plane can go: from where the model starts along its normal to where it ends. */
    function reach(cut) {
      var n = normalOf(cut), a = low(), b = high(), from = 0, to = 0;
      n.forEach(function (v, i) { from += Math.min(v * a[i], v * b[i]); to += Math.max(v * a[i], v * b[i]); });
      return [from, to];
    }
    function tidy(value) { var span = Math.hypot.apply(null, high().map(function (v, i) { return v - low()[i]; })); return page.round(value, span > 50 ? 1 : 3); }

    // ---- the planes the materials are cut by: one list, changed in place, so no material needs to be told where it is now
    function sync() {
      var THREE = page.THREE(), wanted = [];
      cuts.forEach(function (cut) {
        if (cut.box) AXES.forEach(function (axis, i) {
          wanted.push([UNIT[axis], -cut.box[0][i]], [UNIT[axis].map(function (v) { return -v; }), cut.box[1][i]]);
        });
        else wanted.push(cut.flip ? [normalOf(cut), -cut.at] : [normalOf(cut).map(function (v) { return -v; }), cut.at]);
      });
      var count = planes.length;
      planes.length = wanted.length;
      wanted.forEach(function (w, i) {
        planes[i] = planes[i] || new THREE.Plane();
        planes[i].normal.fromArray(w[0]); planes[i].constant = w[1] + besideFaces(w[0], w[1]);
      });
      return count !== wanted.length;
    }
    /** A face that lies on the plane would flicker, half cut away: the plane goes a hair further, so the face is cut too; or
        a hair back where the plane only touches the model and cuts nothing. */
    function besideFaces(normal, constant) {
      var a = low(), b = high(), hair = Math.max(0.02, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * 3e-6);
      var nearest = normal.reduce(function (sum, v, i) { return sum + Math.min(v * a[i], v * b[i]); }, constant);
      return nearest >= -hair ? hair : -hair;
    }
    function changed() {
      var other = sync();
      drawOutline(); drawCard(); drawHandles();
      page.cutsChanged(other);
    }
    /** A cut moved: everything stays in its place, only the numbers and the planes follow. */
    function movedTo() {
      sync(); drawOutline();
      rowsShown.forEach(function (show) { show(); });
      place(); page.cutsMoved();
    }

    // ---- what the person does
    function add(cut) {
      if (cuts.length >= window.modelViewState.MAX_SECTIONS) return;
      kit.undoToastGone();
      cuts.push(cut); open = true; facePicking = false;
      changed();
    }
    function addAxis(axis, at) {
      var cut = { axis: axis, at: 0, flip: false }, range = reach(cut);
      cut.at = at == null ? tidy((range[0] + range[1]) / 2) : at;
      add(cut);
    }
    function addBox() { add({ box: [low().map(tidy), high().map(tidy)] }); }
    /** A plane on a face the person clicked, a hair inside it: what is behind the face stays, and the plane is moved in from there. */
    function addFace(normal, point) {
      var at = dot(normal, point), axis = AXES.filter(function (a) { return Math.abs(dot(normal, UNIT[a])) > 0.99999; })[0];
      var inside = box().getSize(new (page.THREE()).Vector3()).length() * 1e-3;
      if (axis) { var side = dot(normal, UNIT[axis]) > 0 ? 1 : -1; add({ axis: axis, at: page.round(side * (at - inside), 3), flip: side < 0 }); }
      else add({ normal: normal.map(function (v) { return page.round(v, 5); }), at: page.round(at - inside, 3), flip: false });
    }
    function remove(cut) { cuts.splice(cuts.indexOf(cut), 1); changed(); }
    function clear() {
      var was = data();
      cuts = []; facePicking = false;
      changed();
      kit.undoToast(T.cutsGone, T.undo, function () { set(was); });
    }
    /** The tool's button and key: its card, with a level plane to start from; again: the card goes, the cut stays. */
    function toggle() {
      if (open) return close();
      open = true;
      if (!cuts.length) return addAxis('z');
      changed();
    }
    function close() { open = false; facePicking = false; changed(); }
    function data() {
      return cuts.map(function (cut) {
        if (cut.box) return { box: cut.box.map(function (corner) { return corner.slice(); }) };
        var out = cut.axis ? { axis: cut.axis, at: cut.at } : { normal: cut.normal.slice(), at: cut.at };
        if (cut.flip) out.flip = true;
        return out;
      });
    }
    /** Shows the cuts of a view; numbers may be expressions of the parameters. */
    function set(list) {
      cuts = list.map(function (cut) {
        if (cut.box) {
          var a = page.ev3(cut.box[0], 0), b = page.ev3(cut.box[1], 0);
          return { box: [a.map(function (v, i) { return Math.min(v, b[i]); }), a.map(function (v, i) { return Math.max(v, b[i]); })] };
        }
        var out = cut.axis && !cut.normal ? { axis: cut.axis } : { normal: page.ev3(cut.normal, 0) };
        if (out.normal) { var long = Math.hypot.apply(null, out.normal); if (!long) return null; out.normal = out.normal.map(function (v) { return v / long; }); }
        var range = reach(out);
        out.at = page.ev(cut.at, (range[0] + range[1]) / 2); out.flip = !!cut.flip;
        return out;
      }).filter(Boolean);
      if (!cuts.length) open = false;
      changed();
    }

    // ---- the card
    function numberInput(name, value, write) {
      var input = h('input', { type: 'text', inputmode: 'decimal', value: String(value()), 'aria-label': name, spellcheck: 'false' });
      input.addEventListener('change', function () {
        var typed = page.ev(input.value.trim().replace(',', '.'), NaN);
        if (!isFinite(typed)) { input.value = String(value()); return; }
        write(typed); movedTo();
      });
      input.addEventListener('keydown', function (e) {
        e.stopPropagation();
        if (e.key === 'Enter') { input.blur(); input.focus(); }
        if (e.key === 'Escape') { input.value = String(value()); input.blur(); }
      });
      rowsShown.push(function () { if (document.activeElement !== input) input.value = String(value()); });
      return h('span', { 'class': 'dc-field md-num' }, [input, h('span', { 'class': 'dc-unit', text: 'mm' })]);
    }
    function nameOf(cut) { return cut.box ? T.cutBox : cut.axis ? cut.axis.toUpperCase() : T.cutFace; }
    function planeRow(cut) {
      var range = reach(cut), step = (range[1] - range[0]) / 1000 || 0.001;
      var slider = window.kitCard.slider({ min: range[0], max: range[1], step: step, value: cut.at, 'aria-label': T.section + ' ' + nameOf(cut) });
      slider.addEventListener('pointerdown', function () { held = true; });
      slider.addEventListener('input', function () { cut.at = tidy(+slider.value); movedTo(); });
      ['change', 'pointercancel', 'blur'].forEach(function (end) { slider.addEventListener(end, function () { held = false; page.rest(); }); });
      rowsShown.push(function () { slider.setTo(cut.at); });
      var flip = page.btn('doc-turn', T.flip, function () { cut.flip = !cut.flip; changed(); }, cut.flip ? 'is-on' : '');
      flip.setAttribute('aria-pressed', String(!!cut.flip));
      return h('div', { 'class': 'md-cutrow' }, [h('b', { text: nameOf(cut) }), slider, numberInput(T.section + ' ' + nameOf(cut), function () { return cut.at; }, function (v) { cut.at = v; }),
        flip, page.btn('trash', T.removeCut, function () { remove(cut); })]);
    }
    function boxRows(cut) {
      return [h('div', { 'class': 'md-cutrow' }, [h('b', { text: T.cutBox }), h('span', { 'class': 'md-gap' }), page.btn('trash', T.removeCut, function () { remove(cut); })])]
        .concat(AXES.map(function (axis, i) {
          var side = function (k) {
            return numberInput(T.cutBox + ' ' + axis.toUpperCase() + (k ? ' max' : ' min'), function () { return cut.box[k][i]; }, function (v) { cut.box[k][i] = k ? Math.max(v, cut.box[0][i]) : Math.min(v, cut.box[1][i]); });
          };
          return h('div', { 'class': 'md-cutrow' }, [h('b', { text: axis.toUpperCase() }), side(0), h('span', { text: '\u2013' }), side(1)]);
        }));
    }
    /** The same cuts drawn again (a new build, the other theme) wait while a number of them is being typed. */
    var drawnCuts = [], cardDue = false;
    function typedIn() { return cardEl.contains(document.activeElement) && document.activeElement.matches('input[type=text]'); }
    cardEl.addEventListener('focusout', function (e) { if (cardDue && !cardEl.contains(e.relatedTarget)) setTimeout(function () { if (cardDue && !typedIn()) drawCard(); }, 0); });
    function drawCard() {
      cardDue = open && typedIn() && cuts.length === drawnCuts.length && cuts.every(function (cut, i) { return cut === drawnCuts[i]; });
      if (cardDue) return;
      drawnCuts = cuts.slice();
      cardEl.hidden = !open;
      page.viewEl.classList.toggle('is-facepick', facePicking);
      rowsShown = [];
      if (!open) return;
      kit.keepFocus(cardEl, function () {
        var more = page.btn('plus', T.addCut, function () {
          kit.menu(more, AXES.map(function (axis) { return { label: T.cutAxis(axis.toUpperCase()), onClick: function () { addAxis(axis); } }; })
            .concat([{ label: T.cutOnFace, onClick: function () { facePicking = true; drawCard(); } }, { label: T.cutBox, onClick: addBox }]));
        });
        more.disabled = cuts.length >= window.modelViewState.MAX_SECTIONS;
        var all = page.btn('trash', T.cutsClear, clear);
        all.disabled = !cuts.length;
        cardEl.replaceChildren(h('div', { 'class': 'md-cardhead' }, [h('b', { text: T.section }), h('span', { 'class': 'md-gap', role: 'status', text: facePicking ? T.cutFaceHint : '' }), more, all, page.btn('close', T.close, close)]));
        cuts.forEach(function (cut) { cardEl.append.apply(cardEl, cut.box ? boxRows(cut) : [planeRow(cut)]); });
      });
    }

    // ---- in the view: the outline of each cut and its handles
    var CORNER_PAIRS = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    function cornersOf(a, b) { return [0, 1, 2, 3, 4, 5, 6, 7].map(function (k) { return [k & 1 ? b[0] : a[0], k & 2 ? b[1] : a[1], k & 4 ? b[2] : a[2]]; }); }
    /** Where a plane meets the box round the model, a little larger than it: the points round its middle. */
    function rim(cut) {
      var grow = box().getSize(new (page.THREE()).Vector3()).length() * 0.02 || 1, n = normalOf(cut), points = [];
      var corners = cornersOf(low().map(function (v) { return v - grow; }), high().map(function (v) { return v + grow; }));
      CORNER_PAIRS.forEach(function (pair) {
        var a = corners[pair[0]], b = corners[pair[1]], da = dot(n, a) - cut.at, db = dot(n, b) - cut.at;
        if ((da < 0) === (db < 0)) return;
        var t = da / (da - db);
        points.push(a.map(function (v, i) { return v + (b[i] - v) * t; }));
      });
      if (points.length < 3) return [];
      var middle = [0, 1, 2].map(function (i) { return points.reduce(function (sum, p) { return sum + p[i]; }, 0) / points.length; });
      var u = points[0].map(function (v, i) { return v - middle[i]; }), w = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
      var turn = function (p) { var d = p.map(function (v, i) { return v - middle[i]; }); return Math.atan2(dot(d, w), dot(d, u)); };
      return points.sort(function (a, b) { return turn(a) - turn(b); });
    }
    function drawOutline() {
      var THREE = page.THREE(), group = page.cutGroup();
      if (!group) return;
      var ends = [];
      if (open) cuts.forEach(function (cut) {
        if (cut.box) { var corners = cornersOf(cut.box[0], cut.box[1]); CORNER_PAIRS.forEach(function (pair) { ends.push(corners[pair[0]], corners[pair[1]]); }); return; }
        var points = rim(cut);
        points.forEach(function (p, i) { ends.push(p, points[(i + 1) % points.length]); });
      });
      if (!outline) {
        outline = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ transparent: true, opacity: 0.8, toneMapped: false }));
        outline.raycast = function () {}; outline.frustumCulled = false;
        group.add(outline);
      }
      outline.material.color.copy(page.colors().accent);
      outline.visible = ends.length > 0;
      outline.geometry.dispose();
      outline.geometry.setAttribute('position', new THREE.Float32BufferAttribute([].concat.apply([], ends), 3));
    }
    /** What a handle moves: {cut, label, along (its way), at(), put(value), middle()}. */
    function handleSpecs() {
      var specs = [], centre = box().getCenter(new (page.THREE()).Vector3()).toArray();
      cuts.forEach(function (cut) {
        if (!cut.box) {
          specs.push({ label: T.section + ' ' + nameOf(cut), along: normalOf(cut), range: function () { return reach(cut); }, at: function () { return cut.at; }, put: function (v) { var r = reach(cut); cut.at = clamp(v, r[0], r[1]); },
            middle: function () { var off = cut.at - dot(normalOf(cut), centre); return centre.map(function (c, i) { return c + normalOf(cut)[i] * off; }); } });
          return;
        }
        AXES.forEach(function (axis, i) {
          [0, 1].forEach(function (k) {
            specs.push({ label: T.cutBox + ' ' + axis.toUpperCase() + (k ? ' max' : ' min'), along: UNIT[axis], range: function () { return [low()[i], high()[i]]; }, at: function () { return cut.box[k][i]; },
              put: function (v) { cut.box[k][i] = k ? Math.max(v, cut.box[0][i]) : Math.min(v, cut.box[1][i]); },
              middle: function () { return [0, 1, 2].map(function (x) { return x === i ? cut.box[k][i] : (cut.box[0][x] + cut.box[1][x]) / 2; }); } });
          });
        });
      });
      return specs;
    }
    function point(at) { return new (page.THREE()).Vector3().fromArray(at); }
    /** Pixels on screen one mm along a handle's way makes, [x, y]; a way that points at the eye goes by the mouse's height. */
    function wayOnScreen(spec) {
      var mid = point(spec.middle()), perPixel = page.worldPerPixel(mid), far = 50 * perPixel;
      var a = page.screenOf(mid), b = page.screenOf(mid.clone().addScaledVector(point(spec.along), far)), way = [(b.x - a.x) / far, (b.y - a.y) / far];
      return Math.hypot(way[0], way[1]) * perPixel < 0.15 ? [0, -1 / perPixel] : way;
    }
    function drawHandles() {
      handles = open ? handleSpecs() : [];
      handlesEl.replaceChildren.apply(handlesEl, handles.map(function (spec) {
        var el = spec.el = h('button', { type: 'button', 'class': 'md-handle', 'data-comment-keep': '', role: 'slider', title: spec.label, 'aria-label': spec.label });
        el.addEventListener('pointerdown', function (e) {
          if (e.button !== 0) return;
          e.preventDefault(); el.focus({ focusVisible: false });
          var from = spec.at(), way = wayOnScreen(spec), long = way[0] * way[0] + way[1] * way[1];
          held = true;
          kit.holdPress(el, e, function (ev) {
            spec.put(tidy(from + ((ev.clientX - e.clientX) * way[0] + (ev.clientY - e.clientY) * way[1]) / long)); movedTo();
          }, function () { held = false; page.rest(); });
        });
        el.addEventListener('keydown', function (e) {
          var way = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key], range = spec.range();
          if (!way) return;
          e.preventDefault(); e.stopPropagation();
          spec.put(tidy(spec.at() + way * (range[1] - range[0]) / (e.shiftKey ? 10 : 100))); movedTo();
        });
        return el;
      }));
      place();
    }
    /** The handles where the camera now shows what they move; after every frame. */
    function place() {
      if (!handles.length || !page.camera()) return;
      handles.forEach(function (spec) {
        var way = wayOnScreen(spec), at = page.screenOf(point(spec.middle()));
        spec.el.style.transform = 'translate(' + at.x.toFixed(1) + 'px,' + at.y.toFixed(1) + 'px) rotate(' + Math.atan2(way[1], way[0]).toFixed(3) + 'rad)';
        spec.el.setAttribute('aria-valuenow', String(spec.at()));
      });
    }
    /** For the speed scripts: the first plane goes on as if its handle were dragged to this share of its way; null: let go. */
    function dragTo(share) {
      held = share != null;
      if (!held) return page.rest();
      var range = reach(cuts[0]);
      cuts[0].at = range[0] + (range[1] - range[0]) * share; movedTo();
    }

    return { toggle: toggle, close: close, set: set, data: data, clear: clear, addAxis: addAxis, addFace: addFace, place: place, dragTo: dragTo, redraw: changed,
      any: function () { return cuts.length > 0; }, isOpen: function () { return open; }, held: function () { return held; }, planes: planes,
      picksFace: function () { return facePicking; }, stopPicking: function () { facePicking = false; drawCard(); } };
  };
})();
