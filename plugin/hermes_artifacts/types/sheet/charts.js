/* The charts of a sheet: floating cards over the grid, each anchored at a cell (ch.at), w x h px (none given: 380 x 240, as
 * sheets.py CHART_W, CHART_H and xlsx.js have it). A click picks one: its corners resize it, its body moves it, its buttons
 * change its kind or delete it; the keys do the same (arrows move, Shift+arrows resize, Enter opens the change menu, Delete deletes).
 * The kinds beside bar, line and pie: chartkinds.js.
 * window.sheetCharts(app) -> {draw, add, chartId, kinds, spark} */
window.sheetCharts = function (app) {
  "use strict";
  var kit = window.kit, h = kit.h, T = app.T, key = app.key, parseKey = app.parseKey, parseRange = app.parseRange, S = app.S, valueOf = app.valueOf, display = app.display,
    isDate = app.isDate, fill = app.fill, clamp = app.clamp, family = app.family, textW = app.textW;
  var CHART_W = 380, CHART_H = 240, NEW_W = 480, NEW_H = 280, MIN_W = 200, MIN_H = 120, MAX_W = 1600, MAX_H = 1200;  // sheets.py _clean_chart
  var KINDS = [["bar", T.cBar, "sh-chart"], ["line", T.cLine, "sh-chartLine"], ["pie", T.cPie, "sh-chartPie"]];
  var W = app.words({
    en: { change: "Change chart", moreKinds: "More types", kind: "Change chart type", ask: "Ask Hermes to change this chart…", added: "Chart added", deleted: "Deleted “{t}”", goTo: "Go to cells", range: "Change data range…",
      rangeQ: "Which cells does the chart show?", title: "Rename…", titleQ: "The chart's title", badRange: "Enter a range like A1:C12", by: "{v} by {l}", and: " and ",
      about: "Chart “{t}” of {r}", png: "Download as PNG", noPng: "The picture could not be made", noPie: "A pie chart needs amounts above 0." },
    hu: { change: "Diagram módosítása", moreKinds: "További típusok", kind: "Diagram típusának módosítása", ask: "Kérd meg a Hermest a módosításra…", added: "Diagram hozzáadva", deleted: "Törölve: „{t}”", goTo: "Ugrás a cellákhoz", range: "Adattartomány módosítása…",
      rangeQ: "Mely cellákat mutassa a diagram?", title: "Átnevezés…", titleQ: "A diagram címe", badRange: "Adj meg egy tartományt, például A1:C12", by: "{v}, {l} szerint", and: " és ",
      about: "„{t}” diagram ({r})", png: "Letöltés PNG-ként", noPng: "A kép nem készült el", noPie: "A kördiagramhoz 0-nál nagyobb értékek kellenek." }
  });
  var cards = {}, picked = null, more = window.sheetChartKinds(app, { short: short, col: col, nice: nice, fitText: fitText });
  KINDS = [KINDS[1], KINDS[0], more.list[0], KINDS[2]].concat(more.list.slice(1));

  function chartData(s, ch) {
    var R = parseRange(ch.range);
    if (!R) return null;
    var most = [200, 8], of = [R.r2 - R.r1, R.c2 - R.c1], note = [];  // under or beside the first row and column
    if (of[0] > most[0]) note.push(fill(T.chartRows, { n: most[0], m: of[0] }));
    if (of[1] > most[1]) note.push(fill(T.chartCols, { n: most[1], m: of[1] }));
    R.r2 = Math.min(R.r2, R.r1 + most[0]); R.c2 = Math.min(R.c2, R.c1 + most[1]);
    var rows = [];
    for (var r = R.r1; r <= R.r2; r++) { var row = []; for (var c = R.c1; c <= R.c2; c++) row.push(valueOf(s, key(r, c))); rows.push(row); }
    var labelCol = R.c2 > R.c1;
    var head = rows.length > 1 && (labelCol ? rows[0].slice(1).some(function (v) { return typeof v === "string" && !isDate(v); }) : typeof rows[0][0] === "string" && typeof rows[1][0] === "number");
    var body = head ? rows.slice(1) : rows, labels = body.map(function (row, i) { return labelCol ? display(s, key(R.r1 + i + (head ? 1 : 0), R.c1), row[0]) : String(i + 1); });
    var series = [], n = 0;
    for (var j = labelCol ? 1 : 0; j < rows[0].length; j++) {
      n++;
      series.push({ name: head && rows[0][j] != null ? String(rows[0][j]) : T.series + " " + n,
        values: body.map(function (row) { return typeof row[j] === "number" ? row[j] : null; }) });
    }
    var filled = series.filter(function (x) { return x.values.some(function (v) { return v !== null; }); });  // a column of words is no series
    if (filled.length) series = filled;
    return { labels: labels, series: series, note: note.join(", "), body: body, dated: labelCol && body.every(function (row) { return isDate(row[0]); }),
      cut: note.length ? { rows: of[0] > most[0] ? of[0] : 0, cols: of[1] } : null };
  }
  function nice(v) { if (v <= 0) return 1; var p = Math.pow(10, Math.floor(Math.log10(v))), m = v / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p; }
  function short(v) { var a = Math.abs(v); return a >= 1e9 ? +(v / 1e9).toFixed(1) + "G" : a >= 1e6 ? +(v / 1e6).toFixed(1) + "M" : a >= 1e4 ? +(v / 1e3).toFixed(1) + "k" : String(+v.toFixed(2)); }
  // Eight colours, then the same ones nearer to the text's: a ninth slice is not the first one's colour.
  function col(i) { var c = "var(--chart-" + (i % 8 + 1) + ")"; return i % 16 < 8 ? c : "color-mix(in oklab, " + c + " 55%, var(--color-fg))"; }
  // A chart label cut to `room` px ("…" at its end) in the charts' 10 px type (.sh-chart text): the cells' 13 px measure, scaled.
  function fitText(s, room) {
    var fam = family(), w = function (t) { return textW(t, false, fam) * 10 / 13; };
    if (w(s) <= room) return s;
    while (s.length > 1 && w(s + "…") > room) s = s.slice(0, -1);
    return s.replace(/\s+$/, "") + "…";
  }
  function noNumbers(d) { return !d.series.some(function (s) { return s.values.some(function (v) { return v !== null; }); }); }
  function sentence(text) { return '<p class="sh-chart-no">' + kit.esc(text) + "</p>"; }
  var noPie = W.noPie;
  function chartSvg(type, d, W, H) {
    var out = '<svg class="sh-plot" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + " " + H + '" role="img">';
    if (!d || !d.labels.length || !d.series.length) return out + "</svg>";
    if (type !== "bar" && type !== "line" && type !== "pie") {
      var drawn = more.draw(type, d, W, H);
      return drawn.no ? sentence(drawn.no) : out + drawn + "</svg>";
    }
    if (noNumbers(d)) return sentence(more.noNumbers);
    if (type === "pie") {
      var vals = d.series[0].values.map(function (v) { return v > 0 ? v : 0; }), tot = vals.reduce(function (a, b) { return a + b; }, 0);
      if (!tot) return sentence(noPie);
      var cx = W / 2, cy = H / 2, rad = Math.min(W, H) / 2 - 10, a0 = -Math.PI / 2;
      if (tot > 0) vals.forEach(function (v, i) {
        if (!v) return;
        var a1 = a0 + v / tot * Math.PI * 2, big = a1 - a0 > Math.PI ? 1 : 0;
        var p = v === tot ? '<circle cx="' + cx + '" cy="' + cy + '" r="' + rad + '"' : '<path d="M' + cx + " " + cy + "L" + (cx + rad * Math.cos(a0)).toFixed(1) + " " + (cy + rad * Math.sin(a0)).toFixed(1) +
          "A" + rad + " " + rad + " 0 " + big + " 1 " + (cx + rad * Math.cos(a1)).toFixed(1) + " " + (cy + rad * Math.sin(a1)).toFixed(1) + 'Z"';
        out += p + ' style="fill:' + col(i) + ';stroke:var(--color-panel);stroke-width:1.5"><title>' + kit.esc(d.labels[i] + ": " + short(v)) + "</title>" + (v === tot ? "</circle>" : "</path>");
        a0 = a1;
      });
      return out + "</svg>";
    }
    var all = []; d.series.forEach(function (s2) { s2.values.forEach(function (v) { if (v != null) all.push(v); }); });
    var max = Math.max.apply(null, all.concat([0])), min = Math.min.apply(null, all.concat([0]));
    var top = max > 0 ? nice(max) : 0, bot = min < 0 ? -nice(-min) : 0;
    if (top === bot) top = 1;
    var L0 = 40, R0 = 8, T0 = 8, B0 = 20, pw = W - L0 - R0, ph = H - T0 - B0, y = function (v) { return T0 + (top - v) / (top - bot) * ph; };
    for (var g = 0; g <= 4; g++) {
      var gv = bot + (top - bot) * g / 4, gy = y(gv).toFixed(1);
      out += '<line x1="' + L0 + '" x2="' + (W - R0) + '" y1="' + gy + '" y2="' + gy + '" style="stroke:var(--chart-grid);stroke-width:1"/>';
      out += '<text x="' + (L0 - 5) + '" y="' + gy + '" text-anchor="end" dominant-baseline="middle">' + kit.esc(short(gv)) + "</text>";
    }
    var n = d.labels.length, gw = pw / n, every = Math.max(1, Math.ceil(n * 46 / pw));
    // a category's name whole when its slot has room for it; cut (the whole name in its tooltip) only when it has not
    d.labels.forEach(function (lb, i) {
      if (i % every) return;
      var full = String(lb), t = fitText(full, gw * every - 6);
      out += '<text x="' + (L0 + gw * (i + 0.5)).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle">' + kit.esc(t) +
        (t !== full ? "<title>" + kit.esc(full) + "</title>" : "") + "</text>";
    });
    if (type === "line") {
      d.series.forEach(function (s2, si) {
        var pts = [];
        s2.values.forEach(function (v, i) { if (v != null) pts.push((L0 + gw * (i + 0.5)).toFixed(1) + "," + y(v).toFixed(1)); });
        out += '<polyline points="' + pts.join(" ") + '" style="fill:none;stroke:' + col(si) + ';stroke-width:2;stroke-linejoin:round;stroke-linecap:round"/>';
        if (n <= 40) pts.forEach(function (p) { var xy = p.split(","); out += '<circle cx="' + xy[0] + '" cy="' + xy[1] + '" r="2.6" style="fill:' + col(si) + '"/>'; });
      });
    } else {
      var bw = Math.max(1, gw * 0.72 / d.series.length);
      d.series.forEach(function (s2, si) {
        s2.values.forEach(function (v, i) {
          if (v == null) return;
          var x = L0 + gw * i + gw * 0.14 + bw * si, y1 = y(Math.max(v, 0)), y2 = y(Math.min(v, 0));
          out += '<rect x="' + x.toFixed(1) + '" y="' + y1.toFixed(1) + '" width="' + Math.max(1, bw - 1).toFixed(1) + '" height="' + Math.max(0.5, y2 - y1).toFixed(1) + '" rx="1.5" style="fill:' + col(si) + '"><title>' +
            kit.esc(d.labels[i] + " · " + s2.name + ": " + short(v)) + "</title></rect>";
        });
      });
    }
    out += '<line x1="' + L0 + '" x2="' + (W - R0) + '" y1="' + y(0).toFixed(1) + '" y2="' + y(0).toFixed(1) + '" style="stroke:var(--chart-axis);stroke-width:1"/>';
    return out + "</svg>";
  }
  function sizeOf(ch) { return { w: ch.w || CHART_W, h: ch.h || CHART_H }; }
  function titleOf(ch) { var R = ch.title ? null : parseRange(ch.range); return ch.title || R && autoTitle(S(), R) || ch.range || T.chart; }
  function kindOf(ch) { return KINDS.some(function (k) { return k[0] === ch.type; }) ? ch.type : "bar"; }
  function chartId(s, ch) { return /^[\w-]+$/.test(s.id + ch.id) ? "sh-chart-" + s.id + "-" + ch.id : null; }
  function now(s, id) { return s.charts.filter(function (ch) { return ch.id === id; })[0]; }
  function change(s, id, patch) {
    var was = now(s, id), fwd = { op: "change_chart", id: id }, inv = { op: "change_chart", id: id };
    if (!was || app.ro()) return;
    for (var k in patch) { fwd[k] = patch[k]; inv[k] = k === "w" || k === "h" ? sizeOf(was)[k] : was[k] || (k === "type" ? "bar" : ""); }
    app.doEdit(s, [fwd], [inv]);
  }
  function drop(id) {
    var s = S(), ch = now(s, id);
    if (!ch || app.ro()) return;
    var back = { op: "add_chart" };
    for (var k in ch) back[k] = ch[k];
    picked = null;
    app.doEdit(s, [{ op: "delete_chart", id: id }], [back]);
    kit.undoToast(fill(W.deleted, { t: titleOf(ch) }), T.undo, app.undo);
    app.grid.focus();
  }
  function changeItems(id) {
    var s = S(), ch = now(s, id);
    return [{ hint: W.kind }].concat(kindItems(function (k) { return { label: k[1], icon: k[2], on: kindOf(ch) === k[0], onClick: function () { change(s, id, { type: k[0] }); } }; }),
      app.canAsk() ? [{ sep: true }, { label: W.ask, icon: "sparkle", onClick: function () { askAbout(id); } }] : []);
  }
  /** The kinds as menu items: the four usual ones, then the rest under their own heading. */
  function kindItems(item) { return KINDS.slice(0, 4).map(item).concat([{ hint: W.moreKinds }], KINDS.slice(4).map(item)); }
  function askAbout(id) {
    var s = S(), ch = now(s, id), about = fill(W.about, { t: titleOf(ch), r: ch.range });
    app.askHermes(about, about + " (chart " + ch.id + ")", app.parseRange(ch.range));
  }
  function rename(id) { app.ask(W.titleQ, now(S(), id).title || "", 120).then(function (text) { if (text) change(S(), id, { title: text }); }); }
  function pickRange(id) {
    app.ask(W.rangeQ, now(S(), id).range).then(function (text) {
      if (!text) return;
      var R = parseRange(text.trim().toUpperCase());
      if (R && R.r2 < app.MAXR && R.c2 < app.MAXC) change(S(), id, { range: app.rangeName(R) }); else kit.toast(W.badRange, 0, "error");
    });
  }
  function menu(id, x, y) {
    var s = S(), ch = now(s, id), edit = !app.ro();
    if (!ch) return;
    kit.menu(app.pointAnchor(x, y), [{ label: W.goTo, icon: "sh-search", onClick: function () { app.selectRange(parseRange(ch.range)); } }, { sep: true },
      app.canAsk() ? { label: T.ask, icon: "sparkle", onClick: function () { askAbout(id); } } : null, { sep: true },
      edit ? { label: W.kind, icon: "chart", items: changeItems(id).slice(1) } : null, edit ? { label: W.title, icon: "pencil", onClick: function () { rename(id); } } : null,
      edit ? { label: W.range, icon: "table", onClick: function () { pickRange(id); } } : null, { sep: true },
      { label: W.png, icon: "download", disabled: !cards[id].card.querySelector(".sh-plot"), onClick: function () { savePng(id); } }, { sep: true },
      edit ? { label: T.delChart, icon: "trash", keys: "Backspace", onClick: function () { drop(id); } } : null]);
  }
  /** The plot as a picture: the SVG with the page's colours written into it, drawn on a canvas at twice its size. */
  function savePng(id) {
    var card = cards[id].card, plot = card.querySelector(".sh-plot"), copy = plot.cloneNode(true), box = sizeOf(now(S(), id)), title = titleOf(now(S(), id));
    var from = plot.querySelectorAll("*"), to = copy.querySelectorAll("*");
    [].forEach.call(from, function (el, i) {
      var css = getComputedStyle(el);
      to[i].setAttribute("style", ["fill", "stroke", "stroke-width", "font-family", "font-size"].map(function (p) { return p + ":" + css.getPropertyValue(p); }).join(";"));
    });
    copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    var style = getComputedStyle(card), image = new Image(), canvas = document.createElement("canvas"), g = canvas.getContext("2d");
    canvas.width = box.w * 2; canvas.height = box.h * 2; g.scale(2, 2);
    g.fillStyle = style.backgroundColor; g.fillRect(0, 0, box.w, box.h);
    g.fillStyle = style.color; g.font = "600 13px " + family(); g.fillText(title, 12, 22);
    var x = 12, names = card.querySelectorAll(".sh-legend span");
    image.onload = function () {
      g.drawImage(image, 0, 32);
      g.font = "11px " + family();
      [].forEach.call(names, function (el) {
        var dot = el.querySelector("i");
        if (dot) { g.fillStyle = getComputedStyle(dot).backgroundColor; g.fillRect(x, box.h - 16, 8, 8); x += 12; }
        g.fillStyle = style.color; g.fillText(el.textContent, x, box.h - 8); x += g.measureText(el.textContent).width + 12;
      });
      canvas.toBlob(function (blob) { if (blob) kit.download(title.replace(/[\\/:*?"<>|]/g, " ").trim() + ".png", blob, "image/png"); else kit.toast(W.noPng, 0, "error"); });
    };
    image.onerror = function () { kit.toast(W.noPng, 0, "error"); };
    image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(copy));
  }

  function pick(id) {
    if (picked === id) return;
    picked = id;
    for (var x in cards) cards[x].card.classList.toggle("is-sel", x === id);
  }
  function make(s, ch, d) {
    var type = kindOf(ch), size = sizeOf(ch), names = type === "pie" ? (d ? d.labels : []) : (d ? d.series.map(function (x) { return x.name; }) : []), fits = size.w > 500 ? 12 : 8;
    if (type !== "bar" && type !== "line" && type !== "pie" && type !== "hbar") names = [];  // they name their parts in the plot
    var parts = names.length > (type === "pie" ? 0 : 1) ? names.slice(0, fits).map(function (n, i) { return '<span><i style="background:' + col(i) + '"></i>' + kit.esc(n) + "</span>"; }) : [];
    if (names.length > fits) parts.push("<span>" + kit.esc(fill(T.moreNames, { n: names.length - fits })) + "</span>");
    if (d && d.note && (type === "bar" || type === "line" || type === "pie")) parts.push("<span>(" + kit.esc(d.note) + ")</span>");
    var legend = parts.length ? h("div", { "class": "sh-legend", html: parts.join("") }) : null, edit = !app.ro() && !app.C.thumb;
    var title = h("span", { "class": "sh-chart-t", text: titleOf(ch) }), tools = edit ? h("span", { "class": "sh-chart-b" }) : null;
    // picked whole while commenting, titled by its name; its id: a comment's anchor on it (bridge.js selectorOf) names the
    // chart, not its place among the grid's cells, which changes as the grid draws others
    var card = h("div", { "class": "sh-chart" + (picked === ch.id ? " is-sel" : ""), id: chartId(s, ch), "data-chart": ch.id, "data-comment-whole": "", "data-comment-label": titleOf(ch),
      tabindex: app.C.thumb ? null : "0", role: "group", "aria-label": T.chart + ": " + titleOf(ch) }, [h("div", { "class": "sh-chart-h" }, [title, tools])]);
    card.style.width = size.w + "px"; card.style.height = size.h + "px";
    var legendH = legend ? 20 * Math.max(1, Math.ceil(names.slice(0, fits).reduce(function (w, n) { return w + 24 + textW(String(n), false, family()) * 11 / 13; }, 0) / (size.w - 20))) + 6 : 0;
    card.insertAdjacentHTML("beforeend", chartSvg(type, d, size.w - 2, Math.max(60, size.h - 34 - legendH)));
    if (legend && !card.querySelector(".sh-chart-no")) card.appendChild(legend);
    if (app.C.thumb) return card;
    card.addEventListener("focus", function () { pick(ch.id); });
    card.addEventListener("mousedown", function (e) { if (e.button === 0 && !e.target.closest("button, i.sh-grip")) { card.focus({ preventScroll: true }); if (edit) drag(e, s, ch.id, card, null); } });
    card.addEventListener("contextmenu", function (e) {
      e.preventDefault(); e.stopPropagation();
      card.focus({ preventScroll: true });
      var b = card.getBoundingClientRect(), byKey = e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom || !e.clientX;
      menu(ch.id, byKey ? b.left + 12 : e.clientX, byKey ? b.top + 30 : e.clientY);
    });
    card.addEventListener("keydown", function (e) { if (e.target === card) onKey(e, s, ch.id, card); });
    if (!edit) return card;
    var changeBtn = app.barBtn(W.change, kit.icon("sliders"), function (e, b) { kit.menu(b, changeItems(ch.id)); });
    changeBtn.setAttribute("aria-haspopup", "menu");
    tools.append(changeBtn, app.barBtn(T.delChart, kit.icon("trash"), function () { drop(ch.id); }));
    title.addEventListener("dblclick", function () { rename(ch.id); });
    ["nw", "ne", "sw", "se"].forEach(function (corner) {
      var grip = h("i", { "class": "sh-grip " + corner, "aria-hidden": "true" });
      grip.addEventListener("mousedown", function (e) { if (e.button === 0) { card.focus({ preventScroll: true }); drag(e, s, ch.id, card, corner); } });
      card.appendChild(grip);
    });
    return card;
  }
  /** The cell nearest to a card's top left corner (4 px into it) at x, y in the grid. */
  function cellNear(x, y) { var place = Math.max(0, app.placeAt(Math.max(0, y))); return key(clamp(S()._order ? place : app.rowOf(place), 0, app.MAXR - 1), app.colAt(Math.max(0, x))); }
  function drag(e, s, id, card, corner) {
    e.preventDefault();
    var x0 = e.clientX, y0 = e.clientY, dx = 0, dy = 0, left = card.offsetLeft, top = card.offsetTop, was = sizeOf(now(s, id)), size = { w: was.w, h: was.h }, west = /w/.test(corner || ""), north = /n/.test(corner || "");
    function move(ev) {
      dx = ev.clientX - x0; dy = ev.clientY - y0;
      if (!corner) { card.classList.add("is-drag"); card.style.transform = "translate(" + dx + "px," + dy + "px)"; return; }
      size.w = clamp(was.w + (west ? -dx : dx), MIN_W, MAX_W); size.h = clamp(was.h + (north ? -dy : dy), MIN_H, MAX_H);
      card.style.width = size.w + "px"; card.style.height = size.h + "px";
      if (west) card.style.left = left + was.w - size.w + "px";
      if (north) card.style.top = top + was.h - size.h + "px";
    }
    function up() {
      document.removeEventListener("mousemove", move); document.removeEventListener("mouseup", up);
      card.classList.remove("is-drag"); card.style.transform = "";
      if (Math.abs(dx) + Math.abs(dy) < 4) { if (corner) redraw(); return; }
      var patch = corner ? { w: Math.round(size.w), h: Math.round(size.h) } : {};
      if (!corner || west || north) {
        var at = cellNear(corner ? left + (west ? was.w - size.w : 0) : left + dx, corner ? top + (north ? was.h - size.h : 0) : top + dy);
        if (at !== now(s, id).at) patch.at = at;
      }
      if (Object.keys(patch).length) change(s, id, patch); else redraw();
    }
    document.addEventListener("mousemove", move); document.addEventListener("mouseup", up);
  }
  function redraw() { for (var id in cards) cards[id].sig = ""; draw(); }
  function onKey(e, s, id, card) {
    var step = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key], ch = now(s, id);
    if (e.ctrlKey || e.metaKey || e.altKey || !ch) return;
    if (e.key === "Escape") { e.preventDefault(); return app.grid.focus(); }
    if (app.ro()) return;
    if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); return drop(id); }
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); return kit.menu(card.querySelector(".sh-chart-b button"), changeItems(id)); }
    if (e.key === "F2") { e.preventDefault(); return rename(id); }
    if (!step) return;
    e.preventDefault();
    if (e.shiftKey) { var size = sizeOf(ch); return change(s, id, { w: clamp(size.w + step[1] * 20, MIN_W, MAX_W), h: clamp(size.h + step[0] * 20, MIN_H, MAX_H) }); }
    var a = parseKey(ch.at) || { r: 0, c: 0 };
    change(s, id, { at: key(clamp(a.r + step[0], 0, app.MAXR - 1), clamp(a.c + step[1], 0, app.MAXC - 1)) });
  }
  /** A card is made again only when what it shows changed; else it is put where it belongs. */
  function draw() {
    var s = S(), was = cards, active = document.activeElement, focused = active && active.getAttribute && active.getAttribute("data-chart");
    cards = {};
    s.charts.forEach(function (ch) {
      var d = chartData(s, ch), sig = JSON.stringify([s.id, ch.type, titleOf(ch), ch.range, ch.w, ch.h, app.ro(), d]), old = was[ch.id];
      var card = old && old.s === s && old.sig === sig ? old.card : make(s, ch, d);
      if (old && old.card === card) delete was[ch.id];
      cards[ch.id] = { s: s, sig: sig, card: card };
      var a = parseKey(ch.at) || { r: 0, c: 0 }, c = Math.max(s.freeze.cols, Math.min(a.c, app.nCols - 1)), r = Math.max(s.freeze.rows, Math.min(a.r, app.nRows - 1)), into = app.paneFor(r, c).ov.charts;
      card.style.left = app.colX[c] + 4 + "px"; card.style.top = (s._order ? app.topOf(r) : app.rowY(r)) + 4 + "px";  // a sort moves the rows, not the charts
      if (card.parentNode !== into) into.appendChild(card);
    });
    for (var id in was) was[id].card.remove();
    if (picked && !cards[picked]) picked = null;
    if (focused && cards[focused] && document.activeElement !== cards[focused].card) cards[focused].card.focus({ preventScroll: true });
  }
  /** "Quantity by Item": the numbers' headers and the labels' one. */
  function autoTitle(s, R) {
    var words = [], numbers = function (c) { return typeof valueOf(s, key(R.r1 + 1, c)) === "number"; }, some = false;
    for (var n = R.c1 + 1; n <= R.c2; n++) some = some || numbers(n);
    for (var c = R.c1; c <= R.c2; c++) {
      if (some && c > R.c1 && !numbers(c)) continue;  // a column of words is no series
      var v = s.cells[key(R.r1, c)];
      words.push(typeof v === "string" && !app.isFormula(v) ? v : "");
    }
    if (R.c1 === R.c2) return words[0];
    var values = words.slice(1).filter(Boolean);
    if (!values.length) return "";
    var list = values.length > 1 ? values.slice(0, -1).join(", ") + W.and + values[values.length - 1] : values[0];
    return (words[0] ? fill(W.by, { v: list, l: words[0] }) : list).slice(0, 120);
  }
  /** The row at or under r where a new chart at column c covers no other. */
  function freeRow(s, r, c) {
    var left = app.colX[c], boxes = s.charts.map(function (ch) {
      var a = parseKey(ch.at) || { r: 0, c: 0 }, size = sizeOf(ch), top = app.rowY(Math.max(s.freeze.rows, a.r)), x = app.colX[Math.min(a.c, app.nCols - 1)];
      return x < left + NEW_W && x + size.w > left ? { top: top, bottom: top + size.h } : null;
    }).filter(Boolean).sort(function (a, b) { return a.top - b.top; });
    r = Math.max(r, s.freeze.rows);
    boxes.forEach(function (b) { if (app.rowY(r) + NEW_H > b.top && app.rowY(r) < b.bottom) r = Math.min(app.MAXR - 1, app.rowOf(app.placeAt(b.bottom)) + 1); });
    return r;
  }
  function add(type) {
    app.commitIfEditing();
    var s = S(), R = app.selUsed(), end = app.dataEnd(s), id = app.newId("c"), col;
    if (!app.oneBlock()) return;
    if (!app.multi() || app.area(R) < 2) {  // one cell in the data: the whole of it
      if (end.r < 1 || end.c < 0 || app.sr > end.r || app.sc > end.c) return kit.toast(T.chartNeeds);
      R = { r1: Math.max(0, app.hdrRow(s)), c1: 0, r2: end.r, c2: end.c };
    }
    col = Math.min(app.MAXC - 1, Math.max(R.c2, end.c) + 1);
    app.doEdit(s, [{ op: "add_chart", id: id, type: type, range: app.rangeName(R), title: autoTitle(s, R), at: key(freeRow(s, R.r1, col), col), w: NEW_W, h: NEW_H }], [{ op: "delete_chart", id: id }]);
    if (cards[id]) { cards[id].card.focus({ preventScroll: true }); cards[id].card.scrollIntoView({ block: "nearest", inline: "nearest" }); }
    kit.undoToast(W.added, T.undo, app.undo);
  }
  document.addEventListener("mousedown", function (e) { if (picked && !e.target.closest(".sh-chart, .kit-menu, .sh-pop, .dc-pop")) pick(null); }, true);
  return { draw: draw, add: add, chartId: chartId, kinds: KINDS, kindItems: kindItems, spark: function (s, k, w, h) { return more.spark(app.numbersOf(s, k), w, h); } };
};
