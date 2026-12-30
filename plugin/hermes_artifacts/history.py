"""A dashboard's History: every version with who made it and what changed ("Edited the
page", "Added Signups", "Edited the filters", "Created the page", "Restored the 10:42 version"), the
changes of one version line by line, and Restore (a new version holding that one's files)."""

from __future__ import annotations

import difflib
import json
import logging
import os
from pathlib import Path
from typing import Optional

from . import store

logger = logging.getLogger(__name__)
PAGE_EXT = (".html", ".css", ".js")
MAX_DIFF_LINES = 400


def _files(vdir: Path, unread: frozenset = frozenset()) -> dict[str, bytes]:
    """A version's files, without those in ``unread``."""
    if not vdir.is_dir():
        raise FileNotFoundError(f"{vdir.parent.name} {vdir.name}")
    return {rel: (vdir / rel).read_bytes() for rel, _ in store.walk_files(vdir)
            if rel not in unread}


def _shared(vdir: Path, other: Path) -> frozenset:
    """The files two versions hold as one linked file: the same in both, so neither copy is read."""
    def linked(rel: str) -> bool:
        try:
            return os.path.samefile(vdir / rel, other / rel)
        except OSError:
            return False
    return frozenset(rel for rel, _ in store.walk_files(vdir) if linked(rel))


def _text(b: Optional[bytes]) -> Optional[str]:
    if b is None:
        return None
    try:
        return b.decode("utf-8")
    except UnicodeDecodeError:
        return None


def _spec(files: dict[str, bytes]) -> dict:
    try:
        v = json.loads(files.get("dashboard.json", b"{}").decode("utf-8"))
        return v if isinstance(v, dict) else {}
    except (ValueError, UnicodeDecodeError):
        return {}


def _docs(files: dict[str, bytes], kind: str) -> dict[str, dict]:
    """The documents a version is made of, the way the History panel names them: the page, each
    source, the filters, the title, the look; for other types each file."""
    out: dict[str, dict] = {}
    if kind == "dashboard":
        spec = _spec(files)
        for did, d in (spec.get("datasets") or {}).items():
            if isinstance(d, dict):
                out[f"source:{did}"] = {"kind": "source", "name": str(d.get("title") or did), "value": d,
                                        "text": json.dumps(d, indent=2, ensure_ascii=False, sort_keys=True)}
        if "params" in spec:
            out["filters"] = {"kind": "filters", "name": "Filters", "value": spec.get("params"), "text": json.dumps(spec.get("params"), indent=2, ensure_ascii=False, sort_keys=True)}
        if spec.get("title") is not None:
            out["title"] = {"kind": "title", "name": "Title", "text": str(spec.get("title"))}
        if spec.get("look") is not None:
            out["look"] = {"kind": "look", "name": "Look", "text": json.dumps(spec.get("look"), indent=2, ensure_ascii=False, sort_keys=True)}
        if spec.get("layout") is not None:
            out["page:layout"] = {"kind": "page", "name": "dashboard.json layout", "text": json.dumps(spec.get("layout"), indent=2, ensure_ascii=False)}
        for rel, b in files.items():
            # drafts/: what versions before 0.20.0 wrote beside the page; a file, never the page.
            if rel.endswith(PAGE_EXT) and not rel.startswith("drafts/"):
                out[f"page:{rel}"] = {"kind": "page", "name": rel, "text": _text(b) or ""}
            elif rel.startswith(("data/", "drafts/")):
                out[f"file:{rel}"] = {"kind": "file", "name": rel, "text": _text(b) if len(b) < 400_000 else None, "size": len(b)}
    else:
        for rel, b in files.items():
            out[f"file:{rel}"] = {"kind": "file", "name": rel, "text": _text(b) if len(b) < 400_000 else None, "size": len(b)}
    return out


