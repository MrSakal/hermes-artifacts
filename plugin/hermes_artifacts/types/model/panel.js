/* hermes-artifacts: the 3D page's docked card: Properties (the tree on top; below it what is selected or, with nothing selected,
   the layers, the materials, how the model is shown and its problems), Parameters, and Views (the saved views, the dimensions
   and measurements, the units). Its rows, fields and popovers are the shared card's (_kit/card.js).
   Classic script: window.modelPanel(page, tree) -> {draw, show, tab, card, watch}. page: what model.js hands over. */
(function () {
  'use strict';
  var TABS = ['props', 'params', 'views'];
  var PROFILE = { rect: ['w', 'h'], rrect: ['w', 'h', 'r'], circle: ['cx', 'cy', 'r'], ngon: ['cx', 'cy', 'r', 'n'], slot: ['cx', 'cy', 'length', 'r'] };
  var DRAFT_CHARS = 100000; // what is kept of the drafts together: a new version is handed 256 KB of the page's state
  var NUM = /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i;
  function isText(el) { return !!el && (el.localName === 'textarea' || (el.localName === 'input' && el.type === 'text')); }

  window.modelPanel = function (page, tree) {
    var kit = window.kit, h = kit.h, T = page.T, isNum = page.isNum, isObj = page.isObj, el = page.panelEl;
    var tab = null, due = false, renaming = null, moreRows = {}, drafts = {}; // drafts: part id -> {typed: JSON not applied yet, of: the mark of the part's text it was begun on}
    var head = h('div', { 'class': 'md-cardtop' }), body = h('div', { 'class': 'dc-pbody md-pbody', role: 'tabpanel' });
    el.append(head, tree.el, body);
    var card = window.kitCard({ logic: window.designLogic, words: page.words, shared: function (v) { return v == null ? '' : String(v); }, computed: function () { return ''; }, bound: function () { return false; },
      redraw: draw, openers: [el, page.toolsEl, page.viewEl], tokens: function () { return []; }, resolve: function () { return null; }, colorSets: function () { return [{ title: T.modelMats, colors: modelColors() }]; } });

    // ---- drawing it again, never under what the person types
    // The field with the caret stays the element it is, with its text and selection: all round it is drawn anew. The one drawn
    // for its place (its twin, not on the page) knows the model as it is now, so what is typed is given through that.
    var kept = null, drawnFor = null; // kept: {field, twin}; drawnFor: the tab and the selection the card shows
    function fieldInUse() { var at = document.activeElement; return body.contains(at) && isText(at) ? at : null; }
    /** Text typed and not yet given. */
    function typing() { var field = fieldInUse(); return !!field && field.value !== field.defaultValue; }
    function shownFor() { return JSON.stringify([tab, page.sel()]); }
    function draw() {
      if (typing() && drawnFor !== shownFor()) { due = true; return; } // the text is of what was selected before: the card waits until the field is left
      drawNow();
    }
    function drawNow() {
      due = false;
      if (el.hidden) return;
      var focused = body.contains(document.activeElement) ? document.activeElement.closest('[data-k]') : null, key = focused && focused.getAttribute('data-k'), top = body.scrollTop;
      var field = drawnFor === shownFor() ? fieldInUse() : null, tabsFocused = head.contains(document.activeElement);
      drawnFor = shownFor(); kept = null;
      head.replaceChildren(card.tabRow([{ id: 'props', label: T.props }, { id: 'params', label: T.params }, { id: 'views', label: T.views }], tab, show, page.closePanel));
      if (tabsFocused) head.querySelector('[aria-selected=true]').focus({ focusVisible: false });
      tree.el.hidden = tab !== 'props';
      if (tab === 'props') tree.draw();
      var fresh = h('div', {}, (tab === 'params' ? paramsTab() : tab === 'views' ? viewsTab() : propsTab()).filter(Boolean));
      var twin = field && fresh.querySelector('[data-k="' + CSS.escape(key) + '"]');
      if (isText(twin)) {
        kept = { field: field, twin: twin };
        due = twin.value !== field.value && twin.value !== field.defaultValue; // its value changed meanwhile: shown once it is left
        drawRound(body, fresh, field, twin);
      } else body.replaceChildren.apply(body, Array.from(fresh.childNodes));
      body.scrollTop = top;
      if (key && !kept) focusKey(key);
      card.refreshPop();
    }
    /** The content of `was` becomes that of `fresh`, but for `field`, which stays where `twin` would come. */
    function drawRound(was, fresh, field, twin) {
      var stays = Array.from(was.childNodes).find(function (c) { return c.contains(field); }), nodes = Array.from(fresh.childNodes), at = nodes.findIndex(function (c) { return c.contains(twin); });
      Array.from(was.childNodes).forEach(function (c) { if (c !== stays) c.remove(); });
      stays.before.apply(stays, nodes.slice(0, at));
      stays.after.apply(stays, nodes.slice(at + 1));
      if (stays !== field) drawRound(stays, nodes[at], field, twin);
    }
    function focusKey(key) {
      var again = body.querySelector('[data-k="' + CSS.escape(key) + '"]'), control = again && (again.matches('input, button, textarea') ? again : again.querySelector('input, button'));
      if (control) control.focus({ preventScroll: true });
    }
    body.addEventListener('change', function (e) {
      if (!isText(e.target)) return;
      e.target.defaultValue = e.target.value; // given: no longer being typed
      if (!kept || e.target !== kept.field) return;
      e.stopPropagation();
      var twin = kept.twin;
      twin.value = e.target.value;
      twin.dispatchEvent(new Event('change'));
      e.target.title = twin.title;
      if (twin.hasAttribute('aria-invalid')) e.target.setAttribute('aria-invalid', 'true'); else e.target.removeAttribute('aria-invalid');
    }, true);
    body.addEventListener('input', function (e) { if (kept && e.target === kept.field) kept.twin.value = e.target.value; }, true); // what is drawn round it reads the twin
    body.addEventListener('focusout', function () { setTimeout(function () { if (due && !typing()) drawNow(); }, 0); });
    function show(next) { if (tab !== next) body.scrollTop = 0; tab = TABS.indexOf(next) >= 0 ? next : 'props'; page.tabShown(); }

    // ---- fields
    function note(text) { return h('div', { 'class': 'md-hint', text: text }); }
    function row(text, control, key) { var r = card.row(text, control); if (key) r.setAttribute('data-k', key); return r; }
    function value(text) { return h('span', { 'class': 'md-value', text: text, title: text }); }
    function lock(control) { if (!page.editable()) (control.matches('input, button, textarea') ? [control] : control.querySelectorAll('input, button, textarea')).forEach(function (c) { c.disabled = true; }); return control; }
    /** A number or an expression of the parameters (then its value under it); one that is neither is flagged and not taken.
        opt: {k, label, optional, int, ph}. */
    function exprInput(raw, onSet, opt) {
      var shown = raw == null ? '' : String(raw), input = h('input', { type: 'text', value: shown, spellcheck: 'false', 'data-k': opt.k, placeholder: opt.ph || '', 'aria-label': opt.label || opt.k });
      var out = h('span', { 'class': 'md-ev' });
      if (typeof raw === 'string' && raw.trim() && !NUM.test(raw.trim())) {
        var now = page.ev(raw, NaN);
        if (isNum(now)) out.textContent = '= ' + page.fmt(now, 2); else input.setAttribute('aria-invalid', 'true');
      }
      function refuse(why) { input.setAttribute('aria-invalid', 'true'); input.title = why; }
      function give(refused) {
        var typed = input.value.trim(), next;
        if (!typed) return opt.optional ? onSet(undefined) : refused(T.exprBad);
        if (NUM.test(typed)) next = +typed;
        else {
          try {
            if (typed.length > 200) throw new Error('longer than 200 characters');
            if (!isNum(window.modelKit.evalExpr(typed, page.values()))) throw new Error('not a finite number');
          } catch (e) { return refused(T.exprBad + page.errText(e)); }
          next = typed;
        }
        if (opt.int && typeof next === 'number') next = Math.round(next);
        if (next !== raw) onSet(next);
      }
      input.addEventListener('change', function () { input.removeAttribute('aria-invalid'); input.title = ''; give(refuse); });
      input.giveTyped = function () { give(function () { /* not a value yet: nothing is given */ }); };
      card.fieldKeys(input, function () { input.value = shown; input.removeAttribute('aria-invalid'); }, function (way, big) {
        if (!NUM.test(input.value.trim())) return;
        input.value = String(page.round(+input.value + way * (big ? 10 : 1), 4));
      });
      return h('span', { 'class': 'md-one' }, [h('span', { 'class': 'dc-field' }, [opt.letter ? h('span', { 'class': 'dc-lead', text: opt.letter }) : null, lock(input)]), out]);
    }
    /** n numbers side by side. opt: {k, label, names (a letter before each), fill}. */
    function vecInput(list, n, onSet, opt) {
      var names = opt.names || ['X', 'Y', 'Z'], fill = opt.fill || 0;
      list = Array.isArray(list) ? list : [];
      return h('span', { 'class': 'md-vec is-' + n }, names.slice(0, n).map(function (name, i) {
        return exprInput(list[i], function (v) {
          var next = list.slice();
          while (next.length < n) next.push(fill);
          next[i] = v === undefined ? fill : v;
          onSet(next);
        }, { k: opt.k + i, letter: name, label: opt.label + ' ' + name, optional: true });
      }));
    }
    function setKey(o, k, v) { if (v === undefined) delete o[k]; else o[k] = v; }
    function textInput(name, shown, onSet, key) {
      var input = h('input', { type: 'text', value: shown == null ? '' : String(shown), spellcheck: 'false', 'data-k': key, 'aria-label': name });
      input.giveTyped = function () { onSet(input.value.trim()); };
      input.addEventListener('change', input.giveTyped);
      card.fieldKeys(input, function () { input.value = shown == null ? '' : String(shown); });
      return lock(input);
    }
    function tick(on, onSet, key) {
      var box = h('input', { type: 'checkbox', 'data-k': key });
      box.checked = !!on;
      box.addEventListener('change', function () { onSet(box.checked); });
      return box;
    }
    function choice(name, now, items, pick) { return lock(card.menuField(name, now, items.map(function (i) { return { value: i[0], label: i[1] }; }), pick)); }
    function moreButton(name, items) { var b = page.btn('more', name, function () { kit.menu(b, items()); }); b.setAttribute('aria-haspopup', 'menu'); return b; }

    // ---- Parameters
    function niceStep(span) { return Math.pow(10, Math.floor(Math.log10(Math.max(span, 1e-9) / 200))); }
    function shownNumber(v) { return String(page.round(v, 4)); }
    function paramsTab() {
      var params = page.params(), live = page.live();
      if (!params.defs.length) return [note(T.noParams)];
      return params.defs.map(function (d) {
        var name = d.name, now = live[name] != null ? live[name] : params.values[name], label = String(d.label || name), raw = page.model().params && page.model().params[name];
        if (!isNum(now)) now = page.ev(d.v, 0);
        if (isObj(raw)) raw = raw.v;
        var low = isNum(d.min) ? d.min : Math.min(0, now * 2), high = isNum(d.max) ? d.max : Math.max(now * 2, low + 1, 10);
        var slider = window.kitCard.slider({ min: low, max: high, step: isNum(d.step) && d.step > 0 ? d.step : niceStep(high - low), value: now, 'aria-label': label, 'data-k': 'pr-' + name });
        var box = h('input', { type: 'text', value: shownNumber(now), inputmode: 'decimal', 'aria-label': label, 'data-k': 'pn-' + name });
        slider.addEventListener('pointerdown', function () { page.sliding(true); });
        slider.addEventListener('input', function () { box.value = box.defaultValue = shownNumber(+slider.value); page.previewParam(name, +slider.value); });
        slider.addEventListener('change', function () { page.sliding(false); page.commitParam(name, +slider.value); });
        // a drag the browser cancels, or focus leaving mid-drag, gives no change: what it showed is kept
        ['pointercancel', 'blur'].forEach(function (end) { slider.addEventListener(end, function () { if (!page.sliding()) return; page.sliding(false); page.commitParam(name, +slider.value); }); });
        box.addEventListener('change', function () {
          var typed = box.value.trim().replace(',', '.');
          if (!NUM.test(typed)) { box.setAttribute('aria-invalid', 'true'); return; }
          box.removeAttribute('aria-invalid'); slider.setTo(+typed);
          page.commitParam(name, +typed);
        });
        box.giveTyped = function () { var typed = box.value.trim().replace(',', '.'); if (NUM.test(typed)) page.putParam(name, +typed); };
        card.fieldKeys(box, function () { box.value = shownNumber(now); }, function (way, big) { box.value = shownNumber(+box.value.replace(',', '.') + way * (big ? 10 : 1) * (d.step || 1)); });
        return h('div', { 'class': 'md-param' }, [h('div', { 'class': 'md-param-h' }, [h('b', { text: label }), h('span', { text: d.label ? name : '' })]),
          h('div', { 'class': 'md-range' }, [slider, h('span', { 'class': 'dc-field md-num' }, [box, d.unit ? h('span', { 'class': 'dc-unit', text: d.unit }) : null])]),
          typeof raw === 'string' && live[name] == null ? note('= ' + raw) : null]);
      }).concat(params.problems && params.problems.length ? [card.section(T.problems, params.problems.slice(0, 20).map(problemRow))] : []);
    }

    // ---- Properties of what is selected
    function propsTab() {
      var sel = page.sel();
      if (!sel.length) return summary();
      if (sel.length > 1) return [card.aboutRow('md-cube', T.selSize, sel.length + ' ' + T.nSel), card.section(T.general, [row(T.size, value(page.selectionSize()))].concat(sel.slice(0, 40).map(function (id) {
        return h('button', { type: 'button', 'class': 'dc-orow', onclick: function () { page.setSel([id], true); } }, [h('b', { text: page.nameOf(id) }), h('span', { 'class': 'md-okind', text: id })]);
      })))];
      var f = page.find(sel[0]);
      return f ? partProps(f) : elementProps(sel[0]);
    }
    function elementProps(id) {
      var e = page.elementOf(id);
      if (!e) return [note(T.noSel)];
      var props = window.modelElements.propertyRows(e.element.props).map(function (r) {
        var line = row(r[0], value(r[1])), name = line.firstChild;
        // a long name breaks between its words: "Pset_WallCommon.FireRating"
        name.replaceChildren.apply(name, r[0].split(/(?<=[._])|(?<=[a-z])(?=[A-Z])/).reduce(function (all, word) { return all.concat(h('wbr'), word); }, []).slice(1));
        return line;
      });
      return [card.aboutRow('md-cube', page.kindOf(e.element), e.element.name), card.section(T.general, [row(T.id, value(id)), row(T.size, value(page.selectionSize())), row(T.triangles, value(page.fmt(e.element.triangles, 0))), row(T.hidden, value(page.isHidden(id) ? T.yes : '\u2013'))].concat(e.element.approximate ? [note(T.roughSize)] : [])),
        card.section(T.properties, props.length ? props : [note(T.noProps)])];
    }
    function partProps(f) {
      var p = f.part, k = p.kind, set = function (key) { return function (v) { page.edit(function () { setKey(p, key, v); }); }; }, orNone = function (key) { return function (v) { set(key)(v || undefined); }; };
      var layers = Object.keys(page.layerNames()).sort(), layer = textInput(T.tag, p.tag, orNone('tag'), 'tag');
      var pickLayer = layers.length ? card.iconBtn('caretDown', T.layers, page.editable() && function () { kit.menu(pickLayer, layers.map(function (t) { return { label: t, on: t === p.tag, onClick: function () { set('tag')(t); } }; })); }) : null;
      var of = page.amountsOf(p.id), many = of && of.count > 1, amount = function (v) { return value((of.approximate ? '\u2248 ' : '') + page.fmt(+v.toPrecision(6), 12)); };
      var out = [card.aboutRow('md-cube', (T.kinds[k] || k || '?') + ' \u00b7 ' + p.id, page.label(p)),
        card.section(T.general, [row(T.name, textInput(T.name, p.name, orNone('name'), 'name')), row(T.tag, [layer, pickLayer].filter(Boolean)), page.built() ? row(T.size, value(page.selectionSize())) : null,
          many && row(T.cCount, value(page.fmt(of.count, 0))), many && row(T.sizeOne, value(page.sizeText(of))),
          of && row(many ? T.cTArea : T.cArea, amount(of.areaTotal / 1e6)), of && of.volume != null && row(many ? T.cTVol : T.cVol, amount(of.volumeTotal / 1e9)), of && of.approximate && note(T.roughSize),
          card.row(T.hidden, lock(tick(p.hidden, orNone('hidden'), 'hidden'))), card.row(T.edges, lock(tick(p.edges !== false, function (v) { set('edges')(v ? undefined : false); }, 'edges')))].filter(Boolean))];
      var shape = shapeRows(p, k, set, orNone);
      if (shape.length) out.push(card.section(T.geometry, shape));
      var zeros = function (key) { return function (a) { set(key)(a.every(function (x) { return x === 0; }) ? undefined : a); }; };
      out.push(card.section(T.placement, [row(T.at, vecInput(p.at, 3, set('at'), { k: 'at', label: T.at })), row(T.rot + ' \u00b0', vecInput(p.rot, 3, zeros('rot'), { k: 'rot', label: T.rot })),
        row(T.scl, Array.isArray(p.scale) ? vecInput(p.scale, 3, set('scale'), { k: 'scale', fill: 1, label: T.scl }) : exprInput(p.scale, function (v) { set('scale')(v === 1 ? undefined : v); }, { k: 'scale', optional: true, ph: '1', label: T.scl }))]));
      out.push(materialSection(p), arraySection(p),
        card.section(T.mirror, function () { return [row(T.mirror, choice(T.mirror, p.mirror || '', [['', T.none], ['x', 'X'], ['y', 'Y'], ['z', 'Z']], orNone('mirror')), 'mirror')]; }, { fold: 'mirror', open: !!p.mirror }));
      var mine = page.probs().filter(function (x) { return x.part === p.id; });
      if (mine.length) out.push(card.section(T.problems, mine.slice(0, 10).map(problemRow)));
      out.push(card.section(T.json, function () { return jsonRows(f); }, { fold: 'json', open: !!drafts[f.part.id] }));
      return out;
    }
    function shapeRows(p, k, set, orNone) {
      var rows = [];
      function num(key, name, opt) { rows.push(row(name, exprInput(p[key], set(key), Object.assign({ k: key, label: name }, opt)))); }
      function count(name, list) { rows.push(row(name, value(String(Array.isArray(list) ? list.length : 0)))); }
      if (k === 'box') { rows.push(row(T.size, vecInput(p.size, 3, set('size'), { k: 'size', label: T.size }))); num('r', T.r, { optional: true }); }
      else if (k === 'cyl') { num('r', T.r); num('h', T.h); num('r2', T.r2, { optional: true }); }
      else if (k === 'cone') { num('r', T.r); num('h', T.h); }
      else if (k === 'sphere') num('r', T.r);
      else if (k === 'torus') { num('r', T.r); num('tube', T.tube); }
      else if (k === 'prism') { num('n', T.n, { int: true }); num('r', T.r); num('h', T.h); }
      else if (k === 'extrude') { profileRows(rows, p); num('depth', T.depth); num('bevel', T.bevel, { optional: true }); if (Array.isArray(p.holes)) count(T.holes, p.holes); }
      else if (k === 'lathe') { profileRows(rows, p); num('angle', T.angle, { optional: true, ph: '360' }); }
      else if (k === 'sweep') {
        profileRows(rows, p); count(T.path, p.path);
        rows.push(card.row(T.closed, lock(tick(p.closed, orNone('closed'), 'closed'))), card.row(T.smooth, lock(tick(p.smooth, orNone('smooth'), 'smooth'))));
      } else if (k === 'loft') count(T.sections, p.sections);
      else if (k === 'hull') count(T.points, p.points);
      else if (k === 'mesh') { count(T.points, p.v); count(T.faces, p.f); }
      else if (k === 'file') {
        rows.push(row(T.src, value(String(p.src || ''))));
        var outside = page.built() && page.built().outside[p.src];
        if (outside) rows.push(note(T.outside + outside.join(', ')));
        rows.push(row(T.fitBox, vecInput(p.fit, 3, function (a) { set('fit')(a.every(function (x) { return x === 0; }) ? undefined : a); }, { k: 'fit', label: T.fitBox })));
        rows.push(row(T.unit, choice(T.unit, p.unit || '', [['', 'auto'], ['mm', 'mm'], ['cm', 'cm'], ['m', 'm'], ['in', 'in']], orNone('unit')), 'unit'));
      } else if (k === 'group') count(T.parts, p.parts);
      else if (k === 'ref') rows.push(row(T.of, choice(T.of, p.of, Object.keys(page.allIds()).filter(function (id) { return id !== p.id; }).slice(0, 200).map(function (id) { return [id, id]; }), set('of')), 'of'));
      return rows;
    }
    function profileRows(rows, p) {
      var profile = p.profile, kind = isObj(profile) && Object.keys(PROFILE).filter(function (x) { return Array.isArray(profile[x]); })[0];
      if (kind) {
        rows.push(row(T.profile, value(kind)));
        rows.push(h('div', { 'class': 'dc-row md-wide' }, [vecInput(profile[kind], PROFILE[kind].length, function (a) { page.edit(function () { profile[kind] = a; }); }, { k: 'profile-' + kind, names: PROFILE[kind], label: kind })]));
        return;
      }
      var points = isObj(profile) ? profile.points : profile;
      rows.push(row(T.profile, value((Array.isArray(points) ? points.length : 0) + ' ' + T.points)));
      if (isObj(profile) && Array.isArray(points)) rows.push(row(T.fillet, exprInput(profile.fillet, function (v) { page.edit(function () { setKey(profile, 'fillet', v); }); }, { k: 'profile-fillet', optional: true, label: T.fillet })));
    }

    // ---- materials
    function hex6(c) {
      if (isNum(c)) return '#' + ('00000' + (c & 0xffffff).toString(16)).slice(-6);
      if (typeof c !== 'string') return null;
      if (/^#[0-9a-f]{6}/i.test(c)) return c.slice(0, 7).toLowerCase();
      return /^#[0-9a-f]{3}$/i.test(c) ? '#' + c.slice(1).split('').map(function (x) { return x + x; }).join('').toLowerCase() : null;
    }
    function presets() { return window.modelKit && window.modelKit.PRESETS || {}; }
    function ownMaterials() { return isObj(page.model().materials) ? page.model().materials : {}; }
    /** What a part's mat means: a material of the model, a preset, a colour of its own or none. */
    function matInfo(mat) {
      var info = { kind: 'none', name: '', color: '#b4b4b4', metal: 0, rough: 0.6, opacity: 1 }, mats = ownMaterials(), known = Object.prototype.hasOwnProperty, spec = null;
      if (typeof mat !== 'string' || !mat) return info;
      if (known.call(mats, mat)) { info.kind = 'named'; info.name = mat; spec = typeof mats[mat] === 'string' ? presets()[mats[mat]] : mats[mat]; }
      else if (known.call(presets(), mat)) { info.kind = 'preset'; info.name = mat; spec = presets()[mat]; }
      else if (hex6(mat)) { info.kind = 'hex'; info.color = hex6(mat); }
      if (isObj(spec)) {
        info.color = hex6(spec.color) || info.color;
        ['metal', 'rough', 'opacity'].forEach(function (key) { if (isNum(spec[key])) info[key] = spec[key]; });
      }
      return info;
    }
    function modelColors() {
      var seen = {};
      return Object.keys(ownMaterials()).map(function (name) { return { name: name, value: matInfo(name).color, paint: matInfo(name).color }; })
        .concat(Object.keys(presets()).map(function (name) { return { name: name, value: matInfo(name).color, paint: matInfo(name).color }; }))
        .filter(function (c) { if (seen[c.value]) return false; seen[c.value] = 1; return true; });
    }
    function materialSection(p) {
      var info = matInfo(p.mat), own = Object.keys(ownMaterials()), now = typeof p.mat === 'string' ? p.mat : '';
      var name = now === '' ? T.defMat : info.kind === 'hex' ? T.custom : now;
      var pick = h('button', { type: 'button', 'class': 'dc-dd', 'aria-label': T.mat, 'aria-haspopup': 'menu', html: '<span></span>' + kit.icon('caretDown') });
      pick.firstChild.textContent = name;
      var choose = function (v) { return { label: v || T.defMat, on: v === now, onClick: function () { page.edit(function () { setKey(p, 'mat', v || undefined); }); } }; };
      pick.addEventListener('click', function () { kit.menu(pick, [choose('')].concat(own.length ? [{ hint: T.modelMats }] : [], own.map(choose), [{ hint: T.presets }], Object.keys(presets()).map(choose))); });
      var rows = [row(T.mat, lock(pick), 'mat'), row(T.color, lock(card.colorField('mat-color', '', { value: info.color, label: T.color, write: function (v, live) { setMat(p.id, 'color', hex6(v), live); } })), 'mat-color')];
      [['metal', T.metal], ['rough', T.rough], ['opacity', T.opacity]].forEach(function (x) {
        var out = h('span', { 'class': 'md-share', text: page.fmt(info[x[0]], 2) });
        var slider = window.kitCard.slider({ min: 0, max: 1, step: 0.01, value: info[x[0]], 'aria-label': x[1], 'data-k': 'mat-' + x[0] });
        slider.addEventListener('input', function () { out.textContent = page.fmt(+slider.value, 2); });
        slider.addEventListener('change', function () { setMat(p.id, x[0], page.round(+slider.value, 2)); });
        rows.push(row(x[1], [lock(slider), out]));
      });
      if (info.kind === 'named') {
        var users = 0;
        page.walk(page.parts(), null, function (x) { if (x.mat === info.name) users++; });
        rows.push(note(T.sharedMat(info.name, users)));
      }
      return card.section(T.mat, rows);
    }
    /** A colour or a slider changed: a material of the model is changed itself; otherwise a colour alone becomes the part's own
        "#rrggbb", and metal, roughness or opacity make a material for this part. live: still in the last step (a colour dragged). */
    function setMat(id, key, v, live) {
      var write = function () {
        var p = page.find(id).part, info = matInfo(p.mat), model = page.model();
        if (info.kind === 'named') {
          if (!isObj(model.materials[info.name])) model.materials[info.name] = { color: info.color, metal: info.metal, rough: info.rough, opacity: info.opacity };
          model.materials[info.name][key] = v;
          return;
        }
        if (key === 'color' && info.kind !== 'preset') { p.mat = v; return; }
        model.materials = ownMaterials();
        var base = String(p.id || 'mat').replace(/[^A-Za-z0-9_-]/g, '') || 'mat', name = base, i = 1;
        while (Object.prototype.hasOwnProperty.call(model.materials, name)) name = base + '-' + (++i);
        model.materials[name] = { color: info.color, metal: page.round(info.metal, 2), rough: page.round(info.rough, 2), opacity: page.round(info.opacity, 2) };
        model.materials[name][key] = v;
        p.mat = name;
      };
      if (page.find(id)) page.edit(write, live);
    }
    function arraySection(p) {
      var a = isObj(p.array) ? p.array : null, kind = !a ? '' : a.grid ? 'grid' : a.radial != null ? 'radial' : 'linear';
      return card.section(T.array, function () {
        var rows = [row(T.array, choice(T.array, kind, [['', T.none], ['linear', T.arrLinear], ['grid', T.arrGrid], ['radial', T.arrRadial]], function (v) {
          var box = page.boxOf(p.id), step = box ? page.round(Math.max(box.max.x - box.min.x, 1) * 1.25, 0) : 100;
          page.edit(function () { setKey(p, 'array', v === 'linear' ? { n: 3, d: [step, 0, 0] } : v === 'grid' ? { grid: [3, 2], d: [step, step] } : v === 'radial' ? { radial: 6, axis: 'z', angle: 360 } : undefined); });
        }), 'array')];
        var set = function (key) { return function (v) { page.edit(function () { setKey(a, key, v); }); }; };
        if (kind === 'linear') rows.push(row(T.count, exprInput(a.n, set('n'), { k: 'arr-n', int: true, label: T.count })), row(T.spacing, vecInput(a.d, 3, set('d'), { k: 'arr-d', label: T.spacing })));
        if (kind === 'grid') rows.push(row(T.count, vecInput(a.grid, 2, set('grid'), { k: 'arr-g', fill: 1, label: T.count })), row(T.spacing, vecInput(a.d, 2, set('d'), { k: 'arr-gd', label: T.spacing })));
        if (kind === 'radial') rows.push(row(T.count, exprInput(a.radial, set('radial'), { k: 'arr-r', int: true, label: T.count })), row(T.axis, choice(T.axis, a.axis || 'z', [['x', 'X'], ['y', 'Y'], ['z', 'Z']], set('axis')), 'arr-ax'),
          row(T.angle, exprInput(a.angle, set('angle'), { k: 'arr-an', optional: true, ph: '360', label: T.angle })), row(T.center, vecInput(a.center, 3, set('center'), { k: 'arr-c', label: T.center })));
        return rows;
      }, { fold: 'array', open: !!a });
    }
    function jsonRows(f) {
      var text = page.jsonOf(f.part), draft = drafts[f.part.id], area = lock(h('textarea', { spellcheck: 'false', 'aria-label': T.json, 'data-k': 'json', rows: '10' })), said = h('div', { 'class': 'md-hint md-bad', role: 'alert' });
      var old = draft && draft.of !== markOf(text) ? h('div', { 'class': 'md-hint md-bad', text: T.draftOld }) : null, tooLong = note(T.draftLong);
      var drop = old && h('button', { type: 'button', 'class': 'kit-btn dc-wide', text: T.draftDrop, onclick: function () { area.value = text; keepDraft(text); old.remove(); drop.remove(); area.focus(); } });
      area.value = area.defaultValue = draft ? draft.typed : text;
      function keepDraft(typed) {
        var begun = drafts[f.part.id];
        if (typed === text) delete drafts[f.part.id]; else drafts[f.part.id] = { typed: typed, of: begun ? begun.of : markOf(text) };
        tooLong.hidden = typed === text || !!keptDrafts()[f.part.id];
        page.keepSoon();
      }
      tooLong.hidden = !draft || !!keptDrafts()[f.part.id];
      area.addEventListener('input', function () { keepDraft(area.value); });
      area.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Escape') { area.value = text; keepDraft(text); area.blur(); } });
      var apply = h('button', { type: 'button', 'class': 'kit-btn dc-wide', text: T.apply, disabled: !page.editable() });
      apply.addEventListener('click', function () {
        var next, was = f.part.id;
        try { next = JSON.parse(area.value); } catch (e) { said.textContent = T.badJson + ': ' + page.errText(e); return; }
        if (!isObj(next) || typeof next.kind !== 'string' || typeof next.id !== 'string') { said.textContent = T.badJson; return; }
        if (next.id !== was && page.allIds()[next.id]) { said.textContent = T.idTaken(next.id); return; }
        delete drafts[was];
        page.edit(function () { var now = page.find(was); if (now) now.list[now.i] = next; page.keepSel([next.id]); });
      });
      return [old, h('div', { 'class': 'dc-row md-wide' }, [area]), said, tooLong, apply, drop].filter(Boolean);
    }
    /** The drafts there is room for when the page goes: whole ones, never a part of one. */
    function keptDrafts() {
      var room = DRAFT_CHARS, kept = {};
      Object.keys(drafts).forEach(function (id) { if (drafts[id].typed.length <= room) { kept[id] = drafts[id]; room -= drafts[id].typed.length; } });
      return kept;
    }
    /** A short mark that tells one text from another. */
    function markOf(text) {
      var mark = 5381;
      for (var i = 0; i < text.length; i++) mark = (mark * 33 + text.charCodeAt(i)) | 0;
      return text.length + '.' + mark;
    }

    // ---- with nothing selected: the layers, the materials, how it is shown, the problems
    function summary() {
      var layers = page.layerNames(), names = Object.keys(layers).sort(), problems = page.probs(), out = [];
      if (names.length) out.push(card.section(T.layers, names.map(function (name) {
        return groupRow(name, layers[name], null, page.isLayerOff(name), function () { page.toggleLayer(name); }, function () { return page.idsWhere(function (p) { return p.tag === name; }); });
      })));
      var mats = page.materialUse();
      if (mats.length) out.push(card.section(T.mats, moreOf('mats', mats, function (m) {
        return groupRow(m.name || T.defMat, m.ids.length, m.paint, m.ids.every(page.isHidden), function () { page.hideHere(m.ids); }, function () { return m.ids; });
      }), { fold: 'mats', open: true }));
      var shadow = card.row(page.shadowTooHeavy() ? T.shadowBig : T.shadow, tick(page.shadowOn(), page.toggleShadow, 'shadow'));
      if (page.shadowTooHeavy()) shadow.querySelector('input').disabled = true;
      if (page.glOK()) out.push(card.section(T.display, [row(T.display, card.menuField(T.display, page.display(), page.DISPLAY_MODES.map(function (m) { return { value: m, label: T[m] }; }), page.setDisplay), 'display'),
        shadow, card.row(T.dims, tick(page.measure.isShown(), page.toggleDims, 'dims'))]));
      out.push(card.section(T.problems, problems.length ? moreOf('problems', problems, problemRow) : [note(T.noProblems)]));
      return out;
    }
    /** A list's first rows, and a button for the rest. */
    function moreOf(key, list, make) {
      var most = moreRows[key] || 30, rows = list.slice(0, most).map(make);
      if (list.length > most) rows.push(h('button', { type: 'button', 'class': 'kit-btn dc-wide', text: T.moreRows(list.length - most), onclick: function () { moreRows[key] = most + 200; draw(); } }));
      return rows;
    }
    /** A layer or a material: its name (a click selects what is in it), how many, its eye and its menu. */
    function groupRow(name, count, paint, off, toggle, ids) {
      return h('div', { 'class': 'md-grow' + (off ? ' is-off' : ''), 'data-k': 'group-' + name }, [paint ? h('span', { 'class': 'dc-sw', style: 'background:' + paint }) : null,
        h('button', { type: 'button', 'class': 'md-gname', title: T.selectAllOf + ': ' + name, text: name, onclick: function () { page.setSel(ids(), true); } }), h('span', { 'class': 'md-okind', text: String(count) }),
        page.btn(off ? 'eyeOff' : 'eye', (off ? T.show : T.hide) + ': ' + name, toggle),
        moreButton(T.more + ': ' + name, function () { return [{ label: T.selectAllOf, onClick: function () { page.setSel(ids(), true); } }, { icon: 'md-target', label: T.isolate, onClick: function () { page.isolate(ids(), false); } }, { label: T.ghostOthers, onClick: function () { page.isolate(ids(), true); } }]; })]);
    }
    function problemRow(x) {
      return h('button', { type: 'button', 'class': 'md-prob', onclick: function () { if (x.part && page.find(x.part)) { page.setSel([x.part]); page.focusSel(); } } },
        [h('code', { text: String(x.path || x.part || '') }), document.createTextNode(' ' + String(x.msg || '').slice(0, 300))]);
    }

    // ---- Views
    function viewsTab() {
      var views = page.views(), dims = page.measure.dims(), taken = page.measure.measurements(), lengths = page.measure.lengths() || {}, asked = page.model().show;
      var add = card.iconBtn('plus', T.saveView, page.editable() && page.glOK() && function () { renaming = page.saveView(T.viewN(views.length + 1)); draw(); });
      var out = [card.section(T.named, views.length ? views.map(function (v, i) { return viewRow(v, i, views, asked); }) : [note(T.noViews)], { add: add })];
      if (page.glOK()) out.push(card.section(T.dims, dims.length ? moreOf('dims', dims.map(function (d, i) { return [d, i]; }), function (x) { return dimRow(x[0], x[1], true); }) : [note(T.noDims)], { add: card.iconBtn(page.measure.isShown() ? 'eye' : 'eyeOff', page.measure.isShown() ? T.dimsHide : T.dimsShow, page.toggleDims) }));
      if (taken.length) out.push(card.section(T.measurements, taken.map(function (d, i) { return dimRow(d, i, false); }), { add: card.iconBtn('trash', T.clearAll, page.measure.clear) }));
      out.push(card.section(T.units, [row(T.unit, choice(T.unit, lengths.unit || '', [['', T.unitDefault], ['mm', 'mm'], ['cm', 'cm'], ['m', 'm'], ['in', 'in'], ['ft', 'ft']], function (u) { page.measure.setLengths(u, lengths.digits == null ? 1 : lengths.digits); }), 'unit'),
        lengths.unit ? row(T.digits, choice(T.digits, lengths.digits == null ? 1 : lengths.digits, [0, 1, 2, 3, 4].map(function (d) { return [d, String(d)]; }), function (d) { page.measure.setLengths(lengths.unit, d); }), 'digits') : null].filter(Boolean)));
      return out;
    }
    function viewRow(v, i, views, asked) {
      var name = String(v.name || v.id || T.viewN(i + 1)), canEdit = page.editable() && typeof v.id === 'string', change = function (fn) { page.editAside(function () { fn(page.model().views); }); };
      var move = function (way) { if (views[i + way]) change(function (list) { var a = list.indexOf(v), b = list.indexOf(views[i + way]); list[a] = views[i + way]; list[b] = v; }); };
      if (renaming && renaming === v.id) {
        var input = h('input', { type: 'text', 'class': 'md-vname', value: name, 'aria-label': T.rename, 'data-k': 'view-' + i, spellcheck: 'false' });
        input.giveTyped = function () { var typed = input.value.trim().slice(0, 80); if (typed && typed !== name) change(function () { v.name = typed; }); };
        var done = function (keep) { if (!renaming) return; renaming = null; if (keep) input.giveTyped(); input.defaultValue = input.value; drawNow(); focusKey('view-' + i); };
        input.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); done(true); } if (e.key === 'Escape') { e.preventDefault(); done(false); } });
        input.addEventListener('blur', function () { done(true); });
        setTimeout(function () { input.focus(); input.select(); }, 0);
        return h('div', { 'class': 'md-grow' }, [input]);
      }
      var open = h('button', { type: 'button', 'class': 'md-gname', text: name, title: name, 'data-k': 'view-' + i, disabled: !page.glOK(), onclick: function () { page.applyView(v, true); } });
      open.addEventListener('keydown', function (e) {
        var way = e.altKey && { ArrowUp: -1, ArrowDown: 1 }[e.key];
        if (e.key === 'F2' && canEdit) { e.preventDefault(); renaming = v.id; draw(); }
        if (!way || !canEdit || !views[i + way]) return;
        e.preventDefault(); e.stopPropagation(); move(way); drawNow(); focusKey('view-' + (i + way));
      });
      return h('div', { 'class': 'md-grow' }, [open, asked === v.id ? h('span', { 'class': 'md-okind', text: T.opensFirst }) : null, moreButton(T.more + ': ' + name, function () {
        return !canEdit ? [{ label: T.openView, onClick: function () { page.applyView(v, true); } }] : [{ label: T.updateView, onClick: function () { page.updateView(v.id); } }, { icon: 'pencil', label: T.rename, keys: 'F2', onClick: function () { renaming = v.id; draw(); } },
          { icon: 'sortAsc', label: T.moveUp, keys: 'Alt+\u2191', disabled: i === 0, onClick: function () { move(-1); } }, { icon: 'sortDesc', label: T.moveDown, keys: 'Alt+\u2193', disabled: i === views.length - 1, onClick: function () { move(1); } },
          { label: T.openFirst, on: asked === v.id, onClick: function () { page.editAside(function (model) { if (asked === v.id) delete model.show; else model.show = v.id; }); } }, { sep: true },
          { icon: 'trash', label: T.removeView, onClick: function () { page.removeView(v); } }];
      })]);
    }
    function dimRow(d, i, kept) {
      var icon = d.kind === 'angle' ? 'caretRight' : d.kind === 'area' ? 'frame' : 'md-dims';
      var more = moreButton(T.more + ': ' + d.text, function () {
        return kept ? [{ icon: 'pencil', label: T.editDim, disabled: !page.editable(), onClick: function () { page.measure.editDim(i, more); } }, { icon: 'trash', label: T.removeDim, disabled: !page.editable(), onClick: function () { page.measure.removeDim(i); } }]
          : [{ icon: 'md-dims', label: T.keepDim, disabled: !page.editable(), onClick: function () { page.measure.keepAsDimension(i); } }, { icon: 'trash', label: T.removeDim, onClick: function () { page.measure.remove(i); } }];
      });
      return h('div', { 'class': 'md-grow', 'data-k': (kept ? 'dim-' : 'taken-') + i }, [h('span', { 'class': 'dc-lead', html: kit.icon(icon) }), h('button', { type: 'button', 'class': 'md-gname', text: d.text, disabled: !d.points, onclick: function () { page.framePoints(d.points); } }), more]);
    }

    /** What gives the model the words typed in `field` (giveTyped): the field itself, or its twin once the card was drawn round it. */
    function giverOf(field) { return kept && kept.field === field ? kept.twin : field; }

    return { draw: draw, show: show, giverOf: giverOf, card: card, drafts: function (was) { if (was) drafts = was; return keptDrafts(); }, tab: function (next) { if (next !== undefined) tab = TABS.indexOf(next) >= 0 ? next : 'props'; return tab; } };
  };
})();
