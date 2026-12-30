/* What a doc leaves as: Word (word.js), PDF, Markdown, a web page, plain text. Each takes the whole doc or the tab in view,
 * its pictures with it, and wears the doc's fonts and design system; what the format cannot hold is said once it is made.
 *
 * window.docExports(doc) -> [{id, icon, label, run}]. doc: {T, lang, live, page, view, tabs(), tab(), tabMd(tab), title(list),
 *   settings(), suggestions(), placeOf(href, tab), formatDate, imageUrl(path) -> promise of a data address or "",
 *   fillCells(root): a fill around all of a cell's words is the cell's, ready() -> promise (what is typed kept, the other tabs read again), ask(label, undefined, yes, other)} */
(function () {
  "use strict";
  var PAGE_WIDTH = 794, PAGE_HEIGHT = 1123, PAGE_ROOM = PAGE_HEIGHT - 152; // A4 at 96 dpi; what its margins leave
  var LOOKS = ["head-serif", "body-serif", "doc-worn"]; // the page's classes its content is drawn by
  var CODE = /(^ {0,3}(`{3,}|~{3,})[\s\S]*?(?:^ {0,3}\2[`~]*[ \t]*$|$(?![\s\S]))|(`+)[^`\n]+?\3(?!`))/gm;
  var CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g;

  /** change(text) on what of a Markdown text is no code. */
  function outsideCode(text, change) {
    var out = "", from = 0;
    text.replace(CODE, function (code) { var at = arguments[arguments.length - 2]; out += change(text.slice(from, at)) + code; from = at + code.length; return code; });
    return out + change(text.slice(from));
  }
  /** Markdown for elsewhere: chips are words, pictures are in it (urls: path -> data address), a ```toc is the list it shows,
   *  marks that hold nothing go, an address that could run something leads nowhere. */
  function portable(text, urls, formatDate) {
    var md = window.md, list = md.tocMd(md.parse(text));
    text = text.replace(/^(`{3,}|~{3,})[ \t]*toc[ \t]*\n[\s\S]*?^\1[ \t]*$/gim, function () { return list; });
    return outsideCode(text, function (words) {
      return words.replace(/(\|\s*)\[\]\{\.(?:col-\d+|bg-[a-z]+)\} ?/g, "$1")
        .replace(/\{\{(?:date:\d{4}-\d{2}-\d{2}|@[^{}\n]{1,80}|select:[^{}=\n]{1,60}=[^{}\n]{0,80})\}\}/g, function (chip) { return md.chipText(md.parseInline(chip)[0], formatDate); })
        .replace(/!(\[[^\]\n]*\])\(\s*<?doc:[\w-]+\.(?:mp4|webm)>?(?:\s+"[^"\n]*")?\s*\)/g, "$1") // a video is not in the file: its name stands for it
        .replace(/\]\(\s*<?([^\s)>]+)>?/g, function (all, address) {
          if (urls[address]) return "](" + urls[address];
          return /^[a-z][a-z0-9+.-]*:/i.test(address) && !/^(https?|mailto|doc):|^data:image\//i.test(address) ? "](#" : all;
        });
    });
  }
  /** The words alone: a table's cells apart by tabs, list marks and check boxes kept, a link's address after its words. */
  function plainText(tree, formatDate) {
    var md = window.md;
    function words(nodes) {
      return nodes.map(function (n) {
        if (n.t === "br") return "\n";
        if (n.t === "chip") return md.chipText(n, formatDate);
        if (n.t === "fnref") return "[" + n.id + "]";
        if (n.t === "img") return "[" + (n.alt || n.title || "") + "]";
        if (n.t === "link") { var said = words(n.c); return said + (/^(https?|mailto):/i.test(n.href) && n.href !== said ? " (" + n.href + ")" : ""); }
        return n.v != null ? n.v : words(n.c || []);
      }).join("");
    }
    function indent(text, by) { return text.replace(/\n(?=.)/g, "\n" + by); }
    function block(b) {
      switch (b.t) {
        case "h": case "p": return words(b.c);
        case "fndef": return "[" + b.id + "] " + words(b.c);
        case "hr": return "----------";
        case "code": return /^toc$/i.test(b.lang) ? md.headings(tree).map(function (head) { return "  ".repeat(head.level - 1) + head.text; }).join("\n") : b.v;
        case "quote": return (b.toggle ? words(b.title) + "\n" : "") + "  " + indent(blocks(b.c), "  ");
        case "list": return b.items.map(function (item, i) {
          var mark = item.task ? (item.checked ? "[x] " : "[ ] ") : b.ordered ? b.start + i + ". " : "- ";
          return mark + indent(item.c.map(block).join("\n"), "  ");
        }).join("\n");
        case "table": return [b.head].concat(b.rows).map(function (row) { return row.map(function (cell) { return words(cell).replace(/\s+/g, " "); }).join("\t"); }).join("\n");
      }
      return "";
    }
    function blocks(list) { return list.map(block).join("\n\n"); }
    return blocks(tree) + "\n";
  }

  window.docExports = function (doc) {
    var kit = window.kit, h = kit.h, md = window.md, WG = window.docWidgets, hm = window.hermes, T = doc.T;

    // ---------------------------------------------------------------- what goes out: {text, tree, title, pictures, lost}
    /** The tabs as one Markdown: a link to a place in them names that heading as the export has it. */
    function textOf(list) {
      function joined(texts) { return list.length === 1 ? texts[0] : list.map(function (t, i) { return "# " + t.title + "\n\n" + texts[i]; }).join("\n\n"); }
      var texts = list.map(doc.tabMd), ids = md.headings(md.parse(joined(texts))).map(function (head) { return head.id; }), named = list.length > 1 ? 1 : 0, first = {}, count = 0;
      list.forEach(function (t, i) { first[t.id] = count + named; count += named + md.headings(md.parse(texts[i])).length; }); // each tab's title is a heading before its own
      return joined(texts.map(function (text, i) {
        return text.replace(/\]\((#[^)\s]+)\)/g, function (all, href) {
          var place = doc.placeOf(href, list[i]), id = place && place.tab.id in first && ids[first[place.tab.id] + place.nth];
          return id ? "](#" + id + ")" : all;
        });
      }));
    }
    function measured(url) {
      return new Promise(function (resolve) {
        var image = new Image();
        image.onload = function () { resolve({ url: url, width: image.naturalWidth || 600, height: image.naturalHeight || 400, image: image }); };
        image.onerror = function () { resolve(null); };
        image.src = url;
      });
    }
    /** Every picture of the tree, those of tabs not opened yet too: path -> {url (data), width, height, image}; left out: one from the web or gone. */
    async function picturesOf(tree) {
      var paths = Object.create(null), found = Object.create(null), videos = Object.create(null); // by the doc's own names: no "constructor" is there before it is put in
      md.html(tree, function (path) { paths[path] = 1; return ""; });
      await Promise.all(Object.keys(paths).map(async function (path) {
        var url = await doc.imageUrl(path), video = /^data:video\//.test(url), picture = url && !video && await measured(url);
        if (video) videos[path] = url;
        if (picture) found[path] = picture;
      }));
      return { found: found, videos: videos, missing: Object.keys(paths).length - Object.keys(found).length - Object.keys(videos).length };
    }
    async function gather() {
      var tabs = doc.tabs(), list = tabs;
      if (tabs.length > 1) {
        var all = await doc.ask(T.exportWhich, undefined, T.allTabs, T.thisTab);
        if (!all) return null;
        if (all === "other") list = [doc.tab()];
      }
      busy(true);
      await doc.ready();
      list = doc.tabs().filter(function (t) { return list.some(function (one) { return one.id === t.id; }); });
      var text = textOf(list), tree = md.parse(text), pictures = await picturesOf(tree), lost = [];
      if (doc.suggestions().some(function (s) { return !s.tab || list.some(function (t) { return t.id === s.tab; }); })) lost.push(T.lostSuggestions);
      return { text: text, tree: tree, title: doc.title(list), pictures: pictures.found, videos: pictures.videos, missing: pictures.missing, lost: lost };
    }
    /** One export: make(what) -> {data, type}, or null; what the file lacks is said after it. */
    function exporting(ending, make) {
      return async function () {
        try {
          var what = await gather();
          if (!what) return;
          var made = await make(what);
          kit.download(kit.slug(what.title) + "." + ending, made.data, made.type);
          if (ending !== "html" && Object.keys(what.videos).length) what.lost.push(T.lostVideos);
          if (what.lost.length) kit.toast(what.lost.join(" "), 9000);
        } catch (e) { kit.toast(String(e && e.message || e), 0, "error"); } finally { busy(false); }
      };
    }
    function busy(on) {
      var veil = document.querySelector(".doc-busy");
      if (on && !veil) document.body.appendChild(h("div", { "class": "kit-empty doc-busy", text: T.building }));
      if (!on && veil) veil.remove();
    }
    var libraries = {};
    function library(name, global) {
      if (window[global]) return Promise.resolve(window[global]);
      if (!hm || !hm.vendor) return Promise.reject(new Error(T.noLib));
      return (libraries[name] = libraries[name] || hm.vendor(name).then(function (source) {
        (0, eval)(source + "\n//# sourceURL=vendor/" + name);
        if (!window[global]) throw new Error(T.noLib);
        return window[global];
      }).catch(function (error) { delete libraries[name]; throw error; })); // a failed load is asked for again the next time
    }

    // ---------------------------------------------------------------- the doc as HTML, for the web page and the PDF
    async function formulasReady(tree) { // the formula drawer loads on first use
      if (WG.ready() || !doc.live || !hm.vendor || !codeBlocks(tree, /^(latex|math|tex)$/i).length) return;
      await new Promise(function (resolve) { WG.html("latex", "x", { vendor: hm.vendor, redraw: resolve, bare: true }); setTimeout(resolve, 5000); });
    }
    function codeBlocks(tree, langs) {
      var found = [];
      (function walk(list) {
        list.forEach(function (b) {
          if (b.t === "code" && langs.test(b.lang || "")) found.push(b);
          else if (b.t === "quote") walk(b.c);
          else if (b.t === "list") b.items.forEach(function (item) { walk(item.c); });
        });
      })(tree);
      return found;
    }
    function contentHtml(what, plays) { // plays: the file can play a video; elsewhere its name stands for it
      var box = document.createElement("template");
      box.innerHTML = md.html(what.tree, function (path) { return (what.pictures[path] || {}).url || ""; }, { date: doc.formatDate,
        widget: function (lang, source) { return WG.html(lang, source, { bare: true, headings: md.headings(what.tree), labels: T.wLabels }); } }).replace(CONTROL, "");
      box.content.querySelectorAll('img[src=""]').forEach(function (image) { // a picture not at hand: its address, never fetched by the file
        var path = image.getAttribute("data-src"), words = image.alt || path;
        image.replaceWith(/^https?:/i.test(path) ? h("a", { href: path, target: "_blank", rel: "noopener noreferrer", text: words }) : h("span", { text: "[" + words + "]" }));
      });
      box.content.querySelectorAll("video").forEach(function (video) {
        var url = plays && what.videos[video.getAttribute("data-src")];
        if (!url) return video.replaceWith(h("span", { text: "[" + video.getAttribute("aria-label") + "]" }));
        video.src = url; ["data-src", "data-md", "contenteditable"].forEach(function (name) { video.removeAttribute(name); });
      });
      box.content.querySelectorAll("img").forEach(function (image) { image.removeAttribute("data-src"); });
      doc.fillCells(box.content);
      return box.innerHTML;
    }
    /** The page's rules. A `font: … var()` beside another font property reads back empty, so who uses this names the font itself. */
    function pageCss() {
      return Array.prototype.map.call(document.styleSheets, function (sheet) {
        try { return Array.prototype.map.call(sheet.cssRules, function (rule) { return rule.cssText; }).join("\n"); } catch (e) { return ""; }
      }).join("\n");
    }
    function lookClasses() { return LOOKS.filter(function (name) { return doc.page.classList.contains(name); }).join(" "); }
    /** The article the content is drawn in, dressed as the doc's page is. */
    function article(cls) {
      var el = h("article", { "class": "doc-prose " + lookClasses() + (cls ? " " + cls : "") }), theme = doc.page.getAttribute("data-theme");
      if (theme) el.setAttribute("data-theme", theme);
      return el;
    }
    async function webPage(what) {
      await formulasReady(what.tree);
      var el = article(), ground = lookClasses().indexOf("doc-worn") >= 0 && doc.view.style.background;
      el.innerHTML = contentHtml(what, true);
      if (what.missing) what.lost.push(T.lostPictures);
      return { type: "text/html", data: '<!doctype html><html lang="' + doc.lang + '"' + (doc.settings().wide ? ' class="doc-wide"' : "") + '><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
        "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; img-src data:; media-src data:; font-src data:; style-src 'unsafe-inline'\">" +
        "<title>" + kit.esc(what.title) + "</title><style>" + pageCss().replace(/<\//g, "<\\/") + "body{font:400 var(--size-body)/1.5 var(--font-sans);padding:40px 24px" + (ground ? ";background:" + ground : "") + "}</style></head><body>" + el.outerHTML + "</body></html>" };
    }

    // ---------------------------------------------------------------- PDF: A4 pages, each a picture of what it holds (SVG foreignObject)
    /** Light colours on paper whatever the viewer's theme; the accent and the font stay the theme's, and a design system's go over them. */
    function paperSheet() {
      var theme = kit.hostTheme() || {}, ground = doc.view.style.background;
      return ".doc-pdfpage{font-family:var(--font-sans);color-scheme:light;--color-bg:#fff;--color-fg:#0f1720;--color-fg-secondary:#334155;--color-fg-muted:#64748b;--color-border-line:#e2e8f0;--color-border-strong:#cbd5e1;--color-hover:rgba(0,0,0,.05);" +
        "--color-bad:#c92a2a;--color-ok:#237a35;--color-warn:#946200;--color-accent:" + (theme.accent || "#0d9488") + (theme.font ? ";--font-sans:" + theme.font : "") + "}" +
        pageCss().replace(/]]>/g, "") + ".doc-pdfpage.doc-worn{color:var(--color-fg)" + (ground ? ";background:" + ground : "") + "}";
    }
    function offscreen(el, use) {
      var holder = h("div", { style: "position:fixed;left:-30000px;top:0" }, [el]);
      document.body.appendChild(holder);
      try { return use(); } finally { holder.remove(); }
    }
    /** Where a block taller than a page may be cut: under a line of text, a row, a picture. room: what is left of the first page. */
    function cutsOf(el, height, room) {
      var top = el.getBoundingClientRect().top, spans = [], cuts = [], from = 0;
      function add(rect) { if (rect.height && rect.height < PAGE_ROOM) spans.push([rect.top - top, rect.bottom - top]); }
      el.querySelectorAll("tr, img, svg, input").forEach(function (part) { add(part.getBoundingClientRect()); });
      var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), range = document.createRange();
      while (walker.nextNode()) { range.selectNodeContents(walker.currentNode); Array.prototype.forEach.call(range.getClientRects(), add); }
      while (height - from > room) {
        var to = from + room, moved = true;
        while (moved) { moved = false; spans.forEach(function (span) { if (span[0] < to - 0.5 && span[1] > to + 0.5 && span[0] > from + 1) { to = span[0]; moved = true; } }); }
        cuts.push([from, to]);
        from = to; room = PAGE_ROOM;
      }
      cuts.push([from, height]);
      return cuts;
    }
    /** The pages' HTML: whole blocks after one another; a heading goes with what follows it. */
    function pagesOf(what) {
      var probe = article("doc-pdfpage"), pages = [], current = [], used = 0;
      probe.style.height = "auto";
      probe.innerHTML = contentHtml(what);
      probe.querySelectorAll("details").forEach(function (toggle) { toggle.open = true; }); // paper opens nothing
      function turn(carried) { if (current.length) pages.push(current); current = carried || []; used = 0; }
      return offscreen(probe, function () {
        var blocks = Array.prototype.slice.call(probe.children).map(function (el) {
          var style = getComputedStyle(el), margins = [parseFloat(style.marginTop), parseFloat(style.marginBottom)];
          return { el: el, above: margins[0], height: el.getBoundingClientRect().height + margins[0] + margins[1] };
        });
        blocks.forEach(function (block, i) {
          var html = block.el.outerHTML, next = blocks[i + 1], heading = /^H[1-6]$/.test(block.el.tagName);
          var needs = block.height + (heading && next ? Math.min(next.height, 120) : 0);
          if (used + needs > PAGE_ROOM && (block.height <= PAGE_ROOM || PAGE_ROOM - used < 200)) turn();
          if (block.height <= PAGE_ROOM) { current.push(html); used += block.height; return; }
          var tall = block.el.getBoundingClientRect().height;
          cutsOf(block.el, tall, PAGE_ROOM - used - block.above).forEach(function (cut, piece) {
            if (piece) turn();
            var above = piece ? 0 : block.above;
            var below = cut[1] === tall ? block.height - block.above - tall : 0;
            current.push('<div style="overflow:hidden;height:' + (cut[1] - cut[0]) + "px;margin:" + above + "px 0 " + below + 'px"><div style="margin-top:' + -cut[0] + 'px"><div style="margin-top:' + -block.above + 'px;display:flow-root">' + html + "</div></div></div>");
            used += cut[1] - cut[0] + above + below;
          });
        });
        turn();
        return pages.map(function (page) { return page.join(""); });
      });
    }
    /** A piece of the doc as a canvas, twice as sharp as it is wide. */
    function shoot(el, sheet, width, height) {
      return new Promise(function (resolve, reject) {
        el.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");
        var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height + '"><foreignObject width="100%" height="100%">' +
          '<style xmlns="http://www.w3.org/1999/xhtml"><![CDATA[' + sheet + "]]></style>" + new XMLSerializer().serializeToString(el) + "</foreignObject></svg>";
        var image = new Image();
        image.onload = function () { resolve(canvasOf(image, width * 2, height * 2, "#fff")); };
        image.onerror = function () { reject(new Error(T.pictureFailed)); };
        image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
      });
    }
    function canvasOf(image, width, height, ground) {
      var canvas = h("canvas", { width: width, height: height }), pen = canvas.getContext("2d");
      if (ground) { pen.fillStyle = ground; pen.fillRect(0, 0, width, height); }
      pen.drawImage(image, 0, 0, width, height);
      return canvas;
    }
    async function pdfFile(what) {
      var PDFLib = await library("pdf-lib.min.js", "PDFLib"), pdf = await PDFLib.PDFDocument.create();
      await formulasReady(what.tree);
      pdf.setTitle(what.title); pdf.setCreator("Hermes Artifacts"); pdf.setLanguage(doc.lang);
      var sheet = paperSheet(), pages = pagesOf(what);
      for (var i = 0; i < pages.length; i++) {
        var el = article("doc-pdfpage");
        el.innerHTML = pages[i];
        var jpg = await pdf.embedJpg((await shoot(el, sheet, PAGE_WIDTH, PAGE_HEIGHT)).toDataURL("image/jpeg", 0.9));
        pdf.addPage([595.28, 841.89]).drawImage(jpg, { x: 0, y: 0, width: 595.28, height: 841.89 });
      }
      what.lost.push(T.lostPdf);
      if (what.missing) what.lost.push(T.lostPictures);
      return { data: new Blob([await pdf.save()], { type: "application/pdf" }), type: "application/pdf" };
    }

    // ---------------------------------------------------------------- Word
    function bytesOf(dataUrl) { return Uint8Array.from(atob(dataUrl.split(",")[1]), function (c) { return c.charCodeAt(0); }); }
    /** Word has no chart, drawing or formula of ours: each goes in as a picture. Code block -> {bytes, ext, width, height, alt, caption}. */
    async function widgetPictures(tree) {
      var out = new Map(), found = codeBlocks(tree, /^(chart|svg|latex|math|tex)$/i), sheet = found.length ? paperSheet() : "";
      await formulasReady(tree);
      for (var i = 0; i < found.length; i++) {
        var b = found[i], math = !/^(chart|svg)$/i.test(b.lang);
        try {
          if (math && !WG.ready()) continue;
          var box = h("article", { "class": "doc-prose doc-pdfpage", style: "display:inline-block;height:auto;overflow:visible;width:" + (math ? "auto" : "640px") + ";padding:" + (math ? "4px 10px" : "0") });
          box.innerHTML = WG.html(b.lang, b.v, { bare: true }) || "";
          if (!box.firstChild || box.querySelector(".w-error, .w-wait")) continue;
          var caption = box.querySelector("figcaption"), title = "";
          if (caption) caption.remove();
          var size = offscreen(box, function () { return box.getBoundingClientRect(); }), width = Math.ceil(size.width), height = Math.ceil(size.height);
          if (!width || !height) continue;
          if (/^chart$/i.test(b.lang)) title = JSON.parse(b.v).title || "";
          out.set(b, { bytes: bytesOf((await shoot(box, sheet, width, height)).toDataURL("image/png")), ext: "png", width: width, height: height,
            alt: math ? b.v.trim() : title || T.wLabels[b.lang.toLowerCase()] || "", caption: caption ? caption.textContent.trim() : "" });
        } catch (e) { /* the block then goes in as its source text */ }
      }
      return out;
    }
    /** A picture as Word takes it: png, jpeg and gif as they are, any other (webp, svg) as a png. */
    function wordPicture(picture) {
      var kind = (/^data:image\/(png|jpe?g|gif);base64,/i.exec(picture.url) || [])[1];
      return { bytes: bytesOf(kind ? picture.url : canvasOf(picture.image, picture.width, picture.height).toDataURL("image/png")),
        ext: kind ? kind.toLowerCase().replace("jpg", "jpeg") : "png", width: picture.width, height: picture.height };
    }
    function firstFamily(stack) { var name = String(stack || "").split(",")[0].replace(/["']/g, "").trim(); return /^(-|system-ui|ui-|inherit|$)/i.test(name) ? "" : name; }
    async function wordFile(what) {
      var fflate = await library("fflate.umd.js", "fflate"), images = Object.create(null), files = {}, settings = doc.settings(), encoder = new TextEncoder();
      Object.keys(what.pictures).forEach(function (path) { images[path] = wordPicture(what.pictures[path]); });
      var body = settings.body === "serif" ? "Georgia" : "Calibri", look = { body: body, head: settings.head === "serif" ? "Georgia" : body, accent: "0D9488" };
      if (lookClasses().indexOf("doc-worn") >= 0) {
        var worn = getComputedStyle(doc.page), accent = canvasOf(new Image(), 1, 1, worn.getPropertyValue("--color-accent").trim()).getContext("2d").getImageData(0, 0, 1, 1).data;
        look = { body: firstFamily(worn.fontFamily) || body, head: firstFamily(worn.getPropertyValue("--font-display")) || firstFamily(worn.fontFamily) || body,
          accent: Array.prototype.slice.call(accent, 0, 3).map(function (part) { return ("0" + part.toString(16)).slice(-2); }).join("").toUpperCase() };
      }
      var parts = window.docWord({ tree: what.tree, title: what.title, lang: doc.lang, formatDate: doc.formatDate, look: look, images: images, widgets: await widgetPictures(what.tree) });
      Object.keys(parts.files).forEach(function (name) { files[name] = encoder.encode(parts.files[name]); });
      Object.keys(parts.media).forEach(function (name) { files[name] = [parts.media[name], { level: 0 }]; });
      if (what.missing) what.lost.push(T.lostPictures);
      var type = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
      return { data: new Blob([fflate.zipSync(files, { level: 6 })], { type: type }), type: type };
    }

    function markdownFile(what) {
      var urls = Object.create(null);
      Object.keys(what.pictures).forEach(function (path) { urls[path] = what.pictures[path].url; });
      var text = portable(what.text, urls, doc.formatDate);
      outsideCode(text, function (words) { if (/\]\{\s*\.[a-z]/.test(words) && what.lost.indexOf(T.lostMarks) < 0) what.lost.push(T.lostMarks); return ""; });
      return { data: text, type: "text/markdown" };
    }
    function textFile(what) {
      if (Object.keys(what.pictures).length || what.missing) what.lost.push(T.lostInText);
      return { data: plainText(what.tree, doc.formatDate), type: "text/plain" };
    }
    return [{ id: "docx", icon: "file", label: T.docx, run: exporting("docx", wordFile) }, { id: "pdf", icon: "pages", label: T.pdf, run: exporting("pdf", pdfFile) },
      { id: "md", icon: "text", label: T.mdf, run: exporting("md", markdownFile) }, { id: "html", icon: "code", label: T.html, run: exporting("html", webPage) },
      { id: "txt", icon: "text", label: T.txt, run: exporting("txt", textFile) }];
  };
  window.docExports.portable = portable;
  window.docExports.plainText = plainText;
})();
