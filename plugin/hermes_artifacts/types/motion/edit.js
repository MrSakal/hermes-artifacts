/* Editing a film on its picture: a click selects a line of words or a drawn thing, a double click types the words
 * over in place, and a bar beside the selection holds its colour, Comment, Ask Hermes and Properties. A scene picked on
 * the timeline is a selection too: the card shows its fields. So is a text or a shape a person added (items.js), which is
 * moved and sized on the picture as well.
 *
 * window.motionLines: what counts as a line of words on the stage (the whole string literal the film's code wrote, tags in it and all).
 * window.motionEdit(page) -> the selection. page (motion.js): { T, words, stage, view, frame, tools, card,
 *   canEdit() (the picture is there to be edited: not presented, not under the storyboard), custom(), scene() (the one on show), sceneOf(id), playing(), pause(), building(), picking(), layers(),
 *   saveLayers(layers, live), lookKeys, partsOf(scene, tag, classes), hashWords(text), retyping(shown, line), items, removeItem(id), itemMenu(id, event), settle(), ask(anchor), commentOn(el, text, item), openCard(), drawn() }. */
(function () {
  "use strict";
  var kit = window.kit, h = kit.h, SVG = "http://www.w3.org/2000/svg";

  function norm(text) { return String(text).replace(/\s+/g, " ").trim(); }
  var INLINE = /^(A|ABBR|B|CITE|CODE|DEL|EM|I|INS|KBD|MARK|Q|S|SMALL|SPAN|STRONG|SUB|SUP|TIME|U)$/;
  function isWord(node) { return node.nodeType === 1 && node.classList.contains("mo-word"); }
  /** A tag round some words of a line (a link, bold); one the film's CSS places apart is none. */
  function isTag(node) { return node.nodeType === 1 && INLINE.test(node.tagName) && !isWord(node) && /^(inline|contents|$)/.test(getComputedStyle(node).display); }
  /** Whether what a node holds reads as one line: words, breaks, and tags beside its own words. */
  function readsAsOne(node) {
    if (node.hasAttribute("data-mo-text")) return true; // TextFx took it for one
    function flows(part) { return Array.prototype.every.call(part.childNodes, function (child) { return child.nodeType === 3 || child.nodeName === "BR" || isWord(child) || (isTag(child) && flows(child)); }); }
    var parts = Array.from(node.childNodes);
    return flows(node) && (!parts.some(isTag) || parts.some(function (part) { return (part.nodeType === 3 || isWord(part)) && norm(part.textContent); }));
  }
  function isLine(node) {
    if (!node || node.nodeType !== 1 || node.namespaceURI !== "http://www.w3.org/1999/xhtml" || isWord(node)) return false;
    if (node.closest("svg,.mo-card,.mo-item,[data-label]") || !norm(node.textContent) || !readsAsOne(node)) return false;
    for (var part = node; isTag(part); part = part.parentElement) if (readsAsOne(part.parentElement)) return false; // of the line round it
    return true;
  }
  /** The texts and breaks in a node, in their order (a drawing's aside). */
  function textsOf(node) {
    var walk = document.createTreeWalker(node, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, function (part) {
      return part.nodeName === "svg" ? NodeFilter.FILTER_REJECT : part.nodeType === 3 || part.nodeName === "BR" ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
    }), list = [];
    while (walk.nextNode()) list.push(walk.currentNode);
    return list;
  }
  function rawText(node) { return textsOf(node).map(function (part) { return part.nodeType === 3 ? part.data : " "; }).join(""); }
  function lineText(node) { return norm(node.getAttribute("data-mo-text") || rawText(node)); }
  /** Which words of one list stay in the other, in order: at each index of `after`, the word's index in `before`, or -1. */
  function wordsKept(before, after) {
    var longest = Array.from({ length: before.length + 1 }, function () { return new Uint16Array(after.length + 1); }), kept = [], i, j;
    for (i = before.length - 1; i >= 0; i--) {
      for (j = after.length - 1; j >= 0; j--) longest[i][j] = before[i] === after[j] ? longest[i + 1][j + 1] + 1 : Math.max(longest[i + 1][j], longest[i][j + 1]);
    }
    for (i = j = 0; j < after.length;) {
      if (i < before.length && before[i] === after[j]) { kept[j++] = i++; }
      else if (i < before.length && longest[i + 1][j] >= longest[i][j + 1]) i++;
      else kept[j++] = -1;
    }
    return kept;
  }
  /** The words of a line as they read: {text, space: the node of the space before, letters: the node of each, tags: the tag each is in, or the line}. */
  function wordsOf(line) {
    var words = [], open = false, space = null;
    textsOf(line).forEach(function (node) {
      var tag = tagOf(node);
      (node.nodeType === 3 ? node.data : " ").split("").forEach(function (letter) {
        if (/\s/.test(letter)) { if (open || !space) space = node; open = false; return; }
        if (!open) words.push({ text: "", space: space, letters: [], tags: [] });
        open = true;
        var word = words[words.length - 1];
        word.text += letter; word.letters.push(node); word.tags.push(tag);
      });
    });
    return words;
  }
  function tagOf(node) { var tag = node.parentElement; while (isWord(tag)) tag = tag.parentElement; return tag; }
  /** For each word of `after` the word of the line whose place it has: its own where it stays; typed ones that of a word they
   *  replace, or of one beside them, out of a tag where those are not all in it. */
  function placesFor(before, after, line) {
    var kept = wordsKept(before.map(function (word) { return word.text; }), after), last = -1, place = 0;
    function placeBetween(from, to) {
      if (from === to) from = Math.max(0, from - 1), to = Math.min(before.length, to + 1);
      var tags = before.slice(from, to).reduce(function (all, word) { return all.concat(word.tags); }, []);
      var tag = tags.some(function (one) { return one !== tags[0]; }) && tags.indexOf(line) >= 0 ? line : tags[0];
      while (before[from].tags.indexOf(tag) < 0) from++;
      return from;
    }
    return after.map(function (word, j) {
      if (kept[j] >= 0) return (last = kept[j]);
      if (!j || kept[j - 1] >= 0) {
        var next = kept.slice(j).filter(function (i) { return i >= 0; })[0];
        place = placeBetween(last + 1, next == null ? before.length : next);
      }
      return place;
    });
  }
  var placesIn = new WeakMap(); // a line with tags whose words were put -> the places they have among the words of the code
  /** New words in a line, its tags and breaks kept round the words that stay. Words typed among a tag's own wear it; those
   *  typed over its edge don't, and a tag or a break whose words all went goes with them. places: where they stand, when the
   *  words were typed over more than once (else as placesFor finds). */
  function putWords(line, text, places) {
    var nodes = textsOf(line), before = wordsOf(line), after = norm(text).split(" "), now = new Map(), last = -1, beforeIt = null;
    var tags = Array.prototype.filter.call(line.querySelectorAll("*"), function (el) { return isTag(el) && norm(el.textContent); });
    if (!Array.isArray(places) || places.length !== after.length || !places.every(function (place) { return before[place]; })) places = placesFor(before, after, line);
    if (tags.length) placesIn.set(line, places);
    function put(node, letters) { now.set(node, (now.get(node) || "") + letters); }
    after.forEach(function (text, j) {
      var word = before[places[j]], stays = word.text === text && places[j] > last;
      var home = stays ? word.letters[0] : word.letters[Math.max(0, word.tags.indexOf(line))];
      if (j) {
        var space = (stays ? word : beforeIt.stays && before[last + 1] || {}).space || home;
        if (!(stays && beforeIt.stays) && tagOf(space) !== line) space = [beforeIt.end, home].filter(function (node) { return tagOf(node) === line; })[0] || space; // between a tag and the words outside it: outside
        put(space, " ");
      }
      if (stays) { word.letters.forEach(function (node, k) { put(node, text[k]); }); last = places[j]; } else put(home, text);
      beforeIt = { stays: stays, end: stays ? word.letters[word.letters.length - 1] : home };
    });
    nodes.forEach(function (node) { if (node.nodeType === 3) node.data = now.get(node) || ""; else if (!now.has(node)) node.remove(); });
    tags.forEach(function (tag) { if (!norm(tag.textContent)) tag.remove(); });
  }
  /** A line whose words were put before, typed over again: placer(line)(new words) -> their places among the words of the code. None: null. */
  function placer(line) {
    var worn = placesIn.get(line), before = worn && wordsOf(line);
    return worn && before.length === worn.length ? function (text) {
      return placesFor(before, norm(text).split(" "), line).map(function (i) { return worn[i]; });
    } : null;
  }
  var FAINT = 0.05; // as good as not there: a line that has not come in yet, or has left

  /** How much of a line is seen on the picture at this frame: 0 (not in it) to 1. */
  function seenOf(line, frame) {
    var r = line.getBoundingClientRect(), f = frame.getBoundingClientRect(), seen = 1;
    if (!r.width || r.right <= f.left || r.left >= f.right || r.bottom <= f.top || r.top >= f.bottom) return 0;
    for (var el = line; el && el !== frame; el = el.parentElement) {
      var drawn = getComputedStyle(el);
      if (el === line && drawn.visibility === "hidden") return 0;
      seen *= +drawn.opacity;
    }
    var words = Array.prototype.map.call(line.querySelectorAll(".mo-word"), function (word) { return +getComputedStyle(word).opacity; });
    return seen * (words.length ? Math.max.apply(null, words) : 1);
  }
  function shows(line, frame) { return seenOf(line, frame) > FAINT; }
  window.motionLines = {
    norm: norm, isLine: isLine, text: lineText, texts: textsOf, put: putWords, placer: placer, shows: shows, seenOf: seenOf,
    of: function (root) { return Array.prototype.filter.call(root.querySelectorAll("*"), isLine); },
    /** The line a node of the stage is in. */
    at: function (node, stage) {
      for (; node && node !== stage && stage.contains(node); node = node.parentElement) if (isLine(node)) return node;
      return null;
    }
  };

  window.motionEdit = function (page) {
    var T = page.T, stage = page.stage, view = page.view, tools = page.tools, card = page.card, items = page.items, LINES = window.motionLines;
    var thing = null;     // the selected line or drawn thing, a node of the film
    var scene = null;     // the selected scene's block (its clip's key)
    var item = null;      // the selected added item's id
    var typing = null;    // the words being typed: {line, node (its one text node), kept (the nodes it had), field, words}
    var pointed = null;   // the line whose field in the card has the keyboard
    var box = h("div", { "class": "mo-sel", hidden: true });
    view.appendChild(box);
    // the corners an added item is sized by, a line by its two ends
    ["nw", "ne", "se", "sw", "start", "end"].forEach(function (name) {
      var handle = h("div", { "class": "mo-handle is-" + name, "data-handle": name });
      handle.addEventListener("pointerdown", function (e) { if (e.button === 0) { e.preventDefault(); items.drag(e, item, name, draw); } });
      box.appendChild(handle);
    });

    // ------------------------------------------------------------------ the selection
    function selectThing(node) { thing = node; scene = item = null; draw(); page.drawn(); }
    function selectScene(id) { stopTyping(); scene = id; thing = item = null; draw(); page.drawn(); }
    function selectItem(id) { stopTyping(); item = id; thing = scene = null; draw(); page.drawn(); }
    /** The line of words at a point, also under a see-through layer drawn over it. */
    function lineAt(x, y) {
      return document.elementsFromPoint(x, y).map(function (node) { return LINES.at(node, stage); }).filter(function (line) { return line && LINES.shows(line, page.frame); })[0] || null;
    }
    /** What a click on the picture is on: a line of words, else the shape or the box there, a layer over the whole picture last. */
    function thingAt(x, y) {
      var line = lineAt(x, y), now = page.scene(), picture = page.frame.getBoundingClientRect();
      if (line && now && line.closest(".mo-card")) return null;
      if (line || page.custom() || !now) return line; // a film of one script has no scene to keep a thing's look under
      var under = document.elementsFromPoint(x, y).filter(function (node) { return now.el.contains(node) && node !== now.el && !node.closest(".mo-card") && node.tagName !== "svg"; });
      return under.filter(function (node) { var r = node.getBoundingClientRect(); return r.width < picture.width - 1 || r.height < picture.height - 1; })[0] || under[0] || null;
    }
    page.frame.addEventListener("click", function (e) {
      if (!page.canEdit() || typing || page.picking() || page.building()) return;
      page.pause();
      if (items.at(e.clientX, e.clientY)) return; // selected as it was pressed
      selectThing(thingAt(e.clientX, e.clientY));
    });
    page.frame.addEventListener("pointerdown", function (e) {
      var pressed = page.canEdit() && e.button === 0 && !page.picking() && !page.building() && items.at(e.clientX, e.clientY);
      if (!pressed || (typing && typing.line === items.node(pressed))) return;
      if (item !== pressed) { page.pause(); selectItem(pressed); }
      items.drag(e, pressed, null, draw);
    });
    page.frame.addEventListener("contextmenu", function (e) {
      var over = page.canEdit() && !page.picking() && !page.building() && items.at(e.clientX, e.clientY);
      if (over && !(typing && typing.line === items.node(over))) page.itemMenu(over, e);
    });
    page.frame.addEventListener("dblclick", function (e) {
      if (!page.canEdit() || typing || page.picking() || page.building()) return;
      var over = items.at(e.clientX, e.clientY), line = over ? null : lineAt(e.clientX, e.clientY);
      if (over) { typeItem(); return; }
      if (!line || line.closest(".mo-card")) return;
      e.preventDefault();
      if (thing !== line) selectThing(line);
      startTyping(line, null, page.retyping(LINES.text(line), line));
      var caret = document.caretRangeFromPoint(e.clientX, e.clientY), words = typing.node, at = caret && caret.startContainer === words ? caret.startOffset : 0;
      var before = /\S*$/.exec(words.data.slice(0, at))[0].length, after = /^\S*/.exec(words.data.slice(at))[0].length;
      window.getSelection().setBaseAndExtent(words, at - before, words, at + after); // the word under the pointer
    });
    /** The film moved on: a selection stays with what is on show. */
    function follow() {
      var now = page.scene();
      if (scene && now && now.clip !== scene) { scene = now.clip; page.drawn(); }
      if (thing && now && !now.el.contains(thing)) { thing = null; page.drawn(); }
      draw();
    }

    // Through a new build of the film (or its next version) a thing is known by its place in its scene.
    function rootOf(id) { var sc = id && page.sceneOf(id); return sc ? sc.el : page.custom() ? stage : null; }
    function remember() {
      var now = page.scene(), id = now ? now.id : null, root = rootOf(id), place = null;
      if (thing && root && root.contains(thing)) {
        place = { scene: id, tag: thing.tagName, steps: [] };
        for (var node = thing; node !== root; node = node.parentElement) place.steps.unshift(Array.prototype.indexOf.call(node.parentElement.children, node));
      }
      return { scene: scene, place: place, item: item };
    }
    function recall(was) {
      var place = was.place, node = place && rootOf(place.scene);
      if (place) place.steps.forEach(function (step) { node = node && node.children[step]; });
      thing = node && node.tagName === place.tag ? node : null;
      scene = was.scene && page.sceneOf(was.scene) ? was.scene : null;
      item = was.item && items.get(was.item) && !items.get(was.item).lost ? was.item : null;
      pointed = null;
      draw();
    }

    // ------------------------------------------------------------------ words, typed over in place (or in their field of the card)
    /** The line holds its words in one text node meanwhile: they change without a node taken out of the page, which would
     *  end the browser's typing run (Ctrl+Z then takes back a letter, not the run). field: typed there, shown here. words: where they are written (put, end). text: the words
     *  as they are stored, when the line is an added text (its breaks and spaces are the person's). */
    function startTyping(line, field, words, text) {
      stopTyping();
      page.pause();
      var shown = text == null ? [document.createTextNode(LINES.text(line))] : items.pieces(text);
      typing = { line: line, field: field, kept: Array.from(line.childNodes), node: shown[0], words: words };
      line.replaceChildren.apply(line, shown);
      if (!field) {
        line.contentEditable = "plaintext-only"; line.spellcheck = false;
        line.focus({ preventScroll: true });
      }
      draw();
    }
    /** The selected text item's words, all of them marked. */
    function typeItem() {
      var chosen = items.get(item), node = items.node(item);
      if (!chosen || chosen.kind !== "text" || chosen.locked || !node) return;
      startTyping(node, null, items.words(item), chosen.text);
      window.getSelection().selectAllChildren(node);
    }
    function typed(text) {
      typing.words.put(text);
      if (typing.field) { if (typing.node.data !== text) typing.node.data = text; } else unscroll();
    }
    /** The caret brought into view scrolls the clipped stage under it: the picture stays where it is. */
    function unscroll() {
      for (var el = typing.line; el && el !== view.parentElement; el = el.parentElement) { if (el.scrollLeft) el.scrollLeft = 0; if (el.scrollTop) el.scrollTop = 0; }
    }
    function stopTyping() {
      if (!typing) return;
      var was = typing;
      typing = null;
      was.line.removeAttribute("contenteditable"); was.line.removeAttribute("spellcheck");
      if (!was.words.end()) was.line.replaceChildren.apply(was.line, was.kept); // nothing new: the nodes the scene draws with
      draw(); page.settle();
    }
    stage.addEventListener("input", function () { if (typing && !typing.field) typed(typing.line.textContent); });
    stage.addEventListener("keydown", function (e) {
      if (!typing || typing.field) return;
      if ((e.key === "Enter" && !e.isComposing) || e.key === "Escape") { e.preventDefault(); e.stopPropagation(); stopTyping(); }
    });
    // Typed only while the keyboard is in the words: a press anywhere but on the bar beside them, or the focus gone, ends it.
    stage.addEventListener("focusout", function (e) { if (typing && e.target === typing.line) stopTyping(); }); // not a link of the line taken out for it
    window.addEventListener("pointerdown", function (e) { if (typing && !typing.field && !typing.line.contains(e.target) && !tools.contains(e.target)) stopTyping(); }, true);

    // ------------------------------------------------------------------ one thing's look (modules/retouched.json)
    function layerNumber(layer, sceneId) {
      var m = /^(.+)-(\d+)\//.exec(layer && layer.id || "");
      return m && m[1] === sceneId ? +m[2] : 0;
    }
    /** The record's entry of a node: the one it wears, or a new one under a number no other of the scene has. */
    function entryFor(node) {
      var layers = page.layers(), worn = node.getAttribute("data-mo-rt");
      if (worn != null && layers[+worn]) return JSON.parse(JSON.stringify(layers[+worn]));
      var sc = page.scene(), words = lineText(node);
      var classes = (node.getAttribute("class") || "").split(/\s+/).filter(function (c) { return c && c !== "mo-word"; }).join(" ");
      var alike = page.partsOf(sc, node.tagName, classes);
      var number = layers.reduce(function (most, layer) { return Math.max(most, layerNumber(layer, sc.id)); }, 0) + 1;
      var entry = { id: sc.id + "-" + number + "/" + node.tagName.toLowerCase(), cls: classes, at: +(sc.local || 0).toFixed(2), kin: [Math.max(0, alike.indexOf(node)), alike.length] };
      if (words) { entry.kin.push(page.hashWords(words)); entry.label = window.motionCut.shortened(words, 80); }
      return entry;
    }
    function changedKeys(entry) { return page.lookKeys.filter(function (key) { return entry[key]; }); }
    /** What can be changed of a node: {color: its key, paint: the colour drawn, text: it has words, entry, put(key, was, value, live)}. */
    function lookOf(node) {
      var drawn = getComputedStyle(node), entry = entryFor(node), isSvg = node.namespaceURI === SVG, text = !isSvg && !!norm(node.textContent);
      var color = isSvg ? kit.isClear(drawn.fill) && !kit.isClear(drawn.stroke) ? "svgstroke" : "svgfill" : text ? "ink" : node.tagName === "IMG" ? null : "fill";
      return {
        entry: entry, text: text, color: color, drawn: drawn, changed: changedKeys(entry),
        paint: color && { svgstroke: drawn.stroke, svgfill: drawn.fill, ink: drawn.color, fill: drawn.backgroundColor }[color],
        put: function (key, was, value, live) {
          var layers = JSON.parse(JSON.stringify(page.layers()));
          var at = layers.map(function (layer) { return layer && layer.id; }).indexOf(entry.id), layer = at >= 0 ? layers[at] : JSON.parse(JSON.stringify(entry));
          if (value == null) delete layer[key]; else layer[key] = { was: layer[key] ? layer[key].was : was, v: value };
          var left = changedKeys(layer).length > 0;
          if (at < 0 && left) layers.push(layer);
          else if (at >= 0) layers.splice.apply(layers, [at, 1].concat(left ? [layer] : []));
          page.saveLayers(layers, live);
        },
        reset: function () { page.saveLayers(page.layers().filter(function (layer) { return !layer || layer.id !== entry.id; })); }
      };
    }
    function putColor(value, live) {
      if (item) items.change(item, { color: window.kitColor.toHex(window.kitColor.parseColor(value)) }, live);
      if (!thing) return;
      var look = lookOf(thing);
      look.put(look.color, window.kitCard.hex(look.paint), value, live);
    }

    // ------------------------------------------------------------------ the box round the selection, the bar beside it
    // The bar's buttons stay the same ones: a popover opened from one keeps its place while the selection is drawn again.
    function tool(icon, label, run) {
      var button = h("button", { type: "button", "class": "kit-btn", title: label, "aria-label": label, html: kit.icon(icon) });
      button.addEventListener("click", function () { stopTyping(); run(button); });
      return button;
    }
    var colorSwatch = h("span", { "class": "dc-sw" });
    var colorTool = tool("palette", page.words.color, function (button) {
      var added = items.get(item);
      if (added) { card.colorPopover(button, { value: items.paintOf(added).toLowerCase(), paint: items.paintOf(added), write: putColor }); return; }
      if (!thing) return;
      var look = lookOf(thing), value = kit.isClear(look.paint) ? "" : window.kitCard.hex(look.paint);
      card.colorPopover(button, { value: value, paint: look.paint, write: putColor });
    });
    colorTool.replaceChildren(colorSwatch);
    var commentTool = tool("comment", T.commentThis, function () { if (item) page.commentOn(items.node(item), items.get(item).text, items.get(item)); else if (thing) page.commentOn(thing, isLine(thing) ? lineText(thing) : ""); });
    commentTool.hidden = !(window.hermes && window.hermes.comment);
    var askTool = tool("sparkle", page.words.ask, function () { page.ask(); });
    askTool.hidden = !(window.hermes && window.hermes.send);
    tools.append(colorTool, commentTool, askTool, tool("sliders", T.props, function () { page.openCard(); }));

    /** Where an item is in the window: a line's node covers the whole picture. */
    function itemRect(added, node) {
      if (!items.isLine(added)) return node.getBoundingClientRect();
      var f = page.frame.getBoundingClientRect(), b = items.boxOf(added), left = f.left + f.width * b.x / 100, top = f.top + f.height * b.y / 100, width = f.width * b.w / 100, height = f.height * b.h / 100;
      return { left: left, top: top, width: width, height: height, right: left + width, bottom: top + height };
    }
    function draw() {
      var shown = !page.playing() && !page.building();
      var added = items.get(item), node = added && items.node(item), chosen = thing || (node && !node.hidden ? node : null);
      var around = shown && !(typing && !typing.field) ? pointed || chosen : null;
      if (around && (around.hidden || !around.getClientRects().length)) around = null; // gone, or of a scene not on show
      box.hidden = !around;
      if (around) {
        var v = view.getBoundingClientRect(), r = around === node ? itemRect(added, node) : around.getBoundingClientRect(), line = around === node && items.isLine(added);
        box.className = "mo-sel" + (around === node && !added.locked ? line ? " is-line" : " is-sized" : "");
        box.style.setProperty("--from-x", added && added.w < 0 ? "100%" : "0%"); box.style.setProperty("--from-y", added && added.h < 0 ? "100%" : "0%");
        box.style.setProperty("--to-x", added && added.w < 0 ? "0%" : "100%"); box.style.setProperty("--to-y", added && added.h < 0 ? "0%" : "100%");
        box.style.left = r.left - v.left - 3 + "px"; box.style.top = r.top - v.top - 3 + "px";
        box.style.width = r.width + 6 + "px"; box.style.height = r.height + 6 + "px";
      }
      tools.hidden = !(page.canEdit() && shown && chosen && chosen.isConnected && (!pointed || pointed === chosen) && !items.dragging());
      if (tools.hidden) return;
      var look = added ? { color: !added.locked && !items.isMedia(added), paint: items.paintOf(added) } : page.custom() ? {} : lookOf(thing);
      colorTool.hidden = !look.color;
      colorSwatch.classList.toggle("is-none", !!look.color && kit.isClear(look.paint));
      colorSwatch.style.background = look.color && !kit.isClear(look.paint) ? look.paint : "";
      var room = view.getBoundingClientRect(), at = window.designLogic.placeBy(added ? itemRect(added, node) : thing.getBoundingClientRect(), tools.offsetWidth, tools.offsetHeight, room);
      tools.style.left = at.x + "px"; tools.style.top = at.y + "px";
    }

    return {
      thing: function () { return thing; }, scene: function () { return scene; },
      item: function () { return item; }, selectThing: selectThing, selectScene: selectScene, selectItem: selectItem, typeItem: typeItem, lookOf: lookOf, putColor: putColor, draw: draw, follow: follow, remember: remember, recall: recall,
      typing: function () { return typing; }, startTyping: startTyping, typed: typed, stopTyping: stopTyping,
      /** The line whose field has the keyboard is outlined on the picture; null: none. */
      point: function (line) { pointed = line; draw(); },
      /** Escape: out of the words, then of the selection. -> whether there was one of them to leave. */
      escape: function () {
        if (typing) stopTyping(); else if (thing || scene || item) selectThing(null); else return false;
        return true;
      }
    };
  };
})();
