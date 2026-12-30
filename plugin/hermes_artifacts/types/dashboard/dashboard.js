/* hermes-artifacts Dashboard runtime.
 *
 * Content (the artifact's files):
 *   dashboard.json  {title?, page?: "index.html", params?: {name: default},
 *                    datasets: {<id>: {title, description?, source, updated?: {at, by}, schedule?,
 *                                      staleAfterHours?, fixed?}}}
 *     source: {kind: "file", path: "data/x.csv", format?: "csv"|"tsv"|"json"}
 *           | {kind: "rows", rows: [{...}]}
 *   index.html      the page, mounted into #dash-root; its scripts get `dash` and `d3`.
 *
 * The whole runtime runs inside the artifact's sandboxed frame (opaque origin), so the page's own
 * scripts can't reach Hermes; they still go through a cleanup (no forms, frames, on* handlers,
 * outside scripts) so a page stays a page.
 */
(function () {
  "use strict";
  window.__hermesDefer = true; // the host's "ready" comes from kit.ready(), after the first real render
  // The UI's words in the app's language (hu over en, key by key); messages to Hermes are always English.
  function pickLang(t, l) { var o = {}, k; for (k in t.en) o[k] = t.en[k]; for (k in t[l] || {}) o[k] = t[l][k]; return o; }
  var kit = window.kit, h = kit.h, C = kit.content;
  var spec = kit.json("dashboard.json", null);
  // Numbers and dates as Hermes writes its own (the locale it runs in), unless the dashboard names one (`lang`).
  window.dashLocale = spec && typeof spec.lang === "string" && /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(spec.lang) ? spec.lang : kit.locale(); // else the app's language (never the system's)
  var root = document.getElementById("dash-root");
  var bar = document.getElementById("dash-bar");
  var L = /^hu\b/i.test(kit.content.lang || navigator.language || "") ? "hu" : "en";
  var T = pickLang({
    en: { noHost: "Not connected to Hermes: live data and saving are unavailable.", sources: "Sources",
      exp: "Export", snap: "Snapshot (HTML)", json: "Data and page (JSON)", file: "File", pdf: "PDF, one long page", png: "Picture (PNG)", zip: "Every source (ZIP of CSVs)",
      exporting: "Exporting…", tooLong: "The page is too long for a sharp picture: this one is reduced. The PDF is sharp.", noLib: "This export needs Hermes Desktop",
      kNextTile: "Next / previous tile", kEditTile: "Type over the words, or open the source", kMove: "Move the tile", kValues: "A chart’s values",
      kSort: "Sort by the column, filter by the chart’s value", find: "Find",
      failed: "Failed to load", none: "Nothing on this dashboard yet.",
      bad: "dashboard.json is missing or not valid JSON.", stopped: "This page's code stopped", stale: "Out of date",
      preview: "Result", formula: "Formula",
      saved: "Downloaded", savedNow: "Saved", notmarked: "Nothing on the page links here", rowsN: "rows",
      noBridge: "Live data needs Hermes Desktop",
      askTitle: "This dashboard gets its numbers live", askBody: "It runs these queries through Hermes each time it opens or refreshes:",
      allow: "Allow", decline: "Not now", declined: "Live data was not allowed", waiting: "Waiting for approval",
      query: "Query", refreshSrc: "Refresh this source",
      refreshAll: "Run every live query again", updatedAgo: "Updated", now: "now", refreshing: "Refreshing…", csvOf: "CSV",
      reauthTitle: "Sign in to {s} again", reauthBody: "Its login has expired, so these numbers can't be fetched until you sign in.",
      absentTitle: "{s} is not connected", absentBody: "Connect it in Hermes to fetch these numbers.",
      offTitle: "{s} is turned off", offBody: "Turn it on in Hermes to fetch these numbers.",
      deniedTitle: "Hermes doesn’t let this dashboard reach {s}", deniedBody: "One command in a terminal allows it; Hermes shows it to copy.",
      howAllow: "Show the command",
      affected: "Waiting", signIn: "Sign in", openConnectors: "Open connectors", retry: "Try again",
      editQuery: "Edit query", editHint: "The call's arguments as JSON. Saving makes a new version and runs the changed query.",
      save: "Save", cancel: "Cancel", saving: "Saving…", badJson: "Not valid JSON", conflict: "Changed meanwhile: reload first", loadNewer: "Load the new version", newerQuery: "Hermes changed this query after you began to edit it. Its query now:", useNewer: "Use the new query", keepMine: "Keep my edit", querySaved: "Query saved", askAgain: "Ask me again",
      test: "Test", testing: "Running the test…", testOk: "Test ran: {n} rows in {ms} ms. Nothing is saved until you press Save.",
      testStale: "Edited since the test: test again before saving.", history: "History", historyHint: "Pick one to put it in the editor. Nothing changes until you save.",
      historyNone: "No earlier versions yet.", restored: "Earlier version in the editor. Nothing changes until you save.", you: "You", current: "current", cut: "Rows missing: the answer stopped short of all its rows.",
      hAuto: "Versions are saved automatically as the dashboard is edited.", hNone: "Earlier versions of this dashboard will appear here.",
      hCantRead: "History can’t be read right now. Try again.", loading: "Loading…", hCurrent: "current version", hCreated: "Created the page", hKept: "Your edit, kept beside a newer version", hAgain: "{when} again, after your kept edit",
      hRestored: "Restored the {when} version", hNoChange: "No changes", hAdded: "Added {name}", hRemoved: "Removed {name}", hEditedX: "Edited {name}",
      hEditedPage: "Edited the page", hEditedFilters: "Edited the filters", hEditedTitle: "Edited the title", hEditedLook: "Edited the look",
      hEditedSources: "Edited {n} sources", hEditedFiles: "Edited {n} files", hThePage: "the page", hNSources: "{n} sources", hTheFilters: "the filters",
      hTheTitle: "the title", hTheLook: "the look", hNFiles: "{n} files", hEditedMany: "Edited {things}", and: "and",
      backToHistory: "Back to History", hIsNow: "This is the dashboard as it is now.", hRestore: "Restore", hRestoredToast: "Restored.",
      hRestoreHint: "Restore makes this the dashboard again, as a new version; the versions after it stay in History.",
      hKAdded: "added", hKRemoved: "removed", hKEdited: "edited", hTooMuch: "Too much changed to show line by line.",
      hEarlier: "Showing an earlier version with today’s data.", fullScreen: "Full screen",
      staged: "Added to your message to Hermes. Send it when you’re ready.",
      testIt: "Test without saving", testResult: "Test result", replaceFile: "Replace with a file…", chooseFile: "Choose a .csv, .tsv or .json file.", fileStays: "This file can't be replaced here: only a .csv, .tsv or .json in the data folder can.",
      fileNoRows: "The file has no rows this dashboard can read.", fileReady: "{name}: {n} rows. Save puts it in place of {old}.",
      fileTooBig: "The file is too large to attach. Choose a smaller one.",
      lookCustom: "Custom look", lookDefault: "Default look", lookChange: "Change the design system", adjusted: "Adjusted", style: "Style", resetAll: "Reset all",
      props: "Properties",
      asRecorded: "As recorded", chartColors: "Chart colors", fontDefault: "Default", fontSerif: "Serif", fontMono: "Monospace",
      textSize: "Text size", sizeSmall: "Small", sizeDefault: "Default", sizeLarge: "Large",
      loadNew: "Load new data", refreshOff: "Only by hand", refreshOpen: "On each open", refresh5m: "Every 5 minutes", refresh1h: "Every hour",
      lookMsg: "[dashboard look] The user wants to change this dashboard's look (dashboard.json \"look\"; now: {now}). List the design systems (ha_list type=design-system), offer them and the default look, ask which, then record the chosen one as ha_guide type=dashboard topic=look says.",
      undo: "Undo", redo: "Redo",
      notRefreshed: "Some sources didn’t refresh: their last numbers are shown.", askUpdate: "Ask Hermes to update", staleMsg: "These sources on this dashboard are out of date: {list}. Update them.",
      notExported: "Not exported: {s}. {why}", noAnswer: "It gave no answer in two minutes.", inCircle: "Its formulas read each other, so none of them has a result.", allowFirst: "Allow its query on the dashboard first.",
      didntLoad: "Didn’t load", didntRun: "Didn’t run", unusedTag: "Unused", whyNot: "Why didn’t this load?", whyNotRun: "Why didn’t this run?",
      errorSaid: "What the error said", copyError: "Copy the error", askFix: "Ask Hermes to fix", retryAll: "Retry all",
      someFailed: "Some sources failed to load.", someStale: "Some saved numbers are stale.", seeSources: "See sources", askWhy: "Ask Hermes why",
      backTo: "Back to {s}", hint: "Click a number or a chart to see its source.", nothingUses: "Nothing on this dashboard uses this source.",
      fixMsg: "This dashboard's source “{t}” ({id}) didn’t load. What it said: {m}. Find out why and fix it.",
      whyMsg: "These sources on this dashboard didn’t load: {list}. Find out why and fix what you can.", loaderSpent: "The loader ran for fifteen minutes, so no further call is made.",
      close: "Close", justNow: "Just now", copy: "Copy", copied: "Copied", expand: "Expand", downloadCsv: "Download CSV",
      showMore: "Show more", showLess: "Show less", transform: "Transform", row1: "row", noSources: "This dashboard has no sources.", noArgs: "No arguments.",
      records: "Records", calculations: "Calculations", view: "View", hideTools: "Hide bottom toolbar", aboutSources: "About sources", comment: "Comment", pointer: "Pointer: use the dashboard", edit: "Edit", modes: "Mode", selection: "Selection",
      addTile: "Add tile", kpi: "Figure", chart: "Chart", table: "Table", filter: "Filter", card: "Card", header: "Header", addNoData: "The other tiles need a source: ask Hermes for data",
      newText: "New text", startHint: "Nothing on this dashboard yet. Add a tile, or ask Hermes for one.",
      earlier: "Move earlier", later: "Move later", duplicate: "Duplicate", half: "Half", full: "Full", selectRow: "Select the row", del: "Delete", deleted: "Deleted", tileMenu: "Move, copy, delete (drag to move)",
      byPage: "The page’s code writes this: ask Hermes to change it.", wholePage: "The whole dashboard", notSaved: "Not saved",
      oldVersion: "Earlier version: only to look at",
      noNumbers: "This source has no column of numbers to work with.", notNumbers: "Left out, not numbers: {s}", system: "Design system", pageColor: "Page color", groundNo: "Too dark or too light a page color for this theme",
      corners: "Corners", title: "Title", subtitle: "Subtitle", note: "Note", label: "Label", unit: "Unit", kind: "Kind", dataOf: "Data", source: "Source", field: "Field", xAxis: "X", xLabels: "X labels", yAxis: "Y",
      series: "Series", addSeries: "Add a series", agg: "Summary", aggNone: "None: each row", sort: "Sort", asGiven: "As in the source", limit: "Rows", allRows: "All", format: "Format", values: "Values", auto: "Automatic",
      search: "Search box", columns: "Columns", addColumn: "Add a column", addFilter: "Add a filter", resetButton: "Reset button", inRow: "In this row", textHint: "Type over the text on the page.",
      kinds: { bar: "Bars", line: "Line", area: "Area", hbar: "Horizontal bars", donut: "Donut" },
      aggs: { sum: "Sum", avg: "Average", min: "Smallest", max: "Largest", count: "Count of rows", countDistinct: "Count of different values", first: "First", last: "Last" },
      formats: { int: "Whole number", number: "Number", "number:2": "Two decimals", compact: "Short (1.2K)", percent: "Percent (0–1)", percent100: "Percent (0–100)", "currency:EUR": "Euro", "currency:USD": "US dollar",
        "currency:HUF": "Forint", date: "Date", month: "Month", datetime: "Date and time", text: "As it is" } },
    hu: { noHost: "Nincs kapcsolat a Hermesszel: az élő adatok és a mentés nem érhetők el.", sources: "Források",
      exp: "Exportálás", snap: "Pillanatkép (HTML)", json: "Adatok és oldal (JSON)", file: "Fájl", pdf: "PDF, egy hosszú oldal", png: "Kép (PNG)", zip: "Minden forrás (CSV-k ZIP-ben)",
      exporting: "Exportálás…", tooLong: "Az oldal túl hosszú éles képhez: ez kicsinyített. A PDF éles.", noLib: "Ehhez az exporthoz a Hermes Desktop kell",
      kNextTile: "Következő / előző csempe", kEditTile: "Szöveg átírása vagy a forrás megnyitása", kMove: "Csempe mozgatása", kValues: "Egy diagram értékei",
      kSort: "Rendezés az oszlop, szűrés a diagram értéke szerint", find: "Keresés",
      failed: "Nem töltött be", none: "Ezen a dashboardon még nincs semmi.",
      bad: "A dashboard.json hiányzik, vagy nem érvényes JSON.", stopped: "Az oldal kódja leállt", stale: "Elavult",
      preview: "Eredmény", formula: "Képlet",
      saved: "Letöltve", savedNow: "Mentve", notmarked: "Az oldalon semmi nem hivatkozik rá", rowsN: "sor",
      noBridge: "Az élő adathoz a Hermes Desktop kell",
      askTitle: "Ez a dashboard élőben kéri le a számait", askBody: "Megnyitáskor és frissítéskor ezeket a lekérdezéseket futtatja a Hermesen keresztül:",
      allow: "Engedélyezés", decline: "Most nem", declined: "Az élő adat nincs engedélyezve", waiting: "Jóváhagyásra vár",
      query: "Lekérdezés", refreshSrc: "Ennek a forrásnak a frissítése",
      refreshAll: "Minden élő lekérdezés újrafuttatása", updatedAgo: "Frissítve", now: "most", refreshing: "Frissítés…", csvOf: "CSV",
      reauthTitle: "Jelentkezz be újra: {s}", reauthBody: "Lejárt a bejelentkezés, ezért amíg újra be nem lépsz, ezeket a számokat nem tudja lekérni.",
      absentTitle: "{s} nincs csatlakoztatva", absentBody: "Csatlakoztasd a Hermesben, hogy le tudja kérni ezeket a számokat.",
      offTitle: "{s} ki van kapcsolva", offBody: "Kapcsold be a Hermesben, hogy le tudja kérni ezeket a számokat.",
      deniedTitle: "A Hermes nem engedi, hogy ez a dashboard elérje: {s}", deniedBody: "Egy terminálparancs engedélyezi; a Hermes megmutatja másolásra.",
      howAllow: "Parancs megjelenítése",
      affected: "Erre vár", signIn: "Bejelentkezés", openConnectors: "Kapcsolatok megnyitása", retry: "Újrapróbálás",
      editQuery: "Lekérdezés szerkesztése", editHint: "A hívás argumentumai JSON-ként. A mentés új verziót készít, és lefuttatja a módosított lekérdezést.",
      save: "Mentés", cancel: "Mégse", saving: "Mentés…", badJson: "Nem érvényes JSON", conflict: "Közben megváltozott: előbb töltsd újra", loadNewer: "Az új verzió betöltése", newerQuery: "A Hermes módosította ezt a lekérdezést, mióta szerkeszteni kezdted. Most ez:", useNewer: "Az új lekérdezés kell", keepMine: "Az enyém marad", querySaved: "Lekérdezés elmentve", askAgain: "Kérdezd meg újra", loaderSpent: "A betöltő tizenöt perce fut, ezért több hívást nem indít.",
      test: "Teszt", testing: "Teszt fut…", testOk: "A teszt lefutott: {n} sor, {ms} ms. Mentésig semmi nem változik.",
      testStale: "A teszt óta módosítottad: mentés előtt teszteld újra.", history: "Előzmények", historyHint: "Válassz egyet, és bekerül a szerkesztőbe. Mentésig semmi nem változik.",
      historyNone: "Még nincs korábbi változat.", restored: "Korábbi változat a szerkesztőben. Mentésig semmi nem változik.", you: "Te", current: "jelenlegi", cut: "Hiányzó sorok: a válasz nem adta vissza az összes sort.",
      hAuto: "A verziók maguktól mentődnek, ahogy a dashboard változik.", hNone: "A dashboard korábbi verziói itt jelennek meg.",
      hCantRead: "Az előzmények most nem olvashatók. Próbáld újra.", loading: "Betöltés…", hCurrent: "jelenlegi verzió", hCreated: "Létrehozta az oldalt", hKept: "A szerkesztésed egy újabb verzió mellett", hAgain: "Ismét a korábbi ({when}), a szerkesztésed után",
      hRestored: "Visszaállította a(z) {when} verziót", hNoChange: "Nincs változás", hAdded: "Hozzáadta: {name}", hRemoved: "Eltávolította: {name}", hEditedX: "Módosította: {name}",
      hEditedPage: "Módosította az oldalt", hEditedFilters: "Módosította a szűrőket", hEditedTitle: "Módosította a címet", hEditedLook: "Módosította a megjelenést",
      hEditedSources: "{n} forrást módosított", hEditedFiles: "{n} fájlt módosított", hThePage: "az oldalt", hNSources: "{n} forrást", hTheFilters: "a szűrőket",
      hTheTitle: "a címet", hTheLook: "a megjelenést", hNFiles: "{n} fájlt", hEditedMany: "Módosította {things}", and: "és",
      backToHistory: "Vissza az Előzményekhez", hIsNow: "Ez a dashboard jelenlegi állapota.", hRestore: "Visszaállítás", hRestoredToast: "Visszaállítva.",
      hRestoreHint: "A visszaállítás új verzióként ezt teszi újra a dashboarddá; az utána jövő verziók megmaradnak az Előzményekben.",
      hKAdded: "hozzáadva", hKRemoved: "eltávolítva", hKEdited: "módosítva", hTooMuch: "Túl sok változott ahhoz, hogy soronként mutassa.",
      hEarlier: "Egy korábbi verziót látsz, a mai adatokkal.", fullScreen: "Teljes képernyő",
      staged: "Beírva a Hermesnek szóló üzenetedbe. Küldd el, amikor kész vagy.",
      testIt: "Teszt mentés nélkül", testResult: "A teszt eredménye", replaceFile: "Csere egy fájlra…", chooseFile: "Válassz egy .csv, .tsv vagy .json fájlt.", fileStays: "Ez a fájl itt nem cserélhető: csak a data mappa .csv, .tsv és .json fájljai.",
      fileNoRows: "A fájlban nincs olyan sor, amit a dashboard el tud olvasni.", fileReady: "{name}: {n} sor. A Mentés a(z) {old} helyére teszi.",
      fileTooBig: "A fájl túl nagy a csatoláshoz. Válassz kisebbet.",
      lookCustom: "Egyedi kinézet", lookDefault: "Alapértelmezett kinézet", lookChange: "A dizájnrendszer cseréje", adjusted: "Módosítva", style: "Stílus", resetAll: "Mind vissza",
      props: "Tulajdonságok",
      asRecorded: "Ahogy rögzítve", chartColors: "Diagramszínek", fontDefault: "Alapértelmezett", fontSerif: "Talpas", fontMono: "Rögzített szélességű",
      textSize: "Szövegméret", sizeSmall: "Kicsi", sizeDefault: "Alapértelmezett", sizeLarge: "Nagy",
      loadNew: "Új adatok betöltése", refreshOff: "Csak kézzel", refreshOpen: "Minden megnyitáskor", refresh5m: "5 percenként", refresh1h: "Óránként",
      undo: "Visszavonás", redo: "Újra",
      notRefreshed: "Néhány forrás nem frissült: az utolsó számai látszanak.", askUpdate: "Kérd meg a Hermest, hogy frissítse",
      notExported: "Nem exportálható: {s}. {why}", noAnswer: "Két percen belül nem válaszolt.", inCircle: "A képletei egymást olvassák, így egyiknek sincs eredménye.", allowFirst: "Előbb engedélyezd a lekérdezését a dashboardon.",
      didntLoad: "Nem töltött be", didntRun: "Nem futott le", unusedTag: "Nem használt", whyNot: "Miért nem töltött be?", whyNotRun: "Miért nem futott le?",
      errorSaid: "Amit a hiba mondott", copyError: "A hiba másolása", askFix: "Kérd meg a Hermest, hogy javítsa", retryAll: "Mind újra",
      someFailed: "Néhány forrás nem töltött be.", someStale: "Néhány mentett szám elavult.", seeSources: "Források", askWhy: "Kérdezd meg a Hermest, miért",
      backTo: "Vissza ide: {s}", hint: "Kattints egy számra vagy diagramra, hogy lásd a forrását.", nothingUses: "Ezen a dashboardon semmi nem használja ezt a forrást.",
      close: "Bezárás", justNow: "Épp most", copy: "Másolás", copied: "Kimásolva", expand: "Nagyítás", downloadCsv: "Letöltés CSV-ben",
      showMore: "Több", showLess: "Kevesebb", transform: "Átalakítás", row1: "sor", noSources: "Ennek a dashboardnak nincs forrása.", noArgs: "Nincs argumentum.",
      records: "Rekordok", calculations: "Számítások", view: "Nézet", hideTools: "Alsó eszköztár elrejtése", aboutSources: "A forrásokról", comment: "Megjegyzés", pointer: "Mutató: a dashboard használata", edit: "Szerkesztés", modes: "Mód", selection: "Kijelölés",
      addTile: "Csempe hozzáadása", kpi: "Mutatószám", chart: "Diagram", table: "Táblázat", filter: "Szűrő", card: "Kártya", header: "Fejléc", addNoData: "A többi csempéhez forrás kell: kérj adatot a Hermestől",
      newText: "Új szöveg", startHint: "Ezen a dashboardon még nincs semmi. Adj hozzá egy csempét, vagy kérj egyet a Hermestől.",
      earlier: "Előrébb", later: "Hátrébb", duplicate: "Megkettőzés", half: "Fél", full: "Teljes", selectRow: "A sor kijelölése", del: "Törlés", deleted: "Törölve", tileMenu: "Mozgatás, másolás, törlés (húzva mozgatható)",
      byPage: "Ezt az oldal kódja írja: a módosításához kérd meg a Hermest.", wholePage: "Az egész dashboard", notSaved: "Nincs elmentve",
      oldVersion: "Korábbi verzió: csak megnézhető",
      noNumbers: "Ennek a forrásnak nincs számokból álló oszlopa.", notNumbers: "Kimaradt, mert nem szám: {s}", system: "Dizájnrendszer", pageColor: "Oldalszín", groundNo: "Ehhez a témához túl sötét vagy túl világos oldalszín",
      corners: "Sarkok", title: "Cím", subtitle: "Alcím", note: "Megjegyzés", label: "Felirat", unit: "Mértékegység", kind: "Fajta", dataOf: "Adatok", source: "Forrás", field: "Mező", xAxis: "X", xLabels: "X feliratok", yAxis: "Y",
      series: "Adatsor", addSeries: "Adatsor hozzáadása", agg: "Összesítés", aggNone: "Nincs: minden sor", sort: "Rendezés", asGiven: "Ahogy a forrásban", limit: "Sorok", allRows: "Mind", format: "Formátum", values: "Értékek", auto: "Automatikus",
      search: "Keresőmező", columns: "Oszlopok", addColumn: "Oszlop hozzáadása", addFilter: "Szűrő hozzáadása", resetButton: "Alaphelyzet gomb", inRow: "Ebben a sorban", textHint: "A szöveget az oldalon írhatod át.",
      kinds: { bar: "Oszlop", line: "Vonal", area: "Terület", hbar: "Vízszintes oszlop", donut: "Gyűrű" },
      aggs: { sum: "Összeg", avg: "Átlag", min: "Legkisebb", max: "Legnagyobb", count: "Sorok száma", countDistinct: "Különböző értékek száma", first: "Első", last: "Utolsó" },
      formats: { int: "Egész szám", number: "Szám", "number:2": "Két tizedes", compact: "Rövid (1,2 E)", percent: "Százalék (0–1)", percent100: "Százalék (0–100)", "currency:EUR": "Euró", "currency:USD": "USA-dollár",
        "currency:HUF": "Forint", date: "Dátum", month: "Hónap", datetime: "Dátum és idő", text: "Ahogy van" } }
  }, L);
  kit.degraded(T.noHost); // no host: said once; the page still shows what it has
  window.__hermesEval = Object.assign(window.__hermesEval || {}, { "dash-page/": { strip: true, lines: 2 } }); // the version's script files: errors at their path and line

  var WORDS = Object.assign({}, window.kitCard.words.en, window.kitCard.words[L]), LOGIC = window.dashLogic;
  var editable = !C.thumb && !!spec && !!(window.hermes && window.hermes.save); // by hand, once it is the latest version

  // ------------------------------------------------------------------ data
  var datasets = (spec && spec.datasets) || {};
  var loaders = {}, calcs = {}, cache = {}, used = {}, gen = 0;
  var paramDefaults = (spec && spec.params) || {};
  var params = JSON.parse(JSON.stringify(paramDefaults));
  var drawers = [], errors = [];

  function parseDelimited(text, sep) {
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    var rows = [], row = [], cell = "", q = false, i = 0, c;
    if (text.indexOf('"') < 0) { // no quoted cell: whole lines at a time, many times faster on a large file
      text.split(/\r\n|\r|\n/).forEach(function (line) { if (line !== "") rows.push(line.split(sep)); });
      i = text.length;
    }
    for (; i < text.length; i++) {
      c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += c;
      } else if (c === '"' && cell === "") q = true;
      else if (c === sep) { row.push(cell); cell = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(cell); cell = "";
        if (row.length > 1 || row[0] !== "") rows.push(row);
        row = [];
      } else cell += c;
    }
    if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
    var cols = (rows.shift() || []).map(function (s) { return s.trim(); });
    return { columns: cols, rows: rows.map(function (r) {
      var o = {}; cols.forEach(function (k, j) { o[k] = r[j] === undefined ? null : r[j]; }); return o;
    }) };
  }

  function asTable(v) {
    if (Array.isArray(v)) {
      var cols = [];
      v.forEach(function (r) { if (r && typeof r === "object") Object.keys(r).forEach(function (k) { if (cols.indexOf(k) < 0) cols.push(k); }); });
      return { columns: cols, rows: v };
    }
    if (v && typeof v === "object") {
      if (Array.isArray(v.rows) || Array.isArray(v.data) || Array.isArray(v.results)) {
        var t = asTable(v.rows || v.data || v.results);
        if (Array.isArray(v.columns)) t.columns = v.columns;
        t.meta = v.meta || [];
        return t;
      }
    }
    return { columns: [], rows: [], value: v };
  }

  // ---------------------------------------------------------------- live sources (stored MCP calls)
  var live = {}, liveQueue = [], liveActive = 0, LIVE_MAX = 4;
  function isLive(d) { var k = d && d.source && d.source.kind; return k === "call" || k === "query"; }
  function paramNames(v, out) {
    out = out || {};
    if (typeof v === "string") v.replace(/\{\{\s*([A-Za-z_][A-Za-z0-9_]{0,63})\s*\}\}/g, function (_, n) { out[n] = 1; });
    else if (v && typeof v === "object") Object.keys(v).forEach(function (k) { paramNames(v[k], out); });
    return out;
  }
  function pump() {
    while (liveActive < LIVE_MAX && liveQueue.length) {
      var job = liveQueue.shift();
      liveActive++;
      job().then(function () { liveActive--; pump(); });
    }
  }
  /** The filters' values a stored call takes now. */
  function askedWith(id) { return JSON.stringify(Object.keys(paramNames(datasets[id].source.args || {})).map(function (name) { return params[name]; })); }
  /** Whether a source has numbers to show: its answer, or after a failed run the last one for the same filter values. */
  function hasNumbers(id) { var st = live[id]; return st.status === "ok" || (!!st.stale && st.asked === askedWith(id)); }
  /** mode "live": run the query (open, refresh, filter change). mode "cached": the last answer if
   *  there is one (thumbnails, and the instant paint on open), else a live run. */
  function loadLive(id, mode) {
    var st = live[id] || (live[id] = { status: "loading" });
    if (!window.hermes || !window.hermes.dataset) { st.status = "error"; st.message = T.noBridge; return; }
    if (st.running) { st.again = true; return; }
    st.running = true;
    st.refreshing = hasNumbers(id);
    if (st.status !== "ok" && st.status !== "approval") st.status = "loading";
    liveQueue.push(function () {
      var asked = askedWith(id);
      return window.hermes.dataset.run(id, params, false, C.version, mode === "cached" ? "cached" : "live").catch(function (e) {
        return { status: "error", message: String(e && e.message || e) };
      }).then(function (r) {
        var last = st.status === "ok" || st.stale ? { rows: st.rows, columns: st.columns, answer: st.answer, meta: st.meta, at: st.at, args: st.args, cached: st.cached,
          revalidated: st.revalidated, asked: st.asked, stale: true } : null;
        Object.keys(st).forEach(function (k) { if (k !== "running" && k !== "again") delete st[k]; });
        Object.assign(st, { status: "error", asked: asked }, r);
        if (st.status !== "ok" && st.status !== "approval" && last && last.asked === asked) Object.assign(st, last);
      }).then(function () {
        st.running = false; st.refreshing = false;
        gen++; redraw(); banner();
        if (st.again) { st.again = false; loadLive(id); return; }
        // Opened from the last answer: now the live run, keeping those numbers on screen meanwhile.
        // Not when the dashboard is set to load new data only by hand ("refresh": "off").
        if (st.cached && st.status === "ok" && !C.thumb && !st.revalidated && (spec && spec.refresh) !== "off") { st.revalidated = true; loadLive(id); }
      });
    });
    pump();
  }
  function liveIds() { return Object.keys(datasets).filter(function (id) { return isLive(datasets[id]); }); }
  function refreshLive(changed) {
    liveIds().forEach(function (id) {
      if (changed) {
        var ns = paramNames(datasets[id].source.args || {});
        if (!changed.some(function (k) { return ns[k]; })) return;
      }
      loadLive(id);
    });
  }
  function liveResult(id) {
    var st = live[id];
    if (!st) { loadLive(id, "cached"); st = live[id]; } // instant paint; live follows (thumbnails stop there)
    if (hasNumbers(id)) {
      var t = st.rows ? { columns: st.columns || [], rows: st.rows } : asTable(st.answer);
      return Object.assign({ status: "ok", stale: !!st.stale, meta: st.meta || [] }, t);
    }
    if (st.status === "loading") return { status: "loading" };
    if (st.status === "approval") return { status: "connect", message: T.waiting };
    if (st.status === "declined") return { status: "declined", message: T.declined };
    if (/^(reauth|absent|off|denied)$/.test(st.status)) return { status: st.status, message: st.message };
    return { status: "error", message: st.message || st.status };
  }

  function loadRaw(id) {
    var d = datasets[id];
    if (!d) return { status: "missing", message: "no dataset " + id };
    var s = d.source || {};
    if (isLive(d)) return liveResult(id);
    try {
      if (s.kind === "rows") return Object.assign({ status: "ok" }, asTable(s.rows || []));
      if (s.kind === "file") {
        var text = kit.fileText(s.path);
        if (text == null) return { status: "error", message: "file not in the artifact: " + s.path };
        var fmt = s.format || (/\.tsv$/i.test(s.path) ? "tsv" : /\.json$/i.test(s.path) ? "json" : "csv");
        if (fmt === "json") return Object.assign({ status: "ok" }, asTable(JSON.parse(text)));
        return Object.assign({ status: "ok" }, parseDelimited(text, fmt === "tsv" ? "\t" : ","));
      }
      return { status: "error", message: "unknown source kind " + JSON.stringify(s.kind) };
    } catch (e) {
      return { status: "error", message: String(e && e.message || e) };
    }
  }

  var still = {}; // id -> {input, d, path, format, r}: a static source as last read
  function compute(id) {
    if (calcs[id]) {
      var c = calcs[id], args = [], old = false;
      for (var i = 0; i < c.inputs.length; i++) {
        var r = get(c.inputs[i]);
        if (r.status !== "ok") return { status: r.status === "error" ? "error" : r.status, message: "input " + c.inputs[i] + ": " + (r.message || r.status) };
        old = old || !!r.stale;
        args.push(r.value !== undefined && !(r.rows || []).length ? r.value : (r.rows || []).map(function (o) { return Object.assign({}, o); }));
      }
      try {
        var out = c.fn.apply(null, args);
        var t = Array.isArray(out) ? asTable(out) : { columns: [], rows: [], value: out };
        return Object.assign({ status: "ok", calc: true, stale: old }, t);
      } catch (e) { return { status: "error", message: String(e && e.message || e) }; }
    }
    // A file or inline source gives the same rows until its text changes: read and reshaped once, not
    // on every redraw. (Consumers copy rows before handing them to page code.)
    var d = datasets[id], s = (d && d.source) || {};
    var input = d && !isLive(d) && !loaders[id] ? (s.kind === "file" ? kit.fileText(s.path) : s.kind === "rows" ? s.rows : undefined) : undefined;
    var memo = still[id];
    if (input !== undefined && memo && memo.input === input && memo.d === d && memo.path === s.path && memo.format === s.format) return memo.r;
    var raw = loadRaw(id), stale = !!raw.stale;
    if (raw.status === "ok" && d && (d.rowsAt || d.fields || d.types)) {
      try { raw = reshape(d, raw, live[id] && live[id].answer); }
      catch (e) { raw = { status: "error", message: String(e && e.message || e) }; }
    }
    if (raw.status === "ok" && loaders[id]) raw = loaded(id, raw);
    if (stale) raw = Object.assign({}, raw, { stale: true });
    if (input !== undefined) still[id] = { input: input, d: d, path: s.path, format: s.format, r: raw };
    return raw;
  }

  // ------------------------------------------------------------------ loaders (dash.loader)
  // fn({answer, call, args, read}) may be async: `call(tool, args)` runs another tool of the dataset's
  // connector, `read` has the ready-made readers. It returns rows, {columns, rows, cut} or
  // {data, columns, meta}; throwing fails the source with its words. One identical call follows
  // another at least a second after it began; no call starts after fifteen minutes.
  var loads = {};
  function loadKey(id) {
    var st = live[id];
    return st ? "live:" + (st.at || 0) + ":" + (st.cached ? 1 : 0) + ":" + JSON.stringify(st.args || null).length : "file";
  }
  function asLoaded(out) {
    if (out && typeof out === "object" && !Array.isArray(out) && (Array.isArray(out.data) || Array.isArray(out.rows))) {
      var rows = Array.isArray(out.data) ? out.data : out.rows;
      var t = asTable(rows);
      if (Array.isArray(out.columns) && out.columns.length) t.columns = out.columns.map(String);
      return Object.assign({ status: "ok", meta: Array.isArray(out.meta) ? out.meta : [], cut: !!out.cut }, t);
    }
    return Object.assign({ status: "ok", meta: [] }, asTable(out));
  }
  function loaded(id, raw) {
    var L = loaders[id], key = loadKey(id), rec = loads[id];
    if (rec && rec.key === key && rec.fn === L.fn) return rec.result || { status: "loading" };
    rec = loads[id] = { key: key, fn: L.fn, result: null, calls: [] };
    var st = live[id];
    var answer = st && st.answer !== undefined ? st.answer : raw.value !== undefined ? raw.value : raw.rows;
    var args = (st && st.args) || (datasets[id] && datasets[id].source && datasets[id].source.args) || {};
    var started = Date.now(), last = null;
    var call = async function (tool, a) {
      if (Date.now() - started > 15 * 60 * 1000) throw new Error(T.loaderSpent);
      if (!window.hermes || !window.hermes.dataset || !window.hermes.dataset.call) throw new Error(T.noBridge);
      var sig = String(tool) + JSON.stringify(a || {});
      if (last && last.sig === sig) { var wait = 1000 - (Date.now() - last.at); if (wait > 0) await new Promise(function (r) { setTimeout(r, wait); }); }
      last = { sig: sig, at: Date.now() };
      var r = await window.hermes.dataset.call(id, tool, a || {}, C.version);
      rec.calls.push({ tool: String(tool), ms: r.ms || 0, ok: r.status === "ok" });
      if (r.status !== "ok") throw new Error(r.message || r.status);
      return r.answer;
    };
    var ctx = { answer: answer, call: call, args: JSON.parse(JSON.stringify(args)), rows: raw.rows, columns: raw.columns,
      params: JSON.parse(JSON.stringify(params)) };
    var src = (datasets[id] && datasets[id].source) || {};
    ctx.read = window.dashReads ? window.dashReads({ call: call, args: ctx.args, poll: src.poll || null }) : {};
    var done = function (result) {
      if (loads[id] !== rec) return;
      rec.result = result; gen++; redraw();
    };
    try {
      var out = L.fn(ctx);
      if (!out || typeof out.then !== "function") { rec.result = asLoaded(out); return rec.result; }
      out.then(function (v) { done(asLoaded(v)); }, function (e) {
        done({ status: "error", message: String(e && e.message || e), meta: e && Array.isArray(e.meta) ? e.meta : [] });
      });
    } catch (e) {
      rec.result = { status: "error", message: String(e && e.message || e), meta: e && Array.isArray(e.meta) ? e.meta : [] };
      return rec.result;
    }
    return { status: "loading" };
  }

  function parseMaybe(v) {
    if (typeof v === "string") { var t = v.trim(); if (t[0] === "{" || t[0] === "[") { try { return JSON.parse(t); } catch (e) {} } }
    return v;
  }
  /** rowsAt: "result.results" (JSON strings parsed on the way, MCP content[] unwrapped);
   *  fields: {"title": "title", "url": "contentUrl"} (new name -> source path);
   *  types: {"hours": "number", "day": "date"}. */
  function reshape(d, raw, answer) {
    var base = answer !== undefined ? answer : raw.value !== undefined ? raw.value : raw.rows;
    var rows = raw.rows;
    if (d.rowsAt) {
      var cur = parseMaybe(base);
      if (cur && Array.isArray(cur.content) && cur.content[0] && cur.content[0].text != null) cur = parseMaybe(cur.content[0].text);
      String(d.rowsAt).split(".").filter(Boolean).forEach(function (k) { cur = parseMaybe(cur == null ? cur : cur[k]); });
      if (!Array.isArray(cur)) throw new Error("rowsAt " + d.rowsAt + " is not a list");
      rows = cur;
    }
    if (d.fields) {
      var map = d.fields;
      rows = rows.map(function (r) {
        var o = {};
        Object.keys(map).forEach(function (k) {
          var v = r;
          String(map[k]).split(".").forEach(function (p) { v = v == null ? v : parseMaybe(v)[p]; });
          o[k] = v;
        });
        return o;
      });
    }
    if (d.types) {
      rows = rows.map(function (r) {
        var o = Object.assign({}, r);
        Object.keys(d.types).forEach(function (k) {
          var t = d.types[k], v = o[k];
          if (v == null) return;
          if (t === "number") o[k] = typeof v === "number" ? v : +String(v).replace(/\s/g, "").replace(",", ".");
          else if (t === "date") o[k] = String(v).slice(0, 10);
          else if (t === "month") o[k] = String(v).slice(0, 7);
          else if (t === "text") o[k] = String(v);
        });
        return o;
      });
    }
    return Object.assign({ status: "ok" }, asTable(rows));
  }

  function get(id) {
    used[id] = true;
    if (!cache[id] || cache[id].gen !== gen) {
      cache[id] = { gen: gen, r: { status: "error", message: T.inCircle } }; // what a formula that reads itself on the way gets
      cache[id] = { gen: gen, r: compute(id) };
    }
    return cache[id].r;
  }

  function view(id) {
    var r = get(id);
    var rows = (r.rows || []).map(function (o) { return Object.assign({}, o); });
    return { status: r.status, data: r.value !== undefined && !rows.length ? r.value : rows, rows: rows,
      columns: (r.columns || []).slice(), message: r.message || null, refreshing: !!(live[id] && live[id].refreshing), meta: r.meta || [],
      value: r.value, cut: !!r.cut };
  }
  /** view() without its copy of every row, for the layout's blocks, which only read them. */
  function peek(id) {
    var r = get(id), rows = r.rows || [];
    return { status: r.status, data: r.value !== undefined && !rows.length ? r.value : rows, rows: rows,
      columns: r.columns || [], message: r.message || null, value: r.value };
  }
  /** What went wrong with a source ({status, message}), its last numbers on the page or not; null: nothing. */
  function failureOf(id) {
    var r = cache[id] && cache[id].r, st = live[id];
    if (st && st.stale && st.status !== "loading") return st;
    return r && r.status !== "ok" && r.status !== "loading" ? r : null;
  }

  var scheduled = false;
  var drawFns = {};
  /** Each data-draw="name" holds only its current state; one under [hidden] isn't run (or loaded). */
  function runDraws(only) {
    Object.keys(drawFns).forEach(function (name) {
      if (only && only !== name) return;
      var d = drawFns[name];
      root.querySelectorAll('[data-draw="' + CSS.escape(name) + '"]').forEach(function (el) {
        if (el.closest("[hidden]")) return;
        try {
          if (typeof d === "function") d(el);
          else {
            if (!el.__made) { el.replaceChildren(); el.__made = { v: d.mount ? d.mount(el) : undefined }; }
            if (d.update) d.update(el, el.__made.v);
          }
        } catch (e) {
          pageError(e, d.__file);
          if (typeof d !== "function" && d.unmount && el.__made) { try { d.unmount(el, el.__made.v); } catch (x) {} }
          el.__made = null;
        }
      });
    });
  }
  function redraw() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(function () { scheduled = false; if (pressing) drawLater = true; else drawNow(); });
  }
  // A drawing puts new buttons in: one that lands between a button's down and up would lose its click, so it waits.
  var pressing = false, drawLater = false, panelLater = null;
  function released() { setTimeout(function () { // after the click
    pressing = false;
    if (panelLater) { var drawPanel = panelLater; panelLater = null; drawPanel(); }
    if (drawLater) { drawLater = false; redraw(); banner(); }
  }, 0); }
  window.addEventListener("pointerdown", function (e) { pressing = !!e.target.closest("button"); }, true);
  ["pointerup", "pointercancel", "blur"].forEach(function (type) { window.addEventListener(type, function () { if (pressing) released(); }, true); });
  window.addEventListener("click", function () { pressing = false; }, true); // what the click itself draws does not wait
  function drawNow() {
    syncRefresh();
    drawers.forEach(run);
    runDraws();
    drawn();
  }
  /** What follows every drawing, of the page or of one tile. */
  function drawn() {
    stamp();
    document.querySelectorAll("#dash-root .big").forEach(function (el) { window.dashFitFigure(el); });
    failNotice();
    tickFresh();
    if (srcOpen && !(document.activeElement.matches("input, textarea") && drawer.contains(document.activeElement))) renderSources(); // not under what is typed there
    editor.redrawn();
    finder.refresh();
    offerExports();
    scheduleCheck();
    sendView();
  }
  function run(fn) {
    try { fn(); } catch (e) { pageError(e, fn.__file); }
  }

  var colors = ["--chart-1", "--chart-2", "--chart-3", "--chart-4", "--chart-5", "--chart-6", "--chart-7", "--chart-8"]
    .map(function (v) { return "var(" + v + ")"; });
  var colorValues = function () {
    var cs = getComputedStyle(document.getElementById("dash-main") || document.documentElement); // the look's colours live there
    return colors.map(function (v) { return cs.getPropertyValue(v.slice(4, -1)).trim(); });
  };

  /** The filters were set: the page drawn again, and the live queries that take one of the values that changed run. */
  function paramsChanged(before) {
    function valueOf(all, name) { return JSON.stringify(all[name] == null ? "" : all[name]); }
    var changed = Object.keys(Object.assign({}, before, params)).filter(function (name) { return valueOf(before, name) !== valueOf(params, name); });
    gen++; redraw();
    refreshLive(changed);
  }

  var currentFile = "index.html";
  var dash = {
    data: view,
    onData: function (fn) { fn.__file = currentFile; drawers.push(fn); run(fn); },
    draw: function (name, fn) {
      name = String(name);
      if (fn === undefined) { runDraws(name); return; }
      if (typeof fn !== "function" && !(fn && typeof fn === "object")) return;
      fn.__file = currentFile; drawFns[name] = fn; gen++; redraw();
    },
    calc: function (id, o) {
      if (datasets[id]) throw new Error("calc id " + id + " is a dataset id");
      calcs[id] = { inputs: (o && o.inputs) || [], fn: o.fn, title: o.title || id, description: o.description || "" };
      gen++; redraw();
    },
    loader: function (id, o) { loaders[id] = { fn: o.fn, description: o.description || "" }; gen++; redraw(); },
    refresh: function (id) { if (id && live[id]) loadLive(id); else refreshLive(); gen++; redraw(); },
    params: function () { return JSON.parse(JSON.stringify(params)); },
    setParams: function (next) {
      var before = params;
      params = Object.assign({}, params);
      Object.keys(next || {}).forEach(function (name) {
        var value = next[name];
        if (value === null || value === undefined) delete params[name];
        else if (["string", "number", "boolean"].indexOf(typeof value) >= 0 || Array.isArray(value)) params[name] = value;
      });
      paramsChanged(before);
    },
    resetParams: function () { var before = params; params = JSON.parse(JSON.stringify(paramDefaults)); paramsChanged(before); },
    setLink: function (name) { if (location.protocol !== "data:") try { history.replaceState(null, "", "#" + encodeURIComponent(name || "")); } catch (e) {} },
    // The Visual short engine (short.js): plays the page's chapters with these scene functions.
    short: function (scenes, o) { return window.dashShort ? window.dashShort(dash, scenes || {}, o) : null; },
    colors: colors,
    colorValues: colorValues,
    format: function (n, o) {
      if (n == null || n === "" || isNaN(+n)) return "—";
      return new Intl.NumberFormat(window.dashLocale, o || { maximumFractionDigits: 1 }).format(+n);
    }
  };
  window.dash = dash;

  // ------------------------------------------------------------------ marks
  function stampRoot() {
    var ids = Object.keys(used), any = false, loading = false, bad = false;
    ids.forEach(function (id) { var r = cache[id] && cache[id].r; if (!r) return; any = true; if (r.status === "loading") loading = true; else if (r.status !== "ok") bad = true; });
    var st = loading ? "loading" : bad ? "error" : "";
    if (st) root.setAttribute("data-dash-state", st); else root.removeAttribute("data-dash-state");
  }
  var CONTROL = "a[href], button, input, select, textarea, svg[tabindex], th[tabindex]";
  function stamp() {
    stampRoot();
    var marks = root.querySelectorAll("[data-source]");
    for (var i = 0; i < marks.length; i++) {
      var m = marks[i], ids = (m.getAttribute("data-source") || "").split(/\s+/).filter(Boolean), st = "";
      for (var j = 0; j < ids.length; j++) {
        var r = cache[ids[j]] && cache[ids[j]].r;
        var s = r ? r.status : "loading";
        if (live[ids[j]] && live[ids[j]].refreshing) { st = st || "refreshing"; continue; }
        if (r && r.stale) st = "stale";
        if (/^(error|missing|declined|connect|reauth|absent|off|denied)$/.test(s)) { st = "error"; break; }
        if (s === "loading") st = "loading";
      }
      if (!st && !m.children.length && /^\s*[—-]?\s*$/.test(m.textContent)) st = "empty";
      if (st) m.setAttribute("data-dash-source-state", st); else m.removeAttribute("data-dash-source-state");
      // Data mode marks a short value with a dotted underline and a block with a dotted frame.
      var leaf = !m.children.length && m.textContent.trim().length <= 60 && !(m instanceof SVGElement);
      m.setAttribute("data-dash-mark", leaf ? "text" : "box");
      // In Sources the keyboard reaches every figure; elsewhere only what does something.
      var reached = inSources() && !editor.on() && !m.matches(CONTROL) && !m.querySelector(CONTROL);
      if (reached && !m.hasAttribute("tabindex")) { m.tabIndex = 0; m.__reached = true; }
      else if (!reached && m.__reached) { m.removeAttribute("tabindex"); m.__reached = false; }
    }
  }

  // ------------------------------------------------------------------ page
  var DROP = "script,link,meta,base,form,iframe,frame,frameset,object,embed,portal";
  var errorLog = {}; // name+message -> {kind, name, message, file, count}: what the page's code threw
  function logError(kind, e, file) {
    var name = (e && e.name) || "Error", message = String((e && e.message) || e || "").slice(0, 300);
    var key = kind + "|" + name + "|" + message;
    var rec = errorLog[key] || (errorLog[key] = { kind: kind, name: name, message: message, file: file || undefined, count: 0 });
    rec.count++;
    scheduleCheck();
  }
  function pageError(e, file) {
    logError("stopped", e, file);
    var msg = T.stopped + " (" + (file || "page") + "): " + (e && e.message || e);
    errors.push(msg);
    console.error(msg, e);
    var box = document.querySelector(".dash-err") || root.parentNode.insertBefore(h("div", { "class": "dash-err" }), root);
    box.textContent = errors.slice(-3).join(" · ");
  }

  function mount() {
    var pagePath = (spec && spec.page) || "index.html";
    var html = kit.fileText(pagePath);
    if (editableNow() && html == null && !(spec.layout || []).length) { root.appendChild(startHere()); return; }
    if (spec && Array.isArray(spec.layout) && window.dashLayout) {
      try { redrawBlock = window.dashLayout(spec.layout, root, { read: peek, title: sourceTitle, openSource: showSourceOf, retry: function (id) { if (live[id]) loadLive(id); redraw(); }, approve: function (id) { approveSources([id]); } }); } catch (e) { pageError(e, "layout"); }
      if (html == null) { stamp(); return; }
      var extra = h("div", { "class": "c-page c-custom" });
      root.appendChild(extra);
      mountHtml(html, pagePath, extra);
      return;
    }
    if (html == null) { root.appendChild(h("div", { "class": "kit-empty", text: T.none })); return; }
    mountHtml(html, pagePath, root);
  }
  var redrawBlock = null; // one block of the layout drawn again alone (components.js)
  /** Nothing on it yet: how to start. */
  function startHere() {
    var add = kit.labelled(kit.button(T.addTile, "plus", function () { kit.menu(add, editor.addItems()); }, T.addTile), T.addTile);
    var ask = window.hermes.send ? kit.labelled(kit.button(WORDS.ask, "sparkle", editor.ask, WORDS.ask), WORDS.ask) : null;
    return h("div", { "class": "kit-empty dash-start", "data-comment-off": "" }, [h("p", { text: T.startHint }), h("div", { "class": "src-actions" }, [add, ask])]);
  }

  var pageSource = null; // index.html's own elements, as the file has them
  var ownPage = false; // index.html with its scripts, which may count on a drawing after all of them ran
  function mountHtml(html, pagePath, into) {
    ownPage = true;
    var tpl = document.createElement("template");
    tpl.innerHTML = html;
    var frag = tpl.content, scripts = [], styles = [];
    if (editable) { // each element knows its own in the file, where an edit of it is written
      pageSource = document.createElement("template");
      pageSource.innerHTML = html;
      var kept = pageSource.content.querySelectorAll("*");
      frag.querySelectorAll("*").forEach(function (el, i) { el.__source = kept[i]; });
    }
    frag.querySelectorAll("link[rel~=stylesheet]").forEach(function (l) {
      var css = kit.fileText(l.getAttribute("href") || "");
      if (css != null) styles.push(css);
    });
    frag.querySelectorAll("style").forEach(function (s) { styles.push(s.textContent); s.remove(); });
    frag.querySelectorAll("script").forEach(function (s) {
      var type = (s.getAttribute("type") || "").toLowerCase();
      if (type && !/javascript|^module$/.test(type)) return;
      var src = s.getAttribute("src");
      if (src) { var t = kit.fileText(src); if (t != null) scripts.push({ file: src, code: t }); }
      else scripts.push({ file: pagePath, code: s.textContent, inline: true });
    });
    frag.querySelectorAll(DROP).forEach(function (n) { n.remove(); });
    var all = frag.querySelectorAll("*");
    for (var i = 0; i < all.length; i++) {
      var attrs = all[i].attributes;
      for (var j = attrs.length - 1; j >= 0; j--) {
        var a = attrs[j].name;
        if (kit.unsafeAttribute(all[i], a, attrs[j].value)) all[i].removeAttribute(a);
      }
    }
    // Images and other media named by path come from the artifact's files.
    frag.querySelectorAll("[src]").forEach(function (n) {
      var u = kit.fileUrl(n.getAttribute("src"));
      if (u) n.setAttribute("src", u);
    });
    if (styles.length) document.head.appendChild(h("style", { "data-page": "", text: styles.join("\n") }));
    into.replaceChildren(frag);
    scripts.forEach(function (s) {
      currentFile = s.file;
      // A script file of the version is named dash-page/<path> (the bridge reports its errors there, past the 2 lines
      // of new Function header); a page's inline script is dash-inline/<page>: its lines are not the page's.
      try { new Function("dash", "d3", "(function(){" + s.code + "\n}).call(this);\n//# sourceURL=" + (s.inline ? "dash-inline/" : "dash-page/") + s.file)(dash, window.d3); }
      catch (e) { pageError(e, s.file); }
    });
    currentFile = "index.html";
    stamp();
    var named = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (named) named.scrollIntoView();
  }

  window.addEventListener("error", function (e) {
    var pf = e.filename && /dash-(?:page|inline)\/(.*)$/.exec(e.filename);
    if (pf) pageError(e.error || e.message, pf[1]);
    else logError("error", e.error || e.message);
  });
  window.addEventListener("unhandledrejection", function (e) { logError("rejection", e.reason); });

  var lastW = null; // the width the page was last drawn at; none yet
  kit.onResize(root, function () { var w = root.clientWidth; if (w !== lastW) { lastW = w; redraw(); } });
  // A font that arrives after the first drawing (a look's web font, the host's theme font) changes every text's
  // box: the charts are drawn again around the real ones (a bar's value kept off its target line: fitValues).
  if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener("loadingdone", function () { gen++; redraw(); });
  if (kit.hostTheme) { var themeFont = getComputedStyle(document.documentElement).getPropertyValue("--font-sans");
    kit.hostTheme(function () { requestAnimationFrame(function () { // after a look has put its own font back (design.js)
      var f = getComputedStyle(document.documentElement).getPropertyValue("--font-sans"); if (f !== themeFont) { themeFont = f; gen++; redraw(); } }); }); }

  // ------------------------------------------------------------------ edits: what they change is C.files, saved as they go
  var OPENED = ".dc-pop, .kit-menu, .kit-combo-pop"; // what a control opens
  var savedFiles = Object.assign({}, C.files), undos = [], redos = [], stepName = null, stepAt = 0;
  function editableNow() { return editable && shownVersion === latestVersion; }
  function snapshotOf() { return { files: Object.assign({}, C.files), chosen: editor.chosen() }; }
  /** Writes the changed layout and settings ("spec") or index.html ("page"): one undo step, which changes of the same
   *  name go on in while they follow each other. */
  function commit(kind, name) {
    var pagePath = spec.page || "index.html", files = {};
    if (kind === "page") files[pagePath] = pageSource.innerHTML; else files["dashboard.json"] = JSON.stringify(spec, null, 2);
    commitFiles(files, name);
  }
  function commitFiles(files, name) {
    if (!name || name !== stepName || Date.now() - stepAt > 1500) {
      undos.push(snapshotOf());
      if (undos.length > 100) undos.shift();
    }
    stepName = name || null; stepAt = Date.now(); redos.length = 0;
    kit.undoToastGone();
    Object.keys(files).forEach(function (path) { if (files[path] == null) delete C.files[path]; else C.files[path] = files[path]; });
    saves.changed();
  }
  function step(back) {
    keepLook();
    var from = back ? undos : redos, to = back ? redos : undos;
    if (!from.length || !editableNow()) return;
    kit.undoToastGone();
    var typedPlace = editor.typedPlace(), next = from.pop();
    editor.stopTyping();
    to.push(snapshotOf());
    C.files = Object.setPrototypeOf(next.files, null); stepName = null;
    spec = JSON.parse(C.files["dashboard.json"]);
    datasets = spec.datasets || {}; paramDefaults = spec.params || {};
    DK.wear(spec.look || null);
    editor.choose(next.chosen);
    remount();
    saves.changed();
    editor.typeAgain(typedPlace);
    drawProps();
  }
  function undoToast(words) {
    var made = undos[undos.length - 1];
    kit.undoToast(words, T.undo, function () { keepLook(); if (undos[undos.length - 1] === made) step(true); });
  }
  function changedFiles(whole, tried) {
    var now = Object.assign({}, C.files, tried), files = {};
    Object.keys(now).forEach(function (path) { if (now[path] !== savedFiles[path]) files[path] = now[path]; });
    Object.keys(savedFiles).forEach(function (path) { if (!(path in now)) files[path] = null; });
    return { files: files, base: whole, landed: function () { savedFiles = now; } };
  }
  // While a field's value is tried out (typedFiles): the look and the words it would leave. Its write then changes nothing else.
  var trying = null, TRIED_MAX = 500000; // characters: of a longer file the host holds nothing (UNSENT_MAX in bridge.js), so it is not worked out
  /** What puts back the settings of these blocks as they are now, in their order. */
  function blocksAsNow(blocks) {
    var kept = [];
    (function keep(value) {
      if (!value || typeof value !== "object") return;
      if (!Array.isArray(value)) kept.push([value, Object.assign({}, value)]);
      Object.keys(value).forEach(function (key) { keep(value[key]); });
    })(blocks);
    return function () {
      kept.forEach(function (entry) {
        var now = entry[0], was = entry[1], keys = Object.keys(was);
        if (keys.length === Object.keys(now).length && keys.every(function (key) { return now[key] === was[key]; })) return;
        Object.keys(now).forEach(function (key) { delete now[key]; });
        Object.assign(now, was);
      });
    };
  }
  /** What differs from what is saved, with what leaving the field in use would write (its giveTyped) and the look not kept
   *  yet: for a window that goes without a last word. The page, its undo steps and its queries know nothing of it. */
  function typedFiles(whole) {
    var field = document.activeElement, given = field && field.giveTyped && field.value !== field.defaultValue, tried = {};
    if (!editableNow() || !(given || lookDraft) || C.files["dashboard.json"].length > TRIED_MAX) return changedFiles(whole);
    var putBack = blocksAsNow(spec.layout), before = JSON.stringify([spec.layout, spec.look]), next = Object.assign({}, spec);
    trying = { look: lookDraft, page: null };
    try {
      if (given) field.giveTyped();
      if (trying.look) { if (Object.keys(trying.look).length) next.look = trying.look; else delete next.look; }
      if (trying.page != null) tried[spec.page || "index.html"] = trying.page;
      if (JSON.stringify([next.layout, next.look]) !== before) tried["dashboard.json"] = JSON.stringify(next, null, 2);
    } finally { trying = null; putBack(); }
    return changedFiles(whole, tried);
  }
  /** Words of the page (edit.js) as a field tried out would leave them. */
  function tryWords(words, value) {
    if (words.kind === "spec") { words.write(value); return; }
    var was = Array.from(words.source.childNodes);
    words.source.innerHTML = value;
    trying.page = pageSource.innerHTML;
    words.source.replaceChildren.apply(words.source, was);
  }
  function showStatus(kind) {
    statusEl.textContent = kind === "saving" ? T.saving : kind === "saved" ? T.savedNow : kind === "failed" || kind === "stopped" ? T.notSaved : "";
    saveBtn.hidden = kind !== "failed"; // stopped (changed meanwhile): the newer version loads, no Save to press
    if (kind === "saved") setTimeout(function () { if (statusEl.textContent === T.savedNow) statusEl.textContent = ""; }, 2000);
  }
  var afterSave = []; // what waits for the page's own edits to be saved first
  function onceSaved(run) { if (!saves.pending()) run(); else { afterSave.push(run); saves.save(); } }
  function filterUsed(param) {
    return (spec.layout || []).some(function (b) { return b.type === "filters" && (b.items || []).some(function (f) { return f.param === param || f.to === param; }); }) ||
      Object.keys(datasets).some(function (id) { return paramNames((datasets[id].source || {}).args || {})[param]; });
  }
  /** A filter is gone: what followed it shows everything, unless a query or another filter still has its name. */
  function dropFilter(filter) {
    [filter.param, filter.to].forEach(function (param) {
      if (!param || filterUsed(param)) return;
      LOGIC.dropParam(spec.layout, param);
      if (spec.params) delete spec.params[param];
      delete params[param];
    });
  }

  // ------------------------------------------------------------------ chrome
  var srcOpen = false, picked = null, drawer = null;

  function ago(at) {
    if (!at) return "";
    var t = typeof at === "number" ? at * (at < 1e12 ? 1000 : 1) : Date.parse(at);
    if (isNaN(t)) return String(at);
    var s = (Date.now() - t) / 1000;
    if (s < 3600) return Math.max(1, Math.round(s / 60)) + " min";
    if (s < 86400) return Math.round(s / 3600) + " h";
    return kit.date(t);
  }
  function isStale(d) {
    if (!d.staleAfterHours || !d.updated || !d.updated.at) return false;
    var t = Date.parse(d.updated.at);
    return !isNaN(t) && Date.now() - t > d.staleAfterHours * 3600e3;
  }

  /** A source's answer as a table: a single value is its one row. */
  function tableOf(r) {
    if (r.value === undefined || (r.rows || []).length) return r;
    return asTable([r.value && typeof r.value === "object" && !Array.isArray(r.value) ? r.value : { value: r.value }]);
  }
  function csvOf(r) { return "\ufeff" + LOGIC.separated(tableOf(r), ","); }

  function table(r, hit, full) {
    var cols = r.columns && r.columns.length ? r.columns : Object.keys((r.rows || [])[0] || {});
    var t = h("table");
    t.appendChild(h("tr", {}, cols.map(function (c) { return h("th", { "class": hit && hit.field === c ? "hit" : null, text: c }); })));
    (r.rows || []).slice(0, full ? 5000 : 200).forEach(function (o, i) {
      var rowHit = hit && (hit.row === i || (hit.where && hit.where.every(function (kv) { return String(o[kv[0]]) === kv[1]; })));
      t.appendChild(h("tr", {}, cols.map(function (c) {
        var v = o[c];
        return h("td", { "class": rowHit && (!hit.field || hit.field === c) ? "hit" : null, text: v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v) });
      })));
    });
    return h("div", { "class": "src-table" }, [t]);
  }

  function marked(id) { return !!root.querySelector('[data-source~="' + CSS.escape(id) + '"]'); }
  /** What a source feeds on the page: its own marks and those of every formula built on it. Shown while its
      row is under the pointer and while it is open; a rule, not a class, so a redraw of the page keeps it. */
  var fedStyle = null;
  function showFed(id) {
    if (!fedStyle) { fedStyle = document.createElement("style"); document.head.appendChild(fedStyle); }
    if (!id || document.documentElement.hasAttribute("data-dash-export")) { if (fedStyle.textContent) fedStyle.textContent = ""; return; }
    var ids = {}, grew = true;
    ids[id] = 1;
    while (grew) {
      grew = false;
      Object.keys(calcs).forEach(function (k) {
        if (!ids[k] && (calcs[k].inputs || []).some(function (i) { return ids[i]; })) { ids[k] = 1; grew = true; }
      });
    }
    var sel = Object.keys(ids).map(function (k) { return '#dash-root [data-source~="' + CSS.escape(k) + '"]'; }).join(", ");
    var css = sel + " { outline: 2px solid var(--color-accent) !important; outline-offset: 4px; border-radius: 4px;" +
      " background: color-mix(in srgb, var(--color-accent) 10%, transparent); text-decoration: none !important; }";
    if (fedStyle.textContent !== css) fedStyle.textContent = css; // an unchanged rule: no restyle of the page
  }

  // Sources panel: a flat list (name + kind icon); a source opens in place
  // with a back arrow, how fresh it is, its description, and one open section at a time (Query /
  // Transform / Formula / Result).
  var openSec = {}; // source id -> open section
  var descOpen = {}, codeOpen = {};
  function kindIcon(id) {
    if (calcs[id]) return "braces";
    var d = datasets[id] || {};
    return isLive(d) ? "data" : d.source && d.source.kind === "file" ? "file" : "braces";
  }
  function sourceTitle(id) { var d = datasets[id] || calcs[id] || {}; return d.title || id; }
  /** How old a source's numbers are: "now", "5 min", "Refreshing…", or "" when nothing says. */
  function ageOf(id) {
    var lv = live[id];
    if (lv && (lv.running || lv.status === "loading")) return T.refreshing;
    var at = lv && lv.at ? lv.at * 1000 : datasets[id] && datasets[id].updated && datasets[id].updated.at ? Date.parse(datasets[id].updated.at) : null;
    if (calcs[id]) {
      var ins = calcs[id].inputs.map(function (k) { return live[k] && live[k].at ? live[k].at * 1000 : null; }).filter(Boolean);
      at = ins.length ? Math.min.apply(null, ins) : Date.now();
    }
    if (!at || isNaN(at)) return "";
    return (Date.now() - at) / 1000 < 60 ? T.now : ago(at);
  }
  function freshOf(id) { var age = ageOf(id); return !age || age === T.refreshing ? age : T.updatedAgo + " " + age; }
  function copyText(text) { kit.copy(text).then(function () { kit.toast(T.copied, 0, "success"); }, function () {}); }
  function iconBtn(icon, title, fn, extra) {
    return h("button", { "class": "src-ib" + (extra ? " " + extra : ""), type: "button", title: title, "aria-label": title, html: kit.icon(icon),
      onclick: function (e) { e.stopPropagation(); fn(e); } });
  }
  /** Code that shows a few lines, a copy button, and "Show more". */
  function codeBlock(key, text) {
    var long = String(text).split("\n").length > 8 || String(text).length > 420;
    var open = !!codeOpen[key];
    var pre = h("pre", { "class": "src-code" + (long && !open ? " clamped" : ""), text: String(text) });
    var kids = [pre, iconBtn("copy", T.copy, function () { copyText(String(text)); }, "src-code-copy")];
    if (long) kids.push(h("button", { "class": "src-more", type: "button", text: open ? T.showLess : T.showMore,
      onclick: function () { codeOpen[key] = !open; renderSources(); } }));
    return h("div", { "class": "src-codebox" }, kids);
  }
  function section(id, key, label, body) {
    var open = openSec[id] === key;
    return h("div", { "class": "src-sec2" + (open ? " open" : "") }, [
      h("button", { "class": "src-sec2-head", type: "button", "aria-expanded": String(open),
        onclick: function () { openSec[id] = open ? null : key; renderSources(); } },
        [h("span", { text: label }), h("span", { "class": "src-caret", html: kit.icon(open ? "caretDown" : "caretRight") })]),
      open ? h("div", { "class": "src-sec2-body" }, body()) : null
    ]);
  }
  function resultView(id, r, full) {
    if (r.status !== "ok") return [h("p", { "class": "src-warn", text: T.failed + ": " + (r.message || r.status) })];
    var isValue = r.value !== undefined && !(r.rows || []).length;
    var all = tableOf(r), rows = all.rows || [];
    var tools = h("div", { "class": "src-tools" }, [
      full ? null : iconBtn("expand", T.expand, function () { expandResult(id); }),
      iconBtn("copy", T.copy, function () { copyText(isValue ? JSON.stringify(r.value, null, 2) : LOGIC.separated(r, "\t")); }),
      iconBtn("download", T.downloadCsv, function () { kit.download(id + ".csv", csvOf(r), "text/csv"); kit.toast(T.saved, 0, "success"); })
    ]);
    var body;
    if (rows.length === 1) {
      var o = rows[0];
      body = h("div", { "class": "src-kv" }, Object.keys(o).map(function (k) {
        var v = o[k];
        return h("div", { "class": "src-kv-row" + (picked && picked.field === k ? " hit" : "") }, [h("div", { "class": "src-kv-k", text: k }),
          h("div", { "class": "src-kv-v", text: v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v) })]);
      }));
    } else body = table(all, picked && picked.id === id ? picked : null, full);
    var foot = [tools, body, h("div", { "class": "src-count", text: rows.length + " " + (rows.length === 1 ? T.row1 : T.rowsN) })];
    if (r.cut) foot.push(h("p", { "class": "src-warn", style: "margin:6px 0 0", text: T.cut }));
    return foot.concat(metaView(id, r.meta));
  }
  /** What the loader returned beside the rows (the SQL that ran, the job): under Result, code copyable. */
  function metaView(id, list) {
    if (!Array.isArray(list) || !list.length) return [];
    return [h("div", { "class": "src-meta-list" }, list.slice(0, 12).map(function (m, i) {
      var v = m && m.value != null ? String(m.value) : "";
      return h("div", { "class": "src-meta-row" }, [h("div", { "class": "src-kv-k", text: String(m && m.label || "") }),
        m && m.type === "code" ? codeBlock(id + ":m" + i, v) : h("div", { "class": "src-kv-v", text: v })]);
    }))];
  }
  var modal = null;
  /** The large result is closed: the focus back on the button that opened it, drawn again since perhaps. -> whether it was open. */
  function closeModal() {
    if (!modal) return false;
    var opener = drawer && drawer.querySelector('.src-ib[aria-label="' + T.expand + '"]');
    modal.remove();
    if (opener) kit.focusBack(opener, modal.keyed);
    modal = null;
    return true;
  }
  function expandResult(id) {
    var keyed = kit.openedByKeys(document.activeElement);
    closeModal();
    var r = cache[id] ? cache[id].r : get(id);
    modal = h("div", { "class": "src-modal", role: "dialog", "aria-modal": "true", "aria-label": sourceTitle(id), onclick: function (e) { if (e.target === modal) closeModal(); } }, [
      h("div", { "class": "src-modal-card" }, [
        h("div", { "class": "src-modal-head" }, [h("b", { text: sourceTitle(id) }), h("span", { style: "flex:1" }),
          iconBtn("close", T.close, closeModal)]),
        h("div", { "class": "src-modal-body", tabindex: "0" }, resultView(id, r, true))
      ])
    ]);
    modal.keyed = keyed;
    modal.addEventListener("keydown", function (e) { kit.tabInside(modal, e); });
    document.body.appendChild(modal);
    kit.focusBack(modal.querySelector("button"), keyed);
  }
  function argInputs(id, d) {
    var args = d.source.args || {};
    var draft = JSON.parse(JSON.stringify(argDraft[id] || args));
    var changed = JSON.stringify(draft) !== JSON.stringify(args);
    var kids = Object.keys(draft).map(function (k) {
      var v = draft[k], was = k in args ? args[k] : v, obj = !!was && typeof was === "object";
      var inp = h(obj ? "textarea" : "input", { "class": "src-arg", spellcheck: "false", rows: obj ? "3" : null });
      inp.value = obj && typeof v !== "string" ? JSON.stringify(v) : v == null ? "" : String(v);
      inp.addEventListener("input", function () {
        var t = inp.value, nv = t;
        if (obj || typeof was === "number" || typeof was === "boolean") { try { nv = JSON.parse(t); } catch (e) { nv = t; } }
        draftBegun(id); draft[k] = nv; argDraft[id] = draft;
        keepDrafts();
      });
      inp.addEventListener("change", renderSources);
      return h("label", { "class": "src-arg-row" }, [h("span", { "class": "src-arg-k", text: k }), inp]);
    });
    if (!kids.length) kids.push(h("p", { "class": "src-meta", text: T.noArgs }));
    var lv = live[id] || {};
    kids.push(h("p", { "class": "src-tool" }, [document.createTextNode((lv.server || d.source.server || d.source.connector || "MCP") + " · "),
      h("code", { text: d.source.tool || "" })].concat(lv.ms != null ? [document.createTextNode(" · " + lv.ms + " ms")] : [])));
    if (changed) kids.push(h("div", { "class": "src-actions" }, [
      kit.labelled(kit.button(T.testIt, "play", function () {
        if (!window.hermes || !window.hermes.dataset || !window.hermes.dataset.test) { kit.toast(T.noBridge); return; }
        argTest[id] = { running: true };
        renderSources();
        window.hermes.dataset.test(id, draft, params).then(function (r) { argTest[id] = r; renderSources(); },
          function (e) { argTest[id] = { status: "error", message: String(e && e.message || e) }; renderSources(); });
      }, T.testIt), T.testIt),
      newerThan(id) ? null : kit.labelled(kit.button(T.save, "", function () { saveArgs(id, draft, function (why) { kit.toast(why, 0, "error"); }); }, T.save), T.save),
      kit.labelled(kit.button(T.cancel, "", function () { dropDraft(argDraft, id); renderSources(); }, T.cancel), T.cancel)
    ]));
    var tr = argTest[id];
    if (changed && tr) {
      kids.push(h("div", { "class": "src-kv-k", style: "margin-top:12px", text: T.testResult }));
      if (tr.running) kids.push(h("p", { "class": "src-meta", text: T.testing }));
      else if (tr.status !== "ok") kids.push(h("p", { "class": "src-warn", style: "margin:4px 0", text: T.failed + ": " + (tr.message || tr.status) }));
      else if (tr.rows) kids.push(table({ columns: tr.columns, rows: tr.rows }, null));
      else kids.push(codeBlock(id + ":test", JSON.stringify(tr.answer, null, 2).slice(0, 4000)));
    }
    return kids;
  }
  // A query's edit that is not saved yet, kept with the dashboard until it is saved or cancelled: the fields' values, the
  // editor's text; draftBase: the query it began from, as JSON.
  var argDraft = {}, textDraft = {}, draftBase = {}, argTest = {}, draftTimer = null, draftsOnTheWay = 0, tooLate = null; // tooLate: the source whose save a newer version refused
  function queryNow(id) { return JSON.stringify(datasets[id].source.args || {}); }
  function draftBegun(id) { if (!(id in draftBase)) draftBase[id] = queryNow(id); }
  function dropDraft(drafts, id) {
    delete drafts[id];
    if (!(id in argDraft) && !(id in textDraft)) delete draftBase[id];
    keepDrafts();
  }
  /** Whether the query changed since the edit of it began. */
  function newerThan(id) { return (id in argDraft || id in textDraft) && id in draftBase && draftBase[id] !== queryNow(id); }
  /** What stands over an edit that may not be saved as it is, with the way on; null: nothing. */
  function newerNotice(id, d) {
    function choice(label, run) { return kit.labelled(kit.button(label, "", run, label), label); }
    if (tooLate === id) return h("div", { "class": "src-fail src-newer", role: "alert" }, [h("b", { text: T.conflict }), h("div", { "class": "src-actions" }, [
      choice(T.loadNewer, function () { // the draft waits in the store; the new version opens at this source (hot, below)
        clearTimeout(draftTimer); draftTimer = 1; storeDrafts();
        toggleSources(false); saves.tell();
        if (window.hermes.history) window.hermes.history.show(null).catch(function () {});
      })])]);
    if (!newerThan(id)) return null;
    return h("div", { "class": "src-fail src-newer", role: "alert" }, [h("b", { text: T.newerQuery }), codeBlock(id + ":n", JSON.stringify(d.source.args || {}, null, 2)), h("div", { "class": "src-actions" }, [
      choice(T.useNewer, function () { editing = null; dropDraft(argDraft, id); dropDraft(textDraft, id); renderSources(); }),
      choice(T.keepMine, function () { draftBase[id] = queryNow(id); keepDrafts(); renderSources(); })])]);
  }
  function keepDrafts() { // while the person types too: a window may go without a last word
    if (!draftTimer) draftTimer = setTimeout(function () {
      if (!draftsOnTheWay) { storeDrafts(); return; }
      draftTimer = null; keepDrafts(); // one after the other: an older one never lands last
    }, 200);
  }
  function storeDrafts() {
    if (!draftTimer) return;
    clearTimeout(draftTimer); draftTimer = null;
    if (!window.hermes || !window.hermes.storage) return;
    draftsOnTheWay++;
    window.hermes.storage.set("drafts", { args: argDraft, text: textDraft, base: draftBase }).catch(function () {}).then(function () { draftsOnTheWay--; });
  }
  if (editable && window.hermes.storage) window.hermes.storage.get("drafts").then(function (kept) {
    argDraft = Object.assign({}, kept && kept.args, argDraft); textDraft = Object.assign({}, kept && kept.text, textDraft);
    draftBase = Object.assign({}, kept && kept.base, draftBase);
    renderSources();
  }).catch(function () {});
  function draftOpen() { return srcOpen && !!picked && (picked.id in argDraft || picked.id in textDraft); }
  /** "Replace with a file…": a CSV, TSV or JSON in place of an attached file, saved as a new version. */
  var picks = {};
  function replaceFile(id, d) {
    // what the server lets a page save (_SAVE_PATHS in api.py)
    if (!/^data\/[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}\.(csv|tsv|json)$/.test(d.source.path)) return [h("p", { "class": "src-meta", text: T.fileStays })];
    var inp = h("input", { type: "file", accept: ".csv,.tsv,.json,text/csv,application/json", hidden: true });
    inp.addEventListener("change", function () {
      var f = inp.files && inp.files[0];
      if (!f) return;
      if (f.size > 8 * 1024 * 1024) { picks[id] = { error: T.fileTooBig }; renderSources(); return; }
      var ext = (f.name.match(/\.(csv|tsv|json)$/i) || [])[1];
      if (!ext) { picks[id] = { error: T.chooseFile }; renderSources(); return; }
      ext = ext.toLowerCase();
      f.arrayBuffer().then(function (bytes) {
        var text, t, given;
        try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
        catch (e) { text = new TextDecoder("windows-1250").decode(bytes); } // as an older Excel saves it
        try {
          given = ext === "json" ? { table: asTable(JSON.parse(text)), text: text } : LOGIC.givenTable(text, ext === "tsv" ? "\t" : ",", parseDelimited);
          t = given.table;
        } catch (e) { t = null; }
        picks[id] = t && (t.rows || []).length ? { name: f.name, ext: ext, text: given.text, n: t.rows.length } : { error: T.fileNoRows };
        renderSources();
      });
    });
    var kids = [inp, h("div", { "class": "src-actions" }, [kit.labelled(kit.button(T.replaceFile, "file", function () { inp.click(); }), T.replaceFile)])];
    var p = picks[id];
    if (p && p.error) kids.push(h("p", { "class": "src-warn", style: "margin:6px 0 0", text: p.error }));
    if (p && p.text && editableNow()) {
      kids.push(h("p", { "class": "src-meta", style: "margin:8px 0 0", text: T.fileReady.replace("{name}", function () { return p.name; }).replace("{n}", p.n).replace("{old}", function () { return d.source.path; }) }));
      kids.push(h("div", { "class": "src-actions" }, [kit.labelled(kit.button(T.save, "", function () {
        var source = spec.datasets[id].source, old = source.path, stem = old.replace(/\.(csv|tsv|json)$/i, ""), path = stem + "." + p.ext, files = {};
        for (var n = 2; path !== old && path in C.files; n++) path = stem + "-" + n + "." + p.ext; // another source's file
        source.path = path;
        if (!Object.keys(spec.datasets).some(function (other) { return (spec.datasets[other].source || {}).path === old; })) files[old] = null;
        if (p.ext !== "csv") source.format = p.ext; else delete source.format;
        spec.datasets[id].updated = { at: new Date().toISOString(), by: "user" };
        files["dashboard.json"] = JSON.stringify(spec, null, 2);
        files[path] = p.text;
        delete picks[id];
        commitFiles(files);
        gen++; drawNow(); renderSources();
      }, T.save), T.save)]));
    }
    return kids;
  }
  /** The query's new arguments, saved by the server (which allows them to run); failed(why) otherwise. What is typed on
   *  meanwhile stays a draft, of the query just saved. */
  function saveArgs(id, args, failed) {
    var sent = JSON.stringify(args), drafts = [argDraft, textDraft], atSave = drafts.map(function (kept) { return JSON.stringify(kept[id]); });
    if (!window.hermes || !window.hermes.dataset || !window.hermes.dataset.edit) { failed(T.noBridge); return; }
    onceSaved(function () {
      window.hermes.dataset.edit(id, JSON.parse(sent), saves.whole()).then(function (r) {
        if (r && r.conflict) { tooLate = id; renderSources(); return; }
        saves.landedOn(r); sameVersion();
        // It is saved already: every state undo can go to has it too.
        undos.concat(redos).map(function (s) { return s.files; }).concat([savedFiles, C.files]).forEach(function (files) {
          var kept = JSON.parse(files["dashboard.json"]);
          takeArgs(kept);
          files["dashboard.json"] = JSON.stringify(kept, null, 2);
        });
        takeArgs(spec);
        function takeArgs(of) { var d = of.datasets && of.datasets[id]; if (d && d.source) { d.source.args = JSON.parse(sent); d.edit = r.edit; } }
        drafts.forEach(function (kept, i) { if (JSON.stringify(kept[id]) === atSave[i]) dropDraft(kept, id); });
        if (id in argDraft || id in textDraft) { draftBase[id] = queryNow(id); keepDrafts(); }
        delete live[id];
        editing = null;
        loadLive(id); // it waits for the person's yes in Hermes' own dialog
        kit.toast(T.querySaved, 0, "success");
        if (!(document.activeElement.matches("input, textarea") && drawer && drawer.contains(document.activeElement))) renderSources(); // not under what is typed there
      }).catch(function (e) { failed(String(e && e.message || e)); });
    });
  }
  function transformOf(id, d) {
    if (loaders[id]) return { desc: loaders[id].description, code: String(loaders[id].fn) };
    var shape = {};
    ["rowsAt", "fields", "types"].forEach(function (k) { if (d[k]) shape[k] = d[k]; });
    return Object.keys(shape).length ? { desc: d.transform || "", code: JSON.stringify(shape, null, 2) } : null;
  }

  /** One dialog in Hermes Desktop for all of them; the answer is given there, not by this click. */
  function approveSources(ids) {
    window.hermes.dataset.approve(ids, C.version)
      .then(function (r) { if (r && r.allowed) { ids.forEach(function (id) { loadLive(id); }); renderSources(); } })
      .catch(function (e) { kit.toast(String(e && e.message || e), 0, "error"); });
  }
  function declineSources(ids) {
    ids.forEach(function (id) { live[id].status = "declined"; window.hermes.dataset.decline(id, C.version).catch(function () {}); });
    gen++; redraw(); banner(); renderSources();
  }
  /** What a source that may not run yet says, and its next step; null for any other. */
  function askOf(id, bad) {
    function action(label, icon, run) { return kit.labelled(kit.button(label, icon, run, label), label); }
    if (bad && /^(connect|approval)$/.test(bad.status)) return { text: T.waiting, actions: [action(T.allow, "data", function () { approveSources([id]); }), action(T.decline, "", function () { declineSources([id]); })] };
    if (bad && bad.status === "declined") return { text: T.declined, actions: [action(T.askAgain, "", function () { loadLive(id); renderSources(); })] };
    return null;
  }

  function renderList() {
    var head = h("div", { "class": "src-head" }, [h("b", { text: T.sources }),
      iconBtn("info", T.aboutSources, function (e) { kit.menu(e.currentTarget, [{ hint: T.hint }]); }), iconBtn("close", T.close, function () { toggleSources(false); })]);
    var ids = Object.keys(datasets).concat(Object.keys(calcs).filter(function (k) { return !datasets[k]; }));
    function item(id) {
      var bad = failureOf(id), ask = askOf(id, bad);
      var unused = !calcs[id] && !used[id] && !marked(id);
      var over = function () { showFed(id); }, away = function () { showFed(picked ? picked.id : null); };
      return h("button", { "class": "src-li", type: "button", onclick: function () { openSource(id); },
        onmouseenter: over, onfocus: over, onmouseleave: away, onblur: away }, [
        h("span", { "class": "src-li-t", text: sourceTitle(id) }),
        ask ? h("span", { "class": "src-tag", text: ask.text }) : bad ? h("span", { "class": "src-tag bad", title: bad.message || bad.status, text: calcs[id] ? T.didntRun : T.didntLoad }) : unused ? h("span", { "class": "src-tag", text: T.unusedTag }) : null,
        bad ? null : h("span", { "class": "src-tag", text: calcs[id] ? rowsSaid(id) : ageOf(id) })
      ]);
    }
    function rowsSaid(id) { // a formula nothing uses has not run: opening it does
      var r = cache[id] && cache[id].r, many = r && r.status === "ok" ? tableOf(r).rows.length : null;
      return many == null ? "" : many + " " + (many === 1 ? T.row1 : T.rowsN);
    }
    var groups = [[T.records, ids.filter(function (id) { return datasets[id]; })], [T.calculations, ids.filter(function (id) { return !datasets[id]; })]];
    var list = h("div", {}, groups.filter(function (g) { return g[1].length; }).map(function (g) {
      return h("section", { "aria-label": g[0] }, [h("h3", { "class": "src-group", text: g[0] }), h("div", { "class": "src-list" }, g[1].map(item))]);
    }));
    var failedIds = ids.filter(function (id) { var bad = failureOf(id); return bad && /^(error|failed|refused|missing)$/.test(bad.status) && isLive(datasets[id] || {}); });
    return [head, failedIds.length ? h("div", { "class": "src-actions", style: "margin:0 16px 6px" }, [kit.labelled(kit.button(T.retryAll, "refresh", function () {
        failedIds.forEach(function (id) { loadLive(id); }); renderSources();
      }), T.retryAll)]) : null,
      ids.length ? list : h("p", { "class": "src-empty", text: T.noSources }),
      refreshRow()];
  }

  // Load new data: how often the live queries run again by themselves, saved with the dashboard.
  function refreshRow() {
    if (C.thumb || !DK || !liveIds().length || !editableNow()) return null;
    var now = DK.refreshSetting(spec.refresh), labels = { off: T.refreshOff, open: T.refreshOpen, "5m": T.refresh5m, "1h": T.refresh1h };
    var btn = kit.labelled(kit.button(labels[now], "", function () {
      kit.menu(btn, Object.keys(DK.REFRESH).map(function (k) {
        return { label: labels[k], on: k === now, onClick: function () {
          if (k === "open") delete spec.refresh; else spec.refresh = k;
          commit("spec");
          lastAutoRun = Date.now(); renderSources();
        } };
      }));
    }, T.loadNew), labels[now]);
    btn.setAttribute("aria-label", T.loadNew + ": " + labels[now]);
    return h("div", { "class": "src-look" }, [h("span", { "class": "src-look-t", text: T.loadNew }), btn]);
  }

  // ------------------------------------------------------------------ the look, worn as a draft while it is adjusted (Properties)
  // Save, or anything that leaves the card, keeps it as an edit like any other; only Cancel drops it.
  var lookDraft = null;
  var look = {
    now: function () { return lookDraft || spec.look; },
    draft: function () { return !!lookDraft; },
    preview: function (change, live) {
      if (trying) { trying.look = DK.tweak(trying.look || spec.look, change); return; }
      var next = DK.tweak(lookDraft || spec.look, change);
      if (change.ground && !live && JSON.stringify(next) === JSON.stringify(DK.tweak(lookDraft || spec.look, {}))) kit.toast(T.groundNo);
      lookDraft = JSON.stringify(next) === JSON.stringify(spec.look || {}) ? null : next; // back to what is saved
      kit.undoToastGone();
      wearLook();
    },
    keep: keepLook,
    drop: function () { lookDraft = null; wearLook(); }
  };
  function wearLook() { DK.wear(look.now() || null); gen++; redraw(); drawProps(); saves.tell(); }
  function keepLook() {
    if (!lookDraft) return;
    if (Object.keys(lookDraft).length) spec.look = lookDraft; else delete spec.look;
    lookDraft = null;
    commit("spec");
    drawProps();
  }
  function askLook(name) {
    window.hermes.send(T.lookMsg.replace("{now}", function () { return name; })).then(function () { kit.toast(T.staged, 0, "success"); }, function () {});
  }

  function renderDetail(id) {
    var isCalc = !!calcs[id] && !datasets[id];
    var d = isCalc ? calcs[id] : datasets[id];
    if (!d) { picked = null; return renderList(); }
    var r = cache[id] ? cache[id].r : get(id);
    var lv = !isCalc && isLive(d) ? live[id] || {} : null;
    if (openSec[id] === undefined) openSec[id] = isCalc ? "formula" : lv ? "query" : "result";
    var head = h("div", { "class": "src-head" }, [
      iconBtn("prev", T.backTo.replace("{s}", function () { return trail.length ? sourceTitle(trail[trail.length - 1]) : T.sources; }), backInSources),
      h("span", { style: "flex:1" }),
      iconBtn("close", T.close, function () { toggleSources(false); })
    ]);
    var fresh = freshOf(id);
    var desc = d.description || "";
    var longDesc = desc.length > 150;
    var top = h("div", { "class": "src-top" }, [
      h("div", { "class": "src-title-row" }, [h("b", { "class": "src-title", text: sourceTitle(id) }),
        lv ? iconBtn("pencil", T.editQuery, function () { editing = queryOpen(id) ? null : id; dropDraft(textDraft, id); openSec[id] = "query"; renderSources(); }) : null]),
      desc ? h("p", { "class": "src-desc" + (longDesc && !descOpen[id] ? " clamped" : ""), text: desc }) : null,
      longDesc ? h("button", { "class": "src-more", type: "button", text: descOpen[id] ? T.showLess : T.showMore,
        onclick: function () { descOpen[id] = !descOpen[id]; renderSources(); } }) : null,
      fresh || lv ? h("div", { "class": "src-fresh" }, [h("span", { html: kit.icon("history") }), h("span", { text: fresh }),
        lv ? iconBtn("refresh", T.refreshSrc, function () { loadLive(id); renderSources(); }) : null]) : null
    ]);
    var warn = [];
    var bad = failureOf(id), ask = askOf(id, bad);
    if (ask) warn.push(h("div", { "class": "src-fail src-ask" }, [h("b", { text: ask.text }), h("div", { "class": "src-actions" }, ask.actions)]));
    else if (bad) {
      var said = String(bad.message || bad.status);
      warn.push(h("div", { "class": "src-fail" }, [
        h("b", { text: isCalc ? T.whyNotRun : T.whyNot }),
        h("div", { "class": "src-kv-k", style: "margin-top:6px", text: T.errorSaid }),
        codeBlock(id + ":e", said),
        h("div", { "class": "src-actions" }, [
          kit.labelled(kit.button(T.askFix, "sparkle", function () {
            if (window.hermes && window.hermes.send) window.hermes.send(T.fixMsg.replace("{t}", function () { return sourceTitle(id); }).replace("{id}", id).replace("{m}", function () { return said.slice(0, 600); })).catch(function () {});
          }), T.askFix),
          kit.labelled(kit.button(T.copyError, "copy", function () { copyText(said); }), T.copyError),
          lv ? kit.labelled(kit.button(T.retry, "refresh", function () { loadLive(id); renderSources(); }), T.retry) : null
        ].filter(Boolean))
      ]));
    }
    if (!isCalc && isStale(d)) warn.push(h("p", { "class": "src-warn", text: T.stale + (d.schedule ? " · " + d.schedule : "") }));
    if (!isCalc && !marked(id)) warn.push(h("p", { "class": "src-meta", text: used[id] ? T.notmarked : T.nothingUses }));
    var secs = [];
    if (lv) secs.push(section(id, "query", T.query, function () { return [newerNotice(id, d)].concat(queryOpen(id) ? queryEditor(id, d) : argInputs(id, d)); }));
    if (!isCalc && d.source && d.source.kind === "file") secs.push(section(id, "file", T.file, function () {
      return [h("p", { "class": "src-tool" }, [h("code", { text: d.source.path || "" })])].concat(replaceFile(id, d));
    }));
    var tf = !isCalc && transformOf(id, d);
    if (tf) secs.push(section(id, "transform", T.transform, function () {
      return [tf.desc ? h("p", { "class": "src-desc", text: tf.desc }) : null, codeBlock(id + ":t", tf.code)];
    }));
    if (isCalc) secs.push(section(id, "formula", T.formula, function () {
      return [h("div", { "class": "src-inputs" }, d.inputs.map(function (k) {
        return h("button", { "class": "src-li", type: "button", onclick: function () { openSource(k, null, true); } },
          [h("span", { "class": "src-li-t", text: sourceTitle(k) }), h("span", { "class": "src-kind", html: kit.icon(kindIcon(k)) })]);
      })), codeBlock(id + ":f", String(d.fn))];
    }));
    secs.push(section(id, "result", T.preview, function () { return resultView(id, r, false); }));
    return [head, h("div", { "class": "src-detail" }, [top].concat(warn, secs))];
  }

  /** From a source to the one it was opened from, or to the list. */
  function backInSources() {
    var back = trail.pop();
    picked = back ? { id: back } : null;
    if (!back) root.querySelectorAll(".dash-picked").forEach(function (n) { n.classList.remove("dash-picked"); });
    renderSources();
  }
  /** Escape in the panel: one level out, then the panel itself. */
  function leavePanel() {
    if (panelMode === "history" && histPicked !== null) { histPicked = null; renderPanel(); }
    else if (panelMode === "sources" && picked) backInSources();
    else { toggleSources(false); srcBtn.focus(); return; }
    enterPanel(true);
  }
  /** The panel opened or changed under the keyboard: the focus goes in. */
  function enterPanel(always) {
    var at = document.activeElement;
    if (!drawer || !(always || at.matches(":focus-visible"))) return;
    if (always || !drawer.contains(at)) drawer.querySelector("button").focus();
  }
  function showSourceOf(id) { toggleSources(true); openSource(id); }
  var trail = [];
  function openSource(id, hit, fromDetail) {
    if (fromDetail && picked && picked.id !== id) trail.push(picked.id); else if (!fromDetail) trail = [];
    picked = Object.assign({ id: id }, hit || {});
    if (hit && (hit.field || hit.where || hit.row != null)) openSec[id] = "result";
    renderSources();
    if (drawer) drawer.scrollTop = 0;
    if (!fromDetail) enterPanel();
  }

  function renderSources() {
    if (!drawer) return;
    showFed(panelMode === "sources" && picked ? picked.id : null);
    renderPanel();
  }
  // ------------------------------------------------------------------ History (inside the dashboard)
  var panelMode = "sources", histPicked = null, histList = null, histDiff = {}, histOpen = {}, latestVersion = C.version;
  var shownVersion = C.version;
  function whenText(at) {
    if (!at) return "";
    var d = new Date(at * 1000), s = (Date.now() - d.getTime()) / 1000;
    if (s < 60) return T.justNow;
    if (s < 86400 && d.getDate() === new Date().getDate()) return d.toLocaleTimeString(kit.locale(), { hour: "numeric", minute: "2-digit" });
    return kit.date(d, true);
  }
  function summaryText(sm, versions) {
    if (!sm) return "";
    if (sm.what === "created") return T.hCreated;
    if (sm.what === "kept") return T.hKept;
    if (sm.what === "described") return sm.text;
    if (sm.what === "restored" || sm.what === "again") {
      var v = (versions || []).filter(function (x) { return x.n === sm.restored; })[0];
      var d = v && v.at ? new Date(v.at * 1000) : null;
      return (sm.what === "again" ? T.hAgain : T.hRestored).replace("{when}", d ? kit.date(d, true) : "v" + sm.restored);
    }
    var th = sm.things || [];
    if (!th.length) return T.hNoChange;
    if (th.length === 1) {
      var t = th[0];
      if (t.t === "source") return (t.kind === "added" ? T.hAdded : t.kind === "removed" ? T.hRemoved : T.hEditedX).replace("{name}", function () { return t.name; });
      if (t.t === "page") return T.hEditedPage;
      if (t.t === "filters") return T.hEditedFilters;
      if (t.t === "title") return T.hEditedTitle;
      if (t.t === "look") return T.hEditedLook;
      if (t.t === "sources") return T.hEditedSources.replace("{n}", t.n);
      if (t.t === "files") return t.name ? T.hEditedX.replace("{name}", function () { return t.name; }) : T.hEditedFiles.replace("{n}", t.n);
    }
    var names = th.map(function (t) {
      return t.t === "page" ? T.hThePage : t.t === "source" ? t.name : t.t === "sources" ? T.hNSources.replace("{n}", t.n)
        : t.t === "filters" ? T.hTheFilters : t.t === "title" ? T.hTheTitle : t.t === "look" ? T.hTheLook : T.hNFiles.replace("{n}", t.n);
    });
    return T.hEditedMany.replace("{things}", function () { return names.slice(0, -1).join(", ") + " " + T.and + " " + names[names.length - 1]; });
  }
  function loadHistory() {
    if (!window.hermes || !window.hermes.history) { histList = []; renderPanel(); return; }
    window.hermes.history.list().then(function (v) { histList = v || []; renderPanel(); }, function () { histList = null; renderPanel(T.hCantRead); });
  }
  /** "Hermes · Edited the page": who, and what when there is a summary (no dangling separator without one). */
  function byLine(v) {
    var s = summaryText(v.summary, histList);
    return (v.by === "user" ? T.you : "Hermes") + (s ? " · " + s : "");
  }
  function renderHistory(err) {
    var head = h("div", { "class": "src-head" }, [h("b", { text: T.history }), iconBtn("close", T.close, function () { toggleHistory(false); })]);
    if (err) return [head, h("p", { "class": "src-empty", text: err })];
    if (histList === null) return [head, h("p", { "class": "src-empty", text: T.loading })];
    if (histPicked !== null) return renderVersion(histPicked);
    var rows = histList.map(function (v) {
      return h("button", { "class": "src-li dash-version-row" + (v.n === shownVersion ? " picked" : ""), type: "button", onclick: function () { openVersion(v.n); } }, [
        h("span", { style: "flex:1;min-width:0;display:flex;flex-direction:column;gap:2px" }, [
          h("span", { "class": "src-li-t", text: whenText(v.at) + (v.current ? " · " + T.hCurrent : "") }),
          h("span", { "class": "src-tool", text: byLine(v) })
        ])
      ]);
    });
    return [head, h("p", { "class": "src-hint", text: T.hAuto }), histList.length ? h("div", { "class": "src-list" }, rows) : h("p", { "class": "src-empty", text: T.hNone })];
  }
  function openVersion(n) {
    histPicked = n;
    if (n !== shownVersion && window.hermes && window.hermes.history) { window.hermes.history.show(n === latestVersion ? null : n, "history"); return; }
    renderPanel();
  }
  function renderVersion(n) {
    var v = (histList || []).filter(function (x) { return x.n === n; })[0] || { n: n };
    var head = h("div", { "class": "src-head" }, [
      iconBtn("prev", T.backToHistory, function () { histPicked = null; renderPanel(); }),
      h("span", { style: "flex:1" }),
      iconBtn("close", T.close, function () { toggleHistory(false); })
    ]);
    var top = h("div", { "class": "src-top" }, [
      h("b", { "class": "src-title", text: whenText(v.at) }),
      h("p", { "class": "src-desc", text: byLine(v) }),
      v.current ? h("p", { "class": "src-meta", style: "margin:6px 0 0", text: T.hIsNow }) : h("div", { "class": "src-actions" }, [
        kit.labelled(kit.button(T.hRestore, "undo", function () {
          window.hermes.history.restore(n).then(function () { kit.toast(T.hRestoredToast, 0, "success"); window.hermes.history.show(null, "history"); },
            function (e) { kit.toast(String(e && e.message || e), 0, "error"); });
        }), T.hRestore)
      ]),
      v.current ? null : h("p", { "class": "src-meta", style: "margin:8px 0 0", text: T.hRestoreHint }),
      // The host's version bar says which version shows (Back, Restore); only the dashboard knows its data is today's.
      !v.current && n === shownVersion ? h("p", { "class": "src-meta", style: "margin:8px 0 0", text: T.hEarlier }) : null
    ]);
    var d = histDiff[n];
    if (d === undefined && window.hermes && window.hermes.history) {
      histDiff[n] = null;
      window.hermes.history.diff(n).then(function (r) { histDiff[n] = r; renderPanel(); }, function () { histDiff[n] = { changes: [], failed: true }; renderPanel(); });
    }
    var body = !d ? [h("p", { "class": "src-empty", text: T.loading })] : !d.changes.length ? [h("p", { "class": "src-empty", text: d.failed ? T.hCantRead : T.hNoChange })] : d.changes.map(function (c, i) {
      var key = n + ":" + i, open = !!histOpen[key];
      var label = c.name + ": " + (c.kind === "added" ? T.hKAdded : c.kind === "removed" ? T.hKRemoved : T.hKEdited) +
        (c.lines ? " · +" + c.added + " −" + c.removed : "");
      return h("div", { "class": "src-sec2" + (open ? " open" : "") }, [
        h("button", { "class": "src-sec2-head", type: "button", onclick: function () { histOpen[key] = !open; renderPanel(); } },
          [h("span", { style: "font-size:13.5px", text: label }), h("span", { "class": "src-caret", html: kit.icon(open ? "caretDown" : "caretRight") })]),
        open ? h("div", { "class": "src-sec2-body" }, [c.lines ? h("pre", { "class": "dash-diff" }, c.lines.map(function (ln) {
          return h("span", { "class": ln[0] === "+" ? "add" : ln[0] === "-" ? "del" : ln.slice(0, 2) === "@@" ? "hunk" : "", text: ln + "\n" });
        })) : h("p", { "class": "src-meta", text: T.hTooMuch })]) : null
      ]);
    });
    return [head, h("div", { "class": "src-detail" }, [top].concat(body))];
  }
  function renderPanel(err) {
    if (!drawer) return;
    if (pressing) { panelLater = function () { renderPanel(err); }; return; }
    kit.keepFocus(drawer, function () {
      drawer.replaceChildren.apply(drawer, (panelMode === "history" ? renderHistory(err) : picked ? renderDetail(picked.id) : renderList()).filter(Boolean));
    });
  }
  function toggleHistory(on) {
    var open = on === undefined ? !(srcOpen && panelMode === "history") : on;
    if (!open) { panelMode = "sources"; toggleSources(false); return; }
    panelMode = "history"; histList = null;
    toggleSources(true, true);
    setTimeout(enterPanel, 0); // the View menu gives the focus back to its button first
    loadHistory();
  }
  // An earlier version on screen: the host draws its own bar for it (Back, Restore), so the dashboard draws none.
  if (window.hermes && window.hermes.on) {
    window.hermes.on("versions", function (d) {
      if (d && typeof d.latest === "number") latestVersion = d.latest;
      if (d && typeof d.shown === "number") shownVersion = d.shown;
      if (!editable || editableNow()) return;
      // An earlier version is looked at, not edited: the host's bar over it has Back and Restore.
      editor.setMode(false); setProps(false);
      statusEl.textContent = T.oldVersion;
      drawChrome();
    });
    window.hermes.on("open-panel", function (d) {
      if (!d) return;
      if (d.panel === "history") { histPicked = d.version == null ? null : d.version; toggleHistory(true); }
    });
  }

  var editing = null;
  function queryOpen(id) { return editing === id || id in textDraft; }
  function queryEditor(id, d) {
    var ta = h("textarea", { "class": "src-edit", spellcheck: "false", rows: "10" });
    ta.value = id in textDraft ? textDraft[id] : JSON.stringify(d.source.args || {}, null, 2);
    var msg = h("p", { "class": "src-meta", text: T.editHint });
    var testOut = h("div", { "class": "src-test" });
    var histBox = h("div", { "class": "src-hist", hidden: true });
    var tested = null; // the text that was tested, so a later edit marks the result as out of date
    function parse() {
      var args;
      try { args = JSON.parse(ta.value); } catch (e) { msg.textContent = T.badJson + ": " + e.message; return null; }
      if (!args || typeof args !== "object" || Array.isArray(args)) { msg.textContent = T.badJson; return null; }
      return args;
    }
    function test() {
      var args = parse();
      if (!args) return;
      if (!window.hermes || !window.hermes.dataset || !window.hermes.dataset.test) { msg.textContent = T.noBridge; return; }
      msg.textContent = T.testing;
      tested = ta.value;
      window.hermes.dataset.test(id, args, params).then(function (r) {
        msg.textContent = r.status === "ok" ? T.testOk.replace("{n}", r.total != null ? r.total : "—").replace("{ms}", r.ms) : T.failed + ": " + (r.message || r.status);
        testOut.replaceChildren();
        if (r.status === "ok" && r.rows) testOut.appendChild(table({ columns: r.columns, rows: r.rows }, null));
        else if (r.status === "ok") testOut.appendChild(h("pre", { text: JSON.stringify(r.answer, null, 2).slice(0, 4000) }));
      }).catch(function (e) { msg.textContent = String(e && e.message || e); });
    }
    ta.addEventListener("input", function () { if (msg.textContent === T.saving) msg.textContent = T.editHint; draftBegun(id); textDraft[id] = ta.value; keepDrafts(); if (tested !== null && ta.value !== tested) { testOut.classList.add("stale"); msg.textContent = T.testStale; } });
    function showHistory() {
      if (!histBox.hidden) { histBox.hidden = true; return; }
      if (!window.hermes || !window.hermes.dataset || !window.hermes.dataset.history) { msg.textContent = T.noBridge; return; }
      window.hermes.dataset.history(id).then(function (entries) {
        histBox.replaceChildren(h("p", { "class": "src-meta", text: entries.length ? T.historyHint : T.historyNone }));
        entries.slice().reverse().forEach(function (e) {
          var same = JSON.stringify(e.args) === JSON.stringify(d.source.args || {});
          histBox.appendChild(h("button", { "class": "src-hist-row", type: "button", onclick: function () {
            ta.value = JSON.stringify(e.args, null, 2); msg.textContent = T.restored; ta.dispatchEvent(new Event("input"));
          } }, [h("span", { text: kit.date(e.at, true) }), h("span", { "class": "src-meta", text: (e.via === "agent" ? "Hermes" : e.via === "user" ? T.you : e.via) + (same ? " · " + T.current : "") })]));
        });
        histBox.hidden = false;
      }).catch(function (e) { msg.textContent = String(e && e.message || e); });
    }
    function save() {
      var args = parse();
      if (!args || newerThan(id) || tooLate === id) return;
      msg.textContent = T.saving;
      saveArgs(id, args, function (why) { msg.textContent = why; });
    }
    ta.addEventListener("keydown", function (e) { if ((e.ctrlKey || e.metaKey) && e.key === "s") { e.preventDefault(); save(); } });
    return h("div", {}, [ta, msg, h("div", { "class": "src-actions" }, [
      kit.labelled(kit.button(T.test, "play", test, T.test), T.test),
      newerThan(id) || tooLate === id ? null : kit.labelled(kit.button(T.save, "", save, T.save), T.save),
      kit.labelled(kit.button(T.history, "notes", showHistory, T.history), T.history),
      kit.labelled(kit.button(T.cancel, "", function () { editing = null; dropDraft(textDraft, id); renderSources(); }, T.cancel), T.cancel)
    ]), histBox, testOut]);
  }

  /** The panel (Sources, History or Properties) takes its room at the page's side; on a narrow page it is a sheet over its
   *  lower half (dashboard.css). */
  function placePanel() {
    document.body.classList.toggle("dash-docked", srcOpen || propsOn);
    editor.place();
  }
  window.addEventListener("resize", placePanel);
  function toggleSources(on, keepMode) {
    var want = on === undefined ? !(srcOpen && panelMode === "sources") : on;
    if (!keepMode && want) panelMode = "sources";
    srcOpen = want;
    if (!srcOpen) panelMode = "sources";
    if (srcOpen) setProps(false);
    if (srcOpen && !drawer) { drawer = h("aside", { "class": "kit-drawer dash-drawer", "aria-label": T.sources }); document.body.appendChild(drawer); }
    if (!srcOpen && drawer) { drawer.remove(); drawer = null; picked = null; showFed(null); }
    document.documentElement.setAttribute("data-dash-mode", srcOpen && panelMode === "sources" ? "data" : "page");
    pressed(srcBtn, srcOpen && panelMode === "sources");
    sendView();
    placePanel();
    if (srcOpen) renderSources();
    redraw();
  }

  // Enter does what a click does on a figure the keyboard reached.
  root.addEventListener("keydown", function (e) {
    var figure = e.key === "Enter" && inSources() && !editor.on() && e.target.closest("[data-source]");
    if (!figure || e.target.closest("a, button, input, select, textarea")) return;
    e.preventDefault(); e.stopPropagation();
    e.target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  }, true);
  function inSources() { return srcOpen && panelMode === "sources"; }

  // In data mode a click on a marked element opens its source, the clicked cell lit.
  root.addEventListener("click", function (e) {
    if (!inSources() || editor.on()) return;
    var m = e.target.closest && e.target.closest("[data-source]");
    if (!m) return;
    e.preventDefault(); e.stopPropagation();
    var ids = (m.getAttribute("data-source") || "").split(/\s+/).filter(Boolean);
    var where = (m.getAttribute("data-where") || "").split("&").filter(Boolean).map(function (kv) {
      var p = kv.split("="); return [decodeURIComponent(p[0]), decodeURIComponent(p.slice(1).join("="))];
    });
    var row = m.getAttribute("data-row");
    var cell = e.target.closest("td,th");
    var table = m.tagName === "TABLE" ? m : null;
    var field = m.getAttribute("data-field");
    if (table && cell) {
      var idx = Array.prototype.indexOf.call(cell.parentNode.children, cell);
      var th = table.querySelectorAll("th")[idx];
      field = th && th.getAttribute("data-field") || field;
      var key = table.getAttribute("data-row-key");
      var tr = cell.closest("tr");
      if (key && tr && tr.getAttribute("data-key") != null) where = [[key, tr.getAttribute("data-key")]];
    }
    root.querySelectorAll(".dash-picked").forEach(function (n) { n.classList.remove("dash-picked"); });
    m.classList.add("dash-picked");
    openSource(ids[0], { field: field, where: where.length ? where : null, row: row != null ? +row : null });
  }, true);

  function drawAllRows() { root.querySelectorAll(".c-table").forEach(function (table) { table.dashAllRows(); }); }
  function snapshot() {
    editor.stopTyping();
    drawAllRows();
    var doc = document.documentElement.cloneNode(true);
    window.dashExport.writeState(document.documentElement, doc);
    if (fedStyle) doc.querySelectorAll("style")[Array.prototype.indexOf.call(document.querySelectorAll("style"), fedStyle)].textContent = "";
    doc.querySelectorAll(".dash-picked").forEach(function (n) { n.classList.remove("dash-picked"); });
    doc.querySelectorAll("script, #dash-bar, #dash-props, .dash-pill, .dash-tools, .dash-grip, .dash-start, .kit-drawer, .kit-toast, .kit-menu, .dc-pop, .dc-find, .c-tip, .src-modal").forEach(function (n) { n.remove(); });
    ["data-dash-mode", "data-dash-editing"].forEach(function (name) { doc.removeAttribute(name); });
    doc.querySelectorAll("[data-dash-on]").forEach(function (n) { n.removeAttribute("data-dash-on"); });
    doc.querySelector("body").removeAttribute("class");
    var head = doc.querySelector("head");
    head.insertBefore(h("meta", { "http-equiv": "Content-Security-Policy", content: "default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:" }), head.firstChild);
    var foot = h("p", { style: "margin:24px var(--dash-gutter,24px);font-size:12px;color:var(--color-fg-muted)",
      text: (C.title || "") + " · " + kit.date(new Date(), true) + (L === "hu" ? " · a számok nem frissülnek" : " · numbers do not update") });
    (doc.querySelector("#dash-main") || doc.querySelector("body")).appendChild(foot);
    return "<!doctype html>\n" + doc.outerHTML;
  }

  /** The source and all it is reckoned from, each once. */
  function madeOf(id) {
    var ids = [id];
    for (var i = 0; i < ids.length; i++) if (calcs[ids[i]]) calcs[ids[i]].inputs.forEach(function (input) { if (ids.indexOf(input) < 0) ids.push(input); });
    return ids;
  }
  var EXPORT_WAIT_MS = 2 * 60 * 1000;
  /** A source read to its end, whether the page uses it or not. -> a promise of what compute() gives, never "loading":
   *  one without an answer for EXPORT_WAIT_MS is an error, gaveUp. */
  function wholeSource(id) {
    var needed = madeOf(id), began = Date.now();
    return new Promise(function (done) {
      (function look() {
        var before = Object.assign({}, used), r = get(id);
        Object.keys(used).forEach(function (k) { if (!before[k]) delete used[k]; }); // read for a file, not by the page
        if (r.status !== "loading" && !needed.some(function (k) { return live[k] && live[k].running; })) done(r);
        else if (Date.now() - began > EXPORT_WAIT_MS) done({ status: "error", message: T.noAnswer, gaveUp: true });
        else setTimeout(look, 100);
      })();
    });
  }
  function allIds() { return Object.keys(datasets).concat(Object.keys(calcs)); }
  function whyNoRows(id, r) { return T.notExported.replace("{s}", function () { return sourceTitle(id); }).replace("{why}", function () { return r.status === "connect" ? T.allowFirst : r.message || r.status; }); }
  /** These read to their end; the person is told which gave no answer. */
  function wholeSources(ids) {
    return Promise.all(ids.map(wholeSource)).then(function (results) {
      var silent = ids.filter(function (id, i) { return results[i].gaveUp; });
      if (silent.length) kit.toast(silent.map(function (id) { return whyNoRows(id, { message: T.noAnswer }); }).join(" "), 0, "error");
      return results;
    });
  }
  function exportCsv(id) {
    return wholeSource(id).then(function (r) {
      if (r.status !== "ok") throw new Error(whyNoRows(id, r));
      return kit.download(id + ".csv", csvOf(r), "text/csv");
    });
  }
  function exportJson() {
    return wholeSources(allIds()).then(function (results) {
      var sources = allIds().map(function (id, i) {
        var r = results[i], d = datasets[id] || calcs[id], table = tableOf(r), at = live[id] && live[id].at;
        return { id: id, title: d.title || id, description: d.description || "", inputs: d.inputs, status: r.status, message: r.message, stale: r.stale || undefined,
          columns: table.columns || [], rows: table.rows || [], as_of: at ? new Date(at * 1000).toISOString() : d.updated && d.updated.at || null };
      });
      editor.stopTyping();
      return kit.download(kit.slug(C.title) + ".json", JSON.stringify({ version: 1, title: C.title, exported_at: new Date().toISOString(), inputs: params, sources: sources,
        layout: spec && spec.layout, html: kit.fileText((spec && spec.page) || "index.html") }, null, 2), "application/json");
    });
  }
  async function exportZip() {
    var fflate = await lib("fflate.umd.js", "fflate"), files = {}, missing = [], ids = allIds(), results = await Promise.all(ids.map(wholeSource));
    results.forEach(function (r, i) {
      if (r.status === "ok") files[ids[i] + ".csv"] = fflate.strToU8(csvOf(r)); else missing.push(whyNoRows(ids[i], r));
    });
    if (missing.length) kit.toast(missing.join(" "), 0, "error");
    if (Object.keys(files).length) await kit.download(kit.slug(C.title) + ".zip", new Blob([fflate.zipSync(files)], { type: "application/zip" }), "application/zip");
  }
  /** The page as a picture, once what it reads is there. */
  async function pagePicture() {
    await wholeSources(Object.keys(used));
    editor.stopTyping();
    showFed(null);
    var picked = root.querySelector(".dash-picked"), on = root.querySelector("[data-dash-on]");
    if (picked) picked.classList.remove("dash-picked");
    if (on) on.removeAttribute("data-dash-on");
    try { return await window.dashExport.capture(document.getElementById("dash-main"), function () {
      drawNow();
      if (document.documentElement.hasAttribute("data-dash-export")) drawAllRows();
    }); }
    finally { if (picked) picked.classList.add("dash-picked"); if (on) on.setAttribute("data-dash-on", ""); renderSources(); }
  }
  async function exportPng() {
    var made = await window.dashExport.png(await pagePicture());
    await kit.download(kit.slug(C.title) + ".png", made.blob, "image/png");
    if (made.reduced) kit.toast(T.tooLong);
  }
  async function exportPdf() {
    var PDFLib = await lib("pdf-lib.min.js", "PDFLib"), bytes = await window.dashExport.pdf(await pagePicture(), PDFLib, C.title || "Dashboard");
    await kit.download(kit.slug(C.title) + ".pdf", new Blob([bytes], { type: "application/pdf" }), "application/pdf");
  }
  function lib(name, global) {
    if (window[global]) return Promise.resolve(window[global]);
    if (!window.hermes || !window.hermes.vendor) return Promise.reject(new Error(T.noLib));
    return window.hermes.vendor(name).then(function (source) { (0, eval)(source + "\n//# sourceURL=vendor/" + name); return window[global]; });
  }
  /** Runs an export: said while it works, and what stopped it. */
  function exporting(run) {
    statusEl.textContent = T.exporting;
    return Promise.resolve().then(run).catch(function (e) { kit.toast(String(e && e.message || e), 0, "error"); })
      .then(function () { if (statusEl.textContent === T.exporting) statusEl.textContent = ""; });
  }

  // The same row on every dashboard, as on the other types: how fresh the numbers are at the left; Properties, Sources and
  // Comment at the right. What works on the page (Edit, new tiles, Ask Hermes) is in the bar at its foot.
  function cbtn(html, title, fn, cls) {
    var b = h("button", { type: "button", "class": "kit-btn" + (cls ? " " + cls : ""), title: title, "aria-label": title, html: html });
    b.addEventListener("click", fn);
    return b;
  }
  function pressed(b, on) { b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", String(on)); }
  function words(icon, text) { return kit.icon(icon) + "<span>" + kit.esc(text) + "</span>"; }
  function sep() { return h("span", { "class": "dash-sep" }); }
  var EXPORTS_MAX = 12, exportList = [], exportsSaid = ""; // as many as the host's dialog lists; every source's CSV is in Sources too
  function exportsNow() {
    var ids = allIds(), list = [
      { id: "pdf", label: T.pdf, run: exportPdf }, { id: "png", label: T.png, run: exportPng },
      { id: "snapshot", label: T.snap, run: function () { return kit.download(kit.slug(C.title) + ".html", snapshot(), "text/html"); } },
      { id: "json", label: T.json, group: T.dataOf, run: exportJson }];
    if (list.length + ids.length > EXPORTS_MAX) list.push({ id: "zip", label: T.zip, group: T.dataOf, run: exportZip });
    return list.concat(ids.slice(0, EXPORTS_MAX - list.length).map(function (id) { return { id: "csv:" + id, label: T.csvOf + ": " + sourceTitle(id), group: T.dataOf, run: function () { return exportCsv(id); } }; }))
      .map(function (x) { return Object.assign(x, { run: exporting.bind(null, x.run) }); });
  }
  /** The exports told to the host, again when the page's code brought a calculation. */
  function offerExports() {
    if (C.thumb) return;
    var list = exportsNow(), said = JSON.stringify(list);
    if (said === exportsSaid) return;
    exportList = list; exportsSaid = said;
    kit.exports(exportList).then(function (hosted) { expBtn.hidden = hosted; });
  }
  var expBtn = cbtn(kit.icon("download"), T.exp, function () { kit.menu(expBtn, exportList.map(function (x) { return { label: x.label, onClick: x.run }; })); });
  expBtn.hidden = true; // the host's title menu has Export; the button is for a page without that host

  // View: in the host's title menu
  var full = false;
  function setFull(on) {
    full = on;
    if (window.hermes && window.hermes.fullscreen) window.hermes.fullscreen(on).catch(function () {});
    sayViewCommands();
  }
  var toolsHidden = false;
  function hideTools(on) { toolsHidden = on; drawChrome(); }
  function viewItems() {
    return [{ id: "full", label: T.fullScreen, on: full, onClick: function () { setFull(!full); } },
      { id: "history", label: T.history, on: srcOpen && panelMode === "history", onClick: function () { toggleHistory(); } }]
      .concat(editableNow() ? [{ id: "tools", label: T.hideTools, keys: "Ctrl+Alt+H", on: toolsHidden, onClick: function () { hideTools(!toolsHidden); } }] : []);
  }
  var viewSaid = "";
  function sayViewCommands() {
    if (C.thumb || !window.hermes || !window.hermes.chrome) return;
    var commands = viewItems().map(function (x) { return { id: x.id, label: x.label, keys: x.keys, on: x.on }; });
    if (JSON.stringify(commands) === viewSaid) return;
    viewSaid = JSON.stringify(commands);
    window.hermes.chrome({ view: commands }).catch(function () {});
  }
  if (window.hermes && window.hermes.on) {
    window.hermes.on("view-command", function (d) {
      var asked = viewItems().filter(function (x) { return d && x.id === d.id; })[0];
      if (asked) asked.onClick();
    });
    window.hermes.on("present-exit", function () { full = false; sayViewCommands(); });
  }
  // "Run every live query again": only where a dataset is read from a connector (a stored call or query) it can run
  // again; data from a file or written in shows only when it was updated.
  var refreshBtn = cbtn(kit.icon("refresh"), T.refreshAll, function () { refreshLive(); gen++; redraw(); });
  function syncRefresh() { refreshBtn.hidden = !liveIds().length; }
  syncRefresh();
  var freshEl = h("span", { "class": "dash-fresh" });
  var statusEl = h("span", { "class": "dash-status", "aria-live": "polite" });
  var saveBtn = kit.labelled(kit.button(T.save, "", function () { saves.save(); }, T.save), T.save);
  saveBtn.classList.add("dash-save"); saveBtn.hidden = true;
  var propsBtn = cbtn(kit.icon("sliders"), T.props, function () { setProps(propsEl.hidden); });
  var srcBtn = cbtn(kit.icon("data") + "<sub aria-hidden='true'>" + (Object.keys(datasets).length || "") + "</sub>", T.sources, function () { toggleSources(); enterPanel(); }, "dash-sources");
  var commentControl = kit.commentControl();
  bar.append.apply(bar, [refreshBtn, freshEl, h("span", { "class": "dash-gap" }), statusEl, saveBtn, expBtn, propsBtn, srcBtn].concat(commentControl ? [sep(), commentControl] : []));

  // ------------------------------------------------------------------ the bar at the page's foot, the Properties card
  var pointerBtn = cbtn(kit.icon("cursor"), T.pointer, function () { editor.setMode(false); });
  var editBtn = cbtn(kit.icon("pencil"), T.edit, function () { var keyed = kit.openedByKeys(editBtn); editor.setMode(true); if (keyed) editor.enter(); });
  var addBtn = cbtn(words("plus", T.addTile), T.addTile, function () { editor.stopTyping(); kit.menu(addBtn, editor.addItems()); }, "dash-words");
  var askBtn = cbtn(words("sparkle", WORDS.ask), WORDS.ask, function () { editor.ask(); }, "dash-words dash-ask-btn");
  askBtn.hidden = !(window.hermes && window.hermes.askHere);
  var pill = h("div", { "class": "dash-pill", "data-comment-keep": "", role: "toolbar", "aria-label": T.modes }, [pointerBtn, editBtn, addBtn, askBtn]);
  var tools = h("div", { "class": "dash-tools", "data-comment-keep": "", role: "toolbar", "aria-label": T.selection, hidden: true });
  document.body.append(pill, tools);
  [pill, tools].forEach(function (el) { el.addEventListener("mousedown", function (e) { e.preventDefault(); }); }); // the words being typed keep the keyboard

  var propsEl = document.getElementById("dash-props"), propsOn = false;
  propsEl.setAttribute("aria-label", T.props);
  function setProps(on) {
    if (on === propsOn) return;
    if (on) { if (srcOpen) toggleSources(false); } else keepLook();
    propsOn = on;
    placePanel(); drawChrome(); drawProps();
  }
  function drawProps() { if (props) props.draw(); }
  function drawChrome() {
    var now = editableNow(), editing = editor.on();
    propsBtn.hidden = !now; pill.hidden = !now || toolsHidden;
    pressed(pointerBtn, !editing); pressed(editBtn, editing); pressed(propsBtn, propsOn);
    addBtn.hidden = !editing || !!(kit.fileText(spec.page || "index.html") != null && !Array.isArray(spec.layout)); // an index.html's cards are Hermes' to write
    propsEl.hidden = !propsOn;
    document.body.classList.toggle("dash-editable", now);
    editor.place();
    sayViewCommands();
    sendView();
  }
  document.addEventListener("keydown", function (e) {
    var key = String(e.key).toLowerCase(), mod = e.ctrlKey || e.metaKey, field = e.target.closest && e.target.closest("input, textarea, select");
    if (e.defaultPrevented || !spec) return;
    if (mod && (key === "z" || key === "y") && editableNow() && !(field && e.isTrusted)) { e.preventDefault(); step(key === "z" && !e.shiftKey); return; } // the host's Undo is a key press of its own
    if (mod && key === "s" && editable) { e.preventDefault(); editor.stopTyping(); keepLook(); saves.save(); return; }
    if (mod && !e.shiftKey && !e.altKey && key === "f") { e.preventDefault(); finder.open(false); return; }
    if (mod && !e.altKey && e.key === "\\") { e.preventDefault(); toggleSources(); return; }
    if (mod && e.altKey && key === "h" && editableNow()) { e.preventDefault(); hideTools(!toolsHidden); return; }
    if (mod && !e.altKey && e.key === "'" && !askBtn.hidden && !pill.hidden) { e.preventDefault(); editor.ask(); return; }
    if (mod && e.altKey && key === "m" && window.hermes && window.hermes.pick) { e.preventDefault(); if (editor.tile() && window.hermes.comment) editor.comment(); else window.hermes.pick(); return; }
    if (!document.querySelector(OPENED) && !modal && !field && editor.key(e)) { e.preventDefault(); return; }
    if (e.key !== "Escape" || document.querySelector(OPENED)) return; // a menu or a popover open takes its Esc first
    if (closeModal()) { /* the large result goes first */ }
    else if (drawer && drawer.contains(e.target)) leavePanel();
    else if (propsOn && propsEl.contains(e.target)) { setProps(false); propsBtn.focus(); }
    else if (editor.escape()) { /* out of the words, the tile or the mode */ }
    else if (propsOn) setProps(false);
    else if (srcOpen) leavePanel();
    else if (full) setFull(false);
    else return;
    e.preventDefault();
  });

  function freshness() {
    var ids = Object.keys(datasets).filter(function (id) { return used[id]; });
    var busy = ids.some(function (id) { return live[id] && (live[id].running || live[id].status === "loading" || (live[id].cached && !live[id].revalidated && !C.thumb && spec.refresh !== "off")); });
    if (busy) return T.refreshing;
    var times = ids.map(function (id) {
      if (live[id] && live[id].at) return live[id].at * 1000;
      var u = datasets[id].updated && datasets[id].updated.at;
      return u ? Date.parse(u) : null;
    }).filter(function (t) { return t && !isNaN(t); });
    if (!times.length) return "";
    var oldest = Math.min.apply(null, times), sec = (Date.now() - oldest) / 1000;
    return T.updatedAgo + " " + (sec < 60 ? T.now : ago(oldest));
  }
  /** How fresh the data is: beside Refresh where a source is live; else only in Sources' tooltip. */
  function tickFresh() {
    var words = freshness(), isLive = !refreshBtn.hidden;
    freshEl.textContent = isLive ? words : "";
    srcBtn.title = T.sources + (words && !isLive ? " · " + words : "");
  }
  setInterval(tickFresh, 30000);

  // A source that failed (a connector down, a sign-in that expired) runs again when the viewer comes
  // back to the dashboard, at most every 5 s.
  var lastRetry = 0;
  function retryFailed() {
    if (Date.now() - lastRetry < 5000 || document.hidden) return;
    lastRetry = Date.now();
    liveIds().forEach(function (id) {
      var st = live[id];
      if (st && !st.running && /^(error|failed|reauth|absent|off|denied)$/.test(st.status)) loadLive(id);
    });
  }
  window.addEventListener("focus", retryFailed);
  document.addEventListener("visibilitychange", retryFailed);

  // Load new data on a timer (dashboard.json "refresh"): only queries that already ran with the viewer's consent
  // (an answer, or the last one kept) run again, never while the page is hidden; checked every 30 s and when it comes back in sight.
  var lastAutoRun = Date.now();
  function autoRefresh() {
    if (C.thumb || !DK || !spec || !DK.refreshDue(spec.refresh, lastAutoRun, Date.now(), document.hidden)) return;
    lastAutoRun = Date.now();
    liveIds().forEach(function (id) { var st = live[id]; if (st && (st.status === "ok" || st.stale) && !st.running) loadLive(id); });
  }
  setInterval(autoRefresh, 30000);
  document.addEventListener("visibilitychange", autoRefresh);

  // ------------------------------------------------------------------ view context (with the next chat message)
  /** The filters set away from their defaults; one that was emptied: null. */
  function filtersSet() {
    var set = {};
    Object.keys(Object.assign({}, paramDefaults, params)).forEach(function (name) {
      if (JSON.stringify(params[name]) !== JSON.stringify(paramDefaults[name])) set[name] = params[name] === undefined ? null : params[name];
    });
    return set;
  }
  function viewContext() {
    var place = kit.inView("#dash-root [id], #dash-root .c-h, #dash-root h1, #dash-root h2");
    var placeName = place ? (place.id || place.textContent.trim().slice(0, 60)) : null;
    var failures = Object.keys(used).filter(function (id) {
      var s = statusOf(id).status;
      return /^(error|failed|reauth|absent|off|denied|refused|missing)$/.test(s);
    });
    return { mode: srcOpen ? "data" : editor.on() ? "edit" : "page", place: placeName, tile: editor.label(),
      selected: picked ? [picked.id] : [], field: picked && picked.field || null, filters: filtersSet(),
      failed: failures.length, failures: failures.slice(0, 5).map(function (id) { return { id: id, label: datasets[id] && datasets[id].title || id }; }) };
  }
  function sendView() { kit.view(viewContext); }
  window.addEventListener("scroll", sendView, { passive: true });

  // ------------------------------------------------------------------ check + runs (feedback to the agent)
  var checkTimer = null, lastSent = { check: "", runs: "" };
  function settled() {
    return Object.keys(used).every(function (id) {
      var st = live[id];
      return !st || !(st.running || st.status === "loading" || (st.cached && !st.revalidated));
    });
  }
  function statusOf(id) {
    var r = cache[id] && cache[id].r, lv = live[id] || {};
    if (!used[id]) return { status: "unused" };
    if (!r) return { status: "loading" };
    return { status: lv.status && lv.status !== "ok" && (r.status !== "ok" || failureOf(id)) ? lv.status : r.status, message: r.message || lv.message,
      rows: (r.rows || []).length, ms: lv.ms, at: lv.at, cached: lv.cached, stale: r.stale || (datasets[id] && isStale(datasets[id])) || undefined };
  }
  /** Whether a source's figures may go to Hermes: of a live one, or a calculation on one, only while its query is allowed. */
  function mayTell(id) {
    return madeOf(id).every(function (source) {
      var st = live[source];
      return !!calcs[source] || !isLive(datasets[source]) || (!!st && !/^(approval|declined|connect|denied|loading)$/.test(st.status));
    });
  }
  function rowsForCheck(id) {
    var v = peek(id); // the check only reads them: no copy
    if (v.rows.length) return v.rows;
    return v.value && typeof v.value === "object" && !Array.isArray(v.value) ? [v.value] : v.rows; // a calc's one value
  }
  function scheduleCheck() {
    if (C.thumb || !window.dashCheck || !window.hermes || !window.hermes.report) return;
    clearTimeout(checkTimer);
    checkTimer = setTimeout(function () {
      if (!settled()) return scheduleCheck();
      requestAnimationFrame(function () { requestAnimationFrame(function () {
        var out = window.dashCheck.run({ root: root, datasets: datasets, version: C.version, params: params,
          errors: Object.keys(errorLog).map(function (k) { return errorLog[k]; }),
          statusOf: statusOf, mayTell: mayTell, rowsOf: rowsForCheck });
        ["check", "runs"].forEach(function (kind) {
          var body = JSON.stringify(Object.assign({}, out[kind], { at: undefined }));
          if (body === lastSent[kind]) return;
          lastSent[kind] = body;
          window.hermes.report(kind, out[kind]).catch(function () {});
        });
      }); });
    }, 900);
  }

  // ------------------------------------------------------------------ approval banner
  var bannerEl = null, connEl = null;
  // A connector that's out (login expired, turned off, not connected): one line per server, with the
  // way back. The sources retry when the viewer returns to the dashboard.
  function connBanner() {
    var by = {};
    liveIds().forEach(function (id) {
      var st = live[id];
      if (!st || !/^(reauth|absent|off|denied)$/.test(st.status)) return;
      var key = (st.server || datasets[id].source.tool) + "|" + st.status;
      (by[key] = by[key] || { server: st.server, status: st.status, message: st.message, ids: [] }).ids.push(id);
    });
    var list = Object.keys(by).map(function (k) { return by[k]; });
    if (!list.length || C.thumb) { if (connEl) { connEl.remove(); connEl = null; } return; }
    var box = h("div", { "class": "dash-ask dash-conn" }, list.map(function (c) {
      if (c.status === "denied") {
        // The command is never drawn here: Hermes Desktop shows it in its own dialog, from the server.
        return h("div", { "class": "dash-conn-row" }, [
          h("div", { "class": "dash-conn-text" }, [
            h("b", { text: T.deniedTitle.replace("{s}", function () { return c.server || "MCP"; }) }),
            h("p", { text: T.deniedBody + " " + T.affected + ": " + c.ids.map(function (id) { return datasets[id].title || id; }).join(", ") })
          ]),
          window.hermes && window.hermes.allowlist ? kit.labelled(kit.button(T.howAllow, "data", function () {
            window.hermes.allowlist().catch(function () {});
          }), T.howAllow) : null,
          kit.labelled(kit.button(T.retry, "refresh", function () { c.ids.forEach(function (id) { loadLive(id); }); }), T.retry)
        ].filter(Boolean));
      }
      var title = c.status === "reauth" ? T.reauthTitle : c.status === "off" ? T.offTitle : T.absentTitle;
      return h("div", { "class": "dash-conn-row" }, [
        h("div", { "class": "dash-conn-text" }, [
          h("b", { text: title.replace("{s}", function () { return c.server || "MCP"; }) }),
          h("p", { text: (c.status === "reauth" ? T.reauthBody : c.status === "off" ? T.offBody : T.absentBody) + " " +
            T.affected + ": " + c.ids.map(function (id) { return datasets[id].title || id; }).join(", ") })
        ]),
        kit.labelled(kit.button(c.status === "reauth" ? T.signIn : T.openConnectors, "data", function () {
          if (window.hermes && window.hermes.connectors) window.hermes.connectors(c.server || "").catch(function () {});
        }), c.status === "reauth" ? T.signIn : T.openConnectors),
        kit.labelled(kit.button(T.retry, "refresh", function () { c.ids.forEach(function (id) { loadLive(id); }); }), T.retry)
      ]);
    }));
    if (connEl) connEl.replaceWith(box); else root.parentNode.insertBefore(box, root);
    connEl = box;
  }
  var noticeEl = null, noticeDismissed = "";
  function failNotice() {
    var failedIds = Object.keys(used).filter(function (id) {
      var bad = failureOf(id);
      return datasets[id] && bad && /^(error|failed|refused|missing)$/.test(bad.status);
    });
    var kept = failedIds.length && failedIds.every(function (id) { return live[id] && live[id].stale; });
    var staleIds = Object.keys(used).filter(function (id) { return datasets[id] && isStale(datasets[id]); });
    var key = failedIds.join(",") + "|" + staleIds.join(",");
    if (C.thumb || (!failedIds.length && !staleIds.length) || key === noticeDismissed) { if (noticeEl) { noticeEl.remove(); noticeEl = null; } return; }
    var box = h("div", { "class": "dash-notice" + (failedIds.length ? " bad" : "") }, [
      h("span", { "class": "dash-notice-text", text: kept ? T.notRefreshed : failedIds.length ? T.someFailed : T.someStale }),
      failedIds.some(function (id) { return live[id]; }) ? kit.labelled(kit.button(T.retry, "refresh", function () { failedIds.forEach(function (id) { if (live[id]) loadLive(id); }); redraw(); }, T.retry), T.retry) : null,
      kit.labelled(kit.button(T.seeSources, "data", function () { toggleSources(true); if (failedIds.length === 1) openSource(failedIds[0]); }), T.seeSources),
      failedIds.length ? kit.labelled(kit.button(T.askWhy, "sparkle", function () {
        var list = failedIds.map(function (id) { var bad = failureOf(id) || {}; return "“" + sourceTitle(id) + "” (" + id + "): " + String(bad.message || bad.status).slice(0, 200); }).join("; ");
        if (window.hermes && window.hermes.send) window.hermes.send(T.whyMsg.replace("{list}", function () { return list.slice(0, 3500); })).catch(function () {});
      }), T.askWhy) : window.hermes && window.hermes.send ? kit.labelled(kit.button(T.askUpdate, "sparkle", function () {
        window.hermes.send(T.staleMsg.replace("{list}", function () { return staleIds.map(function (id) { return "“" + sourceTitle(id) + "” (" + id + ")"; }).join(", ").slice(0, 3500); })).catch(function () {});
      }), T.askUpdate) : null,
      kit.button("", "close", function () { noticeDismissed = key; failNotice(); }, T.close)
    ].filter(Boolean));
    if (noticeEl) noticeEl.replaceWith(box); else root.parentNode.insertBefore(box, root);
    noticeEl = box;
  }
  function banner() {
    if (pressing) { drawLater = true; return; }
    connBanner();
    failNotice();
    var pending = liveIds().filter(function (id) { return live[id] && live[id].status === "approval"; });
    if (!pending.length || C.thumb) { if (bannerEl) { bannerEl.remove(); bannerEl = null; } return; }
    var tools = {};
    pending.forEach(function (id) { tools[live[id].tool || datasets[id].source.tool] = 1; });
    var box = h("div", { "class": "dash-ask" }, [
      h("b", { text: T.askTitle }),
      h("p", { text: T.askBody }),
      h("ul", {}, pending.map(function (id) {
        return h("li", {}, [h("code", { text: live[id].tool || datasets[id].source.tool }), " — " + (datasets[id].title || id)]);
      })),
      h("div", { "class": "src-actions" }, [
        kit.labelled(kit.button(T.allow, "data", function () { approveSources(pending); }), T.allow),
        kit.labelled(kit.button(T.decline, "", function () { declineSources(pending); }), T.decline)
      ])
    ]);
    if (bannerEl) bannerEl.replaceWith(box); else root.parentNode.insertBefore(box, root);
    bannerEl = box;
  }

  // ------------------------------------------------------------------ the look, the editor, its saves
  var DK = window.dashDesignKit;
  if (spec && spec.look) DK.wear(spec.look);

  /** The page drawn again from C.files, where it stood. */
  function remount() {
    var top = scrollY;
    document.querySelectorAll("style[data-page]").forEach(function (n) { n.remove(); });
    drawers.length = 0; drawFns = {};
    root.replaceChildren();
    gen++; mount(); drawNow();
    scrollTo(0, top);
    editor.remounted();
  }
  /** One block's settings changed: it alone is drawn again. A filters row says what every tile shows. */
  function blockChanged(index) {
    if (spec.layout[index].type === "filters") { remount(); return; }
    run(function () { redrawBlock(index); });
    drawn();
    editor.remounted();
  }
  /** What a tile can read: every dataset and calculation, whether the page uses it yet or not. A query that has not run
   *  does not run for this: it has no columns yet. */
  function sourcesNow() {
    return Object.keys(datasets).concat(Object.keys(calcs)).map(function (id) {
      var was = used[id], r = isLive(datasets[id]) && !live[id] ? {} : get(id);
      if (!was) delete used[id];
      return { id: id, title: sourceTitle(id), columns: r.columns || [], rows: r.rows || [] };
    });
  }
  /** What is typed in a field of the card is put in (the look's fields make a draft), the drafts are kept. */
  function endEdits() {
    var field = document.activeElement;
    if (field && field.matches("input, textarea")) field.blur();
    keepLook(); storeDrafts();
  }
  var saves = window.kitSaves({ collect: changedFiles, typed: typedFiles, status: showStatus, conflict: T.conflict, opened: OPENED, canEdit: editableNow,
    busy: function () { return editor.typing() || !!lookDraft || draftOpen(); },
    finish: function () { card.closePop(false); editor.stopTyping(); endEdits(); },
    saved: function () {
      sameVersion();
      if (!saves.pending()) afterSave.splice(0).forEach(function (run) { run(); });
    } });
  function sameVersion() { latestVersion = shownVersion = C.version; } // the page's own edit is the version it shows

  function text(value) { return value == null ? "" : String(value); }
  var card = window.kitCard({ logic: Object.assign({}, window.designLogic), words: WORDS, shared: text, computed: text, bound: function () { return false; }, redraw: drawProps, openers: [propsEl, tools],
    tokens: function () { return []; }, resolve: function () { return null; },
    colorSets: function () {
      return [{ colors: Object.keys(DK.LOOKS).reduce(function (all, name) {
        return all.concat(["light", "dark"].map(function (mode) { var ground = DK.LOOKS[name][mode].ground; return { name: name, value: ground, paint: ground, mode: mode }; }));
      }, []).filter(function (c) { return c.mode === DK.mode(); }) }];
    } });
  var editor = window.dashEditor({ T: T, words: WORDS, root: root, tools: tools, card: card, opened: OPENED, canEdit: editableNow, spec: function () { return spec; },
    commit: commit, step: step, remount: remount, blockChanged: blockChanged, drawNow: function () { gen++; drawNow(); }, sources: sourcesNow, inSources: inSources, dropFilter: dropFilter, undoToast: undoToast,
    openSource: showSourceOf, trying: function () { return !!trying; }, tryWords: tryWords,
    showSource: function (id) { if (id && inSources()) openSource(id); },
    roomRight: function () { return document.getElementById("dash-main").getBoundingClientRect().right; },
    drawn: function () { if (editor) { keepLook(); drawChrome(); drawProps(); } },
    leave: function () { Array.prototype.filter.call(pill.querySelectorAll("button"), function (b) { return !b.hidden; })[0].focus(); },
    told: function () { saves.tell(); } });
  var props = window.dashProps({ T: T, words: WORDS, el: propsEl, card: card, editor: editor, design: DK, sources: sourcesNow, dropFilter: dropFilter, askLook: askLook, look: look,
    close: function () { setProps(false); propsBtn.focus(); } });
  // ------------------------------------------------------------------ find (find.js): the page's words, its charts' and its tables'
  var finder = window.kitFind({ editable: function () { return false; }, find: findWords, draw: markFound,
    first: function (matches) { return Math.max(0, matches.findIndex(function (m) { return m.text.parentElement.getBoundingClientRect().bottom > 48; })); },
    reveal: function (match) { match.text.parentElement.scrollIntoView({ block: "center", inline: "nearest" }); } });
  if (!C.thumb) document.body.appendChild(finder.el);
  function findWords(query, matchCase) {
    if (query) drawAllRows();
    var found = [], walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), text;
    while (query && (text = walk.nextNode())) {
      var holder = text.parentElement, places = window.designLogic.findAll(text.data, query, matchCase);
      if (places.length && !holder.closest("script, style, select, textarea, .c-said") && holder.checkVisibility()) places.forEach(function (at) { found.push({ text: text, at: at, length: query.length }); });
    }
    return found;
  }
  /** By CSS highlights: nothing is put in the page. */
  function markFound(matches, current) {
    if (!window.CSS || !CSS.highlights) return;
    var all = new Highlight(), now = new Highlight();
    matches.forEach(function (m) {
      var range = document.createRange();
      range.setStart(m.text, m.at); range.setEnd(m.text, m.at + m.length);
      (m === current ? now : all).add(range);
    });
    CSS.highlights.set("dash-found", all); CSS.highlights.set("dash-found-now", now);
  }

  // What the page handles, for the host's Edit menu and its keyboard shortcuts list.
  if (window.hermes && window.hermes.chrome && !C.thumb) {
    var keyGroups = (editable ? [[T.edit, [["Ctrl+Z", T.undo], ["Ctrl+Shift+Z / Ctrl+Y", T.redo], ["Ctrl+S", T.save], ["Tab / Shift+Tab", T.kNextTile], ["Enter", T.kEditTile], ["Delete", T.del],
      ["Ctrl+D", T.duplicate], ["Ctrl+↑ / Ctrl+↓", T.kMove], ["Ctrl+B / I", WORDS.bold + " / " + WORDS.italic], ["Ctrl+K", WORDS.link], ["Ctrl+'", WORDS.ask], ["Ctrl+Alt+H", T.hideTools]]]] : [])
      .concat([[T.view, [["Ctrl+F", T.find], ["Ctrl+\\", T.sources], ["← → / Home / End", T.kValues], ["Enter", T.kSort], ["C / Ctrl+Alt+M", T.comment]]]]);
    window.hermes.chrome({ edit: editable ? ["undo", "redo", "find"] : ["find"], shortcuts: keyGroups.reduce(function (all, group) {
      return all.concat(group[1].map(function (x) { return { keys: x[0], label: x[1], group: group[0] }; }));
    }, []) }).catch(function () {});
  }

  /** Back to where the last version stood, as its tiles fill in; the person's own move ends it. */
  function scrollBack(top) {
    var tries = 25, ends = ["wheel", "pointerdown", "keydown"];
    function stop() { tries = 0; ends.forEach(function (name) { window.removeEventListener(name, stop, true); }); }
    ends.forEach(function (name) { window.addEventListener(name, stop, true); });
    (function again() {
      if (!tries--) { stop(); return; }
      scrollTo(0, top);
      if (Math.abs(scrollY - top) > 1) setTimeout(again, 200); else stop();
    })();
  }
  // The filters set here, the tables' searches and the place go over to the page of the next version; a dashboard opened
  // anew starts on its own.
  if (!C.thumb && spec && window.hermes && window.hermes.hot) {
    window.hermes.hot.snapshot(function () { return { filters: filtersSet(), source: tooLate, top: scrollY,
      searches: Array.prototype.map.call(root.querySelectorAll(".c-search"), function (field) { return field.value; }) }; });
    window.hermes.hot.ready(function (was) {
      var kept = {};
      Object.keys(was && was.filters || {}).forEach(function (name) { if (!Array.isArray(spec.layout) || name in paramDefaults || filterUsed(name)) kept[name] = was.filters[name]; });
      if (Object.keys(kept).length) dash.setParams(kept);
      if (was && was.source && datasets[was.source]) showSourceOf(was.source);
      root.querySelectorAll(".c-search").forEach(function (field, i) {
        if (was && was.searches && was.searches[i]) { field.value = was.searches[i]; field.dispatchEvent(new Event("input")); }
      });
      if (was && was.top) requestAnimationFrame(function () { scrollBack(was.top); });
    });
  }

  // ------------------------------------------------------------------ boot
  if (!spec) {
    root.appendChild(h("div", { "class": "dash-err", text: T.bad }));
    kit.ready();
    return;
  }
  drawChrome();
  mount(); // a live source loads when the page first reads it (dash.data)
  lastW = root.clientWidth;
  if (ownPage) redraw();
  else requestAnimationFrame(function () { if (!scheduled) { syncRefresh(); drawn(); } }); // the tiles drew themselves as they were mounted
  kit.ready();
})();
