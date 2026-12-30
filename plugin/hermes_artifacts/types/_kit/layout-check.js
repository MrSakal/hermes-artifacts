/* What is wrong with a drawn layout, for Hermes: words over other words, words cut by their box or by the edge, parts
 * off the page. Only words are looked at (and pictures wholly off it): shapes and pictures reach over an edge, and
 * words lie on pictures, on purpose. Measured once, on what is drawn; nothing is changed.
 *
 * layoutCheck(root, {box, limit}) -> up to limit (10) short lines. root: an artboard's body, a slide's canvas. box: what
 * shows it, {left, top, right, bottom} on screen (default: root's own). px in the lines are the page's own, whatever
 * the zoom. The page logs each once a version, console.error("Layout: " + the artboard's or slide's name + ": " + line):
 * diagnostics.py keeps those apart from the errors, and ha_check returns them (page.layout). */
(function () {
  "use strict";
  var SIDES = ["left", "top", "right", "bottom"];
  var LEAST_CUT = 4;        // px: less is rounding or a glyph's overhang
  var LEAST_SEEN = 0.35;    // fainter words are a watermark, there to be written over
  var LEAST_OVERLAP = 0.35; // of the lower line: tight headings share some of their leading

  function layoutCheck(root, options) {
    var box = options && options.box || root.getBoundingClientRect(), limit = options && options.limit || 10;
    var scale = root.offsetWidth ? root.getBoundingClientRect().width / root.offsetWidth || 1 : 1;
    var known = new Map(), blocks = readBlocks(root, box, known);
    return cuts(blocks, box, scale).concat(overlaps(blocks, root, known)).slice(0, limit);
  }

  /** The elements with words of their own that a person sees: {el, look, lines: [rects], area: the box round them};
   *  a picture is one with picture: true. */
  function readBlocks(root, box, known) {
    var blocks = [], range = document.createRange();
    root.querySelectorAll("*").forEach(function (el) {
      var picture = el.localName === "img", words = picture ? [] : ownWords(el);
      if ((!picture && !words.length) || /^(script|style|title|option)$/.test(el.localName)) return;
      var look = lookOf(el, root, known);
      if (!look.seen || look.moving) return;
      var lines = [];
      if (picture) lines = [el.getBoundingClientRect()];
      else words.forEach(function (node) { range.selectNodeContents(node); lines.push.apply(lines, range.getClientRects()); });
      lines = lines.filter(function (line) { return line.width > 1 && line.height > 1; });
      if (lines.length) blocks.push({ el: el, look: look, lines: lines, area: around(lines), picture: picture });
    });
    return blocks;
  }
  function ownWords(el) {
    return Array.prototype.filter.call(el.childNodes, function (node) { return node.nodeType === 3 && node.data.trim(); });
  }
  function around(rects) {
    return rects.reduce(function (all, r) {
      return { left: Math.min(all.left, r.left), top: Math.min(all.top, r.top), right: Math.max(all.right, r.right), bottom: Math.max(all.bottom, r.bottom) };
    }, { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity });
  }

  /** What an element's styles and those above it mean for its words: seen (not hidden or faint), turned, moving (an
   *  animation), clip (the element that cuts it), clipPlaced (the one that cuts an absolute child), scrolls. */
  function lookOf(el, root, known) {
    var had = known.get(el);
    if (had) return had;
    var top = el === root || !el.parentElement, above = top ? { opacity: 1 } : lookOf(el.parentElement, root, known), style = getComputedStyle(el);
    var absolute = style.position === "absolute", fixed = style.position === "fixed";
    var look = {
      opacity: above.opacity * style.opacity,
      turned: above.turned || /^matrix3d|^matrix\((?!-?[\d.e-]+, 0, 0,)/.test(style.transform) || (style.rotate && style.rotate !== "none"),
      moving: above.moving || style.animationName !== "none",
      clip: fixed ? null : absolute ? above.clipPlaced : above.clip,
      clipPlaced: fixed ? null : above.clipPlaced,
      scrolls: !fixed && above.scrolls,
      paints: style.backgroundImage !== "none" || alpha(style.backgroundColor) > 0.5
    };
    if (!top && style.overflowX !== "visible") {
      if (/auto|scroll/.test(style.overflowX + style.overflowY)) look.scrolls = true;
      look.clip = el;
      if (style.position !== "static") look.clipPlaced = el;
    }
    look.shortened = above.shortened || style.textOverflow === "ellipsis" || (style.webkitLineClamp && style.webkitLineClamp !== "none");
    look.seen = style.visibility === "visible" && look.opacity * alpha(style.color) >= LEAST_SEEN;
    known.set(el, look);
    return look;
  }
  function alpha(color) {
    var m = /^rgba?\([^)]*?[,/]\s*([\d.]+)\)$/.exec(color), parts = color.split(/[,/]/).length;
    return m && (parts === 4 || color.indexOf("/") > 0) ? +m[1] : 1;
  }

  /** Words that reach out of what shows them. One line for all that go over the same edge: the one farthest out. */
  function cuts(blocks, box, scale) {
    var worst = new Map(), clipBoxes = new Map();
    blocks.forEach(function (block) {
      var look = block.look, area = block.area, shows = box, clip = look.clip;
      if (look.scrolls || look.shortened) return;
      if (clip) {
        if (!clipBoxes.has(clip)) clipBoxes.set(clip, clip.getBoundingClientRect());
        var own = clipBoxes.get(clip);
        shows = { left: Math.max(box.left, own.left), top: Math.max(box.top, own.top), right: Math.min(box.right, own.right), bottom: Math.min(box.bottom, own.bottom) };
      }
      var offPage = area.right <= box.left || area.left >= box.right || area.bottom <= box.top || area.top >= box.bottom;
      var outOfClip = area.right <= shows.left || area.left >= shows.right || area.bottom <= shows.top || area.top >= shows.bottom;
      if (block.picture ? !offPage : outOfClip && !offPage) return; // a picture's bleed; a carousel's other slides
      var side = null, by = 0;
      SIDES.forEach(function (name, i) {
        var over = i < 2 ? shows[name] - area[name] : area[name] - shows[name];
        if (over > by) { by = over; side = name; }
      });
      var line = block.lines[0].height;
      if (by < LEAST_CUT * scale || ((side === "top" || side === "bottom") && by < line * 0.3)) return;
      var key = side + (offPage ? "off" : ""), group = worst.get(clip) || {};
      worst.set(clip, group);
      if (!group[key]) group[key] = { count: 0, by: 0, off: offPage, side: side };
      group[key].count++;
      if (by > group[key].by) { group[key].by = by; group[key].el = block.el; }
    });
    var out = [];
    worst.forEach(function (group) {
      Object.keys(group).forEach(function (key) {
        var fault = group[key];
        out.push(nameOf(fault.el) + (fault.off ? " is off the page, past its " : " is cut at the ") + fault.side + " (" + Math.round(fault.by / scale) + " px)" +
          (fault.count > 1 ? ", and " + (fault.count - 1) + " more" : ""));
      });
    });
    return out;
  }

  /** Two texts written over each other. Not words on a card that lies over other words (it paints a ground of its own). */
  function overlaps(blocks, root, known) {
    var lines = [], out = [], told = new Map();
    blocks.forEach(function (block) {
      if (!block.picture && !block.look.turned) block.lines.forEach(function (rect) { lines.push({ rect: rect, block: block }); });
    });
    lines.sort(function (a, b) { return a.rect.top - b.rect.top; });
    for (var i = 0; i < lines.length; i++) {
      var upper = lines[i].rect;
      for (var j = i + 1; j < lines.length && lines[j].rect.top < upper.bottom; j++) {
        var one = lines[i].block, two = lines[j].block, lower = lines[j].rect;
        var wide = Math.min(upper.right, lower.right) - Math.max(upper.left, lower.left), high = Math.min(upper.bottom, lower.bottom) - lower.top;
        if (wide < LEAST_CUT || high < LEAST_OVERLAP * Math.min(upper.height, lower.height)) continue;
        if (one.el.contains(two.el) || two.el.contains(one.el) || (told.get(one.el) || []).indexOf(two.el) >= 0) continue;
        if (clippedAway(one, upper, lower) || clippedAway(two, upper, lower)) continue;
        if (coveredByCard(one.el, two.el, Math.max(upper.left, lower.left) + wide / 2, lower.top + high / 2, known)) continue;
        told.set(one.el, (told.get(one.el) || []).concat(two.el));
        out.push(nameOf(one.el) + " and " + nameOf(two.el) + " overlap");
      }
    }
    return out;
  }
  /** Whether the place where the two lines meet is outside the box that cuts the block: nothing is seen there. */
  function clippedAway(block, upper, lower) {
    if (!block.look.clip) return false;
    var clip = block.look.clip.getBoundingClientRect();
    return Math.min(upper.right, lower.right) <= clip.left || Math.max(upper.left, lower.left) >= clip.right || Math.min(upper.bottom, lower.bottom) <= clip.top || lower.top >= clip.bottom;
  }
  function coveredByCard(one, two, x, y, known) {
    var hit = document.elementFromPoint(x, y);
    if (!hit) return false;
    var onTop = one.contains(hit) ? one : two.contains(hit) ? two : null, under = onTop === one ? two : one;
    if (!onTop) return !(hit.contains(one) && hit.contains(two)); // a third part lies over both: neither is seen there
    for (var el = onTop; el && !el.contains(under); el = el.parentElement) if ((known.get(el) || {}).paints) return true;
    return false;
  }

  function nameOf(el) {
    var words = (el.localName === "img" ? el.getAttribute("alt") || "" : el.textContent).replace(/\s+/g, " ").trim();
    return el.localName + (words ? ' "' + (words.length > 32 ? words.slice(0, 31) + "…" : words) + '"' : "");
  }

  window.layoutCheck = layoutCheck;
})();
