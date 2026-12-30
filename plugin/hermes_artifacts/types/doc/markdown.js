/* A small CommonMark-ish Markdown parser for the Doc type: headings, paragraphs, emphasis, code, links,
 * images, lists (nested, ordered, tasks), block quotes, fenced code, GFM tables, rules. Raw HTML is
 * shown as text. Produces an AST that both the HTML view and the DOCX writer read. window.md.
 *
 * Doc extras (each readable as plain text elsewhere):
 *   {{date:2026-11-20}}  a date chip          {{@Anna}}  a mention
 *   {{select:Status=Done}}  a dropdown chip (options per name, kept with the doc)
 *   [words]{.underline .red .bg-yellow}  underline, a text colour, a highlight colour
 *   [words]{.sup}  or .sub; [words]{.fs-14}  a size in points; around a whole paragraph or heading .center, .right or
 *   .justify aligns it and .lh-100 (.lh-115, .lh-200) sets its line spacing, in percent (150 is the doc's own)
 *   > [!toggle]- Title  a toggle: its title, then what it hides ("+" instead of "-": open at first)
 *   [![alt](src "caption")]{.w-50 .center}  a picture half as wide as the page, centred ("caption" stands under it)
 *   ![name](doc:….mp4)  a video (or .webm)
 *   ==words==  highlighted          ```latex / csv / chart / svg / toc  shown as widgets (the page's choice)
 *   [^1]  a footnote's mark          [^1]: words  the footnote's text (a paragraph of its own) */
