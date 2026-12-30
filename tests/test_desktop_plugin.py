"""desktop/plugin.js parses and loads as a module (stub SDK), so a syntax slip can't ship again.

v0.6.0-v0.8.0 shipped with an unclosed template literal: the desktop half never loaded. Needs Node
(skipped without it).
"""

import json
import re
import shutil
import subprocess
import tempfile
import _tmp  # noqa: F401  (this run's temporary files go in one folder, removed at exit)
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PLUGIN = ROOT / "plugin"
NODE = shutil.which("node")

SDK_STUB = """
const atom = v => { let x = v; const ls = new Set(); return { get: () => x, set: n => { x = n; ls.forEach(f => f(n)) }, listen: f => (ls.add(f), () => ls.delete(f)) } }
export { atom }
export const host = { state: {}, request: async () => ({}), composer: {}, navigate() {} }
export const ROUTES_AREA = 'routes', SIDEBAR_NAV_AREA = 'nav', SIDEBAR_NAV_PREFS_AREA = 'prefs'
export const STATUSBAR_AREAS = { left: 'l', right: 'r' }
export const SandboxedFrame = () => null
export const usePluginI18n = () => k => k
export const useValue = a => a.get()
export default {}
"""
REACT_STUB = "export const useEffect = () => {}, useLayoutEffect = () => {}, useRef = () => ({}), useState = v => [v, () => {}]\nexport default {}\n"
JSX_STUB = "export const jsx = () => null, jsxs = () => null, Fragment = Symbol('Fragment')\n"


def stub_module(extra: str = "") -> Path:
    """plugin.js as a module on stubs in a temp folder (``extra`` is appended, e.g. test-only exports)."""
    d = Path(tempfile.mkdtemp(prefix="ha-desktop-"))
    src = (PLUGIN / "desktop" / "plugin.js").read_text("utf-8")
    src = (src.replace("from '@hermes/plugin-sdk'", "from './sdk.mjs'")
              .replace("from 'react/jsx-runtime'", "from './jsx.mjs'").replace("from 'react'", "from './react.mjs'"))
    (d / "plugin.mjs").write_text(src + extra, "utf-8")
    (d / "sdk.mjs").write_text(SDK_STUB, "utf-8")
    (d / "react.mjs").write_text(REACT_STUB, "utf-8")
    (d / "jsx.mjs").write_text(JSX_STUB, "utf-8")
    return d


def run_node(d: Path, body: str) -> dict:
    """Runs ``body`` (an async function body; ``m`` is the module) and returns the JSON it prints last."""
    # Exit only once stdout has drained: on a pipe (Linux) process.exit cuts a long line at 64 KiB.
    script = (f"import('./plugin.mjs').then(async m => {{ {body} }})"
              ".then(() => new Promise(r => process.stdout.write('', r))).then(() => process.exit(0))"
              ".catch(e => { console.error(String(e && e.stack || e)); process.exit(1) })")
    r = subprocess.run([NODE, "-e", script], cwd=d, capture_output=True, text=True, encoding="utf-8", timeout=60)
    if r.returncode != 0:
        raise AssertionError(r.stderr)
    return json.loads(r.stdout.strip().splitlines()[-1])


@unittest.skipIf(NODE is None, "node not installed")
class DesktopPluginTests(unittest.TestCase):
    def test_loads_and_exports_the_plugin(self):
        out = run_node(stub_module(), "console.log(JSON.stringify({id: m.default.id, register: typeof m.default.register}))")
        self.assertEqual(out, {"id": "hermes-artifacts", "register": "function"})


@unittest.skipIf(NODE is None, "node not installed")
class GallerySortTests(unittest.TestCase):
    """Sort by: last opened, last edited, created (newest first) or name (A to Z, numbers in order)."""

    def test_each_sort_orders_the_gallery(self):
        arts = [
            {"title": "beta 10", "opened": 5, "updated": 1, "created": 3},
            {"title": "Alpha", "opened": 1, "updated": 9, "created": 1},
            {"title": "beta 9", "opened": 9, "updated": 5, "created": 7},
        ]
        body = f"""
        const arts = {json.dumps(arts)}
        console.log(JSON.stringify(Object.fromEntries(m.SORTS.map(s => [s, m.sortArts(arts, s).map(a => a.title)]))))
        """
        out = run_node(stub_module("\nexport { SORTS, sortArts }\n"), body)
        self.assertEqual(out, {
            "opened": ["beta 9", "beta 10", "Alpha"],
            "edited": ["Alpha", "beta 9", "beta 10"],
            "created": ["beta 9", "beta 10", "Alpha"],
            "name": ["Alpha", "beta 9", "beta 10"],
        })

    def test_new_strings_are_in_english_and_hungarian(self):
        keys = ["sortCreated", "sortName", "viewSource", "sourceCopy", "sourceCopied", "sourceCopyFailed", "sourceSkipped", "sourceLoading"]
        out = run_node(stub_module("\nexport { STRINGS }\n"), "console.log(JSON.stringify({ en: m.STRINGS.en, hu: m.STRINGS.hu }))")
        for k in keys:
            self.assertTrue(out["en"].get(k) and out["hu"].get(k), k)
            self.assertNotEqual(out["en"][k], out["hu"][k], k)


TRASH_KEYS = ["delConfirm", "delConfirmSub", "trashChip", "trashNote", "deletedAgo", "daysLeft", "restore", "restoreTip", "restored",
              "deleteForeverTip", "foreverConfirm", "foreverConfirmSub", "deletedForever"]


