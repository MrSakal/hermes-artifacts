/* hermes-artifacts: the 3D page's tree: the parts, their groups and the named elements inside file parts, searched by name, kind,
   layer or a property of the file. Only the rows in sight are elements of the page: a model of thousands redraws at every edit.
   Keys on a row: up and down, right and left unfold and fold, Enter selects (Ctrl or Shift adds), the menu key its menu.
   Classic script: window.modelTree(page) -> {el, draw, search}. page: what model.js hands over. */
(function () {
  'use strict';
  var ROW_STEP = 29, ROWS_AROUND = 15; // a row and its gap (model.css); rows drawn past the edge of the view

  window.modelTree = function (page) {
    var kit = window.kit, h = kit.h, T = page.T, rows = [], from = -1, query = '', active = null;
    var said = h('div', { 'class': 'md-found', role: 'status', hidden: true }), tree = h('div', { 'class': 'md-tree', role: 'tree', 'aria-label': T.parts, 'aria-multiselectable': 'true' });
    var scroller = h('div', { 'class': 'md-treebox' }, [tree]);
    var field = h('input', { type: 'search', 'class': 'md-find', placeholder: T.find, 'aria-label': T.find, spellcheck: 'false' });
    var el = h('div', { 'class': 'md-treepart' }, [h('div', { 'class': 'dc-field md-findbox' }, [h('span', { 'class': 'dc-lead', html: kit.icon('search') }), field]), said, scroller]);

    function button(cls, icon, name, act) {
      return h('button', { type: 'button', 'class': cls, tabindex: '-1', title: name, 'aria-label': name, html: icon ? kit.icon(icon) : '', onclick: function (e) { e.stopPropagation(); act(); } });
    }
    /** One line. o: {id, name, kind, depth, folds (it holds others), open, fold(open), hidden, faint, bad}. */
    function rowEl(o) {
      var picked = page.sel().indexOf(o.id) >= 0;
      return h('div', { role: 'treeitem', tabindex: o.id === active ? '0' : '-1', 'class': 'md-orow' + (picked ? ' is-on' : '') + (o.hidden || o.faint ? ' is-off' : ''), 'aria-level': String(o.depth + 1),
        'aria-selected': String(picked), 'aria-expanded': o.folds ? String(o.open) : null, style: 'padding-left:' + (4 + o.depth * 14) + 'px', 'data-id': o.id },
        [o.folds ? button('md-ocaret', o.open ? 'caretDown' : 'caretRight', o.open ? T.fold : T.unfold, function () { o.fold(!o.open); draw(); }) : h('span', { 'class': 'md-ocaret' }),
          h('b', { text: o.name, title: o.name }), h('span', { 'class': 'md-okind', text: o.kind }), o.bad ? h('span', { 'class': 'md-obad', role: 'img', 'aria-label': T.problems, title: T.problems }) : null,
          button('md-oeye' + (o.hidden ? ' is-shown' : ''), o.hidden ? 'eyeOff' : 'eye', (o.hidden ? T.show : T.hide) + ': ' + o.name, function () { page.toggleHidden([o.id]); })]);
    }
    /** The lines as they are unfolded, or every part and element that holds the words searched for. */
    function listed() {
      var out = [], words = query.toLowerCase().split(/\s+/).filter(Boolean), folded = {}, folds = page.folds(); // folded: the groups whose content is not listed
      function elementRow(record, index, depth, hidden, holds) {
        var e = record.elements[index], id = record.id + '/' + e.key;
        out.push({ id: id, name: e.name, kind: page.kindOf(e), depth: depth, folds: holds, open: !!folds.opened[id], hidden: hidden.has(e.key) || page.isAside(id), faint: page.isFaint(id), fold: function (on) { folds.opened[id] = on; } });
      }
      page.walk(page.parts(), null, function (p, list, i, parent, depth) {
        var record = page.records().get(String(p.id)), elements = record && record.elements || [], isGroup = p.kind === 'group' && Array.isArray(p.parts) && p.parts.length > 0;
        var part = { id: p.id, name: page.label(p), kind: T.kinds[p.kind] || p.kind || '', depth: depth, bad: page.badParts()[p.id], hidden: !!p.hidden || page.isAside(p.id) || page.isLayerOff(p.tag), faint: page.isFaint(p.id),
          folds: isGroup || elements.length > 0, open: isGroup ? !folds.collapsed[p.id] : !!folds.opened[p.id], fold: function (on) { if (isGroup) folds.collapsed[p.id] = !on; else folds.opened[p.id] = on; } };
        var hidden = elements.length ? new Set(page.hiddenKeys(p)) : null;
        if (words.length) {
          var text = (p.id + ' ' + part.name + ' ' + part.kind + ' ' + (p.tag || '')).toLowerCase();
          part.depth = 0; part.folds = false;
          if (words.every(function (w) { return text.indexOf(w) >= 0; })) out.push(part);
          window.modelElements.search(elements, query).forEach(function (index) { elementRow(record, index, 1, hidden, false); });
          return;
        }
        if (isGroup && (folds.collapsed[p.id] || (parent && folded[parent.id]))) folded[p.id] = true;
        if (parent && folded[parent.id]) return;
        out.push(part);
        if (!elements.length || !part.open) return;
        var holds = new Set(elements.map(function (e) { return e.parent; })), shown = [];
        elements.forEach(function (e, index) { // a parent comes before what it holds
          shown[index] = e.parent < 0 || (shown[e.parent] && !!folds.opened[p.id + '/' + elements[e.parent].key]);
          if (shown[index]) elementRow(record, index, depth + 1 + e.depth, hidden, holds.has(index));
        });
      });
      return out;
    }
    function rowOf(id) { return tree.querySelector('[data-id="' + CSS.escape(id) + '"]'); }
    function drawRows(again) {
      var first = Math.max(0, Math.floor(scroller.scrollTop / ROW_STEP) - ROWS_AROUND);
      if (!again && Math.abs(first - from) < ROWS_AROUND / 2) return;
      from = first;
      var count = Math.ceil((scroller.clientHeight || 400) / ROW_STEP) + 2 * ROWS_AROUND, had = tree.contains(document.activeElement) && document.activeElement.closest('.md-orow'), id = had && had.getAttribute('data-id');
      tree.replaceChildren.apply(tree, rows.slice(first, first + count).map(rowEl));
      tree.style.paddingTop = first * ROW_STEP + 'px';
      tree.style.paddingBottom = Math.max(0, rows.length - first - count) * ROW_STEP + 'px';
      var redrawn = id && rowOf(id);
      if (redrawn) redrawn.focus({ preventScroll: true });
    }
    function draw() {
      rows = listed();
      if (!rows.some(function (r) { return r.id === active; })) active = rows.length ? rows[0].id : null;
      said.hidden = !query.trim() && rows.length > 0;
      said.textContent = query.trim() ? T.found(rows.length) : T.empty;
      drawRows(true);
    }
    /** Brings a line into sight; focus: the keyboard goes to it. */
    function reveal(id, focus) {
      var at = rows.findIndex(function (r) { return r.id === id; });
      if (at < 0) return;
      var top = at * ROW_STEP, high = scroller.clientHeight;
      if (top < scroller.scrollTop) scroller.scrollTop = top;
      else if (top + ROW_STEP > scroller.scrollTop + high) scroller.scrollTop = top + ROW_STEP - high;
      drawRows(false);
      if (!focus) return;
      active = id;
      tree.querySelectorAll('.md-orow').forEach(function (row) { row.tabIndex = row.getAttribute('data-id') === id ? 0 : -1; });
      var row = rowOf(id);
      if (row) row.focus({ preventScroll: true });
    }
    tree.addEventListener('click', function (e) {
      var row = e.target.closest('.md-orow');
      if (!row) return;
      active = row.getAttribute('data-id');
      page.pickId(active, e.shiftKey || e.ctrlKey || e.metaKey);
    });
    tree.addEventListener('dblclick', function (e) { var row = e.target.closest('.md-orow'); if (row && !e.target.closest('button')) { page.setSel([row.getAttribute('data-id')], true); page.focusSel(); } });
    tree.addEventListener('contextmenu', function (e) {
      var row = e.target.closest('.md-orow');
      if (!row) return;
      e.preventDefault();
      page.itemMenu(row.getAttribute('data-id'), e, row);
    });
    tree.addEventListener('keydown', function (e) {
      var row = e.target.closest('.md-orow'), at = row ? rows.findIndex(function (r) { return r.id === row.getAttribute('data-id'); }) : -1, o = rows[at], to = null;
      if (!o || e.altKey) return;
      if (e.key === 'ArrowDown') to = at + 1;
      else if (e.key === 'ArrowUp') to = at - 1;
      else if (e.key === 'Home') to = 0;
      else if (e.key === 'End') to = rows.length - 1;
      else if (e.key === 'ArrowRight') { if (o.folds && !o.open) { o.fold(true); draw(); } else to = at + 1; }
      else if (e.key === 'ArrowLeft') {
        if (o.folds && o.open) { o.fold(false); draw(); }
        else for (to = at - 1; to > 0 && rows[to].depth >= o.depth; to--);
      } else if (e.key === 'Enter' || e.key === ' ') page.pickId(o.id, e.shiftKey || e.ctrlKey || e.metaKey);
      else return;
      e.preventDefault(); e.stopPropagation();
      if (to != null && rows[to]) reveal(rows[to].id, true);
    });
    field.addEventListener('input', function () { query = field.value; scroller.scrollTop = 0; draw(); page.keepSoon(); });
    field.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !field.value) { field.blur(); return; }
      e.stopPropagation();
      if (e.key === 'ArrowDown' && rows.length) { e.preventDefault(); reveal(rows[0].id, true); }
      if (e.key === 'Enter' && rows.length && query.trim()) { e.preventDefault(); page.setSel([rows[0].id], true); page.focusSel(); }
    });
    scroller.addEventListener('scroll', function () { drawRows(false); });

    return { el: el, draw: draw, query: function (kept) { if (kept) query = field.value = kept; return query; }, reveal: function (id) { reveal(id, false); }, search: function () { field.focus(); field.select(); } };
  };
})();
