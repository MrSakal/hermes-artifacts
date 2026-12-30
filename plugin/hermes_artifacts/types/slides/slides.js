/* hermes-artifacts Slides runtime.
 *
 * Content (the artifact's files):
 *   deck.json          {title, order: [slide ids], cover?: id, faces?: {key: {family, href}}, slides?: [layout defs],
 *                      size?: "4:3"… (SIZES below)}
 *   slides/<id>.html   exactly one <section id="<id>" style="..."> on a canvas of that size; speaker
 *                      notes in one <aside> (its last child); data-transition="fade|push|magic" on the section,
 *                      data-build-in="rise after 0.6s" on position:absolute children, data-key to pair
 *                      elements across slides for magic move, data-connector="elbow se none filled" on a line's box.
 *   img/<name>         images (the editor uploads them here).
 *
 * An editor like a slide app's: a rail of thumbnails, one row of controls, a bar to insert with. Click to select
 * (shift for more), drag to move with snapping guides, handles to resize, double-click to edit text, group, lock,
 * align and order elements, add, copy, move and skip slides, undo and redo, speaker notes. Every change saves itself;
 * the saves of one editing session make one version.
 * Present full screen or with the presenter view (timer, clock, next slide, notes); magic move between
 * slides. Export to PDF (with a text layer), PPTX, PNG and HTML.
 */