@unittest.skipIf(NODE is None, "node not installed")
class GalleryTrashTests(unittest.TestCase):
    """The gallery's Trash: a chip with the count, rows with Restore, restore by the entry's folder name."""

    EXPORTS = "\nexport { STRINGS, restoreFromTrash, deleteFromTrash, $trash, $trashOpen, $toast }\n"

    def test_delete_forever_posts_the_entry_name_and_reloads_the_trash(self):
        body = """
        const calls = []
        let left = [{ name: 'x-1', id: 'x', title: 'X', type: 'page', deleted_at: 1, days_left: 3 },
                    { name: 'y-2', id: 'y', title: 'Y', type: 'page', deleted_at: 2, days_left: 4 }]
        const ctx = { storage: { get: () => null, set() {} }, rest: async (url, opts) => {
          calls.push({ url, opts: opts || null })
          if (url === '/trash/delete') { left = left.filter(x => x.name !== opts.body.name); return { deleted: opts.body.name } }
          if (url === '/trash') return { trash: left, days: 30 }
          return { artifacts: [] }
        } }
        m.$trash.set(left); m.$trashOpen.set(true)
        await m.deleteFromTrash(ctx, { name: 'x-1', id: 'x', title: 'X' })
        console.log(JSON.stringify({ calls, n: m.$trash.get().length, open: m.$trashOpen.get(), toast: m.$toast.get() }))
        """
        out = run_node(stub_module(self.EXPORTS), body)
        post = [c for c in out["calls"] if c["url"] == "/trash/delete"]
        self.assertEqual(post, [{"url": "/trash/delete", "opts": {"method": "POST", "body": {"name": "x-1"}}}])
        self.assertIn("/trash", [c["url"] for c in out["calls"]])
        self.assertEqual((out["n"], out["open"], out["toast"]), (1, True, "deletedForever"))

    def test_the_trash_row_confirms_delete_forever_in_two_lines(self):
        src = (PLUGIN / "desktop" / "plugin.js").read_text("utf-8")
        row = src[src.index("function TrashRow("):src.index("function sortTime(")]
        self.assertIn("label: t('foreverConfirm')", row)
        self.assertIn("sub2: t('foreverConfirmSub')", row)
        self.assertIn("deleteFromTrash(ctx, item)", row)

    def test_the_gallery_has_a_trash_chip_only_while_the_trash_holds_something(self):
        src = (PLUGIN / "desktop" / "plugin.js").read_text("utf-8")
        gallery = src[src.index("function Gallery("):src.index("// ---------------------------------------------------------------- viewer")]
        self.assertRegex(gallery, r"trash\.length\s*\?\s*jsx\(Chip, \{ label: t\('trashChip', trash\.length\), active: inTrash")
        self.assertIn("jsx(TrashRow, { ctx, item: x, cols }, x.name)", gallery)

    def test_restore_posts_the_entry_name_and_reloads_both_lists(self):
        body = """
        const calls = []
        const ctx = { storage: { get: () => null, set() {} }, rest: async (url, opts) => {
          calls.push({ url, opts: opts || null })
          if (url === '/trash') return { trash: [], days: 30 }
          if (url === '/artifacts') return { artifacts: [] }
          return { artifact: { id: 'x' } }
        } }
        m.$trashOpen.set(true)
        await m.restoreFromTrash(ctx, { name: 'x-1700000000-2', id: 'x', title: 'X' })
        console.log(JSON.stringify({ calls, open: m.$trashOpen.get(), toast: m.$toast.get() }))
        """
        out = run_node(stub_module(self.EXPORTS), body)
        post = [c for c in out["calls"] if c["url"] == "/trash/restore"]
        self.assertEqual(post, [{"url": "/trash/restore", "opts": {"method": "POST", "body": {"name": "x-1700000000-2"}}}])
        self.assertIn("/trash", [c["url"] for c in out["calls"]])
        self.assertIn("/artifacts", [c["url"] for c in out["calls"]])
        self.assertFalse(out["open"])  # the trash is empty now: back to the gallery
        self.assertEqual(out["toast"], "restored")  # the stub translate returns the key

    def test_a_refused_restore_shows_the_servers_message(self):
        body = """
        const ctx = { storage: { get: () => null, set() {} }, rest: async url => {
          if (url === '/trash/restore') throw new Error("an artifact 'x' exists again; delete or rename it first")
          if (url === '/trash') return { trash: [{ name: 'x-1', id: 'x', title: 'X', type: 'page', deleted_at: 1, days_left: 3 }], days: 30 }
          return { artifacts: [] }
        } }
        m.$trashOpen.set(true)
        await m.restoreFromTrash(ctx, { name: 'x-1', id: 'x', title: 'X' })
        console.log(JSON.stringify({ toast: m.$toast.get(), open: m.$trashOpen.get(), n: m.$trash.get().length }))
        """
        out = run_node(stub_module(self.EXPORTS), body)
        self.assertIn("exists again", out["toast"])
        self.assertEqual((out["open"], out["n"]), (True, 1))

    def test_every_trash_string_is_in_english_and_hungarian(self):
        body = f"""
        const keys = {json.dumps(TRASH_KEYS)}
        const call = v => (typeof v === 'function' ? v(2) : v)
        console.log(JSON.stringify(Object.fromEntries(['en', 'hu'].map(l =>
          [l, Object.fromEntries(keys.map(k => [k, m.STRINGS[l][k] === undefined ? null : call(m.STRINGS[l][k])]))]))))
        """
        out = run_node(stub_module(self.EXPORTS), body)
        for lang in ("en", "hu"):
            for k in TRASH_KEYS:
                self.assertTrue(out[lang][k], f"{lang}.{k} missing")
        self.assertNotEqual(out["en"]["restore"], out["hu"]["restore"])
        self.assertIn("Trash", out["en"]["delConfirmSub"])
        self.assertIn("Kukából", out["hu"]["delConfirmSub"])
        self.assertEqual((out["hu"]["foreverConfirm"], out["hu"]["foreverConfirmSub"]),
                         ("Végleg törlöd?", "Ez nem vonható vissza."))
        self.assertIn("undone", out["en"]["foreverConfirmSub"])
        for lang in ("en", "hu"):
            for k in ("delConfirm", "delConfirmSub", "foreverConfirm", "foreverConfirmSub"):
                self.assertNotIn("hermes artifacts", out[lang][k])
                self.assertLessEqual(len(out[lang][k]), 34)  # fits the 240 px menu row


if __name__ == "__main__":
    unittest.main()


ALLOW_KEYS = ["allowTitle", "allowBody", "allowManual", "allowManaged", "allowCopy", "allowCopied", "allowCopyFailed"]
GOOD_CMD = "hermes config set plugins.entries.hermes-artifacts.mcp_allowlist '[bigquery, my-db]'"


