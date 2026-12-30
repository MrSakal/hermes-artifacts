"""The board page's pure helpers (the block between ">>> pure" and "<<< pure" in types/board/board.js),
run under node: the link button keeps a line's marks, the B/I/list buttons, whether a cell being typed
in follows a read of its table. Also: the page's two string tables hold the same keys, the file parses,
and the behaviours fixed in the page that are plain to see in its source stay so."""

import json
import os
import shutil
import subprocess
import tempfile
import _tmp  # noqa: F401  (this run's temporary files go in one folder, removed at exit)
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BOARD = ROOT / "plugin" / "hermes_artifacts" / "types" / "board"
PAGE = BOARD / "board.js"
NODE = shutil.which("node")

SCRIPT = r"""
const fs = require('fs');
const src = fs.readFileSync(process.argv[2], 'utf8');
const G = require(process.argv[3]);
const a = src.indexOf('// >>> pure'), b = src.indexOf('// <<< pure');
if (a < 0 || b < a) throw new Error('the pure block is not marked in board.js');
const P = new Function(src.slice(a, b) + '\nreturn PURE;')();
const out = {};
function group(name, cases, run) {
  const fails = [];
  cases.forEach((c) => {
    let got;
    try { got = run(c); } catch (e) { got = 'THROW ' + (e && e.stack || e); }
    const want = c[c.length - 1];
    if (JSON.stringify(got) !== JSON.stringify(want)) fails.push([JSON.stringify(c.slice(0, -1)), JSON.stringify(got), JSON.stringify(want)]);
  });
  out[name] = { n: cases.length, fails };
}
const U = 'https://x.io';
// [a line, what the link button makes of it]
group('linkLine', [
  ['***Dia***', '[***Dia***](' + U + ')'],
  ['**Kiadás**', '[**Kiadás**](' + U + ')'],
  ['plain words', '[plain words](' + U + ')'],
  ['*a* and `c`', '[*a* and `c`](' + U + ')'],
  ['- **item**', '- [**item**](' + U + ')'],
  ['1. one', '1. [one](' + U + ')'],
  ['[old](https://o.io) **b**', '[old **b**](' + U + ')'],
  ['a [b] c', '[a b c](' + U + ')'],
  ['', ''], ['   ', '   '], ['- ', '- '],
], (c) => P.linkLine(U)(c[0]));
// the link made keeps every mark, as the export (geo.richLines) and measure read it
group('linkReads', [
  ['***Dia***', [[{ t: 'Dia', b: true, i: true, href: U }], ['Dia']]],
  ['**Kiadás** *now*', [[{ t: 'Kiadás', b: true, href: U }, { t: ' ', href: U }, { t: 'now', i: true, href: U }], ['Kiadás now']]],
], (c) => { const t = P.linkLine(U)(c[0]); return [G.richLines(t, 16).lines[0].runs, G.measure(t, 16).lines]; });
group('marks', [
  ['Dia', '**', '**Dia**'], ['**Dia**', '**', 'Dia'], ['***Dia***', '*', '**Dia**'], ['**Dia**', '*', '***Dia***'],
  ['- a\n- b', '**', '- **a**\n- **b**'], ['Ask **QA** first', '**', '**Ask QA first**'], ['a *b* **c**', '*', '*a b **c***'],
  ['a', '<u>', '<u>a</u>'], ['<u>a</u>', '<u>', 'a'], ['~~<u>a</u>~~', '<u>', '~~a~~'], ['a <u>b</u>', '<u>', '<u>a b</u>'], ['a', '~~', '~~a~~'],
], (c) => P.markText(c[0], c[1]));
// [the lines, the list wanted, the lines then]; what list lines are now
group('list', [['a\nb', '- ', '- a\n- b'], ['- a\n- b', '', 'a\nb'], ['- a\nb', '- ', '- a\n- b'], ['- a\n\n- b', '1. ', '1. a\n\n2. b'], ['1. a\n2. b', '- ', '- a\n- b']], (c) => P.listText(c[0], c[1]));
group('listKind', [['- a\n- b', '- '], ['1. a\n2. b', '1. '], ['- a\nb', ''], ['', '']], (c) => P.listKind(c[0]));
group('bare', [['**a** <u>b</u> ~~c~~ *d* `e`', 'a b c d e'], ['[**a**](https://x.io)', '[a](https://x.io)']], (c) => P.bare(c[0]));
// The ops for a new z-order, played as boards.py plays them (an op keeps its ids' order among themselves)
function played(order, ops) {
  ops.forEach((o) => { const set = order.filter((id) => o.ids.includes(id)), rest = order.filter((id) => !o.ids.includes(id)); order = o.to === 'front' ? rest.concat(set) : set.concat(rest); });
  return order.join('');
}
group('orderOps', ['abcde', 'bacde', 'abced', 'edcba', 'cabde', 'abdec', 'badce'].map((to) => [to, to]), (c) => played([...'abcde'], P.orderOps([...'abcde'], [...c[0]])));
group('plain', [['[**a**](https://x.io) *b* `c`', 'a b c'], ['[***Dia***](https://x.io)', 'Dia']], (c) => P.plain(c[0]));
// [rows, rows now, r, c, where the cell being typed in is now]
const AB = [['a', 'b'], ['c', 'd']];
group('cellAfter', [
  [AB, AB, 1, 1, { r: 1, c: 1 }], [AB, [['a', 'b'], ['c', 'x']], 1, 1, { r: 1, c: 1 }],
  [AB, [['n', ''], ['a', 'b'], ['c', 'd']], 1, 0, { r: 2, c: 0 }], [AB, [['a', 'b'], ['c', 'd'], ['e', 'f']], 1, 0, { r: 1, c: 0 }],
  [AB, [['a', 'b']], 1, 0, null], [AB, [['', 'a', 'b'], ['', 'c', 'd']], 1, 1, { r: 1, c: 2 }], [AB, [['b'], ['d']], 0, 0, null],
  [AB, null, 0, 0, null], [[['a'], ['b', 'c']], [['a'], ['b', 'c']], 0, 1, { r: 0, c: 1 }],
], (c) => P.cellAfter(c[0], c[1], c[2], c[3]));
// [then, now, {a added, r removed, c changed}]: a version against the board now
group('changesSince', [
  [[{ id: 'a', x: 0, y: 0 }], [{ y: 0, x: 0, id: 'a' }], { a: 0, r: 0, c: 0 }],
  [[{ id: 'a', x: 0 }, { id: 'b', x: 0 }], [{ id: 'a', x: 5 }, { id: 'c', x: 0 }], { a: 1, r: 1, c: 1 }],
  [[], [], { a: 0, r: 0, c: 0 }],
], (c) => P.changesSince(c[0], c[1]));

// every string table (pickLang({en: {...}, hu: {...}}, L)) holds the same keys in both languages
function keysIn(body) {
  const ks = [];
  body = body.replace(/"(?:[^"\\]|\\.)*"/g, '""');   // the words themselves (a "Esc: …" in one) are not keys
  let depth = 0, m;
  const re = /([{}])|(?:^|[\s,{])([A-Za-z_]\w*)\s*:/g;
  while ((m = re.exec(body))) { if (m[1] === '{') depth++; else if (m[1] === '}') depth--; else if (!depth) ks.push(m[2]); }
  return ks;
}
const tm = /pickLang\(\{\r?\n    en: \{([\s\S]*?)\r?\n    \},\r?\n    hu: \{([\s\S]*?)\r?\n    \}\r?\n  \}, L\)/.exec(src);
const en = tm ? keysIn(tm[1]) : [], hu = tm ? keysIn(tm[2]) : [];
out.strings = { found: !!tm, en: en.length, onlyEn: en.filter((k) => hu.indexOf(k) < 0), onlyHu: hu.filter((k) => en.indexOf(k) < 0) };
process.stdout.write(JSON.stringify(out));
"""


