"""The plugin's REST API, as plain functions behind one dispatcher.

``dashboard/plugin_api.py`` mounts a single catch-all route that calls :func:`handle`. Hermes mounts a
plugin's router once, when its web server starts, and an update never replaces it; keeping the router
fixed and this module reloadable makes a plugin update take effect without restarting the server.
"""

from __future__ import annotations

import base64
import hashlib
import json
import os
import re
from typing import Any, Optional

from . import asks, boards, bundle, diagnostics, docs, history, ifc_reader, live, merge, render, running, sheets, store
from .server import ASSETS, inject_bridge


class ApiError(Exception):
    def __init__(self, status: int, detail: str):
        super().__init__(detail)
        self.status, self.detail = status, detail


def _retitled_readme(aid: str, old: str, new: str) -> dict:
    """A design system renamed: its README.md with the first "# <old name>" line as "# <new name>" ({} when it has none)."""
    p = store.version_dir(aid) / "README.md"
    if not p.is_file():
        return {}
    text = store.read_text(p)
    m = re.search(r"^#[ \t]+(.+?)[ \t]*#*[ \t]*$", text, re.M)
    if not m or m.group(1).strip() != old.strip():
        return {}
    return {"README.md": text[:m.start()] + "# " + new + text[m.end():]}


def _view(m: dict, base=None, extras: Optional[tuple] = None) -> dict:
    """A gallery card. ``extras``: (open comment threads, has a preview) when the caller has them (store.cards)."""
    comments, preview = extras if extras is not None else (
        store.open_threads(m["id"], base), store.preview_path(m["id"], m["versions"][-1]["n"], base).is_file())
    return {"id": m["id"], "title": m["title"], "type": m.get("type", "page"),
            "version": m["versions"][-1]["n"], "versions": [x["n"] for x in m["versions"]],
            "created": m.get("created"), "updated": m.get("updated"),
            "description": m.get("description", ""), "pinned": bool(m.get("pinned")),
            "session": m.get("session"), "folder": m.get("folder") or None, "opened": m.get("opened"),
            "comments": comments, **({"preview": True} if preview else {})}


def copy_title(title: str, word: str, titles) -> str:
    """Duplicate's title: "X (copy)", then "X (copy 2)", "X (copy 3)"… whichever of those ``titles`` (the
    artifacts there are) lacks first. A copy of a copy counts on from its original: "X (copy)" and
    "X (copy 2)" give the next free "X (copy n)". ``word`` is the gallery's own word for it ("copy",
    "másolat")."""
    m = re.fullmatch(r"(.*) \(" + re.escape(word) + r"(?: [0-9]+)?\)", title, re.S)
    base, have = (m.group(1) if m and m.group(1).strip() else title), set(titles)
    n = 1
    while True:
        name = (base[:200 - len(word) - 12] + (f" ({word})" if n == 1 else f" ({word} {n})"))
        if name not in have:
            return name
        n += 1


SOURCE_FILE_MAX = 512 * 1024  # bytes of one file the source view shows; a larger one is listed without its text
SOURCE_TOTAL_MAX = 4 * 1024 * 1024  # bytes of text the source view gets in all


def _source_texts(aid: str, names: list, version: Optional[int]) -> list:
    """The source view's files: [{name, text}] for each UTF-8 text file, text None for a binary or a file over
    the caps (named, so the view can say it is left out)."""
    out, total = [], 0
    for name in names:
        data = store.read_file(aid, name, version)
        text = None
        if len(data) <= SOURCE_FILE_MAX and total + len(data) <= SOURCE_TOTAL_MAX and b"\0" not in data:
            try:
                text = data.decode("utf-8")
                total += len(data)
            except UnicodeDecodeError:
                pass
        out.append({"name": name, "text": text})
    return out


# A typed artifact's document is its type's runtime (250-560 KB, the same for every artifact of the type) with
# one content tag before </head>. The host may cache the runtime part ("shell", the bridge already in it) by its
# hash and fetch only the content: GET artifacts/<id>/html?split=1 -> {id, version, type, shell: <hash>,
# content: <tag>} (a page, or a runtime without </head>: {html} as without split); GET shells/<hash> ->
# {hash, head, tail} (404 once this process no longer knows it: ask again without split). The document is
# head + content + tail, byte for byte what GET artifacts/<id>/html answers.
_SHELLS: dict = {}  # hash -> (head, tail)
_SHELL_OF: dict = {}  # kind -> (runtime html, bridge tag, hash): made again when either changes


def _paper() -> str:
    """assets/paper.js (a page as a PDF) with the two functions of the kit it shares, which a page has no kit for."""
    kit = (render.TYPES_DIR / "_kit" / "kit.js").read_text("utf-8")
    shared = [re.search(rf"\n  function {name}\(.*?\n  }}\n", kit, re.S).group(0) for name in ("textLines", "pdfText")]
    return (ASSETS / "paper.js").read_text("utf-8").replace("/* kit: textLines, pdfText */", "".join(shared))


def _shell(kind: str) -> Optional[str]:
    from .server import _bridge_tag
    html, tag = render.runtime(kind), _bridge_tag()
    hit = _SHELL_OF.get(kind)
    if hit and hit[0] is html and hit[1] is tag:
        return hit[2]
    i = html.lower().find("</head>")
    if i == -1:
        return None
    head = inject_bridge(html[:i].encode("utf-8")).decode("utf-8")
    tail = html[i:]
    h = hashlib.sha256((head + "\0" + tail).encode("utf-8")).hexdigest()[:32]
    old = hit[2] if hit else None
    if old and old != h:
        _SHELLS.pop(old, None)
    _SHELLS[h] = (head, tail)
    _SHELL_OF[kind] = (html, tag, h)
    return h


def chat_status(session: Optional[str]) -> dict:
    """The artifact's chat, as the Chat button decides: open it while it exists and is not
    archived, else start a new chat that refers to the artifact. ``known`` is false when Hermes'
    session store can't be read here (the desktop then asks the gateway)."""
    if not session:
        return {"session": None, "known": True, "exists": False, "archived": False}
    try:
        from hermes_state import SessionDB
        db = SessionDB(read_only=True)
        try:
            row = db.get_session_list_row(session)
        finally:
            try:
                db.close()
            except Exception:
                pass
    except Exception:
        return {"session": session, "known": False, "exists": None, "archived": None}
    return {"session": session, "known": True, "exists": bool(row), "archived": bool(row and row.get("archived"))}


