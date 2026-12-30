/* hermes-artifacts Dashboard: Design.
 *
 *  Looks: dashboard.json "look" ({system, light, dark, corners, sizes, fonts}), the ready-made Mist,
 *  Ocean and Meadow, or a design system recorded once as values. Every value is checked (forms,
 *  ground bounds, contrast) before it becomes the dashboard's tokens, in light and dark.
 */
(function () {
  "use strict";
  var kit = window.kit;

  // ------------------------------------------------------------------ looks
  var LOOKS = {
    Mist: { system: { name: "Mist" },
      light: { ground: "#f5f7fa", card: "#ffffff", text: "#0f1720", muted: "#64748b", border: "#e2e8f0", good: "#15803d", warning: "#b45309", bad: "#dc2626",
        charts: ["#0d9488", "#4f46e5", "#f59e0b", "#e11d48", "#0284c7", "#65a30d", "#9333ea", "#64748b"] },
      dark: { ground: "#0e131a", card: "#151c25", text: "#e6edf5", muted: "#8796a8", border: "#222d3a", good: "#4ade80", warning: "#fbbf24", bad: "#f87171",
        charts: ["#2dd4bf", "#818cf8", "#fbbf24", "#fb7185", "#38bdf8", "#a3e635", "#c084fc", "#94a3b8"] } },
    Ocean: { system: { name: "Ocean" },
      light: { ground: "#f0f5fa", card: "#ffffff", text: "#0f2233", muted: "#5a6d80", border: "#d8e2ec", good: "#15803d", warning: "#b45309", bad: "#dc2626",
        charts: ["#1d4e89", "#7fd1ae", "#2a78d6", "#62b6e6", "#7a4fb8", "#1b9aaa", "#d9c8a0", "#7a8b99"] },
      dark: { ground: "#0b1219", card: "#15202b", text: "#e6edf5", muted: "#8796a8", border: "#222d3a", good: "#4ade80", warning: "#fbbf24", bad: "#f87171",
        charts: ["#608fcc", "#9deac8", "#2f7fe8", "#81cffe", "#a58be8", "#49b2c2", "#edddb6", "#93a3b1"] } },
    Meadow: { system: { name: "Meadow" },
      light: { ground: "#f2f5ec", card: "#ffffff", text: "#1e2a1f", muted: "#66735f", border: "#dde4d2", good: "#15803d", warning: "#b45309", bad: "#dc2626",
        charts: ["#2d6a4f", "#52b788", "#7a5c3e", "#a3b43c", "#2b8c8c", "#d99a2b", "#8a8f85", "#a8415b"] },
      dark: { ground: "#0e130e", card: "#192019", text: "#e6edf5", muted: "#8796a8", border: "#222d3a", good: "#4ade80", warning: "#fbbf24", bad: "#f87171",
        charts: ["#488166", "#72d0a2", "#917356", "#d8e983", "#4ea4a4", "#f1b454", "#a3a79e", "#c05c73"] } }
  };

  var COLOR_FORM = /^(#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})|(rgb|rgba|hsl|hsla|oklch|oklab|lab|lch)\([^()]{1,80}\))$/i;
  var probe = null;
  function rgb(c) {
    if (typeof c !== "string" || !COLOR_FORM.test(c.trim())) return null;
    if (!probe) { probe = document.createElement("i"); probe.style.display = "none"; document.documentElement.appendChild(probe); }
    probe.style.color = ""; probe.style.color = c.trim();
    if (!probe.style.color) return null;
    var m = getComputedStyle(probe).color.match(/[\d.]+/g);
    if (!m) return null;
    var v = m.map(Number);
    if (/^color\(/.test(getComputedStyle(probe).color)) v = v.slice(0, 3).map(function (x) { return x * 255; }).concat(v.slice(3));
    return { r: v[0], g: v[1], b: v[2], a: v.length > 3 ? v[3] : 1 };
  }
  function hex(c) { return "#" + [c.r, c.g, c.b].map(function (x) { return ("0" + Math.round(Math.max(0, Math.min(255, x))).toString(16)).slice(-2); }).join(""); }
  function lum(c) {
    var f = function (x) { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  }
  function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  function mix(a, b, t) { return { r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t, a: 1 }; }
  function flat(c, under) { return c.a >= 1 ? c : mix(under, { r: c.r, g: c.g, b: c.b, a: 1 }, c.a); }
  var WHITE = { r: 255, g: 255, b: 255, a: 1 }, BLACK = { r: 0, g: 0, b: 0, a: 1 };
  var LIM = null; // the ground and card bounds, as luminance (worked out on first use)
  function lims() {
    if (!LIM) {
      var g = function (x) { var v = parseInt(x, 16); return lum({ r: v, g: v, b: v, a: 1 }); };
      LIM = { ea: g("ea"), x38: g("38"), x76: g("76"), x75: g("75"), cc: g("cc"), x4f: g("4f") };
    }
    return LIM;
  }

  /** A set with its own text colour is a whole palette; one without (a page colour or chart colours changed alone) changes
   *  only what it names and leaves the rest to the theme. */
  function whole(set) { return !!set && typeof set === "object" && set.text != null; }
  /** One theme's set, checked (forms, ground bounds, contrast); null when its ground can't be used. */
  function checkSet(set, dark) {
    if (!set || typeof set !== "object") return null;
    var g = set.ground == null && !whole(set) ? (dark ? BLACK : WHITE) : rgb(set.ground);
    if (!g || g.a < 1) return null;
    var L = lum(g), B = lims();
    if (!dark && L < B.ea) { if (L < B.x76) return null; while (lum(g) < B.ea) g = mix(g, WHITE, 0.08); }
    if (dark && L > B.x38) { if (L > B.x75) return null; while (lum(g) > B.x38) g = mix(g, BLACK, 0.08); }
    var card = rgb(set.card);
    card = card ? flat(card, g) : null;
    if (!card || (!dark && lum(card) < B.cc) || (dark && lum(card) > B.x4f)) card = g;
    var text = rgb(set.text); text = text ? flat(text, g) : null;
    if (!text || contrast(text, g) < 4.5 || contrast(text, card) < 4.5) text = dark ? WHITE : BLACK;
    var muted = rgb(set.muted); muted = muted ? flat(muted, g) : null;
    if (!muted || contrast(muted, g) < 3 || contrast(muted, card) < 3) muted = mix(text, g, 0.38);
    var border = rgb(set.border); border = border ? flat(border, g) : mix(text, g, 0.85);
    var out = { ground: hex(g), card: hex(card), text: hex(text), muted: hex(muted), border: hex(border) };
    if (!whole(set)) Object.keys(out).forEach(function (k) { if (set[k] == null) delete out[k]; });
    ["good", "warning", "bad"].forEach(function (k) {
      var c = rgb(set[k]); c = c ? flat(c, g) : null;
      if (c && contrast(c, g) >= 3 && contrast(c, card) >= 3) out[k] = hex(c);
    });
    var charts = [];
    (Array.isArray(set.charts) ? set.charts.slice(0, 8) : []).forEach(function (v, i) {
      var c = rgb(v); c = c ? flat(c, g) : null;
      var close = c && charts.some(function (x) { var p = rgb(x); return p && Math.abs(p.r - c.r) + Math.abs(p.g - c.g) + Math.abs(p.b - c.b) < 24; });
      charts[i] = c && contrast(c, g) >= 1.5 && contrast(c, card) >= 1.5 && !close ? hex(c) : null;
    });
    out.charts = charts;
    return out;
  }
  function px(v, lo, hi) {
    var m = /^(\d+(?:\.\d+)?)(px|rem)$/.exec(String(v || "").trim());
    if (!m) return null;
    var n = m[2] === "rem" ? +m[1] * 16 : +m[1];
    return n >= lo && n <= hi ? m[1] + m[2] : null;
  }
  function stack(v) {
    if (typeof v !== "string" || v.length > 200) return null;
    var names = v.split(",").map(function (s) { return s.trim().replace(/^['"]|['"]$/g, ""); });
    if (!names.length || names.length > 12) return null;
    return names.every(function (n) { return /^[A-Za-z0-9 _.-]{1,60}$/.test(n); }) ? v : null;
  }
  /** The look as it can be worn: {name, light, dark, corners, sizes, fonts}, or null. */
  function check(look) {
    if (!look || typeof look !== "object") return null;
    var out = { name: look.system && look.system.name ? String(look.system.name).slice(0, 60) : "", light: checkSet(look.light, false), dark: checkSet(look.dark, true),
      corners: px(look.corners, 0, 32), sizes: {}, fonts: {} };
    var sz = look.sizes || {}, lim = { caption: [9, 18], body: [11, 22], heading: [12, 32], title: [16, 64] };
    Object.keys(lim).forEach(function (k) { var v = px(sz[k], lim[k][0], lim[k][1]); if (v) out.sizes[k] = v; });
    var f = look.fonts || {};
    if (stack(f.text)) out.fonts.text = f.text;
    if (stack(f.display)) out.fonts.display = f.display;
    return out.light || out.dark || out.corners || Object.keys(out.sizes).length || Object.keys(out.fonts).length ? out : null;
  }
  var worn = null;
  function mode() {
    var t = document.documentElement.getAttribute("data-theme");
    if (t === "dark" || t === "light") return t;
    return window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  var putKeys = []; // what the last apply set, taken off first (a preview can drop a value)
  function apply() {
    // The look dresses the dashboard's own area; the bar, the panel and the menus keep the app's theme.
    var host = (document.getElementById && document.getElementById("dash-main")) || document.documentElement;
    var st = host.style;
    putKeys.forEach(function (k) { st.removeProperty(k); });
    putKeys = [];
    if (!worn) { document.documentElement.removeAttribute("data-dash-look"); return; }
    var m = mode(), set = worn[m] || [worn.light, worn.dark].filter(whole)[0] || { charts: [] };
    var put = function (k, v) { if (v) { st.setProperty(k, v); putKeys.push(k); } };
    put("--color-bg", set.ground); put("--color-panel", set.card); put("--color-fg", set.text);
    put("--color-fg-muted", set.muted); put("--color-border-line", set.border);
    if (whole(set)) {
      put("--color-fg-secondary", hex(mix(rgb(set.text), rgb(set.muted), 0.45)));
      put("--color-border-strong", hex(mix(rgb(set.border), rgb(set.text), 0.18)));
      put("--color-hover", "color-mix(in srgb, " + set.text + " 7%, transparent)");
      put("--chart-grid", hex(mix(rgb(set.border), rgb(set.card), 0.2)));
    }
    put("--color-ok", set.good); put("--color-warn", set.warning); put("--color-bad", set.bad);
    set.charts.forEach(function (c, i) { if (c) put("--chart-" + (i + 1), c); });
    if (set.charts[0]) { put("--color-accent", set.charts[0]); put("--color-accent-soft", "color-mix(in srgb, " + set.charts[0] + " 14%, transparent)"); }
    put("--radius", worn.corners);
    put("--size-caption", worn.sizes.caption); put("--size-body", worn.sizes.body); put("--size-heading", worn.sizes.heading); put("--size-title", worn.sizes.title);
    put("--font-sans", worn.fonts.text); put("--font-display", worn.fonts.display || worn.fonts.text);
    document.documentElement.setAttribute("data-dash-look", worn.name || "custom");
  }
  var following = false;
  /** Wear a look (again: the Properties panel previews each change this way); null takes it off. */
  function wear(look) {
    worn = check(look);
    apply();
    if (!following) {
      following = true;
      if (kit.hostTheme) kit.hostTheme(function () { apply(); });
      if (window.matchMedia) matchMedia("(prefers-color-scheme: dark)").addEventListener("change", apply);
    }
    return worn;
  }

  // ------------------------------------------------------------------ the person's own changes (Properties)
  // Fonts and text sizes the panel offers; "default" removes the value (the dashboard's own).
  var FONTS = { "default": null, serif: "Georgia, Times New Roman, serif", mono: "ui-monospace, Menlo, Consolas, monospace" };
  var SIZES = { small: { caption: "11px", body: "13px", heading: "14px", title: "23px" }, "default": null,
    large: { caption: "13px", body: "16px", heading: "17px", title: "30px" } };
  function copy(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  /** The look with one change: {charts: a ready-made look's name}, {ground: the page's colour in the theme shown, where
   *  that theme can have it}, {font: FONTS key}, {corners: px} or {size: SIZES key}.
   *  Only that change is stored: with no look yet, it is all the look has. A recorded look stays in it as asRecorded, for
   *  {reset: true}, which takes every change off again. Unknown values change nothing. */
  function tweak(look, change) {
    var out = look && typeof look === "object" ? copy(look) : {}, palette = whole(out.light) || whole(out.dark), recorded = palette ? out.asRecorded || copy(out) : {};
    if (change.reset) return recorded;
    delete out.asRecorded;
    if (change.charts && LOOKS[change.charts]) {
      ["light", "dark"].forEach(function (m) { if (out[m] || !palette) out[m] = Object.assign({}, out[m], { charts: LOOKS[change.charts][m].charts.slice() }); });
    }
    if (change.ground) {
      var shown = out[mode()] || !palette ? mode() : out.light ? "light" : "dark", set = Object.assign({}, out[shown], { ground: change.ground });
      if (checkSet(set, shown === "dark")) out[shown] = set;
    }
    if (Object.prototype.hasOwnProperty.call(FONTS, change.font)) {
      out.fonts = out.fonts && typeof out.fonts === "object" ? out.fonts : {};
      if (FONTS[change.font]) { out.fonts.text = FONTS[change.font]; out.fonts.display = FONTS[change.font]; } else delete out.fonts;
    }
    if (typeof change.corners === "number" && isFinite(change.corners)) out.corners = Math.round(Math.max(0, Math.min(32, change.corners))) + "px";
    if (Object.prototype.hasOwnProperty.call(SIZES, change.size)) { if (SIZES[change.size]) out.sizes = copy(SIZES[change.size]); else delete out.sizes; }
    if (palette && JSON.stringify(out) !== JSON.stringify(recorded)) out.asRecorded = recorded;
    return out;
  }
  /** Whether the person changed the look (tweak): what Reset all takes off. */
  function adjusted(look) { return !!look && (!!look.asRecorded || (!whole(look.light) && !whole(look.dark) && Object.keys(look).length > 0)); }
  /** Which of the offered values the look has now ("" when it is none of them: as recorded). */
  function current(look) {
    look = look || {};
    var same = function (a, b) { return JSON.stringify(a || null) === JSON.stringify(b || null); };
    var fontText = look.fonts && look.fonts.text || null;
    return {
      charts: Object.keys(LOOKS).filter(function (n) { return !!look.light && same(look.light.charts, LOOKS[n].light.charts); })[0] || "",
      font: Object.keys(FONTS).filter(function (k) { return FONTS[k] === fontText; })[0] || "",
      size: Object.keys(SIZES).filter(function (k) { return same(SIZES[k], look.sizes && Object.keys(look.sizes).length ? look.sizes : null); })[0] || "",
      corners: px(look.corners, 0, 32) ? Math.round(parseFloat(look.corners) * (/rem$/.test(look.corners) ? 16 : 1)) : null
    };
  }

  // ------------------------------------------------------------------ load new data (dashboard.json "refresh")
  // "off": only the last answer on open; "open" (the default): a live run on each open; "5m", "1h": and again while open.
  var REFRESH = { off: 0, open: 0, "5m": 5 * 60 * 1000, "1h": 60 * 60 * 1000 };
  function refreshSetting(v) { return Object.prototype.hasOwnProperty.call(REFRESH, v) ? v : "open"; }
  /** Whether the timed refresh is due: a timed setting, the page in sight, its interval gone by since the last run. */
  function refreshDue(setting, lastRunAt, now, hidden) {
    var every = REFRESH[refreshSetting(setting)];
    return every > 0 && !hidden && now - lastRunAt >= every;
  }

  window.dashDesignKit = { LOOKS: LOOKS, mode: mode, rgb: rgb, contrast: contrast, flat: flat, check: check, whole: whole, wear: wear,
    tweak: tweak, adjusted: adjusted, current: current, REFRESH: REFRESH, refreshSetting: refreshSetting, refreshDue: refreshDue };
})();
