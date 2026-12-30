/* Find and replace: a bar over the canvas (Ctrl+F) and its Replace row (Ctrl+H), shared by the design canvas and the slides.
 * What the words are, where a match is drawn and how it is changed is the page's:
 *   window.kitFind({
 *     editable()                      whether Replace is offered,
 *     find(query, matchCase, here, chosen) -> the matches [{locked, ...}] in reading order ([] for no query),
 *     first(matches)                  -> the place of the one to start from (none given: the first),
 *     draw(matches, current)          marks them ([] once the bar closes),
 *     reveal(match)                   brings the current one in sight,
 *     replace(matches, change)        writes change(text, at) into them as one undo step; at: a match's place, null for all in a text,
 *     scopes: {here, all}             "Search in" (names), for a page that has more than what is shown,
 *     options: {key: name}            more ways to search, off at first, in the same menu; chosen: {key: true} for those on,
 *     kept: {one, count(n)}           what a match that can't be replaced is called, where "locked" is not the word })
 *   -> {el, open(withReplace), close(), isOpen(), again(keep), refresh() (the words changed: nothing moves), step(by), redraw()}
 * A locked match is found but never replaced. */
(function () {
  "use strict";
  var kit = window.kit, h = kit.h, LOGIC = window.designLogic;
  var T = Object.assign({
    find: "Find", findReplace: "Find and replace", replaceWith: "Replace with", matchCase: "Match case", prev: "Previous match", next: "Next match", close: "Close",
    replace: "Replace", replaceAll: "Replace all", replaced: function (n) { return "Replaced " + n; }, locked: "Locked or set by the template: left as it is",
    lockedCount: function (n) { return n + " locked"; }, searchIn: "Search in"
  }, /^hu\b/i.test(kit.content.lang || navigator.language || "") ? {
    find: "Keresés", findReplace: "Keresés és csere", replaceWith: "Csere erre", matchCase: "Kis- és nagybetű", prev: "Előző találat", next: "Következő találat", close: "Bezárás",
    replace: "Csere", replaceAll: "Mind cseréje", replaced: function (n) { return n + " csere kész"; }, locked: "Zárolt, vagy a sablon állítja: marad, ahogy van",
    lockedCount: function (n) { return n + " zárolt"; }, searchIn: "Keresés itt"
  } : {});

  window.kitFind = function (page) {
    var kept = page.kept || { one: T.locked, count: T.lockedCount }, chosen = {};
    var query = "", by = "", matchCase = false, here = false, matches = [], at = -1, openedFrom = null;
    function button(icon, label, run) { return h("button", { type: "button", "class": "kit-btn", title: label, "aria-label": label, html: kit.icon(icon), onclick: run }); }
    function wordButton(label, run) { return h("button", { type: "button", "class": "kit-btn", text: label, onclick: run }); }
    function field(label) { return h("input", { type: "text", "aria-label": label, placeholder: label, spellcheck: "false" }); }
    var findInput = field(T.find), replaceInput = field(T.replaceWith), count = h("span", { "class": "dc-findn", "aria-live": "polite" });
    var caseBtn = button("text", T.matchCase, function () { matchCase = !matchCase; caseBtn.setAttribute("aria-pressed", String(matchCase)); again(false); });
    caseBtn.setAttribute("aria-pressed", "false");
    var prevBtn = button("sortAsc", T.prev + " (Shift+Enter)", function () { step(-1); }), nextBtn = button("sortDesc", T.next + " (Enter)", function () { step(1); });
    var replaceToggle = button("sh-replace", T.findReplace + " (Ctrl+H)", function () { open(replaceRow.hidden); });
    var scopeBtn = page.scopes ? button("more", T.searchIn, function () {
      kit.menu(scopeBtn, [{ hint: T.searchIn }].concat([[true, page.scopes.here], [false, page.scopes.all]].map(function (scope) {
        return { label: scope[1], on: here === scope[0], onClick: function () { here = scope[0]; again(false); } };
      }), page.options ? [{ sep: true }] : [], Object.keys(page.options || {}).map(function (key) {
        return { label: page.options[key], on: !!chosen[key], onClick: function () { chosen[key] = !chosen[key]; again(false); } };
      })));
    }) : null;
    var replaceBtn = wordButton(T.replace, replaceOne), replaceAllBtn = wordButton(T.replaceAll, replaceEvery);
    var replaceRow = h("div", { "class": "dc-findrow", hidden: true }, [replaceInput, replaceBtn, replaceAllBtn]);
    var bar = h("div", { "class": "dc-pill dc-find", role: "search", "aria-label": T.findReplace, "data-comment-keep": "", hidden: true }, [
      h("div", { "class": "dc-findrow" }, [findInput, count, caseBtn, prevBtn, nextBtn, replaceToggle, scopeBtn, button("close", T.close + " (Esc)", close)]), replaceRow]);

    /** The matches found again; keep: the current one's place stays. */
    function search(keep) {
      matches = page.find(query, matchCase, here, chosen);
      var start = keep && at >= 0 ? at : page.first ? page.first(matches) : 0;
      at = matches.length ? Math.max(0, Math.min(matches.length - 1, start)) : -1;
      redraw();
    }
    function again(keep) { search(keep); if (at >= 0) page.reveal(matches[at]); }
    function refresh() { if (!bar.hidden) search(true); }
    function redraw() {
      var locked = matches.filter(function (match) { return match.locked; }).length;
      // every match counts; the locked ones (never replaced: Replace all says how many it left) are said apart
      count.textContent = query ? at + 1 + "/" + matches.length + (locked ? " · " + kept.count(locked) : "") : "";
      [prevBtn, nextBtn, replaceBtn, replaceAllBtn].forEach(function (b) {
        var pressed = b === document.activeElement;
        b.disabled = !matches.length;
        if (pressed && b.disabled) (replaceRow.contains(b) ? replaceInput : findInput).focus(); // the keys (Esc) stay with the bar
      });
      page.draw(bar.hidden ? [] : matches, bar.hidden ? null : matches[at]);
    }
    function step(by) {
      if (!matches.length) return;
      at = (at + by + matches.length) % matches.length;
      redraw();
      page.reveal(matches[at]);
    }
    function replaceOne() {
      var match = matches[at];
      if (!match) return;
      if (match.locked) { kit.toast(kept.one); step(1); return; }
      page.replace([match], function (text, place) { return text.slice(0, place) + by + text.slice(place + query.length); });
      at += LOGIC.findAll(by, query, matchCase).length; // on to the next one, not to what was just written
      again(true);
    }
    /** Every match not locked, in one undo step. */
    function replaceEvery() {
      var free = matches.filter(function (match) { return !match.locked; }), skipped = matches.length - free.length;
      if (free.length) page.replace(free, function (text) { return LOGIC.replaceAll(text, query, by, matchCase); });
      kit.toast(T.replaced(free.length) + (skipped ? ". " + kept.one + ": " + skipped : ""), 0, free.length ? "success" : null);
      again(true);
    }
    function open(withReplace) {
      withReplace = withReplace && page.editable();
      replaceToggle.hidden = !page.editable();
      if (bar.hidden) {
        openedFrom = document.activeElement;
        var selected = getSelection().toString().trim();
        if (selected && selected.length < 100 && selected.indexOf("\n") < 0) query = findInput.value = selected;
        at = -1;
      }
      bar.hidden = false;
      replaceRow.hidden = !withReplace;
      replaceToggle.setAttribute("aria-pressed", String(!!withReplace));
      (withReplace && query ? replaceInput : findInput).focus();
      if (!withReplace || !query) findInput.select();
      again(true);
    }
    function close() {
      if (bar.hidden) return;
      bar.hidden = true;
      redraw();
      if (openedFrom && openedFrom.isConnected && openedFrom.focus) openedFrom.focus();
      openedFrom = null;
    }
    findInput.addEventListener("input", function () { query = findInput.value; again(false); });
    replaceInput.addEventListener("input", function () { by = replaceInput.value; });
    bar.addEventListener("keydown", function (e) {
      var typing = e.target === findInput || e.target === replaceInput, mod = (e.ctrlKey || e.metaKey) && !e.altKey;
      if (e.key === "Escape") close();
      else if (e.key === "Enter" && e.target === findInput) step(e.shiftKey ? -1 : 1);
      else if (e.key === "Enter" && e.target === replaceInput) replaceOne();
      else if (mod && /^f$/i.test(e.key)) open(false);
      else if (mod && /^h$/i.test(e.key)) open(true);
      else { if (typing) e.stopPropagation(); return; }
      e.preventDefault(); e.stopPropagation();
    });
    return { el: bar, open: open, close: close, isOpen: function () { return !bar.hidden; }, again: again, refresh: refresh, step: step, redraw: redraw };
  };
})();
