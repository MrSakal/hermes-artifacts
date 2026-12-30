/* What goes into an .xlsx file (xlsx.js write): the workbook with its tables', pivot tables' and usual look written on the cells,
 * and what such a file cannot carry, in one sentence.
 * window.sheetFileOut(app) -> {book(values), lost()} */
window.sheetFileOut = function (app) {
  "use strict";
  var fill = app.fill, key = app.key;
  var W = app.words({
    en: { lost: "In the file: {what}", pivots: "pivot tables and sparklines are values", charts: "{n} charts are plain bars", gone: "timelines and status boards are left out", ranges: "protected ranges are not protected", view: "the shared filter and sort are left out" },
    hu: { lost: "A fájlban: {what}", pivots: "a kimutatások és értékgörbék értékek", charts: "{n} diagram egyszerű oszlopdiagram", gone: "az idővonalak és állapottáblák kimaradnak", ranges: "a védett tartományok nincsenek védve", view: "a közös szűrő és rendezés kimarad" }
  });
  var HEAD = { bold: true, bg: "#f2f2f2" }, TOTAL = { bold: true };
  /** The formats of a sheet with what dresses its cells written in: a file's cells have only their own. */
  function worn(s, values) {
    if (!app.tables.dressed(s)) return s.fmt;
    var out = Object.assign({}, s.fmt), dress = app.tables.dresser(s);
    function one(k) {
      var p = app.parseKey(k), d = p && dress(p.r, p.c, 0, s.fmt[k] || {}), num = d && !d.fmt.num && app.tables.num(s, k);
      if (d) out[k] = Object.assign({}, d.cls.indexOf(" th") >= 0 ? HEAD : d.cls.indexOf(" tt") >= 0 ? TOTAL : null, num ? { num: num } : null, d.fmt);
    }
    Object.keys(s.cells).forEach(one);
    Object.keys(values).forEach(function (k) { if (s.cells[k] === undefined) one(k); });
    return out;
  }
  function book(values) {
    return { place: app.tables.columnPlace, sheets: app.book.map(function (s) {
      var vals = values(s);
      return { name: s.name, cells: s.cells, fmt: worn(s, vals), vals: vals, cols: s.cols, freeze: s.freeze, merges: s.merges, rules: s.rules, charts: s.charts, look: s.look, label: function (k, v) { return app.display(s, k, v); } };
    }) };
  }
  function lost() {
    var what = [], some = function (test) { return app.book.some(test); }, bars = 0, gone = false;
    app.book.forEach(function (s) { s.charts.forEach(function (ch) { if (ch.type === "timeline" || ch.type === "board") gone = true; else if (["bar", "line", "pie", "hbar"].indexOf(ch.type) < 0) bars++; }); });
    if (some(function (s) { return app.pivots(s).length || Object.keys(s.cells).some(function (k) { return app.isFormula(s.cells[k]) && /SPARKLINE\s*\(|ÉRTÉKGÖRBE\s*\(/i.test(s.cells[k]); }); })) what.push(W.pivots);
    if (bars) what.push(fill(W.charts, { n: bars }));
    if (gone) what.push(W.gone);
    if (some(function (s) { return Array.isArray(s.look.protect); })) what.push(W.ranges);
    if (some(function (s) { return s.look.view || s.look.views; })) what.push(W.view);
    return what.length ? fill(W.lost, { what: what.join("; ") }) : null;
  }
  return { book: book, lost: lost };
};
