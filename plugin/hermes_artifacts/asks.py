"""Undo of one request to Hermes: ``mark`` before it is sent, ``undo`` with that mark. A versioned artifact goes back
to the version it had; a sheet to the version of its workbook, a doc (tab by tab) and a board to the state before
Hermes' edits. Never over what the person changed after them."""

from __future__ import annotations

from . import boards, docs, history, sheets, store


def _live_state(aid: str, kind: str) -> tuple[dict[str, tuple[int, str]], list]:
    """A live artifact's parts (a doc's tabs, a workbook's sheets, the board), id -> (rev, name), and its log."""
    state = {"doc": docs, "sheet": sheets, "board": boards}[kind].load(aid)
    if kind == "board":
        return {"board": (state["rev"], state["title"])}, state["log"]
    listed, name = ("tabs", "title") if kind == "doc" else ("sheets", "name")
    return {part["id"]: (part["rev"], part[name]) for part in state[listed]}, state["log"]


def _end_stretch(aid: str, kind: str) -> None:
    """Hermes' next edit keeps a state of its own to go back to: edits close in time share one otherwise."""
    if kind == "sheet":
        with sheets._writing(aid):
            state = sheets.load(aid)
            if any(w["start"] for w in state["windows"].values()):
                for window in state["windows"].values():
                    window["start"] = 0
                sheets._save(aid, state)
    elif kind == "board":
        with boards._LOCK:
            state = boards.load(aid)
            if (state.get("run") or {}).get("since"):
                state["run"]["since"] = 0
                boards._save(aid, state)


def mark(aid: str) -> dict:
    """What ``undo`` needs to know of the artifact as it is now."""
    meta = store.get_meta(aid)
    if meta is None:
        raise store.no_artifact(aid)
    out = {"version": meta["versions"][-1]["n"]}
    kind = meta.get("type", "page")
    if kind in ("doc", "sheet", "board"):
        _end_stretch(aid, kind)
        out["parts"] = {part: rev for part, (rev, _) in _live_state(aid, kind)[0].items()}
    if kind == "sheet":
        out["book"] = _last_book(sheets.load(aid))
    return out


def _last_book(state: dict) -> int:
    return state["books"][-1]["n"] if state["books"] else 0


def _undo_workbook(aid: str, marked: int) -> bool:
    """The whole workbook back to the version before Hermes' edits, so that no formula points to the wrong cells and a
    sheet Hermes added or deleted goes or comes back too. ``marked``: the last version kept when the request was made."""
    with sheets._writing(aid):
        state = sheets.load(aid)
        kept = [b for b in state["books"] if b["n"] > marked]  # the first of them is the workbook as it was marked
        if not kept:
            return False
        ours = ("hermes", "restore")
        if state["windows"]["book"]["by"] not in ours or kept[0]["n"] != marked + 1:  # the person's, or no longer kept
            raise _changed_since()
        back = next((i for i in range(len(kept) - 1, 0, -1) if kept[i]["by"] not in ours), 0)
        if any(version["by"] == "hermes" for version in kept[1:back]):
            raise _changed_since()
        sheets.restore(aid, None, -kept[back]["n"])
        return True


def _changed_since() -> store.Refusal:
    return store.Refusal("changed since: it is in the version history", code="changed")


def _before_hermes(states: list, rev: int) -> int:
    """The rev to go back to: the newest state before Hermes' edits after ``rev``. ``states``: newest first; one that
    a later request's Undo brought back ("restore") is no change of the person's."""
    for i, state in enumerate(states):
        if state["by"] not in ("hermes", "restore") or state["rev"] <= rev:
            if i == 0 or any(s["by"] == "hermes" and s["rev"] > rev for s in states[i:]):
                raise _changed_since()
            return state["rev"]
    raise _changed_since()  # the state before is no longer kept


def undo(aid: str, marked: dict) -> dict:
    """Takes back what Hermes changed since ``mark``: {ok, changed, left: names of parts it added, which stay}."""
    meta = store.get_meta(aid)
    if meta is None:
        raise store.no_artifact(aid)
    version, parts = marked.get("version"), marked.get("parts")
    newer = [v for v in meta["versions"] if v["n"] > version]
    if newer:
        if any(v.get("by") != "hermes" and (v.get("restored") or 0) < version for v in newer) or not any(v["n"] == version for v in meta["versions"]):
            raise _changed_since()
        history.restore(aid, version)
        return {"ok": True, "changed": True, "left": []}
    kind = meta.get("type", "page")
    if kind not in ("doc", "sheet", "board") or not isinstance(parts, dict):
        return {"ok": True, "changed": False, "left": []}
    if kind == "sheet":
        if not isinstance(marked.get("book"), int):
            raise _changed_since()
        if any("restored" in e and isinstance(parts.get(e["sheet"]), int) and e["rev"] > parts[e["sheet"]] > e["restored"] for e in sheets.load(aid)["log"]):
            raise _changed_since()  # the person went back further
        return {"ok": True, "changed": _undo_workbook(aid, marked["book"]), "left": []}
    now, log = _live_state(aid, kind)
    back = {}
    for part, (rev, _) in now.items():
        if isinstance(parts.get(part), int) and rev > parts[part]:
            if any("restored" in e and e["rev"] > parts[part] > e["restored"] and part in (e.get("tab"), "board") for e in log):
                raise _changed_since()  # the person went back further
            states = (docs.history(aid, part) if kind == "doc" else boards.history(aid))["snaps"]
            back[part] = _before_hermes(states, parts[part])
    for part, rev in back.items():  # all looked at first: one refused leaves every part as it is
        if kind == "board":
            boards.restore(aid, rev)
        else:
            docs.restore(aid, part, rev)
    left = [name for part, (_, name) in now.items() if part not in parts]
    return {"ok": True, "changed": bool(back), "left": left}
