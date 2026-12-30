/* hermes-artifacts: an IFC file on its way into the 3D page: how far its conversion (ifc.js) is, with a way to stop it, and
   the .ifc files Hermes published, which become GLB files the first time the model is open.
   Classic script: window.modelImporting(T, files) -> {ifcToGlb, published}. T: the page's words; files: the artifact's. */
(function () {
  'use strict';
  var LIBRARY = 'web-ifc-api-iife.js';

  window.modelImporting = function (T, files) {
    var kit = window.kit, h = kit.h, refused = Object.create(null); // src -> why a published file is not shown
    var wasm = null, missing = false; // the reader's WebAssembly (base64), once this page has it; missing: it has to be downloaded first

    /** The reader's WebAssembly. While the machine Hermes runs on lacks it, the cover says what would be downloaded from
        where, and nothing is until the person clicks Download. */
    function reader(cover, step, cancel) {
      function given(answer) {
        missing = !answer.wasm;
        if (answer.wasm) return (wasm = answer.wasm);
        return new Promise(function (resolve) {
          step.textContent = answer.failed ? T.ifcReader[answer.failed] : T.ifcReader.ask;
          var get = h('button', { type: 'button', 'class': 'kit-btn md-get', text: answer.failed ? T.ifcReader.retry : T.ifcReader.download, onclick: function () {
            get.remove();
            cancel.focus();
            step.textContent = T.ifcReader.loading;
            resolve(window.hermes.ifcReader(true).catch(function () { return { failed: 'noAnswer' }; }).then(given));
          } });
          cover.insertBefore(get, cancel);
        });
      }
      return wasm ? Promise.resolve(wasm) : window.hermes.ifcReader(false).then(given);
    }
    /** Asks for the library and converts; the page is covered meanwhile, with the step it is at and a Cancel button. */
    function ifcToGlb(bytes) {
      var step = h('div', { role: 'status', text: T.ifcSteps.open }), work = null, stopped = false, stop;
      var cancelled = new Promise(function (_, reject) {
        stop = function () {
          stopped = true;
          if (work) work.stop();
          reject(Object.assign(new Error('stopped'), { code: missing ? 'noReader' : 'stopped' }));
        };
      });
      var cancel = h('button', { type: 'button', 'class': 'kit-btn', text: T.cancel, onclick: function () { stop(); } });
      var cover = h('div', { 'class': 'md-busy is-step' }, [step, cancel]);
      cover.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.stopPropagation(); cancel.click(); } });
      document.body.appendChild(cover);
      cancel.focus();
      var converted = Promise.all([window.hermes.vendor(LIBRARY), reader(cover, step, cancel)]).then(function (loaded) {
        if (stopped) return null; // the person has their answer already
        step.textContent = T.ifcSteps.open;
        work = window.modelIfc.start(bytes, loaded[0], loaded[1], function (name, at, all) {
          step.textContent = T.ifcSteps[name] + (name === 'shapes' && all ? ' ' + Math.round(at / all * 100) + '%' : '');
        });
        return work.done;
      });
      return Promise.race([cancelled, converted]).finally(function () { cover.remove(); });
    }
    function reason(e) {
      var words = T.refused[e.code];
      return typeof words === 'function' ? words(e) : words || String(e && e.message || e);
    }
    /** Turns published .ifc files into GLB files, one after the other: replaced(path, glb) puts each in place; one that
        can't be read stays as it is, with its reason in `refused`. */
    function published(sources, replaced) {
      var declined = null; // the reader was not wanted: asked once, not for every file
      return sources.reduce(function (before, src) {
        return before.then(function () {
          if (declined) throw declined;
          return ifcToGlb(bytesOf(files[src]));
        }).then(function (made) { replaced(src, made.glb); }).catch(function (e) {
          if (e.code === 'noReader') declined = e;
          refused[src] = e.code === 'noReader' ? T.refused.notLoaded : reason(e);
        });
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
