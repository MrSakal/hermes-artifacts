"""Live boards: a whiteboard of items (blocks, notes, text, sections, arrows, pen lines, tables, images,
drawings, small embeds) that the user rearranges by hand and Hermes edits in place.

Built the way sheets.py is: the board starts from the latest published ``board.json``; every edit batch
bumps ``rev`` and is logged, so a reader can ask what changed since the rev it last saw, and an edit
made against an older rev of items someone else changed meanwhile is refused.

Items are kept back to front (list order = z-order). An item that comes without coordinates is sized
and placed here (see ``_place``): text is measured by a fixed rule the page shares, arrows between
unplaced items make a layered flow, a section is sized around what is put ``in`` it, and the rest goes
in a row under what is already there.

A board has pages (``pages``: [{id, name}] in order). All items stay in one list; one that is not on the first
page a board was made with (``FIRST_PAGE``) names its own in ``page``. The limits hold for the whole board,
because every save, snapshot and read of the page handles it whole.

State lives in ``<artifact>/board/``, outside the artifact's versions: ``state.json`` is the board as last
written whole, ``state.log`` the edits since (one JSON line each, so an edit writes what it changed, not the
board), ``history/`` the snapshots, a file each.
"""

from __future__ import annotations

import contextlib
import json
import os
import math
import re
import threading
import time
from functools import lru_cache
from pathlib import Path
from typing import Optional

from . import store

_LOCK = globals().get("_LOCK") or threading.RLock()  # the same one after a reload: an edit under way may hold it
MAX_ITEMS = 800
MAX_ITEM_BYTES = 200_000
MAX_BOARD_BYTES = 2_000_000
MAX_TEXT = 4000
MAX_TITLE = 200
MAX_PAGES = 50
MAX_PAGE_NAME = 80
FIRST_PAGE = "p1"          # the page of an item that names none; its page may be moved or deleted as any other
MAX_POINTS = 4000
MAX_SVG = 60_000
MAX_IMG = 100 * 1024       # a data: image, decoded
MAX_HTML = 16_000
MAX_STATE = 16_000
MAX_ROWS, MAX_COLS = 200, 30
MAX_VIA = 20
MAX_OPS = 500
MAX_LOG = 400
MAX_LOG_IDS = 400          # an edit touching more items is logged as "everything changed"
AGENT_ITEMS = 300          # one read hands Hermes at most this many items...
READ_MAX = 24_000          # ...and about this many characters of them; a whole board past either comes as an outline
ITEM_MAX = 6_000           # a table longer than this is named there, not shown
LEFT_IDS = 100
OUTLINE_SECTIONS = 100
ACTIVE_SECS = 300          # Hermes counts as at work in a board this long after its last change there

TYPES = ("box", "note", "text", "section", "arrow", "pen", "table", "image", "drawing", "embed")
KINDS = ("rect", "rounded", "ellipse", "diamond", "pill", "hexagon", "parallelogram", "database", "queue",
         "document", "cloud", "person")
FILLS = ("yellow", "peach", "pink", "green", "blue", "purple", "gray")
STROKES = ("ink", "terracotta", "blue", "green", "purple")
SIZES = {"small": 14, "body": 16, "large": 28, "title": 48, "huge": 96}
ALIGNS = ("left", "center", "right")
SIDES = ("top", "right", "bottom", "left")
HEADS = ("none", "arrow", "circle")
ROUTES = ("elbow", "straight", "curved")
LAYOUTS = ("row", "column", "grid")
FLOWS = ("right", "down")
ALIGN_TO = ("left", "center", "right", "top", "middle", "bottom", "hspace", "vspace")

# The text measure rule (the page's geo.measure uses the same numbers).
CHAR_W, CHAR_W_BOLD, LINE_H = 0.55, 0.6, 1.4
PAD = 16                   # a box's padding each side
GAP = 24                   # between neighbours in a row, a column, a section
COL_GAP, LABEL_GAP = 64, 144   # between flow columns; where an arrow there carries a label
SEC_PAD, SEC_TITLE = 24, 28    # inside a section's edges; room for its title above the box
HEAD_GAP = 52              # under the title lines
WRAP_AT = 1400             # a row of loose items wraps about here
BAND = 6                   # flow layers in one row before it wraps
ORIGIN = (80, 80)

_ID = re.compile(r"^[A-Za-z0-9_.-]{1,40}$")
_HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
_SRC_FILE = re.compile(r"^[A-Za-z0-9_][A-Za-z0-9._-]{0,99}(/[A-Za-z0-9_][A-Za-z0-9._-]{0,99}){0,7}\.(png|jpe?g|webp|gif)$", re.I)
_SRC_DATA = re.compile(r"^data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$")
_CSS_URL = re.compile(r"url\(\s*['\"]?\s*([^)'\"]*)", re.I)

# What each type takes besides id, type, x, y, locked, group, page.
FIELDS = {
    "box": ("w", "h", "kind", "text", "color", "stroke", "hollow", "size", "align"),
    "note": ("w", "h", "text", "color", "size", "align"),
    "text": ("w", "text", "size", "color", "align"),
    "section": ("w", "h", "text", "color"),
    "arrow": ("from", "to", "fromSide", "toSide", "label", "dash", "heads", "color", "via", "route", "width"),
    "pen": ("points", "color", "width", "highlight"),
    "table": ("rows", "colw"),
    "image": ("w", "h", "src"),
    "drawing": ("w", "h", "svg"),
    "embed": ("w", "h", "html", "title", "state"),
}
REQUIRED = {"arrow": ("from", "to"), "pen": ("points",), "table": ("rows",), "image": ("src",),
            "drawing": ("svg",), "embed": ("html",)}
# Derived by the page, never stored: dropped without a word when sent.
DERIVED = {"text": ("h",), "table": ("w", "h"), "pen": ("w", "h"), "arrow": ("x", "y", "w", "h")}
# What a compact read leaves out.
DEFAULTS = {
    "box": {"kind": "rounded", "color": "green", "stroke": "ink", "hollow": False, "size": "body", "align": "center"},
    "note": {"color": "yellow", "size": "body", "align": "left"},
    "text": {"color": "ink", "size": "body", "align": "left"},
    "section": {"color": "gray"},
    "arrow": {"heads": ["none", "arrow"], "dash": False, "color": "ink", "route": "elbow", "width": 2},
    "pen": {"color": "ink", "width": 3, "highlight": False},
}
_BLOBS = ("svg", "html", "points")
EXAMPLE = ('board.json: {"title": ..., "items": [{"id": "a", "type": "box", "text": "Draft"}, '
           '{"type": "arrow", "from": "a", "to": "b"}]}')


class BoardError(Exception):
    def __init__(self, code: str, message: str, **extra):
        super().__init__(message)
        self.code, self.message, self.extra = code, message, extra


def _bad(message: str, code: str = "invalid", **extra) -> BoardError:
    return BoardError(code, message, **extra)


# ----------------------------------------------------------------------------- pages

def _page_of(it: dict) -> str:
    return it.get("page", FIRST_PAGE)


def _on(items: list, page: str) -> list:
    return [it for it in items if _page_of(it) == page]


def _pages(board: dict) -> list:
    """The pages of a board or a snapshot; one kept before boards had pages is a single page."""
    return board.get("pages") or [{"id": FIRST_PAGE, "name": ""}]


def _page_name(page: dict) -> str:
    return page["name"] or "Page 1"  # only a board's first page goes unnamed


def _free_name(pages: list) -> str:
    names = {_page_name(p) for p in pages}
    n = len(pages) + 1
    while f"Page {n}" in names:
        n += 1
    return f"Page {n}"


def _find_page(pages: list, wanted, where: str) -> str:
    """The id of the page ``wanted`` names, by its id or its name."""
    for p in pages:
        if p["id"] == wanted:
            return p["id"]
    for p in pages:
        if _page_name(p).casefold() == str(wanted).strip().casefold():
            return p["id"]
    there = ", ".join(f"{p['id']} ({_page_name(p)})" for p in pages)
    raise BoardError("absent", f"{where}: no page {wanted!r} on the board. Its pages: {there}")


def _counted(items: list, pages: list) -> list:
    """The pages for Hermes: [{id, name, items (how many)}]."""
    counts = {p["id"]: 0 for p in pages}
    for it in items:
        counts[_page_of(it)] += 1
    return [{"id": p["id"], "name": _page_name(p), "items": counts[p["id"]]} for p in pages]


# ----------------------------------------------------------------------------- measuring

# A link's or an underline's opening mark with no closing one takes what it looked through as it is (group 1 is empty):
# the marks in there have none either, and looking again from each took seconds for a text of brackets.
_inside = lambda m: m[0] if m[1] is None else m[1]  # noqa: E731
_MARKS = ((re.compile(r"\[(?:([^\]\n]*)\]\((?:[^()\s]|\([^()\s]*\))*\)|[^\]\n]*)"), _inside), (re.compile(r"`([^`\n]*)`"), r"\1"),
          (re.compile(r"<u>(?:([^\n]+?)</u>|[^\n]*)"), _inside), (re.compile(r"~~([^~\n]+)~~"), r"\1"),
          (re.compile(r"\*\*([^\n]+?)\*\*"), r"\1"), (re.compile(r"\*([^*\n]+?)\*"), r"\1"))


def _plain(text) -> str:
    """Text without its inline marks (they take no room when drawn); the page's geo.measure does the same."""
    t = str(text or "").replace("\r\n", "\n").replace("\r", "\n")
    for rx, to in _MARKS:
        t = rx.sub(to, t)
    return t


def measure(text, px: float, wrap: Optional[float] = None, bold: bool = False) -> tuple:
    """(width, height, lines) of ``text`` by the measure rule: a character is 0.55 x px wide (bold 0.6),
    a line 1.4 x px tall; ``wrap``: the width lines break at, on spaces (a longer word is cut)."""
    return _measure_plain(_plain(text), px, wrap, bold)


def _measure_plain(plain: str, px: float, wrap: Optional[float], bold: bool = False) -> tuple:
    """measure() of a text that has no marks any more."""
    cw = (CHAR_W_BOLD if bold else CHAR_W) * px
    most = max(1, int(wrap / cw + 1e-9)) if wrap and wrap > 0 else 0
    lines = []
    for para in plain.split("\n"):
        if not most or len(para) <= most:
            lines.append(para)
            continue
        cur = None
        for word in para.split(" "):
            if cur is not None and len(cur) + 1 + len(word) <= most:
                cur += " " + word
                continue
            if cur is not None:
                lines.append(cur)
            while len(word) > most:
                lines.append(word[:most])
                word = word[most:]
            cur = word
        if cur is not None:
            lines.append(cur)
    return round(max((len(ln) for ln in lines), default=0) * cw, 2), round(len(lines) * LINE_H * px, 2), lines


def _px(it: dict) -> int:
    return SIZES[it.get("size", "body")]


def _r2(v: float) -> float:
    return math.floor(v * 100 + 0.5) / 100  # as JavaScript's Math.round(v * 100) / 100


def inset(kind: str, w: float, h: float) -> tuple:
    """(x, y, w, h) where text fits inside a shape of that kind and size: geo.shapeInset, number for number."""
    w, h = max(1.0, float(w)), max(1.0, float(h))
    px0, py0 = min(PAD, w / 4), min(PAD, h / 4)
    sx, sy = min(12, w / 4), min(12, h / 4)

    def clamp(x, y, bw, bh):
        x, y = max(0.0, min(x, w / 2 - 0.5)), max(0.0, min(y, h / 2 - 0.5))
        return (_r2(x), _r2(y), _r2(max(1.0, min(bw, w - 2 * x))), _r2(max(1.0, min(bh, h - y))))

    def db_ry():
        return max(min(4, h / 4), min(h * 0.18, w * 0.2, 16))

    if kind == "ellipse":
        return clamp(w * 0.1464 + 1, h * 0.1464 + 1, w * 0.7071 - 2, h * 0.7071 - 2)
    if kind == "diamond":
        return clamp(w / 4 + 1, h / 4 + 1, w / 2 - 2, h / 2 - 2)
    if kind == "pill":
        a = min(w, h) / 2
        x = max(sx, a * 0.5) if w >= h else max(sx, a * 0.134 + 1)
        y = max(min(sy, h / 5), a * 0.134 + 1) if w >= h else max(sy, a * 0.5)
        return clamp(x, y, w - 2 * x, h - 2 * y)
    if kind == "hexagon":
        x, y = min(w * 0.25, h * 0.5) * 0.8 + 2, h * 0.125
        return clamp(x, y, w - 2 * x, h - 2 * y)
    if kind == "parallelogram":
        x = min(w * 0.2, h * 0.5) + 4
        return clamp(x, sy, w - 2 * x, h - 2 * sy)
    if kind == "database":
        a = db_ry()
        return clamp(sx, 2 * a + 3, w - 2 * sx, h - 3 * a - 4)
    if kind == "queue":
        a = max(min(4, w / 4), min(w * 0.18, h * 0.2, 16))
        return (_r2(2 * a + 4), _r2(sy), _r2(max(1.0, w - 3 * a - 6)), _r2(max(1.0, h - 2 * sy)))
    if kind == "document":
        a = max(min(3, h / 6), min(h * 0.12, 12))
        return (_r2(px0), _r2(py0), _r2(w - 2 * px0), _r2(max(1.0, h - py0 - 2 * a - 4)))
    if kind == "cloud":
        return (_r2(w * 0.2), _r2(h * 0.27), _r2(w * 0.6), _r2(h * 0.5))
    if kind == "person":
        rh = min(w * 0.22, h * 0.2)
        yb = 2 * rh + max(min(2, h * 0.02), rh * 0.25)
        rr = max(0.0, min(w / 2, h - yb))
        b = rr * 0.293 + 1
        return (_r2(b), _r2(yb + b), _r2(max(1.0, w - 2 * b)), _r2(max(1.0, h - yb - b - min(4, h * 0.03))))
    return (_r2(px0), _r2(py0), _r2(w - 2 * px0), _r2(h - 2 * py0))


def _fit_box(it: dict, grow_only: bool = False) -> None:
    """Size a box or note to its text: default width 180 (more for big type), 30 % wider for the kinds
    whose outline eats into the text, min 120x60; then wide enough that its longest word fits the
    shape's text area (geo.shapeInset) and tall enough that every line does."""
    px, text = _px(it), _plain(it.get("text", ""))
    kind = it.get("kind", "rounded") if it["type"] == "box" else "rect"
    k = 1.3 if kind not in ("rect", "rounded", "pill") else 1.0
    word = max((len(w) for w in re.split(r"\s+", text)), default=0) * CHAR_W * px
    lo = math.ceil(60 * k)

    def height(w):
        h = lo
        for _ in range(400):
            ins = inset(kind, w, h)
            tw, th, _l = _measure_plain(text, px, ins[2])
            if (ins[3] >= th and ins[2] >= tw) or h > 20_000:
                break
            h += max(2, math.ceil(th - ins[3]))
        return h

    if "w" not in it:
        w = max(120, math.ceil(min(720.0, 180.0 * max(1.0, px / 16)) * k))
        for _ in range(60):  # the longest word on one line (the inset's width depends on the height a little)
            if inset(kind, w, max(lo, w * 0.6))[2] >= word or w >= 4000:
                break
            w += max(4, math.ceil(word - inset(kind, w, max(lo, w * 0.6))[2]))
        # A shape whose text area is a small middle (diamond, ellipse, cloud, ...) grows both ways with
        # long text instead of turning into a tall sliver.
        for _ in range(12):
            if kind in ("rect", "rounded") or height(w) <= w * 0.75 or w >= 720:
                break
            w = math.ceil(w * 1.15)
        it["w"] = w
    h = height(it["w"])
    if "h" not in it or (grow_only and it["h"] < h):
        it["h"] = h


