/* hermes-artifacts Sheet runtime: a live spreadsheet the user and Hermes edit together.
 *
 * The workbook lives on the Hermes server (sheets.py) as sparse cells per sheet; the formula engine
 * (formula.js) runs here only. The grid is virtualised: a sticky viewport of up to nine panes (headers,
 * frozen rows/columns, the scrolling body) in which only the visible cells exist, with one selection
 * overlay per pane. Every edit is applied here at once and sent as ops (batched); Hermes' edits arrive
 * through the `sheet` event and glow for a moment. Exports: Excel (.xlsx) and CSV through xlsx.js.
 * The page around the grid is in files of its own, each handed `app` (what of this file they use, see "the parts"):
 * toolbar.js, menus.js, views.js (filter and sort), charts.js, cards.js and search.js.
 */
(function () {
  "use strict";
  window.__hermesDefer = true; // the host's "ready" comes from kit.ready(), after the first real render
  // The UI's words in the app's language (hu over en, key by key).
  function pickLang(t, l) { var o = {}, k; for (k in t.en) o[k] = t.en[k]; for (k in t[l] || {}) o[k] = t[l][k]; return o; }
  var kit = window.kit, h = kit.h, C = kit.content, hm = window.hermes, F = window.sheetFormula || null, X = window.sheetXlsx || null, M = window.sheetMoves;
  var L = /^hu\b/i.test(C.lang || navigator.language || "") ? "hu" : "en";

  // ------------------------------------------------------------------ strings
  var T = pickLang({
    en: { whileSorted: "Leave your sorted view first: these rows are not next to each other in the sheet", kept_look: "the sheet's look", fixAll: "All {n} errors", sortAscN: "Smallest first", sortDescN: "Largest first",
      compact: "Compact rows", zoomFull: "Actual size", themeAuto: "Automatic", themeLight: "Light", themeDark: "Dark", kTime: "Time", kSci: "Scientific", kBigger: "Larger text", kSmaller: "Smaller text", kNow: "Time (now)",
      kRow: "Select the row", kCol: "Select the column", kActive: "Scroll to the active cell", kOne: "Select the active cell only", kNext: "Next match", kInsert: "Insert rows or columns", kDelete: "Delete rows or columns",
      kHideRow: "Hide rows", kHideCol: "Hide columns", kLink: "Copy link to sheet", kCellLink: "Link in the cell", kOpenLink: "Open the cell's link", kGroup: "Group or ungroup rows or columns", kFold: "Close or open a group", kParts: "Next or previous part of the page", kChart: "On a chart: arrows, Shift+arrows, Enter", kChartDoes: "Move it, resize it, change its kind",
      noHost: "Not connected to Hermes: changes won't be saved.", undo: "Undo", redo: "Redo", bold: "Bold", italic: "Italic", underline: "Underline",
      alignL: "Align left", alignC: "Centre", alignR: "Align right", wrap: "Wrap text",
      numFmt: "Number format", nNumber: "Number (0.00)", nPercent: "Percent", 
      nDate: "Date", 
      fill: "Fill colour", textColor: "Text colour", 
      insert: "Insert and delete", rowAbove: "Insert row above", rowBelow: "Insert row below", colLeft: "Insert column left", colRight: "Insert column right",
      delRows: "Delete row", delCols: "Delete column", sortAsc: "Sort A → Z", sortDesc: "Sort Z → A", sort: "Sort",
      freeze: "Freeze panes", 
      clear: "Clear contents", clearFmt: "Clear formats", comment: "Comment", ask: "Ask Hermes", cancel: "Cancel",
      chart: "Chart", cBar: "Bar chart", cLine: "Line chart", cPie: "Pie chart", delChart: "Delete chart", chartNeeds: "Select the data first (labels in the first column)",
      series: "Series", find: "Find", prev: "Previous", next: "Next", close: "Close",
      hist: "History", byYou: "you", byH: "Hermes", byRestore: "restored", 
      restored: "Workbook restored", oldLinks: "This version holds only this sheet, and formulas between the sheets would point to the wrong cells. It cannot be restored.", 
      xlsx: "Excel (.xlsx)", csv: "CSV (this sheet)", imp: "Import", impNew: "Import into a new sheet…", impReplace: "Import, replacing this sheet…",
      building: "Building…", noLib: "The export library didn't load (open the sheet in Hermes Desktop)", noXlsx: "Excel files can't be read or written here", xlsxTooLarge: "Not opened: unpacked, this workbook is over 200 MB",
      saving: "Saving…", saved: "Saved", offline: "Read-only: open the latest version in Hermes Desktop to edit",
      notYet: "Not saved yet: trying again…", notYetSaid: "Your last changes could not be saved yet. They are kept here and sent again until they are.",
      notAll: "Not everything was saved", notSaved: "Not saved: {c}. {why}", whyMoved: "Its rows or columns were changed meanwhile.", whyGone: "The sheet was deleted meanwhile.",
      kept_rules: "conditional formatting", kept_col_width: "column width", kept_freeze: "frozen panes", kept_change_chart: "chart", kept_delete_chart: "chart",
      tooLong: "A cell holds at most 4000 characters", atMost: "At most {n} characters fit here", ddMost: "A dropdown holds at most 50 options of at most 60 characters", noFit: "{n} cells did not fit in the sheet (5000 rows, 100 columns) and were left out",
      notMoved: "Not moved: {why} The cells are where they were.", whyTheirs: "Hermes changed {c} meanwhile.", whyMerged: "A merged cell there holds one value ({c}).",
      inMerged: "Left out, a merged cell holds one value ({c}): {v}", longOut: "Left out, longer than 4000 characters: {c}", copyBig: "Too many cells to copy at once (at most 500 000)",
      cutTitle: "Not everything in this file fits. Left out:", cutGo: "Import the rest", cutSheets: "Sheets: {c}",
      cutCells: "{s}: {n} cells past row 5000 or column CV", cutTexts: "{s}: the end of {n} texts longer than 4000 characters", cutKinds: "{s}: {c}",
      lostTables: "{n} tables", lostProtect: "the sheet's protection (it leaves some cells open)", cutNames: "Names this workbook has already: {c}",
      lostDrawings: "charts and pictures", lostRules: "{n} conditional formats", lostLists: "{n} dropdowns or input checks", lostMerges: "{n} merged cells",
      cutNoUndo: "This sheet is too large to bring back with Undo.",
      chartRows: "first {n} of {m} rows", chartCols: "first {n} of {m} columns", moreNames: "+{n} more",
      leftOut: "Hermes changed {c} meanwhile, so this was not saved: {v}", leftAsIs: "Changed since, so left as it is: {c}",
      edGone: "The cell you were typing in was deleted meanwhile. Not saved: {v}", keptMine: "Hermes changed this cell while you typed: your value is kept (Undo brings Hermes' back)", sheetWord: "Sheet", addSheet: "New sheet", rename: "Rename",
      delSheet: "Delete sheet", delSheetQ: "Delete this sheet and everything on it?", del: "Delete", moveL: "Move left", moveR: "Move right",
      badName: "A sheet name is 1–40 characters, none of [ ] : * ? / \\ ' ! and not used twice",
      sum: "Sum", avg: "Average", count: "Count", working: "Hermes is working…", byHermes: "Hermes",
      drafted: "Put in the chat box: press Enter there", more: "More", nameBox: "Name box", formulaBar: "Formula bar", grid: "Sheet",
      cellAnn: "{k}: {v}", empty: "empty", copy: "Copy", cut: "Cut", paste: "Paste", pasteHint: "Press Ctrl+V to paste",
      limit: "A sheet holds at most 5000 rows and 100 columns", imported: "Imported", notUndoable: "That change is too large to undo",
      dropdown: "Dropdown", ddTitle: "Dropdown options, one per line", ddRemove: "Remove dropdown", ddEdit: "Edit options…", ddNone: "Clear",
      checkbox: "Checkbox", filter: "Filter", 
      fltSearch: "Search values", fltAll: "Select all", fltBlank: "(Blanks)", fltMore: "{n} more: search to find them",
      align: "Align", borders: "Borders", merge: "Merge cells", unmerge: "Unmerge cells", rules: "Conditional formatting",
      decLess: "Fewer decimals", decMore: "More decimals", currency: "Currency", dateToday: "Date (today)",
      view: "View", zoom: "Zoom", zoomIn: "Zoom in", zoomOut: "Zoom out", showFx: "Show formulas", 
      theme: "Theme", 
      err_div: "The formula divides by zero or by an empty cell.", err_ref: "The formula refers to a cell or a sheet that does not exist.",
      err_name: "The formula has a name or a piece of syntax the sheet does not understand.", err_nameFn: "The formula uses {f}, a function this sheet does not know.",
      err_value: "The formula uses a value of the wrong kind, such as text where a number is needed.", err_na: "The formula looked for a value and did not find it.",
      err_num: "The formula gives a number that is not valid or is too large.", err_cycle: "The formula refers back to its own cell (a circular reference).",
      err_null: "The formula uses two ranges that do not meet.", err_spill: "The pivot table has no room here: clear the cells right of it and under it.", err_other: "The formula returns an error.",
      fixAsk: "Ask Hermes to fix", fixMsg1: "Fix this formula error.", fixMsgN: "Fix these {n} formula errors.", fixMsgMore: "(The workbook has {n} in all.)",
      fltRows: "{n} of {m} rows", fltDrop: "Remove", fltAddCond: "Add a condition",
      fltSuggest: "Suggested", fltNot: "Not {v}", fltNRows: "{n} rows", fltRow1: "1 row", fltCond: "Condition", fltValue: "Value", 
      fo_is: "Is", fo_isnt: "Is not", fo_has: "Contains", fo_hasnt: "Does not contain", fo_starts: "Starts with", fo_ends: "Ends with", fo_blank: "Is blank", fo_nblank: "Is not blank",
      fo_gt: "Is greater than", fo_ge: "Is at least", fo_lt: "Is less than", fo_le: "Is at most", fo_before: "Is before", fo_after: "Is after",
      fo_dup: "Is a duplicate", fo_err: "Is an error", fo_true: "Is ticked", fo_false: "Is not ticked",
      repl: "Replace", findThis: "This sheet", findAll: "All sheets",
      min: "Min", max: "Max", aggPick: "Choose what the selection shows",
      fitCols: "Resize to fit", freezeCols: "Freeze columns A to {c}", freezeRows: "Freeze rows 1 to {r}",
      unfreezeCols: "Unfreeze columns A to {c}", unfreezeRows: "Unfreeze rows 1 to {r}",
      sortCustom: "Custom sort…", 
      strike: "Strikethrough",
      dupSheet: "Duplicate", copyName: "{n} copy", sheetList: "All sheets",
      pasteVals: "Paste values only", sumIns: "Insert sum", selAll: "Select all", editCell: "Edit the cell", newLine: "New line in the cell",
      fillDown: "Fill down", fillRight: "Fill right", openList: "Open the filter or dropdown", cellMenu: "Cell menu", saveNow: "Save now",
      jumpEdge: "Jump to the edge of the data",
      ok: "OK" },
    hu: { whileSorted: "Előbb lépj ki a rendezett nézetből: ezek a sorok a munkalapon nem egymás mellett vannak", kept_look: "a munkalap megjelenése", fixAll: "Mind a(z) {n} hibát", sortAscN: "Legkisebb elöl", sortDescN: "Legnagyobb elöl",
      compact: "Tömör sorok", zoomFull: "Tényleges méret", themeAuto: "Automatikus", themeLight: "Világos", themeDark: "Sötét", kTime: "Idő", kSci: "Tudományos", kBigger: "Nagyobb szöveg", kSmaller: "Kisebb szöveg", kNow: "Idő (most)",
      kRow: "A sor kijelölése", kCol: "Az oszlop kijelölése", kActive: "Görgetés az aktív cellához", kOne: "Csak az aktív cella kijelölése", kNext: "Következő találat", kInsert: "Sorok vagy oszlopok beszúrása", kDelete: "Sorok vagy oszlopok törlése",
      kHideRow: "Sorok elrejtése", kHideCol: "Oszlopok elrejtése", kLink: "Munkalap linkjének másolása", kCellLink: "Link a cellában", kOpenLink: "A cella linkjének megnyitása", kGroup: "Sorok vagy oszlopok csoportosítása, bontása", kFold: "Csoport becsukása, kinyitása", kParts: "Az oldal következő vagy előző része", kChart: "Diagramon: nyilak, Shift+nyilak, Enter", kChartDoes: "Áthelyezés, átméretezés, típus módosítása",
      noHost: "Nincs kapcsolat a Hermesszel: a módosítások nem mentődnek.", undo: "Visszavonás", redo: "Mégis", bold: "Félkövér", italic: "Dőlt", underline: "Aláhúzott",
      alignL: "Balra igazítás", alignC: "Középre igazítás", alignR: "Jobbra igazítás", wrap: "Sortöréssel több sorba",
      numFmt: "Számformátum", nNumber: "Szám (0,00)", nPercent: "Százalék", 
      nDate: "Dátum", 
      fill: "Kitöltőszín", textColor: "Betűszín", 
      insert: "Beszúrás és törlés", rowAbove: "Sor beszúrása fölé", rowBelow: "Sor beszúrása alá", colLeft: "Oszlop beszúrása balra", colRight: "Oszlop beszúrása jobbra",
      delRows: "Sor törlése", delCols: "Oszlop törlése", sortAsc: "Rendezés A → Z", sortDesc: "Rendezés Z → A", sort: "Rendezés",
      freeze: "Panelek rögzítése", 
      clear: "Tartalom törlése", clearFmt: "Formátumok törlése", comment: "Megjegyzés", ask: "Kérdezd a Hermest", cancel: "Mégse",
      chart: "Diagram", cBar: "Oszlopdiagram", cLine: "Vonaldiagram", cPie: "Kördiagram", delChart: "Diagram törlése", chartNeeds: "Előbb jelöld ki az adatokat (címkék az első oszlopban)",
      series: "Adatsor", find: "Keresés", prev: "Előző", next: "Következő", close: "Bezárás",
      hist: "Előzmények", byYou: "te", byH: "Hermes", byRestore: "visszaállítva", 
      restored: "Munkafüzet visszaállítva", oldLinks: "Ez a verzió csak ezt a munkalapot tartalmazza, és a lapok közötti képletek rossz cellákra mutatnának. Nem állítható vissza.", 
      xlsx: "Excel (.xlsx)", csv: "CSV (ez a munkalap)", imp: "Importálás", impNew: "Importálás új munkalapra…", impReplace: "Importálás, ennek a munkalapnak a helyére…",
      building: "Készül…", noLib: "Az export könyvtár nem töltődött be (nyisd meg a Hermes Desktopban)", noXlsx: "Excel fájl itt nem olvasható és nem írható", xlsxTooLarge: "Nem nyitottam meg: ez a munkafüzet kicsomagolva 200 MB-nál nagyobb",
      saving: "Mentés…", saved: "Elmentve", offline: "Csak olvasható: a szerkesztéshez nyisd meg a legújabb verziót a Hermes Desktopban",
      notYet: "Még nincs mentve: újra próbálom…", notYetSaid: "Az utolsó módosításaidat még nem sikerült elmenteni. Itt megmaradnak, és addig küldöm őket, amíg sikerül.",
      notAll: "Nem minden lett elmentve", notSaved: "Nincs elmentve: {c}. {why}", whyMoved: "Közben megváltoztak a sorai vagy az oszlopai.", whyGone: "Közben törölték a munkalapot.",
      kept_rules: "feltételes formázás", kept_col_width: "oszlopszélesség", kept_freeze: "rögzítés", kept_change_chart: "diagram", kept_delete_chart: "diagram",
      tooLong: "Egy cella legfeljebb 4000 karaktert tartalmazhat", atMost: "Ide legfeljebb {n} karakter fér", ddMost: "Egy legördülő lista legfeljebb 50, egyenként legfeljebb 60 karakteres elemet tartalmazhat", noFit: "{n} cella nem fért el a munkalapon (5000 sor, 100 oszlop), ezért kimaradt",
      notMoved: "Nem helyeztem át: {why} A cellák ott vannak, ahol voltak.", whyTheirs: "A Hermes közben módosította: {c}.", whyMerged: "Ott egy egyesített cellában egy érték fér el ({c}).",
      inMerged: "Kimaradt, mert egy egyesített cellában egy érték fér el ({c}): {v}", longOut: "Kimaradt, mert hosszabb 4000 karakternél: {c}", copyBig: "Egyszerre legfeljebb 500 000 cella másolható",
      cutTitle: "Ebből a fájlból nem fér el minden. Kimarad:", cutGo: "A többi importálása", cutSheets: "Munkalapok: {c}",
      cutCells: "{s}: {n} cella az 5000. soron vagy a CV oszlopon túl", cutTexts: "{s}: {n} szöveg 4000 karakter utáni része", cutKinds: "{s}: {c}",
      lostTables: "{n} táblázat", lostProtect: "a lap védelme (néhány cellát szabadon hagy)", cutNames: "Nevek, amelyek már vannak ebben a munkafüzetben: {c}",
      lostDrawings: "diagramok és képek", lostRules: "{n} feltételes formázás", lostLists: "{n} legördülő lista vagy beviteli ellenőrzés", lostMerges: "{n} egyesített cella",
      cutNoUndo: "Ez a munkalap túl nagy ahhoz, hogy a Visszavonás visszahozza.",
      chartRows: "az első {n} sor a {m} sorból", chartCols: "az első {n} oszlop a {m} oszlopból", moreNames: "+{n} további",
      leftOut: "A Hermes közben módosította: {c}, ezért ez nem lett elmentve: {v}", leftAsIs: "Azóta megváltozott, ezért így maradt: {c}",
      edGone: "Közben törölték a cellát, amelybe írtál. Nincs elmentve: {v}", keptMine: "A Hermes módosította ezt a cellát, amíg gépeltél: a te értéked maradt (a Visszavonás visszahozza az övét)", sheetWord: "Munkalap", addSheet: "Új munkalap", rename: "Átnevezés",
      delSheet: "Munkalap törlése", delSheetQ: "Törlöd ezt a munkalapot a teljes tartalmával együtt?", del: "Törlés", moveL: "Áthelyezés balra", moveR: "Áthelyezés jobbra",
      badName: "A munkalap neve 1–40 karakter, nem lehet benne [ ] : * ? / \\ ' ! és nem lehet foglalt",
      sum: "Összeg", avg: "Átlag", count: "Darab", working: "A Hermes dolgozik…", byHermes: "Hermes",
      drafted: "Beírva a chat mezőbe: nyomj ott Entert", more: "Továbbiak", nameBox: "Név mező", formulaBar: "Szerkesztőléc", grid: "Munkalap",
      cellAnn: "{k}: {v}", empty: "üres", copy: "Másolás", cut: "Kivágás", paste: "Beillesztés", pasteHint: "A beillesztéshez nyomd meg a Ctrl+V-t",
      limit: "Egy munkalap legfeljebb 5000 sort és 100 oszlopot tartalmazhat", imported: "Importálva", notUndoable: "Ez a módosítás túl nagy a visszavonáshoz",
      dropdown: "Legördülő lista", ddTitle: "A lista elemei, soronként egy", ddRemove: "Lista eltávolítása", ddEdit: "Elemek szerkesztése…", ddNone: "Törlés",
      checkbox: "Jelölőnégyzet", filter: "Szűrő", 
      fltSearch: "Értékek keresése", fltAll: "Összes kijelölése", fltBlank: "(Üres)", fltMore: "Még {n}: kereséssel megtalálod",
      align: "Igazítás", borders: "Szegélyek", merge: "Cellák egyesítése", unmerge: "Egyesítés megszüntetése", rules: "Feltételes formázás",
      decLess: "Kevesebb tizedesjegy", decMore: "Több tizedesjegy", currency: "Pénznem", dateToday: "Dátum (ma)",
      view: "Nézet", zoom: "Nagyítás", zoomIn: "Nagyítás", zoomOut: "Kicsinyítés", showFx: "Képletek megjelenítése", 
      theme: "Téma", 
      err_div: "A képlet nullával vagy üres cellával oszt.", err_ref: "A képlet nem létező cellára vagy munkalapra hivatkozik.",
      err_name: "A képletben olyan név vagy írásmód van, amelyet a munkalap nem ért.", err_nameFn: "A képlet a(z) {f} függvényt használja, amelyet ez a munkalap nem ismer.",
      err_value: "A képlet nem megfelelő típusú értéket használ, például szöveget ott, ahol szám kell.", err_na: "A képlet keresett egy értéket, de nem találta.",
      err_num: "A képlet érvénytelen vagy túl nagy számot ad.", err_cycle: "A képlet a saját cellájára hivatkozik vissza (körkörös hivatkozás).",
      err_null: "A képlet két olyan tartományt használ, amelyek nem metszik egymást.", err_spill: "A kimutatás itt nem fér el: ürítsd ki a tőle jobbra és alatta lévő cellákat.", err_other: "A képlet hibát ad.",
      fixAsk: "Javíttasd a Hermesszel", fixMsg1: "Javítsd ki ezt a képlethibát.", fixMsgN: "Javítsd ki ezt a(z) {n} képlethibát.", fixMsgMore: "(A munkafüzetben összesen {n} van.)",
      fltRows: "{m} sorból {n}", fltDrop: "Eltávolítás", fltAddCond: "Feltétel hozzáadása",
      fltSuggest: "Javasolt", fltNot: "Nem {v}", fltNRows: "{n} sor", fltRow1: "1 sor", fltCond: "Feltétel", fltValue: "Érték", 
      fo_is: "Egyenlő", fo_isnt: "Nem egyenlő", fo_has: "Tartalmazza", fo_hasnt: "Nem tartalmazza", fo_starts: "Ezzel kezdődik", fo_ends: "Erre végződik", fo_blank: "Üres", fo_nblank: "Nem üres",
      fo_gt: "Nagyobb, mint", fo_ge: "Legalább", fo_lt: "Kisebb, mint", fo_le: "Legfeljebb", fo_before: "Korábbi, mint", fo_after: "Későbbi, mint",
      fo_dup: "Ismétlődik", fo_err: "Hibás", fo_true: "Bejelölve", fo_false: "Nincs bejelölve",
      repl: "Csere", findThis: "Ez a munkalap", findAll: "Minden munkalap",
      min: "Minimum", max: "Maximum", aggPick: "Válaszd ki, mit mutasson a kijelölésről",
      fitCols: "Méretezés a tartalomhoz", freezeCols: "Oszlopok rögzítése: A–{c}", freezeRows: "Sorok rögzítése: 1–{r}",
      unfreezeCols: "Oszlopok feloldása: A–{c}", unfreezeRows: "Sorok feloldása: 1–{r}",
      sortCustom: "Egyéni rendezés…", 
      strike: "Áthúzott",
      dupSheet: "Másolat készítése", copyName: "{n} másolat", sheetList: "Minden munkalap",
      pasteVals: "Csak az értékek beillesztése", sumIns: "Összeg beszúrása", selAll: "Összes kijelölése", editCell: "Cella szerkesztése", newLine: "Új sor a cellában",
      fillDown: "Kitöltés lefelé", fillRight: "Kitöltés jobbra", openList: "Szűrő vagy lista megnyitása", cellMenu: "Cella menü", saveNow: "Mentés most",
      jumpEdge: "Ugrás az adatok széléig",
      ok: "OK" }
  }, L);
  kit.degraded(T.noHost); // no host: said once; the page still shows what it has
  function fill(s, o) { return String(s).replace(/\{(\w+)\}/g, function (m, k) { return o[k] == null ? m : o[k]; }); }

  // ------------------------------------------------------------------ buttons, and what the parts give (made before the page's first draw)
  var CARET = kit.icon("caretDown", "sh-caret"), DATE_FMT = L === "hu" ? "yyyy.mm.dd." : "yyyy-mm-dd", CUR_FMT = L === "hu" ? '#,##0 "Ft"' : "$#,##0.00";
  var views, charts, tables = null, guard = null, lines = null, links = null, pivotCard = null, fileOut = null, tools = null, menus = null, cards = null, finder = null, look = null;
  function barBtn(label, html, fn, cls) {
    var b = h("button", { type: "button", "class": "kit-btn" + (cls ? " " + cls : ""), title: label, "aria-label": label, html: html });
    b.addEventListener("mousedown", function (e) { e.preventDefault(); }); // the grid or the editor keeps the focus
    b.addEventListener("click", function (e) { fn(e, b); });
    return b;
  }
  /** A button's words after the kit's plus (an "add" button). */
  function plusLabel(t) { return kit.icon("plus") + "<span>" + kit.esc(t) + "</span>"; }
  function hdrRow(s) { return views.hdrRow(s); }
  function refit(s) { views.refit(s); }

  // ------------------------------------------------------------------ A1 helpers (own, so the grid works even without the engine)
  var MAXR = 5000, MAXC = 100;
  function colName(n) { var s = ""; n++; while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
  function colIdx(s) { var n = 0; s = String(s).toUpperCase().replace(/\$/g, ""); for (var i = 0; i < s.length; i++) n = n * 26 + s.charCodeAt(i) - 64; return n - 1; }
  function key(r, c) { return colName(c) + (r + 1); }
  function parseKey(k) { var m = /^\$?([A-Za-z]{1,3})\$?(\d+)$/.exec(String(k)); return m ? { r: +m[2] - 1, c: colIdx(m[1]) } : null; }
  function parseRange(s) {
    var p = String(s || "").replace(/^.*!/, "").split(":"), a = parseKey(p[0]), b = parseKey(p[1] || p[0]);
    if (!a || !b) return null;
    return { r1: Math.min(a.r, b.r), c1: Math.min(a.c, b.c), r2: Math.max(a.r, b.r), c2: Math.max(a.c, b.c) };
  }
  function rangeName(R) { return R.r1 === R.r2 && R.c1 === R.c2 ? key(R.r1, R.c1) : key(R.r1, R.c1) + ":" + key(R.r2, R.c2); }
  function inR(R, r, c) { return r >= R.r1 && r <= R.r2 && c >= R.c1 && c <= R.c2; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function isFormula(v) { return typeof v === "string" && v.length > 1 && v.charAt(0) === "="; }
  function isErr(v) { return !!(v && typeof v === "object" && v.error); }
  var ERRS = /^#(DIV\/0!|NAME\?|REF!|VALUE!|N\/A|NUM!|CYCLE!|NULL!|SPILL!)$/;
  function isDate(v) { return typeof v === "string" && /^\d{4}-\d\d-\d\d(T\d\d:\d\d)?$/.test(v); }
  function same(a, b) { return a === b || (a == null || a === "") && (b == null || b === ""); }

  // ------------------------------------------------------------------ pure helpers (no DOM): filter conditions, error kinds, find and replace, decimals
  // tests/test_sheet_page.py runs the block between the two markers under node.
  // >>> pure
  var PURE = (function () {
    // "1 234,5", "1,234.5", "12" -> a number; anything else -> null
    function num(t) {
      t = String(t == null ? "" : t).replace(/[\s\u00a0]/g, "");
      if (!t) return null;
      if (/^[-+]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, "");
      else if (/^[-+]?\d{1,3}(\.\d{3})+,\d+$/.test(t)) t = t.replace(/\./g, "").replace(",", ".");
      else if (/^[-+]?\d*,\d+$/.test(t)) t = t.replace(",", ".");
      return /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t) ? parseFloat(t) : null;
    }
    // "2026-03-01", "2026.03.01.", "2026. 3. 1." -> "2026-03-01"; anything else -> null
    function date(t) {
      var m = /^(\d{4})\s*[-.\/]\s*(\d{1,2})\s*[-.\/]\s*(\d{1,2})\.?(?:$|[\sT])/.exec(String(t == null ? "" : t).trim());
      if (!m || +m[2] < 1 || +m[2] > 12 || +m[3] < 1 || +m[3] > 31) return null;
      return m[1] + "-" + (m[2].length < 2 ? "0" : "") + m[2] + "-" + (m[3].length < 2 ? "0" : "") + m[3];
    }
    var NOVAL = /^(blank|nblank|dup|err|true|false)$/;
    function needsVal(op) { return !NOVAL.test(op); }
    // A condition filters once it is complete: one that needs a value does nothing until it has one.
    function active(c) { return !!c && (!needsVal(c.op) || String(c.val == null ? "" : c.val).trim() !== ""); }
    function prep(c) { var v = String(c.val == null ? "" : c.val).trim(); return { op: c.op, s: v.toLowerCase(), n: num(v), d: date(v) }; }
    function isIso(v) { return typeof v === "string" && /^\d{4}-\d\d-\d\d(T\d\d:\d\d)?$/.test(v); }
    /** Does a cell meet a prepared condition? x: {t: the text it shows, v: its computed value, dup: its text is in the column twice}. */
    function test(p, x) {
      var t = String(x.t == null ? "" : x.t).trim().toLowerCase(), v = x.v;
      switch (p.op) {
        case "is": return t === p.s || typeof v === "number" && p.n !== null && Math.abs(v - p.n) < 1e-9 || isIso(v) && p.d !== null && v.slice(0, 10) === p.d;
        case "isnt": return !test({ op: "is", s: p.s, n: p.n, d: p.d }, x);
        case "has": return t.indexOf(p.s) >= 0;
        case "hasnt": return t.indexOf(p.s) < 0;
        case "starts": return t.slice(0, p.s.length) === p.s;
        case "ends": return p.s.length <= t.length && t.slice(t.length - p.s.length) === p.s;
        case "blank": return t === "";
        case "nblank": return t !== "";
        case "gt": return typeof v === "number" && p.n !== null && v > p.n;
        case "ge": return typeof v === "number" && p.n !== null && v >= p.n;
        case "lt": return typeof v === "number" && p.n !== null && v < p.n;
        case "le": return typeof v === "number" && p.n !== null && v <= p.n;
        case "before": return isIso(v) && p.d !== null && v.slice(0, 10) < p.d;
        case "after": return isIso(v) && p.d !== null && v.slice(0, 10) > p.d;
        case "dup": return !!x.dup;
        case "err": return !!(v && typeof v === "object" && v.error);
        case "true": return v === true;
        case "false": return v !== true;
      }
      return true;
    }
    // The first function a formula calls that is not among names (upper case); null when all are known.
    function unknownFn(fx, names) {
      var t = String(fx == null ? "" : fx), i = 0, n = t.length;
      if (!names || !names.length) return null;
      while (i < n) {
        var ch = t.charAt(i);
        if (ch === '"' || ch === "'") { i++; while (i < n && !(t.charAt(i) === ch && t.charAt(i + 1) !== ch)) i += t.charAt(i) === ch ? 2 : 1; i++; continue; }
        var m = /^[A-Za-z_\u00c0-\u024f][\w.\u00c0-\u024f]*/.exec(t.slice(i));
        if (m) {
          i += m[0].length;
          if (t.charAt(i) === "(" && names.indexOf(m[0].toUpperCase()) < 0) return m[0].toUpperCase();
          continue;
        }
        i++;
      }
      return null;
    }
    var ERRK = { "#DIV/0!": "div", "#REF!": "ref", "#NAME?": "name", "#VALUE!": "value", "#N/A": "na", "#NUM!": "num", "#CYCLE!": "cycle", "#NULL!": "null", "#SPILL!": "spill" };
    /** What kind of error a code is, for its sentence: {kind, fn} (fn: the unknown function of a #NAME?). */
    function errInfo(code, fx, names) {
      var k = ERRK[String(code)] || "other", f = k === "name" ? unknownFn(fx, names) : null;
      return { kind: f ? "nameFn" : k, fn: f };
    }
    // o: {cs: match case, whole: the entire cell}
    function matches(text, q, o) {
      text = String(text); q = String(q);
      if (!q) return false;
      if (!(o && o.cs)) { text = text.toLowerCase(); q = q.toLowerCase(); }
      return o && o.whole ? text === q : text.indexOf(q) >= 0;
    }
    /** A number format with d more (or fewer) decimals; shown: the decimals a General cell shows now. null: not a number format. */
    function decimals(fmt, d, shown) {
      var zeros = function (n) { return n > 0 ? "." + new Array(n + 1).join("0") : ""; };
      if (fmt == null || fmt === "") return "0" + zeros(Math.max(0, Math.min(10, (shown || 0) + d)));
      fmt = String(fmt);
      var mask = fmt.replace(/"[^"]*"|\\./g, function (m) { return new Array(m.length + 1).join(" "); }), out = "", at = 0, hit = false;
      mask.replace(/0(?:\.(0+))?(?![0.#,]*0)/g, function (m, dec, off) {
        var n = Math.max(0, Math.min(10, (dec ? dec.length : 0) + d));
        out += fmt.slice(at, off) + "0" + zeros(n); at = off + m.length; hit = true;
        return m;
      });
      return hit ? out + fmt.slice(at) : null;
    }
    // Each function the formula engine has, with its arguments (shown while one is typed): [x] optional, … more alike.
    var SIGS = {};
    [["SUM AVERAGE MIN MAX PRODUCT MEDIAN VAR VAR.S STDEV STDEV.S", "number1, [number2], …"], ["COUNT COUNTA", "value1, [value2], …"],
      ["COUNTBLANK ROWS COLUMNS", "range"], ["ROUND ROUNDUP", "number, digits"], ["ROUNDDOWN TRUNC", "number, [digits]"],
      ["INT ABS SQRT EXP LN LOG10 SIGN", "number"], ["POWER", "number, power"], ["LOG", "number, [base]"], ["MOD", "number, divisor"],
      ["CEILING FLOOR", "number, [significance]"], ["PI RAND TODAY NOW TRUE FALSE NA", ""], ["RANDBETWEEN", "bottom, top"],
      ["SUMPRODUCT", "array1, [array2], …"], ["IF", "condition, [value_if_true], [value_if_false]"], ["IFS", "condition1, value1, …"],
      ["IFERROR", "value, value_if_error"], ["IFNA", "value, value_if_na"], ["SWITCH", "expression, case1, value1, …"],
      ["AND OR XOR", "logical1, [logical2], …"], ["NOT", "logical"], ["ISBLANK ISNUMBER ISTEXT ISLOGICAL ISERROR ISNA", "value"],
      ["SUMIF", "range, criterion, [sum_range]"], ["AVERAGEIF", "range, criterion, [average_range]"], ["COUNTIF", "range, criterion"],
      ["COUNTIFS", "criteria_range1, criterion1, …"], ["SUMIFS", "sum_range, criteria_range1, criterion1, …"],
      ["AVERAGEIFS", "average_range, criteria_range1, criterion1, …"], ["MAXIFS", "max_range, criteria_range1, criterion1, …"],
      ["MINIFS", "min_range, criteria_range1, criterion1, …"], ["VLOOKUP", "lookup_value, table, col_index, [approximate]"],
      ["HLOOKUP", "lookup_value, table, row_index, [approximate]"], ["MATCH", "lookup_value, range, [match_type]"],
      ["PIVOT", "data_with_header, \"rows\", field, [\"columns\", field], [\"sum\", field], ..."], ["SPARKLINE", "range, [\"bar\"]"],
      ["XLOOKUP", "lookup_value, lookup_range, return_range, [if_not_found], [match_mode], [search_mode]"],
      ["INDEX", "range, row, [column]"], ["CHOOSE", "index, value1, …"], ["ROW COLUMN", "[cell]"],
      ["CONCAT CONCATENATE", "text1, [text2], …"], ["TEXTJOIN", "delimiter, ignore_empty, text1, …"], ["LEFT RIGHT", "text, [count]"],
      ["MID", "text, start, count"], ["LEN LOWER UPPER PROPER TRIM VALUE", "text"], ["SUBSTITUTE", "text, old_text, new_text, [instance]"],
      ["REPLACE", "text, start, count, new_text"], ["FIND SEARCH", "find_text, within_text, [start]"], ["TEXT", "value, format"],
      ["REPT", "text, times"], ["EXACT", "text1, text2"], ["DATE", "year, month, day"], ["YEAR MONTH DAY", "date"],
      ["WEEKDAY WEEKNUM", "date, [type]"], ["EDATE EOMONTH", "start_date, months"], ["DAYS", "end_date, start_date"],
      ["DATEDIF", "start_date, end_date, unit"], ["NETWORKDAYS", "start_date, end_date, [holidays]"],
      ["PMT", "rate, periods, present_value, [future_value], [type]"], ["FV", "rate, periods, payment, [present_value], [type]"],
      ["PV", "rate, periods, payment, [future_value], [type]"], ["NPV", "rate, value1, …"], ["IRR", "values, [guess]"]
    ].forEach(function (x) { x[0].split(" ").forEach(function (n) { SIGS[n] = x[1] ? x[1].split(", ") : []; }); });
    /** The innermost function call a formula typed up to the caret is inside: {fn: its name in upper case, arg: which
     *  argument (from 0), semi: ";" separates the arguments (then "," is a decimal comma)}; null outside any call. */
    function callAt(text) {
      var t = String(text == null ? "" : text), semi = false, i, ch, calls = [];
      for (i = 0; i < t.length; i++) { ch = t.charAt(i); if (ch === '"') { i = t.indexOf('"', i + 1); if (i < 0) break; } else if (ch === ";") semi = true; }
      for (i = 0; i < t.length; i++) {
        ch = t.charAt(i);
        if (ch === '"' || ch === "'") { var end = t.indexOf(ch, i + 1); if (end < 0) return null; i = end; continue; }  // a string, a quoted sheet name
        if (ch === "(" || ch === "{") {
          var name = ch === "(" ? /[A-Za-z_\u00c0-\u024f][\w.\u00c0-\u024f]*$/.exec(t.slice(0, i)) : null;
          calls.push({ fn: name ? name[0].toUpperCase() : null, arg: 0 });
        } else if (ch === ")" || ch === "}") calls.pop();
        else if (ch === (semi ? ";" : ",") && calls.length) calls[calls.length - 1].arg++;
      }
      for (i = calls.length - 1; i >= 0; i--) if (calls[i].fn) return { fn: calls[i].fn, arg: calls[i].arg, semi: semi };
      return null;
    }
    /** Alt+= at row r, column c: the numbers right above it (or else right left of it) as a range, null when neither. */
    function sumRange(r, c, isNum) {
      var top = r, left = c;
      while (top > 0 && isNum(top - 1, c)) top--;
      if (top < r) return { r1: top, c1: c, r2: r - 1, c2: c };
      while (left > 0 && isNum(r, left - 1)) left--;
      return left < c ? { r1: r, c1: left, r2: r, c2: c - 1 } : null;
    }
    return { num: num, date: date, needsVal: needsVal, active: active, prep: prep, test: test, errInfo: errInfo,
      matches: matches, decimals: decimals, SIGS: SIGS, callAt: callAt, sumRange: sumRange };
  })();
  // <<< pure

  // ------------------------------------------------------------------ model
  // book: [{id, name, rev, cells{A1: raw}, fmt{A1:{…}}, vals{A1: computed}, cols{A: px}, freeze{rows, cols}, charts[]}]
  // A fmt here holds a dropdown's options themselves (fmt.options, one array shared by its cells) and
  // check: true for a checkbox; the server keeps a dropdown as fmt.opt, the id of a list of the sheet.
  // look: how the sheet is shown to everyone (row heights, hidden rows and columns, gridlines, the default view, its design
  // system: sheets.py _set_look). Only in this page, never sent: _flt, _sort and what follows from them (views.js).
  // colors: a dropdown's option colours (beside options); bd: the edges the cell draws, of "tblr".
  // A sheet also holds rules (its conditional formats) and merges (its merged ranges), as the server does.
  var FMT_KEYS = ["bold", "italic", "underline", "strike", "align", "num", "bg", "fg", "wrap", "options", "check", "colors", "bd", "size", "valign", "clip", "border_color", "border_width", "progress", "link"];
  var cfGen = 0, mgTok = 0;  // conditional formats are computed again when cfGen moves on; mgTok: one drawing of a pane (see renderQ)
  function noFmt() { var o = {}; FMT_KEYS.forEach(function (x) { o[x] = null; }); return o; }
  // The server's fmt (opt: a list id) as the page's (options: that list, colors: its colours), in place.
  function bindLists(fmt, lists, keys, colors) {
    (keys || Object.keys(fmt)).forEach(function (k) {
      var f = fmt[k];
      if (!f || f.opt == null) return;
      if (lists && lists[f.opt]) { f.options = lists[f.opt]; if (colors && colors[f.opt]) f.colors = colors[f.opt]; }
      delete f.opt;
      if (!Object.keys(f).length) delete fmt[k];
    });
    return fmt;
  }
  var live = !!(hm && hm.sheet && hm.sheet.edit) && !C.thumb && !!C.sheet;
  var book = [], cur = 0, hermesActive = false, edits = 0, preview = null;
  function normSheet(o) {
    if (o.lists && o.fmt) bindLists(o.fmt, o.lists, null, o.list_colors);
    return { id: o.id || "local-" + Math.random().toString(36).slice(2, 8), name: o.name || T.sheetWord + " 1", rev: o.rev || 0,
      rules: o.rules || [], merges: o.merges || [], look: o.look || {},
      cells: o.cells || {}, fmt: o.fmt || {}, vals: o.vals || {}, cols: o.cols || {},
      freeze: { rows: (o.freeze && o.freeze.rows) || 0, cols: (o.freeze && o.freeze.cols) || 0 },
      _theirs: {}, _seen: 0,  // the cells others changed, and when (clock): undo leaves them
      charts: (o.charts || []).map(function (c, i) { var x = {}; for (var k in c) x[k] = c[k]; x.id = x.id || "c" + (i + 1); return x; }) };
  }
  // A published sheet.json (an earlier version, or no server): its rows, range formats spread per cell.
  function fromJson(j) {
    return ((j && j.sheets) || []).slice(0, 20).map(function (sh, i) {
      var cells = {}, fmt = {}, maxR = 0, maxC = 0;
      (sh.rows || []).forEach(function (row, r) {
        (row || []).forEach(function (v, c) { if (v !== null && v !== undefined && v !== "") { cells[key(r, c)] = v; maxR = Math.max(maxR, r); maxC = Math.max(maxC, c); } });
      });
      Object.keys(sh.formats || {}).forEach(function (rg) {
        var R = parseRange(rg); if (!R) return;
        R.r2 = Math.min(R.r2, maxR + 200, MAXR - 1); R.c2 = Math.min(R.c2, MAXC - 1);
        for (var r = R.r1; r <= R.r2; r++) for (var c = R.c1; c <= R.c2; c++) {
          var k = key(r, c), f = fmt[k] || (fmt[k] = {}), src = sh.formats[rg];
          for (var x in src) if (src[x] != null && x !== "border") f[x] = src[x];
        }
        if (sh.formats[rg].border) bdLocal(fmt, sh.formats[rg].border, R);
      });
      var merges = (sh.merges || []).filter(function (m) { var R = parseRange(m); if (R) eachIn(R, function (r, c, k) { if (r !== R.r1 || c !== R.c1) delete cells[k]; }); return !!R; });
      return normSheet({ id: "local-" + i, name: sh.name || T.sheetWord + " " + (i + 1), cells: cells, fmt: fmt, cols: sh.cols, freeze: sh.freeze, charts: sh.charts,
        rules: sh.rules, merges: merges, look: sh.look });
    });
  }
  if (C.sheet && C.sheet.sheets && C.sheet.sheets.length) {
    book = C.sheet.sheets.map(normSheet);
    kit.hermesWork.seen(!!C.sheet.hermes_active, C.sheet.hermes_left, C.sheet.hermes_ago);
    hermesActive = kit.hermesWork.on();
  } else {
    var j0 = null;
    try { j0 = JSON.parse(kit.fileText("sheet.json") || "null"); } catch (e) { j0 = null; }
    book = fromJson(j0);
    if (!book.length) book = [normSheet({ name: T.sheetWord + " 1" })];
  }
  var editable = live;
  function ro() { return !editable || !!preview; }
  function S() { return preview || book[cur]; }
  function byId(id) { for (var i = 0; i < book.length; i++) if (book[i].id === id) return book[i]; return null; }
  /** The sheets formulas read: the workbook, or the earlier version of it that is looked at. */
  function calcBook() { return preview ? preview.book : book; }
  function byName(n) {
    n = String(n || "").toLowerCase();
    for (var i = 0, all = calcBook(); i < all.length; i++) if (all[i].name.toLowerCase() === n) return all[i];
    return null;
  }
  // The used extent (last row/column holding a value), cached until the cells change.
  function usedCells(s) {
    if (s._used) return s._used;
    var mr = -1, mc = -1;
    for (var k in s.cells) { var p = parseKey(k); if (p) { if (p.r > mr) mr = p.r; if (p.c > mc) mc = p.c; } }
    for (var i = 0; i < s.charts.length; i++) { var a = parseKey(s.charts[i].at); if (a) { mr = Math.max(mr, a.r + 10); mc = Math.max(mc, a.c + 4); } }
    return (s._used = { r: mr, c: mc });
  }
  /** usedCells with what the sheet's pivot tables show. */
  function used(s) {
    var u = usedCells(s), list = pivots(s);
    if (!list.length) return u;
    u = { r: u.r, c: u.c };
    list.forEach(function (a) { var x = spillOf(s, a.key); if (x) { u.r = Math.max(u.r, x.r + x.h - 1); u.c = Math.max(u.c, x.c + x.w - 1); } });
    return u;
  }
  /** The cells that hold a pivot table: [{key, r, c}], kept until one is written or the sheet is read anew (_pivots null). */
  var isPivot = function (v) { return typeof v === "string" && v.charCodeAt(0) === 61 && /^=PIVOT\(/i.test(v); };
  function pivots(s) {
    if (s._pivots) return s._pivots;
    s._pivots = [];
    for (var k in s.cells) if (isPivot(s.cells[k])) { var p = parseKey(k); if (p) s._pivots.push({ key: k, r: p.r, c: p.c }); }
    s._pivots.sort(function (a, b) { return a.r - b.r || a.c - b.c; });  // where two meet, the upper left one wins, as on the server
    return s._pivots;
  }
  function spillOf(s, k) { try { return wb && wb.spill ? wb.spill(s.name, k) : null; } catch (e) { return null; } }
  /** The pivot table whose result covers (r, c): {key, r, c, h, w, info, blocked}, or null. */
  function pivotAt(s, r, c) {
    var list = pivots(s);
    for (var i = 0; i < list.length; i++) {
      if (r < list[i].r || c < list[i].c) continue;
      var x = spillOf(s, list[i].key);
      if (x && r < x.r + x.h && c < x.c + x.w) { x.key = list[i].key; return x; }
    }
    return null;
  }
  /** The cells of a sheet that show something computed: its formulas, and what its pivot tables spill. */
  function eachComputed(s, fn) {
    for (var k in s.cells) if (isFormula(s.cells[k])) fn(k);
    pivots(s).forEach(function (a) {
      var x = spillOf(s, a.key);
      for (var r = 0; x && r < x.h; r++) for (var c = 0; c < x.w; c++) if (r || c) fn(key(x.r + r, x.c + c));
    });
  }

  // ------------------------------------------------------------------ engine glue
  var wb = null;
  function makeWb() {
    if (!F || !F.workbook) return null;
    try {
      return F.workbook(function (name, k) { var s = byName(name); return s ? s.cells[k] : undefined; },
        function () { return book.map(function (s) { return s.name; }); },
        function (name) { var s = byName(name), u = s ? usedCells(s) : { r: -1, c: -1 }; return { rows: u.r + 1, cols: u.c + 1 }; },
        { locale: L, anchors: function (name) { var s = byName(name); return s ? pivots(s) : null; }, name: function (word, whole) { return tables ? tables.range(word, whole) : null; } });
    } catch (e) { console.error("sheet engine", e); return null; }
  }
  wb = makeWb();
  // The cells typed over on one sheet since the last recompute ({s, keys}): changed() then
  // recomputes only what follows from them. false: more than one sheet, recompute everything.
  var touched = null;
  function touch(s, k) {
    if (touched === null) touched = { s: s, keys: [] };
    if (touched && touched.s === s) touched.keys.push(k); else touched = false;
  }
  function invalidate() { touched = null; if (tables) tables.renamed(); cfGen++; if (wb && wb.invalidate) { try { wb.invalidate(); } catch (e) { wb = makeWb(); } } else wb = makeWb(); }
  /** The computed value of a cell: number | string | boolean | null | {error}. */
  function valueOf(s, k) {
    var raw = s.cells[k];
    if (raw === undefined || raw === null || raw === "") {
      if (!pivots(s).length || !wb) return null;
      try { return wb.value(s.name, k); } catch (e) { return null; }
    }
    if (!isFormula(raw)) return F ? F.plainText(raw) : raw;
    if (wb) { try { return wb.value(s.name, k); } catch (e) { return { error: "#VALUE!" }; } }
    var v = s.vals[k];
    if (typeof v === "string" && ERRS.test(v)) return { error: v };
    return v === undefined ? null : v;
  }
  var fmtNum = new Intl.NumberFormat(L === "hu" ? "hu-HU" : "en-US", { maximumFractionDigits: 10, useGrouping: false });
  function display(s, k, v) {
    if (v === null || v === undefined || v === "") return "";
    if (isErr(v)) return String(v.error);
    var f = s.fmt[k], num = f && f.num || (tables && tables.dressed(s) ? tables.num(s, k) : null);
    if (!num && isDate(v)) num = /T/.test(v) ? (L === "hu" ? "yyyy.mm.dd. hh:mm" : "yyyy-mm-dd hh:mm") : L === "hu" ? "yyyy.mm.dd." : "yyyy-mm-dd";
    if (F && F.format) { try { return String(F.format(v, num || null, L)); } catch (e) {} }
    if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
    if (typeof v === "number") return fmtNum.format(v);
    return String(v);
  }
  /** The text a cell is edited as. */
  function rawText(raw) {
    if (raw === undefined || raw === null) return "";
    if (typeof raw === "number") return L === "hu" ? String(raw).replace(".", ",") : String(raw);
    if (typeof raw === "boolean") return raw ? "TRUE" : "FALSE";
    // text that would be read as something else when it is typed again ("0123", "TRUE"): with the ' that keeps it text
    return isFormula(raw) || isDate(raw) || same(parseText(raw).value, raw) ? String(raw) : "'" + raw;
  }
  /** What is typed or pasted into (r, c): a cell formatted as Text takes it as it is. */
  function parseAt(s, r, c, text) {
    var f = s.fmt[key(r, c)];
    if (!f || f.num !== "@" || !text) return parseText(text);
    return { value: text.charAt(0) === "=" && text.length > 1 ? "'" + text : text.charAt(0) === "'" ? parseText(text).value : text };
  }
  /** What the user typed -> {value, num?}: formulas normalised, the rest through parseInput. */
  function parseText(text) {
    if (text === "") return { value: "" };
    if (text.charAt(0) === "=" && text.length > 1) {
      var f = text;
      if (F && F.normalize) { try { f = F.normalize(text, L); } catch (e) { f = text; } }
      return { value: f };
    }
    if (F && F.parseInput) {
      try {
        var p = F.parseInput(text, L);
        if (p && typeof p === "object" && "value" in p) return { value: p.value === undefined ? text : p.value, num: p.num || null };
        return { value: p === undefined ? text : p };
      } catch (e) {}
    }
    var t = text.trim(), n = L === "hu" ? t.replace(/\s/g, "").replace(",", ".") : t.replace(/,/g, "");
    if (/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(n)) return { value: parseFloat(n) };
    if (/^(true|false)$/i.test(t)) return { value: /^t/i.test(t) };
    return { value: text };
  }
  function cellKind(v) {
    if (isErr(v)) return "e";
    if (typeof v === "number" || isDate(v)) return "n";
    if (typeof v === "boolean") return "b";
    return "";
  }

  // ------------------------------------------------------------------ geometry and the panes
  var RH = 28, HH = 28, HW = 47, DW = 96, TOOLS_H = 56, GW = 0, GH = 0;  // GW, GH: the part of HW and HH the groups' strips take (lines.js); TOOLS_H: what the floating toolbar covers of the grid's foot
 
  var ZM = 1, showFx = false;  // the view's zoom (RH, HH, HW and the column widths follow it) and "show formulas"
  var nRows = 50, nCols = 26, colX = [0], fr = 0, fc = 0, FW = 0, FH = 0, sl = 0, st = 0, vpW = 0, vpH = 0;
  var grid = document.getElementById("sh-grid");
  grid.setAttribute("aria-label", T.grid);
  var wrapEl = h("div", { "class": "sh-wrap" }), vp = h("div", { "class": "sh-vp" });
  wrapEl.appendChild(vp); grid.appendChild(wrapEl);
  var MODES = ["h", "f", "m"], Q = [], cellQ = [];
  MODES.forEach(function (ym) {
    MODES.forEach(function (xm) {
      var q = { xm: xm, ym: ym, el: h("div", xm === "h" || ym === "h" ? { "class": "sh-q", "data-comment-off": "" } : { "class": "sh-q" }), inner: h("div", { "class": "sh-in" }), pool: [], rr: null, cc: null };
      q.el.appendChild(q.inner); vp.appendChild(q.el); Q.push(q);
      if (xm !== "h" && ym !== "h") {
        q.ov = { sel: h("div", { "class": "sh-sel", hidden: true }), act: h("div", { "class": "sh-active", hidden: true }),
          handle: h("div", { "class": "sh-handle", hidden: true }), fill: h("div", { "class": "sh-fillbox", hidden: true }),
          clip: h("div", { "class": "sh-clip", hidden: true }), refs: h("div"), beside: h("div"), charts: h("div"),
          dd: h("div", { "class": "sh-c dd sh-ddsel", hidden: true, html: '<span class="sh-pl pe"></span><i class="sh-dc"></i>' }) };
        q.layer = h("div", { style: "position:absolute;left:0;top:0" }, [q.ov.sel, q.ov.clip, q.ov.fill, q.ov.dd, q.ov.act, q.ov.handle, q.ov.refs, q.ov.beside, q.ov.charts]);
        q.inner.appendChild(q.layer);
        cellQ.push(q);
      }
      if (xm === "h" && ym === "h") { q.corner = h("div", { "class": "sh-corner", title: "Ctrl+A" }); q.inner.appendChild(q.corner); }
    });
  });
  var fzX = h("div", { "class": "sh-fz-x", hidden: true }), fzY = h("div", { "class": "sh-fz-y", hidden: true }), resizeLine = h("div", { "class": "sh-resize", hidden: true });
  vp.appendChild(fzX); vp.appendChild(fzY); vp.appendChild(resizeLine);

  function hiddenCol(s, c) { return !!(s._hidC && s._hidC[c]); }
  function cw(s, c) { if (hiddenCol(s, c)) return 0; var w = s.cols[colName(c)]; return Math.round((w ? clamp(+w || DW, 24, 800) : DW) * ZM); }
  function colAt(x) {
    var lo = 0, hi = nCols - 1;
    while (lo < hi) { var mid = (lo + hi + 1) >> 1; if (colX[mid] <= x) lo = mid; else hi = mid - 1; }
    return lo;
  }
  // Hidden rows (the person's filter, the sheet's own look) take no place in the grid, and the person's own sort
  // (s._order, views.js) gives the rows other places: the panes lay out the shown rows only. vis: place (0-based,
  // top to bottom) -> row; vix: row -> place (a hidden row: that of the next shown one); both null when a row's
  // place is its number. nVis: how many places there are.
  var vis = null, vix = null, nVis = 50;
  function hid(s, r) { return !!(s._hid && s._hid[r]); }
  function isHid(r) { return hid(S(), r); }
  function buildVis() {
    var s = S(), hd = s._hid, order = s._order;
    if (!hd && !order) { vis = vix = null; nVis = nRows; return; }
    vis = []; vix = new Int32Array(nRows + 1);
    for (var i = 0; i < nRows; i++) { var r = order && i < order.length ? order[i] : i; vix[r] = vis.length; if (!hd || !hd[r]) vis.push(r); }
    vix[nRows] = nVis = vis.length;
  }
  // The places' tops while some row has a height of its own (the sheet's look); null: every row is RH high.
  var tops = null;
  function buildTops() {
    var own = S().look.heights;
    tops = null;
    if (!own) return;
    tops = new Float64Array(nVis + 1);
    for (var i = 0; i < nVis; i++) { var px = own[(vis ? vis[i] : i) + 1]; tops[i + 1] = tops[i] + (px ? Math.round(px * ZM) : RH); }
  }
  function topOf(place) { return tops ? tops[clamp(place, 0, nVis)] + Math.max(0, place - nVis) * RH : place * RH; }
  function tallOf(place) { return tops && place < nVis ? tops[place + 1] - tops[place] : RH; }
  function placeAt(y) {
    if (!tops) return Math.floor(y / RH);
    var lo = 0, hi = nVis - 1;
    while (lo < hi) { var mid = (lo + hi + 1) >> 1; if (tops[mid] <= y) lo = mid; else hi = mid - 1; }
    return lo;
  }
  function placeOf(r) { return vis ? (r >= nRows ? nVis + r - nRows : vix[r]) : r; }
  function rowY(r) { return topOf(placeOf(r)); }
  function rowOf(i) { return vis ? vis[clamp(i, 0, nVis - 1)] : i; }
  // The shown row nearest to r: itself, else the next one down, else up.
  function seen(r) {
    if (!isHid(r)) return r;
    var a = r;
    while (a < MAXR - 1 && isHid(a)) a++;
    if (!isHid(a)) return a;
    for (a = r; a > 0 && isHid(a);) a--;
    return a;
  }
  // d rows on from r, counting the shown rows only.
  function stepRow(r, d) {
    if (S()._order) return vis[clamp(vix[Math.min(r, nRows - 1)] + d, 0, nVis - 1)];
    if (!S()._hid) return r + d;
    for (var n = Math.abs(d), step = d < 0 ? -1 : 1; n > 0; n--) {
      var x = r + step;
      while (x >= 0 && x < MAXR && isHid(x)) x += step;
      if (x < 0 || x >= MAXR) break;
      r = x;
    }
    return r;
  }
  function stepCol(c, d) {
    var x = c + d;
    while (x > 0 && x < MAXC - 1 && isHidCol(x)) x += d < 0 ? -1 : 1;
    return isHidCol(x) ? c : x;
  }
  function isHidCol(c) { return hiddenCol(S(), c); }
  // [first, last] of each run of shown rows in r1..r2.
  function visRuns(s, r1, r2) {
    if (!s._hid) return [[r1, r2]];
    var out = [], a = -1;
    for (var r = r1; r <= r2 + 1; r++) {
      var on = r <= r2 && !s._hid[r];
      if (on && a < 0) a = r;
      if (!on && a >= 0) { out.push([a, r - 1]); a = -1; }
    }
    return out;
  }
  /** The selected, shown rows as [first, last] runs: under the person's own sort the rows selected are no neighbours in the sheet. */
  function selRuns() {
    var s = S(), R = selR();
    if (!sortedMany()) return visRuns(s, R.r1, R.r2);
    var P = selPlaces(), rows = vis.slice(P[0], P[1] + 1).sort(function (a, b) { return a - b; }), out = [];
    rows.forEach(function (r) { var last = out[out.length - 1]; if (last && last[1] === r - 1) last[1] = r; else out.push([r, r]); });
    return out;
  }
  function selPlaces() { var a = placeOf(sr), b = placeOf(er); return [Math.min(a, b), Math.min(nVis - 1, Math.max(a, b))]; }
  /** Several rows selected under the person's own sort. What needs neighbouring rows does not work on them (oneBlock). */
  function sortedMany() { return !!S()._order && (selMode === "cells" || selMode === "rows") && sr !== er; }
  function oneBlock() { if (!sortedMany()) return true; kit.toast(T.whileSorted); return false; }
  function layout() {
    var s = S(), u = used(s);
    nRows = clamp(Math.max(nRows, 50, u.r + 30), 1, MAXR);
    nCols = clamp(Math.max(nCols, 26, u.c + 4), 1, MAXC);
    buildVis(); buildTops();
    HW -= GW; HH -= GH;
    GW = lines ? Math.round(lines.strip(s, true) * ZM) : 0; GH = lines ? Math.round(lines.strip(s, false) * ZM) : 0;
    HW += GW; HH += GH;
    colX = [0];
    for (var c = 0; c < nCols; c++) colX.push(colX[c] + cw(s, c));
    fr = clamp(s.freeze.rows || 0, 0, Math.min(nRows - 1, 50)); fc = clamp(s.freeze.cols || 0, 0, Math.min(nCols - 1, 20));
    FW = colX[fc]; FH = topOf(fr);
    wrapEl.style.width = HW + colX[nCols] + "px"; wrapEl.style.height = HH + topOf(nVis) + (C.thumb ? 0 : TOOLS_H) + "px";
    grid.classList.toggle("no-lines", s.look.gridlines === false);
    size();
  }
  function size() {
    vpW = grid.clientWidth; vpH = grid.clientHeight;
    vp.style.width = vpW + "px"; vp.style.height = vpH + "px";
    sl = grid.scrollLeft; st = grid.scrollTop;
    Q.forEach(function (q) {
      var x = q.xm === "h" ? 0 : q.xm === "f" ? HW : HW + FW, w = q.xm === "h" ? HW : q.xm === "f" ? FW : Math.max(0, vpW - HW - FW);
      var y = q.ym === "h" ? 0 : q.ym === "f" ? HH : HH + FH, hh = q.ym === "h" ? HH : q.ym === "f" ? FH : Math.max(0, vpH - HH - FH);
      q.el.style.cssText = "left:" + x + "px;top:" + y + "px;width:" + w + "px;height:" + hh + "px" + (w && hh ? "" : ";display:none");
    });
    fzX.hidden = !fc; fzX.style.left = HW + FW - 1 + "px";
    fzY.hidden = !fr; fzY.style.top = HH + FH - 1 + "px";
    translate();
  }
  function translate() {
    Q.forEach(function (q) {
      var tx = q.xm === "m" ? -(FW + sl) : 0, ty = q.ym === "m" ? -(FH + st) : 0;
      q.inner.style.transform = "translate(" + tx + "px," + ty + "px)";
    });
  }
  function colsFor(xm, pad) {
    if (xm === "h") return null;
    if (xm === "f") return fc ? [0, fc - 1] : null;
    var a = colAt(FW + sl) - pad, b = colAt(FW + sl + Math.max(0, vpW - HW - FW)) + pad;
    return [Math.max(fc, a), Math.min(nCols - 1, b)];
  }
  // The rows a pane shows, as places (see vis): the frozen rows are never hidden, so theirs are their numbers.
  function rowsFor(ym, pad) {
    if (ym === "h") return null;
    if (ym === "f") return fr ? [0, fr - 1] : null;
    var a = placeAt(FH + st) - pad, b = placeAt(FH + st + Math.max(0, vpH - HH - FH)) + pad;
    return [Math.max(fr, a), Math.min(nVis - 1, b)];
  }
  function within(have, want) { return !want || (have && want[0] >= have[0] && want[1] <= have[1]); }

  // ------------------------------------------------------------------ rendering (pooled cells, no per-cell listeners)
  var meas = document.createElement("canvas").getContext("2d"), measFont = "";
  // The body's font, read once until the theme changes: reading it restyles the page.
  var bodyFont = null;
  function family() { return bodyFont || (bodyFont = getComputedStyle(document.body).fontFamily || "sans-serif"); }
  function textW(t, bold, fam) {
    var f = (bold ? "600 " : "400 ") + "13px " + (fam || family());
    if (f !== measFont) { meas.font = f; measFont = f; }
    return meas.measureText(t).width;
  }
  var flashSet = {}, foundSet = null;
  // A pane's cells sit in slots by row and column modulo the window (q.H rows x q.W columns), so a
  // cell still in view after a scroll keeps its element, and an element is written only where its
  // class, style or text changed: restyling a cell costs far more than comparing strings.
  function slot(q, i) {
    var el = q.pool[i];
    if (!el) { el = q.pool[i] = document.createElement("div"); q.inner.insertBefore(el, q.layer || null); }
    return el;
  }
  // A box at x, y of w x hh with the extra declarations css; a move alone sets just what moved.
  // A node removed anywhere in the page ends the browser's undo of what is being typed: words are changed in place.
  function setText(el, txt) {
    var n = el.firstChild;
    if (n && n.nodeType === 3 && !n.nextSibling) n.data = txt; else el.textContent = txt;
  }
  /** Words with their classes ([[text, class]…]) as el's spans, those there before used again. */
  function setSpans(el, parts) {
    for (var i = 0, n = Math.max(parts.length, el.childNodes.length); i < n; i++) {
      var p = parts[i] || ["", ""], span = el.childNodes[i] || el.appendChild(h("span"));
      if (span.textContent !== p[0]) setText(span, p[0]);
      if (span.className !== p[1]) span.className = p[1];
    }
  }
  function put(el, cls, x, y, w, hh, css, txt, html) {
    if (el._c !== cls) { el.className = cls; el._c = cls; }
    if (el._s !== css) {
      el.style.cssText = "left:" + x + "px;top:" + y + "px;width:" + w + "px;height:" + hh + "px;" + css;
      el._s = css; el._x = x; el._y = y; el._w = w; el._h = hh;
    } else {
      if (el._x !== x) { el.style.left = x + "px"; el._x = x; }
      if (el._y !== y) { el.style.top = y + "px"; el._y = y; }
      if (el._w !== w) { el.style.width = w + "px"; el._w = w; }
      if (el._h !== hh) { el.style.height = hh + "px"; el._h = hh; }
    }
    var tk = html == null ? txt : "\u0000" + html;  // html: a cell with parts (a pill, a button) instead of plain text
    if (el._t !== tk) { if (html == null) setText(el, txt); else el.innerHTML = html; el._t = tk; }
  }
  function hide(el) { if (el && el._s !== null) { el.style.display = "none"; el._s = null; } }
  function hideAll(q) { for (var i in q.pool) hide(q.pool[i]); q.rowAt = []; }
  // Fits the slot grid to a window of nr rows and nc columns, starting over when it is too small. At the top left the
  // spare lines are on one side only: room for the other, or the first scroll starts over. An even number of rows: a
  // row of slots used again keeps its stripe of a table.
  function fitSlots(q, nr, nc) {
    if (q.H >= nr && q.W >= nc) return;
    hideAll(q);
    q.H = Math.max(q.H || 0, nr + 8 - nr % 2); q.W = Math.max(q.W || 0, nc + 4);
  }
  // Text on a filled cell: dark on light fills, light on dark ones, whatever the theme.
  var inks = {};
  function inkOn(bg) {
    if (inks[bg]) return inks[bg];
    var x = bg.slice(1); if (x.length === 3) x = x.replace(/./g, "$&$&");
    var n = parseInt(x.slice(0, 6), 16), l = 0.299 * (n >> 16 & 255) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255);
    return (inks[bg] = l > 150 ? "#1f2328" : "#f5f7fa");
  }
  function empty(s, r, c) { var v = s.cells[key(r, c)]; return v === undefined || v === null || v === ""; }
  /** The key of cell (r, c), or of the merged cell it lies in. */
  function mergeKey(s, r, c) { var m = mergeAt(s, r, c); return m ? key(m.r1, m.c1) : key(r, c); }
  /** Rows (or columns) a to b selected whole. */
  function selectBand(cols, a, b) {
    if (cols) { sr = 0; er = nRows - 1; sc = a; ec = b; selMode = "cols"; } else { sr = a; er = b; sc = 0; ec = nCols - 1; selMode = "rows"; }
    afterSel();
  }
  function renderQ(q, force) {
    var s = S(), wantR = rowsFor(q.ym, 0), wantC = colsFor(q.xm, 0);
    if (!force && q.rr !== undefined && within(q.rr, wantR) && within(q.cc, wantC)) return;
    var rr = rowsFor(q.ym, 6), cc = colsFor(q.xm, 2), R = selR(), P = s._order && (selMode === "cells" || selMode === "rows") ? selPlaces() : null, whole = selMode, kept = !force && q.cc && cc && q.cc[0] === cc[0] && q.cc[1] === cc[1];
    q.rr = rr; q.cc = cc;
    if (q.xm === "h" && q.ym === "h") {
      q.corner.style.cssText = "width:" + HW + "px;height:" + HH + "px";
      return;
    }
    if (q.ym === "h" ? !cc : q.xm === "h" ? !rr : !(rr && cc)) return hideAll(q);
    if (q.ym === "h") {
      fitSlots(q, 1, cc[1] - cc[0] + 1);
      for (var c = cc[0]; c <= cc[1]; c++)
        if (isHidCol(c)) hide(slot(q, c % q.W)); else put(slot(q, c % q.W), "sh-h col" + (c >= R.c1 && c <= R.c2 ? (whole === "cols" || whole === "all" ? " all" : " on") : "") + (s._fact && s._fact[c] ? " fl" : ""),
          colX[c], GH, colX[c + 1] - colX[c], HH - GH, "", colName(c));
      for (c = cc[1] + 1; c < cc[0] + q.W; c++) hide(q.pool[c % q.W]);
    } else if (q.xm === "h") {
      fitSlots(q, rr[1] - rr[0] + 1, 1);
      // r, r2 below: a row's place in the pane; rw, rw2: its number (they differ while a filter hides rows)
      for (var r = rr[0]; r <= rr[1]; r++) {
        var rw = vis ? vis[r] : r;
        put(slot(q, r % q.H), "sh-h row" + ((P ? r >= P[0] && r <= P[1] : rw >= R.r1 && rw <= R.r2) ? (whole === "rows" || whole === "all" ? " all" : " on") : "") + (s._fn ? " fl" : ""),
          GW, topOf(r), HW - GW, tallOf(r), tallOf(r) === RH ? "" : "line-height:" + (tallOf(r) - 1) + "px;", String(rw + 1));
      }
      for (r = rr[1] + 1; r < rr[0] + q.H; r++) hide(q.pool[r % q.H]);
    } else {
      fitSlots(q, rr[1] - rr[0] + 1, cc[1] - cc[0] + 1);
      var H = q.H, W = q.W, j, c3, fam = null, u = used(s), hr = C.thumb || preview ? -1 : hdrRow(s), fa = s._fact || {}, first = tables.first(s);
      var worn = tables.dressed(s) ? tables.dresser(s) : null, hc1 = first ? first.R.c1 : 0, hc2 = first ? first.R.c2 : u.c;  // worn: tables, pivot tables or a usual format dress the cells
      // vm: the merged cells in this window (each drawn once, over its whole area, by the first of its cells met: tok);
      // cfOn: the sheet has conditional formats; bdOn: some cell draws a border
      var vm = mgIn(s, rr, cc), tok = ++mgTok, cfOn = s.rules.length > 0, bdOn = hasBd(s);
      if (vm) kept = false;
      for (var r2 = rr[0]; r2 <= rr[1]; r2++) {
        var skip = -1, base = (r2 % H) * W, rw2 = vis ? vis[r2] : r2;
        // A row already drawn for these columns and these cells is still right.
        if (kept && q.rowAt[r2 % H] === rw2) continue;
        q.rowAt[r2 % H] = rw2;
        for (var c2 = cc[0]; c2 <= cc[1]; c2++) {
          var el2 = slot(q, base + c2 % W), mg = vm && mgHit(vm, rw2, c2);
          if (mg) { if (mg.tok === tok) { hide(el2); continue; } mg.tok = tok; }
          else if (colX[c2 + 1] === colX[c2]) { hide(el2); continue; }  // a hidden column
          var k = mg ? key(mg.r1, mg.c1) : key(rw2, c2), f = s.fmt[k], v = valueOf(s, k), txt = display(s, k, v), kind = cellKind(v);
          var w = colX[c2 + 1] - colX[c2], tall = mg ? rowY(mg.r2 + 1) - rowY(mg.r1) : tallOf(r2), css = "", cls = "sh-c", html = null;
          if (worn) { var dress = worn(mg ? mg.r1 : rw2, mg ? mg.c1 : c2, r2, f); f = dress.fmt; cls += dress.cls; css += dress.css; }
          if (showFx && isFormula(s.cells[k])) { txt = String(s.cells[k]); kind = ""; }  // View > Show formulas
          if (rw2 === hr && c2 >= hc1 && c2 <= hc2 && u.r > hr) {  // a header cell: the button of its filter
            html = kit.esc(txt) + '<i class="sh-fb' + (fa[c2] ? " on" : "") + '"></i>'; cls += fa[c2] ? " fh fa" : " fh";
          } else if (f && f.options) {  // a dropdown: its value as a pill when it is one of the options
            var oi = optIdx(f.options, v, txt);
            html = (oi >= 0 ? '<span class="sh-pl ' + pillCls(f, oi) + '">' + kit.esc(txt) + "</span>" : txt ? kit.esc(txt) : '<span class="sh-pl pe"></span>') + '<i class="sh-dc"></i>';
            cls += txt ? " dd" : " dd de"; kind = "";
          } else if (f && f.check && (v === null || typeof v === "boolean")) {  // a checkbox, drawn by the style sheet
            cls += v ? " ck on" : " ck"; kind = ""; txt = ""; html = "";
          } else if (f && f.progress && typeof v === "number" && v >= 0 && v <= 1) {
            html = '<i class="sh-pg"><b style="width:' + Math.round(v * 100) + '%"></b></i>' + kit.esc(f.num ? txt : Math.round(v * 100) + "%"); cls += " pg"; kind = "";
          } else if (kind === "" && txt.charCodeAt(0) >= 0x2581 && txt.charCodeAt(0) <= 0x2588 && !showFx && (html = charts.spark(s, k, (mg ? colX[Math.min(mg.c2 + 1, nCols)] - colX[mg.c1] : w), tall))) cls += " sl";
          if (f && f.link) cls += " lk";
          if (kind) cls += " " + kind;
          if (cfOn) f = cfMix(f, cfAt(s, mg ? mg.r1 : rw2, mg ? mg.c1 : c2, k));  // a rule's format over the cell's own
          if (mg) { w = colX[Math.min(mg.c2 + 1, nCols)] - colX[mg.c1]; cls += " mg"; }
          // one line stands in the middle of its cell's height; valign puts it, or wrapped lines, elsewhere
          if (f && f.valign) css += "line-height:" + (f.wrap ? 1.2 : Math.round((f.size || 10) * 1.3 * ZM * 1.35) + "px") + ";padding-top:0;align-content:" + { top: "start", middle: "center", bottom: "end" }[f.valign] + ";";
          else if (tall !== RH && !(f && f.wrap)) css += "line-height:" + (tall - 1) + "px;";
          if (bdOn) css += bdCss(s, mg, rw2, c2);
          if (f) {
            if (f.bold) css += "font-weight:600;";
            if (f.size) css += "font-size:" + (f.size * 1.3 * ZM).toFixed(1) + "px;" + (f.wrap ? "line-height:1.2;" : "");
            if (f.italic) css += "font-style:italic;";
            if (f.underline || f.strike) css += "text-decoration:" + (f.underline ? "underline " : "") + (f.strike ? "line-through" : "") + ";";
            if (f.align === "left" || f.align === "center" || f.align === "right") css += "text-align:" + f.align + ";";
            if (f.bg && /^#[0-9a-f]{3,8}$/i.test(f.bg)) css += "background:" + f.bg + ";" + (f.fg || kind === "e" ? "" : "color:" + inkOn(f.bg) + ";");
            if (f.fg && /^#[0-9a-f]{3,8}$/i.test(f.fg) && kind !== "e") css += "color:" + f.fg + ";";
            if (f.bar) css += "background-image:linear-gradient(90deg,color-mix(in srgb," + f.bar.color + " 55%,transparent) " + f.bar.share + "%,transparent " + f.bar.share + "%);";
            if (f.wrap) cls += " wr";
          }
          // Text runs on over empty cells to its right, as in Excel.
          if (txt && !kind && html === null && !mg && !(f && (f.wrap || f.clip || f.align && f.align !== "left")) && c2 > skip && txt.length * 6 * ZM > w - 10) {
            var tw = (textW(txt, f && f.bold, fam || (fam = family())) * (f && f.size || 10) / 10 + 12) * ZM, w0 = w, cn = c2 + 1;
            while (w < tw && cn <= cc[1] && cn - c2 < 12 && (worn ? valueOf(s, key(rw2, cn)) === null && !worn(rw2, cn, r2).cls : empty(s, rw2, cn)) && !(vm && mgHit(vm, rw2, cn))) { w += colX[cn + 1] - colX[cn]; cn++; }
            if (w > w0) { cls += " ov"; if (!(f && f.bg)) css += "background:var(--color-panel);"; skip = cn - 1; }
          }
          if (foundSet && foundSet[k]) cls += " fd";
          if (flashSet[k]) cls += " hf";
          if (preview && preview.id === book[cur].id && !same(preview.cells[k], book[cur].cells[k])) cls += " df";  // history: not as it is now
          if (mg) put(el2, cls, colX[mg.c1], rowY(mg.r1), w, tall, css, txt, html === "" ? null : html);
          else put(el2, cls, colX[c2], topOf(r2), w, tall, css, txt, html === "" ? null : html);
          el2._k = k; // the cell it shows now (cellWhere)
        }
        for (c3 = cc[1] + 1; c3 < cc[0] + W; c3++) hide(q.pool[base + c3 % W]);
      }
      for (r2 = rr[1] + 1; r2 < rr[0] + H; r2++) {
        j = r2 % H;
        if (q.rowAt[j] === -1) continue;
        q.rowAt[j] = -1;
        for (c3 = 0; c3 < W; c3++) hide(q.pool[j * W + c3]);
      }
    }
  }
  // Which option a dropdown cell holds (-1: none of them, shown as plain text).
  function optIdx(options, v, txt) { return v === null ? -1 : options.indexOf(typeof v === "string" ? v : typeof v === "number" ? String(v) : txt); }
  function renderAll(force) { Q.forEach(function (q) { renderQ(q, force); }); }
  function renderHeaders() { Q.forEach(function (q) { if (q.xm === "h" || q.ym === "h") renderQ(q, true); }); }
  function refresh() { layout(); renderAll(true); lines.draw(); drawOverlay(); charts.draw(); if (!C.thumb) views.beside(); updateFbar(); stats(); uiSync(); if (finder && finder.isOpen()) finder.refresh(); }
  var rafPending = false;
  function onScroll() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(function () {
      rafPending = false;
      sl = grid.scrollLeft; st = grid.scrollTop;
      var grow = false;
      if (st + vpH > HH + topOf(nVis) - 6 * RH && nRows < MAXR) { nRows = Math.min(MAXR, nRows + 100); grow = true; }
      if (sl + vpW > HW + colX[nCols] - 3 * DW && nCols < MAXC) { nCols = Math.min(MAXC, nCols + 10); grow = true; }
      if (grow) layout(); else translate();
      renderAll(grow);
      if (grow) lines.draw();
      if (ed) placeEditor();
      closeAc();
    });
  }
  // A cell's box in viewport pixels.
  function cellBox(r, c) {
    var x = colX[c], y = rowY(r), w = colX[c + 1] - x;
    return { x: HW + (c < fc ? x : x - sl), y: HH + (r < fr ? y : y - st), w: w, h: tallOf(placeOf(r)) };
  }
  function ensureVisible(r, c) {
    if (r >= nRows || c >= nCols) { nRows = clamp(Math.max(nRows, r + 20), 1, MAXR); nCols = clamp(Math.max(nCols, c + 4), 1, MAXC); layout(); }
    var mainW = vpW - HW - FW, mainH = vpH - HH - FH, ns = st, nl = sl;
    if (r >= fr) { var y = rowY(r), tall = tallOf(placeOf(r)); if (y < FH + st) ns = y - FH; else { var free = ro() || C.thumb ? mainH : Math.max(RH * 2, mainH - TOOLS_H); if (y + tall > FH + st + free) ns = Math.min(y - FH, y + tall - FH - free); } }
    if (c >= fc) { var x = colX[c], x2 = colX[c + 1]; if (x < FW + sl) nl = x - FW; else if (x2 > FW + sl + mainW) nl = Math.min(x - FW, x2 - FW - mainW); }
    if (ns !== st) grid.scrollTop = Math.max(0, ns);
    if (nl !== sl) grid.scrollLeft = Math.max(0, nl);
    if (ns !== st || nl !== sl) { sl = grid.scrollLeft; st = grid.scrollTop; translate(); renderAll(false); }
  }

  // ------------------------------------------------------------------ selection
  // anchor (sr, sc) is the active cell; (er, ec) the other corner; selMode: cells | rows | cols | all
  var sr = 0, sc = 0, er = 0, ec = 0, selMode = "cells";
  function selR() {
    var R = { r1: Math.min(sr, er), c1: Math.min(sc, ec), r2: Math.max(sr, er), c2: Math.max(sc, ec) };
    if (selMode === "rows" || selMode === "all") { R.c1 = 0; R.c2 = nCols - 1; }
    if (selMode === "cols" || selMode === "all") { R.r1 = 0; R.r2 = nRows - 1; }
    else if (S()._order && sr !== er) {  // from the first to the last of the rows selected: see selRuns
      var P = selPlaces();
      for (var i = P[0]; i <= P[1]; i++) { if (vis[i] < R.r1) R.r1 = vis[i]; if (vis[i] > R.r2) R.r2 = vis[i]; }
    }
    return R;
  }
  // The selection cut down to what holds data (copying a whole column copies its used part).
  function selUsed() {
    var R = selR(), u = used(S());
    return { r1: R.r1, c1: R.c1, r2: Math.max(R.r1, Math.min(R.r2, u.r)), c2: Math.max(R.c1, Math.min(R.c2, u.c)) };
  }
  // More than one cell selected (one merged cell is one cell).
  function multi() {
    var R = selR(), m;
    if (R.r1 === R.r2 && R.c1 === R.c2) return false;
    return !(selMode === "cells" && (m = mergeAt(S(), sr, sc)) && m.r1 === R.r1 && m.c1 === R.c1 && m.r2 === R.r2 && m.c2 === R.c2);
  }
  function select(r, c, extend, mode) {
    r = seen(clamp(r, 0, MAXR - 1)); c = clamp(c, 0, MAXC - 1);
    if (extend) { er = r; ec = c; } else { sr = er = r; sc = ec = c; selMode = mode || "cells"; }
    if (mode) selMode = mode;
    if (selMode === "cells" || selMode === "rows") ensureVisible(er, selMode === "rows" ? Math.max(fc, colAt(FW + sl)) : ec);
    else if (selMode === "cols") ensureVisible(rowOf(Math.max(fr, placeAt(FH + st))), ec);
    afterSel();
  }
  function setActive(r, c) { sr = r = seen(r); sc = c; ensureVisible(r, c); afterSel(); }
  function afterSel() { snapSel(); drawOverlay(); if (views && !C.thumb) views.beside(); renderHeaders(); updateFbar(); stats(); announce(); sendView(); uiSync(); }
  function box(el, R, pad, places) {
    if (!places && S()._order) places = R.r1 === R.r2 ? [placeOf(R.r1), placeOf(R.r1)] : R.r1 === 0 && R.r2 >= nRows - 1 ? [0, nVis - 1] : null;
    if (!places && S()._order) { el.hidden = true; return; }  // rows that are no neighbours as shown
    var x = colX[R.c1], y = places ? topOf(places[0]) : rowY(R.r1), w = colX[R.c2 + 1] - x, hh = (places ? topOf(places[1] + 1) : rowY(R.r2 + 1)) - y;
    pad = pad || 0;
    el.style.left = x - pad + "px"; el.style.top = y - pad + "px"; el.style.width = w + 2 * pad + "px"; el.style.height = hh + 2 * pad + "px";
    el.hidden = false;
  }
  var fillPrev = null, edRefs = [];
  function drawOverlay() {
    var R = selR(), s = S(), A = mergeAt(s, sr, sc) || { r1: sr, c1: sc, r2: sr, c2: sc }, fa = s.fmt[key(sr, sc)];
    // an empty dropdown cell shows what it is while it is the active one (the others on hover)
    var ddHere = !ro() && !ed && !!(fa && fa.options) && empty(s, sr, sc) && sr !== hdrRow(s);
    cellQ.forEach(function (q) {
      var o = q.ov;
      if (multi()) box(o.sel, R, 0, sortedMany() ? selPlaces() : null); else o.sel.hidden = true;
      box(o.act, A, 1);
      if (ddHere) box(o.dd, A, 0); else o.dd.hidden = true;
      if (!ro() && !ed && selMode !== "all" && !s._order) {
        o.handle.hidden = false;
        o.handle.style.left = colX[Math.min(R.c2 + 1, nCols)] - 4 + "px"; o.handle.style.top = rowY(R.r2 + 1) - 4 + "px";
      } else o.handle.hidden = true;
      if (fillPrev) box(o.fill, fillPrev, 0); else o.fill.hidden = true;
      if (clip && clip.id === s.id && !preview) box(o.clip, clip.R, 0); else o.clip.hidden = true;
      var used2 = 0;
      edRefs.forEach(function (x) {
        if (x.sheet && x.sheet.toLowerCase() !== s.name.toLowerCase()) return;
        var R2 = { r1: x.R.r1, c1: x.R.c1, r2: Math.min(x.R.r2, nRows - 1), c2: Math.min(x.R.c2, nCols - 1) };
        var b = o.refs.children[used2] || o.refs.appendChild(h("div"));
        used2++; b.className = "sh-ref r" + x.n; box(b, R2, 0);
      });
      for (; used2 < o.refs.children.length; used2++) o.refs.children[used2].hidden = true;
    });
  }

  // ------------------------------------------------------------------ the formula bar and the name box
  var fbar = document.getElementById("sh-fbar");
  var nameBox = h("input", { "class": "sh-name", type: "text", "aria-label": T.nameBox, spellcheck: "false" });
  var live1 = h("span", { "aria-live": "polite", style: "position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)" });
  var nameCaret = barBtn(T.nameBox, CARET, function (e, b) { commitIfEditing(); kit.menu(b, tables.nameItems()); }, "sh-namec");
  nameCaret.setAttribute("aria-haspopup", "menu");
  var fxTa = h("textarea", { "class": "sh-fx", rows: 1, spellcheck: "false", "aria-label": T.formulaBar, wrap: "off" });
  var fxMirror = h("div", { "class": "sh-mirror", "aria-hidden": "true" });
  var fxWrap = h("div", { "class": "sh-fxwrap" }, [fxMirror, fxTa]);
  fbar.append(h("span", { "class": "sh-nameb" }, [nameBox, C.thumb ? null : nameCaret]), h("span", { "class": "sh-fxl", text: "fx", "aria-hidden": "true" }), fxWrap, live1);
  /** The selection as the name box has it: whole columns as "B:D", whole rows as "3:4". */
  function selName() {
    var R = selR();
    return selMode === "cols" ? colName(R.c1) + ":" + colName(R.c2) : selMode === "rows" ? R.r1 + 1 + ":" + (R.r2 + 1) : rangeName(R);
  }
  function updateFbar() {
    var s = S();
    if (document.activeElement !== nameBox) nameBox.value = nameBox._was = s.look.names && selMode === "cells" && tables.nameOf(s, selR()) || selName();
    if (!ed) { fxTa.value = rawText(s.cells[key(sr, sc)]); fxWrap.classList.remove("is-mirrored"); setSpans(fxMirror, []); }
    fxTa.readOnly = ro();
  }
  var annTimer = null;
  function announce() {
    clearTimeout(annTimer);
    annTimer = setTimeout(function () {
      var s = S(), k = key(sr, sc), t = display(s, k, valueOf(s, k));
      live1.textContent = fill(T.cellAnn, { k: selName(), v: t || T.empty });
    }, 120);
  }
  nameBox.addEventListener("keydown", function (e) {
    if (e.key === "Enter") {
      e.preventDefault();
      var name = nameBox.value.trim().toUpperCase(), R = parseRange(name), cols = /^([A-Z]{1,3}):([A-Z]{1,3})$/.exec(name), rows = /^(\d{1,4}):(\d{1,4})$/.exec(name);
      var from = cols ? colIdx(cols[1]) : rows ? rows[1] - 1 : 0, to = cols ? colIdx(cols[2]) : rows ? rows[2] - 1 : 0, last = cols ? MAXC : MAXR;
      if ((cols || rows) && Math.min(from, to) >= 0 && Math.max(from, to) < last) {
        while ((cols ? nCols : nRows) <= Math.max(from, to)) if (cols) nCols = Math.min(MAXC, nCols + 26); else nRows = Math.min(MAXR, nRows + 100);
        layout();
        if (cols) { sr = 0; er = nRows - 1; sc = Math.min(from, to); ec = Math.max(from, to); selMode = "cols"; } else { sc = 0; ec = nCols - 1; sr = Math.min(from, to); er = Math.max(from, to); selMode = "rows"; }
        afterSel(); ensureVisible(cols ? 0 : sr, cols ? sc : 0);
      } else if (!R && name && tables.boxed(nameBox.value.trim())) {
        updateFbar();
      } else if (R) { R.r2 = Math.min(R.r2, MAXR - 1); R.c2 = Math.min(R.c2, MAXC - 1); sr = R.r1; sc = R.c1; select(R.r2, R.c2, true, "cells"); setActive(R.r1, R.c1); }
      grid.focus();
    } else if (e.key === "Escape") { updateFbar(); grid.focus(); }
  });

  // ------------------------------------------------------------------ editing: the in-cell editor, point mode, autocomplete
  var edWrap = h("div", { "class": "sh-edwrap", hidden: true }), edMirror = h("div", { "class": "sh-mirror", "aria-hidden": "true" });
  var edTa = h("textarea", { "class": "sh-ed", rows: 1, spellcheck: "false", "aria-label": T.formulaBar });
  edWrap.append(edMirror, edTa); vp.appendChild(edWrap);
  var ed = null; // {r, c, sid, mode: "enter"|"edit", point}
  var FNAMES = (function () {
    var f = F && F.FUNCTIONS;
    if (!f) return [];
    var a = Array.isArray(f) ? f.slice() : Object.keys(f);
    return a.map(function (x) { return String(x).toUpperCase(); }).sort();
  })();
  // The field typed in (the cell's or the formula bar's). The other shows the text through its mirror and takes it as
  // its value only when it is gone to: a field's value set ends the browser's undo of what is typed in any other.
  function edSrc() { return ed.src; }
  function typeIn(field) {
    if (!ed || ed.src === field) return;
    field.value = ed.src.value;
    ed.src = field;
  }
  [edTa, fxTa].forEach(function (field) { ["pointerdown", "focus"].forEach(function (type) { field.addEventListener(type, function () { typeIn(field); }); }); });
  function beginEdit(text, mode, viaBar) {
    if (ro() || ed) return;
    var s = S(), stop = guard.cell(s, sr, sc);
    if (stop) { if (viaBar) grid.focus(); return guard.tell(s, stop); }
    ed = { r: sr, c: sc, sid: s.id, mode: mode || "enter", point: null, src: viaBar ? fxTa : edTa };
    var f = s.fmt[key(sr, sc)], raw = s.cells[key(sr, sc)];
    var t = text != null ? text : f && f.num === "@" && typeof raw === "string" && !isFormula(raw) ? raw : rawText(raw);
    edTa.value = t; fxTa.value = t;
    edWrap.classList.toggle("wr", !!(f && f.wrap));
    edWrap.hidden = false;
    edWrap.classList.add("is-mirrored"); fxWrap.classList.add("is-mirrored");
    var ta = viaBar ? fxTa : edTa;
    ta.focus();
    ta.setSelectionRange(t.length, t.length);
    refreshEdit();
    drawOverlay();
    tellEditing();
  }
  function placeEditor() {
    if (!ed) return;
    var b = mBox(ed.r, ed.c), lines = edSrc().value.split("\n");
    var w = b.w, hh = b.h;
    if (edWrap.classList.contains("wr")) { edWrap.style.width = w + 1 + "px"; hh = Math.max(RH, edMirror.scrollHeight); }
    else {
      var tw = 0;
      lines.forEach(function (ln) { tw = Math.max(tw, (textW(ln) + 18) * ZM); });
      w = Math.max(b.w, Math.min(tw, vpW - b.x - 6));
      hh = Math.max(b.h, lines.length * (RH - 1) + 1);
    }
    edWrap.style.left = b.x + "px"; edWrap.style.top = b.y + "px"; edWrap.style.width = w + 1 + "px"; edWrap.style.height = hh + "px";
  }
  function endEdit() {
    ed = null; edWrap.hidden = true; edRefs = []; closeAc();
    edWrap.classList.remove("is-mirrored"); fxWrap.classList.remove("is-mirrored");
    drawOverlay(); updateFbar();
    tellEditing();
  }
  function cancelEdit() { if (!ed) return; endEdit(); grid.focus(); }
  // References in a formula, with where they sit in its text: [{start, end, sheet, R, n}]
  var REF = /^(?:('(?:[^']|'')+'|[A-Za-z_À-ɏ][\w.À-ɏ]*)!)?(\$?[A-Za-z]{1,3}\$?\d+(?::\$?[A-Za-z]{1,3}\$?\d+)?)(?![\w(!.])/;
  function formulaRefs(t) {
    var out = [], i = 1, n = t.length, colors = {}, next = 0;
    while (i < n) {
      var ch = t.charAt(i);
      if (ch === '"') { i++; while (i < n && !(t.charAt(i) === '"' && t.charAt(i + 1) !== '"')) i += t.charAt(i) === '"' ? 2 : 1; i++; continue; }
      var prevOk = !/[\w.$À-ɏ]/.test(t.charAt(i - 1));
      if (prevOk) {
        var m = REF.exec(t.slice(i));
        if (m) {
          var R = parseRange(m[2]);
          if (R && R.r2 < MAXR && R.c2 < 16384) {
            var sh = m[1] ? m[1].replace(/^'|'$/g, "").replace(/''/g, "'") : null, id = (sh || "").toLowerCase() + "!" + m[2].replace(/\$/g, "").toUpperCase();
            if (colors[id] == null) colors[id] = next++ % 8;
            out.push({ start: i, end: i + m[0].length, sheet: sh, R: R, n: colors[id] });
          }
          i += m[0].length; continue;
        }
        var w = /^[A-Za-z_À-ɏ][\w.À-ɏ]*/.exec(t.slice(i));
        if (w) { i += w[0].length; continue; }
      }
      i++;
    }
    return out;
  }
  function mirrorParts(t, refs) {
    var parts = [], at = 0;
    refs.forEach(function (x) { parts.push([t.slice(at, x.start), ""], [t.slice(x.start, x.end), "r" + x.n]); at = x.end; });
    return parts.concat([[t.slice(at) + " ", ""]]);
  }
  function refreshEdit() {
    if (!ed) return;
    var t = edSrc().value, isF = t.charAt(0) === "=";
    edRefs = isF ? formulaRefs(t) : [];
    var parts = mirrorParts(t, edRefs);
    setSpans(edMirror, parts); setSpans(fxMirror, parts);
    fxMirror.scrollLeft = fxTa.scrollLeft;
    placeEditor();
    drawOverlay();
    acUpdate();
  }
  // A cell typed in tells the server so at once and every 1.5 s while its editor is open (store.typing_set):
  // Hermes' edit of that cell is refused, and Hermes told, until the person's value is saved.
  var typingTimer = null;
  function typingCell() {
    if (!ed) { clearInterval(typingTimer); typingTimer = null; return; }
    if (live && hm.typing) hm.typing([ed.sid + "!" + key(ed.r, ed.c)]).catch(function () {});
  }
  function onEdInput(e) {
    if (!ed) { if (e.target === fxTa && !ro()) { var v = fxTa.value; beginEdit(v, "edit", true); } return; }
    if (!typingTimer) { typingCell(); typingTimer = setInterval(typingCell, 1500); }
    ed.point = null;
    refreshEdit();
  }
  var MAX_TEXT = 4000;  // sheets.py: a cell's text
  // A field with data-most takes at most that many characters: more is refused whole and said (maxlength would keep the first part).
  edTa.setAttribute("data-most", MAX_TEXT); fxTa.setAttribute("data-most", MAX_TEXT);
  document.addEventListener("beforeinput", function (e) {
    var field = e.target, most = +(field.getAttribute && field.getAttribute("data-most"));
    if (!most || !e.data || field.value.length - (field.selectionEnd - field.selectionStart) + e.data.length <= most) return;
    e.preventDefault();
    kit.toast(most === MAX_TEXT ? T.tooLong : fill(T.atMost, { n: most }), 0, "error");
  });
  edTa.addEventListener("input", onEdInput);
  fxTa.addEventListener("input", onEdInput);
  fxTa.addEventListener("scroll", function () { fxMirror.scrollLeft = fxTa.scrollLeft; });
  fxTa.addEventListener("focus", function () { if (!ed && !ro()) beginEdit(null, "edit", true); });
  // Point mode: after an operator, ( , or ; an arrow or a click puts a reference into the formula.
  function pointable() {
    if (!ed) return false;
    var ta = edSrc(), t = ta.value;
    if (t.charAt(0) !== "=") return false;
    var i = ta.selectionStart;
    if (ta.selectionEnd !== i) return false;
    if (ed.point && i === ed.point.end) return true;
    var before = t.slice(0, i).replace(/\s+$/, "");
    return /[=+\-*/^&<>(,;:]$/.test(before);
  }
  function pointInsert(R) {
    var ta = edSrc(), t = ta.value, txt = rangeName(R), a, b;
    if (ed.point) { a = ed.point.start; b = ed.point.end; } else { a = b = ta.selectionStart; }
    var v = t.slice(0, a) + txt + t.slice(b);
    ta.value = v; (ta === fxTa ? edTa : fxTa).value = v;
    ed.point = { start: a, end: a + txt.length, R: R };
    ta.setSelectionRange(a + txt.length, a + txt.length);
    refreshEdit();
  }
  function pointMove(dr, dc, extend) {
    var p = ed.point, base = p ? p.R : { r1: ed.r, c1: ed.c, r2: ed.r, c2: ed.c }, R;
    if (p && extend) {
      var ar = p.ar != null ? p.ar : base.r1, ac = p.ac != null ? p.ac : base.c1, e1 = p.er != null ? p.er : base.r2, e2 = p.ec != null ? p.ec : base.c2;
      e1 = clamp(e1 + dr, 0, MAXR - 1); e2 = clamp(e2 + dc, 0, MAXC - 1);
      R = { r1: Math.min(ar, e1), c1: Math.min(ac, e2), r2: Math.max(ar, e1), c2: Math.max(ac, e2) };
      pointInsert(R); ed.point.ar = ar; ed.point.ac = ac; ed.point.er = e1; ed.point.ec = e2;
    } else {
      var r = clamp((p ? (p.er != null ? p.er : base.r1) : base.r1) + dr, 0, MAXR - 1), c = clamp((p ? (p.ec != null ? p.ec : base.c1) : base.c1) + dc, 0, MAXC - 1);
      pointInsert({ r1: r, c1: c, r2: r, c2: c }); ed.point.ar = r; ed.point.ac = c; ed.point.er = r; ed.point.ec = c;
    }
    ensureVisible(ed.point.er, ed.point.ec);
    placeEditor();
  }
  // Function names as you type them
  var acEl = h("div", { "class": "sh-ac", role: "listbox", hidden: true }), ac = null;
  document.body.appendChild(acEl);
  function closeAc() { ac = null; acEl.hidden = true; hintEl.hidden = true; }
  var caretWas = "";  // where the caret was when the list and the hint were last worked out
  function caretNow() { var ta = edSrc(); return ta.selectionStart + ":" + ta.selectionEnd; }
  function acUpdate() { caretWas = ed ? caretNow() : ""; acList(); hintUpdate(); }
  // Under the editor: where the list is, the arguments of the function the caret is in, the current one in bold.
  var hintEl = h("div", { "class": "sh-ac sh-argh", role: "status", hidden: true });
  document.body.appendChild(hintEl);
  function hintUpdate() {
    hintEl.hidden = true;
    if (!ed || ac) return;
    var ta = edSrc(), t = ta.value;
    if (t.charAt(0) !== "=" || ta.selectionEnd !== ta.selectionStart) return;
    var call = PURE.callAt(t.slice(0, ta.selectionStart)), name = call && (F && F.canonFn ? F.canonFn(call.fn) : call.fn), args = name && PURE.SIGS[name];
    if (!args) return;
    var on = call.arg < args.length ? call.arg : args[args.length - 1] === "…" ? args.length - 1 : -1;
    var parts = [[call.fn + "(", ""]];
    args.forEach(function (a, n) { if (n) parts.push([call.semi ? "; " : ", ", ""]); parts.push([a, n === on ? "on" : ""]); });
    setSpans(hintEl, parts.concat([[")", ""]]));
    var r = ta.getBoundingClientRect();
    hintEl.hidden = false;
    hintEl.style.left = Math.max(4, Math.min(r.left + 4, innerWidth - hintEl.offsetWidth - 8)) + "px";
    placeUnder(hintEl, r);
  }
  // Under the field r, or over it when the grid ends first (the sheet tabs under it are never covered).
  function placeUnder(el, r) {
    var floor = Math.min(innerHeight, grid.getBoundingClientRect().bottom);
    el.style.top = (r.bottom + 2 + el.offsetHeight > floor ? r.top - el.offsetHeight - 2 : r.bottom + 2) + "px";
  }
  function acList() {
    if (!ed || !FNAMES.length) return closeAc();
    var ta = edSrc(), t = ta.value, i = ta.selectionStart;
    if (t.charAt(0) !== "=" || ta.selectionEnd !== i) return closeAc();
    var m = /(^=|[+\-*/^&<>(,;:\s=])([A-Za-z_\u00C0-\u024F][\w.\u00C0-\u024F]*)$/.exec(t.slice(0, i));
    if (!m) return closeAc();
    var named = tables.words(), pre = m[2].toUpperCase(), list = named.concat(FNAMES).filter(function (n) { return n.toUpperCase().indexOf(pre) === 0; }).slice(0, 10);
    if (!list.length || list.length === 1 && list[0].toUpperCase() === pre) return closeAc();
    ac = { list: list, names: named, on: 0, start: i - m[2].length, end: i, ta: ta };
    for (var j = 0; j < Math.max(list.length, acEl.children.length); j++) {
      var row = acEl.children[j] || acEl.appendChild(h("div", { role: "option", "data-i": j }));
      row.hidden = j >= list.length; row.className = j === 0 ? "on" : "";
      if (list[j]) setText(row, list[j]);
    }
    var r = ta.getBoundingClientRect(), x = r.left + (ta === fxTa ? 8 : 5) + Math.min(textW(t.slice(0, ac.start)), r.width - 20) - (ta === fxTa ? ta.scrollLeft : 0);
    acEl.hidden = false;
    acEl.style.left = Math.max(4, Math.min(x, innerWidth - acEl.offsetWidth - 8)) + "px";
    placeUnder(acEl, r);
  }
  function acMove(d) {
    if (!ac) return;
    ac.on = (ac.on + d + ac.list.length) % ac.list.length;
    [].forEach.call(acEl.children, function (n, j) { n.classList.toggle("on", j === ac.on); if (j === ac.on) n.scrollIntoView({ block: "nearest" }); });
  }
  function acAccept(j) {
    if (!ac) return;
    var name = ac.list[j == null ? ac.on : j], ta = ac.ta, t = ta.value, call = ac.names.indexOf(name) < 0 ? "(" : "", v = t.slice(0, ac.start) + name + call + t.slice(ac.end), at = ac.start + name.length + call.length;
    ta.value = v; (ta === fxTa ? edTa : fxTa).value = v;
    ta.focus(); ta.setSelectionRange(at, at);
    closeAc(); ed.point = null; refreshEdit();
  }
  acEl.addEventListener("mousedown", function (e) {
    e.preventDefault();
    var o = e.target.closest("[data-i]");
    if (o) acAccept(+o.getAttribute("data-i"));
  });
  function edKey(e) {
    if (!ed || e.isComposing) return;  // Enter, Esc and the arrows are the composition's
    var k = e.key;
    if (ac) {
      if (k === "ArrowDown") { e.preventDefault(); return acMove(1); }
      if (k === "ArrowUp") { e.preventDefault(); return acMove(-1); }
      if (k === "Tab") { e.preventDefault(); return acAccept(); }
      if (k === "Escape") { e.preventDefault(); closeAc(); return hintUpdate(); }
    }
    if (k === "Enter" && e.altKey) {
      e.preventDefault();
      var ta = e.target, a = ta.selectionStart, v = ta.value.slice(0, a) + "\n" + ta.value.slice(ta.selectionEnd);
      ta.value = v; (ta === fxTa ? edTa : fxTa).value = v; ta.setSelectionRange(a + 1, a + 1); ed.point = null; refreshEdit();
      return;
    }
    if (k === "Enter") { e.preventDefault(); return commitEdit(e.shiftKey ? -1 : 1, 0, e.ctrlKey || e.metaKey); }
    if (k === "Tab") { e.preventDefault(); return commitEdit(0, e.shiftKey ? -1 : 1); }
    if (k === "Escape") { e.preventDefault(); return cancelEdit(); }
    if (k === "F2") { e.preventDefault(); ed.mode = ed.mode === "edit" ? "enter" : "edit"; return; }
    var arrows = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[k];
    if (arrows && !e.altKey && !e.ctrlKey && !e.metaKey) {
      if (pointable()) { e.preventDefault(); return pointMove(arrows[0], arrows[1], e.shiftKey); }
      if (ed.mode === "enter" && e.target === edTa && !e.shiftKey) { e.preventDefault(); return commitEdit(arrows[0], arrows[1]); }
    }
  }
  edTa.addEventListener("keydown", edKey);
  fxTa.addEventListener("keydown", edKey);
  /** The caret moved without an input (that has done this already): the list and the argument hint follow. */
  function edKeyUp() {
    if (!ed || caretNow() === caretWas) return;
    if (ac) return acUpdate();
    caretWas = caretNow(); hintUpdate();
  }
  edTa.addEventListener("keyup", edKeyUp);
  fxTa.addEventListener("keyup", edKeyUp);
  edTa.addEventListener("click", function () { if (ed) { ed.point = null; acUpdate(); } });
  fxTa.addEventListener("click", function () { if (ed) { ed.point = null; acUpdate(); } });
  function commitEdit(dr, dc, all) {
    if (!ed) return;
    var e = ed, text = edSrc().value, s = byId(e.sid);
    endEdit();
    grid.focus();
    if (!s) return tellLost(T.edGone, text);
    if (text.length > MAX_TEXT) return tellLost(T.tooLong, text);
    if (ro() || s !== S()) return;
    var p = parseAt(s, e.r, e.c, text), k = key(e.r, e.c), R = selR();
    if (all && multi()) {
      var rows = [];
      for (var r = R.r1; r <= R.r2; r++) {
        var row = [];
        for (var c = R.c1; c <= R.c2; c++) row.push(hid(s, r) ? null : isFormula(p.value) ? shift(p.value, r - e.r, c - e.c) : p.value);
        rows.push(row);
      }
      setBlock(s, R.r1, R.c1, rows, p.num ? { num: p.num } : null);
      return;
    }
    var f = s.fmt[k];
    if (!same(s.cells[k], p.value) || p.num && !(f && f.num)) {
      setBlock(s, e.r, e.c, [[p.value]], p.num && !(f && f.num) ? { num: p.num } : null);
      if (e.theirs) kit.toast(T.keptMine); // Hermes changed it while the editor was open: never silently over it
    }
    if (dr || dc) moveInSel(dr, dc);
  }
  /** The edit commitEdit would make of the cell being typed in now, or null. */
  /** What the field in use (a dialog's, a card's, a tab's name) would save if it were left now: its own way of keeping it is
   *  gone through, and doEdit and structural only note the edit. Nothing on the page changes. [{s, ops}] */
  var trial = null;
  function triedEdits() {
    var field = document.activeElement, toast = kit.toast, open = pop, tried = trial = [];
    if (ro()) { trial = null; return tried; }
    kit.toast = grid.focus = function () {};  // what is refused is said when the field is left
    try { giveTyped(); if (field && field.giveTyped) field.giveTyped(); }
    finally { trial = null; pop = open; kit.toast = toast; delete grid.focus; }
    return tried;
  }
  /** What is typed and not saved yet, as edits with the ids they get when they are made: made once, whoever sends them. */
  function typedEntries() {
    var cell = typedEntry();
    return (cell ? [cell] : []).concat(triedEdits().map(function (x, i) { return { cid: pageKey + "-" + (cidCount + (cell ? 1 : 0) + i), sheet: x.s.id, base: x.s.rev, ops: x.ops }; }));
  }
  function typedEntry() {
    var s = ed && byId(ed.sid);
    if (!s || ro()) return null;
    var typed = parseAt(s, ed.r, ed.c, edSrc().value), k = key(ed.r, ed.c), old = s.fmt[k], ops = [{ op: "set", range: k, values: [[typed.value]] }];
    if (typed.num && !(old && old.num)) ops.push(fmtOp({ r1: ed.r, c1: ed.c, r2: ed.r, c2: ed.c }, { num: typed.num }));
    if ((same(s.cells[k], typed.value) && ops.length === 1) || guard.stops(s, ops)) return null;
    return { cid: pageKey + "-" + cidCount, sheet: s.id, base: s.rev, ops: ops };
  }
  function shift(fx, dr, dc) {
    if (!dr && !dc) return fx;
    if (F && F.shiftRefs) { try { return F.shiftRefs(fx, dr, dc); } catch (e) {} }
    return fx;
  }
  // Enter / Tab inside a selection walk its cells; otherwise they move the selection.
  function moveInSel(dr, dc) {
    var t = stepOut(sr, sc, dr, dc);  // past the merged cell the active cell is
    if (!multi() || selMode !== "cells") return select(t[0], t[1], false);
    var R = selR(), r = t[0], c = t[1];
    if (dc) { if (c > R.c2) { c = R.c1; r++; } else if (c < R.c1) { c = R.c2; r--; } if (r > R.r2) r = R.r1; else if (r < R.r1) r = R.r2; }
    if (dr) { if (r > R.r2) { r = R.r1; c++; } else if (r < R.r1) { r = R.r2; c--; } if (c > R.c2) c = R.c1; else if (c < R.c1) c = R.c2; }
    setActive(r, c);
  }

  // ------------------------------------------------------------------ mouse: select, drag, headers, column widths, point mode
  function hit(cx, cy) {
    var b = vp.getBoundingClientRect(), x = cx - b.left, y = cy - b.top, r, c;
    if (x < HW) c = -1; else { var sx = x - HW < FW ? x - HW : x - HW + sl; c = colAt(Math.max(0, sx)); }
    if (y < HH) r = -1; else { var sy = y - HH < FH ? y - HH : y - HH + st; r = rowOf(clamp(placeAt(Math.max(0, sy)), 0, nVis - 1)); }
    var m = r >= 0 && c >= 0 ? mergeAt(S(), r, c) : null;  // anywhere in a merged cell: its top-left cell
    if (m) { r = m.r1; c = m.c1; }
    return { r: r, c: c, x: x, y: y };
  }
  var drag = null, dragTimer = null, lastPt = null;
  function edgeOfCol(p) {
    // near a column's right edge in its header: resize that column
    if (p.r !== -1 || p.c < 0) return -1;
    var b = cellBox(0, p.c), x = p.x;
    if (Math.abs(x - (b.x + b.w)) <= 4) return p.c;
    if (p.c > 0 && Math.abs(x - b.x) <= 4) return p.c - 1;
    return -1;
  }
  function startDrag(kind, extra) {
    drag = { kind: kind, x0: lastPt.x, y0: lastPt.y };
    for (var k in extra || {}) drag[k] = extra[k];
    document.addEventListener("mousemove", dragMove);
    document.addEventListener("mouseup", dragEnd);
    cancelAnimationFrame(dragTimer);
    if (kind !== "resize") dragTimer = requestAnimationFrame(autoScroll);
  }
  // A drag held within one row's height of the scrolling pane's edge, or past it, scrolls that way, faster the
  // further out it is, and the selection follows the cell under the pointer; only once the pointer has moved
  // (a click near the edge selects, it does not scroll). Rows scroll down and up, columns sideways.
  function autoScroll(now) {
    if (!drag) return;
    dragTimer = requestAnimationFrame(autoScroll);
    var dt = Math.min(100, now - (drag.t || now)), b = vp.getBoundingClientRect(), dx = 0, dy = 0;
    drag.t = now;
    if (!drag.moved) return;
    var x = lastPt.x, y = lastPt.y, x1 = b.left + HW + FW + RH, y1 = b.top + HH + FH + RH;
    if (drag.kind !== "rows") { if (x > b.right - RH) dx = x - b.right + RH; else if (x < x1 && sl > 0) dx = x - x1; }
    if (drag.kind !== "cols") { if (y > b.bottom - RH) dy = y - b.bottom + RH; else if (y < y1 && st > 0) dy = y - y1; }
    function step(d) { return Math.round(clamp(d, -240, 240) / 2 * dt / 16); }
    if (!step(dx) && !step(dy)) return;
    grid.scrollLeft += step(dx); grid.scrollTop += step(dy);
    if (grid.scrollLeft === sl && grid.scrollTop === st) return;
    sl = grid.scrollLeft; st = grid.scrollTop; translate(); renderAll(false);
    dragMove({ clientX: x, clientY: y, buttons: 1 });
  }
  function dragMove(e) {
    if (!drag) return;
    if (!(e.buttons & 1)) return dragEnd();  // let go where the page did not hear it
    lastPt = { x: e.clientX, y: e.clientY };
    if (Math.abs(lastPt.x - drag.x0) + Math.abs(lastPt.y - drag.y0) > 4) drag.moved = true;
    var b = vp.getBoundingClientRect();
    var p = hit(clamp(e.clientX, b.left + HW + 1, b.right - 2), clamp(e.clientY, b.top + HH + 1, b.bottom - 2));
    if (drag.kind === "resize") {
      var x0 = cellBox(0, drag.col).x, w = clamp(Math.round(e.clientX - b.left - x0), 40, 800);
      drag.w = w; resizeLine.hidden = false; resizeLine.style.left = x0 + w - 1 + "px";
    } else if (drag.kind === "sel") { if (p.r !== er || p.c !== ec) { er = p.r; ec = p.c; afterSel(); } }
    else if (drag.kind === "rows") { if (p.r !== er) { er = p.r; afterSel(); } }
    else if (drag.kind === "cols") { if (p.c !== ec) { ec = p.c; afterSel(); } }
    else if (drag.kind === "point" && ed) {
      var R = { r1: Math.min(drag.r, p.r), c1: Math.min(drag.c, p.c), r2: Math.max(drag.r, p.r), c2: Math.max(drag.c, p.c) };
      pointInsert(R); ed.point.ar = drag.r; ed.point.ac = drag.c; ed.point.er = p.r; ed.point.ec = p.c;
    } else if (drag.kind === "fill") fillMove(p);
  }
  function dragEnd() {
    document.removeEventListener("mousemove", dragMove);
    document.removeEventListener("mouseup", dragEnd);
    cancelAnimationFrame(dragTimer);
    var d = drag; drag = null; lastPt = null;
    if (!d) return;
    if (d.kind === "resize") { resizeLine.hidden = true; if (d.w) setColWidth(S(), d.col, Math.round(d.w / ZM)); }
    if (d.kind === "fill") fillEnd();
    if (d.kind === "point" && ed) edSrc().focus();
  }
  function onDown(e) {
    if (e.button !== 0 || !vp.contains(e.target) || e.target.closest(".sh-chart, .sh-edwrap")) return;
    var p = hit(e.clientX, e.clientY);
    lastPt = { x: e.clientX, y: e.clientY };
    if (lines.press(e.target)) { e.preventDefault(); return grid.focus(); }
    if (e.target.classList.contains("sh-handle")) { e.preventDefault(); grid.focus(); return startDrag("fill", {}); }
    if (ed && p.r >= 0 && p.c >= 0 && pointable()) {
      e.preventDefault();
      pointInsert({ r1: p.r, c1: p.c, r2: p.r, c2: p.c }); ed.point.ar = ed.point.er = p.r; ed.point.ac = ed.point.ec = p.c;
      return startDrag("point", { r: p.r, c: p.c });
    }
    if (ed) commitEdit(0, 0);
    var col = edgeOfCol(p);
    if (col >= 0 && !ro()) { e.preventDefault(); return startDrag("resize", { col: col }); }
    if (p.r === -1 && p.c === -1) { e.preventDefault(); grid.focus(); return selectAll(); }
    if (p.r === -1) { e.preventDefault(); grid.focus(); if (e.shiftKey && selMode === "cols") { ec = p.c; afterSel(); } else { sr = 0; er = nRows - 1; sc = ec = p.c; selMode = "cols"; afterSel(); } return startDrag("cols"); }
    if (p.c === -1) { e.preventDefault(); grid.focus(); if (e.shiftKey && selMode === "rows") { er = p.r; afterSel(); } else { sr = er = p.r; sc = 0; ec = nCols - 1; selMode = "rows"; afterSel(); } return startDrag("rows"); }
    e.preventDefault(); grid.focus();
    if (!e.shiftKey && !C.thumb) {
      // a header's filter button, a dropdown's pill or caret, a checkbox's box: these act, the rest of the cell selects
      var s = S(), cb = mBox(p.r, p.c), f = s.fmt[key(p.r, p.c)], tc = e.target.classList;
      if ((e.ctrlKey || e.metaKey) && links.open(s, mergeKey(s, p.r, p.c))) return;
      if (tc.contains("sh-fb")) { select(p.r, p.c, false); return views.openFilter(p.c); }
      if (!ro() && p.r !== hdrRow(s)) {
        if (f && f.options && (tc.contains("sh-pl") || p.x >= cb.x + cb.w - 20)) { select(p.r, p.c, false); return openDd(p.r, p.c); }
        if (checkable(s, p.r, p.c) && Math.abs(p.x - cb.x - cb.w / 2) <= 10) { select(p.r, p.c, false); return toggleChecks({ r1: p.r, c1: p.c, r2: p.r, c2: p.c }); }
      }
    }
    if (e.shiftKey) { selMode = "cells"; select(p.r, p.c, true); } else select(p.r, p.c, false);
    startDrag("sel");
  }
  function selectAll() { sr = 0; sc = 0; er = nRows - 1; ec = nCols - 1; selMode = "all"; afterSel(); }
  grid.addEventListener("mousemove", function (e) {
    if (drag || !vp.contains(e.target)) return;
    var p = hit(e.clientX, e.clientY);
    grid.classList.toggle("is-colres", !ro() && edgeOfCol(p) >= 0);
  });
  // Columns c1..c2 (c2: c1 when left out) as wide as their text, one undo step. grow: none narrower, no undo step (a new sheet's).
  function autofit(c1, c2, grow) {
    var s = S(), u = used(s), fwd = [], inv = [];
    for (var c = c1; c <= (c2 == null ? c1 : c2); c++) {
      var w = 40;
      for (var r = 0; r <= Math.min(u.r, 2000); r++) {
        var k = key(r, c), t = display(s, k, valueOf(s, k));
        if (t) w = Math.max(w, textW(t, grow || s.fmt[k] && s.fmt[k].bold) + 16);
      }
      var col = colName(c), old = s.cols[col] || DW;
      w = Math.min(800, Math.ceil(w));
      if (grow ? w > old : w !== old) { fwd.push({ op: "col_width", col: col, w: w }); inv.push({ op: "col_width", col: col, w: old }); }
    }
    if (fwd.length) doEdit(s, fwd, grow ? false : inv);
  }
  function onDbl(e) {
    if (!vp.contains(e.target) || e.target.closest(".sh-chart, .sh-edwrap")) return;
    var p = hit(e.clientX, e.clientY), col = edgeOfCol(p);
    if (col >= 0 && !ro()) return autofit(col);
    if (pop || p.r >= 0 && p.c >= 0 && checkable(S(), p.r, p.c)) return;  // a list just opened, a checkbox ticked twice
    if (p.r >= 0 && p.c >= 0 && !ro()) {
      var pivot = empty(S(), p.r, p.c) && pivotAt(S(), p.r, p.c);
      select(p.r, p.c, false);
      if (pivot) pivotCard.open(pivot.key); else beginEdit(null, "edit");
    }
  }

  // ------------------------------------------------------------------ keyboard on the grid
  var menuByKey = false;  // the menu key was pressed: the next contextmenu opens at the active cell
  function filled(r, c) { return !empty(S(), r, c); }
  function jump(r, c, dr, dc) {
    if (S()._order && dr) return [vis[dr > 0 ? clamp(placeOf(used(S()).r), placeOf(r), nVis - 1) : 0], c];  // as shown: the last or the first row
    var u = used(S()), maxR = Math.max(u.r, nRows - 1), maxC = Math.max(u.c, nCols - 1);
    function ok(a, b) { return a >= 0 && b >= 0 && a <= maxR && b <= maxC; }
    var nr = r + dr, nc = c + dc;
    if (!ok(nr, nc)) return [r, c];
    if (filled(r, c) && filled(nr, nc)) { while (ok(nr + dr, nc + dc) && filled(nr + dr, nc + dc)) { nr += dr; nc += dc; } return [nr, nc]; }
    while (ok(nr, nc) && !filled(nr, nc)) {
      if (dr > 0 && nr > u.r || dc > 0 && nc > u.c) return [dr ? maxR : nr, dc ? maxC : nc];
      nr += dr; nc += dc;
    }
    return ok(nr, nc) ? [nr, nc] : [clamp(nr, 0, maxR), clamp(nc, 0, maxC)];
  }
  // Alt+=: a SUM over the numbers right above the active cell (or else right left of it), open in its editor to check.
  function insertSum() {
    if (ro()) return;
    var s = S(), R = PURE.sumRange(sr, sc, function (r, c) { return typeof valueOf(s, key(r, c)) === "number"; }), t = "=SUM(" + (R ? rangeName(R) : "") + ")";
    beginEdit(t, "edit");
    if (ed) { edTa.setSelectionRange(t.length - 1, t.length - 1); refreshEdit(); }  // the caret inside the brackets
  }
  // Keys whose sign, whatever place a keyboard has it on, says what is meant; "": a command of its own (shortcuts, clear formats).
  var SIGN_PLACE = { "/": "", "\\": "", "`": "Backquote", ".": "Period", ",": "Comma", "0": "Digit0", "-": "Minus" };
  /** The place on a US keyboard that a shortcut key stands for: its letter's or sign's where that has a command, else where
   *  it is. A Hungarian keyboard has "/" on the 6 key and "0" left of the 1. */
  function keyPlace(e) {
    if (/^[a-z]$/i.test(e.key)) return "Key" + e.key.toUpperCase();
    if (e.key === ";" && !e.shiftKey) return "Semicolon";
    return e.key in SIGN_PLACE ? SIGN_PLACE[e.key] : e.code;
  }
  function onKey(e) {
    if (e.target !== grid || ed) return;
    // AltGr writes a character (@ and { on a Hungarian keyboard), never a shortcut, even where Ctrl and Alt are said to be held too
    var k = e.key, altGr = e.getModifierState("AltGraph") && (k.length === 1 || k === "Dead"), mod = (e.ctrlKey || e.metaKey) && !altGr;
    pasteValuesNext = mod && e.shiftKey && k.toLowerCase() === "v";  // Ctrl+Shift+V: the paste event that follows takes the values only
    if (k === "ContextMenu" || k === "F10" && e.shiftKey) { menuByKey = true; return; }  // the contextmenu event follows
    if ((k === "=" || k === "≠") && e.altKey && !mod) { e.preventDefault(); return insertSum(); }  // Alt+= (Option+= on a Mac)
    var arrows = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[k];
    // Alt+Down opens what the cell offers: a header's filter, a dropdown's list (Enter opens that too).
    if (k === "ArrowDown" && e.altKey || k === "Enter" && !e.shiftKey && !mod && !ro() && isDd(S(), sr, sc)) {
      e.preventDefault();
      if (sr === hdrRow(S())) return k === "Enter" ? moveInSel(1, 0) : views.openFilter(sc);
      return openDd(sr, sc);
    }
    if (k === "Enter" && e.altKey && !mod && links.open(S(), mergeKey(S(), sr, sc))) { e.preventDefault(); return; }
    if (arrows && e.altKey && e.shiftKey && !mod) {  // groups of rows or columns
      e.preventDefault();
      if (arrows[1]) return arrows[1] > 0 ? lines.group() : lines.ungroup();
      return lines.fold(arrows[0] > 0);
    }
    if (arrows) {
      e.preventDefault();
      if (selMode !== "cells" && e.shiftKey) selMode = "cells";
      var r0 = e.shiftKey ? er : sr, c0 = e.shiftKey ? ec : sc;
      if (e.shiftKey && !multi()) { if (arrows[0] < 0) r0 = sr; if (arrows[1] < 0) c0 = sc; }  // one merged cell: grown from the side the arrow points to
      var t = mod ? jump(r0, c0, arrows[0], arrows[1]) : e.shiftKey ? [arrows[0] ? stepRow(r0, arrows[0]) : r0, arrows[1] ? stepCol(c0, arrows[1]) : c0] : stepOut(r0, c0, arrows[0], arrows[1]);
      return select(t[0], t[1], e.shiftKey, e.shiftKey ? null : "cells");
    }
    if (k === "Tab") { e.preventDefault(); return moveInSel(0, e.shiftKey ? -1 : 1); }
    if (k === "Enter") { e.preventDefault(); return moveInSel(e.shiftKey ? -1 : 1, 0); }
    if (k === " " && e.shiftKey !== mod && !e.altKey) {  // Shift+Space: the rows, Ctrl+Space: the columns
      e.preventDefault();
      if (mod) { sr = 0; er = nRows - 1; selMode = "cols"; } else { sc = 0; ec = nCols - 1; selMode = "rows"; }
      return afterSel();
    }
    if (k === " " && !mod && !e.altKey && !ro() && checkable(S(), sr, sc)) { e.preventDefault(); return toggleChecks(selR()); }
    if (k === "Home") { e.preventDefault(); return select(mod ? 0 : (e.shiftKey ? er : sr), 0, e.shiftKey); }
    if (k === "End") { e.preventDefault(); var u = used(S()); return select(mod ? Math.max(0, u.r) : (e.shiftKey ? er : sr), Math.max(0, u.c), e.shiftKey); }
    if (k === "PageDown" || k === "PageUp") {
      e.preventDefault();
      var n = Math.max(1, Math.floor((vpH - HH - FH) / RH) - 1) * (k === "PageDown" ? 1 : -1);
      grid.scrollTop += n * RH;
      return select(stepRow(e.shiftKey ? er : sr, n), e.shiftKey ? ec : sc, e.shiftKey);
    }
    if (k === "F2") { e.preventDefault(); return beginEdit(null, "edit"); }
    if (k === "Escape") { if (clip) { clip = null; drawOverlay(); } if (preview) closePreview(); return; }
    if (k === "Backspace" && mod) { e.preventDefault(); return ensureVisible(sr, sc); }
    if (k === "Backspace" && e.shiftKey) { e.preventDefault(); return select(sr, sc, false); }
    if ((k === "Delete" || k === "Backspace") && !ro()) { e.preventDefault(); return clearSel(); }
    if (k === "F3") { e.preventDefault(); return finder.isOpen() ? finder.step(e.shiftKey ? -1 : 1) : finder.open(); }
    if (k === "F11" && e.shiftKey && !ro()) { e.preventDefault(); return addSheet(); }
    if (mod && e.altKey && !e.shiftKey && commandKey(e)) { e.preventDefault(); return; }
    if (mod && !e.altKey) {
      var lk = k.toLowerCase(), place = keyPlace(e);
      // Ctrl+Shift+1 to 6: number, time, date, currency, percent, scientific, as in other spreadsheets
      var numFmt = e.shiftKey ? { Digit1: "#,##0.00", Digit2: "h:mm", Digit3: DATE_FMT, Digit4: CUR_FMT, Digit5: "0%", Digit6: "0.00E+00" }[place] : undefined;
      if (numFmt !== undefined) { e.preventDefault(); if (!ro()) fmtSel({ num: numFmt }); return; }
      var side = e.shiftKey ? { KeyL: "left", KeyE: "center", KeyR: "right" }[place] : undefined;
      if (side) { e.preventDefault(); if (!ro()) fmtSel({ align: curFmt().align === side ? null : side }); return; }
      if (place === "Digit7" && e.shiftKey) { e.preventDefault(); return setBorder("outer", { color: null, width: 1 }); }
      if (e.shiftKey && (place === "Period" || place === "Comma")) { e.preventDefault(); if (!ro()) tools.stepSize(place === "Period" ? 1 : -1); return; }
      if (place === "Semicolon") { e.preventDefault(); return e.shiftKey ? insertNow() : insertDate(); }
      if (k === "\\") { e.preventDefault(); if (!ro()) clearFormats(); return; }
      if (lk === "g") { e.preventDefault(); return finder.isOpen() ? finder.step(e.shiftKey ? -1 : 1) : finder.open(); }
      if (lk === "a") { e.preventDefault(); return selectAll(); }
      if (lk === "z") { e.preventDefault(); return e.shiftKey ? redo() : undo(); }
      if (lk === "y") { e.preventDefault(); return redo(); }
      if (lk === "b") { e.preventDefault(); return toggleFmt("bold"); }
      if (lk === "i") { e.preventDefault(); return toggleFmt("italic"); }
      if (lk === "u") { e.preventDefault(); return toggleFmt("underline"); }
      if (lk === "x" && e.shiftKey) { e.preventDefault(); return toggleFmt("strike"); }
      if (lk === "k") { e.preventDefault(); return links.edit(); }
      if (lk === "f") { e.preventDefault(); return finder.open(); }
      if (lk === "h") { e.preventDefault(); return finder.open(true); }
      if (place === "Backquote") { e.preventDefault(); return toggleFx(); }
      if (lk === "s") { e.preventDefault(); return flush(); }
      if (lk === "d" && !ro()) { e.preventDefault(); return fillDownRight(true); }
      if (lk === "r" && !ro()) { e.preventDefault(); return fillDownRight(false); }
      return; // Ctrl+C / X / V go to the clipboard events
    }
    if (k === "Dead" || k === "Process") { if (!ro()) beginEdit("", "enter"); return; }
    if (k.length === 1 && (altGr || !e.altKey) && !ro()) { e.preventDefault(); beginEdit(k, "enter"); }
  }
  /** Ctrl+Alt with a key: true once it did something. */
  function commandKey(e) {
    var rows = selMode === "rows", place = keyPlace(e), run = { KeyM: canComment ? commentSel : null, KeyL: app.canLink() ? function () { copyLink(book[cur]); } : null }[place];
    if (!run && !ro()) run = { Equal: function () { if (rows) insRows(false); else if (selMode === "cols") insCols(false); }, Minus: function () { if (rows) delRows(); else if (selMode === "cols") delCols(); },
      Digit9: function () { menus.hide(false); }, Digit0: function () { menus.hide(true); } }[place];
    if (run) run();
    return !!run;
  }
  if (!C.thumb) {
    grid.addEventListener("scroll", onScroll, { passive: true });
    grid.addEventListener("mousedown", onDown);
    grid.addEventListener("dblclick", onDbl);
    grid.addEventListener("keydown", onKey);
    grid.addEventListener("contextmenu", function (e) {
      var byKey = menuByKey;
      menuByKey = false;
      if (!(byKey ? e.target === grid : vp.contains(e.target)) || e.target.closest(".sh-chart, .sh-edwrap")) return;
      e.preventDefault();
      if (ed) commitEdit(0, 0);
      grid.focus();
      if (byKey) {  // the menu key or Shift+F10: under the active cell, for what is selected
        var b = mBox(sr, sc), vr = vp.getBoundingClientRect(), x = vr.left + b.x, y = vr.top + b.y + b.h;
        return selMode === "cols" || selMode === "rows" ? menus.header(x, y, selMode === "cols") : menus.cell(x, y);
      }
      var p = hit(e.clientX, e.clientY);
      if (p.r === -1 && p.c >= 0 || p.c === -1 && p.r >= 0) {  // a column's or a row's header: that band selected, its menu
        var R = selR(), cols = p.r === -1;
        if (cols && !(selMode === "cols" && p.c >= R.c1 && p.c <= R.c2)) { sr = 0; er = nRows - 1; sc = ec = p.c; selMode = "cols"; afterSel(); }
        if (!cols && !(selMode === "rows" && p.r >= R.r1 && p.r <= R.r2)) { sr = er = p.r; sc = 0; ec = nCols - 1; selMode = "rows"; afterSel(); }
        return menus.header(e.clientX, e.clientY, cols);
      }
      if (p.r >= 0 && p.c >= 0 && !inR(selR(), p.r, p.c)) select(p.r, p.c, false);
      menus.cell(e.clientX, e.clientY);
    });
    if (window.ResizeObserver) new ResizeObserver(function () { size(); renderAll(false); if (ed) placeEditor(); }).observe(grid);
    else window.addEventListener("resize", function () { size(); renderAll(false); });
  }

  // ------------------------------------------------------------------ ops: applied here at once, sent in batches
  var MAX_OPS = 5000;  // sheets.py: one edit's ops
  function eachIn(R, fn) { for (var r = R.r1; r <= R.r2; r++) for (var c = R.c1; c <= R.c2; c++) fn(r, c, key(r, c)); }
  function area(R) { return (R.r2 - R.r1 + 1) * (R.c2 - R.c1 + 1); }
  // The used extent after one cell was filled or emptied: grown in place, recounted only when an
  // edge cell emptied (recounting reads every key of the sheet).
  function usedAfter(s, r, c, filled) {
    var u = s._used;
    if (!u) return;
    if (filled) { if (r > u.r || c > u.c) s._used = { r: Math.max(u.r, r), c: Math.max(u.c, c) }; }
    else if (r >= u.r || c >= u.c) s._used = null;
  }
  /** A sheet's look (sheets.py _set_look: heights, hidden, gridlines, view, views, system) after a look op. */
  function lookWith(look, op) {
    var out = {}, k, row;
    for (k in look) out[k] = look[k];
    for (k in op) {
      if (k === "op") continue;
      if (k === "heights" && op.heights) {
        out.heights = Object.assign({}, look.heights);
        for (row in op.heights) if (op.heights[row] === null) delete out.heights[row]; else out.heights[row] = op.heights[row];
      } else if ((k === "names" || k === "tables" || k === "views") && op[k]) {
        out[k] = Object.assign({}, look[k]);
        for (row in op[k]) if (op[k][row] === null) delete out[k][row]; else out[k][row] = op[k][row];
      } else out[k] = op[k];
      if (out[k] === null || out[k] === false && k !== "gridlines" || k === "gridlines" && out[k] === true || typeof out[k] === "object" && !Object.keys(out[k]).length) delete out[k];
    }
    return out;
  }
  /** [the look op of patch, the one that undoes it]. */
  function lookOps(s, patch) {
    var fwd = { op: "look" }, back = { op: "look" };
    Object.keys(patch).forEach(function (k) {
      fwd[k] = patch[k];
      var was = s.look[k];
      if ((k === "heights" || k === "names" || k === "tables" || k === "views") && patch[k]) { back[k] = {}; for (var row in patch[k]) back[k][row] = was && was[row] || null; }
      else back[k] = was === undefined ? null : was;
    });
    return [fwd, back];
  }
  function setLook(patch) { commitIfEditing(); var s = S(), ops = lookOps(s, patch); doEdit(s, [ops[0]], [ops[1]]); }
  function chartFrom(ch, op) { var out = {}, k; for (k in ch) out[k] = ch[k]; for (k in op) if (k !== "op") out[k] = op[k]; return out; }
  function applyLocal(s, op) {
    var R, p;
    switch (op.op) {
      case "set":
        p = parseKey(String(op.range).split(":")[0]);
        if (!p) break;
        (op.values || []).forEach(function (row, i) {
          (row || []).forEach(function (v, j) {
            if (v === null || v === undefined) return;
            var k = key(p.r + i, p.c + j);
            if (isPivot(v) || isPivot(s.cells[k])) s._pivots = null;
            if (s.look.tables && tables.heads(s, p.r + i, p.c + j)) touched = false;  // the name of a table's column
            if (v !== "" && covered(s, p.r + i, p.c + j)) return;  // inside a merged cell: only its top-left cell holds content
            if (v === "") delete s.cells[k]; else s.cells[k] = v;
            delete s.vals[k]; touch(s, k); usedAfter(s, p.r + i, p.c + j, v !== "");
          });
        });
        break;
      case "clear":
        R = parseRange(op.range);
        if (R) for (var k in s.cells) { p = parseKey(k); if (p && inR(R, p.r, p.c)) { if (isPivot(s.cells[k])) s._pivots = null; if (s.look.tables && tables.heads(s, p.r, p.c)) touched = false; delete s.cells[k]; delete s.vals[k]; touch(s, k); usedAfter(s, p.r, p.c, false); } }
        break;
      case "format":
        R = parseRange(op.range);
        if (!R) break;
        R.r2 = Math.min(R.r2, MAXR - 1); R.c2 = Math.min(R.c2, MAXC - 1);
        eachIn(R, function (r, c, k) {
          var f = s.fmt[k] || {};
          FMT_KEYS.forEach(function (x) {
            if (!(x in op) || x === "colors" && !("options" in op) && !f.options) return;  // colours alone: for the dropdowns there
            if (op[x] === null || op[x] === false || op[x] === undefined || op[x] === "") delete f[x]; else f[x] = op[x];
          });
          if (Object.keys(f).length) s.fmt[k] = f; else delete s.fmt[k];
        });
        if ("border" in op) bdLocal(s.fmt, op.border || "none", R);
        if ("border" in op || "bd" in op) s._bd = undefined;
        break;
      case "merge": R = parseRange(op.range); if (R) mgApply(s, R); break;
      case "unmerge": R = parseRange(op.range); if (R) s.merges = s.merges.filter(function (m) { var b = parseRange(m); return !b || b.r2 < R.r1 || b.r1 > R.r2 || b.c2 < R.c1 || b.c1 > R.c2; }); break;
      case "rules": s.rules = op.rules || []; s._cf = null; break;
      case "col_width": s.cols[op.col] = op.w; break;
      case "look":
        s.look = lookWith(s.look, op);
        if (op.names !== undefined || op.tables !== undefined) { touched = false; tables.renamed(); }
        refit(s);
        if (op.hidden_sheet !== undefined) drawTabs();
        break;
      case "add_chart": s.charts = s.charts.concat([chartFrom({}, op)]); s._used = null; break;
      case "change_chart": s.charts = s.charts.map(function (ch) { return ch.id === op.id ? chartFrom(ch, op) : ch; }); s._used = null; break;
      case "delete_chart": s.charts = s.charts.filter(function (ch) { return ch.id !== op.id; }); s._used = null; break;
      case "freeze": s.freeze = { rows: op.rows || 0, cols: op.cols || 0 }; break;
    }
  }
  // The outbox: every change goes out as one edit, {cid, sheet, base (the rev it was made on), ops}, and stays here until
  // the server answers it: made, or refused with a reason. All that wait go in one request, in their order. A request
  // that fails, or gets no answer in 20 s, goes again after a pause that doubles up to 30 s; an edit the server has made
  // already is known by its cid and not made twice. `here`: the ops for the sheet as this page now shows it (rows may
  // have moved since), played on top of every read. A `struct` edit (rows, columns, a sort, sheets) is the server's to
  // make and is seen once it is read back. A `run` {steps, side} is cells moved: its part 1, which takes them away, is
  // sent only once part 0, which writes them, was made whole; else both are taken back (takeBack).
  var outbox = [], flushTimer = null, retryTimer = null, retryMs = 0, posting = false, chain = Promise.resolve();
  var unsavedTold = false, notAll = false, afterStruct = [], ownMoves = {}, clock = 0;
  var pageKey = Math.random().toString(36).slice(2, 10), cidCount = 0;
  var status = h("span", { "class": "sh-status", "aria-live": "polite" }), statusTimer = null;
  function setStatus(x) {
    setText(status, x);
    clearTimeout(statusTimer);
    if (x === T.saved) statusTimer = setTimeout(function () { setText(status, ""); }, 1500);
  }
  function short40(t) { t = String(t); return t.length > 40 ? t.slice(0, 39) + "…" : t; }
  function waitingFor(id) { return outbox.some(function (e) { return e.sheet === id; }); }
  function structWaits() { return outbox.some(function (e) { return e.struct; }); }
  var toldEditing = false;
  // While something is typed or not saved yet the host lets a newer version wait; its "finish" event ends that.
  function tellEditing() {
    var on = !!ed || outbox.length > 0;
    if (!live || !hm.editing || on === toldEditing) return;
    toldEditing = on;
    hm.editing(on);
  }
  function queue(s, ops, step, struct, run, part) {
    if (!live || !ops.length) return null;
    if (ops.length > MAX_OPS) { queue(s, ops.slice(0, MAX_OPS), step, struct, run, part); return queue(s, ops.slice(MAX_OPS), step, struct, run, part); }
    var e = { cid: pageKey + "-" + cidCount++, sheet: s.id, base: s.rev, ops: ops, here: ops, step: step, struct: !!struct, run: run, part: part }, named = M.sheetsIn(ops);
    book.forEach(function (x) { if (x !== s && x.rev >= 0 && named[x.name.toLowerCase()]) (e.seen = e.seen || {})[x.id] = x.rev; });
    outbox.push(e);
    notAll = false;
    if (!retryTimer) { setStatus(T.saving); clearTimeout(flushTimer); flushTimer = setTimeout(flush, 300); }
    tellEditing();
    return e;
  }
  /** Send what waits, now; the promise resolves when it is answered (or has failed and waits for the next try). */
  function flush() {
    clearTimeout(flushTimer); clearTimeout(retryTimer); flushTimer = retryTimer = null;
    if (outbox.length && !posting) {
      posting = true;
      chain = chain.then(post).then(function () {
        posting = false;
        if (!structWaits()) afterStruct.splice(0).forEach(function (run) { run(); });
        if (outbox.length) { if (!retryTimer) flush(); return; }
        setStatus(notAll ? T.notAll : T.saved);
        tellEditing(); sendView(); scheduleVals();
      });
    }
    return chain;
  }
  function inTime(p) {
    return Promise.race([p, new Promise(function (res, rej) { setTimeout(function () { rej(new Error(T.notYet)); }, 20000); })]);
  }
  function wire(entries) { return [{ op: "batch", entries: entries.map(function (e) { return { cid: e.cid, sheet: e.sheet, base: e.base, ops: e.ops, seen: e.seen }; }) }]; }
  function mustWait(e) { return e.part === 1 && outbox.some(function (x) { return x.run === e.run && x.part === 0; }); }
  function post() {
    var sent = outbox.slice(0, 200), held = sent.findIndex(mustWait);
    if (held >= 0) sent = sent.slice(0, held);
    if (!sent.length) return null;
    return inTime(hm.sheet.edit(null, wire(sent), null)).then(function (r) {
      if (!r || !Array.isArray(r.batch) || r.batch.length !== sent.length) return retryLater();
      retryMs = 0; unsavedTold = false;
      return answered(sent, r);
    }, retryLater);
  }
  function retryLater() {
    retryMs = Math.min(30000, (retryMs || 750) * 2);
    retryTimer = setTimeout(flush, retryMs);
    setStatus(T.notYet);
    if (!unsavedTold) { unsavedTold = true; kit.toast(T.notYetSaid, 0, "error"); }
  }
  function cellNames(list) { return list.slice(0, 4).join(", ") + (list.length > 4 ? " … (+" + (list.length - 4) + ")" : ""); }
  // What the person typed and could not be saved: said in full with Copy, until they close it or copy it. More that is
  // lost joins it; another message over it only covers it for a while.
  var lost = [], lostCovered = false, lostWatch = new MutationObserver(function () {
    if (document.querySelector(".sh-lost")) return;
    if (document.querySelector(".kit-toast")) { lostCovered = true; return; }
    if (lostCovered) return showLost();
    lost = []; lostWatch.disconnect();
  });
  /** said: a text whose {v} is what was lost. */
  function tellLost(said, words) {
    if (trial) return;
    if (!words.trim()) return kit.toast(fill(said, { v: T.empty }), 0, "error");
    lost.push({ said: fill(said, { v: "" }).trim(), words: words });
    showLost();
  }
  function showLost() {
    var words = lost.map(function (x) { return x.words; }).join("\n"), text = lost.map(function (x) { return x.said + "\n" + x.words; }).join("\n\n");
    var mine = lost;
    lostCovered = false;
    kit.toast(text.length > 5000 ? text.slice(0, 5000) + "…" : text, 0, "error", { label: T.copy, run: function () {
      kit.copy(words).catch(function () { lost = mine.concat(lost); showLost(); });
    } });
    var shown = document.querySelector(".kit-toast");
    if (shown) shown.classList.add("sh-lost");
    lostWatch.observe(document.body, { childList: true });
  }
  /** The words in edits, as cells to paste. */
  function wordsOf(ops) {
    return ops.map(function (op) {
      return op.op !== "set" ? "" : (op.values || []).map(function (row) { return (row || []).map(function (v) { return tsvCell(rawText(v)); }).join("\t"); }).join("\n");
    }).filter(function (text) { return text.trim(); }).join("\n");
  }
  /** The words of {cell: value}, row by row. */
  function wordsAt(cells) {
    var rows = {};
    Object.keys(cells).forEach(function (k) { var p = parseKey(k); (rows[p.r] = rows[p.r] || []).push({ c: p.c, text: tsvCell(rawText(cells[k])) }); });
    return Object.keys(rows).map(function (r) { return rows[r].sort(function (a, b) { return a.c - b.c; }).map(function (x) { return x.text; }).join("\t"); }).join("\n");
  }
  function answered(sent, r) {
    var refused = {};  // by its reason: where, and the edits
    var failed = [];   // runs not made whole
    var stale = {};  // sheets to read again: 1 what changed, 2 all of it (this page shows what was refused)
    outbox = outbox.filter(function (e) { return sent.indexOf(e) < 0; });
    sent.forEach(function (e, i) {
      var a = r.batch[i], s = byId(e.sheet), left = Object.keys(a.left || {}), dropped = Object.keys(a.dropped || {});
      var why = !a.refused ? "" : a.code === "moved" ? T.whyMoved : a.code === "absent" && (!s || !(r.sheets || [s]).some(function (x) { return x.id === s.id; })) ? T.whyGone : a.refused;
      if (!a.refused) edits++;
      if (a.moves) ownMoves[e.sheet + " " + a.rev] = e;
      if (e.run) {
        if (!a.refused) e.run.made[e.part] = true;
        if (left.length) why = fill(T.whyTheirs, { c: cellNames(left) });
        else if (dropped.length) why = fill(T.whyMerged, { c: cellNames(dropped) });
        if (e.part === 1 && why === T.whyGone) why = "";  // the sheet they were taken from is gone: they are moved
        if (why && failed.indexOf(e.run) < 0) { e.run.why = why; failed.push(e.run); }
      } else {
        if (why) {
          dropSteps(function (x) { return x === e.step; });
          var group = refused[why] = refused[why] || { places: [], ops: [] };
          group.places.push(short40(e.ops[0].range || (s ? s.name : e.ops[0].op)));
          group.ops = group.ops.concat(e.ops);
        }
        if (left.length) tellLost(fill(T.leftOut, { c: cellNames(left) }), wordsAt(a.left));
        if (dropped.length) tellCovered(a.dropped);
      }
      if (why || left.length || dropped.length) notAll = true;
      if (!s) return;
      if (a.refused) stale[s.id] = 2;
      else if (!stale[s.id] && !e.struct && !left.length && !dropped.length && !a.repeat && a.rev === s.rev + 1) s.rev = a.rev;
      else stale[s.id] = stale[s.id] || 1;
    });
    failed.forEach(function (run) {
      outbox = outbox.filter(function (e) {
        if (e.run === run) stale[e.sheet] = 2;  // shown here, never sent
        return e.run !== run;
      });
      kit.toast(fill(T.notMoved, { why: run.why }), 0, "error");
    });
    Object.keys(refused).forEach(function (why) {
      var said = fill(T.notSaved, { c: cellNames(refused[why].places), why: why }), words = wordsOf(refused[why].ops);
      if (words) tellLost(said, words); else kit.toast(said, 0, "error");
    });
    return Promise.all(Object.keys(stale).filter(byId).map(function (id) {
      var s = byId(id), known = catchUp(s);
      return (stale[id] === 2 ? known.then(function () { return readSheet(s); }) : known).catch(function () {});  // deleted: the list below says so
    })).then(function () { return syncOverview(r.sheets); }).catch(function () {}).then(function () {
      failed.forEach(takeBack);
      sent.forEach(function (e, i) { if (e.done) e.done(r.batch[i]); });
    });
  }
  /** Fill a sheet from a read (full) result; the edits still waiting to be sent stay on top. */
  function loadRead(t, r) {
    if (r.cells) { t.cells = r.cells; }
    else {
      var cells = {}, o = (r.range && parseRange(r.range)) || { r1: 0, c1: 0 };
      (r.rows || []).forEach(function (row, i) {
        (row || []).forEach(function (v, j) { if (v !== null && v !== undefined && v !== "") cells[key(o.r1 + i, o.c1 + j)] = v; });
      });
      t.cells = cells;
    }
    if (r.name) t.name = r.name;
    if (typeof r.rev === "number") t.rev = r.rev;
    t.vals = r.values || r.vals || {};
    if (r.fmt) { t.fmt = bindLists(r.fmt, r.lists, null, r.list_colors); t._bd = undefined; }
    if (r.rules) { t.rules = r.rules; t._cf = null; }
    if (r.merges) t.merges = r.merges;
    if (r.look) t.look = r.look;
    t._pivots = null;
    if (r.cols) t.cols = r.cols;
    if (r.freeze) t.freeze = { rows: r.freeze.rows || 0, cols: r.freeze.cols || 0 };
    if (r.charts) t.charts = r.charts;
    t._used = null;
  }
  function heard(r) {
    if (typeof r.hermes_active === "boolean") setHermes(r.hermes_active, r.hermes_left, r.hermes_ago);
    if (typeof r.edits === "number") edits = r.edits;
  }
  /** Read a sheet whole, or (catchUp) what changed since this page's rev, and take it over. */
  function readSheet(s) { return readSince(s, null); }
  function catchUp(s) { return readSince(s, s.rev < 0 ? null : s.rev); }
  function readSince(s, since) {
    return inTime(hm.sheet.read(s.id, since)).then(function (r) {
      if (!r || r.ok === false) return null;
      heard(r);
      if (byId(s.id) === s && (since === null || r.rev !== s.rev)) take(s, r);
      return r;
    });
  }
  /** What the server has of a sheet, taken over: this page's undo steps, open editor and selection follow the rows and
   *  columns that moved, and the edits that still wait stay on top. */
  function take(s, r) {
    var moves = r.moves || [], whole = !!r.rows, theirs, keys;
    var mixed = moves.some(function (x) { return ownMoves[s.id + " " + x.rev]; }) && moves.some(function (x) { return !ownMoves[s.id + " " + x.rev]; });
    // shortcut: rows Hermes moved in the instant between this page's own and its answer: that sheet's steps go, until one is seen to matter
    if (mixed || r.since === "unavailable" && !r.moves) dropSteps(function (e) { return e.id === s.id || M.namesSheet(e, s.name); });
    moves.forEach(function (x) { x.moves.forEach(function (m) { follow(s, m, ownMoves[s.id + " " + x.rev]); }); });
    if (whole) {
      theirs = r.theirs || (r.since === "unavailable" ? diffKeys(s, r) : []);
      loadRead(s, r);
      refit(s);
    } else { keys = applyDelta(s, r); theirs = r.theirs || keys; if (r.look || r.freeze || moves.length) refit(s); }
    clock++;
    theirs.forEach(function (k) { s._theirs[k] = clock; });
    s._seen = clock;
    outbox.forEach(function (e) { if (e.sheet === s.id && !e.struct) e.here.forEach(function (op) { applyLocal(s, op); }); });
    if (ed && ed.sid === s.id && theirs.indexOf(key(ed.r, ed.c)) >= 0) ed.theirs = true;  // said when it is saved
    if (whole || s._renamed) invalidate(); else recount(s, keys);
    s._renamed = false;
    if (hiddenTabs !== hiddenNow()) { leaveHiddenTab(); drawTabs(); }
    var lit = s === S() ? theirs.slice(0, 300) : [];
    lit.forEach(function (k) { flashSet[k] = 1; });
    if (!preview) refresh();  // another sheet too: what is in view can show it (a formula, a pivot table)
    if (lit.length) flashCells(lit);
    scheduleVals();
  }
  function follow(s, m, own) {
    function nameOf(id) { var x = byId(id); return x ? x.name : ""; }
    if (own) {  // the steps made after it, before its answer came
      undoS.concat(redoS).forEach(function (e) {
        if (e.id !== s.id && own.known.indexOf(e) < 0) { e.fwd = M.followOther(e.fwd, m, s.name, nameOf(e.id)); e.inv = M.followOther(e.inv, m, s.name, nameOf(e.id)); }
      });
      dropSteps(function (e) { return e.id === s.id && own.known.indexOf(e) < 0 && !M.moveStep(e, m, s.name); });
    } else {
      undoS = M.moveSteps(undoS, s.id, m, s.name, "inv", nameOf); redoS = M.moveSteps(redoS, s.id, m, s.name, "fwd", nameOf);
    }
    outbox.forEach(function (e) {
      if (!e.struct) e.here = e.sheet === s.id ? M.moveOps(e.here, m, s.name) || [] : M.followOther(e.here, m, s.name, nameOf(e.sheet));
    });
    if (ed && ed.sid !== s.id && edSrc().value.charAt(0) === "=") {
      var typed = M.followOther([{ op: "set", values: [[edSrc().value]] }], m, s.name, nameOf(ed.sid))[0].values[0][0];
      if (typed !== edSrc().value) { edTa.value = typed; fxTa.value = typed; ed.point = null; refreshEdit(); }
    }
    var to = M.mover(m), moved = {};
    for (var k in s._theirs) { var p = parseKey(k), at = to(p.r, p.c); if (at) moved[key(at[0], at[1])] = s._theirs[k]; }
    s._theirs = moved;
    if (clip && clip.id === s.id) {
      var box2 = M.moveOps([{ op: "clear", range: rangeName(clip.R) }], m, s.name), R = box2 && box2.length === 1 ? parseRange(box2[0].range) : null;
      if (R && area(R) === area(clip.R)) clip.R = R; else clip = null;
    }
    if (s !== S() || own && !ed) return;
    if (ed && ed.sid === s.id && !moveEditor(s, m, to)) return;
    var a = to(sr, sc), b = to(er, ec);
    if (a && b) { sr = a[0]; sc = a[1]; er = b[0]; ec = b[1]; }
  }
  function moveEditor(s, m, to) {
    var at = to(ed.r, ed.c), text = edSrc().value;
    if (!at) { endEdit(); grid.focus(); tellLost(T.edGone, text); return false; }
    var moved = text.charAt(0) === "=" ? M.moveFormula(text, s.name, m, at[0] - ed.r) : text;
    ed.r = at[0]; ed.c = at[1]; ed.point = null;
    if (moved !== text) { edTa.value = moved; fxTa.value = moved; refreshEdit(); }
    return true;
  }
  /** The list of sheets as the server has it: deleted ones go, the order and names follow, new and changed ones are
   *  read (the promise). */
  function syncOverview(list) {
    if (!list || !list.length) return null;
    var curId = book[cur] && book[cur].id, was = JSON.stringify(book.map(function (s) { return [s.id, s.name]; })), behind = [];
    book = list.map(function (o) {
      var s = byId(o.id) || normSheet({ id: o.id, name: o.name, rev: -1 });
      s.name = o.name || s.name;
      if (typeof o.rev === "number" && o.rev !== s.rev && !waitingFor(s.id)) behind.push(s);
      return s;
    });
    var i = book.findIndex(function (s) { return s.id === curId; });
    cur = i >= 0 ? i : clamp(cur, 0, book.length - 1);
    if (JSON.stringify(book.map(function (s) { return [s.id, s.name]; })) !== was) {
      if (ed && !byId(ed.sid)) commitEdit(0, 0);
      invalidate(); drawTabs();
      if (i < 0) refresh();
    }
    return Promise.all(behind.map(catchUp));
  }

  // ------------------------------------------------------------------ undo / redo (the user's own edits, by inverse ops)
  var undoS = [], redoS = [];
  function oldRaw(s, r, c) { var v = s.cells[key(r, c)]; return v === undefined || v === null ? "" : v; }
  function oldMatrix(s, R) {
    if (area(R) > MAXR * MAXC) return null;
    var rows = [];
    for (var r = R.r1; r <= R.r2; r++) { var row = []; for (var c = R.c1; c <= R.c2; c++) row.push(oldRaw(s, r, c)); rows.push(row); }
    return rows;
  }
  function fmtOp(R, patch) { var o = { op: "format", range: rangeName(R) }; for (var k in patch) o[k] = patch[k]; return o; }
  /** [{r1, c1, r2, c2, sig}]: the cells {row: [columns]} in blocks of one sig(r, c) (null: none). */
  function blocksOf(rows, sig) {
    var out = [], above = {};
    Object.keys(rows).map(Number).sort(function (a, b) { return a - b; }).forEach(function (r) {
      var cs = rows[r].sort(function (a, b) { return a - b; });
      for (var i = 0, j; i < cs.length; i = j) {
        var x = sig(r, cs[i]);
        for (j = i + 1; j < cs.length && cs[j] === cs[j - 1] + 1 && sig(r, cs[j]) === x; j++);
        if (x === null) continue;
        var id = cs[i] + ":" + cs[j - 1], up = above[id];
        if (up && up.r2 === r - 1 && up.sig === x) up.r2 = r;
        else out.push(above[id] = { r1: r, c1: cs[i], r2: r, c2: cs[j - 1], sig: x });
      }
    });
    return out;
  }
  /** Format ops for the cells of fmt inside R, of the given format keys. */
  function fmtOps(fmt, R, keys) {
    var rows = {};
    Object.keys(fmt).forEach(function (k) { var p = parseKey(k); if (p && inR(R, p.r, p.c)) (rows[p.r] = rows[p.r] || []).push(p.c); });
    return blocksOf(rows, function (r, c) {
      var f = fmt[key(r, c)], o = {}, any = false;
      keys.forEach(function (x) { if (f[x] != null && f[x] !== false) { o[x] = f[x]; any = true; } });
      return any ? JSON.stringify(o) : null;
    }).map(function (b) { return fmtOp(b, JSON.parse(b.sig)); });
  }
  /** Ops that bring back the given format keys over R as they are now (null when too many to keep). */
  function invFmt(s, R, keys) {
    var none = {};
    keys.forEach(function (x) { none[x] = null; });
    var ops = [fmtOp(R, none)].concat(fmtOps(s.fmt, R, keys));
    return ops.length > MAX_OPS - 10 ? null : ops;
  }
  /** Recompute what follows from the cells `keys` (null: everything). */
  function recount(s, keys) {
    if (!keys || !wb || !wb.invalidateCells) return invalidate();
    touched = null; cfGen++;
    try { wb.invalidateCells(s.name, keys); } catch (e) { invalidate(); }
  }
  function changed(s) {
    var t = touched === null ? { s: s, keys: [] } : touched;  // formats and widths change no value
    recount(s, t && t.s === s ? t.keys : null);
    if (s === S()) refresh();
    scheduleVals(); sendView();
  }
  function dropSteps(gone) {
    var stays = function (e) { return !gone(e); };
    undoS = undoS.filter(stays); redoS = redoS.filter(stays);
  }
  function keepStep(e) {
    e.at = clock;
    undoS.push(e); if (undoS.length > 100) undoS.shift();
    redoS = [];
  }
  /** One edit of the user: applied here, queued for the server, kept for undo (inv null: cannot be undone). */
  function doEdit(s, fwd, inv, pair, run) {
    if (ro() || !fwd.length) return;
    fwd = withoutCovered(s, fwd);
    var stop = guard.stops(s, fwd), more = inv && tables.grown(s, fwd);
    if (stop) return guard.tell(s, stop);
    if (more) { fwd = fwd.concat([more[0]]); inv = inv.concat([more[1]]); }
    if (trial) return !!trial.push({ s: s, ops: fwd });
    var step = inv ? { id: s.id, fwd: fwd, inv: inv, pair: pair } : null;
    fwd.forEach(function (op) { applyLocal(s, op); });
    queue(s, fwd, step, false, run, run && run.steps.push(step) - 1);
    if (step) keepStep(step); else { redoS = []; if (inv === null) kit.toast(T.notUndoable); }
    changed(s);
    return true;
  }
  /** What of a step's ops is still the person's to change (M.mine), when others changed the sheet since the step. */
  function mineOf(e, side, s) {
    if (s._seen <= e.at) return { ops: e[side], kept: [] };
    var left = {}, k;
    for (k in s.cells) left[k] = s.cells[k];
    for (k in s._theirs) if (s._theirs[k] > e.at) left[k] = {};  // equal to nothing: not as the step left it
    return M.mine(e[side], e[side === "inv" ? "fwd" : "inv"], left, s);
  }
  /** Cells moved: parts [{s, fwd, inv}], the one that writes them first. Both are made, as one undo step, or none. */
  function moveCells(parts) {
    for (var i = 0; i < parts.length; i++) {
      var stop = guard.stops(parts[i].s, parts[i].fwd);
      if (stop) { guard.tell(parts[i].s, stop); return false; }
    }
    var pair = { cells: parts.length > 1 }, run = { steps: [], side: "fwd", made: {} }, whole = parts.every(function (p) { return p.inv; });
    parts.forEach(function (p) { doEdit(p.s, p.fwd, whole ? p.inv : null, pair, run); });  // half an undo would lose them
    return true;
  }
  /** A move that was not made whole: what was made of it goes back, but for what someone else changed. */
  function takeBack(run) {
    var steps = run.steps, stack = run.side === "fwd" ? undoS : redoS, back = run.side === "fwd" ? "inv" : "fwd";
    // shortcut: a move too large to undo, or undone meanwhile, is not taken back: the cells may then be in both places, never in none
    if (!steps.every(function (e) { return e && stack.indexOf(e) >= 0; })) return;
    dropSteps(function (e) { return steps.indexOf(e) >= 0; });
    steps.forEach(function (e, part) {
      var s = byId(e.id), ops = s && run.made[part] ? mineOf(e, back, s).ops : [];
      if (!ops.length) return;
      ops.forEach(function (op) { applyLocal(s, op); });
      queue(s, ops, null); changed(s);
    });
    notAll = true;
  }
  /** replay() of cells moved between two sheets: the step on top writes them, the one under it takes them away. */
  function replayMove(from, to, side) {
    var first = from.pop(), second = from.length && from[from.length - 1].pair === first.pair ? from.pop() : null, why = "";
    var parts = [first, second].filter(function (e) { return e && byId(e.id); });
    if (!second) why = T.whyMoved;
    else if (parts[0] !== first) why = T.whyGone;
    else parts.forEach(function (e) {
      var kept = mineOf(e, side, byId(e.id)).kept;
      if (kept.length) why = fill(T.leftAsIs, { c: cellNames(kept) }) + ".";
    });
    if (why) return kit.toast(fill(T.notMoved, { why: why }), 0, "error");
    var run = { steps: [first, second], side: side, made: {} };
    switchTo(book.indexOf(byId(first.id)));
    [first, second].forEach(function (e, part) {
      var s = byId(e.id);
      to.push(e); e.at = clock;
      if (!s) return;
      e[side].forEach(function (op) { applyLocal(s, op); });
      queue(s, e[side], e, false, run, part); changed(s);
    });
  }
  /** Take the newest step of `from` back (side "inv") or make it again ("fwd"). What someone else changed since the
   *  step stays, and is named. Steps with one `pair` go together. */
  /** stay: a step of the same pair was seen already, the sheet in view stays. */
  function replay(from, to, side, stay) {
    if (ro()) return;
    if (ed) cancelEdit();
    if (structWaits()) { afterStruct.push(side === "inv" ? undo : redo); return; }
    var last = from[from.length - 1], held = last && byId(last.id), stop = held && guard.stops(held, last[side]);
    if (stop) return guard.tell(held, stop);
    if (last && last.pair && last.pair.cells) {
      var under = from[from.length - 2], other = under && under.pair === last.pair && byId(under.id);
      stop = other && guard.stops(other, under[side]);
      return stop ? guard.tell(other, stop) : replayMove(from, to, side);
    }
    var e = from.pop();
    if (!e) return;
    var back = e[side][0].op === "restore_sheet", s = byId(e.id), ops = e[side];
    function rest() { if (e.pair && from.length && from[from.length - 1].pair === e.pair) replay(from, to, side, true); }
    if (!s && !back) return replay(from, to, side, stay);  // its sheet is gone
    if (e.pair && !stay) for (var i = from.length - 1; i >= 0 && from[i].pair === e.pair; i--) stay = stay || from[i].id === book[cur].id;
    if (s) {
      var mine = mineOf(e, side, s);
      if (mine.kept.length) kit.toast(fill(T.leftAsIs, { c: cellNames(mine.kept.map(function (x) { return T["kept_" + x] || x; })) }));
      ops = mine.ops;
      if (!ops.length) return rest();
    }
    to.push(e); e.at = clock;
    if (s && s !== book[cur] && !stay) switchTo(book.indexOf(s));
    if (e.st) sendStruct(s || book[0], e, ops).then(function () { var i = book.indexOf(byId(e.id)); if (back && i >= 0) switchTo(i); });
    else { ops.forEach(function (op) { applyLocal(s, op); }); queue(s, ops, e); changed(s); }
    rest();
  }
  function undo() { replay(undoS, redoS, "inv"); }
  function redo() { replay(redoS, undoS, "fwd"); }
  function growTo(r, c) {
    if (r >= MAXR || c >= MAXC) { kit.toast(T.limit); return false; }
    if (r >= nRows || c >= nCols) { nRows = clamp(Math.max(nRows, r + 20), 1, MAXR); nCols = clamp(Math.max(nCols, c + 4), 1, MAXC); }
    return true;
  }
  /** Write a block of values from (r, c); fmtPatch (optional) formats it too. */
  function setBlock(s, r, c, rows, fmtPatch) {
    var w = 0, out = 0, long = [];
    rows = rows.map(function (row, i) {
      row = row.map(function (v, j) {
        if (v === null || v === undefined) return null;
        if (r + i >= MAXR || c + j >= MAXC) { if (v !== "") out++; return null; }
        if (typeof v === "string" && v.length > MAX_TEXT) { long.push(key(r + i, c + j)); return null; }
        return v;
      }).slice(0, MAXC - c);
      w = Math.max(w, row.length);
      return row;
    }).slice(0, MAXR - r);
    if (out || long.length) kit.toast((out ? fill(T.noFit, { n: out }) + (long.length ? ". " : "") : "") + (long.length ? fill(T.longOut, { c: cellNames(long) }) : ""), 0, "error");
    if (!rows.length || !w) return;
    growTo(r + rows.length - 1, c + w - 1);
    var inv = [{ op: "set", range: key(r, c), values: rows.map(function (row, i) { return row.map(function (v, j) { return v === null ? null : oldRaw(s, r + i, c + j); }); }) }];
    var fwd = [{ op: "set", range: key(r, c), values: rows }];
    if (fmtPatch) {
      var R = { r1: r, c1: c, r2: r + rows.length - 1, c2: c + w - 1 }, fi = invFmt(s, R, Object.keys(fmtPatch));
      fwd.push(fmtOp(R, fmtPatch));
      inv = fi ? inv.concat(fi) : null;
    }
    return doEdit(s, fwd, inv);
  }

  // ------------------------------------------------------------------ clipboard: TSV + HTML out, internal paste keeps formulas and formats
  var clip = null, pasteValuesNext = false;
  function tsvCell(t) { return /[\t\n\r"]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; }
  /** The rows of R a copy takes: the shown ones, in the order shown. */
  function copyRows(s, R) {
    var rows = [], r;
    if (s === S() && sortedMany()) { var P = selPlaces(); return vis.slice(P[0], P[1] + 1); }
    for (r = R.r1; r <= R.r2; r++) if (!hid(s, r)) rows.push(r);
    return rows;
  }
  function tsvOf(s, R, rows) {
    var lines = [];
    (rows || copyRows(s, R)).forEach(function (r) {
      var row = [];
      for (var c = R.c1; c <= R.c2; c++) { var k = key(r, c); row.push(tsvCell(display(s, k, valueOf(s, k)))); }
      lines.push(row.join("\t"));
    });
    return lines.join("\n");
  }
  function htmlOf(s, R) {
    var out = "<table>";
    copyRows(s, R).forEach(function (r) {
      out += "<tr>";
      for (var c = R.c1; c <= R.c2; c++) {
        var k = key(r, c), f = s.fmt[k] || {}, st2 = "";
        if (f.bold) st2 += "font-weight:bold;"; if (f.italic) st2 += "font-style:italic;"; if (f.underline || f.strike) st2 += "text-decoration:" + (f.underline ? "underline " : "") + (f.strike ? "line-through" : "") + ";";
        if (f.bg) st2 += "background:" + f.bg + ";"; if (f.fg) st2 += "color:" + f.fg + ";"; if (f.align) st2 += "text-align:" + f.align + ";";
        out += "<td" + (st2 ? ' style="' + st2 + '"' : "") + ">" + kit.esc(display(s, k, valueOf(s, k))) + "</td>";
      }
      out += "</tr>";
    });
    return out + "</table>";
  }
  function normText(t) { return String(t || "").replace(/\r\n?/g, "\n").replace(/\n+$/, ""); }
  function onCopy(e, cut) {
    if (document.activeElement !== grid || ed) return;
    var s = S(), R = selUsed();
    if (area(R) > 500000) { e.preventDefault(); return kit.toast(T.copyBig, 0, "error"); }
    var text = tsvOf(s, R);
    e.clipboardData.setData("text/plain", text);
    e.clipboardData.setData("text/html", htmlOf(s, R));
    e.preventDefault();
    var raw = [], fm = [], vals = [], rws = [];  // vals: what the cells compute, for Paste values only
    copyRows(s, R).forEach(function (r) {  // the rows a filter hides are not copied
      var a = [], b = [], vs = [];
      for (var c = R.c1; c <= R.c2; c++) {
        var k = key(r, c), v = valueOf(s, k);
        a.push(oldRaw(s, r, c)); b.push(s.fmt[k] ? JSON.parse(JSON.stringify(s.fmt[k])) : null); vs.push(isErr(v) ? v.error : v == null ? "" : v);
      }
      raw.push(a); fm.push(b); vals.push(vs); rws.push(r);
    });
    if (!raw.length) return;
    // rows: where each copied row came from, when hidden rows were left out (then a cut is a copy: it would empty those too)
    var gaps = rws.length < R.r2 - R.r1 + 1 || sortedMany();
    clip = { id: s.id, R: R, raw: raw, fmt: fm, vals: vals, rows: gaps ? rws : null, text: normText(text), cut: !!cut && !ro() && !gaps };
    drawOverlay();
  }
  function parseTsv(t) {
    t = normText(t);
    var rows = [], row = [], cell = "", q = false;
    for (var i = 0; i < t.length; i++) {
      var ch = t.charAt(i);
      if (q) { if (ch === '"') { if (t.charAt(i + 1) === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
      else if (ch === '"' && cell === "") q = true;
      else if (ch === "\t") { row.push(cell); cell = ""; }
      else if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
      else cell += ch;
    }
    row.push(cell); rows.push(row);
    return rows;
  }
  function parseHtmlTable(html) {
    try {
      var d = new DOMParser().parseFromString(html, "text/html"), t = d.querySelector("table");
      if (!t) return null;
      return [].map.call(t.querySelectorAll("tr"), function (tr) {
        return [].map.call(tr.querySelectorAll("td,th"), function (td) { return (td.innerText || td.textContent || "").replace(/\u00a0/g, " ").trim(); });
      });
    } catch (e) { return null; }
  }
  function onPaste(e) {
    var valuesOnly = pasteValuesNext;
    pasteValuesNext = false;
    if (document.activeElement !== grid || ed || ro()) return;
    var cd = e.clipboardData, text = cd.getData("text/plain") || "", html = cd.getData("text/html") || "";
    e.preventDefault();
    if (clip && normText(text) === clip.text) return valuesOnly ? pasteValues(clip.vals) : pasteInternal();
    var rows = /<table/i.test(html) ? parseHtmlTable(html) : null;
    if (!rows || !rows.length) rows = parseTsv(text);
    pasteTexts(rows);
  }
  function pasteTexts(rows) {
    var s = S(), R = selR();
    pasteValues(rows.map(function (row, i) { return row.map(function (t, j) { return parseAt(s, R.r1 + i, R.c1 + j, t).value; }); }));
  }
  // The cell menu's Paste and Paste values only: the clipboard as the browser lets the page read it (else Ctrl+V is the way).
  function pasteFromMenu(valuesOnly) {
    grid.focus();
    if (!(navigator.clipboard && navigator.clipboard.readText)) return kit.toast(T.pasteHint);
    navigator.clipboard.readText().then(function (t) {
      if (clip && normText(t) === clip.text) return valuesOnly ? pasteValues(clip.vals) : pasteInternal();
      pasteTexts(parseTsv(t));
    }, function () { kit.toast(T.pasteHint); });
  }
  /** Takes out of rows, pasted at (r, c), what would lie under a merged cell (it holds only its top-left cell's value): {cell: value}. */
  function takeCovered(s, r, c, rows) {
    var out = {};
    mgBoxes(s).forEach(function (m) {
      for (var i = Math.max(m.r1 - r, 0); i <= m.r2 - r && i < rows.length; i++)
        for (var j = Math.max(m.c1 - c, 0); j <= m.c2 - c && j < rows[i].length; j++) {
          var v = rows[i][j];
          if (r + i === m.r1 && c + j === m.c1 || v === null || v === undefined || v === "") continue;
          out[key(r + i, c + j)] = v; rows[i][j] = null;
        }
    });
    return out;
  }
  /** Edits without the values that would lie under a merged cell: the server would name them as left out. */
  function withoutCovered(s, ops) {
    if (!mgBoxes(s).length || ops.some(function (op) { return op.op === "merge" || op.op === "unmerge"; })) return ops;
    return ops.map(function (op) {
      var at = op.op === "set" && parseKey(String(op.range).split(":")[0]);
      if (!at) return op;
      var rows = op.values.map(function (row) { return (row || []).slice(); });
      takeCovered(s, at.r, at.c, rows);
      return { op: "set", range: op.range, values: rows };
    });
  }
  function tellCovered(cells) {
    var names = Object.keys(cells);
    if (names.length) tellLost(fill(T.inMerged, { c: cellNames(names) }), wordsAt(cells));
  }
  function pasteValues(rows) {
    var s = S(), R = selR();
    if (s._order && rows.length > 1) return kit.toast(T.whileSorted);
    if (!oneBlock()) return;
    var covers = {};
    if (rows.length === 1 && rows[0].length === 1 && multi() && selMode === "cells") {
      var v = rows[0][0], out = [];
      for (var r = R.r1; r <= R.r2; r++) { var row = []; for (var c = R.c1; c <= R.c2; c++) row.push(isFormula(v) ? shift(v, r - R.r1, c - R.c1) : v); out.push(row); }
      rows = out;
    } else {
      rows = rows.map(function (cells) { return cells.slice(); });  // the clip's own stay whole
      covers = takeCovered(s, R.r1, R.c1, rows);
    }
    if (setBlock(s, R.r1, R.c1, rows)) tellCovered(covers);
    var w = rows.reduce(function (m, x) { return Math.max(m, x.length); }, 1);
    sr = R.r1; sc = R.c1; selMode = "cells"; select(Math.min(MAXR - 1, R.r1 + rows.length - 1), Math.min(MAXC - 1, R.c1 + w - 1), true);
  }
  function pasteInternal() {
    var s = S(), src = byId(clip.id), R = selR(), cR = clip.R, h0 = clip.raw.length, w0 = cR.c2 - cR.c1 + 1, th = h0, tw = w0;
    if (!oneBlock()) return;
    if (s._order && h0 > 1) return kit.toast(T.whileSorted);
    if (multi() && selMode === "cells" && (R.r2 - R.r1 + 1) % h0 === 0 && (R.c2 - R.c1 + 1) % w0 === 0) { th = R.r2 - R.r1 + 1; tw = R.c2 - R.c1 + 1; }
    var r0 = R.r1, c0 = R.c1;
    if (!growTo(r0 + th - 1, c0 + tw - 1)) return;
    var D = { r1: r0, c1: c0, r2: r0 + th - 1, c2: c0 + tw - 1 }, vals = [], fmt = {}, cut = clip.cut && src ? clip : null;
    // a cut takes the cells as they are now: they may have changed since
    var raw = cut ? oldMatrix(src, cR) : clip.raw;
    for (var i = 0; i < th; i++) {
      var row = [];
      for (var j = 0; j < tw; j++) {
        var v = raw[i % h0][j % w0], f = cut ? src.fmt[key(cR.r1 + i % h0, cR.c1 + j % w0)] : clip.fmt[i % h0][j % w0];
        if (isFormula(v) && !cut) v = shift(v, r0 + i - (clip.rows ? clip.rows[i % h0] : cR.r1 + i % h0), c0 + j - (cR.c1 + j % w0));
        row.push(v);
        if (f) fmt[key(r0 + i, c0 + j)] = f;
      }
      vals.push(row);
    }
    var covers = h0 * w0 > 1 ? takeCovered(s, r0, c0, vals) : {}, inTheWay = Object.keys(covers);  // one value over a whole selection: nothing is lost
    if (cut && inTheWay.length) return kit.toast(fill(T.notMoved, { why: fill(T.whyMerged, { c: cellNames(inTheWay) }) }), 0, "error");
    var fwd = [{ op: "set", range: key(r0, c0), values: vals }, fmtOp(D, noFmt())].concat(fmtOps(fmt, D, FMT_KEYS));
    var dFmt = invFmt(s, D, FMT_KEYS), inv = dFmt && [{ op: "set", range: key(r0, c0), values: oldMatrix(s, D) }].concat(dFmt);
    if (cut) {
      var gone = [{ op: "clear", range: rangeName(cR) }, fmtOp(cR, noFmt())], sFmt = invFmt(src, cR, FMT_KEYS);
      var back = sFmt && [{ op: "set", range: key(cR.r1, cR.c1), values: raw }].concat(sFmt);
      if (!moveCells(src === s ? [{ s: s, fwd: gone.concat(fwd), inv: inv && back && inv.concat(back) }] : [{ s: s, fwd: fwd, inv: inv }, { s: src, fwd: gone, inv: back }])) return;
      clip = null;
    } else if (doEdit(s, fwd, inv)) tellCovered(covers);
    sr = r0; sc = c0; selMode = "cells"; select(D.r2, D.c2, true);
  }
  if (!C.thumb) {
    document.addEventListener("copy", function (e) { onCopy(e, false); });
    document.addEventListener("cut", function (e) { onCopy(e, true); });
    document.addEventListener("paste", onPaste);
    document.addEventListener("keydown", onPageKey);
  }
  // Undo, Redo and Find anywhere in the page, not only on the grid (which handles its own): the host's title menu
  // sends them as their key press where the focus is. In a text field the person's own press stays the field's
  // (its undo, the browser's find); the host's press undoes there as the field would.
  function onPageKey(e) {
    if (e.defaultPrevented || e.target === grid || !(e.ctrlKey || e.metaKey) || e.altKey) return;
    var lk = e.key.toLowerCase(), cmd = lk === "z" ? (e.shiftKey ? "redo" : "undo") : lk === "y" ? "redo" : lk === "f" && !e.shiftKey ? "find" : null;
    if (!cmd) return;
    var t = e.target, inField = !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
    if (inField && e.isTrusted) return;
    e.preventDefault();
    if (cmd === "find") { commitIfEditing(); return finder.open(); }
    if (inField) return document.execCommand(cmd);
    if (cmd === "undo") undo(); else redo();
  }

  // ------------------------------------------------------------------ fill handle (series for numbers and dates, formulas shifted)
  function fillMove(p) {
    var R = selR(), dr = p.r > R.r2 ? p.r - R.r2 : p.r < R.r1 ? p.r - R.r1 : 0, dc = p.c > R.c2 ? p.c - R.c2 : p.c < R.c1 ? p.c - R.c1 : 0;
    if (p.r < 0 || p.c < 0 || !dr && !dc) fillPrev = null;
    else if (Math.abs(dr) >= Math.abs(dc)) fillPrev = { r1: Math.min(R.r1, p.r), r2: Math.max(R.r2, p.r), c1: R.c1, c2: R.c2 };
    else fillPrev = { r1: R.r1, r2: R.r2, c1: Math.min(R.c1, p.c), c2: Math.max(R.c2, p.c) };
    drawOverlay();
  }
  function fillEnd() { var Tg = fillPrev; fillPrev = null; if (!Tg) return drawOverlay(); doFill(selR(), Tg, false); }
  function addDays(iso, n) { var d = new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10) + Math.round(n))); return d.toISOString().slice(0, 10); }
  function dayNo(iso) { return Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 864e5; }
  // The value at offset t (from the first source cell) of a run of source values along the fill.
  function seriesAt(src, t, copyOnly, shiftFn) {
    var n = src.length, j = ((t % n) + n) % n, k = Math.floor(t / n), v = src[j];
    if (!copyOnly) {
      if (n >= 2 && src.every(function (x) { return typeof x === "number"; })) { var step = (src[n - 1] - src[0]) / (n - 1); return Math.round((src[0] + step * t) * 1e10) / 1e10; }
      if (src.every(function (x) { return typeof x === "string" && /^\d{4}-\d\d-\d\d$/.test(x); })) {
        var ds = n >= 2 ? (dayNo(src[n - 1]) - dayNo(src[0])) / (n - 1) : 1;
        return addDays(src[0], ds * t);
      }
    }
    if (isFormula(v)) return shiftFn(v, t - j);
    if (!copyOnly && typeof v === "string" && !isDate(v)) {
      var m = /^(.*?)(\d+)$/.exec(v);
      if (m) { var num = parseInt(m[2], 10) + k * n, sN = String(Math.max(0, num)); if (m[2].charAt(0) === "0") while (sN.length < m[2].length) sN = "0" + sN; return m[1] + sN; }
    }
    return v === undefined ? "" : v;
  }
  function doFill(R, Tg, copyOnly) {
    if (ro() || !oneBlock()) return;
    var s = S(), vert = Tg.c1 === R.c1 && Tg.c2 === R.c2, rows = [], filled = [], fmt = {};
    if (!growTo(Tg.r2, Tg.c2)) return;
    for (var r = Tg.r1; r <= Tg.r2; r++) {
      var row = [];
      for (var c = Tg.c1; c <= Tg.c2; c++) {
        if (inR(R, r, c) || hid(s, r)) { row.push(null); continue; }  // the rows a filter hides stay as they are
        var src = [], t, fsrc;
        if (vert) { for (var a = R.r1; a <= R.r2; a++) src.push(oldRaw(s, a, c)); t = r - R.r1; fsrc = s.fmt[key(R.r1 + (((t % src.length) + src.length) % src.length), c)]; }
        else { for (var b = R.c1; b <= R.c2; b++) src.push(oldRaw(s, r, b)); t = c - R.c1; fsrc = s.fmt[key(r, R.c1 + (((t % src.length) + src.length) % src.length))]; }
        row.push(seriesAt(src, t, copyOnly, function (fx, d) { return vert ? shift(fx, d, 0) : shift(fx, 0, d); }));
        filled.push([r, c]);
        if (fsrc) fmt[key(r, c)] = fsrc;
      }
      rows.push(row);
    }
    var byRow = {}, fops = [];
    if (filled.some(function (p) { return fmt[key(p[0], p[1])] || s.fmt[key(p[0], p[1])]; })) {
      filled.forEach(function (p) { (byRow[p[0]] = byRow[p[0]] || []).push(p[1]); });
      fops = blocksOf(byRow, function () { return ""; }).map(function (b) { return fmtOp(b, noFmt()); }).concat(fmtOps(fmt, Tg, FMT_KEYS));
    }
    var fi = fops.length ? invFmt(s, Tg, FMT_KEYS) : [];
    var inv = fi ? [{ op: "set", range: key(Tg.r1, Tg.c1), values: rows.map(function (row, i) { return row.map(function (v, j) { return v === null ? null : oldRaw(s, Tg.r1 + i, Tg.c1 + j); }); }) }].concat(fi) : null;
    doEdit(s, [{ op: "set", range: key(Tg.r1, Tg.c1), values: rows }].concat(fops), inv);
    sr = R.r1; sc = R.c1; er = Tg.r1 < R.r1 ? Tg.r1 : Tg.r2; ec = Tg.c1 < R.c1 ? Tg.c1 : Tg.c2;
    if (Tg.r1 < R.r1 || Tg.c1 < R.c1) { sr = Tg.r1 < R.r1 ? R.r2 : R.r1; sc = Tg.c1 < R.c1 ? R.c2 : R.c1; }
    selMode = "cells"; afterSel();
  }
  function fillDownRight(down) {
    var R = selR();
    if (!multi()) return;
    doFill(down ? { r1: R.r1, r2: R.r1, c1: R.c1, c2: R.c2 } : { r1: R.r1, r2: R.r2, c1: R.c1, c2: R.c1 }, R, true);
  }

  // ------------------------------------------------------------------ formatting and clearing
  function commitIfEditing() { if (ed) commitEdit(0, 0); }
  /** more: [ops, their inverse] of the same step (rows that grow with the text). */
  function fmtSel(patch, more) {
    commitIfEditing();
    if (ro()) return;
    var s = S(), R = selR(), keys = Object.keys(patch), fwd = [], inv = [];
    more = more || [[], []];
    if (!sortedMany()) { inv = invFmt(s, R, keys); return doEdit(s, [fmtOp(R, patch)].concat(more[0]), inv && inv.concat(more[1])); }
    selRuns().forEach(function (x) {
      var part = { r1: x[0], c1: R.c1, r2: x[1], c2: R.c2 }, back = invFmt(s, part, keys);
      fwd.push(fmtOp(part, patch));
      inv = inv && back && inv.concat(back);
    });
    doEdit(s, fwd.concat(more[0]), inv && inv.concat(more[1]));
  }
  /** patch over the selection, and its rows made as high as their wrapped or larger text needs. */
  function fmtGrown(patch) {
    var s = S(), R = selUsed(), heights = {}, fam = family(), was = s.look.heights || {}, any = false;
    // shortcut: the first 200 rows selected; a longer column is grown by hand, until row heights are measured on the server too
    copyRows(s, { r1: R.r1, c1: 0, r2: Math.min(R.r2, R.r1 + 199), c2: 0 }).slice(0, 200).forEach(function (r) {
      var need = 28, c, u = used(s);
      for (c = 0; c <= u.c; c++) {
        var k = key(r, c), f = Object.assign({}, s.fmt[k], c >= R.c1 && c <= R.c2 ? patch : null), t = display(s, k, valueOf(s, k)), size = f.size || 10, wide = Math.max(20, cw(s, c) / ZM - 12);
        if (!t || mergeAt(s, r, c)) continue;
        var lines = f.wrap ? String(t).split("\n").reduce(function (n, line) { return n + Math.max(1, Math.ceil(textW(line, f.bold, fam) * size / 10 / wide)); }, 0) : 1;
        need = Math.max(need, Math.min(400, Math.ceil(lines * size * 1.3 * 1.2 + 10)));
      }
      var px = need > 28 ? need : null;
      if ((was[r + 1] || null) !== px) { heights[r + 1] = px; any = true; }
    });
    var ops = any ? lookOps(s, { heights: heights }) : null;
    fmtSel(patch, ops && [[ops[0]], [ops[1]]]);
  }
  function setWrap(how) { fmtGrown({ wrap: how === "wrap" ? true : null, clip: how === "clip" ? true : null }); }
  function setHeights(px) {
    var s = S(), heights = {}, rows = copyRows(s, selUsed());
    rows.slice(0, 1000).forEach(function (r) { heights[r + 1] = px; });
    setLook({ heights: heights });
  }
  function curFmt() { return S().fmt[key(sr, sc)] || {}; }
  function toggleFmt(k) { var o = {}; o[k] = curFmt()[k] ? null : true; fmtSel(o); }
  function clearSel() {
    commitIfEditing();
    if (ro()) return;
    var s = S(), R = selR(), U = selUsed(), old = oldMatrix(s, U);
    if (!Object.keys(s.cells).some(function (k) { var p = parseKey(k); return p && inR(R, p.r, p.c) && !hid(s, p.r); })) return;
    if (!s._hid && !sortedMany()) return doEdit(s, [{ op: "clear", range: rangeName(R) }], old ? [{ op: "set", range: key(U.r1, U.c1), values: old }] : null);
    // under a filter or a sort: the rows selected and shown only, run by run
    var fwd = [], inv = [];
    selRuns().forEach(function (x) {
      var P = { r1: x[0], c1: U.c1, r2: x[1], c2: U.c2 }, was = oldMatrix(s, P);
      fwd.push({ op: "clear", range: rangeName({ r1: x[0], c1: R.c1, r2: x[1], c2: R.c2 }) });
      if (was && inv) inv.push({ op: "set", range: key(P.r1, P.c1), values: was }); else inv = null;
    });
    doEdit(s, fwd, inv);
  }
  function clearFormats() { fmtSel(noFmt()); }

  // Decimals: the selection's number format, from the active cell's.
  function stepDecimals(d) {
    var s = S(), k = key(sr, sc), cur0 = curFmt().num || null, m = /[.,](\d+)\D*$/.exec(display(s, k, valueOf(s, k)));
    var f = PURE.decimals(cur0, d, cur0 ? 0 : m ? m[1].length : 0);
    if (f && f !== cur0) fmtSel({ num: f });
  }
  function two(n) { return ("0" + n).slice(-2); }
  function today() { var d = new Date(); return d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate()); }
  // A date (iso) or a time into the active cell, its format over the selection (one step to undo).
  function putDate(text, num) {
    commitIfEditing();
    if (ro() || !oneBlock()) return;
    var s = S(), R = selBox(), k = key(sr, sc), fi = invFmt(s, R, ["num"]), inv = [{ op: "set", range: k, values: [[oldRaw(s, sr, sc)]] }];
    doEdit(s, [{ op: "set", range: k, values: [[text]] }, fmtOp(R, { num: num || DATE_FMT })], fi ? inv.concat(fi) : null);
  }
  function insertDate() { putDate(today()); }
  function insertNow() { var d = new Date(); putDate((d.getHours() * 60 + d.getMinutes()) / 1440, "h:mm"); }

  // ------------------------------------------------------------------ dropdown and checkbox cells
  function isDd(s, r, c) { var f = s.fmt[key(r, c)]; return !!(f && f.options); }
  // A cell a click or Space ticks: in a checkbox range, holding true, false or nothing (not a formula).
  function checkable(s, r, c) {
    var k = key(r, c), f = s.fmt[k], raw = s.cells[k];
    return !!(f && f.check) && (raw === undefined || raw === null || raw === "" || typeof raw === "boolean");
  }
  // Every checkbox of R takes the opposite of the active cell's state (an empty one becomes true first).
  function toggleChecks(R) {
    if (ro()) return;
    var s = S(), to = s.cells[key(sr, sc)] !== true, rows = [], last = -1;
    R = { r1: R.r1, c1: R.c1, r2: Math.min(R.r2, used(s).r + 200, MAXR - 1), c2: Math.min(R.c2, MAXC - 1) };
    for (var r = R.r1; r <= R.r2; r++) {
      var row = [];
      for (var c = R.c1; c <= R.c2; c++) {
        var ok = checkable(s, r, c) && !hid(s, r) && s.cells[key(r, c)] !== to;
        row.push(ok ? to : null);
        if (ok) last = r;
      }
      rows.push(row);
    }
    if (last >= 0) setBlock(s, R.r1, R.c1, rows.slice(0, last - R.r1 + 1));
  }
  function openDd(r, c) {
    var s = S(), k = key(r, c), f = s.fmt[k];
    if (!f || !f.options || ro()) return;
    commitIfEditing();
    var opts = f.options, v = valueOf(s, k), now = optIdx(opts, v, display(s, k, v)), on = Math.max(0, now);
    var list = h("div", { "class": "sh-pop sh-ddl kit-surface", role: "listbox", tabindex: "-1", "aria-label": T.dropdown });
    opts.forEach(function (o, i) {
      list.appendChild(h("div", { role: "option", "data-i": i, "aria-selected": i === now ? "true" : "false" }, [h("span", { "class": "sh-pl " + pillCls(f, i), text: o }),
        h("button", { type: "button", "class": "sh-ddm", "data-m": i, title: T.ddOpt, "aria-label": T.ddOpt + ": " + o, tabindex: "-1", text: "⋯" })]));
    });
    list.appendChild(h("div", { "class": "sh-ddsep" }));
    list.appendChild(h("div", { role: "option", "data-i": opts.length, text: T.ddNone }));
    list.appendChild(h("div", { role: "option", "data-i": opts.length + 1, text: T.ddEdit }));
    list.appendChild(h("div", { role: "option", "data-i": opts.length + 2, html: plusLabel(T.ddAdd) }));
    list.appendChild(h("div", { role: "option", "data-i": opts.length + 3, text: T.ddPresets }));
    var items = list.querySelectorAll("[data-i]");
    function mark(i) {
      on = (i + items.length) % items.length;
      [].forEach.call(items, function (n, j) { n.classList.toggle("on", j === on); if (j === on) { n.scrollIntoView({ block: "nearest" }); list.setAttribute("aria-activedescendant", n.id); } });
    }
    [].forEach.call(items, function (n, j) { n.id = "sh-ddo" + j; });
    function pick(i) {
      if (i === opts.length + 2) return ddOptView(list, s, f, -1);     // a new option
      if (i === opts.length + 3) return ddPresetView(list, function (p) { ddChange(s, f, p.options.slice(), p.colors.slice()); });
      closePop(); grid.focus();
      if (i > opts.length) return dropdownDlg();
      // a number among the options is written as a number, so sums and sorts see it as one
      var o = i < opts.length ? opts[i] : "", val = o !== "" && String(Number(o)) === o ? Number(o) : o;
      if (!same(s.cells[k], val) || typeof s.cells[k] !== typeof val && val !== "") setBlock(s, r, c, [[val]]);
    }
    list.addEventListener("mousedown", function (e) { e.preventDefault(); });
    list.addEventListener("mousedown", function (e) { if (e.target.closest("input")) e.stopPropagation(); }, true);  // a view's own input takes the click
    list.addEventListener("click", function (e) {
      var m = e.target.closest("[data-m]"), o = e.target.closest("[data-i]");
      if (m) ddOptView(list, s, f, +m.getAttribute("data-m")); else if (o) pick(+o.getAttribute("data-i"));
    });
    list.addEventListener("keydown", function (e) {
      var kk = e.key;
      if (e.target !== list) return;  // an option's own view (ddOptView) has its keys
      if (kk === "ArrowDown") { e.preventDefault(); mark(on + 1); }
      else if (kk === "ArrowUp") { e.preventDefault(); mark(on - 1); }
      else if (kk === "Home") { e.preventDefault(); mark(0); }
      else if (kk === "End") { e.preventDefault(); mark(items.length - 1); }
      else if (kk === "Enter" || kk === " ") { e.preventDefault(); pick(on); }
      else if (kk === "Tab") { e.preventDefault(); closePop(); grid.focus(); }
      else if (kk.length === 1 && !e.ctrlKey && !e.metaKey) {  // a letter: the next option that starts with it
        for (var n = 1; n <= opts.length; n++) { var j = (on + n) % opts.length; if (opts[j].charAt(0).toLowerCase() === kk.toLowerCase()) { mark(j); break; } }
      }
    });
    openPop(list, null);
    var b = mBox(r, c), vr = vp.getBoundingClientRect(), top = vr.top + b.y + b.h + 2;
    list.style.minWidth = Math.min(b.w, 320) + "px";
    list.style.left = Math.max(8, Math.min(vr.left + b.x, innerWidth - list.offsetWidth - 8)) + "px";
    list.style.top = (top + list.offsetHeight > innerHeight - 8 ? Math.max(8, vr.top + b.y - list.offsetHeight - 2) : top) + "px";
    mark(on);
    list.focus();
  }
  // Make the selection a dropdown, or change or remove the one it is: its options, one per line.
  function dropdownDlg() {
    commitIfEditing();
    if (ro()) return;
    var s = S(), U = selUsed(), had = curFmt().options, hadCols = curFmt().colors || [], start = had ? had.slice() : [];
    if (!had && area(U) <= 5000) eachIn(U, function (r, c, k) {  // the texts already there are the first guess
      var v = valueOf(s, k), t = typeof v === "string" && !isDate(v) ? v.trim() : "";
      if (t && t.length <= 60 && start.length < 20 && start.indexOf(t) < 0 && r !== hdrRow(s)) start.push(t);
    });
    var ta = h("textarea", { "class": "sh-q-in", "aria-label": T.ddTitle, rows: 7 }), text0 = start.join("\n");
    ta.value = text0;
    var ok = h("button", { type: "button", "class": "sh-b pri", text: T.ok }), no = h("button", { type: "button", "class": "sh-b", text: T.cancel });
    var rm = had ? h("button", { type: "button", "class": "sh-b sh-left", text: T.ddRemove }) : null;
    // ready-made lists with their colours: one click makes the selection that dropdown
    var presets = h("div", { "class": "sh-chips" }, DD_PRESETS.map(function (p) {
      return h("button", { type: "button", "class": "sh-chip", text: p.name, title: p.options.join(" · "), onclick: function () { done(p.options.slice(), p.colors.slice()); } });
    }));
    var el = h("div", { "class": "sh-pop sh-dlg", role: "dialog", "aria-label": T.dropdown }, [h("div", { "class": "sh-dlg-q", text: T.ddTitle }), presets, ta, h("div", { "class": "sh-dlg-bar" }, [rm, no, ok])]);
    function done(options, colors) { closePop(); grid.focus(); if (options !== undefined) fmtSel({ options: options, colors: options && colors && colors.some(Boolean) ? colors : null }); }
    /** leaving: it closes anyway, so what does not fit is given back to copy. */
    function keep(leaving) {
      var out = [];
      ta.value.split("\n").forEach(function (t) { t = t.trim(); if (t && out.indexOf(t) < 0) out.push(t); });
      if (out.length > 50 || out.some(function (o) { return o.length > 60; })) return leaving ? tellLost(T.ddMost, ta.value) : kit.toast(T.ddMost, 0, "error");
      // an option keeps the colour it had
      done(out.length ? out : had ? null : undefined, out.map(function (o) { var i = had ? had.indexOf(o) : -1; return i >= 0 && hadCols[i] || null; }));
    }
    ok.addEventListener("click", function () { keep(false); });
    no.addEventListener("click", function () { done(); });
    if (rm) rm.addEventListener("click", function () { done(null); });
    ta.addEventListener("keydown", function (e) { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); ok.click(); } });
    openPop(el, null, null, function () { if (ta.value !== text0) keep(true); });
    ta.focus();
  }

  function setColWidth(s, c, w) {
    if (ro()) return;
    var col = colName(c), old = s.cols[col] || DW;
    if (old === w) return;
    doEdit(s, [{ op: "col_width", col: col, w: w }], [{ op: "col_width", col: col, w: old }]);
  }
  function setColWidths(c1, c2, w) {
    var s = S(), fwd = [], inv = [];
    for (var c = c1; c <= c2; c++) { fwd.push({ op: "col_width", col: colName(c), w: w }); inv.push({ op: "col_width", col: colName(c), w: s.cols[colName(c)] || DW }); }
    doEdit(s, fwd, inv);
  }
  function setFreeze(rows, cols) {
    commitIfEditing();
    var s = S(), o = s.freeze;
    doEdit(s, [{ op: "freeze", rows: rows, cols: cols }], [{ op: "freeze", rows: o.rows || 0, cols: o.cols || 0 }]);
  }

  // ------------------------------------------------------------------ structure: rows, columns, sort, sheets (the server rewrites references)
  /** An edit the server makes (rows, columns, a sort, charts): sent at once, read back. inv: the ops that undo
   *  it (one undo step, the history kept); null: it cannot be undone (the steps before it no longer fit, so they
   *  go); false: no undo step and the history stays (a sheet moved); undefined: this sheet's steps go. */
  function structural(ops, s, inv) {
    commitIfEditing();
    if (ro()) return Promise.resolve();
    s = s || S();
    var stop = guard.stops(s, ops);
    if (stop) { guard.tell(s, stop); return Promise.resolve(); }
    if (trial) { trial.push({ s: s, ops: ops }); return Promise.resolve(); }
    var e = inv ? { id: s.id, fwd: ops, inv: inv, st: true } : null;
    if (e) keepStep(e);
    else if (inv !== false) {
      if (inv === null) kit.toast(T.notUndoable);
      dropSteps(function (x) { return x.id === s.id; });
    }
    return sendStruct(s, e, ops);
  }
  /** Resolves to the server's answer once the sheet has been read back. */
  function sendStruct(s, step, ops) {
    return new Promise(function (done) {
      var e = queue(s, ops, step, true);
      e.known = undoS.concat(redoS);
      e.done = done;
      flush();
    });
  }
  /** What deleting rows or columns (bands) takes, as ops that put it back once they are inserted again: the
   *  cells' values and formats, the merges in them, every formula of the sheet (its references were rewritten)
   *  and the rules. null when too large to keep. */
  function bandsBack(s, bands) {
    var u = used(s), vals = {}, ops = [], n = 0;
    bands.forEach(function (R) {
      var V = { r1: R.r1, c1: R.c1, r2: Math.min(R.r2, Math.max(u.r, 0)), c2: Math.min(R.c2, Math.max(u.c, 0)) };
      if (V.r2 >= V.r1 && V.c2 >= V.c1) eachIn(V, function (r, c, k) { if (s.cells[k] != null && s.cells[k] !== "") vals[k] = s.cells[k]; });
    });
    for (var k in s.cells) if (isFormula(s.cells[k])) vals[k] = s.cells[k];
    var ks = Object.keys(vals);
    if (ks.length) {
      var B = { r1: MAXR, c1: MAXC, r2: 0, c2: 0 };
      ks.forEach(function (k) { var p = parseKey(k); if (!p) return; B.r1 = Math.min(B.r1, p.r); B.c1 = Math.min(B.c1, p.c); B.r2 = Math.max(B.r2, p.r); B.c2 = Math.max(B.c2, p.c); });
      var rows = [];
      for (var r = B.r1; r <= B.r2; r++) { var row = []; for (var c = B.c1; c <= B.c2; c++) { var v = vals[key(r, c)]; row.push(v === undefined ? null : v); } rows.push(row); }
      ops.push({ op: "set", range: key(B.r1, B.c1), values: rows });
    }
    for (var i = 0; i < bands.length; i++) {
      var F = { r1: bands[i].r1, c1: bands[i].c1, r2: Math.min(bands[i].r2, MAXR - 1), c2: Math.min(bands[i].c2, MAXC - 1) };
      var any = false;
      eachIn(F, function (r, c, k2) { if (s.fmt[k2]) any = true; });
      if (!any) continue;
      var fi = invFmt(s, F, FMT_KEYS);
      if (!fi) return null;
      ops = ops.concat(fi); n += fi.length;
    }
    (s.merges || []).forEach(function (m) {
      var M = parseRange(m);
      if (M && bands.some(function (R) { return !(M.r2 < R.r1 || M.r1 > R.r2 || M.c2 < R.c1 || M.c1 > R.c2); })) ops.push({ op: "merge", range: m });
    });
    if (s.rules && s.rules.length) ops.push({ op: "rules", rules: s.rules });
    var named = { op: "look" };
    ["names", "tables", "groups", "protect"].forEach(function (x) { if (s.look[x]) named[x] = s.look[x]; });
    if (Object.keys(named).length > 1) ops.push(named);
    return ops.length + bands.length > MAX_OPS ? null : ops;
  }
  function insRows(below) {
    if (!oneBlock()) return;
    var R = selR(), at = (below ? R.r2 + 1 : R.r1) + 1, n = Math.min(R.r2 - R.r1 + 1, 500);
    structural([{ op: "insert_rows", at: at, n: n }], null, [{ op: "delete_rows", at: at, n: n }]);
  }
  function delRows() {
    // under a filter the shown rows only, from the bottom up so the row numbers above stay right
    var s = S(), runs = selRuns().reverse(), u = used(s);
    if (!runs.length) return;
    var back = bandsBack(s, runs.map(function (x) { return { r1: x[0], c1: 0, r2: x[1], c2: Math.max(u.c, 0) }; }));
    structural(runs.map(function (x) { return { op: "delete_rows", at: x[0] + 1, n: x[1] - x[0] + 1 }; }), s,
      back && runs.slice().reverse().map(function (x) { return { op: "insert_rows", at: x[0] + 1, n: x[1] - x[0] + 1 }; }).concat(back));
  }
  function insCols(right) {
    var R = selR(), at = colName(right ? R.c2 + 1 : R.c1), n = Math.min(R.c2 - R.c1 + 1, 50);
    structural([{ op: "insert_cols", at: at, n: n }], null, [{ op: "delete_cols", at: at, n: n }]);
  }
  function delCols() {
    var s = S(), R = selR(), u = used(s);
    var back = bandsBack(s, [{ r1: 0, c1: R.c1, r2: Math.max(u.r, 0) + 200, c2: R.c2 }]);
    structural([{ op: "delete_cols", at: colName(R.c1), n: R.c2 - R.c1 + 1 }], s, back && [{ op: "insert_cols", at: colName(R.c1), n: R.c2 - R.c1 + 1 }].concat(back));
  }
  var BAD_NAME = /[\[\]:*?\/\\'!]/;
  function validName(n, exceptId) {
    n = String(n || "").trim();
    if (!n || n.length > 40 || BAD_NAME.test(n)) return false;
    return !book.some(function (s) { return s.id !== exceptId && s.name.toLowerCase() === n.toLowerCase(); });
  }
  function uniqueName(base) {
    base = String(base || T.sheetWord).replace(BAD_NAME, " ").replace(/\s+/g, " ").trim().slice(0, 34) || T.sheetWord;
    if (validName(base)) return base;
    for (var i = 2; i < 100; i++) if (validName(base + " " + i)) return base + " " + i;
    return base + " " + Date.now() % 1000;
  }
  function addSheet(name, rows) {
    name = uniqueName(name || T.sheetWord + " " + (book.length + 1));
    return structural([{ op: "add_sheet", name: name, rows: rows || [] }], null, false).then(function () {
      var i = book.findIndex(function (s) { return s.name === name; });
      if (i >= 0) switchTo(i);
      return book[i];
    });
  }
  // A copy of s right after it, named "<name> copy" (the server copies it and points its own references at the copy).
  function duplicateSheet(s) {
    var name = uniqueName(fill(T.copyName, { n: s.name }));
    return structural([{ op: "duplicate_sheet", name: name }], s, false).then(function () {
      var i = book.findIndex(function (x) { return x.name === name; });
      if (i >= 0) switchTo(i);
    });
  }
  function renameSheet(s, name) {
    name = String(name || "").trim();
    if (name === s.name) return;
    if (!validName(name, s.id)) return kit.toast(T.badName);
    if (!trial) { s.name = name; drawTabs(); invalidate(); }  // refused: the list of sheets in the answer puts the old one back
    structural([{ op: "rename_sheet", name: name }], s, false);
  }
  function deleteSheet(s) {
    if (book.filter(function (x) { return !isHiddenTab(x); }).length < 2 && !isHiddenTab(s)) return;
    var i = book.indexOf(s), stop = guard.stops(s, [{ op: "delete_sheet" }]);
    if (stop) return guard.tell(s, stop);
    structural([{ op: "delete_sheet" }], s, [{ op: "restore_sheet", id: s.id }]).then(function () { switchTo(seenTab(Math.min(cur, book.length - 1))); });
    if (i === cur) cur = seenTab(Math.max(0, i - 1));
  }
  function moveSheet(s, to) {  // to: past the hidden ones the way it goes
    for (var way = to > book.indexOf(s) ? 1 : -1; book[to] && isHiddenTab(book[to]) && book[to + way]; to += way);
    to = clamp(to, 0, book.length - 1);
    var i = book.indexOf(s);
    if (i === to || i < 0) return;
    var curS = book[cur];
    book.splice(i, 1); book.splice(to, 0, s); cur = book.indexOf(curS);
    drawTabs();
    structural([{ op: "move_sheet", to: to }], s, false);
  }

  // ------------------------------------------------------------------ small popovers: a question, colours
  var pop = null;
  function dropPop(p) { if (trial) return; p.el.remove(); document.removeEventListener("mousedown", p.out, true); document.removeEventListener("keydown", p.esc, true); }
  /** The page goes away: what is typed anywhere and not kept yet is kept. */
  function keepTyped() {
    commitIfEditing();
    var el = document.activeElement;
    giveTyped();
    if (el && el !== document.body && /^(INPUT|TEXTAREA)$/.test(el.tagName)) el.blur();  // a sheet's name, a pivot table's heading: kept as they lose the focus
  }
  /** A new name in the name box, a dialog's and a card's fields: kept as they are now. A field kept by its blur has a giveTyped of its own. */
  function giveTyped() {
    if (document.activeElement === nameBox && nameBox.value.trim() !== nameBox._was && !parseRange(nameBox.value.trim().toUpperCase())) tables.boxed(nameBox.value.trim());
    if (pop && pop.leave) pop.leave();
    cards.leave();
  }
  function closePop() { if (!pop) return; var p = pop; pop = null; dropPop(p); if (p.done) p.done(null); }
  /** done(null): it was closed; leave(): the page goes away, or a click outside, while it is open: keeps what is typed. */
  function openPop(el, anchor, done, leave) {
    var keyed = !!anchor && kit.openedByKeys(anchor);
    closePop(); if (kit.menu && document.querySelector(".kit-menu")) document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    document.body.appendChild(el);
    function place() {
      if (!anchor) return;
      var r = anchor.getBoundingClientRect();
      el.style.top = (r.bottom + 4 + el.offsetHeight > innerHeight - 8 && r.top - 4 - el.offsetHeight > 8 ? r.top - 4 - el.offsetHeight : Math.max(8, Math.min(r.bottom + 4, innerHeight - el.offsetHeight - 8))) + "px";
      el.style.left = Math.max(8, Math.min(r.left, innerWidth - el.offsetWidth - 8)) + "px";
    }
    var out = function (e) { if (!el.contains(e.target) && !(anchor && anchor.contains(e.target))) { if (pop.leave) pop.leave(); closePop(); } };
    // Esc closes it wherever the focus is (V6l: the colour popover, nothing in it focused, stayed open): the focus back
    // on its button, as the kit's menus do (R5-2); with none, on the grid
    var esc = function (e) { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closePop(); if (anchor) kit.focusBack(anchor, keyed); else grid.focus(); } };
    place();
    pop = { el: el, out: out, esc: esc, done: done, place: place, leave: leave };
    setTimeout(function () { if (pop && pop.el === el) document.addEventListener("mousedown", out, true); }, 0);
    document.addEventListener("keydown", esc, true);
  }
  /** A question asked in the page (the frame is sandboxed: no prompt()): .then(fn) gets the text, or null. No promise:
   *  the answer a page going away gives (keepTyped) is taken at once, or never. most: how many characters it takes. */
  function ask(label, value, most) {
    var answer = null, done = function (text) { if (answer) answer(text); };
    openAsk();
    return { then: function (fn) { answer = fn; } };
    function openAsk() {
      var input = h("input", { "class": "sh-q-in", type: "text", "aria-label": label, "data-most": most });
      input.value = value || "";
      var ok = h("button", { type: "button", "class": "sh-b pri", text: T.ok }), no = h("button", { type: "button", "class": "sh-b", text: T.cancel });
      var el = h("div", { "class": "sh-pop sh-dlg", role: "dialog", "aria-label": label }, [h("div", { "class": "sh-dlg-q", text: label }), input, h("div", { "class": "sh-dlg-bar" }, [no, ok])]);
      var finish = function () { var v = input.value.trim(); var p = pop; pop = null; if (p) dropPop(p); done(v || null); grid.focus(); };
      ok.addEventListener("click", finish);
      no.addEventListener("click", function () { closePop(); grid.focus(); });
      input.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); finish(); } });
      openPop(el, null, done, function () { if (input.value !== (value || "")) finish(); });
      input.focus(); input.select();
    }
  }
  // ------------------------------------------------------------------ history: list, preview in place, restore
  /** The workbook's earlier versions with this sheet in them, the newest first: {n, by, at}. */
  function snaps(s) {
    commitIfEditing();
    return Promise.resolve(flush()).then(function () { return hm.sheet.history(s.id); }).then(function (r) {
      return (r && r.book) || [];
    });
  }
  function showPreview(s, x) {
    hm.sheet.at(s.id, -x.n).then(function (r) {
      var p = normSheet({ id: s.id, name: s.name, rev: s.rev });
      loadRead(p, r);
      p.vals = {};
      if (ed) cancelEdit();
      p.book = (r.book || book).map(function (o) { return o.id === s.id ? p : o.cells && r.book ? normSheet(o) : byId(o.id); }).filter(Boolean);
      p.snap = x.n;
      preview = p;
      refit(p);
      cards.previewBar(r.at || x.at, function () {
        // the restored sheets are read while the preview still shows, then drawn from nothing, as a fresh open draws them
        if (outbox.length) return kit.toast(T.notYetSaid, 0, "error");
        hm.sheet.restore(s.id, -x.n).then(function (r) {
          if (r && r.why === "links") return kit.toast(T.oldLinks, 0, "error");
          return Promise.resolve(syncOverview(r.sheets)).then(function () {
            dropSteps(function () { return true; });
            freshView(); drawTabs(); leaveHiddenTab(); cards.close();
            kit.toast(T.restored, 0, "success");
          });
        }).catch(function (e) { kit.toast(String(e && e.message || e), 0, "error"); });
      });
      document.documentElement.classList.add("sh-ro");
      invalidate(); refresh();
    }).catch(function (e) { kit.toast(String(e && e.message || e), 0, "error"); });
  }
  /** The preview closed and the grid drawn from nothing (no cell, pane or chart kept from before), the view at the
   *  top left: as the sheet draws when it opens. */
  function freshView() {
    preview = null; cards.previewBar(null);
    document.documentElement.classList.toggle("sh-ro", !editable);
    if (ed) cancelEdit();
    Q.forEach(function (q) {
      q.pool.forEach(function (el) { if (el) el.remove(); });
      q.pool = []; q.rowAt = []; q.H = 0; q.W = 0; q.rr = null; q.cc = null;
    });
    var s = book[cur];
    s._used = null; s._bd = undefined; s._cf = null; refit(s);
    nRows = 50; nCols = 26; sr = sc = er = ec = 0; selMode = "cells";
    invalidate();
    grid.scrollLeft = 0; grid.scrollTop = 0;
    refresh();
    sl = grid.scrollLeft; st = grid.scrollTop; translate(); renderAll(true);
    afterSel();
  }
  function closePreview() {
    if (!preview) return;
    preview = null; cards.previewBar(null);
    document.documentElement.classList.toggle("sh-ro", !editable);
    invalidate(); refresh();
  }

  // ------------------------------------------------------------------ export and import (xlsx.js; fflate fetched on first use)
  var libs = {};
  function lib(name, global) {
    if (window[global]) return Promise.resolve(window[global]);
    if (!hm || !hm.vendor) return Promise.reject(new Error(T.noLib));
    return (libs[name] = libs[name] || hm.vendor(name).then(function (src) {
      (0, eval)(src + "\n//# sourceURL=vendor/" + name);
      if (!window[global]) throw new Error(T.noLib);
      return window[global];
    }).catch(function (e) { delete libs[name]; throw e; }));  // asked again the next time
  }
  function busy(on) {
    var b = document.querySelector(".sh-busy");
    if (on && !b) document.body.appendChild(h("div", { "class": "kit-empty sh-busy", text: T.building }));
    if (!on && b) b.remove();
  }
  function computedVals(s) {
    var out = {};
    eachComputed(s, function (k) { out[k] = valueOf(s, k); });
    return out;
  }
  function bookTitle() { return C.title || book[0].name || "sheet"; }
  function exportXlsx() {
    commitIfEditing();
    flush();
    if (!X || !X.write) return kit.toast(T.noXlsx, 0, "error");
    busy(true);
    lib("fflate.umd.js", "fflate").then(function () {
      var out = fileOut.book(computedVals), lost = fileOut.lost();
      out.series = T.series;
      var bytes = X.write(out);
      var type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
      kit.download(kit.slug(bookTitle()) + ".xlsx", new Blob([bytes], { type: type }), type);
      if (lost) kit.toast(lost, 8000);
    }).catch(function (e) { kit.toast(String(e && e.message || e), 0, "error"); }).then(function () { busy(false); });
  }
  function exportCsv() {
    commitIfEditing();
    var s = S(), sep = L === "hu" ? ";" : ",", vals = computedVals(s), text;
    if (X && X.toCsv) text = X.toCsv(s, vals, sep);
    else {
      var u = used(s), lines = [];
      for (var r = 0; r <= u.r; r++) {
        var row = [];
        for (var c = 0; c <= u.c; c++) {
          var k = key(r, c), v = isFormula(s.cells[k]) ? vals[k] : s.cells[k], t = v == null ? "" : isErr(v) ? v.error : String(v);
          row.push(/[",;\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t);
        }
        lines.push(row.join(sep));
      }
      text = lines.join("\r\n");
    }
    kit.download(kit.slug(bookTitle() + (book.length > 1 ? " - " + s.name : "")) + ".csv", "\ufeff" + text, "text/csv");
  }
  var fileIn = h("input", { type: "file", accept: ".xlsx,.csv,.tsv,.txt", hidden: true });
  document.body.appendChild(fileIn);
  var importMode = "new";
  function pickImport(mode) { importMode = mode; fileIn.value = ""; fileIn.click(); }
  fileIn.addEventListener("change", function () {
    var f = fileIn.files && fileIn.files[0];
    if (!f) return;
    var base = f.name.replace(/\.[^.]+$/, "");
    busy(true);
    var p = /\.xlsx$/i.test(f.name)
      ? (X && X.read ? f.arrayBuffer().then(function (buf) { return lib("fflate.umd.js", "fflate").then(function () { return X.read(new Uint8Array(buf)).sheets || []; }); }) : Promise.reject(new Error(T.noXlsx)))
      : f.arrayBuffer().then(function (buf) {
        var text = new TextDecoder("utf-8").decode(buf);
        if (text.indexOf("�") >= 0) { try { text = new TextDecoder("windows-1250").decode(buf); } catch (e) {} }
        text = text.replace(/^\ufeff/, "");
        var cells = X && X.fromCsv ? X.fromCsv(text).cells : csvCells(text);
        return [{ name: base, cells: cells, fmt: {}, cols: {}, freeze: { rows: 0, cols: 0 } }];
      });
    p.then(function (sheets) {
      busy(false);
      return fitted(sheets).then(function (fit) {
        if (!fit) return null;
        busy(true);
        return importSheets(fit, base).then(flush).then(function () { if (!outbox.length && !notAll) kit.toast(T.imported, 0, "success"); });
      });
    })
      .catch(function (e) { kit.toast(e && e.tooLarge ? T.xlsxTooLarge : String(e && e.message || e), 0, "error"); })
      .then(function () { busy(false); });
  });
  function csvCells(text) {
    var first = text.split("\n")[0], sep = (first.match(/\t/g) || []).length ? "\t" : (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ";" : ",";
    var rows = parseTsv(sep === "\t" ? text : text.split(sep).join("\t")), cells = {};
    rows.forEach(function (row, r) { row.forEach(function (t, c) { var v = parseText(t).value; if (v !== "") cells[key(r, c)] = v; }); });
    return cells;
  }
  function rowsOf(cells) {
    var mr = -1, mc = -1, k, p;
    for (k in cells) { p = parseKey(k); if (p && p.r < MAXR && p.c < MAXC) { mr = Math.max(mr, p.r); mc = Math.max(mc, p.c); } }
    var rows = [];
    for (var r = 0; r <= mr; r++) { var row = []; for (var c = 0; c <= mc; c++) { var v = cells[key(r, c)]; row.push(v === undefined ? null : v); } rows.push(row); }
    return rows;
  }
  /** The sheets as they fit in this workbook, asked about first when that is not all there is (null: not imported). */
  function fitted(sheets) {
    var room = importMode === "replace" ? 1 : Math.max(0, 20 - book.length), lines = [];
    if (sheets.length > room) lines.push(fill(T.cutSheets, { c: sheets.slice(room).map(function (sh) { return sh.name; }).join(", ") }));
    sheets = sheets.slice(0, room);
    freeNames(sheets, importMode === "replace" ? S() : null, lines);
    sheets.forEach(function (sh) {
      var past = 0, long = 0, lost = sh.lost || {}, kinds = [];
      Object.keys(sh.cells).forEach(function (k) {
        var p = parseKey(k), v = sh.cells[k];
        if (!p || p.r >= MAXR || p.c >= MAXC) { past++; delete sh.cells[k]; return; }
        if (typeof v !== "string" || v.length <= MAX_TEXT) return;
        long++;
        sh.cells[k] = isFormula(v) ? "" : v.slice(0, MAX_TEXT);
      });
      if (past) lines.push(fill(T.cutCells, { s: sh.name, n: past }));
      if (long) lines.push(fill(T.cutTexts, { s: sh.name, n: long }));
      if (lost.drawings) kinds.push(T.lostDrawings);
      if (lost.rules) kinds.push(fill(T.lostRules, { n: lost.rules }));
      if (lost.lists) kinds.push(fill(T.lostLists, { n: lost.lists }));
      if (lost.merges) kinds.push(fill(T.lostMerges, { n: lost.merges }));
      if (lost.tables) kinds.push(fill(T.lostTables, { n: lost.tables }));
      if (lost.protect) kinds.push(T.lostProtect);
      if (kinds.length) lines.push(fill(T.cutKinds, { s: sh.name, c: kinds.join(", ") }));
    });
    if (importMode === "replace" && !wholeBack(S())) lines.push(T.cutNoUndo);
    if (!lines.length) return Promise.resolve(sheets);
    return new Promise(function (done) {
      var ok = h("button", { type: "button", "class": "sh-b pri", text: T.cutGo, disabled: !sheets.length }), no = h("button", { type: "button", "class": "sh-b", text: T.cancel });
      ok.addEventListener("click", function () { done(sheets); closePop(); grid.focus(); });
      no.addEventListener("click", function () { closePop(); grid.focus(); });
      openPop(h("div", { "class": "sh-pop sh-dlg", role: "dialog", "aria-label": T.imp }, [h("div", { "class": "sh-dlg-q", text: T.cutTitle }),
        h("ul", { "class": "sh-cuts" }, lines.map(function (t) { return h("li", { text: t }); })), h("div", { "class": "sh-dlg-bar" }, [no, ok])]), null, done);
      ok.focus();
    });
  }
  /** Names and tables of a file whose names this workbook has already (gone: the sheet it replaces): left out, their formulas with
   *  the ranges written in. */
  function freeNames(sheets, gone, lines) {
    var used = {}, dropped = {};
    book.forEach(function (s) { if (s !== gone) Object.keys(s.look.names || {}).concat(Object.keys(s.look.tables || {})).forEach(function (n) { used[n.toLowerCase()] = 1; }); });
    sheets.forEach(function (sh) {
      ["names", "tables"].forEach(function (part) {
        for (var n in (sh.look || {})[part] || {}) if (used[n.toLowerCase()]) {
          var R = parseRange(part === "names" ? sh.look.names[n] : sh.look.tables[n].range);
          if (part === "tables") { R.r1++; if (sh.look.tables[n].total) R.r2--; }
          dropped[n.toLowerCase()] = { sheet: sh.name, r1: R.r1, c1: R.c1, r2: R.r2, c2: R.c2, name: n };
          delete sh.look[part][n];
        }
        if (sh.look && sh.look[part] && !Object.keys(sh.look[part]).length) delete sh.look[part];
      });
    });
    var names = Object.keys(dropped);
    if (!names.length) return;
    sheets.forEach(function (sh) { for (var k in sh.cells) if (isFormula(sh.cells[k])) sh.cells[k] = X.plainNames(sh.cells[k], function (w) { return dropped[w.toLowerCase()] || null; }); });
    lines.push(fill(T.cutNames, { c: names.map(function (n) { return dropped[n].name; }).join(", ") }));
  }
  function extrasOf(sh) {
    var ops = fmtOps(sh.fmt || {}, { r1: 0, c1: 0, r2: MAXR - 1, c2: MAXC - 1 }, FMT_KEYS.filter(function (x) { return x !== "options" && x !== "colors"; }));
    // dropdowns: one op for each run down a column, not one for each row
    (X && X.listRuns ? X.listRuns(sh.fmt || {}) : []).forEach(function (x) {
      if (x.r1 < MAXR && x.c < MAXC) ops.push({ op: "format", range: rangeName({ r1: x.r1, c1: x.c, r2: Math.min(x.r2, MAXR - 1), c2: x.c }), options: x.options });
    });
    Object.keys(sh.cols || {}).forEach(function (c) { ops.push({ op: "col_width", col: c, w: clamp(Math.round(sh.cols[c]), 40, 800) }); });
    if (sh.freeze && (sh.freeze.rows || sh.freeze.cols)) ops.push({ op: "freeze", rows: sh.freeze.rows || 0, cols: sh.freeze.cols || 0 });
    (sh.merges || []).forEach(function (m) { ops.push({ op: "merge", range: m }); });
    if (sh.rules && sh.rules.length) ops.push({ op: "rules", rules: sh.rules });
    if (sh.look && Object.keys(sh.look).length) ops.push(Object.assign({ op: "look" }, sh.look));
    return ops;
  }
  var NO_LOOK = { heights: null, hidden: null, gridlines: null, view: null, format: null, groups: null, names: null, tables: null, protect: null };
  /** Everything on the sheet taken off, as ops. */
  function wipe(s) {
    var u = used(s), last = { r: u.r, c: u.c }, all = "A1:" + key(MAXR - 1, MAXC - 1);
    Object.keys(s.fmt).forEach(function (k) { var p = parseKey(k); last.r = Math.max(last.r, p.r); last.c = Math.max(last.c, p.c); });
    var R = { r1: 0, c1: 0, r2: Math.max(0, last.r), c2: Math.max(0, last.c) };
    return (s.merges.length ? [{ op: "unmerge", range: all }] : []).concat(Object.keys(s.look).length ? [Object.assign({ op: "look" }, NO_LOOK)] : [], s.rules.length ? [{ op: "rules", rules: [] }] : [],
      [{ op: "clear", range: rangeName(R) }, fmtOp(R, noFmt())]);
  }
  /** Ops that bring the sheet back as it is now, once all on it was replaced (null: too many). */
  function wholeBack(s) {
    var rows = rowsOf(s.cells), ops = [{ op: "unmerge", range: "A1:" + key(MAXR - 1, MAXC - 1) }, { op: "clear", range: "A1:" + key(MAXR - 1, MAXC - 1) }]
      .concat(invFmt(s, { r1: 0, c1: 0, r2: MAXR - 1, c2: MAXC - 1 }, FMT_KEYS) || [], rows.length ? [{ op: "set", range: "A1", values: rows }] : []);
    Object.keys(s.cols).forEach(function (c) { ops.push({ op: "col_width", col: c, w: s.cols[c] }); });
    s.merges.forEach(function (m) { ops.push({ op: "merge", range: m }); });
    ops.push({ op: "freeze", rows: s.freeze.rows, cols: s.freeze.cols }, { op: "rules", rules: s.rules }, Object.assign({ op: "look" }, NO_LOOK, s.look));
    return ops.length > MAX_OPS || !invFmt(s, { r1: 0, c1: 0, r2: MAXR - 1, c2: MAXC - 1 }, FMT_KEYS) ? null : ops;
  }
  function importSheets(sheets, base) {
    if (!sheets.length) return Promise.resolve();
    if (importMode === "replace") {
      var s = S(), rows = rowsOf(sheets[0].cells);
      doEdit(s, wipe(s).concat(rows.length ? [{ op: "set", range: "A1", values: rows }] : [], extrasOf(sheets[0])), wholeBack(s));
      return Promise.resolve();
    }
    var p = Promise.resolve();
    sheets.forEach(function (sh) {
      p = p.then(function () {
        return addSheet(sheets.length > 1 ? sh.name : base, rowsOf(sh.cells)).then(function (ns) {
          var extra = extrasOf(sh);
          if (!ns || !extra.length) return;
          extra.forEach(function (op) { applyLocal(ns, op); });
          queue(ns, extra);
          changed(ns);
        });
      });
    });
    return p.then(leaveHiddenTab);
  }

  // ------------------------------------------------------------------ live: Hermes' edits arrive, computed values go back
  // The pill shows while Hermes is at work here (kit.hermesWork: a run in flight that changed the sheet, as
  // Hermes Desktop and the reads tell). It goes when that runs out even when no read comes then (reads pause
  // while a cell is typed in, or one hangs); every read and every word from the host sets it afresh.
  var hermesTimer = hermesActive ? setTimeout(function () { setHermes(false); }, kit.hermesWork.left() * 1000 + 500) : null;
  function setHermes(active, left, ago) {
    if (typeof active === "boolean") kit.hermesWork.seen(active, left, ago);
    var on = kit.hermesWork.on();
    clearTimeout(hermesTimer);
    if (on) hermesTimer = setTimeout(function () { setHermes(false); }, kit.hermesWork.left() * 1000 + 500);
    if (on !== hermesActive) { hermesActive = on; drawFoot(); }
  }
  kit.hermesWork.change(function () { setHermes(); });
  /** The cells just drawn lit: whose they are said beside the first, and their light put out after a while. */
  function flashCells(keys) {
    setTimeout(function () {
      keys.forEach(function (k) { delete flashSet[k]; });
      Q.forEach(function (q) { q.pool.forEach(function (el) { if (el && / hf\b/.test(el._c) && !flashSet[el._k]) el.className = el._c = el._c.replace(/ hf\b/, ""); }); });
    }, 2400);
    var first = keys.map(parseKey).filter(Boolean).sort(function (a, b) { return a.r - b.r || a.c - b.c; })[0];
    if (!first || first.r >= nRows || first.c >= nCols) return;
    var b = cellBox(first.r, first.c);
    if (ed || b.x < HW || b.y < HH || b.x > vpW || b.y > vpH) return;
    var tag = h("div", { "class": "sh-who", text: T.byHermes, style: "left:" + b.x + "px;top:" + Math.max(HH, b.y - 18) + "px" });
    vp.appendChild(tag);
    setTimeout(function () { tag.remove(); }, 2700);
  }
  function applyDelta(s, r) {
    var keys = [];
    function write(k, v) {  // the sheet's extent and pivot tables follow the cells written: a large sheet is not gone through for one
      if (isPivot(v) || isPivot(s.cells[k])) s._pivots = null;
      if (v === undefined) { delete s.cells[k]; delete s.vals[k]; } else s.cells[k] = v;
      var p = parseKey(k); if (p) usedAfter(s, p.r, p.c, v !== undefined);
      keys.push(k);
    }
    Object.keys(r.changed || {}).forEach(function (k) { write(k, r.changed[k]); });
    (r.removed || []).forEach(function (k) { write(k); });
    Object.keys(r.fmt || {}).forEach(function (k) { if (r.fmt[k]) s.fmt[k] = r.fmt[k]; else delete s.fmt[k]; });
    if (r.fmt) { bindLists(s.fmt, r.lists, Object.keys(r.fmt), r.list_colors); s._bd = undefined; }
    if (r.rules) { s.rules = r.rules; s._cf = null; }
    if (r.merges) s.merges = r.merges;
    if (r.look) { if (JSON.stringify([s.look.names, s.look.tables]) !== JSON.stringify([r.look.names, r.look.tables])) s._renamed = true; s.look = r.look; }
    keys.forEach(function (k) { var p = parseKey(k); if (s.look.tables && tables.heads(s, p.r, p.c)) s._renamed = true; });
    Object.keys(r.values || {}).forEach(function (k) { s.vals[k] = r.values[k]; });
    if (r.cols) s.cols = r.cols;
    if (r.freeze) s.freeze = { rows: r.freeze.rows || 0, cols: r.freeze.cols || 0 };
    if (r.charts) { if (!sameJson(r.charts, s.charts)) s._used = null; s.charts = r.charts; }
    s.rev = r.rev;
    return keys;
  }
  function diffKeys(s, r) {
    var t = normSheet({ id: s.id, name: s.name }), out = [];
    loadRead(t, r);
    for (var k in t.cells) if (!same(t.cells[k], s.cells[k])) out.push(k);
    for (k in s.cells) if (!(k in t.cells)) out.push(k);
    return out;
  }
  function pull() {
    if (!live) return;
    chain = chain.then(function () {
      if (outbox.length || preview) return null;
      return catchUp(book[cur]).then(function (r) { return r && syncOverview(r.sheets); });
    }).catch(function () {});
    return chain;
  }
  var valsTimer = null;
  /** Computes the whole workbook and sends its values: 800 ms after the last edit (one send for a run of them), or after `wait`. */
  function scheduleVals(wait) { if (!live) return; clearTimeout(valsTimer); valsTimer = setTimeout(computeVals, wait === undefined ? 800 : wait); }
  function valsMustWait() { return !!(outbox.length || preview || ed); }
  /** Every formula once, a slice at a time so that a large workbook never holds the page up. This only fills the engine's
   *  memory: an edit in between empties it as ever and starts this again, and sendVals reads each value anew.
   *  shortcut: one formula is never cut in two, until one that alone takes over 200 ms is seen */
  function computeVals() {
    var sheets = book.slice(), s = null, todo = [], next = 0;
    (function slice() {
      if (valsMustWait()) return scheduleVals();
      var until = document.hidden ? Infinity : performance.now() + 30;  // a hidden page's timers are slow, and nobody waits for it
      while ((next < todo.length || sheets.length) && performance.now() < until) {
        if (next < todo.length) valueOf(s, todo[next++]);
        else { s = sheets.shift(); todo = []; next = 0; eachComputed(s, function (k) { todo.push(k); }); }
      }
      valsTimer = setTimeout(next < todo.length || sheets.length ? slice : function () { sendVals(book.slice()); }, 0);
    })();
  }
  // JSON.stringify(a) === JSON.stringify(b), stringifying only objects (an error).
  function sameJson(a, b) { return a === b || (a !== null && typeof a === "object" || b !== null && typeof b === "object") && JSON.stringify(a) === JSON.stringify(b); }
  /** Sends what each of `sheets` shows now, where the server has something else: a sheet at a time, so that the page is never held up. */
  function sendVals(sheets) {
    if (valsMustWait()) return scheduleVals();
    var s = sheets.shift();
    if (sheets.length) valsTimer = setTimeout(function () { sendVals(sheets); }, 0);
    if (s.rev < 0 || byId(s.id) !== s) return;
    var out = {}, n = 0, k;
    var seen = pivots(s).length ? {} : null;
    eachComputed(s, function (k) {
      if (seen) seen[k] = 1;
      var v = valueOf(s, k), enc = isErr(v) ? { error: String(v.error) } : v === undefined ? null : v, old = s.vals[k];
      if (!sameJson(old === undefined ? null : old, enc)) { out[k] = enc; n++; }
    });
    for (k in s.vals) if (!isFormula(s.cells[k]) && !(seen && seen[k])) { out[k] = null; n++; }
    if (!n) return;
    var sent = s.rev;
    hm.sheet.vals(s.id, sent, out).then(function (r) {
      if (r && r.ok === false) return; // the rev moved on: sent again after the next read
      if (s.rev !== sent) return;
      for (var k2 in out) { if (out[k2] === null) delete s.vals[k2]; else s.vals[k2] = out[k2]; }
    }).catch(function () {});
  }

  // ------------------------------------------------------------------ comments and asking Hermes
  var canComment = !!(hm && hm.comment) && !C.thumb;
  function commentSel() {
    // This only opens the host's comment form at the cell (its anchor: the cell and what it shows); the
    // comment itself is what the user types there, and an empty one is never sent (the form and the
    // server both refuse it).
    var s = book[cur], k = key(sr, sc), shown = String(display(s, k, valueOf(s, k)) || "").trim();
    hm.comment({ selector: "cell:" + s.id + "!" + k, text: (shown ? k + ": " + shown : k).slice(0, 200), label: cellLabel(s, k, shown) });
  }
  // The host's comment pick on a cell: the comment is on the cell (cell:<sheet>!<address>, as Comment in the bar),
  // titled by its address (the sheet's name first where there are more; its value after: V6h, an empty cell came
  // as "Selected part"), its pin following the cell through scrolls and frozen panes. The grid's boxes are made
  // again as it scrolls: the bridge's own pick would follow a box that then shows another cell.
  var cellPicking = false;
  function cellLabel(s, k, shown) {
    var name = (book.length > 1 ? s.name + " · " : "") + k;
    return (shown ? name + " · " + shown : name).slice(0, 40);
  }
  /** Where cell (r, c) of sheet s is in the window for the comment's pin: the box drawing it now and the line of its
   *  words; null while another sheet is shown. Out of sight (scrolled under the headers or the frozen rows, past
   *  the grid; drawn by no cell in sight: a point of it in the grid shows it, no header, frozen pane or chart over
   *  it): a box past the window's corner, where the host hides its pin and box until it is back (V6n: parked at the
   *  pane's edge, the pin stayed on the grid). */
  function cellWhere(s, r, c) {
    if (book[cur] !== s) return null;
    var m = mergeAt(s, r, c), k = key(m ? m.r1 : r, m ? m.c1 : c), g = grid.getBoundingClientRect();
    for (var i = 0; i < cellQ.length; i++) {
      var pool = cellQ[i].pool;
      for (var j in pool) {
        var el = pool[j];
        if (el._k !== k || el._s === null) continue;
        var q = el.getBoundingClientRect(), l = Math.max(q.left, g.left), t = Math.max(q.top, g.top), rr = Math.min(q.right, g.right), bb = Math.min(q.bottom, g.bottom);
        if (rr - l < 1 || bb - t < 1 || !shows(el, l, t, rr, bb)) continue;
        var out = { x: q.left, y: q.top, w: q.width, h: q.height };
        if (el.firstChild) {
          var rg = document.createRange(); rg.selectNodeContents(el);
          var w = rg.getBoundingClientRect();
          if (w.width > 0) { out.ly = w.top; out.lh = w.height; out.lr = w.right; out.ll = w.left; }
        }
        return out;
      }
    }
    return { x: -1e5, y: -1e5, w: 1, h: 1 };
  }
  /** Whether the part of el in l, t, r, b is seen: one of its points hits it, not what is drawn over it. */
  function shows(el, l, t, r, b) {
    var pts = [[(l + r) / 2, (t + b) / 2], [l + 2, t + 2], [r - 2, b - 2], [l + 2, b - 2], [r - 2, t + 2]];
    for (var i = 0; i < pts.length; i++) {
      var hits = document.elementsFromPoint(pts[i][0], pts[i][1]);
      for (var n = 0; n < hits.length; n++) {
        if (hits[n].closest("[data-hermes-ui]")) continue;
        if (hits[n] === el || el.contains(hits[n])) return true;
        break;
      }
    }
    return false;
  }
  if (canComment && hm.on) {
    hm.on("comment-mode", function (d) { cellPicking = !!(d && d.on); });
    window.addEventListener("click", function (e) {
      if (!cellPicking || !vp.contains(e.target) || e.target.closest(".sh-chart")) return; // a chart: the bridge's pick
      var p = hit(e.clientX, e.clientY);
      if (p.r < 0 || p.c < 0) return; // a header: the bridge's own pick
      e.preventDefault(); e.stopImmediatePropagation();
      cellPicking = false;
      var s = book[cur], k = key(p.r, p.c), shown = String(display(s, k, valueOf(s, k)) || "").trim(), r = p.r, c = p.c;
      hm.comment({ selector: "cell:" + s.id + "!" + k, text: (shown ? k + ": " + shown : k).slice(0, 200), label: cellLabel(s, k, shown) },
        { el: vp, box: function () { return cellWhere(s, r, c); } });
    }, true);
  }
  function askSel() { commitIfEditing(); var R = selUsed(); askHermes(rangeName(R), "", R); }
  /** The host's composer about cells R (none given: the selection). name: what it says it is about; about: said to Hermes before the wish. */
  function askHermes(name, about, R) {
    commitIfEditing();
    var s = book[cur];
    R = R || selUsed();
    var rn = rangeName(R);
    var Rc = { r1: R.r1, c1: R.c1, r2: Math.min(R.r2, R.r1 + 60), c2: Math.min(R.c2, R.c1 + 20) };
    hm.askHere({ label: name, data: { about: about, sheet: s.id, tab: s.name, range: rn, selection: tsvOf(s, Rc, sortedMany() ? copyRows(s, R).slice(0, 61) : null).slice(0, 2000) } })
      .catch(function (e) { kit.toast(String(e && e.message || e), 0, "error"); });
  }
  function flashBox(r, c) {
    var b = cellBox(r, c), el = h("div", { "class": "sh-flashbox", style: "left:" + (b.x - 1) + "px;top:" + (b.y - 1) + "px;width:" + (b.w + 2) + "px;height:" + (b.h + 2) + "px" });
    vp.appendChild(el);
    setTimeout(function () { el.remove(); }, 1900);
  }
  // A cell with an open thread: its numbered mark by it whenever its sheet shows and it is in sight (hermes.locate).
  // A chart's: by it whenever drawn (its sheet shown), the grid drawing it again as it scrolls.
  if (hm && hm.locate && !C.thumb) hm.locate(function (sel, it) {
    var id = /^#sh-chart-[\w-]+$/.test(sel) ? sel.slice(1) : oldChart(sel, it);
    if (id) return { el: vp, box: function () {
      var c = document.getElementById(id);
      if (!c || !c.getClientRects().length) return null;
      // its top scrolled under the headers or the frozen rows (a chart of the rows below them): out of sight, as a
      // cell's mark (V6n), not on them
      var q = c.getBoundingClientRect(), v = vp.getBoundingClientRect(), s = S();
      var ch = (s.charts || []).filter(function (x) { return charts.chartId(s, x) === id; })[0], a = ch && parseKey(ch.at);
      if (a && q.top < v.top + (a.r < fr ? HH : HH + FH) - 0.5) return null;
      return { x: q.left, y: q.top, w: q.width, h: q.height, el: c };
    } };
    var m = /^cell:([^!]+)!\$?([A-Za-z]{1,3})\$?(\d+)$/.exec(sel);
    if (!m) return null;
    return { el: vp, box: function () {
      if (!book[cur] || book[cur].id !== m[1]) return null;
      // its mark at its top right: hidden unless that corner is in its pane (V6n: a cell under the frozen rows, a
      // sliver of it seen, had its mark over the header row)
      var p = parseKey(m[2] + m[3]), b = cellBox(p.r, p.c), v = vp.getBoundingClientRect();
      var top = p.r < fr ? HH : HH + FH, right = p.c < fc ? HW + FW : vpW;
      if (b.x + b.w <= (p.c < fc ? HW : HW + FW) || b.x + b.w > right || b.y < top || b.y >= vpH) return null;
      return { x: v.left + b.x, y: v.top + b.y, w: b.w, h: b.h };
    } };
  });
  /** A chart's anchor from before charts had ids: its place in the grid ("#sh-grid > … > div:nth-of-type(706) > …"),
   *  its label the chart's title, its words the chart's (title, then its axis and legend): the one chart in the book
   *  with that title, whose words start so, else none (a cell picked so would have its own words alone). */
  function oldChart(sel, it) {
    if (sel.indexOf("#sh-grid >") !== 0 || !it || !it.label) return null;
    var q = String(it.quote || ""), found = [];
    book.forEach(function (s) { (s.charts || []).forEach(function (ch) {
      var t = ch.title || ch.range || "";
      if (t === it.label && q.indexOf(t + " ") === 0 && charts.chartId(s, ch)) found.push(charts.chartId(s, ch));
    }); });
    return found.length === 1 ? found[0] : null;
  }
  if (hm && hm.on && !C.thumb) {
    // A comment's anchor clicked in the host: show that cell.
    hm.on("flash", function (d) {
      var m = /^cell:([^!]+)!\$?([A-Za-z]{1,3})\$?(\d+)$/.exec(String(d && d.selector || ""));
      if (!m) return;
      var i = book.findIndex(function (s) { return s.id === m[1]; });
      if (i < 0) return;
      if (i !== cur) switchTo(i);
      var p = parseKey(m[2] + m[3]);
      select(p.r, p.c, false);
      setTimeout(function () { flashBox(p.r, p.c); }, 60);
    });
  }

  // ------------------------------------------------------------------ view context (with the next chat message)
  function sendView() {
    if (C.thumb) return;
    kit.view(function () {
      var s = book[cur];
      return { sheet: { id: s.id, name: s.name, rev: s.rev }, selection: rangeName(selR()), active: key(sr, sc),
        editing: !!ed || undefined, own_view: (s._mine || s._view) && s._fact ? { name: s._view || undefined, shown: s._fn || undefined, sorted: !!s._order } : undefined, preview: preview ? -preview.snap : undefined, version: C.version, edits: edits, dirty: outbox.length > 0 };
    });
  }

  // ------------------------------------------------------------------ status bar: one number of the selection (Sum, Average, Min, Max or Count: the viewer's pick)
  var foot = document.getElementById("sh-foot");
  var tabsEl = h("div", { "class": "sh-tabs", role: "tablist", "aria-label": T.sheetWord });
  var tabListBtn = barBtn(T.sheetList, kit.icon("list") + CARET, function (e, b) { menus.sheets(b); }, "sh-tablist");
  tabListBtn.setAttribute("aria-haspopup", "menu");
  var statsEl = h("div", { "class": "sh-stats", "aria-live": "off" });
  var pill = h("span", { "class": "sh-pill", role: "status", title: T.working, text: T.working, hidden: true });
  var aggBtn = h("button", { type: "button", "class": "sh-agg", "aria-haspopup": "menu", title: T.aggPick, hidden: true });
  var AGGS = ["sum", "avg", "min", "max", "count"], aggNow = null;
  var rowsEl = h("span", { "class": "sh-rowsn", role: "status", hidden: true });
  statsEl.append(rowsEl, aggBtn);
  function statNum(v) {
    if (F && F.format) { try { return F.format(Math.round(v * 1e6) / 1e6, null, L); } catch (e) {} }
    return fmtNum.format(Math.round(v * 1e6) / 1e6);
  }
  // One aggregate of the selection as text; null when it has no numbers to give it.
  function aggText(a) {
    var g = aggNow;
    if (!g) return null;
    if (a === "count") return String(g.cnt);
    if (!g.n) return null;
    return statNum(a === "sum" ? g.sum : a === "avg" ? g.sum / g.n : a === "min" ? g.min : g.max);
  }
  aggBtn.addEventListener("click", function () {
    if (!aggNow) return;
    kit.menu(aggBtn, AGGS.map(function (a) {
      var v = aggText(a);
      return { on: a === prefs.agg, label: T[a] + (v === null ? "" : ": " + v), onClick: function () { setPref("agg", a); stats(); aggBtn.focus(); } };
    }));
  });
  // Under a filter the hidden rows count for nothing.
  function stats() {
    if (C.thumb) return;
    var s = S(), R = selR(), u = used(s), g = { sum: 0, n: 0, cnt: 0, min: Infinity, max: -Infinity };
    R.r2 = Math.min(R.r2, u.r); R.c2 = Math.min(R.c2, u.c);
    function one(k) {
      var v = valueOf(s, k);
      if (v === null || v === "") return;
      g.cnt++;
      if (typeof v === "number") { g.sum += v; g.n++; if (v < g.min) g.min = v; if (v > g.max) g.max = v; }
    }
    if (multi() && R.r2 >= R.r1 && R.c2 >= R.c1) {
      var P = sortedMany() ? selPlaces() : null, on = function (r) { return !hid(s, r) && (!P || placeOf(r) >= P[0] && placeOf(r) <= P[1]); };
      var pv = pivots(s).length > 0;
      if (pv || area(R) <= Object.keys(s.cells).length) eachIn(R, function (r, c, k) { if ((s.cells[k] !== undefined || pv) && on(r)) one(k); });
      else for (var k in s.cells) { var p = parseKey(k); if (p && inR(R, p.r, p.c) && on(p.r)) one(k); }
    }
    aggNow = g.cnt > 1 || g.n > 0 && multi() ? g : null;
    if (aggNow) {
      var a = AGGS.indexOf(prefs.agg) >= 0 ? prefs.agg : "sum", v = aggText(a);
      if (v === null) { a = "count"; v = String(g.cnt); }
      var html = kit.esc(T[a]) + ": <b>" + kit.esc(v) + "</b>" + CARET;
      if (aggBtn._t !== html) { aggBtn.innerHTML = html; aggBtn._t = html; }
    }
    if (aggBtn.hidden === !!aggNow) aggBtn.hidden = !aggNow;
    if (rowsEl.hidden !== (!s._fn || !!aggNow)) rowsEl.hidden = !s._fn || !!aggNow;
    if (s._fn) setText(rowsEl, fill(T.fltRows, s._fn));
    if (pill.hidden === hermesActive) pill.hidden = !hermesActive;
  }

  // ------------------------------------------------------------------ sheet tabs: switch, add, rename inline, delete, reorder
  function switchTo(i) {
    i = clamp(i, 0, book.length - 1);
    if (ed) commitEdit(0, 0);
    if (preview) closePreview();
    var old = book[cur];
    if (old) old._spot = { sr: sr, sc: sc, er: er, ec: ec, selMode: selMode, sl: grid.scrollLeft, st: grid.scrollTop };
    cur = i;
    var s = book[cur], v = s._spot || { sr: 0, sc: 0, er: 0, ec: 0, selMode: "cells", sl: 0, st: 0 };
    sr = v.sr; sc = v.sc; er = v.er; ec = v.ec; selMode = v.selMode;
    nRows = 50; nCols = 26;
    refresh();
    grid.scrollLeft = v.sl; grid.scrollTop = v.st; sl = grid.scrollLeft; st = grid.scrollTop; translate(); renderAll(true);
    drawTabs(); afterSel();
  }
  function isHiddenTab(s) { return !!s.look.hidden_sheet; }
  function hiddenNow() { return book.filter(isHiddenTab).map(function (s) { return s.id; }).join(); }
  /** The sheet at i, or the nearest one in view. */
  function seenTab(i) {
    for (var d = 0; d < book.length; d++) { if (book[i + d] && !isHiddenTab(book[i + d])) return i + d; if (book[i - d] && !isHiddenTab(book[i - d])) return i - d; }
    return i;
  }
  /** The sheet in view was hidden: the nearest other one. */
  function leaveHiddenTab() { if (isHiddenTab(book[cur]) && seenTab(cur) !== cur) switchTo(seenTab(cur)); }
  function hideSheet(s, on) {
    commitIfEditing();
    if (ro() || on && book.filter(function (x) { return !isHiddenTab(x); }).length < 2) return;
    var ops = lookOps(s, { hidden_sheet: on ? true : null });
    doEdit(s, [ops[0]], [ops[1]]);
    if (on) leaveHiddenTab(); else switchTo(book.indexOf(s));
    grid.focus();
  }
  var dragTab = null, hiddenTabs = "", renaming = false;
  function drawTabs() {
    if (C.thumb || renaming) return;  // a name being typed: drawn when it is done
    tabsEl.innerHTML = ""; hiddenTabs = hiddenNow();
    book.forEach(function (s, i) {
      if (isHiddenTab(s)) return;
      // data-id: a comment's pin on the tab finds it again, drawn anew (the bridge's follow)
      var b = h("button", { type: "button", role: "tab", "class": "sh-tab" + (i === cur ? " on" : ""), "aria-selected": i === cur ? "true" : "false", title: s.name, "data-i": i, "data-id": "tab:" + s.id, "data-comment-on": "" },
        [s.look.protect === true ? h("i", { "class": "sh-tablock", html: kit.icon("lock"), "aria-hidden": "true" }) : null, h("span", { text: s.name })]);
      b.addEventListener("click", function () { if (dragTab && dragTab.moved) return; if (i !== cur) switchTo(i); });
      b.addEventListener("dblclick", function () { if (!ro()) renameInline(b, s); });
      b.addEventListener("contextmenu", function (e) { e.preventDefault(); menus.tab(b, s); });
      b.addEventListener("keydown", function (e) { if (e.key === "F2" && !ro()) { e.preventDefault(); renameInline(b, s); } });
      b.addEventListener("pointerdown", function (e) {
        if (e.button !== 0 || ro()) return;
        dragTab = { s: s, x: e.clientX, moved: false, b: b };
      });
      tabsEl.appendChild(b);
      if (i === cur && editable) {  // its menu, for the pointer (the menu key opens it on the tab)
        var caret = h("span", { "class": "sh-tabcaret", "aria-hidden": "true", html: CARET });
        caret.addEventListener("click", function (e) { e.stopPropagation(); menus.tab(b, s); });
        b.appendChild(caret);
      }
    });
    var on = tabsEl.querySelector(".sh-tab.on");
    if (on && on.scrollIntoView) on.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  /** The place in the workbook of the t-th tab shown (past the last one: the end). */
  function tabPlace(t) { var b = tabsEl.querySelectorAll(".sh-tab")[t]; return b ? +b.getAttribute("data-i") : book.length; }
  function tabTarget(x) {
    var bs = tabsEl.querySelectorAll(".sh-tab"), t = bs.length - 1;
    for (var i = 0; i < bs.length; i++) { var r = bs[i].getBoundingClientRect(); if (x < r.left + r.width / 2) { t = i; break; } else t = i + 1; }
    return t;
  }
  document.addEventListener("pointermove", function (e) {
    if (!dragTab) return;
    if (!dragTab.moved && Math.abs(e.clientX - dragTab.x) < 6) return;
    dragTab.moved = true;
    var t = tabTarget(e.clientX), bs = tabsEl.querySelectorAll(".sh-tab");
    [].forEach.call(bs, function (b, i) { b.classList.toggle("drop-l", i === t); b.classList.toggle("drop-r", t === bs.length && i === bs.length - 1); });
  });
  document.addEventListener("pointerup", function (e) {
    if (!dragTab) return;
    var d = dragTab;
    if (d.moved) {
      var t = tabPlace(tabTarget(e.clientX)), from = book.indexOf(d.s);
      if (t > from) t--;
      [].forEach.call(tabsEl.querySelectorAll(".sh-tab"), function (b) { b.classList.remove("drop-l", "drop-r"); });
      if (t !== from) moveSheet(d.s, t);
      setTimeout(function () { dragTab = null; }, 0);
    } else dragTab = null;
  });
  function renameInline(b, s) {
    var input = h("input", { type: "text", value: s.name, "data-most": "40", "aria-label": T.rename });
    b.innerHTML = ""; b.appendChild(input);
    renaming = true;
    input.focus(); input.select();
    var done = false, was = s.name;
    function finish(save) {
      if (done) return; done = true; renaming = false;
      var v = input.value.trim();
      drawTabs();
      if (save && v && v !== was && byId(s.id)) renameSheet(s, v);
      grid.focus();
    }
    input.addEventListener("keydown", function (e) { e.stopPropagation(); if (e.key === "Enter") finish(true); else if (e.key === "Escape") finish(false); });
    input.addEventListener("blur", function () { finish(true); });
    input.giveTyped = function () { if (input.value.trim()) renameSheet(s, input.value); };
    input.addEventListener("click", function (e) { e.stopPropagation(); });
  }
  function drawFoot() { stats(); }

  // ------------------------------------------------------------------ view: zoom, formulas shown, layout, theme (this viewer's own, kept in localStorage when there is one)
  var PREF_KEY = "hermes-sheet-view", ZOOMS = [50, 75, 100, 125, 150, 200];
  var prefs = { zoom: 100, fx: false, compact: false, theme: "auto", agg: "sum" };
  if (!C.thumb) {
    try {
      var p0 = JSON.parse(localStorage.getItem(PREF_KEY) || "null");
      if (p0 && typeof p0 === "object") {
        if (ZOOMS.indexOf(p0.zoom) >= 0) prefs.zoom = p0.zoom;
        prefs.fx = p0.fx === true; prefs.compact = p0.compact === true;
        if (p0.theme === "light" || p0.theme === "dark") prefs.theme = p0.theme;
        if (AGGS.indexOf(p0.agg) >= 0) prefs.agg = p0.agg;
      }
    } catch (e) {}
  }
  function setPref(k, v) {
    prefs[k] = v;
    try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch (e) {}
  }
  // The grid's measures follow the zoom and the layout: every position is computed from these, so
  // the panes, the headers and the editor stay aligned at any zoom.
  function applyMetrics() {
    var de = document.documentElement;
    ZM = prefs.zoom / 100; showFx = prefs.fx;
    RH = HH = Math.round((prefs.compact ? 20 : 28) * ZM); HW = Math.round(47 * ZM); GW = GH = 0;  // layout adds the strips
    de.style.setProperty("--sh-z", String(ZM)); de.style.setProperty("--sh-rh", RH + "px");
    de.classList.toggle("sh-compact", prefs.compact);
  }
  // A view setting changed: the cell at the top left stays there.
  function setView(k, v) {
    if (prefs[k] === v) return;
    commitIfEditing();
    var place = placeAt(st), col = colAt(FW + sl);
    setPref(k, v);
    applyMetrics();
    layout();
    grid.scrollTop = topOf(place); grid.scrollLeft = Math.max(0, colX[col] - FW);
    refresh();
    sayViewCommands();
  }
  function zoomStep(d) { var i = ZOOMS.indexOf(prefs.zoom); setView("zoom", ZOOMS[clamp((i < 0 ? 2 : i) + d, 0, ZOOMS.length - 1)]); }
  function toggleFx() { setView("fx", !prefs.fx); }
  // The sheet's own theme: "auto" follows the host; light or dark sets the page's mode and puts the
  // host's colours aside (they belong to the host's mode) until the choice is Automatic again.
  var THEME_VARS = ["--color-bg", "--color-panel", "--color-fg", "--color-fg-secondary", "--color-fg-muted", "--color-border-line", "--color-border-strong",
    "--color-hover", "--color-bad", "--color-ok", "--color-warn", "--color-elevated"];
  var hostAttr = document.documentElement.getAttribute("data-theme"), themeStash = null, themeObs = null;
  function applyTheme() {
    var de = document.documentElement, want = prefs.theme, known = (kit.hostTheme && kit.hostTheme() || {}).mode || hostAttr;
    var hostMode = known || (window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    if (want !== "auto" && want !== hostMode) {
      themeStash = themeStash || {};
      THEME_VARS.forEach(function (n) { var v = de.style.getPropertyValue(n); if (v) { themeStash[n] = v; de.style.removeProperty(n); } });
      de.setAttribute("data-theme", want);
    } else {
      if (themeStash) { for (var k in themeStash) if (!de.style.getPropertyValue(k)) de.style.setProperty(k, themeStash[k]); themeStash = null; }
      if (want !== "auto") de.setAttribute("data-theme", want);
      else if (known) de.setAttribute("data-theme", known);
      else de.removeAttribute("data-theme");
    }
    bodyFont = null;
    if (themeObs) themeObs.takeRecords();
  }
  if (!C.thumb && window.MutationObserver) {
    // the host's theme arriving later (kit.js writes the mode and the colours) goes under the viewer's choice
    themeObs = new MutationObserver(function () {
      bodyFont = null;
      var a = document.documentElement.getAttribute("data-theme");
      if (prefs.theme === "auto") { hostAttr = a; return; }
      if (a !== prefs.theme) hostAttr = a;
      applyTheme();
    });
    themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "style"] });
  }
  // What the host's title menu lists for this page (its View commands, "history" a row of its own there); without such a
  // host the toolbar's "…" holds them. Each says its key, where it has one.
  function viewItems() {
    var zoom = function (id, label, keys, step) { return { id: id, label: label, keys: keys, icon: id, disabled: step < 0 ? prefs.zoom <= ZOOMS[0] : prefs.zoom >= ZOOMS[ZOOMS.length - 1], onClick: function () { zoomStep(step); } }; };
    return [zoom("zoomOut", T.zoomOut, "Ctrl+-", -1), zoom("zoomIn", T.zoomIn, "Ctrl+=", 1), { id: "zoom100", label: T.zoomFull, keys: "Ctrl+0", on: prefs.zoom === 100, onClick: function () { setView("zoom", 100); } },
      { id: "formulas", label: T.showFx, keys: "Ctrl+`", on: prefs.fx, onClick: toggleFx }, { id: "compact", label: T.compact, on: prefs.compact, onClick: function () { setView("compact", !prefs.compact); } }].concat(
      [["auto", T.themeAuto], ["light", T.themeLight], ["dark", T.themeDark]].map(function (x) { return { id: "theme-" + x[0], label: T.theme + ": " + x[1], on: prefs.theme === x[0], onClick: function () { setPref("theme", x[0]); applyTheme(); sayViewCommands(); } }; }),
      app.canHistory() ? [{ id: "history", label: T.hist, icon: "history", onClick: function () { cards.history(); } }] : [],
      editable ? [{ id: "import-new", label: T.impNew, icon: "upload", onClick: function () { pickImport("new"); } }, { id: "import-replace", label: T.impReplace, icon: "upload", onClick: function () { pickImport("replace"); } }] : []);
  }
  var viewSaid = "", exportList = [{ id: "xlsx", label: T.xlsx, run: exportXlsx }, { id: "csv", label: T.csv, run: exportCsv }];
  function sayViewCommands() {
    if (C.thumb || !hm || !hm.chrome) return;
    var commands = viewItems().map(function (x) { return { id: x.id, label: x.label, keys: x.keys, on: !!x.on, disabled: !!x.disabled }; }), said = JSON.stringify(commands);
    if (said === viewSaid) return;
    viewSaid = said;
    hm.chrome({ view: commands }).catch(function () {});
  }
  // ------------------------------------------------------------------ errors: a sentence for each, and asking Hermes to fix them (never sent unasked)
  function canFix() { return live && !!(hm.sheet && hm.sheet.ask) && !ro() && !C.thumb; }
  /** Why a cell shows an error, in a sentence. */
  function errSentence(s, k, v) {
    var i = PURE.errInfo(v && v.error, s.cells[k], FNAMES);
    return fill(T["err_" + i.kind] || T.err_other, { f: i.fn });
  }
  // The error cells of the workbook, the sheet in view first: [{s, k, code}] (at most max; n counts them all).
  function errCells(max) {
    var out = [], n = 0, order = [book[cur]].concat(book.filter(function (x, i) { return i !== cur; }));
    order.forEach(function (s) {
      var here = [];
      for (var k in s.cells) { if (!isFormula(s.cells[k])) continue; var v = valueOf(s, k); if (isErr(v)) { n++; here.push({ s: s, k: k, code: String(v.error) }); } }
      here.sort(function (a, b) { var p = parseKey(a.k), q = parseKey(b.k); return p.r - q.r || p.c - q.c; });
      out = out.concat(here);
    });
    return { list: out.slice(0, max), n: n };
  }
  // The request goes the way "Ask Hermes" does (hermes.sheet.ask); cells, formulas and codes are quoted as data.
  function askFix(cells, total) {
    if (!canFix() || !cells.length) return;
    commitIfEditing();
    var first = cells[0], lines = cells.map(function (x) { return x.s.name + "!" + x.k + ": " + String(x.s.cells[x.k]).slice(0, 200) + " -> " + x.code; });
    var text = (cells.length === 1 ? T.fixMsg1 : fill(T.fixMsgN, { n: cells.length })) + (total > cells.length ? " " + fill(T.fixMsgMore, { n: total }) : "") + "\n" + lines.join("\n");
    var sameSheet = cells.filter(function (x) { return x.s === first.s; }), R = null;
    sameSheet.forEach(function (x) { var p = parseKey(x.k); R = R ? { r1: Math.min(R.r1, p.r), c1: Math.min(R.c1, p.c), r2: Math.max(R.r2, p.r), c2: Math.max(R.c2, p.c) } : { r1: p.r, c1: p.c, r2: p.r, c2: p.c }; });
    hm.sheet.ask({ text: text.slice(0, 3500), sheet: first.s.id, tab: first.s.name, range: rangeName(R), selection: lines.join("\n").slice(0, 2000) })
      .then(function (r) { if (r && r.mode === "draft") kit.toast(T.drafted, 0, "success"); })
      .catch(function (e) { kit.toast(String(e && e.message || e), 0, "error"); });
  }
  // The bubble by an error cell: under the active one, or the one the pointer rests on.
  var errTip = h("div", { "class": "sh-errtip", role: "status", hidden: true }), errAt = null, errTimer = null;
  var errText = h("span"), errBtn = h("button", { type: "button", "class": "sh-b pri", text: T.fixAsk });
  var errAll = h("button", { type: "button", "class": "sh-b", hidden: true, onclick: function () { hideErr(); var all = errCells(8); askFix(all.list, all.n); } });
  errTip.append(errText, errBtn, errAll, barBtn(T.close, kit.icon("close"), function () { hideErr(); }));
  errBtn.addEventListener("mousedown", function (e) { e.preventDefault(); });
  errBtn.addEventListener("click", function () { var a = errAt; hideErr(); if (a) askFix([{ s: a.s, k: a.k, code: a.code }], 1); });
  if (!C.thumb) document.body.appendChild(errTip);
  function hideErr() { clearTimeout(errTimer); errAt = null; if (!errTip.hidden) errTip.hidden = true; }
  function showErr(r, c, hover) {
    var s = S(), k = key(r, c), v = valueOf(s, k);
    if (!isErr(v) || ed || pop || r >= nRows || c >= nCols) return hideErr();
    if (errAt && errAt.s === s && errAt.k === k && !errTip.hidden) { errAt.hover = hover; return; }
    errAt = { s: s, k: k, r: r, c: c, code: String(v.error), hover: hover };
    errText.textContent = errSentence(s, k, v);
    errBtn.hidden = !canFix();
    var n = canFix() ? errCells(0).n : 0;
    errAll.hidden = n < 2;
    if (n > 1) errAll.textContent = fill(T.fixAll, { n: n });
    errTip.hidden = false;
    placeErr();
  }
  // By its cell, inside the grid's own area (clear of the toolbar above and the sheet tabs below), placed again
  // whenever the grid's size or place changes (a resize left it where the cell had been, cut at the edge).
  function placeErr() {
    if (!errAt || errTip.hidden) return;
    if (errAt.s !== S()) return hideErr();
    var r = errAt.r, c = errAt.c;
    // only by a cell in view (a part of it, past the headers): never pointing at one scrolled away
    var b = cellBox(r, c), vr = vp.getBoundingClientRect(), x = vr.left + b.x;
    if (Math.min(b.x + b.w, vpW) - Math.max(b.x, HW) < 8 || Math.min(b.y + b.h, vpH) - Math.max(b.y, HH) < 4) return hideErr();
    // measured where it has the whole width (at the right edge it would be squeezed, then overrun when moved)
    errTip.style.left = "0px"; errTip.style.top = "0px";
    var w = errTip.offsetWidth, th = errTip.offsetHeight, gr = grid.getBoundingClientRect();
    var L = Math.max(0, gr.left + grid.clientLeft) + 6, Rt = Math.min(innerWidth, gr.left + grid.clientLeft + grid.clientWidth) - 6;
    var Tp = Math.max(0, gr.top + grid.clientTop) + 4, Bt = Math.min(innerHeight, gr.top + grid.clientTop + grid.clientHeight) - 4;
    var below = vr.top + b.y + b.h + 4, above = vr.top + b.y - th - 4;
    errTip.style.left = Math.max(L, Math.min(x, Rt - w)) + "px";
    errTip.style.top = (below + th <= Bt ? below : above >= Tp ? above : Math.max(Tp, Bt - th)) + "px";
  }
  function errSync() { if (C.thumb) return; if (!multi() && !ed) showErr(sr, sc, false); else hideErr(); }
  if (!C.thumb) {
    grid.addEventListener("mousemove", function (e) {
      if (drag || ed || !vp.contains(e.target)) return;
      var p = hit(e.clientX, e.clientY);
      clearTimeout(errTimer);
      if (p.r < 0 || p.c < 0) return;
      if (isErr(valueOf(S(), key(p.r, p.c)))) errTimer = setTimeout(function () { showErr(p.r, p.c, true); }, 350);
      else if (errAt && errAt.hover) errTimer = setTimeout(errSync, 250);
    });
    grid.addEventListener("mouseleave", function (e) { if (errAt && errAt.hover && !errTip.contains(e.relatedTarget)) { clearTimeout(errTimer); errTimer = setTimeout(errSync, 250); } });
    errTip.addEventListener("mouseenter", function () { clearTimeout(errTimer); });
    errTip.addEventListener("mouseleave", function () { if (errAt && errAt.hover) errTimer = setTimeout(errSync, 250); });
    // typing, scrolling or opening the editor puts the bubble away (the selection moving brings the next one)
    grid.addEventListener("keydown", function (e) { if (!/^(Shift|Control|Alt|Meta)$/.test(e.key)) hideErr(); }, true);
    // a scroll puts it away; once the grid rests it comes back by its cell, if that is still in view
    grid.addEventListener("scroll", function () { hideErr(); errTimer = setTimeout(errSync, 200); }, { passive: true });
    grid.addEventListener("dblclick", hideErr, true);
    fxTa.addEventListener("focus", hideErr);
    kit.onResize(grid, placeErr);
    window.addEventListener("resize", function () { requestAnimationFrame(placeErr); });
  }
  // ==================================================================== merged cells, borders, conditional formatting, dropdown colours
  // One block. The grid's own functions call into it (renderQ, the selection, applyLocal).
  var T2 = pickLang({
    en: { cfTitle: "Conditional formatting", borders: "Borders", merge: "Merge cells", unmerge: "Unmerge cells",
      mergeNeeds: "Select two or more cells to merge",
      bAll: "All borders", bInner: "Inner borders", bHorizontal: "Horizontal inner borders", bVertical: "Vertical inner borders", bOuter: "Outer border",
      bLeft: "Left border", bTop: "Top border", bRight: "Right border", bBottom: "Bottom border", bNone: "No borders",
      cfNone: "No rules on this sheet yet. A rule colours the cells that meet a condition.", cfHighlight: "Highlight", cfScale: "Colour scale",
      cfApplies: "Applies to", cfUseSel: "Use the selection", cfWhen: "Format cells if the value", cfAndCol: "And", cfAddAnd: "And another column",
      cfNoAnd: "Remove the second condition", cfFormat: "Format", cfFill: "Fill", cfText: "Text", cfBold: "Bold", cfStrike: "Strikethrough", cfNoColor: "None",
      cfLow: "Low", cfMid: "Midpoint", cfHigh: "High", cfDelete: "Delete rule", cfRules: "Rules", 
      cfBadRange: "Enter a range like C2:C20", cfBadFormula: "Enter a formula like =C2>10", cfNeedsValue: "Enter a value to compare with",
      cfNoFormat: "Pick a format", cfMax: "A sheet holds at most 50 rules", cfCell: "Cell", cfAndWord: "and", cfValue: "Value", cfTo: "and", cfFormula: "Formula",
      opIs: "is", opNot: "is not", opGt: "is greater than", opLt: "is less than", opBetween: "is between", opContains: "contains", opBlank: "is blank",
      opFilled: "is not blank", opBefore: "is before today", opAfter: "is after today", opCustom: "Custom formula",
      fRed: "Red", fOrange: "Orange", fGreen: "Green", fBlue: "Blue",
      ddOpt: "Option", ddAdd: "Add option", ddPresets: "Presets", ddRename: "Name", ddColor: "Colour", ddNoColor: "No colour", ddDelOpt: "Delete option", ddNewPh: "New option",
      pStatus: "Status", pPriority: "Priority", pYesNo: "Yes / No", pApproval: "Approval",
      pTodo: "To do", pDoing: "In progress", pDone: "Done", pLow: "Low", pMedium: "Medium", pHigh: "High", pYes: "Yes", pNo: "No",
      pPending: "Pending", pApproved: "Approved", pRejected: "Rejected",
      c_gray: "Gray", c_red: "Red", c_orange: "Orange", c_yellow: "Yellow", c_green: "Green", c_teal: "Teal", c_blue: "Blue", c_purple: "Purple", c_magenta: "Magenta" },
    hu: { cfTitle: "Feltételes formázás", borders: "Szegélyek", merge: "Cellák egyesítése", unmerge: "Egyesítés megszüntetése",
      mergeNeeds: "Az egyesítéshez jelölj ki legalább két cellát",
      bAll: "Minden szegély", bInner: "Belső szegélyek", bHorizontal: "Vízszintes belső szegélyek", bVertical: "Függőleges belső szegélyek", bOuter: "Külső szegély",
      bLeft: "Bal szegély", bTop: "Felső szegély", bRight: "Jobb szegély", bBottom: "Alsó szegély", bNone: "Nincs szegély",
      cfNone: "Ezen a munkalapon még nincs szabály. Egy szabály kiszínezi a feltételnek megfelelő cellákat.", cfHighlight: "Kiemelés", cfScale: "Színskála",
      cfApplies: "Tartomány", cfUseSel: "A kijelölés használata", cfWhen: "Formázás, ha az érték", cfAndCol: "És", cfAddAnd: "És egy másik oszlop",
      cfNoAnd: "Második feltétel törlése", cfFormat: "Formátum", cfFill: "Kitöltés", cfText: "Szöveg", cfBold: "Félkövér", cfStrike: "Áthúzott", cfNoColor: "Nincs",
      cfLow: "Alsó", cfMid: "Középpont", cfHigh: "Felső", cfDelete: "Szabály törlése", cfRules: "Szabályok", 
      cfBadRange: "Adj meg egy tartományt, például C2:C20", cfBadFormula: "Adj meg egy képletet, például =C2>10", cfNeedsValue: "Adj meg egy értéket az összehasonlításhoz",
      cfNoFormat: "Válassz formátumot", cfMax: "Egy munkalapon legfeljebb 50 szabály lehet", cfCell: "Cella", cfAndWord: "és", cfValue: "Érték", cfTo: "és", cfFormula: "Képlet",
      opIs: "egyenlő", opNot: "nem egyenlő", opGt: "nagyobb, mint", opLt: "kisebb, mint", opBetween: "a két érték között van", opContains: "tartalmazza", opBlank: "üres",
      opFilled: "nem üres", opBefore: "a mai nap előtti", opAfter: "a mai nap utáni", opCustom: "Egyéni képlet",
      fRed: "Piros", fOrange: "Narancs", fGreen: "Zöld", fBlue: "Kék",
      ddOpt: "Elem", ddAdd: "Új elem", ddPresets: "Kész listák", ddRename: "Név", ddColor: "Szín", ddNoColor: "Nincs szín", ddDelOpt: "Elem törlése", ddNewPh: "Új elem",
      pStatus: "Állapot", pPriority: "Prioritás", pYesNo: "Igen / Nem", pApproval: "Jóváhagyás",
      pTodo: "Teendő", pDoing: "Folyamatban", pDone: "Kész", pLow: "Alacsony", pMedium: "Közepes", pHigh: "Magas", pYes: "Igen", pNo: "Nem",
      pPending: "Függőben", pApproved: "Jóváhagyva", pRejected: "Elutasítva",
      c_gray: "Szürke", c_red: "Piros", c_orange: "Narancs", c_yellow: "Sárga", c_green: "Zöld", c_teal: "Türkiz", c_blue: "Kék", c_purple: "Lila", c_magenta: "Magenta" }
  }, L);
  Object.keys(T2).forEach(function (k) { if (T[k] == null) T[k] = T2[k]; });

  // ---- merges
  // s.merges: ranges ("A1:C1"); a merged cell holds content in its top-left cell only, and is one cell
  // to the selection, the keyboard and the editor. The boxes are parsed once for each list.
  function mgBoxes(s) {
    var m = s._mg;
    if (!m || m.src !== s.merges) m = s._mg = { src: s.merges, boxes: (s.merges || []).map(parseRange).filter(Boolean) };
    return m.boxes;
  }
  function mergeAt(s, r, c) {
    if (!s.merges || !s.merges.length) return null;
    for (var b = mgBoxes(s), i = 0; i < b.length; i++) if (r >= b[i].r1 && r <= b[i].r2 && c >= b[i].c1 && c <= b[i].c2) return b[i];
    return null;
  }
  function covered(s, r, c) { var m = mergeAt(s, r, c); return !!m && (m.r1 !== r || m.c1 !== c); }
  function mgTouch(b, R) { return !(b.r2 < R.r1 || b.r1 > R.r2 || b.c2 < R.c1 || b.c1 > R.c2); }
  // The merged cells a pane's window shows (rr: places, cc: columns), or null.
  function mgIn(s, rr, cc) {
    if (!s.merges || !s.merges.length) return null;
    var W = { r1: S()._order ? 0 : rowOf(rr[0]), r2: S()._order ? MAXR : rowOf(rr[1]), c1: cc[0], c2: cc[1] }, out = null;
    for (var b = mgBoxes(s), i = 0; i < b.length; i++) if (mgTouch(b[i], W)) (out = out || []).push(b[i]);
    return out;
  }
  function mgHit(vm, r, c) {
    for (var i = 0; i < vm.length; i++) if (r >= vm[i].r1 && r <= vm[i].r2 && c >= vm[i].c1 && c <= vm[i].c2) return vm[i];
    return null;
  }
  // A cell's box in viewport pixels, the whole merged cell when it is one.
  function mBox(r, c) {
    var m = mergeAt(S(), r, c);
    if (!m) return cellBox(r, c);
    var b = cellBox(m.r1, m.c1);
    b.w = colX[Math.min(m.c2 + 1, nCols)] - colX[m.c1]; b.h = rowY(m.r2 + 1) - rowY(m.r1);
    return b;
  }
  // The selection after any change: the active cell is a merged cell's top-left one, and the selection
  // holds the whole of every merged cell it reaches into.
  function snapSel() {
    var s = S();
    if (!s.merges || !s.merges.length || selMode !== "cells") return;
    var m = mergeAt(s, sr, sc), one = sr === er && sc === ec;
    if (m) { sr = m.r1; sc = m.c1; if (one) { er = m.r2; ec = m.c2; } }
    var R = { r1: Math.min(sr, er), c1: Math.min(sc, ec), r2: Math.max(sr, er), c2: Math.max(sc, ec) }, b = mgBoxes(s), grew = true, any = false;
    while (grew) {
      grew = false;
      for (var i = 0; i < b.length; i++) {
        var x = b[i];
        if (!mgTouch(x, R)) continue;
        if (x.r1 < R.r1) { R.r1 = x.r1; grew = true; } if (x.r2 > R.r2) { R.r2 = x.r2; grew = true; }
        if (x.c1 < R.c1) { R.c1 = x.c1; grew = true; } if (x.c2 > R.c2) { R.c2 = x.c2; grew = true; }
      }
      any = any || grew;
    }
    if (!any) return;
    var top = sr === R.r1, left = sc === R.c1, bottom = sr === R.r2, right = sc === R.c2;
    if ((top || bottom) && (left || right)) { er = top ? R.r2 : R.r1; ec = left ? R.c2 : R.c1; }
    else { sr = R.r1; sc = R.c1; er = R.r2; ec = R.c2; }  // the anchor is no corner any more: the top-left cell is
  }
  // One step from a cell, leaving the merged cell it is in by the side the step points to.
  function stepOut(r, c, dr, dc) {
    var m = mergeAt(S(), r, c);
    if (m) { if (dr > 0) r = m.r2; else if (dr < 0) r = m.r1; if (dc > 0) c = m.c2; else if (dc < 0) c = m.c1; }
    return [dr ? stepRow(r, dr) : r, dc ? stepCol(c, dc) : c];
  }
  function mgApply(s, R) {
    var keep = s.merges.filter(function (m) { var b = parseRange(m); return !b || !(b.r1 >= R.r1 && b.r2 <= R.r2 && b.c1 >= R.c1 && b.c2 <= R.c2); });
    for (var k in s.cells) {
      var p = parseKey(k);
      if (p && inR(R, p.r, p.c) && (p.r !== R.r1 || p.c !== R.c1)) { delete s.cells[k]; delete s.vals[k]; touch(s, k); usedAfter(s, p.r, p.c, false); }
    }
    s.merges = keep.concat([rangeName(R)]);
  }
  function selBox() { var R = selR(); return { r1: R.r1, c1: R.c1, r2: Math.min(R.r2, MAXR - 1), c2: Math.min(R.c2, MAXC - 1) }; }
  function canUnmerge() { var s = S(), R = selR(); return !!(s.merges && s.merges.length) && mgBoxes(s).some(function (b) { return mgTouch(b, R); }); }
  // Merge the selection: the top-left cell's content stays, the rest is emptied (undo brings it back).
  function mergeSel() {
    commitIfEditing();
    if (ro() || !oneBlock()) return;
    var s = S(), R = selMode === "cells" ? selBox() : selUsed();  // whole rows or columns: as far as the data goes
    if (area(R) < 2 || area(R) > 200000) return kit.toast(T.mergeNeeds);
    var inside = s.merges.filter(function (m) { var b = parseRange(m); return b && mgTouch(b, R); }), old = oldMatrix(s, R);
    if (inside.length === 1 && inside[0] === rangeName(R)) return;
    var inv = old ? [{ op: "unmerge", range: rangeName(R) }, { op: "set", range: key(R.r1, R.c1), values: old }].concat(inside.map(function (m) { return { op: "merge", range: m }; })) : null;
    doEdit(s, [{ op: "merge", range: rangeName(R) }], inv);
    sr = R.r1; sc = R.c1; er = R.r2; ec = R.c2; afterSel();
  }
  function unmergeSel() {
    commitIfEditing();
    if (ro() || !oneBlock()) return;
    var s = S(), R = selBox(), hitM = s.merges.filter(function (m) { var b = parseRange(m); return b && mgTouch(b, R); });
    if (!hitM.length) return;
    doEdit(s, [{ op: "unmerge", range: rangeName(R) }], hitM.map(function (m) { return { op: "merge", range: m }; }));
    afterSel();
  }

  // ---- borders
  // fmt.bd: the edges a cell draws, of "tblr" (thin, in the theme's line colour). A cell's right and
  // bottom lines are its own box's; its top and left ones are drawn by the cells above and to the
  // left (as their bottom and right), so two cells sharing a line draw it once.
  function hasBd(s) {
    if (s._bd === undefined) { s._bd = false; for (var k in s.fmt) if (s.fmt[k].bd) { s._bd = true; break; } }
    return s._bd;
  }
  function bdOf(s, r, c) { var f = r >= 0 && c >= 0 ? s.fmt[key(r, c)] : null; return f && f.bd || ""; }
  function bdInk(s, r, c) { var f = s.fmt[key(r, c)]; return (f.border_width || 1) + "px solid " + (f.border_color || "var(--sh-bd)") + ";"; }
  function bdCss(s, mg, r, c) {
    var r1 = mg ? mg.r1 : r, c1 = mg ? mg.c1 : c, r2 = mg ? mg.r2 : r, c2 = mg ? mg.c2 : c, own = bdOf(s, r1, c1), css = "";
    if (bdOf(s, r1, c2).indexOf("r") >= 0) css += "border-right:" + bdInk(s, r1, c2); else if (bdOf(s, r1, c2 + 1).indexOf("l") >= 0) css += "border-right:" + bdInk(s, r1, c2 + 1);
    if (bdOf(s, r2, c1).indexOf("b") >= 0) css += "border-bottom:" + bdInk(s, r2, c1); else if (bdOf(s, r2 + 1, c1).indexOf("t") >= 0) css += "border-bottom:" + bdInk(s, r2 + 1, c1);
    if (r1 === 0 && own.indexOf("t") >= 0) css += "border-top:" + bdInk(s, r1, c1);
    if (c1 === 0 && own.indexOf("l") >= 0) css += "border-left:" + bdInk(s, r1, c1);
    return css;
  }
  // A range's border preset as the edges of its cells, as the server resolves it (sheets.py _apply_border).
  function bdLocal(fmt, kind, R) {
    function put(r, c, add, drop) {
      if (r < 0 || c < 0 || r >= MAXR || c >= MAXC) return;
      var k = key(r, c), f = fmt[k], have = f && f.bd || "", bd = "";
      for (var i = 0; i < 4; i++) { var ch = "tblr".charAt(i); if ((have.indexOf(ch) >= 0 || add.indexOf(ch) >= 0) && drop.indexOf(ch) < 0) bd += ch; }
      if (bd === have) return;
      if (!f) f = fmt[k] = {};
      if (bd) f.bd = bd; else { delete f.bd; if (!Object.keys(f).length) delete fmt[k]; }
    }
    var r, c;
    if (kind === "none") {
      for (r = R.r1; r <= R.r2; r++) { for (c = R.c1; c <= R.c2; c++) put(r, c, "", "tblr"); put(r, R.c1 - 1, "", "r"); put(r, R.c2 + 1, "", "l"); }
      for (c = R.c1; c <= R.c2; c++) { put(R.r1 - 1, c, "", "b"); put(R.r2 + 1, c, "", "t"); }
      return;
    }
    for (r = R.r1; r <= R.r2; r++) for (c = R.c1; c <= R.c2; c++) {
      var e = "";
      if (kind === "all") e = "tblr";
      else if (kind === "inner" || kind === "horizontal" || kind === "vertical")
        e = (kind !== "vertical" ? (r > R.r1 ? "t" : "") + (r < R.r2 ? "b" : "") : "") + (kind !== "horizontal" ? (c > R.c1 ? "l" : "") + (c < R.c2 ? "r" : "") : "");
      else e = ((kind === "outer" || kind === "top") && r === R.r1 ? "t" : "") + ((kind === "outer" || kind === "bottom") && r === R.r2 ? "b" : "") +
        ((kind === "outer" || kind === "left") && c === R.c1 ? "l" : "") + ((kind === "outer" || kind === "right") && c === R.c2 ? "r" : "");
      if (e) put(r, c, e, "");
    }
  }
  var BD_KINDS = [["all", "bAll"], ["inner", "bInner"], ["horizontal", "bHorizontal"], ["vertical", "bVertical"], ["outer", "bOuter"],
    ["left", "bLeft"], ["top", "bTop"], ["right", "bRight"], ["bottom", "bBottom"], ["none", "bNone"]];
  var BD_PATH = { all: "M3 3h18v18H3zM12 3v18M3 12h18", inner: "M12 3v18M3 12h18", horizontal: "M3 12h18", vertical: "M12 3v18", outer: "M3 3h18v18H3z",
    left: "M3 3v18", top: "M3 3h18", right: "M21 3v18", bottom: "M3 21h18", none: "" };
  function bdIcon(kind) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><path d="M3 3h18v18H3zM12 3v18M3 12h18" stroke-width="1" stroke-dasharray="1.5 2.6" opacity=".5"/>' +
      (BD_PATH[kind] ? '<path d="' + BD_PATH[kind] + '" stroke-width="2" stroke-linecap="square"/>' : "") + "</svg>";
  }
  /** pen: the lines' {color (null: the theme's), width}. */
  function setBorder(kind, pen) {
    commitIfEditing();
    if (ro()) return;
    var s = S(), R = selBox();
    // "none" also takes the facing edges of the cells around: undo brings those back too
    var G = kind === "none" ? { r1: Math.max(0, R.r1 - 1), c1: Math.max(0, R.c1 - 1), r2: Math.min(MAXR - 1, R.r2 + 1), c2: Math.min(MAXC - 1, R.c2 + 1) } : R;
    var lines = { border_color: kind === "none" ? null : pen.color, border_width: kind === "none" || pen.width === 1 ? null : pen.width };
    doEdit(s, [{ op: "format", range: rangeName(R), border: kind }, fmtOp(R, lines)], invFmt(s, G, ["bd", "border_color", "border_width"]));
  }
  function popAtCell(el) {
    var b = mBox(sr, sc), vr = vp.getBoundingClientRect(), top = vr.top + b.y + b.h + 4;
    el.style.left = Math.max(8, Math.min(vr.left + b.x, innerWidth - el.offsetWidth - 8)) + "px";
    el.style.top = Math.max(8, top + el.offsetHeight > innerHeight - 8 ? vr.top + b.y - el.offsetHeight - 4 : top) + "px";
  }

  // ---- conditional formatting
  // s.rules: [{range, if: "=formula", bg, fg, bold, strike} | {range, scale: [low, (mid,) high]}]. A rule's formula is
  // written for its range's top-left cell and shifted for the others; later rules win, and all win over the
  // cell's own format. Only the cells drawn are computed, and kept until a value changes (cfGen).
  function cfState(s) {
    var st = s._cf;
    if (!st || st.src !== s.rules) {
      st = s._cf = { src: s.rules, gen: -1, cache: null, rules: [] };
      s.rules.forEach(function (r) { var R = r && parseRange(r.range); if (R) st.rules.push({ R: R, rule: r, stat: null }); });
    }
    if (st.gen !== cfGen) { st.gen = cfGen; st.cache = Object.create(null); st.rules.forEach(function (x) { x.stat = null; }); }
    return st;
  }
  // What the rules give a cell: {bg, fg, bold, strike} or null.
  function cfAt(s, r, c, k) {
    var st = cfState(s), hitC = st.cache[k];
    if (hitC !== undefined) return hitC || null;
    var out = null;
    for (var i = 0; i < st.rules.length; i++) {
      var x = st.rules[i], ru = x.rule;
      if (!inR(x.R, r, c)) continue;
      if (ru.scale) { var col = cfScaleAt(s, x, k); if (col) (out = out || {}).bg = col; }
      else if (ru.bar) { var n = cfNum(valueOf(s, k)), hi = n === null ? 0 : cfStat(s, x).hi; if (hi > 0) (out = out || {}).bar = { color: ru.bar, share: Math.round(clamp(n / hi, 0, 1) * 100) }; }
      else if (cfTrue(s, x, r, c, k)) {
        out = out || {};
        if (ru.bg) out.bg = ru.bg; if (ru.fg) out.fg = ru.fg; if (ru.bold) out.bold = true; if (ru.strike) out.strike = true;
      }
    }
    st.cache[k] = out || 0;
    return out;
  }
  function cfMix(f, x) {
    if (!x) return f;
    var o = {}, k;
    for (k in f || {}) o[k] = f[k];
    for (k in x) o[k] = x[k];
    return o;
  }
  function cfTrue(s, x, r, c, k) {
    if (!wb || !wb.evalAt) return false;
    var f = x.rule["if"], dr = r - x.R.r1, dc = c - x.R.c1, v;
    try { v = wb.evalAt(s.name, k, dr || dc ? shift(f, dr, dc) : f); } catch (e) { return false; }
    return v === true || typeof v === "number" && v !== 0;
  }
  function cfNum(v) { return typeof v === "number" ? v : isDate(v) && F && F.toSerial ? F.toSerial(v) : null; }
  // The lowest, middle and highest number of a colour scale's range.
  function cfStat(s, x) {
    if (x.stat) return x.stat;
    var xs = [], R = x.R, k, p, n;
    for (k in s.cells) { p = parseKey(k); if (p && inR(R, p.r, p.c)) { n = cfNum(valueOf(s, k)); if (n !== null) xs.push(n); } }
    xs.sort(function (a, b) { return a - b; });
    var h2 = xs.length >> 1;
    return (x.stat = xs.length ? { lo: xs[0], hi: xs[xs.length - 1], mid: xs.length % 2 ? xs[h2] : (xs[h2 - 1] + xs[h2]) / 2 } : { none: true });
  }
  function hexMix(a, b, t) {
    var x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16), out = "#";
    t = clamp(t, 0, 1);
    for (var sft = 16; sft >= 0; sft -= 8) { var v = Math.round((x >> sft & 255) + ((y >> sft & 255) - (x >> sft & 255)) * t).toString(16); out += v.length < 2 ? "0" + v : v; }
    return out;
  }
  function cfScaleAt(s, x, k) {
    var n = cfNum(valueOf(s, k)), cs = x.rule.scale;
    if (n === null) return null;
    var st = cfStat(s, x);
    if (st.none) return null;
    if (st.hi === st.lo) return cs[0];
    if (cs.length === 2) return hexMix(cs[0], cs[1], (n - st.lo) / (st.hi - st.lo));
    return n <= st.mid ? hexMix(cs[0], cs[1], st.mid === st.lo ? 1 : (n - st.lo) / (st.mid - st.lo)) : hexMix(cs[1], cs[2], st.hi === st.mid ? 1 : (n - st.mid) / (st.hi - st.mid));
  }

  // A condition of the builder <-> the formula it stands for. ref: "C3" (the range's first cell) or "$D3" (another column of the row).
  var CF_OPS = ["is", "not", "gt", "lt", "between", "contains", "blank", "filled", "before", "after"];
  var CF_OPT = { is: "opIs", not: "opNot", gt: "opGt", lt: "opLt", between: "opBetween", contains: "opContains", blank: "opBlank", filled: "opFilled", before: "opBefore", after: "opAfter", custom: "opCustom" };
  var CF_ARGS = { is: 1, not: 1, gt: 1, lt: 1, between: 2, contains: 1, blank: 0, filled: 0, before: 0, after: 0 };
  function cfQuote(t) { return '"' + String(t).replace(/"/g, '""') + '"'; }
  function cfLit(t) {
    var p = parseText(String(t).trim()).value;
    return typeof p === "number" ? String(p) : typeof p === "boolean" ? (p ? "TRUE" : "FALSE") : cfQuote(p);
  }
  function cfCond(ref, op, a, b) {
    switch (op) {
      case "is": return ref + "=" + cfLit(a);
      case "not": return ref + "<>" + cfLit(a);
      case "gt": return ref + ">" + cfLit(a);
      case "lt": return "AND(" + ref + '<>"",' + ref + "<" + cfLit(a) + ")";  // an empty cell is not "less than"
      case "between": return "AND(" + ref + ">=" + cfLit(a) + "," + ref + "<=" + cfLit(b) + ")";
      case "contains": return "ISNUMBER(SEARCH(" + cfQuote(String(a).trim()) + "," + ref + "))";
      case "blank": return ref + '=""';
      case "filled": return ref + '<>""';
      case "before": return "AND(" + ref + '<>"",' + ref + "<TODAY())";
      case "after": return ref + ">TODAY()";
    }
    return "FALSE";
  }
  var CF_REF = "(\\$?[A-Z]{1,3}\\$?[0-9]+)", CF_LIT = '("(?:[^"]|"")*"|-?[0-9]+(?:\\.[0-9]+)?|TRUE|FALSE)';
  var CF_RE = [
    ["before", new RegExp("^AND\\(" + CF_REF + '<>"",\\1<TODAY\\(\\)\\)$')], ["after", new RegExp("^" + CF_REF + ">TODAY\\(\\)$")],
    ["lt", new RegExp("^AND\\(" + CF_REF + '<>"",\\1<' + CF_LIT + "\\)$")], ["between", new RegExp("^AND\\(" + CF_REF + ">=" + CF_LIT + ",\\1<=" + CF_LIT + "\\)$")],
    ["contains", new RegExp('^ISNUMBER\\(SEARCH\\(("(?:[^"]|"")*"),' + CF_REF + "\\)\\)$")], ["blank", new RegExp("^" + CF_REF + '=""$')],
    ["filled", new RegExp("^" + CF_REF + '<>""$')], ["is", new RegExp("^" + CF_REF + "=" + CF_LIT + "$")], ["not", new RegExp("^" + CF_REF + "<>" + CF_LIT + "$")],
    ["gt", new RegExp("^" + CF_REF + ">" + CF_LIT + "$")],
    // as Hermes or a file writes them, without the guard against empty cells
    ["before", new RegExp("^" + CF_REF + "<TODAY\\(\\)$")], ["lt", new RegExp("^" + CF_REF + "<" + CF_LIT + "$")]];
  function cfUnlit(t) { return t.charAt(0) === '"' ? t.slice(1, -1).replace(/""/g, '"') : L === "hu" && /^-?[0-9]/.test(t) ? t.replace(".", ",") : t; }
  function cfCondParse(t) {
    for (var i = 0; i < CF_RE.length; i++) {
      var m = CF_RE[i][1].exec(t), op = CF_RE[i][0];
      if (!m) continue;
      if (op === "contains") return { ref: m[2], op: op, a: cfUnlit(m[1]), b: "" };
      return { ref: m[1], op: op, a: m[2] !== undefined ? cfUnlit(m[2]) : "", b: m[3] !== undefined ? cfUnlit(m[3]) : "" };
    }
    return null;
  }
  // A rule's formula as one or two conditions, or null (a formula of the user's own).
  function cfParse(f) {
    var t = String(f || "").slice(1), one = cfCondParse(t);
    if (one) return [one];
    if (!/^AND\(.*\)$/.test(t)) return null;
    var inner = t.slice(4, -1), depth = 0, q = false, cut = -1;
    for (var i = 0; i < inner.length; i++) {
      var ch = inner.charAt(i);
      if (ch === '"') q = !q;
      else if (q) continue;
      else if (ch === "(") depth++;
      else if (ch === ")") depth--;
      else if (ch === "," && depth === 0) { if (cut >= 0) return null; cut = i; }
    }
    if (cut < 0) return null;
    var a = cfCondParse(inner.slice(0, cut)), b = cfCondParse(inner.slice(cut + 1));
    return a && b ? [a, b] : null;
  }
  // What a column is called: its header's text (the row above the range, else the header row), else its letter.
  function cfColName(s, c, R) {
    var rows = [R.r1 - 1, hdrRow(s)];
    for (var i = 0; i < rows.length; i++) {
      if (rows[i] < 0 || rows[i] >= R.r1) continue;
      var v = valueOf(s, key(rows[i], c));
      if (typeof v === "string" && v.trim() && !isDate(v)) return v.trim().slice(0, 30);
    }
    return null;
  }
  // A rule in words: "Due is before today and Status is not “Done”".
  function cfTitleOf(s, rule) {
    if (rule.scale) return T.cfScale;
    var R = parseRange(rule.range), conds = cfParse(rule["if"]);
    if (!conds || !R) return String(rule["if"] || "");
    return conds.map(function (x) {
      var p = parseKey(x.ref), name = p && cfColName(s, p.c, R) || (p && R.c1 !== R.c2 || !p ? x.ref.replace(/\$/g, "") : T.cfCell);
      var n = CF_ARGS[x.op], word = T[CF_OPT[x.op]], txt = function (t) { return /^-?[0-9]/.test(t) || /^(TRUE|FALSE)$/.test(t) ? t : "“" + t + "”"; };
      return name + " " + word + (n ? " " + txt(x.a) + (n > 1 ? " " + T.cfTo + " " + txt(x.b) : "") : "");
    }).join(" " + T.cfAndWord + " ");
  }
  function cfSwatch(rule) {
    var st = "";
    if (rule.scale) st = "background:linear-gradient(90deg," + rule.scale.join(",") + ");color:transparent;";
    else {
      if (rule.bg) st += "background:" + rule.bg + ";color:" + (rule.fg || inkOn(rule.bg)) + ";"; else if (rule.fg) st += "color:" + rule.fg + ";";
      if (rule.bold) st += "font-weight:700;"; if (rule.strike) st += "text-decoration:line-through;";
    }
    return h("span", { "class": "sh-rc-sw", style: st, text: "Aa", "aria-hidden": "true" });
  }
  var CF_LOOKS = [["fRed", { bg: "#fde2e1", fg: "#b42318" }], ["fOrange", { bg: "#fdecc8", fg: "#9a5b00" }], ["fGreen", { bg: "#d3f9d8", fg: "#1b6e2d" }],
    ["fBlue", { bg: "#d0ebff", fg: "#1557a0" }], ["cfStrike", { fg: "#999999", strike: true }], ["cfBold", { bold: true }]];
  var CF_SCALES = [["#ffffff", "#57bb8a"], ["#f8696b", "#ffeb84", "#63be7b"], ["#ffffff", "#e67c73"], ["#63be7b", "#ffeb84", "#f8696b"]];

  // ---- dropdown options: colours, rename, delete, add, presets (the list a dropdown cell opens; see openDd)
  var PILLS = ["gray", "red", "orange", "yellow", "green", "teal", "blue", "purple", "magenta"];
  var DD_PRESETS = [
    { name: T.pStatus, options: [T.pTodo, T.pDoing, T.pDone], colors: ["gray", "blue", "green"] },
    { name: T.pPriority, options: [T.pLow, T.pMedium, T.pHigh], colors: ["green", "yellow", "red"] },
    { name: T.pYesNo, options: [T.pYes, T.pNo], colors: ["green", "red"] },
    { name: T.pApproval, options: [T.pPending, T.pApproved, T.pRejected], colors: ["yellow", "green", "red"] }];
  // The class of an option's pill: its own colour, else one by its place among the options.
  function pillCls(f, i) { var c = f.colors && f.colors[i]; return c && PILLS.indexOf(c) >= 0 ? "c-" + c : "p" + i % 8; }
  // The cells that share a dropdown's list, as runs down each column.
  function ddRuns(s, f) {
    var j = JSON.stringify([f.options, f.colors || []]), cols = {}, out = [];
    for (var k in s.fmt) {
      var x = s.fmt[k];
      if (!x.options || !(x.options === f.options && x.colors === f.colors || JSON.stringify([x.options, x.colors || []]) === j)) continue;
      var p = parseKey(k);
      if (p) (cols[p.c] = cols[p.c] || []).push(p.r);
    }
    Object.keys(cols).forEach(function (c) {
      var rs = cols[c].sort(function (a, b) { return a - b; }), a = 0;
      for (var b = 1; b <= rs.length; b++) if (b === rs.length || rs[b] !== rs[b - 1] + 1) { out.push({ r1: rs[a], c1: +c, r2: rs[b - 1], c2: +c }); a = b; }
    });
    return out;
  }
  // A dropdown's list changed for every cell that shares it; rename: [old, new] rewrites the cells holding the old name.
  function ddChange(s, f, opts, cols, rename) {
    closePop(); grid.focus();
    if (ro()) return;
    var colors = opts.length && cols && cols.some(Boolean) ? cols : null, patch = { options: opts.length ? opts : null, colors: colors }, fwd = [], inv = [];
    ddRuns(s, f).forEach(function (R) {
      var fi = invFmt(s, R, ["options", "colors"]);
      fwd.push(fmtOp(R, patch));
      if (inv && fi) inv = inv.concat(fi); else inv = null;
      if (!rename) return;
      var rows = [], was = [], any = false;
      for (var r = R.r1; r <= R.r2; r++) {
        var v = s.cells[key(r, R.c1)], hitV = v !== undefined && v !== null && String(v) === rename[0];
        rows.push([hitV ? rename[1] : null]); was.push([hitV ? v : null]); any = any || hitV;
      }
      if (any) { fwd.push({ op: "set", range: key(R.r1, R.c1), values: rows }); if (inv) inv.push({ op: "set", range: key(R.r1, R.c1), values: was }); }
    });
    if (fwd.length) doEdit(s, fwd, inv);
  }
  // One option's own view inside the open list: its name, its colour, delete (i < 0: a new option).
  function ddOptView(list, s, f, i) {
    var opts = f.options, cols = opts.map(function (o, j) { return f.colors && f.colors[j] || null; }), isNew = i < 0, color = isNew ? null : cols[i];
    list.innerHTML = ""; list.classList.add("sh-ddv"); list.removeAttribute("tabindex"); list.removeAttribute("role");
    var name = h("input", { type: "text", "class": "sh-q-in", "data-most": "60", value: isNew ? "" : opts[i], placeholder: T.ddNewPh, "aria-label": isNew ? T.ddAdd : T.ddRename });
    var dots = h("div", { "class": "sh-dots", role: "radiogroup", "aria-label": T.ddColor });
    function mark() { [].forEach.call(dots.children, function (b) { b.setAttribute("aria-checked", (b.getAttribute("data-c") || null) === color ? "true" : "false"); }); }
    [null].concat(PILLS).forEach(function (c) {
      dots.appendChild(h("button", { type: "button", role: "radio", "class": "sh-dot" + (c ? " sh-pl c-" + c : " none"), "data-c": c || "", title: c ? T["c_" + c] : T.ddNoColor, "aria-label": c ? T["c_" + c] : T.ddNoColor,
        onclick: function () { color = c; mark(); } }));
    });
    function apply() {
      var v = name.value.trim(), no = opts.slice(), nc = cols.slice();
      if (isNew && no.length >= 50) kit.toast(T.ddMost, 0, "error");
      if (!v || opts.some(function (o, j) { return o === v && j !== i; }) || isNew && no.length >= 50) { if (!trial) name.focus(); return; }
      if (isNew) { no.push(v); nc.push(color); } else { no[i] = v; nc[i] = color; }
      ddChange(s, f, no, nc, !isNew && v !== opts[i] ? [opts[i], v] : null);
    }
    var ok = h("button", { type: "button", "class": "sh-b pri", text: T.ok, onclick: apply });
    var del = isNew ? null : h("button", { type: "button", "class": "sh-b sh-left", text: T.ddDelOpt, onclick: function () {
      var no = opts.slice(), nc = cols.slice();
      no.splice(i, 1); nc.splice(i, 1);
      ddChange(s, f, no, nc, null);
    } });
    name.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); apply(); } });
    list.append(name, dots, h("div", { "class": "sh-dlg-bar" }, [del, ok]));
    mark(); ddFit(list);
    if (pop) pop.leave = function () { if (name.value !== (isNew ? "" : opts[i])) apply(); };
    name.focus(); name.select();
  }
  // The list's new view kept inside the window.
  function ddFit(list) {
    var r = list.getBoundingClientRect();
    if (r.right > innerWidth - 8) list.style.left = Math.max(8, innerWidth - r.width - 8) + "px";
    if (r.bottom > innerHeight - 8) list.style.top = Math.max(8, innerHeight - r.height - 8) + "px";
  }
  // The ready-made lists, inside the open list.
  function ddPresetView(list, pick) {
    list.innerHTML = ""; list.classList.add("sh-ddv"); list.removeAttribute("tabindex"); list.removeAttribute("role");
    DD_PRESETS.forEach(function (p) {
      var row = h("button", { type: "button", "class": "sh-ddp", "aria-label": p.name + ": " + p.options.join(", ") }, [h("small", { text: p.name })].concat(
        p.options.map(function (o, j) { return h("span", { "class": "sh-pl c-" + p.colors[j], text: o }); })));
      row.addEventListener("click", function (e) { e.stopPropagation(); pick(p); });
      list.appendChild(row);
    });
    ddFit(list);
    var first = list.querySelector("button");
    if (first) first.focus();
  }

  // ------------------------------------------------------------------ the parts: what of this file the page's other files use, and their making
  /** A point for a menu to open at (a right-click's, the active cell's); gone once the menu is placed. */
  function pointAnchor(x, y) {
    var a = h("div", { style: "position:fixed;width:1px;height:1px;left:" + x + "px;top:" + y + "px" });
    document.body.appendChild(a);
    setTimeout(function () { a.remove(); }, 0);
    return a;
  }
  /** The pane that draws cell (r, c). */
  function paneFor(r, c) { var xm = c < fc ? "f" : "m", ym = r < fr ? "f" : "m"; return cellQ.filter(function (q) { return q.xm === xm && q.ym === ym; })[0] || cellQ[cellQ.length - 1]; }
  function selectRange(R) { if (!R) return; sr = R.r1; sc = R.c1; selMode = "cells"; select(Math.min(R.r2, MAXR - 1), Math.min(R.c2, MAXC - 1), true); grid.focus(); }
  function copyLink(s) { hm.copyLink("tab-" + s.id).catch(function (e) { kit.toast(String(e && e.message || e), 0, "error"); }); }
  // How many of a highlight rule's cells it colours, of the ones holding something.
  function cfCount(s, i) {
    var x = cfState(s).rules.filter(function (y) { return y.rule === s.rules[i]; })[0], n = 0, m = 0;
    if (!x) return { n: 0, m: 0 };
    for (var k in s.cells) { var p = parseKey(k); if (p && inR(x.R, p.r, p.c)) { m++; if (cfTrue(s, x, p.r, p.c, k)) n++; } }
    return { n: n, m: m };
  }
  var app = {
    T: T, L: L, C: C, F: F, PURE: PURE, MAXR: MAXR, MAXC: MAXC, MAX_TEXT: MAX_TEXT, cellNames: cellNames, DW: DW, CARET: CARET, DATE_FMT: DATE_FMT, CUR_FMT: CUR_FMT, BD_KINDS: BD_KINDS, moves: M, grid: grid, vp: vp,
    words: function (t) { return pickLang(t, L); }, S: S, ro: ro, fill: fill, clamp: clamp, key: key, colName: colName, colIdx: colIdx, parseKey: parseKey, parseRange: parseRange, rangeName: rangeName,
    valueOf: valueOf, display: display, rawText: rawText, parseText: parseText, isFormula: isFormula, isErr: isErr, isDate: isDate, used: used, area: area, eachIn: eachIn, hid: hid, hiddenCol: hiddenCol, textW: textW, family: family,
    cf: { state: cfState, cond: cfCond, parse: cfParse, count: cfCount, titleOf: cfTitleOf, swatch: cfSwatch, colName: cfColName, OPS: CF_OPS, OPT: CF_OPT, ARGS: CF_ARGS, LOOKS: CF_LOOKS, SCALES: CF_SCALES }, cfNum: cfNum,
    selR: selR, selUsed: selUsed, selBox: selBox, multi: multi, oneBlock: oneBlock, select: select, selectRange: selectRange, commitIfEditing: commitIfEditing,
    doEdit: doEdit, undo: undo, setLook: setLook, setHeights: setHeights, setColWidths: setColWidths, autofit: autofit, setFreeze: setFreeze, newId: function (kind) { return kind + pageKey + (cidCount++).toString(36); },
    beginEdit: beginEdit, fmtSel: fmtSel, curFmt: curFmt, toggleFmt: toggleFmt, clearSel: clearSel, clearFormats: clearFormats, setWrap: setWrap, setSize: function (size) { fmtGrown({ size: size }); }, stepDecimals: stepDecimals,
    today: today, putDate: putDate, insertDate: insertDate, dropdownDlg: dropdownDlg, setBorder: setBorder, bdIcon: bdIcon, mergeSel: mergeSel, unmergeSel: unmergeSel, canUnmerge: canUnmerge,
    insRows: insRows, insCols: insCols, delRows: delRows, delCols: delCols, addSheet: addSheet, duplicateSheet: duplicateSheet, deleteSheet: deleteSheet, moveSheet: moveSheet, switchTo: switchTo,
    renameTab: function (s) { renameInline(tabsEl.querySelector('[data-id="tab:' + s.id + '"]'), s); }, copyLink: copyLink, pasteFromMenu: pasteFromMenu,
    cellBox: cellBox, rowY: rowY, topOf: topOf, rowOf: rowOf, colAt: colAt, placeAt: placeAt, paneFor: paneFor, barBtn: barBtn, plusLabel: plusLabel, openPop: openPop, placePop: function () { if (pop) pop.place(); }, closePop: closePop, popAtCell: popAtCell, pointAnchor: pointAnchor, ask: ask,
    calcBook: calcBook, askSel: askSel, askHermes: askHermes, commentSel: commentSel, viewItems: viewItems, snaps: snaps, showPreview: showPreview, closePreview: closePreview, sendView: sendView,
    markFound: function (marks) { if (!marks && !foundSet) return; foundSet = marks; renderAll(true); }, redraw: refresh, layoutChanged: function () { refresh(); afterSel(); },
    leaveHidden: function () { sr = shownRow(sr); er = shownRow(er); },
    openRules: function (kind) { cards.rules(kind); }, openSort: function () { cards.sort(); }, openHistory: function () { cards.history(); }, dataEnd: function (s) { return views.dataEnd(s); }, hdrRow: hdrRow,
    canAsk: function () { return live && !!(hm.sheet && hm.sheet.ask); }, canComment: function () { return canComment && live; }, canHistory: function () { return live && !!(hm.sheet && hm.sheet.history); },
    canLink: function () { return live && !!hm.copyLink; }, hosted: function () { return !!(hm && hm.chrome); },
    get book() { return book; }, get cur() { return cur; }, get preview() { return preview; }, get trying() { return !!trial; }, get sr() { return sr; }, get sc() { return sc; }, get selMode() { return selMode; }, get colX() { return colX; }, get nRows() { return nRows; }, get nCols() { return nCols; },
    pivots: pivots, pivotAt: pivotAt, byName: byName, placeOf: placeOf, lookOps: lookOps, oldRaw: oldRaw, structural: structural, selectBand: selectBand, hideSheet: hideSheet, isHiddenTab: isHiddenTab, usedCells: usedCells, numbersOf: function (s, k) { return wb && wb.numbers ? wb.numbers(s.name, k) : null; },
    headPanes: Q.filter(function (q) { return (q.xm === "h") !== (q.ym === "h"); }), get zoom() { return ZM; },
    get tables() { return tables; }, get guard() { return guard; }, get lines() { return lines; }, get links() { return links; }, get cards() { return cards; }, get pivotCard() { return pivotCard; },
    get views() { return views; }, get charts() { return charts; }, get tools() { return tools; }, get menus() { return menus; }, get look() { return look; }
  };
  /** Row r, or the nearest one in sight: used while the places are not laid out yet (views.js refit). */
  function shownRow(r) {
    var hd = S()._hid, a = Math.min(r, MAXR - 1);
    while (a < MAXR - 1 && hd[a]) a++;
    while (a > 0 && hd[a]) a--;
    return a;
  }
  applyMetrics();
  tables = window.sheetTables(app); guard = window.sheetGuard(app); lines = window.sheetLines(app); links = window.sheetLinks(app);
  views = window.sheetViews(app); charts = window.sheetCharts(app);
  if (!C.thumb) {
    if (prefs.theme !== "auto") applyTheme();
    look = window.docLook({ page: vp, view: grid, changed: refresh });
    menus = window.sheetMenus(app); tools = window.sheetToolbar(app); cards = window.sheetCards(app); pivotCard = window.sheetPivotCard(app); fileOut = window.sheetFileOut(app); finder = window.sheetSearch(app);
    kit.status(status);  // its whole words, or a dot with them as its tooltip: never a clipped "S"
    if (!live) setStatus(T.offline);
    views.left.slice().reverse().forEach(function (el) { fbar.insertBefore(el, fbar.firstChild); });
    fbar.append.apply(fbar, [pill, status].concat(views.right));
    var commentEl = kit.commentControl();
    if (commentEl) fbar.append(commentEl);
    if (editable) foot.appendChild(barBtn(T.addSheet, kit.icon("plus"), function () { addSheet(); }, "sh-addtab"));
    foot.append(tabListBtn, tabsEl, statsEl);
    kit.exports(exportList);
    document.addEventListener("keydown", onPartKey);
  }
  // F6: from one part of the page to the next (Shift+F6: back). Zoom works wherever the focus is.
  function onPartKey(e) {
    var mod = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey, step = { "=": 1, "+": 1, "-": -1 }[e.key];
    if (mod && step) { e.preventDefault(); return zoomStep(step); }
    if (mod && e.key === "0") { e.preventDefault(); return setView("zoom", 100); }
    if (e.key !== "F6" || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    var parts = [fbar, grid, tools.el, document.querySelector(".sh-card"), foot].filter(function (el) { return el && !el.hidden; }), at = parts.findIndex(function (el) { return el.contains(document.activeElement); });
    var next = parts[(at + (e.shiftKey ? -1 : 1) + parts.length) % parts.length], first = next === grid ? grid : [].filter.call(next.querySelectorAll("button, input, textarea, select"), function (el) { return !el.disabled && el.offsetWidth; })[0];
    if (first) first.focus();
  }
  // After the selection or the sheet changed: the bars, an open card, the error bubble, the sheet's design system.
  function uiSync() {
    if (C.thumb || !tools) return;
    tools.sync(); views.sync(); cards.sync(); errSync();
    look.wear(S().look.system || null);
  }

  // ------------------------------------------------------------------ start
  if (!editable) document.documentElement.classList.add("sh-ro");
  book.forEach(refit);
  cur = seenTab(cur);
  drawTabs();
  refresh();
  afterSel();
  kit.ready();
  // The host's title menu offers Undo, Redo and Find (they arrive as key presses: onPageKey), its shortcut list the sheet's own.
  var SHORTCUTS = [
    ["Ctrl+Z", T.undo, 1], ["Ctrl+Shift+Z / Ctrl+Y", T.redo, 1], ["Ctrl+F", T.find], ["Ctrl+H", T.repl, 1], ["Ctrl+C", T.copy], ["Ctrl+X", T.cut, 1],
    ["Ctrl+V", T.paste, 1], ["Ctrl+Shift+V", T.pasteVals, 1], ["Ctrl+A", T.selAll], ["Ctrl+↑↓←→", T.jumpEdge], ["F2", T.editCell, 1],
    ["Alt+Enter", T.newLine, 1], ["Ctrl+D", T.fillDown, 1], ["Ctrl+R", T.fillRight, 1], ["Alt+=", T.sumIns, 1],
    ["Ctrl+B", T.bold, 1], ["Ctrl+I", T.italic, 1], ["Ctrl+U", T.underline, 1], ["Ctrl+Shift+X", T.strike, 1],
    ["Ctrl+Shift+1", T.nNumber, 1], ["Ctrl+Shift+3", T.nDate, 1], ["Ctrl+Shift+4", T.currency, 1], ["Ctrl+Shift+5", T.nPercent, 1],
    ["Alt+↓", T.openList], ["Ctrl+`", T.showFx], ["Ctrl+S", T.saveNow, 1], ["Shift+F10", T.cellMenu],
    ["Ctrl+Shift+2", T.kTime, 1], ["Ctrl+Shift+6", T.kSci, 1], ["Ctrl+Shift+7", T.bOuter, 1], ["Ctrl+Shift+L", T.alignL, 1], ["Ctrl+Shift+E", T.alignC, 1], ["Ctrl+Shift+R", T.alignR, 1],
    ["Ctrl+Shift+.", T.kBigger, 1], ["Ctrl+Shift+,", T.kSmaller, 1], ["Ctrl+\\", T.clearFmt, 1], ["Ctrl+;", T.dateToday, 1], ["Ctrl+Shift+;", T.kNow, 1],
    ["Shift+Space", T.kRow], ["Ctrl+Space", T.kCol], ["Ctrl+Backspace", T.kActive], ["Shift+Backspace", T.kOne], ["Ctrl+G", T.kNext],
    ["Ctrl+Alt+=", T.kInsert, 1], ["Ctrl+Alt+-", T.kDelete, 1], ["Ctrl+Alt+9", T.kHideRow, 1], ["Ctrl+Alt+0", T.kHideCol, 1],
    ["Ctrl+K", T.kCellLink, 1], ["Alt+Enter", T.kOpenLink], ["Alt+Shift+→ / ←", T.kGroup, 1], ["Alt+Shift+↑ / ↓", T.kFold, 1],
    ["Shift+F11", T.addSheet, 1], ["Ctrl+Alt+L", T.kLink], ["Ctrl+Alt+M", T.comment], ["F6 / Shift+F6", T.kParts], ["Ctrl+=", T.zoomIn], ["Ctrl+-", T.zoomOut], ["Ctrl+0", T.zoomFull],
    [T.kChart, T.kChartDoes, 1]
  ].filter(function (x) { return editable || !x[2]; }).map(function (x) { return { keys: x[0], label: x[1] }; });
  if (!C.thumb && hm && hm.chrome) hm.chrome({ edit: editable ? ["undo", "redo", "find"] : ["find"], shortcuts: SHORTCUTS }).catch(function () {});
  sayViewCommands();
  if (!C.thumb && hm && hm.on) {
    hm.on("view-command", function (d) { viewItems().forEach(function (x) { if (d && x.id === d.id && !x.disabled) x.onClick(); }); });
    hm.on("goto", function (d) { var i = book.findIndex(function (s) { return "tab-" + s.id === (d && d.part); }); if (i >= 0 && i !== cur && !isHiddenTab(book[i])) switchTo(i); });
  }
  if (live) {
    hm.on("sheet", function () { pull(); });
    setInterval(function () { if (!document.hidden && !ed && !outbox.length) pull(); }, 4000);
    window.addEventListener("blur", function () { if (ed) return; flush(); });
    // A cell's editor is saved when it closes (Enter, Tab, a click away), never half typed while open: Hermes
    // is held off it for as long as it is open (typingCell). The page going away closes it: what is typed is
    // kept. What waits is posted in this handler itself: a frame being removed runs no promise callback after it.
    // By pagehide a reloading window no longer passes the page's messages on: beforeunload comes before that. It never
    // asks to stay: in Hermes Desktop that could keep the whole window from closing without a word.
    function sendLast() {
      keepTyped();
      var ready = outbox.filter(function (e) { return !mustWait(e); });  // cells moved are then in both places, never in none
      if (ready.length) hm.sheet.edit(null, wire(ready), null).catch(function () {});  // those under way too: made once, by their cid
    }
    window.addEventListener("beforeunload", sendLast);
    window.addEventListener("pagehide", sendLast);
    if (hm.unsent) hm.unsent(function () {
      var waits = outbox.filter(function (e) { return !mustWait(e); }).concat(typedEntries());
      return waits.length ? [{ op: "sheet.edit", args: { sheet: null, ops: wire(waits), base_rev: null } }] : null;
    });
    hm.on("finish", function () { keepTyped(); flush(); });
    document.addEventListener("visibilitychange", function () { if (document.hidden) flush(); });
    scheduleVals();
    // at opening nothing is worth waiting for but the grid's first paint: over once a second frame begins
    requestAnimationFrame(function () { requestAnimationFrame(function () { scheduleVals(0); }); });
  }
})();