def _meta(aid: str) -> dict:
    try:
        m = store.get_meta(aid)
    except ValueError as e:
        raise ApiError(400, str(e))
    if not m:
        raise ApiError(404, "unknown artifact")
    return m


def _page_cid(a: dict) -> bool:
    """A doc edit sent by the doc page's outbox carries its client id (cid) on an op."""
    ops = a.get("ops")
    return isinstance(ops, list) and docs._cid([o for o in ops if isinstance(o, dict)]) is not None


def _int(v) -> Optional[int]:
    if v in (None, ""):
        return None
    try:
        return int(v)
    except (TypeError, ValueError):
        raise ApiError(400, f"not a number: {v!r}")


_VENDOR = render.TYPES_DIR / "vendor"
# What a typed artifact's own viewer may write back (its editor saving a change), per type.
_SAVE_PATHS = {"slides": r"^(deck\.json|slides/[A-Za-z0-9_-]{1,64}\.html|img/[A-Za-z0-9_-]{1,64}\.(png|jpe?g|gif|webp))$",
               "doc": r"^doc\.md$",
               # Dashboard: the editor (page text, cards), Design (dashboard.json look), a replaced data file.
               "dashboard": r"^(dashboard\.json|[A-Za-z0-9_-]{1,64}\.(html|css|js)|data/[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}\.(csv|tsv|json))$",
               # Design: the index, artboard sources (the canvas edits text, styles, positions, tweaks) and uploads.
               "design": r"^(canvas\.json|[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}(/[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}){0,3}\.dc\.html"
                         r"|uploads/[A-Za-z0-9_-]{1,64}\.(png|jpe?g|gif|webp))$",
               # Model: the model and the meshes brought in (a data: URL of any type, stored as the file).
               "model": r"^(model\.json|meshes/[A-Za-z0-9_-]{1,64}\.(glb|gltf|stl|obj|ply|3mf|ifc))$",  # ifc: taken away once it is a GLB
               # Motion: the page's own records of what the user retyped, recolored, refaced, recut, retouched or added.
               "motion": r"^modules/(retyped|recolored|refaced|recut|retouched|added)\.json$",
               # Design System: tokens, the brand book, component guidelines, asset uploads and group notes.
               "design-system": r"^(design-system\.json|tokens\.json|README\.md|[A-Za-z0-9][A-Za-z0-9_-]{0,63}\.md"
                                r"|components/[A-Za-z_][A-Za-z0-9_]{0,63}/README\.md"
                                r"|assets/[A-Za-z0-9][A-Za-z0-9_-]{0,63}/([A-Za-z0-9][A-Za-z0-9_.-]{0,99}\.(png|jpe?g|gif|webp|svg)|README\.md)"
                                r"|fonts/[A-Za-z0-9][A-Za-z0-9_.-]{0,99}\.(woff2?|ttf|otf))$"}
_IMG_PATH = re.compile(r"\.(png|jpe?g|gif|webp)$", re.I)
# An image the slide editor uploads: a data: URI of one of these, stored as the binary file.
_IMG_URI = re.compile(r"^data:image/(png|jpeg|gif|webp);base64,([A-Za-z0-9+/=]+)$")
# A font the Design System page uploads (Typography, Upload font).
_FONT_PATH = re.compile(r"\.(woff2?|ttf|otf)$", re.I)
_FONT_URI = re.compile(r"^data:(?:font/[a-z0-9.+-]+|application/(?:font-woff2?|x-font-[a-z]+|vnd\.ms-opentype|octet-stream));base64,([A-Za-z0-9+/=]+)$")
MAX_UPLOAD_BYTES = 8 * 1024 * 1024
META_TEXT_MAX = 300  # a title or a description at most (plugin.js META_CHARS, store.update_meta): every gallery card carries both
FOLDER_MAX = 40  # a new gallery folder's name at most (plugin.js FOLDER_MAX); older, longer ones keep working
# A mesh the model page brings in: any data: URL (browsers name these types inconsistently).
_MESH_PATH = re.compile(r"^meshes/.+\.(glb|gltf|stl|obj|ply|3mf|ifc)$", re.I)
_ANY_URI = re.compile(r"^data:[^,]*;base64,([A-Za-z0-9+/=]+)$")
# An SVG the Design System page uploads (Assets): text or a base64 data: URI, kept only when static.
_SVG_PATH = re.compile(r"\.svg$", re.I)
_safe_svg = store.safe_svg  # shared with boards.py (a drawing's SVG)


_DS_PARTS = ("tokens.json", "components/bundle.css", "README.md")  # with fonts/: what another artifact wears


def design_system(dsid: Optional[str], version: Optional[int] = None) -> dict:
    """A design system for another artifact to wear: tokens.json, components/bundle.css, its fonts as
    data: URIs, README. None: the default one (or {"none": true}). `version`: the one the artifact was
    built on (an artifact keeps wearing it until it is moved on); a version no longer kept: the latest."""
    dsid = dsid or store.settings().get("default_design_system")
    m = store.get_meta(dsid) if dsid else None
    if not m or m.get("type") != "design-system":
        return {"none": True}
    kept = [v["n"] for v in m["versions"]]
    n = int(version) if isinstance(version, int) and not isinstance(version, bool) and version in kept else kept[-1]
    vdir = store.version_dir(dsid, n)
    files = render.content_json(vdir, lambda rel: rel.startswith("fonts/") or rel in _DS_PARTS)
    try:
        tokens = json.loads(files.get("tokens.json") or "{}")
    except ValueError:
        tokens = {}
    fonts = {k: v for k, v in files.items() if k.startswith("fonts/")}
    return {"id": dsid, "title": m.get("title", dsid), "version": n, "latest": kept[-1], "tokens": tokens,
            "css": files.get("components/bundle.css", ""), "fonts": fonts, "readme": files.get("README.md", "")}


def _holds(aid: str, n: int, files: dict) -> bool:
    """Version n has each of a save's files as it sent them (None: no such file). A JSON file the publish
    wrote again (a deck's design system records) counts by its value."""
    for rel, val in files.items():
        try:
            have = store.read_file(aid, rel, n)
        except FileNotFoundError:
            have = None
        if val is None or have is None:
            if val is not have:
                return False
            continue
        want = base64.b64decode(val["base64"]) if isinstance(val, dict) else val.encode("utf-8")
        if have == want:
            continue
        try:
            if rel.endswith(".json") and json.loads(have) == json.loads(want):
                continue
        except ValueError:
            pass
        return False
    return True