def table_layout(it: dict) -> tuple:
    """(column widths, row heights) of a table: cells at body size, the header bold, min column 80,
    10 x 8 padding."""
    return _table_layout(tuple(map(tuple, it["rows"])), tuple(it.get("colw") or ()))


@lru_cache(maxsize=64)  # one read or edit asks where a table reaches once per section, or per item that moves
def _table_layout(rows: tuple, given: tuple) -> tuple:
    n = len(rows[0])
    colw = list(given)
    if len(colw) != n:
        colw = [min(360, max(80, math.ceil(max(measure(r[c], 16, None, i == 0)[0] for i, r in enumerate(rows)) + 20))) for c in range(n)]
    wrap = [max(8, w - 20) for w in colw]
    rowh = [math.ceil(max(measure(r[c], 16, wrap[c], i == 0)[1] for c in range(n)) + 16) for i, r in enumerate(rows)]
    return colw, rowh


def _viewbox(svg: str) -> Optional[tuple]:
    m = re.search(r"viewBox\s*=\s*[\"']\s*([-\d.eE]+)[\s,]+([-\d.eE]+)[\s,]+([-\d.eE]+)[\s,]+([-\d.eE]+)", svg)
    try:
        return (float(m.group(3)), float(m.group(4))) if m else None
    except ValueError:
        return None


def _size(it: dict) -> None:
    """Give an item the width and height it came without."""
    t = it["type"]
    if t in ("box", "note"):
        _fit_box(it)
    elif t == "section":
        it.setdefault("w", 480)
        it.setdefault("h", 320)
    elif t in ("image", "drawing"):
        vb = _viewbox(it["svg"]) if t == "drawing" else None
        ratio = vb[1] / vb[0] if vb and vb[0] > 0 and vb[1] > 0 else 0.75
        if "w" not in it:
            it["w"] = round(it["h"] / ratio) if "h" in it else 240
        it.setdefault("h", max(8, round(it["w"] * ratio)))
    elif t == "embed":
        it.setdefault("w", 320)
        it.setdefault("h", 240)


def rect(it: dict) -> Optional[tuple]:
    """(x, y, w, h) of a placed item; None for an arrow (it follows what it joins)."""
    t = it["type"]
    if t == "arrow" or "x" not in it:
        return None
    if t == "pen":  # its points are relative to (x, y) and may reach left of or above it
        p = it["points"]
        return (it["x"] + min(p[0::2]), it["y"] + min(p[1::2]), *_wh(it))
    return (it["x"], it["y"], *_wh(it))


def _wh(it: dict) -> tuple:
    t = it["type"]
    if t == "text":
        w, h, _ = measure(it.get("text", ""), _px(it), it.get("w"))
        return (it.get("w") or max(8, math.ceil(w)), max(8, math.ceil(h)))
    if t == "table":
        colw, rowh = table_layout(it)
        return (sum(colw), sum(rowh))
    if t == "pen":
        p = it["points"]
        return (max(1, max(p[0::2]) - min(p[0::2])), max(1, max(p[1::2]) - min(p[1::2])))
    return (it.get("w", 0), it.get("h", 0))


def _centre_in(r: tuple, box: tuple) -> bool:
    cx, cy = r[0] + r[2] / 2, r[1] + r[3] / 2
    return box[0] <= cx <= box[0] + box[2] and box[1] <= cy <= box[1] + box[3]


def members(section: dict, items: list) -> list:
    """The items of its page whose centre lies inside the section (not the sections that hold it)."""
    box, page = rect(section), _page_of(section)
    out = []
    for it in items:
        if _page_of(it) != page:
            continue
        r = rect(it)
        if r is None or it is section or it["id"] == section["id"]:
            continue
        if it["type"] == "section" and r[2] * r[3] >= box[2] * box[3]:
            continue
        if _centre_in(r, box):
            out.append(it)
    return out


# ----------------------------------------------------------------------------- validation

def _num(v, where: str, lo: float = -1_000_000, hi: float = 1_000_000):
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) or not lo <= v <= hi:
        raise _bad(f"{where}: a number from {lo:g} to {hi:g}")
    r = round(float(v), 2)
    return int(r) if r == int(r) else r


def _text(v, where: str, limit: int = MAX_TEXT) -> str:
    if not isinstance(v, str):
        raise _bad(f"{where}: text")
    if len(v) > limit:
        raise _bad(f"{where}: at most {limit} characters", "too_large")
    return v.replace("\r\n", "\n").replace("\r", "\n")


def _one_of(v, options: tuple, where: str) -> str:
    if v not in options:
        raise _bad(f"{where}: one of {', '.join(options)}")
    return v


def _color(v, palette: tuple, where: str) -> str:
    if isinstance(v, str) and (v in palette or _HEX.match(v)):
        return v
    raise _bad(f"{where}: one of {', '.join(palette)}, or #rrggbb")


def _flag(v, where: str) -> bool:
    if not isinstance(v, bool):
        raise _bad(f"{where}: true or false")
    return v


def _point(v, where: str) -> list:
    if not isinstance(v, (list, tuple)) or len(v) != 2:
        raise _bad(f"{where}: a point [x, y]")
    return [_num(v[0], where), _num(v[1], where)]


def _end(v, where: str):
    if isinstance(v, str):
        if not _ID.match(v):
            raise _bad(f"{where}: an item id or a point [x, y]")
        return v
    return _point(v, where)


def safe_drawing(svg, where: str) -> str:
    """A drawing's SVG, static and self-contained (store.safe_svg, and no outside url() or @import)."""
    if not isinstance(svg, str):
        raise _bad(f"{where}: one whole <svg viewBox=…>")
    if len(svg.encode("utf-8")) > MAX_SVG:
        raise _bad(f"{where}: an SVG of at most {MAX_SVG // 1000} KB", "too_large")
    if svg.lstrip().startswith("data:"):
        raise _bad(f"{where}: the SVG's text, not a data: URI")
    try:
        text = store.safe_svg(where, svg)
    except ValueError as e:
        raise _bad(str(e))
    low = text.lower()
    if "@import" in low:
        raise _bad(f"{where}: an SVG may not @import")
    for m in _CSS_URL.finditer(text):
        ref = m.group(1).strip().lower()
        if not (ref.startswith("#") or ref.startswith("data:image/")):
            raise _bad(f"{where}: an SVG may point only at its own #fragments or data:image/ URIs")
    if _viewbox(text) is None:
        raise _bad(f"{where}: the <svg> needs a viewBox")
    return text


def _rows(v, where: str) -> list:
    if not isinstance(v, list) or not v or not all(isinstance(r, list) for r in v):
        raise _bad(f'{where}: rows like [["Plan", "Price"], ["Pro", "$20"]] (row 1 is the header)')
    n = max(len(r) for r in v)
    if not n:
        raise _bad(f"{where}: a table needs a column")
    if len(v) > MAX_ROWS or n > MAX_COLS:
        raise _bad(f"{where}: at most {MAX_ROWS} rows x {MAX_COLS} columns", "too_large")
    out = []
    for i, r in enumerate(v):
        row = []
        for j in range(n):
            c = r[j] if j < len(r) else ""
            if c is None:
                c = ""
            elif isinstance(c, bool) or not isinstance(c, (str, int, float)):
                raise _bad(f"{where}[{i}][{j}]: text")
            row.append(_text(str(c), f"{where}[{i}][{j}]"))
        out.append(row)
    return out


def _field(t: str, k: str, v, where: str):
    w = f"{where}.{k}"
    if k in ("w", "h"):
        return _num(v, w, 8, 20_000)
    if k in ("text", "label"):
        return _text(v, w)
    if k == "title":
        return _text(v, w, MAX_TITLE)
    if k == "kind":
        return _one_of(v, KINDS, w)
    if k == "color":
        return _color(v, FILLS if t in ("box", "note", "section") else STROKES, w)
    if k == "stroke":
        return _color(v, (*STROKES, "none"), w)
    if k == "route":
        return _one_of(v, ROUTES, w)
    if k in ("hollow", "dash", "highlight"):
        return _flag(v, w)
    if k == "size":
        return _one_of(v, tuple(SIZES), w)
    if k == "align":
        return _one_of(v, ALIGNS, w)
    if k in ("from", "to"):
        return _end(v, w)
    if k in ("fromSide", "toSide"):
        return _one_of(v, SIDES, w)
    if k == "heads":
        if not isinstance(v, list) or len(v) != 2:
            raise _bad(f"{w}: [start, end], each one of {', '.join(HEADS)}")
        return [_one_of(x, HEADS, w) for x in v]
    if k == "via":
        if not isinstance(v, list) or len(v) > MAX_VIA:
            raise _bad(f"{w}: at most {MAX_VIA} points [[x, y], …]")
        return [_point(p, w) for p in v]
    if k == "points":
        if not isinstance(v, list) or len(v) < 2 or len(v) % 2 or len(v) > MAX_POINTS:
            raise _bad(f"{w}: [x0, y0, x1, y1, …], at most {MAX_POINTS} numbers")
        return [_num(p, w) for p in v]
    if k == "width":
        return _num(v, w, 1, 12 if t == "arrow" else 40)
    if k == "rows":
        return _rows(v, w)
    if k == "colw":
        if not isinstance(v, list) or len(v) > MAX_COLS:
            raise _bad(f"{w}: one width per column")
        return [_num(x, w, 40, 2000) for x in v]
    if k == "src":
        if isinstance(v, str) and _SRC_FILE.match(v):
            return v
        m = _SRC_DATA.match(v) if isinstance(v, str) else None
        if not m or len(m.group(2)) * 3 // 4 > MAX_IMG:
            raise _bad(f"{w}: an image file in the artifact (images/x.png) or a data:image/png|jpeg|webp URI of at most 100 KB")
        return v
    if k == "svg":
        return safe_drawing(v, w)
    if k == "html":
        return _text(v, w, MAX_HTML)
    if k == "state":
        if not isinstance(v, dict):
            raise _bad(f"{w}: an object")
        if len(json.dumps(v, ensure_ascii=False)) > MAX_STATE:
            raise _bad(f"{w}: at most {MAX_STATE} characters of JSON", "too_large")
        return v
    raise _bad(f"{where}: unknown field {k!r}")


def clean_item(raw, where: str, hints_ok: bool = True) -> tuple:
    """(the item as stored, its input-only hints {in, near, layout}); BoardError with what is wrong."""
    if not isinstance(raw, dict):
        raise _bad(f"{where}: an item is an object like {{\"type\": \"box\", \"text\": \"…\"}}")
    t = raw.get("type")
    if t not in TYPES:
        raise _bad(f"{where}.type: one of {', '.join(TYPES)}")
    out, hints = {}, {}
    if raw.get("id") is not None:
        if not isinstance(raw["id"], str) or not _ID.match(raw["id"]):
            raise _bad(f"{where}.id: 1-40 of A-Z a-z 0-9 _ . -")
        out["id"] = raw["id"]
    out["type"] = t
    for k in REQUIRED.get(t, ()):
        if raw.get(k) is None:
            raise _bad(f"{where}: a {t} needs {k}")
    for k, v in raw.items():
        if k in ("id", "type") or v is None or k in DERIVED.get(t, ()):
            continue
        if k in ("x", "y"):
            out[k] = _num(v, f"{where}.{k}")
        elif k == "locked":
            if _flag(v, f"{where}.locked"):
                out[k] = True
        elif k == "group":
            if not isinstance(v, str) or not _ID.match(v):
                raise _bad(f"{where}.group: a group id")
            out[k] = v
        elif k == "page":
            if not isinstance(v, str) or not _ID.match(v):
                raise _bad(f"{where}.page: a page id")
            out[k] = v
        elif k in ("in", "near") and hints_ok and t != "arrow":
            if not isinstance(v, str) or not _ID.match(v):
                raise _bad(f"{where}.{k}: an item id")
            hints[k] = v
        elif k == "layout" and hints_ok and t == "section":
            hints[k] = _one_of(v, LAYOUTS, f"{where}.layout")
        elif k in FIELDS[t]:
            out[k] = _field(t, k, v, where)
        else:
            raise _bad(f"{where}: a {t} has no {k!r} (it takes {', '.join(FIELDS[t])})")
    if t != "arrow" and ("x" in out) != ("y" in out):
        raise _bad(f"{where}: x and y go together (leave both out and the item is placed for you)")
    if t == "table" and "colw" in out and len(out["colw"]) != len(out["rows"][0]):
        raise _bad(f"{where}.colw: one width per column ({len(out['rows'][0])})")
    if t == "arrow" and out["from"] == out["to"] and isinstance(out["from"], str):
        raise _bad(f"{where}: an arrow joins two different items")
    if len(json.dumps(out, ensure_ascii=False)) > MAX_ITEM_BYTES:
        raise _bad(f"{where}: an item is at most {MAX_ITEM_BYTES // 1000} KB", "too_large")
    return out, hints


def _check_refs(items: list) -> None:
    by = {it["id"]: it for it in items}
    for it in items:
        if it["type"] != "arrow":
            continue
        for k in ("from", "to"):
            v = it[k]
            if isinstance(v, str) and (v not in by or by[v]["type"] == "arrow"):
                raise _bad(f"arrow {it['id']}: {k} names no item {v!r} (an item's id, not an arrow, or a point [x, y])")
            if isinstance(v, str) and _page_of(by[v]) != _page_of(it):
                raise _bad(f"arrow {it['id']}: {v!r} is on another page (an arrow joins items of one page)")


def _check_limits(items: list) -> None:
    _check_size(len(items), len(json.dumps(items, ensure_ascii=False, separators=(",", ":"))))


def _check_size(count: int, size: int) -> None:
    if count > MAX_ITEMS:
        raise _bad(f"a board holds at most {MAX_ITEMS} items", "too_large")
    if size > MAX_BOARD_BYTES:
        raise _bad(f"a board is at most {MAX_BOARD_BYTES // 1_000_000} MB", "too_large")


# ----------------------------------------------------------------------------- placement

def _hit(r: tuple, occ: list, skip: tuple = (), m: float = 8) -> Optional[tuple]:
    """The first occupied rect ``r`` comes closer to than ``m``."""
    for o in occ:
        if o[4] in skip:
            continue
        if r[0] < o[0] + o[2] + m and o[0] < r[0] + r[2] + m and r[1] < o[1] + o[3] + m and o[1] < r[1] + r[3] + m:
            return o
    return None


def _occ(it: dict) -> Optional[tuple]:
    """An item's footprint (a section's includes its title above), tagged with its id."""
    r = rect(it)
    if r is None:
        return None
    if it["type"] == "section":
        return (r[0], r[1] - SEC_TITLE, r[2], r[3] + SEC_TITLE, it["id"])
    return (*r, it["id"])


