/* Content from outside a doc (pasted or dropped HTML, a drawing's SVG) made safe before it meets the page:
 * parsed in an inert document, where nothing loads or runs, and cut down to the elements listed here.
 * window.docClean = { html(text) -> <body> element, svg(text) -> markup, or null when it is no drawing } */
(function () {
  "use strict";
  var SVG_NS = "http://www.w3.org/2000/svg", HTML_NS = "http://www.w3.org/1999/xhtml";
  function names(list) { return new Set(list.split(" ")); }
  // keep: stays; open: goes, its content stays; any other element goes with all it holds
  var HTML = { ns: HTML_NS,
    keep: names("a b blockquote br code del div em font h1 h2 h3 h4 h5 h6 hr i img input ins li mark ol p pre s span strike strong sub sup table tbody td tfoot th thead tr u ul"),
    open: names("abbr address article aside big caption center cite dd details dl dt figcaption figure footer form header kbd label main nav q samp section small summary time tt var") };
  var SVG = { ns: SVG_NS,
    keep: names("svg g defs symbol title desc style path rect circle ellipse line polyline polygon text tspan textPath marker pattern mask clipPath linearGradient radialGradient stop " +
      "animate animateTransform animateMotion mpath set filter feBlend feColorMatrix feComponentTransfer feComposite feDiffuseLighting feDisplacementMap feDistantLight feDropShadow feFlood " +
      "feFuncA feFuncB feFuncG feFuncR feGaussianBlur feMerge feMergeNode feMorphology feOffset fePointLight feSpecularLighting feSpotLight feTile feTurbulence view"),
    open: names("a switch") };
  // CSS or an attribute that reaches out of the drawing; a backslash could hide one
  var REACHES_OUT = /\\|image(-set)?\(|url\((?!\s*["']?#)/i;

  function clean(parent, rules) {
    Array.from(parent.childNodes).forEach(function (node) {
      if (node.nodeType === Node.TEXT_NODE) return;
      if (node.nodeType === Node.CDATA_SECTION_NODE) { node.replaceWith(node.data); return; }
      var known = node.nodeType === Node.ELEMENT_NODE && !node.prefix && node.namespaceURI === rules.ns;
      if (!known || !(rules.keep.has(node.localName) || rules.open.has(node.localName))) { node.remove(); return; }
      clean(node, rules);
      if (rules.open.has(node.localName)) { node.replaceWith.apply(node, Array.from(node.childNodes)); return; }
      cleanAttributes(node);
    });
  }
  function cleanAttributes(el) {
    var drawing = el.namespaceURI === SVG_NS;
    Array.from(el.attributes).forEach(function (a) {
      var leaves = drawing && (REACHES_OUT.test(a.value) || /^(xlink:)?href$/i.test(a.name) && !/^#/.test(a.value) || /^data-/.test(a.name));
      if (leaves || window.kit.unsafeAttribute(el, a.name, a.value)) el.removeAttributeNode(a);
    });
  }

  function html(text) {
    var body = new DOMParser().parseFromString(text, "text/html").body;
    clean(body, HTML);
    return body;
  }

  /** A drawing's own CSS, held to that drawing: @scope with no selector reaches the <style>'s parent and what it holds. */
  function scopedCss(text) {
    var sheet = new CSSStyleSheet();
    sheet.replaceSync(text);
    var rules = Array.from(sheet.cssRules).filter(function (rule) { return /^CSS(Style|Media|Keyframes)Rule$/.test(rule.constructor.name) && !REACHES_OUT.test(rule.cssText); });
    return "@scope {" + rules.map(function (rule) { return rule.cssText; }).join("\n") + "}";
  }
  function svg(text) {
    var doc = new DOMParser().parseFromString(text, "image/svg+xml"), root = doc.documentElement;
    if (!root || root.localName !== "svg" || root.namespaceURI !== SVG_NS || doc.querySelector("parsererror")) return null;
    clean(root, SVG);
    cleanAttributes(root);
    // What the page's own parser reads as HTML again (title, desc) or as CSS holds text alone.
    root.querySelectorAll("title, desc").forEach(function (el) { el.textContent = el.textContent; });
    root.querySelectorAll("style").forEach(function (el) { el.textContent = scopedCss(el.textContent); root.appendChild(el); });
    root.setAttribute("class", "w-svg");
    return new XMLSerializer().serializeToString(root);
  }

  window.docClean = { html: html, svg: svg };
})();