@unittest.skipUnless(NODE, "node is not installed")
class BoardPageTests(unittest.TestCase):
    maxDiff = None

    @classmethod
    def setUpClass(cls):
        fd, path = tempfile.mkstemp(suffix=".js")
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            fh.write(SCRIPT)
        try:
            r = subprocess.run([NODE, path, str(PAGE), str(BOARD / "geo.js")], capture_output=True, text=True, encoding="utf-8", timeout=120)
        finally:
            os.unlink(path)
        if r.returncode != 0:
            raise AssertionError("node failed:\n" + r.stderr[-4000:])
        cls.out = json.loads(r.stdout)
        cls.src = PAGE.read_text("utf-8")

    def check(self, name, at_least):
        g = self.out[name]
        self.assertEqual(g["fails"], [], name)
        self.assertGreaterEqual(g["n"], at_least, name)

    def test_node_check(self):
        for f in ("board.js", "geo.js"):
            r = subprocess.run([NODE, "--check", str(BOARD / f)], capture_output=True, text=True, timeout=60)
            self.assertEqual(r.returncode, 0, r.stderr)

    def test_the_link_button_keeps_bold_and_italic(self):
        self.check("linkLine", 11)
        self.check("linkReads", 2)
        self.check("plain", 2)

    def test_marks_and_lists(self):
        self.check("marks", 12)
        self.check("list", 5)
        self.check("listKind", 4)
        self.check("bare", 2)

    def test_a_new_z_order_plays_back(self):
        self.check("orderOps", 7)

    def test_a_cell_being_typed_in_survives_a_read_of_its_table(self):
        self.check("cellAfter", 9)
        # what made it drop: the server's copy of an item, its keys in its own order, was "changed"
        same = self.src[self.src.index("function same(a, b)"):self.src.index("function clamp(")]
        self.assertNotIn("JSON.stringify", same)

    def test_strings_in_both_languages(self):
        s = self.out["strings"]
        self.assertTrue(s["found"])
        self.assertGreater(s["en"], 100)
        self.assertEqual((s["onlyEn"], s["onlyHu"]), ([], []))

    def test_esc_ends_the_typing_and_keeps_the_words(self):
        src = self.src
        block = src[src.index("function startEdit(id, o)"):src.index("function edInput()")]
        self.assertIn("if (ed && ed.fresh && !ta.value.trim()) discardNew(); else endEdit();", block)   # a block, a section title
        cell = src[src.index("function editCell(id, r, c)"):src.index("function commitCell(e, it)")]
        self.assertNotIn("ta.value = ed.orig", cell)
        label = src[src.index("function editLabel(id)"):src.index("function commitLabel(e, a)")]
        self.assertNotIn("inp.value = ed.orig", label)
        end = src[src.index("function endEdit(cancel)"):src.index("function dropEdit()")]
        self.assertIn("if (cancel === true) e.ta.value = e.orig;", end)
        self.assertIn("if (cancel === true) text = was;", end)  # what it was: Hermes' text if it changed it meanwhile
        self.assertIn("var was = e.theirs != null ? e.theirs : e.orig;", end)

    def test_a_dot_only_clicked_makes_nothing(self):
        fin = self.src[self.src.index("// only a drag past DRAG makes something"):]
        fin = fin[:fin.index("placeholder(")]
        self.assertIn("if (!gg.far && dist(gg.s0, e) <= DRAG) break;", fin)

    def test_the_canvas_never_scrolls(self):
        css = (BOARD / "board.css").read_text("utf-8")
        for sel in (".bd {", ".bd-view {", ".bd-ui {"):
            rule = css[css.index("\n" + sel):]
            self.assertIn("overflow: clip;", rule[:rule.index("}")], sel)
        self.assertIn('world.addEventListener("focusin"', self.src)
        self.assertRegex(self.src, r'el\.addEventListener\("scroll", function \(\) \{ if \(el\.scrollTop \|\| el\.scrollLeft\)')

    def test_pen_lines_are_hit_6_screen_px_out(self):
        css = (BOARD / "board.css").read_text("utf-8")
        self.assertIn(".bd-pen .bd-ahit { stroke-width: calc(var(--bd-pw, 3px) + 12px * var(--bd-k, 1)); }", css)
        self.assertIn("stroke-width: max(14px, calc(12px * var(--bd-k, 1)));", css)

    def test_history_preview_counts_what_changed_since(self):
        self.check("changesSince", 3)
        self.assertIn("var since = changesSince(allItems, keep.items);", self.src)

    def test_the_host_gets_edit_commands_and_shortcuts(self):
        fn = self.src[self.src.index("function declareChrome()"):]
        fn = fn[:fn.index("\n  }\n")]
        self.assertIn('hm.chrome({ edit: ro ? [] : ["undo", "redo", "find"], view:', fn)
        # the host's Undo in a field being typed in: the field's own undo, as the person's own press
        self.assertIn('if (!e.isTrusted && mod && (lk === "z" || lk === "y") && typingIn(t))', self.src)
        self.assertEqual(self.src.count("declareChrome();"), 4)   # start, preview on and off, the snap to the grid toggled

    def test_view_only_select_all_selects_nothing(self):
        self.assertIn('else if (ro) return lk === "a";', self.src)

    def test_the_working_pill_goes_on_its_own(self):
        sheet_page = ROOT / "plugin" / "hermes_artifacts" / "types" / "sheet" / "sheet.js"
        for f, reads in ((PAGE, 2), (sheet_page, 1)):  # the sheet has one place that reads (readSince)
            src = f.read_text("utf-8")
            fn = src[src.index("function setHermes("):]
            fn = fn[:fn.index("\n  }\n")]
            self.assertIn("hermesTimer = setTimeout(function () { setHermes(false); }, kit.hermesWork.left() * 1000 + 500);", fn, f.name)
            self.assertIn("kit.hermesWork.seen(active, left, ago);", fn, f.name)  # every read through the run-aware rule
            self.assertIn("kit.hermesWork.change(function () { setHermes(); });", src, f.name)  # and every word from the host
            self.assertEqual(src.count("setHermes(r.hermes_active, r.hermes_left, r.hermes_ago)"), reads, f.name)
        self.assertEqual(sheet_page.read_text("utf-8").count("hm.sheet.read("), 1)