(function () {
  "use strict";
  window.__hermesDefer = true; // the host's "ready" comes from kit.ready(), after the first real render
  // The UI's words in the app's language (hu over en, key by key); messages to Hermes are always English.
  function pickLang(t, l) { var o = {}, k; for (k in t.en) o[k] = t.en[k]; for (k in t[l] || {}) o[k] = t[l][k]; return o; }
  var kit = window.kit, h = kit.h, C = kit.content, LOGIC = Object.assign({}, window.designLogic, window.slidesLogic);
  // A slide in px, its shorter side always 1080: deck.json's "size", 16:9 when it names none.
  var SIZES = { "16:9": [1920, 1080], "16:10": [1728, 1080], "4:3": [1440, 1080], "9:16": [1080, 1920], "1:1": [1080, 1080], "a4": [1527, 1080], "a4-portrait": [1080, 1527], "letter": [1398, 1080], "letter-portrait": [1080, 1398] };
  var W, H, deckSize;
  function setSize(name) {
    deckSize = SIZES.hasOwnProperty(name) ? name : "16:9";
    W = SIZES[deckSize][0]; H = SIZES[deckSize][1];
    var vars = sizeVars();
    Object.keys(vars).forEach(function (name) { document.documentElement.style.setProperty(name, vars[name]); });
  }
  function sizeVars() { return { "--sl-w": W + "px", "--sl-h": H + "px", "--sl-ratio": W + " / " + H }; }
  var L = /^hu\b/i.test(kit.content.lang || navigator.language || "") ? "hu" : "en";
  var T = pickLang({
    en: { noHost: "Not connected to Hermes: changes won't be saved.", color: "Text color", textStyle: "Text style", comment: "Comment", hiddenTag: "Hidden: skipped when presenting", addSection: "Add section",
      delSection: "Remove section", sectionPh: "Section name", newSection: "Section",
      present: "Present", grid: "All slides", notes: "Notes", exp: "Export", pdf: "PDF", pptx: "PowerPoint (.pptx)",
      png: "This slide (PNG)", html: "Web page (HTML)", save: "Save", saving: "Saving…", saved: "Saved", notSaved: "Not saved",
      conflict: "Changed meanwhile: the new version loads", noSave: "Can't save here",
      building: "Building…", bad: "deck.json is missing or not valid JSON.", empty: "Nothing here yet", firstSlide: "Choose a first slide",
      noLib: "The export library didn't load (open the deck in Hermes Desktop)", nonotes: "No notes for this slide.",
      insert: "Insert", text: "Text box", image: "Image…", rect: "Rectangle", ellipse: "Ellipse", newSlide: "New slide",
      dup: "Duplicate", del: "Delete", front: "Bring to front", back: "Send to back",
      undo: "Undo", redo: "Redo",
      next: "Next", end: "End of the deck", pause: "Pause", resume: "Resume", openComment: "open comment", reset: "Reset timer", exitP: "Exit", notesPh: "Speaker notes. Never shown on the slide.",
      tooBig: "Images up to 8 MB", lastSlide: "A deck keeps at least one slide", notesSmaller: "Smaller notes", notesBigger: "Bigger notes", notesEdit: "Edit notes", previous: "Previous", fullScreen: "Full screen", thisWindow: "This window", presenterView: "Presenter view", audienceView: "Only the slide", showEnd: "End of presentation. Click to exit.",
      phTitle: "Title", phSub: "Subtitle", phText: "Text", phPoints: ["First point", "Second point", "Third point"],
      phSection: "Section", phQuote: "A sentence worth repeating.", phBy: "Someone", phMetric: "Metric", phClosing: "Thank you",
      phHeading: "Heading", phKicker: "Kicker",
      lTitle: "Title", lSection: "Section", lText: "Title + body", lBullets: "Bullets", lKpis: "Big numbers", lTwo: "Two columns", lQuote: "Quote",
      lImage: "Image + caption", phCaption: "Caption for the image.", lClosing: "Closing", lBlank: "Blank", lTable: "Table",
      table: "Table", shapes: "Shapes", rounded: "Rounded rectangle", diamond: "Diamond", arrowR: "Arrow right", arrowL: "Arrow left",
      arrowU: "Arrow up", arrowD: "Arrow down", line: "Line", connector: "Connector", lineStart: "Start", lineEnd: "End", lineEnds: { none: "None", open: "Open", filled: "Filled", dot: "Dot", diamond: "Diamond" }, route: "Route", routes: { straight: "Straight", elbow: "Elbow", across: "Bend: across, then down", down: "Bend: down, then across" }, towards: { se: "Down and right", sw: "Down and left", ne: "Up and right", nw: "Up and left" }, lineWidth: "Line width", lineStyle: "Line style",
      props: "Properties", zoom: "Zoom", zoomIn: "Zoom in", zoomOut: "Zoom out",
      fitSlide: "Fit the slide", fitAll: "Fit all slides", zoomSelection: "Zoom to selection", actualSize: "100%", gridView: "Grid", rulers: "Rulers", selectAll: "Select all", slideContent: "Slide content", toNewSection: "Move to a new section", showNotes: "Speaker notes", showThumbs: "Slide thumbnails",
      thisSlide: "This slide", find: "Find", findReplace: "Find and replace", oneSlide: "One slide", more: "More", close: "Close", view: "View", addSlide: "Add slide", media: "Media", shortcuts: "Keyboard shortcuts",
      presentMore: "Ways to present", coverTag: "The deck's thumbnail", oldVersion: "Go back to the latest version to edit.",
      pSlide: "Slide", pTransition: "Transition", trNone: "None", trFade: "Fade", trPush: "Push", trMagic: "Magic move",
      inDeck: "In this deck", deckColors: "The deck's colors", styleTab: "Styles", place: "Position", resize: "Resize",
      fits: { shrink: "Shrink text to fit", none: "Don't resize text", grow: "Grow box to fit text" },
      styles: { cell: "Default (body)", display: "Display", h1: "Heading 1", h2: "Heading 2", h3: "Heading 3", lead: "Lead", eyebrow: "Eyebrow", body: "Body", caption: "Caption" },
      strike: "Strikethrough", highlight: "Highlight", clearFormat: "Clear formatting", list: "List", bullets: "Bulleted", numbers: "Numbered", textAlign: "Text align",
      remove: "Remove",
      kinds: { connector: "Connector", text: "Text", shape: "Shape", image: "Image", table: "Table", group: "Group", drawing: "Drawing", box: "Box" },
      imageAdd: "Add image…", imageReplace: "Replace image…", fit: "Fit", imageFits: { cover: "Cover", contain: "Contain", fill: "Stretch" }, altText: "Alt text",
      merged: "This table has merged cells: its rows and columns can't be changed here.", columns: "Columns", rows: "Rows", cellRole: "Cell role", colWidths: "Column widths", headerRow: "Header row",
      rowMenu: "Row", colMenu: "Column", rowAdd: "Add a row", colAdd: "Add a column", rowAbove: "Insert row above", rowBelow: "Insert row below", rowUp: "Move row up", rowDown: "Move row down", rowDelete: "Delete row",
      colLeft: "Insert column left", colRight: "Insert column right", colMoveLeft: "Move column left", colMoveRight: "Move column right", colDelete: "Delete column",
      presentation: "Presentation", size: "Size", sizes: { "16:9": "Widescreen 16:9", "16:10": "16:10", "4:3": "Standard 4:3", "9:16": "Portrait 9:16", "1:1": "Square 1:1", a4: "A4 landscape", "a4-portrait": "A4 portrait", letter: "Letter landscape", "letter-portrait": "Letter portrait" },
      layers: "Layers", guides: "Guides", guideAdd: "Add a guide", guideX: "Vertical", guideY: "Horizontal", guideZero: "Zero point", zeroCorner: "Top left", zeroCenter: "Center",
      lineColor: "Line color", numerals: "Numerals", strokeWidth: "Stroke width", strokeColor: "Stroke color", filter: "Filter", backdrop: "Backdrop", blend: "Blend mode",
      none: "None", cut: "Cut", copy: "Copy", paste: "Paste", addAfter: "Add slide after",
      skip: "Skip slide", unskip: "Don't skip slide", delSlide: "Delete slide", dupSlide: "Duplicate slide", cutSlide: "Cut slide", copySlide: "Copy slide",
      pasteSlide: "Paste slide after", linkSlide: "Copy link to slide", setCover: "Set as thumbnail", move: "Move", moveUp: "Up", moveDown: "Down",
      moveFirst: "To the beginning", moveLast: "To the end",
      many: { dup: function (n) { return "Duplicate " + n + " slides"; }, cut: function (n) { return "Cut " + n + " slides"; }, copy: function (n) { return "Copy " + n + " slides"; },
        skip: function (n) { return "Skip " + n + " slides"; }, unskip: function (n) { return "Don't skip " + n + " slides"; }, del: function (n) { return "Delete " + n + " slides"; } },
      pasteOver: "Paste to replace", copyLook: "Copy properties", pasteLook: "Paste properties", lock: "Lock", unlock: "Unlock", group: "Group", ungroup: "Ungroup",
      order: "Order", forward: "Bring forward", backward: "Send backward", arrange: "Align and distribute",
      kPan: "Pan a zoomed slide (hold and drag)", kWheel: "Zoom at the pointer",
      th1: "Column",
      pSizing: "Sizing", szFill: "Fill", szHug: "Hug contents", szFixed: "Fixed", dirRow: "Row",
      dirCol: "Column", pGap: "Gap", detach: "Free position",
      pAnimate: "Animate", aIn: "Build in", aOut: "Build out", aOrder: "Order", aRemove: "Remove animation", aList: "Builds on this slide",
      aPlay: "Play the animations", aStarts: "Starts", aDuration: "Duration", aDelay: "Delay", aEasing: "Easing", starts: { open: "When the slide opens", click: "On click", "with": "With previous", after: "After previous" },
      easings: { "": "Default", linear: "Linear", ease: "Ease", "ease-in": "Ease in", "ease-out": "Ease out", "ease-in-out": "Ease in and out" },
      aSection: "Animation", aAdd: "Add an animation", aHint: "Select an element on the slide to animate it.",
      fx: { fade: "Fade", rise: "Rise", drop: "Drop", left: "From left", right: "From right", zoom: "Grow", pop: "Pop", move: "Move", wipe: "Wipe" },
      fromStart: "From the beginning", black: "Black screen (any key returns)", white: "White screen (any key returns)", pptxPics: "PowerPoint, slides as pictures (.pptx)", pptxBasic: "PowerPoint, basic fonts (.pptx)", noFonts: "The deck's web fonts could not be loaded: the file uses other ones", bestEffort: "{n} element(s) exported as best effort",
      kSelectAll: "Select everything on the slide", kEditText: "Edit the selected text", kNudge: "Nudge the selection (Shift: 10 px)",
      kSlides: "Previous or next slide", kPresenter: "Presenter view (while presenting)", kHome: "First or last slide (while presenting)", kGroupEdit: "Edit", kGoTo: "Go to that slide", kSize: "Larger or smaller text", kAlign: "Centre or justify", kLists: "Numbered or bulleted list" },
    hu: { noHost: "Nincs kapcsolat a Hermesszel: a módosítások nem mentődnek.", color: "Szövegszín", textStyle: "Szövegstílus", comment: "Megjegyzés", hiddenTag: "Rejtett: vetítéskor kimarad", addSection: "Szakasz hozzáadása",
      delSection: "Szakasz törlése", sectionPh: "Szakasz neve", newSection: "Szakasz",
      present: "Vetítés", grid: "Összes dia", notes: "Jegyzetek", exp: "Exportálás", pdf: "PDF", pptx: "PowerPoint (.pptx)",
      png: "Ez a dia (PNG)", html: "Weboldal (HTML)", save: "Mentés", saving: "Mentés…", saved: "Elmentve", notSaved: "Nincs mentve",
      conflict: "Közben megváltozott: betöltöm az új verziót", noSave: "Itt nem lehet menteni",
      building: "Készül…", bad: "A deck.json hiányzik, vagy nem érvényes JSON.", empty: "Itt még nincs semmi", firstSlide: "Válassz egy első diát",
      noLib: "Az export könyvtár nem töltődött be (nyisd meg a Hermes Desktopban)", nonotes: "Ehhez a diához nincs jegyzet.",
      insert: "Beszúrás", text: "Szövegdoboz", image: "Kép…", rect: "Téglalap", ellipse: "Ellipszis", newSlide: "Új dia",
      dup: "Másolat", del: "Törlés", front: "Előre hozás", back: "Hátra küldés",
      undo: "Visszavonás", redo: "Mégis",
      next: "Következő", end: "A diasor vége", pause: "Szünet", resume: "Folytatás", openComment: "nyitott megjegyzés", reset: "Időmérő nullázása", exitP: "Kilépés", notesPh: "Előadói jegyzet. A dián sosem látszik.",
      tooBig: "Legfeljebb 8 MB-os kép", lastSlide: "Legalább egy dia marad", notesSmaller: "Kisebb jegyzet", notesBigger: "Nagyobb jegyzet", notesEdit: "Jegyzet szerkesztése", previous: "Előző", fullScreen: "Teljes képernyő", thisWindow: "Ebben az ablakban", presenterView: "Előadói nézet", audienceView: "Csak a dia", showEnd: "Vége a vetítésnek. Kattints a kilépéshez.",
      phTitle: "Cím", phSub: "Alcím", phText: "Szöveg", phPoints: ["Első pont", "Második pont", "Harmadik pont"],
      phSection: "Fejezet", phQuote: "Egy mondat, amit érdemes megismételni.", phBy: "Valaki", phMetric: "Mutató", phClosing: "Köszönöm",
      phHeading: "Alcím", phKicker: "Felcím",
      lTitle: "Címdia", lSection: "Fejezet", lText: "Cím + szöveg", lBullets: "Felsorolás", lKpis: "Nagy számok", lTwo: "Két hasáb", lQuote: "Idézet",
      lImage: "Kép + képaláírás", phCaption: "Képaláírás.", lClosing: "Zárás", lBlank: "Üres", lTable: "Táblázat",
      table: "Táblázat", shapes: "Alakzatok", rounded: "Lekerekített téglalap", diamond: "Rombusz", arrowR: "Nyíl jobbra", arrowL: "Nyíl balra",
      arrowU: "Nyíl fel", arrowD: "Nyíl le", line: "Vonal", connector: "Összekötő", lineStart: "Eleje", lineEnd: "Vége", lineEnds: { none: "Nincs", open: "Nyitott", filled: "Kitöltött", dot: "Pont", diamond: "Rombusz" }, route: "Útvonal", routes: { straight: "Egyenes", elbow: "Könyök", across: "Törés: vízszintesen, majd le", down: "Törés: le, majd vízszintesen" }, towards: { se: "Jobbra le", sw: "Balra le", ne: "Jobbra fel", nw: "Balra fel" }, lineWidth: "Vonalvastagság", lineStyle: "Vonalstílus",
      props: "Tulajdonságok", zoom: "Nagyítás", zoomIn: "Nagyítás", zoomOut: "Kicsinyítés",
      fitSlide: "Dia illesztése", fitAll: "Összes dia illesztése", zoomSelection: "Nagyítás a kijelöltre", actualSize: "100%", gridView: "Rács", rulers: "Vonalzók", selectAll: "Összes kijelölése", slideContent: "A dia tartalma", toNewSection: "Áthelyezés új szakaszba", showNotes: "Előadói jegyzetek", showThumbs: "Diák bélyegképei",
      thisSlide: "Ez a dia", find: "Keresés", findReplace: "Keresés és csere", oneSlide: "Egy dia", more: "Továbbiak", close: "Bezárás", view: "Nézet", addSlide: "Új dia", media: "Média", shortcuts: "Billentyűparancsok",
      presentMore: "Vetítési módok", coverTag: "A diasor bélyegképe", oldVersion: "A szerkesztéshez menj vissza a legújabb verzióra.",
      pSlide: "Dia", pTransition: "Áttűnés", trNone: "Nincs", trFade: "Áttűnés", trPush: "Betolás", trMagic: "Varázsmozgás",
      inDeck: "Ebben a diasorban", deckColors: "A diasor színei", styleTab: "Stílusok", place: "Hely", resize: "Átméretezés",
      fits: { shrink: "A szöveg zsugorodik", none: "Rögzített méret", grow: "A doboz nő a szöveggel" },
      styles: { cell: "Alap (törzs)", display: "Kiemelt", h1: "Címsor 1", h2: "Címsor 2", h3: "Címsor 3", lead: "Bevezető", eyebrow: "Felcím", body: "Törzsszöveg", caption: "Felirat" },
      strike: "Áthúzott", highlight: "Kiemelés", clearFormat: "Formázás törlése", list: "Lista", bullets: "Felsorolás", numbers: "Számozott", textAlign: "Szöveg igazítása",
      remove: "Eltávolítás",
      kinds: { connector: "Összekötő", text: "Szöveg", shape: "Alakzat", image: "Kép", table: "Táblázat", group: "Csoport", drawing: "Rajz", box: "Doboz" },
      imageAdd: "Kép hozzáadása…", imageReplace: "Kép cseréje…", fit: "Illesztés", imageFits: { cover: "Kitöltő", contain: "Beférő", fill: "Nyújtott" }, altText: "Helyettesítő szöveg",
      merged: "Ebben a táblázatban egyesített cellák vannak: a sorai és oszlopai itt nem módosíthatók.", columns: "Oszlopok", rows: "Sorok", cellRole: "Cella szerepe", colWidths: "Oszlopszélességek", headerRow: "Fejlécsor",
      rowMenu: "Sor", colMenu: "Oszlop", rowAdd: "Sor hozzáadása", colAdd: "Oszlop hozzáadása", rowAbove: "Sor beszúrása fölé", rowBelow: "Sor beszúrása alá", rowUp: "Sor feljebb", rowDown: "Sor lejjebb", rowDelete: "Sor törlése",
      colLeft: "Oszlop beszúrása balra", colRight: "Oszlop beszúrása jobbra", colMoveLeft: "Oszlop balra", colMoveRight: "Oszlop jobbra", colDelete: "Oszlop törlése",
      presentation: "Prezentáció", size: "Méret", sizes: { "16:9": "Szélesvásznú 16:9", "16:10": "16:10", "4:3": "Normál 4:3", "9:16": "Álló 9:16", "1:1": "Négyzet 1:1", a4: "A4 fekvő", "a4-portrait": "A4 álló", letter: "Letter fekvő", "letter-portrait": "Letter álló" },
      layers: "Rétegek", guides: "Segédvonalak", guideAdd: "Segédvonal hozzáadása", guideX: "Függőleges", guideY: "Vízszintes", guideZero: "Nullpont", zeroCorner: "Bal felső", zeroCenter: "Közép",
      lineColor: "Vonal színe", numerals: "Számjegyek", strokeWidth: "Körvonal", strokeColor: "Körvonal színe", filter: "Szűrő", backdrop: "Háttérszűrő", blend: "Keverési mód",
      none: "Nincs", cut: "Kivágás", copy: "Másolás", paste: "Beillesztés", addAfter: "Új dia utána",
      skip: "Dia kihagyása", unskip: "Dia ne maradjon ki", delSlide: "Dia törlése", dupSlide: "Dia másolata", cutSlide: "Dia kivágása", copySlide: "Dia másolása",
      pasteSlide: "Dia beillesztése utána", linkSlide: "Diára mutató link másolása", setCover: "Legyen ez a bélyegkép", move: "Áthelyezés", moveUp: "Fel", moveDown: "Le",
      moveFirst: "Az elejére", moveLast: "A végére",
      many: { dup: function (n) { return n + " dia másolata"; }, cut: function (n) { return n + " dia kivágása"; }, copy: function (n) { return n + " dia másolása"; },
        skip: function (n) { return n + " dia kihagyása"; }, unskip: function (n) { return n + " dia ne maradjon ki"; }, del: function (n) { return n + " dia törlése"; } },
      pasteOver: "Beillesztés a helyére", copyLook: "Tulajdonságok másolása", pasteLook: "Tulajdonságok beillesztése", lock: "Zárolás", unlock: "Zárolás feloldása",
      group: "Csoportosítás", ungroup: "Csoport bontása", order: "Sorrend", forward: "Eggyel előrébb", backward: "Eggyel hátrébb", arrange: "Igazítás és elosztás",
      kPan: "Nagyított dia mozgatása (tartsd nyomva és húzd)", kWheel: "Nagyítás a mutatónál",
      th1: "Oszlop",
      pSizing: "Méretezés", szFill: "Kitöltés", szHug: "Tartalomhoz igazodik", szFixed: "Fix", dirRow: "Vízszintes",
      dirCol: "Függőleges", pGap: "Térköz", detach: "Szabad elhelyezés",
      pAnimate: "Animáció", aIn: "Belépés", aOut: "Kilépés", aOrder: "Sorrend", aRemove: "Animáció törlése", aList: "A dia animációi",
      aPlay: "Animációk lejátszása", aStarts: "Kezdés", aDuration: "Időtartam", aDelay: "Késleltetés", aEasing: "Lassítás", starts: { open: "A dia megnyílásakor", click: "Kattintásra", "with": "Az előzővel együtt", after: "Az előző után" },
      easings: { "": "Alapértelmezett", linear: "Egyenletes", ease: "Lágy", "ease-in": "Lágy indulás", "ease-out": "Lágy megállás", "ease-in-out": "Lágy indulás és megállás" },
      aSection: "Animáció", aAdd: "Animáció hozzáadása", aHint: "Jelölj ki egy elemet a dián az animálásához.",
      fx: { fade: "Áttűnés", rise: "Felemelkedés", drop: "Leereszkedés", left: "Balról", right: "Jobbról", zoom: "Növekedés", pop: "Felbukkanás", move: "Mozgás", wipe: "Kitakarás" },
      fromStart: "Az elejétől", black: "Fekete képernyő (bármely billentyű visszahozza)", white: "Fehér képernyő (bármely billentyű visszahozza)", pptxPics: "PowerPoint, diák képként (.pptx)", pptxBasic: "PowerPoint, alap betűtípusokkal (.pptx)", noFonts: "A bemutató webes betűtípusai nem tölthetők be: a fájl másikat használ", bestEffort: "{n} elem csak közelítőleg exportálható",
      kSelectAll: "Minden kijelölése a dián", kEditText: "A kijelölt szöveg szerkesztése", kNudge: "Kijelölés léptetése (Shift: 10 px)",
      kSlides: "Előző vagy következő dia", kPresenter: "Előadói nézet (vetítés közben)", kHome: "Első vagy utolsó dia (vetítés közben)", kGroupEdit: "Szerkesztés", kGoTo: "Ugrás arra a diára", kSize: "Nagyobb vagy kisebb szöveg", kAlign: "Középre vagy sorkizárt", kLists: "Számozott vagy pontozott lista" }
  }, L);
  // the card's own words: a slide's T has other things under some of their names ("Reset timer")
  var CARD_WORDS = Object.assign({}, window.kitCard.words.en, window.kitCard.words[L], { inDesign: T.inDeck });
  kit.degraded(T.noHost); // no host: said once; the page still shows what it has

  var deck = kit.json("deck.json", null);
  var rail = document.getElementById("sl-rail"), dots = document.getElementById("sl-dots"), topEl = document.getElementById("sl-top"), viewEl = document.getElementById("sl-view");
  var stageWrap = document.getElementById("sl-stage-wrap"), stage = document.getElementById("sl-stage");
  var notesEl = document.getElementById("sl-notes"), strip = document.getElementById("sl-strip"), propsEl = document.getElementById("sl-props");
  if (!deck) { document.body.appendChild(h("div", { "class": "kit-empty", text: T.bad })); kit.ready(); return; }
  var editable = !C.thumb;

  // ------------------------------------------------------------------ slides
  var DROP = "script,iframe,frame,frameset,object,embed,link,meta,base,form,portal,style,noscript,template";
  /** A link opens in a new window; one to a slide of the deck ("#" and its id) stays in the show. */
  function outward(link) {
    if (kit.addressKind(link.getAttribute("href")) === "#") { link.removeAttribute("target"); return; }
    link.setAttribute("target", "_blank"); link.setAttribute("rel", "noopener noreferrer");
  }
  function sectionIn(html) {
    var tpl = document.createElement("template");
    tpl.innerHTML = html || "";
    return tpl.content.querySelector("section") || document.createElement("section");
  }
  /** Takes out what could run or load; whether there was any. */
  function takeUnsafe(sec) {
    var found = false, comments = document.createTreeWalker(sec, NodeFilter.SHOW_COMMENT), gone = Array.prototype.slice.call(sec.querySelectorAll(DROP));
    while (comments.nextNode()) gone.push(comments.currentNode);
    gone.forEach(function (n) { n.remove(); found = true; });
    [sec].concat(Array.prototype.slice.call(sec.querySelectorAll("*"))).forEach(function (el) {
      for (var j = el.attributes.length - 1; j >= 0; j--) {
        var a = el.attributes[j];
        if (a.name === "contenteditable" || kit.unsafeAttribute(el, a.name, a.value)) { el.removeAttribute(a.name); found = true; }
      }
    });
    return found;
  }
  /** A slide's section, harmless as it is and as its own markup read again (an export, a copy): markup can be written
   *  so that only the second reading makes an element of it. */
  function clean(html, id) {
    var sec = sectionIn(html), again;
    takeUnsafe(sec);
    while (takeUnsafe(again = sectionIn(sec.outerHTML))) sec = again;
    [sec].concat(Array.prototype.slice.call(sec.querySelectorAll("*"))).forEach(function (el) {
      if (el.tagName === "IMG") {
        var path = el.getAttribute("data-src-path") || el.getAttribute("src") || "";
        var u = kit.fileUrl(path);
        if (u) { el.setAttribute("data-src-path", path); el.setAttribute("src", u); }
      }
      if (el.tagName === "A") outward(el);
    });
    drawConnectors(sec);
    sec.id = id;
    return sec;
  }

  // ---- Connectors: a <div data-connector="…"> whose box the line crosses; what it says is drawn in it as SVG
  function isConnector(el) { return el.hasAttribute("data-connector"); }
  function connectorOf(el) { return LOGIC.parseConnector(el.getAttribute("data-connector")); }
  /** Every connector under root whose box or words changed since it was drawn, drawn anew. */
  function drawConnectors(root) {
    root.querySelectorAll("[data-connector]").forEach(function (el) {
      var w = parseFloat(el.style.width) || 0, hh = parseFloat(el.style.height) || 0, words = [el.getAttribute("data-connector"), w, hh].join();
      if (el.drawnAs === words) return;
      el.drawnAs = words;
      var c = connectorOf(el), d = LOGIC.connectorDrawing(c, w, hh), gap = { dashed: [c.width * 4, c.width * 3], dotted: [0, c.width * 2.5] }[c.dash];
      var path = function (line, more) { return line ? '<path d="' + line + '" ' + more + "></path>" : ""; }, stroke = 'fill="none" stroke="currentColor" stroke-width="' + c.width + '"';
      el.style.pointerEvents = "none"; // its line takes the pointer, not its box
      el.innerHTML = '<svg style="position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible" aria-hidden="true">' +
        path(d.line, 'fill="none" stroke="transparent" stroke-width="' + Math.max(24, c.width) + '" style="pointer-events:stroke"') +
        path(d.line, stroke + (gap ? ' stroke-dasharray="' + gap.join(" ") + '"' : "") + (c.dash === "dotted" ? ' stroke-linecap="round"' : "")) +
        path(d.open, stroke) + path(d.filled, 'fill="currentColor"') + "</svg>";
    });
  }

  var ID = /^[A-Za-z0-9_-]{1,64}$/;
  var order = (deck.order || []).filter(function (id) { return ID.test(id); });
  var fileIds = Object.create(null); // slides that have their own HTML file in the version on the server
  Object.keys(C.files).forEach(function (p) {
    var m = /^slides\/([A-Za-z0-9_-]{1,64})\.html$/.exec(p);
    if (m) { fileIds[m[1]] = true; if (order.indexOf(m[1]) < 0) order.push(m[1]); }
  });
  // A slide is its own HTML file, or a layout described in deck.json "slides" (drawn by layouts.js).
  // An edit of a layout slide saves it as its HTML file, which then takes precedence.
  var defs = Object.create(null);
  /** The deck's theme: its own, else its design system's, else the layouts' fixed default look. Never Hermes' theme: the app's
   *  colours are for the editor around the slides; a deck looks the same whoever opens it, in whatever theme. */
  var dsColors = [], dsStyles = []; // the deck's design system: its colors and text styles, for the menus
  var slideTheme = null; // the design system's theme the slides wear, whatever the app's mode (its CSS reads data-theme)
  var dsTheme = null; // the deck's design system (the copy deck.designSystems[0] records), as a theme
  var dsRec = (Array.isArray(deck.designSystems) && deck.designSystems[0]) || deck.designSystem || null;
  function deckTheme() {
    if (deck.theme) return deck.theme;
    return dsTheme; // null: the layouts' own defaults
  }
  (Array.isArray(deck.slides) ? deck.slides : []).forEach(function (d) {
    if (d && ID.test(d.id || "")) { defs[d.id] = d; if (order.indexOf(d.id) < 0) order.push(d.id); }
  });
  var slides = order.filter(function (id) { return fileIds[id] || defs[id]; }).map(function (id) {
    var html = kit.fileText("slides/" + id + ".html"), layout = null;
    if (html == null && window.slideLayout) { html = window.slideLayout(defs[id], deckTheme()); layout = defs[id].layout || "bullets"; }
    var sec = clean(html, id), d = defs[id];
    if (layout && d.hidden) sec.setAttribute("data-hidden", "");
    if (layout && typeof d.section === "string") sec.setAttribute("data-section", d.section);
    return { id: id, sec: sec, layout: layout };
  });
  function isHidden(s) { return !!(s && s.sec.hasAttribute("data-hidden")); }
  function sectionOf(s) { return s && s.sec.hasAttribute("data-section") ? s.sec.getAttribute("data-section") : null; }
  function notesOf(s) { var a = s.sec.querySelector("aside"); return a ? a.textContent.trim() : ""; }
  /** Its heading, else its first words outside a table, else "Table", else its place in the deck. */
  function titleOf(s) {
    var wordsOf = function (el) { return el ? el.textContent.replace(/\s+/g, " ").trim() : ""; };
    var words = wordsOf(s.sec.querySelector("h1,h2,h3")) || wordsOf(s.sec.querySelector(":not(aside):not(td):not(th) > p")), hasTable = !!s.sec.querySelector("table");
    if (!words) {
      var rest = s.sec.cloneNode(true);
      rest.querySelectorAll("aside, table").forEach(function (el) { el.remove(); });
      words = Array.prototype.map.call(rest.children, wordsOf).filter(Boolean)[0];
    }
    return words ? words.slice(0, 60) : hasTable ? T.kinds.table : T.pSlide + " " + (slides.indexOf(s) + 1);
  }

  /** A copy of a slide without what editing wrote on it: the text typed in, its links out of the Tab order. */
  function withoutEditing(sec) {
    sec.querySelectorAll("[contenteditable]").forEach(function (n) { n.removeAttribute("contenteditable"); });
    sec.querySelectorAll('a[tabindex="-1"]').forEach(function (n) { n.removeAttribute("tabindex"); });
  }
  function serialize(s) {
    var sec = trying && trying.copy && s.sec === curSec() ? trying.copy : s.sec.cloneNode(true);
    withoutEditing(sec);
    sec.querySelectorAll("img").forEach(function (img) {
      // Keep the artifact's own file path instead of the inlined data: URI.
      var orig = img.getAttribute("data-src-path");
      if (orig) { img.setAttribute("src", orig); img.removeAttribute("data-src-path"); }
    });
    return sec.outerHTML + "\n";
  }
  // Set while a field's value is tried out (typedDiff): an edit then writes, but makes no undo step, draws and saves nothing.
  // copy: the slide shown as the edit would leave it, for one that changes more than attributes.
  var trying = null;
  function triedCopy() { return trying.copy || (trying.copy = curSec().cloneNode(true)); }
  // What the server has: a change is whatever differs from this (autosave writes only that).
  var saved = { order: slides.map(function (s) { return s.id; }), html: {} };
  slides.forEach(function (s) { saved.html[s.id] = serialize(s); });

  // Fonts the deck names (Google Fonts css2 links only).
  Object.keys(deck.faces || {}).forEach(function (k) {
    var f = deck.faces[k];
    if (f && /^https:\/\/fonts\.googleapis\.com\/css2\?/.test(f.href || "")) document.head.appendChild(h("link", { rel: "stylesheet", href: f.href }));
  });

  var cur = 0;
  /** The place of the slide a link names, by its id or (an older link) its number; -1 for none. */
  function slideNamed(name) {
    var at = slides.findIndex(function (s) { return s.id === name; });
    return at >= 0 ? at : /^\d+$/.test(name) ? Math.min(slides.length, +name) - 1 : -1;
  }
  var start = /^#slide-(.+)$/.exec(location.hash);
  if (start) cur = Math.max(0, slideNamed(start[1]));
  var cover = typeof deck.cover === "string" ? deck.cover : null; // the slide on the gallery's card (none: the first)
  saved.cover = cover;
  var guides = readGuides(deck), guidesCentered = deck.guideZero === "center"; // lines on every slide, for placing; the zero their places count from
  setSize(deck.size);
  saved.setup = setupText();
  if (C.thumb && cover) cur = Math.max(0, slides.findIndex(function (s) { return s.id === cover; }));

  function canvasFor(s, scale, live) {
    var c = h("div", { "class": "sl-canvas" });
    c.style.transform = "scale(" + scale + ")";
    if (slideTheme) c.setAttribute("data-theme", slideTheme);
    if (live) {
      c.setAttribute("data-comment-label", T.pSlide + " " + (slides.indexOf(s) + 1)); // what a comment pick on it is titled
      c.setAttribute("data-comment-scope", "#" + s.id); // two slides may use the same element id
    }
    else c.setAttribute("data-comment-copy", ""); // a comment's element is the slide's own, never this picture's
    var sec = live ? s.sec : s.sec.cloneNode(true);
    if (!live) withoutEditing(sec);
    c.appendChild(sec);
    return c;
  }

  // ------------------------------------------------------------------ main view
  var clip = h("div", { "class": "sl-clip" }), ov = h("div", { id: "sl-ov" });
  stage.prepend(clip, ov);
  var SC = 1, zoom = 0; // zoom 0 = the slide fits its space
  function fitScale() {
    var r = stageWrap.getBoundingClientRect(), cs = getComputedStyle(stageWrap); // its padding keeps the insert bar off the slide
    var sc = Math.min((r.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)) / W, (r.height - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)) / H);
    return sc > 0 ? sc : 0.3;
  }
  function fit() {
    var sc = zoom || fitScale();
    SC = sc;
    stageWrap.classList.toggle("is-zoomed", !!zoom);
    stage.style.width = W * sc + "px"; stage.style.height = H * sc + "px";
    each(clip.children, function (canvas) { canvas.style.transform = "scale(" + sc + ")"; }); // the slide, and its builds' preview over it
    placeRulers();
    if (sel) drawSel(); // with nothing selected too: the guides are drawn at the slide's size
    if (window.hermes && window.hermes.moved) window.hermes.moved(); // a comment's pin follows the slide it is on
    return sc;
  }
  function curSec() { return slides[cur] && slides[cur].sec; }

  function show(i) {
    if (!slides.length) return;
    stopEdit(); stopPreview(); sel = []; drawSel();
    cur = Math.max(0, Math.min(slides.length - 1, i));
    clip.replaceChildren(canvasFor(slides[cur], 1, true));
    fit();
    // One current slide; a pick of several lasts only while the current one is in it (no stale "picked" outline).
    if (picked.indexOf(slides[cur].id) < 0) picked = [];
    markThumbs();
    var on = rail.querySelectorAll(".sl-thumb")[cur];
    if (on) {
      on.scrollIntoView({ block: "nearest", inline: "nearest" });
      if (refocusRail || (rail.contains(document.activeElement) && document.activeElement.matches(".sl-thumb"))) on.focus({ preventScroll: true });
    }
    refocusRail = false;
    if (gridEl) gridEl.querySelectorAll(".sl-thumb")[cur].scrollIntoView({ block: "nearest", inline: "nearest" });
    if (notesTa) notesTa.value = notesTa.defaultValue = notesOf(slides[cur]); else notesEl.textContent = notesOf(slides[cur]) || T.nonotes;
    drawTools(); drawProps();
    if (finder) finder.redraw();
    sendView();
    if (C.thumb) {
      // A card's preview: the bands around the slide take the slide's own colour, not white.
      var placed = clip.querySelector("section"), bg = placed && getComputedStyle(placed).backgroundColor;
      if (bg && !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(bg)) document.body.style.background = bg;
    }
    // in Hermes the page is a data: address, sent and read again whole at every change of it (45 ms on a long deck)
    if (location.protocol !== "data:") try { history.replaceState(null, "", "#slide-" + slides[cur].id); } catch (e) {}
  }

  // Slides picked in the rail (the current one, and more with Shift or Ctrl/Cmd): the menu acts on them all.
  var picked = [], refocusRail = false; // refocusRail: the rail was made again under the focus, which goes back to the current thumbnail
  function pickedIdx(i) {
    var ids = picked.indexOf(slides[i].id) >= 0 && picked.length > 1 ? picked : [slides[i].id];
    return slides.map(function (s, j) { return ids.indexOf(s.id) >= 0 ? j : -1; }).filter(function (j) { return j >= 0; });
  }
  function slideIds() { return slides.map(function (s) { return s.id; }); }
  function pick(i, how) {
    var id = slides[i].id;
    if (!picked.length) picked = [slides[cur].id];
    if (how === "toggle") {
      var k = picked.indexOf(id);
      if (k >= 0 && picked.length > 1) picked.splice(k, 1); else if (k < 0) picked.push(id);
    } else {
      var a = Math.min(cur, i), z = Math.max(cur, i);
      picked = slides.slice(a, z + 1).map(function (s) { return s.id; });
    }
    markThumbs();
  }
  /** The thumbnails, the rail's and the grid's: which is the current slide, which are picked with it. */
  function markThumbs() {
    [rail, gridEl].filter(Boolean).forEach(function (list) {
      list.querySelectorAll(".sl-thumb").forEach(function (b, j) {
        b.classList.toggle("on", j === cur);
        if (list === rail) b.tabIndex = j === cur ? 0 : -1; // the rail is one Tab stop, its slides on the arrows
        b.classList.toggle("picked", picked.length > 1 && picked.indexOf(slides[j].id) >= 0);
      });
    });
    drawDots();
  }
  /** A thumbnail has the focus: keys and the clipboard are for slides, not elements. */
  function onSlides() { var f = document.activeElement; return !sel.length && !!f && f.matches(".sl-thumb"); }
  function nameThumb(b, s) {
    b.title = titleOf(s) + (isHidden(s) ? " · " + T.hiddenTag : "");
    b.setAttribute("aria-label", T.pSlide + " " + (slides.indexOf(s) + 1) + ": " + b.title);
  }
  var dragIds = null, dropLine = h("div", { "class": "sl-drop", hidden: true }); // dragIds: the slides being dragged
  function thumb(s, i, caption) { // caption: in the grid, its number above it
    var box = h("div", { "class": "sl-box", inert: true }), pic = h("span", { "class": "sl-pic" }, [box,
      isHidden(s) ? h("span", { "class": "sl-badge sl-badge-skip", title: T.hiddenTag, html: kit.icon("eyeOff") }) : null,
      s.id === cover ? h("span", { "class": "sl-badge sl-badge-cover", title: T.coverTag, html: kit.icon("image") }) : null]);
    var b = h("button", { "class": "sl-thumb" + (isHidden(s) ? " is-hidden" : ""),
      type: "button", "data-comment-on": "", "data-i": String(i), onclick: function (e) {
        if (editable && (e.shiftKey || e.ctrlKey || e.metaKey)) return pick(i, e.shiftKey ? "range" : "toggle");
        if (caption && !e.detail) closeGrid(); // Enter on it opens it, as a double click does
        picked = [s.id]; show(i);
      } },
      [h("span", { "class": "sl-num", text: String(i + 1) }), pic]);
    if (caption) b.addEventListener("dblclick", closeGrid);
    nameThumb(b, s);
    queueThumb(box, function (w) { return canvasFor(s, (w || 160) / W, false); });
    if (!editable) return h("div", { "class": "sl-item" }, [b]);
    if (!caption) {
      b.draggable = true;
      b.addEventListener("dragstart", function (e) { dragIds = pickedIdx(i).map(function (j) { return slides[j].id; }); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", "slide " + i); });
      b.addEventListener("dragend", function () { dragIds = null; dropLine.hidden = true; });
    }
    // the menu acts on this slide without making it the current one: marked only while the menu is open (Esc
    // leaves the current slide and the pick as they were; an action shows what it did)
    // A right click does not focus it, and the menu gone, the focus is back where it was (Esc focused this
    // thumbnail: a ring on it beside the current one's border, two marked); from this one, on the current one.
    b.addEventListener("mousedown", function (e) { if (e.button === 2) e.preventDefault(); });
    b.addEventListener("contextmenu", function (e) {
      e.preventDefault();
      var was = document.activeElement;
      b.classList.add("is-ctx");
      slideMenu(b, i, function () {
        b.classList.remove("is-ctx");
        setTimeout(function () { // after the menu's own Esc focus
          if (document.activeElement !== b) return;
          var now = rail.querySelectorAll(".sl-thumb")[cur];
          if (was === b) { if (now && now !== b) now.focus(); }
          else if (was && was !== document.body && was.isConnected && was.focus) was.focus();
          else b.blur();
        }, 0);
      });
    });
    // the same menu by a press: out of the tab order (the menu key and Shift+F10 open it from the thumbnail)
    var more = h("button", { type: "button", "class": "kit-btn sl-itemmore", tabindex: "-1", title: T.more, "aria-label": T.more, html: kit.icon("more") });
    more.addEventListener("click", function () { b.classList.add("is-ctx"); slideMenu(more, i, function () { b.classList.remove("is-ctx"); }); });
    return h("div", { "class": "sl-item" }, [b, more]);
  }
  // A thumbnail is drawn when it comes near the window: a long deck's others cost nothing.
  var thumbMakers = new WeakMap(), thumbsNear = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      thumbsNear.unobserve(entry.target);
      entry.target.replaceChildren(thumbMakers.get(entry.target)(entry.boundingClientRect.width));
    });
  }, { rootMargin: "400px" });
  function queueThumb(box, make) { thumbMakers.set(box, make); thumbsNear.observe(box); }
  function sectionHead(s, i) {
    var name = sectionOf(s);
    if (name == null) return null;
    if (!editable) return h("div", { "class": "sl-sec", text: name || T.newSection });
    var inp = h("input", { "class": "sl-sec", type: "text", value: name, placeholder: T.sectionPh, "aria-label": T.sectionPh });
    inp.slide = s;
    inp.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); inp.blur(); } e.stopPropagation(); });
    inp.giveTyped = function () { s.sec.setAttribute("data-section", inp.value.trim()); };
    inp.addEventListener("change", function () {
      checkpoint();
      inp.giveTyped();
      each(document.querySelectorAll("input.sl-sec"), function (other) { if (other.slide === s) other.value = inp.value; }); // the rail's, when it is the grid's
      changed();
    });
    return inp;
  }
  var railAdd = cbtn(kit.icon("plus"), T.addSlide, function () { layoutMenu(railAdd); }, "sl-railadd");
  function buildRail() {
    if (rail.contains(document.activeElement)) refocusRail = true;
    var items = [];
    slides.forEach(function (s, i) { var hd = sectionHead(s, i); if (hd) items.push(hd); items.push(thumb(s, i, false)); });
    rail.replaceChildren.apply(rail, items.concat(editable ? [railAdd, dropLine] : []));
    if (gridEl) fillGrid();
    markThumbs();
    drawChrome();
  }
  /** Up to 480 px the rail is a dash for each slide, the current one bright, between up and down. */
  var dashes = matchMedia("(max-width: 480px)");
  dashes.addEventListener("change", drawDots);
  function drawDots() {
    if (!dashes.matches) return;
    kit.keepFocus(dots, function () {
      dots.replaceChildren(dotStep("caretDown", T.previous, -1), h("div", { "class": "sl-dotlist" }, slides.map(function (s, i) {
        var name = titleOf(s), commented = commentedSlides.indexOf(s.id) >= 0;
        return h("button", { type: "button", "class": "sl-dot" + (commented ? " has-comment" : ""), title: name, "aria-label": T.pSlide + " " + (i + 1) + ": " + name + (commented ? " · " + T.openComment : ""), "aria-current": i === cur ? "true" : null, onclick: function () { show(i); } });
      })), dotStep("caretDown", T.next, 1));
      var on = dots.querySelector("[aria-current]");
      if (on) on.scrollIntoView({ block: "nearest" });
    });
  }
  // The slides with an open comment (the rail's numbered marks have no room there), unless the marks are hidden.
  var commentedSlides = [], pinned = [], pinsHidden = false;
  function markCommented() {
    commentedSlides = pinsHidden ? [] : pinned.map(function (pin) { var part = commentedPart(pin.selector); return part && part.slide.id; });
    drawDots();
  }
  if (!C.thumb && window.hermes && window.hermes.on) {
    window.hermes.on("pins", function (pins) { pinned = Array.isArray(pins) ? pins : []; markCommented(); });
    window.hermes.on("pins-hidden", function (d) { pinsHidden = !!(d && d.on); markCommented(); });
  }
  function dotStep(icon, label, by) {
    return h("button", { type: "button", "class": "kit-btn", title: label, "aria-label": label, html: kit.icon(icon), disabled: !slides[cur + by], onclick: function () { show(cur + by); } });
  }
  var thumbTimer = null;
  function refreshThumb() {
    clearTimeout(thumbTimer);
    thumbTimer = setTimeout(function () {
      var b = rail.querySelectorAll(".sl-thumb")[cur], s = slides[cur];
      if (!b || !s) return;
      var box = b.querySelector(".sl-box");
      showIn(box, h("div", {}, [canvasFor(s, (box.clientWidth || 160) / W, false)]), !!editing);
      nameThumb(b, s);
    }, 250);
  }
  /** The thumbnails scaled again to their boxes: the strip is narrower under 760 px, the grid's columns follow the window. */
  function fitThumbs(root) {
    var pics = Array.prototype.slice.call(root.querySelectorAll(".sl-box > .sl-canvas")), widths = pics.map(function (pic) { return pic.parentElement.clientWidth; });
    pics.forEach(function (pic, k) { if (widths[k]) pic.style.transform = "scale(" + widths[k] / W + ")"; }); // 0: the strip is hidden
  }
  function fitThumbsOf(entries) { entries.forEach(function (entry) { fitThumbs(entry.target); }); }
  var thumbsWatch = new ResizeObserver(fitThumbsOf);
  thumbsWatch.observe(rail);
  function dropIndex(y) {
    var th = rail.querySelectorAll(".sl-thumb");
    for (var k = 0; k < th.length; k++) { var r = th[k].getBoundingClientRect(); if (y < r.top + r.height / 2) return k; }
    return th.length;
  }
  rail.addEventListener("dragover", function (e) {
    if (!dragIds) return;
    e.preventDefault();
    var th = rail.querySelectorAll(".sl-thumb"), at = dropIndex(e.clientY), r = th[Math.min(at, th.length - 1)].getBoundingClientRect();
    dropLine.hidden = false;
    dropLine.style.top = (at < th.length ? r.top - 8 : r.bottom + 5) - rail.getBoundingClientRect().top + rail.scrollTop + "px";
  });
  rail.addEventListener("drop", function (e) {
    if (!dragIds) return;
    e.preventDefault();
    var next = LOGIC.moveTogether(slideIds(), dragIds, dropIndex(e.clientY));
    dragIds = null; dropLine.hidden = true;
    reorderSlides(next);
  });

  var gridEl = null;
  function openGrid() {
    if (gridEl) return closeGrid();
    select([]);
    gridEl = h("div", { id: "sl-grid" });
    gridEl.addEventListener("wheel", function (e) { if (e.ctrlKey || e.metaKey) { e.preventDefault(); stepZoom(LOGIC.wheelZoom(e.deltaY, e.deltaMode === 1)); } }, { passive: false });
    viewEl.appendChild(gridEl);
    fillGrid(); markThumbs();
    gridWatch.observe(gridEl);
    drawChrome(); drawProps(); sendView();
  }
  function fillGrid() {
    var kids = [];
    slides.forEach(function (s, i) {
      var head = sectionHead(s, i), cell = h("div", { "class": "sl-gcell" }, [thumb(s, i, true)]);
      if (head) kids.push(head);
      if (shownParts.notes) cell.appendChild(gridNotes(s));
      kids.push(cell);
    });
    gridEl.replaceChildren.apply(gridEl, kids);
    fitGrid();
  }
  /** A slide's notes under it in the grid, to type in; the current slide's shows its empty line too. */
  function gridNotes(s) {
    if (!editable) return h("div", { "class": "sl-gnote", text: notesOf(s) });
    var field = h("textarea", { "class": "sl-gnote", rows: "1", placeholder: T.notesPh, "aria-label": T.notes });
    field.value = field.defaultValue = notesOf(s);
    field.addEventListener("focus", function () { if (slides[cur] !== s) { picked = [s.id]; show(slides.indexOf(s)); } });
    keepNotes(field, function () { return s; });
    return field;
  }
  var gridZoom = 0, gridScale = 1; // gridZoom 0: every slide in sight, as far as they stay readable
  function fitGrid() {
    var room = { w: gridEl.clientWidth - 48, h: gridEl.clientHeight - 108 }, sections = [0];
    slides.forEach(function (s) { if (sectionOf(s) != null) sections.push(0); sections[sections.length - 1]++; });
    gridScale = gridZoom || LOGIC.gridScale(room, { w: W, h: H }, sections.filter(Boolean), 20, shownParts.notes ? 60 : 20);
    gridEl.style.setProperty("--sl-cell", W * gridScale + "px");
    fitThumbs(gridEl);
    sayView();
  }
  var gridWatch = new ResizeObserver(function () { if (gridEl) fitGrid(); });
  // Back to one slide: the properties column fills again (all slides has none: it hides there).
  function closeGrid() { if (gridEl) { gridWatch.disconnect(); gridEl.remove(); gridEl = null; notesTa.value = notesTa.defaultValue = notesOf(slides[cur]); drawChrome(); drawProps(); fit(); sendView(); } }

  // ------------------------------------------------------------------ view context (with the next chat message)
  function itemIndex(el) { var sec = el.parentElement; return sec ? Array.prototype.indexOf.call(sec.children, el) : -1; }
  function selectorOf(el) { // "#slide > :nth-child(2) > :nth-child(1)": the way down from the slide's section
    if (!el) return null;
    var sec = el.closest("section"), path = "";
    for (var n = el; n && n !== sec; n = n.parentElement) path = " > :nth-child(" + (itemIndex(n) + 1) + ")" + path;
    return sec ? "#" + sec.id + path : null;
  }
  function labelOf(el) {
    var t = el.textContent.replace(/\s+/g, " ").trim().slice(0, 60);
    if (t) return t;
    if (el.tagName === "IMG") return el.getAttribute("alt") || el.getAttribute("data-src-path") || "image";
    return el.getAttribute("data-shape") || el.getAttribute("aria-label") || el.tagName.toLowerCase();
  }
  function sendView() {
    kit.view(function () {
      var i = pres ? pres.i : cur, s = slides[i];
      var info = (pres ? [] : sel).map(function (el) { return { kind: el.tagName.toLowerCase(), label: labelOf(el), selector: selectorOf(el) }; });
      return { mode: pres ? (pres.presenter ? "presenter" : "present") : gridEl ? "grid" : "edit", slideId: s ? s.id : null,
        slideTitle: s ? titleOf(s) : null, slideIndex: s ? i + 1 : 0, slideCount: slides.length,
        hidden: isHidden(s), section: sectionOf(s), editingText: !!editing, dirty: saves.pending(), edits: edits, selected: info.map(function (x) { return x.label; }), selection: info };
    });
  }

  // ------------------------------------------------------------------ saving
  // When and how a change is saved, and what makes a newer version wait: _kit/saves.js.
  var uploads = {}, OPENED = ".dc-pop, .kit-menu, .kit-combo-pop"; // what a control opens
  var saves = window.kitSaves({ collect: diff, typed: typedDiff, status: status, conflict: T.conflict, opened: OPENED, saved: function () { sendView(); },
    canEdit: function () { return editable; }, busy: function () { return !!editing; }, finish: function () { closePop(false); stopEdit(); storeDrafts(); } });
  // A press on another element draws the card anew: what is typed in a field of it is taken before that.
  window.addEventListener("pointerdown", function (e) {
    if (propsEl.contains(document.activeElement) && !propsEl.contains(e.target)) document.activeElement.blur();
  }, true);
  function save() { saves.save(); }
  function changed() {
    if (trying) return;
    if (curSec()) drawConnectors(curSec());
    fitTexts(); finder.refresh(); stopPreview();
    saves.changed();
    refreshThumb(); sendView();
  }
  function nextDeck(ids) {
    var d = JSON.parse(JSON.stringify(deck));
    d.order = ids;
    if (cover && ids.indexOf(cover) >= 0) d.cover = cover; else delete d.cover;
    if (guides.length) d.guides = guides; else delete d.guides;
    if (guides.length && guidesCentered) d.guideZero = "center"; else delete d.guideZero;
    if (deckSize !== "16:9") d.size = deckSize; else delete d.size;
    if (Array.isArray(d.slides)) d.slides = d.slides.filter(function (x) { return x && ids.indexOf(x.id) >= 0; });
    return d;
  }
  /** What differs from what is saved, checked against the last version this page knows whole. */
  function diff(whole) {
    var files = {}, html = {}, ids = slides.map(function (s) { return s.id; }), all = "";
    slides.forEach(function (s) {
      var x = serialize(s);
      all += x;
      if (x !== saved.html[s.id]) { files["slides/" + s.id + ".html"] = x; html[s.id] = x; }
    });
    var removed = saved.order.filter(function (id) { return ids.indexOf(id) < 0; });
    removed.forEach(function (id) { if (fileIds[id]) files["slides/" + id + ".html"] = null; });
    var up = Object.keys(uploads).filter(function (p) { return all.indexOf('"' + p + '"') >= 0; });
    up.forEach(function (p) { files[p] = uploads[p]; });
    var next = null;
    if (ids.join("\n") !== saved.order.join("\n") || cover !== saved.cover || setupText() !== saved.setup || (deck.slides || []).some(function (d) { return d && ids.indexOf(d.id) < 0; })) {
      next = nextDeck(ids);
      files["deck.json"] = JSON.stringify(next, null, 2);
    }
    var coverNow = cover, setup = setupText();
    return { files: files, base: whole, landed: function () {
      Object.keys(html).forEach(function (id) { saved.html[id] = html[id]; fileIds[id] = true; });
      removed.forEach(function (id) { delete saved.html[id]; delete fileIds[id]; });
      saved.order = ids; saved.cover = coverNow; saved.setup = setup;
      if (next) deck = next;
      up.forEach(function (p) { delete uploads[p]; });
    } };
  }
  /** What would differ once the field in use is left (giveTyped: its write). The page is as it was after it: attributes are
   *  put back, and no element comes or goes (that would end the field's own undo). */
  function typedDiff(whole) {
    var field = document.activeElement;
    if (!field || !field.giveTyped || field.value === field.defaultValue) return diff(whole);
    var sec = field.slide ? field.slide.sec : curSec(), toast = kit.toast, guidesWere = guides;
    var were = [sec].concat(elementsOf(sec)).map(function (el) { return { el: el, attributes: each(el.attributes, function (a) { return [a.name, a.value]; }) }; });
    guides = guides.map(function (g) { return Object.assign({}, g); });
    trying = {}; kit.toast = function () {}; // a value refused is told of when it is left
    try { field.giveTyped(); return diff(whole); }
    finally {
      trying = null; kit.toast = toast; guides = guidesWere;
      were.forEach(function (was) {
        var names = was.attributes.map(function (a) { return a[0]; });
        was.el.getAttributeNames().forEach(function (name) { if (names.indexOf(name) < 0) was.el.removeAttribute(name); });
        was.attributes.forEach(function (a) { if (was.el.getAttribute(a[0]) !== a[1]) was.el.setAttribute(a[0], a[1]); });
      });
    }
  }
  function status(kind) {
    say(kind === "saving" ? T.saving : kind === "saved" ? T.saved : kind === "failed" || kind === "stopped" ? T.notSaved : "");
    saveBtn.hidden = kind !== "failed"; // stopped (changed meanwhile): the newer version loads, no Save to press
    if (kind === "saved") setTimeout(function () { if (statusEl.textContent === T.saved) say(""); }, 2000);
  }
  function say(words) { var next = h("div"); next.append(words); showIn(statusEl, next, true); }

  // ------------------------------------------------------------------ undo
  var undos = [], redos = [], lastMark = 0;
  function elementsOf(sec) { return Array.prototype.slice.call(sec ? sec.querySelectorAll("*") : []); }
  /** A slide's elements, each with a mark of its own: an undo makes them again, and the selected ones are found by it. */
  function marksOf(sec) { return elementsOf(sec).map(function (el) { return el.undoMark || (el.undoMark = ++lastMark); }); }
  function snap() {
    var st = { order: [], html: {}, layout: {}, cur: cur, cover: cover, setup: setupText(), marks: marksOf(curSec()) };
    slides.forEach(function (s) { st.order.push(s.id); st.html[s.id] = serialize(s); st.layout[s.id] = s.layout; });
    return st;
  }
  var edits = 0; // the person's, since this version opened: Hermes sees how much changed under it
  function checkpoint(was) { if (trying) return; edits++; undos.push(was || snap()); if (undos.length > 100) undos.shift(); redos = []; }
  /** The deck as it was in st; now: what it is. A slide that is the same in both stays as it is. */
  function restore(st, now) {
    var selected = sel.map(function (el) { return el.undoMark; }), open = {};
    slides.forEach(function (s) { open[s.id] = s; });
    slides = st.order.map(function (id) {
      if (open[id] && now.html[id] === st.html[id]) return Object.assign(open[id], { layout: st.layout[id] });
      return { id: id, sec: clean(st.html[id], id), layout: st.layout[id] };
    });
    cover = st.cover;
    var kept = JSON.parse(st.setup); guides = kept[0]; guidesCentered = kept[1]; setSize(kept[2]);
    var choice = viewEl.querySelector(".sl-first");
    if (choice && slides.length) choice.remove();
    if (!choice && !slides.length) offerFirstSlide();
    buildRail(); show(st.cur);
    var els = elementsOf(curSec());
    if (els.length === st.marks.length) els.forEach(function (el, k) { el.undoMark = st.marks[k]; });
    select(els.filter(function (el) { return selected.indexOf(el.undoMark) >= 0; }));
    changed();
  }
  function undo() { if (!undos.length) return; stopEdit(); var now = snap(); redos.push(now); restore(undos.pop(), now); }
  function redo() { if (!redos.length) return; stopEdit(); var now = snap(); undos.push(now); restore(redos.pop(), now); }

  // ------------------------------------------------------------------ slides: add, duplicate, delete, move
  function newId() {
    var id;
    do { id = "s-" + Math.random().toString(36).slice(2, 8); } while (slides.some(function (s) { return s.id === id; }) || defs[id] || fileIds[id]);
    return id;
  }
  var COLOR_TEXT = /#[0-9a-f]{6}\b|#[0-9a-f]{3}\b|rgba?\([^)]*\)/gi; // the colours written in a slide's HTML
  // An image slide's empty slot: a checkerboard, which the next image added while it is selected takes the place of.
  var IMAGE_SLOT = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1664" height="600"><defs><pattern id="c" width="80" height="80" patternUnits="userSpaceOnUse">' +
    '<path fill="#d4d8de" d="M0 0h80v80H0z"/><path fill="#eceef1" d="M0 0h40v40H0zM40 40h40v40H40z"/></pattern></defs><path fill="url(#c)" d="M0 0h1664v600H0z"/></svg>');
  // def(place): the new slide's definition, place its number in the deck
  var LAYOUTS = [
    { label: T.lBlank, def: function () { return { layout: "blank" }; } },
    { label: T.lTitle, def: function () { return { layout: "title", kicker: T.phKicker, title: T.phTitle, subtitle: T.phSub }; } },
    { label: T.lSection, def: function (place) { return { layout: "section", number: ("0" + place).slice(-2), title: T.phSection }; } },
    { label: T.lText, def: function () { return { layout: "text", title: T.phTitle, text: T.phText }; } },
    { label: T.lBullets, def: function () { return { layout: "bullets", title: T.phTitle, bullets: T.phPoints.slice() }; } },
    { label: T.lTwo, def: function () { return { layout: "two-col", title: T.phTitle, left: { heading: T.phHeading, accent: true, bullets: T.phPoints.slice(0, 2) }, right: { heading: T.phHeading, text: T.phText } }; } },
    { label: T.lTable, def: function () { return { layout: "table", title: T.phTitle, columns: [1, 2, 3].map(function (n) { return T.th1 + " " + n; }),
      rows: [1, 2, 3].map(function () { return ["", "", ""]; }) }; } },
    { label: T.lQuote, def: function () { return { layout: "quote", quote: T.phQuote, by: T.phBy }; } },
    { label: T.lImage, def: function () { return { layout: "image", title: T.phTitle, image: IMAGE_SLOT, caption: T.phCaption }; } },
    { label: T.lKpis, def: function () { return { layout: "kpis", title: T.phTitle, items: [1, 2, 3].map(function (n) { return { label: T.phMetric + " " + n, value: String(n * 12), delta: "+" + n * 4 + "%" }; }) }; } },
    { label: T.lClosing, def: function () { return { layout: "closing", title: T.phClosing }; } }
  ];
  /** The theme a new slide takes: the deck's, else the look most of its slides have (null: the layouts' own default). */
  function newSlideTheme() {
    if (deckTheme() || !slides.length) return deckTheme();
    var canvas = h("div", { "class": "sl-canvas", style: "left:-30000px" }), looks = {}, colors = {};
    document.body.appendChild(canvas);
    slides.forEach(function (s) {
      var sec = s.sec.cloneNode(false), heading = s.sec.querySelector("h1,h2,h3");
      if (heading) sec.appendChild(heading.cloneNode(true));
      canvas.appendChild(sec);
      var cs = getComputedStyle(sec), bg = rgba(cs.backgroundColor), key = bg && cs.backgroundImage === "none" ? "#" + bg.hex : null;
      if (!key) return;
      if (!looks[key]) looks[key] = { count: 0, bg: key, fg: cs.color, font: cs.fontFamily };
      looks[key].count++;
      if (heading) looks[key].headingFont = getComputedStyle(sec.firstChild).fontFamily;
      (s.sec.outerHTML.match(COLOR_TEXT) || []).forEach(function (text) {
        var color = window.kitColor.parseColor(text), hsv = color && window.kitColor.toHsv(color);
        if (hsv && hsv.s > 0.4 && hsv.v > 0.3) { text = window.kitColor.toHex(color); colors[text] = (colors[text] || 0) + 1; }
      });
    });
    canvas.remove();
    var most = function (counted, count) { return Object.keys(counted).sort(function (a, b) { return count(b) - count(a); })[0]; };
    var look = looks[most(looks, function (key) { return looks[key].count; })];
    if (!look || look.bg.toLowerCase() === window.slideTheme(null).bg) return null;
    var bg = window.kitColor.parseColor(look.bg), fg = window.kitColor.parseColor(look.fg);
    var toward = function (share) { return window.kitColor.toHex({ r: bg.r + (fg.r - bg.r) * share, g: bg.g + (fg.g - bg.g) * share, b: bg.b + (fg.b - bg.b) * share, a: 1 }); };
    delete colors[window.kitColor.toHex(bg)];
    var accent = most(colors, function (key) { return colors[key]; }) || toward(1);
    return { plain: true, bg: look.bg, bg2: look.bg, surface: toward(0.04), line: toward(0.15), muted: toward(0.65), fg: toward(1), accent: accent, accent2: accent, font: look.font, headingFont: look.headingFont || look.font };
  }
  /** The layouts as a grid of buttons, each drawn in this deck's look; a click hands its definition's maker to onPick. */
  function layoutGrid(onPick, layouts) {
    var theme = newSlideTheme();
    return h("div", { "class": "sl-newgrid" }, (layouts || LAYOUTS).map(function (x) {
      var box = h("div", { "class": "sl-box", inert: true });
      var b = h("button", { type: "button", "class": "sl-newitem", onclick: function () { onPick(x.def); } }, [box, h("span", { text: x.label })]);
      queueThumb(box, function (w) {
        var def = x.def(1); def.id = "preview";
        return canvasFor({ sec: clean(window.slideLayout(def, theme), "preview") }, (w || 200) / W, false);
      });
      return b;
    }));
  }
  /** Add slide: the layouts under the button; the one picked goes in after the slide at `after` (the current one). */
  function layoutMenu(anchor, after) {
    var grid = layoutGrid(function (def) { closePop(false); addSlide(def, after == null ? cur : after); });
    if (popover(anchor, T.newSlide, [grid], "sl-newpop")) grid.querySelector("button").focus();
  }
  function addSlide(makeDef, after) {
    checkpoint();
    var at = Math.min(after + 1, slides.length), def = makeDef(at + 1), choice = viewEl.querySelector(".sl-first");
    if (choice) choice.remove();
    def.id = newId();
    slides.splice(at, 0, { id: def.id, sec: clean(window.slideLayout(def, newSlideTheme()), def.id), layout: null });
    buildRail(); show(at); changed();
  }
  /** Copies of slides (their HTML) put in after a place, picked, the first shown. A copy starts no section of its own. */
  function insertCopies(htmls, after) {
    checkpoint();
    var copies = htmls.map(function (html) { var id = newId(), sec = clean(html, id); sec.removeAttribute("data-section"); return { id: id, sec: sec, layout: null }; });
    slides.splice.apply(slides, [after + 1, 0].concat(copies));
    picked = copies.map(function (c) { return c.id; });
    buildRail(); show(after + 1); changed();
  }
  function lastPicked(i) { return pickedIdx(i).pop(); }
  function pickedHtml(i) { return pickedIdx(i).map(function (j) { return serialize(slides[j]); }); }
  function dupSlide(i) { insertCopies(pickedHtml(i), lastPicked(i)); }
  function copySlides(i) { clipboard = { slides: pickedHtml(i), text: pickedIdx(i).map(function (j) { return titleOf(slides[j]); }).join("\n") }; }
  function cutSlides(i) { copySlides(i); delSlide(i); }
  function delSlide(i) {
    var idx = pickedIdx(i);
    if (slides.length - idx.length < 1) return kit.toast(T.lastSlide);
    checkpoint();
    var gone = idx.map(function (j) { return slides[j].id; });
    var heirs = LOGIC.inheritedSections(slides.map(function (s) { return { id: s.id, section: sectionOf(s) }; }), gone);
    slides = slides.filter(function (s) { return gone.indexOf(s.id) < 0; });
    slides.forEach(function (s) { if (heirs[s.id] != null) s.sec.setAttribute("data-section", heirs[s.id]); });
    picked = [];
    buildRail(); show(idx[0] - 1); changed();
  }
  /** The slides in a new order (their ids); the current one and the pick stay as they are. */
  function reorderSlides(ids) {
    if (ids.join("\n") === slideIds().join("\n")) return;
    checkpoint();
    var current = slides[cur].id;
    slides = ids.map(function (id) { return slides.filter(function (s) { return s.id === id; })[0]; });
    buildRail(); show(ids.indexOf(current)); changed();
  }
  function stepSlides(i, how) { reorderSlides(LOGIC.moveStep(slideIds(), pickedIdx(i).map(function (j) { return slides[j].id; }), how)); }
  function setCover(i) { checkpoint(); cover = slides[i].id; buildRail(); changed(); }
  function linkSlide(i) { window.hermes.copyLink(slides[i].id).catch(function (err) { kit.toast(String(err && err.message || err), 0, "error"); }); }
  function linkItem(i) { return window.hermes && window.hermes.copyLink ? { icon: "link", label: T.linkSlide, keys: "Ctrl+Alt+L", onClick: function () { linkSlide(i); } } : null; }
  function slideMenu(anchor, i, onClose) {
    var n = pickedIdx(i).length, one = n === 1, hidden = isHidden(slides[i]);
    function named(single, many) { return one ? single : T.many[many](n); }
    var inGrid = !!gridEl;
    kit.menu(anchor, [
      { icon: "copy", label: named(T.dupSlide, "dup"), keys: "Ctrl+D", onClick: function () { dupSlide(i); } },
      inGrid ? null : { icon: "bd-cut", label: named(T.cutSlide, "cut"), keys: "Ctrl+X", onClick: function () { cutSlides(i); systemCopy(); } },
      { label: named(T.copySlide, "copy"), keys: "Ctrl+C", onClick: function () { copySlides(i); systemCopy(); } },
      inGrid ? null : { icon: "bd-paste", label: T.pasteSlide, keys: "Ctrl+V", disabled: !(clipboard && clipboard.slides), onClick: function () { insertCopies(clipboard.slides, lastPicked(i)); } },
      one ? linkItem(i) : null, { sep: true },
      { icon: hidden ? "eye" : "eyeOff", label: hidden ? named(T.unskip, "unskip") : named(T.skip, "skip"), onClick: function () { toggleHidden(i); } },
      { icon: "image", label: T.setCover, on: slides[i].id === cover, onClick: function () { setCover(i); } },
      !one ? null : sectionOf(slides[i]) == null ? { label: inGrid ? T.toNewSection : T.addSection, onClick: function () { setSection(i, T.newSection); } }
        : { label: T.delSection, onClick: function () { setSection(i, null); } },
      { icon: "plus", label: T.addAfter, onClick: function () { layoutMenu(anchor.isConnected ? anchor : addBtn, lastPicked(i)); } }, { sep: true },
      one ? { icon: "move", label: T.move, items: [
        { label: T.moveUp, keys: "Ctrl+↑", disabled: i === 0, onClick: function () { stepSlides(i, "prev"); } },
        { label: T.moveDown, keys: "Ctrl+↓", disabled: i === slides.length - 1, onClick: function () { stepSlides(i, "next"); } },
        { label: T.moveFirst, keys: "Ctrl+Shift+↑", disabled: i === 0, onClick: function () { stepSlides(i, "first"); } },
        { label: T.moveLast, keys: "Ctrl+Shift+↓", disabled: i === slides.length - 1, onClick: function () { stepSlides(i, "last"); } }] } : null,
      { sep: true }, { icon: "trash", label: named(T.delSlide, "del"), keys: "Backspace", onClick: function () { delSlide(i); } }
    ], onClose);
  }
  function toggleHidden(i) {
    checkpoint();
    var hide = !isHidden(slides[i]);
    pickedIdx(i).forEach(function (j) { var sec = slides[j].sec; if (hide) sec.setAttribute("data-hidden", ""); else sec.removeAttribute("data-hidden"); });
    buildRail(); if (!gridEl) show(i); changed();
  }
  function setSection(i, name) {
    checkpoint();
    if (name == null) slides[i].sec.removeAttribute("data-section"); else slides[i].sec.setAttribute("data-section", name);
    buildRail(); show(i); changed();
    if (name != null) {
      var inp = (gridEl || rail).querySelectorAll("input.sl-sec")[slides.slice(0, i + 1).filter(function (s) { return sectionOf(s) != null; }).length - 1];
      if (inp) { inp.focus(); inp.select(); }
    }
  }

  // ------------------------------------------------------------------ elements: select, move, resize
  var sel = [], editing = null, editSnap = false;
  var TEXT = "h1,h2,h3,h4,h5,h6,p,li,td,th,span,b,i,u,a,div,blockquote";
  function hasOwnText(el) { return Array.prototype.some.call(el.childNodes, function (n) { return n.nodeType === 3 && n.textContent.trim(); }); }
  function isTextBox(el) { return /^(H[1-6]|P|UL|OL|BLOCKQUOTE|TABLE)$/.test(el.tagName) || (el.tagName === "DIV" && hasOwnText(el) && !el.children.length); }
  function itemsOf(sec) {
    return Array.prototype.filter.call(sec ? sec.children : [], function (el) { return el.tagName !== "ASIDE" && !el.hasAttribute("data-deco"); });
  }
  /** What a click selects: the innermost thing with a look of its own under the pointer: a text block,
   *  a picture, a shape, a painted box (a card). A bare container is passed through; at the slide's top level anything counts. */
  function painted(el) {
    var cs = getComputedStyle(el);
    return !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(cs.backgroundColor) || cs.backgroundImage !== "none" || cs.boxShadow !== "none" ||
      (parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== "none");
  }
  function selectable(el, sec) {
    if (/^(H[1-6]|P|UL|OL|TABLE|IMG|BLOCKQUOTE)$/.test(el.tagName) || el.hasAttribute("data-shape")) return true;
    if (el.tagName.toLowerCase() === "svg") return true;
    if (el.tagName === "DIV") return el.parentElement === sec || painted(el) || (hasOwnText(el) && !el.children.length);
    return el.parentElement === sec;
  }
  function itemOf(t) {
    var sec = curSec();
    if (!t || !sec || t === sec || !sec.contains(t)) return null;
    if (t.closest("aside, [data-deco]")) return null;
    for (var up = t, group = null; up && up !== sec; up = up.parentElement) if (up.hasAttribute("data-group")) group = up;
    if (group) return group; // a group is one thing; a double click edits the words in it
    var connector = t.closest("[data-connector]");
    if (connector) return connector;
    var svg = t.closest("svg"); // a drawing is one thing
    while (svg && svg.parentElement && svg.parentElement.closest("svg")) svg = svg.parentElement.closest("svg");
    for (var n = svg || t; n && n !== sec; n = n.parentElement) if (selectable(n, sec)) return n;
    return null;
  }
  /** Pinned to its place (position:absolute), as against a flow child laid out by its container. */
  function isFree(el) { return getComputedStyle(el).position === "absolute"; }
  /** Locked, inside a locked one, with a locked one in it, or in a group with one: a group is one thing here. */
  function isLocked(el) { return !!(el.closest("[data-locked], [data-group]:has([data-locked])") || el.querySelector("[data-locked]")); }
  function unlocked(els) { return els.filter(function (el) { return !isLocked(el); }); }
  /** What an edit may change of els: every edit of an element asks this first. The locked ones, and those inside a locked
   *  one, are left as they are; when no other is left, the person is told. */
  function changeable(els) {
    var free = unlocked(els);
    if (els.length && !free.length) kit.toast(CARD_WORDS.elLocked);
    return free;
  }
  /** A change to each selected element, as one undo step (live: still in the last one: a colour being dragged). One that
   *  changes nothing leaves no step. */
  var stepOpen = false;
  function restyle(change, live) {
    var els = changeable(sel);
    if (!els.length) return;
    if (trying) { els.forEach(change); return; }
    var was = live && stepOpen ? null : snap(), html = curSec().outerHTML;
    stepOpen = !!live && stepOpen;
    els.forEach(change);
    if (curSec().outerHTML !== html) {
      if (was) checkpoint(was);
      stepOpen = true;
      changed();
    }
    drawSel(); drawTools(); drawProps();
  }
  /** A pinned element's place written out in px (left, top, width as drawn), so moving and sizing it is plain arithmetic. */
  function freeze(el) {
    var cs = getComputedStyle(el), st = el.style, l = parseFloat(cs.left), t = parseFloat(cs.top);
    st.boxSizing = "border-box";
    st.width = R(el.offsetWidth) + "px";
    if (!isTextBox(el)) st.height = R(el.offsetHeight) + "px";
    st.left = R(isFinite(l) ? l : 0) + "px"; st.top = R(isFinite(t) ? t : 0) + "px";
    st.right = st.bottom = "auto";
  }
  /** A flow child made ready to be moved by left and top: only its drawing moves, its container keeps its place open. */
  function shiftInFlow(el) {
    var cs = getComputedStyle(el), shifted = cs.position === "relative", st = el.style;
    st.left = (shifted && R(parseFloat(cs.left)) || 0) + "px"; st.top = (shifted && R(parseFloat(cs.top)) || 0) + "px";
    st.right = st.bottom = "auto"; st.position = "relative";
  }
  /** Where elements are drawn now, with the look their container gives them: read for all before any of them moves. */
  function drawnPlaces(els) {
    return els.map(function (el) { var cs = getComputedStyle(el); return { el: el, b: rectOf(el), color: cs.color, font: cs.fontFamily, size: cs.fontSize, weight: cs.fontWeight, align: cs.textAlign }; });
  }
  /** Put them into parent (before a child of it, else at its end), pinned where they were drawn; origin: the parent's corner on the slide. */
  function pinInto(places, parent, before, origin) {
    places.forEach(function (x) {
      var st = x.el.style;
      parent.insertBefore(x.el, before);
      st.position = "absolute"; st.left = R(x.b.x - origin.x) + "px"; st.top = R(x.b.y - origin.y) + "px";
      st.width = Math.ceil(x.b.w) + "px"; // never narrower: its last word would wrap
      if (!isTextBox(x.el)) st.height = R(x.b.h) + "px";
      st.right = st.bottom = "auto"; st.margin = "0"; st.boxSizing = "border-box"; st.flex = "none";
      if (x.el.textContent.trim()) { st.color = x.color; st.fontFamily = x.font; st.fontSize = x.size; st.fontWeight = x.weight; st.textAlign = x.align; }
    });
  }
  function slideEnd() { return curSec().querySelector(":scope > aside"); } // what goes on top goes before the notes
  /** Take the flow children among els out of their containers: pinned on the slide where they are drawn now. */
  function pinFlow(els) { pinInto(drawnPlaces(els.filter(function (el) { return !isFree(el); })), curSec(), slideEnd(), { x: 0, y: 0 }); }
  function detach() {
    var els = changeable(sel);
    if (els.every(isFree)) return;
    checkpoint();
    pinFlow(els);
    drawSel(); drawTools(); drawProps(); changed();
  }
  /** Dragging a flow child moves it among its siblings (the container lays them out again). */
  function reorder(el, ev) {
    var par = el.parentElement, sibs = Array.prototype.filter.call(par.children, function (x) { return x !== el && x.tagName !== "ASIDE" && !x.hasAttribute("data-deco") && !isFree(x); });
    var pcs = getComputedStyle(par), row = pcs.display === "grid" || (/flex/.test(pcs.display) && /^row/.test(pcs.flexDirection));
    for (var k = 0; k < sibs.length; k++) {
      var r = sibs[k].getBoundingClientRect();
      if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) continue;
      var before = row ? ev.clientX < r.left + r.width / 2 : ev.clientY < r.top + r.height / 2, ref = before ? sibs[k] : sibs[k].nextSibling;
      if (ref === el || el.nextSibling === ref) return false;
      par.insertBefore(el, ref);
      return true;
    }
    return false;
  }
  function rectOf(el) {
    var o = curSec().getBoundingClientRect(), r = el.getBoundingClientRect();
    return { x: (r.left - o.left) / SC, y: (r.top - o.top) / SC, w: r.width / SC, h: r.height / SC };
  }
  /** Its size before its transform, and the turn that transform gives it (null: none). An svg has no offset size. */
  function sizeOf(el) { return el.offsetWidth == null ? rectOf(el) : { w: el.offsetWidth, h: el.offsetHeight }; }
  function turnOf(el) { return LOGIC.turnOf(getComputedStyle(el).transform); }
  function union(bs) {
    var x = Math.min.apply(null, bs.map(function (b) { return b.x; })), y = Math.min.apply(null, bs.map(function (b) { return b.y; }));
    return { x: x, y: y, w: Math.max.apply(null, bs.map(function (b) { return b.x + b.w; })) - x, h: Math.max.apply(null, bs.map(function (b) { return b.y + b.h; })) - y };
  }
  var R = Math.round;
  function select(list) {
    sel = list.filter(Boolean);
    drawSel(); drawTools(); drawProps(); revealLayer(); sendView();
  }
  var HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
  /** What a box shows, drawn anew. inPlace (while a text is typed): the same nodes only get their new words and
   *  attributes, as a node taken out anywhere in the document ends the browser's typing run: Ctrl+Z then takes back a
   *  letter, not the run. */
  function showIn(box, next, inPlace) {
    function nodesOf(root) { var list = [], walk = document.createTreeWalker(root, NodeFilter.SHOW_ALL); while (walk.nextNode()) list.push(walk.currentNode); return list; }
    var was = nodesOf(box), now = nodesOf(next);
    var same = inPlace && box.childNodes.length === next.childNodes.length && was.length === now.length &&
      was.every(function (n, k) { return n.nodeName === now[k].nodeName && n.childNodes.length === now[k].childNodes.length; });
    if (!same) { box.replaceChildren.apply(box, Array.from(next.childNodes)); return; }
    was.forEach(function (n, k) {
      if (n.nodeType !== 1) { if (n.data !== now[k].data) n.data = now[k].data; return; }
      Array.from(n.attributes).forEach(function (a) { if (!now[k].hasAttribute(a.name)) n.removeAttribute(a.name); });
      Array.from(now[k].attributes).forEach(function (a) { if (n.getAttribute(a.name) !== a.value) n.setAttribute(a.name, a.value); });
    });
  }
  function drawSel(lines, typing) { if (!trying) kit.keepFocus(ov, function () { var next = h("div"); drawOverlay(next, lines); showIn(ov, next, typing); }); }
  function drawOverlay(ov, lines) {
    if (!editable || pres) return;
    if (curSec()) drawConnectors(curSec());
    if (curSec()) each(curSec().querySelectorAll("a[href]"), function (a) { a.setAttribute("tabindex", "-1"); }); // they open when presenting, not here
    sel = sel.filter(function (el) { return el.isConnected && curSec().contains(el); });
    if (rulersShown()) drawGuides(ov);
    var rects = sel.map(rectOf), turns = sel.map(turnOf); // measured before the overlay changes: one layout, not one per box
    sel.forEach(function (el, k) {
      var b = rects[k], turn = turns[k], size = turn && sizeOf(el);
      if (turn) b = { x: b.x + (b.w - size.w) / 2, y: b.y + (b.h - size.h) / 2, w: size.w, h: size.h };
      ov.appendChild(h("div", { "class": "sl-selbox" + (el === editing || (editing && el.contains(editing)) ? " is-editing" : "") + (sel.length === 1 && isConnector(el) ? " is-line" : ""),
        style: "left:" + b.x * SC + "px;top:" + b.y * SC + "px;width:" + b.w * SC + "px;height:" + b.h * SC + "px" + (turn ? ";transform:matrix(" + [turn.a, turn.b, turn.c, turn.d, 0, 0].join() + ")" : "") }));
    });
    if (sel.length === 1 && isConnector(sel[0]) && !turns[0]) {
      if (!isLocked(sel[0])) lineHandles(sel[0], rects[0]).forEach(function (p) {
        ov.appendChild(h("div", { "class": "sl-handle", "data-h": p.name, style: "left:" + (rects[0].x + p.x) * SC + "px;top:" + (rects[0].y + p.y) * SC + "px;cursor:move" }));
      });
    } else if (sel.length === 1 && !editing && !isLocked(sel[0])) {
      // on what the slide shows of it; outside that when it is small on screen, where they would cover it and a drag of
      // it would size it (as the design canvas does)
      var b = rects[0], x1 = Math.max(0, b.x), y1 = Math.max(0, b.y), x2 = Math.min(W, b.x + b.w), y2 = Math.min(H, b.y + b.h);
      var outX = (x2 - x1) * SC < 24 ? 5 / SC : 0, outY = (y2 - y1) * SC < 24 ? 5 / SC : 0;
      if (x2 > x1 && y2 > y1) HANDLES.forEach(function (hd) {
        var x = /w/.test(hd) ? x1 - outX : /e/.test(hd) ? x2 + outX : (x1 + x2) / 2, y = /n/.test(hd) ? y1 - outY : /s/.test(hd) ? y2 + outY : (y1 + y2) / 2;
        var at = turns[0] && LOGIC.turnedHandle(sizeOf(sel[0]), turns[0], /w/.test(hd) ? -1 : /e/.test(hd) ? 1 : 0, /n/.test(hd) ? -1 : /s/.test(hd) ? 1 : 0);
        if (at) { x = b.x + b.w / 2 + at.x; y = b.y + b.h / 2 + at.y; }
        ov.appendChild(h("div", { "class": "sl-handle", "data-h": hd, style: "left:" + x * SC + "px;top:" + y * SC + "px;cursor:" + (at ? at.cursor : hd + "-resize") }));
      });
    }
    (lines || []).forEach(function (ln) {
      ov.appendChild(h("div", { "class": "sl-guide", style: ln.x != null ? "left:" + ln.x * SC + "px;top:0;width:1px;height:100%" : "top:" + ln.y * SC + "px;left:0;height:1px;width:100%" }));
    });
    if (tableShown()) drawGrips(ov, sel[0]);
    markRulers(rects);
    placeTools();
  }

  /** A connector's handles: its two ends and, on an elbow, the middle of the part its bend moves. */
  function lineHandles(el, box) {
    var points = LOGIC.connectorPoints(connectorOf(el), box.w, box.h), last = points[points.length - 1];
    return [{ name: "start", x: points[0].x, y: points[0].y }, { name: "end", x: last.x, y: last.y }]
      .concat(points.length === 4 ? [{ name: "bend", x: (points[1].x + points[2].x) / 2, y: (points[1].y + points[2].y) / 2 }] : []);
  }
  /** An end of the connector dragged (snapping as an edge does; Shift: level, upright or at 45°), or its bend. */
  function dragConnector(e, name) {
    var el = sel[0], c = connectorOf(el), started = false, x0 = e.clientX, y0 = e.clientY, box, points, tg, corner;
    kit.holdPress(null, e, function (ev) {
      if (!started) {
        if (Math.abs(ev.clientX - x0) < 3 && Math.abs(ev.clientY - y0) < 3) return;
        started = true; checkpoint(); pinFlow([el]); freeze(el);
        box = rectOf(el); tg = targets([el]); corner = { x: parseFloat(el.style.left) - box.x, y: parseFloat(el.style.top) - box.y };
        points = LOGIC.connectorPoints(c, box.w, box.h).map(function (p) { return { x: p.x + box.x, y: p.y + box.y }; });
      }
      var from = points[0], to = points[points.length - 1], lines = [], o = curSec().getBoundingClientRect(), at = { x: (ev.clientX - o.left) / SC, y: (ev.clientY - o.top) / SC };
      if (name === "bend") {
        var axis = LOGIC.bendsAcross(box.w, box.h) ? "x" : "y";
        c.bend = Math.max(0, Math.min(1, (at[axis] - from[axis]) / (to[axis] - from[axis])));
      } else {
        var still = name === "start" ? to : from, tol = 6 / SC;
        at.x = Math.max(0, Math.min(W, at.x)); at.y = Math.max(0, Math.min(H, at.y));
        if (ev.shiftKey) {
          var length = Math.hypot(at.x - still.x, at.y - still.y), angle = R(Math.atan2(at.y - still.y, at.x - still.x) / (Math.PI / 4)) * Math.PI / 4;
          at = { x: still.x + length * Math.cos(angle), y: still.y + length * Math.sin(angle) };
        } else if (!ev.altKey) {
          var sx = nearest([at.x], tg.xs.concat(still.x), tol), sy = nearest([at.y], tg.ys.concat(still.y), tol);
          if (sx) { at.x = sx.at; lines.push({ x: sx.at }); }
          if (sy) { at.y = sy.at; lines.push({ y: sy.at }); }
        }
        at = { x: R(at.x), y: R(at.y) };
        var placed = LOGIC.connectorBox(name === "start" ? at : still, name === "start" ? still : at, c.towards);
        c.towards = placed.towards;
        el.style.left = R(placed.x + corner.x) + "px"; el.style.top = R(placed.y + corner.y) + "px"; el.style.width = R(placed.w) + "px"; el.style.height = R(placed.h) + "px";
      }
      el.setAttribute("data-connector", LOGIC.formatConnector(c));
      drawSel(lines);
    }, function () {
      if (started) { drawSel(); drawProps(); changed(); }
    });
  }

  function targets(skip) {
    var xs = [0, W / 2, W], ys = [0, H / 2, H];
    if (rulersShown()) guides.forEach(function (g) { (g.axis === "x" ? xs : ys).push(g.at); });
    itemsOf(curSec()).forEach(function (el) {
      if (skip.indexOf(el) >= 0) return;
      var b = rectOf(el);
      xs.push(b.x, b.x + b.w / 2, b.x + b.w); ys.push(b.y, b.y + b.h / 2, b.y + b.h);
    });
    return { xs: xs, ys: ys };
  }
  function nearest(vals, cands, tol) {
    var best = null;
    vals.forEach(function (v) { cands.forEach(function (c) { var d = c - v; if (Math.abs(d) <= tol && (!best || Math.abs(d) < Math.abs(best.d))) best = { d: d, at: c }; }); });
    return best;
  }

  /** A group's members as placed now, for scaleMembers: they keep their share of it as it is sized. */
  function membersOf(el) {
    if (!el.hasAttribute("data-group")) return [];
    return Array.prototype.map.call(el.querySelectorAll(":scope > *, [data-group] > *"), function (m) {
      var b = rectOf(m);
      return { st: m.style, l: parseFloat(m.style.left) || 0, t: parseFloat(m.style.top) || 0, w: b.w, h: b.h, text: isTextBox(m) };
    });
  }
  /** A pinned element sized from the box was: moved back as far as a drag would have left it on the slide. -> whether it moved. */
  function keepOnSlide(el, was) {
    var by = LOGIC.keepInSight(was, rectOf(el), W, H);
    el.style.left = R(parseFloat(el.style.left) + by.dx) + "px"; el.style.top = R(parseFloat(el.style.top) + by.dy) + "px";
    var back = backInSight([el]);
    return !!(by.dx || by.dy || back);
  }
  /** Pinned elements placed together: all moved back as far as the turned one farthest out needs, to show some of its own
   *  shape (its bounding box may reach the slide where it does not). -> whether they moved */
  function backInSight(els) {
    var most = { dx: 0, dy: 0 };
    els.forEach(function (el) {
      var turn = turnOf(el);
      if (!turn) return;
      var box = rectOf(el), size = sizeOf(el), need = LOGIC.shapeInSight({ x: box.x + box.w / 2, y: box.y + box.h / 2, w: size.w, h: size.h, turn: turn }, W, H);
      if (Math.hypot(need.dx, need.dy) > Math.hypot(most.dx, most.dy)) most = need;
    });
    if (!most.dx && !most.dy) return false;
    els.forEach(function (el) { el.style.left = R(parseFloat(el.style.left) + most.dx) + "px"; el.style.top = R(parseFloat(el.style.top) + most.dy) + "px"; });
    return true;
  }
  function scaleMembers(members, kx, ky) {
    members.forEach(function (m) {
      m.st.left = R(m.l * kx) + "px"; m.st.top = R(m.t * ky) + "px"; m.st.width = R(m.w * kx) + "px";
      if (!m.text) m.st.height = R(m.h * ky) + "px";
    });
  }

  function startDrag(e, mode, hd) {
    var x0 = e.clientX, y0 = e.clientY, started = false, items = unlocked(sel), boxes, u0, tg, at, members, turn, size;
    if (!items.length) return;
    var img = items.length === 1 && /^(IMG|SVG)$/i.test(items[0].tagName), lockedRatio = items.length === 1 && !!items[0].style.aspectRatio;
    var free = items.every(isFree), moved = false;
    function move(ev) {
      var dx = (ev.clientX - x0) / SC, dy = (ev.clientY - y0) / SC;
      if (!started) {
        if (Math.abs(ev.clientX - x0) < 3 && Math.abs(ev.clientY - y0) < 3) return;
        started = true; checkpoint();
        if (free) items.forEach(freeze);
        boxes = items.map(rectOf); u0 = union(boxes); tg = targets(items);
        at = items.map(function (el) { return { l: parseFloat(el.style.left) || 0, t: parseFloat(el.style.top) || 0 }; });
        members = mode === "resize" ? membersOf(items[0]) : [];
        turn = mode === "resize" ? turnOf(items[0]) : null; size = sizeOf(items[0]);
      }
      if (mode === "move" && !free) { // a flow child: its place among its siblings
        if (items.length === 1 && reorder(items[0], ev)) moved = true;
        drawSel();
        return;
      }
      var tol = 6 / SC, lines = [], snapOn = !ev.altKey;
      if (mode === "move") {
        if (ev.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
        var u = { x: u0.x + dx, y: u0.y + dy };
        if (snapOn) {
          var sx = nearest([u.x, u.x + u0.w / 2, u.x + u0.w], tg.xs, tol), sy = nearest([u.y, u.y + u0.h / 2, u.y + u0.h], tg.ys, tol);
          if (sx) { dx += sx.d; lines.push({ x: sx.at }); }
          if (sy) { dy += sy.d; lines.push({ y: sy.at }); }
        }
        var by = LOGIC.clampDrag(boxes, dx, dy, W, H);
        dx = by.dx; dy = by.dy;
        items.forEach(function (el, k) { el.style.left = R(at[k].l + dx) + "px"; el.style.top = R(at[k].t + dy) + "px"; });
        backInSight(items);
        moved = true;
      } else {
        if (turn) { resizeTurned(items[0], dx, dy, ev); drawSel(); return; }
        var b = boxes[0], x1 = b.x, y1 = b.y, x2 = b.x + b.w, y2 = b.y + b.h;
        if (/w/.test(hd)) x1 += dx; if (/e/.test(hd)) x2 += dx; if (/n/.test(hd)) y1 += dy; if (/s/.test(hd)) y2 += dy;
        var keep = lockedRatio || (hd.length === 2 && img !== ev.shiftKey);
        if (snapOn && !keep) {
          var ex = /w/.test(hd) ? nearest([x1], tg.xs, tol) : /e/.test(hd) ? nearest([x2], tg.xs, tol) : null;
          var ey = /n/.test(hd) ? nearest([y1], tg.ys, tol) : /s/.test(hd) ? nearest([y2], tg.ys, tol) : null;
          if (ex) { if (/w/.test(hd)) x1 += ex.d; else x2 += ex.d; lines.push({ x: ex.at }); }
          if (ey) { if (/n/.test(hd)) y1 += ey.d; else y2 += ey.d; lines.push({ y: ey.at }); }
        }
        var w = Math.max(24, x2 - x1), hh = Math.max(24, y2 - y1);
        if (keep) {
          var ratio = b.w / b.h;
          if (Math.abs(w - b.w) / b.w > Math.abs(hh - b.h) / b.h) hh = w / ratio; else w = hh * ratio;
        }
        var nx = /w/.test(hd) ? b.x + b.w - w : b.x, ny = /n/.test(hd) ? b.y + b.h - hh : b.y;
        var st = items[0].style;
        moved = true;
        if (free) {
          st.left = R(at[0].l + nx - b.x) + "px"; st.top = R(at[0].t + ny - b.y) + "px"; st.width = R(w) + "px";
          if (/[ns]/.test(hd) || !isTextBox(items[0])) st.height = R(hh) + "px";
          scaleMembers(members, w / b.w, hh / b.h);
          keepOnSlide(items[0], b);
        } else { // a flow child takes a size of its own; its container lays the rest out around it
          st.flex = "none"; st.boxSizing = "border-box";
          if (keep || /[ew]/.test(hd)) st.width = R(w) + "px";
          if (keep || /[ns]/.test(hd)) st.height = R(hh) + "px";
        }
      }
      drawSel(lines);
    }
    /** A turned element sized along its own axes, the edge opposite the handle where it was (no snapping: its edges are on no line). */
    function resizeTurned(el, dx, dy, ev) {
      var st = el.style, box = LOGIC.turnedResize(size, turn, hd, dx, dy, lockedRatio || (hd.length === 2 && img !== ev.shiftKey), false, 24), tall = /[ns]/.test(hd) || !isTextBox(el);
      if (!free) st.flex = "none";
      st.boxSizing = "border-box"; st.width = box.w + "px";
      if (tall) st.height = box.h + "px"; else box.h = sizeOf(el).h; // its words wrap anew
      scaleMembers(members, box.w / size.w, box.h / size.h);
      if (free) {
        var by = LOGIC.turnedShift(size, box, turn);
        st.left = R(at[0].l + by.dx) + "px"; st.top = R(at[0].t + by.dy) + "px";
        keepOnSlide(el, boxes[0]);
      }
      moved = true;
    }
    // no pointer capture (null): the double click that may follow would go to what captured, not to the words pressed
    kit.holdPress(null, e, move, function () {
      if (started) { drawSel(); drawProps(); if (moved) changed(); else undos.pop(); }
    });
  }

  if (editable) {
    clip.addEventListener("pointerdown", function (e) {
      if (e.button !== 0 || pres || !editable) return;
      if (editing && editing.contains(e.target)) return; // placing the caret
      stopEdit();
      if (placing) {
        e.preventDefault(); e.stopPropagation();
        var o = stage.getBoundingClientRect();
        setPlacing(false);
        insertText("", { x: R((e.clientX - o.left) / SC), y: R((e.clientY - o.top) / SC) });
        return;
      }
      var it = itemOf(e.target);
      if (!it) { select([]); return; }
      e.preventDefault();
      // The press is cancelled, so the focus would stay where it was: on a thumbnail, whose Delete takes the whole slide.
      if (document.activeElement) document.activeElement.blur();
      if (e.shiftKey) { select(sel.indexOf(it) >= 0 ? sel.filter(function (x) { return x !== it; }) : sel.concat([it])); return; }
      if (sel.indexOf(it) < 0) select([it]);
      startDrag(e, "move");
    });
    ov.addEventListener("pointerdown", function (e) {
      var hd = e.target.getAttribute && e.target.getAttribute("data-h");
      if (!hd || e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      if (document.activeElement) document.activeElement.blur(); // a field's value is kept, the keys go to the element
      if (/^(start|end|bend)$/.test(hd)) dragConnector(e, hd); else startDrag(e, "resize", hd);
    });
    clip.addEventListener("dblclick", function (e) {
      var it = editable ? itemOf(e.target) : null;
      if (!it) return;
      if (isImageSlot(it) && !isLocked(it)) { pickImage(it); return; }
      if (sel.indexOf(it) < 0) select([it]);
      startEdit(textIn(it, e.target), e);
    });
    // A handle lies over a small box's words (at 19 % a line is about as tall as a handle): a double click on it
    // edits as one on the box, the caret where the words under it are (the handles out of the way meanwhile).
    ov.addEventListener("dblclick", function (e) {
      if (!e.target.getAttribute("data-h") || sel.length !== 1) return;
      ov.hidden = true;
      var under = document.elementFromPoint(e.clientX, e.clientY);
      startEdit(textIn(sel[0], sel[0].contains(under) ? under : null), e);
      ov.hidden = false;
    });
    clip.addEventListener("click", function (e) { if (e.target.closest("a[href]")) e.preventDefault(); }); // its address opens when presenting
    clip.addEventListener("beforeinput", function () { if (!editSnap) { checkpoint(); editSnap = true; } });
    clip.addEventListener("input", function () { drawSel(null, true); changed(); });
    clip.addEventListener("keydown", function (e) {
      if (!editing || withAltGr(e)) return;
      var mod = e.ctrlKey || e.metaKey, tab = e.key === "Tab" && !mod && !e.altKey, bracket = mod && !e.shiftKey && !e.altKey && /^Bracket(Left|Right)$/.test(e.code);
      if (e.key === "Escape") { var it = itemOf(editing); stopEdit(); select(it ? [it] : []); }
      else if (tab || bracket) { // never out of the text: the next cell of a table, a list item's level
        var back = tab ? e.shiftKey : e.code === "BracketLeft";
        e.preventDefault();
        if (editing.tagName === "TABLE") { if (tab) stepCell(back); }
        else if (/^(UL|OL)$/.test(editing.tagName)) typed(back ? "outdent" : "indent");
      } else if (textKey(e, mod)) e.preventDefault();
      else return;
      e.stopPropagation();
    }, true);
  }

  // ------------------------------------------------------------------ text editing in place
  function textIn(item, target) {
    var el = target && target.closest && target.closest(TEXT);
    if (!el || !item.contains(el)) el = item;
    if (/^(LI|TD|TH|SPAN|B|I|U|A)$/.test(el.tagName) && el.parentElement) {
      // Lists and tables are edited whole (Enter adds an item), runs with their paragraph.
      var up = el.closest("ul,ol,table,p,h1,h2,h3,h4,h5,h6");
      if (up && item.contains(up)) el = up;
    }
    if (!el.textContent.trim() && el === item) return null;
    if (el === item && !hasOwnText(el) && !/^(UL|OL|TABLE)$/.test(el.tagName)) {
      var first = Array.prototype.find.call(el.querySelectorAll(TEXT), function (n) { return hasOwnText(n); });
      if (first) el = first;
    }
    return el;
  }
  function startEdit(el, e, selectAll) {
    if (!el || isConnector(el) || !changeable([el]).length) return;
    stopEdit();
    editing = el; editSnap = false; wordsPicked = null;
    el.setAttribute("contenteditable", "true");
    el.focus();
    var s = window.getSelection();
    if (selectAll) { var r = document.createRange(); r.selectNodeContents(el.tagName === "TABLE" ? el.querySelector("td,th") || el : el); s.removeAllRanges(); s.addRange(r); }
    else if (e) { // the word double-clicked; off the words (a handle by the box), the caret at their end
      var c = document.caretRangeFromPoint && document.caretRangeFromPoint(e.clientX, e.clientY);
      if (!c || !el.contains(c.startContainer)) { c = document.createRange(); c.selectNodeContents(el); c.collapse(false); }
      var word = c.startContainer.nodeType === 3 && LOGIC.wordAt(c.startContainer.data, c.startOffset);
      if (word) { c.setStart(c.startContainer, word.from); c.setEnd(c.startContainer, word.to); }
      s.removeAllRanges(); s.addRange(c);
    }
    drawSel(); drawTools(); drawProps(); sendView();
  }
  function stopEdit() {
    if (!editing) return;
    editing.removeAttribute("contenteditable");
    editing = wordsPicked = null;
    try { window.getSelection().removeAllRanges(); } catch (e) {}
    drawSel(); drawTools();
  }
  /** Tab in a table being typed in: the next cell with its words picked (back: the one before); past the last one a new row. */
  function stepCell(back) {
    var table = editing, cells = each(table.querySelectorAll("td,th"), same), at = cells.indexOf(typedCell()) + (back ? -1 : 1);
    if (at < 0) return;
    if (at === cells.length) {
      if (!plainTable(table)) return;
      changeTable(table, "insertRow", table.rows.length);
      editSnap = false; // the words typed next are a step of their own
      cells = each(table.querySelectorAll("td,th"), same);
    }
    var words = document.createRange();
    words.selectNodeContents(cells[at]);
    pickWords(words);
  }
  /** The keys that write on a text: the one being typed in, or the selected ones. -> whether it was one. */
  function textKey(e, mod) {
    var shifted = mod && e.shiftKey && !e.altKey, typing = editing, key = e.code;
    if (!unlocked(sel).length || !sel.some(function (el) { return textEls(el).length; })) return false;
    // Ctrl+Shift+R and L on a selected element paste over it and lock it: only while typing are they the text's
    var align = shifted && { KeyE: "center", KeyJ: "justify", KeyR: typing && "right", KeyL: typing && "left" }[key], list = shifted && { Digit7: "ol", Digit8: "ul" }[key];
    if (align) setStyles({ "text-align": align });
    else if (shifted && (key === "Period" || key === "Comma")) stepSize(key === "Period" ? 4 : -4);
    else if (!mod && e.altKey && e.shiftKey && key === "Digit5") markOf("strikeThrough").flip();
    else if (list && sel.length === 1 && sel[0].matches("p,h1,h2,h3,h4,h5,h6,ul,ol")) {
      setList(sel[0].tagName.toLowerCase() === list ? "p" : list);
      if (typing) { startEdit(sel[0]); window.getSelection().selectAllChildren(sel[0]); window.getSelection().collapseToEnd(); }
    } else return false;
    return true;
  }
  /** Every selected text's size by step px, each from its own. */
  function stepSize(step) {
    restyle(function (el) {
      textEls(el).forEach(function (part) {
        part.style.fontSize = Math.max(8, R(parseFloat(getComputedStyle(part).fontSize)) + step) + "px";
        if (part.hasAttribute("data-fit-size")) part.setAttribute("data-fit-size", parseFloat(part.style.fontSize));
      });
    });
  }
  /** A mark or a paste put in the text being edited, as its own undo step: a command run by a script says no
   *  "beforeinput", which is what takes the step when a person types. */
  function typed(command, value) {
    if (!editSnap) { checkpoint(); editSnap = true; }
    var back = document.activeElement;
    if (!editing.contains(back)) { editing.focus({ preventScroll: true }); if (wordsPicked) pickWords(wordsPicked); } // a popover has the focus
    runCommand(command, value);
    var picked = window.getSelection();
    if (picked.rangeCount) wordsPicked = picked.getRangeAt(0).cloneRange();
    if (back !== editing && back !== document.body && back.isConnected) back.focus({ preventScroll: true });
  }

  // ------------------------------------------------------------------ element toolbar
  var tools = h("div", { "class": "sl-tools", "data-comment-keep": "", hidden: true, role: "toolbar" });
  document.body.appendChild(tools);
  /** A control is done with (or what it opened is closed): the keyboard back in the text being edited, where it was. */
  function backToText(fromField) {
    setTimeout(function () { // after the control's own focus
      var focused = document.activeElement;
      if (!editing || (focused !== document.body && !inBars(focused) && fromField !== true) || document.querySelector(OPENED)) return;
      editing.focus({ preventScroll: true });
      if (wordsPicked) pickWords(wordsPicked);
    }, 0);
  }
  /** A control of the toolbar, a button of the Properties card (its fields are typed in, they keep the keyboard) or the card's own. */
  function inBars(el) { return tools.contains(el) || (propsEl.contains(el) && el.matches("button")) || el === propsBtn; }
  // A text is edited only while the keyboard is in it or in what works on it: gone anywhere else, the edit is over;
  // nowhere (the ground of the card or of a bar pressed), it comes back.
  document.addEventListener("focusin", function (e) {
    var at = e.target;
    if (at === propsEl) backToText(true);
    else if (editing && !editing.contains(at) && !inBars(at) && !propsEl.contains(at) && !at.closest(OPENED)) stopEdit();
  });
  document.addEventListener("focusout", function (e) { if (editing && !e.relatedTarget) backToText(); });
  document.addEventListener("focusin", function (e) { if (!e.relatedTarget && inBars(e.target)) backToText(); }); // from a popover that is gone; not by Tab
  document.addEventListener("click", function (e) { if (editing && e.detail && (inBars(e.target.closest("button") || e.target) || e.target.closest(OPENED))) backToText(); }, true);
  window.addEventListener("keydown", function (e) { if (e.key === "Escape" && editing) backToText(propsEl.contains(e.target)); }, true);
  function tbtn(icon, title, fn, on) {
    var b = h("button", { type: "button", "class": "kit-btn" + (on ? " is-on" : ""), title: title, "aria-label": title, html: kit.icon(icon) });
    b.addEventListener("mousedown", function (e) { e.preventDefault(); }); // keep the text selection
    b.addEventListener("click", fn);
    return b;
  }
  function sep() { return h("span", { "class": "sl-sep" }); }
  /** The toolbar's items by what is selected (kindOf), as the reference has them; with the card's Properties open only the
   *  placing, the link and Ask, Comment stay: the rest is in the card. In a text being edited: what marks its words. */
  function drawTools() {
    if (trying) return;
    if (!editable || pres || gridEl || !sel.length) { tools.hidden = true; return; }
    var free = unlocked(sel), kind = selKind(), cell = typedCell(), kids = [], items = new Map(); // a button -> its entry in ··· when it folds there (a narrow frame)
    var texty = free.some(function (el) { return kindOf(el) !== "shape" && textEls(el).length; }), inCard = !propsEl.hidden && tab === "props" && !narrow();
    function tb(icon, title, run, on) { // run(anchor): what it opens, opens there
      var b = tbtn(icon, title, function () { run(b); }, on);
      if (on != null) b.setAttribute("aria-pressed", String(!!on));
      items.set(b, { icon: icon, label: title, on: on == null ? null : !!on, onClick: function () { run(moreB); } });
      kids.push(b);
      return b;
    }
    function menuOf(icon, title, list, on) { var b = tb(icon, title, function (anchor) { kit.menu(anchor, list()); }, on); b.setAttribute("aria-haspopup", "menu"); b.insertAdjacentHTML("beforeend", kit.icon("caretDown")); b.classList.add("sl-more"); return b; }
    function swatch(title, prop, name, write, extra) {
      var value = shared(prop), paint = value || computed(name);
      var b = tb("text", title, function (anchor) { card.colorPopover(anchor, Object.assign({ value: value, paint: paint, write: write }, extra)); });
      b.setAttribute("aria-haspopup", "dialog");
      b.replaceChildren(h("span", { "class": "dc-sw" + (kit.isClear(paint) ? " is-none" : ""), style: kit.isClear(paint) ? null : "background:" + paint }));
      items.get(b).icon = null;
    }
    function fill() { swatch(CARD_WORDS.fill, "background-color", "backgroundColor", function (v, live) { setStyles({ background: v }, live); }, { clearable: true }); }
    function linkBtn() { tb("link", CARD_WORDS.link, linkPop, !!linkNow()).setAttribute("aria-haspopup", "dialog"); }
    if (free.length) {
      if (texty && !inCard) {
        if (!editing || cell) {
          var face = tb("text", T.textStyle, stylePop);
          face.classList.add("sl-tface"); face.setAttribute("aria-haspopup", "dialog");
          face.replaceChildren(h("span", { text: styleName() }), h("span", { "class": "sl-note", text: sizeNow() })); face.insertAdjacentHTML("beforeend", kit.icon("caretDown"));
        }
        var bold = markOf("bold"), italic = markOf("italic"), lined = markOf("underline").on || markOf("strikeThrough").on;
        tb("bold", CARD_WORDS.bold, bold.flip, bold.on); tb("italic", CARD_WORDS.italic, italic.flip, italic.on);
        menuOf("underline", CARD_WORDS.underline, underlineItems, lined);
        swatch(T.color, "color", "color", writeColor, { ground: groundOf(textEls(free[0])[0] || free[0]) });
        if (kind === "text") menuOf("doc-bullets", T.list, listItems);
        if (!editing || cell) {
          var align = shared("text-align") || computed("textAlign").replace("start", "left").replace("end", "right");
          var aligns = [["left", "alignL"], ["center", "alignC"], ["right", "alignR"], ["justify", "justify"]];
          menuOf((aligns.filter(function (a) { return a[0] === align; })[0] || aligns[0])[1], T.textAlign, function () {
            return aligns.map(function (a) { return { icon: a[1], label: CARD_WORDS.alignNames[a[0]], on: a[0] === align, onClick: function () { setStyles({ "text-align": a[0] }); } }; });
          });
        }
      }
      if (!editing || cell) {
        if (kind === "connector" && !inCard) swatch(T.lineColor, "color", "color", function (v, live) { setStyles({ color: v }, live); });
        else if (kind !== "text" && kind !== "image" && kind !== "drawing" && !inCard) {
          fill();
          if (kind !== "table") tb("sh-borders", CARD_WORDS.border, function (anchor) {
            var pop = popover(anchor, CARD_WORDS.border, card.borderRows(), "dc-toolpop");
            if (pop) pop.redraw = function () { pop.replaceChildren.apply(pop, card.borderRows()); };
          }).setAttribute("aria-haspopup", "dialog");
        }
        menuOf("alignLeft", T.arrange, function () {
          return arrangeItems().concat(sel.every(isFree) ? [] : [{ sep: true }, { icon: "move", label: T.detach, onClick: detach }]);
        });
      }
      if (kind === "text" || cell) linkBtn();
      kids.push(sep());
    }
    tb("sparkle", CARD_WORDS.ask, askPop);
    if (window.hermes && window.hermes.comment && sel.length === 1) {
      // A comment on this element: the host opens its comment form there; the thread names the slide.
      tb("comment", T.comment, function () {
        var el = typedCell() || sel[0], s = slides[cur];
        window.hermes.comment({ selector: selectorOf(el), text: el.textContent.trim().slice(0, 200),
          label: (cur + 1 + ". " + titleOf(s) + " · " + labelOf(el)).slice(0, 60) }, el); // beside it, with its pin
      });
    }
    if (!inCard && !editing) tb("sliders", T.props, function () { tab = "props"; setProps(true); });
    var folded = [];
    var moreB = tbtn("more", T.more, function () { kit.menu(moreB, folded.concat(folded.length ? [{ sep: true }] : [], elementItems(cell))); });
    kids.push(moreB);
    tools.replaceChildren.apply(tools, kids);
    tools.hidden = false;
    // Never wider than the frame: from the right, its buttons fold into ··· (first in its menu, in their order).
    tools.style.left = "0px"; tools.style.width = "max-content";
    var room = toolRoom().right - 8;
    for (var k = kids.length - 2; k >= 0 && tools.offsetWidth > room; k--) {
      var el = kids[k];
      if (!items.has(el)) { el.remove(); continue; } // a divider
      folded.unshift(items.get(el));
      el.remove();
      var prev = moreB.previousElementSibling;
      if (prev && prev.classList.contains("sl-sep")) prev.remove(); // no divider left at the end
    }
    tools.style.width = "";
    placeTools();
    card.refreshPop();
  }
  /** Where the element toolbar may reach: the floating card's left side, the insert bar's top, else the window's edges. */
  function toolRoom() {
    var card = propsEl.hidden || narrow() ? null : propsEl.getBoundingClientRect(), bar = insertPill.getBoundingClientRect();
    return { right: (card ? card.left : innerWidth) - 8, bottom: (bar.height ? bar.top : innerHeight) - 8 };
  }
  function placeTools() {
    if (tools.hidden || !sel.length) return;
    var sr = stage.getBoundingClientRect(), u = union(sel.map(rectOf)), room = toolRoom();
    var gap = tableShown() ? 32 : 10; // clear of a table's grips
    var top = sr.top + u.y * SC - tools.offsetHeight - gap;
    if (top < 50) top = sr.top + (u.y + u.h) * SC + gap;
    tools.style.top = Math.max(50, Math.min(room.bottom - tools.offsetHeight, top)) + "px";
    tools.style.left = Math.max(8, Math.min(room.right - tools.offsetWidth, sr.left + u.x * SC)) + "px";
  }
  var SLIDE_SCALE = 2;
  function px(v) { var m = /^(-?[\d.]+)(px|rem|em|%)?$/.exec(String(v)); if (!m) return null; var n = +m[1]; return m[2] === "rem" || m[2] === "em" ? n * 16 : m[2] === "%" ? n * 0.16 : n; }
  /** Over or under its neighbours in its container (later paints on top): "last" to the front, "first" to the back, "next"
   *  and "prev" one step. A flow child keeps its place in the layout. */
  function restack(how) {
    var free = changeable(sel).filter(isFree), parents = free.map(function (el) { return el.parentElement; });
    if (!free.length) return;
    checkpoint();
    parents.filter(function (par, k) { return parents.indexOf(par) === k; }).forEach(function (par) {
      var layers = Array.prototype.filter.call(par.children, function (x) { return x.tagName !== "ASIDE" && !x.hasAttribute("data-deco"); });
      var aside = par.querySelector(":scope > aside");
      LOGIC.moveStep(layers, free.filter(function (el) { return el.parentElement === par; }), how).forEach(function (el) { par.insertBefore(el, aside); });
    });
    drawSel(); changed();
  }
  /** A group: a box at the elements' bounds, them pinned in it, where the topmost of them was. */
  function groupSel() {
    var free = changeable(sel);
    if (free.length < 2) return;
    checkpoint();
    free.sort(function (a, b) { return a.compareDocumentPosition(b) & 4 ? -1 : 1; }); // 4: b comes after a
    var places = drawnPlaces(free), u = union(places.map(function (x) { return x.b; })), top = free[free.length - 1], sec = curSec();
    var g = h("div", { "data-group": "", style: "position:absolute;left:" + R(u.x) + "px;top:" + R(u.y) + "px;width:" + Math.ceil(u.w) + "px;height:" + Math.ceil(u.h) + "px;margin:0;box-sizing:border-box" });
    sec.insertBefore(g, top.parentElement === sec ? top.nextSibling : slideEnd());
    pinInto(places, g, null, u);
    select([g]); changed();
  }
  function isGroup(el) { return el.hasAttribute("data-group"); }
  function ungroupSel() {
    var groups = changeable(sel.filter(isGroup)), out = sel.filter(function (el) { return groups.indexOf(el) < 0; });
    if (!groups.length) return;
    checkpoint();
    groups.forEach(function (g) {
      freeze(g);
      Array.prototype.slice.call(g.children).forEach(function (el) {
        el.style.left = R(parseFloat(el.style.left) + parseFloat(g.style.left)) + "px";
        el.style.top = R(parseFloat(el.style.top) + parseFloat(g.style.top)) + "px";
        g.parentElement.insertBefore(el, g);
        out.push(el);
      });
      g.remove();
    });
    select(out); changed();
  }
  function toggleLock(els) {
    if (!els.length) return;
    checkpoint();
    stopEdit();
    var on = !els.every(isLocked);
    els.forEach(function (el) {
      if (on) el.setAttribute("data-locked", "");
      else {
        for (var lock = el.closest("[data-locked]"); lock; lock = lock.parentElement.closest("[data-locked]")) lock.removeAttribute("data-locked"); // the box it is locked in too
        el.querySelectorAll("[data-locked]").forEach(function (part) { part.removeAttribute("data-locked"); });
      }
    });
    drawSel(); drawTools(); drawProps(); changed();
  }
  /** Align (left, hcenter, right, top, vcenter, bottom) to each other, one element to the slide; or spread (x, y) evenly. */
  function arrange(how) {
    var els = changeable(sel);
    if (!els.length) return;
    checkpoint();
    pinFlow(els);
    els.forEach(freeze);
    var boxes = els.map(rectOf);
    var to = how === "x" || how === "y" ? LOGIC.distributeBoxes(boxes, how) : LOGIC.alignBoxes(boxes, how, els.length === 1 ? { x: 0, y: 0, w: W, h: H } : null);
    els.forEach(function (el, k) {
      el.style.left = R(parseFloat(el.style.left) + to[k].x - boxes[k].x) + "px";
      el.style.top = R(parseFloat(el.style.top) + to[k].y - boxes[k].y) + "px";
    });
    drawSel(); drawTools(); drawProps(); changed();
  }
  var copiedLook = null;
  function copyLook() {
    var st = sel[0].style;
    copiedLook = LOGIC.lookFrom(Array.prototype.map.call(st, function (name) { return [name, st.getPropertyValue(name)]; }));
  }
  function pasteLook() {
    if (copiedLook) restyle(function (el) { Object.keys(copiedLook).forEach(function (name) { el.style.setProperty(name, copiedLook[name]); }); });
  }
  // Align's six and the two spreads: [how, words, icon, its key with Alt]
  var ARRANGE = [["left", CARD_WORDS.aligns.left, "alignLeft", "A"], ["hcenter", CARD_WORDS.aligns.hcenter, "alignHCenter", "H"], ["right", CARD_WORDS.aligns.right, "alignRight", "D"],
    ["top", CARD_WORDS.aligns.top, "alignTop", "W"], ["vcenter", CARD_WORDS.aligns.vcenter, "alignVCenter", "V"], ["bottom", CARD_WORDS.aligns.bottom, "alignBottom", "S"],
    ["x", CARD_WORDS.distributeH, "distributeH"], ["y", CARD_WORDS.distributeV, "distributeV"]];
  function arrangeItems() {
    return ARRANGE.map(function (a) { return { icon: a[2], label: a[1], keys: a[3] ? "Alt+" + a[3] : null, disabled: !a[3] && sel.length < 3, onClick: function () { arrange(a[0]); } }; });
  }
  /** What the selected elements' menu offers (a right click, and ··· on their toolbar); cell: the table cell it is on. */
  function elementItems(cell) {
    var flow = !sel.some(isFree), locked = sel.every(isLocked);
    return cellItems(cell).concat([{ icon: "bd-cut", label: T.cut, keys: "Ctrl+X", disabled: locked, onClick: function () { copyElements(unlocked(sel)); systemCopy(); removeSel(); } },
      { label: T.copy, keys: "Ctrl+C", onClick: function () { copyElements(sel); systemCopy(); } }, linkItem(cur),
      { icon: "bd-paste", label: T.paste, keys: "Ctrl+V", disabled: !clipboard, onClick: pasteClip },
      { label: T.pasteOver, keys: "Ctrl+Shift+R", disabled: locked || !clipboard || !clipboard.html, onClick: pasteOver },
      { icon: "copy", label: T.dup, keys: "Ctrl+D", disabled: locked, onClick: duplicate },
      sel.length > 1 ? { icon: "bd-group", label: T.group, keys: "Ctrl+G", disabled: unlocked(sel).length < 2, onClick: groupSel } : null,
      sel.some(isGroup) ? { icon: "bd-ungroup", label: T.ungroup, keys: "Ctrl+Shift+G", disabled: !unlocked(sel).some(isGroup), onClick: ungroupSel } : null,
      { icon: locked ? "unlock" : "lock", label: locked ? T.unlock : T.lock, keys: "Ctrl+Shift+L", onClick: function () { toggleLock(sel); } }, { sep: true },
      { label: T.copyLook, keys: "Ctrl+Alt+C", onClick: copyLook }, copiedLook ? { label: T.pasteLook, keys: "Ctrl+Alt+V", disabled: locked, onClick: pasteLook } : null, { sep: true },
      { icon: "expand", label: CARD_WORDS.scaleEl, keys: "K", disabled: locked, onClick: scaleSel },
      flow ? null : { icon: "front", label: T.order, disabled: locked, items: [{ icon: "front", label: T.front, keys: "Ctrl+Shift+↑", onClick: function () { restack("last"); } },
        { label: T.forward, keys: "Ctrl+↑", onClick: function () { restack("next"); } }, { label: T.backward, keys: "Ctrl+↓", onClick: function () { restack("prev"); } },
        { icon: "back", label: T.back, keys: "Ctrl+Shift+↓", onClick: function () { restack("first"); } }] },
      flow ? null : { icon: "alignLeft", label: T.arrange, disabled: locked, items: arrangeItems() }, { sep: true },
      { icon: "trash", label: T.del, keys: "Delete", disabled: locked, onClick: removeSel }]);
  }
  function duplicate() {
    var els = changeable(sel);
    if (!els.length) return;
    checkpoint();
    var copies = els.map(function (el) {
      if (isFree(el)) freeze(el);
      var c = el.cloneNode(true);
      el.after(c); // a flow child's copy sits right after it, in the same container
      if (isFree(c)) moveBy([c], 24, 24);
      return c;
    });
    select(copies); changed();
  }
  function removeSel() {
    var els = changeable(sel);
    if (!els.length) return;
    checkpoint();
    els.forEach(function (el) { el.remove(); });
    select(sel.filter(isLocked)); changed();
  }
  /** Pinned elements moved together by dx, dy, as far as a drag may take them (LOGIC.clampDrag: never off the slide). */
  function moveBy(els, dx, dy) {
    var by = LOGIC.clampDrag(els.map(rectOf), dx, dy, W, H);
    els.forEach(function (el) { el.style.left = R(parseFloat(el.style.left) + by.dx) + "px"; el.style.top = R(parseFloat(el.style.top) + by.dy) + "px"; });
    backInSight(els);
  }
  function nudge(key, n) {
    var list = changeable(sel);
    if (!list.length) return;
    if (Date.now() - (nudge.at || 0) > 800) checkpoint();
    nudge.at = Date.now();
    var dx = key === "ArrowLeft" ? -n : key === "ArrowRight" ? n : 0, dy = key === "ArrowUp" ? -n : key === "ArrowDown" ? n : 0;
    list.forEach(function (el) { if (isFree(el)) freeze(el); else shiftInFlow(el); });
    moveBy(list, dx, dy);
    drawSel(); changed();
  }
  /** Ask Hermes: a change described in words, about the selected element or else the slide. */
  function askPop() {
    var target = sel[0], s = slides[cur];
    if (!s) return;
    if (!window.hermes || !window.hermes.askHere) { kit.toast(T.noSave); return; }
    window.hermes.askHere({ label: T.pSlide + " " + (cur + 1) + (target ? " · " + labelOf(target) : ""), data: { slide: s.id, title: titleOf(s), element: selectorOf(target) } })
      .catch(function (err) { kit.toast(String(err && err.message || err), 0, "error"); });
  }

  // ------------------------------------------------------------------ insert: text, images, shapes
  function accent() { var th = window.slideTheme ? window.slideTheme(deckTheme()) : null; return th ? th.accent : "#2dd4bf"; }
  function place(el) {
    closeGrid();
    var sec = curSec();
    sec.insertBefore(el, sec.querySelector(":scope > aside"));
    return el;
  }
  /** A text box of 800 px: words given (a paste) in the middle of the slide, else at a point with "Text" to type over. */
  function insertText(words, at) {
    checkpoint();
    var x = at ? Math.max(0, Math.min(W - 800, at.x)) : (W - 800) / 2, y = at ? Math.max(0, Math.min(H - 45, at.y - 22)) : H / 2 - 70; // the point: its first line's middle
    var el = place(h("p", { style: "position:absolute;left:" + x + "px;top:" + y + "px;width:800px;margin:0;box-sizing:border-box;font-size:32px;line-height:1.4", text: words || T.phText }));
    select([el]); changed();
    if (!words) startEdit(el, null, true);
  }
  // Text is a tool: the next click on the slide places the box (Esc, T again or a press elsewhere lets it go).
  var placing = false;
  function setPlacing(on) {
    placing = on;
    stageWrap.classList.toggle("is-placing", on);
    pressed(textBtn, on);
    if (on) { closeGrid(); stopEdit(); select([]); }
  }
  var SHAPE_CSS = { // each fills its box; the arrows' heads are the last 40% of their length
    rect: "", rounded: "border-radius:24px", ellipse: "border-radius:50%",
    diamond: "clip-path:polygon(50% 0,100% 50%,50% 100%,0 50%)",
    "arrow-right": "clip-path:polygon(0 25%,60% 25%,60% 0,100% 50%,60% 100%,60% 75%,0 75%)",
    "arrow-left": "clip-path:polygon(100% 25%,40% 25%,40% 0,0 50%,40% 100%,40% 75%,100% 75%)",
    "arrow-up": "clip-path:polygon(25% 100%,25% 40%,0 40%,50% 0,100% 40%,75% 40%,75% 100%)",
    "arrow-down": "clip-path:polygon(25% 0,25% 60%,0 60%,50% 100%,100% 60%,75% 60%,75% 0)",
    line: "" };
  function insertShape(kind) {
    checkpoint();
    lastShape = kind; drawShapeBtn();
    if (kind === "connector") {
      select([place(h("div", { "data-shape": kind, "data-connector": "straight se none filled 50% 2 solid", style: "position:absolute;left:" + R((W - 480) / 2) + "px;top:" + R(H / 2) + "px;width:480px;height:0px;margin:0;box-sizing:border-box;color:" + accent() }))]);
      changed();
      return;
    }
    var wide = /^arrow-(right|left)$/.test(kind), tall = /^arrow-(up|down)$/.test(kind), line = kind === "line";
    var w = line ? 480 : wide ? 400 : tall ? 200 : 300, hh = line ? 6 : wide ? 200 : tall ? 400 : 300;
    var el = place(h("div", { "data-shape": kind, style: "position:absolute;left:" + R((W - w) / 2) + "px;top:" + R((H - hh) / 2) + "px;width:" + w + "px;height:" + hh +
      "px;margin:0;box-sizing:border-box;" + SHAPE_CSS[kind] + ";background:" + accent() }));
    select([el]); changed();
  }
  function insertTable() {
    checkpoint();
    // mid grey: seen on a light and on a dark slide, whose own background the deck's theme does not know
    var cellStyle = "width:33.3%;text-align:left;border:2px solid rgba(128,128,128,.5)";
    var row = function (tag, text) { return "<tr>" + [1, 2, 3].map(function (n) { return "<" + tag + ' style="' + cellStyle + '">' + (text ? text + " " + n : "<br>") + "</" + tag + ">"; }).join("") + "</tr>"; };
    var tpl = document.createElement("template");
    tpl.innerHTML = '<table style="position:absolute;left:510px;top:400px;width:900px;margin:0;box-sizing:border-box;font-size:32px;border-collapse:collapse">' +
      row("th", T.th1) + row("td") + row("td") + "</table>";
    var el = place(tpl.content.firstChild);
    select([el]); changed();
    startEdit(el);
    var first = document.createRange(), s = window.getSelection(); // the first heading picked, to type over
    first.selectNodeContents(el.querySelector("th")); s.removeAllRanges(); s.addRange(first);
  }
  function readImage(file) {
    return new Promise(function (resolve, reject) {
      if (!/^image\/(png|jpeg|gif|webp)$/.test(file.type)) return reject(new Error("png, jpeg, gif, webp"));
      var fr = new FileReader();
      fr.onload = function () {
        var url = fr.result, img = new Image();
        img.onload = function () {
          var big = file.size > 8 * 1024 * 1024 || Math.max(img.naturalWidth, img.naturalHeight) > 3840;
          if (!big) return resolve({ url: url, w: img.naturalWidth, h: img.naturalHeight, type: file.type });
          // Too big for the deck: a smaller copy (a slide never needs more than 4K), see-through where the picture is.
          var k = Math.min(1, 3840 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement("canvas");
          c.width = R(img.naturalWidth * k); c.height = R(img.naturalHeight * k);
          c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
          var type = file.type === "image/jpeg" ? "image/jpeg" : "image/webp", out = c.toDataURL(type, 0.88);
          if (out.length * 0.75 > 8 * 1024 * 1024) return reject(new Error(T.tooBig));
          resolve({ url: out, w: c.width, h: c.height, type: type });
        };
        img.onerror = function () { reject(new Error("image")); };
        img.src = url;
      };
      fr.onerror = function () { reject(fr.error); };
      fr.readAsDataURL(file);
    });
  }
  function isImageSlot(el) { return el.tagName === "IMG" && el.getAttribute("src") === IMAGE_SLOT; }
  var replacing = null; // the picture the picked file takes the place of
  function pickImage(el) { replacing = el || null; filePick.click(); }
  function insertImage(file, at, over) {
    var slot = over && over.isConnected && !isLocked(over) ? over : !at && sel.length === 1 && isImageSlot(sel[0]) && !isLocked(sel[0]) ? sel[0] : null;
    readImage(file).then(function (im) {
      var ext = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp" }[im.type];
      var path = "img/" + Math.random().toString(36).slice(2, 10) + "." + ext;
      C.files[path] = im.url; uploads[path] = im.url;
      if (slot && slot.isConnected) {
        checkpoint();
        slot.setAttribute("src", im.url); slot.setAttribute("data-src-path", path);
        select([slot]); changed();
        return;
      }
      var k = Math.min(1, 1200 / im.w, 700 / im.h), w = R(im.w * k), hh = R(im.h * k);
      var x = at ? at.x - w / 2 : (W - w) / 2, y = at ? at.y - hh / 2 : (H - hh) / 2;
      checkpoint();
      var el = place(h("img", { src: im.url, "data-src-path": path, alt: (file.name || "").replace(/\.[^.]+$/, "").slice(0, 80),
        style: "position:absolute;left:" + R(x) + "px;top:" + R(y) + "px;width:" + w + "px;height:" + hh + "px;margin:0;object-fit:cover" }));
      select([el]); changed();
    }).catch(function (e) { kit.toast(String(e && e.message || e), 0, "error"); });
  }
  var filePick = h("input", { type: "file", accept: "image/png,image/jpeg,image/gif,image/webp", hidden: true });
  filePick.addEventListener("change", function () { if (filePick.files[0]) insertImage(filePick.files[0], null, replacing); filePick.value = ""; });
  document.body.appendChild(filePick);
  if (editable) {
    stageWrap.addEventListener("dragover", function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types, "Files") >= 0) e.preventDefault(); });
    stageWrap.addEventListener("drop", function (e) {
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (!f || !editable) return;
      e.preventDefault();
      var o = stage.getBoundingClientRect();
      insertImage(f, { x: Math.max(0, Math.min(W, (e.clientX - o.left) / SC)), y: Math.max(0, Math.min(H, (e.clientY - o.top) / SC)) });
    });
  }

  // ------------------------------------------------------------------ clipboard
  var clipboard = null; // this page's own: {html, text, slide} elements, or {slides, text} whole slides
  function copyElements(els) {
    clipboard = { slide: slides[cur].id, html: els.map(function (el) {
      var b = rectOf(el), c = el.cloneNode(true);
      if (c.style.position !== "absolute" || !c.style.left) {
        c.style.position = "absolute"; c.style.left = R(b.x) + "px"; c.style.top = R(b.y) + "px"; c.style.width = R(b.w) + "px";
        c.style.margin = "0"; c.style.boxSizing = "border-box"; if (!isTextBox(el)) c.style.height = R(b.h) + "px";
      }
      c.querySelectorAll("img").forEach(function (im) { var p = im.getAttribute("data-src-path"); if (p) im.setAttribute("src", p); });
      if (c.tagName === "IMG" && c.getAttribute("data-src-path")) c.setAttribute("src", c.getAttribute("data-src-path"));
      return c.outerHTML;
    }), n: 0, text: els.map(labelOf).join("\n") };
  }
  /** Copied from a menu: the words go to the system's clipboard too, as Ctrl+C puts them there (a paste then takes
   *  this copy, not what was in the system's clipboard before). */
  function systemCopy() { kit.copy(clipboard.text).catch(function () {}); }
  function clipElements() { return Array.prototype.slice.call(clean("<section>" + clipboard.html.join("") + "</section>", "x").children); }
  function pasteClip() {
    if (clipboard.slides) return insertCopies(clipboard.slides, slides.length ? lastPicked(cur) : -1);
    checkpoint();
    var same = clipboard.slide === slides[cur].id, off = same ? 24 * ++clipboard.n : 0;
    var els = clipElements().map(place);
    if (off) els.forEach(function (el) { moveBy([el], off, off); });
    select(els); changed();
  }
  /** Paste to replace: the copied elements where the selected ones were, the first's corner on the first's. */
  function pasteOver() {
    var old = clipboard && clipboard.html ? changeable(sel) : [];
    if (!old.length) return;
    checkpoint();
    var spot = rectOf(old[0]), els = clipElements(), boxes = els.map(function (el) { return { x: parseFloat(el.style.left) || 0, y: parseFloat(el.style.top) || 0 }; });
    LOGIC.placeAt(boxes, spot.x, spot.y).forEach(function (at, k) { els[k].style.left = at.x + "px"; els[k].style.top = at.y + "px"; });
    els.forEach(place);
    old.forEach(function (el) { el.remove(); });
    select(els); changed();
  }
  if (editable) {
    var copied = function (e, cut) { // whether the page copied something of its own
      if (editing || !editable || pres || /input|textarea/i.test(e.target.tagName)) return false;
      var els = cut ? changeable(sel) : sel;
      if (els.length) copyElements(els); else if (onSlides()) copySlides(cur); else return false;
      e.clipboardData.setData("text/plain", clipboard.text);
      e.preventDefault();
      return true;
    };
    document.addEventListener("copy", function (e) { copied(e); });
    document.addEventListener("cut", function (e) { if (copied(e, true)) { if (sel.length) removeSel(); else delSlide(cur); } });
    document.addEventListener("paste", function (e) {
      if (/input|textarea/i.test(e.target.tagName) || pres || !editable) return;
      var cd = e.clipboardData, text = cd ? cd.getData("text/plain").replace(/\r\n/g, "\n") : "";
      if (editing) { e.preventDefault(); typed("insertText", text); return; } // plain text only
      var f = cd && Array.prototype.find.call(cd.files || [], function (x) { return /^image\//.test(x.type); });
      e.preventDefault();
      if (f) insertImage(f);
      else if (clipboard && (!text || text === clipboard.text)) pasteClip();
      else if (text.trim() && slides.length) insertText(text.trim());
    });
  }

  // ------------------------------------------------------------------ speaker notes
  var notesTa = null;
  if (editable) {
    notesTa = h("textarea", { "class": "sl-notes-ta", placeholder: T.notesPh, "aria-label": T.notes });
    var notesBack = h("div", { "class": "sl-notes-ta sl-notes-back", "aria-hidden": "true" }); // the same words under the field: the finder's marks lie on them
    notesEl.append(notesBack, notesTa);
    notesTa.addEventListener("focus", function () { select([]); });
    keepNotes(notesTa, function () { return slides[cur]; });
  }
  /** What is typed in the field is the notes of slideNow(): one undo step for as long as it has the focus on one slide. */
  function keepNotes(field, slideNow) {
    var typedOn = null;
    field.addEventListener("focus", function () { typedOn = null; });
    field.addEventListener("input", function () {
      var s = slideNow(), notes = s.sec.querySelector(":scope > aside"), words = field.value;
      if (typedOn !== s) { checkpoint(); typedOn = s; }
      if (!words.trim()) { if (notes) notes.remove(); }
      else { if (!notes) { notes = document.createElement("aside"); s.sec.appendChild(notes); } notes.textContent = words; }
      changed();
    });
  }

  // ------------------------------------------------------------------ find and replace: the slides' words and their notes
  var finder = window.kitFind({ scopes: { here: T.thisSlide, all: T.grid }, editable: function () { return editable; }, find: findWords, draw: markFound, reveal: revealFound,
    first: function (matches) { return Math.max(0, matches.findIndex(function (m) { return slides.indexOf(m.slide) >= cur; })); },
    replace: function (matches, change) {
      var texts = [];
      checkpoint();
      matches.forEach(function (m) {
        if (texts.indexOf(m.text) >= 0) return;
        texts.push(m.text);
        m.text.data = change(m.text.data, m.at);
      });
      if (curSec()) notesTa.value = notesTa.defaultValue = notesOf(slides[cur]);
      changed();
      if (gridEl) fillGrid(); else buildRail();
      if (sel.length) { drawSel(); drawProps(); }
    } });
  if (!C.thumb) viewEl.appendChild(finder.el);
  // What is searched for, kept over a reload.
  var drafts = {}, draftsChanged = false;
  document.addEventListener("input", function (e) {
    if (!finder.el.contains(e.target)) return;
    drafts.find = finderFields().map(function (field) { return field.value; });
    draftsChanged = true;
  });
  if (!C.thumb && window.hermes && window.hermes.storage) window.hermes.storage.get("drafts").then(function (kept) { drafts = Object.assign({}, kept, drafts); }).catch(function () {});
  function storeDrafts() {
    if (!draftsChanged || !window.hermes || !window.hermes.storage) return;
    draftsChanged = false;
    window.hermes.storage.set("drafts", drafts).catch(function () {});
  }
  function finderFields() { return Array.from(finder.el.querySelectorAll("input")); }
  /** Opened with the words a reload interrupted, when nothing was searched for since. */
  function findWithDrafts(withReplace) {
    var fields = finderFields();
    if (drafts.find && !fields.some(function (field) { return field.value; })) fields.forEach(function (field, at) { field.value = drafts.find[at]; field.dispatchEvent(new Event("input")); });
    finder.open(withReplace);
  }
  function findWords(query, matchCase, here) {
    var found = [];
    if (query) (here ? slides.slice(cur, cur + 1) : slides).forEach(function (s) {
      var walk = document.createTreeWalker(s.sec, NodeFilter.SHOW_TEXT), text;
      while ((text = walk.nextNode())) LOGIC.findAll(text.data, query, matchCase).forEach(function (at) {
        found.push({ slide: s, text: text, at: at, length: query.length, notes: text.parentElement.closest("aside"), locked: isLocked(text.parentElement) });
      });
    });
    return found;
  }
  /** The matches on the slide shown and in its notes, by the CSS highlights "sl-found" and "sl-found-now": nothing is put in the slide. */
  function markFound(matches, current) {
    if (!window.CSS || !CSS.highlights) return;
    var here = matches.filter(function (m) { return m.slide === slides[cur] && m.at + m.length <= m.text.data.length; });
    if (notesBack) notesBack.textContent = notesTa.value;
    var all = new Highlight(), now = new Highlight();
    here.forEach(function (m) { var range = rangeOf(m); if (range) (m === current ? now : all).add(range); });
    CSS.highlights.set("sl-found", all); CSS.highlights.set("sl-found-now", now);
  }
  function rangeOf(match) {
    var range = document.createRange(), node = match.text, at = match.at;
    if (match.notes) { // the words lie in the notes field, trimmed as notesOf has them
      range.selectNodeContents(match.notes); range.setEnd(node, at);
      at = range.toString().length - /^\s*/.exec(match.notes.textContent)[0].length; node = notesBack && notesBack.firstChild;
      if (!node || at < 0 || at + match.length > node.data.length) return null;
    }
    range.setStart(node, at); range.setEnd(node, at + match.length);
    return range;
  }
  function revealFound(match) {
    if (pres) return;
    closeGrid();
    if (match.slide !== slides[cur]) show(slides.indexOf(match.slide));
    if (match.notes && notesEl.hidden) { showNotes(true); finder.redraw(); }
    var range = rangeOf(match), box = match.notes ? notesEl : stageWrap;
    if (!range) return;
    var r = range.getBoundingClientRect(), b = box.getBoundingClientRect();
    if (r.top < b.top || r.bottom > b.bottom || r.left < b.left || r.right > b.right) box.scrollBy(r.left + r.width / 2 - b.left - b.width / 2, r.top + r.height / 2 - b.top - b.height / 2);
  }

  // ------------------------------------------------------------------ present (full screen, presenter view)
  var pres = null;
  /** mode: "full" screen, "window" (in the page's own place), or the "presenter" view, full screen too. */
  function present(mode, fromStart) {
    if (!slides.length) return;
    stopEdit(); closeGrid(); select([]); finder.close();
    var first = fromStart ? 0 : cur, el = h("div", { id: "sl-present", "class": "kit-surface", tabindex: "0" });
    pres = { el: el, i: isHidden(slides[first]) ? visible(first, 1) : first, steps: [], presenter: false, full: false, blank: null, grid: null,
      notesOn: false, notesSize: 22, t0: Date.now(), pausedFor: 0, pauseAt: null, box: h("div", { "class": "sl-pbox" }),
      count: h("span", { "class": "sl-count" }), pcount: h("span", { "class": "sl-pclock" }), timer: h("span", { "class": "sl-ptimer" }), clock: h("span", { "class": "sl-pclock" }),
      next: h("div", { "class": "sl-pnext", inert: true }), nextTitle: h("div", { "class": "sl-plabel" }), notes: h("div", { "class": "sl-pnotes" }) };
    // over the slide: black (B), white (W), or the show's end
    pres.cover = h("div", { "class": "sl-pblack", role: "status", hidden: true });
    pres.main = h("div", { "class": "sl-pmain" }, [pres.box, pres.cover]);
    pres.bar = showBar(); pres.top = presenterBar(); pres.side = notesPanel();
    pres.under = h("div", { "class": "sl-punder" }, [pres.nextTitle, pres.next]);
    pres.main.appendChild(pres.bar);
    el.append(pres.top, pres.main, pres.under, pres.side);
    document.body.appendChild(el);
    el.focus();
    if (mode !== "window") setFull(true);
    var hideTimer;
    el.addEventListener("mousemove", function (e) {
      el.classList.add("cursor"); clearTimeout(hideTimer);
      if (!pres.bar.contains(e.target)) hideTimer = setTimeout(function () { el.classList.remove("cursor"); }, 1500);
    });
    el.addEventListener("click", function (e) {
      // the way the press went, not where its target is now: a button that changed its icon has let go of the one pressed
      if (e.composedPath().some(function (n) { return n.matches && n.matches(".sl-ptop, .sl-pside, .sl-punder, .sl-pbar, .sl-pgrid"); })) return;
      var link = e.target.closest("a[href]"), href = link && link.getAttribute("href").trim();
      if (link && href.charAt(0) !== "#") return; // it opens in a window of its own; the slide stays
      if (link) {
        e.preventDefault();
        jumpTo(slides.findIndex(function (s) { return s.id === href.slice(1); }));
      } else if (pres.blank === "end") endPresent();
      else if (pres.blank) coverShow(null);
      else step(1);
    });
    el.addEventListener("keydown", presKey);
    pres.tick = setInterval(tick, 1000);
    if (mode === "presenter") setPresenter(true); else paint(null);
  }
  /** Full screen is the host's: the frame can't ask for it. Outside Hermes, the page itself is tried. */
  function setFull(on) {
    pres.full = on;
    if (window.hermes && window.hermes.present) window.hermes.present(on).catch(function () {});
    else if (on && pres.el.requestFullscreen) pres.el.requestFullscreen().catch(function () {});
    else if (!on && document.fullscreenElement) document.exitFullscreen().catch(function () {});
  }
  /** A button of the show; a click leaves the keys with the show (Space goes on, it does not press the button again). */
  function pbtn(icon, title, fn) {
    return h("button", { type: "button", "class": "kit-btn", title: title, "aria-label": title, html: kit.icon(icon), onclick: function (e) { if (e.detail) pres.el.focus(); fn(); } });
  }
  function notesToggle() {
    var b = pbtn("notes", T.notes, function () { setShowNotes(!pres.notesOn); });
    b.classList.add("sl-notesbtn");
    return b;
  }
  function showBar() {
    return h("div", { "class": "dc-pill sl-pbar", role: "toolbar", "aria-label": T.present }, [pbtn("prev", T.previous, function () { step(-1); }), pres.count, pbtn("next", T.next, function () { step(1); }),
      h("span", { "class": "sl-sep" }), pbtn("grid", T.gridView + " (G)", toggleShowGrid), notesToggle(), pbtn("expand", T.fullScreen, function () { setFull(!pres.full); }), pbtn("close", T.exitP, endPresent)]);
  }
  function presenterBar() {
    var pause = pbtn("pause", T.pause, function () {
      if (pres.pauseAt) { pres.pausedFor += Date.now() - pres.pauseAt; pres.pauseAt = null; } else pres.pauseAt = Date.now();
      pause.innerHTML = kit.icon(pres.pauseAt ? "play" : "pause");
      pause.title = pres.pauseAt ? T.resume : T.pause; pause.setAttribute("aria-label", pause.title); tick();
    });
    var exit = pbtn("close", T.exitP, endPresent);
    exit.appendChild(h("span", { text: T.exitP }));
    return h("div", { "class": "sl-ptop", role: "toolbar", "aria-label": T.presenterView, hidden: true }, [pres.timer, pause,
      pbtn("refresh", T.reset, function () { pres.t0 = Date.now(); pres.pausedFor = 0; if (pres.pauseAt) pres.pauseAt = Date.now(); tick(); }), pres.clock, h("span", { style: "flex:1" }),
      pres.pcount, pbtn("prev", T.previous, function () { step(-1); }), pbtn("next", T.next, function () { step(1); }), pbtn("grid", T.gridView + " (G)", toggleShowGrid), notesToggle(),
      pbtn("play", T.audienceView, function () { setPresenter(false); }), exit]);
  }
  function notesPanel() {
    var size = function (step) { pres.notesSize = Math.max(14, Math.min(48, pres.notesSize + step)); pres.notes.style.fontSize = pres.notesSize + "px"; };
    var tools = [h("span", { "class": "sl-plabel", text: T.showNotes }), h("span", { style: "flex:1" }), pbtn("fontDown", T.notesSmaller, function () { size(-2); }), pbtn("fontUp", T.notesBigger, function () { size(2); })];
    if (editable) {
      pres.editBtn = pbtn("pencil", T.notesEdit, function () {
        var field = pres.notes.matches("textarea") ? h("div", { "class": "sl-pnotes" }) : h("textarea", { "class": "sl-pnotes", placeholder: T.notesPh, "aria-label": T.notes });
        if (field.matches("textarea")) keepNotes(field, function () { return slides[pres.i]; });
        pres.notes.replaceWith(field); pres.notes = field;
        size(0); showNotesText(); pressed(pres.editBtn, field.matches("textarea"));
        if (field.matches("textarea")) field.focus();
      });
      tools.push(pres.editBtn);
    }
    return h("div", { "class": "sl-pside", hidden: true }, [h("div", { "class": "sl-phead" }, tools), pres.notes]);
  }
  function showNotesText() {
    var words = notesOf(slides[pres.i]);
    if (pres.notes.matches("textarea")) pres.notes.value = words; else pres.notes.textContent = words || T.nonotes;
  }
  function setShowNotes(on) {
    pres.notesOn = on; pres.side.hidden = !on;
    each(pres.el.querySelectorAll(".sl-notesbtn"), function (b) { pressed(b, on); });
    showNotesText(); fitShow();
  }
  function setPresenter(on) {
    pres.presenter = on;
    pres.el.classList.toggle("is-presenter", on);
    pres.top.hidden = !on;
    setShowNotes(on && shownParts.presentNotes); // the audience's screen starts without them
    paint(null); tick();
  }
  function coverShow(kind) {
    pres.blank = kind;
    pres.cover.hidden = !kind;
    pres.cover.classList.toggle("is-white", kind === "white");
    pres.cover.textContent = kind === "end" ? T.showEnd : "";
    if (kind) pres.cover.setAttribute("aria-label", kind === "end" ? T.showEnd : kind === "white" ? T.white : T.black);
  }
  function jumpTo(i) { if (i >= 0) { pres.i = i; coverShow(null); paint(null); } }
  /** Every slide of the show over it (G), the current one outlined; a press goes there. */
  function toggleShowGrid() {
    if (pres.grid) { pres.grid.remove(); pres.grid = null; pres.el.focus(); return; }
    var shown = presentedSlides();
    pres.grid = h("div", { "class": "sl-pgrid", role: "dialog", "aria-label": T.gridView }, shown.map(function (s, k) {
      var i = slides.indexOf(s);
      return h("button", { type: "button", "class": "sl-newitem", "aria-current": i === pres.i ? "true" : null, onclick: function () { toggleShowGrid(); jumpTo(i); } },
        [h("div", { "class": "sl-box", inert: true }, [canvasFor(s, 0.1, false)]), h("span", { text: k + 1 + " · " + titleOf(s) })]);
    }));
    pres.el.appendChild(pres.grid);
    fitThumbs(pres.grid);
    pres.grid.querySelector("[aria-current]").focus();
  }
  function tick() {
    if (!pres || !pres.presenter || !pres.timer) return;
    var ms = (pres.pauseAt || Date.now()) - pres.t0 - pres.pausedFor, s = Math.max(0, Math.floor(ms / 1000));
    var p2 = function (n) { return ("0" + n).slice(-2); };
    pres.timer.textContent = (s >= 3600 ? Math.floor(s / 3600) + ":" : "") + p2(Math.floor(s / 60) % 60) + ":" + p2(s % 60);
    pres.timer.classList.toggle("is-paused", !!pres.pauseAt);
    pres.clock.textContent = new Date().toLocaleTimeString(kit.locale(), { hour: "2-digit", minute: "2-digit" });
  }
  function showScale() {
    var r = pres.main.getBoundingClientRect(), pad = pres.presenter ? 32 : 0, sc = Math.min((r.width - pad) / W, (r.height - pad) / H);
    return sc > 0 ? sc : Math.min(innerWidth / W, innerHeight / H);
  }
  /** The show in the room it has now; what is built in stays. */
  function fitShow() {
    var sc = showScale();
    pres.box.style.width = W * sc + "px"; pres.box.style.height = H * sc + "px";
    Array.prototype.forEach.call(pres.box.children, function (canvas) { canvas.style.transform = "scale(" + sc + ")"; });
    if (pres.grid) fitThumbs(pres.grid);
    return sc;
  }
  function paint(dir) {
    var s = slides[pres.i], sc = fitShow(), box = pres.box;
    if (box.contains(document.activeElement)) pres.el.focus(); // a link that led here goes with its slide: the keys stay with the show
    var next = canvasFor(s, sc, false);
    pres.steps = buildSteps(next); // the first: what plays by itself
    if (dir < 0) { // back on a slide already told: as it was left, every build done
      pres.steps.forEach(function (group) { group.forEach(function (st) { st.el.toggleAttribute("data-build-hidden", st.out); }); });
      pres.steps = [];
    }
    var old = dir ? box.lastChild : null;
    if (!dir) box.replaceChildren();
    // The transition between two slides is the earlier one's: going back plays it in reverse.
    var kind = old && old.firstChild && (dir > 0 ? old : next).firstChild.getAttribute("data-transition");
    box.appendChild(next);
    var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (old && !reduce && next.animate) {
      if (kind === "magic") magicMove(old, next, sc);
      else if (kind === "push") {
        old.animate([{ transform: old.style.transform }, { transform: "translateX(" + (-dir * W * sc) + "px) " + old.style.transform }], { duration: 420, easing: "ease-in-out" });
        next.animate([{ transform: "translateX(" + (dir * W * sc) + "px) " + next.style.transform }, { transform: next.style.transform }], { duration: 420, easing: "ease-in-out" })
          .finished.then(function () { old.remove(); });
      } else {
        next.animate([{ opacity: 0 }, { opacity: 1 }], { duration: kind === "fade" ? 320 : 160, easing: "ease-out" }).finished.then(function () { old.remove(); });
      }
    } else if (old) old.remove();
    playBuilds(pres.steps.shift() || []);
    var presented = presentedSlides(), at = presented.indexOf(s), following = presented[at + 1];
    pres.count.textContent = at + 1 + " / " + presented.length;
    pres.pcount.textContent = T.pSlide + " " + pres.count.textContent;
    showNotesText();
    if (pres.presenter) {
      pres.nextTitle.textContent = T.next + (following ? " · " + titleOf(following) : "");
      pres.next.replaceChildren(following ? canvasFor(following, (pres.next.clientWidth || 240) / W, false) : h("div", { "class": "sl-pend", text: T.end }));
    }
    sendView();
  }

  /** Magic move: what the two slides share (the same data-key, or the same text, image or chart)
   *  travels from where it was to where it is; the rest fades out and in. */
  function magicKey(el) {
    var k = el.getAttribute("data-key");
    if (k) return "k:" + k;
    if (el.id && el.tagName !== "SECTION") return "id:" + el.id; // the same id on both slides: the same element
    var tag = el.tagName.toLowerCase();
    if (tag === "img") return "img:" + (el.getAttribute("data-src-path") || el.getAttribute("src"));
    if (tag === "svg") return "svg:" + (el.getAttribute("aria-label") || "");
    var t = el.textContent.replace(/\s+/g, " ").trim();
    return t ? tag + ":" + t.slice(0, 300) : el.getAttribute("data-shape") ? "shape:" + el.getAttribute("style") : null;
  }
  function magicCands(sec) {
    return Array.prototype.filter.call(sec.querySelectorAll("[data-key],[id]:not(section),h1,h2,h3,h4,p,li,img,svg,table,section > div"), function (el) {
      return !el.closest("aside") && !el.hasAttribute("data-deco");
    });
  }
  function magicMove(oldCv, nextCv, sc) {
    var a = oldCv.firstChild, b = nextCv.firstChild, ca = magicCands(a), used = [], pairs = [];
    magicCands(b).forEach(function (eb) {
      if (pairs.some(function (p) { return p[1].contains(eb); })) return;
      var k = magicKey(eb);
      if (!k) return;
      var ea = ca.find(function (x) { return used.indexOf(x) < 0 && magicKey(x) === k && !pairs.some(function (p) { return p[0].contains(x) || x.contains(p[0]); }); });
      if (ea) { used.push(ea); pairs.push([ea, eb]); }
    });
    var D = 700, E = "cubic-bezier(.45,0,.2,1)";
    var oldBg = getComputedStyle(a).backgroundColor, newBg = getComputedStyle(b).backgroundColor;
    if (oldBg !== newBg) b.animate([{ backgroundColor: oldBg }, { backgroundColor: newBg }], { duration: D, easing: E });
    pairs.forEach(function (p) {
      var ra = p[0].getBoundingClientRect(), rb = p[1].getBoundingClientRect();
      if (!rb.width || !rb.height) return;
      var tx = (ra.left - rb.left) / sc, ty = (ra.top - rb.top) / sc, sx = ra.width / rb.width, sy = ra.height / rb.height;
      if (p[1].textContent.trim() && p[1].tagName !== "svg") sx = sy = Math.min(sx, sy) || 1; // text keeps its shape
      var base = getComputedStyle(p[1]).transform, keepT = base && base !== "none";
      var from = "translate(" + tx + "px," + ty + "px)" + (keepT ? " " + base : " scale(" + sx + "," + sy + ")");
      p[1].animate([{ transform: from, transformOrigin: "0 0" }, { transform: keepT ? base : "none", transformOrigin: "0 0" }], { duration: D, easing: E });
      var c1 = getComputedStyle(p[0]).color, c2 = getComputedStyle(p[1]).color;
      if (c1 !== c2) p[1].animate([{ color: c1 }, { color: c2 }], { duration: D, easing: E });
      p[0].style.visibility = "hidden";
    });
    itemsOf(b).forEach(function (el) {
      if (pairs.some(function (p) { return p[1] === el || el.contains(p[1]) || p[1].contains(el); })) return;
      el.animate([{ opacity: 0 }, { opacity: 0, offset: 0.3 }, { opacity: 1 }], { duration: D, easing: "ease-out" });
    });
    // The old slide on top, without its background, fading out what didn't travel.
    a.style.background = "transparent";
    oldCv.parentNode.appendChild(oldCv);
    oldCv.animate([{ opacity: 1 }, { opacity: 0 }], { duration: D * 0.6, easing: "ease-out", fill: "forwards" }).finished.then(function () { oldCv.remove(); });
  }

  /** A slide's builds: each element's way in (data-build-in) and, later, its way out (data-build-out), with when and how
   *  long (slides-logic.js parseBuild). data-build-order="n" sets the order (lower first; ties keep the page order, ins
   *  before outs). Elements that build in start hidden. */
  var BUILD = {
    fade: { opacity: 0 }, rise: { opacity: 0, transform: "translateY(40px)" }, drop: { opacity: 0, transform: "translateY(-40px)" },
    pop: { opacity: 0, transform: "scale(.85)" }, zoom: { opacity: 0, transform: "scale(.4)" }, move: { transform: "translateX(-240px)" }, // Move: seen all the way
    left: { opacity: 0, transform: "translateX(-80px)" }, right: { opacity: 0, transform: "translateX(80px)" },
    wipe: { clipPath: "inset(0 100% 0 0)" }
  };
  function usualSeconds(out) { return out ? 0.3 : 0.36; }
  function buildOf(el, out) {
    var build = LOGIC.parseBuild(el.getAttribute(out ? "data-build-out" : "data-build-in"));
    if (!BUILD.hasOwnProperty(build.effect)) build.effect = "fade";
    return build;
  }
  /** Which of the ordered builds play together, and when (slides-logic.js buildGroups). */
  function groupsOf(list) { return LOGIC.buildGroups(timingsOf(list)); }
  function timingsOf(list) {
    return list.map(function (st) { var b = buildOf(st.el, st.out); return { start: b.start, delay: b.delay, duration: b.duration == null ? usualSeconds(st.out) : b.duration }; });
  }
  /** The builds under root in the order they play: [{el, out}]. Reads only (the editor lists a live slide's). */
  function buildOrder(root) {
    var list = [], k = 0;
    Array.prototype.forEach.call(root.querySelectorAll("[data-build-in],[data-build-out]"), function (n) {
      var o = parseFloat(n.getAttribute("data-build-order"));
      if (n.hasAttribute("data-build-in")) list.push({ el: n, out: false, o: isNaN(o) ? 1e6 : o, k: k++ });
      if (n.hasAttribute("data-build-out")) list.push({ el: n, out: true, o: isNaN(o) ? 2e6 : o + 0.5, k: k++ });
    });
    return list.sort(function (a, b) { return a.o - b.o || a.k - b.k; });
  }
  function buildSteps(cv) {
    var list = buildOrder(cv);
    list.forEach(function (st) { if (!st.out) st.el.setAttribute("data-build-hidden", ""); });
    return groupsOf(list).map(function (group) { return group.map(function (part) { return { el: list[part.index].el, out: list[part.index].out, at: part.at }; }); });
  }
  function playBuilds(group) {
    var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    group.forEach(function (st) { if (st.at && !reduce) setTimeout(build, st.at * 1000, st); else build(st); });
  }
  // The Animate tab's Play: the slide's builds on a copy laid over it, click after click; the deck stays as it is.
  var preview = null;
  function stopPreview() {
    if (!preview) return;
    preview.timers.forEach(clearTimeout); preview.copy.remove(); preview = null;
  }
  function groupSeconds(group, timings) { return Math.max.apply(null, [0].concat(group.map(function (part) { return part.at + timings[part.index].duration; }))); }
  function playPreview() {
    stopPreview();
    var copy = canvasFor(slides[cur], SC, false), timings = timingsOf(buildOrder(copy)), lengths = groupsOf(buildOrder(copy)).map(function (group) { return groupSeconds(group, timings); }), from = 0;
    copy.classList.add("sl-preview"); copy.setAttribute("aria-hidden", "true"); copy.inert = true;
    preview = { copy: copy, timers: [] };
    var groups = buildSteps(copy);
    clip.appendChild(copy);
    groups.forEach(function (group, k) {
      preview.timers.push(setTimeout(playBuilds, from * 1000, group));
      from += lengths[k] + 0.5; // a breath between two clicks
    });
    preview.timers.push(setTimeout(stopPreview, from * 1000));
  }
  function build(st) {
    var n = st.el, reduce = !n.animate || matchMedia("(prefers-reduced-motion: reduce)").matches;
    var how = buildOf(n, st.out), effect = BUILD[how.effect], placed = getComputedStyle(n), turn = placed.transform === "none" ? "" : " " + placed.transform;
    var off = Object.assign({}, effect), on = { opacity: placed.opacity, transform: turn || "none" };
    if (effect.transform) off.transform += turn; // moved on the slide's own axes, its turn kept
    if (effect.clipPath) on.clipPath = "inset(0 0 0 0)";
    var timing = { duration: (how.duration == null ? usualSeconds(st.out) : how.duration) * 1000, easing: how.easing || (st.out ? "ease-in" : "cubic-bezier(.2,.8,.2,1)") };
    if (!st.out) {
      n.removeAttribute("data-build-hidden");
      if (!reduce) n.animate([off, on], timing);
      return;
    }
    if (reduce) { n.setAttribute("data-build-hidden", ""); return; }
    n.animate([on, off], timing).finished.then(function () { n.setAttribute("data-build-hidden", ""); });
  }
  /** The slides this slide show goes through, which its counter and the 1–9 keys count: not the skipped
   *  ones, but the one on screen even when it is skipped (the show was started on it). */
  function presentedSlides() {
    return slides.filter(function (s, i) { return !isHidden(s) || i === pres.i; });
  }
  function visible(i, d) {
    for (var j = i; j >= 0 && j < slides.length; j += d) if (!isHidden(slides[j])) return j;
    return i;
  }
  function step(d) {
    if (!pres) return;
    if (pres.blank === "end") { if (d < 0) coverShow(null); else endPresent(); return; }
    if (d > 0 && pres.steps.length) return playBuilds(pres.steps.shift());
    var j = pres.i + d;
    while (j >= 0 && j < slides.length && isHidden(slides[j])) j += d; // hidden: skipped when presenting
    if (j >= slides.length) coverShow("end");
    else if (j >= 0) { pres.i = j; paint(d); }
  }
  /** Tab goes round the show's own controls (the open grid's): past the last one is the editor behind it, or the app. */
  function tabInShow(back) {
    var stops = Array.prototype.filter.call((pres.grid || pres.el).querySelectorAll("button:not(:disabled), textarea, a[href]"), function (el) {
      return el.getClientRects().length > 0 && !el.closest("[inert], [data-build-hidden]");
    });
    var at = stops.indexOf(document.activeElement);
    if (stops.length) stops[at < 0 ? (back ? stops.length - 1 : 0) : (at + (back ? stops.length - 1 : 1)) % stops.length].focus();
  }
  function presKey(e) {
    var k = e.key, field = e.target.closest("textarea");
    if (k === "Tab" && !e.ctrlKey && !e.altKey && !e.metaKey) { e.preventDefault(); tabInShow(e.shiftKey); return; }
    if (field && k !== "Escape") return; // the notes being typed
    if (e.ctrlKey || e.metaKey || e.altKey || /^(Shift|Control|Alt|Meta|Tab)$/.test(k)) return;
    if ((k === "Enter" && e.target.closest("button, a[href]")) || (k === " " && e.target.closest("button"))) return; // its own press
    e.preventDefault(); e.stopPropagation();
    if (field) { pres.el.focus(); return; }
    var on = ["ArrowRight", "ArrowDown", "PageDown", " ", "Enter"].indexOf(k) >= 0 && !(k === " " && e.shiftKey), back = ["ArrowLeft", "ArrowUp", "PageUp", "Backspace"].indexOf(k) >= 0 || (k === " " && e.shiftKey);
    if (pres.grid) {
      var cells = Array.prototype.slice.call(pres.grid.children), at = cells.indexOf(document.activeElement) + (on ? 1 : back ? -1 : 0);
      if (/^(Escape|g)$/i.test(k)) toggleShowGrid(); else if (cells[at]) cells[at].focus();
      return;
    }
    if (pres.blank && pres.blank !== "end") { coverShow(null); return; } // any key brings the slide back, and does nothing else
    if (/^b$/i.test(k)) coverShow("black");
    else if (/^w$/i.test(k)) coverShow("white");
    else if (/^g$/i.test(k)) toggleShowGrid();
    else if (on) step(1);
    else if (back) step(-1);
    else if (k === "Home") jumpTo(visible(0, 1));
    else if (k === "End") jumpTo(visible(slides.length - 1, -1));
    else if (/^[1-9]$/.test(k)) { var presented = presentedSlides(); jumpTo(slides.indexOf(presented[Math.min(presented.length, +k) - 1])); }
    else if (/^p$/i.test(k)) setPresenter(!pres.presenter);
    else if (/^f$/i.test(k)) setFull(!pres.full);
    else if (k === "Escape") endPresent();
  }
  function endPresent() {
    if (!pres) return;
    var i = pres.i;
    clearInterval(pres.tick);
    if (window.hermes && window.hermes.present) window.hermes.present(false).catch(function () {});
    if (document.fullscreenElement) document.exitFullscreen().catch(function () {});
    pres.el.remove(); pres = null;
    show(i);
  }
  if (window.hermes && window.hermes.on) window.hermes.on("present-exit", function () { if (pres) endPresent(); });
  window.addEventListener("resize", function () { fit(); if (pres) fitShow(); });

  // The host's comment pick on the slide's blank (none of its parts under the click): a comment on the slide with
  // its pin on the point clicked, at the same share of the slide after a resize or a zoom. The bridge's own pick
  // would take the whole slide and pin it beside its edge, out of the slide.
  var commentPicking = false;
  if (window.hermes && window.hermes.on) window.hermes.on("comment-mode", function (d) { commentPicking = !!(d && d.on); });
  window.addEventListener("click", function (e) {
    if (commentPicking && window.hermes.comment && thumbPick(e)) return;
    var cv = clip.firstChild, sec = curSec();
    if (!commentPicking || !cv || !sec || (e.target !== cv && e.target !== sec) || !window.hermes.comment) return;
    e.preventDefault(); e.stopImmediatePropagation();
    commentPicking = false;
    var r = cv.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
    // the slide's canvas is made again when it is shown again: the point is on whichever holds the slide (none
    // while another slide is shown: its pin is away until this one is back)
    window.hermes.comment({ selector: selectorOf(sec), text: (sec.innerText || sec.textContent).replace(/\s+/g, " ").trim().slice(0, 200),
      label: cv.getAttribute("data-comment-label") },
      { el: cv, box: function () {
        var c = sec.isConnected && sec.parentElement;
        if (!c) return null;
        var q = c.getBoundingClientRect();
        return { x: q.left + q.width * fx, y: q.top + q.height * fy, w: 0, h: 0, point: true, el: c };
      } });
  }, true);

  /** What a comment's selector names, on whichever slide it is: {slide, el}; null when none has it (any more). */
  function commentedPart(selector) {
    for (var i = 0; i < slides.length; i++) {
      var s = slides[i], el = "#" + s.sec.id === selector ? s.sec : null;
      if (!el) try { el = s.sec.querySelector(selector); } catch (e) { return null; }
      if (el) return { slide: s, el: el };
    }
    return null;
  }
  /** A comment's Show: its slide opened (out of all slides too), a zoomed one scrolled to the part. */
  function showCommented(part) {
    if (pres) return null;
    closeGrid();
    if (slides[cur] !== part.slide) show(slides.indexOf(part.slide));
    var r = part.el.getBoundingClientRect(), w = stageWrap.getBoundingClientRect();
    stageWrap.scrollBy(r.left + r.width / 2 - w.left - w.width / 2, r.top + r.height / 2 - w.top - w.height / 2);
    return part.el;
  }
  // A slide, or an element of one, with an open thread: its numbered mark by the slide's thumbnail, and by the slide or
  // the element itself while that slide is shown.
  if (window.hermes && window.hermes.locate && !C.thumb) window.hermes.locate(function (sel) {
    var part = commentedPart(sel), s = part && part.slide;
    if (!s) return null;
    var rect = function (n) { if (!n || !n.isConnected || !n.getClientRects().length) return null; var q = n.getBoundingClientRect(); return { x: q.left, y: q.top, w: q.width, h: q.height, el: n }; };
    // A thumbnail's mark lies past its top right, in the rail's margin: none while that place is out of the list's
    // sight (a thumbnail cut by its edge: its mark would lie over what is there).
    return [{ el: rail, box: function () {
      var t = rect(shownThumb(s));
      if (!t) return null;
      var q = t.el.closest("#sl-rail, #sl-grid").getBoundingClientRect();
      return t.y - 9 >= q.top && t.y + 9 <= q.bottom ? t : null;
    } },
      { el: clip, box: function () { return !gridEl && clip.contains(s.sec) ? rect(part.el === s.sec ? s.sec.parentElement : part.el) : null; },
        show: function () { return showCommented(part); } }];
  });
  /** A slide's thumbnail on screen now: the grid's while all slides are shown (the rail is away then). */
  function shownThumb(s) { return (gridEl || rail).querySelectorAll(".sl-thumb")[slides.indexOf(s)]; }
  // A thumbnail picked: a comment on its whole slide (the slide's own target and title, as its blank's), its pin by
  // the thumbnail.
  function thumbPick(e) {
    var b = e.target.closest && e.target.closest(".sl-thumb[data-i]"), s = b && slides[+b.getAttribute("data-i")];
    if (!s) return false;
    e.preventDefault(); e.stopImmediatePropagation();
    commentPicking = false;
    var i = slides.indexOf(s);
    window.hermes.comment({ selector: selectorOf(s.sec), text: (s.sec.innerText || s.sec.textContent).replace(/\s+/g, " ").trim().slice(0, 200),
      label: T.pSlide + " " + (i + 1) }, { el: b, box: function () {
        var t = shownThumb(s);
        if (!t) return null;
        var q = t.getBoundingClientRect(); return { x: q.left, y: q.top, w: q.width, h: q.height, el: t };
      } });
    return true;
  }
  /** The keys that act on the slide with the focus in the rail or the grid (and on those picked with it). */
  function slideKey(e, mod) {
    var k = e.key;
    if (!mod && (k === "Delete" || k === "Backspace")) delSlide(cur);
    else if (mod && !e.shiftKey && !e.altKey && /^d$/i.test(k)) dupSlide(cur);
    else if (mod && !e.altKey && k === "ArrowUp") stepSlides(cur, e.shiftKey ? "first" : "prev");
    else if (mod && !e.altKey && k === "ArrowDown") stepSlides(cur, e.shiftKey ? "last" : "next");
    else return false;
    return true;
  }
  /** Zoom, for a deck that is only looked at too. */
  function zoomKey(e, mod) {
    var k = e.key;
    if (mod && !e.altKey && (k === "+" || k === "=")) stepZoom(1.25);
    else if (mod && !e.altKey && k === "-") stepZoom(0.8);
    else if (mod && !e.altKey && k === "0") setZoom(0);
    else if (!mod && !e.altKey && e.shiftKey && (e.code === "Digit0" || k === "0")) setZoom(1);
    else return false;
    return true;
  }
  /** Pressed with AltGr: it types a character (Đ is AltGr+D on a Hungarian keyboard), or nothing.
   *  Not [ and ], which such a keyboard has only there: they are the layer keys (slides-logic.js layerKey). */
  function withAltGr(e) { return e.getModifierState("AltGraph") && !/^[[\]]$/.test(e.key); }
  /** The keys that insert, or act on the selected elements; letters by their place on the keyboard where Ctrl+Alt or Alt
   *  would type another character. */
  function editKey(e, mod) {
    var k = e.key, letter = /^Key[A-Z]$/.test(e.code) ? e.code.slice(3) : k.toUpperCase(), shift = e.shiftKey, alt = e.altKey;
    var plainMod = mod && !shift && !alt, modShift = mod && shift && !alt, modAlt = mod && alt && !shift, one = !mod && !alt;
    var aligned = !mod && alt && !shift && ARRANGE.filter(function (a) { return a[3] === letter; })[0];
    if (mod && !alt && /^z$/i.test(k)) { if (shift) redo(); else undo(); }
    else if (plainMod && /^y$/i.test(k)) redo();
    else if (gridEl || !slides.length) return false;
    else if (plainMod && /^a$/i.test(k)) select(itemsOf(curSec()));
    else if (plainMod && /^m$/i.test(k)) layoutMenu(addBtn);
    else if (plainMod && k === "'") askPop();
    else if (plainMod && (k === "\\" || e.code === "Backslash")) { setProps(!propsShown()); }
    else if (modAlt && letter === "L" && linkItem(cur)) linkSlide(cur);
    else if (one && !shift && letter === "T") setPlacing(!placing);
    else if (one && letter === "R") insertShape(shift ? "rounded" : "rect");
    else if (one && !shift && letter === "O") insertShape("ellipse");
    else if (one && !shift && letter === "D") insertShape("diamond");
    else if (one && letter === "L") insertShape(shift ? "connector" : "line");
    else if (!sel.length) return false;
    else if (textKey(e, mod)) return true;
    else if (plainMod && /^d$/i.test(k)) duplicate();
    else if (one && !shift && letter === "K") scaleSel();
    else if (plainMod && /^k$/i.test(k)) { if (selKind() === "text" && changeable(sel).length) linkPop(tools); }
    else if (plainMod && /^[biu]$/i.test(k) && changeable(sel).length) markOf({ b: "bold", i: "italic", u: "underline" }[k.toLowerCase()]).flip();
    else if (modShift && /^x$/i.test(k) && changeable(sel).length) markOf("strikeThrough").flip();
    else if (plainMod && /^g$/i.test(k)) groupSel();
    else if (modShift && /^g$/i.test(k)) ungroupSel();
    else if (modShift && /^l$/i.test(k)) toggleLock(sel);
    else if (modShift && /^r$/i.test(k) && clipboard && clipboard.html) pasteOver();
    else if (modAlt && letter === "C") copyLook();
    else if (modAlt && letter === "V") pasteLook();
    else if (mod && !alt && k === "ArrowUp") restack(shift ? "last" : "next");
    else if (mod && !alt && k === "ArrowDown") restack(shift ? "first" : "prev");
    else if (LOGIC.layerKey(e)) restack(LOGIC.layerKey(e));
    else if (aligned) arrange(aligned[0]);
    else if (k === "Delete" || k === "Backspace") removeSel();
    else if (k === "Escape") select([]);
    else if (k === "Enter" && sel.length === 1) startEdit(textIn(sel[0]), null, true);
    else if (one && /^Arrow/.test(k)) nudge(k, shift ? 10 : 1);
    else return false;
    return true;
  }
  document.addEventListener("keydown", function (e) {
    if (pres || withAltGr(e)) return;
    var k = e.key, mod = e.ctrlKey || e.metaKey;
    if (mod && (k === "s" || k === "S")) { e.preventDefault(); save(); return; }
    if (mod && !e.altKey && !e.shiftKey && /^[fh]$/i.test(k)) { e.preventDefault(); stopEdit(); findWithDrafts(/h/i.test(k)); return; }
    if (editing && mod && !e.altKey && /^(k|x)$/i.test(k) && e.shiftKey === /x/i.test(k) && editing.contains(e.target)) {
      e.preventDefault();
      if (/x/i.test(k)) markOf("strikeThrough").flip(); else linkPop(tools);
      return;
    }
    if (k === "Escape" && !editing && propsEl.contains(e.target)) { closeCard(); return; }
    if (k === "Escape" && e.target === notesTa) { notesTa.blur(); return; }
    if (editing || /input|textarea|select/i.test(e.target.tagName)) return;
    if (mod && !e.altKey && k === "Enter") { e.preventDefault(); present("full", e.shiftKey); return; }
    if (mod && e.altKey && e.code === "KeyM" && window.hermes && window.hermes.pick) { e.preventDefault(); window.hermes.pick(); return; }
    if (k === "Escape" && placing) { setPlacing(false); return; }
    if (k === "Enter" && placing && !mod) { e.preventDefault(); setPlacing(false); insertText(""); return; } // no pointer: in the middle
    if (zoomKey(e, mod) || (editable && ((onSlides() && slideKey(e, mod)) || editKey(e, mod)))) { e.preventDefault(); return; }
    if (mod || e.altKey) return;
    if (k === "Escape") { if (gridEl) closeGrid(); else if (propsShown()) closeCard(); return; }
    if (/^(Home|End)$/.test(k) && onSlides()) { e.preventDefault(); show(k === "Home" ? 0 : slides.length - 1); return; }
    if (/^[1-9]$/.test(k)) { show(Math.min(slides.length, +k) - 1); return; }
    if (k === "ArrowRight" || k === "ArrowDown" || k === "PageDown") { e.preventDefault(); show(cur + 1); }
    if (k === "ArrowLeft" || k === "ArrowUp" || k === "PageUp") { e.preventDefault(); show(cur - 1); }
  });
  // The host's Edit > Undo / Redo arrives as its key press (not a person's: untrusted) on whatever has the focus: a panel
  // field, the notes, a menu. Caught first, so no field's own key handling keeps it: the deck's undo, wherever the focus is.
  // A person's press in a control goes the same way, but for a field with typing of its own to take back.
  if (editable) document.addEventListener("keydown", function (e) {
    if (pres || !editable || !(e.ctrlKey || e.metaKey) || e.altKey || !/^[zy]$/i.test(e.key)) return;
    if (e.isTrusted && (!e.target.matches("input, textarea, select") || (/^(text|search|textarea)$/.test(e.target.type) && e.target.value !== e.target.defaultValue))) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.shiftKey || /y/i.test(e.key)) redo(); else undo();
  }, true);
  // Ctrl+wheel zooms at the pointer; Space held pans a zoomed slide by a drag (on a button it stays the button's press).
  stageWrap.addEventListener("wheel", function (e) {
    if (!(e.ctrlKey || e.metaKey) || C.thumb) return;
    e.preventDefault();
    var o = stage.getBoundingClientRect(), px0 = (e.clientX - o.left) / SC, py0 = (e.clientY - o.top) / SC;
    stepZoom(LOGIC.wheelZoom(e.deltaY, e.deltaMode === 1));
    var n = stage.getBoundingClientRect();
    stageWrap.scrollLeft += n.left + px0 * SC - e.clientX; stageWrap.scrollTop += n.top + py0 * SC - e.clientY;
  }, { passive: false });
  var spaceHeld = false;
  function holdSpace(on) { spaceHeld = on; stageWrap.classList.toggle("is-pan", on); }
  document.addEventListener("keydown", function (e) {
    if (e.key !== " " || pres || editing || e.target.closest("button, input, textarea, select")) return;
    e.preventDefault(); holdSpace(true);
  });
  document.addEventListener("keyup", function (e) { if (e.key === " ") holdSpace(false); });
  window.addEventListener("blur", function () { holdSpace(false); });
  stageWrap.addEventListener("pointerdown", function (e) {
    if (!spaceHeld || e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    var x0 = e.clientX, y0 = e.clientY, left = stageWrap.scrollLeft, top = stageWrap.scrollTop;
    kit.holdPress(stageWrap, e, function (ev) { stageWrap.scrollLeft = left - (ev.clientX - x0); stageWrap.scrollTop = top - (ev.clientY - y0); }, function () {});
  }, true);
  // What the deck handles, for the host's Edit menu and its keyboard shortcuts list.
  if (window.hermes && window.hermes.chrome && !C.thumb) {
    var keyGroups = (editable ? [
      [T.kGroupEdit, [["Ctrl+Z", T.undo], ["Ctrl+Shift+Z / Ctrl+Y", T.redo], ["Ctrl+S", T.save], ["Ctrl+A", T.kSelectAll], ["Ctrl+D", T.dup], ["Delete", T.del], ["Enter", T.kEditText],
        ["Ctrl+H", T.findReplace], ["Ctrl+Shift+R", T.pasteOver], ["Ctrl+Alt+C / V", T.copyLook + " / " + T.pasteLook], ["Ctrl+Alt+L", T.linkSlide], ["Ctrl+\\", T.props], ["Ctrl+'", CARD_WORDS.ask]]],
      [T.insert, [["Ctrl+M", T.addSlide], ["T", T.text], ["R", T.rect], ["Shift+R", T.rounded], ["O", T.ellipse], ["D", T.diamond], ["L", T.line], ["Shift+L", T.connector]]],
      [T.arrange, [["← ↑ → ↓", T.kNudge], ["K", CARD_WORDS.scale], ["Ctrl+G / Ctrl+Shift+G", T.group + " / " + T.ungroup], ["Ctrl+Shift+L", T.lock],
        ["Ctrl+Shift+↑ / ]", T.front], ["Ctrl+Shift+↓ / [", T.back], ["Ctrl+↑ / Ctrl+]", T.forward], ["Ctrl+↓ / Ctrl+[", T.backward]]
        .concat(ARRANGE.filter(function (a) { return a[3]; }).map(function (a) { return ["Alt+" + a[3], a[1]]; }))],
      [T.text, [["Ctrl+B / I / U", CARD_WORDS.bold + " / " + CARD_WORDS.italic + " / " + CARD_WORDS.underline], ["Ctrl+Shift+X", T.strike], ["Ctrl+K", CARD_WORDS.link], ["Ctrl+Shift+. / ,", T.kSize], ["Ctrl+Shift+E / J", T.kAlign], ["Ctrl+Shift+7 / 8", T.kLists]]]] : [])
      .concat([[T.view, [["Ctrl+F", T.find], ["PgUp / PgDn", T.kSlides], ["1 – 9", T.kGoTo], ["Ctrl+= / Ctrl+-", T.zoomIn + " / " + T.zoomOut], ["Ctrl+0 / Shift+0", T.fitSlide + " / " + T.actualSize],
        ["Ctrl+wheel", T.kWheel], ["Space", T.kPan], ["C / Ctrl+Alt+M", T.comment]]],
        [T.present, [["Ctrl+Enter", T.fullScreen], ["Ctrl+Shift+Enter", T.fromStart], ["G", T.gridView], ["P", T.kPresenter], ["F", T.fullScreen], ["B / W", T.black + " / " + T.white], ["Home / End", T.kHome]]]]);
    window.hermes.chrome({ edit: editable ? ["undo", "redo", "find"] : ["find"], shortcuts: keyGroups.reduce(function (all, group) {
      return all.concat(group[1].map(function (x) { return { keys: x[0], label: x[1], group: group[0] }; }));
    }, []) }).catch(function () {});
  }

  // ------------------------------------------------------------------ export: measuring
  /** Render one slide off-screen at full size, for export. */
  function offscreen(s) {
    var holder = h("div", { style: "position:fixed;left:-30000px;top:0;width:" + W + "px;height:" + H + "px;overflow:hidden" });
    var cv = canvasFor(s, 1, false);
    holder.appendChild(cv);
    document.body.appendChild(holder);
    return { sec: cv.firstChild, done: function () { holder.remove(); } };
  }

  function rgba(c) {
    var cm = (c || "").match(/color\(srgb\s+([^)]+)\)/);
    if (cm) {
      var q = cm[1].split(/[\s\/]+/).filter(Boolean).map(Number);
      c = "rgba(" + q.slice(0, 3).map(function (x) { return Math.round(x * 255); }).join(",") + "," + (q.length > 3 ? q[3] : 1) + ")";
    }
    var m = (c || "").match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    var p = m[1].split(/[\s,\/]+/).filter(Boolean).map(Number);
    var a = p.length > 3 ? p[3] : 1;
    if (a === 0) return null;
    var hex = p.slice(0, 3).map(function (v) { return ("0" + Math.round(v).toString(16)).slice(-2); }).join("").toUpperCase();
    return { hex: hex, transparency: Math.round((1 - a) * 100) };
  }
  function firstColor(bgImage) {
    var m = (bgImage || "").match(/rgba?\([^)]+\)|#[0-9a-f]{3,8}/i);
    if (!m) return null;
    var probe = h("div", { style: "color:" + m[0] });
    document.body.appendChild(probe);
    var c = getComputedStyle(probe).color; probe.remove();
    return rgba(c);
  }

  function svgToPng(svgEl, w, h2) {
    return new Promise(function (resolve) {
      var xml = new XMLSerializer().serializeToString(svgEl);
      if (!/xmlns=/.test(xml)) xml = xml.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
      var img = new Image();
      img.onload = function () {
        var c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(w * 2)); c.height = Math.max(1, Math.round(h2 * 2));
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        try { resolve(c.toDataURL("image/png")); } catch (e) { resolve(null); }
      };
      img.onerror = function () { resolve(null); };
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(xml);
    });
  }

  var IN = 1 / 144; // px -> inches (1920 px = 13.333 in)
  function box(el, origin) {
    var r = el.getBoundingClientRect();
    return { x: (r.left - origin.left) * IN, y: (r.top - origin.top) * IN, w: r.width * IN, h: r.height * IN, px: r };
  }
  var basicFonts = false; // a PowerPoint export with the faces every computer has
  function family(cs) {
    var stack = cs.fontFamily;
    if (!basicFonts) return (stack.split(",")[0] || "Arial").replace(/["']/g, "").trim();
    return /mono|courier|consolas/i.test(stack) ? "Courier New" : /(^|[\s,])serif|georgia|times|garamond/i.test(stack.replace(/sans[- ]serif/gi, "")) ? "Georgia" : "Arial";
  }
  function alignOf(cs) { return { center: "center", right: "right", end: "right", justify: "justify" }[cs.textAlign] || "left"; }
  /** Where a link of the deck leads in the file: a page, or a slide by its number (every slide is in the file). */
  function hyperlinkOf(href) {
    if (kit.addressKind(href) !== "#") return kit.safeLink(href) ? { url: href } : undefined;
    var at = slideNamed(href.trim().slice(1).replace(/^slide-/, ""));
    return at < 0 ? undefined : { slide: at + 1 };
  }

  /** The words of an element as PPTX runs; the lists inside a list's item are left to listRuns. */
  function runsOf(el) {
    var runs = [];
    function lineOf(cs, line) { return line + (cs.textDecorationLine === "none" ? "" : " " + cs.textDecorationLine); } // drawn through what is in it too
    (function walk(n, link, line, mark) {
      n.childNodes.forEach(function (c) {
        if (c.nodeType === 3) {
          var t = c.textContent.replace(/\s+/g, " ");
          if (!t) return;
          var cs = getComputedStyle(c.parentElement), col = rgba(cs.color);
          if (cs.textTransform === "uppercase") t = t.toUpperCase();
          runs.push({ text: t, options: { bold: +cs.fontWeight >= 600, italic: cs.fontStyle === "italic",
            underline: /underline/.test(line) ? { style: "sng" } : undefined, strike: /line-through/.test(line) ? "sngStrike" : undefined, highlight: mark || undefined,
            color: col ? col.hex : undefined, fontFace: family(cs), fontSize: parseFloat(cs.fontSize) / 2, charSpacing: parseFloat(cs.letterSpacing) / 2 || undefined,
            hyperlink: link ? hyperlinkOf(link) : undefined } });
        } else if (c.nodeType === 1 && c.tagName === "BR") runs.push({ text: "", options: { breakLine: true } });
        else if (c.nodeType === 1 && getComputedStyle(c).display !== "none" && !(el.tagName === "LI" && /^[UO]L$/.test(c.tagName))) {
          var own = getComputedStyle(c), lit = own.display === "inline" && rgba(own.backgroundColor);
          walk(c, c.tagName === "A" ? c.getAttribute("href") : link, lineOf(own, line), lit ? lit.hex : mark);
        }
      });
    })(el, null, lineOf(getComputedStyle(el), ""), null);
    if (runs.length) { runs[0].text = runs[0].text.replace(/^\s+/, ""); var l = runs[runs.length - 1]; l.text = l.text.replace(/\s+$/, ""); }
    return runs.filter(function (r) { return r.text || r.options.breakLine; });
  }
  /** A list's paragraphs, those of the lists inside it one level deeper. */
  function listRuns(list, level) {
    var paragraphs = [];
    each(list.children, function (item) {
      var runs = runsOf(item);
      if (runs.length) {
        var bullet = getComputedStyle(item).listStyleType === "none" ? undefined : list.tagName === "OL" ? { type: "number" } : true;
        runs.forEach(function (run) { Object.assign(run.options, { bullet: bullet, indentLevel: level || undefined }); });
        runs[runs.length - 1].options.breakLine = true;
        paragraphs = paragraphs.concat(runs);
      }
      each(item.children, function (inner) { if (/^[UO]L$/.test(inner.tagName)) paragraphs = paragraphs.concat(listRuns(inner, level + 1)); });
    });
    return paragraphs;
  }

  /** A table's cells as PPTX rows with their spans, and the widths of its columns (in a merged table no single row has them all). */
  function tableToPptx(table) {
    var taken = [], edges = [];
    var origin = table.getBoundingClientRect();
    var rows = each(table.rows, function (tr, r) {
      var c = 0;
      taken[r] = taken[r] || [];
      return each(tr.cells, function (td) {
        while (taken[r][c]) c++;
        for (var down = 0; down < td.rowSpan; down++) for (var across = 0; across < td.colSpan; across++) (taken[r + down] = taken[r + down] || [])[c + across] = true;
        var place = td.getBoundingClientRect(), cs = getComputedStyle(td), color = rgba(cs.color), fill = rgba(cs.backgroundColor) || rgba(getComputedStyle(tr).backgroundColor);
        edges[c] = place.left - origin.left; edges[c + td.colSpan] = place.right - origin.left;
        c += td.colSpan;
        return { text: runsOf(td), options: { bold: +cs.fontWeight >= 600, color: color ? color.hex : undefined,
          colspan: td.colSpan > 1 ? td.colSpan : undefined, rowspan: td.rowSpan > 1 ? td.rowSpan : undefined,
          fill: fill ? { color: fill.hex, transparency: fill.transparency } : undefined, fontFace: family(cs), fontSize: parseFloat(cs.fontSize) / 2,
          align: alignOf(cs), valign: { middle: "middle", bottom: "bottom" }[cs.verticalAlign] || "top",
          margin: ["Top", "Right", "Bottom", "Left"].map(function (side) { return parseFloat(cs["padding" + side]) * IN; }),
          border: ["Top", "Right", "Bottom", "Left"].map(function (side) {
            var width = parseFloat(cs["border" + side + "Width"]) || 0, ink = rgba(cs["border" + side + "Color"]);
            return width && ink && cs["border" + side + "Style"] !== "none" ? { type: "solid", pt: width / 2, color: ink.hex } : { type: "none" };
          }) } };
      });
    });
    var widths = [], before = 0;
    for (var i = 1; i < edges.length; i++) {
      var edge = edges[i] == null ? before : edges[i]; // a column no cell ends in: its merged neighbour has the width
      widths.push((edge - before) * IN); before = edge;
    }
    return { rows: rows, colW: widths, rowH: each(table.rows, function (tr) { return tr.getBoundingClientRect().height * IN; }) };
  }

  /** A picture as it is seen: cropped or fitted to its box, its corners cut, in a format every program reads. */
  async function pictureOf(img, width, height) {
    var src = img.currentSrc || img.src, cs = getComputedStyle(img), corner = cs.borderTopLeftRadius;
    var radius = /%$/.test(corner) ? parseFloat(corner) / 100 * Math.min(width, height) : parseFloat(corner) || 0;
    var picture = new Image();
    picture.src = src;
    await picture.decode();
    var natW = picture.naturalWidth || width, natH = picture.naturalHeight || height, fit = cs.objectFit;
    var stretched = fit === "fill" || Math.abs(natW / natH - width / height) < 0.01;
    if (stretched && !radius && /^data:image\/(png|jpe?g|gif);/i.test(src)) return src;
    var k = fit === "contain" || fit === "scale-down" ? Math.min(width / natW, height / natH) : Math.max(width / natW, height / natH);
    if (fit === "none" || (fit === "scale-down" && k > 1)) k = 1;
    var drawW = stretched ? width : natW * k, drawH = stretched ? height : natH * k;
    var at = cs.objectPosition.split(" ").map(function (part, axis) {
      var room = axis ? height - drawH : width - drawW;
      return /%$/.test(part) ? parseFloat(part) / 100 * room : parseFloat(part) || 0;
    });
    var canvas = document.createElement("canvas"), g = canvas.getContext("2d");
    canvas.width = Math.max(1, R(width * 2)); canvas.height = Math.max(1, R(height * 2));
    g.scale(2, 2);
    if (radius) { g.beginPath(); g.roundRect(0, 0, width, height, Math.min(radius, width / 2, height / 2)); g.clip(); }
    g.drawImage(picture, at[0], at[1], drawW, drawH);
    var solid = /^data:image\/jpe?g/i.test(src) && !radius && drawW >= width && drawH >= height;
    return solid ? canvas.toDataURL("image/jpeg", 0.92) : canvas.toDataURL("image/png");
  }

  var TEXT_BLOCK = /^(H1|H2|H3|H4|H5|H6|P|BLOCKQUOTE|FIGCAPTION|LABEL)$/;
  var PPTX_SHAPES = { ellipse: "ellipse", diamond: "diamond", "arrow-right": "rightArrow", "arrow-left": "leftArrow", "arrow-up": "upArrow", "arrow-down": "downArrow" };

  var PPTX_ENDS = { open: "arrow", filled: "triangle", dot: "oval", diamond: "diamond" }, PPTX_DASHES = { dashed: "dash", dotted: "sysDot" };
  /** A connector as a line with its own ends: straight, or along its corners. */
  function connectorToPptx(pptx, slide, el, origin, rotate) {
    var c = connectorOf(el), ink = rgba(getComputedStyle(el).color), r = el.getBoundingClientRect(), w = el.offsetWidth, hh = el.offsetHeight, points = LOGIC.connectorPoints(c, w, hh);
    var straight = points.length === 2, shape = { x: (r.left + r.width / 2 - origin.left - w / 2) * IN, y: (r.top + r.height / 2 - origin.top - hh / 2) * IN, w: w * IN, h: hh * IN, rotate: rotate,
      line: { color: ink.hex, transparency: ink.transparency, width: c.width * 0.5, dashType: PPTX_DASHES[c.dash], beginArrowType: PPTX_ENDS[c.start], endArrowType: PPTX_ENDS[c.end] } };
    if (straight) { shape.flipH = /w/.test(c.towards); shape.flipV = /n/.test(c.towards); }
    else shape.points = points.map(function (p) { return { x: p.x * IN, y: p.y * IN }; });
    slide.addShape(straight ? pptx.ShapeType.line : pptx.ShapeType.custGeom, shape);
  }

  /** One slide as PPTX shapes: native text, boxes, tables; images and SVG as pictures. */
  async function slideToPptx(pptx, s) {
    var o = offscreen(s), sec = o.sec, origin = sec.getBoundingClientRect();
    var slide = pptx.addSlide(), warn = [];
    slide.hidden = isHidden(s); // a skipped slide stays in the file, hidden in its slide show
    try {
      var cs = getComputedStyle(sec);
      // a gradient, a picture or a layout's decoration: one picture behind the slide's own things
      if (cs.backgroundImage !== "none" || sec.querySelector(":scope > [data-deco]")) slide.background = { data: (await rasterize(s, 1, true)).toDataURL("image/png") };
      else slide.background = { color: (rgba(cs.backgroundColor) || { hex: "FFFFFF" }).hex };
      var visit = async function (el, turned) {
        var st = getComputedStyle(el), tag = el.tagName.toUpperCase();
        if (st.display === "none" || st.visibility === "hidden" || tag === "ASIDE" || el.hasAttribute("data-deco")) return;
        var b = box(el, origin), own = tag === "SECTION" ? null : turnOf(el), turn = turned + (own ? Math.atan2(own.b, own.a) * 180 / Math.PI : 0), px = { w: b.px.width, h: b.px.height };
        if (isConnector(el)) { connectorToPptx(pptx, slide, el, origin, ((R(turn) % 360) + 360) % 360); return; }
        if (b.w <= 0 || b.h <= 0) return;
        if (turn % 360) { // the file wants the box before its turn, which is about its middle
          px = { w: el.offsetWidth || parseFloat(st.width), h: el.offsetHeight || parseFloat(st.height) };
          b = { x: b.x + b.w / 2 - px.w * IN / 2, y: b.y + b.h / 2 - px.h * IN / 2, w: px.w * IN, h: px.h * IN };
        }
        var rotate = ((R(turn) % 360) + 360) % 360, at = { x: b.x, y: b.y, w: b.w, h: b.h, rotate: rotate };
        if (tag === "IMG") {
          try { slide.addImage(Object.assign({ data: await pictureOf(el, px.w, px.h), altText: el.alt }, at)); }
          catch (e) { warn.push("image"); }
          return;
        }
        if (tag === "SVG") {
          var png = await svgToPng(el, px.w, px.h);
          if (png) slide.addImage(Object.assign({ data: png }, at)); else warn.push("svg");
          return;
        }
        if (tag === "TABLE") {
          var table = tableToPptx(el);
          slide.addTable(table.rows, { x: b.x, y: b.y, w: b.w, colW: table.colW, rowH: table.rowH });
          if (rotate) warn.push("table"); // PowerPoint turns no tables
          return;
        }
        if (tag !== "SECTION") {
          var fill = rgba(st.backgroundColor) || (st.backgroundImage !== "none" ? firstColor(st.backgroundImage) : null);
          var bw = parseFloat(st.borderTopWidth) || 0, line = bw && st.borderTopStyle !== "none" ? rgba(st.borderTopColor) : null;
          if (fill || line) {
            var corner = st.borderTopLeftRadius, rad = /%$/.test(corner) ? parseFloat(corner) / 100 * Math.min(px.w, px.h) : parseFloat(corner) || 0;
            var kind = PPTX_SHAPES[el.getAttribute("data-shape")];
            if (kind) rad = 0;
            slide.addShape(kind ? pptx.ShapeType[kind] : rad ? pptx.ShapeType.roundRect : pptx.ShapeType.rect, Object.assign({
              fill: fill ? { color: fill.hex, transparency: fill.transparency } : { type: "none" },
              line: line ? { color: line.hex, width: bw * 0.5 } : { type: "none" },
              rectRadius: rad ? Math.min(b.w, b.h, rad * IN) : undefined
            }, at));
          }
        }
        var isList = tag === "UL" || tag === "OL";
        if (isList || TEXT_BLOCK.test(tag) || (tag !== "SECTION" && hasOwnText(el))) {
          var runs = isList ? listRuns(el, 0) : runsOf(el), lh = parseFloat(st.lineHeight) / parseFloat(st.fontSize);
          var pad = ["Top", "Right", "Bottom", "Left"].map(function (side) { return isList && side === "Left" ? 0 : parseFloat(st["padding" + side]) * IN || 0; });
          if (runs.length) slide.addText(runs, Object.assign({}, at, { x: b.x + pad[3], y: b.y + pad[0], w: b.w - pad[1] - pad[3] + (rotate ? 0 : 0.05), h: b.h - pad[0] - pad[2],
            valign: /flex/.test(st.display) && st.alignItems === "center" ? "middle" : "top", margin: 0, fit: "none", wrap: true, align: alignOf(st),
            lineSpacingMultiple: lh > 0.5 && lh < 4 ? lh : undefined }));
          return;
        }
        for (var i = 0; i < el.children.length; i++) await visit(el.children[i], turn);
      };
      await visit(sec, 0);
      var n = notesOf(s);
      if (n) slide.addNotes(n);
    } finally { o.done(); }
    return warn;
  }

  /** Whether a face's unicode-range ("U+0-FF, U+131, U+4??") has any of these characters; no range: it has them all. */
  function rangeHas(range, codes) {
    if (!range) return true;
    var parts = range.split(",").map(function (part) {
      var ends = part.trim().replace(/^U\+/i, "").split("-");
      return [parseInt(ends[0].replace(/\?/g, "0"), 16), parseInt((ends[1] || ends[0]).replace(/\?/g, "F"), 16)];
    });
    return codes.some(function (code) { return parts.some(function (part) { return code >= part[0] && code <= part[1]; }); });
  }
  var webFetches = {};
  function fetched(url, how) {
    return webFetches[url] = webFetches[url] || fetch(url).then(function (r) { if (!r.ok) throw new Error(url); return r[how](); })
      .catch(function (e) { delete webFetches[url]; throw e; });
  }
  function dataUrl(blob) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(reader.result); }; reader.onerror = function () { reject(reader.error); };
      reader.readAsDataURL(blob);
    });
  }
  /** The deck's web fonts with their files inside, only the parts its words need: a picture or a saved page loads nothing. */
  async function fontCss() {
    var links = Array.prototype.slice.call(document.querySelectorAll('link[rel="stylesheet"][href^="https://fonts.googleapis.com/"]'));
    if (!links.length) return "";
    var codes = Array.from(new Set(slides.map(function (s) { return s.sec.textContent; }).join("") + slides.map(function (s) { return s.sec.textContent; }).join("").toUpperCase())).map(function (ch) { return ch.codePointAt(0); });
    try {
      var sheets = await Promise.all(links.map(function (link) { return fetched(link.href, "text"); }));
      var faces = (sheets.join("\n").match(/@font-face\s*\{[^}]*\}/g) || []).filter(function (face) { return rangeHas((/unicode-range:\s*([^;}]+)/i.exec(face) || [])[1], codes); });
      return (await Promise.all(faces.map(async function (face) {
        var file = /url\(["']?(https:\/\/fonts\.gstatic\.com\/[^"')]+)["']?\)/.exec(face);
        return file ? face.replace(file[1], await dataUrl(await fetched(file[1], "blob"))) : "";
      }))).join("\n");
    } catch (e) { kit.toast(T.noFonts, 0, "error"); return ""; }
  }
  function pageCss() {
    var vars = sizeVars();
    return ":root{" + Object.keys(vars).map(function (name) { return name + ":" + vars[name]; }).join(";") + "}\n" + Array.prototype.map.call(document.styleSheets, function (ss) {
      try { return Array.prototype.map.call(ss.cssRules, function (r) { return r.cssText; }).join("\n"); } catch (e) { return ""; }
    }).join("\n");
  }
  var exportFonts = ""; // fontCss() of the export under way

  /** One slide as a picture: SVG foreignObject -> canvas. Everything in it is a data: URI. With backdropOnly, just its
   *  background and its decoration. */
  function rasterize(s, scale, backdropOnly) {
    return new Promise(function (resolve, reject) {
      var o = offscreen(s);
      var css = exportFonts + "\n" + pageCss();
      var node = o.sec.cloneNode(true), links = node.querySelectorAll("a");
      each(o.sec.querySelectorAll("a"), function (a, i) { // no link is one inside a picture: its look is written on it
        var look = getComputedStyle(a);
        links[i].style.color = look.color; links[i].style.textDecoration = look.textDecoration;
      });
      o.done();
      if (backdropOnly) each(Array.from(node.children), function (el) { if (!el.hasAttribute("data-deco")) el.remove(); });
      node.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");
      var wrap = document.createElement("div");
      wrap.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");
      wrap.className = "sl-canvas";
      if (slideTheme) wrap.setAttribute("data-theme", slideTheme);
      wrap.setAttribute("style", "transform:none;position:relative");
      wrap.appendChild(node);
      var xhtml = new XMLSerializer().serializeToString(wrap);
      var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '"><foreignObject width="100%" height="100%">' +
        '<style xmlns="http://www.w3.org/1999/xhtml"><![CDATA[' + css.replace(/]]>/g, "") + ']]></style>' + xhtml + "</foreignObject></svg>";
      var img = new Image();
      img.onload = function () {
        var c = document.createElement("canvas");
        c.width = W * scale; c.height = H * scale;
        var g = c.getContext("2d");
        g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
        g.drawImage(img, 0, 0, c.width, c.height);
        resolve(c);
      };
      img.onerror = function () { reject(new Error("slide picture failed")); };
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    });
  }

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
    var b = document.querySelector(".sl-busy");
    if (on && !b) document.body.appendChild(h("div", { "class": "sl-busy", text: T.building }));
    if (!on && b) b.remove();
  }

  /** One slide as a single picture filling a PPTX slide: its exact look, its words not editable. */
  async function slideToPptxPicture(pptx, s) {
    var picture = await rasterize(s, 1), slide = pptx.addSlide();
    slide.hidden = isHidden(s);
    slide.addImage({ data: picture.toDataURL("image/png"), x: 0, y: 0, w: W * IN, h: H * IN });
    if (notesOf(s)) slide.addNotes(notesOf(s));
  }
  /** The slides a PDF or a web page shows: not the skipped ones (all of them when every one is skipped). */
  function exportedSlides() {
    var shown = slides.filter(function (s) { return !isHidden(s); });
    return shown.length ? shown : slides;
  }

  /** Runs an export: its fonts first, a note while it works, its error shown. */
  async function exporting(run) {
    busy(true);
    try { exportFonts = await fontCss(); await run(); }
    catch (e) { kit.toast(String(e && e.message || e), 0, "error"); } finally { exportFonts = ""; basicFonts = false; busy(false); }
  }

  /** The library writes a paragraph's settings before every run of it; the format allows them once, at its start. */
  async function validPptx(blob) {
    var zip = await window.JSZip.loadAsync(blob);
    await Promise.all(zip.file(/^ppt\/slides\/slide\d+\.xml$/).map(async function (file) {
      zip.file(file.name, (await file.async("string")).replace(/(<\/a:r>|<a:br\/>)<a:pPr(?:[^>]*\/>|.*?<\/a:pPr>)/g, "$1"));
    }));
    return zip.generateAsync({ type: "blob", compression: "DEFLATE" });
  }

  /** how: "native", "basic" (native, in the faces every computer has) or "pictures". */
  function exportPptx(how) {
    return exporting(async function () {
      var PptxGenJS = await lib("pptxgen.bundle.js", "PptxGenJS");
      var pptx = new PptxGenJS();
      pptx.defineLayout({ name: "HERMES", width: W * IN, height: H * IN });
      pptx.layout = "HERMES";
      pptx.title = deck.title || C.title || "Slides";
      basicFonts = how === "basic";
      var warn = [];
      for (var i = 0; i < slides.length; i++) {
        if (how === "pictures") await slideToPptxPicture(pptx, slides[i]);
        else warn = warn.concat(await slideToPptx(pptx, slides[i]));
      }
      var blob = await validPptx(await pptx.write({ outputType: "blob", compression: true }));
      kit.download(kit.slug(pptx.title) + ".pptx", blob, "application/vnd.openxmlformats-officedocument.presentationml.presentation");
      if (warn.length) kit.toast(T.bestEffort.replace("{n}", warn.length));
    });
  }

  function exportPdf() {
    return exporting(async function () {
      var PDFLib = await lib("pdf-lib.min.js", "PDFLib");
      var pdf = await PDFLib.PDFDocument.create();
      pdf.setTitle(deck.title || C.title || "Slides");
      pdf.setCreator("Hermes Artifacts");
      var layer = kit.pdfText(PDFLib, pdf), pages = exportedSlides();
      for (var i = 0; i < pages.length; i++) {
        var c = await rasterize(pages[i], 1.5);
        var jpg = await pdf.embedJpg(c.toDataURL("image/jpeg", 0.9));
        var page = pdf.addPage([W / 2, H / 2]);
        page.drawImage(jpg, { x: 0, y: 0, width: W / 2, height: H / 2 });
        // The slide's text over its picture, invisible: the PDF can be searched and copied from.
        var o = offscreen(pages[i]);
        try { layer.add(page, kit.textLines(o.sec), 0.5); } finally { o.done(); }
      }
      layer.finish();
      var bytes = await pdf.save();
      kit.download(kit.slug(deck.title || C.title) + ".pdf", new Blob([bytes], { type: "application/pdf" }), "application/pdf");
    });
  }

  function exportPng() {
    return exporting(async function () {
      var c = await rasterize(slides[cur], 1);
      var blob = await new Promise(function (r) { c.toBlob(r, "image/png"); });
      kit.download(kit.slug(deck.title || C.title) + "-" + (cur + 1) + ".png", blob, "image/png");
    });
  }

  function exportHtml() {
    return exporting(async function () {
      var shown = exportedSlides();
      var secs = shown.map(function (s) {
        var c = clean(s.sec.outerHTML, s.id); // as it is now, whatever editing made of it
        c.querySelectorAll("[data-src-path]").forEach(function (n) { n.removeAttribute("data-src-path"); });
        c.querySelectorAll('a[href]').forEach(function (a) { // a slide's place in this file; one left out leads nowhere
          if (kit.addressKind(a.getAttribute("href")) !== "#") return;
          var to = hyperlinkOf(a.getAttribute("href")), at = to ? shown.indexOf(slides[to.slide - 1]) : -1;
          if (at < 0) a.removeAttribute("href"); else a.setAttribute("href", "#" + (at + 1));
        });
        return c.outerHTML;
      }).join("\n");
      var nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), function (byte) { return byte.toString(16).padStart(2, "0"); }).join(""); // no hash: this frame has no crypto.subtle
      var doc = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
        '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'; font-src data:; script-src \'nonce-' + nonce + '\'">' +
        "<title>" + kit.esc(deck.title || C.title) + "</title><style>" + (exportFonts + pageCss()).replace(/<\//g, "<\\/") + "body{margin:0;background:#000;overflow:hidden}" +
        // a slide's own display (a layout writes flex on its section) never shows one that is not on
        ".sl-canvas>section:not(.on){display:none!important}</style></head><body>" +
        '<div class="sl-canvas" id="c"' + (slideTheme ? ' data-theme="' + kit.esc(slideTheme) + '"' : "") + ">" + secs + '</div><script nonce="' + nonce + '">' + "(function(){var c=document.getElementById('c'),s=c.children,i=0,W=" + W + ",H=" + H + ";" +
        "function f(){var k=Math.min(innerWidth/W,innerHeight/H);c.style.transform='scale('+k+')';c.style.left=(innerWidth-W*k)/2+'px';c.style.top=(innerHeight-H*k)/2+'px';}" +
        "function g(n){i=Math.max(0,Math.min(s.length-1,n));for(var j=0;j<s.length;j++)s[j].classList.toggle('on',j===i);}" +
        "addEventListener('resize',f);addEventListener('keydown',function(e){if(/Right|Down|PageDown| /.test(e.key))g(i+1);if(/Left|Up|PageUp/.test(e.key))g(i-1);});" +
        "addEventListener('click',function(e){var a=e.target.closest('a');if(!a)return g(i+1);var h=a.getAttribute('href')||'';if(h[0]==='#'){e.preventDefault();g(h.slice(1)-1);}});f();g(0);})();</" + "script></body></html>";
      kit.download(kit.slug(deck.title || C.title) + ".html", doc, "text/html");
    });
  }

  // ------------------------------------------------------------------ chrome
  var statusEl = h("span", { "class": "sl-status", "aria-live": "polite" });
  var saveBtn = kit.labelled(kit.button(T.save, "", save, T.save), T.save);
  saveBtn.classList.add("sl-save"); saveBtn.hidden = true;
  var exportList = [{ id: "pdf", label: T.pdf, run: exportPdf }, { id: "pptx", group: "PowerPoint", label: T.pptx, run: function () { exportPptx("native"); } },
    { id: "pptx-basic", group: "PowerPoint", label: T.pptxBasic, run: function () { exportPptx("basic"); } }, { id: "pptx-pictures", group: "PowerPoint", label: T.pptxPics, run: function () { exportPptx("pictures"); } }, { id: "png", label: T.png, run: exportPng }, { id: "html", label: T.html, run: exportHtml }];
  var expBtn = cbtn(kit.icon("download"), T.exp, function () { kit.menu(expBtn, exportItems()); });
  expBtn.hidden = true; // the host's title menu has Export; the button is for a page without that host
  kit.exports(exportList).then(function (hosted) { expBtn.hidden = hosted; });
  // The deck's chrome: one row of controls over everything, the thumbnails down the left, the insert bar at the foot
  // of the canvas, and the properties of what is selected (the slide itself when nothing is) in a card at the right.
  function cbtn(html, title, fn, cls) {
    var b = h("button", { type: "button", "class": "kit-btn" + (cls ? " " + cls : ""), title: title, "aria-label": title, html: html });
    b.addEventListener("click", fn);
    return b;
  }
  // What of the page is shown, kept with the deck (the frame has no localStorage in Hermes): the thumbnails, the notes, the notes while presenting.
  var shownParts = { strip: true, notes: false, presentNotes: false, rulers: guides.length > 0 }, chosenParts = {}, propsOn = false;
  function keep(part, on) {
    shownParts[part] = chosenParts[part] = on;
    if (window.hermes && window.hermes.storage) window.hermes.storage.set("view", shownParts).catch(function () {});
  }
  if (!C.thumb && window.hermes && window.hermes.storage) window.hermes.storage.get("view").then(function (kept) {
    Object.assign(shownParts, kept, chosenParts); // a choice made meanwhile wins
    setShownNotes(shownParts.notes); drawChrome(); fit(); drawProps();
  }).catch(function () {});
  // Under 760 px the properties are a sheet over the stage: open only when asked here, never by a choice kept from a
  // wide window.
  var sheetAsked = false;
  function narrow() { return innerWidth < 760; }
  function propsShown() { return propsOn && editable && !C.thumb && !gridEl && slides.length > 0 && (!narrow() || sheetAsked); }
  function setShownNotes(on) { notesEl.hidden = !on; stageWrap.classList.toggle("has-notes", on); if (gridEl) fillGrid(); }
  function showNotes(on) { keep("notes", on); setShownNotes(on); fit(); sayView(); }
  function rulersShown() { return shownParts.rulers && editable && !gridEl && !pres && slides.length > 0; }
  function setRulers(on) { keep("rulers", on); drawChrome(); fit(); drawProps(); }
  function setStrip(on) { keep("strip", on); drawChrome(); fit(); }
  function closeCard() { setProps(false); propsBtn.focus(); }
  function setProps(on) { propsOn = on; sheetAsked = on && narrow(); drawChrome(); drawProps(); fit(); refitTools(); }
  function setZoom(z) { if (gridEl) { gridZoom = z; fitGrid(); } else { zoom = z; fit(); } sayView(); }
  function zoomNow() { return gridEl ? gridScale : SC; }
  function stepZoom(factor) { setZoom(Math.max(0.05, Math.min(3, zoomNow() * factor))); }
  /** The grid's current slide as large as the window shows it whole. */
  function zoomToSelection() {
    setZoom(Math.min((gridEl.clientWidth - 48) / W, (gridEl.clientHeight - 140) / H));
    gridEl.querySelectorAll(".sl-thumb")[cur].scrollIntoView({ block: "center", inline: "center" });
  }

  var SHAPES = [["rect", T.rect, "slRect", "R"], ["rounded", T.rounded, "slRounded", "Shift+R"], ["ellipse", T.ellipse, "oval", "O"], ["diamond", T.diamond, "slDiamond", "D"],
    ["arrow-right", T.arrowR, "slArrowR"], ["arrow-left", T.arrowL, "slArrowL"], ["arrow-up", T.arrowU, "slArrowU"], ["arrow-down", T.arrowD, "slArrowD"], ["line", T.line, "lineD", "L"], ["connector", T.connector, "slConnector", "Shift+L"]];
  function shapeItems() { return SHAPES.map(function (x) { return { icon: x[2], label: x[1], keys: x[3], onClick: function () { insertShape(x[0]); } }; }); }
  // Shape: the last kind used at a press, the others in the menu beside it
  var lastShape = "rect";
  var shapeBtn = cbtn("", "", function () { insertShape(lastShape); });
  function drawShapeBtn() {
    var x = SHAPES.filter(function (s) { return s[0] === lastShape; })[0];
    shapeBtn.innerHTML = kit.icon(x[2]); shapeBtn.title = x[1]; shapeBtn.setAttribute("aria-label", x[1]);
  }
  drawShapeBtn();
  var shapesBtn = cbtn(kit.icon("caretDown"), T.shapes, function () { kit.menu(shapesBtn, shapeItems()); }, "sl-caret");
  var textBtn = cbtn(kit.icon("text"), T.text, function (e) { if (e.detail) setPlacing(!placing); else insertText(""); }); // pressed by a key: no point to place it at
  var mediaBtn = cbtn(kit.icon("image") + kit.icon("caretDown"), T.media, function () { kit.menu(mediaBtn, [{ icon: "image", label: T.image, onClick: function () { pickImage(); } }]); }, "sl-more");
  var askBtn = cbtn(kit.icon("sparkle") + "<span>" + kit.esc(CARD_WORDS.ask) + "</span>", CARD_WORDS.ask, askPop, "sl-words sl-ask");
  var insertPill = h("div", { "class": "sl-pill", "data-comment-keep": "", role: "toolbar", "aria-label": T.insert }, [textBtn, mediaBtn,
    cbtn(kit.icon("table"), T.table, insertTable), shapeBtn, shapesBtn, h("span", { "class": "sl-sep" }), askBtn]);

  var EXP_ICON = { pdf: "file", pptx: "present", "pptx-basic": "present", "pptx-pictures": "image", png: "image", html: "code" };
  function exportItems() { return exportList.map(function (x) { return { icon: EXP_ICON[x.id], label: x.label, onClick: x.run }; }); }
  function presentItems() {
    return [{ hint: T.present }, { icon: "expand", label: T.fullScreen, keys: "Ctrl+Enter", onClick: function () { present("full"); } }, { icon: "slide", label: T.thisWindow, onClick: function () { present("window"); } },
      { icon: "person", label: T.presenterView, onClick: function () { present("presenter"); } }, { icon: "restart", label: T.fromStart, keys: "Ctrl+Shift+Enter", onClick: function () { present("full", true); } },
      { sep: true }, { icon: "notes", label: T.showNotes, on: shownParts.presentNotes, onClick: function () { keep("presentNotes", !shownParts.presentNotes); } }];
  }
  function viewItems(forHost) {
    var set = gridEl ? gridZoom : zoom;
    return [{ id: "one", icon: "slide", label: T.oneSlide, on: !gridEl, onClick: closeGrid }, { id: "grid", icon: "grid", label: T.gridView, on: !!gridEl, onClick: function () { if (!gridEl) openGrid(); } },
      { sep: true }, { id: "thumbnails", icon: "strip", label: T.showThumbs, on: shownParts.strip && !gridEl, disabled: !!gridEl, onClick: function () { setStrip(!shownParts.strip); } },
      { id: "notes", icon: "notes", label: T.showNotes, on: !notesEl.hidden, onClick: function () { showNotes(notesEl.hidden); if (!notesEl.hidden && editable && !gridEl) notesTa.focus(); } },
      editable ? { id: "rulers", label: T.rulers, on: shownParts.rulers && !gridEl, disabled: !!gridEl, onClick: function () { setRulers(!shownParts.rulers); } } : null,
      { sep: true }, forHost ? null : { icon: "search", label: T.zoom, value: function () { return Math.round(zoomNow() * 100) + "%"; }, step: function (by) { stepZoom(by > 0 ? 1.25 : 0.8); } },
      forHost && { id: "zoom-out", icon: "zoomOut", label: T.zoomOut, keys: "Ctrl+-", onClick: function () { stepZoom(0.8); } }, forHost && { id: "zoom-in", icon: "zoomIn", label: T.zoomIn, keys: "Ctrl+=", onClick: function () { stepZoom(1.25); } },
      { sep: true }, { id: "fit", icon: "fit", label: gridEl ? T.fitAll : T.fitSlide, keys: "Ctrl+0", on: !set, onClick: function () { setZoom(0); } },
      gridEl ? { id: "zoom-selection", label: T.zoomSelection, onClick: zoomToSelection } : null,
      { id: "actual", label: T.actualSize, keys: "Shift+0", on: set === 1, onClick: function () { setZoom(1); } },
      { sep: true }, { label: T.shortcuts, keys: "Ctrl+/", onClick: function () { document.dispatchEvent(new KeyboardEvent("keydown", { key: "/", ctrlKey: true, bubbles: true })); } }];
  }
  /** The same commands in the host's title menu (its View), told again whenever a state of theirs changes. */
  var viewSaid = "", exportsSaid = true; // a deck with no slides has nothing to export
  function sayView() {
    if (C.thumb || !window.hermes || !window.hermes.chrome) return;
    var commands = viewItems(true).filter(function (x) { return x && x.id; }).map(function (x) { return { id: x.id, label: x.label, keys: x.keys, on: !!x.on, disabled: !!x.disabled }; });
    if (exportsSaid !== slides.length > 0) {
      exportsSaid = slides.length > 0;
      window.hermes.chrome({ exports: exportsSaid ? exportList.map(function (x) { return { id: x.id, label: x.label, group: x.group }; }) : [] }).catch(function () {});
    }
    if (JSON.stringify(commands) === viewSaid) return;
    viewSaid = JSON.stringify(commands);
    window.hermes.chrome({ view: commands }).catch(function () {});
  }
  if (window.hermes && window.hermes.on) window.hermes.on("view-command", function (d) {
    var asked = viewItems(true).filter(function (x) { return x && x.id && d && x.id === d.id && !x.disabled; })[0];
    if (asked) { asked.onClick(); sayView(); }
  });
  var viewBtn = cbtn("<span>" + kit.esc(T.view) + "</span>" + kit.icon("caretDown"), T.view, function () { kit.menu(viewBtn, viewItems()); }, "sl-more");
  var addBtn = cbtn(kit.icon("plus") + "<span>" + kit.esc(T.addSlide) + "</span>", T.addSlide, function () { layoutMenu(addBtn); }, "sl-words");
  var playBtn = cbtn(kit.icon("play"), T.present, function () { present("full"); });
  var playMore = cbtn(kit.icon("caretDown"), T.presentMore, function () { kit.menu(playMore, presentItems()); }, "sl-caret");
  var propsBtn = cbtn(kit.icon("sliders"), T.props, function () { setProps(!propsShown()); });
  // The rulers (placeRulers): {x, y} each its element, the numbers and the selection's extent
  var RULER = 22, rulersEl = h("div", { "class": "sl-rulers", "data-comment-off": "", hidden: true }), rulers = {};
  ["x", "y"].forEach(function (axis) {
    var ruler = rulers[axis] = { labels: h("div"), span: h("div", { "class": "sl-rspan", hidden: true }, [h("b"), h("b")]) };
    ruler.el = h("div", { "class": "sl-ruler is-" + axis, "aria-hidden": "true" }, [ruler.labels, ruler.span]);
    ruler.el.addEventListener("pointerdown", function (e) { dragNewGuide(axis === "x" ? "y" : "x", e); }); // out of the one above: a line across
    rulersEl.appendChild(ruler.el);
  });
  stageWrap.addEventListener("scroll", placeRulers, { passive: true });

  var commentControl = kit.commentControl();
  topEl.append.apply(topEl, [viewBtn].concat(editable ? [addBtn] : [], [h("span", { "class": "sl-gap" }), statusEl, saveBtn, expBtn, playBtn, playMore],
    editable ? [propsBtn] : [], commentControl ? [h("span", { "class": "sl-sep" }), commentControl] : []));
  if (editable) viewEl.append(insertPill, rulersEl);
  var wasNarrow = narrow();
  window.addEventListener("resize", function () {
    if (narrow() !== wasNarrow) {
      // across 760 px open properties stay open in the other layout (a sheet below, the card above); a resize
      // closed them silently before
      var wasOpen = !propsEl.hidden;
      wasNarrow = narrow(); sheetAsked = wasOpen && wasNarrow; drawChrome(); drawProps(); fit();
    }
    refitTools();
  });
  /** The element toolbar's buttons fold (or unfold) to the room there is: after a resize, and when the card or sheet opens or closes. */
  function refitTools() { if (!tools.hidden) drawTools(); }

  function pressed(b, on) { b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", String(on)); }
  function drawChrome() {
    var grid = !!gridEl, shown = propsShown();
    strip.hidden = !!C.thumb || !shownParts.strip || grid || (shown && narrow());
    insertPill.hidden = !slides.length;
    rulersEl.hidden = !rulersShown();
    stageWrap.classList.toggle("has-rulers", !rulersEl.hidden);
    pressed(propsBtn, shown);
    propsBtn.disabled = grid || !slides.length; // all slides: no one slide's properties
    playBtn.disabled = playMore.disabled = !slides.length;
    propsEl.hidden = !shown;
    sayView();
    document.body.classList.toggle("sl-sheet-open", shown && narrow());
    document.body.classList.toggle("sl-card-open", shown && !narrow());
  }

  // ------------------------------------------------------------------ the Properties card (its fields: _kit/card.js)
  var card = window.kitCard({ logic: LOGIC, words: CARD_WORDS, shared: shared, computed: computed, bound: function () { return false; },
    set: function (prop, value, live) { var styles = {}; styles[prop] = value; setStyles(styles, live); }, setAll: setStyles, redraw: drawProps, openers: [propsEl, tools],
    tokens: function () { return []; }, resolve: function () { return null; }, colorSets: colorSets, noTransform: true });
  var row = card.row, section = card.section, iconBtn = card.iconBtn, closePop = card.closePop, popover = card.popover;
  window.addEventListener("resize", function () { closePop(false); });
  var TEXT_STYLE = /^(color|font|line|letter|text|-?webkit-?text)/i, CELL_STYLE = /^(background|border(?!.*radius)|padding)/i;
  var TEXT_BLOCKS = "h1,h2,h3,h4,h5,h6,p,li,td,th,blockquote";
  function each(list, fn) { return Array.prototype.map.call(list, fn); }
  /** The elements that carry el's words: a list's items, a table's cells (the one being typed in, then), the element
   *  itself, else the text blocks in it. */
  function textEls(el) {
    if (el.tagName === "TABLE") { var cell = typedCell(); return cell && el.contains(cell) ? [cell] : each(el.querySelectorAll("td,th"), same); }
    if (/^(UL|OL)$/.test(el.tagName)) return each(el.querySelectorAll("li"), same);
    if (hasOwnText(el) || el.matches(TEXT_BLOCKS)) return [el];
    return Array.prototype.filter.call(el.querySelectorAll("*"), function (part) {
      return !part.closest("svg") && (part.matches(TEXT_BLOCKS) || (hasOwnText(part) && !part.parentElement.closest(TEXT_BLOCKS)));
    });
  }
  function same(x) { return x; }
  /** The elements a style of el is written on: a text's on what carries its words, a table's fill and lines on its cells. */
  function styledBy(prop, el) { return isConnector(el) ? [el] : TEXT_STYLE.test(prop) || (el.tagName === "TABLE" && CELL_STYLE.test(prop)) ? textEls(el) : [el]; }
  function computed(name) { var part = sel[0] && styledBy(name, sel[0])[0]; return part ? getComputedStyle(part)[name] || "" : ""; }
  /** The selection's own value of a style; null (Mixed) when its elements differ, or are drawn differently with none written. */
  function shared(prop) {
    var parts = [].concat.apply([], sel.map(function (el) { return styledBy(prop, el); }));
    if (!parts.length) return "";
    var own = LOGIC.common(parts.map(function (part) { return part.style.getPropertyValue(prop); }));
    return own === "" && LOGIC.common(parts.map(function (part) { return getComputedStyle(part).getPropertyValue(prop); })) == null ? null : own;
  }
  /** Styles ({css name: value, "" none}) written on the selection, as one undo step (live: still in the last one). */
  function setStyles(styles, live) {
    restyle(function (el) {
      Object.keys(styles).forEach(function (prop) {
        styledBy(prop, el).forEach(function (part) {
          part.style.setProperty(prop, styles[prop]);
          if (prop === "font-size" && part.hasAttribute("data-fit-size")) part.setAttribute("data-fit-size", parseFloat(getComputedStyle(part).fontSize));
        });
      });
    }, live);
  }
  /** The colour popover's sets: the colours the deck's slides use, then its design system's (else its theme's). */
  function colorSets() {
    var used = {}, theme = deckTheme() || {}, sets = [];
    slides.forEach(function (s) {
      (s.sec.outerHTML.match(COLOR_TEXT) || []).forEach(function (text) {
        var color = window.kitColor.parseColor(text);
        if (color && Object.keys(used).length < 24) used[window.kitColor.toHex(color)] = 1;
      });
    });
    if (Object.keys(used).length) sets.push({ title: T.inDeck, colors: Object.keys(used).map(function (c) { return { name: c, value: c, paint: c }; }) });
    var named = dsColors.length ? dsColors : ["fg", "muted", "accent", "accent2", "surface", "bg"].filter(function (k) { return theme[k]; }).map(function (k) { return { name: k, v: theme[k] }; });
    if (named.length) sets.push({ system: dsRec && dsRec.title || T.deckColors, colors: named.map(function (c) { return { name: c.name, value: c.v, paint: c.v }; }) });
    return sets;
  }
  /** The colour a text is read on: the nearest filled box under it; null on a gradient or a picture. */
  function groundOf(el) {
    for (var box = el; box && !box.matches(".sl-canvas"); box = box.parentElement) {
      var cs = getComputedStyle(box);
      if (cs.backgroundImage !== "none") return null;
      if (!kit.isClear(cs.backgroundColor)) return cs.backgroundColor;
    }
    return null;
  }

  // ---- text styles: the design system's, else these; a table cell's role takes one of them too
  var STYLES = {};
  [["display", 160, 600, 1], ["h1", 120, 600, 1.05], ["h2", 72, 600, 1.1], ["h3", 44, 600, 1.2], ["lead", 40, 400, 1.4], ["eyebrow", 24, 600, 1.3, "0.12em", "uppercase"], ["body", 32, 400, 1.4], ["caption", 24, 400, 1.4]].forEach(function (s) {
    STYLES[s[0]] = { "font-size": s[1] + "px", "font-weight": String(s[2]), "line-height": String(s[3]), "letter-spacing": s[4] || "", "text-transform": s[5] || "" };
  });
  function styleList() {
    if (!dsStyles.length) return ["h1", "h2", "h3", "eyebrow", "body"].map(function (k) { return { name: T.styles[k], css: STYLES[k] }; });
    return dsStyles.slice(0, 40).map(function (x) {
      var st = x.st, f = px(st.fontSize), css = { "font-weight": String(st.fontWeight || ""), "line-height": String(st.lineHeight || ""), "letter-spacing": st.letterSpacing || "", "font-style": st.fontStyle || "" };
      // A system's sizes are for screens; a slide is a canvas of 1080px and more seen from across a room: twice the size, nothing under 24px.
      if (f) css["font-size"] = Math.max(24, R(f * SLIDE_SCALE)) + "px";
      if (x.stack) css["font-family"] = x.stack;
      return { name: st.name, css: css };
    });
  }
  function styleNow() {
    return styleList().filter(function (s) { return ["font-size", "font-weight"].every(function (p) { return !s.css[p] || shared(p) === s.css[p]; }); })[0] || null;
  }
  /** The style's name on the toolbar: one whose size was changed keeps the name of its kind of text (null: they differ). */
  function styleName() {
    var now = styleNow(), kind = !dsStyles.length && LOGIC.common(styledBy("font-size", sel[0]).map(function (el) { return /^H[1-3]$/.test(el.tagName) ? el.tagName.toLowerCase() : "body"; }));
    return now ? now.name : kind && sel.length === 1 ? T.styles[kind] : CARD_WORDS.custom;
  }
  function sizeNow() {
    var size = LOGIC.common([].concat.apply([], sel.map(function (el) { return styledBy("font-size", el); })).map(function (el) { return R(parseFloat(getComputedStyle(el).fontSize)); }));
    return size ? String(size) : "";
  }
  function typeRows() {
    var fonts = {};
    slides.forEach(function (s) { each(s.sec.querySelectorAll("[style*=font-family]"), function (el) { fonts[el.style.fontFamily] = 1; }); });
    dsStyles.forEach(function (x) { if (x.stack) fonts[x.stack] = 1; });
    return card.typeRows({ fonts: Object.keys(fonts).filter(Boolean).map(function (f) { return { value: f, label: f.split(",")[0].replace(/["']/g, ""), style: "font-family:" + f }; }),
      sizes: [24, 28, 32, 36, 44, 56, 72, 96, 120], units: ["px"], ground: sel[0] ? groundOf(textEls(sel[0])[0] || sel[0]) : null });
  }
  /** The toolbar's Text style: Styles (the named ones) | Custom (the card's own text fields). */
  function stylePop(anchor) {
    var custom = !styleNow(), pop = popover(anchor, T.textStyle, [], "dc-toolpop");
    if (!pop) return;
    pop.redraw = function () {
      var tab = function (label, on) { return h("button", { type: "button", "class": "kit-btn", "aria-pressed": String(custom === on), text: label, onclick: function () { custom = on; pop.redraw(); } }); };
      var now = styleNow();
      pop.replaceChildren.apply(pop, [h("div", { "class": "dc-tabs" }, [tab(T.styleTab, false), tab(CARD_WORDS.custom, true)])].concat(custom ? typeRows() : [h("div", { "class": "dc-swl" }, styleList().map(function (s) {
        var on = !!now && now.name === s.name;
        return h("button", { type: "button", "class": "dc-swi" + (on ? " is-on" : ""), "aria-pressed": String(on), onclick: function () { closePop(true); setStyles(s.css); } },
          [on ? h("span", { "class": "dc-swc", html: kit.icon("check") }) : null, h("span", { text: s.name }), h("span", { "class": "sl-note", text: s.css["font-size"] || "" })]);
      }))]));
    };
    pop.redraw();
  }

  // ---- the words: what a mark, a colour or a link goes to
  var wordsPicked = null; // the range picked in the text being edited, kept while a popover has the focus
  document.addEventListener("selectionchange", function () {
    var picked = window.getSelection();
    if (editing && picked.rangeCount && editing.contains(picked.getRangeAt(0).commonAncestorContainer)) {
      var cell = typedCell();
      wordsPicked = picked.getRangeAt(0).cloneRange();
      if (typedCell() !== cell) { drawTools(); drawProps(); }
    }
  });
  /** The table cell the caret is in, while its table is edited. */
  function typedCell() {
    if (!editing || editing.tagName !== "TABLE" || !wordsPicked) return null;
    var at = wordsPicked.startContainer, cell = (at.nodeType === 1 ? at : at.parentElement).closest("td,th");
    return cell && editing.contains(cell) ? cell : null;
  }
  function pickWords(range) { var picked = window.getSelection(); picked.removeAllRanges(); picked.addRange(range); }
  /** A mark on the words picked in the text being edited, else on all of each selected one's words; one undo step. */
  function markWords(command, value) {
    if (editing) { typed(command, value); drawTools(); return; }
    restyle(function (el) {
      textEls(el).forEach(function (part) {
        var all = document.createRange();
        part.setAttribute("contenteditable", "true");
        part.focus({ preventScroll: true });
        all.selectNodeContents(part); pickWords(all);
        runCommand(command, value);
        part.removeAttribute("contenteditable");
      });
      window.getSelection().removeAllRanges();
    });
  }
  function runCommand(command, value) {
    document.execCommand("styleWithCSS", false, command === "foreColor"); // else a <font>
    document.execCommand(command, false, value);
  }
  /** Bold, italic, underline or strikethrough: {on, flip()}. */
  function markOf(command) {
    if (editing) return { on: document.queryCommandState(command), flip: function () { typed(command); drawTools(); } };
    var part = textEls(unlocked(sel)[0])[0], cs = part && getComputedStyle(part), line = cs ? cs.textDecorationLine.replace("none", "") : "";
    if (command === "bold") { var bold = !!cs && +cs.fontWeight >= 600; return { on: bold, flip: function () { setStyles({ "font-weight": bold ? "400" : "700" }); } }; }
    if (command === "italic") { var italic = !!cs && cs.fontStyle === "italic"; return { on: italic, flip: function () { setStyles({ "font-style": italic ? "" : "italic" }); } }; }
    var name = command === "underline" ? "underline" : "line-through", on = line.indexOf(name) >= 0;
    return { on: on, flip: function () { setStyles({ "text-decoration": (on ? line.replace(name, "") : line + " " + name).trim() }); } };
  }
  var HIGHLIGHT = "rgba(250, 204, 21, 0.4)"; // see-through: the words keep their colour on a dark slide too
  function underlineItems() {
    var strike = markOf("strikeThrough"), under = markOf("underline");
    var lit = editing ? !kit.isClear(document.queryCommandValue("backColor")) && document.queryCommandValue("backColor") === HIGHLIGHT : sel.some(function (el) { return !!el.querySelector('span[style*="background-color"]'); });
    return [{ icon: "underline", label: CARD_WORDS.underline, keys: "Ctrl+U", on: under.on, onClick: under.flip }, { icon: "strike", label: T.strike, keys: "Ctrl+Shift+X", on: strike.on, onClick: strike.flip },
      { icon: "pencil", label: T.highlight, on: lit, onClick: function () { markWords("hiliteColor", lit ? "transparent" : HIGHLIGHT); } }, { sep: true },
      { icon: "eraser", label: T.clearFormat, onClick: clearFormat }];
  }
  function clearFormat() {
    if (editing) { typed("removeFormat"); drawTools(); return; }
    markWords("removeFormat");
    setStyles({ "font-weight": "", "font-style": "", "text-decoration": "" }, true);
  }
  /** Colour: of the words picked while editing, else of the whole selection. */
  function writeColor(value, live) {
    if (editing && wordsPicked && !wordsPicked.collapsed) { typed("foreColor", value); drawTools(); } else setStyles({ color: value }, live);
  }
  /** The link the caret is in, or the only one of the selected text. */
  function linkNow() {
    if (editing) { var at = wordsPicked && wordsPicked.startContainer; return at ? (at.nodeType === 1 ? at : at.parentElement).closest("a[href]") : null; }
    return sel.length ? sel[0].querySelector("a[href]") : null;
  }
  function linkPop(anchor) {
    var link = linkNow();
    card.linkPopover(anchor, link ? link.getAttribute("href") : "", function (address) {
      var words = editing && (link ? wordsIn(link) : wordsPicked && !wordsPicked.collapsed ? wordsPicked : wordsIn(typedCell() || editing));
      if (trying) { tryLink(words ? [words] : [].concat.apply([], changeable(sel).map(textEls)).map(wordsIn), address); return; }
      if (words) wordsPicked = words;
      markWords(address ? "createLink" : "unlink", address || undefined);
      each(curSec().querySelectorAll("a[href]"), outward);
    });
  }
  function wordsIn(el) { var range = document.createRange(); range.selectNodeContents(el); return range; }
  /** A link on the words of these ranges, in the slide's copy: each piece of text its own. */
  function tryLink(ranges, address) {
    var textsOf = function (root) { var list = [], walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); while (walk.nextNode()) list.push(walk.currentNode); return list; };
    var copies = textsOf(triedCopy());
    textsOf(curSec()).forEach(function (text, k) {
      var range = ranges.filter(function (r) { return r.intersectsNode(text); })[0];
      if (!range) return;
      var from = range.startContainer === text ? range.startOffset : 0, to = range.endContainer === text ? range.endOffset : text.length;
      if (from >= to) return;
      var words = copies[k], link = words.parentElement.closest("a");
      if (!link) {
        words.splitText(to); words = words.splitText(from);
        link = document.createElement("a");
        words.replaceWith(link); link.append(words);
      }
      link.setAttribute("href", address); outward(link);
    });
  }
  /** What is in el, cut at its line breaks: a fragment a line, a mark that goes over a break in each. */
  function linesOf(el) {
    var range = document.createRange(), lines = [];
    range.selectNodeContents(el);
    each(el.querySelectorAll("br"), same).forEach(function (br) {
      range.setEndBefore(br); lines.push(range.cloneContents());
      range.selectNodeContents(el); range.setStartAfter(br);
    });
    return lines.concat(range.cloneContents());
  }
  /** Lists: a paragraph's lines become items ("ul" bullets, "ol" numbers), a list's items the lines of a paragraph ("p"). */
  function setList(tag) {
    stopEdit();
    var before = sel.slice(), made = {};
    restyle(function (el) {
      if (!el.matches("p,h1,h2,h3,h4,h5,h6,ul,ol") || el.tagName.toLowerCase() === tag || (tag === "p" && !el.matches("ul,ol"))) return;
      var next = document.createElement(tag), first = textEls(el)[0] || el, cs = getComputedStyle(first), look = { "font-size": cs.fontSize, "font-weight": cs.fontWeight, "line-height": String(R(parseFloat(cs.lineHeight) / parseFloat(cs.fontSize) * 100) / 100 || 1.4), color: cs.color };
      each(el.attributes, function (a) { next.setAttribute(a.name, a.value); });
      if (el.matches("ul,ol") && tag !== "p") next.append.apply(next, each(el.childNodes, same));
      else if (tag === "p") {
        each(el.children, function (li, k) { if (k) next.append(document.createElement("br")); next.append.apply(next, each(li.childNodes, same)); });
        next.style.paddingLeft = ""; next.style.display = "";
      } else {
        linesOf(el).forEach(function (line) { var li = document.createElement("li"); li.append(line); next.append(li); });
        next.style.fontSize = look["font-size"];
      }
      (tag === "p" ? [next] : each(next.querySelectorAll("li"), same)).forEach(function (part) { Object.keys(look).forEach(function (k) { if (!part.style.getPropertyValue(k)) part.style.setProperty(k, look[k]); }); });
      el.replaceWith(next);
      made[before.indexOf(el)] = next;
    });
    select(before.map(function (el, k) { return made[k] || el; }));
  }
  function listItems() {
    var tag = LOGIC.common(sel.map(function (el) { return el.tagName; }));
    return [["p", T.none, "minus"], ["ul", T.bullets, "doc-bullets"], ["ol", T.numbers, "doc-numbers"]].map(function (x) {
      return { icon: x[2], label: x[1], on: x[0] === "p" ? !/^(UL|OL)$/.test(tag || "") : tag === x[0].toUpperCase(), onClick: function () { setList(x[0]); } };
    });
  }

  // ---- how a text box takes its words: it grows with them, keeps its size, or shrinks them to fit
  function fitMode(el) { return el.getAttribute("data-text-fit") === "shrink" ? "shrink" : el.style.height ? "none" : "grow"; }
  function setFitMode(mode) {
    restyle(function (el) {
      var tall = R(sizeOf(el).h) + "px";
      textEls(el).forEach(function (part) {
        if (mode === "shrink") part.setAttribute("data-fit-size", parseFloat(getComputedStyle(part).fontSize));
        else if (part.hasAttribute("data-fit-size")) { part.style.fontSize = part.getAttribute("data-fit-size") + "px"; part.removeAttribute("data-fit-size"); }
      });
      if (mode === "shrink") el.setAttribute("data-text-fit", "shrink"); else el.removeAttribute("data-text-fit");
      el.style.height = mode === "grow" ? "" : tall;
      el.style.boxSizing = "border-box";
    });
  }
  function fitTexts() {
    each(curSec() ? curSec().querySelectorAll('[data-text-fit="shrink"]') : [], function (el) {
      var parts = textEls(el), sizeAt = function (share) { parts.forEach(function (part) { part.style.fontSize = Math.max(8, R((+part.getAttribute("data-fit-size") || 32) * share * 10) / 10) + "px"; }); };
      for (var share = 1; share > 0.2; share -= 0.04) { sizeAt(share); if (el.scrollHeight <= el.clientHeight + 1) break; }
    });
  }

  // ---- tables: rows and columns, by the grips beside the selected one, its menu and the card
  function headerRow(tr) { return !!tr && each(tr.cells, function (c) { return c.tagName; }).every(function (tag) { return tag === "TH"; }); }
  /** A table with merged cells keeps its rows and columns: only its text and look are edited. */
  function plainTable(t) {
    return t.rows.length > 0 && each(t.rows, function (tr) { return tr.cells.length; }).every(function (n) { return n === t.rows[0].cells.length; }) &&
      !t.querySelector('[colspan]:not([colspan="1"]), [rowspan]:not([rowspan="1"])');
  }
  function columnShares(t) {
    if (!t.isConnected) return each(t.rows[0].cells, function (c) { return parseFloat(c.style.width); }); // a copy tried out: as written
    var wide = t.offsetWidth || 1; return each(t.rows[0].cells, function (c) { return c.offsetWidth / wide * 100; });
  }
  /** The table's own in the slide's copy, its columns as wide as they are drawn. */
  function triedTable(t) {
    var copy = elementsOf(triedCopy())[elementsOf(curSec()).indexOf(t)];
    if (!copy.style.width) copy.style.width = t.offsetWidth + "px";
    writeShares(copy, columnShares(t));
    return copy;
  }
  function writeShares(t, shares) {
    t.style.tableLayout = "fixed";
    if (!t.style.width) t.style.width = t.offsetWidth + "px";
    each(t.rows, function (tr, r) { each(tr.cells, function (c, k) { c.style.width = r ? "" : R(shares[k] * 100) / 100 + "%"; }); });
  }
  function retag(cell, tag) {
    if (cell.tagName.toLowerCase() === tag) return;
    var next = document.createElement(tag);
    each(cell.attributes, function (a) { next.setAttribute(a.name, a.value); });
    next.append.apply(next, each(cell.childNodes, same));
    cell.replaceWith(next);
  }
  function blankCell(like) { var c = like.cloneNode(false); c.innerHTML = "<br>"; return c; }
  /** what: "insertRow", "deleteRow", "moveRow", "insertColumn", "deleteColumn", "moveColumn"; at: its place, to: where it goes. */
  function changeTable(t, what, at, to) {
    if (!changeable([t]).length || !plainTable(t)) return;
    checkpoint();
    var shares = columnShares(t), rows = each(t.rows, same), put = function (list, item, place) { var next = list[place]; if (next) next.before(item); else list[list.length - 1].after(item); };
    if (what === "insertRow") {
      var like = rows[at - 1] && !headerRow(rows[at - 1]) ? rows[at - 1] : rows[at] || rows[at - 1], tr = like.cloneNode(false);
      each(like.cells, function (c) { tr.appendChild(blankCell(c)); });
      put(rows, tr, at);
      if (headerRow(like)) each(each(tr.cells, same), function (c) { retag(c, "td"); });
    } else if (what === "deleteRow") rows[at].remove();
    else if (what === "moveRow") rows[to][to > at ? "after" : "before"](rows[at]);
    else {
      rows.forEach(function (tr) {
        var cells = each(tr.cells, same);
        if (what === "insertColumn") put(cells, blankCell(cells[at - 1] || cells[0]), at);
        else if (what === "deleteColumn") cells[at].remove();
        else cells[to][to > at ? "after" : "before"](cells[at]);
      });
      shares = LOGIC.columnShares(shares, what, at, to);
    }
    writeShares(t, shares);
    changed(); drawSel(); drawTools(); drawProps();
  }
  function rowItems(t, r) {
    var n = t.rows.length, first = headerRow(t.rows[0]) ? 1 : 0;
    return [{ icon: "rowAbove", label: T.rowAbove, disabled: r < first, onClick: function () { changeTable(t, "insertRow", r); } }, { icon: "rowBelow", label: T.rowBelow, onClick: function () { changeTable(t, "insertRow", r + 1); } },
      { label: T.rowUp, disabled: r <= first, onClick: function () { changeTable(t, "moveRow", r, r - 1); } }, { label: T.rowDown, disabled: r < first || r === n - 1, onClick: function () { changeTable(t, "moveRow", r, r + 1); } },
      { icon: "delRow", label: T.rowDelete, disabled: n < 2, onClick: function () { changeTable(t, "deleteRow", r); } }];
  }
  function columnItems(t, c) {
    var n = t.rows[0].cells.length;
    return [{ icon: "colLeft", label: T.colLeft, onClick: function () { changeTable(t, "insertColumn", c); } }, { icon: "colRight", label: T.colRight, onClick: function () { changeTable(t, "insertColumn", c + 1); } },
      { label: T.colMoveLeft, disabled: c === 0, onClick: function () { changeTable(t, "moveColumn", c, c - 1); } }, { label: T.colMoveRight, disabled: c === n - 1, onClick: function () { changeTable(t, "moveColumn", c, c + 1); } },
      { icon: "delCol", label: T.colDelete, disabled: n < 2, onClick: function () { changeTable(t, "deleteColumn", c); } }];
  }
  /** Insert, Move and Delete for a cell's row and column (the table's menu, on that cell). */
  function cellItems(cell) {
    var t = cell && cell.closest("table");
    if (!t || !plainTable(t) || isLocked(t)) return [];
    var rows = rowItems(t, cell.parentElement.rowIndex), cols = columnItems(t, cell.cellIndex);
    return [{ icon: "rowAdd", label: T.insert, items: rows.slice(0, 2).concat(cols.slice(0, 2)) }, { icon: "move", label: T.move, items: rows.slice(2, 4).concat(cols.slice(2, 4)) },
      { icon: "delRow", label: T.del, items: [rows[4], cols[4]] }, { sep: true }];
  }
  function tableShown() { return sel.length === 1 && sel[0].tagName === "TABLE" && !isLocked(sel[0]) && plainTable(sel[0]) ? sel[0] : null; }
  /** The grips over the selected table: one over each column and beside each row (a press: its menu), the lines between
   *  columns (a drag: their widths), + at its right and at its foot. */
  function drawGrips(ov, t) {
    var b = rectOf(t), n = t.rows[0].cells.length;
    var grip = function (cls, label, icon, left, top, wide, tall, run) {
      var g = h("button", { type: "button", "class": "sl-grip " + cls, title: label, "aria-label": label, html: icon ? kit.icon(icon) : "", style: "left:" + left + "px;top:" + top + "px;width:" + wide + "px;height:" + tall + "px" });
      g.addEventListener("mousedown", function (e) { e.preventDefault(); }); // the caret stays in its cell
      g.addEventListener("click", function () { run(g); });
      ov.appendChild(g);
    };
    each(t.rows[0].cells, function (c, k) {
      var r = rectOf(c);
      grip("is-col", T.colMenu + " " + (k + 1), "", r.x * SC + 2, b.y * SC - 19, Math.max(6, r.w * SC - 4), 10, function (g) { kit.menu(g, columnItems(t, k)); });
      if (k === n - 1) return;
      var line = h("div", { "class": "sl-coledge", style: "left:" + (r.x + r.w) * SC + "px;top:" + b.y * SC + "px;height:" + b.h * SC + "px" });
      line.addEventListener("pointerdown", function (e) {
        if (e.button !== 0) return;
        e.preventDefault(); e.stopPropagation();
        var x0 = e.clientX, shares = columnShares(t), was = snap(), both = shares[k] + shares[k + 1], moved = false;
        kit.holdPress(null, e, function (ev) {
          var next = shares.slice(), share = shares[k] + (ev.clientX - x0) / SC / t.offsetWidth * 100, least = Math.min(4, both / 2);
          next[k] = Math.max(least, Math.min(both - least, share)); next[k + 1] = both - next[k];
          writeShares(t, next); moved = true; drawSel();
        }, function () { if (moved) { checkpoint(was); changed(); drawProps(); } });
      });
      ov.appendChild(line);
    });
    each(t.rows, function (tr, r) {
      var at = rectOf(tr);
      grip("is-row", T.rowMenu + " " + (r + 1), "", b.x * SC - 19, at.y * SC + 2, 10, Math.max(6, at.h * SC - 4), function (g) { kit.menu(g, rowItems(t, r)); });
    });
    grip("is-add", T.colAdd, "plus", (b.x + b.w) * SC + 10, b.y * SC, 18, Math.max(18, b.h * SC), function () { changeTable(t, "insertColumn", n); });
    grip("is-add", T.rowAdd, "plus", b.x * SC, (b.y + b.h) * SC + 10, Math.max(18, b.w * SC), 18, function () { changeTable(t, "insertRow", t.rows.length); });
  }
  function setRole(name) {
    restyle(function (t) {
      textEls(t).forEach(function (cell) {
        if (name) cell.setAttribute("data-cell-role", name); else cell.removeAttribute("data-cell-role");
        Object.keys(STYLES.body).forEach(function (prop) { cell.style.setProperty(prop, name ? STYLES[name][prop] : ""); });
      });
    });
  }
  function tableSection(t) {
    if (!plainTable(t)) return section(T.table, [h("p", { "class": "dc-hint", text: T.merged })]);
    var count = function (label, now, insert, remove) {
      return row(label, card.numField(label, { value: String(now), label: label, unit: "", write: function (v) {
        var want = Math.max(1, Math.min(20, R(parseFloat(v)))), first = true;
        if (!isFinite(want) || want === now) { drawProps(); return; }
        var table = trying && !isLocked(t) ? triedTable(t) : t;
        for (var k = now; k !== want; k += want > now ? 1 : -1) { changeTable(table, want > now ? insert : remove, want > now ? k : k - 1); if (!first && !trying) undos.pop(); first = false; } // one undo step for them all
      } }));
    };
    var shares = columnShares(t), role = LOGIC.common(textEls(t).map(function (c) { return c.getAttribute("data-cell-role") || ""; }));
    var header = h("input", { type: "checkbox", checked: headerRow(t.rows[0]) ? "" : null });
    header.addEventListener("change", function () {
      restyle(function () { each(each(t.rows[0].cells, same), function (c) { retag(c, header.checked ? "th" : "td"); }); });
    });
    var widths = h("span", { "class": "dc-sides" }, shares.slice(0, 20).map(function (share, k) {
      return card.numField("width", { value: R(share) + "%", unit: "%", label: T.colWidths + " " + (k + 1), write: function (v) {
        var wanted = parseFloat(v), others = 100 - share;
        if (!isFinite(wanted) || shares.length < 2) { drawProps(); return; }
        wanted = Math.max(4, Math.min(100 - 4 * (shares.length - 1), wanted));
        restyle(function () { writeShares(t, shares.map(function (x, j) { return j === k ? wanted : x * (100 - wanted) / others; })); });
      } });
    }));
    return section(T.table, [count(T.columns, shares.length, "insertColumn", "deleteColumn"), count(T.rows, t.rows.length, "insertRow", "deleteRow"),
      row(T.cellRole, card.menuField(T.cellRole, role, [{ value: "", label: T.styles.cell }].concat(Object.keys(STYLES).map(function (k) { return { value: k, label: T.styles[k] }; })), setRole)),
      row(T.colWidths, widths), row(T.headerRow, header)]);
  }

  // ---- guides: lines across every slide of the deck, kept in deck.json; elements snap to them
  function readGuides(d) {
    return (Array.isArray(d.guides) ? d.guides : []).filter(function (g) { return g && /^[xy]$/.test(g.axis) && isFinite(g.at); }).slice(0, 40).map(function (g) {
      var guide = { axis: g.axis, at: +g.at };
      if (Array.isArray(g.sized) && SIZES.hasOwnProperty(g.sized[0]) && isFinite(g.sized[1])) guide.sized = [g.sized[0], +g.sized[1]];
      return guide;
    });
  }
  function setupText() { return JSON.stringify([guides, guidesCentered, deckSize]); }
  function guideZero(axis) { return guidesCentered ? (axis === "x" ? W : H) / 2 : 0; }
  function guideAt(axis, at) { return R(Math.max(0, Math.min(axis === "x" ? W : H, at))); }
  function changeGuides(change) { checkpoint(); change(); drawSel(); drawProps(); changed(); }
  // What slides.css gives words with no size of their own
  var PLAIN_SIZES = { H1: 96, H2: 64, H3: 44, P: 32, LI: 32 };
  // A resize counts from the size an element was made at, not from what the last resize made of it. While another size is
  // on, that original is in the element's data-sized: {size, was: its attributes there, box: [x, y, w, h] if placed}. What
  // the person changes meanwhile, and only that, is written into it (editedOriginal).
  var SIZED = "data-sized", SIZED_ATTRS = ["style", "data-connector", "data-fit-size", "width", "height"];
  /** Every slide in another size. What was placed keeps its place (its middle, by share of the slide) and gets smaller
   *  where the new slide is, never larger; a layout nobody changed lays itself out anew. */
  function resizeSlides(name) {
    if (name === deckSize) return;
    checkpoint();
    var before = deckSize, originals = slides.map(function (s) { return s.layout && !fileIds[s.id] && serialize(s) === saved.html[s.id] ? [] : originalsOn(s); });
    var guidesWere = guides.map(function (g) { return g.sized && guideIn(g, g.sized, before) === g.at ? g.sized : [before, g.at]; });
    setSize(name);
    slides.forEach(function (s, i) {
      originals[i].forEach(function (o) { writeSized(o.el, o.original, name); });
      drawConnectors(s.sec);
    });
    guides.forEach(function (g, k) {
      g.at = guideIn(g, guidesWere[k], name);
      if (guidesWere[k][0] === name) delete g.sized; else g.sized = guidesWere[k];
    });
    buildRail(); show(cur); changed();
  }
  /** Where a guide set at [size, place] lies in another size. */
  function guideIn(g, set, name) {
    if (set[0] === name) return set[1];
    var side = g.axis === "x" ? 0 : 1, to = SIZES[name][side];
    return R(Math.max(0, Math.min(to, set[1] * to / SIZES[set[0]][side])));
  }
  /** A slide's elements, each with its original: the one it keeps, with what was edited since the last resize. */
  function originalsOn(s) {
    var placed = placedOn(s);
    return [s.sec].concat(elementsOf(s.sec)).filter(function (el) { return !el.closest("[data-deco]") && !(el.parentElement && el.parentElement.closest("[data-connector]")); }).map(function (el) {
      var kept = sizedOf(el), p = placed.filter(function (x) { return x.el === el; })[0];
      if (kept) return { el: el, original: editedOriginal(el, kept, p) };
      var was = {};
      SIZED_ATTRS.forEach(function (a) { if (el.hasAttribute(a)) was[a] = el.getAttribute(a); });
      return { el: el, original: { size: deckSize, was: was, box: p ? [p.x, p.y, p.w, p.h] : null } };
    });
  }
  /** An element's original with what the person changed since the last resize, as it would be at the original's size.
   *  p: where the element is now (placedOn). */
  function editedOriginal(el, kept, p) {
    var untouched = el.cloneNode(false);
    writeSized(untouched, kept, deckSize);
    if (sizeLook(untouched) === sizeLook(el)) return kept;
    var by = resizing(kept.size, deckSize), was = Object.assign({}, kept.was), style = h("div", { style: was.style || "" }).style;
    var box = p && (kept.box ? kept.box.slice() : [0, 0, 0, 0]);
    function styled(prop) {
      var before = untouched.style.getPropertyValue(prop), now = el.style.getPropertyValue(prop);
      // moving an element writes its place and size in whole px (freeze): that alone is no change
      if (/^(left|top|width|height)$/.test(prop) && /px$/.test(before) && /px$/.test(now)) return Math.abs(parseFloat(before) - parseFloat(now)) >= 1;
      return before !== now;
    }
    each(untouched.style, same).concat(each(el.style, same)).forEach(function (prop) {
      if (!styled(prop) || (prop === "font-size" && el.hasAttribute("data-fit-size"))) return; // that size is the box's making
      style.setProperty(prop, timesPx(el.style.getPropertyValue(prop), 1 / by.share), el.style.getPropertyPriority(prop));
    });
    if (box) [["left", "width", p.x / by.across, p.w], ["top", "height", p.y / by.down, p.h]].forEach(function (side, k) {
      var resized = !kept.box || styled(side[1]);
      if (!resized && !styled(side[0])) return;
      if (resized) box[k + 2] = side[3] / by.share;
      box[k] = side[2];
      style[side[0]] = R(box[k] - box[k + 2] / 2) + "px";
    });
    if (style.cssText) was.style = style.cssText;
    SIZED_ATTRS.slice(1).forEach(function (a) {
      var now = el.getAttribute(a), before = untouched.getAttribute(a);
      if (now === before) return;
      if (now == null) { delete was[a]; return; }
      if (a !== "data-connector") { was[a] = /^[\d.]+$/.test(now) ? String(R(now / by.share * 100) / 100) : now; return; }
      var line = LOGIC.parseConnector(now);
      line.width = before && was[a] && LOGIC.parseConnector(before).width === line.width ? LOGIC.parseConnector(was[a]).width : R(line.width / by.share * 10) / 10;
      was[a] = LOGIC.formatConnector(line);
    });
    return { size: kept.size, was: was, box: box };
  }
  /** What a size's slide becomes in another: its width and height, and what is on it (never larger). */
  function resizing(from, to) {
    var across = SIZES[to][0] / SIZES[from][0], down = SIZES[to][1] / SIZES[from][1];
    return { across: across, down: down, share: Math.min(1, across, down) };
  }
  function timesPx(css, by) { return css.replace(/url\([^)]*\)|(-?[\d.]+)px/g, function (all, px) { return px ? R(px * by * 100) / 100 + "px" : all; }); }
  function sizedOf(el) {
    try {
      var kept = JSON.parse(el.getAttribute(SIZED));
      return kept && SIZES.hasOwnProperty(kept.size) && kept.was && typeof kept.was === "object" ? kept : null;
    } catch (e) { return null; }
  }
  /** What a resize writes of an element, to tell an edit since; text shrunk to its box has a size of its own making. */
  function sizeLook(el) {
    var look = el.cloneNode(false);
    if (el.hasAttribute("data-fit-size")) look.style.fontSize = "";
    return [look.style.cssText].concat(SIZED_ATTRS.slice(1).map(function (a) { return el.getAttribute(a); })).join("\n");
  }
  /** An element as its original is in a size: itself at the size it was made at. */
  function writeSized(el, original, name) {
    SIZED_ATTRS.forEach(function (a) { if (typeof original.was[a] === "string") el.setAttribute(a, original.was[a]); else el.removeAttribute(a); });
    el.removeAttribute(SIZED);
    if (original.size === name) return;
    var plain = sizeLook(el), by = resizing(original.size, name), box = original.box;
    if (by.share < 1) shrink(el, by.share);
    if (box) { el.style.left = R(box[0] * by.across - box[2] * by.share / 2) + "px"; el.style.top = R(box[1] * by.down - box[3] * by.share / 2) + "px"; }
    if (sizeLook(el) !== plain) el.setAttribute(SIZED, JSON.stringify(original));
  }
  /** The elements placed on a slide, each with its middle and size, measured on a copy (only the current slide is laid out). */
  function placedOn(s) {
    var holder = h("div", { style: "position:fixed;left:-30000px;top:0;width:" + W + "px;height:" + H + "px" }, [canvasFor(s, 1, false)]);
    document.body.appendChild(holder);
    var copies = holder.querySelector("section").children, out = [];
    Array.prototype.forEach.call(s.sec.children, function (el, i) {
      var copy = copies[i];
      if (el.style.position === "absolute" && el.style.left && el.style.top && !el.hasAttribute("data-deco")) out.push({ el: el, x: copy.offsetLeft + copy.offsetWidth / 2, y: copy.offsetTop + copy.offsetHeight / 2, w: copy.offsetWidth, h: copy.offsetHeight });
    });
    holder.remove();
    return out;
  }
  /** A connector's line, that much thicker or thinner. */
  function scaleLine(el, share) {
    var c = connectorOf(el);
    c.width = Math.max(0.5, R(c.width * share * 10) / 10);
    el.setAttribute("data-connector", LOGIC.formatConnector(c));
  }
  function shrink(el, share) {
    if (!el.style.fontSize && PLAIN_SIZES[el.tagName]) el.style.fontSize = PLAIN_SIZES[el.tagName] + "px";
    if (isConnector(el)) scaleLine(el, share);
    if (el.hasAttribute("style")) el.setAttribute("style", timesPx(el.getAttribute("style"), share));
    ["data-fit-size"].concat(/^(svg|img)$/i.test(el.tagName) ? ["width", "height"] : []).forEach(function (a) {
      if (/^[\d.]+$/.test(el.getAttribute(a) || "")) el.setAttribute(a, R(el.getAttribute(a) * share * 100) / 100);
    });
  }
  function drawGuides(ov) {
    guides.forEach(function (g) {
      var line = h("div", { "class": "sl-rule is-" + g.axis, style: (g.axis === "x" ? "left:" : "top:") + g.at * SC + "px" });
      line.addEventListener("pointerdown", function (e) {
        if (e.button !== 0) return;
        e.preventDefault(); e.stopPropagation();
        var from = g.at, x0 = e.clientX, y0 = e.clientY, was = snap(), k = guides.indexOf(g);
        kit.holdPress(null, e, function (ev) { guides[k].at = guideAt(g.axis, from + (g.axis === "x" ? ev.clientX - x0 : ev.clientY - y0) / SC); drawSel(); },
          function () { if (guides[k] && guides[k].at !== from) { checkpoint(was); drawProps(); changed(); } });
      });
      ov.appendChild(line);
    });
  }
  function guidesSection() {
    var add = iconBtn("plus", T.guideAdd, function () {
      kit.menu(add, [["x", T.guideX, W], ["y", T.guideY, H]].map(function (a) { return { label: a[1], onClick: function () { changeGuides(function () { guides.push({ axis: a[0], at: a[2] / 2 }); }); } }; }));
    });
    var rows = guides.map(function (g, k) {
      var name = g.axis === "x" ? T.guideX : T.guideY, zero = guideZero(g.axis);
      return row(name, [card.numField("guide", { value: g.at - zero + "px", label: name + " " + (k + 1), write: function (v) {
        var at = LOGIC.lengthPx(v, g.axis === "x" ? W : H, 16);
        if (at == null) { drawProps(); return; }
        changeGuides(function () { guides[k].at = guideAt(g.axis, at + zero); });
        return guides[k].at - zero + "px";
      } }), iconBtn("minus", T.remove + ": " + name + " " + (k + 1), function () { changeGuides(function () { guides.splice(k, 1); }); })]);
    });
    rows.unshift(row(T.guideZero, h("span", { "class": "kit-seg", role: "group", "aria-label": T.guideZero }, [[false, T.zeroCorner], [true, T.zeroCenter]].map(function (choice) {
      return h("button", { type: "button", "class": "kit-btn", "aria-pressed": String(guidesCentered === choice[0]), text: choice[1], onclick: function () { if (guidesCentered !== choice[0]) changeGuides(function () { guidesCentered = choice[0]; }); fit(); } });
    }))));
    return section(T.guides, rows, { add: add });
  }

  // ---- rulers: over the slide and at its left, in the slide's px from the zero point; a guide is dragged out of one
  /** Both rulers for the slide's place and size on screen, which they follow when it is zoomed and scrolled. */
  function placeRulers() {
    if (rulersEl.hidden) return;
    var view = viewEl.getBoundingClientRect(), slide = stage.getBoundingClientRect(), left = slide.left - view.left, top = slide.top - view.top, step = LOGIC.rulerStep(SC);
    var drawn = [step, SC, W, H, guidesCentered].join();
    [["x", W, "left:" + left + "px;width:" + slide.width + "px;top:" + Math.max(0, top - RULER) + "px"], ["y", H, "top:" + top + "px;height:" + slide.height + "px;left:" + Math.max(0, left - RULER) + "px"]].forEach(function (side) {
      var ruler = rulers[side[0]], zero = guideZero(side[0]);
      ruler.el.style.cssText = side[2] + ";--minor:" + step / 4 * SC + "px;--major:" + step * SC + "px;--zero:" + zero * SC + "px";
      if (ruler.drawn === drawn) return;
      ruler.drawn = drawn;
      ruler.labels.replaceChildren.apply(ruler.labels, LOGIC.rulerMarks(side[1], step, zero).map(function (mark) {
        return h("span", { "data-at": String(mark.at), style: "--at:" + mark.at * SC + "px", text: String(mark.value) });
      }));
    });
  }
  /** The selection's extent on both rulers, with its values; a label under one of them steps aside. rects: of the selected. */
  function markRulers(rects) {
    if (rulersEl.hidden) return;
    var all = rects.length ? union(rects) : null;
    ["x", "y"].forEach(function (axis) {
      var ruler = rulers[axis], from = all && all[axis], to = all && from + all[axis === "x" ? "w" : "h"], zero = guideZero(axis);
      ruler.span.hidden = !all;
      if (all) {
        ruler.span.style.cssText = "--at:" + from * SC + "px;--long:" + (to - from) * SC + "px";
        ruler.span.firstChild.textContent = R(from - zero); ruler.span.lastChild.textContent = R(to - zero);
        ruler.span.firstChild.hidden = (to - from) * SC < 34; // no room for both
      }
      each(ruler.labels.children, function (label) {
        var at = +label.dataset.at;
        label.hidden = !!all && Math.min(Math.abs(at - from), Math.abs(at - to)) * SC < 34;
      });
    });
  }
  /** A press on a ruler dragged onto the slide leaves a guide there: one step to undo. Let go beside the slide: none. */
  function dragNewGuide(axis, e) {
    if (e.button !== 0 || guides.length >= 40) return;
    e.preventDefault();
    var guide = null, was = snap(), on = false;
    kit.holdPress(null, e, function (ev) {
      var slide = stage.getBoundingClientRect(), at = (axis === "x" ? ev.clientX - slide.left : ev.clientY - slide.top) / SC;
      on = at >= 0 && at <= (axis === "x" ? W : H);
      if (on && !guide) { guide = { axis: axis, at: 0 }; guides.push(guide); }
      if (!on && guide) { guides.splice(guides.indexOf(guide), 1); guide = null; }
      if (guide) guide.at = guideAt(axis, at);
      drawSel();
    }, function () { if (guide) { checkpoint(was); drawProps(); changed(); } });
  }

  // ---- layers: the slide's elements, in their order in its file (a later one lies over an earlier one)
  var openLayers = new WeakMap(), draggedLayer = null;
  function kindOf(el) {
    if (el.tagName === "TABLE") return "table";
    if (el.tagName === "IMG") return "image";
    if (isConnector(el)) return "connector";
    if (el.hasAttribute("data-shape")) return "shape";
    if (el.tagName.toLowerCase() === "svg") return "drawing";
    return hasOwnText(el) || el.matches("p,h1,h2,h3,h4,h5,h6,ul,ol,blockquote") ? "text" : "box";
  }
  function layerKids(el) { return kindOf(el) === "box" ? itemsOf(el) : []; }
  var LAYER_ICONS = { connector: "slConnector", table: "table", image: "image", drawing: "pencil", text: "text", box: "frame" };
  var layersOpen = true; // under "Slide content", the tree's root
  function layersTree() {
    var tree = h("div", { "class": "sl-layers", role: "tree", "aria-label": T.layers });
    var caret = h("span", { "class": "dc-ocaret", html: kit.icon(layersOpen ? "caretDown" : "caretRight") });
    caret.addEventListener("click", function (e) { e.stopPropagation(); layersOpen = !layersOpen; drawProps(); });
    tree.appendChild(h("button", { type: "button", role: "treeitem", "aria-expanded": String(layersOpen), "class": "dc-orow sl-layerroot", onclick: function () { stopEdit(); select([]); } },
      [caret, h("span", { "class": "dc-oicon", html: kit.icon("slide") }), h("b", { text: T.slideContent })]));
    var walk = function (el, depth) {
      var kind = kindOf(el), shape = kind === "shape" && SHAPES.filter(function (s) { return s[0] === el.getAttribute("data-shape"); })[0], kids = layerKids(el), on = sel.indexOf(el) >= 0;
      var open = kids.length > 0 && (openLayers.has(el) ? openLayers.get(el) : sel.some(function (x) { return x !== el && el.contains(x); }));
      var words = (el.innerText || "").replace(/\s+/g, " ").trim() || el.getAttribute("alt") || "", name = shape ? shape[1] : isGroup(el) ? T.kinds.group : T.kinds[kind];
      var locked = isLocked(el), caret = h("span", { "class": "dc-ocaret", html: kids.length ? kit.icon(open ? "caretDown" : "caretRight") : "" });
      if (kids.length) caret.addEventListener("click", function (e) { e.stopPropagation(); openLayers.set(el, !open); drawProps(); });
      var line = h("button", { type: "button", role: "treeitem", "aria-selected": String(on), "aria-expanded": kids.length ? String(open) : null, draggable: "true", "class": "dc-orow" + (on ? " is-on" : ""), style: "padding-left:" + (4 + depth * 14) + "px" },
        [caret, h("span", { "class": "dc-oicon", html: kit.icon(shape ? shape[2] : isGroup(el) ? "bd-group" : LAYER_ICONS[kind] || "shape") }), h("b", { text: words.slice(0, 60) || name })]);
      line.title = name;
      line.addEventListener("click", function (e) { stopEdit(); select(e.shiftKey ? (on ? sel.filter(function (x) { return x !== el; }) : sel.concat([el])) : [el]); });
      line.addEventListener("keydown", function (e) { if (kids.length && (e.key === "ArrowRight" || e.key === "ArrowLeft")) { e.preventDefault(); e.stopPropagation(); openLayers.set(el, e.key === "ArrowRight"); drawProps(); } });
      var item = h("div", { "class": "sl-layer" }, [line, iconBtn(locked ? "lock" : "unlock", (locked ? T.unlock : T.lock) + ": " + (words.slice(0, 40) || name), function () { stopEdit(); toggleLock([el]); }, locked)]);
      line.addEventListener("dragstart", function (e) { draggedLayer = el; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", name); });
      line.addEventListener("dragend", function () { draggedLayer = null; });
      item.addEventListener("dragover", function (e) {
        if (!draggedLayer || draggedLayer === el || draggedLayer.parentElement !== el.parentElement) return;
        e.preventDefault();
        var r = item.getBoundingClientRect();
        item.classList.toggle("is-over", e.clientY < r.top + r.height / 2); item.classList.toggle("is-under", e.clientY >= r.top + r.height / 2);
      });
      item.addEventListener("dragleave", function () { item.classList.remove("is-over", "is-under"); });
      item.addEventListener("drop", function (e) {
        var moving = draggedLayer, after = item.classList.contains("is-under");
        item.classList.remove("is-over", "is-under");
        if (!moving || moving === el || moving.parentElement !== el.parentElement || !changeable([moving]).length) return;
        e.preventDefault();
        checkpoint(); el[after ? "after" : "before"](moving); select([moving]); changed();
      });
      tree.appendChild(item);
      if (open) kids.forEach(function (kid) { walk(kid, depth + 1); });
    };
    if (layersOpen) itemsOf(curSec()).forEach(function (el) { walk(el, 1); });
    return tree;
  }

  // ---- the card: Properties | Animate, over the right of the canvas; in a narrow window a sheet at the foot, with Layers as a tab
  var tab = "props";
  function selKind() { return LOGIC.common(sel.map(kindOf)) || "box"; }
  function drawProps() {
    if (propsEl.hidden || trying) return;
    if (tab === "layers" && !narrow()) tab = "props";
    var tabBtn = function (k, label) { return h("button", { type: "button", role: "tab", "class": "kit-btn", "aria-selected": String(tab === k), "aria-pressed": String(tab === k), text: label, onclick: function () { tab = k; drawProps(); drawTools(); } }); };
    var tabs = h("div", { "class": "dc-tabs", role: "tablist" }, [tabBtn("props", CARD_WORDS.properties)].concat(narrow() ? [tabBtn("layers", T.layers)] : [],
      [tabBtn("animate", T.pAnimate), h("span", { "class": "dc-gap" }), iconBtn("close", T.close, closeCard)]));
    var old = propsEl.querySelector(".dc-pbody"), top = old ? old.scrollTop : 0, layers = propsEl.querySelector(".sl-layers"), layersTop = layers ? layers.scrollTop : 0;
    var body = h("div", { "class": "dc-pbody", role: "tabpanel", "aria-label": { animate: T.pAnimate, layers: T.layers }[tab] || CARD_WORDS.properties }, !curSec() || gridEl ? [] : tab === "animate" ? animateBody() : tab === "layers" ? [layersTree()] : propsBody());
    kit.keepFocus(propsEl, function () { propsEl.replaceChildren(tabs, body); body.scrollTop = top; });
    layers = propsEl.querySelector(".sl-layers");
    if (layers) layers.scrollTop = layersTop;
  }
  /** The layers list scrolled to the selected element's row (the card itself stays where it is). */
  function revealLayer() {
    var layers = propsEl.querySelector(".sl-layers"), line = layers && layers.querySelector(".is-on");
    if (!line) return;
    var list = layers.getBoundingClientRect(), at = line.getBoundingClientRect();
    if (at.top < list.top) layers.scrollTop -= list.top - at.top; else if (at.bottom > list.bottom) layers.scrollTop += at.bottom - list.bottom;
  }
  function propsBody() {
    var sec = curSec(), out = narrow() ? [] : [section(T.layers, function () { return [layersTree()]; }, { fold: "layers", open: true })];
    if (!sel.length) { // nothing selected: the slide itself
      var ground = getComputedStyle(sec).backgroundColor;
      return out.concat(section(T.presentation, [row(T.size, card.menuField(T.size, deckSize, Object.keys(SIZES).map(function (name) { return { value: name, label: T.sizes[name] }; }), resizeSlides))]), rulersShown() && !narrow() ? guidesSection() : [],
        section(T.pSlide, [row(T.pTransition, card.menuField(T.pTransition, sec.getAttribute("data-transition") || "", [["", T.trNone], ["fade", T.trFade], ["push", T.trPush], ["magic", T.trMagic]].map(function (o) { return { value: o[0], label: o[1] }; }), function (v) {
          checkpoint();
          if (v) sec.setAttribute("data-transition", v); else sec.removeAttribute("data-transition");
          drawProps(); changed();
        }))]),
        section(CARD_WORDS.appearance, [row(CARD_WORDS.background, card.colorField("background", null, { value: ground, label: CARD_WORDS.background, write: function (v, live) {
          if (!live) checkpoint();
          sec.style.background = v; drawProps(); changed();
        } }))]));
    }
    var kind = selKind(), el = sel[0], one = sel.length === 1, texty = sel.some(function (x) { return textEls(x).length; });
    // one text, image or table is named by its own section's heading
    var parts = one && !isGroup(el) && /^(text|image|table)$/.test(kind) ? [] : [h("div", { "class": "dc-ptitle", text: (one ? "" : sel.length + " ") + (one && isGroup(el) ? T.kinds.group : T.kinds[kind]) })];
    if (kind === "image" && one) parts.push(imageSection(el));
    if (kind === "table" && one) parts.push(tableSection(el));
    if (texty) {
      var now = styleNow(), styles = styleList(), rows = [row(CARD_WORDS.style, card.menuField(CARD_WORDS.style, now ? now.name : "", [{ value: "", label: CARD_WORDS.custom }].concat(styles.map(function (s) { return { value: s.name, label: s.name }; })),
        function (name) { var s = styles.filter(function (x) { return x.name === name; })[0]; if (s) setStyles(s.css); }))].concat(typeRows());
      if (kind === "text") rows.push(row(T.resize, card.menuField(T.resize, LOGIC.common(sel.map(fitMode)), ["shrink", "none", "grow"].map(function (m) { return { value: m, label: T.fits[m] }; }), setFitMode)));
      parts.push(section(CARD_WORDS.text, rows));
    }
    if (kind === "connector") parts.push(sizeSection(kind), connectorSection(), lineSection());
    else parts.push(sizeSection(kind), layoutSection(el, kind), card.appearanceSection());
    parts.push(card.effectsSection(),
      card.advancedSection((texty ? [["text-decoration-color", "textDecorationColor", T.lineColor], ["font-variant-numeric", "fontVariantNumeric", T.numerals], ["-webkit-text-stroke-width", "webkitTextStrokeWidth", T.strokeWidth, "px"],
        ["-webkit-text-stroke-color", "webkitTextStrokeColor", T.strokeColor]] : []).concat([["filter", "filter", T.filter], ["backdrop-filter", "backdropFilter", T.backdrop], ["transform", "transform", CARD_WORDS.effectNames.transform], ["mix-blend-mode", "mixBlendMode", T.blend]])));
    if (!unlocked(sel).length) parts.forEach(function (part) { part.querySelectorAll("button:not(.dc-sech > [aria-expanded]), input").forEach(function (c) { c.disabled = true; c.title = CARD_WORDS.elLocked; }); });
    return out.concat(parts);
  }
  function writeConnector(change) {
    restyle(function (el) { el.setAttribute("data-connector", LOGIC.formatConnector(Object.assign(connectorOf(el), change))); });
  }
  function sharedLine(key) { return LOGIC.common(sel.map(function (el) { return connectorOf(el)[key]; })); }
  function connectorSection() {
    var menu = function (key, label, words) {
      return row(label, card.menuField(label, sharedLine(key), Object.keys(words).map(function (k) { return { value: k, label: words[k] }; }), function (v) { var change = {}; change[key] = v; writeConnector(change); }));
    };
    return section(T.connector, [menu("towards", CARD_WORDS.direction, T.towards), menu("start", T.lineStart, T.lineEnds), menu("end", T.lineEnd, T.lineEnds), menu("route", T.route, T.routes),
      row(T.lineStyle, card.segField(T.lineStyle, sharedLine("dash"), [["solid", "lineSolid"], ["dashed", "lineDashed"], ["dotted", "lineDotted"]].map(function (d) { return { value: d[0], icon: d[1], label: CARD_WORDS.borders[d[0]] }; }), function (v) { writeConnector({ dash: v }); }))]);
  }
  function lineSection() {
    var width = sharedLine("width");
    return section(CARD_WORDS.appearance, [row(T.lineColor, card.colorField("color", "color", { label: T.lineColor })),
      row(T.lineWidth, card.numField("line-width", { value: width == null ? null : width + "px", label: T.lineWidth, write: function (v) {
        var px = LOGIC.lengthPx(v, W, 16);
        if (px == null) { drawProps(); return; }
        px = Math.round(Math.max(0.5, Math.min(60, px)) * 10) / 10;
        writeConnector({ width: px });
        return px + "px";
      } }))]);
  }
  /** Width or Height given to each selected element (px before its turn): as a drag of its edge, the other side along when its ratio is locked. */
  function sizeTo(prop, v) {
    var across = prop === "width";
    v = Math.max(sel.every(isConnector) ? 0 : across ? 8 : 4, v);
    restyle(function (el) {
      if (isFree(el)) freeze(el); else { el.style.flex = "none"; el.style.boxSizing = "border-box"; }
      var size = sizeOf(el), drawn = rectOf(el), members = membersOf(el), share = v / ((across ? size.w : size.h) || 1), both = !!el.style.aspectRatio;
      if (across || both) el.style.width = R((size.w || 1) * share) + "px"; // a level connector has no height, an upright one no width
      if (!across || both) el.style.height = R((size.h || 1) * share) + "px";
      scaleMembers(members, across || both ? share : 1, !across || both ? share : 1);
      if (isFree(el)) keepOnSlide(el, drawn);
    });
  }
  function sizeSection(kind) {
    // the sizes and places drawn: a padding or the content may ask for more than what was typed
    var field = function (prop, label, valueOf, write) {
      var read = function () { var v = LOGIC.common(sel.map(function (el) { return R(valueOf(el)); })); return v == null ? null : v + "px"; };
      return card.numField(prop, { value: read(), label: label, letter: label.length === 1 ? label : null, write: function (typedValue) {
        var v = LOGIC.lengthPx(typedValue, /^(width|left)$/.test(prop) ? W : H, 16);
        if (v == null) { drawProps(); return; }
        write(v);
        return read();
      } });
    };
    var moveTo = function (axis) {
      return function (v) { restyle(function (el) { freeze(el); moveBy([el], axis === "x" ? v - rectOf(el).x : 0, axis === "y" ? v - rectOf(el).y : 0); }); };
    };
    var rows = [], free = sel.every(isFree), locked = sel.every(function (el) { return el.style.aspectRatio; });
    if (free) rows.push(row(T.place, [field("left", "X", function (el) { return rectOf(el).x; }, moveTo("x")), field("top", "Y", function (el) { return rectOf(el).y; }, moveTo("y"))]));
    rows.push(row(CARD_WORDS.width, field("width", CARD_WORDS.width, function (el) { return sizeOf(el).w; }, function (v) { sizeTo("width", v); })),
      row(CARD_WORDS.height, field("height", CARD_WORDS.height, function (el) { return sizeOf(el).h; }, function (v) { sizeTo("height", v); })));
    if (!/^(text|table|connector)$/.test(kind)) rows.push(row(CARD_WORDS.lockRatio, iconBtn(locked ? "lock" : "unlock", CARD_WORDS.lockRatio, function () {
      restyle(function (el) { var size = sizeOf(el); el.style.aspectRatio = locked ? "" : R(size.w) + " / " + R(size.h); });
    }, locked)));
    if (!free) {
      var sizing = LOGIC.common(sel.map(function (el) { return parseFloat(getComputedStyle(el).flexGrow) > 0 ? "fill" : /px$/.test(el.style.width) || /px$/.test(el.style.height) ? "fixed" : "hug"; }));
      rows.push(row(T.pSizing, card.menuField(T.pSizing, sizing, [["fill", T.szFill], ["hug", T.szHug], ["fixed", T.szFixed]].map(function (o) { return { value: o[0], label: o[1] }; }), function (v) {
        restyle(function (el) {
          if (isFree(el)) return;
          var st = el.style, r = sizeOf(el);
          st.flex = v === "fill" ? "1 1 0" : "none"; st.width = st.height = "";
          if (v === "fixed") { st.boxSizing = "border-box"; st.width = R(r.w) + "px"; if (!isTextBox(el)) st.height = R(r.h) + "px"; }
        });
      })));
    }
    return section(CARD_WORDS.size, rows);
  }
  /** Layout: how a container lays its children out (its direction and gap), and padding and margin. */
  function layoutSection(el, kind) {
    var cs = getComputedStyle(el), rows = [];
    if (kind === "box" && !isGroup(el) && el.children.length) {
      if (cs.display !== "grid") rows.push(row(CARD_WORDS.direction, card.segField(CARD_WORDS.direction, /flex/.test(cs.display) && /^row/.test(cs.flexDirection) ? "row" : "column",
        [{ value: "row", icon: "slArrowR", label: T.dirRow }, { value: "column", icon: "slArrowD", label: T.dirCol }], function (v) { setStyles({ display: "flex", "flex-direction": v }); })));
      rows.push(row(T.pGap, card.numField("gap", { ph: computed("rowGap"), label: T.pGap, write: function (v) {
        setStyles(cs.display === "block" ? { display: "flex", "flex-direction": "column", gap: v } : { gap: v });
      } })));
    }
    return section(CARD_WORDS.layout, rows.concat(card.spaceRows()));
  }
  function imageSection(el) {
    var alt = h("input", { type: "text", value: el.getAttribute("alt") || "", "aria-label": T.altText });
    card.fieldKeys(alt, function () { alt.value = el.getAttribute("alt") || ""; });
    card.givesValue(alt, function () { restyle(function (img) { img.setAttribute("alt", alt.value.trim()); }); });
    return section(T.kinds.image, [h("button", { type: "button", "class": "dc-dd dc-wide", onclick: function () { pickImage(el); } }, [h("span", { text: isImageSlot(el) ? T.imageAdd : T.imageReplace }), h("span", { "class": "dc-lead", html: kit.icon("upload") })]),
      row(T.fit, card.menuField(T.fit, getComputedStyle(el).objectFit, ["cover", "contain", "fill"].map(function (f) { return { value: f, label: T.imageFits[f] }; }), function (f) { setStyles({ "object-fit": f }); })),
      row(T.altText, alt)]);
  }
  /** Scale: the selection by a percentage, its words and a group's members with it. */
  function scaleSel() {
    if (!sel.length || !unlocked(sel).length) { changeable(sel); return; }
    function scaleBy(share) {
      restyle(function (el) {
        var size = sizeOf(el), drawn = rectOf(el), members = membersOf(el), tall = !isTextBox(el) || el.style.height;
        var fonts = textEls(el).map(function (part) { var cs = getComputedStyle(part); return { part: part, px: parseFloat(cs.fontSize) * share, gap: parseFloat(cs.letterSpacing) * share }; });
        if (isFree(el)) freeze(el); else el.style.flex = "none";
        el.style.boxSizing = "border-box"; el.style.width = LOGIC.scaledSize(size.w, share) + "px";
        if (tall) el.style.height = LOGIC.scaledSize(size.h, share) + "px";
        fonts.forEach(function (f) { f.part.style.fontSize = R(f.px * 10) / 10 + "px"; if (f.gap) f.part.style.letterSpacing = R(f.gap * 100) / 100 + "px"; if (f.part.hasAttribute("data-fit-size")) f.part.setAttribute("data-fit-size", R(f.px * 10) / 10); });
        scaleMembers(members, share, share);
        [el].concat(elementsOf(el)).filter(isConnector).forEach(function (line) { scaleLine(line, share); });
        if (isFree(el)) keepOnSlide(el, drawn);
      });
    }
    card.scalePopover(ov.querySelector(".sl-selbox"), scaleBy);
  }

  // ---- Animate: the slide's builds, set by the person
  var BUILD_ATTRS = ["data-build-in", "data-build-out", "data-build-order"];
  function hasBuild(el) { return el.hasAttribute("data-build-in") || el.hasAttribute("data-build-out"); }
  /** The effect an element builds in (or out) with, of those the runtime plays: "" for none, fade for one it doesn't know (as it plays). */
  function buildEffect(el, out) {
    return el.hasAttribute(out ? "data-build-out" : "data-build-in") ? buildOf(el, out).effect : "";
  }
  /** The slide's elements that build, in the order their first build plays. */
  function buildElements(sec) {
    var els = [];
    buildOrder(sec).forEach(function (st) { if (els.indexOf(st.el) < 0) els.push(st.el); });
    return els;
  }
  /** Move el to a place (1-based) among the slide's builds: every build gets its number.
   *  shortcut: one data-build-order per element, so an element's way out then plays right after its way in; a way
   *  out much later would need an order per build in the deck format. */
  function placeBuild(el, position) {
    var others = buildElements(curSec()).filter(function (x) { return x !== el; });
    others.splice(Math.max(0, Math.min(others.length, R(position) - 1)), 0, el);
    others.forEach(function (x, k) { x.setAttribute("data-build-order", String(k + 1)); });
  }
  function writeBuild(el, attr, change) {
    var out = attr === "data-build-out";
    el.setAttribute(attr, LOGIC.formatBuild(Object.assign(buildOf(el, out), change), usualSeconds(out)));
  }
  /** Starts, Duration, Delay and Easing of the selection's way in or out. */
  function timingRows(attr, name, free) {
    var out = attr === "data-build-out", els = sel.filter(function (el) { return el.hasAttribute(attr); });
    var change = function (what) { restyle(function (el) { if (el.hasAttribute(attr)) writeBuild(el, attr, what); }); };
    var now = function (key) { return LOGIC.common(els.map(function (el) { var b = buildOf(el, out); return key === "duration" && b.duration == null ? usualSeconds(out) : b[key]; })); };
    var menu = function (key, label, words) { return row(label, card.menuField(name + ": " + label, now(key), Object.keys(words).map(function (k) { return { value: k, label: words[k] }; }), function (v) { var what = {}; what[key] = v; change(what); })); };
    var seconds = function (key, label) {
      return row(label, card.numField(key, { value: now(key) == null ? null : now(key) + "s", unit: "s", step: 0.1, label: name + ": " + label, write: function (v) {
        var what = {}; what[key] = Math.round(Math.max(0, Math.min(60, parseFloat(v))) * 100) / 100;
        if (isNaN(what[key])) { drawProps(); return; }
        change(what); return what[key] + "s";
      } }));
    };
    var rows = [menu("start", T.aStarts, T.starts), seconds("duration", T.aDuration), seconds("delay", T.aDelay), menu("easing", T.aEasing, T.easings)];
    if (!free) rows.forEach(function (r) { r.querySelectorAll("button, input").forEach(function (c) { c.disabled = true; }); });
    return rows;
  }
  function setBuild(attr, effect) {
    restyle(function (el) {
      if (effect) writeBuild(el, attr, { effect: effect }); else el.removeAttribute(attr);
      if (!hasBuild(el)) el.removeAttribute("data-build-order");
    });
  }
  /** Animation +: an effect for the way in (or, in its own menu, the way out), a row for each one set, the element's place
   *  among the slide's builds; under it the builds in the order they play, a row selecting its element. */
  function animateBody() {
    var free = unlocked(sel).length > 0, effects = Object.keys(T.fx), steps = buildOrder(curSec()), builders = buildElements(curSec()), position = builders.indexOf(sel[0]);
    var choices = function (attr) { return effects.map(function (k) { return { label: T.fx[k], onClick: function () { setBuild(attr, k); } }; }); };
    var add = iconBtn("plus", T.aAdd, free ? function () { kit.menu(add, [{ hint: T.aIn }].concat(choices("data-build-in"), [{ sep: true }, { label: T.aOut, items: choices("data-build-out") }])); } : null);
    var rows = [];
    [["data-build-in", T.aIn, false], ["data-build-out", T.aOut, true]].filter(function (b) { return sel.some(function (el) { return el.hasAttribute(b[0]); }); }).forEach(function (b) {
      var field = card.menuField(b[1], LOGIC.common(sel.map(function (el) { return buildEffect(el, b[2]); })), effects.map(function (k) { return { value: k, label: T.fx[k] }; }), function (k) { setBuild(b[0], k); });
      field.disabled = !free;
      rows.push(row(b[1], [field, iconBtn("minus", T.remove + ": " + b[1], free ? function () { setBuild(b[0], ""); } : null)]));
      rows = rows.concat(timingRows(b[0], b[1], free));
    });
    if (free && sel.length === 1 && position >= 0 && builders.length > 1) rows.push(row(T.aOrder, card.numField("order", { value: String(position + 1), unit: "", label: T.aOrder, write: function (v) {
      if (isFinite(parseFloat(v))) restyle(function (el) { placeBuild(el, parseFloat(v)); }); else drawProps();
    } })));
    if (sel.some(hasBuild)) rows.push(h("button", { type: "button", "class": "kit-btn dc-wide", disabled: !free, text: T.aRemove, onclick: function () { restyle(function (el) { BUILD_ATTRS.forEach(function (a) { el.removeAttribute(a); }); }); } }));
    if (!sel.length) rows.push(h("p", { "class": "dc-hint", text: T.aHint }));
    var list = [], timings = timingsOf(steps);
    groupsOf(steps).forEach(function (group, click) {
      if (!group.length) return;
      var seconds = groupSeconds(group, timings) || 1, share = function (part) { return R(part / seconds * 1000) / 10 + "%"; };
      list.push(h("div", { "class": "kit-combo-h", text: click ? T.starts.click + " " + click : T.starts.open }));
      group.forEach(function (part) {
        var st = steps[part.index], timing = timings[part.index], along = timing.start === "with" || timing.start === "after" ? " · " + T.starts[timing.start] : "";
        list.push(h("button", { type: "button", "class": "dc-orow sl-build" + (sel.indexOf(st.el) >= 0 ? " is-on" : ""), onclick: function () { select([st.el]); } },
          [h("b", { text: (part.index + 1) + ". " + labelOf(st.el).slice(0, 40) }), h("span", { "class": "sl-note", text: T.fx[buildEffect(st.el, st.out)] + along }),
            h("span", { "class": "sl-timeline", "aria-hidden": "true" }, [h("i", { style: "left:" + share(part.at) + ";width:" + share(timing.duration) })])]));
      });
    });
    return [section(T.aSection, rows, { add: add })].concat(steps.length ? [section(T.aList, list, { add: iconBtn("play", T.aPlay, playPreview) })] : []);
  }

  // Right-click on an element: its menu; on the slide's ground: the slide's.
  if (editable) clip.addEventListener("contextmenu", function (e) {
    if (editing || !editable) return;
    var it = itemOf(e.target);
    e.preventDefault();
    if (!it) select([]); else if (sel.indexOf(it) < 0) select([it]);
    var items = it ? elementItems(e.target.closest("td,th")) : [{ icon: "bd-paste", label: T.paste, keys: "Ctrl+V", disabled: !clipboard, onClick: pasteClip },
      { label: T.selectAll, keys: "Ctrl+A", onClick: function () { select(itemsOf(curSec())); } }, { sep: true }, linkItem(cur), { sep: true },
      { icon: "fit", label: T.fitSlide, keys: "Ctrl+0", onClick: function () { setZoom(0); } }];
    var a = h("span", { style: "position:fixed;width:1px;height:1px;left:" + e.clientX + "px;top:" + (e.clientY - 4) + "px" });
    document.body.appendChild(a);
    kit.menu(a, items, function () { a.remove(); });
  });

  // A click beside the slide lets go of the selection: the panel then shows the slide's own properties.
  if (editable) stageWrap.addEventListener("pointerdown", function (e) { if (e.target === stageWrap || e.target === stage) { setPlacing(false); stopEdit(); select([]); } });

  if (!slides.length && !editable) { stage.replaceWith(h("div", { "class": "kit-empty", text: T.empty })); kit.ready(); return; }
  /** An empty deck (opened so, or undone to it): four layouts to start it with, over the deck's own chrome, until one is picked. */
  function offerFirstSlide() {
    clip.replaceChildren();
    viewEl.appendChild(h("div", { "class": "sl-first", role: "region", "aria-label": T.firstSlide }, [
      h("b", { text: T.empty }), h("span", { text: T.firstSlide }),
      layoutGrid(function (def) { addSlide(def, -1); }, [T.lTitle, T.lBullets, T.lImage, T.lBlank].map(function (label) { return LAYOUTS.filter(function (x) { return x.label === label; })[0]; }))]));
  }
  // An earlier version opened from Versions: looked at, not edited (a save would land on no version and be lost);
  // the host's bar over it has Back and Restore.
  if (editable && window.hermes && window.hermes.on) window.hermes.on("versions", function (d) {
    if (!editable || !d || typeof d.shown !== "number" || typeof d.latest !== "number" || d.shown === d.latest) return;
    stopEdit(); setPlacing(false); select([]); closePop(false);
    editable = false;
    insertPill.remove(); rulersEl.remove(); addBtn.remove(); propsBtn.remove(); notesTa.readOnly = true;
    var choice = viewEl.querySelector(".sl-first");
    if (choice) choice.remove();
    statusEl.textContent = T.oldVersion;
    buildRail(); drawChrome(); fit();
  });
  // A link to one slide of the deck (the host reads it off the address).
  if (window.hermes && window.hermes.on) window.hermes.on("goto", function (d) {
    var at = d && slideNamed(String(d.part || ""));
    if (at >= 0 && !pres) { closeGrid(); show(at); }
  });
  if (!slides.length) offerFirstSlide();
  buildRail();
  show(cur);
  drawChrome(); drawProps();
  function relayout() {
    // Layout slides nobody changed follow the theme (the design system's, else the layouts' default look).
    slides.forEach(function (s) {
      if (!s.layout || fileIds[s.id] || serialize(s) !== saved.html[s.id]) return;
      s.sec = clean(window.slideLayout(defs[s.id], deckTheme()), s.id);
      saved.html[s.id] = serialize(s);
    });
    buildRail();
    if (!pres) show(cur);
  }
  /** A design system's tokens as a slide theme: its colors by role (found by name), its fonts. */
  function themeFromDs(ds) {
    var mode = slideTheme = window.dsKit.worn(ds, dsRec);
    document.head.appendChild(h("style", { text: window.dsKit.scoped(ds, "sl-canvas", mode) }));
    var probe = h("div", { "class": "sl-canvas", "data-theme": mode });
    document.body.appendChild(probe);
    var cs = getComputedStyle(probe), toks = ((ds.tokens.color || {}).tokens || []).map(function (t) {
      var v = cs.getPropertyValue("--" + t.name).trim(), c = /^rgba?\(([^)]+)\)/.exec((probe.style.color = "", probe.style.color = v, getComputedStyle(probe).color));
      var p = c ? c[1].split(/[\s,\/]+/).map(Number) : null, mx = p ? Math.max(p[0], p[1], p[2]) : 0, mn = p ? Math.min(p[0], p[1], p[2]) : 0;
      return { name: t.name, usage: String(t.usage || ""), v: v, ok: !!p && (p.length < 4 || p[3] > 0.9), L: p ? (0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]) / 255 : 0, C: (mx - mn) / 255 };
    }).filter(function (t) { return t.ok; });
    dsColors = toks.map(function (t) { return { name: t.name, v: t.v }; });
    try {
      var mdl = window.dsKit.model(ds.tokens);
      dsStyles = [];
      (mdl.type.groups || []).forEach(function (g) { g.styles.forEach(function (st) { dsStyles.push({ st: st, stack: st.family ? mdl.type.families[st.family] : null }); }); });
    } catch (e) { dsStyles = []; }
    function pick(nameRe, usageRe) {
      var t = toks.find(function (x) { return nameRe.test(x.name); }) || (usageRe && toks.find(function (x) { return usageRe.test(x.usage); }));
      return t ? t.v : undefined;
    }
    var dark = /dark|night/i.test(mode);
    var byL = toks.slice().sort(function (a, b) { return a.L - b.L; }), byC = toks.slice().sort(function (a, b) { return b.C - a.C; });
    var bgT = pick(/^(bg|background|surface|canvas|paper|page)/i, /(page|app|slide)?\s*background|the ground/i) || (byL.length ? (dark ? byL[0] : byL[byL.length - 1]).v : undefined);
    var fam = (ds.tokens.type || {}).families || {};
    function font(re) { var k = Object.keys(fam).find(function (x) { return re.test(x); }); return k ? fam[k] : undefined; }
    var th = { mode: mode === "light" ? "light" : mode === "dark" ? "dark" : undefined,
      bg: bgT, surface: pick(/^(surface|card|panel|raised)|-raised$/i, /cards?|raised|panel/i),
      fg: pick(/^(ink|fg|text|foreground|on-?surface)$/i, /^(body )?text|text on/i) || (byL.length ? (dark ? byL[byL.length - 1] : byL[0]).v : undefined),
      muted: pick(/(muted|secondary|subtle|ink-?2|text-?2)/i, /secondary text|muted|captions?/i),
      line: pick(/(line|border|divider|rule)/i, /borders?|dividers?|hairline/i),
      accent: pick(/(accent|brand|primary)$/i, /accent|brand colou?r|primary (action|button)|call to action/i) || (byC[0] && byC[0].C > 0.15 ? byC[0].v : undefined),
      accent2: pick(/(accent-?2|secondary-?accent|highlight)/i, /second(ary)? accent|highlight/i) || (byC[1] && byC[1].C > 0.15 ? byC[1].v : undefined),
      font: font(/^(sans|body|text)/i) || font(/./), headingFont: font(/^(display|heading|serif|head)/i) || font(/^(sans|body)/i) };
    probe.remove();
    if (th.mode === undefined) th.mode = dark ? "dark" : "light"; // themeOf only needs light/dark for its own defaults
    return th;
  }
  var dsReady = null;
  if (!deck.theme && dsRec && window.dsKit) {
    dsReady = window.dsKit.load(dsRec).then(function (ds) {
      if (!ds || !ds.tokens) return;
      dsTheme = themeFromDs(ds);
      relayout();
    }).catch(function () {});
  }
  new ResizeObserver(fit).observe(stageWrap);
  // The next version of the deck opens on the slide this one shows.
  if (!C.thumb && window.hermes && window.hermes.hot) {
    window.hermes.hot.snapshot(function () { return { slide: slides[cur] ? slides[cur].id : null }; });
    window.hermes.hot.ready(function (was) {
      var at = was ? slideNamed(String(was.slide)) : -1;
      if (at > 0 && !cur && !pres) show(at);
    });
  }

  // What is wrong with the slides' layout, for Hermes (layout-check.js): looked at once a version, with the deck's fonts.
  // Its lines go with "ready", which ha_check waits for.
  function fontsLoaded() {
    var families = Object.keys(deck.faces || {}).map(function (k) { return deck.faces[k] && deck.faces[k].family; }).concat(dsTheme ? [dsTheme.font, dsTheme.headingFont] : []).filter(Boolean);
    return Promise.all(families.map(function (family) {
      var name = String(family).split(",")[0].trim().replace(/^["']|["']$/g, "");
      return Promise.all([400, 700].map(function (weight) { return document.fonts.load(weight + ' 40px "' + name.replace(/["\\]/g, "") + '"'); }));
    })).catch(function () {});
  }
  var LAYOUT_LINES = 10, LAYOUT_SLICE_MS = 30, LAYOUT_WAIT_MS = 300; // told in all; a stretch of work; "ready" waits no longer for the rest
  function checkLayouts() {
    // over the window but unseen: the check asks what lies on top at a point, which has an answer only there
    var left = LAYOUT_LINES, at = 0, order = slides.slice(cur).concat(slides.slice(0, cur)), scale = Math.min(innerWidth / W, innerHeight / H);
    return new Promise(function (done) {
      (function some() {
        var from = performance.now();
        while (left > 0 && at < order.length && performance.now() - from < LAYOUT_SLICE_MS) {
          var s = order[at++], canvas = canvasFor(s, scale, false), holder = h("div", { "class": "sl-measure" }, [canvas]);
          document.body.appendChild(holder);
          var lines = window.layoutCheck(canvas, { limit: left });
          holder.remove();
          left -= lines.length;
          lines.forEach(function (line) { console.error("Layout: " + s.id + ": " + line); });
        }
        if (left > 0 && at < order.length) setTimeout(some, 0); else done();
      })();
    });
  }
  function after(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  if (!editable || C.preview || !slides.length) kit.ready();
  else Promise.race([Promise.resolve(dsReady).then(fontsLoaded), after(1000)]).then(function () { return Promise.race([checkLayouts(), after(LAYOUT_WAIT_MS)]); }).then(kit.ready, kit.ready);

  // The gallery's card: a picture of the cover slide, drawn once per version (hermes.preview: no version,
  // not an edit), so the card shows it instead of loading the whole deck. Slides keep their own colours,
  // so one picture serves every theme. Only where the host takes it and none is kept for this version yet.
  if (!C.thumb && !C.preview && window.hermes && typeof window.hermes.preview === "function") {
    setTimeout(function () {
      var ci = cover ? slides.findIndex(function (s) { return s.id === cover; }) : 0;
      var s0 = slides[ci >= 0 ? ci : 0];
      if (!s0) return;
      (function next(ws) {
        if (!ws.length) return;
        rasterize(s0, ws[0] / W).then(function (c) {
          var url = c.toDataURL("image/png");
          if (url.length * 0.75 > 400 * 1024) return next(ws.slice(1));
          return window.hermes.preview(url, C.version);
        }).catch(function () {});
      })([640, 480, 320]);
    }, 1500);
  }
})();
