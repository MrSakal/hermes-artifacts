"""The page API and Hermes' tools write from two processes (or two copies of the modules in one): no edit answered "ok"
is lost, and no two of them can wait for each other."""

import importlib
import importlib.util
import json
import os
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
sys.path.insert(0, str(ROOT / "plugin"))
os.environ.setdefault("HERMES_ARTIFACTS_DIR", tempfile.mkdtemp(prefix="hermes-artifacts-test-"))

from hermes_artifacts import api, asks, boards, calc, docs, history, live, sheets, store  # noqa: E402

EDITS = 12
WRITER = """
import sys
sys.path.insert(0, sys.argv[1])
from hermes_artifacts import boards, docs, sheets, store
kind, aid, who, count = sys.argv[2], sys.argv[3], sys.argv[4], int(sys.argv[5])
column = "A" if who == "one" else "B"
print("ready", flush=True)
sys.stdin.readline()
for i in range(count):
    word = f"{who}-{i}."
    if kind == "comments": store.comment_add(aid, word)
    elif kind == "storage": store.kv_set(aid, word, 1)
    elif kind == "inbox": store.inbox_add(aid, word); store.inbox_ack(["none"])
    elif kind == "doc": docs.apply(aid, [{"op": "insert", "after": None, "md": word}], by="user")
    elif kind == "sheet": sheets.apply(aid, [{"op": "set", "range": f"{column}{i + 1}", "values": [[word]]}], by="user")
    elif kind == "board": boards.apply(aid, [{"op": "add", "items": [{"type": "note", "text": word, "x": i * 10, "y": 0}]}], by="user")
"""
SHEET = {"sheets": [{"name": "S", "rows": [["x"]]}, {"name": "Z", "rows": [["y"]]}]}


def publish(kind):
    files = {"doc": {"doc.md": "# T\n\nx\n"}, "sheet": {"sheet.json": SHEET}, "board": {"board.json": {"items": []}}}
    return store.publish(files=files.get(kind, {"index.html": "<p>x</p>"}), title="T", type=kind if kind in files else "page")["id"]


def second_copy():
    """The package loaded once more under another name, with locks and memory of its own, as another process has."""
    name = "hermes_artifacts_second_copy"
    if name not in sys.modules:
        spec = importlib.util.spec_from_file_location(name, ROOT / "plugin/hermes_artifacts/__init__.py",
                                                      submodule_search_locations=[str(ROOT / "plugin/hermes_artifacts")])
        sys.modules[name] = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(sys.modules[name])
    return tuple(importlib.import_module(f"{name}.{part}") for part in ("store", "docs", "sheets"))


