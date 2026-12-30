/* Motion's cut: which parts of the scenes play, in what order (modules/recut.json over scenes.json). A clip is one block of
 * the timeline: a scene, or a part of one. A scene's own clip goes by its id; one made by hand (a duplicate, the later half of
 * a split) by "<scene>~<number>".
 *
 * window.motionCut: read(scenes, record) -> every clip in order, those out of the film too: [{key, scene (its id), entry (its
 *   record, a copy), from, to (seconds of the scene), rate (played seconds per second of it), name, transition, motion, out}];
 *   played(clips) -> the ones that play; write(scenes, clips, record) -> the record of them (null: as the code says);
 *   nextKey(record, sceneId); runs(timeline) and places(runs, t, dur, sustained): where the film's sound plays;
 *   sceneIdOf(key); localAt(clip, played) and playedAt(clip, local): its clock; motionOf(value) and movedAt(motion, share, seconds):
 *   the sliders of its movement. scenes: [{id, dur}], in the order of scenes.json. */
(function () {
  "use strict";
  var KEY = /^([a-z][a-z0-9-]{0,31})(?:~(\d{1,4}))?$/, TRANSITIONS = ["fade", "push", "wipe", "iris"], SHORTEST = 0.1;
  function sceneIdOf(key) { var m = KEY.exec(key); return m ? m[1] : null; }
  function finite(v) { return typeof v === "number" && isFinite(v); }
  function rounded(v) { return Math.round(v * 1000) / 1000; }
  /** A text as a label, with a mark where it goes on. */
  function shortened(text, most) { return text.length > most ? text.slice(0, most - 1) + "…" : text; }
  // ------------------------------------------------------------------ how a clip moves (its entry's "motion"): easing, push in, shake, each 0-100
  var MOTION = ["ease", "push", "shake"];
  /** Only the sliders that are on; null: none. */
  function motionOf(value) {
    var kept = {};
    MOTION.forEach(function (key) { if (value && finite(value[key]) && value[key] > 0) kept[key] = Math.min(100, value[key]); });
    return Object.keys(kept).length ? kept : null;
  }
  /** The share of a clip's drawing reached at a share of its time: slow at both ends the more it is eased. */
  function eased(share, motion) {
    if (!motion || !motion.ease || share <= 0 || share >= 1) return share;
    var smooth = share < 0.5 ? 4 * share * share * share : 1 - Math.pow(2 - 2 * share, 3) / 2;
    return share + (smooth - share) * motion.ease / 100;
  }
  function uneased(share, motion) {
    if (!motion || !motion.ease || share <= 0 || share >= 1) return share;
    var low = 0, high = 1;
    for (var i = 0; i < 40; i++) { var middle = (low + high) / 2; if (eased(middle, motion) < share) low = middle; else high = middle; }
    return (low + high) / 2;
  }
  function localAt(clip, played) { return clip.from + eased((played - clip.pstart) / clip.pdur, clip.motion) * (clip.to - clip.from); }
  function playedAt(clip, local) { return clip.pstart + uneased((local - clip.from) / (clip.to - clip.from), clip.motion) * clip.pdur; }
  /** Where the picture stands at a share of the clip, `seconds` into it: {x, y (% of it), turn (degrees), scale}; null: where it was drawn. */
  function movedAt(motion, share, seconds) {
    if (!motion || (!motion.push && !motion.shake)) return null;
    var shake = (motion.shake || 0) / 100;
    function sway(slow, fast) { return rounded(shake * 0.6 * (Math.sin(seconds * slow) + Math.sin(seconds * fast + 1.7))); }
    // the most push leaves words at a usual margin (6%) on the picture; a shaken one is a little larger, its edges never in sight
    return { x: sway(17.3, 29.1), y: sway(21.7, 13.9), turn: sway(11.3, 23.5) / 4, scale: Math.round((1 + 0.14 * (motion.push || 0) / 100 * share) * (1 + 0.045 * shake) * 1e5) / 1e5 };
  }
  function entriesOf(record) {
    var seen = Object.create(null);
    return (record && Array.isArray(record.scenes) ? record.scenes : []).filter(function (entry) {
      if (!entry || typeof entry.id !== "string" || !KEY.test(entry.id) || seen[entry.id]) return false;
      return (seen[entry.id] = true);
    });
  }
  /** The part of a scene that plays; null: its code no longer has that part. A cut that went to the scene's end still does. */
  function partOf(scene, trim) {
    var part = trim && Array.isArray(trim.v) && trim.v;
    if (!part || !finite(part[0]) || !finite(part[1]) || !finite(trim.was)) return { from: 0, to: scene.dur };
    var from = Math.max(0, part[0]), to = part[1] >= trim.was - 1e-6 ? scene.dur : Math.min(part[1], scene.dur);
    return to - from >= Math.min(SHORTEST, scene.dur) - 1e-6 ? { from: from, to: to } : null;
  }
  function read(scenes, record) {
    var byKey = Object.create(null), children = Object.create(null), own = scenes.map(function (scene) { return { id: scene.id }; }), entries = entriesOf(record);
    var copies = entries.filter(function (entry) { return entry.id !== sceneIdOf(entry.id); });
    entries.forEach(function (entry) { own = own.map(function (mine) { return mine.id === entry.id ? entry : mine; }); });
    own.concat(copies).forEach(function (entry) {
      var scene = scenes.filter(function (s) { return s.id === sceneIdOf(entry.id); })[0], isCopy = scene && scene.id !== entry.id;
      var part = scene && partOf(scene, entry.trim);
      if (!scene || (!part && isCopy)) return;
      part = part || { from: 0, to: scene.dur };
      var length = entry.dur && +entry.dur.was === +scene.dur && +entry.dur.v >= scene.dur / 2 && +entry.dur.v <= scene.dur * 3 ? +entry.dur.v : scene.dur;
      byKey[entry.id] = { key: entry.id, scene: scene.id, entry: JSON.parse(JSON.stringify(entry)), from: part.from, to: part.to, length: length, rate: length / scene.dur,
        name: entry.name && typeof entry.name.v === "string" ? entry.name.v.trim() : "", transition: TRANSITIONS.indexOf(entry.transition) >= 0 ? entry.transition : "",
        motion: motionOf(entry.motion), out: entry.out === "hidden" || entry.out === "deleted" ? entry.out : "" };
    });
    // Each clip that was moved says after which one it comes ("": first); the others stand in the order of scenes.json.
    function placeOf(clip) {
      var after = clip.entry.after;
      if (after === "" || (typeof after === "string" && byKey[after] && after !== clip.key)) return after;
      return clip.key === clip.scene ? null : clip.scene;
    }
    var clips = own.concat(entries).map(function (entry) { return byKey[entry.id]; }).filter(function (clip, i, all) { return clip && all.indexOf(clip) === i; });
    clips.forEach(function (clip) { var after = placeOf(clip); if (after != null) (children[after] = children[after] || []).push(clip); });
    var order = [];
    function put(clip) {
      if (order.indexOf(clip) >= 0) return;
      order.push(clip);
      (children[clip.key] || []).forEach(put);
    }
    (children[""] || []).forEach(put);
    clips.forEach(function (clip) { if (placeOf(clip) == null) put(clip); });
    clips.forEach(put); // moved after one another in a ring (two edits put together): none is lost
    return order;
  }
  /** A film never has nothing left to play: with every clip out, all of them play. */
  function played(clips) {
    var kept = clips.filter(function (clip) { return !clip.out; });
    return kept.length ? kept : clips;
  }
  /** The most scenes that still stand in the order of scenes.json: only the others say where they are. */
  function unmoved(scenes, clips) {
    var ids = scenes.map(function (scene) { return scene.id; }), best = [];
    var own = clips.filter(function (clip) { return clip.key === clip.scene; });
    own.forEach(function (clip, i) {
      best[i] = own.slice(0, i).reduce(function (longest, before, j) {
        return ids.indexOf(before.key) < ids.indexOf(clip.key) && best[j].length > longest.length ? best[j] : longest;
      }, []).concat(clip);
    });
    return best.reduce(function (longest, row) { return row.length > longest.length ? row : longest; }, []);
  }
  function write(scenes, clips, record) {
    var still = unmoved(scenes, clips), kept = Object.create(null);
    read(scenes, record).forEach(function (clip) { kept[clip.key] = true; }); // one of these that is not in clips was deleted
    var entries = clips.map(function (clip, i) {
      var entry = clip.entry;
      kept[entry.id] = true;
      if (still.indexOf(clip) >= 0) delete entry.after; else entry.after = i ? clips[i - 1].key : "";
      return entry;
    }).filter(function (entry) { return Object.keys(entry).length > 1; });
    // what does not play now stays: a scene Hermes has taken out, or the part of one it made shorter, may come back
    var orphans = entriesOf(record).filter(function (entry) { return !kept[entry.id]; });
    entries = entries.concat(orphans);
    return entries.length ? Object.assign({}, record, { v: 1, scenes: entries }) : null;
  }
  function nextKey(record, sceneId) {
    return sceneId + "~" + (entriesOf(record).reduce(function (most, entry) {
      var m = KEY.exec(entry.id);
      return m[1] === sceneId && m[2] ? Math.max(most, +m[2]) : most;
    }, 1) + 1);
  }

  // ------------------------------------------------------------------ the sound: written on the film's time, played where its scenes play
  /** The clips that follow one another as they do in the film are one run: the sound goes through it unbroken.
   *  timeline: [{start (of its scene in the film), from, to, pstart, pdur}]. */
  function runs(timeline, filmEnd) {
    var list = [];
    timeline.forEach(function (clip) {
      var from = clip.start + clip.from, to = clip.start + clip.to, last = list[list.length - 1];
      if (last && Math.abs(last.to - from) < 1e-6) { last.to = to; last.clips.push(clip); } else list.push({ from: from, to: to, clips: [clip] });
    });
    if (list.length && Math.abs(list[list.length - 1].to - filmEnd) < 1e-6) list[list.length - 1].ringsOut = true;
    return list;
  }
  function heardAt(run, t) {
    var clip = run.clips.filter(function (c) { return t < c.start + c.to; })[0] || run.clips[run.clips.length - 1];
    return playedAt(clip, t - clip.start);
  }
  /** Where a sound of t (and dur) in the film is heard: [{t, dur}]. One still sounding where a run begins (sustained: a note) is
   *  heard from there on; one that a cut ends stops with it. */
  function places(allRuns, t, dur, sustained) {
    return allRuns.map(function (run) {
      var at = t;
      if (t < run.from - 1e-9) { if (!sustained || dur == null || t + dur < run.from + 0.25) return null; at = run.from; }
      else if (t >= run.to && !run.ringsOut) return null;
      var end = dur == null ? null : run.ringsOut ? t + dur : Math.min(t + dur, run.to), start = heardAt(run, at);
      return { t: start, dur: end == null ? null : Math.max(0.02, heardAt(run, end) - start) };
    }).filter(Boolean);
  }
  window.motionCut = { read: read, played: played, write: write, nextKey: nextKey, sceneIdOf: sceneIdOf, localAt: localAt, playedAt: playedAt, motionOf: motionOf, movedAt: movedAt, runs: runs, places: places, rounded: rounded, shortened: shortened, SHORTEST: SHORTEST };
})();
