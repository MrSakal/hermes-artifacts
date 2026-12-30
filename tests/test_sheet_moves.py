"""Edits that follow rows, columns and sorts someone else made: the server's half (sheets.py) and the page's
(types/sheet/moves.js, run under node) give the same, and an undo leaves what others changed since."""

import json
import os
import random
import shutil
import subprocess
import sys
import tempfile
import _tmp  # noqa: F401  (this run's temporary files go in one folder, removed at exit)
import unittest
from unittest import mock
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "plugin"))
os.environ.setdefault("HERMES_ARTIFACTS_DIR", tempfile.mkdtemp(prefix="hermes-artifacts-test-"))

from hermes_artifacts import sheets, store  # noqa: E402

NODE = shutil.which("node")
MOVES = ROOT / "plugin" / "hermes_artifacts" / "types" / "sheet" / "moves.js"


def node(script: str, data) -> list:
    code = f"const M = require({json.dumps(str(MOVES))});const D = JSON.parse(require('fs').readFileSync(0, 'utf8'));" \
           f"process.stdout.write(JSON.stringify((() => {{{script}}})()))"
    r = subprocess.run([NODE, "-e", code], input=json.dumps(data), capture_output=True, text=True, encoding="utf-8", timeout=60)
    if r.returncode:
        raise AssertionError(r.stderr[-2000:])
    return json.loads(r.stdout)


def pub(rows, **more):
    return store.publish(title="Budget", type="sheet", files={"sheet.json": {"title": "Budget", "sheets": [{"name": "Costs", "rows": rows, **more}]}})["id"]


def random_move(rng):
    kind = rng.choice(["row", "row", "col", "sort"])
    if kind == "sort":
        r1, n = rng.randint(0, 4), rng.randint(2, 5)
        order = list(range(r1, r1 + n))
        rng.shuffle(order)
        return {"axis": "sort", "r1": r1, "c1": rng.randint(0, 2), "c2": rng.randint(2, 5), "order": order}
    if rng.random() < 0.4:
        n, at = rng.randint(1, 3), rng.randint(0, 6)
        return {"axis": kind, "at": at, "by": 0, "n": n, "to": rng.choice([x for x in range(7) if x != at])}
    return {"axis": kind, "at": rng.randint(0, 7), "by": rng.choice([1, 2, 3, -1, -2])}


def random_op(rng):
    r, c, h, w = rng.randint(0, 7), rng.randint(0, 5), rng.randint(1, 3), rng.randint(1, 3)
    box = sheets.range_name(r, c, r + h - 1, c + w - 1)
    return rng.choice([
        {"op": "set", "range": sheets.key(r, c), "values": [[rng.choice([1, "x", "=B3+$C$5", "=SUM(A2:C6)", "=Costs!D4", None]) for _ in range(w)] for _ in range(h)]},
        {"op": "clear", "range": box}, {"op": "format", "range": box, "bold": True}, {"op": "merge", "range": box},
        {"op": "insert_rows", "at": r + 1, "n": h}, {"op": "delete_rows", "at": r + 1, "n": h},
        {"op": "insert_cols", "at": sheets.col_name(c), "n": w}, {"op": "delete_cols", "at": sheets.col_name(c), "n": w},
        {"op": "move_rows", "at": r + 1, "n": h, "to": (r + 3) % 8 + 1}, {"op": "move_cols", "at": sheets.col_name(c), "n": w, "to": sheets.col_name((c + 2) % 6)},
        {"op": "col_width", "col": sheets.col_name(c), "w": 90}, {"op": "sort", "range": box, "col": sheets.col_name(c)},
        {"op": "rules", "rules": [{"range": box, "if": "=B3>1", "bold": True}]},
        {"op": "change_chart", "id": "c1", "range": box, "at": sheets.key(r, c)},
        {"op": "look", "heights": {str(r + 1): 40}, "hidden": {"rows": [f"{r + 1}:{r + h}"], "cols": [f"{sheets.col_name(c)}:{sheets.col_name(c + w - 1)}"]},
         "view": {"filter": [{"col": sheets.col_name(c), "values": ["x"]}], "sort": [{"col": "B", "desc": True}]},
         "views": {"Mine": {"sort": [{"col": sheets.col_name(c), "desc": False}]}, "All": {}, "Gone": None}},
        {"op": "look", "groups": {"rows": [{"at": f"{r + 1}:{r + h}", "closed": True}], "cols": [{"at": f"{sheets.col_name(c)}:{sheets.col_name(c + w - 1)}"}]},
         "protect": rng.choice([True, None, [box, "B2"]]), "names": {"Sales": box, "Old": None}, "tables": {"Costs": {"range": box, "total": True}, "Gone": None}}])


