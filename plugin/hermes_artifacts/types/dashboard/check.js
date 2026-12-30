/* hermes-artifacts dashboard check: what the drawn page shows, measured in the page itself, and sent
 * to the agent as the "check" (did the page come out right?) and "runs" (how did each source load?)
 * reports — the feedback a dashboard gives its agent.
 *
 * The check also holds the figures the tiles show (tiles), read from what is drawn, never worked out again: of a source
 * whose answers Hermes may see (mayTell), each with what is wrong with it.
 *
 * window.dashCheck.run({root, datasets, rowsOf, statusOf, mayTell, errors, version, params}) -> {check, runs}
 */
(function () {
  "use strict";

  function num(text) {
    if (text == null) return NaN;
    var s = String(text).trim();
    var neg = /^[-−–]/.test(s) || /▼/.test(s);
    var pct = /%/.test(s);
    var m = s.replace(/[▲▼+−–-]/g, "").match(/[\d\s.,]+/);
    if (!m) return NaN;
    var core = m[0].replace(/\s/g, "");
    if (/,\d{1,2}$/.test(core) && !/\.\d/.test(core)) core = core.replace(/\./g, "").replace(",", ".");
    else core = core.replace(/,/g, "");
    var n = parseFloat(core);
    if (isNaN(n)) return NaN;
    var tail = s.slice(s.indexOf(m[0]) + m[0].length).trim();
    var scale = /^(k|thousand)\b/i.test(tail) ? 1e3 : /^(m|mn|million)\b/i.test(tail) ? 1e6 : /^(b|bn|billion)\b/i.test(tail) ? 1e9 : 1;
    n *= scale;
    if (neg) n = -n;
    return pct ? n / 100 : n;
  }

  function close(shown, value) {
    if (isNaN(shown) || isNaN(value)) return true; // not a number on one side: nothing to compare
    if (value === 0) return Math.abs(shown) < 1e-9;
    var rel = Math.abs(shown - value) / Math.abs(value);
    // A shown number is a rounded one: allow its own precision, at least 0.6 %.
    return rel < 0.006 || Math.abs(shown - value) <= 0.51 || Math.abs(shown * 100 - value) / Math.abs(value) < 0.006;
  }

  function where(attr) {
    if (!attr) return null;
    var o = {};
    attr.split("&").forEach(function (kv) {
      var p = kv.split("=");
      if (p[0]) o[decodeURIComponent(p[0])] = decodeURIComponent(p.slice(1).join("="));
    });
    return o;
  }

  function first(rows, wh) {
    var keys = Object.keys(wh);
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (keys.every(function (k) { return String(r[k]) === wh[k]; })) return r;
    }
    return undefined;
  }

  function label(el) {
    var cur = el;
    for (var i = 0; cur && i < 6; i++, cur = cur.parentElement) {
      if (cur.id) return "#" + cur.id;
      var h = cur.querySelector && cur.querySelector(".c-h, h1, h2, h3, .c-label");
      if (h && h.textContent.trim()) return h.textContent.trim().slice(0, 60);
    }
    return el.tagName.toLowerCase();
  }

  function overlaps(a, b) {
    return a.left < b.right - 2 && b.left < a.right - 2 && a.top < b.bottom - 2 && b.top < a.bottom - 2;
  }

  // ------------------------------------------------------------------ the figures the tiles show
  var TILES_MAX = 40, TILES_CHARS = 4000;
  function words(el, most) { return el ? el.textContent.replace(/\s+/g, " ").trim().slice(0, most || 80) : ""; }
  /** One tile's figures: {title, sources, value, change, series, rows, totals, asOf, problem}; the last says why they are not to be
   *  trusted. By its sources the server hides a tile whose query is no longer allowed (live.for_agent); Hermes does not see them. */
  function figuresOf(el, o) {
    var chart = el.querySelector(".c-chart"), table = el.querySelector("table"), value = el.querySelector(".c-kpi-value"), tile = {};
    var mark = el.matches("[data-source]") ? el : el.querySelector("[data-source]"), ids = mark ? mark.getAttribute("data-source").split(/\s+/) : [], change = el.querySelector(".c-kpi-delta");
    tile.title = words(el.querySelector(".c-h, .c-label, h1, h2, h3"), 60) || el.getAttribute("data-comment-label") || label(el);
    tile.sources = ids;
    if (!ids.every(o.mayTell)) { tile.problem = "not allowed for Hermes"; return tile; }
    var source = o.statusOf(ids[0]), failed = el.querySelector(".dash-failed > span"), shown = chart && chart.dashShown || table && table.dashShown;
    if (source.stale) tile.problem = "stale" + (source.status === "ok" ? "" : " (" + source.status + ")");
    else if (source.status !== "ok") tile.problem = String(source.status);
    else if (failed) tile.problem = "empty: " + words(failed);
    if (source.at) tile.asOf = new Date(source.at * 1000).toISOString();
    if (shown) Object.assign(tile, shown());
    else if (table) tile.rows = table.querySelectorAll("tbody tr").length;
    else if (value) {
      tile.value = words(value);
      var from = change && change.getAttribute("data-from"); // the source compared with, when it is another one
      if (words(change) && o.mayTell(from)) { tile.change = words(change); if (from) tile.sources = ids.concat(from); }
    } else if (!failed && !chart && !el.querySelector("svg")) tile.value = words(mark);
    if (tile.value === "—" && !tile.problem) tile.problem = "empty";
    if (/\bNaN\b|\bundefined\b|\bInfinity\b/.test(JSON.stringify(tile))) tile.problem = "not a number";
    return tile;
  }
  /** Of a layout its tiles with figures; of a page's own code the elements it marked with their source. */
  function tilesShown(o) {
    var found = Array.prototype.filter.call(o.root.querySelectorAll("[data-source]"), function (el) { return !el.parentElement.closest("[data-source]"); }).map(function (el) {
      return el.closest(".c-card") || el;
    }).filter(function (el, i, all) { return all.indexOf(el) === i; });
    var tiles = [], length = 0;
    for (var i = 0; i < found.length && tiles.length < TILES_MAX; i++) {
      var tile = figuresOf(found[i], o);
      length += JSON.stringify(tile).length;
      if (length > TILES_CHARS) break;
      tiles.push(tile);
    }
    return { tiles: tiles, left: found.length - tiles.length };
  }

  window.dashCheck = {
    run: function (o) {
      var root = o.root, page = [], marks = [], flagged = 0;

      // 1. What the page's own code threw.
      (o.errors || []).forEach(function (e) { page.push({ kind: e.kind || "error", name: e.name || "Error", what: e.message, file: e.file, count: e.count || 1 }); });

      // 2. NaN / undefined / Infinity shown as text.
      var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), node, seen = 0;
      while ((node = walker.nextNode()) && seen < 10) {
        var t = node.textContent;
        if (/\bNaN\b|\bundefined\b|\bInfinity\b|\[object Object\]/.test(t)) {
          seen++;
          page.push({ kind: "output", what: /NaN/.test(t) ? "not_a_number" : /undefined/.test(t) ? "undefined" : /object/.test(t) ? "object_as_text" : "infinity",
            at: label(node.parentElement), text: t.trim().slice(0, 80) });
        }
      }

      // 3. Charts: empty, labels over each other, labels cut off.
      root.querySelectorAll("svg").forEach(function (svg) {
        var host = svg.closest("[data-source]");
        var ids = host ? (host.getAttribute("data-source") || "").split(/\s+/).filter(Boolean) : [];
        var hasData = ids.some(function (id) { var s = o.statusOf(id); return s.status === "ok" && s.rows > 0; });
        // Axes, ticks and gridlines are not data: a chart showing only those is empty. One mark drawn is enough.
        var drawn = hasData && Array.prototype.some.call(svg.querySelectorAll("rect, path, circle, polyline, line, polygon, ellipse"), function (m) {
          if (m.closest(".tick, .c-axis, .c-grid") || m.classList.contains("domain") || m.classList.contains("c-ref")) return false;
          if (m.getAttribute("fill") === "transparent") return false;
          var r = m.getBoundingClientRect(); return r.width > 0.5 || r.height > 0.5;
        });
        if (hasData && !drawn) page.push({ kind: "output", what: "empty_chart", at: label(svg) });
        var box = svg.getBoundingClientRect(), rects = [];
        Array.prototype.forEach.call(svg.querySelectorAll("text"), function (t) {
          if (!t.textContent.trim()) return;
          var r = t.getBoundingClientRect();
          if (r.width > 0) rects.push(r);
        });
        var over = 0, cut = 0;
        for (var i = 0; i < rects.length && over < 3; i++) {
          for (var j = i + 1; j < rects.length; j++) if (overlaps(rects[i], rects[j])) { over++; break; }
          var r = rects[i];
          if (r.left < box.left - 3 || r.right > box.right + 3 || r.top < box.top - 3 || r.bottom > box.bottom + 3) cut++;
        }
        if (over) page.push({ kind: "output", what: "labels_overlap", at: label(svg), count: over });
        if (cut) page.push({ kind: "output", what: "labels_cut", at: label(svg), count: cut });
      });

      // 4. Marks: the number shown against the data it names.
      root.querySelectorAll("[data-source][data-field]").forEach(function (el) {
        if (el.tagName === "TABLE" || el.tagName === "TH") return;
        var ids = (el.getAttribute("data-source") || "").split(/\s+/).filter(Boolean);
        if (ids.length !== 1) return;
        var st = o.statusOf(ids[0]);
        if (st.status !== "ok") return;
        var field = el.getAttribute("data-field"), wh = where(el.getAttribute("data-where")), rowAttr = el.getAttribute("data-row");
        var rows = o.rowsOf(ids[0]);
        if (!rows) return;
        var row = rowAttr != null ? rows[+rowAttr] : wh ? first(rows, wh) : rows[0];
        var shownText = (el.firstChild && el.firstChild.nodeType === 3 ? el.firstChild.textContent : el.textContent).trim();
        if (!row) {
          if (shownText && shownText !== "—") { flagged++; if (marks.length < 20) marks.push({ mark: label(el), source: ids[0], field: field, where: wh, row: rowAttr, reason: "matches no row" }); }
          return;
        }
        var value = row[field];
        var v = typeof value === "number" ? value : num(value);
        var shown = num(shownText);
        if (!isNaN(v) && !isNaN(shown) && !close(shown, v)) {
          flagged++;
          if (marks.length < 20) marks.push({ mark: label(el), source: ids[0], field: field, where: wh, row: rowAttr, shown: shownText.slice(0, 40), inData: value });
        }
      });

      var datasets = {};
      Object.keys(o.datasets).forEach(function (id) {
        var s = o.statusOf(id);
        datasets[id] = { status: s.status, message: s.message || undefined, rows: s.rows, ms: s.ms, at: s.at, cached: s.cached || undefined };
      });
      var failedSources = Object.keys(datasets).filter(function (id) { return /^(error|failed|missing|reauth|absent|off|denied|refused)$/.test(datasets[id].status); });
      var figures = tilesShown(o);
      var check = {
        version: o.version, at: new Date().toISOString(),
        status: page.length || marks.length || failedSources.length ? "failed" : "passed",
        tiles: figures.tiles, tilesLeftOut: figures.left || undefined, filters: o.params,
        page: page.slice(0, 30), marks: marks, flagged: flagged,
        sources: failedSources.map(function (id) { return { dataset: id, status: datasets[id].status, message: datasets[id].message }; })
      };
      var runs = { version: o.version, at: check.at, params: o.params, datasets: datasets, marks: marks, flagged: flagged,
        errors: (o.errors || []).slice(0, 20) };
      return { check: check, runs: runs };
    }
  };
})();
