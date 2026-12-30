/* Motion: a film written as code, every frame a pure function of t (film-api.md). The player loads
   the film's files (film.json, modules/*, assets/*), runs its modules, plays and scrubs it, plays its
   score, takes comments on moments and ranges, keeps the page's own records of hand edits
   (retyped, recolored, refaced, recut, retouched, added) and exports MP4, GIF and PNG. Which parts of the scenes
   play is cut.js, text and shapes put over them items.js, selecting and typing on the picture edit.js, the
   timeline's pictures strip.js, the Properties at the side props.js. */
(function () {
  "use strict";
  window.__hermesDefer = true; // the host's "ready" comes from kit.ready(), after the first real render
  // The UI's words in the app's language (hu over en, key by key); messages to Hermes are always English.
  function pickLang(t, l) { var o = {}, k; for (k in t.en) o[k] = t.en[k]; for (k in t[l] || {}) o[k] = t[l][k]; return o; }
  var kit = window.kit, h = kit.h, C = kit.content, FK = window.FilmKit, SND = window.MotionSound, CUTS = window.motionCut, ENC = window.MotionEncode;
  var L = /^hu\b/i.test(kit.content.lang || navigator.language || "") ? "hu" : "en";
  var T = pickLang({
    en: { noHost: "Not connected to Hermes: changes won't be saved.", layersH: "Changed by hand", play: "Play (space)", pause: "Pause (space)", loop: "Loop", mute: "Turn sound on (M)", unmute: "Mute (M)",
      restart: "Restart", stepHint: "← → one frame · Shift+← → one second", timeline: "Timeline",
      view: "View", fullScreen: "Full screen", shortcuts: "Keyboard shortcuts", present: "Present", exp: "Export", mp4: "Video (MP4)", gif: "GIF", png: "This frame (PNG)",
      props: "Properties", comment: "Comment", commentThis: "Comment on this", tools: "Tools", selection: "Selection", edit: "Edit",
      close: "Close", more: "Scene options", speed: "Speed", normal: "Normal", tweaks: "Tweaks", theme: "Theme", renameScene: "Rename scene", hideScene: "Hide scene", deleteScene: "Delete scene", moveScene: "Move",
      playSpeed: "Playback speed", review: "Review tools", saveFrame: "Save this frame", lock: "Lock", unlock: "Unlock", zoomLevel: "Timeline zoom",
      prevScene: "Previous scene", nextScene: "Next scene", words: "Words on screen", noWordsNow: "No words at this moment",
      places: "Changes {n} places in the animation", elsewhere: "Elsewhere in this scene", palette: "Palette", film: "Animation", fonts: "Fonts",
      timing: "Timing", starts: "Starts at", ends: "Ends at", thing: "Drawing", resetThing: "Reset its look",
      system: "Design system", none: "None", lookChange: "Change", roles: { ground: "Background", main: "Main", second: "Text", accent: "Accent" },
      format: "Format", resolution: "Resolution", frameRate: "Frame rate", quality: "Quality", high: "High", medium: "Medium", low: "Low",
      mp4Opt: "MP4 video", pngOpt: "PNG frame", gifNote: "640 px wide, about 14 fps, no sound", pngNote: "The frame on show, at full size",
      approx: "about", commentAt: "Comment on this moment", commentRange: "Comment on this stretch", volume: "Volume", rough: "Rough cut",
      cont: "Continue", fin: "Finalize", contMsg: "Continue the animation.", left: "Scenes left: ", finMsg: "Finalize the animation.",
      scene: "Scene", of: "of", soon: "Still to come", failed: "This scene didn't run", bad: "modules/scenes.json is missing or not valid.",
      badScenes: "scenes.json: ", noFilm: "This film has no scenes yet.", saving: "Saving…", saved: "Saved", notSaved: "Not saved", save: "Save",
      conflict: "Changed meanwhile: the new version loads", rangeHint: "Shift+drag the timeline to mark a stretch · I / O set its ends",
      name: "Name", length: "Length", original: "Original", headlines: "Headlines", hidden: "Hidden", resetAll: "Reset all changes", resetDone: "All changes reset",
      building: "Exporting", cancel: "Cancel", frames: "frames", noCodec: "MP4 can't be made here: this window has no H.264 video encoder. GIF and PNG work.",
      noAudio: "Exported without sound: this browser can't encode AAC", fontsWait: "Waiting for the web fonts", fontsOff: "Web fonts couldn't be embedded: the export uses fallback fonts",
      done: "Exported", cancelled: "Export cancelled", s: "s",
      playMore: "Playback options", readText: "Read as text", noWords: "No words on screen",
      copy: "Copy", copied: "Copied", copyFailed: "Could not copy", saveTxt: "Save as .txt", txt: "Text (TXT)", undo: "Undo", redo: "Redo",
      addText: "Text", addShape: "Shape", addMedia: "Image or video", image: "Image", video: "Video", addAfter: "Add after", uploadVideo: "Upload a video", uploadPhoto: "Upload a photo", media: "Media", noMedia: "Videos and images you add show up here.",
      mediaHint: "Click one to put it on the picture. Videos play without their sound.", mediaBig: "Pictures and videos up to 8 MB", mediaBad: "This file can't be shown here", itemsFull: "A film holds up to {n} added texts, shapes, images and videos",
      forward: "Bring forward", backward: "Send backward", alignKeys: "Align left / centre / right", alignKeysDown: "Align top / middle / bottom", paste: "Paste", newText: "Title", split: "Split the scene here", kinds: { text: "Text", rectangle: "Rectangle", ellipse: "Ellipse", line: "Line", arrow: "Arrow", image: "Image", video: "Video" },
      itemOut: "Hermes took out the scene of “{n}”: it is in Properties, under Not in the animation", earlier: "Move earlier", later: "Move later", duplicate: "Duplicate",  remove: "Delete", hiddenDone: "Hidden", removedDone: "Deleted",
      skipStart: "Skipped at the start", skipEnd: "Skipped at the end", skipHint: "Skipped, not deleted", dragEdge: "Drag to trim: what is cut off is skipped, not deleted", dragBlock: "Drag to move",
      transition: "Transition", transitions: { "": "Cut", fade: "Fade", push: "Push", wipe: "Wipe", iris: "Iris" },
      out: "Not in the animation", putBack: "Put back", place: "Place", front: "Bring to front", back: "Send to back", locked: "Locked", outline: "Outlined", thickness: "Thickness",
      movement: "Movement", ease: "Easing", pushIn: "Push in", shake: "Shake", amounts: ["Light", "Medium", "Strong"], everywhere: "Use in every scene",
      board: "Storyboard", timecode: "Timecode", safe: "Safe zones", zoomIn: "Zoom the timeline in", zoomOut: "Zoom the timeline out", zoomAll: "Whole timeline", playhead: "Playhead",
      find: "Find", findReplace: "Find and replace", copyFrame: "Copy this frame", part: "Part", whole: "Whole animation", marked: "Marked stretch",
      manyScenes: "more than 24 scenes", badId: "scene {n} has a bad id", sameId: "two scenes are called {n}", badDur: "scene {n} has a bad length", tooLong: "longer than 300 s",
      gPlay: "Playback", kScenes: "Previous / next scene", kNudge: "Nudge the selection (Shift: 10 px)", kTrim: "Trim at the focused edge (Shift: one second)", kLock: "Lock / unlock",
      kPlay: "Play / pause", kFrame: "One frame back / on (Shift: one second)", kSecond: "One second back / on", kEnds: "Go to the start / the end",
      kMute: "Sound on / off", kFull: "Full screen", kRange: "Mark the start / the end of a stretch", kEsc: "Close, leave full screen, clear the selection" },
    hu: { noHost: "Nincs kapcsolat a Hermesszel: a módosítások nem mentődnek.", layersH: "Kézzel módosítva", play: "Lejátszás (szóköz)", pause: "Szünet (szóköz)", loop: "Ismétlés", mute: "Hang bekapcsolása (M)", unmute: "Némítás (M)",
      restart: "Újrakezdés", stepHint: "← → egy képkocka · Shift+← → egy másodperc", timeline: "Idővonal",
      view: "Nézet", fullScreen: "Teljes képernyő", shortcuts: "Billentyűparancsok", present: "Vetítés", exp: "Exportálás", mp4: "Videó (MP4)", gif: "GIF", png: "Ez a képkocka (PNG)",
      props: "Tulajdonságok", comment: "Megjegyzés", commentThis: "Megjegyzés ehhez", tools: "Eszközök", selection: "Kijelölés", edit: "Szerkesztés",
      close: "Bezárás", more: "Jelenet műveletei", speed: "Sebesség", normal: "Normál", tweaks: "Finomítás", theme: "Téma", renameScene: "Jelenet átnevezése", hideScene: "Jelenet elrejtése", deleteScene: "Jelenet törlése", moveScene: "Áthelyezés",
      playSpeed: "Lejátszási sebesség", review: "Ellenőrző eszközök", saveFrame: "Képkocka mentése", lock: "Zárolás", unlock: "Zárolás feloldása", zoomLevel: "Idővonal nagyítása",
      prevScene: "Előző jelenet", nextScene: "Következő jelenet", words: "Szöveg a képen", noWordsNow: "Ebben a pillanatban nincs szöveg",
      places: "Az animációban {n} helyen változik", elsewhere: "Máshol ebben a jelenetben", palette: "Paletta", film: "Animáció", fonts: "Betűtípusok",
      timing: "Időzítés", starts: "Kezdete", ends: "Vége", thing: "Rajz", resetThing: "Kinézet visszaállítása",
      system: "Dizájnrendszer", none: "Nincs", lookChange: "Módosítás", roles: { ground: "Háttér", main: "Fő", second: "Szöveg", accent: "Kiemelő" },
      format: "Formátum", resolution: "Felbontás", frameRate: "Képkockasebesség", quality: "Minőség", high: "Magas", medium: "Közepes", low: "Alacsony",
      mp4Opt: "MP4 videó", pngOpt: "PNG képkocka", gifNote: "640 px széles, kb. 14 kép/mp, hang nélkül", pngNote: "A látható képkocka, teljes méretben",
      approx: "kb.", commentAt: "Megjegyzés ehhez a pillanathoz", commentRange: "Megjegyzés ehhez a szakaszhoz", volume: "Hangerő", rough: "Nyers vágás",
      cont: "Folytatás", fin: "Véglegesítés",
      scene: "Jelenet", of: "/", soon: "Még készül", failed: "Ez a jelenet nem futott le", bad: "A modules/scenes.json hiányzik vagy nem érvényes.",
      badScenes: "scenes.json: ", noFilm: "Ebben a filmben még nincs jelenet.", saving: "Mentés…", saved: "Mentve", notSaved: "Nincs mentve", save: "Mentés",
      conflict: "Közben megváltozott: betöltöm az új verziót", rangeHint: "Shift+húzás az idővonalon: szakasz kijelölése · I / O: a két vége",
      name: "Név", length: "Hossz", original: "Eredeti", headlines: "Címek", hidden: "Elrejtve", resetAll: "Minden kézi módosítás visszaállítása", resetDone: "Minden módosítás visszaállítva",
      building: "Exportálás", cancel: "Mégse", frames: "képkocka", noCodec: "Itt nem készíthető MP4: ebben az ablakban nincs H.264 videókódoló. A GIF és a PNG működik.",
      noAudio: "Hang nélkül exportálva: ez a böngésző nem tud AAC-t kódolni", fontsWait: "Várakozás a webes betűtípusokra", fontsOff: "A webes betűk nem ágyazhatók be: az export tartalék betűkkel készül",
      done: "Exportálva", cancelled: "Export megszakítva", s: "mp",
      playMore: "Lejátszási beállítások", readText: "Olvasás szövegként", noWords: "Nincs szöveg a képen",
      copy: "Másolás", copied: "Másolva", copyFailed: "Nem sikerült másolni", saveTxt: "Mentés .txt-ként", txt: "Szöveg (TXT)", undo: "Visszavonás", redo: "Újra",
      addText: "Szöveg", addShape: "Alakzat", addMedia: "Kép vagy videó", image: "Kép", video: "Videó", addAfter: "Hozzáadás utána", uploadVideo: "Videó feltöltése", uploadPhoto: "Fotó feltöltése", media: "Média", noMedia: "Itt jelennek meg a hozzáadott videók és képek.",
      mediaHint: "Kattintásra a képre kerül. A videók hang nélkül játszódnak.", mediaBig: "Legfeljebb 8 MB-os kép vagy videó", mediaBad: "Ez a fájl itt nem jeleníthető meg", itemsFull: "Egy animációra legfeljebb {n} szöveg, alakzat, kép és videó tehető",
      forward: "Eggyel előrébb", backward: "Eggyel hátrébb", alignKeys: "Igazítás balra / középre / jobbra", alignKeysDown: "Igazítás fel / középre / le", paste: "Beillesztés", newText: "Cím", split: "Jelenet kettévágása itt", kinds: { text: "Szöveg", rectangle: "Téglalap", ellipse: "Ellipszis", line: "Vonal", arrow: "Nyíl", image: "Kép", video: "Videó" },
      itemOut: "A Hermes kivette a jelenetet, amelyen „{n}” állt: a Tulajdonságokban, a Nincs az animációban résznél van", earlier: "Korábbra", later: "Későbbre", duplicate: "Kettőzés",  remove: "Törlés", hiddenDone: "Elrejtve", removedDone: "Törölve",
      skipStart: "Kihagyva az elején", skipEnd: "Kihagyva a végén", skipHint: "Kihagyva, nem törölve", dragEdge: "Húzással vágható: a levágott rész kimarad, nem törlődik", dragBlock: "Húzással áthelyezhető",
      transition: "Átmenet", transitions: { "": "Vágás", fade: "Áttűnés", push: "Tolás", wipe: "Törlőátmenet", iris: "Írisz" },
      out: "Nincs az animációban", putBack: "Visszarakás", place: "Hely", front: "Előrehozás", back: "Hátraküldés", locked: "Zárolva", outline: "Körvonalas", thickness: "Vastagság",
      movement: "Mozgás", ease: "Lágyítás", pushIn: "Ráközelítés", shake: "Rázkódás", amounts: ["Enyhe", "Közepes", "Erős"], everywhere: "Minden jelenetre",
      board: "Képes forgatókönyv", timecode: "Időkód", safe: "Biztonsági keretek", zoomIn: "Idővonal nagyítása", zoomOut: "Idővonal kicsinyítése", zoomAll: "Teljes idővonal", playhead: "Lejátszófej",
      find: "Keresés", findReplace: "Keresés és csere", copyFrame: "Képkocka másolása", part: "Rész", whole: "Teljes animáció", marked: "Kijelölt szakasz",
      manyScenes: "24-nél több jelenet", badId: "a(z) {n}. jelenet azonosítója hibás", sameId: "két jelenet neve is {n}", badDur: "a(z) {n} jelenet hossza hibás", tooLong: "300 mp-nél hosszabb",
      gPlay: "Lejátszás", kScenes: "Előző / következő jelenet", kNudge: "Kijelölés léptetése (Shift: 10 px)", kTrim: "Vágás a kijelölt szélen (Shift: egy másodperc)", kLock: "Zárolás / feloldás",
      kPlay: "Lejátszás / szünet", kFrame: "Egy képkocka vissza / előre (Shift: egy másodperc)", kSecond: "Egy másodperc vissza / előre", kEnds: "Ugrás az elejére / a végére",
      kMute: "Hang be / ki", kFull: "Teljes képernyő", kRange: "Szakasz elejének / végének jelölése", kEsc: "Bezárás, kilépés a teljes képernyőből, kijelölés törlése" }
  }, L);
  var WORDS = Object.assign({}, window.kitCard.words.en, window.kitCard.words[L]);
  kit.degraded(T.noHost); // no host: said once; the page still shows what it has
  window.__hermesEval = Object.assign(window.__hermesEval || {}, { "modules/": { lines: 2 } }); // runModule: errors in modules/<name> at their own line

  var realNow = performance.now.bind(performance);
  var EPOCH = Date.UTC(2026, 0, 1);
  var view = document.getElementById("mo-view"), frame = document.getElementById("mo-frame");
  var stage = document.getElementById("stage"), fxCanvas = document.getElementById("mo-fx"), controls = document.getElementById("mo-controls");
  var app = document.getElementById("mo-app");
  var fx = fxCanvas.getContext("2d");
  var editable = !C.thumb;
  var media = window.motionMedia({ T: T, longest: function () { return Math.max(W, H); }, arrived: function () { if (exporting || building || !total) return; if (!playing) renderAt(cur); strip.changed(); } });
  function parse(html) { var tp = document.createElement("template"); tp.innerHTML = html; return tp.content.firstElementChild; }

  // ------------------------------------------------------------------ the film's files
  var MIME = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml",
    woff2: "font/woff2", woff: "font/woff", ttf: "font/ttf", otf: "font/otf", mp4: "video/mp4", webm: "video/webm" };
  var MODS = {}, ASSETS = {};
  function loadFiles() {
    MODS = {}; ASSETS = {};
    Object.keys(C.files).forEach(function (p) {
      if (p.indexOf("modules/") === 0) MODS[p.slice(8)] = kit.fileText(p);
      else if (p.indexOf("assets/") === 0) {
        var name = p.slice(7), ext = (/\.([a-z0-9]+)$/i.exec(name) || [])[1], mime = MIME[(ext || "").toLowerCase()];
        var v = kit.fileUrl(p);
        if (!mime || !v) return;
        // The type comes from the extension, whatever the server guessed.
        if (v.slice(0, 5) === "data:") { var comma = v.indexOf(","), head = v.slice(5, comma); v = "data:" + mime + (/;base64/.test(head) ? ";base64" : ";charset=utf-8") + v.slice(comma); }
        ASSETS[name] = v;
      }
    });
  }
  loadFiles();
  function mjson(name, fb) { var t = MODS[name]; if (t == null) return fb; try { return JSON.parse(t); } catch (e) { return fb; } }
  var META = kit.json("film.json", {}) || {};
  var SJ = mjson("scenes.json", null);
  var REC = {};
  var RECORD_NAMES = ["retyped", "recolored", "refaced", "recut", "retouched", "added"];
  function loadRecords() { RECORD_NAMES.forEach(function (k) { REC[k] = mjson(k + ".json", null); }); }
  loadRecords();

  var W = 1920, H = 1080, FPS = 30;
  if (SJ) {
    if (SJ.width > 0 && SJ.width <= 4096) W = Math.round(SJ.width);
    if (SJ.height > 0 && SJ.height <= 4096) H = Math.round(SJ.height);
    if ([24, 25, 30, 50, 60].indexOf(SJ.fps) >= 0) FPS = SJ.fps;
  }
  var TITLE = META.title || C.title || "Film";

  // ------------------------------------------------------------------ fonts
  var TEN = {
    "plus-jakarta-sans": { f: "Plus Jakarta Sans", q: "Plus+Jakarta+Sans:wght@400;500;700;800", k: "sans" },
    "manrope": { f: "Manrope", q: "Manrope:wght@400;500;700;800", k: "sans" },
    "space-grotesk": { f: "Space Grotesk", q: "Space+Grotesk:wght@400;500;700", k: "sans" },
    "instrument-sans": { f: "Instrument Sans", q: "Instrument+Sans:wght@400;500;700", k: "sans" },
    "fraunces": { f: "Fraunces", q: "Fraunces:opsz,wght@9..144,400;9..144,700", k: "serif" },
    "dm-mono": { f: "DM Mono", q: "DM+Mono:wght@400", k: "mono" },
    "departure-mono": { f: "VT323", q: "VT323", k: "mono" },          // not on Google Fonts: the nearest pixel mono there
    "fraunces-display": { f: "Fraunces", q: "Fraunces:ital,opsz,wght@1,9..144,200", k: "serif" },
    "inter-display": { f: "Inter", q: "Inter:opsz,wght@14..32,400;14..32,700;14..32,900", k: "sans" },
    "shantell-sans": { f: "Shantell Sans", q: "Shantell+Sans:wght@400;600;700;800", k: "sans" }
  };
  var FALL = { sans: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', serif: 'Georgia, "Times New Roman", serif', mono: 'ui-monospace, "Cascadia Mono", Consolas, monospace' };
  var fontLinks = {}, fontSheets = Promise.resolve(); // fontSheets: every web font's stylesheet is in, or failed
  function googleLink(q, fallbackQ) {
    var href = "https://fonts.googleapis.com/css2?family=" + q + "&display=block";
    if (fontLinks[href]) return;
    var ln = document.createElement("link");
    ln.rel = "stylesheet"; ln.href = href; ln.setAttribute("data-mo-font", "");
    var sheet = new Promise(function (done) {
      ln.onload = function () { ln.arrived = true; done(); };
      ln.onerror = function () { if (fallbackQ && fallbackQ !== q) { delete fontLinks[href]; done(googleLink(fallbackQ)); } else done(); };
    });
    fontSheets = Promise.all([fontSheets, sheet]);
    document.head.appendChild(ln);
    fontLinks[href] = ln;
    return sheet;
  }
  /** Scenes measure their text once, as they are built, and nothing waits for the fonts: a film whose fonts came after that
   *  is built once more with them, once nobody is in the middle of something. fontsBuilt: that is done, or was not needed
   *  (the card's picture waits for it). fontsIn: the fonts themselves came, or will not. */
  var fontsAsked = false, fontsDue = false, fontsRound = 0, fontsIn = Promise.resolve(), fontsBuilt = Promise.resolve();
  function inUse() {
    if (exporting) return exporting === "drawing"; // an export still being prepared wants the build now
    var at = document.activeElement;
    return playing || pressing || !!trimming || !!dialog || !!editor.typing() || items.dragging() || at.isContentEditable || at.matches("input, textarea, select") || !!document.querySelector(OPENED);
  }
  function buildWithFonts() {
    if (!fontsAsked) return;
    fontsAsked = false;
    var round = ++fontsRound;
    fontsIn = fontSheets.then(function () {
      void stage.offsetWidth; // the faces the text uses start loading
      return document.fonts.ready;
    }).then(function () {
      if (round !== fontsRound) return; // asked again since
      var named = Object.keys(FONTS).map(function (slot) { return FONTS[slot]; }).concat(Object.keys(ASSETS)).join();
      var came = Array.from(document.fonts).some(function (face) { return face.status === "loaded" && named.indexOf(face.family.replace(/"/g, "")) >= 0; });
      fontsDue = came;
    });
    fontsBuilt = fontsIn.then(async function () {
      while (fontsDue && inUse()) await sleep(200);
      if (!fontsDue) return; // no need, or an edit had the film built meanwhile
      buildDue = true;
      await rebuild();
      picturesFrom = realNow() + OPENING_REST_MS;
    });
  }
  function slotStack(slot, v) {
    var kind = slot === "display" ? "sans" : slot;
    if (typeof v === "string" && TEN[v]) { googleLink(TEN[v].q); return '"' + TEN[v].f + '", ' + FALL[TEN[v].k === "serif" && kind !== "mono" ? "serif" : kind]; }
    if (v && typeof v === "object" && typeof v.family === "string" && /^[\w\s'-]{1,60}$/.test(v.family)) {
      var ws = (Array.isArray(v.weights) ? v.weights : [400, 700]).filter(function (w) { return w >= 100 && w <= 900; }).slice(0, 4).sort(function (a, b) { return a - b; });
      var plus = v.family.trim().replace(/\s+/g, "+");
      googleLink(plus + ":wght@" + (ws.length ? ws.join(";") : "400"), plus);
      var or = TEN[v.or] ? TEN[v.or] : null;
      if (or) googleLink(or.q);
      return '"' + v.family.trim() + '"' + (or ? ', "' + or.f + '"' : "") + ", " + FALL[or && or.k === "serif" ? "serif" : (or && or.k) || kind];
    }
    return null;
  }
  function fontSlots() {
    var f = Object.assign({}, (SJ && SJ.fonts) || {});
    var rf = REC.refaced && REC.refaced.slots;
    if (rf) Object.keys(rf).forEach(function (s) { var e = rf[s]; if (e && e.v && TEN[e.v]) f[s] = e.v; });
    return f;
  }
  var FONTS = {};
  function fontCss() {
    FONTS = {};
    var slots = fontSlots(), css = "#stage{";
    ["display", "sans", "serif", "mono"].forEach(function (s) {
      var st = slots[s] != null ? slotStack(s, slots[s]) : null;
      if (st) { FONTS[s] = st; css += "--" + s + ":" + st + ";"; }
    });
    css += "font-synthesis:style}";
    // Each font asset is a face named by its file's stem.
    Object.keys(ASSETS).forEach(function (n) {
      var m = /^(.+)\.(woff2|woff|ttf|otf)$/i.exec(n);
      if (!m) return;
      var fmt = { woff2: "woff2", woff: "woff", ttf: "truetype", otf: "opentype" }[m[2].toLowerCase()];
      css += '@font-face{font-family:"' + m[1].replace(/"/g, "") + '";src:url("' + ASSETS[n] + '") format("' + fmt + '");font-display:block}';
    });
    return css;
  }

  // ------------------------------------------------------------------ records: colors, retype, recut, retouch
  var ROLES = ["--ground", "--main", "--second", "--accent"];
  function baseVars() {
    var css = MODS["base.css"] || "", out = [], seen = {}, re = /(--[A-Za-z][\w-]*)\s*:\s*(#[0-9a-fA-F]{6})\b/g, m;
    while ((m = re.exec(css))) if (!seen[m[1]]) { seen[m[1]] = 1; out.push({ name: m[1], v: m[2] }); }
    var byRole = ROLES.map(function (r) { return out.filter(function (x) { return x.name === r; })[0]; });
    if (byRole.every(Boolean)) return byRole;
    return out.slice(0, 4);
  }
  function colorNow() {
    var base = baseVars(), rc = REC.recolored && Array.isArray(REC.recolored.colors) ? REC.recolored.colors : [];
    return base.map(function (b) {
      var e = rc.filter(function (x) { return x && x.name === b.name; })[0];
      var ok = e && typeof e.v === "string" && /^#[0-9a-fA-F]{6}$/.test(e.v) && String(e.was).toLowerCase() === b.v.toLowerCase();
      return { name: b.name, base: b.v, v: ok ? e.v : b.v };
    });
  }
  function recolorCss() {
    var cs = colorNow().filter(function (c) { return c.v.toLowerCase() !== c.base.toLowerCase(); });
    if (!cs.length) return "";
    return "#stage{" + cs.map(function (c) { return c.name + ":" + c.v + " !important"; }).join(";") + "}";
  }
  function stageBackground() {
    var bg = SJ && typeof SJ.background === "string" ? SJ.background : "#ffffff";
    var g = colorNow()[0];
    if (g && bg.toLowerCase() === g.base.toLowerCase()) bg = g.v;
    return /^(#[0-9a-fA-F]{3,8}|transparent)$/.test(bg) ? bg : "#ffffff";
  }
  var RETYPED_PLACES = {}; // by the code's words: where the ones typed over them stand among them (edit.js putWords)
  function retypeMap() {
    var m = Object.create(null);
    RETYPED_PLACES = Object.create(null);
    ((REC.retyped && REC.retyped.lines) || []).forEach(function (x) { if (x && typeof x.was === "string" && typeof x.v === "string") { m[norm(x.was)] = x.v; RETYPED_PLACES[norm(x.was)] = x.places; } });
    return m;
  }
  var LINES = window.motionLines, norm = LINES.norm, isLine = LINES.isLine, lineText = LINES.text;
  var RETYPE = {};
  function retext(s) { var k = norm(s); return RETYPE[k] != null ? RETYPE[k] : s; }
  var retyped = new WeakSet(); // words typed over once are not looked up again: they may be another line's of the code
  /** A whole element's words typed over, before TextFx makes a word of each. */
  function retypeLine(node) {
    if (retyped.has(node)) return;
    var code = lineText(node), words = RETYPE[code];
    if (words == null) words = RETYPE[norm(node.textContent)]; // a record from when the words around a <br> ran together
    if (words == null) return;
    retyped.add(node);
    LINES.put(node, norm(words), RETYPED_PLACES[code]);
  }
  function applyRetype(root) {
    if (!Object.keys(RETYPE).length) return;
    LINES.of(root).forEach(function (line) { if (!line.hasAttribute("data-mo-text")) retypeLine(line); });
    // words beside other elements, those of a drawing, and a tag's alone (a record from when each was a line of its own)
    var tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), n, list = [];
    while ((n = tw.nextNode())) if (!isLine(n.parentElement) && !n.parentElement.closest(".mo-word") && !retyped.has(LINES.at(n.parentElement, root))) list.push(n);
    list.forEach(function (n) {
      var s = n.textContent, k = norm(s);
      if (k && RETYPE[k] != null) n.textContent = s.replace(s.trim(), function () { return RETYPE[k]; });
    });
  }

  // ------------------------------------------------------------------ styles the film wears
  var styles = {};
  function styleEl(key, css) {
    var s = styles[key];
    if (!s) { s = styles[key] = document.createElement("style"); s.setAttribute("data-mo", key); document.head.appendChild(s); }
    if (s.textContent !== (css || "")) { // the same again would load its fonts again
      s.textContent = css || "";
      if (key === "fonts") fontsAsked = true;
    }
    return s;
  }
  var DETERMINISM = "#stage *,#stage *::before,#stage *::after{transition:none!important;animation:none!important;scroll-behavior:auto!important}";
  // The film never wears the host's theme: its own text colour and face and a light colour scheme, under
  // whatever the film sets (motion.css says the same for the page). Size and line height are left alone.
  var STAGE_FONT = '"Inter", "Segoe UI Variable Text", "Segoe UI", ui-sans-serif, system-ui, -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif';
  var STAGE_DEFAULTS = "*{box-sizing:border-box}:where(#stage a[href]){color:inherit;text-decoration:underline}#stage{color:#0f1720;font:400 14px/1.5 " + STAGE_FONT + ";font-feature-settings:'cv11','ss01';color-scheme:light}";
  var STAGE_BASE = ".mo-scene{position:absolute;left:0;top:0;overflow:hidden}.mo-scene[hidden],.mo-item[hidden]{display:none!important}" +
    ".mo-clip,.mo-items{position:absolute;left:0;top:0;width:100%;height:100%}.mo-items{z-index:2147483000}" +
    ".mo-card{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:center;padding:0 160px;background:#f5f7fa;color:#0f1720;font-family:system-ui,-apple-system,'Segoe UI',sans-serif}" +
    ".mo-card .n{font-size:30px;letter-spacing:.14em;text-transform:uppercase;opacity:.55}.mo-card .t{font-size:120px;font-weight:700;line-height:1.05;margin:18px 0 26px}" +
    ".mo-card .d{font-size:38px;line-height:1.35;max-width:1300px;opacity:.75}.mo-card .s{position:absolute;left:160px;bottom:90px;font-size:26px;letter-spacing:.1em;text-transform:uppercase;opacity:.45}" +
    ".mo-rough{filter:grayscale(1) contrast(1.15)}";
  function filmCssText() {
    return STAGE_DEFAULTS + ["ds", "fonts", "base", "recolor", "retouch", "stage", "det"].map(function (k) { return styles[k] ? styles[k].textContent : ""; }).join("\n") + STAGE_BASE;
  }

  // ------------------------------------------------------------------ boot
  // scenes: the film's own, in the order of scenes.json. clips: how the person's cut plays them (cut.js), timeline: those that
  // play, one block each, with what their scene has (its id, el, state...).
  var scenes = [], clips = [], timeline = [], total = 0, CUT = null, custom = false, env = null, fk = null, score = null, live = null, failedModules = {};
  var bootErr = null;

  function validate() {
    if (!SJ || typeof SJ !== "object") return T.bad;
    var list = SJ.scenes;
    if (!Array.isArray(list)) return T.bad;
    if (list.length > 24) return T.badScenes + T.manyScenes;
    var seen = {}, sum = 0;
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      if (!s || typeof s.id !== "string" || !/^[a-z][a-z0-9-]{0,31}$/.test(s.id)) return T.badScenes + T.badId.replace("{n}", i + 1);
      if (seen[s.id]) return T.badScenes + T.sameId.replace("{n}", s.id);
      seen[s.id] = 1;
      if (!(typeof s.dur === "number" && s.dur > 0)) return T.badScenes + T.badDur.replace("{n}", s.id);
      sum += s.dur;
    }
    if (sum > 300) return T.badScenes + T.tooLong;
    return null;
  }

  function runModule(name, code, k) {
    if (code == null) return false;
    try {
      new Function("kit", String(code) + "\n//# sourceURL=modules/" + name)(k);
      return true;
    } catch (e) {
      failedModules[name] = String(e && e.message || e);
      console.error("modules/" + name + ":", e);
      return false;
    }
  }

  function sceneById(id) { return scenes.filter(function (s) { return s.id === id; })[0] || null; }
  /** The scenes a person added after another: one picture or video each ("media-1"), said by their own entries of the cut. */
  function layMediaScenes() {
    var entries = (REC.recut && Array.isArray(REC.recut.scenes) ? REC.recut.scenes : []).filter(function (entry) {
      return entry && /^media-\d{1,4}$/.test(entry.id) && media.kindOf(String(entry.media)) && entry.secs > 0 && entry.secs <= 300;
    });
    scenes = scenes.filter(function (sc) {
      if (!sc.media || entries.some(function (entry) { return entry.id === sc.id && entry.media === sc.media; })) return true;
      env.videos = env.videos.filter(function (one) { return one.scene !== sc.id; });
      sc.holder.remove();
      return false;
    });
    entries.forEach(function (entry) { if (!sceneById(entry.id)) addMediaScene(entry); });
  }
  function addMediaScene(entry) {
    var el = parse('<div class="mo-scene" hidden></div>'), holder = parse('<div class="mo-clip"></div>'), last = scenes[scenes.length - 1];
    el.setAttribute("data-scene", entry.id);
    el.style.width = W + "px"; el.style.height = H + "px";
    holder.appendChild(el); stage.insertBefore(holder, last ? last.holder.nextSibling : null);
    var node = media.fill(el, entry.media), name = entry.media.replace(/\.\w+$/, "");
    if (node.tagName === "VIDEO") env.videos.push({ v: node, start: 0, scene: entry.id });
    scenes.push({ id: entry.id, index: scenes.length, codeName: name, name: name, desc: "", dur: entry.secs, start: last ? last.start + last.dur : 0, el: el, holder: holder, def: { render: function () {} }, state: "ok", media: entry.media });
  }
  /** The person's cut over the scenes, and what plays of it. */
  function layCut() {
    var at = 0;
    layMediaScenes();
    clips = CUTS.read(scenes, REC.recut);
    timeline = CUTS.played(clips).map(function (cut, i) {
      var clip = Object.create(sceneById(cut.scene));
      Object.assign(clip, { clip: cut.key, index: i, name: cut.name || clip.codeName, from: cut.from, to: cut.to, rate: cut.rate, whole: cut.length,
        pstart: at, pdur: (cut.to - cut.from) * cut.length / clip.dur, transition: i ? cut.transition : "", motion: cut.motion, recut: cut.entry });
      at += clip.pdur;
      return clip;
    });
    total = at; curScene = null;
  }
  function playedIn(clip, local) { return CUTS.playedAt(clip, local); }
  function localIn(clip, pt) { return Math.max(clip.from, Math.min(clip.to, CUTS.localAt(clip, pt))); }
  /** The clip that shows this second of a scene, or the nearest to it: the one asked for (key: a clip's, or the scene's id),
   *  the scene's own, any other of the scene. null: none of the scene plays. */
  function clipOf(key, local) {
    var alike = timeline.filter(function (c) { return c.id === CUTS.sceneIdOf(key); });
    function off(c) { return local < c.from ? c.from - local : local < c.to || (local === c.to && c.to === c.dur) ? 0 : local - c.to + 1e-6; }
    function rank(c) { return c.clip === key ? 0 : c.clip === c.id ? 1 : 2; }
    return alike.sort(function (a, b) { return off(a) - off(b) || rank(a) - rank(b); })[0] || null;
  }
  /** The film's time as played; of a scene that no longer plays: where the next one that does begins. */
  function fmap(ft) {
    if (custom || !timeline.length) return ft;
    var at = scenes.filter(function (s) { return ft < s.start + s.dur; })[0] || scenes[scenes.length - 1], clip = clipOf(at.id, ft - at.start);
    if (clip) return playedIn(clip, Math.max(clip.from, Math.min(clip.to, ft - at.start)));
    var next = timeline.filter(function (c) { return c.start > at.start; })[0];
    return next ? next.pstart : total;
  }
  function unmap(pt) {
    if (custom || !timeline.length) return pt;
    var clip = sceneAt(pt);
    return clip.start + localIn(clip, pt);
  }
  function sceneAt(pt) {
    for (var i = 0; i < timeline.length; i++) if (pt < timeline[i].pstart + timeline[i].pdur) return timeline[i];
    return timeline[timeline.length - 1];
  }

  async function boot(sized) {
    bootErr = null; failedModules = {}; scenes = []; clips = []; timeline = []; total = 0; ghost = null; CUT = null; custom = false;
    stage.textContent = "";
    RETYPE = retypeMap();
    stage.style.width = W + "px"; stage.style.height = H + "px";
    stage.style.background = stageBackground();
    frame.style.width = W + "px"; frame.style.height = H + "px";
    fxCanvas.width = W; fxCanvas.height = H; fxCanvas.style.width = W + "px"; fxCanvas.style.height = H + "px";
    // The design system the film was built on: the copy it carries (scenes.json designSystems[0], ds/<namespace>/),
    // its tokens as CSS variables under base.css. A film from before the copy asks Hermes, briefly.
    var dsRec = SJ && ((Array.isArray(SJ.designSystems) && SJ.designSystems[0]) || SJ.designSystem);
    if (dsRec && window.dsKit && !styles.ds) {
      try {
        var ds = window.dsKit.local(dsRec) || await Promise.race([window.dsKit.load(dsRec === true ? null : dsRec), new Promise(function (r) { setTimeout(function () { r(null); }, 3000); })]);
        if (ds) stage.setAttribute("data-theme", window.dsKit.worn(ds, dsRec));
        styleEl("ds", ds ? window.dsKit.scoped(ds, "mo-film", stage.getAttribute("data-theme")) : "");
      } catch (e) { styleEl("ds", ""); }
    }
    styleEl("fonts", fontCss());
    styleEl("base", MODS["base.css"] || "");
    styleEl("recolor", recolorCss());
    styleEl("retouch", "");
    styleEl("stage", "#stage{width:" + W + "px;height:" + H + "px}");
    styleEl("det", DETERMINISM);
    // Hand-drawn boil for rough scenes: three displacement maps, stepped at 12 fps.
    stage.appendChild(parse('<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>' + [0, 1, 2].map(function (i) {
      return '<filter id="mo-boil-' + i + '"><feTurbulence type="fractalNoise" baseFrequency="0.02" numOctaves="2" seed="' + (i * 7 + 3) + '"/><feDisplacementMap in="SourceGraphic" scale="5"/><feColorMatrix type="saturate" values="0"/></filter>';
    }).join("") + "</defs></svg>"));

    env = { W: W, H: H, fps: FPS, root: stage, fx: fx, modules: MODS, assets: ASSETS, fonts: FONTS, raster: rasterNode, videos: [],
      text: retext, retype: retypeLine, scenes: {}, scoreFns: [], buildCut: function () { return { __scenes: true }; } };
    fk = FK.make(env);
    window.W = undefined;
    var err = SJ ? validate() : null;
    var list = !err && SJ ? SJ.scenes : [];
    // Scene stages exist before any module runs: a module's kit is its scene's own.
    var fstart = 0;
    list.forEach(function (s, i) {
      var el = parse('<div class="mo-scene" hidden></div>'), holder = parse('<div class="mo-clip"></div>');
      el.setAttribute("data-scene", s.id);
      el.style.width = W + "px"; el.style.height = H + "px";
      holder.appendChild(el); stage.appendChild(holder); // a transition moves the holder: the scene's own style is its code's
      scenes.push({ id: s.id, index: i, codeName: String(s.name || s.id), desc: String(s.desc || ""), dur: s.dur, start: fstart, el: el, holder: holder, def: null, state: "missing" });
      fstart += s.dur;
    });
    layCut();
    scenes.forEach(function (sc) {
      sc.name = nameOf(sc, clips);
      sc.kit = fk.sceneKit({ stage: sc.el, start: sc.start, dur: sc.dur, id: sc.id, name: sc.name });
    });
    runModule("shared.js", MODS["shared.js"], fk);
    if (window.W === undefined) window.W = {};
    var script = MODS["script.js"] != null ? MODS["script.js"] : "window.CUT = kit.scenes();";
    window.CUT = undefined;
    runModule("script.js", script, fk);
    CUT = window.CUT;
    if (CUT && !CUT.__scenes && typeof CUT.render === "function") {
      // A film with no list of scenes (later.md): window.CUT is the whole film.
      custom = true; scenes = []; clips = []; timeline = []; stage.querySelectorAll(".mo-clip").forEach(function (n) { n.remove(); });
      var wide = Math.round(CUT.width), high = Math.round(CUT.height);
      if (!sized && wide > 0 && wide <= 4096 && high > 0 && high <= 4096 && (wide !== W || high !== H)) {
        W = wide; H = high; return boot(true); // once: the script may say another size each time
      }
      if ([24, 25, 30, 50, 60].indexOf(CUT.fps) >= 0) FPS = CUT.fps;
      total = Math.min(300, Math.max(0.1, +CUT.duration || 1));
      if (CUT.background) stage.style.background = CUT.background;
    } else if (err) {
      bootErr = err;
    } else {
      scenes.forEach(function (sc) {
        runModule("scene-" + sc.id + ".js", MODS["scene-" + sc.id + ".js"], sc.kit);
        var def = env.scenes[sc.id];
        if (def && typeof def.render === "function") { sc.def = def; sc.state = "loaded"; }
        else if (MODS["scene-" + sc.id + ".js"] != null) {
          sc.state = "failed";
          // one that threw is logged by runModule; ha_check reads these
          if (!failedModules["scene-" + sc.id + ".js"]) console.error("scene " + sc.id + ": " + (def ? "kit.scene('" + sc.id + "') has no render(t)" : "the module never called kit.scene('" + sc.id + "')"));
        }
      });
      if (!scenes.length) bootErr = T.noFilm;
    }
    runModule("score.js", MODS["score.js"], fk);

    if (custom) {
      try { if (CUT.init) await CUT.init(fk); } catch (e) { console.error("CUT.init:", e); bootErr = String(e && e.message || e); }
      applyRetype(stage);
    } else {
      for (var i = 0; i < scenes.length; i++) await initScene(scenes[i]);
    }
    buildScore();
    applyRetouch();
    items.mount(); // over all the film drew
    return true;
  }
  /** What a scene is called: the name its own clip was given by hand, else its code's. */
  function nameOf(sc, cuts) {
    var own = cuts.filter(function (c) { return c.key === sc.id; })[0];
    return own && own.name || sc.codeName;
  }

  function nameCard(sc, why) {
    var old = sc.el.querySelector(":scope > .mo-card");
    if (old) old.remove();
    if (why !== "failed") sc.el.textContent = "";
    var c = parse('<div class="mo-card' + (why === "failed" ? " failed" : "") + '"><div class="n"></div><div class="t"></div><div class="d"></div><div class="s"></div></div>');
    c.querySelector(".n").textContent = T.scene + " " + (sc.index + 1) + " " + T.of + " " + scenes.length;
    c.querySelector(".t").textContent = sc.name;
    c.querySelector(".d").textContent = sc.desc;
    c.querySelector(".s").textContent = why === "failed" ? T.failed : T.soon;
    if (why === "failed") { Array.prototype.forEach.call(sc.el.children, function (n) { n.style.visibility = "hidden"; }); c.style.visibility = "visible"; }
    sc.el.appendChild(c);
  }

  async function initScene(sc) {
    scenes.forEach(function (o) { o.el.hidden = o !== sc; });
    if (!sc.def) { nameCard(sc, sc.state === "failed" ? "failed" : "missing"); return; }
    try {
      if (typeof sc.def.init === "function") await sc.def.init.call(sc.def, sc.kit);
      applyRetype(sc.el);
      frozen(0, function () { sc.def.render.call(sc.def, 0, sc.kit); });
      sc.state = "ok";
      if (sc.def.rough) sc.el.classList.add("mo-rough");
    } catch (e) {
      sc.state = "failed"; sc.err = String(e && e.message || e);
      console.error("scene " + sc.id + ":", e);
      nameCard(sc, "failed");
    }
  }

  function buildScore() {
    var Tm = { END: custom ? total : scenes.reduce(function (a, s) { return a + s.dur; }, 0) }, runs = CUTS.runs(timeline, Tm.END);
    scenes.forEach(function (s) { Tm[s.id] = s.start; });
    var fns = env.scoreFns.slice();
    if (custom && typeof CUT.score === "function") fns.push(function (S) { CUT.score(S, fk); });
    score = fns.length ? SND.build(fns, Tm, total, function (t, dur, sustained) { return custom ? [{ t: t, dur: dur }] : CUTS.places(runs, t, dur, sustained); }) : null;
    if (live) live.close();
    live = score && score.events.length ? SND.Live(score) : null;
  }

  // ------------------------------------------------------------------ retouch (the page's record of one thing's look)
  function hashWords(s) { return ("00000000" + FK.hash(norm(s)).toString(16)).slice(-8); }
  function partsOf(sc, tag, cls) {
    var want = String(cls || "").split(/\s+/).filter(Boolean);
    return Array.prototype.filter.call(sc.el.getElementsByTagName(tag), function (n) {
      var c = (n.getAttribute("class") || "").split(/\s+/);
      return want.every(function (w) { return c.indexOf(w) >= 0; }) && !n.closest(".mo-card");
    });
  }
  var RT_KEYS = {
    ink: function (v) { return "color:" + v; }, px: function (v) { return "font-size:" + v + "px"; }, weight: function (v) { return "font-weight:" + v; },
    italic: function (v) { return "font-style:" + (+v ? "italic" : "normal"); }, leading: function (v) { return v === "normal" ? "" : "line-height:" + v; },
    tracking: function (v) { return "letter-spacing:" + v + "em"; }, align: function (v) { return /^(left|center|right|justify)$/.test(v) ? "text-align:" + v : ""; },
    fill: function (v) { return "background:" + v; }, size: function (v) { return v >= 0.1 && v <= 4 ? "scale:" + v : ""; },
    radius: function (v) { return v >= 0 && v <= 2000 ? "border-radius:" + v + "px" : ""; }, hidden: function (v) { return +v === 1 ? "opacity:0;visibility:hidden" : ""; },
    svgfill: function (v) { return "fill:" + v; }, svgstroke: function (v) { return "stroke:" + v; }
  };
  var COLOR_RE = /^#([0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
  function rtValueOk(k, v) {
    if (k === "ink" || k === "fill" || k === "svgfill" || k === "svgstroke") return typeof v === "string" && COLOR_RE.test(v);
    if (k === "align") return typeof v === "string";
    if (k === "leading" && v === "normal") return true;
    return typeof v === "number" && isFinite(v);
  }
  function applyRetouch() {
    var layers = (REC.retouched && REC.retouched.layers) || [], css = "";
    stage.querySelectorAll("[data-mo-rt]").forEach(function (n) { n.removeAttribute("data-mo-rt"); });
    layers.forEach(function (e, i) {
      if (!e || typeof e.id !== "string") return;
      var m = /^([a-z][a-z0-9-]*|film)-\d+\/([a-zA-Z][\w-]*)$/.exec(e.id);
      if (!m) return;
      var sc = sceneById(m[1]);
      if (!sc && !custom) return;
      var list = sc ? partsOf(sc, m[2], e.cls) : Array.prototype.slice.call(stage.getElementsByTagName(m[2]));
      var kin = Array.isArray(e.kin) ? e.kin : [0];
      var node = list[kin[0] | 0];
      if (kin[2]) { var byHash = list.filter(function (n) { return hashWords(lineText(n)) === kin[2]; }); if (byHash.length) node = byHash[0]; }
      if (!node) return;
      var decl = [];
      Object.keys(RT_KEYS).forEach(function (k) {
        var p = e[k];
        if (!p || typeof p !== "object" || !rtValueOk(k, p.v)) return;
        var d = RT_KEYS[k](p.v);
        if (d) decl.push(d.split(";").map(function (x) { return x + " !important"; }).join(";"));
      });
      if (!decl.length) return;
      node.setAttribute("data-mo-rt", String(i));
      css += '#stage [data-mo-rt="' + i + '"]{' + decl.join(";") + "}";
    });
    styleEl("retouch", css);
    dropGhost();
  }

  // ------------------------------------------------------------------ determinism and rendering
  function frozen(t, fn) {
    var dn = Date.now, mr = Math.random, ms = Math.round(t * 1000);
    Date.now = function () { return EPOCH + ms; };
    performance.now = function () { return ms; };
    Math.random = FK.rng("frame:" + ms);
    try { return fn(); } finally { Date.now = dn; delete performance.now; if (performance.now === undefined) performance.now = realNow; Math.random = mr; }
  }

  var cur = 0, curScene = null;
  /** copying: drawn only to be copied, the film's videos stay where they are. */
  function renderAt(t, copying) {
    t = Math.max(0, Math.min(total, t));
    cur = t;
    fx.setTransform(1, 0, 0, 1, 0, 0); fx.clearRect(0, 0, W, H);
    env.videos.forEach(function (x) { x.want = null; });
    if (custom) {
      frozen(t, function () { try { CUT.render(t, fk); } catch (e) { console.error("CUT.render:", e); } });
      items.draw(t);
      syncVideos(t);
      return;
    }
    if (!timeline.length) return;
    var clip = sceneAt(t), mix = clip.transition ? Math.min(MIX, clip.pdur / 2) : 0, share = mix ? (t - clip.pstart) / mix : 1, before = share < 1 ? timeline[clip.index - 1] : null;
    if (clip !== curScene || before !== mixedWith) {
      scenes.forEach(function (s) { s.el.hidden = s.el !== clip.el && !(before && s.el === before.el); });
      curScene = clip; mixedWith = before;
    }
    if (before) {
      drawScene(before, before.to, t);
      if (before.el === clip.el) keepGhost(before); else dropGhost();
      // shortcut: the film has one effects canvas, so the scene before loses its effects during the transition; give each its own once that shows
      fx.setTransform(1, 0, 0, 1, 0, 0); fx.clearRect(0, 0, W, H);
    } else dropGhost();
    drawScene(clip, localIn(clip, t), t);
    dress(clip, before, share, t);
    items.draw(t);
    if (!copying) syncVideos(t);
  }
  function drawScene(clip, local, t) {
    var sc = sceneById(clip.id);
    sc.local = local;
    if (sc.state !== "ok") return;
    frozen(t, function () {
      try { sc.def.render.call(sc.def, local, sc.kit); }
      catch (e) { sc.state = "failed"; sc.err = String(e && e.message || e); console.error("scene " + sc.id + ":", e); nameCard(sc, "failed"); refreshSegs(); }
    });
    if (sc.def.rough) sc.el.style.filter = "url(#mo-boil-" + (Math.floor(t * 12) % 3) + ")";
  }

  // ------------------------------------------------------------------ transitions: a scene comes in over the last frame of the one before
  var MIX = 0.5, mixedWith = null, ghost = null, dressed = [];
  /** The last frame of a part of the very scene that comes in: its one drawing can't be at two moments, so a still of it stands in. */
  function keepGhost(before) {
    if (ghost && ghost.of === before) return;
    dropGhost();
    ghost = { of: before, el: parse('<div class="mo-clip"></div>') };
    ghost.el.appendChild(stillOf(before.el));
    stage.insertBefore(ghost.el, before.holder);
  }
  function dropGhost() { if (ghost) ghost.el.remove(); ghost = null; }
  /** A clip's holder wears its movement and the transition it comes in by. */
  function dress(clip, before, share, t) {
    dressed.forEach(function (el) { el.removeAttribute("style"); });
    dressed = [clip.holder];
    var move = moveOf(clip, t), moveCss = moveOf.css(move);
    effectsMove = move;
    fxCanvas.style.transform = moveCss;
    if (!before) { if (move) clip.holder.setAttribute("style", "transform:" + moveCss); return; }
    var under = ghost ? ghost.el : before.holder, p = FK.eio(share), rest = (1 - p) * 100, ground = "background:" + stage.style.background + ";", push = clip.transition === "push";
    function moved(slide, css) { var all = [slide, css].filter(Boolean).join(" "); return all ? "transform:" + all : ""; }
    under.setAttribute("style", ground + "z-index:0;" + moved(push && "translateX(" + -p * 100 + "%)", moveOf.css(moveOf(before, clip.pstart))));
    clip.holder.setAttribute("style", ground + "z-index:1;" + { fade: "opacity:" + p + ";", push: "", wipe: "clip-path:inset(0 " + rest + "% 0 0);",
      iris: "clip-path:circle(" + p * 71 + "% at 50% 50%);" }[clip.transition] + moved(push && "translateX(" + rest + "%)", moveCss));
    dressed.push(under);
  }
  /** What the clip's push in and shake do to its picture at the played moment t (cut.js movedAt); null: nothing. */
  var effectsMove = null; // the same for the effects canvas, which lies over every scene
  function moveOf(clip, t) { return CUTS.movedAt(clip.motion, Math.max(0, Math.min(1, (t - clip.pstart) / clip.pdur)), t - clip.pstart); }
  moveOf.css = function (move) { return move ? "translate(" + move.x + "%," + move.y + "%) rotate(" + move.turn + "deg) scale(" + move.scale + ")" : ""; };
  /** The effects as they are now, over a picture of w x height. */
  function drawEffects(g, w, height) {
    g.save();
    if (effectsMove) {
      g.translate(w / 2 + effectsMove.x / 100 * w, height / 2 + effectsMove.y / 100 * height);
      g.rotate(effectsMove.turn * Math.PI / 180); g.scale(effectsMove.scale, effectsMove.scale);
      g.translate(-w / 2, -height / 2);
    }
    g.drawImage(fxCanvas, 0, 0, w, height);
    g.restore();
  }

  function videoTime(x, t) {
    var sc = x.scene && sceneById(x.scene), base = sc ? sc.local || 0 : unmap(t), vt = x.want != null ? x.want : base - x.start, d = x.v.duration;
    if (x.loop && d > 0) vt = ((vt % d) + d) % d;
    else if (d > 0) vt = Math.min(vt, d - 0.001);
    return Math.max(0, vt);
  }
  function syncVideos(t) {
    env.videos.forEach(function (x) {
      var vt = videoTime(x, t), shown = x.item ? !x.away : !x.scene || (curScene && curScene.id === x.scene) || (mixedWith && mixedWith.id === x.scene);
      if (playing && shown) {
        if (Math.abs(x.v.currentTime - vt) > 0.25) x.v.currentTime = vt;
        if (x.v.paused) x.v.play().catch(function () {});
      } else {
        if (!x.v.paused) x.v.pause();
        if (Math.abs(x.v.currentTime - vt) > 0.5 / FPS) x.v.currentTime = vt;
      }
    });
  }
  function seekVideosExact(t) {
    return Promise.all(env.videos.map(function (x) {
      var vt = videoTime(x, t);
      if (!x.v.paused) x.v.pause();
      if (x.away || Math.abs(x.v.currentTime - vt) < 0.001 || !(x.v.readyState >= 1)) return null;
      return new Promise(function (r) {
        var done = function () { x.v.removeEventListener("seeked", done); r(); };
        x.v.addEventListener("seeked", done); x.v.currentTime = vt; setTimeout(done, 1500);
      });
    }));
  }

  // ------------------------------------------------------------------ pictures: the stage as an image (Export, kit.raster)
  function rasterNode(node, o) {
    o = o || {};
    var w = o.width || W, hh = o.height || H, sc = o.scale || 1;
    var wrap = document.createElement("div");
    wrap.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");
    wrap.setAttribute("class", "mo-film"); // the design system's CSS is the film's alone
    if (stage.hasAttribute("data-theme")) wrap.setAttribute("data-theme", stage.getAttribute("data-theme"));
    wrap.setAttribute("style", "position:relative;width:" + w + "px;height:" + hh + "px;overflow:hidden");
    wrap.appendChild(node.cloneNode(true));
    return svgImage(wrap, w, hh, filmCssText() + (o.css || "")).then(function (img) {
      var c = document.createElement("canvas"); c.width = Math.round(w * sc); c.height = Math.round(hh * sc);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      return c;
    });
  }
  // The head of the picture (its size and the film's CSS, with the export's inlined fonts hundreds of KB) is the
  // same frame after frame: it is URI-encoded once and kept.
  var svgHead = { w: 0, hh: 0, css: null, enc: "" };
  function svgImage(node, w, hh, css) {
    return new Promise(function (resolve, reject) {
      if (svgHead.w !== w || svgHead.hh !== hh || svgHead.css !== css) {
        svgHead = { w: w, hh: hh, css: css, enc: encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + hh + '"><foreignObject width="100%" height="100%">' +
          '<style xmlns="http://www.w3.org/1999/xhtml"><![CDATA[' + css.replace(/]]>/g, "") + "]]></style>") };
      }
      var xhtml = new XMLSerializer().serializeToString(node);
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error("frame picture failed")); };
      img.src = "data:image/svg+xml;charset=utf-8," + svgHead.enc + encodeURIComponent(xhtml + "</foreignObject></svg>");
    });
  }
  /** A copy of a drawn node as it is now: clips and canvases as pictures of their current frame. */
  function stillOf(n) {
    var c = n.cloneNode(true), lv = n.querySelectorAll("video,canvas"), cl = c.querySelectorAll("video,canvas");
    for (var i = 0; i < lv.length; i++) {
      try {
        var src = lv[i], cw = src.videoWidth || src.width, ch = src.videoHeight || src.height;
        var cv = document.createElement("canvas"); cv.width = Math.max(1, cw); cv.height = Math.max(1, ch);
        if (cw && ch) cv.getContext("2d").drawImage(src, 0, 0);
        var im = document.createElement("img");
        im.setAttribute("src", cv.toDataURL("image/png"));
        im.setAttribute("style", (cl[i].getAttribute("style") || "") + ";object-fit:" + (getComputedStyle(src).objectFit || "contain"));
        if (cl[i].getAttribute("class")) im.setAttribute("class", cl[i].getAttribute("class"));
        var rr = src.getBoundingClientRect(), k = frame.getBoundingClientRect().width / W || 1;
        im.style.width = rr.width / k + "px"; im.style.height = rr.height / k + "px";
        cl[i].replaceWith(im);
      } catch (e) { cl[i].remove(); }
    }
    return c;
  }
  /** The current frame of the stage (only what is on show) as an image. */
  var exportFontCss = "";
  function snapshot() { return svgImage(stageCopy(), W, H, filmCssText() + exportFontCss); }
  function stageCopy() {
    var root = stage.cloneNode(false);
    root.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");
    root.style.background = stage.style.background;
    var defs = stage.querySelector(":scope > svg");
    if (defs) root.appendChild(defs.cloneNode(true));
    Array.prototype.forEach.call(stage.children, function (n) {
      var away = n.classList.contains("mo-clip") && n.firstElementChild.hidden;
      if (n !== defs && !away) root.appendChild(stillOf(n));
    });
    items.lighten(root);
    return root;
  }
  /** Web fonts inlined as data: URIs, so they show inside the exported pictures (latin subsets). */
  var fontInline = null, fontsFailed = false; // fontsFailed: the next export asks again
  function inlineFonts() {
    if (fontInline) return fontInline;
    var hrefs = Object.keys(fontLinks);
    if (!hrefs.length) return (fontInline = Promise.resolve({ css: "", ok: true }));
    return (fontInline = Promise.all(hrefs.map(function (href) {
      return fetch(href).then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); }).then(function (css) {
        var blocks = css.split(/(?=\/\*\s*[\w-]+\s*\*\/)/).filter(function (b) { return !/^\/\*/.test(b) || /^\/\*\s*(latin|latin-ext)\s*\*\//.test(b); });
        return Promise.all(blocks.map(function (b) {
          var urls = []; b.replace(/url\((https:[^)]+)\)/g, function (_, u) { urls.push(u); });
          return Promise.all(urls.map(function (u) {
            return fetch(u).then(function (r) { return r.arrayBuffer(); }).then(function (buf) {
              var bin = "", by = new Uint8Array(buf);
              for (var i = 0; i < by.length; i += 32768) bin += String.fromCharCode.apply(null, by.subarray(i, i + 32768));
              b = b.split(u).join("data:font/woff2;base64," + btoa(bin));
            });
          })).then(function () { return b; });
        })).then(function (bs) { return bs.join("\n"); });
      });
    })).then(function (list) { return { css: list.join("\n"), ok: true }; }, function () { fontsFailed = true; return { css: "", ok: false }; }));
  }
  /** One full frame (stage + kit.fx) drawn into a canvas of size cw×ch. seeThrough: a film with no background keeps none (a video has to: black). */
  async function drawFrame(t, canvas, seeThrough) {
    renderAt(t);
    await media.ready();
    await seekVideosExact(t);
    var img = await snapshot(), g = canvas.getContext("2d");
    g.clearRect(0, 0, canvas.width, canvas.height);
    [seeThrough ? "transparent" : "#000", stage.style.background || "#fff"].forEach(function (ground) {
      g.fillStyle = ground;
      g.fillRect(0, 0, canvas.width, canvas.height);
    });
    g.drawImage(img, 0, 0, canvas.width, canvas.height);
    drawEffects(g, canvas.width, canvas.height);
  }

  // ------------------------------------------------------------------ playback
  var stopAt = null; // a scene played on its own ends here
  var playing = false, wall0 = 0, t0 = 0, raf = 0, loop = false, muted = true, speed = 1;
  function clock() { return playing ? t0 + (realNow() - wall0) / 1000 * speed : cur; }
  // The score is scheduled in real seconds, so it only sounds at 1×.
  function setSpeed(s) {
    if (playing) { t0 = clock(); wall0 = realNow(); }
    speed = s;
    if (speed !== 1) { if (live) live.stop(); } else startSound();
  }
  function play() {
    if (playing || !total || exporting) return;
    setBoard(false);
    if (cur >= total - 1e-3) cur = 0;
    playing = true; t0 = cur; wall0 = realNow();
    startSound();
    raf = requestAnimationFrame(tick);
    ui();
  }
  function pause() {
    if (!playing) return;
    cur = clock(); playing = false; stopAt = null;
    cancelAnimationFrame(raf);
    if (live) live.stop();
    renderAt(cur);
    ui();
  }
  function toggle() { if (playing) pause(); else play(); }
  function startSound() { if (live && !muted && playing && speed === 1) { live.start(cur, clock); live.setVolume(volume); } }
  function tick() {
    if (!playing) return;
    var t = clock(), end = stopAt;
    if (end != null && t >= end) { pause(); seek(end); return; }
    if (t >= total) {
      if (loop) { t = 0; t0 = 0; wall0 = realNow(); renderAt(0); startSound(); }
      else { renderAt(total); playing = false; if (live) live.stop(); ui(); return; }
    }
    renderAt(t);
    ui();
    raf = requestAnimationFrame(tick);
  }
  function seek(t) {
    if (exporting) return;
    movedAt = realNow();
    t = Math.max(0, Math.min(total, t)); stopAt = null;
    if (playing) { t0 = t; wall0 = realNow(); renderAt(t); startSound(); }
    else renderAt(t);
    ui();
  }
  function playClip(key) {
    var clip = sceneOf(key);
    pause(); seek(clip.pstart); play();
    stopAt = clip.pstart + clip.pdur - 0.5 / FPS; // its last frame, not the next one's first
  }
  function stepFrame(n) { pause(); seek((Math.round(cur * FPS) + n) / FPS); }

  // ------------------------------------------------------------------ chrome
  function fmtShort(t) { var s = Math.floor(t); return Math.floor(s / 60) + ":" + ("0" + (s % 60)).slice(-2); }
  function fmtTenths(t) { var tenths = Math.round(t * 10); return Math.floor(tenths / 600) + ":" + ("0" + Math.floor(tenths / 10) % 60).slice(-2) + "." + tenths % 10; }
  function fmtFrames(t) {
    var frames = Math.round(t * FPS), seconds = Math.floor(frames / FPS);
    return [Math.floor(seconds / 60), seconds % 60, frames % FPS].map(function (n) { return ("0" + n).slice(-2); }).join(":");
  }
  // numbers in the app's language, one shape everywhere (the blocks, the Length field, the speeds): the kit's
  function secLabel(d) { return kit.num(d, 1) + " " + T.s; }
  /** New words in the text node that is there: a node taken out anywhere ends the browser's typing run (Ctrl+Z would
   *  then take back a letter, not the run). */
  function sayIn(el, text) {
    if (!el.firstChild) el.textContent = text;
    else if (el.firstChild.data !== text) el.firstChild.data = text;
  }
  function cbtn(html, title, fn, cls) {
    var b = h("button", { type: "button", "class": "kit-btn" + (cls ? " " + cls : ""), title: title, "aria-label": title, html: html });
    b.addEventListener("click", fn);
    return b;
  }
  function pressed(b, on) { b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", String(on)); }
  function titled(b, title) { b.title = title; b.setAttribute("aria-label", title); }
  function words(icon, text) { return kit.icon(icon) + "<span>" + kit.esc(text) + "</span>"; }
  function sep() { return h("span", { "class": "mo-sep" }); }

  // The top row: what a rough cut still needs; the save state, Present, Properties and Comment at the right.
  // Export is in the host's title menu, in "…" where there is no such host.
  var statusEl = h("span", { "class": "mo-status", "aria-live": "polite" });
  var saveBtn = kit.labelled(kit.button(T.save, "", function () { saves.save(); }, T.save), T.save);
  saveBtn.classList.add("mo-save"); saveBtn.hidden = true;
  var roughBadge = h("span", { "class": "mo-badge", text: T.rough, hidden: true });
  var contBtn = cbtn(words("next", T.cont), T.cont, function () { sendToChat(continueMsg()); }, "mo-words");
  var finBtn = cbtn(words("sparkle", T.fin), T.fin, function () { sendToChat(T.finMsg); }, "mo-words");
  contBtn.hidden = finBtn.hidden = true;
  var exportList = [{ id: "mp4", label: T.mp4, run: function () { exportDialog("mp4"); } }, { id: "gif", label: T.gif, run: function () { exportDialog("gif"); } }, { id: "png", label: T.png, run: exportPng }, { id: "txt", label: T.txt, run: saveText }];
  // On the picture and in the times, as the person likes to see them: timecode, safe zones, the storyboard instead of the picture.
  var timecode = false, safeOn = false, boardOn = false;
  function viewItems() {
    return [custom ? null : { id: "board", icon: "strip", label: T.board, on: boardOn, onClick: function () { setBoard(!boardOn); } },
      { id: "timecode", icon: "sh-num", label: T.timecode, on: timecode, onClick: function () { timecode = !timecode; ui(); sayViewCommands(); } },
      { id: "safe", icon: "fit", label: T.safe, on: safeOn, onClick: function () { safeOn = !safeOn; safeEl.hidden = !safeOn; sayViewCommands(); } }, { sep: true },
      { id: "full", icon: "expand", label: T.fullScreen, keys: "F", on: presenting, onClick: function () { present(!presenting); } },
      { id: "text", icon: "file", label: T.readText, onClick: function () { textDialog(playMoreBtn); } }].filter(Boolean);
  }
  function shortcutsItem() {
    return { label: T.shortcuts, keys: "Ctrl+/", onClick: function () { document.dispatchEvent(new KeyboardEvent("keydown", { key: "/", ctrlKey: true, bubbles: true })); } };
  }
  var presentBtn = cbtn(kit.icon("present"), T.present, function () { present(true); });
  var propsBtn = cbtn(kit.icon("sliders"), T.props, function () { setProps(!propsOn); });
  var bar = document.getElementById("mo-bar"), commentControl = kit.commentControl();
  bar.append(roughBadge, contBtn, finBtn, h("span", { "class": "mo-gap" }), statusEl, saveBtn, presentBtn, propsBtn);
  if (commentControl) bar.append(sep(), commentControl);

  // The transport, under the picture
  var playBtn = cbtn("", T.play, toggle);
  var prevBtn = cbtn(kit.icon("prev"), T.prevScene, function () { stepScene(-1); }), nextBtn = cbtn(kit.icon("next"), T.nextScene, function () { stepScene(1); });
  var loopBtn = cbtn(kit.icon("repeat"), T.loop, function () { loop = !loop; ui(); });
  var nowText = document.createTextNode(""), totalText = document.createTextNode("");
  var totalEl = h("i"), timeEl = h("span", { "class": "mo-time", title: T.stepHint });
  totalEl.append(totalText); timeEl.append(nowText, totalEl);
  var muteBtn = cbtn("", T.mute, function () { setMuted(!muted); });
  var volume = 1;
  // the slider comes out beside the speaker on hover or focus
  var volEl = window.kitCard.slider({ min: "0", max: "1", step: "0.05", value: "1", "aria-label": T.volume });
  var volWrap = h("span", { "class": "mo-volwrap" }, [volEl, muteBtn]);
  volEl.addEventListener("input", function () {
    volume = +volEl.value;
    if (volume <= 0) { volume = 1; if (!muted) setMuted(true); return; }
    if (muted) setMuted(false);
    if (live) live.setVolume(volume);
  });
  var exportHosted = true;
  var playMoreBtn = cbtn(kit.icon("more"), T.playMore, function () {
    var views = {};
    viewItems().forEach(function (item) { if (item.id) views[item.id] = item; });
    kit.menu(playMoreBtn, [{ label: T.playSpeed + ": " + (speed === 1 ? T.normal : kit.num(speed, 2) + "×"), items: [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map(function (s) {
      return { label: s === 1 ? T.normal : kit.num(s, 2) + "×", on: speed === s, onClick: function () { setSpeed(s); } };
    }) }, { label: T.review, icon: "ruler", items: [{ icon: "download", label: T.saveFrame, onClick: exportPng }, canCopyFrame ? { icon: "copy", label: T.copyFrame, onClick: copyFrame } : null, { sep: true }, views.timecode, views.safe] },
      exportHosted ? null : { label: T.exp, icon: "download", items: exportList.map(function (one) { return { label: one.label, onClick: one.run }; }) }, { sep: true },
      views.board, views.text, { icon: "restart", label: T.restart, keys: "Home", onClick: function () { seek(0); } },
      window.hermes && window.hermes.comment ? { icon: "comment", label: range ? T.commentRange : T.commentAt, keys: "C", onClick: commentKey } : null, { sep: true },
      editable ? { icon: "undo", label: T.undo, keys: "Ctrl+Z", disabled: !undoStack.length, onClick: undoEdit } : null,
      editable ? { icon: "redo", label: T.redo, keys: "Ctrl+Shift+Z", disabled: !redoStack.length, onClick: redoEdit } : null,
      { icon: "search", label: T.find, keys: "Ctrl+F", onClick: function () { openFinder(false); } }, { sep: true },
      { icon: "fit", label: T.zoomAll, keys: "0", disabled: zoom <= 1, onClick: function () { setZoom(1); } }, views.full,
      window.hermes && window.hermes.chrome ? shortcutsItem() : null]);
  });
  playMoreBtn.setAttribute("aria-haspopup", "menu");
  var zoomOutBtn = cbtn(kit.icon("zoomOut"), T.zoomOut, function () { setZoom(zoom / 1.5); }, "mo-wide"), zoomInBtn = cbtn(kit.icon("zoomIn"), T.zoomIn, function () { setZoom(zoom * 1.5); }, "mo-wide");
  // each step of the slider zooms by the same share
  var zoomEl = window.kitCard.slider({ min: "0", max: "100", step: "1", value: "0", "aria-label": T.zoomLevel });
  zoomEl.classList.add("mo-wide", "mo-zoom");
  zoomEl.addEventListener("input", function () { setZoom(Math.pow(mostZoom(), zoomEl.value / 100)); });
  var trans = h("div", { "class": "mo-trans" }, [prevBtn, playBtn, nextBtn, timeEl, h("span", { "class": "mo-gap" }), volWrap, loopBtn, playMoreBtn, zoomOutBtn, zoomEl, zoomInBtn]);

  // The timeline: a ruler in seconds, a block per scene, the playhead with its time, the comments' marks, the stretch marked
  // The playhead is the slider the keyboard and a screen reader find; a press anywhere else on the timeline leaves the keys with it all.
  var tl = h("div", { "class": "mo-tl kit-surface", role: "group", tabindex: "-1", "aria-label": T.timeline, title: T.rangeHint });
  var rulerEl = h("div", { "class": "mo-ruler", "aria-hidden": "true" }), segsEl = h("div", { "class": "mo-segs" }), rangeEl = h("div", { "class": "mo-range", hidden: true });
  var trackEl = h("div", { "class": "mo-track", hidden: true }), dropEl = h("div", { "class": "mo-drop", hidden: true }), deltaEl = h("div", { "class": "mo-delta", "aria-live": "polite", hidden: true });
  var headTime = h("b"), headEl = h("div", { "class": "mo-head", role: "slider", tabindex: "0", "aria-label": T.playhead, "aria-valuemin": "0" }, [headTime]);
  var hoverTime = h("b"), hoverEl = h("div", { "class": "mo-head mo-hover", "aria-hidden": "true", hidden: true }, [hoverTime]);
  tl.append(rulerEl, trackEl, segsEl, dropEl, rangeEl, hoverEl, headEl, deltaEl);
  var tlBox = h("div", { "class": "mo-tlbox" }, [tl]);
  // The whole film in a thin line under it: a part per scene, where it stands, and what the timeline shows of it once zoomed in.
  var partsEl = h("div", { "class": "mo-parts" }), windowEl = h("div", { "class": "mo-window", hidden: true }), tickEl = h("div", { "class": "mo-tick" });
  var overviewEl = h("div", { "class": "mo-overview", "aria-hidden": "true" }, [partsEl, windowEl, tickEl]);
  function muteIcon() {
    muteBtn.innerHTML = kit.icon(muted ? "volumeOff" : "volume");
    titled(muteBtn, muted ? T.mute : T.unmute);
    muteBtn.classList.toggle("is-on", muted);
    volEl.setTo(String(muted ? 0 : volume || 1));
  }
  function setMuted(m) {
    muted = m; muteIcon();
    if (muted) { if (live) live.stop(); }
    else if (live && live.ready()) startSound();
  }
  controls.append(trans, tlBox, overviewEl);
  // The transport's buttons leave the keyboard where it is: Space after a press on one plays the film.
  trans.addEventListener("mousedown", function (e) {
    if (e.target.closest("input")) return;
    if (inField(document.activeElement)) document.activeElement.blur(); // what was typed there is written
    e.preventDefault();
  });
  tl.addEventListener("mousedown", function (e) { if (!e.target.closest(".mo-more")) { e.preventDefault(); tl.focus({ preventScroll: true }); } });
  // The safe zones, over the picture on the page only: titles stay in the inner one, action in the outer.
  var safeEl = h("div", { "class": "mo-safe", "aria-hidden": "true", hidden: true }, [h("i"), h("i")]);
  frame.appendChild(safeEl);

  // The bar at the page's foot, the bar beside the selection, the Properties at the side
  var askBtn = cbtn(words("sparkle", WORDS.ask), WORDS.ask, function () { askHermes(); }, "mo-words mo-ask");
  askBtn.hidden = !(window.hermes && window.hermes.send);
  function mediaItems(add) {
    return [{ icon: "image", label: T.image, onClick: function () { add("image"); } }, { icon: "play", label: T.video, onClick: function () { add("video"); } }];
  }
  var mediaBtn = cbtn(kit.icon("image") + kit.icon("caretDown"), T.addMedia, function () { kit.menu(mediaBtn, mediaItems(addMedia)); }, "mo-caret");
  mediaBtn.setAttribute("aria-haspopup", "menu");
  mediaBtn.hidden = !media.can;
  var textBtn = cbtn(kit.icon("text"), T.addText, function () { addItem("text"); });
  var shapeBtn = cbtn(kit.icon("shape") + kit.icon("caretDown"), T.addShape, function () {
    kit.menu(shapeBtn, [["rectangle", "slRect"], ["ellipse", "oval"], ["line", "lineSolid"], ["arrow", "slArrowR"]].map(function (kind) {
      return { icon: kind[1], label: T.kinds[kind[0]], onClick: function () { addItem(kind[0]); } };
    }));
  }, "mo-caret");
  shapeBtn.setAttribute("aria-haspopup", "menu");
  var splitBtn = cbtn(kit.icon("bd-cut"), T.split, function () { splitHere(); });
  var pill = h("div", { "class": "mo-pill", "data-comment-keep": "", role: "toolbar", "aria-label": T.tools }, [mediaBtn, textBtn, shapeBtn, sep(), splitBtn, askBtn]);
  var footEl = document.getElementById("mo-foot");
  footEl.append(pill);
  var tools = h("div", { "class": "mo-tools", "data-comment-keep": "", role: "toolbar", "aria-label": T.selection, hidden: true });
  document.body.append(tools);
  [pill, tools].forEach(function (el) { el.addEventListener("mousedown", function (e) { e.preventDefault(); }); }); // the keyboard stays where it is
  var propsEl = document.getElementById("mo-props"), propsOn = false;
  propsEl.setAttribute("aria-label", T.props);
  function narrow() { return innerWidth < 760; }
  function setProps(on) {
    if (on === propsOn) return;
    propsOn = on;
    drawChrome(); drawProps(); keepShown();
  }
  // Whether Properties is open and on which tab, kept with the film (the frame has no localStorage in Hermes). A choice made before it was read wins.
  var shownChosen = false;
  function keepShown() {
    shownChosen = true;
    if (!narrow() && window.hermes && window.hermes.storage) window.hermes.storage.set("view", { props: propsOn, tab: props.tab() }).catch(function () {});
  }
  function showKept() {
    if (C.thumb || !window.hermes || !window.hermes.storage) return;
    window.hermes.storage.get("view").then(function (kept) {
      if (shownChosen || !kept || !editable || narrow()) return;
      if (kept.tab) props.show(kept.tab);
      if (kept.props) setProps(true);
    }).catch(function () {});
  }
  function drawProps() { if (props) props.draw(); }
  function drawChrome() {
    footEl.hidden = propsBtn.hidden = !editable; splitBtn.hidden = custom;
    pressed(propsBtn, propsOn);
    propsEl.hidden = !propsOn;
    document.body.classList.toggle("mo-sheet-open", propsOn && narrow());
    sayViewCommands();
    fit(); ui();
  }
  window.addEventListener("resize", drawChrome);

  // What is shown of the page can be chosen in the host's title menu too
  var viewSaid = "";
  function sayViewCommands() {
    if (C.thumb || !window.hermes || !window.hermes.chrome) return;
    var commands = viewItems().filter(function (x) { return x.id; }).map(function (x) { return { id: x.id, label: x.label, keys: x.keys, on: !!x.on }; });
    if (JSON.stringify(commands) === viewSaid) return;
    viewSaid = JSON.stringify(commands);
    window.hermes.chrome({ view: commands }).catch(function () {});
  }

  function continueMsg() {
    var left = scenes.filter(function (s) { return s.state !== "ok"; }).map(function (s) { return s.index + 1; });
    return T.contMsg + (left.length ? " " + T.left + left.join(", ") + "." : "");
  }
  function sendToChat(text) {
    if (window.hermes && window.hermes.send) window.hermes.send(text, null, { deliver: "send" }).then(function (r) { if (!(r && r.mode === "declined")) kit.toast(text); }, function () {});
  }

  function canvasOf(w, height) { var canvas = document.createElement("canvas"); canvas.width = w; canvas.height = height; return canvas; }
  /** What a clip looks like, as a text: another once a change by hand shows in it. */
  function clipLook(clip) {
    function spaceless(text) { return text.replace(/\s+/g, ""); }
    var shown = spaceless(clip.el.textContent), retyped = retypedLines().filter(function (line) { return line.scene === clip.id || shown.indexOf(spaceless(String(line.v))) >= 0; });
    var layers = layersNow().filter(function (layer) { return layer && String(layer.id).indexOf(clip.id + "-") === 0; });
    var over = items.all().filter(function (item) { return !item.lost && item.from < clip.pstart + clip.pdur && item.to > clip.pstart; }).map(function (item) { return Object.assign({}, item, { from: item.from - clip.pstart, to: item.to - clip.pstart }); });
    return JSON.stringify([clip.name, clip.state, clip.from, clip.rate, clip.transition, clip.motion, REC.recolored, REC.refaced, retyped, layers, over]);
  }
  /** The fonts of a small picture. The weights of a family are mostly one file, and each face that names it has it read again,
      for every picture: here it stands once, for all its weights. */
  var pictureFontsOf = null, pictureFontCss = "";
  function pictureFonts(css) {
    if (css === pictureFontsOf) return pictureFontCss;
    var weightsOf = {}, faces = /@font-face\s*{[^}]*}/g;
    function fileOf(face) { return (/url\([^)]*\)/.exec(face) || [face])[0]; }
    (css.match(faces) || []).forEach(function (face) {
      var file = fileOf(face), weight = /font-weight:\s*(\d+)/.exec(face);
      (weightsOf[file] = weightsOf[file] || []).push(weight ? +weight[1] : 400);
    });
    pictureFontsOf = css;
    pictureFontCss = css.replace(faces, function (face) {
      var file = fileOf(face), weights = weightsOf[file];
      if (!weights) return "";
      delete weightsOf[file];
      return face.replace(/font-weight:\s*\d+/, "font-weight: " + Math.min.apply(null, weights) + " " + Math.max.apply(null, weights));
    });
    return pictureFontCss;
  }
  /** The film at a second of a clip as a small picture. It is drawn and copied in one go and the film on show put back
      before the page paints, so it never moves. null: not now. */
  async function pictureOf(clip, second, height) {
    var fontCss = pictureFonts((await inlineFonts()).css);
    if (picturesWait() || timeline.indexOf(clip) < 0) return null;
    var at = cur, width = Math.max(1, Math.round(height * W / H)), canvas = canvasOf(width, height), effects = canvasOf(width, height), g = canvas.getContext("2d");
    renderAt(clip.pstart + Math.min(second, clip.pdur - 0.01), true);
    drawEffects(effects.getContext("2d"), width, height);
    var copy = stageCopy();
    renderAt(at);
    g.drawImage(await svgImage(copy, W, H, filmCssText() + fontCss), 0, 0, width, height);
    g.drawImage(effects, 0, 0);
    return canvas.toDataURL("image/webp", 0.8);
  }
  var movedAt = 0; // when the film was last put somewhere: a scrub going on has the machine to itself
  var OPENING_REST_MS = 1000, picturesFrom = 0; // a film just opened is for its viewer first: its small pictures come once it has stood ready this long
  function picturesWait() { return realNow() < picturesFrom || !!(exporting || building || buildDue || trimming || pressing || playing || editor.typing() || items.dragging()) || realNow() - movedAt < 250; }
  var strip = window.motionStrip({
    blocks: function () { return custom || C.thumb ? [] : timeline.filter(function (clip) { return clip.stripEl && clip.stripEl.isConnected; }).map(function (clip) { return { clip: clip, el: clip.stripEl }; }); },
    cards: function () { return boardOn ? timeline.filter(function (clip) { return clip.shotEl; }).map(function (clip) { return { clip: clip, el: clip.shotEl }; }) : []; },
    room: function () { var box = tlBox.getBoundingClientRect(); return { left: box.left, right: box.right }; }, ratio: function () { return W / H; }, lookOf: clipLook, busy: picturesWait, picture: pictureOf
  });
  /** The storyboard: a card for each scene of the cut instead of the picture. A press picks the scene, on the picked one opens it. */
  var boardEl = h("div", { "class": "mo-board", role: "group", "aria-label": T.board, hidden: true });
  view.appendChild(boardEl);
  function setBoard(on) {
    if (on === boardOn || (on && (custom || !timeline.length || exporting))) return;
    if (on) { pause(); endEdits(); if (editor.thing() || editor.item()) editor.selectThing(null); }
    var held = boardEl.contains(document.activeElement), byKeys = window.event && window.event.type === "click" && window.event.detail === 0;
    boardOn = on; boardEl.hidden = !on;
    drawBoard(); strip.draw(); sayViewCommands(); ui();
    if (held) tl.focus({ preventScroll: true });
    else if (on && byKeys) boardEl.querySelector("[aria-current]").focus();
  }
  function drawBoard() {
    if (!boardOn) { boardEl.replaceChildren(); return; }
    kit.keepFocus(boardEl, function () { boardEl.replaceChildren.apply(boardEl, timeline.map(shotCard)); });
  }
  function shotCard(clip) {
    clip.shotEl = h("span", { "class": "mo-shot-pic", style: "aspect-ratio:" + W + "/" + H });
    return h("button", { type: "button", "class": "mo-shot", "aria-label": clip.index + 1 + ". " + clip.name + ", " + secLabel(clip.pdur), onclick: function () {
      if (editor.scene() === clip.clip) { setBoard(false); return; }
      seek(clip.pstart); editor.selectScene(clip.clip);
    } }, [clip.shotEl, h("span", { "class": "mo-shot-row" }, [h("i", { text: String(clip.index + 1) }), h("b", { text: clip.name }), h("i", { text: secLabel(clip.pdur) })])]);
  }
  /** What the timeline shows as blocks: the scenes, or a scripted film's own chapters. */
  function blocks() { return custom ? chapters() : timeline; }
  // A block too narrow for "Name · 4.5 s" drops the length first, so the name stays whole; the length is in its tooltip.
  function fitSegs() {
    var labels = Array.from(segsEl.querySelectorAll(".mo-seg-t"));
    labels.forEach(function (label) { label.classList.remove("nolen"); });
    labels.map(function (label) { return label.scrollWidth > label.clientWidth; }) // one pixel over already ends in "…"
      .forEach(function (over, i) { labels[i].classList.toggle("nolen", over); });
  }
  /** The ruler: a label every second, or as many as have room, with a dot halfway between. */
  function drawRuler() {
    var width = tl.clientWidth;
    if (!total || !width) return;
    var step = [1, 2, 5, 10, 15, 30, 60].filter(function (s) { return s / total * width >= 38; })[0] || 60, marks = [];
    for (var t = 0; t <= total + 1e-6; t += step / 2) {
      var whole = t % step === 0, at = t / total * 100;
      if (whole && (total - t) / total * width < 14 && t) continue; // cut off at the edge
      marks.push(h(whole ? "span" : "i", { style: "left:" + at + "%", text: whole ? fmtShort(t) : null }));
    }
    rulerEl.replaceChildren.apply(rulerEl, marks);
    spreadPins();
  }
  kit.onResize(tl, function () { drawRuler(); fitSegs(); strip.draw(); drawWindow(); });
  if (document.fonts) document.fonts.addEventListener("loadingdone", fitSegs); // the page's font can come after the first fit
  function refreshSegs() {
    var held = segsEl.contains(document.activeElement) ? document.activeElement : null, heldAt = held && Array.prototype.indexOf.call(segsEl.children, held.closest(".mo-seg"));
    segsEl.textContent = "";
    tl.classList.toggle("has-strips", !custom && timeline.length > 0);
    tl.style.setProperty("--mo-ratio", String(W / H));
    partsEl.replaceChildren.apply(partsEl, blocks().map(function (s) { return h("i", { style: "flex:" + s.pdur + " 1 0" }); }));
    blocks().forEach(function (s) {
      var movable = !custom && editable && timeline.length > 1;
      var el = h("div", { "class": "mo-seg" + (s.state === "failed" ? " failed" : s.state === "missing" ? " missing" : "") + (s.recut && Object.keys(s.recut).length > 1 ? " recut" : ""),
        title: s.name + " · " + secLabel(s.pdur) + (s.state === "failed" ? " · " + T.failed : s.state === "missing" ? " · " + T.soon : "") + (movable ? "\n" + T.dragBlock : ""),
        role: "group", tabindex: "0", "aria-label": s.name + ", " + secLabel(s.pdur) });
      el.addEventListener("keydown", function (e) {
        if (e.target !== el || (e.key !== "Enter" && e.key !== " ")) return;
        e.preventDefault(); e.stopPropagation();
        seek(s.pstart);
        if (!custom && editable) editor.selectScene(s.clip);
      });
      el.style.flex = s.pdur + " 1 0";
      if (!custom) el.appendChild(s.stripEl = h("div", { "class": "mo-strip", "aria-hidden": "true" }));
      el.appendChild(h("span", { "class": "mo-seg-t" }, [h("b", { text: s.name }), h("i", { text: secLabel(s.pdur) })]));
      if (!custom && editable) {
        var more = h("button", { "class": "mo-more", type: "button", title: T.more, "aria-label": T.more, "aria-haspopup": "menu", html: kit.icon("more") });
        more.addEventListener("pointerdown", function (e) { e.stopPropagation(); });
        more.addEventListener("click", function (e) { e.stopPropagation(); sceneMenu(s, more); });
        el.appendChild(more);
        el.addEventListener("contextmenu", function (e) { menuAtPoint(e, function (anchor, closed) { sceneMenu(s, anchor, closed); }); });
        [false, true].forEach(function (atStart) {
          var skipped = atStart ? s.from : s.dur - s.to;
          var grip = edgeOf(atStart, s.name, s.pdur, secLabel(s.pdur) + (skipped > 0.005 ? ", " + (atStart ? T.skipStart : T.skipEnd) + ": " + secLabel(skipped) : ""), function (seconds, live) { trimBy(s, atStart, seconds, live); });
          grip.title = T.dragEdge;
          grip.addEventListener("pointerdown", function (e) { trimScene(e, s, el, grip, atStart); });
          el.appendChild(grip);
        });
      }
      s.segEl = el;
      segsEl.appendChild(el);
    });
    if (held) {
      var again = segsEl.children[Math.min(heldAt, segsEl.children.length - 1)], part = held.classList.contains("mo-seg") ? null : "." + Array.from(held.classList).join(".");
      if (again) (part && again.querySelector(part) || again).focus({ preventScroll: true });
    }
    setZoom(zoom);
    drawTrack(); drawRuler(); fitSegs(); drawBoard(); strip.changed();
    volWrap.hidden = !live;
    prevBtn.hidden = nextBtn.hidden = segsEl.children.length < 2;
    var anyBad = scenes.some(function (s) { return s.state !== "ok"; });
    var rough = SJ && SJ.stage === "rough";
    roughBadge.hidden = !rough;
    contBtn.hidden = !(anyBad && !custom);
    finBtn.hidden = !(rough && !anyBad && timeline.length);
    pinsDraw();
  }
  /** A menu where the right button was pressed: open(anchor, closed). */
  function menuAtPoint(e, open) {
    e.preventDefault();
    var anchor = h("span", { style: "position:fixed;width:1px;height:1px;left:" + e.clientX + "px;top:" + (e.clientY - 4) + "px" });
    document.body.appendChild(anchor);
    open(anchor, function () { anchor.remove(); });
  }
  function sceneMenu(clip, anchor, closed) {
    var key = clip.clip, only = timeline.length < 2;
    pause();
    if (sceneNow() !== clip) seek(clip.pstart);
    editor.selectScene(key);
    kit.menu(anchor, [{ icon: "sliders", label: T.props, onClick: function () { props.show("props"); setProps(true); } },
      { icon: "pencil", label: T.renameScene, onClick: function () { setProps(true); props.rename(); } },
      { icon: "copy", label: T.duplicate, keys: "Ctrl+D", onClick: function () { duplicateClip(key); } },
      { icon: "copy", label: T.copy, keys: "Ctrl+C", onClick: function () { copyPicked(null, key); } },
      copied ? { icon: "bd-paste", label: T.paste, keys: "Ctrl+V", onClick: pastePicked } : null, { sep: true },
      media.can ? { icon: "plus", label: T.addAfter, items: [["video", T.uploadVideo], ["image", T.uploadPhoto]].map(function (kind) { return { label: kind[1], onClick: function () { addAfter(key, kind[0]); } }; }) } : null,
      { icon: "eyeOff", label: T.hideScene, disabled: only, onClick: function () { takeOut(key, "hidden"); } },
      only ? null : { icon: "move", label: T.moveScene, items: [clip.index ? { label: T.earlier, onClick: function () { moveClip(key, clip.index - 1); } } : null, clip.index < timeline.length - 1 ? { label: T.later, onClick: function () { moveClip(key, clip.index + 1); } } : null] },
      { sep: true }, { icon: "trash", label: T.deleteScene, keys: "Delete", disabled: only, onClick: function () { takeOut(key, "deleted"); } }], closed);
  }
  function itemMenu(id, e) {
    pickItem(id);
    var item = items.get(id);
    menuAtPoint(e, function (anchor, closed) {
      kit.menu(anchor, [{ icon: "copy", label: T.duplicate, keys: "Ctrl+D", onClick: function () { editor.selectItem(items.duplicate(id)); } },
        { icon: "copy", label: T.copy, keys: "Ctrl+C", onClick: function () { copyPicked(id); } },
        { icon: item.locked ? "unlock" : "lock", label: item.locked ? T.unlock : T.lock, keys: "Ctrl+Shift+L", onClick: function () { items.change(id, { locked: item.locked ? null : 1 }); } }, { sep: true },
        { icon: "front", label: T.front, keys: "]", onClick: function () { items.restack(id, 1); } }, { icon: "doc-up", label: T.forward, keys: "Ctrl+]", onClick: function () { items.restack(id, 1, true); } }, { icon: "doc-down", label: T.backward, keys: "Ctrl+[", onClick: function () { items.restack(id, -1, true); } },
        { icon: "back", label: T.back, keys: "[", onClick: function () { items.restack(id, -1); } },
        { icon: "sliders", label: T.props, onClick: function () { props.show("props"); setProps(true); } }, { sep: true },
        { icon: "trash", label: T.remove, keys: "Delete", disabled: item.locked, onClick: function () { removeItem(id); } }], closed);
    });
  }
  /** An end of a block, by the keys too: ← → a tenth of a second, with Shift a whole one; move(seconds, live: the same run of presses). */
  function edgeOf(atStart, name, value, said, move) {
    var grip = h("div", { "class": "grip" + (atStart ? " at-start" : ""), role: "slider", tabindex: "-1", "aria-label": name + ", " + (atStart ? T.starts : T.ends), "aria-valuenow": String(Math.round(value * 100) / 100), "aria-valuetext": said });
    grip.addEventListener("keydown", function (e) {
      if ((e.key !== "ArrowLeft" && e.key !== "ArrowRight") || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault(); e.stopPropagation();
      inOneRun("edge " + atStart + name, function (live) { move((e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 1 : 0.1), live); });
    });
    return grip;
  }
  // The added text and shapes: a row of their own over the scenes, more rows where they overlap.
  var TRACK_ROW = 24;
  function nameOfItem(item) { return item.text ? CUTS.shortened(item.text, 80) : T.kinds[item.kind]; }
  function spanText(from, to) { return fmtTenths(from) + "–" + fmtTenths(to); }
  function drawTrack() {
    var shown = items.all().filter(function (item) { return !item.lost; }).sort(function (a, b) { return a.from - b.from; }), rows = [];
    var active = trackEl.contains(document.activeElement) ? document.activeElement : null, held = active && active.closest(".mo-bit").getAttribute("data-item"), heldEdge = active && active.classList.contains("grip") && "." + Array.from(active.classList).join(".");
    trackEl.replaceChildren.apply(trackEl, shown.map(function (item) {
      var row = 0;
      while (rows[row] > item.from + 1e-6) row++;
      rows[row] = item.to;
      var el = h("div", { "class": "mo-bit" + (item.locked ? " is-locked" : ""), "data-item": item.id, role: "button", tabindex: "0", title: nameOfItem(item) + " · " + spanText(item.from, item.to), "aria-label": nameOfItem(item) + ", " + spanText(item.from, item.to) }, [
        h("span", { text: nameOfItem(item) })]);
      el.style.left = item.from / total * 100 + "%"; el.style.width = (item.to - item.from) / total * 100 + "%"; el.style.top = row * TRACK_ROW + "px";
      el.addEventListener("keydown", function (e) { if (e.target === el && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); e.stopPropagation(); pickItem(item.id); } });
      if (editable) {
        el.addEventListener("contextmenu", function (e) { itemMenu(item.id, e); });
        el.addEventListener("pointerdown", function (e) { if (e.button === 0) timeItem(e, item, el, "both"); });
        if (!item.locked) ["start", "end"].forEach(function (edge) {
          var grip = edgeOf(edge === "start", nameOfItem(item), edge === "start" ? item.from : item.to, fmtTenths(edge === "start" ? item.from : item.to), function (seconds, live) { stretchItem(item, edge, seconds, live); });
          grip.addEventListener("pointerdown", function (e) { if (e.button === 0) timeItem(e, item, el, edge); });
          el.appendChild(grip);
        });
      }
      return el;
    }));
    trackEl.hidden = !shown.length;
    tl.style.setProperty("--mo-track", Math.min(rows.length, 4) * TRACK_ROW + "px");
    var again = held && trackEl.querySelector('[data-item="' + held + '"]');
    if (again) (heldEdge && again.querySelector(heldEdge) || again).focus({ preventScroll: true });
    fit(); // the picture has the room the track leaves
  }
  function chapters() {
    var ch = Array.isArray(CUT && CUT.chapters) && CUT.chapters.length ? CUT.chapters : [{ t: 0, label: TITLE }];
    return ch.map(function (c, i) {
      var a = Math.max(0, +c.t || 0), b = i + 1 < ch.length ? +ch[i + 1].t : total;
      return { name: String(c.label || ""), pstart: a, pdur: Math.max(0.01, b - a), state: "ok" };
    });
  }
  function blockNow(list) {
    var at = list.length - 1;
    while (at > 0 && cur < list[at].pstart) at--;
    return at;
  }
  /** Previous: to the start of the scene on show, from there to the one before. */
  function stepScene(way) {
    var list = blocks(), at = blockNow(list);
    if (way < 0 && cur > list[at].pstart + 0.3) way = 0;
    var to = list[at + way];
    if (to) seek(to.pstart);
  }

  var propsDrawnAt = 0, propsTimer = null;
  function ui() {
    if (building) return; // drawn whole once the film is there again
    var pct = total ? cur / total * 100 : 0;
    var stamp = timecode ? fmtFrames : fmtShort;
    headEl.style.setProperty("--at", String(pct));
    tickEl.style.left = pct + "%";
    sayIn(headTime, (timecode ? fmtFrames : fmtTenths)(cur));
    if (!trimming) {
      if (nowText.data !== stamp(cur) + " ") nowText.data = stamp(cur) + " ";
      if (totalText.data !== "/ " + stamp(total)) totalText.data = "/ " + stamp(total);
      keepHeadInView();
    }
    var icon = playing ? "pause" : "play";
    if (playBtn.getAttribute("data-icon") !== icon) { playBtn.innerHTML = kit.icon(icon); playBtn.setAttribute("data-icon", icon); titled(playBtn, playing ? T.pause : T.play); }
    pressed(loopBtn, loop);
    var list = blocks(), now = list.length ? blockNow(list) : -1;
    if (!playing) {
      headEl.setAttribute("aria-valuemax", total.toFixed(2)); headEl.setAttribute("aria-valuenow", cur.toFixed(2));
      headEl.setAttribute("aria-valuetext", stamp(cur) + " / " + stamp(total) + (now >= 0 ? ", " + list[now].name : ""));
    }
    Array.prototype.forEach.call(segsEl.children, function (el, i) {
      el.classList.toggle("on", i === now);
      pick(el, !custom && !!list[i] && list[i].clip === editor.scene());
    });
    Array.prototype.forEach.call(trackEl.children, function (el) { pick(el, el.getAttribute("data-item") === editor.item()); });
    Array.prototype.forEach.call(boardEl.children, function (el, i) {
      el.classList.toggle("is-picked", list[i].clip === editor.scene());
      if (i === now) el.setAttribute("aria-current", "true"); else el.removeAttribute("aria-current");
    });
    if (!custom) splitBtn.disabled = !splitAt();
    if (range) { rangeEl.hidden = false; rangeEl.style.left = range[0] / total * 100 + "%"; rangeEl.style.width = (range[1] - range[0]) / total * 100 + "%"; }
    else rangeEl.hidden = true;
    stagePins();
    if (playing) { if (!uiPlaying) { uiPlaying = true; editor.draw(); } }
    else {
      uiPlaying = false;
      editor.follow();
      if (propsOn && propsDrawnAt !== cur) { propsDrawnAt = cur; clearTimeout(propsTimer); propsTimer = setTimeout(drawProps, 120); } // which words are on show
    }
    sendView();
  }
  var uiPlaying = false;
  /** The picked block's edges are the ones Tab reaches. */
  function pick(el, on) {
    if (el.classList.contains("is-picked") === on) return;
    el.classList.toggle("is-picked", on);
    el.querySelectorAll(".grip").forEach(function (grip) { grip.tabIndex = on ? 0 : -1; });
  }

  // ------------------------------------------------------------------ the timeline up close: tl is as wide as its zoom says, tlBox scrolls it
  var zoom = 1, headSeen = 0;
  function mostZoom() { return Math.max(1, total / 3); } // three seconds fill it
  /** x: the place in the window that stays where it is; none: the playhead, or the middle while that is out of sight. */
  function setZoom(next, x) {
    next = Math.max(1, Math.min(mostZoom(), next));
    if (next !== zoom) {
      var box = tlBox.getBoundingClientRect(), was = tl.getBoundingClientRect();
      if (x == null) { x = was.left + cur / total * was.width; if (x < box.left || x > box.right) x = box.left + box.width / 2; }
      zoom = next;
      tl.style.width = zoom > 1 ? zoom * 100 + "%" : "";
      tlBox.classList.toggle("is-zoomed", zoom > 1);
      tlBox.scrollLeft += tl.getBoundingClientRect().left + (x - was.left) / was.width * tl.offsetWidth - x;
      drawRuler(); fitSegs();
    }
    zoomInBtn.disabled = zoom >= mostZoom(); zoomOutBtn.disabled = zoom <= 1;
    zoomEl.disabled = mostZoom() === 1;
    if (document.activeElement !== zoomEl) zoomEl.setTo(zoomEl.disabled ? "0" : String(Math.round(Math.log(zoom) / Math.log(mostZoom()) * 100)));
    drawWindow();
  }
  /** The part of the film the timeline shows, on the line under it. */
  function drawWindow() {
    windowEl.hidden = zoom === 1;
    if (windowEl.hidden) return;
    windowEl.style.left = tlBox.scrollLeft / tlBox.scrollWidth * 100 + "%";
    windowEl.style.width = tlBox.clientWidth / tlBox.scrollWidth * 100 + "%";
  }
  var scrolledTimer = null;
  tlBox.addEventListener("scroll", function () { drawWindow(); clearTimeout(scrolledTimer); scrolledTimer = setTimeout(strip.draw, 120); });
  // Zoomed in, a press on the line brings that part of the film in sight; else it goes there.
  overviewEl.addEventListener("pointerdown", function (e) {
    if (e.button !== 0 || !total) return;
    e.preventDefault();
    function go(ev) {
      var box = overviewEl.getBoundingClientRect(), share = Math.max(0, Math.min(1, (ev.clientX - box.left) / box.width));
      if (zoom > 1) tlBox.scrollLeft = share * tlBox.scrollWidth - tlBox.clientWidth / 2; else seek(share * total);
    }
    go(e);
    kit.holdPress(null, e, go, function () {});
  });
  function keepHeadInView() {
    if (zoom === 1 || headSeen === cur) return;
    headSeen = cur;
    var x = tl.offsetLeft + cur / total * tl.offsetWidth, left = tlBox.scrollLeft, room = tlBox.clientWidth;
    if (x < left + 16) tlBox.scrollLeft = x - (playing ? room / 10 : 16);
    else if (x > left + room - 16) tlBox.scrollLeft = playing ? x - room / 10 : x - room + 16;
  }
  tlBox.addEventListener("wheel", function (e) {
    if (e.ctrlKey || e.metaKey) { e.preventDefault(); setZoom(zoom * window.designLogic.wheelZoom(e.deltaY, e.deltaMode === 1), e.clientX); return; }
    var rowsScroll = trackEl.contains(e.target) && trackEl.scrollHeight > trackEl.clientHeight;
    if (zoom === 1 || rowsScroll || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
    e.preventDefault();
    tlBox.scrollLeft += e.deltaY;
  }, { passive: false });
  // The time under the pointer, faint, before anything is pressed.
  tl.addEventListener("pointermove", function (e) {
    hoverEl.hidden = e.pointerType !== "mouse" || e.buttons > 0 || !total;
    if (hoverEl.hidden) return;
    var at = tAtX(e.clientX);
    hoverEl.style.setProperty("--at", String(at / total * 100));
    sayIn(hoverTime, (timecode ? fmtFrames : fmtTenths)(at));
  });
  ["pointerleave", "pointerdown"].forEach(function (type) { tl.addEventListener(type, function () { hoverEl.hidden = true; }); });

  // Scrub on the ruler, Shift-drag a stretch, pick a scene with a click on its block, drag the block to move it, its edges to trim.
  var range = null, trimming = null;
  function tAtX(x) { var r = tl.getBoundingClientRect(); return Math.max(0, Math.min(total, (x - r.left) / r.width * total)); }
  tl.addEventListener("pointerdown", function (e) {
    if (e.button !== 0) return;
    tl.setPointerCapture(e.pointerId);
    var a = tAtX(e.clientX), was = playing, mark = e.shiftKey, moved = false, block = e.target.closest(".mo-seg"), held = !mark && block && !custom && editable && timeline.length > 1;
    if (mark) { range = null; } else { if (was) pause(); seek(a); }
    function move(ev) {
      if (!moved && Math.abs(ev.clientX - e.clientX) > 3) {
        moved = true;
        if (held) { up(); moveBlock(e, block); return; }
      }
      if (held) return;
      var b = tAtX(ev.clientX);
      if (mark) { range = Math.abs(b - a) > 0.05 ? [Math.min(a, b), Math.max(a, b)] : null; ui(); }
      else seek(b);
    }
    function up() {
      tl.removeEventListener("pointermove", move); tl.removeEventListener("pointerup", up); tl.removeEventListener("pointercancel", up);
      var picked = block && !moved && !mark && !custom && editable && timeline[Array.prototype.indexOf.call(segsEl.children, block)];
      if (picked) editor.selectScene(picked.clip);
      if (!mark && was) play();
    }
    tl.addEventListener("pointermove", move); tl.addEventListener("pointerup", up); tl.addEventListener("pointercancel", up);
  });

  /** A press on the timeline that changes the cut or an item: move(seconds, event) as it goes, done() once it is let go or
   *  taken away (by the browser or a new version): what it has come to is kept. */
  function holdTimeline(e, move, done) {
    var perSecond = tl.getBoundingClientRect().width / total;
    e.stopPropagation(); e.preventDefault();
    pause();
    function end() {
      if (!trimming) return;
      trimming = null;
      deltaEl.hidden = dropEl.hidden = true;
      done(); ui();
    }
    trimming = { end: end };
    kit.holdPress(null, e, function (ev) { if (trimming) move((ev.clientX - e.clientX) / perSecond, ev); }, end);
  }
  function tenths(v) { return Math.round(v * 10) / 10; }
  /** What the drag has come to, beside the pointer: "-0.6 s · End 2.9 s". */
  function sayDelta(ev, change, edge, at) {
    var width = tl.clientWidth;
    deltaEl.hidden = false;
    sayIn(deltaEl, (change > 0 ? "+" : "") + kit.num(change, 1) + " " + T.s + " · " + edge + " " + kit.num(at, 1) + " " + T.s);
    deltaEl.style.left = Math.max(0, Math.min(width - deltaEl.offsetWidth, ev.clientX - tl.getBoundingClientRect().left - deltaEl.offsetWidth / 2)) + "px";
  }
  function trimScene(e, clip, el, grip, atStart) {
    if (e.button !== 0) return;
    var from = clip.from, to = clip.to, played = clip.pdur / (clip.to - clip.from);
    grip.classList.add("on");
    holdTimeline(e, function (seconds, ev) {
      var length = tenths(clip.pdur + (atStart ? -seconds : seconds)) / played;
      if (atStart) from = Math.max(0, Math.min(clip.to - CUTS.SHORTEST, clip.to - length)); else to = Math.min(clip.dur, Math.max(clip.from + CUTS.SHORTEST, clip.from + length));
      var now = (to - from) * played, change = now - clip.pdur;
      el.style.flex = now + " 1 0";
      nowText.data = clip.name + ": " + secLabel(now) + " "; totalText.data = "/ " + fmtTenths(total + change);
      sayDelta(ev, change, atStart ? T.starts : T.ends, atStart ? from * played : to * played);
    }, function () {
      grip.classList.remove("on");
      if (Math.abs(from - clip.from) >= 0.005 || Math.abs(to - clip.to) >= 0.005) setRecut(clip.clip, { from: from, to: to }); else el.style.flex = clip.pdur + " 1 0";
    });
  }
  /** The keys on a scene's edge: played seconds more or less of it. */
  function trimBy(clip, atStart, seconds, live) {
    var change = {}, by = seconds * (clip.to - clip.from) / clip.pdur;
    if (atStart) change.from = Math.max(0, Math.min(clip.to - CUTS.SHORTEST, clip.from + by)); else change.to = Math.min(clip.dur, Math.max(clip.from + CUTS.SHORTEST, clip.to + by));
    pause();
    setRecut(clip.clip, change, live);
  }
  /** A block dragged among the others: a line shows where it will stand. */
  function moveBlock(e, block) {
    var blocksNow = Array.from(segsEl.children), clip = timeline[blocksNow.indexOf(block)], others = blocksNow.filter(function (el) { return el !== block; }), to = clip.index;
    var boxes = others.map(function (el) { return { x: el.offsetLeft, w: el.offsetWidth }; });
    block.classList.add("is-moving");
    holdTimeline(e, function (seconds, ev) {
      block.style.transform = "translateX(" + (ev.clientX - e.clientX) + "px)";
      to = window.designLogic.insertIndex(boxes, ev.clientX - tl.getBoundingClientRect().left, 0, "x");
      dropEl.hidden = to === clip.index;
      dropEl.style.left = (to < boxes.length ? boxes[to].x : boxes[to - 1].x + boxes[to - 1].w) + "px";
    }, function () {
      block.classList.remove("is-moving"); block.style.transform = "";
      if (to !== clip.index) moveClip(clip.clip, to);
    });
  }
  function pickItem(id) {
    var item = items.get(id);
    if (!item) return;
    pause();
    if (cur < item.from || cur >= item.to) seek(item.from);
    editor.selectItem(id);
  }
  /** An item's block moved in time (edge: "both"), or one of its ends. Let go where it was pressed: picked. */
  function timeItem(e, item, el, edge) {
    var from = item.from, to = item.to, moved = false;
    holdTimeline(e, function (seconds, ev) {
      if (item.locked || (!moved && Math.abs(ev.clientX - e.clientX) < 4)) return;
      moved = true;
      if (edge === "both") { from = tenths(Math.max(0, Math.min(total - (item.to - item.from), item.from + seconds))); to = from + item.to - item.from; }
      else if (edge === "start") from = Math.max(0, Math.min(item.to - CUTS.SHORTEST, tenths(item.from + seconds)));
      else to = Math.min(total, Math.max(item.from + CUTS.SHORTEST, tenths(item.to + seconds)));
      el.style.left = from / total * 100 + "%"; el.style.width = (to - from) / total * 100 + "%";
      sayDelta(ev, edge === "end" ? to - item.to : from - item.from, edge === "end" ? T.ends : T.starts, edge === "end" ? to : from);
    }, function () { if (moved) setItemTimes(item.id, from, to); else pickItem(item.id); });
  }
  function stretchItem(item, edge, seconds, live) {
    if (edge === "start") setItemTimes(item.id, Math.min(item.to - CUTS.SHORTEST, item.from + seconds), item.to, live);
    else setItemTimes(item.id, item.from, Math.max(item.from + CUTS.SHORTEST, item.to + seconds), live);
  }
  function setItemTimes(id, from, to, live) {
    items.change(id, items.spanAt(from, Math.min(total, to)), live);
  }
  function lenClamp(sc, v) { v = Math.round(v * 100) / 100; return Math.max(sc.dur / 2, Math.min(sc.dur * 3, v)); }

  // ------------------------------------------------------------------ comments on moments and stretches
  function secs(t) { return (Math.round(t * 100) / 100).toFixed(2); }
  /** A comment's place: the film's time, and the scene with the time inside it, which goes along when the scene is moved
   *  or retimed ("@t=12.40 @scene=lamp:3.20"). */
  function placeAt(t) {
    var sc = custom ? null : sceneAt(t);
    return { t: secs(unmap(t)), scene: sc ? sc.clip + ":" + secs(localIn(sc, t)) : null, name: sc ? sc.name : null };
  }
  function commentHere() {
    if (!window.hermes || !window.hermes.comment) return;
    pause();
    var a = placeAt(range ? range[0] : cur);
    if (range) {
      var b = placeAt(range[1]);
      window.hermes.comment({ selector: "@t=" + a.t + "-" + b.t + (a.scene ? " @scene=" + a.scene + "-" + b.scene : ""), label: fmtShort(range[0]) + "–" + fmtShort(range[1]),
        text: "from " + a.t + " s to " + b.t + " s · " + scenesIn(range[0], range[1]).join(", ") });
    } else window.hermes.comment({ selector: "@t=" + a.t + (a.scene ? " @scene=" + a.scene : ""), label: fmtShort(cur), text: "at " + a.t + " s · " + (a.name || TITLE) });
  }
  function scenesIn(a, b) {
    if (custom) return [TITLE];
    return timeline.filter(function (s) { return s.pstart < b && s.pstart + s.pdur > a; }).map(function (s) { return s.name; });
  }
  /** An added item's box on the picture, in %. */
  function itemBox(item) {
    var box = items.boxOf(item);
    if (item.kind === "text") box.h = items.node(item.id).offsetHeight / H * 100;
    return box;
  }
  /** The part of a comment's selector that has it go along with an added item: the seconds into it, and where on it. */
  function onItem(item, x, y) {
    var box = itemBox(item);
    function share(v, start, length) { return (length ? (v - start) / length * 100 : 50).toFixed(2) + "%"; }
    return " @item=" + item.id + ":" + secs(cur - item.from) + "," + share(x, box.x, box.w) + "," + share(y, box.y, box.h);
  }
  /** {item (null: it is no longer in the film), into, x, y}; null: the comment is on none. */
  function itemOf(selector) {
    var m = /@item=(item-\d{1,6}):(\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)%,(-?\d+(?:\.\d+)?)%/.exec(selector), item = m && items.get(m[1]);
    return m && { item: item && !item.lost ? item : null, into: +m[2], x: +m[3], y: +m[4] };
  }
  /** Where on the picture a comment's point is now, in %: [x, y]; null: it is on none. */
  function pointOf(selector) {
    var on = itemOf(selector), m = /@xy=(-?\d+(?:\.\d+)?)%,(-?\d+(?:\.\d+)?)%/.exec(selector);
    if (!on || !on.item) return m && [+m[1], +m[2]];
    var box = itemBox(on.item);
    return [box.x + box.w * on.x / 100, box.y + box.h * on.y / 100];
  }
  /** A comment on a point of the picture (shares of it, in %) at this moment; about: the words there; item: the added item it is on. The pin is on the
   *  point (and on it again after a resize) while the picture is that moment's: played or sought elsewhere, it is away. */
  function commentPoint(x, y, about, item) {
    pause();
    var at = placeAt(cur), t0 = cur;
    window.hermes.comment({ selector: "@t=" + at.t + (at.scene ? " @scene=" + at.scene : "") + " @xy=" + x.toFixed(2) + "%," + y.toFixed(2) + "%" + (item ? onItem(item, x, y) : ""),
      label: CUTS.shortened((at.name ? at.name + " · " : "") + fmtShort(cur), 40),
      text: "at " + at.t + " s, x " + x.toFixed(2) + "% y " + y.toFixed(2) + "%" + (at.name ? " · " + at.name : "") + (about ? " · “" + CUTS.shortened(about, 120) + "”" : "") },
      { el: frame, box: function () {
        if (Math.abs(cur - t0) > 0.05) return null;
        var q = frame.getBoundingClientRect(); return { x: q.left + q.width * x / 100, y: q.top + q.height * y / 100, w: 0, h: 0, point: true };
      } });
  }
  function commentOn(node, about, item) {
    var r = node.getBoundingClientRect(), f = frame.getBoundingClientRect();
    function share(v) { return Math.max(0, Math.min(100, v * 100)); }
    commentPoint(share((r.left + r.width / 2 - f.left) / f.width), share((r.top + r.height / 2 - f.top) / f.height), about, item);
  }
  /** C: a place on the picture is picked for the comment; with a stretch marked it is on that. */
  function commentKey() { if (range || !window.hermes.pick) commentHere(); else { pause(); window.hermes.pick(); } }
  // The host's comment pick mode: a click on the picture comments on that point at this moment; Alt+click does so any time.
  var picking = false, pointAt = h("div", { "class": "mo-pointat", "aria-hidden": "true", hidden: true });
  view.appendChild(pointAt);
  frame.addEventListener("pointermove", function (e) {
    pointAt.hidden = !picking;
    if (!picking) return;
    var r = frame.getBoundingClientRect(), v = view.getBoundingClientRect();
    pointAt.textContent = "x " + Math.round((e.clientX - r.left) / r.width * W) + "  y " + Math.round((e.clientY - r.top) / r.height * H) + "  |  " + fmtShort(cur);
    pointAt.style.left = r.left - v.left + 8 + "px"; pointAt.style.top = r.bottom - v.top - 28 + "px";
  });
  frame.addEventListener("pointerleave", function () { pointAt.hidden = true; });
  function byAlt(e) { return e.altKey && e.isTrusted && frame.contains(e.target) && !!(window.hermes && window.hermes.comment); }
  // the bridge's own Alt+click would pick the whole picture: it leaves this press to the page
  window.addEventListener("pointerdown", function (e) { if (byAlt(e)) document.documentElement.setAttribute("data-pick-later", ""); }, true);
  window.addEventListener("click", function (e) {
    document.documentElement.removeAttribute("data-pick-later");
    if (!(picking || byAlt(e)) || !frame.contains(e.target)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    var r = frame.getBoundingClientRect();
    commentPoint((e.clientX - r.left) / r.width * 100, (e.clientY - r.top) / r.height * 100, "", items.get(items.at(e.clientX, e.clientY)));
    picking = false; view.classList.remove("picking"); pointAt.hidden = true;
  }, true);
  var pins = [];
  /** The moment, or the two ends of the stretch, a comment is on, as played now; null: none of ours. An older one has the
   *  film's time only, as has one whose scene is gone. */
  function anchorTimes(selector) {
    var m = /^@t=(\d+(?:\.\d+)?)(?:-(\d+(?:\.\d+)?))?(?: @scene=([a-z][a-z0-9-]*(?:~\d+)?):(\d+(?:\.\d+)?)(?:-([a-z][a-z0-9-]*(?:~\d+)?):(\d+(?:\.\d+)?))?)?(?= |$)/.exec(String(selector || ""));
    if (!m) return null;
    function played(filmTime, id, local) {
      var clip = id && clipOf(id, +local);
      // never past its scene's last frame: that is the next one's first
      return clip ? playedIn(clip, Math.max(clip.from, Math.min(clip.to - 0.01, +local))) : fmap(+filmTime);
    }
    var on = itemOf(selector);
    if (on && on.item) return [Math.max(on.item.from, Math.min(on.item.to - 0.01, on.item.from + on.into)), null];
    var from = played(m[1], m[3], m[4]), to = m[2] == null ? null : played(m[2], m[5], m[6]);
    return [from, to > from ? to : null]; // a stretch whose scenes have changed places is its first moment
  }
  /** A comment on a scene or an added item no longer in the film stays in the host's list alone: here it would stand on another. */
  function isShownHere(selector) {
    var on = itemOf(selector);
    if (on) return !!on.item;
    var m = /@scene=([a-z][a-z0-9~-]*):(\d+(?:\.\d+)?)/.exec(selector);
    return !m || !!clipOf(m[1], +m[2]);
  }
  /** For the bridge: whether a comment's place is still in the film (its marks are drawn here). Not known while the film is built. */
  function placeStillHere(selector) { return anchorTimes(selector) && (building || !total || isShownHere(selector)) ? {} : null; }
  function pinsDraw() {
    if (pins.length && window.hermes && window.hermes.locate) window.hermes.locate(placeStillHere); // asked again each time: an edit takes a place away, or brings it back
    var here = pinsHidden ? [] : pins.filter(function (p) { return isShownHere(p.selector); });
    tl.querySelectorAll(".mo-pin").forEach(function (n) { n.remove(); });
    tl.classList.toggle("has-pins", here.length > 0);
    if (!total) return;
    here.forEach(function (p) {
      var at = anchorTimes(p.selector);
      // the mark of every type's; a range's says it in its tooltip
      var b = h("div", { "class": "mo-pin", text: String(p.n), title: fmtShort(at[0]) + (at[1] != null ? "–" + fmtShort(at[1]) : "") });
      b.style.left = Math.min(100, at[0] / total * 100) + "%";
      b.addEventListener("pointerdown", function (e) { e.stopPropagation(); showMoment(p.selector); });
      tl.appendChild(b);
    });
    spreadPins(); stagePins(); sayPinLabels();
  }
  /** Marks of moments closer than a mark is wide stand side by side. */
  function spreadPins() {
    var width = tl.clientWidth, marks = Array.from(tl.querySelectorAll(".mo-pin")).map(function (el) { return { el: el, x: parseFloat(el.style.left) / 100 * width, w: el.offsetWidth + 2 }; });
    marks.sort(function (a, b) { return a.x - b.x; });
    var free = -Infinity;
    marks.forEach(function (mark) { mark.at = Math.max(mark.x, free); free = mark.at + mark.w; });
    var most = width + 20; // the last one's middle may stand on the film's end
    marks.reverse().forEach(function (mark) { most = Math.min(mark.at, most - mark.w); mark.el.style.marginLeft = Math.round(most - mark.x) - 9 + "px"; });
  }
  /** The comments' titles in the host's list say when their moment is played now; one whose scene is out keeps its own. */
  function sayPinLabels() {
    if (!window.hermes || !window.hermes.pinLabels) return;
    var labels = {};
    pins.forEach(function (p) {
      var at = anchorTimes(p.selector), m = /@scene=([a-z][a-z0-9~-]*):(\d+(?:\.\d+)?)/.exec(p.selector), clip = m && isShownHere(p.selector) && (itemOf(p.selector) ? sceneAt(at[0]) : clipOf(m[1], +m[2]));
      if (clip) labels[p.id] = CUTS.shortened((/@xy=/.test(p.selector) ? clip.name + " · " : "") + fmtShort(at[0]) + (at[1] != null ? "–" + fmtShort(at[1]) : ""), 40);
    });
    window.hermes.pinLabels(labels);
  }
  function showMoment(selector) {
    var at = anchorTimes(selector);
    if (!at || exporting || !isShownHere(selector)) return;
    setBoard(false);
    pause();
    range = at[1] != null ? at : null;
    seek(at[0]);
  }
  // A comment on a point of the picture (@xy) has its pin there too while its moment is shown, paused (a frame's
  // width either side): the picture is where it was said.
  var stagePinsAt = "", pinsHidden = false;
  function stagePins() {
    var shown = playing || !total || pinsHidden ? [] : pins.filter(function (p) {
      var at = anchorTimes(p.selector);
      return at[1] == null && /@xy=/.test(p.selector) && isShownHere(p.selector) && Math.abs(at[0] - cur) <= 1 / FPS + 1e-6;
    });
    if (!shown.length && !stagePinsAt) return; // none shown, none to take away: no layout read on a playing frame
    var r = frame.getBoundingClientRect(), v = view.getBoundingClientRect();
    var key = shown.length ? shown.map(function (p) { return p.n + ":" + pointOf(p.selector); }).join("|") + "@" + [r.left - v.left, r.top - v.top, r.width, r.height].map(Math.round).join(",") : "";
    if (key === stagePinsAt) return;
    stagePinsAt = key;
    view.querySelectorAll(".mo-spin").forEach(function (n) { n.remove(); });
    shown.forEach(function (p) {
      var point = pointOf(p.selector);
      if (!point) return;
      var b = h("div", { "class": "mo-spin", text: String(p.n) });
      b.style.left = (r.left - v.left + r.width * point[0] / 100) + "px";
      b.style.top = (r.top - v.top + r.height * point[1] / 100) + "px";
      b.addEventListener("pointerdown", function (e) { e.stopPropagation(); });
      b.addEventListener("click", function (e) { e.stopPropagation(); if (window.hermes && window.hermes.openPin) window.hermes.openPin(p.n); });
      view.appendChild(b);
    });
  }
  // Host events: numbered pins for the comments, a comment clicked in the panel, comment pick mode.
  var HOST = {
    pins: function (items) { pins = (items || []).filter(function (x) { return x && anchorTimes(x.selector); }); pinsDraw(); },
    "pins-hidden": function (d) { pinsHidden = !!(d && d.on); pinsDraw(); },
    flash: function (d) { showMoment(d && d.selector); },
    mp4: function () { hostMp4 = true; },
    "comment-mode": function (d) { picking = !!(d && d.on); if (picking) setBoard(false); else pointAt.hidden = true; view.classList.toggle("picking", picking); }
  };
  if (window.hermes && window.hermes.on) Object.keys(HOST).forEach(function (k) { window.hermes.on(k, HOST[k]); });

  // ------------------------------------------------------------------ view context, Ask Hermes
  function sendView() {
    kit.view(function () {
      var sc = custom ? null : sceneAt(cur), thing = editor.thing(), item = items.get(editor.item());
      return {
        type: "motion", time: +cur.toFixed(2), filmTime: +unmap(cur).toFixed(2), duration: +total.toFixed(2), playing: playing,
        scene: sc ? { id: sc.id, name: sc.name, n: sc.index + 1, of: timeline.length, local: +(sc.local || 0).toFixed(2), clip: sc.clip === sc.id ? undefined : sc.clip } : null,
        range: range ? { from: +unmap(range[0]).toFixed(2), to: +unmap(range[1]).toFixed(2) } : null,
        stage: SJ && SJ.stage || null, muted: muted,
        failing: scenes.filter(function (s) { return s.state === "failed"; }).map(function (s) { return s.id; }),
        missing: scenes.filter(function (s) { return s.state === "missing"; }).map(function (s) { return s.id; }),
        selected: thing ? { tag: thing.tagName.toLowerCase(), text: CUTS.shortened(lineText(thing), 80) } : item ? { added: item.id, kind: item.kind, text: CUTS.shortened(item.text, 80) } : null
      };
    });
  }
  /** A question or a wish about what is selected, else about the film at this moment; system: about its design system. */
  function askHermes(system) {
    pause();
    var item = items.get(editor.item()), thing = editor.thing() || item, sc = custom ? null : sceneAt(cur), text = item ? CUTS.shortened(item.text, 120) : thing && CUTS.shortened(lineText(thing), 120);
    var tag = item ? item.kind + " added by hand" : thing ? "<" + thing.tagName.toLowerCase() + ">" : null, picked = thing ? (text ? "“" + text + "”" : tag) : editor.scene() ? T.scene + " " + (sc.index + 1) : null;
    window.hermes.askHere({ label: system || picked || TITLE, data: { scene: sc ? sc.id : null, sceneName: sc ? sc.name : null, filmTime: +secs(unmap(cur)), words: text || null, element: tag, designSystem: system } })
      .catch(function (err) { kit.toast(String(err && err.message || err), 0, "error"); });
  }

  // ------------------------------------------------------------------ the page's records: put in the film, saved, undone
  function recordPath(name) { return "modules/" + name + ".json"; }
  function recordTexts() {
    var texts = {};
    RECORD_NAMES.forEach(function (name) { var text = C.files[recordPath(name)]; texts[recordPath(name)] = text == null ? null : text; });
    return texts;
  }
  var savedTexts = recordTexts();
  function showStatus(kind) {
    sayIn(statusEl, kind === "saving" ? T.saving : kind === "saved" ? T.saved : kind === "failed" || kind === "stopped" ? T.notSaved : "");
    saveBtn.hidden = kind !== "failed"; // stopped (changed meanwhile): the newer version loads, no Save to press
    if (kind === "saved") setTimeout(function () { if (statusEl.textContent === T.saved) sayIn(statusEl, ""); }, 2000);
  }
  /** Everything of the page's own that is being changed ends, as it stands. */
  function endEdits() { editor.stopTyping(); items.endDrag(); if (trimming) trimming.end(); }
  var OPENED = ".dc-pop, .kit-menu, .kit-combo-pop";
  /** The records that differ from what is saved; typed: ones put over those of now. */
  function unsaved(whole, typed) {
    var now = Object.assign(recordTexts(), typed), files = {};
    Object.keys(now).forEach(function (path) { if (now[path] !== savedTexts[path]) files[path] = now[path]; });
    return { files: files, base: whole, landed: function () { savedTexts = now; } };
  }
  var tried = null; // while a field's value is tried out: the records it would write ({path: text}), which saveRecords then only notes here
  /** What would differ once the field in use is left; the film stays as it is. */
  function unsavedTyped(whole) {
    var field = document.activeElement, texts = tried = {};
    try { if (field && field.giveTyped && field.value !== field.defaultValue) field.giveTyped(); } finally { tried = null; }
    return unsaved(whole, texts);
  }
  var saves = window.kitSaves({
    collect: function (whole) { return unsaved(whole); }, typed: unsavedTyped,
    status: showStatus, conflict: T.conflict, canEdit: function () { return editable; }, busy: function () { return !!(trimming || items && items.dragging() || editor && editor.typing()); },
    opened: OPENED, finish: function () { endEdits(); card.closePop(false); storeDrafts(); }
  });

  /** Put records ({path: text | null}, null: none) in the film's files and have them saved. -> {before, after} of the ones
   *  that changed (an undo step), or null. */
  function putTexts(texts) {
    var before = {}, after = {};
    Object.keys(texts).forEach(function (path) {
      var was = C.files[path] == null ? null : C.files[path], now = texts[path];
      if (was === now) return;
      before[path] = was; after[path] = now;
      if (now == null) { delete C.files[path]; delete MODS[path.slice(8)]; } else C.files[path] = MODS[path.slice(8)] = now;
    });
    if (!Object.keys(after).length) return null;
    loadRecords();
    saves.changed();
    return { before: before, after: after };
  }
  /** What changed shows: a thing's look and the colours at once, by their CSS; the rest (and what a scene's code reads of
   *  the colours as it starts) by building the film again. */
  function showTexts(step) {
    var changed = Object.keys(step.after);
    function has(name) { return changed.indexOf(recordPath(name)) >= 0; }
    if (has("recolored")) {
      styleEl("recolor", recolorCss());
      if (!(custom && CUT.background)) stage.style.background = stageBackground();
    }
    if (has("retyped") || has("refaced") || (has("recut") && !recut())) rebuildSoon(0);
    else if (has("recolored")) rebuildSoon(400);
    if (has("retouched") && !building) { applyRetouch(); editor.draw(); }
    if (has("added") && !building) { items.draw(cur); editor.recall(editor.remember()); drawTrack(); if (pins.length) pinsDraw(); ui(); }
    if (!building) stripSoon();
    drawProps();
    finder.refresh();
  }
  // Which pictures of the timeline another look needs is asked once a run of changes (a colour dragged) is over.
  var stripTimer = null;
  function stripSoon() { clearTimeout(stripTimer); stripTimer = setTimeout(strip.changed, 400); }
  /** The cut laid anew over the scenes as they are built. -> whether that was enough (a scene's code may read its name). */
  function recut() {
    if (building || buildDue || custom) return false;
    var next = CUTS.read(scenes, REC.recut), was = playing;
    if (scenes.some(function (sc) { return sc.name !== nameOf(sc, next); })) return false;
    pause();
    var place = here(), picked = editor.remember();
    layCut();
    buildScore();
    range = null;
    renderAt(backTo(place));
    editor.recall(picked);
    refreshSegs(); ui();
    if (was) play();
    return true;
  }
  /** Where the film is, known by its clip and the second of its scene. */
  function here() { var clip = sceneNow(); return { t: cur, clip: clip && clip.clip, local: clip && localIn(clip, cur) }; }
  function backTo(place) {
    var clip = place.clip && clipOf(place.clip, place.local);
    return clip ? playedIn(clip, Math.max(clip.from, Math.min(clip.to, place.local))) : Math.min(total, place.t);
  }
  var undoStack = [], redoStack = [];
  /** live: still the last change going on (a colour being dragged), one undo step with it. */
  function keepStep(step, live) {
    var last = undoStack[undoStack.length - 1];
    if (live && last) { last.before = Object.assign({}, step.before, last.before); Object.assign(last.after, step.after); } else undoStack.push(step);
    if (undoStack.length > 100) undoStack.shift();
    redoStack = [];
    kit.undoToastGone();
  }
  /** Presses of the same key on the same thing, each within a second of the one before: one undo step. change(live). */
  var run = { of: null, at: 0, step: null };
  function inOneRun(of, change) {
    var now = Date.now(), last = undoStack[undoStack.length - 1];
    change(run.of === of && now - run.at < 1000 && !!last && run.step === last);
    run = { of: of, at: now, step: undoStack[undoStack.length - 1] };
  }
  /** Write records: {name: object | null}. */
  function saveRecords(map, live) {
    var texts = {};
    Object.keys(map).forEach(function (name) { texts[recordPath(name)] = map[name] == null ? null : JSON.stringify(map[name], null, 1); });
    if (tried) { Object.assign(tried, texts); return; }
    var step = putTexts(texts);
    if (!step) return;
    keepStep(step, live);
    saves.saveStep(); // first: a window that reloads while the film is built would lose the step
    showTexts(step);
  }
  function takeStep(from, to, side) {
    endEdits(); card.closePop(false);
    var there = items.all().map(function (item) { return item.id; }), step = from.pop(), done = step && putTexts(step[side]);
    if (!step) return;
    to.push(step);
    kit.undoToastGone();
    if (done) showTexts(done);
    var back = items.all().filter(function (item) { return !item.lost && there.indexOf(item.id) < 0; })[0];
    if (back && !building) pickItem(back.id); // one taken off is back, selected as it was
  }
  function undoEdit() { takeStep(undoStack, redoStack, "before"); }
  function redoEdit() { takeStep(redoStack, undoStack, "after"); }

  // The film is built again from its files, one build at a time: two at once put every scene's drawings on the stage
  // twice. What changes meanwhile, or while something is pressed or typed, waits and goes into one next build.
  var building = null, buildDue = false, buildTimer = null, pressing = false, onceBuilt = { at: null, play: false };
  function rebuildSoon(ms) { buildDue = true; clearTimeout(buildTimer); buildTimer = setTimeout(rebuild, ms); }
  function settle() { if (buildDue) rebuildSoon(0); }
  function rebuild() {
    if (!buildDue || building || pressing || exporting === "drawing" || editor.typing()) return building;
    clearTimeout(buildTimer);
    buildDue = fontsDue = false;
    var was = playing;
    pause(); // first: it brings cur to where the film is now
    var place = here(), picked = editor.remember();
    onceBuilt = { at: null, play: was };
    building = boot().catch(function (e) { console.error(e); }).then(function () {
      building = null;
      renderAt(onceBuilt.at != null ? onceBuilt.at : backTo(place));
      buildWithFonts();
      editor.recall(picked);
      refreshSegs(); ui(); drawProps();
      if (revealDue) { revealDue = false; finder.again(true); } else finder.refresh();
      if (onceBuilt.play) play();
      settle();
    });
    editor.draw();
    return building;
  }
  /** The film as its files say, with nothing typed and no build to come: what an export draws. */
  async function settled() {
    endEdits();
    if (fontsDue) buildDue = true;
    while (building || buildDue) { rebuild(); await (building || sleep(20)); }
  }
  window.addEventListener("pointerdown", function () { pressing = true; }, true);
  ["pointerup", "pointercancel", "blur"].forEach(function (type) { window.addEventListener(type, function () { pressing = false; settle(); }, true); });

  function copyOf(value) { return JSON.parse(JSON.stringify(value)); }
  /** The cut changed: edit(the clips in order, those out of the film too) puts it as it shall be. */
  function editCut(edit, live) {
    var list = CUTS.read(scenes, REC.recut);
    list = edit(list) || list;
    saveRecords({ recut: CUTS.write(scenes, list, REC.recut) }, live);
  }
  function byKey(list, key) { return list.filter(function (cut) { return cut.key === key; })[0]; }
  function setKey(entry, key, value) { if (value == null || value === "") delete entry[key]; else entry[key] = value; }
  /** change: {dur (seconds of the whole scene, untrimmed), length (of what plays of it), name, from, to, transition, motion (the sliders that change), out}; null: as the code says. */
  function setRecut(key, change, live) {
    var sc = sceneById(CUTS.sceneIdOf(key));
    if (!sc) return;
    editCut(function (list) {
      var cut = byKey(list, key), entry = cut.entry;
      if ("length" in change) change.dur = change.length * sc.dur / (cut.to - cut.from);
      if ("dur" in change) {
        var length = change.dur == null ? sc.dur : lenClamp(sc, change.dur);
        setKey(entry, "dur", Math.abs(length - sc.dur) < 0.005 ? null : { was: sc.dur, v: length });
      }
      if ("name" in change) { var name = String(change.name || "").trim(); setKey(entry, "name", !name || name === sc.codeName ? null : { was: sc.codeName, v: name }); }
      if ("from" in change || "to" in change) {
        var to = Math.min(sc.dur, Math.max(CUTS.SHORTEST, change.to == null ? cut.to : change.to)), from = Math.max(0, Math.min(to - CUTS.SHORTEST, change.from == null ? cut.from : change.from));
        setKey(entry, "trim", from < 0.005 && to > sc.dur - 0.005 ? null : { was: sc.dur, v: [CUTS.rounded(from), CUTS.rounded(to)] });
      }
      if ("transition" in change) setKey(entry, "transition", change.transition);
      if ("motion" in change) setKey(entry, "motion", CUTS.motionOf(Object.assign({}, cut.motion, change.motion)));
      if ("out" in change) {
        setKey(entry, "out", change.out);
        if (change.out === "deleted" && cut.key !== cut.scene) return list.filter(function (other) { return other !== cut; }); // a copy is nothing but its entry
      }
    }, live);
  }
  /** A slider of a clip's movement being dragged: seen on the picture, not written yet. */
  function tryMotion(key, change) {
    var clip = sceneOf(key);
    pause();
    clip.motion = CUTS.motionOf(Object.assign({}, clip.motion, change));
    renderAt(cur);
  }
  function setMotion(key, change) {
    inOneRun("motion " + key + Object.keys(change), function (live) { setRecut(key, { motion: change }, live); });
    playClip(key);
  }
  function moveEverywhere(key) {
    editCut(function (list) {
      var motion = byKey(list, key).motion;
      list.forEach(function (cut) { setKey(cut.entry, "motion", motion && copyOf(motion)); });
    });
  }
  /** Out of the film: hidden, or deleted. The last one that plays stays. */
  function takeOut(key, how) {
    if (timeline.length < 2) return;
    setRecut(key, { out: how });
    kit.undoToast(how === "hidden" ? T.hiddenDone : T.removedDone, T.undo, undoEdit);
  }
  /** Moved to a place among the clips that play. */
  function moveClip(key, to) {
    var others = timeline.filter(function (clip) { return clip.clip !== key; }), next = others[to], last = others[others.length - 1];
    editCut(function (list) {
      var cut = byKey(list, key);
      list.splice(list.indexOf(cut), 1);
      list.splice(next ? list.indexOf(byKey(list, next.clip)) : list.indexOf(byKey(list, last.clip)) + 1, 0, cut);
    });
  }
  /** A clip like key's right after it (or after another); change(its entry, the first one's). -> its key. */
  function copyClip(key, change, after) {
    var made = CUTS.nextKey(REC.recut, CUTS.sceneIdOf(key));
    editCut(function (list) {
      var cut = byKey(list, key), copy = Object.assign({}, cut, { key: made, entry: Object.assign(copyOf(cut.entry), { id: made }) });
      if (change) change(copy.entry, cut.entry);
      list.splice(list.indexOf(byKey(list, after || key)) + 1, 0, copy);
    });
    return made;
  }
  function duplicateClip(key, after) { var made = copyClip(key, null, after); seek(sceneOf(made).pstart); editor.selectScene(made); }
  /** The clip and the second of its scene a split would be at; null at (or right beside) its edges. */
  function splitAt() {
    var clip = editable ? sceneNow() : null, at = clip && CUTS.rounded(localIn(clip, cur));
    return clip && at - clip.from >= CUTS.SHORTEST && clip.to - at >= CUTS.SHORTEST ? { clip: clip, at: at } : null;
  }
  function splitHere() {
    var where = splitAt();
    if (!where) return;
    var clip = where.clip;
    endEdits();
    copyClip(clip.clip, function (later, first) {
      first.trim = { was: clip.dur, v: [clip.from, where.at] };
      later.trim = { was: clip.dur, v: [where.at, clip.to] };
      delete later.transition;
    });
  }
  function clipsOut() { return CUTS.played(clips).length === clips.length ? [] : clips.filter(function (clip) { return clip.out; }).map(function (clip) { return { key: clip.key, name: clip.name || sceneById(clip.scene).codeName, how: clip.out }; }); }

  // ------------------------------------------------------------------ text and shapes put on the film (items.js)
  function addItem(kind) {
    if (!total || building) return;
    endEdits(); pause(); setBoard(false);
    editor.selectItem(items.add(kind, T.newText));
    if (kind === "text") editor.typeItem();
  }
  /** A picture or video chosen from the disk (kind), or one given before (file), put on the film. */
  async function addMedia(kind, file) {
    if (items.full()) return; // before the file is stored
    var given = file ? await media.about(file).catch(function () { kit.toast(T.mediaBad, 0, "error"); }) : await media.pick(kind);
    if (!given || !total || building) return;
    endEdits(); pause(); setBoard(false);
    editor.selectItem(items.add(given.kind, null, given));
    drawProps();
  }
  /** A picture (3 seconds) or a video as a scene of its own after this one. */
  async function addAfter(key, kind) {
    var given = await media.pick(kind);
    if (!given || building || custom) return;
    endEdits(); pause();
    var number = 1;
    while (sceneById("media-" + number) || (REC.recut && (REC.recut.scenes || []).some(function (entry) { return entry && entry.id === "media-" + number; }))) number++;
    var entry = { id: "media-" + number, media: given.file, secs: CUTS.rounded(Math.max(CUTS.SHORTEST, Math.min(300, given.seconds || 3))) };
    addMediaScene(entry);
    editCut(function (list) {
      var made = byKey(list, entry.id);
      made.entry = entry;
      list.splice(list.indexOf(made), 1);
      list.splice(list.indexOf(byKey(list, key)) + 1, 0, made);
    });
    seek(sceneOf(entry.id).pstart); editor.selectScene(entry.id); drawProps();
  }
  var copied = null; // {item: its entry} or {clip: its key}
  function copyPicked(item, clip) { if (item) copied = { item: items.copy(item) }; else if (clip) copied = { clip: clip }; return !!(item || clip); }
  function pastePicked() {
    if (!copied) return false;
    endEdits(); pause();
    if (copied.item) editor.selectItem(items.paste(copied.item));
    else if (byKey(CUTS.read(scenes, REC.recut), copied.clip) && !custom) duplicateClip(copied.clip, editor.scene() || sceneNow().clip);
    return true;
  }
  function removeItem(id) {
    var item = items.get(id);
    if (!item || item.locked) return;
    endEdits();
    items.remove(id);
  }
  /** The selected item moved by the keys, in pixels of the film. */
  function nudge(item, key, pixels) {
    var by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key];
    inOneRun("nudge " + item.id, function (live) {
      items.move(item.id, item.x + by[0] * pixels / W * 100, item.y + by[1] * pixels / H * 100, live);
    });
  }

  // ------------------------------------------------------------------ find and replace: the film's words, those typed over and the added text
  var revealDue = false; // the match to show waits for the film being built
  var finder = window.kitFind({ scopes: { here: T.scene, all: T.film }, editable: function () { return editable; }, find: findWords, draw: markFound, reveal: revealFound, replace: replaceWords,
    first: function (matches) { return Math.max(0, matches.findIndex(function (match) { return (match.item ? match.item.to : match.clip ? match.clip.pstart + match.clip.pdur : total) > cur; })); } });
  if (!C.thumb) view.appendChild(finder.el);
  // What is searched for, kept over a reload.
  var drafts = {}, draftsChanged = false, draftsTimer = null;
  document.addEventListener("input", function (e) {
    if (!finder.el.contains(e.target)) return;
    drafts.find = finderFields().map(function (field) { return field.value; });
    draftsChanged = true;
    clearTimeout(draftsTimer); draftsTimer = setTimeout(storeDrafts, 250);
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
  function openFinder(withReplace) {
    if (!total || exporting) return;
    pause(); endEdits(); card.closePop(false);
    findWithDrafts(withReplace);
  }
  /** The lines of a clip that are on the picture at some moment of the part that plays. Draws other moments: the caller draws cur again. */
  function linesOf(clip) {
    var lines = LINES.of(clip.el);
    return clip.to - clip.from < clip.dur - 0.005 ? shownIn(clip, lines) : lines;
  }
  function findWords(query, matchCase, here) {
    var found = [], at = cur, now = sceneNow();
    if (!query || building) return found;
    function add(text, place) { window.designLogic.findAll(text, query, matchCase).forEach(function (index) { found.push(Object.assign({ text: text, at: index }, place)); }); }
    function addLines(lines, clip) {
      var seen = [];
      lines.forEach(function (line) { var text = lineText(line); if (seen.indexOf(text) < 0) { seen.push(text); add(text, { line: line, clip: clip }); } });
    }
    function addItems(from, to) { items.all().forEach(function (item) { if (!item.lost && item.from >= from && item.from < to) add(item.text, { item: item, locked: item.locked }); }); }
    if (custom) { addLines(LINES.of(stage)); addItems(0, Infinity); return found; }
    (here ? [now] : timeline).forEach(function (clip) { addLines(linesOf(clip), clip); addItems(clip.pstart, clip.pstart + clip.pdur); });
    renderAt(at);
    return found;
  }
  function markFound(matches, match) { editor.point(match ? match.item ? items.node(match.item.id) : match.line : null); }
  function revealFound(match) {
    if (building || buildDue) { revealDue = true; return; }
    setBoard(false); pause();
    if (match.item) { if (cur < match.item.from || cur >= match.item.to) seek(match.item.from); }
    else seek(momentOf(match));
    markFound(null, match);
  }
  /** A moment that shows a found line well: this one, or the first of its clip that does. */
  function momentOf(match) {
    var at = cur, clip = match.clip || { pstart: 0, pdur: total }, best = { t: at, seen: match.clip && sceneNow() !== match.clip ? 0 : LINES.seenOf(match.line, frame) };
    for (var i = 1; i < 30 && best.seen < 0.9; i++) {
      var t = clip.pstart + clip.pdur * i / 30;
      renderAt(t, true);
      var seen = LINES.seenOf(match.line, frame);
      if (seen > best.seen + 0.01) best = { t: t, seen: seen };
    }
    renderAt(at);
    return best.t;
  }
  /** One undo step. No words at all is no replacement: a line is taken off the picture by Hidden. */
  function replaceWords(matches, change) {
    var lines = copyOf(retypedLines()), added = copyOf(REC.added), done = [];
    endEdits();
    matches.forEach(function (match) {
      var key = match.item ? match.item.id : "line " + match.text, value = change(match.text, match.at);
      if (done.indexOf(key) >= 0 || !value.trim()) return;
      done.push(key);
      if (match.item) added.items.filter(function (entry) { return entry && entry.id === match.item.id; })[0].text = value;
      else lines = retypeAll(lines, match, norm(value));
    });
    saveRecords({ retyped: lines.length ? Object.assign({}, REC.retyped, { v: 1, lines: lines }) : null, added: added });
  }
  function retypeAll(lines, match, value) {
    var worn = lines.filter(function (line) { return norm(line.v) === match.text; }), placed = worn.length === 1 && LINES.placer(match.line);
    worn.forEach(function (line) { line.v = value; if (placed) line.places = placed(value); else delete line.places; });
    if (!worn.length && !lines.some(function (line) { return norm(line.was) === match.text; })) lines.push({ scene: match.clip ? match.clip.id : "film", was: match.text, v: value });
    return lines.filter(function (line) { return norm(line.was) !== norm(line.v); });
  }
  function layersNow() { return (REC.retouched && REC.retouched.layers) || []; }
  function saveLayers(layers, live) { saveRecords({ retouched: layers.length ? { v: 1, layers: layers } : null }, live); }
  function retypedLines() { return ((REC.retyped && REC.retyped.lines) || []).filter(Boolean); }
  /** What the film's code says where the page shows these words; null: the same. */
  function retypedFrom(shown) { var entry = retypedLines().filter(function (x) { return norm(x.v) === shown; })[0]; return entry ? entry.was : null; }
  /** Words shown on the picture, being typed over: put(value) writes them with every letter (one entry in
   *  modules/retyped.json; none for the words of the code, the ones before for no words at all), end() makes it one undo
   *  step. -> whether anything changed. */
  function retyping(shown, line) {
    var placed = LINES.placer(line), from = retypedFrom(shown), was = from != null ? from : shown;
    var others = retypedLines().filter(function (x) { return norm(x.was) !== norm(was); }), sc = custom ? null : sceneAt(cur);
    return typedInto("retyped", function (value) {
      var typed = norm(value), entry = { scene: sc ? sc.id : "film", was: was, v: typed };
      if (placed) entry.places = placed(typed);
      var lines = others.concat(typed === norm(was) ? [] : [entry]);
      return !typed || typed === shown ? undefined : lines.length ? { v: 1, lines: lines } : null;
    });
  }
  /** Words typed into a record: put(value) writes write(value) (undefined: the record as it was), end() makes it one undo step. */
  function typedInto(name, write) {
    var path = recordPath(name), before = recordTexts()[path];
    return {
      put: function (value) {
        var texts = {}, record = write(value);
        texts[path] = record === undefined ? before : record && JSON.stringify(record, null, 1);
        putTexts(texts);
      },
      end: function () {
        var now = recordTexts()[path], step = { before: {}, after: {} };
        if (now === before) return false;
        step.before[path] = before; step.after[path] = now;
        keepStep(step);
        saves.saveStep(); // first, as in saveRecords
        showTexts(step);
        return true;
      }
    };
  }
  /** How many lines on the whole stage show these words (a retype changes them all). */
  function placesOf(text) { return LINES.of(stage).filter(function (n) { return lineText(n) === text; }).length; }
  function setColors(values, palette, live) {
    var changed = colorNow().map(function (c, j) { return { name: c.name, was: c.base, v: String(values[j]).toUpperCase() }; }).filter(function (c) { return c.v.toLowerCase() !== c.was.toLowerCase(); });
    var record = changed.length ? { v: 1, colors: changed } : null;
    if (record && palette != null) record.palette = palette;
    saveRecords({ recolored: record }, live);
  }
  /** The film's palettes on base.css's four variables: the one it was made with, then the ones offered. */
  function palettes() {
    var cols = colorNow(), palList = [cols.map(function (c) { return c.base; })].concat(Array.isArray(SJ && SJ.palettes) ? SJ.palettes : []), list = [], marked = false;
    var picked = REC.recolored && typeof REC.recolored.palette === "number" ? REC.recolored.palette : null;
    palList.forEach(function (p, i) {
      if (!Array.isArray(p) || p.length < cols.length || !p.every(function (c) { return /^#[0-9a-fA-F]{6}$/.test(c); })) return;
      // the offered palette the film was made with is its Original: listed once, not again as "#n"
      if (i > 0 && p.slice(0, cols.length).join().toLowerCase() === palList[0].join().toLowerCase()) return;
      var on = !marked && (picked == null || picked === i) && cols.every(function (c, j) { return c.v.toLowerCase() === String(p[j]).toLowerCase(); });
      if (on) marked = true;
      list.push({ index: i, colors: p, on: on, label: i === 0 ? T.original : (i <= ((SJ && SJ.theirs) | 0) ? "★ " : "") + "#" + i });
    });
    return list;
  }
  function fontFields() {
    var choices = [{ value: "", label: T.original }].concat(Object.keys(TEN).map(function (id) { return { value: id, stack: '"' + TEN[id].f + '", ' + FALL[TEN[id].k], label: TEN[id].f === "VT323" ? "Departure Mono" : TEN[id].f + (/-display$/.test(id) ? " Display" : "") }; }));
    return [["display", T.headlines], ["sans", WORDS.text]].map(function (slot) {
      var worn = REC.refaced && REC.refaced.slots && REC.refaced.slots[slot[0]];
      return { slot: slot[0], label: slot[1], value: worn && TEN[worn.v] ? worn.v : "", choices: choices };
    });
  }
  function setFont(slot, id) {
    var slots = copyOf((REC.refaced && REC.refaced.slots) || {});
    if (id) slots[slot] = { was: (SJ && SJ.fonts && SJ.fonts[slot]) || null, v: id }; else delete slots[slot];
    saveRecords({ refaced: Object.keys(slots).length ? { v: 1, slots: slots } : null });
  }
  function systemName() {
    var rec = SJ && ((Array.isArray(SJ.designSystems) && SJ.designSystems[0]) || SJ.designSystem);
    return rec ? String(rec.title || rec.namespace || rec.artifact || rec) : "";
  }
  function resetAll() {
    var none = {};
    RECORD_NAMES.forEach(function (name) { none[name] = null; });
    endEdits();
    saveRecords(none);
    kit.undoToast(T.resetDone, T.undo, undoEdit);
  }

  // ------------------------------------------------------------------ editing on the picture and the Properties at the side (edit.js, props.js)
  var card = window.kitCard({ logic: window.designLogic, words: WORDS, shared: function (value) { return value == null ? "" : String(value); }, computed: function () { return ""; },
    bound: function () { return false; }, redraw: drawProps, openers: [propsEl, tools], tokens: function () { return []; }, resolve: function () { return null; },
    colorSets: function () { return [{ title: T.film, colors: colorNow().map(function (c) { return { name: T.roles[c.name.slice(2)] || c.name.slice(2), value: c.v.toLowerCase(), paint: c.v }; }) }]; } });
  function sceneOf(key) { return timeline.filter(function (s) { return s.clip === key; })[0] || timeline.filter(function (s) { return s.id === key; })[0]; }
  function sceneNow() { return custom || !timeline.length ? null : sceneAt(cur); }
  var items = window.motionItems({ media: media, videos: function () { return env.videos; }, stage: stage, frame: frame, font: STAGE_FONT, size: function () { return { w: W, h: H }; }, now: function () { return cur; }, total: function () { return total; },
    clipOf: clipOf, playedIn: playedIn, localIn: localIn, clipAt: function (t) { return custom || !timeline.length ? null : sceneAt(t); }, colors: function () { return colorNow().map(function (c) { return c.v; }); }, ground: function () { return stage.style.background; },
    record: function () { return REC.added; }, save: function (record, live) { saveRecords({ added: record }, live); }, typing: function (node) { return !!editor.typing() && editor.typing().line === node; },
    typed: function (write) { return typedInto("added", write); }, commented: function () { return pins.map(function (p) { return { id: (/@item=(item-\d+)/.exec(p.selector) || [])[1] }; }); }, full: function (most) { kit.toast(T.itemsFull.replace("{n}", most), 0, "error"); } });
  function canEditPicture() { return editable && !presenting && !boardOn; }
  var editor = window.motionEdit({ T: T, words: WORDS, stage: stage, view: view, frame: frame, tools: tools, card: card,
    canEdit: canEditPicture, itemMenu: itemMenu, custom: function () { return custom; }, scene: sceneNow, sceneOf: sceneOf, playing: function () { return playing; }, pause: pause,
    building: function () { return !!building; }, picking: function () { return picking; }, layers: layersNow, saveLayers: saveLayers, lookKeys: Object.keys(RT_KEYS), partsOf: partsOf,
    hashWords: hashWords, retyping: retyping, items: items, removeItem: removeItem, settle: function () { settle(); saves.tell(); }, ask: askHermes, commentOn: commentOn, openCard: function () { props.show("props"); setProps(true); },
    drawn: function () { drawChrome(); drawProps(); saves.tell(); } });
  var props = window.motionProps({ media: media, addMedia: addMedia, T: T, words: WORDS, el: propsEl, card: card, editor: editor, stage: stage, frame: frame, custom: function () { return custom; },
    building: function () { return !!building; }, scene: sceneNow, scenes: function () { return timeline; }, sceneOf: sceneOf,
    goScene: function (i) { seek(timeline[i].pstart); editor.selectScene(timeline[i].clip); }, changedByHand: function () { return RECORD_NAMES.some(function (name) { return REC[name]; }); },
    resetAll: resetAll, setRecut: setRecut, tryMotion: tryMotion, setMotion: setMotion, moveEverywhere: moveEverywhere, clipsOut: clipsOut, title: TITLE, turned: keepShown,
    items: items, removeItem: removeItem, setItemTimes: setItemTimes, nameOfItem: nameOfItem, now: function () { return cur; }, retypedFrom: retypedFrom, retyping: retyping, layers: layersNow, saveLayers: saveLayers, lookKeys: Object.keys(RT_KEYS), places: placesOf, ask: askHermes,
    film: { colors: colorNow, palettes: palettes, setColors: setColors, fonts: fontFields, setFont: setFont, system: systemName,
      facts: function () { return W + " × " + H + " · " + FK.ratioName(W, H) + " · " + FPS + " fps"; } },
    close: function () { setProps(false); propsBtn.focus(); } });
  // A click on the picture picks what is there; where nothing can be (presented, an earlier version) it plays or pauses, as in any video player.
  frame.addEventListener("click", function (e) {
    if (e.target.closest("a")) e.preventDefault(); // a link a scene draws is a picture of one: it would open in the film's place
    if (!canEditPicture() && !picking && !C.thumb) toggle();
  });

  // ------------------------------------------------------------------ present (full screen through the host)
  var presenting = false;
  function present(on) {
    if (exporting) return;
    if (on) { setBoard(false); finder.close(); kit.undoToastGone(); }
    presenting = !!on;
    if (on) { endEdits(); card.closePop(false); editor.selectThing(null); }
    document.body.classList.toggle("mo-present", presenting);
    if (window.hermes && window.hermes.present) window.hermes.present(presenting).catch(function () {});
    else if (presenting && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(function () {});
    else if (!presenting && document.fullscreenElement) document.exitFullscreen().catch(function () {});
    drawChrome();
    setTimeout(fit, 30);
  }
  var ctlTimer = 0;
  document.addEventListener("mousemove", function () {
    if (!presenting) return;
    document.body.classList.add("mo-ctl"); clearTimeout(ctlTimer);
    ctlTimer = setTimeout(function () { document.body.classList.remove("mo-ctl"); }, 1800);
  });

  // ------------------------------------------------------------------ keyboard
  /** The host's Edit > Undo / Redo comes as a made-up key press where the focus is; in a field it does not undo
   *  the typing as the person's own press would, so the field's own undo runs. True when it did. */
  function fieldUndo(e) {
    var lk = e.key.toLowerCase();
    if (e.isTrusted || !(e.ctrlKey || e.metaKey) || (lk !== "z" && lk !== "y")) return false;
    e.preventDefault();
    document.execCommand(e.shiftKey || lk === "y" ? "redo" : "undo");
    return true;
  }
  function inField(tg) { return !!(tg && (tg.tagName === "INPUT" || tg.tagName === "TEXTAREA" || tg.tagName === "SELECT" || tg.isContentEditable)); }
  function typesWords(tg) { return inField(tg) && !/^(range|checkbox)$/.test(tg.type); }
  /** Tell the host the Edit commands this page takes and its keyboard shortcuts. */
  function declareChrome() {
    if (!window.hermes || !window.hermes.chrome) return;
    var groups = [[T.gPlay, [["Space / K", T.kPlay], ["← → / , .", T.kFrame], ["J / L", T.kSecond], ["Home / End", T.kEnds], ["PgUp / PgDn", T.kScenes], ["M", T.kMute], ["I / O", T.kRange]]]]
      .concat(editable ? [[T.edit, [["Ctrl+Z", T.undo], ["Ctrl+Shift+Z / Ctrl+Y", T.redo], ["Ctrl+S", T.save], ["Ctrl+H", T.findReplace], ["T", T.addText], ["R", T.kinds.rectangle], ["S", T.split], ["Ctrl+D", T.duplicate], ["Ctrl+C / Ctrl+V", T.copy + " / " + T.paste], ["Delete", T.remove],
        ["← ↑ → ↓", T.kNudge], ["← / →", T.kTrim], ["] / [", T.front + " / " + T.back], ["Ctrl+] / Ctrl+[", T.forward + " / " + T.backward], ["Alt+A / H / D", T.alignKeys], ["Alt+W / V / S", T.alignKeysDown], ["Ctrl+Shift+L", T.kLock], ["Ctrl+\\", T.props], ["Ctrl+'", WORDS.ask]]]] : [])
      .concat([[T.view, [["Ctrl+F", T.find], ["F", T.kFull], ["+ / -", T.zoomIn + " / " + T.zoomOut], ["0", T.zoomAll], ["C / Alt+click", T.comment], ["Ctrl+Alt+M", T.comment], ["Esc", T.kEsc]]]]);
    window.hermes.chrome({ edit: editable ? ["undo", "redo", "find"] : ["find"], shortcuts: groups.reduce(function (all, group) {
      return all.concat(group[1].map(function (k) { return { keys: k[0], label: k[1], group: group[0] }; }));
    }, []) }).catch(function () {});
  }
  /** Escape leaves one thing at a time. -> whether there was one. */
  function leaveOne(from) {
    if (presenting) present(false);
    else if (finder.isOpen() && !editor.typing()) finder.close();
    else if (boardOn && !propsEl.contains(from)) setBoard(false);
    else if (propsOn && propsEl.contains(from)) { setProps(false); propsBtn.focus(); }
    else if (editor.escape()) return true;
    else if (propsOn) setProps(false);
    else if (range) { range = null; ui(); }
    else return false;
    return true;
  }
  /** What a key does to the selected item or scene. -> whether it was one of theirs. */
  function editKey(e, mod) {
    var item = items.get(editor.item()), focused = document.activeElement, block = focused && focused.classList.contains("mo-seg") && timeline[Array.prototype.indexOf.call(segsEl.children, focused)];
    var scene = item ? null : block ? block.clip : editor.scene(), lk = e.key.toLowerCase();
    if (mod) {
      if (lk === "d" && !e.shiftKey) { if (item) editor.selectItem(items.duplicate(item.id)); else if (scene) duplicateClip(scene); return true; }
      if (lk === "c" && !e.shiftKey && !String(window.getSelection())) return copyPicked(item && item.id, scene);
      if (lk === "v" && !e.shiftKey) return pastePicked();
      if (/^[\][{}]$/.test(e.key) && item) { items.restack(item.id, /[\]}]/.test(e.key) ? 1 : -1, !e.shiftKey); return true; }
      if (lk === "l" && e.shiftKey && item) { items.change(item.id, { locked: item.locked ? null : 1 }); return true; }
      return false;
    }
    if (e.key === "Delete" || e.key === "Backspace") { if (item) removeItem(item.id); else if (scene) takeOut(scene, "deleted"); return true; }
    if (/^Arrow/.test(e.key) && item && (!tl.contains(e.target) || e.target.closest(".mo-bit.is-picked"))) { if (!item.locked) nudge(item, e.key, e.shiftKey ? 10 : 1); return true; }
    if ((e.key === "]" || e.key === "[") && item) { items.restack(item.id, e.key === "]" ? 1 : -1); return true; }
    if (e.shiftKey) return false;
    if (lk === "t" || lk === "r") { addItem(lk === "t" ? "text" : "rectangle"); return true; }
    if (lk === "s") { splitHere(); return true; }
    return false;
  }
  document.addEventListener("keydown", function (e) {
    var tg = e.target, mod = e.ctrlKey || e.metaKey, lk = String(e.key).toLowerCase();
    if (e.defaultPrevented || dialog || exporting) return;
    if (e.getModifierState("AltGraph") && /^[a-z]$/.test(lk)) return; // a character, not a shortcut's letter
    if (typesWords(tg) && fieldUndo(e)) return;
    if (mod && !e.altKey && editable && (lk === "s" || e.key === "\\" || e.key === "'")) {
      e.preventDefault();
      if (lk === "s") { endEdits(); if (document.activeElement) document.activeElement.blur(); saves.save(); }
      else if (e.key === "\\") setProps(!propsOn);
      else if (!askBtn.hidden) askHermes();
      return;
    }
    if (mod && e.altKey && lk === "m" && window.hermes && window.hermes.pick) {
      e.preventDefault();
      if (editor.thing() && window.hermes.comment) commentOn(editor.thing(), lineText(editor.thing())); else window.hermes.pick();
      return;
    }
    if (e.key === "Escape") { if (!document.querySelector(OPENED) && leaveOne(tg)) e.preventDefault(); return; } // a menu or a popover open takes its Esc first
    if (mod && !e.altKey && !e.shiftKey && (lk === "f" || lk === "h")) { e.preventDefault(); openFinder(lk === "h"); return; }
    if (typesWords(tg)) return;
    if (mod && !e.altKey && editable && (lk === "z" || lk === "y")) { e.preventDefault(); if (e.shiftKey || lk === "y") redoEdit(); else undoEdit(); return; }
    if (inField(tg)) return;
    var side = e.altKey && !mod && !e.shiftKey && editable && !presenting && { KeyA: "left", KeyH: "center", KeyD: "right", KeyW: "top", KeyV: "middle", KeyS: "bottom" }[e.code], picked = side && items.get(editor.item());
    if (picked) { e.preventDefault(); if (!picked.locked) items.align(picked.id, side); return; }
    if (!e.altKey && editable && !presenting && editKey(e, mod)) { e.preventDefault(); return; }
    if (mod || e.altKey) return;
    var k = e.key;
    if (k === " " && tg.closest && tg.closest("button, [role=button]")) return; // that button's own press
    if (k === " " || lk === "k") { e.preventDefault(); toggle(); }
    else if (k === "ArrowLeft" || k === ",") { e.preventDefault(); if (e.shiftKey) { pause(); seek(cur - 1); } else stepFrame(-1); }
    else if (k === "ArrowRight" || k === ".") { e.preventDefault(); if (e.shiftKey) { pause(); seek(cur + 1); } else stepFrame(1); }
    else if (lk === "j") seek(cur - 1);
    else if (lk === "l") seek(cur + 1);
    else if (k === "Home") { e.preventDefault(); seek(0); }
    else if (k === "End") { e.preventDefault(); pause(); seek(total); }
    else if (k === "PageUp" || k === "PageDown") { e.preventDefault(); stepScene(k === "PageUp" ? -1 : 1); }
    else if (k === "+" || k === "=" || k === "-" || k === "0") setZoom(k === "0" ? 1 : k === "-" ? zoom / 1.5 : zoom * 1.5);
    else if (lk === "m") setMuted(!muted);
    else if (lk === "f") present(!presenting);
    else if (lk === "i") { range = [cur, range ? Math.max(cur, range[1]) : Math.min(total, cur + 1)]; ui(); }
    else if (lk === "o") { range = [range ? Math.min(range[0], cur) : Math.max(0, cur - 1), cur]; if (range[1] - range[0] < 0.05) range = null; ui(); }
    else if (lk === "c") { e.preventDefault(); if (window.hermes && window.hermes.comment) commentKey(); } // its own: the film stands still for it (the bridge's C leaves it)
  });

  // ------------------------------------------------------------------ export
  /** aside: a note in the corner, the page stays in use. */
  function busyBox(label, aside) {
    var bx = h("div", aside ? { "class": "mo-busy mo-aside", role: "status" } : { "class": "mo-busy" }), fill = h("i"), txt = h("span"), cancelled = { v: false }, stop, stopped = new Promise(function (done) { stop = function () { cancelled.v = true; done(); }; });
    var cancel = h("button", { "class": "kit-btn", type: "button", text: T.cancel, onclick: stop });
    bx.addEventListener("keydown", function (e) { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); stop(); } if (!aside) kit.tabInside(bx, e); });
    bx.appendChild(h("div", {}, [h("div", { text: T.building + " · " + label, style: "font-weight:600" }), h("div", { "class": "bar" }, [fill]), h("div", { "class": "row" }, [txt, cancel])]));
    document.body.appendChild(bx);
    if (!aside) cancel.focus();
    return { set: function (i, n) { fill.style.width = (i / n * 100).toFixed(1) + "%"; txt.textContent = i + " / " + n + " " + T.frames; },
      text: function (s) { txt.textContent = s; }, cancelled: cancelled,
      /** What a long step gives, or nothing as soon as Cancel is pressed. */
      unlessStopped: function (step) { return Promise.race([step, stopped]); }, done: function () { bx.remove(); } };
  }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function nameBase() { return kit.slug(TITLE); }
  var EXPORT_FONT_WAIT_MS = 15000; // a font server that does not answer: the export goes on with the fallback fonts, and says so
  var EXPORT_FONT_RETRY_MS = 2000; // after such a silence each export asks again, but waits only this long until one is answered
  var fontWait = EXPORT_FONT_WAIT_MS;
  /** The web fonts for an export, in the page too. -> whether they are there. */
  async function fontsForExport() {
    if (fontsFailed) { fontInline = null; fontsFailed = false; }
    var late = sleep(fontWait).then(function () { return null; }), fonts = await Promise.race([inlineFonts(), late]);
    fontWait = fonts ? EXPORT_FONT_WAIT_MS : EXPORT_FONT_RETRY_MS;
    if (!fonts) fontsFailed = true;
    exportFontCss = fonts ? fonts.css : "";
    if (!fonts || !fonts.ok) return false;
    if (Object.keys(fontLinks).some(function (href) { return !fontLinks[href].arrived; })) { // the page's own request failed: these are its fonts too
      styleEl("webfonts", fonts.css);
      fontSheets = Promise.resolve(); fontsAsked = true;
      buildWithFonts();
    }
    await Promise.race([fontsIn, late]);
    return true;
  }
  /** The fonts for a single picture: a note says so when they take long, and whoever plays or types meanwhile is let finish. -> whether they are there; null: cancelled. */
  async function fontsForPicture() {
    var there = null, asked = fontsForExport().then(function (embedded) { there = embedded; });
    await Promise.race([asked, sleep(300)]);
    if (there !== null) return there;
    var note = busyBox("PNG", true);
    note.text(T.fontsWait);
    await note.unlessStopped(asked);
    while (!note.cancelled.v && inUse()) await note.unlessStopped(sleep(200));
    note.done();
    return note.cancelled.v ? null : there;
  }

  var waiting = false; // a picture waits for the fonts, the page in use
  var exporting = false; // "settling": the last edits are still being built; "drawing": the film is held by the export
  /** Runs an export: the page is out of reach but for its Cancel, and the film is put back where it was. label: none for a single
   *  picture, which has no progress to show. work(busy, at: the frame that was on show). */
  async function runExport(label, work) {
    if (exporting || waiting) return;
    pause();
    var moment = cur, embedded = null;
    if (!label) {
      waiting = true;
      try { embedded = await fontsForPicture(); } finally { waiting = false; }
      if (embedded === null) return;
    }
    exporting = "settling"; pause(); endEdits();
    var opener = document.activeElement, covered = Array.from(document.body.children).filter(function (el) { return !el.inert; }), keep = null;
    var busy = label && busyBox(label);
    covered.forEach(function (el) { el.inert = true; });
    try {
      if (busy) {
        busy.text(T.fontsWait);
        embedded = await busy.unlessStopped(fontsForExport());
        if (busy.cancelled.v) { kit.toast(T.cancelled); return; }
      }
      if (!embedded) kit.toast(T.fontsOff);
      await settled();
      exporting = "drawing"; keep = cur;
      await work(busy, Math.min(moment, total));
    } catch (e) { console.error(e); kit.toast(String(e && e.message || e), 0, "error"); }
    finally {
      if (busy) busy.done();
      covered.forEach(function (el) { el.inert = false; });
      exporting = false;
      if (keep != null) renderAt(keep);
      ui(); settle();
      if (opener && opener.isConnected && opener !== document.body) opener.focus({ preventScroll: true });
    }
  }
  /** What an export takes of the film, in seconds. marked: the marked stretch only. */
  function stretch(marked) { return marked && range ? { from: range[0], seconds: range[1] - range[0] } : { from: 0, seconds: total }; }

  // MP4 settings the Export dialog offers, each one changing the file: the short side in pixels (0: the
  // film's own size), frames per second, and bits per pixel per frame for the quality.
  var QUALITY = { high: 0.12, medium: 0.06, low: 0.03 };
  function mp4Opts(o) {
    o = o || {};
    var k = o.res > 0 ? o.res / Math.min(W, H) : 1, even = function (x) { return Math.max(2, Math.round(x / 2) * 2); };
    var fps = o.fps > 0 && o.fps <= 60 ? Math.round(o.fps) : FPS, w = o.res > 0 ? even(W * k) : W - (W % 2), hh = o.res > 0 ? even(H * k) : H - (H % 2);
    var bpp = QUALITY[o.q] || QUALITY.high;
    return { w: w, h: hh, fps: fps, bitrate: Math.round(Math.min(16e6, w * hh * fps * bpp)) };
  }
  var CODECS = ["avc1.640033", "avc1.64002a", "avc1.640028", "avc1.4d0033", "avc1.4d002a", "avc1.42e033", "avc1.42e02a"];
  var hostMp4 = false; // Hermes' window encodes for this page
  /** ENC.encoder in Hermes' window: the frame of a page in Hermes Desktop is no secure context, so it has no encoders. */
  async function hostEncoder(settings) {
    var opened = await window.hermes.mp4("start", settings);
    function ask(step, planes) { return window.hermes.mp4(step, { job: opened.job, planes: planes }); }
    return !opened.ok ? null : {
      hasSound: opened.sound,
      picture: function (planes) { return ask("picture", planes); },
      sound: function (planes) { return ask("sound", planes); },
      finish: function () { return ask("finish"); },
      close: function () { ask("cancel").catch(function () {}); }
    };
  }

  /** o: {res, fps, q, marked} from the Export dialog; none: the whole film in its own size and fps at high quality. */
  async function exportMp4(o) {
    if (!canMp4()) { kit.toast(T.noCodec, 0, "error"); return; }
    if (exporting) return;
    var mo = mp4Opts(o), FPS = mo.fps, w = mo.w, hh = mo.h; // this export's frame rate, not the film's
    // Asked for at once: Hermes' window takes an export only right after a press.
    var opening = (window.VideoEncoder ? ENC.encoder : hostEncoder)({ width: w, height: hh, fps: FPS, bitrate: mo.bitrate, codecs: CODECS });
    opening.catch(function () {}); // the export says it
    await runExport("MP4 · " + w + "×" + hh + " · " + FPS + " fps", async function (bx) {
      var enc = await opening;
      if (!enc) { kit.toast(T.noCodec, 0, "error"); return; }
      var span = stretch(o && o.marked), n = Math.max(1, Math.round(span.seconds * FPS)), TS = 90000, delta = Math.round(TS / FPS);
      var video = [], sound = [], avcC = null, asc = null, muted = false, rate = 48000;
      function keep(made) {
        made.video.forEach(function (s) { video.push(s); }); made.sound.forEach(function (s) { sound.push(s); });
        muted = made.muted;
        avcC = made.avcC || avcC; asc = made.asc || asc;
      }
      var canvas = canvasOf(w, hh), g = canvas.getContext("2d", { willReadFrequently: true });
      for (var i = 0; i < n && !bx.cancelled.v; i++) {
        await drawFrame(span.from + i / FPS, canvas);
        keep(await enc.picture(ENC.yuv(g.getImageData(0, 0, w, hh).data, w, hh)));
        bx.set(i + 1, n);
      }
      var scored = !!score && score.events.length > 0;
      if (scored && enc.hasSound && !bx.cancelled.v) {
        bx.text("AAC…");
        var buf = await bx.unlessStopped(SND.render(score, n / FPS, rate, span.from));
      }
      if (buf) {
        var L0 = buf.getChannelData(0), R0 = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L0, step = 4800;
        for (var off = 0; off < buf.length && !bx.cancelled.v; off += step) {
          var m = Math.min(step, buf.length - off), planes = new Float32Array(m * 2);
          planes.set(L0.subarray(off, off + m), 0); planes.set(R0.subarray(off, off + m), m);
          keep(await enc.sound(planes));
        }
      }
      var rest = bx.cancelled.v ? null : await bx.unlessStopped(enc.finish());
      if (bx.cancelled.v) { kit.toast(T.cancelled); return; }
      keep(rest);
      if (!avcC) throw new Error("the encoder gave no avcC");
      // Decode order is output order; a reordered stream gets composition offsets.
      var tracks = [{ kind: "video", width: w, height: hh, timescale: TS, avcC: avcC, samples: video.map(function (s, k) {
        var pts = Math.round(s.pts * TS / 1e6), dts = k * delta;
        return { data: s.data, dur: delta, key: s.key, cts: pts - dts };
      }) }];
      var heard = scored && !muted && sound.length > 0;
      if (heard) tracks.push({ kind: "audio", rate: rate, channels: 2, bitrate: 160000, asc: asc || ENC.asc(rate, 2), samples: sound.map(function (s) { return { data: s.data, dur: 1024 }; }) });
      kit.download(nameBase() + ".mp4", new Blob([ENC.mp4(tracks)], { type: "video/mp4" }), "video/mp4");
      kit.toast(scored && !heard ? T.noAudio : T.done);
    });
    opening.then(function (enc) { if (enc) enc.close(); }, function () {});
  }

  async function exportGif(o) {
    await runExport("GIF", async function (bx) {
      var span = stretch(o && o.marked), gw = Math.min(640, W), gh = Math.round(H * gw / W), delay = 7, n = Math.max(1, Math.round(span.seconds * 100 / delay));
      var canvas = document.createElement("canvas"); canvas.width = gw; canvas.height = gh;
      var g = canvas.getContext("2d", { willReadFrequently: true }), gif = ENC.Gif(gw, gh), samples = [];
      for (var k = 0; k < 5; k++) { await drawFrame(span.from + span.seconds * k / 4 * 0.999, canvas); samples.push(g.getImageData(0, 0, gw, gh).data); }
      gif.setPalette(samples);
      for (var i = 0; i < n; i++) {
        if (bx.cancelled.v) break;
        await drawFrame(span.from + i * delay / 100, canvas);
        gif.addFrame(g.getImageData(0, 0, gw, gh).data, delay);
        bx.set(i + 1, n);
        if (i % 4 === 3) await sleep(0);
      }
      if (bx.cancelled.v) { kit.toast(T.cancelled); return; }
      kit.download(nameBase() + ".gif", new Blob([gif.finish()], { type: "image/gif" }), "image/gif");
      kit.toast(T.done, 0, "success");
    });
  }

  async function exportPng() {
    await runExport(null, async function (busy, at) {
      kit.download(nameBase() + "-" + fmtShort(at).replace(":", "m") + "s.png", await framePng(at), "image/png");
    });
  }
  async function framePng(at) {
    var canvas = canvasOf(W, H);
    await drawFrame(at, canvas, true);
    return new Promise(function (done) { canvas.toBlob(done, "image/png"); });
  }
  var canCopyFrame = !!(navigator.clipboard && navigator.clipboard.write && window.ClipboardItem);
  function copyFrame() {
    return runExport(null, async function (busy, at) {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": await framePng(at) })]);
      kit.toast(T.copied, 0, "success");
    });
  }

  // The Export dialog: a format, and for MP4 the resolution, frame rate and quality the
  // encoder is really given. GIF and PNG have fixed settings, so they show a line saying what they make.
  function canMp4() { return !!window.VideoEncoder || hostMp4; }
  var expOpts = null, dialog = null, dialogOpener = null;
  // Closed (Esc, the backdrop, Cancel, done), the focus goes back to what opened it, or to "…"
  function closeDialog() {
    if (!dialog) return;
    dialog.remove(); dialog = null; document.removeEventListener("keydown", dialogKey, true);
    var back = dialogOpener && dialogOpener.isConnected && dialogOpener.offsetParent ? dialogOpener : playMoreBtn;
    dialogOpener = null;
    if (back) back.focus({ preventScroll: true });
  }
  function dialogKey(e) {
    if (!dialog) return;
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeDialog(); }
    kit.tabInside(dialog, e);
  }
  function exportDialog(format) {
    if (exporting || !total) return;
    if (dialog) { closeDialog(); if (!format) return; }
    pause(); endEdits(); card.closePop(false);
    dialogOpener = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
    // First open: the film's own frame rate, and its own size where it is 720p or 1080p already.
    if (!expOpts) expOpts = { fmt: canMp4() ? "mp4" : "gif", res: Math.min(W, H) >= 1080 ? 1080 : 720, fps: FPS, q: "high", marked: false };
    if (format) expOpts.fmt = format;
    dialog = h("div", { "class": "mo-modal" });
    var dlg = h("div", { "class": "mo-dialog", role: "dialog", "aria-modal": "true", "aria-label": T.exp });
    dialog.appendChild(dlg);
    dialog.addEventListener("mousedown", function (e) { if (e.target === dialog) closeDialog(); });
    document.addEventListener("keydown", dialogKey, true);
    function choice(label, key, opts) {
      var seg = h("div", { "class": "mo-choice", role: "radiogroup", "aria-label": label });
      opts.forEach(function (op) {
        var on = expOpts[key] === op[0];
        var b = h("button", { "class": "kit-btn" + (on ? " is-on" : ""), type: "button", role: "radio", "aria-checked": String(on), text: op[1],
          onclick: function () { expOpts[key] = op[0]; kit.keepFocus(dlg, draw); } });
        seg.appendChild(b);
      });
      return h("div", { "class": "mo-drow" }, [h("span", { text: label }), seg]);
    }
    function mb(bytes) { return kit.num(bytes / 1e6, 1) + " MB"; }
    function draw() {
      dlg.textContent = "";
      dlg.appendChild(h("div", { "class": "mo-dhead" }, [h("b", { text: T.exp }), kit.button("", "close", closeDialog, T.close)]));
      dlg.appendChild(choice(T.format, "fmt", [["mp4", T.mp4Opt], ["gif", "GIF"], ["png", T.pngOpt]]));
      var est = T.noCodec, span = stretch(expOpts.marked), missing = expOpts.fmt === "mp4" && !canMp4();
      if (!missing && range && expOpts.fmt !== "png") dlg.appendChild(choice(T.part, "marked", [[false, T.whole], [true, T.marked + " (" + fmtShort(range[0]) + "–" + fmtShort(range[1]) + ")"]]));
      if (expOpts.fmt === "mp4" && !missing) {
        var rates = [60, 30, 15].concat([FPS]).filter(function (x, i, a) { return a.indexOf(x) === i; }).sort(function (a, b) { return b - a; });
        dlg.appendChild(choice(T.resolution, "res", [[720, "720p"], [1080, "1080p"]]));
        dlg.appendChild(choice(T.frameRate, "fps", rates.map(function (r) { return [r, r + " fps"]; })));
        dlg.appendChild(choice(T.quality, "q", [["high", T.high], ["medium", T.medium], ["low", T.low]]));
        var mo = mp4Opts(expOpts), nf = Math.max(1, Math.round(span.seconds * mo.fps));
        est = mo.w + "×" + mo.h + " · " + nf + " " + T.frames + " · " + T.approx + " " + mb((mo.bitrate + (score && score.events.length ? 160000 : 0)) * span.seconds / 8);
      } else if (expOpts.fmt === "gif") {
        var gw = Math.min(640, W);
        est = T.gifNote + " · " + gw + "×" + Math.round(H * gw / W) + " · " + Math.max(1, Math.round(span.seconds * 100 / 7)) + " " + T.frames;
      } else if (expOpts.fmt === "png") est = T.pngNote + " · " + W + "×" + H + " · " + fmtShort(cur);
      dlg.appendChild(h("div", { "class": "mo-muted mo-est", role: "status", text: est }));
      var go = h("button", { "class": "kit-btn mo-primary", type: "button", text: T.exp, disabled: missing, onclick: function () {
        var f = expOpts.fmt, o = { res: expOpts.res, fps: expOpts.fps, q: expOpts.q, marked: expOpts.marked };
        closeDialog();
        if (f === "mp4") exportMp4(o); else if (f === "gif") exportGif(o); else exportPng();
      } });
      dlg.appendChild(h("div", { "class": "mo-dfoot" }, [h("button", { "class": "kit-btn", type: "button", text: T.cancel, onclick: closeDialog }), go]));
    }
    document.body.appendChild(dialog);
    draw();
    (dlg.querySelector(".mo-primary:not(:disabled)") || dlg.querySelector("[aria-checked=true]")).focus();
  }
  /** Read as text: each scene's name, start and the words it puts on screen (a scripted film: the stage's words). */
  function textDialog(opener) {
    if (dialog) closeDialog();
    pause(); endEdits(); card.closePop(false);
    dialogOpener = opener;
    dialog = h("div", { "class": "mo-modal" });
    var dlg = h("div", { "class": "mo-dialog mo-read", role: "dialog", "aria-modal": "true", "aria-label": T.readText });
    dialog.appendChild(dlg);
    dialog.addEventListener("mousedown", function (e) { if (e.target === dialog) closeDialog(); });
    document.addEventListener("keydown", dialogKey, true);
    var closeBtn = kit.button("", "close", closeDialog, T.close);
    dlg.appendChild(h("div", { "class": "mo-dhead" }, [h("b", { text: T.readText }), closeBtn]));
    textParts().forEach(function (p, i) {
      var sec = h("section", { "class": "mo-read-scene" }, [h("b", { text: (i + 1) + ". " + p.name }), h("span", { "class": "mo-muted", text: " · " + fmtShort(p.pstart) })]);
      if (p.desc) sec.appendChild(h("div", { "class": "mo-muted", text: p.desc }));
      sec.appendChild(p.words.length ? h("ul", {}, p.words.map(function (w) { return h("li", { text: w }); })) : h("div", { "class": "mo-muted", text: T.noWords }));
      dlg.appendChild(sec);
    });
    dlg.appendChild(h("div", { "class": "mo-dfoot" }, [
      h("button", { "class": "kit-btn", type: "button", text: T.copy, onclick: copyText }),
      h("button", { "class": "kit-btn", type: "button", text: T.saveTxt, onclick: saveText })]));
    document.body.appendChild(dialog);
    closeBtn.focus();
  }
  /** Each scene's name, start, description and the words it puts on screen (a scripted film: the stage's words). */
  function textParts() {
    function wordsOf(nodes) {
      var seen = {};
      return nodes.map(lineText).filter(function (k) { if (!k || seen[k]) return false; seen[k] = 1; return true; });
    }
    function added(from, to) { return items.all().filter(function (item) { return item.text.trim() && !item.lost && item.from >= from && item.from < to; }).map(function (item) { return norm(item.text); }); }
    if (custom) return [{ name: TITLE, pstart: 0, words: wordsOf(LINES.of(stage)).concat(added(0, Infinity)) }];
    var at = cur, parts = timeline.map(function (clip) {
      var lines = LINES.of(clip.el);
      if (clip.to - clip.from < clip.dur - 0.005) lines = shownIn(clip, lines); // the words of the part that plays
      return { name: clip.name, pstart: clip.pstart, desc: clip.desc, words: wordsOf(lines).concat(added(clip.pstart, clip.pstart + clip.pdur)) };
    });
    renderAt(at);
    return parts;
  }
  /** The lines of a clip seen at one of a few moments of the part that plays. */
  function shownIn(clip, lines) {
    var seen = [];
    for (var i = 1; i <= 8; i++) {
      renderAt(clip.pstart + clip.pdur * i / 8 - 0.01);
      lines.forEach(function (line) { if (LINES.shows(line, frame) && seen.indexOf(line) < 0) seen.push(line); });
    }
    return lines.filter(function (line) { return seen.indexOf(line) >= 0; });
  }
  /** The film as plain text, as Read as text shows it. */
  function filmText() {
    return TITLE + "\n\n" + textParts().map(function (p, i) {
      return (i + 1) + ". " + p.name + " · " + fmtShort(p.pstart) + "\n" + (p.desc ? p.desc + "\n" : "") +
        (p.words.length ? p.words.map(function (w) { return "- " + w; }).join("\n") : T.noWords);
    }).join("\n\n") + "\n";
  }
  function saveText() { kit.download(nameBase() + ".txt", filmText(), "text/plain"); }
  function copyText() {
    kit.copy(filmText()).then(function () { kit.toast(T.copied, 0, "success"); }, function () { kit.toast(T.copyFailed, 0, "error"); });
  }

  // ------------------------------------------------------------------ layout
  /** The picture in the middle of the room it has, as large as fits. */
  function fit() {
    var pad = presenting || C.thumb ? 0 : narrow() ? 8 : 16, vw = view.clientWidth, vh = view.clientHeight;
    var k = Math.min((vw - pad * 2) / W, (vh - pad * 2) / H);
    if (!(k > 0)) return;
    frame.style.setProperty("--mo-k", String(k));
    frame.style.transform = "scale(" + k + ")";
    frame.style.left = (vw - W * k) / 2 + "px";
    frame.style.top = (vh - H * k) / 2 + "px";
    editor.draw(); stagePins();
  }
  kit.onResize(view, fit);

  // ------------------------------------------------------------------ start
  kit.exports(exportList).then(function (hosted) { exportHosted = hosted; });
  if (!C.thumb) declareChrome();
  if (window.hermes && window.hermes.on) {
    // An earlier version opened from Versions: looked at, not edited; the host's bar over it has Back and Restore.
    window.hermes.on("versions", function (d) {
      if (!editable || !d || typeof d.shown !== "number" || typeof d.latest !== "number" || d.shown === d.latest) return;
      endEdits(); card.closePop(false); editor.selectThing(null);
      editable = false; propsOn = false;
      declareChrome(); drawChrome(); refreshSegs(); ui();
    });
    window.hermes.on("view-command", function (d) {
      if (exporting || dialog) return;
      var asked = viewItems().filter(function (x) { return d && x.id === d.id; })[0];
      if (asked) asked.onClick();
    });
    window.hermes.on("present-exit", function () { if (presenting) present(false); });
  }
  muteIcon();

  var FONT_WAIT_MS = 300; // web fonts slower than this come into a film already on show (buildWithFonts)
  building = boot().then(function () {
    building = null;
    if (bootErr && !timeline.length && !custom) {
      view.appendChild(h("div", { "class": "kit-empty", text: bootErr, style: "position:absolute;inset:0;min-height:0" }));
    }
    renderAt(onceBuilt.at || 0); // first: the scenes away are hidden before anything is measured
    refreshSegs();
    drawChrome(); // the picture's place, and all that shows the time
    picturesFrom = realNow() + OPENING_REST_MS;
    kit.ready(FONT_WAIT_MS);
    buildWithFonts();
    showKept();
    carryOver();
    firstPreview();
    settle();
  }).catch(function (e) { building = null; console.error(e); kit.ready(); });

  /** A newer version of the film takes this page's place: where it was and what was open go along. */
  function carryOver() {
    if (C.thumb || !window.hermes || !window.hermes.hot) return;
    window.hermes.hot.snapshot(function () {
      var at = placeAt(cur);
      return { at: "@t=" + at.t + (at.scene ? " @scene=" + at.scene : ""), playing: playing, loop: loop, speed: speed, picked: editor.remember(), card: propsOn, tab: props.tab(), board: boardOn, timecode: timecode, safe: safeOn, zoom: zoom };
    });
    window.hermes.hot.ready(function (was) {
      if (!was) return;
      var at = anchorTimes(was.at);
      if (at) seek(at[0]);
      loop = !!was.loop;
      if (was.speed > 0) setSpeed(was.speed);
      if (editable && was.picked) editor.recall(was.picked);
      var left = was.picked && items.get(was.picked.item);
      if (left && left.lost) kit.toast(T.itemOut.replace("{n}", function () { return nameOfItem(left); }));
      if (was.tab) props.show(was.tab);
      if (editable) setProps(!!was.card);
      timecode = !!was.timecode; safeOn = !!was.safe; safeEl.hidden = !safeOn;
      if (was.zoom > 1) setZoom(was.zoom);
      if (was.board) setBoard(true);
      sayViewCommands();
      drawChrome(); drawProps();
      if (was.playing) play();
    });
  }

  // The gallery's card: the film's first frame as a picture, drawn once per version (hermes.preview: no
  // version, not an edit), so the card shows it instead of running the film. A film keeps its own colours, so
  // one picture serves every theme. Only where the host takes it, none is kept yet and nothing plays.
  function firstPreview() {
    if (C.thumb || C.preview || !window.hermes || typeof window.hermes.preview !== "function") return;
    setTimeout(async function () {
      await fontsBuilt;
      // It is drawn on this very stage, so only while the film stands at its first frame, and dropped once it moves.
      function away() { return cur !== 0 || playing || exporting || building || buildDue || editor.typing(); }
      if (away() || saves.pending() || !timeline.length && !custom) return;
      var version = C.version;
      try {
        var f = await inlineFonts();
        exportFontCss = f.css;
        for (var w of [640, 480, 320]) {
          if (away()) return;
          var canvas = document.createElement("canvas");
          canvas.width = w; canvas.height = Math.round(w * H / W);
          await drawFrame(0, canvas, true);
          if (away()) return;
          var url = canvas.toDataURL("image/png");
          if (url.length * 0.75 <= 400 * 1024) { window.hermes.preview(url, version).catch(function () {}); break; }
        }
      } catch (e) { /* no picture: the card keeps drawing the film */ }
    }, 2000);
  }

  // For checks and tests: the player's own handle.
  window.__motion = {
    renderAt: function (t) { renderAt(t); ui(); return cur; }, seek: seek, play: play, pause: pause,
    get t() { return cur; }, get total() { return total; }, get timeline() { return timeline; }, get score() { return score; },
    get playing() { return playing; }, get range() { return range; }, set range(r) { range = r; ui(); },
    fonts: function () { return FONTS; }, exportMp4: exportMp4, exportGif: exportGif, exportPng: exportPng, snapshot: snapshot,
    drawFrame: drawFrame, host: function (name, d) { if (HOST[name]) HOST[name](d); }, records: function () { return REC; }, saveRecords: saveRecords,
    reload: function () { buildDue = true; return rebuild(); }, comment: commentHere, text: filmText, stageCopy: stageCopy
  };
})();