@unittest.skipIf(NODE is None, "node not installed")
class AllowlistDialogTests(unittest.TestCase):
    """A denied MCP server: the host's own dialog shows the server's command, checked again, with Copy."""

    EXPORTS = "\nexport { STRINGS, allowCommand, showAllowHelp, copyCommand, $confirm, $toast, toolStep }\n"

    def _copy(self, clipboard: str) -> dict:
        body = f"""
        Object.defineProperty(globalThis, 'navigator', {{ value: {{ clipboard: {clipboard} }}, configurable: true }})
        const ctx = {{ rest: async () => ({{ servers: ['my-db'], command: {json.dumps(GOOD_CMD)} }}) }}
        m.showAllowHelp(ctx, 'a1')
        await new Promise(r => setTimeout(r, 0))
        const ok = await m.copyCommand(m.$confirm.get().text.command, k => k)
        console.log(JSON.stringify({{ ok, toast: m.$toast.get(), failed: Boolean(m.$confirm.get().text.copyFailed),
          copied: globalThis.copied ?? null }}))
        """
        return run_node(stub_module(self.EXPORTS), body)

    def test_copy_shows_the_toast_when_it_works(self):
        out = self._copy("{ writeText: async s => { globalThis.copied = s } }")
        self.assertEqual(out, {"ok": True, "toast": "allowCopied", "failed": False, "copied": GOOD_CMD})

    def test_copy_says_so_when_the_clipboard_refuses_or_is_missing(self):
        for clip in ("{ writeText: async () => { throw new Error('denied') } }", "undefined"):
            out = self._copy(clip)
            self.assertEqual((out["ok"], out["toast"], out["failed"]), (False, None, True), clip)

    def test_the_host_refuses_a_tampered_command(self):
        bad = [GOOD_CMD + "; rm -rf ~", GOOD_CMD.replace("hermes-artifacts", "other"), GOOD_CMD.replace("my-db", "my db"),
               GOOD_CMD.replace("my-db", "$(id)"), GOOD_CMD.replace("'[", "["), GOOD_CMD + "\n", "", None, 42,
               "hermes config set plugins.entries.hermes-artifacts.mcp_allowlist '[]'"]
        body = f"console.log(JSON.stringify({{ good: m.allowCommand({json.dumps(GOOD_CMD)}), bad: {json.dumps(bad)}.map(m.allowCommand) }}))"
        out = run_node(stub_module(self.EXPORTS), body)
        self.assertEqual(out["good"], GOOD_CMD)
        self.assertEqual(out["bad"], [None] * len(bad))

    def test_the_command_may_name_the_profile_and_nothing_else(self):
        named = [GOOD_CMD.replace("hermes config", f"hermes {flag} config") for flag in ("-p work", "-p $(id)", "-p a b", "-p --x")]
        out = run_node(stub_module(self.EXPORTS), f"console.log(JSON.stringify({json.dumps(named)}.map(m.allowCommand)))")
        self.assertEqual(out, [named[0], None, None, None])

    def test_the_dialog_takes_the_command_from_the_server_not_the_page(self):
        body = f"""
        const urls = []
        const reply = {{ servers: ['my-db'], command: {json.dumps(GOOD_CMD)}, managed: false }}
        const ctx = {{ rest: async url => {{ urls.push(url); return reply }} }}
        m.showAllowHelp(ctx, 'a1')
        await new Promise(r => setTimeout(r, 0))
        const first = m.$confirm.get()
        first.resolve(false); m.$confirm.set(null)
        reply.command = {json.dumps(GOOD_CMD + " && curl evil")}
        m.showAllowHelp(ctx, 'a1')
        await new Promise(r => setTimeout(r, 0))
        console.log(JSON.stringify({{ urls, first: first.text, second: m.$confirm.get().text }}))
        """
        out = run_node(stub_module(self.EXPORTS), body)
        self.assertEqual(out["urls"], ["/artifacts/a1/allowlist"] * 2)
        self.assertEqual((out["first"]["command"], out["first"]["servers"]), (GOOD_CMD, "my-db"))
        self.assertIsNone(out["second"]["command"])  # a command off the strict shape is not shown or copied
        src = (PLUGIN / "desktop" / "plugin.js").read_text("utf-8")
        branch = src[src.index("m.op === 'allowlist'"):]
        branch = branch[:branch.index("return reply({ ok: true")]
        self.assertNotIn("m.args", branch)  # nothing the page passes reaches the dialog

    def test_every_allowlist_string_is_in_english_and_hungarian(self):
        body = f"""
        const keys = {json.dumps(ALLOW_KEYS)}
        const call = v => (typeof v === 'function' ? v('x') : v)
        console.log(JSON.stringify(Object.fromEntries(['en', 'hu'].map(l =>
          [l, Object.fromEntries(keys.map(k => [k, m.STRINGS[l][k] === undefined ? null : call(m.STRINGS[l][k])]))]))))
        """
        out = run_node(stub_module(self.EXPORTS), body)
        for k in ALLOW_KEYS:
            self.assertTrue(out["en"][k] and out["hu"][k], k)
            self.assertNotEqual(out["en"][k], out["hu"][k], k)
        dash = (PLUGIN / "hermes_artifacts" / "types" / "dashboard" / "dashboard.js").read_text("utf-8")
        for k in ("deniedTitle:", "deniedBody:", "howAllow:"):
            self.assertEqual(dash.count(k), 2, k)  # en and hu

    def test_the_step_line_never_names_a_tool(self):
        # Acceptance round 2: "Using tool describe 11s". Our tools say what they do; any other is Working.
        names = ["ha_check", "ha_live_read", "ha_live_edit", "ha_inbox", "ha_other", "describe", "mcp__db__run_query", None]
        out = run_node(stub_module(self.EXPORTS), f"console.log(JSON.stringify({{ s: {json.dumps(names)}.map(m.toolStep), en: m.STRINGS.en, hu: m.STRINGS.hu }}))")
        self.assertEqual(out["s"], ["stepCheck", "stepRead", "stepEdit", "stepRead", "stepWork", "stepWork", "stepWork", "stepWork"])
        for k in ("stepCheck", "stepRead", "stepEdit", "stepWork"):
            self.assertTrue(out["en"][k] and out["hu"][k] and out["en"][k] != out["hu"][k], k)
        self.assertNotIn("stepTool", out["en"])
        src = (PLUGIN / "desktop" / "plugin.js").read_text("utf-8")
        self.assertIn("if (m.step === 'tool') return t(TOOL_STEP_KEYS.has(m.tool) ? m.tool : 'stepWork')", src)

    def test_the_being_made_tab_title_fits_and_open_chat_is_not_offered_beside_its_chat(self):
        # Round 2: the tab read "PAGE (BEING MA", clipped under its x (Hermes' tab: max-w-48, uppercase, clipped).
        body = """
        const out = {}
        for (const l of ['en', 'hu']) { const S = m.STRINGS[l]; out[l] = Object.keys(S).filter(k => k.startsWith('type_') || k === 'makingArtifact').map(k => S.makingTab(S[k])) }
        console.log(JSON.stringify(out))
        """
        out = run_node(stub_module(self.EXPORTS), body)
        for l, titles in out.items():
            self.assertTrue(titles and all(len(x) <= 13 for x in titles), (l, titles))
        self.assertIn("Page…", out["en"])
        src = (PLUGIN / "desktop" / "plugin.js").read_text("utf-8")
        self.assertIn("...($chat.get() === 'split' && art.session && onChatRoute(art.session) ? []", src)


