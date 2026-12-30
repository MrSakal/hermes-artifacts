/* hermes-artifacts Dashboard: the page as one long picture, for its PNG and PDF exports.
 *
 * The page's copy goes into an SVG image with its styles (everything in it a data: URI) and from there on a canvas.
 * window.dashExport = {
 *   writeState(from, copy)     what is set in the controls and drawn on the canvases of `from`, written into its copy,
 *   capture(main, redraw)      -> a promise of the picture, taken before it returns: the page as it is at that moment, with
 *                              its scroll boxes opened and its charts drawn at the full width (redraw),
 *   png(picture)               -> a promise of {blob, reduced (too long for a sharp one)},
 *   pdf(picture, PDFLib, title) -> a promise of its bytes: one page as long as the dashboard, its words searchable }. */
(function () {
  "use strict";
  var kit = window.kit;
  var CANVAS_MAX = 16000;     // px: a longer side is not drawn by every graphics card
  var PDF_PAGE_MAX = 19200;   // px: 14,400 pt, the longest page a PDF viewer has to open
  var SLICE = 4000;           // px of the page in one picture of the PDF

  function writeState(from, copy) {
    var KEEPERS = "input, select, textarea, canvas", copies = copy.querySelectorAll(KEEPERS);
    from.querySelectorAll(KEEPERS).forEach(function (el, i) {
      var twin = copies[i];
      if (el.localName === "canvas") {
        var picture = document.createElement("img");
        picture.src = el.toDataURL(); picture.className = el.className;
        picture.style.cssText = el.style.cssText + ";width:" + el.clientWidth + "px;height:" + el.clientHeight + "px";
        twin.replaceWith(picture);
      } else if (el.localName === "select") Array.prototype.forEach.call(twin.options, function (option, at) { option.toggleAttribute("selected", at === el.selectedIndex); });
      else if (el.localName === "textarea") twin.textContent = el.value;
      else if (/^(checkbox|radio)$/.test(el.type)) twin.toggleAttribute("checked", el.checked);
      else twin.setAttribute("value", el.value);
    });
  }

  /** Every scroll box in it shows all it has. -> what puts them back. */
  function openScrollBoxes(main) {
    var boxes = Array.prototype.filter.call(main.querySelectorAll("*"), function (el) {
      if (el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1) return false;
      var look = getComputedStyle(el);
      return /auto|scroll/.test(look.overflowX + look.overflowY);
    }).map(function (el) { return [el, el.getAttribute("style")]; });
    boxes.forEach(function (box) {
      [["max-height", "none"], ["height", "auto"], ["overflow", "visible"]].forEach(function (rule) { box[0].style.setProperty(rule[0], rule[1], "important"); });
    });
    return function () { boxes.forEach(function (box) { if (box[1] == null) box[0].removeAttribute("style"); else box[0].setAttribute("style", box[1]); }); };
  }

  /** The page's styles, each sheet in an element of its own; in the picture a vh would be of the picture's own height.
   *  As they were written: a rule's cssText loses a shorthand with a var() that a later line of the rule adds to. */
  function stylesNow() {
    return Array.prototype.filter.call(document.styleSheets, function (sheet) { return !sheet.disabled && sheet.ownerNode && sheet.ownerNode.localName === "style"; }).map(function (sheet) {
      var style = document.createElement("style");
      if (sheet.media.length) style.media = sheet.media.mediaText;
      style.textContent = sheet.ownerNode.textContent.replace(/([\d.]+)vh\b/g, function (_, n) { return n * innerHeight / 100 + "px"; });
      return style;
    });
  }

  // shortcut: a picture from the web (http) is left blank, an SVG image loads nothing; fetch it through the host when pages need it.
  function svgOf(main, width, height) {
    var SVG = "http://www.w3.org/2000/svg", html = document.documentElement, copy = main.cloneNode(true);
    writeState(main, copy);
    var links = copy.querySelectorAll("a");
    main.querySelectorAll("a").forEach(function (a, i) { // no link is one inside a picture: its look is written on it
      var look = getComputedStyle(a);
      links[i].style.color = look.color; links[i].style.textDecoration = look.textDecoration;
    });
    copy.querySelectorAll("script, style[data-page]").forEach(function (el) { el.remove(); });
    copy.querySelectorAll("*").forEach(function (el) { // a name XML does not take would lose the whole picture
      Array.prototype.slice.call(el.attributes).forEach(function (a) { if (!/^[A-Za-z_][\w.-]*$/.test(a.name) && !a.namespaceURI) el.removeAttribute(a.name); });
    });
    copy.style.width = main.offsetWidth + "px";
    var svg = document.createElementNS(SVG, "svg"), page = html.cloneNode(false), body = document.body.cloneNode(false);
    ["data-dash-mode", "data-dash-editing"].forEach(function (name) { page.removeAttribute(name); });
    Array.prototype.forEach.call(page.attributes, function (a) { svg.setAttribute(a.name, a.value); }); // the theme's :root is the picture's
    svg.setAttribute("width", Math.max(innerWidth, width)); svg.setAttribute("height", height); // as wide as the window: its media queries hold
    var holder = svg.appendChild(document.createElementNS(SVG, "foreignObject"));
    holder.setAttribute("width", "100%"); holder.setAttribute("height", "100%");
    page.append.apply(page, stylesNow().concat(body)); body.appendChild(copy); holder.appendChild(page);
    return new XMLSerializer().serializeToString(svg).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, "");
  }

  function capture(main, redraw) {
    var html = document.documentElement, picture = {}, svg, putBack = function () {};
    html.setAttribute("data-dash-export", "");
    try {
      redraw();
      putBack = openScrollBoxes(main);
      picture.width = Math.ceil(Math.max(main.offsetWidth, main.scrollWidth)); picture.height = Math.ceil(main.scrollHeight);
      picture.ground = getComputedStyle(main).backgroundColor;
      picture.lines = kit.textLines(main);
      svg = svgOf(main, picture.width, picture.height);
    } finally {
      putBack();
      html.removeAttribute("data-dash-export");
      redraw();
    }
    return new Promise(function (resolve, reject) {
      var image = new Image();
      image.onload = function () { picture.image = image; resolve(picture); };
      image.onerror = function () { reject(new Error("the page's picture could not be drawn")); };
      image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    });
  }
  /** A stretch of the picture on a canvas. */
  function stretch(picture, top, height, scale) {
    var canvas = document.createElement("canvas"), pen = canvas.getContext("2d");
    canvas.width = Math.round(picture.width * scale); canvas.height = Math.round(height * scale);
    ["#fff", picture.ground].forEach(function (color) { pen.fillStyle = color; pen.fillRect(0, 0, canvas.width, canvas.height); });
    pen.setTransform(scale, 0, 0, scale, 0, -top * scale);
    pen.drawImage(picture.image, 0, 0);
    return canvas;
  }

  function png(picture) {
    var scale = Math.min(2, CANVAS_MAX / Math.max(picture.width, picture.height)), canvas = stretch(picture, 0, picture.height, scale);
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) { if (blob) resolve({ blob: blob, reduced: scale < 1 }); else reject(new Error("the page's picture could not be drawn")); }, "image/png");
    });
  }

  async function pdf(picture, PDFLib, title) {
    var POINT = 0.75, file = await PDFLib.PDFDocument.create(), words = kit.pdfText(PDFLib, file);
    file.setTitle(title); file.setCreator("Hermes Artifacts");
    for (var top = 0; top < picture.height; top += PDF_PAGE_MAX) {
      var height = Math.min(PDF_PAGE_MAX, picture.height - top), page = file.addPage([picture.width * POINT, height * POINT]);
      for (var at = 0; at < height; at += SLICE) {
        var part = Math.min(SLICE, height - at), image = await file.embedJpg(stretch(picture, top + at, part, 2).toDataURL("image/jpeg", 0.9));
        page.drawImage(image, { x: 0, y: (height - at - part) * POINT, width: picture.width * POINT, height: part * POINT });
      }
      words.add(page, picture.lines.filter(function (line) { return line.y >= top && line.y < top + height; }).map(function (line) { return Object.assign({}, line, { y: line.y - top }); }), POINT);
    }
    words.finish();
    return file.save();
  }

  window.dashExport = { writeState: writeState, capture: capture, png: png, pdf: pdf };
})();