@unittest.skipUnless(NODE, "node is not on PATH")
class BothHalvesTests(unittest.TestCase):
    def test_the_server_and_the_page_move_ops_the_same_way(self):
        rng = random.Random(7)
        cases = [{"ops": [random_op(rng) for _ in range(rng.randint(1, 3))], "m": random_move(rng)} for _ in range(1500)]
        page = node("return D.map(x => M.moveOps(x.ops, x.m, 'Costs'))", cases)
        for case, got in zip(cases, page):
            self.assertEqual(sheets._move_ops(case["ops"], case["m"], "Costs", {}), got, case)

    def test_a_moved_op_does_what_the_op_did_before_the_move(self):
        # the op and then the move, or the move and then the moved op: the same cells
        rng = random.Random(11)
        for _ in range(30):
            rows = [[f"{r}{c}" for c in range(6)] for r in range(9)]
            m = random_move(rng)
            if m["axis"] == "sort":
                continue
            move = sheets._line_op(m)
            o = {"op": "set", "range": sheets.key(rng.randint(0, 8), rng.randint(0, 5)), "values": [["new", "=A1"], ["new2", None]]}
            a, b = pub(rows), pub(rows)
            sheets.apply(a, [o, move], by="user")
            sheets.apply(b, [move], by="hermes", base_rev=1)
            sheets.apply(b, [o], by="user", base_rev=1)
            self.assertEqual(sheets.load(a)["sheets"][0]["cells"], sheets.load(b)["sheets"][0]["cells"], (o, move))

    def test_rows_put_in_or_taken_out_and_rows_put_elsewhere_in_either_order(self):
        rng, both = random.Random(5), 0
        for _ in range(400):
            n, at = rng.randint(1, 3), rng.randint(0, 5)
            move = {"axis": "row", "at": at, "by": 0, "n": n, "to": rng.choice([x for x in range(6) if x != at])}
            line = {"axis": "row", "at": rng.randint(0, 7), "by": rng.choice([1, 2, -1, -2])}
            line_after, move_after = sheets._line_past(line, move), sheets._line_past(move, line)
            if not line_after or not move_after:
                continue
            both += 1

            def rows(*moves):
                out = list(range(10))
                for m in moves:
                    if "to" in m:
                        taken = out[m["at"]:m["at"] + m["n"]]
                        del out[m["at"]:m["at"] + m["n"]]
                        out[m["to"]:m["to"]] = taken
                    elif m["by"] > 0:
                        out[m["at"]:m["at"]] = [None] * m["by"]
                    else:
                        del out[m["at"]:m["at"] - m["by"]]
                return out
            self.assertEqual(rows(move, line_after), rows(line, move_after), (move, line))
        self.assertGreater(both, 250)

    def test_a_row_put_elsewhere_takes_its_references_along_and_goes_back(self):
        aid = pub([["Item", "Cost"], ["Bolts", 3], ["Anchors", 9], ["Clamps", 5], ["Total", "=SUM(B2:B4)", "=B3"]])
        before = json.loads(json.dumps(sheets.load(aid)["sheets"][0]))
        sheets.apply(aid, [{"op": "col_width", "col": "A", "w": 200}, {"op": "look", "heights": {"2": 60}}, {"op": "move_rows", "at": 2, "to": 3}], by="user")
        sh = sheets.load(aid)["sheets"][0]
        self.assertEqual((sh["cells"]["A3"], sh["cells"]["B5"], sh["cells"]["C5"], sh["look"]["heights"]), ("Bolts", "=SUM(B2:B4)", "=B2", {"3": 60}))
        sheets.apply(aid, [{"op": "move_rows", "at": 3, "to": 2}, {"op": "move_cols", "at": "A", "to": "C"}], by="user")
        sh = sheets.load(aid)["sheets"][0]
        self.assertEqual((sh["cells"]["C2"], sh["cells"]["A5"], sh["cols"]), ("Bolts", "=SUM(A2:A4)", {"C": 200}))
        sheets.apply(aid, [{"op": "move_cols", "at": "C", "to": "A"}], by="user")
        self.assertEqual(sheets.load(aid)["sheets"][0]["cells"], before["cells"])

    def test_a_merged_cell_is_not_torn_apart(self):
        aid = pub([[1], [2], [3], [4]], merges=["B2:B3"])
        for at, to in ((2, 4), (1, 2), (4, 3)):
            with self.assertRaisesRegex(sheets.SheetError, "unmerge"):
                sheets.apply(aid, [{"op": "move_rows", "at": at, "to": to}], by="user")
        sheets.apply(aid, [{"op": "move_rows", "at": 4, "to": 1}], by="user")
        self.assertEqual(sheets.load(aid)["sheets"][0]["merges"], ["B3:B4"])