FLOW = [{"type": "text", "size": "title", "text": "Release flow"}, {"id": "dev", "type": "section", "text": "Development"},
        {"id": "a", "type": "box", "text": "Draft", "in": "dev"}, {"id": "b", "type": "box", "kind": "diamond", "text": "Review ok?", "in": "dev"},
        {"id": "c", "type": "box", "kind": "pill", "text": "Ship", "color": "blue"}, {"type": "arrow", "from": "a", "to": "b"},
        {"type": "arrow", "from": "b", "to": "c", "label": "yes"}, {"type": "note", "text": "Owner: Anna", "near": "c"},
        {"type": "note", "text": "Second note", "near": "c"}]
# the item's toolbar and the items it covers, by the board's own boxes on screen
CTX = """(() => {
  const ctx = document.querySelector('.bd-ctx'); if (!ctx || ctx.hidden) return null
  const r = ctx.getBoundingClientRect(), sel = new Set([...document.querySelectorAll('.bd-it.bd-sel')].map(e => e.getAttribute('data-id')))
  return [...document.querySelectorAll('.bd-it')].filter(e => !sel.has(e.getAttribute('data-id')) && !e.classList.contains('bd-arrow') && !e.classList.contains('bd-section'))
    .filter(e => { const b = e.getBoundingClientRect(); return b.width && r.left < b.right && b.left < r.right && r.top < b.bottom && b.top < r.bottom })
    .map(e => e.textContent.trim())
})()"""
BOXES = ("[...document.querySelectorAll('.bd-it')].filter(e => !e.classList.contains('bd-arrow') && !e.classList.contains('bd-section'))"
         ".map(e => { const b = e.getBoundingClientRect(); return [e.textContent.trim(), b.left, b.top, b.right, b.bottom] })")