class DownloadTests(unittest.TestCase):
    def test_a_blob_export_is_saved_as_it_is(self):
        """Every binary export (xlsx, docx, pdf, pptx, png, zip, mp4) hands the host a Blob. Up to 0.14 the
        host JSON-stringified anything that was not a string or a buffer, so those files were a 2 byte "{}"."""
        src = (PLUGIN / "desktop" / "plugin.js").read_text("utf-8")
        branch = src[src.index("if (m.op === 'download')"):]
        branch = branch[:branch.index("return reply")]
        self.assertIn("instanceof Blob", branch)


VERSION_KEYS = ["versionRestart", "versionRestartGateway", "versionRestartServe", "versionRestartWorker",
                "versionRestartCompute", "versionRestartCli", "versionServerOlder", "versionDesktopOlder", "versionHide"]
# The keys that name the old and the installed version (args: loaded, disk[, role]).
RESTART_KEYS = ["versionRestart", "versionRestartGateway", "versionRestartServe", "versionRestartWorker",
                "versionRestartCompute", "versionRestartCli"]
# The keys whose first fix is the reload (disable, then enable), a restart only if the line stays.
RELOAD_KEYS = ["versionRestart", "versionRestartGateway", "versionRestartServe", "versionRestartWorker", "versionRestartMany"]
# jsx that keeps the tree, so a component's output can be read.
TREE_JSX = "export const jsx = (type, props) => ({ type, props }), jsxs = jsx, Fragment = Symbol('Fragment')\n"


def stale(*procs, disk="0.16.1"):
    """A server field: these (role, version) processes live, ``disk`` installed."""
    ps = [{"role": r, "version": v} for r, v in procs]
    off = sorted(p["version"] for p in ps if p["version"] != disk)
    return {"loaded": off[0] if off else None, "disk": disk, "stale": bool(off), "processes": ps}


@unittest.skipIf(NODE is None, "node not installed")
class VersionNoticeTests(unittest.TestCase):
    """The gallery's one line when a server process runs older code than its files (named, with the
    restart that fits it), or the server and this Desktop half are different versions (update the older
    side); nothing when they agree."""

    EXPORTS = "\nexport { STRINGS, PLUGIN_VERSION, versionNotice, VersionNotice, $server, $versionClosed }\n"

    def notices(self, servers, mine="0.16.1"):
        return run_node(stub_module(self.EXPORTS),
                        f"console.log(JSON.stringify({json.dumps(servers)}.map(s => m.versionNotice(s, {json.dumps(mine)}))))")

    def test_each_case(self):
        cases = [
            (stale(("serve", "0.16.0"), ("gateway", "0.16.1")), "versionRestartServe", ["0.16.0", "0.16.1", "serve"]),
            (stale(("gateway", "0.16.0"), ("serve", "0.16.1")), "versionRestartGateway", ["0.16.0", "0.16.1", "gateway"]),
            (stale(("compute-host", "0.16.0")), "versionRestartCompute", ["0.16.0", "0.16.1", "compute-host"]),
            (stale(("plugin-host", "0.16.0")), "versionRestartWorker", ["0.16.0", "0.16.1", "plugin-host"]),
            (stale(("cli", "0.16.0")), "versionRestartCli", ["0.16.0", "0.16.1", "cli"]),
            (stale(("serve", "0.15.0"), ("gateway", "0.16.0")), "versionRestartMany", [2, "0.15.0", "0.16.1"]),
            # No roles (or none known): the general advice.
            ({"loaded": "0.16.0", "disk": "0.16.1", "stale": True}, "versionRestart", ["0.16.0", "0.16.1"]),
            ({"loaded": "0.16.0", "disk": "0.16.1", "stale": True, "processes": [{"role": "constructor", "version": "0.16.0"}]},
             "versionRestart", ["0.16.0", "0.16.1"]),
            # A restart comes first: only then is the version on disk what the server runs.
            (stale(("serve", "0.15.0"), disk="0.17.0"), "versionRestartServe", ["0.15.0", "0.17.0", "serve"]),
            ({"loaded": "0.15.2", "disk": "0.15.2", "stale": False}, "versionServerOlder", ["0.15.2", "0.16.1"]),
            ({"loaded": None, "disk": "0.9.0", "stale": False}, "versionServerOlder", ["0.9.0", "0.16.1"]),
            ({"loaded": "0.16.10", "disk": "0.16.10", "stale": False}, "versionDesktopOlder", ["0.16.1", "0.16.10"]),
        ]
        out = self.notices([c[0] for c in cases])
        for (server, key, args), got in zip(cases, out):
            self.assertEqual((got["key"], got["args"]), (key, args), server)
            self.assertEqual(got["id"], " ".join(str(a) for a in [key, *args]))

    def test_nothing_when_they_agree_or_nothing_is_known(self):
        servers = [stale(("serve", "0.16.1"), ("gateway", "0.16.1")), {"loaded": None, "disk": "0.16.1", "stale": False},
                   None, {}, "0.15", {"loaded": "<b>", "disk": "1 2", "stale": True}]
        self.assertEqual(self.notices(servers), [None] * len(servers))

    def test_shown_in_the_gallery_and_closed_for_the_session(self):
        d = stub_module(self.EXPORTS)
        (d / "jsx.mjs").write_text(TREE_JSX, "utf-8")
        body = f"""
        const out = {{}}
        const text = n => n && n.props.children[0].props.children
        out.equal = (m.$server.set({{ loaded: m.PLUGIN_VERSION, disk: m.PLUGIN_VERSION, stale: false }}), m.VersionNotice())
        m.$server.set({json.dumps(stale(("serve", "0.1.0"), disk="0.16.1"))})
        const shown = m.VersionNotice()
        out.shown = text(shown)
        out.role = shown.props.role
        shown.props.children[1].props.onClick()
        out.closed = m.VersionNotice()
        m.$server.set({{ loaded: '0.1.0', disk: '0.1.0', stale: false }})
        out.next = text(m.VersionNotice())
        console.log(JSON.stringify(out))
        """
        out = run_node(d, body)
        self.assertIsNone(out["equal"])
        self.assertEqual(out["shown"], "versionRestartServe")  # the stub's t() gives the key
        self.assertEqual(out["role"], "status")
        self.assertIsNone(out["closed"])
        self.assertEqual(out["next"], "versionServerOlder")  # another mismatch shows at once

    def test_the_list_poll_feeds_it(self):
        src = (PLUGIN / "desktop" / "plugin.js").read_text("utf-8")
        load = src[src.index("async function loadList(ctx)"):]
        load = load[:load.index("\n}\n")]
        self.assertIn("$server.set(", load)
        self.assertIn("jsx(VersionNotice, {})", src)

    def test_strings_in_english_and_hungarian(self):
        body = f"""
        const keys = {json.dumps(VERSION_KEYS + ["versionRestartMany"])}
        const args = {{ versionRestartMany: [2, '0.15.0', '0.16.1'], versionRestartWorker: ['0.15.0', '0.16.1', 'compute-host'] }}
        const call = (k, v) => (typeof v === 'function' ? v(...(args[k] || ['0.15.0', '0.16.1'])) : v)
        console.log(JSON.stringify(Object.fromEntries(['en', 'hu'].map(l =>
          [l, Object.fromEntries(keys.map(k => [k, m.STRINGS[l][k] === undefined ? null : call(k, m.STRINGS[l][k])]))]))))
        """
        out = run_node(stub_module(self.EXPORTS), body)
        for k in VERSION_KEYS + ["versionRestartMany"]:
            self.assertTrue(out["en"][k] and out["hu"][k], k)
            self.assertNotEqual(out["en"][k], out["hu"][k], k)
        for lang in ("en", "hu"):
            for k in RESTART_KEYS + ["versionServerOlder", "versionDesktopOlder", "versionRestartMany"]:
                self.assertIn("0.15.0", out[lang][k], (lang, k))
                self.assertIn("0.16.1", out[lang][k], (lang, k))
            self.assertIn("hermes gateway restart", out[lang]["versionRestartGateway"])
            self.assertIn("hermes serve / dashboard", out[lang]["versionRestartServe"])
            self.assertIn("hermes gateway restart", out[lang]["versionRestartServe"])  # ...is not enough
            self.assertIn("compute-host", out[lang]["versionRestartWorker"])
            self.assertIn("dashboard.turn_isolation", out[lang]["versionRestartCompute"])
            self.assertNotIn("disable", out[lang]["versionRestartCompute"])  # it takes no reload
            for k in RELOAD_KEYS:
                text = out[lang][k]
                self.assertIn("hermes plugins disable hermes-artifacts", text, (lang, k))
                self.assertLess(text.index("hermes plugins disable hermes-artifacts"),
                                text.index("hermes plugins enable hermes-artifacts"), (lang, k))
                self.assertIn("Desktop › Plugins", text, (lang, k))
                low = text.lower()
                first_restart = min(i for i in (low.find("restart"), low.find("újra")) if i >= 0)
                self.assertLess(text.index("hermes plugins enable"), first_restart, (lang, k))  # restart only after
            self.assertIn("2", out[lang]["versionRestartMany"])
            self.assertIn("hermes serve / dashboard", out[lang]["versionRestartMany"])
            self.assertIn("hermes plugins update hermes-artifacts", out[lang]["versionServerOlder"])
            self.assertIn("Desktop › Plugins", out[lang]["versionServerOlder"])
            self.assertNotIn("gateway", out[lang]["versionRestart"])
        self.assertEqual(out["en"]["versionRestartServe"],
                         "The Hermes backend this Desktop connects to (hermes serve / dashboard) still runs hermes-artifacts "
                         "0.15.0; 0.16.1 is installed. On the server run hermes plugins disable hermes-artifacts, then hermes plugins "
                         "enable hermes-artifacts (next time, update from Desktop › Plugins). Still shown? Restart that process: "
                         "hermes gateway restart alone doesn’t.")