@unittest.skipUnless(NODE, "node is not on PATH")
class UndoTests(unittest.TestCase):
    def mine(self, ops, done, cells, left=None, **more):
        sheet = {"name": "Costs", "cells": cells, "fmt": {}, "rules": [], "cols": {}, "freeze": {"rows": 0, "cols": 0}, "charts": [], **more}
        return node("return M.mine(D.ops, D.done, D.left, D.sheet)", {"ops": ops, "done": done, "left": left, "sheet": sheet})

    def test_a_cell_changed_since_stays(self):
        back = [{"op": "set", "range": "A1", "values": [["old", "old"]]}]
        did = [{"op": "set", "range": "A1", "values": [["mine", "mine"]]}]
        self.assertEqual(self.mine(back, did, {"A1": "mine", "B1": "mine"}), {"ops": back, "kept": []})
        self.assertEqual(self.mine(back, did, {"A1": "theirs", "B1": "mine"}),
                         {"ops": [{"op": "set", "range": "B1", "values": [["old"]]}], "kept": ["A1"]})

    def test_formats_and_settings_changed_since_stay(self):
        back, did = [{"op": "format", "range": "A1:B2", "bg": None}], [{"op": "format", "range": "A1:B2", "bg": "#111111"}]
        fmt = {k: {"bg": "#111111"} for k in ("A1", "A2", "B1", "B2")}
        self.assertEqual(self.mine(back, did, {}, fmt=fmt), {"ops": back, "kept": []})
        fmt["B2"] = {"bg": "#222222"}
        r = self.mine(back, did, {}, fmt=fmt)
        self.assertEqual((sorted(o["range"] for o in r["ops"]), r["kept"]), (["A1:B1", "A2"], ["B2"]))
        width = [{"op": "col_width", "col": "A", "w": 100}], [{"op": "col_width", "col": "A", "w": 200}]
        self.assertEqual(self.mine(*width, {}, cols={"A": 300}), {"ops": [], "kept": ["col_width"]})
        self.assertEqual(self.mine(*width, {}, cols={"A": 200})["kept"], [])
        look = [{"op": "look", "gridlines": True, "hidden": None}], [{"op": "look", "gridlines": False, "hidden": {"rows": ["2:3"]}}]
        self.assertEqual(self.mine(*look, {}, look={"gridlines": False, "hidden": {"rows": ["2:9"]}})["ops"], [{"op": "look", "gridlines": True}])

    def test_rows_put_in_go_only_while_empty_and_deleted_ones_come_back_around_changes(self):
        undo_insert = [{"op": "delete_rows", "at": 2, "n": 1}], [{"op": "insert_rows", "at": 2, "n": 1}]
        self.assertEqual(self.mine(*undo_insert, {"A1": 1}, {"A1": 1})["kept"], [])
        self.assertEqual(self.mine(*undo_insert, {"A1": 1, "A2": "theirs"}, {"A1": 1}), {"ops": [], "kept": ["A2"]})
        undo_delete = [{"op": "insert_rows", "at": 2, "n": 1}, {"op": "set", "range": "A2", "values": [["row", "=A3"], [None, "=A2"]]}]
        r = self.mine(undo_delete, [{"op": "delete_rows", "at": 2, "n": 1}], {"B2": "theirs"}, {"B2": "=#REF!"})
        self.assertEqual(r["kept"], ["B3"])
        self.assertEqual(r["ops"][1:], [{"op": "set", "range": "A2", "values": [["row", "=A3"]]}])

    def test_steps_follow_a_move_through_the_persons_own_rows(self):
        steps = [{"id": "s", "fwd": [{"op": "set", "range": "A5", "values": [["b"]]}], "inv": [{"op": "set", "range": "A5", "values": [["a"]]}]},
                 {"id": "s", "fwd": [{"op": "insert_rows", "at": 2, "n": 2}], "inv": [{"op": "delete_rows", "at": 2, "n": 2}]},
                 {"id": "s", "fwd": [{"op": "set", "range": "A7", "values": [["c"]]}], "inv": [{"op": "set", "range": "A7", "values": [["b"]]}]}]
        got = node("return M.moveSteps(D, 's', { axis: 'row', at: 0, by: 1 }, 'Costs', 'inv')", steps)
        self.assertEqual([e["inv"][0].get("range", e["inv"][0].get("at")) for e in got], ["A6", 3, "A8"])
        inside = node("return M.moveSteps(D, 's', { axis: 'row', at: 2, by: 1 }, 'Costs', 'inv')", steps)
        self.assertEqual([e["inv"][0]["range"] for e in inside], ["A8"])  # theirs sits inside the person's new rows

    def test_formulas_in_the_steps_of_other_sheets_follow_the_move(self):
        steps = [{"id": "t", "fwd": [{"op": "set", "range": "A1", "values": [["=Costs!A9+A9"]]}], "inv": [{"op": "set", "range": "A1", "values": [["=SUM(costs!A2:A5)"]]}]},
                 {"id": "s", "fwd": [{"op": "insert_rows", "at": 2, "n": 2}], "inv": [{"op": "delete_rows", "at": 2, "n": 2}]},
                 {"id": "t", "fwd": [{"op": "set", "range": "B1", "values": [["=Costs!A9"]]}], "inv": [{"op": "set", "range": "B1", "values": [[""]]}]}]
        got = node("return M.moveSteps(D, 's', { axis: 'row', at: 7, by: 1 }, 'Costs', 'inv', () => 'Notes')", steps)
        self.assertEqual([(e["fwd"][0].get("values"), e["inv"][0].get("values")) for e in got],
                         [([["=Costs!A10+A9"]], [["=SUM(costs!A2:A5)"]]), (None, None), ([["=Costs!A10"]], [[""]])])
        inside = node("return M.moveSteps(D, 's', { axis: 'row', at: 2, by: 1 }, 'Costs', 'inv', () => 'Notes')", steps)
        self.assertEqual([e["fwd"][0]["range"] for e in inside], ["B1"])  # where its cells went is not known: the step goes


