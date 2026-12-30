"""The type pages' chrome wears Hermes Desktop's own look: its icons (the codicons it draws its UI with, 16 units,
filled), shipped once in the kit with their licence notice, never a page's own stroke icons; its radii from the
kit's tokens. The owner saw our 24-unit stroke icons and pill-round palettes next to Hermes' own buttons."""

import json
import os
import re
import shutil
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TYPES = ROOT / "plugin" / "hermes_artifacts" / "types"
KIT = (TYPES / "_kit" / "kit.js").read_text(encoding="utf-8")
SPRITE = Path(os.environ.get("LOCALAPPDATA", "")) / "hermes/hermes-agent/apps/desktop/node_modules/@vscode/codicons/dist/codicon.svg"


def pages():
    for p in sorted(TYPES.rglob("*.js")):
        if "vendor" not in p.parts and p.parent.name != "_kit":
            yield p, p.read_text(encoding="utf-8")


def tables():
    """The kit's CODICON, DRAWN and ICONS tables, as node reads them."""
    a, b = KIT.index("  var CODICON = {"), KIT.index("  var TURN = ")
    js = KIT[a:b] + "\nprocess.stdout.write(JSON.stringify({ CODICON, DRAWN, ICONS }));"
    return json.loads(subprocess.run(["node", "-"], input=js, capture_output=True, text=True, check=True, encoding="utf-8").stdout)


