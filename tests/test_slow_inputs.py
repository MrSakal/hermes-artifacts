"""Small inputs that held the server for seconds: each now takes far less, or is refused with what is too large. The limits
are many times what a quiet machine needs, and a tenth or less of what each took before."""

import json
import os
import random
import re
import sys
import tempfile
import time
import _tmp  # noqa: F401  (this run's temporary files go in one folder, removed at exit)
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "plugin"))
os.environ.setdefault("HERMES_ARTIFACTS_DIR", tempfile.mkdtemp(prefix="hermes-artifacts-test-"))

from hermes_artifacts import boards, sheets, store  # noqa: E402


class SlowInputTests(unittest.TestCase):
    def within(self, seconds, call):
        started = time.monotonic()
        result = call()
        self.assertLess(time.monotonic() - started, seconds)
        return result

    def test_formats_over_formats(self):
        formats = {f"A1:CV{201 + i}": {"bold": bool(i % 2)} for i in range(400)}
        with self.assertRaises(sheets.SheetError) as refusal:
            self.within(2, lambda: sheets.sheet_from_spec({"name": "S", "rows": [["x"]], "formats": formats}, "sheets[0]", []))
        self.assertEqual(refusal.exception.code, "too_large")
        self.assertIn("sheets[0].formats", refusal.exception.message)
        aid = store.publish(files={"sheet.json": {"sheets": [{"name": "S", "rows": [["x"]]}]}}, title="S", type="sheet")["id"]
        with self.assertRaises(sheets.SheetError) as refusal:
            sheets.apply(aid, [{"op": "format", "range": f"A1:CV{sheets.MAX_ROWS}", "bold": True}] * 5, by="user", sheet="S")
        self.assertEqual(refusal.exception.code, "too_large")
        self.assertEqual(sheets.load(aid)["sheets"][0]["fmt"], {})

    def test_a_stored_sheet_past_the_format_limit_keeps_its_values(self):
        formats = {f"A1:CV{4000 + i}": {"bold": True} for i in range(6)}
        spec = {"sheets": [{"name": "S", "rows": [["kept", 7]] * 4000, "formats": {**formats, "A1": {"bg": "#ff0000"}}}, {"name": "T", "rows": [["too"]]}]}
        with mock.patch.object(sheets, "MAX_SPREAD", 10 ** 9):  # published before the limit was, never opened
            aid = store.publish(files={"sheet.json": spec}, title="S", type="sheet")["id"]
        self.assertFalse(sheets._state_path(aid).exists())
        first, second = sheets.load(aid)["sheets"]
        self.assertEqual((len(first["cells"]), first["cells"]["B4000"], second["cells"]), (8000, 7, {"A1": "too"}))
        self.assertEqual((first["fmt"]["A1"], first["fmt"]["CV4000"]), ({"bold": True, "bg": "#ff0000"}, {"bold": True}))  # what has room is there
        note = sheets.read(aid, sheet="S", agent=True)["formats_left_out"]
        self.assertRegex(note[0], r"^S: \d of 7 formats, from A1:CV\d+ on .*every value is there$")
        sheets.apply(aid, [{"op": "set", "range": "C1", "values": [[1]]}], by="user", sheet="S")
        self.assertEqual(sheets.load(aid)["formats_left_out"], note)

    def test_cells_that_share_a_format_change_alone(self):
        aid = store.publish(files={"sheet.json": {"sheets": [{"name": "S", "rows": [["x"]], "formats": {"A1:B2": {"bold": True, "options": ["a"]}}}]}},
                            title="S", type="sheet")["id"]
        sheets.apply(aid, [{"op": "format", "range": "A1", "bg": "#ff0000"}, {"op": "format", "range": "B2", "border": "all"}], by="user", sheet="S")
        fmt = sheets.load(aid)["sheets"][0]["fmt"]
        self.assertEqual((fmt["B1"], fmt["A2"]), ({"bold": True, "opt": "1"}, {"bold": True, "opt": "1"}))
        self.assertEqual((fmt["A1"]["bg"], fmt["B2"]["bd"]), ("#ff0000", "tblr"))

    def test_merges_on_a_large_sheet(self):
        rows = [[1] * 40 for _ in range(2500)]
        for merges in ([f"AP{i + 1}:AQ{i + 1}" for i in range(400)], [f"{i + 1}:{i + 1}" for i in range(400)]):
            made = self.within(12, lambda: sheets.sheet_from_spec({"name": "S", "rows": rows, "merges": merges}, "s", []))
            self.assertEqual(len(made["merges"]), 400)

    def test_the_extent_follows_each_op(self):
        dice = random.Random(3)
        sh = {"cells": {}, "vals": {"J9": 1}}
        extent = sheets._Extent(sh)
        for _ in range(500):
            cell = sheets.key(dice.randrange(6), dice.randrange(6))
            if dice.random() < 0.5:
                sh["cells"][cell] = dice.choice((1, 1, 1, "=PIVOT(A1:B2)"))
            else:
                sh["cells"].pop(cell, None)
            extent.update([cell])
            self.assertEqual(extent(), sheets.used(sh))

    def test_many_ops_of_one_edit(self):
        aid = store.publish(files={"sheet.json": {"sheets": [{"name": "S", "rows": [[1] * 40 for _ in range(2500)]}]}}, title="S", type="sheet")["id"]
        ops = [{"op": "merge", "range": f"AM{i + 1}:AN{i + 1}"} for i in range(250)] + [{"op": "unmerge", "range": f"{i + 1}:{i + 1}"} for i in range(250)]
        self.within(8, lambda: sheets.apply(aid, ops, by="hermes", sheet="S", base_rev=1))
        self.assertNotIn("merges", sheets.load(aid)["sheets"][0])

    def test_texts_full_of_opening_marks(self):
        for text in ("[" * 4000, "<u>" * 1333, "[a](" * 1000, "**" * 2000, "`a" * 2000):
            with self.subTest(text[:4]):
                self.within(2, lambda: boards.from_spec({"items": [{"type": "box", "kind": "diamond", "text": text}] * 10}))

    def test_marks_are_taken_off_as_before(self):
        plain = ((r"\[([^\]\n]*)\]\((?:[^()\s]|\([^()\s]*\))*\)", r"\1"), (r"`([^`\n]*)`", r"\1"), (r"<u>([^\n]+?)</u>", r"\1"),
                 (r"~~([^~\n]+)~~", r"\1"), (r"\*\*([^\n]+?)\*\*", r"\1"), (r"\*([^*\n]+?)\*", r"\1"))
        dice, bits = random.Random(5), ["[", "]", "(", ")", "<u>", "</u>", "`", "**", "*", "~~", "a", "b c", "\n", "[x](y)", "]("]
        for _ in range(3000):
            text = "".join(dice.choice(bits) for _ in range(dice.randint(1, 16)))
            expected = text
            for pattern, to in plain:
                expected = re.sub(pattern, to, expected)
            self.assertEqual(boards._plain(text), expected, json.dumps(text))

    def test_tables_beside_many_sections(self):
        items = [{"type": "table", "rows": [["a"] * 30] * 200, "x": i * 3000, "y": 0} for i in range(5)]
        items += [{"type": "section", "x": i * 600, "y": 9000, "w": 480, "h": 320} for i in range(30)]
        board = boards.from_spec({"items": items})
        self.within(3, lambda: boards._homes(board["items"]))
        table = next(it for it in board["items"] if it["type"] == "table")
        was = boards.rect(table)
        table["rows"] = [["a longer text"] * 30] * 200
        self.assertGreater(boards.rect(table)[2], was[2])  # measured again once its words are others


if __name__ == "__main__":
    unittest.main()