class TwoWritersTests(unittest.TestCase):
    def write_from_two_processes(self, kind):
        aid = publish(kind)
        writers = [subprocess.Popen([sys.executable, "-c", WRITER, str(ROOT / "plugin"), kind, aid, who, str(EDITS)],
                                    stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True) for who in ("one", "two")]
        for writer in writers:
            writer.stdout.readline()
        for writer in writers:  # nobody has opened it yet: both make its first state at once too
            writer.stdin.write("go\n")
            writer.stdin.flush()
        for writer in writers:
            _, errors = writer.communicate(timeout=120)
            self.assertEqual(writer.returncode, 0, errors)
        return aid, {f"{who}-{i}." for who in ("one", "two") for i in range(EDITS)}

    def test_every_edit_answered_is_there(self):
        there = {"comments": lambda aid: {c["text"] for c in store.comments_list(aid)},
                 "storage": lambda aid: set(store.kv_all(aid)),
                 "inbox": lambda aid: {i["text"] for i in store.inbox_list(aid)},
                 "doc": lambda aid: {b["md"] for b in docs.load(aid)["tabs"][0]["blocks"]} - {"# T", "x"},
                 "sheet": lambda aid: set(sheets.load(aid)["sheets"][0]["cells"].values()) - {"x"},
                 "board": lambda aid: {it["text"] for it in boards.load(aid)["items"]}}
        for kind, read in there.items():
            with self.subTest(kind):
                aid, words = self.write_from_two_processes(kind)
                self.assertEqual(read(aid), words)

    def other_edit_during(self, module, step, edit, other_edit):
        """``edit``, with ``other_edit`` started from the second copy just before ``edit`` writes (at ``step``)."""
        real, others = getattr(module, step), []

        def meanwhile(*args, **kwargs):
            if not others:
                others.append(threading.Thread(target=other_edit))
                others[0].start()
                others[0].join(0.2)
                self.assertTrue(others[0].is_alive(), "it did not wait")
            return real(*args, **kwargs)
        with mock.patch.object(module, step, meanwhile):
            edit()
        others[0].join(30)
        self.assertFalse(others[0].is_alive())

    def test_an_edit_made_while_another_is_being_written_waits_for_it(self):
        _, other_docs, other_sheets = second_copy()
        aid = publish("doc")
        rev = docs.load(aid)["tabs"][0]["rev"]
        self.other_edit_during(docs, "_save", lambda: docs.apply(aid, [{"op": "insert", "after": None, "md": "Hermes"}], by="hermes", base_rev=rev),
                               lambda: other_docs.apply(aid, [{"op": "insert", "after": None, "md": "person"}], by="user"))
        self.assertLessEqual({"Hermes", "person"}, {b["md"] for b in docs.load(aid)["tabs"][0]["blocks"]})
        aid = publish("sheet")
        last = sheets.load(aid)["sheets"][1]
        self.other_edit_during(sheets, "_append", lambda: sheets.apply(aid, [{"op": "set", "range": "B1", "values": [["Hermes"]]}], by="hermes",
                                                                       sheet=last["id"], base_rev=last["rev"]),
                               lambda: other_sheets.apply(aid, [{"op": "delete_sheet"}], by="user", sheet=last["id"]))
        sheets._CACHE.clear()
        self.assertEqual([s["name"] for s in sheets.load(aid)["sheets"]], ["S"])

    def test_values_computed_for_a_workbook_changed_meanwhile_are_not_saved_over_the_change(self):
        _, _, other_sheets = second_copy()
        aid = publish("sheet")
        sheet = sheets.load(aid)["sheets"][0]
        sheets.apply(aid, [{"op": "set", "range": "B1", "values": [["=1+1"]]}], by="hermes", sheet=sheet["id"], base_rev=sheet["rev"])

        def slow_calculation(state, **_):
            self.assertEqual(store._META_HELD["depth"], 0)  # others can write while it computes
            if state["sheets"][0]["cells"].get("C1") is None:
                other_sheets.apply(aid, [{"op": "set", "range": "C1", "values": [["person"]]}], by="user", sheet=sheet["id"])
            for s in state["sheets"]:
                s["vals_at"] = time.time()
            return True
        with mock.patch.object(calc, "refresh", slow_calculation):
            self.assertIn("person", json.dumps(sheets.read(aid, agent=True)["rows"]))
        sheets._CACHE.clear()
        self.assertEqual(sheets.load(aid)["sheets"][0]["cells"]["C1"], "person")


class BrokenSheetTests(unittest.TestCase):
    def test_a_sheet_with_an_edit_of_a_sheet_that_is_gone_opens_again(self):
        aid = publish("sheet")
        first, last = sheets.load(aid)["sheets"]
        sheets.apply(aid, [{"op": "set", "range": "B1", "values": [["one"]]}], by="user", sheet=first["id"])
        journals = sheets._journals(sheets._state_path(aid))
        record = json.loads(journals[0].read_bytes().split(b"\n")[-2])
        gone = {**record, "seq": record["seq"] + 1, "head": {**record["head"], "id": "gone"}}
        after = {**record, "seq": record["seq"] + 2, "cells": {"B2": "two"}, "fmt": {}, "vals": {}}
        for journal in journals:
            with journal.open("ab") as f:
                f.write(b"".join(b"\n" + json.dumps(r).encode() + b"\n" for r in (gone, after)))
        sheets._CACHE.clear()
        with self.assertLogs(sheets.logger, "WARNING"):
            cells = sheets.load(aid)["sheets"][0]["cells"]
        self.assertEqual((cells["B1"], cells["B2"]), ("one", "two"))
        self.assertTrue(sheets.apply(aid, [{"op": "set", "range": "B3", "values": [["three"]]}], by="user")["ok"])


class OrderChecked:
    """A module's lock that refuses to be taken by a thread that holds store._meta_lock and not this one yet."""

    def __init__(self, lock):
        self.lock = lock

    def __enter__(self):
        if store._META_HELD["depth"] and store._LOCK._is_owned() and not self.lock._is_owned():
            raise AssertionError("a module's lock taken under store._meta_lock")
        return self.lock.__enter__()

    def __exit__(self, *error):
        return self.lock.__exit__(*error)