class PersonsEditTests(unittest.TestCase):
    """What the server makes of the person's edit when Hermes changed the sheet just before it came."""

    def setUp(self):
        self.aid = pub([["Item", "Cost"], ["Bolts", 3], ["Anchors", 9], ["Clamps", 5]])

    def cells(self):
        return sheets.load(self.aid)["sheets"][0]["cells"]

    def hermes(self, *ops):
        return sheets.apply(self.aid, list(ops), by="hermes", base_rev=sheets.read(self.aid)["rev"])

    def test_it_lands_in_its_row_after_an_insert_and_a_sort(self):
        self.hermes({"op": "insert_rows", "at": 1})
        self.hermes({"op": "sort", "range": "A3:B5", "col": "A"})
        r = sheets.apply(self.aid, [{"op": "set", "range": "B3", "values": [[10]]}], by="user", base_rev=1)
        self.assertEqual((r["changed"], self.cells()["A3"], self.cells()["B3"]), (["B3"], "Anchors", 10))

    def test_a_formula_typed_before_another_sheet_moved_follows_it(self):
        notes = sheets.apply(self.aid, [{"op": "add_sheet", "name": "Notes"}], by="user")["sheets"][1]
        costs = sheets.load(self.aid)["sheets"][0]
        entry = {"cid": "a", "sheet": notes["id"], "base": notes["rev"], "seen": {costs["id"]: costs["rev"]}, "ops": [{"op": "set", "range": "A1", "values": [["=Costs!B3"]]}]}
        self.hermes({"op": "insert_rows", "at": 1, "n": 2})
        self.assertNotIn("refused", sheets.apply(self.aid, [{"op": "batch", "entries": [entry]}], by="user")["batch"][0])
        self.assertEqual(sheets.read(self.aid, "Notes")["rows"], [["=Costs!B5"]])
        bad = sheets.apply(self.aid, [{"op": "batch", "entries": [{**entry, "cid": "b", "seen": [1]}]}], by="user")["batch"][0]
        self.assertEqual(bad["code"], "invalid")

    def test_a_sheets_own_formulas_with_its_new_name_are_read_as_changed(self):
        self.hermes({"op": "set", "range": "C1", "values": [["=SUM(Costs!B2:B4)"]]})
        sheets.apply(self.aid, [{"op": "rename_sheet", "name": "Prices"}], by="user", base_rev=2)
        self.assertEqual(sheets.read(self.aid, since_rev=2)["changed"], {"C1": "=SUM(Prices!B2:B4)"})

    def test_one_cell_hermes_changed_keeps_the_rest(self):
        self.hermes({"op": "set", "range": "B2", "values": [[4]]})
        r = sheets.apply(self.aid, [{"op": "set", "range": "B2", "values": [[7], [8]]}, {"op": "clear", "range": "A2:B2"}], by="user", base_rev=1)
        self.assertEqual(r["left"], {"B2": ""})
        self.assertEqual((self.cells()["B2"], self.cells()["B3"], self.cells().get("A2")), (4, 8, None))

    def test_a_deleted_row_is_handed_back_and_a_tangled_edit_refused(self):
        self.hermes({"op": "delete_rows", "at": 2})
        r = sheets.apply(self.aid, [{"op": "set", "range": "B2", "values": [[7]]}], by="user", base_rev=1)
        self.assertEqual((r["left"], r["rev"]), ({"B2": 7}, 2))
        self.hermes({"op": "insert_rows", "at": 2})
        with self.assertRaises(sheets.SheetError) as e:
            sheets.apply(self.aid, [{"op": "delete_rows", "at": 1, "n": 2}], by="user", base_rev=2)
        self.assertEqual(e.exception.code, "moved")

    def test_a_batch_answers_each_edit_and_does_none_twice(self):
        sid = sheets.load(self.aid)["sheets"][0]["id"]

        def entry(cid, *ops, base=1):
            return {"cid": cid, "sheet": sid, "base": base, "ops": list(ops)}
        batch = [entry("a", {"op": "insert_rows", "at": 1}), entry("b", {"op": "set", "range": "A2", "values": [["Nuts"]]}),
                 entry("c", {"op": "set", "range": "A1", "values": [["x" * 5000]]}), entry("d", {"op": "set", "range": "B2", "values": [[1]]})]
        r = sheets.apply(self.aid, [{"op": "batch", "entries": batch}], by="user")["batch"]
        self.assertEqual([("refused" in x, x.get("rev")) for x in r], [(False, 2), (False, 3), (True, None), (False, 4)])
        self.assertEqual((self.cells()["A3"], self.cells()["B3"]), ("Nuts", 1))  # typed before the row above came in
        again = sheets.apply(self.aid, [{"op": "batch", "entries": batch}], by="user")["batch"]
        self.assertEqual([x.get("repeat") for x in again], [True, True, None, True])
        self.assertEqual(sheets.read(self.aid)["rev"], 4)