def _flow(units: list, edges: list, direction: str, band: int = BAND, back_out: Optional[set] = None) -> tuple:
    """A layered layout of ``units`` ([{key, w, h}]) joined by ``edges`` ([(from key, to key, labelled)]):
    longest-path layers, barycentre order within a layer, columns 64 apart (144 where an arrow there has
    a label), 24 between rows; after ``band`` layers it wraps to a new row starting at the left again.
    -> ({key: (x, y)}, width, height). ``direction`` "down" swaps the axes. ``back_out`` gets each edge
    as (from, to, direction, closes a loop)."""
    keys = [u["key"] for u in units]
    size = {u["key"]: ((u["w"], u["h"]) if direction == "right" else (u["h"], u["w"])) for u in units}
    out_e = {k: [] for k in keys}
    for a, b, _lab in edges:
        if b not in out_e[a]:
            out_e[a].append(b)
    # Arrows that close a loop are left out of the layering (found depth first, in the given order).
    # Arrows that close a loop are found depth first from the starts (no arrow in), then the rest in
    # the order the units stood along the flow (``pos``, a tidy) or were given.
    indeg = {k: 0 for k in keys}
    for a, b, _lab in edges:
        indeg[b] += 1
    at_pos = {u["key"]: (u["pos"][0 if direction == "right" else 1] if u.get("pos") else math.inf) for u in units}
    roots = sorted(keys, key=lambda k: (indeg[k] > 0, at_pos[k]))
    state, back = {}, set()
    for root in roots:
        if root in state:
            continue
        stack = [(root, iter(out_e[root]))]
        state[root] = 1
        while stack:
            node, it = stack[-1]
            nxt = next(it, None)
            if nxt is None:
                state[node] = 2
                stack.pop()
            elif state.get(nxt) == 1:
                back.add((node, nxt))
            elif nxt not in state:
                state[nxt] = 1
                stack.append((nxt, iter(out_e[nxt])))
    fwd = [(a, b, lab) for a, b, lab in edges if (a, b) not in back]
    layer = {k: 0 for k in keys}
    for _ in range(len(keys)):
        moved = False
        for a, b, _lab in fwd:
            if layer[b] < layer[a] + 1:
                layer[b] = layer[a] + 1
                moved = True
        if not moved:
            break
    n_layers = max(layer.values()) + 1
    layers = [[k for k in keys if layer[k] == i] for i in range(n_layers)]
    nb = {k: [] for k in keys}
    for a, b, _lab in fwd:
        nb[a].append(b)
        nb[b].append(a)
    for sweep in range(4):
        order = range(1, n_layers) if sweep % 2 == 0 else range(n_layers - 2, -1, -1)
        for i in order:
            ref = layers[i - 1] if sweep % 2 == 0 else layers[i + 1]
            pos = {k: j for j, k in enumerate(ref)}
            cur = {k: j for j, k in enumerate(layers[i])}

            def bary(k):
                ns = [pos[n] for n in nb[k] if n in pos]
                return (sum(ns) / len(ns) if ns else cur[k], cur[k])
            layers[i] = sorted(layers[i], key=bary)
    if back_out is not None:
        back_out.update((a, b, direction, (a, b) in back) for a, b, _lab in edges)
    # A labelled arrow widens the gap it crosses (not one closing a loop: that goes round below).
    labelled = [(min(layer[a], layer[b]), max(layer[a], layer[b])) for a, b, lab in fwd if lab]
    kids = {k: [] for k in keys}
    for a, b, _lab in fwd:
        if layer[b] == layer[a] + 1 and b not in kids[a]:
            kids[a].append(b)
    at, cross0, total_main = {}, 0.0, 0.0
    for b0 in range(0, n_layers, band):
        cols = layers[b0:b0 + band]
        stacks = [sum(size[k][1] for k in col) + GAP * (len(col) - 1) for col in cols]
        tall = max(stacks)
        cr = {}
        for j, col in enumerate(cols):
            c = (tall - stacks[j]) / 2
            for k in col:
                cr[k] = c
                c += size[k][1] + GAP
        # A parent centred on its children (a tree reads down its branches), deepest layer first; the
        # layer then keeps its order, 24 apart.
        for j in range(len(cols) - 2, -1, -1):
            col, moved = cols[j], False
            want = []
            for k in col:
                ch = [n for n in kids[k] if n in cr and layer[n] == b0 + j + 1]
                if ch:
                    moved = True
                    want.append(sum(cr[n] + size[n][1] / 2 for n in ch) / len(ch) - size[k][1] / 2)
                else:
                    want.append(cr[k])
            if not moved:
                continue
            for i in range(1, len(col)):
                want[i] = max(want[i], want[i - 1] + size[col[i - 1]][1] + GAP)
            for k, v in zip(col, want):
                cr[k] = v
        lo = min(cr.values())
        tall = max(cr[k] - lo + size[k][1] for k in cr)
        main = 0.0
        for j, col in enumerate(cols):
            li = b0 + j
            wide = max(size[k][0] for k in col)
            for k in col:
                at[k] = (main + (wide - size[k][0]) / 2, cross0 + cr[k] - lo)
            main += wide
            if j < len(cols) - 1:
                main += LABEL_GAP if any(lo <= li < hi for lo, hi in labelled) else COL_GAP
        total_main = max(total_main, main)
        cross0 += tall
        if b0 + band < n_layers:
            last = b0 + band - 1
            cross0 += LABEL_GAP if any(lo <= last < hi for lo, hi in labelled) else COL_GAP
    if direction == "right":
        return {k: (round(x), round(y)) for k, (x, y) in at.items()}, math.ceil(total_main), math.ceil(cross0)
    return {k: (round(y), round(x)) for k, (x, y) in at.items()}, math.ceil(cross0), math.ceil(total_main)


