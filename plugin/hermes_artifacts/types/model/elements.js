/* hermes-artifacts: the elements inside a mesh file of a 3D model: the file's own named pieces (glTF nodes, OBJ groups,
   3MF objects, FBX and Collada nodes) as a tree, each with a key that stays the same as long as the names in the file do.
   A building element's key is its GlobalId, which lasts through a new export. An element's id in the page and in model.json
   is "<part id>/<key>"; hermes_artifacts/model_reads.py makes the same keys from a GLB or glTF file. Classic script: window.modelElements; under node: module.exports. */
(function (root) {
  'use strict';

  var NAME_CHARS = 60, MAX_DEPTH = 64;
  var PROP_ROWS = 200, PROP_CHARS = 500, PROP_DEPTH = 4;
  var GLOBAL_ID = /^[0-9A-Za-z_$]{22}$/, SETS = 60;

  function hasMesh(object) {
    var found = false;
    object.traverse(function (o) { if (o.isMesh) found = true; });
    return found;
  }
  /** A name as one step of a key: no slash, no control character, at most NAME_CHARS. */
  function step(name) {
    var clean = String(name == null ? '' : name).replace(/[\u0000-\u001f\/]/g, '_');
    return Array.from(clean).slice(0, NAME_CHARS).join('') || 'element';
  }
  /** The steps of siblings: the second of one name gets "~2", the third "~3". */
  function siblingSteps() {
    var used = Object.create(null);
    return function (name) {
      var base = step(name), key = base, n = used[base] || 1; // the last number tried for this name
      while (used[key]) key = base + '~' + (++n);
      used[base] = n;
      used[key] = used[key] || 1;
      return key;
    };
  }
  /** A node's extras with the property sets it shares with others (ifc.js: numbers into the file's one list of [name,
      {property: value}]) put in by their names; the later of two sets of one name wins. */
  function withSets(extras, table) {
    if (!Array.isArray(extras.propertySets) || !Array.isArray(table)) return extras;
    var out = Object.assign({}, extras);
    delete out.propertySets;
    extras.propertySets.slice(0, SETS).forEach(function (number) {
      var set = table[number];
      if (Array.isArray(set) && set[1] && typeof set[1] === 'object') out[set[0]] = out[set[0]] && typeof out[set[0]] === 'object' ? Object.assign({}, out[set[0]], set[1]) : set[1];
    });
    return out;
  }
  /** What ifc.js says of an element's round faces, taken out of its properties: {exact: {size, area, volume} in metres, or
      null; approximate: they are only in the mesh, as flat facets}. */
  function amountsOf(props) {
    var said = props.Exact, numbers = said && Array.isArray(said.size) && said.size.length === 3 ? said.size.concat(said.area, said.volume) : [NaN];
    var amounts = { exact: numbers.every(function (v) { return typeof v === 'number' && v >= 0 && isFinite(v); }) ? said : null, approximate: props.Approximate === true };
    delete props.Exact; delete props.Approximate;
    return amounts;
  }
  /** The volume the file itself gives an element, with its name: "NetVolume 2.4 m3", or null. */
  function volumeInFile(props) {
    var sets = Object.keys(props).map(function (name) { return props[name]; }).filter(function (set) { return set && typeof set === 'object'; });
    var found = null;
    ['NetVolume', 'GrossVolume'].forEach(function (name) { sets.forEach(function (set) { if (!found && set[name] != null && typeof set[name] !== 'object') found = name + ' ' + set[name]; }); });
    return found;
  }
  /** The elements below `top` in file order: [{key, name, parent (an index, -1 at the top), depth, props, triangles,
      exact, approximate (amountsOf)}].
      sourceOf(object) -> {name, props}, or null for an object that is only a step of the loader's (its children count as
      its parent's). Every object's userData is emptied (a file's own data never acts as the page's marks) and an
      element's object gets userData.element, its index. */
  function describe(top, sourceOf, triangleCount) {
    var list = [], globalIds = new Set();
    function visit(object, parent, depth, nextStep) {
      if (depth > MAX_DEPTH) throw Object.assign(new Error('the file nests its elements deeper than ' + MAX_DEPTH + ' levels'), { code: 'tooComplex' });
      object.children.forEach(function (child) {
        var source = hasMesh(child) ? sourceOf(child) : null;
        child.userData = {};
        if (!source) { visit(child, parent, depth, nextStep); return; }
        var step = nextStep(source.name), index = list.length, globalId = source.props && source.props.GlobalId, key = parent < 0 ? step : list[parent].key + '/' + step;
        if (typeof globalId === 'string' && GLOBAL_ID.test(globalId) && !globalIds.has(globalId)) { key = globalId; globalIds.add(globalId); }
        list.push({ key: key, name: String(source.name || step), parent: parent, depth: depth, props: source.props || {}, triangles: 0 });
        Object.assign(list[index], amountsOf(list[index].props));
        child.userData.element = index;
        visit(child, index, depth + 1, siblingSteps());
      });
      if (object.isMesh && parent >= 0) list[parent].triangles += triangleCount(object.geometry);
    }
    top.userData = {};
    visit(top, -1, 0, siblingSteps());
    // an element's count holds its children's too (a parent always comes before them)
    for (var i = list.length - 1; i >= 0; i--) if (list[i].parent >= 0) list[list[i].parent].triangles += list[i].triangles;
    return list;
  }
  /** An element's properties as rows [["Pset_Wall.FireRating", "EI 60"], ...]: nested ones by their path, long ones cut. */
  function propertyRows(props) {
    var rows = [];
    function add(value, path, depth) {
      if (rows.length >= PROP_ROWS || value == null) return;
      if (typeof value === 'object' && depth < PROP_DEPTH && !(Array.isArray(value) && value.every(function (x) { return x === null || typeof x !== 'object'; }))) {
        Object.keys(value).forEach(function (name) { add(value[name], path ? path + '.' + name : name, depth + 1); });
        return;
      }
      var text = typeof value === 'object' ? JSON.stringify(value) : String(value);
      rows.push([path || 'value', text.slice(0, PROP_CHARS)]);
    }
    add(props, '', 0);
    return rows;
  }
  /** The indexes of the elements whose name, key or a property holds every word of `text`, letter case aside. */
  function search(list, text) {
    var words = String(text).toLowerCase().split(/\s+/).filter(Boolean);
    return list.reduce(function (hits, element, index) {
      if (element.searchText === undefined) {
        element.searchText = (element.key + ' ' + element.name + ' ' + propertyRows(element.props).map(function (row) { return row.join(' '); }).join(' ')).toLowerCase();
      }
      if (words.every(function (word) { return element.searchText.indexOf(word) >= 0; })) hits.push(index);
      return hits;
    }, []);
  }

  var api = { describe: describe, withSets: withSets, volumeInFile: volumeInFile, propertyRows: propertyRows, search: search };
  if (root) root.modelElements = api;
  if (typeof module === 'object' && module && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
