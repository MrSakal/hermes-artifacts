/* hermes-artifacts: how good a frame of a 3D model may be, by how long frames really take on this machine (never by what
   its graphics card is called). At rest a model is always drawn in full; while something moves, a machine that cannot keep
   up gets cheaper frames, a step at a time. Within one movement the steps only go down, and a step that was too slow is not
   tried again for a minute, so the picture never jumps back and forth. Classic script: window.modelQuality; under node:
   module.exports. */
(function (root) {
  "use strict";

  // ratio: of the resolution at rest; edges, coarse: drawing.js
  var STEPS = [
    { ratio: 1, edges: true, coarse: false },
    { ratio: 0.75, edges: true, coarse: true },
    { ratio: 0.5, edges: true, coarse: true },
    { ratio: 0.5, edges: false, coarse: true },
    { ratio: 0.35, edges: false, coarse: true }
  ];
  var TOO_SLOW_MS = 36;      // between two frames: 30 a second (33 ms) are the least
  var FAR_TOO_SLOW_MS = 100; // one such frame is enough to step down
  var EASY_MS = 19;          // a movement at the screen's own pace may try one step up the next time
  var FRAMES_ASKED = 3;      // slow ones in a row, so one hiccup changes nothing
  var FRAMES_EASY = 20;
  var REMEMBERED_MS = 60000;
  var CAREFUL_STEP = 2;

  function modelQuality(choice) {
    var step = 0, gaps = [], failedAt = [], restMs = 0, careful = false;
    function lower(now) { failedAt[step] = now; if (step < STEPS.length - 1) step++; gaps = []; }
    return {
      choice: function (next) { if (next) { choice = next; step = 0; failedAt = []; gaps = []; } return choice; },
      /** The model or the view's size changed much: what was too slow may not be now. big: too much to try in full before
          a whole picture was timed. */
      forget: function (big) { careful = !!big && choice === "auto"; step = careful ? CAREFUL_STEP : 0; failedAt = []; gaps = []; restMs = 0; },
      /** How a frame of a movement is drawn; null: in full. */
      moving: function () { return choice === "high" ? null : choice === "fast" ? STEPS[STEPS.length - 1] : step ? STEPS[step] : null; },
      step: function () { return step; },
      /** The time from one frame of a movement to the next. */
      gap: function (ms, now) {
        if (choice !== "auto") return;
        gaps.push(ms);
        var last = gaps.slice(-FRAMES_ASKED);
        if (ms > FAR_TOO_SLOW_MS || (last.length === FRAMES_ASKED && Math.min.apply(null, last) > TOO_SLOW_MS)) lower(now);
      },
      ended: function (now) {
        var easy = gaps.length >= FRAMES_EASY && gaps.slice().sort(function (a, b) { return a - b; })[Math.floor(gaps.length * 0.9)] <= EASY_MS;
        gaps = [];
        if (choice === "auto" && easy && step && !(now - failedAt[step - 1] < REMEMBERED_MS)) step--;
      },
      /** What a full frame took, to its last pixel: the first movement starts at the step this asks for. */
      rested: function (ms, now) {
        restMs = ms;
        if (careful) { careful = false; step = 0; }
        var least = ms > 200 ? 3 : ms > 60 ? 2 : ms > TOO_SLOW_MS ? 1 : 0;
        while (choice === "auto" && step < least) lower(now);
      },
      restMs: function () { return restMs; },
      /** Whether a full frame takes so long that a change shows a cheap one first. */
      heavy: function () { return choice !== "high" && restMs > 60; }
    };
  }

  root.modelQuality = modelQuality;
  if (typeof module === "object" && module && module.exports) module.exports = modelQuality;
})(typeof window !== "undefined" ? window : globalThis);