(function () {
  "use strict";

  /** "[words]{.marks}" at the start of text: [all, words, marks], its brackets paired however deep they stand; null: none. */
  function spanAt(text) {
    if (text.indexOf("]{") < 0) return null;
    for (var i = 0, depth = 0; i < text.length; i++) {
      if (text[i] === "\\") i++;
      else if (text[i] === "[") depth++;
      else if (text[i] === "]" && --depth === 0) break;
    }
    var marks = /^\]\{((?:\s*\.[a-z][\w-]*)+)\s*\}/.exec(text.slice(i, i + 200));
    return marks && [text.slice(0, i) + marks[0], text.slice(1, i), marks[1]];
  }
  /** A paragraph or heading: "[words]{.center .lh-115}" around all of it is its alignment and line spacing. */
  function aligned(block) {
    var only = block.c.length === 1 && block.c[0], marks = only && only.t === "span" ? only.cls : [];
    if (!marks.length || !marks.every(function (mark) { return /^(center|right|justify|lh-(100|115|200))$/.test(mark); }) || only.c.length === 1 && only.c[0].t === "img") return block;
    marks.forEach(function (mark) { if (/^lh-/.test(mark)) block.spacing = +mark.slice(3); else block.align = mark; });
    block.c = only.c;
    return block;
  }
  function isVideo(path) { return /\.(mp4|webm)$/i.test(path); }

  function parseInline(src) {
    var out = [], i = 0, buf = "";
    function flush() { if (buf) { out.push({ t: "text", v: buf }); buf = ""; } }
    while (i < src.length) {
      var c = src[i], rest = src.slice(i), m;
      if (c === "\\" && i + 1 < src.length && /[\\`*_{}\[\]()#+\-.!|~>=]/.test(src[i + 1])) { buf += src[i + 1]; i += 2; continue; }
      if (c === "`" && (m = /^(`+)([\s\S]*?[^`])\1(?!`)/.exec(rest))) { flush(); out.push({ t: "code", v: m[2].replace(/^ (.*) $/, "$1") }); i += m[0].length; continue; }
      if (c === "!" && (m = /^!\[([^\]]*)\]\(\s*<?([^\s)>]+)>?(?:\s+"([^"]*)")?\s*\)/.exec(rest))) { flush(); out.push({ t: "img", src: m[2], alt: m[1], title: m[3] }); i += m[0].length; continue; }
      if (c === "[" && (m = spanAt(rest))) {
        flush(); out.push({ t: "span", cls: m[2].trim().split(/\s+/).map(function (x) { return x.slice(1); }), c: parseInline(m[1]) }); i += m[0].length; continue;
      }
      if (c === "[" && (m = /^\[((?:[^\[\]]|\[[^\]]*\])*)\]\(\s*<?([^\s)>]+)>?(?:\s+"([^"]*)")?\s*\)/.exec(rest))) { flush(); out.push({ t: "link", href: m[2], c: parseInline(m[1]) }); i += m[0].length; continue; }
      if (c === "[" && (m = /^\[\^([\w-]{1,32})\]/.exec(rest))) { flush(); out.push({ t: "fnref", id: m[1] }); i += m[0].length; continue; }
      if (c === "<" && (m = /^<(https?:\/\/[^\s>]+|mailto:[^\s>]+)>/.exec(rest))) { flush(); out.push({ t: "link", href: m[1], c: [{ t: "text", v: m[1] }] }); i += m[0].length; continue; }
      if ((c === "*" || c === "_") && (m = (c === "*" ? /^\*\*(?=\S)([\s\S]*?\S)\*\*/ : /^__(?=\S)([\s\S]*?\S)__(?!\w)/).exec(rest))) { flush(); out.push({ t: "strong", c: parseInline(m[1]) }); i += m[0].length; continue; }
      if ((c === "*" || c === "_") && (m = (c === "*" ? /^\*(?=\S)([\s\S]*?\S)\*(?!\*)/ : /^_(?=\S)([\s\S]*?\S)_(?!\w)/).exec(rest)) && !(c === "_" && /\w/.test(src[i - 1] || ""))) { flush(); out.push({ t: "em", c: parseInline(m[1]) }); i += m[0].length; continue; }
      if (c === "~" && (m = /^~~(?=\S)([\s\S]*?\S)~~/.exec(rest))) { flush(); out.push({ t: "del", c: parseInline(m[1]) }); i += m[0].length; continue; }
      if (c === "=" && (m = /^==(?=\S)([\s\S]*?\S)==/.exec(rest))) { flush(); out.push({ t: "mark", c: parseInline(m[1]) }); i += m[0].length; continue; }
      if (c === "{" && (m = /^\{\{(?:date:(\d{4}-\d{2}-\d{2})|@([^{}\n]{1,80})|select:([^{}=\n]{1,60})=([^{}\n]{0,80}))\}\}/.exec(rest))) {
        flush();
        out.push(m[1] ? { t: "chip", kind: "date", v: m[1] } : m[2] ? { t: "chip", kind: "mention", v: m[2].trim() } :
          { t: "chip", kind: "select", name: m[3].trim(), v: m[4].trim() });
        i += m[0].length; continue;
      }
      if (c === "\n") { if (/ {2,}$/.test(buf) || buf.slice(-1) === "\\") { buf = buf.replace(/ +$|\\$/, ""); flush(); out.push({ t: "br" }); } else buf += " "; i++; continue; }
      if (c === "h" && (m = /^https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"]/.exec(rest)) && !/\w/.test(src[i - 1] || "")) { flush(); out.push({ t: "link", href: m[0], c: [{ t: "text", v: m[0] }] }); i += m[0].length; continue; }
      buf += c; i++;
    }
    flush();
    return out;
  }

  function splitRow(line) {
    var s = line.trim().replace(/^\|/, "").replace(/\|$/, "");
    var cells = [], cur = "", esc = false, code = false;
    for (var i = 0; i < s.length; i++) {
      var c = s[i];
      if (esc) { cur += c; esc = false; continue; }
      if (c === "\\") { esc = true; cur += c; continue; }
      if (c === "`") code = !code;
      if (c === "|" && !code) { cells.push(cur.trim()); cur = ""; continue; }
      cur += c;
    }
    cells.push(cur.trim());
    return cells;
  }

  function parseBlocks(lines) {
    var out = [], i = 0;
    function isBlank(l) { return !l || !l.trim(); }
    while (i < lines.length) {
      var line = lines[i], m;
      if (isBlank(line)) { i++; continue; }
      if ((m = /^ {0,3}(`{3,}|~{3,})\s*([\w+#.-]*).*$/.exec(line))) {
        var fence = m[1], body = []; i++;
        while (i < lines.length && !new RegExp("^ {0,3}" + fence[0] + "{" + fence.length + ",}\\s*$").test(lines[i])) body.push(lines[i++]);
        i++;
        out.push({ t: "code", lang: m[2] || "", v: body.join("\n") });
        continue;
      }
      // A marker alone on its line is an empty heading or list item (as in CommonMark), so a block just started keeps its kind.
      if ((m = /^ {0,3}(#{1,6})(?:\s+(.*?))?(?:\s+#+)?\s*$/.exec(line))) { out.push(aligned({ t: "h", level: m[1].length, c: parseInline(m[2] || "") })); i++; continue; }
      if (/^ {0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) { out.push({ t: "hr" }); i++; continue; }
      if (/^ {0,3}>/.test(line)) {
        var q = [];
        while (i < lines.length && !isBlank(lines[i]) && (/^ {0,3}>/.test(lines[i]) || q.length)) { q.push(lines[i].replace(/^ {0,3}> ?/, "")); i++; }
        // A callout as GitHub writes it: "> [!NOTE]" first, then its text (the kind's line is no text of its own).
        var callout = /^\[!(note|tip|warning|caution)\]\s*$/i.exec(q[0]);
        var toggle = /^\[!toggle\]([-+]?)\s*(.*)$/i.exec(q[0]);
        if (toggle) { out.push({ t: "quote", toggle: toggle[1] || "-", title: parseInline(toggle[2]), c: parseBlocks(q.slice(1)) }); continue; }
        out.push(callout ? { t: "quote", callout: callout[1].toLowerCase(), c: parseBlocks(q.slice(1)) } : { t: "quote", c: parseBlocks(q) });
        continue;
      }
      if (line.indexOf("|") >= 0 && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(lines[i + 1])) {
        var sepWidths = splitRow(lines[i + 1]).map(function (a) { var n = (a.match(/-/g) || []).length; return n >= 12 ? "extra" : n >= 9 ? "wide" : n >= 6 ? "medium" : n >= 4 ? "narrow" : null; });
        var head = splitRow(line), align = splitRow(lines[i + 1]).map(function (a) {
          return /^:-+:$/.test(a) ? "center" : /-:$/.test(a) ? "right" : /^:-/.test(a) ? "left" : null; });
        // a width someone dragged: "[]{.col-230}" (px) before the heading's words
        head = head.map(function (cell, k) { return cell.replace(/^\[\]\{\.col-(\d{2,4})\}\s*/, function (_, px) { sepWidths[k] = +px; return ""; }); });
        i += 2;
        var rows = [];
        while (i < lines.length && !isBlank(lines[i]) && lines[i].indexOf("|") >= 0) rows.push(splitRow(lines[i++]));
        // a column's width rides the dashes of its separator: --- auto, ---- narrow, ------ medium, --------- wide, ------------ extra wide
        out.push({ t: "table", align: align, widths: sepWidths, head: head.map(parseInline), rows: rows.map(function (r) {
          var cells = []; for (var k = 0; k < head.length; k++) cells.push(parseInline(r[k] || "")); return cells; }) });
        continue;
      }
      if ((m = /^( {0,3})([-+*]|\d{1,9}[.)])(\s+|$)/.exec(line))) {
        var ordered = /\d/.test(m[2]), start = ordered ? parseInt(m[2], 10) : 1, items = [];
        var marker = ordered ? /^( {0,3})(\d{1,9}[.)])(\s+|$)(.*)$/ : /^( {0,3})([-+*])(\s+|$)(.*)$/;
        while (i < lines.length) {
          var lm = marker.exec(lines[i]);
          if (!lm) break;
          var indent = lm[1].length + lm[2].length + Math.min(lm[3].length, 4), body2 = [lm[4]]; i++;
          while (i < lines.length) {
            var l2 = lines[i];
            if (isBlank(l2)) {
              var ahead = i + 1;
              while (ahead < lines.length && isBlank(lines[ahead])) ahead++; // code in an item may hold several in a row
              var nx = lines[ahead];
              if (nx !== undefined && /^\s+/.test(nx) && nx.search(/\S/) >= indent) { body2.push(""); i++; continue; }
              break;
            }
            if (l2.search(/\S/) >= indent) { body2.push(l2.slice(indent)); i++; continue; }
            if (marker.test(l2) || /^ {0,3}([-+*]|\d{1,9}[.)])\s+/.test(l2)) break;
            if (/^ {0,3}(#{1,6}\s|>|```|~~~)/.test(l2)) break;
            body2.push(l2); i++; // lazy continuation
          }
          var item = { c: null };
          var tm = /^\[([ xX])\](\s+|$)/.exec(body2[0]);
          if (tm) { item.task = true; item.checked = tm[1] !== " "; body2[0] = body2[0].slice(tm[0].length); }
          item.c = parseBlocks(body2);
          items.push(item);
          if (i < lines.length && isBlank(lines[i]) && marker.test(lines[i + 1] || "")) i++;
        }
        out.push({ t: "list", ordered: ordered, start: start, items: items });
        continue;
      }
      var para = [];
      while (i < lines.length && !isBlank(lines[i]) && !/^ {0,3}(#{1,6}\s|>|```|~~~|([-*_])(\s*\2){2,}\s*$)/.test(lines[i]) &&
        !(para.length && /^ {0,3}([-+*]|1[.)])\s+/.test(lines[i]))) para.push(lines[i++]);
      if (i < lines.length && para.length === 1 && /^ {0,3}(=+|-+)\s*$/.test(lines[i])) {
        out.push({ t: "h", level: lines[i].trim()[0] === "=" ? 1 : 2, c: parseInline(para[0].trim()) }); i++; continue;
      }
      if (!para.length) { para.push(lines[i++]); }
      var note = /^ {0,3}\[\^([\w-]{1,32})\]:[ \t]?/.exec(para[0]); // a footnote's text: "[^1]: …"
      if (note) { para[0] = para[0].slice(note[0].length); out.push({ t: "fndef", id: note[1], c: parseInline(para.join("\n").trim()) }); continue; }
      out.push(aligned({ t: "p", c: parseInline(para.join("\n").trim()) }));
    }
    return out;
  }

  function parse(text) {
    return parseBlocks(String(text || "").replace(/\r\n?/g, "\n").replace(/\t/g, "    ").split("\n"));
  }

  /** Markdown longer than `most` characters as several of at most that: cut between lines, a line longer than that
   *  between words, a run without a space anywhere. Code stays code and a table keeps its head in each. */
  function cut(text, most) {
    text = text.replace(/\r\n?/g, "\n");
    if (text.length <= most) return [text];
    var pieces = [], lines = [], size = 0, fence = null, head = [];
    var room = Math.floor(most * 0.9); // the rest is for a fence's end
    function begin(first) { size = first.join("\n").length; lines = size < room / 3 ? first : []; if (!lines.length) size = 0; }
    function end() {
      if (lines.join("").trim()) pieces.push(lines.concat(fence ? fence.mark : []).join("\n"));
      begin(fence ? [fence.line] : head.slice());
    }
    text.split("\n").forEach(function (line, i, all) {
      var opens = /^ {0,3}(`{3,}|~{3,})/.exec(line), long = line.length > room / 2;
      if (line.indexOf("|") < 0) head = [];
      while (line) {
        var part = line, left = room - size;
        if (line.length > left && long) {
          var at = line.lastIndexOf(" ", left);
          if (at < left / 2) at = left;
          if (/[\ud800-\udbff]/.test(line[at - 1])) at--; // both halves of a character stay together
          part = line.slice(0, Math.max(at, 0));
        }
        if (lines.length && (size + part.length > room || !part)) { end(); continue; }
        lines.push(part); size += part.length + 1;
        line = line.slice(part.length);
        if (line && !fence) line = line.replace(/^ /, "");
        if (line) end();
      }
      if (!all[i]) { lines.push(""); size++; }
      if (!fence && opens) fence = { line: all[i], mark: opens[1] };
      else if (fence && opens && all[i].trim().indexOf(fence.mark) === 0 && !all[i].trim().replace(/[`~]/g, "")) fence = null;
      else if (!fence && i && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(all[i]) && all[i - 1].indexOf("|") >= 0 && all[i].indexOf("|") >= 0) head = [all[i - 1], all[i]];
    });
    if (lines.join("").trim()) pieces.push(lines.join("\n"));
    return pieces;
  }

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function safeHref(u) { return /^(https?:|mailto:|#)/i.test(u) ? u : "#"; }
  var COLORS = ["gray", "red", "orange", "yellow", "green", "teal", "blue", "purple", "pink"];
  function spanClass(cls) {
    return cls.filter(function (c) { return c === "underline" || c === "sug-ins" || c === "sug-del" || COLORS.indexOf(c) >= 0 || COLORS.indexOf(c.replace(/^bg-/, "")) >= 0; })
      .map(function (c) { return "md-" + c; }).join(" ");
  }
  function sizeOf(cls) { var size = +(/(?:^|\s)fs-(\d{1,2})(?:\s|$)/.exec(cls.join(" ")) || [])[1]; return size >= 6 && size <= 96 ? size : 0; } // points
  function spanHtml(n, src) {
    var script = n.cls.indexOf("sup") >= 0 ? "sup" : n.cls.indexOf("sub") >= 0 ? "sub" : "", size = sizeOf(n.cls);
    var cls = [spanClass(n.cls), size ? "md-fs-" + size : ""].filter(Boolean).join(" "), inner = inlineHtml(n.c, src);
    if (script) inner = "<" + script + ">" + inner + "</" + script + ">";
    return cls ? '<span class="' + cls + '"' + (size ? ' style="font-size:' + size + 'pt"' : "") + ">" + inner + "</span>" : inner;
  }
  function chipText(n, fmtDate) {
    if (n.kind === "date") return fmtDate ? fmtDate(n.v) : n.v;
    if (n.kind === "mention") return "@" + n.v;
    return n.v;
  }
  function plain(nodes) { return (nodes || []).map(function (n) { return n.t === "chip" ? chipText(n) : n.v != null ? n.v : n.c ? plain(n.c) : n.alt || ""; }).join(""); }
  function slug(s) { return plain(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "section"; }

  // opts: {chip(n) -> html} for the live doc's chips (else they are plain words).
  var O = {};
  function inlineHtml(nodes, src) {
    return nodes.map(function (n) {
      switch (n.t) {
        case "text": return esc(n.v);
        case "mark": return "<mark>" + inlineHtml(n.c, src) + "</mark>";
        case "span": return spanHtml(n, src);
        case "chip": return O.chip ? O.chip(n) : esc(chipText(n, O.date));
        case "code": return "<code>" + esc(n.v) + "</code>";
        case "strong": return "<strong>" + inlineHtml(n.c, src) + "</strong>";
        case "em": return "<em>" + inlineHtml(n.c, src) + "</em>";
        case "del": return "<del>" + inlineHtml(n.c, src) + "</del>";
        case "br": return "<br>";
        case "link": return '<a href="' + esc(safeHref(n.href)) + (/^#/.test(n.href) ? '">' : '" target="_blank" rel="noopener noreferrer">') + inlineHtml(n.c, src) + "</a>";
        case "img":
          if (isVideo(n.src)) return '<video controls preload="metadata" contenteditable="false" src="' + esc(src ? src(n.src) || "" : n.src) + '" data-src="' + esc(n.src) + '" aria-label="' + esc(n.alt) +
            '" data-md="' + esc(imgMd(n)) + '"></video>';
          return '<img src="' + esc(src ? src(n.src) || "" : n.src) + '" data-src="' + esc(n.src) + '" alt="' + esc(n.alt) + '"' + (n.title ? ' title="' + esc(n.title) + '"' : "") + ">";
        // a footnote's mark: one piece (data-md, its source) that links to the footnote's text
        case "fnref": return '<sup class="fn-ref" data-md="[^' + n.id + ']" contenteditable="false"><a href="#fn-' + n.id + '">' + esc(n.id) + "</a></sup>";
      }
      return "";
    }).join("");
  }

  function html(ast, src, opts) {
    var seen = Object.create(null), was = O; // a heading may be "Constructor"
    O = opts || {};
    try { return htmlOf(ast, src, seen); } finally { O = was; }
  }
  function htmlOf(ast, src, seen) {
    function side(b) { // single spacing is 1.15 of the letters' size
      var css = (b.align ? "text-align:" + b.align + ";" : "") + (b.spacing ? "line-height:" + Math.round(b.spacing * 1.15) / 100 + ";" : "");
      return (css ? ' style="' + css.slice(0, -1) + '"' : "") + (b.spacing ? ' data-spacing="' + b.spacing + '"' : "");
    }
    return ast.map(function blk(b) {
      switch (b.t) {
        case "h":
          var id = slug(b.c); if (seen[id]) id += "-" + (++seen[id]); else seen[id] = 1;
          return "<h" + b.level + ' id="' + esc(id) + '"' + side(b) + ">" + inlineHtml(b.c, src) + "</h" + b.level + ">";
        case "p":
          var pic = picture(b);
          return pic && (pic.width || pic.align || pic.img.title) ? pictureHtml(pic, src) : "<p" + side(b) + ">" + inlineHtml(b.c, src) + "</p>";
        case "fndef": return '<p class="fn-def" id="fn-' + b.id + '"><span class="fn-num" data-md="[^' + b.id + ']:" contenteditable="false">' + esc(b.id) + "</span> " + inlineHtml(b.c, src) + "</p>";
        case "hr": return "<hr>";
        case "code":
          var w = O.widget && O.widget(b.lang, b.v);
          return w || '<pre><code data-lang="' + esc(b.lang) + '">' + esc(b.v) + "</code></pre>";
        case "quote":
          if (b.toggle) return toggleHtml(b, src, b.c.map(blk).join(""));
          return "<blockquote" + (b.callout ? ' class="callout" data-callout="' + b.callout + '"' : "") + ">" + b.c.map(blk).join("") + "</blockquote>";
        case "list":
          var tag = b.ordered ? "ol" : "ul";
          return "<" + tag + (b.ordered && b.start !== 1 ? ' start="' + b.start + '"' : "") + ">" + b.items.map(function (it) {
            var inner = it.c.length === 1 && it.c[0].t === "p" ? inlineHtml(it.c[0].c, src) : it.c.map(blk).join("");
            return it.task ? '<li class="task' + (it.checked ? " done" : "") + '"><input type="checkbox"' + (O.live ? "" : " disabled") + (it.checked ? " checked" : "") + ">" + inner + "</li>" : "<li>" + inner + "</li>";
          }).join("") + "</" + tag + ">";
        case "table":
          var al = function (k, px) { // px: a dragged width, on the heading
            var css = (b.align[k] ? "text-align:" + b.align[k] + ";" : "") + (px ? "width:" + px + "px;min-width:" + px + "px;" : "");
            return css ? ' style="' + css.slice(0, -1) + '"' : "";
          };
          var px = function (k) { return typeof b.widths[k] === "number" ? b.widths[k] : 0; };
          var cw = function (k) { return px(k) ? ' data-col="' + px(k) + '"' : b.widths[k] ? ' class="cw-' + b.widths[k] + '"' : ""; };
          return "<table><thead><tr>" + b.head.map(function (c, k) { return "<th" + cw(k) + al(k, px(k)) + ">" + inlineHtml(c, src) + "</th>"; }).join("") +
            "</tr></thead><tbody>" + b.rows.map(function (r) { return "<tr>" + r.map(function (c, k) { return "<td" + al(k) + ">" + inlineHtml(c, src) + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody></table>";
      }
      return "";
    }).join("\n");
  }

  /** A paragraph that is one picture: {img, width: percent or 0, align: "", "center" or "right"}; null: something else. */
  function picture(b) {
    var only = b.t === "p" && b.c.length === 1 ? b.c[0] : null, marks = only && only.t === "span" ? only.cls : [];
    if (only && only.t === "span") only = only.c.length === 1 ? only.c[0] : null;
    if (!only || only.t !== "img") return null;
    var width = marks.map(function (c) { return +(/^w-(\d{1,3})$/.exec(c) || [])[1]; }).filter(Boolean)[0] || 0;
    return { img: only, width: Math.min(100, width), align: marks.indexOf("center") >= 0 ? "center" : marks.indexOf("right") >= 0 ? "right" : "" };
  }
  function imgMd(img) { return "![" + img.alt + "](" + img.src + (img.title ? ' "' + img.title + '"' : "") + ")"; }
  function pictureHtml(p, src) {
    var marks = [p.width ? ".w-" + p.width : "", p.align ? "." + p.align : ""].filter(Boolean).join(" "), cls = ' class="pic' + (p.align ? " pic-" + p.align : "") + '">';
    var whole = 'data-md="' + esc(marks ? "[" + imgMd(p.img) + "]{" + marks + "}" : imgMd(p.img)) + '"';
    var img = inlineHtml([p.img], src).replace(/data-md="[^"]*"/, function () { return whole; }) // a string would read "$`" in the words as a pattern
      .replace(/^<(img|video)/, "<$1" + (marks ? ' data-pic="' + marks + '"' : "") + (p.width ? ' style="width:' + p.width + '%"' : "")), words = esc(p.img.title || "");
    if (!O.chip) return "<figure" + cls + img + (words ? "<figcaption>" + words + "</figcaption>" : "") + "</figure>";
    return "<p" + cls + img + (words ? '<span class="pic-cap" data-ui="" contenteditable="false">' + words + "</span>" : "") + "</p>"; // the live doc: one line, edited in place
  }
  function toggleHtml(b, src, inner) {
    var words = inlineHtml(b.title, src);
    if (!O.chip) return "<details" + (b.toggle === "+" ? " open" : "") + "><summary>" + words + "</summary>" + inner + "</details>";
    return '<blockquote class="toggle' + (b.toggle === "+" ? " is-open" : "") + '" data-toggle="' + b.toggle + '"><button type="button" class="toggle-chev" data-ui="" contenteditable="false" aria-expanded="' + (b.toggle === "+") + '"></button>' +
      '<p class="toggle-title">' + (words || "<br>") + "</p>" + inner + "</blockquote>";
  }

  /** The doc's headings 1-3 with the ids the HTML view gives them: [{level, text, id}], for a table of contents. */
  function headings(ast) {
    var seen = Object.create(null), out = [];
    ast.forEach(function (b) {
      if (b.t !== "h") return;
      var id = slug(b.c); if (seen[id]) id += "-" + (++seen[id]); else seen[id] = 1;
      if (b.level <= 3) out.push({ level: b.level, text: plain(b.c), id: id });
    });
    return out;
  }
  /** A table of contents as Markdown: a nested list of links to the headings (the Markdown export's form of ```toc). */
  function tocMd(ast) {
    var list = headings(ast), top = Math.min.apply(null, list.map(function (x) { return x.level; }).concat([3]));
    return list.map(function (x) { return "  ".repeat(x.level - top) + "- [" + x.text.replace(/[\[\]\\]/g, "\\$&") + "](#" + x.id + ")"; }).join("\n");
  }

  window.md = { parse: parse, cut: cut, parseInline: parseInline, html: html, inline: function (nodes, src, opts) {
    var was = O; O = opts || {}; try { return inlineHtml(nodes, src); } finally { O = was; } }, plain: plain, slug: slug, chipText: chipText, COLORS: COLORS,
    headings: headings, tocMd: tocMd, picture: picture, sizeOf: sizeOf };
})();
