"""The Hermes theme on a free-form page: bridge.js passes the page only the light/dark mode (data-theme on the root
and color-scheme on a :where(:root) rule; a page that set its own data-theme gets neither), from a card's <meta name="hermes-theme">
and on every "theme" event; the host's colours, fonts and icons stay out of the page. bridge.js runs here in Node
on a stub page. Skipped without node.
"""

import json
import re
import shutil
import subprocess
import sys
import tempfile
import _tmp  # noqa: F401  (this run's temporary files go in one folder, removed at exit)
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "plugin"))
from hermes_artifacts import bundle, render  # noqa: E402

PKG = ROOT / "plugin" / "hermes_artifacts"
BRIDGE = PKG / "assets" / "bridge.js"
KIT = PKG / "types" / "_kit" / "kit.js"
KIT_CSS = PKG / "types" / "_kit" / "kit.css"
NODE = shutil.which("node")

RUN = r"""
const fs = require('fs'), vm = require('vm')
const BRIDGE = fs.readFileSync(process.argv[2], 'utf8')

function element(tag) {
  const attrs = {}
  return { tagName: tag.toUpperCase(), textContent: '',
    setAttribute(k, v) { attrs[k] = String(v) }, getAttribute(k) { return k in attrs ? attrs[k] : null },
    hasAttribute(k) { return k in attrs }, addEventListener() {} }
}

function page(themeMeta, pageMode) {
  const windowListeners = {}
  const sandbox = { console }
  sandbox.window = sandbox
  sandbox.addEventListener = (n, fn) => { (windowListeners[n] = windowListeners[n] || []).push(fn) }
  const head = element('head'), root = element('html'), byId = {}
  head.insertBefore = (child) => {
    if (child.id) { byId[child.id] = child; child.remove = () => { delete byId[child.id] } }
    return child
  }
  if (pageMode) root.setAttribute('data-theme', pageMode)
  sandbox.document = {
    readyState: 'loading', head, documentElement: root, currentScript: null,
    addEventListener() {}, getElementById: id => byId[id] || null, querySelectorAll: () => [],
    querySelector(selector) {
      if (selector === 'meta[name="hermes-theme"]' && themeMeta) {
        const meta = element('meta'); meta.setAttribute('content', JSON.stringify(themeMeta)); return meta
      }
      return null
    },
    createElement: element
  }
  sandbox.location = { href: 'http://127.0.0.1/c/a/v1/index.html' }
  sandbox.parent = { postMessage() {} }
  sandbox.setTimeout = () => 0; sandbox.setInterval = () => 0; sandbox.clearTimeout = () => {}; sandbox.clearInterval = () => {}
  vm.createContext(sandbox)
  vm.runInContext(BRIDGE, sandbox)
  const port = { postMessage() {}, onmessage: null }
  ;(windowListeners.message || []).forEach(fn => fn({ source: sandbox.parent, data: { __hermes_bridge: 1, kind: 'port', v: 4 }, ports: [port] }))
  const styles = () => Object.values(byId).map(s => s.textContent).join('')
  return { sandbox, root, styles, theme(detail) { port.onmessage({ data: { event: 'theme', detail } }) } }
}

const out = {}
const dark = { mode: 'dark', vars: { bg: 'rgb(1, 2, 3)', accent: 'rgb(10, 11, 12)', font: '"Inter", sans-serif' } }

// a card: the mode from its meta, before any host
let P = page(dark)
out.cardMode = P.root.getAttribute('data-theme'); out.cardStyles = P.styles()
// live: a "theme" event switches the mode and still reaches hermes.on("theme")
let heard = null
P.sandbox.hermes.on('theme', d => { heard = d && d.mode })
P.theme({ mode: 'light', vars: { bg: 'rgb(250, 250, 250)' } })
out.liveMode = P.root.getAttribute('data-theme'); out.liveStyles = P.styles(); out.heard = heard
// a page that set its own data-theme keeps it
P = page(null, 'sepia'); P.theme(dark)
out.ownMode = P.root.getAttribute('data-theme'); out.ownStyles = P.styles()
// a page that sets its own data-theme after the card's mode was published: the host's color-scheme goes
P = page(dark); P.root.setAttribute('data-theme', 'light'); P.theme(dark)
out.laterOwnMode = P.root.getAttribute('data-theme'); out.laterOwnStyles = P.styles()
out.noIcon = typeof P.sandbox.hermes.icon
process.stdout.write(JSON.stringify(out))
"""


@unittest.skipUnless(NODE, "node not installed")
class PageModeTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with tempfile.TemporaryDirectory() as tmp:
            script = Path(tmp) / "run.js"
            script.write_text(RUN, encoding="utf-8")
            done = subprocess.run([NODE, str(script), str(BRIDGE)], capture_output=True, text=True,
                                  encoding="utf-8", timeout=60)
        if done.returncode != 0:
            raise AssertionError(done.stderr)
        cls.out = json.loads(done.stdout)

    def test_card_takes_the_mode_from_the_theme_meta(self):
        self.assertEqual(self.out["cardMode"], "dark")
        self.assertEqual(self.out["cardStyles"], ":where(:root){color-scheme:dark}")  # specificity 0: the page wins

    def test_theme_event_switches_the_mode(self):
        self.assertEqual(self.out["liveMode"], "light")
        self.assertEqual(self.out["liveStyles"], ":where(:root){color-scheme:light}")
        self.assertEqual(self.out["heard"], "light")

    def test_page_own_data_theme_stays(self):
        self.assertEqual(self.out["ownMode"], "sepia")
        self.assertEqual(self.out["ownStyles"], "")  # nor the host's color-scheme

    def test_page_own_data_theme_set_later_drops_the_host_color_scheme(self):
        self.assertEqual(self.out["laterOwnMode"], "light")
        self.assertEqual(self.out["laterOwnStyles"], "")

    def test_no_palette_fonts_or_icons_reach_the_page(self):
        for styles in (self.out["cardStyles"], self.out["liveStyles"]):
            self.assertNotIn("--color-", styles)
            self.assertNotIn("--font-", styles)
        self.assertEqual(self.out["noIcon"], "undefined")


class PageRenderTest(unittest.TestCase):
    def test_a_page_renders_as_written(self):
        with tempfile.TemporaryDirectory() as tmp:
            vdir = Path(tmp)
            (vdir / "index.html").write_text(
                '<html><head><title>x</title></head><body><script>hermes.icon("check")</script></body></html>',
                encoding="utf-8")
            self.assertEqual(render._page(vdir, None, False), bundle.bundle(vdir, "index.html"))


class KitThemeTest(unittest.TestCase):
    def test_kit_takes_card_input_and_selection(self):
        kit = KIT.read_text(encoding="utf-8")
        css = KIT_CSS.read_text(encoding="utf-8")
        for name, key in (("--color-card", "card"), ("--color-input", "input"), ("--color-selection", "selection"),
                          ("--color-accent-fg", "accentFg")):
            self.assertIn(f'set("{name}", v.{key})', kit)
            self.assertRegex(css, re.escape(name) + r": var\(--color-")  # a fallback when no host sends it


if __name__ == "__main__":
    unittest.main()
