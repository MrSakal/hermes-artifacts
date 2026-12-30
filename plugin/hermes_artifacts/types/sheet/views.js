/* What a person sees of a sheet: their filter and sort (for them only: a sheet's rows stay where they are), until "Set as
 * default view" keeps it for everyone who opens the sheet, Hermes included (the sheet's look.view, sheets.py _clean_view),
 * or a saved view keeps it under a name for whoever picks it (look.views, by name).
 *
 * A sheet s holds, in this page only:
 *   _flt    {column key: {vals: {shown value: 1} | null, conds: [{op, val}]}}: a row shows when, in every filtered column,
 *           its value is ticked (vals; null: all are) and meets every condition (PURE.test),
 *   _sort   [{ck: column key, desc}], first the one that counts most,
 *   _mine   the two are this person's own, not those of the saved or the default view shown,
 *   _view   the name of the saved view this person looks at (null: the default view),
 *   _hid    the rows not shown (Uint8Array by row, or null), _hidC the hidden columns ({column: 1} or null),
 *   _order  the rows of the data in the order shown (null: as they are),
 *   _fact   {column: 1}: filtered or sorted, for the header; _fn {n, m}: rows shown, rows there are.
 * window.sheetViews(app) -> {hdrRow, shown, dataEnd, refit, openFilter, columnOf, filterHere, sortBy, showOnly, sync, left, right} */
