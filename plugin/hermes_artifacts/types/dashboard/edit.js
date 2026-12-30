/* hermes-artifacts Dashboard: Edit mode.
 *
 * The dashboard's own words are typed over in place, and its tiles (the layout's blocks, or an index.html's cards) are
 * selected, moved, copied and deleted; a layout gets new ones too. What the data writes (a figure, a chart, a table's
 * rows, a data-draw) is not text: it is selected as a tile, changed in Properties or by Hermes.
 *
 * window.dashEditor(page) -> the editor. page (dashboard.js): { T, words (card.js's), root, tools (the selection's bar),
 *   card (card.js's parts), opened (a selector of what a control opens), canEdit(), spec(), commit("spec" or "page", name)
 *   (one undo step; the same name goes on in it), step(back), remount(), blockChanged(index), drawNow(), sources(), openSource(id),
 *   showSource(id) (in Sources, when it is open), inSources(), dropFilter(filter), undoToast(words), roomRight() (where the
 *   page ends), drawn() (the mode or the selection changed), told() (an edit opened or ended), trying() (a field's value is
 *   tried out: nothing but the settings may change), tryWords(typing, value) (the words it would leave) }. */
(function () {
  "use strict";
  var kit = window.kit, h = kit.h, LOGIC = window.dashLogic;
  var CARD = ".card, .c-card, .kpi, .tile, section, article, [data-card]";
  var SKIP = "script, style, template, svg, select, option, textarea, input, button, canvas, iframe, noscript";
  var INLINE = /^(B|STRONG|I|EM|U|S|BR|SMALL|SUB|SUP|MARK|CODE|A|SPAN|ABBR|TIME)$/;

  // ------------------------------------------------------------------ an index.html's own words and cards
  function hasOwnWords(el) {
    if (el.closest(SKIP)) return false;
    var has = false;
    for (var n = el.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 3 && n.nodeValue.trim()) has = true;
      else if (n.nodeType === 1 && (!INLINE.test(n.tagName) || n.matches("[data-source], [data-draw]") || n.querySelector("[data-source], [data-draw]"))) return false;
    }
    return has;
  }
  function byData(el) { return !!el.closest("[data-draw], table[data-source]") || el.hasAttribute("data-source"); }
  /** Marks what can be edited of an index.html (dashboard.js gives each element its place in the file, __source): the words
   *  the file holds as they show (a script did not write them), and the cards. */
  function markPage(root) {
    var cards = 0;
    root.querySelectorAll('[data-dash-words="page"]').forEach(function (el) { el.removeAttribute("data-dash-field"); el.removeAttribute("data-dash-words"); });
    root.querySelectorAll("*").forEach(function (el) {
      if (!el.__source) return;
      if (el.matches(CARD) && !el.closest("[data-draw]")) el.setAttribute("data-dash-tile", "h" + cards++);
      if (!hasOwnWords(el) || byData(el) || el.parentElement.closest("[data-dash-field]") || el.textContent !== el.__source.textContent) return;
      el.setAttribute("data-dash-field", "page"); el.setAttribute("data-dash-words", "page");
    });
  }
  /** Typed words as the file keeps them: inline marks with their own attributes, and nothing else. */
  function inlineOnly(from) {
    var out = document.createElement("div");
    (function copy(node, into) {
      node.childNodes.forEach(function (n) {
        if (n.nodeType === 3) { into.appendChild(document.createTextNode(n.nodeValue)); return; }
        if (n.nodeType !== 1 || n.matches(SKIP)) return;
        if (!INLINE.test(n.tagName)) { copy(n, into); return; }
        var kept = document.createElement(n.tagName);
        Array.prototype.forEach.call(n.attributes, function (a) {
          if (!/^(data-dash-|contenteditable$)/.test(a.name) && !kit.unsafeAttribute(n, a.name, a.value)) kept.setAttribute(a.name, a.value);
        });
        copy(n, kept);
        into.appendChild(kept);
      });
    })(from, out);
    return out.innerHTML;
  }

  // ------------------------------------------------------------------ a layout's words, shown to be typed over and read back
  /** Runs drawn into el; a figure or a filter's value stands in the text as one piece, not typed into. */
  function showRuns(el, runs, values) {
    runs.forEach(function (run) {
      var node = run.token ? h("span", { contenteditable: "false", "data-dash-token": run.token, text: values.shift() }) : document.createTextNode(run.text.replace(/\n/g, " "));
      if (run.italic) node = h("em", {}, [node]);
      if (run.bold) node = h("strong", {}, [node]);
      if (run.href) node = h("a", { href: run.href }, [node]);
      el.appendChild(node);
    });
  }
  function readTyped(nodes) {
    var runs = [];
    (function read(list, look) {
      Array.prototype.forEach.call(list, function (n) {
        if (n.nodeType === 3) { runs.push(Object.assign({ text: n.nodeValue }, look)); return; }
        if (n.nodeType !== 1) return;
        if (n.hasAttribute("data-dash-token")) { runs.push(Object.assign({ token: n.getAttribute("data-dash-token") }, look)); return; }
        var more = Object.assign({}, look);
        if (/^(B|STRONG)$/.test(n.tagName)) more.bold = true;
        if (/^(I|EM)$/.test(n.tagName)) more.italic = true;
        if (n.tagName === "A" && n.getAttribute("href")) more.href = n.getAttribute("href");
        read(n.childNodes, more);
      });
    })(nodes, {});
    return runs;
  }
  /** The paragraphs of a text being typed: its blocks, and words left outside of one. */
  function paragraphsOf(el) {
    var all = [], loose = null;
    el.childNodes.forEach(function (n) {
      if (n.nodeType === 1 && /^(P|DIV)$/.test(n.tagName)) { all.push(n.childNodes); loose = null; return; }
      if (!loose) all.push(loose = []);
      loose.push(n);
    });
    return all;
  }

  window.dashEditor = function (page) {
    var T = page.T, WORDS = page.words, root = page.root, tools = page.tools, card = page.card;
    var on = false;       // Edit mode
    var chosen = null;    // the selected tile's mark (data-dash-tile): a block's path in the layout, "h<n>" for a page's card
    var typing = null;    // the words being typed over: {el, holds, read(), write(value), stored, name, settle()}
    var picked = null;    // the range picked in them, kept while a popover has the focus
    var byKeys = false;   // the selection is moved by the keyboard: the selected tile keeps the focus
    var lastPlace = 0;    // the selected tile's place among all, where Tab goes on once it is deleted

    function commenting() { return document.documentElement.hasAttribute("data-commenting"); }
    function tileAt(mark) { return mark == null ? null : root.querySelector('[data-dash-tile="' + mark + '"]'); }
    function tileOf(el) { return el && el.closest && root.contains(el) ? el.closest("[data-dash-tile]") : null; }
    function isBlock(mark) { return /^\d/.test(mark || ""); }
    function placeNow() { return isBlock(chosen) ? LOGIC.placeOf(page.spec().layout, chosen) : null; }
    function blockNow() { var place = placeNow(); return place && place.block; }
    function labelOf(el) {
      var head = el.querySelector(".c-h, h1, h2, h3, .c-label");
      return (el.getAttribute("data-comment-label") || (head || el).textContent).replace(/\s+/g, " ").trim().slice(0, 60);
    }
    function sourceOf(tile) {
      var block = blockNow(), mark = tile.matches("[data-source]") ? tile : tile.querySelector("[data-source]");
      return block && block.source || (mark && !(block && block.items) ? mark.getAttribute("data-source").split(/\s+/)[0] : null);
    }

    // ------------------------------------------------------------------ the mode and the selection
    function setMode(next) {
      if (next === on || (next && !page.canEdit())) return;
      on = next;
      if (on) markPage(root);
      else { stopTyping(); chosen = null; dropEmptyTexts(); }
      document.documentElement.toggleAttribute("data-dash-editing", on);
      window.getSelection().removeAllRanges();
      draw(); page.drawn();
    }
    /** A text left with no words is no tile: gone with the edit mode. */
    function dropEmptyTexts() {
      var layout = page.spec().layout, before = JSON.stringify(layout);
      (function clean(list) {
        for (var i = list.length - 1; i >= 0; i--) {
          if (list[i].type === "text" && !list[i].text) list.splice(i, 1);
          else if (list[i].type === "grid") clean(list[i].items || []);
        }
      })(layout || []);
      if (JSON.stringify(layout) === before) return;
      page.commit("spec"); page.remount();
    }
    function select(mark) {
      if (mark === chosen) return;
      chosen = mark;
      draw(); page.drawn();
    }
    /** The page was drawn again, or scrolled: the marks of the edit on it. */
    function draw() {
      root.querySelectorAll("[data-dash-on]").forEach(function (el) { el.removeAttribute("data-dash-on"); });
      var tile = on ? tileAt(chosen) : null;
      if (tile) tile.setAttribute("data-dash-on", ""); else chosen = null;
      if (tile) lastPlace = tilesNow().indexOf(tile);
      if (tile && byKeys && !typing && document.activeElement === document.body) focusTile(tile);
      drawTools();
    }
    function remounted() {
      if (typing) { typing = picked = null; page.told(); }
      if (on) markPage(root);
      draw();
    }

    // ------------------------------------------------------------------ the keyboard: Tab from tile to tile, Enter into one
    function tilesNow() { return Array.prototype.filter.call(root.querySelectorAll("[data-dash-tile]"), function (el) { return el.checkVisibility(); }); }
    function focusTile(tile) { tile.tabIndex = -1; tile.focus({ preventScroll: true }); tile.scrollIntoView({ block: "nearest" }); }
    function goTo(tile) { byKeys = true; stopTyping(); select(tile.getAttribute("data-dash-tile")); focusTile(tile); }
    /** Edit mode came on by the keyboard: at the first tile. */
    function enter() { var first = tilesNow()[0]; if (on && first) goTo(first); }
    /** The words of the selected tile, or where its figures come from. */
    function openTile(tile) {
      var el = Array.prototype.filter.call(tile.querySelectorAll("[data-dash-field]"), function (field) { return tileOf(field) === tile; })[0];
      if (tile.hasAttribute("data-dash-field")) el = tile;
      byKeys = true;
      if (el) { startTyping(el, "end"); drawTools(); } else if (sourceOf(tile)) page.openSource(sourceOf(tile));
    }
    /** A key of Edit mode. -> whether it was one. */
    function key(e) {
      var mod = e.ctrlKey || e.metaKey, tile = on ? tileAt(chosen) : null, name = String(e.key).toLowerCase();
      if (typing) {
        var linkButton = mod && !e.altKey && !e.shiftKey && name === "k" && tools.querySelector('[aria-label="' + WORDS.link + '"]');
        if (linkButton) linkButton.click();
        return !!linkButton;
      }
      if (!on || e.altKey || !(e.target === document.body || root.contains(e.target))) return false;
      if (name === "tab" && !mod) {
        var all = tilesNow(), next = tile ? all.indexOf(tile) + (e.shiftKey ? -1 : 1) : Math.max(0, Math.min(all.length - 1, lastPlace - (e.shiftKey ? 1 : 0)));
        if (all[next]) { goTo(all[next]); return true; }
        if (e.shiftKey) return false;
        select(null); page.leave();
        return true;
      }
      if (!tile) return false;
      if (name === "enter" && !mod) openTile(tile);
      else if ((name === "delete" || name === "backspace") && !mod) { byKeys = true; deleteTile(); }
      else if ((name === "contextmenu" || (name === "f10" && e.shiftKey)) ) gripButton.click();
      else if (mod && /^(d|arrowup|arrowdown)$/.test(name)) {
        var command = tileItems()[name === "arrowup" ? 0 : name === "arrowdown" ? 1 : 2];
        byKeys = true;
        if (!command.disabled) command.onClick();
      } else return false;
      return true;
    }
    // Whatever takes the focus inside the page while it is edited (Shift+Tab from the bar): the tile it lies in does.
    root.addEventListener("focusin", function (e) {
      var tile = on && !typing && tileOf(e.target);
      if (tile && tile !== e.target && !e.target.isContentEditable) goTo(tile);
    });

    // ------------------------------------------------------------------ words, typed over in place
    /** Where a block's words are kept: {at (its owner), key}. */
    function keptIn(block, field) {
      var steps = field.split("."), key = steps.pop();
      return { at: steps.reduce(function (o, step) { return o[step]; }, block), key: key };
    }
    function blockWords(el) {
      var mark = el.closest("[data-dash-tile]").getAttribute("data-dash-tile"), block = LOGIC.placeOf(page.spec().layout, mark).block;
      var kept = keptIn(block, el.getAttribute("data-dash-field")), holds = el.getAttribute("data-dash-words"), whole = kept.key === "text";
      var instead = kept.key === "label" ? kept.at.field || kept.at.param || "" : block.type === "header" && kept.key === "title" ? kit.content.title || "" : "";
      var value = kept.at[kept.key] || instead, marks = holds === "rich";
      function shown() {
        el.replaceChildren();
        if (holds === "plain") { el.textContent = value; return; }
        var values = window.dashFigures(value);
        (whole ? value.split(/\n{2,}/) : [value]).forEach(function (paragraph) {
          showRuns(whole ? el.appendChild(h("p")) : el, LOGIC.parseRuns(paragraph, marks), values);
        });
      }
      shown();
      return {
        el: el, holds: holds, whole: whole, kind: "spec", name: mark + " " + el.getAttribute("data-dash-field"),
        read: function (from) {
          if (holds === "plain") return from.textContent;
          if (!whole) return LOGIC.writeRuns(readTyped(from.childNodes), marks);
          return paragraphsOf(from).map(function (nodes) { return LOGIC.writeRuns(readTyped(nodes), marks); }).filter(function (text) { return text.trim(); }).join("\n\n");
        },
        write: function (text) { value = text || instead; if (text) kept.at[kept.key] = text; else delete kept.at[kept.key]; },
        settle: function () { if (holds === "plain") el.textContent = value; else if (!value) el.replaceChildren(); page.drawNow(); }
      };
    }
    function pageWords(el) {
      return { el: el, holds: "page", whole: /^(P|DIV|LI|TD|BLOCKQUOTE)$/.test(el.tagName), kind: "page", name: "words " + Array.prototype.indexOf.call(root.querySelectorAll("[data-dash-field]"), el),
        read: inlineOnly, source: el.__source, write: function (html) { el.__source.innerHTML = html; }, settle: function () {} };
    }
    /** at: "all" (its words picked), "end", a press's event where the browser puts no caret itself, or null: it does. */
    function startTyping(el, at) {
      stopTyping();
      typing = el.getAttribute("data-dash-words") === "page" ? pageWords(el) : blockWords(el);
      typing.stored = typing.read(el);
      picked = null;
      el.setAttribute("contenteditable", "true");
      el.setAttribute("spellcheck", "true");
      document.execCommand("defaultParagraphSeparator", false, "p");
      if (at) {
        el.focus({ preventScroll: true });
        var range = at.clientX != null && document.caretRangeFromPoint ? document.caretRangeFromPoint(at.clientX, at.clientY) : null;
        if (!range || !el.contains(range.startContainer)) { range = document.createRange(); range.selectNodeContents(el); if (at !== "all") range.collapse(false); }
        pickRange(range);
      }
      page.told();
    }
    function store() {
      var value = typing && typing.read(typing.el);
      if (!typing || value === typing.stored) return;
      typing.stored = value;
      typing.write(value);
      page.commit(typing.kind, typing.name);
      placeTools();
    }
    function stopTyping() {
      if (!typing) return;
      store();
      var ended = typing;
      typing = picked = null;
      ended.el.removeAttribute("contenteditable"); ended.el.removeAttribute("spellcheck");
      if (document.activeElement === ended.el) ended.el.blur();
      window.getSelection().removeAllRanges();
      ended.settle();
      drawTools(); page.told();
    }
    function pickRange(range) { var s = window.getSelection(); s.removeAllRanges(); s.addRange(range); }
    /** The words being typed in, by their place on the page: the same ones after it was drawn again (undo). */
    function typedPlace() { return typing ? Array.prototype.indexOf.call(root.querySelectorAll("[data-dash-field]"), typing.el) : -1; }
    function typeAgain(place) { var el = root.querySelectorAll("[data-dash-field]")[place]; if (place >= 0 && el) startTyping(el, "end"); drawTools(); }

    /** A mark on the words picked. */
    function mark(command, value) {
      if (!typing) return;
      if (!typing.el.contains(document.activeElement)) { typing.el.focus({ preventScroll: true }); if (picked) pickRange(picked); }
      document.execCommand("styleWithCSS", false, false);
      document.execCommand(command, false, value);
      store(); drawTools();
    }
    function linkNow() {
      var at = picked && picked.startContainer;
      return at ? (at.nodeType === 1 ? at : at.parentElement).closest("a[href]") : null;
    }
    /** The words as they would be stored with this address on the link `now`, or on the words picked (none: the word at
     *  the caret), worked out on a copy. */
    function wordsLinked(now, address) {
      var copy = typing.el.cloneNode(true);
      function twin(node) { return node === typing.el ? copy : twin(node.parentNode).childNodes[Array.prototype.indexOf.call(node.parentNode.childNodes, node)]; }
      if (now) { twin(now).setAttribute("href", address); return typing.read(copy); }
      if (!picked) return typing.read(copy);
      var range = document.createRange(), first = twin(picked.startContainer), last = twin(picked.endContainer), from = picked.startOffset, to = picked.endOffset;
      if (picked.collapsed && first.nodeType === 3) {
        from -= /\S*\s*$/.exec(first.data.slice(0, from))[0].length;
        to = from + /^\S*/.exec(first.data.slice(from))[0].length;
      }
      range.setStart(first, from); range.setEnd(last, to);
      var walk = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT), texts = [], text;
      while ((text = walk.nextNode())) if (range.intersectsNode(text)) texts.push([text, text === first ? from : 0, text === last ? to : text.length]);
      texts.forEach(function (part) {
        if (part[1] >= part[2]) return;
        range.setStart(part[0], part[1]); range.setEnd(part[0], part[2]);
        range.surroundContents(h("a", { href: address }));
      });
      return typing.read(copy);
    }
    function link(anchor) {
      var now = linkNow();
      card.linkPopover(anchor, now ? now.getAttribute("href") : "", function (address) {
        if (!typing) return;
        if (page.trying()) { page.tryWords(typing, wordsLinked(now, address)); return; }
        var range = picked;
        if (now) { range = document.createRange(); range.selectNodeContents(now); }
        typing.el.focus({ preventScroll: true });
        if (range) pickRange(range);
        if (!range || range.collapsed) { var s = window.getSelection(); s.modify("move", "backward", "word"); s.modify("extend", "forward", "word"); }
        picked = window.getSelection().getRangeAt(0).cloneRange();
        mark(address ? "createLink" : "unlink", address || undefined);
      });
    }
    /** Pasted or broken lines: a text's go to paragraphs, a page's paragraph gets line breaks, one line stays one. */
    function insertText(text) {
      var lines = typing.whole ? text.split(/\s*\n\s*/) : [text.replace(/\s*\n\s*/g, " ")];
      lines.forEach(function (line, i) {
        if (i) document.execCommand(typing.holds === "page" ? "insertLineBreak" : "insertParagraph");
        if (line) document.execCommand("insertText", false, line);
      });
    }
    root.addEventListener("paste", function (e) {
      if (!typing) return;
      e.preventDefault();
      insertText(e.clipboardData.getData("text/plain"));
    });
    root.addEventListener("beforeinput", function (e) {
      if (!typing) return;
      var what = e.inputType;
      if (what === "historyUndo" || what === "historyRedo") { e.preventDefault(); page.step(what === "historyUndo"); }
      else if (/^insert(Paragraph|LineBreak)$/.test(what)) {
        if (typing.whole && typing.holds !== "page" && what === "insertParagraph") return;
        e.preventDefault();
        if (!typing.whole) stopTyping();
        else document.execCommand(typing.holds === "page" ? "insertLineBreak" : "insertParagraph");
      } else if (what === "insertFromDrop" || (/^format/.test(what) && !(/^format(Bold|Italic)$/.test(what) && marked()))) e.preventDefault();
    });
    root.addEventListener("input", store);
    function marked() { return typing && (typing.holds === "rich" || typing.holds === "page"); }
    document.addEventListener("selectionchange", function () {
      var s = window.getSelection();
      if (typing && s.rangeCount && typing.el.contains(s.getRangeAt(0).commonAncestorContainer)) { picked = s.getRangeAt(0).cloneRange(); pressMarks(); }
      else if (!on && !tools.hidden && s.isCollapsed && !document.querySelector(page.opened)) drawTools();
    });
    // Words are typed over only while the keyboard is in them or in what works on them: gone anywhere else, the edit is
    // over; nowhere (the ground of a bar pressed, a popover closed), it comes back.
    function backToWords() {
      setTimeout(function () {
        var at = document.activeElement;
        if (!typing || document.querySelector(page.opened) || (at !== document.body && !tools.contains(at))) return;
        typing.el.focus({ preventScroll: true });
        if (picked) pickRange(picked);
      }, 0);
    }
    document.addEventListener("focusin", function (e) {
      if (!typing || typing.el.contains(e.target)) return;
      if (!tools.contains(e.target) && !e.target.closest(page.opened)) stopTyping();
      else if (!e.relatedTarget) backToWords();
    });
    document.addEventListener("focusout", function (e) { if (typing && !e.relatedTarget) backToWords(); });
    document.addEventListener("click", function (e) { if (typing && e.detail && e.target.closest(page.opened)) backToWords(); }, true);

    // ------------------------------------------------------------------ pointer: words are typed over, anything else is selected
    function press(e, touch) {
      var at = e.target, focused = document.activeElement;
      byKeys = false;
      if (typing && typing.el.contains(at)) return;
      if (focused && focused.matches("input, textarea, select")) { focused.blur(); touch = true; } // its change is written, which draws the page again: the browser puts no caret then
      if (!at.isConnected) at = document.elementFromPoint(e.clientX, e.clientY) || root;
      var tile = tileOf(at), el = at.closest("[data-dash-field]");
      // a paragraph or a mark that is pressed is drawn anew: the browser puts no caret there either
      if (el) startTyping(el, touch || at !== el ? e : null); else stopTyping();
      select(tile ? tile.getAttribute("data-dash-tile") : null);
      drawTools();
      if (tile && !typing) page.showSource(sourceOf(tile));
    }
    // A right click on a tile: its menu there. In the words being typed, the browser's own (spelling, paste).
    var menuPoint = document.body.appendChild(h("div", { "aria-hidden": "true" }));
    root.addEventListener("contextmenu", function (e) {
      var tile = on && !commenting() && tileOf(e.target);
      if (!tile || (typing && typing.el.contains(e.target))) return;
      e.preventDefault();
      if (document.querySelector(".kit-menu")) return; // the menu key opened it on its way here
      stopTyping();
      select(tile.getAttribute("data-dash-tile"));
      menuPoint.style.cssText = "position:fixed;width:0;height:0;left:" + e.clientX + "px;top:" + e.clientY + "px";
      kit.menu(menuPoint, tileItems());
    });
    root.addEventListener("pointerdown", function (e) { if (on && e.button === 0 && e.pointerType !== "touch" && !commenting()) press(e, false); }, true);
    // The page's own handlers and links rest meanwhile (its controls take no press: dashboard.css).
    root.addEventListener("click", function (e) {
      if (!on || commenting()) return;
      e.preventDefault(); e.stopPropagation();
      if (e.pointerType === "touch") press(e, true);
    }, true);
    root.addEventListener("dragstart", function (e) { if (on) e.preventDefault(); });
    document.addEventListener("pointerup", function (e) { if (!on && root.contains(e.target)) setTimeout(drawTools, 0); });

    // ------------------------------------------------------------------ tiles: order, copies, width, delete
    function neighbours(tile) {
      if (!isBlock(chosen)) return Array.prototype.filter.call(tile.parentElement.children, function (el) { return el.__source && el.hasAttribute("data-dash-tile"); });
      var before = chosen.replace(/\d+$/, "");
      return placeNow().list.map(function (block, i) { return tileAt(before + i); });
    }
    function changedLayout(mark) {
      page.commit("spec");
      chosen = mark;
      page.remount(); page.drawn();
    }
    /** The selected tile goes before the neighbour at "to" (past the last: at the end). */
    function moveTile(to) {
      var tile = tileAt(chosen), all = neighbours(tile), from = all.indexOf(tile);
      if (to === from || to === from + 1) return;
      if (isBlock(chosen)) {
        var list = placeNow().list, at = to > from ? to - 1 : to;
        list.splice(at, 0, list.splice(from, 1)[0]);
        changedLayout(chosen.replace(/\d+$/, at));
        return;
      }
      var there = all[to] || all[all.length - 1], side = all[to] ? "before" : "after";
      if (there.__source.parentNode !== tile.__source.parentNode) { kit.toast(T.byPage); return; } // a script put them there
      there[side](tile); there.__source[side](tile.__source);
      page.commit("page");
      markPage(root); chosen = tile.getAttribute("data-dash-tile");
      page.drawNow(); draw(); page.drawn();
    }
    function duplicateTile() {
      var tile = tileAt(chosen), place = placeNow();
      if (place) { place.list.splice(place.index + 1, 0, LOGIC.copyOf(place.block)); changedLayout(chosen.replace(/\d+$/, place.index + 1)); return; }
      var twin = tile.__source.cloneNode(true);
      [twin].concat(Array.from(twin.querySelectorAll("[id]"))).forEach(function (el) { el.removeAttribute("id"); });
      tile.__source.after(twin);
      page.commit("page"); page.remount(); page.drawn();
    }
    function deleteTile() {
      var tile = tileAt(chosen), place = placeNow();
      if (place) {
        place.list.splice(place.index, 1);
        if (place.block.type === "filters") (place.block.items || []).forEach(page.dropFilter);
        var row = chosen.replace(/\.items\.\d+$/, "");
        if (row !== chosen && !place.list.length) { var up = LOGIC.placeOf(page.spec().layout, row); up.list.splice(up.index, 1); }
        changedLayout(null);
      } else {
        tile.__source.remove(); tile.remove();
        page.commit("page");
        chosen = null; markPage(root);
        page.drawNow(); draw(); page.drawn();
      }
      page.undoToast(T.deleted);
    }
    /** A block of the page itself takes one or both of its columns; one in a row takes its share of that. */
    function hasWidth() { return isBlock(chosen) && !/\./.test(chosen) && !!LOGIC.widthOf(blockNow()); }
    function tileItems() {
      var tile = tileAt(chosen), all = neighbours(tile), at = all.indexOf(tile), block = blockNow(), width = hasWidth() && LOGIC.widthOf(block), row = tile.parentElement.closest("[data-dash-tile]");
      return [
        { icon: "sortAsc", label: T.earlier, keys: "Ctrl+↑", disabled: at === 0, onClick: function () { moveTile(at - 1); } },
        { icon: "sortDesc", label: T.later, keys: "Ctrl+↓", disabled: at === all.length - 1, onClick: function () { moveTile(at + 2); } },
        { icon: "copy", label: T.duplicate, keys: "Ctrl+D", disabled: !!block && /^(filters|header)$/.test(block.type), onClick: duplicateTile },
        width ? { icon: "width", label: WORDS.width, items: ["half", "full"].map(function (w) {
          return { label: T[w], on: w === width, onClick: function () { LOGIC.setWidth(block, w); changedLayout(chosen); } };
        }) } : null,
        row ? { icon: "section", label: T.selectRow, onClick: function () { select(row.getAttribute("data-dash-tile")); } } : null,
        { sep: true }, { icon: "trash", label: T.del, keys: "Delete", onClick: deleteTile }];
    }
    /** The selected tile's grip, at its left: a press opens the tile's menu, a drag moves it, a line showing where it lands.
     *  A tile left meanwhile (Escape) stays where it is. */
    function grip() {
      var b = toolButton("gripper", T.tileMenu, function () { if (dragged) return; stopTyping(); kit.menu(b, tileItems()); }), dragged = false;
      b.className = "dash-grip"; b.hidden = true; b.setAttribute("aria-haspopup", "menu"); b.setAttribute("data-comment-keep", "");
      b.addEventListener("pointerdown", function (e) {
        if (e.button !== 0) return;
        dragged = false;
        var tile = tileAt(chosen), place = null, line = null;
        kit.holdPress(b, e, function (now) {
          if (!tile || tileAt(chosen) !== tile) { if (line) line.remove(); return; }
          if (!dragged && Math.hypot(now.clientX - e.clientX, now.clientY - e.clientY) < 5) return;
          if (!dragged) { dragged = true; stopTyping(); tile.setAttribute("data-dash-dragged", ""); line = document.body.appendChild(h("div", { "class": "dash-drop" })); }
          if (now.clientY < 80) scrollBy(0, -16); else if (now.clientY > innerHeight - 60) scrollBy(0, 16);
          place = LOGIC.dropPlace(neighbours(tile).map(function (el) { return el.getBoundingClientRect(); }), now.clientX, now.clientY);
          Object.keys(place.line).forEach(function (k) { line.style[k] = place.line[k] + "px"; });
        }, function (last) {
          if (!dragged) return;
          line.remove(); tile.removeAttribute("data-dash-dragged");
          if (last.type === "pointerup" && tileAt(chosen) === tile) moveTile(place.index);
        });
      });
      return document.body.appendChild(b);
    }

    // ------------------------------------------------------------------ new tiles (a layout's)
    function insertBlock(block, at) {
      var spec = page.spec();
      if (!Array.isArray(spec.layout)) spec.layout = [];
      if (at == null) at = isBlock(chosen) ? +chosen.split(".")[0] + 1 : spec.layout.length;
      spec.layout.splice(at, 0, block);
      return String(at);
    }
    function addTile(kind, source, column) {
      setMode(true);
      stopTyping();
      var layout = page.spec().layout || [], path;
      if (kind === "filter") {
        var filters = layout.filter(function (b) { return b.type === "filters"; })[0];
        var made = LOGIC.starterFilter(source.id, column, layout.reduce(function (all, b) { return all.concat(b.type === "filters" ? (b.items || []).reduce(function (names, f) { return names.concat(f.to ? [f.param, f.to] : [f.param]); }, []) : []); }, Object.keys(page.spec().params || {})), source.rows);
        LOGIC.applyFilter(layout, made);
        if (filters) { filters.items = (filters.items || []).concat([made]); path = String(layout.indexOf(filters)); }
        else path = insertBlock({ type: "filters", items: [made] }, layout[0] && layout[0].type === "header" ? 1 : 0);
      } else {
        var block = LOGIC.starterTile(kind, source, T.newText), row = kind === "kpi" && isBlock(chosen) ? chosen.split(".") : [];
        if (row.length && layout[row[0]].type === "kpis") {
          var items = layout[row[0]].items = layout[row[0]].items || [], after = row[2] == null ? items.length : +row[2] + 1;
          items.splice(after, 0, block);
          path = row[0] + ".items." + after;
        } else if (kind === "kpi") path = insertBlock({ type: "kpis", items: [block] }) + ".items.0";
        else path = insertBlock(block);
      }
      changedLayout(path);
      tileAt(path).scrollIntoView({ block: "nearest" });
      if (kind === "text") startTyping(tileAt(path), "all");
      drawTools();
    }
    function addItems() {
      var sources = page.sources();
      /** One source: the item itself; several: which one, beside it. */
      function from(icon, label, kind, below) {
        var each = sources.map(function (s) {
          var item = { label: s.title };
          if (!s.columns.length) item.onClick = function () { page.openSource(s.id); }; // not loaded: Sources runs it, or says why not
          else if (below) item.items = below(s);
          else item.onClick = function () { addTile(kind, s); };
          return item;
        });
        return each.length === 1 ? Object.assign(each[0], { icon: icon, label: label }) : { icon: icon, label: label, disabled: !each.length, items: each };
      }
      return [{ icon: "text", label: WORDS.text, onClick: function () { addTile("text"); } }, from("sh-num", T.kpi, "kpi"), from("chart", T.chart, "chart"), from("table", T.table, "table"),
        from("filter", T.filter, "filter", columnItems)].concat(sources.length ? [] : [{ hint: T.addNoData }]);
    }
    function columnItems(source) {
      return source.columns.slice(0, 20).map(function (column) { return { label: column, onClick: function () { addTile("filter", source, column); } }; });
    }
    /** A new filter's column, from every source. */
    function filterItems() {
      var sources = page.sources();
      return sources.length === 1 ? columnItems(sources[0]) : sources.map(function (s) { return s.columns.length ? { label: s.title, items: columnItems(s) } : { label: s.title, onClick: function () { page.openSource(s.id); } }; });
    }

    // ------------------------------------------------------------------ the selection's bar
    function toolButton(icon, title, run, pressed) {
      var b = h("button", { type: "button", "class": "kit-btn" + (pressed ? " is-on" : ""), title: title, "aria-label": title, "aria-pressed": pressed == null ? null : String(pressed), html: kit.icon(icon) });
      b.addEventListener("mousedown", function (e) { e.preventDefault(); }); // the words stay picked
      b.addEventListener("click", function () { run(b); });
      return b;
    }
    function cut(words, most) { return words.length > most ? words.slice(0, most) + "…" : words; }
    /** The words picked in Pointer mode: {text, el (what holds them), box}, or null. */
    function readerPick() {
      var s = window.getSelection(), text = String(s).trim();
      if (on || !text || !s.rangeCount || !root.contains(s.getRangeAt(0).commonAncestorContainer)) return null;
      var range = s.getRangeAt(0), at = range.commonAncestorContainer;
      return { text: cut(text, 600), el: at.nodeType === 1 ? at : at.parentElement, range: range };
    }
    /** The way down from the nearest named element. */
    function selectorOf(el) {
      var path = "";
      for (; !el.id; el = el.parentElement) path = " > :nth-child(" + (Array.prototype.indexOf.call(el.parentElement.children, el) + 1) + ")" + path;
      return "#" + CSS.escape(el.id) + path;
    }
    /** What the bar's Comment and Ask are about: {el, text, label}. */
    function subject() {
      var pick = readerPick(), tile = tileAt(chosen), el = typing ? typing.el : pick ? pick.el : tile;
      var words = typing && picked ? String(picked).trim() : pick ? pick.text : "", owner = tile || tileOf(el);
      return { el: el, text: words, label: owner ? labelOf(owner) : words.slice(0, 60) };
    }
    function comment() {
      var about = subject(), el = about.el;
      stopTyping();
      window.hermes.comment({ selector: selectorOf(el), text: (about.text || el.textContent).replace(/\s+/g, " ").trim().slice(0, 200), label: about.label }, el);
    }
    function ask() {
      var about = tileAt(chosen) || typing || readerPick() ? subject() : null, mark = chosen;
      window.hermes.askHere({ label: about ? about.text ? "“" + about.text + "”" : about.label : kit.content.title || T.wholePage,
        data: { tile: mark, part: about && about.label || null, selection: about && about.text ? cut(about.text, 200) : null } })
        .catch(function (err) { kit.toast(String(err && err.message || err), 0, "error"); });
    }
    var boldButton = null, italicButton = null;
    function pressMarks() {
      [[boldButton, "bold"], [italicButton, "italic"]].forEach(function (m) {
        if (!m[0]) return;
        var state = document.queryCommandState(m[1]);
        m[0].classList.toggle("is-on", state); m[0].setAttribute("aria-pressed", String(state));
      });
    }
    function toolSep() { return h("span", { "class": "dash-sep" }); }
    function drawTools() {
      var tile = on ? tileAt(chosen) : null, kids = [];
      gripButton.hidden = !tile;
      if (kit.content.thumb || !(typing || tile || readerPick()) || (!on && page.inSources())) { tools.hidden = true; return; }
      boldButton = italicButton = null;
      if (marked()) {
        boldButton = toolButton("bold", WORDS.bold, function () { mark("bold"); }, false);
        italicButton = toolButton("italic", WORDS.italic, function () { mark("italic"); }, false);
        kids.push(boldButton, italicButton, toolButton("link", WORDS.link, link));
      }
      var source = tile && !typing && sourceOf(tile);
      if (source) kids.push(toolButton("data", T.sources, function () { page.openSource(source); }));
      if (kids.length) kids.push(toolSep());
      if (window.hermes && window.hermes.comment) kids.push(toolButton("comment", T.comment, comment));
      if (window.hermes && window.hermes.askHere) {
        var askButton = toolButton("sparkle", WORDS.ask, ask);
        askButton.appendChild(h("span", { text: WORDS.ask }));
        kids.push(askButton);
      }
      if (!kids.length) { tools.hidden = true; return; }
      tools.replaceChildren.apply(tools, kids);
      tools.hidden = false;
      pressMarks(); placeTools();
    }
    var WORDS_IN = "[data-dash-field], h1, h2, h3, h4, p, li, .c-kpi-value, .c-kpi-delta, .dash-failed, [data-source]", WHOLE = "svg, img, canvas, table, button, input, select";
    /** What the bar should not cover: the drawings and controls, and of a text only as far as its words go. */
    function readBoxes() {
      return Array.prototype.map.call(root.querySelectorAll(WORDS_IN + ", " + WHOLE), function (el) {
        if (el.matches(WHOLE)) return el.getBoundingClientRect();
        var range = document.createRange();
        range.selectNodeContents(el);
        return range.getBoundingClientRect();
      });
    }
    /** By what it works on, where it covers the least (LOGIC.barPlace), left of the card; hidden while that is scrolled out. */
    function placeTools() {
      placeGrip();
      if (tools.hidden) return;
      var pick = readerPick(), over = pick ? pick.range : on && tileAt(chosen) || (typing && typing.el);
      if (!over) { tools.hidden = true; return; }
      var r = over.getBoundingClientRect();
      var place = LOGIC.barPlace({ width: tools.offsetWidth, height: tools.offsetHeight }, r, readBoxes(), { left: 8, top: 48, right: page.roomRight() - 8, bottom: innerHeight - 70 });
      tools.style.visibility = r.bottom < 40 || r.top > innerHeight ? "hidden" : "";
      tools.style.left = place.left + "px";
      tools.style.top = place.top + "px";
    }
    function placeGrip() {
      var tile = !gripButton.hidden && tileAt(chosen);
      if (!tile) return;
      var r = tile.getBoundingClientRect(), top = r.top + Math.max(0, Math.min(14, (r.height - gripButton.offsetHeight) / 2));
      gripButton.style.visibility = top < 40 || top > innerHeight - 24 ? "hidden" : ""; // under the top row, or out of sight
      gripButton.style.left = Math.max(0, r.left - gripButton.offsetWidth - 1) + "px";
      gripButton.style.top = top + "px";
    }
    var gripButton = grip();
    window.addEventListener("scroll", placeTools, { passive: true });
    window.addEventListener("resize", placeTools);

    return {
      on: function () { return on; }, setMode: setMode, select: select, block: blockNow, tile: function () { return on ? tileAt(chosen) : null; }, isCard: function () { return !!chosen && !isBlock(chosen); },
      chosen: function () { return chosen; }, choose: function (mark) { chosen = mark; }, selectIn: function (i) { select(chosen + ".items." + i); }, hasWidth: hasWidth,
      label: function () { var tile = on && tileAt(chosen); return tile ? labelOf(tile) : null; },
      changedBlock: function () { if (page.trying()) return; page.commit("spec"); page.blockChanged(+chosen.split(".")[0]); page.drawn(); }, deleteTile: deleteTile, addItems: addItems, filterItems: filterItems, ask: ask, comment: comment, key: key, enter: enter, place: placeTools, draw: drawTools, remounted: remounted,
      /** The page's drawings ran again: what they wrote is not text, what they put there has its marks. */
      redrawn: function () { if (on) markPage(root); placeTools(); },
      typing: function () { return !!typing; }, stopTyping: stopTyping, typedPlace: typedPlace, typeAgain: typeAgain,
      /** Escape: out of the words, then of the tile, then of the mode. -> whether there was one of them to leave. */
      escape: function () {
        if (typing) { stopTyping(); if (byKeys && tileAt(chosen)) focusTile(tileAt(chosen)); } else if (chosen) select(null); else if (on) setMode(false); else return false;
        return true;
      }
    };
  };
})();
