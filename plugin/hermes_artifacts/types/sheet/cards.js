/* The cards that open at the right over the grid, one at a time: conditional formatting (a list of the sheet's rules, one
 * rule's editor: what is changed there shows at once), the custom sort and the version history.
 * window.sheetCards(app) -> {rules(kind), sort(), history(), close(), sync()} */
window.sheetCards = function (app) {
  "use strict";
  var kit = window.kit, h = kit.h, T = app.T, S = app.S, CF = app.cf, fill = app.fill, colName = app.colName, key = app.key, parseRange = app.parseRange, rangeName = app.rangeName;
  var W = app.words({
    en: { create: "Create rule", ask: "Ask Hermes to make a rule…", addHl: "Add highlight rule", addScale: "Add color scale rule", addBar: "Add data bar rule", bar: "Data bar", matches: "Matches {n} of {m} cells", barColor: "Bar colour",
      sortTitle: "Custom sort", forYou: "For you only: the rows stay where they are for everyone else", by: "Sort by", then: "then by", asc: "Ascending", desc: "Descending", addLevel: "Add another column", dropLevel: "Remove this column", clearSort: "Clear sort",
      back0: "Back", history: "Version history", current: "Current", none: "No earlier versions yet", viewOnly: "View only", back: "Back to editing", restore: "Restore this version", loading: "Loading…" },
    hu: { create: "Új szabály", ask: "Kérj szabályt a Hermestől…", addHl: "Kiemelési szabály", addScale: "Színskála szabály", addBar: "Adatsáv szabály", bar: "Adatsáv", matches: "{m} cellából {n} felel meg", barColor: "A sáv színe",
      sortTitle: "Egyéni rendezés", forYou: "Csak neked: másnál a sorok a helyükön maradnak", by: "Rendezés", then: "majd", asc: "Növekvő", desc: "Csökkenő", addLevel: "Újabb oszlop", dropLevel: "Oszlop eltávolítása", clearSort: "Rendezés törlése",
      back0: "Vissza", history: "Verzióelőzmények", current: "Jelenlegi", none: "Még nincs korábbi verzió", viewOnly: "Csak megtekintés", back: "Vissza a szerkesztéshez", restore: "Verzió visszaállítása", loading: "Betöltés…" }
  });
  var card = null, shown = null;  // shown: {kind: "rules" | "rule" | "sort" | "history", sig}
  function iconButton(icon, label, run) { return h("button", { type: "button", "class": "kit-btn", title: label, "aria-label": label, html: kit.icon(icon), onclick: run }); }
  /** live: {sig(), run()}: a card that is drawn again when what it is about changed (sync). */
  function open(kind, title, body, back, live) {
    app.commitIfEditing();
    if (!card) {
      card = h("aside", { "class": "sh-card", "data-comment-keep": "" });
      card.addEventListener("keydown", function (e) {
        if (e.key !== "Escape" || e.defaultPrevented) return;
        e.preventDefault(); e.stopPropagation();
        if (shown.kind === "rule") rules(); else close();
      });
      document.body.appendChild(card);
    }
    shown = { kind: kind, live: live, sig: live && live.sig(), leave: live && live.leave };
    card.setAttribute("aria-label", title);
    card.replaceChildren(h("div", { "class": "sh-card-h" }, [back ? iconButton("prev", kind === "rule" ? T.cfRules : W.back0, back) : null, h("b", { text: title }), iconButton("close", T.close, close)]), body);
  }
  function close() { if (!card) return; var held = card.contains(document.activeElement); card.remove(); card = shown = null; if (held) app.grid.focus(); }
  /** The page goes away: what is typed in the card and not kept yet is kept. */
  function leave() { if (card && shown.leave) shown.leave(); }
  function focusFirst(selector) { var el = card.querySelector(selector); if (el) el.focus(); }

  // ---- conditional formatting
  function sigOf(s) { return s.id + "|" + !!app.preview + "|" + JSON.stringify(s.rules); }
  function write(s, list) { app.doEdit(s, [{ op: "rules", rules: list }], [{ op: "rules", rules: s.rules }]); }
  function rules(kind) {
    if (kind) return add(kind);
    var s = S(), body = h("div", { "class": "sh-card-b" });
    open("rules", T.cfTitle, body);
    shown.sig = sigOf(s);
    if (!s.rules.length) body.appendChild(h("p", { "class": "sh-muted", text: T.cfNone }));
    s.rules.forEach(function (rule, i) {
      var row = h("div", { "class": "sh-rc", role: "button", tabindex: "0" }, [CF.swatch(rule), h("span", { "class": "sh-rc-t" }, [h("b", { text: rule.bar ? W.bar : CF.titleOf(s, rule) }), h("small", { text: rule.range })])]);
      function pick() { app.selectRange(parseRange(rule.range)); if (!app.ro()) edit(i); }
      row.addEventListener("click", pick);
      row.addEventListener("keydown", function (e) { if (e.target === row && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); pick(); } });
      if (!app.ro()) row.appendChild(iconButton("trash", T.cfDelete, function (e) { e.stopPropagation(); remove(i); }));
      body.appendChild(row);
    });
    if (!app.ro()) {
      var create = h("button", { type: "button", "class": "sh-b", "aria-haspopup": "menu", html: app.plusLabel(W.create), onclick: function () {
        kit.menu(create, [app.canAsk() ? { icon: "sparkle", label: W.ask, onClick: function () { app.askHermes(T.cfTitle, T.cfTitle); } } : null, { sep: true },
          { label: W.addHl, onClick: function () { add("hl"); } }, { label: W.addScale, onClick: function () { add("scale"); } }, { label: W.addBar, onClick: function () { add("bar"); } }]);
      } });
      body.appendChild(create);
    }
    focusFirst(".sh-rc, .sh-b");
  }
  function remove(i) { var s = S(); write(s, s.rules.filter(function (x, j) { return j !== i; })); rules(); }
  function add(kind) {
    var s = S();
    if (app.ro() || !app.oneBlock()) return;
    if (s.rules.length >= 50) return kit.toast(T.cfMax);
    var R = app.selMode === "cells" ? app.selBox() : app.selUsed(), look = CF.LOOKS[0][1], rule = { range: rangeName(R) };
    if (kind === "scale") rule.scale = CF.SCALES[0].slice();
    else if (kind === "bar") rule.bar = "#5aa2e6";
    else { rule["if"] = "=" + CF.cond(key(R.r1, R.c1), "filled"); rule.bg = look.bg; rule.fg = look.fg; }
    write(s, s.rules.concat([rule]));
    edit(s.rules.length - 1);
  }
  /** One rule's editor. Each change is written as soon as it makes a whole rule; words being typed, after a pause. */
  function edit(i) {
    var s = S(), old = s.rules[i], R0 = old && parseRange(old.range);
    if (!R0) return rules();
    var first = key(R0.r1, R0.c1), conds = old["if"] ? CF.parse(old["if"]) : null, timer = null, last = old;
    // the builder holds a rule only when its conditions are about the range's first cell and (at most) one other column of that row
    if (conds && (conds[0].ref !== first || conds[1] && !/^\$[A-Z]+[0-9]+$/.test(conds[1].ref))) conds = null;
    var plain = old.scale || old.bar;
    var st = { kind: old.scale ? "scale" : old.bar ? "bar" : "hl", op: conds ? conds[0].op : plain ? "filled" : "custom", a: conds ? conds[0].a : "", b: conds ? conds[0].b : "", formula: old["if"] || "",
      and: conds && conds[1] ? { col: app.parseKey(conds[1].ref).c, op: conds[1].op, a: conds[1].a, b: conds[1].b } : null,
      look: plain ? { bg: CF.LOOKS[0][1].bg, fg: CF.LOOKS[0][1].fg } : { bg: old.bg || null, fg: old.fg || null, bold: !!old.bold, strike: !!old.strike },
      scale: old.scale ? old.scale.slice() : CF.SCALES[0].slice(), bar: old.bar || "#5aa2e6" };
    var body = h("div", { "class": "sh-card-b" }), rangeIn = h("input", { type: "text", "class": "sh-q-in", spellcheck: "false", value: old.range, "aria-label": T.cfApplies });
    var kinds = h("div", { "class": "sh-seg", role: "radiogroup", "aria-label": T.cfTitle }), part = h("div", { "class": "sh-rp-part" }), note = h("div", { "class": "sh-rp-note", "aria-live": "polite" });
    function rangeOf() { var R = parseRange(rangeIn.value.trim().toUpperCase()); return R && R.r2 < app.MAXR && R.c2 < app.MAXC ? R : null; }
    function build() {
      var R = rangeOf();
      if (!R) return T.cfBadRange;
      var rule = { range: rangeName(R) };
      if (st.kind === "scale") { rule.scale = st.scale.slice(); return rule; }
      if (st.kind === "bar") { rule.bar = st.bar; return rule; }
      if (st.op === "custom") {
        rule["if"] = app.parseText(st.formula.trim()).value;
        if (!app.isFormula(rule["if"]) || rule["if"].length > 500) return T.cfBadFormula;
      } else {
        var needs = function (o) { var n = CF.ARGS[o.op]; return n >= 1 && !String(o.a).trim() || n >= 2 && !String(o.b).trim(); };
        if (needs(st) || st.and && needs(st.and)) return T.cfNeedsValue;
        var one = CF.cond(key(R.r1, R.c1), st.op, st.a, st.b);
        rule["if"] = "=" + (st.and ? "AND(" + one + "," + CF.cond("$" + colName(st.and.col) + (R.r1 + 1), st.and.op, st.and.a, st.and.b) + ")" : one);
        if (rule["if"].length > 500) return T.cfBadFormula;
      }
      ["bg", "fg"].forEach(function (k) { if (st.look[k]) rule[k] = st.look[k]; });
      ["bold", "strike"].forEach(function (k) { if (st.look[k]) rule[k] = true; });
      return rule.bg || rule.fg || rule.bold || rule.strike ? rule : T.cfNoFormat;
    }
    function apply() {
      if (!app.trying) clearTimeout(timer);
      var rule = build(), at = s.rules.indexOf(last);
      if (at < 0) at = s.rules.findIndex(function (x) { return JSON.stringify(x) === JSON.stringify(last); });
      if (app.trying) { if (at >= 0 && typeof rule !== "string") write(s, s.rules.map(function (x, i) { return i === at ? rule : x; })); return; }
      note.classList.toggle("is-bad", typeof rule === "string");
      if (typeof rule === "string") { note.textContent = rule; return; }
      if (at < 0 || app.ro()) return rules();  // Hermes took the rule away meanwhile
      if (JSON.stringify(rule) !== JSON.stringify(s.rules[at])) { var list = s.rules.slice(); list[at] = rule; write(s, list); last = rule; }
      note.textContent = rule["if"] ? fill(W.matches, CF.count(s, at)) : "";
    }
    function typed() { clearTimeout(timer); timer = setTimeout(function () { timer = null; if (card && shown.kind === "rule") apply(); }, 400); }
    function changed() { draw(); apply(); }
    function field(o, name, label) {
      var input = h("input", { type: "text", "class": "sh-q-in", value: o[name] || "", placeholder: label, "aria-label": label });
      input.addEventListener("input", function () { o[name] = input.value; typed(); });
      return input;
    }
    function condRow(o, custom) {
      var n = CF.ARGS[o.op] || 0, pick = h("select", { "class": "kit-select", "aria-label": T.cfWhen }, CF.OPS.concat(custom ? ["custom"] : []).map(function (x) { return h("option", { value: x, text: T[CF.OPT[x]] }); }));
      pick.value = o.op;
      pick.addEventListener("change", function () { o.op = pick.value; changed(); var next = part.querySelector(".sh-q-in"); if (next) next.focus(); });
      return h("div", { "class": "sh-rp-cond" }, [pick, n >= 1 ? field(o, "a", T.cfValue) : null, n >= 2 ? h("span", { "class": "sh-muted", text: T.cfTo }) : null, n >= 2 ? field(o, "b", T.cfValue) : null]);
    }
    function colorRow(label, now, none, put) {
      var button = h("button", { type: "button", "class": "sh-b sh-rp-c", "aria-label": label, "aria-haspopup": "dialog" }, [h("i", { "class": "sh-pen", style: now ? "background:" + now : "" }), h("span", { text: now || none })]);
      button.addEventListener("click", function () { app.tools.colors(button, { label: label, now: now, none: none, write: function (value) {
        if (!app.trying) { put(value); return changed(); }
        var was = JSON.stringify(st);
        put(value); apply(); Object.assign(st, JSON.parse(was));
      } }); });
      return h("div", { "class": "sh-rp-row" }, [h("span", { text: label }), button]);
    }
    function heading(text) { return h("div", { "class": "sh-rp-l", text: text }); }
    function draw() {
      kinds.replaceChildren.apply(kinds, [["hl", T.cfHighlight], ["scale", T.cfScale], ["bar", W.bar]].map(function (x) { return h("button", { type: "button", role: "radio", "aria-checked": String(st.kind === x[0]), text: x[1], onclick: function () { st.kind = x[0]; changed(); } }); }));
      part.replaceChildren();
      if (st.kind === "bar") return part.append(colorRow(W.barColor, st.bar, W.bar, function (value) { st.bar = value || "#5aa2e6"; }));
      if (st.kind === "scale") {
        part.append(h("div", { "class": "sh-rp-looks" }, CF.SCALES.map(function (stops) {
          var name = stops.join(" → ");
          return h("button", { type: "button", "class": "sh-rp-grad", "aria-pressed": String(name === st.scale.join(" → ")), title: name, "aria-label": name, style: "background:linear-gradient(90deg," + stops.join(",") + ")", onclick: function () { st.scale = stops.slice(); changed(); } });
        })), colorRow(T.cfLow, st.scale[0], T.cfLow, function (value) { st.scale[0] = value || "#ffffff"; }),
          colorRow(T.cfMid, st.scale.length === 3 ? st.scale[1] : null, T.cfNoColor, function (value) { st.scale = [st.scale[0]].concat(value ? [value] : [], [st.scale[st.scale.length - 1]]); }),
          colorRow(T.cfHigh, st.scale[st.scale.length - 1], T.cfHigh, function (value) { st.scale[st.scale.length - 1] = value || "#57bb8a"; }));
        return;
      }
      part.append(heading(T.cfWhen), condRow(st, true));
      if (st.op === "custom") {
        var formula = h("textarea", { "class": "sh-q-in sh-rp-fx", rows: 2, spellcheck: "false", placeholder: "=" + first + ">10", "aria-label": T.cfFormula });
        formula.value = st.formula;
        formula.addEventListener("input", function () { st.formula = formula.value; typed(); });
        part.append(formula);
      } else if (st.and) {
        var R = rangeOf() || R0, end = Math.min(Math.max(app.used(s).c, R.c2, st.and.col), app.MAXC - 1), cols = h("select", { "class": "kit-select", "aria-label": T.cfAndCol });
        for (var c = 0; c <= end; c++) { var name = CF.colName(s, c, R); cols.appendChild(h("option", { value: String(c), text: colName(c) + (name ? " · " + name : "") })); }
        cols.value = String(st.and.col);
        cols.addEventListener("change", function () { st.and.col = +cols.value; apply(); });
        part.append(h("div", { "class": "sh-rp-and" }, [h("span", { "class": "sh-rp-l", text: T.cfAndCol }), cols, iconButton("close", T.cfNoAnd, function () { st.and = null; changed(); })]), condRow(st.and, false));
      } else part.append(h("button", { type: "button", "class": "sh-flt-add", html: app.plusLabel(T.cfAddAnd), onclick: function () { st.and = { col: Math.min((rangeOf() || R0).c2 + 1, app.MAXC - 1), op: "filled", a: "", b: "" }; changed(); } }));
      part.append(heading(T.cfFormat), h("div", { "class": "sh-rp-looks" }, CF.LOOKS.map(function (x) {
        var look = x[1], on = ["bg", "fg", "bold", "strike"].every(function (k) { return (look[k] || null) === (st.look[k] || null); });
        return h("button", { type: "button", "class": "sh-rp-look", "aria-pressed": String(on), text: T[x[0]], style: (look.bg ? "background:" + look.bg + ";" : "") + (look.fg ? "color:" + look.fg + ";" : "") + (look.bold ? "font-weight:700;" : "") + (look.strike ? "text-decoration:line-through;" : ""),
          onclick: function () { st.look = { bg: look.bg || null, fg: look.fg || null, bold: !!look.bold, strike: !!look.strike }; changed(); } });
      })), colorRow(T.cfFill, st.look.bg, T.cfNoColor, function (value) { st.look.bg = value; }), colorRow(T.cfText, st.look.fg, T.cfNoColor, function (value) { st.look.fg = value; }),
        h("div", { "class": "sh-rp-row" }, [["bold", T.cfBold], ["strike", T.cfStrike]].map(function (x) { return h("button", { type: "button", "class": "kit-btn", title: x[1], "aria-label": x[1], "aria-pressed": String(!!st.look[x[0]]), html: kit.icon(x[0]), onclick: function () { st.look[x[0]] = !st.look[x[0]]; changed(); } }); })));
    }
    var fromSelection = iconButton("sh-search", T.cfUseSel, function () { rangeIn.value = rangeName(app.selBox()); apply(); });
    rangeIn.addEventListener("input", typed);
    body.append(h("div", { "class": "sh-rp-rng" }, [rangeIn, fromSelection]), kinds, part, note, h("button", { type: "button", "class": "sh-b sh-rp-del", html: kit.icon("trash") + "<span>" + kit.esc(T.cfDelete) + "</span>", onclick: function () { clearTimeout(timer); var at = s.rules.indexOf(last); if (at >= 0) remove(at); else rules(); } }));
    open("rule", old.bar ? W.bar : CF.titleOf(s, old), body, function () { rules(); });
    shown.leave = function () { if (timer) apply(); };
    draw(); apply();
    focusFirst(".sh-seg button[aria-checked=true]");
  }

  // ---- the custom sort: up to three columns, for this person only
  function sort() {
    var s = S(), views = app.views, end = views.dataEnd(s);
    if (app.preview) return;
    if (views.hdrRow(s) < 0) { s._fon = true; app.redraw(); }
    var header = views.hdrRow(s), levels = (s._sort || []).map(function (x) { return { c: views.columnOf(s, x.ck), desc: x.desc }; }).filter(function (x) { return x.c >= 0; });
    if (!levels.length) levels = [{ c: Math.max(end.c1, Math.min(app.sc, end.c)), desc: false }];
    var list = h("div", { "class": "sh-sorts" });
    function put() { views.sortBy(levels); }
    function draw() {
      list.replaceChildren.apply(list, levels.map(function (level, i) {
        var label = i ? W.then : W.by, col = h("select", { "class": "kit-select", "aria-label": label }), dir = h("select", { "class": "kit-select", "aria-label": T.sort }, [h("option", { value: "", text: W.asc }), h("option", { value: "1", text: W.desc })]);
        for (var c = end.c1; c <= end.c; c++) col.appendChild(h("option", { value: String(c), text: views.shown(s, header, c) || colName(c) }));
        col.value = String(level.c); dir.value = level.desc ? "1" : "";
        col.addEventListener("change", function () { level.c = +col.value; put(); });
        dir.addEventListener("change", function () { level.desc = !!dir.value; put(); });
        return h("div", { "class": "sh-sort-l" }, [h("small", { text: label }), col, dir, levels.length > 1 ? iconButton("close", W.dropLevel, function () { levels.splice(i, 1); put(); draw(); }) : null]);
      }));
      more.hidden = levels.length >= 3 || levels.length > end.c - end.c1;
    }
    var more = h("button", { type: "button", "class": "sh-flt-add", html: app.plusLabel(W.addLevel), onclick: function () {
      for (var c = end.c1; levels.some(function (x) { return x.c === c; }); c++);
      levels.push({ c: c, desc: false }); put(); draw();
    } });
    open("sort", W.sortTitle, h("div", { "class": "sh-card-b" }, [h("p", { "class": "sh-muted", text: W.forYou }), list, more,
      h("button", { type: "button", "class": "sh-b", text: W.clearSort, onclick: function () { views.sortBy([]); close(); app.grid.focus(); } })]));
    shown.sig = s.id;
    draw(); put();
    focusFirst("select");
  }

  // ---- the version history; an earlier version is looked at in the grid, its bar in the toolbar's place
  var bar = h("div", { "class": "dc-pill sh-preview", role: "status", "data-comment-keep": "", hidden: true });
  document.body.appendChild(bar);
  function history() {
    var s = app.book[app.cur], body = h("div", { "class": "sh-card-b" }, [h("p", { "class": "sh-muted", text: W.loading })]);
    open("history", W.history, body);
    shown.sig = s.id;
    var mine = shown;
    app.snaps(s).then(function (list) {
      if (shown !== mine) return;
      function row(text, by, current, run) {
        return h("button", { type: "button", "class": "sh-snap", "aria-pressed": String(current), onclick: function (e) { [].forEach.call(body.children, function (b) { b.setAttribute("aria-pressed", String(b === e.currentTarget)); }); run(); } }, [h("span", { text: text }), h("small", { text: by })]);
      }
      body.replaceChildren(row(W.current, "", !app.preview, function () { app.closePreview(); }));
      list.slice(0, 50).forEach(function (x) {
        var who = x.by === "hermes" ? T.byH : x.by === "restore" ? T.byRestore : x.by === "start" ? "" : T.byYou;
        body.appendChild(row(kit.date(x.at, true), who, !!app.preview && app.preview.snap === x.n, function () { app.showPreview(s, x); }));
      });
      if (!list.length) body.appendChild(h("p", { "class": "sh-muted", text: W.none }));
      body.firstChild.focus();
    }).catch(function (e) { if (shown === mine) close(); kit.toast(String(e && e.message || e), 0, "error"); });
  }
  /** The bar under a version looked at (at: when it was; null: none is). */
  function previewBar(at, restore) {
    bar.hidden = !at;
    if (!at) { if (shown && shown.kind === "history" && card.querySelector(".sh-snap")) [].forEach.call(card.querySelectorAll(".sh-snap"), function (b, i) { b.setAttribute("aria-pressed", String(i === 0)); }); return; }
    bar.replaceChildren(h("span", { text: kit.date(at, true) + " · " + W.viewOnly }), h("button", { type: "button", "class": "sh-b", text: W.back, onclick: function () { app.closePreview(); app.grid.focus(); } }),
      h("button", { type: "button", "class": "sh-b pri", text: W.restore, onclick: restore }));
  }
  /** The sheet in view or its rules changed: the list follows, a card about another sheet closes. */
  function sync() {
    if (!card) return;
    var s = S();
    if (shown.live) { if (shown.live.sig() !== shown.sig) shown.live.run(); }
    else if (shown.kind === "rules") { if (shown.sig !== sigOf(s)) { var held = card.contains(document.activeElement); rules(); if (!held) app.grid.focus(); } }
    else if (shown.kind === "rule" ? !s.rules.length : shown.sig !== s.id) close();
  }
  return { open: open, rules: rules, sort: sort, history: history, close: close, leave: leave, sync: sync, previewBar: previewBar };
};
