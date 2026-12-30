/* A cell's link (its format key `link`): written in a small popover, opened with Ctrl+click or Alt+Enter. Only what the
 * kit takes for a safe address (http, https, mailto) or a place in the workbook ("#Costs!B2").
 * window.sheetLinks(app) -> {edit(), open(s, k), of(s, k), items()} */
window.sheetLinks = function (app) {
  "use strict";
  var kit = window.kit, h = kit.h, S = app.S;
  var W = app.words({
    en: { paste: "Paste a link", save: "Save link", remove: "Remove link", openLink: "Open link", add: "Add link", change: "Edit link", bad: "A link starts with https://, http:// or mailto:, or is a place here like #Costs!B2", gone: "The place this link names is not in this workbook" },
    hu: { paste: "Illessz be egy linket", save: "Link mentése", remove: "Link eltávolítása", openLink: "Link megnyitása", add: "Link hozzáadása", change: "Link szerkesztése", bad: "A link eleje https://, http:// vagy mailto:, vagy egy hely itt, például #Költségek!B2", gone: "A linkben megadott hely nincs ebben a munkafüzetben" }
  });
  function of(s, k) { return (s.fmt[k] || {}).link || null; }
  /** What was typed as an address: "example.com" as a web one; null when it is none a cell may hold. */
  function address(text) {
    text = text.trim();
    if (/^[\w-]+(\.[\w-]+)+([/?#].*)?$/.test(text)) text = "https://" + text;
    return text.length <= 2000 && kit.safeLink(text) && /^(https?:\/\/[^\s/]|mailto:[^\s@]+@|#.)/i.test(text) ? text : null;
  }
  function open(s, k) {
    var link = of(s, k);
    if (!link || !kit.safeLink(link)) return false;
    if (link.charAt(0) !== "#") { h("a", { href: link, target: "_blank", rel: "noopener noreferrer" }).click(); return true; }
    var cut = link.lastIndexOf("!"), name = cut < 0 ? s.name : link.slice(1, cut).replace(/^'|'$/g, "").replace(/''/g, "'"), R = app.parseRange(link.slice(cut < 0 ? 1 : cut + 1).toUpperCase());
    var i = app.book.findIndex(function (x) { return x.name.toLowerCase() === name.toLowerCase(); });
    if (i < 0 || !R) { kit.toast(W.gone, 0, "error"); return true; }
    if (i !== app.cur) app.switchTo(i);
    app.selectRange(R);
    return true;
  }
  function edit() {
    app.commitIfEditing();
    if (app.ro()) return;
    var s = S(), k = app.key(app.sr, app.sc), now = of(s, k), field = h("input", { type: "text", "class": "sh-q-in", spellcheck: "false", placeholder: W.paste, "aria-label": W.paste, value: now || "" });
    function icon(name, label, run) { return h("button", { type: "button", "class": "kit-btn", title: label, "aria-label": label, html: kit.icon(name), onclick: run }); }
    function done() { app.closePop(); app.grid.focus(); }
    function save() {
      var link = address(field.value);
      if (!link) { kit.toast(W.bad, 0, "error"); return field.focus(); }
      done();
      var raw = s.cells[k], fwd = [{ op: "format", range: k, link: link }], inv = [{ op: "format", range: k, link: now }];
      if (raw === undefined || raw === null || raw === "") { fwd.unshift({ op: "set", range: k, values: [[link]] }); inv.push({ op: "set", range: k, values: [[""]] }); }  // an empty cell shows its address
      app.doEdit(s, fwd, inv);
    }
    field.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); save(); } });
    var el = h("div", { "class": "sh-pop sh-link", role: "dialog", "aria-label": now ? W.change : W.add }, [h("i", { html: kit.icon("link"), "aria-hidden": "true" }), field, icon("check", W.save, save),
      now ? icon("bd-hArrow", W.openLink, function () { done(); open(s, k); }) : null, now ? icon("trash", W.remove, function () { done(); app.doEdit(s, [{ op: "format", range: k, link: null }], [{ op: "format", range: k, link: now }]); }) : null]);
    app.openPop(el, null, null, function () { if (field.value !== (now || "") && address(field.value)) save(); }); app.popAtCell(el);
    field.focus(); field.select();
  }
  function items() {
    var s = S(), k = app.key(app.sr, app.sc), has = of(s, k);
    return [has ? { icon: "bd-hArrow", label: W.openLink, keys: "Alt+Enter", onClick: function () { open(s, k); } } : null, app.ro() ? null : { icon: "link", label: has ? W.change : W.add, keys: "Ctrl+K", onClick: edit }];
  }
  return { edit: edit, open: open, of: of, items: items };
};
