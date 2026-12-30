"""The page side of window.hermes beyond storage (bridge.js on a stub page in Node) and its host half (plugin.js on
stubs): hot (the snapshot handed from the page on screen to the next version, oversize refused), Copy as Markdown
(the DOM walked, hidden parts skipped, rows a page hands over), sample's error codes, files.add's safe names, and
callTool gone. Skipped without node."""

import json
import shutil
import subprocess
import sys
import tempfile
import _tmp  # noqa: F401  (this run's temporary files go in one folder, removed at exit)
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_desktop_plugin import NODE, run_node, stub_module  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
BRIDGE = ROOT / "plugin" / "hermes_artifacts" / "assets" / "bridge.js"

RUN = r"""
const fs = require('fs'), vm = require('vm')
const BRIDGE = fs.readFileSync(process.argv[2], 'utf8')

function node(tag, attrs, kids) {
  const a = Object.assign({}, attrs || {})
  const n = { nodeType: 1, tagName: tag, childNodes: kids || [], hidden: false, style: {},
    getAttribute: k => (k in a ? a[k] : null), hasAttribute: k => k in a, setAttribute(k, v) { a[k] = String(v) },
    addEventListener() {}, get textContent() { return this.childNodes.map(c => c.nodeType === 3 ? c.data : c.textContent).join('') } }
  return n
}
const text = data => ({ nodeType: 3, data })

function page(body, portV) {
  const win = {}, sandbox = { console: { warn: m => warned.push(String(m)), error() {}, log: console.log } }
  const warned = []
  sandbox.window = sandbox
  sandbox.addEventListener = (n, fn) => { (win[n] = win[n] || []).push(fn) }
  sandbox.dispatchEvent = ev => { (win[ev.type] || []).forEach(fn => fn(ev)); return true }
  sandbox.CustomEvent = function (type, init) { this.type = type; this.detail = init && init.detail }
  sandbox.getComputedStyle = n => ({ display: n.style.display || 'block', visibility: 'visible' })
  sandbox.FileReader = function () { this.readAsDataURL = f => { this.result = 'data:x;base64,' + Buffer.from(f.body).toString('base64'); this.onload() } }
  sandbox.URL = { createObjectURL: () => 'blob:x' }
  const byId = {}, head = node('HEAD')
  head.insertBefore = c => { if (c.id) byId[c.id] = c; c.remove = () => { delete byId[c.id] }; return c }
  sandbox.document = { readyState: 'complete', head, body, documentElement: node('HTML'), currentScript: null,
    addEventListener() {}, getElementById: id => byId[id] || null, querySelectorAll: () => [],
    querySelector: s => (s === '#list' ? body.childNodes.find(c => c.getAttribute('id') === 'list') : null),
    createElement: t => node(t.toUpperCase()), styleSheets: [] }
  sandbox.location = { href: 'http://127.0.0.1/c/a/v1/index.html' }
  sandbox.parent = { postMessage() {} }
  sandbox.setTimeout = fn => { queueMicrotask(fn); return 0 }
  sandbox.setInterval = () => 0; sandbox.clearTimeout = () => {}; sandbox.clearInterval = () => {}
  vm.createContext(sandbox)
  vm.runInContext(BRIDGE, sandbox)
  const posted = []
  const port = { postMessage(m) { posted.push(JSON.parse(JSON.stringify(m))) }, onmessage: null }
  ;(win.message || []).forEach(fn => fn({ source: sandbox.parent, data: Object.assign({ __hermes_bridge: 1, kind: 'port', v: 4 }, portV || {}), ports: [port] }))
  return { sandbox, posted, warned, hermes: sandbox.hermes,
    event(name, detail) { port.onmessage({ data: { event: name, detail } }) },
    answer(id, r) { port.onmessage({ data: Object.assign({ id }, r) }) } }
}
const tick = () => new Promise(r => setTimeout(r, 0))
const out = {}

;(async () => {
  // hot: the page on screen answers the host's ask with its snapshot; an oversize one is not kept
  let P = page(node('BODY'), { hot: true })
  out.callTool = typeof P.hermes.callTool
  P.hermes.hot.snapshot(() => ({ draft: 'half a sentence' }))
  P.event('hot-take', null)
  out.taken = P.posted.filter(m => m.event === 'hot').map(m => m.detail.json)
  P.hermes.hot.snapshot(() => ({ big: 'x'.repeat(300 * 1024) }))
  P.event('hot-take', null)
  out.oversize = P.posted.filter(m => m.event === 'hot').map(m => m.detail.json)[1]
  // the next version: ready(fn) gets it, before or after it arrives
  P = page(node('BODY'), { hot: true })
  const got = []
  P.hermes.hot.ready(d => got.push(d))
  P.event('hot', { json: '{"draft":"half a sentence"}' })
  P.hermes.hot.ready(d => got.push(d))
  await tick()
  out.ready = got; out.data = P.hermes.hot.data
  // a host that hands nothing over: ready(null) at once
  P = page(node('BODY'))
  const none = []
  P.hermes.hot.ready(d => none.push(d))
  await tick()
  out.noHot = none

  // Copy as Markdown
  const list = node('UL', { id: 'list' }, [node('LI', {}, [text('only row in view')])])
  const body = node('BODY', {}, [
    node('H1', {}, [text('Report')]),
    node('P', {}, [text('Sales '), node('STRONG', {}, [text('rose')]), text(' in '), node('A', { href: 'https://x.test/q' }, [text('Q3')])]),
    node('SCRIPT', {}, [text('var secret = 1')]),
    node('DIV', { 'aria-hidden': 'true' }, [text('decor')]),
    Object.assign(node('P', {}, [text('gone')]), { style: { display: 'none' } }),
    node('OL', {}, [node('LI', {}, [text('one')]), node('LI', {}, [text('two')])]),
    node('TABLE', {}, [node('TR', {}, [node('TH', {}, [text('a')]), node('TH', {}, [text('b')])]), node('TR', {}, [node('TD', {}, [text('1')]), node('TD', {}, [text('x|y')])])]),
    node('IMG', { alt: 'a chart' }),
    list
  ])
  P = page(body, { hot: true })
  P.sandbox.addEventListener('hermes:export', e => e.detail.setRows('#list', [{ Name: 'Ann', Score: 3 }, { Name: 'Bo', Score: 5 }]))
  P.event('export-markdown', null)
  out.markdown = P.posted.filter(m => m.event === 'markdown').map(m => m.detail.text)[0]

  // sample: the host's refusal becomes error.code
  P = page(node('BODY'), { hot: true })
  const s = P.hermes.sample('hi').catch(e => e.code)
  P.answer(P.posted.find(m => m.op === 'sample').id, { ok: false, error: 'not_granted: the user did not allow it' })
  out.sampleCode = await s

  // files.add: a name the host accepts, the page's own blob URL back
  P = page(node('BODY'), { hot: true })
  const f = P.hermes.files.add({ name: '../számla <2024>.csv', body: 'a,b' })
  await tick()
  const add = P.posted.find(m => m.op === 'files.add')
  out.addArgs = add && add.args
  P.answer(add.id, { ok: true, value: { name: add.args.name, size: 3, type: 'text/csv' } })
  out.added = await f
  console.log(JSON.stringify(out))
})().catch(e => { console.error(e && e.stack || e); process.exit(1) })
"""


