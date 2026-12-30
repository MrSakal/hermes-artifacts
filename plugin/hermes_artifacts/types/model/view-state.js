/* hermes-artifacts: what is on screen of a 3D model as plain data, in the form model.json keeps a saved view (views[], show):
   {cam: [x, y, z], target, ortho, height (mm across an orthographic view), section (one, or a list: {axis, at, flip},
   {normal, at, flip} or {box: [low, high]}), hide, ghost, isolate, select (part or element ids), ghostOthers (what is not
   isolated shows faintly), layersOff (tags), explode (0 to 1), display, dims (whether the dimensions show)}. A key that is
   missing leaves that as it is; null or an empty list clears it. Classic script: window.modelViewState; under node:
   module.exports. */
(function (root) {
  'use strict';

  var ID_LISTS = ['hide', 'ghost', 'isolate', 'select'];
  var LISTED = 5000; // ids of one list kept in a saved view (models.py MAX_HIDDEN)
  var MAX_SECTIONS = 6;

  function rounded(v) { return Math.round(v * 100) / 100 || 0; }
  /** The state without the parts, elements and layers that are no longer there. */
  function onlyExisting(state, hasId, hasLayer) {
    var out = Object.assign({}, state);
    ID_LISTS.forEach(function (key) { if (Array.isArray(out[key])) out[key] = out[key].filter(hasId); });
    if (Array.isArray(out.layersOff)) out.layersOff = out.layersOff.filter(hasLayer);
    return out;
  }
  /** The cuts of a view's `section` as a list, whatever way it was written. */
  function sections(section) {
    return (Array.isArray(section) ? section : [section]).filter(function (s) {
      return s && typeof s === 'object' && (Array.isArray(s.box) || Array.isArray(s.normal) || ['x', 'y', 'z'].indexOf(s.axis) >= 0);
    }).slice(0, MAX_SECTIONS);
  }
  /** A list of cuts as a view keeps it: none, the one, or the list. */
  function sectionOf(list) { return !list.length ? null : list.length === 1 ? list[0] : list; }
  /** A saved view of model.json from the state on screen: everything said, so it looks the same whatever was on before. */
  function toView(state, id, name) {
    var view = { id: id, name: name, cam: state.cam.map(rounded), target: state.target.map(rounded), section: state.section };
    if (state.ortho) { view.ortho = true; view.height = rounded(state.height); }
    ['hide', 'ghost', 'isolate', 'layersOff'].forEach(function (key) { view[key] = (state[key] || []).slice(0, LISTED); });
    view.ghostOthers = !!state.ghostOthers;
    view.dims = state.dims !== false;
    view.explode = state.explode ? rounded(state.explode) : 0;
    view.display = state.display;
    return view;
  }
  /** What a version of model.json asks to be shown: its `show` (a view, or the id of one of its views), or null. */
  function wanted(model) {
    if (typeof model.show !== 'string') return model.show && typeof model.show === 'object' && !Array.isArray(model.show) ? model.show : null;
    return (Array.isArray(model.views) ? model.views : []).filter(function (v) { return v && v.id === model.show; })[0] || null;
  }

  var api = { MAX_SECTIONS: MAX_SECTIONS, sections: sections, sectionOf: sectionOf, onlyExisting: onlyExisting, toView: toView, wanted: wanted };
  if (root) root.modelViewState = api;
  if (typeof module === 'object' && module && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
