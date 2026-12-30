/* The dashboard editor's pure rules, apart from the DOM so tests run them in node:
 *   words: a layout's texts ("**bold**, *italic*, [a link](https://…), {a figure}") as runs, and runs written back;
 *   tiles: where a block of the layout is, what a new one starts with, how wide it is, where its bar stands;
 *   filters: which rows one keeps, which one a chart's value sets; files: rows as CSV and as tab-separated text.
 * window.dashLogic = { TOKEN, protect, reveal, readRuns, parseRuns, writeRuns, placeOf, widthOf, setWidth, copyOf, dropPlace, barPlace,
 *   num, valueColumns, fieldsOf, starterTile, setSource, starterFilter, applyFilter, dropParam, inRange, filterFor, separated }. */
(function () {
  "use strict";

  // ------------------------------------------------------------------ words
  // A backslash keeps a sign of the markup a plain character: \* \[ \] \{ (and before those, \\ is one backslash).
  var SIGNS = "*[]{", HELD = "\ue000\ue001\ue002\ue003"; // a held sign, while the markup is read
  var TOKEN = /\{(param:)?([A-Za-z_]\w*)\}/g; // a figure's or a filter's value in a text
  var MARKS = /\*\*\*([^*]+)\*\*\*|\*\*([^*]+)\*\*|\*([^*]+)\*|\[([^\]]{1,500})\]\(((?:https?:\/\/|mailto:)[^)\s]{1,2000})\)/; // the lengths: a long row of "[" is not read to its end from each

  /** The text with its backslashed signs held, so that only the markup's own are left. signs: "{" where a text has no
   *  marks (a title), else all. */
  function protect(text, signs) {
    return String(text).replace(/(?<!\\)(\\+)([*[\]{])/g, function (all, slashes, sign) {
      if ((signs || SIGNS).indexOf(sign) < 0) return all;
      var half = slashes.slice(0, slashes.length >> 1);
      return half + (slashes.length % 2 ? HELD[SIGNS.indexOf(sign)] : sign);
    });
  }
  function reveal(text) { return text.replace(/[\ue000-\ue003]/g, function (c) { return SIGNS[HELD.indexOf(c)]; }); }

  /** One paragraph as runs: [{text} or {token: "{orders}"}, each with bold, italic, href when it has them].
   *  marks: false for a text with figures only (a title). */
  function parseRuns(text, marks) { return readRuns(protect(text, marks === false ? "{" : null), marks); }
  /** The same of a text already protected. */
  function readRuns(text, marks) {
    var runs = [];
    function leaf(part, look) {
      var last = 0;
      part.replace(TOKEN, function (token, isParam, name, at) {
        if (at > last) runs.push(Object.assign({ text: reveal(part.slice(last, at)) }, look));
        runs.push(Object.assign({ token: token }, look));
        last = at + token.length;
      });
      if (last < part.length) runs.push(Object.assign({ text: reveal(part.slice(last)) }, look));
    }
    function read(part, look) {
      var next = new RegExp(MARKS, "g"), done = 0, m;
      while (marks !== false && (m = next.exec(part))) {
        leaf(part.slice(done, m.index), look);
        var more = m[1] ? { bold: true, italic: true } : m[2] ? { bold: true } : m[3] ? { italic: true } : { href: m[5] };
        read(m[1] || m[2] || m[3] || m[4], Object.assign({}, look, more));
        done = next.lastIndex;
      }
      leaf(part.slice(done), look);
    }
    read(text, {});
    return runs;
  }

  function sameLook(a, b) { return !a.bold === !b.bold && !a.italic === !b.italic && (a.href || "") === (b.href || ""); }
  /** Neighbours of one look as one run, empty ones gone. */
  function joined(runs) {
    var out = [];
    runs.forEach(function (run) {
      var before = out[out.length - 1];
      if (run.text === "") return;
      if (before && before.text != null && run.text != null && sameLook(before, run)) before.text += run.text;
      else out.push(Object.assign({}, run));
    });
    return out;
  }
  /** Runs as the layout stores them: as typed where that reads back the same, else with backslashes. */
  function writeRuns(runs, marks) {
    runs = joined(runs);
    var plain = emit(runs, false, marks);
    return JSON.stringify(shape(parseRuns(plain, marks))) === JSON.stringify(shape(runs)) ? plain : emit(runs, true, marks);
  }
  function shape(runs) { return joined(runs).map(function (r) { return [r.text, r.token, !!r.bold, !!r.italic, r.href || ""]; }); }
  function emit(runs, escape, marks) {
    var signs = marks === false ? /(?<!\\)(\\*)(\{)/g : /(?<!\\)(\\*)([*[\]{])/g, out = "";
    function add(piece, markup) { // a backslash of the text itself, right before a sign of the markup, is doubled
      if (markup) out = out.replace(/\\+$/, "$&$&");
      out += piece;
    }
    for (var i = 0; i < runs.length;) {
      // a link's words are one link, whatever marks its parts have; so are a mark's words and figures
      var link = marks !== false && runs[i].href, end = i;
      while (end < runs.length && (link ? runs[end].href === link : !runs[end].href || marks === false)) end++;
      if (link) add("[", true);
      while (i < end) {
        var first = runs[i], stars = marks === false ? "" : (first.bold ? "**" : "") + (first.italic ? "*" : "");
        if (stars) add(stars, true);
        for (; i < end && !runs[i].bold === !first.bold && !runs[i].italic === !first.italic; i++) {
          if (runs[i].token) add(runs[i].token, true);
          else add(escape ? runs[i].text.replace(signs, "$1$1\\$2") : runs[i].text);
        }
        if (stars) add(stars, true);
      }
      if (link) add("](" + link.replace(/[()\s]/g, function (c) { return "%" + c.charCodeAt(0).toString(16).toUpperCase(); }) + ")", true);
    }
    return out;
  }

  // ------------------------------------------------------------------ tiles
  /** A block by its path in the layout ("2", or "1.items.0" for a figure in a row): {list, index, block}, or null. */
  function placeOf(layout, path) {
    var steps = String(path).split("."), list = layout, block = null, index = -1;
    for (var i = 0; i < steps.length; i += 2) {
      index = +steps[i];
      if (!Array.isArray(list) || !list[index]) return null;
      block = list[index];
      if (i + 2 < steps.length) list = block.items;
    }
    return { list: list, index: index, block: block };
  }
  var WIDTHS = { text: "full", table: "full", chart: "half" }; // the blocks with a width, and the one they have by themselves
  function widthOf(block) { return WIDTHS[block.type] ? (block.width === "half" || block.width === "full" ? block.width : WIDTHS[block.type]) : null; }
  function setWidth(block, width) { if (width === WIDTHS[block.type]) delete block.width; else block.width = width; }

  /** A tile's copy: without its id, which names its value in the texts, once. */
  function copyOf(block) { return JSON.parse(JSON.stringify(block, function (key, value) { return key === "id" ? undefined : value; })); }
  /** Where a tile dragged to (x, y) goes among its neighbours: {index: it goes before that one, line: {left, top, width,
   *  height}}, the line beside the nearest one, across it where nothing stands next to it. boxes: their places. */
  function dropPlace(boxes, x, y) {
    var nearest = 0, least = Infinity;
    boxes.forEach(function (b, i) {
      var away = Math.pow(Math.max(b.left - x, 0, x - b.right), 2) + Math.pow(Math.max(b.top - y, 0, y - b.bottom), 2);
      if (away < least) { least = away; nearest = i; }
    });
    var box = boxes[nearest], inRow = boxes.some(function (b, i) { return i !== nearest && b.top < box.bottom && b.bottom > box.top; });
    var after = inRow ? x > (box.left + box.right) / 2 : y > (box.top + box.bottom) / 2;
    return { index: nearest + (after ? 1 : 0), line: inRow ? { left: after ? box.right : box.left, top: box.top, width: 0, height: box.bottom - box.top }
      : { left: box.left, top: after ? box.bottom : box.top, width: box.right - box.left, height: 0 } };
  }

  /** Where the selected tile's bar stands: beside, under or over the tile, or on it, wherever it hides the least. size: the
   *  bar's {width, height}; tile, room (what of the window it may use) and each of covered (what must stay readable): boxes. */
  function barPlace(size, tile, covered, room) {
    var gap = 8, right = tile.right - size.width;
    var places = [[tile.left, tile.top - size.height - gap], [right, tile.top - size.height - gap], [tile.left, tile.bottom + gap], [right, tile.bottom + gap],
      [right - 4, tile.top + 4], [right - 4, tile.bottom - size.height - 4], [tile.left + 4, tile.bottom - size.height - 4], [tile.right + gap, tile.top], [tile.left - size.width - gap, tile.top]];
    var best = null;
    places.forEach(function (place) {
      var left = Math.max(room.left, Math.min(place[0], room.right - size.width)), top = Math.max(room.top, Math.min(place[1], room.bottom - size.height));
      var hides = covered.reduce(function (sum, box) {
        var wide = Math.min(left + size.width, box.right) - Math.max(left, box.left), high = Math.min(top + size.height, box.bottom) - Math.max(top, box.top);
        return sum + (wide > 0 && high > 0 ? wide * high : 0);
      }, 0);
      if (!best || hides < best.hides) best = { left: left, top: top, hides: hides };
    });
    return { left: best.left, top: best.top };
  }

  /** A value as the charts and sums read it: NaN when it is no number. */
  function num(v) {
    if (typeof v === "number") return v;
    if (v == null || v === "") return NaN;
    var s = String(v).replace(/\s/g, "").replace(/,(\d{1,2})$/, ".$1").replace(/,/g, "");
    return +s;
  }
  /** The columns a chart can draw with this aggregation: a count takes any, the rest (none too) need numbers. */
  function valueColumns(columns, rows, agg) {
    if (agg === "count" || agg === "countDistinct" || !rows.length) return columns;
    return columns.filter(function (c) {
      return rows.map(function (r) { return r[c]; }).filter(function (v) { return v != null && v !== ""; }).slice(0, 200).some(function (v) { return !isNaN(num(v)); });
    });
  }
  function isNumber(v) { return typeof v === "number" || (typeof v === "string" && /^\s*[-+]?\d[\d\s]*([.,]\d+)?\s*$/.test(v)); }
  function isYear(v) { return /^(19|20)\d\d$/.test(String(v)); }
  function isDate(v) { return /^\d{4}-\d\d(-\d\d)?/.test(String(v)) || isYear(v); }
  /** What a source's columns are good for: {label (names the rows), numbers, dated (the label is a date)}. */
  function fieldsOf(columns, rows) {
    function all(column, test) {
      var values = rows.slice(0, 200).map(function (r) { return r[column]; }).filter(function (v) { return v != null && v !== ""; });
      return values.length > 0 && values.every(test);
    }
    var numbers = columns.filter(function (c) { return all(c, isNumber) && !all(c, isYear); });
    var label = columns.filter(function (c) { return numbers.indexOf(c) < 0; })[0] || columns[0];
    return { label: label, numbers: numbers, dated: label != null && all(label, isDate) };
  }
  /** A new tile with fields that show something at once. kind: text, kpi, chart or table; from: {id, title, columns, rows}. */
  function starterTile(kind, from, words) {
    if (kind === "text") return { type: "text", text: words };
    var fields = fieldsOf(from.columns, from.rows), number = fields.numbers[0];
    if (kind === "kpi") {
      return { label: number || from.title, source: from.id, field: number || fields.label, agg: number ? "sum" : "count", format: number ? "number" : "int" };
    }
    if (kind === "table") {
      return { type: "table", title: from.title, source: from.id, columns: from.columns.slice(0, 8).map(function (c) {
        return fields.numbers.indexOf(c) >= 0 ? { field: c, format: "number" } : { field: c };
      }) };
    }
    var names = from.rows.map(function (r) { return String(r[fields.label]); }), repeated = new Set(names).size < names.length;
    var chart = { type: "chart", kind: fields.dated ? "line" : "bar", title: from.title, source: from.id, x: fields.label, y: number || fields.label };
    if (!number) chart.agg = "count"; else if (repeated) chart.agg = "sum";
    return chart;
  }
  /** The tile reads another source: its fields stay where that one has them, else it starts again with that one's. */
  function setSource(block, kind, from) {
    function has(column) { return from.columns.indexOf(column) >= 0; }
    var used = kind === "chart" ? [block.x].concat(block.y) : kind === "kpi" ? [block.field] : (block.columns || []).map(function (c) { return c.field; });
    block.source = from.id;
    if (!used.every(has)) {
      var fresh = starterTile(kind, from);
      ["x", "y", "field", "agg", "columns"].forEach(function (key) { if (key in fresh) block[key] = fresh[key]; else delete block[key]; });
      delete block.labels; delete block.delta;
    }
    if (block.sort && !has(block.sort.replace(/^-/, ""))) delete block.sort;
    if (block.key && !has(block.key)) delete block.key;
    Object.keys(block.where || {}).forEach(function (column) { if (!has(column)) delete block.where[column]; });
    if (block.where && !Object.keys(block.where).length) delete block.where;
  }
  // ------------------------------------------------------------------ filters
  /** A filter on a column, a date range where rows (when given) have days in it. params: the names in use; one of the same
   *  column takes a number. */
  function starterFilter(source, column, params, rows) {
    var base = String(column).replace(/\W+/g, "_").replace(/^(?=\d)|^$/, "f_"), param = base;
    for (var n = 2; params.indexOf(param) >= 0 || params.indexOf(param + "_to") >= 0; n++) param = base + n;
    var made = { param: param, label: String(column), options: { source: source, field: column } };
    var days = (rows || []).slice(0, 200).map(function (r) { return r[column]; }).filter(function (v) { return v != null && v !== ""; });
    if (days.length && days.every(function (v) { return /^\d{4}-\d\d-\d\d/.test(String(v)); })) { made.input = "daterange"; made.to = param + "_to"; }
    return made;
  }
  /** The day, month or year a value names, as far as it names it ("2026-01-05", "2026-01", "2026"), or "". */
  function dayOf(value) {
    if (value == null || value === "") return "";
    var iso = /^\d{4}(-\d\d){0,2}(?!\d)/.exec(String(value));
    if (iso) return iso[0];
    var at = new Date(typeof value === "number" ? value * (Math.abs(value) < 1e12 ? 1000 : 1) : value);
    return isNaN(at) ? "" : [at.getFullYear(), ("0" + (at.getMonth() + 1)).slice(-2), ("0" + at.getDate()).slice(-2)].join("-");
  }
  /** Whether a date lies from one day to another, both included; "" leaves that end open. A month is in when a day of it is. */
  function inRange(value, from, to) {
    var day = dayOf(value);
    return !!day && (!from || day >= String(from).slice(0, day.length)) && (!to || day <= String(to).slice(0, day.length));
  }
  /** The filter a value of this source's column sets: the one offering that column's values, or the one its tiles follow there. */
  function filterFor(layout, source, column) {
    var filters = [], followed = {};
    (function look(blocks) {
      (blocks || []).forEach(function (block) {
        if (block.type === "filters") { filters = filters.concat(block.items || []); return; }
        var value = block.source === source && block.where && block.where[column];
        if (typeof value === "string") followed[value] = true;
        look(Array.isArray(block.items) ? block.items : []);
      });
    })(layout);
    return filters.filter(function (f) { return f.input === "text" || !f.input || f.input === "select"; }).filter(function (f) {
      var from = f.options;
      return followed["{" + f.param + "}"] || (from && !Array.isArray(from) && from.source === source && from.field === column);
    })[0] || null;
  }
  /** Every tile that reads the filter's source, and has no filter on that column yet, follows it from now on. */
  function applyFilter(blocks, filter) {
    blocks.forEach(function (block) {
      if (block.source === filter.options.source && !(block.where && filter.options.field in block.where)) {
        block.where = Object.assign({}, block.where);
        block.where[filter.options.field] = filter.to ? { from: "{" + filter.param + "}", to: "{" + filter.to + "}" } : "{" + filter.param + "}";
      }
      if (block.type !== "filters" && Array.isArray(block.items)) applyFilter(block.items, filter);
    });
  }
  /** No filter sets param any more: nothing follows it. */
  function dropParam(blocks, param) {
    blocks.forEach(function (block) {
      Object.keys(block.where || {}).forEach(function (column) {
        var value = block.where[column], range = value && typeof value === "object";
        if (range) ["from", "to"].forEach(function (end) { if (value[end] === "{" + param + "}") delete value[end]; });
        if (range ? !Object.keys(value).length : value === "{" + param + "}") delete block.where[column];
      });
      if (block.where && !Object.keys(block.where).length) delete block.where;
      if (block.type !== "filters" && Array.isArray(block.items)) dropParam(block.items, param);
    });
  }

  // ------------------------------------------------------------------ files
  /** Text a spreadsheet would run as a formula is kept as text by an apostrophe; a number stays one, its sign too. */
  function inert(text) { return /^[=+\-@\t\r\n\uff1d\uff0b\uff0d\uff20]/.test(text) && !/^[-+]?\d[\d\s.,]*(e[-+]?\d+)?\s*%?$/i.test(text) ? "'" + text : text; }
  /** Rows ({columns, rows}) as text. ",": RFC 4180, a cell with a comma, a quote or a line break in quotes (its quotes
   *  doubled), CRLF between lines; "\t": to paste, a cell's own tabs and line breaks as spaces. */
  function separated(table, separator) {
    var columns = table.columns && table.columns.length ? table.columns : Object.keys((table.rows || [])[0] || {});
    function cell(value) {
      var text = inert(value == null ? "" : typeof value === "object" ? JSON.stringify(value) : String(value));
      if (separator === "\t") return text.replace(/[\t\n\r]+/g, " ");
      return /[",\n\r]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
    }
    return [columns].concat((table.rows || []).map(function (row) { return columns.map(function (column) { return row[column]; }); }))
      .map(function (line) { return line.map(cell).join(separator); }).join(separator === "\t" ? "\n" : "\r\n");
  }

  /** The separator of a file the user gives, told as the sheet's import tells it (sniff in sheet/xlsx.js): the one of
   *  , ; and tab that most of the first 30 filled lines hold as often as the first line; own when that line has none. */
  function separatorOf(text, own) {
    var counts = [], count = {}, quoted = false, filled = false, best = own, bestScore = -1;
    for (var i = 0, lines = 0; i <= text.length && lines < 30; i++) {
      var c = text[i];
      if (c === '"') quoted = !quoted;
      if (c === undefined || (!quoted && (c === "\n" || c === "\r"))) {
        if (filled) counts.push(count);
        if (c !== "\r" || text[i + 1] !== "\n") lines++;
        count = {}; filled = false;
      } else {
        filled = true;
        if (!quoted) count[c] = (count[c] || 0) + 1;
      }
    }
    [",", ";", "\t"].forEach(function (separator) {
      var first = counts.length && counts[0][separator];
      if (!first) return;
      var score = counts.filter(function (line) { return line[separator] === first; }).length / counts.length * 1000 + first;
      if (score > bestScore) { bestScore = score; best = separator; }
    });
    return best;
  }
  /** A file the user gives, read ({table}) and as the dashboard's reader takes it ({text}, cells separated by own). In
   *  a file separated by ; or tab a comma is the decimal comma: a column that is mostly numbers gets points, with no
   *  space between thousands (the reader takes "1 234,567" for a million). read: parseDelimited. */
  function givenTable(text, own, read) {
    var separator = separatorOf(text, own), table = read(text, separator), changed = separator !== own;
    var number = separator === ";" ? /^[-+]?(\d+|\d{1,3}(\s\d{3})+|(?=,\d))(,\d*)?(e[-+]?\d+)?$/i : /^[-+]?(\d+|\d{1,3}(\s\d{3})+|(?=[.,]\d))([.,]\d*)?(e[-+]?\d+)?$/i;
    function isNumber(cell) { return number.test(cell) && !/^[-+]?0\d/.test(cell); } // 01,5: a code, not a number
    if (separator !== ",") table.columns.forEach(function (column) {
      var filled = 0, numbers = [];
      table.rows.forEach(function (row) {
        var cell = (row[column] || "").trim();
        if (cell) filled++;
        if (cell && isNumber(cell)) numbers.push(row);
      });
      if (numbers.length * 2 <= filled) return;
      numbers.forEach(function (row) {
        if (row[column].indexOf(",") < 0) return;
        row[column] = row[column].replace(/\s/g, "").replace(",", ".");
        changed = true;
      });
    });
    if (!changed) return { table: table, text: text };
    function cellText(value) { return value == null ? "" : /[",\t\n\r]/.test(value) ? '"' + value.replace(/"/g, '""') + '"' : value; }
    var lines = [table.columns].concat(table.rows.map(function (row) { return table.columns.map(function (column) { return row[column]; }); }));
    return { table: table, text: lines.map(function (line) { return line.map(cellText).join(own); }).join("\n") + "\n" };
  }

  window.dashLogic = { TOKEN: TOKEN, protect: protect, reveal: reveal, readRuns: readRuns, parseRuns: parseRuns, writeRuns: writeRuns, placeOf: placeOf,
    widthOf: widthOf, setWidth: setWidth, copyOf: copyOf, dropPlace: dropPlace, barPlace: barPlace, num: num, valueColumns: valueColumns, starterTile: starterTile, setSource: setSource, starterFilter: starterFilter, applyFilter: applyFilter, dropParam: dropParam,
    inRange: inRange, filterFor: filterFor, separated: separated, givenTable: givenTable };
})();
