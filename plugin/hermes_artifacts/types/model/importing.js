/* hermes-artifacts: an IFC file on its way into the 3D page: how far its conversion (ifc.js) is, with a way to stop it, and
   the .ifc files Hermes published, which become GLB files the first time the model is open.
   Classic script: window.modelImporting(T, files) -> {ifcToGlb, published}. T: the page's words; files: the artifact's. */
(function () {
  'use strict';
  var LIBRARY = 'web-ifc.bundle.js';

  window.modelImporting = function (T, files) {
    var kit = window.kit, h = kit.h, refused = Object.create(null); // src -> why a published file is not shown

    /** Asks for the library and converts; the page is covered meanwhile, with the step it is at and a Cancel button. */
    function ifcToGlb(bytes) {
      var step = h('div', { role: 'status', text: T.ifcSteps.open }), work = null, stopped = false;
      var cancel = h('button', { type: 'button', 'class': 'kit-btn', text: T.cancel, onclick: function () { stopped = true; if (work) work.stop(); } });
      var cover = h('div', { 'class': 'md-busy is-step' }, [step, cancel]);
      cover.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.stopPropagation(); cancel.click(); } });
      document.body.appendChild(cover);
      cancel.focus();
      return window.hermes.vendor(LIBRARY).then(function (library) {
        if (stopped) throw Object.assign(new Error('stopped'), { code: 'stopped' });
        work = window.modelIfc.start(bytes, library, function (name, at, all) {
          step.textContent = T.ifcSteps[name] + (name === 'shapes' && all ? ' ' + Math.round(at / all * 100) + '%' : '');
        });
        return work.done;
      }).finally(function () { cover.remove(); });
    }
    function reason(e) {
      var words = T.refused[e.code];
      return typeof words === 'function' ? words(e) : words || String(e && e.message || e);
    }
    /** Turns published .ifc files into GLB files, one after the other: replaced(path, glb) puts each in place; one that
        can't be read stays as it is, with its reason in `refused`. */
    function published(sources, replaced) {
      return sources.reduce(function (before, src) {
        return before.then(function () {
          return ifcToGlb(bytesOf(files[src]));
        }).then(function (made) { replaced(src, made.glb); }).catch(function (e) { refused[src] = reason(e); });
      }, Promise.resolve());
    }
    function bytesOf(url) {
      var binary = atob(String(url).slice(String(url).indexOf(',') + 1)), out = new Uint8Array(binary.length);
      for (var i = 0; i < out.length; i++) out[i] = binary.charCodeAt(i);
      return out;
    }
    return { ifcToGlb: ifcToGlb, published: published, reason: reason, refused: refused };
  };
})();