# Types whose page goes on with its edit over a newer version (its saves hold all of it, on the version it knows whole)...
_SAVES_OVER = {"slides", "dashboard", "motion", "design-system", "design", "model"}
# ...and those of them whose files are put together where both sides changed one (_merged).
_PUT_TOGETHER = {"dashboard", "motion", "design-system", "design"}


def _deck_entry(aid: str, rel: str, n: int):
    """What deck.json of version n says of the slide a slides/<id>.html file is of (a slide drawn from its layout)."""
    try:
        deck = json.loads(store.read_file(aid, "deck.json", n))
        return next((s for s in deck.get("slides") or [] if isinstance(s, dict) and f"slides/{s.get('id')}.html" == rel), None)
    except (FileNotFoundError, ValueError, AttributeError, TypeError):
        return None


def _merged(aid: str, base: int, theirs: int, files: dict) -> Optional[dict]:
    """A dashboard's, a design's or a design system's files, or a film's records, put together with version ``theirs``, both made on
    ``base``: what each side changed is apart in one or two files. None where both changed the same part."""
    meta = store.get_meta(aid)
    records, kept = meta.get("type") == "motion", {v["n"] for v in meta["versions"]}
    merge_file = merge.merge_system_file if meta.get("type") == "design-system" else merge.merge_file

    def text(rel, n):
        try:
            return store.read_file(aid, rel, n).decode("utf-8")
        except FileNotFoundError:
            if records and n in kept:
                return None  # a film without hand changes of this kind
            raise
    out = {}
    try:
        for rel, mine in files.items():
            if not store.file_differs(aid, rel, base, theirs):
                out[rel] = mine
            elif records:
                out[rel] = merge.merge_record(rel, text(rel, base), mine, text(rel, theirs))
            elif isinstance(mine, str):
                out[rel] = merge_file(rel, text(rel, base), mine, text(rel, theirs))
            else:
                return None  # a file taken away here, changed there
    except (merge.Clash, FileNotFoundError, ValueError):
        return None
    return out


def _saved(aid: str, meta: dict, merged: bool = False) -> dict:
    """The answer to a save that is the newest version now."""
    n = meta["versions"][-1]["n"]
    answer = {"ok": True, "version": n, **({"merged": True} if merged else {})}
    if meta.get("type") == "design-system":
        # What the save had the server write (tokens.css, manifest, api/ cards, README): shown without a reload.
        made = set(meta["versions"][-1].get("derived") or []) | {"README.md"}
        there = store.list_files(aid, n)
        answer["generated"] = {r: store.read_file(aid, r, n).decode("utf-8", "replace") for r in sorted(made) if r in there}
    return answer


def _save_over(aid: str, base: int, files: dict, edit: Optional[str], seq: int = 0) -> dict:
    """A page's save typed on version ``base``, with a newer one published since. Where nobody else touched its files,
    it goes on top of the newest (merged). Else it becomes a version of its own, on the one it was typed on (kept: its
    number), and the newest comes again after it, so that one loads. What this editing session saved itself since
    ``base`` is nobody else's."""
    with store._meta_lock():
        meta = store.get_meta(aid)
        versions = meta["versions"]
        newest = versions[-1]["n"]
        mine = {v["n"] for v in versions if edit and v.get("edit") == edit}

        def changed_by_others(rel):
            return (store.file_differs(aid, rel, base, newest) and store.introduced(aid, rel, newest) not in mine) or (
                _deck_entry(aid, rel, base) != _deck_entry(aid, rel, newest))
        if versions[-1].get("restored") and len(versions) > 1 and _holds(aid, versions[-2]["n"], files):
            return {"ok": False, "conflict": True, "kept": versions[-2]["n"], "version": newest}  # the same save again
        clashing = [rel for rel in files if changed_by_others(rel)]
        others = [v["n"] for v in versions if v["n"] > base and v["n"] not in mine]
        if meta.get("type") in _PUT_TOGETHER and others:
            # this session's own merge is on top by now: what it was put together with is asked, not the newest
            together = _merged(aid, base, others[-1], files)
            clashing = list(files) if together is None else []
            files = together or files
        if not clashing:
            merged = store.publish(aid=aid, base=True, files=files, by="user", edit=edit, seq=seq)
            return _saved(aid, merged, bool(others))
        typed_on = base if any(v["n"] == base for v in versions) else newest
        whole = {rel: {"base64": base64.b64encode(store.read_file(aid, rel, typed_on)).decode("ascii")}
                 for rel in store.list_files(aid, typed_on)}
        whole.update(files)
        # The newest may itself be the restore after this session's last kept one, which goes now: then what that restored.
        source = versions[-1].get("restored")
        source = source if any(v["n"] == source for v in versions) else newest
        kept = store.publish(aid=aid, files={rel: content for rel, content in whole.items() if content is not None}, by="user",
                             edit=edit, seq=seq, kept=list(files))
        return {"ok": False, "conflict": True, "kept": kept["versions"][-1]["n"], "version": history.restore(aid, source)["version"]}


def _count(value) -> int:
    """A page's count: a whole number from 1 on, else 0 (none)."""
    return value if type(value) is int and 0 < value < 2 ** 53 else 0


def _save(aid: str, files: dict, base: Optional[int], edit: Optional[str], late: bool = False, seq: int = 0) -> dict:
    """A page's save of ``files`` (checked), typed on version ``base``. Under the lock from the first look at the versions:
    a save that waited for a publish to end is one over a newer version. ``late``: what a page that is gone had left to
    save, sent again by the host; it may have landed long ago, under versions that came since, and may be older than what
    its own session saved after it. ``seq`` tells: the page's count of what it handed the host, 0 when it says none; in a
    save, the last one whose words are all in it."""
    with store._meta_lock():
        m = _meta(aid)
        vs = m["versions"]
        if late:
            if not base:
                raise ValueError("a late save says which version it was typed on")
            saved = max((v.get("seq", 0) for v in vs if edit and v.get("edit") == edit), default=0)
            if 0 < seq <= saved or any(v["n"] > base and _holds(aid, v["n"], files) for v in vs):
                return _saved(aid, m)
            if base != vs[-1]["n"] and not (seq and saved):
                edit = None  # older than its session's last save, or newer: put beside it as anybody else's
        if base and base != vs[-1]["n"]:
            # The same save sent again (the host resends one whose connection dropped before its answer): if it
            # landed, the latest version is it on its base (or, folded, its session's), and that version is the
            # answer, not a conflict.
            again = (len(vs) > 1 and base == vs[-2]["n"]) or (edit and vs[-1].get("edit") == edit)
            if again and _holds(aid, vs[-1]["n"], files):
                return _saved(aid, m, len(vs) > 1 and base < vs[-2]["n"])
            if m.get("type") in _SAVES_OVER:
                return _save_over(aid, base, files, edit, seq)
            return {"ok": False, "conflict": True, "version": vs[-1]["n"]}
        return _saved(aid, store.publish(aid=aid, base=True, files=files, by="user", edit=edit, seq=seq))


