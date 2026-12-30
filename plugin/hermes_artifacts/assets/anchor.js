/* Which element a comment is on once the page has a new version. A selector that ends in a place ("p:nth-of-type(3)")
 * names whatever stands there now; one that ends in an id names its element. So for a place, the element has to be
 * known again: by its words, or by what stood beside it (near) when only its words changed. Neither: its place is gone,
 * said so rather than pointing at another element. Pure but for nearOf, which reads the page. */
(function () {
  "use strict";
  var KEPT_WORDS = 200, NEAR_WORDS = 60, ALIKE = 0.6, MAX_CLIMB = 4;

  /** The tag a place selector ends in ("p"), or null: an id, or a selector someone wrote, is taken at its word. */
  function placeTag(selector) {
    var m = /(?:^|[\s>])([a-z][a-z0-9-]*):nth-of-type\(\d+\)$/.exec(String(selector || ""));
    return m ? m[1] : null;
  }
  /** Words as compared: text read as drawn and text read from the markup differ in spaces and capitals only. */
  function plain(words) { return String(words || "").replace(/\s+/g, "").toLowerCase(); }

  function sameWords(kept, words) {
    var a = plain(kept), b = plain(words);
    return a === b || (String(kept).length >= KEPT_WORDS && b.indexOf(a) === 0); // kept cut at KEPT_WORDS
  }
  /** How alike two texts are, 0 to 1 (Dice, by three letters in a row). */
  function likeness(kept, words) {
    var a = plain(kept), b = plain(words).slice(0, KEPT_WORDS), seen = {}, shared = 0, i, part;
    if (a.length < 3 || b.length < 3) return a === b ? 1 : 0;
    for (i = 0; i <= a.length - 3; i++) { part = " " + a.substr(i, 3); seen[part] = (seen[part] || 0) + 1; }
    for (i = 0; i <= b.length - 3; i++) { part = " " + b.substr(i, 3); if (seen[part] > 0) { seen[part]--; shared++; } }
    return 2 * shared / (a.length + b.length - 4);
  }
  /** How many of the two sides (before, after) stand beside it as they did; a side with nothing counts for nothing. */
  function sidesKept(near, now) {
    var a = String(near || "").split("\n"), b = String(now || "").split("\n");
    return [0, 1].filter(function (i) { return a[i] && plain(a[i]) === plain(b[i]); }).length;
  }
  function sidesOf(near) { return String(near || "").split("\n").filter(Boolean).length; }

  /** Whether the element its selector names is still the one: the same words between the same neighbours (most comments,
   *  told without reading the rest of the page). */
  function unmoved(anchor, words, el) {
    return sameWords(anchor.text || "", words) && (!sidesOf(anchor.near) || sidesKept(anchor.near, nearOf(el)) === sidesOf(anchor.near));
  }

  /** The index of the comment's element among the page's elements of its tag, or -1: its place is gone.
   *  anchor {text, near}; elements [{words, near()}]; place: the index of the one its selector names now, or -1. */
  function find(anchor, elements, place) {
    var text = anchor.text || "", sides = sidesOf(anchor.near), same = withWords(text, elements);
    if (!text.trim() && !sides) return place; // a picture, a line: nothing was kept to know it by
    if (same.length === 1 && text.trim()) return same[0];
    if (same.length) return bestSided(anchor, elements, same, place, sides);
    if (place >= 0 && likeness(text, elements[place].words) >= ALIKE) return place;
    if (!sides) return -1;
    // its words are new: the one element between the same neighbours
    var between = betweenSides(anchor.near, sides, elements);
    return between.length === 1 ? between[0] : between.indexOf(place) >= 0 ? place : -1;
  }
  // Read once for a page's elements, however many comments are looked for among them.
  function withWords(text, elements) {
    if (!elements.byWords) {
      elements.byWords = new Map();
      elements.forEach(function (el, i) { addTo(elements.byWords, plain(el.words), i); });
    }
    var kept = plain(text);
    if (text.length < KEPT_WORDS) return elements.byWords.get(kept) || [];
    var same = [];
    elements.byWords.forEach(function (at, words) { if (words.indexOf(kept) === 0) same = same.concat(at); });
    return same.sort(function (a, b) { return a - b; });
  }
  function betweenSides(near, sides, elements) {
    if (!elements.bySide) {
      elements.bySide = new Map();
      elements.forEach(function (el, i) { el.near().split("\n").forEach(function (side, k) { if (side) addTo(elements.bySide, k + plain(side), i); }); });
    }
    var kept = near.split("\n"), first = kept[0] ? 0 : 1;
    return (elements.bySide.get(first + plain(kept[first])) || []).filter(function (i) { return sidesKept(near, elements[i].near()) === sides; });
  }
  function addTo(lists, key, index) { var list = lists.get(key); if (list) list.push(index); else lists.set(key, [index]); }
  /** Of several with the same words ("Details" in each card), the one beside the most of what was beside it. */
  function bestSided(anchor, elements, same, place, sides) {
    if (!sides) return same.indexOf(place) >= 0 ? place : -1;
    var kept = same.map(function (i) { return sidesKept(anchor.near, elements[i].near()); });
    var most = Math.max.apply(null, kept);
    var best = same.filter(function (_, k) { return kept[k] === most; });
    if (!most) return -1;
    return best.length === 1 ? best[0] : best.indexOf(place) >= 0 ? place : -1;
  }

  /** What stands before and after an element ("before\nafter", each cut), kept with a new comment: beside it, or
   *  beside the box it is alone in. */
  function nearOf(el) {
    var before = "", after = "";
    for (var up = 0; el && el !== document.body && up < MAX_CLIMB && !(before || after); up++, el = el.parentElement) {
      before = beside(el, "previousElementSibling"); after = beside(el, "nextElementSibling");
    }
    return before || after ? before + "\n" + after : "";
  }
  function beside(el, side) {
    for (var s = el[side]; s; s = s[side]) {
      var words = /^(SCRIPT|STYLE)$/.test(s.tagName) || s.hasAttribute("data-hermes-ui") ? "" : s.textContent.replace(/\s+/g, " ").trim();
      if (words) return words.slice(0, NEAR_WORDS).trim();
    }
    return "";
  }

  window.hermesAnchor = { placeTag: placeTag, unmoved: unmoved, find: find, nearOf: nearOf };
})();
