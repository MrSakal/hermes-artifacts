/* hermes-artifacts dashboard components: the page drawn from a declarative `layout` in dashboard.json,
 * so the agent writes data and a short description instead of HTML and chart code each time.
 *
 *   "layout": [
 *     {"type": "header", "title": "Orders 2026", "subtitle": "{orders} orders so far"},
 *     {"type": "filters", "items": [{"param": "region", "label": "Region", "input": "select", "options": {"source": "regions", "field": "region"}}]},
 *     {"type": "kpis", "items": [{"id": "orders", "label": "Orders", "source": "monthly", "field": "orders", "agg": "sum", "format": "int"}]},
 *     {"type": "chart", "kind": "bar", "title": "Per month", "source": "monthly", "x": "month", "y": "value"},
 *     {"type": "table", "title": "By region", "source": "regions", "key": "region", "columns": [{"field": "region"}, {"field": "value", "format": "number", "bar": true}]},
 *     {"type": "text", "text": "**Note:** …"}
 *   ]
 *
 * A backslash keeps a sign of the texts' markup a plain character (dash-logic.js): \* \[ \] \{
 *
 * What the edit mode works on is marked too: a tile by its path in the layout (data-dash-tile="1.items.0"), the words of
 * a block by their field (data-dash-field) and what they may hold (data-dash-words: plain, figures, rich).
 *
 * Every value carries the marks Sources reads (data-source / data-field / data-where), so "where
 * numbers come from" works without the agent marking anything. Exposes window.dashLayout(layout, root, page).
 */
