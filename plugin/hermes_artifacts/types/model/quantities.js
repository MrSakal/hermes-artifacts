/* hermes-artifacts: the amounts of a 3D model (volume, area, length, count) as a table for the CSV and for Hermes. Measured
   part by part while the page is idle, each part once until it changes; build.js does the measuring.
   Classic script: window.modelQuantities; under node: module.exports. */
(function (root) {
  'use strict';

  var STORED_CHARS = 100000; // the page's stored values hold 256 KB in all
  var SLICE_MS = 8;
  var known = new WeakMap(); // a build's record -> its rows

  /** A part's rows: its elements' when its file has several with a shape, else its own. */
  function* rowsOf(kit, built, record) {
    if (!known.has(record)) {
      var inside = [];
      if (record.elements) for (var row of kit.measureElements(built, record)) { inside.push(row); yield; }
      if (inside.length < 2) {
        var whole = kit.measureRecord(built, record), only = inside[0];
        if (only) ['volume', 'area', 'size', 'length', 'volumeTotal', 'areaTotal', 'building', 'approximate', 'volumeInFile'].forEach(function (field) { whole[field] = only[field]; });
        inside = [whole];
      }
      known.set(record, inside);
    }
    return known.get(record);
  }
  function* tableInSteps(kit, built) {
    var rows = [];
    for (var record of measured(built)) { rows = rows.concat(yield* rowsOf(kit, built, record)); yield; }
    return rows;
  }
  function measured(built) { return built._records.filter(function (r) { return r.kind !== 'group'; }); }
  /** Every row at once (the CSV). */
  function table(kit, built) {
    built.root.updateMatrixWorld(true);
    var work = tableInSteps(kit, built), step;
    do step = work.next(); while (!step.done);
    return step.value;
  }
  /** Every row, in slices that leave the page free; null when still(), asked between slices, says no. */
  function tableWhenIdle(kit, built, still) {
    var work = tableInSteps(kit, built);
    return new Promise(function (done, failed) {
      (function slice() {
        if (!still()) return done(null);
        try {
          var until = performance.now() + SLICE_MS, step;
          built.root.updateMatrixWorld(true);
          do step = work.next(); while (!step.done && performance.now() < until);
        } catch (e) { return failed(e); }
        if (step.done) done(step.value); else setTimeout(slice, 0);
      })();
    });
  }
  function significant(v) { return v == null ? null : +v.toPrecision(6); }
  function sums(rows, key) {
    var out = Object.create(null);
    rows.forEach(function (r) {
      var of = out[r[key] || ''] || (out[r[key] || ''] = { count: 0, volume: 0, area: 0, length: 0, open: 0, approximate: 0 });
      of.count += r.count; of.area += (r.areaTotal || 0) / 1e6; of.length += r.length * r.count / 1000;
      if (r.approximate) of.approximate += r.count;
      if (r.volumeTotal == null) of.open += r.count; else of.volume += r.volumeTotal / 1e9;
    });
    return Object.keys(out).sort().map(function (name) { var o = out[name]; return [name, o.count, significant(o.volume), significant(o.area), significant(o.length), o.open, o.approximate]; });
  }
  /** The table as it is kept for Hermes (model_reads.py reads it): m3, m2 and m; the rows that fit, the sums of all. */
  function forHermes(rows, version, outside) {
    var kept = { version: version, rows: [], more: 0, layers: sums(rows, 'tag').slice(0, 200), materials: sums(rows, 'mat').slice(0, 200),
      building: sums(rows.filter(function (r) { return r.building; }), 'building').slice(0, 200), outside: outside }, chars = JSON.stringify(kept).length;
    rows.forEach(function (r) {
      var row = [r.id, r.name.slice(0, 80), r.kind, r.mat, r.tag, r.count, significant(r.volume == null ? null : r.volume / 1e9), significant(r.area == null ? null : r.area / 1e6), significant(r.length / 1000), r.size.map(significant), r.hidden ? 1 : 0, r.approximate ? 1 : 0, r.volumeInFile || null];
      chars += JSON.stringify(row).length + 1;
      if (chars > STORED_CHARS) kept.more++; else kept.rows.push(row);
    });
    return kept;
  }

  var api = { table: table, tableWhenIdle: tableWhenIdle, forHermes: forHermes };
  if (root) root.modelQuantities = api;
  if (typeof module === 'object' && module && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
