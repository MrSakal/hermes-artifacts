/* The design canvas's pure rules, apart from the DOM so tests run them in node (the canvas and each artboard's
 * frame load it too):
 *   boxes: a resize by one of eight handles (Shift keeps the ratio, Alt from the centre), align and distribute;
 *   reorder: where a dragged flow element goes among its siblings; move: how far a drag takes placed ones;
 *   making: the markup a tool puts into an artboard (text, shapes, table, frame, a pencil stroke);
 *   names: the next "Artboard N";
 *   history: the undo stack packed for the hand-over to a new version (hermes.hot) and rebased onto it;
 *   the Properties card: values with units, a field's step, four sides, Hug/Fixed/Fill, token references,
 *   a system's colour groups, where a popover or a toolbar goes by what it belongs to;
 *   find and replace, the artboards' reading order, flips, copied looks, pasting at a point.
 * window.designLogic = { findAll, replaceAll, readingOrder, wheelZoom, flipTransform, lookOf, placeAt, resizeBox, turnOf, turnedResize, turnedShift, turnedHandle, alignBoxes, distributeBoxes, insertIndex, clampDrag, keepInSight, shapeInSight, isLocked, toolMarkup, penPath, nextTitle,
 *   textHash, readyWait, packHistory, unpackHistory, rebaseHistory, splitUnit, lengthPx, fieldValue, stepValue, common, sides, joinSides,
 *   sizeMode, sizeModeStyles, tokenRef, tokenValue, colorGroups, placeBy }. */
