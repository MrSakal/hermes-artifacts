/* The artboard side of the design canvas. Runs inside each artboard's frame: a srcdoc iframe of the
 * design runtime, which is a document (and an origin) of its own, so an artboard's script never
 * reaches the page's bridge. It renders one .dc.html with DC (dc.js) and talks to the canvas over
 * postMessage: selection, hover, text edits typed in place, wheel and pan gestures, Play links,
 * pictures for export. Booted by an "init" message; or, in a standalone HTML export, from #dc-standalone.
 */
(function () {
  "use strict";
  var DC = window.DC, kit = window.kit;
  var standalone = document.getElementById("dc-standalone");
  var st = { id: null, file: null, sources: {}, parsed: {}, urls: {}, css: {}, props: {}, propsAll: {}, mode: "edit", wheel: "forward",
    inst: null, map: new WeakMap(), sel: [], editing: null, editStart: "", space: false, errors: [], hover: null, ready: false, marks: [], marksSent: "" };

  function post(m) {
    if (standalone || window.parent === window) return;
    m.__dc = 1; m.id = st.id;
    try { window.parent.postMessage(m, "*"); } catch (e) {}
  }

  // ------------------------------------------------------------------ files
  function dir(p) { return p && p.indexOf("/") >= 0 ? p.slice(0, p.lastIndexOf("/") + 1) : ""; }
  function norm(p) {
    var out = [];
    p.split("/").forEach(function (s) { if (s === "..") out.pop(); else if (s && s !== ".") out.push(s); });
    return out.join("/");
  }
  function resolvePath(ref, file) {
    var clean = String(ref || "").trim().split("#")[0].split("?")[0];
    if (!clean || /^(data:|blob:|[a-z][a-z0-9+.-]*:|\/\/)/i.test(clean)) return null;
    return clean.charAt(0) === "/" ? norm(clean.slice(1)) : norm(dir(file) + clean);
  }
  function url(ref, file) {
    var p = resolvePath(ref, file);
    if (p == null) return null;
    if (st.urls[p]) return st.urls[p];
    var q = String(ref).replace(/^(\.{1,2}\/)+/, "").split("?")[0];
    return st.urls[q] || null;
  }
  function css(ref, file) {
    var p = resolvePath(ref, file);
    return p != null && st.css[p] != null ? st.css[p] : null;
  }
  function get(path) {
    if (st.parsed[path]) return st.parsed[path];
    if (st.sources[path] == null) return null;
    return (st.parsed[path] = DC.parse(st.sources[path]));
  }

  // ------------------------------------------------------------------ design-system components (<x-import>)
  // A system may carry components/bundle.js: one classic script that sets window.<Namespace> = {Button, …}.
  // With React in its own components/lib/ its components are React components, mounted in a root per
  // <x-import>; without, they are plain functions props -> Node. Nothing is fetched: the scripts are the
  // artifact's files, sent by the canvas once per frame.
  var X = { sys: [], ran: {}, roots: new Map(), running: false, err: null, errs: [] };
  function runCode(code) {
    var s = document.createElement("script");
    s.textContent = code;
    X.running = true; X.err = null;
    try { (document.head || document.documentElement).appendChild(s); } catch (e) { X.err = e; }
    X.running = false;
    s.remove();
    return !X.err;
  }
  /** Run each system's scripts once: [{id, libs: [{name, code}], bundle}] (libs react first). True when one was new. */
  function installSystems(list) {
    var added = false;
    (Array.isArray(list) ? list : []).forEach(function (sys) {
      if (!sys || !sys.id || X.ran[sys.id] || typeof sys.bundle !== "string") return;
      X.ran[sys.id] = 1; added = true;
      var libs = Array.isArray(sys.libs) ? sys.libs : [], react = libs.length > 0;
      libs.forEach(function (l) {
        // One React per frame: a second system's copy would split hooks.
        if (/^react[.-]/i.test(l.name) && !/^react-dom/i.test(l.name) && window.React) return;
        if (/^react-dom/i.test(l.name) && window.ReactDOM) return;
        if (!runCode(String(l.code || ""))) X.errs.push(new Error(l.name + ": " + (X.err && X.err.message || X.err)));
      });
      if (react && !(window.React && window.ReactDOM)) return; // React the copy doesn't carry: no mount
      var head = /^\s*\/\*\s*@ds-bundle:\s*(\{[^\n]*\})\s*\*\//.exec(sys.bundle), ns = null, before = {};
      try { ns = head && JSON.parse(head[1]).namespace; } catch (e) {}
      Object.keys(window).forEach(function (k) { before[k] = 1; });
      if (!runCode(sys.bundle)) X.errs.push(new Error("bundle.js: " + (X.err && X.err.message || X.err)));
      if (!ns || !own(window, ns)) ns = Object.keys(window).filter(function (k) { return !before[k] && window[k] && typeof window[k] === "object"; })[0] || null;
      if (ns && window[ns]) X.sys.push({ ns: ns, react: react });
    });
    return added;
  }
  function own(o, k) { return o != null && Object.prototype.hasOwnProperty.call(o, k); }
  /** "Ns.Name" in that system, or a bare "Name" in each system in order: {C, sys} or null. */
  function xFind(name) {
    var parts = String(name || "").split("."), first = X.sys.filter(function (s) { return s.ns === parts[0]; })[0];
    var tries = first && parts.length > 1 ? [[first, parts.slice(1)]] : X.sys.map(function (s) { return [s, parts]; });
    for (var i = 0; i < tries.length; i++) {
      var v = window[tries[i][0].ns], path = tries[i][1];
      for (var j = 0; j < path.length && v != null; j++) v = own(v, path[j]) ? v[path[j]] : null;
      if (typeof v === "function" || (tries[i][0].react && v && typeof v === "object" && v.$$typeof)) return { C: v, sys: tries[i][0] };
    }
    return null;
  }
  function xSig(spec) {
    try { return JSON.stringify(spec, function (k, v) { return typeof v === "function" ? "ƒ" + (v.name || "") : v; }); } catch (e) { return String(Math.random()); }
  }
  function xDrop(el) {
    var root = X.roots.get(el);
    if (!root) return;
    X.roots.delete(el);
    try { root.unmount(); } catch (e) {}
  }
  /** A plain-function component as a Node (null when it can't be one). */
  function xDom(spec) {
    var f = xFind(spec.name);
    if (!f || f.sys.react) return null;
    var p = Object.assign({}, spec.props), ch = spec.children;
    if (ch != null) p.children = typeof ch === "string" ? ch : ch.map(function (k) {
      if (typeof k === "string") return document.createTextNode(k);
      if (k.x) return xDom(k.x);
      var t = document.createElement("template"); t.innerHTML = k.html; return t.content.firstChild;
    }).filter(Boolean);
    try { var n = f.C(p); return n && n.nodeType ? n : null; } catch (e) { fail(new Error(spec.name + ": " + (e && e.message || e))); return null; }
  }
  var RX = null; // React helpers, made once React is there
  function rx() {
    var R = window.React;
    if (RX && RX.R === R) return RX;
    function Boundary(p) { R.Component.call(this, p); this.state = { bad: false, sig: p.sig }; }
    Boundary.prototype = Object.create(R.Component.prototype);
    Boundary.prototype.constructor = Boundary;
    Boundary.getDerivedStateFromError = function () { return { bad: true }; };
    Boundary.getDerivedStateFromProps = function (p, s) { return p.sig !== s.sig ? { bad: false, sig: p.sig } : null; };
    Boundary.prototype.componentDidCatch = function (e) { fail(new Error(this.props.name + ": " + (e && e.message || e))); };
    Boundary.prototype.render = function () { return this.state.bad ? null : this.props.children; };
    function Raw(p) { return R.createElement("span", { style: { display: "contents" }, dangerouslySetInnerHTML: { __html: p.html } }); }
    return (RX = { R: R, Boundary: Boundary, Raw: Raw });
  }
  function xElement(spec, key) {
    var h = rx(), R = h.R, f = xFind(spec.name);
    if (!f) return R.createElement("x-import", { key: key, "data-dc-ximport": spec.name });
    if (!f.sys.react) { // a plain one inside a React one
      return R.createElement("span", { key: key, style: { display: "contents" }, ref: function (n) {
        if (n) { var d = xDom(spec); n.replaceChildren(); if (d) n.appendChild(d); }
      } });
    }
    var p = Object.assign({ key: key }, spec.props), ch = spec.children;
    if (ch == null) return R.createElement(f.C, p);
    if (typeof ch === "string") return R.createElement(f.C, p, ch);
    return R.createElement.apply(null, [f.C, p].concat(ch.map(function (k) {
      return typeof k === "string" ? k : k.x ? xElement(k.x) : R.createElement(h.Raw, { html: k.html });
    })));
  }
  /** Render an <x-import> host (dc.js calls this after each render of its artboard). */
  function xRender(el, spec) {
    var f = xFind(spec.name), sig = xSig(spec);
    if (f && f.sys.react && window.React && window.ReactDOM) {
      var D = window.ReactDOM, root = X.roots.get(el);
      if (!root) {
        el.replaceChildren(); el.__dcXSig = null;
        root = D.createRoot ? D.createRoot(el) : { render: function (t) { D.render(t, el); }, unmount: function () { D.unmountComponentAtNode(el); } };
        X.roots.set(el, root);
      }
      var h = rx(), tree = h.R.createElement(h.Boundary, { name: spec.name, sig: sig }, xElement(spec));
      try { if (D.flushSync) D.flushSync(function () { root.render(tree); }); else root.render(tree); }
      catch (e) { fail(new Error(spec.name + ": " + (e && e.message || e))); xDrop(el); el.replaceChildren(); }
      return;
    }
    xDrop(el);
    // A plain function is called again only when what it gets changes.
    if (el.__dcXSig === sig) return;
    el.__dcXSig = sig;
    var n = f ? xDom(spec) : null;
    el.replaceChildren();
    if (n) el.appendChild(n);
  }
  function xSweep() { X.roots.forEach(function (r, el) { if (!el.isConnected) xDrop(el); }); }
  var XI = { has: function (name) { return !!xFind(name); }, render: xRender, sweep: xSweep };

  // ------------------------------------------------------------------ render
  function live() { return st.mode !== "edit" && st.mode !== "export"; }
  function fail(err) {
    var msg = String(err && err.message || err).slice(0, 400);
    if (st.errors.indexOf(msg) < 0) st.errors.push(msg);
    post({ t: "error", errors: st.errors.slice(0, 10) });
    if (standalone) console.error(err);
  }
  function headLinks(parsed) {
    var made = [];
    (parsed.head.links || []).forEach(function (href) {
      var n = null;
      if (/^https:\/\/fonts\.googleapis\.com\/css2?\?/.test(href)) {
        n = document.createElement("link"); n.rel = "stylesheet"; n.href = href; n.crossOrigin = "anonymous";
      } else {
        var c = css(href, st.file);
        if (c != null) {
          n = document.createElement("style");
          n.textContent = c.replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/g, function (m, q, ref) {
            var u = url(ref, resolvePath(href, st.file) || st.file); return u ? 'url("' + u + '")' : m;
          });
        }
      }
      if (n) { n.setAttribute("data-dc-head", ""); made.push(n); }
    });
    DC.replaceHead(document.head, "[data-dc-head]", made);
  }
  function mount() {
    if (st.inst) st.inst.unmount();
    st.errors = []; st.map = new WeakMap(); st.drawn = null;
    document.body.replaceChildren();
    var parsed = get(st.file);
    if (!parsed) { fail(new Error("no file " + st.file)); return; }
    document.documentElement.lang = parsed.head.lang || "en";
    document.title = parsed.head.title || st.file;
    headLinks(parsed);
    if (parsed.missing) fail(new Error("no <x-dc> in " + st.file));
    if (parsed.propsError) fail(new Error(parsed.propsError));
    X.errs.forEach(fail);
    DC.longTexts.hold = !st.ready; // until the fonts are in (settle)
    st.inst = DC.mount({ doc: document, host: document.body, file: st.file, parsed: parsed, get: get, props: st.props, url: url, css: css,
      live: live, map: st.map, onError: fail, onRender: rendered, xi: XI });
    if (!st.errors.length) post({ t: "error", errors: [] });
    post({ t: "mounted" }); // drawn and picks: its pictures and fonts may still come (ready)
    if (!st.ready) settle().then(function () { st.ready = true; post({ t: "ready" }); sendMarks(); });
  }
  var selTimer = 0;
  function rendered() {
    st.drawn = null;
    if (selTimer) return;
    selTimer = setTimeout(function () { selTimer = 0; if (st.sel.length) sendSel(); sendMarks(); }, 16);
  }
  /** Fit to content: the lowest drawn element's bottom plus the top box's bottom padding (0: nothing drawn). A box
   *  reaching the artboard's bottom is measured by what it holds (it stretches to the artboard, as its top box). */
  function contentBottom() {
    var bottom = 0, top = null, pad = 0;
    Array.prototype.forEach.call(document.body.querySelectorAll("*"), function (el) {
      if (!infoOf(el) || el.closest("[data-dc-ui]")) return;
      var r = el.getBoundingClientRect(), stretched = r.bottom >= innerHeight - 1 && el.children.length > 0;
      if (!top) { top = el; if (stretched) pad = parseFloat(getComputedStyle(el).paddingBottom) || 0; }
      if ((!r.width && !r.height) || stretched) return;
      bottom = Math.max(bottom, r.bottom + window.scrollY);
    });
    return bottom ? Math.ceil(bottom + pad) : 0;
  }
  /** The canvas's open threads' parts here (st.marks: their template ids): where each is drawn (null: not drawn), sent
   *  when that changed (a render, its pictures come, a resize), for their numbered marks on the canvas (design.js
   *  locate: V6s, an element's thread had none, the artboard drawn in a frame of its own). */
  function sendMarks() {
    if (!st.marks.length) return;
    var rects = {};
    st.marks.forEach(function (tid) { var el = elementsOf(tid)[0]; rects[tid] = el ? rectOf(el) : null; });
    var k = JSON.stringify(rects);
    if (k !== st.marksSent) { st.marksSent = k; post({ t: "marks", rects: rects }); }
  }
  window.addEventListener("resize", sendMarks);
  /** The long texts drawn whole: held to their first piece until the fonts are in, or until one is edited or measured. */
  function drawWhole() {
    DC.longTexts.hold = false;
    if (!DC.longTexts.held || !st.inst) return;
    DC.longTexts.held = false;
    st.inst.refresh(st.inst.files());
  }
  function settle() {
    var imgs = Array.prototype.map.call(document.images, function (i) { return i.decode ? i.decode().catch(function () {}) : 0; });
    // A frame the browser isn't drawing may never finish decoding: wait 4 s at most.
    var all = Promise.all([document.fonts ? document.fonts.ready : 0].concat(imgs));
    return Promise.race([all, new Promise(function (r) { setTimeout(r, 4000); })]).then(function () {
      drawWhole();
      // Two frames; a frame out of view may get no animation frames at all, so a timer too.
      return new Promise(function (r) { requestAnimationFrame(function () { requestAnimationFrame(r); }); setTimeout(r, 120); });
    });
  }

  // ------------------------------------------------------------------ selection
  function infoOf(el) { return el && el.nodeType === 1 ? st.map.get(el) : null; }
  /** The element a click means: the nearest rendered template element; inside a <dc-import>, its host. */
  function pick(t) {
    var drawing = t && t.closest && t.closest("svg[data-dc-drawing]");
    if (drawing) t = drawing; // a drawn stroke is one thing: its path is never picked on its own
    for (var n = t; n && n !== document.documentElement; n = n.parentElement) {
      var info = infoOf(n);
      if (!info) continue;
      if (!info.inner) return n;
      for (var u = n.parentElement; u; u = u.parentElement) { var i2 = infoOf(u); if (i2 && !i2.inner && i2.tpl === info.tpl) return u; }
    }
    return null;
  }
  function rectOf(el) {
    var r = el.getBoundingClientRect();
    if (!r.width && !r.height && el.children.length) {
      var rs = Array.prototype.map.call(el.children, rectOf).filter(function (x) { return x.w || x.h; });
      if (!rs.length) return { x: r.left, y: r.top, w: 0, h: 0 };
      var x = Math.min.apply(null, rs.map(function (b) { return b.x; })), y = Math.min.apply(null, rs.map(function (b) { return b.y; }));
      return { x: x, y: y, w: Math.max.apply(null, rs.map(function (b) { return b.x + b.w; })) - x, h: Math.max.apply(null, rs.map(function (b) { return b.y + b.h; })) - y };
    }
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  }
  /** The elements drawn for a template element, all found once after each render (st.drawn). */
  function elementsOf(tid) {
    var parsed = get(st.file), node = parsed && parsed.nodes[tid];
    if (!node) return [];
    if (!st.drawn) {
      st.drawn = new Map();
      document.body.querySelectorAll("*").forEach(function (el) {
        var i = st.map.get(el);
        if (!i || i.inner) return;
        if (st.drawn.has(i.tpl)) st.drawn.get(i.tpl).push(el); else st.drawn.set(i.tpl, [el]);
      });
    }
    return st.drawn.get(node) || [];
  }
  var COMPUTED = ["color", "backgroundColor", "fontSize", "fontWeight", "fontFamily", "lineHeight", "textAlign", "paddingTop", "paddingRight",
    "paddingBottom", "paddingLeft", "rowGap", "columnGap", "borderTopLeftRadius", "width", "height", "display", "flexDirection",
    "justifyContent", "alignItems", "flexWrap", "gridTemplateColumns", "gridTemplateRows", "opacity", "borderTopWidth", "borderTopStyle",
    "borderTopColor", "boxShadow", "letterSpacing", "marginTop", "marginRight", "marginBottom", "marginLeft", "position",
    "top", "left", "zIndex", "overflow", "overflowX", "overflowY", "cursor", "pointerEvents", "objectFit", "whiteSpace", "textOverflow",
    "textDecorationColor", "boxSizing", "aspectRatio", "transition", "animation", "fontStyle", "filter", "backdropFilter", "transform", "textDecorationLine"];
  /** The colour an element is read on: the first ancestor's (or its own) background that paints, else white. */
  function groundOf(el) {
    for (var p = el; p && p.nodeType === 1; p = p.parentElement) {
      var bg = getComputedStyle(p).backgroundColor;
      if (bg && !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(bg)) return bg;
    }
    return "rgb(255, 255, 255)";
  }
  /** How an element is placed: absolute (box: its left, top in its containing block, and size before its transform) or in the flow of
   *  its parent (axis: "x" in a row, else "y"). */
  function placement(el) {
    var cs = getComputedStyle(el), r = el.getBoundingClientRect(), abs = cs.position === "absolute" || cs.position === "fixed";
    var pcs = el.parentElement ? getComputedStyle(el.parentElement) : null;
    var row = pcs && /flex/.test(pcs.display) && /^row/.test(pcs.flexDirection);
    // extra: what a width or height style leaves out of the drawn size (padding and border, when content-box)
    var px = function (k) { return parseFloat(cs[k]) || 0; }, content = cs.boxSizing !== "border-box";
    var holder = el.offsetParent || document.documentElement; // what left and top count from
    return { abs: abs, pw: holder.clientWidth, ph: holder.clientHeight, box: { x: abs ? parseFloat(cs.left) || 0 : 0, y: abs ? parseFloat(cs.top) || 0 : 0, w: Math.round(el.offsetWidth == null ? r.width : el.offsetWidth), h: Math.round(el.offsetHeight == null ? r.height : el.offsetHeight) }, axis: row ? "x" : "y",
      inFlex: !!pcs && /flex/.test(pcs.display), ground: groundOf(el),
      extraW: content ? px("paddingLeft") + px("paddingRight") + px("borderLeftWidth") + px("borderRightWidth") : 0,
      extraH: content ? px("paddingTop") + px("paddingBottom") + px("borderTopWidth") + px("borderBottomWidth") : 0 };
  }
  function sendSel() {
    var items = st.sel.map(function (tid) {
      var els = elementsOf(tid), el = els[0], cs = el ? getComputedStyle(el) : null, comp = {};
      if (cs) COMPUTED.forEach(function (k) { comp[k] = cs[k]; });
      return { tid: tid, rects: els.slice(0, 50).map(rectOf), computed: comp, count: els.length, place: el ? placement(el) : null,
        text: el ? (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 200) : "" };
    });
    post({ t: "sel", items: items });
  }
  /** Where the selected elements are while a drag or a resize goes on, once a frame. */
  var movingRaf = 0;
  function sendMoving() {
    if (movingRaf) return;
    movingRaf = requestAnimationFrame(function () {
      movingRaf = 0;
      post({ t: "sel", moving: true, items: st.sel.map(function (tid) {
        var els = elementsOf(tid);
        return { tid: tid, count: els.length, rects: els.slice(0, 50).map(rectOf), place: els[0] ? placement(els[0]) : null };
      }) });
    });
  }
  function hover(el) {
    if (el === st.hover) return;
    st.hover = el;
    post({ t: "hover", rect: el ? rectOf(el) : null });
  }

  // ------------------------------------------------------------------ text, typed in place
  function editableFrom(t) {
    var el = pick(t);
    if (!el) return null;
    var info = infoOf(el);
    if (info.inner) return null;
    // A run inside a paragraph is edited with its paragraph.
    for (var n = el, best = null; n && n !== document.body; n = n.parentElement) {
      var i = infoOf(n);
      if (!i || i.inner) break;
      if (DC.textEditable(i.tpl)) best = n; else if (best) break;
    }
    return best;
  }
  function startEdit(el, at) {
    if (!el) return;
    if (el.closest("[data-dc-locked]")) { post({ t: "locked" }); return; }
    commit(); drawWhole();
    st.editing = el; st.editStart = el.innerHTML;
    st.inst.paused = true;
    el.setAttribute("contenteditable", "true");
    el.spellcheck = false;
    el.focus();
    var s = window.getSelection();
    if (at && document.caretRangeFromPoint) { var c = document.caretRangeFromPoint(at.x, at.y); if (c && el.contains(c.startContainer)) { s.removeAllRanges(); s.addRange(c); } }
    else { var r = document.createRange(); r.selectNodeContents(el); s.removeAllRanges(); s.addRange(r); }
    var tid = infoOf(el).tpl.__dcTid;
    st.sel = [tid];
    post({ t: "editing", on: true, tid: tid });
    sendSel();
  }
  // The words so far, a few times a second while they are typed: the canvas keeps them when the whole page goes at once
  // (it can't wait for this frame's answer then).
  var DRAFT_MS = 100, draftTimer = 0;
  window.addEventListener("input", function () {
    if (!st.editing || draftTimer) return;
    draftTimer = setTimeout(function () {
      draftTimer = 0;
      if (st.editing) post({ t: "draft", tid: infoOf(st.editing).tpl.__dcTid, html: st.editing.innerHTML });
    }, DRAFT_MS);
  });
  function commit() {
    var el = st.editing;
    if (!el) return;
    st.editing = null;
    var html = el.innerHTML, tid = infoOf(el).tpl.__dcTid;
    el.removeAttribute("contenteditable");
    try { window.getSelection().removeAllRanges(); } catch (e) {}
    post({ t: "editing", on: false, tid: tid });
    if (html !== st.editStart) post({ t: "text", tid: tid, html: html });
    st.inst.resume();
  }

  // ------------------------------------------------------------------ input
  function isField(t) { return t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable); }
  var pan = null;
  function startPan(e) {
    e.preventDefault();
    pan = { id: e.pointerId };
    try { document.documentElement.setPointerCapture(e.pointerId); } catch (x) {}
    post({ t: "pan", ph: "start", sx: e.screenX, sy: e.screenY });
  }
  // The host's comment pick (the canvas says when: "pick"): a click picks the element it means (or the artboard),
  // nothing else happens (no selection, no edit, no link); the canvas gets where it is ("picked").
  // Taken at the press, not at the click: the host lays its cover over the page as it hears of Comment, and of a click
  // made just then only the press or only the release gets here. A release without its press picks too; the rest of
  // the click does nothing (pressTaken). A finger's press may be a scroll: its tap picks.
  var pressTaken = false;
  function pickPressed(e) { post(where(pick(e.target), st.pick.k, e.button)); }
  window.addEventListener("pointerdown", function (e) {
    pressTaken = !!st.pick && e.button === 0 && e.pointerType !== "touch";
    if (!st.pick) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (pressTaken) pickPressed(e);
  }, true);
  window.addEventListener("pointerup", function (e) {
    if (!st.pick && !pressTaken) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (!pressTaken && e.button === 0 && e.pointerType !== "touch") { pressTaken = true; pickPressed(e); }
    setTimeout(function () { pressTaken = false; }, 0); // after this release's own click
  }, true);
  ["mousedown", "mouseup", "dblclick", "contextmenu", "auxclick"].forEach(function (t) {
    window.addEventListener(t, function (e) { if (st.pick || pressTaken) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  });
  window.addEventListener("click", function (e) {
    if (!st.pick && !pressTaken) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (!pressTaken) pickPressed(e);
  }, true);
  /** Where el is for the comment's pin (pin: its size in this frame's px, the canvas's zoom undone): its box,
   *  its first line, and which spots beside it are free here (inside this artboard, over none of its other
   *  words, pictures or controls: bridge.js pickRect's, seen from inside). el null: the artboard. */
  function where(el, k, button) {
    var P = 26 / (k || 1), G = 6 / (k || 1);
    if (!el) return { t: "picked", tid: null, rect: { x: 0, y: 0, w: innerWidth, h: innerHeight }, button: button };
    var r = rectOf(el), line = firstLine(el);
    var ly = line ? line.top : r.y, lh = line ? line.height : Math.min(r.h, 24 / (k || 1)), cy = ly + lh / 2 - P / 2;
    var at = function (x, y) { return { l: x, t: y, r: x + P, b: y + P }; };
    var out = { t: "picked", tid: infoOf(el).tpl.__dcTid, button: button,
      rect: { x: r.x, y: r.y, w: r.w, h: r.h, ly: ly, lh: lh },
      text: (el.innerText || el.textContent || el.getAttribute("alt") || "").replace(/\s+/g, " ").trim().slice(0, 200),
      fr: free(el, at(r.x + r.w + G, cy)), fl: free(el, at(r.x - G - P, cy)),
      fa: free(el, at(r.x + r.w - P, r.y - G - P)), fb: free(el, at(r.x + r.w - P, r.y + r.h + G)) };
    if (line) { out.rect.lr = line.right; out.fw = free(el, at(line.right + G, cy), true); }
    return out;
  }
  function firstLine(el) {
    try {
      var w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), n, rg = document.createRange(), line = null;
      for (var i = 0; (n = w.nextNode()) && i < 400; i++) {
        if (!/\S/.test(n.nodeValue)) continue;
        rg.selectNodeContents(n);
        var rs = rg.getClientRects();
        for (var j = 0; j < rs.length; j++) {
          var q = rs[j];
          if (!(q.height > 0 && q.width > 0)) continue;
          if (!line) line = { top: q.top, height: q.height, right: q.right };
          else if (q.top < line.top + line.height / 2) line.right = Math.max(line.right, q.right);
          else return line;
        }
      }
      return line;
    } catch (x) {}
    return null;
  }
  var SOLID = /^(IMG|INPUT|SELECT|TEXTAREA|BUTTON|SVG|CANVAS|VIDEO|IFRAME|svg)$/;
  function wordsIn(n, b) {
    var w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT), t, rg = document.createRange();
    for (var i = 0; (t = w.nextNode()) && i < 400; i++) {
      if (!/\S/.test(t.nodeValue)) continue;
      rg.selectNodeContents(t);
      var rs = rg.getClientRects();
      for (var j = 0; j < rs.length; j++) { var q = rs[j]; if (q.width && q.height && q.left < b.r && q.right > b.l && q.top < b.b && q.bottom > b.t) return true; }
    }
    return false;
  }
  function free(el, b, ownToo) {
    // Past its artboard this frame sees nothing (undefined: the canvas looks there, V6h: a Group at the artboard's
    // edge, every side "taken", pinned over its own nav); the part inside it, here.
    b = { l: Math.max(0, b.l), t: Math.max(0, b.t), r: Math.min(innerWidth, b.r), b: Math.min(innerHeight, b.b) };
    if (b.r - b.l < 2 || b.b - b.t < 2) return undefined;
    if (ownToo && wordsIn(el, b)) return false;
    var pts = [[(b.l + b.r) / 2, (b.t + b.b) / 2], [b.l + 1, b.t + 1], [b.r - 1, b.t + 1], [b.l + 1, b.b - 1], [b.r - 1, b.b - 1]], seen = [];
    for (var p = 0; p < pts.length; p++) {
      var hits = document.elementsFromPoint(pts[p][0], pts[p][1]);
      for (var k = 0; k < hits.length; k++) {
        var hn = hits[k];
        if (seen.indexOf(hn) >= 0 || hn === el || hn.contains(el) || el.contains(hn)) continue;
        seen.push(hn);
        if (SOLID.test(hn.tagName) || wordsIn(hn, b)) return false;
      }
    }
    return true;
  }
  window.addEventListener("pointerdown", function (e) {
    if (standalone) return;
    post({ t: "down", button: e.button });
    if (e.button === 2) st.rightAt = Date.now(); // the contextmenu that follows is the mouse's, not the menu key's
    if (st.wheel === "forward" && (e.button === 1 || (e.button === 0 && st.space))) { startPan(e); return; }
    if (st.mode !== "edit" || e.button !== 0) return;
    if (st.editing && st.editing.contains(e.target)) return;
    commit();
    e.preventDefault();
    var el = pick(e.target);
    if (!el) { st.sel = []; post({ t: "sel", items: [], board: true }); return; }
    var tid = infoOf(el).tpl.__dcTid;
    if (e.shiftKey) st.sel = st.sel.indexOf(tid) >= 0 ? st.sel.filter(function (x) { return x !== tid; }) : st.sel.concat([tid]);
    else if (st.sel.indexOf(tid) < 0) st.sel = [tid]; // a press on one of several selected drags them all
    sendSel();
    if (!e.shiftKey) press = { x0: e.clientX, y0: e.clientY, tid: tid, alt: e.altKey, id: e.pointerId, moved: false };
  }, true);
  // ---- dragging what is selected: placed ones (absolute) move, one in a flow goes to another place among its
  // siblings; the canvas writes it to the template ("moved", "reorder"). Alt: a copy stays where it was. An Alt
  // press that does not move comments on the element ("altpick").
  var press = null, DRAG_START_PX = 3;
  function dragPlan(p) {
    var els = st.sel.map(function (tid) { return elementsOf(tid); });
    if (els.some(function (list) { return list.length !== 1; })) return null; // repeated by the template: not one place to move
    if (els.some(function (list) { return designLogic.isLocked(list[0]); })) return null; // locked: selected, never moved
    var first = els[0][0], place = placement(first);
    if (place.abs) {
      var all = els.map(function (list) { return list[0]; });
      if (!all.every(function (el) { return placement(el).abs; })) return null;
      return { kind: "move", els: all, boxes: all.map(rectOf), from: all.map(function (el) { return { left: el.style.left, top: el.style.top, x: placement(el).box.x, y: placement(el).box.y }; }) };
    }
    if (st.sel.length !== 1 || !first.parentElement) return null;
    var line = document.createElement("div");
    line.setAttribute("data-dc-ui", "");
    line.style.cssText = "position:fixed;z-index:2147483647;pointer-events:none;background:#0a84ff";
    document.documentElement.appendChild(line);
    return { kind: "reorder", el: first, axis: place.axis, line: line, index: -1 };
  }
  function dragMove(e) {
    var dx = e.clientX - press.x0, dy = e.clientY - press.y0;
    if (!press.moved) {
      if (Math.abs(dx) + Math.abs(dy) < DRAG_START_PX) return;
      press.moved = true; press.plan = dragPlan(press);
      try { document.documentElement.setPointerCapture(press.id); } catch (x) {}
      hover(null);
    }
    var plan = press.plan;
    if (!plan) return;
    if (plan.kind === "move") {
      if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; } // Shift: along one axis
      // never wholly out of the artboard, wherever the pointer goes (past its edge, over the Properties card)
      var by = designLogic.clampDrag(plan.boxes, dx, dy, innerWidth, innerHeight);
      press.dx = by.dx; press.dy = by.dy;
      plan.els.forEach(function (el, i) { el.style.left = plan.from[i].x + press.dx + "px"; el.style.top = plan.from[i].y + press.dy + "px"; });
      sendMoving();
      return;
    }
    var sibs = Array.prototype.filter.call(plan.el.parentElement.children, function (c) { return !c.hasAttribute("data-dc-ui"); });
    var boxes = sibs.map(function (c) { var r = c.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
    plan.index = designLogic.insertIndex(boxes, e.clientX, e.clientY, plan.axis);
    var near = boxes[Math.min(plan.index, boxes.length - 1)], after = plan.index >= boxes.length;
    if (!near) return;
    plan.line.style.cssText += plan.axis === "x"
      ? ";left:" + ((after ? near.x + near.w : near.x) - 1) + "px;top:" + near.y + "px;width:2px;height:" + near.h + "px"
      : ";left:" + near.x + "px;top:" + ((after ? near.y + near.h : near.y) - 1) + "px;width:" + near.w + "px;height:2px";
  }
  /** released: the button went up here (a press that never moved was a click); a drag ends where it is either way,
   *  unless undone (Esc): all back where it was. */
  function dragEnd(released, undone) {
    var p = press; press = null;
    if (!p) return;
    try { document.documentElement.releasePointerCapture(p.id); } catch (x) {}
    if (!p.moved) {
      if (!released) return;
      if (p.alt) post({ t: "altpick", tid: p.tid });
      else if (st.sel.length > 1) { st.sel = [p.tid]; sendSel(); } // a click (no drag) on one of several: just it
      return;
    }
    var plan = p.plan;
    if (!plan) return;
    if (plan.kind === "reorder") {
      plan.line.remove();
      var sibs = Array.prototype.filter.call(plan.el.parentElement.children, function (c) { return !c.hasAttribute("data-dc-ui"); });
      var from = sibs.indexOf(plan.el);
      if (!undone && plan.index >= 0 && plan.index !== from && plan.index !== from + 1) post({ t: "reorder", tid: p.tid, index: plan.index, copy: p.alt });
      return;
    }
    if (undone || (!p.dx && !p.dy)) { plan.els.forEach(function (el, i) { el.style.left = plan.from[i].left; el.style.top = plan.from[i].top; }); sendSel(); return; }
    // where each was before the drag (the selection sent meanwhile has where the drag put it)
    post({ t: "moved", tids: st.sel.slice(), dx: p.dx, dy: p.dy, copy: p.alt, from: plan.from.map(function (f) { return { x: f.x, y: f.y }; }) });
  }
  window.addEventListener("pointermove", function (e) {
    if (!e.buttons) letGo(); // released where this frame never heard of it (R6-2)
    if (press) { dragMove(e); if (press && press.moved) return; }
    if (pan) { post({ t: "pan", ph: "move", sx: e.screenX, sy: e.screenY }); return; }
    if (st.mode === "edit" && !st.editing) hover(pick(e.target));
  }, true);
  function endPan() {
    if (!pan) return;
    try { document.documentElement.releasePointerCapture(pan.id); } catch (x) {}
    pan = null;
    post({ t: "pan", ph: "end" });
  }
  /** What a held press was doing ends with no release: a drag stays where it got, one undo step. Not on blur: the
   *  canvas takes the focus as a press here begins. */
  function letGo() {
    if (!press && !pan) return;
    post({ t: "up" }); dragEnd(false); endPan();
  }
  window.addEventListener("pointerup", function () { post({ t: "up" }); dragEnd(true); endPan(); }, true);
  window.addEventListener("pointercancel", letGo, true);
  window.addEventListener("lostpointercapture", letGo, true);
  window.addEventListener("mouseout", function (e) { if (!e.relatedTarget && st.mode === "edit") hover(null); });
  window.addEventListener("auxclick", function (e) { if (e.button === 1) e.preventDefault(); }, true);
  window.addEventListener("click", function (e) {
    if (st.mode === "edit") { if (!(st.editing && st.editing.contains(e.target))) { e.preventDefault(); e.stopPropagation(); } }
  }, true);
  window.addEventListener("submit", function (e) { e.preventDefault(); }, true);
  window.addEventListener("dblclick", function (e) {
    if (st.mode !== "edit") return;
    e.preventDefault(); e.stopPropagation();
    var el = editableFrom(e.target);
    if (el) { startEdit(el, { x: e.clientX, y: e.clientY }); return; }
    var hit = pick(e.target);
    if (hit && infoOf(hit).tpl.textContent.indexOf("{{") >= 0) post({ t: "bound" }); // its words come from the template
  }, true);
  // The canvas's menu: a right click selects what it is on (kept when it is selected already) and opens the
  // selection's menu there, or the artboard's on no element; the menu key or Shift+F10 opens the selection's.
  window.addEventListener("contextmenu", function (e) {
    if (st.mode !== "edit") return;
    e.preventDefault();
    if (standalone || st.editing) return;
    if (Date.now() - (st.rightAt || 0) > 1500) { if (st.sel.length) post({ t: "menu" }); return; }
    st.rightAt = 0;
    var el = pick(e.target);
    if (!el) { post({ t: "menu", board: true, x: e.clientX, y: e.clientY }); return; }
    var tid = infoOf(el).tpl.__dcTid;
    if (st.sel.indexOf(tid) < 0) { st.sel = [tid]; sendSel(); }
    post({ t: "menu", x: e.clientX, y: e.clientY });
  }, true);
  // Links between artboards move Play; #id scrolls; the web opens a tab.
  window.addEventListener("click", function (e) {
    if (st.mode === "edit" || e.defaultPrevented) return;
    var a = e.target.closest && e.target.closest("a[href]");
    if (!a) return;
    var href = a.getAttribute("href") || "";
    e.preventDefault();
    if (href.charAt(0) === "#") {
      var t = href.length > 1 && document.getElementById(decodeURIComponent(href.slice(1)));
      if (t) t.scrollIntoView({ behavior: "smooth", block: "start" }); else window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (/^(https?:|mailto:|tel:)/i.test(href)) { try { window.open(href, "_blank", "noopener"); } catch (x) {} return; }
    var target = resolvePath(href, st.file);
    if (!target || !/\.dc\.html$/.test(target)) return;
    if (standalone) { if (st.sources[target] != null) { st.file = target; st.props = st.propsAll[target] || {}; mount(); window.scrollTo(0, 0); } return; }
    post({ t: "link", file: target });
  });
  window.addEventListener("keydown", function (e) {
    if (standalone) return;
    if (st.editing) {
      var newItem = e.key === "Enter" && /^[uo]l$/.test(st.editing.localName); // Enter in a list: its next item, the editor's own
      if (newItem) return;
      if (e.key === "Escape" || (e.key === "Enter" && !e.shiftKey)) { e.preventDefault(); commit(); sendSel(); }
      else if (e.key === "Enter" && e.shiftKey) { e.preventDefault(); document.execCommand("insertLineBreak"); }
      return;
    }
    if (e.key === "Escape" && press && press.moved) { e.preventDefault(); dragEnd(false, true); return; } // the drag undone
    if (e.key === " " && !isField(e.target)) st.space = true;
    if (isField(e.target) && e.key !== "Escape") return;
    if (e.key.length === 1 && e.getModifierState("AltGraph")) return; // a character, though Windows says Ctrl and Alt are held
    if (st.mode === "edit") {
      var mod = e.ctrlKey || e.metaKey;
      if (e.key === " " || e.key === "Delete" || e.key === "Backspace" || e.key === "Enter" || e.key === "Escape" || /^Arrow/.test(e.key) ||
          (e.key === "Tab" && st.sel.length) ||
          (!mod && !e.altKey && /^k$/i.test(e.key)) || // its letter would land in the Scale field it opens
          (mod && /^[zysdagfhlrbiuZYSDAGFHLRBIU0=+\\-]$/.test(e.key))) e.preventDefault();
    }
    post({ t: "key", key: e.key, code: e.code, ctrl: e.ctrlKey, meta: e.metaKey, shift: e.shiftKey, alt: e.altKey });
  }, true);
  window.addEventListener("keyup", function (e) {
    if (e.key === " ") { st.space = false; post({ t: "key", key: " ", up: true }); }
    if (e.key === "z" || e.key === "Z") post({ t: "key", key: e.key, up: true }); // the canvas's hold-Z zoom ends
  }, true);
  var MAX_TEXT_CHARS = 1000000; // of one element, as a doc takes at once
  window.addEventListener("paste", function (e) {
    if (!st.editing) return;
    e.preventDefault();
    var text = e.clipboardData ? e.clipboardData.getData("text/plain") : "";
    var kept = st.editing.textContent.length - String(window.getSelection()).length;
    if (kept + text.length > MAX_TEXT_CHARS) { post({ t: "tooLong" }); return; } // still on the clipboard: nothing of it is cut
    document.execCommand("insertText", false, text);
  }, true);
  window.addEventListener("focusout", function (e) {
    if (st.editing && e.target === st.editing) setTimeout(function () { if (st.editing && document.activeElement !== st.editing) { commit(); sendSel(); } }, 0);
  }, true);
  window.addEventListener("wheel", function (e) {
    if (st.wheel !== "forward") return;
    e.preventDefault();
    post({ t: "wheel", dx: e.deltaX, dy: e.deltaY, dm: e.deltaMode, ctrl: e.ctrlKey || e.metaKey, x: e.clientX, y: e.clientY });
  }, { passive: false, capture: true });
  // An image dropped on an <img>: replace it (the canvas stores it under uploads/).
  window.addEventListener("dragover", function (e) { if (st.mode === "edit" && e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types, "Files") >= 0) e.preventDefault(); });
  window.addEventListener("drop", function (e) {
    var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (st.mode !== "edit" || !f) return;
    e.preventDefault();
    var el = pick(e.target);
    if (!el || el.localName !== "img") return;
    var fr = new FileReader();
    fr.onload = function () { post({ t: "drop", tid: infoOf(el).tpl.__dcTid, url: fr.result, name: f.name, type: f.type, size: f.size }); };
    fr.readAsDataURL(f);
  });
  window.addEventListener("error", function (e) {
    if (X.running) { X.err = e.error || e.message || "error"; e.preventDefault(); return; } // a system's script: noted, the frame goes on
    fail(e.error || e.message);
  });
  window.addEventListener("unhandledrejection", function (e) { fail(e.reason); });
  if (window.ResizeObserver) new ResizeObserver(function () { rendered(); }).observe(document.documentElement);

  // ------------------------------------------------------------------ pictures (export)
  var fontCache = {};
  function fetchData(u) {
    if (fontCache[u]) return fontCache[u];
    var ctl = window.AbortController ? new AbortController() : null;
    var t = setTimeout(function () { if (ctl) ctl.abort(); }, 8000);
    return (fontCache[u] = fetch(u, { mode: "cors", signal: ctl && ctl.signal }).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.blob();
    }).then(function (b) {
      clearTimeout(t);
      return new Promise(function (res) { var fr = new FileReader(); fr.onload = function () { res(fr.result); }; fr.onerror = function () { res(null); }; fr.readAsDataURL(b); });
    }).catch(function () { clearTimeout(t); return null; }));
  }
  /** Every style of the document as text, Google Fonts' faces inlined (a picture can't fetch them). */
  function sheetsCss() {
    var parts = Array.prototype.map.call(document.styleSheets, function (ss) {
      try { return Promise.resolve(Array.prototype.map.call(ss.cssRules, function (r) { return r.cssText; }).join("\n")); }
      catch (e) {
        var href = ss.href || "";
        if (!/^https:\/\/fonts\.googleapis\.com\//.test(href)) return Promise.resolve("");
        return fetchData(href).then(function (d) { return d ? atob(d.slice(d.indexOf(",") + 1)) : ""; });
      }
    });
    return Promise.all(parts).then(function (texts) {
      var css = texts.join("\n"), urls = [], re = /url\(\s*["']?(https:\/\/fonts\.gstatic\.com\/[^"')]+)["']?\s*\)/g, m;
      while ((m = re.exec(css))) if (urls.indexOf(m[1]) < 0) urls.push(m[1]);
      return Promise.all(urls.slice(0, 60).map(fetchData)).then(function (ds) {
        urls.slice(0, 60).forEach(function (u, i) { if (ds[i]) css = css.split(u).join(ds[i]); });
        return css;
      });
    });
  }
  function bgOf() {
    var b = document.body && getComputedStyle(document.body).backgroundColor, h = getComputedStyle(document.documentElement).backgroundColor;
    var clear = function (c) { return !c || c === "transparent" || /rgba\(.*,\s*0\)$/.test(c); };
    return !clear(b) ? b : !clear(h) ? h : "#ffffff";
  }
  /** Where a flowing document breaks onto pages: between lines, never through a picture; a heading stays
   *  with what follows it. Returns the cut positions in px. */
  function cutsFor(total, pageH, pad, lines) {
    var bad = lines.map(function (l) { return [l.y, l.y + l.h]; });
    document.body.querySelectorAll("img,svg,canvas,video,picture").forEach(function (el) {
      var r = el.getBoundingClientRect(), top = r.top - document.documentElement.getBoundingClientRect().top;
      if (r.height > 0 && r.height < 950) bad.push([top, top + r.height]);
    });
    var heads = Array.prototype.map.call(document.body.querySelectorAll("h1,h2,h3,h4,h5,h6,caption,thead"), function (el) {
      var r = el.getBoundingClientRect(), top = r.top - document.documentElement.getBoundingClientRect().top;
      return [top, top + r.height, parseFloat(getComputedStyle(el).fontSize) || 16];
    });
    var cuts = [], s = 0, avail = pageH - pad;
    while (s + avail < total && cuts.length < 100) {
      var target = s + avail, cut = target, moved = true;
      while (moved) {
        moved = false;
        for (var i = 0; i < bad.length; i++) if (bad[i][0] < cut - 0.5 && bad[i][1] > cut + 0.5 && bad[i][0] > s) { cut = bad[i][0]; moved = true; }
      }
      heads.forEach(function (hd) {
        if (hd[0] > s && hd[1] <= cut && cut - hd[1] < hd[2] * 2.2 && hd[0] - s > avail * 0.75) cut = Math.min(cut, hd[0]);
      });
      if (cut <= s + avail * 0.25) cut = target;
      cut = Math.floor(cut);
      cuts.push(cut); s = cut; avail = pageH - 2 * pad;
    }
    return cuts;
  }
  /** The frame at the size the canvas gave it (a frame just made may not have its size yet). */
  function sized(w, h) {
    return new Promise(function (resolve) {
      var t0 = Date.now();
      (function check() {
        if (!w || (Math.abs(window.innerWidth - w) < 1.5 && Math.abs(window.innerHeight - h) < 1.5) || Date.now() - t0 > 3000) return resolve();
        setTimeout(check, 30);
      })();
    });
  }
  function raster(m) {
    return sized(m.w, m.h).then(settle).then(sheetsCss).then(function (cssText) {
      var de = document.documentElement, W = Math.max(1, Math.round(m.w || window.innerWidth));
      var H = Math.max(1, Math.round(m.full ? Math.max(de.scrollHeight, document.body.scrollHeight, m.h || window.innerHeight) : m.h || window.innerHeight));
      var scale = Math.min(m.scale || 1, 30000 / H, 16000 / W);
      var lines = kit && kit.textLines ? kit.textLines(de) : [];
      var cuts = m.paper ? cutsFor(H, m.paper.pageH, m.paper.pad, lines) : [];
      var clone = de.cloneNode(true);
      var src = document.querySelectorAll("input,textarea,select"), dst = clone.querySelectorAll("input,textarea,select");
      Array.prototype.forEach.call(src, function (el, i) {
        var c = dst[i]; if (!c) return;
        if (el.type === "checkbox" || el.type === "radio") { if (el.checked) c.setAttribute("checked", ""); else c.removeAttribute("checked"); }
        else if (el.tagName === "TEXTAREA") c.textContent = el.value;
        else if (el.tagName === "SELECT") Array.prototype.forEach.call(c.options, function (o, k) { if (k === el.selectedIndex) o.setAttribute("selected", ""); else o.removeAttribute("selected"); });
        else c.setAttribute("value", el.value);
      });
      clone.querySelectorAll("script,link,style,meta,title").forEach(function (n) { n.remove(); });
      clone.querySelectorAll("[contenteditable]").forEach(function (n) { n.removeAttribute("contenteditable"); });
      var head = clone.querySelector("head");
      if (!head) { head = document.createElement("head"); clone.insertBefore(head, clone.firstChild); }
      var style = document.createElement("style");
      style.textContent = cssText + "\nhtml{overflow:visible!important;scrollbar-width:none}";
      head.appendChild(style);
      var theme = de.getAttribute("data-theme");
      var xhtml = new XMLSerializer().serializeToString(clone);
      var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '"' + (theme ? ' data-theme="' + theme.replace(/"/g, "") + '"' : "") +
        '><foreignObject x="0" y="0" width="' + W + '" height="' + H + '">' + xhtml + "</foreignObject></svg>";
      return new Promise(function (resolve, reject) {
        var img = new Image();
        img.onload = function () {
          var c = document.createElement("canvas");
          c.width = Math.round(W * scale); c.height = Math.round(H * scale);
          var g = c.getContext("2d");
          g.fillStyle = bgOf(); g.fillRect(0, 0, c.width, c.height);
          g.drawImage(img, 0, 0, c.width, c.height);
          c.toBlob(function (blob) {
            if (!blob) return reject(new Error("picture failed"));
            resolve({ blob: blob, w: W, h: H, scale: scale, lines: lines, cuts: cuts, bg: bgOf() });
          }, m.type || "image/png", 0.92);
        };
        img.onerror = function () { reject(new Error("picture failed")); };
        img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
      });
    });
  }

  // ------------------------------------------------------------------ messages from the canvas
  function setMode(mode, wheel) {
    if (mode !== "edit") { commit(); st.sel = []; hover(null); }
    st.mode = mode; if (wheel) st.wheel = wheel;
    document.documentElement.classList.toggle("dc-edit", mode === "edit");
    document.documentElement.classList.toggle("dc-canvas", st.wheel === "forward");
  }
  function setDs(cssText) {
    var s = document.getElementById("dc-ds");
    if (!cssText) { if (s) s.remove(); return; }
    if (!s) { s = document.createElement("style"); s.id = "dc-ds"; document.head.insertBefore(s, document.head.firstChild); }
    s.textContent = cssText;
  }
  function setTheme(t) { if (t) document.documentElement.setAttribute("data-theme", t); else document.documentElement.removeAttribute("data-theme"); }
  window.addEventListener("message", function (e) {
    if (e.source !== window.parent || !e.data || e.data.__dc !== 1) return;
    var m = e.data;
    switch (m.t) {
      case "init":
        st.id = m.id; st.file = m.file; st.sources = m.sources || {}; st.parsed = {}; st.urls = m.urls || {}; st.css = m.css || {};
        st.props = m.props || {};
        setMode(m.mode || "edit", m.wheel || "forward");
        setDs(m.ds); setTheme(m.theme); installSystems(m.scripts);
        mount();
        break;
      case "src":
        var changed = Object.keys(m.sources || {});
        changed.forEach(function (p) { if (m.sources[p] == null) delete st.sources[p]; else st.sources[p] = m.sources[p]; delete st.parsed[p]; });
        if (!st.inst) { mount(); break; }
        if (st.inst.files().some(function (f) { return changed.indexOf(f) >= 0; })) {
          st.errors = [];
          if (changed.indexOf(st.file) >= 0) headLinks(get(st.file) || { head: { links: [] } });
          st.inst.refresh(changed);
          if (!st.errors.length) post({ t: "error", errors: [] });
        }
        break;
      case "urls": Object.assign(st.urls, m.urls || {}); break;
      case "props": st.props = m.props || {}; if (st.inst) st.inst.setProps(st.props); break;
      case "mode": setMode(m.mode, m.wheel); break;
      case "select":
        st.sel = (m.tids || []).filter(function (x) { return typeof x === "number"; });
        if (m.scroll && st.sel.length) { var el = elementsOf(st.sel[0])[0]; if (el) el.scrollIntoView({ block: "center" }); }
        sendSel();
        break;
      case "edit": var els = elementsOf(m.tid); if (els[0] && DC.textEditable(infoOf(els[0]).tpl)) startEdit(els[0]); break;
      case "commit": commit(); break;
      case "release": letGo(); break; // the button went up over the canvas
      case "space": st.space = !!m.on; break;
      case "pick":
        st.pick = m.on ? { k: +m.k || 1 } : null;
        if (st.pick && !st.pickCss) { st.pickCss = document.createElement("style"); st.pickCss.textContent = "*{cursor:crosshair!important}"; document.head.appendChild(st.pickCss); }
        if (!st.pick && st.pickCss) { st.pickCss.remove(); st.pickCss = null; }
        break;
      case "preview": // a resize on the canvas, drawn as it goes (the canvas writes the template at its end)
        elementsOf(m.tid).forEach(function (el) { Object.keys(m.styles || {}).forEach(function (k) { el.style.setProperty(k, m.styles[k]); }); });
        sendMoving();
        break;
      case "marquee": // the canvas's box over this artboard: which of these elements it touches
        st.sel = (m.tids || []).filter(function (tid) {
          return elementsOf(tid).some(function (el) { var r = rectOf(el); return m.rect.x < r.x + r.w && r.x < m.rect.x + m.rect.w && m.rect.y < r.y + r.h && r.y < m.rect.y + m.rect.h; });
        });
        sendSel();
        break;
      case "pickAt": if (st.pick) post(where(pick(document.elementFromPoint(m.x, m.y)), st.pick.k, 0)); break; // a click the host held
      case "marks": st.marks = (m.tids || []).filter(function (x) { return typeof x === "number"; }); st.marksSent = ""; sendMarks(); break;
      case "find": // the canvas's find bar: where each element holding a match is drawn (null: not drawn)
        var found = {};
        (m.tids || []).forEach(function (tid) { var fe = elementsOf(tid)[0]; found[tid] = fe ? rectOf(fe) : null; });
        post({ t: "found", rects: found }); break;
      case "check": document.fonts.ready.then(function () {
        post({ t: "layout", lines: st.errors.length || st.editing ? [] : window.layoutCheck(document.body, { box: { left: 0, top: 0, right: innerWidth, bottom: innerHeight } }) });
      }); break;
      case "fit": drawWhole(); post({ t: "fit", h: contentBottom() }); break;
      case "where": var we = elementsOf(m.tid)[0]; if (we) post(where(we, +m.k || 1)); break;
      case "ds": setDs(m.css); if (installSystems(m.scripts) && st.inst) mount(); break;
      case "theme": setTheme(m.theme); break;
      case "raster":
        raster(m).then(function (r) { r.t = "raster"; r.req = m.req; post(r); }, function (err) { post({ t: "raster", req: m.req, error: String(err && err.message || err) }); });
        break;
    }
  });

  // ------------------------------------------------------------------ standalone export
  if (standalone) {
    var data = JSON.parse(standalone.textContent);
    st.sources = data.sources || {}; st.urls = data.urls || {}; st.css = data.css || {}; st.propsAll = data.props || {};
    st.file = data.file; st.props = st.propsAll[st.file] || {};
    setMode("play", "native"); setDs(data.ds); setTheme(data.theme); installSystems(data.scripts);
    mount();
  } else {
    post({ t: "hello" });
  }
})();
