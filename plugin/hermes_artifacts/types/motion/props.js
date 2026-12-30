/* Motion's Properties, docked beside the film. Properties: the scene on show, or the one picked: its name, words, length, speed,
 * transition and ends, what was changed on its things; a line, a drawn thing or an added text or shape picked: its look, place and
 * time. Media: the pictures and videos given to the film. Tweaks: the scene's movement. Theme: the look of the whole film (colours, palette, fonts, design system). Every field is
 * written at once to the page's records (undo takes it back); the ↺ beside a changed one takes only that one back.
 *
 * window.motionProps(page) -> { draw(), tab(), show(tab), rename() }. page (motion.js): { T, words, el (the card), card (card.js's parts), editor,
 *   stage, frame, title, custom(), building(), scene(), scenes(), sceneOf(id), goScene(i), changedByHand(), resetAll(), setRecut(key, change),
 *   tryMotion(key, change), setMotion(key, change), moveEverywhere(key), clipsOut(), items, removeItem(id), setItemTimes(id, from, to), nameOfItem(item), now(),
 *   film: { colors(), palettes(), setColors(values, palette), fonts(), setFont(slot, id), system(), facts() }, turned() (another tab is shown),
 *   retypedFrom(text), retyping(shown, line), layers(), saveLayers(layers), lookKeys, places(text), ask(anchor, system), close() }. */
