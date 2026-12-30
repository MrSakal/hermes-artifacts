/* The Properties card's parts, shared by the types whose page has one (the design canvas, the slide editor): its rows and
 * fields, the popovers beside it (colour, border, scale), and the sections every element has (text, border, appearance,
 * effects, advanced). They read and write the page's selection through what the page hands over.
 *
 * window.kitCard(o) -> the parts. o: { logic (design-logic.js), words (the page's own, over the card's),
 *   shared(style): the selection's own value of a style ("" not set, null when its elements differ),
 *   computed(name): the first one's drawn value ("fontSize"), bound(style): set by a template, not editable here,
 *   set(style, value, live), setAll({style: value}): one undo step (live: still in the last one),
 *   redraw(): the card drawn again, openers: the elements holding what opens a popover (the card, the toolbar),
 *   tokens(family): a design system's tokens [{name, value}], resolve(token): a colour token's value,
 *   colorSets(): the Colors tab, [{system, title, colors: [{name, value (what a pick writes), paint}]}],
 *   noTransform: Transform is not among the effects }.
 * window.kitCard.words[lang]: the card's words, which the page's own table takes in too. */
(function () {
  "use strict";
  var kit = window.kit, h = kit.h, R = Math.round;
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function num(v, d) { v = +v; return isFinite(v) ? v : d; }
  function hex(c) {
    var p = window.kitColor.parseColor(c);
    return p ? window.kitColor.toHex({ r: p.r, g: p.g, b: p.b, a: 1 }).toLowerCase() : "#000000";
  }
  var WEIGHTS = [100, 200, 300, 400, 500, 600, 700, 800, 900];
  var WEB_FONTS = ["system-ui", "Arial", "Helvetica", "Georgia", "Times New Roman", "Garamond", "Verdana", "Trebuchet MS", "Courier New", "ui-monospace"];
  var EFFECTS = { drop: "0 4px 12px rgba(0, 0, 0, 0.15)", inner: "inset 0 2px 4px rgba(0, 0, 0, 0.15)" };
  function shadowsOf(v) { return v ? String(v).split(/,(?![^(]*\))/).map(function (s) { return s.trim(); }).filter(function (s) { return s && s !== "none"; }) : []; }
  var WORDS = {
    en: { color: "Color", size: "Size", weight: "Weight", align: "Align", fill: "Fill", layout: "Layout", width: "Width", height: "Height", padding: "Padding", radius: "Radius",
      direction: "Direction", style: "Text style", appearance: "Appearance", opacity: "Opacity", border: "Border", borderColor: "Border color", font: "Font",
      lineHeight: "Line height", letterSpacing: "Letter spacing", margin: "Margin", mixed: "Mixed", unit: "Unit", lockRatio: "Lock ratio", spacing: "Spacing",
      sideNames: { css: ["Top", "Right", "Bottom", "Left"], title: "Each side", names: ["top", "right", "bottom", "left"], "short": ["T", "R", "B", "L"] },
      cornerNames: { title: "Each corner", names: ["top left", "top right", "bottom right", "bottom left"], "short": ["↖", "↗", "↘", "↙"] },
      borders: { none: "No border", solid: "Solid", dashed: "Dashed", dotted: "Dotted" }, borderWidth: "Border width", effects: "Effects", addEffect: "Add an effect",
      remove: "Remove", effectNames: { drop: "Drop shadow", inner: "Inner shadow", blur: "Layer blur", backdrop: "Background blur", transform: "Transform" },
      advanced: "Advanced", searchFonts: "Search fonts", searchWeights: "Search weights", noMatch: "No match",
      inDesign: "In this design", allFonts: "All fonts", weightNames: ["Thin", "Extra light", "Light", "Regular", "Medium", "Semibold", "Bold", "Extra bold", "Black"],
      alignNames: { left: "Align left", center: "Centre", right: "Align right", justify: "Justify" }, goodContrast: "Good contrast", lowContrast: "Low contrast",
      detach: "Detach from the token", noFill: "None", colors: "Colors", custom: "Custom", saturation: "Saturation and brightness", hue: "Hue",
      eyedropper: "Pick a colour from the screen", reset: "Reset", bound: "Set from the template ({{…}})", close: "Close", text: "Text", properties: "Properties",
      link: "Link", apply: "Apply", cancel: "Cancel", scale: "Scale", scaleEl: "Scale…",
      aligns: { left: "Align left", hcenter: "Align centre", right: "Align right", top: "Align top", vcenter: "Align middle", bottom: "Align bottom" },
      distributeH: "Distribute horizontally", distributeV: "Distribute vertically", elLocked: "Locked: unlock it to change it", background: "Background", bold: "Bold",
      italic: "Italic", underline: "Underline", ask: "Ask Hermes",
      linkPaste: "Paste a link", linkBad: "A link starts with http://, https:// or mailto:", linkRemove: "Remove the link" },
    hu: { color: "Szín", size: "Méret", weight: "Vastagság", align: "Igazítás", fill: "Kitöltés", layout: "Elrendezés", width: "Szélesség", height: "Magasság",
      padding: "Belső margó", radius: "Lekerekítés", direction: "Irány", style: "Szövegstílus", appearance: "Kinézet", opacity: "Átlátszatlanság", border: "Szegély",
      borderColor: "Szegélyszín", font: "Betűtípus", lineHeight: "Sormagasság", letterSpacing: "Betűköz", margin: "Külső margó", mixed: "Vegyes", unit: "Mértékegység",
      lockRatio: "Arány zárolása", spacing: "Térközök", sideNames: { css: ["Top", "Right", "Bottom", "Left"], title: "Oldalanként", names: ["fent", "jobbra", "lent", "balra"], "short": ["F", "J", "L", "B"] },
      cornerNames: { title: "Sarkonként", names: ["bal felső", "jobb felső", "jobb alsó", "bal alsó"], "short": ["↖", "↗", "↘", "↙"] },
      borders: { none: "Nincs szegély", solid: "Folytonos", dashed: "Szaggatott", dotted: "Pontozott" }, borderWidth: "Szegélyvastagság", effects: "Effektek",
      addEffect: "Effekt hozzáadása", remove: "Eltávolítás",
      effectNames: { drop: "Vetett árnyék", inner: "Belső árnyék", blur: "Elmosás", backdrop: "Háttér elmosása", transform: "Transzformáció" }, advanced: "Haladó",
      searchFonts: "Betűtípus keresése", searchWeights: "Vastagság keresése", noMatch: "Nincs találat",
      inDesign: "Ebben a tervben", allFonts: "Minden betűtípus",
      weightNames: ["Hajszál", "Extra vékony", "Vékony", "Normál", "Közepes", "Középfélkövér", "Félkövér", "Extra félkövér", "Fekete"],
      alignNames: { left: "Balra", center: "Középre", right: "Jobbra", justify: "Sorkizárt" }, goodContrast: "Jó kontraszt", lowContrast: "Gyenge kontraszt",
      detach: "Leválasztás a tokenről", noFill: "Nincs", colors: "Színek", custom: "Egyéni", saturation: "Telítettség és fényerő", hue: "Színárnyalat",
      eyedropper: "Szín a képernyőről", reset: "Alaphelyzet", bound: "A sablon állítja ({{…}})", close: "Bezárás", text: "Szöveg", properties: "Tulajdonságok",
      link: "Hivatkozás", apply: "Alkalmaz", cancel: "Mégse", scale: "Méretarány", scaleEl: "Méretezés…",
      aligns: { left: "Balra igazítás", hcenter: "Középre igazítás", right: "Jobbra igazítás", top: "Felülre igazítás", vcenter: "Függőleges közép", bottom: "Alulra igazítás" },
      distributeH: "Egyenletes elosztás vízszintesen", distributeV: "Egyenletes elosztás függőlegesen", elLocked: "Zárolt: oldd fel a módosításhoz", background: "Háttér",
      bold: "Félkövér", italic: "Dőlt", underline: "Aláhúzott", ask: "Kérdezd a Hermest",
      linkPaste: "Illessz be egy hivatkozást", linkBad: "A hivatkozás http://, https:// vagy mailto: kezdetű", linkRemove: "Hivatkozás törlése" }
  };

  window.kitCard = function (o) {
    var LOGIC = o.logic, T = o.words, shared = o.shared, computed = o.computed, anyBound = o.bound, setStyle = o.set, setStyles = o.setAll, renderPanel = o.redraw;
    var openSecs = {}, perSide = {}; // the sections unfolded, the styles shown side by side
    var pop = null, popAnchor = null, popKeyed = false;
    /** A row: its label, then its controls; reset (the styles it sets) adds the reference's ↺ while any of them is set,
     *  which takes them off again. */
    function row(label, ctls, reset) {
      ctls = Array.isArray(ctls) ? ctls : [ctls];
      if (ctls.length === 1 && ctls[0] && ctls[0].type === "checkbox") return h("label", { "class": "dc-row dc-tick" }, [ctls[0], h("span", { text: label })]);
      var set = reset && reset.some(function (p) { return shared(p) !== ""; });
      var undo = set ? h("button", { type: "button", "class": "dc-reset", title: T.reset + ": " + label, "aria-label": T.reset + ": " + label, html: kit.icon("undo"),
        onclick: function () { var o = {}; reset.forEach(function (p) { o[p] = ""; }); setStyles(o); } }) : null;
      return h("div", { "class": "dc-row" }, [h("span", { text: label }), h("span", { "class": "dc-ctl" }, ctls), undo]);
    }
    /** A section: its title, and either an action on its right (Effects' +) or, for one that folds (Export,
     *  Advanced), a chevron; folded (at first, unless open), its rows stay out. */
    function section(title, rows, opts) {
      opts = opts || {};
      var head = h("div", { "class": "dc-sech" }, [h("h3", { text: title })]);
      var folds = opts.fold != null, open = !folds || (openSecs[opts.fold] == null ? !!opts.open : openSecs[opts.fold]);
      if (folds) {
        var tg = h("button", { type: "button", "class": "kit-btn", "aria-expanded": String(open), title: title, "aria-label": title, html: kit.icon(open ? "caretDown" : "caretRight"),
          onclick: function () { openSecs[opts.fold] = !open; renderPanel(); } });
        head.appendChild(tg);
      } else if (opts.add) head.appendChild(opts.add);
      var rs = open ? (typeof rows === "function" ? rows() : rows) : [];
      return h("section", { "class": "dc-sec" }, [head].concat(rs));
    }
    /** The top of a docked card (class is-docked): its tabs ([{id, label}]), the one at now lit, and Close. pick(id), close(). */
    function tabRow(tabs, now, pick, close) {
      var row = h("div", { "class": "dc-docktabs" }), list = h("div", { role: "tablist", "aria-label": T.properties }, tabs.map(function (tab) {
        var on = tab.id === now;
        return h("button", { type: "button", role: "tab", "class": "kit-btn", tabindex: on ? "0" : "-1", "aria-selected": String(on), text: tab.label, onclick: function () { pick(tab.id); } });
      }));
      list.addEventListener("keydown", function (e) {
        var way = { ArrowLeft: -1, ArrowRight: 1 }[e.key], at = Array.prototype.indexOf.call(list.children, e.target);
        if (!way || at < 0) return;
        e.preventDefault(); e.stopPropagation();
        var holder = row.parentElement; // the pick draws the row again in it
        at = (at + way + tabs.length) % tabs.length;
        pick(tabs[at].id);
        holder.querySelectorAll("[role=tab]")[at].focus();
      });
      row.append(list, iconBtn("close", T.close, close));
      return row;
    }
    /** What a docked card is about: an icon, a line over its name (an element or text), and the ones before and after it
     *  (step: [{icon, label, go: null at an end}]). */
    function aboutRow(icon, over, name, step) {
      return h("div", { "class": "dc-about" }, [h("span", { "class": "dc-abouticon", html: kit.icon(icon) }), h("div", { "class": "dc-aboutname" }, [h("span", { text: over }), typeof name === "string" ? h("b", { text: name, title: name }) : name])]
        .concat((step || []).map(function (way) { return iconBtn(way.icon, way.label, way.go); })));
    }
    function iconBtn(icon, label, fn, pressed) {
      return h("button", { type: "button", "class": "kit-btn", title: label, "aria-label": label, html: kit.icon(icon), disabled: !fn,
        "aria-pressed": pressed == null ? null : String(!!pressed), onclick: fn });
    }
    /** A control, or the one drawn in its place since (same kind, same name) in the card or the toolbar. */
    function nowOf(control) {
      if (control.isConnected) return control;
      var name = control.localName + '[aria-label="' + CSS.escape(control.getAttribute("aria-label") || "") + '"]';
      return o.openers.map(function (c) { return c.querySelector(name); }).filter(Boolean)[0];
    }
    /** A field that gives its value as it is left: give() then, and giveTyped for a page that asks what leaving it would give. */
    function givesValue(inp, give) { inp.giveTyped = give; inp.addEventListener("change", give); }
    /** Leaves a field (its change is written, the card drawn again) with the keyboard still on it. */
    function commitField(inp) {
      inp.blur();
      var again = nowOf(inp);
      if (again && document.activeElement === document.body) again.focus({ preventScroll: true });
    }
    /** Keys a field takes for itself (none reaches the page's shortcuts): Enter keeps the value, Escape drops it (as drawn
     *  there is none to drop: the page's Escape), the arrows step it (Shift: by 10). */
    function fieldKeys(inp, revert, step) {
      inp.addEventListener("keydown", function (e) {
        if (e.key === "Escape" && inp.value === inp.defaultValue) return;
        e.stopPropagation();
        if (e.key === "Enter") { e.preventDefault(); commitField(inp); }
        else if (e.key === "Escape") { e.preventDefault(); revert(); commitField(inp); }
        else if (step && (e.key === "ArrowUp" || e.key === "ArrowDown")) { e.preventDefault(); step(e.key === "ArrowUp" ? 1 : -1, e.shiftKey); }
      });
    }
    /** A design system's tokens of one family as a menu by a field (spacing, radius, shadow): a pick writes the token. */
    function tokenBtn(list, label, write, current) {
      var b = iconBtn("tag", label, function () {
        kit.menu(b, [{ hint: label }].concat(list.map(function (t) {
          var v = LOGIC.tokenValue(t.name);
          return { label: t.name + "  " + (t.value || ""), on: current === v, onClick: function () { write(v); } };
        })));
      });
      b.classList.add("dc-tokbtn");
      return b;
    }
    /** The unit after a number (px), a menu of units (and a size's usual steps) that rewrites the number with it. */
    function unitBtn(inp, prop, units, write, presets) {
      var u = LOGIC.splitUnit(inp.value || inp.placeholder).unit || units[0];
      var b = h("button", { type: "button", "class": "dc-unit", "aria-label": T.unit + ": " + u, "aria-haspopup": "menu", text: u });
      b.addEventListener("click", function () {
        var n = LOGIC.splitUnit(inp.value || inp.placeholder).n;
        kit.menu(b, (presets || []).map(function (p) { return { label: p + u, onClick: function () { write(p + u); } }; })
          .concat(presets ? [{ sep: true }] : [], units.map(function (x) {
            return { label: x, on: x === u, onClick: function () { if (/^-?[\d.]+$/.test(n)) write(n + x); } };
          })));
      });
      return b;
    }
    /** A length or a number: typed (a keyword, var() or calc() as written), stepped with the arrows; shared by the
     *  selection or "Mixed"; a token shows by its name. opts: {unit ("" none), ph, label, lead (an icon's name), letter,
     *  units, presets, tokens, step, value (shown instead of the style's own), write(value) (answers what it kept of it)}. */
    function numField(prop, opts) {
      opts = opts || {};
      var v = opts.value !== undefined ? opts.value : shared(prop), unit = opts.unit == null ? "px" : opts.unit, tok = v && LOGIC.tokenRef(v);
      var shown = v == null ? "" : tok || v, write = opts.write || function (val) { setStyle(prop, val); };
      // a measured value reads to one decimal (66.0005px → 66px)
      var ph = String(opts.ph || "").replace(/-?\d+\.\d+/g, function (n) { return String(Math.round(parseFloat(n) * 10) / 10); });
      var inp = h("input", { type: "text", "class": tok ? "is-token" : null, value: shown, placeholder: v == null ? T.mixed : ph, spellcheck: "false", "aria-label": opts.label || prop });
      var box = h("span", { "class": "dc-field" }, [opts.lead ? h("span", { "class": "dc-lead", html: kit.icon(opts.lead) }) : opts.letter ? h("span", { "class": "dc-lead", text: opts.letter }) : null, inp]);
      if (anyBound(prop)) { inp.disabled = true; inp.title = T.bound; return box; }
      inp.giveTyped = function () {
        var typed = inp.value.trim(), named = (opts.tokens || []).filter(function (t) { return t.name === typed; })[0];
        return write(named ? LOGIC.tokenValue(named.name) : LOGIC.fieldValue(typed, unit)); // what was kept of it, when the writer says
      };
      inp.addEventListener("change", function () { var written = inp.giveTyped(); if (written) inp.value = written; });
      fieldKeys(inp, function () { inp.value = shown; }, function (dir, big) {
        var next = LOGIC.stepValue(inp.value || ph || "0", dir * (big ? 10 : opts.step || 1), unit);
        if (next != null) inp.value = write(next) || next;
      });
      if (opts.tokens && opts.tokens.length) box.appendChild(tokenBtn(opts.tokens, opts.label || prop, write, v));
      if (opts.units) box.appendChild(unitBtn(inp, prop, opts.units, write, opts.presets));
      return box;
    }
    /** A field with its unit after it. */
    function withUnit(field, unit) { return h("span", { "class": "dc-field" }, [field, h("span", { "class": "dc-unit", text: unit })]); }
    /** A free CSS value (Advanced, Transform, a link): as typed. */
    function rawField(prop, ph, write, label) {
      var v = shared(prop), shown = v == null ? "" : v;
      var inp = h("input", { type: "text", value: shown, placeholder: v == null ? T.mixed : ph || "", spellcheck: "false", "aria-label": label || prop });
      if (!write && anyBound(prop)) { inp.disabled = true; inp.title = T.bound; return inp; }
      givesValue(inp, function () { (write || function (x) { setStyle(prop, x); })(inp.value.trim()); });
      fieldKeys(inp, function () { inp.value = shown; });
      return inp;
    }
    /** A dropdown (the reference's ⌄ fields): the value's label (shown: a shorter one), a menu of the choices with the current one ticked. */
    function menuField(label, value, items, pick) {
      var cur = items.filter(function (i) { return i.value === value; })[0];
      var b = h("button", { type: "button", "class": "dc-dd", "aria-label": label, "aria-haspopup": "menu" },
        [h("span", { text: value == null ? T.mixed : cur ? cur.shown || cur.label : value || "—" })]);
      b.insertAdjacentHTML("beforeend", kit.icon("caretDown"));
      b.addEventListener("click", function () {
        kit.menu(b, items.map(function (i) { return { label: i.label, on: i.value === value, onClick: function () { pick(i.value); } }; }));
      });
      return b;
    }
    /** Icon buttons of which one is on (Align, Direction, Border's style). items: [{value, icon, label}]. */
    function segField(label, value, items, pick) {
      return h("span", { "class": "kit-seg", role: "group", "aria-label": label }, items.map(function (i) {
        return iconBtn(i.icon, i.label, function () { pick(i.value); }, i.value === value);
      }));
    }
    /** Each side on its own (padding, margin, border width) or each corner (radius): a toggle by the field opens four. */
    function sidesField(prop, label, ph, letters, tokens) {
      var open = !!perSide[prop], v = shared(prop);
      var toggle = iconBtn(prop === "border-radius" ? "ds-radius" : "sh-borders", letters.title, function () { perSide[prop] = !open; renderPanel(); }, open);
      if (!open) return [numField(prop, { ph: ph, label: label, tokens: tokens }), toggle];
      var four = LOGIC.sides(v || ""), phs = LOGIC.sides(ph);
      var grid = h("span", { "class": "dc-sides" }, four.map(function (s, i) {
        var inp = h("input", { type: "text", value: v == null ? "" : s, placeholder: v == null ? T.mixed : phs[i], spellcheck: "false", "aria-label": label + " " + letters.names[i] });
        var write = function (x) { var next = four.slice(); next[i] = x; setStyle(prop, LOGIC.joinSides(next)); };
        if (anyBound(prop)) inp.disabled = true;
        givesValue(inp, function () { write(LOGIC.fieldValue(inp.value, "px")); });
        fieldKeys(inp, function () { inp.value = s; }, function (dir, big) {
          var next = LOGIC.stepValue(inp.value || phs[i] || "0", dir * (big ? 10 : 1), "px");
          if (next != null) { inp.value = next; write(next); }
        });
        return h("span", { "class": "dc-field" }, [h("span", { "class": "dc-lead", text: letters.short[i] }), inp]);
      }));
      return [grid, toggle];
    }
    /** A colour's swatch, its hex or its token (a chip with Detach), the contrast it reads with on its ground (text; ratio: in figures too). */
    function colorField(prop, comp, opts) {
      opts = opts || {};
      var v = opts.value !== undefined ? opts.value : shared(prop), tok = v && LOGIC.tokenRef(v);
      var seen = v == null ? "" : v || computed(comp), paint = tok ? o.resolve(tok) || seen : seen;
      var bound = !opts.write && anyBound(prop);
      var sw = h("span", { "class": "dc-sw" + (kit.isClear(paint) ? " is-none" : ""), style: kit.isClear(paint) ? null : "background:" + paint });
      var words = v == null ? T.mixed : tok ? tok : v ? (window.kitColor.parseColor(v) ? window.kitColor.toHex(window.kitColor.parseColor(v)) : v) : kit.isClear(paint) ? T.noFill : hex(paint).toUpperCase();
      var b = h("button", { type: "button", "class": "dc-colorbtn" + (tok ? " is-token" : ""), "aria-label": opts.label || prop, "aria-haspopup": "dialog", disabled: bound, title: bound ? T.bound : null },
        [sw, h("span", { text: words })]);
      var write = opts.write || function (val, live) { setStyle(prop, val, live); };
      b.addEventListener("click", function () { colorPopover(b, { prop: prop, value: v, paint: paint, write: write, ground: opts.ground, clearable: opts.clearable }); });
      var kids = [b];
      if (tok) kids.push(iconBtn("close", T.detach, function () { write(hex(paint)); }));
      if (opts.ground) {
        var fg = window.kitColor.parseColor(paint), bg = window.kitColor.parseColor(opts.ground);
        if (fg && bg) {
          var ratio = window.kitColor.contrastRatio(fg, bg), ok = ratio >= 4.5;
          kids.push(h("span", { "class": "dc-contrast" + (ok ? " is-ok" : " is-low"), title: (ok ? T.goodContrast : T.lowContrast) + " " + ratio.toFixed(1) + ":1",
            "aria-label": (ok ? T.goodContrast : T.lowContrast) + " " + ratio.toFixed(1) + ":1", html: kit.icon(ok ? "check" : "error") + (opts.ratio ? ratio.toFixed(1) + ":1" : "") }));
        }
      }
      return h("span", { "class": "dc-colorrow" }, kids);
    }
    var INNER = ".kit-menu, .kit-combo-pop"; // a list opened from a popover: Escape and a press in it are its own
    var takeTyped = null; // the open popover's: what is typed in it and not applied yet is applied
    /** back: cancelled, or done with (the focus goes back to its opener). Else it is left, and what is typed in it counts. */
    function closePop(back) {
      if (pop && !back) {
        var take = takeTyped;
        takeTyped = null;
        if (take) take(); else if (pop.contains(document.activeElement)) document.activeElement.blur();
      }
      if (!pop) return;
      pop.remove(); pop = takeTyped = null;
      document.removeEventListener("pointerdown", popOutside, true); document.removeEventListener("keydown", popKeys, true);
      if (back && popAnchor) {
        // a pick draws the card or toolbar again: the focus goes to the opener's new self
        var again = nowOf(popAnchor);
        if (again) kit.focusBack(again, popKeyed);
      }
      popAnchor = null;
    }
    function popOutside(e) { if (pop && !pop.contains(e.target) && !(popAnchor && popAnchor.contains(e.target)) && !(e.target.closest && e.target.closest(INNER))) closePop(false); }
    function popKeys(e) { if (e.key === "Escape" && pop && !document.querySelector(INNER)) { e.preventDefault(); e.stopPropagation(); closePop(true); } }
    /** A popover by its anchor (below it, above when there is no room): Escape or a press outside closes it, the focus
     *  back on the anchor. */
    function popover(anchor, label, kids, cls) {
      var again = popAnchor === anchor, keyed = kit.openedByKeys(anchor);
      closePop(false);
      if (again) return null; // its opener pressed again: closed
      popKeyed = keyed;
      pop = h("div", { "class": "dc-pop" + (cls ? " " + cls : ""), role: "dialog", "aria-label": label, "data-comment-off": "" }, kids);
      pop.addEventListener("keydown", function (e) { if (e.key !== "Escape") e.stopPropagation(); });
      popAnchor = anchor;
      document.body.appendChild(pop);
      var at = LOGIC.placeBy(anchor.getBoundingClientRect(), pop.offsetWidth, pop.offsetHeight, { left: 0, top: 0, right: innerWidth, bottom: innerHeight }, "below");
      pop.style.left = at.x + "px"; pop.style.top = at.y + "px";
      setTimeout(function () { document.addEventListener("pointerdown", popOutside, true); }, 0);
      document.addEventListener("keydown", popKeys, true);
      return pop;
    }
    /** Colors | Custom: the page's named colours (colorSets), a pick writes a colour's value; Custom: the kit's picker, and
     *  the contrast on the element's ground for a text colour. c: {value, paint, write, ground, clearable}. */
    function colorPopover(anchor, c) {
      var tabNow = "colors", live = false, body = h("div", { "class": "dc-pop-b" });
      var tabs = h("div", { "class": "dc-tabs", role: "tablist" });
      function tabBtn(k, label) { return h("button", { type: "button", role: "tab", "class": "kit-btn", "aria-selected": String(tabNow === k), "aria-pressed": String(tabNow === k), text: label, onclick: function () { tabNow = k; draw(); } }); }
      function pick(v) { c.write(v); closePop(true); }
      function swatchBtn(name, value, paint) {
        var on = c.value === value || (!!c.value && !kit.isClear(c.value) && !LOGIC.tokenRef(c.value) && !LOGIC.tokenRef(value) && hex(c.value) === hex(value));
        var color = kit.isClear(paint) ? null : window.kitColor.parseColor(paint), code = color ? window.kitColor.toHex(color) : "";
        if (color && window.kitColor.parseColor(name)) name = window.kitColor.nameOf(color) + " " + code; // no name of its own
        var full = code && name.indexOf(code) < 0 ? name + " " + code : name;
        return h("button", { type: "button", "class": "dc-swi" + (on ? " is-on" : ""), title: full, "aria-label": full, "aria-pressed": String(on), onclick: function () { pick(value); } },
          [h("span", { "class": "dc-sw" + (kit.isClear(paint) ? " is-none" : ""), style: kit.isClear(paint) ? null : "background:" + paint }), h("span", { text: name }),
           on ? h("span", { "class": "dc-swc", html: kit.icon("check") }) : null]);
      }
      function colorsTab() {
        var kids = [];
        if (c.clearable) kids.push(swatchBtn(T.noFill, "transparent", "transparent"));
        o.colorSets().forEach(function (set) {
          if (set.system) kids.push(h("div", { "class": "dc-sys", text: set.system }));
          if (set.title) kids.push(h("div", { "class": "kit-combo-h", text: set.title }));
          kids.push(h("div", { "class": "dc-swl" }, set.colors.map(function (x) { return swatchBtn(x.name, x.value, x.paint); })));
        });
        return kids;
      }
      function customTab() {
        var start = window.kitColor.parseColor(c.paint) || { r: 136, g: 136, b: 136, a: 1 }, badge = h("div", { "class": "dc-contrast-l" });
        var cp = window.kitColor.picker({ value: start, labels: { saturation: T.saturation, hue: T.hue, opacity: T.opacity, eyedropper: T.eyedropper }, onChange: function (rgb, from) {
          if (c.ground) {
            var bg = window.kitColor.parseColor(c.ground), r = bg ? window.kitColor.contrastRatio(rgb, bg) : 0;
            badge.hidden = !bg;
            badge.className = "dc-contrast-l " + (r >= 4.5 ? "is-ok" : "is-low");
            badge.textContent = (r >= 4.5 ? T.goodContrast : T.lowContrast) + " · " + r.toFixed(1) + ":1";
          }
          if (from === "set") return;
          c.write(window.kitColor.toHex(rgb).toLowerCase(), live); live = true; // one undo step for the whole drag
        } });
        if (!c.ground) badge.hidden = true;
        setTimeout(function () { cp.sv.focus(); }, 0);
        return [cp.el, badge];
      }
      function draw() {
        tabs.replaceChildren(tabBtn("colors", T.colors), tabBtn("custom", T.custom), h("span", { "class": "dc-gap" }),
          iconBtn("close", T.close, function () { closePop(true); }));
        body.replaceChildren.apply(body, tabNow === "colors" ? colorsTab() : customTab());
      }
      draw();
      popover(anchor, T.color, [tabs, body], "dc-colorpop");
    }
    /** Scale: a percentage typed; apply(share) at Enter, ✓ or a press elsewhere, nothing at Escape or ✕. */
    function scalePopover(anchor, apply) {
      var inp = h("input", { type: "text", value: "100%", "aria-label": T.scale, spellcheck: "false" });
      inp.giveTyped = function () {
        var share = parseFloat(inp.value) / 100;
        if (share > 0 && share !== 1) apply(share);
      };
      function done() { closePop(true); inp.giveTyped(); }
      inp.addEventListener("keydown", function (e) { e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); done(); } if (e.key === "Escape") { e.preventDefault(); closePop(true); } });
      if (popover(anchor, T.scaleEl, [h("div", { "class": "dc-row" }, [h("span", { text: T.scale }), h("span", { "class": "dc-ctl" }, [h("span", { "class": "dc-field" }, [inp]),
        iconBtn("check", T.apply, done), iconBtn("close", T.cancel, function () { closePop(true); })])])])) { inp.focus(); inp.select(); takeTyped = done; }
    }
    /** A text's font (the page's own first, searched), weight by name, size with its unit, line height and letter spacing, colour
     *  (with its contrast on t.ground) and alignment. t: {fonts: [combobox items], sizes, units, ground}. */
    function typeRows(t) {
      var fam = shared("font-family");
      var fontBtn = kit.combobox({ label: T.font, value: fam, search: T.searchFonts, empty: T.noMatch,
        text: function (v, it) { return v == null ? T.mixed : it ? it.label : v ? v.split(",")[0].replace(/["']/g, "") : computed("fontFamily").split(",")[0].replace(/["']/g, ""); },
        groups: [{ title: T.inDesign, items: t.fonts }, { title: T.allFonts, items: WEB_FONTS.map(function (f) { return { value: f, label: f, style: "font-family:" + f }; }) }],
        onPick: function (v) { setStyle("font-family", v); } });
      var wv = shared("font-weight");
      var weightBtn = kit.combobox({ label: T.weight, value: wv, search: T.searchWeights, empty: T.noMatch,
        text: function (v, it) { if (v == null) return T.mixed; var w = +(v || computed("fontWeight")); return T.weightNames[WEIGHTS.indexOf(w)] || String(v || w); },
        groups: [{ items: WEIGHTS.map(function (w, i) { return { value: String(w), label: T.weightNames[i], style: "font-weight:" + w }; }) }],
        onPick: function (v) { setStyle("font-weight", v); } });
      if (anyBound("font-family")) fontBtn.disabled = true;
      if (anyBound("font-weight")) weightBtn.disabled = true;
      return [row(T.font, fontBtn), row(T.weight, weightBtn),
        row(T.size, numField("font-size", { ph: computed("fontSize"), label: T.size, units: t.units, presets: t.sizes })),
        row(T.spacing, [numField("line-height", { unit: "", ph: computed("lineHeight"), label: T.lineHeight, lead: "rows", step: 0.1 }),
          numField("letter-spacing", { ph: computed("letterSpacing"), label: T.letterSpacing, lead: "width" })]),
        row(T.color, colorField("color", "color", { label: T.color, ground: t.ground })),
        row(T.align, segField(T.align, shared("text-align") || computed("textAlign").replace("start", "left"), [{ value: "left", icon: "alignL", label: T.alignNames.left },
          { value: "center", icon: "alignC", label: T.alignNames.center }, { value: "right", icon: "alignR", label: T.alignNames.right }, { value: "justify", icon: "justify", label: T.alignNames.justify }],
          function (v) { setStyle("text-align", shared("text-align") === v ? "" : v); }))];
    }
    /** Padding and margin, each side on its own when asked. */
    function spaceRows() {
      return [["padding", T.padding], ["margin", T.margin]].map(function (s) {
        var drawn = T.sideNames.css.map(function (side) { return computed(s[0] + side); }).join(" ");
        return row(s[1], sidesField(s[0], s[1], drawn, T.sideNames, o.tokens("spacing")), [s[0]]);
      });
    }
    /** Border: none, solid, dashed or dotted, its width (each side when asked) and colour. */
    function borderRows() {
      var rows = [];
      var bs = shared("border-style"), bw = shared("border-width"), styleNow = bs == null ? null : bs || (shared("border") ? "solid" : computed("borderTopStyle") === "none" ? "none" : computed("borderTopStyle"));
      rows.push(row(T.border, segField(T.border, styleNow, [{ value: "none", icon: "close", label: T.borders.none }, { value: "solid", icon: "lineSolid", label: T.borders.solid },
        { value: "dashed", icon: "lineDashed", label: T.borders.dashed }, { value: "dotted", icon: "lineDotted", label: T.borders.dotted }], function (v) {
        if (v === "none") setStyles({ "border-style": "", "border-width": "", "border-color": "", border: "" });
        else setStyles({ "border-style": v, "border-width": bw || (parseFloat(computed("borderTopWidth")) ? "" : "1px") });
      }), ["border-style", "border-width", "border-color", "border"]));
      if (styleNow && styleNow !== "none") rows.push(row(T.borderWidth, sidesField("border-width", T.borderWidth, computed("borderTopWidth"), T.sideNames)),
        row(T.borderColor, colorField("border-color", "borderTopColor", { label: T.borderColor })));
      return rows;
    }
    /** Appearance: fill, opacity (% and a slider), radius (each corner when asked), border, then the page's own rows (more). */
    function appearanceSection(more) {
      var rows = [], bgProp = shared("background") ? "background" : "background-color";
      rows.push(row(T.fill, colorField(bgProp, "backgroundColor", { label: T.fill, clearable: true }), [bgProp]));
      var op = shared("opacity"), pct = op == null ? "" : String(R((op === "" ? parseFloat(computed("opacity") || "1") : parseFloat(op)) * 100));
      var opIn = h("input", { type: "text", value: op == null ? "" : pct, placeholder: op == null ? T.mixed : "100", spellcheck: "false", "aria-label": T.opacity });
      var share = slider({ min: "0", max: "100", step: "1", value: pct || "100", "aria-label": T.opacity });
      var writeOp = function (p, live) { p = clamp(num(p, 100), 0, 100); setStyle("opacity", p >= 100 ? "" : String(p / 100), live); };
      var sliding = false;
      if (anyBound("opacity")) opIn.disabled = share.disabled = true;
      givesValue(opIn, function () { writeOp(parseFloat(opIn.value)); });
      fieldKeys(opIn, function () { opIn.value = pct; }, function (dir, big) { var p = clamp(num(parseFloat(opIn.value || "100"), 100) + dir * (big ? 10 : 1), 0, 100); opIn.value = String(p); writeOp(p); });
      share.addEventListener("input", function () { opIn.value = share.value; writeOp(+share.value, sliding); sliding = true; });
      share.addEventListener("change", function () { sliding = false; });
      share.addEventListener("keydown", function (e) { e.stopPropagation(); });
      rows.push(row(T.opacity, [h("span", { "class": "dc-field" }, [opIn, h("span", { "class": "dc-unit", text: "%" })]), share], ["opacity"]));
      var radii = [computed("borderTopLeftRadius")].join(" ");
      rows.push(row(T.radius, sidesField("border-radius", T.radius, radii, T.cornerNames, o.tokens("radius")), ["border-radius"]));
      rows = rows.concat(borderRows());
      if (more) rows = rows.concat(more);
      return section(T.appearance, rows);
    }
    /** Effects (+: drop shadow, inner shadow, layer blur, background blur, transform), each a row with its value and a remove. */
    function effectsSection() {
      var shadow = shared("box-shadow"), list = shadow == null ? [] : shadowsOf(shadow), rows = [];
      var filter = shared("filter") || "", backdrop = shared("backdrop-filter") || "", transform = shared("transform") || "";
      var blurOf = function (v) { var m = /blur\(([^)]+)\)/.exec(v); return m ? m[1] : ""; };
      var writeShadows = function (next) { setStyle("box-shadow", next.join(", ")); };
      var shadowTokens = o.tokens("shadow");
      list.forEach(function (s, i) {
        var inp = h("input", { type: "text", value: s, spellcheck: "false", "aria-label": T.effectNames[/\binset\b/.test(s) ? "inner" : "drop"] });
        givesValue(inp, function () { var next = list.slice(); next[i] = inp.value.trim(); writeShadows(next.filter(Boolean)); });
        fieldKeys(inp, function () { inp.value = s; });
        var kids = [inp];
        if (shadowTokens.length) kids.push(tokenBtn(shadowTokens, T.effectNames.drop, function (v) { var next = list.slice(); next[i] = v; writeShadows(next); }, s));
        kids.push(iconBtn("minus", T.remove, function () { writeShadows(list.filter(function (x, j) { return j !== i; })); }));
        rows.push(row(T.effectNames[/\binset\b/.test(s) ? "inner" : "drop"], kids));
      });
      // a blur shows its radius, the number inside blur()
      [["filter", filter, "blur"], ["backdrop-filter", backdrop, "backdrop"]].forEach(function (b) {
        if (!blurOf(b[1])) return;
        rows.push(row(T.effectNames[b[2]], [numField(b[0], { value: blurOf(b[1]), label: T.effectNames[b[2]], write: function (v) { setStyle(b[0], v ? "blur(" + v + ")" : ""); } }),
          iconBtn("minus", T.remove, function () { setStyle(b[0], ""); })]));
      });
      if (transform && !o.noTransform) rows.push(row(T.effectNames.transform, [rawField("transform", "rotate(0deg)"), iconBtn("minus", T.remove, function () { setStyle("transform", ""); })]));
      var add = iconBtn("plus", T.addEffect, function () {
        kit.menu(add, [{ label: T.effectNames.drop, onClick: function () { writeShadows(list.concat([EFFECTS.drop])); } },
          { label: T.effectNames.inner, onClick: function () { writeShadows(list.concat([EFFECTS.inner])); } },
          { label: T.effectNames.blur, disabled: !!blurOf(filter), onClick: function () { setStyle("filter", "blur(4px)"); } },
          { label: T.effectNames.backdrop, disabled: !!blurOf(backdrop), onClick: function () { setStyle("backdrop-filter", "blur(8px)"); } }]
          .concat(o.noTransform ? [] : [{ label: T.effectNames.transform, disabled: !!transform, onClick: function () { setStyle("transform", "rotate(0deg)"); } }]));
      });
      return section(T.effects, rows, { add: add });
    }
    /** Advanced: a free field for each of list ([[style, its computed name, its label, the unit of one that is a length]]). */
    function advancedSection(list) {
      return section(T.advanced, function () {
        return list.map(function (a) { return row(a[2] || a[0], a[3] ? numField(a[0], { ph: computed(a[1]), label: a[2], unit: a[3] }) : rawField(a[0], computed(a[1]), null, a[2]), [a[0]]); });
      }, { fold: "advanced" });
    }
    /** A link's address: address, the one it has now ("" for none); put(address): the new one, "" to take it off. */
    function linkPopover(anchor, address, put) {
      var field = h("input", { type: "text", value: address, placeholder: "https://…", spellcheck: "false", "aria-label": T.linkPaste });
      var refused = h("p", { "class": "dc-linkbad", role: "alert" });
      function write(next) { closePop(true); put(next); }
      function typed() { var next = field.value.trim(); return /^[^\s:/@]+\.[^\s:@]+$/.test(next) ? "https://" + next : next; }
      function bad(next) { return /\s/.test(next) || !kit.safeLink(next); }
      field.giveTyped = function () { var next = typed(); if (next && !bad(next)) put(next); };
      function done() {
        var next = typed();
        if (next && bad(next)) { refused.textContent = T.linkBad; field.setAttribute("aria-invalid", "true"); return; }
        if (next || address) write(next);
      }
      field.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); done(); } });
      field.addEventListener("input", function () { refused.textContent = ""; field.removeAttribute("aria-invalid"); });
      if (popover(anchor, T.link, [h("div", { "class": "dc-askrow" }, [h("span", { "class": "dc-field dc-linkfield" }, [field]), iconBtn("check", T.apply, done),
        address ? iconBtn("trash", T.linkRemove, function () { write(""); }) : null]), refused], "dc-toolpop")) {
        field.focus(); field.select();
        takeTyped = function () { if (field.value.trim() && field.value.trim() !== address) done(); };
      }
    }
    return { linkPopover: linkPopover, row: row, section: section, tabRow: tabRow, aboutRow: aboutRow, slider: slider, withUnit: withUnit, iconBtn: iconBtn, fieldKeys: fieldKeys, givesValue: givesValue, numField: numField, rawField: rawField, menuField: menuField, segField: segField, colorField: colorField, closePop: closePop, popover: popover, colorPopover: colorPopover, scalePopover: scalePopover, typeRows: typeRows, spaceRows: spaceRows, borderRows: borderRows, appearanceSection: appearanceSection, effectsSection: effectsSection, advancedSection: advancedSection,
      /** A popover left open is drawn again from its own redraw(), unless the person is in it. */
      refreshPop: function () { if (pop && pop.redraw && !pop.contains(document.activeElement)) pop.redraw(); } };
  };
  /** A slider as Hermes' own controls look: the part up to its handle filled. */
  function slider(attrs) {
    var made = h("input", Object.assign({ type: "range", "class": "dc-slider" }, attrs));
    function fill() { made.style.setProperty("--filled", (made.value - made.min) / (made.max - made.min) * 100 + "%"); }
    made.addEventListener("input", fill);
    made.setTo = function (value) { made.value = value; fill(); };
    fill();
    return made;
  }
  window.kitCard.slider = slider; // for a page's own bars too
  window.kitCard.words = WORDS;
  window.kitCard.hex = hex;
})();
