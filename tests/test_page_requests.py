"""What a page sends to Hermes: only what its type may, as the person saw it (refused, never cut), and one odd message
never hides the others."""

import json
import os
import random
import shutil
import subprocess
import sys
import tempfile
import _tmp  # noqa: F401  (this run's temporary files go in one folder, removed at exit)
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "plugin"))
os.environ.setdefault("HERMES_ARTIFACTS_DIR", tempfile.mkdtemp(prefix="hermes-artifacts-test-"))

from hermes_artifacts import api, model_reads, store  # noqa: E402


def op(aid, name, **args):
    return api.handle("POST", f"artifacts/{aid}/op", {}, {"op": name, "args": args})


def publish(kind):
    files = {"doc": {"doc.md": "# T"}, "sheet": {"sheet.json": {"sheets": [{"name": "S", "rows": [["x"]]}]}},
             "board": {"board.json": {"items": []}}, "page": {"index.html": "<p>x</p>"}}
    return store.publish(files=files[kind], title="T", type=kind)["id"]


class RequestTests(unittest.TestCase):
    def refused(self, aid, name, **args):
        before = len(store.inbox_list(aid))
        with self.assertRaises(api.ApiError) as refusal:
            op(aid, name, **args)
        self.assertEqual(refusal.exception.status, 400)
        self.assertEqual(len(store.inbox_list(aid)), before)

    def test_only_a_page_of_the_type_asks_as_that_type(self):
        for kind in ("doc", "sheet", "board"):
            self.refused(publish("page"), f"{kind}.ask", text="do this")
            self.assertTrue(op(publish(kind), f"{kind}.ask", text="do this")["ok"])

    def test_what_is_kept_is_what_was_sent_without_unknown_fields(self):
        doc, sheet, board = publish("doc"), publish("sheet"), publish("board")
        op(doc, "doc.ask", kind="convert", text="t" * 4000, tab="t-1", blocks=["b-1"], selection="s" * 5000, target="design", secret="no")
        self.assertEqual(store.inbox_list(doc)[0]["data"], {"kind": "convert", "tab": "t-1", "blocks": ["b-1"], "selection": "s" * 5000, "target": "design"})
        self.assertEqual(len(store.inbox_list(doc)[0]["text"]), 4000)
        op(sheet, "sheet.ask", text="t", sheet="s1", tab="S", range="A1:B2", selection="1", sheetTitle="no")
        self.assertEqual(store.inbox_list(sheet)[0]["data"], {"sheet": "s1", "tab": "S", "range": "A1:B2", "selection": "1"})
        op(board, "board.ask", text="t", ids=[str(i) for i in range(100)])
        self.assertEqual(len(store.inbox_list(board)[0]["data"]["ids"]), 100)

    def test_too_long_or_of_the_wrong_kind_is_refused_whole(self):
        doc, page = publish("doc"), publish("page")
        for args in ({"text": "t" * 4001}, {"text": " "}, {"text": ["t"]}, {"text": "t", "selection": "s" * 8000}, {"text": "t", "tab": {"a": 1}},
                     {"text": "t", "blocks": "b-1"}, {"text": "t", "blocks": [1]}, {"text": "t", "kind": "order"}, {"text": "t", "target": "x" * 9000}):
            with self.subTest(args=str(args)[:60]):
                self.refused(doc, "doc.ask", **args)
        for name in ("send", "ask"):
            self.refused(page, name, text="t", data={"x": "y" * 8000})
            self.assertTrue(op(page, name, text="t", data={"x": "y" * 7000})["ok"])

    def test_a_line_separator_in_a_message_hides_no_message(self):
        page = publish("page")
        words = ["fine", "a\u2028b\u2029c\x85d", "after"]
        ids = [store.inbox_add(page, text)["id"] for text in words]
        self.assertEqual([i["text"] for i in store.inbox_list(page)], words)
        with store._inbox_path().open("a", encoding="utf-8") as f:
            f.write('{"id": "cut sho\n')  # a crash
        self.assertEqual(store.inbox_ack(ids[:1]), 1)
        self.assertEqual([i["text"] for i in store.inbox_list(page)], words[1:])


