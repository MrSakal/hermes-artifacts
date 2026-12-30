/* Find and replace in a sheet, in the kit's bar (../_kit/find.js): a cell is found by what it shows or was typed as,
 * a formula itself only with "Search in formulas" on; a formula is never rewritten, only what is typed.
 * window.sheetSearch(app) -> the kit bar's {open, close, isOpen, refresh, step} */
window.sheetSearch = function (app) {
  "use strict";
  var PURE = app.PURE, LOGIC = window.designLogic, S = app.S, bar;
  var W = app.words({
    en: { whole: "Match entire cell", formulas: "Search in formulas", kept: "Formula, checkbox, protected or only shown this way: left as it is", left: "{n} can't be replaced" },
    hu: { whole: "Teljes cella egyezzen", formulas: "Keresés a képletekben", kept: "Képlet, jelölőnégyzet, védett, vagy csak így látszik: marad, ahogy van", left: "{n} nem cserélhető" }
  });
  /** The cell's match for a query; null: none. locked: it is found, but there is nothing typed to change. */
  function hit(s, k, p, query, o) {
    var raw = s.cells[k], formula = app.isFormula(raw), typed = (!formula || o.formulas) && PURE.matches(formula ? raw : app.rawText(raw), query, o);
    if (!typed && !PURE.matches(app.display(s, k, app.valueOf(s, k)), query, o)) return null;
    return { s: s, r: p.r, c: p.c, k: k, at: LOGIC.findAll(app.rawText(raw), query, o.cs)[0], locked: formula || !typed || typeof raw === "boolean" || !!app.guard.cell(s, p.r, p.c) };
  }
  function find(query, matchCase, here, chosen) {
    if (!query) return [];
    var found = [], inView = S(), o = { cs: matchCase, whole: chosen.whole, formulas: chosen.formulas };
    (here || app.preview ? [inView] : app.book).forEach(function (s) {
      var list = [];
      if (s === app.book[app.cur]) s = inView;
      for (var k in s.cells) {
        var p = app.parseKey(k), match = p && !app.hid(s, p.r) && !app.hiddenCol(s, p.c) && hit(s, k, p, query, o);
        if (match) list.push(match);
      }
      list.sort(function (a, b) { return a.r - b.r || a.c - b.c; });
      found = found.concat(list);
    });
    return found;
  }
  /** From the active cell on, in the sheet in view. */
  function first(matches) {
    var s = S(), at = matches.findIndex(function (m) { return m.s === s && (m.r > app.sr || m.r === app.sr && m.c >= app.sc); });
    return at >= 0 ? at : Math.max(0, matches.findIndex(function (m) { return m.s === s; }));
  }
  function draw(matches) {
    var s = S(), marks = null;
    matches.forEach(function (m) { if (m.s === s) (marks = marks || {})[m.k] = 1; });
    app.markFound(marks);
  }
  function reveal(m) {
    if (m.s !== S()) {
      var i = app.book.indexOf(m.s);
      if (i < 0) return;
      app.switchTo(i);
    }
    app.select(m.r, m.c, false);
  }
  /** One edit for each sheet, all of them one step to undo. A cell whose text would be too long stays as it is. */
  function replace(matches, change) {
    var sheets = [], pair = {}, long = [];
    matches.forEach(function (m) {
      var was = app.rawText(m.s.cells[m.k]), now = change(was, m.at);
      if (now === was) return;
      if (now.length > app.MAX_TEXT) return long.push(m.k);
      var edit = sheets.find(function (x) { return x.s === m.s; });
      if (!edit) sheets.push(edit = { s: m.s, fwd: [], inv: [] });
      edit.fwd.push({ op: "set", range: m.k, values: [[app.parseText(now).value]] });
      edit.inv.push({ op: "set", range: m.k, values: [[m.s.cells[m.k]]] });
    });
    sheets.forEach(function (x) { app.doEdit(x.s, x.fwd, x.inv, pair); });
    if (long.length) window.kit.toast(app.fill(app.T.longOut, { c: app.cellNames(long) }), 0, "error");
  }
  bar = window.kitFind({ editable: function () { return !app.ro(); }, find: find, first: first, draw: draw, reveal: reveal, replace: replace, scopes: { here: app.T.findThis, all: app.T.findAll },
    options: { whole: W.whole, formulas: W.formulas }, kept: { one: W.kept, count: function (n) { return app.fill(W.left, { n: n }); } } });
  document.body.appendChild(bar.el);
  return bar;
};