def _op(aid: str, op: str, a: dict) -> dict:
    """Operations an artifact page asks for through the bridge. The page is untrusted: only these."""
    if op == "storage.get":
        return {"value": store.kv_all(aid).get(a.get("key"))}
    if op == "storage.list":
        return {"keys": sorted(store.kv_all(aid))}
    if op == "storage.set":
        store.kv_set(aid, a.get("key"), a.get("value"))
        return {"ok": True}
    if op in ("send", "ask"):
        item = store.inbox_add(aid, a.get("text", ""), a.get("data"), kind=op)
        return {"ok": True, "id": item["id"]}
    if op == "files.add":
        return store.upload_add(aid, str(a.get("name", "")), str(a.get("data", "")))
    if op == "files.list":
        return {"files": store.upload_list(aid)}
    if op == "files.read":
        return store.upload_read(aid, str(a.get("name", "")))
    if op == "files.remove":
        return store.upload_remove(aid, str(a.get("name", "")))
    if op == "save":
        m = _meta(aid)
        pat = _SAVE_PATHS.get(m.get("type", "page"))
        files = a.get("files")
        if not pat or not isinstance(files, dict) or not files:
            raise ValueError("this artifact can't save from its page")
        out = {}
        for rel, val in files.items():
            if not re.match(pat, str(rel)) or not (val is None or isinstance(val, str)):
                raise ValueError(f"can't save {rel!r} here")
            if _MESH_PATH.match(str(rel)) and val is not None:
                from .models import MAX_MESH_BYTES
                mm = _ANY_URI.match(val)
                if not mm or len(mm.group(1)) * 3 // 4 > MAX_MESH_BYTES:
                    raise ValueError(f"{rel}: a mesh file (glb, gltf, stl, obj, ply or 3mf) of at most 12 MB, as a data: URL")
                val = {"base64": mm.group(1)}
            elif _SVG_PATH.search(str(rel)) and val is not None:
                val = _safe_svg(str(rel), val)  # only design-system assets match .svg in _SAVE_PATHS
            elif _IMG_PATH.search(str(rel)) and val is not None:
                im = _IMG_URI.match(val)
                if not im or len(im.group(2)) * 3 // 4 > MAX_UPLOAD_BYTES:
                    raise ValueError(f"{rel}: an image (png, jpeg, gif or webp) of at most 8 MB")
                val = {"base64": im.group(2)}
            elif _FONT_PATH.search(str(rel)) and val is not None:
                fm = _FONT_URI.match(val)
                if not fm or len(fm.group(1)) * 3 // 4 > MAX_UPLOAD_BYTES:
                    raise ValueError(f"{rel}: a font file (woff2, woff, ttf or otf) of at most 8 MB")
                val = {"base64": fm.group(1)}
            out[str(rel)] = val
        files = out
        # edit: the page's editing session; its saves fold into one version (store.publish)
        edit = a.get("edit") if isinstance(a.get("edit"), str) and re.fullmatch(r"[A-Za-z0-9_-]{1,40}", a["edit"]) else None
        return _save(aid, files, _int(a.get("base_version")), edit, a.get("late") is True, _count(a.get("seq")))
    if op == "preview.set":
        # A picture of the version the page shows (a model's view) for the gallery: no version, not an edit.
        v = _int(a.get("version"))
        n = store.preview_set(aid, a.get("data"), v)
        return {"ok": True, "version": n} if n is not None else {"ok": False, "stale": True}
    if op == "ds.get":
        # Any page may build on a design system (that's what one is for): its tokens, stylesheet, fonts.
        v = a.get("version")
        return design_system(str(a.get("id") or "") or None, v if isinstance(v, int) else None)
    if op == "ds.default":
        m = _meta(aid)
        if m.get("type") != "design-system":
            raise ValueError("only a design system can be made the default")
        if "on" in a:  # without `on`: only which one is the default
            store.settings_set("default_design_system", aid if a["on"] else None)
        return {"ok": True, "default": store.settings().get("default_design_system")}
    if op == "ifc.reader":  # {wasm: base64, or null while it is not on this machine}; fetch: the person clicked Download
        if _meta(aid).get("type") != "model":
            raise ValueError("only a 3D model reads IFC files")
        try:
            data = ifc_reader.wasm(fetch=a.get("fetch") is True)
        except ifc_reader.Failed as e:
            return {"wasm": None, "failed": str(e)}
        return {"wasm": base64.b64encode(data).decode("ascii") if data else None}
    if op == "dataset.run":
        params = a.get("params") if isinstance(a.get("params"), dict) else {}
        mode = "cached" if a.get("mode") == "cached" else "live"
        return live.run_dataset(aid, str(a.get("id", "")), params, version=_int(a.get("version")), mode=mode)
    if op == "history.list":
        return {"versions": history.versions(aid)}
    if op == "history.diff":
        return history.diff(aid, _int(a.get("version")) or 0)
    if op == "history.restore":
        if _meta(aid).get("type") in ("doc", "sheet", "board"):  # its files are what it was published as: the edits and suggestions since would go
            raise ValueError("a doc, sheet or board goes back from its own version history")
        return history.restore(aid, _int(a.get("version")) or 0)
    if op == "dataset.call":
        return live.loader_call(aid, str(a.get("id", "")), str(a.get("tool", "")), a.get("args"), version=_int(a.get("version")))
    if op == "dataset.approve":
        # Consent is never the page's: Hermes Desktop asks in its own dialog (the approval route below).
        raise ApiError(403, "allowing live data is Hermes Desktop's: it asks the user in its own dialog")
    if op == "dataset.decline":
        # Declining only ever takes a permission away, so the page may.
        p = live.pending(aid, str(a.get("id", "")), _int(a.get("version")), dialog=False)
        live.set_approval(aid, p["call"], p["tool"], False)
        return {"ok": True, "call": p["call"], "allowed": False}
    if op == "dataset.test":
        params = a.get("params") if isinstance(a.get("params"), dict) else {}
        return live.test_args(aid, str(a.get("id", "")), a.get("args"), params)
    if op == "dataset.history":
        return {"entries": store.history(aid, str(a.get("id", "")))[-50:]}
    if op == "dataset.edit":
        # Saved, not approved: the changed query waits for the user's yes in Hermes Desktop's dialog.
        return live.edit_args(aid, str(a.get("id", "")), a.get("args"), _int(a.get("base_version")))
    if op == "view":
        # The host adds the chat session; the context itself is the page's (data, bounded).
        store.view_set(str(a.get("session", "")), aid if not a.get("closed") else None,
                       a.get("context") if isinstance(a.get("context"), dict) else {})
        return {"ok": True}
    if op == "typing":
        # The parts the user is typing in now (store.typing_set): Hermes' edit of them waits for their save.
        store.typing_set(aid, a.get("keys"))
        return {"ok": True}
    if op == "report":
        kind = str(a.get("kind", ""))
        store.report_set(aid, kind, a.get("data") if isinstance(a.get("data"), dict) else {})
        return {"ok": True}
    if op == "doc.read":
        store.typing_expire()  # (a page's poll: the typing marks' file goes once its last mark expired)
        return docs.read(aid, a.get("tab") or None, since_rev=_int(a.get("since_rev")))
    if op == "doc.history":
        return docs.history(aid, a.get("tab") or None)
    if op == "doc.at":
        return docs.at_rev(aid, a.get("tab") or None, _int(a.get("rev")) or 0)
    if op == "doc.restore":
        try:
            return docs.restore(aid, a.get("tab") or None, _int(a.get("rev")) or 0)
        except docs.DocError as e:
            raise ValueError(e.message)
    if op == "doc.edit":
        # The doc's own editor (the user typing). Hermes edits through its ha_live_edit tool.
        ops = a.get("ops")
        if isinstance(ops, list) and len(ops) == 1 and isinstance(ops[0], dict) and ops[0].get("op") == "batch":
            # The page's whole outbox, in order, when it is going away or hidden (docs.apply_batch). A page op
            # only: docs.apply (what Hermes' tool calls) knows no "batch" op.
            try:
                return docs.apply_batch(aid, ops[0].get("entries"), by="user", tab=a.get("tab") or None)
            except docs.DocError as e:
                return {"ok": False, "refused": e.code, "message": e.message}
        try:
            return docs.apply(aid, a.get("ops") or [], by="user", tab=a.get("tab") or None, base_rev=_int(a.get("base_rev")))
        except docs.DocError as e:
            if e.code == "conflict":
                return {"ok": False, "conflict": True, **e.extra}
            if _page_cid(a):  # the doc page's outbox: a refusal is an answer (it repairs or drops the edit), not a failure to retry
                return {"ok": False, "refused": e.code, "message": e.message}
            raise ValueError(e.message)
    if op in ("doc.suggest", "doc.decide", "doc.upload", "doc.file"):
        try:
            if op == "doc.suggest":
                return docs.suggest(aid, a.get("ops") or [], by="user", tab=a.get("tab") or None)
            if op == "doc.decide":
                return docs.decide(aid, str(a.get("id", "")), str(a.get("verdict", "")))
            if op == "doc.upload":
                return docs.upload(aid, str(a.get("data", "")))
            return docs.file_data(aid, str(a.get("name", "")))
        except docs.DocError as e:
            if op == "doc.suggest" and _page_cid(a):
                return {"ok": False, "refused": e.code, "message": e.message}
            raise ValueError(e.message)
    if op == "doc.ask":
        # "@Hermes …" typed in the doc, or "Edit with Hermes" on a selection: into the chat (the host
        # words the message), and kept in the inbox with where it was asked.
        kind = a.get("kind") or "ask"
        if kind not in ("ask", "edit", "convert"):
            raise ApiError(400, "kind: ask, edit or convert")
        more = {"target": a["target"]} if a.get("target") is not None else {}
        return _ask(aid, "doc", "doc-" + kind, a, texts=("tab", "selection"), ids="blocks", kind=kind, **more)
    if op.startswith("sheet."):
        return _sheet_op(aid, op, a)
    if op.startswith("board."):
        return _board_op(aid, op, a)
    if op == "reply.get":
        return {"reply": store.reply_get(aid, str(a.get("request", "")))}
    raise ApiError(400, f"op {op!r} not allowed here")


