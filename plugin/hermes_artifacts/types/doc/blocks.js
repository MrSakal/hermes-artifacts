/* Whole blocks in the doc: several picked and moved, copied or deleted together, a heading's section folded for the
 * reader, a toggle opened and closed, a picture's size.
 * What is folded or open is the reader's own view, kept while the page is open, never stored.
 *
 * window.docBlocks(doc) -> the functions listed at the end. `doc` is what doc.js lends. */
(function () {
  "use strict";
  var PICTURE = /^(\[)?!\[([^\]]*)\]\(\s*<?([^\s)>]+)>?(?:\s+"([^"]*)")?\s*\)(?:\]\{([^}]*)\})?$/;

  /** A picture block's parts: {alt, src, caption, width: percent or 0, align: "", "center" or "right"}; null: no picture. */
  function readPicture(text) {
    var m = PICTURE.exec(String(text || "").trim());
    if (!m || !!m[1] !== (m[5] !== undefined)) return null;
    return { alt: m[2], src: m[3], caption: m[4] || "", width: +(/\.w-(\d{1,3})\b/.exec(m[5] || "") || [0, 0])[1], align: (/\.(center|right)\b/.exec(m[5] || "") || [0, ""])[1] };
  }
  function writePicture(p) {
    function plain(words) { return words.replace(/\s+/g, " ").trim(); }
    var picture = "![" + plain(p.alt).replace(/\[/g, "(").replace(/\]/g, ")") + "](" + p.src + (p.caption ? ' "' + plain(p.caption).replace(/"/g, "'") + '"' : "") + ")";
    var marks = [p.width && p.width < 100 ? ".w-" + p.width : "", p.align ? "." + p.align : ""].filter(Boolean).join(" ");
    return marks ? "[" + picture + "]{" + marks + "}" : picture;
  }

  window.docBlocks = function (doc) {
    var T = doc.T, h = doc.h, page = doc.page, E = window.docEdit;
    function elOf(node) { node = node && (node.nodeType === 1 ? node : node.parentNode); return node && node.closest ? node.closest(".doc-blk[data-block]") : null; }
    function idOf(el) { return el.getAttribute("data-block"); }
    function hidden(id) { var el = doc.blockEl(id); return !el || el.classList.contains("is-away"); }

    // ---------------------------------------------------------------- blocks picked as a whole
    var pick = null; // {from, to}: ids of the first picked and the last reached
    function picked() {
      var list = doc.blocks(), a = pick ? doc.indexOf(pick.from) : -1, z = pick ? doc.indexOf(pick.to) : -1;
      return a < 0 || z < 0 ? [] : list.slice(Math.min(a, z), Math.max(a, z) + 1).map(function (b) { return b.id; });
    }
    function markPicked() {
      var ids = picked();
      page.querySelectorAll(".is-picked").forEach(function (el) { if (ids.indexOf(idOf(el)) < 0) el.classList.remove("is-picked"); });
      ids.forEach(function (id) { var el = doc.blockEl(id); if (el) el.classList.add("is-picked"); });
    }
    function setPick(from, to) {
      if (!pick) {
        doc.commit();
        page.classList.add("kit-surface"); // no ring: the picked blocks show where the keys go
        page.setAttribute("tabindex", "-1"); // the keys go to the page while no block has the caret
        page.focus({ preventScroll: true });
        page.classList.add("is-picking");
      }
      window.getSelection().removeAllRanges();
      pick = { from: from, to: to || from };
      markPicked();
      var el = doc.blockEl(pick.to), r = el && el.getBoundingClientRect();
      if (r && (r.bottom < 60 || r.top > innerHeight - 40)) el.scrollIntoView({ block: "nearest" });
    }
    function clearPick() { if (!pick) return; pick = null; page.classList.remove("is-picking"); markPicked(); }
    /** The block one step from `id`, past the folded ones. */
    function neighbour(id, step) {
      var list = doc.blocks(), i = doc.indexOf(id) + step;
      while (list[i] && hidden(list[i].id)) i += step;
      return list[i] && list[i].id;
    }
    /** The caret into a block, or the block picked when it holds no words (a picture, a chart, a rule). */
    function enter(id, atEnd) {
      if (doc.takesCaret(id)) { clearPick(); doc.focusBlock(id, atEnd); } else { clearPick(); setPick(id); }
    }
    function pickAll() { var list = doc.blocks(); setPick(list[0].id, list[list.length - 1].id); }
    function movePicked(up) {
      var ids = picked(), list = doc.blocks(), first = doc.indexOf(ids[0]), last = doc.indexOf(ids[ids.length - 1]);
      if (up ? first < 1 : last >= list.length - 1) return;
      doc.moveBlocks(ids, up ? (first > 1 ? list[first - 2].id : null) : list[last + 1].id);
      markPicked();
    }
    function removePicked() {
      var ids = picked(), before = neighbour(ids[0], -1) || neighbour(ids[ids.length - 1], 1);
      clearPick();
      doc.removeBlocks(ids);
      if (before && doc.indexOf(before) >= 0) enter(before, true);
    }
    document.addEventListener("keydown", function (e) {
      if (!pick || doc.menuOpen() || (e.target.closest && e.target.closest("input, textarea, .doc-dlg"))) return;
      var ids = picked(), command = e.ctrlKey || e.metaKey, step = { ArrowUp: -1, ArrowDown: 1 }[e.key];
      if (!ids.length) { clearPick(); return; }
      if (command && !(step && e.shiftKey) && !/^a$/i.test(e.key)) return; // copy, undo and the page's own keys
      if (/^(Shift|Control|Alt|Meta)$/.test(e.key)) return;
      var from = pick.from, to = pick.to, next;
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.key === "Escape") { clearPick(); if (doc.takesCaret(to)) doc.focusBlock(to, true); }
      else if (command && step) movePicked(step < 0);
      else if (command) pickAll();
      else if (e.key === "Delete" || e.key === "Backspace") removePicked();
      else if (step && e.shiftKey) { next = neighbour(to, step); if (next) setPick(from, next); }
      else if (step) { next = neighbour(step < 0 ? ids[0] : ids[ids.length - 1], step); if (next) enter(next, step < 0); }
      else if ((e.key === "F10" && e.shiftKey) || e.key === "ContextMenu") { var r = doc.blockEl(ids[0]).getBoundingClientRect(); doc.blockMenu(ids[0], r.left, r.top + 28); }
      else if (e.key === "Enter") { if (doc.takesCaret(ids[0])) enter(ids[0], true); else { clearPick(); doc.insertAfter(ids[ids.length - 1]); } }
    }, true);
    function copyPicked(e) {
      if (!pick || (e.target.closest && e.target.closest("input, textarea"))) return;
      var ids = picked(), text = ids.map(doc.textOf).join("\n\n");
      if (!ids.length) return;
      e.preventDefault();
      e.clipboardData.setData("text/plain", text);
      e.clipboardData.setData("application/x-hermes-doc", text);
      e.clipboardData.setData("text/html", doc.html(text));
      if (e.type === "cut") removePicked();
    }
    document.addEventListener("copy", copyPicked);
    document.addEventListener("cut", copyPicked);
    // A press in one block drawn over others picks them all; Shift and a click picks up to there.
    var pressed = null;
    document.addEventListener("mousedown", function (e) {
      if (e.button || (e.target.closest && e.target.closest(".doc-rmenu, .kit-menu, .doc-gutter, .doc-selbar, .doc-dlg, .doc-tui"))) return;
      var el = page.contains(e.target) ? elOf(e.target) : null, from = pick ? pick.from : doc.focusedId();
      if (el && e.shiftKey && from && from !== idOf(el)) { e.preventDefault(); setPick(from, idOf(el)); return; }
      clearPick();
      pressed = el && doc.canEdit() && !e.target.closest("button, input, textarea, select, .chip") ? idOf(el) : null;
      if (pressed && e.target.tagName === "IMG" && !doc.takesCaret(pressed)) { e.preventDefault(); setPick(pressed); }
    });
    document.addEventListener("mouseup", function () { pressed = null; });
    page.addEventListener("mousemove", function (e) {
      var el = pressed && (e.buttons & 1) && elOf(e.target);
      if (!el || (idOf(el) === pressed && !pick) || (pick && pick.to === idOf(el))) return;
      e.preventDefault();
      setPick(pressed, idOf(el));
    });
    document.addEventListener("selectstart", function (e) { if (pressed && pick) e.preventDefault(); });
    /** Keys in a block that reach past it. True when done. */
    function key(e, el) {
      var step = { ArrowUp: -1, ArrowDown: 1 }[e.key], sel = window.getSelection(), command = e.ctrlKey || e.metaKey;
      if (command && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "a") {
        if (String(sel).replace(/\s/g, "").length < el.innerText.replace(/\s/g, "").length) return false; // first the block's own words
        e.preventDefault(); pickAll(); return true;
      }
      if (step && e.shiftKey && !command && !e.altKey && sel.focusNode && el.contains(sel.focusNode)) {
        var rest = document.createRange(); rest.selectNodeContents(el);
        if (step > 0) rest.setStart(sel.focusNode, sel.focusOffset); else rest.setEnd(sel.focusNode, sel.focusOffset);
        var next = !rest.toString().trim() && neighbour(idOf(el), step);
        if (!next) return false;
        e.preventDefault(); setPick(idOf(el), next); return true;
      }
      return false;
    }

    // ---------------------------------------------------------------- a heading's section, folded
    var folded = new Set(), wasFolded = false;
    function levelOf(el) { var m = /^H([1-6])$/.exec((el.firstElementChild || {}).tagName || ""); return m ? +m[1] : 0; }
    /** Hides what stands under a folded heading, up to the next one of its level; run after each drawing. */
    function applyFolds() {
      if (pick) markPicked();
      if (!folded.size && !wasFolded) return;
      wasFolded = folded.size > 0;
      var under = 0;
      Array.prototype.forEach.call(page.children, function (el) {
        var level = levelOf(el), id = el.getAttribute("data-block");
        if (level && under && level <= under) under = 0;
        el.classList.toggle("is-away", under > 0);
        var on = !under && level > 0 && folded.has(id), more = el.querySelector(":scope > .doc-fold-more");
        el.classList.toggle("is-folded", on);
        if (on && !more) el.appendChild(h("button", { type: "button", "class": "doc-fold-more", "data-ui": "", contenteditable: "false", title: T.unfold, "aria-label": T.unfold, "aria-expanded": "false", onclick: function () { fold(id); } }));
        else if (!on && more) more.remove();
        if (on) under = level;
      });
    }
    function fold(id) { if (!folded.delete(id)) folded.add(id); applyFolds(); }
    /** Opens what hides `node`: its folded heading, its closed toggle. */
    function reveal(node) {
      for (var toggle = node.parentElement && node.parentElement.closest(".toggle"); toggle; toggle = toggle.parentElement.closest(".toggle")) openToggle(toggle, true);
      var el = elOf(node);
      for (var at = el; at && el.classList.contains("is-away"); at = at.previousElementSibling) if (at.classList.contains("is-folded")) fold(idOf(at));
    }

    // ---------------------------------------------------------------- toggles
    function openToggle(toggle, on) {
      toggle.classList.toggle("is-open", on);
      var chevron = toggle.querySelector(":scope > .toggle-chev");
      if (chevron) chevron.setAttribute("aria-expanded", String(on));
    }
    function togglesOf(el) { return Array.prototype.slice.call(el.querySelectorAll(".toggle")); }
    /** A block is drawn again: its toggles stay as the reader left them. Call it before; the answer puts them back after. */
    function keepToggles(el) {
      var were = togglesOf(el).map(function (t) { return t.classList.contains("is-open"); });
      return function () { togglesOf(el).forEach(function (t, i) { openToggle(t, i < were.length ? were[i] : t.getAttribute("data-toggle") === "+"); }); };
    }
    page.addEventListener("mousedown", function (e) { if (e.target.closest(".toggle-chev")) e.preventDefault(); });
    page.addEventListener("click", function (e) {
      var chevron = e.target.closest(".toggle-chev");
      if (chevron) { openToggle(chevron.parentNode, !chevron.parentNode.classList.contains("is-open")); return; }
      var toggle = e.target;
      if (!toggle.matches(".toggle.is-open") || !toggle.isContentEditable || toggle.lastElementChild !== toggle.querySelector(":scope > .toggle-title")) return;
      var line = h("p", { html: "<br>" }); toggle.appendChild(line); E.placeCaret(line, false); // "Empty toggle. Click to add something."
    });

    // ---------------------------------------------------------------- a picture's size: a grip on its right edge
    var size = h("div", { "class": "doc-tui doc-pic-size", "data-comment-hide": "", hidden: true, title: T.picWidth });
    document.body.appendChild(size);
    var sized = null; // the picture the grip belongs to
    function hideSize() { size.hidden = true; watch.disconnect(); }
    // the page laid out anew: the grip goes with its picture, and away when that is gone
    var watch = new ResizeObserver(function () { if (size.hidden) return; if (sized.isConnected) placeSize(); else hideSize(); });
    function placeSize() { var r = sized.getBoundingClientRect(); size.hidden = false; size.style.left = r.right - 12 + "px"; size.style.top = r.top + r.height / 2 - 20 + "px"; }
    function hover(e, el) {
      if (e.buttons & 1) return;
      var image = el && el.isContentEditable && readPicture(doc.textOf(idOf(el))) && el.querySelector("img, video");
      if (image) { sized = image; placeSize(); [image, page, page.parentElement].forEach(function (one) { watch.observe(one); }); } else if (!size.contains(e.target)) hideSize();
    }
    size.addEventListener("pointerdown", function (e) {
      var image = sized, el = elOf(image), startX = e.clientX, start = image.getBoundingClientRect().width, room = image.parentElement.getBoundingClientRect().width, width = 0;
      e.preventDefault(); size.setPointerCapture(e.pointerId);
      var both = image.closest(".pic-center") ? 2 : 1; // a centred picture grows on both sides
      function move(ev) { width = Math.round(Math.max(10, Math.min(100, (start + (ev.clientX - startX) * both) / room * 100))); image.style.width = width + "%"; placeSize(); }
      function up() {
        size.removeEventListener("pointermove", move); size.removeEventListener("pointerup", up); size.removeEventListener("pointercancel", up);
        hideSize();
        if (width) setPicture(idOf(el), { width: width });
      }
      size.addEventListener("pointermove", move); size.addEventListener("pointerup", up); size.addEventListener("pointercancel", up);
    });
    function setPicture(id, change) { doc.rewrite(id, writePicture(Object.assign(readPicture(doc.textOf(id)), change))); }
    /** The handle menu's entries for a picture; none for another block. */
    function pictureItems(id) {
      var picture = readPicture(doc.textOf(id));
      if (!picture) return [];
      function choice(label, icon, change) {
        var name = Object.keys(change)[0];
        return { icon: icon, label: label, active: (picture[name] || (name === "width" ? 100 : "")) === (change[name] || (name === "width" ? 100 : "")), onClick: function () { setPicture(id, change); } };
      }
      return [
        { icon: "alignL", label: T.align, sub: [choice(T.alignL, "alignL", { align: "" }), choice(T.alignC, "alignC", { align: "center" }), choice(T.alignR, "alignR", { align: "right" })] },
        { icon: "width", label: T.picWidth, sub: [25, 50, 75, 100].map(function (percent) { return choice(percent + "%", null, { width: percent }); }) },
        { icon: "text", label: T.altText, onClick: function () { doc.ask(T.altAsk, picture.alt).then(function (words) { if (words != null) setPicture(id, { alt: words }); }); } },
        { icon: "quote", label: T.caption, onClick: function () { doc.ask(T.captionAsk, picture.caption, null, picture.caption ? T.captionNone : null).then(function (words) { if (words != null) setPicture(id, { caption: words === "other" ? "" : words }); }); } }];
    }

    return { picked: picked, setPick: setPick, clearPick: clearPick, enter: enter, neighbour: neighbour, key: key, fold: fold, isFolded: function (id) { return folded.has(id); }, levelOf: levelOf,
      applyFolds: applyFolds, reveal: reveal, keepToggles: keepToggles, openToggle: openToggle, hover: hover, hideSize: hideSize, pictureItems: pictureItems };
  };
  window.docBlocks.readPicture = readPicture;
  window.docBlocks.writePicture = writePicture;
})();
