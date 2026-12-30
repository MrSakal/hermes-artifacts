/* The pictures and videos a person puts in a film: files kept with the artifact (hermes.files), named by its records.
 *
 * window.motionMedia(page) -> { can (files can be given here), pick(kind) -> Promise of {file, kind, seconds, ratio} or null, list() -> Promise of
 *   the names given, fill(el, file) -> the <img> or <video> drawn in el, kindOf(file), ready() -> Promise: all of it is there }.
 * page (motion.js): { T, longest() (the film's longer side, px), arrived() (one can be seen now) }.
 * They are drawn from data: addresses, as an exported frame holds no other. A video is silent: a film's sound is its score. */
(function () {
  "use strict";
  var kit = window.kit, MOST = 8 * 1024 * 1024; // store.py UPLOAD_MAX_BYTES
  var TYPES = { image: "image/png,image/jpeg,image/gif,image/webp", video: "video/mp4,video/webm" };
  function kindOf(file) { return /\.(mp4|webm)$/i.test(file) ? "video" : /\.(png|jpe?g|gif|webp)$/i.test(file) ? "image" : null; }
  function dataUrl(blob) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(reader.error); };
      reader.readAsDataURL(blob);
    });
  }
  /** An <img> or <video> with this address, once it can be drawn. */
  function loaded(node, url) {
    return new Promise(function (resolve, reject) {
      node.addEventListener(node.tagName === "VIDEO" ? "loadeddata" : "load", function () { resolve(node); }, { once: true });
      node.addEventListener("error", reject, { once: true });
      node.src = url;
    });
  }
  function secondsOf(video) {
    if (isFinite(video.duration)) return Promise.resolve(video.duration);
    return new Promise(function (resolve) { // a recorded WebM says its length only once its end was looked for
      video.addEventListener("durationchange", function () { if (isFinite(video.duration)) resolve(video.duration); });
      setTimeout(function () { resolve(10); }, 3000);
      video.currentTime = 1e7;
    });
  }

  window.motionMedia = function (page) {
    var T = page.T, store = window.hermes && window.hermes.files, urls = Object.create(null), waiting = new Set();
    function urlOf(file) {
      if (!urls[file]) {
        urls[file] = store ? store.url(file).then(function (url) { return fetch(url).then(function (r) { return r.blob(); }).then(function (blob) { URL.revokeObjectURL(url); return dataUrl(blob); }); }) : Promise.reject(new Error("no host"));
        urls[file].catch(function () { delete urls[file]; });
      }
      return urls[file];
    }
    function fill(el, file) {
      var node = document.createElement(kindOf(file) === "video" ? "video" : "img");
      node.setAttribute("style", "display:block;position:static;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;border-radius:inherit;object-fit:" + (el.classList.contains("mo-item") ? "cover" : "contain") + ";pointer-events:none");
      if (node.tagName === "VIDEO") { node.muted = true; node.playsInline = true; node.preload = "auto"; } else node.alt = "";
      el.replaceChildren(node);
      var work = urlOf(file).then(function (url) { return loaded(node, url); }).catch(function () { node.style.background = "#8886"; }) // the file is gone: its place shows
        .then(function () { waiting.delete(work); page.arrived(); });
      waiting.add(work);
      return node;
    }
    /** A picture larger than the film, or one that moves, as a still no larger than it. */
    async function made(file) {
      var kind = /^video\//.test(file.type) ? "video" : "image", node = await loaded(document.createElement(kind === "video" ? "video" : "img"), await dataUrl(file));
      var w = node.videoWidth || node.naturalWidth, height = node.videoHeight || node.naturalHeight, share = Math.min(1, page.longest() / Math.max(w, height));
      var name = file.name, out = file;
      if (kind === "image" && (share < 1 || file.type === "image/gif")) {
        var canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(w * share)); canvas.height = Math.max(1, Math.round(height * share));
        canvas.getContext("2d").drawImage(node, 0, 0, canvas.width, canvas.height);
        out = await new Promise(function (resolve) { canvas.toBlob(resolve, "image/webp", 0.9); });
        name = name.replace(/\.\w+$/, "") + ".webp";
      }
      return { kind: kind, name: name, blob: out, ratio: w / height, seconds: kind === "video" ? await secondsOf(node) : null };
    }
    /** A name no file given before has: one of the same name would take its place. */
    async function freeName(name) {
      var taken = (await store.list()).map(function (entry) { return entry.name.toLowerCase(); }), stem = name.replace(/\.\w+$/, "").slice(0, 80), end = name.slice(name.lastIndexOf(".")), free = stem + end;
      for (var n = 2; taken.indexOf(free.toLowerCase()) >= 0; n++) free = stem + " " + n + end;
      return free;
    }
    async function keep(file) {
      if (!file) return null;
      try {
        if (kindOf(file.name) === "video" && file.size > MOST) throw new Error(T.mediaBig);
        var info = await made(file);
        if (info.blob.size > MOST) throw new Error(T.mediaBig);
        var entry = (await store.add(new File([info.blob], await freeName(info.name), { type: info.blob.type })))[0];
        return { file: entry.name, kind: info.kind, seconds: info.seconds, ratio: info.ratio };
      } catch (e) {
        kit.toast(e instanceof Error ? e.message : T.mediaBad, 0, "error");
        return null;
      }
    }
    function pick(kind) {
      return new Promise(function (resolve) {
        var input = document.createElement("input");
        input.type = "file"; input.accept = TYPES[kind];
        input.addEventListener("change", function () { resolve(keep(input.files[0])); });
        input.addEventListener("cancel", function () { resolve(null); });
        input.click();
      });
    }
    /** What is known of a file given before. */
    async function about(file) {
      var kind = kindOf(file), node = await loaded(document.createElement(kind === "video" ? "video" : "img"), await urlOf(file));
      return { file: file, kind: kind, seconds: kind === "video" ? await secondsOf(node) : null, ratio: (node.videoWidth || node.naturalWidth) / (node.videoHeight || node.naturalHeight) };
    }
    return { can: !!store, kindOf: kindOf, pick: pick, keep: keep, about: about, fill: fill,
      list: function () { return store ? store.list().then(function (all) { return all.map(function (entry) { return entry.name; }).filter(kindOf); }) : Promise.resolve([]); },
      ready: function () { return Promise.all(Array.from(waiting)); } };
  };
})();