def _changes(before: Optional[dict], now: dict) -> list[dict]:
    before = before or {}
    out = []
    for key in sorted(set(before) | set(now)):
        a, b = before.get(key), now.get(key)
        if a is not None and b is not None and a.get("text") == b.get("text") and a.get("size") == b.get("size"):
            continue
        # A source or the filters the page wrote back unchanged but spelled its own way (198.0 read back as 198) is no change.
        if a is not None and b is not None and "value" in a and a.get("value") == b.get("value"):
            continue
        kind = "added" if a is None else "removed" if b is None else "edited"
        doc = b or a
        out.append({"key": key, "kind": kind, "doc": doc["kind"], "name": doc["name"]})
    return out


def _summary(changes: list[dict], first: bool, restored: Optional[int]) -> dict:
    """{what, name?, n?, restored?} — the words are the page's (translated there)."""
    if restored:
        return {"what": "restored", "restored": restored}
    if first:
        return {"what": "created"}
    page = any(c["doc"] == "page" for c in changes)
    sources = [c for c in changes if c["doc"] == "source"]
    filters = any(c["doc"] == "filters" for c in changes)
    title = any(c["doc"] == "title" for c in changes)
    look = any(c["doc"] == "look" for c in changes)
    things = []
    if page:
        things.append({"t": "page"})
    if len(sources) == 1:
        things.append({"t": "source", "name": sources[0]["name"], "kind": sources[0]["kind"]})
    elif sources:
        things.append({"t": "sources", "n": len(sources)})
    if filters:
        things.append({"t": "filters"})
    if title:
        things.append({"t": "title"})
    if look:
        things.append({"t": "look"})
    if not things:
        files = [c for c in changes if c["doc"] == "file"]
        if files:
            things.append({"t": "files", "n": len(files), "name": files[0]["name"] if len(files) == 1 else None})
    return {"what": "edited", "things": things}


DS_THINGS_MAX = 3
README_MARK = "<!-- @generated below by the Design System type"  # ds-page.js README_MARK: the README's generated tail follows


def _json(doc: Optional[dict]) -> dict:
    try:
        v = json.loads((doc or {}).get("text") or "{}")
        return v if isinstance(v, dict) else {}
    except ValueError:
        return {}


def _list(value) -> list:
    return value if isinstance(value, list) else []


def _ds_tokens(tokens: dict) -> dict[str, dict]:
    """name -> {"value", "usage", "group"} for every token and type style of a tokens.json."""
    out: dict[str, dict] = {}
    for fam, block in tokens.items():
        if not isinstance(block, dict):
            continue
        items = block.get("tokens") if fam != "type" else [s for g in _list(block.get("groups")) if isinstance(g, dict) for s in _list(g.get("styles"))]
        for t in items if isinstance(items, list) else []:
            if isinstance(t, dict) and isinstance(t.get("name"), str):
                name = t["name"].lstrip("-.")
                value = {k: v for k, v in t.items() if k not in ("name", "usage", "group")} if fam == "type" else t.get("value")
                out[name] = {"value": value, "usage": t.get("usage"), "group": t.get("group")}
    return out


def _ds_stem(t: dict, name: str) -> str:
    if isinstance(t.get("group"), str) and t["group"]:
        return t["group"]
    parts = name.rsplit("-", 1) if "-" in name else name.rsplit("_", 1) if "_" in name else name.rsplit(".", 1)
    return parts[0] if len(parts) == 2 and parts[0] else name


