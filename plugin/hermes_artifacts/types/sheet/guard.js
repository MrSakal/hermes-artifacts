/* What must not be changed by accident: the protected cells of a sheet (its look.protect: true, or ranges) and what a
 * pivot table shows. sheets.py _keep_out holds Hermes to the same; here the person is told, with a way to lift it.
 * window.sheetGuard(app) -> {stops(s, ops), tell(s, stop), cell(s, r, c), items(tab)} */
window.sheetGuard = function (app) {
  "use strict";
  var kit = window.kit, S = app.S, fill = app.fill, M = app.moves, rangeName = app.rangeName, parseRange = app.parseRange;
  var W = app.words({
    en: { held: "{r} is protected", heldSheet: "This sheet is protected", unprotect: "Unprotect", pivot: "{r} belongs to a pivot table", editPivot: "Edit pivot table", protect: "Protect cells", protectSheet: "Protect sheet", unprotectSheet: "Unprotect sheet", unprotectCells: "Unprotect cells",
      done: "{r} is protected from changes, Hermes' included", doneSheet: "The sheet is protected from changes, Hermes' included" },
    hu: { held: "{r} védett", heldSheet: "Ez a munkalap védett", unprotect: "Védelem feloldása", pivot: "{r} egy kimutatás része", editPivot: "Kimutatás szerkesztése", protect: "Cellák védelme", protectSheet: "Munkalap védelme", unprotectSheet: "Munkalap védelmének feloldása", unprotectCells: "Cellák védelmének feloldása",
      done: "{r} védett a módosítástól, a Hermesétől is", doneSheet: "A munkalap védett a módosítástól, a Hermesétől is" }
  });
  var RANGED = { clear: 1, format: 1, merge: 1, unmerge: 1, sort: 1 }, WHOLE = { rules: 1, delete_sheet: 1, add_chart: 1, change_chart: 1, delete_chart: 1 }, LINES = /^(insert|delete|move)_(row|col)s$/;
  function meet(a, b) { return a.r1 <= b.r2 && b.r1 <= a.r2 && a.c1 <= b.c2 && b.c1 <= a.c2; }
  function heldAt(s, box) { return s.look.protect.filter(function (x) { return meet(box, parseRange(x)); })[0] || null; }
  /** Each cell a set op writes: test(box, value); the first true answer. */
  function written(op, test) {
    var at = parseRange(String(op.range).split(":")[0]), rows = op.values || [];
    for (var i = 0; i < rows.length; i++) for (var j = 0; j < (rows[i] || []).length; j++) {
      var v = rows[i][j], r = at.r1 + i, c = at.c1 + j, got = v === null || v === undefined ? null : test({ r1: r, c1: c, r2: r, c2: c }, v);
      if (got) return got;
    }
    return null;
  }
  function heldBy(s, op) {
    var held = s.look.protect, line = LINES.exec(op.op), box;
    if (held === true) return RANGED[op.op] || WHOLE[op.op] || line || op.op === "set" ? { why: "protect", at: true } : null;
    if (op.op === "delete_sheet") return { why: "protect", at: held[0] };
    if (op.op === "set") return written(op, function (cell) { var at = heldAt(s, cell); return at && { why: "protect", at: at }; });
    if (RANGED[op.op]) box = parseRange(op.range);
    else if (line && line[1] !== "insert") {
      var m = M.lineMove(op), a = m.n ? Math.min(m.at, m.to) : m.at, b = m.n ? Math.max(m.at, m.to) + m.n - 1 : m.at - m.by - 1;
      box = line[2] === "row" ? { r1: a, c1: 0, r2: b, c2: app.MAXC - 1 } : { r1: 0, c1: a, r2: app.MAXR - 1, c2: b };
    }
    var at = box && heldAt(s, box);
    return at ? { why: "protect", at: at } : null;
  }
  function pivotBy(s, op) {
    if (op.op === "set") return written(op, function (cell, v) {
      var pivot = v === "" ? null : app.pivotAt(s, cell.r1, cell.c1);
      return pivot && (cell.r1 !== pivot.r || cell.c1 !== pivot.c) ? { why: "pivot", at: pivot.key } : null;
    });
    if (op.op !== "merge" && op.op !== "sort") return null;
    var box = parseRange(op.range), hit = app.pivots(s).map(function (a) { return app.pivotAt(s, a.r, a.c); }).filter(function (x) { return x && x.h * x.w > 1 && meet(box, { r1: x.r, c1: x.c, r2: x.r + x.h - 1, c2: x.c + x.w - 1 }); })[0];
    return hit ? { why: "pivot", at: hit.key } : null;
  }
  /** Why these ops may not be made: {why: "protect" | "pivot", at: the range (true: the sheet), the pivot's cell}; null: they may. */
  function stops(s, ops) {
    var pivots = app.pivots(s).length > 0, i, got;
    if (!s.look.protect && !pivots) return null;
    for (i = 0; i < ops.length; i++) if ((got = s.look.protect && heldBy(s, ops[i]) || pivots && pivotBy(s, ops[i]))) return got;
    return null;
  }
  function cell(s, r, c) { return stops(s, [{ op: "set", range: app.key(r, c), values: [[0]] }]); }
  function lift(s, at) {
    if (s !== S()) app.switchTo(app.book.indexOf(s));
    var rest = at === true || s.look.protect === true ? [] : s.look.protect.filter(function (x) { return x !== at; });
    app.setLook({ protect: rest.length ? rest : null });
  }
  /** Says why, with the way out beside it. */
  function tell(s, stop) {
    if (stop.why === "pivot") return kit.toast(fill(W.pivot, { r: stop.at }), 6000, "info", { label: W.editPivot, run: function () { app.pivotCard.open(stop.at); } });
    kit.toast(stop.at === true ? W.heldSheet : fill(W.held, { r: stop.at }), 6000, "info", { label: W.unprotect, run: function () { lift(s, stop.at); } });
  }
  /** The menu's item for the cells selected, or (tab) for a whole sheet s. */
  function item(tab, s) {
    s = s || S();
    var held = s.look.protect, box = app.selBox(), at = tab ? held === true : held === true || (held && heldAt(s, box));
    if (at) return { icon: "unlock", label: at === true ? W.unprotectSheet : W.unprotectCells, onClick: function () { if (tab) app.switchTo(app.book.indexOf(s)); lift(S(), at); } };
    return { icon: "lock", label: tab ? W.protectSheet : W.protect, onClick: function () {
      if (tab) app.switchTo(app.book.indexOf(s));
      app.setLook({ protect: tab ? true : (held || []).concat([rangeName(box)]) });
      kit.toast(tab ? W.doneSheet : fill(W.done, { r: rangeName(box) }));
    } };
  }
  return { stops: stops, tell: tell, cell: cell, item: item };
};
