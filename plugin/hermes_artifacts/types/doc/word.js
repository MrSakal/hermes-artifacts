/* A doc as a Word file: a minimal WordprocessingML package. window.docWord({tree (md.parse), title, lang, formatDate,
 * look: {body, head (fonts), accent (hex)}, images: path -> {bytes, ext, width, height}, widgets: Map of a code block -> the same
 * with {alt, caption}}) -> {files: name -> XML, media: name -> bytes}, which exports.js zips. */
(function () {
  "use strict";
  function xesc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ""); }

  window.docWord = function (doc) {
    var md = window.md, WG = window.docWidgets, tree = doc.tree, rels = [], media = {}, imgN = 0, lists = [], marks = 0;
    var places = {}, seen = Object.create(null); // "#id" of a heading or a footnote -> its bookmark's name (Word's own are letters and digits)
    tree.forEach(function (b) { if (b.t === "h") { var id = md.slug(b.c); if (seen[id]) id += "-" + (++seen[id]); else seen[id] = 1; b.id = id; places["#" + id] = "h" + (++marks); } });
    (function notes(list) { list.forEach(function (b) { if (b.t === "fndef" && !places["#fn-" + b.id]) places["#fn-" + b.id] = "n" + (++marks); else if (b.t === "quote") notes(b.c); }); })(tree);
    function bookmarked(place, inner) {
      var name = places[place];
      return name ? '<w:bookmarkStart w:id="' + name.slice(1) + '" w:name="' + name + '"/>' + inner + '<w:bookmarkEnd w:id="' + name.slice(1) + '"/>' : inner;
    }
    function toPlace(place, inner) { return places[place] ? '<w:hyperlink w:anchor="' + places[place] + '">' + inner + "</w:hyperlink>" : inner; }
    function rel(type, target, ext) {
      var id = "rId" + (rels.length + 10);
      rels.push('<Relationship Id="' + id + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/' + type + '" Target="' + xesc(target) + '"' + (ext ? ' TargetMode="External"' : "") + "/>");
      return id;
    }
    var FILL = { gray: "E6E8EB", red: "F9D6D5", orange: "FBE0CC", yellow: "FAF0B9", green: "D5EFD9", teal: "CFEFEB", blue: "D6E6FB", purple: "E5DAF8", pink: "F9D8E8" };
    var CALLOUT = { note: "2F6FC7", tip: "2F8A3E", warning: "A68A0A", caution: "C4362B" };
    var WCOL = { gray: "787774", red: "C4362B", orange: "C76A1C", yellow: "A68A0A", green: "2F8A3E", teal: "1F8A80", blue: "2F6FC7", purple: "7A4FC2", pink: "C23B7E" };
    function runs(nodes, fmt) {
      fmt = fmt || {};
      return nodes.map(function (n) {
        var f = Object.assign({}, fmt);
        if (n.t === "strong") { f.b = true; return runs(n.c, f); }
        if (n.t === "em") { f.i = true; return runs(n.c, f); }
        if (n.t === "del") { f.s = true; return runs(n.c, f); }
        if (n.t === "br") return "<w:r><w:br/></w:r>";
        if (n.t === "link") {
          if (/^#/.test(n.href)) return toPlace(n.href, runs(n.c, places[n.href] ? Object.assign(f, { link: true }) : f));
          if (!/^(https?:|mailto:)/i.test(n.href)) return runs(n.c, f);
          return '<w:hyperlink r:id="' + rel("hyperlink", n.href, true) + '">' + runs(n.c, Object.assign(f, { link: true })) + "</w:hyperlink>";
        }
        if (n.t === "img") {
          var picture = doc.images[n.src], label = n.alt || n.src;
          if (picture) return picRun(picture, f.width ? 6 * f.width : picture.width, n.alt, f.room);
          return /^https?:/i.test(n.src) ? '<w:hyperlink r:id="' + rel("hyperlink", n.src, true) + '">' + run(label, Object.assign(f, { link: true })) + "</w:hyperlink>" : run("[" + label + "]", f);
        }
        if (n.t === "code") { f.code = true; return run(n.v, f); }
        if (n.t === "chip") return run(md.chipText(n, doc.formatDate), f);
        if (n.t === "fnref") return toPlace("#fn-" + n.id, run(n.id, Object.assign(f, { script: "superscript" }))); // a footnote's mark, raised
        if (n.t === "mark") { f.fill = FILL.yellow; return runs(n.c, f); }
        if (n.t === "span") {
          n.cls.forEach(function (c) {
            if (/^w-\d+$/.test(c)) f.width = +c.slice(2); // a picture's share of the page
            else if (c === "underline") f.u = true;
            else if (c === "sup" || c === "sub") f.script = c === "sup" ? "superscript" : "subscript";
            else if (/^bg-/.test(c)) f.fill = FILL[c.slice(3)] || f.fill;
            else if (WCOL[c]) f.color = WCOL[c];
          });
          f.size = md.sizeOf(n.cls) || f.size;
          return runs(n.c, f);
        }
        return run(n.v, f);
      }).join("");
    }
    function run(t, f) {
      // CT_RPr element order: rStyle, rFonts, b, i, strike, color, sz, szCs, u, shd, vertAlign.
      var fill = f.fill || (f.code ? "EDF1F6" : "");
      var p = (f.link ? '<w:rStyle w:val="Hyperlink"/>' : "") +
        (f.code ? '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>' : "") +
        (f.b ? "<w:b/>" : "") + (f.i ? "<w:i/>" : "") + (f.s ? "<w:strike/>" : "") +
        (f.color ? '<w:color w:val="' + f.color + '"/>' : "") + (f.size ? '<w:sz w:val="' + 2 * f.size + '"/><w:szCs w:val="' + 2 * f.size + '"/>' : "") + (f.u ? '<w:u w:val="single"/>' : "") +
        (fill ? '<w:shd w:val="clear" w:color="auto" w:fill="' + fill + '"/>' : "") + (f.script ? '<w:vertAlign w:val="' + f.script + '"/>' : "");
      return "<w:r>" + (p ? "<w:rPr>" + p + "</w:rPr>" : "") + '<w:t xml:space="preserve">' + xesc(t) + "</w:t></w:r>";
    }
    /** picture: {bytes, ext, width, height}; width: px as shown; room: px it may take (a table cell's), the page's without. */
    function picRun(picture, width, alt, room) {
      var w = Math.min(width, room || 600), hh = w * picture.height / picture.width, tall = 880; // no taller than a page
      if (hh > tall) { w = w * tall / hh; hh = tall; }
      var name = "image" + (++imgN) + "." + picture.ext;
      media["word/media/" + name] = picture.bytes;
      var id = rel("image", "media/" + name), cx = Math.round(w * 9525), cy = Math.round(hh * 9525);
      return '<w:r><w:drawing><wp:inline><wp:extent cx="' + cx + '" cy="' + cy + '"/><wp:docPr id="' + imgN + '" name="' + name + '" descr="' + xesc(alt || "") + '"/>' +
        '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
        '<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="' + imgN + '" name="' + name + '"/><pic:cNvPicPr/></pic:nvPicPr>' +
        '<pic:blipFill><a:blip r:embed="' + id + '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>' +
        '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>' +
        "</a:graphicData></a:graphic></wp:inline></w:drawing></w:r>";
    }
    function para(inner, pPr) { return "<w:p>" + (pPr ? "<w:pPr>" + pPr + "</w:pPr>" : "") + inner + "</w:p>"; }
    // quote: null, or how what stands in one looks: {bar, fill} (colours)
    function blocks(list, depth, quote) {
      return list.map(function (b) {
        // CT_PPr order: pStyle, keepNext, numPr, pBdr, shd, spacing, ind, jc.
        var qb = quote ? '<w:pBdr><w:left w:val="single" w:sz="12" w:space="8" w:color="' + quote.bar + '"/></w:pBdr>' + (quote.fill ? '<w:shd w:val="clear" w:color="auto" w:fill="' + quote.fill + '"/>' : "") : "";
        var qi = quote ? '<w:ind w:left="567"/>' : "";
        var q = qb + (b.spacing ? '<w:spacing w:line="' + 2.4 * b.spacing + '" w:lineRule="auto"/>' : "") + qi, side = b.align ? '<w:jc w:val="' + (b.align === "justify" ? "both" : b.align) + '"/>' : "";
        switch (b.t) {
          case "h": return para(bookmarked("#" + b.id, runs(b.c)), '<w:pStyle w:val="Heading' + Math.min(b.level, 4) + '"/>' + q + side);
          case "p":
            var photo = md.picture(b), place = photo && photo.align ? '<w:jc w:val="' + photo.align + '"/>' : "";
            if (photo) return para(runs(b.c), place) + (photo.img.title ? para(run(photo.img.title, {}), '<w:pStyle w:val="Caption"/>' + place) : "");
            return para(runs(b.c), (quote && !quote.fill ? '<w:pStyle w:val="Quote"/>' : "") + q + side);
          case "fndef": return para(bookmarked("#fn-" + b.id, run(b.id, { script: "superscript" })) + run(" ", {}) + runs(b.c), q); // a footnote's text where the doc has it
          case "hr": return para("", '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="CCCCCC"/></w:pBdr>');
          case "code":
            var made = WG.kinds[String(b.lang || "").toLowerCase()] ? widget(String(b.lang).toLowerCase(), b) : null;
            if (made) return made;
            return b.v.split("\n").map(function (l) { return para(run(l || " ", { code: true }), '<w:pStyle w:val="Code"/>' + qi); }).join("") + para("");
          case "quote":
            return (b.toggle ? para(runs(b.title, { b: true }), q) : "") + blocks(b.c, depth, b.callout ? { bar: CALLOUT[b.callout], fill: FILL[{ note: "blue", tip: "green", warning: "yellow", caution: "red" }[b.callout]] } : quote || { bar: "BBBBBB" }); // Word has no toggle: its title in bold over what it holds
          case "list":
            var number = b.ordered ? lists.push(b.start) + 1 : 1; // each numbered list counts from its own start
            return b.items.map(function (it) {
              var head = it.c[0] && it.c[0].t === "p" ? it.c[0] : null;
              // A task is a line with Word's own check box (it can be ticked there), not a bullet with a box drawn after it.
              var p0 = it.task
                ? para(checkBox(it.checked) + "<w:r><w:tab/></w:r>" + (head ? runs(head.c) : ""),
                  '<w:pStyle w:val="ListParagraph"/>' + qb + '<w:ind w:left="' + (720 + 360 * Math.min(depth, 8)) + '" w:hanging="360"/>')
                : para(head ? runs(head.c) : "",
                  '<w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="' + Math.min(depth, 8) + '"/><w:numId w:val="' + number + '"/></w:numPr>' + qb);
              return p0 + blocks(head ? it.c.slice(1) : it.c, depth + 1, quote);
            }).join("");
          case "table": return table(b);
        }
        return "";
      }).join("");
    }
    function table(b) {
      // The doc's column widths (narrow … extra) become the columns' share of the page.
      var share = b.head.map(function (_, k) { var width = (b.widths || [])[k]; return typeof width === "number" ? width / 68 : { narrow: 1, medium: 2.5, wide: 4, extra: 6 }[width] || 2; });
      var sum = share.reduce(function (x, y) { return x + y; }, 0), wide = share.map(function (x) { return Math.round(9298 * x / sum); });
      var cell = function (c, k, hd) {
        var whole = c.length === 1 && c[0].t === "span" ? c[0].cls.map(function (name) { return /^bg-/.test(name) && FILL[name.slice(3)]; }).filter(Boolean)[0] : ""; // a filled cell
        var a = b.align[k] ? '<w:jc w:val="' + (b.align[k] === "right" ? "right" : b.align[k] === "center" ? "center" : "left") + '"/>' : "";
        return '<w:tc><w:tcPr><w:tcW w:w="' + wide[k] + '" w:type="dxa"/>' + (whole || hd ? '<w:shd w:val="clear" w:color="auto" w:fill="' + (whole || "EDF1F6") + '"/>' : "") + "</w:tcPr>" + para(runs(c, { b: hd, room: wide[k] / 15 - 14 }), a) + "</w:tc>";
      };
      return '<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="5000" w:type="pct"/>' +
        '<w:tblBorders><w:top w:val="single" w:sz="4" w:color="CCCCCC"/><w:bottom w:val="single" w:sz="4" w:color="CCCCCC"/><w:insideH w:val="single" w:sz="4" w:color="CCCCCC"/></w:tblBorders>' +
        '<w:tblLook w:firstRow="1" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/></w:tblPr>' +
        "<w:tblGrid>" + wide.map(function (w) { return '<w:gridCol w:w="' + w + '"/>'; }).join("") + "</w:tblGrid>" +
        // The first row is the table's heading row: it repeats on each page and is read out as the header.
        "<w:tr><w:trPr><w:cantSplit/><w:tblHeader/></w:trPr>" + b.head.map(function (c, k) { return cell(c, k, true); }).join("") + "</w:tr>" +
        b.rows.map(function (r) { return "<w:tr>" + b.head.map(function (_, k) { return cell(r[k] || [], k, false); }).join("") + "</w:tr>"; }).join("") +
        "</w:tbl>" + para("");
    }
    function checkBox(on) {
      return '<w:sdt><w:sdtPr><w14:checkbox><w14:checked w14:val="' + (on ? 1 : 0) + '"/><w14:checkedState w14:val="2612" w14:font="MS Gothic"/><w14:uncheckedState w14:val="2610" w14:font="MS Gothic"/></w14:checkbox></w:sdtPr>' +
        '<w:sdtContent><w:r><w:rPr><w:rFonts w:ascii="MS Gothic" w:eastAsia="MS Gothic" w:hAnsi="MS Gothic" w:hint="eastAsia"/></w:rPr><w:t>' + (on ? "\u2612" : "\u2610") + "</w:t></w:r></w:sdtContent></w:sdt>";
    }
    // A widget as Word has it: rows are a table; a chart, a drawing and a formula are pictures (their source is the picture's description).
    function widget(lang, b) {
      if (lang === "toc") return md.headings(tree).map(function (x) { return para(toPlace("#" + x.id, run(x.text, {})), '<w:ind w:left="' + 360 * (x.level - 1) + '"/>'); }).join("");
      if (lang === "csv") {
        var rows = WG.csvRows(b.v);
        if (!rows.length) return null;
        var txt = function (v) { return v ? [{ t: "text", v: v }] : []; }, rest = rows.slice(1);
        var isNum = function (v) { return /^-?[\d\s.,]+%?$/.test(String(v || "").trim()); };
        return table({ head: rows[0].map(txt), rows: rest.map(function (r) { return rows[0].map(function (_, k) { return txt(r[k] || ""); }); }),
          align: rows[0].map(function (_, k) { return rest.length && rest.every(function (r) { return !r[k] || isNum(r[k]); }) ? "right" : null; }) });
      }
      var pic = doc.widgets.get(b);
      if (!pic) return null;
      return para(picRun(pic, pic.width, pic.alt), '<w:jc w:val="center"/>') +
        (pic.caption ? para(run(pic.caption, {}), '<w:pStyle w:val="Caption"/>') : "");
    }
    var body = blocks(tree, 0, null);
    var NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
      'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml" ' +
      'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" mc:Ignorable="w14"';
    var bodyFont = xesc(doc.look.body), headFont = xesc(doc.look.head); // the doc's own fonts
    var lvls = function (ordered) {
      var out = "";
      for (var k = 0; k < 9; k++) out += '<w:lvl w:ilvl="' + k + '"><w:start w:val="1"/><w:numFmt w:val="' + (ordered ? (k % 3 === 0 ? "decimal" : k % 3 === 1 ? "lowerLetter" : "lowerRoman") : "bullet") +
        '"/><w:lvlText w:val="' + (ordered ? "%" + (k + 1) + "." : ["•", "◦", "▪"][k % 3]) + '"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="' + (720 + 360 * k) + '" w:hanging="360"/></w:pPr></w:lvl>';
      return out;
    };
    var hstyle = function (n, size) {
      return '<w:style w:type="paragraph" w:styleId="Heading' + n + '"><w:name w:val="heading ' + n + '"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>' +
        '<w:pPr><w:keepNext/><w:spacing w:before="' + (n === 1 ? 0 : 320) + '" w:after="120"/><w:outlineLvl w:val="' + (n - 1) + '"/></w:pPr>' +
        '<w:rPr><w:rFonts w:ascii="' + headFont + '" w:hAnsi="' + headFont + '"/><w:b/><w:sz w:val="' + size + '"/></w:rPr></w:style>';
    };
    return { media: media, files: {
      "[Content_Types].xml": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
        '<Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="gif" ContentType="image/gif"/>' +
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
        '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
        '<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>' +
        '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>',
      "_rels/.rels": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>',
      "docProps/core.xml": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ' +
        'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
        "<dc:title>" + xesc(doc.title) + '</dc:title><dc:creator>Hermes</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">' + new Date().toISOString().slice(0, 19) + "Z</dcterms:created></cp:coreProperties>",
      "word/_rels/document.xml.rels": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>' + rels.join("") + "</Relationships>",
      "word/styles.xml": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ' + NS + '>' +
        '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="' + bodyFont + '" w:hAnsi="' + bodyFont + '" w:eastAsia="' + bodyFont + '" w:cs="' + bodyFont + '"/><w:sz w:val="22"/>' +
        '<w:lang w:val="' + (doc.lang === "hu" ? "hu-HU" : "en-US") + '"/></w:rPr></w:rPrDefault>' + // the language Word checks the spelling in
        '<w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
        '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
        hstyle(1, 44) + hstyle(2, 32) + hstyle(3, 26) + hstyle(4, 23) +
        '<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="60"/><w:contextualSpacing/></w:pPr></w:style>' +
        '<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:qFormat/><w:rPr><w:i/><w:color w:val="555555"/></w:rPr></w:style>' +
        '<w:style w:type="paragraph" w:styleId="Code"><w:name w:val="Code"/><w:basedOn w:val="Normal"/><w:pPr><w:shd w:val="clear" w:color="auto" w:fill="EDF1F6"/><w:spacing w:after="0"/></w:pPr>' +
        '<w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:noProof/><w:sz w:val="20"/></w:rPr></w:style>' +
        '<w:style w:type="paragraph" w:styleId="Caption"><w:name w:val="caption"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:jc w:val="center"/></w:pPr><w:rPr><w:i/><w:color w:val="666666"/><w:sz w:val="18"/></w:rPr></w:style>' +
        '<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="' + doc.look.accent + '"/><w:u w:val="single"/></w:rPr></w:style>' +
        '<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:tblPr><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>',
      "word/numbering.xml": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:numbering ' + NS + '>' +
        '<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>' + lvls(false) + "</w:abstractNum>" +
        '<w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>' + lvls(true) + "</w:abstractNum>" +
        '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>' + lists.map(function (start, i) {
          return '<w:num w:numId="' + (i + 2) + '"><w:abstractNumId w:val="1"/>' + [0, 1, 2, 3, 4, 5, 6, 7, 8].map(function (level) { return '<w:lvlOverride w:ilvl="' + level + '"><w:startOverride w:val="' + start + '"/></w:lvlOverride>'; }).join("") + "</w:num>";
        }).join("") + "</w:numbering>",
      "word/document.xml": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ' + NS + "><w:body>" + body +
        '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1304" w:bottom="1440" w:left="1304" w:header="709" w:footer="709" w:gutter="0"/></w:sectPr></w:body></w:document>'
    } };
  };
})();