(function () {
  "use strict";
  var kit = window.kit, h = kit.h, LINES = window.motionLines;

  window.motionProps = function (page) {
    var T = page.T, WORDS = page.words, card = page.card, editor = page.editor, el = page.el;
    function hint(text) { return h("p", { "class": "mo-hint", text: text }); }
    function resetBtn(label, run) {
      return h("button", { type: "button", "class": "dc-reset", title: WORDS.reset + ": " + label, "aria-label": WORDS.reset + ": " + label, html: kit.icon("undo"), onclick: run });
    }
    /** A row whose ↺ is there once changed. */
    function row(label, control, changed, reset) {
      var made = card.row(label, control);
      if (changed) made.appendChild(resetBtn(label, reset));
      return made;
    }

    // ------------------------------------------------------------------ the words of a scene, each in a field
    /** Typed in a field, the words change on the picture with every letter; the field in use outlines its line there, and
     *  the line selected there has its field marked. */
    function wordsField(line, number) {
      var shown = LINES.text(line), was = page.retypedFrom(shown);
      var field = h("input", { type: "text", value: shown, spellcheck: "false", "aria-label": T.words + " " + number });
      field.addEventListener("focus", function () { editor.point(line); });
      field.addEventListener("input", function () {
        if (!editor.typing() || editor.typing().field !== field) editor.startTyping(line, field, page.retyping(shown, line));
        editor.typed(field.value);
      });
      field.addEventListener("blur", function () {
        editor.point(null);
        if (editor.typing() && editor.typing().field === field) editor.stopTyping();
        if (!field.value.trim()) field.value = shown; // a line is taken off the picture by Hidden, never by no words
      });
      card.fieldKeys(field, function () {
        field.value = shown;
        if (editor.typing() && editor.typing().field === field) editor.typed(shown);
      });
      return h("div", { "class": "mo-wordrow" + (editor.thing() === line ? " is-on" : "") }, [field, was != null ? resetBtn(T.words + " " + number, function () {
        editor.startTyping(line, field, page.retyping(shown, line)); editor.typed(was); editor.stopTyping();
      }) : null]);
    }
    function wordSections(root) {
      var seen = {}, lines = LINES.of(root).filter(function (line) {
        var text = LINES.text(line);
        if (seen[text] && editor.thing() !== line) return false; // the same words are one entry: retyped once, everywhere
        return (seen[text] = true);
      });
      var here = lines.filter(function (line) { return LINES.shows(line, page.frame) || line === editor.thing(); });
      var others = lines.filter(function (line) { return here.indexOf(line) < 0; });
      function numbered(line) { return wordsField(line, lines.indexOf(line) + 1); }
      var elsewhere = others.length ? card.section(T.elsewhere + " " + others.length, function () { return others.map(numbered); }, { fold: "elsewhere", open: true }) : null;
      if (elsewhere) elsewhere.classList.add("mo-under");
      return [lines.length ? card.section(T.words, function () { return here.length ? here.map(numbered) : [hint(T.noWordsNow)]; }, { fold: "words", open: true }) : null, elsewhere];
    }

    // ------------------------------------------------------------------ a scene
    function speedField(sc) {
      // against its own length: 0.5× twice as long, 1× as made, 2× half as long; the length typed to something else shows what it comes to
      var speed = 1 / sc.rate, choices = [0.5, 1, 2].map(function (times) { return { value: times, shown: kit.num(times) + "×", label: kit.num(times) + "×  " + kit.num((sc.to - sc.from) / times, 1) + " " + T.s }; });
      var now = choices.filter(function (choice) { return Math.abs(speed - choice.value) < 0.01; })[0];
      return card.menuField(T.speed, now ? now.value : kit.num(speed, 2) + "×", choices, function (times) { page.setRecut(sc.clip, { dur: times === 1 ? null : sc.dur / times }); });
    }
    /** A number of seconds typed; write(seconds) once it is one (false: not a value for it), else what was there stays. */
    function secondsField(label, seconds, write, title) {
      var shown = kit.num(seconds, 2), refused = false, field = card.rawField(shown, "", function (value) {
        var typed = kit.parseNum(value);
        refused = !(typed >= 0) || write(typed) === false;
      }, label);
      field.addEventListener("change", function () { if (refused) field.value = shown; }); // not while it is typed: a value begun is none yet
      field.inputMode = "decimal";
      if (title) field.title = title;
      return card.withUnit(field, T.s);
    }
    /** Where a scene begins and ends in itself, in seconds as played: what is before and after is skipped, not deleted. */
    function edgeRow(sc, label, edge) {
      var played = sc.pdur / (sc.to - sc.from), whole = edge === "from" ? 0 : sc.dur;
      function put(seconds) { var change = {}; change[edge] = seconds; page.setRecut(sc.clip, change); }
      return row(label, secondsField(label, sc[edge] * played, function (typed) { put(typed / played); }, T.skipHint), Math.abs(sc[edge] - whole) > 0.005, function () { put(whole); });
    }
    function transitionRow(sc) {
      return row(T.transition, card.menuField(T.transition, sc.transition, Object.keys(T.transitions).map(function (kind) { return { value: kind, label: T.transitions[kind] }; }),
        function (kind) { page.setRecut(sc.clip, { transition: kind }); }), sc.transition, function () { page.setRecut(sc.clip, { transition: null }); });
    }
    /** Easing, push in, shake: seen on the picture as a slider is dragged, written (and the scene played) once it is let go. */
    function movementSection(sc) {
      var motion = sc.motion || {}, alike = page.scenes().every(function (other) { return JSON.stringify(other.motion || {}) === JSON.stringify(motion); });
      function only(key, value) { var change = {}; change[key] = value; return change; }
      var rows = [["ease", T.ease, T.original], ["push", T.pushIn, T.none], ["shake", T.shake, T.none]].map(function (kind) {
        var key = kind[0], label = kind[1], said = h("span", { "class": "mo-amount" });
        var slider = card.slider({ min: "0", max: "100", step: "5", value: String(motion[key] || 0), "aria-label": label });
        function say() {
          said.textContent = +slider.value ? T.amounts[Math.min(2, Math.floor(+slider.value / 34))] : kind[2];
          slider.setAttribute("aria-valuetext", said.textContent + (+slider.value ? ", " + slider.value + "%" : ""));
        }
        slider.addEventListener("input", function () { say(); page.tryMotion(sc.clip, only(key, +slider.value)); });
        slider.addEventListener("change", function () { page.setMotion(sc.clip, only(key, +slider.value)); });
        say();
        return row(label, [slider, said], motion[key], function () { page.setMotion(sc.clip, only(key, 0)); });
      });
      if (page.scenes().length > 1) {
        var everywhere = kit.labelled(kit.button(T.everywhere, "", function () { page.moveEverywhere(sc.clip); }, T.everywhere), T.everywhere);
        everywhere.classList.add("dc-wide");
        everywhere.disabled = alike;
        rows.push(everywhere);
      }
      return card.section(T.movement, rows, { fold: "movement", open: true });
    }
    function sceneSections(sc) {
      var least = kit.num((sc.to - sc.from) / 2, 2), most = kit.num((sc.to - sc.from) * 3, 2);
      return wordSections(sc.el).concat([card.section(T.timing, [
        row(T.length, secondsField(T.length, sc.pdur, function (seconds) { return seconds > 0 && page.setRecut(sc.clip, { length: seconds }); }, least + "–" + most + " " + T.s), sc.recut.dur, function () { page.setRecut(sc.clip, { dur: null }); }),
        card.row(T.speed, speedField(sc)), sc.index ? transitionRow(sc) : null, edgeRow(sc, T.starts, "from"), edgeRow(sc, T.ends, "to")], { fold: "timing", open: true }), changedThings(sc)]);
    }
    /** What was changed by hand on the scene's things: a hidden one can't be clicked on the picture to have it back. */
    function changedThings(sc) {
      var names = { ink: WORDS.color, fill: WORDS.color, svgfill: WORDS.color, svgstroke: WORDS.color, px: WORDS.size, weight: WORDS.weight, hidden: T.hidden };
      var layers = page.layers().filter(function (layer) { return layer && String(layer.id).replace(/-\d+\/.*$/, "") === sc.id; });
      return layers.length ? card.section(T.layersH, layers.map(function (layer) {
        var what = page.lookKeys.filter(function (key) { return layer[key]; }).map(function (key) { return names[key] || key; });
        var label = layer.label || String(layer.id).split("/")[1];
        return h("div", { "class": "mo-changed" }, [h("span", { title: label, text: label + " · " + what.filter(function (w, i) { return what.indexOf(w) === i; }).join(", ") }),
          resetBtn(label, function () { page.saveLayers(page.layers().filter(function (other) { return other !== layer && other.id !== layer.id; })); })]);
      })) : null;
    }

    // ------------------------------------------------------------------ a line or a drawn thing
    function thingSections(node) {
      var isLine = LINES.isLine(node), sc = page.scene(), root = page.custom() ? page.stage : sc.el;
      if (page.custom()) return wordSections(root);
      var look = editor.lookOf(node), entry = look.entry, rows = [];
      function drop(key) { return function () { look.put(key, null, null); }; }
      if (look.color) rows.push(row(WORDS.color, card.colorField(look.color, "", { value: kit.isClear(look.paint) ? "transparent" : window.kitCard.hex(look.paint), label: WORDS.color, write: editor.putColor }),
        entry[look.color], drop(look.color)));
      if (look.text) {
        var size = Math.round(parseFloat(look.drawn.fontSize)), weight = Math.round((parseInt(look.drawn.fontWeight, 10) || 400) / 100) * 100;
        rows.push(row(WORDS.size, card.numField("px", { value: size + "px", label: WORDS.size, write: function (value) {
          var px = Math.round(parseFloat(value));
          if (!(px > 0)) return size + "px";
          px = Math.max(6, Math.min(600, px));
          look.put("px", size, px);
          return px + "px";
        } }), entry.px, drop("px")));
        rows.push(row(WORDS.weight, card.menuField(WORDS.weight, String(weight), WORDS.weightNames.map(function (name, i) { return { value: String((i + 1) * 100), label: name }; }),
          function (value) { look.put("weight", weight, +value); }), entry.weight, drop("weight")));
      }
      var hidden = h("input", { type: "checkbox", checked: !!(entry.hidden && entry.hidden.v === 1) });
      hidden.addEventListener("change", function () { look.put("hidden", 0, hidden.checked ? 1 : null); });
      rows.push(card.row(T.hidden, hidden));
      if (isLine) { var count = page.places(LINES.text(node)); if (count > 1) rows.unshift(hint(T.places.replace("{n}", count))); }
      return [card.section(isLine ? WORDS.text : T.thing, rows, { add: look.changed.length ? card.iconBtn("undo", T.resetThing, look.reset) : null })].concat(isLine ? wordSections(root) : []);
    }

    // ------------------------------------------------------------------ a text or a shape put on the film by hand
    function itemSections(item) {
      var items = page.items, isText = item.kind === "text", isLine = items.isLine(item), rows = [];
      function change(values, live) { items.change(item.id, values, live); }
      function lockRow() {
        var box = h("input", { type: "checkbox", checked: item.locked });
        box.addEventListener("change", function () { change({ locked: box.checked ? 1 : null }); });
        return card.row(T.locked, box);
      }
      if (item.locked) return [card.section(T.kinds[item.kind], [hint(page.nameOfItem(item)), lockRow()])];
      function percent(label, key, value, least, letter) {
        return card.numField(key, { value: kit.num(value, 1) + "%", unit: "%", label: label, letter: letter, write: function (typed) {
          var next = kit.parseNum(String(typed).replace("%", "")), values = {};
          if (!isFinite(next) || next < least) return kit.num(value, 1) + "%";
          if (key === "x" || key === "y") {
            items.move(item.id, key === "x" ? next : item.x, key === "y" ? next : item.y);
            return kit.num(items.get(item.id)[key], 1) + "%";
          }
          values[key] = Math.round((item[key] < 0 && (key === "w" || key === "h") ? -next : next) * 100) / 100;
          change(values);
          return kit.num(next, 1) + "%";
        } });
      }
      function pixels(label, key, least, most) {
        return card.row(label, card.numField(key, { value: Math.round(item[key]) + "px", label: label, write: function (typed) {
          var next = Math.round(parseFloat(typed)), values = {};
          if (!isFinite(next)) return Math.round(item[key]) + "px";
          values[key] = next = Math.max(least, Math.min(most, next));
          change(values);
          return next + "px";
        } }));
      }
      var paint = items.paintOf(item);
      if (!items.isMedia(item)) rows.push(row(WORDS.color, card.colorField("color", "", { value: paint.toLowerCase(), label: WORDS.color, write: editor.putColor }), item.color, function () { change({ color: null }); }));
      if (isText) {
        rows.push(card.row(WORDS.background, card.colorField("background", "", { value: item.background ? item.background.toLowerCase() : "transparent", label: WORDS.background, clearable: true, write: function (value, live) {
          change({ background: kit.isClear(value) ? null : window.kitColor.toHex(window.kitColor.parseColor(value)) }, live);
        } })), pixels(WORDS.size, "size", 6, 600), card.row(WORDS.weight, card.menuField(WORDS.weight, String(item.weight), WORDS.weightNames.map(function (name, i) { return { value: String((i + 1) * 100), label: name }; }),
          function (value) { change({ weight: +value }); })));
      }
      if (item.kind === "rectangle" || item.kind === "ellipse") {
        var outlined = h("input", { type: "checkbox", checked: item.outline });
        outlined.addEventListener("change", function () { change({ outline: outlined.checked ? 1 : null }); });
        rows.push(card.row(T.outline, outlined));
      }
      if (isLine || item.outline) rows.push(pixels(T.thickness, "size", 1, 200));
      if (item.kind === "rectangle" || (isText && item.background)) rows.push(pixels(WORDS.radius, "radius", 0, 1000));
      rows.push(card.row(WORDS.opacity, percent(WORDS.opacity, "opacity", item.opacity, 0)), lockRow());
      var actions = h("div", { "class": "mo-actions", role: "group", "aria-label": T.kinds[item.kind] }, [
        card.iconBtn("copy", T.duplicate, function () { editor.selectItem(items.duplicate(item.id)); }),
        card.iconBtn("front", T.front, function () { items.restack(item.id, 1); }), card.iconBtn("back", T.back, function () { items.restack(item.id, -1); }),
        card.iconBtn("trash", T.remove, function () { page.removeItem(item.id); })]);
      var box = items.boxOf(item);
      return [card.section(T.kinds[item.kind], [actions].concat(rows)),
        card.section(T.place, [card.row("X, Y", [percent("X", "x", item.x, -Infinity, "X"), percent("Y", "y", item.y, -Infinity, "Y")]),
          card.row(isText ? WORDS.width : WORDS.width + ", " + WORDS.height, [percent(WORDS.width, "w", box.w, isLine ? 0 : 0.5, "W"), isText ? null : percent(WORDS.height, "h", box.h, isLine ? 0 : 0.5, "H")])]),
        card.section(T.timing, [
          card.row(T.starts, secondsField(T.starts, item.from, function (from) { page.setItemTimes(item.id, from, from + item.to - item.from); })),
          card.row(T.ends, secondsField(T.ends, item.to, function (to) { page.setItemTimes(item.id, Math.min(item.from, Math.max(0, to - 0.1)), to); }))])];
    }
    /** What is not in the film: scenes hidden or deleted by hand, added things whose scene no longer plays. */
    function outSection() {
      var out = page.clipsOut().map(function (clip) { return { name: clip.name, back: function () { page.setRecut(clip.key, { out: null }); } }; })
        .concat(page.items.all().filter(function (item) { return item.lost; }).map(function (item) { return { name: page.nameOfItem(item), back: function () { page.items.change(item.id, page.items.spanAt(page.now(), page.now() + item.dur)); } }; }));
      return out.length ? card.section(T.out, out.map(function (gone) {
        return h("div", { "class": "mo-changed" }, [h("span", { title: gone.name, text: gone.name }), card.iconBtn("undo", T.putBack + ": " + gone.name, gone.back)]);
      })) : null;
    }

    // ------------------------------------------------------------------ the whole film
    var ROLE_ORDER = ["--ground", "--second", "--main", "--accent"]; // as they are listed: what is behind, the words on it, the drawing
    function inOrder(colors) { return colors.map(function (color, i) { return { color: color, nth: i, at: ROLE_ORDER.indexOf(color.name) }; }).sort(function (a, b) { return a.at - b.at || a.nth - b.nth; }); }
    function paletteBtn(palette) {
      return h("button", { type: "button", "class": "mo-pal", title: palette.label + " · " + palette.colors.join(" "), "aria-label": T.palette + ": " + palette.label, "aria-pressed": String(palette.on),
        onclick: function () { page.film.setColors(palette.colors, palette.index); } }, [
        h("span", { "class": "mo-sw" }, palette.colors.slice(0, 4).map(function (color) { return h("i", { style: "background:" + color }); })), h("span", { text: palette.label })]);
    }
    /** The faces a slot may wear, each a tile. shortcut: a face the film does not wear yet shows in its fallback; load them all once that is worth ten downloads. */
    function fontTiles(font) {
      return h("div", { "class": "mo-fonts", role: "radiogroup", "aria-label": font.label }, font.choices.map(function (choice) {
        var on = choice.value === font.value;
        return h("button", { type: "button", "class": "mo-font", role: "radio", "aria-checked": String(on), "aria-label": font.label + ": " + choice.label, onclick: function () { page.film.setFont(font.slot, choice.value || null); } }, [
          h("b", { text: "Aa", style: choice.stack ? "font-family:" + choice.stack : null }), h("span", { text: choice.label })]);
      }));
    }
    function filmSections() {
      var film = page.film, colors = film.colors(), system = film.system(), sections = [];
      function write(i) { return function (value, live) { var values = film.colors().map(function (c) { return c.v; }); values[i] = window.kitCard.hex(value); film.setColors(values, null, live); }; }
      var ground = colors.filter(function (color) { return color.name === "--ground"; })[0];
      if (colors.length) sections.push(card.section(WORDS.colors, inOrder(colors).map(function (listed) {
        var color = listed.color, name = color.name.replace(/^--/, ""), label = T.roles[name] || name;
        return row(label, card.colorField(color.name, "", { value: color.v.toLowerCase(), label: label, write: write(listed.nth), ground: name === "second" && ground ? ground.v : null, ratio: true }),
          color.v.toLowerCase() !== color.base.toLowerCase(), function () { write(listed.nth)(color.base); });
      }), { fold: "colors", open: true }), card.section(T.palette, [h("div", { "class": "mo-pals" }, film.palettes().map(paletteBtn))], { fold: "palette", open: true }));
      film.fonts().forEach(function (font) { sections.push(card.section(T.fonts + ": " + font.label, function () { return [fontTiles(font)]; }, { fold: "font " + font.slot, open: true })); });
      var change = system && window.hermes && window.hermes.askHere ? kit.labelled(kit.button(T.lookChange, "", function () { page.ask(system); }, T.lookChange), T.lookChange) : null;
      sections.push(card.section(T.film, [card.row(T.system, [h("span", { "class": "mo-system", text: system || T.none }), change]), hint(film.facts())]));
      return sections;
    }

    // ------------------------------------------------------------------ the pictures and videos given
    var given = []; // their names
    function readGiven() {
      page.media.list().then(function (names) { if (String(names) !== String(given)) { given = names; if (tab === "media") draw(); } }).catch(function () {});
    }
    function mediaSections() {
      readGiven();
      return [h("div", { "class": "mo-media" }, !given.length ? [hint(T.noMedia)] : [hint(T.mediaHint)].concat(given.map(function (name) {
        var kind = page.media.kindOf(name);
        return h("button", { type: "button", "class": "mo-given", title: name, html: kit.icon(kind === "video" ? "play" : "image") + "<span>" + kit.esc(name) + "</span>", onclick: function () { page.addMedia(kind, name); } });
      })))];
    }

    // ------------------------------------------------------------------ the card
    var tab = "props", renaming = false;
    var head = h("div"), body = h("div", { "class": "dc-pbody" });
    var resetAll = kit.labelled(kit.button(T.resetAll, "undo", page.resetAll, T.resetAll), T.resetAll), foot = h("div", { "class": "mo-pfoot", hidden: true }, [resetAll]);
    resetAll.classList.add("dc-wide");
    el.append(head, body, foot);
    var pressing = false, due = false, shownFor = null;
    function show(next) {
      if (next === tab) return;
      tab = next;
      drawNow(); page.turned();
    }
    /** The name of the scene in the head, typed over in its place; none: the one its code has. */
    function nameField(sc) {
      return card.rawField(sc.name, sc.codeName, function (value) { page.setRecut(sc.clip, { name: value }); }, T.name);
    }
    function aboutNow(item, sc) {
      if (item) return card.aboutRow(item.kind === "text" ? "text" : page.items.isMedia(item) ? "image" : "shape", T.kinds[item.kind], page.nameOfItem(item));
      if (!sc) return card.aboutRow("slide", T.film, page.title);
      var count = page.scenes().length;
      return card.aboutRow("slide", T.scene + " " + (sc.index + 1) + (T.of === "/" ? T.of : " " + T.of + " ") + count, nameField(sc), [
        { icon: "prev", label: T.prevScene, go: sc.index ? function () { page.goScene(sc.index - 1); } : null },
        { icon: "next", label: T.nextScene, go: sc.index < count - 1 ? function () { page.goScene(sc.index + 1); } : null }]);
    }
    function drawNow() {
      due = false;
      // the words typed in a field: it stays, the card follows once they are done (their end builds the film again)
      if (el.hidden || page.building() || (editor.typing() && editor.typing().field)) return;
      var tabs = [{ id: "props", label: T.props }, page.custom() ? null : { id: "tweaks", label: T.tweaks }, { id: "theme", label: T.theme }, page.media.can ? { id: "media", label: T.media } : null].filter(Boolean); // a film of one script has no scene to tweak
      if (page.custom() && tab === "tweaks") tab = "props";
      var thing = editor.thing(), item = page.items.get(editor.item()), sc = page.sceneOf(editor.scene()) || page.scene();
      var about = tab + " " + (tab === "theme" || tab === "media" ? "" : thing || (item ? item.id : sc ? sc.clip : "film")), another = about !== shownFor;
      if (another) body.scrollTop = 0;
      shownFor = about;
      kit.keepFocus(el, function () {
        head.replaceChildren.apply(head, [card.tabRow(tabs, tab, show, page.close)].concat(tab === "theme" || tab === "media" ? [] : [aboutNow(tab === "props" && item, sc)]));
        body.replaceChildren.apply(body, (tab === "theme" ? filmSections() : tab === "media" ? mediaSections() : tab === "tweaks" ? [sc && movementSection(sc)]
          : (thing ? thingSections(thing) : item ? itemSections(item) : sc ? sceneSections(sc) : wordSections(page.stage)).concat(outSection())).filter(Boolean));
      });
      foot.hidden = !page.changedByHand();
      if (renaming) { renaming = false; var name = head.querySelector("input"); if (name) { name.focus(); name.select(); } }
      var marked = body.querySelector(".mo-wordrow.is-on");
      if (marked && another) marked.scrollIntoView({ block: "nearest" });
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
    return { draw: draw, tab: function () { return tab; }, show: show,
      /** The scene's name ready to be typed over. */
      rename: function () { tab = "props"; renaming = true; draw(); } };
  };
})();
