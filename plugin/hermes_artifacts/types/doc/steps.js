/* What an undo of the doc's page does, with no page in it (tests/test_doc_steps.py runs this under node).
 * A step holds its tab's blocks before and after it ([{id, md}]); undoing one asks for the edits that turn "after" back
 * into "before" in the doc as it is now, where Hermes may have changed other blocks since.
 *
 * window.docSteps = { share(before, after), between(from, to, now) } */
(function () {
  "use strict";
  function same(a, b) { return String(a).trim() === String(b).trim(); }
  function byId(blocks) { var map = new Map(); blocks.forEach(function (b) { map.set(b.id, b); }); return map; }

  /** "after" made of "before"'s own objects wherever a block did not change: a hundred steps of a long doc stay small.
   *  null: nothing changed. */
  function share(before, after) {
    var had = byId(before), changed = before.length !== after.length;
    var out = after.map(function (b, i) {
      var old = had.get(b.id), kept = old && old.md === b.md ? old : b;
      if (before[i] !== kept) changed = true;
      return kept;
    });
    return changed ? out : null;
  }

  /** The ops that turn `from` into `to` in `now`; null when a block they would write over or remove no longer holds what
   *  the step left in it (someone else changed it since): then nothing is undone. */
  function between(from, to, now) {
    var had = byId(from), wanted = byId(to), here = byId(now), ops = [], clash = false;
    to.forEach(function (b) {
      var old = had.get(b.id), current = here.get(b.id);
      if (!old || same(old.md, b.md)) return;
      if (!current || !same(current.md, old.md)) clash = true;
      ops.push({ op: "replace", block: b.id, md: b.md });
    });
    /** The nearest block before to[i] that is in the doc by then; null: the top. */
    function anchor(i) {
      while (--i >= 0) if (here.has(to[i].id) || !had.has(to[i].id)) return to[i].id;
      return null;
    }
    to.forEach(function (b, i) {
      if (had.has(b.id)) return;
      if (here.has(b.id)) clash = true;
      ops.push({ op: "insert", after: anchor(i), md: b.md, id: b.id, tmp: b.id });
    });
    from.forEach(function (b) {
      if (wanted.has(b.id) || !here.has(b.id)) return;
      if (!same(here.get(b.id).md, b.md)) clash = true;
      ops.push({ op: "delete", block: b.id });
    });
    if (clash) return null;
    // the order of the blocks in both: one that stands elsewhere moves
    var order = from.filter(function (b) { return wanted.has(b.id); }).map(function (b) { return b.id; });
    var goal = to.filter(function (b) { return had.has(b.id); }).map(function (b) { return b.id; });
    var place = new Map(to.map(function (b, i) { return [b.id, i]; }));
    for (var i = 0; i < goal.length; i++) {
      if (order[i] === goal[i]) continue;
      var moved = order[i + 1] === goal[i] ? order[i] : goal[i]; // one block moved down, or one moved up
      order.splice(order.indexOf(moved), 1);
      order.splice(goal.indexOf(moved), 0, moved);
      if (here.has(moved)) ops.push({ op: "move", block: moved, after: anchor(place.get(moved)) });
      if (order[i] !== goal[i]) i--;
    }
    return ops;
  }
  window.docSteps = { share: share, between: between };
})();
