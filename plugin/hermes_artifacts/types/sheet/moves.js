/* How a sheet's edits follow rows, columns and sorts that others made, and an undo that leaves what others changed.
   No DOM: window.sheetMoves in the page, module.exports under node.

   A move: {axis: "row" | "col", at, by} (by rows or columns put in before `at`; by < 0: that many taken out from
   it), {axis, at, n, to, by: 0} (n of them put elsewhere, the first one now at `to`) or {axis: "sort", r1, c1, c2, order} (order: the row each came from). sheets.py maps ops the same way for
   an edit made just before the move reached the page; tests/test_sheet_moves.py holds the two together. */
(function (root) {
  "use strict";
  var F = typeof require === "function" && typeof module !== "undefined" ? require("./formula.js") : root.sheetFormula;
  var MAX_ROWS = 5000, MAX_COLS = 100;

  function key(r, c) { return F.colName(c) + (r + 1); }
  function cellOf(text) {
    var m = /^\$?([A-Z]{1,3})\$?([1-9][0-9]*)$/i.exec(String(text || "").trim());
    return m ? { r: +m[2] - 1, c: F.colIndex(m[1].toUpperCase()) } : null;
  }
  function boxOf(text) {
    var ends = String(text || "").split(":"), a = cellOf(ends[0]), b = ends.length > 1 ? cellOf(ends[1]) : a;
    return a && b ? { r1: Math.min(a.r, b.r), c1: Math.min(a.c, b.c), r2: Math.max(a.r, b.r), c2: Math.max(a.c, b.c) } : null;
  }
  function boxName(r1, c1, r2, c2) { var a = key(r1, c1), b = key(r2, c2); return a === b ? a : a + ":" + b; }
  function isFormula(v) { return typeof v === "string" && v.length > 1 && v.charAt(0) === "="; }
  function copy(o, changes) { var out = {}, k; for (k in o) out[k] = o[k]; for (k in changes) out[k] = changes[k]; return out; }

  /** An interval after a move along its axis: [first, last], or null when all of it is gone. */
  function span(a, b, m) {
    if (m.to !== undefined) return spanMoved(a, b, m);
    if (m.by >= 0) return [a >= m.at ? a + m.by : a, b >= m.at ? b + m.by : b];
    var n = -m.by, end = m.at + n;
    if (a >= m.at && b < end) return null;
    return [a < m.at ? a : a < end ? m.at : a - n, b < m.at ? b : b < end ? m.at - 1 : b - n];
  }
  /** span for lines that changed places: one that loses its first or last line ends at the next line it still has. */
  function spanMoved(a, b, m) {
    var at = m.at, n = m.n, to = m.to;
    function place(x) {
      if (x >= at && x < at + n) return x - at + to;
      return x >= to && x < at ? x + n : x >= at + n && x < to + n ? x - n : x;
    }
    var firstIn = a >= at && a < at + n, lastIn = b >= at && b < at + n;
    if (!(firstIn && lastIn) && a <= Math.min(at, to) && b >= Math.max(at, to) + n - 1) return [a, b];
    if (firstIn === lastIn) return [place(a), place(b)];
    return firstIn ? [place(at + n), place(b)] : [place(a), place(at - 1)];
  }
  function one(x, m) { var got = span(x, x, m); return got && got[0]; }

  /** A function (row, col) -> [row, col] after the move, or null when that cell is gone. */
  function mover(m) {
    if (m.axis === "sort") {
      var to = {};
      m.order.forEach(function (from, i) { to[from] = m.r1 + i; });
      return function (r, c) { return [c >= m.c1 && c <= m.c2 && to[r] !== undefined ? to[r] : r, c]; };
    }
    return function (r, c) {
      var x = one(m.axis === "row" ? r : c, m);
      return x === null ? null : m.axis === "row" ? [x, c] : [r, x];
    };
  }
  /** A formula of the sheet `name` after the move; rows: how far a sort took its own cell. */
  function moveFormula(f, name, m, rows) {
    return m.axis === "sort" ? F.shiftRefs(f, rows, 0) : F.moveRefs(f, name, name, m.axis, function (a, b) { return span(a, b, m); });
  }

  /** The ops with every formula in them changed by fn. */
  function mapFormulas(ops, fn) {
    return ops.map(function (o) {
      if (o.op === "set") return copy(o, { values: (o.values || []).map(function (row) { return (row || []).map(function (v) { return isFormula(v) ? fn(v) : v; }); }) });
      if (o.op === "rules") return copy(o, { rules: (o.rules || []).map(function (rule) { return rule["if"] ? copy(rule, { "if": fn(rule["if"]) }) : rule; }) });
      return o;
    });
  }
  /** The other sheets the ops' formulas name: {name in small letters: 1}. */
  function sheetsIn(ops) {
    var out = {};
    mapFormulas(ops, function (f) {
      if (f.indexOf("!") >= 0) F.refs(f).forEach(function (ref) { if (ref.sheet) out[String(ref.sheet).toLowerCase()] = 1; });
      return f;
    });
    return out;
  }
  /** Ops of the sheet `own` after the move of another sheet, `name`: their formulas follow its cells. */
  function followOther(ops, m, name, own) {
    if (m.axis === "sort" || !sheetsIn(ops)[name.toLowerCase()]) return ops;
    return mapFormulas(ops, function (f) { return F.moveRefs(f, name, own, m.axis, function (a, b) { return span(a, b, m); }); });
  }
  function namesSheet(e, name) { return !!sheetsIn(e.fwd.concat(e.inv))[name.toLowerCase()]; }

  /** {"r,c": value} as set ops: a run of cells in a row each, equal runs under each other in one. */
  function setOps(values) {
    var at = Object.keys(values).map(function (k) { var p = k.split(","); return [+p[0], +p[1], values[k]]; })
      .sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    var runs = [], ops = [], last = {};
    at.forEach(function (x) {
      var run = runs[runs.length - 1];
      if (run && run.r === x[0] && run.c + run.row.length === x[1]) run.row.push(x[2]);
      else runs.push({ r: x[0], c: x[1], row: [x[2]] });
    });
    runs.forEach(function (run) {
      var id = run.c + "," + run.row.length, above = last[id];
      if (above && above.r === run.r - 1) { above.r = run.r; above.op.values.push(run.row); return; }
      var op = { op: "set", range: key(run.r, run.c), values: [run.row] };
      ops.push(op);
      last[id] = { r: run.r, op: op };
    });
    return ops;
  }
  function eachSet(op, fn) {
    var p = cellOf(String(op.range).split(":")[0]);
    if (p) (op.values || []).forEach(function (row, i) {
      (row || []).forEach(function (v, j) { if (v !== null && v !== undefined) fn(p.r + i, p.c + j, v); });
    });
  }

  function band(text, row) { var x = String(text).split(":").map(function (e) { return row ? e - 1 : F.colIndex(e); }); return [x[0], x[x.length - 1]]; }
  function bandName(a, b, row) { return row ? a + 1 + ":" + (b + 1) : F.colName(a) + ":" + F.colName(b); }
  /** A range's name after the move, null when all of it is gone. */
  function movedRange(text, m) {
    var b = boxOf(text), row = m.axis === "row", last = (row ? MAX_ROWS : MAX_COLS) - 1, got = row ? span(b.r1, b.r2, m) : span(b.c1, b.c2, m);
    if (!got || got[0] > last) return null;
    return row ? boxName(got[0], b.c1, Math.min(got[1], last), b.c2) : boxName(b.r1, got[0], b.r2, Math.min(got[1], last));
  }
  /** What a look op names (row heights, hidden rows and columns, groups, names, tables, protected ranges, the columns of the default and the saved views) after the move. */
  function moveLook(look, m) {
    if (m.axis === "sort") return look;
    var out = copy(look, {}), row = m.axis === "row", name = m.axis + "s", limit = row ? MAX_ROWS : MAX_COLS, k, to;
    if (out.heights && row) {
      out.heights = {};
      for (k in look.heights) { to = one(k - 1, m); if (to !== null && to < limit) out.heights[to + 1] = look.heights[k]; }
    }
    if (out.hidden && out.hidden[name] && out.hidden[name].length) {
      out.hidden = copy(out.hidden, {});
      var kept = look.hidden[name].map(function (x) { var b = band(x, row); return span(b[0], b[1], m); }).filter(function (x) { return x && x[0] < limit; })
        .map(function (x) { return bandName(x[0], Math.min(x[1], limit - 1), row); });
      if (kept.length) out.hidden[name] = kept; else delete out.hidden[name];
      Object.keys(out.hidden).forEach(function (n) { if (!out.hidden[n].length) delete out.hidden[n]; });
    }
    if (out.groups && out.groups[name] && out.groups[name].length) {
      out.groups = copy(out.groups, {});
      out.groups[name] = look.groups[name].map(function (g) {
        var b = band(g.at, row), x = span(b[0], b[1], m);
        return x && x[0] < limit ? copy(g, { at: bandName(x[0], Math.min(x[1], limit - 1), row) }) : null;
      }).filter(Boolean);
      Object.keys(out.groups).forEach(function (n) { if (!out.groups[n].length) delete out.groups[n]; });
    }
    if (Array.isArray(out.protect)) out.protect = look.protect.map(function (x) { return movedRange(x, m); }).filter(Boolean);
    ["names", "tables"].forEach(function (part) {  // null: a look op takes that name away
      if (!look[part]) return;
      out[part] = {};
      Object.keys(look[part]).forEach(function (n) {
        var v = look[part][n], x = v && movedRange(v.range || v, m);
        if (!v) out[part][n] = null; else if (x) out[part][n] = v.range ? copy(v, { range: x }) : x;
      });
    });
    if (out.view && !row) out.view = movedView(look.view);
    if (out.views && !row) {
      out.views = {};
      Object.keys(look.views).forEach(function (n) { out.views[n] = look.views[n] && movedView(look.views[n]); });
    }
    return out;
    function movedView(view) {
      var kept = {};
      Object.keys(view).forEach(function (part) {
        var items = view[part].map(function (x) { var c = one(F.colIndex(x.col), m); return c === null || c >= limit ? null : copy(x, { col: F.colName(c) }); }).filter(Boolean);
        if (items.length) kept[part] = items;
      });
      return kept;
    }
  }

  var LINES = /^(insert|delete|move)_(row|col)s$/;
  /** An insert, delete or move of rows or columns as the move it makes, and back. */
  function lineMove(o) {
    var kind = LINES.exec(o.op), n = o.n || 1;
    function spot(v) { return kind[2] === "row" ? v - 1 : F.colIndex(v); }
    var m = { axis: kind[2], at: spot(o.at), by: kind[1] === "insert" ? n : kind[1] === "delete" ? -n : 0 };
    if (kind[1] === "move") { m.n = n; m.to = spot(o.to); }
    return m;
  }
  function lineOp(m) {
    function name(x) { return m.axis === "row" ? x + 1 : F.colName(x); }
    var moved = m.to !== undefined;
    var o = { op: (moved ? "move" : m.by > 0 ? "insert" : "delete") + "_" + m.axis + "s", at: name(m.at), n: m.n || Math.abs(m.by) };
    if (moved) o.to = name(m.to);
    return o;
  }
  /** Of two moves along one axis, one of them to another place: `a` as it is after `b`.
   *  undefined: nothing is left of it; null: the two are tangled. */
  function linePast(a, b) {
    var at = a.at, n, place;
    if (a.to !== undefined) {
      if (b.to !== undefined) return null;
      n = a.n;
      var got = span(at, at + n - 1, b);
      if (!got) return undefined;
      if (got[1] - got[0] !== n - 1) return null;
      place = one(a.to < at ? a.to : a.to + n, b);  // the line it was put before
      if (place === null) place = b.at;
      return copy(a, { at: got[0], to: place <= got[0] ? place : place - n });
    }
    n = b.n;
    if (a.by > 0) {  // new lines stay before the line they were put before
      if (at === (b.to < b.at ? b.to : b.to + n)) return copy(a, { at: b.to });
      return copy(a, { at: one(at === b.at ? at + n : at, b) });
    }
    var last = at - a.by - 1, first = one(at, b);
    var whole = one(last, b) - first === last - at && (last < b.at || at >= b.at + n || at >= b.at && last < b.at + n);
    return whole ? copy(a, { at: first }) : null;
  }
  /** Whether lines put elsewhere touch the rows or columns of the sort m. */
  function tangled(line, m) {
    var a = line.axis === "row" ? m.r1 : m.c1, b = line.axis === "row" ? m.r1 + m.order.length - 1 : m.c2;
    return Math.min(line.at, line.to) <= b && Math.max(line.at, line.to) + line.n - 1 >= a;
  }

  var RANGED = { clear: 1, format: 1, merge: 1, unmerge: 1, sort: 1, add_chart: 1, change_chart: 1 };
  /** An op made for the sheet before the move, as ops for the sheet after it; null: it cannot follow. */
  function moveOp(o, m, name) {
    var sort = m.axis === "sort", row = m.axis === "row", kind = o.op, got, out = [];
    if (kind === "set") {
      var to = mover(m), values = {};
      eachSet(o, function (r, c, v) {
        var at = to(r, c);
        if (at && at[0] < MAX_ROWS && at[1] < MAX_COLS) values[at[0] + "," + at[1]] = isFormula(v) ? moveFormula(v, name, m, at[0] - r) : v;
      });
      return setOps(values);
    }
    if (RANGED[kind] && o.range) {
      var R = boxOf(o.range), chart = /chart$/.test(kind);
      if (!R) return [o];
      if (sort) {
        var last = m.r1 + m.order.length - 1;
        if (R.r1 > last || R.r2 < m.r1 || R.c1 > m.c2 || R.c2 < m.c1 || R.r1 <= m.r1 && R.r2 >= last || chart) return [o];
        if (kind !== "clear" && kind !== "format") return null;
        var place = mover(m);
        for (var r = R.r1; r <= R.r2; r++) [[R.c1, Math.min(R.c2, m.c1 - 1)], [Math.max(R.c1, m.c1), Math.min(R.c2, m.c2)], [Math.max(R.c1, m.c2 + 1), R.c2]].forEach(function (x) {
          if (x[0] <= x[1]) out.push(copy(o, { range: boxName(place(r, x[0])[0], x[0], place(r, x[1])[0], x[1]) }));
        });
        return out;
      }
      var limit = row ? MAX_ROWS : MAX_COLS;
      got = row ? span(R.r1, R.r2, m) : span(R.c1, R.c2, m);
      if (!got || got[0] >= limit) return [];
      got[1] = Math.min(got[1], limit - 1);
      var moved = copy(o, { range: row ? boxName(got[0], R.c1, got[1], R.c2) : boxName(R.r1, got[0], R.r2, got[1]) });
      if (kind === "sort" && o.col && !row) {
        var by = one(F.colIndex(o.col), m);
        if (by === null) return null;
        moved.col = F.colName(by);
      }
      if (chart && o.at) {
        var a = cellOf(o.at), spot = mover(m)(a.r, a.c) || (row ? [m.at, a.c] : [a.r, m.at]);
        moved.at = key(Math.min(spot[0], MAX_ROWS - 1), Math.min(spot[1], MAX_COLS - 1));
      }
      return [moved];
    }
    if (LINES.test(kind)) {
      var insert = kind.charAt(0) === "i";
      if (sort) return insert ? [o] : kind.charAt(0) === "d" || tangled(lineMove(o), m) ? null : [o];
      if (/rows$/.test(kind) !== row) return [o];
      if (m.to !== undefined || o.to !== undefined) {
        got = linePast(lineMove(o), m);
        return got === null ? null : got ? [lineOp(got)] : [];
      }
      var at0 = row ? o.at - 1 : F.colIndex(o.at), n = o.n || 1;
      if (insert) { got = one(at0, m); at0 = got === null ? m.at : got; }
      else {
        if (m.by > 0 && at0 < m.at && m.at < at0 + n) return null;  // rows someone else put in between
        got = span(at0, at0 + n - 1, m);
        if (!got) return [];
        at0 = got[0]; n = got[1] - got[0] + 1;
      }
      return [copy(o, { at: row ? at0 + 1 : F.colName(at0), n: n })];
    }
    if (kind === "col_width" && m.axis === "col") {
      got = one(F.colIndex(o.col), m);
      return got === null ? [] : [copy(o, { col: F.colName(got) })];
    }
    if (kind === "look") return [moveLook(o, m)];
    if (kind === "rules" && !sort) {
      (o.rules || []).forEach(function (rule) {
        moveOp({ op: "clear", range: rule.range }, m, name).forEach(function (x) {
          out.push(copy(rule, rule["if"] ? { range: x.range, "if": moveFormula(rule["if"], name, m, 0) } : { range: x.range }));
        });
      });
      return [copy(o, { rules: out })];
    }
    return [o];
  }

  /** A move of the sheet before the op o, as a move of the sheet after it; null: the two are tangled. */
  function movePast(m, o) {
    var k = LINES.exec(o.op);
    if (!k) return m;
    if (k[1] === "move" || m.to !== undefined) {
      var line = lineMove(o);
      if (m.axis === "sort") return tangled(line, m) ? null : m;
      return line.axis !== m.axis ? m : linePast(m, line) || null;
    }
    var insert = k[1] === "insert", axis = k[2], q = axis === "row" ? o.at - 1 : F.colIndex(o.at), n = o.n || 1;
    if (m.axis === "sort") {
      var a = axis === "row" ? m.r1 : m.c1, b = axis === "row" ? m.r1 + m.order.length - 1 : m.c2, by = insert ? n : -n;
      if (insert ? q <= a : q + n <= a) return axis === "row" ? copy(m, { r1: a + by, order: m.order.map(function (r) { return r + by; }) }) : copy(m, { c1: a + by, c2: b + by });
      return q > b ? m : null;
    }
    if (m.axis !== axis) return m;
    var h = m.at, gone = -m.by;
    if (insert) {
      if (gone > 0 && h < q && q < h + gone) return null;
      return (gone > 0 ? h >= q : h > q) ? copy(m, { at: h + n }) : m;
    }
    var at = h <= q ? h : Math.max(q, h - n);
    return gone <= 0 ? copy(m, { at: at }) : copy(m, { at: at, by: Math.max(0, Math.min(h + gone, q + n) - Math.max(h, q)) - gone });
  }
  function through(m, ops) { return ops.reduce(function (now, o) { return now && movePast(now, o); }, m); }

  /** Ops made one after the other, for the sheet after the move; null: they cannot follow. */
  function moveOps(ops, m, name) {
    var out = [];
    for (var i = 0; i < ops.length; i++) {
      var got = m && moveOp(ops[i], m, name);
      if (!got) return null;
      out = out.concat(got);
      m = movePast(m, ops[i]);
    }
    return out;
  }
  function moveCells(cells, m, name) {
    var to = mover(m), out = {};
    Object.keys(cells).forEach(function (k) {
      var p = cellOf(k), at = to(p.r, p.c), v = cells[k];
      if (at) out[key(at[0], at[1])] = isFormula(v) ? moveFormula(v, name, m, at[0] - p.r) : v;
    });
    return out;
  }

  /** The steps of the sheet `id` on an undo or redo stack (newest last) after someone else's move. next: the side
   *  of a step that is played next ("inv" on the undo stack, "fwd" on the redo stack). A step the move is tangled
   *  with (rows put into the middle of rows the step added) goes, and those before it, which only it leads to. The
   *  steps of other sheets (nameOf(id): a sheet's name) stay where they are, and their formulas follow. */
  function moveSteps(stack, id, m, name, next, nameOf) {
    var after = next === "inv" ? "fwd" : "inv", out = [];
    for (var i = stack.length - 1; i >= 0; i--) {
      var e = stack[i];
      if (e.id !== id) {
        if (!m && namesSheet(e, name)) continue;
        if (m) { e.fwd = followOther(e.fwd, m, name, nameOf(e.id)); e.inv = followOther(e.inv, m, name, nameOf(e.id)); }
        out.unshift(e);
        continue;
      }
      if (!m) continue;
      var ops = moveOps(e[next], m, name), before = through(m, e[next]), back = before && moveOps(e[after], before, name);
      if (ops && back) { e[next] = ops; e[after] = back; out.unshift(e); } else before = null;
      m = before;
    }
    return out;
  }

  function same(a, b) { return a === b || (a === undefined || a === null || a === "") && (b === undefined || b === null || b === ""); }
  /** The rectangles left of R without one cell. */
  function around(R, r, c) {
    return [{ r1: R.r1, c1: R.c1, r2: r - 1, c2: R.c2 }, { r1: r + 1, c1: R.c1, r2: R.r2, c2: R.c2 },
      { r1: r, c1: R.c1, r2: r, c2: c - 1 }, { r1: r, c1: c + 1, r2: r, c2: R.c2 }].filter(function (x) { return x.r1 <= x.r2 && x.c1 <= x.c2; });
  }
  function holds(R, r, c) { return R && r >= R.r1 && r <= R.r2 && c >= R.c1 && c <= R.c2; }
  // Equal but for the order of their keys and keys that say nothing (null, false, "").
  function plain(v) {
    if (Array.isArray(v)) return v.map(plain);
    if (!v || typeof v !== "object") return v;
    var out = {};
    Object.keys(v).sort().forEach(function (k) { if (v[k] !== null && v[k] !== undefined && v[k] !== false && v[k] !== "") out[k] = plain(v[k]); });
    return out;
  }
  function sameJson(a, b) { return JSON.stringify(plain(a)) === JSON.stringify(plain(b)); }

  /** A step made on the sheet before the move that the page has not drawn yet, in place; false: it cannot follow. */
  function moveStep(e, m, name) {
    var fwd = moveOps(e.fwd, m, name), after = through(m, e.fwd), inv = after && moveOps(e.inv, after, name);
    if (!fwd || !inv) return false;
    e.fwd = fwd; e.inv = inv;
    return true;
  }

  /** What of `ops` (a step taken back, or made again) is still the person's to change: {ops, kept: the cells and
   *  settings someone changed since}. done: the ops the step made last; left: the sheet's cells as the step left them,
   *  when known. sheet: {name, cells, fmt, rules, cols, freeze, charts, look} as it is. */
  function mine(ops, done, left, sheet) {
    var kept = [], out = [], cells = sheet.cells, wrote = {}, emptied = [], moved = false;
    done.forEach(function (o) {
      if (o.op === "set") eachSet(o, function (r, c, v) { wrote[key(r, c)] = v; });
      if (o.op === "clear" || o.op === "merge") emptied.push(boxOf(o.range));
    });
    function theirs(k, r, c, back) {  // the cell holds neither what the step left there nor what goes back into it
      var now = cells[k];
      if (same(now, back)) return false;
      if (left) return !same(now, left[k]);
      if (k in wrote) return !same(now, wrote[k]);
      return !(emptied.some(function (R) { return holds(R, r, c); }) && same(now, ""));
    }
    function given(r, c, x) {  // [what the step gave the cell's format key x], null when it left that alone
      for (var i = done.length - 1; i >= 0; i--) if (done[i].op === "format" && x in done[i] && holds(boxOf(done[i].range), r, c)) return [done[i][x] || null];
      return null;
    }
    function holdsAll(ch, op) { return Object.keys(op).every(function (x) { return x === "op" || (ch[x] || "") === (op[x] || ""); }); }
    function filled(R, test) {
      return Object.keys(cells).filter(function (k) { var p = cellOf(k); return holds(R, p.r, p.c) && test(k, p); });
    }
    var play = {
      set: function (o) {
        var values = {}, before = kept.length;
        eachSet(o, function (r, c, v) { if (theirs(key(r, c), r, c, v)) kept.push(key(r, c)); else values[r + "," + c] = v; });
        return kept.length > before ? setOps(values) : [o];
      },
      clear: function (o) {
        var R = boxOf(o.range), stay = filled(R, function (k, p) { return theirs(k, p.r, p.c, ""); }), values = {};
        if (!stay.length) return [o];
        filled(R, function (k, p) { if (stay.indexOf(k) < 0) values[p.r + "," + p.c] = ""; });
        kept = kept.concat(stay);
        return setOps(values);
      },
      merge: function (o) {  // it would empty the cells beside its first one
        var R = boxOf(o.range), stay = filled(R, function (k, p) { return (p.r !== R.r1 || p.c !== R.c1) && theirs(k, p.r, p.c, ""); });
        kept = kept.concat(stay);
        return stay.length ? [] : [o];
      },
      format: function (o) {
        var R = boxOf(o.range), keys = Object.keys(o).filter(function (x) { return x !== "op" && x !== "range"; }), boxes = [R];
        if (moved || "border" in o || !done.some(function (d) { return d.op === "format" && !("border" in d); })) return [o];
        for (var r = R.r1; r <= R.r2; r++) for (var c = R.c1; c <= R.c2; c++) {
          var k = key(r, c), f = sheet.fmt[k] || {};
          var changed = keys.some(function (x) {
            var gave = given(r, c, x), now = f[x] || null;
            return gave && !sameJson(now, gave[0]) && !sameJson(now, o[x] || null);
          });
          if (!changed) continue;
          if (kept.indexOf(k) < 0) kept.push(k);
          boxes = boxes.reduce(function (all, B) { return all.concat(holds(B, r, c) ? around(B, r, c) : [B]); }, []);
        }
        return boxes.map(function (B) { return copy(o, { range: boxName(B.r1, B.c1, B.r2, B.c2) }); });
      },
      rules: function (o, last) { return last && !sameJson(sheet.rules, last.rules) ? null : [o]; },
      col_width: function (o, last) { return last && last.col === o.col && sheet.cols[o.col] !== last.w ? null : [o]; },
      look: function (o, last) {  // each setting on its own
        var look = sheet.look || {}, stay = {};
        Object.keys(o).forEach(function (x) {
          if (!((x === "names" || x === "tables") && o[x] && last && last[x])) {
            if (x === "op" || !last || !(x in last) || x === "heights" || sameJson(look[x], last[x]) || last[x] === true && look[x] !== false) stay[x] = o[x];
            return;
          }
          var here = look[x] || {}, own = {};  // each name on its own
          Object.keys(o[x]).forEach(function (n) { if (!(n in last[x]) || sameJson(here[n] || null, last[x][n] || null)) own[n] = o[x][n]; });
          if (Object.keys(own).length) stay[x] = own;
        });
        return Object.keys(stay).length > 1 ? [stay] : null;
      },
      freeze: function (o, last) { return last && (sheet.freeze.rows !== (last.rows || 0) || sheet.freeze.cols !== (last.cols || 0)) ? null : [o]; },
      change_chart: function (o, last) {
        var ch = sheet.charts.filter(function (x) { return x.id === o.id; })[0];
        return !ch || last && !holdsAll(ch, last) ? null : [o];
      },
      delete_chart: function (o) {
        var ch = sheet.charts.filter(function (x) { return x.id === o.id; })[0], add = done.filter(function (d) { return d.op === "add_chart" && d.id === o.id; })[0];
        return !ch || add && !holdsAll(ch, add) ? null : [o];
      }
    };
    ops.forEach(function (o) {
      var k = LINES.exec(o.op), got = [o];
      if (k) {
        var row = k[2] === "row", at = row ? o.at - 1 : F.colIndex(o.at), n = o.n || 1;
        if (k[1] === "delete") {
          var stay = filled(row ? { r1: at, r2: at + n - 1, c1: 0, c2: MAX_COLS } : { r1: 0, r2: MAX_ROWS, c1: at, c2: at + n - 1 },
            function (c) { return !same(cells[c], left ? left[c] : ""); });
          if (stay.length) { kept = kept.concat(stay); return; }
        }
        var m = lineMove(o);
        cells = moveCells(cells, m, sheet.name);
        if (left) left = moveCells(left, m, sheet.name);
        moved = true;
      } else if (play[o.op]) got = play[o.op](o, done.filter(function (d) { return d.op === o.op && (d.id === o.id) && (d.col === o.col); }).pop());
      if (got) out = out.concat(got); else kept.push(o.op);
    });
    return { ops: out, kept: kept };
  }

  var api = { mover: mover, band: band, bandName: bandName, boxOf: boxOf, lineMove: lineMove, moveFormula: moveFormula, moveOps: moveOps, moveStep: moveStep, moveSteps: moveSteps, sheetsIn: sheetsIn, followOther: followOther, namesSheet: namesSheet, mine: mine };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.sheetMoves = api;
})(this);