(function () {
  "use strict";
  var R = Math.round;

  // ---- boxes: {x, y, w, h} in one space (an artboard's px)
  /** The box after dragging handle (n, s, e, w, ne, nw, se, sw) by dx, dy: at least 1 px; keepRatio (Shift) keeps
   *  its proportions, fromCenter (Alt) grows it on both sides. least: the smallest side, instead of 1 px. */
  function resizeBox(box, handle, dx, dy, keepRatio, fromCenter, least) {
    var left = handle.indexOf("w") >= 0, right = handle.indexOf("e") >= 0, top = handle.indexOf("n") >= 0, bottom = handle.indexOf("s") >= 0;
    var k = fromCenter ? 2 : 1;
    var w = box.w + (right ? dx * k : left ? -dx * k : 0), h = box.h + (bottom ? dy * k : top ? -dy * k : 0);
    if (keepRatio && box.w > 0 && box.h > 0) {
      var ratio = box.w / box.h;
      if (!(left || right)) w = h * ratio;          // a side handle: the other side follows
      else if (!(top || bottom)) h = w / ratio;
      else if (Math.abs(w / box.w) > Math.abs(h / box.h)) h = w / ratio; else w = h * ratio;
    }
    w = Math.max(least || 1, R(w)); h = Math.max(least || 1, R(h));
    var x, y;
    if (fromCenter) { x = box.x + (box.w - w) / 2; y = box.y + (box.h - h) / 2; }
    else {
      x = left ? box.x + box.w - w : (left || right) || !keepRatio ? box.x : box.x + (box.w - w) / 2;
      y = top ? box.y + box.h - h : (top || bottom) || !keepRatio ? box.y : box.y + (box.h - h) / 2;
    }
    return { x: R(x), y: R(y), w: w, h: h };
  }
  // ---- turned boxes: an element with a transform (a computed "matrix(…)") round its own middle
  // shortcut: a transform-origin other than the middle, and 3D, are sized as if they were not turned.
  /** A computed transform's turn {a, b, c, d}; null for none, for a move alone and for a 3D one. */
  function turnOf(transform) {
    var m = /^matrix\(([^)]+)\)$/.exec(String(transform || "")), v = m ? m[1].split(",").map(Number) : null;
    return v && (v[0] !== 1 || v[1] || v[2] || v[3] !== 1) && Math.abs(v[0] * v[3] - v[1] * v[2]) > 1e-6 ? { a: v[0], b: v[1], c: v[2], d: v[3] } : null;
  }
  /** resizeBox along the element's own axes: size {w, h} is what it has before its turn, dx, dy the pointer's way on the
   *  screen. -> its box in its own space, whose corner was at 0, 0. */
  function turnedResize(size, turn, handle, dx, dy, keepRatio, fromCenter, least) {
    var k = turn.a * turn.d - turn.b * turn.c;
    return resizeBox({ x: 0, y: 0, w: size.w, h: size.h }, handle, (turn.d * dx - turn.c * dy) / k, (turn.a * dy - turn.b * dx) / k, keepRatio, fromCenter, least);
  }
  /** How far its left and top go for box (from turnedResize) so that the edge opposite the handle stays where it is drawn. */
  function turnedShift(size, box, turn) {
    var x = box.x + (box.w - size.w) / 2, y = box.y + (box.h - size.h) / 2;
    return { dx: R(turn.a * x + turn.c * y - (box.w - size.w) / 2), dy: R(turn.b * x + turn.d * y - (box.h - size.h) / 2) };
  }
  /** A handle of it: how far from its middle it is drawn (x, y), and its cursor. across, down: -1, 0 or 1. */
  function turnedHandle(size, turn, across, down) {
    var way = Math.atan2(turn.b * across + turn.d * down, turn.a * across + turn.c * down);
    return { x: (turn.a * across * size.w + turn.c * down * size.h) / 2, y: (turn.b * across * size.w + turn.d * down * size.h) / 2,
      cursor: ["ew", "nwse", "ns", "nesw"][(R(way / (Math.PI / 4)) + 8) % 4] + "-resize" };
  }
  /** Where each box goes when aligned (left, hcenter, right, top, vcenter, bottom) to the others' bounds, or to
   *  within (its parent's box) when there is one box. */
  function alignBoxes(boxes, how, within) {
    var b = within || bounds(boxes);
    return boxes.map(function (o) {
      var x = o.x, y = o.y;
      if (how === "left") x = b.x;
      else if (how === "hcenter") x = b.x + (b.w - o.w) / 2;
      else if (how === "right") x = b.x + b.w - o.w;
      else if (how === "top") y = b.y;
      else if (how === "vcenter") y = b.y + (b.h - o.h) / 2;
      else if (how === "bottom") y = b.y + b.h - o.h;
      return { x: R(x), y: R(y), w: o.w, h: o.h };
    });
  }
  /** Equal gaps between three or more boxes along axis "x" or "y" (the first and last stay); fewer: as they are. */
  function distributeBoxes(boxes, axis) {
    if (boxes.length < 3) return boxes.map(function (o) { return { x: o.x, y: o.y, w: o.w, h: o.h }; });
    var pos = axis === "y" ? "y" : "x", size = pos === "y" ? "h" : "w";
    var order = boxes.map(function (o, i) { return i; }).sort(function (a, c) { return boxes[a][pos] - boxes[c][pos]; });
    var first = boxes[order[0]], last = boxes[order[order.length - 1]], used = 0;
    order.forEach(function (i) { used += boxes[i][size]; });
    var gap = (last[pos] + last[size] - first[pos] - used) / (order.length - 1), at = first[pos], out = [];
    order.forEach(function (i) {
      var o = boxes[i], n = { x: o.x, y: o.y, w: o.w, h: o.h };
      n[pos] = R(at); at += o[size] + gap;
      out[i] = n;
    });
    return out;
  }
  function bounds(boxes) {
    var x = Infinity, y = Infinity, x2 = -Infinity, y2 = -Infinity;
    boxes.forEach(function (o) { x = Math.min(x, o.x); y = Math.min(y, o.y); x2 = Math.max(x2, o.x + o.w); y2 = Math.max(y2, o.y + o.h); });
    return { x: x, y: y, w: x2 - x, h: y2 - y };
  }

  // ---- reorder
  /** The index among siblings (their boxes in order, the dragged one included) a flow element dropped at
   *  point (px, py) goes to: before the first sibling whose middle is past the point on the axis ("x": a row,
   *  "y": a column or a block flow). */
  function insertIndex(siblings, px, py, axis) {
    for (var i = 0; i < siblings.length; i++) {
      var s = siblings[i], mid = axis === "x" ? s.x + s.w / 2 : s.y + s.h / 2;
      if ((axis === "x" ? px : py) < mid) return i;
    }
    return siblings.length;
  }

  // ---- move
  var GRIP_PX = 8;
  /** How far boxes dragged together by dx, dy go in an artboard (w x hh): GRIP_PX of each (or all of a smaller one)
   *  stays in it, to be grabbed again. One already farther out never goes farther. -> {dx, dy}. */
  function clampDrag(boxes, dx, dy, w, hh) {
    function limit(delta, pos, size, room) {
      var low = -Infinity, high = Infinity;
      boxes.forEach(function (b) {
        var grip = Math.min(GRIP_PX, b[size]);
        low = Math.max(low, grip - b[size] - b[pos]); high = Math.min(high, room - grip - b[pos]);
      });
      return R(Math.max(Math.min(0, low), Math.min(Math.max(0, high), delta)));
    }
    return { dx: limit(dx, "x", "w", w), dy: limit(dy, "y", "h", hh) };
  }

  /** How far a box sized from was to now moves so that an artboard (w x hh) keeps the part of it a drag would
   *  (clampDrag). One already farther out goes no farther. -> {dx, dy}. */
  function keepInSight(was, now, w, hh) {
    function shift(pos, size, room) {
      var grip = Math.min(GRIP_PX, now[size]), end = Math.min(grip, was[pos] + was[size]), start = Math.max(room - grip, was[pos]);
      return R(Math.max(0, end - now[pos] - now[size]) + Math.min(0, start - now[pos]));
    }
    return { dx: shift("x", "w", w), dy: shift("y", "h", hh) };
  }

  /** The nearest way from segment ab to point p. -> {dx, dy} */
  function wayTo(p, a, b) {
    var x = b.x - a.x, y = b.y - a.y, length = x * x + y * y, t = length ? Math.max(0, Math.min(1, ((p.x - a.x) * x + (p.y - a.y) * y) / length)) : 0;
    return { dx: p.x - a.x - x * t, dy: p.y - a.y - y * t };
  }
  /** Whether p is in the convex polygon. */
  function inside(p, polygon) {
    var signs = polygon.map(function (a, k) { var b = polygon[(k + 1) % polygon.length]; return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x); });
    return signs.every(function (s) { return s >= 0; }) || signs.every(function (s) { return s <= 0; });
  }
  /** A turned shape's bounding box may show while the shape itself does not: how far it moves so that GRIP_PX of it is
   *  seen. shape: {x, y (its middle), w, h (before its turn), turn}; the artboard is w x hh. -> {dx, dy} */
  function shapeInSight(shape, w, hh) {
    var turn = shape.turn, grip = Math.min(GRIP_PX, shape.w, shape.h);
    var corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(function (s) {
      return { x: shape.x + (turn.a * s[0] * shape.w + turn.c * s[1] * shape.h) / 2, y: shape.y + (turn.b * s[0] * shape.w + turn.d * s[1] * shape.h) / 2 };
    });
    var room = [{ x: grip, y: grip }, { x: w - grip, y: grip }, { x: w - grip, y: hh - grip }, { x: grip, y: hh - grip }], best = null; // grip in from its edge
    if (corners.some(function (p) { return inside(p, room); }) || room.some(function (p) { return inside(p, corners); })) return { dx: 0, dy: 0 };
    function nearer(way) { if (!best || Math.hypot(way.dx, way.dy) < Math.hypot(best.dx, best.dy)) best = way; }
    corners.forEach(function (a, k) {
      var b = corners[(k + 1) % 4], c = room[k], d = room[(k + 1) % 4];
      room.forEach(function (p) { nearer(wayTo(p, a, b)); });
      corners.forEach(function (p) { var way = wayTo(p, c, d); nearer({ dx: -way.dx, dy: -way.dy }); });
    });
    return crosses(corners, room) ? { dx: 0, dy: 0 } : { dx: awayFromZero(best.dx), dy: awayFromZero(best.dy) };
  }
  function awayFromZero(v) { return v < 0 ? Math.floor(v) : Math.ceil(v); }
  /** Whether two convex polygons cross with no corner of one in the other: no edge of either parts them. */
  function crosses(one, other) {
    return [one, other].every(function (polygon) {
      return polygon.every(function (a, k) {
        var b = polygon[(k + 1) % polygon.length], reachOf = function (points) { var along = points.map(function (p) { return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x); }); return [Math.min.apply(null, along), Math.max.apply(null, along)]; };
        var mine = reachOf(one), theirs = reachOf(other);
        return mine[1] >= theirs[0] && theirs[1] >= mine[0];
      });
    });
  }

  /** A width or height scaled by share: never under what a press can still grab (or its own size, when smaller). */
  function scaledSize(size, share) { return Math.max(Math.min(GRIP_PX, size), R(size * share)); }

  // ---- locks
  /** Whether an element takes no change: locked, inside a locked one, or with a locked one in it (moved, sized or
   *  deleted, it would take that one along). */
  function isLocked(el) { return !!(el.closest("[data-dc-locked]") || el.querySelector("[data-dc-locked]")); }

  // ---- making: what a tool puts into an artboard (content: its own colours, never the host's)
  var PEN_COLORS = { "default": "#8a8378", gray: "#7b7b7b", red: "#e5484d", orange: "#f76b15", yellow: "#ffc53d", green: "#30a46c",
    teal: "#12a594", blue: "#0090ff", purple: "#8e4ec6", pink: "#d6409f" };
  function px(v) { return R(v) + "px"; }
  function at(box) { return "position: absolute; left: " + px(box.x) + "; top: " + px(box.y); }
  /** The element a tool makes, as markup: kind text, rect, oval, line, arrow, table, section (a frame) or pen; box: where (the
   *  line's and arrow's x2, y2: its end); opts: the pencil's {color, width, dash, cap, points}, the text's words. */
  function toolMarkup(kind, box, opts) {
    opts = opts || {};
    if (kind === "text") {
      return '<div style="font-size: 16px; line-height: 1; ' + at(box) + '">' + esc(opts.text || "Your text here") + "</div>";
    }
    if (kind === "rect" || kind === "oval") {
      return '<div style="box-sizing: border-box; display: flex; flex-direction: column; width: ' + px(box.w) + "; height: " + px(box.h) +
        "; background-color: #c2c2c2; border-radius: " + (kind === "oval" ? "50%" : "8px") + "; " + at(box) + '"></div>';
    }
    if (kind === "section") {
      return '<div data-dc-frame style="box-sizing: border-box; display: flex; flex-direction: column; width: ' + px(box.w) + "; height: " + px(box.h) +
        "; background-color: #ffffff; border: 1px solid #d9d9d9; " + at(box) + '"></div>';
    }
    if (kind === "table") {
      var cell = '<td style="border: 1px solid #c2c2c2; padding: 8px"></td>', rowHtml = "<tr>" + cell + cell + cell + "</tr>";
      return '<table style="border-collapse: collapse; table-layout: fixed; width: ' + px(box.w) + "; height: " + px(box.h) + "; " + at(box) + '"><tbody>' +
        rowHtml + rowHtml + rowHtml + "</tbody></table>";
    }
    if (kind === "line" || kind === "arrow") {
      var x1 = box.x, y1 = box.y, x2 = box.x2, y2 = box.y2, pad = 8;
      var left = Math.min(x1, x2) - pad, top = Math.min(y1, y2) - pad, w = Math.abs(x2 - x1) + pad * 2, h = Math.abs(y2 - y1) + pad * 2;
      var color = PEN_COLORS["default"], d = "M" + R(x1 - left) + " " + R(y1 - top) + "L" + R(x2 - left) + " " + R(y2 - top);
      if (kind === "arrow") {
        var ang = Math.atan2(y2 - y1, x2 - x1), hx = x2 - left, hy = y2 - top;
        [ang + 2.6, ang - 2.6].forEach(function (t) { d += "M" + R(hx) + " " + R(hy) + "L" + R(hx + 12 * Math.cos(t)) + " " + R(hy + 12 * Math.sin(t)); });
      }
      return svg({ x: left, y: top, w: w, h: h }, d, color, 2, "", "round");
    }
    if (kind === "pen") {
      var pts = opts.points || [], xs = pts.map(function (p) { return p[0]; }), ys = pts.map(function (p) { return p[1]; });
      var sw = opts.width || 2, m = sw + 2, l2 = Math.min.apply(null, xs) - m, t2 = Math.min.apply(null, ys) - m;
      var bw = Math.max.apply(null, xs) - l2 + m, bh = Math.max.apply(null, ys) - t2 + m;
      return svg({ x: l2, y: t2, w: bw, h: bh }, penPath(pts, l2, t2), PEN_COLORS[opts.color] || PEN_COLORS["default"], sw,
        opts.dash === "dashed" ? sw * 3 + " " + sw * 2 : opts.dash === "dotted" ? "0 " + sw * 2 : "", opts.cap === "square" ? "square" : "round");
    }
    return "";
  }
  function svg(box, d, color, width, dash, cap) {
    return '<svg data-dc-drawing width="' + R(box.w) + '" height="' + R(box.h) + '" viewBox="0 0 ' + R(box.w) + " " + R(box.h) + '" fill="none" style="' + at(box) +
      '; overflow: visible"><path d="' + d + '" stroke="' + color + '" stroke-width="' + width + '" stroke-linecap="' + cap + '" stroke-linejoin="round"' +
      (dash ? ' stroke-dasharray="' + dash + '"' : "") + "></path></svg>";
  }
  /** A pencil stroke's points as a path, moved by -ox, -oy; a point closer than 1.5 px to the last one kept is dropped. */
  function penPath(points, ox, oy) {
    var out = "", last = null;
    points.forEach(function (p, i) {
      if (last && i < points.length - 1 && Math.abs(p[0] - last[0]) + Math.abs(p[1] - last[1]) < 1.5) return;
      out += (out ? "L" : "M") + R(p[0] - (ox || 0)) + " " + R(p[1] - (oy || 0));
      last = p;
    });
    return out;
  }
  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\{\{/g, "{&#8203;{"); }

  // ---- names
  /** base + " " + the lowest number from 1 no title in titles has yet. */
  function nextTitle(titles, base) {
    var taken = {};
    titles.forEach(function (t) { var m = new RegExp("^" + base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + " (\\d+)$").exec(String(t)); if (m) taken[+m[1]] = 1; });
    for (var n = 1; ; n++) if (!taken[n]) return base + " " + n;
  }

  // ---- history across a new version
  /** A short fingerprint of a file's text (null: no such file). */
  function textHash(s) {
    if (s == null) return null;
    var h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
    return s.length.toString(36) + "." + h.toString(36);
  }
  /** How long the canvas's "ready" waits for its artboards (ms), pageAge ms after the page began: 4 s, but said by 7 s,
   *  as the host gives a page up after 10. */
  function readyWait(pageAge) { return Math.max(0, Math.min(4000, 7000 - pageAge)); }
  /** Undo and redo snapshots ({files: {path: text}, canvas: text, sel: {path, tids} or null}) with each text kept once; the oldest undo steps
   *  go until it is at most maxChars long as JSON. */
  function packHistory(undos, redos, maxChars) {
    var u = undos.slice(), out;
    for (;;) {
      var texts = [], index = {};
      var pack = function (s) {
        var files = {};
        Object.keys(s.files).forEach(function (p) { files[p] = ref(s.files[p]); });
        return { files: files, canvas: ref(s.canvas), sel: s.sel };
      };
      var ref = function (t) { if (!(t in index)) { index[t] = texts.length; texts.push(t); } return index[t]; };
      out = { texts: texts, undos: u.map(pack), redos: redos.map(pack) };
      if (JSON.stringify(out).length <= maxChars || !u.length) break;
      u.shift();
    }
    return JSON.stringify(out).length <= maxChars ? out : null;
  }
  function unpackHistory(packed) {
    var t = packed.texts, open = function (s) {
      var files = {};
      Object.keys(s.files).forEach(function (p) { files[p] = t[s.files[p]]; });
      return { files: files, canvas: t[s.canvas], sel: s.sel };
    };
    return { undos: packed.undos.map(open), redos: packed.redos.map(open) };
  }
  /** Snapshots made before a new version came, onto it: a file the new version changed against what the page had
   *  saved (savedHashes: path -> textHash, "canvas.json" the index) is the new version's in every snapshot, so an
   *  undo never takes back the other's change (a file it added stays, one it removed stays gone). */
  function rebaseHistory(snaps, savedHashes, nowFiles, nowCanvas) {
    var paths = {};
    Object.keys(savedHashes).concat(Object.keys(nowFiles)).forEach(function (p) { if (p !== "canvas.json") paths[p] = 1; });
    var moved = Object.keys(paths).filter(function (p) { return textHash(nowFiles[p]) !== (savedHashes[p] == null ? null : savedHashes[p]); });
    var canvasMoved = textHash(nowCanvas) !== savedHashes["canvas.json"];
    return snaps.map(function (s) {
      var files = Object.assign({}, s.files);
      moved.forEach(function (p) { if (nowFiles[p] == null) delete files[p]; else files[p] = nowFiles[p]; });
      // its element numbers are of the text the step had
      return { files: files, canvas: canvasMoved ? nowCanvas : s.canvas, sel: s.sel && moved.indexOf(s.sel.path) >= 0 ? null : s.sel };
    });
  }

  // ---- the Properties card's fields
  var NUMBER = /^-?(\d+\.?\d*|\.\d+)$/;
  /** A value as a field shows it: its number and unit ("60px" -> {n: "60", unit: "px"}); a keyword, a var() or a
   *  calc() whole in n with no unit. */
  function splitUnit(value) {
    var v = String(value == null ? "" : value).trim(), m = /^(-?(?:\d+\.?\d*|\.\d+))([a-z%]*)$/i.exec(v);
    return m ? { n: m[1], unit: m[2].toLowerCase() } : { n: v, unit: "" };
  }
  /** A length in px: px, % (of base), em (of the font size) and rem; null for the rest.
   *  shortcut: rem counts 16 px, and calc(), var() and vw are not measured: the frame would have to, once they matter. */
  function lengthPx(value, base, fontSize) {
    var s = splitUnit(value), k = { px: 1, "%": base / 100, em: fontSize, rem: 16 }[s.unit];
    return k == null || !isFinite(k) || !NUMBER.test(s.n) ? null : parseFloat(s.n) * k;
  }
  /** What a field typed into writes: a bare number takes the field's unit (none for a unitless field: opacity, line
   *  height), a number with its own unit, a keyword (auto, normal), var() and calc() stay as typed; "" removes it. */
  function fieldValue(typed, unit) {
    var v = String(typed == null ? "" : typed).trim();
    if (NUMBER.test(v)) return v + (unit || "");
    var m = /^(-?(?:\d+\.?\d*|\.\d+))\s*([a-z%]+)$/i.exec(v);
    return m ? m[1] + m[2].toLowerCase() : v;
  }
  /** ArrowUp/ArrowDown on a field: its number moved by delta, its unit kept (a bare one takes the field's); null
   *  for a keyword or an expression. */
  function stepValue(value, delta, unit) {
    var s = splitUnit(value);
    if (!NUMBER.test(s.n)) return null;
    return Math.round((parseFloat(s.n) + delta) * 1000) / 1000 + (s.unit || unit || "");
  }
  /** The value a selection shares, or null when its elements differ (the field then reads "Mixed"). */
  function common(values) {
    return values.every(function (v) { return v === values[0]; }) ? values[0] : null;
  }
  /** "8px 16px" -> its four sides [top, right, bottom, left] (a corner list for border-radius: tl, tr, br, bl). */
  function sides(value) {
    var p = String(value == null ? "" : value).trim().split(/\s+/).filter(Boolean);
    if (!p.length) return ["", "", "", ""];
    if (p.length === 1) return [p[0], p[0], p[0], p[0]];
    if (p.length === 2) return [p[0], p[1], p[0], p[1]];
    if (p.length === 3) return [p[0], p[1], p[2], p[1]];
    return p.slice(0, 4);
  }
  /** Four sides back to the shortest shorthand ("" when none is set; an unset side reads 0). */
  function joinSides(four) {
    if (four.every(function (v) { return !v; })) return "";
    var s = four.map(function (v) { return v || "0"; });
    if (s[1] === s[3]) { if (s[0] === s[2]) return s[0] === s[1] ? s[0] : s[0] + " " + s[1]; return s[0] + " " + s[1] + " " + s[2]; }
    return s.join(" ");
  }
  /** Hug, Fixed or Fill for one axis (prop "width" or "height") from the element's own styles and its place
   *  ({abs, inFlex, axis: its parent's main axis "x" or "y"}). */
  function sizeMode(prop, styles, place) {
    var v = String(styles[prop] || "").trim(), main = place && place.inFlex && (prop === "width") === (place.axis === "x");
    if (/^(fit-content|max-content|min-content)$/.test(v)) return "hug";
    if (v === "100%") return "fill";
    if (v && v !== "auto") return "fixed";
    if (main && /^[1-9]/.test(String(styles.flex || styles["flex-grow"] || "").trim())) return "fill";
    if (place && place.inFlex && !main && styles["align-self"] === "stretch") return "fill";
    if (!place || place.abs || place.inFlex) return "hug";
    return prop === "width" ? "fill" : "hug"; // a block takes its parent's width, its content's height
  }
  /** The styles a size mode writes for one axis ("" removes one): Fixed the measured size in px, Hug fit-content,
   *  Fill 100% (in a flex parent: flex 1 1 0 along its main axis, align-self stretch across it). */
  function sizeModeStyles(mode, prop, measured, place) {
    var out = {}, main = place && place.inFlex && (prop === "width") === (place.axis === "x");
    var flexKey = main ? "flex" : place && place.inFlex ? "align-self" : null;
    if (mode === "fixed") out[prop] = Math.round(measured) + "px";
    else if (mode === "hug") out[prop] = "fit-content";
    else if (flexKey) { out[prop] = ""; out[flexKey] = main ? "1 1 0" : "stretch"; return out; }
    else out[prop] = "100%";
    if (flexKey) out[flexKey] = "";
    return out;
  }
  /** A token reference written into a style ("var(--space-4)") -> the token's name, else null. */
  function tokenRef(value) {
    var m = /^var\(\s*--([A-Za-z0-9_\\.-]+)\s*(?:,[^)]*)?\)$/.exec(String(value == null ? "" : value).trim());
    return m ? m[1].replace(/\\\./g, ".") : null;
  }
  /** A token's name as a value the artboard's CSS reads (dots escaped, as the system's own CSS declares them). */
  function tokenValue(name) { return "var(--" + String(name).replace(/\./g, "\\.") + ")"; }
  /** A system's colours grouped as it groups them: its "group", else the name's stem ("brand-500" -> "brand"),
   *  in the order they come. colors: [{name, group}] -> [{title, names}]. */
  function colorGroups(colors) {
    var out = [], at = {};
    colors.forEach(function (c) {
      var m = /^(.+?)[-_.][^-_.]+$/.exec(c.name), key = c.group || (m ? m[1] : "");
      if (at[key] == null) { at[key] = out.length; out.push({ title: key, names: [] }); }
      out[at[key]].names.push(c.name);
    });
    return out;
  }
  /** A popover's or a toolbar's top-left (w x hh) by its anchor rect r in a view v {left, top, right, bottom}: above
   *  it when it fits (prefer: "above"), else below, else the other; its left on the anchor's, kept inside the view. */
  function placeBy(r, w, hh, v, prefer) {
    var gap = 8, up = r.top - gap - hh, down = r.bottom + gap;
    var fitsUp = up >= v.top + 4, fitsDown = down + hh <= v.bottom - 4, y;
    if (prefer === "below") y = fitsDown || !fitsUp ? down : up; else y = fitsUp || !fitsDown ? up : down;
    y = Math.max(v.top + 4, Math.min(y, v.bottom - 4 - hh));
    return { x: Math.max(v.left + 4, Math.min(r.left, v.right - 4 - w)), y: y, flipped: prefer === "below" ? y < r.top : y > r.top };
  }
  // ---- find and replace: where a query stands in a text (as typed, or in any case), and the text with each replaced
  function queryPattern(query, matchCase) { return new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), matchCase ? "g" : "gi"); }
  function findAll(text, query, matchCase) {
    var out = [], re, m;
    if (!query) return out;
    re = queryPattern(query, matchCase);
    while ((m = re.exec(text))) out.push(m.index);
    return out;
  }
  function replaceAll(text, query, by, matchCase) {
    return query ? text.replace(queryPattern(query, matchCase), function () { return by; }) : text;
  }
  /** Artboards in reading order (N, PgDn): rows top to bottom (one starts below the middle of the row's first),
   *  each left to right. boxes: [{x, y, w, h}] -> their indices. */
  function readingOrder(boxes) {
    var byTop = boxes.map(function (b, i) { return i; }).sort(function (a, b) { return boxes[a].y - boxes[b].y || boxes[a].x - boxes[b].x; });
    var rows = [];
    byTop.forEach(function (i) {
      var row = rows[rows.length - 1];
      if (row && boxes[i].y < boxes[row[0]].y + boxes[row[0]].h / 2) row.push(i); else rows.push([i]);
    });
    return [].concat.apply([], rows.map(function (r) { return r.sort(function (a, b) { return boxes[a].x - boxes[b].x; }); }));
  }
  /** Ctrl+wheel's zoom factor: 1.1 per notch of a mouse wheel (100 px, or 3 lines of 16 px), a trackpad's pinch (small
   *  steps of a few px) smoothly as it goes. dy: px down; lines: the wheel counted in lines (its deltaMode 1). */
  function wheelZoom(dy, lines) {
    var notch = lines ? 48 : 100;
    if (!lines && Math.abs(dy) < 50) return Math.exp(-dy * 0.0025);
    return Math.pow(1.1, -dy / notch);
  }
  /** A transform flipped on an axis ("x": horizontal) or back: its scaleX(-1) or scaleY(-1) added or taken off. */
  function flipTransform(transform, axis) {
    var fn = axis === "x" ? "scaleX(-1)" : "scaleY(-1)", s = String(transform || "").trim();
    if (s === "none") s = "";
    if (s.indexOf(fn) >= 0) return s.replace(fn, "").replace(/\s+/g, " ").trim();
    return (s ? s + " " : "") + fn;
  }
  /** Copy properties: an element's own look (decls: [[name, value]]) without where it is placed or what its
   *  template sets ({{…}}). */
  var PLACEMENT = { position: 1, left: 1, top: 1, right: 1, bottom: 1, inset: 1 };
  function lookOf(decls) {
    var out = {};
    decls.forEach(function (d) { if (!PLACEMENT[d[0]] && String(d[1]).indexOf("{{") < 0) out[d[0]] = d[1]; });
    return out;
  }
  /** Pasted elements put at a point: their placed ones (boxes, null for one in the flow) moved together so the
   *  first's corner lands there. -> [{x, y} or null]. */
  function placeAt(boxes, x, y) {
    var placed = boxes.filter(Boolean);
    if (!placed.length) return boxes.map(function () { return null; });
    var left = Math.min.apply(null, placed.map(function (b) { return b.x; })), top = Math.min.apply(null, placed.map(function (b) { return b.y; }));
    return boxes.map(function (b) { return b ? { x: R(x + b.x - left), y: R(y + b.y - top) } : null; });
  }

  window.designLogic = { findAll: findAll, replaceAll: replaceAll, readingOrder: readingOrder, wheelZoom: wheelZoom, flipTransform: flipTransform,
    lookOf: lookOf, placeAt: placeAt, resizeBox: resizeBox, turnOf: turnOf, turnedResize: turnedResize, turnedShift: turnedShift, turnedHandle: turnedHandle, alignBoxes: alignBoxes, distributeBoxes: distributeBoxes, insertIndex: insertIndex, clampDrag: clampDrag, keepInSight: keepInSight, shapeInSight: shapeInSight, scaledSize: scaledSize, isLocked: isLocked,
    toolMarkup: toolMarkup, penPath: penPath, nextTitle: nextTitle, textHash: textHash, readyWait: readyWait, packHistory: packHistory,
    unpackHistory: unpackHistory, rebaseHistory: rebaseHistory, PEN_COLORS: PEN_COLORS,
    splitUnit: splitUnit, lengthPx: lengthPx, fieldValue: fieldValue, stepValue: stepValue, common: common, sides: sides, joinSides: joinSides,
    sizeMode: sizeMode, sizeModeStyles: sizeModeStyles, tokenRef: tokenRef, tokenValue: tokenValue, colorGroups: colorGroups, placeBy: placeBy };
})();
