/* Links in the doc: the field Ctrl+K opens (an address, or a heading or tab found by its words), the card a click on a
 * link shows, and going where a link of the doc points.
 * A place in the doc is "#slug" (a heading of the same tab), "#t-<tab id>" (a tab) or "#t-<tab id>/slug" (a heading there).
 *
 * window.docLinks(doc) -> {address, places, placeOf, field, card, close}; window.docLinks.address alone needs no page. */
(function () {
  "use strict";

  /** What someone typed as an address, made whole ("example.com" -> "https://example.com"); null: no address, or not a safe one. */
  function address(typed) {
    var text = String(typed || "").trim();
    if (!text || /\s/.test(text)) return null;
    if (/^#./.test(text)) return text;
    if (/^mailto:[^@]+@[^@]+$/i.test(text)) return text;
    if (/^[^@:/?#]+@[^@:/?#]+\.[^@:/?#]+$/.test(text)) return "mailto:" + text;
    var whole = /^https?:\/\//i.test(text) ? text : /^(localhost|[\p{L}\p{N}-]+(\.[\p{L}\p{N}-]+)+)(:\d+)?([/?#]|$)/u.test(text) ? "https://" + text : null;
    try { return whole && new URL(whole).hostname ? whole : null; } catch (e) { return null; }
  }

  window.docLinks = function (doc) {
    var T = doc.T, h = doc.h, kit = doc.kit, box = null, leave = null, typed = null, tried = null;

    function headingsOf(tab) { return window.md.headings(window.md.parse(doc.tabText(tab))); }
    /** Every tab and heading whose words hold `query`: [{icon, label, hint, href}], this tab's first. */
    function places(query) {
      var want = query.trim().toLowerCase(), found = [], here = doc.tab();
      if (doc.tabs().length > 1) doc.tabs().forEach(function (tab) { found.push({ icon: "tab", label: tab.title || T.untitled, href: "#t-" + tab.id }); });
      [here].concat(doc.tabs().filter(function (tab) { return tab !== here; })).forEach(function (tab) {
        headingsOf(tab).forEach(function (head) {
          if (head.text.trim()) found.push({ icon: ["h1", "h2", "h3"][Math.min(head.level, 3) - 1], label: head.text, hint: tab === here ? "" : tab.title, href: (tab === here ? "#" : "#t-" + tab.id + "/") + head.id });
        });
      });
      return found.filter(function (place) { return !want || place.label.toLowerCase().indexOf(want) >= 0; }).slice(0, 8);
    }
    /** Where "#…" points: {tab, nth: the heading's place in it or -1, label}; null: nowhere (any more). */
    function placeOf(href, home) { // home: the tab "#slug" is in, the one shown unless said
      var parts = /^#(?:t-([\w-]+?)(?:\/(.+))?|(.+))$/.exec(href);
      if (!parts) return null;
      var tab = parts[1] ? doc.tabs().find(function (t) { return t.id === parts[1]; }) : null, slug = parts[2] || parts[3];
      if (!tab && parts[1]) slug = href.slice(1); // a heading that begins with "t-"
      tab = tab || home || doc.tab();
      if (!slug) return { tab: tab, nth: -1, label: tab.title || T.untitled };
      var heads = headingsOf(tab), nth = heads.findIndex(function (head) { return head.id === slug; });
      return nth < 0 ? null : { tab: tab, nth: nth, label: heads[nth].text };
    }

    function close() {
      if (!box) return;
      box.remove(); box = typed = tried = null;
      document.removeEventListener("pointerdown", outside, true);
      if (leave) { var then = leave; leave = null; then(); }
    }
    /** The field left: the address typed in it is taken, as by Enter. */
    function leaveField() { if (typed) typed(); close(); }
    function outside(e) { if (box && !box.contains(e.target)) leaveField(); }
    function open(el, rect, onLeave) {
      close();
      box = el; leave = onLeave || null;
      document.body.appendChild(box);
      var below = rect.bottom + 6, above = rect.top - box.offsetHeight - 6;
      box.style.top = (below + box.offsetHeight > innerHeight - 8 && above > 8 ? above : below) + "px";
      box.style.left = Math.max(8, Math.min(rect.left, innerWidth - box.offsetWidth - 8)) + "px";
      setTimeout(function () { if (box === el) document.addEventListener("pointerdown", outside, true); }, 0);
    }

    /** The field for a link's target. pick(href, label) gets it; onLeave runs when the field goes, picked or not. */
    function field(rect, value, pick, onLeave) {
      var input = h("input", { type: "text", "class": "doc-link-in", value: value || "", placeholder: T.linkPh, "aria-label": T.linkPh, spellcheck: "false" });
      var list = h("div", { "class": "doc-link-list", role: "listbox", hidden: true }), found = [], on = -1;
      var ok = kit.button("", "check", take, T.ok);
      var el = h("div", { "class": "doc-rmenu doc-link", role: "dialog", "aria-label": T.link }, [h("div", { "class": "doc-link-row" }, [h("span", { "class": "doc-link-ic", html: kit.icon("link") }), input, ok]), list]);
      function draw() {
        found = address(input.value) && input.value[0] !== "#" ? [] : places(input.value[0] === "#" ? "" : input.value);
        if (on >= found.length) on = -1;
        list.hidden = !found.length;
        list.replaceChildren.apply(list, found.map(function (place, i) {
          return h("button", { type: "button", role: "option", "aria-selected": String(i === on), "class": "doc-rm-item" + (i === on ? " is-focus" : ""), html: doc.icon(place.icon) + "<span>" + kit.esc(place.label) + "</span>" + (place.hint ? '<small>' + kit.esc(place.hint) + "</small>" : ""),
            onmousedown: function (e) { e.preventDefault(); }, onclick: function () { choose(place.href, place.label); } });
        }));
        el.classList.remove("is-bad");
      }
      function choose(href, label) { var then = pick; pick = null; close(); if (then) then(href, label); }
      function take() {
        if (on >= 0) return choose(found[on].href, found[on].label);
        var href = address(input.value);
        if (href) return choose(href, input.value.trim());
        if (found.length && input.value.trim()) return choose(found[0].href, found[0].label);
        el.classList.add("is-bad");
        kit.toast(T.linkBad, 0, "error");
      }
      input.addEventListener("input", function () { on = -1; draw(); });
      el.addEventListener("keydown", function (e) {
        e.stopPropagation();
        if (e.key === "Escape") { e.preventDefault(); close(); }
        else if (e.key === "Enter" && e.target === input) { e.preventDefault(); take(); }
        else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && found.length) { e.preventDefault(); on = (on + (e.key === "ArrowDown" ? 1 : on < 0 ? 0 : -1) + found.length) % found.length; draw(); }
      });
      open(el, rect, onLeave);
      tried = function () { var href = input.value !== input.defaultValue && address(input.value); if (href) pick(href, input.value.trim()); };
      typed = function () { var href = input.value !== input.defaultValue && address(input.value); if (href) choose(href, input.value.trim()); };
      draw();
      input.focus(); input.select();
    }

    /** The card of a link: where it goes, and copy, edit, remove. act: {open, edit, remove}, the last two only where it can be edited. */
    function card(link, act) {
      var href = link.getAttribute("href") || "", place = href[0] === "#" ? placeOf(href) : null, name = href, line = href;
      if (place) { name = place.label; line = place.nth < 0 ? T.tabs : place.tab === doc.tab() ? T.headings : place.tab.title; }
      else if (href[0] === "#") { name = T.linkGone; line = ""; }
      else try { name = /^mailto:/i.test(href) ? href.slice(7) : new URL(href).hostname.replace(/^www\./, ""); } catch (e) { /* an address no URL parser takes is shown as it is */ }
      function then(run) { return function () { close(); run(); }; }
      var words = h("button", { type: "button", "class": "doc-link-to", title: T.linkOpen + " (Alt+Enter)", onclick: then(act.open) }, [h("b", { text: name }), h("small", { text: line })]);
      open(h("div", { "class": "doc-rmenu doc-link doc-link-card", role: "dialog", "aria-label": T.link }, [
        h("span", { "class": "doc-link-ic", html: place ? doc.icon(place.nth < 0 ? "tab" : "h1") : kit.icon("link") }), words,
        kit.button("", "copy", then(function () { kit.copy(href).then(function () { kit.toast(T.copied, 0, "success"); }, function () { kit.toast(T.copyFailed, 0, "error"); }); }), T.linkCopy),
        act.edit && kit.button("", "pencil", then(act.edit), T.linkEdit), act.remove && kit.button("", "trash", then(act.remove), T.linkRemove)].filter(Boolean)), link.getBoundingClientRect());
    }

    return { address: address, places: places, placeOf: placeOf, field: field, card: card, close: close, leave: leaveField, tryTyped: function () { if (tried) tried(); }, el: function () { return box; }, isField: function () { return !!box && !box.classList.contains("doc-link-card"); } };
  };
  window.docLinks.address = address;
})();
