/* hermes-artifacts Design System runtime: a brand's browsable reference that agents read and build on.
 *
 * Content (the artifact's files, at its root):
 *   design-system.json   the index {v, title, namespace, libraries, groups, assetGroups, lastChange}
 *   tokens.json          the tokens (grammar: _kit/ds.js), compiled into tokens.css here
 *   README.md, *.md      the brand book and further sections
 *   components/<Comp>/README.md + preview.html (line 1: <!-- @dsCard group= height= width= subtitle= -->)
 *   components/Cover/preview.html  the cover; components/bundle.js, bundle.css, index.d.ts, lib/*.js
 *   fonts/*, assets/<Group>/*
 *
 * A left nav: Overview (cover + brand book), the sections, Colors (per theme), Typography, Spacing, Radius,
 * Shadows and further families, Components (live previews), Assets, Files. People edit token values and
 * usage, add and remove tokens, edit the markdown and upload images; each save is a new version.
 */
(function () {
  "use strict";
  window.__hermesDefer = true; // the host's "ready" comes from kit.ready(), after the first real render
  // The UI's words in the app's language (hu over en, key by key); messages to Hermes are always English.
  function pickLang(t, l) { var o = {}, k; for (k in t.en) o[k] = t.en[k]; for (k in t[l] || {}) o[k] = t[l][k]; return o; }
  var kit = window.kit, h = kit.h, C = kit.content, dsKit = window.dsKit, md = window.md;
  kit.toastsAtTop(); // every note of this page, Undo or not, at its top right by its toolbar
  var L = /^hu\b/i.test(kit.content.lang || navigator.language || "") ? "hu" : "en";
  var T = pickLang({
    en: { noHost: "Not connected to Hermes: changes won't be saved.", overview: "Overview", colors: "Colors", type: "Typography", components: "Components", assets: "Assets", files: "Files",
      theme: "Theme", exp: "Export", css: "tokens.css", json: "tokens.json",
      zip: "All files (.zip)", noLib: "The export library didn't load (open the system in Hermes Desktop)",
      edit: "Edit", save: "Save", cancel: "Cancel", del: "Delete", saving: "Saving…", saved: "Saved",
      notSaved: "Not saved", retrying: "Not saved yet: your edit stays here and is sent again", tooMuch: "Not saved yet. Too much to keep if you leave now: stay until it is saved", refused: "Not saved: your edit was not taken", copyWords: "Copy my text", noSave: "Can't save here",
      problems: function (n) { return n === 1 ? "1 value dropped" : n + " values dropped"; }, problemsWhy: "What dropped and why",
      noReadme: "No README.md yet: every reader starts there.", writeReadme: "Write the README", value: "Value",
      name: "Name", sample: "The quick brown fox jumps over the lazy dog", fonts: "Font files", families: "Families",
      notListed: "not in tokens.json type.fonts: no @font-face", missingFont: "listed, but the file is missing",
      noPreview: "No preview.html", previewFailed: "The preview failed: ",
      reactMissing: "The index lists React, but components/lib/ doesn't carry it: previews that need it stay static here (no network).",
      upload: "Upload image", tooBig: "Images up to 8 MB (png, jpeg, gif, webp) or an SVG up to 2 MB",
      badName: "Names: letters, digits, _ . - (no spaces, no /), up to 64",
      search: "Search", noMatch: "Nothing matches.", wouldDrop: "That value would drop: ", download: "Download", empty: "Nothing here yet.", other: "Other",
      ci: "A pipeline republishes this system: edits here may be overwritten.", readOnly: "Editing is off for this system.",
      noTokens: "tokens.json is missing or not valid JSON.",
      uploaded: "Uploaded", fam: { spacing: "Spacing", radius: "Corner radius", shadow: "Shadows" } },
    hu: { noHost: "Nincs kapcsolat a Hermesszel: a módosítások nem mentődnek.", overview: "Áttekintés", colors: "Színek", type: "Tipográfia", components: "Komponensek", assets: "Eszközök", files: "Fájlok",
      theme: "Téma", exp: "Exportálás", css: "tokens.css", json: "tokens.json",
      zip: "Minden fájl (.zip)", noLib: "Az export könyvtár nem töltődött be (nyisd meg a Hermes Desktopban)",
      edit: "Szerkesztés", save: "Mentés", cancel: "Mégse", del: "Törlés", saving: "Mentés…", saved: "Elmentve",
      notSaved: "Nincs mentve", retrying: "Még nincs mentve: a módosításod itt marad, és újra elküldjük", tooMuch: "Még nincs mentve. Túl sok ahhoz, hogy kilépés után megmaradjon: várd meg itt a mentést", refused: "Nincs mentve: a módosításodat nem fogadtuk el", copyWords: "Szövegem másolása", noSave: "Itt nem lehet menteni",
      problems: function (n) { return n + " érték kimaradt"; }, problemsWhy: "Mi maradt ki és miért",
      noReadme: "Még nincs README.md: minden olvasó ott kezdi.", writeReadme: "README írása", value: "Érték",
      name: "Név", sample: "Árvíztűrő tükörfúrógép, gyors barna róka", fonts: "Betűfájlok", families: "Családok",
      notListed: "nincs a tokens.json type.fonts listájában: nincs @font-face", missingFont: "listázva, de a fájl hiányzik",
      noPreview: "Nincs preview.html", previewFailed: "Az előnézet hibát dobott: ",
      reactMissing: "Az index Reactot listáz, de a components/lib/ nem tartalmazza: az ezt igénylő előnézetek itt statikusak (nincs hálózat).",
      upload: "Kép feltöltése", tooBig: "Legfeljebb 8 MB-os kép (png, jpeg, gif, webp) vagy 2 MB-os SVG",
      badName: "Név: betű, szám, _ . - (szóköz és / nélkül), legfeljebb 64",
      search: "Keresés", noMatch: "Nincs találat.", wouldDrop: "Ez az érték kimaradna: ", download: "Letöltés", empty: "Itt még nincs semmi.", other: "Egyéb",
      ci: "Egy pipeline újraközli ezt a rendszert: az itteni szerkesztések felülíródhatnak.", readOnly: "Ennél a rendszernél a szerkesztés ki van kapcsolva.",
      noTokens: "A tokens.json hiányzik, vagy nem érvényes JSON.",
      uploaded: "Feltöltve", fam: { spacing: "Térközök", radius: "Saroklekerekítés", shadow: "Árnyékok" } }
  }, L);
  kit.degraded(T.noHost); // no host: said once; the page still shows what it has

  var bar = document.getElementById("ds-bar"), nav = document.getElementById("ds-nav"), main = document.getElementById("ds-main");
  var IMG = /\.(png|jpe?g|gif|webp|svg|avif|bmp|ico)$/i, VIDEO = /\.(mp4|webm|mov)$/i, FONT = /\.(woff2?|ttf|otf|ttc)$/i;

  // ------------------------------------------------------------------ the system as read
  var S = {}, oldVersion = false; // oldVersion: an earlier version is shown (Versions)
  function load() {
    S.memo = {}; // what is worked out once per state of the files (grounds, roles, the colours a note names)
    S.index = kit.json("design-system.json", {}) || {};
    var fonts = Object.keys(C.files).filter(function (p) { return /^fonts\//.test(p); }).join("\n"), text = kit.fileText("tokens.json");
    if (!S.compiled || S.tokensText !== text || S.fontList !== fonts) {
      S.tokensText = text; S.fontList = fonts;
      var raw = null;
      try { raw = text == null ? null : JSON.parse(text); } catch (e) { raw = null; }
      S.tokensBad = text != null && !raw;
      S.tokens = raw && typeof raw === "object" ? raw : {};
      S.fontUrls = {};
      if (fonts) fonts.split("\n").forEach(function (p) { S.fontUrls[p] = kit.fileUrl(p); });
      S.compiled = dsKit.compile(S.tokens, { fonts: S.fontUrls });
      S.m = S.compiled.model;
      var fx = document.getElementById("ds-fontfaces") || document.head.appendChild(h("style", { id: "ds-fontfaces" })), faces = fontFaces();
      if (fx.textContent !== faces) fx.textContent = faces; // the same again would end the typing's undo (a node goes)
    }
    S.title = S.index.title || C.title || "Design system";
    S.bundle = kit.fileText("components/bundle.js") || "";
    S.header = null;
    var hm = /^\s*\/\*\s*@ds-bundle:\s*(\{[\s\S]*?\})\s*\*\//.exec(S.bundle);
    if (hm) { try { S.header = JSON.parse(hm[1]); } catch (e) { S.header = null; } }
    S.components = components();
    S.sections = sections();
    S.editable = !C.thumb && !!(window.hermes && window.hermes.save) && !S.index.editing && !oldVersion;
  }

  function fontFaces() {
    return S.m.type.fonts.filter(function (f) { return S.fontUrls[f.file]; }).map(function (f) {
      return "@font-face{font-family:\"" + f.family + "\";src:url(\"" + S.fontUrls[f.file] + "\");font-weight:" + f.weight + ";font-style:" + f.style + ";font-display:swap}";
    }).join("\n");
  }

  // The further sections the page can save (api.py's save paths): root <name>.md; a nested or .mdx one shows, unedited.
  var SAVABLE_MD = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}\.md$/;
  function sections() {
    return Object.keys(C.files).filter(function (p) {
      return /\.mdx?$/i.test(p) && p !== "README.md" && !/^(components|archived|assets|api)\//.test(p);
    }).sort().slice(0, 24).map(function (p) {
      var t = /^#\s+(.+)$/m.exec(kit.fileText(p) || "");
      return { id: "md:" + p, path: p, title: t ? t[1].trim() : p.replace(/^.*\//, "").replace(/\.mdx?$/i, "") };
    });
  }
  var marker = dsKit.marker;

  function components() {
    var names = [], seen = Object.create(null);
    function add(n) { if (n && !seen[n] && /^[A-Za-z_$][\w$]*$/.test(n)) { seen[n] = 1; names.push(n); } }
    (S.header && Array.isArray(S.header.components) ? S.header.components : []).forEach(function (c) { add(c && c.name); });
    var folders = {};
    Object.keys(C.files).forEach(function (p) {
      var m = /^components\/([A-Za-z_$][\w$]*)\/(preview\.html|README\.md)$/.exec(p);
      if (m && m[1] !== "lib" && m[1] !== "src") folders[m[1]] = 1;
    });
    S.coverIsComponent = !!(C.files["components/Cover/README.md"] || C.files["components/Cover/Cover.d.ts"] || seen.Cover);
    Object.keys(folders).sort().forEach(function (n) { if (n !== "Cover" || S.coverIsComponent) add(n); });
    return names.map(function (n) {
      var prev = C.files["components/" + n + "/preview.html"] != null ? "components/" + n + "/preview.html" : null;
      var mk = prev ? marker(kit.fileText(prev)) : {};
      var readme = kit.fileText("components/" + n + "/README.md");
      return { name: n, preview: prev, marker: mk, group: mk.group || "", readme: readme };
    });
  }

  // ------------------------------------------------------------------ state
  var state = { section: "overview", theme: null, sel: null, editing: null, chosenTheme: false, file: null, q: "" };
  load();
  state.theme = S.m.first;
  (function pickTheme() {
    var dark = document.documentElement.getAttribute("data-theme") === "dark" ||
      (!document.documentElement.getAttribute("data-theme") && window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches);
    var want = dark ? "dark" : "light";
    if (S.m.themes.some(function (t) { return t.id === want; })) state.theme = want;
  })();

  function sendView() {
    kit.view(function () {
      var nv = navItems().filter(function (x) { return x.id === state.section; })[0];
      var ctx = { section: state.section, sectionTitle: nv ? nv.title : state.section, theme: state.theme,
        problems: S.compiled.problems.length };
      if (state.sel && state.sel.kind === "token") ctx.selectedToken = { family: state.sel.family, name: state.sel.name };
      if (state.sel && state.sel.kind === "component") ctx.selectedComponent = state.sel.name;
      if (state.editing) ctx.editing = state.editing;
      return ctx;
    });
  }

  // ------------------------------------------------------------------ saving (each save is a new version)
  // Its words in a text node of their own: a node that goes ends the browser's undo of what is being typed.
  var statusText = document.createTextNode(""), statusEl = h("span", { "class": "ds-status", "aria-live": "polite" });
  statusEl.appendChild(statusText);
  function status(kind) {
    statusText.data = kind === "saving" ? T.saving : kind === "saved" ? T.saved : kind === "failed" ? T.notSaved : "";
    if (kind === "saved") setTimeout(function () { if (statusText.data === T.saved) statusText.data = ""; }, 2000);
  }
  function withChange(index, note) {
    var ix = JSON.parse(JSON.stringify(index || {}));
    ix.lastChange = { by: "user", at: new Date().toISOString().replace(/\.\d+Z$/, "Z"), via: "page", note: String(note || "").slice(0, 280) };
    return JSON.stringify(ix, null, 2) + "\n";
  }
  // Undo and redo: each edit's files as they were and as it wrote them, put back through the same save.
  var steps = { undo: [], redo: [] };
  /** A stored binary as the save takes it back: a data: URI typed by its extension (the stored type may differ). */
  function asSaved(p, v) {
    var ext = (/\.([a-z0-9]+)$/i.exec(p) || [])[1], m = typeof v === "string" && /^data:[^;,]*;base64,/.exec(v);
    if (!m || !ext || /\.svg$/i.test(p)) return v;
    ext = ext.toLowerCase();
    var type = FONT.test(p) ? "font/" + ext : "image/" + (ext === "jpg" ? "jpeg" : ext);
    return "data:" + type + ";base64," + v.slice(m[0].length);
  }
  function putFiles(files) { Object.keys(files).forEach(function (p) { if (files[p] == null) delete C.files[p]; else C.files[p] = files[p]; }); }
  /** Save files as one new version; `index`: the index to write (else the one read), its lastChange set either way.
   *  An edit (not an undo or redo) goes on the undo stack. The page has them at once (its caller renders); they are
   *  sent one save after another, each on the version the one before made. While no save gets through they stay, and are
   *  sent again, all in one: a later edit or an undo can mend what the server can't take. Only an edit the server
   *  answers with a no is taken back, unless a later one of the same file waits. -> a promise of true, or false then. */
  var waiting = []; // {files, before, step, done}, the oldest first
  var onItsWay = 0, tried = false; // how many of them are being sent; whether the first was sent before (`session` is its)
  var retryMs = 0, retryTimer = null; // set while saves fail
  var REFUSED = /^((Error invoking remote method '[^']*'|\w*Error): *)*(400|413|422):/; // as _kit/saves.js
  // Once a save met a newer version (put together with it, or kept beside it) that version loads when nothing is being
  // edited. Until then this page knows only the version `whole`: each save holds all its edits `since` that one.
  var whole = null, since = {}, session = null, nextSession = newSession();
  function newSession() { return "e" + Math.random().toString(36).slice(2, 12); }
  function send(files, sameSession, more) { // more: later edits wait that these files lack
    if (!whole && !sameSession) { session = nextSession; nextSession = newSession(); } // else each save is a version of its own
    var all = Object.assign({}, since, files), base = whole || C.version;
    return window.hermes.save(all, base, session, more || Object.keys(typedNow()).length > 0).then(function (r) {
      if (r && (r.merged || r.kept)) { whole = base; since = all; }
      return r;
    });
  }
  /** What the field in use, the popover open and the text being typed would save now. */
  function typedNow() {
    var field = document.activeElement;
    return wouldSave(function () { saveProse(); if (field && field.dsCommit) field.dsCommit(); if (popDone) popDone(); });
  }
  var trying = null; // set while it is only asked what an edit would save: it takes the files, nothing is saved or drawn
  function wouldSave(edit) {
    var found = {}, toast = kit.toast;
    trying = function (files) { Object.assign(found, files); };
    kit.toast = function () {}; // a value refused is told of when it is left
    try { edit(); } finally { trying = null; kit.toast = toast; }
    return found;
  }
  function saveFiles(files, note, index, replaying) {
    if (!S.editable) { kit.toast(T.noSave); return Promise.resolve(false); }
    if (C.files["design-system.json"] != null || index) files["design-system.json"] = withChange(index || S.index, note);
    if (trying) { trying(files); return Promise.resolve(true); }
    kit.undoToastGone();
    var before = {}, step = null;
    Object.keys(files).forEach(function (p) { before[p] = C.files[p] == null ? null : asSaved(p, C.files[p]); });
    if (!replaying) { step = { before: before, after: files, note: note }; steps.undo = steps.undo.concat(step).slice(-50); steps.redo = []; }
    putFiles(files);
    load();
    if (!retryMs) status("saving");
    var sent = new Promise(function (done) { waiting.push({ files: files, before: before, step: step, done: done }); });
    tellEditing();
    Promise.resolve().then(pump);
    return sent;
  }
  function filesOf(edits) { return Object.assign.apply(null, [{}].concat(edits.map(function (e) { return e.files; }))); }
  function pump() {
    if (onItsWay || retryTimer || !waiting.length) return;
    var edits = retryMs ? waiting.slice() : waiting.slice(0, 1), again = tried;
    onItsWay = edits.length; tried = true;
    send(filesOf(edits), again, waiting.length > edits.length).then(function (r) { answered(edits, r); }, noAnswer);
  }
  var saidTooMuch = false;
  function noAnswer(error) {
    if (REFUSED.test(error && error.message)) return answered(waiting.slice(0, onItsWay), null);
    onItsWay = 0;
    status("failed");
    var tooMuch = JSON.stringify(Object.assign({}, since, filesOf(waiting))).length > 490000; // more than the host holds for a page that is left (bridge.js UNSENT_MAX)
    if (tooMuch ? !saidTooMuch : !retryMs) kit.toast((tooMuch ? T.tooMuch : T.retrying) + (error && error.message ? " (" + error.message + ")" : ""), 0, "error"); // once, however often it fails
    saidTooMuch = tooMuch;
    retryMs = Math.min(30000, (retryMs || 750) * 2);
    retryTimer = setTimeout(function () { retryTimer = null; pump(); }, retryMs);
    tellEditing();
  }
  function answered(edits, r) {
    var taken = !!r && !!(r.ok || r.kept); // kept: the host says as which version
    if (!taken && edits.length > 1) { onItsWay = 0; retryMs = 0; return pump(); } // one by one: only the bad one goes
    waiting.splice(0, edits.length); onItsWay = 0; tried = false; retryMs = 0; saidTooMuch = false;
    function later(p) { return waiting.some(function (e) { return Object.prototype.hasOwnProperty.call(e.files, p); }); }
    if (!taken) {
      edits.slice().reverse().forEach(function (e) {
        Object.keys(e.before).forEach(function (p) { if (!later(p)) { var was = {}; was[p] = e.before[p]; putFiles(was); } });
        steps.undo = steps.undo.filter(function (step) { return step !== e.step; });
      });
      var files = filesOf(edits), words = Object.keys(files).filter(function (p) { return /\.md$/i.test(p) && files[p]; }).map(function (p) { return files[p]; }).join("\n\n");
      status("failed");
      kit.toast(T.refused, 0, "error", words ? { label: T.copyWords, run: function () { kit.copy(words); } } : null);
      load(); render();
    } else {
      if (r.ok) C.version = r.version;
      // What the server wrote for this save (tokens.css, manifest, api/ cards, README's generated part).
      if (r.generated && !whole) {
        Object.keys(C.files).forEach(function (p) { if (/^api\//.test(p) || p === "manifest.json") delete C.files[p]; });
        Object.keys(r.generated).forEach(function (p) { if (!later(p)) C.files[p] = r.generated[p]; });
      }
      load();
      drawFiles(); // the generated files' sizes, their count
      status(waiting.length ? "saving" : "saved");
    }
    tellEditing();
    edits.forEach(function (e) { e.done(taken); });
    pump();
  }
  function replay(files, note) {
    var f = Object.assign({}, files), ix = null;
    try { ix = f["design-system.json"] ? JSON.parse(f["design-system.json"]) : null; } catch (e) { ix = null; }
    delete f["design-system.json"];
    var sent = saveFiles(f, note, ix, true);
    render();
    return sent;
  }
  /** The last step taken back, or put again: from the one stack onto the other. */
  function takeStep(from, to) {
    saveProse(); // words typed a moment ago are a step of their own
    var e = steps[from].pop();
    if (!e) return;
    state.editing = null;
    steps[to].push(e);
    (from === "undo" ? replay(e.before, "undid: " + e.note) : replay(e.after, e.note)).then(function (ok) {
      if (!ok && steps[to].indexOf(e) >= 0) { steps[to].splice(steps[to].indexOf(e), 1); steps[from].push(e); }
    });
  }
  function undo() { takeStep("undo", "redo"); }
  function redo() { takeStep("redo", "undo"); }
  function lastStep() { return steps.undo[steps.undo.length - 1]; }
  function undoToast(text) {
    var made = lastStep();
    kit.undoToast(text, X.undo, function () { if (lastStep() === made) undo(); });
  }
  function findFocus() { searchIn.focus(); searchIn.select(); }
  // While something is being edited here, the host lets a newer version wait; "finish": the person went on elsewhere.
  var toldEditing = false, hostWaits = !C.thumb && !!(window.hermes && window.hermes.editing && window.hermes.on);
  function midEdit() {
    var at = document.activeElement;
    return waiting.length > 0 || !!dlg || !!pop || !!state.editing || Object.keys(unsavedProse).length > 0 ||
      !!at && at !== searchIn && at.matches("input, textarea, select, [contenteditable]");
  }
  function tellEditing() {
    if (hostWaits) setTimeout(function () { // after what the event itself changes (a focus that moves)
      var on = S.editable && midEdit();
      if (on === toldEditing) return;
      toldEditing = on;
      window.hermes.editing(on);
    }, 0);
  }
  if (hostWaits) {
    ["focusin", "focusout", "click", "keyup"].forEach(function (t) { window.addEventListener(t, tellEditing, true); });
    window.hermes.on("finish", function () { endEdits(); closeDialog(); tellEditing(); });
  }
  /** What is being typed (a field, a popover's, a text) is kept, as a press elsewhere keeps it. */
  function endEdits() {
    if (document.activeElement) document.activeElement.blur();
    closePop();
    saveProse();
  }
  var lastSent = null; // the newest of those waiting when the page began to go
  /** What the queue has not sent goes at once: this page gets no answer any more, nor its own next turn. */
  function leave() {
    endEdits();
    if (waiting.length <= onItsWay || waiting[waiting.length - 1] === lastSent) return;
    lastSent = waiting[waiting.length - 1];
    send(filesOf(waiting), tried);
  }
  window.addEventListener("beforeunload", function () { if (tried) leave(); else endEdits(); }); // a window loaded again passes nothing on after this; a queue that waits for nothing sends by itself
  window.addEventListener("pagehide", leave);
  if (hostWaits && window.hermes.unsent) window.hermes.unsent(function () {
    var files = Object.assign(filesOf(waiting), typedNow());
    return Object.keys(files).length ? [{ op: "save", args: { files: Object.assign({}, since, files), base_version: whole || C.version || null, edit: whole || tried ? session : nextSession } }] : null;
  });

  // ------------------------------------------------------------------ keys, and what the host's menus offer
  // Undo and redo are the page's own saves (a text field keeps its own undo); Find is the navigation's search. The
  // host's Edit menu sends the same (bridge.js "hermes-edit").
  document.addEventListener("keydown", function (e) {
    if (!(e.ctrlKey || e.metaKey) || C.thumb) return;
    var k = e.key.toLowerCase(), typing = e.target.closest && e.target.closest("input, textarea, select, [contenteditable]"), live = e.target.closest && e.target.closest(".ds-live");
    function run(fn) { e.preventDefault(); fn(); }
    if (e.altKey) { if (k === "m" && CAN_COMMENT) run(function () { if (live && proseSel()) commentOnWords(); else window.hermes.pick(true); }); return; }
    if (k === "f" && !e.shiftKey) return run(findFocus);
    if (k === "'" && askPill) return run(openAsk);
    if (!e.shiftKey && (k === "=" || k === "+")) return run(function () { zoomBy(1); });
    if (!e.shiftKey && k === "-") return run(function () { zoomBy(-1); });
    if (!e.shiftKey && k === "0") return run(function () { setZoom(1); });
    if (live && k === "k" && proseSel()) return run(function () { placeProseBar(); linkWords(proseBar.querySelector("[data-tool=link]")); });
    if (live && e.shiftKey && (e.code === "Digit8" || e.code === "Digit7")) return run(function () { document.execCommand(e.code === "Digit8" ? "insertUnorderedList" : "insertOrderedList"); });
    if (typing || !S.editable) return;
    if (k === "z" && !e.shiftKey) run(undo);
    else if (k === "z" && e.shiftKey || k === "y") run(redo);
  });
  window.addEventListener("hermes-edit", function (e) {
    var command = e.detail && e.detail.command;
    if (command === "find") { e.preventDefault(); findFocus(); }
    else if (command === "undo" && S.editable) { e.preventDefault(); undo(); }
    else if (command === "redo" && S.editable) { e.preventDefault(); redo(); }
  });
  function declareEditing() { // once X (the page's further words) is read
    if (C.thumb || !window.hermes || !window.hermes.chrome) return;
    var groups = [[X.gGeneral, [["Ctrl+Z", X.undo], ["Ctrl+Shift+Z / Ctrl+Y", X.redo], ["Ctrl+F", X.find], ["Ctrl+Alt+M", X.comment], ["Ctrl+'", X.askHermes],
      ["Shift+F10", X.tokenMenu], ["Ctrl+= / Ctrl+-", X.zoomIn + " / " + X.zoomOut], ["Ctrl+0", X.zoom100], ["Esc", X.close]]],
    [X.gText, [["Ctrl+B", X.bold], ["Ctrl+I", X.italic], ["Ctrl+K", X.link], ["Ctrl+Shift+8", X.list], ["Ctrl+Shift+7", X.numbers]]]];
    window.hermes.chrome({ edit: S.editable ? ["undo", "redo", "find"] : ["find"], shortcuts: groups.reduce(function (all, g) {
      return all.concat(g[1].map(function (k) { return { keys: k[0], label: k[1], group: g[0] }; }));
    }, []) }).catch(function () {});
  }
  // The page's own zoom, in the host's View menu
  var ZOOMS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2], zoom = 1;
  function setZoom(to) {
    zoom = to;
    page.style.zoom = zoom === 1 ? "" : String(zoom);
    layoutFrames(allFrames());
    sayZoom();
  }
  function zoomBy(by) { setZoom(ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, ZOOMS.indexOf(zoom) + by))]); }
  function sayZoom() {
    if (C.thumb || !window.hermes || !window.hermes.chrome) return;
    window.hermes.chrome({ view: [{ id: "zoomOut", label: X.zoomOut, keys: "Ctrl+-", disabled: zoom === ZOOMS[0] },
      { id: "zoomIn", label: X.zoomIn, keys: "Ctrl+=", disabled: zoom === ZOOMS[ZOOMS.length - 1] }, { id: "zoom100", label: X.zoom100, keys: "Ctrl+0", on: zoom === 1 }] }).catch(function () {});
  }
  if (!C.thumb && window.hermes && window.hermes.on) window.hermes.on("view-command", function (d) {
    if (d && d.id === "zoom100") setZoom(1); else if (d && (d.id === "zoomIn" || d.id === "zoomOut")) zoomBy(d.id === "zoomIn" ? 1 : -1);
  });
  function tokensText(t) { return JSON.stringify(t, null, 2) + "\n"; }

  // ------------------------------------------------------------------ the theme the page previews in
  function setTheme(id) {
    state.theme = id;
    syncFrames();
    main.querySelectorAll(".ds-theme-btn > span:first-child").forEach(function (s) { s.textContent = themeName(id); });
    sendView();
  }
  if (kit.hostTheme) kit.hostTheme(function (ht) {
    if (state.chosenTheme || !ht) return;
    var want = ht.mode === "dark" ? "dark" : "light";
    if (want !== state.theme && S.m.themes.some(function (t) { return t.id === want; })) setTheme(want);
  });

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
  function tokensCss() {
    return "/* " + S.title.replace(/\*/g, "") + " — generated from tokens.json */\n" + dsKit.compile(S.tokens).css;
  }
  function bytesOf(path) {
    var v = C.files[path];
    if (typeof v === "string" && v.slice(0, 5) === "data:") {
      var b64 = v.slice(v.indexOf(",") + 1), bin = atob(b64), out = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }
    return new TextEncoder().encode(String(v == null ? "" : v));
  }
  function mimeOf(path) {
    var v = C.files[path];
    if (typeof v === "string" && v.slice(0, 5) === "data:") return v.slice(5, v.indexOf(";")) || "application/octet-stream";
    return /\.svg$/i.test(path) ? "image/svg+xml" : /\.json$/i.test(path) ? "application/json" : /\.css$/i.test(path) ? "text/css" :
      /\.js$/i.test(path) ? "text/javascript" : /\.html?$/i.test(path) ? "text/html" : /\.md$/i.test(path) ? "text/markdown" : "text/plain";
  }
  function exportZip() {
    lib("fflate.umd.js", "fflate").then(function (fflate) {
      var all = {};
      Object.keys(C.files).forEach(function (p) { all[p] = bytesOf(p); });
      if (!all["tokens.css"]) all["tokens.css"] = new TextEncoder().encode(tokensCss());
      var zip = fflate.zipSync(all, { level: 6 });
      kit.download(kit.slug(S.title) + ".zip", new Blob([zip], { type: "application/zip" }), "application/zip");
    }).catch(function (e) { kit.toast(String(e && e.message || e), 0, "error"); });
  }
  var exportList = [
    { id: "zip", label: T.zip, run: exportZip },
    { id: "tokens-css", label: T.css, run: function () { kit.download("tokens.css", tokensCss(), "text/css"); } },
    { id: "tokens-json", label: T.json, run: function () { kit.download("tokens.json", kit.fileText("tokens.json") || tokensText(S.tokens), "application/json"); } }];
  var expBtn = kit.labelled(kit.button(T.exp, "download", function () {
    kit.menu(expBtn, exportList.map(function (x) { return { label: x.label, onClick: x.run }; }));
  }), T.exp);
  // A narrow page's section list: one button at the top row's left, named after the open section; the list opens under it.
  var NARROW = matchMedia("(max-width: 760px)"), sectionName = h("span");
  var sectionsBtn = h("button", { type: "button", "class": "kit-btn ds-sections", "aria-expanded": "false", "aria-controls": "ds-nav", onclick: function () { showSections(!nav.classList.contains("is-open")); } }, [sectionName]);
  sectionsBtn.insertAdjacentHTML("beforeend", kit.icon("caretDown"));
  function showSections(open) {
    nav.classList.toggle("is-open", open); sectionsBtn.setAttribute("aria-expanded", String(open));
    if (open) (nav.querySelector(".ds-nav-i.on") || searchIn).focus();
  }
  // a scroll of the focus would stop the one to the section
  nav.addEventListener("click", function (e) { if (nav.classList.contains("is-open") && e.target.closest("button")) { showSections(false); sectionsBtn.focus({ preventScroll: true }); } });
  document.addEventListener("pointerdown", function (e) { if (nav.classList.contains("is-open") && !nav.contains(e.target) && !sectionsBtn.contains(e.target)) showSections(false); }, true);
  window.addEventListener("blur", function () { if (nav.classList.contains("is-open")) showSections(false); }); // a press in a component's preview
  nav.addEventListener("keydown", function (e) { if (e.key === "Escape" && nav.classList.contains("is-open")) { e.preventDefault(); showSections(false); sectionsBtn.focus({ preventScroll: true }); } });
  // The page's top row: the sections (narrow), comments at its right (Export too where the host has no menu for it)
  if (!C.thumb) {
    var commentControl = kit.commentControl();
    var showBar = function () { bar.hidden = expBtn.hidden && !commentControl && !NARROW.matches; };
    bar.append(sectionsBtn, expBtn, commentControl || "");
    expBtn.hidden = true; showBar();
    NARROW.addEventListener("change", function () { showSections(false); showBar(); });
    kit.exports(exportList).then(function (hosted) { expBtn.hidden = hosted; showBar(); });
  }

  // The theme the component previews are drawn in (Colors and Shadows show every theme as a column).
  function themeMenu() {
    if (!multiTheme()) return null;
    var b = h("button", { type: "button", "class": "ds-btn ds-theme-btn", "aria-haspopup": "menu", "aria-label": T.theme },
      [h("span", { text: themeName(state.theme) }), h("span", { "class": "ds-caret", html: kit.icon("caretDown") })]);
    b.addEventListener("click", function () {
      kit.menu(b, [{ hint: X.themesHere }].concat(S.m.themes.map(function (t) {
        return { label: t.name, on: t.id === state.theme, onClick: function () { state.chosenTheme = true; setTheme(t.id); } };
      })));
    });
    return b;
  }

  // ------------------------------------------------------------------ nav
  // Every section a card on one page, in this order; an editable system shows the empty ones too (their Add).
  function navItems() {
    var out = [{ id: "overview", title: T.overview }], keys = S.m.families.map(function (f) { return f.key; });
    S.sections.forEach(function (s) { out.push({ id: s.id, title: s.title }); });
    if (S.m.colors.length || S.tokens.color || S.editable) out.push({ id: "colors", title: T.colors });
    if (S.m.type.groups.length || S.m.type.familyKeys.length || S.m.type.fonts.length || Object.keys(S.fontUrls).length || S.editable)
      out.push({ id: "type", title: T.type });
    if (S.editable) ["spacing", "radius", "shadow"].forEach(function (k) { if (keys.indexOf(k) < 0) keys.push(k); });
    keys.forEach(function (k) {
      var f = S.m.families.filter(function (x) { return x.key === k; })[0];
      out.push({ id: "fam:" + k, title: T.fam[k] || (f ? f.title : k) });
    });
    if (S.components.length) out.push({ id: "components", title: T.components });
    if (assetPaths().length || S.editable) out.push({ id: "assets", title: T.assets });
    out.push({ id: "files", title: T.files });
    return out;
  }
  function sectionIds() { return navItems().map(function (x) { return x.id; }).filter(function (id) { return id !== "files"; }); }
  // A section's icon in the navigation: ds-<name>, the kit's where it has no own (a family without one: sliders).
  var NAV_ICONS = ["overview", "md", "colors", "type", "spacing", "radius", "shadow", "family", "components", "assets", "files", "search"];
  function navIcon(id) {
    var k = id.slice(0, 3) === "md:" ? "md" : id.slice(0, 4) === "fam:" ? id.slice(4) : id;
    return kit.icon(NAV_ICONS.indexOf(k) < 0 ? "ds-family" : "ds-" + k);
  }
  // Search: the brand book's lines (under their heading), tokens and their notes, type styles, components and
  // their guidelines, files; shown grouped by section, each hit with the words round the match.
  function searchHits(q) {
    var out = [], low = q.toLowerCase(), hit = function (s) { return String(s || "").toLowerCase().indexOf(low) >= 0; };
    function add(section, label, text, run) { out.push({ section: section, label: label, snippet: dsLogic.snippet(text, q), run: run }); }
    function prose(section, path, text) {
      var head = null;
      String(text || "").split(/\r?\n/).forEach(function (line, i, lines) {
        var hm = /^#{1,4}\s+(.+)$/.exec(line);
        if (hm) head = hm[1].trim();
        if (hit(line) && out.length < 60) add(section, head || S.title, line.replace(/^#+\s*/, ""), function () {
          var before = lines.slice(0, i).join("\n"), isTitle = !before.trim() && TITLE_LINE.test(line);
          showAnchor("section:" + path, isTitle ? null : function (card) { return lineIn(card.querySelector(".ds-prose"), before.replace(TITLE_LINE, ""), line, q); });
        });
      });
    }
    var own = readmeParts().own;
    if (own) prose("overview", "README.md", own);
    S.sections.forEach(function (s) { prose(s.id, s.path, kit.fileText(s.path)); });
    S.m.colors.forEach(function (c) { if (hit(c.name) || hit(c.usage)) add("colors", c.name, hit(c.usage) ? c.usage : "", function () { goToken(c.name); }); });
    S.m.type.groups.forEach(function (g) { g.styles.forEach(function (st) { if (hit(st.name) || hit(st.usage)) add("type", st.name, st.usage, function () { goRow("type", st.name); }); }); });
    S.m.families.forEach(function (f) { f.tokens.forEach(function (t) { if (hit(t.name) || hit(t.usage)) add("fam:" + f.key, t.name, t.usage, function () { goToken(t.name); }); }); });
    S.components.forEach(function (c) { if (hit(c.name) || hit(c.readme)) add("components", c.name, c.readme, function () {
      showAnchor("component:" + c.name); }); });
    Object.keys(C.files).forEach(function (p) { if (hit(p)) add("files", p, "", function () { showFile(p); go("files"); }); });
    return out.slice(0, 60);
  }
  var searchIn = h("input", { type: "search", "class": "ds-nav-search", placeholder: T.search, "aria-label": T.search, spellcheck: "false" });
  searchIn.addEventListener("input", function () { state.q = searchIn.value; drawNav(); });
  searchIn.addEventListener("keydown", function (e) { if (e.key === "Escape" && searchIn.value) { e.stopPropagation(); searchIn.value = ""; state.q = ""; drawNav(); } });
  function navBtn(id, title, run) {
    return h("button", { type: "button", "class": "ds-nav-i", "data-nav": id, onclick: run },
      [h("span", { "class": "ds-nav-ic", html: navIcon(id) }), h("span", { "class": "ds-nav-t", text: title }), id === "files" ? h("span", { "class": "ds-nav-n" }, [document.createTextNode("")]) : null]);
  }
  var searchBox = h("div", { "class": "ds-nav-s" }, [h("span", { "class": "ds-nav-ic", html: navIcon("search") }), searchIn]);
  function drawNav() {
    var items = navItems(), kids = [];
    if (!items.some(function (x) { return x.id === state.section; })) state.section = "overview";
    var q = String(state.q || "").trim();
    if (q) {
      var groups = dsLogic.groupHits(searchHits(q));
      groups.forEach(function (g) {
        var it = items.filter(function (x) { return x.id === g.section; })[0];
        kids.push(h("div", { "class": "ds-hit-h" }, [h("span", { "class": "ds-nav-ic", html: navIcon(g.section) }), it ? it.title : g.section]));
        g.hits.forEach(function (r) {
          kids.push(h("button", { type: "button", "class": "ds-hit", onclick: r.run },
            [h("span", { "class": "ds-hit-l", text: r.label }), r.snippet ? h("span", { "class": "ds-hit-s", text: r.snippet }) : null]));
        });
      });
      if (!groups.length) kids.push(h("p", { "class": "ds-nav-none", text: T.noMatch }));
    } else items.forEach(function (it) {
      if (it.id === "files") kids.push(made("nav-sep", "", function () { return h("div", { "class": "ds-nav-sep" }); }));
      kids.push(made("nav:" + it.id, it.title, function () { return navBtn(it.id, it.title, function () { go(it.id); }); }));
    });
    kids.push(made("nav-meta", "", function () { return h("div", { "class": "ds-nav-meta" }, [statusEl]); }));
    place(nav, [searchBox].concat(kids)); // the search field stays where it is: moving it would take the focus from what is being typed
    var count = nav.querySelector(".ds-nav-n");
    if (count) count.firstChild.data = String(Object.keys(C.files).length);
    markNav();
  }
  /** Scroll to a section's card (Files: open its view over the page). */
  function go(id, instant) {
    if (state.files !== (id === "files")) { state.files = id === "files"; drawFiles(); markNav(); }
    if (id === "files") { sendView(); return; } // the view keeps the address of the card under it
    drawAll();
    var card = sectionCard(id);
    state.section = id;
    markNav();
    goingTo = instant ? null : card;
    if (card) card.scrollIntoView({ block: "start", behavior: instant ? "auto" : "smooth" });
    keepAddress();
    sendView();
  }
  /** The address names the section in view; not before the page has loaded: the browser would then scroll to it itself. */
  function keepAddress() {
    if (document.readyState === "complete") history.replaceState(null, "", dsLogic.hashOf(state.section));
    else window.addEventListener("load", function () { setTimeout(keepAddress, 0); }, { once: true });
  }
  // The previews passed on the way load and grow, so a smooth scroll ends short of its section: the rest at its end,
  // unless the person scrolls on by then.
  var goingTo = null;
  document.addEventListener("scrollend", function () { var card = goingTo; goingTo = null; if (card && card.isConnected) card.scrollIntoView({ block: "start" }); });
  ["wheel", "touchstart", "pointerdown", "keydown"].forEach(function (type) { window.addEventListener(type, function () { goingTo = null; }, { capture: true, passive: true }); });
  function sectionCard(id) { return [].filter.call(main.querySelectorAll(".ds-card[data-section]"), function (c) { return c.getAttribute("data-section") === id; })[0] || null; }
  function goRow(id, name) {
    go(id, true);
    var row = main.querySelector('[data-token="' + (window.CSS && CSS.escape ? CSS.escape(name) : name) + '"]');
    if (row) { row.scrollIntoView({ block: "center" }); row.classList.remove("ds-flash"); void row.offsetWidth; row.classList.add("ds-flash"); }
  }
  // Scroll-spy: the nav lights the card in view, the address keeps its hash (reload and Back return to it).
  function markNav() {
    nav.querySelectorAll(".ds-nav-i[data-nav]").forEach(function (b) {
      var on = b.getAttribute("data-nav") === "files" ? !!state.files : !state.files && b.getAttribute("data-nav") === state.section; // Files open: only it lit
      b.classList.toggle("on", on); if (on) { b.setAttribute("aria-current", "true"); sectionName.textContent = b.querySelector(".ds-nav-t").textContent; } else b.removeAttribute("aria-current");
    });
  }
  var spyQueued = false;
  function spy() {
    spyQueued = false;
    if (state.files) return;
    var tops = [].map.call(main.querySelectorAll(".ds-card[data-section]"), function (c) { return { id: c.getAttribute("data-section"), top: c.getBoundingClientRect().top }; });
    var el = document.scrollingElement || document.documentElement;
    var id = dsLogic.sectionAt(tops, 120, el.scrollTop > 0 && el.scrollTop + innerHeight >= el.scrollHeight - 2);
    if (!id || id === state.section) return;
    state.section = id;
    markNav();
    keepAddress();
    sendView();
  }
  window.addEventListener("scroll", function () { if (!spyQueued) { spyQueued = true; requestAnimationFrame(spy); } }, { passive: true });

  // ------------------------------------------------------------------ what a render keeps
  // A part is made once, by its key; it is repainted in place when what it shows (sig) changed, and goes when a render
  // no longer asks for it. So a save redraws the rows it changed, no preview loads again, and what is typed elsewhere
  // keeps its field and its undo.
  var parts = {}, pass = 0, partsFor = "";
  /** The part of a key. make(p) -> its element; p.of is what it shows now, p.paints what repaints it. */
  function part(key, sig, make, of) {
    var p = parts[key], fresh = !p;
    if (fresh) { p = parts[key] = { of: of, paints: [] }; p.el = make(p); }
    p.of = of; p.pass = pass;
    if (fresh || p.sig !== sig) { p.sig = sig; p.paints.forEach(function (paint) { paint(p.of); }); }
    return p.el;
  }
  /** One with nothing to repaint: another sig makes another. */
  function made(key, sig, make) { return part(key + "\n" + sig, "", make); }
  /** One that holds others. */
  function box(key, tag, attrs, kids) { return place(part(key, "", function () { return h(tag, attrs); }), kids); }
  /** kids in parent, in order; one already in its place is not touched (a preview that is moved loads again). */
  function place(parent, kids) {
    kids = kids.filter(Boolean);
    var stay = new Set(kids);
    [].slice.call(parent.childNodes).forEach(function (n) { if (!stay.has(n)) n.remove(); });
    kids.forEach(function (k, i) { if (parent.childNodes[i] !== k) parent.insertBefore(k, parent.childNodes[i] || null); });
    return parent;
  }

  // ------------------------------------------------------------------ shared bits
  /** A title row: its words, then its tools (no part of the system: never commented on). */
  function heading(text, extra) {
    var tools = (extra || []).filter(Boolean);
    tools.forEach(function (t) { t.setAttribute("data-comment-off", ""); });
    return h("div", { "class": "ds-head" }, [h("h1", { text: text })].concat(tools));
  }
  function sectionHead(key, title, tools) { return made("head:" + key, title, function () { return heading(title, tools()); }); }
  function banner(text) { return made("banner", text, function () { return h("div", { "class": "ds-banner", "data-comment-off": "", text: text }); }); }
  function note(key, text) { return text ? made("note:" + key, text, function () { return h("p", { "class": "ds-muted ds-note", text: text }); }) : null; }
  /** An empty section: what Hermes can be asked for, then that there is nothing yet. */
  function emptyNote(key, ask, none) {
    return made("empty:" + key, "", function () { return h("div", { "class": "ds-empty", "data-comment-off": "" }, [CAN_ASK && ask ? h("p", { text: ask }) : null, h("p", { text: none })]); });
  }
  function problemsNote(key, list) {
    if (!list.length) return null;
    return made("problems:" + key, JSON.stringify(list), function () { return h("details", { "class": "ds-problems", "data-comment-off": "" }, [
      h("summary", { text: T.problems(list.length) + " · " + T.problemsWhy }),
      h("ul", {}, list.map(function (p) {
        return h("li", {}, [h("code", { text: (p.family ? p.family + (p.name ? "." : "") : "") + (p.name || "") }), " " + p.reason]);
      })),
      CAN_ASK ? btn(X.fixHermes, "", function () {
        askHermes(X.ask.fix + "\n" + list.map(function (p) { return "- " + (p.family || "") + (p.name ? "." + p.name : "") + ": " + p.reason; }).join("\n").slice(0, 3500));
      }) : null
    ]); });
  }
  function familyProblems(key) { return S.compiled.problems.filter(function (p) { return p.family === key; }); }
  function resolveRel(base, rel) {
    if (/^(data:|https?:|mailto:|#|\/)/i.test(rel)) return null;
    var parts = base ? base.split("/") : [];
    rel.split(/[?#]/)[0].split("/").forEach(function (seg) {
      if (seg === "..") parts.pop(); else if (seg && seg !== ".") parts.push(decodeURIComponent(seg));
    });
    return parts.join("/");
  }
  function dirOf(p) { return p.indexOf("/") >= 0 ? p.slice(0, p.lastIndexOf("/")) : ""; }
  function markdown(text, path, stripTitle, title) {
    var src = dsLogic.plainMd(String(text || "").replace(/\r\n?/g, "\n"));
    if (stripTitle) src = src.replace(/^\s*#\s+[^\n]*\n?/, "");
    var art = h("div", { "class": "ds-prose" }), written = {};
    art.innerHTML = md.html(md.parse(src), function (u) {
      if (/^data:image\//i.test(u)) return u;
      var p = resolveRel(dirOf(path || ""), u), url = p && C.files[p] != null ? kit.fileUrl(p) : "";
      if (url) written[url] = u;
      return url;
    });
    // an image keeps the path it was written with (the in-place editor writes that back, not the file's URL)
    art.querySelectorAll("img[src]").forEach(function (img) { var u = written[img.getAttribute("src")]; if (u) img.setAttribute("data-src", u); });
    // A comment is on a whole block (a paragraph, a bullet, a heading, a table), never on a word of it.
    art.querySelectorAll("p, li, h1, h2, h3, h4, h5, h6, pre, blockquote, table, img, hr").forEach(function (b) {
      if (!b.parentElement.closest("[data-comment-whole]")) b.setAttribute("data-comment-whole", "");
    });
    // A brand-book section (title given): each heading an anchor, section:<file>#<slug>.
    if (title != null) {
      var seen = Object.create(null);
      art.querySelectorAll("h1, h2, h3, h4").forEach(function (hd) {
        var n, slug = hd.textContent.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "h";
        n = seen[slug] = (seen[slug] || 0) + 1;
        hd.setAttribute("data-ds-anchor", "section:" + path + "#" + (n > 1 ? slug + "-" + n : slug));
      });
    }
    return art;
  }
  function mdEditor(path, text, toFile, why) {
    var ta = h("textarea", { "class": "ds-md-edit", spellcheck: "false" });
    ta.value = text || "";
    function keep() {
      if (!trying) delete unsavedProse[path];
      var v = ta.value.replace(/\r\n?/g, "\n"), files = {}; files[path] = toFile ? toFile(v) : v;
      saveFiles(files, "edited " + path);
    }
    ta.addEventListener("input", function () { unsavedProse[path] = keep; }); // kept too if the page goes first
    function done() { delete unsavedProse[path]; state.editing = null; render(); }
    // Save and Cancel in a bar that stays at the frame's foot while the text runs past it, kit buttons
    var save = kit.button(T.save, "check", function () { keep(); done(); });
    kit.labelled(save, T.save).classList.add("ds-primary");
    var cancel = kit.labelled(kit.button(T.cancel, "close", done), T.cancel);
    var wrap = h("div", { "class": "ds-editor ds-md-editor" }, [why ? h("p", { "class": "ds-muted ds-md-why", text: why }) : null, ta, h("div", { "class": "ds-md-bar" }, [save, cancel])]);
    // at its first line: setting the value put the caret at the end, and the focus scrolled the start out of sight
    setTimeout(function () { ta.style.height = Math.min(640, Math.max(220, ta.scrollHeight + 4)) + "px"; ta.setSelectionRange(0, 0); ta.focus({ preventScroll: true }); ta.scrollTop = 0; }, 0);
    return wrap;
  }
  /** A brand-book text the in-place editor can't keep: a click on it (or Enter on it) opens it as text. */
  function editAsText(art, path) {
    if (!S.editable) return art;
    art.classList.add("ds-astext");
    art.tabIndex = 0;
    art.title = X.clickToEdit;
    function open() { state.editing = path; render(); }
    art.addEventListener("click", function (e) { if (!e.target.closest("a, button") && !String(window.getSelection())) open(); });
    art.addEventListener("keydown", function (e) { if (e.key === "Enter" && e.target === art) open(); });
    return art;
  }
  // Words typed in place and not sent yet, by their file: each one's save
  var unsavedProse = {};
  function saveProse() { Object.keys(unsavedProse).forEach(function (path) { unsavedProse[path](); }); }
  var TITLE_LINE = /^\s*#\s+[^\n]*\n?/;
  /** A brand-book text edited where it reads: its words formatted in place (a toolbar over a selection), saved a
   *  moment after typing stops. `own` is the file's authored text, its "# Title" line included; toFile wraps what
   *  is saved (the README keeps its generated part). Only when the doc type's Markdown writer gives this text back
   *  unchanged (same blocks, same words): else it reads as before and Edit opens the text (returns null then).
   *  -> { el, holds(own): the text is what it shows, or what is typed here comes after it }. */
  function liveProse(path, own, title, toFile) {
    var art = markdown(own, path, true, title);
    if (!S.editable || !window.docEdit) return null;
    var body = own.replace(TITLE_LINE, ""), asIs = function (u) { return u; }, first = docEdit.toMd(art);
    if (md.html(md.parse(first), asIs) !== md.html(md.parse(body), asIs)) return null;
    art.contentEditable = "true";
    art.classList.add("ds-live");
    art.setAttribute("aria-label", title);
    art.setAttribute("data-path", path);
    var saved = first, shows = body.trim(), timer = null;
    function save() {
      if (!trying) { clearTimeout(timer); delete unsavedProse[path]; }
      var text = docEdit.toMd(art.triedAs || art), was = saved, showed = shows;
      if (text === saved) { if (!trying) tellEditing(); return; }
      var title = (TITLE_LINE.exec(kit.fileText(path) || "") || [""])[0], files = {};
      files[path] = toFile((title.trim() ? title.replace(/\n?$/, "\n\n") : "") + text + "\n");
      if (trying) { trying(files); return; }
      saved = text; shows = text.trim();
      saveFiles(files, "edited " + path).then(function (ok) { if (!ok && saved === text) { saved = was; shows = showed; } });
    }
    art.addEventListener("input", function (e) {
      if (e.inputType === "insertText" && / $/.test(e.data || "")) markdownShortcut(art);
      clearTimeout(timer); timer = setTimeout(save, 900);
      unsavedProse[path] = save;
    });
    art.addEventListener("keydown", function (e) {
      if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
      var code = (e.key === "Enter" || e.key === "Tab") && caretBlock(art, "pre");
      if (code) { e.preventDefault(); typeInCode(art, code, e.key === "Enter" ? "\n" : "  "); }
      else if (e.key === "Enter" && !e.shiftKey && splitBlock(art)) e.preventDefault();
      else if ((e.key === "Backspace" || e.key === "Delete") && keepBlocksApart(art, e.key === "Delete")) e.preventDefault();
    });
    art.addEventListener("blur", function () { if (unsavedProse[path]) save(); });
    art.trySave = function (copy) { art.triedAs = copy; try { save(); } finally { art.triedAs = null; } }; // while trying: as the copy reads
    return { el: art, holds: function (own) { return !!unsavedProse[path] || own != null && own.replace(TITLE_LINE, "").trim() === shows; } };
  }
  function caretBlock(art, tags) {
    var r = docEdit.caretRange();
    if (!r || !art.contains(r.startContainer)) return null;
    var from = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement, blk = from.closest(tags);
    return blk && art.contains(blk) && blk !== art ? blk : null;
  }
  // Enter in a live text makes blocks the Markdown writer keeps apart: a new item after an item, an empty last item
  // leaves its list, a heading or paragraph splits into a paragraph. Elsewhere (a table, code, a quote) the browser's own.
  function splitBlock(art) {
    var blk = caretBlock(art, "li, p, h1, h2, h3, h4, h5, h6, div, td, th, pre, blockquote");
    if (!blk || /^(TD|TH|PRE|BLOCKQUOTE)$/.test(blk.tagName) || blk.closest("blockquote, pre, td")) return false;
    var next;
    if (blk.tagName === "LI" && !blk.textContent.trim() && !blk.querySelector("img, ul, ol")) {
      var list = blk.parentElement, rest = h(list.tagName.toLowerCase());
      while (blk.nextElementSibling) rest.appendChild(blk.nextElementSibling);
      next = h("p", {}, [h("br")]);
      blk.remove();
      list.after(next);
      if (rest.children.length) next.after(rest);
      if (!list.children.length) list.remove();
    } else {
      next = h(blk.tagName === "LI" ? "li" : "p");
      next.appendChild(docEdit.splitAtCaret(blk));
      [blk, next].forEach(function (b) { if (!b.textContent && !b.querySelector("img, br")) b.appendChild(h("br")); });
      blk.after(next);
    }
    docEdit.placeCaret(next, false);
    art.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  }
  // Backspace at a block's start (Delete at its end) next to a code block, table, quote, list or rule: the browser
  // pours one into the other and the Markdown writer loses the text. The caret steps across instead.
  var KEEP_APART = /^(PRE|TABLE|BLOCKQUOTE|UL|OL|HR)$/;
  function keepBlocksApart(art, forward) {
    var r = docEdit.caretRange();
    if (!r || !r.collapsed || !art.contains(r.startContainer)) return false;
    var top = r.startContainer;
    while (top && top.parentNode !== art) top = top.parentNode;
    var other = top && (forward ? top.nextElementSibling : top.previousElementSibling);
    if (!other || !(KEEP_APART.test(other.tagName) || KEEP_APART.test(top.tagName)) || !docEdit.caretAt(top, forward)) return false;
    if (top.tagName === "P" && !top.textContent.trim() && !top.querySelector("img")) top.remove(); // an empty line goes
    var cells = other.querySelectorAll("th, td"); // in a table: its last cell (first going forward), not past its rows
    if (other.tagName !== "HR") docEdit.placeCaret(cells.length ? cells[forward ? 0 : cells.length - 1] : other, !forward);
    if (!top.isConnected) art.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  }
  // Enter and Tab in a code block are its text: a line break (not the browser's <br>, which the Markdown writer
  // drops) and two spaces of indent. A break typed last gets a second one, so the new empty line shows.
  function typeInCode(art, pre, text) {
    var r = docEdit.caretRange(), typed = document.createTextNode(text);
    r.deleteContents();
    r.insertNode(typed);
    var after = document.createRange();
    after.selectNodeContents(pre); after.setStartAfter(typed);
    if (text === "\n" && !after.toString()) typed.after(document.createTextNode("\n"));
    r.setStartAfter(typed); r.collapse(true);
    var s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
    art.dispatchEvent(new Event("input", { bubbles: true }));
  }
  // "# ", "## ", "### " typed at a paragraph's start make it a heading; "- ", "* " a bullet list, "1. " a numbered one.
  function markdownShortcut(art) {
    var blk = caretBlock(art, "p, div"), r = docEdit.caretRange();
    if (!blk) return;
    var before = document.createRange();
    before.setStart(blk, 0); before.setEnd(r.startContainer, r.startOffset);
    var m = /^(#{1,3}|[-*]|1\.)\s$/.exec(before.toString().replace(/\u00a0/g, " "));
    if (!m) return;
    before.deleteContents();
    var to = h(m[1][0] === "#" ? "h" + m[1].length : "li");
    while (blk.firstChild) to.appendChild(blk.firstChild);
    if (!to.textContent && !to.querySelector("img, br")) to.appendChild(h("br"));
    blk.replaceWith(m[1][0] === "#" ? to : h(m[1] === "1." ? "ol" : "ul", {}, [to]));
    docEdit.placeCaret(to, false);
  }
  // The toolbar over a selection in a live text: body or heading, bold, italic, the lists, a link, a comment.
  var proseBar = null, proseRange = null;
  function proseSel() {
    var s = window.getSelection(), r = s && s.rangeCount ? s.getRangeAt(0) : null;
    // a triple-click selects up to the next block's start: their common ancestor is the live text itself
    var node = r && (r.commonAncestorContainer.nodeType === 1 ? r.commonAncestorContainer : r.commonAncestorContainer.parentElement);
    var live = r && !r.collapsed && node && node.closest(".ds-live");
    return live ? { range: r, art: live } : null;
  }
  function hideProseBar() { if (proseBar) { proseBar.remove(); proseBar = null; } }
  function proseCmd(cmd, arg) { if (proseRange) { var s = window.getSelection(); s.removeAllRanges(); s.addRange(proseRange); } document.execCommand(cmd, false, arg); }
  function showProseBar(at) {
    hideProseBar();
    proseRange = at.range.cloneRange();
    function tool(icon, label, run, name) {
      var b = h("button", { type: "button", "class": "ds-ib", title: label, "aria-label": label, "data-tool": name || icon, html: kit.icon(icon) });
      b.addEventListener("mousedown", function (e) { e.preventDefault(); });
      b.addEventListener("click", function () { run(b); });
      return b;
    }
    var block = h("select", { "class": "ds-in kit-select ds-bar-block", "aria-label": X.textStyle }, [
      h("option", { value: "p", text: X.body }), h("option", { value: "h2", text: X.heading }), h("option", { value: "h3", text: X.subheading })]);
    var el = at.range.startContainer.nodeType === 1 ? at.range.startContainer : at.range.startContainer.parentElement, blk = el.closest("h1, h2, h3, h4, p, li");
    block.value = blk && /^H[2-4]$/.test(blk.tagName) ? (blk.tagName === "H2" ? "h2" : "h3") : "p";
    block.addEventListener("change", function () { proseCmd("formatBlock", block.value); hideProseBar(); });
    var kids = [block, tool("bold", X.bold, function () { proseCmd("bold"); }), tool("italic", X.italic, function () { proseCmd("italic"); }),
      tool("list", X.list, function () { proseCmd("insertUnorderedList"); }), tool("doc-numbers", X.numbers, function () { proseCmd("insertOrderedList"); }),
      tool("link", X.link, linkWords)];
    if (CAN_COMMENT) kids.push(tool("comment", X.comment, commentOnWords));
    proseBar = h("div", { "class": "ds-prose-bar", role: "toolbar", "aria-label": X.textStyle, "data-comment-off": "" }, kids);
    document.body.appendChild(proseBar);
    var r = at.range.getBoundingClientRect();
    proseBar.style.top = Math.max(8, r.top - proseBar.offsetHeight - 8) + "px";
    proseBar.style.left = Math.max(8, Math.min(r.left, innerWidth - proseBar.offsetWidth - 8)) + "px";
  }
  function linkWords(b) {
    var url = h("input", { type: "url", "class": "ds-in", placeholder: "https://", "aria-label": X.link });
    var apply = function (how) {
      var u = url.value.trim();
      if (how === "escape" || !/^(https?:|mailto:|#)/i.test(u)) return;
      if (!trying) return proseCmd("createLink", u);
      var at = proseRange.startContainer, art = (at.nodeType === 1 ? at : at.parentElement).closest(".ds-live");
      var copy = art && docEdit.copyWith(art, proseRange, function (range) { docEdit.linkAll(range, u, u); });
      if (copy) art.trySave(copy);
    };
    url.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); closePop(); } });
    popover(b, [h("label", { "class": "ds-field" }, [h("span", { text: X.link }), url]), h("div", { "class": "ds-row-btns" }, [btn(T.save, "primary", function () { closePop(); }), btn(T.cancel, "", function () { closePop("escape"); })])], "", apply);
    setTimeout(function () { url.focus(); }, 0);
  }
  /** A comment on the selected words, kept at the heading they are under. */
  function commentOnWords() {
    var at = proseSel();
    if (!at) return;
    var heads = [].filter.call(at.art.querySelectorAll("[data-ds-anchor]"), function (n) {
      return n.compareDocumentPosition(at.range.startContainer) & Node.DOCUMENT_POSITION_FOLLOWING;
    }), anchor = heads.length ? heads[heads.length - 1].getAttribute("data-ds-anchor") : null, words = at.range.toString();
    hideProseBar();
    window.hermes.comment({ selector: anchor || "section:" + (at.art.getAttribute("data-path") || "README.md"), text: words.replace(/\s+/g, " ").trim().slice(0, 200),
      label: String(at.art.getAttribute("aria-label") || "").slice(0, 40) });
  }
  function placeProseBar() {
    if (proseBar && proseBar.contains(document.activeElement)) return;
    var at = proseSel();
    if (at) showProseBar(at); else if (!pop) hideProseBar();
  }
  document.addEventListener("selectionchange", placeProseBar);
  window.addEventListener("scroll", function () { if (proseBar) placeProseBar(); }, { passive: true });
  /** A button of the page; "+ Add …": the kit's plus icon, not a typed glyph (another one: icon). */
  function btn(label, kind, fn, icon) {
    if (/^\+ /.test(label)) { label = label.slice(2); icon = "plus"; }
    return h("button", { type: "button", "class": "ds-btn" + (icon ? " ds-btn-" + (icon === "plus" ? "add" : "icon") : "") + (kind ? " ds-btn-" + kind : ""), onclick: fn,
      html: (icon ? kit.icon(icon) : "") + "<span>" + kit.esc(label) + "</span>" });
  }
  /** A brand-book text's title row, the anchor section:<file>. A README's title is its first line, edited in place. */
  function proseHead(path, title, tools) {
    return made("head:" + path, title + "\n" + (tools ? "edit" : ""), function () {
      var hd = heading(title, tools ? tools() : []), h1 = hd.firstChild;
      hd.setAttribute("data-ds-anchor", "section:" + path);
      if (path === "README.md" && S.editable && kit.fileText(path) != null) {
        h1.contentEditable = "plaintext-only";
        h1.spellcheck = false;
        h1.addEventListener("keydown", function (e) {
          if (e.key === "Escape") h1.textContent = title;
          if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); h1.blur(); }
        });
        h1.dsCommit = function () {
          var words = h1.textContent.replace(/\s+/g, " ").trim();
          if (!words || words === title) return false;
          if (!trying) saveProse();
          var files = {}; files[path] = "# " + words + "\n\n" + kit.fileText(path).replace(TITLE_LINE, "").replace(/^\n+/, "");
          saveFiles(files, "edited " + path);
          return true;
        };
        h1.addEventListener("blur", function () { if (h1.dsCommit()) render(); else h1.textContent = title; });
      }
      return hd;
    });
  }
  /** A brand-book text: edited in place; else read, a click opens it as text; or that text editor while it is open. */
  function prose(path, own, title, toFile) {
    var key = "prose:" + path, p = parts[key];
    if (state.editing === path) return made(key + ":text", "", function () { return mdEditor(path, own, toFile, own != null ? X.asText : null); });
    if (p && p.holds(own)) { p.pass = pass; return p.el; }
    delete parts[key];
    return part(key, "", function (p) {
      var live = SAVABLE_MD.test(path) ? liveProse(path, own, title, toFile) : null;
      p.live = !!live;
      p.holds = live ? live.holds : function (text) { return text === own; };
      return live ? live.el : SAVABLE_MD.test(path) ? editAsText(markdown(own, path, true, title), path) : markdown(own, path, true, title);
    });
  }
  /** What stands under a brand-book text: how it is edited. */
  function proseHint(path) { return parts["prose:" + path] && parts["prose:" + path].live && state.editing !== path ? made("hint:" + path, "", function () { return h("p", { "class": "ds-live-hint", "data-comment-off": "", text: X.mdHint }); }) : null; }
  function mdSection(path, title) {
    var own = (kit.fileText(path) || "").replace(/\r\n?/g, "\n");
    return [proseHead(path, title), prose(path, own, title, function (v) { return v; }), proseHint(path)];
  }

  // ------------------------------------------------------------------ preview frames
  // Each stays in the page while its row does. A token's change goes to it as CSS (the ones near the view at once, the
  // others as they come near); only a change of the preview itself, the fonts or the components' files loads it again.
  var frames = {}, frameSeq = 0;
  function libFiles() {
    var out = [], seen = {};
    (Array.isArray(S.index.libraries) ? S.index.libraries : []).forEach(function (l) {
      var f = l && l.file ? String(l.file) : null;
      if (f && f.indexOf("/") < 0) f = "components/lib/" + f;
      if (f && C.files[f] != null && !seen[f]) { seen[f] = 1; out.push(f); }
    });
    Object.keys(C.files).filter(function (p) { return /^components\/lib\/[^/]+\.js$/i.test(p) && !seen[p]; }).sort(function (a, b) {
      var ra = /\/react\./i.test(a) ? 0 : /\/react-dom/i.test(a) ? 1 : 2, rb = /\/react\./i.test(b) ? 0 : /\/react-dom/i.test(b) ? 1 : 2;
      return ra - rb || (a < b ? -1 : 1);
    }).forEach(function (p) { out.push(p); });
    return out;
  }
  function reactMissing() {
    var wants = (Array.isArray(S.index.libraries) ? S.index.libraries : []).some(function (l) { return l && /^react(-dom)?$/i.test(l.name); });
    return wants && !libFiles().some(function (p) { return /react/i.test(p); });
  }
  function inlineJs(s) { return "<script>" + String(s).replace(/<\/script/gi, "<\\/script") + "</" + "script>"; }
  /** A preview with no ground of its own sits on the system's page ground in its text colour, per theme (the frame's
   *  data-theme), not the browser's white: zero specificity, so a preview's own root rule wins. */
  function previewGround() {
    var well = pageGrounds()[0], ink = pageInk();
    return S.m.themes.map(function (th) {
      var bg = well && S.m.resolve(well.name, th.id), fg = ink && S.m.resolve(ink.name, th.id);
      // on the root, not body: a body ground of the preview's own that does not resolve (a token the system lacks) falls back to this
      return bg || fg ? ":where(html[data-theme=\"" + th.id + "\"]){" + (bg ? "background:" + bg + ";" : "") + (fg ? "color:" + fg + ";" : "") + "}" : "";
    }).join("");
  }
  var INK = /^(ink|text|fg|foreground|body)([-_.](base|default|primary|body|text))?$/i;
  /** The system's body text colour: by name, else its first text colour that is not "on" a fill nor muted. */
  function pageInk() {
    var text = S.m.colors.filter(function (o) { return role(o) === "text"; });
    return text.filter(function (o) { return INK.test(o.name); })[0]
      || text.filter(function (o) { return !/(^|[-_.])(on|muted|subtle|faint|secondary|disabled|placeholder|link|inverse)([-_.]|$)/i.test(o.name); })[0] || null;
  }
  /** What every preview carries: the tokens' CSS (made once per change of them), and what a token does not change. */
  function tokensPart() {
    // the compiled CSS ends with the font faces: a font would load again with every token
    if (S.memo.tokensPart == null) S.memo.tokensPart = previewGround() + S.compiled.css.split("@font-face {")[0];
    return S.memo.tokensPart;
  }
  var restMade = null;
  function restPart() {
    var fonts = fontFaces(), css = kit.fileText("components/bundle.css") || "";
    if (!restMade || restMade.fonts !== fonts || restMade.bundleCss !== css || restMade.bundle !== S.bundle) restMade = { fonts: fonts, bundleCss: css, bundle: S.bundle,
      css: "<style>" + (fonts + "\n" + css).replace(/<\/style/gi, "<\\/style") + "</style>",
      js: libFiles().map(function (p) { return inlineJs(kit.fileText(p)); }).join("") + (S.bundle ? inlineJs(S.bundle) : "") };
    return restMade;
  }
  function frameHtml(path, id) {
    var dir = dirOf(path), src = (kit.fileText(path) || "").replace(/^\s*<!--\s*@dsCard\b[\s\S]*?-->\s*/, "");
    // The system's own files by relative path: scripts inline, the rest as data: URLs.
    src = src.replace(/<script\b([^>]*?)\bsrc\s*=\s*(["'])([^"']+)\2([^>]*)>\s*<\/script>/gi, function (all, a, q, u) {
      var p = resolveRel(dir, u);
      return p && C.files[p] != null && /\.m?js$/i.test(p) ? inlineJs(kit.fileText(p)) : all;
    });
    src = src.replace(/\b(src|href|poster)\s*=\s*(["'])([^"']+)\2/gi, function (all, a, q, u) {
      var p = resolveRel(dir, u);
      return p && C.files[p] != null ? a + "=" + q + kit.fileUrl(p) + q : all;
    });
    src = src.replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/gi, function (all, q, u) {
      var p = resolveRel(dir, u);
      return p && C.files[p] != null ? "url(\"" + kit.fileUrl(p) + "\")" : all;
    });
    var probe = "(function(){var ID=" + JSON.stringify(id) + ";document.documentElement.setAttribute('data-theme'," + JSON.stringify(state.theme) + ");" +
      "function post(m){m.dsFrame=ID;try{parent.postMessage(m,'*')}catch(e){}}" +
      "addEventListener('error',function(e){post({error:String(e.message||'error')})});" +
      "addEventListener('message',function(e){var m=e.source===parent&&e.data;if(m&&m.dsTheme){document.documentElement.setAttribute('data-theme',m.dsTheme);document.getElementById('ds-tokens').textContent=m.dsCss}});" +
      "function size(){var b=document.body,d=document.documentElement;post({h:Math.max(b?b.scrollHeight:0,d.scrollHeight)})}" +
      "addEventListener('load',function(){size();setTimeout(size,250);post({loaded:1});if(window.ResizeObserver&&document.body)new ResizeObserver(size).observe(document.body)})})();";
    var rest = restPart(), pre = "<meta charset=\"utf-8\"><style id=\"ds-tokens\">" + tokensPart().replace(/<\/style/gi, "<\\/style") + "</style>" + rest.css + inlineJs(probe) + rest.js;
    if (/<head\b[^>]*>/i.test(src)) return src.replace(/<head\b[^>]*>/i, function (m) { return m + pre; });
    if (/<html\b[^>]*>/i.test(src)) return src.replace(/<html\b[^>]*>/i, function (m) { return m + "<head>" + pre + "</head>"; });
    return "<!doctype html><html><head>" + pre + "</head><body>" + src + "</body></html>";
  }
  function frame(path, opts) {
    var id = "f" + (++frameSeq), mk = opts.marker || {};
    var hgt = Math.max(opts.min || 40, Math.min(opts.max || 4000, parseInt(mk.height, 10) || opts.height || 120));
    var w = parseInt(mk.width, 10) || opts.width || 0;
    var iframe = h("iframe", { sandbox: "allow-scripts", title: opts.title || path, "class": "ds-frame" });
    // a lazy one (a component's preview) is a skeleton until it scrolls near the view, then until it has loaded
    var wrap = h("div", { "class": "ds-frame-wrap" + (w ? " ds-scaled" : "") + (opts.lazy ? " ds-skel" : "") });
    var lazy = opts.lazy && window.IntersectionObserver;
    var f = frames[id] = { id: id, path: path, iframe: iframe, wrap: wrap, h: hgt, base: hgt, w: w, grow: !opts.fixed, fill: !!opts.fill, onError: opts.onError, onLoad: opts.onLoad, near: !lazy };
    if (lazy) { if (!frameWatch) watchFrames(); wrap.dsFrame = f; frameWatch.observe(wrap); }
    return wrap;
  }
  var frameWatch = null;
  function watchFrames() {
    frameWatch = new IntersectionObserver(function (seen) {
      seen.forEach(function (e) { var f = e.target.dsFrame; f.near = e.isIntersecting; syncFrame(f); });
    }, { rootMargin: "600px 0px" });
  }
  /** A frame near the view brought up to the system as it is now. */
  function syncFrame(f) {
    if (!f.near) return;
    if (!f.iframe.parentNode) f.wrap.appendChild(f.iframe); // only now: every frame costs ~5 ms, loaded or not
    var source = kit.fileText(f.path), rest = restPart(), css = tokensPart();
    if (f.source !== source || f.rest !== rest) {
      f.source = source; f.rest = rest; f.css = f.madeCss = css; f.theme = f.madeTheme = state.theme; f.loaded = false;
      f.iframe.srcdoc = frameHtml(f.path, f.id);
    } else if (f.loaded && f.iframe.contentWindow && (f.css !== css || f.theme !== state.theme)) {
      f.css = css; f.theme = state.theme;
      f.iframe.contentWindow.postMessage({ dsTheme: f.theme, dsCss: css }, "*");
    }
  }
  function allFrames() { return Object.keys(frames).map(function (k) { return frames[k]; }); }
  /** After a render: the frames of rows that went are let go, the new ones sized, the ones near the view up to date. */
  function syncFrames() {
    allFrames().forEach(function (f) {
      if (!f.wrap.isConnected) { if (frameWatch) frameWatch.unobserve(f.wrap); delete frames[f.id]; }
    });
    layoutFrames(allFrames().filter(function (f) { return !f.sized; }));
    allFrames().forEach(syncFrame);
  }
  /** Sizes them: every width read first, then every size written (one layout for all). */
  function layoutFrames(list) {
    var widths = list.map(function (f) { return f.w ? f.wrap.clientWidth || f.w : 0; });
    list.forEach(function (f, i) {
      f.sized = true;
      if (!f.w) { f.iframe.style.width = "100%"; f.iframe.style.height = f.wrap.style.height = f.h + "px"; return; }
      var k = f.fill ? widths[i] / f.w : Math.min(1, widths[i] / f.w); // fill: as wide as its box, larger too (the cover)
      f.iframe.style.width = f.w + "px"; f.iframe.style.height = f.h + "px";
      f.iframe.style.transform = "scale(" + k + ")";
      f.wrap.style.height = Math.ceil(f.h * k) + "px";
    });
  }
  window.addEventListener("message", function (e) {
    var d = e.data, f = d && d.dsFrame && frames[d.dsFrame];
    if (!f || e.source !== f.iframe.contentWindow) return;
    if (d.error && f.onError) f.onError(d.error);
    // a frame moved in the page loads its first document again, with the tokens of then: syncFrame sends those of now
    if (d.loaded) { f.loaded = true; f.css = f.madeCss; f.theme = f.madeTheme; f.wrap.classList.remove("ds-skel"); syncFrame(f); if (f.onLoad) f.onLoad(); }
    if (d.h && f.grow) {
      var nh = Math.max(f.base, Math.min(4000, Math.ceil(d.h)));
      if (Math.abs(nh - f.h) > 1) { f.h = nh; layoutFrames([f]); }
    }
  });
  kit.onResize(main, function () { layoutFrames(allFrames().filter(function (f) { return f.w; })); });

  function cover(opts) {
    var path = "components/Cover/preview.html";
    if (S.coverIsComponent || C.files[path] == null) return null;
    var mk = marker(kit.fileText(path));
    return h("div", { "class": "ds-cover", "data-comment-label": X.hero }, [frame(path, { marker: { height: mk.height, width: 960 }, min: 240, max: 360, height: 288, fixed: true,
      fill: true, title: S.title, onLoad: opts && opts.onLoad })]);
  }

  // ------------------------------------------------------------------ views
  // The Design System page: each foundation a table (Name | a column per theme), values edited in place,
  // usage notes and a menu on every token's row, contrast on what is read.
  var README_MARK = "<!-- @generated below by the Design System type: Consuming this system, Index -->";
  var X = pickLang({
    en: { generated: "Generated by this page on every save",
      inherits: function (n) { return "Inherits " + n; }, inherit: function (n, t) { return t + ": inherit " + n; },
      readable: "Use a readable shade", against: function (g, k) { return "Measured against " + g + " · needs " + k + ":1"; },
      rename: "Rename", copied: "Copied",
      addHere: "Add", delGroup: "Delete group",
      addUsage: "Add a usage note", usageNotes: "Usage notes", usageNote: "Usage note", clearNote: "Clear the note", needValue: "The first theme needs a value",
      roles: { surfaces: "Surfaces", text: "Text", fills: "Fills and status backgrounds", borders: "Borders and rings", charts: "Charts", palette: "Palette" },
      preview: "Preview", props: "Props", noProps: "This component declares no props.", propType: "Type", note: "Note", required: "required",
      sizeCol: "Type · size", storage: function (n, s) { return n + (n === 1 ? " file · " : " files · ") + s; }, newSet: "New set",
      uploadFont: "Upload font", family: "Family", size: "Size", weight: "Weight",
      lineHeight: "Line height", layers: "Layers", addLayer: "Add layer", inset: "inset", color: "Color", blur: "Blur", spread: "Spread",
      kinds: { docs: "Document", css: "Stylesheet", js: "Script", data: "Data file", fonts: "Font", images: "Image", other: "File" },
      kindGroups: { docs: "Documents", css: "Stylesheets", js: "Scripts", data: "Data", fonts: "Fonts", images: "Images", other: "Other files" },
      folders: "Folders", folder: "Folder", fileCount: function (n) { return n + (n === 1 ? " file" : " files"); }, openFolder: "Open folder", showFiles: "Show in Files",
      stale: "This is the copy from the last version this page loaded. A newer save may not show here yet.",
      noFilePreview: "No preview for this file.", fontTooBig: "Fonts up to 8 MB (woff2, woff, ttf, otf)",
      askHermes: "Ask Hermes", fixHermes: "Fix with Hermes", comment: "Comment", hero: "Hero", guideline: "Guidelines", noGuide: "No guidelines yet.",
     
      gGeneral: "General", gText: "Text", numbers: "Numbered list", zoomIn: "Zoom in", zoomOut: "Zoom out", zoom100: "Actual size (100%)", undo: "Undo", redo: "Redo", find: "Find", tokenMenu: "Token menu", close: "Close",
      removed: function (n) { return "Removed " + n; }, deletedGroup: function (n) { return "Deleted " + n; },
      delGroupSure: function (g, n) { return "Delete " + g + " and its " + n + (n === 1 ? " token" : " tokens") + "?"; },
      delGroupWhy: "They are removed from tokens.json; tokens elsewhere that alias them keep their values. Undo brings the group back.",
      delSetWhy: "Its files are removed from this design system. Undo brings the set back.",
      nameEmpty: "A token needs a name.", nameBad: function (n) { return "“" + n + "” is not a token name: letters, digits, . _ and - only, up to 64."; },
      nameTaken: function (n) { return "“" + n + "” already exists."; }, negative: function (n) { return "Minus sign ignored. " + n + " doesn't take negative numbers."; },
      sizeNeeded: "A style needs a size.",
      copyValue: "Copy value", ownValue: function (t) { return t + ": own value"; }, newGroup: "New group…", noGroup: "No group",
      letterSpacing: "Letter spacing", unit: "Unit", renameGroup: "Rename group", offsetX: "Offset X", offsetY: "Offset Y", opacity: "Opacity",
      layerCount: function (n) { return n + (n === 1 ? " layer" : " layers"); }, pageTag: "page", goTo: function (s) { return "Go to " + s; },
      createSet: "Create set", chooseFiles: "Choose files…", dropHere: "Drop images here", delSet: "Delete set",
      delSetSure: function (g, n) { return "Delete " + g + " and its " + n + (n === 1 ? " file?" : " files?"); },
      newColor: "New color", newToken: function (f) { return "New " + f.toLowerCase() + " token"; }, newStyle: "New type style",
      group: "Group", groupName: "Group name", groupHint: "e.g. brand", colorName: "Color name", colorHint: "e.g. brand-500", tokenHint: "e.g. space-7", shadowHint: "e.g. shadow-md", newShadow: "New shadow",
      usageHint: "Optional — when should a design use it?", savedAs: function (n) { return "Saved as " + n; },
      notColor: function (v) { return "“" + v + "” is not a color."; }, hardOn: function (g) { return "hard to read on " + g; }, goodContrast: "Good contrast", poorContrast: "Poor contrast",
      set: "Set", setName: "Set name", setHint: "e.g. Logos", newSetOption: "New set…", styleName: "Style name", styleHint: "e.g. body-small",
      textStyle: "Text", sampleText: "Sample text", findFamily: "Search families", thisSystem: "This system", allFonts: "All fonts", inheritFamily: "Inherited",
      weights: ["Thin", "Extra light", "Light", "Regular", "Medium", "Semibold", "Bold", "Extra bold", "Black"], noFonts: "No font files yet.",
      saturation: "Saturation and brightness", hue: "Hue", eyedropper: "Pick a color from the screen", textOrAlias: "Text or alias",
      body: "Body", heading: "Heading", subheading: "Subheading", bold: "Bold", italic: "Italic", list: "Bulleted list", link: "Link",
      themesHere: "Themes in this system", shownIn: function (s) { return "Shown in " + s; },
      asText: "This text uses Markdown the in-place editor can't keep, so it opens as text.", clickToEdit: "Click to edit as text",
      mdHint: "Markdown shortcuts (# heading, - list) · select text to format · Ctrl+/ for all shortcuts",
      famAsk: { spacing: "Ask Hermes for a spacing scale, or add the steps yourself.", radius: "Ask Hermes for corner radii, or add them yourself.",
        shadow: "Ask Hermes for an elevation scale, one shadow per level in each theme, or add them yourself.", other: function (f) { return "Ask Hermes for " + f.toLowerCase() + " tokens, or add them yourself."; } },
      famNone: { spacing: "No spacing yet.", radius: "No corner radii yet.", shadow: "No shadows yet.", other: "Nothing here yet." },
      asks: { colors: "Ask Hermes for a palette (surfaces, text, fills, borders), a value per theme, or add the colors yourself.", type: "Ask Hermes for a type scale, or add styles and upload fonts yourself.",
        components: "Ask Hermes for the components this system needs, each with a live preview and guidelines.", assets: "Ask Hermes for logos, marks and imagery, or drop files anywhere on the page.",
        readme: "Ask Hermes for the brand book: voice, foundations, when to use what." },
      empty: { colors: "No colors yet.", type: "No type styles yet.", components: "No components yet.", assets: "No files yet." },
      ask: { contrast: function (n, th, r, g, k) { return "The color " + n + " reads at " + r + ":1 on " + g + " in the " + th + " theme; it needs " + k + ":1. Change it in tokens.json to the nearest shade that reads."; },
        fix: "These tokens.json values dropped when the page compiled them. Fix each so it compiles, keeping what it meant:" } },
    hu: { generated: "Ezt az oldal generálja minden mentéskor",
      inherits: function (n) { return n + " értékét örökli"; }, inherit: function (n, t) { return t + ": örökölje ezt: " + n; },
      readable: "Olvasható árnyalat", against: function (g, k) { return "Ehhez mérve: " + g + " · kell " + k + ":1"; },
      rename: "Átnevezés", copied: "Kimásolva",
      addHere: "Hozzáadás", delGroup: "Csoport törlése",
      addUsage: "Használati megjegyzés hozzáadása", usageNotes: "Használati megjegyzés", usageNote: "Használat", clearNote: "Megjegyzés törlése", needValue: "Az első témának kell érték",
      roles: { surfaces: "Felületek", text: "Szöveg", fills: "Kitöltések és státuszhátterek", borders: "Keretek és gyűrűk", charts: "Diagramok", palette: "Paletta" },
      preview: "Előnézet", props: "Propok", noProps: "Ez a komponens nem deklarál propokat.", propType: "Típus", note: "Megjegyzés", required: "kötelező",
      sizeCol: "Típus · méret", storage: function (n, s) { return n + " fájl · " + s; }, newSet: "Új készlet",
      uploadFont: "Betű feltöltése", family: "Család", size: "Méret", weight: "Vastagság",
      lineHeight: "Sormagasság", layers: "Rétegek", addLayer: "Új réteg", inset: "belső", color: "Szín", blur: "Elmosás", spread: "Terítés",
      kinds: { docs: "Dokumentum", css: "Stíluslap", js: "Szkript", data: "Adatfájl", fonts: "Betű", images: "Kép", other: "Fájl" },
      kindGroups: { docs: "Dokumentumok", css: "Stíluslapok", js: "Szkriptek", data: "Adatok", fonts: "Betűk", images: "Képek", other: "Egyéb fájlok" },
      folders: "Mappák", folder: "Mappa", fileCount: function (n) { return n + " fájl"; }, openFolder: "Mappa megnyitása", showFiles: "Megjelenítés a Fájlokban",
      stale: "Ez az oldal által utoljára betöltött verzió másolata. Egy újabb mentés itt még nem biztos, hogy látszik.",
      noFilePreview: "Ehhez a fájlhoz nincs előnézet.", fontTooBig: "Legfeljebb 8 MB-os betűfájl (woff2, woff, ttf, otf)",
      askHermes: "Kérdezd Hermest", fixHermes: "Javítsa Hermes", comment: "Megjegyzés", hero: "Nyitókép", guideline: "Irányelvek", noGuide: "Még nincsenek irányelvek.",
     
      gGeneral: "Általános", gText: "Szöveg", numbers: "Számozott lista", zoomIn: "Nagyobb", zoomOut: "Kisebb", zoom100: "Eredeti méret (100%)", undo: "Visszavonás", redo: "Újra", find: "Keresés", tokenMenu: "Token menüje", close: "Bezárás",
      removed: function (n) { return n + " törölve"; }, deletedGroup: function (n) { return n + " törölve"; },
      delGroupSure: function (g, n) { return "Törlöd: " + g + ", " + n + " tokennel?"; },
      delGroupWhy: "Kikerülnek a tokens.json-ból; a máshol rájuk mutató aliasok megtartják az értéküket. A Visszavonás visszahozza a csoportot.",
      delSetWhy: "A fájljai kikerülnek ebből a design systemből. A Visszavonás visszahozza a készletet.",
      nameEmpty: "A tokennek kell név.", nameBad: function (n) { return "„" + n + "” nem tokennév: betű, szám, . _ és - lehet, legfeljebb 64."; },
      nameTaken: function (n) { return "„" + n + "” már létezik."; }, negative: function (n) { return "A mínuszjel kimaradt: " + n + " nem lehet negatív."; },
      sizeNeeded: "A stílusnak kell méret.",
      copyValue: "Érték másolása", ownValue: function (t) { return t + ": saját érték"; }, newGroup: "Új csoport…", noGroup: "Csoport nélkül",
      letterSpacing: "Betűköz", unit: "Egység", renameGroup: "Csoport átnevezése", offsetX: "X eltolás", offsetY: "Y eltolás", opacity: "Átlátszatlanság",
      layerCount: function (n) { return n + " réteg"; }, pageTag: "oldal", goTo: function (s) { return "Ugrás: " + s; },
      createSet: "Készlet létrehozása", chooseFiles: "Fájlok kiválasztása…", dropHere: "Húzd ide a képeket", delSet: "Készlet törlése",
      delSetSure: function (g, n) { return "Törlöd: " + g + ", " + n + " fájllal?"; },
      newColor: "Új szín", newToken: function (f) { return "Új token: " + f.toLowerCase(); }, newStyle: "Új betűstílus",
      group: "Csoport", groupName: "Csoport neve", groupHint: "pl. brand", colorName: "Szín neve", colorHint: "pl. brand-500", tokenHint: "pl. space-7", shadowHint: "pl. shadow-md", newShadow: "Új árnyék",
      usageHint: "Nem kötelező — mikor használja egy terv?", savedAs: function (n) { return "Így mentődik: " + n; },
      notColor: function (v) { return "„" + v + "” nem szín."; }, hardOn: function (g) { return "nehezen olvasható ezen: " + g; }, goodContrast: "Jó kontraszt", poorContrast: "Gyenge kontraszt",
      set: "Készlet", setName: "Készlet neve", setHint: "pl. Logók", newSetOption: "Új készlet…", styleName: "Stílus neve", styleHint: "pl. body-small",
      textStyle: "Szöveg", sampleText: "Mintaszöveg", findFamily: "Család keresése", thisSystem: "Ez a rendszer", allFonts: "Minden betűtípus", inheritFamily: "Örökölt",
      weights: ["Hajszál", "Extra vékony", "Vékony", "Normál", "Közepes", "Félkövér", "Félkövér+", "Extra kövér", "Fekete"], noFonts: "Még nincsenek betűfájlok.",
      saturation: "Telítettség és fényerő", hue: "Színárnyalat", eyedropper: "Szín a képernyőről", textOrAlias: "Szöveg vagy alias",
      body: "Törzsszöveg", heading: "Címsor", subheading: "Alcím", bold: "Félkövér", italic: "Dőlt", list: "Felsorolás", link: "Hivatkozás",
      themesHere: "A rendszer témái", shownIn: function (s) { return "Itt látszik: " + s; },
      asText: "Ez a szöveg olyan Markdownt használ, amit a helyben szerkesztés nem tud megtartani, ezért szövegként nyílik meg.", clickToEdit: "Kattints a szövegként szerkesztéshez",
      mdHint: "Markdown-rövidítések (# címsor, - lista) · jelölj ki szöveget a formázáshoz · Ctrl+/ az összes billentyűparancshoz",
      famAsk: { spacing: "Kérj Hermestől térközskálát, vagy add hozzá magad a lépéseket.", radius: "Kérj Hermestől lekerekítéseket, vagy add hozzá őket magad.",
        shadow: "Kérj Hermestől árnyékskálát, szintenként egy árnyékkal minden témában, vagy add hozzá őket magad.", other: function (f) { return "Kérj Hermestől tokeneket (" + f.toLowerCase() + "), vagy add hozzá őket magad."; } },
      famNone: { spacing: "Még nincsenek térközök.", radius: "Még nincsenek lekerekítések.", shadow: "Még nincsenek árnyékok.", other: "Itt még nincs semmi." },
      asks: { colors: "Kérj Hermestől palettát (felületek, szöveg, kitöltések, keretek), témánként egy értékkel, vagy add hozzá magad a színeket.", type: "Kérj Hermestől betűskálát, vagy adj hozzá stílusokat és tölts fel betűket magad.",
        components: "Kérd Hermestől a rendszer komponenseit, mindegyiket élő előnézettel és irányelvekkel.", assets: "Kérj Hermestől logókat, jeleket és képeket, vagy húzz fájlokat bárhová az oldalon.",
        readme: "Kérd Hermestől a brand bookot: hangvétel, alapok, mikor mit használj." },
      empty: { colors: "Még nincsenek színek.", type: "Még nincsenek betűstílusok.", components: "Még nincsenek komponensek.", assets: "Még nincsenek fájlok." } }
  }, L);

  function stem(n) { var m = /^(.+?)[-_.][^-_.]+$/.exec(n); return m ? m[1] : n; }
  /** A colour's group: the one the New color dialog gave it ("group" in tokens.json), else its name's stem. */
  function groupOf(t) { return t.raw && typeof t.raw.group === "string" && t.raw.group ? t.raw.group : stem(t.name); }
  function stemRuns(list) {
    var runs = [];
    list.forEach(function (t) {
      var s = groupOf(t), r = runs[runs.length - 1];
      if (r && r.stem === s) r.items.push(t); else runs.push({ stem: s, items: [t], named: !!(t.raw && t.raw.group) });
    });
    // Neighbouring single tokens share one unlabelled run (one given its group keeps it).
    var out = [];
    runs.forEach(function (r) {
      var p = out[out.length - 1], loose = r.items.length === 1 && !r.named;
      if (loose && p && p.loose) p.items = p.items.concat(r.items);
      else out.push(loose ? { stem: "", loose: true, items: r.items } : r);
    });
    return out;
  }

  // ---- asking Hermes
  var CAN_ASK = !C.thumb && !!(window.hermes && window.hermes.send);
  /** A request the page words itself: staged in the artifact's chat, the user sends it. */
  function askHermes(text) {
    window.hermes.send(text).then(null, function (e) { kit.toast(String(e && e.message || e), 0, "error"); });
  }
  // The pill at the page's foot: the host's composer, about what is selected, the file or the section in view.
  var askPill = CAN_ASK ? h("button", { type: "button", "class": "ds-ask", "data-comment-off": "", html: kit.icon("sparkle") + "<span>" + kit.esc(X.askHermes) + "</span>", onclick: openAsk }) : null;
  if (askPill) document.body.appendChild(askPill);
  function openAsk() {
    var about = state.files ? { file: chosenFile() } : { section: state.section }, item = navItems().filter(function (x) { return x.id === state.section; })[0];
    if (!state.files && state.sel) about.selected = state.sel;
    closePop();
    window.hermes.askHere({ label: about.file || (about.selected ? about.selected.name : item ? item.title : ""), data: about })
      .catch(function (e) { kit.toast(String(e && e.message || e), 0, "error"); });
  }

  // ---- small shared controls
  function iconBtn(name, label, fn, extra) {
    return h("button", { type: "button", "class": "ds-ib" + (extra ? " " + extra : ""), title: label, "aria-label": label, html: kit.icon(name), onclick: fn });
  }
  // ---- comments: the host opens its comment form on an anchor the page resolves later (showAnchor)
  // Anchors: token:<family>/<name>, style:<name>, component:<Name>, asset:<Group>/<file>, section:<file>[#<slug>].
  var CAN_COMMENT = !C.thumb && !!(window.hermes && window.hermes.comment);
  /** The Comment item of a row's menu. text: what the row says; label: "Colors · ink". */
  function commentItem(row, text, label) {
    return CAN_COMMENT ? { label: X.comment, keys: "Ctrl+Alt+M", onClick: function () {
      window.hermes.comment({ selector: row.getAttribute("data-ds-anchor"), text: String(text || "").replace(/\s+/g, " ").trim().slice(0, 200), label: String(label).slice(0, 40) }, row);
    } } : null;
  }
  function lettersOf(text) { return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ""); }
  /** Where q of a Markdown line stands in the words drawn from it: a Range, or null. Compared by letters and digits
   *  only, which marks, table bars and line ends do not change; of the same words more than once, the one that has as
   *  many before it as the line has in the text before it. */
  function lineIn(art, before, line, q) {
    if (!art) return null;
    var drawnText = "", places = [], walker = document.createTreeWalker(art, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      var offset = 0;
      Array.from(walker.currentNode.data).forEach(function (letter) {
        var place = { node: walker.currentNode, from: offset, to: offset += letter.length };
        lettersOf(letter).split("").forEach(function (unit) { drawnText += unit; places.push(place); });
      });
    }
    var lineText = lettersOf(dsLogic.mdWords(line)), sought = lettersOf(q), textBefore = lettersOf(dsLogic.mdWords(before));
    var inLine = Math.max(0, lineText.indexOf(sought));
    // the whole line; where it is not drawn as it stands (a reference link, an entity), what was sought alone
    var found = [{ words: lineText, skip: inLine }, { words: sought, skip: 0 }].map(function (x) {
      if (!x.words) return -1;
      var at = drawnText.indexOf(x.words);
      for (var n = textBefore.split(x.words).length - 1; n > 0 && at >= 0; n--) at = drawnText.indexOf(x.words, at + x.words.length);
      return at < 0 ? -1 : at + x.skip;
    }).filter(function (at) { return at >= 0; })[0];
    if (found === undefined) return null;
    var range = document.createRange(), last = places[Math.min(places.length, found + Math.max(1, sought.length)) - 1];
    range.setStart(places[found].node, places[found].from); range.setEnd(last.node, last.to);
    return range;
  }
  /** Bring an anchor's part into view. wordsIn(card), for a search hit: the Range of its words, shown instead. */
  function showAnchor(sel, wordsIn) {
    var m = /^(token|style|component|asset|section):(.+)$/.exec(sel), sec = null;
    if (!m) return;
    if (m[1] === "token") { var fam = m[2].split("/")[0]; sec = fam === "color" ? "colors" : "fam:" + fam; }
    else if (m[1] === "style") sec = "type";
    else if (m[1] === "component") sec = "components";
    else if (m[1] === "asset") sec = "assets";
    else { var file = m[2].split("#")[0]; sec = file === "README.md" ? "overview" : "md:" + file; }
    if (!navItems().some(function (x) { return x.id === sec; })) return;
    if (state.files) { state.files = false; drawFiles(); markNav(); }
    drawAll();
    var find = function (s) { return [].filter.call(main.querySelectorAll("[data-ds-anchor]"), function (n) { return n.getAttribute("data-ds-anchor") === s; })[0]; };
    var el = find(sel) || (m[1] === "section" ? find("section:" + m[2].split("#")[0]) : null);
    if (!el) return;
    var words = wordsIn && wordsIn(sectionCard(sec));
    if (words) {
      var box = words.getBoundingClientRect();
      window.scrollBy({ top: (box.top + box.bottom - innerHeight) / 2, behavior: "smooth" });
      el = words.startContainer.parentElement.closest("p, li, tr, pre, h1, h2, h3, h4, h5, h6") || el;
    } else el.scrollIntoView({ block: "center", behavior: "smooth" });
    el.classList.remove("ds-flash"); void el.offsetWidth; el.classList.add("ds-flash");
  }
  // The host's comment pick on a part with an anchor (a token's row, a type style, a component): the comment is
  // on that anchor (showAnchor finds it again), titled with its name, its pin beside what was pressed: the control
  // in it the pick outlined (a swatch, a value; V6j: the swatch's pin 662 px off at the row's end), else the row.
  var dsPicking = false;
  window.addEventListener("click", function (e) {
    if (!dsPicking || !CAN_COMMENT) return;
    var el = e.target.closest && e.target.closest("[data-ds-anchor]");
    if (!el || e.target.closest("[data-comment-off]")) return; // the page's own controls by it: no part (bridge.js off)
    e.preventDefault(); e.stopImmediatePropagation();
    var a = el.getAttribute("data-ds-anchor"), name = el.getAttribute("data-token") || el.getAttribute("data-component") || a.replace(/^[a-z]+:/, "").split("/").pop();
    var part = e.target.closest("button, input, select, textarea, a[href]");
    // a section's heading (a page's own, or one in its words): titled by its words, its pin by them, not by the
    // file's name and the heading's whole bar (V6l: "README.md", the pin 99 px off the heading)
    var head = /^section:/.test(a) ? (/^H\d$/.test(el.tagName) ? el : el.querySelector("h1, h2, h3, h4")) : null;
    if (head) name = [].filter.call(head.childNodes, function (n) { return n.nodeType === 3; }).map(function (n) { return n.nodeValue; }).join("").trim() || name;
    window.hermes.comment({ selector: a, text: String(el.innerText || el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 200), label: String(name).slice(0, 40) }, part && el.contains(part) ? part : head || el);
  }, true);
  if (CAN_COMMENT && window.hermes.on) {
    window.hermes.on("comment-mode", function (d) { dsPicking = !!(d && d.on); });
    // A comment's anchor clicked in the host: show that row or heading.
    window.hermes.on("flash", function (d) { showAnchor(String(d && d.selector || "")); });
    // A part with an open thread (a token's row, a section's heading): its numbered mark by it while it is shown.
    if (window.hermes.locate) window.hermes.locate(function (sel) {
      return /^(token|style|component|asset|section):/.test(sel) ? { el: main, box: function () {
        var n = [].filter.call(main.querySelectorAll("[data-ds-anchor]"), function (x) { return x.getAttribute("data-ds-anchor") === sel; })[0];
        if (!n || !n.getClientRects().length) return null;
        var q = n.getBoundingClientRect(); return { x: q.left, y: q.top, w: q.width, h: q.height, el: n };
      } } : null;
    });
  }
  function copyText(s) { kit.copy(s).then(function () { kit.toast(X.copied + ": " + s, 0, "success"); }, function () {}); }
  // One popover at a time: Escape (wherever the focus is) or a press outside closes it, unsaved; the press then
  // acts as usual (a nav item opens at once); focus goes back to what opened it.
  // onClose(how) is told how it closed: "escape", or anything else (a press outside, Enter, another popover).
  var pop = null, popAnchor = null, popKeyed = false, popDone = null;
  function closePop(how) {
    if (!pop) return;
    var back = pop.contains(document.activeElement) ? popAnchor : null, done = popDone;
    popSized.disconnect();
    pop.remove(); pop = null; popAnchor = null; popDone = null;
    document.removeEventListener("pointerdown", popOut, true);
    document.removeEventListener("keydown", popKey, true);
    if (back && back.isConnected) kit.focusBack(back, popKeyed);
    if (done) done(how);
  }
  // Below its opener if it fits, else above, else clamped into the frame; placed again whenever its height
  // changes (a colour's verdict and alias rows come after it opens).
  function placePop() {
    if (!pop || !popAnchor) return;
    var r = popAnchor.getBoundingClientRect(), at = dsLogic.placeBeside(r, pop.offsetWidth, pop.offsetHeight, innerWidth, innerHeight);
    pop.style.top = at.top + "px"; pop.style.left = at.left + "px";
  }
  var popSized = new ResizeObserver(placePop);
  function popOut(e) { if (pop && !pop.contains(e.target)) closePop("outside"); }
  function popKey(e) {
    if (e.key !== "Escape" || !pop) return;
    e.preventDefault(); e.stopPropagation();
    var opener = popAnchor;
    closePop("escape");
    if (opener && opener.isConnected) kit.focusBack(opener, popKeyed);
  }
  function popover(anchor, kids, cls, onClose) {
    var keyed = kit.openedByKeys(anchor);
    closePop();
    pop = h("div", { "class": "ds-pop" + (cls ? " " + cls : ""), role: "dialog" }, kids);
    popAnchor = anchor; popKeyed = keyed; popDone = onClose || null;
    document.body.appendChild(pop);
    popSized.observe(pop);
    setTimeout(function () { document.addEventListener("pointerdown", popOut, true); }, 0);
    document.addEventListener("keydown", popKey, true);
    tellEditing();
    return pop;
  }
  /** A popover's title row: its icon, its words, its tools, a close. */
  function popHead(icon, title, tools) {
    return h("div", { "class": "ds-pop-h" }, [icon ? h("span", { "class": "ds-nav-ic", html: kit.icon(icon) }) : null, h("strong", { text: title })].concat((tools || []).filter(Boolean), [iconBtn("close", X.close, function () { closePop(); })]));
  }
  // A field of a row shows a value (setField) and is repainted while the page is edited elsewhere: never under words
  // typed in it and not put in yet. Enter puts them in, Escape shows the value again.
  function setField(inp, value) {
    var typed = inp === document.activeElement && inp.value !== inp.dsShown;
    inp.dsShown = value;
    if (!typed && inp.value !== value) inp.value = value;
  }
  function cellField(attrs, commit) {
    var inp = h("input", Object.assign({ type: "text", "class": "ds-cin", spellcheck: "false" }, attrs));
    inp.addEventListener("keydown", function (e) {
      if (e.key === "Enter") inp.blur();
      if (e.key === "Escape") { inp.value = inp.dsShown; inp.blur(); }
    });
    inp.dsCommit = function () { if (inp.value.trim() !== inp.dsShown) commit(inp.value.trim()); };
    inp.addEventListener("change", inp.dsCommit);
    return inp;
  }
  function themeName(id) { var t = S.m.themes.filter(function (x) { return x.id === id; })[0]; return t ? t.name : id; }
  function multiTheme() { return S.m.themes.length > 1 && !S.m.themes[0].implicit; }
  function ownValue(raw, tid) {
    var v = raw ? raw.value : null;
    if (v && typeof v === "object") {
      for (var k in v) if (k.toLowerCase() === tid && v[k] != null) return String(v[k]);
      return "";
    }
    return tid === S.m.first ? (v == null ? "" : String(v)) : "";
  }

  // ---- token edits (each a save of tokens.json; refused when the page would drop a value)
  function cleanKey(n) { return String(n || "").replace(/^(--|\.)/, ""); }
  function saveTokens(next, note, more) {
    var before = {};
    S.compiled.problems.forEach(function (p) { before[p.family + "\n" + p.name + "\n" + p.reason] = 1; });
    var fresh = dsKit.compile(next, { fonts: false }).problems.filter(function (p) { return !before[p.family + "\n" + p.name + "\n" + p.reason]; });
    if (fresh.length) return refused(T.wouldDrop + fresh.map(function (p) { return (p.name ? p.name + ": " : "") + p.reason; }).join("; "));
    var sent = saveFiles(Object.assign({ "tokens.json": tokensText(next) }, more || {}), note);
    if (!trying) render();
    return sent;
  }
  /** An edit that can't be: said, and the fields show again what is stored. */
  function refused(why) {
    if (trying) return Promise.resolve(false);
    kit.toast(why, 0, "error");
    main.querySelectorAll(".ds-cin").forEach(function (inp) { if (inp.dsShown != null) inp.value = inp.dsShown; });
    return Promise.resolve(false);
  }
  /** Why a new name can't be taken (empty, bad characters, used by any token or style), or null. */
  function nameError(n) {
    var p = dsLogic.newTokenProblem({ name: n, taken: allNames(), value: "-" });
    return p === "empty" ? X.nameEmpty : p === "bad" ? X.nameBad(n) : p === "taken" ? X.nameTaken(n) : null;
  }
  function editToken(fam, name, fn, note) {
    var next = JSON.parse(JSON.stringify(S.tokens || {}));
    var list = next[fam] && Array.isArray(next[fam].tokens) ? next[fam].tokens : [];
    var entry = list.filter(function (t) { return t && cleanKey(t.name) === name; })[0];
    var err = entry ? fn(entry, next) : T.notSaved;
    return err ? refused(err) : saveTokens(next, note);
  }
  // A theme's own value set to inherit, kept for this page's life: "own value" again brings it back.
  var droppedOwn = {};
  function droppedKey(fam, t, tid) { return fam + "\n" + t.name + "\n" + tid; }
  function setThemed(fam, t, tid, v) {
    return editToken(fam, t.name, function (e) {
      if (!multiTheme()) { if (!v) return X.needValue; e.value = v; return; }
      var val = {};
      if (e.value && typeof e.value === "object") Object.keys(e.value).forEach(function (k) { val[k.toLowerCase() === tid ? tid : k] = e.value[k]; });
      else if (e.value != null && e.value !== "") val[S.m.first] = e.value;
      if (v) val[tid] = v;
      else {
        if (tid === S.m.first) return X.needValue;
        if (val[tid] != null && val[tid] !== "") droppedOwn[droppedKey(fam, t, tid)] = String(val[tid]);
        delete val[tid];
      }
      e.value = val;
    }, "edited " + fam + " token " + t.name + (multiTheme() ? " (" + tid + ")" : ""));
  }
  function setUsage(fam, t, v) {
    if (fam === "type") return editStyle(t.name, function (s) { if (v) s.usage = v; else delete s.usage; }, "edited usage of " + t.name);
    return editToken(fam, t.name, function (e) { if (v) e.usage = v; else delete e.usage; }, "edited usage of " + t.name);
  }
  function allNames() {
    var all = S.m.colors.map(function (c) { return c.name; });
    S.m.families.forEach(function (f) { f.tokens.forEach(function (t) { all.push(t.name); }); });
    S.m.type.groups.forEach(function (g) { g.styles.forEach(function (s) { all.push(s.name); }); });
    return all;
  }
  function swapAlias(v, from, to) {
    if (typeof v === "string") return v.split("{" + from + "}").join("{" + to + "}");
    if (Array.isArray(v)) return v.map(function (x) { return swapAlias(x, from, to); });
    if (v && typeof v === "object") { var o = {}; Object.keys(v).forEach(function (k) { o[k] = swapAlias(v[k], from, to); }); return o; }
    return v;
  }
  /** The brand book's backticked mentions of a token (`ink`, `--ink`, `var(--ink)`, `.body`) renamed: whole mentions only. */
  function renameMentions(text, from, to) {
    var forms = {};
    ["", "--", "."].forEach(function (pre) { forms[pre + from] = pre + to; });
    forms["var(--" + from + ")"] = "var(--" + to + ")";
    return text.replace(/`([^`\n]+)`/g, function (all, inner) { return Object.prototype.hasOwnProperty.call(forms, inner) ? "`" + forms[inner] + "`" : all; });
  }
  function renameToken(fam, from, to) {
    var bad = nameError(to);
    if (bad) { kit.toast(bad, 0, "error"); return; }
    if (!trying) saveProse(); // the brand book's mentions are renamed in what it says now
    var next = JSON.parse(JSON.stringify(S.tokens || {})), hit = false;
    function ren(t) { if (t && cleanKey(t.name) === from && !hit) { hit = true; t.name = String(t.name).replace(from, to); } }
    if (fam === "type") ((next.type && next.type.groups) || []).forEach(function (g) { (g.styles || []).forEach(ren); });
    else ((next[fam] && next[fam].tokens) || []).forEach(ren);
    if (!hit) return;
    next = swapAlias(next, from, to);
    var docs = {};
    ["README.md"].concat(S.sections.map(function (s) { return s.path; }).filter(function (p) { return SAVABLE_MD.test(p); })).forEach(function (p) {
      var t = kit.fileText(p), r = t == null ? null : renameMentions(t, from, to);
      if (r != null && r !== t) docs[p] = r;
    });
    if (!trying) state.sel = { kind: "token", family: fam, name: to };
    saveTokens(next, "renamed " + fam + " token " + from + " to " + to, docs);
  }
  function aliasTarget(v) { var m = /^\{([^{}]+)\}$/.exec(String(v == null ? "" : v).trim()); return m ? cleanKey(m[1]) : null; }
  /** Colours that alias the ones going away keep what they showed: their literal value in each theme that read it. */
  function resolveAliasesTo(next, names) {
    ((next.color && next.color.tokens) || []).forEach(function (t) {
      var name = cleanKey(t && t.name);
      if (!t || names.indexOf(name) >= 0) return;
      var gone = function (v) { var a = aliasTarget(v); return !!a && names.indexOf(a) >= 0; };
      var firstGone = gone(ownValue(t, S.m.first));
      if (!multiTheme()) { if (firstGone) t.value = S.m.resolve(name, S.m.first) || t.value; return; }
      var val = {}, touched = false;
      if (t.value && typeof t.value === "object") Object.keys(t.value).forEach(function (k) { val[k.toLowerCase()] = t.value[k]; });
      else if (t.value != null && t.value !== "") val[S.m.first] = t.value;
      S.m.themes.forEach(function (th) {
        var own = val[th.id];
        if (own != null && own !== "" ? gone(own) : firstGone) { val[th.id] = S.m.resolve(name, th.id) || own; touched = true; }
      });
      if (touched) t.value = val; // a colour that aliases none of them keeps its value as written
    });
  }
  function removeTokens(fam, names, note, done) {
    var next = JSON.parse(JSON.stringify(S.tokens || {}));
    if (fam === "color") resolveAliasesTo(next, names);
    if (fam === "type" && next.type && Array.isArray(next.type.groups)) next.type.groups = next.type.groups.filter(function (g) {
      var had = (g.styles || []).length;
      g.styles = (g.styles || []).filter(function (s) { return names.indexOf(cleanKey(s && s.name)) < 0; });
      return !had || g.styles.length; // a group whose every style went goes too
    });
    else if (next[fam] && Array.isArray(next[fam].tokens)) next[fam].tokens = next[fam].tokens.filter(function (t) { return names.indexOf(cleanKey(t && t.name)) < 0; });
    state.sel = null;
    return saveTokens(next, note).then(function (ok) { if (ok) undoToast(done || X.removed(names.join(", "))); return ok; });
  }
  function aliasOf(fam, t) {
    var v = t.raw && t.raw.value, out = null;
    (v && typeof v === "object" ? Object.keys(v).map(function (k) { return v[k]; }) : [v]).forEach(function (x) {
      var m = /^\{([^}]+)\}$/.exec(String(x == null ? "" : x).trim()); if (m && !out) out = m[1];
    });
    return out;
  }
  function goToken(name) {
    var sec = null, fam = null;
    if (S.m.colors.some(function (c) { return c.name === name; })) { sec = "colors"; fam = "color"; }
    S.m.families.forEach(function (f) { if (!sec && f.tokens.some(function (t) { return t.name === name; })) { sec = "fam:" + f.key; fam = f.key; } });
    if (!sec) return;
    state.sel = { kind: "token", family: fam, name: name };
    goRow(sec, name);
  }

  // ---- the parts every token row has: its name, the usage note, its delete, its menu. p: the row's part (p.of: the token)
  /** A token's row: cells(p) between its name and its tools, th: each one's column (a narrow page shows it over the cell). */
  function tokenRow(fam, t, th, sig, cells) {
    return part("row:" + fam + ":" + t.name, sig, function (p) {
      var name = h("code", { text: t.name });
      var tr = h("tr", { "class": "ds-row", "data-token": t.name, "data-ds-anchor": (fam === "type" ? "style:" : "token:" + fam + "/") + t.name }, [h("td", { "class": "ds-cname" }, [h("span", { "class": "ds-tname" }, [name])])]);
      cells(p).forEach(function (c, i) { tr.appendChild(h("td", { "class": fam === "type" ? "ds-tprev" : null, "data-th": th[i].text }, [].concat(c))); });
      tr.appendChild(h("td", { "class": "ds-act" }, [usageBtn(fam, p), S.editable ? iconBtn("trash", T.del, function () { removeTokens(fam, [t.name], "removed " + fam + " token " + t.name); }, "ds-row-del") : null]));
      tr.dsMenu = function () { return tokenMenu(fam, p, tr, name); };
      return tr;
    }, t);
  }
  /** The name as a field in its place: Enter or a press elsewhere renames, Escape leaves it. */
  function startRename(fam, was, name) {
    var inp = h("input", { type: "text", "class": "ds-cin", value: was, spellcheck: "false", "aria-label": X.rename }), done = false;
    inp.dsCommit = function () { var to = cleanKey(inp.value.trim()); if (to && to !== was) renameToken(fam, was, to); };
    function end(rename) {
      if (done) return;
      done = true;
      inp.replaceWith(name);
      if (rename) inp.dsCommit();
    }
    inp.addEventListener("keydown", function (e) { if (e.key === "Enter") end(true); if (e.key === "Escape") { e.stopPropagation(); end(false); } });
    inp.addEventListener("blur", function () { end(true); });
    name.replaceWith(inp);
    inp.focus(); inp.select();
  }
  function usageBtn(fam, p) {
    var b = iconBtn("notes", "", function () {
      var t = p.of, was = t.usage || "";
      if (!S.editable) { popover(b, [popHead("notes", X.usageNotes), h("p", { text: was })]); return; }
      var ta = h("textarea", { "class": "ds-note-in", rows: "3", placeholder: X.usageHint, "aria-label": X.usageNotes });
      ta.value = was;
      var clear = was ? iconBtn("trash", X.clearNote, function () { ta.value = ""; closePop(); }) : null;
      popover(b, [popHead("notes", X.usageNotes, [clear]), ta], "", function (how) {
        var now = ta.value.trim();
        if (how !== "escape" && now !== was) setUsage(fam, t, now);
      });
      setTimeout(function () { ta.focus(); }, 0);
    });
    p.paints.push(function (t) {
      var label = t.usage || X.addUsage;
      b.classList.toggle("has", !!t.usage); b.hidden = !t.usage && !S.editable;
      b.title = label; b.setAttribute("aria-label", label);
    });
    return b;
  }
  /** A token's value as it reads in the current theme (a style: its size), for Copy value. */
  function shownValue(fam, t) {
    if (fam === "color") return S.m.resolve(t.name, state.theme) || ownValue(t.raw, S.m.first);
    if (fam === "shadow") return S.m.shadow(t, state.theme) || "";
    if (fam === "type") return [t.fontSize, t.lineHeight].filter(Boolean).join(" / ");
    return String(t.value == null ? "" : t.value);
  }
  // A row's menu (a right-click on it, a long press, Shift+F10 in it): per theme inherit or an own value, rename, copy,
  // comment, delete (no question: the toast's Undo brings it back).
  function tokenMenu(fam, p, row, name) {
    var t = p.of, items = [{ hint: t.name }], section = fam === "color" ? T.colors : fam === "type" ? T.type : T.fam[fam] || fam;
    if (S.editable && (fam === "color" || fam === "shadow") && multiTheme()) S.m.themes.slice(1).forEach(function (th) {
      if (ownValue(t.raw, th.id)) items.push({ label: X.inherit(themeName(S.m.first), th.name), onClick: function () { setThemed(fam, t, th.id, ""); } });
      else items.push({ label: X.ownValue(th.name), onClick: function () {
        setThemed(fam, t, th.id, droppedOwn[droppedKey(fam, t, th.id)] || (fam === "color" ? S.m.resolve(t.name, th.id) : S.m.shadow(t, th.id) || "none"));
      } });
    });
    if (S.editable) items.push({ label: X.rename, onClick: function () { startRename(fam, t.name, name); } });
    var value = shownValue(fam, t), alias = fam !== "type" && aliasOf(fam, t);
    if (value) items.push({ label: X.copyValue, onClick: function () { copyText(value); } });
    if (alias) items.push({ label: X.goTo(alias), onClick: function () { goToken(alias); } });
    items.push(commentItem(row, t.name + (value ? ": " + value : "") + (t.usage ? " — " + t.usage : ""), section + " · " + t.name));
    if (S.editable) items.push({ sep: true }, { label: T.del, onClick: function () { removeTokens(fam, [t.name], "removed " + fam + " token " + t.name); } });
    return items;
  }
  /** Opens a row's menu, at the pointer or (a key) under where the focus is. */
  function openRowMenu(e, byKey) {
    var row = e.target.closest && e.target.closest("tr.ds-row"), from = document.activeElement;
    if (!row || !row.dsMenu || !byKey && e.target.closest("input, textarea, select")) return; // a field has the browser's own
    e.preventDefault();
    if (byKey) { kit.menu(e.target, row.dsMenu()); return; }
    kit.menu({ getBoundingClientRect: function () { return { left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY, width: 0, height: 0 }; },
      focus: function (o) { if (from && from.isConnected) from.focus(o); } }, row.dsMenu());
  }
  main.addEventListener("contextmenu", function (e) { openRowMenu(e, false); });
  main.addEventListener("keydown", function (e) { if (e.key === "F10" && e.shiftKey || e.key === "ContextMenu") openRowMenu(e, true); });
  // The row the person is in is what Hermes is told is selected.
  main.addEventListener("focusin", function (e) {
    var row = e.target.closest("tr.ds-row"), anchor = row && row.getAttribute("data-ds-anchor") || "";
    if (row && row.hasAttribute("data-token")) state.sel = { kind: "token", family: anchor.slice(0, 6) === "style:" ? "type" : anchor.slice(6).split("/")[0], name: row.getAttribute("data-token") };
    else if (row && row.hasAttribute("data-component")) state.sel = { kind: "component", name: row.getAttribute("data-component") };
    else return;
    sendView();
  });
  /** A table of rows, edge to edge in its card. */
  function table(key, cls, cols, rows) {
    var wrap = box(key + "/wrap", "div", { "class": "ds-table-wrap" }, [box(key + "/table", "table", { "class": "ds-table" + (cls ? " " + cls : "") }, [
      made(key + "/head", cols.map(function (c) { return c.text; }).join("\n"), function () { return tableHead([{ text: T.name, cls: "ds-th-name" }].concat(cols, [{ cls: "ds-th-act" }])); }),
      box(key + "/body", "tbody", {}, rows)])]);
    wrap.style.setProperty("--rows", rows.length); // its height while it is out of sight and not laid out (ds.css)
    return wrap;
  }
  /** A group: its title with its tools (of: what they work on now), then what it holds. */
  function group(key, title, of, tools, kids) {
    return box("group:" + key, "section", { "class": "ds-group" }, [title ? part("grouphead:" + key + "\n" + title, "", function (p) {
      return h("div", { "class": "ds-head ds-h2row", "data-comment-off": "" }, [h("h2", { "class": "ds-h2", text: title })].concat(S.editable ? tools(p) : []));
    }, of) : null].concat(kids));
  }

  // ---- colour, read the way the browser paints it
  var cvs = document.createElement("canvas"); cvs.width = cvs.height = 1;
  var cx = null; try { cx = cvs.getContext("2d", { willReadFrequently: true }); } catch (e) { cx = null; }
  var rgbaMemo = {};
  function rgba(c) {
    if (!c || !cx) return null;
    if (rgbaMemo[c] !== undefined) return rgbaMemo[c];
    var out = null;
    cx.fillStyle = "#000"; cx.fillStyle = String(c); var a = cx.fillStyle;
    cx.fillStyle = "#fff"; cx.fillStyle = String(c);
    if (a === cx.fillStyle) {
      cx.clearRect(0, 0, 1, 1); cx.fillRect(0, 0, 1, 1);
      var d = cx.getImageData(0, 0, 1, 1).data; out = [d[0], d[1], d[2], d[3] / 255];
    }
    return (rgbaMemo[c] = out);
  }
  function over(fg, bg) { var a = fg[3]; return [fg[0] * a + bg[0] * (1 - a), fg[1] * a + bg[1] * (1 - a), fg[2] * a + bg[2] * (1 - a), 1]; }
  function lin(v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
  function lum(c) { return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]); }
  function ratio(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  function hex(c) { return "#" + c.slice(0, 3).map(function (v) { var s = Math.round(Math.max(0, Math.min(255, v))).toString(16); return s.length < 2 ? "0" + s : s; }).join(""); }
  function toOklab(c) {
    var r = lin(c[0]), g = lin(c[1]), b = lin(c[2]);
    var l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
      s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
  }
  function fromOklch(L, Ch, hh) {
    for (var i = 0; i < 40; i++, Ch *= 0.94) {
      var a = Ch * Math.cos(hh), b = Ch * Math.sin(hh);
      var l = Math.pow(L + 0.3963377774 * a + 0.2158037573 * b, 3), m = Math.pow(L - 0.1055613458 * a - 0.0638541728 * b, 3),
        s = Math.pow(L - 0.0894841775 * a - 1.2914855480 * b, 3);
      var rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
        -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s];
      if (rgb.every(function (v) { return v >= -0.001 && v <= 1.001; }) || i === 39)
        return rgb.map(function (v) { v = Math.max(0, Math.min(1, v)); return 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055); }).concat([1]);
    }
  }
  /** What get(c) says of a colour, worked out once per state of the files. */
  function once(kind, c, get) {
    var known = S.memo[kind] || (S.memo[kind] = new Map());
    if (!known.has(c)) known.set(c, get(c));
    return known.get(c);
  }
  // Which colours are read (text 4.5:1, large text 3:1) or must be seen (rings, charts, icons 3:1), and on what:
  // by the name first, then by what the usage note says.
  function role(c) { return once("role", c, roleOf); }
  function roleOf(c) {
    var s = (typeof c === "string" ? c : c.name).toLowerCase(), u = typeof c === "string" ? "" : String(c.usage || "");
    if (/(^|[-_.])(chart|series|viz|dataviz|categorical|sequential|diverging)([-_.\d]|$)/.test(s)) return "charts";
    if (/(^|[-_.])(text|fg|foreground|ink|on)([-_.]|$)|^(heading|body|muted|link|label|caption|placeholder)([-_.]|$)/.test(s)) return "text";
    if (/(^|[-_.])(border|ring|outline|divider|stroke|line|rule|focus|separator|hairline)([-_.]|$)/.test(s)) return "borders";
    if (/(^|[-_.])(success|warning|warn|danger|error|info|positive|negative|critical|caution|status|primary|secondary|tertiary|accent|brand|fill|btn|button|selected|highlight|destructive)([-_.]|$)/.test(s)) return "fills";
    if (/(^|[-_.])(bg|background|surface|page|canvas|paper|ground|well|card|panel|overlay|elevated|raised|base|backdrop|scrim|sunken|popover|sheet)([-_.]|$)/.test(s)) return "surfaces";
    if (/\bcharts?\b|\bseries\b/i.test(u)) return "charts";
    if (/^\W*(page |app |screen )?(background|surface|canvas)\b|\bpage background\b/i.test(u)) return "surfaces";
    if (/^\W*((body|secondary|muted|link) )?text\b/i.test(u)) return "text";
    if (/\b(borders?|hairlines?|dividers?|rules?|outlines?|focus ring)\b/i.test(u)) return "borders";
    if (/\b(fills?|status|brand|buttons?)\b/i.test(u)) return "fills";
    return "palette";
  }
  /** The other colours a usage note names ("on bone and bone-raised"). */
  function mentioned(c) { return once("mentioned", c, namedIn); }
  function namedIn(c) {
    var u = String(c.usage || ""), out = [];
    if (!/\bon\b/i.test(u)) return out;
    // Longest names first, each struck out once found, so "bone-raised" is not also "bone".
    var longest = S.memo.longest || (S.memo.longest = S.m.colors.slice().sort(function (a, b) { return b.name.length - a.name.length; }));
    longest.forEach(function (o) {
      if (u.indexOf(o.name) < 0) return; // before a pattern is made of it: with 300 colours, 90 000 of them
      var re = new RegExp("(^|[^\\w.-])" + o.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?![\\w-])", "g");
      if (!re.test(u)) return;
      u = u.replace(re, "$1 ");
      if (o.name !== c.name) out.push(o);
    });
    return out;
  }
  function need(c) {
    var r = role(c), s = c.name.toLowerCase(), u = String(c.usage || "");
    if (r === "text") return /(large|display|heading|title|hero|xl)/.test(s) ? 3 : 4.5;
    if (/\b(text|links?)\b/i.test(u) && mentioned(c).length && !/^\W*(tag|notice)?\s*fills?\b/i.test(u)) return 4.5;
    if (r === "charts" || /(^|[-_.])(ring|focus|icon)([-_.]|$)/.test(s) || /\b3(\.0)?:1\b/.test(u)) return 3;
    // a control's edge (an input's border) must be seen: 3:1, as the guide asks
    if (r === "borders" && /(^|[-_.])(input|control|field|form)([-_.]|$)/.test(s)) return 3;
    return 0;
  }
  var WELL = /^(surface|page|background|bg|canvas|paper|ground|well)([-_.](base|default|page|primary|app|body|0|1|100))?$/i;
  var CARD = /(^|[-_.])(card|panel|raised|elevated)([-_.]|$)/i;
  /** The page's ground and its card ground, by name or usage note: what colours are read on by default. */
  function pageGrounds() { return S.memo.pageGrounds || (S.memo.pageGrounds = findGrounds()); }
  function findGrounds() {
    var well = null, card = null;
    S.m.colors.forEach(function (o) {
      if (!well && (WELL.test(o.name) || /\bpage background\b|^\W*background\b/i.test(o.usage || ""))) well = o;
      if (!card && role(o) === "surfaces" && (CARD.test(o.name) || /\bcards?\b/i.test(o.usage || ""))) card = o;
    });
    if (!well) well = S.m.colors.filter(function (o) { return role(o) === "surfaces"; })[0] || null;
    return [well, card].filter(function (g, i, a) { return g && a.indexOf(g) === i; });
  }
  /** A theme is dark when its page ground is (whatever the theme is called); with no ground, by its name. */
  function isDark(th) {
    var well = pageGrounds()[0], v = well && rgba(S.m.resolve(well.name, th));
    return v && v[3] >= 0.5 ? lum(v) < 0.18 : /dark|night|black/i.test(th);
  }
  function ground(g, th) {
    var v = rgba(S.m.resolve(g.name, th));
    return v ? { c: g, name: g.name, rgb: v[3] < 1 ? over(v, isDark(th) ? [0, 0, 0, 1] : [255, 255, 255, 1]) : v } : null;
  }
  // The grounds a colour is read on: the ones its usage note names ("on bone and bone-raised", "on a clay fill",
  // and "on-clay" is read on clay), else the page and the card.
  function grounds(th, c) {
    var named = [];
    if (c) {
      var on = /^on[-_.](.+)$/i.exec(c.name), base = on && S.m.colors.filter(function (o) { return o.name === on[1]; })[0];
      named = base ? [base] : mentioned(c);
    }
    if (!named.length) named = pageGrounds();
    var out = named.map(function (g) { return ground(g, th); }).filter(Boolean);
    if (!out.length) out.push(isDark(th) ? { name: "black", rgb: [0, 0, 0, 1] } : { name: "white", rgb: [255, 255, 255, 1] });
    return out;
  }
  function contrast(c, th) {
    var k = need(c); if (!k) return null;
    var fg = rgba(S.m.resolve(c.name, th)); if (!fg) return null;
    var worst = null;
    grounds(th, c).forEach(function (g) {
      if (g.name === c.name) return;
      var r = ratio(fg[3] < 1 ? over(fg, g.rgb) : fg, g.rgb);
      if (!worst || r < worst.r) worst = { r: r, g: g.name };
    });
    return worst ? { r: worst.r, need: k, ok: worst.r >= k - 0.005, g: worst.g } : null;
  }
  /** The nearest shade of `value` (the picker's draft) that reads on the colour's grounds in this theme. */
  function readable(c, th, value) {
    var k = need(c), fg = rgba(value);
    if (!k || !fg) return null;
    var gs = grounds(th, c).filter(function (g) { return g.name !== c.name; });
    var lab = toOklab(fg), ch = Math.sqrt(lab[1] * lab[1] + lab[2] * lab[2]), hh = Math.atan2(lab[2], lab[1]);
    var darker = gs.reduce(function (s, g) { return s + lum(g.rgb); }, 0) / gs.length > 0.18;
    for (var L = lab[0], i = 0; i < 220; i++) {
      L += darker ? -0.005 : 0.005;
      if (L < 0 || L > 1) break;
      var rgb = fromOklch(L, ch, hh);
      if (gs.every(function (g) { return ratio(rgb, g.rgb) >= k; })) return hex(rgb);
    }
    return darker ? "#000000" : "#ffffff";
  }

  // ---- Overview: the cover, then the brand book (the author's part; the part the server writes is in Files)
  function readmeParts() {
    var text = kit.fileText("README.md");
    if (text == null) return { own: null, tail: "" };
    text = text.replace(/\r\n?/g, "\n"); // one written on Windows: the generated part's rule is "\n---\n"
    var i = text.indexOf(README_MARK);
    if (i < 0) return { own: text, tail: "" };
    var cut = text.lastIndexOf("\n---\n", i), own = cut >= 0 && i - cut <= 8 ? text.slice(0, cut) : text.slice(0, i);
    // only the generated part (the server writes it for a system with no README): no brand book yet
    return { own: own.trim() ? own.replace(/\s+$/, "") + "\n" : null, tail: text.slice(i + README_MARK.length) };
  }
  function overview() {
    var out = [];
    if (S.index.lastChange && /^CI/i.test(String(S.index.lastChange.via || ""))) out.push(banner(T.ci));
    if (S.index.editing) out.push(banner(T.readOnly));
    if (S.tokensBad) out.push(banner(T.noTokens));
    if (kit.fileText("components/Cover/preview.html") != null) out.unshift(made("cover", String(S.coverIsComponent), function () { return cover() || h("div", { hidden: true }); }));
    out.push(problemsNote("all", S.compiled.problems));
    var rp = readmeParts(), heading = (/^\s*#\s+([^\n]*)/.exec(rp.own || "") || [])[1];
    function withTail(v) { return v.replace(/\s+$/, "") + "\n" + (rp.tail ? "\n---\n" + README_MARK + rp.tail : ""); }
    out.push(proseHead("README.md", heading ? heading.replace(/[`*_]/g, "").trim() : S.title, rp.own == null && S.editable && state.editing !== "README.md" ? function () {
      return [btn(T.writeReadme, "", function () { state.editing = "README.md"; render(); })];
    } : null));
    if (rp.own == null && state.editing !== "README.md") out.push(emptyNote("readme", X.asks.readme, T.noReadme));
    else out.push(prose("README.md", rp.own, S.title, withTail), proseHint("README.md"));
    return out;
  }

  // ---- Colors: a table per role (and per stem in the palette), a column per theme
  var ROLES = ["surfaces", "text", "fills", "borders", "charts", "palette"];
  function tableHead(cols) { return h("thead", {}, [h("tr", {}, cols.map(function (c) { return h("th", { "class": c.cls || null, text: c.text || "" }); }))]); }
  function themeCols() { return multiTheme() ? S.m.themes.map(function (t) { return { text: t.name }; }) : [{ text: T.value }]; }
  /** Each theme's cell of a row. cell(theme, canInherit) */
  function perTheme(cell) { return (multiTheme() ? S.m.themes : [S.m.themes[0]]).map(function (th, i) { return cell(th, multiTheme() && i > 0); }); }
  function colorView() {
    var out = [sectionHead("colors", T.colors, function () { return [addBtn(function () { newColorDialog(""); })]; }), note("colors", S.m.note), problemsNote("colors", familyProblems("color"))];
    if (!S.m.colors.length) out.push(emptyNote("colors", X.asks.colors, X.empty.colors));
    var by = Object.create(null), seen = Object.create(null);
    S.m.colors.forEach(function (c) { var r = c.raw && c.raw.group ? "palette" : role(c); (by[r] = by[r] || []).push(c); });
    ROLES.forEach(function (r) {
      if (!by[r]) return;
      if (r !== "palette") return out.push(colorGroup(r, X.roles[r], by[r], ""));
      stemRuns(by[r]).forEach(function (run) {
        var nth = seen[run.stem] = (seen[run.stem] || 0) + 1; // a stem met again further on is a group of its own
        out.push(colorGroup("palette:" + run.stem + ":" + nth, run.stem || X.roles.palette, run.items, run.stem));
      });
    });
    return out;
  }
  /** A section's Add, in its header (nothing on a page that can't save). */
  function addBtn(run) { return S.editable ? btn("+ " + X.addHere, "", run) : null; }
  // A group's tools: its delete, then its Add (the dialog, the group chosen). p.of: its tokens now
  function groupTools(fam, title, p, addNew) {
    return [iconBtn("trash", X.delGroup, function () {
      confirmDialog(X.delGroupSure(title, p.of.length), X.delGroupWhy, function () {
        removeTokens(fam, p.of.map(function (t) { return t.name; }), "removed " + fam + " group " + title, X.deletedGroup(title));
      });
    }), iconBtn("plus", X.addHere, addNew)];
  }
  function colorGroup(key, title, list, stemName) {
    var cols = themeCols();
    return group("color:" + key, title, list, function (p) { return groupTools("color", title, p, function () { newColorDialog(stemName); }); }, [table("color:" + key, "", cols, list.map(function (c) {
      var shown = perTheme(function (th) { return [ownValue(c.raw, th.id), S.m.resolve(c.name, th.id), contrast(c, th.id)]; });
      return tokenRow("color", c, cols, JSON.stringify([shown, c.usage]), function (p) { return perTheme(function (th, canInherit) { return colorCell(p, th, canInherit); }); });
    }))]);
  }
  /** A colour in a theme: one pill of the swatch (opens the picker), the value in place (a hex upper-cased, an alias as
   *  written) and its contrast; one that does not read says on what, and Hermes can be asked to fix it. */
  function colorCell(p, th, canInherit) {
    var sw = h("button", { type: "button", "class": "ds-sw", disabled: !S.editable, onclick: function () { colorPopover(sw, p.of, th); } });
    var inp = cellField({ placeholder: canInherit ? X.inherits(themeName(S.m.first)) : "", readonly: !S.editable }, function (v) { setThemed("color", p.of, th.id, v); });
    var badge = h("span", { "class": "ds-badge" }), onWhat = h("span"), ground = h("i", { "class": "ds-dot" });
    var hard = h("div", { "class": "ds-hard" }, [onWhat, ground, CAN_ASK && S.editable ? h("button", { type: "button", "class": "ds-link", text: X.fixHermes, onclick: function () {
      var c = p.of, ct = contrast(c, th.id);
      askHermes(X.ask.contrast(c.name, th.name, ct.r.toFixed(1), ct.g, ct.need));
    } }) : null]);
    p.paints.push(function (c) {
      var own = ownValue(c.raw, th.id), resolved = S.m.resolve(c.name, th.id) || "", label = c.name + " · " + th.name, ct = contrast(c, th.id);
      sw.style.setProperty("--sw", resolved || "transparent");
      sw.title = resolved; sw.setAttribute("aria-label", label); inp.setAttribute("aria-label", label);
      setField(inp, /^#[0-9a-f]{3,8}$/i.test(own) ? own.toUpperCase() : own);
      badge.hidden = !ct; hard.hidden = !ct || ct.ok;
      if (!ct) return;
      badge.className = "ds-badge " + (ct.ok ? "ok" : "bad");
      badge.textContent = (ct.ok ? "✓ " : "⚠ ") + ct.r.toFixed(1) + ":1";
      badge.title = X.against(ct.g, ct.need);
      onWhat.textContent = X.hardOn(ct.g); ground.style.background = S.m.resolve(ct.g, th.id) || ct.g;
    });
    return [h("div", { "class": "ds-pill ds-ccell" }, [sw, inp, badge]), hard];
  }
  /** The colour picker (the kit's), anchored to the swatch, with the contrast verdict and a readable shade; a text or
   *  an alias typed instead. A press outside or Enter keeps the colour, Escape drops it. */
  function colorPopover(anchor, c, t) {
    var start = rgba(S.m.resolve(c.name, t.id)) || [136, 136, 136, 1], typed = null;
    var verdict = h("div", { "class": "ds-cp-verdict" }), fix = h("button", { type: "button", "class": "ds-link", text: X.readable, hidden: true });
    var textIn = h("input", { type: "text", "class": "ds-in ds-mono", placeholder: X.textOrAlias, "aria-label": X.textOrAlias, spellcheck: "false", value: ownValue(c.raw, t.id) });
    var cp = kitColor.picker({ value: { r: start[0], g: start[1], b: start[2], a: start[3] }, labels: X, onChange: function (rgb, from) { paint(rgb, from); } });
    function current() { return typed != null ? typed : kitColor.toHex(cp.value()); }
    function paint(rgb, from) {
      if (from !== "text" && from !== "set") { typed = null; textIn.value = kitColor.toHex(rgb); }
      // the verdict on what the colour is read on (its grounds in this theme)
      var k = need(c), fg = rgba(typed != null ? typed : kitColor.toHex(rgb)), worst = null;
      if (k && fg) grounds(t.id, c).forEach(function (g) {
        if (g.name === c.name) return;
        var r = ratio(fg[3] < 1 ? over(fg, g.rgb) : fg, g.rgb);
        if (!worst || r < worst.r) worst = { r: r, g: g.name };
      });
      verdict.hidden = !worst;
      if (worst) {
        var ok = worst.r >= k - 0.005;
        verdict.className = "ds-cp-verdict " + (ok ? "ok" : "bad");
        verdict.textContent = (ok ? "✓ " + X.goodContrast : "⚠ " + X.poorContrast) + " · " + worst.r.toFixed(1) + ":1";
        verdict.title = X.against(worst.g, k);
        fix.hidden = ok;
      } else fix.hidden = true;
    }
    textIn.addEventListener("input", function () {
      var v = textIn.value.trim(), rgb = rgba(/^\{[^}]+\}$/.test(v) ? S.m.resolve(v.slice(1, -1), t.id) : v);
      typed = v; // an alias or a colour form kept as written
      if (rgb) cp.set({ r: rgb[0], g: rgb[1], b: rgb[2], a: rgb[3] }, "text"); else paint(cp.value(), "text");
    });
    fix.addEventListener("click", function () {
      var v = readable(c, t.id, current()), p = v && kitColor.parseHex(v);
      if (p) cp.set(p, "fix");
    });
    var box = popover(anchor, [cp.el, verdict, fix, textIn], "ds-cp", function (how) {
      if (how === "escape") return;
      var v = current(), before = ownValue(c.raw, t.id);
      if (v && v.toUpperCase() !== String(before).toUpperCase() && !(rgba(v) && rgba(before) && hex(rgba(v)) === hex(rgba(before)) && rgba(v)[3] === rgba(before)[3])) setThemed("color", c, t.id, v);
    });
    box.setAttribute("aria-label", c.name + (multiTheme() ? " · " + t.name : ""));
    box.addEventListener("keydown", function (e) { if (e.key === "Enter" && e.target.tagName === "INPUT") { e.preventDefault(); closePop(); } });
    var own = ownValue(c.raw, t.id);
    if (/^\{[^}]+\}$/.test(own)) typed = own; // an alias stays one unless the colour is changed
    textIn.value = own || kitColor.toHex(cp.value());
    cp.sv.focus();
  }

  // ---- Spacing, Radius, Shadows and further families: Name | value in place | what it looks like
  function splitTop(s, sep) {
    var out = [], cur = "", d = 0;
    for (var i = 0; i < s.length; i++) {
      var ch = s[i];
      if (ch === "(") d++; else if (ch === ")" && d) d--;
      if (d === 0 && (sep === " " ? /\s/.test(ch) : ch === sep)) { if (cur.trim() || sep !== " ") out.push(cur.trim()); cur = ""; } else cur += ch;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  }
  var LEN = /^-?\d*\.?\d+(px|rem|em)?$/;
  function parseShadow(s) {
    if (!s || /^none$/i.test(s.trim())) return [];
    return splitTop(s, ",").map(function (l) {
      var parts = splitTop(l, " "), lens = [], color = [], inset = false;
      parts.forEach(function (p) { if (p === "inset") inset = true; else if (LEN.test(p) && lens.length < 4 && !color.length) lens.push(p); else color.push(p); });
      return { x: lens[0] || "0", y: lens[1] || "0", blur: lens[2] || "0", spread: lens[3] || "0", color: color.join(" ") || "rgb(0 0 0 / 20%)", inset: inset };
    });
  }
  function shadowText(layers) {
    var px = function (v) { v = String(v).trim() || "0"; return /^-?\d*\.?\d+$/.test(v) && +v !== 0 ? v + "px" : v; };
    return layers.map(function (l) { return (l.inset ? "inset " : "") + [px(l.x), px(l.y), px(l.blur), px(l.spread)].join(" ") + " " + l.color; }).join(", ");
  }
  function famView(key) {
    var f = S.m.families.filter(function (x) { return x.key === key; })[0], title = T.fam[key] || (f ? f.title : key), id = "fam:" + key;
    var out = [sectionHead(id, title, function () { return [addBtn(function () { newTokenDialog(key); })]; }), note(id, f && f.note), problemsNote(id, familyProblems(key))];
    if (!f || !f.tokens.length) return out.concat(emptyNote(id, X.famAsk[key] || X.famAsk.other(title), X.famNone[key] || X.famNone.other));
    var shadow = f.kind === "shadow", cols = shadow ? themeCols() : [{ text: T.value }, { text: X.preview }], rows = [];
    stemRuns(f.tokens).forEach(function (run) {
      if (run.stem && f.tokens.length > 6) rows.push(made("stem:" + key + ":" + run.items[0].name, run.stem, function () { return h("tr", { "class": "ds-stem" }, [h("td", { colspan: String(cols.length + 2), text: run.stem })]); }));
      run.items.forEach(function (t) {
        var shown = shadow ? perTheme(function (th) { return [S.m.shadow(t, th.id), ownValue(t.raw, th.id), cardOf(th.id), hex(grounds(th.id)[0].rgb)]; }) : t.value;
        rows.push(tokenRow(key, t, cols, JSON.stringify([shown, t.raw && t.raw.value, t.usage]), function (p) {
          return shadow ? perTheme(function (th, canInherit) { return shadowCell(key, p, th, canInherit); }) : [valueCell(key, p), famVis(key, p)];
        }));
      });
    });
    return out.concat(table(id, "", cols, rows));
  }
  /** What a value looks like: [class, style] of its picture, or null (one with none). */
  function lookOf(key, v) {
    if (key === "spacing") return ["ds-space", "width:min(100%," + v + ")"];
    if (key === "radius") return ["ds-radius", "border-radius:" + v];
    if (/opacity/i.test(key) && /^[\d.]+%?$/.test(v)) return ["ds-opacity", "opacity:" + v];
    if (/(duration|motion|ease|easing|transition)/i.test(key)) return ["ds-motion", /ms|s$/.test(v) ? "animation-duration:" + v : "animation-timing-function:" + v];
    if (/(border|stroke|width)/i.test(key) && LEN.test(v)) return ["ds-stroke", "border-top-width:" + v];
    return null;
  }
  function paintLook(el, key, v) { var look = lookOf(key, v) || ["", ""]; el.className = look[0]; el.style.cssText = look[1]; }
  function famVis(key, p) {
    var look = h("span");
    p.paints.push(function (t) { paintLook(look, key, t.value); });
    return h("span", { "class": "ds-vis" }, [look]);
  }
  function valueCell(key, p) {
    // Spacing and radius: a number and its unit, never negative; any other length in px: a number; else the text.
    var sized = key === "spacing" || key === "radius", units = key === "radius" ? ["px", "rem", "em", "%"] : ["px", "rem", "em"], m = null, numeric = false, stored = "";
    var inp = cellField({ readonly: !S.editable }, commit);
    var unit = h("select", { "class": "kit-select ds-unit-in", disabled: !S.editable, onchange: function () { commit(inp.value.trim()); } }, units.map(function (u) { return h("option", { value: u, text: u }); }));
    var suffix = h("span", { "class": "ds-suffix", text: "px" });
    function commit(s) {
      if (numeric && /^-?\d*\.?\d+$/.test(s)) {
        if (sized && +s < 0) { if (trying) return; kit.toast(X.negative(p.of.name)); s = s.replace(/^-/, ""); inp.value = s; }
        s += sized ? unit.value : "px";
      }
      if (s && s !== stored && !(numeric && !m[2] && s === stored + "px")) editToken(key, p.of.name, function (e) { e.value = s; }, "edited " + key + " token " + p.of.name);
      else setField(inp, inp.dsShown);
    }
    p.paints.push(function (t) {
      var raw = t.raw && t.raw.value;
      stored = !S.editable ? t.value : raw == null ? "" : typeof raw === "object" ? String(raw[S.m.first] || "") : String(raw);
      m = /^(-?\d*\.?\d+)\s*(px|rem|em|%)?$/.exec(stored);
      numeric = !!m && (sized ? units.indexOf(m[2] || "px") >= 0 : m[2] === "px");
      inp.inputMode = numeric ? "decimal" : "text"; inp.setAttribute("aria-label", t.name); unit.setAttribute("aria-label", X.unit + " · " + t.name);
      setField(inp, numeric ? m[1] : stored);
      unit.hidden = !numeric || !sized; suffix.hidden = !numeric || sized;
      if (numeric && sized) unit.value = m[2] || "px";
    });
    return h("span", { "class": "ds-pill ds-num-pill" }, [inp, unit, suffix]);
  }
  function shadowCell(key, p, th, canInherit) {
    var card = h("span", { "class": "ds-shcard" }), sum = h("span", { "class": "ds-muted ds-shsum" }), css = "none";
    var tile = h("button", { type: "button", "class": "ds-shtile", onclick: function () { layerEditor(tile, key, p.of, th, parseShadow(ownValue(p.of.raw, th.id) || css)); } }, [card]);
    p.paints.push(function (t) {
      css = S.m.shadow(t, th.id) || "none";
      var layers = parseShadow(css);
      tile.title = css; tile.setAttribute("aria-label", t.name + " · " + th.name);
      tile.style.background = hex(grounds(th.id)[0].rgb); card.style.background = cardOf(th.id); card.style.boxShadow = css;
      sum.textContent = (ownValue(t.raw, th.id) || !canInherit ? "" : X.inherits(themeName(S.m.first)) + " · ") + X.layerCount(layers.length) + (layers[0] ? " · " + [layers[0].x, layers[0].y, layers[0].blur].join(" ") : "");
    });
    return h("div", { "class": "ds-shcell" }, [tile, sum]);
  }
  function cardOf(th) { var gs = grounds(th); return hex((gs[1] || gs[0]).rgb); }
  function firstLayer() { return { x: "0", y: "1px", blur: "2px", spread: "0", color: "rgb(0 0 0 / 12%)", inset: false }; }
  function layerHead() {
    return h("div", { "class": "ds-layer ds-layer-h" }, [X.offsetX, X.offsetY, X.blur, X.spread, X.color + " · " + X.opacity, "", ""].map(function (s) { return h("span", { text: s }); }));
  }
  function layerEditor(anchor, key, t, th, layers) {
    layers = layers.length ? layers : [firstLayer()];
    var prev = h("span", { "class": "ds-shcard" });
    function paint() { prev.style.boxShadow = shadowText(layers); prev.style.background = cardOf(th.id); }
    var rows = layerList(layers, paint), list = rows.el;
    paint();
    popover(anchor, [popHead(null, X.layers + " · " + t.name + (multiTheme() ? " · " + th.name : "")),
      h("div", { "class": "ds-shtile ds-shbig", style: "background:" + hex(grounds(th.id)[0].rgb) }, [prev]), layerHead(), list,
      S.editable ? h("div", { "class": "ds-row-btns" }, [btn("+ " + X.addLayer, "", rows.add),
        h("span", { style: "flex:1" }), btn(T.save, "primary", function () { var v = layers.length ? shadowText(layers) : "none"; closePop(); setThemed(key, t, th.id, v); }), btn(T.cancel, "", closePop)]) : null], "ds-pop-wide");
    var first = list.querySelector("input");
    if (first) first.focus();
  }
  /** A shadow's layers as rows of fields (x, y, blur, spread, colour and its opacity, inset, remove); `paint` runs on
   *  each change. The shadow editor and the New shadow dialog share them. add(): one more layer. */
  function layerList(layers, paint) {
    var list = h("div", { "class": "ds-layers" });
    function changed() { paint(); list.dispatchEvent(new Event("input", { bubbles: true })); }
    function draw() {
      list.replaceChildren.apply(list, layers.map(function (l, i) {
        function f(k, lab) { var inp = h("input", { type: "text", "class": "ds-cin ds-mono", value: l[k], "aria-label": lab, title: lab, spellcheck: "false" });
          inp.addEventListener("input", function () { l[k] = inp.value; paint(); }); return inp; }
        var ins = h("input", { type: "checkbox", "aria-label": X.inset }); ins.checked = !!l.inset;
        ins.addEventListener("change", function () { l.inset = ins.checked; paint(); });
        // the layer's colour picked and its opacity set apart (the text keeps any colour form)
        var c = rgba(l.color) || [0, 0, 0, 0.2];
        var pick = h("input", { type: "color", "class": "ds-pick", "aria-label": X.color + " · " + (i + 1), value: hex(c) });
        var alpha = h("input", { type: "number", min: "0", max: "100", step: "1", "class": "ds-cin ds-num", "aria-label": X.opacity + " · " + (i + 1),
          title: X.opacity, value: String(Math.round(c[3] * 100)) });
        // the layer takes each keystroke (Save pressed straight from the field keeps it); the text field shows it on change
        function setColor() {
          var p = rgba(pick.value), a = Math.max(0, Math.min(100, +alpha.value || 0));
          l.color = "rgb(" + p.slice(0, 3).join(" ") + " / " + a + "%)"; paint();
        }
        pick.addEventListener("input", setColor); alpha.addEventListener("input", setColor);
        pick.addEventListener("change", draw); alpha.addEventListener("change", draw);
        // a colour typed in the text: the swatch and the opacity follow it (Opacity edited next keeps that colour)
        var colorIn = f("color", X.color);
        colorIn.addEventListener("input", function () {
          var typed = rgba(colorIn.value.trim());
          if (typed) { pick.value = hex(typed); alpha.value = String(Math.round(typed[3] * 100)); }
        });
        return h("div", { "class": "ds-layer" }, [f("x", X.offsetX), f("y", X.offsetY), f("blur", X.blur), f("spread", X.spread),
          h("span", { "class": "ds-in-row" }, [colorIn, pick, alpha]),
          h("label", { "class": "ds-inset" }, [ins, X.inset]), iconBtn("minus", T.del, function () { layers.splice(i, 1); draw(); changed(); })]);
      }));
    }
    draw();
    return { el: list, add: function () { layers.push({ x: "0", y: "4px", blur: "12px", spread: "0", color: "rgb(0 0 0 / 10%)", inset: false }); draw(); changed(); } };
  }

  /** Spacing and radius: never negative, a bare number in px. */
  function sizedValue(fam, name, value) {
    if (fam !== "spacing" && fam !== "radius") return value;
    if (/^-\s*\d*\.?\d/.test(value)) { kit.toast(X.negative(name)); value = value.replace(/^-\s*/, ""); }
    return /^\d+(\.\d+)?$/.test(value) ? value + "px" : value;
  }
  /** What a new spacing or radius token most likely is: the next step of its family's numbered run (space-7 after
   *  space-6) and its value one step on (the last two px values' difference added), else nothing. */
  function nextStep(fam) {
    var f = S.m.families.filter(function (x) { return x.key === fam; })[0];
    return dsLogic.nextStep((f ? f.tokens : []).map(function (t) { return { name: t.name, value: t.value }; }), allNames(), fam === "shadow" ? "shadow-" : "");
  }

  // ---- the one dialog every Add opens: a title, a preview strip, the fields, Cancel and Add (off until valid)
  var dlg = null;
  function closeDialog() {
    if (!dlg) return;
    var was = dlg;
    dlg.back.remove(); dlg = null;
    if (was.opener && was.opener.isConnected) kit.focusBack(was.opener, was.keyed);
  }
  /** check() -> { ok, note }: Add is off until ok; the note says why (or what the name will be). onAdd -> Promise<bool>. */
  function openDialog(title, preview, fields, check, onAdd, addLabel, addKind) {
    closeDialog(); closePop();
    var note = h("div", { "class": "ds-dlg-note", "aria-live": "polite" }), add = btn(addLabel || X.addHere, addKind || "primary", submit);
    var cancel = btn(T.cancel, "", closeDialog);
    function refresh() {
      var r = check();
      add.disabled = !r.ok;
      note.textContent = r.note || "";
      note.classList.toggle("bad", !r.ok && !!r.note);
      if (preview && preview.paint) preview.paint();
    }
    function submit() {
      refresh();
      if (add.disabled) return;
      add.disabled = true;
      Promise.resolve(onAdd()).then(function (ok) { if (ok) closeDialog(); else if (dlg) refresh(); });
    }
    var box = h("div", { "class": "ds-dlg", role: "dialog", "aria-modal": "true", "aria-label": title }, [
      h("div", { "class": "ds-dlg-h" }, [h("h2", { text: title }), iconBtn("close", X.close, closeDialog)]),
      preview ? h("div", { "class": "ds-dlg-prev" }, [preview.el]) : null,
      h("div", { "class": "ds-dlg-b" }, fields), note,
      h("div", { "class": "ds-dlg-f" }, [cancel, add])]);
    var back = h("div", { "class": "ds-dlg-back", "data-comment-off": "" }, [box]);
    back.addEventListener("pointerdown", function (e) { if (e.target === back) closeDialog(); });
    box.addEventListener("input", refresh);
    box.addEventListener("change", refresh);
    box.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeDialog(); }
      else if (e.key === "Enter" && e.target.tagName === "INPUT" && e.target.type !== "file") { e.preventDefault(); submit(); }
      else if (e.key === "Tab") { // the focus stays in the dialog
        var all = [].filter.call(box.querySelectorAll("button, input, select, textarea"), function (x) { return !x.disabled && !x.hidden && x.offsetParent; });
        var i = all.indexOf(document.activeElement);
        if (e.shiftKey && i <= 0) { e.preventDefault(); all[all.length - 1].focus(); }
        else if (!e.shiftKey && i === all.length - 1) { e.preventDefault(); all[0].focus(); }
      }
    });
    dlg = { back: back, opener: document.activeElement, keyed: kit.openedByKeys(document.activeElement), refresh: refresh };
    document.body.appendChild(back);
    refresh();
    // the first field to type in (a select before it, the group, keeps its default)
    var first = [].filter.call(box.querySelectorAll(".ds-dlg-b input[type=text]"), function (x) { return x.offsetParent; })[0];
    (first || cancel).focus(); // nothing to type (a delete asked): Cancel, so Enter does not delete
    return dlg;
  }
  /** A delete asked in the dialog: the question, what it does, Cancel (focused) and Delete. */
  function confirmDialog(question, why, run) {
    openDialog(question, null, why ? [h("p", { "class": "ds-muted", text: why })] : [], function () { return { ok: true }; },
      function () { run(); return true; }, T.del, "danger");
  }
  function dlgField(label, control, extra) {
    return h("label", { "class": "ds-field" }, [h("span", { text: label }), extra ? h("span", { "class": "ds-in-row" }, [control].concat(extra)) : control]);
  }
  function dlgInput(placeholder, value, mono) {
    return h("input", { type: "text", "class": "ds-in" + (mono ? " ds-mono" : ""), placeholder: placeholder || "", value: value || "", spellcheck: "false" });
  }
  function usageField() {
    var ta = h("textarea", { "class": "ds-in", rows: "2", placeholder: X.usageHint });
    return { el: dlgField(X.usageNote, ta), value: function () { return ta.value.trim(); } };
  }
  /** Why a new name stays off (as a sentence; "" for an empty one), or "". */
  function nameNote(name, value, numeric) {
    var p = dsLogic.newTokenProblem({ name: name, taken: allNames(), value: value, numeric: numeric });
    return { problem: p, note: p === "bad" ? X.nameBad(name) : p === "taken" ? X.nameTaken(name) : p === "value" && name ? X.needValue : "" };
  }
  /** A token added to its family's list in tokens.json (after the last of its group's, when given one), then shown:
   *  scrolled to and flashed. */
  function addToken(fam, entry, group) {
    var next = JSON.parse(JSON.stringify(S.tokens || {}));
    if (!next[fam] || !Array.isArray(next[fam].tokens)) next[fam] = Object.assign({}, next[fam] && Array.isArray(next[fam].themes) ? { themes: next[fam].themes } : {}, { tokens: [] });
    var list = next[fam].tokens, at = list.length;
    if (group) list.forEach(function (t, i) { if (t && groupOf({ name: cleanKey(t.name), raw: t }) === group) at = i + 1; });
    list.splice(at, 0, entry);
    state.sel = { kind: "token", family: fam, name: entry.name };
    return shown(saveTokens(next, "added " + fam + " token " + entry.name), fam === "color" ? "colors" : "fam:" + fam, entry.name);
  }
  /** A new row, there at once, scrolled to while its save is on its way. */
  function shown(sent, section, name) { goRow(section, name); return sent; }
  function colorStems() { return stemRuns(S.m.colors).map(function (r) { return r.stem; }).filter(Boolean); }

  // New colour: group (or a new one), its name (prefixed by the group), a value per theme (the others inherit),
  // a usage note; the strip shows it in every theme on that theme's page.
  function newColorDialog(group) {
    var themes = multiTheme() ? S.m.themes : [S.m.themes[0]], NEW = "\n";
    var groupSel = h("select", { "class": "ds-in kit-select", "aria-label": X.group }, [h("option", { value: "", text: X.noGroup })]
      .concat(colorStems().map(function (s) { return h("option", { value: s, text: s }); }), [h("option", { value: NEW, text: X.newGroup })]));
    groupSel.value = group || "";
    var groupName = dlgInput(X.groupHint), groupRow = dlgField(X.groupName, groupName);
    var nameIn = dlgInput(X.colorHint, "", true), values = {};
    var strip = h("div", { "class": "ds-dlg-strip" });
    var fields = [dlgField(X.group, groupSel), groupRow, dlgField(X.colorName, nameIn)];
    themes.forEach(function (t, i) {
      var inp = dlgInput(i ? X.inherits(themeName(S.m.first)) : "", i ? "" : "#888888", true);
      var pick = h("input", { type: "color", "class": "ds-pick", "aria-label": t.name, tabindex: "-1", value: "#888888" });
      inp.addEventListener("input", function () { var c = rgba(inp.value.trim()); if (c) pick.value = hex(c); });
      pick.addEventListener("input", function () { inp.value = pick.value.toUpperCase(); });
      values[t.id] = inp;
      fields.push(dlgField(multiTheme() ? t.name : T.value, inp, [pick]));
    });
    var usage = usageField();
    fields.push(usage.el);
    function prefix() { return groupSel.value === NEW ? groupName.value.trim().replace(/[-_.]+$/, "") : groupSel.value; }
    function fullName() { var n = cleanKey(nameIn.value.trim()), p = prefix(); return p && n && n.indexOf(p + "-") !== 0 ? p + "-" + n : n; }
    function valueOf(t) { var v = values[t.id].value.trim(); return v || values[S.m.first].value.trim(); }
    var preview = { el: strip, paint: function () {
      groupRow.hidden = groupSel.value !== NEW;
      strip.replaceChildren.apply(strip, themes.map(function (t) {
        var g = grounds(t.id)[0];
        return h("span", { "class": "ds-dlg-chip", style: "background:" + hex(g.rgb), title: t.name }, [h("span", { style: "background:" + (valueOf(t) || "transparent") })]);
      }));
    } };
    openDialog(X.newColor, preview, fields, function () {
      var name = fullName(), nn = nameNote(name, values[S.m.first].value.trim());
      if (nn.problem) return { ok: false, note: nn.note };
      // every theme's value a colour or an alias; an empty one after the first inherits
      var bad = themes.filter(function (t, i) { var v = values[t.id].value.trim(); return (v || !i) && !rgba(v) && !/^\{[^}]+\}$/.test(v); })[0];
      if (bad) return { ok: false, note: (themes.length > 1 ? bad.name + ": " : "") + X.notColor(values[bad.id].value.trim()) };
      return { ok: true, note: name !== nameIn.value.trim() ? X.savedAs(name) : "" };
    }, function () {
      var value = {};
      themes.forEach(function (t) { var v = values[t.id].value.trim(); if (v) value[t.id] = v; });
      var entry = { name: fullName(), value: multiTheme() ? value : value[S.m.first] };
      if (usage.value()) entry.usage = usage.value();
      // a new group is kept on the token: its name alone would put a group of one in the palette's loose run
      var given = prefix();
      if (given && (groupSel.value === NEW || S.m.colors.some(function (c) { return c.raw && c.raw.group === given; }))) entry.group = given;
      return addToken("color", entry, prefix());
    });
  }
  /** A New shadow theme's value: its layers in the editor's fields; a later theme inherits the first until unticked.
   *  Pushes its fields; value() -> the shadow ("" while inheriting). */
  function shadowField(t, i, fields) {
    var layers = [firstLayer()], rows = layerList(layers, function () {});
    var box = h("div", { "class": "ds-field" }, [h("span", { text: multiTheme() ? t.name : T.value }), layerHead(), rows.el,
      h("div", {}, [btn("+ " + X.addLayer, "", rows.add)])]);
    var inherit = null;
    if (i) {
      inherit = h("input", { type: "checkbox", checked: true });
      inherit.addEventListener("change", function () { box.hidden = inherit.checked; });
      box.hidden = true;
      fields.push(h("label", { "class": "ds-inset" }, [inherit, X.inherits(themeName(S.m.first))]));
    }
    fields.push(box);
    return { value: function () { return inherit && inherit.checked ? "" : layers.length ? shadowText(layers) : "none"; } };
  }
  // New spacing, radius, shadow or any further family's token: the name and value it most likely is, prefilled.
  function newTokenDialog(fam) {
    var f = S.m.families.filter(function (x) { return x.key === fam; })[0], shadow = fam === "shadow", sized = fam === "spacing" || fam === "radius";
    var step = nextStep(fam), nameIn = dlgInput(shadow ? X.shadowHint : X.tokenHint, step.name, true), values = {}, fields = [dlgField(T.name, nameIn)];
    var themes = shadow && multiTheme() ? S.m.themes : [S.m.themes[0]];
    themes.forEach(function (t, i) {
      if (shadow) { values[t.id] = shadowField(t, i, fields); return; }
      var inp = dlgInput("", step.value, true);
      values[t.id] = { value: function () { return inp.value.trim(); } };
      fields.push(dlgField(T.value, inp));
    });
    var usage = usageField();
    fields.push(usage.el);
    var vis = h("span", { "class": "ds-dlg-vis" }), first = values[S.m.first];
    var preview = { el: vis, paint: function () {
      var v = first.value();
      var v = first.value(), pic = h("span", { "class": shadow ? "ds-shcard" : null, style: shadow ? "box-shadow:" + v + ";background:" + cardOf(S.m.first) : null });
      if (!shadow) paintLook(pic, fam, sizedValue(fam, "", v));
      vis.replaceChildren(pic);
    } };
    openDialog(shadow ? X.newShadow : X.newToken(T.fam[fam] || (f ? f.title : fam)), preview, fields, function () {
      var nn = nameNote(cleanKey(nameIn.value.trim()), first.value(), sized);
      return { ok: !nn.problem, note: nn.note };
    }, function () {
      var value = {};
      themes.forEach(function (t) { var v = values[t.id].value(); if (v) value[t.id] = v; });
      var name = cleanKey(nameIn.value.trim()), entry = { name: name, value: themes.length > 1 ? value : sizedValue(fam, name, value[S.m.first]) };
      if (usage.value()) entry.usage = usage.value();
      return addToken(fam, entry);
    });
  }

  // ---- Typography: a table per group, Name | Preview (the style itself and its family · size), add styles, upload fonts
  function editStyle(name, fn, note) {
    var next = JSON.parse(JSON.stringify(S.tokens || {})), hit = null;
    ((next.type && next.type.groups) || []).forEach(function (g) { (g.styles || []).forEach(function (s) { if (!hit && s && cleanKey(s.name) === name) hit = s; }); });
    var err = hit ? fn(hit, next) : T.notSaved;
    return err ? refused(err) : saveTokens(next, note);
  }
  function styleCss(s) {
    var ty = S.m.type, fam = s.family ? ty.families[s.family] : "inherit";
    return "font-family:" + fam + ";font-size:" + s.fontSize + ";" + (s.lineHeight ? "line-height:" + s.lineHeight + ";" : "") +
      (s.fontWeight ? "font-weight:" + s.fontWeight + ";" : "") + (s.letterSpacing ? "letter-spacing:" + s.letterSpacing + ";" : "") +
      (s.fontStyle ? "font-style:" + s.fontStyle + ";" : "") + (s.opticalSize != null ? "font-variation-settings:'opsz' " + s.opticalSize + ";" : "");
  }
  function familyLabel(key) {
    var st = key ? S.m.type.families[key] : "";
    var m = /^\s*["']?([^"',]+)/.exec(st || ""); return m ? m[1].trim() : key || "inherit";
  }
  function typeView() {
    var ty = S.m.type, cols = [{ text: X.preview }];
    var out = [sectionHead("type", T.type, function () { return S.editable ? [addBtn(function () { newStyleDialog(0); }), btn(X.uploadFont, "", pickFont, "upload")] : []; }), problemsNote("type", familyProblems("type"))];
    if (!ty.groups.length) out.push(emptyNote("type", X.asks.type, X.empty.type));
    ty.groups.forEach(function (g, gi) {
      out.push(group("type:" + gi, g.name, g.styles, function (p) { return [typeGroupRenamer(g.name, gi)].concat(groupTools("type", g.name, p, function () { newStyleDialog(gi); })); }, [
        table("type:" + gi, "", cols, g.styles.map(function (s) {
          return tokenRow("type", s, cols, JSON.stringify([styleCss(s), s.sample, familyLabel(s.family), s.usage]), function (p) { return [styleCell(p)]; });
        }))]));
    });
    if (ty.familyKeys.length) out.push(group("families", T.families, null, function () { return []; }, [table("families", "", cols, ty.familyKeys.map(function (k) {
      return made("family:" + k, ty.families[k], function () {
        return h("tr", { "class": "ds-row" }, [h("td", { "class": "ds-cname" }, [h("span", { "class": "ds-tname" }, [h("code", { text: "--font-" + k })])]),
          h("td", { "class": "ds-tprev" }, [h("div", { "class": "ds-type-sample", style: "font-family:" + ty.families[k] + ";font-size:22px", text: "Aa Bb Cc 0123" }), h("span", { "class": "ds-chip-t", text: ty.families[k] })]), h("td", { "class": "ds-act" })]);
      });
    }))]));
    // The font files: each a specimen; "No font files yet" on an editable system without one.
    var files = Object.keys(S.fontUrls).sort(), listed = {};
    if (ty.fonts.length || files.length || S.editable) {
      var specimens = ty.fonts.map(function (f) {
        listed[f.file] = 1;
        return made("font:" + f.file + ":" + f.weight + f.style, f.family + !!S.fontUrls[f.file], function () { return h("div", { "class": "ds-specimen" }, [
          h("div", { "class": "ds-spec-meta" }, [h("strong", { text: f.family }), h("span", { text: f.weight + " · " + f.style }), h("code", { text: f.file }),
            S.fontUrls[f.file] ? null : h("span", { "class": "ds-warn", text: T.missingFont })]),
          h("div", { "class": "ds-spec-glyphs", style: "font-family:\"" + f.family + "\";font-weight:" + f.weight.split(" ")[0] + ";font-style:" + f.style,
            text: "Aa Bb Cc Dd Ee Ff Gg 0123456789 & ?!" })]); });
      }).concat(files.filter(function (p) { return !listed[p]; }).map(function (p) {
        return made("font:" + p, "", function () { return h("div", { "class": "ds-specimen" }, [h("div", { "class": "ds-spec-meta" }, [h("code", { text: p }), h("span", { "class": "ds-warn", text: T.notListed })])]); });
      }));
      out.push(group("fonts", T.fonts, null, function () { return []; }, specimens.length ? specimens : [note("fonts", X.noFonts)]));
    }
    return out;
  }
  function styleCell(p) {
    var sample = h("div", { "class": "ds-type-sample" }), chip = h(S.editable ? "button" : "span", { type: S.editable ? "button" : null, "class": "ds-chip-t" });
    if (S.editable) chip.addEventListener("click", function () { stylePopover(chip, p.of); });
    p.paints.push(function (s) {
      sample.style.cssText = styleCss(s); sample.textContent = s.sample || T.sample;
      chip.textContent = familyLabel(s.family) + " · " + String(s.fontSize).replace(/px$/, "") + (s.fontWeight ? " · " + weightName(s.fontWeight) : "");
      if (S.editable) chip.setAttribute("aria-label", X.textStyle + " · " + s.name);
    });
    return [sample, chip];
  }
  /** A type group renamed, from a small popover beside its pencil. */
  function typeGroupRenamer(current, gi) {
    var b = iconBtn("pencil", X.renameGroup);
    b.addEventListener("click", function () {
      var inp = h("input", { type: "text", "class": "ds-in", value: current, "aria-label": X.renameGroup, spellcheck: "false" }), gerr = h("div", { "class": "ds-err", "aria-live": "polite" });
      function fault(name) {
        if (!name || name.length > 64) return name ? X.nameBad(name) : X.nameEmpty;
        return name !== current && S.m.type.groups.some(function (g) { return g.name === name; }) ? X.nameTaken(name) : "";
      }
      function done() { if (!(gerr.textContent = fault(inp.value.trim()))) closePop(); }
      function keep(how) {
        var name = inp.value.trim(), next = JSON.parse(JSON.stringify(S.tokens || {}));
        if (how === "escape" || name === current || fault(name)) return;
        next.type.groups[gi].name = name;
        saveTokens(next, "renamed type group " + current + " to " + name);
      }
      inp.addEventListener("keydown", function (e) { if (e.key === "Enter") done(); });
      popover(b, [h("label", { "class": "ds-field" }, [h("span", { text: X.renameGroup }), inp]), gerr,
        h("div", { "class": "ds-row-btns" }, [btn(T.save, "primary", done), btn(T.cancel, "", function () { closePop("escape"); b.focus(); })])], "", keep);
      setTimeout(function () { inp.focus(); inp.select(); }, 0);
    });
    return b;
  }
  var WEIGHTS = [100, 200, 300, 400, 500, 600, 700, 800, 900];
  function weightName(w) { var i = WEIGHTS.indexOf(+w); return i < 0 ? String(w) : X.weights[i]; }
  /** A length as a number and its unit ("1.5" alone: no unit). */
  function splitLength(v, fallbackUnit) {
    var m = /^\s*(-?\d*\.?\d+)\s*([a-z%]*)\s*$/i.exec(String(v == null ? "" : v));
    return m ? { n: m[1], unit: m[2] || (typeof v === "number" ? "" : fallbackUnit) } : { n: "", unit: fallbackUnit };
  }
  // Families any computer has, for a style that wants none of the system's own; picked, one joins type.families.
  var ALL_FONTS = [["Arial", "sans-serif"], ["Helvetica", "sans-serif"], ["Verdana", "sans-serif"], ["Trebuchet MS", "sans-serif"], ["Georgia", "serif"], ["Times New Roman", "serif"], ["Garamond", "serif"], ["Courier New", "monospace"]];
  function fontStack(name) { return "\"" + name + "\", " + ALL_FONTS.filter(function (f) { return f[0] === name; })[0][1]; }
  /** The fields a type style is set with, as one block: the family (searched, this system's first), weight by name and
   *  size, line height and letter spacing, each a number and its unit. read() -> the values to write; css() -> the
   *  style as it would look. */
  function styleFields(raw) {
    var famKey = raw.family ? String(raw.family).toLowerCase() : "";
    var picker = kit.combobox({ label: X.family, value: famKey, search: X.findFamily, empty: T.noMatch,
      groups: [{ title: X.thisSystem, items: [""].concat(S.m.type.familyKeys).map(function (k) {
        return { value: k, label: k ? familyLabel(k) : X.inheritFamily, style: k ? "font-family:" + S.m.type.families[k] : "" };
      }) }, { title: X.allFonts, items: ALL_FONTS.map(function (f) { return { value: "font:" + f[0], label: f[0], style: "font-family:" + fontStack(f[0]) }; }) }],
      onPick: function (k) { famKey = k; picker.dispatchEvent(new Event("change", { bubbles: true })); } });
    var weight = h("select", { "class": "ds-in kit-select", "aria-label": X.weight }, [h("option", { value: "", text: "—" })].concat(WEIGHTS.map(function (w, i) {
      return h("option", { value: String(w), text: X.weights[i] });
    })));
    weight.value = WEIGHTS.indexOf(+raw.fontWeight) >= 0 ? String(+raw.fontWeight) : "";
    function measure(label, value, units, fallbackUnit, icon) {
      var parts = splitLength(value, fallbackUnit);
      var n = h("input", { type: "text", inputmode: "decimal", "class": "ds-cin", value: parts.n, title: label, "aria-label": label });
      var unit = h("select", { "class": "kit-select ds-unit-in", "aria-label": X.unit + " · " + label }, units.map(function (u) { return h("option", { value: u, text: u || "×" }); }));
      unit.value = units.indexOf(parts.unit) >= 0 ? parts.unit : units[0];
      return { n: n, el: h("span", { "class": "ds-pill ds-measure" }, [icon ? h("span", { "class": "ds-nav-ic", html: kit.icon(icon) }) : null, n, unit]),
        value: function () { var s = n.value.trim(); return !/^-?\d*\.?\d+$/.test(s) ? "" : unit.value ? s + unit.value : +s; } };
    }
    var size = measure(X.size, raw.fontSize, ["px", "rem"], "px"), line = measure(X.lineHeight, raw.lineHeight, ["px", ""], "", "rows");
    var spacing = measure(X.letterSpacing, raw.letterSpacing, ["em", "px"], "em", "width");
    var el = h("div", { "class": "ds-style-fields" }, [picker, weight, size.el, line.el, spacing.el]);
    function read() {
      return { family: famKey, fontWeight: weight.value ? +weight.value : "", fontSize: size.value(), lineHeight: line.value(),
        letterSpacing: +spacing.n.value === 0 ? "" : spacing.value() };
    }
    function css() { var r = read(); return styleCss({ family: r.family.indexOf("font:") ? r.family : "", fontSize: r.fontSize || "16px", lineHeight: r.lineHeight, fontWeight: r.fontWeight, letterSpacing: r.letterSpacing }) +
      (r.family.indexOf("font:") ? "" : "font-family:" + fontStack(r.family.slice(5))); }
    return { el: el, read: read, css: css };
  }
  /** Write a style's set values over a stored style of tokens `next` (an empty one is removed); an error when it has no size. */
  function writeStyle(target, values, next) {
    if (/^font:/.test(values.family || "")) { // one of every computer's fonts: a family of this system from now
      var name = values.family.slice(5), key = name.toLowerCase().replace(/[^a-z0-9]+/g, "-"), families = next.type.families = next.type.families || {};
      if (!families[key]) families[key] = fontStack(name);
      values = Object.assign({}, values, { family: key });
    }
    Object.keys(values).forEach(function (k) { if (values[k] === "" || values[k] == null) delete target[k]; else target[k] = values[k]; });
    if (!target.fontSize) return X.sizeNeeded;
    if (/^-/.test(String(target.fontSize))) { kit.toast(X.negative(X.size)); target.fontSize = String(target.fontSize).slice(1); }
    return null;
  }
  // A style set from its chip: the popover's fields, kept on a press outside or Enter, dropped by Escape.
  function stylePopover(anchor, s) {
    var raw = rawStyle(s.name) || {}, fields = styleFields(raw);
    var sample = h("input", { type: "text", "class": "ds-in", value: raw.sample || "", placeholder: X.sampleText, title: X.sampleText, "aria-label": X.sampleText });
    var box = popover(anchor, [popHead(null, X.textStyle), fields.el, sample], "ds-textpop", function (how) {
      if (how === "escape") return;
      var values = Object.assign(fields.read(), { sample: sample.value.trim() }), changed = Object.keys(values).some(function (k) { return String(values[k]) !== String(raw[k] == null ? "" : raw[k]); });
      if (changed) editStyle(s.name, function (target, next) { return writeStyle(target, values, next); }, "edited type style " + s.name);
    });
    box.addEventListener("keydown", function (e) { if (e.key === "Enter" && e.target.tagName === "INPUT") { e.preventDefault(); closePop(); } });
  }
  function rawStyle(name) {
    var raw = null;
    ((S.tokens.type && S.tokens.type.groups) || []).forEach(function (g) { (g.styles || []).forEach(function (x) { if (!raw && x && cleanKey(x.name) === name) raw = x; }); });
    return raw;
  }
  // New type style: its set (or a new one), its name, its font, weight, size, line height and letter spacing (13/18/0).
  function newStyleDialog(gi) {
    var groups = S.m.type.groups, NEW = "\n";
    var setSel = h("select", { "class": "ds-in kit-select", "aria-label": X.set }, groups.map(function (g, i) { return h("option", { value: String(i), text: g.name }); })
      .concat([h("option", { value: NEW, text: X.newSetOption })]));
    setSel.value = groups.length ? String(Math.min(gi, groups.length - 1)) : NEW;
    var setName = dlgInput(X.setHint), setRow = dlgField(X.setName, setName), nameIn = dlgInput(X.styleHint, "", true);
    var fields = styleFields({ fontSize: "13px", lineHeight: "18px", letterSpacing: "0em", fontWeight: 500 }), usage = usageField();
    var sample = h("div", { "class": "ds-dlg-aa", text: "Aa" });
    openDialog(X.newStyle, { el: sample, paint: function () { setRow.hidden = setSel.value !== NEW; sample.style.cssText = fields.css(); } },
      [dlgField(X.set, setSel), setRow, dlgField(X.styleName, nameIn), fields.el, usage.el], function () {
        var name = cleanKey(nameIn.value.trim()), set = setName.value.trim();
        if (setSel.value === NEW && !set) return { ok: false, note: "" };
        if (setSel.value === NEW && groups.some(function (g) { return g.name === set; })) return { ok: false, note: X.nameTaken(set) };
        var nn = nameNote(name, String(fields.read().fontSize));
        return { ok: !nn.problem, note: nn.problem === "value" ? X.sizeNeeded : nn.note };
      }, function () {
        var next = JSON.parse(JSON.stringify(S.tokens || {})), name = cleanKey(nameIn.value.trim());
        next.type = next.type && typeof next.type === "object" ? next.type : {};
        next.type.groups = Array.isArray(next.type.groups) ? next.type.groups : [];
        var g = setSel.value === NEW ? null : next.type.groups[+setSel.value];
        if (!g) { g = { name: setName.value.trim(), styles: [] }; next.type.groups.push(g); }
        g.styles = Array.isArray(g.styles) ? g.styles : [];
        var target = { name: name }, values = fields.read();
        if (usage.value()) values.usage = usage.value();
        var bad = writeStyle(target, values, next);
        if (bad) { kit.toast(bad); return false; }
        g.styles.push(target);
        state.sel = { kind: "token", family: "type", name: name };
        return shown(saveTokens(next, "added type style " + name), "type", name);
      });
  }
  var fontPick = h("input", { type: "file", accept: ".woff2,.woff,.ttf,.otf,font/woff2,font/woff,font/ttf,font/otf", multiple: true, hidden: true });
  document.body.appendChild(fontPick);
  function pickFont() { fontPick.value = ""; fontPick.click(); }
  fontPick.addEventListener("change", function () { uploadFonts([].slice.call(fontPick.files || [])); });
  /** Font files into fonts/, each listed in tokens.json type.fonts (family, weight and style read from its name), one save. */
  function uploadFonts(list) {
    var files = {}, next = JSON.parse(JSON.stringify(S.tokens || {})), names = [];
    next.type = next.type && typeof next.type === "object" ? next.type : {};
    next.type.fonts = Array.isArray(next.type.fonts) ? next.type.fonts : [];
    Promise.all(list.map(function (file) {
      var ext = (/\.(woff2?|ttf|otf)$/i.exec(file.name) || [])[1];
      if (!ext || file.size > 8 * 1024 * 1024) { kit.toast(X.fontTooBig + ": " + file.name, 0, "error"); return null; }
      ext = ext.toLowerCase();
      var base = file.name.replace(/\.[^.]*$/, "").replace(/[^A-Za-z0-9_.-]+/g, "-").replace(/^[^A-Za-z0-9]+/, "").slice(0, 80) || "font";
      var name = base + "." + ext, n = 2;
      while (C.files["fonts/" + name] != null || names.indexOf(name) >= 0) name = base + "-" + (n++) + "." + ext;
      names.push(name);
      return readFile(file).then(function (data) {
        if (data == null) return;
        files["fonts/" + name] = "data:font/" + ext + ";base64," + data.slice(data.indexOf(",") + 1);
        var w = /thin/i.test(base) ? 100 : /extra-?light/i.test(base) ? 200 : /light/i.test(base) ? 300 : /medium/i.test(base) ? 500 : /semi-?bold/i.test(base) ? 600 :
          /extra-?bold/i.test(base) ? 800 : /black|heavy/i.test(base) ? 900 : /bold/i.test(base) ? 700 : /variable|\bvf\b|\[/i.test(file.name) ? "100 900" : 400;
        var family = base.replace(/[-_]?(thin|extra-?light|light|regular|medium|semi-?bold|extra-?bold|bold|black|heavy|italic|variable|vf)\b/gi, "").replace(/[-_]+/g, " ").trim() || base;
        next.type.fonts.push({ family: family, file: name, weight: String(w), style: /italic/i.test(base) ? "italic" : "normal" });
      });
    })).then(function () {
      var paths = Object.keys(files);
      if (!paths.length) return;
      files["tokens.json"] = tokensText(next);
      var sent = saveFiles(files, "uploaded " + paths.join(", "));
      render();
      sent.then(function (ok) { if (ok) kit.toast(T.uploaded + ": " + paths.map(function (p) { return p.slice(6); }).join(", "), 0, "success"); });
    });
  }

  // ---- Components: Name | live Preview, the theme to preview in, the guidelines; its props from the row's menu
  function propsOf(dts, comp) {
    if (!dts) return [];
    var re = new RegExp("(?:export\\s+)?(?:declare\\s+)?(?:interface|type)\\s+" + comp.replace(/\$/g, "\\$") + "Props\\b[^{]*\\{"), m = re.exec(dts);
    if (!m) return [];
    var start = m.index + m[0].length, i = start, depth = 1;
    while (i < dts.length && depth) { if (dts[i] === "{") depth++; else if (dts[i] === "}") depth--; i++; }
    var body = dts.slice(start, i - 1), parts = [], cur = "", d = 0;
    for (var k = 0; k < body.length; k++) {
      var ch = body[k];
      if ("{([<".indexOf(ch) >= 0) d++; else if ("})]>".indexOf(ch) >= 0 && d) d--;
      if (d === 0 && (ch === ";" || ch === "\n")) { parts.push(cur); cur = ""; } else cur += ch;
    }
    parts.push(cur);
    var out = [], note = "";
    parts.forEach(function (part) {
      var s = part.trim(), cm;
      while ((cm = /^\/\*\*?\s*([\s\S]*?)\s*\*\/\s*/.exec(s) || /^\/\/\s*([^\n]*)\n?\s*/.exec(s))) {
        note = cm[1].replace(/\s*\n\s*\*?\s*/g, " ").trim(); s = s.slice(cm[0].length).trim();
      }
      var p = /^(?:readonly\s+)?([A-Za-z_$][\w$]*)(\?)?\s*:\s*([\s\S]+)$/.exec(s);
      if (p) { out.push({ name: p[1], type: p[3].replace(/\s+/g, " ").trim().replace(/,$/, ""), optional: !!p[2], note: note }); note = ""; }
    });
    return out;
  }
  function componentView() {
    var out = [sectionHead("components", T.components, function () { return [themeMenu()]; }), reactMissing() ? banner(T.reactMissing) : null], groups = [], by = Object.create(null), cols = [{ text: X.preview }];
    if (!S.components.length) return out.concat(emptyNote("components", X.asks.components, X.empty.components));
    S.components.forEach(function (c) { var g = c.group || ""; if (!by[g]) { by[g] = []; groups.push(g); } by[g].push(c); });
    return out.concat(groups.map(function (g) {
      return group("components:" + g, g, null, function () { return []; }, [table("components:" + g, "ds-comps", cols, by[g].map(function (c) {
        return part("component:" + c.name + "\n" + JSON.stringify([c.marker, !!c.preview]), String(c.readme), componentRow, c);
      }))]);
    }));
  }
  function componentRow(p) {
    var c = S.components.filter(function (x) { return parts["component:" + x.name + "\n" + JSON.stringify([x.marker, !!x.preview])] === p; })[0], failure = h("div", { "class": "ds-err" });
    var shown = c.preview && !c.marker.floor ? frame(c.preview, { marker: c.marker, title: c.name, lazy: true, onError: function (m) { failure.textContent = T.previewFailed + m; } })
      : h("div", { "class": "ds-noprev", text: c.preview ? (c.marker.subtitle || c.name) : T.noPreview });
    var notes = iconBtn("notes", X.guideline, function () { guidelines(notes, p.of); });
    p.paints.push(function (c) { notes.classList.toggle("has", !!c.readme); });
    var tr = h("tr", { "class": "ds-row", "data-component": c.name, "data-ds-anchor": "component:" + c.name }, [
      h("td", { "class": "ds-cname" }, [h("span", { "class": "ds-tname", title: c.marker.subtitle || null }, [h("code", { text: c.name })]), c.marker.page ? h("span", { "class": "ds-tag", text: X.pageTag }) : null]),
      h("td", { "class": "ds-cprev" }, [shown, failure]), h("td", { "class": "ds-act" }, [notes])]);
    tr.dsMenu = function () {
      var c = p.of, gist = c.marker.subtitle || (/^(?!#|\s*$)(.+)$/m.exec(String(c.readme || "").replace(/^\s*#[^\n]*\n?/, "")) || [])[1] || c.name;
      return [{ hint: c.name }, { label: X.guideline, onClick: function () { guidelines(notes, c); } }, { label: X.props, onClick: function () { propsPopover(notes, c); } },
        { label: X.showFiles, onClick: function () { showFile("components/" + c.name + "/"); go("files"); } }, commentItem(tr, c.name + ": " + gist, T.components + " · " + c.name)];
    };
    return tr;
  }
  /** A component's guidelines: read, and edited, where they open. */
  function guidelines(anchor, c) {
    var path = "components/" + c.name + "/README.md", own = c.readme == null ? "# " + c.name + "\n\n" : c.readme.replace(/\r\n?/g, "\n");
    var live = c.readme == null ? null : liveProse(path, own, X.guideline + " · " + c.name, function (v) { return v; });
    var body = live ? live.el : c.readme == null ? h("p", { "class": "ds-muted", text: X.noGuide }) : markdown(own, path, true), box = h("div", {}, [body]), drop = null; // drop: a text typed as such, left with Escape or Cancel
    function asText() {
      var ta = h("textarea", { "class": "ds-md-edit", spellcheck: "false", "aria-label": X.guideline });
      ta.value = own;
      ta.addEventListener("input", function () {
        unsavedProse[path] = function () {
          if (!trying) delete unsavedProse[path];
          var files = {}; files[path] = ta.value.replace(/\r\n?/g, "\n");
          saveFiles(files, "edited " + path);
        };
      });
      drop = function () { delete unsavedProse[path]; };
      box.replaceChildren(ta, h("div", { "class": "ds-row-btns" }, [btn(T.save, "primary", function () { closePop(); }), btn(T.cancel, "", function () { closePop("escape"); })]));
      ta.focus();
    }
    popover(anchor, [popHead("notes", X.guideline + " · " + c.name, [S.editable && !live ? iconBtn("pencil", T.edit, asText) : null]), box], "ds-pop-wide", function (how) { if (trying) return; if (how === "escape" && drop) drop(); saveProse(); render(); });
  }
  function propsPopover(anchor, c) {
    var props = propsOf(kit.fileText("components/index.d.ts") || "", c.name);
    popover(anchor, [popHead(null, X.props + " · " + c.name), props.length ? h("table", { "class": "ds-props" }, [tableHead([{ text: T.name }, { text: X.propType }, { text: X.note }]),
      h("tbody", {}, props.map(function (p) {
        return h("tr", {}, [h("td", {}, [h("code", { text: p.name }), p.optional ? null : h("span", { "class": "ds-tag", text: X.required })]),
          h("td", {}, [h("code", { "class": "ds-ptype", text: p.type })]), h("td", { "class": "ds-muted", text: p.note || "" })]);
      }))]) : h("p", { "class": "ds-muted", text: X.noProps })], "ds-pop-wide");
  }

  // ---- Assets: a table per set, Name | Preview | Type · size, upload, delete, a new set
  function assetPaths() { return Object.keys(C.files).filter(function (p) { return /^assets\/./.test(p); }); }
  function assetGroups() {
    var ix = S.index, ag = Object.assign(Object.create(null), ix.assetGroups && typeof ix.assetGroups === "object" ? ix.assetGroups : null), order = [], files = Object.create(null);
    assetPaths().forEach(function (p) {
      var rest = p.slice(7), i = rest.indexOf("/"), g = i < 0 ? T.other : rest.slice(0, i), name = i < 0 ? rest : rest.slice(i + 1);
      (files[g] = files[g] || []).push({ path: p, name: name });
    });
    (Array.isArray(ix.groups) ? ix.groups : []).forEach(function (g) { if (order.indexOf(g) < 0 && (files[g] || ag[g])) order.push(g); });
    Object.keys(ag).forEach(function (g) { if (order.indexOf(g) < 0) order.push(g); });
    Object.keys(files).sort().forEach(function (g) { if (order.indexOf(g) < 0) order.push(g); });
    return order.map(function (g) {
      var meta = ag[g] || {}, list = (files[g] || []).filter(function (f) { return !/(^|\/)README\.md$/i.test(f.name); });
      var ord = Array.isArray(meta.order) ? meta.order : [];
      list.sort(function (a, b) {
        var ia = ord.indexOf(a.name), ib = ord.indexOf(b.name);
        return (ia < 0 ? 1e6 : ia) - (ib < 0 ? 1e6 : ib) || (a.name < b.name ? -1 : 1);
      });
      return { name: g, tile: /^(l|m|s|xs)$/.test(meta.tile) ? meta.tile : "m", files: list,
        readme: g === T.other ? null : kit.fileText("assets/" + g + "/README.md") };
    });
  }
  var GROUP = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/; // stored paths have no spaces
  function assetVis(f) {
    if (IMG.test(f.name)) return h("img", { src: kit.fileUrl(f.path), alt: f.name, decoding: "async" });
    if (VIDEO.test(f.name)) return h("video", { src: kit.fileUrl(f.path), muted: true, controls: true, preload: "metadata" });
    if (FONT.test(f.name)) return h("span", { "class": "ds-aa", text: "Aa" });
    return h("span", { "class": "ds-ext", text: (f.name.split(".").pop() || "").toUpperCase() });
  }
  function assetView() {
    var all = assetPaths().filter(function (p) { return !/README\.md$/i.test(p); }), groups = assetGroups(), cols = [{ text: X.preview }, { text: X.sizeCol }];
    var out = [sectionHead("assets", T.assets, function () { return S.editable ? [btn("+ " + X.newSet, "", function () { newSetDialog([]); })] : []; }),
      note("assets", all.length ? X.storage(all.length, fmtSize(all.reduce(function (s, p) { return s + sizeOf(p); }, 0))) : "")];
    if (!groups.length) return out.concat(emptyNote("assets", X.asks.assets, X.empty.assets));
    return out.concat(groups.map(function (g) {
      var el = group("assets:" + g.name, g.name, g.files, function (p) {
        return g.name === T.other || !GROUP.test(g.name) ? [] : [iconBtn("trash", X.delSet, function () {
          confirmDialog(X.delSetSure(g.name, p.of.length), X.delSetWhy, function () { deleteSet(g.name); });
        }), iconBtn("plus", T.upload, function () { pickUpload(g.name); })];
      }, [g.readme ? made("assetnotes:" + g.name, g.readme, function () { return markdown(g.readme, "assets/" + g.name + "/README.md", true); }) : null,
        g.files.length ? table("assets:" + g.name, "", cols, g.files.map(function (f) { return made("asset:" + f.path + g.tile, C.files[f.path], function () { return assetRow(f, g, cols); }); })) : note("assets:" + g.name, T.empty)]);
      if (GROUP.test(g.name)) el.setAttribute("data-asset-set", g.name);
      return el;
    }));
  }
  function assetRow(f, g, cols) {
    var removable = S.editable && DELETABLE.test(f.path);
    var tr = h("tr", { "class": "ds-row", "data-asset": f.path, "data-ds-anchor": "asset:" + f.path.slice(7) }, [h("td", { "class": "ds-cname" }, [h("span", { "class": "ds-tname" }, [h("code", { text: f.name })])]),
      h("td", { "data-th": cols[0].text }, [h("div", { "class": "ds-aprev ds-tile-" + g.tile }, [assetVis(f)])]),
      h("td", { "class": "ds-muted ds-nowrap", "data-th": cols[1].text, text: kindOf(f.name) + " · " + fmtSize(sizeOf(f.path)) }),
      h("td", { "class": "ds-act" }, [iconBtn("download", T.download, function () { downloadFile(f.path); }), removable ? iconBtn("trash", T.del, function () { deleteFile(f.path); }, "ds-row-del") : null])]);
    tr.dsMenu = function () {
      return [{ hint: f.name }, { label: T.download, onClick: function () { downloadFile(f.path); } }, { label: X.showFiles, onClick: function () { showFile(f.path); go("files"); } },
        commentItem(tr, f.path, T.assets + " · " + f.name), removable ? { sep: true } : null, removable ? { label: T.del, onClick: function () { deleteFile(f.path); } } : null];
    };
    return tr;
  }
  var DELETABLE = /^(?!README\.md$)([A-Za-z0-9][A-Za-z0-9_-]{0,63}\.md|components\/[A-Za-z_][A-Za-z0-9_]{0,63}\/README\.md|assets\/[A-Za-z0-9][A-Za-z0-9_-]{0,63}\/[A-Za-z0-9][A-Za-z0-9_.-]{0,99}\.(png|jpe?g|gif|webp|svg)|fonts\/[A-Za-z0-9][A-Za-z0-9_.-]{0,99}\.(woff2?|ttf|otf))$/;
  /** New set: its name and its first images (chosen, or dropped on the dialog); Add waits for both. */
  function newSetDialog(dropped) {
    var chosen = dropped.slice(), gin = dlgInput(X.setHint);
    var count = h("span", { "class": "ds-muted" }), pick = h("input", { type: "file", accept: filePick.accept, multiple: true, hidden: true });
    var drop = h("div", { "class": "ds-dlg-drop" }, [btn(X.chooseFiles, "", function () { pick.value = ""; pick.click(); }), count, pick]);
    function add(list) { chosen = chosen.concat([].slice.call(list || [])); dlg.refresh(); }
    pick.addEventListener("change", function () { add(pick.files); });
    drop.addEventListener("dragover", function (e) { e.preventDefault(); });
    drop.addEventListener("drop", function (e) { if (e.dataTransfer && e.dataTransfer.files.length) { e.preventDefault(); e.stopPropagation(); add(e.dataTransfer.files); } });
    var taken = assetGroups().map(function (g) { return g.name; });
    openDialog(X.newSet, { el: count, paint: function () {
      count.textContent = chosen.length ? chosen.map(function (f) { return f.name; }).join(", ") : X.dropHere;
    } }, [dlgField(X.setName, gin), drop], function () {
      var g = gin.value.trim();
      if (g && !GROUP.test(g)) return { ok: false, note: T.badName };
      if (taken.indexOf(g) >= 0) return { ok: false, note: X.nameTaken(g) };
      return { ok: !!g && chosen.length > 0, note: "" };
    }, function () { return uploadImages(gin.value.trim(), chosen); }, X.createSet);
  }
  /** Delete authored files (an asset, a section, a font) as one save; the index and tokens.json follow. */
  function deleteFile(p) {
    var files = {}, ix = JSON.parse(JSON.stringify(S.index || {}));
    files[p] = null;
    var am = /^assets\/([^/]+)\/(.+)$/.exec(p), rec = am && ix.assetGroups && ix.assetGroups[am[1]];
    if (rec) {
      if (Array.isArray(rec.order)) rec.order = rec.order.filter(function (n) { return n !== am[2]; });
      if (rec.files && typeof rec.files === "object") delete rec.files[am[2]];
    }
    if (/^fonts\//.test(p) && S.tokens.type && Array.isArray(S.tokens.type.fonts)) {
      var next = JSON.parse(JSON.stringify(S.tokens)), base = p.slice(6);
      next.type.fonts = next.type.fonts.filter(function (f) { return !f || (f.file !== base && f.file !== p); });
      files["tokens.json"] = tokensText(next);
    }
    if (state.file === p) state.file = null;
    return saveAndShow(files, "deleted " + p, ix, X.removed(p.replace(/^.*\//, "")));
  }
  function saveAndShow(files, note, ix, done) {
    var sent = saveFiles(files, note, ix);
    render();
    return sent.then(function (ok) { if (ok) undoToast(done); return ok; });
  }
  /** A whole asset set: its images, its notes and its record in the index, in one save. */
  function deleteSet(g) {
    var files = {}, ix = JSON.parse(JSON.stringify(S.index || {}));
    assetPaths().forEach(function (p) { if (p.indexOf("assets/" + g + "/") === 0 && SET_FILE.test(p)) files[p] = null; });
    if (Array.isArray(ix.groups)) ix.groups = ix.groups.filter(function (x) { return x !== g; });
    if (ix.assetGroups) delete ix.assetGroups[g];
    return saveAndShow(files, "deleted asset set " + g, ix, X.deletedGroup(g));
  }
  var SET_FILE = /^assets\/[A-Za-z0-9][A-Za-z0-9_-]{0,63}\/([A-Za-z0-9][A-Za-z0-9_.-]{0,99}\.(png|jpe?g|gif|webp|svg)|README\.md)$/;
  var filePick = h("input", { type: "file", accept: "image/png,image/jpeg,image/gif,image/webp,image/svg+xml,.svg", multiple: true, hidden: true });
  document.body.appendChild(filePick);
  var uploadGroup = null;
  function pickUpload(g) { uploadGroup = g; filePick.value = ""; filePick.click(); }
  filePick.addEventListener("change", function () { uploadImages(uploadGroup, [].slice.call(filePick.files || [])); });
  function readFile(file, asText) {
    return new Promise(function (resolve) {
      var rd = new FileReader();
      rd.onload = function () { resolve(String(rd.result)); };
      rd.onerror = function () { resolve(null); };
      if (asText) rd.readAsText(file, "utf-8"); else rd.readAsDataURL(file);
    });
  }
  /** Images into a set (made when new), all in one save; one too big or not an image is named and left out. */
  function uploadImages(g, list) {
    if (!g || !list.length) return Promise.resolve(false);
    var ix = JSON.parse(JSON.stringify(S.index || {})), files = {}, names = [];
    ix.groups = Array.isArray(ix.groups) ? ix.groups : [];
    if (ix.groups.indexOf(g) < 0) ix.groups.push(g);
    ix.assetGroups = ix.assetGroups && typeof ix.assetGroups === "object" ? ix.assetGroups : {};
    var rec = ix.assetGroups[g] = ix.assetGroups[g] || { name: g, tile: "m", order: [], files: {} };
    rec.order = Array.isArray(rec.order) ? rec.order : []; rec.files = rec.files && typeof rec.files === "object" ? rec.files : {};
    return Promise.all(list.map(function (file) {
      // An SVG goes up as its text (the server keeps it only when static) and shows through <img>.
      var svg = file.type === "image/svg+xml" || (!file.type && /\.svg$/i.test(file.name));
      if (svg ? file.size > 2 * 1024 * 1024 : !/^image\/(png|jpeg|gif|webp)$/.test(file.type) || file.size > 8 * 1024 * 1024) { kit.toast(T.tooBig + ": " + file.name, 0, "error"); return null; }
      var ext = svg ? "svg" : { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp" }[file.type];
      var base = file.name.replace(/\.[^.]*$/, "").replace(/[^A-Za-z0-9_.-]+/g, "-").replace(/^[^A-Za-z0-9]+/, "").slice(0, 80) || "image";
      var name = base + "." + ext, n = 2;
      while (C.files["assets/" + g + "/" + name] != null || names.indexOf(name) >= 0) name = base + "-" + (n++) + "." + ext;
      names.push(name);
      return readFile(file, svg).then(function (data) {
        if (data == null) return;
        files["assets/" + g + "/" + name] = svg ? data : data.replace(/^data:image\/jpg;/, "data:image/jpeg;");
        if (rec.order.indexOf(name) < 0) rec.order.push(name);
        rec.files[name] = { name: name, size: file.size, type: svg ? "image/svg+xml" : file.type };
      });
    })).then(function () {
      var paths = Object.keys(files);
      if (!paths.length) return false;
      var sent = saveFiles(files, "uploaded " + paths.join(", "), ix);
      render();
      return sent.then(function (ok) {
        if (ok) kit.toast(T.uploaded + ": " + paths.map(function (p) { return p.replace(/^.*\//, ""); }).join(", "), 0, "success");
        return ok;
      });
    });
  }
  // Files dropped anywhere on the page: fonts into fonts/, images into the set they land on (else the first set; with
  // none, the New set dialog holding them).
  function dropsFiles(e) { return S.editable && !state.files && e.dataTransfer && [].indexOf.call(e.dataTransfer.types || [], "Files") >= 0; }
  main.addEventListener("dragover", function (e) { if (dropsFiles(e)) e.preventDefault(); });
  main.addEventListener("drop", function (e) {
    if (!dropsFiles(e) || !e.dataTransfer.files.length) return;
    e.preventDefault();
    var all = [].slice.call(e.dataTransfer.files), fonts = all.filter(function (f) { return FONT.test(f.name); }), images = all.filter(function (f) { return !FONT.test(f.name); });
    if (fonts.length) uploadFonts(fonts);
    if (!images.length) return;
    var on = e.target.closest && e.target.closest("[data-asset-set]"), sets = assetGroups().filter(function (g) { return GROUP.test(g.name); });
    var g = on ? on.getAttribute("data-asset-set") : sets.length ? sets[0].name : null;
    if (g) uploadImages(g, images); else newSetDialog(images);
  });

  // ---- Files: the list (folders, then the files by kind), beside it what is chosen: a look at it, its download, where it shows
  function downloadFile(p) { kit.download(p.replace(/^.*\//, ""), new Blob([bytesOf(p)], { type: mimeOf(p) }), mimeOf(p)); }
  var sizes = {}; // path -> [its content, its size]
  function sizeOf(p) {
    var v = C.files[p];
    if (!sizes[p] || sizes[p][0] !== v) sizes[p] = [v, typeof v === "string" && v.slice(0, 5) === "data:" ? Math.floor((v.length - v.indexOf(",") - 1) * 3 / 4) : new Blob([String(v)]).size];
    return sizes[p][1];
  }
  function fmtSize(n) { return n < 1024 ? n + " B" : n < 1048576 ? (n / 1024).toFixed(1) + " KB" : (n / 1048576).toFixed(1) + " MB"; }
  function isGenerated(p) {
    if (/^api\//.test(p) || p === "manifest.json") return true;
    return p === "tokens.css" && /^\s*\/\*(?:[^*]*|.*)generated from tokens\.json\s*\*\//.test(kit.fileText(p) || "");
  }
  function catOf(p) {
    if (/\.mdx?$/i.test(p)) return "docs";
    if (/\.css$/i.test(p)) return "css";
    if (/\.(m?js|ts|tsx|jsx)$/i.test(p)) return "js";
    if (/\.(json|csv|tsv|ya?ml)$/i.test(p)) return "data";
    if (FONT.test(p)) return "fonts";
    if (IMG.test(p) || VIDEO.test(p)) return "images";
    return "other";
  }
  function kindOf(name) { return (name.split(".").pop() || "").toUpperCase(); }
  var KIND_ORDER = ["css", "docs", "data", "js", "fonts", "images", "other"], openDirs = {};
  /** What a folder (its path with the last "/", "" the system's own) holds: {dirs, files}. */
  function inFolder(dir) {
    var dirs = {}, files = [];
    Object.keys(C.files).sort().forEach(function (p) {
      if (p.indexOf(dir) !== 0) return;
      var rest = p.slice(dir.length), cut = rest.indexOf("/");
      if (cut < 0) files.push(p); else dirs[dir + rest.slice(0, cut + 1)] = 1;
    });
    return { dirs: Object.keys(dirs), files: files };
  }
  function countIn(dir) { return Object.keys(C.files).filter(function (p) { return p.indexOf(dir) === 0; }).length; }
  /** A file (or folder) chosen, the folders over it open. */
  function showFile(p) {
    state.file = p;
    for (var at = p.indexOf("/"); at >= 0 && at < p.length - 1; at = p.indexOf("/", at + 1)) openDirs[p.slice(0, at + 1)] = true;
  }
  function chosenFile() {
    var root = inFolder("").files, first = root.filter(function (p) { return /\.css$/i.test(p); })[0];
    if (state.file && (C.files[state.file] == null && !countIn(state.file.replace(/\/?$/, "/")))) state.file = null;
    return state.file || first || root[0] || Object.keys(C.files)[0] || "";
  }
  function pickFile(p) { state.file = p; drawFiles(); sendView(); }
  var filesList = h("div", { "class": "ds-fl" }), filesPane = h("div", { "class": "ds-fp" });
  var filesLayer = h("div", { "class": "ds-files-layer", role: "dialog", "aria-label": T.files, "data-comment-off": "" }, [
    h("div", { "class": "ds-files-h" }, [h("h1", { text: T.files }), iconBtn("close", X.close, function () { closeFiles(); }, "ds-files-x")]), h("div", { "class": "ds-fb" }, [filesList, filesPane])]);
  function drawFiles() {
    if (!state.files) { filesLayer.remove(); return; }
    if (!filesLayer.isConnected) main.appendChild(filesLayer);
    var chosen = chosenFile(), rows = [], root = inFolder("");
    function title(text) { rows.push(made("filehead:" + text, "", function () { return h("div", { "class": "ds-fl-h", text: text }); })); }
    function folder(d, depth) {
      var open = !!openDirs[d], n = countIn(d);
      rows.push(fileRow(d, depth, "pages", X.folder + " · " + X.fileCount(n), "", open));
      if (!open) return;
      var inside = inFolder(d);
      inside.dirs.forEach(function (x) { folder(x, depth + 1); });
      inside.files.forEach(function (p) { file(p, depth + 1); });
    }
    function file(p, depth) { var k = catOf(p); rows.push(fileRow(p, depth, k === "images" ? "image" : k === "data" ? "braces" : "file", fileLine(p), fmtSize(sizeOf(p)))); }
    if (root.dirs.length) { title(X.folders); root.dirs.forEach(function (d) { folder(d, 0); }); }
    KIND_ORDER.forEach(function (k) {
      var list = root.files.filter(function (p) { return catOf(p) === k; });
      if (list.length) { title(X.kindGroups[k]); list.forEach(function (p) { file(p, 0); }); }
    });
    place(filesList, rows);
    filesList.querySelectorAll(".ds-fl-i").forEach(function (b) { var on = b.dataset.path === chosen; b.classList.toggle("on", on); b.setAttribute("aria-current", String(on)); });
    var isFolder = C.files[chosen] == null;
    place(filesPane, chosen ? [made("pane:" + chosen, isFolder ? String(countIn(chosen)) : C.files[chosen], function () { return isFolder ? folderPane(chosen) : filePane(chosen); })] : []);
    fitFileList();
  }
  /** open: a folder's (its chevron), undefined for a file. */
  function fileRow(p, depth, icon, line, size, open) {
    var name = p.replace(/\/$/, "").replace(/^.*\//, ""), dir = open !== undefined;
    return made("file:" + p, [line, size, open].join("\n"), function () {
      function turn() { openDirs[p] = !open; drawFiles(); }
      var row = h("div", { "class": "ds-fl-row", style: "--depth:" + depth }, [
        h("button", { type: "button", "class": "ds-fl-i", "data-path": p, title: p, onclick: function () { pickFile(p); }, ondblclick: dir ? turn : null }, [
          h("span", { "class": "ds-file-ic", html: kit.icon(icon) }), h("span", { "class": "ds-fl-n" }, [h("span", { text: name }), h("span", { "class": "ds-fl-k", text: line })]), h("span", { "class": "ds-fl-s", text: size })]),
        dir ? h("button", { type: "button", "class": "ds-ib ds-fl-c", "aria-expanded": String(open), "aria-label": name, html: kit.icon(open ? "caretDown" : "caretRight"), onclick: turn }) : null]);
      return row;
    });
  }
  /** The Files list ends after a whole row: its height (ds.css's cap, 240 px stacked, the window's less 80 px beside
   *  the file) is cut back to the last row that fits in it whole (V6w: a 2 px sliver of a 9th row at its foot). */
  function fitFileList() {
    if (!filesLayer.isConnected) return;
    filesList.style.maxHeight = "";
    var cap = filesList.clientHeight;
    if (!(cap > 0) || filesList.scrollHeight <= cap + 1) return;
    var top = filesList.getBoundingClientRect().top - filesList.scrollTop, end = 0;
    for (var i = 0; i < filesList.children.length; i++) {
      var b = filesList.children[i].getBoundingClientRect().bottom - top;
      if (b > cap) break;
      end = b;
    }
    if (end > 0) filesList.style.maxHeight = Math.ceil(end) + "px";
  }
  window.addEventListener("resize", fitFileList);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitFileList);
  function folderPane(d) {
    return h("div", { "class": "ds-fp-in" }, [h("div", { "class": "ds-fp-b ds-fp-mid" }, [h("span", { "class": "ds-fp-ic", html: kit.icon("pages") })]),
      h("div", { "class": "ds-fp-act" }, [btn(X.openFolder, "", function () { openDirs[d] = true; drawFiles(); })]),
      h("strong", { text: d.replace(/\/$/, "") }), h("p", { "class": "ds-muted", text: X.folder + " · " + X.fileCount(countIn(d)) })]);
  }
  function filePane(p) {
    var gen = isGenerated(p), at = fileWhere(p), body = null, fill = " ds-fp-mid";
    if (IMG.test(p)) body = h("img", { src: kit.fileUrl(p), alt: p });
    else if (FONT.test(p)) body = h("div", { "class": "ds-spec-glyphs", style: "font-family:\"" + fontFamOf(p) + "\"", text: "Aa Bb Cc Dd Ee 0123456789" });
    else if (typeof C.files[p] === "string" && C.files[p].slice(0, 5) !== "data:") {
      var t = C.files[p];
      fill = ""; body = h("pre", { "class": "ds-fp-text", tabindex: "0", text: t.length > 200000 ? t.slice(0, 200000) + "\n…" : t });
    } else body = h("p", { "class": "ds-muted", text: X.noFilePreview });
    var down = btn(T.download, "", function () { downloadFile(p); }, "download");
    var goLink = at.item && !gen ? h("button", { type: "button", "class": "ds-link", text: X.goTo(at.item.title), onclick: function () {
      go(at.sec.id, true);
      if (at.sec.sel) showAnchor("component:" + at.sec.sel.name);
    } }) : null;
    return h("div", { "class": "ds-fp-in" }, [h("div", { "class": "ds-fp-b" + fill }, [body]),
      h("div", { "class": "ds-fp-act" }, [down, S.editable && !gen && DELETABLE.test(p) ? btn(T.del, "danger", function () { deleteFile(p); }) : null]),
      h("strong", { text: p }), h("p", { "class": "ds-muted" }, [fileLine(p)]), h("p", { "class": "ds-muted", text: fmtSize(sizeOf(p)) + " · " + kindOf(p) }), goLink,
      gen ? h("p", { "class": "ds-muted", text: X.stale }) : null]);
  }
  /** Where a file comes from or shows: {sec, item (its nav entry), words: "Shown in <section>"}. */
  function fileWhere(p) {
    var sec = sectionOfFile(p), item = sec && navItems().filter(function (x) { return x.id === sec.id; })[0];
    return { sec: sec, item: item, words: isGenerated(p) ? X.generated : item ? X.shownIn(item.title) : "" };
  }
  function fileLine(p) { var words = fileWhere(p).words; return X.kinds[catOf(p)] + (words ? " · " + words : ""); }
  /** The page's section a file shows in (a component's files open that component), or null. */
  function sectionOfFile(p) {
    var comp = /^components\/([^/]+)\//.exec(p);
    if (p === "README.md") return { id: "overview" };
    if (p === "tokens.json") return { id: "colors" };
    if (/^fonts\//.test(p)) return { id: "type" };
    if (/^assets\//.test(p)) return { id: "assets" };
    if (comp) return { id: "components", sel: { kind: "component", name: comp[1] } };
    if (S.sections.some(function (s) { return s.path === p; })) return { id: "md:" + p };
    return null;
  }
  function closeFiles() {
    state.files = false; drawFiles(); markNav(); sendView();
    var b = NARROW.matches ? sectionsBtn : nav.querySelector('.ds-nav-i[data-nav="files"]'); if (b) b.focus();
  }
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && state.files && !pop && !e.defaultPrevented && !(e.target.closest && e.target.closest(".ds-nav-search"))) { e.preventDefault(); closeFiles(); }
  });
  function fontFamOf(p) { var f = S.m.type.fonts.filter(function (x) { return x.file === p; })[0]; return f ? f.family : "inherit"; }

  // ------------------------------------------------------------------ render
  function sectionKids(id) {
    if (id === "overview") return overview();
    if (id.slice(0, 3) === "md:") { var sec = S.sections.filter(function (x) { return x.id === id; })[0]; return sec ? mdSection(sec.path, sec.title) : []; }
    if (id === "colors") return colorView();
    if (id === "type") return typeView();
    if (id.slice(0, 4) === "fam:") return famView(id.slice(4));
    if (id === "components") return componentView();
    if (id === "assets") return assetView();
    return [];
  }
  // One page: every section a card, stacked in the nav's order; Files a view over them (its X, Escape). What is on the
  // page stays (parts); only another set of columns or an end of editing makes all of it anew.
  var page = h("div", { "class": "ds-page" });
  // As the page opens, the sections past the first ones are drawn after its first paint (some), a few at a time: a large
  // system's all at once took twice as long to show. Whatever goes to a part, or draws again, draws them all at once.
  var drawn = 0, undrawn = false; // how many sections stand with what they hold; whether some do not yet
  function drawAll() { if (undrawn) render(); }
  function drawMore() { if (undrawn) { render(true); setTimeout(drawMore, 0); } }
  function render(some) {
    var started = performance.now(), had = drawn;
    undrawn = false;
    var madeFor = JSON.stringify([S.editable, S.m.themes]);
    if (madeFor !== partsFor) { partsFor = madeFor; parts = {}; }
    pass++;
    drawNav();
    place(page, navItems().filter(function (x) { return x.id !== "files"; }).map(function (x, i) {
      var later = some && i > had && performance.now() - started > 25; // one more than the last time, however slow
      if (later) undrawn = true; else drawn = Math.max(drawn, i + 1);
      var card = box("card:" + x.id, "section", { "class": "ds-card", "data-section": x.id, id: dsLogic.hashOf(x.id).slice(1) }, later ? [] : sectionKids(x.id));
      card.setAttribute("aria-label", x.title);
      return card;
    }));
    if (!page.isConnected) main.prepend(page);
    drawFiles();
    Object.keys(parts).forEach(function (key) { if (parts[key].pass !== pass) delete parts[key]; });
    if (pop && !popAnchor.isConnected) closePop("gone");
    syncFrames();
    sendView();
  }

  // ------------------------------------------------------------------ thumbnail: the cover
  if (C.thumb) {
    document.documentElement.setAttribute("data-ds-thumb", "");
    var done = false, finish = function () { if (!done) { done = true; kit.ready(); } };
    var cv = cover({ fill: true, onLoad: function () { setTimeout(finish, 150); } });
    if (cv) {
      // The card is taller than the cover: the cover across its width, the palette's first colours below it, to the foot.
      var pal = S.m.colors.slice(0, 6).map(function (c) { return h("span", { style: "background:" + (S.m.resolve(c.name, S.m.first) || "transparent") }); });
      main.appendChild(h("div", { "class": "ds-thumb-cover" }, [cv, h("div", { "class": "ds-thumb-pal" }, pal)]));
      layoutFrames(allFrames()); syncFrames(); setTimeout(finish, 2500);
    }
    else {
      var blocks = S.m.colors.slice(0, 5).map(function (c) { return h("span", { style: "background:" + (S.m.resolve(c.name, S.m.first) || "transparent") }); });
      main.appendChild(h("div", { "class": "ds-thumb-fallback" }, [h("div", { "class": "ds-thumb-blocks" }, blocks), h("div", { "class": "ds-thumb-name", text: S.title })]));
      finish();
    }
    return;
  }

  declareEditing();
  sayZoom();
  render(true);
  requestAnimationFrame(function () { setTimeout(drawMore, 0); });
  setTimeout(drawMore, 1000); // a window out of sight paints nothing
  // Printed, or read as Markdown or a PDF (bridge.js), it is whole; the page's own exports are made of the files.
  window.addEventListener("beforeprint", drawAll);
  window.addEventListener("hermes:export", drawAll);
  if (window.hermes && window.hermes.on) window.hermes.on("export-pdf", drawAll);
  // An earlier version opened from Versions: looked at, not edited; the host's bar over it has Back and Restore.
  if (window.hermes && window.hermes.on) window.hermes.on("versions", function (d) {
    if (oldVersion || !d || typeof d.shown !== "number" || typeof d.latest !== "number" || d.shown === d.latest) return;
    oldVersion = true;
    state.editing = null;
    load(); render(); declareEditing();
  });
  var startAt = dsLogic.sectionOfHash(location.hash, sectionIds());
  if (startAt) go(startAt, true);
  // Reload (or a new version) comes back where it was, to the pixel: the host hands the place over from the page it
  // replaces, nothing is stored; a fresh open starts at the top.
  if (!C.thumb && window.hermes && window.hermes.hot) {
    window.hermes.hot.snapshot(function () { return { section: state.section, scrollY: Math.round(window.scrollY) }; });
    window.hermes.hot.ready(function (d) {
      if (!d || typeof d.section !== "string" || !sectionCard(d.section) || (startAt && startAt !== d.section)) return;
      drawAll();
      if (typeof d.scrollY === "number") holdScroll(d.scrollY);
      else if (!startAt) go(d.section, true);
    });
  }
  /** Scroll to y and keep it there while the page still grows (lazy previews, fonts) for a few seconds, until the
   *  person scrolls themselves. */
  function holdScroll(y) {
    var stop = function () {
      grow.disconnect(); clearTimeout(timer);
      ["wheel", "touchstart", "keydown", "pointerdown"].forEach(function (k) { removeEventListener(k, stop, true); });
    };
    var put = function () { window.scrollTo(0, y); }, grow = new ResizeObserver(put), timer = setTimeout(stop, 4000);
    ["wheel", "touchstart", "keydown", "pointerdown"].forEach(function (k) { addEventListener(k, stop, true); });
    grow.observe(document.body);
    put();
  }
  kit.ready();
})();