(function () {
  "use strict";
  var kit = window.kit;
  var h = kit.h, LOGIC = window.dashLogic;

  // ---------------------------------------------------------------- values
  var num = LOGIC.num;
  function lang() { return window.dashLocale; } // dashboard.json `lang`, else the locale Hermes runs in
  // The few words this file draws, in the app's language.
  var HU = /^hu\b/i.test(kit.content.lang || navigator.language || "");
  function w(en, hu) { return HU ? hu : en; }

  // Building an Intl formatter costs far more than using one: one per locale and format, kept.
  var formatters = {};
  function formatter(loc, f, make) {
    var key = (loc || "") + "|" + f;
    return formatters[key] || (formatters[key] = make());
  }
  function format(v, f) {
    if (v == null || v === "" || (typeof v === "number" && isNaN(v))) return "—";
    var loc = lang(), n = num(v);
    f = f || (typeof v === "number" ? "number" : "text");
    var m;
    if (f === "text") return String(v);
    var nf = function (o) { return formatter(loc, f, function () { return new Intl.NumberFormat(loc, o); }); };
    if (f === "int") return isNaN(n) ? String(v) : nf({ maximumFractionDigits: 0 }).format(n);
    if (f === "number") return isNaN(n) ? String(v) : nf({ maximumFractionDigits: 1 }).format(n);
    if ((m = /^number:(\d)$/.exec(f))) return isNaN(n) ? String(v) : nf({ minimumFractionDigits: +m[1], maximumFractionDigits: +m[1] }).format(n);
    if (f === "compact") return isNaN(n) ? String(v) : nf({ notation: "compact", maximumFractionDigits: 1 }).format(n);
    if (f === "percent") return isNaN(n) ? String(v) : nf({ style: "percent", maximumFractionDigits: 1 }).format(n);
    if (f === "percent100") return isNaN(n) ? String(v) : nf({ maximumFractionDigits: 1 }).format(n) + "%";
    if ((m = /^currency:([A-Z]{3})$/.exec(f))) return isNaN(n) ? String(v) : nf({ style: "currency", currency: m[1] }).format(n);
    if (f === "date" || f === "month" || f === "datetime") {
      var d = new Date(typeof v === "number" ? v * (v < 1e12 ? 1000 : 1) : String(v).length === 7 ? v + "-01" : v);
      if (isNaN(d)) return String(v);
      var o = f === "month" ? { year: "numeric", month: "short" } : f === "date" ? { year: "numeric", month: "short", day: "numeric" } : { dateStyle: "medium", timeStyle: "short" };
      return formatter(loc, f, function () { return new Intl.DateTimeFormat(loc, o); }).format(d);
    }
    return String(v);
  }

  /** A number too long for its place, in short ("1,2 Mrd Ft"); null: its format has no shorter one. */
  function shortForm(v, f) {
    var n = num(v), currency = (/^currency:([A-Z]{3})$/.exec(f || "") || [])[1], loc = lang();
    if (isNaN(n) || /^(text|date|month|datetime|percent|percent100)$/.test(f || (typeof v === "number" ? "number" : "text"))) return null;
    return currency ? formatter(loc, "short " + currency, function () { return new Intl.NumberFormat(loc, { style: "currency", currency: currency, notation: "compact", maximumFractionDigits: 1 }); }).format(n) : format(n, "compact");
  }

  // A figure is never cut: "1 234 5" reads as another number.
  var FIGURE_MIN_PX = 18, measuring = document.createElement("canvas").getContext("2d");
  /** el's figure in its box: smaller down to FIGURE_MIN_PX, then its short form if it has one (the whole one in the
   *  tooltip), then broken into lines. */
  function fitFigure(el, whole, brief) {
    function smaller() {
      el.style.fontSize = "";
      var over = el.scrollWidth, room = el.clientWidth;
      if (!room || over <= room) return true;
      var size = parseFloat(getComputedStyle(el).fontSize), fits = Math.floor(size * (room - 1) / over * 10) / 10;
      el.style.fontSize = Math.max(FIGURE_MIN_PX, fits) + "px";
      return fits >= FIGURE_MIN_PX;
    }
    el.classList.remove("c-breaks");
    if (brief) { el.firstChild.data = whole; el.removeAttribute("title"); }
    if (smaller()) return;
    if (brief) { el.firstChild.data = brief; el.title = whole; }
    if (!brief || !smaller()) el.classList.add("c-breaks");
  }
  window.dashFitFigure = fitFigure; // for the big numbers of a page of Hermes' own (dashboard.js)
  /** The widest of these words as a chart writes them, in px (an axis' labels; a value: bold). */
  function widestOf(words, bold) {
    measuring.font = (bold ? "600 " : "") + "11px " + (getComputedStyle(document.getElementById("dash-main") || document.body).getPropertyValue("--font-sans").trim() || "sans-serif");
    return words.reduce(function (most, text) { return Math.max(most, Math.ceil(measuring.measureText(text).width)); }, 0);
  }
  /** A name cut to `room` px, never a figure. */
  function cutName(name, room) {
    if (name.length * 12 <= room || widestOf([name]) <= room) return name; // no letter is wider than 12 px: not measured
    var n = name.length - 1;
    while (n > 1 && measuring.measureText(name.slice(0, n) + "…").width > room) n--; // in the font widestOf() just set
    return name.slice(0, n) + "…";
  }

  /** "{param}" inside a where value is the filter's current value. */
  function paramValue(v) {
    var m = typeof v === "string" && /^\{([A-Za-z_]\w*)\}$/.exec(v);
    if (!m) return v;
    var p = window.dash.params()[m[1]];
    return p == null ? "" : p;
  }
  var made = new WeakMap(), MADE_MAX = 60;
  /** What was made of these rows before (filtered, grouped, sorted…), as long as their source gives the same ones:
   *  a page's tiles mostly ask for the same, and a filter changed or a tile edited leaves most of it standing. */
  function remembered(rows, how, make) {
    var kept = made.get(rows);
    if (!kept) made.set(rows, kept = new Map());
    if (!kept.has(how)) {
      if (kept.size >= MADE_MAX) kept.clear();
      kept.set(how, make());
    }
    return kept.get(how);
  }
  /** A where's conditions that keep some rows out: {column, value} or, from one day to another, {column, from, to}. */
  function conditions(where) {
    var set = function (v) { return v !== "" && v != null; };
    return Object.keys(where || {}).map(function (column) {
      var value = where[column];
      return value && typeof value === "object" ? { column: column, from: paramValue(value.from), to: paramValue(value.to) } : { column: column, value: paramValue(value) };
    }).filter(function (c) { return set(c.value) || set(c.from) || set(c.to); }); // an empty filter = all rows
  }
  function filterRows(rows, where) {
    var conds = conditions(where);
    if (!conds.length) return rows;
    return remembered(rows, "where " + JSON.stringify(conds), function () {
      return rows.filter(function (r) {
        return conds.every(function (c) { return "value" in c ? String(r[c.column]) === String(c.value) : LOGIC.inRange(r[c.column], c.from, c.to); });
      });
    });
  }
  /** The row a figure is from, for its mark: the where's values; for a range, the value the row has (row: the first kept). */
  function whereAttr(where, row) {
    return conditions(where).filter(function (c) { return "value" in c || row; }).map(function (c) {
      return encodeURIComponent(c.column) + "=" + encodeURIComponent("value" in c ? c.value : row[c.column]);
    }).join("&") || null;
  }

  function figureOf(rows, agg, field) { return remembered(rows, "figure " + agg + " " + field, function () { return aggregate(rows, agg, field); }); }
  function aggregate(rows, agg, field) {
    var i, n = rows.length;
    switch (agg || "first") {
      case "sum": case "avg": case "min": case "max":
        // One pass over the numbers, in row order (a sum adds in the same order as before). A loop, not
        // Math.min.apply: that runs out of stack on a large source.
        var sum = 0, count = 0, lo = NaN, hi = NaN;
        for (i = 0; i < n; i++) {
          var x = num(rows[i][field]);
          if (isNaN(x)) continue;
          sum += x;
          if (!count++) { lo = hi = x; continue; }
          if (x < lo || (x === 0 && lo === 0 && 1 / x < 0)) lo = x; // Math.min: -0 below 0
          if (x > hi || (x === 0 && hi === 0 && 1 / hi < 0)) hi = x;
        }
        return agg === "sum" ? sum : agg === "avg" ? (count ? sum / count : NaN) : agg === "min" ? lo : hi;
      case "count": return n;
      case "countDistinct":
        var seen = new Set();
        for (i = 0; i < n; i++) seen.add(String(rows[i][field]));
        return seen.size;
      case "last": return n ? rows[n - 1][field] : null;
      default: return n ? rows[0][field] : null;
    }
  }

  /** Rows of a source after its where; the dataset's status alongside. */
  function rowsOf(spec) {
    var d = read(spec.source);
    var rows = d.status === "ok" ? (d.rows && d.rows.length ? d.rows : Array.isArray(d.data) ? d.data : d.value && typeof d.value === "object" ? [d.value] : []) : [];
    return { d: d, rows: filterRows(rows, spec.where), all: rows.length };
  }

  /** Group rows by x and aggregate each y. */
  function grouped(rows, x, ys, agg) {
    if (!agg) return rows;
    return remembered(rows, "groups " + JSON.stringify([x, ys, agg]), function () {
      var map = new Map();
      rows.forEach(function (r) { var k = r[x], group = map.get(k); if (group) group.push(r); else map.set(k, [r]); });
      return Array.from(map, function (e) {
        var o = {}; o[x] = e[0];
        ys.forEach(function (y) { o[y] = aggregate(e[1], agg, y); });
        return o;
      });
    });
  }

  function sortRows(rows, sort) {
    return sort ? remembered(rows, "sort " + sort, function () { return sorted(rows, sort); }) : rows;
  }
  function sorted(rows, sort) {
    var desc = sort[0] === "-", f = desc ? sort.slice(1) : sort;
    // Each row's key read once, not in every comparison.
    var keyed = rows.map(function (r) { return { r: r, n: num(r[f]), s: String(r[f]), none: r[f] == null || r[f] === "" }; });
    keyed.sort(function (a, b) {
      if (a.none || b.none) return a.none - b.none; // no value: last, whichever way it goes
      var c = !isNaN(a.n) && !isNaN(b.n) ? a.n - b.n : a.s.localeCompare(b.s);
      return desc ? -c : c;
    });
    return keyed.map(function (k) { return k.r; });
  }

  // ---------------------------------------------------------------- templates ("{kpi}" / "{param:x}")
  var values = {}, bare = {}, units = {}; // kpi id -> formatted value (with its unit), without it, the unit
  var allLabels = {};                     // a select filter's param -> its "all" choice in a sentence
  // The default "All" choice of a filter named "Region", in a sentence: "all regions" ("minden régió").
  function allOf(noun) {
    noun = String(noun || "").trim().toLowerCase();
    if (!noun) return w("all", "mind");
    if (HU) return "minden " + noun;
    return "all " + (/[^aeiou]y$/.test(noun) ? noun.slice(0, -1) + "ies" : /(s|x|z|ch|sh)$/.test(noun) ? noun + "es" : noun + "s");
  }
  /** A protected text (dash-logic.js) with its figures and filters filled in; each value goes to onValue too. */
  function fill(text, onValue) {
    return text.replace(LOGIC.TOKEN, function (m, isParam, name, at, all) {
      var value = valueOf(m, isParam, name, at, all);
      if (onValue) onValue(value);
      return value;
    });
  }
  function valueOf(m, isParam, name, at, all) {
    // a filter on its "all" choice reads as that choice in words ("orders in all regions"; the author's own label
    // for it when it has one), never as nothing ("orders in") nor as the bare "All"
    if (isParam) { var p = window.dash.params()[name]; return p == null || p === "" ? (allLabels[name] || "") : String(p); }
    if (values[name] == null) return "—";
    // "{area} m²" when the KPI's own unit is m²: the unit is written once.
    var u = units[name], after = all.slice(at + m.length).replace(/^\*+/, "").replace(/^\s+/, "");
    return u && after.slice(0, u.length) === u ? bare[name] : values[name];
  }
  /** Minimal inline markdown: **bold**, *italic*, [text](https://…). Text only, never HTML. */
  function inline(el, text) {
    var link = null;
    el.replaceChildren();
    LOGIC.readRuns(fill(LOGIC.protect(text))).forEach(function (run) {
      var node = document.createTextNode(run.text != null ? run.text : run.token);
      if (run.italic) node = h("em", {}, [node]);
      if (run.bold) node = h("strong", {}, [node]);
      if (!run.href) { el.appendChild(node); link = null; return; }
      if (!link || link.getAttribute("href") !== run.href) link = el.appendChild(h("a", { href: run.href, target: "_blank", rel: "noopener noreferrer" }));
      link.appendChild(node);
    });
  }
  /** A text of the layout whose words are edited in place: its element, marked with its field. The words being typed in
   *  are not drawn over. */
  function words(tag, cls, field, holds, text) {
    return h(tag, { "class": cls, "data-dash-field": field, "data-dash-words": holds, text: text == null ? null : text });
  }
  function typedIn(el) { return !!el.closest("[contenteditable=true]") || !!el.querySelector("[contenteditable=true]"); }

  /** Why a tile has no figures to show: {text, label, run} (the last two: what can be done about it), or null. */
  function short(words) { return words.length > 160 ? words.slice(0, 160).trim() + "…" : words; } // whole in Sources
  function trouble(spec, r) {
    var status = r.d.status, seeSource = { label: w("See the source", "Forrás megnyitása"), run: function () { page.openSource(spec.source); } };
    if (kit.content.thumb && status !== "ok") return { loading: true, text: "" }; // a card has no bridge: nothing to say of it
    if (status === "loading") return { loading: true, text: w("Loading: ", "Betöltés: ") + page.title(spec.source) };
    if (status === "connect") return { text: r.d.message, label: w("Allow", "Engedélyezés"), run: function () { page.approve(spec.source); } };
    if (status === "declined") return { text: r.d.message, label: w("Ask me again", "Kérdezd meg újra"), run: function () { page.retry(spec.source); } };
    if (status === "denied") return { text: w("Hermes may not use this connector here yet", "A Hermes itt még nem használhatja ezt a kapcsolatot"), label: w("See why", "Miért?"), run: seeSource.run };
    if (status !== "ok") return { text: w("Didn’t load: ", "Nem töltött be: ") + short(String(r.d.message || status)), label: w("See why", "Miért?"), run: seeSource.run };
    if (r.rows.length) return null;
    if (!r.all) return Object.assign({ text: w("The source has no rows", "A forrásban nincs sor") }, seeSource);
    if (!/"\{\w+\}"/.test(JSON.stringify(spec.where))) return Object.assign({ text: w("No row of the source fits this tile", "A forrás egyik sora sem való erre a csempére") }, seeSource);
    return { text: w("Nothing matches the filters", "Semmi nem felel meg a szűrőknek"), label: w("Reset the filters", "Szűrők alaphelyzetbe"), run: function () { window.dash.resetParams(); } };
  }
  function stateBox(why) {
    if (why.loading) return h("div", { "class": "c-skel", role: "status" }, [h("span", { text: why.text })]);
    return h("div", { "class": "dash-failed", role: "status" }, [h("span", { text: why.text }), why.label && !kit.content.thumb ? h("button", { type: "button", "class": "c-btn", text: why.label, onclick: why.run }) : null]);
  }

  // ---------------------------------------------------------------- blocks
  var builders = {}, EDGE = 8; // px a chart's words may reach into its card's padding

  builders.header = function (b) {
    var t = words("h1", "c-title", "title", "figures"), s = words("p", "c-sub", "subtitle", "rich");
    return { el: h("header", { "class": "c-header c-full" }, [t, s]), draw: function () {
      if (!typedIn(t)) t.textContent = LOGIC.reveal(fill(LOGIC.protect(b.title || kit.content.title || "", "{")));
      s.hidden = !b.subtitle;
      if (b.subtitle && !typedIn(s)) inline(s, b.subtitle);
    } };
  };

  builders.text = function (b) {
    var p = words("div", "c-text" + (b.width === "half" ? "" : " c-full"), "text", "rich");
    return { el: p, draw: function () {
      if (typedIn(p)) return;
      p.replaceChildren.apply(p, String(b.text || "").split(/\n{2,}/).map(function (para) { var e = h("p"); inline(e, para); return e; }));
    } };
  };

  builders.filters = function (b) {
    // data-comment-label: what a comment pick on a part is titled ("Region filter"; the row: "Filters")
    var named = function (f) { return w((f.label || f.param) + " filter", (f.label || f.param) + " szűrő"); };
    var bar = h("div", { "class": "c-filters c-full", "data-comment-label": (b.items || []).length === 1 ? named(b.items[0]) : w("Filters", "Szűrők") }), controls = [];
    (b.items || []).forEach(function (f, i) {
      var range = f.input === "daterange";
      var lab = h(range ? "div" : "label", { "class": "c-filter", role: range ? "group" : null, "aria-label": range ? f.label || f.param : null, "data-comment-label": named(f) },
        [words("span", null, "items." + i + ".label", "plain", f.label || f.param)]);
      var ctl;
      if (range) { lab.appendChild(rangeOf(f)); bar.appendChild(lab); return; }
      if (f.input === "text" || f.input === "number" || f.input === "date") {
        ctl = h("input", { type: f.input, placeholder: f.placeholder || "", "aria-label": f.label || f.param,
          pattern: f.pattern || null, min: f.min != null ? String(f.min) : null, max: f.max != null ? String(f.max) : null });
        var apply = function () {
          var v = ctl.value;
          if (ctl.validity && !ctl.validity.valid) return;
          if (v === shownValue(f.param) || unfinished(v)) return;
          var o = {}; o[f.param] = f.input === "number" ? (v === "" ? null : +v) : v;
          window.dash.setParams(o);
        };
        ctl.addEventListener("keydown", function (e) { if (e.key === "Enter") apply(); });
        if (f.input === "date") ctl.addEventListener("change", apply);
        else ctl.addEventListener("blur", apply);
      } else {
        ctl = h("select", { "class": "kit-select", "aria-label": f.label || f.param });
        if (f.all !== false) allLabels[f.param] = f.all || allOf(f.label || f.param);
        ctl.addEventListener("change", function () { var o = {}; o[f.param] = ctl.value === "" ? null : ctl.value; window.dash.setParams(o); });
      }
      ctl.setAttribute("data-comment-keep", ""); // the page's own control: a new comment's pin keeps off it (V6g: Reset)
      lab.appendChild(ctl);
      bar.appendChild(lab);
      controls.push({ f: f, ctl: ctl });
    });
    /** From one day to another: two params, so that a live query can take each. */
    function rangeOf(f) {
      var ends = [[f.param, w("From", "Ettől")], [f.to, w("To", "Eddig")]].map(function (end) {
        var ctl = h("input", { type: "date", "aria-label": end[1], title: end[1], "data-comment-keep": "" });
        controls.push({ f: { param: end[0] }, ctl: ctl });
        ctl.addEventListener("change", function () {
          var days = ends.map(function (input) { return input.value; }), next = {};
          if (days.some(unfinished)) return;
          if (days[0] && days[1] && days[0] > days[1]) days.reverse();
          ends.forEach(function (input, i) { input.value = days[i]; });
          next[f.param] = days[0]; next[f.to] = days[1];
          window.dash.setParams(next);
        });
        return ctl;
      });
      return h("div", { "class": "c-range" }, [ends[0], h("span", { "aria-hidden": "true", text: "–" }), ends[1]]);
    }
    function shownValue(param) { var v = window.dash.params()[param]; return v == null ? "" : String(v); }
    function unfinished(day) { return /^0/.test(day) && /^\d{4}-\d\d-\d\d$/.test(day); } // a year being typed: 0002, 0020
    if (b.reset !== false) {
      bar.appendChild(h("button", { type: "button", "class": "c-btn", "data-comment-keep": "", text: w("Reset", "Alaphelyzet"),
        onclick: function () { window.dash.resetParams(); } }));
    }
    return { el: bar, draw: function () {
      var p = window.dash.params();
      controls.forEach(function (c) {
        if (c.ctl.tagName === "SELECT") {
          var opts = c.f.options;
          var list = Array.isArray(opts) ? opts : opts && opts.source ? (function () {
            var r = rowsOf({ source: opts.source });
            return remembered(r.rows, "values " + opts.field, function () {
              return Array.from(new Set(r.rows.map(function (x) { return x[opts.field]; }))).filter(function (x) { return x != null && x !== ""; });
            });
          })() : [];
          var cur = p[c.f.param] == null ? "" : String(p[c.f.param]);
          var items = (c.f.all !== false ? [{ value: "", label: c.f.all || w("All", "Mind") }] : [])
            .concat(list.map(function (o) { return typeof o === "object" ? { value: String(o.value), label: String(o.label != null ? o.label : o.value) } : { value: String(o), label: format(o, c.f.format || "text") }; }));
          c.ctl.replaceChildren.apply(c.ctl, items.map(function (o) { return new Option(o.label, o.value, false, o.value === cur); }));
          c.ctl.value = cur;
        } else if (document.activeElement !== c.ctl) {
          c.ctl.value = p[c.f.param] == null ? "" : String(p[c.f.param]);
        }
      });
    } };
  };

  builders.kpis = function (b, path) {
    var wrap = h("div", { "class": "c-kpis c-full" }), cells = [];
    (b.items || []).forEach(function (k, i) {
      var val = h("div", { "class": "c-kpi-value", "data-source": k.source, "data-field": k.agg && k.agg !== "first" && k.agg !== "last" ? null : k.field,
        "data-where": whereAttr(k.where) });
      var state = h("div", { "class": "c-kpi-state" }), delta = h("div", { "class": "c-kpi-delta", "data-from": k.delta && k.delta.source || null }), note = words("div", "c-kpi-note", "note", "rich");
      var card = h("div", { "class": "c-card c-kpi", "data-comment-label": k.label || k.field, "data-dash-tile": path + ".items." + i }, [words("div", "c-label", "label", "plain", k.label || k.field), val, state, delta, note]);
      wrap.appendChild(card);
      cells.push({ k: k, val: val, state: state, delta: delta, note: note });
    });
    function fitAll() { cells.forEach(function (c) { if (c.shown) fitFigure(c.val, c.shown, c.brief); }); }
    // As many to a row as fit (9.5rem each), but never one left alone on the last row: four go 4 or 2 + 2, not 3 + 1
    var n = cells.length;
    kit.onResize(wrap, function () {
      if (n <= 2) { fitAll(); return; }
      var gap = parseFloat(getComputedStyle(wrap).columnGap) || 0, rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      var fit = Math.max(1, Math.floor((wrap.clientWidth + gap) / (9.5 * rem + gap))), c = Math.min(fit, n);
      while (c > 2 && n % c === 1) c--;
      var cols = "repeat(" + c + ", minmax(0, 1fr))";
      if (wrap.style.gridTemplateColumns !== cols) wrap.style.gridTemplateColumns = cols;
      fitAll();
    });
    return { el: wrap, draw: function () {
      cells.forEach(function (c) {
        var k = c.k, r = rowsOf(k);
        var why = trouble(k, r);
        c.state.replaceChildren(); c.shown = null;
        if (r.d.status !== "ok") { if (!why.loading) c.state.appendChild(stateBox(why)); c.delta.textContent = ""; c.val.textContent = "—"; c.val.classList.toggle("dash-skeleton", r.d.status === "loading"); return; }
        c.val.classList.remove("dash-skeleton");
        var v = figureOf(r.rows, k.agg, k.field);
        var shown = format(v, k.format);
        c.val.textContent = c.shown = shown;
        c.brief = shortForm(v, k.format);
        if (why && shown === "—") c.state.appendChild(stateBox({ text: why.text })); // no button here: the filters have their Reset
        if (k.unit) c.val.appendChild(h("span", { "class": "c-unit", text: " " + k.unit }));
        if (k.id) { values[k.id] = shown + (k.unit ? " " + k.unit : ""); bare[k.id] = shown; units[k.id] = k.unit || ""; }
        if (k.where) c.val.setAttribute("data-where", whereAttr(k.where, r.rows[0]) || ""); // follows the filters
        if (k.delta) {
          var dr = rowsOf(Object.assign({ source: k.source, field: k.field, agg: k.agg }, k.delta));
          var base = figureOf(dr.rows, k.delta.agg || k.agg, k.delta.field || k.field);
          var cur = num(v), prev = num(base);
          if (!isNaN(cur) && !isNaN(prev) && prev !== 0) {
            var ch = (cur - prev) / Math.abs(prev), good = (ch >= 0) === (k.delta.good !== "down");
            c.delta.textContent = (ch >= 0 ? "▲ " : "▼ ") + format(Math.abs(ch), "percent") + (k.delta.label ? " " + k.delta.label : "");
            c.delta.className = "c-kpi-delta " + (good ? "up" : "down");
          } else c.delta.textContent = "";
        }
        if (k.note && !typedIn(c.note)) inline(c.note, k.note);
      });
      fitAll();
    } };
  };

  // --- charts ------------------------------------------------------------------------------------
  var tip = null;
  /** lines: the first one is what the others are about. */
  function tooltip(show, x, y, lines) {
    if (!tip) { tip = h("div", { "class": "c-tip" }); (document.getElementById("dash-main") || document.body).appendChild(tip); }
    if (!show) { tip.style.display = "none"; return; }
    tip.replaceChildren.apply(tip, lines.map(function (line, i) { return h(i ? "div" : "b", { text: line }); }));
    tip.style.display = "block";
    var w = tip.offsetWidth;
    tip.style.left = Math.min(innerWidth - w - 8, x + 12) + "px";
    tip.style.top = Math.min(innerHeight - tip.offsetHeight - 8, y + 14) + "px";
  }
  /** A chart's values by the keyboard: the arrows go from one to the next, Enter presses it. Returns put(svg, points), each
   *  point {lines, mark (where its words stand), pick()}: a chart drawn again keeps the focus and the place. */
  function valuesByKeys(box) {
    var points = [], at = -1, said = h("span", { "class": "c-said", "aria-live": "polite" });
    function go(to) {
      at = Math.max(0, Math.min(points.length - 1, to));
      var r = points[at].mark.getBoundingClientRect();
      tooltip(true, r.left + r.width / 2, r.top + Math.min(r.height / 2, 60), points[at].lines);
      said.textContent = points[at].lines.join(", ");
      points.forEach(function (p, i) { p.mark.classList.toggle("c-at", i === at && p.mark.localName !== "svg"); });
    }
    function leave() { if (at < 0) return false; at = -1; tooltip(false); said.textContent = ""; points.forEach(function (p) { p.mark.classList.remove("c-at"); }); return true; }
    box.addEventListener("keydown", function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey || !points.length || e.target.localName !== "svg") return;
      if (/^Arrow(Right|Down)$/.test(e.key)) go(at + 1);
      else if (/^Arrow(Left|Up)$/.test(e.key)) go(at - 1);
      else if (e.key === "Home" || e.key === "End") go(e.key === "Home" ? 0 : points.length - 1);
      else if ((e.key === "Enter" || e.key === " ") && at >= 0 && points[at].pick) points[at].pick();
      else if (e.key !== "Escape" || !leave()) return;
      e.preventDefault(); e.stopPropagation();
    });
    return function (svg, next) {
      var focused = box.contains(document.activeElement), place = at;
      box.replaceChildren(svg, said);
      points = next;
      svg.addEventListener("blur", leave);
      if (!focused) return;
      svg.focus({ preventScroll: true });
      if (place >= 0 && points.length) go(place);
    };
  }

  /** A bar chart's values, drawn (their boxes measured), with their bars (the rects, in the values' order): each
   *  keeps VALUE_GAP screen px, its halo included, off the dashed reference line's stroke at ry (null: none). A
   *  value whose bar reaches the line goes above it, over its bar. One whose bar stops under the line stays on its
   *  side of it: between the line and the bar where there is room, else inside its bar's top (IN_SIDE px inside the
   *  bar's sides, IN_PAD under its top, IN_GAP px under the line's stroke, in the theme's text or ground colour,
   *  whichever reads on the bar at 4.5:1, a token's alpha laid over the bar), else in its own place on its bar with
   *  the line broken behind it, BREAK_GAP px past its box either side (live, "88", "97.9" and "92.4" moved above the
   *  line read as cut off their bars: a 20 px bar under a 906 px frame's half-width chart). A value of a bar reaching
   *  the line with no room above in the chart keeps its place, the line broken the same way. A series' values are
   *  all shown or none: one closer than VALUE_GAP px to a neighbour and none is drawn, each in its bar's tooltip
   *  (V6f: every second one read as values gone at random). Never a label touching the line or another. Measured in the chart's own units (its viewBox), the px turned into them
   *  at the size it is drawn; drawn again when a font arrives (dashboard.js), the boxes being the font's. */
  var VALUE_GAP = 4, REF_HALF = 0.75, HALO = 1.75; // the line's half stroke, a value's half halo (dashboard.css .c-ref, .c-value)
  var IN_SIDE = 2, IN_PAD = 4, IN_GAP = 6, BREAK_GAP = 7; // a glyph's ink can reach ~0.5 px past its box
  function inkOn(fill, el) {
    var K = window.dashDesignKit, bg = K && K.rgb(fill), cs = getComputedStyle(el), best = null, most = 0;
    if (bg) ["--color-fg", "--color-bg"].forEach(function (v) {
      var c = K.rgb(cs.getPropertyValue(v).trim()), k = c ? K.contrast(K.flat(c, bg), bg) : 0; // Hermes' text is 94% alpha
      if (k > most) { most = k; best = v; }
    });
    return most >= 4.5 ? "var(" + best + ")" : null;
  }
  function fitValues(svg, ry, bars) {
    var items = svg.selectAll("g.c-values text").nodes().map(function (t, i) {
      var bb = t.getBBox();
      return { t: t, x: bb.x, y: bb.y, w: bb.width, h: bb.height, bar: +t.getAttribute("y") + 5, rect: bars[i] };
    });
    if (!items.length) return;
    var node = svg.node(), vb = node.viewBox && node.viewBox.baseVal, drawn = node.getBoundingClientRect().width;
    var u = vb && vb.width && drawn ? vb.width / drawn : 1; // one screen px in the chart's units
    var off = (VALUE_GAP + REF_HALF + HALO) * u, side = BREAK_GAP * u; // from the line's middle; past a value's box
    var pad = IN_PAD * u, edge = IN_SIDE * u, under = ry + (REF_HALF + IN_GAP) * u;
    if (ry != null) items.forEach(function (o) {
      if (o.y - off >= ry || o.y + o.h + off <= ry) return;
      var up = ry - off - (o.y + o.h), down = ry + off - o.y, dy = null;
      if (o.bar <= ry) { if (o.y + up >= 0) dy = up; } // its bar reaches the line: above it
      else if (o.bar - 1 - (ry + off) >= o.h) dy = down; // below the line, over its bar
      else if (o.rect) { // inside its bar's top, under the line
        var r = o.rect.getBBox(), top = Math.max(o.bar + pad, under), ink;
        if (o.x >= r.x + edge && o.x + o.w <= r.x + r.width - edge && top + o.h <= r.y + r.height - pad && (ink = inkOn(o.rect.getAttribute("fill"), o.t))) {
          dy = top - o.y;
          o.t.classList.add("c-value-in");
          o.t.style.fill = ink;
        }
      }
      if (dy == null) return; // on its bar, the line broken behind it (below)
      o.y += dy;
      o.t.setAttribute("y", +o.t.getAttribute("y") + dy);
    });
    var near = function (a, c) { return Math.max(c.x - (a.x + a.w), a.x - (c.x + c.w), c.y - (a.y + a.h), a.y - (c.y + c.h)) < VALUE_GAP * u; };
    var all = true;
    for (var i = 1; i < items.length && all; i++) all = !near(items[i - 1], items[i]);
    if (!all) items.forEach(function (o) { o.t.remove(); o.gone = true; });
    // Every rule of the plot a shown value's box comes within VALUE_GAP px of (its halo and the rule's half stroke
    // counted) is broken BREAK_GAP px past the box either side: the target line behind a value left on its bar, a
    // gridline through or beside a value (V6e: the solid gridline at 100 ran through "92.4"). A gridline under a bar
    // is hidden by it: one inside its bar breaks only the target line.
    var shift = function (n) { var x = 0, y = 0; for (; n && n !== node; n = n.parentNode) { var t = n.transform && n.transform.baseVal.consolidate(); if (t) { x += t.matrix.e; y += t.matrix.f; } } return [x, y]; };
    svg.selectAll("line.c-ref, .c-grid .tick line").nodes().forEach(function (ln) {
      var at = shift(ln), ly = at[1] + (+ln.getAttribute("y1") || 0), ref = ln.classList.contains("c-ref");
      var clear = (VALUE_GAP + (ref ? REF_HALF : 0.5) + HALO) * u - 0.01; // a value moved off the line is not on it
      var gaps = items.filter(function (o) { return !o.gone && (ref || !o.t.classList.contains("c-value-in")) && o.y - clear < ly && ly < o.y + o.h + clear; })
        .map(function (o) { return [o.x - side - at[0], o.x + o.w + side - at[0]]; });
      if (!gaps.length) return;
      var a = +ln.getAttribute("x1") || 0, z = +ln.getAttribute("x2") || 0, segs = [], from = a;
      gaps.sort(function (p, c) { return p[0] - c[0]; }).forEach(function (g) { if (g[0] > from) segs.push([from, Math.min(g[0], z)]); from = Math.max(from, g[1]); });
      if (from < z) segs.push([from, z]);
      var prev = null;
      segs.forEach(function (s) {
        var n = prev ? ln.parentNode.insertBefore(ln.cloneNode(false), prev.nextSibling) : ln;
        n.setAttribute("x1", s[0]); n.setAttribute("x2", s[1]);
        prev = n;
      });
      if (!segs.length) ln.remove();
    });
  }

  builders.chart = function (b) {
    var box = h("div", { "class": "c-chart", "data-source": b.source });
    var card = h("section", { "class": "c-card c-block" + (b.width === "full" ? " c-full" : ""), "data-comment-label": b.title || w("Chart", "Diagram") }, [
      b.title ? words("h2", "c-h", "title", "plain", b.title) : null,
      b.note ? words("p", "c-note", "note", "plain", b.note) : null, box]);
    var put = valuesByKeys(box);
    return { el: card, draw: function () {
      // A value pressed sets the filter of its field; this chart then keeps its other values too, dimmed.
      var filter = LOGIC.filterFor(blocks, b.source, b.x), chosen = filter ? paramValue("{" + filter.param + "}") : "", where = b.where;
      if (chosen !== "" && where && where[b.x] === "{" + filter.param + "}") { where = Object.assign({}, where); delete where[b.x]; }
      var d3 = window.d3, r = rowsOf({ source: b.source, where: where }), why = trouble(b, r);
      if (why) { box.dashShown = null; box.replaceChildren(stateBox(why)); return; }
      var all = Array.isArray(b.y) ? b.y : [b.y], ys = b.kind === "donut" ? all.slice(0, 1) : all; // a ring has room for one series
      var rows = sortRows(grouped(r.rows, b.x, ys, b.agg), b.sort);
      if (b.limit) rows = rows.slice(0, b.limit);
      var colors = window.dash.colorValues ? window.dash.colorValues() : window.dash.colors;
      var W = Math.max(280, box.clientWidth || 480), kind = b.kind || "bar";
      var H = b.height || (kind === "hbar" ? Math.max(160, rows.length * Math.max(30, ys.length * 14 + 10) + 40) : kind === "donut" ? 240 : 260);
      var svg = d3.create("svg").attr("viewBox", "0 0 " + W + " " + H).attr("width", "100%").attr("role", "img")
        .attr("tabindex", "0").attr("aria-label", (b.title || w("Chart", "Diagram")) + ". " + w("The arrow keys read its values.", "A nyilak olvassák fel az értékeit."));
      var fx = function (v) { return format(v, b.xFormat || "text"); }, fy = function (v) { return format(v, b.format || "number"); };
      var has = function (key) { return function (d) { return !isNaN(num(d[key])); }; }; // a missing value is no zero: it has no mark
      var isChosen = function (d) { return String(d[b.x]) === String(chosen); }, dimmed = chosen !== "" && rows.some(isChosen);
      if (filter && Array.isArray(filter.options) && !rows.every(function (d) { return filter.options.some(function (o) { return String(o && typeof o === "object" ? o.value : o) === String(d[b.x]); }); })) filter = null;
      function nameOf(key) { return (b.labels && b.labels[key]) || (ys.length > 1 ? key : ""); }
      function linesOf(d) { return [fx(d[b.x])].concat(ys.map(function (key) { return (nameOf(key) ? nameOf(key) + ": " : "") + fy(d[key]); })); }
      function pick(d) {
        if (isChosen(d) && filter.all === false) return; // it has no "all" to go back to
        var next = {};
        next[filter.param] = isChosen(d) ? null : String(d[b.x]);
        window.dash.setParams(next);
      }
      /** What stands for a row: its words under the pointer, its filter when pressed. */
      function marks(selection, words) {
        selection.classed("c-mark", true).classed("c-pick", !!filter).classed("c-dim", function (d) { return dimmed && !isChosen(d); });
        if (words !== false) selection.on("mousemove", function (e, d) { tooltip(true, e.clientX, e.clientY, linesOf(d)); }).on("mouseleave", function () { tooltip(false); });
        if (filter) selection.on("click", function (e, d) { pick(d); });
        return selection;
      }
      /** markOf(d): the element its words stand by. */
      function show(markOf) {
        box.dashShown = shownNow;
        put(svg.node(), rows.map(function (d) { return { lines: linesOf(d), mark: markOf(d) || svg.node(), pick: filter ? function () { pick(d); } : null }; }));
      }
      /** What the chart shows, for Hermes (check.js): of each series its first and last value, and where they add up, their sum. */
      function shownNow() {
        var adds = !b.agg || b.agg === "sum" || b.agg === "count";
        return { kind: kind, points: rows.length, notShown: all.length > ys.length ? all.slice(1) : undefined, series: ys.map(function (key) {
          var drawn = rows.filter(has(key)), first = drawn[0], last = drawn[drawn.length - 1], series = { name: nameOf(key) || key };
          if (first) { series.first = fx(first[b.x]) + ": " + fy(first[key]); series.last = fx(last[b.x]) + ": " + fy(last[key]); }
          if (adds && first) series.total = fy(d3.sum(drawn, function (d) { return num(d[key]); }));
          if (drawn.length < rows.length) series.missing = rows.length - drawn.length;
          return series;
        }) };
      }
      /** Where each series' name stands, in rows `room` px wide. */
      function legendPlaces(room) {
        var left = 0, top = 0;
        return ys.map(function (key) {
          var name = cutName(nameOf(key), room - 14), wide = widestOf([name]) + 14;
          if (left && left + wide > room) { left = 0; top += 16; }
          left += wide + 12;
          return { name: name, x: left - wide - 12, y: top };
        });
      }
      function legend(places) {
        var names = svg.append("g").attr("transform", "translate(" + M.l + ",4)");
        places.forEach(function (at, j) {
          names.append("rect").attr("x", at.x).attr("y", at.y).attr("width", 10).attr("height", 10).attr("rx", 2).attr("fill", colors[j % colors.length]);
          names.append("text").attr("x", at.x + 14).attr("y", at.y + 9).attr("class", "c-axis-text").text(at.name);
        });
      }
      function nodeOf(selection) { var by = new Map(); selection.each(function (d) { if (!by.has(d)) by.set(d, this); }); return function (d) { return by.get(d); }; }

      if (kind === "donut") {
        var y0 = ys[0], total = d3.sum(rows, function (d) { return num(d[y0]) || 0; });
        var figureText = function (d) { return " · " + fy(d[y0]) + (total && has(y0)(d) ? " (" + format(num(d[y0]) / total, "percent") + ")" : ""); };
        var named = rows.length > 12 ? rows.slice(0, 11) : rows, values = widestOf(named.map(figureText));
        // the ring leaves the names their place: their figures whole, the names cut if they must be
        var wanted = values + Math.min(100, widestOf(named.map(function (d) { return fx(d[b.x]); })));
        var R = Math.max(48, Math.min(Math.min(W / 2, H) / 2 - 8, (W - 48 - wanted) / 2)), nameRoom = W - 2 * R - 48 - values;
        var pie = d3.pie().sort(null).value(function (d) { return Math.max(0, num(d[y0])) || 0; })(rows);
        var arc = d3.arc().innerRadius(R * 0.62).outerRadius(R).cornerRadius(3).padAngle(0.012);
        var g = svg.append("g").attr("transform", "translate(" + (R + 8) + "," + H / 2 + ")");
        var arcs = marks(g.selectAll("path").data(rows).join("path").attr("d", function (d, i) { return arc(pie[i]); }).attr("fill", function (d, i) { return colors[i % colors.length]; }));
        var sum = g.append("text").attr("text-anchor", "middle").attr("dy", "0.35em").attr("class", "c-donut-total").text(fy(total));
        var lg = svg.append("g").attr("transform", "translate(" + (2 * R + 32) + "," + Math.max(16, H / 2 - rows.length * 11) + ")");
        rows.slice(0, 12).forEach(function (d, i) {
          if (i === 11 && rows.length > 12) { // no room for the rest: said, not left out
            lg.append("text").attr("x", 16).attr("y", i * 22).attr("class", "c-axis-text").text(w("and ", "és még ") + (rows.length - 11) + w(" more", ""));
            return;
          }
          var row = marks(lg.append("g").datum(d).attr("transform", "translate(0," + i * 22 + ")"), false);
          row.append("rect").attr("width", 10).attr("height", 10).attr("rx", 2).attr("y", -9).attr("fill", colors[i % colors.length]);
          var name = fx(d[b.x]), shown = cutName(name, Math.max(16, nameRoom)), words = row.append("text").attr("x", 16).attr("class", "c-axis-text").text(shown + figureText(d));
          if (shown !== name) words.append("title").text(name + figureText(d));
        });
        show(nodeOf(arcs));
        // the sum inside its ring: smaller, or in short
        var hole = R * 1.24 - 12, long = sum.node().getComputedTextLength(), brief = shortForm(total, b.format || "number");
        if (long * 0.6 > hole && brief) { sum.text(brief); long = sum.node().getComputedTextLength(); sum.append("title").text(fy(total)); }
        if (long > hole) sum.style("font-size", Math.floor(20 * hole / long * 10) / 10 + "px");
        if (all.length > 1) box.appendChild(h("p", { "class": "c-note", text: w("A donut shows one series. Not shown: ", "A gyűrű egy adatsort mutat. Nem látszik: ") + all.slice(1).join(", ") }));
        return;
      }

      var M = { t: 16, r: 16, b: 30, l: 44 };
      if (kind === "hbar") M.l = Math.min(W * 0.4, widestOf(rows.map(function (d) { return fx(d[b.x]); })) + 12);
      var places = ys.length > 1 ? legendPlaces(W - M.l - M.r) : [];
      if (places.length) M.t += places[places.length - 1].y;
      if (kind === "hbar") {
        var yb = d3.scaleBand(rows.map(function (d) { return String(d[b.x]); }), [M.t, H - M.b]).padding(0.28);
        var valueAt = function (key) { return function (d) { return num(d[key]) || 0; }; };
        var hbarMin = Math.min(0, d3.min(ys, function (key) { return d3.min(rows, valueAt(key)); }) || 0);
        var hbarMax = Math.max(0, d3.max(ys, function (key) { return d3.max(rows, valueAt(key)); }) || 0);
        if (hbarMin === 0 && hbarMax === 0) hbarMax = 1;
        // a value's words stand past its bar's end: their own width is kept free there; in short, and the names cut, before
        // the bars have no room left
        var figure = fy, BARS_MIN = 40;
        function beside(negative) {
          var words = [];
          ys.forEach(function (key) { rows.forEach(function (d) { if (valueAt(key)(d) < 0 === negative) words.push(figure(d[key])); }); });
          return Math.max(40, widestOf(words, true) + 8);
        }
        function barsRoom() { return W - M.r - M.l - (hbarMin < 0 ? beside(true) : 0) - beside(false); }
        if (barsRoom() < BARS_MIN) figure = function (v) { return shortForm(v, b.format || "number") || fy(v); };
        M.l = Math.max(48, M.l - Math.max(0, BARS_MIN - barsRoom()));
        var xl = d3.scaleLinear([hbarMin, hbarMax], [M.l + (hbarMin < 0 ? beside(true) : 0), W - M.r - beside(false)]).nice();
        svg.append("g").attr("class", "c-axis").attr("transform", "translate(" + M.l + ",0)").call(d3.axisLeft(yb).tickSize(0).tickFormat(function (v) { return cutName(fx(v), M.l - 6); }))
          .call(function (g) { g.select(".domain").remove(); })
          .selectAll(".tick text").each(function (v) { if (this.textContent !== fx(v)) d3.select(this).append("title").text(fx(v)); });
        var lane = d3.scaleBand(ys, [0, yb.bandwidth()]).padding(ys.length > 1 ? 0.08 : 0);
        ys.forEach(function (key, j) {
          var value = valueAt(key), top = function (d) { return yb(String(d[b.x])) + lane(key); };
          marks(svg.append("g").selectAll("rect").data(rows.filter(has(key))).join("rect")
            .attr("x", function (d) { return Math.min(xl(0), xl(value(d))); }).attr("y", top).attr("height", lane.bandwidth())
            .attr("width", function (d) { return Math.abs(xl(value(d)) - xl(0)); }).attr("rx", 3).attr("fill", colors[j % colors.length]));
          svg.append("g").attr("class", "c-values").selectAll("text").data(rows).join("text").attr("class", "c-value")
            .attr("x", function (d) { return xl(value(d)) + (value(d) < 0 ? -6 : 6); }).attr("text-anchor", function (d) { return value(d) < 0 ? "end" : "start"; })
            .attr("y", function (d) { return top(d) + lane.bandwidth() / 2; })
            .attr("dy", "0.35em").text(function (d) { return figure(d[key]); });
        });
        if (ys.length > 1) legend(places);
        show(nodeOf(svg.selectAll("rect.c-mark")));
        return;
      }

      var xs = rows.map(function (d) { return String(d[b.x]); });
      var ymax = Math.max(0, d3.max(rows, function (d) { return d3.max(ys, function (y) { return num(d[y]) || 0; }); }) || 0);
      var ymin = Math.min(0, d3.min(rows, function (d) { return d3.min(ys, function (y) { return num(d[y]) || 0; }); }) || 0);
      if (b.reference && !isNaN(num(b.reference.value))) {
        ymax = Math.max(ymax, num(b.reference.value));
        ymin = Math.min(ymin, num(b.reference.value));
      }
      if (ymin === 0 && ymax === 0) ymax = 1;
      var barValuesShown = kind === "bar" && rows.length <= 16 && ys.length === 1;
      if (barValuesShown && ymin < 0) ymin -= (ymax - ymin) * 0.12;
      var y = d3.scaleLinear([ymin, ymax], [H - M.b, M.t]).nice();
      M.l = Math.max(M.l, widestOf(y.ticks(4).map(function (v) { return format(v, "compact"); })) + 8);
      var x = d3.scaleBand(xs, [M.l, W - M.r]).padding(kind === "bar" ? 0.24 : 0);
      svg.append("g").attr("class", "c-grid").attr("transform", "translate(" + M.l + ",0)")
        .call(d3.axisLeft(y).ticks(4).tickSize(-(W - M.l - M.r)).tickFormat(function (v) { return format(v, "compact"); }))
        .call(function (g) { g.select(".domain").remove(); });
      var every = Math.ceil(xs.length / Math.max(1, Math.floor((W - M.l) / 56)));
      svg.append("g").attr("class", "c-axis").attr("transform", "translate(0," + (H - M.b) + ")")
        .call(d3.axisBottom(x).tickSize(0).tickPadding(8).tickFormat(function (v) { return cutName(fx(v), W - 2 * M.r); }))
        .call(function (g) { g.select(".domain").remove(); });
      if (kind === "bar") {
        var sub = d3.scaleBand(ys, [0, x.bandwidth()]).padding(0.08), bars = [];
        ys.forEach(function (yk, j) {
          var sel = marks(svg.append("g").selectAll("rect").data(rows.filter(has(yk))).join("rect")
            .attr("x", function (d) { return x(String(d[b.x])) + sub(yk); }).attr("width", sub.bandwidth())
            .attr("y", function (d) { return Math.min(y(0), y(num(d[yk]) || 0)); })
            .attr("height", function (d) { return Math.abs(y(0) - y(num(d[yk]) || 0)); })
            .attr("rx", 3).attr("fill", colors[j % colors.length]));
          if (!j) bars = rows.map(nodeOf(sel));
        });
        if (barValuesShown) {
          svg.append("g").attr("class", "c-values").selectAll("text").data(rows).join("text").attr("class", "c-value").attr("text-anchor", "middle")
            .attr("x", function (d) { return x(String(d[b.x])) + x.bandwidth() / 2; }).attr("y", function (d) { var v = num(d[ys[0]]) || 0; return y(v) + (v < 0 ? 15 : -5); })
            .text(function (d) { return format(d[ys[0]], b.format === "number" || !b.format ? "compact" : b.format); });
        }
      } else {
        var cx = function (d) { return x(String(d[b.x])) + x.bandwidth() / 2; };
        ys.forEach(function (yk, j) {
          var line = d3.line().defined(function (d) { return !isNaN(num(d[yk])); }).x(cx).y(function (d) { return y(num(d[yk])); });
          if (kind === "area") {
            var area = d3.area().defined(function (d) { return !isNaN(num(d[yk])); }).x(cx).y0(y(0)).y1(function (d) { return y(num(d[yk])); });
            svg.append("path").attr("d", area(rows)).attr("fill", colors[j % colors.length]).attr("opacity", 0.16);
          }
          svg.append("path").attr("d", line(rows)).attr("fill", "none").attr("stroke", colors[j % colors.length]).attr("stroke-width", 2.2)
            .attr("stroke-linejoin", "round").attr("stroke-linecap", "round");
          svg.append("g").selectAll("circle").data(rows.filter(has(yk))).join("circle").attr("cx", cx).attr("cy", function (d) { return y(num(d[yk])); })
            .classed("c-dim", function (d) { return dimmed && !isChosen(d); }).attr("r", rows.length > 40 ? 0 : 3).attr("fill", colors[j % colors.length]);
        });
        var slots = marks(svg.append("g").selectAll("rect").data(rows).join("rect").attr("x", function (d) { return x(String(d[b.x])); })
          .attr("width", Math.max(2, x.bandwidth() || (W - M.l - M.r) / rows.length)).attr("y", M.t).attr("height", H - M.t - M.b).attr("fill", "transparent"));
      }
      if (b.reference && !isNaN(num(b.reference.value))) {
        var ry = y(num(b.reference.value));
        svg.selectAll(".c-grid .tick").filter(function (v) { return Math.abs(y(v) - ry) < 1; }).select("line").remove(); // the target line is the rule there
        svg.append("line").attr("x1", M.l).attr("x2", W - M.r).attr("y1", ry).attr("y2", ry).attr("class", "c-ref");
        if (b.reference.label) svg.append("text").attr("x", W - M.r).attr("y", ry - 5).attr("text-anchor", "end").attr("class", "c-axis-text c-ref-label").text(b.reference.label);
        svg.selectAll("g.c-values").raise(); // the values over the line, each on its halo: a dash never runs through "92.4"
      }
      if (ys.length > 1) legend(places);
      show(kind === "bar" ? nodeOf(svg.selectAll("rect.c-mark")) : nodeOf(slots));
      if (kind === "bar") fitValues(svg, b.reference && !isNaN(num(b.reference.value)) ? y(num(b.reference.value)) : null, bars);
      // every category's name whole: fewer of them (every second, third…) until the widest shown fits its slot
      var ticks = svg.selectAll(".c-axis .tick text").nodes(), widest = 0;
      ticks.forEach(function (t) { widest = Math.max(widest, t.getComputedTextLength()); });
      while (every < xs.length && x.step() * every - 6 < widest) every++;
      ticks.forEach(function (t, i) {
        if (i % every) { t.remove(); return; }
        // one that would run out of the card: the first moves in, a later one goes (it is in its mark's tooltip)
        var half = t.getComputedTextLength() / 2, at = x(xs[i]) + x.bandwidth() / 2, past = Math.max(0, at + half - W - EDGE) || Math.min(0, at - half + EDGE);
        if (past && i) t.remove(); else if (past) t.setAttribute("x", -past);
      });
    } };
  };

  builders.table = function (b) {
    var cols = b.columns || [];
    var search = b.search ? h("input", { type: "search", "class": "c-search", placeholder: w("Search…", "Keresés…") }) : null;
    var thead = h("thead"), tbody = h("tbody");
    var table = h("table", { "class": "c-table", "data-source": b.source, "data-row-key": b.key || (cols[0] && cols[0].field) || null }, [thead, tbody]);
    var scroller = h("div", { "class": "c-table-wrap", style: b.maxHeight ? "max-height:" + b.maxHeight + "px" : null }, [table]);
    var card = h("section", { "class": "c-card c-block" + (b.width === "half" ? "" : " c-full"), "data-comment-label": b.title || w("Table", "Táblázat") }, [
      h("div", { "class": "c-block-head" }, [b.title ? words("h2", "c-h", "title", "plain", b.title) : null, search]),
      b.note ? words("p", "c-note", "note", "plain", b.note) : null, scroller]);
    var sortBy = b.sort || null;
    if (search) search.addEventListener("input", function () { draw(); });
    /** The rows drawn at once; the rest as it is scrolled to, or all of them for a file and for Find (table.dashAllRows). */
    var ROWS_AT_ONCE = 300, rest = null;
    scroller.addEventListener("scroll", function () { if (rest && scroller.scrollTop + scroller.clientHeight > scroller.scrollHeight - 1200) rest(ROWS_AT_ONCE); }, { passive: true });
    table.dashAllRows = function () { if (rest) rest(Infinity); };
    function stateRow(why) { rest = table.dashShown = null; table.removeAttribute("aria-rowcount"); tbody.replaceChildren(h("tr", {}, [h("td", { "class": "c-state", colspan: String(cols.length || 100) }, [stateBox(why)])])); }
    function draw() {
      var r = rowsOf(b), why = trouble(b, r), at = scroller.scrollTop;
      if (r.d.status !== "ok") { stateRow(why); return; }
      var focused = Array.prototype.indexOf.call(thead.querySelectorAll("th"), document.activeElement);
      var cs = cols.length ? cols : (r.d.columns || []).map(function (c) { return { field: c }; });
      if (!typedIn(thead)) thead.replaceChildren(h("tr", {}, cs.map(function (c, i) {
        var active = sortBy === c.field || sortBy === "-" + c.field;
        var sort = function () { sortBy = sortBy === c.field ? "-" + c.field : c.field; draw(); };
        return h("th", { "data-field": c.field, tabindex: "0", scope: "col", "data-dash-field": cols.length ? "columns." + i + ".label" : null, "data-dash-words": cols.length ? "plain" : null, "class": (c.align === "right" || /number|int|percent|currency|compact/.test(c.format || "") ? "num" : "") + (active ? " sorted" : ""),
          "aria-sort": active ? (sortBy[0] === "-" ? "descending" : "ascending") : null,
          onclick: sort, onkeydown: function (e) { if ((e.key === "Enter" || e.key === " ") && !typedIn(this)) { e.preventDefault(); sort(); } },
          text: (c.label || c.field) + (active ? (sortBy[0] === "-" ? " ↓" : " ↑") : "") });
      })));
      if (focused >= 0 && thead.querySelectorAll("th")[focused]) thead.querySelectorAll("th")[focused].focus({ preventScroll: true });
      if (why) { stateRow(why); return; }
      var rows = sortRows(r.rows, sortBy);
      var q = search && search.value.trim().toLowerCase();
      if (q) rows = rows.filter(function (row) { return cs.some(function (c) { return String(row[c.field] == null ? "" : row[c.field]).toLowerCase().indexOf(q) >= 0; }); });
      if (!rows.length) { stateRow({ text: w("No row has “", "Egy sorban sincs „") + search.value.trim() + "”", label: w("Clear the search", "Keresés törlése"), run: function () { search.value = ""; draw(); search.focus(); } }); return; }
      if (b.limit) rows = rows.slice(0, b.limit);
      var maxes = {};
      cs.forEach(function (c) {
        if (!c.bar) return;
        var m = 0; // a loop: Math.max.apply runs out of stack on a long table
        rows.forEach(function (x) { var v = num(x[c.field]) || 0; if (v > m) m = v; });
        maxes[c.field] = m || 1;
      });
      var drawn = 0, wasDrawn = at ? tbody.children.length : 0; // scrolled down: as far as it was
      rest = function (many) {
        var next = rows.slice(drawn, drawn + many), left = rows.length - drawn - next.length;
        if (drawn) tbody.lastChild.remove(); // how many there were
        drawn += next.length;
        next.forEach(function (row) { tbody.appendChild(rowOf(row)); });
        if (left) tbody.appendChild(h("tr", { "class": "c-more" }, [h("td", { colspan: String(cs.length), text: w("Showing " + format(drawn, "int") + " of " + format(rows.length, "int") + " rows. Scroll for more.",
          format(rows.length, "int") + " sorból " + format(drawn, "int") + " látszik. Görgess a többihez.") })])); else rest = null;
      };
      tbody.replaceChildren();
      table.setAttribute("aria-rowcount", rows.length + 1);
      rest(Math.max(ROWS_AT_ONCE, wasDrawn));
      if (at) scroller.scrollTop = at;
      table.dashShown = function () {
        var totals = {};
        cs.filter(function (c) { return /^(number|int|compact|currency)/.test(c.format || ""); }).slice(0, 4).forEach(function (c) {
          totals[c.label || c.field] = format(figureOf(rows, "sum", c.field), c.format);
        });
        return { rows: rows.length, ofRows: r.all > rows.length ? r.all : undefined, totals: totals };
      };
      function rowOf(row) {
        var key = row[table.getAttribute("data-row-key")];
        return h("tr", { "data-key": key == null ? null : String(key) }, cs.map(function (c) {
          var v = row[c.field], td = h("td", { "class": c.align === "right" || /number|int|percent|currency|compact/.test(c.format || "") ? "num" : null });
          var shown = format(v, c.format || "text");
          if (c.link) {
            var url = String(c.link === true ? v : row[c.link] != null ? row[c.link] : c.link.replace(/\{(\w+)\}/g, function (m, f) { return encodeURIComponent(row[f] == null ? "" : row[f]); }));
            if (/^(https?:|mailto:)/i.test(url) || /^\//.test(url)) td.appendChild(h("a", { href: url, target: "_blank", rel: "noopener noreferrer", text: shown }));
            else td.textContent = shown;
          } else td.textContent = shown;
          if (c.bar) {
            var pct = Math.max(0, Math.min(100, (num(v) || 0) / maxes[c.field] * 100));
            td.classList.add("c-barcell");
            td.style.setProperty("--pct", pct + "%");
          }
          return td;
        }));
      }
    }
    return { el: card, draw: draw };
  };

  builders.grid = function (b, path) {
    var parts = (b.items || []).map(function (item, i) { return build(item, path + ".items." + i); });
    var el = h("div", { "class": "c-grid-row c-full", style: "--cols:" + Math.max(1, Math.min(4, b.columns || parts.length || 2)) },
      parts.map(function (p) { p.el.classList.remove("c-full"); return p.el; }));
    return { el: el, draw: function () { parts.forEach(function (p) { p.draw(); }); } };
  };

  function build(b, path) {
    var f = b && builders[b.type];
    var part = f ? f(b, String(path)) : { el: h("div", { "class": "dash-err c-full", text: "unknown layout block: " + JSON.stringify(b && b.type) }), draw: function () {} };
    part.el.setAttribute("data-dash-tile", path);
    return part;
  }

  // page (dashboard.js): read(id), a source as dash.data gives it but without its copy of every row; title(id);
  // openSource(id), retry(id).
  var page = null, blocks = [];
  function read(id) { return page.read(id); }

  /** The values a text's figures and filters have now, in their order. */
  window.dashFigures = function (text) {
    var values = [];
    fill(LOGIC.protect(text), function (value) { values.push(value); });
    return values;
  };

  /** Mount a layout into root; drawing runs through dash.onData like any page. -> redrawBlock(index): one block, its
   *  settings changed, built and drawn again alone; with a figure go the words that may quote it. */
  window.dashLayout = function (layout, root, from) {
    page = from; blocks = layout || [];
    var parts = (layout || []).map(build);
    root.appendChild(h("div", { "class": "c-page" }, parts.map(function (p) { return p.el; })));
    // KPIs first: headers and notes read their values.
    function isType(types) { return function (p, i) { return types.test(layout[i].type); }; }
    window.dash.onData(function () { parts.filter(isType(/^kpis$/)).concat(parts.filter(isType(/^(?!kpis$)/))).forEach(function (p) { p.draw(); }); });
    return function (index) {
      var fresh = build(layout[index], index);
      parts[index].el.replaceWith(fresh.el);
      parts[index] = fresh;
      fresh.draw();
      if (/^(kpis|grid)$/.test(layout[index].type)) parts.filter(isType(/^(kpis|grid|header|text)$/)).forEach(function (p) { if (p !== fresh) p.draw(); });
    };
  };
})();
