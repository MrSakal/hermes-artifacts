"""The kept formula process (calc.py + calc_worker.js): started like the one-shot runner (same argv flags,
environment, folder, no shell), reused, answers the same as a one-shot process, safe under concurrent calls,
killed on a timeout, replaced when it dies or its files change, ended when idle and on unload; a computation
it cannot take runs as a one-shot process."""

import json
import os
import random
import shutil
import subprocess
import sys
import tempfile
import _tmp  # noqa: F401  (this run's temporary files go in one folder, removed at exit)
import threading
import time
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
PLUGIN = ROOT / "plugin"
sys.path.insert(0, str(PLUGIN))
sys.path.insert(0, str(ROOT / "tests"))
os.environ.setdefault("HERMES_ARTIFACTS_DIR", tempfile.mkdtemp(prefix="hermes-artifacts-test-"))

from hermes_artifacts import calc  # noqa: E402

BOOK = [{"name": "S", "cells": {"A1": 2, "A2": 3, "A3": "=A1*A2", "B1": "=SUM(A1:A3)", "B2": "=1/0"}, "charts": []},
        {"name": "T", "cells": {"A1": "=S!A3+1", "A2": "=UPPER(\"x\")"}, "charts": []}]


def script(text: str) -> Path:
    fd, path = tempfile.mkstemp(suffix=".js")
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        f.write(text)
    return Path(path)