class StoredTests(unittest.TestCase):
    """An edit is appended; what is read back from the disk is what was there in memory."""

    def disk(self, aid):
        return sheets._read_state(sheets._state_path(aid))

    def test_random_edits_read_back_the_same(self):
        rng = random.Random(3)
        aid = pub([[r * c for c in range(5)] for r in range(9)], charts=[{"type": "bar", "range": "A1:B4", "at": "G2"}])
        for i in range(70):
            by, o = rng.choice(["user", "hermes"]), random_op(rng)
            if o["op"] == "change_chart" and not sheets.load(aid)["sheets"][0]["charts"]:
                continue
            try:
                sheets.apply(aid, [o], by=by, base_rev=sheets.read(aid)["rev"])
            except sheets.SheetError:
                continue
            if i % 7 == 0:
                sheets.set_vals(aid, None, sheets.read(aid)["rev"], {"B3": i})
            self.assertEqual(self.disk(aid), sheets.load(aid), o)

    def test_an_edit_does_not_write_the_workbook(self):
        aid = pub([[r, r + 1, f"=A{r}+B{r}"] for r in range(1, 1500)])
        sheets.load(aid)
        whole = sheets._state_path(aid).stat().st_size
        sheets.apply(aid, [{"op": "set", "range": "A2", "values": [[5]]}], by="user")
        written = sheets._journals(sheets._state_path(aid))[0].stat().st_size
        with mock.patch.object(sheets, "_save", side_effect=AssertionError("written whole")), \
                mock.patch.object(sheets, "_keep_snap", side_effect=AssertionError("a state kept again")):
            sheets.apply(aid, [{"op": "set", "range": "A3", "values": [[5]]}], by="user")
            sheets.set_vals(aid, None, 3, {"C3": 9})
        self.assertLess(written * 20, whole)

    def test_a_line_cut_short_and_a_lost_state_lose_no_kept_edit(self):
        aid = pub([[1, 2]])
        for v in (5, 6):
            sheets.apply(aid, [{"op": "set", "range": "A1", "values": [[v]]}], by="user")
        p = sheets._state_path(aid)
        journal, spare = sheets._journals(p)
        kept = journal.read_bytes()
        journal.write_bytes(kept + b'\n{"seq": 3, "to')  # a crash in the middle of the next edit
        self.assertEqual(sheets.read(aid)["rows"][0][0], 6)
        sheets.apply(aid, [{"op": "set", "range": "B1", "values": [[7]]}], by="user")
        sheets._CACHE.clear()
        self.assertEqual(sheets.read(aid)["rows"][0], [6, 7])
        journal.write_bytes(b"")
        p.write_bytes(b"")
        sheets._CACHE.clear()
        self.assertEqual(sheets.read(aid)["rows"][0], [6, 7])  # from the copies

    def test_the_journal_folds_into_the_state(self):
        aid = pub([[1]])
        with mock.patch.object(sheets, "JOURNAL_MAX", 500):
            for v in range(12):
                sheets.apply(aid, [{"op": "set", "range": "A1", "values": [[v]]}], by="user")
        self.assertLess(sheets._journals(sheets._state_path(aid))[0].stat().st_size if sheets._journals(sheets._state_path(aid))[0].exists() else 0, 1500)
        self.assertEqual(self.disk(aid), sheets.load(aid))

    def test_a_long_run_of_edits_keeps_a_state_every_two_minutes(self):
        aid, now = pub([[0]]), [1000.0]
        with mock.patch.object(sheets.time, "time", lambda: now[0]):
            for v in range(1, 11):
                sheets.apply(aid, [{"op": "set", "range": "A1", "values": [[v]]}], by="user")
                now[0] += 50
            revs = [x["rev"] for x in sheets.history(aid)["snaps"]]
        self.assertEqual(revs, [11, 10, 7, 4, 1])
        self.assertEqual(sheets.at_rev(aid, None, 7, agent=True)["rows"], [[6]])

    def test_the_history_of_an_older_version_is_kept(self):
        aid = pub([[0]])
        sheets.apply(aid, [{"op": "set", "range": "A1", "values": [[1]]}], by="user")
        st = json.loads(json.dumps(sheets.load(aid)))
        sh = st["sheets"][0]
        old = [{"sheet": sh["id"], "rev": rev, "by": by, "at": 5.0, "name": "Costs", "cells": {"A1": v}, "fmt": {}, "cols": {},
                "freeze": {"rows": 0, "cols": 0}, "charts": []} for rev, by, v in ((1, "start", 0), (2, "user", 1))]
        for k in ("snaps", "windows", "seq"):
            del st[k]
        p = sheets._state_path(aid)
        sheets._drop_journal(p)
        p.write_text(json.dumps(st), encoding="utf-8")
        p.with_name("history.json").write_text(json.dumps({"version": 1, "snaps": old}), encoding="utf-8")
        sheets._CACHE.clear()
        self.assertEqual([(x["rev"], x["by"]) for x in sheets.history(aid)["snaps"]], [(2, "user"), (1, "start")])
        self.assertEqual(sheets.at_rev(aid, None, 1, agent=True)["rows"], [[0]])
        self.assertFalse(p.with_name("history.json").exists())



