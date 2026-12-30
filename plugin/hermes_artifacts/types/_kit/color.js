/* The kit's colour picker and its arithmetic, shared by the design system page and the design canvas: a saturation
 * and brightness square, hue, alpha, the eyedropper (only where the browser has one), hex and opacity.
 * window.kitColor = { parseHex, parseColor, toHex, toHsv, fromHsv, contrastRatio, nameOf, picker }. */
(function () {
  "use strict";

  /** "#rgb", "#rgba", "#rrggbb", "#rrggbbaa" -> {r, g, b, a} (a 0..1), anything else -> null. */
  function parseHex(s) {
    var m = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(String(s == null ? "" : s).trim());
    if (!m) return null;
    var hex = m[1];
    if (hex.length <= 4) hex = hex.split("").map(function (c) { return c + c; }).join("");
    var n = function (i) { return parseInt(hex.slice(i, i + 2), 16); };
    return { r: n(0), g: n(2), b: n(4), a: hex.length === 8 ? Math.round(n(6) / 255 * 1000) / 1000 : 1 };
  }
  /** A hex or an rgb()/rgba() colour (a computed style's form) -> {r, g, b, a}; anything else -> null. */
  function parseColor(s) {
    var hex = parseHex(s);
    if (hex) return hex;
    var m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,\/]\s*([\d.]+)(%?))?\s*\)$/i.exec(String(s == null ? "" : s).trim());
    if (!m) return null;
    var a = m[4] == null ? 1 : +m[4] / (m[5] ? 100 : 1);
    return { r: Math.round(+m[1]), g: Math.round(+m[2]), b: Math.round(+m[3]), a: Math.max(0, Math.min(1, a)) };
  }
  /** {r, g, b, a} -> "#RRGGBB", or "#RRGGBBAA" when not opaque (the form tokens.json keeps). */
  function toHex(c) {
    var two = function (v) { var s = Math.round(Math.max(0, Math.min(255, v))).toString(16).toUpperCase(); return s.length < 2 ? "0" + s : s; };
    var a = c.a == null ? 1 : c.a;
    return "#" + two(c.r) + two(c.g) + two(c.b) + (a < 1 ? two(a * 255) : "");
  }
  /** {r, g, b, a} -> {h 0..360, s 0..1, v 0..1, a}. */
  function toHsv(c) {
    var r = c.r / 255, g = c.g / 255, b = c.b / 255, max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, hue = 0;
    if (d) hue = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    hue = (hue * 60 + 360) % 360;
    return { h: hue, s: max ? d / max : 0, v: max, a: c.a == null ? 1 : c.a };
  }
  var HUES = [[15, "red", "piros"], [45, "orange", "narancs"], [70, "yellow", "sárga"], [165, "green", "zöld"], [195, "teal", "türkiz"], [255, "blue", "kék"], [290, "purple", "lila"], [345, "pink", "rózsaszín"], [361, "red", "piros"]];
  /** A colour's everyday name ("Dark blue"), for what shows a colour nobody named. */
  function nameOf(c) {
    var x = toHsv(c), hu = /^hu/.test(window.kit.locale() || ""), gray = x.s < 0.12 || x.v < 0.12;
    var base = gray ? (x.v < 0.12 ? ["", "black", "fekete"] : x.v > 0.96 ? ["", "white", "fehér"] : ["", "gray", "szürke"]) : HUES.filter(function (hue) { return x.h < hue[0]; })[0];
    var shade = /black|white/.test(base[1]) ? "" : x.v < 0.5 ? (hu ? "sötét" : "dark ") : x.v > 0.75 && x.s < 0.4 ? (hu ? "világos" : "light ") : "";
    var name = shade + base[hu ? 2 : 1];
    return name.charAt(0).toUpperCase() + name.slice(1);
  }
  /** {h, s, v, a} -> {r, g, b, a} (0..255). */
  function fromHsv(x) {
    var c = x.v * x.s, hp = (x.h % 360) / 60, k = c * (1 - Math.abs(hp % 2 - 1)), m = x.v - c, rgb;
    rgb = hp < 1 ? [c, k, 0] : hp < 2 ? [k, c, 0] : hp < 3 ? [0, c, k] : hp < 4 ? [0, k, c] : hp < 5 ? [k, 0, c] : [c, 0, k];
    return { r: Math.round((rgb[0] + m) * 255), g: Math.round((rgb[1] + m) * 255), b: Math.round((rgb[2] + m) * 255), a: x.a == null ? 1 : x.a };
  }
  function linear(v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
  function luminance(c) { return 0.2126 * linear(c.r) + 0.7152 * linear(c.g) + 0.0722 * linear(c.b); }
  /** The WCAG contrast of fg read on ground (both {r, g, b, a}); a see-through fg is laid over the ground first. */
  function contrastRatio(fg, ground) {
    var a = fg.a == null ? 1 : fg.a;
    var seen = { r: fg.r * a + ground.r * (1 - a), g: fg.g * a + ground.g * (1 - a), b: fg.b * a + ground.b * (1 - a) };
    var x = luminance(seen), y = luminance(ground);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }

  /** The picker's controls, to be put in a popover: opts.value {r, g, b, a} to start from, opts.labels {saturation,
   *  hue, opacity, eyedropper}, opts.onChange(rgba, from) on every change (from: "set" when set() made it). */
  function picker(opts) {
    var h = window.kit.h, L = opts.labels, hsv = toHsv(opts.value || { r: 136, g: 136, b: 136, a: 1 });
    var sv = h("div", { "class": "kit-cp-sv", role: "slider", tabindex: "0", "aria-label": L.saturation }), knob = h("span", { "class": "kit-cp-knob" });
    sv.appendChild(knob);
    var hue = h("input", { type: "range", min: "0", max: "360", step: "1", "class": "kit-cp-hue", "aria-label": L.hue });
    var alpha = h("input", { type: "range", min: "0", max: "100", step: "1", "class": "kit-cp-alpha", "aria-label": L.opacity });
    var hexIn = h("input", { type: "text", "class": "kit-cp-hex", "aria-label": "Hex", spellcheck: "false" });
    var pct = h("input", { type: "number", min: "0", max: "100", step: "1", "class": "kit-cp-pct", "aria-label": L.opacity });
    function paint(from) {
      var rgb = fromHsv(hsv), solid = toHex({ r: rgb.r, g: rgb.g, b: rgb.b, a: 1 });
      sv.style.background = "linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(" + hsv.h + " 100% 50%))";
      knob.style.left = hsv.s * 100 + "%"; knob.style.top = (1 - hsv.v) * 100 + "%";
      alpha.style.setProperty("--cp-solid", solid);
      if (from !== "hue") hue.value = String(Math.round(hsv.h));
      if (from !== "alpha") alpha.value = String(Math.round(hsv.a * 100));
      if (from !== "hex") hexIn.value = solid;
      if (from !== "pct") pct.value = String(Math.round(hsv.a * 100));
      if (opts.onChange) opts.onChange(rgb, from);
    }
    function dragSv(e) {
      var r = sv.getBoundingClientRect();
      hsv.s = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); hsv.v = Math.max(0, Math.min(1, 1 - (e.clientY - r.top) / r.height));
      paint();
    }
    sv.addEventListener("pointerdown", function (e) { sv.setPointerCapture(e.pointerId); dragSv(e); sv.onpointermove = dragSv; });
    sv.addEventListener("pointerup", function () { sv.onpointermove = null; });
    sv.addEventListener("keydown", function (e) {
      var d = e.shiftKey ? 0.1 : 0.01;
      if (e.key === "ArrowLeft") hsv.s = Math.max(0, hsv.s - d); else if (e.key === "ArrowRight") hsv.s = Math.min(1, hsv.s + d);
      else if (e.key === "ArrowUp") hsv.v = Math.min(1, hsv.v + d); else if (e.key === "ArrowDown") hsv.v = Math.max(0, hsv.v - d); else return;
      e.preventDefault(); e.stopPropagation(); paint();
    });
    hue.addEventListener("input", function () { hsv.h = +hue.value; paint("hue"); });
    alpha.addEventListener("input", function () { hsv.a = +alpha.value / 100; paint("alpha"); });
    hexIn.addEventListener("input", function () { var p = parseHex(hexIn.value); if (p) { p.a = hsv.a; hsv = toHsv(p); paint("hex"); } });
    pct.addEventListener("input", function () { hsv.a = Math.max(0, Math.min(100, +pct.value || 0)) / 100; paint("pct"); });
    var tools = [];
    if (window.EyeDropper) tools.push(h("button", { type: "button", "class": "kit-btn", title: L.eyedropper, "aria-label": L.eyedropper, html: window.kit.icon("eyedropper"),
      onclick: function () { new window.EyeDropper().open().then(function (r) { var p = parseHex(r.sRGBHex); if (p) { p.a = hsv.a; hsv = toHsv(p); paint(); } }, function () {}); } }));
    var el = h("div", { "class": "kit-cp" }, [sv, h("div", { "class": "kit-cp-row" }, tools.concat([hue])), alpha,
      h("div", { "class": "kit-cp-row" }, [hexIn, pct, h("span", { "class": "kit-cp-unit", text: "%" })])]);
    paint("set");
    return { el: el, sv: sv, value: function () { return fromHsv(hsv); }, set: function (c, from) { hsv = toHsv(c); paint(from || "set"); } };
  }

  window.kitColor = { parseHex: parseHex, parseColor: parseColor, toHex: toHex, toHsv: toHsv, fromHsv: fromHsv, contrastRatio: contrastRatio, nameOf: nameOf, picker: picker };
})();