def _ds_things(before: dict, now: dict) -> list[dict]:
    """A design system's edit in words, at most DS_THINGS_MAX and how many more: the tokens it added, changed (in which
    theme), renamed or deleted, a group deleted whole, its README edited."""
    a_tokens, b_tokens = _json(before.get("file:tokens.json")), _json(now.get("file:tokens.json"))
    a, b = _ds_tokens(a_tokens), _ds_tokens(b_tokens)
    themes = {}
    for t in [t for tokens in (b_tokens, a_tokens) if isinstance(tokens.get("color"), dict) for t in _list(tokens["color"].get("themes"))]:
        if isinstance(t, dict) and isinstance(t.get("id"), str):
            themes.setdefault(t["id"].lower(), str(t.get("name") or t["id"]))
    gone, new = [n for n in a if n not in b], [n for n in b if n not in a]
    things: list[dict] = []
    for n in list(gone):  # a name gone and one come with the same value: renamed
        twin = next((m for m in new if b[m]["value"] == a[n]["value"]), None)
        if twin:
            things.append({"t": "ds-renamed", "name": n, "to": twin})
            gone.remove(n)
            new.remove(twin)
    groups: dict[str, list[str]] = {}
    for n in gone:
        groups.setdefault(_ds_stem(a[n], n), []).append(n)
    for g, names in groups.items():
        was = [n for n in a if _ds_stem(a[n], n) == g]
        if len(names) > 1 and len(names) == len(was):
            things.append({"t": "ds-group-deleted", "name": g})
        else:
            things.extend({"t": "ds-deleted", "name": n} for n in names)
    things.extend({"t": "ds-added", "name": n} for n in new)
    for n in b:
        if n not in a or a[n] == b[n]:
            continue
        va, vb = a[n]["value"], b[n]["value"]
        theme = None
        if va != vb and isinstance(va, dict) and isinstance(vb, dict):
            moved = [k for k in sorted(set(va) | set(vb)) if va.get(k) != vb.get(k)]
            theme = ", ".join(themes.get(k.lower(), k) for k in moved) or None
        things.append({"t": "ds-changed", "name": n, "theme": theme})
    readme = [(d.get("file:README.md") or {}).get("text") or "" for d in (before, now)]
    if readme[0].split(README_MARK)[0] != readme[1].split(README_MARK)[0]:
        things.append({"t": "ds-readme"})
    if len(things) > DS_THINGS_MAX:
        things = things[:DS_THINGS_MAX] + [{"t": "ds-more", "n": len(things) - DS_THINGS_MAX}]
    return things


def _compared(folder: Path, kind: str, version: dict, base: Optional[int]) -> dict:
    """What ``version`` changed over version ``base`` (None: it is the first): {base, at, changes, summary}."""
    now_dir, before_dir = folder / f"v{version['n']}", folder / f"v{base}" if base is not None else None
    shared = _shared(now_dir, before_dir) if before_dir else frozenset()
    if base is None and kind != "dashboard":  # only how many files it came with is told: none is read
        now = _docs({rel: b"" for rel, _ in store.walk_files(now_dir)}, kind)
    else:
        now = _docs(_files(now_dir, shared), kind)
    before = _docs(_files(before_dir, shared), kind) if before_dir else None
    changes = _changes(before, now)
    summary = _summary(changes, before is None, version.get("restored"))
    if kind == "design-system" and summary["what"] == "edited":
        try:
            summary["things"] = _ds_things(before, now) or summary["things"]
        except (AttributeError, TypeError, ValueError):  # a system of an odd shape: its files are told, the list still opens
            logger.warning("%s v%s: its tokens could not be compared", folder.name, version["n"], exc_info=True)
    return {"base": base, "at": version.get("published"), "changes": len(changes), "summary": summary}


def _known(meta: dict) -> dict[str, dict]:
    """{version number: _compared} of every kept version, from <artifact>/changes.json: a version never changes, so each
    is compared once, when it is made (remember) or, in an older artifact, when its list first opens. One whose version
    before was dropped since is compared again, with the one now before it."""
    folder = store._dir(meta["id"])
    path = folder / "changes.json"
    try:
        stored = json.loads(store.read_text(path))
    except (OSError, ValueError):
        stored = {}
    if not isinstance(stored, dict):
        stored = {}
    with os.scandir(folder) as entries:
        there = {entry.name for entry in entries if entry.is_dir()}
    known, base = {}, None
    for version in meta["versions"]:
        n = version["n"]
        if f"v{n}" not in there:
            continue
        row = stored.get(str(n))
        if not isinstance(row, dict) or row.get("base") != base or row.get("at") != version.get("published"):
            try:
                row = _compared(folder, meta.get("type", "page"), version, base)
            except FileNotFoundError:
                continue
        known[str(n)] = row
        base = n
    if known != stored:
        try:
            store.write_atomic(path, json.dumps(known, ensure_ascii=False), durable=False)  # made again when lost
        except OSError:
            logger.debug("%s: changes.json not written", meta["id"], exc_info=True)
    return known