@unittest.skipUnless(shutil.which("node"), "node is not installed")
class HermesIcons(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.t = tables()

    def test_every_name_is_a_codicon_or_one_drawn_in_its_style(self):
        for name, v in self.t["ICONS"].items():
            glyph, *turn = v.split(" ")
            table = self.t["DRAWN"] if glyph.startswith("*") else self.t["CODICON"]
            self.assertIn(glyph.lstrip("*"), table, name)
            self.assertTrue(not turn or turn[0] == "flip" or re.fullmatch(r"r-?\d+", turn[0]), name)
        used = {v.split(" ")[0] for v in self.t["ICONS"].values()}
        for k in self.t["CODICON"]:
            self.assertIn(k, used, f"codicon {k} shipped and never named")
        for k in self.t["DRAWN"]:
            self.assertIn("*" + k, used, f"drawn {k} shipped and never named")

    @unittest.skipUnless(SPRITE.is_file(), "Hermes Desktop's codicons are not installed here")
    def test_the_codicons_are_hermes_own_unchanged(self):
        svg = SPRITE.read_text(encoding="utf-8")
        for name, d in self.t["CODICON"].items():
            part = svg.split(f'id="{name}"', 1)[1]
            inner = part[part.index(">") + 1:part.index("</symbol>")]
            paths = re.findall(r'<path d="([^"]+)"/>', inner)
            want = "".join(paths) if paths and not re.sub(r'<path d="[^"]+"/>', "", inner) else inner
            self.assertIn(want, d, name)

    def test_their_licence_notice_is_beside_them(self):
        head = KIT[:KIT.index("  var CODICON = {")]
        self.assertIn("@vscode/codicons 0.0.45, (c) Microsoft Corporation, licensed under CC BY 4.0", head)
        self.assertIn("https://creativecommons.org/licenses/by/4.0/", head)

    def test_no_page_draws_or_adds_icons_of_its_own(self):
        stroke = re.compile(r'<svg[^>]*viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width')
        for p, s in pages():
            self.assertNotIn("addIcons", s, p.name)
            self.assertIsNone(stroke.search(s), f"{p.name}: a 24-unit stroke icon")

    def test_every_icon_a_page_names_is_there(self):
        names = set(self.t["ICONS"])
        has = lambda n: n in names or re.sub(r"^[a-z]+-", "", n) in names  # a type's own name, else the kit's
        calls = re.compile(r'(?:(?:kit\.icon|\bico|\bmicon|\bicon|\bsbtn|\bbtn|\bcbtn)\(|kit\.button\([^,()]*,)\s*"([A-Za-z][\w-]*)"\s*[,)]|\bicon: "([A-Za-z][\w-]*)"')
        for p, s in pages():
            prefix = {"board.js": "bd-", "model.js": "md-", "sheet.js": "sh-", "doc.js": "doc-", "links.js": "doc-", "tables.js": "doc-", "blocks.js": "doc-", "ds-page.js": "ds-"}.get(p.name, "")
            for m in calls.finditer(s):
                n = m.group(1) or m.group(2)
                self.assertTrue(has(n) or has(prefix + n), f"{p.name}: {n}")


# Each type's own chrome (its bars, palettes, groups, menus, buttons and fields): rules whose radius is Hermes', by
# the kit's tokens (--kit-r-icon 4 px, --kit-r-btn 2.5 px, --kit-r-sm/md/lg/xl its scale), never a number of its own.
CHROME = {
    "board/board.css": [".bd-tools", ".bd-tb", ".bd-tray", ".bd-top", ".bd-comments", ".bd-mode", ".bd-ctx", ".bd-pop", ".bd-kind", ".bd-linkin"],
    "sheet/sheet.css": [".sh-ac", ".sh-chart", ".sh-pop", ".sh-b", ".sh-chip", ".sh-chip-x", ".sh-seg", ".sh-agg",
                        ".sh-ddp", ".sh-rc", ".sh-fb", ".sh-flt-add", ".sh-flt-q", ".sh-who", ".sh-sw button",
                        ".sh-rc-sw", ".sh-card", ".sh-card select", ".sh-rp-look", ".sh-rp-grad", ".sh-cuts", ".sh-snap", ".sh-bdp button", ".sh-pen", ".sh-myview", ".sh-tabcaret"],
    "dashboard/dashboard.css": [".dash-err", ".src-ib", ".src-li", ".src-more", ".src-arg", ".src-modal-card", ".dash-ask", ".src-edit",
                                ".src-hist-row", ".dash-notice", ".dash-pill", ".dash-tools"],
    "design/design.css": [".dc-sbtn", ".dc-err", ".dc-crumbs", ".dc-tools", ".dc-code",
                          ".dc-color input[type=color]", ".dc-swatches button", ".dc-dsbadge"],
    "_kit/card.css": [".dc-card", ".dc-pill", ".dc-reset", ".dc-orow", ".dc-pop", ".dc-field", ".dc-dd", ".dc-colorbtn", ".dc-swi"],
    "slides/slides.css": [".sl-thumb", ".sl-tools", ".sl-pnext", ".sl-sec", ".sl-pill", ".sl-grip"],
    "model/model.css": [".md-pill", ".md-orow", ".md-ocaret", ".md-oeye", ".md-prob", ".md-tip", ".md-meas"],
    "motion/motion.css": [".mo-more", ".mo-choice", ".mo-pal", ".mo-seg", ".mo-pill", ".mo-tools"],
    "doc/doc.css": ["#doc-toc a", ".doc-selbar", ".doc-who"],
    "doc/editor.css": [".doc-gutter button", ".doc-sb", ".doc-rm-item", ".doc-card-ok", ".doc-src-done", ".doc-fold-more", ".doc-link-to", ".doc-cal td button", ".doc-dlg-in", ".doc-data-cell", ".doc-pill",
                       ".w-src"],
    "design-system/ds.css": [".ds-nav-i", ".ds-nav-search", ".ds-btn", ".ds-in", ".ds-ib", ".ds-cin", ".ds-pop", ".ds-fl-i", ".ds-editor", ".ds-banner",
                             ".ds-tag", ".ds-badge", ".ds-chip-t", ".ds-sw"],
}


def rules(css, selector):
    """The declarations of every rule whose selector list names this class exactly."""
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    for m in re.finditer(r"([^{}]+)\{([^{}]*)\}", css):
        if any(re.fullmatch(re.escape(selector) + r"(\[[^\]]*\]|:[\w-]+(\([^)]*\))?)*", x.strip()) for x in m.group(1).split(",")):
            yield m.group(1).strip(), m.group(2)


class MenuShortcuts(unittest.TestCase):
    def test_no_menu_bakes_its_shortcut_into_its_label(self):
        # R3-5: every type's menus show an item's keys one way, muted at its right (the kit's keys:), never "Copy  (Ctrl+C)"
        baked = re.compile(r'label:[^,}]*\+ "\s+\(|label: "[^"]*\s\((Ctrl|Shift|Alt)\+[^"]*\)"|\( [\]\[] \)')
        found = [f"{p.relative_to(TYPES)}:{i}" for p in TYPES.rglob("*.js") if "vendor" not in p.parts
                 for i, line in enumerate(p.read_text(encoding="utf-8").splitlines(), 1) if baked.search(line)]
        self.assertEqual(found, [])


PLUGIN = (ROOT / "plugin" / "desktop" / "plugin.js").read_text(encoding="utf-8")
FONT_CSS = SPRITE.parent / "codicon.css"


def host_icons():
    """plugin.js's ICONS: each name it draws by, and the codicon it is."""
    a = PLUGIN.index("const ICONS = {")
    return dict(re.findall(r"(\w+): '([a-z0-9-]+)'", PLUGIN[a:PLUGIN.index("}", a)]))


class HostLooksLikeHermes(unittest.TestCase):
    """The host's own chrome (the artifact's header, menus, gallery and cards, comments panel, popup chat) draws
    Hermes' codicons from the font Hermes' stylesheet already gives the page, at its sizes, with its radii. The
    owner saw our 24-unit stroke icons in the header beside the codicons of the type's toolbar."""

    def test_it_draws_hermes_codicons_and_no_stroke_icons(self):
        self.assertIsNone(re.search(r"viewBox: '0 0 24 24'|strokeWidth|strokeLinecap", PLUGIN))
        self.assertIn("className: `codicon codicon-${ICONS[name]", PLUGIN)

    @unittest.skipUnless(FONT_CSS.is_file(), "Hermes Desktop's codicons are not installed here")
    def test_every_icon_is_in_hermes_codicon_font(self):
        names = set(re.findall(r"\.codicon-([a-z0-9-]+):before", FONT_CSS.read_text(encoding="utf-8")))
        for k, v in host_icons().items():
            self.assertIn(v, names, k)

    def test_every_icon_is_named_and_every_name_is_there(self):
        icons = host_icons()
        a = PLUGIN.index("const ICONS = {")
        rest = PLUGIN[:a] + PLUGIN[PLUGIN.index("}", a):]
        for k in icons:
            self.assertTrue(f"'{k}'" in rest, f"{k} shipped and never named")
        for m in re.finditer(r"jsx\(Icon, \{ name: '(\w+)'|\bicon: '(\w+)'", PLUGIN):
            self.assertIn(m.group(1) or m.group(2), icons)
        for v in re.findall(r"\w+: '(\w+)'", PLUGIN[PLUGIN.index("const TYPE_ICON = {"):PLUGIN.index("const ICONS = {")]):
            self.assertIn(v, icons)

    def test_its_bar_glyphs_are_hermes_titlebar_size(self):
        # Hermes' titlebar draws its codicons at --titlebar-icon-size (13.9 px), a pane header's at 13 px
        # (right-sidebar/index.tsx); rows at 16 px
        self.assertIn("jsx(Icon, { name: icon, size: small ? 13 : 'var(--titlebar-icon-size, 14px)' })", PLUGIN)

    def test_its_radii_are_hermes(self):
        self.assertIn("const ICON_BTN = `rounded-[4px] ${FOCUS}`", PLUGIN)
        self.assertIn("const TEXT_BTN = `rounded-[2.5px] ${FOCUS}`", PLUGIN)
        # anything else: Hermes' scale (C.rSm..rXl from --radius-scalar) or fully round
        for r in re.findall(r"borderRadius: ([^,}]+)", PLUGIN):
            self.assertRegex(r.strip(), r"^(C\.r(Sm|Md|Lg|Xl)|'50%'|999)$", r)


class HermesRadii(unittest.TestCase):
    def test_no_radius_of_its_own_behind_a_token(self):
        # the kit defines every --kit-r-* on :root (Hermes' defaults), so a fallback after one is a stale number
        for p in sorted(TYPES.rglob("*.css")):
            self.assertNotRegex(p.read_text(encoding="utf-8"), r"var\(--kit-r-\w+,", p.name)

    def test_chrome_takes_hermes_radii(self):
        for f, sels in CHROME.items():
            css = (TYPES / f).read_text(encoding="utf-8")
            for sel in sels:
                found = list(rules(css, sel))
                self.assertTrue(found, f"{f}: no rule {sel}")
                for name, body in found:
                    for r in re.findall(r"border-radius:\s*([^;]+)", body):
                        self.assertRegex(r.strip(), r"^((var\(--kit-r-(icon|btn|sm|md|lg|xl)\)|0)\s*)+$|^50%$", f"{f} {name}: {r}")


class HermesInk(unittest.TestCase):
    def test_ink_on_accent_and_danger_fills_follows_the_theme(self):
        # a skin with a light accent made the hard-coded white text on it unreadable
        for p in sorted(TYPES.rglob("*.css")):
            if "vendor" in p.parts:
                continue
            css = re.sub(r"/\*.*?\*/", "", p.read_text(encoding="utf-8"), flags=re.S)
            self.assertNotRegex(css, r"var\(--color-(accent|bad)-fg,\s*#", p.name)
            for m in re.finditer(r"([^{}]+)\{([^{}]*)\}", css):
                if re.search(r"background(-color)?:\s*var\(--color-(accent|bad)\)", m.group(2)):
                    self.assertNotRegex(m.group(2), r"(?<![-\w])color:\s*(#|white\b|rgb)", f"{p.name} {m.group(1).strip()}")
                    # a mark drawn into a data-URI image keeps its own colour whatever the theme's ink is
                    self.assertNotRegex(m.group(2), r"url\([^)]*data:image/svg\+xml[^)]*(stroke|fill)=('|%27)(%23|#|white|rgb)",
                                        f"{p.name} {m.group(1).strip()}")

    def test_the_doc_task_check_is_painted_in_ink_on_accent(self):
        # the ticked box's check was a white stroke in a data-URI: now a mask the theme's ink-on-accent fills
        css = (TYPES / "doc" / "editor.css").read_text(encoding="utf-8")
        found = list(rules(css, ".doc-prose li.task > input:checked::before"))
        self.assertTrue(found)
        for _, body in found:
            self.assertRegex(body, r"background:\s*var\(--color-accent-fg\)")
            self.assertRegex(body, r"(?<![-\w])mask:\s*url\(")


class SheetReferenceColours(unittest.TestCase):
    """A formula's range references (its text in the editor, its range's outline on the grid) were eight fixed hex
    hues; they now come from the theme, and a reference's text and outline share one variable."""

    def test_the_eight_colours_come_from_the_theme_and_pair_text_with_outline(self):
        css = re.sub(r"/\*.*?\*/", "", (TYPES / "sheet" / "sheet.css").read_text(encoding="utf-8"), flags=re.S)
        for n in range(8):
            definition = re.search(rf"--sheet-ref-{n}:\s*([^;]+);", css)
            self.assertTrue(definition, n)
            self.assertNotRegex(definition.group(1), r"#|\brgba?\(", n)
            self.assertIn("var(--color-accent)", definition.group(1))
            for selector in (f".sh-mirror .r{n}", f".sh-ref.r{n}"):
                bodies = [body for _, body in rules(css, selector)]
                self.assertTrue(bodies, selector)
                self.assertTrue(all(re.fullmatch(rf"\s*color:\s*var\(--sheet-ref-{n}\);\s*", b) for b in bodies), selector)
        outline = "".join(body for _, body in rules(css, ".sh-ref"))
        self.assertRegex(outline, r"border:[^;]*currentColor")
        self.assertNotRegex(outline, r"#|\brgba?\(")


if __name__ == "__main__":
    unittest.main()
