/* The chart kinds beside bars, lines and pies, and the line a =SPARKLINE cell shows. Each draws all its data, or says in a
 * sentence why it can't (charts.js shows it in the plot's place): never a part of it without a word.
 * window.sheetChartKinds(app, {short, col, nice, fitText}) -> {list: [[type, label, icon]], draw(type, d, W, H) -> svg text | {no: sentence}, spark(numbers, w, h)}
 * d: charts.js chartData. */
window.sheetChartKinds = function (app, tools) {
  "use strict";
  var esc = window.kit.esc, short = tools.short, col = tools.col, nice = tools.nice, fitText = tools.fitText, fill = app.fill, isDate = app.isDate;
  var W = app.words({
    en: { hbar: "Horizontal bar chart", timeline: "Timeline", board: "Status board", kpi: "KPI tiles", funnel: "Funnel", progress: "Progress bars", waterfall: "Waterfall", heatmap: "Heatmap", sparklines: "Sparklines", total: "Total",
      many: "{m} rows do not fit here: {n} do. Make the chart bigger, or choose fewer rows or another kind.", wide: "{m} columns do not fit here: {n} do. Make the chart bigger, or choose fewer columns or another kind.", noNumbers: "This kind needs a column of numbers beside the names.",
      noDates: "A timeline needs names, and a start date (and an end date) beside them.", noStatus: "A status board needs names, and a column of words such as To do or Done beside them.", noFunnel: "A funnel shows amounts of 0 or more.", noTarget: "Progress bars need shares from 0 to 1, or an amount and its target in two columns.", of: "{v} of {t}" },
    hu: { hbar: "Vízszintes sávdiagram", timeline: "Idővonal", board: "Állapottábla", kpi: "Mutatócsempék", funnel: "Tölcsér", progress: "Folyamatjelzők", waterfall: "Vízesés", heatmap: "Hőtérkép", sparklines: "Értékgörbék", total: "Összesen",
      many: "{m} sor nem fér el itt, csak {n}. Nagyítsd meg a diagramot, vagy válassz kevesebb sort vagy más típust.", wide: "{m} oszlop nem fér el itt, csak {n}. Nagyítsd meg a diagramot, vagy válassz kevesebb oszlopot vagy más típust.", noNumbers: "Ehhez a típushoz számok kellenek a nevek mellé.",
      noDates: "Az idővonalhoz nevek kellenek, mellettük kezdő (és befejező) dátum.", noStatus: "Az állapottáblához nevek kellenek, mellettük egy oszlop szavakkal, például Teendő vagy Kész.", noFunnel: "A tölcsér 0 vagy nagyobb értékeket mutat.", noTarget: "A folyamatjelzőkhöz 0 és 1 közötti arány kell, vagy két oszlopban az érték és a célja.", of: "{v} / {t}" }
  });
  var LIST = [["hbar", W.hbar, "sh-chart"], ["timeline", W.timeline, "calendar"], ["board", W.board, "sh-rows"], ["kpi", W.kpi, "sh-num"], ["funnel", W.funnel, "filter"], ["progress", W.progress, "sliders"], ["waterfall", W.waterfall, "sh-chart"], ["heatmap", W.heatmap, "grid"], ["sparklines", W.sparklines, "sh-chartLine"]];

  function at(n) { return n.toFixed(1); }
  function text(x, y, words, more) { return '<text x="' + at(x) + '" y="' + at(y) + '" dominant-baseline="middle"' + (more || "") + ">" + esc(words) + "</text>"; }
  /** A name cut to `room`, the whole of it in its tooltip. */
  function label(x, y, words, room, more) { var t = fitText(String(words), room); return '<text x="' + at(x) + '" y="' + at(y) + '" dominant-baseline="middle"' + (more || "") + ">" + esc(t) + (t !== String(words) ? "<title>" + esc(words) + "</title>" : "") + "</text>"; }
  function bar(x, y, w, h, colour, tip) { return '<rect x="' + at(x) + '" y="' + at(y) + '" width="' + at(Math.max(0.5, w)) + '" height="' + at(Math.max(0.5, h)) + '" rx="' + Math.min(3, h / 2, Math.max(0.5, w) / 2).toFixed(1) + '" style="fill:' + colour + '"><title>' + esc(tip) + "</title></rect>"; }
  function line(x1, y1, x2, y2, axis) { return '<line x1="' + at(x1) + '" y1="' + at(y1) + '" x2="' + at(x2) + '" y2="' + at(y2) + '" style="stroke:var(--chart-' + (axis ? "axis" : "grid") + ');stroke-width:1"/>'; }
  function many(n, fits) { return n > fits ? { no: fill(W.many, { m: n, n: Math.max(0, Math.floor(fits)) }) } : null; }
  function wide(n, fits) { return n > fits ? { no: fill(W.wide, { m: n, n: Math.max(0, Math.floor(fits)) }) } : null; }
  function first(d) { return d.series[0].values.map(function (v) { return v || 0; }); }
  var ANCHOR_END = ' text-anchor="end"', MIDDLE = ' text-anchor="middle"', STRONG = ' style="fill:var(--color-fg)"';
  /** The part of the width the names at the left take. */
  function namesW(names, w) { return Math.min(w * 0.35, 12 + Math.max.apply(null, names.map(function (n) { return app.textW(String(n), false, app.family()) * 10 / 13; }))); }

  var DRAW = {
    hbar: function (d, w, h) {
      var n = d.labels.length, k = d.series.length, L = namesW(d.labels, w), R = w - 34, B = h - 18, room = (B - 4) / n, all = [0], out = "", g;
      if (room < Math.max(11, k * 4)) return many(n, (B - 4) / Math.max(11, k * 4));
      d.series.forEach(function (s) { s.values.forEach(function (v) { if (v !== null) all.push(v); }); });
      var top = Math.max.apply(null, all), low = Math.min.apply(null, all), hi = top > 0 ? nice(top) : 0, lo = low < 0 ? -nice(-low) : 0;
      if (hi === lo) hi = 1;
      function x(v) { return L + (v - lo) / (hi - lo) * (R - L); }
      for (g = 0; g <= 4; g++) { var v0 = lo + (hi - lo) * g / 4; out += line(x(v0), 4, x(v0), B) + text(x(v0), h - 8, short(v0), MIDDLE); }
      var thick = Math.min(22, room * 0.76 / k);
      d.labels.forEach(function (name, i) {
        var y0 = 4 + room * i + (room - thick * k) / 2;
        out += label(L - 6, 4 + room * (i + 0.5), name, L - 10, ANCHOR_END);
        d.series.forEach(function (s, j) {
          var v = s.values[i];
          if (v === null) return;
          out += bar(Math.min(x(0), x(v)), y0 + thick * j, Math.abs(x(v) - x(0)), Math.max(1, thick - 2), col(j), name + " · " + s.name + ": " + short(v));
          if (k === 1) out += text(Math.max(x(v), x(0)) + 4, y0 + thick / 2, short(v));
        });
      });
      return out + line(x(0), 4, x(0), B, true);
    },
    funnel: function (d, w, h) {
      var values = first(d), n = values.length, room = (h - 8) / n, L = namesW(d.labels, w), R = w - 78, most = Math.max.apply(null, values), out = "";
      if (values.some(function (v) { return v < 0; }) || most <= 0) return { no: W.noFunnel };
      if (room < 14) return many(n, (h - 8) / 14);
      values.forEach(function (v, i) {
        var bw = v / most * (R - L), y = 4 + room * i, name = d.labels[i];
        out += label(L - 6, y + room / 2, name, L - 10, ANCHOR_END) + bar((L + R - bw) / 2, y + 1, bw, room - 2, col(0), name + ": " + short(v));
        out += text(R + 6, y + room / 2, short(v) + (values[0] ? " · " + Math.round(v / values[0] * 100) + "%" : ""), STRONG);
      });
      return out;
    },
    waterfall: function (d, w, h) {
      var steps = first(d), n = steps.length + 1, L = 40, B = h - 20, room = (w - L - 8) / n, sum = 0, ends = [0], out = "", g, every = Math.max(1, Math.ceil(46 / room));
      if (room < 5) return many(steps.length, (w - L - 8) / 5 - 1);
      steps.forEach(function (v) { sum += v; ends.push(sum); });
      var top = Math.max.apply(null, ends), low = Math.min.apply(null, ends), hi = top > 0 ? nice(top) : 0, lo = low < 0 ? -nice(-low) : 0;
      if (hi === lo) hi = 1;
      function y(v) { return 8 + (hi - v) / (hi - lo) * (B - 8); }
      for (g = 0; g <= 4; g++) { var v0 = lo + (hi - lo) * g / 4; out += line(L, y(v0), w - 8, y(v0)) + text(L - 5, y(v0), short(v0), ANCHOR_END); }
      steps.concat([sum]).forEach(function (v, i) {
        var last = i === steps.length, from = last ? 0 : ends[i], to = last ? sum : ends[i + 1], x = L + room * i, name = last ? W.total : d.labels[i];
        out += bar(x + room * 0.12, Math.min(y(from), y(to)), room * 0.76, Math.abs(y(from) - y(to)), last ? "var(--chart-8)" : v < 0 ? "var(--chart-4)" : col(0), name + ": " + (last || v < 0 ? "" : "+") + short(v));
        if (!last) out += line(x + room * 0.88, y(to), x + room * 1.12, y(to), true);
        if (i % every === 0) out += label(x + room / 2, h - 8, name, room * every - 4, MIDDLE);
      });
      return out + line(L, y(0), w - 8, y(0), true);
    },
    heatmap: function (d, w, h) {
      var n = d.labels.length, k = d.series.length, L = namesW(d.labels, w), cw = (w - L - 6) / k, ch = (h - 24) / n, all = [], out = "";
      if (ch < 11) return many(n, (h - 24) / 11);
      d.series.forEach(function (s) { s.values.forEach(function (v) { if (v !== null) all.push(v); }); });
      var most = Math.max.apply(null, all), least = Math.min.apply(null, all);
      d.series.forEach(function (s, j) { out += label(L + cw * (j + 0.5), 8, s.name, cw - 4, MIDDLE); });
      d.labels.forEach(function (name, i) {
        out += label(L - 6, 18 + ch * (i + 0.5), name, L - 10, ANCHOR_END);
        d.series.forEach(function (s, j) {
          var v = s.values[i], share = v === null ? 0 : most === least ? 0.5 : (v - least) / (most - least);
          out += bar(L + cw * j + 1, 18 + ch * i + 1, cw - 2, ch - 2, v === null ? "var(--chart-grid)" : "color-mix(in oklab, var(--chart-1) " + Math.round(8 + share * 57) + "%, var(--color-panel))", name + " · " + s.name + ": " + (v === null ? "–" : short(v)));
          if (v !== null && cw > 30) out += text(L + cw * (j + 0.5), 18 + ch * (i + 0.5), short(v), MIDDLE + ' style="fill:var(--color-fg);pointer-events:none"');
        });
      });
      return out;
    },
    // one tile a column when the rows are steps in time (its last value, the change to it); else one a row
    kpi: function (d, w, h) {
      var steps = d.dated || d.series.length > 1, tiles = steps ? d.series.map(function (s) { var v = s.values.filter(function (x) { return x !== null; }); return { name: s.name, value: v[v.length - 1], from: v[v.length - 2], all: v }; }) :
        d.labels.map(function (name, i) { return { name: name, value: d.series[0].values[i] }; });
      var n = tiles.length, best = 1, side = 0, c;
      for (c = 1; c <= n; c++) { var fit = Math.min((w - 8) / c / 2.1, (h - 4) / Math.ceil(n / c)); if (fit > side) { side = fit; best = c; } }
      var tw = (w - 8) / best, th = (h - 4) / Math.ceil(n / best), out = "";
      if (tw < 70 || th < 36) return many(n, Math.floor((w - 8) / 70) * Math.floor((h - 4) / 36));
      var size = Math.min(30, th * 0.36, tw / 5);
      tiles.forEach(function (t, i) {
        var x = 4 + tw * (i % best), y = th * Math.floor(i / best), change = t.from === undefined || !t.from ? null : (t.value - t.from) / Math.abs(t.from);
        out += '<rect x="' + at(x + 3) + '" y="' + at(y + 3) + '" width="' + at(tw - 6) + '" height="' + at(th - 6) + '" rx="8" style="fill:color-mix(in srgb, var(--color-fg) 4%, transparent)"/>';
        out += label(x + 13, y + th * 0.24, t.name, tw - 26) + '<text x="' + at(x + 13) + '" y="' + at(y + th * 0.54) + '" dominant-baseline="middle" style="fill:var(--color-fg);font-weight:600;font-size:' + at(size) + 'px">' + esc(t.value === null || t.value === undefined ? "–" : short(t.value)) + "</text>";
        if (change !== null) out += text(x + 13, y + th * 0.82, (change > 0 ? "▲ +" : change < 0 ? "▼ " : "") + (change * 100).toFixed(1) + "%");
        if (t.all && t.all.length > 2 && tw > 150) out += '<g transform="translate(' + at(x + tw * 0.55) + "," + at(y + th * 0.62) + ')">' + trend(t.all, tw * 0.45 - 14, th * 0.3) + "</g>";
      });
      return out;
    },
    progress: function (d, w, h) {
      var n = d.labels.length, target = d.series[1], values = first(d), room = (h - 6) / n, L = namesW(d.labels, w), R = w - (target ? 96 : 44), out = "";
      if (!target && values.some(function (v) { return v < 0 || v > 1; })) return { no: W.noTarget };
      if (room < 13) return many(n, (h - 6) / 13);
      values.forEach(function (v, i) {
        var goal = target ? target.values[i] : 1, share = goal ? v / goal : 0, y = 3 + room * (i + 0.5), thick = Math.min(10, room * 0.5), tip = d.labels[i] + ": " + (target ? fill(W.of, { v: short(v), t: short(goal || 0) }) : Math.round(v * 100) + "%");
        out += label(L - 6, y, d.labels[i], L - 10, ANCHOR_END) + bar(L, y - thick / 2, R - L, thick, "color-mix(in srgb, var(--color-fg) 10%, transparent)", tip) + bar(L, y - thick / 2, Math.min(1, Math.max(0, share)) * (R - L), thick, col(0), tip);
        out += text(R + 6, y, Math.round(share * 100) + "%" + (target ? " · " + short(v) : ""), STRONG);
      });
      return out;
    },
    sparklines: function (d, w, h) {
      var n = d.series.length, room = (h - 6) / n, L = namesW(d.series.map(function (s) { return s.name; }), w), R = w - 48, out = "";
      if (room < 16) return wide(n, (h - 6) / 16);
      d.series.forEach(function (s, i) {
        var v = s.values.filter(function (x) { return x !== null; }), y = 3 + room * i;
        out += label(L - 6, y + room / 2, s.name, L - 10, ANCHOR_END) + '<g transform="translate(' + at(L) + "," + at(y + room * 0.12) + ')">' + trend(v, R - L, room * 0.76) + "</g>" + text(R + 6, y + room / 2, short(v[v.length - 1] || 0), STRONG);
      });
      return out;
    },
    timeline: function (d, w, h) {
      var spans = [], days = function (t) { return Date.parse(t.length > 10 ? t + "Z" : t + "T00:00Z") / 864e5; };
      d.body.forEach(function (row, i) { var dates = row.slice(1).filter(isDate); if (dates.length) { var a = days(dates[0]), b = dates[1] ? days(dates[1]) : null; spans.push({ name: d.labels[i], a: b === null ? a : Math.min(a, b), b: b === null ? null : Math.max(a, b), say: dates.slice(0, 2).join(" – ") }); } });
      if (!spans.length) return { no: W.noDates };
      var n = spans.length, room = (h - 22) / n, L = namesW(d.labels, w), R = w - 14, out = "", g;
      if (room < 12) return many(n, (h - 22) / 12);
      var from = Math.min.apply(null, spans.map(function (s) { return s.a; })), to = Math.max.apply(null, spans.map(function (s) { return s.b === null ? s.a : s.b; }));
      if (to - from < 1) to = from + 1;
      function x(t) { return L + (t - from) / (to - from) * (R - L); }
      var ticks = Math.max(1, Math.min(6, Math.floor((R - L) / 74), Math.floor(to - from)));
      for (g = 0; g <= ticks; g++) { var t = Math.round(from + (to - from) * g / ticks); out += line(x(t), 2, x(t), h - 18) + text(x(t), h - 8, new Date(t * 864e5).toLocaleDateString(app.L === "hu" ? "hu-HU" : "en-US", { month: "short", day: "numeric", year: to - from > 330 ? "2-digit" : undefined, timeZone: "UTC" }), g === ticks ? ANCHOR_END : g ? MIDDLE : ""); }
      spans.forEach(function (s, i) {
        var y = 2 + room * (i + 0.5), thick = Math.min(14, room * 0.6), tip = s.name + ": " + s.say;
        out += label(L - 6, y, s.name, L - 10, ANCHOR_END);
        if (s.b === null) out += '<circle cx="' + at(x(s.a)) + '" cy="' + at(y) + '" r="' + at(Math.min(5, thick / 2)) + '" style="fill:' + col(0) + '"><title>' + esc(tip) + "</title></circle>";
        else out += bar(x(s.a), y - thick / 2, Math.max(3, x(s.b) - x(s.a)), thick, col(0), tip);
      });
      return out;
    },
    board: function (d, w, h) {
      var place = -1, c, columns = [], by = {}, width = d.body[0] ? d.body[0].length : 0;
      for (c = 1; c < width && place < 0; c++) if (d.body.every(function (row) { return row[c] === null || typeof row[c] === "string" && !isDate(row[c]); }) && d.body.some(function (row) { return row[c]; })) place = c;
      if (place < 0) return { no: W.noStatus };
      d.body.forEach(function (row, i) { var is = row[place] || "–"; if (!by[is]) { by[is] = []; columns.push(is); } by[is].push(d.labels[i]); });
      var cw = (w - 8) / columns.length, tall = Math.max.apply(null, columns.map(function (x) { return by[x].length; })), out = "", room = Math.min(26, (h - 26) / tall);
      if (cw < 60) return wide(columns.length, (w - 8) / 60);
      if (room < 15) return many(tall, (h - 26) / 15);
      columns.forEach(function (is, j) {
        var x = 4 + cw * j;
        out += '<circle cx="' + at(x + 9) + '" cy="11" r="4" style="fill:' + col(j) + '"/>' + label(x + 18, 11.5, is + " · " + by[is].length, cw - 24, STRONG);
        by[is].forEach(function (name, i) {
          out += '<rect x="' + at(x + 3) + '" y="' + at(24 + room * i) + '" width="' + at(cw - 6) + '" height="' + at(room - 3) + '" rx="5" style="fill:color-mix(in srgb, ' + col(j) + ' 12%, transparent)"/>' + label(x + 10, 24 + room * i + (room - 3) / 2, name, cw - 20, STRONG);
        });
      });
      return out;
    }
  };
  /** A line of numbers with a light area under it, w x h px. */
  function trend(values, w, h) {
    var most = Math.max.apply(null, values), least = Math.min.apply(null, values), step = values.length > 1 ? w / (values.length - 1) : 0;
    var points = values.map(function (v, i) { return at(step ? step * i : w / 2) + " " + at(most === least ? h / 2 : (most - v) / (most - least) * h); });
    if (values.length < 2) return values.length ? '<circle cx="' + at(w / 2) + '" cy="' + at(h / 2) + '" r="2" style="fill:var(--chart-1)"/>' : "";
    return '<path d="M0 ' + at(h) + "L" + points.join("L") + "L" + at(w) + " " + at(h) + 'Z" style="fill:var(--chart-1);opacity:.14"/><path d="M' + points.join("L") + '" style="fill:none;stroke:var(--chart-1);stroke-width:1.5;stroke-linejoin:round"/>';
  }
  function bars(values, w, h) {
    var most = Math.max.apply(null, values.concat([0])), least = Math.min.apply(null, values.concat([0])), room = w / values.length, high = most - least || 1;
    return values.map(function (v, i) { return '<rect x="' + at(room * i + 0.5) + '" y="' + at((most - Math.max(v, 0)) / high * h) + '" width="' + at(Math.max(1, room - 1)) + '" height="' + at(Math.max(1, Math.abs(v) / high * h)) + '" style="fill:var(--chart-' + (v < 0 ? 4 : 1) + ')"/>'; }).join("");
  }
  function spark(numbers, w, h) {
    if (!numbers || !numbers.values.length || w < 12 || h < 8) return "";
    return '<svg width="' + (w - 1) + '" height="' + (h - 1) + '" aria-hidden="true"><g transform="translate(4,4)">' + (numbers.kind === "bar" ? bars : trend)(numbers.values, w - 9, h - 9) + "</g></svg>";
  }
  function draw(type, d, w, h) {
    if (!d || !d.labels.length) return "";
    if (type !== "timeline" && type !== "board" && !d.series.some(function (s) { return s.values.some(function (v) { return v !== null; }); })) return { no: W.noNumbers };
    if (d.cut) return d.cut.rows ? many(d.cut.rows, d.labels.length) : wide(d.cut.cols, 8);
    return DRAW[type](d, w, h);
  }
  return { list: LIST, draw: draw, spark: spark, noNumbers: W.noNumbers };
};