def _ask(aid: str, artifact_type: str, item_kind: str, a: dict, texts: tuple = (), ids: str = "", **data) -> dict:
    """A live page's request to Hermes, kept in the inbox: only of its own type, only the fields named here (the host
    shows the person the same ones), refused rather than cut when too long (store.inbox_add)."""
    if _meta(aid).get("type") != artifact_type:
        raise ApiError(400, f"only a {artifact_type} asks this way")
    for name in texts:
        data[name] = a.get(name) or ""
        if not isinstance(data[name], str):
            raise ApiError(400, f"{name}: text")
    if ids:
        data[ids] = a.get(ids) or []
        if not isinstance(data[ids], list) or not all(isinstance(i, str) for i in data[ids]):
            raise ApiError(400, f"{ids}: a list of ids")
    return {"ok": True, "id": store.inbox_add(aid, a.get("text", ""), data, kind=item_kind)["id"]}


def _sheet_op(aid: str, op: str, a: dict) -> dict:
    """The sheet page's own ops (the user editing). Hermes edits through ha_live_edit."""
    sheet = a.get("sheet") or None
    try:
        if op == "sheet.read":
            store.typing_expire()
            return sheets.with_lists(aid, sheets.read(aid, sheet, a.get("range") or None, since_rev=_int(a.get("since_rev"))))
        if op == "sheet.edit":
            try:
                return sheets.apply(aid, a.get("ops") or [], by="user", sheet=sheet, base_rev=_int(a.get("base_rev")))
            except sheets.SheetError as e:
                if e.code == "conflict":
                    return {"ok": False, "conflict": True, **e.extra}
                raise
        if op == "sheet.vals":
            return sheets.set_vals(aid, sheet, _int(a.get("rev")), a.get("vals"))
        if op == "sheet.history":
            return sheets.history(aid, sheet)
        if op == "sheet.at":
            return sheets.with_lists(aid, sheets.at_rev(aid, sheet, _int(a.get("rev")) or 0))
        if op == "sheet.restore":
            return sheets.restore(aid, sheet, _int(a.get("rev")) or 0)
    except sheets.SheetError as e:
        if e.code == "absent":
            raise FileNotFoundError(e.message)
        raise ValueError(e.message)
    if op == "sheet.ask":
        # "Ask Hermes" about a selection: into the chat (the host words the message), kept in the inbox.
        return _ask(aid, "sheet", "sheet-ask", a, texts=("sheet", "tab", "range", "selection"))
    raise ApiError(400, f"op {op!r} not allowed here")


