/* Text, shapes, pictures and videos a person puts on a film (modules/added.json): drawn over the scenes, on the picture and in every export.
 *
 * window.motionItems(page) -> { mount(), lighten(copy), pieces(text), draw(t), all(), get(id), node(id), at(x, y), add(kind), full(), change(id, values, live), move(id, x, y, live),
 *   align(id, side), remove(id), duplicate(id), copy(id), paste(entry), restack(id, way, step), words(id), spanAt(from, to), drag(e, id, handle, moved), dragging(), endDrag() }.
 * page (motion.js): { media (media.js), videos() (those the film keeps in time), stage, frame, size() (the film's, px), now(), total(), clipOf(key, local), playedIn(clip, local), clipAt(t),
 *   localIn(clip, t), colors() (the film's four), ground(), defaultText, font, record(), save(record, live), typing(node), typed(write), full(most) (says so), commented() ([{id}] of the items comments are on: a new one takes no such id) }.
 * An item stands on a moment of a scene (scene, start: seconds in it), so it goes along when the scene is moved; dur: seconds
 * played. Its place and size are percentages of the picture; a line's w and h may be negative: it goes from x, y to there. */
(function () {
  "use strict";
  var kit = window.kit, h = kit.h, LOGIC = window.designLogic, COLOR = window.kitColor, SVG = "http://www.w3.org/2000/svg";
  var KINDS = ["text", "rectangle", "ellipse", "line", "arrow", "image", "video"], MOST = 100, SHORTEST = 0.1;
  var LOOK = { text: { size: 96, weight: 700, radius: 0 }, rectangle: { size: 8, radius: 22 }, ellipse: { size: 8 }, line: { size: 8 }, arrow: { size: 8 }, image: {}, video: {} };
  function isLine(item) { return item.kind === "line" || item.kind === "arrow"; }
  function isMedia(item) { return item.kind === "image" || item.kind === "video"; }
  function number(value, least, most, otherwise) { return typeof value === "number" && isFinite(value) ? Math.max(least, Math.min(most, value)) : otherwise; }
  function color(value) { return typeof value === "string" && /^#([0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(value) ? value : null; }
  function rounded(value) { return Math.round(value * 100) / 100; }

  window.motionItems = function (page) {
    var layer = h("div", { "class": "mo-items" }), nodes = Object.create(null), list = [];
    var dragged = null; // the item under the pointer: {id, values (not in the record yet), end}

    // ------------------------------------------------------------------ the record, read as anyone may have written it
    function entries() { var record = page.record(); return record && Array.isArray(record.items) ? record.items : []; }
    function read(entry) {
      if (!entry || typeof entry !== "object" || !/^item-\d{1,6}$/.test(entry.id) || KINDS.indexOf(entry.kind) < 0 || (isMedia(entry) && page.media.kindOf(String(entry.file)) !== entry.kind)) return null;
      if (dragged && dragged.id === entry.id) entry = Object.assign({}, entry, dragged.values);
      var look = LOOK[entry.kind], line = isLine(entry), scene = typeof entry.scene === "string" ? entry.scene : null;
      var item = { id: entry.id, kind: entry.kind, text: entry.kind === "text" ? String(entry.text == null ? "" : entry.text) : "",
        scene: scene, start: number(entry.start, 0, 3600, 0), dur: number(entry.dur, SHORTEST, 3600, 3),
        x: number(entry.x, -200, 200, 25), y: number(entry.y, -200, 200, 40), w: number(entry.w, line ? -400 : 0.5, 400, 50), h: number(entry.h, line ? -400 : 0.5, 400, 20),
        color: color(entry.color), background: color(entry.background), size: number(entry.size, 1, 600, look.size || 8), weight: Math.round(number(entry.weight, 100, 900, look.weight || 400) / 100) * 100,
        opacity: number(entry.opacity, 0, 100, 100), radius: number(entry.radius, 0, 1000, look.radius || 0), outline: entry.outline === 1, locked: entry.locked === 1, z: number(entry.z, -1e6, 1e6, 0) };
      if (isMedia(item)) item.file = entry.file;
      item.hug = item.kind === "text" && entry.hug === 1;
      return Object.assign(item, timesOf(item));
    }
    /** When it is on the picture, in played seconds; lost: its scene no longer plays. */
    function timesOf(item) {
      var clip = item.scene ? page.clipOf(item.scene, item.start) : null, total = page.total(), from = item.start;
      if (item.scene && !clip) return { lost: true, from: 0, to: 0 };
      if (clip) from = Math.max(clip.pstart, Math.min(clip.pstart + clip.pdur - SHORTEST, page.playedIn(clip, item.start)));
      from = Math.max(0, Math.min(total - SHORTEST, from));
      return { lost: false, from: from, to: Math.min(total, from + item.dur) };
    }
    /** What the record says of an item on the picture from one played moment to another. Its start is rounded down: rounded
     *  up it would not be there yet at that moment. */
    function spanAt(from, to) {
      from = Math.max(0, Math.min(page.total() - SHORTEST, from));
      var clip = page.clipAt(from), start = Math.floor((clip ? page.localIn(clip, from) : from) * 1000 + 1e-6) / 1000;
      var span = clip ? { scene: clip.clip, start: Math.max(clip.from, start) } : { scene: undefined, start: start };
      span.dur = Math.max(SHORTEST, Math.round((to - timesOf(span).from) * 1e6) / 1e6);
      return span;
    }
    function readAll() {
      var seen = Object.create(null);
      list = entries().map(read).filter(function (item) { return item && !seen[item.id] && (seen[item.id] = true); });
      list.forEach(function (item, i) { item.nth = i; });
      list.sort(function (a, b) { return a.z - b.z || a.nth - b.nth; });
      return list;
    }
    function get(id) { return list.filter(function (item) { return item.id === id; })[0] || null; }

    // ------------------------------------------------------------------ drawn: the film's look unless the record says otherwise
    function paintOf(item) {
      if (item.color) return item.color;
      var film = page.colors(), ground = COLOR.parseColor(page.ground()) || { r: 255, g: 255, b: 255, a: 1 };
      if (item.kind !== "text" && film[3]) return film[3];
      var readable = film.slice(1).concat(["#0f1720", "#ffffff"]).map(function (c) { return { color: c, contrast: COLOR.contrastRatio(COLOR.parseColor(c), ground) }; });
      return (readable.filter(function (c) { return c.contrast >= 4.5; })[0] || readable.sort(function (a, b) { return b.contrast - a.contrast; })[0]).color;
    }
    function boxOf(item) { return { x: Math.min(item.x, item.x + item.w), y: Math.min(item.y, item.y + item.h), w: Math.abs(item.w), h: Math.abs(item.h) }; }
    function lineDrawing(item, paint) {
      var size = page.size(), x = item.x / 100 * size.w, y = item.y / 100 * size.h, dx = item.w / 100 * size.w, dy = item.h / 100 * size.h;
      var length = Math.hypot(dx, dy) || 1, ux = dx / length, uy = dy / length, head = item.kind === "arrow" ? Math.min(length, item.size * 4) : 0;
      var drawing = document.createElementNS(SVG, "svg"), stroke = document.createElementNS(SVG, "path");
      drawing.setAttribute("style", "position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible;pointer-events:none");
      drawing.setAttribute("viewBox", "0 0 " + size.w + " " + size.h);
      stroke.setAttribute("d", "M" + x + " " + y + " L" + (x + dx - ux * head * 0.7) + " " + (y + dy - uy * head * 0.7));
      stroke.setAttribute("style", "fill:none;stroke:" + paint + ";stroke-width:" + item.size + ";stroke-linecap:round;pointer-events:none");
      var grab = stroke.cloneNode(); // a thin line is caught beside it too
      grab.setAttribute("style", "fill:none;stroke:transparent;stroke-width:" + Math.max(item.size, 40) + ";stroke-linecap:round;pointer-events:stroke");
      drawing.append(grab, stroke);
      if (head) {
        var tip = document.createElementNS(SVG, "path"), bx = x + dx - ux * head, by = y + dy - uy * head, half = head * 0.5;
        tip.setAttribute("d", "M" + (x + dx) + " " + (y + dy) + " L" + (bx - uy * half) + " " + (by + ux * half) + " L" + (bx + uy * half) + " " + (by - ux * half) + " Z");
        tip.setAttribute("style", "fill:" + paint + ";stroke:none");
        drawing.append(tip);
      }
      return drawing;
    }
    // Every property the film's own CSS could reach a plain box by is said here.
    var PLAIN = "display:block;position:absolute;box-sizing:border-box;margin:0;border:0;min-width:0;max-width:none;min-height:0;max-height:none;transform:none;filter:none;box-shadow:none;" +
      "letter-spacing:normal;text-transform:none;text-shadow:none;text-decoration:none;text-indent:0;font-style:normal;visibility:visible;";
    function dress(node, item) {
      var paint = paintOf(item), css = PLAIN + "opacity:" + item.opacity / 100 + ";", look = JSON.stringify([item, paint, page.size()]);
      if (node.look === look) return;
      node.look = look;
      if (isLine(item)) {
        node.setAttribute("style", css + "left:0;top:0;width:100%;height:100%;padding:0;background:none;pointer-events:none");
        node.replaceChildren(lineDrawing(item, paint));
        return;
      }
      if (isMedia(item) && node.file !== item.file) { node.file = item.file; node.film = page.media.fill(node, item.file); }
      css += "left:" + item.x + "%;top:" + item.y + "%;width:" + item.w + "%;border-radius:" + (item.kind === "ellipse" ? "50%" : item.radius + "px") + ";";
      if (item.kind === "text") {
        css += "height:auto;padding:" + (item.background ? ".15em .35em" : "0") + ";background:" + (item.background || "none") + ";color:" + paint + ";text-align:center;white-space:pre-wrap;overflow-wrap:normal;word-break:normal;min-width:min-content;" +
          "font-family:var(--display, var(--sans, " + page.font + "));font-size:" + item.size + "px;font-weight:" + item.weight + ";line-height:1.15";
        if (!page.typing(node) && (node.textContent !== item.text || node.firstChild.length > 5000)) node.replaceChildren.apply(node, pieces(item.text));
      } else css += "height:" + item.h + "%;padding:0;" + (isMedia(item) ? "background:none;overflow:hidden" : item.outline ? "background:none;border:" + item.size + "px solid " + paint : "background:" + paint);
      node.setAttribute("style", css);
    }
    function mount() { page.stage.appendChild(layer); }
    /** A copy of the stage, for a picture, without the items away and the words far below the picture: of a very long text
     *  only what can be seen is laid out for each. */
    function lighten(copy) {
      var picture = page.frame.getBoundingClientRect(), place = document.createRange();
      copy.querySelectorAll(".mo-item[hidden]").forEach(function (still) { still.remove(); });
      copy.querySelectorAll(".mo-item").forEach(function (still) {
        var node = nodes[still.getAttribute("data-item")], parts = Array.from(still.childNodes);
        if (parts.length < 2) return;
        still.style.width = getComputedStyle(node).width; // a word left out may be the one that makes it this wide
        parts.forEach(function (part, i) {
          place.selectNodeContents(node.childNodes[i]);
          if (place.getBoundingClientRect().top > picture.bottom + picture.height) part.remove();
        });
      });
    }
    /** A text's words in nodes of some 2000 letters, cut after a space: the browser takes a second or more to lay out one
     *  long node, and four times that for twice the length. */
    function pieces(text) { return (text.match(/[\s\S]{1,2000}\S*\s?/g) || [""]).map(function (part) { return document.createTextNode(part); }); }
    /** The items of the moment t. A node stays in the page while its item is in the record: one taken out would end the
     *  browser's typing run. */
    function draw(t) {
      if (!layer.isConnected && page.stage.firstChild) mount(); // a film of one script may write its stage anew
      readAll();
      Object.keys(nodes).forEach(function (id) { if (!get(id)) { keepInTime(nodes[id], null); nodes[id].remove(); delete nodes[id]; } });
      list.forEach(function (item, i) {
        var node = nodes[item.id];
        if (!node) { node = nodes[item.id] = document.createElement("div"); node.className = "mo-item"; node.setAttribute("data-item", item.id); }
        if (layer.children[i] !== node) layer.insertBefore(node, layer.children[i] || null);
        node.hidden = item.lost || t < item.from - 1e-6 || (t >= item.to - 1e-6 && item.to < page.total() - 1e-6);
        dress(node, item);
        if (item.kind === "video") keepInTime(node, item, t);
      });
    }
    /** A video on the film plays with it, from its own start on. */
    function keepInTime(node, item, t) {
      var videos = page.videos(), entry = videos.filter(function (one) { return one.v === node.film; })[0];
      if (!item) { if (entry) { videos.splice(videos.indexOf(entry), 1); entry.v.pause(); } return; }
      if (!entry) videos.push(entry = { v: node.film, start: 0, item: true });
      entry.want = Math.max(0, t - item.from); entry.away = node.hidden;
    }
    /** The topmost item at a point of the window. */
    function at(x, y) {
      var under = document.elementsFromPoint(x, y).map(function (node) { return node.closest(".mo-item"); }).filter(Boolean)[0];
      return under ? under.getAttribute("data-item") : null;
    }

    // ------------------------------------------------------------------ changed
    function save(items, live) { page.save(items.length ? Object.assign({}, page.record(), { v: 1, items: items }) : null, live); }
    function copies() { return JSON.parse(JSON.stringify(entries())); }
    /** values: the record's keys; null takes one back to the film's look. */
    function change(id, values, live) {
      var items = copies(), entry = items.filter(function (e) { return e && e.id === id; })[0];
      if (!entry) return;
      Object.keys(values).forEach(function (key) { if (values[key] == null) delete entry[key]; else entry[key] = values[key]; });
      if (values.w != null) { if (values.size == null) delete entry.hug; } // its width was set by hand; dragged by a corner, words and box grew alike
      else if (values.size || values.weight || "background" in values) hug(entry, nodes[id]);
      save(items, live);
    }
    /** A text's box as wide as its words, about the same middle; no wider than leaves a margin on the picture. */
    function hug(entry, node) {
      var item = read(entry);
      if (!item || !item.hug || !node) return;
      var look = node.look, style = node.getAttribute("style") || "";
      dress(node, item);
      node.style.width = "max-content";
      var drawn = node.offsetWidth;
      node.look = look; node.setAttribute("style", style); // only measured: it is drawn once this is written
      if (!drawn) return; // not on the picture now
      var width = Math.min(90, rounded((drawn + 2) / page.size().w * 100));
      entry.x = rounded(item.x + (item.w - width) / 2); entry.w = width;
    }
    /** To an edge or the middle of the picture. */
    function align(id, side) {
      var item = get(id), box = boxOf(item), tall = item.kind === "text" ? nodes[id].getBoundingClientRect().height / page.frame.getBoundingClientRect().height * 100 : box.h;
      var to = { left: [0, null], center: [50 - box.w / 2, null], right: [100 - box.w, null], top: [null, 0], middle: [null, 50 - tall / 2], bottom: [null, 100 - tall] }[side];
      change(id, to[1] == null ? { x: rounded(item.x + to[0] - box.x) } : { y: rounded(item.y + to[1] - box.y) });
    }
    /** To a place (%), as far out as leaves an edge of it on the picture; one farther out already may only come back. */
    function move(id, x, y, live) {
      var item = get(id), box = boxOf(item), tall = item.kind === "text" ? nodes[id].getBoundingClientRect().height / page.frame.getBoundingClientRect().height * 100 : box.h;
      function kept(to, was, size) { var edge = Math.min(2, size); return Math.max(Math.min(was, edge - size), Math.min(Math.max(was, 100 - edge), to)); }
      function fine(value) { return Math.round(value * 1000) / 1000; } // a pixel of the film is about a twentieth of a percent
      change(id, { x: fine(item.x + kept(box.x + x - item.x, box.x, box.w) - box.x), y: fine(item.y + kept(box.y + y - item.y, box.y, tall) - box.y) }, live);
    }
    /** No more can be added, and the person is told; those in the record all show. */
    function full() {
      if (entries().length < MOST) return false;
      page.full(MOST);
      return true;
    }
    /** -> its id; null: the film is full. */
    function put(entry) {
      if (full()) return null;
      var items = copies();
      entry.id = "item-" + (items.concat(page.commented()).reduce(function (most, e) { var m = /^item-(\d+)$/.exec(e && e.id); return m ? Math.max(most, +m[1]) : most; }, 0) + 1);
      entry.z = list.reduce(function (most, item) { return Math.max(most, item.z); }, 0) + 1;
      save(items.concat([entry]));
      return entry.id;
    }
    /** A new one in the middle of the picture, from this moment on: a text to its scene's end, a shape for 3 seconds. */
    function add(kind, words, media) {
      var t = Math.min(page.now(), page.total() - SHORTEST), clip = page.clipAt(t), size = page.size(), square = size.w / size.h;
      var end = kind === "text" || kind === "image" ? (clip ? clip.pstart + clip.pdur : page.total()) : Math.min(page.total(), t + (kind === "video" ? media.seconds : 3));
      var entry = Object.assign({ kind: kind }, spanAt(t, end));
      if (kind === "text") {
        Object.assign(entry, { text: words, x: 20, y: 42, w: 60, hug: 1, size: Math.round(Math.min(size.w, size.h) * 0.09) });
        var probe = document.createElement("div");
        entry.id = "item-0"; layer.appendChild(probe); hug(entry, probe); probe.remove();
      } else if (media) {
        var wide = Math.min(60, 60 * media.ratio / square), tall = wide * square / media.ratio;
        Object.assign(entry, { file: media.file, x: rounded(50 - wide / 2), y: rounded(50 - tall / 2), w: rounded(wide), h: rounded(tall) });
      }
      else if (isLine(entry)) Object.assign(entry, { x: 35, y: 50, w: 30, h: 0 });
      else Object.assign(entry, { x: 37.5, y: rounded(50 - 12.5 * square * 0.6), w: 25, h: rounded(25 * square * 0.6) });
      return put(entry);
    }
    function copy(id) { return copies().filter(function (e) { return e && e.id === id; })[0]; }
    /** A copied one, from this moment on. */
    function paste(entry) {
      var t = Math.min(page.now(), page.total() - SHORTEST);
      return put(Object.assign(JSON.parse(JSON.stringify(entry)), spanAt(t, t + number(entry.dur, SHORTEST, 3600, 3)), { x: rounded(number(entry.x, -200, 200, 25) + 3), y: rounded(number(entry.y, -200, 200, 40) + 3), locked: undefined }));
    }
    function duplicate(id) {
      var entry = copies().filter(function (e) { return e && e.id === id; })[0], item = get(id);
      return put(Object.assign(entry, { x: rounded(item.x + 3), y: rounded(item.y + 3), locked: undefined }));
    }
    function remove(id) { save(copies().filter(function (e) { return !e || e.id !== id; })); }
    /** Over (way: 1) or under (-1) all the others; step: only the next one. */
    function restack(id, way, step) {
      if (step) {
        var at = list.map(function (item) { return item.id; }).indexOf(id), other = list[at + way], order = list.map(function (item) { return item.id; }), items = copies();
        if (!other) return;
        order[at] = other.id; order[at + way] = id;
        items.forEach(function (entry) { if (entry && order.indexOf(entry.id) >= 0) entry.z = order.indexOf(entry.id) + 1; });
        return save(items);
      }
      var others = list.filter(function (item) { return item.id !== id; }).map(function (item) { return item.z; });
      if (others.length) change(id, { z: way > 0 ? Math.max.apply(null, others) + 1 : Math.min.apply(null, others) - 1 });
    }
    /** Its words being typed: put(text) writes them with every letter, end() makes them one undo step. */
    function words(id) {
      return page.typed(function (typed) {
        var items = copies();
        items.forEach(function (entry) { if (entry && entry.id === id && typed.trim()) { entry.text = typed; hug(entry, nodes[id]); } });
        return { v: 1, items: items };
      });
    }

    // ------------------------------------------------------------------ dragged on the picture
    /** Held at e: the item follows (handle: null), or that corner of it, or that end of a line ("start", "end"). Written once
     *  it is let go. moved(): it is drawn anew. */
    function drag(e, id, handle, moved) {
      var item = get(id), frame = page.frame.getBoundingClientRect(), node = nodes[id];
      if (!item || item.locked) return;
      var box = boxOf(item), started = false, height = item.kind === "text" ? node.getBoundingClientRect().height / frame.height * 100 : box.h;
      dragged = { id: id, values: {}, end: function () {
        var values = dragged.values;
        dragged = null;
        if (started) change(id, values);
        draw(page.now()); moved();
      } };
      kit.holdPress(null, e, function (ev) {
        if (!dragged || (!started && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 3)) return;
        started = true;
        var dx = (ev.clientX - e.clientX) / frame.width * 100, dy = (ev.clientY - e.clientY) / frame.height * 100;
        dragged.values = handle ? sized(item, box, height, handle, dx, dy, ev.shiftKey, frame.width / frame.height) : placed(item, box, height, dx, dy);
        draw(page.now()); moved();
      }, endDrag);
    }
    function endDrag() { if (dragged) dragged.end(); }
    function placed(item, box, height, dx, dy) {
      var by = LOGIC.clampDrag([{ x: box.x * 10, y: box.y * 10, w: box.w * 10, h: height * 10 }], dx * 10, dy * 10, 1000, 1000); // it counts in whole pixels
      return { x: rounded(item.x + by.dx / 10), y: rounded(item.y + by.dy / 10) };
    }
    function sized(item, box, height, handle, dx, dy, keepRatio, square) {
      if (handle === "start") return { x: rounded(item.x + dx), y: rounded(item.y + dy), w: rounded(item.w - dx), h: rounded(item.h - dy) };
      if (handle === "end") return { w: rounded(item.w + dx), h: rounded(item.h + dy) };
      // in ten-thousandths of the picture's width: a kept ratio is the one that is seen, and the side not held stays (it counts in whole ones)
      var k = 100, next = LOGIC.resizeBox({ x: box.x * k, y: box.y * k / square, w: box.w * k, h: height * k / square }, handle, dx * k, dy * k / square, keepRatio || item.kind === "text" || isMedia(item), false, 100);
      var values = { x: rounded(next.x / k), y: rounded(next.y / k * square), w: rounded(next.w / k) };
      if (item.kind === "text") values.size = Math.max(6, Math.min(600, Math.round(item.size * next.w / (box.w * k)))); else values.h = rounded(next.h / k * square);
      return values;
    }

    return { mount: mount, lighten: lighten, pieces: pieces, draw: draw, all: readAll, get: get, node: function (id) { return nodes[id] || null; }, at: at, isLine: isLine, isMedia: isMedia, copy: copy, paste: paste, align: align, paintOf: paintOf, boxOf: boxOf,
      add: add, full: full, change: change, move: move, remove: remove, duplicate: duplicate, restack: restack, words: words, spanAt: spanAt, drag: drag, endDrag: endDrag, dragging: function () { return !!dragged; } };
  };
})();
