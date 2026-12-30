/* hermes-artifacts Doc runtime: a live doc the user and Hermes edit together.
 *
 * The doc is tabs of blocks (each a piece of Markdown with a stable id) kept on the Hermes server. Each
 * block is edited in place as formatted text (editor.js writes it back as Markdown); Hermes edits blocks
 * too (ha_live_edit) and its changes appear here at once. A selection offers formatting, "Edit with
 * Hermes" and "Comment"; "/" and "+" insert blocks and chips; Suggesting mode proposes changes instead of
 * making them. Exports: exports.js.
 */
(function () {
  "use strict";
  window.__hermesDefer = true; // the host's "ready" comes from kit.ready(), after the first real render
  // The UI's words in the app's language (hu over en, key by key); messages to Hermes are always English.
  function pickLang(t, l) { var o = {}, k; for (k in t.en) o[k] = t.en[k]; for (k in t[l] || {}) o[k] = t[l][k]; return o; }
  var kit = window.kit, h = kit.h, C = kit.content, md = window.md, hm = window.hermes, E = window.docEdit, WG = window.docWidgets;
  var L = /^hu\b/i.test(kit.content.lang || navigator.language || "") ? "hu" : "en";
  var T = pickLang({
    en: { align: "Align", altAsk: "What does the picture show? Read out to those who can't see it.", calloutKind: "Kind of callout", comments: "Comments",
      more: "More", fontStyles: "Font styles", versionsOf: "Versions of {tab}", histNow: "Now", histCurrent: "Current", onPage: "Show outline on page", outline: "Headings of this tab",
      setLang: "Set language", moveBlock: "Move the block up or down",
      hist: "Version history", byYou: "You", byH: "Hermes", byRestore: "restored",
      restoreThis: "Restore this state", restored: "Restored", cancel: "Cancel",
      pastViewing: "Viewing {when}", pastBack: "Back to editing", pastRestore: "Restore",
      callout: "Callout",
      undo: "Undo", redo: "Redo", lineBreak: "Line break", indentKeys: "Indent or outdent a list item, next or previous table cell",
      tableMenu: "Table cell menu", finishSource: "Done editing a source or chart data", leaveBlock: "Leave the block",
      codeLang: "Code language", plainText: "Plain text", copyCode: "Copy code", copied: "Copied", copyFailed: "Couldn't copy",
      exp: "Export", docx: "Word (.docx)", pdf: "PDF", mdf: "Markdown (.md)", html: "Web page (HTML)", txt: "Plain text (.txt)", exportWhich: "Export all tabs or only this one?", allTabs: "All tabs", thisTab: "This tab",
      lostSuggestions: "Open suggestions are not in the file.", lostPictures: "Pictures the doc could not load went in as links or words.", lostPdf: "The PDF's pages are pictures: its text can't be selected, its links don't open.",
      lostMarks: "Colours, sizes and alignment stand as {.marks}, which few Markdown readers show.", lostInText: "Plain text has no pictures: their descriptions stand in their place.", pictureFailed: "A page could not be drawn", toSlides: "Slides from this doc", toDesign: "Design from this doc",
      building: "Building…", noLib: "The export library didn't load (open the doc in Hermes Desktop)", empty: "Type / for blocks, or @Hermes and a request.",
      offline: "Not saved: open the doc in Hermes Desktop", noHost: "Not connected to Hermes: changes won't be saved.", conflict: "Hermes changed this block meanwhile: it shows Hermes' text, yours is kept as a suggestion on it",
      keptGone: "Hermes removed this block meanwhile: your text is kept as a new block",
      copyWords: "Copy my text", retrying: "Not saved yet: your text stays here and is sent again",
      asking: "Hermes is writing…", comment: "Comment",
      newTab: "New tab", tabName: "Tab name", delTab: "Delete tab", dupTab: "Duplicate tab", copyOf: "{x} (copy)", tabUp: "Move tab up", tabDown: "Move tab down", rename: "Rename tab", tabs: "Tabs", ok: "OK",
      byHermes: "Hermes edited this", sent: "Sent to Hermes", drafted: "Put in the chat box: press Enter there", untitled: "Untitled",
      hermesHere: "Hermes", dropSection: "Leave this section out",
      editing: "Editing", editingHint: "Change the text directly", suggesting: "Suggesting", suggestingHint: "Your edits become suggestions",
      headings: "Headings", textFont: "Text", serif: "Serif", sans: "Sans", width: "Full width",
      bold: "Bold", italic: "Italic", underline: "Underline", strike: "Strikethrough", code: "Code", link: "Link", linkPh: "Paste a link, or search headings and tabs", linkBad: "That is not a web or e-mail address", linkGone: "This place is gone", linkOpen: "Open link", linkCopy: "Copy link", linkEdit: "Edit link", linkRemove: "Remove link",
      clear: "No colour", textColor: "Text colour", highlight: "Highlight",
      insert: "Insert", text: "Text", h1: "Heading 1", h2: "Heading 2", h3: "Heading 3", bullets: "Bulleted list", numbers: "Numbered list",
      checklist: "Checklist", checklistItem: "Checklist item", quote: "Quote", codeBlock: "Code block", divider: "Divider", table: "Table", date: "Date", dropdown: "Dropdown",
      mention: "Mention", formula: "Formula", chart: "Chart", image: "Image", video: "Video", imageOrVideo: "Image or video", mediaBig: "Pictures and videos up to 8 MB", lostVideos: "A video stands as its name in the file.",
      lineSpacing: "Line spacing", single: "Single", double: "Double", justify: "Justify", moreMarks: "More formatting", emoji: "Emoji", slashHint: "Type / in the document for more",
      mentionAsk: "Who? (a name)", dropdownAsk: "Dropdown name (e.g. Status)", optionsAsk: "Options, comma-separated", editOptions: "Edit options…",
      rowAbove: "Insert row above", rowBelow: "Insert row below", colLeft: "Insert column left", colRight: "Insert column right",
      delRow: "Delete row", delCol: "Delete column", alignL: "Align left", alignC: "Align centre", alignR: "Align right",
      addRow: "Add a row", addCol: "Add a column", source: "Source", done: "Done",
      editData: "Edit", chartTitle: "Title", chartType: "Type", cBar: "Bars", cLine: "Line", cArea: "Area", chartUnit: "Unit", chartHighlight: "Highlight",
      chartSource: "Source line", addSeries: "Add a series", seriesN: "Series",
      rowMenu: "Row", colMenu: "Column", sortAsc: "Sort column ascending", sortDesc: "Sort column descending",
      move: "Move", copy: "Copy", fill: "Fill colour", distribute: "Distribute columns", delRows: "Delete {n} rows", delCols: "Delete {n} columns", moveRowUp: "Move row up", moveRowDown: "Move row down", moveColLeft: "Move column left", moveColRight: "Move column right",
      colWidth: "Set column width", wNarrow: "Narrow", wMedium: "Medium", wWide: "Wide", wExtra: "Extra wide", wFit: "Fit to content", wFitAll: "Equal, across the page", askBlock: "Ask Hermes about this",
      askGroup: "Ask Hermes", people: "People", dates: "Dates", today: "Today's date", tomorrow: "Tomorrow's date", newMention: "Someone else…", textStyle: "Text style", listStyle: "List",
      delTable: "Delete table", blockMenu: "Drag to move, click for options", del: "Delete",
      typeHint: "Type, or press / for commands",
      viewing: "Viewing", viewingHint: "Hide suggestions and comments", rail: "Tabs and outline", tabMenu: "Tab menu",
      system: "Design system", systemOff: "Follow no design system", none: "None", lookChange: "Change",
      altText: "Description", picWidth: "Width", caption: "Caption", captionAsk: "Words under the picture", captionNone: "No caption",
      toggle: "Toggle list", toggleOpen: "Open or close", toggleTitle: "Toggle", toggleEmpty: "Empty toggle. Click to add something.", fold: "Fold the section", unfold: "Show the section", foldKeys: "Fold a heading's section, open or close a toggle",
      monthBefore: "Previous month", monthAfter: "Next month", yesterday: "Yesterday's date", dropdowns: "Dropdowns", controls: "Controls", keepText: "Keep “{x}” as text",
      addOption: "Add option", optionAsk: "New option", delBlocks: "Delete {n} blocks", blockKeys: "Block menu", pickKeys: "Select whole blocks",
      noSuggest: "This can't be suggested. Switch to Editing to change it.", sugStale: "The text changed since this was suggested: it no longer fits", sMoveTop: "Move to the top", sMoveAfter: "Move below “{x}”",
      deleted: "Block deleted", tabDeleted: "Tab deleted", undoChanged: "Changed by someone else since: not undone",
      conflictWindow: "This text was changed in another window meanwhile: your version is kept as a suggestion", tooMuch: "Not saved yet. Too much text to keep if you leave now: stay until it is saved, or copy it",
      callouts: { note: "Note", tip: "Tip", warning: "Warning", caution: "Caution" },
      wordN: "words in this tab", word1: "word in this tab", charN: "characters", char1: "character",
      zoom: "Zoom", zoomIn: "Zoom in", zoomOut: "Zoom out", zoom100: "Actual size (100%)", zoomFit: "Fit to width",
      find: "Find", findReplace: "Find and replace", close: "Close", findHere: "This tab", findEverywhere: "All tabs", findKept: "In a chip, a chart, a suggestion or a part you can't type in: left as it is", findLeft: "{n} can't be replaced",
      importFile: "Import Markdown or text…", importAsk: "This doc already has content. Replace it with the file, or insert the file at the cursor?",
      importReplace: "Replace", importInsert: "Insert", importBig: "Too long to put in at once (1,000,000 characters at most)", importEmpty: "The file is empty",
      toc: "Table of contents", footnote: "Footnote", footnoteKeys: "Footnote; at one, to its other end", sup: "Superscript", sub: "Subscript", size: "Size", sizeOwn: "As the text", clearMarks: "Clear formatting", toolbarKeys: "To the toolbar", tabKeys: "Next or previous tab",
      accept: "Accept", reject: "Reject", sReplace: "Change", suggestion: "Suggestion", sInsert: "Addition", sDelete: "Deletion", replies: "replies", reply1: "reply",
      wLabels: { latex: "Formula", math: "Formula", tex: "Formula", csv: "CSV", chart: "Chart", svg: "Drawing", toc: "Contents", tocEmpty: "Add headings: they are listed here" },
      colors: { gray: "Gray", red: "Red", orange: "Orange", yellow: "Yellow", green: "Green", teal: "Teal", blue: "Blue", purple: "Purple", pink: "Pink" } },
    hu: { align: "Igazítás", altAsk: "Mi látható a képen? Ezt hallja, aki nem látja.", calloutKind: "A doboz fajtája", comments: "Megjegyzések",
      more: "Továbbiak", fontStyles: "Betűstílusok", versionsOf: "{tab} verziói", histNow: "Most", histCurrent: "Jelenlegi", onPage: "Vázlat az oldalon", outline: "A fül címsorai",
      setLang: "Nyelv beállítása", moveBlock: "A blokk mozgatása fel vagy le",
      hist: "Verzióelőzmények", byYou: "Te", byH: "Hermes", byRestore: "visszaállítva",
      restoreThis: "Visszaállítás erre", restored: "Visszaállítva", cancel: "Mégse",
      pastViewing: "Megtekintés: {when}", pastBack: "Vissza a szerkesztéshez", pastRestore: "Visszaállítás",
      callout: "Kiemelt doboz",
      undo: "Visszavonás", redo: "Újra", lineBreak: "Sortörés", indentKeys: "Listaelem behúzása vagy kiemelése, következő vagy előző táblázatcella",
      tableMenu: "Táblázatcella menüje", finishSource: "Forrás vagy grafikonadatok szerkesztésének befejezése", leaveBlock: "Kilépés a blokkból",
      codeLang: "Kód nyelve", plainText: "Egyszerű szöveg", copyCode: "Kód másolása", copied: "Másolva", copyFailed: "Nem sikerült másolni",
      exp: "Exportálás", docx: "Word (.docx)", pdf: "PDF", mdf: "Markdown (.md)", html: "Weboldal (HTML)", txt: "Egyszerű szöveg (.txt)", exportWhich: "Az összes fület exportálod, vagy csak ezt?", allTabs: "Összes fül", thisTab: "Ez a fül",
      lostSuggestions: "A nyitott javaslatok nincsenek a fájlban.", lostPictures: "A be nem töltött képek helyén hivatkozás vagy szöveg áll.", lostPdf: "A PDF oldalai képek: a szövegük nem jelölhető ki, a hivatkozások nem nyílnak meg.",
      lostMarks: "A színek, méretek és igazítások {.jelölésként} szerepelnek, ezt kevés Markdown-olvasó mutatja.", lostInText: "Az egyszerű szövegben nincsenek képek: a leírásuk áll a helyükön.", pictureFailed: "Egy oldalt nem sikerült megrajzolni", toSlides: "Slides készítése a doksiból", toDesign: "Design készítése a doksiból",
      building: "Készül…", noLib: "Az export könyvtár nem töltődött be (nyisd meg a Hermes Desktopban)", empty: "Írj / jelet a blokkokhoz, vagy @Hermes és a kérésed.",
      offline: "Nincs mentve: nyisd meg a Hermes Desktopban", noHost: "Nincs kapcsolat a Hermesszel: a módosítások nem mentődnek.", conflict: "Ezt a blokkot közben a Hermes módosította: az ő szövege látszik, a tiéd javaslatként megmaradt rajta",
      keptGone: "Ezt a blokkot közben a Hermes törölte: a szövegedet új blokként megtartottuk",
      copyWords: "Szövegem másolása", retrying: "Még nincs mentve: a szöveged itt marad, és újra elküldjük",
      asking: "A Hermes ír…", comment: "Megjegyzés",
      newTab: "Új fül", tabName: "Fül neve", delTab: "Fül törlése", dupTab: "Fül kettőzése", copyOf: "{x} (másolat)", tabUp: "Fül feljebb", tabDown: "Fül lejjebb", rename: "Fül átnevezése", tabs: "Fülek", ok: "OK",
      byHermes: "A Hermes módosította", sent: "Elküldve a Hermesnek", drafted: "Beírva a chat mezőbe: nyomj ott Entert", untitled: "Névtelen",
      hermesHere: "Hermes", dropSection: "Ez a rész ne legyen benne",
      editing: "Szerkesztés", editingHint: "Közvetlenül módosítod a szöveget", suggesting: "Javaslat", suggestingHint: "A módosításaid javaslatok lesznek",
      headings: "Címsorok", textFont: "Szöveg", serif: "Talpas", sans: "Talpatlan", width: "Teljes szélesség",
      bold: "Félkövér", italic: "Dőlt", underline: "Aláhúzott", strike: "Áthúzott", code: "Kód", link: "Hivatkozás", linkPh: "Illessz be egy linket, vagy keress címsort, fület", linkBad: "Ez nem webcím vagy e-mail-cím", linkGone: "Ez a hely már nincs meg", linkOpen: "Hivatkozás megnyitása", linkCopy: "Hivatkozás másolása", linkEdit: "Hivatkozás szerkesztése", linkRemove: "Hivatkozás eltávolítása",
      clear: "Nincs szín", textColor: "Szövegszín", highlight: "Kiemelés",
      insert: "Beszúrás", text: "Szöveg", h1: "Címsor 1", h2: "Címsor 2", h3: "Címsor 3", bullets: "Felsorolás", numbers: "Számozott lista",
      checklist: "Teendőlista", checklistItem: "Teendő", quote: "Idézet", codeBlock: "Kódblokk", divider: "Elválasztó", table: "Táblázat", date: "Dátum", dropdown: "Legördülő",
      mention: "Említés", formula: "Képlet", chart: "Grafikon", image: "Kép", video: "Videó", imageOrVideo: "Kép vagy videó", mediaBig: "Legfeljebb 8 MB-os kép vagy videó", lostVideos: "A videó helyén a neve áll a fájlban.",
      lineSpacing: "Sorköz", single: "Szimpla", double: "Dupla", justify: "Sorkizárt", moreMarks: "További formázás", emoji: "Emoji", slashHint: "Írj / jelet a doksiban a többihez",
      mentionAsk: "Kit? (név)", dropdownAsk: "A legördülő neve (pl. Státusz)", optionsAsk: "Opciók vesszővel elválasztva", editOptions: "Opciók szerkesztése…",
      rowAbove: "Sor beszúrása fölé", rowBelow: "Sor beszúrása alá", colLeft: "Oszlop beszúrása balra", colRight: "Oszlop beszúrása jobbra",
      delRow: "Sor törlése", delCol: "Oszlop törlése", alignL: "Balra igazítás", alignC: "Középre igazítás", alignR: "Jobbra igazítás",
      addRow: "Új sor", addCol: "Új oszlop", source: "Forrás", done: "Kész",
      editData: "Szerkesztés", chartTitle: "Cím", chartType: "Típus", cBar: "Oszlop", cLine: "Vonal", cArea: "Terület", chartUnit: "Mértékegység", chartHighlight: "Kiemelés",
      chartSource: "Forrás sor", addSeries: "Új sorozat", seriesN: "Sorozat",
      rowMenu: "Sor", colMenu: "Oszlop", sortAsc: "Oszlop rendezése növekvőbe", sortDesc: "Oszlop rendezése csökkenőbe",
      move: "Mozgatás", copy: "Másolás", fill: "Kitöltőszín", distribute: "Oszlopok elosztása", delRows: "{n} sor törlése", delCols: "{n} oszlop törlése", moveRowUp: "Sor feljebb", moveRowDown: "Sor lejjebb", moveColLeft: "Oszlop balra", moveColRight: "Oszlop jobbra",
      colWidth: "Oszlopszélesség", wNarrow: "Keskeny", wMedium: "Közepes", wWide: "Széles", wExtra: "Extra széles", wFit: "Tartalomhoz igazítva", wFitAll: "Egyenlő, a lap szélességén", askBlock: "Kérdezd a Hermest erről",
      askGroup: "Kérdezd a Hermest", people: "Személyek", dates: "Dátumok", today: "Mai dátum", tomorrow: "Holnapi dátum", newMention: "Valaki más…", textStyle: "Szövegstílus", listStyle: "Lista",
      delTable: "Táblázat törlése", blockMenu: "Húzd a mozgatáshoz, kattints a lehetőségekért", del: "Törlés",
      typeHint: "Írj, vagy nyomd meg a / jelet a parancsokhoz",
      viewing: "Megtekintés", viewingHint: "A javaslatok és a megjegyzések rejtve", rail: "Fülek és vázlat", tabMenu: "Fül menüje",
      system: "Dizájnrendszer", systemOff: "Ne kövessen dizájnrendszert", none: "Nincs", lookChange: "Módosítás",
      altText: "Leírás", picWidth: "Szélesség", caption: "Képaláírás", captionAsk: "A kép alatti szöveg", captionNone: "Nincs képaláírás",
      toggle: "Lenyitható lista", toggleOpen: "Kinyitás vagy becsukás", toggleTitle: "Lenyitható", toggleEmpty: "Üres. Kattints, és írj bele.", fold: "Szakasz összecsukása", unfold: "Szakasz megjelenítése", foldKeys: "Címsor szakaszának összecsukása, lenyitható lista nyitása",
      monthBefore: "Előző hónap", monthAfter: "Következő hónap", yesterday: "Tegnapi dátum", dropdowns: "Legördülők", controls: "Vezérlők", keepText: "„{x}” maradjon szöveg",
      addOption: "Új opció", optionAsk: "Új opció", delBlocks: "{n} blokk törlése", blockKeys: "Blokk menüje", pickKeys: "Egész blokkok kijelölése",
      noSuggest: "Ez nem javasolható. Válts Szerkesztésre a módosításához.", sugStale: "A szöveg azóta megváltozott: a javaslat már nem illik rá", sMoveTop: "Mozgatás a tetejére", sMoveAfter: "Mozgatás ez alá: „{x}”",
      deleted: "Blokk törölve", tabDeleted: "Fül törölve", undoChanged: "Azóta más módosította: nem vontam vissza",
      conflictWindow: "Ezt a szöveget közben egy másik ablakban módosították: a te változatod javaslatként megmaradt", tooMuch: "Még nincs mentve. Túl sok a szöveg ahhoz, hogy kilépés után megmaradjon: várd meg a mentést, vagy másold ki",
      callouts: { note: "Megjegyzés", tip: "Tipp", warning: "Figyelmeztetés", caution: "Vigyázat" },
      wordN: "szó ezen a fülön", word1: "szó ezen a fülön", charN: "karakter", char1: "karakter",
      zoom: "Nagyítás", zoomIn: "Nagyobb", zoomOut: "Kisebb", zoom100: "Eredeti méret (100%)", zoomFit: "Szélességhez igazítás",
      find: "Keresés", findReplace: "Keresés és csere", close: "Bezárás", findHere: "Ez a fül", findEverywhere: "Minden fül", findKept: "Címkében, grafikonban, javaslatban vagy nem szerkeszthető részben van: marad, ahogy volt", findLeft: "{n} nem cserélhető",
      importFile: "Markdown vagy szöveg importálása…", importAsk: "A doksiban már van tartalom. Lecseréled a fájlra, vagy a kurzorhoz szúrod be?",
      importReplace: "Csere", importInsert: "Beszúrás", importBig: "Egyszerre ennyi szöveg nem illeszthető be (legfeljebb 1 000 000 karakter)", importEmpty: "A fájl üres",
      toc: "Tartalomjegyzék", footnote: "Lábjegyzet", footnoteKeys: "Lábjegyzet; meglévőnél ugrás a párjához", sup: "Felső index", sub: "Alsó index", size: "Méret", sizeOwn: "Mint a szöveg", clearMarks: "Formázás törlése", toolbarKeys: "Az eszköztárra", tabKeys: "Következő vagy előző fül",
      accept: "Elfogadás", reject: "Elutasítás", sReplace: "Módosítás", suggestion: "Javaslat", sInsert: "Hozzáadás", sDelete: "Törlés", replies: "válasz", reply1: "válasz",
      wLabels: { latex: "Képlet", math: "Képlet", tex: "Képlet", csv: "CSV", chart: "Grafikon", svg: "Rajz", toc: "Tartalom", tocEmpty: "Adj hozzá címsorokat: itt jelennek meg" },
      colors: { gray: "Szürke", red: "Piros", orange: "Narancs", yellow: "Sárga", green: "Zöld", teal: "Türkiz", blue: "Kék", purple: "Lila", pink: "Rózsaszín" } }
  }, L);
  var WORDS = Object.assign({}, window.kitCard.words.en, window.kitCard.words[L]);
  kit.degraded(T.noHost); // no host: said once; the page still shows what it has

  var bar = document.getElementById("doc-bar"), footEl = document.getElementById("doc-foot"), panelEl = document.getElementById("doc-panel"), page = document.getElementById("doc-page"), toc = document.getElementById("doc-toc");
  var view = document.getElementById("doc-view");
  bar.className = "kit-bar doc-bar";
  var live = !!(hm && hm.doc) && !C.thumb;
  if (live) document.documentElement.classList.add("doc-live"); // room for the block handles

  // ------------------------------------------------------------------ the doc
  var tabs, cur = 0;
  if (C.doc && C.doc.tabs && C.doc.tabs.length) tabs = C.doc.tabs;
  else tabs = [{ id: "local", title: C.title || "Doc", rev: 0, blocks: [{ id: "local-0", md: kit.fileText("doc.md") || "" }] }];
  var selects = (C.doc && C.doc.selects) || {}, settings = (C.doc && C.doc.settings) || {}, suggestions = (C.doc && C.doc.suggestions) || [];
  var MODE_KEY = "hermes-doc-mode:" + (C.id || "");
  var mode = "edit";
  try { if (live && localStorage.getItem(MODE_KEY) === "suggest") mode = "suggest"; } catch (e) {}
  function tab() { return tabs[cur]; }
  // A section Hermes is still to write: `<!-- pending: what comes here -->`, shown in place, never exported.
  function pendingOf(s) { var m = /^<!--\s*pending:\s*([\s\S]*?)\s*-->$/.exec(String(s || "").trim()); return m ? m[1] : null; }
  kit.hermesWork.seen(!!(C.doc && C.doc.hermes_active), C.doc && C.doc.hermes_left, C.doc && C.doc.hermes_ago);
  var hermesActive = kit.hermesWork.on(); // Hermes is at work in this doc (a run in flight that changed it)
  function tabMd(t) { return t.blocks.filter(function (b) { return pendingOf(b.md) === null; }).map(function (b) { return b.md; }).join("\n\n") + "\n"; }
  function fullText() {
    return tabs.length === 1 ? tabMd(tabs[0]) : tabs.map(function (t) { return "# " + t.title + "\n\n" + tabMd(t); }).join("\n\n");
  }

  // Pictures put in the doc live beside it (`doc:<name>`), fetched once and kept.
  var docFiles = {}, fetching = {};
  function imgSrc(p) {
    if (/^data:image\//.test(p)) return p;
    var m = /^doc:([0-9a-f]{20}\.\w+)$/.exec(p || "");
    if (!m) return kit.fileUrl(p) || "";
    if (!docFiles[m[1]] && live && !fetching[m[1]]) {
      fetching[m[1]] = hm.doc.file(m[1]).then(function (r) {
        docFiles[m[1]] = r.url;
        page.querySelectorAll('[data-src="' + p + '"]').forEach(function (i) { i.src = r.url; });
      }).catch(function () { delete fetching[m[1]]; });
    }
    return docFiles[m[1]] || "";
  }
  /** The picture's address once it is here; "": there is none. */
  async function imgUrl(p) { return imgSrc(p) || (await fetching[String(p).slice(4)], imgSrc(p)); }
  function fmtDate(v) { return kit.date(v) || v; }
  var chips = window.docChips({ T: T, h: h, kit: kit, lang: L, locale: kit.locale() });
  var optionsRead = null; // name -> its options, read once for all the chips drawn in one go
  function optionsOf(name) {
    if (!optionsRead) { optionsRead = {}; queueMicrotask(function () { optionsRead = null; }); }
    return optionsRead[name] || (optionsRead[name] = readOptions(name));
  }
  function readOptions(name) {
    var list = (selects[name] || []).slice();
    tabs.forEach(function (t) { t.blocks.forEach(function (b) {
      var re = /\{\{select:([^{}=\n]+)=([^{}\n]*)\}\}/g, m;
      while ((m = re.exec(b.md))) if (m[1].trim() === name && m[2].trim() && list.indexOf(m[2].trim()) < 0) list.push(m[2].trim());
    }); });
    return list;
  }
  function chipHtml(n) {
    var src = n.kind === "date" ? "{{date:" + n.v + "}}" : n.kind === "mention" ? "{{@" + n.v + "}}" : "{{select:" + n.name + "=" + n.v + "}}";
    var a = ' contenteditable="false" data-md="' + kit.esc(src) + '"';
    if (n.kind === "date") return '<span class="chip chip-date"' + a + ">" + kit.icon("calendar") + kit.esc(fmtDate(n.v)) + "</span>";
    if (n.kind === "mention") return '<span class="chip chip-mention"' + a + ">@" + kit.esc(n.v) + "</span>";
    var col = chips.colorOf(optionsOf(n.name), n.v);
    return '<span class="chip chip-select c-' + col + '"' + a + ' data-select="' + kit.esc(n.name) + '">' + kit.esc(n.v || n.name) + '<i aria-hidden="true">▾</i></span>';
  }
  function widgetHtml(lang, v) {
    return WG.html(lang, v, { vendor: live && hm.vendor ? hm.vendor : null, redraw: redrawWidgets, labels: T.wLabels, sourceLabel: T.source, editLabel: live ? T.editData : null,
      headings: /^toc$/i.test(lang) ? md.headings(md.parse(tabMd(tab()))) : null }); // a table of contents lists this tab's headings
  }
  function isToc(s) { return /^(`{3,}|~{3,})\s*toc\s*\n/i.test(String(s || "").trim() + "\n"); }
  /** A table of contents' link: to the heading in the same place in the page (ids repeat across blocks drawn one by one). */
  function goToHeading(link) {
    var i = Array.prototype.indexOf.call(link.closest(".w-toc").querySelectorAll("a"), link);
    var heading = page.querySelectorAll(".doc-blk[data-block] > h1, .doc-blk[data-block] > h2, .doc-blk[data-block] > h3")[i];
    if (heading) showHeading(heading);
  }
  function redrawWidgets() {
    tab().blocks.forEach(function (b) { if (isWidget(b.md)) { var el = blockEl(b.id); if (el) drawBlock(b, el); } });
  }
  var R = { chip: chipHtml, widget: widgetHtml, live: live, date: fmtDate };
  function renderMd(x) { return md.html(md.parse(x), imgSrc, R); }
  function fixDom(el) {
    el.querySelectorAll(".toggle").forEach(function (t) {
      var chevron = t.querySelector(":scope > .toggle-chev"), words = t.querySelector(":scope > .toggle-title");
      chevron.innerHTML = kit.icon("caretRight"); chevron.title = T.toggleOpen; chevron.setAttribute("aria-label", T.toggleOpen);
      words.setAttribute("data-ph", T.toggleTitle); t.setAttribute("data-ph", T.toggleEmpty);
    });
    fillCells(el);
  }
  /** A fill around all of a cell's words is the cell's own. */
  function fillCells(root) {
    root.querySelectorAll("td, th").forEach(function (c) {
      var only = c.children.length === 1 && c.firstElementChild.tagName === "SPAN" && c.textContent === c.firstElementChild.textContent ? c.firstElementChild : null;
      var m = only && /\bmd-(bg-[a-z]+)\b/.exec(only.className);
      if (m) { c.classList.add("md-" + m[1]); only.classList.remove("md-" + m[1]); if (!only.className.trim()) { while (only.firstChild) c.insertBefore(only.firstChild, only); only.remove(); } }
    });
  }
  function title() {
    var h1 = md.parse(fullText()).find(function (b) { return b.t === "h" && b.level === 1; });
    return (h1 && md.plain(h1.c)) || C.title || "Doc";
  }
  function blockEl(id) { return page.querySelector('.doc-blk[data-block="' + id + '"]'); }
  function indexOf(id) { for (var i = 0; i < tab().blocks.length; i++) if (tab().blocks[i].id === id) return i; return -1; }
  function blockOf(id) { return tab().blocks[indexOf(id)]; }
  function isWidget(s) { var m = /^(`{3,}|~{3,})\s*([\w+#.-]*)/.exec(String(s || "").trim()); return !!(m && WG.kinds[m[2].toLowerCase()]); }
  function isCode(s) { return /^(`{3,}|~{3,})/.test(String(s || "").trim()); }

  // ------------------------------------------------------------------ suggestions (Suggesting mode)
  // Viewing mode shows the doc as it is: no suggestion is drawn on it or after it.
  function sugFor(id) {
    if (mode === "view" || id === drawnAs) return [];
    var list = suggestions.filter(function (s) { return s.block === id && s.kind !== "insert"; });
    var p = pendingSug(id); // the person's proposal still on its way shows as theirs already (a failure keeps it in sight)
    return p ? [p].concat(list.filter(function (s) { return s.by !== "user"; })) : list;
  }
  function pendingSug(id) {
    var box = typeof outbox === "undefined" || !outbox ? [] : outbox;
    for (var i = box.length - 1; i >= 0; i--) {
      var e = box[i], o = e.ops[0];
      if (e.via === "suggest" && e.ops.length === 1 && o.op === "replace" && (realIds[o.block] || o.block) === id)
        return { id: "p-" + e.cid, block: id, kind: "replace", md: o.md, by: "user" };
    }
    return null;
  }
  function sugAfter(id) { return mode === "view" ? [] : suggestions.filter(function (s) { return s.kind === "insert" && (s.block || null) === id && !(ghost && s.key === ghost.key); }); }
  function words(s) { return String(s).split(/(\s+)/).filter(function (x) { return x !== ""; }); }
  /** The longest common run of two lists of words, as its table: [i][j]: how many of a from i and b from j are the same. */
  function commonWords(a, b) {
    var n = a.length, m = b.length, dp = [];
    if (n * m > 160000) return null;
    for (var i = 0; i <= n; i++) dp.push(new Array(m + 1).fill(0));
    for (i = n - 1; i >= 0; i--) for (var j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    return dp;
  }
  function simple(s) { var a = md.parse(s); return a.length === 1 && (a[0].t === "p" || a[0].t === "h"); }
  // Word-level difference of two one-paragraph blocks, as Markdown with the struck and the added words marked
  // (onlyAdded: the struck words left out, as a past state shows what differs in it from now).
  function diffMd(was, now, onlyAdded) {
    var look = lineLook(md.parse(now)[0]), before = lineLook(md.parse(was)[0]);
    if (before.align !== look.align || before.spacing !== look.spacing || window.docBlocks.readPicture(was) || window.docBlocks.readPicture(now)) return null;
    if (look.align || look.spacing) return lineMd(diffMd(lineMd(was, PLAIN_LINE), lineMd(now, PLAIN_LINE), onlyAdded) || "", look) || null;
    var a = words(was), b = words(now), n = a.length, m = b.length, dp = commonWords(a, b), i, j;
    if (!dp) return null;
    var out = [], del = [], ins = [];
    function flush() {
      if (onlyAdded) { if (!del.join("").trim()) out.push(del.join("")); }
      else if (del.join("").trim()) out.push("[" + del.join("") + "]{.sug-del}"); else out.push(del.join(""));
      if (ins.join("").trim()) out.push("[" + ins.join("") + "]{.sug-ins}"); else out.push(ins.join(""));
      del = []; ins = [];
    }
    i = 0; j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && a[i] === b[j]) { flush(); out.push(a[i]); i++; j++; }
      else if (j < m && (i === n || dp[i][j + 1] >= dp[i + 1][j])) ins.push(b[j++]);
      else del.push(a[i++]);
    }
    flush();
    var head = /^#{1,6}\s/.exec(now) || /^#{1,6}\s/.exec(was);
    return out.join("").replace(/^\[#{1,6}\s/, "[").replace(/^(#{1,6}\s)/, "") .replace(/^/, head ? head[0] : "");
  }

  // ------------------------------------------------------------------ drawing
  var focused = null; // {id, el, saved, timer}: the block being typed in
  var drawnAs = null; // the block being drawn as the person has it, its suggestion not marked
  var pendingAsks = {}; // block id -> true while Hermes answers there
  function firstPending() { var b = tab().blocks.find(function (x) { return pendingOf(x.md) !== null; }); return b && b.id; }
  function editable(b) {
    if (!live || mode === "view" || pendingOf(b.md) !== null || pendingAsks[b.id] || sugFor(b.id).length) return false;
    return !isWidget(b.md);
  }
  function blockHtml(b) {
    var s = (b.md || "").trim(), intent = pendingOf(s);
    if (intent !== null) {
      var here = hermesActive && b.id === firstPending();
      return '<p class="doc-pend' + (here ? " is-here" : "") + '" contenteditable="false">' + (here ? '<span class="doc-who">' + kit.esc(T.hermesHere) + "</span>" : "") +
        "<span>" + kit.esc(intent) + "</span>" +
        (live && mode !== "view" ? '<button type="button" class="doc-pend-x" data-drop="' + kit.esc(b.id) + '" title="' + kit.esc(T.dropSection) + '" aria-label="' + kit.esc(T.dropSection) + '">×</button>' : "") + "</p>";
    }
    if (!s) return "<p><br></p>";
    if (pendingAsks[b.id]) {
      return '<p class="doc-ask is-pending"><span class="doc-ask-at">@Hermes</span> ' +
        kit.esc(s.replace(/^@hermes\b\s*/i, "")) + ' <span class="doc-ask-st">' + kit.esc(T.asking) + "</span></p>";
    }
    var sg = sugFor(b.id)[0];
    if (sg && sg.kind === "replace") {
      // Enter in it: what is left of the block, and the paragraphs that follow as new ones
      var cut = sg.md.indexOf("\n\n"), first = cut < 0 ? sg.md : sg.md.slice(0, cut), more = cut < 0 ? "" : '<div class="sug-new">' + renderMd(sg.md.slice(cut)) + "</div>";
      var d = simple(s) && simple(first) ? diffMd(s, first) : null;
      return d ? renderMd(d) + more : '<div class="sug-old">' + renderMd(s) + '</div><div class="sug-new">' + renderMd(sg.md) + "</div>";
    }
    if (sg && sg.kind === "delete") return '<div class="sug-old">' + renderMd(s) + "</div>";
    return renderMd(s).replace(/^<p>(@hermes)\b/i, '<p class="doc-ask"><span class="doc-ask-at">$1</span>'); // a request not sent, or not answered
  }
  /** What a block is drawn from, where its Markdown says it all (not a dropdown's options, a picture, a list of headings):
   *  the same, it is not even drawn to be compared. */
  function drawnFrom(b) {
    if (isWidget(b.md) || pendingOf(b.md) !== null || /\{\{select:|!\[/.test(b.md)) return null;
    return b.md + "\u0001" + JSON.stringify(sugFor(b.id)) + editable(b) + !!pendingAsks[b.id] + (tab().blocks.length === 1);
  }
  // What a block's drawing depends on: a block whose key did not change is not drawn again.
  function drawKey(b, html) { return (html == null ? blockHtml(b) : html) + "\u0001" + editable(b) + "\u0001" + (!s(b.md) && tab().blocks.length === 1); }
  function drawBlock(b, el) {
    el = el || h("div", { "class": "doc-blk" });
    el.setAttribute("data-block", b.id);
    el.id = "blk-" + b.id;
    el.className = "doc-blk";
    el.classList.toggle("is-pend", pendingOf(b.md) !== null);
    el.classList.toggle("is-widget", isWidget(b.md));
    el.classList.toggle("has-sug", sugFor(b.id).length > 0);
    var html = blockHtml(b), putToggles = html.indexOf('class="toggle') >= 0 && blocks.keepToggles(el.firstChild ? el : blockEl(b.id) || el);
    el.innerHTML = html;
    el._drawn = drawKey(b, html);
    el._from = drawnFrom(b);
    el._as = null;
    fixDom(el);
    if (putToggles) putToggles(el);
    var ed = editable(b);
    if (ed && isCode(b.md)) { el.removeAttribute("contenteditable"); var c = el.querySelector("pre code"); if (c) c.setAttribute("contenteditable", "plaintext-only"); }
    else if (ed) el.setAttribute("contenteditable", "true");
    else el.removeAttribute("contenteditable");
    if (!s(b.md) && tab().blocks.length === 1) el.setAttribute("data-empty", T.empty); else el.removeAttribute("data-empty");
    if (isCode(b.md) && !isWidget(b.md) && !C.thumb && !sugFor(b.id).length) el.appendChild(codeUi(b, ed));
    if (CALLOUT.test(s(b.md)) && !C.thumb && !sugFor(b.id).length) el.appendChild(calloutUi(b, ed));
    if (ed && live) markEmpty(el, false);
    if (tables) tables.drawn(b.id);
    if (el.isConnected) markQuotes(el); // drawn again (a focus left, an edit, Hermes' change): its open threads' words stay marked
    return el;
  }
  function s(x) { return String(x || "").trim(); }
  // A code block's controls (data-ui: never part of its Markdown): its language, kept as the fence's info string
  // ("" is plain text), and a copy of its code, also while viewing.
  var CODE_LANGS = ["", "bash", "css", "html", "javascript", "json", "markdown", "python", "sql", "typescript", "yaml"];
  function codeUi(b, canEdit) {
    var ui = h("div", { "class": "doc-code-ui", "data-ui": "", contenteditable: "false" });
    var lang = codeLangOf(b.md), langName = lang || T.plainText;
    if (canEdit) {
      var langBtn = kit.labelled(kit.button(langName, "caretDown", function () {
        kit.menu(langBtn, CODE_LANGS.map(function (x) { return { label: x || T.plainText, on: x === lang, onClick: function () { setCodeLang(b.id, x); } }; }));
      }, T.codeLang), langName);
      langBtn.setAttribute("aria-label", T.codeLang + ": " + langName);
      ui.appendChild(langBtn);
    } else if (lang) ui.appendChild(h("span", { "class": "doc-code-lang", text: lang }));
    var copyBtn = kit.button("", "copy", function () { copyCode(blockEl(b.id) || ui.parentNode); }, T.copyCode);
    copyBtn.setAttribute("aria-label", T.copyCode);
    ui.appendChild(copyBtn);
    return ui;
  }
  function copyCode(el) {
    var code = el.querySelector("pre code");
    kit.copy(code ? code.textContent : "").then(function () { kit.toast(T.copied, 0, "success"); }, function () { kit.toast(T.copyFailed, 0, "error"); });
  }
  // A callout's icon stands in its box (data-ui too) and opens its kinds.
  var CALLOUT = /^>\s*\[!(?!toggle\])(\w+)\]/i, CALLOUT_ICONS = { note: "info", tip: "success", warning: "error", caution: "error" };
  function calloutUi(b, canEdit) {
    var kind = CALLOUT.exec(s(b.md))[1].toLowerCase(), icon = micon(CALLOUT_ICONS[kind] || "info");
    if (!canEdit) return h("span", { "class": "doc-callout-ui", "data-ui": "", "data-callout": kind, html: icon });
    var label = T.calloutKind + ": " + (T.callouts[kind] || kind);
    var kindBtn = h("button", { type: "button", "class": "kit-btn doc-callout-ui", "data-ui": "", "data-callout": kind, contenteditable: "false", title: label, "aria-label": label, html: icon, onclick: function () {
      kit.menu(kindBtn, Object.keys(CALLOUT_ICONS).map(function (name) {
        return { icon: CALLOUT_ICONS[name], label: T.callouts[name], on: name === kind, onClick: function () { commit(); rewrite(b.id, textOf(b.id).replace(/\[!\w+\]/, "[!" + name.toUpperCase() + "]")); } };
      }));
    } });
    return kindBtn;
  }
  function setCodeLang(id, lang) {
    commit(); // what was typed in the code goes first
    var b = blockOf(id), el = blockEl(id);
    if (!b) return;
    var next = withCodeLang(b.md, lang);
    if (next === b.md) return;
    var here = el && el.contains(document.activeElement);
    rewrite(id, next);
    var again = here && el.querySelector(".doc-code-ui .kit-btn");
    if (again) again.focus(); // the menu's button was drawn again: the focus goes to the new one
  }
  function sugBlock(sg) {
    var el = h("div", { "class": "doc-blk sug-add", "data-sug": sg.id });
    el.innerHTML = renderMd(sg.md); fixDom(el);
    return el;
  }
  // An earlier state picked in History, shown read-only in place of the tab: {tab, rev, at, blocks, mode}.
  var past = null;
  function showingPast() { return !!past && past.tab === tab().id; }
  /** The earlier state's blocks, what differs from the doc now marked (words when both are one paragraph, else
   *  the whole block). Not data-block: nothing that edits, comments on or finds current blocks reaches them. */
  function drawPast() {
    var now = {};
    tab().blocks.forEach(function (b) { now[b.id] = b.md; });
    var shown = past.blocks.filter(function (b) { return pendingOf(b.md) === null; });
    var marks = pastMarks(shown, tab().blocks);
    page.replaceChildren.apply(page, shown.map(function (b, i) {
      var words = marks[i] === "changed" && simple(b.md) && simple(now[b.id]) ? diffMd(now[b.id], b.md, true) : null;
      var el = h("div", { "class": "doc-blk" + (marks[i] !== "same" && !words ? " sug-add" : ""), "data-comment-off": "" });
      el.innerHTML = renderMd(words || b.md);
      fixDom(el);
      return el;
    }));
  }
  function render() {
    if (showingPast()) { drawPast(); drawToc(); drawTabs(); return; } // the outline lists the state shown
    var keep = focused && blockEl(focused.id);
    var nodes = [];
    var top = sugAfter(null);
    top.forEach(function (sg) { nodes.push(sugBlock(sg)); });
    tab().blocks.forEach(function (b) {
      nodes.push(keep && b.id === focused.id ? keep : drawBlock(b));
      sugAfter(b.id).forEach(function (sg) { nodes.push(sugBlock(sg)); });
    });
    page.replaceChildren.apply(page, nodes);
    if (focused && !keep) focused = null;
    applySettings();
    drawToc(); drawTabs(); drawMargin();
    if (finder) finder.refresh(); // the matches found again in what is drawn now
  }

  // >>> pure: what needs no page (tests/test_doc_page.py runs this block under node)
  /** Put `nodes` into `parent` in that order, moving only what is out of place. `keep` (the block being typed
   *  in) is never taken out of the page: a node taken out loses the focus, the caret, an IME composition and
   *  its undo, and the keys typed next go nowhere. The others move around it. */
  function placeBlocks(parent, nodes, keep) {
    var want = new Set(nodes), n, nx, ref, i;
    if (keep && (!want.has(keep) || keep.parentNode !== parent)) keep = null;
    for (n = parent.firstChild; n; n = nx) { nx = n.nextSibling; if (!want.has(n)) parent.removeChild(n); }
    var at = keep ? nodes.indexOf(keep) : nodes.length;
    for (ref = parent.firstChild, i = 0; i < at; i++) { if (nodes[i] === ref) ref = ref.nextSibling; else parent.insertBefore(nodes[i], ref); }
    if (keep) for (ref = keep.nextSibling, i = at + 1; i < nodes.length; i++) { if (nodes[i] === ref) ref = ref.nextSibling; else parent.insertBefore(nodes[i], ref); }
  }
  /** What a read of the doc does to the block being typed in. here: the server still has it; same: its text
   *  there is the one this page has; unsaved: words typed here are not saved yet (or are on their way).
   *  "keep": left as it is (the person's words win until they pause; a change by Hermes then meets the save
   *  as a conflict); "redraw": the server's text, the caret kept; "readd": gone there, kept here and saved
   *  as a new block; "drop": gone, nothing of the person's lost. */
  function onRead(here, same, unsaved) {
    if (here) return same || unsaved ? "keep" : "redraw";
    return unsaved ? "readd" : "drop";
  }
  /** The tab's blocks after a read: the server's, except blocks whose words here are not saved yet (keepMd:
   *  id -> those words), which keep them. One of those the server no longer has stays where it was, after the
   *  block it followed. -> {blocks, back: [{id, after}]} (back: kept here although gone there). */
  function mergeBlocks(srv, was, keepMd) {
    var has = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); }, at = {}, back = [];
    var out = srv.map(function (b) { at[b.id] = 1; return { id: b.id, md: has(keepMd, b.id) ? keepMd[b.id] : b.md }; });
    was.forEach(function (w, i) {
      if (!has(keepMd, w.id) || at[w.id]) return;
      var after = null;
      for (var k = i - 1; k >= 0 && after === null; k--) if (at[was[k].id]) after = was[k].id;
      var j = 0;
      if (after !== null) for (j = 0; j < out.length; j++) if (out[j].id === after) { j++; break; }
      out.splice(j, 0, { id: w.id, md: keepMd[w.id] }); at[w.id] = 1; back.push({ id: w.id, after: after });
    });
    return { blocks: out, back: back };
  }
  /** A save's answer: "ok" only when the server took the words; anything else (no answer, an error, a
   *  refusal) is "failed" and the words wait to be sent again; "conflict": Hermes changed that block. */
  function saveOutcome(r) { return r && r.refused ? "refused" : r && r.conflict ? "conflict" : r && r.rev && r.ok !== false ? "ok" : "failed"; }
  /** The page's edits still on their way (the outbox: [{via, ops}]), played over the server's blocks so a read
   *  never takes back a change not answered yet: a block's new words, a new block (by its tmp id, after its
   *  anchor or, that gone, after the nearest block before it that is still there), a removed or moved block.
   *  A changed block the server no longer has shows again where it was. real: tmp id -> the server's id. */
  function replayOps(blocks, entries, real) {
    var out = blocks.map(function (b) { return { id: b.id, md: b.md }; });
    var R = function (id) { return id != null && real[id] ? real[id] : id; };
    var at = function (id) { id = R(id); for (var i = 0; i < out.length; i++) if (out[i].id === id) return i; return -1; };
    var spot = function (after, prevs) { // where a block goes after `after` (null: the top)
      if (after == null) return 0;
      var list = [after].concat(prevs || []);
      for (var i = 0; i < list.length; i++) { var k = list[i] == null ? -1 : at(list[i]); if (k >= 0) return k + 1; }
      return 0;
    };
    entries.forEach(function (e) {
      if (e.via !== "edit") return; // a proposal changes no block
      e.ops.forEach(function (o) {
        var k;
        if (o.op === "replace") {
          if ((k = at(o.block)) >= 0) out[k].md = o.md;
          else out.splice(spot((o._prevs || [])[0], (o._prevs || []).slice(1)), 0, { id: o.block, md: o.md });
        } else if (o.op === "insert") {
          if (at(o.tmp) < 0) out.splice(spot(o.after, o._aprevs), 0, { id: o.tmp, md: o.md });
        } else if (o.op === "delete") {
          if ((k = at(o.block)) >= 0) out.splice(k, 1);
        } else if (o.op === "move" && (k = at(o.block)) >= 0) {
          var b = out.splice(k, 1)[0];
          out.splice(spot(o.after, o._aprevs), 0, b);
        }
      });
    });
    return out;
  }
  /** An edit the server refused because a block it names is gone (Hermes removed it meanwhile), made to fit
   *  the doc as it is now (ids: the server's blocks): new words for a gone block go in as a new block where
   *  it was; a delete or a move of a gone block is dropped; a new or moved block whose anchor is gone goes
   *  after the nearest block before it that is still there. -> {via, ops, gone} or null when nothing in it
   *  could be the reason (it is dropped then). */
  function repairOps(e, ids, real) {
    var have = {}, made = {}, ops = [], changed = false, gone = false;
    ids.forEach(function (id) { have[id] = 1; });
    var ok = function (id) { return id == null || !!have[id != null && real[id] ? real[id] : id] || !!made[id]; };
    var anchor = function (list) { for (var i = 0; i < (list || []).length; i++) if (list[i] != null && ok(list[i])) return list[i]; return null; };
    e.ops.forEach(function (o) {
      var x = {}, k;
      for (k in o) x[k] = o[k];
      if ((o.op === "replace" || o.op === "delete" || o.op === "move") && !ok(o.block)) {
        changed = true;
        if (o.op !== "replace") return;
        x = { op: "insert", after: anchor(o._prevs), md: o.md, tmp: o.block, _aprevs: o._prevs };
        gone = true;
      }
      if ((x.op === "insert" || x.op === "move") && x.after != null && !ok(x.after)) { x.after = anchor(x._aprevs); changed = true; }
      if (x.tmp) made[x.tmp] = 1;
      ops.push(x);
    });
    if (!changed) return null;
    return { via: gone && e.asBlock ? "edit" : e.via, ops: ops, gone: gone };
  }
  /** A read older than what this page already saw (the newest read merged, or its own saves' revs) would put
   *  old text back: it is not merged. */
  function staleRead(rev, seen, acked) { return rev < Math.max(seen || 0, acked || 0); }
  /** How many of the outbox's oldest entries one batch takes: as many as fit maxCount entries and maxChars of
   *  JSON (sizes: each entry's JSON length), at least one. The rest waits (see flush). */
  function batchFit(sizes, maxCount, maxChars) {
    var n = 0, chars = 0;
    while (n < sizes.length && n < maxCount && (n === 0 || chars + sizes[n] <= maxChars)) chars += sizes[n++];
    return n;
  }
  /** Words and characters of a tab: texts are its blocks' plain words (no Markdown). A word is a run of letters or
   *  digits ("don't", "e-mail", "3.5" count once); characters count spaces, a run of white space as one. */
  function countText(texts) {
    var words = 0, chars = 0;
    texts.forEach(function (t) {
      words += (String(t).match(/[\p{L}\p{N}]+(?:['’.,\-][\p{L}\p{N}]+)*/gu) || []).length;
      chars += Array.from(String(t).replace(/\s+/g, " ").trim()).length;
    });
    return { words: words, chars: chars };
  }
  var ZOOMS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
  /** The next zoom step up (dir 1) or down (dir -1) from cur, which may lie between two steps (fit to width). */
  function zoomStep(cur, dir) {
    var list = dir > 0 ? ZOOMS : ZOOMS.slice().reverse();
    for (var i = 0; i < list.length; i++) if (dir > 0 ? list[i] > cur + 0.001 : list[i] < cur - 0.001) return list[i];
    return list[list.length - 1];
  }
  /** A picked file's text as the doc's Markdown: a .md file as it is; any other as plain words, Markdown's marks
   *  escaped so "# 3", "- x" or "*" stay text, and each line break kept. */
  function importMd(name, text) {
    text = String(text || "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
    if (/\.(md|markdown)$/i.test(name)) return text.trim();
    return text.split(/\n\s*\n/).map(function (para) {
      return para.split("\n").map(function (line) {
        return line.replace(/[\\`*_{}\[\]#|~=!>]/g, "\\$&").replace(/^(\s*)([-+])/, "$1\\$2").replace(/^(\s*\d+)([.)])/, "$1\\$2");
      }).join("\\\n").trim();
    }).filter(Boolean).join("\n\n");
  }
  /** Each block of an earlier state against the doc now: "same", "changed" (its words differ) or "gone"
   *  (no longer in the doc). */
  function pastMarks(pastBlocks, nowBlocks) {
    var now = {};
    nowBlocks.forEach(function (b) { now[b.id] = b.md; });
    return pastBlocks.map(function (b) {
      if (!Object.prototype.hasOwnProperty.call(now, b.id)) return "gone";
      return now[b.id] === b.md ? "same" : "changed";
    });
  }
  /** A code block's language: its fence's info string ("" is plain text); withCodeLang puts another one there. */
  function codeLangOf(text) { return (/^(`{3,}|~{3,})[ \t]*([^\s`]*)/.exec(String(text || "").trim()) || [])[2] || ""; }
  function withCodeLang(text, lang) { return String(text || "").trim().replace(/^(`{3,}|~{3,})[^\n]*/, function (all, fence) { return fence + lang; }); }
  var PURE = { placeBlocks: placeBlocks, onRead: onRead, mergeBlocks: mergeBlocks, saveOutcome: saveOutcome, staleRead: staleRead,
    replayOps: replayOps, repairOps: repairOps, batchFit: batchFit, countText: countText, zoomStep: zoomStep, importMd: importMd,
    pastMarks: pastMarks, codeLangOf: codeLangOf, withCodeLang: withCodeLang };
  // <<< pure

  // A read of the doc changes only the blocks that changed (see placeBlocks), and what is on screen stays put:
  // the block being typed in, or else the first one on screen, keeps its place in the window.
  function patch(redrawMine) {
    if (showingPast()) return; // the earlier state stays in sight; leaving it draws the doc as it is then
    var keep = focused && blockEl(focused.id), have = {}, nodes = [];
    page.querySelectorAll(".doc-blk[data-block]").forEach(function (el) { have[el.getAttribute("data-block")] = el; });
    var anchor = keep && onScreen(keep) ? keep : firstOnScreen(), top = anchor ? anchor.getBoundingClientRect().top : 0;
    sugAfter(null).forEach(function (sg) { nodes.push(sugBlock(sg)); });
    tab().blocks.forEach(function (b) {
      var el = have[b.id];
      if (el && el === keep) { if (redrawMine) redrawKept(b, el); nodes.push(el); }
      else if (el && el._drawn && el._from && el._from === drawnFrom(b)) nodes.push(el);
      else nodes.push(el && el._drawn === drawKey(b) ? el : drawBlock(b, el));
      sugAfter(b.id).forEach(function (sg) { nodes.push(sugBlock(sg)); });
      if (ghost && ghost.parentNode === page && (realIds[ghost.under] || ghost.under) === b.id) nodes.push(ghost);
    });
    placeBlocks(page, nodes, keep);
    applySettings();
    drawToc(); drawTabs(); drawMargin();
    if (finder) finder.refresh();
    if (anchor && anchor.isConnected) { var dy = anchor.getBoundingClientRect().top - top; if (Math.abs(dy) >= 1) window.scrollBy(0, dy); }
  }
  function onScreen(el) { var r = el.getBoundingClientRect(); return r.bottom > bar.getBoundingClientRect().bottom && r.top < innerHeight; }
  function firstOnScreen() {
    var all = page.querySelectorAll(".doc-blk[data-block]");
    for (var i = 0; i < all.length; i++) if (onScreen(all[i])) return all[i];
    return null;
  }
  // The places the caret can stand at in a block, over its text as one string: a line's start and a piece that is no text (a
  // chip, a picture, an empty line's break) are a mark each, so an empty cell and the place behind a chip are told apart too.
  var LINE = "p, h1, h2, h3, h4, h5, h6, li, td, th, pre, div, blockquote, figcaption", PIECE = "[data-md], img, input, br, button";
  function placesIn(el) {
    var text = "", texts = [], gaps = []; // gaps: {node, at, from}, every place between two nodes
    (function walk(node) {
      node.childNodes.forEach(function (n, i) {
        gaps.push({ node: node, at: i, from: text.length });
        if (n.nodeType === 3) { texts.push({ node: n, from: text.length, to: text.length + n.nodeValue.length }); text += n.nodeValue; return; }
        if (n.nodeType !== 1 || n.hasAttribute("data-ui")) return;
        if (n.matches(PIECE)) { text += "\ufffc"; return; }
        if (n.matches(LINE)) text += "\n";
        walk(n);
      });
      gaps.push({ node: node, at: node.childNodes.length, from: text.length });
    })(el);
    return {
      text: text,
      of: function (node, at) {
        var t = texts.find(function (x) { return x.node === node; }), gap = gaps.find(function (x) { return x.node === node && x.at === at; });
        return t ? t.from + at : gap ? gap.from : -1;
      },
      at: function (from) {
        var t = texts.find(function (x) { return x.from <= from && from <= x.to; }), gap = gaps.find(function (x) { return x.from === from; }) || gaps[gaps.length - 1];
        return t ? [t.node, from - t.from] : [gap.node, gap.at];
      }
    };
  }
  /** Where the place `at` in the text `was` is once it reads `now`: with the words around it, however many changed before or after. */
  function movedPlace(was, now, at) {
    var head = 0, tail = 0, most = Math.min(was.length, now.length);
    while (head < most && was[head] === now[head]) head++;
    if (at <= head) return at;
    while (tail < most - head && was[was.length - 1 - tail] === now[now.length - 1 - tail]) tail++;
    if (at >= was.length - tail) return at + now.length - was.length;
    var a = words(was.slice(head, was.length - tail)), b = words(now.slice(head, now.length - tail)), same = commonWords(a, b);
    var i = 0, j = 0, from = head, to = head; // from, to: how far in was, in now
    if (!same) return Math.min(at, now.length);
    while (i < a.length) {
      if (j < b.length && a[i] === b[j]) {
        if (at <= from + a[i].length) return to + at - from;
        from += a[i++].length; to += b[j++].length;
      } else if (j < b.length && same[i][j + 1] >= same[i + 1][j]) to += b[j++].length;
      else { from += a[i++].length; if (at <= from) return to; }
    }
    return to;
  }
  // Hermes changed the block the caret is in while nothing typed there waits to be saved: its new text, the
  // caret and what is picked still at the same words, the focus kept.
  function redrawKept(b, el) {
    var had = el.contains(document.activeElement), sel = window.getSelection(), was = had && placesIn(el);
    var ends = had && sel.rangeCount ? [was.of(sel.anchorNode, sel.anchorOffset), was.of(sel.focusNode, sel.focusOffset)] : [-1];
    drawBlock(b, el);
    focused.saved = focused.was = b.md; focused.base = tab().rev;
    if (!had) return;
    var tg = el.getAttribute("contenteditable") === "true" ? el : el.querySelector("[contenteditable=plaintext-only]");
    if (!tg) { focused = null; return; }
    if (document.activeElement !== tg) tg.focus({ preventScroll: true });
    if (Math.min.apply(null, ends) < 0) return;
    var now = placesIn(el), put = ends.map(function (at) { return now.at(movedPlace(was.text, now.text, at)); });
    sel.setBaseAndExtent(put[0][0], put[0][1], put[1][0], put[1][1]);
  }
  function caretOffset(el) {
    var s0 = window.getSelection();
    if (!s0.rangeCount || !el.contains(s0.anchorNode)) return -1;
    var r = document.createRange(); r.selectNodeContents(el); r.setEnd(s0.anchorNode, s0.anchorOffset);
    return r.toString().length;
  }
  function drawToc() {
    // a ```toc block follows the headings: drawn again when they changed
    tab().blocks.forEach(function (b) { var el = isToc(b.md) && blockEl(b.id); if (el && el._drawn !== drawKey(b)) drawBlock(b, el); });
    blocks.applyFolds();
    drawRail();
  }
  function headingEls() { return Array.prototype.slice.call(page.querySelectorAll(".doc-blk > h1, .doc-blk > h2, .doc-blk > h3")); }
  function showHeading(el) { blocks.reveal(el); el.scrollIntoView({ behavior: "smooth", block: "start" }); }
  var railDrawn = "", outlineOn = false;
  /** The left rail: the tabs, the one shown with its headings. Drawn again only when it says something new. */
  function drawRail() {
    var headings = headingEls(), says = JSON.stringify([tabs.map(function (t) { return [t.id, t.title]; }), cur, live && mode !== "view", headings.map(function (el) { return el.tagName + el.textContent; }), outlineOn, tabs.map(function (t, i) { return commentsIn(i); })]);
    if (says === railDrawn) return;
    railDrawn = says;
    var rows = [];
    tabs.forEach(function (t, i) {
      var name = t.title || T.untitled;
      var more = i === cur && live && mode !== "view" ? kit.button("", "more", function () { kit.menu(more, tabItems()); }, T.tabMenu) : null;
      var fold = i === cur && headings.length ? kit.button("", outlineOn ? "caretDown" : "caretRight", function () { outlineOn = !outlineOn; drawRail(); }, T.outline) : null, count = commentsIn(i);
      if (fold) fold.setAttribute("aria-expanded", String(outlineOn));
      rows.push(h("div", { "class": "doc-railtab" + (i === cur ? " is-on" : "") }, [fold,
        h("button", { type: "button", "class": "doc-railname", "aria-current": i === cur ? "true" : null, title: name, text: name, onclick: function () { goTab(i); } }), count ? h("span", { "class": "doc-railcount", title: T.comments, text: String(count) }) : null, more]));
      if (i === cur && outlineOn) headings.forEach(function (el, k) {
        rows.push(h("a", { href: "#", "class": "l" + el.tagName[1], title: el.textContent, text: el.textContent, onclick: function (e) { e.preventDefault(); showHeading(headingEls()[k]); } }));
      });
    });
    if (live && mode !== "view") rows.push(kit.labelled(kit.button(T.newTab, "plus", newTab, T.newTab), T.newTab));
    kit.keepFocus(toc, function () { toc.replaceChildren.apply(toc, rows); });
    dashes.replaceChildren.apply(dashes, headings.slice(0, 24).map(function (el) { return h("i", { "class": "l" + el.tagName[1] }); }));
    dashes.hidden = railFits() || !dashesOn || !headings.length;
    drawTabs();
  }
  function applySettings() {
    page.classList.toggle("head-serif", settings.head === "serif"); // the theme's font unless the doc chose serif
    page.classList.toggle("body-serif", settings.body === "serif");
    document.documentElement.classList.toggle("doc-wide", !!settings.wide);
    look.wear(settings.system);
  }
  var look = window.docLook({ page: page, view: view, changed: drawMargin });

  // ------------------------------------------------------------------ saving (each change goes to the server)
  var status = h("span", { "class": "doc-status", "aria-live": "polite" });
  /** What keeps words from being saved; "" once they are. While saving works nothing is said. */
  function setStatus(problem) {
    if (status.textContent !== problem) status.textContent = problem;
    if (live && hm.editing) setTimeout(tellEditing, 0);
  }
  var edits = 0;
  // The outbox: every change the page makes goes out as one logical edit, {cid, via ("edit" or "suggest"),
  // ops, base, t}, and stays here until the server answers it: taken, a conflict, or a refusal. One at a
  // time, in order. A failure (an error, no answer within 20 s) keeps it at the head; it goes again after a
  // pause that doubles up to 30 s, with the SAME cid, and the server answers a cid it already applied with
  // that first answer, so an edit is applied once however often it is sent. Until answered, its ops are played
  // over every read (replayOps), so a read never takes back a change still on its way. An edit that changes
  // several blocks (a split, a merge) is one entry: the server takes all of it or none.
  // A cid is "<page>.<n>[.<tag>]": n counts this page's edits in the order they were made; an edit mended or
  // split up keeps its n (tag m1, r…), so the server can tell an older edit of a block from a newer one (docs._seq).
  var outbox = [], sending = null, mending = false, retryTimer = null, retryMs = 0, cidN = 0, leaving = false;
  var PAGE = Math.random().toString(36).slice(2, 8) + Date.now().toString(36);
  function prevsOf(id) { // the blocks before it here (nearest first): where it goes back if what it names is gone
    var i = indexOf(realIds[id] || id), out = [];
    for (var k = i - 1; k >= 0 && out.length < 8; k--) out.push(tab().blocks[k].id);
    return out;
  }
  function enqueue(via, ops, base, more) { // more.t: another tab than the one in view
    if (!live) { setStatus(T.offline); return Promise.reject(new Error(T.offline)); }
    if (trying) { trying.push({ via: via, ops: ops, base: base }); return new Promise(function () {}); }
    var t = more && more.t || tab();
    ops = ops.map(function (o) {
      var x = {}; for (var k in o) x[k] = o[k];
      if (x.op === "insert" && !x.tmp) x.tmp = "tmp-" + Math.random().toString(36).slice(2, 10);
      if (x.block) x._prevs = prevsOf(x.block);
      if (x.op === "insert" || x.op === "move") x._aprevs = x.after == null ? [] : [x.after].concat(prevsOf(x.after));
      return x;
    });
    // New words for a block whose last change waits unsent go in that same entry (never past another one).
    var last = more && more.at != null ? null : outbox[outbox.length - 1];
    if (last && last !== sending && !last.sent && last.t === t && last.via === via && last.ops.length === 1 && ops.length === 1 &&
        last.ops[0].op === "replace" && ops[0].op === "replace" && last.ops[0].block === ops[0].block) {
      last.ops[0].md = ops[0].md;
      if (base != null && (last.base == null || base < last.base)) last.base = base;
      return last.promise;
    }
    var n = more && more.n != null ? more.n : ++cidN;
    var e = { n: n, cid: PAGE + "." + n + (more && more.tag ? "." + more.tag : ""), via: via, ops: ops, base: base, t: t, sent: false, fixes: 0 };
    for (var k2 in more || {}) if (k2 !== "at" && k2 !== "n" && k2 !== "tag") e[k2] = more[k2];
    e.promise = new Promise(function (res) { e.done = res; });
    if (more && more.at != null) outbox.splice(more.at, 0, e); else outbox.push(e); // at: the place of the edit it stands for
    if (hm.editing) setTimeout(tellEditing, 0);
    pump();
    return e.promise;
  }
  /** base: the rev a block's words were typed against (its own, older than the tab's when Hermes changed
   *  that block meanwhile), so the server sees the conflict instead of the person's save overwriting it. */
  function edit(ops, base) {
    if (!trying) noteStep(ops);
    return enqueue("edit", ops, base);
  }
  function propose(ops) {
    var sent = enqueue("suggest", ops);
    if (trying) return sent;
    noteProposal(ops, sent);
    return sent.then(function (r) { return pull(true).then(function () { return r; }); });
  }
  function wire(e) { // the ops as the server takes them: ids it gave meanwhile, an anchor still unsettled moved back, the cid
    return e.ops.map(function (o, i) {
      var x = {}; for (var k in o) if (k !== "tmp" && k.charAt(0) !== "_") x[k] = o[k];
      if (x.block && realIds[x.block]) x.block = realIds[x.block];
      if (x.after && realIds[x.after]) x.after = realIds[x.after];
      if (x.after && /^tmp-/.test(x.after)) { var a = (o._aprevs || []).slice(1).filter(function (p) { return !/^tmp-/.test(realIds[p] || p); })[0]; x.after = a ? realIds[a] || a : null; }
      if (i === 0) x.cid = e.cid;
      return x;
    });
  }
  function baseNow(e) { return e.sent ? e.sentBase : e.base != null && e.base < e.t.rev ? e.base : e.t.rev; }
  function baseOf(e) { // fixed when it first goes out: the same base however often it is sent
    if (!e.sent) { e.sentBase = baseNow(e); e.sent = true; }
    return e.sentBase;
  }
  function send(e) {
    var t = e.t;
    baseOf(e);
    e.flying = true;
    var ops = wire(e);
    inTime(e.via === "suggest" ? hm.doc.suggest(t.id, ops) : hm.doc.edit(t.id, ops, e.sentBase))
      .then(function (r) { answered(e, r); }, function () { answered(e, null); });
  }
  function pump() {
    if (leaving || batching || sending || mending || retryTimer || !outbox.length) return; // a batch out: its answer first
    sending = outbox[0];
    send(sending);
  }
  function inTime(p) { // a save with no answer is a failed save (it is sent again), not a hang
    return Promise.race([p, new Promise(function (res, rej) { setTimeout(function () { rej(new Error(T.retrying)); }, 20000); })]);
  }
  function answered(e, r) {
    e.flying = false;
    if (sending === e) sending = null;
    var how = saveOutcome(r), i = outbox.indexOf(e);
    if (i < 0) return pump(); // answered already (sent twice: a retry and a flush)
    if (how === "failed") { if (i === 0) failed(); return; } // stays where it is; the pump sends it again
    if (how === "refused") { if (i === 0) mend(e, r); return; }
    outbox.splice(i, 1);
    retryMs = 0;
    if (how === "conflict") e.done(conflicted(e.t, e, r, i));
    else { took(e, r); e.done(r); }
    if (!outbox.length) setStatus("");
    sendView();
    pump();
  }
  function took(e, r) { // the server has it: its new blocks get their ids, the page knows the rev it reached
    var per = r.per_op || [];
    e.ops.forEach(function (o, i) {
      if (o.tmp && per[i] && per[i].length) settleId(o.tmp, per[i][0]);
      else if (o.tmp && !r.per_op && r.changed && r.changed.length) settleId(o.tmp, r.changed[r.changed.length - 1]);
    });
    if (e.say) { kit.toast(e.say); e.say = null; } // what became of the person's words, once it is true
    if (!r.rev) return;
    var t = e.t;
    t.acked = Math.max(t.acked || 0, r.rev); // the server is at least here: an older read is stale
    if (r.rev === t.rev + 1) t.rev = r.rev; else if (!r.repeat) pull(true); // someone else edited in between
    if (e.via !== "edit") return;
    edits++;
    if (splits(e)) pull(true).then(function () { // it split into blocks: a step that holds it whole means these
      e.ops.forEach(function (o, i) {
        if ((per[i] || []).length > 1) pieces[per[i][0]] = { whole: o.md, blocks: (t.known || []).filter(function (b) { return per[i].indexOf(b.id) >= 0; }) };
      });
    });
  }
  function splits(e) {
    return e.via === "edit" && e.ops.some(function (o) { return (o.op === "insert" || o.op === "replace") && md.parse(o.md || "").length > 1 && !/^(`{3,}|~{3,})/.test((o.md || "").trim()); });
  }
  function failed() {
    if (leaving) return; // the page is going: what it had went out in its flush
    setStatus(T.retrying);
    sayRetrying();
    retryMs = Math.min(30000, (retryMs || 1500) * 2);
    clearTimeout(retryTimer);
    retryTimer = setTimeout(function () { retryTimer = null; pump(); }, retryMs);
  }
  /** The edits' own words, in the doc's order, to copy. */
  function wordsOf(entries) {
    return entries.map(function (e) {
      var words = e.ops.map(function (o) { return o.md || ""; }).filter(Boolean);
      return (e.ops[0]._last ? words.reverse() : words).join("\n\n");
    }).filter(Boolean).join("\n\n");
  }
  var MAX_HELD_CHARS = 490000; // what the host holds for a page that is left (bridge.js UNSENT_MAX), less the calls' own names
  var saidTooMuch = false;
  function sayRetrying() { // each once, however often it fails
    if (!retryMs) saidTooMuch = false;
    if (JSON.stringify(outbox.map(function (e) { return e.ops; })).length < MAX_HELD_CHARS) { if (!retryMs) kit.toast(T.retrying); return; }
    if (saidTooMuch) return;
    saidTooMuch = true;
    kit.toast(T.tooMuch, 0, "error", { label: T.copyWords, run: function () { kit.copy(wordsOf(outbox)); } });
  }
  // Refused (Hermes removed a block it names): read the doc, make the edit fit it (repairOps), send that,
  // still first in line; dropped when nothing in it could be the reason, and said.
  function mend(e, r) {
    mending = true;
    pull(true).then(function () {
      mending = false;
      if (outbox[0] !== e) return pump();
      var fix = repairOps(e, (e.t.srv || []).slice(), realIds);
      if (fix && !fix.ops.length) { outbox.shift(); e.done(r); return pump(); } // all it did is done already (a delete of a removed block)
      if (fix) {
        e.cid = PAGE + "." + e.n + ".m" + (++e.fixes); e.via = fix.via; e.ops = fix.ops; e.sent = false; // the same n: still that edit
        if (fix.gone) e.say = T.keptGone;
        fix.ops.forEach(function (o) { if (o.tmp && focused && focused.id === o.tmp) focused.sug = false; }); // its words: a block of its own now
      } else {
        outbox.shift(); e.done(r);
        var words = wordsOf([e]);
        kit.toast(String(r.message || r.refused), 0, "error", words ? { label: T.copyWords, run: function () { kit.copy(words); } } : null);
      }
      pump();
    });
  }
  // Hermes changed a block meanwhile that this edit changes too, and the server kept Hermes' text. The
  // person's words are not dropped: they become a suggestion on that block (accepting it puts them back).
  // The block being typed in stays focused and editable with the person's words: what they type on goes to
  // that suggestion (f.sug), and the block shows Hermes' text with it once they leave it. The edit's other
  // ops (a new block from a split, a move, a block Hermes did not touch) go again, as one edit; a block
  // Hermes removed meanwhile gets the words back as a new block (repairOps).
  function conflicted(t, e, r, at) {
    var hit = r.blocks || [], rest = [];
    e.ops.forEach(function (o) {
      var bid = realIds[o.block] || o.block;
      if (o.op === "replace" && hit.indexOf(bid) >= 0) {
        var f = focused && focused.id === bid ? focused : null, el = blockEl(bid);
        var text = f && el ? mdOf(el) : o.md; // what was typed since the save left, too
        if (f) { f.sug = true; f.saved = text; }
        enqueue("suggest", [{ op: "replace", block: bid, md: text }], null, { asBlock: true, say: r.by === "user" ? T.conflictWindow : T.conflict }); // said once it is there
      } else if (!(o.op === "delete" && hit.indexOf(bid) >= 0)) rest.push(o); // a delete of what Hermes changed: it stays
    });
    // in its place and with its n: never after (nor taken for newer than) an edit made after it
    if (rest.length) enqueue("edit", rest, e.sentBase, { at: at || 0, n: e.n, tag: "r" + (++e.fixes) });
    return pull(true).then(function () { return r; });
  }
  // Leaving the page (a reload, the pane closed, another artifact, a new version) or hiding it: what waits for
  // a pause is saved now, and the whole outbox goes out at once as ONE ordered batch (docs.apply_batch): every
  // entry not answered yet, in outbox order, the one in flight included (its first request may still land:
  // its cid makes that harmless), each with its own cid. Never side by side, so never out of order. Posted in
  // this handler (the frame may be going). On pagehide nothing is sent after it: no retry, no pump.
  function flush(going) {
    if (!live) return;
    if (focused && blockEl(focused.id)) save(false);
    clearTimeout(retryTimer); retryTimer = null;
    if (going) leaving = true;
    if (outbox.every(function (e) { return e.batched; })) return; // nothing, or all of it is on its way in a batch
    var all = outbox.map(function (e) { return { cid: e.cid, via: e.via, ops: wireBatch(e), base: baseOf(e), tab: e.t.id }; });
    // The oldest stretch that fits one call (docs.MAX_BATCH, MAX_BATCH_CHARS): nothing sent side by side. A
    // page that stays sends the rest one by one after the answer (pump); one that goes loses only what did not
    // fit, which takes hours of typing offline.
    var n = batchFit(all.map(function (x) { return JSON.stringify(x).length; }), BATCH_COUNT, BATCH_CHARS), run = outbox.slice(0, n);
    batching++;
    run.forEach(function (e) { e.batched = (e.batched || 0) + 1; });
    inTime(hm.doc.edit(tab().id, [{ op: "batch", entries: all.slice(0, n) }], null))
      .then(function (r) { batchAnswered(run, r); }, function () { batchAnswered(run, null); });
  }
  var BATCH_COUNT = 2000, BATCH_CHARS = 1900000, batching = 0; // under docs.MAX_BATCH and MAX_BATCH_CHARS (2 000 000)
  // The answers to a batch, the page still here (hidden, not gone): each entry as if it had been answered on
  // its own, in order; a held one (it depends on one that failed) stays, in its place, for the pump.
  function batchAnswered(run, r) {
    batching--;
    run.forEach(function (e) { e.batched--; });
    var answers = r && r.ok !== false && Array.isArray(r.batch) ? r.batch : null;
    if (!answers) { if (!leaving && outbox.length) failed(); return; }
    run.forEach(function (e, k) {
      var a = answers[k], i = outbox.indexOf(e), how = a && a.held ? "held" : saveOutcome(a);
      if (i < 0 || how === "held" || how === "failed") return;
      if (how === "refused") { e.refusal = a; return; }
      outbox.splice(i, 1);
      if (how === "conflict") e.done(conflicted(e.t, e, a, i));
      else { took(e, a); e.done(a); }
    });
    retryMs = 0;
    if (!outbox.length) setStatus("");
    sendView();
    var head = outbox[0];
    if (head && head.refusal && !sending && !mending) { var a0 = head.refusal; head.refusal = null; return mend(head, a0); }
    pump();
  }
  function wireBatch(e) { // as wire(), but a tmp id an earlier entry of the batch makes is left for the server to fill in
    return e.ops.map(function (o) {
      var x = {}; for (var k in o) if (k.charAt(0) !== "_") x[k] = o[k];
      if (x.block && realIds[x.block]) x.block = realIds[x.block];
      if (x.after && realIds[x.after]) x.after = realIds[x.after];
      return x;
    });
  }
  function unsaved() { return outbox.length > 0 || !!(focused && (focused.timer || composing)); }
  // Text longer than one block takes (docs.MAX_OP_CHARS) is stored as several, in one edit. Each new one goes right after
  // the same block, so the last goes first.
  var MAX_OP_CHARS = 200000, PIECE_CHARS = 50000, MAX_TEXT_CHARS = 1000000;
  function inserts(after, pieces) { return pieces.slice().reverse().map(function (piece) { return { op: "insert", after: after, md: piece, tmp: "tmp-" + Math.random().toString(36).slice(2, 10), _last: pieces.length > 1 }; }); }
  function piecesOf(text) { return text.length > MAX_OP_CHARS ? md.cut(text, PIECE_CHARS) : [text]; }
  function replaceOps(id, text) { var pieces = piecesOf(text); return inserts(id, pieces.slice(1)).concat({ op: "replace", block: id, md: pieces[0] }); }
  // What is searched for, kept over a reload.
  var drafts = {}, draftsChanged = false;
  document.addEventListener("input", function (e) {
    if (!finder || !finder.el.contains(e.target)) return;
    drafts.find = finder.typed(); draftsChanged = true;
  });
  if (live && hm.storage) hm.storage.get("drafts").then(function (kept) { drafts = Object.assign({}, kept, drafts); }).catch(function () {});
  /** The page may go any moment: every field still open is taken as if the person had pressed elsewhere. */
  var openEditors = []; // of the sources and data being edited: each ends its own
  function settleFields() {
    if (!live) return;
    links.leave();
    while (dlg) dlg.leave(); // an answer may ask the next question
    openEditors.splice(0).forEach(function (leave) { leave(); });
    if (ghost) leaveGhost();
    if (!draftsChanged || !hm.storage) return;
    draftsChanged = false;
    hm.storage.set("drafts", drafts).catch(function () {});
  }
  // Set while it is only asked what leaving the open fields would write: the edits, not sent; nothing is drawn, no step made.
  var trying = null;
  function triedEdits() {
    trying = [];
    try {
      links.tryTyped();
      if (dlg) dlg.tryTyped();
      openEditors.forEach(function (leave) { if (leave.tryTyped) leave.tryTyped(); });
      if (ghost && ghost.key && !composing && E.toMd(ghost) !== ghost.saved) propose([{ op: "insert", after: realIds[ghost.under] || ghost.under, md: E.toMd(ghost), key: ghost.key }]);
      return trying;
    } finally { trying = null; }
  }
  /** Tried: a block with `change` made at `range` of it. */
  function tryWords(el, range, change) {
    var copy = E.copyWith(el, range, change);
    if (copy) writeBlock(el.getAttribute("data-block"), E.toMd(copy));
  }
  window.addEventListener("pagehide", function () { settleFields(); flush(true); });
  window.addEventListener("pageshow", function (ev) { if (ev.persisted && leaving) { leaving = false; pump(); } }); // back from the page cache
  document.addEventListener("visibilitychange", function () { if (document.hidden) flush(false); });
  // By pagehide a reloading window no longer passes the page's messages on: beforeunload comes before that. It never asks
  // to stay: in Hermes Desktop that could keep the whole window from closing without a word.
  window.addEventListener("beforeunload", function () { settleFields(); flush(false); });
  if (live && hm.unsent) hm.unsent(function () {
    var entries = outbox.map(function (e) { return { cid: e.cid, via: e.via, ops: wireBatch(e), base: baseNow(e), tab: e.t.id }; }), n = cidN;
    var tried = triedEdits(), writes = function (id) { return tried.some(function (e) { return e.ops.some(function (o) { return o.block === id; }); }); };
    tried.forEach(function (e) { entries.push({ cid: PAGE + "." + (++n), via: e.via, ops: wireBatch(e), base: Math.min(e.base != null ? e.base : tab().rev, tab().rev), tab: tab().id }); });
    var el = focused && !composing && blockEl(focused.id), now = el ? mdOf(el) : null, b = el && blockOf(focused.id);
    if (b && !writes(focused.id) && now !== focused.saved && !(b.md === focused.saved && now === drawnMd(b))) {
      entries.push({ cid: PAGE + "." + (n + 1), via: focused.sug || mode === "suggest" ? "suggest" : "edit", ops: replaceOps(realIds[focused.id] || focused.id, now),
        base: Math.min(focused.base != null ? focused.base : tab().rev, tab().rev), tab: tab().id });
    }
    return entries.length ? [{ op: "doc.edit", args: { tab: tab().id, ops: [{ op: "batch", entries: entries }], base_rev: null } }] : null;
  });
  /** One block's new Markdown: an edit, or in Suggesting mode a proposal. */
  function writeBlock(id, mdText, opts) {
    var b = blockOf(id);
    if (!b) return Promise.resolve();
    if (trying) return enqueue(mode === "suggest" ? "suggest" : "edit", replaceOps(id, mdText), focused && focused.id === id ? focused.base : null);
    if (mdText.length > MAX_OP_CHARS) return writeLong(b, mdText, opts || {});
    if (mode === "suggest" && !(opts && opts.direct)) {
      var was = b.md;
      if (mdText === was && !sugFor(id).length) return Promise.resolve();
      return propose([{ op: "replace", block: id, md: mdText, was: focused && focused.id === id ? focused.was : was }]);
    }
    b.md = mdText;
    if (opts && opts.sug) return enqueue("suggest", [{ op: "replace", block: id, md: mdText }], null, { asBlock: true })
      .then(function (r) { return r && r.ok !== false ? { ok: true, sug: true, rev: r.rev } : r; });
    return edit([{ op: "replace", block: id, md: mdText }], opts && opts.base != null ? opts.base : tab().rev);
  }
  /** The caret, if it was in the block, goes to the end of its text. shortcut: also from its middle, until someone writes on there */
  function writeLong(b, mdText, opts) {
    var el = blockEl(b.id), ops = replaceOps(b.id, mdText), typing = !!el && el.contains(document.activeElement);
    if (focused && focused.id === b.id) { clearTimeout(focused.timer); focused = null; }
    if (opts.sug) return enqueue("suggest", ops).then(function (r) { return pull(true).then(function () { return r; }); });
    if (mode === "suggest" && !opts.direct) return propose(ops);
    b.md = ops[ops.length - 1].md;
    if (el) drawBlock(b, el);
    ops.forEach(function (o) { if (o.op === "insert") o.tmp = showNew(b.id, o.md); });
    if (typing) focusBlock(ops[0].tmp, true);
    return edit(ops, opts.base != null ? opts.base : tab().rev);
  }
  /** A block's Markdown as the person has it now: what they typed in it, or suggested for it. */
  function textOf(id) {
    var el = blockEl(id), mine = mode === "suggest" && sugFor(id).find(function (sg) { return sg.by === "user" && sg.kind === "replace"; });
    if (focused && focused.id === id && el && !el.hasAttribute("data-source")) return mdOf(el);
    return mine ? mine.md : (blockOf(id) || { md: "" }).md;
  }
  /** Another text for a block, made by a menu, a field or a grid, not typed in it: written and drawn at once. */
  function rewrite(id, next) {
    var b = blockOf(id), el = blockEl(id);
    if (!b) return;
    if (trying) { if (next !== textOf(id)) writeBlock(id, next); return; }
    if (next !== textOf(id)) {
      keepTyped();
      if (focused && focused.id === id) { clearTimeout(focused.timer); focused = null; }
      writeBlock(id, next);
    }
    if (el) { drawBlock(b, el); drawToc(); }
  }
  // A new block shows and takes the caret at once; its id comes back from the server a moment later.
  var realIds = {}, tmpWait = {};
  function settleId(tmp, real) {
    if (tmp === real) return; // an undone delete got its own id back
    realIds[tmp] = real;
    var b = blockOf(tmp), el = blockEl(tmp);
    if (b && !blockOf(real)) b.id = real; else if (b) tab().blocks.splice(indexOf(tmp), 1); // a read showed it already
    if (el && !blockEl(real)) { el.setAttribute("data-block", real); el.id = "blk-" + real; } else if (el && el !== blockEl(real)) { if (!(focused && focused.id === tmp)) el.remove(); else { var o = blockEl(real); o.remove(); el.setAttribute("data-block", real); el.id = "blk-" + real; } }
    if (focused && focused.id === tmp) focused.id = real;
    if (tmpWait[tmp]) { tmpWait[tmp](real); delete tmpWait[tmp]; }
  }
  function showNew(afterId, mdText, focusIt) { // a block here at once, under a tmp id until the server gives it one
    var tmp = { id: "tmp-" + Math.random().toString(36).slice(2, 10), md: mdText };
    tab().blocks.splice(afterId ? indexOf(afterId) + 1 : 0, 0, tmp);
    var tel = drawBlock(tmp), prev0 = afterId ? blockEl(afterId) : null;
    if (prev0) { var nx0 = prev0.nextSibling; while (nx0 && nx0.classList && nx0.classList.contains("sug-add")) nx0 = nx0.nextSibling; page.insertBefore(tel, nx0); }
    else page.insertBefore(tel, page.firstChild);
    if (focusIt) focusBlock(tmp.id, focusIt === "end");
    drawToc();
    return tmp.id;
  }
  function insertBlock(afterId, mdText, focusIt) {
    if (mode === "suggest" && !mdText && focusIt) { ghostLine(afterId); return Promise.resolve(); }
    if (mode !== "suggest" && realIds[afterId]) afterId = realIds[afterId];
    var ops = inserts(afterId, piecesOf(mdText));
    if (trying) return enqueue(mode === "suggest" ? "suggest" : "edit", ops);
    if (mode === "suggest") return propose(ops);
    ops.forEach(function (o) { o.tmp = showNew(afterId, o.md, focusIt); }); // several paragraphs too: the server splits them, a read then shows each
    var waiting = new Promise(function (res) { tmpWait[ops[0].tmp] = res; });
    edit(ops);
    return waiting;
  }
  /** One block becomes two, as ONE edit (the server takes both or neither): block `id` gets `mdText`, and a
   *  new block with `newMd` goes after `after` (id itself, or the block before it). Enter in a paragraph,
   *  leaving a list, lifting a list's first item, "---". base: the rev id's words were typed against. In Suggesting
   *  mode a block is never split: the new line stands in it (newLine), all of it one suggestion. */
  function splitBlock(id, mdText, after, newMd, focusIt, base) {
    var b = blockOf(id), el = blockEl(id);
    if (!b) return Promise.resolve();
    if (realIds[after]) after = realIds[after];
    b.md = mdText;
    if (el) drawBlock(b, el);
    var tmp = showNew(after, newMd, focusIt);
    var waiting = new Promise(function (res) { tmpWait[tmp] = res; });
    edit([{ op: "replace", block: id, md: mdText }, { op: "insert", after: after, md: newMd, tmp: tmp }], base != null ? base : tab().rev);
    return waiting;
  }
  function removeBlock(id) {
    if (mode === "suggest") return propose([{ op: "delete", block: id }]);
    var i = indexOf(id);
    if (i < 0) return Promise.resolve();
    if (tab().blocks.length === 1) { tab().blocks[0].md = ""; drawBlock(tab().blocks[0], blockEl(id)); return edit([{ op: "replace", block: id, md: "" }]); }
    var p = edit([{ op: "delete", block: id }]); // first: it notes where the block was
    tab().blocks.splice(i, 1);
    var el = blockEl(id); if (el) el.remove();
    drawToc();
    return p;
  }

  // ------------------------------------------------------------------ undo and redo
  // The page's own steps, newest last: a typing run (it ends at a pause), a block, table or chip action, a setting, a tab.
  // A block step holds its tab's blocks before and after (steps.js); any other says how it is taken back and made again
  // ({check, back, again}). Only the person's own edits are steps: what Hermes or another window changed since is left
  // alone, and a step that would write over it is refused and said. The browser's own undo is not used: it knows nothing
  // of blocks, and a redraw empties it.
  var STEPS_KEPT = 200, undoSteps = [], redoSteps = [], replaying = false, typingIn = null;
  var pieces = {}; // block id -> {whole, blocks}: what the server split a block's text into
  function endRun() { var last = undoSteps[undoSteps.length - 1]; if (last) last.typing = null; }
  function pushStep(step) {
    undoSteps.push(step);
    if (undoSteps.length > STEPS_KEPT) undoSteps.shift();
    redoSteps = [];
    kit.undoToastGone();
  }
  function noteStep(ops) {
    var t = tab(), from = wholeBlocks(t.known || t.blocks), to = window.docSteps.share(from, replayOps(from, [{ via: "edit", ops: ops }], realIds));
    if (!to) return;
    t.known = to;
    if (replaying) return;
    var last = undoSteps[undoSteps.length - 1];
    if (typingIn && last && last.typing === typingIn && last.tab === t.id) { last.to = to; redoSteps = []; return; }
    pushStep({ tab: t.id, from: from, to: to, typing: typingIn });
  }
  /** What was typed so far becomes a step of its own, before something else happens to the block (Enter, a menu, a press). */
  function keepTyped() {
    var f = focused, el = f && blockEl(f.id);
    if (el && !f.sug && mode === "edit" && !composing && !el.hasAttribute("data-source")) {
      var now = mdOf(el), b = blockOf(f.id);
      if (b && now !== f.saved && now !== drawnMd(b)) { typingIn = f.id; noteStep([{ op: "replace", block: f.id, md: now }]); typingIn = null; }
    }
    endRun();
  }
  if (live) document.addEventListener("pointerdown", keepTyped, true);
  /** A proposal is taken back by rejecting it. Typing on in one changes it: still that one step. */
  function noteProposal(ops, sent) {
    if (replaying) return;
    var last = undoSteps[undoSteps.length - 1], typed = ops.find(function (o) { return o.op === "replace" || o.key; }), of = typed && (typed.key || typed.block);
    if (of && ops.length === 1 && last && last.proposes === of) {
      var before = last.sent;
      last.ops = last.ops.map(function (o) { return (o.key || o.op === "replace" && o.block) === of ? typed : o; });
      last.sent = before.then(function (r0) { return sent.then(function (r) { return { suggestions: (r0 && r0.suggestions || []).concat(r && r.suggestions || []) }; }); });
      return;
    }
    var step = { tab: tab().id, proposes: of, ops: ops, sent: sent };
    step.check = function (redo) { return redo ? Promise.resolve(true) : step.sent.then(function (r) { step.ids = Array.from(new Set(r && r.suggestions || [])).filter(function (id) { return suggestions.some(function (sg) { return sg.id === id; }); }); return step.ids.length > 0; }); };
    step.back = function () {
      var el = blockEl(of), at = el ? caretOffset(el) : -1, under = ghost && ghost.key === of && ghost.under;
      if (el) el._drawn = el._from = null; // it holds what was typed
      if (under) dropGhost();
      focused = null;
      return Promise.all(step.ids.map(function (id) { return hm.doc.decide(id, "reject"); })).then(function () { return pull(true); })
        .then(function () { if (at >= 0) caretBack(of, at); else if (under) focusBlock(under, true); });
    };
    step.again = function () {
      var el = blockEl(of), before = el && el.contains(document.activeElement) ? el.textContent : null;
      step.sent = propose(step.ops);
      return step.sent.then(function (r) { if (before !== null) { typeOn(of, typed.op === "replace" && step.ops.find(function (o) { return o.block === of; }).md); caretAfterChange(el, before); } return r; });
    };
    pushStep(step);
  }
  /** A step on the doc's settings, a dropdown's options, a tab: held() says whether the doc still is as the step left it
   *  (undone: as it was before). */
  function noteOther(step) { if (trying) return; step.tab = step.tab || tab().id; pushStep(step); }
  function wholeBlocks(list) { // a step's blocks as the doc has them now: the ids and the pieces the server made since
    return [].concat.apply([], list.map(function (b) {
      var id = realIds[b.id] || b.id, split = pieces[id];
      return split && s(split.whole) === s(b.md) ? split.blocks : [id === b.id ? b : { id: id, md: b.md }];
    }));
  }
  var stepping = Promise.resolve();
  function takeStep(redo) {
    if (!live) return;
    stepping = stepping.then(function () { return stepOnce(redo); }).catch(function (e) { replaying = false; toastError(e); });
  }
  async function stepOnce(redo) {
    if (mode === "view" || showingPast() || composing) return;
    slash.close(); closePopover(); kit.undoToastGone();
    if (focused) { save(false); endRun(); }
    if (ghost) saveGhost();
    var step = (redo ? redoSteps : undoSteps).pop();
    if (!step) return;
    if (step.tab !== tab().id) {
      var i = tabs.findIndex(function (t) { return t.id === step.tab; });
      if (i < 0) return kit.toast(T.undoChanged);
      goTab(i);
      await pull(true);
    }
    var done;
    if (step.from) {
      // shortcut: a text the server is still splitting, or a block it has not named, waits for its answer (offline: until then)
      if (outbox.some(splits) || (redo ? step.to : step.from).some(function (b) { return /^tmp-/.test(realIds[b.id] || b.id); })) {
        await Promise.all(outbox.map(function (e) { return e.promise; }));
        await pull(true);
      }
      done = takeBlocks(wholeBlocks(redo ? step.from : step.to), wholeBlocks(redo ? step.to : step.from));
    } else {
      done = await step.check(redo);
      replaying = true;
      try { if (done) await (redo ? step.again() : step.back()); } finally { replaying = false; }
    }
    if (!done) return kit.toast(T.undoChanged); // that step is over; the one before it can still be undone
    (redo ? undoSteps : redoSteps).push(step);
  }
  /** The tab's blocks from one state to the other, and the caret where they differ. false: someone changed them since. */
  function takeBlocks(from, to) {
    var ops = window.docSteps.between(from, to, tab().blocks);
    if (!ops) return false;
    if (!ops.length) return true;
    var first = ops.find(function (o) { return o.op !== "delete"; }), id = first && (first.block || first.tmp), old = id && blockEl(id), before = old ? old.textContent : "";
    replaying = true;
    edit(ops, tab().rev); // before the page's own blocks change: it notes where they were
    replaying = false;
    tab().blocks = replayOps(tab().blocks, [{ via: "edit", ops: ops }], realIds);
    if (focused && (!blockOf(focused.id) || focused.id !== id)) { clearTimeout(focused.timer); focused = null; }
    if (focused) focused.sug = false;
    patch(true);
    var el = id && blockEl(id);
    if (!el) return true;
    if (first.op !== "move" && el.getAttribute("contenteditable") === "true") { el.focus({ preventScroll: true }); caretAfterChange(el, before); }
    if (!onScreen(el)) el.scrollIntoView({ block: "center" });
    return true;
  }
  /** The caret right behind what differs in a block now from the text it had before. */
  function caretAfterChange(el, before) {
    var now = el.textContent, tail = 0;
    while (tail < now.length && tail < before.length && now[now.length - 1 - tail] === before[before.length - 1 - tail]) tail++;
    caretAtOffset(el, now.length - tail);
  }
  /** "Deleted · Undo" under what a menu removed. */
  function offerUndo(message) { kit.undoToast(message, T.undo, function () { takeStep(false); }); }
  document.addEventListener("keydown", function (e) {
    var key = e.key.toLowerCase();
    if (!live || !(e.ctrlKey || e.metaKey) || e.altKey || (key !== "z" && key !== "y")) return;
    if (e.isComposing || e.target.closest && e.target.closest("input, textarea, select")) return; // a field's own undo
    e.preventDefault();
    takeStep(key === "y" || e.shiftKey);
  });
  page.addEventListener("beforeinput", function (e) { // the browser's own undo (its menu, a mouse's side button)
    if (!/^history(Undo|Redo)$/.test(e.inputType) || e.target.closest && e.target.closest("textarea, input")) return;
    e.preventDefault();
    takeStep(e.inputType === "historyRedo");
  });

  // ------------------------------------------------------------------ editing a block in place
  function focusBlock(id, atEnd) {
    var el = blockEl(id);
    if (!el) return;
    var target = el.getAttribute("contenteditable") === "true" ? el : el.querySelector("[contenteditable=plaintext-only]");
    if (!target) return;
    target.focus({ preventScroll: false });
    if (!focused) focused = track(id, el); // it had the focus all along: no event said so
    var leaf = atEnd ? lastLeaf(target) : firstLeaf(target);
    E.placeCaret(leaf || target, atEnd);
  }
  /** The caret back where it stood before a bar or a menu took the keys. */
  function caretBack(id, at) {
    focusBlock(id, true);
    var el = blockEl(id);
    if (el && at >= 0 && el.contains(document.activeElement)) caretAtOffset(el, at);
  }
  function firstLeaf(el) { var n = el.querySelector("h1,h2,h3,h4,h5,h6,p,li,td,th,code") || el; return n; }
  function lastLeaf(el) { var all = el.querySelectorAll("h1,h2,h3,h4,h5,h6,p,li,td,th,code"); return all.length ? all[all.length - 1] : el; }
  function currentBlockEl() {
    var r = E.caretRange(); if (!r) return null;
    var n = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentNode;
    return n && n.closest ? n.closest(".doc-blk[data-block]") : null;
  }
  function drawnMd(b) { return isWidget(b.md) ? null : mdOf(drawBlock(b, h("div"))); } // the block as drawn, read back
  function mdOf(el) {
    var src = el.querySelector("textarea.doc-src");
    if (src) return src.fenced ? src.fenced(src.value) : src.value;
    if (el.classList.contains("is-widget")) return (blockOf(el.getAttribute("data-block")) || { md: "" }).md; // drawn, not typed in: a press on its buttons makes it the focused block
    var code = el.querySelector("[contenteditable=plaintext-only]");
    if (code) {
      var b = blockOf(el.getAttribute("data-block")), m = /^(`{3,}|~{3,})(.*)/.exec(s(el._as || b && b.md)) || [0, "```", ""];
      var body = code.textContent.replace(/\n$/, ""), fence = E.fenceFor(body, m[1]);
      return fence + m[2] + "\n" + body + "\n" + fence;
    }
    return E.toMd(el);
  }
  /** Other marks for the block being typed in ("# " made it a heading): drawn at once, saved with its next save. In
   *  Suggesting mode the doc's own text stays: what is drawn becomes the suggestion. */
  function drawAs(id, el, text) {
    var b = blockOf(id);
    if (mode !== "suggest") b.md = text;
    drawnAs = id; // plain, though it is suggested already
    drawBlock({ id: id, md: text }, el);
    drawnAs = null;
    el._as = text;
  }
  /** Suggesting mode: `text`, just suggested for the block, is what stands in it, and it is typed on in. */
  function typeOn(id, text) {
    var el = blockEl(id);
    drawAs(id, el, text);
    focusBlock(id, true);
    focused.saved = mdOf(el);
  }
  /** Suggesting mode: `line` is where the caret goes on, a line of the same block. */
  function newLine(el, line) {
    if (!line.textContent && !line.querySelector("img,[data-md]")) line.innerHTML = "<br>";
    E.placeCaret(line, false);
    scheduleSave(el);
  }
  // The block being typed in: saved (its words as last handed to the outbox), timer (a save waiting for a
  // pause), base (the rev its words were typed against: Hermes' change to it after that is a conflict, never
  // overwritten), sug (Hermes changed it: the words typed here go to the person's suggestion on it), theirs
  // (Hermes' text then), was (the doc's text a suggestion typed here is made on). Words handed to the outbox stay there until the server takes them.
  function track(id, el) { return { id: id, el: el, saved: (blockOf(id) || {}).md, was: (blockOf(id) || {}).md, timer: null, base: tab().rev, sug: false, theirs: null }; }
  var composing = false; // an IME composition: the block it is in is not touched until it ends
  page.addEventListener("compositionstart", function () { composing = true; });
  page.addEventListener("compositionend", function () { composing = false; });
  function pendingFor(id) { // an edit of this block still in the outbox
    return outbox.some(function (e) { return e.ops.some(function (o) { return (realIds[o.block] || o.block) === id || o.tmp === id || realIds[o.tmp] === id; }); });
  }
  function dirty(f, el) { return !!(f.timer || f.sug || composing || pendingFor(f.id) || (el && mdOf(el) !== f.saved)); }
  // The server is told at once, and every 1.5 s for as long as the block has words not saved yet (typing,
  // a save waiting or on its way), which block that is: Hermes' edit of it is refused, and Hermes told, until
  // the save (store.typing_set, held 4 s). A race the ping loses is the save's conflict (conflicted): the
  // words stay, as a suggestion on Hermes' text, and the page says so.
  var typed = {}, typingTimer = null;
  function typingPing(id) {
    var real = realIds[id] || id, now = Date.now();
    if (!live || !hm.typing || /^tmp-/.test(real) || now - (typed[real] || 0) < 1000) return;
    typed[real] = now;
    hm.typing([real]).catch(function () {});
  }
  function typingTick() {
    var f = focused, el = f && blockEl(f.id);
    if (!f || !el || !dirty(f, el)) { clearInterval(typingTimer); typingTimer = null; return; }
    typingPing(f.id);
  }
  // A save waits for a pause in the typing (SAVE_PAUSE), but never longer than SAVE_MAX after the first key
  // not saved: someone typing on and on is saved every 2 s, not only when they stop.
  var SAVE_PAUSE = 700, SAVE_MAX = 2000;
  function scheduleSave(el) {
    var id = el.getAttribute("data-block"), now = Date.now();
    typingPing(id);
    if (!typingTimer) typingTimer = setInterval(typingTick, 1500);
    if (!focused || focused.id !== id) focused = track(id, el);
    if (!focused.first) focused.first = now;
    focused.last = now;
    clearTimeout(focused.timer);
    focused.timer = setTimeout(function () {
      var paused = focused && Date.now() - focused.last >= SAVE_PAUSE - 50;
      save(false);
      if (paused) endRun(); // the next key starts another step
    }, Math.max(0, Math.min(SAVE_PAUSE, focused.first + SAVE_MAX - now)));
  }
  function save(final) {
    if (!focused) return Promise.resolve();
    var f = focused, el = blockEl(f.id);
    clearTimeout(f.timer); f.timer = null; f.first = 0;
    if (!el) return Promise.resolve();
    var now = mdOf(el);
    if (now === f.saved) return Promise.resolve();
    // Words that read back as the block's Markdown drawn again are no edit: a focus, a click, a pick for a
    // comment never write (a Markdown spelling the editor writes differently stays as the server has it).
    var b0 = blockOf(f.id);
    if (b0 && b0.md === f.saved && now === drawnMd(b0)) return Promise.resolve();
    f.saved = now; // in the outbox now: kept and sent until the server takes it (a block Hermes removed comes back: repairOps)
    typingIn = f.id;
    var p = writeBlock(f.id, now, f.sug ? { sug: true } : { base: f.base });
    typingIn = null;
    if (final) redrawOne(f.id);
    return p.then(function (r) {
      if (r && !r.sug && saveOutcome(r) === "ok" && mode !== "suggest") f.base = r.rev; // the next save is checked from here
    });
  }
  function redrawOne(id) { var b = blockOf(id), el = blockEl(id); if (b && el && !(focused && focused.id === id)) { drawBlock(b, el); drawToc(); } }
  function commit() {
    if (!focused) return;
    var f = focused;
    save(false);
    endRun();
    focused = null;
    if (f.sug) { var b0 = blockOf(f.id); if (b0 && f.theirs != null) b0.md = f.theirs; pull(true); } // now it shows Hermes' text and the person's suggestion on it
    redrawOne(f.id);
    sendView();
  }
  // Notion's hint on the empty line being typed in
  function markEmpty(el, on) {
    // an empty heading always says what it is (Heading 2), a line being typed in only while it has the caret
    var empty = (on || /^H[1-6]$/.test((el.firstElementChild || {}).tagName)) && !el.textContent.trim() && !el.querySelector("img,[data-md],table,hr,pre");
    el.classList.toggle("is-empty", !!empty);
    if (empty) el.setAttribute("data-ph", /^H[1-6]$/.test((el.firstElementChild || {}).tagName) ? el.firstElementChild.tagName.replace("H", T.h1.replace(/1$/, "")) : T.typeHint);
  }
  page.addEventListener("focusin", function (e) {
    var el = e.target.closest && e.target.closest(".doc-blk[data-block]");
    if (!el || el.hasAttribute("data-source")) return;
    markEmpty(el, true);
    if (focused && focused.id !== el.getAttribute("data-block")) commit();
    if (!focused) focused = track(el.getAttribute("data-block"), el);
    sendView();
  });
  page.addEventListener("focusout", function (e) {
    var el = e.target.closest && e.target.closest(".doc-blk[data-block]");
    if (el) markEmpty(el, false);
    setTimeout(function () {
      if (!el || !focused || focused.id !== el.getAttribute("data-block")) return;
      // the page itself left (a press in Hermes): the block keeps its caret for when the page is back
      if (!document.hasFocus() || el.contains(document.activeElement) || floating()) return;
      commit();
    }, 0);
  });
  function floating() { return [selBar, slash.el, popover, dlg && dlg.el, links.el()].some(function (x) { return x && !x.hidden && x.contains(document.activeElement); }); }
  // Questions are asked in the page itself: the viewer's frame is sandboxed, where prompt() and confirm() do nothing.
  var dlg = null;
  function closeDlg(v) {
    if (!dlg) return;
    var d = dlg; dlg = null;
    d.el.remove(); document.removeEventListener("mousedown", d.out, true);
    d.done(v);
  }
  /** An answer that comes later, waited for like a promise's; what waits runs at once: a page that goes has no next turn. */
  function laterAnswer() {
    var waiting = [], given = false, answer, uses = [];
    return {
      /** What waits, run with a value not given yet (while trying): it still waits. */
      tryWith: function (value) { uses.forEach(function (use) { use(value); }); },
      give: function (value) { given = true; answer = value; waiting.splice(0).forEach(function (run) { run(value); }); },
      then: function (use) {
        var next = laterAnswer();
        uses.push(function (value) { var made = use(value); if (made && made.then) made.then(next.tryWith); else next.tryWith(made); });
        function run(value) { var made = use(value); if (made && made.then) made.then(next.give); else next.give(made); }
        if (given) run(answer); else waiting.push(run);
        return next;
      }
    };
  }
  /** ask(label, value) -> the text typed (null when left); ask(label) -> true or false; ask(label, undefined, yes,
   *  other) -> true, "other" (a second answer) or false. A press elsewhere takes the text typed; Escape and Cancel drop it. */
  function ask(label, value, yes, other) {
    var answer = laterAnswer();
    if (trying) { answer.give(null); return answer; } // a question the answer tried would lead to: left as it opens
    closeDlg(null);
    var text = value !== undefined, none = text ? null : false;
    var input = text ? h("input", { type: "text", "class": "doc-dlg-in", value: value || "", "aria-label": label }) : null;
    var ok = h("button", { type: "button", "class": "doc-src-done", text: yes || T.ok });
    var no = h("button", { type: "button", "class": "doc-data-cancel", text: T.cancel });
    var alt = other ? h("button", { type: "button", "class": "doc-data-cancel", text: other, onclick: function () { closeDlg("other"); } }) : null;
    var el = h("div", { "class": "doc-dlg", role: "dialog", "aria-label": label }, [h("div", { "class": "doc-dlg-q", text: label }), input, h("div", { "class": "doc-dlg-bar" }, [no, alt, ok])]);
    var finish = function () { closeDlg(text ? input.value.trim() || null : true); };
    ok.addEventListener("click", finish);
    no.addEventListener("click", function () { closeDlg(none); });
    el.addEventListener("keydown", function (e) {
      e.stopPropagation();
      if (e.key === "Enter") { e.preventDefault(); finish(); }
      else if (e.key === "Escape") { e.preventDefault(); closeDlg(none); }
    });
    var leave = function () { if (input && input.value !== input.defaultValue) finish(); else closeDlg(none); };
    var out = function (e) { if (!el.contains(e.target)) leave(); };
    dlg = { el: el, done: answer.give, out: out, leave: leave, tryTyped: function () { if (input && input.value !== input.defaultValue && input.value.trim()) answer.tryWith(input.value.trim()); } };
    document.body.appendChild(el);
    setTimeout(function () { if (dlg && dlg.el === el) document.addEventListener("mousedown", out, true); }, 0);
    (input || ok).focus(); if (input) input.select();
    return answer;
  }
  page.addEventListener("input", function (e) {
    var el = e.target.closest && e.target.closest(".doc-blk[data-block]");
    if (!el || el.hasAttribute("data-source")) return;
    el.removeAttribute("data-empty");
    markEmpty(el, true);
    links.close();
    if (slash.open) slash.update();
    else if (slashTyped(el)) slash.show(el, slashTyped(el));
    else shortcuts(el);
    scheduleSave(el);
  });

  // Markdown shortcuts at the start of a paragraph: "# ", "- ", "1. ", "[] ", "> ".
  function shortcuts(el) {
    var p = el.firstElementChild;
    if (!p || el.children.length !== 1 || p.tagName !== "P") return;
    var t = p.textContent.replace(/\u00a0/g, " "), m = /^(#{1,3}|[-*]|1\.|\[\s?\]|>) $/.exec(t.slice(0, 5).replace(/^(\S+ ).*$/, "$1"));
    if (!m || !E.caretRange() || t.indexOf(m[0]) !== 0) return;
    var r = E.caretRange(); if (r.startContainer.textContent.slice(0, r.startOffset).replace(/\u00a0/g, " ") !== m[0]) return;
    var rest = E.inlineMd(p).replace(/^(\\?#{1,3}|\\?[-*]|1\\?\.|\\\[\s?\\\]|>)(\s|&nbsp;)+/, "");
    var k = m[1], newMd = /^#/.test(k) ? k + " " + (rest || "") : k === "-" || k === "*" ? "- " + rest : k === "1." ? "1. " + rest : k === ">" ? "> " + rest : "- [ ] " + rest;
    var id = el.getAttribute("data-block");
    keepTyped();
    drawAs(id, el, newMd);
    if (!rest) { // nothing typed yet: the empty heading, item or quote still needs a line for the caret
      var q = el.querySelector("blockquote");
      if (q && !q.firstChild) q.innerHTML = "<p><br></p>";
      var leaf = firstLeaf(el);
      if (leaf !== el && leaf.tagName !== "LI" && !leaf.textContent) leaf.innerHTML = "<br>";
    }
    focusBlock(id, true);
    if (rest) caretAtOffset(el, 0); // before the words it was typed before
    scheduleSave(el);
  }

  // "/" typed at the start of a block or after a space opens the block menu
  function slashTyped(el) {
    var r = E.caretRange();
    if (!r || !r.collapsed || r.startContainer.nodeType !== 3) return false;
    var before = r.startContainer.nodeValue.slice(0, r.startOffset);
    before = before.replace(/\u00a0/g, " ");
    if (/(^|\s):[a-z_]{2}$/.test(before)) return ":"; // two letters after it: before that it is a colon
    var m = /(^|\s)([\/@])$/.exec(before);
    return m && !(m[2] === "/" && cellOf(r.startContainer)) ? m[2] : false; // a block does not fit in a cell, a chip does
  }
  function liOf(n) { n = n && (n.nodeType === 1 ? n : n.parentNode); return n && n.closest ? n.closest("li") : null; }
  function containerOf(n, el) {
    n = n && (n.nodeType === 1 ? n : n.parentNode);
    while (n && n.parentNode !== el && n !== el) n = n.parentNode;
    return n === el ? null : n;
  }
  function editableNeighbour(id, dir) {
    var i = indexOf(id) + dir;
    while (i >= 0 && i < tab().blocks.length) { var b = tab().blocks[i]; if (editable(b)) return b; i += dir; }
    return null;
  }
  page.addEventListener("keydown", function (e) {
    var el = e.target.closest && e.target.closest(".doc-blk[data-block]");
    if (!el || !live || el.hasAttribute("data-source")) return; // the source box is a plain text field
    var id = el.getAttribute("data-block"), b = blockOf(id);
    if (!b) return;
    if (slash.open && slash.key(e)) return;
    var r = E.caretRange(), code = el.querySelector("[contenteditable=plaintext-only]");
    if (focused && focused.sug && focused.id === id && (e.key === "Enter" || e.key === "Tab" || (e.key === "Backspace" && r && r.collapsed && E.caretAt(el, false)))) {
      e.preventDefault(); // the block holds the person's suggestion on Hermes' text: typed on, never split or merged
      if (e.key === "Enter") document.execCommand("insertLineBreak");
      return;
    }
    var cell = r && cellOf(r.startContainer), command = e.ctrlKey || e.metaKey, box0;
    if (!cell && blocks.key(e, el)) return;
    if (!cell && r && (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey))) {
      e.preventDefault(); box0 = el.getBoundingClientRect(); blockMenu(id, box0.left, (r.getClientRects()[0] || box0).bottom + 4); return;
    }
    if (e.key === "Enter" && command && e.altKey) {
      e.preventDefault();
      var toggle = r && (r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentNode).closest(".toggle");
      if (toggle) blocks.openToggle(toggle, !toggle.classList.contains("is-open")); else if (blocks.levelOf(el)) blocks.fold(id);
      return;
    }
    if (e.key === "Enter" && command && code) { e.preventDefault(); commit(); insertBlock(id, "", "start"); return; }
    var piece = e.key === "Enter" && e.altKey && r && pieceBefore(r);
    if (piece && piece.matches(".chip")) { e.preventDefault(); chipMenu(piece); return; }
    if (e.key === "Enter" && e.altKey && linkAt(r)) { e.preventDefault(); openLink(linkAt(r).getAttribute("href")); return; }
    if (e.key === "Enter" && blocks.isFolded(id)) blocks.fold(id); // the new line would be under it, out of sight
    if (code) { // a code block: lines are its own; Escape leaves it, and so do the arrows at its ends
      var out = !command && !e.shiftKey && (e.key === "ArrowDown" && E.caretAt(code, true) ? 1 : e.key === "ArrowUp" && E.caretAt(code, false) ? -1 : 0), beside = out && blocks.neighbour(id, out);
      if (beside) { e.preventDefault(); commit(); blocks.enter(beside, out < 0); return; }
      if (e.key === "Escape") { e.preventDefault(); code.blur(); }
      return;
    }
    if (e.key === "Enter" || e.key === "Tab" || (e.ctrlKey || e.metaKey) && /^[biukx]$/i.test(e.key)) keepTyped();
    var li = r && liOf(r.startContainer);
    if (cell && tables.key(e, cell)) return;
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && /^[biu]$/i.test(e.key)) {
      e.preventDefault(); format({ b: "bold", i: "italic", u: "underline" }[e.key.toLowerCase()]); return;
    }
    // Strikethrough is Ctrl+Shift+X, as in the sheet; Ctrl+S saves the block now (as the sheet's does), never a browser save
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "x") { e.preventDefault(); format("strikeThrough"); return; }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "s") { e.preventDefault(); save(false); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); makeLink(); return; }
    if (e.key === "Escape") { e.preventDefault(); el.blur(); commit(); return; }
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      var list = tab().blocks, at = indexOf(id), up = e.key === "ArrowUp";
      if (up ? at < 1 : at >= list.length - 1) return;
      moveBlock(id, up ? (at > 1 ? list[at - 2].id : null) : list[at + 1].id); focusBlock(id, true);
      return;
    }
    if (e.key === "F10" && e.shiftKey && cell) { e.preventDefault(); var cr = cell.getBoundingClientRect(); tables.menu(cell, cr.left + 12, cr.bottom + 4); return; }
    if (e.key === "Tab" && cell) { e.preventDefault(); tables.moveCell(cell, e.shiftKey ? -1 : 1); return; }
    if (e.key === "Tab" && li) { e.preventDefault(); e.shiftKey ? outdent(li) : indent(li); scheduleSave(el); return; }
    if (e.key === "Enter" && e.shiftKey) { e.preventDefault(); document.execCommand("insertLineBreak"); return; }
    if (e.key === "Enter" && command && li && li.querySelector(":scope > input")) { e.preventDefault(); li.querySelector(":scope > input").click(); return; }
    if (e.key === "Enter") {
      var ask = /^@hermes\b\s*([\s\S]+)$/i.exec(el.textContent.trim());
      if (ask && !li && !cell) { e.preventDefault(); askHere(id, ask[1].trim()); return; }
      if (cell) { e.preventDefault(); tables.moveCellDown(cell); return; }
      e.preventDefault();
      if (li) return enterInItem(el, li);
      return enterInBlock(el);
    }
    if (e.key === "Backspace" && r && r.collapsed) {
      if (E.caretAt(li || el, false)) keepTyped();
      if (li && E.caretAt(li, false) && !li.previousElementSibling && li.parentNode.parentNode === el) { e.preventDefault(); liftItem(el, li); return; }
      if (cell || li) return;
      var c0 = containerOf(r.startContainer, el) || el;
      if (!E.caretAt(c0, false)) return;
      e.preventDefault();
      if (c0 !== el && c0.previousElementSibling) { e.preventDefault(); joinLines(el, c0); return; } // a line of a suggestion: with the one above it
      if (c0.tagName === "BLOCKQUOTE" && mode === "suggest") { drawAs(id, el, E.toMd(c0)); focusBlock(id, false); scheduleSave(el); return; }
      if (c0.tagName === "BLOCKQUOTE") { keepTyped(); rewrite(id, E.toMd(c0)); focusBlock(id, false); return; } // a quote, a callout, a toggle: its words alone
      if (/^H[1-6]$/.test(c0.tagName)) { keepTyped(); drawAs(id, el, E.wordsMd(c0)); focusBlock(id, false); scheduleSave(el); return; }
      if (el.textContent.trim() === "" && !el.querySelector("img,[data-md]") && tab().blocks.length > 1) {
        var prevB = editableNeighbour(id, -1); focused = null;
        removeBlock(id); if (prevB) focusBlock(prevB.id, true); return;
      }
      mergeUp(el, b);
      return;
    }
    if ((e.key === "ArrowUp" || e.key === "ArrowLeft") && r && r.collapsed && !cell && (e.key === "ArrowUp" ? E.caretLine(el, false) : E.caretAt(el, false))) {
      var p = blocks.neighbour(id, -1); if (p) { e.preventDefault(); commit(); blocks.enter(p, true); }
      return;
    }
    if ((e.key === "ArrowDown" || e.key === "ArrowRight") && r && r.collapsed && !cell && (e.key === "ArrowDown" ? E.caretLine(el, true) : E.caretAt(el, true))) {
      var n = blocks.neighbour(id, 1); if (n) { e.preventDefault(); commit(); blocks.enter(n, false); }
    }
  });
  function enterInBlock(el) {
    var id = el.getAttribute("data-block"), r = E.caretRange();
    if (!r || !el.contains(r.startContainer)) { // no caret in it (a block just made, a click beside it): Enter goes at its end
      E.placeCaret(el.firstElementChild || el, true); r = E.caretRange();
      if (!r) return;
    }
    var c0 = containerOf(r.startContainer, el) || el;
    if (c0.tagName === "BLOCKQUOTE") return enterInQuote(el, c0, r);
    var line = el.textContent.trim(), next = h("p");
    if (mode === "suggest" && /^-{3,}$/.test(c0.textContent.trim())) { c0.replaceWith(h("hr"), next); return newLine(el, next); }
    if (/^(```|~~~)\s*[\w+#.-]*$/.test(line) || /^-{3,}$/.test(line)) { // "```" or "---" then Enter
      var base0 = focused && focused.id === id ? focused.base : null;
      if (/^-{3,}$/.test(line)) { focused = null; splitBlock(id, "---", id, "", "start", base0); return; } // the rule and the line after it: one edit
      var fence = line + "\n\n" + line.slice(0, 3);
      drawAs(id, el, fence); writeBlock(id, fence); focusBlock(id, false);
      return;
    }
    if (mode === "suggest") {
      next.appendChild(E.splitAtCaret(c0));
      if (!c0.textContent && !c0.querySelector("img,[data-md]")) c0.innerHTML = "<br>";
      if (c0 === el) el.appendChild(next); else c0.after(next);
      return newLine(el, next);
    }
    if (E.caretAt(c0, false) && c0.textContent.trim()) { // at the start: a new empty block above
      var prev = indexOf(id) > 0 ? tab().blocks[indexOf(id) - 1].id : null;
      insertBlock(prev, "", null).then(function () { focusBlock(id, false); });
      return;
    }
    var frag = E.splitAtCaret(c0);
    var tmp = h("p"); tmp.appendChild(frag);
    var after = E.wordsMd(tmp);
    var now = mdOf(el), base = focused && focused.id === id ? focused.base : null;
    focused = null;
    splitBlock(id, now, id, after, "start", base); // its first part and the new block: one edit
  }
  /** Enter in a quote, a callout or a toggle: another paragraph of it; on an empty line it goes on after it. */
  function enterInQuote(el, quote, r) {
    var line = containerOf(r.startContainer, quote) || quote.lastElementChild, next = h("p");
    if (line && line.tagName === "PRE") { document.execCommand("insertText", false, "\n"); return; }
    if (line && !line.classList.contains("toggle-title") && !line.textContent.trim() && !line.querySelector("img,[data-md]")) {
      var id = el.getAttribute("data-block"), base = focused && focused.id === id ? focused.base : null, rest = h("blockquote");
      while (line.nextSibling) rest.appendChild(line.nextSibling);
      line.remove();
      if (mode === "suggest") {
        if (E.toMd(rest)) quote.after(rest); else quote.after(line);
        if (!quote.childElementCount) quote.remove();
        return newLine(el, rest.parentNode ? rest.firstElementChild : line);
      }
      var after = E.toMd(rest) ? E.toMd(h("div", {}, [rest])) : "";
      focused = null;
      splitBlock(id, mdOf(el), id, after, "start", base); // what is above the line and what follows it: one edit
      return;
    }
    if (line) next.appendChild(E.splitAtCaret(line));
    if (!next.textContent && !next.querySelector("img,[data-md]")) next.innerHTML = "<br>";
    if (line && !line.firstChild) line.innerHTML = "<br>";
    if (line) line.after(next); else quote.appendChild(next);
    if (quote.classList.contains("toggle")) blocks.openToggle(quote, true);
    E.placeCaret(next, false);
    scheduleSave(el);
  }
  function enterInItem(el, li) {
    var list = li.parentNode, task = li.classList.contains("task") || !!li.querySelector(":scope > input");
    if (!li.textContent.trim() && !li.querySelector("ul,ol,img,[data-md]")) { // an empty item: leave the list
      var nested = list.parentNode.closest && list.parentNode.closest("li");
      if (nested) { outdent(li); scheduleSave(el); return; }
      if (list.parentNode.tagName === "BLOCKQUOTE" || mode === "suggest") { // the list alone is left, not the quote around it
        var line = h("p", { html: "<br>" });
        list.after(line); li.remove(); if (!list.children.length) list.remove();
        E.placeCaret(line, false); scheduleSave(el); return;
      }
      li.remove();
      if (!list.children.length) list.remove();
      var id = el.getAttribute("data-block"), now = mdOf(el), base = focused && focused.id === id ? focused.base : null;
      focused = null;
      if (!s(now)) { drawAs(id, el, ""); writeBlock(id, ""); focusBlock(id, false); return; }
      splitBlock(id, now, id, "", "start", base); // the list and the line after it: one edit
      return;
    }
    var sub = Array.prototype.filter.call(li.children, function (c) { return c.tagName === "UL" || c.tagName === "OL"; });
    sub.forEach(function (x) { x.remove(); });
    var frag = E.splitAtCaret(li);
    var nl = document.createElement("li");
    if (task) { nl.className = "task"; var cb = document.createElement("input"); cb.type = "checkbox"; nl.appendChild(cb); }
    var rest = h("span"); rest.appendChild(frag);
    rest.querySelectorAll("input[type=checkbox]").forEach(function (x) { x.remove(); });
    while (rest.firstChild) nl.appendChild(rest.firstChild);
    if (!nl.textContent) nl.appendChild(document.createElement("br"));
    sub.forEach(function (x) { nl.appendChild(x); });
    li.after(nl);
    var rr = document.createRange(); rr.setStart(nl, task ? 1 : 0); rr.collapse(true);
    var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(rr);
    scheduleSave(el);
  }
  function indent(li) {
    var prev = li.previousElementSibling; if (!prev) return;
    var list = li.parentNode, sub = Array.prototype.find.call(prev.children, function (c) { return c.tagName === list.tagName; });
    if (!sub) { sub = document.createElement(list.tagName); prev.appendChild(sub); }
    sub.appendChild(li);
    E.placeCaret(li, true);
  }
  function outdent(li) {
    var list = li.parentNode, parentLi = list.parentNode.closest && list.parentNode.closest("li");
    if (!parentLi) return;
    var after = []; var n = li.nextElementSibling; while (n) { after.push(n); n = n.nextElementSibling; }
    parentLi.after(li);
    if (after.length) { var sub = document.createElement(list.tagName); after.forEach(function (x) { sub.appendChild(x); }); li.appendChild(sub); }
    if (!list.children.length) list.remove();
    E.placeCaret(li, true);
  }
  function liftItem(el, li) { // the first item, Backspace at its start: it becomes a paragraph above the list
    var id = el.getAttribute("data-block"), tmp = h("p");
    Array.prototype.slice.call(li.childNodes).forEach(function (c) { if (!(c.nodeType === 1 && (c.tagName === "INPUT" || c.tagName === "UL" || c.tagName === "OL"))) tmp.appendChild(c); });
    var lead = E.wordsMd(tmp), list = li.parentNode;
    if (mode === "suggest") { list.before(tmp); li.remove(); if (!list.children.length) list.remove(); return newLine(el, tmp); }
    li.remove();
    var rest = list.children.length ? mdOf(el) : "", base = focused && focused.id === id ? focused.base : null;
    focused = null;
    var prev = indexOf(id) > 0 ? tab().blocks[indexOf(id) - 1].id : null;
    if (rest) { splitBlock(id, rest, prev, lead || "", "start", base); } // the list's rest and the paragraph above it: one edit
    else { drawAs(id, el, lead); writeBlock(id, lead); focusBlock(id, false); }
  }
  function mergeUp(el, b) {
    var p = editableNeighbour(b.id, -1);
    if (!p || indexOf(p.id) !== indexOf(b.id) - 1) return;
    var pa = md.parse(p.md), ca = md.parse(mdOf(el));
    if (!pa.length || !(pa[pa.length - 1].t === "p" || pa[pa.length - 1].t === "h") || ca.length !== 1 || ca[0].t !== "p") return;
    var pel = blockEl(p.id), offset = pel.textContent.length, mine = E.inlineMd(el.firstElementChild || el).trim();
    var look = lineLook(pa[0]), merged = lineMd((look.align || look.spacing ? lineMd(p.md, PLAIN_LINE) : p.md.replace(/\s+$/, "")) + mine, look);
    focused = null;
    var id = b.id;
    if (mode === "suggest") { // the doc itself stays as it is
      propose([{ op: "replace", block: p.id, md: merged }, { op: "delete", block: id }]);
      typeOn(p.id, merged); caretAtOffset(pel, offset);
      return;
    }
    tab().blocks.splice(indexOf(id), 1); el.remove();
    p.md = merged; drawBlock(p, pel);
    edit([{ op: "replace", block: p.id, md: merged }, { op: "delete", block: id }]);
    pel.focus(); caretAtOffset(pel, offset);
  }
  /** A line of a block and the one above it become one, the caret where they meet. */
  function joinLines(el, line) {
    var above = line.previousElementSibling, words = lastLeaf(above), at = document.createRange();
    if (/^(HR|PRE|TABLE)$/.test(above.tagName)) { if (above.tagName === "HR") { above.remove(); scheduleSave(el); } return; }
    if (words.lastChild && words.lastChild.nodeName === "BR") words.lastChild.remove();
    at.selectNodeContents(words); at.collapse(false);
    var node = at.startContainer, offset = at.startOffset;
    while (line.firstChild) words.appendChild(line.firstChild);
    line.remove();
    if (!words.firstChild) words.innerHTML = "<br>";
    getSelection().collapse(node, offset);
    scheduleSave(el);
  }
  function caretAtOffset(el, n) {
    var w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), t;
    while ((t = w.nextNode())) { if (n <= t.nodeValue.length) { var r = document.createRange(); r.setStart(t, n); r.collapse(true); var s0 = window.getSelection(); s0.removeAllRanges(); s0.addRange(r); return; } n -= t.nodeValue.length; }
    E.placeCaret(el, true);
  }

  // ------------------------------------------------------------------ menus: icons, groups, submenus, a swatch row
  // the doc's icons in its menus: doc-<name>, the kit's where it has no own
  function micon(name) { return kit.icon("doc-" + name); }
  var menuStack = [];
  function closeMenus(from) {
    while (menuStack.length > (from || 0)) { var m = menuStack.pop(); m.el.remove(); }
    if (!menuStack.length) { document.removeEventListener("pointerdown", menuOut, true); window.removeEventListener("scroll", closeAllMenus, true); window.removeEventListener("resize", closeAllMenus); }
  }
  function closeAllMenus(e) { // the page scrolling closes menus; a menu's own list scrolling does not
    if (e && e.type === "scroll" && e.target && e.target.nodeType === 1 && e.target.closest(".doc-rmenu")) return;
    closeMenus(0);
  }
  function menuOpen() { return menuStack.length > 0 || !!document.querySelector(".kit-menu, .doc-pop"); }
  function menuOut(e) {
    var opener = menuStack[0] && menuStack[0].from;
    if (opener && opener.contains(e.target)) return; // its own button: the click closes it (no close-and-reopen)
    if (!menuStack.some(function (m) { return m.el.contains(e.target); })) { kit.swallowPress(e); closeMenus(0); } // only closes them
  }
  /** A menu at x, y (under its button `from` when there is one): as tall as its items within the window. A button's
   *  menu with no room under it opens above it when there is more there; a menu at a point (a right-click) moves up
   *  as far as it must. Taller than the window, it scrolls, cut between two rows (never through one, never on a divider). */
  function placeMenu(el, x, y, from) {
    el.style.maxHeight = "none"; el.style.paddingBottom = "";
    var full = el.offsetHeight, fr = from && from.getBoundingClientRect && from.getBoundingClientRect(), top = y, avail = innerHeight - 8 - y;
    if (full > avail) {
      var up = fr ? fr.top - 6 - 8 : 0;
      if (fr && up > avail) { avail = up; top = Math.max(8, fr.top - 6 - full); }
      else if (!fr) { avail = innerHeight - 16; top = Math.max(8, innerHeight - 8 - full); }
    }
    if (full > avail) {
      // no bottom padding then: the next row would show a sliver in it
      var cut = 0;
      Array.prototype.forEach.call(el.children, function (c) {
        if (/doc-rm-(sep|hint|foot)/.test(c.className)) return;
        if (c.offsetTop + c.offsetHeight + 2 <= avail) cut = c.offsetTop + c.offsetHeight;
      });
      el.style.paddingBottom = "0px"; el.style.maxHeight = (cut + 2) + "px";
      if (fr && top < fr.top) top = Math.max(8, fr.top - 6 - (cut + 2));
    }
    el.style.left = Math.max(8, Math.min(x, innerWidth - el.offsetWidth - 8)) + "px";
    el.style.top = top + "px";
  }
  /** items: {icon, label, onClick, danger, disabled, sub: [items] | () => [items], hint, sep, swatches: [{color, label, onClick}]} */
  function richMenu(x, y, items, level, from) {
    level = level || 0;
    if (!level && from && menuStack[0] && menuStack[0].from === from) { closeMenus(0); return null; } // a second click on its button closes it
    closeMenus(level);
    var el = h("div", { "class": "doc-rmenu", role: "menu" }), rows = [], keyed = !!from && kit.openedByKeys(from);
    items.forEach(function (it) {
      if (it.sep) return el.appendChild(h("div", { "class": "doc-rm-sep" }));
      if (it.hint) return el.appendChild(h("div", { "class": "doc-rm-hint", text: it.hint }));
      if (it.swatches) {
        el.appendChild(h("div", { "class": "doc-rm-swatches" }, it.swatches.map(function (s) {
          var b = h("button", { type: "button", "class": "doc-rm-sw" + (s.color ? " sw-" + s.color : " sw-none"), title: s.label, "aria-label": s.label });
          b.addEventListener("mousedown", function (e) { e.preventDefault(); });
          b.addEventListener("click", function () { closeMenus(0); s.onClick(); });
          return b;
        })));
        return;
      }
      if (it.signs) {
        el.appendChild(h("div", { "class": "doc-rm-signs" }, it.signs.map(function (s) {
          var b = h("button", { type: "button", title: s.label, "aria-label": s.label, text: s.sign });
          b.addEventListener("mousedown", function (e) { e.preventDefault(); });
          b.addEventListener("click", function () { closeMenus(0); it.onPick(s.sign); });
          return b;
        })));
        return;
      }
      var b = h("button", { type: "button", role: "menuitem", "class": "doc-rm-item" + (it.danger ? " is-danger" : "") + (it.active ? " is-on" : ""), disabled: it.disabled || null,
        html: (it.swatch ? '<i class="doc-rm-sw sw-' + it.swatch + '"></i>' : it.icon ? micon(it.icon) : '<span class="doc-rm-noicon"></span>') + (it.pill ? '<span class="chip chip-select c-' + it.pill + '">' : "<span>") + kit.esc(it.label) + "</span>" + (it.keys ? '<span class="doc-rm-keys" data-keys="' + it.keys + '"></span>' : "") + (it.sub ? micon("caret") : it.active ? '<i class="doc-rm-check">' + kit.icon("check") + "</i>" : "") });
      b.addEventListener("mousedown", function (e) { e.preventDefault(); });
      var openSub = function () {
        var r = b.getBoundingClientRect(), list = typeof it.sub === "function" ? it.sub() : it.sub;
        richMenu(r.right + 2, r.top - 4, list, level + 1);
      };
      if (it.sub) b.addEventListener("mouseenter", openSub);
      else b.addEventListener("mouseenter", function () { closeMenus(level + 1); });
      b.addEventListener("click", function () { if (it.disabled) return; if (it.sub) return openSub(); closeMenus(0); it.onClick && it.onClick(); });
      rows.push(b);
      el.appendChild(b);
    });
    document.body.appendChild(el);
    placeMenu(el, x, y, from);
    menuStack.push({ el: el, rows: rows, i: -1, from: from || null, keyed: keyed });
    if (menuStack.length === 1) setTimeout(function () {
      document.addEventListener("pointerdown", menuOut, true);
      window.addEventListener("scroll", closeAllMenus, true); window.addEventListener("resize", closeAllMenus); // a menu never drifts from its button
    }, 0);
    return el;
  }
  // The keyboard drives the top menu: arrows, Enter, Escape, → into a submenu, ← out of it.
  document.addEventListener("keydown", function (e) {
    if (!menuStack.length) return;
    var m = menuStack[menuStack.length - 1], n = m.rows.length;
    var move = function (d) { var i = m.i; do { i = (i + d + n) % n; } while (m.rows[i].disabled && i !== m.i); m.i = i; m.rows.forEach(function (r, k) { r.classList.toggle("is-focus", k === i); }); };
    if (e.key === "ArrowDown") { e.preventDefault(); e.stopPropagation(); move(1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); e.stopPropagation(); move(-1); }
    else if ((e.key === "Enter" || e.key === "ArrowRight") && m.i >= 0) { e.preventDefault(); e.stopPropagation(); if (e.key === "Enter" || m.rows[m.i].querySelector("svg:last-child")) m.rows[m.i].click(); }
    else if (e.key === "Escape" || e.key === "ArrowLeft") {
      e.preventDefault(); e.stopPropagation(); closeMenus(menuStack.length - 1);
      if (m.from && inBars(m.from)) kit.focusBack(m.from, m.keyed); // the selection's own bar leaves the focus on the words
    }
  }, true);
  function swatchRow(apply) {
    return { swatches: [{ color: "", label: T.clear, onClick: function () { apply(""); } }].concat(md.COLORS.map(function (c) { return { color: c, label: T.colors[c], onClick: function () { apply(c); } }; })) };
  }

  function saveEl(el) {
    var id = el.getAttribute("data-block");
    if (!focused || focused.id !== id) focused = track(id, el);
    var p = save(false);
    if (!(document.activeElement && el.contains(document.activeElement))) focused = null;
    el._drawn = null; // changed in place: what it was drawn from no longer says what it shows
    return p;
  }
  // ------------------------------------------------------------------ tables (tables.js)
  function toComment(id, words) { hm.comment({ selector: "#blk-" + id, text: words.trim().slice(0, 200), label: "text", tab: tab().id }, blockEl(id)); } // its form opens beside the block
  var tables = window.docTables({ T: T, h: h, kit: kit, lang: L, page: page, blockEl: blockEl, live: live, canComment: !!(hm && hm.comment), comment: toComment, richMenu: richMenu, keepTyped: keepTyped, save: saveEl,
    zoom: function () { return zoom; },
    rangeChanged: function () { clearTimeout(selTimer); selTimer = setTimeout(showSelBar, 200); },
    inlineHtml: function (text) { return md.inline(md.parseInline(text), imgSrc, R); },
    todayChip: function () { return itemByKey("date").chip(); },
    dropdownFor: function (name) { var chip = itemByKey("dropdown").chip(name); return { then: function (use) { chip.then(function (made) { if (!trying) use(made); }); } }; },
    removeTable: function (id) { removeBlock(id); if (mode === "edit") offerUndo(T.deleted); } });
  var cellOf = tables.cellOf;

  // ⋮⋮ beside a table: drag it to another place, or click for its menu.
  var drag = null, dropLine = h("div", { "class": "doc-dropline", hidden: true });
  document.body.appendChild(dropLine);
  // ⋮⋮ beside an object (a table, code, a callout, a chart, a picture...), never beside plain words: it drags the block or opens its menu.
  // data-comment-hide: hover-only, not shown while a comment is picked or written (bridge.js)
  var gut = { el: h("div", { "class": "doc-gutter", "data-comment-hide": "", hidden: true }), id: null };
  gut.grip = h("button", { type: "button", "class": "doc-g-grip", title: T.blockMenu, "aria-label": T.blockMenu, html: kit.icon("gripper") });
  gut.grip.addEventListener("mousedown", function (e) { e.preventDefault(); });
  gut.fold = h("button", { type: "button", "class": "doc-g-fold", title: T.fold, "aria-label": T.fold, html: kit.icon("caretRight"), onclick: function () { var id = gut.id; blocks.fold(id); showGutter(blockEl(id)); } });
  gut.fold.addEventListener("mousedown", function (e) { e.preventDefault(); });
  gut.el.append(gut.grip, gut.fold);
  document.body.appendChild(gut.el);
  function isObject(b) { var text = s(b.md); return isCode(text) || /^(\||\[?!\[|---$|>\s*\[!)/.test(text); }
  function hideGutter() { gut.el.hidden = true; gut.id = null; }
  function showGutter(el) { // a heading has the chevron that folds its section, an object its handle
    var r = el.getBoundingClientRect(), first = el.firstElementChild, heading = blocks.levelOf(el) > 0;
    if (r.left < 28) { hideGutter(); return; } // no room beside it
    gut.id = el.getAttribute("data-block"); gut.el.hidden = false;
    gut.el.style.left = r.left - 28 + "px"; gut.el.style.top = (heading ? el : first || el).getBoundingClientRect().top + (heading ? parseFloat(getComputedStyle(first).lineHeight) / 2 - 12 : 4) + "px";
    gut.grip.hidden = heading; gut.fold.hidden = !heading; gut.fold.setAttribute("aria-expanded", String(!blocks.isFolded(gut.id)));
  }
  gut.grip.addEventListener("mousedown", function (e) {
    var el = gut.id && blockEl(gut.id); if (!el) return;
    drag = { el: el, id: gut.id, x: e.clientX, y: e.clientY, moved: false, after: undefined };
  });
  document.addEventListener("mousemove", function (e) {
    if (drag) {
      if (!drag.moved && Math.abs(e.clientY - drag.y) + Math.abs(e.clientX - drag.x) < 5) return;
      drag.moved = true;
      drag.el.classList.add("is-dragging");
      var list = Array.prototype.filter.call(page.querySelectorAll(".doc-blk[data-block]"), function (x) { return x !== drag.el; });
      var before = list.find(function (x) { var r = x.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; });
      var ref = before ? before.getBoundingClientRect() : (list.length ? list[list.length - 1].getBoundingClientRect() : page.getBoundingClientRect());
      var pr = page.getBoundingClientRect();
      dropLine.hidden = false; dropLine.style.top = (before ? ref.top - 3 : ref.bottom + 1) + "px"; dropLine.style.left = pr.left + "px"; dropLine.style.width = pr.width + "px";
      var prev = before ? list[list.indexOf(before) - 1] : list[list.length - 1];
      drag.after = prev ? prev.getAttribute("data-block") : null;
      return;
    }
    hoverEv = e;
    if (!hoverRaf) hoverRaf = requestAnimationFrame(hoverUi); // the pointer fires far more often than the screen draws
  });
  var hoverEv = null, hoverRaf = 0;
  function hoverUi() {
    var e = hoverEv; hoverRaf = 0; hoverEv = null;
    if (!e || drag) return;
    if (menuOpen()) return;
    var canEdit = live && mode !== "view";
    if (inBars(e.target)) { hideGutter(); tables.hide(); return; } // nothing of the page's floats over its bars
    if (e.target.closest && e.target.closest(".doc-tui, .doc-gutter")) return;
    var pr0 = page.getBoundingClientRect(), over = null;
    if (e.clientX > pr0.left - 64 && e.clientX < pr0.right + 20) {
      over = e.target.closest ? e.target.closest(".doc-blk[data-block]") : null; // over a block: no need to measure them all
      if (over && !page.contains(over)) over = null;
      if (!over) over = Array.prototype.find.call(page.querySelectorAll(".doc-blk[data-block]"), function (x) { var r = x.getBoundingClientRect(); return e.clientY >= r.top && e.clientY < r.bottom; }) || null;
    }
    var overBlock = over && !/^tmp-/.test(over.getAttribute("data-block")) && blockOf(over.getAttribute("data-block"));
    if (overBlock && (blocks.levelOf(over) || (canEdit && isObject(overBlock)))) showGutter(over); else if (!gut.el.matches(":hover")) hideGutter();
    if (canEdit) { tables.hover(e); blocks.hover(e, over); }
  }
  document.addEventListener("mouseup", function (e) {
    if (!drag) return;
    var d = drag; drag = null;
    dropLine.hidden = true; d.el.classList.remove("is-dragging");
    var together = blocks.picked().indexOf(d.id) >= 0;
    if (!d.moved) { var gr = gut.grip.getBoundingClientRect(); if (!together) blocks.setPick(d.id); blockMenu(d.id, gr.left, gr.bottom + 4, gut.grip); return; }
    if (together) moveBlocks(blocks.picked(), d.after); else moveBlock(d.id, d.after);
  });
  window.addEventListener("scroll", function () {
    tables.hide(); hideGutter(); blocks.hideSize(); closePopover();
    if (!links.isField()) links.close();
    if (slash.open) { // the / menu stays with its line, and goes when the line passes under the bar
      if (slash.block && slash.block.getBoundingClientRect().bottom < bar.getBoundingClientRect().bottom) slash.close(); else slash.update();
    }
    if (!selBar.hidden && !selBar.contains(document.activeElement)) showSelBar(); // so does the bar over a selection
  }, { passive: true });
  function moveBlock(id, after) {
    var i = indexOf(id);
    if (i < 0 || after === undefined) return;
    var prev = i > 0 ? tab().blocks[i - 1].id : null;
    if (after === prev || after === id) return;
    changeBlocks([{ op: "move", block: id, after: after }]);
  }
  function moveBlocks(ids, after) {
    if (after === undefined || ids.indexOf(after) >= 0) return;
    changeBlocks(ids.map(function (id, i) { return { op: "move", block: id, after: i ? ids[i - 1] : after }; }));
  }
  function removeBlocks(ids) {
    var all = ids.length >= tab().blocks.length; // a tab always has a block
    changeBlocks(ids.map(function (id, i) { return all && !i ? { op: "replace", block: id, md: "" } : { op: "delete", block: id }; }));
    if (mode === "edit") offerUndo(T.deleted);
  }
  /** Whole blocks moved or removed: one edit and one step, or in Suggesting mode proposals. */
  function changeBlocks(ops) {
    commit();
    if (mode === "suggest") return propose(ops);
    var sent = edit(ops); // first: it notes where they were
    tab().blocks = replayOps(tab().blocks, [{ via: "edit", ops: ops }], realIds);
    patch();
    return sent;
  }
  /** New words for blocks of several tabs ([{tab, id, md}]), as one step. */
  function changeInTabs(changes) {
    commit();
    changes.forEach(function (c) { c.had = c.tab.blocks.find(function (b) { return b.id === c.id; }).md; });
    function put(text) { // "md" or "had"
      tabs.forEach(function (t) {
        var ops = changes.filter(function (c) { return c.tab.id === t.id; }).map(function (c) { return { op: "replace", block: c.id, md: c[text] }; });
        if (!ops.length) return;
        t.known = replayOps(t.known || t.blocks, [{ via: "edit", ops: ops }], realIds);
        t.blocks = replayOps(t.blocks, [{ via: "edit", ops: ops }], realIds);
        enqueue("edit", ops, t.rev, { t: t });
      });
      patch();
    }
    put("md");
    noteOther({ check: async function (redo) {
      await freshTabs();
      return changes.every(function (c) {
        var t = tabs.find(function (one) { return one.id === c.tab.id; }), b = t && t.blocks.find(function (one) { return one.id === c.id; });
        return !!b && s(b.md) === s(redo ? c.had : c.md);
      });
    }, back: async function () { put("had"); }, again: async function () { put("md"); } });
  }
  /** Suggesting mode, and a change no suggestion can hold (a tab, a setting, a dropdown's options): said, and not made. */
  function cannotSuggest() { if (mode === "suggest") kit.toast(T.noSuggest); return mode === "suggest"; }
  /** Can the caret stand in it? Not in a picture, a rule, a chart: those are picked whole. */
  function takesCaret(id) { var b = blockOf(id); return !!b && editable(b) && !/^([-*_])(\s*\1){2,}$/.test(s(b.md)) && !window.docBlocks.readPicture(b.md); }
  var blocks = window.docBlocks({ T: T, h: h, page: page, blocks: function () { return tab().blocks; }, indexOf: indexOf, blockEl: blockEl, textOf: textOf, rewrite: rewrite, commit: commit, ask: ask,
    takesCaret: takesCaret, focusBlock: focusBlock, focusedId: function () { return focused && focused.id; }, canEdit: function () { return live && mode !== "view"; },
    moveBlocks: moveBlocks, removeBlocks: removeBlocks, insertAfter: function (id) { insertBlock(id, "", "start"); }, blockMenu: function (id, x, y) { blockMenu(id, x, y); }, menuOpen: menuOpen,
    html: function (text) { return md.html(md.parse(text), imgSrc, { date: fmtDate }); } });
  /** A block's Markdown as another kind: its words stay, its marks change. nth: its place among those turned together (a numbered
   *  list counts on). null: a table, a picture, a chart, a section still to write is no words to turn. */
  function turned(id, kind, nth) {
    var text = textOf(id), code = /^(`{3,}|~{3,})[^\n]*\n([\s\S]*?)\n?\1$/.exec(s(text));
    if (!takesCaret(id) || md.parse(text).some(function (b) { return b.t === "table" || b.t === "fndef"; })) return null;
    if (code && kind === "code") return text;
    if (code) text = importMd("", code[2]);
    var lines = text.split("\n").map(function (l) { return l.replace(/^\s*(#{1,6}\s+|>\s?|[-*+]\s+(\[[ xX]\]\s+)?|\d{1,9}[.)]\s+)/, "").replace(/^\[!toggle\][-+]?\s*/i, "").trim(); })
      .filter(function (l) { return l && !/^\[!\w+\]$/.test(l); }); // a callout's kind line is no words of its own
    if (!lines.length) lines = [""];
    var one = lines.join(" ");
    if (kind === "code") lines = lines.map(function (l) { return md.plain(md.parseInline(l)); });
    return { text: lines.join("\n\n"), h1: "# " + one, h2: "## " + one, h3: "### " + one,
      bullets: lines.map(function (l) { return "- " + l; }).join("\n"), numbers: lines.map(function (l, n) { return (nth + n + 1) + ". " + l; }).join("\n"),
      checklist: lines.map(function (l) { return "- [ ] " + l; }).join("\n"), quote: lines.map(function (l) { return "> " + l; }).join("\n"),
      code: "```\n" + lines.join("\n") + "\n```", toggle: "> [!toggle]- " + lines[0] + (lines.length > 1 ? "\n> " + lines.slice(1).join("\n>\n> ") : "") }[kind];
  }
  /** Other Markdown for several blocks (next(id, nth): null leaves one as it is): one step, the caret kept in its words. */
  function changeTexts(ids, next) {
    keepTyped();
    var ops = [], home = focused && focused.id, at = home ? caretOffset(blockEl(home)) : -1;
    ids.forEach(function (id) {
      var text = blockOf(id) ? next(id, ops.length) : null;
      if (text !== null && text !== textOf(id)) ops.push({ op: "replace", block: id, md: text });
    });
    if (!ops.length) return;
    changeBlocks(ops);
    var mine = mode === "suggest" && ops.find(function (o) { return o.block === home; });
    if (mine) typeOn(home, mine.md);
    var el = home && blockEl(home), target = el && (el.getAttribute("contenteditable") === "true" ? el : el.querySelector("[contenteditable=plaintext-only]"));
    if (!target || at < 0) return;
    target.focus({ preventScroll: true });
    if (!focused) focused = track(home, el); // it had the focus all along: no event said so
    caretAtOffset(target, at);
  }
  function turnInto(ids, kind) {
    changeTexts(ids, function (id, nth) { return turned(id, kind, nth); });
    if (kind === "toggle") ids.forEach(openNew);
  }
  /** The blocks a key is about: those picked, those the selection reaches, or the one with the caret. */
  function blocksHere() {
    var chosen = selectedBlocks(), whole = blocks.picked();
    return whole.length ? whole : chosen ? chosen.ids : focused ? [focused.id] : [];
  }
  /** side: "" (left), "center", "right" or "justify" (words only): a table's columns, a picture, paragraphs and headings. */
  function alignHere(side) {
    var r = E.caretRange(), cell = inEditable() && cellOf(r.startContainer);
    if (cell) { if (side !== "justify") tables.alignItems(cell)[["", "center", "right"].indexOf(side)].onClick(); return; }
    changeTexts(blocksHere(), function (id) {
      var picture = window.docBlocks.readPicture(textOf(id));
      if (picture) { if (side === "justify") return null; picture.align = side; return window.docBlocks.writePicture(picture); }
      return lineMd(textOf(id), { align: side });
    });
  }
  /** spacing: 100, 115 or 200 percent; 0: the doc's own. */
  function spaceHere(spacing) { changeTexts(blocksHere(), function (id) { return lineMd(textOf(id), { spacing: spacing }); }); }
  /** A paragraph's or heading's Markdown with these of its {align, spacing} changed; null: it is neither. */
  function lineMd(text, change) {
    var all = md.parse(text), parsed = all[0];
    if (!parsed || !/^[hp]$/.test(parsed.t) || all.length > 1 || window.docBlocks.readPicture(text)) return null;
    var mark = (/^\s*#{1,6}\s+/.exec(text) || [""])[0], words = text.slice(mark.length).trim(), look = Object.assign(lineLook(parsed), change);
    if (parsed.align || parsed.spacing) words = words.replace(/^\[([\s\S]*)\]\{[^{}]*\}$/, "$1");
    var marks = [look.align, look.spacing && "lh-" + look.spacing].filter(Boolean);
    return mark + (marks.length && words ? "[" + words + "]{." + marks.join(" .") + "}" : words);
  }
  function lineLook(parsed) { return { align: parsed.align || "", spacing: parsed.spacing || 0 }; }
  var PLAIN_LINE = { align: "", spacing: 0 };
  var TURN = [["text", "text", function () { return T.text; }], ["h1", "h1", function () { return T.h1; }], ["h2", "h2", function () { return T.h2; }], ["h3", "h3", function () { return T.h3; }],
    ["bullets", "bullets", function () { return T.bullets; }], ["numbers", "numbers", function () { return T.numbers; }], ["checklist", "checklist", function () { return T.checklist; }],
    ["quote", "quote", function () { return T.quote; }], ["code", "code", function () { return T.codeBlock; }], ["toggle", "caret", function () { return T.toggle; }]];
  function openNew(id) { var toggle = blockEl(id) && blockEl(id).querySelector(".toggle"); if (toggle) blocks.openToggle(toggle, true); } // a toggle just made is open here
  function blockMenu(id, x, y, from) {
    var b = blockOf(id), el = blockEl(id);
    if (!b) return;
    var text = s(b.md), items = [], picked = blocks.picked();
    if (picked.length > 1 && picked.indexOf(id) >= 0) {
      return richMenu(x, y, [{ icon: "hermes", label: T.askBlock, onClick: function () { askBlock(id, picked); } }, { sep: true },
        { icon: "trash", label: T.delBlocks.replace("{n}", picked.length), danger: true, onClick: function () { blocks.clearPick(); removeBlocks(picked); } }], 0, from);
    }
    if (hm.comment) items.push({ icon: "comment", label: T.comment, onClick: function () { toComment(id, el ? el.textContent : ""); } });
    items.push({ icon: "hermes", label: T.askBlock, onClick: function () { askBlock(id); } });
    if (isCode(text) && !isWidget(text)) items.push({ icon: "duplicate", label: T.copyCode, onClick: function () { copyCode(blockEl(id)); } },
      { icon: "code", label: T.setLang, sub: CODE_LANGS.map(function (lang) { return { label: lang || T.plainText, active: lang === codeLangOf(text), onClick: function () { setCodeLang(id, lang); } }; }) });
    items = items.concat(blocks.pictureItems(id));
    items.push({ sep: true }, { icon: "trash", label: T.del, danger: true, onClick: function () { tables.hide(); hideGutter(); removeBlock(id); if (mode === "edit") offerUndo(T.deleted); } });
    tables.hide();
    richMenu(x, y, items, 0, from);
  }

  function askBlock(id, more) { // ask Hermes about one whole block, or all those picked with it
    if (blockEl(id)) askEdit({ ids: more || [id], text: (more || [id]).map(function (one) { return blockEl(one).textContent.trim(); }).join("\n").slice(0, 600) });
  }

  // ------------------------------------------------------------------ checkboxes, chips, widgets, pending sections
  page.addEventListener("change", function (e) {
    if (e.target.type !== "checkbox") return;
    var li = e.target.closest("li"), el = e.target.closest(".doc-blk[data-block]");
    if (!li || !el || !live || mode === "view") return;
    li.classList.toggle("done", e.target.checked);
    if (!focused || focused.id !== el.getAttribute("data-block")) focused = track(el.getAttribute("data-block"), el);
    save(false);
  });
  var popover = null;
  function closePopover() { if (popover) { popover.remove(); popover = null; } }
  // Where a chip sits: its block and which occurrence of its source it is (the block may be redrawn
  // while its menu is open, so the change is made on the block's Markdown, not on the element).
  function chipPlace(chip) {
    var el = chip.closest(".doc-blk[data-block]"), src = chip.getAttribute("data-md");
    var same = Array.prototype.filter.call(el.querySelectorAll(".chip"), function (c) { return c.getAttribute("data-md") === src; });
    return { id: el.getAttribute("data-block"), src: src, nth: same.indexOf(chip) };
  }
  function chipChanged(place, src) {
    var text = textOf(place.id), at = -1;
    for (var i = 0; i <= place.nth; i++) { at = text.indexOf(place.src, at + 1); if (at < 0) return; }
    rewrite(place.id, text.slice(0, at) + src + text.slice(at + place.src.length));
  }
  page.addEventListener("click", function (e) {
    var tocLink = e.target.closest(".w-toc a");
    if (tocLink) { e.preventDefault(); goToHeading(tocLink); return; }
    var link = e.target.closest(".doc-blk a[href]"), href = link && link.getAttribute("href");
    if (link && !link.closest(".fn-ref, .chip") && (href[0] === "#" || (live && mode !== "view"))) {
      e.preventDefault();
      if (!live || mode === "view") openLink(href);
      else if (window.getSelection().isCollapsed) links.card(link, { open: function () { openLink(href); }, edit: link.isContentEditable && function () { editLink(link); }, remove: link.isContentEditable && function () { unlink(link); } });
      return;
    }
    if (mode === "view") return; // read-only: no widget source, chip menu or decision here
    var drop = e.target.closest("[data-drop]");
    if (drop) { removeBlock(drop.getAttribute("data-drop")); render(); return; }
    var src = e.target.closest(".w-src");
    if (src) { openSource(src.closest(".doc-blk[data-block]")); return; }
    var ed = e.target.closest(".w-edit");
    if (ed) { openData(ed.closest(".doc-blk[data-block]")); return; }
    var chip = live && e.target.closest(".chip");
    if (chip && chip.closest(".doc-blk[contenteditable=true]")) { e.preventDefault(); chipMenu(chip); return; }
    var sugBtn = e.target.closest("[data-decide]");
    if (sugBtn) { decide(sugBtn.getAttribute("data-sid"), sugBtn.getAttribute("data-decide")); return; }
  });
  function chipMenu(chip) {
    var m = /^\{\{(?:date:(\d{4}-\d{2}-\d{2})|@(.*)|select:([^=]*)=(.*))\}\}$/.exec(chip.getAttribute("data-md") || "");
    if (!m) return;
    var r = chip.getBoundingClientRect(), place = chipPlace(chip);
    tables.hide(); hideGutter();
    if (m[1]) {
      closePopover();
      var home = chip.closest(".doc-blk[data-block]"), calendar = chips.calendar(m[1], function (day) { chipChanged(place, "{{date:" + day + "}}"); closePopover(); focusBlock(place.id, true); }, function () { closePopover(); home.focus(); });
      popover = h("div", { "class": "doc-pop" }, [calendar.el]);
      document.body.appendChild(popover);
      popover.style.left = Math.max(8, Math.min(r.left, innerWidth - popover.offsetWidth - 8)) + "px";
      popover.style.top = (r.bottom + 4 + popover.offsetHeight > innerHeight - 8 ? Math.max(8, r.top - popover.offsetHeight - 4) : r.bottom + 4) + "px";
      calendar.focus();
      setTimeout(function () { document.addEventListener("mousedown", function out(ev) { if (popover && !popover.contains(ev.target)) { closePopover(); document.removeEventListener("mousedown", out, true); } }, true); }, 0);
      return;
    }
    if (m[3] != null) {
      var name = m[3].trim(), opts = optionsOf(name);
      var choose = function (option) { chipChanged(place, "{{select:" + name + "=" + option + "}}"); };
      richMenu(r.left, r.bottom + 4, opts.map(function (option) {
        return { active: option === m[4].trim(), label: option, pill: chips.colorOf(opts, option), onClick: function () { choose(option); } };
      }).concat([{ sep: true }, { icon: "plus", label: T.addOption, onClick: function () {
        if (cannotSuggest()) return;
        ask(T.optionAsk, "").then(function (option) {
          option = option && option.replace(/[{}=,]/g, "").trim();
          if (!option) return;
          if (opts.indexOf(option) < 0) setOptions(name, opts.concat([option]));
          choose(option);
        });
      } }, { icon: "pencil", label: T.editOptions, onClick: function () { editOptions(name); } }]));
    }
  }
  function editOptions(name) {
    if (cannotSuggest()) return;
    ask(T.optionsAsk, optionsOf(name).join(", ")).then(function (v) {
      if (v == null) return;
      var list = v.split(",").map(function (x) { return x.trim(); }).filter(Boolean);
      setOptions(name, list);
    });
  }
  function setOptions(name, list) {
    var had = optionsOf(name);
    function put(options) { if (trying) return edit([{ op: "set_select", name: name, options: options }]); selects[name] = options; optionsRead = null; return edit([{ op: "set_select", name: name, options: options }]).then(function () { render(); }); }
    put(list);
    noteOther({ check: async function (redo) { return String(optionsOf(name)) === String(redo ? had : list); }, back: function () { return put(had); }, again: function () { return put(list); } });
  }
  /** A ready-made dropdown: its options are kept with the doc once it is used. */
  function readyChip(set) {
    if (!optionsOf(set[0]).length) { if (cannotSuggest()) return null; selects[set[0]] = set[1]; optionsRead = null; edit([{ op: "set_select", name: set[0], options: set[1] }]); }
    return "{{select:" + set[0] + "=}}";
  }
  // A chart's or a CSV's data, edited as a table: no JSON or CSV to know. The block keeps its source as text.
  function csvLine(cells) {
    return cells.map(function (c) { c = String(c == null ? "" : c); return /[",\n;]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(",");
  }
  function openData(el) {
    if (!el || !live) return;
    var id = el.getAttribute("data-block"), b = blockOf(id);
    var m = /^(`{3,}|~{3,})\s*([\w+#.-]*)[^\n]*\n([\s\S]*?)\n?\1\s*$/.exec(s(textOf(id)));
    if (!m) return openSource(el);
    var fence = m[1], lang = m[2].toLowerCase(), body = m[3];
    if (focused && focused.id === id) { clearTimeout(focused.timer); focused = null; }
    el.setAttribute("data-source", ""); el.removeAttribute("contenteditable");
    var spec = null, rows, head;
    if (lang === "chart") {
      try { spec = JSON.parse(body); } catch (e) { spec = {}; }
      var data = Array.isArray(spec.data) ? spec.data : [];
      var xk = spec.x || (data[0] ? Object.keys(data[0])[0] : "label");
      var ys = [].concat(spec.y || (data[0] ? Object.keys(data[0]).filter(function (k) { return k !== xk && typeof data[0][k] === "number"; }) : ["value"]));
      if (!ys.length) ys = ["value"];
      head = [xk].concat(ys);
      rows = data.map(function (r) { return head.map(function (k) { return r[k] == null ? "" : String(r[k]); }); });
    } else {
      var all = WG.csvRows(body);
      head = all[0] || ["A", "B"];
      rows = all.slice(1).map(function (r) { return head.map(function (_, k) { return r[k] || ""; }); });
    }
    if (!rows.length) rows = [head.map(function () { return ""; })];
    var box = h("div", { "class": "doc-data" });
    var fields = {}, highlight = null;
    if (spec) {
      var option = function (value, label) { return h("option", { value: value, text: label }); };
      var textIn = function (value) { return h("input", { type: "text", "class": "doc-data-in", value: value || "" }); };
      fields = { title: textIn(spec.title), type: h("select", { "class": "doc-data-in kit-select" }, [option("bar", T.cBar), option("line", T.cLine), option("area", T.cArea)]), unit: textIn(spec.unit),
        highlight: h("select", { "class": "doc-data-in kit-select" }), source: textIn(spec.source) };
      fields.type.value = spec.type || "bar";
      highlight = spec.highlight == null ? "" : String(spec.highlight);
      fields.highlight.addEventListener("change", function () { highlight = fields.highlight.value; });
      box.appendChild(h("div", { "class": "doc-data-meta" }, [[T.chartTitle, "title"], [T.chartType, "type"], [T.chartUnit, "unit"], [T.chartHighlight, "highlight"], [T.chartSource, "source"]].map(function (f) {
        return h("label", { "class": f[1] === "source" ? "doc-data-wide" : null }, [h("span", { text: f[0] }), fields[f[1]]]);
      })));
    }
    var grid = h("table", { "class": "doc-data-grid" });
    var wrap = h("div", { "class": "doc-data-scroll" }, [grid]);
    box.appendChild(wrap);
    function cellIn(v, hd) {
      var i = h("input", { type: "text", "class": "doc-data-cell" + (hd ? " is-head" : ""), value: v });
      i.addEventListener("keydown", function (e) {
        if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); finish(); }
        else if (e.key === "Enter") { e.preventDefault(); var td = i.closest("td,th"), tr = td.parentNode, k = Array.prototype.indexOf.call(tr.children, td), nx = tr.nextElementSibling;
          if (!nx) { readGrid(); rows.push(head.map(function () { return ""; })); draw(); nx = grid.rows[grid.rows.length - 1]; }
          var t = nx.children[k] && nx.children[k].querySelector("input"); if (t) t.focus(); }
        else if (e.key === "Escape") { e.preventDefault(); cancel(); }
      });
      return i;
    }
    function del(label, fn) { var b0 = h("button", { type: "button", "class": "doc-data-x", title: label, "aria-label": label, text: "×" }); b0.addEventListener("click", fn); return b0; }
    function readGrid() {
      var trs = grid.rows;
      head = Array.prototype.slice.call(trs[0].querySelectorAll("input")).map(function (i) { return i.value; });
      rows = Array.prototype.slice.call(trs, 1).map(function (tr) { return Array.prototype.slice.call(tr.querySelectorAll("input")).map(function (i) { return i.value; }); });
    }
    function draw() {
      grid.replaceChildren();
      var hr = h("tr");
      head.forEach(function (v, k) {
        var th = h("th", {}, [cellIn(v, true)]);
        if (k > 0 && head.length > 2) th.appendChild(del(T.delCol, function () { readGrid(); head.splice(k, 1); rows.forEach(function (r) { r.splice(k, 1); }); draw(); }));
        hr.appendChild(th);
      });
      hr.appendChild(h("th", { "class": "doc-data-side" }));
      grid.appendChild(hr);
      rows.forEach(function (r, i) {
        var tr = h("tr");
        head.forEach(function (_, k) { tr.appendChild(h("td", { "class": k > 0 && spec ? "num" : "" }, [cellIn(r[k] || "", false)])); });
        tr.appendChild(h("td", { "class": "doc-data-side" }, rows.length > 1 ? [del(T.delRow, function () { readGrid(); rows.splice(i, 1); draw(); })] : []));
        grid.appendChild(tr);
      });
      if (!spec) return;
      fields.highlight.replaceChildren.apply(fields.highlight, [option("", T.none)].concat(rows.map(function (r) { return option(r[0], r[0]); })));
      fields.highlight.value = highlight;
    }
    draw();
    var addRow = h("button", { type: "button", "class": "doc-data-add", html: kit.icon("plus") + "<span>" + kit.esc(T.addRow) + "</span>" });
    addRow.addEventListener("click", function () { readGrid(); rows.push(head.map(function () { return ""; })); draw(); var last = grid.rows[grid.rows.length - 1].querySelector("input"); if (last) last.focus(); });
    var addCol = h("button", { type: "button", "class": "doc-data-add", html: kit.icon("plus") + "<span>" + kit.esc(spec ? T.addSeries : T.addCol) + "</span>" });
    addCol.addEventListener("click", function () { readGrid(); head.push(spec ? T.seriesN + " " + head.length : String.fromCharCode(64 + head.length + 1)); rows.forEach(function (r) { r.push(""); }); draw(); });
    var ok = h("button", { type: "button", "class": "doc-src-done", text: T.done });
    var cancelB = h("button", { type: "button", "class": "doc-data-cancel", text: T.cancel });
    var srcB = h("button", { type: "button", "class": "doc-data-cancel", text: T.source });
    box.appendChild(h("div", { "class": "doc-src-bar" }, [addRow, addCol, h("span", { "class": "doc-gap" }), srcB, cancelB, ok]));
    el.replaceChildren(box);
    var firstIn = box.querySelector("input"); if (firstIn) firstIn.focus();
    var closed = false, asOpened = written();
    var leave = function () { if (el.isConnected && written() !== asOpened) finish(); else cancel(); };
    leave.tryTyped = function () { if (!closed && el.isConnected && written() !== asOpened) rewrite(id, written()); };
    openEditors.push(leave);
    function cancel() { if (closed) return; closed = true; el.removeAttribute("data-source"); drawBlock(blockOf(id) || b, el); }
    /** The block's Markdown with what the fields hold. */
    function written() {
      readGrid();
      var keep = rows.filter(function (r) { return r.some(function (c) { return String(c).trim(); }); });
      if (spec) {
        var num = function (v) { var n = parseFloat(String(v).replace(/\s/g, "").replace(",", ".")); return isFinite(n) ? n : null; };
        var next = Object.assign({}, spec, { x: head[0] || "label", y: head.length > 2 ? head.slice(1) : head[1] || "value" });
        for (var name in fields) if (fields[name].value.trim()) next[name] = fields[name].value.trim(); else delete next[name];
        next.data = keep.map(function (r) { var o = {}; o[next.x] = r[0]; head.slice(1).forEach(function (k, j) { o[k] = num(r[j + 1]); }); return o; });
        return fence + "chart\n" + JSON.stringify(next, null, 2) + "\n" + fence;
      }
      return fence + "csv\n" + [head].concat(keep).map(csvLine).join("\n") + "\n" + fence;
    }
    function finish() {
      if (closed) return; closed = true;
      el.removeAttribute("data-source");
      rewrite(id, written());
    }
    ok.addEventListener("click", finish);
    cancelB.addEventListener("click", cancel);
    srcB.addEventListener("click", function () { if (closed) return; closed = true; el.removeAttribute("data-source"); drawBlock(blockOf(id) || b, el); openSource(el); });
    box.addEventListener("keydown", function (e) { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); finish(); } });
  }

  function openSource(el) { // a widget's source, as text, in place
    if (!el || !live) return;
    var id = el.getAttribute("data-block"), b = blockOf(id);
    if (focused && focused.id === id) { clearTimeout(focused.timer); focused = null; }
    var source = textOf(id);
    // The block shows its source as text: the rich editor keeps out of it until Done.
    el.setAttribute("data-source", ""); el.removeAttribute("contenteditable");
    var ta = h("textarea", { "class": "doc-src", spellcheck: "false", "aria-label": T.source });
    // A widget shows what is inside its fence (the formula, the rows): the fence itself is not the person's to keep right.
    var fm = /^(`{3,}|~{3,})([^\n]*)\n([\s\S]*?)\n?\1\s*$/.exec(s(source));
    ta.fenced = fm ? function (v) { return fm[1] + fm[2] + "\n" + v.replace(/\s+$/, "") + "\n" + fm[1]; } : null;
    ta.value = fm ? fm[3] : source;
    var ok = h("button", { type: "button", "class": "doc-src-done", text: T.done });
    el.replaceChildren(h("div", { "class": "doc-src-box" }, [ta, h("div", { "class": "doc-src-bar" }, [h("span", { "class": "doc-src-hint", text: "Ctrl+Enter" }), ok])]));
    var size = function () { ta.style.height = "auto"; ta.style.height = ta.scrollHeight + "px"; };
    size(); ta.focus();
    ta.addEventListener("input", size);
    var done = false, asOpened = ta.value;
    var written = function () { var v = ta.fenced ? ta.fenced(ta.value) : ta.value; return ta.value !== asOpened && (ta.fenced || v.trim()) ? v : textOf(id); };
    var finish = function () {
      if (done) return; done = true;
      var v = written();
      el.removeAttribute("data-source");
      rewrite(id, v);
    };
    var leave = function () { if (el.isConnected) finish(); };
    leave.tryTyped = function () { if (!done && el.isConnected) rewrite(id, written()); };
    openEditors.push(leave);
    ok.addEventListener("click", finish);
    ta.addEventListener("keydown", function (e) { if (e.key === "Escape" || (e.key === "Enter" && (e.ctrlKey || e.metaKey))) { e.preventDefault(); finish(); } });
  }

  // ------------------------------------------------------------------ formatting (the selection bar and shortcuts)
  try { document.execCommand("styleWithCSS", false, false); } catch (_) {}
  function inEditable() { var r = E.caretRange(); return r && currentBlockEl() && currentBlockEl().getAttribute("contenteditable") === "true"; }
  function after(fn) { var el = currentBlockEl(); keepTyped(); fn(); if (el) scheduleSave(el); keepTyped(); showSelBar(); }
  function format(cmd) {
    if (!inEditable()) return;
    after(function () { if (tables.selected()) tables.eachSelected(function () { document.execCommand(cmd); }); else document.execCommand(cmd); });
  }
  function wrapSel(tag, cls) {
    var r = E.caretRange(); if (!r || r.collapsed || !inEditable()) return;
    after(function () {
      var w = document.createElement(tag); if (cls) w.className = cls;
      if (tag === "code") w.textContent = r.toString(); else w.appendChild(r.extractContents());
      r.deleteContents(); r.insertNode(w);
      var s0 = window.getSelection(); s0.removeAllRanges(); var nr = document.createRange(); nr.selectNodeContents(w); s0.addRange(nr);
    });
  }
  /** Code toggles as Bold does: words all in code come out of it, any others go in (one <code>, never one inside
   *  another; a code the words held before is folded into the new one). */
  function inCodeSel() {
    var r = E.caretRange(), blk = currentBlockEl(); if (!r || !blk) return false;
    var a = r.commonAncestorContainer, c = (a.nodeType === 1 ? a : a.parentNode).closest("code");
    return !!(c && blk.contains(c) && !c.closest("pre"));
  }
  function toggleCode() {
    var r = E.caretRange(); if (!r || r.collapsed || !inEditable()) return;
    var blk = currentBlockEl(), a = r.commonAncestorContainer, home = (a.nodeType === 1 ? a : a.parentNode).closest("code");
    var whole = home && blk.contains(home) ? home : Array.prototype.filter.call(blk.querySelectorAll("code"), function (c) {
      return r.intersectsNode(c) && c.textContent === r.toString() && !c.parentNode.closest("code");
    })[0];
    if (!whole) return wrapSel("code");
    while (whole.parentNode.closest && whole.parentNode.closest("code") && blk.contains(whole.parentNode.closest("code"))) whole = whole.parentNode.closest("code");
    after(function () {
      var txt = document.createTextNode(whole.textContent);
      whole.parentNode.insertBefore(txt, whole); whole.remove();
      var s0 = window.getSelection(), nr = document.createRange(); nr.selectNode(txt); s0.removeAllRanges(); s0.addRange(nr);
    });
  }
  /** Superscript or subscript, taken off again when the caret or the words stand in one. */
  function toggleScript(tag) {
    var r = E.caretRange(); if (!r || !inEditable()) return;
    var start = r.startContainer, home = (start.nodeType === 1 ? start : start.parentNode).closest("sup:not([data-md]), sub");
    if (!home) return wrapSel(tag);
    after(function () { while (home.firstChild) home.before(home.firstChild); home.remove(); });
    if (home.localName !== tag) wrapSel(tag);
  }
  /** Every mark off the selected words: bold to colours, size and scripts; links stay. */
  function clearMarks() {
    var r = E.caretRange(); if (!r || r.collapsed || !inEditable()) return;
    after(function () {
      document.execCommand("removeFormat");
      var words = E.caretRange();
      currentBlockEl().querySelectorAll("span[class*=md-], mark, sup:not([data-md]), sub, code").forEach(function (el) {
        if (!words.intersectsNode(el) || el.closest("[data-md], [data-ui]") || el.classList.contains("doc-cq")) return;
        while (el.firstChild) el.before(el.firstChild);
        el.remove();
      });
    });
  }
  function setSize(points) {
    var r = E.caretRange(); if (!r || r.collapsed || !inEditable()) return;
    after(function () {
      var span = h("span"), sel = window.getSelection(), inside = document.createRange();
      span.appendChild(r.extractContents());
      span.querySelectorAll("[class*=md-fs-]").forEach(function (el) { el.className = el.className.replace(/\bmd-fs-\d+\b/, "").trim(); el.style.fontSize = ""; });
      if (points) { span.className = "md-fs-" + points; span.style.fontSize = points + "pt"; }
      r.insertNode(span);
      inside.selectNodeContents(span); sel.removeAllRanges(); sel.addRange(inside);
    });
  }
  function clearColor() {
    var r = E.caretRange(); if (!r || !inEditable()) return;
    after(function () {
      var el = currentBlockEl();
      el.querySelectorAll("span[class*=md-],mark").forEach(function (sp) {
        if (!r.intersectsNode(sp) || /\bmd-underline\b/.test(sp.className) && sp.tagName === "SPAN" && !/md-(?!underline)/.test(sp.className)) return;
        if (sp.tagName === "SPAN") { sp.className = sp.className.split(/\s+/).filter(function (c) { return c === "md-underline"; }).join(" "); if (sp.className) return; }
        while (sp.firstChild) sp.parentNode.insertBefore(sp.firstChild, sp); sp.remove();
      });
    });
  }
  function makeLink() {
    if (!inEditable()) return;
    var r = E.caretRange(), saved = r.cloneRange(), home = currentBlockEl();
    if (linkAt(r)) return editLink(linkAt(r));
    function back() { if (!home.isConnected) return; home.focus({ preventScroll: true }); var s0 = window.getSelection(); s0.removeAllRanges(); s0.addRange(saved); }
    selBar.hidden = true;
    links.field(r.getClientRects()[0] || home.getBoundingClientRect(), "", function (href, label) {
      if (trying) return tryWords(home, saved, function (at) { E.linkAll(at, href, label); });
      after(function () { if (saved.collapsed) document.execCommand("insertHTML", false, '<a href="' + kit.esc(href) + '">' + kit.esc(label) + "</a>"); else document.execCommand("createLink", false, href); });
    }, back);
  }
  function linkAt(r) { var node = r && r.startContainer; node = node && (node.nodeType === 1 ? node : node.parentNode); return node && node.closest ? node.closest(".doc-blk a[href]") : null; }
  function editLink(link) {
    var had = link.getAttribute("href"), el = link.closest(".doc-blk[data-block]");
    links.field(link.getBoundingClientRect(), had, function (href) {
      if (!link.isConnected) return;
      function change(one) { if (one.textContent === had) one.textContent = href; one.setAttribute("href", href); }
      if (trying) { var on = document.createRange(); on.setStart(link, 0); return tryWords(el, on, function (at) { change(at.startContainer); }); }
      keepTyped();
      change(link);
      saveEl(el);
    }, function () { if (link.isConnected) { el.focus({ preventScroll: true }); E.placeCaret(link, true); } });
  }
  function unlink(link) {
    var el = link.closest(".doc-blk[data-block]");
    if (!el) return;
    keepTyped();
    while (link.firstChild) link.before(link.firstChild);
    link.remove();
    saveEl(el);
  }
  function openLink(href) {
    if (href[0] !== "#") { h("a", { href: href, target: "_blank", rel: "noopener noreferrer" }).click(); return; }
    var place = links.placeOf(href);
    if (!place) return kit.toast(T.linkGone);
    function show() { var heading = page.querySelectorAll(".doc-blk[data-block] > :is(h1, h2, h3)")[place.nth]; if (heading) showHeading(heading); else window.scrollTo(0, 0); }
    if (place.tab === tab()) return show();
    showTab(place.tab.id).then(show);
  }
  var links = window.docLinks({ T: T, h: h, kit: kit, icon: micon, tabs: function () { return tabs; }, tab: tab, tabText: tabMd });
  var selBar = h("div", { "class": "doc-selbar", hidden: true });
  document.body.appendChild(selBar);
  selBar.addEventListener("mousedown", function (e) { if (e.target.tagName !== "INPUT") e.preventDefault(); }); // keep the selection
  function selectedBlocks() {
    var cells = tables.selected();
    if (cells) return cells;
    var s0 = window.getSelection();
    if (!s0 || s0.isCollapsed || !s0.rangeCount) return null;
    var r = s0.getRangeAt(0), ids = [];
    tab().blocks.forEach(function (b) { var el = blockEl(b.id); if (el && r.intersectsNode(el)) ids.push(b.id); });
    return ids.length ? { ids: ids, text: String(s0).trim(), rect: r.getBoundingClientRect() } : null;
  }
  function tb(label, ico, fn, cls) {
    var b = h("button", { type: "button", "class": "doc-sb" + (cls ? " " + cls : ""), title: label, "aria-label": label, html: ico,
      "aria-pressed": /\bis-on\b/.test(cls || "") ? "true" : null });
    b.addEventListener("click", fn);
    return b;
  }
  function sbSep() { return h("span", { "class": "doc-sb-sep" }); }
  var I = { comment: kit.icon("comment"), bold: kit.icon("bold"), italic: kit.icon("italic"),
    underline: kit.icon("underline"), strike: kit.icon("strike"), code: kit.icon("code"), color: kit.icon("palette"), highlight: kit.icon("sh-bucket"), link: kit.icon("link") };
  function showSelBar() {
    var sel = live && mode !== "view" ? selectedBlocks() : null;
    if (!sel || !sel.text) { selBar.hidden = true; return; }
    var canFormat = inEditable();
    var cells = !!sel.cell, cell = sel.cell || canFormat && cellOf(E.caretRange().startContainer), first = canFormat && currentBlockEl().firstElementChild, style = TURN[(/^H([1-3])$/.exec(first && first.tagName) || [0, 0])[1]][2]();
    var block = canFormat && md.parse(textOf(sel.ids[0]) || "")[0], look = block ? lineLook(block) : PLAIN_LINE;
    function under(e, items) { var r = e.currentTarget.getBoundingClientRect(); richMenu(r.left, r.bottom + 6, items, 0, e.currentTarget); }
    function turns(kinds) { return kinds.map(function (k) { return { icon: k[1], label: k[2](), active: k[2]() === style, onClick: function () { turnInto(sel.ids, k[0]); } }; }); }
    selBar.replaceChildren.apply(selBar, (canFormat ? [
      cell ? null : tb(T.textStyle, "<span>" + kit.esc(style) + '</span><span class="doc-sbsize">' + sizeNow() + "</span>" + CARET_S, function (e) { under(e, turns(TURN.slice(0, 4).concat(TURN.slice(7))).concat([{ sep: true }, { icon: "text", label: T.size, sub: sizeItems() }])); }), cell ? null : sbSep(),
      tb(T.bold, I.bold, function () { format("bold"); }), tb(T.italic, I.italic, function () { format("italic"); }),
      tb(T.underline, I.underline, function () { format("underline"); }), tb(T.moreMarks, CARET_S, function (e) {
        under(e, [{ icon: "strike", label: T.strike, keys: "Ctrl+Shift+X", onClick: function () { format("strikeThrough"); } }].concat(cells ? [] : [{ icon: "fontUp", label: T.sup, keys: "Ctrl+.", onClick: function () { toggleScript("sup"); } },
          { icon: "fontDown", label: T.sub, keys: "Ctrl+,", onClick: function () { toggleScript("sub"); } }, { sep: true }, { icon: "eraser", label: T.clearMarks, keys: "Ctrl+\\", onClick: clearMarks }]));
      }),
      cells ? null : tb(T.code, I.code, toggleCode, inCodeSel() ? "is-on" : ""),
      cells ? null : tb(T.textColor, I.color + CARET_S, function (e) { colorMenu(e.currentTarget, ""); }), cells ? null : tb(T.highlight, I.highlight + CARET_S, function (e) { colorMenu(e.currentTarget, "bg-"); }), sbSep(),
      cell ? null : tb(T.listStyle, micon("bullets") + CARET_S, function (e) { under(e, turns(TURN.slice(4, 7))); }),
      cell ? null : tb(T.lineSpacing, kit.icon("distributeV") + CARET_S, function (e) {
        under(e, [[100, T.single], [115, L === "hu" ? "1,15" : "1.15"], [0, L === "hu" ? "1,5" : "1.5"], [200, T.double]].map(function (s) { return { label: s[1], active: look.spacing === s[0], onClick: function () { spaceHere(s[0]); } }; }));
      }),
      cell ? null : tb(T.align, kit.icon({ center: "alignC", right: "alignR", justify: "justify" }[look.align] || "alignL") + CARET_S, function (e) { under(e, sideItems(look.align)); }),
      cell ? tb(T.align, kit.icon("doc-alignL") + CARET_S, function (e) {
        under(e, tables.alignItems(cell));
      }) : null,
      cell ? tb(T.tableMenu, kit.icon("table") + CARET_S, function (e) { var r = e.currentTarget.getBoundingClientRect(); tables.menu(cell, r.left, r.bottom + 6, e.currentTarget); }) : null,
      cells ? null : tb(T.link, I.link, makeLink), cells ? null : tb(T.emoji, kit.icon("smiley"), emojiMenu)] : []).concat([tb(T.comment, I.comment, function () {
        selBar.hidden = true;
        if (hm.comment) toComment(sel.ids[0], sel.text);
      })]).filter(Boolean));
    var floor = bar.getBoundingClientRect().bottom + 4; // never over the doc's own bar
    if (sel.rect.bottom < floor || sel.rect.top > innerHeight) { selBar.hidden = true; return; } // the words scrolled out of sight
    selBar.hidden = false;
    var top = sel.rect.top - selBar.offsetHeight - 8;
    selBar.style.top = Math.max(floor, top < floor ? sel.rect.bottom + 8 : top) + "px";
    selBar.style.left = Math.max(8, Math.min(innerWidth - selBar.offsetWidth - 8, sel.rect.left + sel.rect.width / 2 - selBar.offsetWidth / 2)) + "px";
  }
  var CARET_S = kit.icon("caretDown", "doc-sb-caret");
  function sideItems(now) {
    return [["alignL", T.alignL, "", "L"], ["alignC", T.alignC, "center", "E"], ["alignR", T.alignR, "right", "R"], ["justify", T.justify, "justify", "J"]].map(function (side) {
      return { icon: side[0], label: side[1], keys: "Ctrl+Shift+" + side[3], active: now === side[2], onClick: function () { alignHere(side[2]); } };
    });
  }
  /** The size of the words picked, in points. */
  function sizeNow() {
    var at = E.caretRange().startContainer;
    return Math.round(parseFloat(getComputedStyle(at.nodeType === 1 ? at : at.parentNode).fontSize) * 0.75);
  }
  /** The common emoji: the one picked goes in after the words selected. */
  function emojiMenu(e) {
    var r = e.currentTarget.getBoundingClientRect(), saved = E.caretRange().cloneRange();
    saved.collapse(false);
    richMenu(r.left, r.bottom + 6, [{ signs: chips.emoji(""), onPick: function (sign) {
      var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(saved);
      after(function () { document.execCommand("insertText", false, sign); });
    } }], 0, e.currentTarget);
  }
  var SIZES = [9, 10, 11, 12, 14, 16, 18, 24, 32, 48]; // points
  function sizeItems() {
    var start = E.caretRange().startContainer, home = (start.nodeType === 1 ? start : start.parentNode).closest("[class*=md-fs-]"), now = home ? +/md-fs-(\d+)/.exec(home.className)[1] : 0;
    var saved = E.caretRange().cloneRange();
    return [0].concat(SIZES).map(function (points) {
      return { label: points ? points + " pt" : T.sizeOwn, active: points === now, onClick: function () { var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(saved); setSize(points); } };
    });
  }
  function colorMenu(anchor, prefix) { // prefix: "" the words' own colour, "bg-" the ground behind them
    var r0 = anchor.getBoundingClientRect(), saved0 = E.caretRange() && E.caretRange().cloneRange();
    richMenu(r0.left, r0.bottom + 6, [swatchRow(function (c) {
      var s0 = window.getSelection(); s0.removeAllRanges(); if (saved0) s0.addRange(saved0);
      if (c) wrapSel("span", "md-" + prefix + c); else clearColor();
    })], 0, anchor);
  }
  /** Ask Hermes about blocks or the words selected in them: the host's composer, sent as this doc's own request. */
  function askEdit(sel) {
    selBar.hidden = true;
    askHost({ label: sel.text || tab().title || title(), selector: "#blk-" + sel.ids[0],
      data: { kind: "edit", tab: tab().id, tabTitle: tab().title, blocks: sel.ids, selection: sel.text } });
  }
  function askHost(about) { hm.askHere(about).catch(function (err) { kit.toast(String(err && err.message || err), 0, "error"); }); }
  var selTimer = null;
  document.addEventListener("selectionchange", function () {
    clearTimeout(selTimer);
    if (selBar.contains(document.activeElement)) return;
    selTimer = setTimeout(showSelBar, 200);
  });
  // The person went to the host (its Comment, the comments list, the chat): a frame's selection stays while it has no
  // focus, its bar would float there, stale (and cut by the list opening beside it). It closes; the comment pick too.
  window.addEventListener("blur", function () { clearTimeout(selTimer); selBar.hidden = true; });
  if (hm && hm.on) hm.on("comment-mode", function (d) { if (d && d.on) { clearTimeout(selTimer); selBar.hidden = true; } nameEmpty(d && d.on); });
  // A block with nothing in it, picked for a comment, is named by its kind (V6l: "Selected part" for an empty
  // checklist item), while picking; one with words is named by them.
  function nameEmpty(on) {
    page.querySelectorAll(".doc-blk[data-block]").forEach(function (el) {
      var f = el.firstElementChild, t = f && f.tagName, name = null;
      if (on && !el.textContent.trim() && !el.querySelector("img,table,hr,[data-md]")) {
        name = /^H[1-6]$/.test(t) ? T["h" + Math.min(3, +t[1])] : t === "UL" ? (f.querySelector("li.task") ? T.checklistItem : T.bullets)
          : t === "OL" ? T.numbers : t === "BLOCKQUOTE" ? T.quote : t === "PRE" ? T.codeBlock : T.text;
      }
      if (name) el.setAttribute("data-comment-label", name); else el.removeAttribute("data-comment-label");
    });
  }
  document.addEventListener("mousedown", function (e) {
    if (!selBar.contains(e.target)) selBar.hidden = true;
    if (slash.open && !slash.el.contains(e.target)) slash.close();
  });

  // ------------------------------------------------------------------ menus: "/" in the doc, "+" in the bar
  function menuAt(x, y, items) {
    tables.hide(); hideGutter();
    var a = h("span", { style: "position:fixed;width:1px;height:1px;left:" + x + "px;top:" + (y - 4) + "px" });
    document.body.appendChild(a);
    kit.menu(a, items);
    var m = document.querySelector(".kit-menu"); if (m) { m.style.left = Math.min(x, innerWidth - m.offsetWidth - 8) + "px"; m.style.maxHeight = "60vh"; m.style.overflow = "auto"; }
    setTimeout(function () { a.remove(); }, 0);
  }
  var TABLE_MD = "| | | |\n| --- | --- | --- |\n| | | |\n| | | |";
  function blockItems() {
    return [
      { k: "h1", ic: "h1", label: T.h1, md: "# " }, { k: "h2", ic: "h2", label: T.h2, md: "## " }, { k: "h3", ic: "h3", label: T.h3, md: "### " },
      { k: "table", ic: "table", label: T.table, md: TABLE_MD },
      { k: "dropdown", ic: "dropdown", label: T.dropdown, chip: function (named) {
        return ask(T.dropdownAsk, named || Object.keys(selects)[0] || (L === "hu" ? "Státusz" : "Status")).then(function (name) {
          if (!name) return null;
          name = name.replace(/[{}=]/g, "").trim();
          var chip = function () { return "{{select:" + name + "=" + (optionsOf(name)[0] || "") + "}}"; };
          if (optionsOf(name).length) return chip();
          return ask(T.optionsAsk, L === "hu" ? "Nincs elkezdve, Folyamatban, Kész" : "Not started, In progress, Done").then(function (o) {
            var list = (o || "").split(",").map(function (x) { return x.trim(); }).filter(Boolean);
            if (list.length) { if (!trying) selects[name] = list; edit([{ op: "set_select", name: name, options: list }]); }
            return chip();
          });
        });
      } },
      { sep: true },
      { k: "bullets", ic: "bullets", label: T.bullets, keys: "Ctrl+Shift+8", md: "- " }, { k: "checklist", ic: "checklist", label: T.checklist, keys: "Ctrl+Shift+9", md: "- [ ] " },
      { k: "callout", ic: "info", label: T.callout, md: "> [!NOTE]\n> " },
      { k: "code", ic: "code", label: T.codeBlock, md: "```\n\n```" },
      { k: "date", ic: "date", label: T.date, chip: function () { return "{{date:" + chips.day(0) + "}}"; }, open: true },
      { k: "divider", ic: "divider", label: T.divider, md: "---" },
      { k: "footnote", ic: "notes", label: T.footnote, chip: addFootnote },
      { k: "image", ic: "image", label: T.imageOrVideo, media: "image/png,image/jpeg,image/gif,image/webp,video/mp4,video/webm" },
      { k: "numbers", ic: "numbers", label: T.numbers, keys: "Ctrl+Shift+7", md: "1. " }, { k: "quote", ic: "quote", label: T.quote, md: "> " },
      { sep: true },
      { k: "formula", ic: "formula", label: T.formula, md: "```latex\nE = mc^2\n```" },
      { k: "chart", ic: "chart", label: T.chart, md: "```chart\n" + JSON.stringify({ type: "bar", title: "", x: "label", y: "value", data: [{ label: "A", value: 3 }, { label: "B", value: 5 }, { label: "C", value: 4 }] }, null, 2) + "\n```" },
      { k: "mention", ic: "mention", label: T.mention, chip: function () { return ask(T.mentionAsk, "").then(function (n) { return n ? "{{@" + n.replace(/[{}]/g, "").trim() + "}}" : null; }); } },
      { k: "toc", ic: "toc", label: T.toc, md: "```toc\n```" },
      { k: "toggle", ic: "caret", label: T.toggle, md: "> [!toggle]-" },
      { k: "text", ic: "text", label: T.text, md: "" }
    ];
  }
  /** A footnote: its mark goes where the caret is, its text ("[^n]: ") as a block at the end of the tab. */
  function addFootnote() {
    var n = 0;
    tabs.forEach(function (t) { t.blocks.forEach(function (b) { var re = /\[\^(\d+)\]/g, m; while ((m = re.exec(b.md))) n = Math.max(n, +m[1]); }); });
    var blocks = tab().blocks;
    insertBlock(blocks[blocks.length - 1].id, "[^" + (n + 1) + "]: ", null);
    return "[^" + (n + 1) + "]";
  }
  /** The caret at footnote n's "words", at the end of the tab, or right after its "mark" in the text. */
  function toFootnote(end, n) {
    var note = CSS.escape("[^" + n + "]" + (end === "words" ? ":" : "")), to = page.querySelector((end === "words" ? ".fn-num" : ".fn-ref") + '[data-md="' + note + '"]');
    var el = to && to.closest(".doc-blk[data-block]"), at = document.createRange(), sel = window.getSelection();
    if (!el) return;
    blocks.reveal(to);
    if (el.isContentEditable) el.focus({ preventScroll: true });
    at.selectNodeContents(to.parentNode); // the note's end
    if (end !== "words") at.setEndAfter(to);
    at.collapse(false); sel.removeAllRanges(); sel.addRange(at);
    if (!onScreen(el)) el.scrollIntoView({ block: "center" });
  }
  /** Ctrl+Alt+F: a new footnote; in a note or at its mark, to its other end. */
  function footnoteKey() {
    var r = E.caretRange(), el = currentBlockEl(), num = el && el.querySelector(".fn-def > .fn-num");
    if (num) return toFootnote("mark", num.getAttribute("data-md").slice(2, -2));
    var mark = r && pieceBefore(r);
    if (mark && mark.matches(".fn-ref")) return toFootnote("words", mark.getAttribute("data-md").slice(2, -1));
    insertHere(itemByKey("footnote"));
  }
  /** The chip or mark the caret stands right behind (a space between them does not count). */
  function pieceBefore(r) {
    var node = r.startContainer, inside = (node.nodeType === 1 ? node : node.parentNode).closest("[data-md]"); // at the end of a line it is in the chip
    if (inside) return inside;
    if (node.nodeType === 3) { if (node.nodeValue.slice(0, r.startOffset).replace(/\u00a0/g, " ").trim()) return null; node = node.previousSibling; }
    else node = node.childNodes[r.startOffset - 1];
    while (node && node.nodeType === 3 && !node.nodeValue.trim()) node = node.previousSibling;
    return node && node.nodeType === 1 && node.hasAttribute("data-md") ? node : null;
  }
  function itemByKey(k) { return blockItems().find(function (it) { return it.k === k; }); }
  // "@": ask Hermes, a person, a date, a dropdown, a checkbox, a tab; last, what was typed stays as it is
  function atItems(query) {
    var people = [];
    tabs.forEach(function (t) { t.blocks.forEach(function (b) { var re = /\{\{@([^{}\n]+)\}\}/g, m; while ((m = re.exec(b.md))) if (people.indexOf(m[1].trim()) < 0) people.push(m[1].trim()); }); });
    var day = chips.day, sets = Object.keys(selects).filter(function (name) { return selects[name].length; }).map(function (name) { return [name, selects[name]]; });
    chips.presets.forEach(function (set) { if (!sets.some(function (own) { return own[0] === set[0]; })) sets.push(set); });
    return [{ group: T.askGroup }, { k: "hermes", ic: "hermes", label: "Hermes", text: "@Hermes " }]
      .concat([{ group: T.people }]).concat(people.slice(0, 8).map(function (n) { return { k: n.toLowerCase(), ic: "person", label: n, chip: function () { return "{{@" + n + "}}"; } }; }))
      .concat([{ k: "mention", ic: "person", label: T.newMention, chip: function () { return ask(T.mentionAsk, "").then(function (n) { return n ? "{{@" + n.replace(/[{}]/g, "").trim() + "}}" : null; }); } }])
      .concat([{ group: T.dates }, { k: "date", ic: "date", label: T.date, open: true, chip: function () { return "{{date:" + day(0) + "}}"; } },
        { k: "today", ic: "date", label: T.today, chip: function () { return "{{date:" + day(0) + "}}"; } },
        { k: "tomorrow", ic: "date", label: T.tomorrow, chip: function () { return "{{date:" + day(1) + "}}"; } },
        { k: "yesterday", ic: "date", label: T.yesterday, chip: function () { return "{{date:" + day(-1) + "}}"; } }])
      .concat([{ group: T.dropdowns }, itemByKey("dropdown")]).concat(sets.map(function (set) {
        return { k: set[0].toLowerCase(), ic: "dropdown", label: set[0], open: true, dots: set[1].slice(0, 4).map(function (option) { return chips.colorOf(set[1], option); }), chip: function () { return readyChip(set); } };
      }))
      .concat([{ group: T.controls }, { k: "checkbox", ic: "checklist", label: T.checklistItem, line: "checklist" }])
      .concat(tabs.length > 1 ? [{ group: T.tabs }].concat(tabs.map(function (t) { var name = t.title || T.untitled; return { k: name.toLowerCase(), ic: "tab", label: name, chip: function () { return "[" + name.replace(/[\[\]]/g, "") + "](#t-" + t.id + ")"; } }; })) : [])
      .concat(query ? [{ sep: true }, { k: "keep", ic: "text", label: T.keepText.replace("{x}", function () { return "@" + query; }), keep: true }] : []);
  }
  function applyItem(it, el, replace) {
    var id = el ? el.getAttribute("data-block") : (tab().blocks.length ? tab().blocks[tab().blocks.length - 1].id : null);
    if (it.media) return pickMedia(id, it.media);
    if (it.line) { if (el) { turnInto([id], it.line); focusBlock(id, true); } return; } // the line itself becomes one
    if (it.text) { if (el) { el.focus(); document.execCommand("insertText", false, it.text); scheduleSave(el); } return; }
    if (it.chip) {
      var saved = E.caretRange() && E.caretRange().cloneRange();
      var chip = it.chip();
      if (chip && chip.then) chip.then(putChip); else putChip(chip); // one that asks first (a name, the options) comes later
      return;
    }
    function putChip(c) {
      if (!c) return; // its question left (Esc)
      var cur = id && blockEl(id), bb = id && blockOf(id);
      if (cur && bb && editable(bb) && !isCode(bb.md)) { // in the line, where the caret was
        if (trying) {
          var place = saved && cur.contains(saved.startContainer) ? saved : document.createRange();
          if (place !== saved) { place.selectNodeContents(lastLeaf(cur)); place.collapse(false); }
          return tryWords(cur, place, function (at) {
            at.deleteContents(); at.insertNode(document.createTextNode("\u00a0")); at.insertNode(at.createContextualFragment(md.inline(md.parseInline(c), imgSrc, R)));
          });
        }
        cur.focus();
        if (saved && cur.contains(saved.startContainer)) { var s0 = window.getSelection(); s0.removeAllRanges(); s0.addRange(saved); }
        else E.placeCaret(lastLeaf(cur), true);
        // Put in with the Range API: insertHTML refuses an empty line (the "/date" just taken out of it).
        var tmp = h("span"); tmp.innerHTML = md.inline(md.parseInline(c), imgSrc, R);
        var at = E.caretRange(), gap = document.createTextNode("\u00a0"), frag = document.createDocumentFragment();
        var made = tmp.firstElementChild;
        while (tmp.firstChild) frag.appendChild(tmp.firstChild);
        at.deleteContents(); at.insertNode(gap); at.insertNode(frag);
        var after = document.createRange(); after.setStartAfter(gap); after.collapse(true);
        var s1 = window.getSelection(); s1.removeAllRanges(); s1.addRange(after);
        markEmpty(cur, true); scheduleSave(cur);
        if (it.k === "footnote") { commit(); toFootnote("words", c.slice(2, -1)); return; }
        if (it.open && made) chipMenu(made); // its day, its option: picked right away
        return;
      }
      insertBlock(id, c, "end");
    }
    if (replace && el) {
      if (it.md === "---") return splitBlock(id, "---", id, "", "start"); // one edit
      drawAs(id, el, it.md);
      if (/^(```|\|)/.test(it.md)) writeBlock(id, it.md);
      if (/^\|/.test(it.md)) { var c1 = el.querySelector("td,th"); if (c1) { el.focus(); E.placeCaret(c1, true); } return; }
      if (/^```/.test(it.md) && !isWidget(it.md)) { var cd = el.querySelector("[contenteditable=plaintext-only]"); if (cd) { cd.focus(); E.placeCaret(cd, false); } return; }
      if (isWidget(it.md) && !isToc(it.md)) return /^```chart/.test(it.md) ? openData(el) : openSource(el); // a toc has nothing to fill in
      if (isToc(it.md)) return;
      var q0 = el.querySelector("blockquote");
      if (q0 && !q0.firstChild) q0.innerHTML = "<p><br></p>";
      var leaf = firstLeaf(el); if (leaf !== el && !leaf.textContent) leaf.innerHTML = "<br>";
      openNew(id);
      focusBlock(id, true); scheduleSave(el);
      return;
    }
    // a new table starts in its first cell
    insertBlock(id, it.md, /^\|/.test(it.md) ? "start" : "end").then(function (nid) { if (nid) openNew(nid); if (nid && isWidget(it.md) && !isToc(it.md)) (/^```chart/.test(it.md) ? openData : openSource)(blockEl(nid)); });
  }
  var slash = { open: false, el: null, block: null, items: [], idx: 0,
    trigger: "/",
    show: function (blockElm, trigger) {
      this.block = blockElm; this.open = true; this.idx = 0; this.trigger = trigger;
      this.el = this.el || document.body.appendChild(h("div", { "class": "doc-slash doc-rmenu", role: "menu" }));
      this.el.hidden = false; this.update();
    },
    spot: null, // {node, from, to}: the trigger and what was typed after it, up to the caret
    query: function () {
      var r = E.caretRange(), node = r && r.startContainer;
      if (!node || node.nodeType !== 3 || !this.block || !this.block.contains(node)) return null;
      var from = node.nodeValue.slice(0, r.startOffset).lastIndexOf(this.trigger);
      if (from < 0) return null;
      this.spot = { node: node, from: from, to: r.startOffset };
      return node.nodeValue.slice(from + 1, r.startOffset).replace(/\u200b/g, "").replace(/\u00a0/g, " ").toLowerCase(); // a typed space at the end of a line is a no-break space
    },
    update: function () {
      var q = this.query();
      if (q == null || q.length > 20 || /\s{2}/.test(q) || (this.trigger === ":" && !/^[a-z_]{2,}$/.test(q))) return this.close();
      var all = this.trigger === "@" ? atItems(q) : this.trigger === ":" ? chips.emoji(q).slice(0, 8) : blockItems();
      var match = function (it) { return it.k && (!q || it.keep || it.label.toLowerCase().indexOf(q) >= 0 || it.k.indexOf(q) >= 0); };
      this.items = all.filter(match);
      if (!this.items.some(function (it) { return !it.keep; })) return this.close();
      this.idx = Math.min(this.idx, this.items.length - 1);
      var me = this, nodes = [], n = 0, pendingHead = null, pendingSep = false;
      all.forEach(function (it) {
        if (it.group) { pendingHead = it.group; return; }
        if (it.sep) { pendingSep = !q || me.trigger === "@"; return; }
        if (!match(it)) return;
        if (pendingHead) { nodes.push(h("div", { "class": "doc-rm-hint", text: pendingHead })); pendingHead = null; }
        else if (pendingSep && nodes.length) nodes.push(h("div", { "class": "doc-rm-sep" }));
        pendingSep = false;
        var i = n++;
        nodes.push(h("button", { type: "button", "class": "doc-rm-item" + (i === me.idx ? " is-focus" : ""), html: (it.sign ? '<span class="doc-rm-noicon">' + it.sign + "</span>" : micon(it.ic)) + "<span>" + kit.esc(it.label) + "</span>" +
            (it.dots ? '<span class="doc-rm-dots">' + it.dots.map(function (c) { return '<i class="c-' + c + '"></i>'; }).join("") + "</span>" : ""),
          onmousedown: function (e) { e.preventDefault(); }, onclick: function () { me.pick(i); } }));
      });
      if (this.trigger === "/") nodes.push(h("div", { "class": "doc-rm-foot", text: T.slashHint }));
      this.el.replaceChildren.apply(this.el, nodes);
      var r = E.caretRange(), rc = r && r.getClientRects()[0] || this.block.getBoundingClientRect();
      placeMenu(this.el, rc.left, rc.bottom + 6, { getBoundingClientRect: function () { return rc; } }); // under the caret, else over it
      var on = this.el.querySelector(".is-focus"); if (on && on.scrollIntoView) on.scrollIntoView({ block: "nearest" });
    },
    key: function (e) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); this.idx = (this.idx + (e.key === "ArrowDown" ? 1 : this.items.length - 1)) % this.items.length; this.update(); return true; }
      if (e.key === "Enter") { e.preventDefault(); this.pick(this.idx); return true; }
      if (e.key === "Escape") { e.preventDefault(); this.close(); return true; }
      return false;
    },
    pick: function (i) {
      var it = this.items[i], el = this.block, spot = this.spot;
      this.close();
      if (!it || !el || it.keep || !el.contains(spot.node)) return;
      function select(from, to) { getSelection().setBaseAndExtent(spot.node, from, spot.node, to); }
      if (it.text) { select(spot.from, spot.to); return applyItem(it, el, false); } // over the query: a space left alone at a line's end would go
      // take the "/query" out of the block, and nothing after it
      spot.node.nodeValue = spot.node.nodeValue.slice(0, spot.from) + spot.node.nodeValue.slice(spot.to);
      var empty = !el.textContent.trim() && !el.querySelector("[data-md],img");
      if (it.chip) { select(spot.from, spot.from); return applyItem(it, el, false); }
      if (empty) return applyItem(it, el, true);
      scheduleSave(el);
      applyItem(it, el, false);
    },
    close: function () { this.open = false; if (this.el) this.el.hidden = true; }
  };

  // ------------------------------------------------------------------ pictures and videos: insert, paste, drop
  var MEDIA_TYPE = /^(image\/(png|jpeg|gif|webp)|video\/(mp4|webm))$/;
  function upload(file, afterId) {
    if (!file || !MEDIA_TYPE.test(file.type)) return;
    if (file.size > 8 * 1024 * 1024) return kit.toast(T.mediaBig, 0, "error"); // docs.py MAX_UPLOAD
    var rd = new FileReader();
    rd.onload = function () {
      hm.doc.upload(rd.result).then(function (r) {
        docFiles[r.name] = rd.result;
        insertBlock(afterId, "![" + (file.name || "").replace(/\.[^.]+$/, "").replace(/[\[\]]/g, "") + "](" + r.src + ")", null);
      }).catch(toastError);
    };
    rd.readAsDataURL(file);
  }
  function pickMedia(afterId, types) {
    var inp = h("input", { type: "file", accept: types, style: "display:none" });
    document.body.appendChild(inp);
    inp.addEventListener("change", function () { if (inp.files[0]) upload(inp.files[0], afterId); inp.remove(); });
    inp.click();
  }
  page.addEventListener("paste", function (e) {
    var el = e.target.closest && e.target.closest(".doc-blk[data-block]");
    if (!el || !live || el.hasAttribute("data-source")) return;
    if (el.querySelector("[contenteditable=plaintext-only]")) { e.preventDefault(); document.execCommand("insertText", false, e.clipboardData.getData("text/plain")); return; }
    var files = Array.prototype.filter.call(e.clipboardData.files || [], function (f) { return MEDIA_TYPE.test(f.type); });
    if (files.length) { e.preventDefault(); files.forEach(function (f) { upload(f, el.getAttribute("data-block")); }); return; }
    e.preventDefault();
    var into = E.caretRange() && cellOf(E.caretRange().startContainer);
    if (into && tables.pasteCells(into, e.clipboardData)) return;
    insertForeign(el, e.clipboardData);
  });
  /** What was pasted or dropped at the caret in the block `el`: HTML and plain text alike become the doc's own Markdown. */
  function insertForeign(el, data) {
    var htmlData = data.getData("text/html"), plain = data.getData("text/plain");
    var own = data.getData("application/x-hermes-doc"); // whole blocks copied from a doc (blocks.js)
    var mdText = own ? own : htmlData ? E.toMd(window.docClean.html(htmlData)) : plain;
    if (mdText.length > MAX_TEXT_CHARS) return kit.toast(T.importBig, 0, "error"); // still on the clipboard: nothing of it is cut
    var parsed = md.parse(mdText);
    if (parsed.length <= 1 && (!parsed[0] || parsed[0].t === "p") && mdOf(el).length + mdText.length <= MAX_OP_CHARS) { // words: in place, formatted
      var span = h("span"); span.innerHTML = parsed[0] ? md.inline(parsed[0].c, imgSrc, R) : "";
      document.execCommand("insertHTML", false, span.innerHTML || kit.esc(plain));
      scheduleSave(el);
      return;
    }
    save(false); // its own words first (the outbox keeps the order), the pasted blocks after them, at once
    insertBlock(el.getAttribute("data-block"), mdText, null);
  }
  page.addEventListener("dragover", function (e) { if (live && e.dataTransfer && Array.prototype.some.call(e.dataTransfer.items || [], function (i) { return i.kind === "file"; })) e.preventDefault(); });
  var draggedHere = false; // the doc's own words, dragged from one place to another: the browser moves them
  document.addEventListener("dragstart", function () { draggedHere = true; });
  document.addEventListener("dragend", function () { draggedHere = false; });
  page.addEventListener("drop", function (e) {
    if (!live || !e.dataTransfer) return;
    var el = e.target.closest && e.target.closest(".doc-blk[data-block]");
    if (!e.dataTransfer.files.length) {
      if (draggedHere || !el || !el.isContentEditable) return; // a code block (its code alone is editable) takes plain text by itself
      e.preventDefault();
      var spot = document.caretRangeFromPoint(e.clientX, e.clientY);
      if (!spot || !el.contains(spot.startContainer)) return;
      el.focus({ preventScroll: true });
      getSelection().removeAllRanges(); getSelection().addRange(spot);
      insertForeign(el, e.dataTransfer);
      return;
    }
    e.preventDefault();
    Array.prototype.forEach.call(e.dataTransfer.files, function (f) { upload(f, el ? el.getAttribute("data-block") : null); });
  });
  // A click below the last block: type at the end. The caret goes into a line of the page's own (not a block of
  // the doc yet): the first thing typed there makes it one (an edit with those words); left untouched, it goes
  // when it loses the focus, and nothing was saved, no revision, no history entry (the round-3 run saw an empty
  // paragraph saved by a click).
  var ghost = null, ghosts = 0;
  function dropGhost() { if (ghost) { var g = ghost; ghost = null; clearTimeout(g.timer); (g.closest(".doc-ghostwrap") || g).remove(); } }
  // In Suggesting mode it stays that line until it is left: what is typed in it is one suggestion (its key), of any number of
  // paragraphs. under: the block it follows (else it stands below the last).
  function saveGhost() {
    var g = ghost, text = g && E.toMd(g);
    if (!g || !g.key || text === g.saved) return;
    clearTimeout(g.timer);
    g.saved = text;
    propose([{ op: "insert", after: realIds[g.under] || g.under, md: text, key: g.key }]);
  }
  function leaveGhost() {
    saveGhost();
    var g = ghost, emptied = g && g.saved === "" && suggestions.find(function (sg) { return sg.key === g.key; });
    dropGhost();
    if (emptied) hm.doc.decide(emptied.id, "reject").then(function () { return pull(true); }).catch(toastError);
    else if (g && g.saved) patch();
  }
  function ghostLine(under) {
    if (ghost) leaveGhost();
    commit();
    var wrap = h("div", { "class": page.className + " doc-ghostwrap" }), g = h("div", { "class": "doc-blk doc-ghost is-empty", contenteditable: "true", "data-ph": T.typeHint, html: "<p><br></p>" });
    if (under) blockEl(under).after(g); else { wrap.appendChild(g); page.after(wrap); }
    ghost = g;
    if (mode === "suggest") {
      var last0 = tab().blocks[tab().blocks.length - 1];
      g.under = under || last0 && last0.id || null; g.key = "line-" + PAGE + "-" + (++ghosts); g.saved = "";
      g.addEventListener("paste", function (e) { e.preventDefault(); document.execCommand("insertText", false, e.clipboardData.getData("text/plain")); });
    }
    g.addEventListener("keydown", function (e) { if (e.key === "Enter" && !(g.key && g.textContent.trim())) e.preventDefault(); }); // an empty line does not split
    g.addEventListener("input", function () {
      if (composing || ghost !== g) return;
      if (g.key) {
        g.classList.toggle("is-empty", !g.textContent.trim());
        clearTimeout(g.timer); g.timer = setTimeout(saveGhost, SAVE_PAUSE);
        return;
      }
      var text = E.toMd(g);
      if (!s(text)) return;
      dropGhost();
      var last = tab().blocks[tab().blocks.length - 1];
      insertBlock(last ? last.id : null, text, "end");
      var nb = tab().blocks[tab().blocks.length - 1], el = nb && blockEl(nb.id);
      if (el && slashTyped(el)) slash.show(el, slashTyped(el));
    });
    g.addEventListener("compositionend", function () { setTimeout(function () { if (ghost === g) g.dispatchEvent(new Event("input")); }, 0); });
    g.addEventListener("focusout", function () { setTimeout(function () { if (ghost === g && document.activeElement !== g) leaveGhost(); }, 0); });
    g.focus(); E.placeCaret(g.firstChild, false);
  }
  view.addEventListener("click", function (e) {
    if (!live || mode === "view" || e.target !== view && e.target !== page) return;
    var last = tab().blocks[tab().blocks.length - 1];
    if (last && editable(last) && !s(last.md)) return focusBlock(last.id, true);
    if (last) ghostLine();
  });

  // ------------------------------------------------------------------ asking Hermes in the doc
  function toChat(kind, txt, blocks, selection, extra) {
    return hm.doc.ask(Object.assign({ kind: kind, tab: tab().id, tabTitle: tab().title, blocks: blocks, selection: selection || "", text: txt }, extra || {}))
      .then(function (r) {
        var sent = !(r && r.mode === "declined");
        if (sent) kit.toast(r && r.mode === "draft" ? T.drafted : T.sent, 0, "success");
        return sent;
      })
      .catch(function (e) { kit.toast(String(e && e.message || e), 0, "error"); return false; });
  }
  function askHere(id, request) {
    var b = blockOf(id);
    b.md = "@Hermes " + request;
    pendingAsks[id] = true;
    focused = null;
    edit([{ op: "replace", block: id, md: b.md }]);
    drawBlock(b, blockEl(id));
    toChat("ask", request, [id]).then(function (sent) {
      var now = blockOf(id);
      if (sent) return;
      delete pendingAsks[id];
      if (now && blockEl(id)) drawBlock(now, blockEl(id));
    });
  }

  // ------------------------------------------------------------------ the margin: comment cards and suggestion cards
  // data-flash-keep: a block the host flashes (a thread's Show) stays off its cards and icons (bridge.js keepClear)
  var margin = h("div", { "class": "doc-margin", "aria-label": T.comment, "data-flash-keep": "" });
  view.appendChild(margin);
  var pins = [], cardsHidden = false;
  function tabOfPin(p) { var id = (/^#blk-([\w-]+)/.exec(p.selector) || [])[1]; return tabs.findIndex(function (t) { return t.blocks.some(function (b) { return b.id === id; }); }); }
  function commentsIn(i) { return pins.filter(function (p) { return tabOfPin(p) === i; }).length; }
  function drawMargin() {
    if (!live) return;
    if (mode === "view") { // no cards and no marked words: the doc as a reader sees it
      margin.replaceChildren(); view.classList.remove("has-mini");
      page.querySelectorAll("mark.doc-cq").forEach(unQuote);
      return;
    }
    var cards = [];
    suggestions.forEach(function (sg) {
      var anchor = sg.kind === "insert" ? page.querySelector('[data-sug="' + sg.id + '"]') : blockEl(sg.block);
      if (!anchor) return;
      cards.push({ el: anchor, node: h("div", { "class": "doc-card is-sug", "data-comment-keep": "" }, [
        h("div", { "class": "doc-card-head" }, [
          h("span", { "class": "doc-card-who" + (sg.by === "hermes" ? " is-hermes" : ""), text: sg.by === "hermes" ? T.byH : T.byYou }),
          h("span", { "class": "doc-card-when", text: sg.at ? kit.date(sg.at, true) : "" }),
          h("button", { type: "button", "class": "doc-card-ok", "data-sid": sg.id, "data-decide": "accept", title: T.accept, "aria-label": T.accept, text: "✓", onclick: function () { decide(sg.id, "accept"); } }),
          h("button", { type: "button", "class": "doc-card-no", "data-sid": sg.id, "data-decide": "reject", title: T.reject, "aria-label": T.reject, text: "✕", onclick: function () { decide(sg.id, "reject"); } })]),
        h("div", { "class": "doc-card-text", text: sg.kind === "replace" ? T.sReplace : sg.kind === "insert" ? T.sInsert : sg.kind === "move" ? moveWords(sg) : T.sDelete })]) });
    });
    // The commented words are marked while their thread is open: a resolved one's mark goes with its card.
    var want = {};
    pins.forEach(function (p) { if (p.quote) want[p.selector + "\n" + p.quote] = true; });
    page.querySelectorAll("mark.doc-cq").forEach(function (m) { if (!want[m.getAttribute("data-cq")]) unQuote(m); });
    // Beside the page when there is room; else each suggestion's card folds to a small mark that opens on a click,
    // and a comment shows only its numbered mark by its part (bridge.js badge, as in every type: V6s, its folded card
    // was a second, unnumbered mark for the same thread).
    view.classList.remove("has-mini");
    var pr = page.getBoundingClientRect(), vr0 = view.getBoundingClientRect();
    var marked = pins.filter(function (p) { try { return !!page.querySelector(p.selector); } catch (_) { return false; } });
    // the cards past the commented parts' numbered marks (by their parts' right: up to 24 px wide, 6 px off)
    var edge = marked.reduce(function (m, p) { return Math.max(m, page.querySelector(p.selector).getBoundingClientRect().right + 38); }, pr.right + 24);
    var left = edge - vr0.left, room = vr0.width - left - 12;
    var mini = vr0.right - pr.right - 36 < 170 && cards.length + marked.length > 0; // as before the marks: 170 px past the page
    if (!mini && !cardsHidden) marked.forEach(function (p) {
      var anchor = page.querySelector(p.selector);
      var node = h("div", { "class": "doc-card", "data-comment-keep": "", tabindex: "0", role: "button" }, [
        h("div", { "class": "doc-card-head" }, [
          h("span", { "class": "doc-card-who" + (p.author === "hermes" ? " is-hermes" : ""), text: p.author === "hermes" ? T.byH : T.byYou }),
          h("span", { "class": "doc-card-when", text: p.at ? kit.date(p.at, true) : "" })]),
        h("div", { "class": "doc-card-text", text: p.text }),
        p.replies ? h("div", { "class": "doc-card-rep", text: p.replies + " " + (p.replies === 1 ? T.reply1 : T.replies) }) : null]);
      node.addEventListener("click", function () { hm.openPin && hm.openPin(p.n); });
      cards.push({ el: anchor, node: node });
    });
    marked.forEach(function (p) { if (p.quote) hiQuote(page.querySelector(p.selector), p.quote, p.selector + "\n" + p.quote); });
    view.classList.toggle("has-mini", mini); // the page leaves a lane for the marks
    if (mini) pr = page.getBoundingClientRect();
    margin.style.left = (mini ? pr.right - vr0.left - 28 : left) + "px";
    margin.style.width = (mini ? 22 : Math.min(270, room)) + "px";
    cards.forEach(function (c) {
      c.node.classList.toggle("is-mini", mini);
      if (!mini) return;
      [["tabindex", "0"], ["role", "button"], ["aria-expanded", "false"], ["aria-label", T.suggestion]].forEach(function (pair) { c.node.setAttribute(pair[0], pair[1]); });
      c.node.addEventListener("click", function (e) {
        if (e.target.closest("button")) return;
        var was = c.node.classList.contains("is-open");
        margin.querySelectorAll(".doc-card.is-open").forEach(function (n) { n.classList.remove("is-open"); n.setAttribute("aria-expanded", "false"); });
        c.node.classList.toggle("is-open", !was); c.node.setAttribute("aria-expanded", String(!was));
      }, true);
    });
    margin.replaceChildren.apply(margin, cards.map(function (c) { return c.node; }));
    var vr = view.getBoundingClientRect(), y0 = 0;
    cards.map(function (c) { return { c: c, y: c.el.getBoundingClientRect().top - vr.top + view.scrollTop }; })
      .sort(function (a, b) { return a.y - b.y; })
      .forEach(function (x) { var top = Math.max(x.y, y0); x.c.node.style.top = top + "px"; y0 = top + (mini ? 26 : x.c.node.offsetHeight + 8); });
  }
  margin.addEventListener("keydown", function (e) { // a comment's card opens its thread, a folded suggestion's opens itself
    if (e.key !== "Enter" && e.key !== " " || !e.target.matches(".doc-card[role=button]")) return;
    e.preventDefault(); e.target.click();
  });
  function moveWords(sg) { // where a proposed move takes its block
    var after = sg.after && blockEl(sg.after);
    return after ? T.sMoveAfter.replace("{x}", function () { return after.textContent.trim().slice(0, 40); }) : T.sMoveTop;
  }
  function hiQuote(el, q, key) { // the commented words, lightly marked (still the doc's words: editor.js inlineMd)
    if (el.querySelector("mark.doc-cq") || !q) return;
    var w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), t;
    while ((t = w.nextNode())) {
      var i = t.nodeValue.indexOf(q);
      if (i >= 0) { var r = document.createRange(); r.setStart(t, i); r.setEnd(t, i + q.length); var m = document.createElement("mark"); m.className = "doc-cq"; m.setAttribute("data-cq", key); try { r.surroundContents(m); } catch (_) {} return; }
    }
  }
  /** The open threads' marks inside el, drawn again from its Markdown (which has none): drawMargin is not run
   *  for a block drawn again on its own (a commit when the focus leaves it, as when a comment draft is discarded). */
  function markQuotes(el) {
    if (mode === "view") return;
    (pins || []).forEach(function (p) {
      if (!p.quote) return;
      var anchor; try { anchor = page.querySelector(p.selector); } catch (_) {}
      if (anchor && (anchor === el || el.contains(anchor))) hiQuote(anchor, p.quote, p.selector + "\n" + p.quote);
    });
  }
  function unQuote(m) { // the words back as they were
    var p = m.parentNode;
    if (!p) return;
    while (m.firstChild) p.insertBefore(m.firstChild, m);
    p.removeChild(m);
    p.normalize();
  }
  if (live && hm.on) hm.on("pins", function (items) { pins = items || []; drawMargin(); drawRail(); });
  if (live && hm.on) hm.on("pins-hidden", function (d) { cardsHidden = !!(d && d.on); drawMargin(); }); // the cards go with the numbered marks
  // An open thread's numbered mark by its part (bridge.js), found again wherever the part is drawn: a block drawn
  // again, another tab shown (V6s: a thread's part not drawn when the marks came had none).
  if (live && hm.locate) hm.locate(function (sel) {
    return { el: page, box: function () {
      if (mode === "view") return null; // Viewing hides the threads' numbered marks too
      var a; try { a = page.querySelector(sel); } catch (_) {}
      if (!a || !a.getClientRects().length) return null;
      var r = a.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height };
    } };
  });
  var marginRaf = 0; // a resize fires many times a frame; the cards are laid out once
  window.addEventListener("resize", function () { if (!marginRaf) marginRaf = requestAnimationFrame(function () { marginRaf = 0; drawMargin(); }); });
  function decide(sid, verdict) {
    hm.doc.decide(sid, verdict).then(function () { return pull(true); }).catch(function (e) { if (/no longer fits/.test(e && e.message)) kit.toast(T.sugStale, 0, "error"); else toastError(e); });
  }

  // ------------------------------------------------------------------ live: Hermes' changes appear here
  // The "Hermes is here" mark on the section it writes next follows kit.hermesWork (a run in flight that
  // changed the doc): it goes when that run ends, not minutes later.
  function hermesNow() {
    var on = kit.hermesWork.on();
    if (on === hermesActive) return;
    hermesActive = on;
    tab().blocks.forEach(function (b) { if (pendingOf(b.md) !== null && blockEl(b.id)) drawBlock(b, blockEl(b.id)); });
  }
  kit.hermesWork.change(hermesNow);
  var pulling = null;
  function pull(force) {
    if (!live) return Promise.resolve();
    if (pulling) return force ? pulling.then(function () { return pull(true); }) : pulling; // a forced read sees what is there now
    var t = tab();
    pulling = hm.doc.read(t.id, force ? null : t.rev).then(function (r) {
      if (typeof r.hermes_active === "boolean") { kit.hermesWork.seen(r.hermes_active, r.hermes_left, r.hermes_ago); hermesNow(); }
      if (!force && !(r.changed && r.changed.length) && !(r.removed && r.removed.length) && r.rev === t.rev && r.tabs.length === tabs.length) return;
      var byHermes = (r.changed || []).filter(function (c) { return c.by === "hermes"; }).map(function (c) { return c.id; });
      return (force && r.blocks ? Promise.resolve(r) : hm.doc.read(t.id, null)).then(function (full) { merge(full, byHermes); });
    }).catch(function () {}).then(function () { pulling = null; });
    return pulling;
  }
  /** The tabs not in view as the server has them now: only the one in view is read as it changes. */
  async function freshTabs() {
    if (!live) return;
    await pull(true);
    await Promise.all(tabs.filter(function (t) { return t !== tab() && t.now > t.rev; }).map(async function (t) {
      var full = await hm.doc.read(t.id, null);
      if (t === tab() || full.rev < t.rev) return;
      t.srv = full.blocks.map(function (b) { return b.id; });
      t.known = replayOps(full.blocks, outboxOf(t), realIds);
      t.blocks = t.known.slice();
      t.rev = full.rev;
    }));
  }
  function outboxOf(t) { return outbox.filter(function (e) { return e.t === t; }); }
  function merge(full, flash) {
    var byId = {};
    tabs.forEach(function (t) { byId[t.id] = t; });
    var seen = byId[full.tab];
    if (seen && staleRead(full.rev, seen.rev, seen.acked)) return; // sent before a save landed, come after it: old text
    var curId = tab().id;
    tabs = full.tabs.map(function (o) { var t = byId[o.id] || { id: o.id, blocks: [], rev: 0 }; t.title = o.title; t.now = o.rev; return t; });
    cur = Math.max(0, tabs.findIndex(function (t) { return t.id === curId; }));
    var t = tabs[cur];
    if (typeof full.edits === "number") edits = full.edits;
    selects = full.selects || {}; settings = full.settings || {}; suggestions = full.suggestions || [];
    // A setting the person changed whose save is still on its way stays as they set it (a read sent before it
    // landed said the old one: two quick presses of Full width left the page narrow and the doc wide).
    outbox.forEach(function (e) { e.ops.forEach(function (o) { if (o.op === "settings") for (var k in o.set) settings[k] = o.set[k]; }); });
    applySettings();
    if (t.id !== full.tab) return;
    // An edit the server applied whose answer never came (an error after it, a lost connection): the read
    // says so (done: cid -> its blocks), so it is settled here and never sent, nor shown, twice.
    var done = full.done || {}, settled = false;
    while (outbox.length && !outbox[0].flying && Object.prototype.hasOwnProperty.call(done, outbox[0].cid)) {
      var e0 = outbox.shift(), r0 = { ok: true, rev: full.rev, per_op: done[e0.cid], repeat: true };
      clearTimeout(retryTimer); retryTimer = null; retryMs = 0; settled = true;
      took(e0, r0); e0.done(r0);
    }
    // The block being typed in keeps the person's words (theirs win until they pause), Hermes' change to it
    // included: the save then meets it as a conflict and keeps their words as a suggestion (see conflicted).
    // Every edit still in the outbox is played over the server's blocks (replayOps): a failed or slow save,
    // a split, a new or moved block, a paste, is never taken back by a read.
    var keepMd = {};
    var f = focused, fel = f && blockEl(f.id), mine = fel ? f.id : null, act = null, local = null;
    if (mine) {
      var srv = full.blocks.find(function (b) { return b.id === mine; });
      local = (blockOf(mine) || {}).md;
      if (f.sug && srv) f.theirs = srv.md;
      act = onRead(!!srv, !!srv && srv.md === local, dirty(f, fel));
      if (act === "redraw" && mode === "suggest" && f.saved !== local) act = "suggested"; // Hermes' text is the doc's, the person's suggestion stays in sight
      if (act === "keep" || act === "readd") keepMd[mine] = local;
    }
    var was = t.blocks;
    t.srv = full.blocks.map(function (b) { return b.id; }); // what the server has: an edit it refuses is made to fit it (mend)
    t.known = replayOps(full.blocks, outboxOf(t), realIds);
    var m = mergeBlocks(t.known, was, keepMd);
    t.blocks = m.blocks;
    m.back.forEach(function (x) { if (x.id === mine) f.sug = false; }); // gone there: its words go back in as a new block
    if (act === "drop") { clearTimeout(f.timer); focused = null; }
    t.rev = full.rev;
    flash.forEach(function (id) { delete pendingAsks[id]; });
    patch(act === "redraw");
    if (settled) { if (!outbox.length) setStatus(""); pump(); }
    flash.forEach(function (id) {
      if (id === mine && act !== "redraw") return; // still the person's words there
      var el = blockEl(id);
      if (!el) return;
      el.classList.add("by-hermes"); el.title = T.byHermes;
      setTimeout(function () { el.classList.remove("by-hermes"); el.removeAttribute("title"); }, 2400);
    });
  }
  // While the person types, and until it is saved, the host lets a newer version wait; its "finish" ends that.
  var toldEditing = false;
  function tellEditing() {
    var on = unsaved() || !!focused;
    if (on === toldEditing) return;
    toldEditing = on;
    hm.editing(on);
  }
  if (live && hm.editing) {
    ["focusin", "focusout", "input"].forEach(function (type) { window.addEventListener(type, function () { setTimeout(tellEditing, 0); }, true); });
    hm.on("finish", function () { settleFields(); commit(); if (document.activeElement) document.activeElement.blur(); flush(false); tellEditing(); });
  }
  if (live) {
    hm.on("doc", function () { pull(false); });
    setInterval(function () { if (!document.hidden && !(focused && sending)) pull(false); }, 2500);
  }

  // ------------------------------------------------------------------ view context (with the next chat message)
  function sendView() {
    kit.view(function () {
      var head = kit.inView("#doc-page h1, #doc-page h2, #doc-page h3");
      var sel = "", ids = focused ? [focused.id] : blocks.picked(), s0 = selectedBlocks();
      if (s0) { sel = s0.text; ids = s0.ids; }
      return { mode: focused ? "edit" : "read", suggesting: mode === "suggest" || undefined, tab: { id: tab().id, title: tab().title, rev: tab().rev },
        section: head ? head.textContent.trim().slice(0, 80) : null,
        selected: sel ? [sel.trim().slice(0, 300)] : [], blocks: ids.slice(0, 20),
        asking: Object.keys(pendingAsks), version: C.version, edits: edits, dirty: !!(outbox.length || focused && focused.timer) };
    });
  }
  window.addEventListener("scroll", sendView, { passive: true });
  document.addEventListener("selectionchange", sendView);

  // ------------------------------------------------------------------ chrome (the top row, the bar at the foot, the rail, the panel)
  function sep() { return h("span", { "class": "doc-sep" }); }
  function inBars(node) { return bar.contains(node) || footEl.contains(node); }
  function barBtn(label, html, fn, cls) {
    var b = h("button", { type: "button", "class": "kit-btn doc-tool" + (cls ? " " + cls : ""), title: label, "aria-label": label, html: html });
    b.addEventListener("mousedown", function (e) { e.preventDefault(); }); // the caret stays where it is
    b.addEventListener("click", fn);
    return b;
  }
  var CARET = kit.icon("caretDown", "doc-caret");
  function pressed(b, on) { b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", String(on)); }
  // The rail stands at the left where there is room for it. Where there is not, the tabs are in a pill in the top row, and the
  // headings are dashes at the left edge that open the rail over the page.
  var railOn = true, dashesOn = true, dashes = document.getElementById("doc-dashes");
  function railFits() { return innerWidth >= (panelEl.hidden || innerWidth < 900 ? 760 : 1100); }
  var railBtn = barBtn(T.tabs, "<span>" + kit.esc(T.tabs) + "</span>" + CARET, function () { railOn = !railOn; drawChrome(); }, "doc-railbtn");
  var tabBtn = barBtn(T.tabs, "", function () {
    kit.menu(tabBtn, tabs.map(function (t, i) { return { icon: "doc-tab", on: i === cur, label: t.title || T.untitled, onClick: function () { goTab(i); } }; })
      .concat(live && mode !== "view" ? [{ sep: true }, { icon: "plus", label: T.newTab, onClick: newTab }].concat(tabItems()) : [],
        [{ sep: true }, { icon: "doc-toc", label: T.onPage, on: dashesOn, onClick: function () { dashesOn = !dashesOn; drawChrome(); } }]));
  }, "doc-tabbtn");
  function openRail(on) {
    if (on === toc.classList.contains("is-over")) return;
    toc.classList.toggle("is-over", on); toc.hidden = !on && !railBtn.classList.contains("is-on");
    dashes.setAttribute("aria-expanded", String(on));
  }
  dashes.title = T.rail; dashes.setAttribute("aria-label", T.rail);
  dashes.addEventListener("click", function () { openRail(true); toc.querySelector("a, button").focus(); });
  dashes.addEventListener("mouseenter", function () { openRail(true); });
  toc.addEventListener("mouseleave", function () { if (!toc.contains(document.activeElement)) openRail(false); });
  toc.addEventListener("click", function (e) { if (e.target.closest("a, .doc-railname")) openRail(false); });
  document.addEventListener("pointerdown", function (e) { if (!toc.contains(e.target)) openRail(false); });
  toc.addEventListener("keydown", function (e) { if (e.key === "Escape" && toc.classList.contains("is-over")) { e.preventDefault(); openRail(false); dashes.focus(); } });
  function drawTabs() { tabBtn.innerHTML = (tabs.length > 1 ? "<b>" + tabs.length + "</b>" : "") + "<span>" + kit.esc(tab().title || T.untitled) + "</span>" + CARET; }
  function goTab(i) {
    if (i === cur) return;
    leavePast(); settleFields(); commit(); cur = i; focused = null;
    render(); pull(true); sendView(); drawPanel();
  }
  function newTab() {
    if (cannotSuggest()) return;
    ask(T.tabName, T.newTab).then(function (name) {
      if (!name) return;
      edit([{ op: "add_tab", title: name, md: "" }]).then(function (r) {
        noteTab(true, { id: r.new_tab, title: name, at: tabs.length, blocks: [{ md: "" }] });
        return showTab(r.new_tab);
      }).then(function () { if (tab().blocks.length) focusBlock(tab().blocks[0].id, false); });
    });
  }
  function showTab(id) { return pull(true).then(function () { var i = tabs.findIndex(function (t) { return t.id === id; }); if (i >= 0) goTab(i); return pull(true); }); }
  /** A tab added or deleted, as a step. was: {id, title, at, blocks}. */
  function noteTab(added, was) {
    var from = tab().id; // where the step is taken from: the added tab stands beside it, the deleted one stood there
    function put() { return edit([{ op: "add_tab", id: was.id, title: was.title, at: was.at, blocks: was.blocks }]).then(function () { return showTab(was.id); }); }
    async function remove() { await showTab(was.id); await edit([{ op: "delete_tab" }]); return showTab(from); }
    async function check(redo) {
      if (redo === added) return true; // it comes back: nothing to write over
      if (tabs.length < 2 || !tabs.some(function (t) { return t.id === was.id; })) return false;
      await showTab(was.id);
      return tab().blocks.map(function (b) { return s(b.md); }).join("\n") === was.blocks.map(function (b) { return s(b.md); }).join("\n");
    }
    noteOther({ tab: from, check: check, back: added ? remove : put, again: added ? put : remove });
  }
  function renameTab() {
    if (cannotSuggest()) return;
    ask(T.tabName, tab().title).then(function (name) {
      if (!name || name === tab().title) return;
      var had = tab().title;
      function put(title) { edit([{ op: "rename_tab", title: title }]); if (trying) return; tab().title = title; drawRail(); }
      put(name);
      noteOther({ check: async function (redo) { return tab().title === (redo ? had : name); }, back: function () { put(had); }, again: function () { put(name); } });
    });
  }
  function duplicateTab() {
    if (cannotSuggest()) return;
    commit();
    var copy = { title: T.copyOf.replace("{x}", function () { return tab().title || T.untitled; }), at: cur + 1, blocks: tab().blocks.map(function (b) { return { md: b.md }; }) };
    edit([{ op: "add_tab", title: copy.title, at: copy.at, blocks: copy.blocks }]).then(function (r) { noteTab(true, Object.assign(copy, { id: r.new_tab })); return showTab(r.new_tab); });
  }
  function moveTab(step) {
    if (cannotSuggest()) return;
    var from = cur, to = cur + step;
    function put(at) { return edit([{ op: "move_tab", at: at }]).then(function () { return pull(true); }).then(drawRail); }
    put(to);
    noteOther({ check: async function (redo) { return cur === (redo ? from : to); }, back: function () { return put(from); }, again: function () { return put(to); } });
  }
  function tabItems() {
    return [{ icon: "pencil", label: T.rename, onClick: renameTab }, { icon: "copy", label: T.dupTab, onClick: duplicateTab },
      cur > 0 ? { icon: "doc-up", label: T.tabUp, onClick: function () { moveTab(-1); } } : null, cur < tabs.length - 1 ? { icon: "doc-down", label: T.tabDown, onClick: function () { moveTab(1); } } : null,
      tabs.length > 1 ? { icon: "trash", label: T.delTab, onClick: removeTab } : null];
  }
  function removeTab() {
    if (cannotSuggest()) return;
    commit();
    var was = { id: tab().id, title: tab().title, at: cur }, next = tabs[cur ? cur - 1 : 1].id;
    // its words as the server has them, once everything typed there has landed: an undo puts exactly those back
    Promise.all(outbox.map(function (e) { return e.promise; })).then(function () { return pull(true); }).then(function () {
      was.blocks = tab().blocks.map(function (b) { return { id: b.id, md: b.md }; });
      return edit([{ op: "delete_tab" }]);
    }).then(function (r) {
      if (!r || r.ok === false) return;
      return showTab(next).then(function () { noteTab(false, was); offerUndo(T.tabDeleted); });
    }).catch(toastError);
  }
  function setSettings(patch) {
    if (cannotSuggest()) return;
    var had = {}, k;
    for (k in patch) had[k] = settings[k] == null ? null : settings[k];
    function put(values) {
      for (var name in values) settings[name] = values[name];
      applySettings(); drawMargin(); sayViewCommands();
      return edit([{ op: "settings", set: values }]);
    }
    function are(values) { return Object.keys(values).every(function (name) { return (settings[name] == null ? null : settings[name]) === values[name]; }); }
    put(patch);
    noteOther({ check: async function (redo) { return are(redo ? had : patch); }, back: function () { return put(had); }, again: function () { return put(patch); } });
  }
  /** What the title menu lists for this page: its View commands, and "history" (a row of its own there). Each has a key, so all of it is in reach without the host too. */
  function viewItems() {
    return [{ id: "zoomOut", label: T.zoomOut, keys: "Ctrl+-", disabled: zoom <= ZOOMS[0], onClick: function () { setZoom(zoomStep(zoom, -1)); } },
      { id: "zoomIn", label: T.zoomIn, keys: "Ctrl+=", disabled: zoom >= ZOOMS[ZOOMS.length - 1], onClick: function () { setZoom(zoomStep(zoom, 1)); } },
      { id: "zoom100", label: T.zoom100, keys: "Ctrl+0", on: zoom === 1 && !zoomFit, onClick: function () { setZoom(1); } },
      { id: "fit", label: T.zoomFit, keys: "Alt+Shift+F", on: zoomFit, onClick: function () { setZoom(zoomFit ? 1 : "fit"); } },
      { id: "wide", label: T.width, keys: "Alt+Shift+W", on: !!settings.wide, disabled: !live || mode === "view", onClick: function () { setSettings({ wide: !settings.wide }); } },
      { id: "history", label: T.hist, keys: "Alt+Shift+H", disabled: !live, onClick: function () { showPanel(); } }];
  }
  var viewSaid = "";
  function sayViewCommands() {
    if (!live || !hm.chrome) return;
    var commands = viewItems().map(function (x) { return { id: x.id, label: x.label, keys: x.keys, on: !!x.on, disabled: !!x.disabled }; });
    if (JSON.stringify(commands) === viewSaid) return;
    viewSaid = JSON.stringify(commands);
    hm.chrome({ view: commands }).catch(function () {});
  }
  function runView(id) { viewItems().forEach(function (x) { if (x.id === id && !x.disabled) x.onClick(); }); }
  if (live && hm.on) hm.on("view-command", function (d) { if (d) runView(d.id); });
  function insertHere(it) { var el = focused && blockEl(focused.id); applyItem(it, el, !!(el && el.textContent.trim() === "" && !it.chip && !it.media)); }
  var tableBtn = barBtn(T.table, kit.icon("table"), function () { insertHere({ md: TABLE_MD }); });
  var imageBtn = barBtn(T.imageOrVideo, kit.icon("image") + CARET, function () {
    insertMenu(imageBtn, [{ ic: "image", label: T.image + "…", media: "image/png,image/jpeg,image/gif,image/webp" }, { ic: "play", label: T.video + "…", media: "video/mp4,video/webm" }]);
  });
  function insertMenu(button, kinds, more) {
    var r = button.getBoundingClientRect();
    richMenu(r.left, r.bottom + 6, kinds.map(function (it) { return it.sep ? it : { icon: it.ic, label: it.label, keys: it.keys, onClick: function () { insertHere(it); } }; }).concat(more || []), 0, button);
  }
  var listBtn = barBtn(T.listStyle, kit.icon("doc-bullets") + CARET, function () { insertMenu(listBtn, ["bullets", "numbers", "checklist", "toggle"].map(itemByKey)); });
  var plusBtn = barBtn(T.insert, kit.icon("plus") + CARET, function () {
    insertMenu(plusBtn, ["quote", "code", "divider", "toc", "dropdown", "date", "footnote"].map(itemByKey).concat([{ sep: true }], ["chart", "formula"].map(itemByKey)));
  }, "doc-plus");
  // "…": how long the tab is, and what the whole doc looks like
  var moreBtn = barBtn(T.more, kit.icon("more"), function () {
    var counts = tabCounts(), box = moreBtn.getBoundingClientRect(), items = [{ hint: counts.words + " " + (counts.words === 1 ? T.word1 : T.wordN) }, { hint: counts.chars + " " + (counts.chars === 1 ? T.char1 : T.charN) }];
    function fonts(label, key) {
      return [{ hint: label }].concat(["serif", "sans"].map(function (font) {
        return { label: T[font], active: (settings[key] === "serif" ? "serif" : "sans") === font, onClick: function () { var change = {}; change[key] = font; setSettings(change); } };
      }));
    }
    if (mode !== "view") items.push({ sep: true },
      { icon: "text", label: T.fontStyles, disabled: !!settings.system, sub: fonts(T.headings, "head").concat(fonts(T.textFont, "body")) }, // a design system brings its own fonts
      { icon: "palette", label: T.system, sub: [{ hint: look.name() || T.none }, { label: T.lookChange, onClick: function () { askAbout(look.name() || T.none); } },
        { label: T.systemOff, disabled: !settings.system, onClick: function () { setSettings({ system: null }); } }] },
      { sep: true }, { icon: "upload", label: T.importFile, onClick: pickImport });
    richMenu(box.left, box.bottom + 6, items, 0, moreBtn);
  }, "doc-more");
  var askBtn = barBtn(WORDS.ask, kit.icon("sparkle") + '<span class="doc-words">' + kit.esc(WORDS.ask) + "</span>", function () {
    var sel = mode !== "view" && selectedBlocks();
    if (sel && sel.text) askEdit(sel); else askAbout();
  });
  footEl.append(h("div", { "class": "doc-pill", role: "toolbar", "aria-label": T.insert }, [tableBtn, imageBtn, listBtn, plusBtn, moreBtn, sep(), askBtn]));
  footEl.hidden = !live;
  /** A wish about the whole tab, or about its design system. */
  function askAbout(system) {
    askHost({ label: system || tab().title || title(), data: { tab: tab().id, tabTitle: tabs.length > 1 ? tab().title : undefined, designSystem: system } });
  }

  var modeBtn = barBtn(T.editing, "", function () {
    kit.menu(modeBtn, [
      { icon: "pencil", on: mode === "edit", label: T.editing + " — " + T.editingHint, onClick: function () { setMode("edit"); } },
      { icon: "comment", on: mode === "suggest", label: T.suggesting + " — " + T.suggestingHint, onClick: function () { setMode("suggest"); } },
      { icon: "eye", on: mode === "view", label: T.viewing + " — " + T.viewingHint, onClick: function () { setMode("view"); } }]);
  }, "doc-mode");
  function drawChrome() {
    var fits = railFits(), rail = railOn && fits;
    toc.classList.remove("is-over");
    railBtn.hidden = !fits; pressed(railBtn, rail);
    toc.hidden = !rail; tabBtn.hidden = fits; dashes.hidden = fits || !dashesOn || !dashes.firstChild;
    document.body.classList.toggle("doc-rail-open", rail);
    document.body.classList.toggle("doc-panel-open", !panelEl.hidden);
    if (zoomFit) applyZoom(); else drawMargin();
    sayViewCommands();
  }
  // Viewing: read-only, no suggestions, no comment marks. It is not remembered: the doc opens in its default view.
  function setMode(m) {
    commit();
    var viewChanged = (mode === "view") !== (m === "view") || (m !== "view" && showingPast());
    if (m !== "view" && past) { past = null; pastBar.hidden = true; } // editing again leaves an earlier state
    mode = m;
    if (m !== "view") try { localStorage.setItem(MODE_KEY, m); } catch (e) {}
    modeBtn.innerHTML = kit.icon(m === "view" ? "eye" : m === "suggest" ? "comment" : "pencil") + "<span>" + kit.esc(m === "suggest" ? T.suggesting : m === "view" ? T.viewing : T.editing) + "</span>" + CARET;
    document.documentElement.classList.toggle("doc-suggesting", m === "suggest");
    document.documentElement.classList.toggle("doc-viewing", m === "view");
    R.live = live && m !== "view"; // a checklist's boxes can't be ticked while viewing
    [tableBtn, imageBtn, listBtn, plusBtn].forEach(function (b) { b.hidden = m === "view"; });
    if (viewChanged) { hideGutter(); tables.hide(); selBar.hidden = true; render(); }
    drawChrome();
    sendView();
  }

  // ------------------------------------------------------------------ counts, zoom, find, import
  /** The tab's words as a reader sees them: no Markdown, no widget source, no section still to write. */
  function tabCounts() {
    var texts = [], typed = focused && blockEl(focused.id);
    var text = tab().blocks.map(function (b) { return pendingOf(b.md) !== null ? "" : typed && b.id === focused.id ? mdOf(typed) : b.md; }).join("\n\n");
    (function walk(list) {
      list.forEach(function (b) {
        if (b.t === "h" || b.t === "p" || b.t === "fndef") texts.push(md.plain(b.c));
        else if (b.t === "quote") { if (b.title) texts.push(md.plain(b.title)); walk(b.c); }
        else if (b.t === "list") b.items.forEach(function (it) { walk(it.c); });
        else if (b.t === "table") [b.head].concat(b.rows).forEach(function (row) { row.forEach(function (c) { texts.push(md.plain(c)); }); });
        else if (b.t === "code" && !WG.kinds[String(b.lang).toLowerCase()]) texts.push(b.v);
      });
    })(md.parse(text));
    return countText(texts);
  }
  var zoom = 1, zoomFit = false;
  function setZoom(z) { zoomFit = z === "fit"; if (!zoomFit) zoom = z; applyZoom(); }
  function applyZoom() {
    if (zoomFit) { // the page's column as wide as the view leaves room for
      page.style.zoom = "";
      var cs = getComputedStyle(view), room = view.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      zoom = Math.max(ZOOMS[0], Math.min(ZOOMS[ZOOMS.length - 1], room / page.offsetWidth));
    }
    page.style.zoom = zoom === 1 ? "" : String(zoom);
    drawMargin();
  }
  window.addEventListener("resize", function () { drawChrome(); if (!selBar.hidden) showSelBar(); });
  // Find and replace (find.js)
  var finder = window.docFind({ T: T, page: page, tab: tab, tabs: function () { return tabs; }, blockEl: blockEl, mdOf: mdOf, freshTabs: freshTabs,
    canEdit: function () { return live && mode !== "view" && !showingPast(); },
    // a chart, a section still to write, a text with a suggestion on it: found, never rewritten; another tab's can't be suggested from here
    canChange: function (b, inView) { return editable(b) && !suggestions.some(function (sg) { return sg.block === b.id; }) && (inView || mode !== "suggest"); },
    textOf: function (t, id) { return t === tab() ? textOf(id) : t.blocks.find(function (b) { return b.id === id; }).md; },
    copy: function (b, text) { var el = drawBlock({ id: b.id, md: text }, h("div")); el._as = text; return el; },
    change: function (changes) {
      if (changes.every(function (c) { return c.tab === tab(); })) changeBlocks(changes.map(function (c) { return { op: "replace", block: c.id, md: c.md }; }));
      else changeInTabs(changes);
    },
    show: function (t) { goTab(tabs.indexOf(t)); }, lastTyped: function () { return drafts.find; },
    reveal: function (range) {
      blocks.reveal(range.startContainer);
      var box = range.getBoundingClientRect(), top = bar.getBoundingClientRect().bottom;
      if (box.top < top || box.bottom > innerHeight) window.scrollBy(0, box.top - (top + innerHeight) / 2);
    },
    /** Where the person is: the block to look from, and the way back to it. */
    place: function () {
      var here = currentBlockEl(), el = here || firstOnScreen(), id = el && el.getAttribute("data-block"), at = here ? caretOffset(here) : -1;
      return { at: el ? Math.max(0, indexOf(id)) : 0, back: function () { if (at >= 0) caretBack(id, at); } };
    } });
  document.addEventListener("keydown", function (e) {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    if (e.key.toLowerCase() === "h") { e.preventDefault(); finder.open(true); return; } // with Shift too
    if (e.shiftKey) return;
    if (e.key.toLowerCase() === "f") { e.preventDefault(); finder.open(false); }
    else if (e.key === "0") { e.preventDefault(); setZoom(1); }
    else if (e.key === "=" || e.key === "+") { e.preventDefault(); runView("zoomIn"); }
    else if (e.key === "-") { e.preventDefault(); runView("zoomOut"); }
  });
  document.addEventListener("keydown", function (e) {
    if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey) return;
    var run = { KeyF: function () { runView("fit"); }, KeyW: function () { runView("wide"); }, KeyH: function () { runView("history"); },
      KeyE: function () { kit.menu(bar, exportList.map(function (x) { return { icon: x.icon, label: x.label, onClick: x.run }; })); } }[e.code];
    if (run) { e.preventDefault(); run(); }
  });
  var cameFrom = null; // where the caret was when a key went to the toolbar: {id, at}
  window.docKeys({ can: function () { return live && mode !== "view" && !showingPast(); }, run: {
    turn: function (kind) { turnInto(blocksHere(), kind); },
    align: alignHere, mark: toggleScript, clear: clearMarks, rename: renameTab, footnote: footnoteKey,
    indent: function (step) {
      var r = E.caretRange(), li = inEditable() && liOf(r.startContainer);
      if (li) { keepTyped(); if (step > 0) indent(li); else outdent(li); scheduleSave(currentBlockEl()); }
    },
    comment: function () {
      var ids = blocksHere(), chosen = selectedBlocks();
      if (ids.length && hm.comment) toComment(ids[0], chosen ? chosen.text : blockEl(ids[0]).textContent);
    },
    ask: function () { askBtn.click(); },
    tab: function (step) { goTab((cur + step + tabs.length) % tabs.length); },
    toolbar: function () {
      var row = selBar.hidden ? footEl : selBar, first = Array.prototype.find.call(row.querySelectorAll("button"), function (b) { return b.offsetWidth; });
      cameFrom = focused && { id: focused.id, at: caretOffset(blockEl(focused.id)) };
      if (first) first.focus();
    } } });
  footEl.addEventListener("keydown", function (e) { // Escape: back to the words
    if (e.key !== "Escape" || !cameFrom || !blockEl(cameFrom.id)) return;
    e.preventDefault();
    caretBack(cameFrom.id, cameFrom.at);
  });
  // The host's Edit menu (bridge.js "hermes-edit"): the page's own steps, a field's own while it is typed in; find opens the find bar.
  window.addEventListener("hermes-edit", function (e) {
    var command = e.detail && e.detail.command;
    if (command === "find") { e.preventDefault(); finder.open(false); return; }
    if (command !== "undo" && command !== "redo") return;
    e.preventDefault();
    var field = document.activeElement;
    if (field && field.matches("input, textarea")) document.execCommand(command); else takeStep(command === "redo");
  });
  if (live && hm.chrome) {
    var SHORTCUT_KEYS = [["Ctrl+Z", T.undo], ["Ctrl+Y / Ctrl+Shift+Z", T.redo], ["Ctrl+B", T.bold], ["Ctrl+I", T.italic], ["Ctrl+U", T.underline],
      ["Ctrl+Shift+X", T.strike], ["Ctrl+.", T.sup], ["Ctrl+,", T.sub], ["Ctrl+\\", T.clearMarks], ["Ctrl+Alt+0", T.text], ["Ctrl+Alt+1 / 2 / 3", T.headings], ["Ctrl+Shift+7", T.numbers], ["Ctrl+Shift+8", T.bullets],
      ["Ctrl+Shift+9", T.checklist], ["Ctrl+Shift+B", T.quote], ["Ctrl+Alt+C", T.codeBlock], ["Ctrl+Shift+L / E / R / J", T.align], ["Ctrl+Alt+F", T.footnoteKeys], ["Ctrl+Alt+M", T.comment], ["Ctrl+'", WORDS.ask], ["Alt+F10", T.toolbarKeys], ["F2", T.rename], ["Ctrl+Shift+PgUp / PgDn", T.tabKeys],
      ["Ctrl+K", T.link], ["/", T.insert], ["Shift+Enter", T.lineBreak], ["Tab / Shift+Tab", T.indentKeys],
      ["Ctrl+Shift+↑ / ↓", T.moveBlock], ["Ctrl+Enter", T.checklistItem + ", " + T.codeBlock], ["Ctrl+Alt+Enter", T.foldKeys], ["Alt+Enter", T.linkOpen + ", " + T.dropdown + ", " + T.date], ["Shift+↑ / ↓", T.pickKeys], ["Shift+F10", T.tableMenu + ", " + T.blockKeys], ["Ctrl+F", T.find], ["Ctrl+H", T.findReplace], ["Ctrl+= / Ctrl+-", T.zoom], ["Ctrl+0", T.zoom100],
      ["Alt+Shift+F", T.zoomFit], ["Alt+Shift+W", T.width], ["Alt+Shift+H", T.hist], ["Alt+Shift+E", T.exp], ["Ctrl+Enter", T.finishSource], ["Esc", T.leaveBlock]];
    hm.chrome({ edit: ["undo", "redo", "find"], shortcuts: SHORTCUT_KEYS.map(function (k) { return { keys: k[0], label: k[1] }; }) }).catch(function () {});
  }

  // Import: a .md or .txt file becomes the doc (an empty one), or goes in at the cursor, or replaces what is there.
  function pickImport() {
    var at = focused && focused.id; // the cursor's block, before the dialog takes the focus
    var inp = h("input", { type: "file", accept: ".md,.markdown,.txt,text/markdown,text/plain", style: "display:none" });
    document.body.appendChild(inp);
    inp.addEventListener("change", function () {
      var file = inp.files[0];
      inp.remove();
      if (file) file.text().then(function (raw) { importText(importMd(file.name, raw), at); })
        .catch(function (e) { kit.toast(String(e && e.message || e), 0, "error"); });
    });
    inp.click();
  }
  function importText(text, at) {
    if (!text.trim()) return kit.toast(T.importEmpty, 0, "error");
    if (text.length > MAX_TEXT_CHARS) return kit.toast(T.importBig, 0, "error");
    commit();
    var blocks = tab().blocks, empty = blocks.every(function (b) { return !s(b.md); });
    (empty ? Promise.resolve("other") : ask(T.importAsk, undefined, T.importInsert, T.importReplace)).then(function (choice) {
      if (choice === true) return insertBlock(blockOf(at) ? at : blocks[blocks.length - 1].id, text, null);
      if (choice !== "other") return;
      // one edit: the file's blocks at the top, then every block that was there goes
      var ops = inserts(null, piecesOf(text)).concat(blocks.map(function (b) { return { op: "delete", block: b.id }; }));
      return (mode === "suggest" ? propose(ops) : edit(ops)).then(function () { return pull(true); });
    });
  }

  // ------------------------------------------------------------------ exports, the right panel, the bar
  var titleEl = h("span", { "class": "kit-title", style: "display:none" }); // the host toolbar shows the title
  var exportList = window.docExports({ T: T, lang: L, live: live, page: page, view: view, tabs: function () { return tabs; }, tab: tab, tabMd: tabMd, formatDate: fmtDate, ask: ask,
    title: function (list) { return list.length === tabs.length ? title() : list[0].title || title(); },
    settings: function () { return settings; }, suggestions: function () { return suggestions; }, placeOf: links.placeOf, imageUrl: imgUrl, fillCells: fillCells,
    ready: function () { commit(); return freshTabs(); } });
  if (live) exportList.push( // these ask Hermes (its caduceus), after a divider
    { id: "to-slides", icon: "sparkle", label: T.toSlides, run: function () { toChat("convert", "", [], "", { target: "slides" }); } },
    { id: "to-design", icon: "sparkle", label: T.toDesign, run: function () { toChat("convert", "", [], "", { target: "design" }); } });
  kit.exports(exportList); // the host's title menu lists them
  function toastError(e) { kit.toast(String(e && e.message || e), 0, "error"); }
  // The right panel: the tab's earlier states. Picking one shows it read-only, what differs from now marked, with a bar to go back
  // to editing or to restore it as a new edit.
  function showPanel() {
    commit();
    panelEl.hidden = false;
    drawPanel(); drawChrome();
    panelEl.querySelector("button").focus();
  }
  function closePanel() {
    panelEl.hidden = true;
    drawChrome(); focusView();
  }
  function focusView() { (railBtn.hidden ? tabBtn : railBtn).focus(); }
  function fillPanel(title, rows) {
    kit.keepFocus(panelEl, function () {
      panelEl.replaceChildren(h("div", { "class": "doc-panelhead" }, [h("b", { text: title }), kit.button("", "close", closePanel, T.close)]),
        h("div", { "class": "doc-panelrows" }, rows));
    });
    panelEl.setAttribute("aria-label", title);
  }
  function panelRow(on, first, second, open) {
    return h("button", { type: "button", "class": "doc-panelrow", "aria-current": on ? "true" : null, onclick: open }, [h("span", { text: first }), second ? h("small", { text: second }) : null]);
  }
  function drawPanel() {
    if (panelEl.hidden) return;
    var t = tab(), heading = T.versionsOf.replace("{tab}", function () { return t.title || T.untitled; });
    hm.doc.history(t.id).then(function (r) {
      if (panelEl.hidden || tab() !== t) return;
      var states = (r.snaps || []).filter(function (x) { return x.rev < r.rev; });
      fillPanel(heading, [panelRow(!showingPast(), T.histNow, T.histCurrent, leavePast)].concat(states.map(function (x) {
        var who = x.by === "hermes" ? T.byH : x.by === "restore" ? T.byRestore : x.by === "start" ? "" : T.byYou;
        return panelRow(showingPast() && past.rev === x.rev, kit.date(x.at, true), who, function () { showPast(t, x); });
      })));
    }).catch(toastError);
    if (!panelEl.firstChild || panelEl.getAttribute("aria-label") !== heading) fillPanel(heading, []);
  }
  panelEl.addEventListener("keydown", function (e) {
    if (e.key === "Escape") { e.preventDefault(); if (past) leavePast(); else closePanel(); }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    var rows = Array.prototype.slice.call(panelEl.querySelectorAll(".doc-panelrow")), next = rows[rows.indexOf(document.activeElement) + (e.key === "ArrowDown" ? 1 : -1)];
    e.preventDefault(); if (next) next.focus();
  });
  var pastLabel = h("span", { "class": "doc-past-when" });
  var pastBack = kit.labelled(kit.button(T.pastBack, "pencil", function () { leavePast(); }), T.pastBack);
  var pastRestore = kit.labelled(kit.button(T.pastRestore, "history", function () {
    var t = tab(), rev = past.rev;
    kit.menu(pastRestore, [{ icon: "history", label: T.restoreThis, onClick: function () {
      hm.doc.restore(t.id, rev).then(function () { kit.toast(T.restored, 0, "success"); leavePast(); return pull(true); }).then(drawPanel).catch(toastError);
    } }, { icon: "close", label: T.cancel, onClick: function () {} }]);
  }), T.pastRestore);
  var pastBar = h("div", { "class": "doc-past", role: "region", "aria-label": T.hist, "data-comment-off": "", hidden: true },
    [pastLabel, h("span", { "class": "doc-gap" }), pastBack, pastRestore]);
  view.insertBefore(pastBar, page);
  function showPast(t, snap) {
    hm.doc.at(t.id, snap.rev).then(function (r) {
      past = { tab: t.id, rev: r.rev, blocks: r.blocks, mode: past ? past.mode : mode };
      pastLabel.textContent = T.pastViewing.replace("{when}", kit.date(snap.at, true));
      pastBar.hidden = false;
      if (mode !== "view") setMode("view"); else render();
      drawPanel(); pastBack.focus();
    }).catch(toastError);
  }
  function leavePast() {
    if (!past) return;
    var back = past.mode;
    past = null; pastBar.hidden = true;
    if (back === "view") render(); else setMode(back);
    drawPanel(); focusView();
  }
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && past && !e.defaultPrevented) { e.preventDefault(); leavePast(); }
  });
  bar.append.apply(bar, [titleEl, railBtn, tabBtn, h("span", { "class": "doc-gap" }), status].concat(live ? [modeBtn] : [],
    live ? [kit.commentControl()].filter(Boolean) : []));
  kit.status(status); // whole, or a dot with it as its tooltip when the bar is tight: never a clipped letter
  setMode(mode);

  // The first render, then ready for the host, once: also when the render throws (the bridge then says threw;
  // an error before this point gets the bridge's own fallback, 1 s after it). An empty doc renders like any other.
  try {
    render();
    titleEl.textContent = title();
    if (live) pull(true);
  } finally {
    kit.ready();
  }
})();