@unittest.skipUnless(shutil.which("node"), "node is not on PATH")
class WorkerTests(unittest.TestCase):
    def setUp(self):
        calc.shutdown()
        calc._state["off_until"] = 0.0
        calc._node.update(path=None, at=None)

    def tearDown(self):
        calc.shutdown()
        calc._state["off_until"] = 0.0

    def worker(self):
        return calc._state["worker"]

    def test_kept_and_reused_with_the_one_shot_answers(self):
        node = calc.node_path()
        first = calc.run(BOOK)
        w = self.worker()
        self.assertIsNotNone(w)
        self.assertEqual(calc.run(BOOK), first)
        self.assertIs(self.worker(), w)  # the same process
        data = calc.json.dumps({"locale": "en", "sheets": BOOK}, separators=(",", ":")).encode()
        self.assertEqual(calc._once(node, data, BOOK), first)  # what a one-shot runner gives
        self.assertEqual(first[0]["A3"], 6)
        self.assertEqual(first[1]["A1"], 7)
        self.assertEqual(first[0]["B2"], {"error": "#DIV/0!"})
        t = time.perf_counter()
        calc.run(BOOK)
        self.assertLess(time.perf_counter() - t, 0.1)  # no node start

    def whole(self, book):
        """Every value of ``book`` computed by a new process, its cells written in the opposite order."""
        turned = [{**s, "cells": dict(reversed(s["cells"].items()))} for s in book]
        return self.shown(calc._once(calc.node_path(), calc._request("en", sheets=turned), turned))

    def shown(self, values):
        return json.dumps([{k: v for k, v in vals.items() if v is not None} for vals in values], sort_keys=True)

    def test_changed_cells_alone_give_the_values_of_a_whole_calculation(self):
        dice = random.Random(4)
        pivot = '=PIVOT(F1:G4,"rows","Kind","sum","Sum")'
        formulas = ("=A1+B2", "=SUM(A1:B4)", "=COUNTA(T!A:A)", "=SUM(S!2:2)", "=A2/B1", "=T!B2", "=T!A3&\"x\"", "=S!C1", "=D1", "=ROWS(A:A)", "=NOPE(1)",
                    "=IFERROR(T!C2,S!B3)", "=IFERROR(A1,1)", "=TODAY()&A2", "=COUNTIF(A1:D5,\">1\")", "=B7", "=T!C8+1", pivot, pivot)
        book = [{"name": name, "cells": {"F1": "Kind", "G1": "Sum", "F2": "x", "G2": 1, "F3": "y", "G3": 2}, "charts": []} for name in "ST"]
        undo = []
        for step in range(80):
            for _ in range(dice.randint(1, 3)):
                back = undo and dice.random() < 0.25
                cells, cell = dice.choice(book)["cells"], dice.choice("ABCDFGIJ") + str(dice.randint(1, 5))
                value = dice.choice((None, 0, 1, True, 2.5, "a", *formulas))
                if back:
                    cells, cell, value = undo.pop()
                else:
                    undo.append((cells, cell, cells.get(cell)))
                if value is None:
                    cells.pop(cell, None)
                else:
                    cells[cell] = value
            if step:
                self.assertIsNotNone(calc._changes(self.worker().book, book))
            self.assertEqual(self.shown(calc.run(book)), self.whole(book), (step, book))

    def test_a_circle_gives_the_same_whichever_cell_is_computed_first(self):
        cycle = {"error": "#CYCLE!"}
        found = (  # as two random workbooks had them: a lookup and a count hide that what they read leads back
            ({"D4": "=VLOOKUP(1,A5:F13,2,FALSE)", "D9": 5, "D12": "=SUM(A3:D9)"}, {"D4": cycle, "D12": cycle}),
            ({"C4": "=MAX(B5:F7)", "B5": 2, "E6": 14, "F4": "=COUNTA(D:F)", "H3": "=COUNTIF(A2:F11,\">2\")"}, {"C4": 14, "F4": cycle, "H3": 2}),
            ({"A1": "=IFERROR(B1,1)", "B1": "=IFERROR(C1,2)", "C1": "=B1+A1", "D1": "=IFERROR(A1,7)"}, {"A1": cycle, "B1": cycle, "C1": cycle, "D1": 7}),
            ({**{f"A{i}": f"=IFERROR(A{i + 1},{i})" for i in range(1, 400)}, "A400": "=A150", "B1": "=IFERROR(A1,0)"},
             {**{f"A{i}": cycle for i in range(150, 401)}, **{f"A{i}": 149 for i in range(1, 150)}, "B1": 149}))
        for cells, values in found:
            for order in (list(cells), list(reversed(cells))):
                book = [{"name": "S", "cells": {}, "charts": []}]
                for cell in order:  # each edit on its own, then all at once
                    book[0]["cells"][cell] = cells[cell]
                    if len(cells) < 10:
                        self.assertEqual(self.shown(calc.run(book)), self.whole(book), book)
                self.assertEqual(self.shown(calc.run(book)), self.shown([values]))
                self.assertEqual(self.whole(book), self.shown([values]))

    def test_a_new_pivot_table_reaches_formulas_that_read_a_cell_it_fills(self):
        cells = {"F1": "Kind", "G1": "Sum", "F2": "x", "G2": 4, "D1": "=B3"}
        book = [{"name": "S", "cells": cells, "charts": []}]
        self.assertEqual(calc.run(book)[0]["D1"], 0)
        cells["A1"] = '=PIVOT(F1:G2,"rows","Kind","sum","Sum")'
        self.assertEqual(calc.run(book)[0]["D1"], 4)
        del cells["A1"]
        self.assertEqual(calc.run(book)[0]["D1"], 0)

    def test_what_makes_it_another_workbook_is_sent_whole(self):
        cells = {"A1": 1, "A2": True, "A3": "x"}
        old = [{"name": "S", "charts": [], "cells": cells}]
        self.assertEqual(calc._changes(old, [{"name": "S", "charts": [], "cells": {"A1": True, "A2": True, "B1": 0}}]), [{"A1": True, "A3": None, "B1": 0}])
        self.assertEqual(calc._changes(old, [{**old[0], "cells": dict(cells)}]), [{}])
        self.assertIsNone(calc._changes(old, [{**old[0], "name": "T"}]))
        self.assertIsNone(calc._changes(old, [{**old[0], "charts": ["F2"]}]))
        self.assertIsNone(calc._changes(old, old + old))
        with mock.patch.object(calc, "MAX_CHANGES", 2):
            self.assertIsNone(calc._changes(old, [{**old[0], "cells": {}}]))

    def test_started_exactly_as_the_runner(self):
        real = subprocess.Popen
        seen = []

        def spy(*a, **kw):
            seen.append((a, kw))
            return real(*a, **kw)
        with mock.patch.object(calc.subprocess, "Popen", side_effect=spy), \
                mock.patch.dict(os.environ, {"OPENAI_API_KEY": "sk-test", "NODE_OPTIONS": "--inspect"}):
            self.assertIsNotNone(calc.run(BOOK))
        (argv,), kw = seen[0]
        self.assertEqual(argv[:2], [calc.node_path(), f"--max-old-space-size={calc.MAX_HEAP_MB}"])
        self.assertEqual(argv[2:], [str(calc.WORKER), str(calc.RUNNER), str(calc.FORMULA), str(calc.MAX_OUT)])
        self.assertEqual(kw["env"], calc.child_env())
        self.assertNotIn("OPENAI_API_KEY", kw["env"])
        self.assertNotIn("NODE_OPTIONS", kw["env"])
        self.assertEqual((kw["cwd"], kw["shell"], kw["stderr"]), (str(calc._DIR), False, subprocess.DEVNULL))

    def test_concurrent_calls_each_get_their_own_answer(self):
        out = {}

        def one(i):
            out[i] = calc.run([{"name": "S", "cells": {"A1": i, "A2": f"=A1*{i}"}, "charts": []}])
        ts = [threading.Thread(target=one, args=(i,)) for i in range(12)]
        for t in ts:
            t.start()
        for t in ts:
            t.join(30)
        self.assertEqual({i: r[0]["A2"] for i, r in out.items()}, {i: i * i for i in range(12)})

    def test_a_computation_over_its_time_kills_it_and_the_next_starts_anew(self):
        spin = script("process.stdin.on('end', function () { for (;;) {} });\n")
        try:
            with mock.patch.object(calc, "RUNNER", spin), mock.patch.object(calc, "TIMEOUT", 0.5):
                t = time.perf_counter()
                self.assertIsNone(calc.run(BOOK))
                self.assertLess(time.perf_counter() - t, 3)
                self.assertIsNone(self.worker())
        finally:
            os.unlink(spin)
        self.assertEqual(calc.run(BOOK)[0]["A3"], 6)

    def test_one_that_died_is_replaced(self):
        calc.run(BOOK)
        w = self.worker()
        w.p.kill()
        w.p.wait(5)
        self.assertEqual(calc.run(BOOK)[0]["A3"], 6)
        self.assertIsNot(self.worker(), w)

    def test_dying_on_a_workbook_falls_back_to_one_shot_processes(self):
        boom = script("require('process').exit(7);\n")
        try:
            with mock.patch.object(calc, "RUNNER", boom):
                self.assertIsNone(calc.run(BOOK))  # and as a one-shot process it exits 7 too
                self.assertGreater(calc._state["off_until"], time.monotonic())
                with mock.patch.object(calc, "_once", return_value=[{"A3": 1}, {}]) as once:
                    self.assertEqual(calc.run(BOOK), [{"A3": 1}, {}])
                    once.assert_called_once()
        finally:
            os.unlink(boom)

    def test_no_kept_process_no_problem(self):
        with mock.patch.object(calc, "_Worker", side_effect=OSError("no")):
            self.assertEqual(calc.run(BOOK)[0]["A3"], 6)

    def test_a_changed_runner_starts_a_new_one(self):
        calc.run(BOOK)
        w = self.worker()
        with mock.patch.object(calc, "MAX_OUT", 10):  # more output than accepted: the runner writes none
            self.assertIsNone(calc.run(BOOK))
            self.assertIsNot(self.worker(), w)
        self.assertEqual(calc.run(BOOK)[0]["A3"], 6)

    def test_idle_and_unload_end_it(self):
        with mock.patch.object(calc, "IDLE", 0.2):
            calc.run(BOOK)
            w = self.worker()
            deadline = time.time() + 5
            while w.p.poll() is None and time.time() < deadline:
                time.sleep(0.05)
            self.assertIsNotNone(w.p.poll())
            self.assertIsNone(self.worker())
        import importlib
        from test_types import load_plugin
        p = load_plugin()
        own = importlib.import_module(p.__name__ + ".hermes_artifacts.calc")  # the plugin's own copy
        own._state["off_until"] = 0.0
        own.run(BOOK)
        w = own._state["worker"]
        self.assertIsNotNone(w)
        p._unload()
        self.assertIsNotNone(w.p.poll())
        self.assertIsNone(own._state["worker"])


if __name__ == "__main__":
    unittest.main()
