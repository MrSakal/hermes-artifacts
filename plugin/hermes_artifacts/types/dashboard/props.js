/* hermes-artifacts Dashboard: the Properties card.
 *
 * Nothing selected: the look of the whole dashboard, worn as a draft until Save (or until the card closes) and dropped
 * by Cancel. A tile of the layout selected: its fields, each written at once (undo takes it back). A card of an
 * index.html: only Hermes can change what it shows.
 *
 * window.dashProps(page) -> { draw() }. page (dashboard.js): { T, words, el (the card), card (card.js's parts), editor,
 *   design (design.js), spec(), sources(), close(), dropFilter(param), askLook(name), look: { now(), draft(), preview(change),
 *   keep(), drop() } }. */
(function () {
  "use strict";
  var kit = window.kit, h = kit.h, LOGIC = window.dashLogic;
  var AGGREGATIONS = ["sum", "avg", "min", "max", "count", "countDistinct", "first", "last"];
  var FORMATS = ["int", "number", "number:2", "compact", "percent", "percent100", "currency:EUR", "currency:USD", "currency:HUF", "date", "month", "datetime", "text"];

  window.dashProps = function (page) {
    var T = page.T, WORDS = page.words, card = page.card, editor = page.editor, el = page.el;

    // ------------------------------------------------------------------ fields of a tile
    /** What was changed is the tile drawn in the card then, whatever is selected by now. */
    function put(owner, key, value) {
      if (value === "" || value == null) delete owner[key]; else owner[key] = value;
      editor.changedBlock();
    }
    function textField(owner, key, label, placeholder) {
      return card.rawField(owner[key], placeholder, function (value) { put(owner, key, value); }, label);
    }
    function textRow(owner, key, label, placeholder) { return card.row(label, textField(owner, key, label, placeholder)); }
    /** choices: [[value, label]]; "" (the first) takes the key off. */
    function menuRow(owner, key, label, choices, pick) {
      return card.row(label, menu(owner[key] == null ? "" : String(owner[key]), label, choices, pick || function (value) { put(owner, key, value); }));
    }
    function menu(value, label, choices, pick) {
      return card.menuField(label, value, choices.map(function (c) { return { value: c[0], label: c[1] }; }), pick);
    }
    function same(names) { return names.map(function (name) { return [name, name]; }); }
    function limitRow(block) {
      return card.row(T.limit, card.numField("limit", { value: block.limit ? String(block.limit) : "", unit: "", ph: T.allRows, label: T.limit, step: 1, write: function (value) {
        var rows = Math.floor(parseFloat(value));
        put(block, "limit", rows > 0 ? rows : null);
        return rows > 0 ? String(rows) : "";
      } }));
    }
    function sortRow(block, columns) {
      return menuRow(block, "sort", T.sort, [["", T.asGiven]].concat(columns.reduce(function (all, column) {
        return all.concat([[column, column + " ↑"], ["-" + column, column + " ↓"]]);
      }, [])));
    }
    function formatChoices() { return [["", T.auto]].concat(FORMATS.map(function (f) { return [f, T.formats[f]]; })); }
    function aggChoices(none) { return (none ? [["", none]] : []).concat(AGGREGATIONS.map(function (a) { return [a, T.aggs[a]]; })); }
    function widthRow(block) {
      return card.row(WORDS.width, menu(LOGIC.widthOf(block), WORDS.width, [["half", T.half], ["full", T.full]], function (value) { LOGIC.setWidth(block, value); editor.changedBlock(); }));
    }
    function checkRow(label, on, write) {
      var box = h("input", { type: "checkbox", checked: on });
      box.addEventListener("change", function () { write(box.checked); });
      return card.row(label, box);
    }
    function sourceRow(block, kind, sources) {
      return menuRow(block, "source", T.source, sources.filter(function (s) { return s.columns.length || s.id === block.source; }).map(function (s) { return [s.id, s.title]; }), function (id) {
        LOGIC.setSource(block, kind, sources.filter(function (s) { return s.id === id; })[0]);
        editor.changedBlock();
      });
    }
    function sourceOf(block, sources) { return sources.filter(function (s) { return s.id === block.source; })[0] || { columns: [], rows: [] }; }
    function columnsOf(block, sources) { return sourceOf(block, sources).columns; }
    /** A section's +: the columns it does not have yet. */
    function addBtn(label, columns, add) {
      var button = card.iconBtn("plus", label, columns.length ? function () {
        kit.menu(button, columns.map(function (column) { return { label: column, onClick: function () { add(column); } }; }));
      } : null);
      return button;
    }
    function without(list, index) { return list.filter(function (x, i) { return i !== index; }); }

    /** The tile's summary: one its fields cannot give (the sum of names) leaves them out, and says so. */
    function aggRow(block, key, choices, from) {
      return menuRow(block, "agg", T.agg, choices, function (agg) {
        var usable = usableFor(block, agg, from), fields = [].concat(block[key]), kept = fields.filter(function (f) { return usable.indexOf(f) >= 0; });
        if (!usable.length) { kit.toast(T.noNumbers, 0, "error"); return; }
        if (kept.length < fields.length) kit.toast(T.notNumbers.replace("{s}", function () { return fields.filter(function (f) { return kept.indexOf(f) < 0; }).join(", "); }));
        if (!kept.length) kept = [usable[0]];
        block[key] = kept.length === 1 ? kept[0] : kept;
        put(block, "agg", agg);
      });
    }
    /** A figure's first or last value may be a word; a chart draws numbers only. */
    function usableFor(block, agg, from) {
      return LOGIC.valueColumns(from.columns, from.rows, !block.type && (!agg || agg === "first" || agg === "last") ? "count" : agg);
    }

    // ------------------------------------------------------------------ each kind of tile
    function chartSections(block, sources) {
      var from = sourceOf(block, sources), columns = from.columns, series = [].concat(block.y == null ? [] : block.y), usable = usableFor(block, block.agg, from);
      function setSeries(next) { block.y = next.length === 1 ? next[0] : next; editor.changedBlock(); }
      var seriesRows = series.map(function (column, i) {
        var controls = [menu(column, T.series + " " + (i + 1), same(columns.filter(function (c) { return c === column || usable.indexOf(c) >= 0; })), function (next) { var all = series.slice(); all[i] = next; setSeries(all); })];
        if (series.length > 1) {
          var labels = block.labels || {};
          controls.push(card.rawField(labels[column], column, function (value) {
            block.labels = Object.assign({}, block.labels);
            put(block.labels, column, value);
          }, T.label + ": " + column), card.iconBtn("minus", WORDS.remove + ": " + column, function () { setSeries(without(series, i)); }));
        }
        return card.row(i ? "" : T.yAxis, controls);
      });
      var more = usable.filter(function (column) { return series.indexOf(column) < 0 && column !== block.x; });
      return [card.section(T.chart, [textRow(block, "title", T.title), textRow(block, "note", T.note),
        menuRow(block, "kind", T.kind, ["bar", "line", "area", "hbar", "donut"].map(function (k) { return [k, T.kinds[k]]; })), LOGIC.widthOf(block) && editor.hasWidth() ? widthRow(block) : null]),
        card.section(T.dataOf, [sourceRow(block, "chart", sources), menuRow(block, "x", T.xAxis, same(columns))].concat(seriesRows, [
          aggRow(block, "y", aggChoices(T.aggNone), from), sortRow(block, [block.x].concat(series)), limitRow(block)]),
          { add: block.kind === "donut" ? null : addBtn(T.addSeries, more, function (column) { setSeries(series.concat([column])); }) }),
        card.section(T.format, [menuRow(block, "format", T.values, formatChoices()), menuRow(block, "xFormat", T.xLabels, formatChoices())])];
    }
    function figureSections(block, sources) {
      var from = sourceOf(block, sources), usable = usableFor(block, block.agg, from);
      return [card.section(T.kpi, [textRow(block, "label", T.label, block.field), textRow(block, "unit", T.unit), textRow(block, "note", T.note), menuRow(block, "format", T.format, formatChoices())]),
        card.section(T.dataOf, [sourceRow(block, "kpi", sources), menuRow(block, "field", T.field, same(from.columns.filter(function (c) { return c === block.field || usable.indexOf(c) >= 0; }))),
          aggRow(block, "field", aggChoices(T.aggs.first).filter(function (c) { return c[0] !== "first"; }), from)])];
    }
    function tableSections(block, sources) {
      var columns = columnsOf(block, sources), shown = block.columns || [];
      function setColumns(next) { block.columns = next; editor.changedBlock(); }
      return [card.section(T.table, [textRow(block, "title", T.title), textRow(block, "note", T.note), editor.hasWidth() ? widthRow(block) : null, checkRow(T.search, !!block.search, function (on) { put(block, "search", on || null); })]),
        card.section(T.dataOf, [sourceRow(block, "table", sources), sortRow(block, columns), limitRow(block)]),
        card.section(T.columns, shown.map(function (column, i) {
          return h("div", { "class": "dash-column" }, [textField(column, "label", T.label + ": " + column.field, column.field),
            menu(column.format || "", T.format + ": " + column.field, formatChoices(), function (value) { put(column, "format", value); }),
            card.iconBtn("minus", WORDS.remove + ": " + column.field, shown.length > 1 ? function () { setColumns(without(shown, i)); } : null)]);
        }), { add: addBtn(T.addColumn, columns.filter(function (c) { return !shown.some(function (s) { return s.field === c; }); }), function (c) { setColumns(shown.concat([{ field: c }])); }) })];
    }
    function filterSections(block) {
      var items = block.items || [], add = card.iconBtn("plus", T.addFilter, function () { kit.menu(add, editor.filterItems()); });
      return [card.section(T.filter, items.map(function (filter, i) {
        return card.row(filter.param, [textField(filter, "label", T.label + ": " + filter.param, filter.param), card.iconBtn("minus", WORDS.remove + ": " + filter.param, items.length > 1 ? function () {
          block.items = without(items, i);
          page.dropFilter(filter);
          editor.changedBlock();
        } : editor.deleteTile)]);
      }).concat([checkRow(T.resetButton, block.reset !== false, function (on) { put(block, "reset", on ? null : false); })]), { add: add })];
    }
    /** A row of tiles: each of them, to select. */
    function rowSection(block) {
      return card.section(T.inRow, (block.type === "grid" ? [menuRow(block, "columns", T.columns, same(["1", "2", "3", "4"]), function (value) { put(block, "columns", +value); })] : [])
        .concat((block.items || []).map(function (item, i) {
          return h("button", { type: "button", "class": "dc-orow", text: item.title || item.label || item.field || item.type || "", onclick: function () { editor.selectIn(i); } });
        })));
    }
    function tileSections() {
      var block = editor.block(), sources = page.sources();
      if (editor.isCard()) {
        var ask = kit.labelled(kit.button(WORDS.ask, "sparkle", editor.ask, WORDS.ask), WORDS.ask);
        return [card.section(T.card, [h("p", { "class": "dash-hint", text: T.byPage }), ask])];
      }
      if (block.type === "chart") return chartSections(block, sources);
      if (block.type === "table") return tableSections(block, sources);
      if (block.type === "filters") return filterSections(block);
      if (block.type === "header") return [card.section(T.header, [textRow(block, "title", T.title, kit.content.title), textRow(block, "subtitle", T.subtitle)])];
      if (block.type === "text") return [card.section(WORDS.text, [h("p", { "class": "dash-hint", text: T.textHint }), editor.hasWidth() ? widthRow(block) : null])];
      if (block.type === "kpis" || block.type === "grid") return [rowSection(block)];
      return figureSections(block, sources);
    }

    // ------------------------------------------------------------------ the look of the whole dashboard
    function lookSections() {
      var look = page.look, recorded = look.now(), now = page.design.current(recorded), drawn = getComputedStyle(document.getElementById("dash-main"));
      var name = recorded && recorded.system && recorded.system.name ? String(recorded.system.name) : recorded && (page.design.whole(recorded.light) || page.design.whole(recorded.dark)) ? T.lookCustom : T.lookDefault;
      function pick(key, label, choices) {
        return card.row(label, menu(now[key], label, (now[key] === "" ? [["", T.asRecorded]] : []).concat(choices), function (value) { var change = {}; change[key] = value; if (value) look.preview(change); }));
      }
      var ground = drawn.getPropertyValue("--color-bg").trim(), adjusted = page.design.adjusted(recorded);
      function swatches() {
        return h("span", { "class": "dash-swatches", "aria-hidden": "true" }, [1, 2, 3, 4].map(function (i) {
          return h("span", { style: "background:" + drawn.getPropertyValue("--chart-" + i).trim() });
        }));
      }
      function action(label, run, cls) { var b = kit.labelled(kit.button(label, "", run, label), label); b.classList.add(cls); return b; }
      var charts = pick("charts", T.chartColors, same(Object.keys(page.design.LOOKS)));
      charts.querySelector(".dc-dd").prepend(swatches());
      var system = h("button", { type: "button", "class": "dash-system", title: T.lookChange, disabled: !window.hermes.send, onclick: function () { page.askLook(name); } }, [
        h("span", { "class": "dash-system-look", "aria-hidden": "true", text: "Aa", style: "font-family:" + drawn.getPropertyValue("--font-display") }),
        h("span", { "class": "dash-system-name" }, [h("b", { text: name }), adjusted ? h("span", { text: T.adjusted }) : null]), swatches(),
        window.hermes.send ? h("span", { "class": "dash-system-more", html: kit.icon("caretRight") }) : null]);
      return [card.section(T.system, [system]), card.section(T.style, [
        charts,
        card.row(T.pageColor, card.colorField("ground", "ground", { value: ground, label: T.pageColor, write: function (value, live) { look.preview({ ground: value }, live); } })),
        pick("font", WORDS.font, [["default", T.fontDefault], ["serif", T.fontSerif], ["mono", T.fontMono]]),
        card.row(T.corners, card.numField("corners", { value: now.corners == null ? "" : now.corners + "px", ph: T.asRecorded, label: T.corners, write: function (value) {
          var corners = parseFloat(value);
          if (isFinite(corners)) look.preview({ corners: corners });
          return isFinite(corners) ? Math.max(0, Math.min(32, Math.round(corners))) + "px" : "";
        } })),
        pick("size", T.textSize, [["small", T.sizeSmall], ["default", T.sizeDefault], ["large", T.sizeLarge]])],
        { add: adjusted ? action(T.resetAll, function () { look.preview({ reset: true }); }, "dash-reset") : null }),
        look.draft() ? h("div", { "class": "dash-savebar" }, [action(T.cancel, look.drop, "dash-cancel"), action(T.save, look.keep, "dash-save")]) : null];
    }

    // ------------------------------------------------------------------ the card
    var body = h("div", { "class": "dc-pbody" });
    el.append(h("div", { "class": "src-head" }, [h("b", { text: T.props }), card.iconBtn("close", T.close, page.close)]), body);
    var pressing = false, due = false, shownFor = null;
    function drawNow() {
      due = false;
      if (el.hidden) return;
      var tile = editor.tile(), about = tile ? tile.getAttribute("data-dash-tile") : "";
      if (about !== shownFor) body.scrollTop = 0;
      shownFor = about;
      kit.keepFocus(el, function () { body.replaceChildren.apply(body, (tile ? tileSections() : lookSections()).filter(Boolean)); });
    }
    /** Drawn again after what the change came with: the focus that moves on, the press whose click is still to come. */
    function draw() {
      if (due) return;
      due = true;
      setTimeout(function () { if (!pressing) drawNow(); }, 0);
    }
    el.addEventListener("pointerdown", function () { pressing = true; }, true);
    ["pointerup", "pointercancel"].forEach(function (type) {
      window.addEventListener(type, function () { if (!pressing) return; pressing = false; if (due) setTimeout(drawNow, 0); }, true);
    });
    return { draw: draw };
  };
})();