PEN_GESTURE = """const drag = (pts) => api.frame('(() => { const v = document.querySelector(".bd-view"); const pts = ' + JSON.stringify(pts) + ';' +
  'const ev = (t, p) => v.dispatchEvent(new PointerEvent(t, { clientX: p[0], clientY: p[1], button: 0, buttons: 1, pointerId: 7, pointerType: "mouse", bubbles: true, cancelable: true }));' +
  'ev("pointerdown", pts[0]); pts.slice(1).forEach(p => ev("pointermove", p)); ev("pointerup", pts[pts.length - 1]); })()')
// the Pen tool and one of its pens (0 pen, 1 highlighter, 2 marker, 3 brush, 4 eraser), in either language
const mode = async (i) => {
  await api.frame('document.querySelector(".bd-tray").hidden && document.querySelectorAll(".bd-tools .bd-tb")[4].click()'); await api.sleep(150)
  await api.frame('document.querySelectorAll(".bd-tray .bd-tb")[' + i + '].click()'); await api.sleep(150)
}
const pens = 'document.querySelectorAll(".bd-pen").length'
"""


class BoardPenVariantsInTheBrowser(unittest.TestCase):
    """The Pen tool's highlighter makes a wide, see-through stroke; its eraser removes the strokes it crosses, undone as one step."""

    def test_highlighter_and_eraser(self):
        import sys
        sys.path.insert(0, str(ROOT / "tests"))
        import _browser as B
        if not B.AVAILABLE:
            self.skipTest("Chrome or node is not installed")
        from hermes_artifacts import store
        host = B.Host()
        try:
            aid = store.publish(title="Pens", type="board", files={"board.json": {"title": "Pens", "items": [
                {"type": "pen", "x": 0, "y": 0, "points": [0, 0, 300, 0]}, {"type": "box", "text": "Keep", "x": 0, "y": 200}]}})["id"]
            r = B.drive(f"await api.size(1000, 700); await api.go({json.dumps(host.url(aid))}, 800); await api.sleep(2000)\n" + PEN_GESTURE + """
              await mode(1)
              await drag([[300, 300], [350, 305], [420, 310], [500, 300]]); await api.sleep(300)
              const hl = await api.frame('document.querySelectorAll(".bd-pen.bd-hl").length')
              const count = await api.frame(pens)
              await mode(4)
              const line = await api.frame('(() => { const r = document.querySelector(".bd-pen:not(.bd-hl) .bd-pline").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })()')
              const hlAt = await api.frame('(() => { const r = document.querySelector(".bd-hl .bd-pline").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })()')
              await drag([[line[0], line[1] - 40], [line[0], line[1] + 40], [hlAt[0], hlAt[1] - 40], [hlAt[0], hlAt[1] + 40]]); await api.sleep(300)
              const erased = await api.frame(pens)
              const boxes = await api.frame('document.querySelectorAll(".bd-box").length')
              await api.frame('document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true, cancelable: true }))'); await api.sleep(300)
              return { hl, count, erased, boxes, undone: await api.frame(pens) }
            """)
        finally:
            host.close()
        self.assertIsNone(r.get("err"), r)
        self.assertEqual(r["out"], {"hl": 1, "count": 2, "erased": 0, "boxes": 1, "undone": 2})


