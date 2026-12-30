/* The pictures of the timeline's blocks (a strip of frames each, as an editor's film track) and of the storyboard's cards.
 * Only those in sight are drawn, one at a time while the page is idle, and each is kept until what it shows has changed:
 * a scrub, a scroll or a zoom draws none again.
 *
 * window.motionStrip(page) -> { draw(), changed() }. page (motion.js): { blocks() ([{clip, el}] of the timeline), cards() ([{clip, el}]
 *   of the storyboard), room() (the part of the timeline in sight: {left, right} in the window), ratio(), lookOf(clip) (a text that is
 *   another once the clip looks different), busy(), picture(clip, second of it as played, height) -> Promise of an image's URL }. */
(function () {
  "use strict";
  window.motionStrip = function (page) {
    var TILE_HEIGHT = 80, CARD_HEIGHT = 200, MOST = 600; // the pictures kept: some 4 KB each
    var pictures = new Map(); // by place (a clip, a second of it, a height): {look, url}, the longest unused first
    var wanted = new Map(), working = false, timer = null, looks = {};

    /** What was changed shows in some pictures: which ones is asked again. */
    function changed() { looks = {}; draw(); }
    function lookOf(clip) { return looks[clip.clip] || (looks[clip.clip] = page.lookOf(clip)); }
    /** An element's picture: the one kept (an old one until the new one is there), or wanted. */
    function show(el, clip, second, height) {
      var place = clip.clip + "@" + second + "/" + height, kept = pictures.get(place), look = lookOf(clip);
      if (kept) { pictures.delete(place); pictures.set(place, kept); }
      if (el.getAttribute("data-place") !== place || (kept && el.pictured !== kept.url)) {
        el.setAttribute("data-place", place);
        el.pictured = kept ? kept.url : "";
        el.style.backgroundImage = kept ? 'url("' + kept.url + '")' : "";
      }
      if (kept && kept.look === look) return;
      if (!wanted.has(place)) wanted.set(place, { place: place, clip: clip, second: second, height: height, look: look, els: [] });
      wanted.get(place).els.push(el);
    }
    function draw() {
      var width = TILE_HEIGHT * page.ratio(), room = page.room(), blocks = page.blocks();
      var boxes = blocks.map(function (block) { return block.el.getBoundingClientRect(); });
      wanted = new Map();
      blocks.forEach(function (block, i) {
        var box = boxes[i], tiles = block.el.children;
        var first = Math.max(0, Math.floor((room.left - box.left) / width)), end = Math.ceil((Math.min(room.right, box.right) - box.left) / width), count = Math.max(0, end - first);
        var step = width / box.width * block.clip.pdur > 0.5 ? 0.25 : 0.1; // the seconds a picture is taken at: few enough that another width finds most of them kept
        while (tiles.length > count) tiles[tiles.length - 1].remove();
        while (tiles.length < count) block.el.appendChild(document.createElement("i"));
        for (var n = 0; n < count; n++) {
          var left = (first + n) * width, share = Math.min(left + width / 2, (left + box.width) / 2) / box.width; // the frame at its middle: at its start a scene has mostly not come in yet
          tiles[n].style.left = left + "px";
          show(tiles[n], block.clip, Math.round(share * block.clip.pdur / step) * step, TILE_HEIGHT * 2);
        }
      });
      page.cards().forEach(function (card) { show(card.el, card.clip, Math.round(card.clip.pdur * 5) / 10, CARD_HEIGHT); });
      work();
    }
    function later(ms) { clearTimeout(timer); timer = setTimeout(work, ms); }
    function work() {
      if (working || !wanted.size) return;
      if (page.busy()) { later(300); return; }
      working = true;
      requestIdleCallback(async function () {
        var job = wanted.values().next().value, url = null;
        try { url = job && await page.picture(job.clip, job.second, job.height); } catch (e) { wanted.delete(job.place); } // this one stays without
        working = false;
        var due = job && wanted.get(job.place); // asked again meanwhile, looking the same: this one is it
        if (url && due && due.look === job.look) {
          wanted.delete(job.place);
          pictures.set(job.place, { look: job.look, url: url });
          if (pictures.size > MOST) pictures.delete(pictures.keys().next().value);
          due.els.forEach(function (el) { el.pictured = url; el.style.backgroundImage = 'url("' + url + '")'; });
        }
        if (url) work(); else later(300);
      }, { timeout: 500 });
    }
    return { draw: draw, changed: changed };
  };
})();
