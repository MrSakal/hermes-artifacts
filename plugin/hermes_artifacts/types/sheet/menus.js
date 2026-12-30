/* The context menus of a sheet: a cell or a range, a column's and a row's header, a sheet's tab, the list of sheets.
 * window.sheetMenus(app) -> {cell(x, y), header(x, y, cols), tab(button, sheet), sheets(button), freeze(), sort()} */
window.sheetMenus = function (app) {
  "use strict";
  var kit = window.kit, T = app.T, S = app.S, fill = app.fill, colName = app.colName;
  var W = app.words({
    en: { insert: "Insert rows or columns", clear: "Clear", contents: "Contents", formatting: "Formatting", del: "Delete rows or columns", makeChart: "Make chart", sortYou: "Sort · for you only", small: "Ascending — smallest first", large: "Descending — largest first",
      only: "Show only {v}", without: "Leave out {v}", customFilter: "Custom filter…", noRows: "No rows", row1: "1 row", row2: "2 rows", rowsTo: "Rows 1 to {n}", noCols: "No columns", col1: "1 column", col2: "2 columns", colsTo: "Columns A to {c}",
      cellType: "Cell type", history: "View history", resizeCol: "Resize column…", resizeRow: "Resize row…", colQ: "Column width in pixels (40–800)",
      rowQ: "Row height in pixels (16–400)", rowAuto: "Usual height", hideCol: "Hide column", hideRow: "Hide row", showCols: "Show hidden columns", showRows: "Show hidden rows", badSize: "That is not a size within the limits", copyLink: "Copy link to sheet",
      move: "Move", addSheet: "Add sheet", blanks: "(empty)", hideSheet: "Hide sheet", hiddenSheet: "{n} (hidden)", pivot: "Pivot table", saveUsual: "Save as default" },
    hu: { insert: "Sorok vagy oszlopok beszúrása", clear: "Törlés", contents: "Tartalom", formatting: "Formázás", del: "Sorok vagy oszlopok törlése", makeChart: "Diagram készítése", sortYou: "Rendezés · csak neked", small: "Növekvő — legkisebb elöl", large: "Csökkenő — legnagyobb elöl",
      only: "Csak ez látszódjon: {v}", without: "Ez ne látszódjon: {v}", customFilter: "Egyéni szűrő…", noRows: "Egy sor sem", row1: "1 sor", row2: "2 sor", rowsTo: "1–{n}. sor", noCols: "Egy oszlop sem", col1: "1 oszlop", col2: "2 oszlop", colsTo: "A–{c} oszlop",
      cellType: "Cellatípus", history: "Előzmények megtekintése", resizeCol: "Oszlop méretezése…", resizeRow: "Sor méretezése…", colQ: "Oszlopszélesség képpontban (40–800)",
      rowQ: "Sormagasság képpontban (16–400)", rowAuto: "Szokásos magasság", hideCol: "Oszlop elrejtése", hideRow: "Sor elrejtése", showCols: "Rejtett oszlopok megjelenítése", showRows: "Rejtett sorok megjelenítése", badSize: "Ez a méret nincs a határok között", copyLink: "Munkalap linkjének másolása",
      move: "Áthelyezés", addSheet: "Munkalap hozzáadása", blanks: "(üres)", hideSheet: "Munkalap elrejtése", hiddenSheet: "{n} (rejtett)", pivot: "Kimutatás", saveUsual: "Mentés alapértelmezettként" }
  });
  function open(x, y, items) { kit.menu(app.pointAnchor(x, y), items, function () { if (!document.querySelector(".sh-pop, .dc-pop, .dc-card :focus")) app.grid.focus(); }); }
  function command(name, keys) { return function () { app.grid.focus(); try { document.execCommand(name); } catch (e) { kit.toast(keys); } }; }
  function talk() {
    return [app.canComment() ? { icon: "comment", label: T.comment, keys: "Ctrl+Alt+M", onClick: app.commentSel } : null, app.canAsk() ? { icon: "sparkle", label: T.ask, onClick: app.askSel } : null, { sep: true }];
  }
  function clipboard(edit) {
    return [edit ? { icon: "bd-cut", label: T.cut, keys: "Ctrl+X", onClick: command("cut", "Ctrl+X") } : null, { icon: "copy", label: T.copy, keys: "Ctrl+C", onClick: command("copy", "Ctrl+C") }].concat(edit ? [
      { icon: "bd-paste", label: T.paste, keys: "Ctrl+V", onClick: function () { app.pasteFromMenu(false); } }, { label: T.pasteVals, keys: "Ctrl+Shift+V", onClick: function () { app.pasteFromMenu(true); } }] : [], [{ sep: true }]);
  }
  function clear() { return [{ label: W.contents, keys: "Backspace", onClick: app.clearSel }, { label: W.formatting, keys: "Ctrl+\\", onClick: app.clearFormats }]; }
  function sort() {
    return [{ hint: W.sortYou }, { icon: "sortAsc", label: W.small, onClick: function () { app.views.sortBy([{ c: app.sc, desc: false }]); } }, { icon: "sortDesc", label: W.large, onClick: function () { app.views.sortBy([{ c: app.sc, desc: true }]); } },
      { sep: true }, { icon: "sh-sort", label: T.sortCustom, onClick: app.openSort }];
  }
  function filter() {
    var value = app.views.shown(S(), app.sr, app.sc) || W.blanks;
    if (value.length > 30) value = value.slice(0, 29) + "…";
    return [{ label: fill(W.only, { v: value }), onClick: function () { app.views.showOnly(false); } }, { label: fill(W.without, { v: value }), onClick: function () { app.views.showOnly(true); } }, { sep: true },
      { icon: "sh-filter", label: W.customFilter, onClick: app.views.filterHere }];
  }
  function freeze() {
    var now = S().freeze, R = app.selR(), rows = Math.min(R.r2 + 1, 50), cols = Math.min(R.c2 + 1, 20);
    if (app.selMode === "cols") rows = 0;
    if (app.selMode === "rows") cols = 0;
    function byRows(n, label) { return { label: label, on: now.rows === n, onClick: function () { app.setFreeze(n, now.cols); } }; }
    function byCols(n, label) { return { label: label, on: now.cols === n, onClick: function () { app.setFreeze(now.rows, n); } }; }
    return [byRows(0, W.noRows), byRows(1, W.row1), byRows(2, W.row2), rows > 2 ? byRows(rows, fill(W.rowsTo, { n: rows })) : null, { sep: true },
      byCols(0, W.noCols), byCols(1, W.col1), byCols(2, W.col2), cols > 2 ? byCols(cols, fill(W.colsTo, { c: colName(cols - 1) })) : null];
  }
  /** The last group of every menu over cells: what they hold and how they look. */
  function looks() {
    var tools = app.tools.items, merged = app.canUnmerge(), many = app.multi(), s = S(), type = s.fmt[app.key(app.sr, app.sc)] || {};
    var formats = tools.formats();
    return [many || merged ? { icon: merged ? "sh-unmerge" : "sh-merge", label: merged ? T.unmerge : T.merge, onClick: merged ? app.unmergeSel : app.mergeSel } : null,
      { icon: "tag", label: app.tables.labels.names, items: app.tables.nameItems() },
      { icon: "sh-num", label: W.cellType + (type.options ? " · " + T.dropdown : type.check ? " · " + T.checkbox : ""), items: formats },
      { icon: "text", label: W.formatting, items: tools.text().slice(0, 2).concat([{ icon: "bold", label: T.bold, keys: "Ctrl+B", on: !!type.bold, onClick: function () { app.toggleFmt("bold"); } }, { icon: "italic", label: T.italic, keys: "Ctrl+I", on: !!type.italic, onClick: function () { app.toggleFmt("italic"); } },
        { sep: true }], tools.align(), [{ sep: true }, { icon: "sh-borders", label: T.borders + "…", onClick: function () { app.tools.borders(null); } }, { sep: true }], app.tables.items(), [{ sep: true }, { label: W.saveUsual, onClick: app.tables.saveUsual }]) },
      { icon: "sh-rules", label: T.rules, items: tools.rule() }];
  }
  function history() { return app.canHistory() ? [{ sep: true }, { icon: "history", label: W.history, onClick: app.openHistory }] : []; }
  function chart() { return { icon: "sh-chart", label: W.makeChart, items: app.charts.kindItems(function (k) { return { icon: k[2], label: k[1], onClick: function () { app.charts.add(k[0]); } }; }) }; }
  function pivot() {
    var here = app.pivotCard.here();
    return here ? { icon: "table", label: app.pivotCard.labels.edit, onClick: function () { app.pivotCard.open(here.key); } } : { icon: "table", label: W.pivot, items: app.pivotCard.items() };
  }
  function insertAll() {
    return [{ icon: "sh-rowAbove", label: T.rowAbove, onClick: function () { app.insRows(false); } }, { icon: "sh-rowBelow", label: T.rowBelow, onClick: function () { app.insRows(true); } }, { sep: true },
      { icon: "sh-colLeft", label: T.colLeft, onClick: function () { app.insCols(false); } }, { icon: "sh-colRight", label: T.colRight, onClick: function () { app.insCols(true); } }];
  }
  function cell(x, y) {
    if (app.ro()) return open(x, y, talk().concat(clipboard(false), app.links.items(), app.preview ? [] : [{ icon: "sh-sort", label: T.sort, items: sort() }, { icon: "sh-filter", label: T.filter, items: filter() }]));
    var many = app.multi();
    open(x, y, talk().concat(clipboard(true), [{ icon: "sh-rows", label: W.insert, items: insertAll() }, chart(), pivot()], app.links.items(), [{ sep: true }, { label: W.clear, items: clear() },
      { icon: "sh-rowDel", label: W.del, items: [{ icon: "sh-rowDel", label: T.delRows, onClick: app.delRows }, { icon: "sh-colDel", label: T.delCols, onClick: app.delCols }] }, { sep: true },
      { icon: "sh-sort", label: T.sort, items: sort() }, many ? { icon: "sh-filter", label: T.filter, onClick: app.views.filterHere } : { icon: "sh-filter", label: T.filter, items: filter() },
      { icon: "sh-freeze", label: T.freeze, items: freeze() }, app.guard.item(false), { sep: true }], looks(), history()));
  }
  function askSize(question, now, low, high, put) {
    app.ask(question, String(now)).then(function (text) {
      if (text === null) return;
      var px = Math.round(+text);
      if (px >= low && px <= high) put(px); else kit.toast(W.badSize, 0, "error");
    });
  }
  function hiddenIn(list, a, b, rows) { return (list || []).filter(function (x) { var band = app.moves.band(x, rows); return band[0] <= b + 1 && band[1] >= a - 1; }); }
  function setHidden(axis, list) {
    var s = S(), hidden = Object.assign({}, s.look.hidden);
    if (list.length) hidden[axis] = list; else delete hidden[axis];
    app.setLook({ hidden: Object.keys(hidden).length ? hidden : null });
  }
  function hide(cols) {
    var R = app.selR(), s = S(), list = (s.look.hidden || {})[cols ? "cols" : "rows"] || [];
    if (!cols && !app.oneBlock()) return;
    setHidden(cols ? "cols" : "rows", list.concat([app.moves.bandName(cols ? R.c1 : R.r1, cols ? R.c2 : R.r2, !cols)]));
    app.select(cols ? app.sr : R.r2 + 1, cols ? R.c2 + 1 : app.sc, false, "cells");
  }
  function unhide(cols) {
    var R = app.selR(), axis = cols ? "cols" : "rows", list = (S().look.hidden || {})[axis] || [], gone = hiddenIn(list, cols ? R.c1 : R.r1, cols ? R.c2 : R.r2, !cols);
    setHidden(axis, list.filter(function (x) { return gone.indexOf(x) < 0; }));
  }
  function header(x, y, cols) {
    if (app.ro()) return cell(x, y);
    var s = S(), R = app.selR(), hidden = s.look.hidden || {}, now = s.freeze, n = Math.min((cols ? R.c2 : R.r2) + 1, cols ? 20 : 50), frozen = (cols ? now.cols : now.rows) === n, items;
    if (cols) items = [
      { icon: frozen ? "sh-unfreeze" : "sh-freezeCol", label: fill(frozen ? T.unfreezeCols : T.freezeCols, { c: colName(n - 1) }), onClick: function () { app.setFreeze(now.rows, frozen ? 0 : n); } }, { sep: true },
      { icon: "sh-colLeft", label: T.colLeft, keys: "Ctrl+Alt+=", onClick: function () { app.insCols(false); } }, { icon: "sh-colRight", label: T.colRight, onClick: function () { app.insCols(true); } }, chart(), pivot(), { sep: true }].concat(app.lines.moveItems(true), [{ sep: true },
      { label: W.clear, items: clear() }, { icon: "sh-colDel", label: T.delCols, keys: "Ctrl+Alt+-", onClick: app.delCols }, { sep: true },
      { icon: "width", label: W.resizeCol, onClick: function () { askSize(W.colQ, s.cols[colName(R.c1)] || app.DW, 40, 800, function (px) { app.setColWidths(R.c1, R.c2, px); }); } },
      { label: T.fitCols, onClick: function () { app.autofit(R.c1, R.c2); } }, { icon: "eyeOff", label: W.hideCol, keys: "Ctrl+Alt+0", onClick: function () { hide(true); } },
      hiddenIn(hidden.cols, R.c1, R.c2, false).length ? { icon: "eye", label: W.showCols, onClick: function () { unhide(true); } } : null].concat(app.lines.groupItems(true), [{ sep: true },
      { icon: "sh-sort", label: T.sort, items: sort() }, { icon: "sh-filter", label: T.filter, onClick: app.views.filterHere }, app.guard.item(false), { sep: true }]));
    else items = [
      { icon: frozen ? "sh-unfreeze" : "sh-freezeRow", label: fill(frozen ? T.unfreezeRows : T.freezeRows, { r: n }), onClick: function () { app.setFreeze(frozen ? 0 : n, now.cols); } }, { sep: true },
      { icon: "sh-rowAbove", label: T.rowAbove, keys: "Ctrl+Alt+=", onClick: function () { app.insRows(false); } }, { icon: "sh-rowBelow", label: T.rowBelow, onClick: function () { app.insRows(true); } }, chart(), pivot(), { sep: true }].concat(app.lines.moveItems(false), [{ sep: true },
      { label: W.clear, items: clear() }, { icon: "sh-rowDel", label: T.delRows, keys: "Ctrl+Alt+-", onClick: app.delRows }, { sep: true },
      { label: W.resizeRow, onClick: function () { askSize(W.rowQ, (s.look.heights || {})[R.r1 + 1] || 28, 16, 400, function (px) { app.setHeights(px); }); } },
      s.look.heights ? { label: W.rowAuto, onClick: function () { app.setHeights(null); } } : null, { icon: "eyeOff", label: W.hideRow, keys: "Ctrl+Alt+9", disabled: R.r1 < now.rows, onClick: function () { hide(false); } },
      hiddenIn(hidden.rows, R.r1, R.r2, true).length ? { icon: "eye", label: W.showRows, onClick: function () { unhide(false); } } : null].concat(app.lines.groupItems(false), [{ sep: true },
      { icon: "sh-sort", label: T.sort, items: sort() }, { icon: "sh-filter", label: T.filter, onClick: app.views.filterHere }, app.guard.item(false), { sep: true }]));
    open(x, y, talk().concat(clipboard(true), items, looks()));
  }
  function tab(b, s) {
    var book = app.book, i = book.indexOf(s), seen = book.filter(function (x) { return !app.isHiddenTab(x); }), link = app.canLink() ? { icon: "link", label: W.copyLink, keys: "Ctrl+Alt+L", onClick: function () { app.copyLink(s); } } : null;
    if (app.ro()) return link && kit.menu(b, [link]);
    kit.menu(b, [{ icon: "pencil", label: T.rename, onClick: function () { app.renameTab(s); } }, { icon: "copy", label: T.dupSheet, disabled: book.length >= 20, onClick: function () { app.duplicateSheet(s); } }, link, { sep: true },
      app.guard.item(true, s), { icon: "eyeOff", label: W.hideSheet, disabled: seen.length < 2, onClick: function () { app.hideSheet(s, true); } }, { sep: true },
      { icon: "move", label: W.move, disabled: seen.length < 2, items: [{ icon: "prev", label: T.moveL, disabled: s === seen[0], onClick: function () { app.moveSheet(s, i - 1); } }, { icon: "next", label: T.moveR, disabled: s === seen[seen.length - 1], onClick: function () { app.moveSheet(s, i + 1); } }] }, { sep: true },
      { icon: "trash", label: T.delSheet, disabled: seen.length < 2, onClick: function () {
        if (!Object.keys(s.cells).length && !s.charts.length) return app.deleteSheet(s);
        setTimeout(function () { kit.menu(b, [{ hint: T.delSheetQ }, { label: T.del, onClick: function () { app.deleteSheet(s); } }, { label: T.cancel, onClick: function () {} }]); }, 0);
      } }]);
  }
  function sheets(b) {
    kit.menu(b, [app.ro() ? null : { icon: "plus", label: W.addSheet, disabled: app.book.length >= 20, onClick: function () { app.addSheet(); } }, { sep: true }].concat(
      app.book.map(function (s) {
        if (app.isHiddenTab(s)) return { icon: "eyeOff", label: fill(W.hiddenSheet, { n: s.name }), disabled: app.ro(), onClick: function () { app.hideSheet(s, false); } };
        return { on: s === app.book[app.cur], label: s.name, onClick: function () { app.switchTo(app.book.indexOf(s)); } };
      })));
  }
  return { cell: cell, header: header, tab: tab, sheets: sheets, freeze: freeze, sort: sort, hide: hide };
};