def _board_op(aid: str, op: str, a: dict) -> dict:
    """The board page's own ops (the user editing). Hermes edits through ha_live_edit."""
    try:
        if op == "board.read":
            store.typing_expire()
            return boards.read(aid, since_rev=_int(a.get("since_rev")))
        if op == "board.edit":
            try:
                return boards.apply(aid, a.get("ops") or [], by="user", base_rev=_int(a.get("base_rev")))
            except boards.BoardError as e:
                if e.code == "conflict":
                    return {"ok": False, "error": e.message, **e.extra}
                raise
        if op == "board.history":
            return boards.history(aid)
        if op == "board.at":
            return boards.at_rev(aid, _int(a.get("rev")) or 0)
        if op == "board.restore":
            cid = a.get("cid")
            return boards.restore(aid, _int(a.get("rev")) or 0, cid=cid[:80] if isinstance(cid, str) else None)
    except boards.BoardError as e:
        if e.code == "absent":
            raise FileNotFoundError(e.message)
        raise ValueError(e.message)
    if op == "board.ask":
        # "Ask Hermes" about the selected items: into the chat (the host words the message), kept in the inbox.
        more = _int(a.get("selected"))  # how many are selected, when the page could not name them all
        return _ask(aid, "board", "board-ask", a, ids="ids", **({"selected": more} if more else {}))
    raise ApiError(400, f"op {op!r} not allowed here")