window.sheetViews = function (app) {
  "use strict";
  var kit = window.kit, h = kit.h, T = app.T, key = app.key, S = app.S, PURE = app.PURE, colName = app.colName, valueOf = app.valueOf, display = app.display, fill = app.fill;
  var W = app.words({
    en: { views: "Views", yourView: "Your view", closeView: "Leave this view", reset: "Reset", setDefault: "Set as default view", saveView: "Save view", newView: "New view…", viewName: "Name of the view", viewN: "View {n}", renameView: "Rename view…", deleteView: "Delete view", viewTaken: "This sheet already has a view with that name", viewMany: "A sheet holds 30 saved views", which: "Which rows to show", sortSmall: "Sort by {c}: smallest first",
      sortLarge: "Sort by {c}: largest first", byColumn: "Filter by column", back: "All columns", forYou: "for you only", values: "Values", defaultSet: "Everyone who opens this sheet now sees this view",
      noMerged: "Unmerge the merged cells in the data to sort it", noData: "There is no data to filter" },
    hu: { views: "Nézetek", yourView: "Saját nézet", closeView: "Kilépés ebből a nézetből", reset: "Visszaállítás", setDefault: "Beállítás alapnézetnek", saveView: "Nézet mentése", newView: "Új nézet…", viewName: "A nézet neve", viewN: "{n}. nézet", renameView: "Nézet átnevezése…", deleteView: "Nézet törlése", viewTaken: "Ezen a munkalapon már van ilyen nevű nézet", viewMany: "Egy munkalapon 30 mentett nézet fér el", which: "Mely sorok látszódjanak", sortSmall: "Rendezés: {c}, legkisebb elöl",
      sortLarge: "Rendezés: {c}, legnagyobb elöl", byColumn: "Szűrés oszlop szerint", back: "Minden oszlop", forYou: "csak neked", values: "Értékek", defaultSet: "Mostantól mindenki ezt a nézetet látja, aki megnyitja a munkalapot",
      noMerged: "A rendezéshez szüntesd meg az adatok egyesített celláit", noData: "Nincs szűrhető adat" }
  });

  /** The header row: the sheet's table's, else the last frozen row, else row 1 once a filter or a sort was asked for (_fon); -1: none. */
  function hdrRow(s) { var t = app.tables.first(s); return t ? t.R.r1 : s.freeze.rows >= 1 ? Math.min(s.freeze.rows, 50) - 1 : s._fon ? 0 : -1; }
  function shown(s, r, c) { var k = key(r, c); return display(s, k, valueOf(s, k)); }
  /** Where the data under the header ends, and c1, its first column: the sheet's table, else all that holds a value (used()
   *  also counts the charts). */
  function dataEnd(s) {
    var end = { r: -1, c: -1, c1: 0 }, t = app.tables.first(s);
    if (t) return { r: t.total ? t.R.r2 - 1 : t.R.r2, c: t.R.c2, c1: t.R.c1 };
    app.pivots(s).forEach(function (a) { var x = app.pivotAt(s, a.r, a.c); if (x) { end.r = Math.max(end.r, x.r + x.h - 1); end.c = Math.max(end.c, x.c + x.w - 1); } });
    for (var k in s.cells) { var p = app.parseKey(k); if (p) { if (p.r > end.r) end.r = p.r; if (p.c > end.c) end.c = p.c; } }
    return end;
  }
  /** {column key: column}: a column is known by its header's text, so its filter follows it when columns move; by its place
   *  when the header is empty or used twice. */
  function columns(s, hr, end) {
    var times = Object.create(null), out = Object.create(null), c, text;
    for (c = end.c1; c <= end.c; c++) { text = shown(s, hr, c); times[text] = (times[text] || 0) + 1; }
    for (c = end.c1; c <= end.c; c++) { text = shown(s, hr, c); out[text && times[text] === 1 ? "t" + text : "#" + c] = c; }
    return out;
  }
  function keyOf(s, c) { var cols = columns(s, hdrRow(s), dataEnd(s)); for (var ck in cols) if (cols[ck] === c) return ck; return null; }
  /** A column's filter as a test of a row; null when it lets every row through. */
  function colTest(s, c, f, hr, end) {
    var conds = (f.conds || []).filter(PURE.active).map(PURE.prep), vals = f.vals, dup = null;
    if (!vals && !conds.length) return null;
    if (conds.some(function (p) { return p.op === "dup"; })) {
      dup = Object.create(null);
      for (var r0 = hr + 1; r0 <= end.r; r0++) { var t0 = shown(s, r0, c); if (t0) dup[t0] = (dup[t0] || 0) + 1; }
    }
    return function (r) {
      var k = key(r, c), v = valueOf(s, k), t = display(s, k, v);
      if (vals && !vals[t]) return false;
      for (var i = 0; i < conds.length; i++) if (!PURE.test(conds[i], { t: t, v: v, dup: !!dup && dup[t] > 1 })) return false;
      return true;
    };
  }
  // numbers and dates, then text, then true/false, then errors; empty cells last whatever the direction
  function rank(v) { return v === null || v === undefined || v === "" ? 9 : typeof v === "number" || app.isDate(v) ? 0 : typeof v === "string" ? 1 : typeof v === "boolean" ? 2 : 3; }
  var collator = new Intl.Collator(app.L, { numeric: true, sensitivity: "base" });
  function compare(a, b, desc) {
    var ra = rank(a), rb = rank(b), d;
    if (ra === 9 || rb === 9) return ra === rb ? 0 : ra === 9 ? 1 : -1;
    if (ra !== rb) d = ra - rb;
    else if (ra === 1) d = collator.compare(a, b);
    else { a = app.isDate(a) ? app.cfNum(a) : a && a.error || a; b = app.isDate(b) ? app.cfNum(b) : b && b.error || b; d = a < b ? -1 : a > b ? 1 : 0; }
    return desc ? -d : d;
  }
  function orderOf(s, keys, hr, end) {
    var rows = [], out = new Int32Array(end.r + 1), r;
    for (r = hr + 1; r <= end.r; r++) rows.push({ r: r, v: keys.map(function (x) { return valueOf(s, key(r, x.c)); }) });
    rows.sort(function (a, b) {
      for (var i = 0; i < keys.length; i++) { var d = compare(a.v[i], b.v[i], keys[i].desc); if (d) return d; }
      return a.r - b.r;
    });
    for (r = 0; r <= hr; r++) out[r] = r;
    rows.forEach(function (x, i) { out[hr + 1 + i] = x.r; });
    return out;
  }
  function mergedData(s, hr) { return (s.merges || []).some(function (m) { var R = app.parseRange(m); return R && R.r2 > hr && R.r1 !== R.r2; }); }
  function saved(s) { return s.look.views || {}; }
  /** The saved view this person picked, else the sheet's default one, as this page's filter and sort. */
  function takeView(s) {
    var view = s._view ? saved(s)[s._view] : s.look.view;
    s._flt = s._sort = null;
    if (!view) return;
    s._fon = true;
    var hr = hdrRow(s), cols = columns(s, hr, dataEnd(s)), names = {};
    for (var ck in cols) names[cols[ck]] = ck;
    (view.filter || []).forEach(function (f) {
      var name = names[app.colIdx(f.col)], vals = null;
      if (!name) return;
      if (f.values) { vals = Object.create(null); f.values.forEach(function (v) { vals[v] = 1; }); }
      (s._flt = s._flt || Object.create(null))[name] = { vals: vals, conds: (f.conds || []).slice() };
    });
    (view.sort || []).forEach(function (x) { var name = names[app.colIdx(x.col)]; if (name) (s._sort = s._sort || []).push({ ck: name, desc: !!x.desc }); });
  }
  /** What the sheet shows, worked out again from what it holds now (it was read anew, its look or this view changed). */
  function refit(s) {
    s._hid = s._hidC = s._fact = s._fn = s._order = null;
    var hidden = s.look.hidden || {}, frozen = s.freeze.rows || 0, rows = null, r, c;
    (hidden.cols || []).forEach(function (x) { var b = app.moves.band(x, false); s._hidC = s._hidC || {}; for (c = b[0]; c <= b[1]; c++) s._hidC[c] = 1; });
    (hidden.rows || []).forEach(function (x) { var b = app.moves.band(x, true); rows = rows || new Uint8Array(app.MAXR); for (r = Math.max(frozen, b[0]); r <= b[1]; r++) rows[r] = 1; });
    app.lines.closed(s, false).forEach(function (g) { s._hidC = s._hidC || {}; for (c = g.a; c <= g.b; c++) s._hidC[c] = 1; });
    app.lines.closed(s, true).forEach(function (g) { rows = rows || new Uint8Array(app.MAXR); for (r = Math.max(frozen, g.a); r <= g.b; r++) rows[r] = 1; });
    s._hid = rows;
    if (s._view && !saved(s)[s._view]) s._view = null;  // deleted, or renamed by someone else
    if (!s._mine) takeView(s);
    var hr = hdrRow(s);
    if (!s._flt && !s._sort || hr < 0) return leaveHidden(s);
    var end = dataEnd(s), cols = columns(s, hr, end), tests = [], marks = {}, gone = 0;
    for (var ck in s._flt || {}) {
      if (cols[ck] === undefined) { delete s._flt[ck]; continue; }
      var test = colTest(s, cols[ck], s._flt[ck], hr, end);
      if (test) { tests.push(test); marks[cols[ck]] = 1; } else if (!s._flt[ck].conds.length) delete s._flt[ck];  // a condition still being typed stays
    }
    if (s._flt && !Object.keys(s._flt).length) s._flt = null;
    var keys = (s._sort || []).filter(function (x) { return cols[x.ck] !== undefined; }).map(function (x) { marks[cols[x.ck]] = 1; return { c: cols[x.ck], desc: x.desc }; });
    if (tests.length) {
      rows = rows || new Uint8Array(app.MAXR);
      for (r = hr + 1; r <= end.r; r++) if (!tests.every(function (t) { return t(r); })) { rows[r] = 1; gone++; }
      s._hid = rows; s._fn = { n: end.r - hr - gone, m: end.r - hr };
    }
    if (keys.length && end.r > hr + 1 && !mergedData(s, hr)) s._order = orderOf(s, keys, hr, end);
    if (tests.length || keys.length) s._fact = marks;
    leaveHidden(s);
  }
  /** The selection moves off rows that went out of sight. */
  function leaveHidden(s) { if (s === S() && s._hid) app.leaveHidden(); }
  /** This person's filter or sort changed. */
  function mine(s) { s._mine = !!(s._flt || s._sort || s._view || s.look.view); show(s); }
  function show(s) {
    refit(s);
    if (s !== S()) return;
    app.layoutChanged();
    app.sendView();
  }
  function reset() { var s = S(); s._mine = false; s._flt = s._sort = null; s._fon = false; show(s); app.grid.focus(); }
  function openView(name) { S()._view = name; reset(); }
  /** What this person sees as a view to keep: {filter, sort}. */
  function viewNow(s) {
    var cols = columns(s, hdrRow(s), dataEnd(s)), view = { filter: [], sort: [] }, ck;
    for (ck in s._flt || {}) {
      var f = s._flt[ck], one = { col: colName(cols[ck]) }, conds = f.conds.filter(PURE.active);
      if (f.vals) one.values = Object.keys(f.vals);
      if (conds.length) one.conds = conds;
      if (f.vals || conds.length) view.filter.push(one);
    }
    (s._sort || []).forEach(function (x) { if (cols[x.ck] !== undefined) view.sort.push({ col: colName(cols[x.ck]), desc: x.desc }); });
    ["filter", "sort"].forEach(function (part) { if (!view[part].length) delete view[part]; });
    return view;
  }
  function setDefault() {
    var s = S(), view = viewNow(s);
    s._mine = false; s._view = null;
    app.setLook({ view: Object.keys(view).length ? view : null });
    kit.toast(W.defaultSet, 0, "success");
    app.grid.focus();
  }
  /** Keep what is seen as the saved view `name`; `was`: the name it had. */
  function saveView(name, was) {
    var s = S(), patch = {}, renamed = was && was !== name;
    patch[name] = renamed ? saved(s)[was] : viewNow(s);
    if (renamed) patch[was] = null;
    if (!app.trying) { if (!renamed) s._mine = false; s._view = name; }
    app.setLook({ views: patch });
    app.grid.focus();
  }
  function nameView(was) {
    var s = S(), names = Object.keys(saved(s)), n = names.length + 1;
    if (!was && names.length >= 30) return kit.toast(W.viewMany);
    while (names.indexOf(fill(W.viewN, { n: n })) >= 0) n++;
    app.ask(W.viewName, was || fill(W.viewN, { n: n }), 60).then(function (text) {
      var name = (text || "").trim();
      if (!name || name === was || s !== S()) return;
      if (saved(s)[name]) return kit.toast(W.viewTaken, 0, "error");
      saveView(name, was);
    });
  }
  function deleteView() { var gone = {}; gone[S()._view] = null; S()._mine = false; app.setLook({ views: gone }); app.grid.focus(); }
  /** The saved views to pick from, and what can be done with the one open. */
  function viewsMenu(anchor) {
    var s = S(), fixed = app.ro();
    kit.menu(anchor, Object.keys(saved(s)).map(function (name) { return { label: name, on: name === s._view, onClick: function () { openView(name); } }; }).concat(
      fixed ? [] : [{ sep: true }, { icon: "plus", label: W.newView, onClick: function () { nameView(null); } }],
      fixed || !s._view ? [] : [{ sep: true }, { icon: "pencil", label: W.renameView, onClick: function () { nameView(s._view); } }, { label: W.setDefault, onClick: setDefault },
        { icon: "trash", label: W.deleteView, onClick: deleteView }]));
  }
  function ready() {
    app.commitIfEditing();
    var s = S(), end = dataEnd(s);
    if (app.preview) return null;
    if (hdrRow(s) < 0) s._fon = true;
    if (end.r <= hdrRow(s)) { kit.toast(W.noData); return null; }
    return s;
  }
  /** keys: [{c, desc}], for this person only. */
  function sortBy(keys) {
    var s = ready();
    if (!s) return;
    if (mergedData(s, hdrRow(s))) return kit.toast(W.noMerged);
    s._sort = keys.length ? keys.map(function (x) { return { ck: keyOf(s, x.c), desc: !!x.desc }; }) : null;
    mine(s);
  }
  function columnHere(s) { return Math.max(dataEnd(s).c1, Math.min(app.sc, dataEnd(s).c)); }
  /** Show only (or leave out) the rows with what the active cell shows. */
  function showOnly(leaveOut) {
    var s = ready();
    if (!s) return;
    var c = columnHere(s), text = shown(s, app.sr, c);
    s._flt = s._flt || Object.create(null);
    s._flt[keyOf(s, c)] = { vals: null, conds: [text === "" ? { op: leaveOut ? "nblank" : "blank", val: "" } : { op: leaveOut ? "isnt" : "is", val: text }] };
    mine(s);
  }

  // ---- the popover: the columns, then one column's page. Every change shows at once.
  var OPS = { text: ["has", "hasnt", "is", "isnt", "starts", "ends", "blank", "nblank", "dup", "err"],
    num: ["gt", "ge", "lt", "le", "is", "isnt", "blank", "nblank", "dup", "err", "has", "hasnt", "starts", "ends"],
    date: ["after", "before", "is", "isnt", "blank", "nblank", "dup", "err"],
    dd: ["is", "isnt", "blank", "nblank", "has", "hasnt", "starts", "ends", "dup", "err"],
    check: ["true", "false"] };
  function button(cls, kids, run) { var b = h("button", { type: "button", "class": cls }, kids); b.addEventListener("click", run); return b; }
  function row(icon, text, run, note) { return button("sh-flt-q", [h("i", { "class": "sh-flt-i", html: icon ? kit.icon(icon) : "" }), h("span", { text: text }), note ? h("small", { text: note }) : null], run); }
  function place(el, r, c) {
    if (!el.parentNode) return;
    var b = app.cellBox(r, c), view = app.vp.getBoundingClientRect();
    el.style.left = Math.max(8, Math.min(view.left + Math.max(0, b.x), innerWidth - el.offsetWidth - 8)) + "px";
    el.style.top = Math.max(8, Math.min(view.top + Math.max(0, b.y) + b.h + 2, innerHeight - el.offsetHeight - 8)) + "px";
  }
  function filterHere() { var s = ready(); if (s) filterList(); }
  /** The first page: sort by the active cell's column, or pick a column to filter. */
  function filterList() {
    var s = ready();
    if (!s) return;
    var hr = hdrRow(s), end = dataEnd(s), c = columnHere(s), name = shown(s, hr, c) || colName(c), search = h("input", { type: "search", placeholder: W.which, "aria-label": W.which });
    var list = h("div", { "class": "sh-flt-list" }), sorts = h("div", { "class": "sh-flt-quick" }, [
      row("sortAsc", fill(W.sortSmall, { c: name }), function () { app.closePop(); sortBy([{ c: c, desc: false }]); app.grid.focus(); }),
      row("sortDesc", fill(W.sortLarge, { c: name }), function () { app.closePop(); sortBy([{ c: c, desc: true }]); app.grid.focus(); }),
      row("sh-sort", T.sortCustom, function () { app.closePop(); app.openSort(); })]);
    function draw() {
      var q = search.value.trim().toLowerCase(), kids = [];
      for (var i = 0; i <= end.c; i++) {
        var text = shown(s, hr, i) || colName(i);
        if (!q || text.toLowerCase().indexOf(q) >= 0) kids.push(row(s._fact && s._fact[i] ? "sh-filter" : "", text, openFilter.bind(null, i), colName(i)));
      }
      list.replaceChildren.apply(list, kids);
      sorts.hidden = !!q;
    }
    search.addEventListener("input", draw);
    search.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); var first = list.querySelector("button"); if (first) first.click(); } });
    draw();
    var el = h("div", { "class": "sh-pop sh-flt", role: "dialog", "aria-label": T.filter }, [search, sorts, h("div", { "class": "sh-flt-h", text: W.byColumn }), list]);
    app.openPop(el, null);
    place(el, app.sr, app.sc);
    search.focus();
  }
  function openFilter(c) {
    var s = ready();
    if (!s) return;
    var hr = hdrRow(s), end = dataEnd(s);
    if (c > end.c) return;
    var cols = columns(s, hr, end), ck = null, k, others = [];
    for (k in cols) if (cols[k] === c) ck = k;
    for (k in s._flt || {}) if (k !== ck && cols[k] !== undefined) { var other = colTest(s, cols[k], s._flt[k], hr, end); if (other) others.push(other); }
    // the column's values in the rows the other columns' filters let through (blanks last), and what kind it is
    var count = Object.create(null), vals = [], nNum = 0, nDate = 0, nAny = 0, nTrue = 0, passN = 0, opts = null, isCheck = false;
    for (var r = hr + 1; r <= end.r; r++) {
      var k2 = key(r, c), fm = s.fmt[k2], v = valueOf(s, k2), d = display(s, k2, v), pass = true;
      if (fm && fm.options && !opts) opts = fm.options;
      if (fm && fm.check) isCheck = true;
      if (d && !app.isErr(v)) { nAny++; if (typeof v === "number") nNum++; else if (app.isDate(v)) nDate++; }  // the kind: from every row
      for (var i = 0; i < others.length && pass; i++) pass = others[i](r);
      if (!pass) continue;
      if (!count[d]) { count[d] = 0; vals.push(d); }
      count[d]++; passN++;
      if (v === true) nTrue++;
    }
    var kind = isCheck ? "check" : opts ? "dd" : nAny && nDate * 2 > nAny ? "date" : nAny && nNum * 2 > nAny ? "num" : "text";
    vals.sort(function (a, b) { return a === "" ? 1 : b === "" ? -1 : collator.compare(a, b); });
    var had = s._flt && s._flt[ck], ticked = Object.create(null), conds = had ? had.conds.map(function (x) { return { op: x.op, val: x.val }; }) : [];
    vals.forEach(function (x) { if (!had || !had.vals || had.vals[x]) ticked[x] = 1; });
    var name = shown(s, hr, c) || colName(c), listId = "sh-flt-dl";
    var search = h("input", { type: "search", placeholder: T.fltSearch, "aria-label": T.fltSearch }), all = h("input", { type: "checkbox" }), listEl = h("div", { "class": "sh-flt-list" });
    var condsEl = h("div", { "class": "sh-flt-conds" }), valsHead = h("div", { "class": "sh-flt-h" });
    var addBtn = button("sh-flt-add", null, function () {
      conds.push({ op: OPS[kind][0], val: "" });
      commit(); drawConds(); sync();
      var last = condsEl.lastChild, field = last.querySelector("input");
      (field && !field.hidden ? field : last.querySelector("select")).focus();
    });
    addBtn.innerHTML = app.plusLabel(T.fltAddCond);
    var back = button("kit-btn", null, function () { filterList(); });
    back.innerHTML = kit.icon("prev"); back.title = W.back; back.setAttribute("aria-label", W.back);
    function sorts(desc) { app.closePop(); sortBy([{ c: c, desc: desc }]); app.grid.focus(); }
    var number = kind === "num" || kind === "date";
    var el = h("div", { "class": "sh-pop sh-flt", role: "dialog", "aria-label": T.filter + ": " + name }, [
      h("div", { "class": "sh-flt-top" }, [back, h("b", { text: name }), h("small", { text: W.forYou })]), search,
      h("div", { "class": "sh-flt-quick" }, [row("sortAsc", number ? T.sortAscN : T.sortAsc, sorts.bind(null, false)), row("sortDesc", number ? T.sortDescN : T.sortDesc, sorts.bind(null, true))]),
      h("div", { "class": "sh-flt-h", text: T.filter }), condsEl, addBtn]);
    if (opts) el.appendChild(h("datalist", { id: listId }, opts.map(function (o) { return h("option", { value: o }); })));
    // quick picks for a dropdown or a checkbox column: one click sets the column's one condition
    var quick = [];
    if (kind === "check") quick = [[T.fo_true, "true", "", nTrue], [T.fo_false, "false", "", passN - nTrue]];
    else if (kind === "dd") {
      var top = opts.filter(function (o) { return count[o] > 0; }).sort(function (a, b) { return count[b] - count[a]; }).slice(0, 3);
      top.forEach(function (o) { quick.push([o, "is", o, count[o]]); });
      top.slice(0, 2).forEach(function (o) { quick.push([fill(T.fltNot, { v: o }), "isnt", o, passN - count[o]]); });
    }
    quick = quick.filter(function (q) { return q[3] > 0; });
    if (quick.length) el.append(h("div", { "class": "sh-flt-h", text: T.fltSuggest }), h("div", { "class": "sh-flt-quick" }, quick.map(function (q) {
      return row("", q[0], function () { conds = [{ op: q[1], val: q[2] }]; vals.forEach(function (x) { ticked[x] = 1; }); commit(); drawConds(); draw(); sync(); }, q[3] === 1 ? T.fltRow1 : fill(T.fltNRows, { n: q[3] }));
    })));
    el.append(valsHead, h("label", { "class": "sh-flt-all" }, [all, h("span", { text: T.fltAll })]), listEl);
    function matches() { var q = search.value.trim().toLowerCase(); return q ? vals.filter(function (x) { return (x || T.fltBlank).toLowerCase().indexOf(q) >= 0; }) : vals; }
    function drawConds() {
      condsEl.replaceChildren.apply(condsEl, conds.map(function (cd, i) {
        var list = OPS[kind].indexOf(cd.op) < 0 ? [cd.op].concat(OPS[kind]) : OPS[kind];
        var opSel = h("select", { "class": "kit-select", "aria-label": T.fltCond }, list.map(function (o) { return h("option", { value: o, text: T["fo_" + o] || o }); }));
        opSel.value = cd.op;
        var field = h("input", { type: kind === "date" ? "date" : "text", "aria-label": T.fltValue, placeholder: T.fltValue, list: opts ? listId : null, inputmode: kind === "num" ? "decimal" : null });
        field.value = cd.val || "";
        field.hidden = !PURE.needsVal(cd.op);
        opSel.addEventListener("change", function () { cd.op = opSel.value; field.hidden = !PURE.needsVal(cd.op); commit(); sync(); if (!field.hidden && !field.value) field.focus(); });
        field.addEventListener("input", function () { cd.val = field.value; commit(); sync(); });
        field.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); app.closePop(); app.grid.focus(); } });
        var drop = button("sh-chip-x", null, function () { conds.splice(i, 1); commit(); drawConds(); sync(); (condsEl.querySelector("select") || addBtn).focus(); });
        drop.innerHTML = kit.icon("close"); drop.title = T.fltDrop; drop.setAttribute("aria-label", T.fltDrop);
        return h("div", { "class": "sh-flt-cond" }, [opSel, field, drop]);
      }));
      place(el, hr, c);
    }
    function draw() {
      var m = matches(), kids = m.slice(0, 300).map(function (x) {
        var box = h("input", { type: "checkbox" });
        box.checked = !!ticked[x];
        box.addEventListener("change", function () { if (box.checked) ticked[x] = 1; else delete ticked[x]; commit(); sync(); });
        return h("label", { title: x || T.fltBlank }, [box, h("span", { "class": x ? null : "sh-muted", text: x || T.fltBlank }), h("small", { text: String(count[x]) })]);
      });
      if (m.length > 300) kids.push(h("div", { "class": "sh-muted sh-flt-more", text: fill(T.fltMore, { n: m.length - 300 }) }));
      listEl.replaceChildren.apply(listEl, kids);
    }
    function sync() {
      var m = matches(), on = m.filter(function (x) { return ticked[x]; }).length;
      all.checked = on === m.length && m.length > 0; all.indeterminate = on > 0 && on < m.length;
      valsHead.textContent = W.values + (s._fn ? " — " + fill(T.fltRows, s._fn) : "");
    }
    /** All ticked and no condition: no filter on this column. */
    function commit() {
      var f = s._flt || Object.create(null), keep = null, n = vals.filter(function (x) { return ticked[x]; }).length;
      if (n !== vals.length) { keep = Object.create(null); vals.forEach(function (x) { if (ticked[x]) keep[x] = 1; }); }
      if (!keep && !conds.length) delete f[ck]; else f[ck] = { vals: keep, conds: conds.map(function (x) { return { op: x.op, val: x.val }; }) };
      s._flt = Object.keys(f).length ? f : null;
      mine(s);
    }
    all.addEventListener("change", function () { var to = all.checked; matches().forEach(function (x) { if (to) ticked[x] = 1; else delete ticked[x]; }); commit(); draw(); sync(); });
    search.addEventListener("input", function () { draw(); sync(); });
    search.addEventListener("keydown", function (e) {  // Enter: keep just what the search found
      if (e.key !== "Enter") return;
      e.preventDefault();
      var m = matches();
      if (search.value.trim() && m.length) { ticked = Object.create(null); m.forEach(function (x) { ticked[x] = 1; }); commit(); }
      app.closePop(); app.grid.focus();
    });
    draw(); sync();
    app.openPop(el, null);
    drawConds();
    search.focus();
  }

  // ---- the formula row's ends: the views button or, with a view open, its chip; Reset and Save view (one's own: Set as default view)
  function openMenu(e, b) { app.commitIfEditing(); viewsMenu(b); }
  var viewBtn = app.barBtn(W.views, kit.icon("layers"), openMenu, "sh-viewbtn");
  var chipBtn = app.barBtn(W.views, "<span></span>" + kit.icon("caretDown", "sh-caret"), openMenu, "sh-viewname"), chipName = chipBtn.firstChild;
  viewBtn.setAttribute("aria-haspopup", "menu"); chipBtn.setAttribute("aria-haspopup", "menu");
  var chip = h("span", { "class": "sh-myview", hidden: true }, [chipBtn, app.barBtn(W.closeView, kit.icon("close"), function () { openView(null); })]);
  var resetBtn = button("sh-b sh-viewact", null, reset), keepBtn = button("sh-b sh-viewact", null, function () { var name = S()._view; if (name) saveView(name); else setDefault(); });
  resetBtn.textContent = W.reset;
  resetBtn.hidden = keepBtn.hidden = true;
  function sync() {
    var s = S(), changed = !!s._mine && !app.preview, open = (changed || !!s._view) && !app.preview, name = s._view || W.yourView, keep = s._view ? W.saveView : W.setDefault;
    chip.hidden = !open; viewBtn.hidden = open || !!app.preview || app.ro() && !s.look.views;
    resetBtn.hidden = !changed; keepBtn.hidden = !changed || app.ro();
    if (chipName.textContent !== name) { chipName.textContent = name; chipBtn.title = W.views + ": " + name; chipBtn.setAttribute("aria-label", chipBtn.title); }
    if (keepBtn.textContent !== keep) keepBtn.textContent = keep;
  }

  // ---- the two small buttons beside the data the active cell is in: filter by the header, a chart by the row. They lie
  // in the pane's own layer, so scrolling moves them with the cells and costs nothing.
  function besideBtn(icon, label, run) {
    var b = h("button", { type: "button", "class": "sh-beside", tabindex: "-1", title: label, "aria-label": label, html: kit.icon(icon), hidden: true });
    b.addEventListener("mousedown", function (e) { e.preventDefault(); e.stopPropagation(); });  // no cell under it is picked
    b.addEventListener("click", function () { run(b); });
    return b;
  }
  var filterChip = besideBtn("sh-filter", T.filter, filterHere), chartChip = besideBtn("sh-chart", T.chart, function (b) { app.commitIfEditing(); kit.menu(b, app.tools.items.chart()); });
  /** Beside the header's last column in a row; not over a cell with something in it, nor over a chart's place. */
  function putChip(b, s, r, c, on) {
    on = on && s.cells[key(r, c)] === undefined;
    b.hidden = !on;
    if (!on) return;
    var into = app.paneFor(r, c).ov.beside;
    b.style.left = app.colX[c] + 5 + "px"; b.style.top = app.rowY(r) + 3 + "px";
    if (b.parentNode !== into) into.appendChild(b);
  }
  function beside() {
    var s = S(), hr = hdrRow(s), c = app.sc, on = !app.preview && hr >= 0 && app.sr >= hr && app.selMode === "cells" && !!shown(s, hr, c) && !!shown(s, app.sr, c);
    while (on && c + 1 < app.nCols && shown(s, hr, c + 1)) c++;
    on = on && c + 1 < app.nCols;
    putChip(filterChip, s, hr, c + 1, on);
    putChip(chartChip, s, app.sr, c + 1, on && app.sr > hr && !app.ro());
  }
  return { beside: beside, hdrRow: hdrRow, shown: shown, dataEnd: dataEnd, refit: refit, openFilter: openFilter, columnOf: function (s, ck) { var c = columns(s, hdrRow(s), dataEnd(s))[ck]; return c === undefined ? -1 : c; }, filterHere: filterHere, sortBy: sortBy, showOnly: showOnly, sync: sync,
    left: [viewBtn, chip], right: [resetBtn, keepBtn] };
};
