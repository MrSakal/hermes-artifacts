/* A page's edits, never lost: shared by the types whose page saves itself (the slide editor, the dashboard, a film).
 *
 * A finished step saves itself at once, letters being typed (and whatever else is still open) after a short pause; the saves of one editing session (this page, until a pause of 10
 * minutes) make one version in Versions, which an agent's version or a new page starts again. A save that fails is sent
 * again by itself, unless the server refused it. While the person is in the
 * middle of an edit, and until it is saved, the host lets a newer version wait (hermes.editing); its "finish" ends the
 * edit. A page that goes ends the edit too and sends what still waits; it never asks to stay.
 *
 * window.kitSaves(o) -> { changed(), save(), saveStep() (before a page draws a step that takes long to draw), tell(), pending(), landedOn(r) (a change saved some other way), whole() }. o: {
 *   collect(whole) -> { files: {path: text, null: gone}, base (whole unless a file needs less), landed() }: what differs from
 *     what is saved; whole is the last version this page knows all of, landed() is called once these files are saved,
 *   status(kind): "saving", "saved", "failed", "stopped" (changed meanwhile: the newest loads) or "",
 *   conflict: the words of that last one,
 *   canEdit(), busy(): an edit of the page's own is open (a text, a drag, a draft),
 *   typed(whole): collect with the words still being typed, in a field that gives them only when left too (collect unless given): asked
 *     every 200 ms or so of typing, it saves, draws and changes nothing,
 *   opened: a selector of what a control opens, finish(): end the edit, leave(): the same where no frame can answer any more (finish unless given), saved(): after a save that landed }. */
