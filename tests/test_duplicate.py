"""A duplicate holds what its original shows: the live doc, sheet or board as it stands, the files given to it, a page's
stored values. The two then live apart, and deleting one for good leaves nothing of it and takes nothing of the other."""

import base64
import json
import os
import sys
import tempfile
import _tmp  # noqa: F401  (this run's temporary files go in one folder, removed at exit)
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "plugin"))
os.environ.setdefault("HERMES_ARTIFACTS_DIR", tempfile.mkdtemp(prefix="hermes-artifacts-test-"))

from hermes_artifacts import api, boards, docs, history, sheets, store  # noqa: E402

PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=")
VIDEO = b"\0\0\0\x18ftypmp42" + b"v" * 5000


def encoded(raw):
    return base64.b64encode(raw).decode("ascii")


def duplicate(aid):
    return api.handle("POST", f"artifacts/{aid}/duplicate", {}, {})["id"]


def folder(aid):
    return store.root() / aid


def delete_for_good(aid):
    trashed = store.delete(aid)
    store.trash_delete(trashed.name)
    return trashed


class DuplicateTests(unittest.TestCase):
    def film(self):
        aid = store.publish(path=str(ROOT / "examples" / "motion"), title="Film", type="motion")["id"]
        store.upload_add(aid, "logo.png", encoded(PNG))
        store.upload_add(aid, "clip one.mp4", encoded(VIDEO))
        return aid

    def test_the_files_given_to_it_come_along(self):
        aid = self.film()
        copy = duplicate(aid)
        self.assertEqual(store.upload_list(copy), store.upload_list(aid))
        self.assertEqual(base64.b64decode(store.upload_read(copy, "clip one.mp4")["base64"]), VIDEO)
        sizes = [api.handle("GET", f"artifacts/{x}", {}, None)["size"] for x in (aid, copy)]
        self.assertEqual(sizes[0], sizes[1])

    def test_a_file_changed_or_removed_in_one_stays_in_the_other(self):
        aid = self.film()
        copy = duplicate(aid)
        store.upload_add(copy, "logo.png", encoded(PNG + b"new"))
        store.upload_remove(copy, "clip one.mp4")
        self.assertEqual(base64.b64decode(store.upload_read(aid, "logo.png")["base64"]), PNG)
        self.assertEqual(base64.b64decode(store.upload_read(aid, "clip one.mp4")["base64"]), VIDEO)

    def test_the_most_files_hold_for_the_copy(self):
        aid = self.film()
        copy = duplicate(aid)
        with mock.patch.object(store, "UPLOADS_MAX", 2), self.assertRaises(ValueError):
            store.upload_add(copy, "third.png", encoded(PNG))

    def test_a_pages_stored_values_come_along_and_part(self):
        aid = store.publish(title="Page", html="<p>1</p>")["id"]
        store.kv_set(aid, "done", ["a"])
        copy = duplicate(aid)
        store.kv_set(copy, "done", ["a", "b"])
        self.assertEqual((store.kv_all(aid), store.kv_all(copy)), ({"done": ["a"]}, {"done": ["a", "b"]}))

    def test_what_is_of_the_original_alone_stays_there(self):
        aid = store.publish(title="Page", html="<p>1</p>")["id"]
        store.comment_add(aid, "a note")
        store.sample_grant(aid, True)
        copy = duplicate(aid)
        self.assertEqual((store.comments_list(copy), store.sample_granted(copy)), ([], False))

    def test_a_doc_as_it_stands_with_its_picture(self):
        aid = store.publish(title="Doc", type="doc", files={"doc.md": "# Plan\n\nFirst words.\n"})["id"]
        block = docs.read(aid)["blocks"][1]["id"]
        docs.apply(aid, [{"op": "replace", "block": block, "md": "Words typed since."}], by="user")
        name = docs.upload(aid, "data:image/png;base64," + encoded(PNG))["name"]
        copy = duplicate(aid)
        words = lambda x: [b["md"] for b in docs.read(x)["blocks"]]
        self.assertEqual(words(copy), ["# Plan", "Words typed since."])
        self.assertEqual(docs.file_data(copy, name), docs.file_data(aid, name))
        docs.apply(copy, [{"op": "replace", "block": block, "md": "Only in the copy."}], by="user")
        self.assertEqual((words(aid)[1], words(copy)[1]), ("Words typed since.", "Only in the copy."))
        self.assertEqual(docs.left(docs.load(copy)), 0)  # Hermes is not at work in it

    def test_a_sheet_as_it_stands(self):
        aid = store.publish(title="Sheet", type="sheet", files={"sheet.json": {"sheets": [{"name": "Costs", "rows": [["Item", 1]]}]}})["id"]
        put = lambda x, value: sheets.apply(x, [{"op": "set", "range": "A1", "values": value}], by="user")
        first = lambda x: sheets.load(x)["sheets"][0]["cells"]["A1"]
        put(aid, "Typed since")
        copy = duplicate(aid)
        self.assertEqual(first(copy), "Typed since")
        put(copy, "Only in the copy")
        self.assertEqual((first(aid), first(copy)), ("Typed since", "Only in the copy"))
        sheets._CACHE.clear()
        self.assertEqual((first(aid), first(copy)), ("Typed since", "Only in the copy"))
        sheets.history(copy)  # its own, begun with the copy

    def test_a_board_as_it_stands(self):
        aid = store.publish(title="Board", type="board", files={"board.json": {"items": []}})["id"]
        add = lambda x, i: boards.apply(x, [{"op": "add", "items": [{"id": i, "type": "note", "text": i, "x": 0, "y": 0}]}], by="user")
        ids = lambda x: sorted(it["id"] for it in boards.load(x)["items"])
        add(aid, "one")
        copy = duplicate(aid)
        add(copy, "two")
        self.assertEqual((ids(aid), ids(copy)), (["one"], ["one", "two"]))
        boards._CACHE.clear()
        self.assertEqual((ids(aid), ids(copy)), (["one"], ["one", "two"]))

    def test_a_copy_that_could_not_be_finished_is_not_left(self):
        aid = self.film()
        before = {p.name for p in store.root().iterdir()}
        with mock.patch.object(store, "_link_or_copy", side_effect=OSError("disk full")), self.assertRaises(OSError):
            duplicate(aid)
        self.assertEqual({p.name for p in store.root().iterdir()}, before)

    def test_trash_and_back_and_an_older_version_keep_the_files(self):
        aid = self.film()
        files = store.upload_list(aid)
        store.publish(aid=aid, base=True, files={"notes.txt": "second"})
        history.restore(aid, 1)
        self.assertEqual(store.upload_list(aid), files)
        store.delete(aid)
        store.restore(aid)
        self.assertEqual((store.upload_list(aid), len(files)), (files, 2))

    def test_deleted_for_good_leaves_nothing_and_takes_nothing_of_the_other(self):
        for gone_first in (0, 1):
            pair = [self.film()]
            pair.append(duplicate(pair[0]))
            gone, stays = pair[gone_first], pair[1 - gone_first]
            trashed = delete_for_good(gone)
            self.assertFalse(trashed.exists() or folder(gone).exists())
            self.assertEqual(base64.b64decode(store.upload_read(stays, "logo.png")["base64"]), PNG)


if __name__ == "__main__":
    unittest.main()
