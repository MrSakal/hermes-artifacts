/* The doc's own key combinations, those the block being typed in does not already take (doc.js): the kind of a line,
 * alignment, marks, notes, tabs, the way to the toolbar.
 *
 * window.docKeys(doc): doc is {can() -> may the text be changed, run: {name: function (argument)}}. */
(function () {
  "use strict";
  // by the key's place (e.code), so they are the same on every layout: [the combination, what runs, its argument]
  var KEYS = [
    ["Ctrl+Alt+Digit0", "turn", "text"], ["Ctrl+Alt+Digit1", "turn", "h1"], ["Ctrl+Alt+Digit2", "turn", "h2"], ["Ctrl+Alt+Digit3", "turn", "h3"],
    ["Ctrl+Shift+Digit7", "turn", "numbers"], ["Ctrl+Shift+Digit8", "turn", "bullets"], ["Ctrl+Shift+Digit9", "turn", "checklist"],
    ["Ctrl+Shift+KeyB", "turn", "quote"], ["Ctrl+Alt+KeyC", "turn", "code"],
    ["Ctrl+Shift+KeyL", "align", ""], ["Ctrl+Shift+KeyE", "align", "center"], ["Ctrl+Shift+KeyR", "align", "right"], ["Ctrl+Shift+KeyJ", "align", "justify"],
    ["Ctrl+Period", "mark", "sup"], ["Ctrl+Comma", "mark", "sub"], ["Ctrl+Backslash", "clear"],
    ["Ctrl+BracketRight", "indent", 1], ["Ctrl+BracketLeft", "indent", -1],
    ["Ctrl+Alt+KeyF", "footnote"], ["Ctrl+Alt+KeyM", "comment"], ["Ctrl+Quote", "ask"], ["F2", "rename"]
  ];
  var READING = [["Ctrl+Shift+PageDown", "tab", 1], ["Ctrl+Shift+PageUp", "tab", -1], ["Alt+F10", "toolbar"]]; // while viewing too

  function pressed(e) {
    return (e.ctrlKey || e.metaKey ? "Ctrl+" : "") + (e.altKey ? "Alt+" : "") + (e.shiftKey ? "Shift+" : "") + e.code;
  }
  window.docKeys = function (doc) {
    document.addEventListener("keydown", function (e) {
      if (e.defaultPrevented || e.isComposing) return;
      if (e.getModifierState && e.getModifierState("AltGraph")) return; // AltGr writes a character (~ and & on a Hungarian keyboard)
      if (e.target.closest && e.target.closest("input, textarea, select, .kit-menu, .doc-rmenu, .doc-dlg")) return;
      var combination = pressed(e);
      var found = READING.concat(doc.can() ? KEYS : []).find(function (key) { return key[0] === combination; });
      if (!found) return;
      e.preventDefault();
      doc.run[found[1]](found[2]);
    });
  };
})();