class CommentsFollow(unittest.TestCase):
    def test_comments_go_with_their_cells_and_come_back(self):
        aid = store.publish(title="T", type="sheet", files={"sheet.json": {"title": "T", "sheets": [{"name": "S", "rows": [["n"], ["c"], ["a"], ["b"]]}]}})["id"]
        sid = sheets.load(aid)["sheets"][0]["id"]
        for cell in ("A2", "A4"):
            store.comment_add(aid, "why?", anchor={"selector": f"cell:{sid}!{cell}", "label": f"S {cell}"})
        store.comment_add(aid, "general")

        def after(*ops):
            sheets.apply(aid, list(ops), by="user", sheet=sid)
            return [(c["anchor"]["selector"].split("!")[1], c["anchor"]["label"]) for c in store.comments_list(aid)[:2]]
        self.assertEqual(after({"op": "insert_rows", "at": 1}), [("A3", "S A3"), ("A5", "S A5")])
        self.assertEqual(after({"op": "sort", "range": "A3:A5", "col": "A"}), [("A5", "S A5"), ("A4", "S A4")])
        self.assertEqual(after({"op": "delete_rows", "at": 4, "n": 2}), [("A5", "S A5"), ("A4", "S A4")])
        self.assertEqual(after({"op": "insert_rows", "at": 4, "n": 2}), [("A5", "S A5"), ("A4", "S A4")])
        self.assertEqual(after({"op": "insert_cols", "at": "A"}), [("B5", "S B5"), ("B4", "S B4")])


if __name__ == "__main__":
    unittest.main()