class BusyTests(unittest.TestCase):
    def test_an_edit_that_waited_too_long_is_told_to_try_again_never_refused(self):
        board, deck = publish("board"), store.publish(files={"deck.json": {"title": "D", "slides": [{"id": "s1"}]}, "slides/s1.html": "<p>x</p>"}, title="D", type="slides")["id"]
        doc, sheet = publish("doc"), publish("sheet")
        insert = {"op": "insert", "after": None, "md": "w", "cid": "p.1"}
        edits = ((doc, "doc.edit", {"ops": [insert]}), (doc, "doc.edit", {"ops": [{"op": "batch", "entries": [{"cid": "p.2", "via": "edit", "ops": [insert]}]}]}),
                 (sheet, "sheet.edit", {"ops": [{"op": "batch", "entries": [{"cid": "a", "ops": [{"op": "set", "range": "A1", "values": [["w"]]}]}]}]}),
                 (board, "board.edit", {"ops": [{"op": "add", "cid": "a", "items": [{"type": "note", "text": "w", "x": 0, "y": 0}]}]}),
                 (deck, "save", {"files": {"slides/s1.html": "<p>w</p>"}, "base_version": 1}))
        for aid, _, _ in edits:
            api.handle("GET", f"artifacts/{aid}/html", {}, None)  # opened
        holder = os.open(store.root() / "meta.lock", os.O_RDWR)  # as another process holds it
        try:
            store._lock_file(holder)
            for aid, name, args in edits:
                with self.subTest(name), mock.patch.object(store, "META_LOCK_WAIT", 0.05), self.assertRaises(api.ApiError) as busy:
                    op(aid, name, **args)
                self.assertEqual(busy.exception.status, 503)
        finally:
            os.close(holder)
        for aid, name, args in edits:
            self.assertTrue(op(aid, name, **args)["ok"], name)  # the same edit, sent again


class ModelNameTests(unittest.TestCase):
    def test_equal_names_are_numbered_in_one_go_each(self):
        class Counted(dict):
            looks = 0

            def __contains__(self, key):
                Counted.looks += 1
                return super().__contains__(key)
        used = Counted()
        steps = [model_reads._step(name, used) for name in ("Wall", "Wall", "Wall~2", "Wall", "Door", "Wall~2")]
        self.assertEqual(steps, ["Wall", "Wall~2", "Wall~2~2", "Wall~3", "Door", "Wall~2~3"])
        for _ in range(3000):
            model_reads._step("Wall", used)
        self.assertLess(Counted.looks, 6100)


    @unittest.skipUnless(shutil.which("node"), "node is not on PATH")
    def test_the_page_and_the_server_number_equal_names_as_ever(self):
        def as_ever(names):
            used, steps = set(), []
            for name in names:
                step, n = name, 1
                while step in used:
                    n += 1
                    step = f"{name}~{n}"
                used.add(step)
                steps.append(step)
            return steps
        pick = random.Random(7)
        names = [pick.choice(("Wall", "Wall~2", "Wall~2~2", "Wall~3", "Door", "__proto__", "constructor")) for _ in range(400)]
        script = """
const elements = require(process.argv[1]), names = JSON.parse(process.argv[2]);
const mesh = name => ({ name, children: [], isMesh: true, traverse(see) { see(this); } });
const keys = names => elements.describe({ children: names.map(mesh) }, o => ({ name: o.name, props: {} }), () => 1).map(e => e.key);
const started = Date.now();
keys(Array(20000).fill("Wall"));
console.log(JSON.stringify({ keys: keys(names), ms: Date.now() - started }));
"""
        elements = ROOT / "plugin/hermes_artifacts/types/model/elements.js"
        ran = subprocess.run(["node", "-e", script, str(elements), json.dumps(names)], capture_output=True, text=True, check=True, timeout=60)
        page, used = json.loads(ran.stdout), {}
        self.assertEqual(page["keys"], as_ever(names))
        self.assertEqual([model_reads._step(name, used) for name in names], as_ever(names))
        self.assertLess(page["ms"], 5000)  # 20,000 of one name


class DrawingTests(unittest.TestCase):
    def test_a_drawing_loads_nothing_from_outside(self):
        svg = '<svg xmlns="http://www.w3.org/2000/svg">{}</svg>'
        for part in ("<style>@import 'https://e.example/a.css';</style>", "<style>a{fill:url(https://e.example/a)}</style>",
                     "<style>a{fill:url( '//e.example/a')}</style>", '<rect fill="url(https://e.example/a)"/>', '<rect style="fill:u\\72 l(https://e.example/a)"/>',
                     '<rect fill="&#117;rl(https://e.example/a)"/>', "<style>@\\69mport 'https://e.example'</style>",
                     "<style>a{x:'/*';fill:url(https://e.example/a);y:'*/'}</style>", '<style>a{background:image-set("https://e.example/a" 1x)}</style>'):
            with self.subTest(part), self.assertRaises(ValueError):
                store.safe_svg("a.svg", svg.format(part))
        for part in ('<rect fill="url(#a)" data-name="Image(1)"/>', "<style>a{fill:url( '#a' )} b{fill:url(data:image/png;base64,AA)}</style>"):
            with self.subTest(part):
                self.assertTrue(store.safe_svg("a.svg", svg.format(part)))


if __name__ == "__main__":
    unittest.main()
