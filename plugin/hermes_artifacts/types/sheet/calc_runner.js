/* Formula values for a whole workbook, computed outside the page (calc.py starts this under node).
   argv: <path of formula.js> [max output bytes]
   stdin:  {"locale": "en" | "hu", "sheets": [{"name", "cells": {A1: raw}, "charts": ["F2", ...]}]}
   stdout: {"sheets": [{A1: value}, ...]} in the same order, formula cells and what a pivot table shows only, each value as the
   page posts it (sheet.js sendVals): number | string | boolean | null | {"error": "#DIV/0!"}.
   Under calc_worker.js (process.kept) also {"locale", "changes": [{A1: raw | null}, ...]}: the last workbook with these cells
   changed (null: emptied); the answer then holds only the values that changed, null for one that is gone.
   Reads and writes nothing else. */
'use strict';
var F = require(process.argv[2]);
var MAX_OUT = +process.argv[3] || 32 * 1024 * 1024;
var MAX_TEXT = 4000;  // sheets.py MAX_TEXT: a longer text is not a cell value

function isFormula(v) { return typeof v === 'string' && v.length > 1 && v.charAt(0) === '='; }
var KEY = /^([A-Z]{1,3})([0-9]+)$/;

// The extent the page gives the engine (sheet.js used()): the last row and column holding a
// value, reaching past a chart's anchor.
function extent(s) {
  var mr = -1, mc = -1, k, m, i, r, c;
  for (k in s.cells) {
    m = KEY.exec(k);
    if (!m) continue;
    r = +m[2] - 1; c = F.colIndex(m[1]);
    if (r > mr) mr = r;
    if (c > mc) mc = c;
  }
  for (i = 0; i < s.charts.length; i++) {
    m = KEY.exec(String(s.charts[i] || '').toUpperCase().replace(/\$/g, ''));
    if (m) { mr = Math.max(mr, +m[2] - 1 + 10); mc = Math.max(mc, F.colIndex(m[1]) + 4); }
  }
  return { rows: mr + 1, cols: mc + 1 };
}

/** The cells that hold a pivot table: [{key, r, c}], in the order of the rows: where two would show, the first does. */
function anchors(cells) {
  return Object.keys(cells).filter(function (k) { return typeof cells[k] === 'string' && /^=PIVOT\(/i.test(cells[k]); }).map(function (k) {
    var m = KEY.exec(k);
    return m && { key: k, r: +m[2] - 1, c: F.colIndex(m[1]) };
  }).filter(Boolean).sort(function (a, b) { return a.r - b.r || a.c - b.c; });
}

function same(a, b) { return a === b || !!(a && b && a.error && a.error === b.error); }

function compute(inp) {
  var kept = process.kept || {}, book = inp.changes && kept.book;
  kept.book = null;  // until this answer is there: one that failed half way is not built on
  if (book) change(book, inp.changes); else book = open(inp);
  var out = book.sheets.map(function (s, i) { return news(book.wb, s, inp.changes ? Object.keys(inp.changes[i]) : []); });
  kept.book = book;
  return out;
}

function change(book, changes) {
  book.sheets.forEach(function (s, i) {
    var keys = Object.keys(changes[i]);
    keys.forEach(function (k) {
      if (changes[i][k] === null) delete s.cells[k]; else s.cells[k] = changes[i][k];
      if (isFormula(s.cells[k])) s.formulas.add(k); else s.formulas.delete(k);
    });
    if (keys.length) { s.ext = null; s.anchors = anchors(s.cells); }
  });
  book.sheets.forEach(function (s, i) { book.wb.invalidateCells(s.name, Object.keys(changes[i])); });
}

/** The values of a sheet that are not what they were (s.vals); null: none any more, for a cell of `changed` or of a pivot table. */
function news(wb, s, changed) {
  var out = {}, spilled = new Set();
  function keep(k) {
    var v;
    try { v = wb.value(s.name, k); } catch (e) { v = { error: '#VALUE!' }; }
    if (v && typeof v === 'object') v = v.error ? { error: String(v.error) } : null;
    else if (v === undefined || (typeof v === 'number' && !isFinite(v))) v = null;
    else if (typeof v === 'string' && v.length > MAX_TEXT) v = null;
    if (!s.vals.has(k) || !same(v, s.vals.get(k))) { s.vals.set(k, v); out[k] = v; }
  }
  s.formulas.forEach(keep);
  s.anchors.forEach(function (a) {
    var spill = wb.spill(s.name, a.key);
    for (var r = 0; spill && r < spill.h; r++) for (var c = 0; c < spill.w; c++) if (r || c) spilled.add(F.colName(a.c + c) + (a.r + r + 1));
  });
  spilled.forEach(keep);
  changed.concat(Array.from(s.spilled)).forEach(function (k) {
    if (s.vals.has(k) && !s.formulas.has(k) && !spilled.has(k)) { s.vals.delete(k); out[k] = null; }
  });
  s.spilled = spilled;
  return out;
}

function open(inp) {
  var by = new Map(), names = [], sheets = [];
  (inp.sheets || []).forEach(function (s) {
    var one = { name: String(s.name), cells: s.cells || {}, charts: s.charts || [], ext: null, anchors: anchors(s.cells || {}),
      formulas: new Set(), spilled: new Set(), vals: new Map() };
    for (var k in one.cells) if (isFormula(one.cells[k])) one.formulas.add(k);
    sheets.push(one); names.push(one.name);
    if (!by.has(one.name.toLowerCase())) by.set(one.name.toLowerCase(), one);
  });
  function find(name) { return by.get(String(name).toLowerCase()); }
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  var wb = F.workbook(
    function (name, k) { var s = find(name); return s && own(s.cells, k) ? s.cells[k] : undefined; },
    function () { return names; },
    function (name) { var s = find(name); return s ? (s.ext || (s.ext = extent(s))) : { rows: 0, cols: 0 }; },
    { locale: inp.locale === 'hu' ? 'hu' : 'en', anchors: function (name) { var s = find(name); return s ? s.anchors : []; } });
  return { sheets: sheets, wb: wb };
}

var chunks = [];
process.stdin.on('data', function (d) { chunks.push(d); });
process.stdin.on('end', function () {
  var text;
  try { text = JSON.stringify({ sheets: compute(JSON.parse(Buffer.concat(chunks).toString('utf8'))) }); }
  catch (e) { process.exitCode = 2; return; }
  if (Buffer.byteLength(text, 'utf8') > MAX_OUT) { process.exitCode = 3; return; }
  process.stdout.write(text);
});