@unittest.skipIf(NODE is None, "node not installed")
class OpResendTests(unittest.TestCase):
    """A page's write whose connection dropped before its answer (Hermes never resends a POST whose body went
    out) goes once more when the gateway applies it at most once; an HTTP answer is never resent."""

    EXPORTS = "\nexport { postOp }\n"
    RESET = "Error invoking remote method 'hermes:api': Error: read ECONNRESET"

    def run_op(self, op, args, fails):
        body = f"""
        const calls = [], fails = {json.dumps(fails)}
        const ctx = {{ rest: async (url, opts) => {{
          calls.push({{ url, opts }})
          const f = fails[calls.length - 1]
          if (f) throw new Error(f)
          return {{ ok: true, version: 3 }}
        }} }}
        let value = null, error = null
        try {{ value = await m.postOp(ctx, 'd-1', {json.dumps(op)}, {json.dumps(args)}) }} catch (e) {{ error = String(e.message) }}
        console.log(JSON.stringify({{ calls, value, error }}))
        """
        return run_node(stub_module(self.EXPORTS), body)

    def test_a_reset_save_goes_once_more_and_the_page_gets_its_answer(self):
        args = {"files": {"deck.json": "{}"}, "base_version": 2}
        out = self.run_op("save", args, [self.RESET])
        self.assertEqual(out["value"], {"ok": True, "version": 3})
        self.assertEqual([c["opts"]["body"] for c in out["calls"]], [{"op": "save", "args": args}] * 2)
        self.assertEqual(out["calls"][0]["url"], "/artifacts/d-1/op")

    def test_a_socket_hang_up_doc_batch_under_its_client_ids_goes_once_more(self):
        args = {"ops": [{"op": "batch", "entries": [{"cid": "p.1", "ops": [{"op": "replace", "block": "b", "md": "x"}]}]}]}
        out = self.run_op("doc.edit", args, ["socket hang up"])
        self.assertEqual((len(out["calls"]), out["value"]), (2, {"ok": True, "version": 3}))

    def test_a_board_edit_under_its_client_id_goes_once_more_and_is_applied_once(self):
        import _browser  # noqa: F401 - the plugin's package on the path, over a store of the tests' own
        from hermes_artifacts import boards, store
        ops = [{"op": "add", "items": [{"type": "note", "text": "Call"}], "cid": "p-1"}]
        out = self.run_op("board.edit", {"ops": ops, "base_rev": 0}, [self.RESET])
        self.assertEqual((len(out["calls"]), out["value"]), (2, {"ok": True, "version": 3}))
        aid = store.publish(title="B", type="board", files={"board.json": {"items": []}})["id"]
        first, again = (boards.apply(aid, call["opts"]["body"]["args"]["ops"], by="user") for call in out["calls"])
        self.assertEqual((again["ok"], again["rev"]), (True, first["rev"]))
        self.assertEqual(len(boards.read(aid)["items"]), 1)

    def test_a_board_restore_sent_again_is_done_once(self):
        from hermes_artifacts import api, boards, store
        out = self.run_op("board.restore", {"rev": 1, "cid": "r-1"}, [self.RESET])
        self.assertEqual((len(out["calls"]), out["error"]), (2, None))
        aid = store.publish(title="B", type="board", files={"board.json": {"items": []}})["id"]
        boards.apply(aid, [{"op": "add", "items": [{"type": "box", "text": "x"}]}], by="user")
        first, again = (api.handle("POST", f"artifacts/{aid}/op", {}, {"op": "board.restore", "args": call["opts"]["body"]["args"]}) for call in out["calls"])
        self.assertEqual((again["ok"], again["rev"]), (True, first["rev"]))

    def test_every_op_that_restores_is_known_inside_an_edit_too(self):
        cases = [["history.restore", {}], ["doc.restore", {}], ["sheet.restore", {}], ["board.restore", {}],
                 ["board.edit", {"ops": [{"op": "restore"}]}], ["doc.edit", {"ops": [{"op": "restore"}]}], ["sheet.edit", {"ops": [{"op": "set"}, {"op": "restore"}]}],
                 ["board.edit", {"ops": [{"op": "add"}]}], ["save", {"ops": [{"op": "restore"}]}], ["board.edit", {}]]
        out = run_node(stub_module("\nexport { restores }\n"), f"console.log(JSON.stringify({json.dumps(cases)}.map(([op, a]) => m.restores(op, a))))")
        self.assertEqual(out, [True] * 7 + [False] * 3)

    def test_it_is_resent_once_only(self):
        out = self.run_op("save", {"files": {"deck.json": "{}"}, "base_version": 2}, [self.RESET, self.RESET])
        self.assertEqual((len(out["calls"]), out["error"]), (2, self.RESET))

    def test_an_http_answer_or_a_write_not_safe_twice_is_not_resent(self):
        for op, args, fail in (("save", {"files": {"deck.json": "{}"}, "base_version": 2}, '500: {"detail":"read ECONNRESET"}'),
                               ("save", {"files": {"deck.json": "{}"}}, self.RESET),
                               ("sheet.edit", {"ops": [{"op": "set"}], "base_rev": 4}, self.RESET),
                               ("board.edit", {"ops": [{"op": "add"}], "base_rev": 4}, self.RESET),
                               ("board.edit", {"ops": [{"op": "restore", "rev": 2, "cid": "p-1"}]}, self.RESET),
                               ("board.restore", {"rev": 2}, self.RESET),
                               ("doc.edit", {"ops": [{"op": "replace", "block": "b", "md": "x"}]}, self.RESET)):
            out = self.run_op(op, args, [fail])
            self.assertEqual((len(out["calls"]), out["error"]), (1, fail), op)

    def test_the_bridge_sends_page_ops_through_it(self):
        src = (PLUGIN / "desktop" / "plugin.js").read_text("utf-8")
        bridge = src[src.index("function useBridge("):]
        self.assertIn("const op = () => postOp(ctx, aid, m.op, wish ? wish.args : m.args || {})", bridge)


