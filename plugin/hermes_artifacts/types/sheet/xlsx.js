/* xlsx and CSV for the sheet page: OOXML workbooks written and read with fflate, no DOM, so the same
   code runs in the page (window.sheetXlsx, global fflate) and under node (module.exports). */
(function () {
  "use strict";

  var FF = null;
  function ff() {
    if (FF) return FF;
    if (typeof fflate !== "undefined") FF = fflate;
    else if (typeof require === "function") FF = require("../vendor/fflate.umd.js");
    if (!FF) throw new Error("sheetXlsx: fflate is not loaded");
    return FF;
  }

  var NS_MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  var NS_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  var NS_PKG = "http://schemas.openxmlformats.org/package/2006/relationships";
  var CT = "application/vnd.openxmlformats-officedocument.spreadsheetml.";
  var LINK_INK = "#0563c1";  // a link's colour in a workbook
  var ERRORS = ["#NULL!", "#DIV/0!", "#VALUE!", "#REF!", "#NAME?", "#NUM!", "#N/A", "#GETTING_DATA"];
  var ISO = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/;
  // Functions newer than Excel 2007 are stored with the _xlfn. prefix, or Excel shows #NAME?
  var FUTURE = {CONCAT: 1, IFS: 1, MAXIFS: 1, MINIFS: 1, SWITCH: 1, TEXTJOIN: 1, XLOOKUP: 1, XMATCH: 1, XOR: 1,
    IFNA: 1, DAYS: 1, "STDEV.S": 1, "STDEV.P": 1, "VAR.S": 1, "VAR.P": 1, "CEILING.MATH": 1, "FLOOR.MATH": 1};
  // Built-in number formats: the ids written for the spec's strings, and what is read back
  var NUM_ID = {"General": 0, "0": 1, "0.00": 2, "#,##0": 3, "#,##0.00": 4, "0%": 9, "0.00%": 10, "m/d/yyyy": 14, "@": 49};
  var BUILTIN = {1: "0", 2: "0.00", 3: "#,##0", 4: "#,##0.00", 9: "0%", 10: "0.00%", 11: "0.00E+00", 12: "# ?/?",
    13: "# ??/??", 14: "yyyy-mm-dd", 15: "d-mmm-yy", 16: "d-mmm", 17: "mmm-yy", 18: "h:mm AM/PM",
    19: "h:mm:ss AM/PM", 20: "hh:mm", 21: "hh:mm:ss", 22: "yyyy-mm-dd hh:mm", 37: "#,##0 ;(#,##0)",
    38: "#,##0 ;[Red](#,##0)", 39: "#,##0.00;(#,##0.00)", 40: "#,##0.00;[Red](#,##0.00)", 45: "mm:ss",
    46: "[h]:mm:ss", 47: "mm:ss.0", 48: "##0.0E+0", 49: "@"};
  var DATE_FMT = "yyyy-mm-dd", DATETIME_FMT = "yyyy-mm-dd hh:mm";

  // ---- cells ----
  function colName(c) {
    var s = "";
    c++;
    while (c > 0) { var m = (c - 1) % 26; s = String.fromCharCode(65 + m) + s; c = (c - 1 - m) / 26; }
    return s;
  }
  function colIndex(s) {
    var n = 0;
    s = s.toUpperCase();
    for (var i = 0; i < s.length; i++) n = n * 26 + (s.charCodeAt(i) - 64);
    return n - 1;
  }
  var CELL = /^\$?([A-Za-z]{1,3})\$?([1-9]\d{0,6})$/;
  function parseCell(k) {
    var m = CELL.exec(k);
    if (!m) return null;
    var c = colIndex(m[1]), r = +m[2] - 1;
    if (c > 16383 || r > 1048575) return null;
    return {r: r, c: c};
  }
  function isFormula(v) { return typeof v === "string" && v.length > 1 && v.charAt(0) === "="; }
  function textMark(v) { return v.length > 2 && v.charAt(0) === "'" && v.charAt(1) === "="; }  // text that starts with "="
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }

  // ---- XML text ----
  // Drops what XML 1.0 cannot carry: C0 controls but tab/LF/CR, lone surrogates, U+FFFE/FFFF
  function clean(s) {
    s = String(s);
    if (!/[\x00-\x08\x0B\x0C\x0E-\x1F\uD800-\uDFFF\ufffe\uffff]/.test(s)) return s;
    var out = "";
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c >= 0xD800 && c <= 0xDBFF) {
        var d = s.charCodeAt(i + 1);
        if (d >= 0xDC00 && d <= 0xDFFF) { out += s.charAt(i) + s.charAt(i + 1); i++; }
        continue;
      }
      if ((c >= 0xDC00 && c <= 0xDFFF) || c === 0xFFFE || c === 0xFFFF || (c < 32 && c !== 9 && c !== 10 && c !== 13)) continue;
      out += s.charAt(i);
    }
    return out;
  }
  function esc(s) {
    return clean(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/\r/g, "&#13;");
  }

  // ---- dates (1900 system, Excel's phantom 1900-02-29 included) ----
  var DAY = 86400000, EPOCH = Date.UTC(1899, 11, 30);
  function pad(n, w) { n = String(n); while (n.length < w) n = "0" + n; return n; }
  function isoToSerial(s) {
    var m = ISO.exec(s);
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3], t = Date.UTC(y, mo - 1, d), dt = new Date(t);
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    var h = m[4] ? +m[4] : 0, mi = m[5] ? +m[5] : 0, se = m[6] ? +m[6] : 0;
    if (h > 23 || mi > 59 || se > 59) return null;
    var n = (t - EPOCH) / DAY;
    if (n < 61) n -= 1;
    if (n < 1) return null; // before 1900: stays text
    return n + (h * 3600 + mi * 60 + se) / 86400;
  }
  function serialToIso(n, withTime) {
    if (typeof n !== "number" || !isFinite(n) || n < 0 || n >= 2958466) return null;
    var days = Math.floor(n), mins = 0;
    if (withTime) {
      mins = Math.round((n - days) * 1440);
      if (mins >= 1440) { days++; mins -= 1440; }
    }
    if (days < 60) days += 1; else if (days === 60) days = 61;
    var dt = new Date(EPOCH + days * DAY);
    var s = pad(dt.getUTCFullYear(), 4) + "-" + pad(dt.getUTCMonth() + 1, 2) + "-" + pad(dt.getUTCDate(), 2);
    if (withTime) s += "T" + pad(Math.floor(mins / 60), 2) + ":" + pad(mins % 60, 2);
    return s;
  }

  // ---- formulas ----
  // Walks a formula, copying string literals, quoted sheet names and [..] parts untouched; onRef(m, kind)
  // may return a replacement for a reference, onName(id, isCall) one for an identifier.
  var RE_CELL = /^(\$?)([A-Za-z]{1,3})(\$?)(\d+)(?::(\$?)([A-Za-z]{1,3})(\$?)(\d+))?/;
  var RE_COLS = /^(\$?)([A-Za-z]{1,3}):(\$?)([A-Za-z]{1,3})/;
  var RE_ROWS = /^(\$?)(\d+):(\$?)(\d+)/;
  function walk(f, onRef, onName, onChar) {
    var out = "", i = 0, L = f.length, j, m;
    while (i < L) {
      var ch = f.charAt(i);
      if (ch === '"' || ch === "'") {
        j = i + 1;
        while (j < L) {
          if (f.charAt(j) === ch) { if (f.charAt(j + 1) === ch) { j += 2; continue; } break; }
          j++;
        }
        out += f.slice(i, j + 1); i = j + 1; continue;
      }
      if (ch === "[" || ch === "{") { // structured refs and array constants stay as they are
        j = f.indexOf(ch === "[" ? "]" : "}", i);
        j = j < 0 ? L - 1 : j;
        out += f.slice(i, j + 1); i = j + 1; continue;
      }
      var prev = i ? f.charAt(i - 1) : "";
      if (!/[\p{L}\p{N}_.$]/u.test(prev) && /[\p{L}_$0-9]/u.test(ch)) {
        var rest = f.slice(i), kind = null;
        if ((m = RE_CELL.exec(rest))) kind = "cell";
        else if ((m = RE_COLS.exec(rest))) kind = "cols";
        else if (/[0-9$]/.test(ch) && (m = RE_ROWS.exec(rest))) kind = "rows";
        if (kind && !/^[\p{L}\p{N}_(!.]/u.test(f.charAt(i + m[0].length))) {
          var rep = onRef ? onRef(m, kind) : null;
          if (rep === false) return null;
          out += rep == null ? m[0] : rep; i += m[0].length; continue;
        }
        if (/[\p{L}_]/u.test(ch)) {
          var id = /^[\p{L}_][\p{L}\p{N}_.]*/u.exec(rest)[0];
          var call = /^\s*\(/.test(f.slice(i + id.length));
          var nrep = onName ? onName(id, call) : null;
          out += nrep == null ? id : nrep; i += id.length; continue;
        }
      }
      var crep = onChar ? onChar(ch) : null;
      out += crep == null ? ch : crep; i++;
    }
    return out;
  }
  /** A formula with its names written as ranges: place(word) -> {sheet, r1, c1, r2, c2}, or null for a word that stays. */
  function plainNames(f, place) {
    return f.replace(/"(?:[^"]|"")*"|'(?:[^']|'')*'!?|(?<![\p{L}\p{N}_.$!#])[\p{L}_][\p{L}\p{N}_.]*(?![\p{L}\p{N}_.(!\[])/gu, function (word) {
      var at = /^["']/.test(word) ? null : place(word);
      return at ? rangeText(at) : word;
    });
  }
  /** 'Costs'!$B$2:$B$9 */
  function rangeText(at) {
    var a = "$" + colName(at.c1) + "$" + (at.r1 + 1), z = "$" + colName(at.c2) + "$" + (at.r2 + 1);
    return "'" + at.sheet.replace(/'/g, "''") + "'!" + (a === z ? a : a + ":" + z);
  }
  /** A file's structured references as ours: Costs[Unit price] -> Costs.Unit_price, Costs[[#This Row],[Qty]] -> B7 (the formula's
   *  own row). tables: {name in small letters: {name, sheet, r1, c1, r2, c2 with the header row, heads: [text]}}. */
  function structured(f, tables, row) {
    if (f.indexOf("[") < 0) return f;
    return f.replace(/"(?:[^"]|"")*"|'(?:[^']|'')*'|([\p{L}_][\p{L}\p{N}_.]*)\[((?:[^\[\]']|'.|\[(?:[^\[\]']|'.)*\])*)\]/gu, function (all, name, inner) {
      var t = name && own(tables, name.toLowerCase()) && tables[name.toLowerCase()], m;
      if (!t) return all;
      function column(text) { return t.heads.indexOf(text.replace(/'(.)/g, "$1").toLowerCase()); }
      if (inner === "" || inner === "#Data") return t.name;
      if (inner === "#All") return rangeText(t);
      if ((m = /^\[#This Row\],\[((?:[^\[\]']|'.)*)\]$/.exec(inner)) && column(m[1]) >= 0) return colName(t.c1 + column(m[1])) + (row + 1);
      m = /^\[((?:[^\[\]']|'.)*)\]$/.exec(inner);
      var c = column(m ? m[1] : inner);
      if (c < 0) return all;
      var words = t.heads.map(function (h) { return h.replace(/[^\p{L}\p{N}_]+/gu, "_").replace(/^_+|_+$/g, ""); }), named = words[c] && words.indexOf(words[c]) === c;
      return named ? t.name + "." + words[c] : rangeText({sheet: t.sheet, r1: t.r1 + 1, c1: t.c1 + c, r2: t.r2 - (t.total ? 1 : 0), c2: t.c1 + c});
    });
  }
  // Relative references moved by (dr, dc); null when one would leave the sheet
  function shiftFormula(f, dr, dc) {
    function col(abs, s) {
      if (abs) return abs + s.toUpperCase();
      var c = colIndex(s) + dc;
      if (c < 0 || c > 16383) throw 0;
      return colName(c);
    }
    function row(abs, s) {
      if (abs) return abs + s;
      var r = +s + dr;
      if (r < 1 || r > 1048576) throw 0;
      return String(r);
    }
    try {
      return walk(f, function (m, kind) {
        if (kind === "cell") {
          if (colIndex(m[2]) > 16383 || (m[6] && colIndex(m[6]) > 16383)) return null;
          return col(m[1], m[2]) + row(m[3], m[4]) + (m[6] ? ":" + col(m[5], m[6]) + row(m[7], m[8]) : "");
        }
        if (kind === "cols") return col(m[1], m[2]) + ":" + col(m[3], m[4]);
        return row(m[1], m[2]) + ":" + row(m[3], m[4]);
      });
    } catch (e) { return null; }
  }
  // Page formula ("=SUM(A1;B1)") -> file formula ("SUM(A1,B1)", newer functions prefixed)
  function toFileFormula(v) {
    return walk(v.slice(1), null, function (id, call) {
      return call && own(FUTURE, id.toUpperCase()) ? "_xlfn." + id : null;
    }, function (ch) { return ch === ";" ? "," : null; });
  }
  function fromFileFormula(f) { return "=" + f.replace(/_xl(fn|ws)\./g, ""); }

  // ---- write ----
  function argb(c) {
    if (typeof c !== "string") return null;
    var m = /^#?([0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/.exec(c.trim());
    if (!m) return null;
    var h = m[1];
    if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
    return "FF" + h.toUpperCase();
  }
  function styleTable() {
    var fonts = ['<font><sz val="11"/><name val="Calibri"/><family val="2"/></font>'], fontIx = {"": 0};
    var fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'],
      fillIx = {"": 0};
    var numFmts = [], numIx = {}, xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'], xfIx = {};
    var borders = ["<border><left/><right/><top/><bottom/><diagonal/></border>"], borderIx = {"": 0}, dxfs = [], dxfIx = {};
    // A cell's edges (fmt.bd: of "tblr") as a border, in its thickness (1-3) and colour (else thin, automatic).
    function borderId(fm) {
      var bd = fm.bd, k = "", i, line = ["thin", "thin", "medium", "thick"][fm.border_width || 1] || "thin", ink = argb(fm.border_color), E = {l: "left", r: "right", t: "top", b: "bottom"};
      for (i = 0; i < 4; i++) if (typeof bd === "string" && bd.indexOf("tblr".charAt(i)) >= 0) k += "tblr".charAt(i);
      var edges = k;
      if (k) k += line + (ink || "");
      if (!own(borderIx, k)) {
        borderIx[k] = borders.length;
        var x = "<border>";
        for (i = 0; i < 4; i++) { var e = "lrtb".charAt(i); x += edges.indexOf(e) >= 0 ? "<" + E[e] + ' style="' + line + '"><color ' + (ink ? 'rgb="' + ink + '"' : 'auto="1"') + "/></" + E[e] + ">" : "<" + E[e] + "/>"; }
        borders.push(x + "<diagonal/></border>");
      }
      return borderIx[k];
    }
    // A conditional-format rule's look ({bg, fg, bold, strike}) as a differential format.
    function dxf(rule) {
      var fg = argb(rule.fg), bg = argb(rule.bg), k = (rule.bold ? "b" : "") + (rule.strike ? "s" : "") + "|" + (fg || "") + "|" + (bg || "");
      if (!own(dxfIx, k)) {
        dxfIx[k] = dxfs.length;
        dxfs.push("<dxf>" + (rule.bold || rule.strike || fg ? "<font>" + (rule.bold ? "<b/>" : "") + (rule.strike ? "<strike/>" : "") + (fg ? '<color rgb="' + fg + '"/>' : "") + "</font>" : "") +
          (bg ? '<fill><patternFill><bgColor rgb="' + bg + '"/></patternFill></fill>' : "") + "</dxf>");
      }
      return dxfIx[k];
    }
    function numId(code) {
      if (own(NUM_ID, code)) return NUM_ID[code];
      if (!own(numIx, code)) { numIx[code] = 164 + numFmts.length; numFmts.push(code); }
      return numIx[code];
    }
    function xf(fm, dateKind) {
      if (!fm && !dateKind) return 0;
      fm = fm || {};
      var num = typeof fm.num === "string" && fm.num && fm.num !== "General" ? fm.num : null;
      if (!num && dateKind) num = dateKind === "dt" ? DATETIME_FMT : DATE_FMT;
      var nid = num ? numId(clean(num)) : 0;
      var fg = argb(fm.fg), bg = argb(fm.bg);
      var fk = (fm.bold ? "b" : "") + (fm.italic ? "i" : "") + (fm.strike ? "s" : "") + (fm.underline ? "u" : "") + (fg || "") + (fm.size ? "@" + fm.size : "");
      if (!own(fontIx, fk)) {
        fontIx[fk] = fonts.length;
        fonts.push("<font>" + (fm.bold ? "<b/>" : "") + (fm.italic ? "<i/>" : "") + (fm.strike ? "<strike/>" : "") + (fm.underline ? "<u/>" : "") +
          '<sz val="' + (fm.size || 11) + '"/>' + (fg ? '<color rgb="' + fg + '"/>' : "") + '<name val="Calibri"/><family val="2"/></font>');
      }
      var lk = bg || "";
      if (!own(fillIx, lk)) {
        fillIx[lk] = fills.length;
        fills.push('<fill><patternFill patternType="solid"><fgColor rgb="' + bg + '"/><bgColor indexed="64"/></patternFill></fill>');
      }
      var al = fm.align === "left" || fm.align === "center" || fm.align === "right" ? fm.align : null;
      var bid = fm.bd ? borderId(fm) : 0, upright = { top: "top", middle: "center", bottom: "bottom" }[fm.valign] || "";
      var key = nid + "|" + fontIx[fk] + "|" + fillIx[lk] + "|" + (al || "") + "|" + (fm.wrap ? 1 : 0) + (bid || upright ? "|" + bid + upright : "");
      if (key === "0|0|0||0") return 0;
      if (!own(xfIx, key)) {
        xfIx[key] = xfs.length;
        var align = al || upright || fm.wrap ? "<alignment" + (al ? ' horizontal="' + al + '"' : "") + (upright ? ' vertical="' + upright + '"' : "") + (fm.wrap ? ' wrapText="1"' : "") + "/>" : "";
        xfs.push('<xf numFmtId="' + nid + '" fontId="' + fontIx[fk] + '" fillId="' + fillIx[lk] + '" borderId="' + bid + '" xfId="0"' +
          (nid ? ' applyNumberFormat="1"' : "") + (fontIx[fk] ? ' applyFont="1"' : "") + (fillIx[lk] ? ' applyFill="1"' : "") + (bid ? ' applyBorder="1"' : "") +
          (align ? ' applyAlignment="1">' + align + "</xf>" : "/>"));
      }
      return xfIx[key];
    }
    function xml() {
      var nf = "";
      for (var i = 0; i < numFmts.length; i++) nf += '<numFmt numFmtId="' + (164 + i) + '" formatCode="' + esc(numFmts[i]) + '"/>';
      return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="' + NS_MAIN + '">' +
        (nf ? '<numFmts count="' + numFmts.length + '">' + nf + "</numFmts>" : "") +
        '<fonts count="' + fonts.length + '">' + fonts.join("") + "</fonts>" +
        '<fills count="' + fills.length + '">' + fills.join("") + "</fills>" +
        '<borders count="' + borders.length + '">' + borders.join("") + "</borders>" +
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
        '<cellXfs count="' + xfs.length + '">' + xfs.join("") + "</cellXfs>" +
        '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
        (dxfs.length ? '<dxfs count="' + dxfs.length + '">' + dxfs.join("") + "</dxfs>" : '<dxfs count="0"/>') +
        '<tableStyles count="0" defaultTableStyle="TableStyleMedium2" defaultPivotStyle="PivotStyleLight16"/>' +
        "</styleSheet>";
    }
    return {xf: xf, xml: xml, dxf: dxf};
  }
  function sheetNames(src) {
    var used = {}, out = [];
    for (var i = 0; i < src.length; i++) {
      var n = clean(src[i] && src[i].name != null ? src[i].name : "").replace(/[\[\]:*?\/\\]/g, "_")
        .replace(/^'+|'+$/g, "").replace(/^\s+|\s+$/g, "");
      if (!n) n = "Sheet" + (i + 1);
      if (n.toLowerCase() === "history") n += "_"; // reserved by Excel
      n = clean(n.slice(0, 31));
      var base = n, k = 2;
      while (own(used, n.toLowerCase())) {
        var suf = " (" + k++ + ")";
        n = clean(base.slice(0, 31 - suf.length)) + suf;
      }
      used[n.toLowerCase()] = 1;
      out.push(n);
    }
    return out;
  }
  // A format that shows in the file's cell style (a dropdown or a checkbox alone does not).
  function styled(f) { return !!(f.bold || f.italic || f.underline || f.strike || f.align || f.num || f.bg || f.fg || f.wrap || f.bd || f.size || f.valign); }
  // "A1:C2" (or "A1") -> {r1, c1, r2, c2}, or null
  function parseBox(s) {
    var p = String(s || "").replace(/\$/g, "").split(":"), a = parseCell(p[0]), b = parseCell(p[1] || p[0]);
    if (!a || !b || p.length > 2) return null;
    return {r1: Math.min(a.r, b.r), c1: Math.min(a.c, b.c), r2: Math.max(a.r, b.r), c2: Math.max(a.c, b.c)};
  }
  function boxName(b) { var a = colName(b.c1) + (b.r1 + 1), z = colName(b.c2) + (b.r2 + 1); return a === z ? a : a + ":" + z; }
  // Merged cells and conditional formats, as they stand between sheetData and the validations.
  // The last rule wins in the page: in the file that is priority 1.
  function mergesXml(merges) {
    var out = "", n = 0;
    for (var i = 0; i < (merges || []).length; i++) {
      var b = parseBox(merges[i]);
      if (b && (b.r1 !== b.r2 || b.c1 !== b.c2)) { out += '<mergeCell ref="' + boxName(b) + '"/>'; n++; }
    }
    return n ? '<mergeCells count="' + n + '">' + out + "</mergeCells>" : "";
  }
  // Progress bars (fmt.progress): data bars from 0 to 1, a run down a column each.
  function progressXml(fmt, priority) {
    var refs = flagRuns(fmt, "progress");
    return refs.length ? '<conditionalFormatting sqref="' + refs.join(" ") + '"><cfRule type="dataBar" priority="' + priority + '"><dataBar><cfvo type="num" val="0"/><cfvo type="num" val="1"/><color rgb="FF5AA2E6"/></dataBar></cfRule></conditionalFormatting>' : "";
  }
  function flagRuns(fmt, flag) {
    var cols = {}, out = [], k, p, c;
    for (k in fmt) if (own(fmt, k) && fmt[k] && fmt[k][flag] && (p = parseCell(k))) (cols[p.c] = cols[p.c] || []).push(p.r);
    for (c in cols) if (own(cols, c)) {
      var rows = cols[c].sort(function (a, b) { return a - b; }), from = rows[0];
      rows.forEach(function (r, i) { if (rows[i + 1] !== r + 1) { out.push(boxName({r1: from, c1: +c, r2: r, c2: +c})); from = rows[i + 1]; } });
    }
    return out;
  }
  function rulesXml(rules, st) {
    var out = "", n = (rules || []).length;
    for (var i = 0; i < n; i++) {
      var r = rules[i], b = r && parseBox(r.range), body = "";
      if (!b) continue;
      if (Array.isArray(r.scale) && (r.scale.length === 2 || r.scale.length === 3)) {
        var cols = "", ok = true;
        for (var j = 0; j < r.scale.length; j++) { var c = argb(r.scale[j]); if (!c) ok = false; cols += '<color rgb="' + c + '"/>'; }
        if (!ok) continue;
        body = '<cfRule type="colorScale" priority="' + (n - i) + '"><colorScale><cfvo type="min"/>' +
          (r.scale.length === 3 ? '<cfvo type="percentile" val="50"/>' : "") + '<cfvo type="max"/>' + cols + "</colorScale></cfRule>";
      } else if (argb(r.bar)) {
        body = '<cfRule type="dataBar" priority="' + (n - i) + '"><dataBar><cfvo type="num" val="0"/><cfvo type="max"/><color rgb="' + argb(r.bar) + '"/></dataBar></cfRule>';
      } else if (isFormula(r["if"])) {
        body = '<cfRule type="expression" dxfId="' + st.dxf(r) + '" priority="' + (n - i) + '"><formula>' + esc(toFileFormula(r["if"])) + "</formula></cfRule>";
      } else continue;
      out += '<conditionalFormatting sqref="' + boxName(b) + '">' + body + "</conditionalFormatting>";
    }
    return out;
  }
  // Dropdown cells (fmt.options) as runs down each column: [{c, r1, r2, options}], top to bottom.
  function listRuns(fmt) {
    var cols = {}, out = [], k, p, c;
    for (k in fmt) if (own(fmt, k) && fmt[k] && Array.isArray(fmt[k].options) && fmt[k].options.length && (p = parseCell(k)))
      (cols[p.c] = cols[p.c] || []).push({r: p.r, o: fmt[k].options, j: JSON.stringify(fmt[k].options)});
    for (c in cols) if (own(cols, c)) {
      var cs = cols[c].sort(function (a, b) { return a.r - b.r; }), a = 0;
      for (var b = 1; b <= cs.length; b++) {
        if (b < cs.length && cs[b].r === cs[b - 1].r + 1 && cs[b].j === cs[a].j) continue;
        out.push({c: +c, r1: cs[a].r, r2: cs[b - 1].r, options: cs[a].o, j: cs[a].j});
        a = b;
      }
    }
    return out;
  }
  // The dropdowns as list validations with their items inline ("a,b,c": at most 255 characters and
  // no comma inside an item, else that dropdown is left out and its cells stay plain values).
  function validations(fmt) {
    var runs = listRuns(fmt), by = {}, order = [], out = "", i;
    for (i = 0; i < runs.length; i++) {
      if (!own(by, runs[i].j)) { by[runs[i].j] = {options: runs[i].options, refs: []}; order.push(runs[i].j); }
      by[runs[i].j].refs.push(colName(runs[i].c) + (runs[i].r1 + 1) + (runs[i].r2 > runs[i].r1 ? ":" + colName(runs[i].c) + (runs[i].r2 + 1) : ""));
    }
    var n = 0;
    for (i = 0; i < order.length; i++) {
      var g = by[order[i]], items = [], ok = true;
      for (var j = 0; j < g.options.length; j++) {
        var o = clean(String(g.options[j])).trim();
        if (!o || o.indexOf(",") >= 0) ok = false;
        items.push(o.replace(/"/g, '""'));
      }
      var f1 = '"' + items.join(",") + '"';
      if (!ok || f1.length > 255) continue;
      n++;
      out += '<dataValidation type="list" allowBlank="1" showInputMessage="1" sqref="' + g.refs.join(" ") + '"><formula1>' + esc(f1) + "</formula1></dataValidation>";
    }
    return n ? '<dataValidations count="' + n + '">' + out + "</dataValidations>" : "";
  }
  function numText(n) { return String(n); }
  function errCode(e) { return ERRORS.indexOf(e) >= 0 ? e : "#VALUE!"; }

  // ---- charts: a sheet's charts as DrawingML charts in the file, on the same ranges (Excel recomputes them)
  // As the page reads a range (chartData): the first column the labels when there are several, a first row of
  // words over the numbers the series' names; cached values so a viewer that does not compute shows them too.
  var NS_C = "http://schemas.openxmlformats.org/drawingml/2006/chart";
  var NS_A = "http://schemas.openxmlformats.org/drawingml/2006/main";
  var NS_XDR = "http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing";
  var CHART_W = 380, CHART_H = 240, EMU = 9525; // the page's chart card, in px
  // The page's own words: a series without a name is "<series> N" in its language (book.series), a label is the
  // text the sheet shows for its cell (sheet.label(key, value): a date as formatted there), else the value.
  function chartXml(sh, ch, sheetName, series) {
    var b = parseBox(ch.range);
    if (!b || ch.type === "timeline" || ch.type === "board") return null;  // no numbers in them
    b.r2 = Math.min(b.r2, b.r1 + 200); b.c2 = Math.min(b.c2, b.c1 + 8);
    var cells = sh.cells || {}, vals = sh.vals || {};
    function at(r, c) { var k = colName(c) + (r + 1), v = cells[k]; return isFormula(v) ? (own(vals, k) ? vals[k] : null) : v; }
    var labelCol = b.c2 > b.c1, head = false;
    if (b.r2 > b.r1) {
      if (labelCol) { for (var c0 = b.c1 + 1; c0 <= b.c2; c0++) { var hv = at(b.r1, c0); if (typeof hv === "string" && hv !== "" && isoToSerial(hv) === null) head = true; } }
      else head = typeof at(b.r1, b.c1) === "string" && typeof at(b.r1 + 1, b.c1) === "number";
    }
    var r0 = head ? b.r1 + 1 : b.r1, nPts = b.r2 - r0 + 1;
    if (nPts < 1) return null;
    var q = "'" + String(sheetName).replace(/'/g, "''") + "'!";
    function ref(r1, c1, r2, c2) { return q + "$" + colName(c1) + "$" + (r1 + 1) + (r2 > r1 || c2 > c1 ? ":$" + colName(c2) + "$" + (r2 + 1) : ""); }
    function strCache(list) {
      var o = '<c:strCache><c:ptCount val="' + list.length + '"/>';
      list.forEach(function (s, i) { o += '<c:pt idx="' + i + '"><c:v>' + esc(s) + "</c:v></c:pt>"; });
      return o + "</c:strCache>";
    }
    var type = ch.type === "line" || ch.type === "pie" ? ch.type : "bar", ser = "", si = 0, lying = ch.type === "hbar" || ch.type === "funnel" || ch.type === "progress";  // a kind a workbook does not have goes as its nearest: bars
    var labels = [];
    var label = typeof sh.label === "function" ? sh.label : null;
    function labelOf(r) {
      var lv = at(r, b.c1);
      if (lv == null) return "";
      if (label) { try { var s = label(colName(b.c1) + (r + 1), lv); if (typeof s === "string") return s; } catch (e) {} }
      return String(lv);
    }
    for (var r = r0; r <= b.r2; r++) labels.push(labelCol ? labelOf(r) : String(r - r0 + 1));
    for (var c = labelCol ? b.c1 + 1 : b.c1; c <= b.c2; c++) {
      if (type === "pie" && si > 0) break; // a pie shows its first series, as the page does
      var name = head && at(b.r1, c) != null ? String(at(b.r1, c)) : (series || "Series") + " " + (si + 1);
      var num = '<c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="' + nPts + '"/>';
      for (var r2 = r0; r2 <= b.r2; r2++) { var v = at(r2, c); if (typeof v === "number" && isFinite(v)) num += '<c:pt idx="' + (r2 - r0) + '"><c:v>' + numText(v) + "</c:v></c:pt>"; }
      num += "</c:numCache>";
      ser += '<c:ser><c:idx val="' + si + '"/><c:order val="' + si + '"/>' +
        '<c:tx>' + (head ? '<c:strRef><c:f>' + esc(ref(b.r1, c, b.r1, c)) + "</c:f>" + strCache([name]) + "</c:strRef>" : "<c:v>" + esc(name) + "</c:v>") + "</c:tx>" +
        (type === "line" ? '<c:marker><c:symbol val="none"/></c:marker>' : type === "bar" ? '<c:invertIfNegative val="0"/>' : "") +
        (labelCol ? '<c:cat><c:strRef><c:f>' + esc(ref(r0, b.c1, b.r2, b.c1)) + "</c:f>" + strCache(labels) + "</c:strRef></c:cat>" : "") +
        '<c:val><c:numRef><c:f>' + esc(ref(r0, c, b.r2, c)) + "</c:f>" + num + "</c:numRef></c:val>" +
        (type === "line" ? '<c:smooth val="0"/>' : "") + "</c:ser>";
      si++;
    }
    if (!ser) return null;
    var axes = '<c:axId val="5001"/><c:axId val="5002"/>';
    var plot = type === "pie" ? '<c:pieChart><c:varyColors val="1"/>' + ser + '<c:firstSliceAng val="0"/></c:pieChart>' :
      (type === "line" ? '<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>' + ser + '<c:marker val="1"/>' + axes + "</c:lineChart>" :
        '<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/>' + ser + '<c:gapWidth val="80"/>' + axes + "</c:barChart>").replace('barDir val="col"', 'barDir val="' + (lying ? "bar" : "col") + '"') +
      '<c:catAx><c:axId val="5001"/><c:scaling><c:orientation val="' + (lying ? "maxMin" : "minMax") + '"/></c:scaling><c:delete val="0"/><c:axPos val="' + (lying ? "l" : "b") + '"/>' +
      '<c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="5002"/><c:crosses val="autoZero"/>' +
      '<c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>' +
      '<c:valAx><c:axId val="5002"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="' + (lying ? "b" : "l") + '"/><c:majorGridlines/>' +
      '<c:numFmt formatCode="General" sourceLinked="1"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>' +
      '<c:crossAx val="5001"/><c:crosses val="' + (lying ? "max" : "autoZero") + '"/><c:crossBetween val="between"/></c:valAx>';
    var title = ch.title ? '<c:title><c:tx><c:rich><a:bodyPr/><a:p><a:r><a:t>' + esc(ch.title) + "</a:t></a:r></a:p></c:rich></c:tx>" +
      '<c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/>' : '<c:autoTitleDeleted val="1"/>';
    var legend = type === "pie" || si > 1 ? '<c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend>' : "";
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<c:chartSpace xmlns:c="' + NS_C + '" xmlns:a="' + NS_A + '" xmlns:r="' + NS_R + '">' +
      '<c:roundedCorners val="0"/><c:chart>' + title + "<c:plotArea><c:layout/>" + plot + "</c:plotArea>" + legend +
      '<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart></c:chartSpace>';
  }
  /** One sheet's charts: {drawing, rels, charts: [xml]} with chart numbers from `first` on, or null. */
  function drawingOf(sh, sheetName, first, series) {
    var list = [], anchors = "", rels = "";
    (sh.charts || []).forEach(function (ch) {
      var x = ch && chartXml(sh, ch, sheetName, series);
      if (!x) return;
      var p = parseCell(String(ch.at || "").replace(/\$/g, "")) || {r: 0, c: 0}, k = list.length + 1;
      list.push(x);
      anchors += '<xdr:oneCellAnchor><xdr:from><xdr:col>' + p.c + '</xdr:col><xdr:colOff>' + 4 * EMU + '</xdr:colOff><xdr:row>' + p.r +
        '</xdr:row><xdr:rowOff>' + 4 * EMU + '</xdr:rowOff></xdr:from><xdr:ext cx="' + (ch.w || CHART_W) * EMU + '" cy="' + (ch.h || CHART_H) * EMU + '"/>' +
        '<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="' + (k + 1) + '" name="Chart ' + k + '"' + (ch.title ? ' descr="' + esc(ch.title) + '"' : "") + "/>" +
        '<xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>' +
        '<a:graphic><a:graphicData uri="' + NS_C + '"><c:chart xmlns:c="' + NS_C + '" xmlns:r="' + NS_R + '" r:id="rId' + k + '"/></a:graphicData></a:graphic>' +
        "</xdr:graphicFrame><xdr:clientData/></xdr:oneCellAnchor>";
      rels += '<Relationship Id="rId' + k + '" Type="' + NS_R + '/chart" Target="../charts/chart' + (first + k - 1) + '.xml"/>';
    });
    if (!list.length) return null;
    var head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    return { charts: list, drawing: head + '<xdr:wsDr xmlns:xdr="' + NS_XDR + '" xmlns:a="' + NS_A + '">' + anchors + "</xdr:wsDr>",
      rels: head + '<Relationships xmlns="' + NS_PKG + '">' + rels + "</Relationships>" };
  }

  // What only this page computes (pivot tables, sparklines) goes as its values, those a pivot table spills too.
  var OURS = /(^|[^\p{L}\p{N}_.])(PIVOT|SPARKLINE)\s*\(/iu;
  function portable(sh, place) {
    var cells = {}, k, vals = sh.vals || {};
    for (k in sh.cells) if (own(sh.cells, k)) {
      var v = sh.cells[k];
      if (isFormula(v)) v = OURS.test(v) ? worth(vals[k]) : place ? plainNames(v, place) : v;
      cells[k] = v;
    }
    for (k in vals) if (own(vals, k) && !own(cells, k)) cells[k] = worth(vals[k]);
    var out = {};
    for (k in sh) out[k] = sh[k];
    out.cells = cells;
    return out;
  }
  function worth(v) { return v && typeof v === "object" ? (v.error ? errCode(v.error) : null) : isFormula(v) ? "'" + v : v === undefined ? null : v; }
  /** The tables a workbook can hold as its own: with a name for each column, each once. {xml(id), ref} */
  function tablesOf(sh) {
    var tables = (sh.look || {}).tables || {}, merged = (sh.merges || []).map(parseBox);
    return Object.keys(tables).map(function (name) {
      var b = parseBox(tables[name].range), heads = [], seen = {}, c;
      if (!b) return null;
      if (tables[name].total) b.r2--;
      for (c = b.c1; c <= b.c2; c++) {
        var text = sh.cells[colName(c) + (b.r1 + 1)];
        if (typeof text !== "string" || isFormula(text) || isoToSerial(text) !== null || /[\r\n]/.test(text) || !clean(text).trim() || text.length > 255 || own(seen, text.toLowerCase())) return null;
        seen[text.toLowerCase()] = 1; heads.push(clean(textMark(text) ? text.slice(1) : text));
      }
      if (b.r2 <= b.r1 || merged.some(function (m) { return m && m.r1 <= b.r2 && b.r1 <= m.r2 && m.c1 <= b.c2 && b.c1 <= m.c2; })) return null;
      return function (id) {
        return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<table xmlns="' + NS_MAIN + '" id="' + id + '" name="' + esc(name) + '" displayName="' + esc(name) + '" ref="' + boxName(b) + '" totalsRowShown="0"><autoFilter ref="' + boxName(b) + '"/><tableColumns count="' + heads.length + '">' +
          heads.map(function (text, i) { return '<tableColumn id="' + (i + 1) + '" name="' + esc(text) + '"/>'; }).join("") + '</tableColumns><tableStyleInfo name="TableStyleLight1" showFirstColumn="0" showLastColumn="0" showRowStripes="1" showColumnStripes="0"/></table>';
      };
    }).filter(Boolean);
  }
  /** Outline levels: {line from 0: how many groups it is in}, the lines closed groups hide and those with their buttons. */
  function outline(groups, index) {
    var out = {level: {}, away: {}, closed: {}, deep: 0};
    (groups || []).forEach(function (g) {
      var ends = g.at.split(":"), a = index(ends[0]), b = index(ends[1] || ends[0]);
      for (var n = a; n <= b; n++) { out.level[n] = Math.min(7, (out.level[n] || 0) + 1); out.deep = Math.max(out.deep, out.level[n]); if (g.closed) out.away[n] = 1; }
      if (g.closed) out.closed[b + 1] = 1;
    });
    return out;
  }

  function write(book) {
    var F = ff();
    var src = book && book.sheets && book.sheets.length ? book.sheets : [{name: "Sheet1", cells: {}}];
    src = src.map(function (sh) { return portable(sh || {}, book && book.place); });
    var names = sheetNames(src), st = styleTable(), sst = [], sstIx = {}, sstRefs = 0, needCalc = false;
    function sharedString(s) {
      s = clean(s);
      if (s.length > 32767) s = s.slice(0, 32767);
      sstRefs++;
      if (!own(sstIx, "k" + s)) { sstIx["k" + s] = sst.length; sst.push(s); }
      return sstIx["k" + s];
    }
    function cachedXml(c) {
      if (c === null || c === undefined) { needCalc = true; return {t: "", v: ""}; }
      if (typeof c === "number") return isFinite(c) ? {t: "", v: numText(c)} : {t: "e", v: "#NUM!"};
      if (typeof c === "boolean") return {t: "b", v: c ? "1" : "0"};
      if (typeof c === "object" && c.error) return {t: "e", v: errCode(c.error)};
      c = String(c);
      return ERRORS.indexOf(c) >= 0 ? {t: "e", v: c} : {t: "str", v: esc(c)};
    }
    var firstSeen = Math.max(0, src.findIndex(function (sh) { return !(sh.look || {}).hidden_sheet; }));
    function sheetXml(sh, idx, drawn, links, tableCount) {
      var cells = sh.cells || {}, fmt = Object.assign({}, sh.fmt), vals = sh.vals || {}, rows = {}, rowKeys = [], k, p;
      var minR = Infinity, minC = Infinity, maxR = -1, maxC = -1;
      function add(key, isFmt) {
        if (!(p = parseCell(key))) return;
        if (!own(rows, p.r)) { rows[p.r] = {}; rowKeys.push(p.r); }
        var e = rows[p.r][p.c] || (rows[p.r][p.c] = {k: colName(p.c) + (p.r + 1), ck: null, fk: null});
        if (isFmt) e.fk = key; else e.ck = key;
        if (p.r < minR) minR = p.r; if (p.r > maxR) maxR = p.r;
        if (p.c < minC) minC = p.c; if (p.c > maxC) maxC = p.c;
      }
      for (k in cells) if (own(cells, k) && cells[k] !== null && cells[k] !== undefined && cells[k] !== "") add(k, false);
      for (k in fmt) if (own(fmt, k) && fmt[k] && typeof fmt[k] === "object") {
        if (fmt[k].link || fmt[k].progress && !fmt[k].num) fmt[k] = Object.assign(fmt[k].link ? {fg: LINK_INK, underline: true} : {num: "0%"}, fmt[k]);
        if (styled(fmt[k])) add(k, true);
      }
      // rows with a height of their own, or hidden: "3:5" in look.hidden
      var look = sh.look || {}, high = look.heights || {}, away = {}, awayCols = {};
      ((look.hidden || {}).rows || []).forEach(function (band) { var ends = band.split(":"); for (var n = +ends[0]; n <= +(ends[1] || ends[0]); n++) away[n - 1] = 1; });
      ((look.hidden || {}).cols || []).forEach(function (band) { var ends = band.split(":"); for (var n = colIndex(ends[0]); n <= colIndex(ends[1] || ends[0]); n++) awayCols[n] = 1; });
      var rowGroups = outline((look.groups || {}).rows, function (n) { return n - 1; }), colGroups = outline((look.groups || {}).cols, colIndex);
      Object.assign(away, rowGroups.away); Object.assign(awayCols, colGroups.away);
      Object.keys(rowGroups.level).concat(Object.keys(rowGroups.closed)).forEach(function (n) { if (!own(rows, n)) { rows[n] = {}; rowKeys.push(+n); } });
      Object.keys(high).map(function (n) { return n - 1; }).concat(Object.keys(away).map(Number)).forEach(function (n) { if (!own(rows, n)) { rows[n] = {}; rowKeys.push(n); } });
      rowKeys.sort(function (a, b) { return a - b; });
      var data = "";
      for (var ri = 0; ri < rowKeys.length; ri++) {
        var r = rowKeys[ri], cols = [], cx;
        for (cx in rows[r]) if (own(rows[r], cx)) cols.push(+cx);
        cols.sort(function (a, b) { return a - b; });
        data += '<row r="' + (r + 1) + '"' + (high[r + 1] ? ' ht="' + high[r + 1] * 0.75 + '" customHeight="1"' : "") + (away[r] ? ' hidden="1"' : "") + (rowGroups.level[r] ? ' outlineLevel="' + rowGroups.level[r] + '"' : "") + (rowGroups.closed[r] ? ' collapsed="1"' : "") + ">";
        for (var ci = 0; ci < cols.length; ci++) {
          var ent = rows[r][cols[ci]], key = ent.k, orig = ent.ck;
          var v = orig ? cells[orig] : null, fm = ent.fk ? fmt[ent.fk] : null, t = "", body = "", dk = null;
          if (isFormula(v)) {
            var cv = cachedXml(own(vals, orig) ? vals[orig] : vals[key]);
            t = cv.t;
            body = "<f>" + esc(toFileFormula(v)) + "</f>" + (cv.v !== "" ? "<v>" + cv.v + "</v>" : "");
          } else if (typeof v === "number") {
            if (isFinite(v)) body = "<v>" + numText(v) + "</v>"; else { t = "e"; body = "<v>#NUM!</v>"; }
          } else if (typeof v === "boolean") {
            t = "b"; body = "<v>" + (v ? 1 : 0) + "</v>";
          } else if (v !== null && v !== undefined && v !== "") {
            v = String(v);
            if (textMark(v)) v = v.slice(1);  // a string cell: Excel never computes it
            var serial = isoToSerial(v);
            if (serial !== null) { dk = ISO.exec(v)[4] ? "dt" : "d"; body = "<v>" + numText(serial) + "</v>"; }
            else if (ERRORS.indexOf(v) >= 0) { t = "e"; body = "<v>" + v + "</v>"; }
            else { t = "s"; body = "<v>" + sharedString(v) + "</v>"; }
          }
          var s = st.xf(fm, dk);
          data += '<c r="' + key + '"' + (s ? ' s="' + s + '"' : "") + (t ? ' t="' + t + '"' : "") +
            (body ? ">" + body + "</c>" : "/>");
        }
        data += "</row>";
      }
      var dim = maxR < 0 ? "A1" : colName(minC) + (minR + 1) + (maxR > minR || maxC > minC ? ":" + colName(maxC) + (maxR + 1) : "");
      // frozen panes
      var fr = sh.freeze || {}, fy = Math.max(0, Math.min(1048575, +fr.rows || 0)) | 0, fx = Math.max(0, Math.min(16383, +fr.cols || 0)) | 0;
      var view = '<sheetView workbookViewId="0"' + (idx === firstSeen ? ' tabSelected="1"' : "") + (look.gridlines === false ? ' showGridLines="0"' : "");
      if (fy || fx) {
        var pane = fy && fx ? "bottomRight" : fy ? "bottomLeft" : "topRight", tl = colName(fx) + (fy + 1);
        view += '><pane' + (fx ? ' xSplit="' + fx + '"' : "") + (fy ? ' ySplit="' + fy + '"' : "") + ' topLeftCell="' + tl +
          '" activePane="' + pane + '" state="frozen"/><selection pane="' + pane + '" activeCell="' + tl + '" sqref="' + tl + '"/></sheetView>';
      } else view += "/>";
      // column widths: pixels -> character units (Calibri 11, 7 px per digit, 5 px padding)
      var cw = sh.cols || {}, colList = [];
      for (k in cw) if (own(cw, k) && /^[A-Za-z]{1,3}$/.test(k) && +cw[k] > 0 && colIndex(k) <= 16383) colList.push([colIndex(k), +cw[k]]);
      Object.keys(Object.assign({}, awayCols, colGroups.level, colGroups.closed)).forEach(function (n) { if (!own(cw, colName(+n))) colList.push([+n, 96]); });
      colList.sort(function (a, b) { return a[0] - b[0]; });
      var colsXml = "";
      for (var i = 0; i < colList.length; i++) {
        var w = Math.max(0, Math.min(255, Math.round((colList[i][1] - 5) / 7 * 100) / 100));
        colsXml += '<col min="' + (colList[i][0] + 1) + '" max="' + (colList[i][0] + 1) + '" width="' + w + '" customWidth="1"' + (awayCols[colList[i][0]] ? ' hidden="1"' : "") + (colGroups.level[colList[i][0]] ? ' outlineLevel="' + colGroups.level[colList[i][0]] + '"' : "") + (colGroups.closed[colList[i][0]] ? ' collapsed="1"' : "") + "/>";
      }
      var linked = "", tableParts = "";
      for (k in fmt) if (own(fmt, k) && fmt[k] && fmt[k].link && parseCell(k)) {
        if (fmt[k].link.charAt(0) === "#") linked += '<hyperlink ref="' + k + '" location="' + esc(fmt[k].link.slice(1)) + '"/>';
        else { links.push(fmt[k].link); linked += '<hyperlink ref="' + k + '" r:id="rId' + (links.length + 1) + '"/>'; }
      }
      for (i = 0; i < tableCount; i++) tableParts += '<tablePart r:id="rId' + (links.length + 2 + i) + '"/>';
      return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="' + NS_MAIN + '" xmlns:r="' + NS_R + '">' +
        '<dimension ref="' + dim + '"/><sheetViews>' + view + "</sheetViews>" + '<sheetFormatPr defaultColWidth="13" defaultRowHeight="15"' + (rowGroups.deep ? ' outlineLevelRow="' + rowGroups.deep + '"' : "") + (colGroups.deep ? ' outlineLevelCol="' + colGroups.deep + '"' : "") + "/>" +
        (colsXml ? "<cols>" + colsXml + "</cols>" : "") + (data ? "<sheetData>" + data + "</sheetData>" : "<sheetData/>") +
        (look.protect === true ? '<sheetProtection sheet="1" objects="1" scenarios="1"/>' : "") +
        mergesXml(sh.merges) + rulesXml(sh.rules, st) + progressXml(fmt, (sh.rules || []).length + 1) + validations(fmt) + (linked ? "<hyperlinks>" + linked + "</hyperlinks>" : "") + '<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>' +
        (drawn ? '<drawing r:id="rId1"/>' : "") + (tableCount ? '<tableParts count="' + tableCount + '">' + tableParts + "</tableParts>" : "") + "</worksheet>";
    }

    var files = {}, sheetsXml = "", relsXml = "", ctXml = "", n = src.length;
    var parts = [], draws = [], chartNo = 1, sheetRels = [], tableNo = 0, defined = "";
    for (var i = 0; i < n; i++) {
      var dr = drawingOf(src[i] || {}, names[i], chartNo, book && typeof book.series === "string" ? book.series : "");
      if (dr) chartNo += dr.charts.length;
      draws.push(dr);
      var links = [], tables = tablesOf(src[i]), own_ = (src[i].look || {}).names || {}, rel = '<Relationship Id="rId';
      parts.push(sheetXml(src[i], i, !!dr, links, tables.length));
      sheetRels.push((dr ? rel + '1" Type="' + NS_R + '/drawing" Target="../drawings/drawing' + (i + 1) + '.xml"/>' : "") +
        links.map(function (link, at) { return rel + (at + 2) + '" Type="' + NS_R + '/hyperlink" Target="' + esc(link) + '" TargetMode="External"/>'; }).join("") +
        tables.map(function (xml, at) { tableNo++; files["xl/tables/table" + tableNo + ".xml"] = u8(xml(tableNo)); return rel + (links.length + 2 + at) + '" Type="' + NS_R + '/table" Target="../tables/table' + tableNo + '.xml"/>'; }).join(""));
      Object.keys(own_).forEach(function (name) { var b = parseBox(own_[name]); if (b) defined += '<definedName name="' + esc(name) + '">' + esc(rangeText(Object.assign({sheet: names[i]}, b))) + "</definedName>"; });
    }
    var head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    for (i = 0; i < n; i++) {
      sheetsXml += '<sheet name="' + esc(names[i]) + '" sheetId="' + (i + 1) + '"' + ((src[i].look || {}).hidden_sheet && i !== firstSeen ? ' state="hidden"' : "") + ' r:id="rId' + (i + 1) + '"/>';
      relsXml += '<Relationship Id="rId' + (i + 1) + '" Type="' + NS_R + '/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>';
      ctXml += '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="' + CT + 'worksheet+xml"/>';
      if (draws[i]) ctXml += '<Override PartName="/xl/drawings/drawing' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>';
    }
    for (i = 1; i <= tableNo; i++) ctXml += '<Override PartName="/xl/tables/table' + i + '.xml" ContentType="' + CT + 'table+xml"/>';
    for (i = 1; i < chartNo; i++) ctXml += '<Override PartName="/xl/charts/chart' + i + '.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>';
    relsXml += '<Relationship Id="rId' + (n + 1) + '" Type="' + NS_R + '/styles" Target="styles.xml"/>' +
      '<Relationship Id="rId' + (n + 2) + '" Type="' + NS_R + '/sharedStrings" Target="sharedStrings.xml"/>';
    var sstXml = "";
    for (i = 0; i < sst.length; i++) {
      var s = sst[i];
      sstXml += "<si><t" + (/^\s|\s$|\n/.test(s) ? ' xml:space="preserve"' : "") + ">" + esc(s) + "</t></si>";
    }
    function u8(x) { return F.strToU8(x); }
    files["[Content_Types].xml"] = u8(head + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="' + CT + 'sheet.main+xml"/>' + ctXml +
      '<Override PartName="/xl/styles.xml" ContentType="' + CT + 'styles+xml"/>' +
      '<Override PartName="/xl/sharedStrings.xml" ContentType="' + CT + 'sharedStrings+xml"/></Types>');
    files["_rels/.rels"] = u8(head + '<Relationships xmlns="' + NS_PKG + '"><Relationship Id="rId1" Type="' + NS_R +
      '/officeDocument" Target="xl/workbook.xml"/></Relationships>');
    files["xl/workbook.xml"] = u8(head + '<workbook xmlns="' + NS_MAIN + '" xmlns:r="' + NS_R + '"><workbookPr/>' +
      '<bookViews><workbookView xWindow="0" yWindow="0" windowWidth="16384" windowHeight="8192" activeTab="' + firstSeen + '"/></bookViews>' +
      "<sheets>" + sheetsXml + "</sheets>" + (defined ? "<definedNames>" + defined + "</definedNames>" : "") + '<calcPr calcId="191029"' + (needCalc ? ' fullCalcOnLoad="1"' : "") + "/></workbook>");
    files["xl/_rels/workbook.xml.rels"] = u8(head + '<Relationships xmlns="' + NS_PKG + '">' + relsXml + "</Relationships>");
    files["xl/styles.xml"] = u8(st.xml());
    files["xl/sharedStrings.xml"] = u8(head + '<sst xmlns="' + NS_MAIN + '" count="' + sstRefs + '" uniqueCount="' + sst.length + '">' + sstXml + "</sst>");
    for (i = 0; i < n; i++) files["xl/worksheets/sheet" + (i + 1) + ".xml"] = u8(parts[i]);
    var cn = 1;
    for (i = 0; i < n; i++) {
      var d = draws[i];
      if (sheetRels[i]) files["xl/worksheets/_rels/sheet" + (i + 1) + ".xml.rels"] = u8(head + '<Relationships xmlns="' + NS_PKG + '">' + sheetRels[i] + "</Relationships>");
      if (!d) continue;
      files["xl/drawings/drawing" + (i + 1) + ".xml"] = u8(d.drawing);
      files["xl/drawings/_rels/drawing" + (i + 1) + ".xml.rels"] = u8(d.rels);
      d.charts.forEach(function (x) { files["xl/charts/chart" + (cn++) + ".xml"] = u8(x); });
    }
    return F.zipSync(files, {level: 6});
  }

  // ---- a small tolerant XML reader: {n: local name, a: attributes, c: [children | text]} ----
  var ENT = {lt: "<", gt: ">", amp: "&", quot: '"', apos: "'"};
  function chr(cp) {
    if (!(cp >= 0 && cp <= 0x10FFFF)) return "";
    if (cp <= 0xFFFF) return String.fromCharCode(cp);
    cp -= 0x10000;
    return String.fromCharCode(0xD800 + (cp >> 10), 0xDC00 + (cp & 0x3FF));
  }
  function dec(s) {
    if (s.indexOf("&") < 0) return s;
    return s.replace(/&(#[xX][0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, function (m, e) {
      if (e.charAt(0) === "#") return chr(e.charAt(1) === "x" || e.charAt(1) === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
      return own(ENT, e) ? ENT[e] : m;
    });
  }
  function local(n) { var i = n.indexOf(":"); return i < 0 ? n : n.slice(i + 1); }
  var KEEP_WS = {t: 1, v: 1, f: 1};
  function parseXml(s) {
    var root = {n: "#root", a: {}, c: []}, stack = [root], cur = root, i = 0, L = s.length, e;
    function text(t) { if (t && (KEEP_WS[cur.n] || /\S/.test(t))) cur.c.push(dec(t)); }
    while (i < L) {
      var lt = s.indexOf("<", i);
      if (lt < 0) { text(s.slice(i)); break; }
      if (lt > i) text(s.slice(i, lt));
      var c1 = s.charAt(lt + 1);
      if (c1 === "!") {
        if (s.substr(lt, 9) === "<![CDATA[") {
          e = s.indexOf("]]>", lt + 9); if (e < 0) e = L;
          cur.c.push(s.slice(lt + 9, e)); i = e + 3; continue;
        }
        if (s.substr(lt, 4) === "<!--") { e = s.indexOf("-->", lt + 4); i = e < 0 ? L : e + 3; continue; }
        e = s.indexOf(">", lt); i = e < 0 ? L : e + 1; continue;
      }
      if (c1 === "?") { e = s.indexOf("?>", lt); i = e < 0 ? L : e + 2; continue; }
      var gt = lt + 1, q = "";
      while (gt < L) {
        var ch = s.charAt(gt);
        if (q) { if (ch === q) q = ""; } else if (ch === '"' || ch === "'") q = ch; else if (ch === ">") break;
        gt++;
      }
      if (gt >= L) break;
      var body = s.slice(lt + 1, gt);
      i = gt + 1;
      if (body.charAt(0) === "/") {
        var nm = local(body.slice(1).replace(/\s+$/, ""));
        for (var j = stack.length - 1; j > 0; j--) if (stack[j].n === nm) { stack.length = j; break; }
        cur = stack[stack.length - 1];
        continue;
      }
      var self = body.charAt(body.length - 1) === "/";
      if (self) body = body.slice(0, -1);
      var name = /^[^\s\/>]*/.exec(body)[0];
      var node = {n: local(name), a: {}, c: []}, re = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g, m;
      var rest = body.slice(name.length);
      while ((m = re.exec(rest))) {
        var v = dec(m[2] !== undefined ? m[2] : m[3]);
        node.a[m[1]] = v;
        var ln = local(m[1]);
        if (!own(node.a, ln)) node.a[ln] = v;
      }
      cur.c.push(node);
      if (!self) { stack.push(node); cur = node; }
    }
    return root;
  }
  function kids(n, name) {
    var out = [];
    if (n) for (var i = 0; i < n.c.length; i++) if (typeof n.c[i] !== "string" && n.c[i].n === name) out.push(n.c[i]);
    return out;
  }
  function kid(n, name) {
    if (n) for (var i = 0; i < n.c.length; i++) if (typeof n.c[i] !== "string" && n.c[i].n === name) return n.c[i];
    return null;
  }
  function txt(n, skip) {
    if (!n) return "";
    var s = "";
    for (var i = 0; i < n.c.length; i++) {
      var c = n.c[i];
      if (typeof c === "string") s += c;
      else if (!skip || !skip[c.n]) s += txt(c, skip);
    }
    return s;
  }
  var NO_PHONETIC = {rPh: 1, phoneticPr: 1};
  function xstr(s) { // OOXML _xHHHH_ escapes
    return s.indexOf("_x") < 0 ? s : s.replace(/_x([0-9A-Fa-f]{4})_/g, function (m, h) { return String.fromCharCode(parseInt(h, 16)); });
  }
  function onOff(n) { return !!n && n.a.val !== "0" && n.a.val !== "false"; }
  function truthy(v) { return v === "1" || v === "true"; }

  // ---- read ----
  function normNum(code) {
    if (!code || code === "General") return null;
    var s = code.replace(/\[\$-[0-9A-Fa-f]+\]/g, "").replace(/\[\$([^\]-]*)-[^\]]*\]/g, function (m, sym) {
      return sym.length === 1 ? sym : '"' + sym + '"';
    });
    s = s.replace(/(?:\\.)+/g, function (m) {
      var plain = m.replace(/\\(.)/g, "$1");
      return /[A-Za-z0-9#?@%.,]/.test(plain) ? '"' + plain + '"' : plain;
    });
    s = s.replace(/;@$/, "");
    // date/time letters lower-case outside quotes and brackets (LibreOffice writes YYYY-MM-DD)
    var out = "", q = false, b = false;
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      if (ch === '"' && !b) q = !q;
      else if (ch === "[" && !q) b = true;
      else if (ch === "]" && !q) b = false;
      else if (!q && !b && /[YMDHS]/.test(ch) && !/AM\/PM|A\/P/i.test(s.substr(i - 3, 8))) ch = ch.toLowerCase();
      out += ch;
    }
    return out || null;
  }
  // "date", "time" (time-only format) or null
  function dateKind(id, code) {
    if ((id >= 14 && id <= 17) || id === 22) return "date";
    if ((id >= 18 && id <= 21) || (id >= 45 && id <= 47)) return "time";
    if (!code) return null;
    var s = code.split(";")[0].replace(/"[^"]*"/g, "").replace(/\\./g, "").replace(/\[[^\]]*\]/g, "");
    if (/[yd]/i.test(s)) return "date";
    if (/[hs]/i.test(s)) return "time";
    if (/m/i.test(s) && !/[0#?]/.test(s)) return "date";
    return null;
  }
  function toU8(b) {
    if (b instanceof Uint8Array) return b;
    if (b && b.buffer instanceof ArrayBuffer) return new Uint8Array(b.buffer, b.byteOffset || 0, b.byteLength);
    if (b instanceof ArrayBuffer) return new Uint8Array(b);
    throw new Error("Not an xlsx file: expected bytes");
  }
  function joinPath(base, target) {
    if (target.charAt(0) === "/") return target.slice(1);
    var parts = (base ? base + "/" + target : target).split("/"), out = [];
    for (var i = 0; i < parts.length; i++) {
      if (parts[i] === "..") out.pop(); else if (parts[i] && parts[i] !== ".") out.push(parts[i]);
    }
    return out.join("/");
  }

  var MAX_UNPACKED = 200 * 1024 * 1024;  // the parts read, together, as xlsx_in.py MAX_XML_BYTES
  var MAX_LIST_RANGES = 20000, MAX_LIST_CELLS = 500000;  // of a sheet's dropdowns

  function read(bytes) {
    var F = ff(), sizes = {}, lower = {}, unpacked = 0;
    bytes = toU8(bytes);
    function unzip(wanted) {
      try { return F.unzipSync(bytes, {filter: wanted}); } catch (e) { throw new Error("Not an xlsx file: it is not a zip archive"); }
    }
    unzip(function (file) { sizes[file.name] = (own(sizes, file.name) ? sizes[file.name] : 0) + file.originalSize; lower[file.name.toLowerCase()] = file.name; return false; });
    /** A part of the file, unpacked only now: the file may hold any size of others. */
    function part(p) {
      var k = own(sizes, p) ? p : own(lower, p.toLowerCase()) ? lower[p.toLowerCase()] : null;
      if (!k) return null;
      unpacked += sizes[k];
      if (unpacked > MAX_UNPACKED) {
        var tooLarge = new Error("Not opened: unpacked, this workbook is over 200 MB");
        tooLarge.tooLarge = true;
        throw tooLarge;
      }
      var s = F.strFromU8(unzip(function (file) { return file.name === k; })[k]);
      if (s.charCodeAt(0) === 0xFEFF) s = s.slice(1);
      try { return parseXml(s); } catch (e) { return null; }
    }
    function rels(p) {
      var slash = p.lastIndexOf("/"), dir = slash < 0 ? "" : p.slice(0, slash);
      var x = part((dir ? dir + "/" : "") + "_rels/" + p.slice(slash + 1) + ".rels"), out = {};
      var list = x ? kids(kid(x, "Relationships"), "Relationship") : [];
      for (var i = 0; i < list.length; i++) {
        var a = list[i].a;
        var type = (a.Type || "").split("/").pop();
        if (a.Id && a.Target && a.TargetMode !== "External") out[a.Id] = {type: type, target: joinPath(dir, a.Target)};
        else if (a.Id && a.Target && type === "hyperlink") out[a.Id] = {type: type, address: a.Target};
      }
      return out;
    }
    var rootRels = rels(""), wbPath = null, id;
    for (id in rootRels) if (rootRels[id].type === "officeDocument") wbPath = rootRels[id].target;
    var wbx = part(wbPath || "xl/workbook.xml"), wb = wbx && kid(wbx, "workbook");
    if (!wb) throw new Error("Not an xlsx file: no workbook inside");
    wbPath = wbPath || "xl/workbook.xml";
    var wbRels = rels(wbPath), wbDir = wbPath.slice(0, wbPath.lastIndexOf("/") + 1).replace(/\/$/, "");
    function relOf(type, fallback) {
      for (var k in wbRels) if (wbRels[k].type === type) return wbRels[k].target;
      return joinPath(wbDir, fallback);
    }
    var wbPr = kid(wb, "workbookPr"), offset = wbPr && truthy(wbPr.a.date1904) ? 1462 : 0;

    // shared strings
    var sst = [], sx = part(relOf("sharedStrings", "sharedStrings.xml")), sis = kids(sx && kid(sx, "sst"), "si");
    for (var i = 0; i < sis.length; i++) sst.push(xstr(txt(sis[i], NO_PHONETIC)));

    // styles
    var numFmts = {}, fonts = [], fills = [], xfs = [], sty = part(relOf("styles", "styles.xml")), ss = sty && kid(sty, "styleSheet");
    var list = kids(kid(ss, "numFmts"), "numFmt");
    for (i = 0; i < list.length; i++) numFmts[+list[i].a.numFmtId] = list[i].a.formatCode || "";
    function rgb(n) {
      var v = n && n.a.rgb;
      if (!v || !/^[0-9A-Fa-f]{6,8}$/.test(v)) return null;
      return "#" + v.slice(-6).toLowerCase();
    }
    list = kids(kid(ss, "fonts"), "font");
    for (i = 0; i < list.length; i++) {
      var fn = list[i], u = kid(fn, "u"), col = rgb(kid(fn, "color"));
      var sz = kid(fn, "sz"), size = sz ? Math.round(+sz.a.val) : 0;
      fonts.push({size: size >= 6 && size <= 96 ? size : 0, bold: onOff(kid(fn, "b")), italic: onOff(kid(fn, "i")), strike: onOff(kid(fn, "strike")), underline: !!u && u.a.val !== "none",
        fg: col === "#000000" ? null : col});
    }
    list = kids(kid(ss, "fills"), "fill");
    for (i = 0; i < list.length; i++) {
      var pf = kid(list[i], "patternFill"), bg = pf && pf.a.patternType === "solid" ? rgb(kid(pf, "fgColor")) : null;
      fills.push(bg === "#ffffff" ? null : bg);
    }
    // borders: the edges that have a line, the first one's thickness and colour for all; dxfs: the looks conditional formats name
    var edges = [], dxfs = [];
    list = kids(kid(ss, "borders"), "border");
    for (i = 0; i < list.length; i++) {
      var bd = "", line = null, EN = {t: "top", b: "bottom", l: "left", r: "right"};
      for (var ei = 0; ei < 4; ei++) { var en = kid(list[i], EN["tblr".charAt(ei)]); if (en && en.a.style && en.a.style !== "none") { bd += "tblr".charAt(ei); line = line || en; } }
      edges.push({bd: bd, width: line ? /^medium/.test(line.a.style) ? 2 : line.a.style === "thick" ? 3 : 0 : 0, color: line && rgb(kid(line, "color"))});
    }
    list = kids(kid(ss, "dxfs"), "dxf");
    for (i = 0; i < list.length; i++) {
      var dfo = kid(list[i], "font"), dpf = kid(kid(list[i], "fill"), "patternFill"), look = {};
      if (dfo) {
        if (onOff(kid(dfo, "b"))) look.bold = true;
        if (onOff(kid(dfo, "strike"))) look.strike = true;
        var dfg = rgb(kid(dfo, "color"));
        if (dfg) look.fg = dfg;
      }
      var dbg = dpf ? rgb(kid(dpf, "bgColor")) || rgb(kid(dpf, "fgColor")) : null;
      if (dbg) look.bg = dbg;
      dxfs.push(look);
    }
    list = kids(kid(ss, "cellXfs"), "xf");
    var unlocked = false;  // cells left open under a protected sheet
    for (i = 0; i < list.length; i++) { xfs.push(list[i]); var prot = kid(list[i], "protection"); if (prot && prot.a.locked !== undefined && !truthy(prot.a.locked)) unlocked = true; }
    var styleCache = {};
    function style(s) {
      if (own(styleCache, s)) return styleCache[s];
      var x = xfs[s], out = {fmt: null, kind: null, num: null};
      if (x) {
        var f = {}, fo = fonts[+x.a.fontId || 0], fl = fills[+x.a.fillId || 0], al = kid(x, "alignment");
        if (fo) {
          if (fo.bold) f.bold = true; if (fo.italic) f.italic = true; if (fo.strike) f.strike = true; if (fo.underline) f.underline = true;
          if (fo.fg) f.fg = fo.fg;
          if (fo.size && fo.size !== (fonts[0].size || 11)) f.size = fo.size;  // the file's own usual size is ours
        }
        if (fl) f.bg = fl;
        if (al) {
          var h = al.a.horizontal === "centerContinuous" ? "center" : al.a.horizontal;
          if (h === "left" || h === "center" || h === "right") f.align = h;
          if (truthy(al.a.wrapText)) f.wrap = true;
          if (al.a.vertical === "top" || al.a.vertical === "center") f.valign = al.a.vertical === "top" ? "top" : "middle";
        }
        var edge = edges[+x.a.borderId || 0];
        if (edge && edge.bd) { f.bd = edge.bd; if (edge.width) f.border_width = edge.width; if (edge.color) f.border_color = edge.color; }
        var nid = +x.a.numFmtId || 0, code = own(numFmts, nid) ? numFmts[nid] : BUILTIN[nid];
        out.kind = dateKind(nid, code);
        out.num = nid === 14 || nid === 22 ? null : normNum(code);
        if (out.num === DATE_FMT || out.num === DATETIME_FMT) out.num = null;
        out.withTime = out.kind === "time" || (out.kind === "date" && (nid === 22 || /h/i.test((code || "").replace(/"[^"]*"/g, ""))));
        out.fmt = f;
      }
      return (styleCache[s] = out);
    }

    var book = {sheets: []}, sheetEls = kids(kid(wb, "sheets"), "sheet");
    for (var si = 0; si < sheetEls.length; si++) {
      var se = sheetEls[si], rel = wbRels[se.a["r:id"] || se.a.id];
      if (!rel || rel.type !== "worksheet") continue;
      var wx = part(rel.target), ws = wx && kid(wx, "worksheet");
      if (!ws) continue;
      var one = readSheet(se.a.name || "Sheet" + (si + 1), ws, rels(rel.target));
      if (se.a.state === "hidden" || se.a.state === "veryHidden") one.look.hidden_sheet = true;
      book.sheets.push(one);
    }
    // the workbook's names and tables: a name once, a table within what a sheet holds and apart from the others
    var taken = {}, tables = {};
    function good(name) { return /^[\p{L}_][\p{L}\p{N}_]{0,39}$/u.test(name) && !/^([A-Za-z]{1,3}\d+|true|false|r|c)$/i.test(name) && !own(taken, name.toLowerCase()); }
    book.sheets.forEach(function (sh) {
      var kept = [];
      sh.found.forEach(function (t) {
        if (!t.box || !good(t.name) || t.box.r2 - t.box.r1 < (t.total ? 2 : 1) || kept.some(function (b) { return b.r1 <= t.box.r2 && t.box.r1 <= b.r2 && b.c1 <= t.box.c2 && t.box.c1 <= b.c2; })) { sh.lost.tables++; return; }
        taken[t.name.toLowerCase()] = 1; kept.push(t.box);
        (sh.look.tables = sh.look.tables || {})[t.name] = t.total ? {range: boxName(t.box), total: true} : {range: boxName(t.box)};
        tables[t.name.toLowerCase()] = Object.assign({name: t.name, sheet: sh.name, heads: t.heads, total: t.total}, t.box);
      });
      delete sh.found;
    });
    kids(kid(wb, "definedNames"), "definedName").forEach(function (d) {
      var m = /^('(?:[^']|'')+'|[^'!]+)!(\$?[A-Za-z]{1,3}\$?\d+(?::\$?[A-Za-z]{1,3}\$?\d+)?)$/.exec(txt(d).trim()), box = m && clip(parseBox(m[2])), name = d.a.name || "";
      var sh = m && book.sheets.filter(function (x) { return x.name === m[1].replace(/^'|'$/g, "").replace(/''/g, "'"); })[0];
      if (!sh || !box || !good(name)) return;
      taken[name.toLowerCase()] = 1;
      (sh.look.names = sh.look.names || {})[name] = boxName(box);
    });
    book.sheets.forEach(function (sh) { for (var k in sh.cells) if (isFormula(sh.cells[k])) sh.cells[k] = structured(sh.cells[k], tables, parseCell(k).r); });
    return book;

    /** Lines' outline levels as groups; a closed one's lines are not hidden by themselves: they leave `hidden`. */
    function groupsOf(level, closedAt, hiddenAt, name) {
      var out = [];
      for (var depth = 1; depth <= 7; depth++) {
        var from = null;
        for (var n = 0; n <= 5000; n++) {
          var within = (level[n] || 0) >= depth;
          if (within && from === null) from = n;
          if (!within && from !== null) {
            var closed = !!closedAt[n];
            for (var i = from; closed && i < n; i++) closed = !!hiddenAt[i];
            if (out.length < 500 && !out.some(function (g) { return g.a === from && g.b === n - 1; })) out.push({a: from, b: n - 1, closed: closed});
            from = null;
          }
        }
      }
      return out;
    }
    function readSheet(name, ws, sheetRels) {
      var cells = {}, fmt = {}, vals = {}, cols = {}, freeze = {rows: 0, cols: 0}, masters = {};
      var lost = {drawings: kids(ws, "drawing").length > 0, rules: 0, lists: 0, merges: 0, tables: 0, protect: 0};  // what is there and not read
      var rows = kids(kid(ws, "sheetData"), "row"), rc = -1, look = {}, heights = {}, hidden = {rows: [], cols: []}, band = null;
      // "3:5" for neighbours hidden together
      function hide(list, n, name) {
        if (band && band.list === list && band.to === n - 1) { band.to = n; list[list.length - 1] = band.from + ":" + name; }
        else if (list.length < 500) { band = {list: list, to: n, from: name}; list.push(name + ":" + name); }  // shortcut: past 500 runs (sheets.py MAX_BANDS) the rest shows; say so in the import list when someone meets it
      }
      // groups first: what a closed one hides comes back with it
      var levels = {rows: {}, cols: {}}, shutAt = {rows: {}, cols: {}}, goneAt = {rows: {}, cols: {}}, shut = {rows: {}, cols: {}}, anyGroup = false;
      rows.forEach(function (el, i) { var n = el.a.r ? el.a.r - 1 : i; if (+el.a.outlineLevel) { levels.rows[n] = +el.a.outlineLevel; anyGroup = true; } if (truthy(el.a.collapsed)) shutAt.rows[n] = 1; if (truthy(el.a.hidden)) goneAt.rows[n] = 1; });
      kids(kid(ws, "cols"), "col").forEach(function (el) {
        for (var n = Math.max(1, +el.a.min || 1) - 1; n < Math.min(+el.a.max || 1, 101); n++) { if (+el.a.outlineLevel) { levels.cols[n] = +el.a.outlineLevel; anyGroup = true; } if (truthy(el.a.collapsed)) shutAt.cols[n] = 1; if (truthy(el.a.hidden)) goneAt.cols[n] = 1; }
      });
      if (anyGroup) [["rows", 4999, function (n) { return n + 1; }], ["cols", 99, colName]].forEach(function (side) {
        var list = groupsOf(levels[side[0]], shutAt[side[0]], goneAt[side[0]]).filter(function (g) { return g.a <= side[1]; });
        list.forEach(function (g) { for (var n = g.a; g.closed && n <= g.b; n++) shut[side[0]][n] = 1; });
        if (list.length) (look.groups = look.groups || {})[side[0]] = list.map(function (g) { var at = side[2](g.a) + ":" + side[2](Math.min(g.b, side[1])); return g.closed ? {at: at, closed: true} : {at: at}; });
      });
      for (var ri = 0; ri < rows.length; ri++) {
        var row = rows[ri], r = row.a.r ? +row.a.r - 1 : rc + 1, cc = -1;
        rc = r;
        if (r < 5000 && truthy(row.a.customHeight) && +row.a.ht > 0) heights[r + 1] = Math.round(row.a.ht / 0.75);
        if (r < 5000 && truthy(row.a.hidden) && !shut.rows[r]) hide(hidden.rows, r, r + 1);
        var cs = kids(row, "c");
        for (var ci = 0; ci < cs.length; ci++) {
          var c = cs[ci], p = c.a.r ? parseCell(c.a.r) : {r: r, c: cc + 1};
          if (!p) continue;
          cc = p.c;
          var key = colName(p.c) + (p.r + 1), t = c.a.t || "n", vn = kid(c, "v"), raw = vn ? txt(vn) : null, v = null;
          if (t === "s") v = raw !== null && sst[+raw] !== undefined ? sst[+raw] : null;
          else if (t === "inlineStr") v = xstr(txt(kid(c, "is"), NO_PHONETIC));
          else if (t === "str") v = raw !== null ? xstr(raw) : null;
          else if (t === "b") v = raw === null ? null : raw === "1" || raw === "true";
          else if (t === "e") v = raw;
          else if (t === "d") v = raw;
          else if (raw !== null && raw !== "") { v = parseFloat(raw); if (!isFinite(v)) v = null; }
          var sx = style(+c.a.s || 0);
          var fe = kid(c, "f"), ftext = null;
          if (fe) {
            ftext = txt(fe);
            if (fe.a.t === "shared" && fe.a.si !== undefined) {
              if (/\S/.test(ftext)) masters[fe.a.si] = {f: ftext, r: p.r, c: p.c};
              else ftext = masters[fe.a.si] ? shiftFormula(masters[fe.a.si].f, p.r - masters[fe.a.si].r, p.c - masters[fe.a.si].c) : null;
            } else if (fe.a.t === "dataTable") ftext = null;
            if (ftext !== null && !/\S/.test(ftext)) ftext = null;
          }
          if (ftext !== null) {
            cells[key] = fromFileFormula(ftext);
            if (v !== null && v !== undefined) vals[key] = t === "e" ? {error: v} : v;
          } else if (v !== null && v !== "") {
            if (typeof v === "number" && sx.kind && (sx.kind === "date" || v + offset >= 1)) {
              var iso = serialToIso(v + offset, sx.withTime);
              if (iso) v = iso;
            } else if (t === "d" && typeof v === "string") {
              var dm = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}))?/.exec(v);
              if (dm) v = dm[1] + (dm[2] && dm[2] !== "00:00" ? "T" + dm[2] : "");
            } else if (isFormula(v)) v = "'" + v;
            cells[key] = v;
          }
          if (sx.fmt) {
            var f = {}, any = false, k2;
            for (k2 in sx.fmt) if (own(sx.fmt, k2)) { f[k2] = sx.fmt[k2]; any = true; }
            if (sx.num) { f.num = sx.num; any = true; }
            if (any) fmt[key] = f;
          }
        }
      }
      var cl = kids(kid(ws, "cols"), "col");
      for (var i = 0; i < cl.length; i++) {
        var a = cl[i].a, w = parseFloat(a.width);
        if (truthy(a.hidden)) for (var nh = Math.max(1, +a.min || 1); nh <= Math.min(+a.max || +a.min || 1, 100); nh++) if (!shut.cols[nh - 1]) hide(hidden.cols, nh, colName(nh - 1));
        if (!(w > 0)) continue;
        for (var n = Math.max(1, +a.min || 1); n <= Math.min(+a.max || +a.min || 1, 100); n++) cols[colName(n - 1)] = Math.round(w * 7 + 5);
      }
      var views = kids(kid(ws, "sheetViews"), "sheetView");
      if (views[0] && views[0].a.showGridLines !== undefined && !truthy(views[0].a.showGridLines)) look.gridlines = false;
      if (Object.keys(heights).length) look.heights = heights;
      if (hidden.rows.length || hidden.cols.length) { look.hidden = {}; if (hidden.rows.length) look.hidden.rows = hidden.rows; if (hidden.cols.length) look.hidden.cols = hidden.cols; }
      for (i = 0; i < views.length; i++) {
        var pn = kid(views[i], "pane");
        if (pn && (pn.a.state === "frozen" || pn.a.state === "frozenSplit")) {
          freeze = {rows: Math.max(0, Math.round(+pn.a.ySplit || 0)), cols: Math.max(0, Math.round(+pn.a.xSplit || 0))};
          break;
        }
      }
      // dropdowns: list validations with their items inline, over at most 200 rows past the data
      var dv = kids(kid(ws, "dataValidations"), "dataValidation"), listRanges = 0, listCells = 0;
      for (i = 0; i < dv.length; i++) {
        var src = txt(kid(dv[i], "formula1")).trim(), refs = String(dv[i].a.sqref || "").split(/\s+/);
        if (dv[i].a.type !== "list" || src.length < 3 || src.charAt(0) !== '"' || src.charAt(src.length - 1) !== '"') { lost.lists++; continue; }
        var opts = [], parts = src.slice(1, -1).replace(/""/g, '"').split(",");
        for (var oi = 0; oi < parts.length; oi++) {
          var o = xstr(parts[oi]).trim();
          if (o && opts.indexOf(o) < 0) opts.push(o);
        }
        if (opts.length > 50 || opts.some(function (one) { return one.length > 60; })) { lost.lists++; continue; }  // left out and named, never cut
        for (var qi = 0; qi < refs.length && opts.length && listRanges < MAX_LIST_RANGES && listCells < MAX_LIST_CELLS; qi++) {
          listRanges++;
          var ends = refs[qi].split(":"), p1 = parseCell(ends[0].replace(/\$/g, "")), p2 = parseCell((ends[1] || ends[0]).replace(/\$/g, ""));
          if (!p1 || !p2) continue;
          for (var rr = p1.r; rr <= Math.min(p2.r, Math.max(rc, p1.r) + 200, 4999); rr++)
            for (var c2 = p1.c; c2 <= Math.min(p2.c, 99); c2++) {
              var dk = colName(c2) + (rr + 1);
              (fmt[dk] = fmt[dk] || {}).options = opts;
              listCells++;
            }
        }
        if (oi < parts.length || opts.length && qi < refs.length) lost.lists++;
      }
      // merged cells; conditional formats: expression rules with a look we model, 2- and 3-colour scales
      var merges = [], mc = kids(kid(ws, "mergeCells"), "mergeCell");
      for (i = 0; i < mc.length && merges.length < 500; i++) {
        var mb = clip(parseBox(mc[i].a.ref));
        if (mb && (mb.r1 !== mb.r2 || mb.c1 !== mb.c2)) merges.push(boxName(mb));
      }
      lost.merges = mc.length - i;
      var found = [], cfs = kids(ws, "conditionalFormatting");
      for (i = 0; i < cfs.length; i++) {
        var boxes = [], sq = String(cfs[i].a.sqref || "").split(/\s+/), crs = kids(cfs[i], "cfRule");
        for (var bi = 0; bi < sq.length; bi++) { var cb = clip(parseBox(sq[bi])); if (cb) boxes.push(cb); }
        for (var ki = 0; ki < crs.length && boxes.length; ki++) {
          var cr = crs[ki], one = null;
          if (cr.a.type === "expression") {
            var ft = txt(kid(cr, "formula")).trim(), lk = dxfs[+cr.a.dxfId];
            if (ft && cr.a.dxfId !== undefined && lk && (lk.bg || lk.fg || lk.bold || lk.strike)) { one = {"if": fromFileFormula(ft)}; for (var lk2 in lk) one[lk2] = lk[lk2]; }
          } else if (cr.a.type === "colorScale") {
            var cc2 = kids(kid(cr, "colorScale"), "color"), scale = [];
            for (var si2 = 0; si2 < cc2.length; si2++) scale.push(rgb(cc2[si2]));
            if ((scale.length === 2 || scale.length === 3) && scale.indexOf(null) < 0) one = {scale: scale};
          } else if (cr.a.type === "dataBar") {
            var barInk = rgb(kid(kid(cr, "dataBar"), "color")), ends01 = kids(kid(cr, "dataBar"), "cfvo");
            if (ends01.length === 2 && ends01[0].a.type === "num" && +ends01[0].a.val === 0 && ends01[1].a.type === "num" && +ends01[1].a.val === 1) {
              for (bi = 0; bi < boxes.length; bi++) for (var pr = boxes[bi].r1; pr <= Math.min(boxes[bi].r2, rc); pr++) for (var pc = boxes[bi].c1; pc <= boxes[bi].c2; pc++) { var pk = colName(pc) + (pr + 1); (fmt[pk] = fmt[pk] || {}).progress = true; }
              continue;
            }
            if (barInk) one = {bar: barInk};
          }
          if (!one) lost.rules++;
          for (bi = 0; one && bi < boxes.length; bi++) {
            var rule = {range: boxName(boxes[bi])}, rk;
            for (rk in one) rule[rk] = one[rk];
            if (rule["if"]) {  // the formula is written for the first range's first cell
              var moved = shiftFormula(rule["if"].slice(1), boxes[bi].r1 - boxes[0].r1, boxes[bi].c1 - boxes[0].c1);
              if (moved === null || moved.length > 499) continue;
              rule["if"] = "=" + moved;
            }
            found.push({p: +cr.a.priority || 0, i: found.length, r: rule});
          }
        }
      }
      found.sort(function (a, b) { return b.p - a.p || a.i - b.i; });
      var rules = [];
      lost.rules += Math.max(0, found.length - 50);
      for (i = Math.max(0, found.length - 50); i < found.length; i++) rules.push(found[i].r);
      kids(kid(ws, "hyperlinks"), "hyperlink").forEach(function (el) {
        var to = el.a["r:id"] && sheetRels[el.a["r:id"]], place = el.a.location, box = clip(parseBox(el.a.ref)), link = to && to.address ? to.address + (place ? "#" + place : "") : place ? "#" + place : null;
        if (!box || !link || !/^(https?:\/\/[^\s/]|mailto:[^\s@]+@|#.)/i.test(link) || link.length > 2000) return;
        var at = colName(box.c1) + (box.r1 + 1), f = fmt[at] = fmt[at] || {};
        f.link = link;
        if (f.fg === LINK_INK) { delete f.fg; delete f.underline; }  // how a workbook shows a link; the page has its own way
      });
      var guard = kid(ws, "sheetProtection");
      if (guard && truthy(guard.a.sheet)) { if (unlocked) lost.protect = 1; else look.protect = true; }
      var found2 = [];
      for (var rid in sheetRels) if (sheetRels[rid].type === "table") {
        var tx = part(sheetRels[rid].target), te = tx && kid(tx, "table"), tb = te && parseBox(te.a.ref);
        if (te && te.a.headerRowCount !== "0" && tb) found2.push({name: te.a.displayName || te.a.name || "", box: tb.r2 < 5000 && tb.c2 < 100 ? tb : null, total: +te.a.totalsRowCount > 0,
          heads: kids(kid(te, "tableColumns"), "tableColumn").map(function (el) { return xstr(el.a.name || "").toLowerCase(); })});
      }
      return {name: name, found: found2, cells: cells, fmt: fmt, vals: vals, cols: cols, freeze: freeze, merges: merges, rules: rules, look: look, lost: lost};
    }
    // A box cut to what a sheet holds (null: outside it).
    function clip(b) {
      if (!b || b.r1 > 4999 || b.c1 > 99) return null;
      return {r1: b.r1, c1: b.c1, r2: Math.min(b.r2, 4999), c2: Math.min(b.c2, 99)};
    }
  }

  // ---- CSV ----
  function csvField(v, sep) {
    var s;
    if (v === null || v === undefined) s = "";
    else if (typeof v === "number") { s = isFinite(v) ? String(v) : "#NUM!"; if (sep === ";") s = s.replace(".", ","); }
    else if (typeof v === "boolean") s = v ? "TRUE" : "FALSE";
    else if (typeof v === "object") s = v.formula || (v.error ? String(v.error) : "");
    else {
      s = String(v);
      if (textMark(s)) s = s.slice(1);
      // Text a spreadsheet would run as a formula: a ' before it keeps it text. Not before a number with its sign.
      if (/^[=+\-@\t\r]/.test(s) && !/^[-+]?[\d\s.,]+%?$/.test(s)) s = "'" + s;
    }
    return s.indexOf(sep) >= 0 || /["\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function toCsv(sheet, vals, sep) {
    sheet = sheet || {};
    sep = sep || ",";
    vals = vals || sheet.vals || {};
    var cells = sheet.cells || {}, grid = {}, maxR = -1, maxC = -1, k, p;
    for (k in cells) {
      if (!own(cells, k) || !(p = parseCell(k))) continue;
      var v = cells[k];
      if (v === null || v === undefined || v === "") continue;
      if (isFormula(v)) v = own(vals, k) ? vals[k] : {formula: v}; // without a computed value the formula goes out
      (grid[p.r] = grid[p.r] || {})[p.c] = v;
      if (p.r > maxR) maxR = p.r; if (p.c > maxC) maxC = p.c;
    }
    for (k in vals) {  // what a pivot table spills
      if (own(cells, k) || !own(vals, k) || vals[k] === null || !(p = parseCell(k))) continue;
      (grid[p.r] = grid[p.r] || {})[p.c] = vals[k];
      if (p.r > maxR) maxR = p.r; if (p.c > maxC) maxC = p.c;
    }
    var out = "";
    for (var r = 0; r <= maxR; r++) {
      var line = [], row = grid[r] || {};
      for (var c = 0; c <= maxC; c++) line.push(csvField(own(row, c) ? row[c] : null, sep));
      out += line.join(sep) + "\r\n";
    }
    return out;
  }
  function sniff(text) {
    var seps = [",", ";", "\t"], counts = {",": [], ";": [], "\t": []}, cur = {",": 0, ";": 0, "\t": 0};
    var q = false, lines = 0, filled = false, i, s;
    function flush() {
      if (filled) for (var j = 0; j < 3; j++) counts[seps[j]].push(cur[seps[j]]);
      cur = {",": 0, ";": 0, "\t": 0}; filled = false; lines++;
    }
    for (i = 0; i < text.length && lines < 30; i++) {
      var ch = text.charAt(i);
      if (ch === '"') { q = !q; filled = true; }
      else if (!q && (ch === "\n" || ch === "\r")) { if (ch === "\r" && text.charAt(i + 1) === "\n") i++; flush(); }
      else { filled = true; if (!q && own(cur, ch)) cur[ch]++; }
    }
    flush();
    var best = ",", bestScore = -1;
    for (i = 0; i < 3; i++) {
      s = seps[i];
      var c = counts[s], first = c.length ? c[0] : 0, agree = 0;
      if (!first) continue;
      for (var j = 0; j < c.length; j++) if (c[j] === first) agree++;
      var score = agree / c.length * 1000 + first;
      if (score > bestScore) { bestScore = score; best = s; }
    }
    return best;
  }
  function parseCsv(t, sep) {
    var rows = [], row = [], f = "", i = 0, L = t.length, q = false, quoted = false;
    while (i < L) {
      var ch = t.charAt(i);
      if (q) {
        if (ch === '"') { if (t.charAt(i + 1) === '"') { f += '"'; i += 2; continue; } q = false; i++; continue; }
        f += ch; i++; continue;
      }
      if (ch === '"' && f === "" && !quoted) { q = quoted = true; i++; continue; }
      if (ch === sep) { row.push(f); f = ""; quoted = false; i++; continue; }
      if (ch === "\r" || ch === "\n") {
        row.push(f); rows.push(row); row = []; f = ""; quoted = false;
        i += ch === "\r" && t.charAt(i + 1) === "\n" ? 2 : 1;
        continue;
      }
      f += ch; i++;
    }
    if (f !== "" || row.length || quoted) { row.push(f); rows.push(row); }
    return rows;
  }
  function csvValue(f, sep) {
    var t = f.replace(/^\s+|\s+$/g, "");
    if (!t) return f;
    if (/^'[+\-@]/.test(f)) return f.slice(1);  // as csvField wrote it
    if (ISO.test(t)) return t;
    var re = sep === "," ? /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/
      : sep === ";" ? /^[-+]?(\d+,?\d*|,\d+)([eE][-+]?\d+)?$/
      : /^[-+]?(\d+[.,]?\d*|[.,]\d+)([eE][-+]?\d+)?$/;
    if (re.test(t) && !/^[-+]?0\d|^\+\d{8}/.test(t)) {
      var n = parseFloat(t.replace(",", "."));
      if (isFinite(n)) return n;
    }
    return f;
  }
  function fromCsv(text) {
    text = String(text == null ? "" : text);
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    var sep = sniff(text), rows = parseCsv(text, sep), cells = {};
    for (var r = 0; r < rows.length && r < 1048576; r++) {
      for (var c = 0; c < rows[r].length && c < 16384; c++) {
        if (rows[r][c] === "") continue;
        cells[colName(c) + (r + 1)] = csvValue(rows[r][c], sep);
      }
    }
    return {cells: cells};
  }

  var api = {write: write, read: read, toCsv: toCsv, fromCsv: fromCsv,
    // small helpers, exposed for tests and the page
    shiftFormula: shiftFormula, plainNames: plainNames, structured: structured, listRuns: listRuns};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.sheetXlsx = api;
})();