def _arrange(units: list, edges: list, layout: str, flow: str, auto: bool = False, back_out: Optional[set] = None) -> tuple:
    """Units side by side as a section lays them out -> ({key: (x, y)}, width, height). Members joined
    by arrows flow (a column flows down; ``auto``, a layout the server chose: the board's way); the
    rest sit in a row, a column or a grid, 24 apart."""
    if not units:
        return {}, 0, 0
    keys = {u["key"] for u in units}
    inner = [(a, b, lab) for a, b, lab in edges if a in keys and b in keys and a != b]
    if inner:
        linked = {k for e in inner for k in e[:2]}
        direction = flow if auto else "down" if layout == "column" else "right" if layout == "row" else flow
        at, w, h = _flow([u for u in units if u["key"] in linked], inner, direction, 3 if layout == "grid" else BAND, back_out)
        rest = [u for u in units if u["key"] not in linked]
        if rest:  # the unlinked ones in a row under the flow
            at2, w2, h2 = _arrange(rest, [], "row", flow)
            for k, (x, y) in at2.items():
                at[k] = (x, y + h + GAP)
            w, h = max(w, w2), h + GAP + h2
        return at, w, h
    at = {}
    if layout == "column":
        y, wide = 0, max(u["w"] for u in units)
        for u in units:
            at[u["key"]] = ((wide - u["w"]) / 2, y)  # centred on one line
            y += u["h"] + GAP
        return at, wide, y - GAP
    if layout == "grid":
        n = math.ceil(math.sqrt(len(units)))
        cw, ch = max(u["w"] for u in units), max(u["h"] for u in units)
        for i, u in enumerate(units):
            at[u["key"]] = ((i % n) * (cw + GAP), (i // n) * (ch + GAP))
        rows = math.ceil(len(units) / n)
        return at, min(n, len(units)) * (cw + GAP) - GAP, rows * (ch + GAP) - GAP
    x = 0
    for u in units:
        at[u["key"]] = (x, 0)
        x += u["w"] + GAP
    return at, x - GAP, max(u["h"] for u in units)


def _beside(target: tuple, w: float, h: float, occ: list, gap: float, skip: tuple = (), floor: Optional[tuple] = None,
            ok=None) -> Optional[tuple]:
    """A free spot for a w x h block next to ``target`` (x, y, w, h): right of it, under it, left, above,
    then further out the same way. ``floor``: the least x and y allowed (inside a section); ``ok(rect)``: a
    further test a spot must pass (None when none does)."""
    tx, ty, tw, th = target[:4]
    for k in range(60):
        d = gap + k * (GAP + 16)
        for x, y in ((tx + tw + d, ty), (tx, ty + th + d), (tx - w - d, ty), (tx, ty - h - d),
                     (tx + tw + d, ty + th + d)):
            if floor and (x < floor[0] or y < floor[1]):
                continue
            if not _hit((x, y, w, h), occ, skip) and (ok is None or ok((x, y, w, h))):
                return round(x), round(y)
    return None if ok is not None else (round(tx + tw + gap), round(ty))


def _place(new: list, arrows: list, hints: dict, existing: list, flow: str = "right", near: Optional[str] = None,
           origin: Optional[tuple] = None, was: Optional[dict] = None) -> set:
    """Size and place the items of ``new`` that came without coordinates (in place). ``arrows``: the
    arrows that may join them; ``existing``: what is on the board already and stays where it is.
    -> ids of existing items it had to change (a section grown around a new member)."""
    grown = set()
    by = {it["id"]: it for it in existing}
    by.update({it["id"]: it for it in new})
    tall_ok = {it["id"] for it in new if it["type"] == "note" and "h" not in it and "x" not in it}  # sized and placed here
    for it in new:
        if it["type"] != "arrow" and not (it["type"] == "section" and "x" not in it):
            _size(it)
    todo = [it for it in new if it["type"] != "arrow" and "x" not in it]
    if not todo:
        return grown
    todo_ids = {it["id"] for it in todo}

    def target(name, where, kind=None):
        t = by.get(name)
        if t is None or t["type"] == "arrow" or (kind and t["type"] != kind):
            raise _bad(f"{where}: no {kind or 'item'} {name!r}")
        return t

    inside = {}  # section id -> its unplaced members, in order
    for it in todo:
        sec = hints.get(it["id"], {}).get("in")
        if sec:
            if it["type"] == "section":
                raise _bad(f"{it['id']}: a section goes in another by its coordinates, not by `in`")
            target(sec, f"{it['id']}.in", "section")
            inside.setdefault(sec, []).append(it)
    member_of = {m["id"]: s for s, ms in inside.items() for m in ms}
    if near is not None:
        target(near, "near")

    # The title lines given first stay at the top-left.
    head = []
    if new and new[0]["id"] in todo_ids and new[0]["type"] == "text" and new[0].get("size") == "title" \
            and not hints.get(new[0]["id"]):
        head.append(new[0])
        if len(new) > 1 and new[1]["id"] in todo_ids and new[1]["type"] == "text" and new[1].get("size") == "large" \
                and "\n" not in new[1].get("text", "") and not hints.get(new[1]["id"]):
            head.append(new[1])
    head_ids = {it["id"] for it in head}

    links = []  # (from id, to id, labelled) of the arrows between items
    for a in arrows:
        if isinstance(a["from"], str) and isinstance(a["to"], str) and a["from"] in by and a["to"] in by:
            links.append((a["from"], a["to"], bool(a.get("label"))))

    def unit_of(it):
        w, h = _wh(it)
        return {"key": it["id"], "w": w, "h": h, "parts": [(it, 0, 0)], "pos": (was or {}).get(it["id"])}

    # An unplaced section is one block with the members put in it; a placed one takes them later.
    # With no layout given, a section whose members are joined to things outside it stands across the
    # flow (a column in a flow to the right, a row in one going down), so the arrows leave it cleanly.
    units, late, loops, columns = [], [], set(), []
    for it in todo:
        if it["id"] in head_ids or it["id"] in member_of:
            continue
        if it["type"] != "section":
            units.append(unit_of(it))
            continue
        ms = [unit_of(m) for m in inside.get(it["id"], [])]
        if ms:
            layout = hints.get(it["id"], {}).get("layout")
            mine = {m["key"] for m in ms} | {it["id"]}
            auto = layout is None and any((a in mine) != (b in mine) for a, b, _l in links)
            if layout is None:
                layout = ("column" if flow == "right" else "row") if auto else "row"
            if auto and not any(a in mine and b in mine for a, b, _l in links):
                columns.append((it, ms, layout))
            at, w, h = _arrange(ms, links, layout, flow, auto, loops)
            # room inside the frame for an arrow that loops round below (beside) its members, and its label
            for e in loops:
                if e[3] and e[0] in mine and e[1] in mine:
                    h, w = (h + 40, w) if e[2] == "right" else (h, w + 40)
                    break
            it["w"] = max(it.get("w", 0), w + 2 * SEC_PAD)
            it["h"] = max(it.get("h", 0), h + 2 * SEC_PAD)
            parts = [(it, 0, SEC_TITLE)] + [(m["parts"][0][0], SEC_PAD + at[m["key"]][0], SEC_TITLE + SEC_PAD + at[m["key"]][1]) for m in ms]
        else:
            _size(it)
            parts = [(it, 0, SEC_TITLE)]
        units.append({"key": it["id"], "w": it["w"], "h": it["h"] + SEC_TITLE, "parts": parts, "pos": (was or {}).get(it["id"])})
    for sec, ms in inside.items():
        if sec not in todo_ids:
            late.append((by[sec], ms))
    owner = {p[0]["id"]: u["key"] for u in units for p in u["parts"]}

    # Arrows between blocks make the flow; an arrow to something already placed says where a block belongs.
    edges, anchor = [], {}
    for a, b, lab in links:
        ua, ub = owner.get(a), owner.get(b)
        if ua and ub:
            if ua != ub:
                edges.append((ua, ub, lab))
        elif ua and b not in todo_ids:
            anchor.setdefault(ua, b)
        elif ub and a not in todo_ids:
            anchor.setdefault(ub, a)
    linked = {k for e in edges for k in e[:2]}
    comp = {k: k for k in linked}

    def find(k):
        while comp[k] != k:
            comp[k] = comp[comp[k]]
            k = comp[k]
        return k
    for a, b, _lab in edges:
        comp[find(a)] = find(b)

    occ = [o for o in (_occ(it) for it in list(existing) + [n for n in new if n["id"] not in todo_ids]) if o]
    if origin is None:
        origin = (min(o[0] for o in occ), max(o[1] + o[3] for o in occ) + COL_GAP) if occ else ORIGIN
    ox, y = origin

    def put(u, x, y):
        for it, dx, dy in u["parts"]:
            it["x"], it["y"] = round(x + dx), round(y + dy)
        occ.append((x, y, u["w"], u["h"], u["key"]))
        # Each part too: a spot inside a section (its frame skipped) must still keep clear of its members.
        if len(u["parts"]) > 1:
            occ.extend(o for o in (_occ(it) for it, _dx, _dy in u["parts"]) if o)

    def near_of(u):
        for it, _dx, _dy in u["parts"]:
            n = hints.get(it["id"], {}).get("near")
            if n:
                return target(n, f"{it['id']}.near")
        return None

    def put_near(u, t, gap):
        if "x" not in t:
            raise _bad(f"near {t['id']!r}: it has no place yet (name something already on the board)")
        tr = rect(t)
        # A neighbour of something inside a section goes inside it too (the section grows to hold it).
        homes = [s for s in by.values() if s["type"] == "section" and "x" in s and s is not t and _centre_in(tr, rect(s))]
        if any(p[0]["type"] == "section" for p in u["parts"]):
            homes = []  # a block holding a section of its own goes beside, never into another section
        home = min(homes, key=lambda s: s["w"] * s["h"]) if homes else None
        spot = None
        if home:
            # Inside it, where the section, grown to hold it, still clears everything around it.
            hr = rect(home)
            around = [o for o in occ if o[4] not in {s["id"] for s in homes} and not _centre_in(o, hr)]

            def fits(r):
                gw = max(home["w"], r[0] + r[2] + SEC_PAD - home["x"])
                gh = max(home["h"], r[1] + r[3] + SEC_PAD - home["y"])
                return not _hit((home["x"], home["y"] - SEC_TITLE, gw, gh + SEC_TITLE), around)
            spot = _beside(tr, u["w"], u["h"], occ, gap, tuple(s["id"] for s in homes), (home["x"] + SEC_PAD, home["y"] + SEC_PAD), fits)
        if spot is None:  # no room in it: beside it, outside
            home = None
            spot = _beside(tr, u["w"], u["h"], occ, gap)
        put(u, *spot)
        if home:
            _grow(home, (spot[0], spot[1], u["w"], u["h"]))

    def _grow(sec, r):
        w = max(sec["w"], math.ceil(r[0] + r[2] + SEC_PAD - sec["x"]))
        h = max(sec["h"], math.ceil(r[1] + r[3] + SEC_PAD - sec["y"]))
        if (w, h) != (sec["w"], sec["h"]):
            sec["w"], sec["h"] = w, h
            occ[:] = [o for o in occ if o[4] != sec["id"]] + [_occ(sec)]  # what follows sees its new size
            if sec["id"] not in todo_ids and not any(sec is n for n in new):
                grown.add(sec["id"])

    for i, it in enumerate(head):
        w, h = _wh(it)
        for _ in range(100):  # under what stays where it is (a locked item at the top)
            o = _hit((ox, y, w, h), occ)
            if not o:
                break
            y = o[1] + o[3] + GAP
        it["x"], it["y"] = round(ox), round(y)
        occ.append((ox, y, w, h, it["id"]))
        y += h + (12 if i < len(head) - 1 else HEAD_GAP)

    # Flow blocks, one connected group after another.
    groups = {}
    for u in units:
        if u["key"] in linked:
            groups.setdefault(find(u["key"]), []).append(u)
    for us in groups.values():
        keys = {u["key"] for u in us}
        # A section counts its title room under it too, so its frame lines up with its neighbours' centres.
        fus = [{**u, "h": u["h"] + SEC_TITLE} if u["parts"][0][0]["type"] == "section" else u for u in us]
        at, w, h = _flow(fus, [e for e in edges if e[0] in keys], flow, BAND, loops)
        block = {"key": us[0]["key"], "w": w, "h": h,
                 "parts": [(it, at[u["key"]][0] + dx, at[u["key"]][1] + dy) for u in us for it, dx, dy in u["parts"]]}
        t = next((n for n in (near_of(u) for u in us) if n), None) or (by.get(near) if near else None)
        if t is None:  # joined to something already on the board: beside it
            t = next((by[anchor[u["key"]]] for u in us if u["key"] in anchor and "x" in by[anchor[u["key"]]]), None)
        if t is not None:
            put_near(block, t, COL_GAP)
            continue
        yy = y
        while True:
            o = _hit((ox, yy, w, h), occ)
            if not o:
                break
            yy = o[1] + o[3] + GAP
        put(block, ox, yy)
        y = yy + h + COL_GAP

    # The rest: beside what they name or are joined to, else a row that wraps.
    x, row_h = ox, 0
    for u in units:
        if u["key"] in linked:
            continue
        t = near_of(u) or (by.get(near) if near else None)
        if t is None and u["key"] in anchor:
            t = by[anchor[u["key"]]]
            if "x" in t:
                put_near(u, t, COL_GAP)
                continue
            t = None
        if t is not None:
            put_near(u, t, GAP)
            continue
        for _ in range(200):
            if x > ox and x + u["w"] > ox + WRAP_AT:
                x, y, row_h = ox, y + row_h + GAP, 0
            o = _hit((x, y, u["w"], u["h"]), occ)
            if not o:
                break
            x = o[0] + o[2] + GAP
            if x + u["w"] > ox + WRAP_AT:
                x, y, row_h = ox, max(y + row_h, o[1] + o[3]) + GAP, 0
        put(u, x, y)
        x += u["w"] + GAP
        row_h = max(row_h, u["h"])

    # New members of a section that is already placed: in the free room inside it, growing it if needed.
    for sec, ms in late:
        us = [unit_of(m) for m in ms]
        at, w, h = _arrange(us, links, hints.get(sec["id"], {}).get("layout", "row"), flow, False, loops)
        block = {"key": us[0]["key"], "w": w, "h": h, "parts": [(u["parts"][0][0], *at[u["key"]]) for u in us]}
        sr = rect(sec)
        mine = [o for o in occ if o[4] != sec["id"] and _centre_in(o, sr)]
        spot = None
        yy = sec["y"] + SEC_PAD
        while spot is None and yy + h <= sec["y"] + sec["h"] - SEC_PAD + 0.5:
            xx = sec["x"] + SEC_PAD
            while xx + w <= sec["x"] + sec["w"] - SEC_PAD + 0.5:
                if not _hit((xx, yy, w, h), mine):
                    spot = (xx, yy)
                    break
                xx += GAP
            yy += GAP
        if spot is None:
            # No room inside: under its members or right of them, where the section grown to hold the block
            # still clears everything around it; else beside the section, outside it (never over a neighbour).
            around = [o for o in occ if o[4] != sec["id"] and not _centre_in(o, sr)]

            def fits(r):
                gw = max(sec["w"], r[0] + r[2] + SEC_PAD - sec["x"])
                gh = max(sec["h"], r[1] + r[3] + SEC_PAD - sec["y"])
                return not _hit((sec["x"], sec["y"] - SEC_TITLE, gw, gh + SEC_TITLE), around) and not _hit(r, mine)
            low = max([o[1] + o[3] + GAP for o in mine] + [sec["y"] + SEC_PAD])
            right = max([o[0] + o[2] + GAP for o in mine] + [sec["x"] + SEC_PAD])
            for cand in ((sec["x"] + SEC_PAD, low), (right, sec["y"] + SEC_PAD), (right, low)):
                if fits((*cand, w, h)):
                    spot = cand
                    break
        if spot is None:
            spot = _beside((sec["x"], sec["y"] - SEC_TITLE, sec["w"], sec["h"] + SEC_TITLE), w, h, occ, GAP)
            put(block, *spot)
            continue
        put(block, *spot)
        _grow(sec, (*spot, w, h))

    # A column (or row) a section chose itself: its members in the order of what they are joined to
    # outside it, so the arrows between sections do not cross.
    ax = 1 if flow == "right" else 0
    for _sweep in range(2):
        for _sec, ms, _lay in columns:
            mem = [m["parts"][0][0] for m in ms]
            ids = {m["id"] for m in mem}

            def bary(m):
                ns = [b if a == m["id"] else a for a, b, _l in links if (a == m["id"]) != (b == m["id"])
                      and (a == m["id"] or b == m["id"]) and (b if a == m["id"] else a) not in ids]
                cs = [rect(by[n])[ax] + rect(by[n])[ax + 2] / 2 for n in ns if n in by and rect(by[n])]
                return (sum(cs) / len(cs) if cs else rect(m)[ax] + rect(m)[ax + 2] / 2, rect(m)[ax])
            order = sorted(mem, key=bary)
            pos = min(rect(m)[ax] for m in mem)
            for m in order:
                m["xy"[ax]] = round(pos)
                pos += rect(m)[ax + 2] + GAP

    # An arrow that closes a loop goes round under the row (beside the column, in a flow going down),
    # not back through it; in a flow going down the others leave a block's bottom for the next one's
    # top (a tree reads down its branches even where a row is wide).
    for a in arrows:
        if a.get("fromSide") or a.get("toSide") or a.get("via") or not (isinstance(a["from"], str) and isinstance(a["to"], str)):
            continue
        if a["from"] not in todo_ids or a["to"] not in todo_ids:
            continue
        e = next((e for e in loops if e[:2] == (a["from"], a["to"])), None)
        if not e:
            continue
        if e[3]:
            a["fromSide"] = a["toSide"] = "bottom" if e[2] == "right" else "right"
        elif e[2] == "down":
            a["fromSide"], a["toSide"] = "bottom", "top"
        else:
            continue
        if not any(a is n for n in new):
            grown.add(a["id"])

    # Notes laid side by side in one row (of the board, or of one section) take the tallest one's
    # height, so a row whose notes wrap differently does not look ragged.
    rows = {}
    for it in new:
        if it["id"] in tall_ok and "y" in it:
            rows.setdefault((round(it["y"]), member_of.get(it["id"])), []).append(it)
    # Not where a note made taller would reach what was put under it: the row keeps its notes' own heights.
    placed = [o for o in (_occ(it) for it in list(existing) + [n for n in new if n["type"] != "arrow" and "x" in n]) if o]
    for row in rows.values():
        if len(row) > 1:
            top = max(it["h"] for it in row)
            ids = {it["id"] for it in row}
            others = [o for o in placed if o[4] not in ids and not any(_centre_in(rect(it), o[:4]) for it in row)]
            if any(_hit((it["x"], it["y"], it["w"], top), others, m=0) for it in row):
                continue
            for it in row:
                it["h"] = top
    return grown


# ----------------------------------------------------------------------------- building

def _next_id(taken: set, seq: int, prefix: str = "e") -> tuple:
    while True:
        seq += 1
        if f"{prefix}{seq}" not in taken:
            return f"{prefix}{seq}", seq


def _choose_pages(new: list, hints: dict, items: list, near: Optional[str], page: str) -> None:
    """Which page each new item goes on: an arrow where its ends are; any other where it says, else where what it
    is put in or next to is, else ``page``."""
    lies = {it["id"]: _page_of(it) for it in items}
    order = {"section": 0, "arrow": 2}  # what others may name first
    for it in sorted(new, key=lambda x: order.get(x["type"], 1)):
        hint = hints.get(it["id"], {})
        said = [it["page"]] if "page" in it else []
        names = [it["from"], it["to"]] if it["type"] == "arrow" else [hint.get("in"), hint.get("near"), near]
        beside = [lies[n] for n in names if isinstance(n, str) and n in lies]
        chosen = ((beside + said if it["type"] == "arrow" else said + beside) or [page])[0]
        lies[it["id"]] = chosen
        it.pop("page", None)
        if chosen != FIRST_PAGE:
            it["page"] = chosen


def _add(items: list, seq: int, raw, flow: str, near: Optional[str], where: str, page: str = FIRST_PAGE) -> tuple:
    """Validate, name, place and insert new items, on ``page`` where nothing says another.
    -> (ids added, ids of existing items changed, seq)."""
    if not isinstance(raw, list) or not all(isinstance(r, dict) for r in raw):
        raise _bad(f"{where}: a list of items")
    if flow not in FLOWS:
        raise _bad(f"flow: one of {', '.join(FLOWS)}")
    if len(items) + len(raw) > MAX_ITEMS:
        raise _bad(f"a board holds at most {MAX_ITEMS} items", "too_large")
    taken = {it["id"] for it in items}
    new, hints, spots = [], {}, {}
    for i, r in enumerate(raw):
        if "at" in r:  # where in the z-order it goes back (the page undoing a delete); not for the agent
            r = dict(r)
            at = r.pop("at")
            if isinstance(at, bool) or not isinstance(at, int) or not 0 <= at <= MAX_ITEMS:
                raise _bad(f"{where}[{i}].at: an index in the z-order")
            spots[i] = at
        it, h = clean_item(r, f"{where}[{i}]")
        if "id" in it:
            if it["id"] in taken:
                raise _bad(f"{where}[{i}]: the id {it['id']!r} is taken")
            taken.add(it["id"])
        new.append((it, h))
    out = []
    for it, h in new:
        if "id" not in it:
            nid, seq = _next_id(taken, seq)
            taken.add(nid)
            it = {"id": nid, **it}
        if h:
            hints[it["id"]] = h
        out.append(it)
    _choose_pages(out, hints, items, near, page)
    _check_refs(items + out)
    grown, near_page = set(), next((_page_of(it) for it in items + out if it["id"] == near), None)
    for p in dict.fromkeys(_page_of(it) for it in out):
        mine = _on(out, p)
        grown |= _place(mine, [it for it in mine if it["type"] == "arrow"], hints, _on(items, p), flow,
                        near if near_page in (None, p) else None)
    # Sections are frames: behind everything; the rest goes on top in the order given. An item with
    # `at` goes to that index (in rising order, so a set of them lands back as it was).
    at = sum(1 for it in items if it["type"] == "section")
    for i, it in enumerate(out):
        if i in spots:
            continue
        if it["type"] == "section":
            items.insert(at, it)
            at += 1
        else:
            items.append(it)
    for i in sorted(spots, key=lambda k: (spots[k], k)):
        items.insert(min(spots[i], len(items)), out[i])
    return [it["id"] for it in out], grown, seq


def from_spec(spec, title: str = "") -> dict:
    """board.json as a live board {title, pages, items, seq}: everything named, sized and placed. Its items stand
    at the top, or in ``pages``: [{name, items, flow}]."""
    if not isinstance(spec, dict):
        raise _bad(EXAMPLE)
    several = "pages" in spec
    parts = spec["pages"] if several else [spec]
    if not isinstance(parts, list) or not parts or not all(isinstance(p, dict) and isinstance(p.get("items"), list) for p in parts):
        raise _bad('board.json: pages is a list of {"name": ..., "items": [...]}' if several else EXAMPLE)
    if len(parts) > MAX_PAGES:
        raise _bad(f"a board holds at most {MAX_PAGES} pages", "too_large")
    known = ("title", "pages") if several else ("title", "items", "flow")
    extra = set(spec) - set(known)
    if extra:
        raise _bad(f"board.json: unknown key {sorted(extra)[0]!r} ({', '.join(known)})")
    t = spec.get("title", title)
    if not isinstance(t, str):
        raise _bad("board.json: title is text")
    items: list = []
    pages: list = []
    seq = 0
    for n, part in enumerate(parts):
        where = f"pages[{n}]." if several else ""
        extra = set(part) - {"name", "items", "flow"} if several else ()
        if extra:
            raise _bad(f"board.json: {where}{sorted(extra)[0]} is not known (name, items, flow)")
        name = _text(part.get("name", ""), f"{where}name", MAX_PAGE_NAME).strip() if several else ""
        pages.append({"id": f"p{n + 1}", "name": name or (_free_name(pages) if n else "")})
        _ids, _grown, seq = _add(items, seq, part["items"], part.get("flow", "right"), None, f"{where}items", pages[-1]["id"])
    for it in items:
        _find_page(pages, _page_of(it), it["id"])
    _check_limits(items)
    return {"title": t, "pages": pages, "items": items, "seq": seq}


def check_file(path: Path) -> None:
    """Publish-time check of a board's board.json (ValueError with what is wrong)."""
    try:
        spec = json.loads(Path(path).read_text(encoding="utf-8-sig"))
    except FileNotFoundError:
        return  # the store says the entry file is missing
    except (ValueError, UnicodeDecodeError) as e:
        raise ValueError(f"board.json is not valid JSON: {e}")
    try:
        from_spec(spec)
    except BoardError as e:
        raise ValueError(e.message if e.message.startswith("board.json") else "board.json: " + e.message)


# ----------------------------------------------------------------------------- state

_CACHE: dict = {}  # aid -> ((mtime_ns, size, inode), state): at most store.STATES_KEPT, the least recently used go


def _state_path(aid: str) -> Path:
    return store._dir(aid) / "board" / "state.json"


def _fresh(aid: str, meta: dict) -> dict:
    board = None
    try:
        board = from_spec(json.loads(store.read_file(aid, "board.json").decode("utf-8-sig")), meta.get("title", ""))
    except (FileNotFoundError, ValueError, UnicodeDecodeError, BoardError):
        pass
    board = board or {"title": meta.get("title", ""), "pages": _pages({}), "items": [], "seq": 0}
    return {"version": meta["versions"][-1]["n"], "updated": time.time(), "hermes_at": time.time(), "edits": 0,
            "rev": 1, "log": [], **board}


JOURNAL = "state.log"
JOURNAL_EDITS = 200        # edits in the journal before the board is written whole again
JOURNAL_BYTES = 512_000


class _Raced(Exception):
    """A process that still runs a plugin before 0.21, which takes no store._meta_lock, changed the board between this
    one's read and its write."""


def _stamp(p: Path) -> Optional[tuple]:
    """The state on disk as (state.json's, state.log's) mtime, size and inode; None: there is none."""
    out = []
    for f in (p, p.with_name(JOURNAL)):
        try:
            s = f.stat()
            out.append((s.st_mtime_ns, s.st_size, s.st_ino))
        except FileNotFoundError:
            out.append(None)
    return tuple(out) if out[0] else None


def _kept_state(aid: str) -> tuple:
    """(its meta, the state on disk; None: none, or of another version)."""
    meta = store.get_meta(aid)
    if not meta or meta.get("type") != "board":
        raise BoardError("absent", "not a board")
    stamp = _stamp(_state_path(aid))
    if not stamp:
        return meta, None
    hit = _CACHE.get(aid)
    st = hit[1] if hit and hit[0] == stamp else _read_state(aid)
    if st is None or st.get("version") != meta["versions"][-1]["n"]:
        return meta, None
    store._cache_put(_CACHE, store.STATES_KEPT, aid, stamp, st)  # (a hit too: it goes last)
    return meta, st


def load(aid: str) -> dict:
    with _LOCK:
        meta, st = _kept_state(aid)
        if st is None:
            with store._meta_lock():
                meta, st = _kept_state(aid)  # another process may have made it meanwhile
                if st is None:
                    st = _fresh(aid, meta)
                    _save(aid, st)
        return st


def _journal(p: Path) -> tuple:
    """The edits in ``p`` (a journal) and the bytes they take. A line cut short ends it: its write never
    finished, so nobody was told it was saved."""
    try:
        raw = store._while_held(p, p.read_bytes)
    except FileNotFoundError:
        return [], 0
    edits, at = [], 0
    for line in raw.splitlines(keepends=True):
        try:
            if not line.endswith(b"\n"):
                break
            edits.append(json.loads(line))
        except ValueError:
            break
        at += len(line)
    return edits, at


def _read_state(aid: str) -> Optional[dict]:
    p = _state_path(aid)
    st = store.load_state(p)
    if st is None:
        return None
    st["pages"] = _pages(st)
    log = p.with_name(JOURNAL)
    edits, at = _journal(log)
    whole = at == (log.stat().st_size if log.exists() else 0)
    if not whole:  # cut short: its copy may hold more
        more, size = _journal(log.with_name(JOURNAL + ".bak"))
        if size > at:
            store.logger.warning("%s is cut short: using its copy", log)
            edits = more
    places = {it["id"]: n for n, it in enumerate(st["items"])}
    for e in edits:
        if e["v"] == st["version"] and e["rev"] == st["rev"] + 1:  # (an older one is in state.json already)
            _redo(st, e, places)
    # Private to this process, never written: where the journal ends, its edits, each item's size as JSON (None: not
    # counted yet, the first edit does; opening a board needs none).
    st["_mem"] = {"at": at, "edits": len(edits), "whole": not whole, "sizes": None}
    return st


def _redo(st: dict, e: dict, places: dict) -> None:
    """One journal line onto the board it was written for. ``places``: {id: its index}, kept right."""
    items = st["items"]
    for i, fields in e.get("set", {}).items():
        items[places[i]] = {k: v for k, v in {**items[places[i]], **fields}.items() if v is not None}
    if "gone" in e or "new" in e or "order" in e:
        gone = set(e.get("gone", ()))
        items = [it for it in items if it["id"] not in gone] + e.get("new", [])
        if "order" in e:
            by = {it["id"]: it for it in items}
            items = [by[i] for i in e["order"]]
        places.clear()
        places.update((it["id"], n) for n, it in enumerate(items))
    st["items"], st["rev"] = items, e["rev"]
    st.update(e["head"])
    st["log"] = (st["log"] + [e["log"]])[-MAX_LOG:]


def _delta(before: list, items: list) -> dict:
    """What turns ``before`` into ``items``: fields set (None: removed), items new and gone, the order when
    it is not simply the old one with the new items on top."""
    was, now = {it["id"]: it for it in before}, {it["id"] for it in items}
    changed, new = {}, []
    for it in items:
        old = was.get(it["id"])
        if old is None:
            new.append(it)
        elif old is not it:
            changed[it["id"]] = {**{k: v for k, v in it.items() if k not in old or old[k] != v}, **{k: None for k in old if k not in it}}
    out = {"set": changed, "new": new, "gone": [i for i in was if i not in now]}
    order = [it["id"] for it in items]
    if order != [i for i in was if i in now] + [it["id"] for it in new]:
        out["order"] = order
    return {k: v for k, v in out.items() if v}


def _size_of(it: dict) -> int:
    return len(json.dumps(it, ensure_ascii=False, separators=(",", ":")))


def _sizes(items: list) -> dict:
    return {it["id"]: _size_of(it) for it in items}


def _line(st: dict, delta: dict) -> bytes:
    head = {k: st[k] for k in ("title", "pages", "seq", "edits", "hermes_at", "updated", "run") if k in st}
    return (json.dumps({"v": st["version"], "rev": st["rev"], **delta, "head": head, "log": st["log"][-1]},
                       ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")


def _append(p: Path, at: int, line: bytes) -> None:
    """``line`` onto the journal ``p``, on the disk when this returns; a failed write leaves it as it was."""
    fresh = not p.exists()
    with open(p, "wb" if fresh else "r+b") as f:
        try:
            f.seek(at)
            f.write(line)
            f.flush()
            os.fsync(f.fileno())
        except BaseException:
            f.truncate(at)
            raise
    if fresh:
        store._fsync_dir(p.parent)


def _save(aid: str, st: dict, delta: Optional[dict] = None) -> None:
    """The state on disk, durably, with a copy, before anybody is told so: the edit that ``delta`` holds goes
    onto the journal; without one, or when the journal has grown long, the board is written whole."""
    p = _state_path(aid)
    log = p.with_name(JOURNAL)
    copy = log.with_name(JOURNAL + ".bak")
    p.parent.mkdir(parents=True, exist_ok=True)
    st["updated"] = time.time()
    if "_mem" not in st:
        st["_mem"] = {"at": 0, "edits": 0, "whole": True, "sizes": None}
    mem = st["_mem"]
    line = _line(st, delta) if delta is not None else b""
    if delta is not None and _stamp(p) != _CACHE.get(aid, (None,))[0]:
        raise _Raced()
    if delta is None or mem["whole"] or mem["edits"] >= JOURNAL_EDITS or mem["at"] + len(line) > JOURNAL_BYTES:
        store.write_atomic(p, json.dumps({k: v for k, v in st.items() if k != "_mem"}, ensure_ascii=False, separators=(",", ":")),
                           backup=True)
        mem.update(at=0, edits=0, whole=False)
        try:
            log.unlink(missing_ok=True)
            copy.unlink(missing_ok=True)
        except OSError:  # held by another program: its edits are in state.json now, and are passed over
            mem["whole"] = True
    else:
        _append(log, mem["at"], line)
        try:
            if mem["at"] and (not copy.exists() or copy.stat().st_size != mem["at"]):
                store.write_atomic(copy, log.read_bytes())
            else:
                _append(copy, mem["at"], line)
        except OSError:  # as write_atomic's copy: one edit behind until the next one
            store.logger.warning("could not refresh the copy of %s", log, exc_info=True)
        mem["at"] += len(line)
        mem["edits"] += 1
        with contextlib.suppress(OSError):
            os.utime(p)  # who watches the board watches this file
    store._cache_put(_CACHE, store.STATES_KEPT, aid, _stamp(p), st)


def outline(aid: str) -> dict:
    """What a just-published board hands Hermes: its rev, how many items it holds, and its pages when it has several."""
    st = load(aid)
    return {"rev": st["rev"], "count": len(st["items"]), **_listed(st["items"], st["pages"])}


def on_screen(aid: str, session: Optional[str]) -> Optional[str]:
    """The page of this board that the chat's user has open, or None."""
    view = store.view_get(session) if session else None
    seen = view["context"].get("page") if view and view["artifact"] == aid else None
    return seen if any(p["id"] == seen for p in load(aid)["pages"]) else None


def left(st: dict) -> int:
    """Whole seconds until Hermes no longer counts as at work here (0: not now). The page hides its
    "Hermes is working" pill on its own when they run out, with no read needed."""
    return max(0, math.ceil(ACTIVE_SECS - (time.time() - st.get("hermes_at", 0))))


def _active(st: dict) -> bool:
    return left(st) > 0


def ago(st: dict) -> float:
    """Seconds since Hermes last changed it (publishing included): the page tells from it whether that change
    came in the run now in flight (kit.hermesWork), so its "Hermes is working" ends with the run."""
    return round(max(0.0, time.time() - st.get("hermes_at", 0)), 1)


# ----------------------------------------------------------------------------- reading

def _ints(v):
    if isinstance(v, float):
        return round(v)
    if isinstance(v, list):
        return [_ints(x) for x in v]
    return v


_GEOMETRY = ("x", "y", "w", "h")


def _is_picture(field: str, value) -> bool:
    return field == "src" and value.startswith("data:")


def compact(it: dict, full: bool = False, places: bool = False) -> dict:
    """An item for the agent: defaults left out, numbers whole, and the bulky fields (svg, html, pen
    points, a data: image, a long embed state) as their length, and no place or size (x, y, w, h: the server
    lays items out, an edit moves by dx/dy) unless ``places``. ``full`` (ha_live_read range=<ids>): all of it; picture data never."""
    dflt = DEFAULTS.get(it["type"], {})
    out = {}
    for k, v in it.items():
        if k == "page" or k in dflt and dflt[k] == v:  # (the page: said once for a read, or by _tagged)
            continue
        if not full:
            if k in _GEOMETRY and not places:
                continue
            if k in _BLOBS or _is_picture(k, v):
                v = len(v)
            elif k == "state" and len(json.dumps(v, ensure_ascii=False)) > 600:
                v = len(json.dumps(v, ensure_ascii=False))
            elif k in ("x", "y", "w", "h", "via", "from", "to", "colw", "width"):
                v = _ints(v)
        elif _is_picture(k, v):
            v = f"<{v[5:v.index(';')]}, {len(v) // 1024 + 1} KB, never shown>"
        out[k] = v
    return out


def _words(it: dict) -> str:
    parts = [it["id"], it.get("text", ""), it.get("label", ""), it.get("title", "")]
    for r in it.get("rows", []):
        parts.extend(r)
    return "\n".join(parts).casefold()


def _since(st: dict, since: int) -> Optional[tuple]:
    """(ids changed, ids removed) after rev ``since``; None when the log no longer reaches back."""
    newer = [e for e in st["log"] if e["rev"] > since]
    oldest = min((e["rev"] for e in st["log"]), default=None)
    if since > st["rev"] or (since < st["rev"] and (oldest is None or oldest > since + 1)) or any(e.get("all") for e in newer):
        return None
    have = {it["id"] for it in st["items"]}
    ids, gone = set(), set()
    for e in newer:
        ids.update(e.get("ids", {}))
        gone.update(e.get("removed", []))
    return {i for i in ids if i in have}, sorted(i for i in gone if i not in have)


def read(aid: str, range: Optional[str] = None, *, since_rev: Optional[int] = None, search: Optional[str] = None,
         agent: bool = False, page: Optional[str] = None) -> dict:
    """The board. The page's read: every item in full, or what changed since ``since_rev``
    ({changed, removed, order, theirs: {id: the fields Hermes set, "*": all}}; {since: "unavailable"} when that is
    no longer known). ``agent``: the items of ``page`` (an id or a name; none: the first), compact and within one read's
    limits, a large page as its outline. The rest looks on every page:
    ``range``: a comma list of ids to read in full, or a part of the board (_part); ``search``: the items
    holding that text; ``since_rev``: the items changed since, and ``removed``."""
    st = load(aid)
    items = st["items"]
    if not agent:
        out = {"rev": st["rev"], "title": st["title"], "pages": st["pages"], "hermes_active": _active(st), "hermes_left": left(st),
               "hermes_ago": ago(st), "edits": st.get("edits", 0)}
        if since_rev is None:
            out["items"] = items
            return out
        d = _since(st, int(since_rev))
        if d is None:
            out["since"] = "unavailable"
            return out
        out["changed"] = [it for it in items if it["id"] in d[0]]
        out["removed"] = d[1]
        out["order"] = [it["id"] for it in items]
        theirs = _set_by_hermes(st, int(since_rev))
        if theirs:
            out["theirs"] = theirs
        return out
    pages = st["pages"]
    page = _find_page(pages, page, "tab") if page else pages[0]["id"]
    out = {"rev": st["rev"], "title": st["title"], "count": len(items), **_listed(items, pages)}
    if range:
        return {**out, **_tagged(_ranged(items, str(range), page), items, pages)}
    if search:
        q = str(search).casefold()
        return {**out, **_tagged(_within([it for it in items if q in _words(it)]), items, pages)}
    d = _since(st, int(since_rev)) if since_rev is not None else None
    if d is not None:
        return {**out, **_tagged(_within([it for it in items if it["id"] in d[0]]), items, pages), "removed": d[1]}
    return {**out, **_one_page(items, pages, page)}


def _listed(items: list, pages: list) -> dict:
    return {"pages": _counted(items, pages)} if len(pages) > 1 else {}


def _tagged(part: dict, items: list, pages: list) -> dict:
    """A read across the pages: each item says which it is on, when there are several."""
    if len(pages) > 1:
        lies = {it["id"]: _page_of(it) for it in items}
        for it in part["items"]:
            it["page"] = lies[it["id"]]
    return part


def _one_page(items: list, pages: list, page: str, places: bool = False) -> dict:
    return {**({"page": page} if len(pages) > 1 else {}), **_overview(_on(items, page), places)}


def _ranged(items: list, range: str, page: str) -> dict:
    """``range`` of ``items``: a part of the board (_part; "/": of ``page``), or a comma list of ids in full."""
    if "/" in range:
        part = range.strip()
        return _part(_on(items, page) if part.startswith("/") else items, part)
    want = [x.strip() for x in range.split(",") if x.strip()]
    have = {it["id"] for it in items}
    missing = [w for w in want if w not in have]
    if missing:
        raise BoardError("absent", f"no item {missing[0]!r} on the board (range: item ids, or <section id>/ for what is in it)")
    return _within([it for it in items if it["id"] in set(want)], full=True)


def _set_by_hermes(st: dict, since: int) -> dict:
    """{id: the fields Hermes set after rev ``since``, or "*"}: what the page's undo must not write over."""
    out: dict = {}
    for e in st["log"]:
        if e["rev"] > since and e["by"] == "hermes":
            for i, fields in e.get("ids", {}).items():
                _mark(out, i, fields)
    return out


def _within(items: list, full: bool = False, places: bool = False) -> dict:
    """The items that fit one read, and the ids of the others (``left``)."""
    shown, size = [], 0
    for it in items[:AGENT_ITEMS]:
        c = compact(it, full, places)
        n = len(json.dumps(c, ensure_ascii=False))
        if n > ITEM_MAX and "rows" in c and not full:
            c["rows"] = f"{len(it['rows'])} rows: range={it['id']}"
            n = len(json.dumps(c, ensure_ascii=False))
        size += n
        if shown and size > READ_MAX:
            break
        shown.append(c)
    out = {"items": shown}
    if len(shown) < len(items):
        out["left"] = [it["id"] for it in items[len(shown):][:LEFT_IDS]]
        out["more"] = f"{len(items)} items, the first {len(shown)} shown: read others with range=<ids from left>"
    return out


def _homes(items: list) -> dict:
    """{item id: the id of the smallest section it lies in, "" for none}; an arrow lies where both its ends do."""
    homes = {it["id"]: "" for it in items}
    secs = sorted((s for s in items if s["type"] == "section"), key=lambda s: s["w"] * s["h"], reverse=True)
    for s in secs:  # the smallest last: it wins
        homes.update((m["id"], s["id"]) for m in members(s, items))
    for a in items:
        if a["type"] == "arrow":
            ends = {homes.get(a[k], "") if isinstance(a[k], str) else "" for k in ("from", "to")}
            homes[a["id"]] = ends.pop() if len(ends) == 1 else ""
    return homes


def _overview(items: list, places: bool = False) -> dict:
    """The whole board for Hermes: every item, compact, or for a large board its sections and what they hold."""
    if len(items) <= AGENT_ITEMS:
        whole = _within(items, places=places)
        if "more" not in whole:
            return whole
    counts: dict = {}
    for home in _homes(items).values():
        counts[home] = counts.get(home, 0) + 1
    types: dict = {}
    for it in items:
        types[it["type"]] = types.get(it["type"], 0) + 1
    secs = [{"id": s["id"], "text": s.get("text", "")[:80], "items": counts.get(s["id"], 0), **{k: round(s[k]) for k in ("x", "y", "w", "h")}} for s in items if s["type"] == "section"]
    return {"outline": {"types": types, "sections": secs[:OUTLINE_SECTIONS], "in_no_section": counts.get("", 0)},
            "more": f"Large board ({len(items)} items): an outline. range=\"<section id>/\" reads a section's items, \"/\" "
                    "those in none; search= finds text; range=<ids> reads items in full"}


def _part(items: list, part: str) -> dict:
    """``<section id>/<n>``: the items in that section ("" for those in none) from the n-th on, compact, with their places."""
    sec, _, start = part.partition("/")
    if sec and not any(it["id"] == sec and it["type"] == "section" for it in items):
        raise BoardError("absent", f"no section {sec!r} on the board (range=\"<section id>/\", or \"/\" for items in none)")
    first = int(start) if start.isdigit() else 0
    homes = _homes(items)
    mine = [it for it in items if homes[it["id"]] == sec]
    out = _within(mine[first:], places=True)
    if out.pop("left", None):
        end = first + len(out["items"])
        out["more"] = f"{len(mine)} items here, {first} to {end - 1} shown: go on with range=\"{sec}/{end}\""
    return out


def snapshot(aid: str, page: Optional[str] = None) -> dict:
    """The live board for ha_read without a path: as ha_live_read first gives it, with where each item is."""
    st = load(aid)
    items, pages = st["items"], st["pages"]
    return {"rev": st["rev"], "title": st["title"], "count": len(items), **_listed(items, pages),
            **_one_page(items, pages, page or pages[0]["id"], places=True)}


# ----------------------------------------------------------------------------- editing

_GUARDED = ("set", "move", "delete", "tidy", "align")


def _ids(o: dict, items: list, where: str, optional: bool = False) -> list:
    v = o.get("ids")
    if v is None and optional:
        return []
    if isinstance(v, str):
        v = [v]
    if not isinstance(v, list) or not v or not all(isinstance(x, str) for x in v):
        raise _bad(f"{where}: ids is a list of item ids")
    have = {it["id"] for it in items}
    for x in v:
        if x not in have:
            raise BoardError("absent", f"{where}: no item {x!r} on the board")
    return list(dict.fromkeys(v))


def _carried(items: list, ids: list) -> list:
    """``ids`` with what moves along: group mates, and the members of the sections among them."""
    by = {it["id"]: it for it in items}
    out = list(ids)
    seen = set(out)
    i = 0
    while i < len(out):
        it = by[out[i]]
        i += 1
        extra = []
        if it.get("group"):
            extra += [x["id"] for x in items if x.get("group") == it["group"]]
        if it["type"] == "section":
            extra += [x["id"] for x in members(it, items)]
        for x in extra:
            if x not in seen:
                seen.add(x)
                out.append(x)
    return out


def _shift(items: list, ids: list, dx, dy) -> None:
    moved = set(ids)
    for it in items:
        if it["type"] == "arrow":
            ends = [it[k] for k in ("from", "to")]
            mine = it["id"] in moved
            if mine:
                for k in ("from", "to"):
                    if not isinstance(it[k], str):
                        it[k] = [_num(it[k][0] + dx, "x"), _num(it[k][1] + dy, "y")]
            if "via" in it and (mine or all(isinstance(e, str) and e in moved for e in ends)):
                it["via"] = [[_num(p[0] + dx, "x"), _num(p[1] + dy, "y")] for p in it["via"]]
        elif it["id"] in moved:
            it["x"], it["y"] = _num(it["x"] + dx, "x"), _num(it["y"] + dy, "y")


def _to_page(items: list, ids: list, page: str, find_room: bool) -> tuple:
    """The named items onto ``page``. An arrow goes along with both its ends; one that would lose an end is cut.
    ``find_room`` (Hermes, who does not see the page): under what is there, when they would cover any of it.
    -> (ids moved, ids of the arrows cut)."""
    going = {it["id"] for it in items if it["id"] in ids and _page_of(it) != page}
    cut = []
    for a in (it for it in items if it["type"] == "arrow"):
        ends = [a[k] in going for k in ("from", "to") if isinstance(a[k], str)]
        if ends and all(ends):
            going.add(a["id"])
        elif ends:
            going.discard(a["id"])
            if any(ends):
                cut.append(a["id"])
    if find_room:
        there = [o for o in map(_occ, _on(items, page)) if o]
        come = [o for o in (_occ(it) for it in items if it["id"] in going) if o]
        if any(_hit(o, there) for o in come):
            _shift(items, list(going), 0, max(o[1] + o[3] for o in there) + COL_GAP - min(o[1] for o in come))
    for it in items:
        if it["id"] in going:
            it.pop("page", None)
            if page != FIRST_PAGE:
                it["page"] = page
    return [it["id"] for it in items if it["id"] in going], cut


def _make_room(items: list, grown: str, before: tuple, where: str) -> dict:
    """An item grew where it stands (Hermes set longer text, a bigger size): what it now runs into moves out
    of its way, down (right, for what stood to its right; a section with its members), keeping its gap (8 at
    least); the sections that hold it grow to keep it; and so on for what moved or grew in turn. Which
    section holds what is read before anything moves. A locked item in the way refuses the edit.
    -> {id: fields changed}."""
    by = {it["id"]: it for it in items}
    was = {it["id"]: (before if it["id"] == grown else rect(it)) for it in items if rect(it) is not None}
    secs = [s for s in items if s["type"] == "section"]
    home = {i: {s["id"] for s in secs if s["id"] != i and s["w"] * s["h"] > r[2] * r[3] and _centre_in(r, was[s["id"]])}
            for i, r in was.items()}
    fp = lambda it, r: (r[0], r[1] - SEC_TITLE, r[2], r[3] + SEC_TITLE) if it["type"] == "section" else r
    near = lambda a, b: _hit(a, [(*b, "")], m=0) is not None
    changed, queue = {}, [(grown, before)]
    for _ in range(8 * len(items) + 8):
        if not queue:
            break
        cid, old = queue.pop(0)
        c = by[cid]
        new = rect(c)
        for sid in home[cid]:  # the sections that hold it grow with it
            s = by[sid]
            w = max(s["w"], math.ceil(new[0] + new[2] + SEC_PAD - s["x"]))
            h = max(s["h"], math.ceil(new[1] + new[3] + SEC_PAD - s["y"]))
            if (w, h) != (s["w"], s["h"]):
                queue.append((sid, rect(s)))
                s["w"], s["h"] = w, h
                changed[sid] = sorted(set(changed.get(sid, ())) | {"w", "h"})
        nf, of = fp(c, new), fp(c, old)
        for x in items:
            r = rect(x)
            if r is None or x is c or x["id"] in home[cid] or cid in home[x["id"]]:
                continue
            xf = fp(x, r)
            if not near(xf, nf) or near(xf, of):
                continue
            ids = [x["id"]] + [i for i, h in home.items() if x["id"] in h]
            locked = [i for i in ids if by[i].get("locked")]
            if locked:
                raise _bad(f"{where}: it would grow over {locked[0]}, locked by the user: shorter text or another w")
            if xf[0] >= of[0] + of[2] and xf[1] < of[1] + of[3]:  # it stood to its right
                dx, dy = nf[0] + nf[2] + max(8, xf[0] - of[0] - of[2]) - xf[0], 0
            else:
                dx, dy = 0, nf[1] + nf[3] + max(8, xf[1] - of[1] - of[3]) - xf[1]
            olds = [(i, rect(by[i])) for i in ids]
            _shift(items, ids, dx, dy)
            for i, o in olds:
                changed[i] = sorted(set(changed.get(i, ())) | {"x", "y"})
                queue.append((i, o))
    return changed


def _head(sel: list) -> list:
    """The board's heading among items in reading order: the topmost title-size text and, when there
    is one, the one-line large text that reads as its takeaway (the first below it that starts near it
    and sits close under it), whatever else is large on the board."""
    title = next((it for it in sel if it["type"] == "text" and it.get("size") == "title"), None)
    if title is None:
        return []
    tx, ty, tw, th = rect(title)
    sub = next((it for it in sel if it is not title and it["type"] == "text" and it.get("size") == "large"
                and "\n" not in it.get("text", "") and ty < it["y"] <= ty + th + 160 and abs(it["x"] - tx) <= max(120, tw / 2)),
               None)
    return [title] + ([sub] if sub else [])


def _align(rects: dict, to: str, where: str) -> list:
    """The page's Align menu (geo.align): [(id, dx, dy)] that lines the items ({id: rect}) up on an edge or a
    middle of the box around them all, or leaves equal gaps between them (hspace, vspace)."""
    spread = to in ("hspace", "vspace")
    if len(rects) < (3 if spread else 2):
        raise _bad(f"{where}: {to} takes {'three' if spread else 'two'} items or more (no arrows)")
    axis = 0 if to in ("left", "center", "right", "hspace") else 1
    low = min(r[axis] for r in rects.values())
    high = max(r[axis] + r[axis + 2] for r in rects.values())
    spots = {}
    if spread:
        gap = (high - low - sum(r[axis + 2] for r in rects.values())) / (len(rects) - 1)
        for i, r in sorted(rects.items(), key=lambda x: x[1][axis] + x[1][axis + 2] / 2):
            spots[i] = low
            low += r[axis + 2] + gap
    else:
        part = {"left": 0, "top": 0, "center": 0.5, "middle": 0.5, "right": 1, "bottom": 1}[to]
        spots = {i: low + (high - low - r[axis + 2]) * part for i, r in rects.items()}
    moves = [(i, math.floor(spots[i] - rects[i][axis] + 0.5)) for i in rects]  # (as the page rounds)
    return [(i, d, 0) if axis == 0 else (i, 0, d) for i, d in moves if d]


def _tidy(items: list, ids: list, flow: str) -> list:
    """Place the named items (or all) again as if they had come without coordinates; locked ones stay."""
    pick = set(ids) if ids else {it["id"] for it in items}
    # A section goes with what is in it; one that holds a locked item stays (so the item stays in it)
    # and only its free members are laid out again inside it.
    for s in [it for it in items if it["type"] == "section" and it["id"] in pick]:
        pick.update(m["id"] for m in members(s, items))
    held = {s["id"] for s in items if s["type"] == "section" and any(m.get("locked") for m in members(s, items))}
    sel = [it for it in items if it["id"] in pick and it["type"] != "arrow" and not it.get("locked") and it["id"] not in held]
    if not sel:
        return []
    all_secs = sorted((s for s in items if s["type"] == "section"), key=lambda s: s["w"] * s["h"])
    homes = {}  # each block's section as it stands now (the smallest that holds its centre)
    for it in sel:
        if it["type"] != "section":
            home = next((s for s in all_secs if _centre_in(rect(it), rect(s))), None)
            if home:
                homes[it["id"]] = home
    # In reading order, the title lines leading: they stay together at the top-left.
    sel.sort(key=lambda it: (it["y"], it["x"]))
    head = _head(sel)
    for it in head:
        homes.pop(it["id"], None)  # a heading is never laid out inside a section
    sel = head + [it for it in sel if it not in head]
    rs = [rect(it) for it in sel]
    origin = (min(r[0] for r in rs), min(r[1] - (SEC_TITLE if it["type"] == "section" else 0) for r, it in zip(rs, sel)))
    sel_ids = {it["id"] for it in sel}
    hints = {i: {"in": s["id"]} for i, s in homes.items()}
    for s in (s for s in sel if s["type"] == "section"):
        if any(h["in"] == s["id"] for h in hints.values()):
            if s["h"] > s["w"] * 1.2:  # a tall one stays a column; else the layout is chosen afresh
                hints.setdefault(s["id"], {})["layout"] = "column"
            s.pop("w", None)
            s.pop("h", None)
    was = {it["id"]: (it["x"], it["y"]) for it in sel}  # where each stood: a loop is broken as it read before
    for it in sel:
        it.pop("x", None)
        it.pop("y", None)
    arrows = [a for a in items if a["type"] == "arrow"]
    changed = list(sel_ids)
    for a in arrows:
        if isinstance(a["from"], str) and isinstance(a["to"], str) and a["from"] in sel_ids and a["to"] in sel_ids:
            if [a.pop(k) for k in ("via", "fromSide", "toSide") if k in a]:  # every one of them
                changed.append(a["id"])
    grown = _place(sel, arrows, hints, [it for it in items if it["id"] not in sel_ids], flow, None, origin, was)
    return changed + list(grown)


def apply(aid: str, ops, *, by: str, base_rev: Optional[int] = None, page: Optional[str] = None) -> dict:
    """Apply edits to the board, all of them or none (the ops: see the board guide). With ``base_rev``:
    items someone else changed after that rev are not written over (code "conflict"). ``page``: where Hermes'
    ops work when they name none (an id or a name; none: the first page).
    -> {ok, rev, changed: [ids], added: [ids]?, removed: [ids]?}. A page's batch may carry a ``cid`` on its
    first op: one that comes again (its answer was lost) is answered, not applied twice, and one the board can
    not take is answered {ok: false, refused: true, error, gone: true when an item it names is not there}: any
    other failure the page may send again."""
    if isinstance(ops, dict):
        ops = [ops]
    if not isinstance(ops, list) or not ops or not all(isinstance(o, dict) for o in ops):
        raise _bad("ops must be a non-empty list of {op: ...} objects")
    if len(ops) > MAX_OPS:
        raise _bad(f"at most {MAX_OPS} ops in one edit", "too_large")
    if by not in ("user", "hermes"):
        raise _bad("bad author")
    if any(o.get("op") == "restore" for o in ops):
        if len(ops) > 1:
            raise _bad("restore goes alone in its edit")
        return restore(aid, ops[0].get("rev"), by=by, base_rev=base_rev, cid=ops[0].get("cid") if by == "user" else None)
    cid = ops[0].get("cid") if by == "user" else None
    if cid is not None:
        ops = [{k: v for k, v in ops[0].items() if k != "cid"}, *ops[1:]]
    for _ in range(4):
        try:
            return _apply(aid, ops, by, base_rev, cid, page)
        except _Raced:
            continue
        except BoardError as e:
            if cid is None or e.code == "conflict":
                raise
            if e.code == "absent":
                _kept_state(aid)  # raises when it is the board itself that is gone
            return {"ok": False, "refused": True, "error": e.message, **({"gone": True} if e.code == "absent" else {})}
    raise _bad("the board is being changed by another program: try again", "busy")


def _apply(aid: str, ops: list, by: str, base_rev: Optional[int], cid: Optional[str], page: Optional[str]) -> dict:
    with _LOCK, store._meta_lock():
        st = load(aid)
        again = next((e for e in reversed(st["log"]) if e.get("cid") == cid), None) if cid else None
        if again:
            return {"ok": True, "rev": again["rev"], "changed": list(again["ids"]) + again["removed"]}
        # Every op changes an item by its top-level fields only, so a copy of those is a copy of the board.
        work = {"items": [dict(it) for it in st["items"]], "seq": st.get("seq", 0), "title": st["title"],
                "pages": [dict(p) for p in st["pages"]]}
        ctx = {"touched": {}, "added": [], "removed": [], "state_only": True, "by": by, "all": False, "page": FIRST_PAGE}
        if by == "hermes":
            ctx["page"] = _find_page(st["pages"], page, "tab") if page else st["pages"][0]["id"]
        guarded = {}
        if base_rev is not None:  # an item the other one deleted meanwhile is a conflict, not a missing item
            named = {}
            for o in ops:
                if o.get("op") in _GUARDED:
                    for i in ([o["id"]] if isinstance(o.get("id"), str) else []) + [x for x in (o.get("ids") or []) if isinstance(x, str)]:
                        named[i] = "*"
            have = {it["id"] for it in st["items"]}
            gone = {i: "*" for i in named if i not in have}
            if gone:
                _guard(st, by, int(base_rev), gone, aid)
        for i, o in enumerate(ops):
            _one(work, o, ctx, f"ops[{i}]", guarded)
        if by == "hermes" and base_rev is None and guarded:
            raise BoardError("missing_guard", "changing items that are on the board needs base_rev: the rev you read "
                                              "(ha_live_read)", rev=st["rev"])
        if by == "hermes" and guarded:  # an item whose text the user is typing, not saved yet
            busy = store.typing_hits(aid, list(guarded))
            if busy:
                raise store.typing_conflict(BoardError, "items", busy, st["rev"], f"ha_live_read id={aid} range=<ids>")
        if base_rev is not None and guarded:
            _guard(st, by, int(base_rev), guarded, aid)
        _check_pages(work, ctx)
        _check_refs(work["items"])
        before = {it["id"]: it for it in st["items"]}
        items = [before[it["id"]] if before.get(it["id"]) == it else it for it in work["items"]]
        delta = _delta(st["items"], items)
        sizes = {i: n for i, n in (st["_mem"]["sizes"] or _sizes(st["items"])).items() if i not in delta.get("gone", ())}
        sizes.update((it["id"], _size_of(it)) for it in items if it is not before.get(it["id"]))
        _check_size(len(items), sum(sizes.values()) + len(items) + 1)
        if not ctx["state_only"]:
            _begin_run(aid, st, by)
        retitled = work["title"] != st["title"]
        st["items"], st["seq"], st["title"], st["_mem"]["sizes"] = items, work["seq"], work["title"], sizes
        st["pages"] = work["pages"]
        st["rev"] += 1
        if not ctx["state_only"]:
            st["run"].update(at=time.time(), rev=st["rev"])
        have = {it["id"] for it in st["items"]}
        removed = [i for i in dict.fromkeys(ctx["removed"]) if i not in have]
        lists = have | {PAGE_MARK + p["id"] for p in st["pages"]}
        touched = {k: v for k, v in ctx["touched"].items() if k in lists}
        entry = {"rev": st["rev"], "by": by, "at": time.time(), "ids": touched, "removed": removed, **({"cid": cid} if cid else {})}
        if ctx["state_only"]:
            entry["s"] = True  # an embed saving what people entered: never a conflict, not history
        else:
            if by == "user":
                st["edits"] = st.get("edits", 0) + 1
            else:
                st["hermes_at"] = time.time()
        if ctx["all"] or len(touched) + len(removed) > MAX_LOG_IDS:
            entry.update(ids={}, removed=[], all=True)
        st["log"].append(entry)
        st["log"] = st["log"][-MAX_LOG:]
        try:
            _save(aid, st, delta)
        except BaseException:
            _CACHE.pop(aid, None)
            raise
        if not ctx["state_only"]:
            store.edited(aid)  # the gallery's Last edited
        if retitled and st["title"].strip():
            try:
                store.update_meta(aid, title=st["title"])  # the gallery shows the board's title
            except (OSError, ValueError):
                pass
        out = {"ok": True, "rev": st["rev"], "changed": list(touched) + removed}
        added = [i for i in ctx["added"] if i in have]
        if added:
            out["added"] = added
        if removed:
            out["removed"] = removed
        if any(o.get("op") in ("page", "delete_page") for o in ops):
            out["pages"] = _counted(items, st["pages"])
        if added and by == "hermes" and len(st["pages"]) > 1:
            out["page"] = _page_of(next(it for it in items if it["id"] == added[-1]))
        return out


PAGE_MARK = "page:"  # a page in the log of edits, beside the items: "page:<its id>" (no item id holds a colon)


def _check_pages(work: dict, ctx: dict) -> None:
    """Every item lies on a page of the board. One the person put on a page that was deleted meanwhile brings it back."""
    have = {p["id"] for p in work["pages"]}
    for page in dict.fromkeys(_page_of(it) for it in work["items"]):
        if page not in have:
            if ctx["by"] == "hermes":
                _find_page(work["pages"], page, "page")
            work["pages"].append({"id": page, "name": _free_name(work["pages"])})
            _touch(ctx, PAGE_MARK + page, "*")


def _named_page(work: dict, o: dict, ctx: dict, where: str) -> str:
    """The page an op names in ``page``, else the one this edit works on."""
    wanted = o.get("page")
    if wanted is None:
        return ctx["page"]
    if ctx["by"] == "user" and isinstance(wanted, str) and _ID.match(wanted):
        return wanted  # (_check_pages: it may be gone)
    return _find_page(work["pages"], wanted, f"{where}.page")


def _edit_page(work: dict, o: dict, ctx: dict, where: str, guarded: dict) -> None:
    """{op: "page"}: a new page (no ``id``), or another name or place (``at``) for one."""
    pages, wanted = work["pages"], o.get("id")
    page = next((p for p in pages if p["id"] == wanted), None)
    if page is None and wanted is not None and ctx["by"] == "hermes":
        known = _find_page(pages, wanted, f"{where}.id")
        page = next(p for p in pages if p["id"] == known)
    if page is None:
        if len(pages) >= MAX_PAGES:
            raise _bad(f"a board holds at most {MAX_PAGES} pages", "too_large")
        if wanted is None:
            wanted, work["seq"] = _next_id({FIRST_PAGE, *(p["id"] for p in pages)}, work["seq"], "p")
        elif not isinstance(wanted, str) or not _ID.match(wanted):
            raise _bad(f"{where}.id: a page id")
        page = {"id": wanted, "name": _free_name(pages)}
        pages.append(page)
        changed = "*"
        if ctx["by"] == "hermes":
            ctx["page"] = wanted  # what it adds next goes there
    else:
        changed = [k for k in ("name", "at") if k in o]
        if not changed:
            raise _bad(f"{where}: name or at (its place, 0 first)")
        _mark(guarded, PAGE_MARK + page["id"], changed)
    if "name" in o:
        page["name"] = _text(o["name"], f"{where}.name", MAX_PAGE_NAME).strip() or page["name"]
    if "at" in o:
        at = o["at"]
        if isinstance(at, bool) or not isinstance(at, int) or at < 0:
            raise _bad(f"{where}.at: its place among the pages, 0 first")
        pages.remove(page)
        pages.insert(at, page)
    _touch(ctx, PAGE_MARK + page["id"], changed)


def _delete_page(work: dict, o: dict, ctx: dict, where: str, guarded: dict) -> None:
    """{op: "delete_page"}: an empty page goes. One that still holds something stays: Hermes is told, and for the
    person it is what Hermes put there since (their own deleting names every item it takes)."""
    pages, wanted = work["pages"], o.get("id")
    if ctx["by"] == "user":
        if len(pages) > 1 and not _on(work["items"], wanted):
            work["pages"] = [p for p in pages if p["id"] != wanted]
        return
    page = _find_page(pages, wanted, f"{where}.id")
    holds = _on(work["items"], page)
    if holds:
        raise _bad(f"{where}: page {wanted!r} holds {len(holds)} items ({', '.join(it['id'] for it in holds[:20])}): "
                   "delete them or move them to another page first, and only those the user asked to go")
    if len(pages) == 1:
        raise _bad(f"{where}: a board keeps one page")
    _mark(guarded, PAGE_MARK + page, "*")
    work["pages"] = [p for p in pages if p["id"] != page]
    if ctx["page"] == page:
        ctx["page"] = work["pages"][0]["id"]


CONFLICT_ITEMS = 20  # items a conflict hands back


def _as_now(it: dict) -> dict:
    """An item as ha_live_read gives it, its heavy fields (svg, html, pen points, a data: image, a long embed
    state) named by size with the read that brings them."""
    out = compact(it)
    for k, v in out.items():
        if isinstance(v, int) and not isinstance(it.get(k), (int, float)):
            out[k] = f"<{v} bytes: ha_live_read range=<its id>>"
    return out


def _conflict(aid: str, st: dict, ids: list, base: int) -> BoardError:
    """Hermes' edit met the user's: the items as they are now (a removed one {id, deleted})."""
    have = {it["id"]: it for it in (*st["items"], *({"type": "page", **p, "id": PAGE_MARK + p["id"]} for p in st["pages"]))}
    current = None
    if len(ids) <= CONFLICT_ITEMS:
        current = [_as_now(have[i]) if i in have else {"id": i, "deleted": True} for i in ids]
    return store.conflict(BoardError, "items", ids, base, st["rev"], current,
                          f"ha_live_read id={aid} range=<ids>")


def _guard(st: dict, by: str, base: int, guarded: dict, aid: Optional[str] = None) -> None:
    hits = []
    if base < st["rev"] and (not st["log"] or st["log"][0]["rev"] > base + 1):
        hits = list(guarded)  # older than the log tells: anything may have changed
    for e in st["log"]:
        if e["rev"] <= base or e["by"] == by or e.get("s"):
            continue
        if e.get("all"):
            hits = list(guarded)
            break
        for i, fields in guarded.items():
            if i in hits:
                continue
            if i in e.get("removed", []):
                hits.append(i)
            elif i in e.get("ids", {}):
                theirs = e["ids"][i]
                # Hermes never writes over an item the person changed since; the page loses only the
                # fields Hermes set meanwhile.
                if by == "hermes" or fields == "*" or theirs == "*" or set(fields) & set(theirs):
                    hits.append(i)
    if hits and by == "hermes" and aid:
        raise _conflict(aid, st, hits, base)
    if hits:
        raise BoardError("conflict", f"changed meanwhile: {', '.join(hits[:20])}. Read the board again "
                                     f"(since_rev={base}) and redo the change on what is there",
                         rev=st["rev"], conflict=hits[:50])


def _touch(ctx: dict, i: str, fields) -> None:
    cur = ctx["touched"].get(i)
    if fields == "*" or cur == "*":
        ctx["touched"][i] = "*"
    else:
        ctx["touched"][i] = sorted(set(cur or ()) | set(fields))


def _mark(guarded: dict, i: str, fields) -> None:
    cur = guarded.get(i)
    guarded[i] = "*" if fields == "*" or cur == "*" else sorted(set(cur or ()) | set(fields))


def _one(work: dict, o: dict, ctx: dict, where: str, guarded: dict) -> None:
    items, op, by = work["items"], o.get("op"), ctx["by"]
    index = {it["id"]: n for n, it in enumerate(items)}
    if op != "state":
        ctx["state_only"] = False
    if op == "add":
        new, grown, work["seq"] = _add(items, work["seq"], o.get("items"), o.get("flow", "right"), o.get("near"), f"{where}.items",
                                       _named_page(work, o, ctx, where))
        ctx["added"] += new
        for i in new:
            _touch(ctx, i, "*")
        for i in grown:
            _touch(ctx, i, ("w", "h"))
    elif op == "set":
        i = o.get("id")
        if i not in index:
            raise BoardError("absent", f"{where}: no item {i!r} on the board")
        old = items[index[i]]
        fields = {k: v for k, v in o.items() if k not in ("op", "id", "with")}
        if not fields:
            raise _bad(f"{where}: set names the fields that change")
        if fields.get("type", old["type"]) != old["type"]:
            raise _bad(f"{where}: an item keeps its type (delete it and add another)")
        fields.pop("type", None)
        if "page" in fields:
            raise _bad(f"{where}: an item goes to another page with move, page")
        merged = dict(old)
        for k, v in fields.items():
            if v is None:
                merged.pop(k, None)
            else:
                merged[k] = v
        new, _h = clean_item(merged, where, hints_ok=False)
        if by == "hermes" and old.get("locked") and {"x", "y"} & set(fields):
            raise _bad(f"{where}: {i} is locked by the user: leave it where it is")
        if old["type"] != "arrow" and "x" not in new:
            raise _bad(f"{where}: an item on the board keeps its x and y")
        if by == "hermes" and new["type"] in ("box", "note") and {"text", "size", "kind", "w"} & set(fields) and "h" not in fields:
            _fit_box(new, grow_only=True)  # its words still fit: taller, never smaller
        _size(new)
        mark = set(fields)
        if new.get("h") != old.get("h"):
            mark.add("h")
        if o.get("with") is True and old["type"] == "section" and ("x" in fields or "y" in fields):
            ms = [m["id"] for m in members(old, items)]
            items[index[i]] = new
            _shift(items, ms, new["x"] - old["x"], new["y"] - old["y"])
            for m in ms:
                _touch(ctx, m, ("x", "y"))
        else:
            items[index[i]] = new
            was, now = rect(old), rect(new)
            if by == "hermes" and was and now and was[:2] == now[:2] and (now[2] > was[2] or now[3] > was[3]):
                for k, f in _make_room(_on(items, _page_of(new)), i, was, where).items():
                    _touch(ctx, k, f)
        _touch(ctx, i, mark)
        _mark(guarded, i, mark)
    elif op == "move":
        ids = _ids(o, items, where)
        dx, dy = _num(o.get("dx", 0), f"{where}.dx"), _num(o.get("dy", 0), f"{where}.dy")
        if by == "hermes":
            locked = [i for i in ids if items[index[i]].get("locked")]
            if locked:
                raise _bad(f"{where}: {', '.join(locked)} locked by the user: leave it where it is")
        for i in ids:
            _mark(guarded, i, ("x", "y"))
        if by == "hermes":
            ids = _carried(items, ids)
        _shift(items, ids, dx, dy)
        for i in ids:
            _touch(ctx, i, ("x", "y"))
        if o.get("page") is not None:
            moved, cut = _to_page(items, ids, _named_page(work, o, ctx, where), by == "hermes")
            for i in moved:
                _touch(ctx, i, ("x", "y", "page"))
            if by == "hermes":
                locked = [i for i in cut if items[index[i]].get("locked")]
                if locked:
                    raise _bad(f"{where}: {', '.join(locked)} locked by the user would be cut: leave its ends on one page")
                for i in cut:
                    _mark(guarded, i, "*")
            work["items"] = [it for it in items if it["id"] not in cut]
            ctx["removed"] += cut
    elif op == "delete":
        ids = _ids(o, items, where)
        gone = set(ids)
        for it in items:  # the arrows that held on to a deleted item go with it
            if it["type"] == "arrow" and any(isinstance(it[k], str) and it[k] in gone for k in ("from", "to")):
                gone.add(it["id"])
        if by == "hermes":
            locked = [it["id"] for it in items if it["id"] in gone and it.get("locked")]
            if locked:
                raise _bad(f"{where}: {', '.join(locked)} locked by the user: leave it, and what it is tied to")
        for i in gone if by == "hermes" else ids:  # the person's new arrow on it too
            _mark(guarded, i, "*")
        work["items"] = [it for it in items if it["id"] not in gone]
        ctx["removed"] += ids + [i for i in gone if i not in ids]
        for i in gone:
            ctx["touched"].pop(i, None)
    elif op == "order":
        ids = _ids(o, items, where)
        to = _one_of(o.get("to"), ("front", "back"), f"{where}.to")
        pick = set(ids)
        moved = [it for it in items if it["id"] in pick]
        rest = [it for it in items if it["id"] not in pick]
        work["items"] = rest + moved if to == "front" else moved + rest
        for i in ids:
            _touch(ctx, i, ("z",))
    elif op in ("group", "ungroup"):
        ids = _ids(o, items, where)
        gid = None
        if op == "group":
            _of_one_page(items, index, ids, where)
            if len(ids) < 2:
                raise _bad(f"{where}: a group is two items or more")
            gid, work["seq"] = _next_id({it.get("group") for it in items}, work["seq"], "g")
        for i in ids:
            it = items[index[i]]
            if by == "hermes" and it.get("group"):  # out of the group it is in
                _mark(guarded, i, ("group",))
            if gid:
                it["group"] = gid
            else:
                it.pop("group", None)
            _touch(ctx, i, ("group",))
    elif op == "tidy":
        ids = _ids(o, items, where, optional=True)
        flow = o.get("flow", "right")
        if flow not in FLOWS:
            raise _bad(f"{where}.flow: one of {', '.join(FLOWS)}")
        for page in dict.fromkeys(_page_of(items[index[i]]) for i in ids) or [_named_page(work, o, ctx, where)]:
            mine = _on(items, page)
            for i in _tidy(mine, [it["id"] for it in mine if it["id"] in ids], flow):
                _touch(ctx, i, ("x", "y", "w", "h"))
                _mark(guarded, i, ("x", "y", "w", "h"))
    elif op == "align":
        ids = _ids(o, items, where)
        to = _one_of(o.get("to"), ALIGN_TO, f"{where}.to")
        _of_one_page(items, index, ids, where)
        if by == "hermes":
            locked = [i for i in ids if items[index[i]].get("locked")]
            if locked:
                raise _bad(f"{where}: {', '.join(locked)} locked by the user: leave it where it is")
        for i, dx, dy in _align({i: rect(items[index[i]]) for i in ids if items[index[i]]["type"] != "arrow"}, to, where):
            along = [m["id"] for m in members(items[index[i]], items) if m["id"] not in ids and not m.get("locked")] \
                if items[index[i]]["type"] == "section" else []
            _shift(items, [i, *along], dx, dy)
            _mark(guarded, i, ("x", "y"))
            for k in (i, *along):
                _touch(ctx, k, ("x", "y"))
    elif op == "page":
        _edit_page(work, o, ctx, where, guarded)
    elif op == "delete_page":
        _delete_page(work, o, ctx, where, guarded)
    elif op == "title":
        work["title"] = _text(o.get("title"), f"{where}.title", MAX_TITLE)
    elif op == "state":
        i = o.get("id")
        if i not in index or items[index[i]]["type"] != "embed":
            raise BoardError("absent", f"{where}: no embed {i!r} on the board")
        items[index[i]]["state"] = _field("embed", "state", o.get("state"), where)
        _touch(ctx, i, ("state",))
    else:
        raise _bad(f"{where}: unknown op {op!r} (add, set, move, delete, order, group, ungroup, align, tidy, page, delete_page, title, restore)")


def _of_one_page(items: list, index: dict, ids: list, where: str) -> None:
    if len({_page_of(items[index[i]]) for i in ids}) > 1:
        raise _bad(f"{where}: these items are on different pages")


# ----------------------------------------------------------------------------- history
# A snapshot is the board at the end of a run of edits: one author's, within SNAP_GAP of the run's first. The run
# going on is the live board itself (its "run"), so an edit writes no snapshot; the next run's first edit does.
MAX_SNAPS = 40
MAX_SNAP_BYTES = 8_000_000  # all snapshots together
SNAP_GAP = 120              # seconds


def _forget(aid: str, d: Path) -> None:
    _CACHE.pop(aid, None)


store.on_forget(_forget)


def _hist_dir(aid: str) -> Path:
    return store._dir(aid) / "board" / "history"


def _snaps(aid: str, version: int) -> list:
    """The kept snapshots, oldest first: {rev, by, at, title, count, n (bytes)}, their items in <rev>.json. One
    from history.json, where releases up to 0.20.1 kept them all, brings its items along."""
    d = _hist_dir(aid)
    for p in (d / "index.json", d.with_suffix(".json")):
        try:
            h = store.read_json(p)
        except (FileNotFoundError, ValueError):
            continue
        if h.get("version") == version:
            return [x if "count" in x else {**x, "count": len(x["items"])} for x in h.get("snaps", [])]
    return []


def _keep_snap(aid: str, st: dict) -> None:
    """The board as it stands made a snapshot. Not fsynced: a lost one costs a step of history, not the board."""
    snaps = _snaps(aid, st["version"])
    run = st.get("run")
    if snaps and (run is None or snaps[-1]["rev"] >= run["rev"]):  # kept already (without a run: by history.json)
        return
    d = _hist_dir(aid)
    d.mkdir(parents=True, exist_ok=True)

    def write(name: str, value) -> int:
        text = json.dumps(value, ensure_ascii=False, separators=(",", ":"))
        store.write_atomic(d / name, text, durable=False)
        return len(text)
    now = {"rev": st["rev"], "by": "start", "at": time.time(), **(run or {}), "title": st["title"], "pages": st["pages"],
           "count": len(st["items"]), "items": st["items"]}
    kept = []
    for x in (*snaps, now):
        items = x.pop("items", None)
        if items is not None:
            x["n"] = write(f"{x['rev']}.json", items)
        kept.append({k: v for k, v in x.items() if k != "since"})
    kept = kept[-(MAX_SNAPS - 1):]  # the run going on is one more
    while len(kept) > 1 and sum(x["n"] for x in kept) > MAX_SNAP_BYTES:
        kept.pop(0)
    write("index.json", {"version": st["version"], "snaps": kept})
    d.with_suffix(".json").unlink(missing_ok=True)
    names = {"index.json", *(f"{x['rev']}.json" for x in kept)}
    for f in d.iterdir():
        if f.name not in names:
            f.unlink(missing_ok=True)


def _begin_run(aid: str, st: dict, by: str) -> None:
    """Before an edit by ``by``: goes on with the run, or keeps the board as the last one left it and begins one."""
    run, now = st.get("run"), time.time()
    if run and run["by"] == by and by != "restore" and now - run["since"] < SNAP_GAP:
        return
    try:
        _keep_snap(aid, st)
    except OSError:  # no reason to refuse the edit
        store.logger.warning("%s: a snapshot of the board could not be kept", aid, exc_info=True)
    st["run"] = {"by": by, "since": now, "at": now, "rev": st["rev"]}


def _now(st: dict) -> Optional[dict]:
    """The run going on, as the newest snapshot."""
    run = st.get("run")
    return run and {"rev": run["rev"], "by": run["by"], "at": run["at"], "title": st["title"], "pages": st["pages"],
                    "count": len(st["items"]), "items": st["items"]}


def _timeline(aid: str, st: dict) -> list:
    now = _now(st)
    return [x for x in _snaps(aid, st["version"]) if not now or x["rev"] < now["rev"]] + ([now] if now else [])


def history(aid: str) -> dict:
    """The board's snapshots, newest first: {rev, by, at, items (count)}."""
    with _LOCK:
        st = load(aid)
        return {"rev": st["rev"], "snaps": [{"rev": x["rev"], "by": x["by"], "at": x["at"], "items": x["count"]}
                                            for x in reversed(_timeline(aid, st))]}


def _snap_at(aid: str, st: dict, rev) -> dict:
    if isinstance(rev, bool) or not isinstance(rev, int):
        raise _bad("rev: a rev from the board's history")
    past = [x for x in _timeline(aid, st) if x["rev"] <= rev]
    if not past:
        raise BoardError("absent", f"no snapshot at or before rev {rev}")
    x = past[-1]
    if "items" not in x:
        try:
            x["items"] = store.read_json(_hist_dir(aid) / f"{x['rev']}.json")
        except (FileNotFoundError, ValueError):
            raise BoardError("absent", f"the snapshot of rev {x['rev']} is gone")
    return x


def at_rev(aid: str, rev: int, *, agent: bool = False, range: Optional[str] = None, page: Optional[str] = None) -> dict:
    """The board as it was at ``rev`` (the newest snapshot at or before it), to look at. ``agent``: as ha_live_read
    gives a board, ``page`` one of its pages then, ``range`` a part of a large one."""
    with _LOCK:
        st = load(aid)
        x = _snap_at(aid, st, rev)
    items, pages = x["items"], _pages(x)
    if not agent:
        shown = {"pages": pages, "items": items}
    else:
        page = _find_page(pages, page, "tab") if page else pages[0]["id"]
        shown = {**_listed(items, pages), **(_tagged(_ranged(items, range, page), items, pages) if range else _one_page(items, pages, page))}
    return {"rev": x["rev"], "title": x["title"], **shown, "current_rev": st["rev"], "by": x["by"], "at": x["at"]}


def restore(aid: str, rev: int, *, by: str = "user", base_rev: Optional[int] = None, cid: Optional[str] = None) -> dict:
    """Bring the board back to a snapshot, as a new rev (itself undoable the same way). Hermes only over a board
    nobody else changed since ``base_rev``, and never moving what the person locked. One that comes again under
    its ``cid`` is answered, not done twice (as in apply)."""
    with _LOCK, store._meta_lock():
        st = load(aid)
        again = next((e for e in reversed(st["log"]) if e.get("cid") == cid), None) if cid else None
        if again:
            return {"ok": True, "rev": again["rev"], "restored": again.get("restored")}
        x = _snap_at(aid, st, rev)
        if by == "hermes":
            _may_restore(aid, st, x["items"], base_rev)
        _begin_run(aid, st, "restore")
        delta = _delta(st["items"], x["items"])
        st["items"], st["title"], st["pages"] = x["items"], x["title"], _pages(x)
        st["_mem"]["sizes"] = None
        st["rev"] += 1
        st["run"].update(at=time.time(), rev=st["rev"])
        if by == "user":
            st["edits"] = st.get("edits", 0) + 1
        else:
            st["hermes_at"] = time.time()
        st["log"] = (st["log"] + [{"rev": st["rev"], "by": by, "at": time.time(), "ids": {}, "removed": [], "all": True,
                                   "restored": x["rev"], **({"cid": cid} if cid else {})}])[-MAX_LOG:]
        try:
            _save(aid, st, delta)
        except BaseException as e:
            _CACHE.pop(aid, None)
            if isinstance(e, _Raced):
                raise _bad("the board is being changed by another program: try again", "busy")
            raise
        store.edited(aid)
        return {"ok": True, "rev": st["rev"], "restored": x["rev"]}


def _may_restore(aid: str, st: dict, items: list, base_rev: Optional[int]) -> None:
    if base_rev is None:
        raise BoardError("missing_guard", "restore needs base_rev: the rev you read (ha_live_read)", rev=st["rev"])
    ids = [it["id"] for it in st["items"]]
    busy = store.typing_hits(aid, ids)
    if busy:
        raise store.typing_conflict(BoardError, "items", busy, st["rev"], f"ha_live_read id={aid} range=<ids>")
    theirs = [e for e in st["log"] if e["rev"] > int(base_rev) and e["by"] != "hermes" and not e.get("s")]
    if theirs or int(base_rev) < st["rev"] - len(st["log"]):
        hits = {i for e in theirs for i in (*e["ids"], *e["removed"])}
        raise _conflict(aid, st, sorted(hits) or ids, int(base_rev))
    then = {it["id"]: it for it in items}
    locked = [it["id"] for it in st["items"] if it.get("locked") and then.get(it["id"]) != it]
    if locked:
        raise _bad(f"restore: it would change {', '.join(locked[:20])}, locked by the user")