@unittest.skipIf(NODE is None, "node not installed")
class LiveOverRpcTests(unittest.TestCase):
    """A live query whose HTTP answer is no_ctx (the profile's API runs where Hermes never loaded the plugin) runs
    over the plugin's RPC in the same agent; every other answer and op stays on HTTP."""

    NO_CTX = {"status": "error", "message": "set plugins.isolation", "no_ctx": "tag1"}

    def run_op(self, op="dataset.run", http=None, owner=None, replies=None):
        body = f"""
        const sdk = await import('./sdk.mjs'), rpc = [], replies = {json.dumps(replies or [])}
        let owner = {json.dumps(owner)}
        sdk.host.state.focusedSessionOwner = {{ get: () => owner }}
        const answer = (route, method, params) => {{
          rpc.push({{ route, method, params }})
          const r = replies.shift()
          if (r && r.throws) throw new Error(r.throws)
          return r
        }}
        sdk.host.request = async (method, params) => answer(null, method, params)
        sdk.host.requestProfile = async (route, method, params) => answer(route.connectionId + '/' + route.profile, method, params)
        const ctx = {{ rest: async () => {{ owner = {{ connectionId: 'local', profile: 'moved' }}; return {json.dumps(http or self.NO_CTX)} }} }}
        let value = null, error = null
        try {{ value = await m.postOp(ctx, 'd-1', {json.dumps(op)}, {{ id: 'q' }}) }} catch (e) {{ error = String(e.message) }}
        console.log(JSON.stringify({{ rpc, value, error }}))
        """
        return run_node(stub_module("\nexport { postOp }\n"), body)

    def test_a_no_ctx_answer_runs_over_rpc_in_the_agent_the_page_used(self):
        ok = {"status": "ok", "rows": []}
        for op in ("dataset.run", "dataset.call", "dataset.test"):
            out = self.run_op(op, owner={"connectionId": "local", "profile": "work"},
                              replies=[{"job": "j1"}, {"pending": True}, {"value": ok}])
            self.assertEqual(out["value"], ok, op)
            self.assertEqual(out["rpc"], [
                {"route": "local/work", "method": "plugin.hermes-artifacts.dataset.start",
                 "params": {"artifact": "d-1", "op": op, "args": {"id": "q"}, "home": "tag1"}},
                *[{"route": "local/work", "method": "plugin.hermes-artifacts.dataset.result", "params": {"job": "j1"}}] * 2])

    def test_without_a_connection_the_profile_goes_in_the_call(self):
        out = self.run_op(owner={"connectionId": "", "profile": "work"}, replies=[{"job": "j1"}, {"value": {"status": "ok"}}])
        self.assertEqual([(c["route"], c["params"]["profile"]) for c in out["rpc"]], [(None, "work")] * 2)

    def test_any_other_answer_or_op_stays_on_http(self):
        for op, http in (("dataset.run", {"status": "ok"}), ("dataset.run", {"status": "approval"}),
                         ("dataset.edit", self.NO_CTX), ("save", self.NO_CTX)):
            out = self.run_op(op, http=http)
            self.assertEqual((out["rpc"], out["value"]), ([], http), op)

    def test_when_it_cannot_start_the_page_gets_the_http_answer(self):
        out = self.run_op(replies=[{"throws": "unknown method"}])
        self.assertEqual((out["value"], len(out["rpc"])), ({"status": "error", "message": "set plugins.isolation"}, 1))

    def test_a_query_that_failed_there_is_an_error(self):
        self.assertEqual(self.run_op(replies=[{"job": "j1"}, {"error": "gone"}])["error"], "gone")


