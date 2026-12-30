/* Pivot tables of a sheet: one formula, =PIVOT(source, "rows", "Category", "columns", "Date", "by", "month", "sum", "Total"),
   whose result spills right and down from its cell. source: the data with its header row (a range, or a table's name). Then
   words in pairs: a part's name and what it is about.
     rows F | columns F          a field: the column whose header is F
     by day | month | quarter | year,  order asc | desc,  heading "text"     about the field before them
     sum | count | distinct | average | min | max | share F     a value; heading "text" and sortby desc | asc (the rows by it) after it
     filter F V                  only the rows whose F shows V; again for each further V
   The result: a header row, the total row, then a row for each group.
   No DOM: window.sheetPivot in the page, module.exports under node; formula.js runs it. */
(function (root) {
  "use strict";
  var SUMMARIES = ["sum", "count", "distinct", "average", "min", "max", "share"], STEPS = ["day", "month", "quarter", "year"];
  var MAX_ROWS = 5000, MAX_COLS = 100;
  var WORDS = {
    en: { total: "Total", blank: "(empty)", sum: "Sum of {f}", count: "Count of {f}", distinct: "Distinct count of {f}", average: "Average of {f}", min: "Smallest {f}", max: "Largest {f}", share: "% of {f}" },
    hu: { total: "Összesen", blank: "(üres)", sum: "{f} összege", count: "{f} darabszáma", distinct: "{f} különböző értékei", average: "{f} átlaga", min: "{f} legkisebb", max: "{f} legnagyobb", share: "{f} aránya" }
  };

  /** The words after the source as {rows, columns: [{field, by, desc, heading}], values: [{field, how, heading, sort}],
   *  filters: [{field, values}]}; null when they do not make a pivot table. */
  function read(words) {
    var spec = { rows: [], columns: [], values: [], filters: [] }, last = null, i = 0;
    function text(v) { return v === null || v === undefined ? "" : String(v); }
    while (i < words.length) {
      var part = text(words[i]).toLowerCase(), about = text(words[i + 1]);
      if (i + 1 >= words.length) return null;
      if (part === "rows" || part === "columns") spec[part].push(last = { field: about });
      else if (SUMMARIES.indexOf(part) >= 0) spec.values.push(last = { field: about, how: part });
      else if (part === "filter") {
        if (i + 2 >= words.length) return null;
        var same = spec.filters.filter(function (x) { return x.field === about; })[0];
        if (!same) spec.filters.push(same = { field: about, values: [] });
        same.values.push(text(words[i + 2]));
        i++;
      }
      else if (!last) return null;
      else if (part === "by" && (about === "each" || STEPS.indexOf(about.toLowerCase()) >= 0)) last.by = about.toLowerCase();
      else if (part === "order") last.desc = about.toLowerCase() === "desc";
      else if (part === "heading") last.heading = about;
      else if (part === "sortby" && last.how) last.sort = about.toLowerCase() === "asc" ? "asc" : "desc";
      else return null;
      i += 2;
    }
    if (spec.columns.length > 1 || spec.columns.length && spec.values.length > 1) return null;
    return spec;
  }
  /** The formula of a pivot table; source: as a formula writes it. */
  function write(source, spec) {
    var out = [source];
    function say() { for (var i = 0; i < arguments.length; i++) out.push('"' + String(arguments[i]).replace(/"/g, '""') + '"'); }
    ["rows", "columns"].forEach(function (part) {
      spec[part].forEach(function (x) { say(part, x.field); if (x.by && x.by !== "each") say("by", x.by); if (x.desc) say("order", "desc"); if (x.heading) say("heading", x.heading); });
    });
    spec.values.forEach(function (x) { say(x.how, x.field); if (x.heading) say("heading", x.heading); if (x.sort) say("sortby", x.sort); });
    spec.filters.forEach(function (x) { x.values.forEach(function (v) { say("filter", x.field, v); }); });
    return "=PIVOT(" + out.join(",") + ")";
  }

  function isDate(v) { return typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v); }
  function isError(v) { return v !== null && typeof v === "object"; }
  /** A value as its group: a date by its month, quarter or year; every other value itself. */
  function groupOf(v, by) {
    if (v === null || v === "") return "";
    if (isError(v)) return v.error;
    if (!by || by === "each" || !isDate(v)) return v;
    if (by === "year") return +v.slice(0, 4);
    if (by === "quarter") return v.slice(0, 4) + " Q" + Math.ceil(+v.slice(5, 7) / 3);
    return v.slice(0, by === "month" ? 7 : 10);
  }
  function rank(v) { return v === "" ? 9 : typeof v === "number" ? 0 : typeof v === "string" ? 1 : 2; }
  var collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
  function compare(a, b) {
    var d = rank(a) - rank(b);
    return d || (typeof a === "string" ? collator.compare(a, b) : a < b ? -1 : a > b ? 1 : 0);
  }

  // What a value gathers over the rows of a group.
  function gatherer(how) { return { n: 0, sum: 0, min: Infinity, max: -Infinity, seen: how === "distinct" ? new Set() : null, filled: 0, error: null }; }
  function gather(g, v) {
    if (v === null || v === "") return;
    g.filled++;
    if (g.seen) g.seen.add(typeof v === "object" ? v.error : typeof v + v);
    if (isError(v)) { g.error = g.error || v; return; }
    if (typeof v !== "number") return;
    g.n++; g.sum += v;
    if (v < g.min) g.min = v;
    if (v > g.max) g.max = v;
  }
  function result(g, how, whole) {
    if (!g) return null;
    if (how === "count") return g.filled;
    if (how === "distinct") return g.seen.size;
    if (g.error) return g.error;
    if (how === "share") return whole && whole.sum ? g.sum / whole.sum : null;
    if (!g.n) return null;
    return how === "sum" ? g.sum : how === "average" ? g.sum / g.n : how === "min" ? g.min : g.max;
  }

  /** The pivot table of `table` (rows of values, the first its header): {rows, columns: [{field: its column in the source,
   *  how}] for each column of the result, heads: how many columns name the groups}; a string: the error it shows. */
  function build(table, spec, language) {
    var W = WORDS[language === "hu" ? "hu" : "en"], head = table[0].map(function (v) { return v === null ? "" : String(v); }), missing = false;
    function column(field) {
      var at = head.indexOf(field);
      if (at < 0) at = head.findIndex(function (x) { return x.trim().toLowerCase() === field.trim().toLowerCase(); });
      if (at < 0) missing = true;
      return at;
    }
    function name(x) { return x.heading || W[x.how].replace("{f}", function () { return x.field; }); }
    var rowFields = spec.rows.map(function (x) { return column(x.field); }), across = spec.columns[0], acrossAt = across ? column(across.field) : -1;
    var values = spec.values.map(function (x) { return { at: column(x.field), how: x.how }; });
    var filters = spec.filters.map(function (x) { return { at: column(x.field), keep: new Set(x.values) }; });
    if (missing) return "#REF!";

    var groups = new Map(), acrossKeys = new Map(), whole = { cells: new Map() };
    function cellOf(group, id) {
      var cell = group.cells.get(id);
      if (!cell) group.cells.set(id, cell = values.map(function (x) { return gatherer(x.how); }));
      return cell;
    }
    for (var r = 1; r < table.length; r++) {
      var row = table[r], keep = true, any = false;
      for (var c = 0; c < row.length && !any; c++) any = row[c] !== null && row[c] !== "";
      if (!any) continue;  // an empty line in the source is no group
      for (var f = 0; f < filters.length && keep; f++) { var v0 = row[filters[f].at]; keep = filters[f].keep.has(v0 === null ? "" : isError(v0) ? v0.error : String(v0)); }
      if (!keep) continue;
      var keys = rowFields.map(function (at, i) { return groupOf(row[at], spec.rows[i].by); }), id = JSON.stringify(keys), group = groups.get(id);
      if (!group) groups.set(id, group = { keys: keys, cells: new Map() });
      var acrossKey = across ? groupOf(row[acrossAt], across.by) : null;
      if (across && !acrossKeys.has(acrossKey)) acrossKeys.set(acrossKey, true);
      for (var j = 0; j < values.length; j++) {
        var v = row[values[j].at];
        gather(cellOf(group, "")[j], v); gather(cellOf(whole, "")[j], v);
        if (across) { gather(cellOf(group, acrossKey)[j], v); gather(cellOf(whole, acrossKey)[j], v); }
      }
    }

    var sortValue = spec.values.findIndex(function (x) { return x.sort; }), list = Array.from(groups.values());
    function figure(group, id, j) { var cell = group.cells.get(id); return cell ? result(cell[j], values[j].how, (whole.cells.get("") || [])[j]) : null; }
    if (!rowFields.length) list = [];
    list.sort(function (a, b) {
      if (sortValue >= 0) {
        var x = figure(a, "", sortValue), y = figure(b, "", sortValue), d = (typeof x === "number" ? x : -Infinity) - (typeof y === "number" ? y : -Infinity);
        if (d) return spec.values[sortValue].sort === "asc" ? d : -d;
      }
      for (var i = 0; i < a.keys.length; i++) {
        var k = compare(a.keys[i], b.keys[i]);
        if (k) return spec.rows[i].desc && a.keys[i] !== "" && b.keys[i] !== "" ? -k : k;
      }
      return 0;
    });
    var acrossList = Array.from(acrossKeys.keys()).sort(function (a, b) { var k = compare(a, b); return across.desc && a !== "" && b !== "" ? -k : k; });
    function label(v) { return v === "" ? W.blank : v; }
    var ids = values.length ? [""].concat(acrossList) : [], heads = Math.max(rowFields.length, 1);
    var top = rowFields.length ? spec.rows.map(function (x) { return x.heading || x.field; }) : [""];
    var columns = top.map(function () { return null; });
    ids.forEach(function (key, at) { values.forEach(function (x, j) { top.push(at ? label(key) : name(spec.values[j])); columns.push({ field: x.at, how: x.how }); }); });
    if (!values.length && across) top = top.concat(acrossList.map(label));
    function line(names, group) {
      var out = names.slice();
      ids.forEach(function (key) { values.forEach(function (x, j) { out.push(figure(group, key, j)); }); });
      while (out.length < top.length) out.push(null);
      return out;
    }
    var totalName = [W.total];
    while (totalName.length < heads) totalName.push(null);
    var rows = [top, line(totalName, whole)].concat(list.map(function (group) { return line(group.keys.map(label), group); }));
    if (rows.length > MAX_ROWS || top.length > MAX_COLS) return "#SPILL!";
    return { rows: rows, columns: columns, heads: heads };
  }

  var api = { read: read, write: write, build: build, SUMMARIES: SUMMARIES, STEPS: STEPS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.sheetPivot = api;
})(this);