@unittest.skipIf(NODE is None, "node not installed")
class PageBridgeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        d = Path(tempfile.mkdtemp(prefix="ha-bridge-api-"))
        try:
            (d / "run.js").write_text(RUN, "utf-8")
            r = subprocess.run([NODE, "run.js", str(BRIDGE)], cwd=d, capture_output=True, text=True, encoding="utf-8", timeout=60)
        finally:
            shutil.rmtree(d, ignore_errors=True)
        if r.returncode != 0:
            raise AssertionError("node failed:\n" + r.stderr[-4000:])
        cls.out = json.loads(r.stdout.strip().splitlines()[-1])

    def test_call_tool_is_gone(self):
        self.assertEqual(self.out["callTool"], "undefined")

    def test_hot_hands_the_snapshot_over_and_refuses_an_oversize_one(self):
        self.assertEqual(self.out["taken"][0], '{"draft":"half a sentence"}')
        self.assertIsNone(self.out["oversize"])
        self.assertEqual(self.out["ready"], [{"draft": "half a sentence"}] * 2)
        self.assertEqual(self.out["data"], {"draft": "half a sentence"})
        self.assertEqual(self.out["noHot"], [None])

    def test_markdown(self):
        md = self.out["markdown"]
        self.assertIn("# Report", md)
        self.assertIn("Sales **rose** in [Q3](https://x.test/q)", md)
        self.assertIn("1. one\n2. two", md)
        self.assertIn("| a | b |\n| --- | --- |\n| 1 | x\\|y |", md)
        self.assertIn("[a chart]", md)
        self.assertIn("| Name | Score |\n| --- | --- |\n| Ann | 3 |\n| Bo | 5 |", md)
        for hidden in ("secret", "decor", "gone", "only row in view"):
            self.assertNotIn(hidden, md)

    def test_sample_rejects_with_its_code(self):
        self.assertEqual(self.out["sampleCode"], "not_granted")

    def test_files_add_sends_a_safe_name_and_gives_a_blob_url(self):
        self.assertEqual(self.out["addArgs"], {"name": "számla -2024-.csv", "data": "YSxi"})
        self.assertEqual(self.out["added"], [{"name": "számla -2024-.csv", "size": 3, "type": "text/csv", "url": "blob:x"}])


