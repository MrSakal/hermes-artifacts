/* A free-form page as a PDF on A4 paper. Run in the page only when the person asks for it (bridge.js "export-pdf"),
 * after the host has made its frame as wide as the paper: the page lays itself out for that width, its print styles on.
 * Each sheet is a picture of its piece of the page with the page's words under it, invisible, to select and search.
 * api.py puts kit.js's textLines and pdfText in place of the line that names them. */
window.hermesPaper = function (PDFLib, title) {
  "use strict";
  /* kit: textLines, pdfText */
  var SHEET_W = 794, SHEET_H = 1123, MARGIN = 48, POINT = 0.75, SHARP = 2, SHEETS_MAX = 200;
  var LOADS_AT_ONCE = 80, LOAD_MS = 8000;
  var root = document.documentElement, missing = 0; // what the page shows and the file can't: the person is told

  function dataOf(url) {
    var stop = new AbortController(), timer = setTimeout(function () { stop.abort(); }, LOAD_MS);
    return fetch(url, { signal: stop.signal }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.blob(); }).then(function (blob) {
      return new Promise(function (resolve, reject) {
        var reader = new FileReader();
        reader.onload = function () { resolve(reader.result); }; reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
    }).catch(function () { return null; }).then(function (data) { clearTimeout(timer); return data; });
  }
  /** The data of many addresses, so many at once. */
  async function datasOf(urls) {
    var datas = [];
    for (var i = 0; i < urls.length; i += LOADS_AT_ONCE) datas = datas.concat(await Promise.all(urls.slice(i, i + LOADS_AT_ONCE).map(dataOf)));
    return datas;
  }
  /** What the page says for paper only (its @media print rules), to hold on the screen meanwhile. */
  function printRules(rules) {
    return Array.prototype.map.call(rules, function (rule) {
      if (!rule.media || !/\bprint\b/.test(rule.media.mediaText) || /not print/.test(rule.media.mediaText)) return "";
      return Array.prototype.map.call(rule.cssRules || [], function (inner) { return inner.cssText; }).join("\n");
    }).join("\n");
  }
  function sheetText(sheet) {
    try { return Promise.resolve(Array.prototype.map.call(sheet.cssRules, function (rule) { return rule.cssText; }).join("\n")); } catch (_) {}
    if (!sheet.href) return Promise.resolve("");
    return fetch(sheet.href).then(function (r) { return r.text(); }).then(function (text) { // another site's: its addresses made whole
      return text.replace(/url\(\s*["']?([^"')]+)["']?\s*\)/g, function (all, url) { return /^(data|https?):/.test(url) ? all : 'url("' + new URL(url, sheet.href).href + '")'; });
    }).catch(function () { return ""; });
  }
  /** A picture loads nothing: every address in the styles becomes its data. */
  function inlined(css) {
    var urls = [], find = /url\(\s*["']?((?:https?|blob):[^"')]+)["']?\s*\)/g, hit;
    while ((hit = find.exec(css))) if (urls.indexOf(hit[1]) < 0) urls.push(hit[1]);
    return datasOf(urls).then(function (datas) {
      urls.forEach(function (url, i) { css = css.split(url).join(datas[i] || "data:,"); });
      return css;
    });
  }
  // The picture is as tall as the whole page: a height of the window's (100vh) stays the window's.
  function windowHeights(css) { return css.replace(/(-?\d*\.?\d+)[sld]?vh\b/g, function (_, n) { return n * innerHeight / 100 + "px"; }); }

  /** A copy of the page that shows what the page shows now: typed values, drawn canvases, loaded pictures. */
  function copyOf(css) {
    var copy = root.cloneNode(true), loads = [];
    function pairs(selector, each) {
      var there = copy.querySelectorAll(selector);
      Array.prototype.forEach.call(root.querySelectorAll(selector), function (el, i) { if (there[i]) each(el, there[i]); });
    }
    function pictured(el, there, data) {
      var img = document.createElement("img"), box = el.getBoundingClientRect(), style = getComputedStyle(el);
      if (data) img.src = data; else if (box.width > 1 && box.height > 1) missing++;
      img.setAttribute("class", el.getAttribute("class") || ""); img.id = el.id;
      img.setAttribute("style", (el.getAttribute("style") || "") + ";width:" + box.width + "px;height:" + box.height + "px;display:" + style.display);
      there.replaceWith(img);
    }
    pairs("input, textarea, select", function (el, there) {
      if (el.type === "checkbox" || el.type === "radio") there.toggleAttribute("checked", el.checked);
      else if (el.tagName === "TEXTAREA") there.textContent = el.value;
      else if (el.tagName === "SELECT") Array.prototype.forEach.call(there.options, function (o, i) { o.toggleAttribute("selected", i === el.selectedIndex); });
      else there.setAttribute("value", el.type === "password" ? "" : el.value);
    });
    pairs("img", function (el, there) {
      there.removeAttribute("srcset"); there.removeAttribute("loading");
      var src = el.currentSrc || el.src;
      if (!src || /^data:/.test(src)) { if (src) there.setAttribute("src", src); return; }
      loads.push({ src: src, there: there, shows: el.naturalWidth > 0 && el.getClientRects().length > 0 });
    });
    pairs("canvas", function (el, there) { var data = null; try { data = el.toDataURL(); } catch (_) {} pictured(el, there, data); });
    pairs("video, iframe, object, embed", function (el, there) { pictured(el, there, null); });
    Array.prototype.forEach.call(copy.querySelectorAll("script, link, style, meta, title, base, picture > source, [data-hermes-ui]"), function (el) { el.remove(); });
    Array.prototype.forEach.call(copy.querySelectorAll("[style]"), function (el) { el.setAttribute("style", windowHeights(el.getAttribute("style"))); });
    var style = document.createElement("style");
    style.textContent = windowHeights(css) + "\nhtml{overflow:visible!important}*{animation:none!important;transition:none!important}";
    (copy.querySelector("head") || copy).appendChild(style);
    return datasOf(loads.map(function (load) { return load.src; })).then(function (datas) {
      loads.forEach(function (load, i) {
        if (datas[i]) load.there.setAttribute("src", datas[i]); else { load.there.removeAttribute("src"); if (load.shows) missing++; }
      });
      return copy;
    });
  }
  function pictureOf(copy, height) {
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + innerWidth + '" height="' + height + '"><foreignObject width="100%" height="100%">' +
      // characters no XML may hold, which a page's text can
      new XMLSerializer().serializeToString(copy).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "") + "</foreignObject></svg>";
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error("the page could not be drawn")); };
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    });
  }
  /** Where the page breaks: between lines and rows, never through a picture that fits a sheet; a heading stays with
   *  what follows it; before what asks for a new sheet. */
  function breaksOf(height, lines, sheet) {
    var top = root.getBoundingClientRect().top, whole = lines.map(function (line) { return [line.y, line.y + line.h]; }), asked = [];
    Array.prototype.forEach.call(document.body.querySelectorAll("*"), function (el) {
      var style = getComputedStyle(el), before = /^(page|always|left|right)$/.test(style.breakBefore), after = /^(page|always|left|right)$/.test(style.breakAfter);
      if (!before && !after && style.breakInside === "auto" && !/^(IMG|svg|CANVAS|VIDEO|TR|H[1-6])$/.test(el.tagName)) return;
      var box = el.getBoundingClientRect(), y = box.top - top, end = box.bottom - top;
      if (!box.height) return;
      if (before) asked.push(y);
      if (after) asked.push(end);
      if (/^H[1-6]$/.test(el.tagName)) end += 40; // and the first line under it
      if (end - y < sheet * 0.9) whole.push([y, end]);
    });
    whole.sort(function (a, b) { return b[1] - a[1]; });
    var breaks = [0], at = 0;
    while (at < height - 1 && breaks.length <= SHEETS_MAX) {
      var next = at + sheet;
      asked.forEach(function (y) { if (y > at + 1 && y < next) next = y; });
      if (next >= height) break;
      if (asked.indexOf(next) < 0) {
        var cut = next;
        for (var moved = true; moved;) {
          moved = false;
          for (var i = 0; i < whole.length; i++) if (whole[i][0] < cut - 0.5 && whole[i][1] > cut + 0.5 && whole[i][0] > at) { cut = whole[i][0]; moved = true; }
        }
        if (cut > at + sheet * 0.3) next = cut;
      }
      at = Math.floor(next);
      breaks.push(at);
    }
    return breaks;
  }
  function groundOf() {
    var clear = /^(transparent|rgba\(\d+, \d+, \d+, 0\))$/, body = getComputedStyle(document.body).backgroundColor, html = getComputedStyle(root).backgroundColor;
    return !clear.test(html) ? html : !clear.test(body) ? body : "#fff";
  }

  var theme = root.getAttribute("data-theme"), at = [scrollX, scrollY], prints = document.createElement("style"), sheets = Array.prototype.slice.call(document.styleSheets);
  prints.setAttribute("data-hermes-ui", "");
  prints.textContent = sheets.map(function (sheet) { try { return printRules(sheet.cssRules); } catch (_) { return ""; } }).join("\n") + "\nhtml{scrollbar-width:none!important;color-scheme:light!important}";
  function restore() {
    prints.remove();
    if (theme === null) root.removeAttribute("data-theme"); else root.setAttribute("data-theme", theme);
    scrollTo(at[0], at[1]);
  }
  async function make() {
    root.setAttribute("data-theme", "light"); // paper: a page with both looks prints its light one
    document.head.appendChild(prints);
    scrollTo(0, 0);
    await new Promise(function (resolve) { setTimeout(resolve, 200); }); // laid out for the paper
    var css = await inlined((await Promise.all(sheets.map(sheetText))).join("\n") + "\n" + prints.textContent);
    var height = Math.ceil(Math.max(root.scrollHeight, document.body.scrollHeight)), lines = textLines(root);
    var wide = innerWidth, scale = SHEET_W / wide, room = (SHEET_H - 2 * MARGIN) / scale;
    var breaks = breaksOf(height, lines, room), ground = groundOf();
    var picture = await pictureOf(await copyOf(css), height);
    restore();
    var file = await PDFLib.PDFDocument.create(), words = pdfText(PDFLib, file), canvas = document.createElement("canvas"), g = canvas.getContext("2d");
    file.setTitle(title);
    canvas.width = SHEET_W * SHARP; canvas.height = SHEET_H * SHARP;
    var count = Math.min(breaks.length, SHEETS_MAX);
    for (var i = 0; i < count; i++) {
      var from = breaks[i], tall = Math.min((i + 1 < breaks.length ? breaks[i + 1] : height) - from, room);
      g.fillStyle = "#fff"; g.fillRect(0, 0, canvas.width, canvas.height);
      g.fillStyle = ground; g.fillRect(0, 0, canvas.width, canvas.height);
      g.drawImage(picture, 0, from, wide, tall, 0, MARGIN * SHARP, SHEET_W * SHARP, tall * scale * SHARP);
      var page = file.addPage([SHEET_W * POINT, SHEET_H * POINT]);
      page.drawImage(await file.embedJpg(canvas.toDataURL("image/jpeg", 0.9)), { x: 0, y: 0, width: SHEET_W * POINT, height: SHEET_H * POINT });
      words.add(page, lines.filter(function (line) { return line.y >= from - 1 && line.y < from + tall - 1; }).map(function (line) {
        return { text: line.text, x: line.x, y: line.y - from + MARGIN / scale, w: line.w, h: line.h, size: line.size }; }), scale * POINT);
      await new Promise(function (resolve) { setTimeout(resolve, 0); });
    }
    words.finish();
    return { content: new Blob([await file.save()], { type: "application/pdf" }), sheets: count, cut: breaks.length > SHEETS_MAX, missing: missing };
  }
  return make().catch(function (e) { restore(); throw e; });
};
