/* The slide editor's pure rules, apart from the DOM so tests run them in node (aligning and zooming are the canvas's,
 * design-logic.js):
 *   order: slides in the rail, or elements over one another, moved together;
 *   sections: who starts a section once the slide that started it is deleted;
 *   looks: what Copy properties takes along;
 *   keys: what a bracket does to the layers;
 *   tables: the column widths once a column comes, goes or moves;
 *   connectors: what a data-connector says, the line it draws and the box an end dragged gives it;
 *   builds: what a data-build-in or -out says, and which builds play together, when;
 *   words: the one a double click is on.
 * window.slidesLogic = { wordAt, moveTogether, moveStep, inheritedSections, lookFrom, layerKey, columnShares, parseBuild, formatBuild,
 *   buildGroups, parseConnector, formatConnector, connectorPoints, connectorDrawing, connectorBox }. */
(function () {
  "use strict";

  /** The word of a text at a place in it (or ending there): {from, to}; null between words. */
  function wordAt(text, at) {
    var words = Array.from(new Intl.Segmenter(undefined, { granularity: "word" }).segment(text)).filter(function (part) { return part.isWordLike; });
    var word = words.filter(function (part) { return part.index <= at && at <= part.index + part.segment.length; }).pop();
    return word ? { from: word.index, to: word.index + word.segment.length } : null;
  }

  /** items with the picked ones taken out and put back together, in their order, before what is at `at` now
   *  (items.length: at the end). */
  function moveTogether(items, picked, at) {
    function stays(item) { return picked.indexOf(item) < 0; }
    var moving = items.filter(function (item) { return !stays(item); });
    return items.slice(0, at).filter(stays).concat(moving, items.slice(at).filter(stays));
  }
  /** The picked ones moved to the "first" or "last" place, or one place ("prev", "next") past their neighbour. */
  function moveStep(items, picked, how) {
    var places = picked.map(function (item) { return items.indexOf(item); }).filter(function (place) { return place >= 0; });
    if (!places.length) return items.slice();
    var top = Math.min.apply(null, places), bottom = Math.max.apply(null, places);
    var at = how === "first" ? 0 : how === "last" ? items.length : how === "prev" ? Math.max(0, top - 1) : Math.min(items.length, bottom + 2);
    return moveTogether(items, picked, at);
  }

  /** A section outlives the slide that started it: its name goes to the next slide of it that stays.
   *  slides: [{id, section: name or null}] in order, removed: ids -> {id: the name it gets}. */
  function inheritedSections(slides, removed) {
    var heirs = Object.create(null), orphan = null;
    slides.forEach(function (slide) {
      if (slide.section != null) orphan = null;
      if (removed.indexOf(slide.id) >= 0) { if (slide.section != null) orphan = slide.section; return; }
      if (orphan != null) heirs[slide.id] = orphan;
      orphan = null;
    });
    return heirs;
  }

  // What an element is and where it lies, never a look to hand to another one.
  var PLACEMENT = /^(position|left|top|right|bottom|inset|width|height|min|max|margin|flex|grid|order|align-self|justify-self|z-index|display|box-sizing|clip-path|transform)(-|$)/;
  /** Copy properties: an element's own styles ([[name, value]]) without its place, size and outline. */
  function lookFrom(declarations) {
    var look = {};
    declarations.forEach(function (declaration) { if (!PLACEMENT.test(declaration[0])) look[declaration[0]] = declaration[1]; });
    return look;
  }

  /** The step a bracket key (a keydown) means for moveStep, null for another key: ] and [ to the front and the back, with
   *  Ctrl one step, with Ctrl+Shift the front and the back again. With Ctrl the key's place counts too: a Hungarian
   *  keyboard types its brackets with AltGr, which may arrive as Ctrl+Alt (then a bracket alone). */
  function layerKey(e) {
    var ctrl = (e.ctrlKey || e.metaKey) && !e.altKey;
    var up = e.key === "]" || (ctrl && e.code === "BracketRight"), down = e.key === "[" || (ctrl && e.code === "BracketLeft");
    if (!up && !down) return null;
    return ctrl && !e.shiftKey ? (up ? "next" : "prev") : up ? "last" : "first";
  }

  /** A table's column widths (%) after "insertColumn" at a place, "deleteColumn", or "moveColumn" to another: the other
   *  columns keep their proportions, a new one gets an even share. */
  function columnShares(shares, what, at, to) {
    var next = shares.slice();
    if (what === "moveColumn") { next.splice(to, 0, next.splice(at, 1)[0]); return next; }
    if (what === "deleteColumn") next.splice(at, 1);
    else next.splice(at, 0, shares.reduce(function (sum, share) { return sum + share; }, 0) / shares.length);
    var all = next.reduce(function (sum, share) { return sum + share; }, 0);
    return next.map(function (share) { return share / all * 100; });
  }

  var STARTS = ["open", "with", "after"], EASINGS = ["linear", "ease", "ease-in", "ease-out", "ease-in-out"];
  /** A build as its attribute writes it, "effect start duration delay easing", all but the effect left out when plain:
   *  "rise after 0.6s 0.2s ease-in". start: click, open (with the slide), with or after (the one before); seconds, null: the
   *  effect's own time. */
  function parseBuild(value) {
    var words = String(value || "").trim().split(/\s+/), build = { effect: words.shift(), start: "click", duration: null, delay: 0, easing: "" };
    words.forEach(function (word) {
      var seconds = /^\d*\.?\d+s$/.test(word) ? Math.min(60, parseFloat(word)) : null;
      if (STARTS.indexOf(word) >= 0) build.start = word;
      else if (EASINGS.indexOf(word) >= 0) build.easing = word;
      else if (seconds != null) { if (build.duration == null) build.duration = seconds; else build.delay = seconds; }
    });
    return build;
  }
  /** usual: the seconds the effect takes by itself, written only before a delay. */
  function formatBuild(build, usual) {
    var duration = build.duration == null && build.delay ? usual : build.duration;
    return [build.effect, build.start === "click" ? "" : build.start, duration == null ? "" : duration + "s", build.delay ? build.delay + "s" : "", build.easing].filter(Boolean).join(" ");
  }
  /** The builds ([{start, duration, delay}] in their order) as [those played when the slide opens, those of the first click, …],
   *  each {index, at: the second it starts after that}. */
  function buildGroups(builds) {
    var groups = [[]], before = [{ from: 0, end: 0 }];
    builds.forEach(function (build, index) {
      if (build.start === "click") { groups.push([]); before.push({ from: 0, end: 0 }); }
      var group = build.start === "open" ? 0 : groups.length - 1, last = before[group];
      var from = build.start === "after" ? last.end : build.start === "with" ? last.from : 0, at = from + build.delay;
      before[group] = { from: from, end: at + build.duration };
      groups[group].push({ index: index, at: at });
    });
    return groups;
  }

  var ROUTES = ["straight", "elbow", "across", "down"], TOWARDS = ["se", "sw", "ne", "nw"], ENDS = ["none", "open", "filled", "dot", "diamond"], DASHES = ["solid", "dashed", "dotted"];
  /** A connector as its attribute writes it, "route towards start end bend width dash" ("elbow se none filled 50% 2 solid"), in
   *  any order, what is left out plain: towards is the corner of its box it ends in, bend where an elbow turns. */
  function parseConnector(value) {
    var c = { route: "straight", towards: "se", start: "none", end: "none", bend: 0.5, width: 2, dash: "solid" }, ends = [];
    String(value || "").trim().split(/\s+/).forEach(function (word) {
      if (ROUTES.indexOf(word) >= 0) c.route = word;
      else if (TOWARDS.indexOf(word) >= 0) c.towards = word;
      else if (ENDS.indexOf(word) >= 0) ends.push(word);
      else if (DASHES.indexOf(word) >= 0) c.dash = word;
      else if (/^\d+(\.\d+)?%$/.test(word)) c.bend = Math.min(1, parseFloat(word) / 100);
      else if (/^\d*\.?\d+$/.test(word)) c.width = Math.max(0.5, Math.min(60, parseFloat(word)));
    });
    if (ends.length) c.end = ends.pop();
    if (ends.length) c.start = ends.pop();
    return c;
  }
  function formatConnector(c) {
    return [c.route, c.towards, c.start, c.end, Math.round(c.bend * 1000) / 10 + "%", c.width, c.dash].join(" ");
  }
  /** Whether an elbow leaves and arrives sideways (its bend is moved sideways) or up and down. */
  function bendsAcross(w, h) { return w >= h; }
  /** The connector's corners in its box, from its start to its end. */
  function connectorPoints(c, w, h) {
    var from = { x: /w/.test(c.towards) ? w : 0, y: /n/.test(c.towards) ? h : 0 }, to = { x: w - from.x, y: h - from.y };
    var x = from.x + (to.x - from.x) * c.bend, y = from.y + (to.y - from.y) * c.bend, turns = [];
    if (w && h) {
      if (c.route === "elbow") turns = bendsAcross(w, h) ? [{ x: x, y: from.y }, { x: x, y: to.y }] : [{ x: from.x, y: y }, { x: to.x, y: y }];
      if (c.route === "across") turns = [{ x: to.x, y: from.y }];
      if (c.route === "down") turns = [{ x: from.x, y: to.y }];
    }
    return [from].concat(turns, [to]);
  }
  /** Its paths: line, and the marks at its ends, filled or open. */
  function connectorDrawing(c, w, h) {
    var points = connectorPoints(c, w, h), size = 8 + c.width * 3, drawing = { filled: "", open: "" };
    var at = function (p, along, aside, dir) { return Math.round((p.x + dir.x * along - dir.y * aside) * 10) / 10 + " " + Math.round((p.y + dir.y * along + dir.x * aside) * 10) / 10; };
    var ends = [["start", points[0], points[1]], ["end", points[points.length - 1], points[points.length - 2]]].map(function (e) {
      var dx = e[1].x - e[2].x, dy = e[1].y - e[2].y, length = Math.hypot(dx, dy), dir = length ? { x: dx / length, y: dy / length } : { x: e[0] === "end" ? 1 : -1, y: 0 };
      var tip = e[1], mark = c[e[0]], spot = function (along, aside) { return at(tip, along * size, aside * size, dir); };
      if (mark === "filled") drawing.filled += "M" + spot(0, 0) + "L" + spot(-1, 0.45) + "L" + spot(-1, -0.45) + "Z";
      if (mark === "open") drawing.open += "M" + spot(-0.8, 0.5) + "L" + spot(0, 0) + "L" + spot(-0.8, -0.5);
      if (mark === "diamond") drawing.filled += "M" + spot(0.5, 0) + "L" + spot(0, 0.5) + "L" + spot(-0.5, 0) + "L" + spot(0, -0.5) + "Z";
      if (mark === "dot") drawing.filled += "M" + spot(0.4, 0) + "A" + [size * 0.4, size * 0.4, 0, 1, 1].join(" ") + " " + spot(-0.4, 0) + "A" + [size * 0.4, size * 0.4, 0, 1, 1].join(" ") + " " + spot(0.4, 0) + "Z";
      return at(tip, mark === "filled" ? -Math.min(length / 2, size * 0.8) : 0, 0, dir); // the line stops inside an arrowhead, whose tip stays sharp
    });
    var corners = points.map(function (p) { return at(p, 0, 0, { x: 1, y: 0 }); });
    corners[0] = ends[0]; corners[corners.length - 1] = ends[1];
    drawing.line = "M" + corners.join("L");
    return drawing;
  }
  /** The box between two points, and the corner of it the line ends in; an axis they share keeps the side it had. */
  function connectorBox(from, to, towards) {
    var down = to.y === from.y ? towards.charAt(0) : to.y > from.y ? "s" : "n", right = to.x === from.x ? towards.charAt(1) : to.x > from.x ? "e" : "w";
    return { x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), w: Math.abs(to.x - from.x), h: Math.abs(to.y - from.y), towards: down + right };
  }

  /** The largest scale at which every slide of the grid is in sight (sections: how many slides in each, with a heading over
   *  each when there are more); never under a tenth, where a long deck scrolls. extra: px of words by each slide. */
  function gridScale(room, slide, sections, gap, extra) {
    var most = Math.max.apply(Math, sections), best = Math.min(0.1, room.w / slide.w), heads = sections.length > 1 ? sections.length * 45 : 0;
    for (var columns = 1; columns <= most; columns++) {
      var rows = sections.reduce(function (sum, count) { return sum + Math.ceil(count / columns); }, 0);
      var wide = (room.w - (columns - 1) * gap) / columns / slide.w, high = ((room.h - heads) / rows - extra - gap) / slide.h;
      best = Math.max(best, Math.min(wide, high));
    }
    return best;
  }
  /** The slide px between two numbers of a ruler, so that they stand at least 70 px apart on screen. */
  function rulerStep(scale) { return [20, 50, 100, 200, 500, 1000].filter(function (step) { return step * scale >= 70; })[0] || 1000; }
  /** A ruler's numbers: {at: px along the slide, value: from the zero point}. */
  function rulerMarks(length, step, zero) {
    var marks = [];
    for (var value = -Math.floor(zero / step) * step; value + zero <= length; value += step) marks.push({ at: value + zero, value: value || 0 });
    return marks;
  }

  window.slidesLogic = { gridScale: gridScale, rulerStep: rulerStep, rulerMarks: rulerMarks, wordAt: wordAt, parseConnector: parseConnector, formatConnector: formatConnector, connectorPoints: connectorPoints, connectorDrawing: connectorDrawing, connectorBox: connectorBox, bendsAcross: bendsAcross, parseBuild: parseBuild, formatBuild: formatBuild, buildGroups: buildGroups, moveTogether: moveTogether, moveStep: moveStep, inheritedSections: inheritedSections, lookFrom: lookFrom, layerKey: layerKey, columnShares: columnShares };
})();
