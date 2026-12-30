/* hermes-artifacts Board runtime: a whiteboard the user and Hermes edit together.
 *
 * The board lives on the Hermes server (boards.py) as a list of items, back to front. All geometry
 * (shapes, text measure, arrow routes, hit tests, snapping) is geo.js (window.boardGeo); this file
 * draws the items, takes the pointer and the keyboard, and talks to the server: every edit is applied
 * here at once and sent as ops through hermes.board.edit, undo sends the inverse ops, and what
 * Hermes changes arrives through the `board` event and glows for a moment.
 *
 * Drawing: one absolutely positioned element per item inside a world layer that pan and zoom
 * transform; z-order is the item's index (sections stay behind). Elements are built when an item
 * first comes into view and hidden when it leaves, so 800 items stay smooth. Of a board with several pages only
 * the one on screen is drawn.
 */
(function () {
  "use strict";
  window.__hermesDefer = true; // the host's "ready" comes from kit.ready(), after the first real render
  // The UI's words in the app's language (hu over en, key by key).
  function pickLang(t, l) { var o = {}, k; for (k in t.en) o[k] = t.en[k]; for (k in t[l] || {}) o[k] = t[l][k]; return o; }
  var kit = window.kit, h = kit.h, C = kit.content, hm = window.hermes, G = window.boardGeo;
  var L = /^hu\b/i.test(C.lang || navigator.language || "") ? "hu" : "en";

  // ------------------------------------------------------------------ strings
  var T = pickLang({
    en: {
      noHost: "Not connected to Hermes: changes won't be saved.",
      board: "Whiteboard", noGeo: "The board could not load its geometry module.",
      select: "Select", hand: "Hand", text: "Text", section: "Section", sticky: "Sticky note", draw: "Pen", shapes: "Shapes", shape: "Shape",
      image: "Image", stickers: "Stickers", ask: "Ask Hermes", drafted: "Put in the chat box",
      pen: "Pen", highlighter: "Highlighter", marker: "Marker", brush: "Brush", eraser: "Eraser", arrow: "Connector", table: "Table", colour: "Colour",
      timer: "Timer", timerGo: "Start", timerStop: "Pause", timerMore: "One minute more", timerLess: "One minute less", timerEnd: "Time is up",
      stickSearch: "Search or make a sticker", stickDot: "Dot", stickNone: "No sticker for that.", stickAsk: "Ask Hermes to draw it", stickPrompt: "Draw a sticker for the board (a drawing item): {q}",
      since: "Since then: {a} added, {r} removed, {c} changed.",
      kNudge: "Move the selection (Shift: by 10)", kPan: "Pan the board", kSpace: "Hold to pan", kOpen: "Type in the selected item; with a tool: put it in the middle",
      kCycle: "Next / previous item", kEsc: "Leave the tool, clear the selection", kResize: "Resize the selection", kMenu: "Menu of the selection", kRegion: "Next toolbar",
      kNext: "Add another one beside it", kSize: "Larger / smaller text",
      gTools: "Tools", gEdit: "Editing", gText: "Text", gArrange: "Arrange", gView: "View",
      zoomIn: "Zoom in", zoomOut: "Zoom out", zoomFull: "Zoom to 100%", zoomSel: "Zoom to selection", fit: "Fit the board", undo: "Undo", redo: "Redo", find: "Find and replace",
      menu: "Board menu",
      hist: "Version history", histNow: "Current", close: "Close", histNone: "No earlier versions yet", byH: "Hermes", byYou: "you", byRestore: "restored",
      showing: "Showing the board as it was on {t}. View only.", restoreThis: "Restore this version", backNow: "Back to now", restored: "Restored",
      restoreAsk: "The board goes back to how it was then. The present one stays in the history.", restoreGo: "Restore", cancel: "Cancel", done: "Done",
      exp: "Export", expPng: "PNG picture", expSvg: "SVG drawing", expFail: "The picture could not be made",
      working: "Hermes is working…", conflict: "Hermes changed that at the same time. The board was read again.", keptMine: "Hermes changed this text while you typed: yours is kept (Undo brings Hermes' back)",
      unsaved: "Not saved yet. Trying again…", savedNow: "Everything is saved", refused: "Changes not saved: {n}. {why}", undoKept: "Hermes changed this since: its changes stay",
      typedLost: "Hermes removed what you were typing in", lostWords: "Not on the board, or not all of it:", tooLong: "Only the first {n} characters fit", penCut: "That line was very long: it was kept with fewer details.",
      stateBig: "This embed holds more than the board can keep: what you do in it now won't be saved.", tableFull: "A table holds at most 200 rows and 30 columns.",
      kind: "Shape", size: "Text size", szSmall: "Small", szBody: "Body", szLarge: "Large", szTitle: "Extra large", szHuge: "Huge",
      bold: "Bold", italic: "Italic", moreText: "More text styles", underline: "Underline", strike: "Strikethrough", bare: "Clear formatting", link: "Link", linkPh: "Paste a link", apply: "Apply",
      list: "List", listNone: "No list", listDots: "Bulleted list", listNums: "Numbered list",
      align: "Align text", alLeft: "Left", alCenter: "Centre", alRight: "Right",
      fillC: "Fill colour", outline: "Border", hollow: "No fill", none: "None", custom: "Custom colour",
      lock: "Lock", unlock: "Unlock", more: "More", locked: "Locked. Unlock it to change it.",
      startHead: "Start of the arrow", endHead: "End of the arrow", hNone: "No head", hArrow: "Arrow head", hCircle: "Dot",
      solid: "Solid", dashed: "Dashed", label: "Label", labelPh: "Label", width: "Line width", route: "Route", elbow: "Elbow", straight: "Straight", curved: "Curved",
      insert: "Insert", rowUp: "Row up", rowDown: "Row down", colToLeft: "Column left", colToRight: "Column right", row: "Row", column: "Column",
      addRow: "Add a row", addCol: "Add a column", rowAbove: "Insert row above", rowBelow: "Insert row below", colLeft: "Insert column left",
      colRight: "Insert column right",
      arrange: "Align", aLeft: "Align left", aCenter: "Align centres", aRight: "Align right", aTop: "Align top", aMiddle: "Align middles",
      aBottom: "Align bottom", aH: "Distribute horizontally", aV: "Distribute vertically",
      group: "Group", ungroup: "Ungroup", cut: "Cut", copy: "Copy", paste: "Paste", pasteOver: "Paste to replace", dup: "Duplicate", front: "Bring to front", back: "Send to back",
      forward: "Bring forward", backward: "Send backward", comment: "Comment", linkItem: "Copy link to item", linkSection: "Copy link to section", linkGroup: "Copy link to group",
      move: "Move", moveTo: "Within this page…", resize: "Resize…", wide: "Width", high: "Height", ratio: "Lock ratio", connect: "Connect to…", selMore: "Select more…", rename: "Rename",
      reshape: "Reshape arrow", moveStart: "Move arrow start…", moveEnd: "Move arrow end…", bend: "Bend arrow…",
      sayEnd: "Choose where the arrow ends", sayPlace: "Choose a new place", sayMore: "Select or deselect items",
      sayItem: "Click an item, or use Tab and Enter.", saySpot: "Click a place, or use the arrow keys and Enter.",
      tidy: "Tidy up", del: "Delete", selAll: "Select all", centerHere: "Center view here", snapGrid: "Snap to grid", pasteHint: "Press Ctrl+V to paste", copied: "Copied",
      clickType: "Click or type…", editText: "Text of the item", cell: "Table cell", interact: "Use it", interactHint: "Double-click to use it. Esc leaves.",
      embed: "Embed", imgBig: "That picture is too large to put on the board.", imgBad: "That file is not a picture the board can show.",
      limit: "The board is full (800 items).", nItems: "{n} items selected", nothing: "Nothing selected",
      pages: "Pages", firstPage: "Page 1", pageN: "Page {n}", copyOf: "{name} copy", newPage: "New page", renamePage: "Rename page", dupPage: "Duplicate page", linkPage: "Copy link to page",
      moveUp: "Move up", moveDown: "Move down", delPage: "Delete page", pagesFull: "A board holds at most 50 pages.", kPages: "Previous / next page",
      delPageAsk: "Delete page “{name}”? Its {n} items will be deleted too. Undo (Ctrl+Z) brings them back until the board reloads.",
      moveNew: "To a new page", movePage: "To “{name}”", movedTo: "Moved to “{name}”", moveTable: "Move table", alsoOn: "On other pages:", onThis: "{what} (this page)", onAll: "{what} (all pages)",
      tBox: "Block", tNote: "Sticky note", tText: "Text", tSection: "Section", tArrow: "Connector", tPen: "Drawing line", tTable: "Table",
      tImage: "Image", tDrawing: "Drawing", tEmbed: "Embed",
      kinds: { rect: "Rectangle", rounded: "Rounded", ellipse: "Ellipse", diamond: "Diamond", pill: "Pill", hexagon: "Hexagon",
        parallelogram: "Parallelogram", database: "Database", queue: "Queue", document: "Document", cloud: "Cloud", person: "Person" },
      colours: { yellow: "Yellow", peach: "Peach", pink: "Pink", green: "Green", blue: "Blue", purple: "Purple", gray: "Gray", ink: "Ink", terracotta: "Orange" }
    },
    hu: {
      noHost: "Nincs kapcsolat a Hermesszel: a módosítások nem mentődnek.",
      board: "Tábla", noGeo: "A tábla geometriai modulja nem töltődött be.",
      select: "Kijelölés", hand: "Kéz", text: "Szöveg", section: "Szakasz", sticky: "Cetli", draw: "Toll", shapes: "Alakzatok", shape: "Alakzat",
      image: "Kép", stickers: "Matricák", ask: "Hermes megkérése", drafted: "Bekerült a csevegőmezőbe",
      pen: "Toll", highlighter: "Kiemelő", marker: "Filctoll", brush: "Ecset", eraser: "Radír", arrow: "Összekötő", table: "Táblázat", colour: "Szín",
      timer: "Időzítő", timerGo: "Indítás", timerStop: "Szünet", timerMore: "Egy perccel több", timerLess: "Egy perccel kevesebb", timerEnd: "Lejárt az idő",
      stickSearch: "Matrica keresése vagy készítése", stickDot: "Pötty", stickNone: "Erre nincs matrica.", stickAsk: "Rajzolja meg Hermes", stickPrompt: "Rajzolj egy matricát a táblára (egy drawing elemet): {q}",
      since: "Azóta: {a} új, {r} törölve, {c} módosítva.",
      kNudge: "Kijelölés mozgatása (Shift: 10-zel)", kPan: "Tábla mozgatása", kSpace: "Nyomva tartva: tábla mozgatása", kOpen: "Gépelés a kijelölt elembe; eszközzel: lerakás középre",
      kCycle: "Következő / előző elem", kEsc: "Eszköz elhagyása, kijelölés törlése", kResize: "Kijelölés átméretezése", kMenu: "A kijelölés menüje", kRegion: "Következő eszköztár",
      kNext: "Még egy ugyanilyen mellé", kSize: "Nagyobb / kisebb szöveg",
      gTools: "Eszközök", gEdit: "Szerkesztés", gText: "Szöveg", gArrange: "Elrendezés", gView: "Nézet",
      zoomIn: "Nagyítás", zoomOut: "Kicsinyítés", zoomFull: "Nagyítás 100%-ra", zoomSel: "Nagyítás a kijelölésre", fit: "Teljes tábla", undo: "Visszavonás", redo: "Újra", find: "Keresés és csere",
      menu: "Tábla menüje",
      hist: "Korábbi változatok", histNow: "Jelenlegi", close: "Bezárás", histNone: "Még nincs korábbi változat", byH: "Hermes", byYou: "te", byRestore: "visszaállítva",
      showing: "A tábla ekkori állapota: {t}. Csak megtekintés.", restoreThis: "Változat visszaállítása", backNow: "Vissza a mostanihoz", restored: "Visszaállítva",
      restoreAsk: "A tábla visszakerül az akkori állapotába. A mostani megmarad a korábbi változatok között.", restoreGo: "Visszaállítás", cancel: "Mégse", done: "Kész",
      exp: "Exportálás", expPng: "PNG kép", expSvg: "SVG rajz", expFail: "A képet nem sikerült elkészíteni",
      working: "Hermes dolgozik…", conflict: "Hermes ugyanekkor módosította. A tábla újra be lett olvasva.", keptMine: "A Hermes módosította ezt a szöveget, amíg gépeltél: a tiéd maradt (a Visszavonás visszahozza az övét)",
      unsaved: "Még nincs mentve. Újrapróbálás…", savedNow: "Minden mentve", refused: "Nem mentett módosítások: {n}. {why}", undoKept: "Hermes azóta módosította: az ő változtatásai maradnak",
      typedLost: "Hermes törölte, amibe gépeltél", lostWords: "Nincs a táblán, vagy nem az egész:", tooLong: "Csak az első {n} karakter fér el", penCut: "Nagyon hosszú vonal: kevesebb részlettel maradt meg.",
      stateBig: "Ez a beágyazás többet tárolna, mint amennyit a tábla megőrizhet: amit most csinálsz benne, nem mentődik.", tableFull: "Egy táblázat legfeljebb 200 soros és 30 oszlopos lehet.",
      kind: "Alakzat", size: "Szövegméret", szSmall: "Kicsi", szBody: "Törzs", szLarge: "Nagy", szTitle: "Extra nagy", szHuge: "Óriás",
      bold: "Félkövér", italic: "Dőlt", moreText: "További szövegstílusok", underline: "Aláhúzott", strike: "Áthúzott", bare: "Formázás törlése", link: "Hivatkozás", linkPh: "Illessz be egy hivatkozást", apply: "Alkalmaz",
      list: "Lista", listNone: "Nincs lista", listDots: "Felsorolás", listNums: "Számozott lista",
      align: "Szöveg igazítása", alLeft: "Balra", alCenter: "Középre", alRight: "Jobbra",
      fillC: "Kitöltés színe", outline: "Szegély", hollow: "Nincs kitöltés", none: "Nincs", custom: "Egyéni szín",
      lock: "Zárolás", unlock: "Feloldás", more: "Továbbiak", locked: "Zárolva. A módosításhoz oldd fel.",
      startHead: "A nyíl eleje", endHead: "A nyíl vége", hNone: "Nincs nyílhegy", hArrow: "Nyílhegy", hCircle: "Pötty",
      solid: "Folytonos", dashed: "Szaggatott", label: "Felirat", labelPh: "Felirat", width: "Vonalvastagság", route: "Útvonal", elbow: "Derékszögű", straight: "Egyenes", curved: "Íves",
      insert: "Beszúrás", rowUp: "Sor feljebb", rowDown: "Sor lejjebb", colToLeft: "Oszlop balra", colToRight: "Oszlop jobbra", row: "Sor", column: "Oszlop",
      addRow: "Sor hozzáadása", addCol: "Oszlop hozzáadása", rowAbove: "Sor beszúrása fölé", rowBelow: "Sor beszúrása alá", colLeft: "Oszlop beszúrása balra",
      colRight: "Oszlop beszúrása jobbra",
      arrange: "Igazítás", aLeft: "Balra igazítás", aCenter: "Középvonalra igazítás", aRight: "Jobbra igazítás", aTop: "Felülre igazítás", aMiddle: "Középre igazítás",
      aBottom: "Alulra igazítás", aH: "Vízszintes elosztás", aV: "Függőleges elosztás",
      group: "Csoportosítás", ungroup: "Csoport bontása", cut: "Kivágás", copy: "Másolás", paste: "Beillesztés", pasteOver: "Beillesztés cserével", dup: "Kettőzés", front: "Előtérbe hozás", back: "Háttérbe küldés",
      forward: "Előrébb hozás", backward: "Hátrébb küldés", comment: "Megjegyzés", linkItem: "Elem hivatkozásának másolása", linkSection: "Szakasz hivatkozásának másolása", linkGroup: "Csoport hivatkozásának másolása",
      move: "Mozgatás", moveTo: "Ezen az oldalon…", resize: "Átméretezés…", wide: "Szélesség", high: "Magasság", ratio: "Rögzített arány", connect: "Összekötés…", selMore: "További elemek…", rename: "Átnevezés",
      reshape: "Nyíl alakítása", moveStart: "Nyíl elejének áthelyezése…", moveEnd: "Nyíl végének áthelyezése…", bend: "Nyíl hajlítása…",
      sayEnd: "Válaszd ki, hová mutasson a nyíl", sayPlace: "Válassz új helyet", sayMore: "Elemek kijelölése vagy kihagyása",
      sayItem: "Kattints egy elemre, vagy Tab és Enter.", saySpot: "Kattints egy helyre, vagy nyilak és Enter.",
      tidy: "Elrendezés", del: "Törlés", selAll: "Összes kijelölése", centerHere: "Nézet középre ide", snapGrid: "Igazítás a rácshoz", pasteHint: "Beillesztés: Ctrl+V", copied: "Másolva",
      clickType: "Kattints vagy írj…", editText: "Az elem szövege", cell: "Táblázatcella", interact: "Használat", interactHint: "Dupla kattintással használható. Esc: kilépés.",
      embed: "Beágyazás", imgBig: "Ez a kép túl nagy a táblához.", imgBad: "Ezt a fájlt a tábla nem tudja képként megjeleníteni.",
      limit: "A tábla megtelt (800 elem).", nItems: "{n} elem kijelölve", nothing: "Nincs kijelölés",
      pages: "Oldalak", firstPage: "1. oldal", pageN: "{n}. oldal", copyOf: "{name} másolata", newPage: "Új oldal", renamePage: "Oldal átnevezése", dupPage: "Oldal kettőzése", linkPage: "Oldal hivatkozásának másolása",
      moveUp: "Mozgatás feljebb", moveDown: "Mozgatás lejjebb", delPage: "Oldal törlése", pagesFull: "Egy tábla legfeljebb 50 oldalas lehet.", kPages: "Előző / következő oldal",
      delPageAsk: "Törlöd a(z) „{name}” oldalt? A rajta lévő {n} elem is törlődik. A Visszavonás (Ctrl+Z) a tábla újratöltéséig visszahozza.",
      moveNew: "Új oldalra", movePage: "Ide: „{name}”", movedTo: "Áthelyezve ide: „{name}”", moveTable: "Táblázat mozgatása", alsoOn: "Más oldalakon:", onThis: "{what} (ez az oldal)", onAll: "{what} (minden oldal)",
      tBox: "Blokk", tNote: "Cetli", tText: "Szöveg", tSection: "Szakasz", tArrow: "Összekötő", tPen: "Rajzolt vonal", tTable: "Táblázat",
      tImage: "Kép", tDrawing: "Rajz", tEmbed: "Beágyazás",
      kinds: { rect: "Téglalap", rounded: "Lekerekített", ellipse: "Ellipszis", diamond: "Rombusz", pill: "Kapszula", hexagon: "Hatszög",
        parallelogram: "Paralelogramma", database: "Adatbázis", queue: "Sor", document: "Dokumentum", cloud: "Felhő", person: "Személy" },
      colours: { yellow: "Sárga", peach: "Barack", pink: "Rózsaszín", green: "Zöld", blue: "Kék", purple: "Lila", gray: "Szürke", ink: "Tinta", terracotta: "Narancs" }
    }
  }, L);
  kit.degraded(T.noHost); // no host: said once; the page still shows what it has
  function fill(s, o) { return String(s).replace(/\{(\w+)\}/g, function (m, k) { return o[k] != null ? o[k] : m; }); }

  var root = document.getElementById("bd-root") || document.getElementById("board") || document.body.appendChild(h("div", { id: "bd-root" }));
  root.classList.add("bd");
  if (!G) { root.appendChild(h("div", { "class": "kit-empty", text: T.noGeo })); kit.ready(); return; }

  // ------------------------------------------------------------------ small helpers
  // the board's icons, its menus' too (kit.menu takes a name): bd-<name>, the kit's where it has no own
  function ico(name) { return kit.icon("bd-" + name); }
  var CARET = kit.icon("caretDown", "bd-caret");
  // A shape's own outline (a kind is shown as itself, as a swatch shows its colour), drawn with the 1 px line of the
  // codicons beside it at any size.
  function kindIcon(kind) {
    var d = kind === "table" ? "M1 1h20v16H1zM1 6.5h20M1 12h20M8 1v16" : G.shapePath(kind, 20, kind === "person" ? 18 : 15);
    return '<svg viewBox="-2 -2 24 ' + (kind === "person" ? 22 : kind === "table" ? 22 : 19) + '" fill="none" stroke="currentColor" stroke-width="1" stroke-linejoin="round" aria-hidden="true"><path vector-effect="non-scaling-stroke" d="' + d + '"/></svg>';
  }
  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  /** Equal as data, whatever order the keys came in (the server stores an item's keys in its own order). */
  function same(a, b) {
    if (a === b) return true;
    if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
    var ka = Object.keys(a), kb = Object.keys(b);
    if (ka.length !== kb.length) return false;
    for (var i = 0; i < ka.length; i++) if (!Object.prototype.hasOwnProperty.call(b, ka[i]) || !same(a[ka[i]], b[ka[i]])) return false;
    return true;
  }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function rnd(v) { return Math.round(v); }
  function newId(p) { var id; do { id = (p || "u") + Math.random().toString(36).slice(2, 8); } while (byId[id]); return id; }
  function cross(a, b) { return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y; }
  function union(list) {
    var x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    list.forEach(function (b) { if (!b) return; x1 = Math.min(x1, b.x); y1 = Math.min(y1, b.y); x2 = Math.max(x2, b.x + b.w); y2 = Math.max(y2, b.y + b.h); });
    return x1 === Infinity ? null : { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  }
  function svgEl(tag, attrs) { var n = document.createElementNS("http://www.w3.org/2000/svg", tag); for (var k in attrs || {}) n.setAttribute(k, attrs[k]); return n; }

  // ------------------------------------------------------------------ the board's own colours (board.css holds the values, light and dark)
  var FILLS = ["yellow", "peach", "pink", "green", "blue", "purple", "gray"], STROKES = ["ink", "terracotta", "blue", "green", "purple"];
  var HEX = /^#[0-9a-f]{6}$/i;
  function lum(hex) { var n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; }
  function shade(hex, k) { // a darker (k < 0) or lighter tone of a custom colour, for its outline
    var n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map(function (v) { return clamp(rnd(k < 0 ? v * (1 + k) : v + (255 - v) * k), 0, 255); });
    return "#" + c.map(function (v) { return ("0" + v.toString(16)).slice(-2); }).join("");
  }
  /** The fill, its outline and the ink that reads on it, as CSS colours. */
  function fillOf(name, dflt) {
    var c = name || dflt;
    if (HEX.test(c)) return { bg: c, line: shade(c, lum(c) > 0.5 ? -0.28 : 0.3), ink: lum(c) > 0.55 ? "#1b1f24" : "#ffffff" };
    if (FILLS.indexOf(c) < 0) c = dflt;
    return { bg: "var(--bd-f-" + c + ")", line: "var(--bd-l-" + c + ")", ink: "var(--bd-i-" + c + ")" };
  }
  function strokeOf(name, dflt) {
    var c = name || dflt || "ink";
    if (HEX.test(c)) return c;
    return "var(--bd-s-" + (STROKES.indexOf(c) < 0 ? "ink" : c) + ")";
  }
  /** A CSS colour of the palette as its present value (exports cannot carry variables). */
  function solidColour(c) {
    var m = /^var\((--[\w-]+)\)$/.exec(c);
    return m ? (getComputedStyle(root).getPropertyValue(m[1]).trim() || "#888888") : c;
  }

  // >>> pure: what needs no page (tests/test_board_page.py runs this block under node)
  var LIST = /^(- |\d+\. )(.*)$/;
  /** The words without the marks (exports, names read aloud). */
  function plain(text) { return bare(String(text || "").replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, "$1")); }
  /** The words with their links and lists, without bold, italic, underline, strikethrough and code ("Clear formatting"). */
  function bare(text) {
    return text.replace(/<u>([^\n]+?)<\/u>/g, "$1").replace(/~~([^~\n]+)~~/g, "$1").replace(/\*\*([^*\n]+)\*\*/g, "$1")
      .replace(/\*([^*\n]+)\*/g, "$1").replace(/`([^`\n]+)`/g, "$1");
  }
  /** A line made a link as a whole: a list mark stays in front, a link it had gives way, and its bold,
   * italic and code stay inside the label (`[***Dia***](url)`: the screen, the export and measure all read that). */
  function linkLine(url) {
    return function (ln) {
      var x = LIST.exec(ln), body = (x ? x[2] : ln).replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, "$1").replace(/[\[\]]/g, "");
      return plain(body).trim() ? (x ? x[1] : "") + "[" + body + "](" + url + ")" : ln;
    };
  }
  // B, I, U, S and the list button wrap what is selected in the editor, or every line of the selected items
  var MARKS = ["**", "*", "~~", "<u>"];
  function closeOf(mark) { return mark === "<u>" ? "</u>" : mark; }
  /** The marks round a whole line, outermost first, and what they are round. */
  function layers(line) {
    var marks = [], body = line, found = true;
    function peel(mark) {
      var end = closeOf(mark), inner = body.slice(mark.length, -end.length);
      if (body.length <= mark.length + end.length || body.slice(0, mark.length) !== mark || body.slice(-end.length) !== end) return false;
      if (inner.indexOf(mark) >= 0 || inner.indexOf(end) >= 0) return false;   // "**a** b **c**" is two bold words
      marks.push(mark); body = inner;
      return true;
    }
    while (found) found = MARKS.some(peel);
    return { marks: marks, body: body };
  }
  // The same mark inside a line gives way when the whole line takes it: "Ask **QA** first" turns all bold
  var INNER = { "**": /()\*\*(.+?)\*\*/g, "*": /(^|[^*])\*([^*\n]+)\*(?!\*)/g, "~~": /()~~(.+?)~~/g, "<u>": /()<u>(.+?)<\/u>/g };
  function markText(text, mark) {
    var parts = String(text || "").split("\n").map(function (line) {
      var item = LIST.exec(line), words = item ? item[2] : line;
      return { lead: item ? item[1] : "", words: words, blank: !words.trim(), look: layers(words) };
    });
    var all = parts.every(function (part) { return part.blank || part.look.marks.indexOf(mark) >= 0; });
    return parts.map(function (part) {
      if (part.blank || (!all && part.look.marks.indexOf(mark) >= 0)) return part.lead + part.words;
      if (!all) return part.lead + mark + part.words.replace(INNER[mark], "$1$2") + closeOf(mark);
      return part.lead + part.look.marks.filter(function (m) { return m !== mark; }).reduceRight(function (words, m) { return m + words + closeOf(m); }, part.look.body);
    }).join("\n");
  }
  /** What list all the lines are: "- ", "1. " or "" (none, or not all the same). */
  function listKind(text) {
    var kinds = String(text || "").split("\n").filter(function (line) { return line.trim(); }).map(function (line) { var m = LIST.exec(line); return !m ? "" : m[1] === "- " ? "- " : "1. "; });
    return kinds.length && kinds.every(function (kind) { return kind === kinds[0]; }) ? kinds[0] : "";
  }
  function listText(text, kind) {
    var n = 0;
    return String(text || "").split("\n").map(function (line) {
      if (!line.trim()) return line;
      return (kind === "1. " ? ++n + ". " : kind) + line.replace(LIST, "$2");
    }).join("\n");
  }
  /** The `order` ops that turn one z-order into another (ids, back to front). An op keeps its ids' order among
   *  themselves, so what is out of place goes run by run, to the end it takes fewer ids for. */
  function orderOps(from, to) {
    var place = {}, head = 1, tail = to.length - 1;
    from.forEach(function (id, i) { place[id] = i; });
    function rising(i) { return place[to[i - 1]] < place[to[i]]; }
    function runs(start, end) {
      var out = [];
      for (var i = start; i < end; i++) { if (i > start && rising(i)) out[out.length - 1].push(to[i]); else out.push([to[i]]); }
      return out;
    }
    while (head < to.length && rising(head)) head++;
    if (head >= to.length) return [];
    while (tail > 0 && rising(tail)) tail--;
    return to.length - head <= tail ? runs(head, to.length).map(function (ids) { return { op: "order", ids: ids, to: "front" }; })
      : runs(0, tail).reverse().map(function (ids) { return { op: "order", ids: ids, to: "back" }; });
  }
  /** Where line i of a table (a row, or a column) is once `was` became `now`: rows added or removed around it
   *  move it, a line rewritten in place stays. -1: that can not be told. */
  function lineAfter(was, now, i) {
    if (was.length === now.length) return i;
    function alike(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
    var head = 0, tail = 0, least = Math.min(was.length, now.length);
    while (head < least && alike(was[head], now[head])) head++;
    while (tail < least - head && alike(was[was.length - 1 - tail], now[now.length - 1 - tail])) tail++;
    return i < head ? i : was.length - 1 - i < tail ? i + now.length - was.length : -1;
  }
  /** Where the cell at row r, column c is once a table's rows changed; null: it is gone, or can not be told. */
  function cellAfter(was, now, r, c) {
    if (!Array.isArray(was) || !Array.isArray(now)) return null;
    function columns(rows) {
      var wide = rows.reduce(function (n, row) { return Math.max(n, row.length); }, 0), out = [];
      for (var i = 0; i < wide; i++) out.push(rows.map(function (row) { return row[i] || ""; }));
      return out;
    }
    var r2 = lineAfter(was, now, r), before = columns(was), after = columns(now), c2 = lineAfter(before, after, c);
    return r2 >= 0 && r2 < now.length && c2 >= 0 && c2 < after.length ? { r: r2, c: c2 } : null;
  }
  /** How the board now differs from an earlier version: items added, removed and changed (moved too) since.
   *  Keys are compared in one order (the server's copy keeps its own). */
  function changesSince(then, now) {
    function canon(v) {
      if (Array.isArray(v)) return v.map(canon);
      if (!v || typeof v !== "object") return v;
      var o = {};
      Object.keys(v).sort().forEach(function (k) { o[k] = canon(v[k]); });
      return o;
    }
    var before = {}, out = { a: 0, r: 0, c: 0 };
    then.forEach(function (it) { before[it.id] = JSON.stringify(canon(it)); });
    now.forEach(function (it) {
      if (!(it.id in before)) out.a++;
      else if (before[it.id] !== JSON.stringify(canon(it))) out.c++;
      delete before[it.id];
    });
    out.r = Object.keys(before).length;
    return out;
  }
  var PURE = { plain: plain, bare: bare, linkLine: linkLine, markText: markText, listText: listText, listKind: listKind, orderOps: orderOps, cellAfter: cellAfter, changesSince: changesSince };
  // <<< pure

  // ------------------------------------------------------------------ text: the inline marks and lists
  function inline(s) {
    var code = [];
    var out = kit.esc(s).replace(/`([^`\n]+)`/g, function (m, c) { code.push(c); return "\u0001" + (code.length - 1) + "\u0001"; });
    out = out.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
      .replace(/&lt;u&gt;([^\n]+?)&lt;\/u&gt;/g, "<u>$1</u>").replace(/~~([^~\n]+)~~/g, "<s>$1</s>")
      .replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>").replace(/\*([^*\n]+)\*/g, "<i>$1</i>");
    return out.replace(/\u0001(\d+)\u0001/g, function (m, i) { return "<code>" + code[+i] + "</code>"; });
  }
  function rich(text) {
    var out = "", list = null;
    String(text || "").split("\n").forEach(function (ln) {
      var m = LIST.exec(ln), kind = m ? (m[1] === "- " ? "ul" : "ol") : null;
      if (kind !== list) { if (list) out += "</" + list + ">"; if (kind) out += "<" + kind + ">"; list = kind; }
      out += kind ? "<li>" + inline(m[2]) + "</li>" : "<div>" + (inline(ln) || "<br>") + "</div>";
    });
    return out + (list ? "</" + list + ">" : "");
  }

  // ------------------------------------------------------------------ the model
  var live = !!(hm && hm.board && hm.board.edit) && !C.thumb && !!C.board;
  var B0 = C.board || kit.json("board.json", null) || {};
  // Every item of the board, back to front, and those of the page on screen (index() works them out): only these are
  // drawn, routed and found by the pointer. An item that is not on the board's first page names its own in `page`.
  var allItems = [], items = [], MAX_ITEMS = 800, MAX_PAGES = 50, MAX_TEXT = 4000, MAX_LABEL = 200, MAX_PAGE_NAME = 80,   // as boards.py has them
      FIRST_PAGE = "p1", PAGE_MARK = "page:";
  var pages = [], curPage = FIRST_PAGE;       // [{id, name}] in order; only the first page a board had may be unnamed
  var byId = {}, zOf = {}, rev = B0.rev || 0, title = B0.title || C.title || "";
  var aIdx = null, solidList = null;         // arrows by the item they touch; the items arrows route around
  var N = {};                                 // per item: {el, b (bounds), r (route), off, dirty, ...}
  var sel = [], ed = null, g = null, preview = null, interact = null, fresh = {};
  var TYPES = { box: 1, note: 1, text: 1, section: 1, arrow: 1, pen: 1, table: 1, image: 1, drawing: 1, embed: 1 };
  var TEXTY = { box: 1, note: 1, text: 1, section: 1 }, DOTS = { box: 1, note: 1, text: 1, section: 1, table: 1, image: 1 };
  function normItems(list) {
    var out = [], seen = {}, n = 0;
    (Array.isArray(list) ? list : []).forEach(function (raw) {
      if (!raw || typeof raw !== "object" || !TYPES[raw.type] || out.length >= MAX_ITEMS) return;
      var it = clone(raw);
      if (typeof it.id !== "string" || !it.id || seen[it.id]) { do { it.id = "e" + (++n); } while (seen[it.id]); }
      seen[it.id] = 1;
      if (it.type !== "arrow") { it.x = +it.x || 0; it.y = +it.y || 0; }
      out.push(it);
    });
    return out;
  }
  function index() {
    byId = {}; zOf = {}; aIdx = null; solidList = null;
    items = onPage(curPage);
    allItems.forEach(function (it) { byId[it.id] = it; });
    items.forEach(function (it, i) { zOf[it.id] = it.type === "section" ? i + 1 : i + 1001; });
  }
  function pageOf(it) { return it.page || FIRST_PAGE; }
  function putOn(it, page) { if (page === FIRST_PAGE) delete it.page; else it.page = page; return it; }
  function onPage(page) { return allItems.filter(function (it) { return pageOf(it) === page; }); }
  function pageById(id) { return pages.filter(function (page) { return page.id === id; })[0]; }
  function pagePlace(id) { return pages.indexOf(pageById(id)); }
  function pageName(page) { return page.name || T.firstPage; }
  /** The pages of a board as it came; a page only its items name (a host that sends no pages) is one too. */
  function pagesIn(board) {
    var list = clone(board.pages) || [{ id: FIRST_PAGE, name: "" }];
    (board.items || []).forEach(function (it) {
      if (!list.some(function (page) { return page.id === pageOf(it); })) list.push({ id: pageOf(it), name: fill(T.pageN, { n: list.length + 1 }) });
    });
    return list;
  }
  /** Whether an item is there and on the page on screen. */
  function shown(id) { return !!zOf[id]; }
  function nd(id) { return N[id] || (N[id] = {}); }
  var laneMap = {};                           // arrows that join the same two items: each its own lane (geo.lanes)
  function laneOf(id) { if (!aIdx) arrowsAt(""); return laneMap[id] || 0; }
  function arrowsAt(id) {
    if (!aIdx) {
      try { laneMap = G.lanes(items) || {}; } catch (e) { laneMap = {}; }
      aIdx = {};
      allItems.forEach(function (a) {
        if (a.type !== "arrow") return;
        if (typeof a.from === "string") (aIdx[a.from] = aIdx[a.from] || []).push(a);
        if (typeof a.to === "string" && a.to !== a.from) (aIdx[a.to] = aIdx[a.to] || []).push(a);
      });
    }
    return aIdx[id] || [];
  }
  function solids() {
    return solidList || (solidList = items.filter(function (it) { return it.type !== "arrow" && it.type !== "pen" && it.type !== "section"; }));
  }
  function px(it) { return G.SIZES[it.size] || G.SIZES.body; }
  function kindOf(it) { return it.type === "note" ? "rect" : (G.KINDS.indexOf(it.kind) >= 0 ? it.kind : "rounded"); }

  /** An item's box on the board (cached until the item changes). */
  function bb(it) {
    var n = nd(it.id);
    if (n.b) return n.b;
    var b;
    if (it.type === "arrow") {
      var r = routeOf(it), pts = r && r.pts || [];
      b = union(pts.map(function (p) { return { x: p[0], y: p[1], w: 0, h: 0 }; })) || { x: 0, y: 0, w: 0, h: 0 };
      b = { x: b.x - 8, y: b.y - 8, w: b.w + 16, h: b.h + 16 };
    } else {
      try { b = G.bounds(it, byId); } catch (e) { b = null; }
      if (!b || !isFinite(b.x + b.y + b.w + b.h)) b = { x: it.x || 0, y: it.y || 0, w: +it.w || 0, h: +it.h || 0 };
    }
    return (n.b = b);
  }
  function endOf(a, which) {
    var v = a[which];
    // a box's end meets its real outline (a diamond's slope, an ellipse), not its bounding box
    if (typeof v === "string") { var t = byId[v]; return t && t.type !== "arrow" ? { rect: bb(t), kind: t.type === "box" ? kindOf(t) : "rect" } : { pt: [0, 0] }; }
    return { pt: Array.isArray(v) && v.length > 1 ? [+v[0] || 0, +v[1] || 0] : [0, 0] };
  }
  function endBox(e) { return e.rect || { x: e.pt[0], y: e.pt[1], w: 0, h: 0 }; }
  // An arrow's route as drawn: its own route (n.r: round what is in the way, on its lane and slot),
  // then moved off any other arrow it would run on top of (n.f). Slots and that separation look at
  // every arrow, so when any arrow's own route went stale both are worked out again for all of them,
  // and the arrows whose drawn route changed are drawn again.
  var slotMap = {}, settled = false;
  function settle() {
    settled = true;
    var arrows = items.filter(function (a) { return a.type === "arrow"; }), old = slotMap, list, sep, moved = false;
    try { slotMap = G.slots(items, byId) || {}; } catch (e) { slotMap = {}; }
    arrows.forEach(function (a) { if (!same(old[a.id] || null, slotMap[a.id] || null)) { var n = nd(a.id); n.r = null; } });
    list = arrows.map(function (a) { return { id: a.id, pts: rawRoute(a).pts, fixed: !!a.route || (Array.isArray(a.via) && a.via.length > 0) }; });
    try { sep = G.separate(list) || {}; } catch (e) { sep = {}; }
    arrows.forEach(function (a) {
      var n = nd(a.id), f = n.r;
      if (sep[a.id]) { try { f = G.withPts(n.r, sep[a.id]); } catch (e) { f = n.r; } }
      if (!n.f || !same(n.f.pts, f.pts)) { if (n.f) { n.b = null; n.dirty = true; moved = true; } n.f = f; }
    });
    if (moved) cullSoon();
  }
  function routeOf(a) {
    var n = nd(a.id);
    if (!n.r) settled = false;
    if (!settled) settle();
    return n.f || rawRoute(a);
  }
  var leftBoxes = [];                         // where removed blocks were
  /** After the board changed: the arrows that change can touch route again. Those at a block that moved, those
   *  whose way crosses where one was or is, those on another lane; every other keeps its route. */
  function reroute() {
    var boxes = leftBoxes, movedIds = {};
    leftBoxes = [];
    items.forEach(function (it) {
      if (it.type === "arrow") return;
      var n = nd(it.id), b = bb(it), kind = it.type === "box" ? kindOf(it) : "";
      if (n.routedBox === b && n.routedKind === kind) return;
      if (!n.routedBox || !same(n.routedBox, b) || n.routedKind !== kind) {
        movedIds[it.id] = 1;
        if (it.type !== "section" && it.type !== "pen") { if (n.routedBox) boxes.push(n.routedBox); boxes.push(b); }
      }
      n.routedBox = b; n.routedKind = kind;
    });
    items.forEach(function (a) {
      if (a.type !== "arrow") return;
      var n = nd(a.id);
      if (n.r && (movedIds[a.from] || movedIds[a.to] || n.lane !== laneOf(a.id) || boxes.some(function (b) { return cross(b, n.zone); }))) n.r = null;
      if (!n.r) settled = false;
    });
    if (!settled) settle();
  }
  /** The blocks an arrow between two ends goes round: those near the way from one to the other, not the ends' own. */
  function zoneOf(f, t) { var z = union([endBox(f), endBox(t)]); return { x: z.x - 60, y: z.y - 60, w: z.w + 120, h: z.h + 120 }; }
  function obstaclesFor(f, t, skip) {
    var zone = zoneOf(f, t), obs = [], list = solids();
    for (var i = 0; i < list.length && obs.length < 40; i++) {
      var o = list[i];
      if (skip.indexOf(o.id) >= 0) continue;
      var b = bb(o);
      if (cross(b, zone)) obs.push(b);
    }
    return obs;
  }
  function rawRoute(a) {
    var n = nd(a.id);
    if (n.r) return n.r;
    var f = endOf(a, "from"), t = endOf(a, "to"), o2 = { obstacles: obstaclesFor(f, t, [a.from, a.to]) };
    if (a.route) o2.route = a.route;
    if (a.fromSide) o2.fromSide = a.fromSide;
    if (a.toSide) o2.toSide = a.toSide;
    if (Array.isArray(a.via) && a.via.length) o2.via = a.via;
    n.lane = laneOf(a.id); n.zone = zoneOf(f, t);
    if (n.lane) o2.lane = n.lane;
    var sl = slotMap[a.id];
    if (sl) { if (sl.from) o2.fromAt = sl.from; if (sl.to) o2.toAt = sl.to; }
    try { n.r = G.route(f, t, o2); } catch (e) { n.r = null; }
    if (!n.r || !n.r.pts) { var p = endBox(f), q = endBox(t); n.r = { pts: [[p.x, p.y], [q.x, q.y]], d: "M" + p.x + " " + p.y + "L" + q.x + " " + q.y, labelAt: { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }, mid: { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 } }; }
    return n.r;
  }
  /** Forget what was derived from an item (and from the arrows that touch it). */
  function inval(id) {
    var n = nd(id); n.b = null; n.r = null; n.dirty = true;
    arrowsAt(id).forEach(function (a) { var m = nd(a.id); m.b = null; m.r = null; m.dirty = true; });
  }

  // ------------------------------------------------------------------ the canvas: a world layer under pan and zoom, a screen layer for handles
  var ro = !live;                              // no bridge, a thumbnail, a history preview: view only
  function canEdit() { return live && !preview; }
  var view = h("div", { "class": "bd-view kit-surface", "data-comment-off": "", tabindex: "0", role: "application", "aria-label": T.board + (title ? ": " + title : "") });
  var world = h("div", { "class": "bd-world" }), ui = h("div", { "class": "bd-ui" });
  var draftSvg = svgEl("svg", { "class": "bd-draft", "aria-hidden": "true" });  // in board units: a line being drawn, snapping guides
  var uiSel = h("div", { "class": "bd-uisel" }), ctx = h("div", { "class": "bd-ctx", "data-comment-keep": "", role: "toolbar", "aria-label": T.more, hidden: true });
  var liveEl = h("div", { "class": "bd-sr", "aria-live": "polite" });
  world.appendChild(draftSvg); ui.append(uiSel, ctx); view.append(world, ui); root.append(view, liveEl);
  var cam = { x: 0, y: 0, z: 1 }, vw = 1, vh = 1, vrc = { left: 0, top: 0 }, camRaf = 0, GRID = 24; // the grid's cell in board units
  function measureView() { vrc = view.getBoundingClientRect(); vw = vrc.width || 1; vh = vrc.height || 1; }
  function toWorld(e) { return { x: (e.clientX - vrc.left - cam.x) / cam.z, y: (e.clientY - vrc.top - cam.y) / cam.z }; }
  var panTimer = null, drawnZoom = 0;
  function setCam(x, y, z) {
    // While only the position changes the world is its own layer (a pan repaints nothing); a zoom draws it again, sharp.
    if (z !== cam.z) { clearTimeout(panTimer); world.classList.remove("bd-panning"); }
    else if (x !== cam.x || y !== cam.y) { world.classList.add("bd-panning"); clearTimeout(panTimer); panTimer = setTimeout(function () { world.classList.remove("bd-panning"); }, 250); }
    cam.x = x; cam.y = y; cam.z = z;
    if (!camRaf) camRaf = requestAnimationFrame(applyCam);
  }
  function applyCam() {
    cancelAnimationFrame(camRaf); camRaf = 0;
    world.style.transform = "translate(" + cam.x + "px," + cam.y + "px) scale(" + cam.z + ")";
    var cell = GRID * cam.z; while (cell < 12) cell *= 4;
    view.style.backgroundSize = cell + "px " + cell + "px";
    view.style.backgroundPosition = cam.x + "px " + cam.y + "px";
    // 1 screen px in board units (hairlines that keep their weight); set, it styles the whole board again
    if (cam.z !== drawnZoom) root.style.setProperty("--bd-k", String(1 / (drawnZoom = cam.z)));
    cull(); drawUi(); saveCam(); sendView();
    if (hm && hm.moved) hm.moved();             // a comment's pin and form follow
  }
  function zoomAt(sx, sy, z2) {
    z2 = clamp(z2, 0.1, 4);
    var wx = (sx - cam.x) / cam.z, wy = (sy - cam.y) / cam.z;
    setCam(sx - wx * z2, sy - wy * z2, z2);
  }
  function zoomStep(dir) {
    var stops = [0.1, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4], z = cam.z, i;
    if (dir > 0) { for (i = 0; i < stops.length && stops[i] <= z + 0.001; i++); z = stops[Math.min(i, stops.length - 1)]; }
    else { for (i = stops.length - 1; i >= 0 && stops[i] >= z - 0.001; i--); z = stops[Math.max(i, 0)]; }
    zoomAt(vw / 2, vh / 2, z);
  }
  function fitAll(now) {
    var rects = items.map(bb), pad = ro ? Math.min(32, vw * 0.06) : Math.min(72, vw * 0.08);
    if (!rects.length) { cam.x = vw / 2; cam.y = vh / 2; cam.z = 1; }
    else { var f = G.fit(rects, vw, vh, pad, ro ? 2 : 1); cam.z = f.zoom; cam.x = f.tx; cam.y = f.ty; }
    if (now) applyCam(); else setCam(cam.x, cam.y, cam.z);
  }
  function fitSelection() {
    var box = union(selItems().map(bb));
    if (!box) return fitAll();
    var f = G.fit([box], vw, vh, Math.min(96, vw * 0.12), 2);
    setCam(f.tx, f.ty, f.zoom);
  }
  /** Bring a box into view (keyboard moves, pasted items) without changing the zoom. */
  function reveal(b) {
    var m = 60, x = cam.x, y = cam.y, l = b.x * cam.z + x, t = b.y * cam.z + y, r = l + b.w * cam.z, bt = t + b.h * cam.z;
    if (r - l > vw - 2 * m) x += vw / 2 - (l + r) / 2; else if (l < m) x += m - l; else if (r > vw - m) x -= r - (vw - m);
    if (bt - t > vh - 2 * m) y += vh / 2 - (t + bt) / 2; else if (t < m) y += m - t; else if (bt > vh - m - 60) y -= bt - (vh - m - 60);
    if (x !== cam.x || y !== cam.y) setCam(x, y, cam.z);
  }
  var store = null, VKEY = "bd-view:" + (C.id || title || "board"), PKEY = "bd-prefs";
  try { store = window.localStorage; store.getItem(PKEY); } catch (e) { store = null; }
  function loadJson(k) { try { return store ? JSON.parse(store.getItem(k) || "null") : null; } catch (e) { return null; } }
  function saveJson(k, v) { try { if (store) store.setItem(k, JSON.stringify(v)); } catch (e) {} }
  var prefs = { draw: "pen", penColor: "ink", widths: {}, shape: "rounded", snapGrid: false };
  (function () { var p = loadJson(PKEY) || {}; for (var k in prefs) if (p[k] && typeof p[k] === typeof prefs[k]) prefs[k] = p[k]; })();
  if (STROKES.indexOf(prefs.penColor) < 0 && !HEX.test(prefs.penColor)) prefs.penColor = "ink";
  var MORE_SHAPES = ["arrow", "section", "table"];     // what the shape tool puts down besides the outlines
  if (MORE_SHAPES.indexOf(prefs.shape) < 0 && G.KINDS.indexOf(prefs.shape) < 0) prefs.shape = "rounded";
  // The pens: [prefs.draw, name, icon, widths (the middle one to begin with)]. All are pen strokes; a highlighter's has highlight: true.
  var PENS = [["pen", T.pen, "pencil", [2, 3, 5]], ["highlight", T.highlighter, "", [12, 16, 24]], ["marker", T.marker, "", [5, 8, 12]],
    ["brush", T.brush, "", [14, 20, 28]], ["eraser", T.eraser, "eraser", null]];
  var HIGHLIGHT_OPACITY = 0.35;
  function penNow() { return PENS.filter(function (x) { return x[0] === prefs.draw; })[0] || PENS[0]; }
  /** A pen's icon: the kit's, or the line it draws. */
  function penIcon(pen) {
    var line = { highlight: [6, 0.45], marker: [2.5, 1], brush: [5, 1] }[pen[0]];
    return line ? '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-linecap="round" aria-hidden="true"><path stroke-width="' + line[0] + '" opacity="' + line[1] + '" d="M3 11C5 3 8 3 8 8s3 5 5-3"/></svg>' : kit.icon(pen[2]);
  }
  function penWidth() { var pen = penNow(), kept = prefs.widths[pen[0]]; return pen[3].indexOf(kept) >= 0 ? kept : pen[3][1]; }
  function savePrefs() { saveJson(PKEY, prefs); }
  var camTimer = null;
  function saveCam() { if (ro) return; clearTimeout(camTimer); camTimer = setTimeout(keepCam, 400); }
  var cams = {};                              // each page's own view, while the board is open
  function viewKey(page) { return page === FIRST_PAGE ? VKEY : VKEY + ":" + page; }
  function keepCam() {
    cams[curPage] = { x: rnd(cam.x), y: rnd(cam.y), z: +cam.z.toFixed(3) };
    if (!ro) saveJson(viewKey(curPage), cams[curPage]);
  }
  /** The page on screen as it was looked at last, else all of it. */
  function openCam() {
    var last = cams[curPage] || (ro ? null : loadJson(viewKey(curPage)));
    if (last && isFinite(last.x + last.y + last.z) && last.z >= 0.05 && last.z <= 4) { cam.x = last.x; cam.y = last.y; cam.z = last.z; applyCam(); }
    else fitAll(true);
  }

  // ------------------------------------------------------------------ drawing the items
  function posCss(b) { return "left:" + b.x + "px;top:" + b.y + "px;width:" + b.w + "px;height:" + b.h + "px;"; }
  function inset(kind, w, h2) {
    var r; try { r = G.shapeInset(kind, w, h2); } catch (e) { r = null; }
    return r && r.w > 0 && r.h > 0 ? r : { x: 12, y: 8, w: Math.max(w - 24, 8), h: Math.max(h2 - 16, 8) };
  }
  /** Where an item's words start: a shape's in the middle, a note's and a bare text's at the left. */
  function alignOf(it) { return it.align || (it.type === "box" ? "center" : "left"); }
  function boxInk(it) { return it.type !== "note" && it.hollow ? strokeOf("ink") : fillOf(it.color, it.type === "note" ? "yellow" : "green").ink; }
  function shapeSvg(it, b) {
    var note = it.type === "note", c = fillOf(it.color, note ? "yellow" : "green");
    var stroke = note || it.stroke === "none" ? "none" : it.stroke ? strokeOf(it.stroke) : it.hollow ? strokeOf("ink") : c.line;
    return '<svg class="bd-shape" viewBox="0 0 ' + b.w + " " + b.h + '" preserveAspectRatio="none" aria-hidden="true"><path d="' + G.shapePath(kindOf(it), b.w, b.h) +
      '" style="fill:' + (it.hollow && !note ? "transparent" : c.bg) + ";stroke:" + stroke + '"/></svg>';
  }
  function txCss(it, b) {
    return posCss(inset(kindOf(it), b.w, b.h)) + "font-size:" + px(it) + "px;text-align:" + alignOf(it) + ";color:" + boxInk(it);
  }
  function vec(inner) { return '<svg class="bd-vec" aria-hidden="true">' + inner + "</svg>"; }
  function imgSrc(src) {
    if (typeof src !== "string") return "";
    if (/^data:image\/(png|jpeg|webp);base64,/i.test(src)) return src;
    return kit.fileUrl(src) || (/^[\w][\w./ -]*$/.test(src) && src.indexOf("..") < 0 ? src : "");
  }
  /** A drawing as a picture: an <img> knows no currentColor, so the board's ink goes in as its value. */
  function drawingUri(svg) { return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(String(svg).replace(/currentColor/gi, solidColour(strokeOf("ink")))); }
  function headDir(pts, atStart) { // the unit direction the line arrives with at that end
    var a = atStart ? pts[1] : pts[pts.length - 2], b = atStart ? pts[0] : pts[pts.length - 1];
    if (!a || !b) return { x: 1, y: 0 };
    var dx = b[0] - a[0], dy = b[1] - a[1], l = Math.sqrt(dx * dx + dy * dy) || 1;
    return { x: dx / l, y: dy / l };
  }
  function arrowWidth(a) { return a.width > 0 && a.width !== 2 ? a.width : 1.8; }
  /** An arrow's heads as drawn: [{circle, d}]. */
  function headPaths(a, r) {
    var hs = Array.isArray(a.heads) ? a.heads : ["none", "arrow"], pts = r.pts || [], out = [];
    [0, 1].forEach(function (i) {
      var k = hs[i];
      if (k !== "arrow" && k !== "circle") return;
      var d = "";
      try { d = G.headPath(k, i ? pts[pts.length - 1] : pts[0], headDir(pts, !i), 6 + 2 * arrowWidth(a)) || ""; } catch (e) {}
      out.push({ circle: k === "circle", d: d });
    });
    return out;
  }
  /** What an arrow's element is built from; the same again: only its route changed (moveArrow). */
  function arrowLook(a) { return JSON.stringify([a.dash, a.color, a.width, a.heads, a.label, lblFor === a.id]); }
  function moveArrow(a, el) {
    var r = routeOf(a), paths = el.firstChild.children, at = r.labelAt || r.mid || { x: 0, y: 0 }, label = el.querySelector(".bd-albl");
    [r.d, r.d].concat(headPaths(a, r).map(function (hd) { return hd.d; })).forEach(function (d, i) { paths[i].setAttribute("d", d); });
    if (label) { label.style.left = at.x + "px"; label.style.top = at.y + "px"; }
  }
  var BUILD = {
    box: function (it) {
      var b = bb(it), el = h("div", { "class": it.type === "note" ? "bd-note" : "bd-box", html: shapeSvg(it, b) });
      el.style.cssText = posCss(b);
      var tx = h("div", { "class": "bd-tx", html: rich(it.text) });
      tx.style.cssText = txCss(it, b);
      el.appendChild(tx);
      return el;
    },
    text: function (it) {
      var b = bb(it), el = h("div", { "class": "bd-text bd-s-" + (it.size || "body") });
      el.style.cssText = "left:" + b.x + "px;top:" + b.y + "px;width:" + b.w + "px;min-height:" + b.h + "px;font-size:" + px(it) + "px;text-align:" +
        (it.align || "left") + ";color:" + strokeOf(it.color) + (it.w ? "" : ";white-space:pre");
      el.appendChild(h("div", { "class": "bd-tx", html: rich(it.text) }));
      return el;
    },
    section: function (it) {
      var b = bb(it), c = fillOf(it.color, "gray"), el = h("div", { "class": "bd-section" });
      el.style.cssText = posCss(b) + "--bd-c:" + c.bg + ";--bd-cl:" + c.line + ";--bd-ci:" + c.ink;
      el.innerHTML = '<svg class="bd-shape" aria-hidden="true"><rect class="bd-sfill" width="100%" height="100%" rx="10"/><rect class="bd-shit" width="100%" height="100%" rx="10"/></svg>';
      el.appendChild(h("div", { "class": "bd-stitle bd-tx", text: plain(it.text) }));
      return el;
    },
    table: function (it) {
      var lay = G.tableLayout(it), rows = Array.isArray(it.rows) ? it.rows : [], el = h("div", { "class": "bd-table" });
      el.style.cssText = posCss({ x: it.x, y: it.y, w: lay.w, h: lay.h });
      var s = '<table role="presentation"><colgroup>' + lay.colw.map(function (w) { return '<col style="width:' + w + 'px">'; }).join("") + "</colgroup>";
      rows.forEach(function (row, r) {
        s += '<tr style="height:' + lay.rowh[r] + 'px">';
        for (var c = 0; c < lay.colw.length; c++) {
          var t = row && row[c] != null ? String(row[c]) : "";
          s += (r ? "<td" : "<th") + ' data-r="' + r + '" data-c="' + c + '"><div class="bd-cell">' + inline(t).replace(/\n/g, "<br>") + "</div>" + (r ? "</td>" : "</th>");
        }
        s += "</tr>";
      });
      el.innerHTML = s + "</table>";
      return el;
    },
    image: function (it) {
      var el = h("div", { "class": "bd-image" }), src = imgSrc(it.src);
      el.style.cssText = posCss(bb(it));
      if (src) el.appendChild(h("img", { src: src, alt: "", draggable: "false" }));
      return el;
    },
    drawing: function (it) {
      // The server sanitised the SVG; as an <img> nothing in it could run anyway.
      var el = h("div", { "class": "bd-image bd-drawing" });
      el.style.cssText = posCss(bb(it));
      if (typeof it.svg === "string" && it.svg) el.appendChild(h("img", { src: drawingUri(it.svg), alt: "", draggable: "false" }));
      return el;
    },
    pen: function (it) {
      var d = ""; try { d = G.penPath(it.points || [], it.x, it.y) || ""; } catch (e) {}
      var el = h("div", { "class": it.highlight ? "bd-pen bd-hl" : "bd-pen" });
      el.innerHTML = vec('<path class="bd-ahit" d="' + d + '" style="--bd-pw:' + clamp(+it.width || 3, 1, 40) + 'px"/><path class="bd-pline" d="' + d + '" style="stroke:' + strokeOf(it.color) + ";stroke-width:" + clamp(+it.width || 3, 1, 40) + '"/>');
      return el;
    },
    arrow: function (a) {
      var r = routeOf(a), el = h("div", { "class": "bd-arrow" + (a.dash ? " bd-dash" : "") });
      el.style.color = strokeOf(a.color);
      if (a.width) el.style.setProperty("--bd-aw", arrowWidth(a));
      el.innerHTML = vec('<path class="bd-ahit" d="' + r.d + '"/><path class="bd-aline" d="' + r.d + '"/>' +
        headPaths(a, r).map(function (hd) { return '<path class="bd-ahead' + (hd.circle ? " bd-acirc" : "") + '" d="' + hd.d + '"/>'; }).join(""));
      if (a.label || lblFor === a.id) {
        var at = r.labelAt || r.mid || { x: 0, y: 0 }, lb = h("div", { "class": "bd-albl", html: inline(a.label || "") });
        lb.style.cssText = "left:" + at.x + "px;top:" + at.y + "px";
        el.appendChild(lb);
      }
      return el;
    },
    embed: function (it, n) { return buildEmbed(it, n); }
  };
  BUILD.note = BUILD.box;
  /** Draw (or draw again) one item. An item being typed in keeps its editor; an embed keeps its frame. */
  function draw(it) {
    var n = nd(it.id), old = n.el, el;
    n.dirty = false; n.off = false;
    if (it.type === "embed" && old && n.html === it.html && !C.thumb) { updateEmbed(it, n); el = old; }
    else if (ed && ed.id === it.id && old && ed.kind === "text") { reshape(it); el = old; }
    else if (ed && ed.id === it.id && old) el = old;      // a cell or a label being typed: as it is until the typing ends
    else if (it.type === "arrow" && old && n.look === arrowLook(it)) { moveArrow(it, old); el = old; }
    else {
      try { el = BUILD[it.type](it, n); } catch (e) { el = h("div", {}); }
      el.classList.add("bd-it");
      el.setAttribute("data-id", it.id);
      // what a comment pick on it is titled (its words follow: "Sticky note · Six weeks")
      el.setAttribute("data-comment-label", { note: T.sticky, text: T.text, section: T.section, image: T.image, arrow: T.arrow, pen: T.pen,
        table: T.table, embed: T.embed }[it.type] || T.shape);
      // drawn as one: its words are not a part of their own (a table's cells and an embed's page are)
      if (it.type !== "table" && it.type !== "embed") el.setAttribute("data-comment-whole", "");
      // a section is ground the others lie on: a comment's pin may lie on it too (bridge.js blocked)
      if (it.type === "section") el.setAttribute("data-comment-under", "");
      world.insertBefore(el, old || draftSvg);
      if (old) retire(old);
      n.el = el;
      if (it.type === "arrow") n.look = arrowLook(it);
    }
    el.classList.remove("bd-off");
    el.style.zIndex = n.z = zOf[it.id];
    el.classList.toggle("bd-locked", !!it.locked);
    el.classList.toggle("bd-sel", sel.indexOf(it.id) >= 0);
    el.classList.toggle("bd-found", !!found[it.id]);
    if (interact === it.id) el.classList.add("bd-live");
  }
  // Chrome ends the run of typing its Ctrl+Z takes back when a node goes from the page, wherever it is. While
  // someone types a node no longer wanted is hidden, and goes when the typing ends.
  var retired = [];
  function retire(el) {
    if (!ed) { el.remove(); return; }
    el.style.display = "none"; el.removeAttribute("data-id"); el.classList.remove("bd-it");
    retired.push(el);
  }
  function clearRetired() { retired.forEach(function (el) { el.remove(); }); retired = []; }
  /** An item whose text is being typed: its box and outline follow, the editor stays. */
  function reshape(it) {
    var n = nd(it.id), el = n.el, b = bb(it);
    if (!el) return;
    if (it.type === "text") { el.style.left = b.x + "px"; el.style.top = b.y + "px"; el.style.width = b.w + "px"; el.style.minHeight = b.h + "px"; return; }
    el.style.left = b.x + "px"; el.style.top = b.y + "px"; el.style.width = b.w + "px"; el.style.height = b.h + "px";
    if (it.type === "section") return;
    var sv = el.querySelector(".bd-shape"), tx = el.querySelector(".bd-tx");
    if (sv) { sv.setAttribute("viewBox", "0 0 " + b.w + " " + b.h); sv.firstChild.setAttribute("d", G.shapePath(kindOf(it), b.w, b.h)); }
    if (tx) { var i = inset(kindOf(it), b.w, b.h); tx.style.left = i.x + "px"; tx.style.top = i.y + "px"; tx.style.width = i.w + "px"; tx.style.height = i.h + "px"; }
  }
  /** Only where it is (a drag): no rebuild for the boxed kinds. */
  function place(it) {
    var n = nd(it.id);
    n.b = null;
    if (!n.el || n.off) { n.dirty = true; return; }
    if (it.type === "pen" || it.type === "arrow") { n.r = null; draw(it); return; }
    var b = bb(it);
    n.el.style.left = b.x + "px"; n.el.style.top = b.y + "px";
  }
  var cullRaf = 0;
  function cullSoon() { if (!cullRaf) cullRaf = requestAnimationFrame(function () { cullRaf = 0; cull(); drawUi(); }); }
  /** Build what came into view, hide what left it, redraw what changed. */
  var inView = [];                            // the items on screen or near it, as cull last saw them
  function cull() {
    inView = [];
    var m = 240 / cam.z, vr = { x: -cam.x / cam.z - m, y: -cam.y / cam.z - m, w: vw / cam.z + 2 * m, h: vh / cam.z + 2 * m };
    for (var i = 0; i < items.length; i++) {
      var it = items[i], n = nd(it.id), b = bb(it);
      var on = (b.x <= vr.x + vr.w && b.x + b.w >= vr.x && b.y <= vr.y + vr.h && b.y + b.h >= vr.y) || (ed && ed.id === it.id) || interact === it.id;
      if (on) inView.push(it);
      if (on) { if (!n.el || n.dirty) draw(it); else if (n.off) { n.el.classList.remove("bd-off"); n.off = false; } }
      else if (n.el && !n.off) { n.el.classList.add("bd-off"); n.off = true; }
    }
  }
  function touched(ids) { ids.forEach(inval); }
  function dropNode(id) {
    var n = N[id];
    if (n && n.el) retire(n.el);
    if (n && n.routedBox) leftBoxes.push(n.routedBox);
    if (n && n.nonce) delete embeds[n.nonce];
    delete N[id];
  }
  function resetNodes() { Object.keys(N).forEach(dropNode); N = {}; leftBoxes = []; }
  function zSync() { items.forEach(function (it) { var n = N[it.id]; if (n && n.el && n.z !== zOf[it.id]) n.el.style.zIndex = n.z = zOf[it.id]; }); }
  function glow(ids) {
    ids.forEach(function (id) {
      var n = N[id];
      if (!n || !n.el) return;
      n.el.classList.remove("bd-glow"); void n.el.offsetWidth; n.el.classList.add("bd-glow");
      setTimeout(function () { if (n.el) n.el.classList.remove("bd-glow"); }, 2000);
    });
  }

  // ------------------------------------------------------------------ embeds: a sandboxed frame that keeps a small state on the board
  var embeds = {};   // nonce -> item id
  function embedDoc(it, nonce) {
    var st = it.state && typeof it.state === "object" ? it.state : {};
    // boardEmbed inside the frame: load() gives the saved state (also usable as a promise), save(object)
    // stores it on the board, onLoad(fn) runs with the state now and whenever another copy saved.
    var shim = "(function(){var N=" + JSON.stringify(nonce) + ",st=" + JSON.stringify(st).replace(/</g, "\\u003c") + ",cbs=[];" +
      "function out(){var o=JSON.parse(JSON.stringify(st||{}));Object.defineProperty(o,'then',{value:function(f){var c=JSON.parse(JSON.stringify(st||{}));return Promise.resolve(c).then(f)}});return o}" +
      "window.boardEmbed={load:out,save:function(o){try{st=JSON.parse(JSON.stringify(o||{}))}catch(e){return}parent.postMessage({boardEmbed:N,t:'save',state:st},'*')}," +
      "onLoad:function(f){if(typeof f!=='function')return;cbs.push(f);setTimeout(function(){try{f(JSON.parse(JSON.stringify(st||{})))}catch(e){}},0)}};" +
      "addEventListener('message',function(e){var d=e.data;if(!d||d.boardEmbed!==N||e.source!==parent)return;if(d.t==='state'){st=d.state||{};cbs.forEach(function(f){try{f(JSON.parse(JSON.stringify(st)))}catch(x){}})}});" +
      "addEventListener('keydown',function(e){if(e.key==='Escape')parent.postMessage({boardEmbed:N,t:'esc'},'*')});})();";
    return '<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data:">' +
      // an embed is a small page of its own: light paper in either theme, like a picture, so the colours it was written with hold
      '<meta name="color-scheme" content="light"><style>html,body{margin:0}body{font:14px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;padding:12px;box-sizing:border-box;color:#1b1f24;background:#fff}</style>' +
      "<script>" + shim + "</" + "script></head><body>" + String(it.html || "") + "</body></html>";
  }
  function buildEmbed(it, n) {
    var el = h("div", { "class": "bd-embed" });
    el.style.cssText = posCss(bb(it));
    el.appendChild(h("div", { "class": "bd-etab", text: it.title || T.embed, title: T.interactHint }));
    if (n.nonce) delete embeds[n.nonce];
    n.html = it.html; n.state = JSON.stringify(it.state || {});
    if (C.thumb) { el.appendChild(h("div", { "class": "bd-ebody bd-eph", text: it.title || T.embed })); return el; }
    n.nonce = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
    embeds[n.nonce] = it.id;
    var fr = h("iframe", { "class": "bd-ebody", sandbox: "allow-scripts", title: it.title || T.embed, referrerpolicy: "no-referrer", tabindex: "-1" });
    fr.srcdoc = embedDoc(it, n.nonce);
    n.frame = fr;
    el.append(fr, h("div", { "class": "bd-shield" }));
    return el;
  }
  function updateEmbed(it, n) {
    var el = n.el, b = bb(it), tab = el.querySelector(".bd-etab");
    el.style.left = b.x + "px"; el.style.top = b.y + "px"; el.style.width = b.w + "px"; el.style.height = b.h + "px";
    if (tab) tab.textContent = it.title || T.embed;
    var s = JSON.stringify(it.state || {});
    if (s !== n.state) { n.state = s; try { n.frame.contentWindow.postMessage({ boardEmbed: n.nonce, t: "state", state: it.state || {} }, "*"); } catch (e) {} }
  }
  var stateTimers = {};
  window.addEventListener("message", function (e) {
    var d = e.data;
    if (!d || typeof d.boardEmbed !== "string") return;
    var id = embeds[d.boardEmbed], it = id && byId[id], n = id && N[id];
    if (!it || !n || !n.frame || e.source !== n.frame.contentWindow) return;
    if (d.t === "esc") { if (interact === id) { setInteract(null); view.focus({ preventScroll: true }); } return; }
    if (d.t !== "save" || !d.state || typeof d.state !== "object" || Array.isArray(d.state)) return;
    var s; try { s = JSON.stringify(d.state); } catch (x) { return; }
    if (s === n.state) return;
    if (s.length > 16000) { if (!n.tooBig) kit.toast(T.stateBig, 0, "error"); n.tooBig = true; return; }
    n.tooBig = false;
    it.state = JSON.parse(s); n.state = s;
    if (!canEdit()) return;
    clearTimeout(stateTimers[id]);
    stateTimers[id] = setTimeout(function () { sendState(id); }, 200);
  });
  function sendState(id) {
    clearTimeout(stateTimers[id]); delete stateTimers[id];
    if (byId[id]) queue([{ op: "state", id: id, state: clone(byId[id].state) }]);
  }
  function setInteract(id) {
    if (interact === id) return;
    var o = interact && N[interact];
    if (o && o.el) o.el.classList.remove("bd-live");
    interact = id;
    var n = id && N[id];
    if (n && n.el) { n.el.classList.add("bd-live"); try { n.frame.focus(); } catch (e) {} }
  }

  // ------------------------------------------------------------------ edits: applied here at once, sent as ops, undone as inverse ops
  var undoS = [], redoS = [], needPull = false, pulling = false;
  var ownAt = {}, hermesActive = false;
  function own(id) { ownAt[id] = Date.now(); }
  function shiftArrow(a, dx, dy) {
    ["from", "to"].forEach(function (k) { if (Array.isArray(a[k])) a[k] = [a[k][0] + dx, a[k][1] + dy]; });
    if (Array.isArray(a.via)) a.via = a.via.map(function (p) { return [p[0] + dx, p[1] + dy]; });
  }
  /** One op on the local board. Returns the ids to draw again. */
  function applyLocal(op) {
    var out = [], it;
    if (op.op === "add") {
      // as the server does it: an item with `at` goes back to that place in the z-order (in rising order), the rest on top
      var spots = [];
      (op.items || []).forEach(function (raw) {
        if (!raw || byId[raw.id] || allItems.length >= MAX_ITEMS) return;
        var c = clone(raw), at = c.at;
        delete c.at;
        byId[c.id] = c; out.push(c.id);
        if (typeof at === "number") spots.push([at, spots.length, c]); else allItems.push(c);
      });
      spots.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; }).forEach(function (s) { allItems.splice(Math.min(s[0], allItems.length), 0, s[2]); });
      index();
    } else if (op.op === "set") {
      it = byId[op.id];
      if (!it) return out;
      for (var k in op) { if (k === "op" || k === "id" || k === "with" || k === "cell") continue; if (op[k] === null) delete it[k]; else it[k] = clone(op[k]); }
      if (it.type === "arrow") aIdx = null;
      out.push(it.id);
    } else if (op.op === "move") {
      (op.ids || []).forEach(function (id) {
        var m = byId[id];
        if (!m) return;
        if (m.type === "arrow") shiftArrow(m, op.dx, op.dy); else { m.x += op.dx; m.y += op.dy; }
        if (op.page) { putOn(m, op.page); if (op.page !== curPage) dropNode(id); }
        out.push(id);
      });
      if (op.page) { index(); zSync(); sel = sel.filter(shown); }
    } else if (op.op === "delete") {
      var gone = {};
      (op.ids || []).forEach(function (id) { if (byId[id]) { gone[id] = 1; arrowsAt(id).forEach(function (a) { gone[a.id] = 1; }); } });
      allItems = allItems.filter(function (x) { return !gone[x.id]; });
      Object.keys(gone).forEach(function (id) { if (ed && ed.id === id) dropEdit(); if (interact === id) interact = null; dropNode(id); delete fresh[id]; });
      sel = sel.filter(function (id) { return !gone[id]; });
      index();
    } else if (op.op === "order") {
      var set = {};                                   // as the server does it: the named items keep their order among themselves
      (op.ids || []).forEach(function (id) { set[id] = 1; });
      var rest = allItems.filter(function (x) { return !set[x.id]; }), mv = allItems.filter(function (x) { return set[x.id]; });
      allItems = op.to === "back" ? mv.concat(rest) : rest.concat(mv);
      index(); zSync();
    } else if (op.op === "state") {
      it = byId[op.id];
      if (it) { it.state = clone(op.state); out.push(it.id); }
    } else if (op.op === "title") { title = String(op.title || "");
    } else if (op.op === "page") {
      var page = pageById(op.id);
      if (!page) pages.push(page = { id: op.id, name: "" });
      if (op.name != null) page.name = op.name;
      if (op.at != null) { pages.splice(pages.indexOf(page), 1); pages.splice(op.at, 0, page); }
      drawPages();
    } else if (op.op === "delete_page") {
      var place = pagePlace(op.id);
      if (place >= 0 && pages.length > 1 && !onPage(op.id).length) { pages.splice(place, 1); if (op.id === curPage) showPage(pages[Math.max(0, place - 1)].id); else drawPages(); }
    }
    return out;
  }
  function ownIds(ops) {
    ops.forEach(function (op) { if (op.id) own(op.id); (op.ids || []).forEach(own); (op.items || []).forEach(function (x) { if (x && x.id) own(x.id); }); });
  }
  /** One step of the user: fwd is applied and sent, inv is what undo sends. `applied`: the board already shows it (a drag). */
  function doEdit(fwd, inv, applied) {
    if (nudgeAcc) nudgeEnd();                         // the arrow keys' move came first: sent, and undone, before this
    if (!canEdit() || !fwd.length) return false;
    if (!applied) { var ids = []; fwd.forEach(function (op) { ids = ids.concat(applyLocal(op)); }); touched(ids); }
    if (inv) { undoS.push({ fwd: fwd, inv: inv, at: clock, page: curPage }); if (undoS.length > 100) undoS.shift(); redoS = []; }
    queue(fwd);
    afterChange();
    return true;
  }
  function replay(ops) {
    var ids = [];
    ops.forEach(function (op) { ids = ids.concat(applyLocal(op)); });
    touched(ids);
    sel = sel.filter(shown);
    queue(ops);
    afterChange();
    return ids;
  }
  // What Hermes changed since an edit is never taken back by undoing it, nor by sending it again: of every item
  // the page remembers when Hermes last set each field ("*": all), on a clock that ticks with each such news.
  var clock = 1, hermesSet = {}, hermesSetAll = 0;
  function noteTheirs(r) {
    if (r.since === "unavailable") { hermesSetAll = ++clock; return; }
    if (!r.theirs) return;
    clock++;
    Object.keys(r.theirs).forEach(function (id) {
      var set = hermesSet[id] = hermesSet[id] || {}, fields = r.theirs[id];
      (fields === "*" ? ["*"] : fields).forEach(function (f) { set[f] = clock; });
    });
  }
  function theirsSince(id, at, field) {
    var set = hermesSet[id] || {};
    if (hermesSetAll > at || set["*"] > at) return true;
    return field ? set[field] > at : Object.keys(set).some(function (f) { return f !== "z" && set[f] > at; });
  }
  /** The ops without what would write over Hermes' changes since `at`. */
  function besideHermes(ops, at) {
    var out = [];
    ops.forEach(function (op) {
      var c = clone(op), any = false;
      if (op.op === "set") {
        if (op.cell && theirsSince(op.id, at, "rows")) c.rows = cellAgain(c);   // the one cell typed in, into Hermes' table
        for (var k in op) {
          if (k === "op" || k === "id" || k === "cell") continue;
          // a height goes with the text it was made for
          if (c[k] === undefined || (!op.cell && theirsSince(op.id, at, k)) || (k === "h" && "text" in op && theirsSince(op.id, at, "text"))) delete c[k];
          else any = true;
        }
      } else if (op.op === "state") any = !theirsSince(op.id, at, "state");
      else if (op.op === "tidy") any = !op.ids.some(function (id) { return theirsSince(id, at, "x"); });
      else if (op.op === "move" || op.op === "delete") {
        c.ids = op.ids.filter(function (id) {
          if (op.op === "move") return !["x", "y", "from", "to", "via", "page"].some(function (f) { return theirsSince(id, at, f); });
          return !theirsSince(id, at) && !arrowsAt(id).some(function (a) { return op.ids.indexOf(a.id) < 0 && theirsSince(a.id, at, "*"); });
        });
        any = c.ids.length > 0;
      } else if (op.op === "page") {
        ["name", "at"].forEach(function (f) { if (pageById(op.id) && theirsSince(PAGE_MARK + op.id, at, f)) delete c[f]; });
        any = c.name != null || c.at != null;
      } else any = true;
      if (any) out.push(c);
    });
    return out;
  }
  /** The table's rows as they are now with an op's one cell in them; undefined: that cell is not what the op knew. */
  function cellAgain(op) {
    var it = byId[op.id], cell = op.cell, to = it && cellAfter(cell.from, it.rows, cell.r, cell.c);
    if (!to || cellText(it, to.r, to.c) !== String((cell.from[cell.r] || [])[cell.c] || "")) return undefined;
    var rows = withCell(it.rows, to.r, to.c, op.rows[cell.r][cell.c]);
    cell.from = it.rows; cell.r = to.r; cell.c = to.c;
    return rows;
  }
  /** The ops that still have something to act on: items and pages that are there, adds of those that are not. */
  function doable(ops) {
    var here = {}, out = [];                          // each item's page
    allItems.forEach(function (it) { here[it.id] = pageOf(it); });
    ops.forEach(function (op) {
      var c = clone(op);
      if (op.op === "add") {
        c.items = op.items.filter(function (it) { return !here[it.id]; });
        c.items.forEach(function (it) { here[it.id] = pageOf(it); });
        c.items = c.items.filter(function (it) { return it.type !== "arrow" || [it.from, it.to].every(function (e) { return typeof e !== "string" || here[e] === pageOf(it); }); });
        if (c.items.length) out.push(c);
      } else if (op.ids) {
        c.ids = op.ids.filter(function (id) { return here[id]; });
        if (c.ids.length) out.push(c);
        // gone with their arrows: an add after it in the same step may bring the same ids back (turnInto)
        if (op.op === "delete") c.ids.forEach(function (id) { delete here[id]; arrowsAt(id).forEach(function (a) { delete here[a.id]; }); });
        if (op.op === "move" && op.page) c.ids.forEach(function (id) { here[id] = op.page; });
      }
      else if (op.op === "page") { if (pageById(op.id) || (op.name != null && op.at != null)) out.push(c); }
      else if (op.op === "delete_page") { if (pageById(op.id) && !Object.keys(here).some(function (id) { return here[id] === op.id; })) out.push(c); }
      else if (!op.id || here[op.id]) out.push(c);
    });
    return out;
  }
  /** The words the ops put on the board: {id: {field: words}}, the last ones of each field.
   *  shortcut: a table's rows sent without `cell` (find and replace, rows moved) tell no words, name the cells there when that is missed. */
  function wordsOf(ops) {
    var found = {};
    function take(id, field, text) { if (typeof text === "string") (found[id] = found[id] || {})[field] = text; }
    function takeAll(id, from) { ["text", "label", "title", "name"].forEach(function (field) { take(id, field, from[field]); }); }
    ops.forEach(function (op) {
      if (op.op === "add") op.items.forEach(function (it) {
        takeAll(it.id, it);
        (it.rows || []).forEach(function (row, r) { row.forEach(function (text, c) { take(it.id, r + "," + c, text); }); });
      });
      else if (op.op === "set") { takeAll(op.id, op); if (op.cell && op.rows) take(op.id, op.cell.r + "," + op.cell.c, op.rows[op.cell.r][op.cell.c]); }
      else if (op.op === "page") take(PAGE_MARK + op.id, "name", op.name);
      else if (op.op === "delete") op.ids.forEach(function (id) { delete found[id]; });
      else if (op.op === "delete_page") delete found[PAGE_MARK + op.id];
    });
    return found;
  }
  /** After the ops were done as far as they could be: their words that are not on the board are kept to be copied. */
  function keepLost(ops) {
    var wanted = wordsOf(ops), lost = [];
    var here = wordsOf([{ op: "add", items: allItems }].concat(pages.map(function (page) { return { op: "page", id: page.id, name: page.name }; })));
    Object.keys(wanted).forEach(function (id) {
      var now = Object.values(here[id] || {});
      Object.values(wanted[id]).forEach(function (text) {
        var typing = ed && ed.id === id && ed.ta.value.indexOf(text) >= 0;
        if (now.indexOf(text) < 0 && !typing) lost.push(text);
      });
    });
    showLost(lost);
  }
  /** The part of the words a field can hold. No field stops taking them (no maxlength: that cuts a paste without a
   *  word): what is over is cut here when they are taken, which is said, and all of them stay on the card. */
  function fitting(text, most, room) {          // `room`: what is left of `most` beside the words already there
    if (room == null) room = most;
    if (text.length <= room) return text;
    kit.toast(fill(T.tooLong, { n: most.toLocaleString(kit.locale()) }), 0, "error");
    showLost([text]);
    return text.slice(0, room).replace(/[\uD800-\uDBFF]$/, "");   // (never half of an emoji)
  }
  /** Words pasted or dropped into a field that holds fewer: cut before they get in. A field with hundreds of thousands of
   *  characters stops the page for seconds, more so while a screen reader is on. */
  function pasteWhatFits(e) {
    var field = e.target, most = ed && field === ed.ta ? (ed.kind === "label" ? MAX_LABEL : MAX_TEXT) : naming && field.matches(".bd-pagein") ? MAX_PAGE_NAME : 0;
    var text = e.type === "paste" ? e.clipboardData && e.clipboardData.getData("text/plain") : e.inputType === "insertFromDrop" && e.data;
    if (!most || !text) return;
    text = text.replace(/\r/g, "");
    var room = Math.max(0, most - field.value.length + field.selectionEnd - field.selectionStart);
    if (text.length <= room) return;
    e.preventDefault();
    var part = fitting(text, most, room);
    if (part) document.execCommand("insertText", false, part);   // (as typed: the browser's own undo takes it back)
  }
  document.addEventListener("paste", pasteWhatFits);
  document.addEventListener("beforeinput", pasteWhatFits);
  var lostWords = [], lostEl = null, LOST_SHOWN = 1000;
  /** Words that found no place: on a card of their own until copied or closed (a toast is cut short, and the next one replaces it). */
  function showLost(words) {
    words = words.filter(function (text) { return text.trim(); });
    if (!words.length) return;
    words.forEach(function (text) {
      if (lostWords.some(function (kept) { return kept.indexOf(text) >= 0; })) return;
      lostWords = lostWords.filter(function (kept) { return text.indexOf(kept) < 0; }).concat(text);
    });
    if (lostEl) lostEl.remove();
    var all = lostWords.join("\n");
    function close() { lostWords = []; lostEl.remove(); lostEl = null; keepDrafts(); }
    lostEl = h("div", { "class": "bd-lost", role: "alert" }, [h("p", { text: T.lostWords }), h("pre", { tabindex: "0", text: all.length > LOST_SHOWN ? all.slice(0, LOST_SHOWN) + "\u2026" : all }),
      h("button", { type: "button", "class": "kit-btn", text: T.copy, onclick: function () { kit.copy(all).then(close, function () {}); } }),
      h("button", { type: "button", "class": "kit-btn", text: T.close, onclick: close })]);
    document.body.appendChild(lostEl);
    keepDrafts();
  }
  /** One step back (or forward again): only what Hermes left alone since; the rest stays, and is said. */
  function goBack(from, to, back) {
    endEdit(); nudgeEnd();
    if (!canEdit() || !from.length) return;
    var step = from.pop();
    showPage(step.page);                              // where it was done
    var ops = doable(besideHermes(step[back], step.at));
    var whole = same(ops, clone(step[back]));
    if (!whole) kit.toast(T.undoKept);
    if (!ops.length) return keepLost(step[back]);
    var ids = replay(ops);
    if (!whole) keepLost(step[back]);
    var made = ops.filter(function (op) { return op.op === "page" && op.name != null && op.at != null; })[0];
    to.push(step);
    if (made) showPage(made.id);
    pickAfter(ids);
  }
  function undo() { goBack(undoS, redoS, "inv"); }
  function redo() { goBack(redoS, undoS, "fwd"); }
  function pickAfter(ids) { ids = ids.filter(shown); if (ids.length && ids.length <= 40) { sel = ids; selChanged(); } }
  /** After the board changed: draw, handles, toolbar. */
  var changes = 0;                            // how often it changed: what was worked out from the board holds till the next one
  function afterChange() {
    changes++;
    reroute(); cull(); if (!ed) drawCtx(); drawUi(); sendView();
    if (mode && !modeHolds()) endMode();
    if (finder && finder.isOpen()) finder.refresh();
  }
  // Words typed that are not the board's, kept over a reload: what is searched for, what found no place (showLost).
  var drafts = {}, keptDrafts = "{}";
  /** The page may go any moment: every word being typed is taken as if the person had pressed elsewhere. */
  function settleTyping() {
    endEdit(); nudgeEnd();
    if (naming) naming.end(true);
    if (document.activeElement) document.activeElement.blur();   // a width typed in a popover
    keepDrafts();
  }
  function keepDrafts() {
    var now = {}, find = finder.isOpen() ? Array.prototype.map.call(finder.el.querySelectorAll("input"), function (field) { return field.value; }) : drafts.find;
    if (find && find.join("")) now.find = find;
    if (lostWords.length) now.lost = lostWords;
    if (!hm.storage || JSON.stringify(now) === keptDrafts) return;
    keptDrafts = JSON.stringify(now);
    hm.storage.set("drafts", now).catch(function () {});
  }
  // Saving. What is not sent yet waits in `pend`; one batch at a time is on its way (`sending`) and stays there
  // until the server answered it: no answer (Hermes away, a full disk) sends the same batch again, later and
  // later, under the same `cid` (boards.apply answers one that did land instead of applying it twice).
  var pend = [], sending = null, chain = Promise.resolve(), flushTimer = null;
  var PAGE = Math.random().toString(36).slice(2, 10), batches = 0, BATCH_OPS = 400, ANSWER_MS = 30000;
  var stuck = 0, wasStuck = false, retryTimer = null;   // how often in a row no answer came
  var singly = 0, refusals = 0;                // ops left to send one by one after a batch was refused; those refused
  var goneAt = null;                           // the revision a batch named a gone item on
  var refusedOps = [];                         // the same, till the board was read again without them
  function queue(ops) {
    if (!live || !ops.length) return;
    ownIds(ops);
    pend.push.apply(pend, clone(ops));
    clearTimeout(flushTimer);
    flushTimer = setTimeout(flush, 120);
  }
  var PLAIN_OPS = { set: 1, move: 1, order: 1, state: 1, title: 1, page: 1 };
  /** Send what waits. Resolves when all is saved, or when it is clear that it is not for now. */
  function flush() {
    clearTimeout(flushTimer); flushTimer = null;
    if (!sending && pend.length) {
      sending = { cid: PAGE + "-" + (++batches), ops: pend.splice(0, singly ? 1 : BATCH_OPS) };
      chain = deliver(sending);
    }
    return chain;
  }
  function wire(b) {
    var ops = b.ops.map(function (op) { var c = {}; for (var k in op) if (k !== "cell") c[k] = op[k]; return c; });
    ops[0].cid = b.cid;
    return ops;
  }
  function post(b) { return hm.board.edit(wire(b), rev); }
  // The field open beside an editor (a page's name, a link, a number): the ops that taking what is in it now would make.
  var openField = null;
  function typedOps() { return canEdit() ? [].concat(typedOp() || [], openField ? openField() : []) : []; }
  /** The op the end of the typing would make of the words typed now, or null. */
  function typedOp(as) {                       // `as`: as if these were typed
    var it = ed && canEdit() && byId[ed.id], words = it && (as || ed.ta.value);
    if (!it || words === (ed.last != null ? ed.last : ed.orig)) return null;
    if (ed.kind === "cell") return { op: "set", id: it.id, rows: withCell(it.rows || [], ed.r, ed.c, words.slice(0, MAX_TEXT)) };
    if (ed.kind === "label") return { op: "set", id: it.id, label: words.trim().slice(0, MAX_LABEL) || null };
    words = (ed.one ? words.replace(/\n/g, " ") : words).replace(/\s+$/, "").slice(0, MAX_TEXT);
    if (!fresh[it.id]) return { op: "set", id: it.id, text: words };
    return words ? { op: "add", items: [Object.assign(clone(it), { text: words })] } : null;
  }
  /** Every batch not answered yet, under the cid it goes by, for the host to hold. */
  function unsent() {
    var ops = pend.concat(typedOps()), waits = sending && sending.ops.length ? [sending] : [];
    for (var i = 0; i * BATCH_OPS < ops.length; i++) waits.push({ cid: PAGE + "-" + (batches + 1 + i), ops: ops.slice(i * BATCH_OPS, (i + 1) * BATCH_OPS) });
    return waits.map(function (b) { return { op: "board.edit", args: { ops: wire(b), base_rev: rev } }; });
  }
  function inTime(answer) {
    return Promise.race([answer, new Promise(function (_, reject) { setTimeout(function () { reject(new Error("no answer")); }, ANSWER_MS); })]);
  }
  function deliver(b) {
    if (b.stale) return rebase(b);
    var base = rev;
    return inTime(post(b)).then(function (r) {
      if (r && r.conflict) { b.stale = true; kit.toast(T.conflict, 0, "error"); return rebase(b); }
      // An item the batch names is gone (deleted in another window): what can still be done is done on the board as it
      // is. Gone again on that same board: the batch goes the way of any other the server can not take.
      if (r && r.gone && goneAt !== rev) { goneAt = rev; b.stale = true; return rebase(b); }
      if (r && r.refused) return refused(b, r.error);
      if (!r || !r.rev) return unanswered(b);
      // Our own op alone moved the board one step on: nothing to read. Anything else (an add the
      // server may have sized, a delete that took arrows along, someone else's change between) is read.
      if (r.rev === base + 1 && !needPull && b.ops.every(function (o) { return PLAIN_OPS[o.op] && !o.page; })) rev = r.rev;
      else needPull = true;
      if (singly) singly--;
      return answered(refusals && !singly);
    }, function (e) { return unanswered(b, e); });
  }
  /** The batch on its way is done with; `reread`: the board must be read again before the next one. */
  function answered(reread) {
    if (reread) { sending = { ops: [], stale: true }; return rebase(sending); }
    sending = null;
    if (stuck) { stuck = 0; wasStuck = true; pillSync(); }
    if (pend.length) return flush();
    if (wasStuck) { wasStuck = false; kit.toast(T.savedNow, 0, "success"); }
    singly = refusals = 0;
    if (needPull) pull();
    sendView();
  }
  function unanswered(b, e) {
    if (/^unknown op board\./.test(e && e.message || "")) return viewOnly();
    stuck++; pillSync();
    clearTimeout(retryTimer);
    retryTimer = setTimeout(function () { if (sending === b) chain = deliver(b); }, Math.min(15000, 500 * Math.pow(2, stuck)));
  }
  /** The server can not take the batch: its ops go one by one, so only the bad one is lost, and that is said. */
  function refused(b, why) {
    if (b.ops.length > 1) { pend = b.ops.concat(pend); singly = b.ops.length; return answered(); }
    kit.toast(fill(T.refused, { n: ++refusals, why: why || "" }), 0, "error");
    refusedOps = refusedOps.concat(b.ops);
    if (singly) singly--;
    return answered(!singly);
  }
  /** The board as the server has it, with what is not saved done again on top, except over what Hermes changed. */
  function rebase(b) {
    var board;
    b.known = b.known || clock;                 // (not what a read before a failed one told already)
    return inTime(hm.board.read(rev)).then(function (r) { noteTheirs(r); return inTime(hm.board.read(null)); }).then(function (r) {
      if (!r || !Array.isArray(r.items)) throw new Error("no board");
      board = r;
      return quiet();
    }).then(function () {
      var waiting = b.ops.concat(pend), page = curPage, asked = refusedOps.concat(waiting);
      pend = []; refusedOps = []; singly = refusals = 0; needPull = false;
      adopt(board);
      var ops = doable(besideHermes(waiting, b.known)), ids = [];
      ops.forEach(function (op) { ids = ids.concat(applyLocal(op)); });
      touched(ids); queue(ops); afterChange(); keepLost(asked);
      showPage(page);                                 // (a page not saved yet was away while the server's board was taken)
      return answered();
    }).catch(function (e) { return unanswered(b, e); });
  }
  /** Resolves once no gesture is under way: the board is not changed under a drag. */
  function quiet() { return new Promise(function (done) { (function look() { if (g || nudgeAcc || unsavedMode()) setTimeout(look, 100); else done(); })(); }); }
  /** A viewer that keeps no edits (the board opened in a browser): said once, and nothing more to edit with. */
  function viewOnly() {
    if (!live) return;
    var typed = wordsOf((sending ? sending.ops : []).concat(pend, typedOps()));
    endEdit(true); setSel([]);
    showLost([].concat.apply([], Object.values(typed).map(Object.values)));
    live = false; ro = true; sending = null; pend = []; stuck = 0;
    root.classList.add("bd-ro");
    pillSync(); afterChange(); drawPages();
    kit.toast(T.noHost);
  }
  function busy() { return !!sending || pend.length > 0 || !!g || !!nudgeAcc || unsavedMode(); }
  /** What changed on the server since our revision (Hermes, another window, our own adds as the server stored them). */
  function pull() {
    if (!live || preview) return;
    if (pulling && Date.now() - pulling > 20000) pulling = false;   // a read that never came back does not stop the next
    if (busy() || pulling) { needPull = true; return; }
    pulling = Date.now(); needPull = false;
    hm.board.read(rev).then(function (r) {
      pulling = false;
      if (!r || r.ok === false || preview) return;
      if (typeof r.hermes_active === "boolean") setHermes(r.hermes_active, r.hermes_left, r.hermes_ago);
      if (busy()) { needPull = true; return; }     // the board moved on here meanwhile: read again when it is quiet
      noteTheirs(r);
      if (r.since === "unavailable") return readAll();
      if (Array.isArray(r.items) && !r.changed) return adopt(r);
      merge(r);
    }, function (e) { pulling = false; if (/^unknown op board\./.test(e && e.message || "")) viewOnly(); }).then(function () { if (needPull && !busy()) pull(); });
  }
  function readAll() {
    return hm.board.read(null).then(function (r) {
      if (!r || r.ok === false || !Array.isArray(r.items) || preview || busy()) return;
      if (typeof r.hermes_active === "boolean") setHermes(r.hermes_active, r.hermes_left, r.hermes_ago);
      adopt(r);
    }).catch(function () {});
  }
  /** A whole board from the server: taken as a change list against what is here. */
  function adopt(r) {
    var next = normItems(r.items), keep = {}, ch = [];
    next.forEach(function (it) { keep[it.id] = 1; if (!byId[it.id] || !same(byId[it.id], it)) ch.push(it); });
    merge({ rev: r.rev, title: r.title, pages: r.pages, changed: ch, removed: allItems.filter(function (it) { return !keep[it.id] && !fresh[it.id]; }).map(function (it) { return it.id; }),
      order: next.map(function (it) { return it.id; }) });
  }
  function merge(r) {
    var lit = [], now = Date.now(), any = false, refit = false;
    (r.removed || []).forEach(function (id) {
      if (!byId[id] || fresh[id]) return;
      if (ed && ed.id === id) loseEdit();
      if (interact === id) interact = null;
      allItems = allItems.filter(function (x) { return x.id !== id; });
      delete byId[id]; dropNode(id); any = true;
    });
    normItems(r.changed).forEach(function (nw) {
      var old = byId[nw.id], left = !!old && pageOf(old) !== pageOf(nw);
      if (left && ed && ed.id === nw.id) loseEdit();
      if (left && interact === nw.id) interact = null;
      if (old && ed && ed.id === nw.id) {            // being typed in: the typing stays, the rest follows
        if (ed.kind === "text") {
          if (theirWords(nw.text || "")) { ed.h0 = nw.h; ed.base = growBase(nw); refit = true; }
          else { nw.text = old.text; if (old.h != null && nw.type !== "text") nw.h = Math.max(old.h, nw.h || 0); }
        } else if (ed.kind === "cell") {
          var to = cellAfter(old.rows, nw.rows, ed.r, ed.c);     // rows and columns put in or taken out around it
          if (!to) loseEdit();
          else { ed.r = to.r; ed.c = to.c; theirWords(cellText(nw, to.r, to.c)); }
        } else theirWords(nw.label || "");
      }
      if (old && same(old, nw)) return;
      if (left) dropNode(nw.id);
      if (old) allItems[allItems.indexOf(old)] = nw; else allItems.push(nw);
      byId[nw.id] = nw; any = true;
      nd(nw.id).b = null; nd(nw.id).r = null; nd(nw.id).dirty = true;
      if (!(now - (ownAt[nw.id] || 0) < 5000)) lit.push(nw.id);
    });
    if (Array.isArray(r.order)) {
      var at = {}, n = r.order.length;
      r.order.forEach(function (id, i) { at[id] = i; });
      var sorted = allItems.slice().sort(function (a, b) { return (at[a.id] != null ? at[a.id] : n) - (at[b.id] != null ? at[b.id] : n); });
      if (sorted.some(function (x, i) { return x !== allItems[i]; })) { allItems = sorted; any = true; }
    }
    if (typeof r.title === "string" && r.title !== title) { title = r.title; view.setAttribute("aria-label", T.board + ": " + title); }
    if (typeof r.rev === "number") rev = r.rev;
    if (any) {
      index(); zSync();
      sel = sel.filter(shown);
      afterChange();
      if (refit) edInput();
      if (lit.length) glow(lit);
    }
    takePages(r.pages);
  }
  /** The pages as the server has them. The one on screen gone: the one before it is shown. */
  function takePages(next) {
    if (!next || same(next, pages)) return;
    if (ed && !next.some(function (page) { return page.id === curPage; })) return;   // typed in on a page that is gone: its save brings the page back
    var place = pagePlace(curPage);
    pages = clone(next);
    if (pageById(curPage)) drawPages(); else showPage(pages[clamp(place - 1, 0, pages.length - 1)].id);
  }
  var pill = h("div", { "class": "bd-pill", role: "status", hidden: true, text: T.working });
  // The pill shows while Hermes is at work here (kit.hermesWork: a run in flight that changed the board, as
  // Hermes Desktop and the reads tell). It goes when that runs out even if no read comes then (a read that
  // hangs, a hidden page); every read and every word from the host sets it afresh.
  var hermesTimer = null;
  function setHermes(active, left, ago) {
    if (typeof active === "boolean") kit.hermesWork.seen(active, left, ago);
    var on = kit.hermesWork.on();
    hermesActive = on; pillSync();
    clearTimeout(hermesTimer);
    if (on) hermesTimer = setTimeout(function () { setHermes(false); }, kit.hermesWork.left() * 1000 + 500);
  }
  kit.hermesWork.change(function () { setHermes(); });
  /** The pill: work that could not be saved goes before Hermes being at work. */
  function pillSync() {
    var words = stuck ? T.unsaved : T.working;
    if (pill.textContent !== words) pill.textContent = words;
    pill.classList.toggle("bd-unsaved", stuck > 0);
    pill.hidden = ro || !(stuck || hermesActive);
  }
  /** set ops for several items with their inverses: make(it) gives the fields to change (null removes one). */
  function patch(ids, make) {
    var ops = patchOps(ids, function (it) {
      var p = make(it);
      if (p && p.text) p.text = fitting(p.text, MAX_TEXT);
      if (p && p.label) p.label = fitting(p.label, MAX_LABEL);
      if (p && p.rows) p.rows = p.rows.map(function (row) { return row.map(function (text) { return fitting(text, MAX_TEXT); }); });
      return p;
    });
    return doEdit(ops.fwd, ops.inv);
  }
  /** What patch would send and what would undo it; nothing is done. */
  function patchOps(ids, make) {
    var fwd = [], inv = [];
    ids.forEach(function (id) {
      var it = byId[id], p = it && make(it);
      if (!p) return;
      var f = { op: "set", id: id }, i = { op: "set", id: id }, any = false;
      for (var k in p) {
        var old = it[k] === undefined ? null : it[k];
        if (same(old, p[k])) continue;
        f[k] = p[k]; i[k] = clone(old); any = true;
      }
      if (any) { fwd.push(f); inv.unshift(i); }
    });
    return { fwd: fwd, inv: inv };
  }

  // ------------------------------------------------------------------ selection
  function selItems() { return sel.map(function (id) { return byId[id]; }).filter(Boolean); }
  function mates(id) {
    var it = byId[id];
    if (!it || !it.group) return [id];
    return items.filter(function (o) { return o.group === it.group; }).map(function (o) { return o.id; });
  }
  function setSel(ids) {
    var seen = {};
    if (nudgeAcc) nudgeEnd();
    sel = ids.filter(function (id) { if (!shown(id) || seen[id]) return false; seen[id] = 1; return true; });
    selChanged();
  }
  function selChanged() {
    world.querySelectorAll(".bd-sel").forEach(function (el) { el.classList.remove("bd-sel"); });
    sel.forEach(function (id) { var n = N[id]; if (n && n.el) n.el.classList.add("bd-sel"); });
    if (interact && sel.indexOf(interact) < 0) setInteract(null);
    drawCtx(); drawUi(); sendView();
  }
  function nameOf(it) {
    var t = { box: T.tBox, note: T.tNote, text: T.tText, section: T.tSection, arrow: T.tArrow, pen: T.tPen, table: T.tTable, image: T.tImage, drawing: T.tDrawing, embed: T.tEmbed }[it.type] || "";
    var w = it.type === "arrow" ? it.label : it.type === "embed" ? it.title : it.type === "table" ? (it.rows && it.rows[0] || []).join(", ") : it.text;
    return t + (w ? ": " + plain(String(w)).slice(0, 80) : "");
  }
  /** The selection in words: the one item's name, or how many. */
  function selWords() { var l = selItems(); return l.length === 1 ? nameOf(l[0]) : fill(T.nItems, { n: l.length }); }
  function announce() {
    var l = selItems();
    liveEl.textContent = l.length ? selWords() + (l.length === 1 && l[0].locked ? " (" + T.lock + ")" : "") : T.nothing;
  }
  function scr(b) { return { x: b.x * cam.z + cam.x, y: b.y * cam.z + cam.y, w: b.w * cam.z, h: b.h * cam.z }; }
  // The screen layer's parts by name, used again from one drawing to the next (a pan, a drag and a key press
  // only move them); those a drawing did not use go, or hide while someone types (see retire).
  var uiParts = {}, uiUsed = {};
  function part(name, make) {
    var el = uiParts[name] || (uiParts[name] = uiSel.appendChild(make()));
    uiUsed[name] = 1;
    if (el.hidden) el.hidden = false;
    return el;
  }
  function boxPart(name, b, cls) {
    var el = part(name, function () { return h("div"); });
    if (el.className !== cls) el.className = cls;
    el.style.cssText = "left:" + b.x + "px;top:" + b.y + "px;width:" + b.w + "px;height:" + b.h + "px";
  }
  function knob(cls, x, y, attr, val) {
    var el = part(cls + val, function () { var d = h("div", { "class": cls }); d.setAttribute(attr, val); return d; });
    el.style.left = x + "px"; el.style.top = y + "px";
  }
  function plusPart(what, label, x, y) {
    var el = part("plus" + what, function () {
      return h("button", { type: "button", "class": "bd-tplus bd-nop", title: label, "aria-label": label, html: kit.icon("plus"), onclick: function () { tableAdd(sel[0], what); } });
    });
    el.style.left = x + "px"; el.style.top = y + "px";
  }
  /** The screen layer: outlines of the selection, resize handles, connector dots, the arrow's handles. */
  function drawUi() {
    uiUsed = {};
    if (ro) ctx.hidden = true; else drawParts();
    Object.keys(uiParts).forEach(function (name) {
      if (uiUsed[name]) return;
      if (ed) uiParts[name].hidden = true; else { uiParts[name].remove(); delete uiParts[name]; }
    });
  }
  function drawParts() {
    var list = selItems(), boxes = [], quiet = g && (g.type === "move" || g.type === "marquee" || g.type === "pen");
    list.forEach(function (it, i) {
      var b = scr(bb(it));
      boxes.push(b);
      if (it.type !== "arrow" && list.length <= 80) boxPart("box" + i, b, "bd-selbox" + (it.locked ? " bd-lk" : ""));
    });
    var all = union(boxes);
    if (list.length > 1 && all) boxPart("union", all, "bd-selbox bd-union");
    var one = list.length === 1 && !list[0].locked && !quiet && tool === "select" ? list[0] : null;
    if (one) {
      var b = boxes[0], cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      if (one.type === "arrow") {
        var r = routeOf(one), pts = r.pts || [], m = r.mid || r.labelAt, s = function (p) { return { x: p[0] * cam.z + cam.x, y: p[1] * cam.z + cam.y }; };
        if (pts.length > 1) {
          var a = s(pts[0]), z = s(pts[pts.length - 1]);
          knob("bd-h bd-ah", a.x, a.y, "data-end", "from"); knob("bd-h bd-ah", z.x, z.y, "data-end", "to");
          if (m) knob("bd-h bd-ah bd-amid", m.x * cam.z + cam.x, m.y * cam.z + cam.y, "data-end", "mid");
        }
      } else if (b.w < 26 || (b.h < 26 && one.type !== "text")) {
        // too small on screen for handles: they would cover it, and it could not be picked up to move
      } else if (one.type === "text") {
        knob("bd-h bd-hside", b.x - 7, cy, "data-h", "w"); knob("bd-h bd-hside", b.x + b.w + 7, cy, "data-h", "e");
      } else if (one.type === "table") {
        if (!ed) { plusPart("col", T.addCol, b.x + b.w + 16, cy); plusPart("row", T.addRow, cx, b.y + b.h + 16); }
      } else {
        knob("bd-h", b.x, b.y, "data-h", "nw"); knob("bd-h", b.x + b.w, b.y, "data-h", "ne");
        knob("bd-h", b.x + b.w, b.y + b.h, "data-h", "se"); knob("bd-h", b.x, b.y + b.h, "data-h", "sw");
      }
      if (DOTS[one.type] && !(g && g.type !== "dot") && !ed && allItems.length < MAX_ITEMS - 1) {
        var o = one.type === "text" ? 28 : 18, far = one.type === "table" ? 44 : o;    // a table's + buttons sit between it and its far dots
        knob("bd-dot", cx, b.y - 18, "data-side", "top"); knob("bd-dot", b.x - o, cy, "data-side", "left");
        knob("bd-dot", b.x + b.w + far, cy, "data-side", "right"); knob("bd-dot", cx, b.y + b.h + (one.type === "table" ? 44 : 18), "data-side", "bottom");
      }
    }
    posCtx(all);
  }
  /** How much of the other items (on screen) a toolbar at r would cover: blocks whole, a section by its title strip (`titles`: count those too). */
  function covered(r, titles) {
    var mine = {}, area = 0;
    sel.forEach(function (id) { mine[id] = 1; });
    for (var i = 0; i < inView.length; i++) {
      var it = inView[i];
      if (mine[it.id] || it.type === "arrow" || it.type === "pen") continue;
      var b = scr(bb(it));
      if (it.type === "section" && !titles) continue;
      if (it.type === "section") b = { x: b.x, y: b.y - 26, w: b.w, h: 26 };
      var ow = Math.min(r.x + r.w, b.x + b.w) - Math.max(r.x, b.x), oh = Math.min(r.y + r.h, b.y + b.h) - Math.max(r.y, b.y);
      if (ow > 0 && oh > 0) area += ow * oh;
    }
    return area;
  }
  var ctxFitAt = -1, ctxSize = null;           // the width the toolbar was last fitted to, and its own size then
  function posCtx(all) {
    var show = !!all && !!ctx.firstChild && !g && !mode && tool === "select" && !(all.x > vw || all.y > vh || all.x + all.w < 0 || all.y + all.h < 0);
    ctx.hidden = !show;
    if (!show) { pill.classList.remove("bd-under"); return; }
    if (ctxFitAt !== vw) { if (ctxFitAt >= 0) drawCtx(); fitCtx(); }
    if (!ctxSize) ctxSize = { w: ctx.offsetWidth, h: ctx.offsetHeight };
    var w = ctxSize.w, hh = ctxSize.h, one = sel.length === 1 && byId[sel[0]];
    var up = 30 + (one && one.type === "section" ? 22 : one && one.type === "embed" ? 26 : 0), down = 34 + (one && one.type === "table" ? 30 : 0);
    var lo = 8, hi = vh - hh - 70, side = 48;   // the tools pill holds the bottom; a side spot clears the connector dots
    var cx = clamp(all.x + all.w / 2 - w / 2, 8, Math.max(8, vw - w - 8)), cy = all.y + all.h / 2 - hh / 2, ya = all.y - hh - up, yb = all.y + all.h + down;
    // The first spot near the selection that covers none of the other items: above it, below it, beside it, then
    // above or below flush with either edge; failing that, one that covers a section's title only. None: the view's foot, over the tools pill (its top edge when the
    // selection is there).
    var keep = { x: all.x - side + 4, y: all.y - up + 4, w: all.w + 2 * side - 8, h: all.h + up + down - 8 }, best = null;
    var spots = [[cx, ya], [cx, yb], [all.x + all.w + side, cy], [all.x - w - side, cy], [all.x, ya], [all.x + all.w - w, ya], [all.x, yb], [all.x + all.w - w, yb]].filter(function (p) {
      if (p[1] < lo || p[1] > hi || p[0] < 8 || p[0] > vw - w - 8) return false;
      var r = { x: p[0], y: p[1], w: w, h: hh };
      if (p[1] < 52 && (p[0] + w > vw - 84 || p[0] < topEnd())) return false;   // the top row's corners
      if (cross(r, keep) || covered(r) > 0) return false;
      if (!best && !covered(r, true)) best = r;
      return true;
    });
    if (!best && spots.length) best = { x: spots[0][0], y: spots[0][1] };
    if (!best) {
      best = { x: cx, y: Math.max(lo, hi) };
      if (cross({ x: cx, y: best.y, w: w, h: hh }, keep)) best.y = 52;
    }
    ctx.style.left = best.x + "px";
    ctx.style.top = best.y + "px";
    pill.classList.toggle("bd-under", best.y < 52);
  }
  /** Too wide for the view (a phone): the least needed controls move into "More", none scrolls out of sight. */
  function fitCtx() {
    ctxFitAt = vw; ctxSize = null;
    var room = vw - 16, list = Array.prototype.slice.call(ctx.children), moved = [];
    while (ctx.scrollWidth > room + 0.5) {
      ctx.querySelector(".bd-more").hidden = false;
      var cands = list.filter(function (b) { return b._pri && b.parentNode === ctx; });
      if (!cands.length) break;
      var b = cands.reduce(function (a, c) { return c._pri > a._pri ? c : a; });
      b.remove(); moved.push(b);
      var kids = Array.prototype.slice.call(ctx.children);            // no separator left at an end or next to another
      kids.forEach(function (k, i) { if (k.classList.contains("bd-sep") && (!i || i === kids.length - 1 || (kids[i + 1] && kids[i + 1].classList.contains("bd-sep")))) k.remove(); });
    }
    ctxExtra = moved.sort(function (a, c) { return a._ord - c._ord; }).map(function (b) { return b._entry; });
  }

  // ------------------------------------------------------------------ pointer: pan, select, move, resize, connect, draw, place
  var tool = "select", pointers = {}, spaceDown = false, lastPt = null, lastClick = null, mvEv = null, mvRaf = 0;
  var mq = h("div", { "class": "bd-marquee", hidden: true }), ghost = h("div", { "class": "bd-ghost", hidden: true });
  ui.append(mq, ghost);
  var PLACING = { text: 1, sticky: 1, shape: 1 }, DRAG = 8;   // DRAG: screen px a pointer moves before a press is a drag
  function dist(a, e) { return Math.abs(e.clientX - a.x) + Math.abs(e.clientY - a.y); }
  function viewWorld() { return { x: -cam.x / cam.z, y: -cam.y / cam.z, w: vw / cam.z, h: vh / cam.z }; }
  function guides(list) {
    (list || []).forEach(function (l) { draftSvg.appendChild(svgEl("line", { "class": "bd-guide", x1: l.x1, y1: l.y1, x2: l.x2, y2: l.y2 })); });
  }
  function clearGuides() { draftSvg.querySelectorAll(".bd-guide").forEach(function (n) { n.remove(); }); }
  function draft(d, colour, width, opacity) {
    var p = draftSvg.querySelector(".bd-dpath");
    if (d == null) { if (p) p.remove(); return; }
    if (!p) p = draftSvg.appendChild(svgEl("path", { "class": "bd-dpath" }));
    p.setAttribute("d", d);
    p.style.stroke = colour || ""; p.style.strokeWidth = width || ""; p.style.opacity = opacity || "";
  }
  function sideDots(b) { var x = b.x + b.w / 2, y = b.y + b.h / 2; return { top: [x, b.y], right: [b.x + b.w, y], bottom: [x, b.y + b.h], left: [b.x, y] }; }
  /** The side of an item whose middle is within 24 screen px of a point: an arrow's end snaps to it (null: the route picks). */
  function nearSide(it, p) {
    var dots = it && sideDots(bb(it)), best = null, far = 24 / cam.z;
    for (var side in dots) { var d = Math.hypot(dots[side][0] - p.x, dots[side][1] - p.y); if (d < far) { far = d; best = side; } }
    return best;
  }
  var snapEl = h("div", { "class": "bd-snaps", hidden: true }, [0, 1, 2, 3].map(function () { return h("i"); }));
  ui.appendChild(snapEl);
  /** Mark the item an arrow would attach to, with the middles of its sides (`side`: the one it snaps to). */
  function target(it, side) {
    world.querySelectorAll(".bd-target").forEach(function (el) { el.classList.remove("bd-target"); });
    var n = it && N[it.id];
    if (n && n.el) n.el.classList.add("bd-target");
    snapEl.hidden = !it || side === undefined;
    if (snapEl.hidden) return;
    var dots = sideDots(scr(bb(it)));
    Object.keys(dots).forEach(function (name, i) {
      var dot = snapEl.children[i];
      dot.style.left = dots[name][0] + "px"; dot.style.top = dots[name][1] + "px";
      dot.classList.toggle("on", name === side);
    });
  }
  /** The topmost item an arrow could attach to at a point (blocks before the sections behind them). */
  function dropTarget(p, skip) {
    var tol = 4 / cam.z, sec = null;
    for (var i = items.length - 1; i >= 0; i--) {
      var it = items[i];
      if (it.id === skip || it.type === "arrow" || it.type === "pen") continue;
      var b = bb(it);
      if (p.x < b.x - tol || p.x > b.x + b.w + tol || p.y < b.y - tol || p.y > b.y + b.h + tol) continue;
      if (it.type === "section") { sec = sec || it; continue; }
      var hit = true;
      try { hit = !!G.hit(it, p.x, p.y, tol, byId); } catch (e) {}
      if (hit) return it;
    }
    return sec;
  }
  function onDown(e) {
    var t = e.target;
    if (t.closest(".bd-ctx,.bd-nop")) return;
    measureView();
    if (ed && t.closest(".bd-edit")) return;
    settleLink();
    if (interact) { var ie = t.closest(".bd-it"); if (ie && ie.getAttribute("data-id") === interact) return; setInteract(null); }
    if (ed) endEdit();
    closePop();
    if (e.pointerType === "touch") {
      pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      if (Object.keys(pointers).length === 2) { cancelGesture(); startPinch(); return; }
    }
    if (e.button === 2) return;
    e.preventDefault();
    view.focus({ preventScroll: true });
    try { view.setPointerCapture(e.pointerId); } catch (x) {}
    var p = toWorld(e), s0 = { x: e.clientX, y: e.clientY };
    if (e.button === 1 || tool === "hand" || spaceDown || ro) { g = { type: "pan", s0: s0, cx: cam.x, cy: cam.y }; view.classList.add("bd-grabbing"); return; }
    if (e.button !== 0) return;
    if (mode) { g = { type: "none", s0: s0 }; modeClick(t, p); return; }
    if (tool === "select") return downSelect(e, t, p, s0);
    if (tool === "draw") {
      if (prefs.draw === "eraser") { g = { type: "erase", s0: s0, last: p, ids: [] }; eraseAlong(g, p); }
      else g = { type: "pen", s0: s0, pts: [p.x, p.y], highlight: prefs.draw === "highlight" };
      return;
    }
    if (tool === "shape" && prefs.shape === "arrow") {
      var start = dropTarget(p);
      g = { type: "arrow", s0: s0, p0: p, from: start ? start.id : [rnd(p.x), rnd(p.y)], fromSide: nearSide(start, p), to: null };
      return;
    }
    g = { type: "place", s0: s0, p0: p };
    ghost.hidden = true;
  }
  function downSelect(e, t, p, s0) {
    var one = sel.length === 1 ? byId[sel[0]] : null, k = t.closest("[data-h],[data-side],[data-end]");
    if (k && one && !one.locked) {
      if (k.hasAttribute("data-h")) g = { type: "resize", s0: s0, p0: p, it: one, hd: k.getAttribute("data-h"), orig: clone(one), b0: clone(bb(one)) };
      else if (k.hasAttribute("data-side")) g = { type: "dot", s0: s0, p0: p, it: one, side: k.getAttribute("data-side"), to: null };
      else g = { type: "aend", s0: s0, p0: p, a: one, end: k.getAttribute("data-end"), orig: clone(one), moved: false };
      return;
    }
    var el = t.closest(".bd-it"), id = el && el.getAttribute("data-id"), it = id && byId[id];
    if (it) {
      var was = sel.indexOf(id) >= 0, m = mates(id);
      if (e.shiftKey || e.ctrlKey || e.metaKey) {
        setSel(was ? sel.filter(function (x) { return m.indexOf(x) < 0; }) : sel.concat(m));
        g = { type: "none", s0: s0 };
        return;
      }
      if (!was) setSel(m);
      g = { type: "press", s0: s0, p0: p, id: id, t: t, was: was };
      announce();
      return;
    }
    if (e.pointerType === "touch") { g = { type: "pan", s0: s0, cx: cam.x, cy: cam.y, tap: true }; return; }
    g = { type: "marquee", s0: s0, p0: p, base: e.shiftKey ? sel.slice() : [] };
    if (!e.shiftKey && sel.length) setSel([]);
  }
  function onMove(e) {
    lastPt = { x: e.clientX, y: e.clientY };
    if (e.pointerType === "touch" && pointers[e.pointerId]) {
      pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      if (g && g.type === "pinch") return pinchMove();
    }
    if (!g) { if (PLACING[tool] && !ro) ghostAt(e); return; }
    if (g.type === "pen") { var p = toWorld(e); g.pts.push(p.x, p.y); }
    if (g.type === "erase") { eraseAlong(g, toWorld(e)); return; }
    mvEv = e;
    if (!mvRaf) mvRaf = requestAnimationFrame(function () { mvRaf = 0; if (mvEv && g) step(mvEv); });
  }
  function step(e) {
    var p = toWorld(e), dxs = e.clientX - g.s0.x, dys = e.clientY - g.s0.y, t;
    switch (g.type) {
      case "pan": setCam(g.cx + dxs, g.cy + dys, cam.z); applyCam(); break;   // (step runs in a frame: this one shows it)
      case "press": if (Math.abs(dxs) + Math.abs(dys) > 4) { startMove(); if (g.type === "move") moveStep(p, e); } break;
      case "move": moveStep(p, e); break;
      case "resize": resizeStep(p, e); break;
      case "marquee":
        mq.hidden = false;
        mq.style.cssText = "left:" + (Math.min(e.clientX, g.s0.x) - vrc.left) + "px;top:" + (Math.min(e.clientY, g.s0.y) - vrc.top) + "px;width:" + Math.abs(dxs) + "px;height:" + Math.abs(dys) + "px";
        break;
      case "dot":
        if (!g.far && dist(g.s0, e) <= DRAG) break;        // a dot only clicked makes nothing
        g.far = true;
        t = dropTarget(p, g.it.id); g.to = t; g.toSide = nearSide(t, p); target(t, g.toSide);
        try {
          var df = { rect: bb(g.it) }, dt = t ? { rect: bb(t) } : { pt: [p.x, p.y] };
          draft(G.route(df, dt, { fromSide: g.side, toSide: g.toSide, obstacles: obstaclesFor(df, dt, [g.it.id, t && t.id]) }).d);
        } catch (x) {}
        break;
      case "arrow":
        t = dropTarget(p, typeof g.from === "string" ? g.from : null); g.to = t; g.toSide = nearSide(t, p); target(t, g.toSide);
        try {
          var af = typeof g.from === "string" ? { rect: bb(byId[g.from]) } : { pt: g.from }, at2 = t ? { rect: bb(t) } : { pt: [p.x, p.y] };
          draft(G.route(af, at2, { fromSide: g.fromSide, toSide: g.toSide, obstacles: obstaclesFor(af, at2, [g.from, t && t.id]) }).d, strokeOf(prefs.penColor));
        } catch (x) {}
        break;
      case "aend": aendStep(p, e); break;
      case "pen":
        t = "M" + g.pts[0] + " " + g.pts[1];
        for (var i = 2; i < g.pts.length; i += 2) t += "L" + g.pts[i] + " " + g.pts[i + 1];
        draft(t, strokeOf(prefs.penColor), penWidth(), g.highlight ? HIGHLIGHT_OPACITY : null);
        break;
      case "place":
        if (Math.abs(dxs) + Math.abs(dys) > 10) {
          mq.hidden = false;
          mq.style.cssText = "left:" + (Math.min(e.clientX, g.s0.x) - vrc.left) + "px;top:" + (Math.min(e.clientY, g.s0.y) - vrc.top) + "px;width:" + Math.abs(dxs) + "px;height:" + Math.abs(dys) + "px";
        }
        break;
    }
  }
  function onUp(e) {
    delete pointers[e.pointerId];
    try { view.releasePointerCapture(e.pointerId); } catch (x) {}
    if (!g) return;
    if (g.type === "pinch") { if (!Object.keys(pointers).length) g = null; return; }
    if (mvRaf) { cancelAnimationFrame(mvRaf); mvRaf = 0; }
    var cancel = e.type === "pointercancel";
    if (!cancel && g.type !== "press" && g.type !== "none") step(e);
    var gg = g, p = toWorld(e);
    g = null;
    view.classList.remove("bd-grabbing");
    clearGuides(); draft(null); target(null); mq.hidden = true;
    if (cancel) undoGesture(gg); else finish(gg, p, e);
    drawUi();
    if (needPull && !busy()) pull();
  }
  function cancelGesture() {
    if (!g) return;
    var gg = g;
    g = null;
    if (mvRaf) { cancelAnimationFrame(mvRaf); mvRaf = 0; }
    view.classList.remove("bd-grabbing");
    clearGuides(); draft(null); target(null); mq.hidden = true;
    undoGesture(gg);
    drawUi();
  }
  /** A drag given up (Esc, a second finger): what it moved goes back. */
  function undoGesture(gg) {
    if (gg.type === "move") {
      gg.ids.forEach(function (id) { var it = byId[id], o = gg.orig[id]; if (!it) return; if (it.type === "arrow") { it.from = o.from; it.to = o.to; if (o.via) it.via = o.via; } else { it.x = o.x; it.y = o.y; } });
      touched(gg.ids); afterChange();
    } else if (gg.type === "resize" || gg.type === "aend") {
      var it = gg.it || gg.a, i = allItems.indexOf(it);
      if (i >= 0) { allItems[i] = gg.orig; index(); inval(gg.orig.id); afterChange(); }
    } else if (gg.type === "erase") {
      gg.ids.forEach(function (id) { var n = N[id]; if (n && n.el) n.el.classList.remove("bd-erasing"); });
    }
  }
  function isDouble(key, e) {
    var now = e.timeStamp, d = lastClick && lastClick.key === key && now - lastClick.t < 450 && dist(lastClick, e) < 8;
    lastClick = d ? null : { key: key, t: now, x: e.clientX, y: e.clientY };
    return d;
  }
  function finish(gg, p, e) {
    var it, ids;
    switch (gg.type) {
      case "pan":
        if (gg.tap && dist(gg.s0, e) < 6 && !ro) { if (sel.length) setSel([]); }
        break;
      case "press":
        it = byId[gg.id];
        if (!it) break;
        if (isDouble("i:" + gg.id, e)) { openItem(it, gg.t); break; }
        if (gg.was && sel.length > mates(gg.id).length) setSel(mates(gg.id));
        else if (gg.was && gg.t.closest && gg.t.closest("a[href]")) { try { window.open(gg.t.closest("a[href]").href, "_blank", "noopener"); } catch (x) {} }
        break;
      case "move":
        if (gg.dx || gg.dy) doEdit([{ op: "move", ids: gg.ids, dx: gg.dx, dy: gg.dy }], [{ op: "move", ids: gg.ids, dx: -gg.dx, dy: -gg.dy }], true);
        else drawCtx();
        break;
      case "resize":
        // a handle only clicked counts as a click on its item (a section's title sits right at its corner handle)
        if (dist(gg.s0, e) < 4) { if (isDouble("i:" + gg.it.id, e)) openItem(gg.it, null); }
        else { finishResize(gg); if (gg.it.type === "box" || gg.it.type === "note") baseH[gg.it.id] = { h: gg.it.h, at: gg.it.h }; } // the person's height: typing never shrinks it
        break;
      case "marquee":
        if (dist(gg.s0, e) < 5) {
          if (isDouble("empty", e) && canEdit()) addText(p);
          break;
        }
        var r = { x: Math.min(p.x, gg.p0.x), y: Math.min(p.y, gg.p0.y), w: Math.abs(p.x - gg.p0.x), h: Math.abs(p.y - gg.p0.y) };
        ids = gg.base.slice();
        items.forEach(function (o) {
          if (o.locked) return;
          var b = bb(o), inside = b.x >= r.x && b.y >= r.y && b.x + b.w <= r.x + r.w && b.y + b.h <= r.y + r.h;
          if (o.type === "arrow") inside = (routeOf(o).pts || []).every(function (q) { return q[0] >= r.x && q[1] >= r.y && q[0] <= r.x + r.w && q[1] <= r.y + r.h; });   // its route as drawn (on its lane)
          else try { inside = !!G.inRect(o, r, true, byId); } catch (x) {}
          if (inside) ids = ids.concat(mates(o.id));
        });
        setSel(ids);
        announce();
        break;
      case "dot":
        // only a drag past DRAG makes something: an arrow to what it was let go on, else a new block there
        if (!gg.far && dist(gg.s0, e) <= DRAG) break;
        if (gg.to) addArrow({ from: gg.it.id, to: gg.to.id, fromSide: gg.side, toSide: gg.toSide }, true);
        else placeholder(gg.it, gg.side, p);
        break;
      case "arrow":
        if (dist(gg.s0, e) < 8) break;
        setTool("select");
        addArrow({ from: gg.from, to: gg.to && gg.to.id !== gg.from ? gg.to.id : [rnd(p.x), rnd(p.y)], fromSide: gg.fromSide, toSide: gg.to && gg.toSide }, true);
        break;
      case "aend": finishAend(gg, e); break;
      case "pen": finishPen(gg); break;
      case "erase": finishErase(gg); break;
      case "place": placeItem(gg, p, e); break;
    }
  }
  /** Double-click: type in it, use the embed, edit a cell or the arrow's label. */
  function openItem(it, t) {
    if (!canEdit()) return;
    if (it.locked) return kit.toast(T.locked);
    if (it.type === "embed") return setInteract(it.id);
    if (it.type === "table") { var c = t && t.closest && t.closest("[data-r]"); return editCell(it.id, c ? +c.getAttribute("data-r") : 0, c ? +c.getAttribute("data-c") : 0); }
    if (it.type === "arrow") return editLabel(it.id);
    if (TEXTY[it.type]) startEdit(it.id, {});
  }

  // moving: the selection, its group mates, the members of its sections, and the arrows that go along
  function moveSet(base) {
    var set = {}, out = [];
    function add(id) {
      var it = byId[id];
      if (!it || it.locked || set[id]) return;
      set[id] = 1; out.push(id);
      if (it.group) items.forEach(function (o) { if (o.group === it.group) add(o.id); });
      if (it.type === "section") {
        var ms = []; try { ms = G.members(it, items) || []; } catch (e) {}
        ms.forEach(function (m) { add(typeof m === "string" ? m : m && m.id); });
      }
    }
    base.forEach(add);
    items.forEach(function (a) {   // an arrow between two moving items takes its waypoints along
      if (a.type !== "arrow" || set[a.id] || a.locked || !a.via) return;
      if (typeof a.from === "string" && set[a.from] && typeof a.to === "string" && set[a.to]) { set[a.id] = 1; out.push(a.id); }
    });
    return out;
  }
  function startMove() {
    var p0 = g.p0, s0 = g.s0, ids = canEdit() ? moveSet(sel) : [];
    if (!ids.length) { if (canEdit() && selItems().some(function (it) { return it.locked; })) kit.toast(T.locked); g = { type: "none", s0: s0 }; return; }
    var set = {}, orig = {}, att = {}, others = [], vr = viewWorld();
    ids.forEach(function (id) {
      var it = byId[id];
      set[id] = 1;
      orig[id] = it.type === "arrow" ? { from: clone(it.from), to: clone(it.to), via: clone(it.via) } : { x: it.x, y: it.y };
    });
    ids.forEach(function (id) { arrowsAt(id).forEach(function (a) { if (!set[a.id]) att[a.id] = a; }); });
    items.forEach(function (it) {
      if (set[it.id] || it.type === "arrow" || it.type === "pen" || others.length >= 150) return;
      var b = bb(it);
      if (cross(b, vr)) others.push(b);
    });
    var rect0 = union(ids.map(function (id) { return byId[id]; }).filter(function (it) { return it.type !== "arrow"; }).map(bb));
    g = { type: "move", s0: s0, p0: p0, ids: ids, orig: orig, rect0: rect0, others: others, att: Object.keys(att).map(function (k) { return att[k]; }), dx: 0, dy: 0 };
    ctx.hidden = true;
  }
  function moveStep(p, e) {
    var dx = p.x - g.p0.x, dy = p.y - g.p0.y;
    if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
    clearGuides();
    if (!e.altKey && g.rect0 && prefs.snapGrid) {
      var gs = G.snapToGrid({ x: g.rect0.x + dx, y: g.rect0.y + dy }, GRID);
      dx += gs.dx; dy += gs.dy;
    } else if (!e.altKey && g.rect0) {
      try {
        var s = G.snap({ x: g.rect0.x + dx, y: g.rect0.y + dy, w: g.rect0.w, h: g.rect0.h }, g.others, 6 / cam.z);
        if (s) { dx += s.dx || 0; dy += s.dy || 0; guides(s.guides); }
      } catch (x) {}
    }
    dx = rnd(dx); dy = rnd(dy);
    if (dx === g.dx && dy === g.dy) return;
    g.dx = dx; g.dy = dy;
    g.ids.forEach(function (id) {
      var it = byId[id], o = g.orig[id];
      if (it.type === "arrow") { it.from = clone(o.from); it.to = clone(o.to); if (o.via) it.via = clone(o.via); shiftArrow(it, dx, dy); }
      else { it.x = o.x + dx; it.y = o.y + dy; }
      nd(id).b = null;
    });
    var lines = g.att.slice();
    g.ids.forEach(function (id) { var it = byId[id]; if (it.type === "arrow") lines.push(it); else place(it); });
    redrawMany(lines);
    drawUi();
  }
  function redrawNow(it) { redrawMany([it]); }
  /** Draw items again now (arrows that route afresh): all are marked stale first, so the arrows settle once. */
  function redrawMany(list) {
    list.forEach(function (it) { var n = nd(it.id); n.r = null; n.b = null; });
    list.forEach(function (it) { var n = nd(it.id); if (n.el && !n.off) draw(it); else n.dirty = true; });
  }

  function resizeStep(p, e) {
    if (!g.moved && dist(g.s0, e) < 4) return;
    g.moved = true;
    var it = g.it, o = g.b0, hd = g.hd, x1 = o.x, y1 = o.y, x2 = o.x + o.w, y2 = o.y + o.h, min = it.type === "section" ? 80 : 24;
    if (hd.indexOf("w") >= 0) x1 = Math.min(p.x, x2 - min);
    if (hd.indexOf("e") >= 0) x2 = Math.max(p.x, x1 + min);
    if (hd.indexOf("n") >= 0) y1 = Math.min(p.y, y2 - min);
    if (hd.indexOf("s") >= 0) y2 = Math.max(p.y, y1 + min);
    var w = rnd(x2 - x1), hh = rnd(y2 - y1);
    if (it.type === "text") { it.w = Math.max(40, w); it.x = hd === "w" ? rnd(x2 - it.w) : g.orig.x; }
    else if (it.type === "pen") {
      var sx = o.w > 0 ? w / o.w : 1, sy = o.h > 0 ? hh / o.h : 1, ox = o.x - g.orig.x, oy = o.y - g.orig.y;
      it.points = (g.orig.points || []).map(function (v, i) { return Math.round((i % 2 ? (v - oy) * sy : (v - ox) * sx) * 10) / 10; });
      it.x = rnd(x1); it.y = rnd(y1);
    } else {
      if ((it.type === "image" || it.type === "drawing" || e.shiftKey) && o.w > 0 && o.h > 0) {
        var k = Math.max(w / o.w, hh / o.h);
        w = rnd(o.w * k); hh = rnd(o.h * k);
        if (hd.indexOf("w") >= 0) x1 = x2 - w;
        if (hd.indexOf("n") >= 0) y1 = y2 - hh;
      }
      it.x = rnd(x1); it.y = rnd(y1); it.w = w; it.h = hh;
    }
    inval(it.id); draw(it);
    redrawMany(arrowsAt(it.id));
    drawUi();
  }
  /** A set op and its inverse from what a gesture changed on an item. */
  function diffOps(orig, it, keys) {
    var f = { op: "set", id: it.id }, i = { op: "set", id: it.id }, any = false;
    keys.forEach(function (k) {
      var a = orig[k] === undefined ? null : orig[k], b = it[k] === undefined ? null : it[k];
      if (same(a, b)) return;
      f[k] = clone(b); i[k] = clone(a); any = true;
    });
    return any ? [f, i] : null;
  }
  function finishResize(gg) {
    var d = diffOps(gg.orig, gg.it, ["x", "y", "w", "h", "points"]);
    if (d) doEdit([d[0]], [d[1]], true); else drawCtx();
  }
  function aendStep(p, e) {
    var a = g.a;
    if (!g.moved && dist(g.s0, e) < 4) return;
    g.moved = true;
    if (g.end === "mid") a.via = [[rnd(p.x), rnd(p.y)]];
    else {
      var other = g.end === "from" ? a.to : a.from, t = dropTarget(p, typeof other === "string" ? other : null);
      if (t && t.id === a.id) t = null;
      var side = nearSide(t, p);
      target(t, side);
      a[g.end] = t ? t.id : [rnd(p.x), rnd(p.y)];
      if (side) a[g.end + "Side"] = side; else delete a[g.end + "Side"];
      aIdx = null;
    }
    redrawNow(a);
    drawUi();
  }
  function finishAend(gg, e) {
    var a = gg.a;
    if (!gg.moved) {
      // the middle handle lies on the label: twice there straightens a bent arrow, or types in a straight one's label
      if (gg.end === "mid" && a.via) { if (isDouble("mid:" + a.id, e)) patch([a.id], function () { return { via: null }; }); }
      else if (gg.end === "mid" && isDouble("i:" + a.id, e)) editLabel(a.id);
      return;
    }
    var d = diffOps(gg.orig, a, ["from", "to", "fromSide", "toSide", "via"]);
    if (d) doEdit([d[0]], [d[1]], true);
  }
  function finishPen(gg) {
    var pts = gg.pts, tol = 0.8 / cam.z;
    if (pts.length < 4) pts = pts.concat([pts[0] + 0.1, pts[1] + 0.1]);
    try { var s = G.simplify(pts, tol); if (s.length > 4000) kit.toast(T.penCut); while (s.length > 4000) s = G.simplify(pts, tol *= 1.6); if (s.length >= 4) pts = s; } catch (x) {}
    if (pts.length > 4000) pts = pts.slice(0, 4000);
    var x0 = Infinity, y0 = Infinity, i;
    for (i = 0; i < pts.length; i += 2) { x0 = Math.min(x0, pts[i]); y0 = Math.min(y0, pts[i + 1]); }
    x0 = Math.floor(x0); y0 = Math.floor(y0);
    var it = { id: newId("p"), type: "pen", x: x0, y: y0, points: pts.map(function (v, j) { return Math.round((v - (j % 2 ? y0 : x0)) * 10) / 10; }) };
    if (prefs.penColor !== "ink") it.color = prefs.penColor;
    if (gg.highlight) it.highlight = true;
    if (penWidth() !== 3) it.width = penWidth();
    addItems([it], false);
  }
  /** The eraser moved from g.last to p: the unlocked pen strokes it crossed fade, to be removed when it lets go. */
  function eraseAlong(gg, p) {
    var tol = 6 / cam.z;
    items.forEach(function (it) {
      if (it.type !== "pen" || it.locked || gg.ids.indexOf(it.id) >= 0) return;
      var crossed = false;
      try { crossed = G.penCrosses(it, gg.last.x, gg.last.y, p.x, p.y, tol); } catch (e) {}
      if (!crossed) return;
      gg.ids.push(it.id);
      var n = N[it.id];
      if (n && n.el) n.el.classList.add("bd-erasing");
    });
    gg.last = p;
  }
  /** The eraser let go: what it crossed goes, as one undo step. */
  function finishErase(gg) {
    if (!gg.ids.length || !canEdit()) return undoGesture(gg);
    var set = {};
    gg.ids.forEach(function (id) { set[id] = 1; });
    doEdit([{ op: "delete", ids: gg.ids.slice() }], [{ op: "add", items: withAt(set) }]);
    if (sel.some(function (id) { return set[id]; })) setSel(sel.filter(function (id) { return !set[id]; }));
  }
  function full() { if (allItems.length >= MAX_ITEMS) { kit.toast(T.limit); return true; } return false; }
  /** New items as one undoable step. */
  function addItems(list, pick) {
    if (!canEdit() || full()) return false;
    if (list.length > MAX_ITEMS - allItems.length) { list = list.slice(0, MAX_ITEMS - allItems.length); kit.toast(T.limit); }
    list.forEach(function (it) { putOn(it, curPage); });
    doEdit([{ op: "add", items: list }], [{ op: "delete", ids: list.map(function (x) { return x.id; }).reverse() }]);
    if (pick) setSel(list.map(function (x) { return x.id; }));
    return true;
  }
  function addArrow(a, pick) {
    var it = { id: newId("a"), type: "arrow", from: a.from, to: a.to };
    if (a.fromSide) it.fromSide = a.fromSide;
    if (a.toSide) it.toSide = a.toSide;
    addItems([it], pick);
  }
  /** A connector dot dragged out onto empty canvas: a block of the same kind there, joined by an arrow, ready to type in. */
  function placeholder(src, side, p) {
    if (!canEdit() || allItems.length >= MAX_ITEMS - 1) { if (canEdit()) kit.toast(T.limit); return; }
    var alike = src.type === "box" || src.type === "note", sb = bb(src), nw = alike ? { type: src.type } : { type: "box", kind: "rounded" };
    if (alike) ["kind", "color", "stroke", "hollow", "size", "align"].forEach(function (k) { if (src[k] != null) nw[k] = clone(src[k]); });
    nw.id = newId(); nw.text = "";
    nw.w = alike ? rnd(sb.w) : 180; nw.h = alike ? rnd(sb.h) : 64;
    var gap = 72, x, y;
    if (p) { x = side === "left" ? p.x - nw.w : side === "right" ? p.x : p.x - nw.w / 2; y = side === "top" ? p.y - nw.h : side === "bottom" ? p.y : p.y - nw.h / 2; }
    else { x = side === "left" ? sb.x - gap - nw.w : side === "right" ? sb.x + sb.w + gap : sb.x + sb.w / 2 - nw.w / 2; y = side === "top" ? sb.y - gap - nw.h : side === "bottom" ? sb.y + sb.h + gap : sb.y + sb.h / 2 - nw.h / 2; }
    nw.x = rnd(x); nw.y = rnd(y);
    var ar = { id: newId("a"), type: "arrow", from: src.id, to: nw.id, fromSide: side };
    putOn(nw, curPage); putOn(ar, curPage);
    doEdit([{ op: "add", items: [nw, ar] }], [{ op: "delete", ids: [ar.id, nw.id] }]);
    setSel([nw.id]);
    reveal(bb(nw));
    startEdit(nw.id, { fresh: [nw.id, ar.id], hint: true });
  }
  var SHAPE_SIZE = { rect: [180, 80], rounded: [180, 80], pill: [180, 64], ellipse: [180, 110], diamond: [170, 120], hexagon: [190, 100], parallelogram: [190, 80],
    database: [140, 110], queue: [180, 90], document: [170, 110], cloud: [200, 120], person: [110, 130] };
  function proto(t) {
    if (t === "sticky") return { type: "note", w: 200, h: 200, text: "" };
    if (t === "text" || prefs.shape === "arrow") return { type: "text", text: "" };
    if (prefs.shape === "section") return { type: "section", w: 520, h: 340, text: T.section };
    if (prefs.shape === "table") return { type: "table", rows: [["", "", ""], ["", "", ""], ["", "", ""]] };
    var s = SHAPE_SIZE[prefs.shape] || [180, 100];
    return { type: "box", kind: prefs.shape, w: s[0], h: s[1], text: "" };
  }
  function protoSize(it) {
    if (it.type === "table") { try { var l = G.tableLayout(it); return { w: l.w, h: l.h }; } catch (e) { return { w: 240, h: 100 }; } }
    if (it.type === "text") return { w: 0, h: 0 };
    return { w: it.w, h: it.h };
  }
  /** Where a w x h item put down by a click centred at (x, y) goes: there, or the nearest spot beside what it would
   *  cover (a sticky clicked down by a title never hides it; the 0.20.0 acceptance board's did). Top-left. */
  function freeSpot(x, y, w, h) {
    var sol = solids(), seen = {}, todo = [{ x: x, y: y }], gap = 16;
    var far = function (p) { return Math.hypot(p.x - x, p.y - y); };
    for (var n = 0; n < 120 && todo.length; n++) {
      todo.sort(function (a, b) { return far(b) - far(a); });
      var p = todo.pop(), k = Math.round(p.x) + "," + Math.round(p.y), hit = null;
      if (seen[k]) continue;
      seen[k] = 1;
      for (var i = 0; i < sol.length && !hit; i++) {
        var b = bb(sol[i]);
        if (p.x < b.x + b.w + 4 && b.x < p.x + w + 4 && p.y < b.y + b.h + 4 && b.y < p.y + h + 4) hit = b;
      }
      if (!hit) return p;
      todo.push({ x: hit.x + hit.w + gap, y: p.y }, { x: hit.x - w - gap, y: p.y }, { x: p.x, y: hit.y + hit.h + gap }, { x: p.x, y: hit.y - h - gap });
    }
    return { x: x, y: y };
  }
  function ghostAt(e) {
    var s = protoSize(proto(tool));
    if (!s.w) { ghost.hidden = true; return; }
    var p = freeSpot((e.clientX - vrc.left - cam.x) / cam.z - s.w / 2, (e.clientY - vrc.top - cam.y) / cam.z - s.h / 2, s.w, s.h);
    ghost.hidden = false;
    ghost.style.cssText = "left:" + (cam.x + p.x * cam.z) + "px;top:" + (cam.y + p.y * cam.z) + "px;width:" + s.w * cam.z + "px;height:" + s.h * cam.z + "px";
  }
  /** A new text item with the caret in it: it starts existing once something is typed. */
  function writeNew(it) {
    allItems.push(putOn(it, curPage)); fresh[it.id] = 1; index();
    cull(); setSel([it.id]);
    startEdit(it.id, {});
  }
  function addText(p) { if (!full()) writeNew({ id: newId(), type: "text", text: "", x: rnd(p.x), y: rnd(p.y - 11) }); }
  /** Another item like the selected one, beside it, ready to type in (Ctrl+Enter). */
  function addNext() {
    endEdit();
    var it = sel.length === 1 && byId[sel[0]];
    if (!it || !TEXTY[it.type] || it.type === "section" || !canEdit() || full()) return;
    var b = bb(it), spot = freeSpot(b.x + b.w + 24, b.y, b.w, b.h), next = { id: newId(), type: it.type, text: "", x: rnd(spot.x), y: rnd(spot.y) };
    ["w", "h", "kind", "color", "stroke", "hollow", "size", "align"].forEach(function (k) { if (it[k] != null) next[k] = it[k]; });
    if (it.type === "text") return writeNew(next);
    if (addItems([next], true)) { reveal(bb(next)); startEdit(next.id, { fresh: next.type === "note" ? [next.id] : null }); }
  }
  function placeItem(gg, p, e) {
    if (!canEdit() || full()) return setTool("select");
    var it = proto(tool), dragged = dist(gg.s0, e) > 10;
    var r = { x: Math.min(p.x, gg.p0.x), y: Math.min(p.y, gg.p0.y), w: Math.abs(p.x - gg.p0.x), h: Math.abs(p.y - gg.p0.y) };
    it.id = newId();
    if (it.type === "text") {
      it.x = rnd(dragged ? r.x : p.x); it.y = rnd(dragged ? r.y : p.y - 11);
      if (dragged && r.w > 60) it.w = rnd(r.w);
      setTool("select"); writeNew(it);
      return;
    }
    var s = protoSize(it);
    if (dragged && it.type !== "table") { it.w = Math.max(40, rnd(r.w)); it.h = Math.max(40, rnd(r.h)); it.x = rnd(r.x); it.y = rnd(r.y); }
    else { var f = freeSpot(p.x - s.w / 2, p.y - s.h / 2, s.w, s.h); it.x = rnd(f.x); it.y = rnd(f.y); }
    setTool("select");
    if (!addItems([it], true)) return;
    if (it.type === "table") editCell(it.id, 0, 0); else startEdit(it.id, { all: it.type === "section", fresh: it.type === "note" ? [it.id] : null });
  }

  function startPinch() {
    var k = Object.keys(pointers), a = pointers[k[0]], b = pointers[k[1]];
    g = { type: "pinch", d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2 - vrc.left, my: (a.y + b.y) / 2 - vrc.top, cam: { x: cam.x, y: cam.y, z: cam.z } };
  }
  function pinchMove() {
    var k = Object.keys(pointers);
    if (k.length < 2) return;
    var a = pointers[k[0]], b = pointers[k[1]], z = clamp(g.cam.z * Math.hypot(a.x - b.x, a.y - b.y) / g.d0, 0.1, 4);
    var mx = (a.x + b.x) / 2 - vrc.left, my = (a.y + b.y) / 2 - vrc.top, wx = (g.mx - g.cam.x) / g.cam.z, wy = (g.my - g.cam.y) / g.cam.z;
    setCam(mx - wx * z, my - wy * z, z);
  }
  view.addEventListener("pointerdown", onDown);
  view.addEventListener("pointermove", onMove);
  view.addEventListener("pointerup", onUp);
  view.addEventListener("pointercancel", onUp);
  view.addEventListener("pointerleave", function () { ghost.hidden = true; });
  view.addEventListener("wheel", function (e) {
    // a note's editor or a menu keeps its own scroll; a ctrl+wheel over a note being written still zooms (V6i N3)
    if (C.thumb || e.target.closest(".bd-ctx") || (!(e.ctrlKey || e.metaKey) && e.target.closest(".bd-edit"))) return;
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) zoomAt(e.clientX - vrc.left, e.clientY - vrc.top, cam.z * Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0022)));
    else {
      var dx = e.deltaX, dy = e.deltaY;
      if (e.deltaMode === 1) { dx *= 32; dy *= 32; }
      if (e.shiftKey && !dx) { dx = dy; dy = 0; }
      setCam(cam.x - dx, cam.y - dy, cam.z);
    }
  }, { passive: false });
  view.addEventListener("dragstart", function (e) { e.preventDefault(); });
  // The canvas never scrolls (overflow: clip; a browser without it scrolls on focus and this puts it
  // back): the camera is the only way the scene moves, so the stored view stays true. What the
  // keyboard focuses inside an item (a link in a block) is brought into view by panning instead.
  [root, view, ui].forEach(function (el) {
    el.addEventListener("scroll", function () { if (el.scrollTop || el.scrollLeft) { el.scrollTop = 0; el.scrollLeft = 0; } });
  });
  world.addEventListener("focusin", function (e) {
    var el = e.target.closest && e.target.closest(".bd-it"), it = el && byId[el.getAttribute("data-id")];
    if (!it || e.target === el) return;
    measureView();
    var r = e.target.getBoundingClientRect && e.target.getBoundingClientRect();
    if (r && r.width + r.height > 0) {          // the focused thing itself (a link), in board units
      var p = toWorld({ clientX: r.left, clientY: r.top });
      reveal({ x: p.x, y: p.y, w: r.width / cam.z, h: r.height / cam.z });
    } else reveal(bb(it));
  });

  // ------------------------------------------------------------------ popovers and menus
  var popEl = null, popAnchor = null, popKeyed = false;
  function closeMenu() { var m = document.querySelector(".kit-menu"); if (m && m.close) m.close(); }
  function closePop() {
    if (!popEl) return;
    var held = popEl.contains(document.activeElement);
    popEl.remove(); popEl = null; popAnchor = null; if (!naming && !linkFor) openField = null;
    if (held) view.focus({ preventScroll: true });          // the keys stay with the board
    document.removeEventListener("pointerdown", popOut, true);
  }
  // A press outside only closes it (kit.swallowPress).
  function popOut(e) { if (popEl && !popEl.contains(e.target) && !(popAnchor && popAnchor.contains && popAnchor.contains(e.target))) { kit.swallowPress(e); closePop(); } }
  /** A small panel by its button (colours, shapes, a size). Clicking the button again closes it. */
  function pop(anchor, content, label) {
    var again = popAnchor === anchor, keyed = kit.openedByKeys(anchor);
    closePop(); closeMenu();
    if (again) return null;
    var p = h("div", { "class": "bd-pop", role: "dialog", "aria-label": label });
    p.appendChild(content);
    document.body.appendChild(p);
    var r = anchor.getBoundingClientRect(), ph = p.offsetHeight, pw = p.offsetWidth, above = r.top - 8 - ph >= 8;
    p.style.top = (above ? r.top - 8 - ph : Math.min(r.bottom + 8, innerHeight - ph - 8)) + "px";
    p.style.left = clamp(r.left + r.width / 2 - pw / 2, 8, Math.max(8, innerWidth - pw - 8)) + "px";
    p.addEventListener("keydown", function (e) { if (e.key === "Escape") { e.stopPropagation(); escPop(); } else kit.tabInside(p, e); });
    popEl = p; popAnchor = anchor; popKeyed = keyed;
    if (keyed || !anchor.isConnected) { var first = p.querySelector("[aria-pressed='true']") || p.querySelector("button,input"); if (first) first.focus({ preventScroll: true }); }
    setTimeout(function () { document.addEventListener("pointerdown", popOut, true); }, 0);
    return p;
  }
  function escPop() { var anchor = popAnchor, keyed = popKeyed; closePop(); if (anchor.isConnected) kit.focusBack(anchor, keyed); }
  function menu(anchor, list) { closePop(); kit.menu(anchor, list); }
  /** Something to open a menu or a popover at that is no button: a box in the window. */
  function spotAnchor(x, y, w, h2) {
    return { getBoundingClientRect: function () { return { left: x, right: x + w, top: y, bottom: y + h2, width: w, height: h2 }; }, contains: function () { return false; }, focus: function (o) { view.focus(o); } };
  }
  function selAnchor() {
    measureView();
    var b = scr(union(selItems().map(bb)) || { x: 0, y: 0, w: 0, h: 0 });
    return spotAnchor(clamp(b.x, 8, vw - 8) + vrc.left, clamp(b.y, 8, vh - 8) + vrc.top, Math.max(0, Math.min(b.w, vw - 16)), Math.max(0, Math.min(b.h, vh / 2)));
  }
  /** Rows of icon buttons in a popover: [[icon, label, on, run]]. */
  function iconPop(anchor, label, rows) {
    pop(anchor, h("div", { "class": "bd-popcol" }, rows.map(function (row) {
      return h("div", { "class": "kit-seg" }, row.map(function (x) {
        return h("button", { type: "button", "class": "kit-btn", title: x[1], "aria-label": x[1], "aria-pressed": x[2] ? "true" : "false", html: kit.icon(x[0]), onclick: function () { closePop(); x[3](); } });
      }));
    })), label);
  }
  /** A number with its unit in a popover: run(value, patch) as it is set; Enter closes. While it is typed, run gets
   *  a patch that only tells the ops. */
  function numField(label, value, lo, hi, run) {
    var inp = h("input", { type: "number", min: lo, max: hi, value: value, "aria-label": label });
    function take(put) { var v = parseFloat(inp.value); if (isFinite(v)) run(clamp(v, lo, hi), put); }
    inp.addEventListener("input", function () { openField = function () { var ops = []; take(function (ids, make) { ops = patchOps(ids, make).fwd; }); return ops; }; });
    inp.addEventListener("change", function () { openField = null; take(patch); });
    inp.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); inp.blur(); closePop(); } });
    return h("label", { "class": "bd-num" }, [label, inp, h("span", { text: "px" })]);
  }
  function swatches(names, cur, isFill, onPick, extra) {
    var box = h("div", { "class": "bd-sw" });
    names.forEach(function (n) {
      var b = h("button", { type: "button", "class": "bd-swatch" + (cur === n ? " on" : ""), title: T.colours[n], "aria-label": T.colours[n], "aria-pressed": cur === n ? "true" : "false",
        onclick: function () { closePop(); onPick(n); } });
      b.style.background = "var(--bd-" + (isFill ? "f" : "s") + "-" + n + ")";
      if (isFill) b.style.borderColor = "var(--bd-l-" + n + ")";
      box.appendChild(b);
    });
    var ci = h("input", { type: "color", "class": "bd-custom", title: T.custom, "aria-label": T.custom, value: HEX.test(cur || "") ? cur : "#888888" });
    ci.addEventListener("change", function () { closePop(); if (HEX.test(ci.value)) onPick(ci.value.toLowerCase()); });
    box.appendChild(ci);
    var wrap = h("div", { "class": "bd-popcol" }, [box]);
    (extra || []).forEach(function (x) { wrap.appendChild(x); });
    return wrap;
  }

  // ------------------------------------------------------------------ the tools: a pill at the bottom, the pens' tray above it
  var toolBtn = {}, toolsEl = h("div", { "class": "bd-tools bd-chrome", "data-comment-keep": "", role: "toolbar", "aria-label": T.gTools });
  var trayEl = h("div", { "class": "bd-tray bd-chrome", "data-comment-keep": "", role: "toolbar", "aria-label": T.draw, hidden: true }), trayMore = false;
  // [tool, name, key, icon]; null: a line between two groups
  var TOOLS = [["select", T.select, "V", "cursor"], ["hand", T.hand, "H", "hand"], null, ["text", T.text, "T", "text"], ["sticky", T.sticky, "S", "sticky"],
    ["draw", T.draw, "P", "pencil"], ["shape", T.shape, "", ""], ["image", T.image, "", "image"], ["stickers", T.stickers, "E", "smiley"]];
  // A key alone: [tool, the shape or the pen it takes]
  var TOOLKEY = { v: ["select"], h: ["hand"], t: ["text"], s: ["sticky"], n: ["sticky"], e: ["stickers"], p: ["draw", "pen"], m: ["draw", "marker"], u: ["draw", "highlight"], w: ["draw", "eraser"],
    r: ["shape", "rect"], o: ["shape", "ellipse"], d: ["shape", "diamond"], l: ["shape", "arrow"], x: ["shape", "arrow"], a: ["shape", "section"], f: ["shape", "section"] };
  var canAsk = live && !!hm.board.ask;
  function shapeName(k) { return k === "arrow" ? T.arrow : k === "section" ? T.section : k === "table" ? T.table : k === "text" ? T.text : T.kinds[k] || k; }
  function shapeIcon(k) { return k === "arrow" ? kit.icon("slConnector") : k === "section" ? kit.icon("frame") : k === "text" ? kit.icon("text") : kindIcon(k); }
  function toolSync() {
    for (var k in toolBtn) toolBtn[k].setAttribute("aria-pressed", k === tool ? "true" : "false");
    if (toolBtn.draw) {
      toolBtn.draw.innerHTML = penIcon(penNow()) + '<i class="bd-pendot"></i>';
      toolBtn.draw.querySelector("i").style.background = strokeOf(prefs.penColor);
    }
    if (toolBtn.shape) { toolBtn.shape.innerHTML = shapeIcon(prefs.shape); toolBtn.shape.title = shapeName(prefs.shape); }
    root.setAttribute("data-tool", tool);
    traySync();
  }
  /** The tool in hand; `what`: the shape or the pen it takes from now on. */
  function setTool(t, what) {
    if (ro) return;
    if (t === "image") return pickImage();
    if (t === "stickers") return stickerPop(toolBtn.stickers);
    endEdit(); setInteract(null); closePop(); endMode();
    if (what) { prefs[t] = what; savePrefs(); }
    if (t !== tool) trayMore = false;
    tool = t; ghost.hidden = true;
    toolSync(); drawUi();
  }
  /** The pens over the tools while one is in hand; pressed again, the one in hand shows its widths and colours. */
  function traySync() {
    trayEl.hidden = tool !== "draw";
    if (trayEl.hidden) return;
    kit.keepFocus(trayEl, function () {
      var pens = h("div", { "class": "bd-row" }, PENS.map(function (pen) {
        var on = pen === penNow();
        return h("button", { type: "button", "class": "kit-btn bd-tb", title: pen[1], "aria-label": pen[1], "aria-pressed": on ? "true" : "false", "aria-expanded": on && pen[3] ? String(trayMore) : null, html: penIcon(pen),
          onclick: function () { trayMore = on && !trayMore; prefs.draw = pen[0]; savePrefs(); toolSync(); } });
      })), more = [];
      if (trayMore && penNow()[3]) more = [h("div", { "class": "bd-row" }, penNow()[3].map(function (width, i) {
        var b = h("button", { type: "button", "class": "kit-btn bd-tb", title: width + " px", "aria-label": T.width + ": " + width + " px", "aria-pressed": width === penWidth() ? "true" : "false", html: "<i class=\"bd-wdot\"></i>",
          onclick: function () { prefs.widths[prefs.draw] = width; savePrefs(); toolSync(); } });
        b.firstChild.style.width = b.firstChild.style.height = 5 + i * 5 + "px";
        return b;
      }).concat([sep(), swatches(STROKES, prefs.penColor, false, function (c) { prefs.penColor = c; savePrefs(); toolSync(); })]))];
      trayEl.replaceChildren.apply(trayEl, more.concat([pens]));
    });
  }
  function shapePop(anchor, cur, kinds, onPick) {
    pop(anchor, h("div", { "class": "bd-kinds" }, kinds.map(function (k) {
      var name = shapeName(k);
      return h("button", { type: "button", "class": "bd-kind" + (cur === k ? " on" : ""), title: name, "aria-label": name, "aria-pressed": cur === k ? "true" : "false", html: shapeIcon(k),
        onclick: function () { closePop(); onPick(k); } });
    })), T.shapes);
  }

  // Stickers: an emoji as a large text item, so Hermes reads and sets it like any other. Each with the words it is found by.
  var STICKERS = ("\uD83D\uDC4D thumbs up like yes tetszik igen|\uD83D\uDC4E thumbs down no nem|\uD83D\uDC4F clap bravo taps|\uD83D\uDE4C hooray celebrate hurr\u00E1|\uD83D\uDCAA strong er\u0151s|\uD83D\uDC40 eyes look n\u00E9zd szem|\uD83D\uDC4B hello wave szia|" +
    "\uD83D\uDE00 smile happy mosoly|\uD83D\uDE02 laugh joy nevet|\uD83D\uDE0D love szeret|\uD83E\uDD14 think hmm gondol|\uD83D\uDE2E wow surprise meglepet\u00E9s|\uD83D\uDE22 sad cry szomor\u00FA|\uD83D\uDE21 angry m\u00E9rges|" +
    "\uD83D\uDE0E cool l\u00E1za|\uD83E\uDD29 star excited izgatott|\uD83D\uDE34 sleep alszik|\uD83E\uDD2F mind blown d\u00F6bbenet|\uD83E\uDD73 party buli|\uD83D\uDE45 stop no nem|\uD83E\uDD37 dunno shrug nem tudom|" +
    "\uD83D\uDC96 heart sz\u00EDv|\uD83D\uDD25 fire hot t\u0171z|\u2B50 star csillag|\u2728 sparkle new csillog\u00E1s \u00FAj|\uD83C\uDF89 party celebrate \u00FCnnep|\uD83C\uDFC6 trophy win kupa|\uD83C\uDFAF target goal c\u00E9l|" +
    "\u2705 done check k\u00E9sz pipa|\u274C wrong cross rossz|\u2753 question k\u00E9rd\u00E9s|\u2757 important fontos|\uD83D\uDEA7 work in progress wip munka|\uD83D\uDED1 stop|\uD83D\uDEA9 flag risk z\u00E1szl\u00F3 kock\u00E1zat|" +
    "\uD83D\uDCA1 idea \u00F6tlet|\uD83D\uDE80 rocket launch rak\u00E9ta|\u23F0 clock deadline \u00F3ra hat\u00E1rid\u0151|\uD83D\uDCC5 calendar date napt\u00E1r|\uD83D\uDCCC pin rajzsz\u00F6g|\uD83D\uDD12 lock private z\u00E1r|\uD83D\uDCB0 money cost p\u00E9nz|" +
    "\uD83D\uDCC8 growth up n\u00F6veked\u00E9s|\uD83D\uDCC9 down decline cs\u00F6kken\u00E9s|\uD83D\uDC1B bug hiba|\uD83D\uDD27 fix tool jav\u00EDt\u00E1s|\u2615 coffee break k\u00E1v\u00E9 sz\u00FCnet|\uD83C\uDF55 pizza food \u00E9tel|\uD83C\uDF31 grow plant n\u00F6v\u00E9ny").split("|");
  var stickerWords = "";                      // of a sticker asked for and not sent (Cancel): in the field again
  function stickerPop(anchor) {
    var find = h("input", { type: "text", "class": "bd-linkin", placeholder: T.stickSearch, "aria-label": T.stickSearch, spellcheck: "false", value: stickerWords }), grid = h("div", { "class": "bd-stickers" });
    function show() {
      var asked = find.value.trim(), hits = STICKERS.filter(function (s) { return s.toLowerCase().indexOf(asked.toLowerCase()) >= 0; });
      grid.replaceChildren.apply(grid, hits.map(function (s) {
        var emoji = s.split(" ")[0];
        return h("button", { type: "button", "class": "bd-kind", title: s.split(" ")[1], "aria-label": s.split(" ").slice(1).join(" "), text: emoji, onclick: function () { closePop(); addSticker(emoji); } });
      }));
      if (!asked) grid.insertBefore(h("button", { type: "button", "class": "bd-stickdot", title: T.stickDot, "aria-label": T.stickDot, onclick: function () { closePop(); addDot(); } }), grid.firstChild);
      if (!hits.length) grid.appendChild(h("p", { text: T.stickNone }));
      if (canAsk && asked) grid.appendChild(h("button", { type: "button", "class": "kit-btn bd-wide", text: T.stickAsk, onclick: function () {
        asked = stickerWords = fitting(asked, 1500);   // (a request takes 2,000 characters)
        closePop();
        askHermes(fill(T.stickPrompt, { q: asked }), function () { if (stickerWords === asked) stickerWords = ""; });
      } }));
    }
    find.addEventListener("input", show);
    show();
    endEdit(); endMode();
    if (pop(anchor, h("div", { "class": "bd-popcol" }, [find, grid]), T.stickers)) find.focus();
  }
  function addSticker(emoji) {
    var it = { type: "text", text: emoji, size: "huge", align: "center" };   // (no width: words typed on it make it wider)
    stick(it, G.bounds(Object.assign({ x: 0, y: 0 }, it), {}));
  }
  /** A dot to vote or mark with. */
  function addDot() { stick({ type: "box", kind: "ellipse", text: "", color: "#e5484d", stroke: "none", w: 32, h: 32 }, { w: 32, h: 32 }); }
  function stick(it, box) {
    var v = viewWorld(), spot = freeSpot(v.x + v.w / 2 - box.w / 2, v.y + v.h / 2 - box.h / 2, box.w, box.h);
    it.id = newId();
    it.x = rnd(spot.x); it.y = rnd(spot.y);
    setTool("select");
    addItems([it], true);
  }

  // ------------------------------------------------------------------ the top row: comments at the right; without a host that takes its commands, the board's menu at the left
  var menuBtn = kit.button("", "more", function () {
    menu(menuBtn, [{ label: T.undo, keys: "Ctrl+Z", disabled: !undoS.length || !canEdit(), onClick: undo }, { label: T.redo, keys: "Ctrl+Shift+Z", disabled: !redoS.length || !canEdit(), onClick: redo },
      { label: T.find, keys: "Ctrl+F", onClick: function () { openFind(false); } }, { sep: true }].concat(viewItems(), [{ sep: true }, { label: T.exp, items: exportList().map(function (x) { return { label: x.label, onClick: x.run }; }) }]));
  }, T.menu);
  menuBtn.setAttribute("aria-label", T.menu); menuBtn.setAttribute("aria-haspopup", "menu");
  var pageBtn = h("button", { type: "button", "class": "kit-btn bd-pagebtn", "aria-haspopup": "dialog", "aria-expanded": "false", onclick: function () { if (pagesEl) closePages(); else openPages(); } });
  var topEl = h("div", { "class": "bd-top bd-chrome", "data-comment-keep": "", role: "toolbar", "aria-label": T.pages }, [pageBtn, menuBtn]);
  var commentsEl = h("div", { "class": "bd-comments bd-chrome", "data-comment-keep": "", role: "toolbar", "aria-label": T.comment });

  // The timer: this viewer's own, so it is kept with their page and drafts (hm.storage), never on the board. `ends`: when
  // it runs out (0: it stands), `left`: ms left while it stands, `set`: what it goes back to. Only while it runs does
  // anything tick: one timeout to the next full second.
  var MINUTE = 60000, timer = { set: 5 * MINUTE, left: 5 * MINUTE, ends: 0 }, clockTick = null, clockEls = null;
  var timerBtn = kit.button("", "timer", openTimer, T.timer), timerLeft = timerBtn.appendChild(h("span", { hidden: true }));
  timerBtn.classList.add("bd-timerbtn"); timerBtn.setAttribute("aria-label", T.timer); timerBtn.setAttribute("aria-haspopup", "dialog");
  function clockLeft() { return timer.ends ? Math.max(0, timer.ends - Date.now()) : timer.left; }
  function clockText() { var s = Math.ceil(clockLeft() / 1000); return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0"); }
  function drawClock() {
    var words = clockText(), runs = !!timer.ends;
    timerLeft.hidden = !runs; timerLeft.textContent = words; timerBtn.classList.toggle("on", runs);
    if (!clockEls || !clockEls.time.isConnected) return;
    clockEls.time.textContent = words;
    if (clockEls.runs === runs) return;
    clockEls.runs = runs; clockEls.go.innerHTML = kit.icon(runs ? "pause" : "play"); clockEls.go.title = runs ? T.timerStop : T.timerGo; clockEls.go.setAttribute("aria-label", clockEls.go.title);
  }
  function runClock() {
    clearTimeout(clockTick);
    if (timer.ends && clockLeft() <= 0) { timer.ends = 0; timer.left = timer.set; keepClock(); kit.toast(T.timerEnd, 8000); }
    drawClock();
    if (timer.ends) clockTick = setTimeout(runClock, clockLeft() % 1000 || 1000);
  }
  function keepClock() { if (hm.storage) hm.storage.set("timer", timer).catch(function () {}); }
  function startStop() {
    if (timer.ends) { timer.left = clockLeft(); timer.ends = 0; } else timer.ends = Date.now() + timer.left;
    keepClock(); runClock();
  }
  function addMinutes(n) {
    var left = Math.min(99 * MINUTE, Math.max(timer.ends ? 1000 : MINUTE, clockLeft() + n * MINUTE));
    if (timer.ends) timer.ends = Date.now() + left; else timer.left = timer.set = left;
    keepClock(); runClock();
  }
  function openTimer() {
    clockEls = { time: h("output", { role: "timer", "aria-live": "off" }), go: h("button", { type: "button", "class": "kit-btn bd-timergo", onclick: startStop }), runs: null };
    var more = kit.button("", "plus", function () { addMinutes(1); }, T.timerMore), less = kit.button("", "minus", function () { addMinutes(-1); }, T.timerLess);
    more.setAttribute("aria-label", T.timerMore); less.setAttribute("aria-label", T.timerLess);
    pop(timerBtn, h("div", { "class": "bd-timer" }, [clockEls.go, clockEls.time, h("span", {}, [more, less])]), T.timer);
    drawClock();
  }
  var banner = h("div", { "class": "bd-banner", hidden: true });
  menuBtn.hidden = true;                      // (till the host says it does not take the commands)
  var topWide = 0;
  /** Where the top row ends at the left, for the selection's toolbar to keep off (measured once per change). */
  function topEnd() { return topWide || (topWide = topEl.offsetLeft + topEl.offsetWidth + 8); }

  // ------------------------------------------------------------------ pages: the one on screen, and their list under the top left button
  /** Nothing half done is taken along to another page or an earlier version. */
  function settleHere() { endEdit(); if (naming) naming.end(true); nudgeEnd(); cancelGesture(); setInteract(null); closePop(); endMode(); }
  function showPage(id) {
    if (id === curPage || !pageById(id)) return;
    settleHere(); keepCam();
    resetNodes();
    curPage = id; sel = [];
    index(); openCam(); afterChange(); drawPages();
    liveEl.textContent = pageName(pageById(id));
    if (live && !preview && hm.storage) hm.storage.set("page", id).catch(function () {});
  }
  var pagesEl = null, naming = null;          // the open list; the row being renamed: {id, end(keep)}
  var toldSeveral = null;
  /** The button and the open list as the pages are now; the exports are told again when one page became several. */
  function drawPages() {
    var several = pages.length > 1, name = pageName(pageById(curPage));
    pageBtn.innerHTML = (several ? '<span class="bd-pagecount">' + pages.length + "</span>" : "") + '<span class="bd-pagename">' + kit.esc(name) + "</span>" + CARET;
    pageBtn.title = T.pages; pageBtn.setAttribute("aria-label", T.pages + ": " + name);
    topWide = 0;
    if (pagesEl && !naming) listPages();
    if (live && toldSeveral !== several) {
      toldSeveral = several;
      kit.exports(exportList()).then(function (took) { menuBtn.hidden = !!took; topWide = 0; });
    }
  }
  function openPages() {
    settleHere(); closeMenu();
    var keyed = kit.openedByKeys(pageBtn);
    pagesEl = topEl.appendChild(h("div", { "class": "bd-pages bd-chrome", role: "dialog", "aria-label": T.pages }));
    pagesEl.addEventListener("keydown", pagesKey);
    pageBtn.setAttribute("aria-expanded", "true");
    listPages();
    if (keyed) focusPage(curPage);
    document.addEventListener("pointerdown", pagesOut, true);
  }
  function closePages(back) {
    if (!pagesEl) return;
    if (naming) naming.end(true);
    var held = pagesEl.contains(document.activeElement);
    pagesEl.remove(); pagesEl = null;
    pageBtn.setAttribute("aria-expanded", "false");
    document.removeEventListener("pointerdown", pagesOut, true);
    if (back) kit.focusBack(pageBtn, true); else if (held) view.focus({ preventScroll: true });
  }
  // A press outside only closes it (kit.swallowPress); its own menus and questions are not outside.
  function pagesOut(e) { if (!topEl.contains(e.target) && !e.target.closest(".kit-menu,.bd-pop")) { kit.swallowPress(e); closePages(); } }
  function pageRows() { return Array.prototype.slice.call(pagesEl.querySelectorAll(".bd-pagerow")); }
  function rowOf(id) { return pageRows().filter(function (row) { return row.getAttribute("data-page") === id; })[0]; }
  function focusPage(id) { var row = pagesEl && rowOf(id); if (row) row.firstChild.focus({ preventScroll: true }); }
  function listPages() {
    var focused = document.activeElement, row = pagesEl.contains(focused) && focused.closest(".bd-pagerow");
    pagesEl.textContent = "";
    pagesEl.append.apply(pagesEl, pages.map(pageRow));
    if (canEdit()) pagesEl.append(h("div", { "class": "bd-pageline" }), h("button", { type: "button", "class": "kit-btn bd-newpage", disabled: pages.length >= MAX_PAGES, html: kit.icon("plus") + "<span>" + kit.esc(T.newPage) + "</span>", onclick: newPage }));
    if (row) focusPage(pageById(row.getAttribute("data-page")) ? row.getAttribute("data-page") : curPage);
  }
  function pageRow(page) {
    var open = h("button", { type: "button", "class": "bd-pageopen", text: pageName(page), title: pageName(page), "aria-current": page.id === curPage ? "page" : null, onclick: function () { showPage(page.id); } });
    var more = canEdit() ? kit.button("", "more", function () { menu(more, pageMenu(page)); }, T.more) : null;
    if (more) { more.setAttribute("aria-label", T.more + ": " + pageName(page)); more.setAttribute("aria-haspopup", "menu"); }
    var row = h("div", { "class": "bd-pagerow" + (page.id === curPage ? " on" : ""), "data-page": page.id }, [open, more]);
    row.addEventListener("contextmenu", function (e) { e.preventDefault(); if (more && !naming) menu(spotAnchor(e.clientX, e.clientY, 0, 0), pageMenu(page)); });
    open.addEventListener("pointerdown", function (e) { if (!e.button && canEdit() && pages.length > 1) dragPage(e, row); });
    return row;
  }
  function pageMenu(page) {
    var place = pagePlace(page.id);
    function to(by) { return function () { placePage(page.id, place + by); }; }
    return [{ label: T.renamePage, keys: "F2", onClick: function () { renamePage(page.id); } }, { label: T.dupPage, disabled: pages.length >= MAX_PAGES, onClick: function () { copyPage(page); } },
      hm.copyLink && { label: T.linkPage, onClick: function () { copyLink(PAGE_MARK + page.id); } }, { sep: true },
      { label: T.move, disabled: pages.length < 2, items: [{ label: T.moveUp, keys: "Alt+↑", disabled: !place, onClick: to(-1) }, { label: T.moveDown, keys: "Alt+↓", disabled: place === pages.length - 1, onClick: to(1) }] }, { sep: true },
      { label: T.delPage, keys: "Delete", danger: true, disabled: pages.length < 2, onClick: function () { askDeletePage(page); } }];
  }
  function pagesKey(e) {
    if (typingIn(e.target)) return;
    var row = e.target.closest(".bd-pagerow"), page = row && pageById(row.getAttribute("data-page")), by = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
    if (e.key === "Escape") closePages(true);
    else if (by && e.altKey) { if (page && canEdit()) placePage(page.id, pagePlace(page.id) + by); }
    else if (by) {
      var stops = pageRows().map(function (x) { return x.firstChild; }).concat(pagesEl.querySelector(".bd-newpage") || []), at = stops.indexOf(row ? row.firstChild : e.target);
      stops[(at + by + stops.length) % stops.length].focus();
    }
    else if (page && canEdit() && e.key === "F2") renamePage(page.id);
    else if (page && canEdit() && e.key === "Delete") askDeletePage(page);
    else if (page && canEdit() && (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey))) row.lastChild.click();
    else return;
    e.preventDefault(); e.stopPropagation();
  }
  /** A page's name typed in its row: Enter or a press elsewhere keeps it, Esc does not. */
  function renamePage(id) {
    var page = pageById(id), row = pagesEl && rowOf(id), was = pageName(page);
    if (!row) return;
    var field = h("input", { type: "text", "class": "bd-linkin bd-pagein", value: was, "aria-label": T.renamePage, spellcheck: "false" });
    openField = function () {
      var name = field.value.trim().slice(0, MAX_PAGE_NAME);
      return name && name !== was ? [{ op: "page", id: id, name: name }] : [];
    };
    naming = { id: id, end: function (keep) {
      var name = keep ? fitting(field.value.trim(), MAX_PAGE_NAME) : "";
      naming = openField = null;
      if (name && name !== was) doEdit([{ op: "page", id: id, name: name }], [{ op: "page", id: id, name: was }]); else drawPages();
    } };
    field.addEventListener("keydown", function (e) {
      if (e.key !== "Enter" && e.key !== "Escape") return;
      e.preventDefault(); e.stopPropagation();
      if (naming) naming.end(e.key === "Enter");
      focusPage(id);
    });
    field.addEventListener("blur", function () { if (naming) naming.end(true); });
    row.textContent = ""; row.appendChild(field);
    field.focus(); field.select();
  }
  /** `name`, or with the first number after it that makes it the only one. */
  function freeName(name) {
    var taken = pages.map(pageName), free = name, n = 2;
    while (taken.indexOf(free) >= 0) free = name + " " + n++;
    return free;
  }
  function nextPageName() {
    var n = pages.length + 1, taken = pages.map(pageName);
    while (taken.indexOf(fill(T.pageN, { n: n })) >= 0) n++;
    return fill(T.pageN, { n: n });
  }
  function newPage() {
    var id = newId("p");
    doEdit([{ op: "page", id: id, name: nextPageName(), at: pages.length }], [{ op: "delete_page", id: id }]);
    showPage(id);
    renamePage(id);
  }
  /** The page with all that is on it once more, right after it. */
  function copyPage(page) {
    var id = newId("p"), list = copiesOf(onPage(page.id), null, 0, 0, id);
    if (list.length > MAX_ITEMS - allItems.length) return kit.toast(T.limit);
    var made = { op: "page", id: id, name: freeName(fill(T.copyOf, { name: pageName(page) }).slice(0, 76)), at: pagePlace(page.id) + 1 };
    doEdit([made].concat(list.length ? [{ op: "add", items: list }] : []), (list.length ? [{ op: "delete", ids: list.map(function (it) { return it.id; }) }] : []).concat([{ op: "delete_page", id: id }]));
    closePages();
    showPage(id);
  }
  function placePage(id, at) {
    if (at < 0 || at >= pages.length || at === pagePlace(id)) return;
    doEdit([{ op: "page", id: id, at: at }], [{ op: "page", id: id, at: pagePlace(id) }]);
  }
  /** A row dragged to another place in the list. */
  function dragPage(e, row) {
    var from = e.clientY, id = row.getAttribute("data-page"), others = pageRows().filter(function (other) { return other !== row; }), to = -1;
    function unmark() { others.forEach(function (other) { other.classList.remove("bd-before", "bd-after"); }); }
    function move(ev) {
      if (to < 0 && Math.abs(ev.clientY - from) < DRAG) return;
      to = others.filter(function (other) { var b = other.getBoundingClientRect(); return b.top + b.height / 2 < ev.clientY; }).length;
      row.classList.add("bd-dragged"); unmark();
      if (to < others.length) others[to].classList.add("bd-before"); else others[to - 1].classList.add("bd-after");
    }
    function drop(ev) {
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", drop); window.removeEventListener("pointercancel", drop);
      if (to < 0) return;
      row.classList.remove("bd-dragged"); unmark();
      function noClick(click) { click.stopPropagation(); }
      window.addEventListener("click", noClick, true); setTimeout(function () { window.removeEventListener("click", noClick, true); }, 0);
      if (ev.type === "pointerup") placePage(id, to);
    }
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", drop); window.addEventListener("pointercancel", drop);
  }
  function askDeletePage(page) {
    var held = onPage(page.id).length;
    if (pages.length < 2) return;
    if (!held) return deletePage(page);
    confirmPop(rowOf(page.id) || pageBtn, T.delPage, fill(T.delPageAsk, { name: pageName(page), n: held }), T.delPage, function () { deletePage(page); });
  }
  /** The page and all on it, as one undo step. */
  function deletePage(page) {
    var set = {}, ids = onPage(page.id).map(function (it) { set[it.id] = 1; return it.id; });
    doEdit((ids.length ? [{ op: "delete", ids: ids }] : []).concat([{ op: "delete_page", id: page.id }]),
      [{ op: "page", id: page.id, name: pageName(page), at: pagePlace(page.id) }].concat(ids.length ? [{ op: "add", items: withAt(set) }] : []));
    focusPage(curPage);
  }
  /** The selection onto another page (null: a new one, which is shown). An arrow goes along with both its ends;
   *  one that would lose an end is cut. */
  function sendToPage(id) {
    endEdit();
    if (!id && pages.length >= MAX_PAGES) return kit.toast(T.pagesFull);
    var going = {}, cut = {}, to = id || newId("p"), name = id ? pageName(pageById(id)) : nextPageName();
    moveSet(sel).forEach(function (one) { going[one] = 1; });
    items.forEach(function (arrow) {
      if (arrow.type !== "arrow") return;
      var ends = [arrow.from, arrow.to].filter(function (end) { return typeof end === "string"; }), along = ends.filter(function (end) { return going[end]; }).length;
      if (ends.length && along === ends.length) going[arrow.id] = 1;
      else if (ends.length) { delete going[arrow.id]; if (along) cut[arrow.id] = 1; }
    });
    var ids = Object.keys(going), lost = Object.keys(cut);
    if (!ids.length) return;
    var fwd = [{ op: "move", ids: ids, dx: 0, dy: 0, page: to }], inv = [{ op: "move", ids: ids, dx: 0, dy: 0, page: curPage }];
    if (lost.length) { fwd.unshift({ op: "delete", ids: lost }); inv.push({ op: "add", items: withAt(cut) }); }
    if (!id) { fwd.unshift({ op: "page", id: to, name: name, at: pages.length }); inv.push({ op: "delete_page", id: to }); }
    doEdit(fwd, inv);
    if (id) { selChanged(); kit.toast(fill(T.movedTo, { name: name })); } else { showPage(to); setSel(ids); }
  }
  /** The View commands, for the host's title menu and for ours. */
  function viewItems() {
    return [{ id: "zoomIn", label: T.zoomIn, keys: "Ctrl+=", onClick: function () { zoomStep(1); } }, { id: "zoomOut", label: T.zoomOut, keys: "Ctrl+−", onClick: function () { zoomStep(-1); } },
      { id: "zoomFull", label: T.zoomFull, keys: "Ctrl+0", onClick: function () { zoomAt(vw / 2, vh / 2, 1); } }, { id: "fit", label: T.fit, keys: "Shift+1", onClick: function () { fitAll(); } },
      { id: "zoomSel", label: T.zoomSel, keys: "Shift+2", onClick: fitSelection }]
      .concat(ro ? [] : [{ id: "snap", label: T.snapGrid, on: prefs.snapGrid, onClick: toggleSnap }], live && !preview && hm.board.history ? [{ id: "history", label: T.hist, onClick: openHistory }] : []);
  }
  function toggleSnap() { prefs.snapGrid = !prefs.snapGrid; savePrefs(); declareChrome(); }
  if (hm && hm.on) hm.on("view-command", function (d) {
    var asked = viewItems().filter(function (x) { return d && x.id === d.id; })[0];
    if (asked) asked.onClick();
  });

  /** The selected items as a request names them: what goes with one is at most 8,000 characters; more are told by their number. */
  function askedItems() {
    var ids = sel.slice();
    while (JSON.stringify(ids).length > 7900) ids.length -= 10;
    return ids.length < sel.length ? { ids: ids, selected: sel.length } : { ids: ids };
  }
  /** "Ask Hermes": the host's composer, about the selected items. */
  function openAsk() {
    if (!canAsk || preview) return;
    endEdit(); closePop(); flush();
    hm.askHere({ label: sel.length ? selWords() : "", data: askedItems() }).catch(function (x) { kit.toast(String(x && x.message || x), 0, "error"); });
  }
  /** A request in ready words (a sticker to draw), sent at once: its button says what it asks. */
  function askHermes(text, sent) {
    flush();
    hm.board.ask(Object.assign(askedItems(), { text: text }))
      .then(function (r) {
        if (r && r.mode === "declined") return;
        sent();
        if (r && r.mode === "draft") kit.toast(T.drafted, 0, "success");
      })
      .catch(function (x) { kit.toast(String(x && x.message || x), 0, "error"); });
  }

  // ------------------------------------------------------------------ the toolbar over the selection
  function cbtn(label, html, fn, pressed) {
    var b = h("button", { type: "button", "class": "kit-btn bd-cb", title: label, "aria-label": label, html: html });
    if (pressed != null) b.setAttribute("aria-pressed", pressed ? "true" : "false");
    b.addEventListener("click", function (e) { fn(b, e); });
    return b;
  }
  var CURVE = '<svg viewBox="-2 -2 24 24" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" aria-hidden="true"><path vector-effect="non-scaling-stroke" d="M1 18C12 18 8 2 19 2"/></svg>';
  function sep() { return h("span", { "class": "bd-sep" }); }
  function free() { return sel.filter(function (id) { return byId[id] && !byId[id].locked; }); }
  var SIZE_NAMES = [["small", T.szSmall], ["body", T.szBody], ["large", T.szLarge], ["title", T.szTitle], ["huge", T.szHuge]];
  /** The height a block needs for its text at a size (by the shared measure rule); null when it fits. */
  function grown(it, over) {
    var t = {}, k; for (k in it) t[k] = it[k]; for (k in over) t[k] = over[k];
    if (t.type !== "box" && t.type !== "note") return null;
    try {
      var hh = t.h, i, need;
      for (i = 0; i < 8; i++) {
        var ins = inset(kindOf(t), t.w, hh);
        need = G.measure(plain(t.text || ""), px(t), ins.w).h;
        if (ins.h >= need) break;
        hh += Math.ceil(need - ins.h);
      }
      return hh > t.h ? hh : null;
    } catch (e) { return null; }
  }
  // A block's text grows it while typed in and shrinks it back with the text, to the height it grows from: the
  // person's (dragged, or as it was before its text grew it: kept for this page's session, by item), else, a
  // height just what its text needs (grown in an earlier session), the default for its kind; never below the
  // person's own.
  var baseH = {}; // id -> { h: the height it grows from, at: the height that holds while it is this one's }
  function growBase(it) {
    var b = baseH[it.id];
    if (b && b.at === it.h) return b.h;
    var def = it.type === "note" ? 200 : (SHAPE_SIZE[it.kind || "rounded"] || [180, 100])[1];
    if (it.h > def && it.text) {
      var need = grown(it, { h: def }) || def;
      if (Math.abs(need - it.h) <= px(it) * 0.7) return def; // grown by its text (by the shared measure: within half a line)
    }
    return it.h;
  }
  function setSize(name) {
    patch(free(), function (it) {
      if (!TEXTY[it.type] || it.type === "section") return null;
      var p = { size: name === "body" ? null : name }, hh = grown(it, { size: name });
      if (hh) p.h = hh;
      return p;
    });
  }
  function sizeMenu(b) {
    endEdit();
    var cur = (selItems()[0] || {}).size || "body";
    menu(b, SIZE_NAMES.map(function (x) { return { on: cur === x[0], label: x[1], keys: String(G.SIZES[x[0]]), onClick: function () { setSize(x[0]); } }; }));
  }
  /** The next larger (1) or smaller (-1) text size. */
  function sizeStep(by) {
    var one = selItems().filter(function (it) { return TEXTY[it.type] && it.type !== "section"; })[0];
    if (!one) return;
    endEdit();
    var at = SIZE_NAMES.map(function (x) { return x[0]; }).indexOf(one.size || "body");
    setSize(SIZE_NAMES[clamp(at + by, 0, SIZE_NAMES.length - 1)][0]);
  }
  function alignPop(b) {
    endEdit();
    var it0 = selItems()[0] || {}, cur = alignOf(it0);
    iconPop(b, T.align, [[["alignL", T.alLeft, "left"], ["alignC", T.alCenter, "center"], ["alignR", T.alRight, "right"]].map(function (x) {
      return [x[0], x[1], cur === x[2], function () {
        patch(free(), function (it) { return TEXTY[it.type] && it.type !== "section" ? { align: x[2] === alignOf({ type: it.type }) ? null : x[2] } : null; });
      }];
    })]);
  }
  function fillPop(b) {
    endEdit();
    var it0 = selItems()[0] || {}, cur = it0.hollow ? "" : it0.color || (it0.type === "note" ? "yellow" : it0.type === "section" ? "gray" : "green"), extra = [];
    if (selItems().some(function (it) { return it.type === "box"; })) {
      extra.push(h("button", { type: "button", "class": "kit-btn bd-wide", "aria-pressed": it0.hollow ? "true" : "false", text: T.hollow, onclick: function () {
        closePop(); patch(free(), function (it) { return it.type === "box" ? { hollow: it0.hollow ? null : true } : null; });
      } }));
    }
    pop(b, swatches(FILLS, cur, true, function (c) {
      patch(free(), function (it) { return it.type === "box" ? { color: c, hollow: null } : it.type === "note" || it.type === "section" ? { color: c } : null; });
    }, extra), T.fillC);
  }
  /** The colour of what is drawn in lines or words. */
  function inkPop(b) {
    endEdit();
    pop(b, swatches(STROKES, (selItems()[0] || {}).color || "ink", false, function (c) {
      patch(free(), function (it) { return it.type === "text" || it.type === "arrow" || it.type === "pen" ? { color: c === "ink" ? null : c } : null; });
    }), T.colour);
  }
  function borderPop(b) {
    endEdit();
    var cur = (selItems()[0] || {}).stroke;
    function set(v) { patch(free(), function (it) { return it.type === "box" ? { stroke: v } : null; }); }
    var kinds = h("div", { "class": "kit-seg" }, [[T.none, "none"], [T.solid, null]].map(function (x) {
      return h("button", { type: "button", "class": "kit-btn", "aria-pressed": (cur === "none") === (x[1] === "none") ? "true" : "false", text: x[0], onclick: function () { closePop(); set(x[1]); } });
    }));
    var box = swatches(STROKES, cur || "", false, set);
    box.insertBefore(kinds, box.firstChild);
    pop(b, box, T.outline);
  }
  function headPop(b, i) {
    var a = selItems()[0], cur = (Array.isArray(a.heads) ? a.heads : ["none", "arrow"])[i], at = i ? "" : "S";
    iconPop(b, i ? T.endHead : T.startHead, [[["bd-hNone" + at, T.hNone, "none"], ["bd-hArrow" + at, T.hArrow, "arrow"], ["bd-hCircle" + at, T.hCircle, "circle"]].map(function (x) {
      return [x[0], x[1], cur === x[2], function () {
        patch(free(), function (it) {
          if (it.type !== "arrow") return null;
          var hs = (Array.isArray(it.heads) ? it.heads : ["none", "arrow"]).slice(0, 2);
          hs[i] = x[2];
          return { heads: hs[0] === "none" && hs[1] === "arrow" ? null : hs };
        });
      }];
    })]);
  }
  var ROUTES = [["elbow", T.elbow], ["straight", T.straight], ["curved", T.curved]];
  function routeIcon(name) { return name === "curved" ? CURVE : kit.icon(name === "straight" ? "lineD" : "slConnector"); }
  function routePop(b) {
    var cur = (selItems()[0] || {}).route || "elbow";
    pop(b, h("div", { "class": "kit-seg" }, ROUTES.map(function (x) {
      return h("button", { type: "button", "class": "kit-btn", title: x[1], "aria-label": x[1], "aria-pressed": cur === x[0] ? "true" : "false", html: routeIcon(x[0]), onclick: function () {
        closePop(); patch(free(), function (it) { return it.type === "arrow" ? { route: x[0] === "elbow" ? null : x[0] } : null; });
      } });
    })), T.route);
  }
  /** Lines: solid or dashed (arrows), and how wide. */
  function widthPop(b) {
    endEdit();
    var lines = selItems().filter(function (it) { return it.type === "arrow" || it.type === "pen"; }), one = lines[0] || {}, rows = [];
    if (one.type === "arrow") rows.push(h("div", { "class": "kit-seg" }, [[T.solid, false], [T.dashed, true]].map(function (x) {
      return h("button", { type: "button", "class": "kit-btn", "aria-pressed": !!one.dash === x[1] ? "true" : "false", text: x[0], onclick: function () {
        closePop(); patch(free(), function (it) { return it.type === "arrow" ? { dash: x[1] || null } : null; });
      } });
    })));
    rows.push(numField(T.width, one.width || (one.type === "arrow" ? 2 : 3), 1, one.type === "arrow" ? 12 : 40, function (v, put) {
      put(free(), function (it) { return it.type === "arrow" ? { width: v === 2 ? null : Math.min(v, 12) } : it.type === "pen" ? { width: v === 3 ? null : v } : null; });
    }));
    pop(b, h("div", { "class": "bd-popcol" }, rows), T.width);
  }
  var linkFor = null, takeLink = null;          // the selection whose toolbar is a link field now; what takes the address in it (false: it is none)
  function closeLink() { linkFor = takeLink = openField = null; drawCtx(); drawUi(); }
  /** Left without the check: a whole address is taken, the start of one is not. */
  function settleLink() { if (linkFor && !takeLink()) closeLink(); }
  /** "Link": the toolbar turns into a field for the address, with a check to take it. */
  function linkBar() {
    var keep = ed && ed.kind !== "label" ? { s: ed.ta.selectionStart, e: ed.ta.selectionEnd } : null, ids = free();
    var inp = h("input", { type: "url", "class": "bd-linkin", placeholder: T.linkPh, "aria-label": T.link });
    var form = h("form", { "class": "bd-linkform", novalidate: "" }, [inp, h("button", { type: "submit", "class": "kit-btn bd-cb", title: T.apply, "aria-label": T.apply, html: kit.icon("check") })]);
    /** The whole address in the field, or "". */
    function address() {
      var url = inp.value.trim();
      if (url && !/^[a-z][\w+.-]*:/i.test(url)) url = "https://" + url;
      return /^https?:\/\/[^\s)]+$/.test(url) ? url : "";
    }
    function inEditor(url) { return "[" + (ed.ta.value.slice(keep.s, keep.e) || url.replace(/^https?:\/\//, "")) + "](" + url + ")"; }
    function onItems(url) {
      return function (it) { return TEXTY[it.type] && it.type !== "section" && it.text ? { text: it.text.split("\n").map(linkLine(url)).join("\n") } : null; };
    }
    function take() {
      var url = address();
      if (!url) return false;
      linkFor = takeLink = openField = null;
      if (ed && keep) { ed.ta.setRangeText(inEditor(url), keep.s, keep.e, "end"); edChanged(); closeLink(); }
      else { patch(ids, onItems(url)); drawCtx(); drawUi(); }
      return true;
    }
    openField = function () {
      var url = address();
      if (!url) return [];
      if (ed && keep) return typedOp(ed.ta.value.slice(0, keep.s) + inEditor(url) + ed.ta.value.slice(keep.e)) || [];
      return patchOps(ids, onItems(url)).fwd;
    };
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!take()) inp.select(); else if (ed) ed.ta.focus(); else view.focus({ preventScroll: true });
    });
    form.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      e.preventDefault(); e.stopPropagation();
      if (ed) ed.ta.focus(); else view.focus({ preventScroll: true });
      closeLink();
    });
    linkFor = sel.join(","); takeLink = take;
    ctx.replaceChildren(form); ctxSize = null; ctxFitAt = vw;
    drawUi(); inp.focus();
  }
  /** The editor's words were changed by a button: as if typed. */
  function edChanged() { ed.ta.dispatchEvent(new Event("input")); }
  function toggleMark(mark) {
    var end = closeOf(mark);
    if (ed && ed.kind !== "label") {
      var ta = ed.ta, s = ta.selectionStart, e = ta.selectionEnd, v = ta.value;
      if (ed.one) return;
      if (s === e) { ta.setRangeText(mark + end, s, e, "end"); ta.setSelectionRange(s + mark.length, s + mark.length); }
      else if (v.slice(s - mark.length, s) === mark && v.slice(e, e + end.length) === end) { ta.setRangeText(v.slice(s, e), s - mark.length, e + end.length, "select"); }
      else { ta.setRangeText(mark + v.slice(s, e) + end, s, e, "end"); ta.setSelectionRange(s + mark.length, e + mark.length); }
      ta.focus(); edChanged();
      return;
    }
    patch(free(), function (it) { return TEXTY[it.type] && it.type !== "section" && it.text ? { text: markText(it.text, mark) } : null; });
  }
  /** "Clear formatting": of what is selected in the editor (all of it when nothing is), or of the items. */
  function clearMarks() {
    if (ed && ed.kind !== "label") {
      var ta = ed.ta, all = ta.selectionStart === ta.selectionEnd, s = all ? 0 : ta.selectionStart, e = all ? ta.value.length : ta.selectionEnd;
      ta.setRangeText(bare(ta.value.slice(s, e)), s, e, all ? "end" : "select"); ta.focus(); edChanged();
      return;
    }
    patch(free(), function (it) { return TEXTY[it.type] && it.type !== "section" && it.text ? { text: bare(it.text) } : null; });
  }
  function setList(kind) {
    if (ed && ed.kind === "text" && !ed.one) {
      var ta = ed.ta, v = ta.value, s = v.lastIndexOf("\n", ta.selectionStart - 1) + 1, e = v.indexOf("\n", ta.selectionEnd);
      if (e < 0) e = v.length;
      ta.setRangeText(v.slice(s, e).trim() ? listText(v.slice(s, e), kind) : kind, s, e, "end"); ta.focus(); edChanged();
      return;
    }
    patch(free(), function (it) {
      if (!TEXTY[it.type] || it.type === "section" || !it.text) return null;
      var p = { text: listText(it.text, kind) }, hh = grown(it, p);
      if (hh) p.h = hh;
      return p;
    });
  }
  function listNow() { return listKind(ed && ed.kind === "text" ? ed.ta.value : (selItems()[0] || {}).text); }
  /** A list key: the list on, or off when it is that one already. */
  function toggleList(kind) { setList(listNow() === kind ? "" : kind); }
  function listPop(b) {
    var cur = listNow();
    iconPop(b, T.list, [[["minus", T.listNone, ""], ["doc-bullets", T.listDots, "- "], ["doc-numbers", T.listNums, "1. "]].map(function (x) { return [x[0], x[1], cur === x[2], function () { setList(x[2]); }]; })]);
  }
  function styleMenu(b) {
    menu(b, [{ label: T.underline, keys: "Ctrl+U", onClick: function () { toggleMark("<u>"); } }, { label: T.strike, keys: "Ctrl+Shift+X", onClick: function () { toggleMark("~~"); } }, { label: T.bare, onClick: clearMarks }]);
  }
  function toggleLock() {
    endEdit();
    var all = selItems().every(function (it) { return it.locked; });
    patch(sel.slice(), function () { return { locked: all ? null : true }; });
  }
  var ctxExtra = [];                            // the toolbar's controls that did not fit, as menu entries
  function moreBtn() {
    var b = cbtn(T.more, kit.icon("more"), function (b) { menu(b, ctxExtra); });
    b.classList.add("bd-more"); b.hidden = true;     // only when the bar is too wide for the view (fitCtx)
    return b;
  }
  /** A control that may move into "More" on a narrow view: pri (higher goes first) and its menu entry; run gets the More button as its anchor. */
  function opt(b, pri, label, run, icon) {
    b._pri = pri;
    b._entry = { label: label, icon: icon, onClick: function () { run(ctx.querySelector(".bd-more") || b); } };
    return b;
  }
  function lockBtn(on) { return cbtn(on ? T.unlock : T.lock, ico(on ? "lock" : "unlock"), toggleLock, !!on); }
  function markBtns() {
    var bold = function () { toggleMark("**"); }, ital = function () { toggleMark("*"); }, under = function () { toggleMark("<u>"); };
    return [opt(cbtn(T.bold + " (Ctrl+B)", kit.icon("bold"), bold), 5, T.bold, bold, "bold"), opt(cbtn(T.italic + " (Ctrl+I)", kit.icon("italic"), ital), 6, T.italic, ital, "italic"),
      opt(cbtn(T.underline + " (Ctrl+U)", kit.icon("underline"), under), 7, T.underline, under, "underline"), opt(cbtn(T.moreText, CARET, styleMenu), 8, T.moreText, styleMenu, "font")];
  }
  function listBtn() { return opt(cbtn(T.list, kit.icon(listNow() === "1. " ? "doc-numbers" : "doc-bullets") + CARET, listPop), 9, T.list + "…", listPop, "doc-bullets"); }
  function alignBtn(it) {
    var now = alignOf(it);
    return opt(cbtn(T.align, kit.icon({ left: "alignL", center: "alignC", right: "alignR" }[now]) + CARET, alignPop), 10, T.align + "…", alignPop, "alignC");
  }
  function linkBtn() { return opt(cbtn(T.link + " (Ctrl+K)", ico("link"), linkBar), 11, T.link + "…", linkBar, "bd-link"); }
  function sizeBtn(it) {
    var b = cbtn(T.size, '<b class="bd-szl"></b><span class="bd-szn"></span>' + CARET, sizeMenu), name = SIZE_NAMES.filter(function (x) { return x[0] === (it.size || "body"); })[0] || SIZE_NAMES[1];
    b.querySelector("b").textContent = name[1]; b.querySelector("span").textContent = G.SIZES[name[0]];
    return opt(b, 4, T.size + "…", sizeMenu, "font");
  }
  function commentBtn() { return cbtn(T.comment, kit.icon("comment"), function () { commentOn(sel[0]); }); }
  function dotBtn(label, colour, fn, ring) {
    var b = cbtn(label, '<i class="bd-cdot' + (ring ? " bd-ring" : "") + '"></i>' + CARET, fn);
    b.querySelector("i").style[ring ? "borderColor" : "background"] = colour;
    return b;
  }
  function drawCtx() {
    if (linkFor && linkFor === sel.join(",")) return;
    settleLink();
    kit.keepFocus(ctx, fillCtx);
  }
  function fillCtx() {
    ctx.textContent = ""; ctxExtra = []; ctxFitAt = -1;
    var list = ro ? [] : selItems(), one = list.length === 1 ? list[0] : null, bar;
    if (!list.length) { ctx.hidden = true; return; }
    if (list.every(function (it) { return it.locked; })) bar = [lockBtn(true)];
    else if (ed && ed.kind === "cell") bar = markBtns().concat([linkBtn()]);
    else if (!one) bar = manyBar(list);
    else if (one.type === "box") {
      var f = fillOf(one.color, "green");
      bar = [typeBtn(one), sizeBtn(one)].concat(markBtns(), [sep(), opt(dotBtn(T.fillC, one.hollow ? "transparent" : f.bg, fillPop), 2, T.fillC + "…", fillPop, "palette"),
        opt(dotBtn(T.outline, one.stroke === "none" ? "transparent" : one.stroke ? strokeOf(one.stroke) : f.line, borderPop, true), 3, T.outline + "…", borderPop, "bd-ring"),
        sep(), listBtn(), alignBtn(one), linkBtn()], ed ? [] : [lockBtn(false)]);
    } else if (one.type === "text") {
      bar = [typeBtn(one), sizeBtn(one)].concat(markBtns(), [inkBtn(one), sep(), listBtn(), alignBtn(one), linkBtn()], ed ? [] : [lockBtn(false)]);
    } else if (one.type === "note") {
      bar = [sizeBtn(one)].concat(markBtns(), [opt(dotBtn(T.colour, fillOf(one.color, "yellow").bg, fillPop), 2, T.colour + "…", fillPop, "palette"), sep(), listBtn(), alignBtn(one), linkBtn()], ed ? [] : [lockBtn(false)]);
    } else if (one.type === "section") bar = [dotBtn(T.colour, fillOf(one.color, "gray").bg, fillPop), cbtn(T.linkSection, ico("link"), function () { copyLink(one.id); }), lockBtn(false)];
    else if (one.type === "arrow") bar = arrowBar(one);
    else if (one.type === "pen") bar = [inkBtn(one), lineBtn(one), lockBtn(false)];
    else if (one.type === "embed") bar = [cbtn(T.interact, kit.icon("play"), function () { setInteract(one.id); }), sep(), lockBtn(false)];
    else bar = [lockBtn(false)];
    if (hm.comment) bar.push(sep(), commentBtn());
    bar.concat([moreBtn()]).forEach(function (x, i) { x._ord = i; ctx.appendChild(x); });
  }
  function inkBtn(it) { return opt(dotBtn(T.colour, strokeOf(it.color), inkPop), 2, T.colour + "…", inkPop, "palette"); }
  function lineBtn() { return opt(cbtn(T.width, ico("width") + CARET, widthPop), 3, T.width + "…", widthPop, "bd-width"); }
  function typeBtn(it) {
    var now = it.type === "text" ? "text" : kindOf(it), run = function (b) { endEdit(); shapePop(b, now, G.KINDS.concat(["text"]), turnInto); };
    return opt(cbtn(T.kind, shapeIcon(now) + CARET, run), 12, T.kind + "…", run, "shape");
  }
  function arrowBar(a) {
    var hs = Array.isArray(a.heads) ? a.heads : ["none", "arrow"], icons = { none: "bd-hNone", arrow: "bd-hArrow", circle: "bd-hCircle" };
    var start = function (b) { headPop(b, 0); }, end = function (b) { headPop(b, 1); };
    return [opt(cbtn(T.route, routeIcon(a.route) + CARET, routePop), 6, T.route + "…", routePop, "slConnector"), sep(), inkBtn(a),
      opt(cbtn(T.startHead, kit.icon((icons[hs[0]] || icons.none) + "S") + CARET, start), 5, T.startHead + "…", start, "bd-hArrowS"), lineBtn(),
      opt(cbtn(T.endHead, kit.icon(icons[hs[1]] || icons.none) + CARET, end), 4, T.endHead + "…", end, "bd-hArrow"), sep(), lockBtn(false)];
  }
  function manyBar(list) {
    var lines = list.some(function (it) { return it.type === "arrow" || it.type === "pen"; }), filled = list.some(function (it) { return it.type === "box" || it.type === "note" || it.type === "section"; });
    var inked = lines || list.some(function (it) { return it.type === "text"; }), bar = [];
    if (filled) bar.push(opt(dotBtn(T.fillC, "var(--bd-f-green)", fillPop), 2, T.fillC + "…", fillPop, "palette")); else if (inked) bar.push(inkBtn(list[0]));
    if (lines) bar.push(lineBtn());
    if (!isGroup(list)) bar.push(opt(cbtn(T.arrange, kit.icon("alignLeft") + CARET, arrangePop), 4, T.arrange + "…", arrangePop, "alignLeft"));
    return bar.concat([lockBtn(false)]);
  }
  function isGroup(list) { return !!list[0].group && list.every(function (it) { return it.group === list[0].group; }); }
  function arrangePop(b) {
    function run(how) { return function () { alignSel(how); }; }
    iconPop(b, T.arrange, [[["alignLeft", T.aLeft, false, run("left")], ["alignHCenter", T.aCenter, false, run("center")], ["alignRight", T.aRight, false, run("right")]],
      [["alignTop", T.aTop, false, run("top")], ["alignVCenter", T.aMiddle, false, run("middle")], ["alignBottom", T.aBottom, false, run("bottom")]],
      [["distributeH", T.aH, false, run("hspace")], ["distributeV", T.aV, false, run("vspace")]]]);
  }
  ctx.addEventListener("mousedown", function (e) { if (!e.target.closest("input")) e.preventDefault(); });   // the editor keeps its focus and selection

  // ------------------------------------------------------------------ typing: a block's text, a table cell, an arrow's label
  var lblFor = null;
  function startEdit(id, o) {
    var it = byId[id];
    if (!it || !canEdit() || it.locked || !TEXTY[it.type]) return;
    endEdit(); setInteract(null);
    if (sel.length !== 1 || sel[0] !== id) setSel([id]);
    var n = nd(id);
    if (!n.el || n.off || n.dirty) draw(it);
    var tx = n.el.querySelector(".bd-tx"), one = it.type === "section";
    var ta = h("textarea", { "class": "bd-edit", rows: "1", spellcheck: "false", "aria-label": T.editText, placeholder: o.hint ? T.clickType : null });
    ta.value = it.text || "";
    tx.textContent = ""; tx.appendChild(ta);
    n.el.classList.add("bd-editing");
    ed = { kind: "text", id: id, ta: ta, orig: it.text || "", h0: it.h, base: growBase(it), fresh: o.fresh || null, one: one };
    ta.addEventListener("input", edInput);
    ta.addEventListener("input", typingOn);
    ta.addEventListener("keydown", function (e) {
      var mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
      if (e.key === "Escape") {
        // Esc ends the typing and keeps the words (as in a cell or a label); a new sticky or placeholder with none goes
        e.preventDefault(); e.stopPropagation();
        if (ed && ed.fresh && !ta.value.trim()) discardNew(); else endEdit();
        view.focus({ preventScroll: true });
      } else if (e.key === "Enter" && mod && !one) { e.preventDefault(); view.focus({ preventScroll: true }); addNext(); }
      else if ((e.key === "Enter" && one) || e.key === "Tab") { e.preventDefault(); endEdit(); view.focus({ preventScroll: true }); }
      else if (mod && !one && textKey(e, k)) e.preventDefault();
    });
    ta.addEventListener("blur", function () { setTimeout(function () { if (ed && ed.ta === ta && document.activeElement !== ta && !popEl && !linkFor) endEdit(); }, 0); });
    ta.focus({ preventScroll: true });
    if (o.all) ta.select(); else ta.setSelectionRange(ta.value.length, ta.value.length);
    if (o.ch) ta.setRangeText(o.ch, ta.selectionStart, ta.selectionEnd, "end");
    drawCtx(); edInput(); drawUi();
  }
  // An item typed in tells the server so at once and every 1.5 s while the typing lasts (store.typing_set):
  // Hermes' edit of it is refused, and Hermes told, until the person's words are saved.
  var typingTimer = null;
  function typingItem() {
    // (an editor left open with nothing unsaved in it keeps nobody off the item)
    if (!ed || (Date.now() - ed.typedAt > 5000 && ed.ta.value === (ed.last != null ? ed.last : ed.orig))) { clearInterval(typingTimer); typingTimer = null; return; }
    if (live && hm.typing && !fresh[ed.id]) hm.typing([ed.id]).catch(function () {});
  }
  function typingOn() { if (ed) ed.typedAt = Date.now(); if (!typingTimer) { typingItem(); typingTimer = setInterval(typingItem, 1500); } }
  /** Hermes' new words for what the open editor holds. Nothing typed that is not saved: they are taken (true). Else
   *  what was typed stays, and theirs are kept aside until the typing ends. */
  function theirWords(words) {
    var known = ed.last != null ? ed.last : ed.orig;
    if (words === known || (ed.mine && ed.mine[words])) return false;
    if (ed.ta.value !== known) { ed.theirs = words; return false; }
    ed.ta.value = ed.orig = words;
    ed.last = ed.mine = ed.theirs = null;
    return true;
  }
  /** While typing: the text is the item's at once (not yet sent), a block grows taller to hold it. */
  function edInput() {
    if (!ed || ed.kind !== "text") return;
    var it = byId[ed.id], ta = ed.ta, n = nd(ed.id), before = it && bb(it);
    if (!it) return;
    it.text = ed.one ? ta.value.replace(/\n/g, " ") : ta.value;
    n.b = null;
    if (it.type === "text") { reshape(it); ta.style.height = "0px"; ta.style.height = ta.scrollHeight + "px"; }
    else if (it.type !== "section") {
      ta.style.height = "0px";
      var need = ta.scrollHeight, hh = ed.base, i;
      ta.style.height = need + "px";
      for (i = 0; i < 8; i++) { var ins = inset(kindOf(it), it.w, hh); if (ins.h >= need) break; hh += Math.ceil(need - ins.h); }
      if (hh !== it.h) { it.h = hh; n.b = null; reshape(it); }
    }
    if (!same(before, bb(it))) { redrawMany(arrowsAt(it.id)); drawUi(); }
    // Saved while the typing goes on: after a pause (700 ms), and at most 2 s after the first key not saved.
    // Not a step of undo (the end of the typing is that); not for a block never sent (it starts existing at
    // the end) nor over Hermes' text (the end keeps both and says so).
    var now = Date.now();
    if (!ed.first) ed.first = now;
    clearTimeout(ed.saveT);
    ed.saveT = setTimeout(textSave, Math.max(0, Math.min(700, ed.first + 2000 - now)));
  }
  function textSave() {
    var e = ed, it = e && e.kind === "text" && byId[e.id];
    if (!it) return;
    e.first = 0;
    if (fresh[e.id] || e.theirs != null || !canEdit()) return;
    var text = (e.one ? e.ta.value.replace(/\n/g, " ") : e.ta.value).slice(0, MAX_TEXT);
    if (text === (e.last != null ? e.last : e.orig)) return;
    e.last = text; (e.mine = e.mine || {})[text] = 1; // what comes back from the server is ours, not Hermes'
    queue([{ op: "set", id: e.id, text: text }]);
  }
  /** The typing ends: kept (clicking away, Esc, Tab, Ctrl+Enter) or, with `cancel` (no edits are kept here), given up. */
  function endEdit(cancel) {
    if (cancel !== true) settleLink();
    if (!ed) return;
    var e = ed, it = byId[e.id];
    if (cancel === true) e.ta.value = e.orig;
    else if (e.kind === "text" && it && e.ta.value.length > MAX_TEXT) { e.ta.value = fitting(e.ta.value, MAX_TEXT); edInput(); }   // as tall as what stays
    clearTimeout(e.saveT);
    ed = null;
    clearRetired();
    if (e.kind === "cell") return commitCell(e, it);
    if (e.kind === "label") return commitLabel(e, it);
    var n = N[e.id];
    if (n && n.el) n.el.classList.remove("bd-editing");
    if (!it) return;
    var text = (e.one ? e.ta.value.replace(/\n/g, " ") : e.ta.value).replace(/\s+$/, ""), hNew = cancel === true ? e.h0 : it.h;
    var was = e.theirs != null ? e.theirs : e.orig;      // Hermes' text when it changed it meanwhile
    if (cancel === true) text = was;
    it.text = was;                                      // back to what it was, then one undoable edit
    if (e.h0 != null) it.h = e.h0;
    inval(it.id);
    if (fresh[it.id]) {                                 // a text that was never sent: it starts existing now, or never did
      delete fresh[it.id];
      allItems = allItems.filter(function (x) { return x !== it; });
      index();
      if (!text) { dropNode(it.id); sel = sel.filter(function (x) { return x !== it.id; }); selChanged(); afterChange(); return; }
      it.text = text;
      doEdit([{ op: "add", items: [clone(it)] }], [{ op: "delete", ids: [it.id] }]);
      return;
    }
    // Opened and left as it was: not an edit (its height, its last spaces stay).
    if (e.ta.value === e.orig && e.last == null && e.theirs == null && (text || it.type !== "text")) { it.text = e.orig; afterChange(); return; }
    // Saved on the way, then typed back or given up: no step for undo, yet the server has the words in between.
    if (e.last != null && e.theirs == null && text === was && text !== e.last) queue([{ op: "set", id: it.id, text: text }]);
    if (it.type === "text" && !text) {
      var one = {}; one[it.id] = 1;
      doEdit([{ op: "delete", ids: [it.id] }], [{ op: "add", items: withAt(one) }]);
      selChanged();
      return;
    }
    var p = { text: text };
    if (e.theirs != null && text !== e.theirs) kit.toast(T.keptMine); // Hermes changed it while it was typed in: never silently over it
    if ((it.type === "box" || it.type === "note") && hNew !== e.h0) p.h = hNew;
    if ((it.type === "box" || it.type === "note") && cancel !== true) baseH[it.id] = { h: e.base, at: hNew };
    if (!patch([it.id], function () { return p; })) afterChange();
  }
  /** The keys of the text styles, while typing and on the selection. Whether it was one. */
  function textKey(e, k) {
    var digit = e.shiftKey && /^Digit([78])$/.exec(e.code || "");
    if (e.altKey) return false;
    if (digit) toggleList(digit[1] === "8" ? "- " : "1. ");
    else if (k === "b" && !e.shiftKey) toggleMark("**");
    else if (k === "i" && !e.shiftKey) toggleMark("*");
    else if (k === "u" && !e.shiftKey) toggleMark("<u>");
    else if (k === "x" && e.shiftKey) toggleMark("~~");
    else if (k === "k" && !e.shiftKey && linkable()) linkBar();
    else return false;
    return true;
  }
  function linkable() { return !!ed || selItems().some(function (it) { return TEXTY[it.type] && it.type !== "section" && it.text && !it.locked; }); }
  /** Typing given up because the item went away. */
  function dropEdit() { var e = ed; ed = null; clearRetired(); if (e) clearTimeout(e.saveT); if (e && e.kind === "text") { var n = N[e.id]; if (n && n.el) n.el.classList.remove("bd-editing"); } }
  /** The same by Hermes' hand: words typed and not saved are not lost without a word. */
  function loseEdit() {
    if (ed.ta.value !== ed.orig) { kit.toast(T.typedLost, 0, "error"); showLost([ed.ta.value]); }
    dropEdit();
  }
  /** Esc in a new sticky or placeholder block with no words: it (and its arrow) goes, with no trace in undo. */
  function discardNew() {
    var e = ed, ids = e.fresh, last = undoS[undoS.length - 1];
    ed = null; clearTimeout(e.saveT); clearRetired();
    if (last && last.fwd[0] && last.fwd[0].op === "add" && (last.fwd[0].items || []).some(function (x) { return x.id === ids[0]; })) undoS.pop();
    replay([{ op: "delete", ids: ids.slice() }]);
    selChanged();
  }
  function cellText(it, r, c) { var row = it.rows && it.rows[r]; return row && row[c] != null ? String(row[c]) : ""; }
  function editCell(id, r, c) {
    var it = byId[id];
    if (!it || it.type !== "table" || it.locked || !canEdit()) return;
    endEdit();
    it = byId[id];
    if (!it) return;
    if (sel.length !== 1 || sel[0] !== id) setSel([id]);
    var n = nd(id);
    if (!n.el || n.off || n.dirty) draw(it);
    var td = n.el.querySelector('[data-r="' + r + '"][data-c="' + c + '"]');
    if (!td) return;
    var ta = h("textarea", { "class": "bd-edit bd-celled", rows: "1", spellcheck: "false", "aria-label": T.cell + " " + (r + 1) + ":" + (c + 1) });
    ta.value = cellText(it, r, c);
    td.firstChild.textContent = ""; td.firstChild.appendChild(ta);
    ed = { kind: "cell", id: id, ta: ta, r: r, c: c, orig: ta.value };
    var size = function () { ta.style.height = "0px"; ta.style.height = ta.scrollHeight + "px"; };
    ta.addEventListener("input", size);
    ta.addEventListener("input", typingOn);
    ta.addEventListener("keydown", function (e) {
      var rows = (byId[id].rows || []).length, cols = G.tableLayout(byId[id]).colw.length, r2 = ed.r, c2 = ed.c;
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); endEdit(); view.focus({ preventScroll: true }); return; }
      if ((e.ctrlKey || e.metaKey) && textKey(e, e.key.toLowerCase())) { e.preventDefault(); return; }
      if (e.key === "Tab") { c2 += e.shiftKey ? -1 : 1; if (c2 < 0) { c2 = cols - 1; r2--; } else if (c2 >= cols) { c2 = 0; r2++; } }
      else if (e.key === "Enter" && !e.shiftKey) r2++;
      else return;
      e.preventDefault();
      endEdit();
      if (r2 >= 0 && r2 < rows) editCell(id, r2, c2); else view.focus({ preventScroll: true });
    });
    ta.addEventListener("blur", function () { setTimeout(function () { if (ed && ed.ta === ta && document.activeElement !== ta && !popEl && !linkFor) endEdit(); }, 0); });
    ta.focus({ preventScroll: true }); ta.select(); size();
    drawCtx(); drawUi();
  }
  function commitCell(e, it) {
    if (!it) return;
    var v = fitting(e.ta.value, MAX_TEXT);
    inval(it.id);
    if (v === e.orig) { cull(); drawCtx(); drawUi(); return; }
    if (e.theirs != null && v !== e.theirs) kit.toast(T.keptMine);
    var was = it.rows || [], rows = withCell(was, e.r, e.c, v);
    if (same(rows, was)) { cull(); drawCtx(); drawUi(); return; }
    // `cell`: which one it was, for doing it (or undoing it) in a table Hermes changed elsewhere since
    doEdit([{ op: "set", id: it.id, rows: rows, cell: { from: was, r: e.r, c: e.c } }], [{ op: "set", id: it.id, rows: was, cell: { from: rows, r: e.r, c: e.c } }]);
  }
  function withCell(rows, r, c, words) {
    rows = clone(rows);
    while (rows.length <= r) rows.push([]);
    while (rows[r].length <= c) rows[r].push("");
    rows[r][c] = words;
    return rows;
  }
  /** A row or a column put before another place of the table. */
  function tableMove(id, what, from, to) {
    var it = byId[id], cols = G.tableLayout(it).colw.length;
    function moved(list) { list = list.slice(); list.splice(to, 0, list.splice(from, 1)[0]); return list; }
    patch([id], function () {
      if (what === "row") return { rows: moved(it.rows) };
      var p = { rows: it.rows.map(function (row) { row = row.slice(); while (row.length < cols) row.push(""); return moved(row); }) };
      if (Array.isArray(it.colw) && it.colw.length === cols) p.colw = moved(it.colw);
      return p;
    });
  }
  function tableAdd(id, what, at, del) {
    var it = byId[id];
    if (!it || it.type !== "table" || it.locked || !canEdit()) return;
    endEdit();
    var rows = clone(it.rows || [[""]]), cols = rows.reduce(function (m, r) { return Math.max(m, r.length); }, 1), p = {};
    rows.forEach(function (r) { while (r.length < cols) r.push(""); });
    if (what === "row") {
      if (del) { if (rows.length < 2) return; rows.splice(at, 1); }
      else if (rows.length >= 200) return kit.toast(T.tableFull); else rows.splice(at == null ? rows.length : at, 0, rows[0].map(function () { return ""; }));
    } else {
      if (del && cols < 2) return;
      if (!del && cols >= 30) return kit.toast(T.tableFull);
      var i = at == null ? cols : at;
      rows.forEach(function (r) { if (del) r.splice(i, 1); else r.splice(i, 0, ""); });
      if (Array.isArray(it.colw)) { var cw = it.colw.slice(); if (del) cw.splice(i, 1); else cw.splice(i, 0, 120); p.colw = cw; }
    }
    p.rows = rows;
    patch([id], function () { return p; });
  }
  function editLabel(id) {
    var a = byId[id];
    if (!a || a.type !== "arrow" || a.locked || !canEdit()) return;
    endEdit();
    if (sel.length !== 1 || sel[0] !== id) setSel([id]);
    lblFor = id; nd(id).r = null; draw(a); lblFor = null;
    var lb = N[id].el.querySelector(".bd-albl");
    if (!lb) return;
    var inp = h("input", { type: "text", "class": "bd-edit bd-lbled", placeholder: T.labelPh, "aria-label": T.label });
    inp.value = a.label || "";
    lb.textContent = ""; lb.appendChild(inp);
    ed = { kind: "label", id: id, ta: inp, orig: a.label || "" };
    inp.addEventListener("input", typingOn);
    inp.addEventListener("keydown", function (e) {
      if (e.key !== "Enter" && e.key !== "Escape" && e.key !== "Tab") return;
      e.preventDefault(); e.stopPropagation();
      endEdit(); view.focus({ preventScroll: true });
    });
    inp.addEventListener("blur", function () { setTimeout(function () { if (ed && ed.ta === inp && document.activeElement !== inp) endEdit(); }, 0); });
    inp.focus({ preventScroll: true }); inp.select();
    drawUi();
  }
  function commitLabel(e, a) {
    if (!a) return;
    var v = fitting(e.ta.value.trim(), MAX_LABEL);
    nd(a.id).dirty = true;
    if (v === e.orig) { redrawNow(a); drawUi(); return; }
    if (e.theirs != null && v !== e.theirs) kit.toast(T.keptMine);
    if (!patch([a.id], function () { return { label: v || null }; })) redrawNow(a);
  }

  // ------------------------------------------------------------------ actions on the selection
  function selectAll() { endEdit(); setSel(items.map(function (it) { return it.id; })); announce(); }
  /** Copies of the items in `set` with where each stands in the z-order now: undoing their delete puts them back there. */
  function withAt(set) {
    var out = [];
    allItems.forEach(function (it, i) { if (set[it.id]) { var c = clone(it); c.at = i; out.push(c); } });
    return out;
  }
  function deleteSel() {
    endEdit();
    var ids = free();
    if (!ids.length) { if (sel.length) kit.toast(T.locked); return; }
    var set = {};
    ids.forEach(function (id) { set[id] = 1; arrowsAt(id).forEach(function (a) { set[a.id] = 1; }); });
    doEdit([{ op: "delete", ids: ids }], [{ op: "add", items: withAt(set) }]);
    selChanged();
  }
  /** The z-order with the selection moved: to the front or back, or over (under) the next item it meets. */
  function orderAfter(how) {
    var moving = {}, all = items.map(function (it) { return it.id; }), rest, set, at;
    free().forEach(function (id) { moving[id] = 1; });
    set = all.filter(function (id) { return moving[id]; }); rest = all.filter(function (id) { return !moving[id]; });
    if (how === "front" || how === "back") return how === "front" ? rest.concat(set) : set.concat(rest);
    var box = union(set.map(function (id) { return bb(byId[id]); })), up = how === "forward", edge = up ? zOf[set[set.length - 1]] : zOf[set[0]];
    var met = rest.filter(function (id) { return box && (up ? zOf[id] > edge : zOf[id] < edge) && cross(bb(byId[id]), box); });
    if (!met.length) return all;
    at = up ? rest.indexOf(met[0]) + 1 : rest.indexOf(met[met.length - 1]);
    return rest.slice(0, at).concat(set, rest.slice(at));
  }
  function orderSel(how) {
    endEdit();
    if (!free().length) return;
    var was = items.map(function (it) { return it.id; }), next = orderAfter(how);
    doEdit(orderOps(was, next), orderOps(next, was));
  }
  function atEnd(how) { return !orderOps(items.map(function (it) { return it.id; }), orderAfter(how)).length; }
  function group() {
    endEdit();
    var ids = free();
    if (ids.length < 2) return;
    var gid = newId("g");
    patch(ids, function () { return { group: gid }; });
    drawCtx();
  }
  function ungroup() {
    endEdit();
    patch(free(), function (it) { return it.group ? { group: null } : null; });
    drawCtx();
  }
  function alignSel(how) {
    endEdit();
    var list = free().map(function (id) { return byId[id]; }).filter(function (it) { return it.type !== "arrow"; }), set = {}, res;
    if (list.length < 2) return;
    list.forEach(function (it) { set[it.id] = 1; });
    try { res = G.align(list.map(function (it) { var b = bb(it); return { id: it.id, x: b.x, y: b.y, w: b.w, h: b.h }; }), how); } catch (e) { res = null; }
    var fwd = [], inv = [];
    (res || []).forEach(function (r) {
      var it = byId[r.id];
      if (!it) return;
      var b = bb(it), dx = rnd(r.x - b.x), dy = rnd(r.y - b.y), ids = [it.id];
      if (!dx && !dy) return;
      if (it.type === "section") { try { (G.members(it, items) || []).forEach(function (m) { var id = typeof m === "string" ? m : m.id; if (!set[id] && byId[id] && !byId[id].locked) ids.push(id); }); } catch (e) {} }
      fwd.push({ op: "move", ids: ids, dx: dx, dy: dy });
      inv.unshift({ op: "move", ids: ids, dx: -dx, dy: -dy });
    });
    doEdit(fwd, inv);
  }
  /** "Tidy up": the server lays the selection out again; undo puts every item back where it was. */
  function tidy() {
    endEdit();
    var ids = free(), inv = [], set = {};
    if (!ids.length) return;
    ids.forEach(function (id) { set[id] = 1; });
    ids.forEach(function (id) {                         // as the server does: a section goes with what is in it
      if (byId[id] && byId[id].type === "section") { try { G.members(byId[id], items).forEach(function (m) { set[m.id] = 1; }); } catch (e) {} }
    });
    // What the server may change: the named blocks, the sections (one grows around a member put in
    // it), and the bends and sides of the arrows between the named blocks (they route again).
    items.forEach(function (it) {
      if (it.type === "arrow") {
        // tidy clears these and may set sides afresh (a loop goes round below): all go back as they were
        if (typeof it.from === "string" && typeof it.to === "string" && set[it.from] && set[it.to])
          inv.push({ op: "set", id: it.id, via: clone(it.via) || null, fromSide: it.fromSide || null, toSide: it.toSide || null });
        return;
      }
      if (!set[it.id] && it.type !== "section") return;
      var o = { op: "set", id: it.id, x: it.x, y: it.y };
      if (it.w != null && it.type !== "table") o.w = it.w;
      if (it.h != null && it.type !== "text" && it.type !== "table") o.h = it.h;
      inv.push(o);
    });
    doEdit([{ op: "tidy", ids: ids }], inv, true);
  }
  /** One item in place of another under the same id: its arrows and its comments stay with it. */
  function replaceItem(id, next) {
    var keep = {}, now;
    keep[id] = 1; arrowsAt(id).forEach(function (a) { keep[a.id] = 1; });
    now = withAt(keep);
    next.id = id; putOn(next, curPage);
    doEdit([{ op: "delete", ids: [id] }, { op: "add", items: now.map(function (it) { return it.id === id ? Object.assign(clone(next), { at: it.at }) : clone(it); }) }],
      [{ op: "delete", ids: [id] }, { op: "add", items: now }]);
    setSel([id]);
  }
  /** Another outline for the selected shape, or a shape into plain text and back. */
  function turnInto(kind) {
    var one = selItems()[0], b = one && bb(one);
    if (!one || one.locked) return;
    if (one.type === "box" && kind !== "text") return patch([one.id], function () { return { kind: kind === "rounded" ? null : kind }; });
    if (one.type === "text" && kind === "text") return;
    var next = { type: kind === "text" ? "text" : "box", text: one.text || "", x: b.x, y: b.y };
    ["size", "group"].forEach(function (k) { if (one[k]) next[k] = one[k]; });
    if (kind === "text") { next.w = b.w; if (one.align !== "left") next.align = one.align || "center"; if (!next.text) next.text = T.text; }
    else {
      next.kind = kind; next.w = Math.max(SHAPE_SIZE[kind][0], rnd(b.w)); next.h = SHAPE_SIZE[kind][1]; next.h = grown(next, {}) || next.h;
      if (one.align !== "center") next.align = one.align || "left";
    }
    replaceItem(one.id, next);
  }
  // Sizes by the numbers (the menu's "Resize…") and by the keys (Ctrl+arrows)
  var SIZED = { box: 1, note: 1, section: 1, image: 1, drawing: 1, embed: 1, text: 1, table: 1, pen: 1 };
  /** The fields that make an item w x h2 (a text and a table take their height from their words). */
  function sizedTo(it, w, h2) {
    var b = bb(it), least = it.type === "section" ? 80 : 24;
    w = Math.max(least, rnd(w)); h2 = Math.max(least, rnd(h2));
    if (it.type === "text") return { w: Math.max(40, w) };
    if (it.type === "table") return { colw: G.tableLayout(it).colw.map(function (c) { return Math.max(24, rnd(c * w / b.w)); }) };
    if (it.type === "pen") return { points: it.points.map(function (v, i) { return Math.round((i % 2 ? v * h2 / (b.h || 1) : v * w / (b.w || 1)) * 10) / 10; }) };
    return { w: w, h: h2 };
  }
  function resizable() { var one = selItems()[0]; return sel.length === 1 && one && SIZED[one.type] && !one.locked ? one : null; }
  function resizePop() {
    var it = resizable();
    if (!it) return;
    var b = bb(it), ratio = b.w / (b.h || 1), lock = h("input", { type: "checkbox" }), wide, high;
    lock.checked = it.type === "image" || it.type === "drawing";
    function set(w, h2, put) {
      put([it.id], function (now) { return sizedTo(now, w, h2); });
      if (put !== patch) return;
      b = bb(byId[it.id]);
      wide.querySelector("input").value = rnd(b.w); if (high) high.querySelector("input").value = rnd(b.h);
    }
    wide = numField(T.wide, rnd(b.w), 24, 8000, function (v, put) { set(v, lock.checked ? v / ratio : b.h, put); });
    if (it.type !== "text" && it.type !== "table") high = numField(T.high, rnd(b.h), 24, 8000, function (v, put) { set(lock.checked ? v * ratio : b.w, v, put); });
    lock.addEventListener("change", function () { ratio = b.w / (b.h || 1); });
    pop(selAnchor(), h("div", { "class": "bd-popcol" }, [wide, high, high && h("label", { "class": "bd-num" }, [lock, T.ratio])]), T.resize);
  }
  var lastSizing = null;                        // {id, at}: a run of Ctrl+arrows is one step of undo
  function sizeBy(dw, dh) {
    var it = resizable();
    if (!it) return;
    var b = bb(it), next = sizedTo(it, b.w + dw, b.h + dh), was = {}, run = lastSizing && lastSizing.id === it.id && Date.now() - lastSizing.at < 800;
    Object.keys(next).forEach(function (k) { was[k] = it[k] === undefined ? null : clone(it[k]); });
    doEdit([Object.assign({ op: "set", id: it.id }, next)], [Object.assign({ op: "set", id: it.id }, was)]);
    if (run && undoS.length > 1) { var last = undoS.pop(); undoS[undoS.length - 1].fwd = last.fwd; }
    lastSizing = { id: it.id, at: Date.now() };
  }
  function commentOn(id) {
    var it = byId[id];
    if (!it || !hm.comment) return;
    var words = it.type === "arrow" ? it.label : it.type === "embed" ? it.title : it.type === "table" ? (it.rows[0] || []).join(", ") : it.text;
    hm.comment({ selector: '[data-id="' + id + '"]', text: plain(String(words || "")).slice(0, 200), label: N[id].el.getAttribute("data-comment-label") }, { el: N[id].el, box: function () {
      var b = byId[id] && scr(bb(byId[id]));
      return b && { x: b.x + vrc.left, y: b.y + vrc.top, w: b.w, h: b.h };
    } });
  }
  function copyLink(id) { hm.copyLink(id).catch(function (err) { kit.toast(String(err && err.message || err), 0, "error"); }); }
  /** A link to an item or a page ("page:<id>") was opened: that page, the item in the middle and selected. */
  function goTo(id) {
    if (id.indexOf(PAGE_MARK) === 0) return showPage(id.slice(PAGE_MARK.length));
    endEdit();
    if (!byId[id]) return;
    showPage(pageOf(byId[id]));
    var b = bb(byId[id]);
    setCam(vw / 2 - (b.x + b.w / 2) * cam.z, vh / 2 - (b.y + b.h / 2) * cam.z, cam.z);
    applyCam();
    if (!ro) setSel(mates(id));
  }
  // An item's comment: its mark while its page is on screen, and that page opened by Show.
  if (live && hm.locate) hm.locate(function (selector) {
    var named = /^\[data-id="([^"]+)"\]$/.exec(selector), id = named && named[1];
    if (!id || !byId[id]) return null;
    return { el: view, box: function () {
      var n = shown(id) && N[id], b = n && n.el && n.el.getBoundingClientRect();
      return b ? { x: b.left, y: b.top, w: b.width, h: b.height } : null;
    }, show: function () { goTo(id); return N[id].el; } };
  });

  // ------------------------------------------------------------------ choosing on the board, for a menu's "Connect to…", "Move…": by a click, or by Tab, the arrows and Enter
  // {kind: connect | end | bend | move | more, id: the item it is about, end: from | to, ids: what moves, at: the item Tab is on,
  //  dx, dy: how far it moved, bent: the bend as shown, via: the arrow's own bends}
  var mode = null;
  var modeWords = h("b"), modeHint = h("span"), modeBtn = kit.button(" ", "", function () { if (mode && mode.kind === "more") closeMode(); else endMode(); view.focus({ preventScroll: true }); });
  var modeEl = h("div", { "class": "bd-mode bd-chrome", "data-comment-keep": "", hidden: true }, [modeWords, modeHint, modeBtn]);
  function startMode(next) {
    setTool("select");
    mode = next;
    var spot = mode.kind === "move" || mode.kind === "bend", more = mode.kind === "more";
    modeWords.textContent = more ? T.sayMore : spot ? T.sayPlace : T.sayEnd;
    modeHint.textContent = spot ? T.saySpot : T.sayItem;
    kit.labelled(modeBtn, more ? T.done : T.cancel); modeBtn.title = more ? T.done : T.cancel;
    modeEl.hidden = false;
    liveEl.textContent = modeWords.textContent + ". " + modeHint.textContent;
    view.focus({ preventScroll: true });
    drawUi();
  }
  function closeMode() { mode = null; modeEl.hidden = true; target(null); drawUi(); }
  /** Given up: what it moved goes back. */
  function endMode() {
    var m = mode;
    if (!m) return;
    putBack(m);
    closeMode();
    if (needPull && !busy()) pull();
  }
  function putBack(m) {
    if (m.dx || m.dy) touched(applyLocal({ op: "move", ids: m.ids, dx: -m.dx, dy: -m.dy }));
    else if (m.bent && byId[m.id]) { if (m.via) byId[m.id].via = m.via; else delete byId[m.id].via; inval(m.id); }
    else return;
    m.dx = m.dy = 0; m.bent = null;
    reroute(); cull();
  }
  function unsavedMode() { return !!mode && !!(mode.dx || mode.dy || mode.bent); }
  /** Whether what the mode is about is still there. */
  function modeHolds() { return (mode.ids || (mode.id ? [mode.id] : [])).every(function (id) { return byId[id]; }); }
  function candidates() {
    if (mode.kind === "more") return items.filter(function (it) { return !it.locked; });
    var arrow = mode.kind === "end" && byId[mode.id], not = arrow ? arrow[mode.end === "from" ? "to" : "from"] : mode.id;
    return items.filter(function (it) { return it.type !== "arrow" && it.type !== "pen" && it.id !== not; });
  }
  function modePick(id) {
    var m = mode;
    if (!candidates().some(function (it) { return it.id === id; })) return;
    if (m.kind === "more") {
      var together = mates(id);
      setSel(sel.indexOf(id) >= 0 ? sel.filter(function (x) { return together.indexOf(x) < 0; }) : sel.concat(together));
      announce();
      return;
    }
    closeMode();
    if (m.kind === "connect") addArrow({ from: m.id, to: id }, true);
    else patch([m.id], function () { var p = {}; p[m.end] = id; p[m.end + "Side"] = null; return p; });
  }
  /** The move or the bend as it is shown becomes the edit. */
  function modeKeep() {
    var m = mode, dx = m.dx, dy = m.dy, bent = m.bent;
    putBack(m); closeMode();
    if (dx || dy) doEdit([{ op: "move", ids: m.ids, dx: dx, dy: dy }], [{ op: "move", ids: m.ids, dx: -dx, dy: -dy }]);
    if (bent) patch([m.id], function () { return { via: [bent] }; });
    drawCtx(); drawUi();
  }
  function modeShift(dx, dy) {
    if (mode.kind === "move") { touched(applyLocal({ op: "move", ids: mode.ids, dx: dx, dy: dy })); mode.dx += dx; mode.dy += dy; }
    else {
      var mid = routeOf(byId[mode.id]).mid, from = mode.bent || [rnd(mid.x), rnd(mid.y)];
      mode.bent = [from[0] + dx, from[1] + dy]; byId[mode.id].via = [mode.bent]; inval(mode.id);
    }
    reroute(); cull(); drawUi();
  }
  function modeClick(t, p) {
    var el = t.closest(".bd-it"), id = el && el.getAttribute("data-id");
    if (mode.kind === "move" || mode.kind === "bend") {
      var at = mode.kind === "move" ? union(mode.ids.map(function (x) { return bb(byId[x]); })) : { x: 0, y: 0, w: 0, h: 0 };
      if (mode.kind === "bend") { var m = mode.bent || routeOf(byId[mode.id]).mid; at.x = m.x == null ? m[0] : m.x; at.y = m.y == null ? m[1] : m.y; }
      modeShift(rnd(p.x - at.x - at.w / 2), rnd(p.y - at.y - at.h / 2));
      modeKeep();
    } else if (id) modePick(id);
    else if (mode.kind === "end") { var arrow = mode; closeMode(); patch([arrow.id], function () { var f = {}; f[arrow.end] = [rnd(p.x), rnd(p.y)]; f[arrow.end + "Side"] = null; return f; }); }
  }
  /** A key while a mode is on. False: not for it (the zoom keys, its own button's Enter). */
  function modeKey(e) {
    var k = e.key, spot = mode.kind === "move" || mode.kind === "bend", step = e.shiftKey ? 1 : 10;
    if (e.ctrlKey || e.metaKey) { if (/^[=+\-_0]$/.test(k)) return false; e.preventDefault(); return true; }
    if (e.target === modeBtn && (k === "Enter" || k === " ")) return true;
    if (k === "Shift" || k === "Alt" || k === "Control") return true;
    e.preventDefault();
    if (k === "Escape") { if (mode.kind === "more") closeMode(); else endMode(); }
    else if (spot && k.indexOf("Arrow") === 0) modeShift(k === "ArrowLeft" ? -step : k === "ArrowRight" ? step : 0, k === "ArrowUp" ? -step : k === "ArrowDown" ? step : 0);
    else if (spot && k === "Tab") modeBtn.focus();
    else if (spot && k === "Enter") modeKeep();
    else if (k === "Tab") {
      var list = candidates(), at = list.map(function (it) { return it.id; }).indexOf(mode.at), next = list[(at < 0 ? (e.shiftKey ? list.length - 1 : 0) : at + (e.shiftKey ? list.length - 1 : 1)) % (list.length || 1)];
      if (!next) return true;
      view.focus({ preventScroll: true });
      mode.at = next.id; reveal(bb(next)); applyCam(); target(next);
      liveEl.textContent = nameOf(next);
    } else if ((k === "Enter" || k === " ") && mode.at) modePick(mode.at);
    return true;
  }

  var nudgeAcc = null, nudgeTimer = null;
  function nudge(dx, dy) {
    endEdit();
    if (!nudgeAcc) { var ids = canEdit() ? moveSet(sel) : []; if (!ids.length) return; nudgeAcc = { ids: ids, dx: 0, dy: 0 }; }
    nudgeAcc.dx += dx; nudgeAcc.dy += dy;
    touched(applyLocal({ op: "move", ids: nudgeAcc.ids, dx: dx, dy: dy }));
    reroute(); cull(); drawUi();
    clearTimeout(nudgeTimer);
    nudgeTimer = setTimeout(nudgeEnd, 500);
  }
  /** A run of arrow-key nudges is one move (one op, one undo step). */
  function nudgeEnd() {
    clearTimeout(nudgeTimer);
    var a = nudgeAcc;
    nudgeAcc = null;
    if (a && (a.dx || a.dy)) doEdit([{ op: "move", ids: a.ids, dx: a.dx, dy: a.dy }], [{ op: "move", ids: a.ids, dx: -a.dx, dy: -a.dy }], true);
  }
  function cycle(dir) {
    if (!items.length) return false;
    // Tab walks the items back to front; Shift+Tab with nothing selected (and Tab after the last item) leaves the canvas
    var cur = sel.length === 1 ? items.indexOf(byId[sel[0]]) : -1, next = cur < 0 ? (dir > 0 ? 0 : -1) : cur + dir;
    if (next < 0 || next >= items.length) { if (sel.length) { setSel([]); announce(); } return false; }
    setSel([items[next].id]);
    reveal(bb(items[next]));
    announce();
    return true;
  }

  // ------------------------------------------------------------------ copy, paste, duplicate, pictures
  var clipLocal = "";
  function clipText() {
    var set = {};
    sel.forEach(function (id) { set[id] = 1; });
    items.forEach(function (a) { if (a.type === "arrow" && typeof a.from === "string" && typeof a.to === "string" && set[a.from] && set[a.to]) set[a.id] = 1; });
    return JSON.stringify({ hermesBoard: 1, items: items.filter(function (it) { return set[it.id]; }).map(clone) });
  }
  /** Copies of items as new ones on the page on screen, moved by (dx, dy) or centred on `at`; `page`: a whole page
   *  copied onto that new one, its locks and z-order as they are. */
  function copiesOf(list, at, dx, dy, page) {
    list = normItems(list);
    var map = {}, groups = {}, out = [], lookup = {};
    list.forEach(function (it) { lookup[it.id] = it; });
    var box = union(list.filter(function (it) { return it.type !== "arrow"; }).map(function (it) { try { return G.bounds(it, lookup); } catch (e) { return null; } }));
    if (at && box) { dx = rnd(at.x - (box.x + box.w / 2)); dy = rnd(at.y - (box.y + box.h / 2)); }
    var used = {};
    list.forEach(function (it) { var id; do { id = newId(it.type === "arrow" ? "a" : "u"); } while (used[id]); used[id] = 1; map[it.id] = id; });
    list.forEach(function (it) {
      var c = clone(it), ok = true;
      c.id = map[it.id];
      putOn(c, page || curPage);
      if (!page) delete c.locked;
      if (c.group) c.group = groups[c.group] || (groups[c.group] = newId("g"));
      if (c.type === "arrow") {
        ["from", "to"].forEach(function (k) {
          if (typeof c[k] !== "string") return;
          if (map[c[k]]) c[k] = map[c[k]]; else if (!shown(c[k])) ok = false;
        });
        shiftArrow(c, dx || 0, dy || 0);
      } else { c.x += dx || 0; c.y += dy || 0; }
      if (ok) out.push(c);
    });
    return page ? out : out.sort(function (a, b) { return (a.type === "arrow") - (b.type === "arrow"); });
  }
  function pasteItems(list, at, dx, dy) {
    var out = canEdit() ? copiesOf(list, at, dx, dy) : [];
    if (out.length && addItems(out, true)) { var b = union(sel.map(function (id) { return byId[id] && bb(byId[id]); })); if (b) reveal(b); }
  }
  function duplicate() {
    endEdit();
    if (!sel.length) return;
    // the copy at the nearest free spot beside the original (right of it first), as a click puts a new item down:
    // never on top of it or of anything else
    var box = union(sel.map(function (id) { var it = byId[id]; return it && it.type !== "arrow" ? bb(it) : null; }));
    var p = box ? freeSpot(box.x + box.w + 24, box.y, box.w, box.h) : null;
    pasteItems(JSON.parse(clipText()).items, null, p ? rnd(p.x - box.x) : 24, p ? rnd(p.y - box.y) : 24);
  }
  function pastePoint() {
    if (lastPt && vrc && lastPt.x >= vrc.left && lastPt.x <= vrc.left + vw && lastPt.y >= vrc.top && lastPt.y <= vrc.top + vh) return toWorld({ clientX: lastPt.x, clientY: lastPt.y });
    return { x: (vw / 2 - cam.x) / cam.z, y: (vh / 2 - cam.y) / cam.z };
  }
  /** The board items a copied text holds, or null: it is words. */
  function clipItems(text) {
    try { var j = JSON.parse(text); return j && j.hermesBoard && Array.isArray(j.items) && j.items.length ? j.items : null; } catch (e) { return null; }
  }
  /** "Paste to replace": what is copied where the selection is, instead of it; words go into the selected items. */
  function pasteOver(text) {
    var ids = free(), copied = clipItems(text), box = union(ids.map(function (id) { return bb(byId[id]); }));
    if (!ids.length || !canEdit() || !text) return;
    if (!copied) {
      text = text.replace(/\r/g, "").trim();
      if (ids.some(function (id) { return TEXTY[byId[id].type]; })) text = fitting(text, MAX_TEXT);
      patch(ids, function (it) { return TEXTY[it.type] ? { text: text } : null; });
      return;
    }
    var out = copiesOf(copied, { x: box.x + box.w / 2, y: box.y + box.h / 2 }), set = {};
    if (!out.length) return;
    if (ids.length === 1 && out.length === 1 && byId[ids[0]].type !== "arrow" && out[0].type !== "arrow") return replaceItem(ids[0], out[0]);
    ids.forEach(function (id) { set[id] = 1; arrowsAt(id).forEach(function (a) { set[a.id] = 1; }); });
    out = out.filter(function (it) { return it.type !== "arrow" || !(set[it.from] || set[it.to]); });
    doEdit([{ op: "delete", ids: ids }, { op: "add", items: out }], [{ op: "delete", ids: out.map(function (it) { return it.id; }) }, { op: "add", items: withAt(set) }]);
    setSel(out.map(function (it) { return it.id; }));
  }
  function pasteText(text) {
    var copied = clipItems(text);
    if (copied) return pasteItems(copied, pastePoint());
    text = String(text || "").replace(/\r/g, "").replace(/\s+$/, "");
    if (!text.trim() || !canEdit() || full()) return;
    text = fitting(text, MAX_TEXT);
    var p = pastePoint(), it = { id: newId(), type: "text", text: text, x: rnd(p.x), y: rnd(p.y) };
    if (text.length > 60 || text.indexOf("\n") >= 0) it.w = 360;
    addItems([it], true);
  }
  function typingIn(t) { return !!(t && t.closest && t.closest("textarea,input,select,[contenteditable='true']")); }
  document.addEventListener("copy", function (e) {
    if (typingIn(e.target) || !sel.length || C.thumb) return;
    clipLocal = clipText();
    e.clipboardData.setData("text/plain", clipLocal);
    e.preventDefault();
  });
  document.addEventListener("cut", function (e) {
    if (typingIn(e.target) || !sel.length || !canEdit()) return;
    clipLocal = clipText();
    e.clipboardData.setData("text/plain", clipLocal);
    e.preventDefault();
    deleteSel();
  });
  function pictureOf(files) { return Array.prototype.find.call(files, function (file) { return /^image\//.test(file.type); }); }
  function dropsFiles(e) { return !!e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types, "Files") >= 0; }
  document.addEventListener("dragover", function (e) { if (dropsFiles(e)) e.preventDefault(); });
  document.addEventListener("drop", function (e) {
    if (!dropsFiles(e)) return;
    e.preventDefault();
    endEdit();
    addImageFile(pictureOf(e.dataTransfer.files) || e.dataTransfer.files[0], view.contains(e.target) ? toWorld(e) : null);
  });
  document.addEventListener("paste", function (e) {
    if (typingIn(e.target) || !canEdit()) return;
    var cd = e.clipboardData, f = cd && pictureOf(cd.files);
    if (!cd) return;
    e.preventDefault();
    if (f) return addImageFile(f, pastePoint());
    pasteText(cd.getData("text/plain"));
  });
  function menuCopy(cut) {
    if (!sel.length) return;
    clipLocal = clipText();
    try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(clipLocal).catch(function () {}); } catch (e) {}
    if (cut) deleteSel(); else kit.toast(T.copied, 0, "success");
  }
  function fromClipboard(use) {
    var local = function () { if (clipLocal) use(clipLocal); else kit.toast(T.pasteHint); };
    try { navigator.clipboard.readText().then(function (t) { if (t) use(t); else local(); }, local); } catch (e) { local(); }
  }
  function menuPaste() { fromClipboard(pasteText); }
  var URI_MAX = 100000;
  /** A picture as a data URI the board may hold (at most 100 KB): scaled down and re-encoded until it fits. */
  function shrink(img) {
    var w = img.naturalWidth, hh = img.naturalHeight, cv = document.createElement("canvas"), dims = [1600, 1200, 900, 700, 520, 400, 300, 200, 128];
    for (var i = 0; i < dims.length; i++) {
      var k = Math.min(1, dims[i] / Math.max(w, hh));
      cv.width = Math.max(1, rnd(w * k)); cv.height = Math.max(1, rnd(hh * k));
      var c2 = cv.getContext("2d");
      c2.clearRect(0, 0, cv.width, cv.height);
      c2.drawImage(img, 0, 0, cv.width, cv.height);
      var types = [["image/webp", 0.85], ["image/webp", 0.6], ["image/jpeg", 0.7]];
      for (var j = 0; j < types.length; j++) {
        var u = cv.toDataURL(types[j][0], types[j][1]);
        if (/^data:image\/(png|jpeg|webp);base64,/.test(u) && u.length <= URI_MAX && (types[j][0] !== "image/jpeg" || u.indexOf("data:image/jpeg") === 0)) return u;
      }
      if (k < 1 && i === dims.length - 1) break;
    }
    return null;
  }
  function addImageFile(file, at) {
    if (!canEdit() || full()) return;
    if (!file || !/^image\//.test(file.type)) return kit.toast(T.imgBad, 0, "error");
    var url = URL.createObjectURL(file), img = new Image();
    img.onload = function () {
      var w = img.naturalWidth, hh = img.naturalHeight, src = null;
      try { src = w && hh ? shrink(img) : null; } catch (e) { src = null; }
      URL.revokeObjectURL(url);
      if (!src) return kit.toast(w && hh ? T.imgBig : T.imgBad, 0, "error");
      var k = Math.min(1, 420 / w, 420 / hh), p = at || { x: (vw / 2 - cam.x) / cam.z, y: (vh / 2 - cam.y) / cam.z };
      var it = { id: newId(), type: "image", src: src, w: Math.max(8, rnd(w * k)), h: Math.max(8, rnd(hh * k)) };
      it.x = rnd(p.x - it.w / 2); it.y = rnd(p.y - it.h / 2);
      var put = function () { addItems([it], true); };
      // a bridge that stores pictures as files of the artifact takes it; otherwise it stays a data URI
      if (hm.board.upload) hm.board.upload(src).then(function (r) { if (r && typeof r.src === "string" && r.src) it.src = r.src; }).catch(function () {}).then(put);
      else put();
    };
    img.onerror = function () { URL.revokeObjectURL(url); kit.toast(T.imgBad, 0, "error"); };
    img.src = url;
  }
  function pickImage() {
    if (!canEdit()) return;
    var inp = h("input", { type: "file", accept: "image/png,image/jpeg,image/webp,image/gif,image/svg+xml" });
    inp.addEventListener("change", function () { if (inp.files && inp.files[0]) addImageFile(inp.files[0], null); });
    inp.click();
  }

  // ------------------------------------------------------------------ the right-click menus (labels and keys, no icons)
  /** The menu of the selection; `cell`: {r, c} of the table's cell it was opened on. */
  function selMenu(cell) {
    var list = selItems(), one = list.length === 1 ? list[0] : null, id = sel[0], grouped = isGroup(list), section = one && one.type === "section", arrow = one && one.type === "arrow";
    var locked = list.every(function (it) { return it.locked; }), bendable = arrow && !locked;
    function entry(label, run, keys, off) { return { label: label, keys: keys, onClick: run, disabled: !!off }; }
    var line = { sep: true }, copy = entry(T.copy, function () { menuCopy(false); }, "Ctrl+C"), paste = entry(T.paste, menuPaste, "Ctrl+V");
    var link = hm.copyLink && (one || grouped) && entry(section ? T.linkSection : one ? T.linkItem : T.linkGroup, function () { copyLink(id); }, "Ctrl+Alt+L");
    var lock = entry(locked ? T.unlock : T.lock, toggleLock, "Ctrl+Shift+L"), more = entry(T.selMore, function () { startMode({ kind: "more" }); });
    var comment = hm.comment && entry(T.comment, function () { commentOn(id); });
    if (locked) return [copy, link, paste, lock, line, more, comment];
    var out = [];
    if (section) out.push(entry(T.rename, function () { startEdit(id, { all: true }); }, "Enter"), line);
    if (one && one.type === "embed") out.push(entry(T.interact, function () { setInteract(id); }), line);
    if (cell) out.push(insertMenu(id, cell), moveMenu(id, cell), line);
    if (!arrow) out.push(entry(T.cut, function () { menuCopy(true); }, "Ctrl+X"), copy);
    out.push(link, paste);
    if (!arrow && !section) out.push(entry(T.pasteOver, function () { fromClipboard(pasteOver); }, "Ctrl+Shift+R"));
    if (!arrow) out.push(entry(T.dup, duplicate, "Ctrl+D"));
    out.push(lock, line);
    if (bendable) {
      out.push({ label: T.reshape, items: [entry(T.moveStart, function () { startMode({ kind: "end", id: id, end: "from" }); }), entry(T.moveEnd, function () { startMode({ kind: "end", id: id, end: "to" }); }),
        entry(T.bend, function () { startMode({ kind: "bend", id: id, via: one.via }); })] }, entry(T.label, function () { editLabel(id); }, "Enter"));
    } else {
      out.push({ label: cell ? T.moveTable : T.move, items: [entry(T.moveTo, function () { var ids = moveSet(sel); if (ids.length) startMode({ kind: "move", ids: ids, dx: 0, dy: 0 }); }), entry(T.moveNew, function () { sendToPage(null); })]
        .concat(pages.filter(function (page) { return page.id !== curPage; }).map(function (page) { return entry(fill(T.movePage, { name: pageName(page) }), function () { sendToPage(page.id); }); })) });
      if (resizable()) out.push(entry(T.resize, resizePop));
      if (one && one.type !== "pen") out.push(entry(T.connect, function () { startMode({ kind: "connect", id: id }); }));
    }
    out.push(more, line, entry(T.front, function () { orderSel("front"); }, "]", atEnd("front")), entry(T.back, function () { orderSel("back"); }, "[", atEnd("back")));
    if (list.length > 1 && !grouped) out.push(entry(T.group, group, "Ctrl+G"));
    if (list.some(function (it) { return it.group; })) out.push(entry(T.ungroup, ungroup, "Ctrl+Shift+G"));
    if (section || list.length > 1) out.push(entry(T.tidy, tidy));
    out.push(line, comment, canAsk && entry(T.ask, openAsk), line);
    out.push(cell ? { label: T.del, items: [entry(T.row, function () { tableAdd(id, "row", cell.r, true); }, "", one.rows.length < 2), entry(T.column, function () { tableAdd(id, "col", cell.c, true); }, "", G.tableLayout(one).colw.length < 2),
      entry(T.table, deleteSel, "Delete")] } : entry(T.del, deleteSel, "Delete"));
    return out;
  }
  function insertMenu(id, cell) {
    return { label: T.insert, items: [["row", cell.r, T.rowAbove], ["row", cell.r + 1, T.rowBelow], ["col", cell.c, T.colLeft], ["col", cell.c + 1, T.colRight]].map(function (x) {
      return { label: x[2], onClick: function () { tableAdd(id, x[0], x[1]); } };
    }) };
  }
  function moveMenu(id, cell) {
    var rows = byId[id].rows.length, cols = G.tableLayout(byId[id]).colw.length;
    return { label: T.move, items: [["row", cell.r, cell.r - 1, T.rowUp, rows], ["row", cell.r, cell.r + 1, T.rowDown, rows], ["col", cell.c, cell.c - 1, T.colToLeft, cols], ["col", cell.c, cell.c + 1, T.colToRight, cols]].map(function (x) {
      return { label: x[3], disabled: x[2] < 0 || x[2] >= x[4], onClick: function () { tableMove(id, x[0], x[1], x[2]); } };
    }) };
  }
  function boardMenu(spot) {
    return [hm.pick && { label: T.comment, onClick: function () { hm.pick(true); } }, { sep: true }, { label: T.paste, keys: "Ctrl+V", onClick: menuPaste }, { label: T.selAll, keys: "Ctrl+A", disabled: !items.length, onClick: selectAll }, { sep: true },
      { label: T.fit, keys: "Shift+1", onClick: function () { fitAll(); } },
      { label: T.centerHere, onClick: function () { setCam(vw / 2 - spot.x * cam.z, vh / 2 - spot.y * cam.z, cam.z); } },
      { on: prefs.snapGrid, label: T.snapGrid, onClick: toggleSnap }, { sep: true }, canAsk && { label: T.ask, onClick: openAsk }];
  }
  var keyMenuAt = -1e9;                         // when a key opened the menu: the browser's own contextmenu event for that key opens none
  /** The menu by the keyboard: at the selection, its first entry focused. */
  function menuByKey() {
    keyMenuAt = Date.now();
    endEdit();
    if (sel.length) menu(selAnchor(), selMenu(null)); else menu(spotAnchor(vrc.left + vw / 2, vrc.top + vh / 2, 0, 0), boardMenu({ x: (vw / 2 - cam.x) / cam.z, y: (vh / 2 - cam.y) / cam.z }));
    var first = document.querySelector(".kit-menu button:not(:disabled)");
    if (first) first.focus({ preventScroll: true });
  }
  view.addEventListener("contextmenu", function (e) {
    if (C.thumb || typingIn(e.target) || e.target.closest(".bd-ctx")) return;
    e.preventDefault();
    if (!canEdit() || Date.now() - keyMenuAt < 1000) return;
    endEdit(); endMode();
    measureView();
    lastPt = { x: e.clientX, y: e.clientY };
    var el = e.target.closest(".bd-it"), id = el && el.getAttribute("data-id"), it = id && byId[id];
    if (it && sel.indexOf(id) < 0) setSel(mates(id));
    if (!it && sel.length && !e.target.closest(".bd-uisel")) setSel([]);
    var td = it && sel.length === 1 && it.type === "table" && !it.locked && e.target.closest("[data-r]");
    closeMenu();
    menu(spotAnchor(e.clientX, e.clientY, 0, 0), sel.length ? selMenu(td ? { r: +td.getAttribute("data-r"), c: +td.getAttribute("data-c") } : null) : boardMenu(toWorld(e)));
  });

  // ------------------------------------------------------------------ find and replace (Ctrl+F, Ctrl+H): over the words of every item
  var found = {}, finder = null;
  // shortcut: it reads the text as stored, so an address in a link is found too; read the shown words when that bothers someone
  function findWords(query, matchCase) {
    var out = [], elsewhere = {};
    function look(it, text, field, r, c) {
      window.designLogic.findAll(String(text || ""), query, matchCase).forEach(function (at) { out.push({ id: it.id, field: field, r: r, c: c, at: at, locked: !!it.locked }); });
    }
    function lookIn(it) {
      if (it.type === "table") (it.rows || []).forEach(function (row, r) { row.forEach(function (cell, c) { look(it, cell, "rows", r, c); }); });
      else if (it.type === "arrow") look(it, it.label, "label"); else if (TEXTY[it.type]) look(it, it.text, "text");
    }
    if (query && pages.length > 1) {
      allItems.forEach(function (it) { if (!shown(it.id)) lookIn(it); });
      out.forEach(function (match) { var page = pageOf(byId[match.id]); elsewhere[page] = (elsewhere[page] || 0) + 1; });
      out = [];
    }
    foundElsewhere(elsewhere);
    if (!query) return out;
    items.slice().sort(function (a, b) { var p = bb(a), q = bb(b); return p.y - q.y || p.x - q.x; }).forEach(lookIn);
    return out;
  }
  /** The other pages with the words looked for, named under the find bar: {page: how many}. A click goes there. */
  var elsewhereEl = h("div", { "class": "dc-findrow bd-elsewhere", hidden: true });
  function foundElsewhere(counts) {
    elsewhereEl.hidden = !Object.keys(counts).length;
    elsewhereEl.textContent = T.alsoOn;
    pages.forEach(function (page) {
      if (counts[page.id]) elsewhereEl.appendChild(h("button", { type: "button", "class": "kit-btn", text: pageName(page) + " (" + counts[page.id] + ")", onclick: function () { showPage(page.id); finder.again(false); finder.el.querySelector("input").focus(); } }));
    });
  }
  function markFound(matches, now) {
    found = {};
    matches.forEach(function (m) { found[m.id] = 1; });
    items.forEach(function (it) { var n = N[it.id]; if (n && n.el) { n.el.classList.toggle("bd-found", !!found[it.id]); n.el.classList.toggle("bd-foundnow", !!now && now.id === it.id); } });
  }
  function replaceFound(matches, change) {
    var next = {}, done = {};
    matches.forEach(function (m) {
      var it = byId[m.id], key = m.id + "/" + m.field + "/" + m.r + "/" + m.c;
      if (!it || done[key]) return;                          // `change` turns every match of one text at once
      done[key] = 1;
      var p = next[m.id] = next[m.id] || {};
      if (m.field !== "rows") p[m.field] = change(it[m.field], m.at);
      else { p.rows = p.rows || clone(it.rows); p.rows[m.r][m.c] = change(p.rows[m.r][m.c], m.at); }
    });
    patch(Object.keys(next), function (it) {
      var p = next[it.id], hh = p.text != null && grown(it, p);
      if (hh) p.h = hh;
      return p;
    });
  }
  /** Opened with the words a reload interrupted, once. */
  function openFind(withReplace) {
    finder.open(withReplace);
    fillFind();
  }
  function fillFind() {
    var words = drafts.find;
    drafts.find = null;
    if (!words) return;
    finder.el.querySelectorAll("input").forEach(function (field, i) { field.value = words[i]; field.dispatchEvent(new Event("input")); });
  }
  if (live) finder = window.kitFind({ editable: canEdit, find: findWords, draw: markFound, reveal: function (m) { if (byId[m.id]) reveal(bb(byId[m.id])); }, replace: replaceFound });
  var findTimer = null;
  if (finder) finder.el.addEventListener("input", function () { clearTimeout(findTimer); findTimer = setTimeout(keepDrafts, 150); });

  // ------------------------------------------------------------------ export: an SVG of the whole board (text laid out by the measure rule), PNG drawn from it
  function num(v) { return Math.round(v * 100) / 100; }
  var monoFont = "", baseFont = "", measCtx = null;
  // The export lays text out with the real fonts (canvas metrics of the faces the page draws with), so
  // its lines break where the screen's do and every run has its own place (a code chip behind its code).
  function runFont(run, fs, weight) {
    return (run.i ? "italic " : "") + (run.b ? 700 : weight || 400) + " " + (run.code ? fs * 0.9 : fs) + "px " + (run.code ? monoFont : baseFont);
  }
  function runW(t, run, fs, weight) {
    if (!measCtx) return t.length * fs * (run.b ? 0.6 : 0.55);
    measCtx.font = runFont(run, fs, weight);
    return measCtx.measureText(t).width + (run.code && run.first ? fs * 0.225 : 0) + (run.code && run.last ? fs * 0.225 : 0);
  }
  /** Text as the page shows it (geo.richLines: its marks, its list items), wrapped at w by the real font. */
  function svgLines(text, fs, w, noLists, weight) {
    var lines;
    try { lines = G.richLines(text || "", fs, 0, noLists ? { lists: false } : null).lines; }
    catch (e) { lines = String(text || "").split("\n").map(function (t) { return { runs: [{ t: t }], indent: 0 }; }); }
    if (!(w > 0)) return lines;
    var out = [];
    lines.forEach(function (ln) {
      var room = w - ln.indent, toks = [], cur = [], cw = 0, first = true;
      ln.runs.forEach(function (r) {
        var parts = r.t.split(/( )/).filter(Boolean);
        parts.forEach(function (p, k) { toks.push({ t: p, r: r, first: !k, last: k === parts.length - 1 }); });
      });
      function push() {
        while (cur.length && cur[cur.length - 1].t === " ") cur.pop();
        var runs = [];
        cur.forEach(function (tk) {
          var last = runs[runs.length - 1];
          if (last && last.src === tk.r) last.t += tk.t; else runs.push({ t: tk.t, b: tk.r.b, i: tk.r.i, u: tk.r.u, s: tk.r.s, code: tk.r.code, href: tk.r.href, src: tk.r });
        });
        out.push({ runs: runs, indent: ln.indent, mark: first ? ln.mark : undefined });
        first = false; cur = []; cw = 0;
      }
      function width(tk) { return runW(tk.t, { b: tk.r.b, i: tk.r.i, code: tk.r.code, first: tk.first, last: tk.last }, fs, weight); }
      toks.forEach(function (tk) {
        if (tk.t === " ") { if (cur.length) { cur.push(tk); cw += width(tk); } return; }
        var tw = width(tk);
        if (cur.length && cw + tw > room + 0.5) push();
        while (tw > room && tk.t.length > 1) {        // a word longer than the line: cut where it fills it
          var n = tk.t.length - 1;
          while (n > 1 && width({ t: tk.t.slice(0, n), r: tk.r, first: tk.first }) > room - cw) n--;
          cur.push({ t: tk.t.slice(0, n), r: tk.r, first: tk.first, last: false }); push();
          tk = { t: tk.t.slice(n), r: tk.r, first: false, last: tk.last }; tw = width(tk);
        }
        cur.push(tk); cw += tw;
      });
      if (cur.length || first) push();
    });
    return out;
  }
  /** Lines in a box, centred in it (top: from its top); every run placed by its measured width, so the
   * marks keep their faces (bold, italic, code on its chip, a link underlined and linked); a list item
   * left-aligned with its marker before it. */
  function svgText(lines, r, fs, align, colour, top, weight) {
    var lh = fs * 1.4, y0 = top ? r.y : r.y + (r.h - lines.length * lh) / 2, out = "", wt = weight ? ' font-weight="' + weight + '"' : "";
    lines.forEach(function (ln, i) {
      var y = num(y0 + i * lh + lh / 2 + fs * 0.35), list = ln.indent > 0;
      var ws = ln.runs.map(function (u, k) { return runW(u.t, { b: u.b, i: u.i, code: u.code, first: true, last: true }, fs, weight); });
      var lw = ws.reduce(function (a, b) { return a + b; }, 0);
      var x = list || align === "left" ? r.x + ln.indent : align === "right" ? r.x + r.w - lw : r.x + (r.w - lw) / 2;
      if (ln.mark) out += '<text x="' + num(r.x + ln.indent - fs * 0.45) + '" y="' + y + '" font-size="' + fs + '" text-anchor="end" fill="' + colour + '"' + wt + ">" + kit.esc(ln.mark) + "</text>";
      ln.runs.forEach(function (u, k) {
        if (!u.t.trim()) { x += ws[k]; return; }
        var pad = u.code ? fs * 0.225 : 0, a = (u.b ? ' font-weight="700"' : wt) + (u.i ? ' font-style="italic"' : "") + decoration(u) +
          (u.code ? ' font-family="' + kit.esc(monoFont) + '" font-size="' + num(fs * 0.9) + '"' : ' font-size="' + fs + '"');
        if (u.code) out += '<rect x="' + num(x) + '" y="' + num(y - fs * 0.35 - fs * 0.62) + '" width="' + num(ws[k]) + '" height="' + num(fs * 1.24) + '" rx="4" fill="' + colour + '" fill-opacity="0.12"/>';
        var t = '<text x="' + num(x + pad) + '" y="' + y + '" fill="' + colour + '"' + a + ' xml:space="preserve">' + kit.esc(u.t) + "</text>";
        out += u.href ? '<a href="' + kit.esc(u.href) + '" target="_blank">' + t + "</a>" : t;
        x += ws[k];
      });
    });
    return out;
  }
  function decoration(run) {
    var lines = (run.u || run.href ? ["underline"] : []).concat(run.s ? ["line-through"] : []);
    return lines.length ? ' text-decoration="' + lines.join(" ") + '"' : "";
  }
  function svgRun(run, fs) {   // a run inside one <text> (an arrow's label, centred as a whole)
    var a = (run.b ? ' font-weight="700"' : "") + (run.i ? ' font-style="italic"' : "") +
      (run.code ? ' font-family="' + kit.esc(monoFont) + '" font-size="' + num(fs * 0.9) + '"' : "") + decoration(run);
    return a ? "<tspan" + a + ">" + kit.esc(run.t) + "</tspan>" : kit.esc(run.t);
  }
  function buildSvg() {
    var all = union(items.map(bb)) || { x: 0, y: 0, w: 400, h: 300 }, pad = 32, X = Math.floor(all.x - pad), Y = Math.floor(all.y - pad - 20);
    var W = Math.ceil(all.w + 2 * pad), H = Math.ceil(all.h + 2 * pad + 20), cs = getComputedStyle(root), S = solidColour;
    var bg = getComputedStyle(view).backgroundColor || "#ffffff", ink = S(strokeOf("ink")), line = cs.getPropertyValue("--color-border-strong").trim() || "#cbd5e1";
    var panel = cs.getPropertyValue("--color-panel").trim() || "#ffffff", muted = cs.getPropertyValue("--color-fg-muted").trim() || "#64748b";
    monoFont = cs.getPropertyValue("--font-mono").trim() || "ui-monospace, Consolas, monospace";
    baseFont = cs.fontFamily || "sans-serif";
    try { measCtx = measCtx || document.createElement("canvas").getContext("2d"); } catch (e) { measCtx = null; }
    var s = '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="' + X + " " + Y + " " + W + " " + H + '" font-family="' +
      kit.esc(cs.fontFamily || "sans-serif") + '"><rect x="' + X + '" y="' + Y + '" width="' + W + '" height="' + H + '" fill="' + bg + '"/>';
    items.slice().sort(function (a, b) { return zOf[a.id] - zOf[b.id]; }).forEach(function (it) {
      var b = bb(it), c, fs = px(it), r, d;
      try {
        switch (it.type) {
          case "box": case "note":
            c = fillOf(it.color, it.type === "note" ? "yellow" : "green");
            var stroke = it.type === "note" || it.stroke === "none" ? "none" : S(it.stroke ? strokeOf(it.stroke) : it.hollow ? strokeOf("ink") : c.line), ins = inset(kindOf(it), b.w, b.h);
            s += '<g transform="translate(' + num(b.x) + " " + num(b.y) + ')"><path d="' + G.shapePath(kindOf(it), b.w, b.h) + '" fill="' + (it.hollow && it.type !== "note" ? "none" : S(c.bg)) +
              '" stroke="' + stroke + '" stroke-width="1.5" stroke-linejoin="round"/>' + svgText(svgLines(it.text, fs, ins.w), ins, fs, alignOf(it), S(boxInk(it)), it.type === "note") + "</g>";
            break;
          case "text":
            s += svgText(svgLines(it.text, fs, it.w, false, fs >= 48 ? 600 : 0), b, fs, it.align || "left", S(strokeOf(it.color)), true, fs >= 48 ? 600 : 0);
            break;
          case "section":
            c = fillOf(it.color, "gray");
            s += '<rect x="' + num(b.x) + '" y="' + num(b.y) + '" width="' + num(b.w) + '" height="' + num(b.h) + '" rx="10" fill="' + S(c.bg) + '" fill-opacity="0.38" stroke="' + S(c.line) + '" stroke-width="1.5"/>' +
              '<text x="' + num(b.x + 2) + '" y="' + num(b.y - 8) + '" font-size="14" font-weight="600" fill="' + ink + '">' + kit.esc(plain(it.text)) + "</text>";
            break;
          case "arrow":
            r = routeOf(it); c = S(strokeOf(it.color));
            s += '<path d="' + r.d + '" fill="none" stroke="' + c + '" stroke-width="' + arrowWidth(it) + '" stroke-linecap="round" stroke-linejoin="round"' + (it.dash ? ' stroke-dasharray="7 6"' : "") + "/>";
            headPaths(it, r).forEach(function (hd) {
              s += '<path d="' + hd.d + '" fill="' + (hd.circle ? bg : c) + '" stroke="' + c + '" stroke-width="' + arrowWidth(it) + '" stroke-linejoin="round"/>';
            });
            if (it.label) {
              var at = r.labelAt || r.mid, m = G.measure(it.label, 13), ln = svgLines(it.label, 13, 0, true)[0] || { runs: [] };
              s += '<rect x="' + num(at.x - m.w / 2 - 6) + '" y="' + num(at.y - 11) + '" width="' + num(m.w + 12) + '" height="22" rx="6" fill="' + bg + '"/>' +
                '<text x="' + num(at.x) + '" y="' + num(at.y + 4.5) + '" font-size="13" text-anchor="middle" fill="' + ink + '" xml:space="preserve">' +
                ln.runs.map(function (u) { return svgRun(u, 13); }).join("") + "</text>";
            }
            break;
          case "pen":
            d = G.penPath(it.points || [], it.x, it.y);
            s += '<path d="' + d + '" fill="none" stroke="' + S(strokeOf(it.color)) + '" stroke-width="' + clamp(+it.width || 3, 1, 40) + '"' +
              (it.highlight ? ' stroke-opacity="' + HIGHLIGHT_OPACITY + '"' : "") + ' stroke-linecap="round" stroke-linejoin="round"/>';
            break;
          case "table":
            var lay = G.tableLayout(it), y = it.y;
            s += '<rect x="' + it.x + '" y="' + it.y + '" width="' + lay.w + '" height="' + lay.h + '" fill="' + panel + '" stroke="' + line + '"/>';
            if (lay.rowh.length) s += '<rect x="' + it.x + '" y="' + it.y + '" width="' + lay.w + '" height="' + lay.rowh[0] + '" fill="' + line + '" fill-opacity="0.35"/>';
            (it.rows || []).forEach(function (row, ri) {
              var x = it.x;
              lay.colw.forEach(function (cw, ci) {
                s += svgText(svgLines(row && row[ci] != null ? String(row[ci]) : "", 16, cw - 20, true, ri ? 0 : 600), { x: x + 10, y: y, w: cw - 20, h: lay.rowh[ri] }, 16, "left", ink, false, ri ? 0 : 600);
                if (ci) s += '<path d="M' + x + " " + it.y + "v" + lay.h + '" stroke="' + line + '"/>';
                x += cw;
              });
              if (ri) s += '<path d="M' + it.x + " " + y + "h" + lay.w + '" stroke="' + line + '"/>';
              y += lay.rowh[ri];
            });
            break;
          case "image": case "drawing":
            d = it.type === "drawing" ? (it.svg ? drawingUri(it.svg) : "") : imgSrc(it.src);
            if (/^data:/.test(d)) s += '<image x="' + num(b.x) + '" y="' + num(b.y) + '" width="' + num(b.w) + '" height="' + num(b.h) + '" preserveAspectRatio="xMidYMid meet" href="' + kit.esc(d) + '"/>';
            else s += '<rect x="' + num(b.x) + '" y="' + num(b.y) + '" width="' + num(b.w) + '" height="' + num(b.h) + '" fill="' + panel + '" stroke="' + line + '"/>';
            break;
          case "embed":
            s += '<rect x="' + num(b.x) + '" y="' + num(b.y) + '" width="' + num(b.w) + '" height="' + num(b.h) + '" rx="8" fill="' + panel + '" stroke="' + line + '" stroke-dasharray="5 5"/>' +
              svgText([{ runs: [{ t: String(it.title || T.embed) }], indent: 0 }], b, 15, "center", muted);
            break;
        }
      } catch (e) {}
    });
    return { svg: s + "</svg>", w: W, h: H };
  }
  function fileName() { return kit.slug(title || C.title || "board"); }
  /** Another page drawn as if it were on screen. */
  function pageSvg(id) {
    var was = curPage;
    function turnTo(page) { curPage = page; index(); settled = false; }
    turnTo(id);
    try { return buildSvg(); } finally { turnTo(was); }
  }
  /** The pages with something on them, one under the other, each under its name. */
  function allPagesSvg() {
    var top = 0, wide = 0, body = "", head = 48, ink = solidColour(strokeOf("ink"));
    pages.forEach(function (page) {
      if (!onPage(page.id).length) return;
      var one = pageSvg(page.id);
      body += '<text x="32" y="' + (top + 32) + '" font-size="20" font-weight="600" fill="' + ink + '">' + kit.esc(pageName(page)) + "</text>" + one.svg.replace("<svg ", '<svg x="0" y="' + (top + head) + '" ');
      top += head + one.h; wide = Math.max(wide, one.w);
    });
    if (!body) return buildSvg();
    return { w: wide, h: top, svg: '<svg xmlns="http://www.w3.org/2000/svg" width="' + wide + '" height="' + top + '" font-family="' + kit.esc(getComputedStyle(root).fontFamily || "sans-serif") + '"><rect width="100%" height="100%" fill="' +
      (getComputedStyle(view).backgroundColor || "#ffffff") + '"/>' + body + "</svg>" };
  }
  function exportSvg(draw) { endEdit(); kit.download(fileName() + ".svg", draw().svg, "image/svg+xml"); }
  function exportPng(draw) {
    endEdit();
    var o = draw(), k = Math.max(0.1, Math.min(2, 8000 / Math.max(o.w, o.h))), img = new Image();
    img.onload = function () {
      try {
        var cv = document.createElement("canvas");
        cv.width = Math.round(o.w * k); cv.height = Math.round(o.h * k);
        cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
        cv.toBlob(function (b) { if (b) kit.download(fileName() + ".png", b, "image/png"); else kit.toast(T.expFail, 0, "error"); }, "image/png");
      } catch (e) { kit.toast(T.expFail, 0, "error"); }
    };
    img.onerror = function () { kit.toast(T.expFail, 0, "error"); };
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(o.svg);
  }
  /** What can be downloaded: the board, or with several pages the one on screen or all. */
  function exportList() {
    var kinds = [["png", T.expPng, exportPng], ["svg", T.expSvg, exportSvg]], several = pages.length > 1, list = [];
    [["", T.onThis, buildSvg]].concat(several ? [["-all", T.onAll, allPagesSvg]] : []).forEach(function (part) {
      kinds.forEach(function (kind) { list.push({ id: kind[0] + part[0], label: several ? fill(part[1], { what: kind[1] }) : kind[1], run: function () { kind[2](part[2]); } }); });
    });
    return list;
  }

  // ------------------------------------------------------------------ history: list, view-only preview in place, restore
  var histEl = null;                          // the list of versions at the right, open while they are looked at
  function closeHistory() { if (histEl) histEl.remove(); histEl = null; }
  function leaveHistory() { closeHistory(); view.focus({ preventScroll: true }); }
  /** The version on screen is the pressed one of the list. */
  function markHistory() {
    if (histEl) histEl.querySelectorAll(".bd-snap").forEach(function (row) { row.setAttribute("aria-pressed", String(row.getAttribute("data-rev") === String(preview ? preview.rev : ""))); });
  }
  function openHistory() {
    if (!live || !hm.board.history) return;
    endEdit(); nudgeEnd(); endMode(); flush();
    chain.then(function () { return hm.board.history(); }).then(function (r) {
      if (sending || pend.length) return kit.toast(T.unsaved, 0, "error");   // an earlier version over unsaved work would lose it
      var cur = r && r.rev != null ? r.rev : rev, list = ((r && r.snaps) || []).filter(function (x) { return x.rev < cur; });
      closeHistory();
      function row(words, who, at, run) { return h("button", { type: "button", "class": "bd-snap", "data-rev": at, onclick: run }, [h("span", { text: words }), who && h("small", { text: who })]); }
      var rows = [row(T.histNow, "", "", closePreview)].concat(list.map(function (x) {
        return row(kit.date(x.at, true), x.by === "hermes" ? T.byH : x.by === "restore" ? T.byRestore : x.by === "start" ? "" : T.byYou, x.rev, function () { showPreview(x); });
      }));
      if (!list.length) rows.push(h("p", { text: T.histNone }));
      histEl = h("aside", { "class": "bd-hist bd-chrome", "data-comment-keep": "", "aria-label": T.hist }, [
        h("div", { "class": "bd-histhead" }, [h("b", { text: T.hist }), kit.button("", "close", leaveHistory, T.close)]), h("div", { "class": "bd-histlist" }, rows)]);
      markHistory();
      histEl.addEventListener("keydown", function (e) { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); leaveHistory(); } });
      root.insertBefore(histEl, view);
      histEl.querySelector(".bd-snap").focus();
    }).catch(function (e) { kit.toast(String(e && e.message || e), 0, "error"); });
  }
  function swap(board) {
    var was = curPage;
    settleHere(); closePages(); keepCam();
    if (finder) finder.close();
    resetNodes();
    allItems = board.items; pages = board.pages; sel = []; fresh = {};
    curPage = pageById(board.page) ? board.page : pages[0].id;
    index(); reroute(); drawPages();
    if (curPage !== was) openCam();
  }
  function showPreview(x) {
    hm.board.at(x.rev).then(function (r) {
      if (!r || !Array.isArray(r.items)) return;
      var keep = preview ? preview.keep : { items: allItems, pages: pages, page: curPage };
      swap({ items: normItems(r.items), pages: pagesIn(r), page: curPage });
      preview = { rev: x.rev, keep: keep };
      ro = true; root.classList.add("bd-ro", "bd-preview");
      banner.textContent = "";
      var since = changesSince(allItems, keep.items);
      banner.append(h("span", { text: fill(T.showing, { t: kit.date(r.at || x.at, true) }) + (since.a + since.r + since.c ? " " + fill(T.since, since) : "") }),
        h("button", { type: "button", "class": "kit-btn bd-pri", text: T.restoreThis, onclick: function (e) { askRestore(e.currentTarget, x.rev); } }),
        h("button", { type: "button", "class": "kit-btn", text: T.backNow, onclick: closePreview }));
      banner.hidden = false; markHistory();
      cull(); drawCtx(); drawUi(); declareChrome();
    }).catch(function (e) { kit.toast(String(e && e.message || e), 0, "error"); });
  }
  /** Restoring takes a second press: it cannot be undone with Ctrl+Z. */
  function askRestore(anchor, was) {
    confirmPop(anchor, T.restoreThis, T.restoreAsk, T.restoreGo, function () {
      hm.board.restore(was).then(function () { closeHistory(); closePreview(); undoS = []; redoS = []; kit.toast(T.restored, 0, "success"); return readAll(); })
        .catch(function (e) { kit.toast(String(e && e.message || e), 0, "error"); });
    });
  }
  /** A question in a popover, its Cancel focused. */
  function confirmPop(anchor, label, question, yes, run) {
    var go = h("button", { type: "button", "class": "kit-btn bd-pri", text: yes, onclick: function () { closePop(); run(); } }), no = h("button", { type: "button", "class": "kit-btn", text: T.cancel, onclick: closePop });
    if (pop(anchor, h("div", { "class": "bd-popcol bd-confirm" }, [h("p", { text: question }), h("div", { "class": "bd-row" }, [no, go])]), label)) no.focus();
  }
  function closePreview() {
    if (!preview) return;
    var keep = preview.keep;
    preview = null;
    swap(keep);
    ro = !live; root.classList.remove("bd-preview"); root.classList.toggle("bd-ro", ro);
    banner.hidden = true; markHistory();
    afterChange();
    pull();
    declareChrome();
  }

  // ------------------------------------------------------------------ view context (goes along with the next chat message)
  var seenIssues = { at: -1, list: [] };
  /** What reads badly on the board (geo.js issues), worked out once per change; the first few, for Hermes. */
  function issuesNow() {
    if (seenIssues.at !== changes) {
      var list = [];
      try { list = G.issues(items); } catch (e) {}
      seenIssues = { at: changes, list: list.slice(0, 5) };
    }
    return seenIssues.list;
  }
  function sendView() {
    if (C.thumb || !live) return;
    kit.view(function () {
      var v = viewWorld(), out = { selected: sel.slice(0, 100), viewport: { x: rnd(v.x), y: rnd(v.y), w: rnd(v.w), h: rnd(v.h) } }, wrong = issuesNow();
      if (sel.length > 100) out.selected_total = sel.length;
      if (pages.length > 1) { out.page = curPage; out.page_name = pageName(pageById(curPage)); }
      if (ed) out.editing = ed.id;
      if (pend.length || sending) out.dirty = true;
      if (wrong.length) out.issues = wrong;
      return out;
    });
  }

  // ------------------------------------------------------------------ keyboard
  /** Tell the host the Edit and View commands the board takes now (no edits while view only) and its keyboard shortcuts. */
  function declareChrome() {
    if (!live || !hm.chrome) return;
    var groups = [[T.gView, [["Ctrl+= / Ctrl+−", T.zoomIn + " / " + T.zoomOut], ["Ctrl+0", T.zoomFull], ["Shift+1", T.fit], ["Shift+2", T.zoomSel], ["PageUp / PageDown", T.kPages], ["Space", T.kSpace], ["F6", T.kRegion]]]];
    if (!ro) {
      groups = [[T.gTools, [["V", T.select], ["H", T.hand], ["T", T.text], ["S / N", T.sticky], ["P", T.pen], ["M", T.marker], ["U", T.highlighter], ["W", T.eraser], ["R", T.kinds.rect], ["O", T.kinds.ellipse], ["D", T.kinds.diamond],
        ["L / X", T.arrow], ["A / F", T.section], ["Shift+T", T.table], ["E", T.stickers]].concat(canAsk ? [["Ctrl+K", T.ask]] : [])],
      [T.gEdit, [["Ctrl+Z", T.undo], ["Ctrl+Shift+Z / Ctrl+Y", T.redo], ["Ctrl+F / Ctrl+H", T.find], ["Ctrl+A", T.selAll], ["Ctrl+D", T.dup], ["Ctrl+Shift+R", T.pasteOver], ["Ctrl+Alt+L", T.linkItem], ["Ctrl+Shift+L", T.lock], ["Delete", T.del],
        ["Enter", T.kOpen], ["Ctrl+Enter", T.kNext], ["Tab", T.kCycle], ["Shift+F10", T.kMenu], ["Esc", T.kEsc]]],
      [T.gText, [["Ctrl+B", T.bold], ["Ctrl+I", T.italic], ["Ctrl+U", T.underline], ["Ctrl+Shift+X", T.strike], ["Ctrl+K", T.link], ["Ctrl+Shift+8", T.listDots], ["Ctrl+Shift+7", T.listNums], ["Ctrl+Shift+. / ,", T.kSize]]],
      [T.gArrange, [["Arrows", T.kNudge], ["Ctrl+Arrows", T.kResize], ["] / [", T.front + " / " + T.back], ["Ctrl+] / Ctrl+[", T.forward + " / " + T.backward], ["Ctrl+G", T.group], ["Ctrl+Shift+G", T.ungroup],
        ["Alt+A / H / D", T.aLeft + " / " + T.aCenter + " / " + T.aRight], ["Alt+W / V / S", T.aTop + " / " + T.aMiddle + " / " + T.aBottom]]]].concat(groups);
    } else groups[0][1].push(["Arrows", T.kPan]);
    var keys = [];
    groups.forEach(function (x) { x[1].forEach(function (k) { keys.push({ keys: k[0], label: k[1], group: x[0] }); }); });
    hm.chrome({ edit: ro ? [] : ["undo", "redo", "find"], view: viewItems().map(function (x) { return { id: x.id, label: x.label, keys: x.keys, on: x.on }; }), shortcuts: keys }).catch(function () {});
  }
  /** F6: the canvas, the selection's toolbar, the tools and the top row, one after the other. */
  function nextRegion(back) {
    var stops = [view, ctx, trayEl, toolsEl, topEl, commentsEl, histEl].filter(function (el) { return el && el.isConnected && !el.hidden && el.getClientRects().length && (el === view || el.querySelector("button")); });
    var at = -1;
    stops.forEach(function (el, i) { if (el.contains(document.activeElement) && (at < 0 || el !== view)) at = i; });
    var next = stops[(at + (back ? stops.length - 1 : 1)) % stops.length];
    (next === view ? view : next.querySelector("[aria-pressed='true']") || next.querySelector("button:not([hidden])")).focus({ preventScroll: true });
  }
  /** The keys with Ctrl. Whether it was one of the board's. */
  function ctrlKey(e, k, lk) {
    if (e.altKey) { if (e.code === "KeyL" && sel.length && hm.copyLink) { copyLink(sel[0]); return true; } return false; }
    if (k === "=" || k === "+") zoomStep(1);
    else if (k === "-" || k === "_") zoomStep(-1);
    else if (k === "0") zoomAt(vw / 2, vh / 2, 1);
    else if (lk === "f" && finder) openFind(false);
    else if (lk === "h" && finder) openFind(true);
    else if (ro) return lk === "a";                          // view only: Ctrl+A selects nothing (never the page's words)
    else if (lk === "z") { if (e.shiftKey) redo(); else undo(); }
    else if (lk === "y") redo();
    else if (lk === "a") selectAll();
    else if (lk === "d") duplicate();
    else if (lk === "g") { if (e.shiftKey) ungroup(); else group(); }
    else if (lk === "l" && e.shiftKey) { if (sel.length) toggleLock(); }
    else if (lk === "r" && e.shiftKey) fromClipboard(pasteOver);
    else if (e.shiftKey && (e.code === "Period" || e.code === "Comma")) sizeStep(e.code === "Period" ? 1 : -1);
    else if (e.code === "BracketRight" || e.code === "BracketLeft") orderSel(e.code === "BracketRight" ? "forward" : "backward");
    else if (k.indexOf("Arrow") === 0) sizeBy(k === "ArrowRight" ? 8 : k === "ArrowLeft" ? -8 : 0, k === "ArrowDown" ? 8 : k === "ArrowUp" ? -8 : 0);
    else if (k === "Enter") addNext();
    else if (sel.length && textKey(e, lk)) return true;
    else if (lk === "k" && canAsk) openAsk();
    else return false;
    return true;
  }
  var ALIGNKEY = { KeyA: "left", KeyH: "center", KeyD: "right", KeyW: "top", KeyV: "middle", KeyS: "bottom" };
  /** Enter with a tool in hand: what it makes goes in the middle of the view; the connector starts at the selection. */
  function placeByKey() {
    if (tool === "shape" && prefs.shape === "arrow") { if (sel.length === 1 && byId[sel[0]].type !== "arrow") startMode({ kind: "connect", id: sel[0] }); return; }
    measureView();
    var e = { clientX: vrc.left + vw / 2, clientY: vrc.top + vh / 2 }, p = toWorld(e);
    placeItem({ s0: { x: e.clientX, y: e.clientY }, p0: p }, p, e);
  }
  document.addEventListener("keydown", function (e) {
    if (C.thumb || document.querySelector(".kit-menu")) return;             // an open menu has its own keys (kit.js)
    var t = e.target, k = e.key, lk = k.length === 1 ? k.toLowerCase() : k;
    var altGr = !!e.getModifierState && e.getModifierState("AltGraph"), mod = (e.ctrlKey || e.metaKey) && !altGr;   // [ and ] are AltGr keys on a Hungarian keyboard
    if (mode && modeKey(e)) return;
    // The host's Edit > Undo / Redo comes as a key press where the focus is: in a field, a made-up press does not
    // undo its typing as the person's own would, so the field's own undo runs.
    if (!e.isTrusted && mod && (lk === "z" || lk === "y") && typingIn(t)) { e.preventDefault(); document.execCommand(e.shiftKey || lk === "y" ? "redo" : "undo"); return; }
    if (k === "F6") { e.preventDefault(); endEdit(); nextRegion(e.shiftKey); return; }
    if (typingIn(t)) return;
    var bar = t && t.closest && t.closest(".bd-chrome,.bd-ctx,.bd-pop"), onBtn = !!(t && t.closest && t.closest("button,a[href],summary"));
    if (mod) { if (ctrlKey(e, k, lk)) e.preventDefault(); return; }
    if (e.altKey && !altGr) { if (ALIGNKEY[e.code] && sel.length > 1 && canEdit()) { e.preventDefault(); alignSel(ALIGNKEY[e.code]); } return; }
    if (e.shiftKey && (e.code === "Digit1" || e.code === "Digit2" || e.code === "Digit0")) {
      e.preventDefault();
      if (e.code === "Digit1") fitAll(); else if (e.code === "Digit2") fitSelection(); else zoomAt(vw / 2, vh / 2, 1);
      return;
    }
    if (bar && onBtn && (k === "ArrowLeft" || k === "ArrowRight")) {            // along a toolbar
      var stops = Array.prototype.filter.call(bar.querySelectorAll("button:not(:disabled)"), function (b) { return b.getClientRects().length; });
      e.preventDefault();
      stops[(stops.indexOf(t.closest("button")) + (k === "ArrowRight" ? 1 : stops.length - 1)) % stops.length].focus();
      return;
    }
    if (k.indexOf("Arrow") === 0 && !onBtn) {
      var dx = k === "ArrowLeft" ? -1 : k === "ArrowRight" ? 1 : 0, dy = k === "ArrowUp" ? -1 : k === "ArrowDown" ? 1 : 0, st = e.shiftKey ? 10 : 1;
      e.preventDefault();
      if (sel.length && canEdit()) nudge(dx * st, dy * st); else setCam(cam.x - dx * 60, cam.y - dy * 60, cam.z);
      return;
    }
    if (k === "PageUp" || k === "PageDown") {
      var beside = pages[pagePlace(curPage) + (k === "PageUp" ? -1 : 1)];
      e.preventDefault();
      if (beside) showPage(beside.id);
      return;
    }
    if (ro) return;
    if (k === "ContextMenu" || (k === "F10" && e.shiftKey)) { e.preventDefault(); menuByKey(); return; }
    if (k === " " && !onBtn) { e.preventDefault(); if (!spaceDown) { spaceDown = true; view.classList.add("bd-grab"); } return; }
    if (onBtn && (k === "Enter" || k === " ")) return;
    if (k === "Escape") {
      if (popEl) escPop();
      else if (g) cancelGesture();
      else if (interact) setInteract(null);
      else if (tool !== "select") setTool("select");
      else if (bar) view.focus({ preventScroll: true });
      else if (sel.length) { setSel([]); announce(); }
      return;
    }
    if ((k === "Delete" || k === "Backspace") && !onBtn) { e.preventDefault(); deleteSel(); return; }
    if (k === "Tab" && t === view) { if (cycle(e.shiftKey ? -1 : 1)) e.preventDefault(); return; }
    if (k === "Enter" && !onBtn && PLACING[tool]) { e.preventDefault(); placeByKey(); return; }
    if (k === "Enter" && t === view && sel.length === 1) { e.preventDefault(); openItem(byId[sel[0]], null); return; }
    if (k === "]") { orderSel("front"); return; }
    if (k === "[") { orderSel("back"); return; }
    if (k.length === 1) {
      var key = altGr ? null : e.shiftKey ? (lk === "t" ? ["shape", "table"] : null) : TOOLKEY[lk];
      if (key) { e.preventDefault(); setTool(key[0], key[1]); return; }
      if (t === view && typeOnItem(k)) e.preventDefault();
    }
  });
  /** A character typed with one item selected starts its words. */
  function typeOnItem(character) {
    var one = sel.length === 1 && byId[sel[0]];
    if (!one || !TEXTY[one.type] || one.locked || !canEdit()) return false;
    startEdit(one.id, { ch: character });
    return true;
  }
  // "Single-key shortcuts" off: no letter is a tool's, so each one types (the bridge says it, the key itself does not come).
  view.addEventListener("hermes-typed", function (e) { if (!C.thumb && !mode && e.target === view && typeOnItem(e.detail)) e.preventDefault(); });
  document.addEventListener("keyup", function (e) { if (e.key === " ") { spaceDown = false; view.classList.remove("bd-grab"); } });
  window.addEventListener("blur", function () { spaceDown = false; view.classList.remove("bd-grab"); });

  // The theme changing: everything follows through the variables, except drawings (pictures with the ink written in).
  function themeChanged() { items.forEach(function (it) { if (it.type === "drawing") nd(it.id).dirty = true; }); cullSoon(); }
  if (kit.hostTheme) kit.hostTheme(themeChanged);
  if (window.MutationObserver && !C.thumb) new MutationObserver(themeChanged).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  if (window.matchMedia) { try { matchMedia("(prefers-color-scheme: dark)").addEventListener("change", themeChanged); } catch (e) {} }

  // ------------------------------------------------------------------ start
  allItems = normItems(B0.items); pages = pagesIn(B0); curPage = pages[0].id;
  index(); reroute();
  if (ro) root.classList.add("bd-ro");
  if (live) {                                            // no bridge, a thumbnail: the board alone, no chrome
    root.append(banner, pill, modeEl, finder.el);
    TOOLS.forEach(function (x) {
      if (!x) { toolsEl.appendChild(sep()); return; }
      var b = h("button", { type: "button", "class": "kit-btn bd-tb", title: x[1] + (x[2] ? " (" + x[2] + ")" : ""), "aria-label": x[1], "aria-pressed": "false", html: kit.icon(x[3]) });
      b.addEventListener("click", function () { setTool(x[0]); });
      toolBtn[x[0]] = b;
      toolsEl.appendChild(b);
      if (x[0] !== "shape") return;
      var others = h("button", { type: "button", "class": "kit-btn bd-tb bd-chev", title: T.shapes, "aria-label": T.shapes, "aria-haspopup": "dialog", html: CARET });
      others.addEventListener("click", function () { shapePop(others, prefs.shape, G.KINDS.concat(MORE_SHAPES), function (k) { setTool("shape", k); }); });
      toolsEl.appendChild(others);
    });
    if (canAsk) {
      toolsEl.append(sep(), h("button", { type: "button", "class": "kit-btn bd-tb bd-asktb", title: T.ask + " (Ctrl+K)", "aria-label": T.ask, html: kit.icon("sparkle") + "<span>" + kit.esc(T.ask) + "</span>",
        onclick: openAsk }));
    }
    var comments = kit.commentControl();
    commentsEl.appendChild(timerBtn);
    if (comments) commentsEl.appendChild(comments);
    // the bars come before the canvas in the Tab order
    [topEl, commentsEl, trayEl, toolsEl].forEach(function (el) { root.insertBefore(el, view); });
    toolSync();
    finder.el.appendChild(elsewhereEl);
    declareChrome();
    hm.on("goto", function (d) { if (d && d.part) goTo(String(d.part)); });
  }
  if (!live && !C.thumb && pages.length > 1) root.insertBefore(topEl, view);   // view only: its pages can be turned
  drawPages();
  var booted = false, asking = false;
  function boot() {
    measureView();
    if (booted || asking || vw < 2 || vh < 2) return;
    booted = true;
    openCam();
    drawCtx();
    kit.ready();
  }
  // The page this viewer had open last comes first (the frame has no localStorage in Hermes): only a board of several pages waits for the host to tell it.
  if (live && pages.length > 1 && hm.storage) {
    asking = true;
    hm.storage.get("page").then(function (id) {
      if (booted) showPage(id); else if (pageById(id)) { curPage = id; index(); reroute(); drawPages(); }
    }).catch(function () {}).then(function () { asking = false; boot(); });
  } else boot();
  if (window.ResizeObserver) {
    new ResizeObserver(function () {
      if (!booted) return boot();
      measureView();
      if (ro && !preview) fitAll(true); else { cullSoon(); }
    }).observe(view);
  } else window.addEventListener("resize", function () { measureView(); cullSoon(); });
  if (!booted) setTimeout(function () { if (!booted) { vw = vw < 2 ? 800 : vw; vh = vh < 2 ? 600 : vh; booted = true; fitAll(true); kit.ready(); } }, 300);
  setHermes(!!B0.hermes_active, B0.hermes_left, B0.hermes_ago);
  if (live) {
    hm.on("board", function () { pull(); });
    setInterval(function () { if (!document.hidden && !busy()) pull(); }, 4000);
    // Hermes asks for it (its Reload, its window going) or the window itself goes. By pagehide a reloading window no
    // longer passes the page's messages on: beforeunload comes before that. It never asks to stay: in Hermes Desktop
    // that could keep the whole window from closing without a word.
    hm.on("finish", function () { settleTyping(); flush(); });
    window.addEventListener("beforeunload", function () { settleTyping(); flush(); });
    // Going away: what waits is posted in this handler itself (a frame being removed runs no promise callback
    // after it, so flush's chain would never send it).
    window.addEventListener("pagehide", function () {
      settleTyping();
      Object.keys(stateTimers).forEach(sendState);
      clearTimeout(flushTimer); flushTimer = null;
      if (sending && stuck && sending.ops.length) post(sending).catch(function () {});
      while (pend.length) post({ cid: PAGE + "-" + (++batches), ops: pend.splice(0, BATCH_OPS) }).catch(function () {});
    });
    if (hm.unsent) hm.unsent(unsent);
    if (hm.storage) hm.storage.get("timer").then(function (kept) {
      if (!kept || timer.ends || !(kept.left > 0 && kept.set > 0)) return;
      timer = { set: kept.set, left: kept.left, ends: kept.ends > Date.now() ? kept.ends : 0 };
      if (kept.ends && !timer.ends) timer.left = timer.set;  // it ran out while the board was closed
      runClock();
    }).catch(function () {});
    if (hm.storage) hm.storage.get("drafts").then(function (kept) { if (kept) { drafts = kept; keptDrafts = JSON.stringify(kept); showLost(kept.lost || []); }
      // opened before this came: the words go in, unless others are typed already
      if (finder.isOpen() && !Array.prototype.some.call(finder.el.querySelectorAll("input"), function (field) { return field.value; })) fillFind();
    }).catch(function () {});
    pull();   // (also how a viewer that keeps no edits shows itself)
    document.addEventListener("visibilitychange", function () { if (document.hidden) { nudgeEnd(); flush(); } });
  }
})();
