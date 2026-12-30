/* The design system a doc follows (its settings' "system": the id of a design-system artifact, its newest version worn): its
 * CSS, its fonts and its colours by role, on the doc's content alone; the page around it stays Hermes'. Without one the
 * doc takes Hermes' theme, as it always did.
 *
 * window.docLook({ page, view, changed }) -> { wear(id or null), name() }: page is the doc's own element, view the ground
 *   it lies on, changed() is called once the look is on or off. */
(function () {
  "use strict";
  var WORN = "doc-worn";
  // role -> the CSS variable the doc's content reads, how a token of that role is named, what its usage says
  var ROLES = [
    ["ground", "--color-bg", /^(bg|background|surface|canvas|paper|page)$/i, /page background|the ground/i],
    ["ink", "--color-fg", /^(ink|fg|text|foreground|on-?surface)$/i, /^(body )?text/i],
    ["second", "--color-fg-secondary", /^(text|ink|fg)-?(2|secondary)$|^secondary$/i, null],
    ["muted", "--color-fg-muted", /muted|subtle/i, /secondary text|captions?/i],
    ["line", "--color-border-line", /^(rule|border|divider|line|hairline)/i, /borders?|dividers?|hairlines?/i],
    ["accent", "--color-accent", /^(accent|brand|primary)$/i, /accent|brand colou?r|primary (action|button)/i],
    ["good", "--color-ok", /^(ok|success|positive|good|green)$/i, /success|positive/i],
    ["warn", "--color-warn", /^(warn|warning|caution|amber|yellow)$/i, /warning/i],
    ["bad", "--color-bad", /^(bad|error|danger|negative|critical|red)$/i, /error|danger/i]];

  function colorsOf(model, theme) {
    var out = {};
    ROLES.forEach(function (role) {
      var token = model.colors.find(function (c) { return role[2].test(c.name); }) || (role[3] && model.colors.find(function (c) { return role[3].test(c.usage); }));
      if (token) out[role[0]] = model.resolve(token.name, theme);
    });
    if (!out.ground || !out.ink) out.ground = out.ink = out.second = out.muted = out.line = null; // words and their ground come from one hand
    return out;
  }
  function variables(model, theme) {
    var colors = colorsOf(model, theme), families = model.type.families, lines = [];
    function family(named) { var key = Object.keys(families).find(function (k) { return named.test(k); }); return key && families[key]; }
    function set(name, value) { if (value) lines.push(name + ": " + value); }
    ROLES.forEach(function (role) { set(role[1], colors[role[0]]); });
    if (colors.ink && !colors.second) set("--color-fg-secondary", colors.ink);
    if (colors.line) set("--color-border-strong", colors.muted || colors.line);
    if (colors.accent) {
      var parse = window.kitColor.parseColor, accent = parse(colors.accent), white = parse("#ffffff"), black = parse("#000000"), contrast = window.kitColor.contrastRatio;
      if (accent) set("--color-accent-fg", contrast(white, accent) >= contrast(black, accent) ? "#ffffff" : "#000000");
      set("--color-accent-soft", "color-mix(in srgb, " + colors.accent + " 14%, transparent)");
    }
    var text = family(/^(sans|body|text)/i) || family(/./);
    set("--font-sans", text); set("font-family", text);
    set("--font-display", family(/^(display|heading|head|title|serif)/i) || text);
    set("--font-mono", family(/^mono|code/i));
    set("color", colors.ink);
    return { css: "." + WORN + " { " + lines.join("; ") + " }", ground: colors.ground };
  }

  window.docLook = function (o) {
    var worn = null, wanted = null, sheet = null;
    function takeOff() {
      worn = null;
      if (sheet) sheet.remove();
      sheet = null;
      o.page.classList.remove(WORN); o.page.removeAttribute("data-theme"); o.view.style.background = "";
    }
    function putOn(system) {
      var theme = window.dsKit.worn(system), made = variables(window.dsKit.model(system.tokens), theme);
      takeOff();
      worn = system;
      sheet = document.head.appendChild(window.kit.h("style", { text: window.dsKit.scoped(system, WORN, theme) + "\n" + made.css }));
      o.page.classList.add(WORN); o.page.setAttribute("data-theme", theme); o.view.style.background = made.ground || "";
    }
    return {
      wear: function (id) {
        id = id || null;
        if (id === wanted) return;
        wanted = id;
        if (!id) { takeOff(); o.changed(); return; }
        window.dsKit.load(id).then(function (system) {
          if (wanted !== id) return; // another was chosen meanwhile
          if (system && system.id === id) putOn(system); else takeOff();
          o.changed();
        });
      },
      name: function () { return worn ? worn.title || worn.id : null; }
    };
  };
})();
