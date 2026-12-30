/* Pivot tables made and changed by hand: the menu's items (suggested ones, an empty one, each on a new sheet) and the card
 * with the four parts of one: rows, columns, values, filters. Every change writes the =PIVOT(...) formula (pivot.js) anew.
 * window.sheetPivotCard(app) -> {items(), here(), open(cell), sync()} */
window.sheetPivotCard = function (app) {
  "use strict";
  var kit = window.kit, h = kit.h, S = app.S, fill = app.fill, key = app.key, Pivot = window.sheetPivot;
  var W = app.words({
    en: { title: "Pivot table", suggested: "Suggested, on a new sheet", create: "Create pivot table", edit: "Edit pivot table", sheet: "Pivot table", sumBy: "Sum of {v} by {f}", countBy: "Count of {v} by {f}", sumByMonth: "Sum of {v} by month",
      noData: "Select data with a header row first", data: "Data: {r}", rows: "Rows", columns: "Columns", values: "Values", filters: "Filters", add: "Add a field to: {p}", drop: "Remove {f}", order: "Order", asc: "Ascending", desc: "Descending", heading: "Heading", dates: "Group dates by",
      by_each: "Each value", by_day: "Day", by_month: "Month", by_quarter: "Quarter", by_year: "Year", summarize: "Summarize by", how_sum: "Sum", how_count: "Count", how_distinct: "Distinct count", how_average: "Average", how_min: "Smallest", how_max: "Largest", how_share: "% of total",
      sortRows: "Sort rows by this", sortNo: "Don't sort", all: "All values", only: "Keep selected values", selectAll: "Select all", blank: "(empty)", one: "With a field in Columns, a pivot table shows one value.", hand: "This formula is written by hand: change it in the cell.", more: "The first {n} of {m} values" },
    hu: { title: "Kimutatás", suggested: "Javasolt, új munkalapon", create: "Kimutatás létrehozása", edit: "Kimutatás szerkesztése", sheet: "Kimutatás", sumBy: "{v} összege, {f} szerint", countBy: "{v} darabszáma, {f} szerint", sumByMonth: "{v} összege havonta",
      noData: "Előbb jelölj ki adatokat fejlécsorral", data: "Adatok: {r}", rows: "Sorok", columns: "Oszlopok", values: "Értékek", filters: "Szűrők", add: "Mező hozzáadása ide: {p}", drop: "{f} eltávolítása", order: "Sorrend", asc: "Növekvő", desc: "Csökkenő", heading: "Fejléc", dates: "Dátumok csoportosítása",
      by_each: "Minden érték", by_day: "Nap", by_month: "Hónap", by_quarter: "Negyedév", by_year: "Év", summarize: "Összesítés", how_sum: "Összeg", how_count: "Darab", how_distinct: "Különböző értékek", how_average: "Átlag", how_min: "Legkisebb", how_max: "Legnagyobb", how_share: "Az összes %-a",
      sortRows: "Sorok rendezése e szerint", sortNo: "Nincs rendezés", all: "Minden érték", only: "Csak a kijelölt értékek", selectAll: "Mind kijelölése", blank: "(üres)", one: "Ha van mező az Oszlopoknál, a kimutatás egy értéket mutat.", hand: "Ezt a képletet kézzel írták: a cellában módosítható.", more: "{m} értékből az első {n}" }
  });
  function shown(s, r, c) { var k = key(r, c); return app.display(s, k, app.valueOf(s, k)); }
  function quoted(name) { return /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) && !/^[A-Za-z]{1,3}\d+$/.test(name) ? name : "'" + name.replace(/'/g, "''") + "'"; }

  /** =PIVOT(source, "word", …) -> {source, spec}; null when a part of it is no plain text. */
  function parse(formula) {
    var m = /^=PIVOT\(\s*('(?:[^']|'')*'!?[^,"]*|[^,"']+?)\s*((?:,\s*"(?:[^"]|"")*"\s*)*)\)\s*$/i.exec(formula), words = [];
    if (!m) return null;
    m[2].replace(/"((?:[^"]|"")*)"/g, function (all, text) { words.push(text.replace(/""/g, '"')); return all; });
    var spec = Pivot.read(words);
    return spec && { source: m[1], spec: spec };
  }
  /** The source as {s, R}, R with the header row. */
  function sourceOf(text, home) {
    var named = app.tables.range(text, true);
    if (named) return { s: app.byName(named.sheet), R: named };
    var cut = text.lastIndexOf("!"), s = cut < 0 ? home : app.byName(text.slice(0, cut).replace(/^'|'$/g, "").replace(/''/g, "'")), R = app.parseRange(text.slice(cut + 1).replace(/\$/g, "").toUpperCase());
    return s && R ? { s: s, R: R } : null;
  }
  /** The fields of a source: [{name, c, kind: "number" | "date" | "text"}], by its first 200 rows. */
  function fields(src) {
    var out = [];
    for (var c = src.R.c1; c <= src.R.c2; c++) {
      var name = shown(src.s, src.R.r1, c), kinds = {}, n = 0;
      if (!name || out.some(function (f) { return f.name === name; })) continue;
      for (var r = src.R.r1 + 1; r <= Math.min(src.R.r2, src.R.r1 + 200); r++) { var v = app.valueOf(src.s, key(r, c)); if (v === null || v === "") continue; n++; kinds[typeof v === "number" ? "number" : app.isDate(v) ? "date" : "text"] = 1; }
      out.push({ name: name, c: c, kind: n && !kinds.text && !kinds.date ? "number" : n && !kinds.text && !kinds.number ? "date" : "text" });
    }
    return out;
  }
  /** What a new pivot table is made from: the table the active cell is in, the selection, else the sheet's data. */
  function dataHere() {
    var s = S(), t = app.tables.at(s, app.sr, app.sc), R = t ? t.R : app.selUsed();
    if (!t && R.r2 - R.r1 < 1) { var end = app.dataEnd(s); R = { r1: Math.max(0, app.hdrRow(s)), c1: 0, r2: end.r, c2: end.c }; }
    if (R.r2 <= R.r1 || R.c2 < R.c1) return null;
    var name = t ? t.name : quoted(s.name) + "!$" + app.colName(R.c1) + "$" + (R.r1 + 1) + ":$" + app.colName(R.c2) + "$" + (R.r2 + 1);
    return { s: s, R: R, text: name };
  }
  function empty() { return { rows: [], columns: [], values: [], filters: [] }; }
  /** Up to four ready-made ones for a source. */
  function suggestions(src) {
    var all = fields(src), numbers = all.filter(function (f) { return f.kind === "number"; }), date = all.filter(function (f) { return f.kind === "date"; })[0];
    var texts = all.filter(function (f) {  // a column that repeats itself is worth grouping by
      var seen = {}, n = 0, rows = Math.min(src.R.r2, src.R.r1 + 200) - src.R.r1;
      if (f.kind !== "text") return false;
      for (var r = 1; r <= rows; r++) { var t = shown(src.s, src.R.r1 + r, f.c); if (!seen[t]) { seen[t] = 1; n++; } }
      return n < rows && n > 0;
    }), value = numbers[numbers.length - 1], out = [];
    texts.slice(0, 2).forEach(function (f) { out.push([fill(value ? W.sumBy : W.countBy, { v: (value || f).name, f: f.name }), { rows: [{ field: f.name }], values: [{ field: (value || f).name, how: value ? "sum" : "count" }] }]); });
    if (date && value) out.push([fill(W.sumByMonth, { v: value.name }), { rows: [{ field: date.name, by: "month" }], values: [{ field: value.name, how: "sum" }] }]);
    if (date && value && texts[0]) out.push([fill(W.sumBy, { v: value.name, f: texts[0].name + " × " + W.by_month.toLowerCase() }), { rows: [{ field: texts[0].name }], columns: [{ field: date.name, by: "month" }], values: [{ field: value.name, how: "sum" }] }]);
    return out.map(function (x) { return { label: x[0], spec: Object.assign(empty(), x[1]) }; });
  }
  function make(src, spec) {
    app.addSheet(W.sheet, [[Pivot.write(src.text, spec)]]).then(function (s) {
      if (!s) return;
      app.doEdit(s, [{ op: "freeze", rows: 2, cols: 0 }], false);  // part of making the sheet: no undo step of its own
      app.autofit(0, Math.min(app.usedCells(s).c + 20, app.used(s).c), true);
      open("A1");
    });
  }
  function items() {
    var src = dataHere(), list = src ? suggestions(src) : [];
    return (list.length ? [{ hint: W.suggested }] : []).concat(list.map(function (x) { return { label: x.label, onClick: function () { make(src, x.spec); } }; }), [{ sep: true }, { icon: "plus", label: W.create, onClick: function () { if (src) make(src, empty()); else kit.toast(W.noData, 0, "error"); } }]);
  }
  /** The pivot table the active cell is in. */
  function here() { return app.pivotAt(S(), app.sr, app.sc); }

  // ---- the card
  var at = null;  // {id, key, unfolded: the field whose settings are open}
  function open(cell) { at = { id: S().id, key: cell, unfolded: null }; draw(); }
  function draw() {
    var s = S(), formula = String(s.cells[at.key] || ""), got = parse(formula), src = got && sourceOf(got.source, s), body = h("div", { "class": "sh-card-b sh-pv" });
    app.cards.open("pivot", W.title, body, null, { sig: function () { return S().id + "|" + S().cells[at.key]; }, run: function () { if (S().id === at.id && app.pivots(S()).some(function (p) { return p.key === at.key; })) draw(); else app.cards.close(); } });
    if (!got || !src) return body.appendChild(h("p", { "class": "sh-muted", text: W.hand }));
    var spec = got.spec, list = fields(src);
    function write() { app.doEdit(s, [{ op: "set", range: at.key, values: [[Pivot.write(got.source, spec)]] }], [{ op: "set", range: at.key, values: [[formula]] }]); if (!app.trying) draw(); }
    function select(label, options, now, put) {
      var el = h("select", { "class": "kit-select", "aria-label": label }, options.map(function (o) { return h("option", { value: o[0], text: o[1] }); }));
      el.value = now; el.addEventListener("change", function () { put(el.value); write(); });
      return h("label", { "class": "sh-rp-row" }, [h("span", { text: label }), el]);
    }
    function heading(x) {
      var el = h("input", { type: "text", "class": "sh-q-in", "data-most": "60", value: x.heading || "", placeholder: x.field, "aria-label": W.heading });
      function put() { x.heading = el.value.trim() || undefined; write(); }
      el.addEventListener("change", put);
      el.giveTyped = function () { var was = x.heading; if (el.value.trim() !== (was || "")) { put(); x.heading = was; } };
      return h("label", { "class": "sh-rp-row" }, [h("span", { text: W.heading }), el]);
    }
    function settings(part, x) {
      var field = list.filter(function (f) { return f.name === x.field; })[0], out = [];
      if (part === "values") return [select(W.summarize, Pivot.SUMMARIES.map(function (how) { return [how, W["how_" + how]]; }), x.how, function (v) { x.how = v; }),
        select(W.sortRows, [["", W.sortNo], ["asc", W.asc], ["desc", W.desc]], x.sort || "", function (v) { spec.values.forEach(function (y) { y.sort = undefined; }); x.sort = v || undefined; }), heading(x)];
      if (part === "filters") return [checklist(x, field)];
      if (field && field.kind === "date") out.push(select(W.dates, ["each"].concat(Pivot.STEPS).map(function (by) { return [by, W["by_" + by]]; }), x.by || "each", function (v) { x.by = v; }));
      out.push(select(W.order, [["", W.asc], ["1", W.desc]], x.desc ? "1" : "", function (v) { x.desc = !!v; }));
      return part === "rows" ? out.concat([heading(x)]) : out;
    }
    function checklist(x, field) {
      var values = {}, MOST = 500, box = h("div", { "class": "sh-flt-list" });
      for (var r = src.R.r1 + 1; field && r <= src.R.r2; r++) { var v = app.valueOf(src.s, key(r, field.c)), id = v === null ? "" : app.isErr(v) ? v.error : String(v); if (!(id in values)) values[id] = shown(src.s, r, field.c) || W.blank; }
      var ids = Object.keys(values).sort(function (a, b) { return values[a].localeCompare(values[b], app.L, { numeric: true }); }), kept = x.values.length ? x.values : ids.slice();
      function row(label, on, put) { var el = h("input", { type: "checkbox" }); el.checked = on; el.addEventListener("change", function () { put(el.checked); }); return h("label", null, [el, h("span", { text: label })]); }
      function keep(next) { if (!next.length) return draw(); x.values = next; write(); }  // none left: nothing to show, so the last one stays
      box.appendChild(row(W.selectAll, ids.every(function (id) { return kept.indexOf(id) >= 0; }), function (on) { keep(on ? ids.slice() : ids.slice(0, 1)); }));
      ids.slice(0, MOST).forEach(function (id) { box.appendChild(row(values[id], kept.indexOf(id) >= 0, function (on) { keep(on ? kept.concat([id]) : kept.filter(function (y) { return y !== id; })); })); });
      return h("div", { "class": "sh-flt sh-pv-f" }, [h("div", { "class": "sh-rp-l", text: W.only }), box, ids.length > MOST ? h("small", { "class": "sh-muted", text: fill(W.more, { n: MOST, m: ids.length }) }) : null]);
    }
    function part(name) {
      var full = name === "columns" && spec.columns.length || name === "values" && spec.columns.length && spec.values.length;
      var add = h("button", { type: "button", "class": "kit-btn", title: fill(W.add, { p: W[name] }), "aria-label": fill(W.add, { p: W[name] }), "aria-haspopup": "menu", html: kit.icon("plus"), onclick: function () {
        kit.menu(add, list.map(function (f) { return { label: f.name, onClick: function () {
          var x = { field: f.name };
          if (name === "values") x.how = f.kind === "number" ? "sum" : "count";
          else if (name === "filters") x.values = Object.keys(uniques(f));
          else if (f.kind === "date") x.by = "month";
          if (name === "columns") spec.values = spec.values.slice(0, 1);
          spec[name].push(x); at.unfolded = name + (spec[name].length - 1);
          write();
        } }; }));
      } });
      add.disabled = !!full || app.ro();
      body.appendChild(h("div", { "class": "sh-pv-h" }, [h("b", { text: W[name] }), add]));
      spec[name].forEach(function (x, i) {
        var id = name + i, wide = at.unfolded === id;
        var head = h("button", { type: "button", "class": "sh-pv-t", "aria-expanded": String(wide), text: x.field + (name === "values" ? " · " + W["how_" + x.how] : ""), onclick: function () { at.unfolded = wide ? null : id; draw(); var again = document.querySelector(".sh-pv-t[aria-expanded=true]"); if (again) again.focus(); } });
        body.appendChild(h("div", { "class": "sh-pv-c" }, [h("div", { "class": "sh-rp-rng" }, [head, app.ro() ? null : h("button", { type: "button", "class": "kit-btn", title: fill(W.drop, { f: x.field }), "aria-label": fill(W.drop, { f: x.field }), html: kit.icon("minus"), onclick: function () { spec[name].splice(i, 1); at.unfolded = null; write(); } })])].concat(wide && !app.ro() ? settings(name, x) : [])));
      });
    }
    function uniques(f) { var out = {}; for (var r = src.R.r1 + 1; r <= src.R.r2; r++) { var v = app.valueOf(src.s, key(r, f.c)); out[v === null ? "" : app.isErr(v) ? v.error : String(v)] = 1; } return out; }
    body.appendChild(h("p", { "class": "sh-muted", text: fill(W.data, { r: src.s.name + ", " + app.rangeName(src.R) }) }));
    ["rows", "columns", "values", "filters"].forEach(part);
    if (spec.columns.length) body.appendChild(h("p", { "class": "sh-muted", text: W.one }));
  }
  return { items: items, here: here, open: open, labels: W };
};