class LockOrderTests(unittest.TestCase):
    def test_nothing_that_holds_the_data_folders_lock_takes_a_modules_lock(self):
        with mock.patch.object(docs, "_LOCK", OrderChecked(docs._LOCK)), mock.patch.object(sheets, "_LOCK", OrderChecked(sheets._LOCK)), \
                mock.patch.object(boards, "_LOCK", OrderChecked(boards._LOCK)):
            edits = {"doc": lambda aid: docs.apply(aid, [{"op": "insert", "after": None, "md": "w"}], by="hermes"),
                     "sheet": lambda aid: sheets.apply(aid, [{"op": "insert_rows", "at": 1, "n": 1}], by="hermes"),
                     "board": lambda aid: boards.apply(aid, [{"op": "add", "items": [{"type": "note", "text": "n", "x": 0, "y": 0}]}], by="hermes")}
            for kind, edit in edits.items():
                aid = publish(kind)
                marked = asks.mark(aid)
                edit(aid)
                self.assertTrue(asks.undo(aid, marked)["changed"])
                store.duplicate(aid, "Copy")
                api.handle("GET", f"artifacts/{aid}/html", {}, None)
                history.versions(aid)
                store.delete(aid)
                store.restore(aid)
                store.sweep(now=time.time() + 90 * 86400)
                store.trash_delete(store.delete(aid).name)

    def test_a_reload_in_the_middle_of_an_edit_loses_nothing_and_holds_nobody_up(self):
        copy_store, copy_docs, copy_sheets = second_copy()
        edits = ((copy_docs, "doc", "_save", lambda aid, word: copy_docs.apply(aid, [{"op": "insert", "after": None, "md": word}], by="user")),
                 (copy_sheets, "sheet", "_append", lambda aid, word: copy_sheets.apply(aid, [{"op": "set", "range": {"during": "B1", "after": "C1"}[word],
                                                                                              "values": [[word]]}], by="user")))
        for module, kind, step, edit in edits:
            with self.subTest(kind):
                aid = publish(kind)
                edit(aid, "during")
                with copy_store._meta_lock():  # its "Last edited" is due: the edit takes the lock once more after its write
                    meta = copy_store.get_meta(aid)
                    copy_store._write_meta(copy_store._dir(aid), {**meta, "updated": 0})
                real, others = getattr(module, step), []

                def reload_and_write(*args, **kwargs):
                    if not others:
                        others.append(threading.Thread(target=edit, args=(aid, "after")))
                        for name in ("store", "docs", "calc", "sheets"):
                            importlib.reload(sys.modules[f"{copy_store.__package__}.{name}"])
                        others[0].start()  # waits for the module's lock
                        time.sleep(0.2)
                    return real(*args, **kwargs)
                started = time.monotonic()
                setattr(module, step, reload_and_write)
                edit(aid, "during")
                others[0].join(20)
                self.assertFalse(others[0].is_alive(), "the two wait for each other")
                self.assertLess(time.monotonic() - started, 15)
                self.assertEqual(copy_store._META_HELD["depth"], 0)
                there = json.dumps(docs.load(aid)["tabs"] if kind == "doc" else sheets.load(aid)["sheets"])
                self.assertIn("during", there)
                self.assertIn("after", there)


class QueryEditTests(unittest.TestCase):
    def test_a_version_published_while_a_query_is_edited_waits(self):
        spec = {"title": "D", "datasets": {"d": {"source": {"kind": "call", "tool": "mcp_x_y", "args": {"n": 1}}, "rows": []}}, "blocks": []}
        aid = store.publish(files={"dashboard.json": spec}, title="D", type="dashboard")["id"]
        depths, real = [], store.read_file
        with mock.patch.object(store, "read_file", lambda *a, **k: (depths.append(store._META_HELD["depth"]), real(*a, **k))[1]), \
                mock.patch.object(store, "publish", side_effect=store.Refusal("far enough")), self.assertRaises(store.Refusal):
            live.edit_args(aid, "d", {"n": 2})
        self.assertTrue(depths and all(depths))


if __name__ == "__main__":
    unittest.main()
