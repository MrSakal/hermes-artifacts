/* The doc's chips: the calendar of a date, the options of a dropdown (one set per name, shared by the whole doc), and
 * the emoji ":" offers.
 *
 * window.docChips(doc) -> {calendar, day, presets, colorOf, emoji} */
(function () {
  "use strict";
  var PALETTE = ["gray", "blue", "green", "yellow", "orange", "red", "purple"]; // by option order: not started, under way, done…
  // The ready-made sets; their colours hold while a set begins with exactly these options.
  var PRESETS = {
    en: [["Status", ["Not started", "In progress", "Blocked", "Done"], ["gray", "blue", "red", "green"]],
      ["Priority", ["Low", "Medium", "High"], ["gray", "yellow", "red"]], ["Yes or no", ["Yes", "No"], ["green", "red"]]],
    hu: [["Állapot", ["Nincs elkezdve", "Folyamatban", "Elakadt", "Kész"], ["gray", "blue", "red", "green"]],
      ["Fontosság", ["Alacsony", "Közepes", "Magas"], ["gray", "yellow", "red"]], ["Igen vagy nem", ["Igen", "Nem"], ["green", "red"]]]
  };
  // shortcut: the common ones; the full emoji list is ~150 KB, worth it only if people ask for more
  var EMOJI = ("smile 😄 grin 😁 joy 😂 wink 😉 blush 😊 heart_eyes 😍 thinking 🤔 neutral_face 😐 confused 😕 cry 😢 sob 😭 angry 😠 scream 😱 sunglasses 😎 tada 🎉 party 🥳 sleeping 😴 " +
    "thumbsup 👍 thumbsdown 👎 clap 👏 wave 👋 pray 🙏 muscle 💪 point_right 👉 ok_hand 👌 raised_hands 🙌 eyes 👀 heart ❤️ broken_heart 💔 fire 🔥 star ⭐ sparkles ✨ zap ⚡ sun ☀️ cloud ☁️ rain 🌧️ snow ❄️ " +
    "check ✅ cross ❌ warning ⚠️ question ❓ exclamation ❗ info ℹ️ stop 🛑 construction 🚧 red_circle 🔴 yellow_circle 🟡 green_circle 🟢 blue_circle 🔵 " +
    "rocket 🚀 bulb 💡 book 📖 memo 📝 pushpin 📌 paperclip 📎 calendar 📅 clock 🕒 hourglass ⏳ chart 📊 up 📈 down 📉 money 💰 key 🔑 lock 🔒 mail ✉️ phone 📞 computer 💻 gear ⚙️ hammer 🔨 wrench 🔧 " +
    "house 🏠 office 🏢 truck 🚚 car 🚗 airplane ✈️ coffee ☕ pizza 🍕 beer 🍺 cake 🎂 tree 🌳 flower 🌸 dog 🐶 cat 🐱 bug 🐛 trophy 🏆 medal 🏅 target 🎯 flag 🚩 gift 🎁 bell 🔔").split(" ");

  window.docChips = function (doc) {
    var T = doc.T, h = doc.h, kit = doc.kit, lang = doc.lang;
    var presets = PRESETS[lang] || PRESETS.en;

    /** The colour of option `value` among `options`. */
    function colorOf(options, value) {
      var i = options.indexOf(value), own = null;
      [].concat(PRESETS.en, PRESETS.hu).forEach(function (set) { if (i < set[1].length && set[1].join("\n") === options.slice(0, set[1].length).join("\n")) own = set[2]; });
      return value ? (own || PALETTE)[Math.max(0, i) % (own || PALETTE).length] : "gray";
    }
    /** ":name" -> the emoji whose names hold it, those beginning with it first. */
    function emoji(query) {
      var out = [];
      for (var i = 0; i < EMOJI.length; i += 2) if (("_" + EMOJI[i]).indexOf("_" + query) >= 0) out.push({ k: EMOJI[i], sign: EMOJI[i + 1], label: ":" + EMOJI[i] + ":", text: EMOJI[i + 1] });
      return out.sort(function (a, b) { return a.k.indexOf(query) - b.k.indexOf(query); });
    }

    // Days are kept as "YYYY-MM-DD" and counted at noon, so no clock change moves one.
    function dateOf(day) { var p = day.split("-"); return new Date(+p[0], +p[1] - 1, +p[2], 12); }
    function dayOf(date) { return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0"); }
    function plus(day, days) { var d = dateOf(day); d.setDate(d.getDate() + days); return dayOf(d); }
    function plusMonths(day, months) {
      var d = dateOf(day), date = d.getDate();
      d.setDate(1); d.setMonth(d.getMonth() + months);
      d.setDate(Math.min(date, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
      return dayOf(d);
    }
    var info = {}; try { var locale = new Intl.Locale(doc.locale); info = (locale.getWeekInfo ? locale.getWeekInfo() : locale.weekInfo) || {}; } catch (e) { /* an old engine: weeks begin on Monday */ }
    var firstDay = info.firstDay || 1;

    /** A month to pick a day from; pick(day) gets it, leave() when it is left without one. The keys: arrows a day or a week,
     *  Page Up and Down a month, Enter picks, Escape leaves. */
    function calendar(chosen, pick, leave) {
      var at = chosen, today = dayOf(new Date()), el = h("div", { "class": "doc-cal", role: "dialog", "aria-label": T.date });
      function draw(focus) {
        var first = dateOf(at.slice(0, 8) + "01"), start = plus(dayOf(first), -((first.getDay() - firstDay + 7) % 7)), rows = [];
        rows.push(h("tr", {}, [0, 1, 2, 3, 4, 5, 6].map(function (i) { return h("th", { scope: "col", text: dateOf(plus(start, i)).toLocaleDateString(doc.locale, { weekday: "short" }) }); })));
        for (var week = 0; week < 6; week++) rows.push(h("tr", {}, [0, 1, 2, 3, 4, 5, 6].map(function (i) {
          var day = plus(start, week * 7 + i);
          return h("td", {}, [h("button", { type: "button", tabindex: day === at ? "0" : "-1", "data-day": day, "aria-current": day === today ? "date" : null, "aria-pressed": String(day === chosen),
            "aria-label": dateOf(day).toLocaleDateString(doc.locale, { dateStyle: "full" }), "class": day.slice(0, 7) === at.slice(0, 7) ? "" : "is-out", text: String(+day.slice(8)), onclick: function () { pick(day); } })]);
        })));
        el.replaceChildren(h("div", { "class": "doc-cal-head" }, [kit.button("", "prev", function () { go(plusMonths(at, -1)); }, T.monthBefore),
          h("b", { "aria-live": "polite", text: dateOf(at).toLocaleDateString(doc.locale, { year: "numeric", month: "long" }) }), kit.button("", "next", function () { go(plusMonths(at, 1)); }, T.monthAfter)]), h("table", { role: "grid" }, rows));
        if (focus) el.querySelector('[data-day="' + at + '"]').focus();
      }
      function go(day) { at = day; draw(true); }
      el.addEventListener("keydown", function (e) {
        var days = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key], months = { PageUp: -1, PageDown: 1 }[e.key];
        e.stopPropagation();
        if (e.key === "Escape") { e.preventDefault(); leave(); }
        else if ((days || months) && e.target.hasAttribute("data-day")) { e.preventDefault(); go(days ? plus(at, days) : plusMonths(at, months)); }
      });
      draw(false);
      return { el: el, focus: function () { el.querySelector('[data-day="' + at + '"]').focus(); } };
    }
    return { calendar: calendar, day: function (days) { return plus(dayOf(new Date()), days); }, presets: presets, colorOf: colorOf, emoji: emoji };
  };
})();
