/* Find and replace in the doc, in the kit's bar (../_kit/find.js): in the tab in view or in all of them, by the words as
 * they are read, whatever marks stand inside them. Matches are marked with the CSS Custom Highlight API, so the doc's
 * DOM, and its editing, stay untouched; a replacement is made in a copy of the block and written back as its Markdown.
 *
 * window.docFind(doc) -> the kit bar's {open, close, isOpen, refresh}, typed() (its fields' words) and el. `doc` is what doc.js lends. */
(function () {
  "use strict";
  var LEAF = "p, li, td, th, h1, h2, h3, h4, h5, h6, pre, summary";

  window.docFind = function (doc) {
    var LOGIC = window.designLogic, canMark = typeof Highlight === "function" && !!(window.CSS && CSS.highlights);
    var asked = { query: "", matchCase: false }, copies = new WeakMap(), cameFrom = null, fields, bar;

    /** Where the asked words stand in a drawn block: ranges. Words of two lines or cells are never one match. */
    function rangesIn(el) {
      var nodes = [], starts = [], text = "", leaf = null, node;
      var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: function (t) { return t.parentNode.closest("[data-ui], button") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT; } });
      while ((node = walker.nextNode())) {
        var line = node.parentNode.closest(LEAF);
        if (nodes.length && line !== leaf) text += "\n";
        leaf = line;
        nodes.push(node); starts.push(text.length); text += node.nodeValue;
      }
      function place(at, isEnd) { // a place in the text -> [node, offset]; an end stays in the node it closes
        var i = nodes.length - 1;
        while (i > 0 && (isEnd ? starts[i] >= at : starts[i] > at)) i--;
        return [nodes[i], at - starts[i]];
      }
      return LOGIC.findAll(text.replace(/\u00a0/g, " "), asked.query, asked.matchCase).map(function (at) {
        var range = document.createRange(), from = place(at, false), to = place(at + asked.query.length, true);
        range.setStart(from[0], from[1]); range.setEnd(to[0], to[1]);
        return range;
      });
    }
    function inPiece(range) { // in a chip or a footnote's mark, or over one
      return !!range.startContainer.parentNode.closest("[data-md]") || !!range.endContainer.parentNode.closest("[data-md]") || !!range.cloneContents().querySelector("[data-md]");
    }
    function copyOf(block) { // a block of a tab not in view, drawn once for each of its texts
      var had = copies.get(block);
      if (!had || had.md !== block.md) copies.set(block, had = { md: block.md, el: doc.copy(block, block.md) });
      return had.el;
    }
    function find(query, matchCase, here) {
      asked = { query: query, matchCase: matchCase };
      if (!query) return [];
      var found = [], shown = {};
      doc.page.querySelectorAll(".doc-blk[data-block]").forEach(function (el) { shown[el.getAttribute("data-block")] = el; });
      (here ? [doc.tab()] : doc.tabs()).forEach(function (tab) {
        var inView = tab === doc.tab();
        tab.blocks.forEach(function (block, at) {
          var el = inView ? shown[block.id] : copyOf(block);
          if (el) rangesIn(el).forEach(function (range, nth) {
            found.push({ tab: tab, id: block.id, at: at, nth: nth, range: inView ? range : null, locked: !doc.canChange(block, inView) || inPiece(range) });
          });
        });
      });
      return found;
    }
    /** From the caret's block on, or the first one on screen. */
    function first(matches) {
      var from = cameFrom ? cameFrom.at : 0, at = matches.findIndex(function (m) { return m.tab === doc.tab() && m.at >= from; });
      return at >= 0 ? at : Math.max(0, matches.findIndex(function (m) { return m.tab === doc.tab(); }));
    }
    function draw(matches, current) {
      if (canMark) {
        var all = new Highlight(), one = new Highlight();
        matches.forEach(function (m) { if (m.range) (m === current ? one : all).add(m.range); });
        CSS.highlights.set("doc-find", all); CSS.highlights.set("doc-find-cur", one);
      }
      if (cameFrom && !bar.isOpen()) { var back = cameFrom.back; cameFrom = null; setTimeout(back, 0); } // the bar closed: the caret where it was
    }
    function reveal(match) {
      if (match.tab !== doc.tab()) doc.show(match.tab);
      var el = doc.blockEl(match.id), range = el && rangesIn(el)[match.nth];
      if (range) doc.reveal(range);
    }
    /** change(words, 0) makes the new words out of those found. */
    function replace(matches, change) {
      var changed = [];
      matches.forEach(function (m) {
        var one = changed.find(function (c) { return c.id === m.id; });
        if (one) one.nths.push(m.nth); else changed.push({ tab: m.tab, id: m.id, nths: [m.nth] });
      });
      changed.forEach(function (c) {
        var text = doc.textOf(c.tab, c.id), copy = doc.copy({ id: c.id }, text), ranges = rangesIn(copy);
        c.nths.reverse().forEach(function (nth) { // from the last one, so the places before it hold
          var range = ranges[nth];
          if (!range) return;
          var node = range.startContainer, at = range.startOffset, words = change(range.toString(), 0);
          range.deleteContents();
          node.insertData(at, words);
        });
        c.md = doc.mdOf(copy);
      });
      doc.change(changed);
    }

    bar = window.kitFind({ editable: doc.canEdit, find: find, first: first, draw: draw, reveal: reveal, replace: replace,
      scopes: { here: doc.T.findHere, all: doc.T.findEverywhere }, kept: { one: doc.T.findKept, count: function (n) { return doc.T.findLeft.replace("{n}", n); } } });
    document.body.appendChild(bar.el);
    fields = Array.from(bar.el.querySelectorAll("input"));
    function typed() { return fields.map(function (field) { return field.value; }); }
    return { open: function (withReplace) {
      if (!bar.isOpen()) cameFrom = doc.place();
      doc.freshTabs().then(bar.refresh); // another tab may have changed since it was read
      var last = doc.lastTyped();
      if (last && !typed().join("")) fields.forEach(function (field, at) { field.value = last[at]; field.dispatchEvent(new Event("input")); }); // before a reload
      bar.open(withReplace);
    }, typed: typed, el: bar.el, close: bar.close, isOpen: bar.isOpen, refresh: bar.refresh };
  };
})();
