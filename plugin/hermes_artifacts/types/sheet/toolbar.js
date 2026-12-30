/* The floating toolbar of a sheet: centred over the grid's foot, always there while the sheet can be edited. What stands
 * between the number formats and "…" follows the selection; each menu's items are also the context menus' (menus.js).
 * window.sheetToolbar(app) -> {el, sync, items: {formats, align, sizes, wrap, rule, insert, chart}, borders, colors, stepSize} */
window.sheetToolbar = function (app) {
  "use strict";
  var kit = window.kit, h = kit.h, T = app.T, S = app.S, L = app.L, fill = app.fill, fmtSel = app.fmtSel, curFmt = app.curFmt, barBtn = app.barBtn, CARET = app.CARET;
  var hu = L === "hu", DEFAULT_SIZE = 10, SIZES = [6, 7, 8, 9, 10, 11, 12, 14, 18, 24, 36, 48, 72, 96];
  var W = app.words({
    en: { tools: "Format", underlineMore: "Underline, strikethrough, clear", auto: "Automatic", autoHint: "By what each cell holds", top: "Top", middle: "Middle", bottom: "Bottom", size: "Font size", sizePh: "Type a size", badSize: "A size is 6–96",
      wrapping: "Text wrapping", overflow: "Overflow", wrap: "Wrap", clip: "Clip", colors: "Colors", custom: "Custom", none: "None", dflt: "Default", gridlines: "Show gridlines", thickness: "Thickness", thin: "Thin", mid: "Medium", thick: "Thick",
      color: "Color", askRule: "Ask Hermes to make a rule…", addHl: "Add highlight rule", addScale: "Add color scale rule", addBar: "Add data bar rule", showRules: "Show rules", askChart: "Ask Hermes for a chart…",
      suggested: "Suggested", plain: "Plain text", number: "Number", rounded: "Number (rounded)", paren: "Number (parentheses)", sci: "Scientific", percent: "Percent", percentR: "Percent (rounded)", curr: "Currency", currR: "Currency (rounded)",
      others: "Other currencies", dateTime: "Date and time", date: "Date", shortM: "Date (short month)", fullM: "Date (full month)", monthDay: "Month and day", monthYear: "Month and year", time: "Time", dateAndTime: "Date and time",
      moreActions: "More actions", find: "Find a type or format", nothing: "No format like that", spark: "Sparkline", progress: "Progress bar", duration: "Duration", pick: "Pick a date…", customF: "Custom format…", customQ: "Number format, for example #,##0.00 or yyyy-mm-dd", insRows: "Insert rows", insCols: "Insert columns", above: "Above", below: "Below", left: "Left", right: "Right",
      system: "Design system", sysNone: "None", sysAsk: "Ask Hermes to change it…", sysOff: "Follow no design system", askRuleAbout: "Conditional formatting for {r}", askChartAbout: "A chart of {r}", askSysAbout: "The sheet's design system (its look.system; now: {n})",
      saturation: "Saturation and brightness", hue: "Hue", opacity: "Opacity", eyedropper: "Pick from the screen", apply: "Apply" },
    hu: { tools: "Formázás", underlineMore: "Aláhúzás, áthúzás, törlés", auto: "Automatikus", autoHint: "A cella tartalma szerint", top: "Fent", middle: "Középen", bottom: "Lent", size: "Betűméret", sizePh: "Írj be egy méretet", badSize: "A méret 6–96 lehet",
      wrapping: "Sortörés", overflow: "Túlnyúlik", wrap: "Több sorba tör", clip: "Levágja", colors: "Színek", custom: "Egyéni", none: "Nincs", dflt: "Alapértelmezett", gridlines: "Rácsvonalak megjelenítése", thickness: "Vastagság", thin: "Vékony", mid: "Közepes", thick: "Vastag",
      color: "Szín", askRule: "Kérj szabályt a Hermestől…", addHl: "Kiemelési szabály", addScale: "Színskála szabály", addBar: "Adatsáv szabály", showRules: "Szabályok megjelenítése", askChart: "Kérj diagramot a Hermestől…",
      suggested: "Javasolt", plain: "Egyszerű szöveg", number: "Szám", rounded: "Szám (kerekítve)", paren: "Szám (zárójeles)", sci: "Tudományos", percent: "Százalék", percentR: "Százalék (kerekítve)", curr: "Pénznem", currR: "Pénznem (kerekítve)",
      others: "Más pénznemek", dateTime: "Dátum és idő", date: "Dátum", shortM: "Dátum (rövid hónap)", fullM: "Dátum (teljes hónap)", monthDay: "Hónap és nap", monthYear: "Év és hónap", time: "Idő", dateAndTime: "Dátum és idő",
      moreActions: "További műveletek", find: "Típus vagy formátum keresése", nothing: "Nincs ilyen formátum", spark: "Értékgörbe", progress: "Folyamatjelző", duration: "Időtartam", pick: "Dátum választása…", customF: "Egyéni formátum…", customQ: "Számformátum, például #,##0.00 vagy yyyy-mm-dd", insRows: "Sorok beszúrása", insCols: "Oszlopok beszúrása", above: "Fölé", below: "Alá", left: "Balra", right: "Jobbra",
      system: "Dizájnrendszer", sysNone: "Nincs", sysAsk: "Kérd meg a Hermest a módosításra…", sysOff: "Ne kövessen dizájnrendszert", askRuleAbout: "Feltételes formázás ehhez: {r}", askChartAbout: "Diagram ebből: {r}", askSysAbout: "A munkalap dizájnrendszere (look.system; most: {n})",
      saturation: "Telítettség és fényerő", hue: "Árnyalat", opacity: "Átlátszóság", eyedropper: "Szín felvétele a képernyőről", apply: "Alkalmaz" }
  });

  // ---- number formats
  var DATE = app.DATE_FMT, NUM = {
    number: [[W.number, "#,##0.00"], [W.rounded, "#,##0"], [W.paren, "#,##0.00;(#,##0.00)"], [W.sci, "0.00E+00"]],
    percent: [[W.percent, "0.00%"], [W.percentR, "0%"]],
    currency: hu ? [[W.curr, '#,##0.00 "Ft"'], [W.currR, '#,##0 "Ft"']] : [[W.curr, "$#,##0.00"], [W.currR, "$#,##0"]],
    others: [["USD", "$#,##0.00"], ["EUR", "#,##0.00 €"], ["HUF", '#,##0 "Ft"'], ["JPY", "¥#,##0"], ["GBP", "£#,##0.00"], ["CNY", '"CN¥" #,##0.00'], ["CHF", '"CHF" #,##0.00'], ["AUD", '"A$" #,##0.00'], ["CAD", '"CA$" #,##0.00'], ["PLN", '#,##0.00 "zł"'], ["CZK", '#,##0.00 "Kč"'], ["RON", '#,##0.00 "lei"']],
    date: [[W.date, DATE], [W.shortM, hu ? "yyyy. mmm d." : "mmm d, yyyy"], [W.fullM, hu ? "yyyy. mmmm d." : "mmmm d, yyyy"], [W.monthDay, hu ? "mmmm d." : "mmmm d"], [W.monthYear, hu ? "yyyy. mmmm" : "mmmm yyyy"], [W.time, "h:mm"], [W.dateAndTime, DATE + " h:mm"], [W.duration, "[h]:mm:ss", 1.5]] };
  function sample(value, num) { try { return app.F.format(value, num, L); } catch (e) { return ""; } }
  function numItems(list, value) {
    var now = curFmt().num || null;
    return list.map(function (x) { return { label: x[0], keys: sample(x[2] || value, x[1]), on: now === x[1], onClick: function () { fmtSel({ num: x[1] }); } }; });
  }
  function formats() {
    var now = curFmt(), num = now.num || null, today = app.F.toSerial ? app.F.toSerial(app.today()) + 0.5625 : 46000.5625;
    return [{ icon: "sh-checkbox", label: T.checkbox, on: !!now.check, onClick: function () { app.toggleFmt("check"); } }, { icon: "sh-dropdown", label: T.dropdown, on: !!now.options, onClick: app.dropdownDlg },
      { icon: "sh-chartLine", label: W.spark, onClick: sparkline }, { icon: "minus", label: W.progress, on: !!now.progress, disabled: !share(), onClick: function () { app.toggleFmt("progress"); } }, { sep: true },
      { label: W.auto, keys: sample(1234.5, null), on: !num, onClick: function () { fmtSel({ num: null }); } }, { label: W.plain, keys: "007", on: num === "@", onClick: function () { fmtSel({ num: "@" }); } }, { sep: true },
      { icon: "sh-num", label: W.number, items: numItems(NUM.number, 1234.5) }, { icon: "sh-pct", label: W.percent, items: numItems(NUM.percent, 0.125) },
      { icon: "sh-cur", label: W.curr, items: numItems(NUM.currency, 1234.5).concat([{ sep: true }, { hint: W.others }], numItems(NUM.others, 1234.5)) },
      { icon: "sh-date", label: W.dateTime, items: numItems(NUM.date, today).concat([{ sep: true }, { icon: "calendar", label: W.pick, onClick: pickDate }]) }, { sep: true },
      { icon: "sliders", label: W.customF, onClick: function () { app.ask(W.customQ, num || "", 60).then(function (text) { if (text) fmtSel({ num: text }); }); } }];
  }
  /** Whether the active cell holds what a progress bar shows: a number from 0 to 1. */
  function share() { var v = app.valueOf(S(), app.key(app.sr, app.sc)); return typeof v === "number" && v >= 0 && v <= 1 || !!curFmt().progress; }
  /** A line of the numbers left of the active cell (else above it), its formula left open to change. */
  function sparkline() {
    var s = S(), r = app.sr, c = app.sc, from = c, up = r;
    function number(i, j) { return i >= 0 && j >= 0 && typeof app.valueOf(s, app.key(i, j)) === "number"; }
    while (number(r, from - 1)) from--;
    while (from > c - 2 && number(up - 1, c)) up--;
    var R = from < c - 1 ? { r1: r, c1: from, r2: r, c2: c - 1 } : up < r ? { r1: up, c1: c, r2: r - 1, c2: c } : null;
    app.beginEdit("=SPARKLINE(" + (R ? app.rangeName(R) : "") + ")", "edit");
  }
  /** Every format in one list, found by typing: the menu's own items, with the submenus' under them. */
  function findFormat(anchor) {
    var all = [], list = h("div", { "class": "sh-numl", role: "listbox", "aria-label": T.numFmt }), on = 0, seen = [];
    formats().forEach(function (x) { if (x.items) x.items.forEach(function (y) { if (y.label) all.push({ item: y, words: x.label + " " + y.label, icon: x.icon }); }); else if (x.label) all.push({ item: x, words: x.label, icon: x.icon }); });
    function plain(text) { return text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }
    var field = h("input", { type: "search", "class": "sh-q-in", placeholder: W.find, "aria-label": W.find });
    function run(x) { if (x.item.disabled) return; app.closePop(); app.grid.focus(); x.item.onClick(); }
    function mark(i) { on = seen.length ? (i + seen.length) % seen.length : 0; [].forEach.call(list.children, function (el, j) { el.classList.toggle("on", j === on); el.setAttribute("aria-selected", String(j === on)); if (j === on) el.scrollIntoView({ block: "nearest" }); }); }
    function draw() {
      var words = plain(field.value).split(/\s+/).filter(Boolean);
      seen = all.filter(function (x) { var text = plain(x.words + " " + (x.item.keys || "")); return words.every(function (w) { return text.indexOf(w) >= 0; }); });
      list.replaceChildren.apply(list, seen.length ? seen.map(function (x) {
        return h("div", { role: "option", "aria-disabled": String(!!x.item.disabled), onclick: function () { run(x); } }, [h("i", { html: x.icon ? kit.icon(x.icon) : "" }), h("span", { text: x.item.label }), x.item.on ? h("i", { html: kit.icon("check") }) : h("small", { text: x.item.keys || "" })]);
      }) : [h("p", { "class": "sh-muted", text: W.nothing })]);
      mark(0);
    }
    field.addEventListener("input", draw);
    field.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); mark(on + (e.key === "ArrowDown" ? 1 : -1)); }
      else if (e.key === "Enter" && seen[on]) { e.preventDefault(); run(seen[on]); }
    });
    draw();
    app.openPop(h("div", { "class": "sh-pop sh-numf", role: "dialog", "aria-label": T.numFmt }, [field, list]), anchor);
    field.focus();
  }
  function pickDate() {
    var field = h("input", { type: "date", "class": "sh-q-in", "aria-label": W.pick, value: app.today() });
    function done() { if (!field.value) return; app.closePop(); app.grid.focus(); app.putDate(field.value); }
    field.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); done(); } });
    var el = h("div", { "class": "sh-pop sh-datep", role: "dialog", "aria-label": W.pick }, [field, h("button", { type: "button", "class": "sh-b pri", text: T.ok, onclick: done })]);
    var first = field.value;
    app.openPop(el, null, null, function () { if (field.value !== first) done(); }); app.popAtCell(el);
    field.focus();
  }

  // ---- alignment, size, wrapping
  function sizeSel(size) { app.setSize(size === DEFAULT_SIZE ? null : size); }
  function sizes() {
    var now = curFmt().size || DEFAULT_SIZE;
    return [{ label: W.sizePh + "…", onClick: function () {
      app.ask(W.size, String(now)).then(function (text) { if (text === null) return; var n = Math.round(+text); if (n >= 6 && n <= 96) sizeSel(n); else kit.toast(W.badSize, 0, "error"); });
    } }, { sep: true }].concat(SIZES.map(function (n) { return { label: String(n), on: n === now, onClick: function () { sizeSel(n); } }; }));
  }
  function stepSize(by) {
    var now = curFmt().size || DEFAULT_SIZE, next = SIZES.filter(function (n) { return by > 0 ? n > now : n < now; });
    if (next.length) sizeSel(by > 0 ? next[0] : next[next.length - 1]);
  }
  function wrapNow() { var f = curFmt(); return f.wrap ? "wrap" : f.clip ? "clip" : "overflow"; }
  function wrap() {
    return ["overflow", "wrap", "clip"].map(function (x) { return { label: W[x], icon: x === "wrap" ? "sh-wrap" : null, on: wrapNow() === x, onClick: function () { app.setWrap(x); } }; });
  }
  function align() {
    var f = curFmt(), a = f.align || null, v = f.valign || null;
    function side(id, label, icon, keys) { return { icon: icon, label: label, keys: keys, on: a === id, onClick: function () { fmtSel({ align: id }); } }; }
    function height(id, label, icon) { return { icon: icon, label: label, on: v === id, onClick: function () { fmtSel({ valign: v === id ? null : id }); } }; }
    return [side("left", T.alignL, "alignL", "Ctrl+Shift+L"), side("center", T.alignC, "alignC", "Ctrl+Shift+E"), side("right", T.alignR, "alignR", "Ctrl+Shift+R"), side(null, W.auto + " — " + W.autoHint, null), { sep: true },
      height("top", W.top, "alignTop"), height("middle", W.middle, "alignVCenter"), height("bottom", W.bottom, "alignBottom"), { sep: true },
      { icon: "fontUp", label: W.size + " " + (f.size || DEFAULT_SIZE), items: sizes() }, { icon: "sh-wrap", label: W.wrapping, items: wrap() }];
  }

  // ---- colours: Colors | Custom
  var GREYS = ["#000000", "#434343", "#666666", "#999999", "#b7b7b7", "#d9d9d9", "#f3f3f3", "#ffffff"];
  var HUES = [["#fde2e1", "#f8b4b1", "#ef7672", "#d92d20", "#8a1c14"], ["#ffe8d1", "#fdc794", "#f79646", "#dc6803", "#8a4100"], ["#fff3bf", "#ffe37a", "#f7c948", "#c99a00", "#7a5d00"], ["#d3f9d8", "#a3e6ac", "#5fc56d", "#2f9e44", "#1b5e2a"],
    ["#d2f4f0", "#97e0d8", "#4bbdb2", "#0c8599", "#075561"], ["#d0ebff", "#9acbf5", "#5aa2e6", "#1971c2", "#0f4576"], ["#e5dbff", "#c4b0fa", "#9775f0", "#7048e8", "#43299a"], ["#ffdeeb", "#fbb0cc", "#ee7aa7", "#c2255c", "#7a1539"]];
  /** o: {label, now, none (its word), write(colour or null), page (it saves nothing: the borders' pen)}. A custom colour is written once, when the popover closes. */
  function colors(anchor, o) {
    var tab = "colors", body = h("div"), tabs = h("div", { "class": "dc-tabs", role: "tablist" }), chosen = null;
    function put(value) { chosen = null; app.closePop(); o.write(value); app.grid.focus(); }
    function keep() { var value = chosen; if (!value) return; if (!app.trying) chosen = null; o.write(value); }
    function swatch(value) { return h("button", { type: "button", title: window.kitColor.nameOf(window.kitColor.parseColor(value)) + " " + value, "aria-label": value, "aria-pressed": String(o.now === value), style: "background:" + value, onclick: function () { put(value); } }); }
    function draw() {
      tabs.replaceChildren.apply(tabs, [["colors", W.colors], ["custom", W.custom]].map(function (x) {
        return h("button", { type: "button", role: "tab", "class": "kit-btn", "aria-selected": String(tab === x[0]), "aria-pressed": String(tab === x[0]), text: x[1], onclick: function () { tab = x[0]; draw(); app.placePop(); } });
      }));
      if (tab === "custom") {
        var picker = window.kitColor.picker({ value: window.kitColor.parseColor(o.now || "#5aa2e6"), labels: W, onChange: function (rgb, from) { if (from !== "set") chosen = window.kitColor.toHex({ r: rgb.r, g: rgb.g, b: rgb.b, a: 1 }).toLowerCase(); } });
        body.replaceChildren(h("div", { "class": "sh-cp" }, [picker.el]), h("button", { type: "button", "class": "sh-b pri sh-cpgo", text: W.apply, onclick: function () { put(chosen || o.now || "#5aa2e6"); } }));
        return picker.sv.focus();
      }
      var shades = [0, 1, 2, 3, 4].reduce(function (all, i) { return all.concat(HUES.map(function (hue) { return hue[i]; })); }, []);
      body.replaceChildren(h("button", { type: "button", "class": "sh-none", "aria-pressed": String(!o.now), text: o.none + (o.now ? "" : " ✓"), onclick: function () { put(null); } }),
        h("div", { "class": "sh-sw" }, GREYS.map(swatch)), h("div", { "class": "sh-sw" }, shades.map(swatch)));
    }
    draw();
    app.openPop(h("div", { "class": "sh-pop sh-colors", role: "dialog", "aria-label": o.label }, [tabs, body]), anchor, keep, o.page ? null : keep);
    var first = body.querySelector("button");
    if (first && kit.openedByKeys(anchor)) first.focus();
  }
  function cellColor(anchor, which) {
    app.commitIfEditing();
    colors(anchor, { label: which === "bg" ? T.fill : T.textColor, now: curFmt()[which] || null, none: which === "bg" ? W.none : W.dflt, write: function (value) { var patch = {}; patch[which] = value; fmtSel(patch); } });
  }

  // ---- borders: gridlines, colour and thickness for the next ones drawn, ten patterns
  var pen = { color: null, width: 1 };
  function borders(anchor) {
    app.commitIfEditing();
    if (app.ro()) return;
    var KINDS = app.BD_KINDS, off = S().look.gridlines === false;
    function line(kids, run, attrs) { return h("button", Object.assign({ type: "button", "class": "sh-flt-q", onclick: run }, attrs || {}), kids); }
    var colorBtn = line([h("span", { text: W.color }), h("i", { "class": "sh-pen", style: "background:" + (pen.color || "var(--sh-bd)") })], function () {
      colors(anchor || app.grid, { label: W.color, now: pen.color, none: W.dflt, page: true, write: function (value) { pen.color = value; borders(anchor); } });
    }, { "aria-haspopup": "dialog" });
    var widths = h("div", { "class": "sh-seg", role: "radiogroup", "aria-label": W.thickness }, [[1, W.thin], [2, W.mid], [3, W.thick]].map(function (x) {
      return h("button", { type: "button", role: "radio", "aria-checked": String(pen.width === x[0]), text: x[1], onclick: function (e) { pen.width = x[0]; [].forEach.call(e.currentTarget.parentNode.children, function (b) { b.setAttribute("aria-checked", String(b === e.currentTarget)); }); } });
    }));
    var el = h("div", { "class": "sh-pop sh-borders", role: "dialog", "aria-label": T.borders }, [
      line([h("span", { text: W.gridlines }), off ? null : h("i", { html: kit.icon("check") })], function () { app.closePop(); app.setLook({ gridlines: off ? null : false }); app.grid.focus(); }, { role: "menuitemcheckbox", "aria-checked": String(!off) }),
      colorBtn, widths, h("div", { "class": "sh-bdp" }, KINDS.map(function (x) {
        return h("button", { type: "button", title: T[x[1]], "aria-label": T[x[1]], html: app.bdIcon(x[0]), onclick: function () { app.closePop(); app.setBorder(x[0], pen); app.grid.focus(); } });
      }))]);
    app.openPop(el, anchor || null);
    if (!anchor) app.popAtCell(el);
    el.querySelector("button").focus();
  }

  // ---- conditional formatting, charts, insert, the design system
  function selName() { return app.rangeName(app.selUsed()); }
  function rule() {
    return [app.canAsk() ? { icon: "sparkle", label: W.askRule, onClick: function () { var about = fill(W.askRuleAbout, { r: selName() }); app.askHermes(about, about); } } : null, { sep: true },
      { label: W.addHl, onClick: function () { app.openRules("hl"); } }, { label: W.addScale, onClick: function () { app.openRules("scale"); } }, { label: W.addBar, onClick: function () { app.openRules("bar"); } }, { sep: true },
      { icon: "sh-rules", label: W.showRules, onClick: function () { app.openRules(); } }];
  }
  function chart() {
    return [app.canAsk() ? { icon: "sparkle", label: W.askChart, onClick: function () { var about = fill(W.askChartAbout, { r: selName() }); app.askHermes(about, about); } } : null, { sep: true }, { hint: W.suggested }].concat(
      app.charts.kindItems(function (k) { return { icon: k[2], label: k[1], onClick: function () { app.charts.add(k[0]); } }; }));
  }
  function insertRows() { return [{ icon: "sh-rowAbove", label: W.above, onClick: function () { app.insRows(false); } }, { icon: "sh-rowBelow", label: W.below, onClick: function () { app.insRows(true); } }]; }
  function insertCols() { return [{ icon: "sh-colLeft", label: W.left, onClick: function () { app.insCols(false); } }, { icon: "sh-colRight", label: W.right, onClick: function () { app.insCols(true); } }]; }
  function system() {
    var name = app.look.name() || W.sysNone;
    return [{ hint: name }, app.canAsk() ? { icon: "sparkle", label: W.sysAsk, onClick: function () { app.askHermes(W.system, fill(W.askSysAbout, { n: name })); } } : null,
      { label: W.sysOff, disabled: !S().look.system, onClick: function () { app.setLook({ system: null }); } }];
  }
  function more() {
    var merged = app.canUnmerge();
    return [{ icon: "sh-decLess", label: T.decLess, onClick: function () { app.stepDecimals(-1); } }, { icon: "sh-decMore", label: T.decMore, onClick: function () { app.stepDecimals(1); } },
      { icon: merged ? "sh-unmerge" : "sh-merge", label: merged ? T.unmerge : T.merge, onClick: merged ? app.unmergeSel : app.mergeSel }, { sep: true },
      { label: W.moreActions, items: actions() }];
  }
  function actions() {
    return [{ icon: "sh-rows", label: W.insRows, items: insertRows() }, { icon: "sh-colRight", label: W.insCols, items: insertCols() }, { sep: true }, { icon: "sh-freeze", label: T.freeze, items: app.menus.freeze() },
      { icon: "sh-sort", label: T.sort, items: app.menus.sort() }, { icon: "sh-filter", label: T.filter, onClick: app.views.filterHere }, { sep: true },
      { icon: "palette", label: W.system, items: system() }].concat(app.hosted() ? [] : [{ sep: true }, { icon: "zoomIn", label: T.view, items: app.viewItems() }]);
  }

  // ---- the bar
  function tool(label, html, run, o) {
    o = o || {};
    var b = barBtn(label + (o.keys ? " (" + o.keys + ")" : ""), html, run, o.wide ? "sh-wide" : null);
    if (o.pressed) { b.setAttribute("aria-pressed", "false"); states.push([b, o.pressed]); }
    if (o.menu) b.setAttribute("aria-haspopup", "menu");
    return b;
  }
  function menuOf(items) { return function (e, b) { app.commitIfEditing(); kit.menu(b, items()); }; }
  function sep() { return h("span", { "class": "sh-sep", "aria-hidden": "true" }); }
  function text(t) { return '<span class="sh-txt">' + kit.esc(t) + "</span>"; }
  var states = [];
  var alignBtn = tool(T.align, kit.icon("alignL") + CARET, menuOf(align), { menu: true }), context = h("span", { "class": "sh-ctx" });
  var bar = document.getElementById("sh-tools");
  bar.setAttribute("role", "toolbar"); bar.setAttribute("aria-label", W.tools);
  bar.className = "dc-pill";
  bar.append(
    tool(T.bold, kit.icon("bold"), function () { app.toggleFmt("bold"); }, { keys: "Ctrl+B", pressed: function (f) { return !!f.bold; } }),
    tool(T.italic, kit.icon("italic"), function () { app.toggleFmt("italic"); }, { keys: "Ctrl+I", wide: true, pressed: function (f) { return !!f.italic; } }),
    tool(T.underline, kit.icon("underline"), function () { app.toggleFmt("underline"); }, { keys: "Ctrl+U", wide: true, pressed: function (f) { return !!f.underline; } }),
    tool(W.underlineMore, CARET, menuOf(textItems), { menu: true, wide: true }), sep(), alignBtn, sep(),
    tool(T.textColor, kit.icon("sh-fcolor"), function (e, b) { cellColor(b, "fg"); }, { menu: true }), tool(T.fill, kit.icon("sh-bucket"), function (e, b) { cellColor(b, "bg"); }, { menu: true }),
    tool(T.borders, kit.icon("sh-borders"), function (e, b) { borders(b); }, { menu: true }), tool(T.rules, kit.icon("sh-rules"), menuOf(rule), { menu: true }),
    tool(T.chart, kit.icon("sh-chart"), menuOf(chart), { menu: true, wide: true }), sep(), tool(T.numFmt, text("123") + CARET, function (e, b) { app.commitIfEditing(); findFormat(b); }, { menu: true }), context,
    tool(T.more, kit.icon("more"), menuOf(more), { menu: true }));
  if (app.canAsk()) {
    var askBtn = barBtn(T.ask, kit.icon("sparkle") + "<span>" + kit.esc(T.ask) + "</span>", app.askSel, "sh-ask");
    bar.append(sep(), askBtn);
  }
  function textItems() {
    var f = curFmt();
    return [{ icon: "underline", label: T.underline, keys: "Ctrl+U", on: !!f.underline, onClick: function () { app.toggleFmt("underline"); } }, { icon: "strike", label: T.strike, keys: "Ctrl+Shift+X", on: !!f.strike, onClick: function () { app.toggleFmt("strike"); } },
      { sep: true }, { label: T.clearFmt, keys: "Ctrl+\\", onClick: app.clearFormats }];
  }
  // Up and down the bar with the arrows, as a toolbar's keys are.
  bar.addEventListener("keydown", function (e) {
    var step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (e.key === "Escape") { e.preventDefault(); return app.grid.focus(); }
    if (!step) return;
    var all = [].filter.call(bar.querySelectorAll("button"), function (b) { return !b.disabled && b.offsetWidth; }), i = all.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault(); all[(i + step + all.length) % all.length].focus();
  });

  /** What the selection is: "band" (whole rows or columns), "range" (cells with a number), "number", "dd", "check", "empty", "text". */
  function kindOf() {
    var s = S(), k = app.key(app.sr, app.sc), f = s.fmt[k] || {}, v = app.valueOf(s, k), many = app.multi();
    if (app.selMode !== "cells") return "band";
    if (f.options) return "dd";
    if (f.check) return "check";
    if (many) {
      var R = app.selUsed(), number = typeof v === "number", any = v !== null && v !== "";
      // shortcut: a selection of over 4000 cells is taken for numbers, until someone misses the text tools there
      if (app.area(R) > 4000) return "range";
      app.eachIn(R, function (r, c, k2) { var x = s.cells[k2]; if (x === undefined || x === null || x === "") return; any = true; if (!number && typeof app.valueOf(s, k2) === "number") number = true; });
      return number ? "range" : any ? "text" : "empty";
    }
    return typeof v === "number" ? "number" : v === null || v === "" ? "empty" : "text";
  }
  function numberFormat(num) { return function () { fmtSel({ num: curFmt().num === num ? null : num }); }; }
  var pct = "0%", shown = null;
  function contextTools(kind) {
    states = states.filter(function (x) { return !context.contains(x[0]); });
    var dropdown = function () { return tool(T.dropdown, kit.icon("sh-dropdown"), app.dropdownDlg, { pressed: function (f) { return !!f.options; } }); };
    var checkbox = function () { return tool(T.checkbox, kit.icon("sh-checkbox"), function () { app.toggleFmt("check"); }, { wide: true, pressed: function (f) { return !!f.check; } }); };
    var filter = function () { return tool(T.filter, kit.icon("sh-filter"), app.views.filterHere, { wide: true }); };
    var decimals = function () { return [tool(T.decLess, text("←.0"), function () { app.stepDecimals(-1); }, { wide: true }), tool(T.decMore, text(".00→"), function () { app.stepDecimals(1); }, { wide: true })]; };
    var wraps = function () { return tool(W.wrapping, kit.icon("sh-wrap") + CARET, menuOf(wrap), { menu: true, wide: true }); };
    if (kind === "band") return [tool(T.insert, kit.icon(app.selMode === "cols" ? "sh-colRight" : "sh-rowBelow") + CARET, menuOf(app.selMode === "cols" ? insertCols : insertRows), { menu: true, wide: true }), wraps(), filter()];
    if (kind === "range") return decimals().concat([filter()]);
    if (kind === "number") return decimals().concat([tool(T.currency, text(hu ? "Ft" : "$"), numberFormat(app.CUR_FMT), { wide: true, pressed: function (f) { return f.num === app.CUR_FMT; } }),
      tool(T.nPercent, text("%"), numberFormat(pct), { wide: true, pressed: function (f) { return f.num === pct; } })]);
    if (kind === "text") return [tool(W.size, '<span class="sh-txt sh-size"></span>' + CARET, menuOf(sizes), { menu: true, wide: true }), wraps(), dropdown()];
    if (kind === "dd") return [dropdown()];
    if (kind === "check") return [checkbox()];
    return [dropdown(), tool(T.dateToday, kit.icon("sh-date"), app.insertDate, { wide: true }), checkbox()];
  }
  function sync() {
    if (bar.hidden === !app.ro()) bar.hidden = app.ro();
    if (bar.hidden) return;
    var f = curFmt(), kind = kindOf(), sig = kind + (kind === "band" ? app.selMode : "");
    if (sig !== shown) { shown = sig; context.replaceChildren(); context.append.apply(context, contextTools(kind)); }
    states.forEach(function (x) { var on = String(!!x[1](f)); if (x[0].getAttribute("aria-pressed") !== on) x[0].setAttribute("aria-pressed", on); });
    var icon = { center: "alignC", right: "alignR" }[f.align] || "alignL", size = context.querySelector(".sh-size");
    if (alignBtn._icon !== icon) { alignBtn._icon = icon; alignBtn.innerHTML = kit.icon(icon) + CARET; }
    if (size && size.textContent !== String(f.size || DEFAULT_SIZE)) size.textContent = f.size || DEFAULT_SIZE;
  }
  return { el: bar, sync: sync, borders: borders, colors: colors, stepSize: stepSize, items: { formats: formats, align: align, wrap: wrap, rule: rule, chart: chart, text: textItems } };
};