(function () {
  "use strict";
  var kit = window.kit, C = kit.content;
  var EDIT_PAUSE_MS = 10 * 60 * 1000;
  var SAVE_PAUSE_MS = 1200, SAVE_AT_LEAST_MS = 6000; // typing on without a pause is saved too
  var STEP_GAP_MS = 400; // steps one after another (a key held down) are saved together this often

  var RETRY_AT_MOST_MS = 30000;
  // The server's no to the save itself, as the host passes it on; anything else may go through the next time.
  var REFUSED = /^((Error invoking remote method '[^']*'|\w*Error): *)*(400|413|422):/;

  var MAX_HELD_CHARS = 490000; // what the host holds for a page that is left (bridge.js UNSENT_MAX), less the call's own names
  var TOO_MUCH = kit.locale().indexOf("hu") === 0 ? "Még nincs mentve. Túl sok ahhoz, hogy kilépés után megmaradjon: várd meg itt a mentést"
    : "Not saved yet. Too much to keep if you leave now: stay until it is saved";

  window.kitSaves = function (o) {
    var mergedOver = null; // the version this page knows whole, once a save went on top of a newer one (which then loads)
    var timer = null, inFlight = false, again = false, pending = false, seq = 0, sentSeq = 0, stopped = false, unsavedSince = 0;
    var editSession = null, lastSavedAt = 0, sentAt = 0, failed = false, saidTooMuch = false, retryMs = 0; // retryMs: how long the last failure waits

    function editSessionId() {
      if (!editSession || Date.now() - lastSavedAt > EDIT_PAUSE_MS) {
        editSession = "e" + Math.random().toString(36).slice(2, 12);
        lastSavedAt = Date.now(); // the last words of a page that goes before this save's answer are of the same session
      }
      return editSession;
    }
    /** Whether a field has words that this save lacks. */
    function wordsLeft(sent, whole) {
      return !!o.typed && (o.busy() || inField()) && JSON.stringify(o.typed(whole).files) !== JSON.stringify(sent.files);
    }
    function changed() {
      if (!pending) unsavedSince = Date.now();
      pending = true; failed = false; seq++;
      clearTimeout(timer);
      if (!stopped) timer = setTimeout(save, Math.max(0, Math.min(SAVE_PAUSE_MS, unsavedSince + SAVE_AT_LEAST_MS - Date.now())));
      tell();
    }
    function save(byItself) { // byItself (true): after a failure; "Not saved" and Save stay until its answer
      clearTimeout(timer);
      if (inFlight) { again = true; return; }
      if (stopped) return;
      failed = false;
      var whole = mergedOver || C.version, sent = o.collect(whole), at = seq;
      if (!Object.keys(sent.files).length) { pending = false; o.status(""); tell(); return; }
      if (!window.hermes || !window.hermes.save) { o.status("failed"); return; }
      inFlight = true; sentSeq = at; unsavedSince = sentAt = Date.now(); if (byItself !== true) o.status("saving");
      window.hermes.save(sent.files, sent.base, editSessionId(), wordsLeft(sent, whole)).then(function (r) {
        retryMs = 0; saidTooMuch = false;
        if (r && r.kept) { // the edit is a version of its own; the next save holds all of it again, on the same version
          if (seq === at) pending = false;
          lastSavedAt = Date.now();
          o.status("saved");
          return;
        }
        if (r && r.conflict) {
          stopped = true; o.status("stopped"); pending = seq !== at;
          kit.toast(o.conflict, 0, "error"); if (window.hermes.history) window.hermes.history.show(null); return;
        }
        if (!r || !r.ok) throw new Error(r && r.error || "save failed");
        landedOn(r);
        lastSavedAt = Date.now();
        sent.landed();
        if (seq === at) pending = false;
        o.status("saved");
        if (o.saved) o.saved();
      }).catch(function (error) {
        failed = true; o.status("failed");
        if (!saidTooMuch && JSON.stringify(sent.files).length > MAX_HELD_CHARS) { saidTooMuch = true; kit.toast(TOO_MUCH, 0, "error"); }
        if (seq !== at || REFUSED.test(error && error.message)) return; // what was typed since has its own pause running
        retryMs = Math.min(RETRY_AT_MOST_MS, (retryMs || 750) * 2);
        timer = setTimeout(save, retryMs, true);
      }).then(function () {
        inFlight = false;
        if (again) { again = false; save(); }
        tell();
      });
    }
    /** A change of this page's own is in version r.version, which holds another's too when r.merged. */
    function landedOn(r) {
      if (r.merged) mergedOver = mergedOver || C.version;
      C.version = r.version;
    }

    // While the person types, drags or has a field or a popover open, and until that is saved, the host lets a newer
    // version wait. A save that failed keeps it waiting: the edit is only here.
    var lookAgain = null, pressing = false, applied = false, told = false, hostWaits = o.canEdit() && !!window.hermes && !!window.hermes.editing;
    var FIELDS = "textarea, select, input:not([type=checkbox]):not([type=range])";
    function inField() { return !!document.activeElement && document.activeElement.matches(FIELDS); }
    function midEdit() { return pending || inFlight || pressing || o.busy() || !!document.querySelector(o.opened) || inField(); }
    /** A step that is over (a drag let go, a press, a text left, a field's value put in) waits for no pause. */
    function saveStep() {
      if (leaving) return sendRest(); // before what the end of the edit draws
      var over = !pressing && !o.busy() && (applied || !inField());
      applied = false;
      if (!over || !pending || inFlight || failed || stopped) return;
      clearTimeout(timer);
      var gap = sentAt + STEP_GAP_MS - Date.now();
      if (gap > 0) timer = setTimeout(save, gap); else save();
    }
    function tell() {
      if (!hostWaits) return;
      if (lookAgain) lookAgain();
      setTimeout(function () { // after what the event itself changes (a focus that moves, an edit that ends)
        saveStep();
        var on = o.canEdit() && !stopped && midEdit();
        if (on === told) return;
        told = on;
        window.hermes.editing(on);
      }, 0);
    }
    if (hostWaits) {
      window.addEventListener("pointerdown", function () { pressing = true; tell(); }, true);
      ["pointerup", "pointercancel", "blur"].forEach(function (t) { window.addEventListener(t, function () { pressing = false; tell(); }, true); });
      window.addEventListener("pointermove", function (e) { if (pressing && !e.buttons) { pressing = false; tell(); } }, true); // released outside the frame
      ["focusin", "focusout", "click", "keyup"].forEach(function (t) { window.addEventListener(t, tell, true); });
      window.addEventListener("change", function () { applied = true; tell(); }, true);
      window.hermes.on("finish", function () { // the person went on elsewhere in Hermes, or reloads the page or its window
        endEdit(o.finish);
        if (pending) save();
        tell();
      });
    }
    /** The field in use gives what was typed in it (its change comes as the focus leaves), then the rest ends. */
    function endEdit(end) {
      if (document.activeElement) document.activeElement.blur();
      end();
    }
    // The page may go any moment: what is being edited ends, and what waits for its pause is saved now, through the host.
    // A window that is loaded again passes nothing on after beforeunload; a frame Hermes takes away gets pagehide only.
    var leaving = false;
    /** Not after a save still on its way: its answer comes to a page that is gone. */
    function sendRest() {
      if (!pending || (inFlight && sentSeq === seq)) return;
      stopped = inFlight = false;
      save();
    }
    function leave() {
      leaving = true;
      if (o.canEdit()) endEdit(o.leave || o.finish);
      leaving = false;
      sendRest();
    }
    window.addEventListener("beforeunload", leave);
    window.addEventListener("pagehide", leave);
    if (hostWaits && window.hermes.unsent) lookAgain = window.hermes.unsent(function () {
      if (stopped || !(pending || inFlight || o.busy() || (o.typed && inField()))) return null;
      var waits = (o.typed || o.collect)(mergedOver || C.version);
      return Object.keys(waits.files).length ? [{ op: "save", args: { files: waits.files, base_version: waits.base || null, edit: editSessionId() } }] : null;
    });

    return { changed: changed, save: save, saveStep: saveStep, tell: tell, landedOn: landedOn, pending: function () { return pending; },
      whole: function () { return mergedOver || C.version; } };
  };
})();
