/* The doc's rich editing: a block is edited as formatted text (contenteditable), and what the person
 * typed is written back as the block's Markdown, so the server, Hermes and the exports keep one
 * format. window.docEdit = { toMd, inlineMd, caret helpers }. */
(function () {
  "use strict";

  // ------------------------------------------------------------------ DOM -> Markdown
  function escText(s, inTable) {
    s = s.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\*/g, function (m0, i, all) { return /\s/.test(all[i - 1] || " ") && /\s/.test(all[i + 1] || " ") ? "*" : "\\*"; }).replace(/\[/g, "\\[").replace(/\]/g, "\\]")
      .replace(/~~/g, "\\~\\~").replace(/==/g, "\\=\\=").replace(/\{\{/g, "\\{\\{")
      .replace(/(^|[^\w\\])_/g, "$1\\_");
    if (inTable) s = s.replace(/\|/g, "\\|");
    return s.replace(/\u00a0/g, " ");
  }
  // Markers hug their words: "**bold **" would not parse, so edge spaces go outside them.
  function wrap(inner, open, close) {
    var m = /^(\s*)([\s\S]*?)(\s*)$/.exec(inner);
    if (!m[2]) return inner;
    return m[1] + open + m[2] + (close == null ? open : close) + m[3];
  }
  /** Words of a paragraph or item whose line begins as a Markdown mark would (a year with a full stop, a dash):
   *  the mark is escaped, so they are read back as words. */
  function plainStart(text) {
    return text.split("\n").map(function (line) {
      if (/^\s*([-*_=])\s*(\1\s*)*$/.test(line)) return line.replace(/[-*_=]/, "\\$&"); // a rule, an underlined heading
      return line.replace(/^(\s*)(#{1,6}(?=\s|$)|[-+*](?=\s|$)|>)/, "$1\\$2").replace(/^(\s*\d{1,9})([.)])(?=\s|$)/, "$1\\$2");
    }).join("\n");
  }
  function wordsMd(el) { return plainStart(inlineMd(el).trim()); }
  /** A paragraph's or heading's words with its alignment around them (markdown.js aligned). */
  function sideMd(el, words) {
    var side = el.style.textAlign, spacing = el.getAttribute("data-spacing"), marks = (/^(center|right|justify)$/.test(side) ? [side] : []).concat(spacing ? ["lh-" + spacing] : []);
    return words && marks.length ? "[" + words + "]{." + marks.join(" .") + "}" : words;
  }
  /** A fence for code that no line of it ends: fence, or a longer one. */
  function fenceFor(body, fence) {
    fence = fence || "```";
    (body.match(new RegExp("^ {0,3}" + fence[0] + "{3,}", "gm")) || []).forEach(function (line) {
      var length = line.trim().length;
      if (length >= fence.length) fence = fence[0].repeat(length + 1);
    });
    return fence;
  }
  var BLOCK = /^(P|DIV|H[1-6]|UL|OL|LI|BLOCKQUOTE|PRE|TABLE|HR|FIGURE)$/;

  function inlineMd(el, ctx) {
    ctx = ctx || {};
    var out = "";
    el.childNodes.forEach(function (n) {
      if (n.nodeType === 3) { out += escText(n.nodeValue, ctx.table); return; }
      if (n.nodeType !== 1) return;
      if (n.hasAttribute("data-md")) { out += n.getAttribute("data-md"); return; } // a chip, an image: its own source
      if (n.hasAttribute("data-ui") || /^(BUTTON|TEXTAREA|SELECT)$/.test(n.tagName)) return; // controls, never the doc's words
      var tag = n.tagName, inner;
      switch (tag) {
        case "BR": // a line break inside the words; the browser's trailing <br> of a line keeps nothing
          var rest = n.nextSibling; while (rest && rest.nodeType === 3 && !rest.nodeValue.trim()) rest = rest.nextSibling;
          if (rest) out += ctx.table ? " " : "\\\n";
          return;
        case "B": case "STRONG": out += wrap(inlineMd(n, ctx), "**"); return;
        case "I": case "EM": out += wrap(inlineMd(n, ctx), "*"); return;
        case "S": case "DEL": case "STRIKE": out += wrap(inlineMd(n, ctx), "~~"); return;
        // A thread's marked words (doc.js hiQuote) are the doc's own words, unmarked: only a highlight is ==.
        case "MARK": out += n.classList.contains("doc-cq") ? inlineMd(n, ctx) : wrap(inlineMd(n, ctx), "=="); return;
        case "CODE": out += "`" + n.textContent.replace(/`/g, "'") + "`"; return;
        case "SUP": case "SUB": out += wrap(inlineMd(n, ctx), "[", "]{." + tag.toLowerCase() + "}"); return;
        case "U": out += wrap(inlineMd(n, ctx), "[", "]{.underline}"); return;
        case "A":
          inner = inlineMd(n, ctx);
          var href = n.getAttribute("href") || "";
          out += /^(https?:|mailto:|#)/i.test(href) ? "[" + inner + "](" + href.replace(/[()\s]/g, encodeURIComponent) + ")" : inner;
          return;
        case "IMG":
          var picture = "![" + (n.getAttribute("alt") || "").replace(/[\[\]]/g, "") + "](" + (n.getAttribute("data-src") || n.getAttribute("src") || "") + (n.title ? ' "' + n.title.replace(/"/g, "'") + '"' : "") + ")";
          out += n.hasAttribute("data-pic") ? "[" + picture + "]{" + n.getAttribute("data-pic") + "}" : picture; // its width and place
          return;
        case "INPUT": return;
        case "SPAN": case "FONT":
          var cls = [];
          (n.className && typeof n.className === "string" ? n.className.split(/\s+/) : []).forEach(function (c) {
            if (/^md-/.test(c)) cls.push(c.slice(3));
          });
          if (n.style && n.style.textDecorationLine === "underline" && cls.indexOf("underline") < 0) cls.push("underline");
          inner = inlineMd(n, ctx);
          out += cls.length ? wrap(inner, "[", "]{" + cls.map(function (c) { return "." + c; }).join(" ") + "}") : inner;
          return;
      }
      if (BLOCK.test(tag)) { var s = inlineMd(n, ctx); out += (out && !/\s$/.test(out) ? " " : "") + s; return; }
      out += inlineMd(n, ctx);
    });
    return out;
  }

  function listMd(el, indent) {
    var ordered = el.tagName === "OL", n = parseInt(el.getAttribute("start") || "1", 10) || 1, lines = [];
    // A checklist item is one with its own box: a plain bullet next to checklist items stays a plain bullet
    // (Markdown marks each item, so a list may mix them; one with a box never makes its neighbours tasks).
    var task = el.hasAttribute("data-task");
    Array.prototype.forEach.call(el.children, function (li) {
      if (li.tagName !== "LI") return;
      var mark = ordered ? (n++) + ". " : "- ", pad = indent + " ".repeat(mark.length);
      var box = li.querySelector(":scope > input[type=checkbox]");
      var isTask = task || li.classList.contains("task") || !!box; // "1. [ ] x" is a checklist item too
      var checked = box ? box.checked : li.classList.contains("done");
      var head = "", rest = [], loose = false; // loose: the last thing in the item was a block, a blank line follows it
      function addBlock(node) {
        var text = blocksMd({ childNodes: [node] });
        if (!text) return;
        rest.push("", text.split("\n").map(function (line) { return line && pad + line; }).join("\n"));
        loose = true;
      }
      li.childNodes.forEach(function (c) {
        if (c.nodeType === 1 && (c.tagName === "UL" || c.tagName === "OL")) { if (loose) rest.push(""); rest.push(listMd(c, pad)); loose = false; }
        else if (c.nodeType === 1 && c.tagName === "P" && !head.trim() && !rest.length) head = inlineMd(c);
        else if (c.nodeType === 1 && /^(P|PRE|TABLE|BLOCKQUOTE|HR|FIGURE|H[1-6])$/.test(c.tagName)) addBlock(c);
        else if (c.nodeType === 1 && !c.hasAttribute("data-ui") && c.tagName !== "INPUT") head += c.nodeType === 1 && c.hasAttribute("data-md") ? c.getAttribute("data-md") : inlineMd({ childNodes: [c] });
        else if (c.nodeType === 3) head += escText(c.nodeValue);
      });
      head = plainStart(head.trim());
      lines.push(indent + mark + (isTask ? (checked ? "[x] " : "[ ] ") : "") + head);
      rest.forEach(function (r) { lines.push(r); });
    });
    return lines.join("\n");
  }

  function tableMd(el) {
    var rows = Array.prototype.filter.call(el.querySelectorAll("tr"), function (tr) { return tr.closest("table") === el; });
    if (!rows.length) return "";
    var grid = rows.map(function (tr) {
      return Array.prototype.filter.call(tr.children, function (c) { return c.tagName === "TD" || c.tagName === "TH"; }).map(function (c) {
        var s = inlineMd(c, { table: true }).replace(/\n+/g, " ").trim();
        var bg = /\bmd-(bg-[a-z]+)\b/.exec(c.className || "");
        if (bg && !/\{\.bg-/.test(s)) s = "[" + s + "]{." + bg[1] + "}";
        return s;
      });
    });
    Array.prototype.forEach.call(rows[0].children, function (cell, k) { if (cell.hasAttribute("data-col")) grid[0][k] = ("[]{.col-" + cell.getAttribute("data-col") + "} " + grid[0][k]).trim(); });
    var cols = Math.max.apply(null, grid.map(function (r) { return r.length; }));
    var head = rows[0].children, align = [];
    for (var k = 0; k < cols; k++) {
      var a = head[k] && (head[k].style.textAlign || head[k].getAttribute("align")) || "";
      var w = head[k] && /\bcw-(narrow|medium|wide|extra)\b/.exec(head[k].className || "");
      var dash = "-".repeat(w ? { narrow: 4, medium: 6, wide: 9, extra: 12 }[w[1]] : 3);
      align.push(a === "center" ? ":" + dash + ":" : a === "right" ? dash + ":" : dash);
    }
    var line = function (r) { var c = r.slice(); while (c.length < cols) c.push(""); return "| " + c.join(" | ") + " |"; };
    return [line(grid[0]), "| " + align.join(" | ") + " |"].concat(grid.slice(1).map(line)).join("\n");
  }

  function blocksMd(el) {
    var out = [], para = "";
    function flush() { if (para.trim()) out.push(plainStart(para.trim())); para = ""; }
    el.childNodes.forEach(function (n) {
      if (n.nodeType === 3) { para += escText(n.nodeValue); return; }
      if (n.nodeType !== 1 || n.hasAttribute("data-ui") || /^(BUTTON|TEXTAREA|SELECT)$/.test(n.tagName)) return;
      var tag = n.tagName;
      if (!BLOCK.test(tag)) { para += n.hasAttribute("data-md") ? n.getAttribute("data-md") : inlineMd({ childNodes: [n] }); return; }
      flush();
      var m;
      if ((m = /^H([1-6])$/.exec(tag))) out.push("#".repeat(+m[1]) + " " + sideMd(n, inlineMd(n).trim().replace(/(^|\s)(#+)$/, "$1\\$2")));
      else if (tag === "P") { var s = sideMd(n, wordsMd(n)).replace(/^(\[\^[\w-]+\]:)(?=\S)/, "$1 "); if (s) out.push(s); }
      else if (tag === "DIV") { var inner = blocksMd(n); if (inner) out.push(inner); }
      else if (tag === "UL" || tag === "OL") out.push(listMd(n, ""));
      else if (tag === "BLOCKQUOTE") {
        var callout = n.getAttribute("data-callout"), first = callout ? "[!" + callout.toUpperCase() + "]\n" : "", held = blocksMd(n); // a callout keeps its "[!NOTE]" line first
        if (n.hasAttribute("data-toggle")) { // a toggle its title on it
          var title = n.querySelector(":scope > .toggle-title");
          held = blocksMd({ childNodes: Array.prototype.filter.call(n.childNodes, function (c) { return c !== title; }) });
          first = ("[!toggle]" + n.getAttribute("data-toggle") + " " + (title ? inlineMd(title).replace(/\\?\n/g, " ").trim() : "")).trim() + (held ? "\n" : "");
        }
        out.push((first + held).split("\n").map(function (l) { return "> " + l; }).join("\n"));
      }
      else if (tag === "PRE") {
        var code = n.querySelector("code") || n, lang = code.getAttribute("data-lang") || "";
        var body = code.textContent.replace(/\n$/, ""), fence = fenceFor(body);
        out.push(fence + lang + "\n" + body + "\n" + fence);
      }
      else if (tag === "TABLE") out.push(tableMd(n));
      else if (tag === "HR") out.push("---");
      else if (tag === "FIGURE") out.push(blocksMd(n));
    });
    flush();
    return out.filter(Boolean).join("\n\n");
  }

  // ------------------------------------------------------------------ caret helpers
  function caretRange() {
    var s = window.getSelection();
    return s && s.rangeCount ? s.getRangeAt(0) : null;
  }
  function placeCaret(el, atEnd) {
    var r = document.createRange();
    r.selectNodeContents(el);
    r.collapse(!atEnd);
    var s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
  }
  /** Is the caret at the very start (or end) of el's text? */
  function caretAt(el, end) {
    var r = caretRange();
    if (!r || !r.collapsed || !el.contains(r.startContainer)) return false;
    var probe = document.createRange();
    probe.selectNodeContents(el);
    if (end) probe.setStart(r.endContainer, r.endOffset); else probe.setEnd(r.startContainer, r.startOffset);
    return probe.toString().replace(/\u200b/g, "") === "" && !probe.cloneContents().querySelector("img,[data-md]");
  }
  /** The caret's line: first or last line of el (for moving between blocks with the arrows). */
  function caretLine(el, last) {
    var r = caretRange();
    if (!r || !el.contains(r.startContainer)) return false;
    var rects = r.getClientRects(), box = el.getBoundingClientRect();
    var rc = rects.length ? rects[0] : null;
    if (!rc) { // an empty line: use a temporary marker
      var span = document.createElement("span"); span.textContent = "\u200b";
      r.insertNode(span); rc = span.getBoundingClientRect(); span.remove();
    }
    var lh = parseFloat(getComputedStyle(el).lineHeight) || 24;
    return last ? rc.bottom > box.bottom - lh * 0.9 : rc.top < box.top + lh * 0.9;
  }
  /** Split el at the caret: returns a fragment of what follows the caret (removed from el). */
  function splitAtCaret(el) {
    var r = caretRange();
    if (!r) return document.createDocumentFragment();
    if (!r.collapsed) r.deleteContents();
    var tail = document.createRange();
    tail.setStart(r.startContainer, r.startOffset);
    tail.setEnd(el, el.childNodes.length);
    return tail.extractContents();
  }

  /** A copy of el with `change` made at `range` of it (null: it is not in el): what an edit would leave, el as it is. */
  function copyWith(el, range, change) {
    if (!el.contains(range.startContainer) || !el.contains(range.endContainer)) return null;
    var copy = el.cloneNode(true), at = document.createRange();
    function twin(node) { return node === el ? copy : twin(node.parentNode).childNodes[Array.prototype.indexOf.call(node.parentNode.childNodes, node)]; }
    at.setStart(twin(range.startContainer), range.startOffset); at.setEnd(twin(range.endContainer), range.endOffset);
    change(at);
    return copy;
  }
  /** A link at `at`: on each piece of its text, or (no words picked) of its own words. */
  function linkAll(at, href, label) {
    function linkTo(words) { var link = document.createElement("a"); link.setAttribute("href", href); if (words) link.textContent = words; return link; }
    if (at.collapsed) { at.insertNode(linkTo(label)); return; }
    var texts = [], walk = document.createTreeWalker(at.commonAncestorContainer, NodeFilter.SHOW_TEXT), node = walk.currentNode;
    for (; node; node = walk.nextNode()) if (node.nodeType === 3 && at.intersectsNode(node)) texts.push(node);
    var first = at.startContainer, from = at.startOffset, last = at.endContainer, to = at.endOffset; // wrapping the first one moves the range
    texts.forEach(function (text) {
      var part = document.createRange(), had = text.parentElement && text.parentElement.closest("a");
      if (had) { had.setAttribute("href", href); return; }
      part.setStart(text, text === first ? from : 0); part.setEnd(text, text === last ? to : text.length);
      if (!part.collapsed) part.surroundContents(linkTo());
    });
  }

  window.docEdit = { toMd: blocksMd, copyWith: copyWith, linkAll: linkAll, inlineMd: inlineMd, wordsMd: wordsMd, fenceFor: fenceFor,
    caretRange: caretRange, placeCaret: placeCaret, caretAt: caretAt, caretLine: caretLine, splitAtCaret: splitAtCaret };
})();