class BoardInTheBrowser(unittest.TestCase):
    """Round 3: the item's toolbar sat over the notes beside it, and Duplicate put the copy on the original (+16/+16). The
    toolbar takes a spot that covers no item, the copy the nearest free spot."""

    def test_toolbar_and_copy(self):
        import sys
        sys.path.insert(0, str(ROOT / "tests"))
        import _browser as B
        if not B.AVAILABLE:
            self.skipTest("Chrome or node is not installed")
        from hermes_artifacts import store
        host = B.Host()
        try:
            out = {}
            for w in (400, 1000):
                aid = store.publish(title="Flow", type="board", files={"board.json": {"title": "Release flow", "items": FLOW}})["id"]
                r = B.drive(f"await api.size({w}, 760); await api.go({json.dumps(host.url(aid))}, 800); await api.sleep(2000)\n" + """
                  await api.clickIn('document.querySelector(".bd-it[data-id=c]")'); await api.sleep(400)
                  const covers = await api.frame(%s)
                  await api.key('F10', 'F10', 121, 8); await api.sleep(250)
                  await api.frame('[...document.querySelectorAll(".kit-menu button")].find(b => b.textContent.includes("Ctrl+D")).click()'); await api.sleep(500)
                  const boxes = await api.frame(%s)
                  return { covers, boxes }
                """ % (json.dumps(CTX), json.dumps(BOXES)))
                self.assertIsNone(r.get("err"), r)
                out[w] = r["out"]
        finally:
            host.close()
        for w, o in out.items():
            self.assertEqual(o["covers"], [], w)
            ships = [b for b in o["boxes"] if b[0] == "Ship"]
            self.assertEqual(len(ships), 2, (w, o["boxes"]))
            copy = ships[1]
            for b in o["boxes"]:
                if b is copy:
                    continue
                meet = copy[1] < b[3] - 1 and b[1] < copy[3] - 1 and copy[2] < b[4] - 1 and b[2] < copy[4] - 1
                self.assertFalse(meet, (w, "the copy is on", b[0]))


STAGE = [{"id": "sec", "type": "section", "text": "Release", "x": 0, "y": 0, "w": 620, "h": 360}, {"id": "a", "type": "box", "text": "Build", "x": 40, "y": 60, "w": 160, "h": 72},
         {"id": "b", "type": "box", "text": "Ready", "x": 280, "y": 60, "w": 160, "h": 72}, {"id": "t", "type": "text", "text": "A line of text", "x": 280, "y": 230},
         {"id": "tb", "type": "table", "x": 700, "y": 40, "rows": [["Step", "Who"], ["Build", "Ann"], ["Test", "Bob"]]}, {"id": "ab", "type": "arrow", "from": "a", "to": "b"}]
LOOK = r"""const key = async (k, code, vk, mods) => { await api.key(k, code, vk, mods); await api.sleep(120) }
const items = async () => (await fetch(BASE + '/hook/items').then(r => r.json())).items, one = async id => (await items()).find(x => x.id === id)
const at = id => api.frame('(() => { const r = document.querySelector(\'.bd-it[data-id="' + id + '"]\').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width, r.height] })()')
const click = async (id, n) => { const p = await at(id); await api.mouse(p[0], p[1], n); await api.sleep(400) }
const esc = () => key('Escape', 'Escape', 27), enter = async () => { await api.press('Enter', 'Enter', 13, '\r'); await api.sleep(200) }
const bar = () => api.frame('[...document.querySelectorAll(".bd-ctx button")].filter(b => !b.hidden).map(b => b.getAttribute("aria-label").replace(/ \\(.*/, ""))')
const menu = async () => { await key('F10', 'F10', 121, 8); return api.frame('[...document.querySelectorAll(".kit-menu button")].map(b => b.textContent.replace(/(?<=.)(Ctrl|Shift|Delete|Enter|\\]|\\[|›).*/, "").trim())') }
const pickOpen = async words => { await api.frame('[...document.querySelectorAll(".kit-menu button")].find(b => b.textContent.startsWith(' + JSON.stringify(words) + ')).click()'); await api.sleep(200) }
const pick = async words => { await menu(); await pickOpen(words) }
const saved = () => api.sleep(700)
"""