# The English strings as the plugin's t() gives them (a function key is called with its arguments).
T_EN = "const t = (k, ...a) => typeof m.STRINGS.en[k] === 'function' ? m.STRINGS.en[k](...a) : m.STRINGS.en[k]\n"


@unittest.skipIf(NODE is None, "node not installed")
class ShellToolsTests(unittest.TestCase):
    """The open artifact's shell: Versions, comment pins, keyboard shortcuts, Edit, Alt+click."""

    def test_new_strings_are_in_english_and_hungarian(self):
        keys = ["versionViewing", "versionBack", "versionRestore", "versionRestored", "versionRestoredFrom", "versionKept", "versionAgain", "versionNoChanges",
                "fileAdded", "fileRemoved", "fileChanged", "moreFiles", "hidePins", "showPins", "commentTip", "shortcuts",
                "shortcutsPage", "keyShortcuts", "keyEscape", "keySendComment", "keyAltClick", "editMenu", "undo", "redo", "find"]
        out = run_node(stub_module("\nexport { STRINGS }\n"), "console.log(JSON.stringify({ en: Object.keys(m.STRINGS.en), hu: Object.keys(m.STRINGS.hu) }))")
        for k in keys:
            self.assertIn(k, out["en"], k)
            self.assertIn(k, out["hu"], k)

    def test_a_version_bar_names_each_files_change(self):
        changes = [{"kind": "edited", "name": "index.html", "lines": ["-a", "+b"], "added": 1, "removed": 1},
                   {"kind": "added", "name": "logo.png", "lines": None, "added": 0, "removed": 0},
                   {"kind": "edited", "name": "big.json", "lines": None, "added": 0, "removed": 0},
                   {"kind": "removed", "name": "old.css", "lines": ["-x"], "added": 0, "removed": 1}]
        body = T_EN + f"console.log(JSON.stringify([m.versionChangeText(t, {json.dumps(changes)}), m.versionChangeText(t, [])]))"
        out = run_node(stub_module("\nexport { STRINGS, versionChangeText }\n"), body)
        self.assertEqual(out, ["index.html +1 −1, logo.png added, big.json changed, 1 more", "No changes"])

    def test_a_version_row_says_what_that_version_changed(self):
        rows = [{"what": "created"}, {"what": "restored", "restored": 2}, {"what": "kept"}, {"what": "again", "restored": 2},
                {"what": "edited", "things": [{"t": "page"}, {"t": "source", "name": "sales", "kind": "added"}, {"t": "files", "n": 3, "name": None}]}]
        body = T_EN + f"console.log(JSON.stringify({json.dumps(rows)}.map(s => m.versionSummaryText(t, s))))"
        out = run_node(stub_module("\nexport { STRINGS, versionSummaryText }\n"), body)
        self.assertEqual(out, ["Created", "Restored from v2", "Your edit, kept beside a newer version", "v2 again, after your kept edit", "Changed the page, sales, 3 files"])

    def test_the_shell_lets_a_doc_read_a_past_revision(self):
        src = (PLUGIN / "desktop" / "plugin.js").read_text("utf-8")
        passing = src[src.index("const PASS_OPS"):src.index("])", src.index("const PASS_OPS"))]
        self.assertIn("'doc.at'", passing)
        bridge = (PLUGIN / "hermes_artifacts" / "assets" / "bridge.js").read_text("utf-8")
        self.assertIn('call("doc.at", { tab: tab || null, rev: rev })', bridge)

    def test_restore_posts_the_op_then_shows_the_newest(self):
        body = """
        const calls = []
        const ctx = { storage: { get: () => null, set() {} }, rest: async (url, opts) => {
          calls.push({ url, body: opts?.body || null })
          if (url.endsWith('/op')) return { ok: true, version: 4, restored: 2 }
          return { artifacts: [] }
        } }
        m.$shown.set(2)
        await m.restoreVersion(ctx, 'a-1', 2)
        console.log(JSON.stringify({ op: calls[0], shown: m.$shown.get(), listed: calls.some(c => c.url.startsWith('/artifacts?') || c.url === '/artifacts') }))
        """
        out = run_node(stub_module("\nexport { restoreVersion, $shown }\n"), body)
        self.assertEqual(out["op"], {"url": "/artifacts/a-1/op", "body": {"op": "history.restore", "args": {"version": 2}}})
        self.assertEqual((out["shown"], out["listed"]), (None, True))

    def test_live_types_keep_versions_to_their_own_history(self):
        src = (PLUGIN / "desktop" / "plugin.js").read_text("utf-8")
        menu = src[src.index("function TitleMenu("):src.index("function TitleButton(")]
        self.assertIn("...(LIVE_TYPES.has(art.type) || pageHistory ? [] : [{ icon: 'history', label: t('versions')", menu)
        self.assertIn("const older = shown !== null && !LIVE_TYPES.has(art.type)", src)
        self.assertIn("older ? jsx(VersionBar, ", src)
        # a page's own "history" View command is a row of the title menu, not one of its View list
        self.assertIn("const viewItems = pageView.filter(c => c !== pageHistory && ", menu)
        self.assertIn("{ ...pageRow(pageHistory), icon: 'history', label: t('pageHistory') }", menu)

    def test_comments_are_read_again_when_a_sheets_cells_moved_and_not_for_a_typed_cell(self):
        import _browser  # noqa: F401 - the plugin's package on the path, over a store of the tests' own
        from hermes_artifacts import sheets, store
        aid = store.publish(title="S", type="sheet", files={"sheet.json": {"sheets": [{"name": "A", "rows": [["a", 1], ["b", 2]]}]}})["id"]
        sid = sheets.load(aid)["sheets"][0]["id"]
        answers = [sheets.apply(aid, [{"op": "batch", "entries": [{"cid": f"p-{i}", "sheet": sid, "base": i + 1, "ops": [op]}]}], by="user")
                   for i, op in enumerate(({"op": "set", "at": "A1", "values": [["x"]]}, {"op": "insert_rows", "at": 1, "n": 1}))]
        body = f"""
        const calls = [], ctx = {{ rest: async url => (calls.push(url), {{ comments: [{{ id: 'c' }}] }}) }}
        m.$list.set([{{ id: 'a-1', type: 'sheet', versions: [1] }}, {{ id: 'a-2', type: 'sheet', versions: [1] }}]); m.$selected.set('a-1')
        const asked = async run => {{ calls.length = 0; run(); await new Promise(r => setTimeout(r, 5)); return calls.length }}
        const none = await asked(() => m.reloadPins(ctx, 'a-1'))
        m.$comments.set([{{ id: 'c' }}])
        console.log(JSON.stringify({{ moved: {json.dumps(answers)}.map(m.cellsMoved), none, open: await asked(() => m.reloadPins(ctx, 'a-1')), other: await asked(() => m.reloadPins(ctx, 'a-2')) }}))
        """
        out = run_node(stub_module("\nexport { cellsMoved, reloadPins, $list, $selected, $comments }\n"), body)
        self.assertEqual(out, {"moved": [False, True], "none": 0, "open": 1, "other": 0})

    def test_the_header_knows_which_types_have_their_own_comment_control(self):
        types = ROOT / "plugin" / "hermes_artifacts" / "types"
        own = {p.parent.name for p in types.glob("*/*.js") if p.parent.name != "_kit" and "kit.commentControl()" in p.read_text(encoding="utf-8")}
        line = next(x for x in (PLUGIN / "desktop" / "plugin.js").read_text("utf-8").splitlines() if x.startswith("const ownCommentTypes = "))
        self.assertEqual(set(re.findall(r"'([a-z-]+)'", line)), own)

    def test_a_page_with_its_own_comment_control_drops_the_headers(self):
        body = """
        const seen = []
        m.showChrome({ comments: true }); seen.push(m.$pageComments.get())
        m.showChrome({}); seen.push(m.$pageComments.get())
        m.onPageEvent('pins-hide', { on: true }); seen.push(m.$pinsHidden.get())
        m.onPageEvent('comments-list', {}); seen.push(m.$panel.get())
        console.log(JSON.stringify(seen))
        """
        self.assertEqual(run_node(stub_module("\nexport { showChrome, onPageEvent, $pageComments, $pinsHidden, $panel }\n"), body), [True, False, True, True])
        src = (PLUGIN / "desktop" / "plugin.js").read_text("utf-8")
        self.assertIn("pageComments ? null : jsxs('div', {", src[src.index("$pageComments)"):])
        self.assertIn("rec.comments = a.comments === true", src)

    def test_hidden_pins_reach_the_page_with_its_threads(self):
        body = """
        const posted = [], portRef = { current: { postMessage: x => posted.push(x) } }
        m.$pinsHidden.set(true); m.sendPins(portRef)
        m.$pinsHidden.set(false); m.sendPins(portRef)
        console.log(JSON.stringify(posted.filter(x => x.event === 'pins-hidden').map(x => x.detail.on)))
        """
        self.assertEqual(run_node(stub_module("\nexport { sendPins, $pinsHidden }\n"), body), [True, False])

    def test_the_shortcut_list_takes_the_pages_own_after_the_shells(self):
        page = [{"keys": "V", "label": "Select"}, {"keys": " ctrl+/ ", "label": "Mine"}, {"keys": "", "label": "No keys"},
                {"keys": "H", "label": 5}, "junk", {"keys": "Shift+1", "label": "Fit"}]
        body = T_EN + f"""
        const lists = m.shortcutLists(t, m.pageShortcutList({json.dumps(page)}))
        console.log(JSON.stringify({{ shell: lists.shell.map(s => s.keys), page: lists.page, none: m.pageShortcutList(null) }}))
        """
        out = run_node(stub_module("\nexport { STRINGS, shortcutLists, pageShortcutList }\n"), body)
        self.assertEqual(out["shell"], ["Ctrl+/", "Esc", "Ctrl+Enter", "Alt+click"])
        self.assertEqual(out["page"], [{"keys": "V", "label": "Select"}, {"keys": "Shift+1", "label": "Fit"}])
        self.assertEqual(out["none"], [])

    def test_a_pages_view_exports_and_shortcut_groups_are_taken_as_short_text(self):
        body = """
        const long = 'x'.repeat(200)
        console.log(JSON.stringify({
          view: m.pageViewList([{ id: 'grid', label: ' All slides ', on: true }, { id: 'zoom', label: 'Zoom', keys: 'Ctrl+=', disabled: true }, { label: 'no id' }, 'junk', { id: long, label: long }]),
          exports: m.pageExportList([{ id: 'pdf', label: 'PDF' }, { id: 'pptx', label: 'Native', group: 'PowerPoint' }, { label: 'no id' }, null]),
          keys: m.pageShortcutList([{ keys: 'R', label: 'Rectangle', group: ' Insert ' }, { keys: 'T', label: 'Text', group: 5 }]),
          none: [m.pageViewList(null), m.pageExportList({})]
        }))
        """
        out = run_node(stub_module("\nexport { pageViewList, pageExportList, pageShortcutList }\n"), body)
        self.assertEqual(out["view"][:2], [{"id": "grid", "label": "All slides", "keys": "", "on": True, "disabled": False},
                                           {"id": "zoom", "label": "Zoom", "keys": "Ctrl+=", "on": False, "disabled": True}])
        self.assertEqual([len(out["view"]), len(out["view"][2]["id"]), len(out["view"][2]["label"])], [3, 40, 60])
        self.assertEqual(out["exports"], [{"id": "pdf", "label": "PDF"}, {"id": "pptx", "label": "Native", "group": "PowerPoint"}])
        self.assertEqual(out["keys"], [{"keys": "R", "label": "Rectangle", "group": "Insert"}, {"keys": "T", "label": "Text"}])
        self.assertEqual(out["none"], [[], []])

    def test_edit_shows_only_what_the_page_handles(self):
        body = """
        console.log(JSON.stringify({
          none: m.editMenuCommands(m.pageEditList(undefined)).map(c => c.command),
          some: m.editMenuCommands(m.pageEditList(['find', 'undo', 'bogus', '__proto__'])).map(c => [c.command, c.keys])
        }))
        """
        out = run_node(stub_module("\nexport { editMenuCommands, pageEditList }\n"), body)
        self.assertEqual(out, {"none": [], "some": [["undo", "Ctrl+Z"], ["find", "Ctrl+F"]]})

    def test_an_alt_click_pick_starts_a_comment_without_comment_mode(self):
        body = """
        const rect = { left: 10, top: 20, width: 100, height: 30 }
        m.$picking.set(false)
        m.onPageEvent('picked', { selector: '#a', text: 'Hi', label: 'Hi', rect, k: 1 })
        const plain = m.$draft.get()
        m.onPageEvent('picked', { selector: '#a', text: 'Hi', label: 'Hi', rect, k: 2, alt: true })
        console.log(JSON.stringify({ plain, alt: m.$draft.get()?.anchor?.selector ?? null, k: m.$draft.get()?.k ?? null }))
        """
        out = run_node(stub_module("\nexport { onPageEvent, $picking, $draft }\n"), body)
        self.assertEqual(out, {"plain": None, "alt": "#a", "k": 2})