def remember(meta: dict) -> None:
    """A version was just made: what it changed is worked out now, not when Versions opens. Never fails the publish."""
    try:
        _known(meta)
    except Exception:
        logger.debug("%s: what the version changed is not stored", meta.get("id"), exc_info=True)


def _undone(version: dict, row: dict) -> bool:
    """Whether an editing session of the person's left nothing changed (an edit and its undo)."""
    return bool(version.get("edit")) and not version.get("kept") and not version.get("restored") and row["base"] is not None and not row["changes"]


def versions(aid: str) -> list[dict]:
    """Newest first: {n, at, by, summary, current}. An edit undone again is one row with the version it equals, by its own number."""
    m = store.get_meta(aid)
    if not m:
        raise FileNotFoundError(aid)
    vs = m["versions"]
    known = _known(m)
    out = []
    for before, v in zip([{}, *vs], vs):
        row = known.get(str(v["n"]))
        if row is None:
            continue
        if out and _undone(v, row):
            out[-1]["n"] = v["n"]
            continue
        summary = dict(row["summary"])
        if summary["what"] == "edited" and isinstance(v.get("description"), str) and v["description"].strip():
            summary = {"what": "described", "text": v["description"].strip()}  # the publisher's own words first
        elif v.get("kept"):
            summary = {"what": "kept"}
        elif before.get("kept") and v.get("restored"):  # made with it (api._save_over), not by the user's Restore
            summary["what"] = "again"
        out.append({"n": v["n"], "at": v.get("published"), "by": v.get("by", "hermes"),
                    "summary": summary, "changes": row["changes"]})
    latest = vs[-1]["n"] if vs else None
    for o in out:
        o["current"] = o["n"] == latest
    return list(reversed(out))[:100]


def diff(aid: str, n: int) -> dict:
    """The changes version ``n`` made over the one before it, each line by line (or "too much")."""
    m = store.get_meta(aid)
    if not m:
        raise FileNotFoundError(aid)
    kind = m.get("type", "page")
    ns = [v["n"] for v in m["versions"]]
    if n not in ns:
        raise FileNotFoundError(f"v{n}")
    i, known = ns.index(n), _known(m)
    while i > 0 and str(ns[i]) in known and _undone(m["versions"][i], known[str(ns[i])]):
        i -= 1  # its row is that of the version it equals
    base = store._dir(aid)
    now = _docs(_files(base / f"v{n}"), kind)
    before = _docs(_files(base / f"v{ns[i - 1]}"), kind) if i > 0 else None
    out = []
    for c in _changes(before, now):
        a = (before or {}).get(c["key"], {}).get("text")
        b = now.get(c["key"], {}).get("text")
        lines = None
        if (a is not None or c["kind"] == "added") and (b is not None or c["kind"] == "removed"):
            d = list(difflib.unified_diff((a or "").splitlines(), (b or "").splitlines(), lineterm="", n=2))[2:]
            lines = d if len(d) <= MAX_DIFF_LINES else None
        added = sum(1 for x in (lines or []) if x.startswith("+"))
        removed = sum(1 for x in (lines or []) if x.startswith("-"))
        out.append({**c, "lines": lines, "added": added, "removed": removed})
    return {"n": n, "before": ns[i - 1] if i > 0 else None, "changes": out}


def restore(aid: str, n: int) -> dict:
    """A new version holding version ``n``'s files (Restore; Undo is restoring the one before)."""
    vdir = store.version_dir(aid, n)
    nm = store.publish(aid=aid, path=str(vdir), by="user", restored=n)
    return {"ok": True, "version": nm["versions"][-1]["n"], "restored": n}