def handle(method: str, path: str, query: dict, body: Any) -> Any:
    """Route one request. ``path`` is relative to /api/plugins/hermes-artifacts/."""
    parts = [p for p in path.strip("/").split("/") if p]
    body = body if isinstance(body, dict) else {}
    try:
        if parts == ["artifacts"] and method == "GET":
            # The gallery polls this while it is open: it also purges the trash, at most once a day.
            store.purge_trash_due()
            store.typing_expire()
            base = store.root()
            arts = [_view(m, base, (n, pv)) for m, n, pv in store.cards()]
            settings = store.settings()
            folders = list(settings.get("folders") or [])
            folders += sorted({a["folder"] for a in arts if a.get("folder")} - set(folders))
            out = {"artifacts": arts, "folders": folders,
                   "default_design_system": settings.get("default_design_system"),
                   "design_system_for": settings.get("design_system_for") or {},
                   "making": store.making_all(),
                   # Host only (a page reaches nothing but /op): the code the server's processes run
                   # against the installed files; the gallery says when a restart or an update is due.
                   "server": running.status(base)}
            # etag: a digest of this whole answer. The gallery sends the one it holds (?etag=...): the same
            # answer comes back as {"unchanged": true, "etag"} alone (no 266 KB of cards at 1000 artifacts).
            etag = hashlib.sha1(json.dumps(out, sort_keys=True, ensure_ascii=False, default=str).encode("utf-8")).hexdigest()[:20]
            if str(query.get("etag") or "") == etag:
                return {"unchanged": True, "etag": etag}
            out["etag"] = etag
            return out
        if parts == ["chat-note"] and method == "POST":
            # What a message Hermes Desktop puts into the chat is about (ids), for the model only (store.chat_note_add).
            # session: the chat it goes into (stored session id), when Desktop knows it.
            store.chat_note_add(str(body.get("text", "")), str(body.get("ref", "")), str(body.get("session") or ""))
            return {"ok": True}
        if parts == ["making"] and method == "GET":
            # What a chat is making now (Hermes read a guide, has not published): after a reload or a chat switch.
            session = str(query.get("session") or "")
            return {"making": store.making_get(session) if session else store.making_all()}
        if parts == ["design-system-for"] and method == "POST":
            # The system one type builds on (the ••• of a Make something new tile): an id, "none", or null
            # for the default for everything.
            kind, dsid = str(body.get("type") or ""), body.get("id")
            if kind not in store.DS_WEARERS and kind != "dashboard":
                raise ApiError(400, "this type takes no design system")
            if dsid not in (None, "none") and _meta(str(dsid)).get("type") != "design-system":
                raise ApiError(400, "not a design system")
            with store._meta_lock():
                per = dict(store.settings().get("design_system_for") or {})
                per.pop(kind, None)
                if dsid:
                    per[kind] = str(dsid)
                store.settings_set("design_system_for", per or None)
            return {"design_system_for": per}
        if parts == ["folders"] and method == "POST":
            # A gallery folder (New › Folder, Move to › create; its chip's Rename and Delete folder).
            name = " ".join(str(body.get("name") or "").split())[:60]
            if not name:
                raise ApiError(400, "a folder needs a name")
            with store._meta_lock():
                have = list(store.settings().get("folders") or [])
                if len(name) > FOLDER_MAX and name not in have and "rename" not in body and not body.get("delete"):
                    raise ApiError(400, f"a folder name is at most {FOLDER_MAX} characters")
                if "rename" in body:
                    # In its place in the list; what is in it moves along (into a folder of that name, if one is there).
                    new = " ".join(str(body.get("rename") or "").split())[:60]
                    if not new:
                        raise ApiError(400, "a folder needs a name")
                    if len(new) > FOLDER_MAX and new != name:
                        raise ApiError(400, f"a folder name is at most {FOLDER_MAX} characters")
                    out: list = []
                    for f in (new if f == name else f for f in have):
                        if f not in out:
                            out.append(f)
                    store.settings_set("folders", out)
                    for m in store.list_all():
                        if m.get("folder") == name:
                            store.update_meta(m["id"], folder=new)
                elif body.get("delete"):
                    store.settings_set("folders", [f for f in have if f != name])
                    for m in store.list_all():
                        if m.get("folder") == name:
                            store.update_meta(m["id"], folder="")
                elif name not in have:
                    store.settings_set("folders", have + [name])
            return {"folders": store.settings().get("folders") or []}
        if parts == ["trash"] and method == "GET":
            # Deleted artifacts, kept store.TRASH_DAYS days (newest deletion first). What is past its time
            # goes first, here and now (purge_trash deletes nothing else), so the list never shows it.
            try:
                store.purge_trash()
            except Exception:
                pass
            store.purge_trash_due()
            return {"trash": store.trash_list(), "days": store.TRASH_DAYS}
        if parts == ["trash", "delete"] and method == "POST":
            # Host only (a page reaches nothing but /op; the agent has no tool for it): delete one trashed
            # copy for good, the user's own act in the gallery. {"name": <trash folder name>}, never an id.
            name = str(body.get("name") or "")
            try:
                store.trash_delete(name)
            except FileNotFoundError as e:
                raise ApiError(404, str(e))
            except ValueError as e:
                raise ApiError(400, str(e))
            return {"deleted": name}
        if parts == ["trash", "restore"] and method == "POST":
            # Bring one back: {"name": <trash folder name>} (the gallery: that very copy) or
            # {"id": <id or trash folder name>} (the newest deletion of that id).
            try:
                if body.get("name"):
                    return {"artifact": _view(store.restore(str(body["name"]), entry=True))}
                return {"artifact": _view(store.restore(str(body.get("id") or "")))}
            except FileNotFoundError as e:
                raise ApiError(404, str(e))
            except (FileExistsError, ValueError) as e:
                raise ApiError(409, str(e))
        if len(parts) == 2 and parts[0] == "shells" and method == "GET":
            got = _SHELLS.get(parts[1])
            if got is None:
                raise ApiError(404, "unknown shell: GET the html without split")
            return {"hash": parts[1], "head": got[0], "tail": got[1]}
        if parts == ["document-frame"] and method == "GET":
            # The page a Desktop frame starts as: it asks the host for its document by DOCUMENT_ID (plugin.js documentUrl).
            return {"html": (render.TYPES_DIR.parent / "assets" / "document.html").read_text("utf-8")}
        if parts == ["vendor", "paper.js"] and method == "GET":
            return {"name": "paper.js", "text": _paper()}
        if len(parts) == 2 and parts[0] == "vendor" and method == "GET":
            p = (_VENDOR / parts[1]).resolve()
            if p.parent != _VENDOR.resolve() or not p.is_file() or p.suffix != ".js":
                raise ApiError(404, "unknown asset")
            return {"name": parts[1], "text": p.read_text("utf-8")}
        if len(parts) >= 2 and parts[0] == "artifacts":
            aid, rest = parts[1], parts[2:]
            if not rest:
                if method == "GET":
                    m = _meta(aid)
                    vdir = store.version_dir(aid)
                    return dict(_view(m), size=sum(e.stat().st_size for _, e in store.walk_files(vdir))
                                + sum(f["size"] for f in store.upload_list(aid)),
                                type_label=m.get("type", "page"))
                if method == "DELETE":
                    _meta(aid)
                    store.delete(aid)
                    return {"ok": True}
            elif rest == ["html"] and method == "GET":
                m = _meta(aid)
                kind = m.get("type", "page")
                try:
                    vdir = store.version_dir(aid, _int(query.get("v")))
                except FileNotFoundError:
                    raise ApiError(404, "unknown version or page")
                shown = int(vdir.name[1:])  # the version answered (the latest when v is left out)
                if str(query.get("export", "")).lower() in ("1", "true", "yes"):
                    # A page's Export: its own document, bundled, standalone: no host bridge (bundle.standalone), no line map. A
                    # typed artifact exports from its own page (its Export menu), not from here.
                    if kind != "page":
                        raise ApiError(400, "a typed artifact exports from its own page")
                    try:
                        html = render.render(m, vdir, page=query.get("page") or None, lines=False)
                    except FileNotFoundError:
                        raise ApiError(404, "unknown version or page")
                    return {"id": aid, "version": shown, "type": kind, "html": bundle.standalone(html)}
                if str(query.get("split", "")).lower() in ("1", "true", "yes") and kind != "page":
                    shell = _shell(kind)
                    if shell:
                        try:
                            tag = render.content_tag(m, vdir,
                                                     thumb=str(query.get("thumb", "")).lower() in ("1", "true", "yes"),
                                                     lang=str(query.get("lang") or "")[:8])
                        except FileNotFoundError:
                            raise ApiError(404, "unknown version or page")
                        return {"id": aid, "version": shown, "type": kind, "shell": shell, "content": tag}
                try:
                    html = render.render(m, vdir, page=query.get("page") or None,
                                         thumb=str(query.get("thumb", "")).lower() in ("1", "true", "yes"),
                                         lang=str(query.get("lang") or "")[:8])
                except FileNotFoundError:
                    raise ApiError(404, "unknown version or page")
                return {"id": aid, "version": shown, "type": m.get("type", "page"),
                        "html": inject_bridge(html.encode("utf-8")).decode("utf-8")}
            elif rest == ["preview"] and method == "GET":
                # The gallery card's picture (a model's view): one small request per card shown.
                m = _meta(aid)
                n = _int(query.get("v")) or m["versions"][-1]["n"]
                data = store.preview_get(aid, n)
                if not data:
                    raise ApiError(404, "no preview")
                return {"id": aid, "version": n, "data": data}
            elif rest == ["files"] and method == "GET":
                _meta(aid)
                try:
                    names = store.list_files(aid, _int(query.get("v")))
                    if str(query.get("text", "")).lower() in ("1", "true", "yes"):
                        return {"files": _source_texts(aid, names, _int(query.get("v")))}
                    return {"files": names}
                except FileNotFoundError:
                    raise ApiError(404, "unknown version")
            elif rest == ["duplicate"] and method == "POST":
                m = _meta(aid)
                word = str(body.get("word") or "").strip()
                word = word if 0 < len(word) <= 30 and not re.search(r"[()\s]", word) else "copy"
                title = copy_title(m["title"], word, [x["title"] for x in store.list_all()])
                return _view(store.duplicate(aid, title))
            elif rest == ["meta"] and method == "POST":
                for field in ("title", "description"):
                    if len(str(body.get(field) or "")) > META_TEXT_MAX:
                        raise ApiError(400, f"a {field} is at most {META_TEXT_MAX} characters")
                before = _meta(aid)
                m = store.update_meta(aid, title=body.get("title"), description=body.get("description"), pinned=body.get("pinned"),
                                      session=body.get("session"), folder=body.get("folder"),
                                      opened=body.get("opened"))
                if before.get("type") == "design-system" and m["title"] != before["title"]:
                    # A design system's name is its index's title: renamed there, as a version (its
                    # tokens.css, manifest and README follow; the README's "# <old name>" too).
                    m = store.publish(aid=aid, base=True, files=_retitled_readme(aid, before["title"], m["title"]), title=m["title"], by="user")
                return _view(m)
            elif rest == ["approval"] and method == "POST":
                # Host only (a page reaches nothing but /op): the live query Hermes Desktop shows in its own
                # approval dialog, then the user's answer. {id, version, args?} shows it; with `allowed` and
                # the `call` shown it decides, refused when the query changed in between.
                _meta(aid)
                dsid, v, args = str(body.get("id", "")), _int(body.get("version")), body.get("args")
                if "allowed" not in body:
                    return live.pending(aid, dsid, v, args)
                return live.decide(aid, dsid, body.get("call"), body.get("allowed") is True, v, args)
            elif rest == ["allowlist"] and method == "GET":
                # Host only (a page reaches nothing but /op): the servers this dashboard needs that the MCP
                # allowlist lacks and the command that adds them, for Hermes Desktop's own dialog to show.
                _meta(aid)
                return live.allow_help(aid)
            elif rest == ["grants"] and method in ("GET", "POST"):
                # Host only (a page reaches nothing but /op): the user's yes to the page's model calls
                # (hermes.sample), given in Hermes Desktop's own dialog and taken back from its title menu.
                _meta(aid)
                if method == "POST":
                    store.sample_grant(aid, body.get("sample") is True)
                return {"sample": store.sample_granted(aid)}
            elif rest == ["chat"] and method == "GET":
                # Host only (a page reaches nothing but /op): is the artifact's chat still there?
                return chat_status(_meta(aid).get("session"))
            elif rest in (["ask"], ["ask", "undo"]) and method == "POST":
                # Host only: a request to Hermes about the artifact begins (its mark), or what it changed is taken back.
                _meta(aid)
                if rest == ["ask"]:
                    return asks.mark(aid)
                if _int(body.get("version")) is None:
                    raise ApiError(400, "version: the one the request's mark names")
                try:
                    return asks.undo(aid, {**body, "version": _int(body.get("version"))})
                except store.Refusal as e:
                    raise ApiError(409, str(e))
            elif rest in (["diag"], ["shown"]) and method == "POST":
                # Host only (a page reaches nothing but /op, and no op is named diag or shown): what the host
                # saw of a page it shows, for ha_check. The host attaches the version IT holds for that frame
                # (never the page's own claim) and the viewer. Everything else is page-authored text: bounded
                # here, kept as data (diagnostics.py).
                #   POST artifacts/<id>/diag  {"version": 7, "viewer": "desktop"|"browser",
                #       "entries": [{"k": "error"|"resource"|"rejection"|"console"|"csp", "m": "<message>",
                #                    "at": "<file>:<line>[:<col>]", "n": 1, "stack": "<frames>"|[<frame>, ...],
                #                    "tag": "<img>", "url": "<failed url>"}], "dropped": 0}
                #     at most 20 entries (more: counted as dropped), m 300, at 200, stack 500 (3 frames), tag 20,
                #     url 500 characters (longer: cut), other keys dropped, an unknown k stored as "other";
                #     the whole body at most 64 KB (else 413).
                #   POST artifacts/<id>/shown {"version": 7, "viewer": "desktop"|"browser",
                #       "outcome": "ready"|"threw"|"timeout"|"stalled"}   (body at most 4 KB)
                #     optional booleans: "recovered": true only on the post a frame reported stalled makes when it
                #     answers again, with the outcome it had before (ready|threw): replaces stalled, no new open;
                #     "blank": true only with outcome threw, when the page showed nothing and the previous
                #     version stayed on screen. Anything else, or a non-boolean: 400.
                #   -> 200 {"ok": true, "stored": true}; {"ok": true, "stored": false, "off": true} when the
                #      page_diagnostics setting is off (nothing kept: stop sending); 400 a bad field (version
                #      not one of the artifact's, viewer, outcome, entries not a list); 404 no such artifact.
                m = _meta(aid)
                if not diagnostics.enabled():
                    return {"ok": True, "stored": False, "off": True}
                op = (diagnostics.parse_diag if rest == ["diag"] else diagnostics.parse_shown)(m, body)
                return {"ok": True, "stored": diagnostics.record(aid, op, m)}
            elif rest == ["comments"] and method == "GET":
                _meta(aid)
                return {"comments": store.comments_list(aid)}
            elif rest == ["comments"] and method == "POST":
                _meta(aid)
                return store.comment_add(aid, str(body.get("text", "")), author="user", anchor=body.get("anchor"),
                                         parent=body.get("parent"), version=_int(body.get("version")))
            elif len(rest) == 3 and rest[0] == "comments" and rest[2] == "resolve" and method == "POST":
                _meta(aid)
                return store.comment_resolve(aid, rest[1], bool(body.get("resolved", True)))
            elif len(rest) == 3 and rest[0] == "comments" and rest[2] == "edit" and method == "POST":
                _meta(aid)
                return store.comment_edit(aid, rest[1], str(body.get("text", "")))
            elif len(rest) == 2 and rest[0] == "comments" and method == "DELETE":
                _meta(aid)
                return {"ok": True, "deleted": store.comment_delete(aid, rest[1])}
            elif len(rest) == 3 and rest[0] == "comments" and rest[2] == "react" and method == "POST":
                _meta(aid)
                try:
                    return store.comment_react(aid, rest[1], str(body.get("emoji", "")))
                except ValueError as e:
                    raise ApiError(400, str(e))
            elif rest == ["op"] and method == "POST":
                return _op(aid, str(body.get("op", "")), body.get("args") if isinstance(body.get("args"), dict) else {})
    except ApiError:
        raise
    except OverflowError as e:  # a host report over its size (diagnostics)
        raise ApiError(413, str(e))
    except docs.DocError as e:
        raise ApiError(404 if e.code == "absent" else 400, e.message)
    except live.LiveError as e:
        raise ApiError(404 if e.status == "missing" else 400, e.message)
    except FileNotFoundError as e:
        raise ApiError(404, f"not found: {e}")
    except TimeoutError as e:  # another process held store._meta_lock too long: nothing was changed
        raise ApiError(503, str(e))
    except PermissionError as e:
        # A plugin file another program (a virus scanner, a backup, another writer here) held open past
        # store.read_text's and write_atomic's retries: nothing was changed; the same request a moment
        # later works. A sentence, not a 500.
        name = os.path.basename(str(e.filename)) if getattr(e, "filename", None) else "a plugin file"
        raise ApiError(503, f"{name} is in use by another program for a moment; nothing was changed. Try again.")
    except (ValueError, TypeError) as e:
        raise ApiError(400, str(e))
    raise ApiError(404, "Not Found")
