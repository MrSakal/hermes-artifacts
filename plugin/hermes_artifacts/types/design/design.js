/* hermes-artifacts Design runtime: a canvas of live artboards.
 *
 * Content (the artifact's files):
 *   canvas.json       {v, title, launch, thumbnail, pages, boards: {path: {x, y, w, h, title, page, expand, print,
 *                     paper, is_interactive, guides, radius, frameless, locked, props}}, order, notes, designSystems}
 *   <name>.dc.html    one artboard each (dc.js reads the format); every .dc.html outside ds/ shows, listed or not
 *   uploads/<name>    images the user adds in the page
 *
 * A pan/zoom canvas of artboards (name strips, drag to move, notes, pages, layout guides); Play for
 * interactive artboards and links between them; a full-window view per artboard. WYSIWYG editing:
 * click to select (outline, breadcrumb), double-click literal text to retype it, a properties panel for
 * the inline style, Tweaks from data-props, image replace; undo and redo; every change saves itself as a
 * new version (only the files that changed). Ask Hermes and comment on an element. Exports: PNG, PDF
 * (artboards or print pages, with a text layer), standalone HTML.
 *
 * Each artboard renders in a srcdoc iframe of its own (frame.js + dc.js): its own document and origin,
 * so its script can't reach the bridge. The canvas keeps the parsed templates; frames get the sources.
 */