HOST = r"""
const posted = { old: [], next: [] }
const oldPort = { postMessage(m) { posted.old.push(m) } }, nextPort = { postMessage(m) { posted.next.push(m) } }
// a new version of the page on screen: the old page is asked, its answer handed on
m.handHot({ aid: 'a', port: oldPort }, { aid: 'a' }, nextPort)
m.hotAnswer(oldPort, { json: '{"n":1}' })
// another artifact: nothing is asked, null at once; an oversize answer is dropped
m.handHot({ aid: 'b', port: oldPort }, { aid: 'a' }, nextPort)
m.handHot({ aid: 'a', port: oldPort }, { aid: 'a' }, nextPort)
m.hotAnswer(oldPort, { json: 'x'.repeat(m.HOT_MAX_CHARS + 1) })
// sample: not allowed yet and no click -> not_granted, nothing asked
const ctx = { rest: async () => ({ sample: false }) }
const refused = await m.pageSample(ctx, { id: 'a', title: 'T' }, { prompt: 'hi' }, false)
console.log(JSON.stringify({ old: posted.old, next: posted.next.map(x => x.detail.json), refused, confirm: m.$confirm.get(),
  strings: ['sampleTitle', 'sampleBody', 'sampleRevoke', 'copyMarkdown', 'mdCopied', 'mdFailed'].map(k => [k, Boolean(m.STRINGS.en[k] && m.STRINGS.hu[k] && m.STRINGS.en[k] !== m.STRINGS.hu[k])]) }))
"""


@unittest.skipIf(NODE is None, "node not installed")
class PageBridgeHostTests(unittest.TestCase):
    def test_hot_hand_over_sample_refusal_and_strings(self):
        out = run_node(stub_module("\nexport { handHot, hotAnswer, HOT_MAX_CHARS, pageSample, $confirm, STRINGS }\n"), HOST)
        self.assertEqual(out["old"], [{"event": "hot-take", "detail": None}] * 2)
        self.assertEqual(out["next"], ['{"n":1}', None, None])
        self.assertEqual(out["refused"], {"ok": False, "error": "not_granted: the first model call needs a click in the page"})
        self.assertIsNone(out["confirm"])
        self.assertTrue(all(ok for _, ok in out["strings"]), out["strings"])


if __name__ == "__main__":
    unittest.main()
