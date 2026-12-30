/* The Design System page's pure rules, apart from the DOM so tests run them in node:
 *   where a popover goes beside its opener (the colour arithmetic is the kit's: _kit/color.js);
 *   scroll-spy: which section a scroll offset is in, a section's hash;
 *   Markdown: setext headings and reference links written the way the doc reader knows;
 *   new-token dialog: the next step of a scale, why Add stays off;
 *   search: hits grouped by section, a snippet of the matching words.
 * window.dsLogic = { placeBeside, sectionAt, hashOf, sectionOfHash, plainMd, nextStep, newTokenProblem, groupHits, mdWords, snippet }. */
(function () {
  "use strict";

  // ---- popover placement
  /** A popover's top-left beside its opener's rect r {top, bottom, right}: below it if it fits, else above it,
   *  else clamped 8 px inside the frame (vw x vh); its right edge on the opener's when there is room. */
  function placeBeside(r, wide, tall, vw, vh) {
    var top = r.bottom + 6 + tall <= vh - 8 ? r.bottom + 6 : r.top - 6 - tall;
    return { top: Math.max(8, Math.min(top, vh - tall - 8)), left: Math.max(8, Math.min(r.right - wide, vw - wide - 8)) };
  }

  // ---- scroll-spy
  /** The section in view: the last whose top is at or above the line `offset` px under the page's top (the first
   *  when none is yet); at the page's foot the last one, however short. tops: [{id, top}] in page order. */
  function sectionAt(tops, offset, atEnd) {
    if (!tops.length) return null;
    if (atEnd) return tops[tops.length - 1].id;
    var id = tops[0].id;
    tops.forEach(function (t) { if (t.top <= offset) id = t.id; });
    return id;
  }
  /** A section's hash: "#colors", "#type", "#spacing" (a family), "#md-layout.md" (a further section); a family keyed
   *  like a section ("colors") "#fam-colors". */
  var SECTION_IDS = ["overview", "colors", "type", "components", "assets", "files"];
  function hashOf(id) {
    id = String(id);
    if (id.slice(0, 4) === "fam:") return "#" + (SECTION_IDS.indexOf(id.slice(4)) >= 0 ? "fam-" : "") + id.slice(4);
    return "#" + id.replace(/^md:/, "md-");
  }
  function sectionOfHash(hash, ids) {
    var want = String(hash || "").replace(/^#/, "");
    if (!want) return null;
    return ids.filter(function (id) { return hashOf(id) === "#" + want; })[0] || null;
  }

  // ---- the New token dialog: the step it most likely is
  var SIZES = ["2xs", "xs", "sm", "md", "lg", "xl", "2xl", "3xl", "4xl", "5xl"];
  /** A scale's next step: after "space-6" (24px, space-4 16px) "space-7" 32px; after "radius-md" (8px, radius-sm 3px)
   *  "radius-lg" 13px. tokens: [{name, value}]; taken: every name in use; stem ("shadow-"): the names to start when no
   *  scale shows ("shadow-sm"). -> {name, value} ("" when neither). */
  function nextStep(tokens, taken, stem) {
    var px = function (v) { return /^\d*\.?\d+px$/.test(String(v)) ? parseFloat(v) : null; }, run = [], name = "";
    tokens.forEach(function (t) { var m = /^(.*?)(\d+)$/.exec(t.name); if (m) run.push({ stem: m[1], n: +m[2], px: px(t.value) }); });
    var byNumber = run.length > 0;
    if (!byNumber) tokens.forEach(function (t) {
      var m = /^(.*?)(2xs|xs|sm|md|lg|xl|2xl|3xl|4xl|5xl)$/.exec(t.name);
      if (m) run.push({ stem: m[1], n: SIZES.indexOf(m[2]), px: px(t.value) });
    });
    run.sort(function (a, b) { return a.n - b.n; });
    var last = run[run.length - 1], before = run[run.length - 2];
    if (!last) { // no scale to go on (shadow-raised, shadow-pop): the family's first free size name, from "sm"
      for (var i = 2; stem && i < SIZES.length; i++) if ((taken || []).indexOf(stem + SIZES[i]) < 0) return { name: stem + SIZES[i], value: "" };
      return { name: "", value: "" };
    }
    for (var n = last.n + 1; ; n++) {
      var candidate = byNumber ? last.stem + n : SIZES[n] ? last.stem + SIZES[n] : null;
      if (!candidate) break;
      if ((taken || []).indexOf(candidate) < 0) { name = candidate; break; }
    }
    var value = last.px == null ? "" : last.px + (before && before.px != null && last.px > before.px ? last.px - before.px : 0) + "px";
    return { name: name, value: name ? value : "" };
  }

  // ---- the New token dialog: the first reason Add stays off, or null
  var NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;
  /** t: {name, taken: [names], value (the first theme's), numeric (spacing/radius)} -> "empty" | "bad" | "taken" | "value" | null. */
  function newTokenProblem(t) {
    var name = String(t.name || "").trim(), value = String(t.value == null ? "" : t.value).trim();
    if (!name) return "empty";
    if (!NAME.test(name)) return "bad";
    if ((t.taken || []).indexOf(name) >= 0) return "taken";
    if (!value) return "value";
    if (t.numeric && !/^-?\d*\.?\d+(px|rem|em|%)?$/.test(value)) return "value";
    return null;
  }

  // ---- Markdown the doc type's reader does not know, written as it does
  /** A setext heading ("Title" over "===" or "---") as "# Title" / "## Title"; a reference link or image
   *  ("[words][id]", "[words][]", "[id]") as an inline one, its "[id]: url" line dropped; a one-line HTML comment
   *  dropped. Code is left alone. */
  function plainMd(src) {
    var lines = String(src || "").split("\n"), defs = Object.create(null), fence = null, kept = [];
    lines.forEach(function (l) {
      var f = /^ {0,3}(`{3,}|~{3,})/.exec(l);
      if (f && (!fence || f[1][0] === fence[0] && f[1].length >= fence.length)) fence = fence ? null : f[1];
      var d = !fence && /^ {0,3}\[([^\]^][^\]]*)\]:\s*<?([^\s>]+)>?(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*$/.exec(l);
      if (d) defs[d[1].toLowerCase()] = d[2]; else kept.push(l);
    });
    var out = [];
    fence = null;
    kept.forEach(function (l) {
      var f = /^ {0,3}(`{3,}|~{3,})/.exec(l);
      if (f && (!fence || f[1][0] === fence[0] && f[1].length >= fence.length)) fence = fence ? null : f[1];
      if (fence || f) { out.push(l); return; }
      l = l.replace(/<!--.*?-->/g, ""); // an HTML comment reads as nothing (the README's "@generated below" mark)
      // a one-line paragraph (a blank line or the start before it) underlined
      var under = /^ {0,3}(=+|-+)\s*$/.exec(l), above = out.length ? out[out.length - 1] : "", before = out.length > 1 ? out[out.length - 2] : "";
      if (under && above.trim() && !before.trim() && !/^ {0,3}([#>|*+-]|\d+[.)]\s)/.test(above)) {
        out[out.length - 1] = (under[1][0] === "=" ? "# " : "## ") + above.trim();
        return;
      }
      out.push(l.replace(/(!?)\[((?:[^\[\]]|\[[^\]]*\])+)\](?:\[([^\]]*)\])?(?![(:{])/g, function (all, bang, words, id) {
        var url = defs[(id || words).toLowerCase()];
        return url && !/^\^/.test(words) ? bang + "[" + words + "](" + url + ")" : all;
      }));
    });
    return out.join("\n");
  }

  // ---- search
  /** Hits [{section, ...}] -> [{section, hits}] in first-seen order of their sections. */
  function groupHits(hits) {
    var out = [], at = {};
    hits.forEach(function (x) {
      if (!(x.section in at)) { at[x.section] = out.length; out.push({ section: x.section, hits: [] }); }
      out[at[x.section]].hits.push(x);
    });
    return out;
  }
  /** A Markdown line as it reads: links and images as their words, no code ticks, emphasis, heading, list or quote marks. */
  function mdWords(text) {
    return String(text || "")
      .replace(/^\s*(?:#{1,6}\s+|>\s?|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)/gm, "")
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/`+([^`]*)`+/g, "$1")
      .replace(/(\*\*|__|~~)(.+?)\1/g, "$2")
      .replace(/(^|[^\w*])[*_]([^*_\s][^*_]*?)[*_](?=[^\w*]|$)/g, "$1$2")
      .replace(/<\/?[a-z][^>]*>/gi, "");
  }
  /** The words round the first match of q in the text as it reads (mdWords), cut to about n characters, with "…"
   *  where cut; "" when none. */
  function snippet(text, q, n) {
    var s = mdWords(text).replace(/\s+/g, " ").trim(), i = s.toLowerCase().indexOf(String(q || "").toLowerCase());
    if (i < 0 || !q) return "";
    n = n || 48;
    var from = Math.max(0, i - Math.floor((n - q.length) / 3)), to = Math.min(s.length, from + n);
    return (from > 0 ? "…" : "") + s.slice(from, to) + (to < s.length ? "…" : "");
  }

  window.dsLogic = { placeBeside: placeBeside, sectionAt: sectionAt, hashOf: hashOf,
    sectionOfHash: sectionOfHash, plainMd: plainMd, nextStep: nextStep, newTokenProblem: newTokenProblem, groupHits: groupHits, mdWords: mdWords, snippet: snippet };
})();