class BoardUseInTheBrowser(unittest.TestCase):
    """The page as a person uses it, by the mouse and by the keys alone: the toolbars and menus per kind, connecting, moving
    and sizing by the keys, a shape turned into text, find and replace, the restore's second press."""

    @classmethod
    def setUpClass(cls):
        import sys
        sys.path.insert(0, str(ROOT / "tests"))
        import _browser as B
        if not B.AVAILABLE:
            raise unittest.SkipTest("Chrome or node is not installed")
        cls.B, cls.host = B, B.Host()
        cls.addClassCleanup(cls.host.close)

    def use(self, script):
        from hermes_artifacts import boards, store
        aid = store.publish(title="Stage", type="board", files={"board.json": {"title": "Stage", "items": STAGE}})["id"]
        self.host.hooks["items"] = lambda: boards.read(aid)
        url = self.host.url(aid, lang="en")
        r = self.B.drive(f"const BASE = 'http://127.0.0.1:{self.host.port}'; await api.size(1200, 800); await api.go({json.dumps(url)}, 2500);\n" + LOOK
                         + "await api.mouse(600, 560); await api.sleep(200)\n" + script)
        self.assertIsNone(r.get("err"), r)
        self.assertEqual(r["logs"], [])
        return r["out"]

    def test_toolbars_and_menus_per_kind(self):
        out = self.use("""
          const o = {}
          await click('a'); o.shape = await bar(); o.shapeMenu = await menu(); await esc()
          await click('t'); o.text = await bar()
          await click('tb'); o.table = await bar()
          await enter(); o.cell = await bar(); await esc()
          await key('a', 'KeyA', 65, 2); await key('L', 'KeyL', 76, 10); o.locked = await bar(); o.lockedMenu = await menu(); await esc(); await esc()
          await saved(); o.allLocked = (await items()).every(x => x.locked)
          o.emptyMenu = await menu()
          return o""")
        self.assertEqual(out["shape"], ["Shape", "Text size", "Bold", "Italic", "Underline", "More text styles", "Fill colour", "Border", "List", "Align text", "Link", "Lock", "Comment"])
        self.assertEqual(out["text"], ["Shape", "Text size", "Bold", "Italic", "Underline", "More text styles", "Colour", "List", "Align text", "Link", "Lock", "Comment"])
        self.assertEqual((out["table"], out["locked"]), (["Lock", "Comment"], ["Unlock", "Comment"]))
        self.assertEqual(out["cell"], ["Bold", "Italic", "Underline", "More text styles", "Link", "Comment"])
        self.assertEqual(out["shapeMenu"], ["Cut", "Copy", "Copy link to item", "Paste", "Paste to replace", "Duplicate", "Lock", "Move", "Resize…", "Connect to…", "Select more…",
                                            "Bring to front", "Send to back", "Comment", "Ask Hermes", "Delete"])
        self.assertTrue(out["allLocked"])
        self.assertNotIn("Delete", out["lockedMenu"])
        self.assertEqual(out["emptyMenu"][:3], ["Comment", "Paste", "Select all"])

    def test_the_keys_alone_make_connect_move_and_size(self):
        out = self.use("""
          const o = {}
          await key('r', 'KeyR', 82); await enter(); await api.type('One'); await key('Enter', 'Enter', 13, 2); await api.type('Two'); await key('Tab', 'Tab', 9); await saved()
          const made = (await items()).slice(-2); o.made = made.map(x => [x.type, x.kind, x.text]); const two = made[1].id
          await pick('Connect to'); await key('Tab', 'Tab', 9); await key('Tab', 'Tab', 9)
          o.target = await api.frame('document.querySelector(".bd-target").dataset.id'); await enter(); await saved()
          o.arrow = (await items()).pop(); o.arrow = [o.arrow.from === two, o.arrow.to]
          await click('a')
          await key('ArrowRight', 'ArrowRight', 39, 2); await key('ArrowRight', 'ArrowRight', 39, 2); await saved(); o.wide = (await one('a')).w
          await key('z', 'KeyZ', 90, 2); await saved(); o.narrow = (await one('a')).w
          await pick('Move'); await pickOpen('Within'); await key('ArrowRight', 'ArrowRight', 39); await esc(); await saved(); o.kept = (await one('a')).x
          await pick('Move'); await pickOpen('Within'); await key('ArrowRight', 'ArrowRight', 39); await enter(); await saved(); o.moved = (await one('a')).x
          o.stops = []
          for (let i = 0; i < 5; i++) { await key('F6', 'F6', 117); o.stops.push(await api.frame('(document.activeElement.closest(".bd-ctx,.bd-tools,.bd-top,.bd-comments") || document.activeElement).className.split(" ")[0]')) }
          return o""")
        self.assertEqual(out, {"made": [["box", "rect", "One"], ["box", "rect", "Two"]], "target": "a", "arrow": [True, "a"], "wide": 176, "narrow": 160, "kept": 40, "moved": 50,
                               "stops": ["bd-ctx", "bd-tools", "bd-top", "bd-comments", "bd-view"]})

    def test_connector_snaps_and_a_shape_turns_into_text_with_its_arrows(self):
        out = self.use("""
          const o = {}, b = await at('b'), t = await at('tb')
          await key('x', 'KeyX', 88); await api.drag(b[0] + b[2] / 2 - 4, b[1], t[0] - t[2] / 2 + 6, t[1]); await saved()
          const a = (await items()).pop(); o.arrow = [a.from, a.to, a.fromSide, a.toSide]
          await click('a'); await api.clickIn('document.querySelector(".bd-ctx .bd-cb")'); await api.clickIn('[...document.querySelectorAll(".bd-pop .bd-kind")].pop()'); await saved()
          o.text = [(await one('a')).type, (await one('ab')).from, (await items()).map(x => x.id).slice(0, 6).join()]
          await key('z', 'KeyZ', 90, 2); await saved(); o.back = [(await one('a')).type, (await one('ab')).from]
          return o""")
        self.assertEqual(out, {"arrow": ["b", "tb", "right", "left"], "text": ["text", "a", "sec,a,b,t,tb,ab"], "back": ["box", "a"]})

    def test_find_replaces_in_every_kind_as_one_step(self):
        out = self.use("""
          const o = {}
          await key('h', 'KeyH', 72, 2); await api.type('Build'); await api.sleep(300); o.found = await api.frame('document.querySelectorAll(".bd-found").length')
          await api.frame('document.querySelectorAll(".dc-find input")[1].focus()'); await api.type('Make')
          await api.frame('[...document.querySelectorAll(".dc-find button")].find(b => /all/i.test(b.textContent)).click()'); await saved()
          o.now = [(await one('a')).text, (await one('tb')).rows[1][0]]
          await esc(); await api.mouse(600, 560); await key('z', 'KeyZ', 90, 2); await saved(); o.undone = [(await one('a')).text, (await one('tb')).rows[1][0]]
          return o""")
        self.assertEqual(out, {"found": 2, "now": ["Make", "Make"], "undone": ["Build", "Build"]})

    def test_esc_keeps_the_words_and_only_an_empty_new_sticky_goes(self):
        out = self.use("""
          const o = {}, notes = async () => (await items()).filter(x => x.type === 'note').map(x => x.text)
          const sticky = async words => { await api.mouse(600, 640); await key('s', 'KeyS', 83); await api.mouse(640, 520); await api.sleep(300); if (words) await api.type(words); await esc(); await saved() }
          await sticky(''); o.empty = await notes()
          await sticky('Kept'); o.typed = await notes()
          await click('a', 2); await api.type(' it'); await esc(); await saved(); o.block = (await one('a')).text
          const cell = await api.frame('(() => { const r = document.querySelector(\\'.bd-it[data-id="tb"] [data-r="1"][data-c="0"]\\').getBoundingClientRect(); return [r.left + 10, r.top + 10] })()')
          await api.mouse(cell[0], cell[1], 2); await api.sleep(300); await api.type('Make'); await esc(); await saved(); o.cell = (await one('tb')).rows[1][0]
          await key('z', 'KeyZ', 90, 2); await saved(); o.undone = (await one('tb')).rows[1][0]
          return o""")
        self.assertEqual(out, {"empty": [], "typed": ["Kept"], "block": "Build it", "cell": "Make", "undone": "Build"})

    def test_the_timer_runs_pauses_and_ends_without_touching_the_board(self):
        out = self.use("""
          const o = {}, rev = async () => (await fetch(BASE + '/hook/items').then(r => r.json())).rev
          const tap = async label => { await api.frame(`document.querySelector('.bd-timer [aria-label="${label}"]').click()`); await api.sleep(150) }
          const open = async () => { await api.frame('document.querySelector(".bd-timerbtn").click()'); await api.sleep(200) }
          const time = () => api.frame('document.querySelector(".bd-timer output").textContent'), onBtn = () => api.frame('document.querySelector(".bd-timerbtn span").hidden ? "" : document.querySelector(".bd-timerbtn span").textContent')
          await api.frame('(() => { const real = window.setTimeout; window.__ticks = 0; window.setTimeout = function (run, ms) { if (run && run.name === "runClock") window.__ticks++; return real.apply(window, arguments) } })()')
          o.rev = await rev(); await open(); o.first = await time()
          await tap('One minute less'); await tap('One minute less'); await tap('One minute more'); await tap('One minute more'); await tap('One minute more'); o.set = await time()
          await api.sleep(1300); o.idle = await api.frame('window.__ticks')
          await tap('Start'); await api.sleep(2300); o.running = await time() < '06:00'; await api.mouse(600, 560); await api.sleep(200)
          o.closed = await api.frame('!document.querySelector(".bd-timer")'); o.shown = /^05:5/.test(await onBtn())
          await api.top('location.reload()'); await api.sleep(3500); o.reloaded = /^05:[45]/.test(await onBtn())
          await open(); await tap('Pause'); const held = await time(); await api.sleep(1300); o.paused = held === await time() && await onBtn() === ''
          await tap('Start'); await api.frame('(() => { const real = Date.now; Date.now = () => real() + 600000 })()'); await api.sleep(1300)
          o.toast = await api.top('__ops.filter(o => o.op === "notify" && JSON.stringify(o.args).includes("Time is up")).length'); o.after = [await time(), await onBtn()]
          o.same = await rev() === o.rev; delete o.rev
          return o""")
        self.assertEqual(out, {"first": "05:00", "set": "06:00", "idle": 0, "running": True, "closed": True, "shown": True, "reloaded": True, "paused": True,
                               "toast": 1, "after": ["06:00", ""], "same": True})

    def test_a_notes_words_start_top_left_and_a_dot_is_a_sticker(self):
        out = self.use("""
          const o = {}, gap = () => api.frame('(() => { const n = document.querySelector(".bd-note"), r = document.createRange(); r.selectNodeContents(n.querySelector(".bd-tx > div")); const a = n.getBoundingClientRect(), b = r.getBoundingClientRect(); return [b.left - a.left, b.top - a.top] })()')
          await key('s', 'KeyS', 83); await api.mouse(640, 520); await api.sleep(300); await api.type('Probe'); await esc(); await saved(); o.note = (await gap()).every(x => x < 30)
          await api.frame('[...document.querySelectorAll(".bd-ctx button")].find(b => /^Align/.test(b.title)).click()'); await api.sleep(200)
          await api.frame(`document.querySelector('.bd-pop [aria-label="Centre"]').click()`); await saved()
          o.align = (await items()).find(x => x.type === 'note').align
          await esc(); await esc(); await key('e', 'KeyE', 69); await api.frame('document.querySelector(".bd-stickdot").click()'); await saved()
          const dot = (await items()).find(x => x.kind === 'ellipse'); o.dot = [dot.w, dot.h, dot.color]
          return o""")
        self.assertEqual(out, {"note": True, "align": "center", "dot": [32, 32, "#e5484d"]})

    def test_restore_asks_first(self):
        out = self.use("""
          const o = {}
          await click('a'); await key('ArrowRight', 'ArrowRight', 39); await api.sleep(1500)
          await api.top('window.__post("view-command", { id: "history" })'); await api.sleep(600)
          const list = () => api.frame('[document.querySelector(".bd-hist b").textContent, ...[...document.querySelectorAll(".bd-snap")].map(b => b.getAttribute("aria-pressed")), document.querySelector(".bd-snap").textContent].join()')
          o.now = await list()
          await api.frame('[...document.querySelectorAll(".bd-snap")].pop().click()'); await api.sleep(600); o.then = await list()
          await api.frame('document.querySelector(".bd-banner .bd-pri").click()'); await api.sleep(200)
          o.focus = await api.frame('document.activeElement.textContent'); o.before = (await one('a')).x
          await api.frame('document.querySelector(".bd-pop .bd-pri").click()'); await api.sleep(900); o.after = (await one('a')).x; o.closed = await api.frame('!document.querySelector(".bd-hist")')
          return o""")
        self.assertEqual(out, {"now": "Version history,true,false,Current", "then": "Version history,false,true,Current", "focus": "Cancel", "before": 41, "after": 40, "closed": True})


if __name__ == "__main__":
    unittest.main()
