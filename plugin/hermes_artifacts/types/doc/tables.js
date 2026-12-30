/* A table in the doc: its cell menu, a range of cells, the grips and add buttons around it, and a column's width.
 * It changes the table's own DOM and hands the block to doc.save; editor.js writes it back as Markdown.
 *
 * window.docTables(doc) -> the functions listed at the end. `doc` is what doc.js lends: the texts, menus and saving. */
(function () {
  "use strict";
  var MIN_WIDTH = 40, MAX_WIDTH = 1200, EDGE = 5; // EDGE: how near a column's border the pointer takes hold of it
  var WIDTHS = ["narrow", "medium", "wide", "extra"];

  window.docTables = function (doc) {
    var T = doc.T, h = doc.h, kit = doc.kit, page = doc.page, E = window.docEdit;

    // ---------------------------------------------------------------- rows, columns, cells
    function cellsOf(row) { return Array.prototype.filter.call(row.children, function (c) { return c.tagName === "TD" || c.tagName === "TH"; }); }
    function rowsOf(table) { return Array.prototype.filter.call(table.querySelectorAll("tr"), function (tr) { return tr.closest("table") === table; }); }
    function cellOf(node) { node = node && (node.nodeType === 1 ? node : node.parentNode); return node && node.closest ? node.closest("td,th") : null; }
    function cellAt(table, row, col) { var tr = rowsOf(table)[row]; return tr && cellsOf(tr)[col]; }
    function placeOf(cell) { return { row: rowsOf(cell.closest("table")).indexOf(cell.parentNode), col: cellsOf(cell.parentNode).indexOf(cell) }; }
    function headCells(table) { return cellsOf(rowsOf(table)[0]); }
    function blockElOf(table) { return table.closest(".doc-blk"); }
    function done(table) { doc.save(blockElOf(table)); hide(); }

    function addRow(table, at, below) {
      var rows = rowsOf(table), ref = rows[Math.max(0, Math.min(at, rows.length - 1))], tr = document.createElement("tr");
      headCells(table).forEach(function () { tr.appendChild(document.createElement("td")); });
      if (ref.parentNode.tagName === "THEAD") { var body = table.querySelector("tbody") || table.appendChild(document.createElement("tbody")); body.insertBefore(tr, body.firstChild); }
      else if (below) ref.after(tr); else ref.before(tr);
      return tr;
    }
    function addCol(table, at, right) {
      rowsOf(table).forEach(function (row) {
        var cells = cellsOf(row), ref = cells[Math.max(0, Math.min(at, cells.length - 1))], cell = document.createElement(ref.tagName);
        if (right) ref.after(cell); else ref.before(cell);
      });
    }
    function moveCell(cell, step) { // Tab: the next cell, a new row after the last
      var table = cell.closest("table"), place = placeOf(cell), cols = headCells(table).length, next = place.row * cols + place.col + step;
      if (next < 0) return;
      if (next >= rowsOf(table).length * cols) addRow(table, rowsOf(table).length - 1, true);
      E.placeCaret(cellAt(table, Math.floor(next / cols), next % cols), true);
    }
    function moveCellDown(cell) {
      var place = placeOf(cell), below = cellAt(cell.closest("table"), place.row + 1, place.col);
      if (below) E.placeCaret(below, true);
    }
    function sortRows(table, col, direction) {
      var rows = rowsOf(table).slice(1);
      if (!rows.length) return;
      function number(text) { var n = parseFloat(text.replace(/\s/g, "").replace(",", ".")); return isFinite(n) ? n : null; }
      var keyed = rows.map(function (row) { var text = ((cellsOf(row)[col] || {}).textContent || "").trim(); return { row: row, text: text, number: number(text) }; });
      keyed.sort(function (a, b) {
        if (!a.text || !b.text) return a.text ? -1 : b.text ? 1 : 0; // blank cells go last, whichever way it sorts
        return (a.number !== null && b.number !== null ? a.number - b.number : a.text.localeCompare(b.text, doc.lang)) * direction;
      });
      rows[0].parentNode.append.apply(rows[0].parentNode, keyed.map(function (k) { return k.row; }));
    }

    // ---------------------------------------------------------------- a range of cells
    var range = null; // {block, nth, from: {row, col}, to: {row, col}}: the block's nth table (it may be drawn again meanwhile); from is where it began
    function homeOf(table) { var el = blockElOf(table); return { block: el.getAttribute("data-block"), nth: Array.prototype.indexOf.call(el.querySelectorAll("table"), table) }; }
    function tableAt(home) { var el = home && doc.blockEl(home.block); return el && el.querySelectorAll("table")[home.nth] || null; }
    function mark(on) { page.querySelectorAll(".is-sel").forEach(function (c) { c.classList.remove("is-sel"); }); if (on) rangeCells().forEach(function (c) { c.classList.add("is-sel"); }); }
    function box() {
      return { top: Math.min(range.from.row, range.to.row), bottom: Math.max(range.from.row, range.to.row),
        left: Math.min(range.from.col, range.to.col), right: Math.max(range.from.col, range.to.col) };
    }
    function rangeCells() {
      var table = tableAt(range);
      if (!table) return [];
      var b = box(), out = [];
      rowsOf(table).slice(b.top, b.bottom + 1).forEach(function (row) { out = out.concat(cellsOf(row).slice(b.left, b.right + 1)); });
      return out;
    }
    function clearRange() {
      if (!range) return;
      range = null;
      mark(false);
      doc.rangeChanged();
    }
    function setRange(table, from, to) {
      range = Object.assign(homeOf(table), { from: from, to: to });
      mark(true);
      var first = cellAt(table, from.row, from.col); // the caret waits where it began: the keys go to this block
      if (first) { blockElOf(table).focus({ preventScroll: true }); E.placeCaret(first, true); }
      doc.rangeChanged();
    }
    /** The range as the toolbar needs it: its cells' block, words and place. */
    function selected() {
      var cells = rangeCells();
      if (!cells.length) return null;
      var a = cells[0].getBoundingClientRect(), z = cells[cells.length - 1].getBoundingClientRect();
      return { cell: cells[0], ids: [range.block], text: rangeText() || " ",
        rect: { left: a.left, top: a.top, right: z.right, bottom: z.bottom, width: z.right - a.left } };
    }
    /** What `act` does to the selected words, done to each selected cell's words. */
    function eachSelected(act) {
      var kept = range;
      rangeCells().forEach(function (cell) {
        if (!cell.textContent.trim()) return;
        var all = document.createRange(); all.selectNodeContents(cell);
        var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(all);
        act();
      });
      if (kept) setRange(tableAt(kept), kept.from, kept.to);
    }
    function rangeText() {
      var b = box();
      return rowsOf(tableAt(range)).slice(b.top, b.bottom + 1).map(function (row) {
        return cellsOf(row).slice(b.left, b.right + 1).map(function (c) { return c.textContent.trim().replace(/\s+/g, " "); }).join("\t");
      }).join("\n");
    }
    function rangeHtml() {
      var b = box();
      return "<table>" + rowsOf(tableAt(range)).slice(b.top, b.bottom + 1).map(function (row) {
        return "<tr>" + cellsOf(row).slice(b.left, b.right + 1).map(function (c) { return "<td>" + c.innerHTML + "</td>"; }).join("") + "</tr>";
      }).join("") + "</table>";
    }
    function emptyCells() {
      doc.keepTyped();
      rangeCells().forEach(function (c) { c.textContent = ""; });
      doc.save(doc.blockEl(range.block));
    }
    /** A key pressed with the caret in `cell`: true when it was the range's. */
    function key(e, cell) {
      var command = e.ctrlKey || e.metaKey, step = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
      if (step && e.shiftKey && !command && !e.altKey) {
        if (!range && step[1] && !E.caretAt(cell, step[1] > 0)) return false; // within a cell's words: a selection of words
        var table = cell.closest("table"), from = range ? range.from : placeOf(cell), to = range ? range.to : from;
        to = { row: to.row + step[0], col: to.col + step[1] };
        if (cellAt(table, to.row, to.col)) setRange(table, from, to);
        e.preventDefault();
        return true;
      }
      if (!range) return false;
      if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); emptyCells(); return true; }
      if (e.key === "Escape") { e.preventDefault(); clearRange(); return true; }
      if (!command && !/^(Shift|Control|Alt|Meta|F10|ContextMenu)$/.test(e.key)) clearRange();
      return false;
    }
    document.addEventListener("copy", copyRange);
    document.addEventListener("cut", copyRange);
    function copyRange(e) {
      if (!range || !rangeCells().length) return;
      e.preventDefault();
      e.clipboardData.setData("text/plain", rangeText());
      e.clipboardData.setData("text/html", rangeHtml());
      if (e.type === "cut") emptyCells();
    }
    /** Copied cells (another table's, a spreadsheet's) go over the cells from `cell` on, with rows added as needed;
     *  what is wider than the table adds columns. False when the clipboard holds no cells. */
    function pasteCells(cell, data) {
      var html = data.getData("text/html"), text = data.getData("text/plain"), grid;
      if (/<table[\s>]/i.test(html)) {
        var clean = window.docClean.html(html), source = clean.querySelector("table");
        if (!source || clean.textContent.trim() !== source.textContent.trim()) return false; // more than a table was copied
        grid = rowsOf(source).map(function (row) { return cellsOf(row).map(function (c) { return doc.inlineHtml(E.inlineMd(c, { table: true }).trim()); }); });
      } else if (/\t/.test(text)) {
        grid = text.replace(/\r/g, "").replace(/\n$/, "").split("\n").map(function (line) { return line.split("\t").map(kit.esc); });
      } else return false;
      var table = cell.closest("table"), start = placeOf(cell), width = Math.max.apply(null, grid.map(function (r) { return r.length; }));
      if (grid.length > 2000 || width > 100) return false; // shortcut: 2000 rows at once, past it the paste is a table of its own
      doc.keepTyped();
      while (rowsOf(table).length < start.row + grid.length) addRow(table, 1e9, true);
      while (headCells(table).length < start.col + width) addCol(table, 1e9, true);
      var rows = rowsOf(table);
      grid.forEach(function (line, r) {
        var cells = cellsOf(rows[start.row + r]);
        line.forEach(function (words, c) { cells[start.col + c].innerHTML = words; });
      });
      doc.save(blockElOf(table));
      return true;
    }
    // A press in one cell drawn into another selects the cells between them; Shift and a click does too.
    var pressed = null;
    page.addEventListener("mousedown", function (e) {
      var cell = cellOf(e.target);
      if (e.button) return; // the right button keeps the range: its menu is about it
      if (cell && !blockElOf(cell).matches("[contenteditable=true]")) cell = null;
      var from = window.getSelection().anchorNode, before = from && cellOf(from);
      if (cell && e.shiftKey && before && before !== cell && before.closest("table") === cell.closest("table")) {
        e.preventDefault();
        setRange(cell.closest("table"), range ? range.from : placeOf(before), placeOf(cell));
        return;
      }
      clearRange();
      pressed = cell && Object.assign(homeOf(cell.closest("table")), { at: placeOf(cell) });
    });
    document.addEventListener("mousedown", function (e) {
      if (range && !cellOf(e.target) && !e.target.closest(".doc-tui, .doc-rmenu, .doc-selbar, .kit-menu, .doc-dlg")) clearRange();
    });
    document.addEventListener("mouseup", function () {
      if (pressed && range) setTimeout(function () { var first = rangeCells()[0]; if (first) E.placeCaret(first, true); }, 0);
      pressed = null;
    });
    page.addEventListener("mousemove", function (e) {
      if (!pressed || !(e.buttons & 1)) return;
      var cell = cellOf(e.target), table = tableAt(pressed);
      if (!cell || cell.closest("table") !== table) return;
      var to = placeOf(cell);
      if (!range && to.row === pressed.at.row && to.col === pressed.at.col) return; // within one cell: a selection of words
      if (range && range.to.row === to.row && range.to.col === to.col) E.placeCaret(cellAt(table, pressed.at.row, pressed.at.col), true); // the browser's own selection stays out
      else setRange(table, pressed.at, to);
    });

    // ---------------------------------------------------------------- a column's width
    /** width: a name of WIDTHS, px, or "" (as wide as its words). */
    function setWidth(table, col, width) {
      var head = headCells(table)[col];
      if (!head) return;
      letGo();
      WIDTHS.forEach(function (name) { head.classList.remove("cw-" + name); });
      head.removeAttribute("data-col"); head.style.width = head.style.minWidth = "";
      if (typeof width === "number") {
        width = Math.round(Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, width)));
        head.setAttribute("data-col", width); head.style.width = head.style.minWidth = width + "px";
      } else if (width) head.classList.add("cw-" + width);
    }
    function widthName(head) { return head.hasAttribute("data-col") ? null : (/\bcw-(\w+)\b/.exec(head.className) || [0, ""])[1]; }
    // While someone types in a long table its columns keep their width: Chrome measures every cell again at each key to fit
    // them to the words. Words that no longer fit their line widen the column by a step; a pause fits them all again.
    var LONG = 30, STEP = 48, FIT_PAUSE = 500; // rows, px, ms
    var held = null; // {table, heads: [[width, minWidth] as they were], cell, height, timer}
    function letGo() {
      if (!held) return;
      var was = held, heads = headCells(was.table);
      held = null;
      clearTimeout(was.timer);
      was.table.style.display = was.table.style.tableLayout = was.table.style.width = "";
      was.heads.forEach(function (widths, i) { if (heads[i]) { heads[i].style.width = widths[0]; heads[i].style.minWidth = widths[1]; } });
    }
    function hold(cell) {
      var table = cell.closest("table");
      if (held && held.table === table) { if (held.cell !== cell) { held.cell = cell; held.height = cell.offsetHeight; } return; }
      letGo();
      var rows = rowsOf(table);
      if (rows.length < LONG || table.scrollWidth > table.clientWidth || getComputedStyle(table).display === "table") return; // one that scrolls sideways stays as it is
      var heads = cellsOf(rows[0]), widths = heads.map(function (head) { return head.getBoundingClientRect().width / doc.zoom(); });
      held = { table: table, heads: heads.map(function (head) { return [head.style.width, head.style.minWidth]; }), cell: cell, height: cell.offsetHeight };
      table.style.width = table.offsetWidth + "px"; table.style.display = "table"; table.style.tableLayout = "fixed";
      heads.forEach(function (head, i) { head.style.width = widths[i] + "px"; });
    }
    function widen() {
      var cell = held.cell, height = cell.offsetHeight, head = headCells(held.table)[placeOf(cell).col], room = held.table.parentElement.clientWidth - held.table.offsetWidth;
      if (height <= held.height || room < STEP || widthName(head) !== "") { held.height = height; return; }
      head.style.width = parseFloat(head.style.width) + STEP + "px";
      held.table.style.width = parseFloat(held.table.style.width) + STEP + "px";
    }
    page.addEventListener("beforeinput", function () { var cell = cellOf(window.getSelection().anchorNode); if (cell && cell.isContentEditable) hold(cell); });
    page.addEventListener("input", function () {
      if (!held) return;
      if (!held.table.isConnected) { held = null; return; }
      widen();
      clearTimeout(held.timer);
      held.timer = setTimeout(letGo, FIT_PAUSE);
    });
    page.addEventListener("focusout", letGo);
    var edge = h("div", { "class": "doc-tui doc-tui-edge", "data-comment-hide": "", hidden: true });
    document.body.appendChild(edge);
    edge.addEventListener("pointerdown", function (e) {
      var table = around.table, col = +edge.dataset.col, startX = e.clientX, widths;
      if (!table || e.button) return;
      e.preventDefault();
      doc.keepTyped();
      edge.setPointerCapture(e.pointerId);
      function move(ev) {
        if (!widths) { // the other columns keep the width they show
          widths = headCells(table).map(function (c) { return c.offsetWidth; });
          widths.forEach(function (w, i) { setWidth(table, i, w); });
        }
        setWidth(table, col, widths[col] + (ev.clientX - startX) / doc.zoom());
        placeEdge(table, col);
      }
      function up() {
        edge.removeEventListener("pointermove", move); edge.removeEventListener("pointerup", up); edge.removeEventListener("pointercancel", up);
        if (widths) done(table);
      }
      edge.addEventListener("pointermove", move); edge.addEventListener("pointerup", up); edge.addEventListener("pointercancel", up);
    });
    function placeEdge(table, col) {
      var head = headCells(table)[col].getBoundingClientRect(), all = table.getBoundingClientRect();
      if (head.right > all.right + 2) { edge.hidden = true; return; } // scrolled out of the table's sight
      edge.dataset.col = col;
      place(edge, head.right - EDGE, all.top, 2 * EDGE, all.height);
    }

    // ---------------------------------------------------------------- the cell menu
    function paint(cell, color) { cell.className = cell.className.replace(/\bmd-bg-[a-z]+\b/g, "").trim(); if (color) cell.classList.add("md-bg-" + color); }
    function align(cell, side) { // Markdown aligns a whole column
      var table = cell.closest("table"), b = areaOf(cell);
      rowsOf(table).forEach(function (row) { cellsOf(row).slice(b.left, b.right + 1).forEach(function (c) { c.style.textAlign = side; }); });
      done(table);
    }
    function alignItems(cell) {
      return [["alignL", T.alignL, ""], ["alignC", T.alignC, "center"], ["alignR", T.alignR, "right"]].map(function (a) {
        return { icon: a[0], label: a[1], active: (cell.style.textAlign.replace("left", "")) === a[2], onClick: function () { doc.keepTyped(); align(cell, a[2]); } };
      });
    }
    /** What a menu at `cell` is about: the range it is in, or the cell alone. */
    function areaOf(cell) {
      if (rangeCells().indexOf(cell) >= 0) return box();
      var place = placeOf(cell);
      return { top: place.row, bottom: place.row, left: place.col, right: place.col };
    }
    function items(cell) {
      var table = cell.closest("table"), b = areaOf(cell), rows = rowsOf(table), cols = headCells(table).length;
      var chosen = rangeCells().indexOf(cell) >= 0 ? rangeCells() : [cell], rowCount = b.bottom - b.top + 1, colCount = b.right - b.left + 1;
      function act(change) { return function () { change(); done(table); }; }
      function eachRow(change) { return act(function () { rows.forEach(function (row) { change(cellsOf(row)); }); }); }
      function many(one, several, n) { return n > 1 ? several.replace("{n}", n) : one; }
      function widthItem(label, width, from, to) {
        return { label: label, active: width !== "" && widthName(headCells(table)[b.left]) === width, onClick: act(function () { for (var i = from; i <= to; i++) setWidth(table, i, width); }) };
      }
      var spread = colCount > 1 ? [b.left, b.right] : [0, cols - 1];
      return [
        doc.canComment && { icon: "comment", label: T.comment, onClick: function () { doc.comment(blockElOf(table).getAttribute("data-block"), chosen.map(function (c) { return c.textContent.trim(); }).join(" ")); } },
        { icon: "duplicate", label: T.copy, onClick: function () {
          var had = range; if (!had) setRange(table, placeOf(cell), placeOf(cell));
          document.execCommand("copy");
          if (!had) clearRange();
        } },
        { sep: true },
        { icon: "plus", label: T.insert, sub: [
          { icon: "rowAbove", label: T.rowAbove, disabled: b.top < 1, onClick: act(function () { addRow(table, b.top, false); }) }, // Markdown's first row is the header
          { icon: "rowBelow", label: T.rowBelow, onClick: act(function () { addRow(table, b.bottom, true); }) },
          { icon: "colLeft", label: T.colLeft, onClick: act(function () { addCol(table, b.left, false); }) },
          { icon: "colRight", label: T.colRight, onClick: act(function () { addCol(table, b.right, true); }) }] },
        { icon: "move", label: T.move, sub: [
          { icon: "up", label: T.moveRowUp, disabled: b.top < 2, onClick: act(function () { rows[b.bottom].after(rows[b.top - 1]); }) },
          { icon: "down", label: T.moveRowDown, disabled: b.top < 1 || b.bottom >= rows.length - 1, onClick: act(function () { rows[b.top].before(rows[b.bottom + 1]); }) },
          { icon: "colLeft", label: T.moveColLeft, disabled: b.left < 1, onClick: eachRow(function (cells) { cells[b.right].after(cells[b.left - 1]); }) },
          { icon: "colRight", label: T.moveColRight, disabled: b.right >= cols - 1, onClick: eachRow(function (cells) { cells[b.left].before(cells[b.right + 1]); }) }] },
        { sep: true },
        { icon: "sortAsc", label: T.sortAsc, onClick: act(function () { sortRows(table, b.left, 1); }) },
        { icon: "sortDesc", label: T.sortDesc, onClick: act(function () { sortRows(table, b.left, -1); }) },
        { sep: true },
        { icon: "alignL", label: T.align, sub: alignItems(cell) },
        { icon: "palette", label: T.fill, sub: [""].concat(window.md.COLORS).map(function (color) {
          return { swatch: color || "none", label: color ? T.colors[color] : T.none, active: ((/\bmd-bg-([a-z]+)\b/.exec(cell.className) || [0, ""])[1]) === color,
            onClick: act(function () { chosen.forEach(function (c) { paint(c, color); }); }) };
        }) },
        { icon: "width", label: T.colWidth, sub: [widthItem(T.wNarrow, "narrow", b.left, b.right), widthItem(T.wMedium, "medium", b.left, b.right), widthItem(T.wWide, "wide", b.left, b.right),
          widthItem(T.wExtra, "extra", b.left, b.right), { sep: true }, Object.assign(widthItem(T.wFit, "", b.left, b.right), { disabled: headCells(table).every(function (head) { return !widthName(head) && !head.hasAttribute("data-col"); }) }), widthItem(T.wFitAll, "", 0, cols - 1)] },
        { icon: "width", label: T.distribute, disabled: cols < 2, onClick: act(function () {
          var total = 0, i, heads = headCells(table);
          for (i = spread[0]; i <= spread[1]; i++) total += heads[i].offsetWidth;
          for (i = spread[0]; i <= spread[1]; i++) setWidth(table, i, total / (spread[1] - spread[0] + 1));
        }) },
        { icon: "dropdown", label: T.dropdown, onClick: function () { doc.dropdownFor(headCells(table)[b.left].textContent.trim()).then(function (chip) { if (chip) chipInCells(table, chosen, chip); }); } },
        { icon: "date", label: T.date, onClick: function () { chipInCells(table, chosen, doc.todayChip()); } },
        { sep: true },
        { icon: "trash", label: T.del, danger: true, sub: [
          { icon: "delRow", label: many(T.delRow, T.delRows, rowCount), disabled: b.top < 1 || rows.length - rowCount < 2, onClick: act(function () { rows.slice(b.top, b.bottom + 1).forEach(function (row) { row.remove(); }); clearRange(); }) },
          { icon: "delCol", label: many(T.delCol, T.delCols, colCount), disabled: colCount >= cols, onClick: act(function () { rows.forEach(function (row) { cellsOf(row).slice(b.left, b.right + 1).forEach(function (c) { c.remove(); }); }); clearRange(); }) },
          { icon: "trash", label: T.delTable, danger: true, onClick: function () { hide(); clearRange(); doc.removeTable(blockElOf(table).getAttribute("data-block")); } }] }
      ].filter(Boolean);
    }
    function chipInCells(table, cells, chip) {
      if (!table.isConnected) return; // the table was drawn again while its question stood
      doc.keepTyped();
      cells.forEach(function (cell) {
        if (cell.textContent.trim()) cell.append(" ");
        else cell.textContent = "";
        cell.insertAdjacentHTML("beforeend", doc.inlineHtml(chip) + "&nbsp;");
      });
      done(table);
    }
    function menu(cell, x, y, from) { doc.keepTyped(); doc.richMenu(x, y, items(cell), 0, from); }
    page.addEventListener("contextmenu", function (e) {
      var cell = doc.live && cellOf(e.target);
      if (!cell || !cell.closest(".doc-blk[contenteditable=true]")) return;
      e.preventDefault();
      if (range && rangeCells().indexOf(cell) < 0) clearRange();
      menu(cell, e.clientX, e.clientY);
    });

    // ---------------------------------------------------------------- the grips and add buttons round the table under the pointer
    function button(name, label, icon) {
      var b = h("button", { type: "button", "class": "doc-tui doc-tui-" + name, "data-comment-hide": "", title: label, "aria-label": label, html: icon, hidden: true });
      b.addEventListener("mousedown", function (e) { e.preventDefault(); });
      document.body.appendChild(b);
      return b;
    }
    var parts = { row: button("row", T.rowMenu, ""), col: button("col", T.colMenu, ""), addRow: button("add", T.addRow, kit.icon("plus")), addCol: button("add", T.addCol, kit.icon("plus")), edge: edge };
    var around = { table: null, row: 0, col: 0 };
    function hide() { Object.keys(parts).forEach(function (k) { parts[k].hidden = true; }); around.table = null; }
    function place(el, x, y, width, height) {
      el.hidden = false; el.style.left = x + "px"; el.style.top = y + "px";
      if (width != null) { el.style.width = width + "px"; el.style.height = height + "px"; }
    }
    function show(table, cell, x) {
      var all = table.getBoundingClientRect(), rows = rowsOf(table);
      around.table = table;
      place(parts.addRow, all.left, all.bottom + 6);
      place(parts.addCol, Math.min(all.right + 6, innerWidth - 24), rows[0].getBoundingClientRect().top + 8);
      if (!cell) return;
      var at = placeOf(cell), row = cell.parentNode.getBoundingClientRect(), here = cell.getBoundingClientRect(), middle = here.left + here.width / 2;
      around.row = at.row; around.col = at.col;
      place(parts.row, all.left - 5, row.top + row.height / 2 - 9);
      if (middle > all.left && middle < all.right) place(parts.col, middle - 9, all.top - 5); else parts.col.hidden = true;
      if (here.right - x < EDGE) placeEdge(table, at.col);
      else if (x - here.left < EDGE && at.col > 0) placeEdge(table, at.col - 1);
      else edge.hidden = true;
    }
    /** The pointer moved: over a table its grips show, away from it they go. */
    function hover(e) {
      if (e.buttons & 1 && range) { hide(); return; }
      var cell = cellOf(e.target), table = cell && cell.closest("table");
      if (table && table.closest(".doc-blk[contenteditable=true]")) { show(table, cell, e.clientX); return; }
      if (!around.table) return;
      if (!around.table.isConnected) { hide(); return; }
      var all = around.table.getBoundingClientRect();
      if (e.clientX < all.left - 34 || e.clientX > all.right + 44 || e.clientY < all.top - 20 || e.clientY > all.bottom + 34) hide();
    }
    function gripMenu(grip, from, to) {
      var table = around.table;
      if (!table) return;
      setRange(table, from, to);
      var r = grip.getBoundingClientRect();
      menu(cellAt(table, from.row, from.col), r.left, r.bottom + 4, grip);
    }
    parts.row.addEventListener("click", function () { gripMenu(parts.row, { row: around.row, col: 0 }, { row: around.row, col: headCells(around.table).length - 1 }); });
    parts.col.addEventListener("click", function () { gripMenu(parts.col, { row: 0, col: around.col }, { row: rowsOf(around.table).length - 1, col: around.col }); });
    function grow(table, added) { // the caret goes to what was added
      doc.save(blockElOf(table)); blockElOf(table).focus(); E.placeCaret(added, true);
      show(table, null);
    }
    parts.addRow.addEventListener("click", function () { var table = around.table; if (table) { doc.keepTyped(); grow(table, addRow(table, 1e9, true).firstChild); } });
    parts.addCol.addEventListener("click", function () {
      var table = around.table; if (!table) return;
      doc.keepTyped();
      addCol(table, 1e9, true);
      table.scrollLeft = table.scrollWidth;
      var heads = headCells(table); grow(table, heads[heads.length - 1]);
    });
    page.addEventListener("scroll", function (e) { if (e.target.tagName === "TABLE") hide(); }, true);

    return { cellOf: cellOf, menu: menu, alignItems: alignItems, hover: hover, hide: hide, key: key, moveCell: moveCell, moveCellDown: moveCellDown,
      selected: selected, eachSelected: eachSelected, drawn: function (id) { if (range && range.block === id) mark(true); }, pasteCells: pasteCells };
  };
})();