(function () {
  "use strict";
  window.__hermesDefer = true; // the host's "ready" comes from kit.ready(), after the first real render
  // The UI's words in the app's language (hu over en, key by key); messages to Hermes are always English.
  function pickLang(t, l) { var o = {}, k; for (k in t.en) o[k] = t.en[k]; for (k in t[l] || {}) o[k] = t[l][k]; return o; }
  var kit = window.kit, h = kit.h, C = kit.content, DC = window.DC;
  var L = /^hu\b/i.test(kit.content.lang || navigator.language || "") ? "hu" : "en";
  var T = pickLang({
    en: { noStyle: "None", searchStyles: "Search styles", outline: "Outline", noHost: "Not connected to Hermes: changes won't be saved.", pages: "Pages", page1: "Page 1", pageN: "Page", newPage: "New page", prototypes: "Prototypes", statics: "Static artboards", zoom: "Zoom",
      tools: "Tools", tSelect: "Select (V)", tHand: "Hand (H)", tText: "Text (T)", tBoard: "Artboard (A)", tSticky: "Sticky note (S)", tPen: "Pencil (P)",
      shapes: "Shapes", rect: "Rectangle (R)", oval: "Oval (O)", arrow: "Arrow (Shift+L)", line: "Line (L)", newBoard: "Artboard", phText: "Text", code: "Code", copyCode: "Copy", copied: "Copied", notCopied: "Could not copy",
      noteTitle: "Title", noteSticky: "Note", noteShape: "Shape", noteLink: "Link", noteDraw: "Drawing",
      fixIt: "Ask Hermes to fix",
      fixMsg: function (path, err) { return "The artboard " + path + " fails with: " + err + ". Fix it (ha_read the canvas first)."; },
      fit: "Zoom to fit", zoomIn: "Zoom in", zoomOut: "Zoom out", sel: "Zoom to selection", play: "Play", stop: "Stop",
      tweaks: "Tweaks", expand: "Full window", back: "Canvas",
      save: "Save", saving: "Saving…", saved: "Saved", notSaved: "Not saved", conflict: "Changed meanwhile: the new version loads",
      building: "Building…",
      bad: "canvas.json is missing or not valid JSON.", empty: "This canvas has no artboards yet.", firstBoard: "Choose a first artboard",
      size_desktop: "Desktop", size_phone: "Phone", size_square: "Square", size_letter: "Letter", size_a4: "A4", guides: "Layout guides", rename: "Rename", missing: "Missing file",
      error: "Error", noLib: "The export library didn't load (open the canvas in Hermes Desktop)", tooBig: "Images up to 8 MB",
      undo: "Undo", redo: "Redo", del: "Delete", 
      comment: "Comment", kinds: { image: "Image", text: "Text", shape: "Shape", line: "Line", other: "Element" },
      roles: { group: "Group", text: "Text", heading: "Heading", picture: "Picture", button: "Button", link: "Link", list: "List", field: "Field", shape: "Shape", component: "Component", row: "Row", column: "Column" }, editText: "Edit text", typeStyle: "Text style and size", strike: "Strikethrough", list: "List", bullets: "Bulleted list", numbers: "Numbered list", bigger: "Bigger text", smaller: "Smaller text", unsafeLink: "A link can go to the web, an email, a phone number or an artboard only.", image: "Replace image…", theme: "Theme", defTheme: "Default", panel: "Properties",
      exp: "Export", png: "This artboard (PNG)", pdf: "This artboard (PDF)", pdfAll: "All artboards (PDF)", html: "This artboard (HTML)",
      dupEl: "Duplicate", group: "Group", ungroup: "Ungroup", forward: "Bring forward", backward: "Send backward", gap: "Gap", columns: "Columns", rows: "Rows", justify: "Justify", items: "Align items", wrap: "Wrap",
      artboard: "Artboard", title: "Title", fillPage: "Page (fills the window)", interactive: "Interactive (Play)", noTweaks: "This artboard has no tweaks.", boardHint: "Select an element in it to edit its style.",
      noBoard: "No artboard to export", imgOnly: "png, jpeg, gif or webp",
      dupBoard: "Duplicate", cancel: "Cancel", copyName: function (title) { return title + " copy"; },
      delBoardSure: function (name) { return "Delete the artboard “" + name + "”? Undo (Ctrl+Z) brings it back."; },
      usedIn: function (names) { return "Shown inside: " + names; },
      oldVersion: "Go back to the latest version to edit.", crumbs: "Breadcrumb",
      position: "Position", hide: "Hide", show: "Show",
      table: "Table (Shift+T)", section: "Frame (Shift+S)", phTextIn: "Your text here",
      nudge: "Move by 1 px (Shift: 10 px)", selectAll: "Select all beside it", nextEl: "Next element (Shift: previous)",
      penOptions: "Pencil options", penColor: "Colour", penWidth: "Thickness", capRound: "Round cap", capSquare: "Square cap",
      lineSolid: "Solid", lineDashed: "Dashed", lineDotted: "Dotted",
      penColors: { "default": "Default", gray: "Gray", red: "Red", orange: "Orange", yellow: "Yellow", green: "Green", teal: "Teal", blue: "Blue", purple: "Purple", pink: "Pink" },
      copyEl: "Copy", cut: "Cut", paste: "Paste", toFront: "Bring to front", toBack: "Send to back", toLast: "Move to last", toFirst: "Move to first", selectEvery: "Select all",
      zip: "All files (ZIP)", zoom100: "Zoom to 100%", selectParent: "Select the parent element", panKey: "Pan (hold and drag)", openMenu: "Open the menu", sizeMode: "Size mode", sizeModes: { hug: "Hug", fixed: "Fixed", fill: "Fill" }, offset: "Offset",
      positions: { "static": "Inline", relative: "Relative", absolute: "Absolute", fixed: "Fixed", sticky: "Sticky" },
      layouts: { block: "Block", stack: "Stack", grid: "Grid" }, dirRow: "Row (→)", dirColumn: "Column (↓)",
      overflow: "Overflow", overflows: { visible: "Visible", hidden: "Hidden", clip: "Clip", scroll: "Scroll", auto: "Auto" }, destination: "Destination", exportSec: "Export", rendering: "Rendering preview…", noPreview: "No preview", format: "Format",
      exportAs: function (fmt) { return "Export " + fmt; },
      nothingTitle: "Nothing selected", boardsChosen: function (n) { return n + " artboards selected"; }, boardsHint: "Drag one of them or press an arrow key: they move together.", nothingHint: "Click any element in the design to edit it here.", dsBadge: "Design system", openPanel: "Open Properties", lockEl: "Lock", unlockEl: "Unlock",
      find: "Find", findReplace: "Find and replace",
      fitContent: "Fit to content", nothingToFit: "Nothing to fit to: the artboard is empty", more: "More", printMode: "Print", printModes: { fixed: "Fixed", flow: "Flow" }, paper: "Paper",
      addGuide: "Add a layout guide", guideKinds: { columns: "Columns", rows: "Rows", grid: "Grid" }, count: "Count", guideType: "Type",
      guideTypes: { stretch: "Stretch", start: "Start", center: "Center", end: "End" }, gutter: "Gutter",
      pasteHere: "Paste here", pasteReplace: "Paste to replace", copyAs: "Copy as", copyProps: "Copy properties", pasteProps: "Paste properties",
      wrapIn: "Wrap in", flex: "Flex", grid: "Grid", flip: "Flip", flipH: "Flip horizontal", flipV: "Flip vertical", swapFill: "Swap fill and border",
      moveTo: "Move", toNewPage: "To a new page", setThumb: "Set as thumbnail", boardLocked: "Locked: unlock it to move or resize it",
      renamePage: "Rename", tooLong: "Too long to put in at once (1,000,000 characters at most)", deletePage: "Delete page", moveUp: "Move up", moveDown: "Move down",
      delPageSure: function (name) { return "Delete the page “" + name + "” with its artboards and notes? Undo (Ctrl+Z) brings it back."; },
      fitMode: "Fit", fillMode: "Fill", fullscreen: "Full screen", viewMode: "Size", view: "View", playMore: "Choose an artboard to play",
      handoff: "Hand off to a coding agent…", handoffHint: "Paste this prompt into a coding agent's chat.", extra: "Add instructions (optional)", copyPrompt: "Copy prompt",
      handoffPrompt: function (title) { return "Implement the design “" + title + "” (a Hermes artifact) in this codebase. Read its files with ha_read: canvas.json first, then each artboard's .dc.html. Match how it looks, using this codebase's own components and conventions."; },
      nextBoard: "Next artboard (Shift: previous)", togglePanels: "Show or hide the panels", zoomTool: "Zoom in (hold Z and click; Alt: out)", loading: "Loading…" },
    hu: { noStyle: "Nincs", searchStyles: "Stílus keresése", outline: "Szerkezet", noHost: "Nincs kapcsolat a Hermesszel: a módosítások nem mentődnek.", pages: "Oldalak", page1: "1. oldal", pageN: "Oldal", newPage: "Új oldal", prototypes: "Prototípusok", statics: "Álló rajzlapok", zoom: "Nagyítás",
      tools: "Eszközök", tSelect: "Kijelölés (V)", tHand: "Kéz (H)", tText: "Szöveg (T)", tBoard: "Rajzlap (A)", tSticky: "Cetli (S)", tPen: "Ceruza (P)",
      shapes: "Alakzatok", rect: "Téglalap (R)", oval: "Ellipszis (O)", arrow: "Nyíl (Shift+L)", line: "Vonal (L)", newBoard: "Rajzlap", phText: "Szöveg", code: "Kód", copyCode: "Másolás", copied: "Kimásolva", notCopied: "Nem sikerült másolni",
      noteTitle: "Cím", noteSticky: "Cetli", noteShape: "Alakzat", noteLink: "Hivatkozás", noteDraw: "Rajz",
      fit: "Mindent mutat", zoomIn: "Nagyítás", zoomOut: "Kicsinyítés", sel: "Kijelölésre nagyít", play: "Lejátszás", stop: "Leállítás",
      tweaks: "Hangolás", expand: "Teljes ablak", back: "Vászon",
      save: "Mentés", saving: "Mentés…", saved: "Elmentve", notSaved: "Nincs mentve", conflict: "Közben megváltozott: betöltöm az új verziót",
      building: "Készül…",
      bad: "A canvas.json hiányzik, vagy nem érvényes JSON.", empty: "Ezen a vásznon még nincs rajztábla.", firstBoard: "Válassz egy első rajzlapot",
      size_desktop: "Asztali", size_phone: "Telefon", size_square: "Négyzet", size_letter: "Letter", size_a4: "A4", guides: "Elrendezési segédvonalak", rename: "Átnevezés", missing: "Hiányzó fájl",
      error: "Hiba", noLib: "Az export könyvtár nem töltődött be (nyisd meg a Hermes Desktopban)", tooBig: "Legfeljebb 8 MB-os kép",
      undo: "Visszavonás", redo: "Mégis", del: "Törlés",
      comment: "Megjegyzés", kinds: { image: "Kép", text: "Szöveg", shape: "Alakzat", line: "Vonal", other: "Elem" },
      roles: { group: "Csoport", text: "Szöveg", heading: "Címsor", picture: "Kép", button: "Gomb", link: "Hivatkozás", list: "Lista", field: "Mező", shape: "Alakzat", component: "Összetevő", row: "Sor", column: "Oszlop" }, editText: "Szöveg szerkesztése", typeStyle: "Szövegstílus és méret", strike: "Áthúzott", list: "Lista", bullets: "Felsorolás", numbers: "Számozott lista", bigger: "Nagyobb szöveg", smaller: "Kisebb szöveg", unsafeLink: "A hivatkozás csak webcímre, e-mailre, telefonszámra vagy rajztáblára mutathat.", image: "Kép cseréje…", theme: "Téma", defTheme: "Alap", panel: "Tulajdonságok",
      exp: "Exportálás", png: "Ez a rajztábla (PNG)", pdf: "Ez a rajztábla (PDF)", pdfAll: "Minden rajztábla (PDF)", html: "Ez a rajztábla (HTML)",
      fixIt: "Javíttasd a Hermesszel",
      dupEl: "Duplikálás", group: "Csoportosítás", ungroup: "Csoport bontása", forward: "Előrébb", backward: "Hátrébb", gap: "Térköz", columns: "Oszlopok", rows: "Sorok", justify: "Igazítás (fő)", items: "Igazítás (kereszt)", wrap: "Tördelés",
      artboard: "Rajztábla", title: "Cím", fillPage: "Oldal (kitölti az ablakot)", interactive: "Interaktív (lejátszható)", noTweaks: "Ennek a rajztáblának nincs hangolása.", boardHint: "Jelölj ki benne egy elemet a stílusa szerkesztéséhez.",
      noBoard: "Nincs exportálható rajztábla", imgOnly: "png, jpeg, gif vagy webp",
      dupBoard: "Duplikálás", cancel: "Mégse", copyName: function (title) { return title + " másolat"; },
      delBoardSure: function (name) { return "Törlöd a(z) „" + name + "” rajztáblát? A visszavonás (Ctrl+Z) visszahozza."; },
      usedIn: function (names) { return "Ezekben is látszik: " + names; },
      oldVersion: "A szerkesztéshez menj vissza a legújabb verzióra.", crumbs: "Útvonal",
      position: "Elhelyezés", hide: "Elrejtés", show: "Megjelenítés",
      table: "Táblázat (Shift+T)", section: "Keret (Shift+S)", phTextIn: "Ide írd a szöveget",
      nudge: "Mozgatás 1 px-lel (Shift: 10 px)", selectAll: "Mind kijelölése mellette", nextEl: "Következő elem (Shift: előző)",
      penOptions: "Ceruza beállításai", penColor: "Szín", penWidth: "Vastagság", capRound: "Kerek végződés", capSquare: "Szögletes végződés",
      lineSolid: "Folytonos", lineDashed: "Szaggatott", lineDotted: "Pontozott",
      penColors: { "default": "Alap", gray: "Szürke", red: "Piros", orange: "Narancs", yellow: "Sárga", green: "Zöld", teal: "Kékeszöld", blue: "Kék", purple: "Lila", pink: "Rózsaszín" },
      copyEl: "Másolás", cut: "Kivágás", paste: "Beillesztés", toFront: "Előre hozás", toBack: "Hátra küldés", toLast: "Mozgatás az utolsó helyre", toFirst: "Mozgatás az első helyre", selectEvery: "Összes kijelölése",
      zip: "Minden fájl (ZIP)", zoom100: "100%-os nagyítás", selectParent: "A szülőelem kijelölése", panKey: "Mozgatás (lenyomva húzás)", openMenu: "A menü megnyitása", sizeMode: "Méretezés", sizeModes: { hug: "Tartalomhoz", fixed: "Rögzített", fill: "Kitöltő" }, offset: "Eltolás",
      positions: { "static": "Folyamban", relative: "Relatív", absolute: "Abszolút", fixed: "Rögzített", sticky: "Ragadós" },
      layouts: { block: "Blokk", stack: "Sor/oszlop", grid: "Rács" }, dirRow: "Sor (→)", dirColumn: "Oszlop (↓)",
      overflow: "Túlcsordulás", overflows: { visible: "Látszik", hidden: "Rejtett", clip: "Levágva", scroll: "Görgethető", auto: "Automatikus" }, destination: "Cél", exportSec: "Exportálás", rendering: "Előnézet készül…", noPreview: "Nincs előnézet", format: "Formátum",
      exportAs: function (fmt) { return fmt + " exportálása"; },
      nothingTitle: "Nincs kijelölés", boardsChosen: function (n) { return n + " rajztábla kijelölve"; }, boardsHint: "Az egyiket húzva vagy a nyilakkal együtt mozognak.", nothingHint: "Kattints a terv bármely elemére, és itt szerkesztheted.", dsBadge: "Arculat", openPanel: "Tulajdonságok megnyitása", lockEl: "Zárolás", unlockEl: "Feloldás",
      find: "Keresés", findReplace: "Keresés és csere",
      fitContent: "Igazítás a tartalomhoz", nothingToFit: "Nincs mihez igazítani: a rajztábla üres", more: "Továbbiak", printMode: "Nyomtatás", printModes: { fixed: "Rögzített", flow: "Folyó" }, paper: "Papír",
      addGuide: "Segédvonal hozzáadása", guideKinds: { columns: "Oszlopok", rows: "Sorok", grid: "Rács" }, count: "Darab", guideType: "Típus",
      guideTypes: { stretch: "Kitöltő", start: "Elejére", center: "Középre", end: "Végére" }, gutter: "Köz",
      pasteHere: "Beillesztés ide", pasteReplace: "Beillesztés cserével", copyAs: "Másolás mint", copyProps: "Tulajdonságok másolása", pasteProps: "Tulajdonságok beillesztése",
      wrapIn: "Becsomagolás", flex: "Flex", grid: "Rács", flip: "Tükrözés", flipH: "Vízszintes tükrözés", flipV: "Függőleges tükrözés", swapFill: "Kitöltés és szegély cseréje",
      moveTo: "Áthelyezés", toNewPage: "Új oldalra", setThumb: "Legyen ez a bélyegkép", boardLocked: "Zárolt: oldd fel a mozgatáshoz vagy átméretezéshez",
      renamePage: "Átnevezés", tooLong: "Egyszerre ennyi szöveg nem illeszthető be (legfeljebb 1 000 000 karakter)", deletePage: "Oldal törlése", moveUp: "Feljebb", moveDown: "Lejjebb",
      delPageSure: function (name) { return "Törlöd a(z) „" + name + "” oldalt a rajztábláival és jegyzeteivel? A visszavonás (Ctrl+Z) visszahozza."; },
      fitMode: "Beférő", fillMode: "Kitöltő", fullscreen: "Teljes képernyő", viewMode: "Méret", view: "Nézet", playMore: "A lejátszandó rajztábla kiválasztása",
      handoff: "Átadás egy kódoló ügynöknek…", handoffHint: "Illeszd be ezt a promptot egy kódoló ügynök chatjébe.", extra: "További utasítások (nem kötelező)", copyPrompt: "Prompt másolása",
      nextBoard: "Következő rajztábla (Shift: előző)", togglePanels: "A panelek megjelenítése vagy elrejtése", zoomTool: "Nagyítás (Z lenyomva és kattintás; Alt: kicsinyítés)", loading: "Betöltés…" }
  }, L);
  T = Object.assign({}, window.kitCard.words.en, window.kitCard.words[L], T);
  kit.degraded(T.noHost); // no host: said once; the page still shows what it has

  var bar = document.getElementById("dc-bar"), app = document.getElementById("dc-app");
  var viewEl = document.getElementById("dc-view"), world = document.getElementById("dc-world"), panelEl = document.getElementById("dc-panel");
  var canvas = kit.json("canvas.json", null);
  if (!canvas || typeof canvas !== "object" || Array.isArray(canvas)) { app.replaceChildren(h("div", { "class": "kit-empty", text: T.bad })); kit.ready(); return; }
  var editable = !C.thumb;
  var SRC = {};
  ["kit", "logic", "dc", "check", "frame"].forEach(function (k) { var s = document.querySelector('script[data-dc="' + k + '"]'); SRC[k] = s ? s.textContent : ""; });
  var R = Math.round;
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  var holdPress = kit.holdPress;
  function num(v, d) { v = +v; return isFinite(v) ? v : d; }

  // ------------------------------------------------------------------ files
  var PATH = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}(\/[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}){0,3}\.dc\.html$/; // the server's own (api.py save)
  var ID = /^[A-Za-z0-9_-]{1,40}$/;
  function okPath(p) { return typeof p === "string" && PATH.test(p) && p.indexOf("..") < 0; }
  var files = {}, cur = {}; // path -> parsed template, path -> its current text
  Object.keys(C.files).forEach(function (p) {
    if (!/\.dc\.html$/.test(p) || /^ds\//.test(p) || !okPath(p)) return;
    files[p] = DC.parse(kit.fileText(p));
    cur[p] = DC.serialize(files[p]);
  });
  var cssFiles = {};
  Object.keys(C.files).forEach(function (p) { if (/\.css$/i.test(p)) cssFiles[p] = kit.fileText(p); });
  var IMG = /\.(png|jpe?g|gif|webp|svg|avif|woff2?|ttf|otf)$/i; // pictures and fonts the artboards name
  function stem(p) { return p.replace(/\.dc\.html$/, ""); }
  function enc(p) { return encodeURIComponent(stem(p)) + ".dc.html"; }

  // ------------------------------------------------------------------ the index (canvas.json)
  if (!canvas.boards || typeof canvas.boards !== "object" || Array.isArray(canvas.boards)) canvas.boards = {};
  if (!Array.isArray(canvas.order)) canvas.order = [];
  if (!canvas.notes || typeof canvas.notes !== "object" || Array.isArray(canvas.notes)) canvas.notes = {};
  var MAX_PAGES = 40;
  function readPages() { return (Array.isArray(canvas.pages) ? canvas.pages : []).filter(function (p) { return p && ID.test(p.id || ""); }).slice(0, MAX_PAGES); }
  var pages = readPages();
  function canvasText() { return JSON.stringify(canvas, null, 2) + "\n"; }
  function pageOf(x) { return pages.length ? (x && pages.some(function (p) { return p.id === x.page; }) ? x.page : pages[0].id) : null; }
  var auto = {}; // where artboards that canvas.json doesn't list are drawn
  function previewSize(p) {
    var pv = files[p] && files[p].props && files[p].props.$preview;
    return { w: pv && num(pv.width, 0) ? num(pv.width, 880) : 880, h: pv && num(pv.height, 0) ? num(pv.height, 560) : 560 };
  }
  function entry(p) { var e = canvas.boards[p]; return e && typeof e === "object" ? e : null; }
  function geo(p) {
    var e = entry(p) || auto[p] || {}, pv = previewSize(p);
    return { x: num(e.x, 0), y: num(e.y, 0), w: clamp(num(e.w, pv.w), 40, 8000), h: clamp(num(e.h, pv.h), 40, 8000) };
  }
  function boardPaths() {
    var listed = [];
    canvas.order.concat(Object.keys(canvas.boards)).forEach(function (p) { if (okPath(p) && entry(p) && listed.indexOf(p) < 0) listed.push(p); });
    var extra = Object.keys(files).filter(function (p) { return listed.indexOf(p) < 0; }).sort();
    var right = 0;
    listed.forEach(function (p) { var g = geo(p); if (pageOf(entry(p)) === pageOf(null)) right = Math.max(right, g.x + g.w + 80); });
    extra.forEach(function (p) {
      if (!auto[p]) { var pv = previewSize(p); auto[p] = { x: right, y: 0, w: pv.w, h: pv.h }; right += pv.w + 80; }
    });
    return listed.concat(extra);
  }
  /** The artboard's entry in canvas.json, made when the user first changes an unlisted one. */
  function ensureEntry(p) {
    if (!entry(p)) { var g = geo(p); canvas.boards[p] = { x: g.x, y: g.y, w: g.w, h: g.h }; }
    if (canvas.order.indexOf(p) < 0) canvas.order.push(p);
    return canvas.boards[p];
  }
  function titleOf(p) { var e = entry(p); return (e && typeof e.title === "string" && e.title) || p; }
  function propsOf(p) { var e = entry(p); return e && e.props && typeof e.props === "object" ? e.props : {}; }

  // ------------------------------------------------------------------ what a frame gets
  function importsOf(p, seen) {
    seen = seen || {};
    if (seen[p] || !cur[p]) return seen;
    seen[p] = 1;
    var re = /<dc-import\b[^>]*\bname\s*=\s*["']([^"']+)["']/gi, m;
    while ((m = re.exec(cur[p]))) importsOf(DC.sibling(p, m[1]), seen);
    return seen;
  }
  function urlsFor(p) {
    var text = Object.keys(importsOf(p)).map(function (f) { return cur[f]; }).join("\n") + Object.keys(cssFiles).map(function (k) { return cssFiles[k]; }).join("\n");
    var out = {};
    Object.keys(C.files).forEach(function (k) {
      if (!IMG.test(k)) return;
      var tail = k.slice(k.lastIndexOf("/") + 1);
      if (text.indexOf(tail) >= 0) out[k] = kit.fileUrl(k);
    });
    return out;
  }
  var FRAME_CSS = "[data-dc-hidden]{visibility:hidden!important}html.dc-edit,html.dc-edit *{cursor:default!important}html.dc-edit [contenteditable=true],html.dc-edit [contenteditable=true] *{cursor:text!important;outline:none}" +
    "html.dc-canvas{overflow:hidden;scrollbar-width:none}html.dc-canvas::-webkit-scrollbar{display:none}" +
    // an artboard that scrolls (opened in the full-window view) has the kit's thin bar, no arrow buttons; a grey that
    // reads on the artboard's own ground, light or dark (an artboard styling its own bar overrides it)
    "::-webkit-scrollbar{width:8px;height:8px}::-webkit-scrollbar-button{display:none;width:0;height:0}" +
    "::-webkit-scrollbar-track,::-webkit-scrollbar-corner{background:transparent}" +
    "::-webkit-scrollbar-thumb{background:rgba(128,128,128,.42);border-radius:9999px}::-webkit-scrollbar-thumb:hover{background:rgba(128,128,128,.62)}" +
    "[data-dc-ximport]:empty{display:inline-block!important;min-width:24px;min-height:24px;outline:1px dashed #9aa4b2}";
  var SRCDOC = '<!doctype html><html lang="en"><head><meta charset="utf-8"><style>' + FRAME_CSS + "</style><script>" + SRC.kit + "</" + "script><script>" +
    SRC.logic + "</" + "script><script>" + SRC.dc + "</" + "script><script>" + SRC.check + "</" + "script><script>" + SRC.frame + "</" + "script></head><body></body></html>";
  var LOGIC = window.designLogic;
  viewEl.setAttribute("aria-label", T.back); panelEl.setAttribute("aria-label", T.panel); // in the page's language

  var frames = [];
  // The canvas's frames boot a few at a time, in the canvas's order: thirty at once kept the page from showing or
  // answering until the last had loaded. What is sent to one meanwhile waits for it (send).
  // An artboard with a very long text boots alone and until it is drawn: laid out in one go with the others, it kept the
  // page from answering the host for so long that the host took it for dead.
  var waiting = [], booting = 0, HEAVY_CHARS = 50000;
  function isHeavy(frame) { return (cur[frame.path] || "").length > HEAVY_CHARS; }
  function bootNext() {
    while (waiting.length && booting < (isHeavy(waiting[0]) ? 1 : 4) && !frames.some(function (f) { return f.booting && isHeavy(f); })) {
      var next = waiting.shift();
      booting++; next.booting = true;
      if (isHeavy(next)) Promise.race([next.whenReady(), after(20000)]).then(next.booted);
      else next.iframe.addEventListener("load", next.booted, { once: true });
      next.boot();
    }
  }
  /** One artboard frame: opts {inTurn (boots after those before it), path, mode (edit|play|view|export), wheel (forward|native|none), parent, w, h, onMsg}. */
  function Frame(opts) {
    var self = this;
    this.path = opts.path; this.mode = opts.mode; this.wheel = opts.wheel; this.onMsg = opts.onMsg; this.queue = []; this.loaded = false;
    this.reqs = {};
    // data-comment-frame: the host's comment pick goes on inside it (frame.js picks; bridge.js leaves it the pointer).
    this.iframe = h("iframe", { "class": "dc-iframe", title: titleOf(opts.path), sandbox: "allow-scripts allow-popups allow-popups-to-escape-sandbox",
      tabindex: opts.mode === "export" ? "-1" : null, "data-comment-frame": "" });
    this.holder = opts.parent;
    frames.push(this);
    this.booted = function () { if (self.booting) { self.booting = false; booting--; bootNext(); } };
    if (opts.inTurn) { waiting.push(this); bootNext(); } else this.boot();
    this.dispose = function () {
      self.iframe.remove(); frames.splice(frames.indexOf(self), 1);
      if (waiting.indexOf(self) >= 0) waiting.splice(waiting.indexOf(self), 1);
      self.booted();
    };
  }
  /** In the page only now, with its document: put there empty, the browser would load a blank page in it first (30: 0.1 s). */
  Frame.prototype.boot = function () { this.iframe.srcdoc = SRCDOC; this.holder.appendChild(this.iframe); };
  Frame.prototype.init = function () {
    return { t: "init", id: this.path, file: this.path, sources: cur, urls: urlsFor(this.path), css: cssFiles, props: propsOf(this.path),
      mode: this.mode, wheel: this.wheel, ds: ds.css, theme: ds.theme, scripts: ds.scripts };
  };
  Frame.prototype.send = function (m) {
    m.__dc = 1;
    // Not loaded yet: queued for its hello, except the systems, which init() carries as they are then.
    if (!this.loaded) { if (m.t !== "ds") this.queue.push(m); return; }
    try { this.iframe.contentWindow.postMessage(m, "*"); } catch (e) {}
  };
  Frame.prototype.request = function (m) {
    var self = this, id = Math.random().toString(36).slice(2);
    m.req = id;
    return new Promise(function (resolve, reject) {
      var t = setTimeout(function () { if (self.reqs[id]) self.reqs[id]({ error: "the artboard didn't answer" }); }, 90000);
      self.reqs[id] = function (r) { clearTimeout(t); delete self.reqs[id]; if (r.error) reject(new Error(r.error)); else resolve(r); };
      self.send(m);
    });
  };
  /** Drawn (its template mounted), before its pictures and fonts have come: what a pick in it needs. */
  Frame.prototype.whenMounted = function () {
    var self = this;
    if (this.mounted) return Promise.resolve();
    return new Promise(function (r) { (self.mountWaiters = self.mountWaiters || []).push(r); });
  };
  Frame.prototype.whenReady = function () {
    var self = this;
    if (this.ready) return Promise.resolve();
    return new Promise(function (r) { (self.readyWaiters = self.readyWaiters || []).push(r); });
  };
  window.addEventListener("message", function (e) {
    var m = e.data;
    if (!m || m.__dc !== 1) return;
    for (var i = 0; i < frames.length; i++) {
      var f = frames[i];
      if (e.source !== f.iframe.contentWindow) continue;
      if (m.t === "hello") {
        f.loaded = true;
        f.iframe.contentWindow.postMessage(Object.assign(f.init(), { __dc: 1 }), "*");
        f.queue.splice(0).forEach(function (q) { f.iframe.contentWindow.postMessage(q, "*"); });
        return;
      }
      if (m.t === "mounted" || m.t === "ready") {
        f.mounted = true; (f.mountWaiters || []).splice(0).forEach(function (r) { r(); });
        if (f.iframe.parentNode) f.iframe.parentNode.removeAttribute("data-loading"); // drawn: no more "Loading…" under it
      }
      if (m.t === "ready") { f.ready = true; (f.readyWaiters || []).splice(0).forEach(function (r) { r(); }); }
      if (m.t === "raster" && f.reqs[m.req]) { f.reqs[m.req](m); return; }
      if (m.t === "picked") { framePicked(f, m); return; }
      if (f.onMsg) f.onMsg(m, f);
      return;
    }
  });
  function broadcast(m, path) { frames.forEach(function (f) { if (!path || f.path === path) f.send(Object.assign({}, m)); }); }

  // ------------------------------------------------------------------ design system
  // Up to four systems: the first is the canvas's own (its themes); the others add their colors,
  // type styles and CSS. Each is the copy the canvas carries (ds/<namespace>/), so a later edit of a system
  // changes nothing here.
  function readDsRecs() { return (Array.isArray(canvas.designSystems) ? canvas.designSystems : []).filter(function (r) { return r && r.artifact; }).slice(0, 4); }
  var dsRecs = readDsRecs();
  var ds = { rec: dsRecs[0] || null, css: "", themes: [], theme: null, model: null, systems: [], scripts: [], ready: Promise.resolve() };
  /** A system copy's component scripts for the frames: components/lib/*.js (react, then react-dom, then
   *  the rest) and components/bundle.js; null when it has no bundle. */
  function dsScripts(d) {
    var bundle = d && d.base ? kit.fileText(d.base + "components/bundle.js") : null;
    if (bundle == null) return null;
    var lib = d.base + "components/lib/";
    function rank(n) { return /^react-dom([.-]|$)/i.test(n) ? 1 : /^react([.-]|$)/i.test(n) ? 0 : 2; }
    var libs = Object.keys(C.files).map(function (p) { return p.indexOf(lib) === 0 ? p.slice(lib.length) : null; })
      .filter(function (n) { return n && /\.js$/i.test(n) && n.indexOf("/") < 0; })
      .sort(function (a, b) { return rank(a) - rank(b) || (a < b ? -1 : 1); })
      .map(function (n) { return { name: n, code: kit.fileText(lib + n) || "" }; });
    return { id: d.base, libs: libs, bundle: bundle };
  }
  if (dsRecs.length && window.dsKit) {
    ds.ready = Promise.all(dsRecs.map(function (r) {
      return window.dsKit.load(r).catch(function () { return null; });
    })).then(function (all) {
      var got = all.filter(Boolean);
      if (!got.length) return;
      var models = [];
      all.forEach(function (d, i) {
        if (!d) return;
        try { var m = window.dsKit.model(d.tokens || {}); models.push(m); ds.systems.push({ title: dsRecs[i].title || dsRecs[i].artifact, model: m }); } catch (e) {}
      });
      // The others' CSS first, the canvas's own system last: on a clash, its own wins.
      ds.css = got.slice(1).concat(got.slice(0, 1)).map(function (d) { return window.dsKit.css(d) || ""; }).join("\n");
      ds.themes = all[0] ? window.dsKit.themes(all[0]) || [] : [];
      if (models.length) {
        var seen = {};
        ds.model = {
          colors: [].concat.apply([], models.map(function (m) { return m.colors; })).filter(function (c) { if (seen[c.name]) return false; seen[c.name] = 1; return true; }),
          resolve: function (name, theme) { for (var i = 0; i < models.length; i++) { var v = models[i].resolve(name, theme); if (v) return v; } return null; },
          type: { groups: [].concat.apply([], models.map(function (m) { return m.type.groups; })) },
          // the systems' font families (each a --font-<key> variable their CSS declares)
          fontKeys: [].concat.apply([], models.map(function (m) { return m.type.familyKeys || []; }))
            .filter(function (k, i, all) { return all.indexOf(k) === i; }),
          // a family's tokens (spacing, radius, shadow) across the systems: [{name, value}]
          tokens: function (key) {
            var out = [];
            models.forEach(function (m) { m.families.forEach(function (f) { if (f.key === key) out = out.concat(f.tokens); }); });
            return out;
          }
        };
      }
      ds.scripts = got.map(dsScripts).filter(Boolean);
      broadcast({ t: "ds", css: ds.css, scripts: ds.scripts });
      if (themeBtn) themeBtn.hidden = ds.themes.length < 2;
      if (sel && sel.path) renderPanel();
    }).catch(function () {});
  }
  /** The theme the canvas keeps (designSystems[0].theme), shown in every artboard. */
  function savedTheme() { var t = dsRecs[0] && dsRecs[0].theme; return typeof t === "string" && t ? t : null; }
  function showTheme(id) { if (id === ds.theme) return; ds.theme = id; broadcast({ t: "theme", theme: ds.theme }); }
  function setTheme(id) {
    if (!editable) { showTheme(id || null); return; } // an earlier version: looked at in it, not kept
    if (!dsRecs[0] || (id || null) === savedTheme()) return;
    checkpoint();
    if (id) dsRecs[0].theme = id; else delete dsRecs[0].theme;
    showTheme(savedTheme()); changed();
  }
  ds.theme = savedTheme();

  // ------------------------------------------------------------------ thumbnail: the artboard set as it (else the launch one), fitted
  var paths = boardPaths();
  var launch = canvas.launch && typeof canvas.launch === "object" ? canvas.launch : {};
  if (launch.page && pages.some(function (p) { return p.id === launch.page; })) var startPage = launch.page;
  if (C.thumb) {
    var tp = thumbnailOf();
    if (!tp || !files[tp]) { app.replaceChildren(h("div", { "class": "kit-empty", text: T.empty })); kit.ready(); return; }
    var g0 = geo(tp), box = h("div", { "class": "dc-thumb" });
    app.replaceChildren(box);
    var k0 = Math.min(innerWidth / g0.w, innerHeight / g0.h);
    box.style.cssText = "width:" + g0.w + "px;height:" + g0.h + "px;transform:translate(" + (innerWidth - g0.w * k0) / 2 + "px," + (innerHeight - g0.h * k0) / 2 + "px) scale(" + k0 + ")";
    var done = false;
    var finish = function () { if (!done) { done = true; kit.ready(); } };
    // The systems first, so the picture has their styles and components.
    Promise.race([ds.ready, new Promise(function (r) { setTimeout(r, 3000); })]).then(function () {
      new Frame({ path: tp, mode: "view", wheel: "none", parent: box }).whenReady().then(finish);
    });
    setTimeout(finish, 8000);
    return;
  }

  // ------------------------------------------------------------------ the canvas
  var z = 1, tx = 0, ty = 0, page = startPage || pageOf(null);
  var boards = {}; // path -> {path, el, wrap, strip, frame, err, playing, errors}
  var overlay = h("div", { "class": "dc-overlay" }), notesLayer = h("div", { "class": "dc-notes" });
  world.append(notesLayer, overlay);
  function apply() {
    world.style.transform = "translate(" + tx + "px," + ty + "px) scale(" + z + ")";
    if (z !== drawnZoom) {
      drawnZoom = z;
      world.style.setProperty("--z", z); world.style.setProperty("--inv", 1 / z);
      drawSel(); // its handles keep their size on screen
    }
    if (!followRaf) followRaf = requestAnimationFrame(followView);
  }
  /** What lies over the canvas goes after it, once a frame however many moves came in it. */
  var drawnZoom = 0, followRaf = 0;
  function followView() {
    followRaf = 0;
    if (!tools.hidden) placeToolbar();
    crowdStrips(); // the breadcrumb too
    sendView();
    if (commentPicking) sendPick();
    if (window.hermes && window.hermes.moved) window.hermes.moved(); // a comment's pin follows a pan or a zoom
  }
  // A frame's name strip keeps its screen size at any zoom: zoomed far out it would reach over a title or another
  // frame above it. One that meets anything stays hidden until there is room (its name truncates, its buttons go
  // when the frame is narrow on screen: design.css).
  var stripsRaf = 0;
  function stripsSoon() { if (!stripsRaf) stripsRaf = requestAnimationFrame(function () { stripsRaf = 0; crowdStrips(); }); }
  function crowdStrips() {
    var frames = [], others = []; // every place read first, then written: one layout however many artboards
    Object.keys(boards).forEach(function (p) { var b = boards[p]; if (!b.el.hidden) frames.push({ path: p, rect: b.wrap.getBoundingClientRect(), strip: b.strip.getBoundingClientRect(), z: +b.el.style.zIndex || 0 }); });
    notesLayer.querySelectorAll(".dc-note").forEach(function (n) { others.push(n.getBoundingClientRect()); });
    var shown = [], left = vrect().left;
    frames.forEach(function (frame) {
      var p = frame.path, b = boards[p], r = frame.strip, hit = function (o) { return o.width && r.left + 1 < o.right && o.left < r.right - 1 && r.top + 1 < o.bottom && o.top < r.bottom - 1; };
      // its name would lie over a frame above it, struck through by that one's edge; a frame it stands on itself is
      // its ground, one in front would cover it
      var on = function (o) { var a = frame.rect; return a.left < o.right && o.left < a.right && a.top < o.bottom && o.top < a.bottom; };
      var covering = frames.some(function (f) { return f.path !== p && hit(f.rect) && (f.z > frame.z || !on(f.rect)); });
      var crowded = covering || others.some(hit) || shown.some(hit);
      if (!crowded) shown.push(r);
      if (b.strip.style.visibility !== (crowded ? "hidden" : "")) b.strip.style.visibility = crowded ? "hidden" : "";
      // cut by the canvas's left edge: its name (or handle) in the part in sight, at that edge (V6h: an empty
      // 26 px sliver read as no strip at all); its full name in its tooltip
      var cut = Math.max(0, Math.min(r.width, left - r.left)), pad = cut >= 1 ? Math.round(cut) + "px" : "";
      if (b.strip.style.paddingLeft !== pad) b.strip.style.paddingLeft = pad;
      var fit = stripFit(b, r.width - cut);
      if (b.strip.getAttribute("data-fit") !== fit) b.strip.setAttribute("data-fit", fit);
    });
    placeCrumbs(); // the strips it keeps off are the ones shown now
  }
  /** What a strip w px wide on screen shows (design.css data-fit): its buttons and its name (cut with an ellipsis, at
   *  least six letters' room: ""), or, too narrow for that, its buttons and its handle ("grip"), or, too narrow
   *  for its buttons, its name or handle alone ("none"). Its buttons go last (V6s: Play and Full window were gone from
   *  every frame under 110 px, a 99 px one in a 1500 px window too). */
  var SBTN = 24, GRIP = 16, measure = null;
  function stripFit(b, w) {
    var n = b.strip.querySelectorAll(".dc-sbtn:not([hidden])").length, room = w - n * SBTN;
    if (!n) return "";
    if (b.nameW == null || b.nameFor !== b.name.textContent) {
      measure = measure || document.createElement("canvas").getContext("2d");
      measure.font = getComputedStyle(b.strip).font;
      b.nameFor = b.name.textContent; b.nameW = measure.measureText(b.nameFor).width;
    }
    var dot = b.el.classList.contains("is-interactive") ? 13 : 0;
    return room >= Math.min(dot + b.nameW + 6, dot + 52) ? "" : room >= GRIP ? "grip" : "none";
  }
  function vrect() { return viewEl.getBoundingClientRect(); }
  function zoomAt(f, sx, sy) {
    var nz = clamp(z * f, 0.02, 8), wx = (sx - tx) / z, wy = (sy - ty) / z;
    z = nz; tx = sx - wx * z; ty = sy - wy * z; apply();
  }
  function zoomTo(nz) { var r = vrect(); zoomAt(nz / z, r.width / 2, r.height / 2); }
  function fitRect(b, max) {
    var r = vrect(), pad = 64, foot = editable ? 112 : pad; // the tools' row, and over it the selection's bar
    if (!b || b.w <= 0) return;
    z = clamp(Math.min((r.width - pad * 2) / b.w, (r.height - pad - foot) / b.h, max || 1), 0.02, 8);
    tx = (r.width - b.w * z) / 2 - b.x * z; ty = pad + (r.height - pad - foot - b.h * z) / 2 - b.y * z;
    apply();
  }
  function bounds(list) {
    var xs = [], ys = [], xe = [], ye = [];
    list.forEach(function (b) { xs.push(b.x); ys.push(b.y); xe.push(b.x + b.w); ye.push(b.y + b.h); });
    if (!xs.length) return null;
    var x = Math.min.apply(null, xs), y = Math.min.apply(null, ys);
    return { x: x, y: y, w: Math.max.apply(null, xe) - x, h: Math.max.apply(null, ye) - y };
  }
  function onPage(p) { return pageOf(entry(p) || auto[p]) === page; }
  function pagePaths() { return paths.filter(onPage); }
  function fitAll() {
    var list = pagePaths().map(function (p) { var g = geo(p); return { x: g.x, y: g.y - 30, w: g.w, h: g.h + 30 }; });
    Object.keys(canvas.notes).forEach(function (id) { var n = canvas.notes[id]; if (n && pageOf(n) === page && isFinite(n.x)) list.push({ x: +n.x, y: +n.y, w: +n.maxW || +n.w || 200, h: 80 }); });
    fitRect(bounds(list), 1);
  }
  function center(p) {
    var g = geo(p), r = vrect();
    tx = r.width / 2 - (g.x + g.w / 2) * z; ty = r.height / 2 - (g.y + g.h / 2) * z; apply();
  }

  // wheel and trackpad: pan; ctrl/pinch: zoom about the pointer
  function wheel(dx, dy, dm, ctrl, sx, sy, shift) {
    var k = dm === 1 ? 16 : dm === 2 ? 400 : 1;
    dx *= k; dy *= k;
    if (ctrl) { zoomAt(LOGIC.wheelZoom(dy, dm), sx, sy); return; }
    if (shift && !dx) { dx = dy; dy = 0; }
    tx -= dx; ty -= dy; apply();
  }
  viewEl.addEventListener("wheel", function (e) {
    e.preventDefault();
    var r = vrect();
    wheel(e.deltaX, e.deltaY, e.deltaMode, e.ctrlKey || e.metaKey, e.clientX - r.left, e.clientY - r.top, e.shiftKey);
  }, { passive: false });
  var space = false;
  function setSpace(on) { if (space === on) return; space = on; viewEl.classList.toggle("is-space", on); broadcast({ t: "space", on: on }); }
  // drag the empty canvas (or space-drag, middle-drag anywhere) to pan
  function onGround(e) { return e.target === viewEl || e.target === world || e.target === notesLayer || e.target === overlay; }
  viewEl.addEventListener("contextmenu", function (e) {
    if (!onGround(e) || commentPicking) return;
    e.preventDefault();
    groundMenu(pointAt(e.clientX, e.clientY));
  });
  // Z held: a click zooms in there (Alt: out); the artboards let it through meanwhile (design.css is-zoomtool)
  var zoomHold = false;
  function setZoomHold(on) { if (zoomHold !== on) { zoomHold = on; viewEl.classList.toggle("is-zoomtool", on); } }
  viewEl.addEventListener("pointerdown", function (e) {
    if (!zoomHold || e.button !== 0) return;
    e.preventDefault(); e.stopImmediatePropagation();
    var r = vrect();
    zoomAt(e.altKey ? 0.5 : 2, e.clientX - r.left, e.clientY - r.top);
  });
  viewEl.addEventListener("pointerdown", function (e) {
    var onBg = onGround(e);
    if (!(e.button === 1 || (e.button === 0 && (space || onBg)))) return;
    e.preventDefault();
    if (onBg && e.button === 0 && !space) {
      commitAll(); select(null, []); selectBoard(null);
      if (editable && tool === "select") { marquee(e); return; } // the empty canvas: a box selects (Space, the middle button, Hand pan)
    }
    dragToPan(e);
  });
  function dragToPan(e) {
    var x0 = e.clientX, y0 = e.clientY, t0 = tx, u0 = ty;
    viewEl.classList.add("is-panning");
    holdPress(viewEl, e, function (ev) { tx = t0 + ev.clientX - x0; ty = u0 + ev.clientY - y0; apply(); },
      // left on, the artboards would stay deaf to clicks (pointer-events: none)
      function () { viewEl.classList.remove("is-panning"); });
  }
  /** A box dragged on the empty canvas: an artboard it holds whole is selected; else, inside one artboard, the top
   *  elements it touches (its frame says which). */
  function marquee(e) {
    var a = worldAt(e), box = h("div", { "class": "dc-marquee" });
    notesLayer.appendChild(box);
    var rect = null;
    holdPress(viewEl, e, function (ev) {
      var b = worldAt(ev);
      rect = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
      box.style.cssText = "left:" + rect.x + "px;top:" + rect.y + "px;width:" + rect.w + "px;height:" + rect.h + "px";
    }, function () {
      box.remove();
      if (!rect || rect.w + rect.h < 4) return;
      var meets = function (g) { return rect.x < g.x + g.w && g.x < rect.x + rect.w && rect.y < g.y + g.h && g.y < rect.y + rect.h; };
      var holds = function (g) { return rect.x <= g.x && rect.y <= g.y && rect.x + rect.w >= g.x + g.w && rect.y + rect.h >= g.y + g.h; };
      var paths = pagePaths(), whole = paths.filter(function (p) { return holds(geo(p)); }), touched = paths.filter(function (p) { return meets(geo(p)); });
      if (whole.length) { selectBoard(whole[0]); return; }
      if (touched.length !== 1 || !boards[touched[0]] || !boards[touched[0]].frame) return;
      var p = touched[0], g = geo(p), root = rootOf(p);
      if (!root) return;
      var k = (boards[p].frame.iframe.offsetWidth || g.w) / (g.w || 1); // world px to the frame's
      var tids = Array.prototype.filter.call(root.children, function (c) { return typeof c.__dcTid === "number"; }).map(function (c) { return c.__dcTid; });
      boards[p].frame.send({ t: "marquee", tids: tids, rect: { x: (rect.x - g.x) * k, y: (rect.y - g.y) * k, w: rect.w * k, h: rect.h * k } });
    });
  }
  var framePan = null;

  // ------------------------------------------------------------------ artboards
  var COLORS = { gray: "#5f5e5a", red: "#b42318", orange: "#b54708", green: "#2b7a3d", teal: "#0f766e", blue: "#1d5bd8", purple: "#6d3fd1", pink: "#b8336a" };
  var FILLS = { gray: "#ebeae6", red: "#fdd8d3", orange: "#fde2c4", green: "#d6efd4", teal: "#cdeeea", blue: "#d9e6ff", purple: "#e6ddff", pink: "#fbd9e8" };
  function paint(c, map, fallback) { return map[c] || (typeof c === "string" && /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%deg]+\))$/i.test(c) ? c : fallback); }
  function makeBoard(p) {
    var b = { path: p, playing: false, errors: [] };
    b.el = h("div", { "class": "dc-board", "data-path": p });
    // the artboard's picture: a new comment's pin may lie on it (data-comment-under: its words and controls are not
    // the page's to keep off; the artboard picks inside its own frame)
    b.wrap = h("div", { "class": "dc-frame", "data-comment-under": "" });
    b.name = h("span", { "class": "dc-name" });
    // chrome that acts while a comment is picked (bridge.js data-comment-use: V6u, its double click opened nothing), but
    // never drags then (a pick is a look)
    // focusable: Shift+F10 or the menu key opens its menu (the contextmenu event comes to it), F2 renames it
    b.strip = h("div", { "class": "dc-strip", "data-comment-keep": "", "data-comment-use": "", tabindex: "0", role: "button", "aria-haspopup": "menu" }, [h("span", { "class": "dc-grip", "aria-hidden": "true", html: kit.icon("frame") }),
      h("span", { "class": "dc-dot", "aria-hidden": "true" }), b.name]);
    b.tw = sbtn("sliders", T.tweaks, function () { selectBoard(p); setTab("tweaks"); });
    b.playBtn = sbtn("play", T.play, function () { setPlay(b, !b.playing); });
    b.full = sbtn("expand", T.expand, function () { openFocus(p); });
    b.strip.append(b.tw, b.playBtn, b.full, sbtn("download", T.png, function () { selectBoard(p); exportPng(); }));
    b.err = h("div", { "class": "dc-err", hidden: true });
    b.guides = h("div", { "class": "dc-guides" });
    // the size handle: the design's chrome, never a part to comment on (V6w: it rang and took a draft while picking)
    b.resize = h("div", { "class": "dc-resize", title: T.size, "data-comment-keep": "" });
    b.el.append(b.strip, b.wrap, b.guides, b.err, b.resize);
    world.insertBefore(b.el, notesLayer);
    b.strip.addEventListener("pointerdown", function (e) { if (editable && e.button === 0 && !e.target.closest("button") && !commentPicking && !b.name.isContentEditable) dragBoard(e, b); });    b.strip.addEventListener("dblclick", function (e) { if (!e.target.closest("button") && !b.name.isContentEditable) openFocus(p); });
    b.strip.addEventListener("contextmenu", function (e) { if (commentPicking || b.name.isContentEditable) return; e.preventDefault(); boardMenu(b.strip, p); });
    b.strip.addEventListener("keydown", function (e) {
      if (e.key !== "F2" || e.target !== b.strip || !editable) return;
      e.preventDefault(); e.stopPropagation();
      selectBoard(p); renameBoard(p);
    });
    b.resize.addEventListener("pointerdown", function (e) { if (editable && e.button === 0) resizeBoard(e, b); });
    boards[p] = b;
    layoutBoard(b);
    return b;
  }
  /** Right click on an artboard's name: what its strip and panel already do, in one menu. */
  function boardMenu(anchor, p) {
    selectBoard(p);
    var en = entry(p) || {}, at = canvas.order.indexOf(p), items = [];
    if (editable) items.push({ label: T.copyEl, keys: "Ctrl+C", onClick: function () { copiedBoard = p; } },
      { label: T.paste, keys: "Ctrl+V", disabled: !files[copiedBoard], onClick: pasteBoard },
      { label: T.dupBoard, keys: "Ctrl+D", disabled: !files[p], onClick: function () { duplicateBoard(p); } },
      { label: (en.locked ? T.unlockEl : T.lockEl), keys: "Ctrl+L", onClick: function () { lockBoard(p); } }, { sep: true });
    items.push({ label: T.copyAs, items: copyAsItems(p) });
    if (editable) items.push({ label: T.copyProps, keys: "Ctrl+Alt+C", disabled: !rootOf(p), onClick: function () { copyLook(rootOf(p)); } }, { sep: true }, { label: T.moveTo, items: [{ label: T.toFront, keys: "]", disabled: at === canvas.order.length - 1, onClick: function () { orderBoard(p, true); } },
      { label: T.toBack, keys: "[", disabled: at === 0, onClick: function () { orderBoard(p, false); } },
      { label: T.toNewPage, disabled: pages.length >= MAX_PAGES, onClick: function () { boardToNewPage(p); } }] }, { sep: true },
      { label: T.rename, keys: "F2", onClick: function () { renameBoard(p); } },
      { label: T.setThumb, on: thumbnailOf() === p, onClick: function () { checkpoint(); canvas.thumbnail = p; changed(); } });
    items.push({ label: T.expand, onClick: function () { openFocus(p); } }, { label: T.sel, keys: "Shift+2", onClick: zoomSel });
    if (tweakKeys(p).length) items.push({ label: T.tweaks, onClick: function () { setTab("tweaks"); } });
    if (editable) items.push({ sep: true }, { label: T.del, keys: "Delete", onClick: function () { confirmDeleteBoard(anchor, p); } });
    kit.menu(anchor, items);
    focusMenu();
  }
  /** Right click on the empty canvas. */
  function groundMenu(anchor) {
    kit.menu(anchor, [editable ? { label: T.paste, keys: "Ctrl+V", disabled: !files[copiedBoard], onClick: pasteBoard } : null,
      editable ? { label: T.selectEvery, keys: "Ctrl+A", disabled: !pagePaths().length, onClick: selectAllBoards } : null,
      { label: T.fit, keys: "Shift+1", onClick: fitAll }, { label: T.find, keys: "Ctrl+F", onClick: function () { finder.open(false); } },
      editable ? { label: T.newPage, disabled: pages.length >= MAX_PAGES, onClick: newPage } : null]);
    focusMenu();
  }
  // A copied artboard (Ctrl+C with it selected): Paste puts a copy of it on this page.
  var copiedBoard = null;
  function pasteBoard() { if (files[copiedBoard]) duplicateBoard(copiedBoard); }
  function lockBoard(p) { checkpoint(); var en = ensureEntry(p); if (en.locked) delete en.locked; else en.locked = true; changed(); renderPanel(); }
  function boardLocked(p) { var locked = !!(entry(p) || {}).locked; if (locked) kit.toast(T.boardLocked); return locked; }
  /** In front of the other artboards (the end of canvas.order) or behind them. */
  function orderBoard(p, toFront) {
    checkpoint();
    ensureEntry(p);
    canvas.order = canvas.order.filter(function (x) { return x !== p; });
    if (toFront) canvas.order.push(p); else canvas.order.unshift(p);
    layoutAll(); changed();
  }
  function boardToNewPage(p) {
    commitAll(); checkpoint();
    var id = addPage();
    if (!id) return;
    ensureEntry(p).page = id;
    changed(); setPage(id); fitAll(); selectBoard(p);
  }
  /** The thumbnail's artboard: the one set (Set as thumbnail), the launch one, else the first page's first. */
  function thumbnailOf() {
    if (files[canvas.thumbnail]) return canvas.thumbnail;
    var launch = canvas.launch && typeof canvas.launch === "object" ? canvas.launch : {};
    return launch.view === "focused" && files[launch.file] ? launch.file : paths.filter(function (p) { return files[p] && pageOf(entry(p)) === pageOf(null); })[0] || paths[0];
  }
  /** The artboard's title typed over its name in its strip (Enter or a click away keeps it, Esc leaves it); a strip
   *  too narrow to show its name: the Properties panel's Title field. */
  function renameBoard(p) {
    var b = boards[p];
    if (!b || !editable) return;
    if (!b.name.getClientRects().length) {
      setTab("design");
      var input = panelEl.querySelector(".dc-pbody input[type=text]");
      if (input) { input.focus(); input.select(); }
      return;
    }
    var before = titleOf(p), cancelled = false, nameEl = b.name;
    nameEl.contentEditable = "plaintext-only";
    if (nameEl.contentEditable !== "plaintext-only") nameEl.contentEditable = "true";
    nameEl.setAttribute("role", "textbox"); nameEl.setAttribute("aria-label", T.rename);
    nameEl.focus();
    var range = document.createRange(); range.selectNodeContents(nameEl);
    var selection = getSelection(); selection.removeAllRanges(); selection.addRange(range);
    function onKey(e) {
      e.stopPropagation();
      if (e.key === "Enter") { e.preventDefault(); nameEl.blur(); }
      if (e.key === "Escape") { e.preventDefault(); cancelled = true; nameEl.blur(); }
    }
    nameEl.giveTyped = function () {
      var text = nameEl.textContent.replace(/\s+/g, " ").trim();
      if (text && text !== before) { checkpoint(); ensureEntry(p).title = text; changed(); }
    };
    function done() {
      nameEl.removeEventListener("blur", done); nameEl.removeEventListener("keydown", onKey);
      nameEl.contentEditable = "false"; nameEl.removeAttribute("role"); nameEl.removeAttribute("aria-label");
      if (!cancelled) nameEl.giveTyped();
      nameEl.giveTyped = null;
      layoutBoard(b); renderPanel(); drawCrumbs();
      if (cancelled) b.strip.focus();
    }
    nameEl.addEventListener("blur", done);
    nameEl.addEventListener("keydown", onKey);
  }
  /** A free path for a copy of the artboard p, beside it in its folder: <name>-2.dc.html, -3, … */
  function copyPath(p) {
    var cut = stem(p).lastIndexOf("/") + 1, folder = stem(p).slice(0, cut), name = stem(p).slice(cut).slice(0, 90), n = 2, q;
    do { q = folder + name + "-" + n++ + ".dc.html"; } while (cur[q] != null || files[q] || entry(q));
    return q;
  }
  /** The first x right of the box g where a box its size sits 80 px clear of every artboard on that page. */
  function freeXRightOf(g, onPage) {
    var GAP = 80, x = g.x + g.w + GAP;
    var others = boardPaths().filter(function (q) { return pageOf(entry(q)) === onPage; }).map(geo);
    for (var moved = true; moved;) {
      moved = false;
      others.forEach(function (o) {
        var near = x < o.x + o.w + GAP && x + g.w + GAP > o.x && g.y < o.y + o.h + GAP && g.y + g.h + GAP > o.y;
        if (near) { x = o.x + o.w + GAP; moved = true; }
      });
    }
    return x;
  }
  function duplicateBoard(p) {
    if (!files[p]) return;
    commitAll();
    var copy = copyPath(p), g = geo(p), en = JSON.parse(JSON.stringify(entry(p) || {})), at = canvas.order.indexOf(p);
    if (page) en.page = page;
    en.x = freeXRightOf(g, pageOf(en)); en.y = g.y; en.w = g.w; en.h = g.h; en.title = T.copyName(titleOf(p));
    checkpoint();
    cur[copy] = cur[p]; files[copy] = DC.parse(cur[copy]);
    canvas.boards[copy] = en;
    canvas.order.splice(at < 0 ? canvas.order.length : at + 1, 0, copy);
    layoutAll(); changed(); selectBoard(copy);
  }
  /** The kit's question in a menu by the strip: Cancel first (the focus on it), Delete after it. */
  /** The other artboards that show p inside them (<dc-import>, at any depth). */
  function importersOf(p) { return Object.keys(cur).filter(function (q) { return q !== p && importsOf(q)[p]; }); }
  function confirmDeleteBoard(anchor, p) {
    var users = importersOf(p).map(titleOf);
    kit.menu(anchor, [{ hint: T.delBoardSure(titleOf(p)) }].concat(users.length ? [{ hint: T.usedIn(users.slice(0, 3).join(", ") + (users.length > 3 ? "…" : "")) }] : [],
      [{ label: T.cancel, onClick: function () {} }, { label: T.del, onClick: function () { deleteBoard(p); } }]),
      function () { if (boards[p]) boards[p].strip.focus(); });
    var cancel = document.querySelector(".kit-menu button");
    if (cancel) cancel.focus();
  }
  // Uploads only a deleted artboard showed: "live" (saved), removed by the next save while nothing uses them;
  // "gone" (removed), saved again when an undo brings their artboard back.
  var droppedUploads = {};
  function uploadUsed(u) {
    return Object.keys(cur).some(function (p) { return String(cur[p] || "").indexOf(u) >= 0; }) || Object.keys(cssFiles).some(function (k) { return cssFiles[k].indexOf(u) >= 0; });
  }
  function deleteBoard(p, inStep) { // inStep: part of a change that made its own undo step (a page deleted)
    commitAll();
    if (!inStep) checkpoint();
    if (focus && focus.path === p) closeFocus();
    var text = cur[p] || "";
    Object.keys(C.files).forEach(function (u) { if (/^uploads\//.test(u) && !uploads[u] && text.indexOf(u) >= 0) droppedUploads[u] = droppedUploads[u] || "live"; });
    delete cur[p]; delete files[p]; delete auto[p]; delete canvas.boards[p];
    var gone = {}; gone[p] = null;
    broadcast({ t: "src", sources: gone }); // the artboards importing it show it gone (their error says so)
    canvas.order = canvas.order.filter(function (x) { return x !== p; });
    if (canvas.launch && canvas.launch.file === p) delete canvas.launch;
    if (canvas.thumbnail === p) delete canvas.thumbnail;
    if (sel.path === p) select(null, []);
    if (selBoard === p) selectBoard(null);
    layoutAll(); changed();
  }
  function sbtn(icon, title, fn) { // acts while a comment is picked too (bridge.js data-comment-use: V6s)
    var bt = h("button", { type: "button", "class": "dc-sbtn", "data-comment-use": "", title: title, "aria-label": title, html: kit.icon(icon) });
    bt.addEventListener("pointerdown", function (e) { e.stopPropagation(); });
    bt.addEventListener("click", function (e) { e.stopPropagation(); fn(); });
    return bt;
  }

  function layoutBoard(b) {
    if (trying) return;
    var p = b.path, g = geo(p), e = entry(p) || {}, z0 = canvas.order.indexOf(p);
    b.el.style.cssText = "left:" + g.x + "px;top:" + g.y + "px;width:" + g.w + "px;height:" + g.h + "px;--bw:" + g.w + "px;z-index:" + (z0 < 0 ? 1 : z0 + 2);
    b.el.hidden = !onPage(p);
    b.el.classList.toggle("is-frameless", !!e.frameless);
    b.wrap.style.borderRadius = num(e.radius, 0) ? num(e.radius, 0) + "px" : "";
    b.name.textContent = titleOf(p);
    b.strip.title = titleOf(p); // its name in a tooltip, also when the strip is too narrow to show it (design.css)
    b.strip.setAttribute("aria-label", titleOf(p));
    b.strip.toggleAttribute("data-short", titleOf(p).length <= 6);
    b.el.classList.toggle("is-interactive", !!e.is_interactive);
    b.playBtn.hidden = !e.is_interactive;
    b.tw.hidden = !tweakKeys(p).length;
    b.el.classList.toggle("is-missing", !files[p]);
    if (!files[p]) { b.err.hidden = false; b.err.textContent = T.missing + ": " + p; }
    drawGuides(b, e.guides);
    stripsSoon();
    if (!b.frame && !b.el.hidden && files[p]) {
      b.wrap.setAttribute("data-loading", T.loading);
      b.frame = new Frame({ path: p, mode: editable ? "edit" : "view", wheel: "forward", inTurn: true, parent: b.wrap, onMsg: function (m) { boardMsg(b, m); } });
      if (b.markTids) b.frame.send({ t: "marks", tids: b.markTids });
    }
  }
  var GUIDE_TINT = "rgba(255,0,0,.1)"; // a layout guide's colour when it names none
  function drawGuides(b, gs) {
    b.guides.replaceChildren();
    if (!Array.isArray(gs)) return;
    var g = geo(b.path);
    gs.slice(0, 6).forEach(function (gd) {
      if (!gd || gd.hidden) return;
      var col = paint(gd.color, {}, GUIDE_TINT), kind = gd.kind;
      if (kind === "grid") {
        var s = clamp(num(gd.size, 8), 2, 400);
        b.guides.appendChild(h("div", { "class": "dc-guide-grid", style: "background-image:linear-gradient(to right," + col + " 1px,transparent 1px),linear-gradient(to bottom," + col + " 1px,transparent 1px);background-size:" + s + "px " + s + "px" }));
        return;
      }
      var rows = kind === "rows", total = rows ? g.h : g.w, margin = num(gd.margin, 0), gutter = num(gd.gutter, rows ? 8 : 24);
      var align = gd.align || "stretch", count = gd.count, size = num(gd.size, rows ? 8 : 80), offset = num(gd.offset, 0), tracks = [];
      if (align === "stretch") {
        if (count === "auto" || count == null) count = rows ? Math.floor((total - 2 * margin + gutter) / (size + gutter)) : 12;
        count = clamp(num(count, 12), 1, 200);
        var tw = (total - 2 * margin - gutter * (count - 1)) / count;
        for (var i = 0; i < count; i++) tracks.push([margin + i * (tw + gutter), tw]);
      } else {
        if (count === "auto" || count == null) count = Math.floor((total - offset + gutter) / (size + gutter));
        count = clamp(num(count, 1), 1, 200);
        var span = count * size + (count - 1) * gutter;
        var start = align === "start" ? offset : align === "end" ? total - offset - span : (total - span) / 2;
        for (var j = 0; j < count; j++) tracks.push([start + j * (size + gutter), size]);
      }
      tracks.forEach(function (t) {
        b.guides.appendChild(h("div", { "class": "dc-guide", style: rows ? "left:0;right:0;top:" + t[0] + "px;height:" + t[1] + "px;background:" + col
          : "top:0;bottom:0;left:" + t[0] + "px;width:" + t[1] + "px;background:" + col }));
      });
    });
  }
  // The artboards' layout guides (canvas.json "guides"), shown or not for the whole canvas; not saved.
  var guidesShown = true;
  function hasGuides() { return paths.some(function (p) { var gs = (entry(p) || {}).guides; return Array.isArray(gs) && gs.length > 0; }); }
  function toggleGuides() { guidesShown = !guidesShown; viewEl.classList.toggle("dc-noguides", !guidesShown); sayViewCommandsSoon(); }
  function layoutAll() {
    paths = boardPaths();
    Object.keys(boards).forEach(function (p) { if (paths.indexOf(p) < 0) { if (boards[p].frame) boards[p].frame.dispose(); boards[p].el.remove(); delete boards[p]; } });
    paths.forEach(function (p) { if (boards[p]) layoutBoard(boards[p]); else makeBoard(p); });
    renderNotes(); drawSel();
  }
  function showErrors(b) {
    var has = b.errors.length > 0;
    b.el.classList.toggle("has-error", has);
    if (files[b.path]) {
      b.err.hidden = !has;
      b.err.replaceChildren();
      if (has) {
        b.err.append(h("span", { text: T.error + ": " + b.errors[0] }));
        if (editable && window.hermes && window.hermes.send) {
          var fx = h("button", { type: "button", "class": "dc-fix", text: T.fixIt });
          fx.addEventListener("pointerdown", function (e) { e.stopPropagation(); });
          fx.addEventListener("click", function (e) {
            e.stopPropagation();
            window.hermes.send(T.fixMsg(b.path, String(b.errors[0]).slice(0, 300)), { artboard: b.path }, { deliver: "send" })
              .then(function (r) { if (!(r && r.mode === "declined")) kit.toast(T.sent, 0, "success"); }).catch(function (er) { kit.toast(String(er && er.message || er), 0, "error"); });
          });
          b.err.append(fx);
        }
      }
    }
  }

  function movableBoards() { return selectedBoards().filter(function (p) { return !(entry(p) || {}).locked; }); }
  function dragBoard(e, b) {
    e.preventDefault();
    commitAll();
    var together = selectedBoards().indexOf(b.path) >= 0 && alsoBoards.length > 0; // one of several: they all move, a click selects it alone
    if (!together) selectBoard(b.path);
    if ((entry(b.path) || {}).locked) return; // selected, never moved (a click is no mistake to tell of)
    var x0 = e.clientX, y0 = e.clientY, g = geo(b.path), started = false;
    var from = movableBoards().map(function (p) { return { path: p, at: geo(p) }; });
    holdPress(b.strip, e, function (ev) {
      var dx = (ev.clientX - x0) / z, dy = (ev.clientY - y0) / z;
      if (!started) { if (Math.abs(ev.clientX - x0) < 3 && Math.abs(ev.clientY - y0) < 3) return; started = true; checkpoint(); }
      var x = R(g.x + dx), y = R(g.y + dy);
      if (!ev.altKey) { x = R(x / 8) * 8; y = R(y / 8) * 8; }
      from.forEach(function (one) {
        var en = ensureEntry(one.path);
        en.x = R(one.at.x + x - g.x); en.y = R(one.at.y + y - g.y);
        if (boards[one.path]) layoutBoard(boards[one.path]);
      });
      drawSel();
    }, function () { if (started) changed(); else if (together) selectBoard(b.path); });
  }
  function resizeBoard(e, b) {
    e.preventDefault(); e.stopPropagation();
    if (document.activeElement) document.activeElement.blur(); // as resizeEl
    if (boardLocked(b.path)) return;
    var x0 = e.clientX, y0 = e.clientY, g = geo(b.path), started = false;
    viewEl.classList.add("is-resizing"); // as resizeEl
    holdPress(b.resize, e, function (ev) {
      if (!started) { started = true; checkpoint(); }
      var en = ensureEntry(b.path);
      en.w = clamp(R(g.w + (ev.clientX - x0) / z), 40, 8000); en.h = clamp(R(g.h + (ev.clientY - y0) / z), 40, 8000);
      layoutBoard(b); drawSel();
    }, function () { viewEl.classList.remove("is-resizing"); if (started) { changed(); renderPanel(); } });
  }

  // ------------------------------------------------------------------ notes: titles and stickies
  var SIZES = { s: 14, m: 17, l: 22, xl: 28, xxl: 36 }, TSIZES = { s: 40, m: 52, l: 64, xl: 72, xxl: 96 };
  /** A note's words, a long text in pieces (DC.piecesOf). The middle ones are nested in pairs: typing over a selection,
   *  the browser lays the note out again for every node it takes out (125 pieces side by side: 5 to 40 s). */
  function noteWords(text) {
    var pieces = DC.piecesOf(String(text || "")), middle = pieces.slice(1, -1);
    if (!middle.length) return pieces;
    while (middle.length > 2) {
      var pairs = [];
      for (var i = 0; i < middle.length; i += 2) pairs.push(h("span", null, middle.slice(i, i + 2)));
      middle = pairs;
    }
    return [pieces[0]].concat(middle, pieces[pieces.length - 1]);
  }
  function renderNotes() {
    notesLayer.replaceChildren();
    stripsSoon();
    if (firstChoice) drawFirstChoice(); // undefined until the chrome is built
    Object.keys(canvas.notes).forEach(function (id) {
      var n = canvas.notes[id];
      if (!n || typeof n !== "object" || !isFinite(+n.x) || !isFinite(+n.y) || pageOf(n) !== page) return;
      var el;
      if (n.kind === "title1") {
        var fs = typeof n.size === "number" ? n.size : TSIZES[n.size] || 72;
        el = h("div", { "class": "dc-note dc-title1" }, noteWords(n.text));
        el.style.cssText = "left:" + n.x + "px;top:" + n.y + "px;font-size:" + fs + "px;color:" + paint(n.color, COLORS, "var(--dc-note-fg)") +
          (n.bold === false ? ";font-weight:400" : "") + (n.italic ? ";font-style:italic" : "");
        notesLayer.appendChild(el);
        var maxW = num(n.maxW, 0), maxH = num(n.maxH, 0);
        if (maxW && el.scrollWidth > maxW) el.style.fontSize = Math.max(12, fs * maxW / el.scrollWidth) + "px";
        if (maxH && el.offsetHeight > maxH) el.style.fontSize = Math.max(12, parseFloat(el.style.fontSize) * maxH / el.offsetHeight) + "px";
        if (maxW) el.style.maxWidth = maxW + "px";
      } else if (!n.kind) {
        var w = clamp(num(n.w, 240), 60, 2000), fz = typeof n.size === "number" ? n.size : SIZES[n.size] || 17;
        el = h("div", { "class": "dc-note dc-sticky" }, noteWords(n.text));
        el.style.cssText = "left:" + n.x + "px;top:" + n.y + "px;width:" + w + "px;max-height:" + (num(n.maxH, 0) || w * 4 / 3) + "px;font-size:" + fz + "px;" +
          "background:" + paint(n.fill, FILLS, "#fdf1b8") + ";color:" + paint(n.color, COLORS, "#2b2a26") + (n.bold ? ";font-weight:600" : "") + (n.italic ? ";font-style:italic" : "");
        notesLayer.appendChild(el);
      } else if (n.kind === "link" && /^https?:\/\/[^\s"<>]+$/i.test(String(n.url || ""))) {
        // A link card: a page the canvas points at (its title, or the host, and the address).
        var u = String(n.url), host = u.replace(/^https?:\/\//i, "").split(/[\/?#]/)[0];
        el = h("div", { "class": "dc-note dc-link" }, [
          h("a", { href: u, target: "_blank", rel: "noopener noreferrer", "class": "dc-link-t", text: String(n.text || host).slice(0, 200) }),
          h("span", { "class": "dc-link-u", text: u.slice(0, 300) })]);
        el.style.cssText = "left:" + n.x + "px;top:" + n.y + "px;width:" + clamp(num(n.w, 320), 120, 2000) + "px";
        notesLayer.appendChild(el);
      } else if ((n.kind === "rect" || n.kind === "oval") && num(n.w, 0) && num(n.h, 0)) {
        el = h("div", { "class": "dc-note dc-shape" });
        el.style.cssText = "left:" + n.x + "px;top:" + n.y + "px;width:" + n.w + "px;height:" + n.h + "px;border-radius:" + (n.kind === "oval" ? "50%" : "4px") +
          ";background:" + paint(n.fill, FILLS, "transparent") + ";border-color:" + paint(n.color, COLORS, "var(--color-fg-muted)");
        notesLayer.appendChild(el);
      } else if (n.kind === "line" || n.kind === "arrow" || n.kind === "pen") {
        // drawn with a tool: a straight stroke (x,y to x2,y2), or a pen stroke (points from x,y)
        var pts = n.kind === "pen" ? (Array.isArray(n.points) ? n.points : []).filter(function (q) { return Array.isArray(q) && isFinite(+q[0]) && isFinite(+q[1]); }).slice(0, 4000)
          : [[0, 0], [num(n.x2, +n.x + 200) - n.x, num(n.y2, +n.y) - n.y]];
        if (pts.length > 1) {
          var xs = pts.map(function (q) { return +q[0]; }), ys = pts.map(function (q) { return +q[1]; }), pad = 12;
          var x0 = Math.min.apply(null, xs) - pad, y0 = Math.min.apply(null, ys) - pad, bw = Math.max.apply(null, xs) - x0 + pad, bh = Math.max.apply(null, ys) - y0 + pad;
          var path = pts.map(function (q, k) { return (k ? "L" : "M") + (q[0] - x0) + " " + (q[1] - y0); }).join("");
          if (n.kind === "arrow") { // the head: two short strokes back from the tip
            var q1 = pts[0], q2 = pts[1], ang = Math.atan2(q2[1] - q1[1], q2[0] - q1[0]), hx = q2[0] - x0, hy = q2[1] - y0;
            [ang + 2.6, ang - 2.6].forEach(function (t) { path += "M" + hx + " " + hy + "L" + (hx + 16 * Math.cos(t)) + " " + (hy + 16 * Math.sin(t)); });
          }
          el = h("div", { "class": "dc-note dc-draw", html: '<svg width="' + bw + '" height="' + bh + '" viewBox="0 0 ' + bw + " " + bh + '" fill="none" stroke="currentColor" stroke-width="' +
            clamp(num(n.w, 3), 1, 24) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + path + '"/></svg>' });
          el.style.cssText = "left:" + (+n.x + x0) + "px;top:" + (+n.y + y0) + "px;color:" + paint(n.color, COLORS, "var(--dc-note-fg)");
          el.__off = { x: x0, y: y0 };
          notesLayer.appendChild(el);
        }
      }
      if (!el) return;
      el.setAttribute("data-note", id);
      if (editable) {
        el.addEventListener("pointerdown", function (e) { if (e.button === 0 && el.contentEditable !== "true") dragNote(e, el, id); });
        if (n.kind === "title1" || !n.kind) el.addEventListener("dblclick", function () { editNote(el, id); });
      }
      if (id === selNote) el.classList.add("is-sel");
    });
  }
  function dragNote(e, el, id) {
    e.preventDefault(); e.stopPropagation();
    commitAll();
    if (!el.isConnected) el = noteEl(id); // the note typed in was just left: the notes are drawn again
    var n = canvas.notes[id], x0 = e.clientX, y0 = e.clientY, nx = +n.x, ny = +n.y, started = false, off = el.__off || { x: 0, y: 0 };
    var ex = isFinite(+n.x2) ? +n.x2 - nx : null, ey = isFinite(+n.y2) ? +n.y2 - ny : null;
    holdPress(el, e, function (ev) {
      if (!started) { if (Math.abs(ev.clientX - x0) + Math.abs(ev.clientY - y0) < 4) return; started = true; checkpoint(); }
      n.x = R(nx + (ev.clientX - x0) / z); n.y = R(ny + (ev.clientY - y0) / z);
      if (ex != null) { n.x2 = n.x + ex; n.y2 = n.y + ey; }
      el.style.left = n.x + off.x + "px"; el.style.top = n.y + off.y + "px";
    }, function () { if (started) changed(); });
  }
  function noteEl(id) { return notesLayer.querySelector('[data-note="' + id + '"]'); }
  /** The note's words typed in place; one left with no words goes (it would stay as a thin bar, or as nothing to see). */
  function editNote(el, id) {
    var before = el.textContent;
    el.contentEditable = "plaintext-only";
    if (el.contentEditable !== "plaintext-only") el.contentEditable = "true";
    el.focus();
    var r = document.createRange(); r.selectNodeContents(el); var s = getSelection(); s.removeAllRanges(); s.addRange(r);
    function done() {
      el.removeEventListener("blur", done);
      el.contentEditable = "false";
      var text = el.innerText.replace(/\n$/, "");
      if (text !== before) { checkpoint(); canvas.notes[id].text = text; changed(); }
      if (!text.trim()) { delete canvas.notes[id]; changed(); }
      renderNotes();
    }
    el.addEventListener("blur", done);
    el.addEventListener("keydown", function (e) { e.stopPropagation(); if (e.key === "Escape" || (e.key === "Enter" && canvas.notes[id].kind === "title1")) { e.preventDefault(); el.blur(); } });
  }

  // ------------------------------------------------------------------ messages from artboards
  var errorsSaid = {}, layoutLinesLeft = 10;
  function boardMsg(b, m) {
    switch (m.t) {
      case "error":
        b.errors = Array.isArray(m.errors) ? m.errors.map(String) : [];
        // the page's own errors are what ha_check reads (bridge.js diagnostics): an artboard's, once each, said here
        b.errors.forEach(function (er) { var said = b.path + ": " + er; if (!errorsSaid[said]) { errorsSaid[said] = 1; console.error("Artboard " + said); } });
        showErrors(b); sendView(); break;
      case "layout": // at most 10 lines a version, of all the artboards
        var faults = (m.lines || []).slice(0, layoutLinesLeft);
        layoutLinesLeft -= faults.length;
        faults.forEach(function (line) { console.error("Layout: " + b.path + ": " + line); });
        if (b.layoutTold) b.layoutTold();
        break;
      case "bound": kit.toast(T.bound); break;
      case "locked": kit.toast(T.elLocked); break;
      case "tooLong": kit.toast(T.tooLong, 0, "error"); break;
      case "sel":
        if (b.playing) break;
        if (m.board) { select(null, []); selectBoard(b.path); break; }
        receiveSel(b, m); break;
      case "hover": hoverRect = m.rect ? { path: b.path, r: m.rect } : null; drawHover(); break;
      case "wheel": var p = toView(b, m.x, m.y); wheel(m.dx, m.dy, m.dm, m.ctrl, p.x, p.y, false); break;
      case "pan":
        if (m.ph === "start") { framePan = { sx: m.sx, sy: m.sy }; viewEl.classList.add("is-panning"); }
        else if (m.ph === "move" && framePan) { tx += m.sx - framePan.sx; ty += m.sy - framePan.sy; framePan.sx = m.sx; framePan.sy = m.sy; apply(); }
        else { framePan = null; viewEl.classList.remove("is-panning"); }
        break;
      case "down":
        // a press in an artboard takes the keys here, as one on the canvas does (bridge.js): Ctrl+Z after a drag
        if (!document.hasFocus()) window.focus();
        artboardPressed(true);
        closeMenus();
        if (sel.path && sel.path !== b.path) { boards[sel.path] && boards[sel.path].frame && boards[sel.path].frame.send({ t: "commit" }); }
        break;
      case "up": artboardPressed(false); break;
      case "key":
        if (!singleKeys && !m.up && m.key.length === 1 && m.key !== " " && !m.ctrl && !m.meta && !m.alt) break;
        // Esc while a new comment's box is open closes it (the bridge's, as one pressed here)
        if (m.key === "Escape" && !m.up && document.documentElement.hasAttribute("data-comment-open")) window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
        // C in an artboard: comment mode, as the bridge does for a C pressed on the canvas (an artboard has no bridge)
        else if (/^[cC]$/.test(m.key) && !m.up && !m.ctrl && !m.meta && !m.alt && !m.shift && window.hermes && window.hermes.pick) { pickAtOnce(); window.hermes.pick(); }
        else key(m);
        break;
      case "draft": draft = { path: b.path, tid: m.tid, html: m.html }; saves.tell(); break;
      case "editing": draft = null; editing = m.on ? { path: b.path, tid: m.tid } : null; saves.tell(); drawTools(); sendView(); break;
      case "text": applyText(b.path, m.tid, m.html); break;
      case "link": followLink(b.path, m.file); break;
      case "drop": replaceImage(b.path, m.tid, m.url, m.type, m.size); break;
      case "fit": // Fit to content: the height its content takes
        if (!(m.h > 0)) { kit.toast(T.nothingToFit); break; }
        checkpoint(); ensureEntry(b.path).h = clamp(R(m.h), 40, 8000); layoutBoard(b); drawSel(); changed(); renderPanel();
        break;
      case "marks": b.marks = m.rects || {}; break;
      case "found": b.found = m.rects || {}; if (finder.isOpen()) finder.step(0); break;
      case "menu": frameMenu(b, m); break;
      case "moved": if (Array.isArray(m.tids)) moveEls(b.path, m.tids, +m.dx || 0, +m.dy || 0, !!m.copy, Array.isArray(m.from) ? m.from : null); break;
      case "reorder": placeAmongSiblings(b.path, m.tid, +m.index, !!m.copy); break;
      case "altpick": if (window.hermes && window.hermes.comment && b.frame) b.frame.send({ t: "where", tid: m.tid, k: scaleOf(b.frame) }); break;
    }
  }
  /** While a press in an artboard is held, the selection's toolbar and handles let the pointer through to it: over them
   *  its frame would get neither the moves nor the release, the drag left half done. Its release may also be out here. */
  function artboardPressed(held) { document.documentElement.classList.toggle("dc-pressed", held); }
  function artboardReleased() {
    if (!document.documentElement.classList.contains("dc-pressed")) return;
    artboardPressed(false);
    broadcast({ t: "release" }); // its frame heard no release: what it drags ends too
  }
  window.addEventListener("pointermove", function (e) { if (!e.buttons) artboardReleased(); }, true);
  window.addEventListener("pointerup", artboardReleased, true);
  /** The artboard's template again in its frame (an edit the template refused: the frame's preview undone). */
  function resend(p) { var o = {}; o[p] = cur[p]; broadcast({ t: "src", sources: o }); }
  /** Placed (absolute) elements moved by dx, dy (their left and top) from where they are, or from where a drag
   *  started (from: [{x, y}]); copy: a copy of each stays where it was. */
  function moveEls(p, tids, dx, dy, copy, from) {
    var ns = tids.map(function (t) { return nodeOf(p, t); }).filter(Boolean);
    var places = tids.map(placeOf);
    if (!ns.length || ns.length !== tids.length || places.some(function (pl) { return !pl || !pl.abs; })) { resend(p); return; }
    if (from && from.length === tids.length) places = places.map(function (pl, i) { return { abs: true, box: { x: +from[i].x || 0, y: +from[i].y || 0 } }; });
    if (ns.some(function (n) { return styleBound(n, "left") || styleBound(n, "top"); })) { kit.toast(T.bound); resend(p); return; }
    if (refused(ns)) { resend(p); return; }
    checkpoint();
    ns.forEach(function (n, i) {
      if (copy) n.parentNode.insertBefore(n.cloneNode(true), n);
      styleOn(n, "left", R(places[i].box.x + dx) + "px"); styleOn(n, "top", R(places[i].box.y + dy) + "px");
    });
    settle(p, ns);
  }
  /** An element in a flow put at index among its parent's children (counted as drawn, its own place included);
   *  copy: a copy goes there, it stays. A parent the template repeats or leaves out (its count differs): not moved. */
  function placeAmongSiblings(p, tid, index, copy) {
    var n = nodeOf(p, tid), par = n && n.parentNode;
    if (!par || par.nodeType !== 1 || !(index >= 0)) { resend(p); return; }
    var sibs = Array.prototype.slice.call(par.children);
    if (sibs.some(function (s) { return /^(sc-for|sc-if)$/.test(s.localName); }) || index > sibs.length || refused([n])) { resend(p); return; }
    checkpoint();
    var moving = copy ? n.cloneNode(true) : n;
    par.insertBefore(moving, sibs[index] || null);
    settle(p, [moving]);
  }
  function toView(b, x, y) {
    var r = b.wrap.getBoundingClientRect(), v = vrect(), k = r.width / geo(b.path).w;
    return { x: r.left - v.left + x * k, y: r.top - v.top + y * k };
  }

  // ------------------------------------------------------------------ selection
  var sel = { path: null, tids: [], info: {} }, selBoard = null, alsoBoards = [], hoverRect = null, editing = null; // alsoBoards: selected with selBoard (Select all)
  var selLayer = h("div"), hoverBox = h("div", { "class": "dc-hover", hidden: true });
  overlay.append(selLayer, hoverBox);
  function receiveSel(b, m) {
    var items = (m.items || []).filter(function (it) { return it && typeof it.tid === "number" && it.count > 0; });
    // An artboard saying it has nothing selected after another took the selection (its answer to the deselect it
    // was sent, which comes after the new one's): the selection stays the new one's (V6: a click from the landing
    // page into a phone lost it, its toolbar and its properties).
    if (!items.length && sel.path !== b.path) return;
    if (m.moving) { // a drag or a resize on its way: only where they are now; the card has its fields again at its end
      if (sel.path !== b.path) return;
      items.forEach(function (i) { var known = sel.info[i.tid]; if (known) sel.info[i.tid] = Object.assign({}, known, { rects: i.rects, place: i.place }); }); // a new one: a resize holds the one it began with
      drawSel(); placeTools();
      return;
    }
    var same = !sel.asked && sel.path === b.path && items.map(function (i) { return i.tid; }).join() === sel.tids.join();
    if (sel.path && sel.path !== b.path && boards[sel.path] && boards[sel.path].frame) boards[sel.path].frame.send({ t: "select", tids: [] });
    selBoard = null;
    if (items.length && selNote) selectNote(null); // one thing selected at a time: Delete removes only it
    sel = { path: items.length ? b.path : null, tids: items.map(function (i) { return i.tid; }), info: {} };
    items.forEach(function (i) { sel.info[i.tid] = i; });
    drawSel(); drawTools(); drawCrumbs();
    if (!same) renderPanel(); else refreshComputed();
    sendView();
    keepSized();
  }
  /** Select elements (tids) of an artboard: the frame answers with where they are. */
  function select(path, tids, scroll) {
    if (trying) return;
    if (sel.path && sel.path !== path && boards[sel.path] && boards[sel.path].frame) boards[sel.path].frame.send({ t: "select", tids: [] });
    if (!path || !tids.length) { sel = { path: null, tids: [], info: {} }; drawSel(); drawTools(); drawCrumbs(); renderPanel(); sendView(); return; }
    selBoard = null;
    if (boards[path] && boards[path].frame) boards[path].frame.send({ t: "select", tids: tids, scroll: !!scroll });
  }
  /** select() where the elements' numbers changed: the new ones count at once, not only when the frame answers (a Delete
   *  pressed right after it took the neighbour). */
  function reselect(path, tids) {
    if (trying) return;
    select(path, tids);
    if (tids.length) sel = { path: path, tids: tids.slice(), info: {}, asked: true };
  }
  function selectedBoards() { return selBoard ? [selBoard].concat(alsoBoards.filter(function (p) { return boards[p]; })) : []; }
  function selectAllBoards() { var list = pagePaths(); if (list.length) selectBoard(list[0], list.slice(1)); }
  function selectBoard(p, also) {
    if (p && sel.path) select(null, []);
    if (p && selNote) selectNote(null);
    selBoard = p; alsoBoards = also || [];
    drawSel(); drawTools(); drawCrumbs(); renderPanel(); sendView();
  }
  function drawSel() {
    if (trying) return;
    var chosen = selectedBoards();
    selLayer.replaceChildren();
    Object.keys(boards).forEach(function (p) { boards[p].el.classList.toggle("is-selected", chosen.indexOf(p) >= 0); });
    chosen.forEach(function (p) {
      if (!boards[p] || !onPage(p)) return;
      var g = geo(p);
      selLayer.appendChild(h("div", { "class": "dc-selbox is-board", style: "left:" + g.x + "px;top:" + g.y + "px;width:" + g.w + "px;height:" + g.h + "px;border-radius:" + (boards[p].wrap.style.borderRadius || 0) }));
    });
    if (sel.path && boards[sel.path] && onPage(sel.path)) {
      var o = geo(sel.path);
      var turned = turnedOne();
      if (turned) selLayer.appendChild(h("div", { "class": "dc-selbox" + (editing ? " is-editing" : ""), style: "left:" + (o.x + turned.x - turned.w / 2) + "px;top:" + (o.y + turned.y - turned.h / 2) +
        "px;width:" + turned.w + "px;height:" + turned.h + "px;transform:matrix(" + [turned.turn.a, turned.turn.b, turned.turn.c, turned.turn.d, 0, 0].join() + ")" }));
      else sel.tids.forEach(function (tid) {
        ((sel.info[tid] || {}).rects || []).forEach(function (r) {
          var x = Math.max(0, r.x), y = Math.max(0, r.y), x2 = Math.min(o.w, r.x + r.w), y2 = Math.min(o.h, r.y + r.h);
          if (x2 < x || y2 < y) return;
          selLayer.appendChild(h("div", { "class": "dc-selbox" + (editing ? " is-editing" : ""), style: "left:" + (o.x + x) + "px;top:" + (o.y + y) + "px;width:" + (x2 - x) + "px;height:" + (y2 - y) + "px" }));
        });
      });
      // several selected: one box round them all (they move together: a press on any drags them all)
      var all = sel.tids.length > 1 && bounds(sel.tids.map(function (t) { return ((sel.info[t] || {}).rects || [])[0]; }).filter(Boolean));
      if (all) selLayer.appendChild(h("div", { "class": "dc-selbox is-group", style: "left:" + (o.x + all.x) + "px;top:" + (o.y + all.y) + "px;width:" + all.w + "px;height:" + all.h + "px" }));
      var one = sel.tids.length === 1 && sel.info[sel.tids[0]], r1 = one && one.count === 1 && one.rects[0];
      // on the box as the artboard shows it (cut at its edges, as the outline is)
      var cx = r1 && Math.max(0, r1.x), cy = r1 && Math.max(0, r1.y), cw = r1 && Math.min(o.w, r1.x + r1.w) - cx, ch = r1 && Math.min(o.h, r1.y + r1.h) - cy;
      // A box small on screen has its handles outside it: on its edges they would cover it, and a drag of a line of
      // text would resize it (R4-6).
      var outX = cw * z < 24 ? 4 / z : 0, outY = ch * z < 24 ? 4 / z : 0;
      if (editable && r1 && cw > 0 && ch > 0 && one.place && !editing && !selLocked()) HANDLES.forEach(function (hd) {
        var hx = o.x + cx + cw * hd[1] + outX * (2 * hd[1] - 1), hy = o.y + cy + ch * hd[2] + outY * (2 * hd[2] - 1), at = turned && LOGIC.turnedHandle(turned, turned.turn, 2 * hd[1] - 1, 2 * hd[2] - 1);
        if (at) { hx = o.x + turned.x + at.x; hy = o.y + turned.y + at.y; }
        var el = h("div", { "class": "dc-handle", "data-handle": hd[0], style: "left:" + hx + "px;top:" + hy + "px;cursor:" + (at ? at.cursor : hd[3]) });
        el.addEventListener("pointerdown", function (e) { if (e.button === 0) resizeEl(e, hd[0]); });
        selLayer.appendChild(el);
      });
    }
    drawHover();
  }
  var HANDLES = [["nw", 0, 0, "nwse-resize"], ["n", 0.5, 0, "ns-resize"], ["ne", 1, 0, "nesw-resize"], ["e", 1, 0.5, "ew-resize"],
    ["se", 1, 1, "nwse-resize"], ["s", 0.5, 1, "ns-resize"], ["sw", 0, 1, "nesw-resize"], ["w", 0, 0.5, "ew-resize"]];
  /** The one selected element when its transform turns it: its middle x, y on the artboard, its size before the turn. */
  function turnedOne() {
    var info = sel.tids.length === 1 && sel.info[sel.tids[0]], turn = info && info.count === 1 && info.place && LOGIC.turnOf(info.computed.transform);
    if (!turn) return null;
    var r = info.rects[0], box = info.place.box;
    return { turn: turn, x: r.x + r.w / 2, y: r.y + r.h / 2, w: box.w, h: box.h };
  }
  /** A handle dragged: the element's size (and, placed, its left and top) as it goes, written at the end. Shift keeps
   *  its proportions, Alt grows it from its centre; a turned one goes along its own axes. Width and height in the template leave padding and border out
   *  (content-box), as the element draws them. */
  function resizeEl(e, handle) {
    e.preventDefault(); e.stopPropagation();
    var p = sel.path, tid = sel.tids[0], textBefore = cur[p];
    if (document.activeElement) document.activeElement.blur(); // a field's value is kept, the keys go to the element
    var n = nodeOf(p, tid), info = null, pl = null, b = boards[p], outdated = cur[p] === textBefore ? null : sel.info[tid];
    if (!n || !b || !b.frame) return;
    if (["width", "height", "left", "top"].some(function (k) { return styleBound(n, k); })) { kit.toast(T.bound); return; }
    var k = (b.frame.iframe.offsetWidth || 1) / (geo(p).w || 1), x0 = e.clientX, y0 = e.clientY, next = null;
    function stylesOf(bx) {
      var s = { width: Math.max(0, R(bx.w - pl.extraW)) + "px", height: Math.max(0, R(bx.h - pl.extraH)) + "px" };
      if (pl.abs) { s.left = bx.x + "px"; s.top = bx.y + "px"; }
      return Object.assign(s, keptPlace(info, bx.w, bx.h, pl.abs ? bx.x - pl.box.x : 0, pl.abs ? bx.y - pl.box.y : 0));
    }
    function follow(ev) {
      var dx = (ev.clientX - x0) / z * k, dy = (ev.clientY - y0) / z * k;
      if (!info) {
        if (!sel.info[tid] || sel.info[tid] === outdated) return; // the frame has yet to draw the field's value
        info = sel.info[tid]; pl = info.place;
      }
      var turn = LOGIC.turnOf(info.computed.transform);
      next = (turn ? LOGIC.turnedResize : LOGIC.resizeBox).apply(null, [pl.box].concat(turn || [], [handle, dx, dy, ev.shiftKey, ev.altKey && pl.abs]));
      if (turn) {
        var by = LOGIC.turnedShift(pl.box, next, turn);
        next = { x: pl.box.x + by.dx, y: pl.box.y + by.dy, w: next.w, h: next.h };
      }
      b.frame.send({ t: "preview", tid: tid, styles: stylesOf(next) });
    }
    // a value just typed moves the handle from under the pointer: the artboard's frame there would take the drag
    viewEl.classList.add("is-resizing");
    // held by the canvas, not the handle: the handles are drawn again as the element changes (its own goes with them)
    holdPress(viewEl, e, follow, function () {
      viewEl.classList.remove("is-resizing");
      if (!next) return;
      checkpoint();
      var s = stylesOf(next);
      Object.keys(s).forEach(function (prop) { styleOn(n, prop, s[prop]); });
      commitFile(p); select(p, [tid]);
    });
  }
  function drawHover() {
    var hr = hoverRect;
    if (!hr || !boards[hr.path] || (sel.path === hr.path && editing)) { hoverBox.hidden = true; return; }
    var o = geo(hr.path), r = hr.r;
    hoverBox.hidden = false;
    hoverBox.style.cssText = "left:" + (o.x + r.x) + "px;top:" + (o.y + r.y) + "px;width:" + r.w + "px;height:" + r.h + "px";
  }

  // breadcrumb: the selected element's template ancestors
  var crumbs = h("nav", { "class": "dc-crumbs", "data-comment-keep": "", "aria-label": T.crumbs, hidden: true });
  viewEl.appendChild(crumbs);
  function nodeOf(path, tid) { var f = files[path]; return f ? f.nodes[tid] : null; }
  function tagLabel(n) {
    var t = n.localName;
    if (t === "dc-import") return "<" + (n.getAttribute("name") || "import") + ">";
    var cls = (n.getAttribute("class") || "").trim().split(/\s+/)[0];
    return t + (n.id ? "#" + n.id : cls && cls.indexOf("{{") < 0 ? "." + cls : "");
  }
  function ancestors(n) {
    var out = [];
    for (var p = n; p && p.nodeType === 1; p = p.parentNode) if (!/^(sc-for|sc-if)$/.test(p.localName)) out.unshift(p);
    return out;
  }
  /** A part as a person calls it, never its tag: the name its source gives it (a component's, an aria-label, a
   *  picture's alt, a title, an id), else its own words (a heading's, a link's), else its role ("Group"). */
  function partName(n) {
    if (n.localName === "dc-import") return n.getAttribute("name") || T.roles.component;
    var given = n.getAttribute("aria-label") || (n.localName === "img" && n.getAttribute("alt")) || n.getAttribute("title") || n.id;
    if (given && given.indexOf("{{") < 0) return clipWords(given, 24);
    var own = Array.prototype.filter.call(n.childNodes, function (c) { return c.nodeType === 3; }).map(function (c) { return c.nodeValue; }).join(" ");
    if (own.trim() && own.indexOf("{{") < 0) return clipWords(own, 24);
    return T.roles[roleOf(n)];
  }
  function roleOf(n) {
    var t = n.localName;
    if (/^h[1-6]$/.test(t)) return "heading";
    if (/^(img|picture|video|canvas)$/.test(t)) return "picture";
    if (t === "button") return "button";
    if (t === "a") return "link";
    if (/^(ul|ol|dl)$/.test(t)) return "list";
    if (/^(input|textarea|select)$/.test(t)) return "field";
    if (n.namespaceURI !== "http://www.w3.org/1999/xhtml") return "shape";
    if (/^(p|span|label|b|strong|em|i|small|blockquote|figcaption|dt|dd)$/.test(t)) return "text";
    return "group";
  }
  /** The selection's breadcrumb: the artboard, then each ancestor of the element, each a button selecting it (the
   *  canvas's, and the Properties sheet's while the sheet covers the canvas's). [] when nothing is selected. */
  function crumbParts() {
    var n = sel.path && sel.tids.length ? nodeOf(sel.path, sel.tids[sel.tids.length - 1]) : null;
    if (!n && selectedBoards().length !== 1) return [];
    var bp = sel.path || selBoard, out = [h("button", { type: "button", text: titleOf(bp), onclick: function () { selectBoard(bp); } })];
    if (n) ancestors(n).forEach(function (a) {
      out.push(h("span", { "class": "dc-crumb-sep", text: "›", "aria-hidden": "true" }),
        h("button", { type: "button", "class": a === n ? "is-on" : null, text: partName(a), onclick: function () { select(sel.path, [a.__dcTid]); } }));
    });
    return out;
  }
  function drawCrumbs() {
    var parts = crumbParts();
    crumbs.replaceChildren.apply(crumbs, parts);
    crumbs.hidden = !parts.length;
    if (parts.length) placeCrumbs();
  }
  /** The breadcrumb's place, the first of the canvas's corners (over the drawing tools at the left, then
   *  at the right; the top left, the top right) that covers neither the selection nor its
   *  toolbar and, where one does, no frame, name strip or note (the toolbar's rule: toolSpot); none away from the
   *  selection and its toolbar: not shown. */
  function placeCrumbs() {
    crumbs.style.display = ""; crumbs.style.left = ""; // measured at its CSS left: its whole width
    if (crumbs.hidden || !crumbs.getClientRects().length) return;
    var v = vrect(), cw = crumbs.offsetWidth, ch = crumbs.offsetHeight;
    var edge = function (p) { return p && p.isConnected && p.getClientRects().length ? p.getBoundingClientRect().top : null; };
    var foot = edge(toolPill);
    // the Properties card floats over the canvas: its left edge is the canvas's right for the corners at the right
    var cardOpen = !panelEl.hidden && panelEl.getClientRects().length, right = cardOpen ? Math.min(v.right, panelEl.getBoundingClientRect().left) : v.right;
    var low = (foot == null ? v.bottom - 4 : foot) - 8 - ch, xl = v.left + 12, xr = Math.max(xl, right - 12 - cw);
    var spots = [[xl, low], [xr, low], [xl, v.top + 12], [xr, v.top + 12]];
    var must = [selScreenRect()], content = [];
    if (!tools.hidden && tools.getClientRects().length) must.push(tools.getBoundingClientRect());
    if (cardOpen) must.push(panelEl.getBoundingClientRect());
    Object.keys(boards).forEach(function (p) {
      var b = boards[p];
      if (!b.el.isConnected || !b.el.getClientRects().length) return;
      content.push(b.el.getBoundingClientRect());
      if (b.strip.style.visibility !== "hidden" && b.strip.getClientRects().length) content.push(b.strip.getBoundingClientRect());
    });
    notesLayer.querySelectorAll(".dc-note").forEach(function (n) { content.push(n.getBoundingClientRect()); });
    var hits = function (s, list) { return list.some(function (q) { return q && s[0] < q.right && q.left < s[0] + cw && s[1] < q.bottom && q.top < s[1] + ch; }); };
    var ok = spots.filter(function (s) { return !hits(s, must); }), at = ok.filter(function (s) { return !hits(s, content); })[0] || ok[0];
    if (!at) { crumbs.style.display = "none"; return; }
    crumbs.style.left = at[0] - v.left + "px"; crumbs.style.top = at[1] - v.top + "px";
  }

  // ------------------------------------------------------------------ element toolbar
  var toolsFit = {}; // its size, measured in the room it had (drawTools: again)
  var tools = h("div", { "class": "dc-tools", "data-comment-keep": "", hidden: true, role: "toolbar" });
  document.body.appendChild(tools);
  // the Properties card's fields and popovers, on this canvas's selection
  var card = window.kitCard({ logic: LOGIC, words: T, shared: shared, computed: computed, bound: anyBound, set: function (prop, value, live) { setStyle(prop, value, live); },
    setAll: function (styles) { setStyles(styles); }, redraw: function () { renderPanel(); }, openers: [panelEl, tools],
    tokens: function (family) { return ds.model ? ds.model.tokens(family) : []; }, resolve: function (name) { return ds.model && ds.model.resolve(name, ds.theme); }, colorSets: colorSets });
  var row = card.row, section = card.section, iconBtn = card.iconBtn, fieldKeys = card.fieldKeys, givesValue = card.givesValue, numField = card.numField, menuField = card.menuField, segField = card.segField,
    colorField = card.colorField, closePop = card.closePop, popover = card.popover, colorPopover = card.colorPopover;
  function tbtn(icon, label, fn, withText) {
    var b = h("button", { type: "button", "class": "kit-btn", title: label, "aria-label": label, html: kit.icon(icon) });
    if (withText) b.appendChild(h("span", { text: label }));
    b.run = fn; // fn(anchor): what it opens, opens there (the toolbar's More menu runs a dropped item from itself)
    b.addEventListener("click", function () { fn(b); });
    return b;
  }
  /** The Properties sheet's actions while it covers the toolbar (narrow: renderPanel): the toolbar's own for what is
   *  selected, every one (More's too), but the one opening this sheet. One taken closes the sheet and acts from the
   *  toolbar on the canvas (a popover opens by its button there). */
  function sheetActions() {
    return toolItems().filter(function (b) { return !b.classList.contains("dc-tmore") && b.getAttribute("aria-label") !== T.openPanel; }).map(function (b) {
      var label = b.getAttribute("aria-label"), copy = b.cloneNode(true);
      copy.classList.remove("dc-textra");
      copy.addEventListener("click", function () {
        sheetAsked = false; renderPanel(); drawTools();
        var there = Array.prototype.find.call(tools.querySelectorAll("button"), function (x) { return x.getAttribute("aria-label") === label && x.run; });
        if (there) there.run(there.getClientRects().length ? there : tools.querySelector(".dc-tmore") || there);
      });
      return copy;
    });
  }
  /** A toolbar button opening a popover of the card's own fields (border, radius, spacing): drawn again from
   *  rows() whenever the selection's styles change while it is open. */
  function popBtn(icon, label, rows) {
    var b = tbtn(icon, label, function (anchor) {
      var p = popover(anchor, label, rows(), "dc-toolpop");
      if (p) p.redraw = function () { p.replaceChildren.apply(p, rows()); };
    });
    b.setAttribute("aria-haspopup", "dialog");
    return b;
  }
  /** A colour on the toolbar: its swatch, opening the colour popover. */
  function colorTool(prop, comp, label, opts) {
    var v = shared(prop), tok = v && LOGIC.tokenRef(v), paint = tok && ds.model ? ds.model.resolve(tok, ds.theme) || "" : v || computed(comp);
    var b = h("button", { type: "button", "class": "kit-btn dc-tsw", title: label, "aria-label": label, "aria-haspopup": "dialog" },
      [h("span", { "class": "dc-sw" + (kit.isClear(paint) ? " is-none" : ""), style: kit.isClear(paint) ? null : "background:" + paint })]);
    b.run = function (anchor) {
      colorPopover(anchor, Object.assign({ prop: prop, value: v, paint: paint, write: function (val, live) { setStyle(prop, val, live); } }, opts || {}));
    };
    b.addEventListener("click", function () { b.run(b); });
    return b;
  }
  /** The floating toolbar's items for what is selected, in the reference's order (text: style and size, B, I, underline,
   *  colour, list, align, link; a box or a picture: fill, border, radius, spacing), then lock, comment and
   *  Properties; Ask Hermes first. With the Properties card open on its first tab only Ask, lock and comment stay
   *  (its fields are there). In a window too narrow for it: Ask Hermes and More, every other item in More's menu. */
  function toolItems() {
    var kind = selKind(), n = sel.path && sel.tids.length ? nodeOf(sel.path, sel.tids[0]) : null, kids = [tbtn("sparkle", T.ask, askAbout, true)];
    var cardOpen = !panelEl.hidden && tab === "design" && !narrow();
    var locked = isLocked();
    var lock = n && !editing ? tbtn(locked ? "lock" : "unlock", locked ? T.unlockEl : T.lockEl, toggleLock) : null;
    if (lock) lock.setAttribute("aria-pressed", String(locked));
    var tail = [lock, tbtn("comment", T.comment, commentOn)];
    if (kind === "artboard" || !n) return kids.concat(tail).filter(Boolean);
    if (cardOpen) return withMore(kids[0], [], tail.filter(Boolean));
    var openCard = tbtn("sliders", T.openPanel, function () { panelHidden = false; sheetAsked = true; tab = "design"; renderPanel(); drawTools(); });
    if (selLocked()) return withMore(kids[0], [], tail.concat(openCard).filter(Boolean));
    if (kind === "text") kids = kids.concat(textTools(n));
    else if (sel.tids.length === 1 || kind !== "multi") {
      if (n.localName === "img") kids.push(tbtn("image", T.image, function () { pickImage(sel.path, sel.tids[0]); }));
      var bgProp = shared("background") ? "background" : "background-color";
      kids.push(colorTool(bgProp, "backgroundColor", T.fill, { clearable: true }),
        popBtn("sh-borders", T.border, function () { return appearanceRows("border"); }),
        popBtn("ds-radius", T.radius, function () { return appearanceRows("radius"); }),
        popBtn("frame", T.spacing, function () { var s = layoutSection("text"); return Array.prototype.slice.call(s.querySelectorAll(".dc-row")); }));
    }
    if (kind === "multi" && sameParent().length > 1) kids.push(tbtn("grid", T.group, groupSel));
    return withMore(kids[0], kids.slice(1), tail.concat(openCard).filter(Boolean));
  }
  /** A toolbar button opening a menu: items() -> kit.menu's. */
  function menuBtn(icon, label, items) {
    var b = tbtn(icon, label, function (anchor) { kit.menu(anchor, items()); });
    b.setAttribute("aria-haspopup", "menu");
    b.insertAdjacentHTML("beforeend", kit.icon("caretDown"));
    return b;
  }
  function textTools(n) {
    var pressed = function (b, on) { b.setAttribute("aria-pressed", String(on)); return b; };
    var type = popBtn("caretDown", T.typeStyle, function () {
      return [styleRow(nodeOf(sel.path, sel.tids[0]))].concat(typeRowsOf().slice(0, 3)).filter(Boolean); // style, font, weight, size
    });
    type.classList.add("dc-ttype");
    type.insertBefore(h("span", { "class": "dc-tlabel", text: (typeStyleOf(n) || T.roles[roleOf(n)]) + " " + (R(parseFloat(computed("fontSize"))) || "") }), type.firstChild);
    var align = shared("text-align") || computed("textAlign").replace("start", "left"), alignIcons = { left: "alignL", center: "alignC", right: "alignR", justify: "justify" };
    var list = listKind(n), listItem = function (kind, icon, label, keys) { return { label: label, icon: icon, keys: keys, on: list === kind, onClick: function () { setList(list === kind ? "none" : kind); } }; };
    return [type, pressed(tbtn("bold", T.bold, toggleBold), isBold()), pressed(tbtn("italic", T.italic, toggleItalic), isItalic()),
      pressed(menuBtn("underline", T.underline, function () {
        return [{ label: T.underline, icon: "underline", keys: "Ctrl+U", on: hasLine("underline"), onClick: function () { toggleLine("underline"); } },
          { label: T.strike, icon: "strike", keys: "Ctrl+Shift+X", on: hasLine("line-through"), onClick: function () { toggleLine("line-through"); } }];
      }), hasLine("underline") || hasLine("line-through")),
      colorTool("color", "color", T.color, { ground: (placeOf(sel.tids[0]) || {}).ground }),
      canList(n) ? menuBtn("doc-bullets", T.list, function () {
        return [listItem("bullets", "doc-bullets", T.bullets, "Ctrl+Shift+8"), listItem("numbers", "doc-numbers", T.numbers, "Ctrl+Shift+7")];
      }) : null,
      menuBtn(alignIcons[align] || "alignL", T.align, function () {
        return Object.keys(alignIcons).map(function (a) { return { label: T.alignNames[a], icon: alignIcons[a], on: align === a, onClick: function () { setStyle("text-align", a); } }; });
      }),
      canLink(n) ? pressed(tbtn("link", T.link, linkText), !!linkOf(n)) : null].filter(Boolean);
  }
  // What the text bar's buttons and their keys do. Off: the element's own style gone, or, where a stylesheet gives it, the plain value.
  function toggleStyle(prop, on, value, plain) { setStyle(prop, !on ? value : shared(prop) ? "" : plain); }
  function isBold() { return +(shared("font-weight") || computed("fontWeight")) >= 600 || shared("font-weight") === "bold"; }
  function isItalic() { return (shared("font-style") || computed("fontStyle")) === "italic"; }
  function toggleBold() { toggleStyle("font-weight", isBold(), "700", "400"); }
  function toggleItalic() { toggleStyle("font-style", isItalic(), "italic", "normal"); }
  function hasLine(line) { return computed("textDecorationLine").split(" ").indexOf(line) >= 0; }
  function toggleLine(line) {
    var own = shared("text-decoration") || shared("text-decoration-line") || "", on = hasLine(line);
    var words = (own || computed("textDecorationLine")).split(/\s+/).filter(function (w) { return w && w !== "none" && w !== line; });
    if (!on) words.unshift(line);
    setStyles({ "text-decoration": words.join(" ") || (own ? "" : "none"), "text-decoration-line": "" });
  }
  function stepFontSize(px) {
    eachSelected(["font-size"], function (n, tid) { styleOn(n, "font-size", Math.max(6, R(parseFloat(computed("fontSize", tid)) || 16) + px) + "px"); });
  }
  /** The list a text is, or is an item of. */
  function listOf(n) {
    var list = n.localName === "li" ? n.parentNode : n;
    return /^[uo]l$/.test(list.localName || "") ? list : null;
  }
  function listKind(n) { var list = listOf(n); return !list ? "none" : list.localName === "ol" ? "numbers" : "bullets"; }
  /** Whether a text's lines can be list items: its own words, not inside a tag that may hold no list. */
  function canList(n) {
    var text = listOf(n) || n;
    return sel.tids.length === 1 && !editing && DC.textEditable(text) && !/^(a|b|strong|em|i|small|button|label|td|th|dt|dd|figcaption)$/.test(text.localName) &&
      !(text.parentNode.closest && text.parentNode.closest("p, h1, h2, h3, h4, h5, h6, a, button, label, span"));
  }
  /** The text's lines as a list's items ("bullets", "numbers"), or a list's items as a text's lines ("none"). */
  function setList(kind) {
    var n = nodeOf(sel.path, sel.tids[0]), p = sel.path, was = listOf(n) || n, isList = was !== n || !!listOf(n);
    if (!canList(n) || refused([was])) return;
    var doc = was.ownerDocument, made = doc.createElement(kind === "none" ? "p" : kind === "numbers" ? "ol" : "ul");
    checkpoint();
    Array.prototype.forEach.call(was.attributes, function (a) { made.setAttribute(a.name, a.value); });
    if (!isList) { // the look its tag gave it
      if (!/(^|;)\s*margin/.test(was.getAttribute("style") || "")) styleOn(made, "margin", ["marginTop", "marginRight", "marginBottom", "marginLeft"].map(function (side) { return computed(side); }).join(" "));
      if (/^h[1-6]$/.test(was.localName)) [["font-size", "fontSize"], ["font-weight", "fontWeight"]].forEach(function (s) { if (!styleOf(was, s[0])) styleOn(made, s[0], computed(s[1])); });
    }
    styleOn(made, "list-style", kind === "none" ? "" : kind === "numbers" ? "decimal" : "disc");
    styleOn(made, "padding-left", kind === "none" ? "" : styleOf(was, "padding-left") || "1.25em");
    if (isList && kind !== "none") while (was.firstChild) made.appendChild(was.firstChild);
    else if (isList) Array.prototype.slice.call(was.children).forEach(function (item, i) {
      if (i) made.appendChild(doc.createElement("br"));
      while (item.firstChild) made.appendChild(item.firstChild);
    });
    else {
      var item = made.appendChild(doc.createElement("li"));
      Array.prototype.slice.call(was.childNodes).forEach(function (c) {
        if (c.localName === "br") item = made.appendChild(doc.createElement("li")); else item.appendChild(c);
      });
    }
    was.parentNode.replaceChild(made, was);
    settle(p, [made]);
  }
  /** The link a text is, is in, or wholly holds. */
  function linkOf(n) {
    var only = n.children.length === 1 && n.firstElementChild;
    return only && only.localName === "a" && only.textContent.trim() === n.textContent.trim() ? only : n.closest("a");
  }
  function canLink(n) { return sel.tids.length === 1 && !editing && !listOf(n) && (!!linkOf(n) || DC.textEditable(n)) && n.localName !== "button"; }
  function linkText(anchor) {
    var p = sel.path, tid = sel.tids[0], link = linkOf(nodeOf(p, tid)), href = link && link.getAttribute("href") || "";
    if (href.indexOf("{{") >= 0) { kit.toast(T.bound); return; }
    card.linkPopover(anchor, href, function (address) {
      var board = address.replace(/^https:\/\//, ""), n = nodeOf(p, tid), link = linkOf(n);
      if (files[folderOf(p) + board]) address = board; // another artboard's file: Play goes there
      if (refused([n])) return;
      checkpoint();
      if (link && (address || link === n)) { if (address) link.setAttribute("href", address); else link.removeAttribute("href"); }
      else if (link) { while (link.firstChild) link.parentNode.insertBefore(link.firstChild, link); link.remove(); }
      else {
        link = n.ownerDocument.createElement("a");
        link.setAttribute("href", address); link.setAttribute("style", "color: inherit");
        while (n.firstChild) link.appendChild(n.firstChild);
        n.appendChild(link);
      }
      settle(p, [n]);
    });
  }
  /** The keys of the text bar, on selected texts: whether one was taken. */
  function textKey(e) {
    var nodes = selNodes(), name = (e.shift ? "Shift+" : "") + (/^Digit|^Comma|^Period/.test(e.code) ? e.code : String(e.key).toLowerCase());
    if (!nodes.length || !nodes.every(function (n) { return kindOfNode(n) === "text"; })) return false;
    var act = { b: toggleBold, i: toggleItalic, u: function () { toggleLine("underline"); }, "Shift+x": function () { toggleLine("line-through"); },
      "Shift+u": function () { if (canLink(nodes[0])) linkText(selAnchor()); },
      "Shift+Digit8": function () { setList(listKind(nodes[0]) === "bullets" ? "none" : "bullets"); },
      "Shift+Digit7": function () { setList(listKind(nodes[0]) === "numbers" ? "none" : "numbers"); },
      "Shift+Period": function () { stepFontSize(2); }, "Shift+Comma": function () { stepFontSize(-2); } }[name];
    if (act) act();
    return !!act;
  }
  /** The toolbar's items with its More button (shown only while the others are not: .is-min), between the kind's own
   *  items and the rest. */
  function withMore(ask, kindItems, rest) {
    var extras = kindItems.concat(rest);
    extras.forEach(function (b) { b.classList.add("dc-textra"); });
    var more = tbtn("more", T.more, function (anchor) {
      kit.menu(anchor, extras.map(function (b) {
        var pressed = kindItems.indexOf(b) >= 0 ? b.getAttribute("aria-pressed") : null; // B, I, U: on or off
        return { label: b.getAttribute("aria-label"), on: pressed == null ? undefined : pressed === "true", onClick: function () { b.run(anchor); } };
      }));
    });
    more.classList.add("dc-tmore"); more.setAttribute("aria-haspopup", "menu");
    return [ask].concat(kindItems, more, rest);
  }
  /** One part of Appearance for a toolbar popover: the border's rows, or the radius's. */
  function appearanceRows(which) {
    var rows = Array.prototype.slice.call(card.appearanceSection().querySelectorAll(".dc-row"));
    return rows.filter(function (r) {
      var label = r.firstChild.textContent;
      return which === "radius" ? label === T.radius : label === T.border || label === T.borderWidth || label === T.borderColor;
    });
  }
  function drawTools() {
    // every selection has its toolbar (an element the source does not name: Ask and Comment, on its artboard)
    if (!editable || (!sel.path && selectedBoards().length !== 1) || focus) { tools.hidden = true; return; }
    tools.replaceChildren.apply(tools, toolItems());
    tools.hidden = false; toolsFit = {};
    placeTools();
    card.refreshPop();
  }
  function selScreenRect() {
    var v = vrect();
    if (sel.path && sel.tids.length) {
      var o = geo(sel.path), rs = [];
      sel.tids.forEach(function (t) { ((sel.info[t] || {}).rects || []).slice(0, 1).forEach(function (r) { rs.push({ x: o.x + r.x, y: o.y + r.y, w: r.w, h: r.h }); }); });
      var u = bounds(rs);
      if (u) return { left: v.left + tx + u.x * z, right: v.left + tx + (u.x + u.w) * z, top: v.top + ty + u.y * z, bottom: v.top + ty + (u.y + u.h) * z };
    }
    if (selBoard) { var g = bounds(selectedBoards().map(geo)); return { left: v.left + tx + g.x * z, right: v.left + tx + (g.x + g.w) * z, top: v.top + ty + g.y * z, bottom: v.top + ty + (g.y + g.h) * z }; }
    return null;
  }
  function placeTools() {
    if (!tools.hidden) placeToolbar();
    placeCrumbs(); // off the selection and its toolbar, wherever they went
  }
  /** Above the selection, centred on it; below it where there is no room above or its artboard's strip is there (above
   *  the strip when below has none either); over its top when it fills the canvas.
   *  Kept in the canvas the Properties card and the tools' row leave. Whole; only a window too narrow for it drops its
   *  words, then moves its items to More. */
  function placeToolbar() {
    var r = selScreenRect();
    if (!r) { tools.hidden = true; return; }
    var v = vrect(), card = panelEl.hidden || narrow() ? null : panelEl.getBoundingClientRect(), right = card ? card.left : v.right;
    var foot = toolPill.getClientRects().length ? toolPill.getBoundingClientRect().top : v.bottom, room = right - v.left - 8;
    if (toolsFit.room !== room) {
      tools.classList.remove("is-compact", "is-min");
      ["is-compact", "is-min"].forEach(function (smaller) { if (tools.offsetWidth > room) tools.classList.add(smaller); });
      toolsFit = { room: room, w: tools.offsetWidth, h: tools.offsetHeight };
    }
    var around = { left: (Math.max(r.left, v.left) + Math.min(r.right, right) - toolsFit.w) / 2, right: r.right, top: r.top, bottom: r.bottom };
    var canvasBox = { left: v.left, right: right, top: v.top, bottom: foot }, spot = LOGIC.placeBy(around, toolsFit.w, toolsFit.h, canvasBox);
    var strip = boards[sel.path || selBoard].strip.getBoundingClientRect();
    if (spot.y < strip.bottom && strip.top < spot.y + toolsFit.h && spot.x < strip.right && strip.left < spot.x + toolsFit.w) {
      spot = LOGIC.placeBy(around, toolsFit.w, toolsFit.h, canvasBox, "below");
      if (spot.y < r.bottom) spot = LOGIC.placeBy(Object.assign(around, { top: strip.top }), toolsFit.w, toolsFit.h, canvasBox);
    }
    tools.style.left = spot.x + "px"; tools.style.top = spot.y + "px";
  }

  // ------------------------------------------------------------------ editing the templates
  /** The state an undo or a redo goes back to; what is selected with it, as its numbers count only in these texts. */
  function snap() { return { files: Object.assign({}, cur), canvas: canvasText(), sel: sel.path ? { path: sel.path, tids: sel.tids.slice() } : null }; }
  var undos = [], redos = [], edits = 0;
  function checkpoint() { if (trying) return; undos.push(snap()); if (undos.length > 100) undos.shift(); redos = []; edits++; }
  function setFiles(changedFiles) {
    var ch = {};
    Object.keys(changedFiles).forEach(function (p) { if (cur[p] !== changedFiles[p]) { cur[p] = changedFiles[p]; files[p] = DC.parse(cur[p]); ch[p] = cur[p]; } });
    if (Object.keys(ch).length) broadcast({ t: "src", sources: ch });
    if (Object.keys(ch).length && finder) finder.refresh(); // its matches are the old words'
    return ch;
  }
  function restore(s) {
    commitAll();
    var selText = sel.path && cur[sel.path];
    var pathsBefore = Object.keys(cur).sort().join("\n");
    // an artboard the snapshot has not (a duplicate undone, a delete redone) goes, from the artboards importing it too
    var gone = {};
    Object.keys(cur).forEach(function (p) { if (!(p in s.files)) { delete cur[p]; delete files[p]; gone[p] = null; } });
    if (Object.keys(gone).length) broadcast({ t: "src", sources: gone });
    setFiles(s.files);
    var pathsChanged = Object.keys(cur).sort().join("\n") !== pathsBefore;
    if (s.canvas !== canvasText()) {
      var before = JSON.stringify(canvas.boards);
      canvas = JSON.parse(s.canvas);
      pages = readPages(); // a page made or gone with the step
      dsRecs = readDsRecs(); showTheme(savedTheme()); // the theme too
      if (!pages.some(function (x) { return x.id === page; })) page = pageOf(null);
      drawPages();
      if (before !== JSON.stringify(canvas.boards)) frames.forEach(function (f) { f.send({ t: "props", props: propsOf(f.path) }); });
      layoutAll();
    } else if (pathsChanged) layoutAll();
    if (focus && !files[focus.path]) closeFocus();
    if (selBoard && !boards[selBoard]) selectBoard(null);
    var keepsSel = sel.path ? cur[sel.path] === selText : !!selBoard; // the step left it as it is
    if (keepsSel || !(s.sel || sel.path)) { if (sel.path) select(sel.path, sel.tids); else { renderPanel(); drawSel(); } }
    else if (s.sel && files[s.sel.path] && onPage(s.sel.path)) reselect(s.sel.path, s.sel.tids);
    else select(null, []);
    changed();
  }
  function undo() { if (!undos.length) return; redos.push(snap()); restore(undos.pop()); }
  function redo() { if (!redos.length) return; undos.push(snap()); restore(redos.pop()); }
  /** A template was edited in place: its text again, to the frames, and saved. */
  function commitFile(path) {
    var text = DC.serialize(files[path]), o = {};
    if (trying) { cur[path] = text; return; }
    o[path] = cur[path] = text;
    saves.changed();
    saves.saveStep(); // first: a window that is loaded again leaves no time to draw
    cur[path] = null;
    setFiles(o);
    sendView();
  }
  function applyText(path, tid, html) {
    var n = nodeOf(path, tid);
    if (!n || !DC.textEditable(n) || refused([n])) { resend(path); return; }
    checkpoint();
    DC.applyText(n, String(html));
    commitFile(path);
    if (sel.path === path) select(path, sel.tids);
  }
  /** A style the template sets whole (style="{{ … }}") or this property bound ({{…}} in its value): never written over. */
  function styleBound(n, prop) {
    var s = n.getAttribute("style") || "";
    if (s.indexOf("{{") < 0) return false;
    var rewritten = DC.styleSet(s, prop, ""); // keeps only "name: value" declarations: a hole standing alone is lost
    return rewritten.split("{{").length < s.split("{{").length || DC.styleGet(s, prop).indexOf("{{") >= 0;
  }
  function setStyle(prop, value, noCheckpoint) { var one = {}; one[prop] = value; setStyles(one, noCheckpoint); }
  /** Several styles of the selection in one step (props: name -> value, "" removes it); one bound never changes. */
  function setStyles(props, noCheckpoint) {
    if (!sel.path || !sel.tids.length) return;
    var ns = sel.tids.map(function (tid) { return nodeOf(sel.path, tid); }).filter(Boolean), keys = Object.keys(props);
    if (ns.some(function (n) { return keys.some(function (k) { return styleBound(n, k); }); })) { kit.toast(T.bound); return; }
    if (refused(ns)) return;
    if (!noCheckpoint) checkpoint();
    ns.forEach(function (n) { keys.forEach(function (k) { styleOn(n, k, props[k]); }); });
    commitFile(sel.path);
    select(sel.path, sel.tids);
  }
  function setAttr(name, value) {
    if (!sel.path || !sel.tids.length || refused(selNodes())) return;
    if (value && selNodes().some(function (n) { return kit.unsafeAttribute(n, name, value); })) { kit.toast(T.unsafeLink, 0, "error"); renderPanel(); return; }
    checkpoint();
    sel.tids.forEach(function (tid) { var n = nodeOf(sel.path, tid); if (!n) return; if (value) n.setAttribute(name, value); else n.removeAttribute(name); });
    commitFile(sel.path);
    select(sel.path, sel.tids);
  }
  function removeSel() {
    if (!sel.path || !sel.tids.length || refused(selNodes())) return;
    checkpoint();
    var p = sel.path;
    sel.tids.map(function (t) { return nodeOf(p, t); }).forEach(function (n) { if (n && n.parentNode) n.parentNode.removeChild(n); });
    select(null, []);
    commitFile(p);
  }
  // ------------------------------------------------------------------ element operations
  function selNodes() { return sel.tids.map(function (t) { return nodeOf(sel.path, t); }).filter(Boolean); }
  function anyLocked(ns) { return ns.some(function (n) { return n.nodeType === 1 && LOGIC.isLocked(n); }); }
  /** Every edit of an element asks this first: one locked (LOGIC.isLocked) takes none (said to the person). */
  function refused(ns) { var locked = anyLocked(ns); if (locked) kit.toast(T.elLocked); return locked; }
  /** Whether box takes nothing new in it, nor a fill: locked itself. A locked element in it is no reason: that one stays as it is. */
  function closed(box) { var locked = !!box.closest("[data-dc-locked]"); if (locked) kit.toast(T.elLocked); return locked; }
  /** The selected nodes in document order, when they share one parent (else just the first). */
  function sameParent() {
    if (!sel.path) return [];
    var ns = sel.tids.map(function (t) { return nodeOf(sel.path, t); }).filter(Boolean);
    if (!ns.length) return [];
    var par = ns[0].parentNode;
    ns = ns.filter(function (n) { return n.parentNode === par; });
    return ns.sort(function (a, b) { return a.__dcTid - b.__dcTid; });
  }
  /** After a change to the template: number it again and select these nodes (the reparse keeps the order). */
  function settle(p, nodes) {
    DC.index(files[p]);
    var tids = nodes.map(function (n) { return n.__dcTid; }).filter(function (t) { return typeof t === "number"; });
    commitFile(p);
    reselect(p, tids);
  }
  function dupSel() {
    var ns = sameParent(), p = sel.path;
    if (!ns.length || refused(ns)) return;
    checkpoint();
    var last = ns[ns.length - 1], copies = ns.map(function (n) { return n.cloneNode(true); });
    copies.forEach(function (c) { last.parentNode.insertBefore(c, last.nextSibling); last = c; });
    settle(p, copies);
  }
  function placeOf(tid) { return (sel.info[tid] || {}).place || null; }
  function styleOn(n, prop, value) { var s = DC.styleSet(n.getAttribute("style") || "", prop, value); if (s) n.setAttribute("style", s); else n.removeAttribute("style"); }
  /** A group (data-dc-group): placed ones (absolute) in a box at their bounds, their places now in it; ones in the
   *  flow in a box of no layout of its own (display: contents), so a row or grid stays as it was. */
  function groupSel() {
    var ns = sameParent(), p = sel.path;
    if (ns.length < 2 || refused(ns)) return;
    checkpoint();
    var doc = ns[0].ownerDocument, g = doc.createElement("div"), places = ns.map(function (n) { return placeOf(n.__dcTid); });
    g.setAttribute("data-dc-group", "");
    if (places.every(function (pl) { return pl && pl.abs; })) {
      var all = places.map(function (pl) { return pl.box; }), x = Math.min.apply(null, all.map(function (b) { return b.x; })), y = Math.min.apply(null, all.map(function (b) { return b.y; }));
      var w = Math.max.apply(null, all.map(function (b) { return b.x + b.w; })) - x, hh = Math.max.apply(null, all.map(function (b) { return b.y + b.h; })) - y;
      g.setAttribute("style", "position: absolute; left: " + R(x) + "px; top: " + R(y) + "px; width: " + R(w) + "px; height: " + R(hh) + "px");
      ns.forEach(function (n, i) { styleOn(n, "left", R(all[i].x - x) + "px"); styleOn(n, "top", R(all[i].y - y) + "px"); });
    } else g.setAttribute("style", "display: contents");
    ns[0].parentNode.insertBefore(g, ns[0]);
    ns.forEach(function (n) { g.appendChild(n); });
    settle(p, [g]);
  }
  function isGroup(n) { return !!n && n.nodeType === 1 && n.hasAttribute("data-dc-group") && !!n.parentNode && n.parentNode.nodeType === 1; }
  /** Only a group the canvas made comes apart (a styled section never loses its box); its placed members keep where they are. */
  function ungroupSel() {
    var g = sel.path && nodeOf(sel.path, sel.tids[0]), p = sel.path;
    if (!isGroup(g) || refused([g])) return;
    checkpoint();
    var kids = Array.prototype.slice.call(g.children), gx = parseFloat(DC.styleGet(g.getAttribute("style") || "", "left")) || 0, gy = parseFloat(DC.styleGet(g.getAttribute("style") || "", "top")) || 0;
    if (DC.styleGet(g.getAttribute("style") || "", "position") === "absolute") kids.forEach(function (k) {
      var st = k.getAttribute("style") || "";
      if (DC.styleGet(st, "position") !== "absolute") return;
      styleOn(k, "left", R((parseFloat(DC.styleGet(st, "left")) || 0) + gx) + "px"); styleOn(k, "top", R((parseFloat(DC.styleGet(st, "top")) || 0) + gy) + "px");
    });
    while (g.firstChild) g.parentNode.insertBefore(g.firstChild, g);
    g.parentNode.removeChild(g);
    settle(p, kids);
  }
  /** Forward (later in the order: over its siblings) or backward, one step. */
  function reorderSel(d) {
    var ns = sameParent(), p = sel.path;
    if (!ns.length || refused(ns)) return;
    var par = ns[0].parentNode;
    if (d > 0) { var after = ns[ns.length - 1].nextElementSibling; if (!after) return; checkpoint(); ns.forEach(function (n) { par.insertBefore(n, after.nextSibling); after = n; }); }
    else { var before = ns[0].previousElementSibling; if (!before) return; checkpoint(); ns.forEach(function (n) { par.insertBefore(n, before); }); }
    settle(p, ns);
  }
  /** To the end of its container (drawn over its siblings) or to its start. */
  function orderSel(toEnd) {
    var ns = sameParent(), p = sel.path;
    if (ns.length && !(toEnd ? ns[ns.length - 1].nextElementSibling : ns[0].previousElementSibling)) return; // there already
    if (!ns.length || ns[0].parentNode.nodeType !== 1 || refused(ns)) return;
    var par = ns[0].parentNode;
    checkpoint();
    if (toEnd) ns.forEach(function (n) { par.appendChild(n); });
    else ns.slice().reverse().forEach(function (n) { par.insertBefore(n, par.firstChild); });
    settle(p, ns);
  }
  // Copied elements, this page's own (never the system clipboard): clones of their template nodes, with the
  // attribute spellings of their file (viewBox).
  var clipboard = null;
  function copySel() {
    var ns = sameParent();
    if (!ns.length) return;
    clipboard = { path: sel.path, nodes: ns.map(function (n) { return n.cloneNode(true); }), names: Object.assign({}, files[sel.path].names) };
  }
  function cutSel() { copySel(); removeSel(); }
  function folderOf(p) { return p.slice(0, p.lastIndexOf("/") + 1); }
  /** Pasted without loss: into the artboard they came from, or another one in its folder (their relative pictures and
   *  imports still resolve) when they bind nothing to their own artboard's logic ({{…}}, sc-for, sc-if). */
  function canPaste(p) {
    if (!clipboard || !p || !files[p]) return false;
    if (p === clipboard.path) return true;
    var html = clipboard.nodes.map(function (n) { return n.outerHTML; }).join("");
    return folderOf(p) === folderOf(clipboard.path) && !/\{\{|<sc-(for|if)\b/i.test(html);
  }
  /** After the selected elements, or at the end of the selected artboard's top element. */
  function pasteClipboard() {
    var p = sel.path || selBoard;
    if (!canPaste(p)) return;
    var after = sel.path === p ? sameParent().pop() : null;
    var parent = after ? after.parentNode : rootOf(p);
    if (!parent || closed(parent)) return;
    checkpoint();
    var copies = clipboardCopies(p);
    copies.forEach(function (c) { parent.insertBefore(c, after ? after.nextSibling : null); if (after) after = c; });
    settle(p, copies);
  }
  /** The copied elements made for the artboard p (their attribute spellings with them). */
  function clipboardCopies(p) {
    var f = files[p];
    Object.keys(clipboard.names).forEach(function (k) { if (!f.names[k]) f.names[k] = clipboard.names[k]; });
    return clipboard.nodes.map(function (n) { return f.tpl.ownerDocument.importNode(n, true); });
  }
  /** Where placed elements (position: absolute) are, by their left and top; null for one in the flow. */
  function placedBoxes(ns) {
    return ns.map(function (n) {
      var st = n.getAttribute("style") || "";
      return DC.styleGet(st, "position") === "absolute" ? { x: parseFloat(DC.styleGet(st, "left")) || 0, y: parseFloat(DC.styleGet(st, "top")) || 0 } : null;
    });
  }
  function moveCopies(copies, x, y) {
    LOGIC.placeAt(placedBoxes(copies), x, y).forEach(function (at, i) { if (at) { styleOn(copies[i], "left", at.x + "px"); styleOn(copies[i], "top", at.y + "px"); } });
  }
  /** Paste here: into the artboard's top element, its placed copies at the point (x, y: the artboard's px). */
  function pasteAt(p, x, y) {
    var root = rootOf(p);
    if (!canPaste(p) || !root || closed(root)) return;
    checkpoint();
    var copies = clipboardCopies(p);
    moveCopies(copies, x, y);
    copies.forEach(function (c) { root.appendChild(c); });
    settle(p, copies);
  }
  /** Paste to replace (Ctrl+Shift+R): the copies where the selected elements were, placed ones at the first's corner. */
  function pasteReplace() {
    var ns = sameParent(), p = sel.path;
    if (!ns.length || !canPaste(p) || refused(ns)) return;
    checkpoint();
    var copies = clipboardCopies(p), first = placedBoxes(ns)[0];
    if (first) moveCopies(copies, first.x, first.y);
    copies.forEach(function (c) { ns[0].parentNode.insertBefore(c, ns[0]); });
    ns.forEach(function (n) { n.parentNode.removeChild(n); });
    settle(p, copies);
  }
  /** One change to each selected element (refused when the template sets one of props), one undo step. */
  function eachSelected(props, change) {
    var p = sel.path, ns = sel.tids.map(function (t) { return nodeOf(p, t); });
    if (!p || !ns.length || ns.some(function (n) { return !n; })) return;
    if (ns.some(function (n) { return props.some(function (k) { return styleBound(n, k); }); })) { kit.toast(T.bound); return; }
    if (refused(ns)) return;
    checkpoint();
    ns.forEach(function (n, i) { change(n, sel.tids[i]); });
    commitFile(p);
    select(p, sel.tids);
  }
  function styleOf(n, prop) { return DC.styleGet(n.getAttribute("style") || "", prop); }
  function flipSel(axis) { eachSelected(["transform"], function (n) { styleOn(n, "transform", LOGIC.flipTransform(styleOf(n, "transform"), axis)); }); }
  /** Swap fill and border (Shift+X): the fill's colour on the border (drawn solid when it had none), the border's in the fill. */
  function swapFillSel() {
    eachSelected(["background-color", "border-color", "background"], function (n, tid) {
      var fill = styleOf(n, "background-color") || computed("background-color", tid), line = styleOf(n, "border-color");
      styleOn(n, "background-color", line); styleOn(n, "border-color", fill);
      if (!styleOf(n, "border-style") && !styleOf(n, "border")) { styleOn(n, "border-style", "solid"); if (!styleOf(n, "border-width")) styleOn(n, "border-width", "1px"); }
    });
  }
  /** Scale (K): each selected element's size (and a font size and letter spacing in px) by a percentage. */
  function scaleSel(anchor) {
    card.scalePopover(anchor, function (k) {
      eachSelected(["width", "height", "font-size", "letter-spacing"], function (n, tid) {
        var pl = placeOf(tid), font = LOGIC.splitUnit(styleOf(n, "font-size"));
        if (pl) {
          var wide = LOGIC.scaledSize(pl.box.w, k), tall = LOGIC.scaledSize(pl.box.h, k);
          styleOn(n, "width", Math.max(1, R(wide - pl.extraW)) + "px"); styleOn(n, "height", Math.max(1, R(tall - pl.extraH)) + "px");
          stayOnBoard(n, keptPlace(sel.info[tid], wide, tall, 0, 0));
        }
        if (font.unit === "px" && +font.n > 0) styleOn(n, "font-size", R(+font.n * k * 10) / 10 + "px");
        var spacing = LOGIC.splitUnit(styleOf(n, "letter-spacing")); // in em it goes with the font's size
        if (spacing.unit === "px" && +spacing.n) styleOn(n, "letter-spacing", R(+spacing.n * k * 100) / 100 + "px");
      });
    });
  }
  /** Wrap in Flex (Shift+A) or Grid: a box with that layout around the selected elements; placed ones go into its
   *  flow, the box placed where they were. */
  function wrapSel(kind) {
    var ns = sameParent(), p = sel.path;
    if (!ns.length || refused(ns)) return;
    var places = ns.map(function (n) { return placeOf(n.__dcTid); }), placed = places.every(function (pl) { return pl && pl.abs; });
    if (placed && ns.some(function (n) { return ["position", "left", "top"].some(function (k) { return styleBound(n, k); }); })) { kit.toast(T.bound); return; }
    checkpoint();
    var box = ns[0].ownerDocument.createElement("div");
    var layout = kind === "grid" ? "display: grid; grid-template-columns: repeat(" + Math.min(ns.length, 3) + ", minmax(0, 1fr)); gap: 8px" : "display: flex; gap: 8px";
    if (placed) {
      var u = bounds(places.map(function (pl) { return pl.box; }));
      box.setAttribute("style", "position: absolute; left: " + R(u.x) + "px; top: " + R(u.y) + "px; " + layout);
      ns.forEach(function (n) { ["position", "left", "top", "right", "bottom"].forEach(function (k) { styleOn(n, k, ""); }); });
    } else box.setAttribute("style", layout);
    ns[0].parentNode.insertBefore(box, ns[0]);
    ns.forEach(function (n) { box.appendChild(n); });
    settle(p, [box]);
  }
  var copiedLook = null;
  function copyLook(n) {
    if (!n) return;
    copiedLook = LOGIC.lookOf(DC.parseStyle(n.getAttribute("style") || ""));
    kit.toast(T.copied, 0, "success");
  }
  function pasteLook() { if (copiedLook && Object.keys(copiedLook).length && sel.path) setStyles(copiedLook); }
  /** Whether the first selected holds a lock its Unlock takes off: its own, or one in it. */
  function isLocked() { var n = sel.path && nodeOf(sel.path, sel.tids[0]); return !!n && !!(n.hasAttribute("data-dc-locked") || n.querySelector("[data-dc-locked]")); }
  /** A selected element that takes no change (LOGIC.isLocked): selected, never moved or resized. */
  function selLocked() { return anyLocked(selNodes()); }
  function toggleLock() {
    if (!sel.path || !sel.tids.length) return;
    var unlock = isLocked();
    checkpoint();
    selNodes().forEach(function (n) {
      if (!unlock) { n.setAttribute("data-dc-locked", "true"); return; }
      n.removeAttribute("data-dc-locked");
      n.querySelectorAll("[data-dc-locked]").forEach(function (part) { part.removeAttribute("data-dc-locked"); });
    });
    commitFile(sel.path);
    select(sel.path, sel.tids);
  }
  /** Copy as PNG (Ctrl+Shift+C), SVG (the markup in a foreignObject) or HTML: the selected elements, else the artboard p. */
  function copyAs(kind, p) {
    var els = sel.path === p ? sameParent() : [], root = rootOf(p);
    var html = els.length ? els.map(function (n) { return n.outerHTML; }).join("\n") : root ? root.outerHTML : "";
    var done = function () { kit.toast(T.copied, 0, "success"); }, failed = function () { kit.toast(T.notCopied, 0, "error"); };
    if (kind === "html") { kit.copy(html).then(done, failed); return; }
    var u = els.length ? bounds(sel.tids.map(function (t) { return ((sel.info[t] || {}).rects || [])[0]; }).filter(Boolean)) : geo(p);
    if (kind === "svg") {
      var w = R(u.w), hh = R(u.h);
      kit.copy('<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + hh + '" viewBox="0 0 ' + w + " " + hh + '"><foreignObject width="100%" height="100%">' +
        '<div xmlns="http://www.w3.org/1999/xhtml">' + html + "</div></foreignObject></svg>").then(done, failed);
      return;
    }
    var shot = els.length ? selectionShot(2, "png") : picture(p, { scale: 2, type: "image/png" }).then(function (r) { return r.blob; });
    shot.then(function (blob) { return navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]); }).then(done, failed);
  }
  function copyAsItems(p) {
    var pictures = !!(navigator.clipboard && navigator.clipboard.write && window.ClipboardItem); // the page's frame may get no image clipboard
    return [["png", "PNG", "Ctrl+Shift+C"], ["svg", "SVG"], ["html", "HTML"]].map(function (x) { return { label: x[1], keys: x[2], disabled: x[0] === "png" && !pictures, onClick: function () { copyAs(x[0], p); } }; });
  }
  function focusMenu() { var first = document.querySelector(".kit-menu button:not(:disabled)"); if (first) first.focus(); }
  // A menu at a point (a right click in an artboard): the kit's menu opens under this empty mark.
  var menuPoint = h("div", { "class": "dc-menu-point", "aria-hidden": "true" });
  document.body.appendChild(menuPoint);
  function pointAt(x, y) { menuPoint.style.cssText = "position:fixed;left:" + x + "px;top:" + y + "px;width:0;height:0"; return menuPoint; }
  function selAnchor() { var r = selScreenRect(), v = vrect(); return r ? pointAt(Math.max(r.left, v.left), Math.min(r.bottom, v.bottom)) : pointAt(v.left + 16, v.top + 16); }
  /** The selected elements' menu: the focus on its first item (the keys walk it from inside an artboard too), back
   *  where it was once it closes. */
  /** at: where it was opened in the artboard (its px), for Paste here. */
  function elementMenu(anchor, at) {
    var ns = sameParent(), p = sel.path;
    if (!editable || !ns.length || editing) return;
    var inContainer = ns[0].parentNode.nodeType === 1, back = document.activeElement, paste = canPaste(p), one = isGroup(nodeOf(p, sel.tids[0]));
    closeMenus();
    kit.menu(anchor, [ns.length === 1 && DC.textEditable(ns[0]) ? { label: T.editText, keys: "Enter", onClick: function () { boards[p].frame.send({ t: "edit", tid: sel.tids[0] }); } } : null, { sep: true },
      { label: T.cut, keys: "Ctrl+X", onClick: cutSel }, { label: T.copyEl, keys: "Ctrl+C", onClick: copySel },
      { label: T.paste, keys: "Ctrl+V", disabled: !paste, onClick: pasteClipboard },
      at ? { label: T.pasteHere, disabled: !paste, onClick: function () { pasteAt(p, at.x, at.y); } } : null,
      { label: T.pasteReplace, keys: "Ctrl+Shift+R", disabled: !paste, onClick: pasteReplace },
      { label: T.dupEl, keys: "Ctrl+D", onClick: dupSel }, { label: (isLocked() ? T.unlockEl : T.lockEl), keys: "Ctrl+L", onClick: toggleLock }, { sep: true },
      { label: T.copyAs, items: copyAsItems(p) }, { label: T.copyProps, keys: "Ctrl+Alt+C", onClick: function () { copyLook(ns[0]); } },
      { label: T.pasteProps, keys: "Ctrl+Alt+V", disabled: !copiedLook, onClick: pasteLook }, { sep: true },
      { label: T.group, keys: "Ctrl+G", disabled: ns.length < 2, onClick: groupSel }, { label: T.ungroup, keys: "Ctrl+Shift+G", disabled: !one, onClick: ungroupSel },
      { label: T.wrapIn, items: [{ label: T.flex, keys: "Shift+A", onClick: function () { wrapSel("flex"); } }, { label: T.grid, onClick: function () { wrapSel("grid"); } }] },
      { label: T.scaleEl, keys: "K", onClick: function () { scaleSel(anchor); } }, { sep: true },
      { label: T.flip, items: [{ label: T.flipH, keys: "Shift+H", onClick: function () { flipSel("x"); } }, { label: T.flipV, keys: "Shift+V", onClick: function () { flipSel("y"); } }] },
      { label: T.swapFill, keys: "Shift+X", onClick: swapFillSel }, { sep: true },
      { label: T.toLast, keys: "]", disabled: !inContainer || !ns[ns.length - 1].nextElementSibling, onClick: function () { orderSel(true); } },
      { label: T.toFirst, keys: "[", disabled: !inContainer || !ns[0].previousElementSibling, onClick: function () { orderSel(false); } }, { sep: true },
      { label: T.del, keys: "Delete", onClick: removeSel }], function () { if (back && back.isConnected && back.focus) back.focus(); });
    focusMenu();
  }
  /** A right click in an artboard (m.x, m.y: where, in its px; m.board: on no element) or its menu key. */
  function frameMenu(b, m) {
    if (!editable || b.playing) return;
    closeMenus();
    var v = vrect(), at = m.x != null ? toView(b, m.x, m.y) : null, anchor = at ? pointAt(v.left + at.x, v.top + at.y) : selAnchor();
    if (m.board) boardMenu(anchor, b.path);
    else if (sel.path === b.path) elementMenu(anchor, m.x != null ? { x: m.x, y: m.y } : null);
  }
  function commitAll() { frames.forEach(function (f) { if (f.mode === "edit") f.send({ t: "commit" }); }); }
  var draft = null; // the words so far of the text being typed in an artboard: {path, tid, html}
  /** What is being typed (a note, a name, a field, an artboard's text) is kept, as a click elsewhere keeps it. */
  function endTyping() {
    if (document.activeElement) document.activeElement.blur();
    commitAll();
  }

  // images: replace an <img>'s picture with an upload (uploads/<name>.<ext>)
  var uploads = {};
  var filePick = h("input", { type: "file", accept: "image/png,image/jpeg,image/gif,image/webp", hidden: true });
  document.body.appendChild(filePick);
  function pickImage(path, tid) {
    filePick.onchange = function () {
      var f = filePick.files[0]; filePick.value = "";
      if (!f) return;
      var fr = new FileReader();
      fr.onload = function () { replaceImage(path, tid, fr.result, f.type, f.size); };
      fr.readAsDataURL(f);
    };
    filePick.click();
  }
  function shrink(url, type, size) {
    return new Promise(function (resolve, reject) {
      if (!/^image\/(png|jpeg|gif|webp)$/.test(type || "") || !/^data:image\/(png|jpeg|gif|webp);base64,/.test(url || "")) return reject(new Error(T.imgOnly));
      var img = new Image();
      img.onload = function () {
        if (size <= 8 * 1024 * 1024 && Math.max(img.naturalWidth, img.naturalHeight) <= 4096) return resolve({ url: url, type: type });
        var k = Math.min(1, 4096 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement("canvas");
        c.width = R(img.naturalWidth * k); c.height = R(img.naturalHeight * k);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        var out = c.toDataURL("image/jpeg", 0.88);
        if (out.length * 0.75 > 8 * 1024 * 1024) return reject(new Error(T.tooBig));
        resolve({ url: out, type: "image/jpeg" });
      };
      img.onerror = function () { reject(new Error(T.imgOnly)); };
      img.src = url;
    });
  }
  function replaceImage(path, tid, url, type, size) {
    var n = nodeOf(path, tid);
    if (!n || n.localName !== "img" || refused([n])) return;
    if ((n.getAttribute("src") || "").indexOf("{{") >= 0) { kit.toast(T.bound); return; } // the template picks it (each repeat its own)
    shrink(url, type, size || 0).then(function (im) {
      var ext = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp" }[im.type];
      var up = "uploads/" + Math.random().toString(36).slice(2, 10) + "." + ext;
      C.files[up] = im.url; uploads[up] = im.url;
      var u = {}; u[up] = im.url;
      broadcast({ t: "urls", urls: u });
      checkpoint();
      n.setAttribute("src", new Array(path.split("/").length).join("../") + up);
      commitFile(path);
      select(path, [tid]);
    }).catch(function (e) { kit.toast(String(e && e.message || e), 0, "error"); });
  }

  // ------------------------------------------------------------------ properties panel
  // the card is closed until its button opens it, then stays open, whatever is selected, until it is closed
  var tab = "design", panelHidden = true, sheetAsked = false;
  // The stylesheet's own test (design.css: max-width 759.98px), not innerWidth, a whole number: a frame 759.63 px wide
  // has innerWidth 760, laid out beside while the stylesheet made the panel a sheet over the view (V6s)
  var NARROW = matchMedia("(max-width: 759.98px)");
  function narrow() { return NARROW.matches; }
  function setTab(t) {
    if (t === "tweaks" && sel.path) selectBoard(sel.path); // Tweaks are the artboard's: its element no longer selected
    tab = t; panelHidden = false; if (narrow()) sheetAsked = true; renderPanel(); drawTools();
  }
  function computed(k, tid) { var i = sel.info[tid == null ? sel.tids[0] : tid]; return i && i.computed ? i.computed[k] || "" : ""; }
  /** The panel drawn, then the toolbar and breadcrumb placed in the canvas it leaves: a selection's change can hide
   *  the panel and show it again in one task (the crumb "App: your order" after a heading), a size the canvas's
   *  ResizeObserver never sees change, and the toolbar measured in between lay over the Properties sheet (V6d). */
  function renderPanel() {
    if (!editable || trying) return;
    fillPanel();
    drawTools(); // the toolbar's items depend on the card being open
  }
  /** The Properties card, floating over the canvas at its right: Properties | Code | Tweaks and Close, the element
   *  tree (Properties and Code), the align row under it, then the tab's body, which scrolls on its own. */
  function fillPanel() {
    if (focus) { // an artboard Play opened: its Tweaks alone
      panelEl.hidden = !playTweaks;
      panelBtn.classList.toggle("is-on", playTweaks); panelBtn.setAttribute("aria-pressed", String(playTweaks));
      if (playTweaks) panelEl.replaceChildren(h("div", { "class": "dc-tabs" }, [h("b", { text: T.tweaks }), h("span", { "class": "dc-gap" }),
        cbtn(kit.icon("close"), T.close, function () { togglePlayTweaks(); panelBtn.focus(); })]), tweaksPanel(focus.path));
      return;
    }
    var bp = sel.path || selBoard;
    // Under 760 px the panel is a sheet over the canvas: open only when asked (the Properties button), so a pick
    // leaves the canvas, its element toolbar and breadcrumb in view.
    panelEl.hidden = narrow() ? !sheetAsked : panelHidden;
    panelBtn.classList.toggle("is-on", !panelEl.hidden); panelBtn.setAttribute("aria-pressed", String(!panelEl.hidden));
    app.classList.toggle("is-sheet", narrow() && !panelEl.hidden);
    app.classList.toggle("is-panel", !panelEl.hidden);
    if (panelEl.hidden) return;
    var tabBtn = function (k, label) { return h("button", { type: "button", "class": "kit-btn", "aria-pressed": String(tab === k), text: label, onclick: function () { setTab(k); } }); };
    var tabs = h("div", { "class": "dc-tabs" }, [tabBtn("design", T.properties), tabBtn("code", T.code), tabBtn("tweaks", T.tweaks),
      h("span", { "class": "dc-gap" }), h("button", { type: "button", "class": "kit-btn", title: T.close, "aria-label": T.close, html: kit.icon("close"), onclick: function () {
        if (narrow()) sheetAsked = false; else panelHidden = true;
        renderPanel(); drawTools(); panelBtn.focus();
      } })]);
    var body = tab === "tweaks" ? (bp ? tweaksPanel(bp) : emptyPanel()) : !bp ? emptyPanel() : tab === "code" ? codePanel(bp)
      : sel.path && sel.tids.length ? designPanel() : selectedBoards().length > 1 ? boardsPanel() : boardPanel(bp);
    var head = [tabs];
    if (tab !== "tweaks") head.push(treePanel());
    if (tab === "design" && sel.path && sel.tids.length) head.push(alignRow());
    // The sheet covers the selection's toolbar and breadcrumb (they step aside: design.css): its actions are here,
    // under the tabs, the breadcrumb first (V6e: at 999 px the hierarchy could not be climbed with the sheet open; a
    // crumb keeps the sheet). An action taken closes the sheet, back to the canvas where it acts.
    if (narrow() && bp) {
      head.push(h("nav", { "class": "dc-sheet-crumbs", "aria-label": T.crumbs }, crumbParts()),
        h("div", { "class": "dc-sheet-acts", role: "toolbar" }, sheetActions()));
    }
    var keep = panelEl.querySelector(".dc-pbody"), top = keep ? keep.scrollTop : 0, treeTop = (panelEl.querySelector(".dc-tree") || {}).scrollTop || 0;
    kit.keepFocus(panelEl, function () {
      panelEl.replaceChildren.apply(panelEl, head.concat([body]));
      body.scrollTop = top; // a field's change draws the card again: it stays where it was read, its focus on the same control
    });
    var tree = panelEl.querySelector(".dc-tree");
    if (tree) {
      tree.scrollTop = treeTop;
      // the selection's row in sight, by the tree's own scroll (scrollIntoView would scroll the card too)
      var on = tree.querySelector(".dc-orow.is-on");
      if (on && (on.offsetTop < tree.scrollTop || on.offsetTop + on.offsetHeight > tree.scrollTop + tree.clientHeight))
        tree.scrollTop = on.offsetTop - tree.clientHeight / 2;
    }
  }
  /** The element tree (the reference's, at the card's top): this page's notes, each artboard and, opened, its
   *  elements, each named by its kind and its words (Heading “…”); a click selects, the chevron opens. */
  var openOutline = {};
  function treeName(c) {
    var st = c.getAttribute("style") || "", text = Array.prototype.filter.call(c.childNodes, function (t) { return t.nodeType === 3; })
      .map(function (t) { return t.nodeValue; }).join(" ").replace(/\s+/g, " ").trim();
    var role = c.localName === "dc-import" ? "component" : roleOf(c);
    if (role === "group" && /display:\s*flex/.test(st)) role = /flex-direction:\s*column/.test(st) ? "column" : "row";
    var name = c.hasAttribute("data-dc-group") ? T.roles.group : c.localName === "dc-import" ? partName(c) : T.roles[role] || role;
    return text && text.indexOf("{{") < 0 ? name + " “" + clipWords(text, 26) + "”" : name;
  }
  var TREE_ICONS = { heading: "text", text: "text", link: "link", button: "text", picture: "image", shape: "pencil", row: "cols", column: "rows", list: "list", field: "text", component: "tag", group: "frame" };
  function treePanel() {
    var out = h("div", { "class": "dc-tree", role: "tree", "aria-label": T.outline });
    var skip = /^(helmet|style|script|link)$/;
    var line = function (depth, icon, label, on, click, caret, toggle) {
      var c = caret == null ? h("span", { "class": "dc-ocaret" }) : h("span", { "class": "dc-ocaret", html: kit.icon(caret ? "caretDown" : "caretRight"),
        onclick: function (e) { e.stopPropagation(); toggle(); } });
      out.appendChild(h("button", { type: "button", role: "treeitem", "aria-selected": String(!!on), "aria-expanded": caret == null ? null : String(!!caret),
        "class": "dc-orow" + (on ? " is-on" : ""), style: "padding-left:" + (4 + depth * 14) + "px", onclick: click },
        [c, h("span", { "class": "dc-oicon", html: kit.icon(icon) }), h("b", { text: label })]));
    };
    Object.keys(canvas.notes).forEach(function (id) {
      var n = canvas.notes[id];
      if (!n || typeof n !== "object" || pageOf(n) !== page) return;
      var kind = n.kind === "title1" ? [T.noteTitle, "text"] : !n.kind ? [T.noteSticky, "sticky"] : n.kind === "link" ? [T.noteLink, "sticky"] : /^(rect|oval)$/.test(n.kind) ? [T.noteShape, "shape"] : [T.noteDraw, "pencil"];
      var words = String(n.text || "").trim();
      line(0, kind[1], words ? kind[0] + " “" + clipWords(words, 26) + "”" : kind[0], id === selNote, function () { selectNote(id); renderPanel(); });
    });
    var walk = function (p, el, depth) {
      if (depth > 9) return;
      Array.prototype.forEach.call(el.children, function (c) {
        if (skip.test(c.localName)) return;
        var tid = c.__dcTid, key = p + "#" + tid, kids = Array.prototype.some.call(c.children, function (k) { return !skip.test(k.localName); });
        var on = sel.path === p && sel.tids.indexOf(tid) >= 0, inside = sel.path === p && sel.tids.some(function (t) { var n = nodeOf(p, t); return n && n !== c && c.contains(n); });
        if (inside && openOutline[key] == null) openOutline[key] = true; // the selection's ancestors open, so its row shows
        var role = c.hasAttribute("data-dc-group") ? "group" : c.localName === "dc-import" ? "component" : roleOf(c);
        line(depth, TREE_ICONS[role] || "frame", treeName(c), on, function () { if (tid != null) select(p, [tid]); else renderPanel(); },
          kids ? !!openOutline[key] : null, function () { openOutline[key] = !openOutline[key]; renderPanel(); });
        if (kids && openOutline[key]) walk(p, c, depth + 1);
      });
    };
    pagePaths().forEach(function (p) {
      var open = openOutline[p] == null ? p === (sel.path || selBoard) : openOutline[p];
      line(0, "frame", titleOf(p), !sel.path && selectedBoards().indexOf(p) >= 0, function () { selectBoard(p); }, open, function () { openOutline[p] = !open; renderPanel(); });
      if (open && files[p]) walk(p, files[p].tpl, 1);
    });
    return out;
  }
  /** Code: the selected element's markup, else the artboard's whole file, to read and copy. */
  function codePanel(p) {
    var n = sel.path && sel.tids.length ? nodeOf(sel.path, sel.tids[0]) : null, text = n ? n.outerHTML : cur[p] || "";
    var copy = h("button", { type: "button", "class": "kit-btn dc-wide", text: T.copyCode, onclick: function () {
      var done = function () { copy.textContent = T.copied; setTimeout(function () { copy.textContent = T.copyCode; }, 1500); };
      kit.copy(text).then(done, function () { kit.toast(T.notCopied, 0, "error"); });
    } });
    return h("div", { "class": "dc-pbody" }, [h("div", { "class": "dc-ptitle", text: n ? tagLabel(n) : p }), h("pre", { "class": "dc-code", text: text.length > 60000 ? text.slice(0, 60000) + "\n…" : text }), copy]);
  }
  function refreshComputed() {
    if (panelEl.hidden || tab !== "design" || !sel.path) return;
    var at = document.activeElement;
    if (panelEl.contains(at) && /^(INPUT|TEXTAREA|SELECT)$/.test(at.tagName)) return; // a field being typed in stays
    renderPanel();
  }
  /** The selection's own value of a style: the one its elements share, null when they differ (a field reads "Mixed"). */
  function shared(prop) {
    return LOGIC.common(sel.tids.map(function (t) { var n = nodeOf(sel.path, t); return n ? DC.styleGet(n.getAttribute("style") || "", prop) : ""; }));
  }
  function anyBound(prop) { return sel.tids.some(function (t) { var n = nodeOf(sel.path, t); return !!n && styleBound(n, prop); }); }

  // ---- colour: a swatch field, and its popover (Colors: the design's and its systems' named colours; Custom)
  /** The colour popover's Colors tab: the design's own, then each linked system's colour tokens, all of them, grouped as the
   *  system groups them (a pick writes var(--token), kept a token). */
  function colorSets() {
    var own = designColors(), sets = own.length ? [{ title: T.inDesign, colors: own.map(function (c) { return { name: c, value: c, paint: c }; }) }] : [];
    ds.systems.forEach(function (s) {
      LOGIC.colorGroups(s.model.colors.map(function (c) { return { name: c.name, group: c.raw && typeof c.raw.group === "string" ? c.raw.group : "" }; })).forEach(function (g, i) {
        sets.push({ system: i ? null : s.title, title: g.title, colors: g.names.map(function (n) { return { name: n, value: LOGIC.tokenValue(n), paint: s.model.resolve(n, ds.theme) || "transparent" }; }) });
      });
    });
    return sets;
  }
  /** The colours the design uses itself, as written in its styles: the Colors tab's first group. */
  function designColors() {
    var seen = {}, out = [];
    Object.keys(cur).forEach(function (p) {
      (String(cur[p] || "").match(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b|rgba?\([^)]*\)/g) || []).forEach(function (c) {
        var parsed = window.kitColor.parseColor(c);
        if (!parsed) return;
        var x = window.kitColor.toHex(parsed);
        if (!seen[x] && out.length < 24) { seen[x] = 1; out.push(x); }
      });
    });
    return out;
  }

  // ---- what the selection is, and the card's sections for it
  var TEXTY = /^(h[1-6]|p|span|a|li|button|label|b|strong|em|i|small|blockquote|figcaption|dt|dd|td|th|div)$/;
  /** text: the element holds words of its own (a heading, a paragraph, a text box); image; box (anything else). */
  function kindOfNode(n) {
    if (!n) return "box";
    if (/^(img|picture|video|canvas)$/.test(n.localName) || n.hasAttribute("data-picture-slot")) return "image";
    if (/^[uo]l$/.test(n.localName) && DC.textEditable(n)) return "text"; // a list of words
    var words = Array.prototype.some.call(n.childNodes, function (c) { return c.nodeType === 3 && c.nodeValue.trim(); });
    if (!words && n.children.length === 1 && n.firstElementChild.localName === "a") words = DC.textEditable(n); // all its words are a link
    return words && TEXTY.test(n.localName) ? "text" : "box";
  }
  function selKind() {
    if (!sel.path || !sel.tids.length) return selBoard ? "artboard" : null;
    if (sel.tids.length > 1) return "multi";
    return kindOfNode(nodeOf(sel.path, sel.tids[0]));
  }
  /** Text: style (the systems' type styles, searched), font (this design's first, searched), weight by name, size
   *  with its unit, line height and letter spacing, colour (with its contrast), alignment. */
  function textSection(n) { return section(T.text, [styleRow(n)].concat(typeRowsOf()).filter(Boolean)); }
  function typeNames() {
    var names = [];
    if (ds.model) ds.model.type.groups.forEach(function (g) { g.styles.forEach(function (s) { names.push(s.name); }); });
    return names;
  }
  function classesOf(n) { return (n.getAttribute("class") || "").split(/\s+/).filter(Boolean); }
  /** The systems' type style a text has (a class of its), or "". */
  function typeStyleOf(n) { var names = typeNames(); return classesOf(n).filter(function (c) { return names.indexOf(c) >= 0; })[0] || ""; }
  /** The Style row; null when no system has type styles. */
  function styleRow(n) {
    var names = typeNames(), cls = classesOf(n), groups;
    if (!names.length) return null;
    groups = [{ items: [{ value: "", label: T.noStyle }] }].concat(ds.model.type.groups.map(function (g) {
      return { title: g.name, items: g.styles.map(function (s) { return { value: s.name, label: s.name, note: s.fontSize }; }) };
    }));
    var styleBtn = kit.combobox({ label: T.style, value: typeStyleOf(n), groups: groups, search: T.searchStyles, empty: T.noMatch, onPick: function (v) {
      var rest = cls.filter(function (c) { return names.indexOf(c) < 0; });
      if (v) rest.push(v);
      setAttr("class", rest.join(" "));
    } });
    // a bound class stays the agent's; several elements keep their own classes
    if (cls.join(" ").indexOf("{{") >= 0) { styleBtn.disabled = true; styleBtn.title = T.bound; }
    if (sel.tids.length > 1) styleBtn.disabled = true;
    return row(T.style, styleBtn);
  }
  function typeRowsOf() {
    var used = {};
    Object.keys(cur).forEach(function (p) { (String(cur[p] || "").match(/font-family:\s*([^;"]+)/g) || []).forEach(function (m) { used[m.replace(/^font-family:\s*/, "").trim()] = 1; }); });
    var dsFonts = (ds.model && ds.model.fontKeys || []).map(function (k) { return { value: "var(--font-" + k + ")", label: k, style: "font-family:var(--font-" + k + ")" }; });
    var designFonts = dsFonts.concat(Object.keys(used).filter(function (f) { return !/^var\(/.test(f); }).map(function (f) { return { value: f, label: f.split(",")[0].replace(/["']/g, ""), style: "font-family:" + f }; }));
    return card.typeRows({ fonts: designFonts, sizes: [12, 14, 16, 18, 20, 24, 32, 40, 48, 60, 72, 96], units: ["px", "rem", "em", "%"], ground: (placeOf(sel.tids[0]) || {}).ground });
  }
  var POSITIONS = ["static", "relative", "absolute", "fixed", "sticky"];
  /** How far the selection's elements tids may go by dx, dy on their artboard: as a drag (LOGIC.clampDrag). */
  function keptOnBoard(tids, dx, dy) {
    var g = geo(sel.path), boxes = tids.map(function (t) { return ((sel.info[t] || {}).rects || [])[0]; }).filter(function (r) { return r && (r.w || r.h); }); // none: hidden
    return LOGIC.clampDrag(boxes, dx, dy, g.w, g.h);
  }
  /** The left and top an element needs to stay on its artboard, as a drag keeps it, once it is w x hh (its border box,
   *  not yet turned by its transform) and moved by dx, dy; none when it stays by itself or its parent places it.
   *  shortcut: a width that wraps its words anew counts with the height it had; the frame would have to measure that. */
  function keptPlace(info, w, hh, dx, dy) {
    var was = (info.rects || [])[0], css = info.computed, g = geo(sel.path), out = {};
    var grownW = w - parseFloat(css.width) - info.place.extraW, grownH = hh - parseFloat(css.height) - info.place.extraH;
    if (!was || !isFinite(grownW + grownH) || !/^(absolute|fixed|relative)$/.test(css.position)) return out;
    var turn = new DOMMatrix(css.transform), middleX = was.x + was.w / 2 + dx + grownW / 2, middleY = was.y + was.h / 2 + dy + grownH / 2;
    var drawnW = Math.abs(turn.a) * w + Math.abs(turn.c) * hh, drawnH = Math.abs(turn.b) * w + Math.abs(turn.d) * hh;
    var by = LOGIC.keepInSight(was, { x: middleX - drawnW / 2, y: middleY - drawnH / 2, w: drawnW, h: drawnH }, g.w, g.h);
    if (by.dx) out.left = R((parseFloat(css.left) || 0) + dx + by.dx) + "px";
    if (by.dy) out.top = R((parseFloat(css.top) || 0) + dy + by.dy) + "px";
    return out;
  }
  function stayOnBoard(n, kept) { Object.keys(kept).forEach(function (side) { if (!styleBound(n, side)) styleOn(n, side, kept[side]); }); }
  /** Hug, Fixed, Fill: only the frame knows the size it gives. sizedFrom keeps where the elements were, and once the
   *  frame says where they are now, one gone off its artboard is moved back, still in the same undo step. */
  var sizedFrom = null;
  function setSizeMode(styles) {
    var was = {}, step = edits;
    sel.tids.forEach(function (tid) { was[tid] = ((sel.info[tid] || {}).rects || [])[0]; });
    setStyles(styles);
    if (edits !== step) sizedFrom = { path: sel.path, step: edits, was: was };
  }
  function keepSized() {
    if (!sizedFrom || sizedFrom.path !== sel.path || sizedFrom.step !== edits) return;
    var g = geo(sel.path), moved = false;
    sel.tids.forEach(function (tid) {
      var was = sizedFrom.was[tid], info = sel.info[tid], n = nodeOf(sel.path, tid);
      if (!was || !n || !info.rects[0] || !/^(absolute|fixed|relative)$/.test(info.computed.position)) return;
      var by = LOGIC.keepInSight(was, info.rects[0], g.w, g.h), kept = {};
      if (by.dx) kept.left = R((parseFloat(info.computed.left) || 0) + by.dx) + "px";
      if (by.dy) kept.top = R((parseFloat(info.computed.top) || 0) + by.dy) + "px";
      if (by.dx || by.dy) { stayOnBoard(n, kept); moved = true; }
    });
    if (moved) { sizedFrom = null; commitFile(sel.path); select(sel.path, sel.tids); }
  }
  /** Width or Height as typed; an element it would take off its artboard is moved to stay on it. */
  function sizeField(prop, label) {
    return numField(prop, { ph: computed(prop), label: label, write: function (value) {
      eachSelected([prop], function (n, tid) {
        styleOn(n, prop, value);
        var info = sel.info[tid], place = info && info.place, across = prop === "width";
        var typed = place && LOGIC.lengthPx(value, across ? place.pw : place.ph, parseFloat(info.computed.fontSize));
        if (typed == null) return;
        var kept = keptPlace(info, (across ? typed : parseFloat(info.computed.width)) + place.extraW, (across ? parseFloat(info.computed.height) : typed) + place.extraH, 0, 0);
        stayOnBoard(n, kept);
      });
    } });
  }
  /** X or Y: a value that would put an element out of its artboard puts it at the edge, as a drag there would. */
  function offsetField(prop, letter) {
    return numField(prop, { ph: computed(prop), label: letter, letter: letter, write: function (value) {
      eachSelected([prop], function (n, tid) { styleOn(n, prop, offsetOnBoard(prop, value, tid)); });
      return shared(prop);
    } });
  }
  function offsetOnBoard(prop, value, tid) {
    var place = placeOf(tid) || {}, across = prop === "left", from = parseFloat(computed(prop, tid));
    var to = LOGIC.lengthPx(value, across ? place.pw : place.ph, parseFloat(computed("fontSize", tid)));
    if (to == null || !isFinite(from) || computed("position", tid) === "sticky") return value; // sticky: a limit, not a place
    var by = keptOnBoard([tid], across ? to - from : 0, across ? 0 : to - from), kept = across ? by.dx : by.dy;
    return Math.abs(kept - (to - from)) < 1 ? value : R(from + kept) + "px";
  }
  /** Size: width and height each Hug, Fixed or Fill, the ratio locked (aspect-ratio), Position and its offsets. */
  function sizeSection() {
    var place = placeOf(sel.tids[0]) || {}, rows = [];
    var stylesOf = function (t) {
      var n = nodeOf(sel.path, t), s = {};
      ["width", "height", "flex", "flex-grow", "align-self"].forEach(function (k) { s[k] = n ? DC.styleGet(n.getAttribute("style") || "", k) : ""; });
      return s;
    };
    ["width", "height"].forEach(function (prop) {
      var mode = LOGIC.common(sel.tids.map(function (t) { return LOGIC.sizeMode(prop, stylesOf(t), placeOf(t)); }));
      var measured = place.box ? (prop === "width" ? place.box.w - (place.extraW || 0) : place.box.h - (place.extraH || 0)) : 0;
      rows.push(row(prop === "width" ? T.width : T.height, [sizeField(prop, prop === "width" ? T.width : T.height),
        menuField(T.sizeMode, mode, ["hug", "fixed", "fill"].map(function (m) { return { value: m, label: T.sizeModes[m] }; }), function (m) {
          setSizeMode(LOGIC.sizeModeStyles(m, prop, measured, place));
        })], [prop]));
    });
    var ratio = shared("aspect-ratio");
    rows.push(row(T.lockRatio, iconBtn(ratio ? "lock" : "unlock", T.lockRatio, function () {
      setStyle("aspect-ratio", ratio ? "" : (place.box ? R(place.box.w) + " / " + R(place.box.h) : "auto"));
    }, !!ratio)));
    var pos = shared("position"), at = pos == null ? null : pos || computed("position") || "static";
    rows.push(row(T.position, menuField(T.position, at, POSITIONS.map(function (p) { return { value: p, label: T.positions[p] }; }), function (p) {
      var o = { position: p === "static" ? "" : p };
      // placed now: where it is drawn, so it does not jump
      if ((p === "absolute" || p === "fixed") && place.box && !shared("left") && !shared("top")) { o.left = R(place.box.x) + "px"; o.top = R(place.box.y) + "px"; }
      setStyles(o);
    }), ["position"]));
    if (at && at !== "static") rows.push(row(T.offset, [offsetField("left", "X"), offsetField("top", "Y")], ["left", "top"]));
    return section(T.size, rows);
  }
  /** Layout: Block, Stack or Grid; a stack's direction, wrap, alignment and gap; a grid's tracks; padding and margin
   *  (each side on its own when asked). Text gets its padding and margin only. */
  function layoutSection(kind) {
    var rows = [], disp = shared("display"), cdisp = disp == null ? null : disp || computed("display");
    var mode = cdisp == null ? null : /flex/.test(cdisp) ? "stack" : /grid/.test(cdisp) ? "grid" : "block";
    var spaces = ds.model ? ds.model.tokens("spacing") : [];
    if (kind !== "text") {
      rows.push(row(T.layout, menuField(T.layout, mode, [{ value: "block", label: T.layouts.block }, { value: "stack", label: T.layouts.stack }, { value: "grid", label: T.layouts.grid }], function (m) {
        if (m === "block") setStyles({ display: "", "flex-direction": "", "flex-wrap": "", "justify-content": "", "align-items": "", gap: "", "grid-template-columns": "", "grid-template-rows": "" });
        else if (m === "stack") setStyles({ display: "flex", "flex-direction": "column", "grid-template-columns": "", "grid-template-rows": "" });
        else setStyles({ display: "grid", "grid-template-columns": "repeat(2, minmax(0, 1fr))", "flex-direction": "", "flex-wrap": "" });
      }), ["display"]));
      if (mode === "stack") {
        var dir = shared("flex-direction") || computed("flexDirection"), column = /column/.test(dir), wrap = (shared("flex-wrap") || computed("flexWrap")) === "wrap";
        rows.push(row(T.direction, [segField(T.direction, column ? "column" : "row", [{ value: "row", icon: "slArrowR", label: T.dirRow }, { value: "column", icon: "slArrowD", label: T.dirColumn }],
          function (v) { setStyle("flex-direction", v); }), iconBtn("sh-wrap", T.wrap, function () { setStyle("flex-wrap", wrap ? "" : "wrap"); }, wrap)]));
        var jc = shared("justify-content") || computed("justifyContent"), ai = shared("align-items") || computed("alignItems");
        var main = [{ value: "flex-start", icon: column ? "alignTop" : "alignLeft" }, { value: "center", icon: column ? "alignVCenter" : "alignHCenter" }, { value: "flex-end", icon: column ? "alignBottom" : "alignRight" },
          { value: "space-between", icon: column ? "distributeV" : "distributeH" }];
        var cross = [{ value: "flex-start", icon: column ? "alignLeft" : "alignTop" }, { value: "center", icon: column ? "alignHCenter" : "alignVCenter" }, { value: "flex-end", icon: column ? "alignRight" : "alignBottom" }];
        rows.push(row(T.align, [segField(T.justify, jc.replace(/^(start|normal)$/, "flex-start").replace(/^end$/, "flex-end"), main.map(function (m) { return Object.assign({ label: T.justify + ": " + m.value }, m); }),
          function (v) { setStyle("justify-content", v); }),
          segField(T.items, ai.replace(/^(start|normal|stretch)$/, "flex-start").replace(/^end$/, "flex-end"), cross.map(function (m) { return Object.assign({ label: T.items + ": " + m.value }, m); }),
          function (v) { setStyle("align-items", v); })], ["justify-content", "align-items"]));
      }
      if (mode === "grid") rows.push(row(T.columns, trackField("grid-template-columns")), row(T.rows, trackField("grid-template-rows")));
      if (mode !== "block") rows.push(row(T.gap, numField("gap", { ph: computed("rowGap"), label: T.gap, tokens: spaces })));
    }
    rows = rows.concat(card.spaceRows());
    return section(T.layout, rows);
  }
  var TRACKS = /^repeat\(\s*(\d+)\s*,\s*minmax\(\s*0\s*,\s*1fr\s*\)\s*\)$/;
  function trackField(prop) {
    var v = shared(prop) || "", m = TRACKS.exec(v), shown = m ? m[1] : v, inp = h("input", { type: "text", value: shown, placeholder: m || !v ? "1" : "", spellcheck: "false", "aria-label": prop });
    if (anyBound(prop)) { inp.disabled = true; return inp; }
    givesValue(inp, function () {
      var t = inp.value.trim();
      setStyle(prop, /^\d+$/.test(t) && +t > 0 ? "repeat(" + clamp(+t, 1, 48) + ", minmax(0, 1fr))" : t);
    });
    fieldKeys(inp, function () { inp.value = shown; });
    return inp;
  }
  /** Link: a link's destination (its href). */
  function linkSection(n) {
    var href = n.getAttribute("href") || "", inp = h("input", { type: "text", value: href, placeholder: "https://…", spellcheck: "false", "aria-label": T.destination });
    if (href.indexOf("{{") >= 0) { inp.disabled = true; inp.title = T.bound; }
    givesValue(inp, function () { setAttr("href", inp.value.trim()); });
    fieldKeys(inp, function () { inp.value = href; });
    return section(T.link, [row(T.destination, inp)]);
  }
  /** Export: the selection as a picture (PNG or JPEG, 0.5× to 4×), a preview first. */
  var exportOpts = { type: "png", scale: 2 };
  function selectionShot(scale, type) {
    var p = sel.path, rects = sel.tids.map(function (t) { return ((sel.info[t] || {}).rects || [])[0]; }).filter(Boolean), u = bounds(rects);
    if (!p || !u) return Promise.reject(new Error(T.noBoard));
    return picture(p, { scale: scale, type: "image/" + type }).then(function (r) {
      return bitmap(r.blob).then(function (img) {
        var k = r.scale || scale, c = document.createElement("canvas");
        c.width = Math.max(1, R(u.w * k)); c.height = Math.max(1, R(u.h * k));
        var cx = c.getContext("2d");
        if (type === "jpeg") { cx.fillStyle = r.bg || "#ffffff"; cx.fillRect(0, 0, c.width, c.height); }
        cx.drawImage(img, R(u.x * k), R(u.y * k), c.width, c.height, 0, 0, c.width, c.height);
        return new Promise(function (res) { c.toBlob(res, "image/" + type, 0.92); });
      });
    });
  }
  function exportSection() {
    return section(T.exportSec, function () {
      var preview = h("div", { "class": "dc-shot", text: T.rendering });
      selectionShot(1, "png").then(function (b) { var u = URL.createObjectURL(b); preview.replaceChildren(h("img", { src: u, alt: "" })); setTimeout(function () { URL.revokeObjectURL(u); }, 60000); },
        function () { preview.textContent = T.noPreview; });
      var go = h("button", { type: "button", "class": "kit-btn dc-wide", text: T.exportAs(exportOpts.type.toUpperCase()), onclick: function () {
        busy(true);
        selectionShot(exportOpts.scale, exportOpts.type).then(function (b) {
          var n = nodeOf(sel.path, sel.tids[0]);
          kit.download(baseName() + "-" + kit.slug(n ? partName(n) : "selection") + "." + (exportOpts.type === "jpeg" ? "jpg" : "png"), b, "image/" + exportOpts.type);
        }).catch(function (e) { kit.toast(String(e && e.message || e), 0, "error"); }).then(function () { busy(false); });
      } });
      return [preview,
        row(T.format, menuField(T.format, exportOpts.type, [{ value: "png", label: "PNG" }, { value: "jpeg", label: "JPEG" }], function (v) { exportOpts.type = v; renderPanel(); })),
        row(T.scale, menuField(T.scale, exportOpts.scale, [0.5, 1, 2, 3, 4].map(function (s) { return { value: s, label: s + "×" }; }), function (v) { exportOpts.scale = v; renderPanel(); })), go];
    }, { fold: "export" });
  }
  var ADVANCED = [["z-index", "zIndex"], ["cursor", "cursor"], ["pointer-events", "pointerEvents"], ["object-fit", "objectFit"], ["overflow-x", "overflowX"],
    ["overflow-y", "overflowY"], ["white-space", "whiteSpace"], ["text-overflow", "textOverflow"], ["text-decoration-color", "textDecorationColor"],
    ["box-sizing", "boxSizing"], ["aspect-ratio", "aspectRatio"], ["transition", "transition"], ["animation", "animation"]];
  /** The card's body for an element (or several): the sections of its kind, as the reference orders them. */
  function designPanel() {
    var n = nodeOf(sel.path, sel.tids[0]), out = h("div", { "class": "dc-pbody" });
    if (!n) return out;
    var kinds = sel.tids.map(function (t) { return kindOfNode(nodeOf(sel.path, t)); }), kind = LOGIC.common(kinds) || "box";
    if (kind === "image" && n.localName === "img") out.appendChild(section(T.image.replace("…", ""), [h("button", { type: "button", "class": "kit-btn dc-wide", text: T.image, onclick: function () { pickImage(sel.path, sel.tids[0]); } })]));
    if (kind === "text") out.appendChild(textSection(n));
    out.appendChild(sizeSection());
    out.appendChild(layoutSection(kind));
    var ov = shared("overflow");
    out.appendChild(card.appearanceSection([row(T.overflow, menuField(T.overflow, ov == null ? null : ov || computed("overflow") || "visible", ["visible", "hidden", "clip", "scroll", "auto"].map(function (v) { return { value: v, label: T.overflows[v] }; }),
      function (v) { setStyle("overflow", v === "visible" ? "" : v); }), ["overflow"])]));
    out.appendChild(card.effectsSection());
    if (sel.tids.length === 1 && n.localName === "a") out.appendChild(linkSection(n));
    out.appendChild(card.advancedSection(ADVANCED));
    if (selLocked()) out.querySelectorAll("button:not([aria-expanded]), .kit-combo-btn, input").forEach(function (c) { c.disabled = true; c.title = T.elLocked; });
    out.insertBefore(exportSection(), out.lastChild); // a locked one is still exported
    return out;
  }
  /** Under the tree: align the selection (to each other, one to its parent), spread it evenly; hide it. */
  var ALIGNS = [["left", "alignLeft"], ["hcenter", "alignHCenter"], ["right", "alignRight"], ["top", "alignTop"], ["vcenter", "alignVCenter"], ["bottom", "alignBottom"]];
  function alignRow() {
    var n = nodeOf(sel.path, sel.tids[0]), locked = selLocked(), placed = !locked && sel.tids.every(function (t) { var pl = placeOf(t); return pl && pl.abs; });
    var hidden = !!n && n.hasAttribute("data-dc-hidden");
    return h("div", { "class": "dc-aligns", role: "toolbar", "aria-label": T.align }, ALIGNS.map(function (a) { return iconBtn(a[1], T.aligns[a[0]], placed ? function () { alignSel(a[0]); } : null); })
      .concat([h("span", { "class": "dc-gap" }), iconBtn("distributeH", T.distributeH, placed && sel.tids.length > 2 ? function () { distributeSel("x"); } : null),
        iconBtn("distributeV", T.distributeV, placed && sel.tids.length > 2 ? function () { distributeSel("y"); } : null),
        iconBtn(hidden ? "eyeOff" : "eye", hidden ? T.show : T.hide, locked ? null : function () { setAttr("data-dc-hidden", hidden ? "" : "true"); }, hidden)]));
  }
  function writeBoxes(p, tids, boxes) {
    var ns = tids.map(function (t) { return nodeOf(p, t); });
    if (ns.some(function (n) { return !n || styleBound(n, "left") || styleBound(n, "top"); })) { kit.toast(T.bound); return; }
    if (refused(ns)) return;
    checkpoint();
    ns.forEach(function (n, i) { styleOn(n, "left", R(boxes[i].x) + "px"); styleOn(n, "top", R(boxes[i].y) + "px"); });
    commitFile(p); select(p, tids);
  }
  function alignSel(how) {
    var places = sel.tids.map(placeOf), one = places.length === 1;
    writeBoxes(sel.path, sel.tids.slice(), LOGIC.alignBoxes(places.map(function (pl) { return pl.box; }), how, one ? { x: 0, y: 0, w: places[0].pw, h: places[0].ph } : null));
  }
  function distributeSel(axis) { writeBoxes(sel.path, sel.tids.slice(), LOGIC.distributeBoxes(sel.tids.map(function (t) { return placeOf(t).box; }), axis)); }
  function boardPanel(p) {
    var out = h("div", { "class": "dc-pbody" }), e = entry(p) || {}, g = geo(p);
    function boardSet(fn) { checkpoint(); fn(ensureEntry(p)); layoutBoard(boards[p]); drawSel(); changed(); renderPanel(); }
    var title = h("input", { type: "text", value: titleOf(p), "aria-label": T.title });
    givesValue(title, function () { boardSet(function (en) { var v = title.value.trim(); if (v && v !== p) en.title = v; else delete en.title; }); });
    var w = h("input", { type: "number", min: "40", max: "8000", value: String(g.w) }), hh = h("input", { type: "number", min: "40", max: "8000", value: String(g.h) });
    givesValue(w, function () { boardSet(function (en) { en.w = clamp(R(num(w.value, g.w)), 40, 8000); }); });
    givesValue(hh, function () { boardSet(function (en) { en.h = clamp(R(num(hh.value, g.h)), 40, 8000); }); });
    var fill = h("input", { type: "checkbox" }); fill.checked = e.expand === "fill";
    fill.addEventListener("change", function () { boardSet(function (en) { if (fill.checked) en.expand = "fill"; else delete en.expand; }); });
    var inter = h("input", { type: "checkbox" }); inter.checked = !!e.is_interactive;
    inter.addEventListener("change", function () { boardSet(function (en) { if (inter.checked) en.is_interactive = true; else delete en.is_interactive; }); });
    [title, w, hh].forEach(function (i) { i.addEventListener("keydown", function (ev) { ev.stopPropagation(); if (ev.key === "Enter") i.blur(); }); });
    var sizeMore = iconBtn("more", T.more, function () {
      kit.menu(sizeMore, [{ label: T.fitContent, disabled: !(boards[p] && boards[p].frame), onClick: function () { boards[p].frame.send({ t: "fit" }); } }]); // its answer: "fit"
    });
    out.appendChild(section(T.artboard, [row(T.title, title), row(T.width, w), row(T.height, [hh, sizeMore]), row(T.fillPage, fill), row(T.interactive, inter)]));
    // Print: Fixed (one PDF page at its size) or Flow (one artboard the export pages on Letter or A4: guides/print.md)
    var flow = e.print === "flow", paper = e.paper === "a4" ? "a4" : "letter";
    out.appendChild(section(T.printMode, [row(T.printMode, wordSeg(T.printMode, flow ? "flow" : "fixed", [["fixed", T.printModes.fixed], ["flow", T.printModes.flow]], function (v) {
      boardSet(function (en) { if (v === "flow") { en.print = "flow"; en.paper = paper; en.w = PAPER[paper][0]; } else { delete en.print; delete en.paper; } });
    })), row(T.paper, wordSeg(T.paper, flow ? paper : null, [["letter", T.size_letter], ["a4", T.size_a4]], flow ? function (v) {
      boardSet(function (en) { en.paper = v; en.w = PAPER[v][0]; });
    } : null))]));
    var root = rootOf(p), rootStyle = root ? root.getAttribute("style") || "" : "";
    var bg = DC.styleGet(rootStyle, "background-color") || DC.styleGet(rootStyle, "background");
    out.appendChild(section(T.appearance, [
      row(T.background, root && !styleBound(root, "background-color") && !styleBound(root, "background") ? colorField("background-color", null, { value: bg, label: T.background, clearable: true, write: function (v, live) {
        var root = rootOf(p);
        if (closed(root)) return;
        if (!live) checkpoint();
        styleOn(root, "background", ""); styleOn(root, "background-color", v);
        commitFile(p); renderPanel();
      } }) : h("span", { "class": "dc-hint", text: T.bound })),
      row(T.radius, numField("radius", { value: e.radius ? String(e.radius) : "", ph: "0", label: T.radius, write: function (v) {
        var n = parseFloat(v);
        boardSet(function (en) { if (n > 0) en.radius = R(n); else delete en.radius; });
      } }))]));
    out.appendChild(guidesSection(p, boardSet));
    out.appendChild(h("p", { "class": "dc-hint", text: T.boardHint }));
    return out;
  }
  /** Words of which one is on (Fixed | Flow): pick null greys them. */
  function wordSeg(label, value, items, pick) {
    var seg = h("span", { "class": "kit-seg", role: "group", "aria-label": label }, items.map(function (i) {
      return h("button", { type: "button", "class": "kit-btn", text: i[1], disabled: !pick, "aria-pressed": String(i[0] === value), onclick: function (ev) {
        if (ev.currentTarget.getAttribute("aria-pressed") === "true") return;
        seg.querySelectorAll("button").forEach(function (b) { b.setAttribute("aria-pressed", String(b === ev.currentTarget)); });
        pick(i[0]);
      } });
    }));
    return seg;
  }
  /** The artboard's layout guides (canvas.json guides, guides/canvas.md): one row each (shown or hidden, its popover,
   *  removed), + adds Columns, Rows or a Grid. */
  function guidesSection(p, boardSet) {
    var gs = Array.isArray((entry(p) || {}).guides) ? entry(p).guides : [];
    var add = iconBtn("plus", T.addGuide, gs.length >= 6 ? null : function () {
      kit.menu(add, ["columns", "rows", "grid"].map(function (k) {
        return { label: T.guideKinds[k], onClick: function () {
          boardSet(function (en) { en.guides = (Array.isArray(en.guides) ? en.guides : []).concat([k === "grid" ? { kind: "grid", size: 8 } : { kind: k, count: k === "rows" ? "auto" : 12, gutter: k === "rows" ? 8 : 24, margin: k === "rows" ? 0 : 40 }]); });
        } };
      }));
    });
    function change(i, fn) { boardSet(function (en) { fn(en.guides[i]); }); }
    var rows = gs.slice(0, 6).map(function (gd, i) {
      var kind = T.guideKinds[gd.kind] ? gd.kind : "columns";
      var words = T.guideKinds[kind] + (kind === "grid" ? " · " + num(gd.size, 8) + " px" : " · " + (gd.count == null ? "auto" : gd.count) + " · " + T.guideTypes[gd.align || "stretch"]);
      var open = h("button", { type: "button", "class": "dc-dd", "aria-haspopup": "dialog", "aria-label": words }, [h("span", { text: words })]); // one line, cut short (design.css)
      open.addEventListener("click", function () { guidePopover(open, p, i); });
      return h("div", { "class": "dc-row" }, [h("span", { "class": "dc-sw", style: "background:" + paint(gd.color, {}, GUIDE_TINT) }), h("span", { "class": "dc-ctl" }, [open,
        iconBtn(gd.hidden ? "eyeOff" : "eye", gd.hidden ? T.show : T.hide, function () { change(i, function (x) { if (x.hidden) delete x.hidden; else x.hidden = true; }); }, !gd.hidden),
        iconBtn("minus", T.remove, function () { boardSet(function (en) { en.guides.splice(i, 1); if (!en.guides.length) delete en.guides; }); })])]);
    });
    return section(T.guides, rows, { add: add });
  }
  /** One guide's settings: Count, Type, Margin, Gutter (a grid: its Size), its colour. */
  function guidePopover(anchor, p, i) {
    var gd = entry(p).guides[i], grid = gd.kind === "grid", stretch = (gd.align || "stretch") === "stretch";
    function set(fn) { checkpoint(); fn(entry(p).guides[i]); layoutBoard(boards[p]); changed(); renderPanel(); }
    function field(key, label, ph) {
      return row(label, numField(key, { value: gd[key] == null ? "" : String(gd[key]), ph: ph, label: label, unit: key === "count" ? "" : "px", write: function (v) {
        set(function (x) { var n = parseFloat(v); if (key === "count" && /^auto$/i.test(String(v).trim())) x.count = "auto"; else if (isFinite(n)) x[key] = R(n); else delete x[key]; });
      } }));
    }
    var kids = grid ? [field("size", T.size, "8")] : [field("count", T.count, "auto"),
      row(T.guideType, menuField(T.guideType, gd.align || "stretch", ["stretch", "start", "center", "end"].map(function (k) { return { value: k, label: T.guideTypes[k] }; }),
        function (v) { set(function (x) { if (v === "stretch") delete x.align; else { x.align = v; if (x.size == null) x.size = 80; } }); })),
      stretch ? field("margin", T.margin, "0") : field("size", T.size, "80"), field("gutter", T.gutter, gd.kind === "rows" ? "8" : "24")];
    kids.push(row(T.color, colorField("color", null, { value: gd.color || GUIDE_TINT, label: T.color, write: function (v, live) {
      if (!live) checkpoint();
      entry(p).guides[i].color = v; layoutBoard(boards[p]); changed();
    } })));
    popover(anchor, T.guideKinds[gd.kind] || T.guides, [h("div", { "class": "dc-pop-b" }, kids)]);
  }
  function boardsPanel() {
    return h("div", { "class": "dc-pbody dc-empty" }, [h("div", { "class": "dc-pnote" }, [h("b", { text: T.boardsChosen(selectedBoards().length) }), h("span", { text: T.boardsHint })])]);
  }
  /** Nothing selected: what to do, and the design systems the design wears with their theme switch. */
  function emptyPanel() {
    var kids = [h("div", { "class": "dc-pnote" }, [h("b", { text: T.nothingTitle }), h("span", { text: T.nothingHint })])];
    if (ds.systems.length) {
      var badge = h("button", { type: "button", "class": "dc-dsbadge", "aria-haspopup": "menu", title: T.dsBadge },
        [h("span", { html: kit.icon("palette") }), h("span", { text: ds.systems.map(function (s) { return s.title; }).join(", ") })]);
      badge.insertAdjacentHTML("beforeend", kit.icon("caretDown"));
      badge.addEventListener("click", function () {
        kit.menu(badge, [{ hint: T.dsBadge + ": " + ds.systems.map(function (s) { return s.title; }).join(", ") }].concat(ds.themes.length > 1 ? [{ sep: true }, { hint: T.theme },
          { label: T.defTheme, on: !ds.theme, onClick: function () { setTheme(null); } }].concat(ds.themes.map(function (t) {
          return { label: t.name, on: ds.theme === t.id, onClick: function () { setTheme(t.id); } };
        })) : []));
      });
      kids.push(badge);
    }
    return h("div", { "class": "dc-pbody dc-empty" }, kids);
  }
  function tweakKeys(p) {
    var pr = files[p] && files[p].props || {};
    return Object.keys(pr).filter(function (k) { return k.charAt(0) !== "$" && pr[k] && typeof pr[k] === "object" && pr[k].editor; });
  }
  function setProp(p, k, v, live) {
    if (!live) checkpoint();
    var en = ensureEntry(p);
    if (!en.props || typeof en.props !== "object") en.props = {};
    if (v === undefined) delete en.props[k]; else en.props[k] = v;
    if (!Object.keys(en.props).length) delete en.props;
    if (trying) return;
    frames.forEach(function (f) { if (f.path === p) f.send({ t: "props", props: propsOf(p) }); });
    changed();
  }
  function tweaksPanel(p) {
    var out = h("div", { "class": "dc-pbody" }), pr = files[p] && files[p].props || {}, keys = tweakKeys(p), vals = propsOf(p);
    out.appendChild(h("div", { "class": "dc-ptitle", text: titleOf(p) }));
    if (!keys.length) { out.appendChild(h("p", { "class": "dc-hint", text: T.noTweaks })); return out; }
    var groups = {};
    keys.forEach(function (k) { var s = String(pr[k].section || ""); (groups[s] = groups[s] || []).push(k); });
    Object.keys(groups).forEach(function (s) {
      out.appendChild(section(s || T.tweaks, groups[s].map(function (k) { return tweakRow(p, k, pr[k], vals[k]); })));
    });
    return out;
  }
  function tweakRow(p, k, d, v) {
    var has = v !== undefined, val = has ? v : d["default"], ed = d.editor, ctl, live = false;
    var label = d.label || k.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, function (c) { return c.toUpperCase(); });
    function opts() { return (Array.isArray(d.options) ? d.options : []).map(function (o) { return o && typeof o === "object" ? { v: o.value, l: o.label || String(o.value) } : { v: o, l: String(o) }; }); }
    if (ed === "boolean") {
      ctl = h("input", { type: "checkbox" }); ctl.checked = !!val;
      ctl.addEventListener("change", function () { setProp(p, k, ctl.checked); });
    } else if (ed === "enum") {
      var os = opts();
      ctl = h("select", { "class": "kit-select" }, os.map(function (o, i) { return h("option", { value: String(i), text: o.l }); }));
      ctl.value = String(Math.max(0, os.map(function (o) { return o.v; }).indexOf(val)));
      ctl.addEventListener("change", function () { setProp(p, k, os[+ctl.value].v); });
    } else if (ed === "color") {
      var sw = kit.noFill(h("input", { type: "color", value: window.kitCard.hex(val) }), val), t2 = h("input", { type: "text", value: val == null ? "" : String(val), spellcheck: "false" });
      sw.addEventListener("input", function () { setProp(p, k, sw.value, live); live = true; t2.value = sw.value; kit.noFill(sw, sw.value); });
      sw.addEventListener("change", function () { live = false; });
      givesValue(t2, function () { setProp(p, k, t2.value.trim()); kit.noFill(sw, t2.value.trim()); });
      t2.addEventListener("keydown", function (e) { e.stopPropagation(); });
      ctl = h("span", { "class": "dc-color" }, [sw, t2]);
      var os2 = opts();
      if (os2.length) ctl = h("span", { "class": "dc-colorbox" }, [ctl, h("span", { "class": "dc-swatches" }, os2.map(function (o) {
        return h("button", { type: "button", title: String(o.v), "aria-label": String(o.v), style: "background:" + o.v, onclick: function () { setProp(p, k, o.v); } });
      }))]);
    } else if (ed === "range" || ed === "int" || ed === "float") {
      var step = d.step != null ? d.step : ed === "int" ? 1 : ed === "float" ? 0.1 : 1;
      var shown = val == null ? "" : String(val);
      var inp = ed === "range" ? window.kitCard.slider({ min: d.min != null ? d.min : 0, max: d.max != null ? d.max : 100, step: step, value: shown, "aria-label": label })
        : h("input", { type: "number", min: d.min, max: d.max, step: step, value: shown });
      var out = h("span", { "class": "dc-rangeval", text: val == null ? "" : String(val) + (d.unit || "") });
      var read = function () { var x = parseFloat(inp.value); return isFinite(x) ? (ed === "int" ? R(x) : x) : undefined; };
      inp.addEventListener("input", function () { if (ed !== "range") return; out.textContent = inp.value + (d.unit || ""); setProp(p, k, read(), live); live = true; });
      if (ed === "range") inp.addEventListener("change", function () { live = false; }); else givesValue(inp, function () { setProp(p, k, read()); });
      inp.addEventListener("keydown", function (e) { e.stopPropagation(); });
      ctl = h("span", { "class": "dc-range" }, ed === "range" ? [inp, out] : [inp]);
    } else {
      var multi = typeof val === "string" && val.indexOf("\n") >= 0;
      var ti = h(multi ? "textarea" : "input", multi ? { rows: "3" } : { type: "text" });
      ti.defaultValue = val == null ? "" : String(val);
      givesValue(ti, function () { setProp(p, k, ti.value); });
      ti.addEventListener("keydown", function (e) { e.stopPropagation(); if (e.key === "Enter" && !multi) ti.blur(); });
      ctl = ti;
    }
    var reset = has ? h("button", { type: "button", "class": "dc-reset", title: T.reset, "aria-label": T.reset, html: kit.icon("undo"),
      onclick: function (e) { e.preventDefault(); setProp(p, k, undefined); renderPanel(); } }) : null;
    return h("div", { "class": "dc-row" }, [h("span", { text: label }), ctl, reset]);
  }

  // ------------------------------------------------------------------ Play, links, the full-window view
  function setPlay(b, on) {
    if (!b.frame) return;
    b.playing = on;
    b.el.classList.toggle("is-playing", on);
    b.playBtn.innerHTML = kit.icon(on ? "stop" : "play");
    b.playBtn.title = on ? T.stop : T.play;
    if (on && sel.path === b.path) select(null, []);
    b.frame.send({ t: "mode", mode: on ? "play" : "edit", wheel: "forward" });
    sendView();
  }
  function followLink(from, target) {
    if (!files[target]) return;
    if (focus) { openFocus(target); return; }
    var a = boards[from], b = boards[target];
    if (a && a.playing && from !== target) setPlay(a, false);
    if (!onPage(target)) setPage(pageOf(entry(target) || auto[target]));
    b = boards[target];
    if (b) { setPlay(b, true); center(target); }
  }
  var focus = null, playFill = {}; // Fit or Fill picked per artboard while the page is open (not saved)
  /** The full-window view's switcher: every artboard, under its page's name. */
  function playList(p) {
    var items = [];
    (pages.length ? pages : [{ id: null, name: T.page1 }]).forEach(function (pg) {
      var on = paths.filter(function (x) { return files[x] && pageOf(entry(x) || auto[x]) === (pg.id || pageOf(null)); });
      if (!on.length) return;
      items.push({ hint: String(pg.name || pg.id).slice(0, 40) });
      on.forEach(function (x) { items.push({ label: titleOf(x), on: x === p, onClick: function () { if (!onPage(x)) setPage(pageOf(entry(x) || auto[x])); openFocus(x); } }); });
    });
    return items;
  }
  var focusEl = h("div", { id: "dc-focus", hidden: true });
  app.appendChild(focusEl);
  function openFocus(p) {
    if (!files[p]) return;
    closeFocus(true);
    commitAll();
    var e = entry(p) || {}, fill = playFill[p] != null ? playFill[p] : e.expand === "fill", g = geo(p);
    var stage = h("div", { "class": "dc-fstage" + (fill ? " is-fill" : "") }), boxEl = h("div", { "class": "dc-fbox" });
    stage.appendChild(boxEl);
    // Its row lies over the canvas's: Back, the artboard's switcher; Full screen, Fit | Fill, Tweaks, Comment (the
    // canvas row's own two, put back at its end). The drawing tools stay: one taken goes back to the canvas with it.
    var switcher = h("button", { type: "button", "class": "kit-btn dc-ftitle", "aria-haspopup": "menu", "aria-label": T.artboard + ": " + titleOf(p), title: titleOf(p) }, [h("span", { text: titleOf(p) })]);
    switcher.insertAdjacentHTML("beforeend", kit.icon("caretDown"));
    switcher.addEventListener("click", function () { kit.menu(switcher, playList(p)); focusMenu(); });
    var sizeSeg = wordSeg(T.viewMode, fill ? "fill" : "fit", [["fit", T.fitMode], ["fill", T.fillMode]], function (v) {
      focus.fill = playFill[p] = v === "fill";
      stage.classList.toggle("is-fill", focus.fill);
      fitFocus();
    });
    var full = cbtn(kit.icon("expand"), T.fullscreen, function () { setPlayFull(!playFull); full.setAttribute("aria-pressed", String(playFull)); });
    full.setAttribute("aria-pressed", String(playFull));
    var head = h("div", { "class": "dc-fhead", "data-comment-keep": "", "data-comment-use": "" }, [ // the strip's Full window opened it while picking (V6s)
      cbtn(kit.icon("slArrowL"), T.back, function () { closeFocus(); }), switcher, h("span", { "class": "dc-gap" }), full, sizeSeg, rowEnd]);
    focusEl.replaceChildren(head, stage);
    focusEl.hidden = false;
    app.classList.add("is-focus");
    bar.inert = true;
    focus = { path: p, fill: fill, g: g, box: boxEl, stage: stage };
    focus.frame = new Frame({ path: p, mode: "play", wheel: "native", parent: boxEl, onMsg: function (m) {
      if (m.t === "link") followLink(p, m.file);
      else if (m.t === "key") key(m);
      else if (m.t === "error" && m.errors && m.errors.length) kit.toast(T.error + ": " + m.errors[0], 0, "error");
    } });
    fitFocus();
    drawTools(); renderPanel(); sendView();
  }
  function fitFocus() {
    if (!focus) return;
    var r = focus.stage.getBoundingClientRect(), g = focus.g, width = r.width - (panelEl.hidden || narrow() ? 0 : 342);
    if (focus.fill) { focus.box.style.cssText = "width:100%;height:100%"; return; }
    var k = Math.min((width - 48) / g.w, (r.height - 48) / g.h, 1);
    focus.box.style.cssText = "width:" + g.w + "px;height:" + g.h + "px;transform:scale(" + k + ");left:" + (width - g.w * k) / 2 + "px;top:" + (r.height - g.h * k) / 2 + "px";
  }
  /** Play's full screen: the host's (the frame fills its window, which goes full screen); a page on its own, its own. */
  var playFull = false, playTweaks = false; // Tweaks stay open from one artboard to the next
  function setPlayFull(on) {
    playFull = on;
    app.classList.toggle("is-full", on);
    if (window.hermes && window.hermes.fullscreen) window.hermes.fullscreen(on).catch(function () {});
    else if (on) focusEl.requestFullscreen().catch(function () {});
    else if (document.fullscreenElement) document.exitFullscreen().catch(function () {});
  }
  function togglePlayTweaks() { playTweaks = !playTweaks; renderPanel(); fitFocus(); }
  function closeFocus(quiet) {
    if (!focus) return;
    focus.frame.dispose();
    focus = null;
    if (!quiet && playFull) setPlayFull(false); // quiet: another artboard opens in it
    bar.append(rowEnd); bar.inert = false;
    focusEl.hidden = true; focusEl.replaceChildren();
    app.classList.remove("is-focus");
    if (!quiet) { drawTools(); renderPanel(); sendView(); }
  }

  // ------------------------------------------------------------------ pages
  function setPage(id) {
    page = id;
    Object.keys(boards).forEach(function (p) { var b = boards[p]; if (b.playing && !onPage(p)) setPlay(b, false); });
    select(null, []); selectBoard(null);
    layoutAll(); drawPages(); sendView();
    if (finder && finder.isOpen()) finder.again(false);
  }

  // ------------------------------------------------------------------ find and replace (Ctrl+F, Ctrl+H)
  // The words of this page's artboards as their templates have them: words the template fills ({{…}}) are not
  // there to find; a match in a locked element is found but never replaced.
  var findLayer = h("div");
  overlay.appendChild(findLayer);
  var finder = window.kitFind({ editable: function () { return editable; }, find: findMatches, draw: drawFound, reveal: revealMatch,
    replace: function (list, change) {
      var paths = [], texts = [];
      checkpoint();
      list.forEach(function (m) {
        if (texts.indexOf(m.text) >= 0) return;
        texts.push(m.text);
        m.text.data = change(m.text.data, m.at);
        if (paths.indexOf(m.path) < 0) paths.push(m.path);
      });
      paths.forEach(commitFile);
      if (sel.path) select(sel.path, sel.tids);
    } });
  function findMatches(query, matchCase) {
    var list = [], byBoard = {};
    if (query) pagePaths().forEach(function (p) {
      var f = files[p];
      if (!f) return;
      var walk = f.tpl.ownerDocument.createTreeWalker(f.tpl, NodeFilter.SHOW_TEXT), t;
      while ((t = walk.nextNode())) {
        var el = t.parentNode;
        if (t.data.indexOf("{{") >= 0 || !el || el.nodeType !== 1 || el.closest("helmet, style, script")) continue; // the template's own top: no element
        while (el && typeof el.__dcTid !== "number") el = el.parentNode;
        if (!el) continue;
        var locked = !!t.parentNode.closest("[data-dc-locked]");
        LOGIC.findAll(t.data, query, matchCase).forEach(function (at) { list.push({ path: p, tid: el.__dcTid, text: t, at: at, locked: locked }); });
      }
    });
    list.forEach(function (m) { (byBoard[m.path] = byBoard[m.path] || {})[m.tid] = 1; });
    Object.keys(boards).forEach(function (p) {
      var b = boards[p];
      b.found = null;
      if (b.frame && byBoard[p]) b.frame.send({ t: "find", tids: Object.keys(byBoard[p]).map(Number) }); // where they are drawn: its "found"
    });
    return list;
  }
  function drawFound(list, current) {
    var drawn = {};
    findLayer.replaceChildren();
    list.forEach(function (m) {
      var b = boards[m.path], r = b && b.found && b.found[m.tid], key = m.path + "#" + m.tid;
      if (!r || drawn[key] || !onPage(m.path)) return;
      drawn[key] = 1;
      var g = geo(m.path), isCurrent = current && current.path === m.path && current.tid === m.tid;
      findLayer.appendChild(h("div", { "class": "dc-found" + (isCurrent ? " is-cur" : "") + (m.locked ? " is-locked" : ""), style: "left:" + (g.x + r.x) + "px;top:" + (g.y + r.y) + "px;width:" + r.w + "px;height:" + r.h + "px" }));
    });
  }
  /** The match in sight: the canvas centred on it when it is not. */
  function revealMatch(m) {
    var b = boards[m.path], r = b && b.found && b.found[m.tid];
    if (!r) return;
    var g = geo(m.path), v = vrect(), left = tx + (g.x + r.x) * z, top = ty + (g.y + r.y) * z;
    if (left < 0 || top < 0 || left + r.w * z > v.width || top + r.h * z > v.height) {
      tx = v.width / 2 - (g.x + r.x + r.w / 2) * z; ty = v.height / 2 - (g.y + r.y + r.h / 2) * z; apply();
    }
  }

  // ------------------------------------------------------------------ view context, asking, comments
  function kindOf(n) {
    var t = n.localName;
    if (t === "img") return "image";
    if (t === "svg") return n.querySelector("line,polyline,[marker-end],[marker-start]") ? "line" : n.textContent.trim() ? "text" : "shape";
    if (n.namespaceURI !== "http://www.w3.org/1999/xhtml") return "shape";
    var own = Array.prototype.some.call(n.childNodes, function (c) { return c.nodeType === 3 && c.data.trim(); });
    if (/^(input|textarea|select)$/.test(t) || (n.textContent.trim() && /^(h[1-6]|p|span|a|button|label|li|td|th|b|strong|em|i|blockquote|figcaption)$/.test(t))) return "text";
    if (/^(div|section|article|aside|header|footer|main|nav|figure)$/.test(t)) return own ? "text" : "shape";
    return "other";
  }
  function labelOf(n) {
    if (n.localName === "img") return (n.getAttribute("alt") || "").slice(0, 60) || null;
    var t = n.textContent.replace(/\s+/g, " ").trim();
    return t ? t.slice(0, 60) : n.getAttribute("aria-label") ? n.getAttribute("aria-label").slice(0, 60) : null;
  }
  function cssPath(n) {
    return ancestors(n).filter(function (a) { return a.localName !== "helmet"; }).map(function (a) {
      var same = 0, k = 0;
      var sibs = a.parentNode ? Array.prototype.filter.call(a.parentNode.children, function (s) { return s.localName === a.localName; }) : [a];
      sibs.forEach(function (s, i) { if (s === a) k = i + 1; same++; });
      return a.localName + (same > 1 ? ":nth-of-type(" + k + ")" : "");
    }).join(" > ");
  }
  function selId(p, tid) { var n = nodeOf(p, tid); return n ? enc(p) + "#" + tid + ":" + n.__dcPath : null; }
  function sendView() {
    sayViewCommandsSoon();
    kit.view(function () {
      var vis = [], v = vrect();
      if (focus) vis = [enc(focus.path)];
      else pagePaths().forEach(function (p) {
        var g = geo(p), x = tx + g.x * z, y = ty + g.y * z;
        if (x < v.width && y < v.height && x + g.w * z > 0 && y + g.h * z > 0 && vis.length < 20) vis.push(enc(p));
      });
      var errs = pagePaths().filter(function (p) { return !files[p] || (boards[p] && boards[p].errors.length); });
      var ctx = { mode: focus ? "focused" : "canvas", page: page, visibleArtboards: vis,
        selectedArtboards: focus ? [] : sel.path ? [enc(sel.path)] : selectedBoards().map(enc),
        dirty: saves.pending() || !!editing, edits: edits, zoom: R(z * 100),
        playing: Object.keys(boards).filter(function (p) { return boards[p].playing; }).map(enc),
        selected: [], selection: [] };
      if (page) { var pg = pages.filter(function (x) { return x.id === page; })[0]; ctx.pageName = String(pg && pg.name || page).slice(0, 60); }
      if (errs.length) {
        ctx.erroredArtboards = errs.slice(0, 10).map(enc);
        ctx.firstError = (files[errs[0]] ? boards[errs[0]].errors[0] : "missing file " + errs[0]).slice(0, 60);
      }
      if (!focus && sel.path) sel.tids.slice(-20).forEach(function (tid) {
        var n = nodeOf(sel.path, tid), id = selId(sel.path, tid);
        if (!n || !id) return;
        ctx.selected.push(id);
        var it = { id: id, kind: kindOf(n), path: cssPath(n), text: ((sel.info[tid] || {}).text || "").slice(0, 200) };
        var lb = labelOf(n); if (lb) it.label = lb;
        ctx.selection.push(it);
      });
      ctx.selection = ctx.selection.slice(-5);
      return ctx;
    });
  }
  function about() {
    var p = focus ? focus.path : sel.path || selBoard, n = !focus && sel.path ? nodeOf(sel.path, sel.tids[0]) : null;
    return { p: p, n: n, id: n ? selId(sel.path, sel.tids[0]) : p ? enc(p) : null, label: n ? (labelOf(n) || tagLabel(n)) : "" };
  }
  /** Ask Hermes: the host's composer about what is selected, an artboard, or the whole design when nothing is. */
  function askAbout() {
    if (!editable || !window.hermes || !window.hermes.askHere) return;
    var a = about(), place = a.p ? titleOf(a.p) + (a.n ? " · " + (a.label || T.kinds[kindOf(a.n)]) : "") : canvas.title || C.title || T.back;
    window.hermes.askHere({ label: place, data: { artboard: a.p, element: a.p ? a.id : null, selector: a.n ? cssPath(a.n) : null } })
      .catch(function (err) { kit.toast(String(err && err.message || err), 0, "error"); });
  }
  function commentOn() {
    var a = about();
    if (!a.p || !window.hermes || !window.hermes.comment) return;
    var b = boards[a.p];
    // An element: its frame says where it is (framePicked opens the comment there); the artboard: its frame's box.
    if (a.n && b && b.frame) { b.frame.send({ t: "where", tid: sel.tids[0], k: scaleOf(b.frame) }); return; }
    if (b && b.frame) framePicked(b.frame, { t: "picked", tid: null });
  }
  /** The scale a frame is shown at (the canvas's zoom, an opened artboard's fit): frame px to the page's. */
  function scaleOf(f) { return f.iframe.getBoundingClientRect().width / (f.iframe.offsetWidth || 1) || 1; }
  function clipWords(s, n) {
    s = String(s || "").replace(/\s+/g, " ").trim();
    if (s.length <= n) return s;
    var c = s.slice(0, n - 1), i = c.lastIndexOf(" ");
    return (i > n * 0.4 ? c.slice(0, i) : c).replace(/[\s,;:.·–-]+$/, "") + "…";
  }
  /** A comment on what a frame picked (m: frame.js where(); tid null: the artboard), beside it with its pin: its
   *  box in the frame's px, scaled and moved to this page's (and again after a pan or a zoom: hermes.moved). */
  function framePicked(f, m) {
    if (!window.hermes || !window.hermes.comment) return;
    var p = f.path, n = m.tid != null ? nodeOf(p, m.tid) : null, name = titleOf(p);
    var anchor = n ? { selector: selId(p, m.tid), text: String(m.text || labelOf(n) || "").slice(0, 200),
                       label: clipWords(name + " · " + (labelOf(n) || T.kinds[kindOf(n)] || T.kinds.other), 40) }
                   : { selector: enc(p), text: name.slice(0, 200), label: clipWords(name, 40) };
    if (!anchor.selector) return;
    var inner = m.rect;
    window.hermes.comment(anchor, { el: f.iframe, box: function () {
      if (!f.iframe.isConnected) return null;
      var ir = f.iframe.getBoundingClientRect(), k = scaleOf(f);
      if (!inner) return { x: ir.left, y: ir.top, w: ir.width, h: ir.height };
      var bx = { x: ir.left + inner.x * k, y: ir.top + inner.y * k, w: inner.w * k, h: inner.h * k };
      if (isFinite(inner.ly) && isFinite(inner.lh)) { bx.ly = ir.top + inner.ly * k; bx.lh = inner.lh * k; }
      if (isFinite(inner.lr)) bx.lr = ir.left + inner.lr * k;
      ["fr", "fl", "fw", "fa", "fb"].forEach(function (s2) { if (m[s2] === false) bx[s2] = false; });
      return bx;
    } });
  }
  // The host's comment pick: the frames pick inside themselves (frame.js); a zoom while picking tells them again.
  // The host holds a click until every artboard has drawn and picks (runtime.html data-pick-later: V6e, a click in
  // the 1.5 s an artboard took to load picked nothing), then gives it back (bridge pick-at: a click on its frame).
  // Drawn, not settled: an artboard's pictures and fonts (ready) took up to 4 s more, the pick held all that time (V6n).
  var commentPicking = false;
  function sendPick() { frames.forEach(function (f) { if (f.mode !== "export") f.send({ t: "pick", on: commentPicking, k: scaleOf(f) }); }); }
  /** Comment pressed in this page: its artboards pick from now, not when the host has said so (a click made in the
   *  meantime selected the element, its comment lost). */
  function pickAtOnce() { commentPicking = true; sendPick(); }
  function pickWhenDrawn() {
    var waits = frames.filter(function (f) { return f.mode !== "export"; }).map(function (f) { return f.whenMounted(); });
    Promise.race([Promise.all(waits), new Promise(function (r) { setTimeout(r, 4000); })]).then(function () {
      if (commentPicking && window.hermes.pickReady) window.hermes.pickReady();
    });
  }
  // A click on an artboard's own box while picking (around its frame): the comment is on that artboard; its name
  // strip and size handle are the design's chrome, a click there picks nothing (bridge.js: data-comment-keep; V6w:
  // the handle's click took the artboard). One the host held and gives back on an artboard's frame: picked in it,
  // where it was. So is one on an artboard not drawn yet (design.css: its frame takes no press), once it is.
  window.addEventListener("click", function (e) {
    if (!commentPicking) return;
    var be = e.target.closest && e.target.closest(".dc-board"), b = be && boards[be.getAttribute("data-path")];
    if (!b || !b.frame || e.target.closest("[data-comment-keep]")) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.target === b.frame.iframe || !b.frame.mounted) {
      var ir = b.wrap.getBoundingClientRect(), k = ir.width / (b.wrap.offsetWidth || 1) || 1, at = { t: "pickAt", x: (e.clientX - ir.left) / k, y: (e.clientY - ir.top) / k }; // its iframe's box, there before it boots
      b.frame.whenMounted().then(function () { b.frame.send(at); });
      return;
    }
    framePicked(b.frame, { t: "picked", tid: null });
  }, true);
  if (window.hermes && window.hermes.on) {
    // A comment's anchor clicked in the host: show that element.
    window.hermes.on("comment-mode", function (d) { commentPicking = !!(d && d.on); sendPick(); if (commentPicking) pickWhenDrawn(); });
    // An artboard with an open thread: its numbered mark by the artboard while it is drawn; an element with one, by
    // the element, where its artboard's frame says it is drawn (frame.js sendMarks), with the canvas panned and zoomed.
    if (window.hermes.locate) window.hermes.locate(function (sel) {
      var m = /^(.+\.dc\.html)#(\d{1,4}):/.exec(sel), ep = m && Object.keys(boards).filter(function (f) { return enc(f) === m[1]; })[0];
      if (ep) return markOf(ep, +m[2]);
      var p = Object.keys(boards).filter(function (f) { return enc(f) === sel; })[0];
      return p ? { el: boards[p].el, box: function () {
        var b = boards[p], n = b && b.el;
        if (!n || n.hidden || !n.isConnected || !n.getClientRects().length) return null;
        var q = n.getBoundingClientRect(); return { x: q.left, y: q.top, w: q.width, h: q.height };
      } } : null;
    });
    window.hermes.on("flash", function (d) {
      var m = /^(.+\.dc\.html)#(\d{1,4}):/.exec(String(d && d.selector || ""));
      var p = m && Object.keys(files).filter(function (f) { return enc(f) === m[1]; })[0];
      if (!p) { var p2 = Object.keys(files).filter(function (f) { return enc(f) === String(d && d.selector || ""); })[0]; if (p2) { selectBoard(p2); center(p2); } return; }
      closeFocus();
      if (!onPage(p)) setPage(pageOf(entry(p) || auto[p]));
      center(p);
      select(p, [+m[2]], true);
    });
  }

  /** An element's mark (tid in the artboard p): asked of its frame with the other marks the host asked for at once
   *  (its pins, each time: the frames measure only those), its box on the canvas while the frame has it drawn. */
  var markWant = null;
  function markOf(p, tid) {
    if (!markWant) {
      markWant = {};
      Promise.resolve().then(function () {
        var w = markWant; markWant = null;
        Object.keys(boards).forEach(function (q) { var b = boards[q]; b.markTids = w[q] || []; if (b.frame) b.frame.send({ t: "marks", tids: b.markTids }); });
      });
    }
    (markWant[p] = markWant[p] || []).push(tid);
    return { el: document.body, box: function () {
      var b = boards[p], r = b && b.marks && b.marks[tid];
      if (!r || focus || b.el.hidden || !b.frame || !b.frame.iframe.isConnected) return null;
      var ir = b.frame.iframe.getBoundingClientRect(), k = scaleOf(b.frame);
      return { x: ir.left + r.x * k, y: ir.top + r.y * k, w: r.w * k, h: r.h * k, el: b.frame.iframe };
    } };
  }

  // ------------------------------------------------------------------ saving
  // When and how a change is saved, and what makes a newer version wait: _kit/saves.js.
  var saved = { files: Object.assign({}, cur), canvas: canvasText() };
  /** The page is going: an artboard's own answer to "commit" would come too late, so its last draft counts. */
  function leave() {
    endTyping(); closePop(false);
    var n = draft && nodeOf(draft.path, draft.tid);
    if (n && DC.textEditable(n) && !refused([n])) { // as applyText, but nothing is drawn: a window loaded again leaves no time for it
      checkpoint();
      DC.applyText(n, String(draft.html));
      cur[draft.path] = DC.serialize(files[draft.path]);
      saves.changed();
    }
    draft = null;
  }
  var trying = false; // a field's value is tried out (triedDiff): what an edit does besides changing the canvas and the files is left out
  /** What would differ once the field in use is left (giveTyped: its write), tried on copies: the page stays as it is. */
  function triedDiff(whole, field) {
    var path = sel.path || selBoard, was = { canvas: canvas, pages: pages, page: page, file: files[path], text: cur[path], toast: kit.toast };
    canvas = JSON.parse(canvasText()); pages = readPages();
    if (path) files[path] = DC.parse(cur[path]);
    trying = true; kit.toast = function () {}; // a value refused is told of when it is left
    try { field.giveTyped(); return diff(whole); }
    finally {
      trying = false; kit.toast = was.toast;
      canvas = was.canvas; pages = was.pages; page = was.page;
      if (path) { files[path] = was.file; cur[path] = was.text; }
    }
  }
  /** What differs, with the words of the note, the artboard's text or the field being typed in. */
  function typedDiff(whole) {
    var field = document.activeElement;
    if (field && field.giveTyped && (field.isContentEditable || field.value !== field.defaultValue)) return triedDiff(whole, field);
    var note = document.activeElement && document.activeElement.isContentEditable && document.activeElement.closest("[data-note]"), kept = note && canvas.notes[note.getAttribute("data-note")];
    var node = draft && nodeOf(draft.path, draft.tid);
    if (kept) {
      var text = kept.text;
      kept.text = note.innerText.replace(/\n$/, "");
      var withNote = diff(whole);
      kept.text = text;
      return withNote;
    }
    if (!node || !DC.textEditable(node) || anyLocked([node])) return diff(whole);
    var before = Array.prototype.slice.call(node.childNodes), saidBefore = cur[draft.path];
    DC.applyText(node, String(draft.html));
    cur[draft.path] = DC.serialize(files[draft.path]);
    var withText = diff(whole);
    cur[draft.path] = saidBefore;
    node.replaceChildren.apply(node, before);
    return withText;
  }
  var saves = window.kitSaves({ collect: diff, typed: typedDiff, status: status, conflict: T.conflict, opened: ".dc-pop, .kit-menu, .kit-combo-pop",
    canEdit: function () { return editable; }, busy: function () { return !!editing || !!(document.activeElement && document.activeElement.isContentEditable); },
    finish: function () { endTyping(); closePop(false); }, leave: leave });
  function save() { saves.save(); }
  function changed() { if (trying) return; saves.changed(); sendView(); }
  /** What differs from what is saved, checked against the last version this page knows whole. */
  function diff(whole) {
    var out = {}, all = "", canvasNow = canvasText(), now = Object.assign({}, cur);
    Object.keys(now).forEach(function (p) { all += now[p]; if (now[p] !== saved.files[p]) out[p] = now[p]; });
    Object.keys(saved.files).forEach(function (p) { if (now[p] == null) out[p] = null; }); // a deleted artboard: its file goes
    if (canvasNow !== saved.canvas) out["canvas.json"] = canvasNow;
    var up = Object.keys(uploads).filter(function (p) { return all.indexOf(p) >= 0; });
    up.forEach(function (p) { out[p] = uploads[p]; });
    Object.keys(droppedUploads).forEach(function (u) {
      var used = uploadUsed(u);
      if (!used && droppedUploads[u] === "live") out[u] = null;
      else if (used && droppedUploads[u] === "gone") out[u] = C.files[u];
    });
    return { files: out, base: whole, landed: function () {
      Object.keys(out).forEach(function (p) {
        if (now[p] != null) saved.files[p] = now[p];
        else if (out[p] === null) delete saved.files[p];
        if (droppedUploads[p]) droppedUploads[p] = out[p] === null ? "gone" : "live";
      });
      saved.canvas = canvasNow;
      up.forEach(function (p) { delete uploads[p]; });
    } };
  }
  function status(kind) {
    statusText.data = kind === "saving" ? T.saving : kind === "saved" ? T.saved : kind === "failed" || kind === "stopped" ? T.notSaved : "";
    saveBtn.hidden = kind !== "failed"; // stopped (changed meanwhile): the newer version loads, no Save to press
    if (kind === "saved") setTimeout(function () { if (statusText.data === T.saved) statusText.data = ""; }, 2000);
    sendView();
  }

  // ------------------------------------------------------------------ keys (the page's and the artboards')
  // "Single-key shortcuts" off in the host: the bridge keeps the canvas's own from it, not those an artboard hands on.
  var singleKeys = true;
  if (window.hermes && window.hermes.on) window.hermes.on("single-keys", function (d) { singleKeys = !(d && d.on === false); });
  function key(e) {
    var k = e.key, mod = e.ctrl || e.meta;
    if (k === " ") { if (!focus) setSpace(!e.up); return; }
    if ((k === "z" || k === "Z") && !mod && !e.shift) { if (!focus) setZoomHold(!e.up); return; }
    if (e.up) return;
    if (mod && (k === "s" || k === "S")) { save(); return; }
    if (mod && k === "'") { askAbout(); return; }
    if (focus) { if (k === "Escape") closeFocus(); return; }
    if (mod && (k === "f" || k === "F")) { finder.open(false); return; }
    if (mod && (k === "h" || k === "H")) { finder.open(true); return; }
    if (mod && k === "\\") { bar.hidden = app.classList.toggle("is-bare"); return; }
    if (mod && (k === "z" || k === "Z")) { if (e.shift) redo(); else undo(); return; }
    if (mod && (k === "y" || k === "Y")) { redo(); return; }
    if (mod && (k === "=" || k === "+")) { zoomTo(z * 1.25); return; }
    if (mod && k === "-") { zoomTo(z / 1.25); return; }
    if ((mod && k === "0") || (e.shift && !mod && e.code === "Digit0")) { zoomTo(1); return; }
    if (!mod && !e.alt && (k === "PageDown" || k === "PageUp" || k === "n" || k === "N")) { stepBoard(k === "PageUp" || (e.shift && k !== "PageDown") ? -1 : 1); return; }
    if (e.shift && (k === "!" || e.code === "Digit1")) { fitAll(); return; }
    if (e.shift && (k === "@" || k === "\"" || e.code === "Digit2")) { zoomSel(); return; }
    if (e.shift && !mod && (k === "G" || k === "g")) { toggleGuides(); return; }
    if (editable && !mod && !e.alt && toolKey(k, e.shift)) return;
    if (k === "Escape" && tool !== "select") { setTool("select"); return; }
    if (k === "Escape") {
      var playing = Object.keys(boards).filter(function (p) { return boards[p].playing; });
      if (sel.path) { var n = nodeOf(sel.path, sel.tids[0]), up = n && ancestors(n).slice(-2)[0]; if (up && up !== n) select(sel.path, [up.__dcTid]); else select(null, []); }
      else if (selBoard) selectBoard(null);
      else playing.forEach(function (p) { setPlay(boards[p], false); });
      return;
    }
    if ((k === "Delete" || k === "Backspace") && sel.path) { removeSel(); return; }
    var several = !sel.path && selectedBoards().length > 1; // moved and deleted together; the other commands are one artboard's
    if ((k === "Delete" || k === "Backspace") && selBoard && boards[selBoard]) { // asked first when others show it
      if (several) { checkpoint(); selectedBoards().forEach(function (p) { deleteBoard(p, true); }); }
      else if (importersOf(selBoard).length) confirmDeleteBoard(boards[selBoard].strip, selBoard); else deleteBoard(selBoard);
      return;
    }
    var lower = String(k).toLowerCase(), onBoard = selBoard && !sel.path;
    if (several && (/^[\[\]]$/.test(k) || k === "F2" || (mod && /^[cdl]$/.test(lower)))) return;
    if (mod && !e.alt && textKey(e)) return;
    if (mod && e.alt && lower === "c" && (sel.path || onBoard)) { copyLook(onBoard ? rootOf(selBoard) : nodeOf(sel.path, sel.tids[0])); return; }
    if (mod && e.alt && lower === "v" && sel.path) { pasteLook(); return; }
    if (mod && e.shift && lower === "c" && (sel.path || selBoard)) { copyAs("png", sel.path || selBoard); return; }
    if (mod && e.shift && lower === "r" && sel.path) { pasteReplace(); return; }
    if (mod && lower === "l" && sel.path) { toggleLock(); return; }
    if (mod && lower === "l" && onBoard) { lockBoard(selBoard); return; }
    if (mod && lower === "d" && onBoard) { duplicateBoard(selBoard); return; }
    if (mod && lower === "c" && onBoard) { copiedBoard = selBoard; return; }
    if (mod && lower === "v" && !sel.path && files[copiedBoard] && !canPaste(selBoard)) { pasteBoard(); return; }
    if (!mod && e.shift && !e.alt && sel.path && (lower === "h" || lower === "v")) { flipSel(lower === "h" ? "x" : "y"); return; }
    if (!mod && e.shift && !e.alt && sel.path && lower === "x") { swapFillSel(); return; }
    if (!mod && e.shift && !e.alt && sel.path && lower === "a") { wrapSel("flex"); return; }
    if (!mod && !e.alt && !e.shift && sel.path && lower === "k") { scaleSel(selAnchor()); return; }
    if ((k === "]" || k === "[") && onBoard) { orderBoard(selBoard, k === "]"); return; }
    if (mod && (k === "d" || k === "D") && sel.path) { dupSel(); return; }
    if (mod && (k === "c" || k === "C") && sel.path) { copySel(); return; }
    if (mod && (k === "x" || k === "X") && sel.path) { cutSel(); return; }
    if (mod && (k === "v" || k === "V")) { pasteClipboard(); return; }
    if (k === "F2" && selBoard && !sel.path) { renameBoard(selBoard); return; }
    if (mod && (k === "g" || k === "G") && sel.path) { if (e.shift) ungroupSel(); else groupSel(); return; }
    if (/^Arrow/.test(k) && !mod && (sel.path || selBoard)) { nudge(k, e.shift ? 10 : 1); return; }
    if (mod && (k === "a" || k === "A") && editable) { selectAll(); return; }
    if (k === "Tab" && sel.path && sel.tids.length) { selectSibling(e.shift ? -1 : 1); return; }
    if ((k === "]" || k === "[") && sel.path) { // Ctrl+Alt: AltGr, how some keyboards type a bracket
      if (mod && !e.alt) reorderSel(k === "]" ? 1 : -1); else orderSel(k === "]"); return; }
    if (mod && k === "Enter") { play(); return; }
    if (k === "Enter" && sel.path && sel.tids.length === 1) { boards[sel.path].frame.send({ t: "edit", tid: sel.tids[0] }); return; }
  }
  /** A tool's key (V H T A S P R O L; with Shift: L arrow, T table, S frame), from the canvas or an artboard. */
  function toolKey(k, shift) {
    var t = { v: "select", h: "hand", t: "text", a: "board", s: "sticky", p: "pen", r: "rect", o: "oval", l: "line" }[String(k).toLowerCase()];
    if (shift) t = { line: "arrow", text: "table", sticky: "section" }[t];
    if (!t) return false;
    if (SHAPE_ICON[t] != null) setShape(t); else setTool(t);
    return true;
  }
  /** An arrow key: the selected artboard, or placed elements, step by px; one in a flow goes before or after its
   *  neighbour (left and up: before). */
  function nudge(k, px) {
    var dx = k === "ArrowLeft" ? -px : k === "ArrowRight" ? px : 0, dy = k === "ArrowUp" ? -px : k === "ArrowDown" ? px : 0;
    if (!sel.path) {
      var moved = movableBoards();
      if (!moved.length) { boardLocked(selBoard); return; }
      checkpoint();
      moved.forEach(function (p) { var g = geo(p), en = ensureEntry(p); en.x = R(g.x + dx); en.y = R(g.y + dy); });
      layoutAll(); drawSel(); changed();
      return;
    }
    var places = sel.tids.map(placeOf);
    if (places.every(function (pl) { return pl && pl.abs; })) {
      var by = keptOnBoard(sel.tids, dx, dy);
      if (by.dx || by.dy) moveEls(sel.path, sel.tids, by.dx, by.dy, false);
      return;
    }
    if (sel.tids.length === 1) reorderSel(dx + dy > 0 ? 1 : -1);
  }
  /** Ctrl+A: the selection's siblings (all of them), the artboard's top-level elements, or with nothing selected the page's artboards. */
  function selectAll() {
    var p = sel.path || selBoard, n = sel.path ? nodeOf(p, sel.tids[0]) : null;
    if (!p || alsoBoards.length && !n) { selectAllBoards(); return; }
    var par = n ? n.parentNode : rootOf(p);
    if (!par || par.nodeType !== 1) return;
    var tids = Array.prototype.filter.call(par.children, function (c) { return typeof c.__dcTid === "number"; }).map(function (c) { return c.__dcTid; });
    if (tids.length) select(p, tids);
  }
  /** The artboard's top element (its box). */
  function rootOf(p) { var f = files[p]; return f ? Array.prototype.filter.call(f.tpl.children, function (c) { return !/^(helmet|style|script|link)$/.test(c.localName); })[0] || null : null; }
  /** Tab, Shift+Tab: the next or the previous sibling element (round). */
  function selectSibling(dir) {
    var n = nodeOf(sel.path, sel.tids[sel.tids.length - 1]), par = n && n.parentNode;
    if (!par || par.nodeType !== 1) return;
    var sibs = Array.prototype.filter.call(par.children, function (c) { return typeof c.__dcTid === "number"; });
    var i = sibs.indexOf(n);
    if (sibs.length) select(sel.path, [sibs[(i + dir + sibs.length) % sibs.length].__dcTid]);
  }
  /** N, PgDn: the next artboard in reading order (Shift+N, PgUp: the previous), selected and in view. */
  function stepBoard(d) {
    var list = pagePaths(), order = LOGIC.readingOrder(list.map(geo)).map(function (i) { return list[i]; });
    if (!order.length) return;
    var at = order.indexOf(selBoard || sel.path), next = order[at < 0 ? (d > 0 ? 0 : order.length - 1) : (at + d + order.length) % order.length];
    selectBoard(next); fitRect(geo(next), 1);
  }
  function zoomSel() {
    var p = sel.path || selBoard;
    if (!p) return fitAll();
    var g = geo(p);
    if (sel.path && sel.tids.length) {
      var rs = [];
      sel.tids.forEach(function (t) { ((sel.info[t] || {}).rects || []).forEach(function (r) { rs.push({ x: g.x + r.x, y: g.y + r.y, w: r.w, h: r.h }); }); });
      var u = bounds(rs); if (u) return fitRect(u, 4);
    }
    fitRect(g, 4);
  }
  // The host's Undo / Redo (hermes.chrome edit) comes as its key press where the focus is, a field too (whose own
  // keydown stops it): the canvas's, taken before it gets there.
  document.addEventListener("keydown", function (e) {
    if (e.isTrusted || !(e.ctrlKey || e.metaKey) || !/^[zyZY]$/.test(e.key)) return;
    e.preventDefault(); e.stopPropagation();
    key({ key: e.key, code: e.code, ctrl: e.ctrlKey, meta: e.metaKey, shift: e.shiftKey, alt: e.altKey });
  }, true);
  document.addEventListener("keydown", function (e) {
    var mod = e.ctrlKey || e.metaKey;
    if (/input|textarea|select/i.test(e.target.tagName) || e.target.isContentEditable) return;
    if (e.key.length === 1 && e.getModifierState("AltGraph")) return; // a character, though Windows says Ctrl and Alt are held
    if (e.key === "Enter" && !mod && e.target.closest && e.target.closest("button")) return; // presses it, never the selection's text edit
    // Tab on a button or another control goes on to the next one; on the canvas it selects the next element (key)
    if (e.key === "Tab" && [document, document.documentElement, document.body, viewEl].indexOf(e.target) < 0) return;
    // words selected in the page (the Code tab's) copy as words
    if (mod && /^[cxvCXV]$/.test(e.key) && !getSelection().isCollapsed) return;
    var onSel = sel.path || selBoard, ownKey = (/^Arrow/.test(e.key) && onSel) || (e.key === "Tab" && sel.path) || (mod && /^[aA]$/.test(e.key) && editable) ||
      (!mod && !e.altKey && /^k$/i.test(e.key)); // its letter would land in the Scale field it opens
    if (e.key === " " || ownKey || (mod && /^[zysdgcxvfhlrbiuZYSDGCXVFHLRBIU=+0\\-]$/.test(e.key)) || ((e.key === "Delete" || e.key === "Backspace") && onSel)) e.preventDefault();
    key({ key: e.key, code: e.code, ctrl: e.ctrlKey, meta: e.metaKey, shift: e.shiftKey, alt: e.altKey });
  });
  // The menu key or Shift+F10 with the focus on the page itself (or the selection's toolbar): the selection's menu.
  document.addEventListener("contextmenu", function (e) {
    if (e.defaultPrevented || focus || !sel.path || (e.target !== document.body && e.target !== document.documentElement && !tools.contains(e.target))) return;
    e.preventDefault();
    elementMenu(selAnchor());
  });
  // What the canvas handles, for the host's Edit menu and its keyboard shortcuts list.
  var SHORTCUTS = [["Ctrl+Z", T.undo], ["Ctrl+Shift+Z", T.redo], ["Ctrl+S", T.save], ["Ctrl+C", T.copyEl], ["Ctrl+X", T.cut], ["Ctrl+V", T.paste],
    ["Ctrl+D", T.dupEl], ["Delete", T.del], ["Ctrl+G", T.group], ["Ctrl+Shift+G", T.ungroup], ["]", T.toLast], ["[", T.toFirst], ["Ctrl+]", T.forward], ["Ctrl+[", T.backward],
    ["Enter", T.editText], ["Ctrl+B", T.bold], ["Ctrl+I", T.italic], ["Ctrl+U", T.underline], ["Ctrl+Shift+X", T.strike], ["Ctrl+Shift+U", T.link],
    ["Ctrl+Shift+8", T.bullets], ["Ctrl+Shift+7", T.numbers], ["Ctrl+Shift+.", T.bigger], ["Ctrl+Shift+,", T.smaller], ["Esc", T.selectParent], ["F2", T.rename], ["Shift+F10", T.openMenu], ["Ctrl+=", T.zoomIn], ["Ctrl+-", T.zoomOut],
    ["Ctrl+0", T.zoom100], ["Shift+1", T.fit], ["Shift+2", T.sel], ["Shift+G", T.guides], ["Space", T.panKey], ["Ctrl+Enter", T.play], ["C", T.comment],
    ["V", T.tSelect], ["H", T.tHand], ["T", T.tText], ["A", T.tBoard], ["S", T.tSticky], ["P", T.tPen], ["R", T.rect], ["O", T.oval], ["L", T.line], ["Shift+L", T.arrow], ["Shift+T", T.table], ["Shift+S", T.section],
    ["Arrows", T.nudge], ["Ctrl+A", T.selectAll], ["Tab", T.nextEl], ["Ctrl+F", T.find], ["Ctrl+H", T.findReplace], ["Ctrl+L", T.lockEl],
    ["Ctrl+Shift+R", T.pasteReplace], ["Ctrl+Alt+C", T.copyProps], ["Ctrl+Alt+V", T.pasteProps], ["Ctrl+Shift+C", T.copyAs + " PNG"],
    ["Shift+A", T.wrapIn + " " + T.flex], ["K", T.scaleEl], ["Shift+H", T.flipH], ["Shift+V", T.flipV], ["Shift+X", T.swapFill],
    ["Shift+0", T.zoom100], ["N", T.nextBoard], ["Z", T.zoomTool], ["Ctrl+\\", T.togglePanels], ["Ctrl+'", T.ask]];
  if (editable && window.hermes && window.hermes.chrome) {
    window.hermes.chrome({ edit: ["undo", "redo", "find"], shortcuts: SHORTCUTS.map(function (s) { return { keys: s[0], label: s[1].replace(/ \([^)]*\)$/, "") }; }) })
      .catch(function () {});
  }
  document.addEventListener("keyup", function (e) { if (e.key === " " || e.key === "z" || e.key === "Z") key({ key: e.key, up: true }); });
  window.addEventListener("blur", function () { setSpace(false); setZoomHold(false); });
  // A click anywhere in the page ends typing in an artboard; one on the canvas, or outside a popover, any typing: the
  // canvas takes its presses itself (no focus moves), and a popover pressed outside is gone before its field is left.
  document.addEventListener("pointerdown", function (e) {
    var typedIn = document.activeElement;
    if (typedIn && !typedIn.contains(e.target) && (typedIn.isContentEditable || typedIn.matches("input, textarea")) && (viewEl.contains(e.target) || typedIn.closest(".dc-pop"))) typedIn.blur();
    if (editing) commitAll();
  }, true);

  // ------------------------------------------------------------------ exports
  var libs = {};
  function lib(name, global) {
    if (window[global]) return Promise.resolve(window[global]);
    if (!window.hermes || !window.hermes.vendor) return Promise.reject(new Error(T.noLib));
    return (libs[name] = libs[name] || window.hermes.vendor(name).then(function (src) {
      (0, eval)(src + "\n//# sourceURL=vendor/" + name);
      if (!window[global]) throw new Error(T.noLib);
      return window[global];
    }).catch(function (error) { delete libs[name]; throw error; })); // a failed load is asked for again the next time
  }
  function busy(on) {
    var b = document.querySelector(".dc-busy");
    if (on && !b) document.body.appendChild(h("div", { "class": "dc-busy", text: T.building }));
    if (!on && b) b.remove();
  }
  /** The artboard an export means: the selected one, the one open full window, else the one nearest the middle. */
  function currentBoard() {
    if (focus) return focus.path;
    if (sel.path || selBoard) return sel.path || selBoard;
    var v = vrect(), cx = v.width / 2, cy = v.height / 2, best = null, bd = Infinity;
    pagePaths().filter(function (p) { return files[p]; }).forEach(function (p) {
      var g = geo(p), x = tx + (g.x + g.w / 2) * z, y = ty + (g.y + g.h / 2) * z, d = (x - cx) * (x - cx) + (y - cy) * (y - cy);
      if (d < bd) { bd = d; best = p; }
    });
    return best;
  }
  var exportHost = h("div", { "class": "dc-export-host", "aria-hidden": "true" });
  document.body.appendChild(exportHost);
  /** An artboard as a picture: rendered fresh in a hidden frame at its size. */
  function picture(p, opts) {
    var g = geo(p), box = h("div", { style: "width:" + g.w + "px;height:" + g.h + "px" });
    exportHost.appendChild(box);
    var f = new Frame({ path: p, mode: "export", wheel: "none", parent: box });
    var stop = function () { f.dispose(); box.remove(); };
    f.iframe.getBoundingClientRect();
    return Promise.race([f.whenReady(), new Promise(function (r) { setTimeout(r, 20000); })]).then(function () { f.iframe.getBoundingClientRect(); return f.request(Object.assign({ t: "raster", w: g.w, h: g.h }, opts)); })
      .then(function (r) { stop(); return r; }, function (e) { stop(); throw e; });
  }
  function bitmap(blob) {
    return new Promise(function (resolve, reject) {
      var u = URL.createObjectURL(blob), img = new Image();
      img.onload = function () { resolve(img); setTimeout(function () { URL.revokeObjectURL(u); }, 1000); };
      img.onerror = function () { reject(new Error("picture failed")); };
      img.src = u;
    });
  }
  function baseName() { return kit.slug(canvas.title || C.title || "design"); }
  async function exportPng() {
    var p = currentBoard();
    if (!p) return kit.toast(T.noBoard);
    busy(true);
    try {
      var r = await picture(p, { scale: 2 });
      kit.download(baseName() + "-" + kit.slug(stem(p).replace(/\//g, "-")) + ".png", r.blob, "image/png");
    } catch (e) { kit.toast(String(e && e.message || e), 0, "error"); } finally { busy(false); }
  }
  var PAPER = { letter: [816, 1056], a4: [794, 1123] };
  async function addBoardPages(P, pdf, layer, p) {
    var e = entry(p) || {}, g = geo(p);
    if (e.print === "flow") {
      var paper = PAPER[e.paper] || PAPER.letter, pw = paper[0], ph = paper[1], pad = 53;
      var r = await picture(p, { scale: 1.5, full: true, paper: { pageH: ph, pad: pad }, type: "image/jpeg" });
      var img = await bitmap(r.blob), k = r.scale, starts = [0].concat(r.cuts), ends = r.cuts.concat([r.h]);
      for (var i = 0; i < starts.length && i < 100; i++) {
        var s = starts[i], en = ends[i], off = i ? pad : 0, c = document.createElement("canvas");
        c.width = R(pw * k); c.height = R(ph * k);
        var cx = c.getContext("2d");
        cx.fillStyle = r.bg; cx.fillRect(0, 0, c.width, c.height);
        cx.drawImage(img, 0, R(s * k), Math.min(img.width, R(pw * k)), R((en - s) * k), 0, R(off * k), Math.min(img.width, R(pw * k)), R((en - s) * k));
        var jpg = await pdf.embedJpg(c.toDataURL("image/jpeg", 0.9));
        var page2 = pdf.addPage([pw * 0.75, ph * 0.75]);
        page2.drawImage(jpg, { x: 0, y: 0, width: pw * 0.75, height: ph * 0.75 });
        layer.add(page2, r.lines.filter(function (l) { var m = l.y + l.h / 2; return m >= s && m < en; })
          .map(function (l) { return Object.assign({}, l, { y: l.y - s + off }); }), 0.75);
      }
      return;
    }
    var rr = await picture(p, { scale: Math.min(1.5, 4000 / Math.max(g.w, g.h)), type: "image/jpeg" });
    var jp = await pdf.embedJpg(await blobUrl(rr.blob));
    var pg = pdf.addPage([g.w * 0.75, g.h * 0.75]);
    pg.drawImage(jp, { x: 0, y: 0, width: g.w * 0.75, height: g.h * 0.75 });
    layer.add(pg, rr.lines.filter(function (l) { return l.y < g.h && l.y + l.h > 0; }), 0.75);
  }
  function blobUrl(b) { return new Promise(function (r) { var fr = new FileReader(); fr.onload = function () { r(fr.result); }; fr.readAsDataURL(b); }); }
  async function exportPdf(all) {
    var list = all ? paths.filter(function (p) { return files[p]; }) : [currentBoard()].filter(Boolean); // all: every page's
    if (!list.length) return kit.toast(T.noBoard);
    busy(true);
    try {
      var P = await lib("pdf-lib.min.js", "PDFLib");
      var pdf = await P.PDFDocument.create();
      pdf.setTitle(canvas.title || C.title || "Design"); pdf.setCreator("Hermes Artifacts");
      var layer = kit.pdfText(P, pdf);
      for (var i = 0; i < list.length; i++) await addBoardPages(P, pdf, layer, list[i]);
      layer.finish();
      var bytes = await pdf.save();
      kit.download(baseName() + (all ? "" : "-" + kit.slug(stem(list[0]).replace(/\//g, "-"))) + ".pdf", new Blob([bytes], { type: "application/pdf" }), "application/pdf");
    } catch (e) { kit.toast(String(e && e.message || e), 0, "error"); } finally { busy(false); }
  }
  /** A standalone page: the artboard and the runtime, working (links to the other artboards too). */
  function exportHtml() {
    var p = currentBoard();
    if (!p) return kit.toast(T.noBoard);
    var urls = {};
    Object.keys(cur).forEach(function (f) { Object.assign(urls, urlsFor(f)); });
    var props = {};
    Object.keys(cur).forEach(function (f) { props[f] = propsOf(f); });
    var data = { file: p, sources: cur, urls: urls, css: cssFiles, props: props, ds: ds.css, theme: ds.theme, scripts: ds.scripts };
    var head = files[p].head;
    var doc = '<!doctype html>\n<html lang="' + kit.esc(head.lang || "en") + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      "<title>" + kit.esc(head.title || titleOf(p)) + "</title></head><body>" +
      '<script type="application/json" id="dc-standalone">' + JSON.stringify(data).replace(/</g, "\\u003c") + "</" + "script>" +
      "<script>" + SRC.kit + "</" + "script><script>" + SRC.dc + "</" + "script><script>" + SRC.frame + "</" + "script></body></html>";
    kit.download(kit.slug(stem(p).replace(/\//g, "-")) + ".html", doc, "text/html");
  }
  function fileBytes(value) {
    if (typeof value === "string" && value.slice(0, 5) === "data:") {
      var binary = atob(value.slice(value.indexOf(",") + 1)), bytes = new Uint8Array(binary.length);
      for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      return bytes;
    }
    return new TextEncoder().encode(String(value == null ? "" : value));
  }
  /** The design's files as they are in the page now (its edits, a deleted artboard and its pictures left out). */
  async function exportZip() {
    busy(true);
    try {
      var fflate = await lib("fflate.umd.js", "fflate"), all = {};
      Object.keys(C.files).forEach(function (p) {
        var deletedBoard = okPath(p) && !/^ds\//.test(p) && cur[p] == null;
        if (!deletedBoard && !(/^uploads\//.test(p) && !uploadUsed(p))) all[p] = fileBytes(C.files[p]); // a picture nothing shows stays out
      });
      Object.keys(cur).forEach(function (p) { all[p] = fileBytes(cur[p]); });
      all["canvas.json"] = fileBytes(canvasText());
      kit.download(baseName() + ".zip", new Blob([fflate.zipSync(all, { level: 6 })], { type: "application/zip" }), "application/zip");
    } catch (e) { kit.toast(String(e && e.message || e), 0, "error"); } finally { busy(false); }
  }

  // ------------------------------------------------------------------ chrome
  // One text node, written in place: a node removed anywhere in the page ends Chrome's typing run, and Ctrl+Z then
  // takes back only the letters typed since the save.
  var statusText = document.createTextNode(""), statusEl = h("span", { "class": "dc-status", "aria-live": "polite" }, [statusText]);
  var saveBtn = kit.labelled(kit.button(T.save, "", save, T.save), T.save);
  saveBtn.classList.add("dc-save"); saveBtn.hidden = true;
  var exportList = [{ id: "png", label: T.png, run: exportPng }, { id: "pdf", label: T.pdf, run: function () { exportPdf(false); } },
    { id: "pdf-all", label: T.pdfAll, run: function () { exportPdf(true); } }, { id: "html", label: T.html, run: exportHtml }, { id: "zip", label: T.zip, run: exportZip }];
  // The canvas's chrome: one flat row over it (the page at its left; Play, Properties and Comment at its right), and
  // the drawing tools with Ask Hermes in a row at its foot. Exports, the zoom and the hand-off are in the host's title menu.
  function cbtn(html, title, fn, cls) {
    var b = h("button", { type: "button", "class": "kit-btn" + (cls ? " " + cls : ""), title: title, "aria-label": title, html: html });
    b.addEventListener("click", fn);
    return b;
  }
  function closeMenus() { var m = document.querySelector(".kit-menu"); if (m) m.close(); }

  // the row: the page shown
  var pagesLabel = h("span");
  // The pages' menu: each page, then what the shown one can do (rename, move, delete) and New page.
  var pagesBtn = cbtn(kit.icon("caretDown"), T.pages, function () {
    var shown = pages.filter(function (x) { return x.id === page; })[0], at = pages.indexOf(shown);
    kit.menu(pagesBtn, (pages.length ? pages : [{ id: null, name: T.page1 }]).map(function (pg) {
      return { on: pg.id === page || (!pg.id && !pages.length), label: String(pg.name || pg.id).slice(0, 40), onClick: function () { if (pg.id) { setPage(pg.id); fitAll(); } } };
    }).concat(editable ? [{ sep: true }, { label: T.renamePage + "…", onClick: renamePage },
      { label: T.moveUp, disabled: at <= 0, onClick: function () { movePage(-1); } }, { label: T.moveDown, disabled: at < 0 || at >= pages.length - 1, onClick: function () { movePage(1); } },
      { label: T.deletePage + "…", disabled: pages.length < 2, onClick: confirmDeletePage }, { sep: true },
      { label: T.newPage, disabled: pages.length >= MAX_PAGES, onClick: newPage }] : []));
    focusMenu();
  }, "dc-page");
  pagesBtn.insertBefore(pagesLabel, pagesBtn.lastChild);
  function drawPages() {
    if (trying) return;
    var pg = pages.filter(function (x) { return x.id === page; })[0];
    pagesLabel.textContent = pg ? String(pg.name || pg.id).slice(0, 40) : T.page1;
  }
  /** A new page at the end (its id), in the step the caller made; the canvas had none: what is on it becomes page 1
   *  (entries no page can be, without an id, are left out). */
  function addPage() {
    if (pages.length >= MAX_PAGES) return null;
    ensurePages();
    var n = canvas.pages.length + 1, id;
    do { id = "page-" + n++; } while (canvas.pages.some(function (x) { return x.id === id; }));
    canvas.pages.push({ id: id, name: T.pageN + " " + (canvas.pages.length + 1) });
    pages = canvas.pages;
    return id;
  }
  function ensurePages() {
    canvas.pages = pages.length ? pages.slice() : [{ id: "page-1", name: T.page1 }];
    pages = canvas.pages;
    if (!page) page = pages[0].id;
  }
  function newPage() {
    commitAll(); checkpoint();
    var id = addPage();
    if (id) { changed(); setPage(id); }
  }
  /** The shown page's name, typed in a box by the pages' button (Enter or a click elsewhere keeps it, Esc leaves it). */
  function renamePage() {
    var shown = pages.filter(function (x) { return x.id === page; })[0];
    var inp = h("input", { type: "text", value: shown ? String(shown.name || shown.id) : T.page1, "aria-label": T.renamePage, spellcheck: "false" });
    function keep() {
      var name = inp.value.replace(/\s+/g, " ").trim();
      if (!name || (shown && name === shown.name)) return;
      checkpoint(); ensurePages();
      pages.filter(function (x) { return x.id === page; })[0].name = name;
      changed(); drawPages();
    }
    givesValue(inp, function () { if (inp.isConnected) keep(); }); // not as Esc takes it away
    inp.addEventListener("keydown", function (e) { e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); keep(); closePop(true); } if (e.key === "Escape") { e.preventDefault(); closePop(true); } });
    if (popover(pagesBtn, T.renamePage, [h("div", { "class": "dc-field" }, [inp])])) { inp.focus(); inp.select(); }
  }
  function movePage(d) {
    var at = pages.map(function (x) { return x.id; }).indexOf(page);
    if (at < 0 || !pages[at + d]) return;
    checkpoint();
    // what names no page is the first page's: it keeps its page when another one comes first
    var first = pages[0].id;
    paths.forEach(function (p) { if (pageOf(entry(p) || auto[p]) === first) ensureEntry(p).page = first; });
    Object.keys(canvas.notes).forEach(function (k) { var n = canvas.notes[k]; if (n && typeof n === "object" && pageOf(n) === first) n.page = first; });
    canvas.pages = pages.slice();
    canvas.pages.splice(at + d, 0, canvas.pages.splice(at, 1)[0]);
    pages = canvas.pages;
    changed(); drawPages();
  }
  function confirmDeletePage() {
    var shown = pages.filter(function (x) { return x.id === page; })[0];
    if (!shown || pages.length < 2) return;
    kit.menu(pagesBtn, [{ hint: T.delPageSure(String(shown.name || shown.id)) }, { label: T.cancel, onClick: function () {} }, { label: T.deletePage, onClick: deletePage }],
      function () { pagesBtn.focus(); });
    focusMenu();
  }
  /** The shown page with its artboards (their files) and notes, in one undo step. */
  function deletePage() {
    var id = page;
    commitAll(); checkpoint();
    pagePaths().forEach(function (p) { deleteBoard(p, true); });
    Object.keys(canvas.notes).forEach(function (k) { if (pageOf(canvas.notes[k]) === id) delete canvas.notes[k]; });
    canvas.pages = pages.filter(function (x) { return x.id !== id; });
    pages = canvas.pages;
    changed(); setPage(pages[0].id); fitAll();
  }
  /** Hand off to a coding agent: the prompt that has it build this design, with the user's own words added. */
  function handoff() {
    var prompt = T.handoffPrompt(canvas.title || C.title || "Design");
    var extra = h("textarea", { rows: "3", "aria-label": T.extra, placeholder: T.extra, spellcheck: "true" });
    extra.addEventListener("keydown", function (e) { if (e.key !== "Escape") e.stopPropagation(); });
    var copy = h("button", { type: "button", "class": "kit-btn dc-wide", text: T.copyPrompt, onclick: function () {
      var words = extra.value.trim();
      kit.copy(prompt + (words ? "\n\n" + words : "")).then(function () { kit.toast(T.copied, 0, "success"); closePop(true); }, function () { kit.toast(T.notCopied, 0, "error"); });
    } });
    if (popover(pagesBtn, T.handoff, [h("div", { "class": "dc-pop-b dc-handoff" }, [h("b", { text: T.handoff.replace(/…$/, "") }), h("p", { "class": "dc-hint", text: T.handoffHint }),
      h("pre", { "class": "dc-code", text: prompt }), extra, copy])])) extra.focus();
  }
  var themeBtn = cbtn(kit.icon("palette"), T.theme, function () {
    kit.menu(themeBtn, [{ label: T.defTheme, on: !ds.theme, onClick: function () { setTheme(null); } }].concat(ds.themes.map(function (t) {
      return { label: t.name, on: ds.theme === t.id, onClick: function () { setTheme(t.id); } };
    })));
  });
  themeBtn.hidden = true;
  /** The artboard Play opens: the selected one, else the page's first. */
  function played() { return sel.path || selBoard || pagePaths()[0]; }
  function play() { var path = played(); if (path) openFocus(path); }
  var playBtn = cbtn(kit.icon("play"), T.play, play);
  var playMore = cbtn(kit.icon("caretDown"), T.playMore, function () {
    var list = pagePaths(), live = list.filter(function (p) { return (entry(p) || {}).is_interactive; }), rest = list.filter(function (p) { return live.indexOf(p) < 0; });
    var item = function (p) { return { label: titleOf(p), keys: p === played() ? "Ctrl+Enter" : null, onClick: function () { openFocus(p); } }; };
    kit.menu(playMore, (live.length ? [{ hint: T.prototypes }].concat(live.map(item)) : []).concat(rest.length ? [{ hint: T.statics }].concat(rest.map(item)) : []));
  }, "dc-caretonly");
  [playBtn, playMore].forEach(function (b) { b.setAttribute("data-comment-use", ""); }); // they and their menu act while a comment is picked, as a strip's Play (V6u)
  var panelBtn = cbtn(kit.icon("sliders"), T.panel, function () {
    if (focus) { togglePlayTweaks(); return; }
    var open = panelEl.hidden;
    if (narrow()) sheetAsked = open; else panelHidden = !open;
    renderPanel(); drawTools();
  });
  // The view's commands, in the host's title menu under View. A state of theirs that changed is told once the canvas rests.
  function viewItems() {
    return [{ id: "zoom-in", icon: "zoomIn", label: T.zoomIn, keys: "Ctrl+=", onClick: function () { zoomTo(z * 1.25); } },
      { id: "zoom-out", icon: "zoomOut", label: T.zoomOut, keys: "Ctrl+-", onClick: function () { zoomTo(z / 1.25); } },
      { id: "zoom-now", label: T.zoom + ": " + R(z * 100) + "%", disabled: true },
      { id: "fit", icon: "fit", label: T.fit, keys: "Shift+1", onClick: fitAll },
      { id: "selection", label: T.sel, keys: "Shift+2", disabled: !sel.path && !selBoard, onClick: zoomSel },
      { id: "guides", label: T.guides, keys: "Shift+G", on: guidesShown, disabled: !hasGuides(), onClick: toggleGuides }]
      .concat([0.25, 0.5, 0.75, 1, 1.5, 2].map(function (v) { return { id: "zoom-" + v * 100, label: v * 100 + "%", keys: v === 1 ? "Shift+0" : null, on: Math.abs(z - v) < 0.001, onClick: function () { zoomTo(v); } }; }))
      .concat([{ id: "handoff", icon: "code", label: T.handoff, onClick: handoff }]); // a row of its own in the host's title menu
  }
  var viewSaid = "", viewCommandsTimer = null;
  function sayViewCommands() {
    var commands = viewItems().map(function (x) { return { id: x.id, label: x.label, keys: x.keys, on: !!x.on, disabled: !!x.disabled }; }), said = JSON.stringify(commands);
    if (said === viewSaid) return;
    viewSaid = said;
    window.hermes.chrome({ view: commands }).catch(function () {});
  }
  function sayViewCommandsSoon() {
    if (!window.hermes || !window.hermes.chrome) return;
    clearTimeout(viewCommandsTimer);
    viewCommandsTimer = setTimeout(sayViewCommands, 300);
  }
  if (window.hermes && window.hermes.on) window.hermes.on("view-command", function (d) {
    var asked = viewItems().filter(function (x) { return d && x.id === d.id && !x.disabled; })[0];
    if (asked) asked.onClick();
  });
  // The exports go to the host's dialog; without such a host they are in a menu of the row, with the view's commands.
  var EXP_ICON = { png: "image", pdf: "file", "pdf-all": "pages", html: "code", zip: "zip" };
  var exportBtn = cbtn(kit.icon("download"), T.exp, function () {
    kit.menu(exportBtn, exportList.map(function (x) { return { icon: EXP_ICON[x.id], label: x.label, onClick: x.run }; }).concat([{ sep: true }, { label: T.view, items: viewItems() }]));
  });
  exportBtn.hidden = true;
  kit.exports(exportList).then(function (hosted) { exportBtn.hidden = hosted; });
  var commentCtl = kit.commentControl();
  if (commentCtl) commentCtl.firstChild.addEventListener("click", function () { if (this.getAttribute("aria-pressed") !== "true") pickAtOnce(); });
  // what an artboard opened by Play keeps of the row: its Properties (Tweaks there) and Comment go to that view's own row
  var rowEnd = h("span", { "class": "dc-rowend" }, (editable ? [panelBtn] : []).concat(commentCtl ? [h("span", { "class": "dc-rowsep" }), commentCtl] : []));
  bar.append(pagesBtn, h("span", { "class": "dc-gap" }), statusEl, saveBtn, themeBtn, exportBtn, playBtn, playMore, rowEnd);

  // the tools (bottom)
  var tool = "select", toolBtns = {}, shapeKind = "rect";
  function setTool(t) {
    tool = t;
    Object.keys(toolBtns).forEach(function (k) { toolBtns[k].classList.toggle("is-on", k === t || (k === "shape" && SHAPE_ICON[t] != null)); });
    viewEl.classList.toggle("is-hand", t === "hand");
    viewEl.classList.toggle("is-draw", t !== "select" && t !== "hand");
    penBar.hidden = t !== "pen";
  }
  function tbtn2(key, icon, title) { return (toolBtns[key] = cbtn(kit.icon(icon), title, function () { closeFocus(); setTool(key === "shape" ? shapeKind : key); })); }
  var SHAPE_ICON = { rect: "shape", oval: "oval", line: "lineD", arrow: "arrowUR", table: "table", section: "slide" };
  function setShape(kind) { shapeKind = kind; toolBtns.shape.innerHTML = kit.icon(SHAPE_ICON[kind]); setTool(kind); }
  var shapeCaret = cbtn(kit.icon("caretDown"), T.shapes, function () {
    kit.menu(shapeCaret, [["rect", T.rect], ["oval", T.oval], ["line", T.line], ["arrow", T.arrow], ["table", T.table], ["section", T.section]].map(function (x) {
      return { icon: SHAPE_ICON[x[0]], label: x[1], on: shapeKind === x[0], onClick: function () { setShape(x[0]); } };
    }));
  }, "dc-caretonly");
  // The pencil's options (above the tools while it is on): colour, thickness, cap, line style; what the next stroke takes.
  var pen = { color: "default", width: 2, cap: "round", dash: "solid" };
  var penBar = h("div", { "class": "dc-pill dc-pill-pen", "data-comment-keep": "", role: "toolbar", "aria-label": T.penOptions, hidden: true });
  function drawPenBar() {
    var swatch = h("span", { "class": "dc-penswatch", style: "background:" + LOGIC.PEN_COLORS[pen.color] });
    var colorBtn = cbtn("", T.penColor + ": " + T.penColors[pen.color], function () {
      kit.menu(colorBtn, Object.keys(LOGIC.PEN_COLORS).map(function (c) { return { label: T.penColors[c], on: pen.color === c, onClick: function () { pen.color = c; drawPenBar(); } }; }));
    });
    colorBtn.appendChild(swatch);
    var widths = [1, 2, 4, 8].map(function (w) {
      var b = cbtn("", T.penWidth + " " + w + " px", function () { pen.width = w; drawPenBar(); });
      b.setAttribute("aria-pressed", String(pen.width === w));
      b.appendChild(h("span", { "class": "dc-penwidth", style: "height:" + w + "px" }));
      return b;
    });
    var cap = cbtn(kit.icon(pen.cap === "round" ? "capRound" : "capSquare"), pen.cap === "round" ? T.capRound : T.capSquare, function () { pen.cap = pen.cap === "round" ? "square" : "round"; drawPenBar(); });
    var dashes = [["solid", "lineSolid", T.lineSolid], ["dashed", "lineDashed", T.lineDashed], ["dotted", "lineDotted", T.lineDotted]].map(function (d) {
      var b = cbtn(kit.icon(d[1]), d[2], function () { pen.dash = d[0]; drawPenBar(); });
      b.setAttribute("aria-pressed", String(pen.dash === d[0]));
      return b;
    });
    var focused = penBar.contains(document.activeElement) ? Array.prototype.indexOf.call(penBar.querySelectorAll("button"), document.activeElement) : -1;
    penBar.replaceChildren.apply(penBar, [colorBtn].concat(widths, [cap], dashes));
    if (focused >= 0 && penBar.querySelectorAll("button")[focused]) penBar.querySelectorAll("button")[focused].focus(); // the keyboard stays where it was
  }
  drawPenBar();
  var askBtn = cbtn(kit.icon("sparkle") + "<span>" + kit.esc(T.ask) + "</span>", T.ask, askAbout, "dc-ask-btn");
  askBtn.hidden = !(window.hermes && window.hermes.askHere);
  var toolPill = h("div", { "class": "dc-pill dc-pill-b", "data-comment-keep": "", role: "toolbar", "aria-label": T.tools }, [
    tbtn2("select", "cursor", T.tSelect), tbtn2("hand", "hand", T.tHand), h("span", { "class": "dc-rowsep" }), tbtn2("text", "text", T.tText), tbtn2("board", "frame", T.tBoard),
    tbtn2("sticky", "sticky", T.tSticky), tbtn2("pen", "pencil", T.tPen), tbtn2("shape", "shape", T.shapes), shapeCaret, askBtn]);
  viewEl.append(finder.el);
  if (editable) viewEl.append(toolPill, penBar);
  setTool("select");
  // An earlier version opened from Versions: looked at, not edited (a save would land on no version and be lost);
  // the host's bar over it has Back and Restore.
  if (editable && window.hermes && window.hermes.on) window.hermes.on("versions", function (d) {
    if (!editable || !d || typeof d.shown !== "number" || typeof d.latest !== "number" || d.shown === d.latest) return;
    editable = false;
    setTool("select"); select(null, []); selectBoard(null);
    toolPill.remove(); panelBtn.remove(); tools.hidden = true; panelEl.hidden = true; app.classList.remove("is-sheet");
    frames.forEach(function (f) { if (f.mode === "edit") { f.mode = "view"; f.send({ t: "mode", mode: "view", wheel: "forward" }); } });
    statusText.data = T.oldVersion;
    renderNotes(); drawFirstChoice();
  });

  // ------------------------------------------------------------------ making things on the canvas with a tool
  function worldAt(e) { var r = vrect(); return { x: (e.clientX - r.left - tx) / z, y: (e.clientY - r.top - ty) / z }; }
  function noteId() { var id; do { id = "n-" + Math.random().toString(36).slice(2, 8); } while (canvas.notes[id]); return id; }
  function withPage(n) { if (page) n.page = page; return n; }
  function newBoardAt(x, y, w, hh) {
    var n = 1, p;
    do { p = "Board-" + n++ + ".dc.html"; } while (cur[p] != null || files[p]);
    w = R(clamp(w, 40, 8000)); hh = R(clamp(hh, 40, 8000));
    var title = LOGIC.nextTitle(Object.keys(canvas.boards).map(titleOf), T.newBoard); // Artboard 1, 2, …
    var src = '<!doctype html>\n<html lang="' + L + '">\n<head>\n<meta charset="utf-8">\n<title>' + title + '</title>\n<script src="./support.js"></' + 'script>\n</head>\n<body>\n<x-dc>\n<helmet>\n<style>\nbody{margin:0}\n</style>\n</helmet>\n' +
      '<div style="width: ' + w + 'px; height: ' + hh + 'px; box-sizing: border-box; padding: 48px; display: flex; flex-direction: column; gap: 16px; background: #ffffff"></div>\n</x-dc>\n' +
      '<script type="text/x-dc" data-dc-script data-props=\'{"$preview":{"width":' + w + ',"height":' + hh + '}}\'>\nclass Component extends DCLogic {\n  renderVals() { return {}; }\n}\n</' + 'script>\n</body>\n</html>\n';
    checkpoint();
    cur[p] = src; files[p] = DC.parse(src);
    canvas.boards[p] = withPage({ x: R(x), y: R(y), w: w, h: hh, title: title });
    if (canvas.order.indexOf(p) < 0) canvas.order.push(p);
    layoutAll(); changed(); selectBoard(p);
    requestAnimationFrame(placeTools); // its toolbar by it once it is laid out (it was measured before: the canvas's corner)
  }
  // a click (no drag) with a shape tool: this size; text, its own
  var SHAPE_SIZE = { text: [0, 0], rect: [200, 140], oval: [200, 140], table: [360, 120], section: [400, 300], pen: [0, 0] };
  /** The artboard on this page drawn at a canvas point (the topmost). */
  function boardAt(pt) {
    return pagePaths().filter(function (p) {
      var g = geo(p);
      return boards[p] && boards[p].frame && pt.x >= g.x && pt.y >= g.y && pt.x <= g.x + g.w && pt.y <= g.y + g.h;
    }).pop() || null;
  }
  /** A tool's element put last in the artboard's top element, selected (text: being written). Its place counts
   *  from the artboard's corner: shortcut: the top element is taken to start there (it does in every artboard the
   *  canvas or the guide makes); one with a margin would want the frame to measure its box. */
  function insertMade(p, markup, edit) {
    var root = rootOf(p);
    if (!root || !markup || closed(root)) return;
    var holder = root.ownerDocument.createElement("div");
    holder.innerHTML = markup;
    var made = holder.firstElementChild;
    if (!made) return;
    checkpoint();
    root.appendChild(made);
    settle(p, [made]);
    if (edit && typeof made.__dcTid === "number") boards[p].frame.send({ t: "edit", tid: made.__dcTid });
  }
  if (editable) viewEl.addEventListener("pointerdown", function (e) {
    if (e.button !== 0 || tool === "select" || focus || e.target.closest(".dc-pill, .kit-menu")) return;
    if (tool === "hand") { // drag anywhere pans
      e.preventDefault(); e.stopPropagation();
      dragToPan(e);
      return;
    }
    e.preventDefault(); e.stopPropagation();
    commitAll(); select(null, []); selectBoard(null);
    var a = worldAt(e), kind = tool, pts = [[0, 0]], ghost = h("div", { "class": "dc-ghost" });
    notesLayer.appendChild(ghost);
    holdPress(viewEl, e, function (ev) {
      var b = worldAt(ev);
      if (kind === "pen") { pts.push([R(b.x - a.x), R(b.y - a.y)]); ghost.style.cssText = "left:" + b.x + "px;top:" + b.y + "px;width:4px;height:4px"; return; }
      ghost.style.cssText = "left:" + Math.min(a.x, b.x) + "px;top:" + Math.min(a.y, b.y) + "px;width:" + Math.abs(b.x - a.x) + "px;height:" + Math.abs(b.y - a.y) + "px";
    }, function (ev) {
      ghost.remove();
      var b = worldAt(ev), w = Math.abs(b.x - a.x), hh = Math.abs(b.y - a.y), x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), id = noteId(), drawn = w > 6 || hh > 6;
      if (kind === "board") { newBoardAt(drawn ? x : a.x, drawn ? y : a.y, drawn ? w : 880, drawn ? hh : 560); setTool("select"); return; }
      var into = kind !== "sticky" && boardAt(a);
      if (into) { // made inside the artboard under the cursor, as its own content
        var o = geo(into), k = (boards[into].frame.iframe.offsetWidth || o.w) / (o.w || 1);
        var fx = function (v) { return (v - o.x) * k; }, fy = function (v) { return (v - o.y) * k; };
        var box = kind === "line" || kind === "arrow" ? { x: fx(a.x), y: fy(a.y), x2: fx(drawn ? b.x : a.x + 200), y2: fy(drawn ? b.y : a.y) }
          : { x: fx(drawn ? x : a.x), y: fy(drawn ? y : a.y), w: drawn ? w * k : SHAPE_SIZE[kind][0], h: drawn ? hh * k : SHAPE_SIZE[kind][1] };
        var opts = kind === "pen" ? { color: pen.color, width: pen.width, cap: pen.cap, dash: pen.dash, points: pts.map(function (q) { return [fx(a.x + q[0]), fy(a.y + q[1])]; }) }
          : kind === "text" ? { text: T.phTextIn } : null;
        if (kind === "pen" && pts.length < 3) return;
        insertMade(into, LOGIC.toolMarkup(kind, box, opts), kind === "text");
        if (kind !== "pen") setTool("select");
        return;
      }
      var n = null;
      if (kind === "text") n = { x: R(a.x), y: R(a.y), text: T.phText, kind: "title1", size: 40 };
      else if (kind === "sticky") n = { x: R(a.x), y: R(a.y), text: "", w: 240 };
      else if (kind === "rect" || kind === "oval") n = { kind: kind, x: R(drawn ? x : a.x), y: R(drawn ? y : a.y), w: R(drawn ? w : 200), h: R(drawn ? hh : 140) };
      else if (kind === "line" || kind === "arrow") { if (!drawn) { b = { x: a.x + 200, y: a.y }; } n = { kind: kind, x: R(a.x), y: R(a.y), x2: R(b.x), y2: R(b.y) }; }
      else if (kind === "pen" && pts.length > 2) n = { kind: "pen", x: R(a.x), y: R(a.y), points: pts };
      if (!n) return;
      checkpoint();
      canvas.notes[id] = withPage(n);
      renderNotes(); changed(); selectNote(id);
      if (kind !== "pen") setTool("select");
      if (kind === "text" || kind === "sticky") { var el = noteEl(id); if (el) editNote(el, id); }
    });
  }, true);

  // a note is selected by a click; Delete removes it
  var selNote = null;
  function selectNote(id) {
    selNote = id && canvas.notes[id] ? id : null;
    if (selNote && (sel.path || selBoard)) { select(null, []); selectBoard(null); }
    notesLayer.querySelectorAll("[data-note]").forEach(function (el) { el.classList.toggle("is-sel", el.getAttribute("data-note") === selNote); });
  }
  function removeNote() {
    if (!selNote || !canvas.notes[selNote]) return false;
    checkpoint(); delete canvas.notes[selNote]; selNote = null;
    renderNotes(); changed();
    return true;
  }
  if (editable) {
    notesLayer.addEventListener("pointerdown", function (e) { var el = e.target.closest("[data-note]"); if (el && tool === "select") selectNote(el.getAttribute("data-note")); }, true);
    viewEl.addEventListener("pointerdown", function (e) { if (!e.target.closest("[data-note]")) selectNote(null); });
    document.addEventListener("keydown", function (e) {
      if (/input|textarea|select/i.test(e.target.tagName) || e.target.isContentEditable || focus || !editable) return;
      if ((e.key === "Delete" || e.key === "Backspace") && selNote) { e.preventDefault(); removeNote(); return; }
    });
  }

  // An empty page: the first artboard's sizes to pick from (Letter and A4 are the print papers' sizes).
  var FIRST_SIZES = [["desktop", 1440, 900], ["phone", 390, 844], ["square", 1080, 1080], ["letter"].concat(PAPER.letter), ["a4"].concat(PAPER.a4)];
  var firstChoice = h("div", { "class": "dc-first", hidden: true }, [h("div", { "class": "dc-firstbox", role: "region", "aria-label": T.firstBoard },
    [h("b", { text: T.firstBoard }), h("span", { text: T.empty }), h("div", { "class": "dc-firstgrid" }, FIRST_SIZES.map(function (s) {
      var label = T["size_" + s[0]];
      return h("button", { type: "button", "class": "dc-firstitem", "aria-label": label + " " + s[1] + " × " + s[2],
        onclick: function () { newBoardAt(0, 0, s[1], s[2]); fitAll(); } },
        [h("span", { "class": "dc-firstshape", style: "aspect-ratio:" + s[1] + " / " + s[2] }), h("span", { text: label }), h("small", { text: s[1] + " × " + s[2] })]);
    }))])]);
  function drawFirstChoice() {
    var notesHere = Object.keys(canvas.notes).some(function (id) { return canvas.notes[id] && pageOf(canvas.notes[id]) === page; });
    firstChoice.hidden = !editable || pagePaths().length > 0 || notesHere;
  }
  viewEl.appendChild(firstChoice);
  drawPages();
  layoutAll();
  fitAll();
  // The view fits its artboards until the person moves it or works in it: one measured while its tile was still being
  // laid out fits again once it has its real size (V6u: 2% after a restart, the artboards crammed top left). A pan, a
  // zoom, a page or a fit of their own, a press or a pick leaves the view as they put it.
  var autoFit = { z: z, tx: tx, ty: ty };
  document.addEventListener("pointerdown", function () { autoFit = null; }, true);
  function refit() {
    if (!autoFit || sel.path || selBoard || z !== autoFit.z || tx !== autoFit.tx || ty !== autoFit.ty) { autoFit = null; return; }
    fitAll();
    autoFit = { z: z, tx: tx, ty: ty };
  }
  // A new version (Hermes changed the design) loads as a new page: the view, the page, the selection, the panel and
  // the undo steps come along (hermes.hot); an undo never takes back what the new version changed.
  var replacesOpen = false;
  if (editable && window.hermes && window.hermes.hot) {
    window.hermes.hot.snapshot(function () {
      var hashes = {};
      Object.keys(saved.files).forEach(function (p) { hashes[p] = LOGIC.textHash(saved.files[p]); });
      hashes["canvas.json"] = LOGIC.textHash(saved.canvas);
      return { z: z, tx: tx, ty: ty, page: page, sel: sel.path ? { path: sel.path, tids: sel.tids } : null, selBoard: selBoard,
        tab: tab, panelHidden: panelHidden, saved: hashes, history: LOGIC.packHistory(undos, redos, 200000) };
    });
    window.hermes.hot.ready(function (d) {
      if (!d || typeof d !== "object" || !editable) return;
      replacesOpen = true;
      if (d.page && d.page !== page && pages.some(function (x) { return x.id === d.page; })) setPage(d.page);
      if (isFinite(d.z) && isFinite(d.tx) && isFinite(d.ty)) { z = clamp(+d.z, 0.02, 8); tx = +d.tx; ty = +d.ty; autoFit = null; apply(); }
      if (/^(design|outline|code|tweaks)$/.test(d.tab)) tab = d.tab;
      panelHidden = !!d.panelHidden;
      var unchanged = function (p) { return d.saved && d.saved[p] === LOGIC.textHash(cur[p]); }; // its element numbers still hold
      if (d.sel && files[d.sel.path] && unchanged(d.sel.path) && Array.isArray(d.sel.tids)) select(d.sel.path, d.sel.tids);
      else if (d.selBoard && files[d.selBoard]) selectBoard(d.selBoard);
      if (d.history && d.saved) {
        var stacks = LOGIC.unpackHistory(d.history);
        undos = LOGIC.rebaseHistory(stacks.undos, d.saved, cur, canvasText());
        redos = LOGIC.rebaseHistory(stacks.redos, d.saved, cur, canvasText());
      }
      renderPanel();
    });
  }
  if (launch.view === "focused" && files[launch.file]) openFocus(launch.file);
  var wasNarrow = narrow();
  function resized() {
    apply(); fitFocus();
    // across 760 px an open panel stays open in the other layout (a sheet below, beside the canvas above); it was
    // closed silently by a resize before
    if (narrow() !== wasNarrow) {
      var wasOpen = !panelEl.hidden;
      wasNarrow = narrow();
      if (wasNarrow) sheetAsked = wasOpen; else panelHidden = !wasOpen;
      renderPanel(); drawTools();
    }
  }
  window.addEventListener("resize", resized);
  NARROW.addEventListener("change", resized); // across 760 px within a pixel: innerWidth, and maybe no resize, unchanged
  new ResizeObserver(function () { refit(); placeTools(); fitFocus(); }).observe(viewEl);
  window.__design = { select: select, selectBoard: selectBoard, boards: boards, files: files, cur: cur, canvas: function () { return canvas; },
    state: function () { return { z: z, tx: tx, ty: ty, sel: sel, selBoard: selBoard, focus: focus && focus.path, page: page, pending: saves.pending() }; },
    openFocus: openFocus, closeFocus: closeFocus, setPlay: function (p, on) { setPlay(boards[p], on); }, undo: undo, redo: redo, setStyle: setStyle,
    exportPng: exportPng, exportPdf: exportPdf, exportHtml: exportHtml, exportZip: exportZip, picture: picture, setProp: setProp, fitAll: fitAll,
    deleteBoard: deleteBoard, duplicateBoard: duplicateBoard, copySel: copySel, pasteClipboard: pasteClipboard };
  // Ready once the artboards drew (each in its own frame) and their layout was looked at (its faults go to Hermes with
  // "ready": ha_check waits for that), or after readyWait(): a slow or broken one keeps its own error mark. A canvas just opened
  // (not a new version over the open one, whose artboards would blink) is shown after OPEN_WAIT_MS once one has drawn.
  var OPEN_WAIT_MS = 400;
  function after(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  /** The artboard asked what is wrong with its layout ("layout"), once it has drawn with its design system. */
  function layoutChecked(b) {
    return Promise.all([b.frame.whenReady(), ds.ready]).then(function () {
      return editable && new Promise(function (r) { b.layoutTold = r; b.frame.send({ t: "check" }); });
    });
  }
  var drawn = Object.keys(boards).map(function (p) { return boards[p]; }).filter(function (b) { return b.frame; }).map(layoutChecked), allDrawn = Promise.all(drawn);
  var soonShown = Promise.all([after(OPEN_WAIT_MS), Promise.race(drawn)]).then(function () { return replacesOpen ? allDrawn : null; });
  Promise.race([allDrawn, soonShown, after(LOGIC.readyWait(performance.now()))]).then(function () {
    if (window.hermes && window.hermes.ready) window.hermes.ready(); // kit.ready waits for document.fonts, they for the load of every frame
    kit.ready();
  });
})();
