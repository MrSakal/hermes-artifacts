/* Named ranges and tables (the sheet's look.names and look.tables, sheets.py _clean_named), and how tables, pivot tables and the
 * sheet's usual format (look.format) dress its cells. A table: its first row the header, with the filter; with `total` its last
 * row the totals; it takes in what is written right under or beside it. In formulas: Sales, Costs, Costs.Unit_price.
 * window.sheetTables(app) -> {range(word, whole), words(), renamed(), heads(s, r, c), dressed(s), dresser(s), num(s, k), first(s), at(s, r, c),
 *   grown(s, ops), items(), nameItems(), nameOf(s, R), boxed(text), card(), saveUsual()} */
window.sheetTables = function (app) {
  "use strict";
  var kit = window.kit, h = kit.h, S = app.S, fill = app.fill, key = app.key, parseRange = app.parseRange, rangeName = app.rangeName;
  var W = app.words({
    en: { table: "Table", total: "Total", format: "Format as table", plain: "Turn back into cells", totals: "Totals row", renameTable: "Rename table…", tableName: "The table's name in formulas", noData: "Select the table's header and data first", overlap: "There is a table here already",
      noRoom: "The row under the table is not empty", names: "Named ranges", nameThis: "Name this range", manage: "Manage named ranges", add: "Add named range", about: "Name a range to use it in formulas, like =SUM(Sales).", name: "Name", range: "Range", useSel: "Use the selection",
      save: "Save", cancel: "Cancel", remove: "Delete", bad: "A name has letters, digits and _, and is not like a cell (B2)", taken: "This name is taken in this workbook", badRange: "This is not a range of this workbook, such as Items!B2:B9", back: "All named ranges", usual: "Saved: cells without a format of their own look like this", usualGone: "Cells look as before again" },
    hu: { table: "Táblázat", total: "Összesen", format: "Formázás táblázatként", plain: "Vissza sima cellákká", totals: "Összesítő sor", renameTable: "Táblázat átnevezése…", tableName: "A táblázat neve a képletekben", noData: "Előbb jelöld ki a táblázat fejlécét és adatait", overlap: "Itt már van egy táblázat",
      noRoom: "A táblázat alatti sor nem üres", names: "Elnevezett tartományok", nameThis: "Tartomány elnevezése", manage: "Elnevezett tartományok kezelése", add: "Elnevezett tartomány hozzáadása", about: "Nevezz el egy tartományt, hogy képletben használhasd, például =SZUM(Eladás).", name: "Név", range: "Tartomány", useSel: "A kijelölés használata",
      save: "Mentés", cancel: "Mégse", remove: "Törlés", bad: "A név betűkből, számokból és _ jelből áll, és nem olyan, mint egy cella (B2)", taken: "Ez a név már foglalt ebben a munkafüzetben", badRange: "Ez nem tartomány ebben a munkafüzetben, mint például: Tételek!B2:B9", back: "Minden elnevezett tartomány", usual: "Mentve: a saját formátum nélküli cellák így néznek ki", usualGone: "A cellák újra a régi módon néznek ki" }
  });
  function inside(R, r, c) { return r >= R.r1 && r <= R.r2 && c >= R.c1 && c <= R.c2; }
  function word(text) { return String(text).replace(/[^\p{L}\p{N}_]+/gu, "_").replace(/^_+|_+$/g, ""); }  // sheets.py column_word
  /** The tables of a sheet: [{name, total, R}], kept until its look changes. */
  function tables(s) {
    var from = s.look.tables;
    if (!from) return [];
    if (!s._tables || s._tables.from !== from) { s._tables = { from: from, list: Object.keys(from).map(function (name) { return { name: name, total: !!from[name].total, R: parseRange(from[name].range) }; }) }; }
    return s._tables.list;
  }
  function at(s, r, c) { return tables(s).filter(function (t) { return inside(t.R, r, c); })[0] || null; }

  // ---- names in formulas
  var known = null;  // {name in small letters: {sheet, r1, c1, r2, c2}}; as sheets.py _names
  function renamed() { known = null; }
  function names() {
    if (known) return known;
    known = Object.create(null);
    app.calcBook().forEach(function (s) {
      var own = s.look.names || {};
      function put(name, r1, c1, r2, c2) { known[name.toLowerCase()] = { sheet: s.name, r1: r1, c1: c1, r2: r2, c2: c2, own: own[name] !== undefined }; }
      Object.keys(own).forEach(function (n) { var R = parseRange(own[n]); if (R) put(n, R.r1, R.c1, R.r2, R.c2); });
      tables(s).forEach(function (t) {
        var R = t.R, last = t.total ? R.r2 - 1 : R.r2;
        put(t.name, R.r1 + 1, R.c1, last, R.c2); put(t.name + "(", R.r1, R.c1, last, R.c2);
        for (var c = R.c2; c >= R.c1; c--) { var w = word(s.cells[key(R.r1, c)] === undefined ? "" : s.cells[key(R.r1, c)]); if (w) put(t.name + "." + w, R.r1 + 1, c, last, c); }
      });
    });
    return known;
  }
  function range(text, whole) { var all = names(), k = text.toLowerCase(); return whole && all[k + "("] || all[k] || null; }
  /** Where a table or its column is, for a file that knows neither (xlsx.js plainNames); null for a named range, which a file has too. */
  function columnPlace(text) { var at = range(text); return at && !at.own ? at : null; }
  /** The names as a formula writes them, for the list shown while one is typed. */
  function words() {
    var out = [];
    app.book.forEach(function (s) {
      out = out.concat(Object.keys(s.look.names || {}));
      tables(s).forEach(function (t) { out.push(t.name); for (var c = t.R.c1; c <= t.R.c2; c++) { var w = word(s.cells[key(t.R.r1, c)] || ""); if (w) out.push(t.name + "." + w); } });
    });
    return out;
  }
  function nameOf(s, R) { var own = s.look.names || {}, text = rangeName(R); return Object.keys(own).filter(function (n) { return own[n] === text; })[0] || null; }
  /** Whether a cell written here changes what a name stands for: a table's header. */
  function heads(s, r, c) { return tables(s).some(function (t) { return t.R.r1 === r && c >= t.R.c1 && c <= t.R.c2; }); }

  // ---- how cells are dressed
  function dressed(s) { return !!(s.look.format || s.look.tables) || app.pivots(s).length > 0; }
  /** The dress of a sheet's cells, for one drawing of them: a function (r, c, place, own format) -> {cls, css, fmt}: a table's or
   *  a pivot table's look, the sheet's usual format under the cell's own. */
  function dresser(s) {
    var usual = s.look.format, line = "var(--sh-edge)";
    function box(R, t) { return { r1: R.r1, c1: R.c1, r2: R.r2, c2: R.c2, table: !!t, total: !!t && t.total, first: app.placeOf(R.r1), last: app.placeOf(R.r2 + 1) - 1 }; }
    var boxes = tables(s).map(function (t) { return box(t.R, t); }), pivots = app.pivots(s), spilled = [];
    /** The i-th pivot table's box: worked out when a cell may lie in it. */
    function pivotBox(i) {
      if (spilled[i] === undefined) {
        var p = app.pivotAt(s, pivots[i].r, pivots[i].c);
        spilled[i] = p && Object.assign(box({ r1: p.r, c1: p.c, r2: p.r + p.h - 1, c2: p.c + p.w - 1 }), { blocked: p.blocked });
      }
      return spilled[i];
    }
    function boxOf(r, c) {
      for (var i = 0; i < boxes.length; i++) if (inside(boxes[i], r, c)) return boxes[i];
      for (i = 0; i < pivots.length; i++) {
        var b = r >= pivots[i].r && c >= pivots[i].c && pivotBox(i);
        if (b && inside(b, r, c)) return b.blocked ? null : b;
      }
      return null;
    }
    return function (r, c, place, own) {
      var b = boxOf(r, c), cls = "", css = "", edge;
      if (b) {
        if (r === b.r1) cls = " th";
        else if (b.table ? b.total && r === b.r2 : r === b.r1 + 1) cls = " tt";
        else if (b.table && (place - b.first) % 2 === 0) cls = " tb";
        edge = [];
        if (r === b.r1) edge.push("inset 0 1px 0 " + line);
        if (place === b.last) edge.push("inset 0 -1px 0 " + line);
        if (c === b.c1) edge.push("inset 1px 0 0 " + line);
        if (c === b.c2) edge.push("inset -1px 0 0 " + line);
        if (edge.length) css = "box-shadow:" + edge.join(",") + ";";
      }
      return { cls: cls, css: css, fmt: usual ? Object.assign({}, usual, own) : own };
    };
  }
  /** A cell's number format when it has none of its own: a pivot value's from its source, else the sheet's usual one. */
  function num(s, k) {
    if (app.pivots(s).length) {
      var at0 = app.parseKey(k), p = app.pivotAt(s, at0.r, at0.c), col = p && !p.blocked && at0.r > p.r && p.info.columns[at0.c - p.c], from = p && p.info && p.info.source;
      if (col && col.how === "share") return "0.0%";
      if (col && (col.how === "count" || col.how === "distinct")) return null;
      if (col && from) {
        var src = app.byName(from.sheet), f = src && src.fmt[key(from.r1 + 1, from.c1 + col.field)];
        if (f && f.num) return f.num;
        if (col.how === "average") return "#,##0.00";
      }
    }
    return s.look.format && s.look.format.num || null;
  }

  // ---- tables made, unmade, grown
  function firstTable(s) { return tables(s)[0] || null; }  // shortcut: the filter and the sort work on a sheet's first table, until someone filters two on one sheet
  function free(base) { var all = names(), n = 1; while (all[(base + n).toLowerCase()]) n++; return base + n; }
  /** The filled block around a cell. */
  function around(s, r, c) {
    var R = { r1: r, c1: c, r2: r, c2: c }, grew = true;
    function any(r1, c1, r2, c2) {
      if (r1 < 0 || c1 < 0 || r2 >= app.MAXR || c2 >= app.MAXC) return false;
      for (var i = r1; i <= r2; i++) for (var j = c1; j <= c2; j++) { var v = s.cells[key(i, j)]; if (v !== undefined && v !== null && v !== "") return true; }
      return false;
    }
    while (grew) {
      grew = false;
      if (any(R.r1 - 1, R.c1, R.r1 - 1, R.c2)) { R.r1--; grew = true; }
      if (any(R.r2 + 1, R.c1, R.r2 + 1, R.c2)) { R.r2++; grew = true; }
      if (any(R.r1, R.c1 - 1, R.r2, R.c1 - 1)) { R.c1--; grew = true; }
      if (any(R.r1, R.c2 + 1, R.r2, R.c2 + 1)) { R.c2++; grew = true; }
    }
    return R;
  }
  function patch(part, name, value) { var one = {}, look = {}; one[name] = value; look[part] = one; return look; }
  function toggle() {
    app.commitIfEditing();
    var s = S(), t = at(s, app.sr, app.sc);
    if (app.ro()) return;
    if (t) return app.setLook(patch("tables", t.name, null));
    var R = app.multi() ? app.selUsed() : around(s, app.sr, app.sc);
    if (R.r2 <= R.r1) return kit.toast(W.noData, 0, "error");
    if (tables(s).some(function (x) { return !(x.R.r2 < R.r1 || x.R.r1 > R.r2 || x.R.c2 < R.c1 || x.R.c1 > R.c2); })) return kit.toast(W.overlap, 0, "error");
    app.setLook(patch("tables", free(W.table), { range: rangeName(R) }));
  }
  function numbers(s, R, c) {
    var any = false;
    for (var r = R.r1 + 1; r <= R.r2; r++) { var v = app.valueOf(s, key(r, c)); if (v === null || v === "") continue; if (typeof v !== "number") return false; any = true; }
    return any;
  }
  function toggleTotals(t) {
    var s = S(), R = t.R, under = [], c, back = app.lookOps(s, patch("tables", t.name, { range: rangeName(Object.assign({}, R, { r2: R.r2 + (t.total ? -1 : 1) })), total: !t.total || undefined }));
    var row = t.total ? R.r2 : R.r2 + 1;
    for (c = R.c1; c <= R.c2; c++) under.push(app.oldRaw(s, row, c));
    if (t.total) return app.doEdit(s, [back[0], { op: "clear", range: rangeName({ r1: row, c1: R.c1, r2: row, c2: R.c2 }) }], [back[1], { op: "set", range: key(row, R.c1), values: [under] }]);
    if (row >= app.MAXR || under.some(function (v) { return v !== ""; })) return kit.toast(W.noRoom, 0, "error");
    var line = under.map(function (x, i) {
      var name = word(s.cells[key(R.r1, R.c1 + i)] || "");
      if (numbers(s, R, R.c1 + i)) return name ? "=SUM(" + t.name + "." + name + ")" : "=SUM(" + rangeName({ r1: R.r1 + 1, c1: R.c1 + i, r2: R.r2, c2: R.c1 + i }) + ")";
      return i ? "" : W.total;
    });
    app.doEdit(s, [back[0], { op: "set", range: key(row, R.c1), values: [line] }], [{ op: "clear", range: rangeName({ r1: row, c1: R.c1, r2: row, c2: R.c2 }) }, back[1]]);
  }
  /** The look ops of tables that take in what set ops wrote right under them (or, in the header's row, beside them): [forth, back], or null. */
  function grown(s, ops) {
    var at0 = null, change = {};
    if (!s.look.tables || ops.some(function (op) { return op.op === "look"; })) return null;  // a step that sets the table itself says how far it goes
    ops.forEach(function (op) {
      if (op.op !== "set") return;
      var p = parseRange(String(op.range).split(":")[0]);
      (op.values || []).forEach(function (row, i) { (row || []).forEach(function (v, j) { if (v !== null && v !== undefined && v !== "") (at0 = at0 || {})[key(p.r1 + i, p.c1 + j)] = 1; }); });
    });
    if (!at0) return null;
    tables(s).forEach(function (t) {
      var R = Object.assign({}, t.R), under = function () { for (var c = R.c1; c <= R.c2; c++) if (at0[key(R.r2 + 1, c)]) return true; return false; };
      while (at0[key(R.r1, R.c2 + 1)]) R.c2++;
      while (!t.total && under()) R.r2++;
      if (R.r2 === t.R.r2 && R.c2 === t.R.c2) return;
      if (tables(s).some(function (x) { return x !== t && !(x.R.r2 < R.r1 || x.R.r1 > R.r2 || x.R.c2 < R.c1 || x.R.c1 > R.c2); })) return;
      change[t.name] = Object.assign({}, s.look.tables[t.name], { range: rangeName(R) });
    });
    return Object.keys(change).length ? app.lookOps(s, { tables: change }) : null;
  }

  // ---- the named ranges: a card with their list, one's form
  var GOOD = /^[\p{L}_][\p{L}\p{N}_]*$/u;
  function wrong(name, except) {
    if (!GOOD.test(name) || name.length > 40 || /^[A-Za-z]{1,3}\d+$/.test(name) || /^(true|false|r|c)$/i.test(name)) return W.bad;
    return names()[name.toLowerCase()] && name.toLowerCase() !== (except || "").toLowerCase() ? W.taken : null;
  }
  /** "Items!B2:B9" (or a range of the sheet in view) -> {s, R}; null when there is none. */
  function place(text) {
    var cut = text.lastIndexOf("!"), s = cut < 0 ? S() : app.byName(text.slice(0, cut).trim().replace(/^'|'$/g, "").replace(/''/g, "'")), R = parseRange(text.slice(cut + 1).trim().toUpperCase());
    return s && R && R.r2 < app.MAXR && R.c2 < app.MAXC ? { s: s, R: R } : null;
  }
  function full(s, text) { return (/^[\p{L}_][\p{L}\p{N}_]*$/u.test(s.name) ? s.name : "'" + s.name.replace(/'/g, "''") + "'") + "!" + text; }
  function put(name, spot, old) {  // old: {s, name} when one is changed
    var look = patch("names", name, rangeName(spot.R));
    if (!old) return app.doEdit.apply(null, [spot.s].concat(app.lookOps(spot.s, look).map(function (op) { return [op]; })));
    var moved = old.s !== spot.s || old.s.look.names[old.name] !== rangeName(spot.R), same = old.name === name;
    if (moved) {
      var pair = {}, to = app.lookOps(spot.s, patch("names", old.name, rangeName(spot.R))), from = app.lookOps(old.s, patch("names", old.name, null));
      if (old.s !== spot.s) app.doEdit(old.s, [from[0]], [from[1]], pair);
      app.doEdit(spot.s, [to[0]], [to[1]], pair);
    }
    if (!same) rename(spot.s, old.name, name);
  }
  /** The server rewrites every formula that has the name. */
  function rename(s, name, to) { return app.structural([{ op: "rename_name", name: name, to: to }], s, [{ op: "rename_name", name: to, to: name }]); }
  function form(old) {
    var s0 = old ? old.s : S(), now = old ? old.s.look.names[old.name] : rangeName(app.selMode === "cells" ? app.selBox() : app.selUsed());
    var name = h("input", { type: "text", "class": "sh-q-in", "data-most": "40", spellcheck: "false", "aria-label": W.name, value: old ? old.name : "" });
    var rangeIn = h("input", { type: "text", "class": "sh-q-in", spellcheck: "false", "aria-label": W.range, value: full(s0, now) }), note = h("div", { "class": "sh-rp-note is-bad", "aria-live": "polite" });
    var ok = h("button", { type: "button", "class": "sh-b pri", text: W.save, onclick: save });
    function check() {
      var text = name.value.trim(), why = text ? wrong(text, old && old.name) : null, spot = place(rangeIn.value);
      if (!spot) why = why || W.badRange;
      note.textContent = why || "";
      ok.disabled = !!why || !text;
      return !ok.disabled && spot;
    }
    function save() { var spot = check(); if (!spot) return; put(name.value.trim(), spot, old); if (!app.trying) card(); }
    [name, rangeIn].forEach(function (field) { field.addEventListener("input", check); field.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); save(); } }); });
    var pick = h("button", { type: "button", "class": "kit-btn", title: W.useSel, "aria-label": W.useSel, html: kit.icon("sh-search"), onclick: function () { rangeIn.value = full(S(), rangeName(app.selBox())); check(); } });
    app.cards.open("names", W.names, h("div", { "class": "sh-card-b" }, [h("div", { "class": "sh-rp-l", text: W.name }), name, h("div", { "class": "sh-rp-l", text: W.range }), h("div", { "class": "sh-rp-rng" }, [rangeIn, pick]), note,
      h("div", { "class": "sh-dlg-bar" }, [old ? h("button", { type: "button", "class": "sh-b sh-left", text: W.remove, onclick: function () { var ops = app.lookOps(old.s, patch("names", old.name, null)); app.doEdit(old.s, [ops[0]], [ops[1]]); card(); } }) : null,
        h("button", { type: "button", "class": "sh-b", text: W.cancel, onclick: card }), ok])]), card, { sig: function () { return ""; }, leave: save });
    check(); name.focus();
  }
  function card() {
    var body = h("div", { "class": "sh-card-b" }), any = false;
    if (!app.ro()) body.appendChild(h("button", { type: "button", "class": "sh-b sh-wideb", html: app.plusLabel(W.add), onclick: function () { form(null); } }));
    app.book.forEach(function (s) {
      Object.keys(s.look.names || {}).forEach(function (n) {
        any = true;
        function go() { var i = app.book.indexOf(s); if (i !== app.cur) app.switchTo(i); app.selectRange(parseRange(s.look.names[n])); if (!app.ro()) form({ s: s, name: n }); }
        body.appendChild(h("button", { type: "button", "class": "sh-rc", onclick: go }, [h("span", { "class": "sh-rc-t" }, [h("b", { text: n }), h("small", { text: full(s, s.look.names[n]) })])]));
      });
    });
    if (!any) body.appendChild(h("p", { "class": "sh-muted", text: W.about }));
    function sig() { return JSON.stringify(app.book.map(function (s) { return [s.id, s.name, s.look.names]; })); }
    app.cards.open("names", W.names, body, null, { sig: sig, run: card });
    var first = body.querySelector("button"); if (first) first.focus();
  }
  /** What is typed in the name box: a name goes to its range; a new one names the selection. True once it was a name. */
  function boxed(text) {
    var spot = range(text), s = spot && app.byName(spot.sheet);
    if (s && app.trying) return true;
    if (s) { var i = app.book.indexOf(s); if (i >= 0 && i !== app.cur) app.switchTo(i); app.selectRange({ r1: spot.r1, c1: spot.c1, r2: spot.r2, c2: spot.c2 }); return true; }
    if (app.ro() || wrong(text)) return false;
    put(text, { s: S(), R: app.selUsed() });
    return true;
  }

  // ---- menus
  function renameTable(t) {
    app.ask(W.tableName, t.name, 40).then(function (text) {
      if (text === null || text === t.name) return;
      var why = wrong(text, t.name);
      if (why) kit.toast(why, 0, "error"); else rename(S(), t.name, text);
    });
  }
  function nameItems() { return [{ icon: "tag", label: W.nameThis, disabled: app.ro(), onClick: function () { form(null); } }, { label: W.manage, onClick: card }]; }
  /** The items of the cells' Formatting menu, and those of the table the active cell is in. */
  function items() {
    var t = at(S(), app.sr, app.sc);
    return [{ icon: "table", label: W.format, on: !!t, onClick: toggle }].concat(t ? [{ label: W.totals, on: t.total, onClick: function () { toggleTotals(t); } }, { label: W.renameTable, onClick: function () { renameTable(t); } }] : []);
  }
  /** The active cell's look as the one of every cell without its own; without any: as before. */
  function saveUsual() {
    var own = app.curFmt(), usual = {}, any = false;
    ["bold", "italic", "underline", "strike", "wrap", "clip", "align", "valign", "size", "num", "bg", "fg"].forEach(function (k) { if (own[k]) { usual[k] = own[k]; any = true; } });
    app.setLook({ format: any ? usual : null });
    kit.toast(any ? W.usual : W.usualGone);
  }
  return { range: range, columnPlace: columnPlace, words: words, renamed: renamed, heads: heads, at: at, first: firstTable, dressed: dressed, dresser: dresser, num: num, grown: grown, nameOf: nameOf, boxed: boxed, card: card, items: items, nameItems: nameItems, labels: W, saveUsual: saveUsual };
};
