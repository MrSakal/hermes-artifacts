/* Rows and columns as lines: moved by a menu, and put in groups that fold (the sheet's look.groups, sheets.py _clean_groups).
 * The groups' brackets stand in a strip before the row numbers and above the column letters; a closed group's rows are hidden.
 * window.sheetLines(app) -> {strip(s, rows), closed(s, rows), draw(), press(el), fold(open), group(), ungroup(), move(cols, by), items(cols)} */
window.sheetLines = function (app) {
  "use strict";
  var kit = window.kit, h = kit.h, S = app.S, M = app.moves, fill = app.fill, LEVEL = 14;
  var W = app.words({
    en: { moveUp: "Move row up", moveDown: "Move row down", moveLeft: "Move column left", moveRight: "Move column right", groupRow: "Group rows", groupCol: "Group columns", ungroup: "Ungroup", crossing: "This would cut across another group", fold: "Close group {r}", unfold: "Open group {r}" },
    hu: { moveUp: "Sor feljebb", moveDown: "Sor lejjebb", moveLeft: "Oszlop balra", moveRight: "Oszlop jobbra", groupRow: "Sorok csoportosítása", groupCol: "Oszlopok csoportosítása", ungroup: "Csoport bontása", crossing: "Ez kettévágna egy másik csoportot", fold: "{r} csoport becsukása", unfold: "{r} csoport kinyitása" }
  });
  /** The groups of a sheet along an axis: [{a, b, closed, level}], outer ones first; level: how many it stands in. */
  function groups(s, rows) {
    var look = s.look.groups, axis = rows ? "rows" : "cols";
    if (!look || !look[axis]) return [];
    if (s._groups && s._groups.from === look && s._groups[axis]) return s._groups[axis];
    if (!s._groups || s._groups.from !== look) s._groups = { from: look };
    var list = look[axis].map(function (g) { var b = M.band(g.at, rows); return { a: b[0], b: b[1], closed: !!g.closed, level: 0 }; });
    list.sort(function (x, y) { return x.a - y.a || y.b - x.b; });
    list.forEach(function (x) { x.level = list.filter(function (y) { return y !== x && y.a <= x.a && y.b >= x.b; }).length; });
    return (s._groups[axis] = list);
  }
  /** How wide the strip is, in px at zoom 1. */
  function strip(s, rows) { return groups(s, rows).reduce(function (n, x) { return Math.max(n, x.level + 1); }, 0) * LEVEL; }
  function closed(s, rows) { return groups(s, rows).filter(function (x) { return x.closed; }); }

  /** The brackets of one header pane q: a line along the group, its button at the line after it. */
  function drawIn(q, rows) {
    var s = S(), list = s._order && rows ? [] : groups(s, rows), level = Math.round(LEVEL * app.zoom), n = 0;
    if (!q.strip) { if (!list.length) return; q.strip = q.inner.appendChild(h("div")); }
    function put(cls, along, across, long, text, label) {
      var el = q.strip.children[n] || q.strip.appendChild(h("div"));
      n++;
      el.hidden = false; el.className = cls; el.textContent = text; el.title = label;
      if (label) { el.setAttribute("role", "button"); el.setAttribute("aria-label", label); } else { el.removeAttribute("role"); el.removeAttribute("aria-label"); }
      el.style.cssText = rows ? "top:" + along + "px;left:" + across + "px;height:" + long + "px;width:" + level + "px" : "left:" + along + "px;top:" + across + "px;width:" + long + "px;height:" + level + "px";
      return el;
    }
    var limit = rows ? app.nRows : app.nCols;
    list.forEach(function (x, i) {
      if (x.a >= limit) return;
      var start = rows ? app.rowY(x.a) : app.colX[x.a], end = rows ? app.rowY(Math.min(x.b + 1, limit)) : app.colX[Math.min(x.b + 1, limit)];
      if (list.some(function (y) { return y !== x && y.closed && y.a <= x.a && y.b >= x.b; })) return;  // inside a closed one
      if (end > start) put("sh-gl " + (rows ? "row" : "col"), start + 2, x.level * level, end - start - 2, "", "");
      var name = M.bandName(x.a, x.b, rows), button = put("sh-gt", end, x.level * level, level, x.closed ? "+" : "−", fill(x.closed ? W.unfold : W.fold, { r: name }));
      button._group = { rows: rows, at: name };
    });
    for (; n < q.strip.children.length; n++) q.strip.children[n].hidden = true;
  }
  function draw() { app.headPanes.forEach(function (q) { drawIn(q, q.xm === "h"); }); }
  function write(rows, list) {
    var axis = rows ? "rows" : "cols", all = Object.assign({}, S().look.groups);
    if (list.length) all[axis] = list; else delete all[axis];
    app.setLook({ groups: Object.keys(all).length ? all : null });
  }
  function kept(rows) { return ((S().look.groups || {})[rows ? "rows" : "cols"] || []); }
  function setClosed(rows, test, on) {
    write(rows, kept(rows).map(function (g) { var out = { at: g.at }; if (test(g) ? on : g.closed) out.closed = true; return out; }));
  }
  /** A press on a group's button: true once it was one. */
  function press(el) {
    var g = el._group;
    if (!g || !el.classList.contains("sh-gt")) return false;
    if (!app.ro()) { var now = kept(g.rows).filter(function (x) { return x.at === g.at; })[0]; setClosed(g.rows, function (x) { return x.at === g.at; }, !(now && now.closed)); }
    return true;
  }
  function selected() { var R = app.selR(), rows = app.selMode !== "cols"; return { rows: rows, a: rows ? R.r1 : R.c1, b: rows ? R.r2 : R.c2 }; }
  function group() {
    var x = selected(), at = M.bandName(x.a, x.b, x.rows), list = kept(x.rows);
    if (app.ro() || app.selMode === "all" || !app.oneBlock() || list.some(function (g) { return g.at === at; })) return;
    if (groups(S(), x.rows).some(function (g) { return x.a < g.a && g.a <= x.b && x.b < g.b || g.a < x.a && x.a <= g.b && g.b < x.b; })) return kit.toast(W.crossing, 0, "error");
    write(x.rows, list.concat([{ at: at }]));
  }
  function near(x) { return groups(S(), x.rows).filter(function (g) { return g.a <= x.b + 1 && g.b >= x.a - 1; }); }
  function inner(x) { return groups(S(), x.rows).filter(function (g) { return g.a <= x.b && g.b >= x.a; }).sort(function (g, k) { return k.level - g.level; })[0]; }
  function ungroup() {
    var x = selected(), g = inner(x) || near(x)[0];
    if (app.ro() || !g) return;
    var at = M.bandName(g.a, g.b, x.rows);
    write(x.rows, kept(x.rows).filter(function (y) { return y.at !== at; }));
  }
  /** Opens or closes the groups at the selection (a closed one: from the line beside it). */
  function fold(open) {
    var x = selected(), names = near(x).map(function (g) { return M.bandName(g.a, g.b, x.rows); });
    if (names.length && !app.ro()) setClosed(x.rows, function (g) { return names.indexOf(g.at) >= 0; }, !open);
  }
  function move(cols, by) {
    if (!app.oneBlock()) return;
    var R = app.selR(), at = cols ? R.c1 : R.r1, n = (cols ? R.c2 : R.r2) - at + 1, to = at + by, s = S();
    function name(x) { return cols ? app.colName(x) : x + 1; }
    function op(from, there) { return { op: cols ? "move_cols" : "move_rows", at: name(from), n: n, to: name(there) }; }
    if (to < 0 || to + n > (cols ? app.MAXC : app.MAXR)) return;
    app.structural([op(at, to)], s, [op(to, at)]).then(function (answer) { if (answer && !answer.refused && s === S()) app.selectBand(cols, to, to + n - 1); });
  }
  /** The header menu's items. */
  function moveItems(cols) {
    var R = app.selR();
    return cols ? [{ icon: "prev", label: W.moveLeft, disabled: R.c1 === 0, onClick: function () { move(true, -1); } }, { icon: "next", label: W.moveRight, onClick: function () { move(true, 1); } }]
      : [{ icon: "sortAsc", label: W.moveUp, disabled: R.r1 === 0, onClick: function () { move(false, -1); } }, { icon: "sortDesc", label: W.moveDown, onClick: function () { move(false, 1); } }];
  }
  function groupItems(cols) {
    return [{ icon: "bd-group", label: cols ? W.groupCol : W.groupRow, keys: "Alt+Shift+→", onClick: group }, inner(selected()) ? { icon: "bd-ungroup", label: W.ungroup, keys: "Alt+Shift+←", onClick: ungroup } : null];
  }
  return { strip: strip, closed: closed, draw: draw, press: press, fold: fold, group: group, ungroup: ungroup, moveItems: moveItems, groupItems: groupItems };
};
