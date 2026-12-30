"""Live sheets: a workbook of sheets of cells that the user and Hermes edit together, cell by cell.

Built the way docs.py is: the workbook starts from the latest published ``sheet.json``; every edit
batch bumps the sheet's ``rev`` and is logged, so a reader can ask what changed since the rev it last
saw, and an edit made against an older rev of cells someone else changed meanwhile is refused.

A sheet keeps sparse maps keyed by A1: ``cells`` (what is typed: number, boolean or text; a formula
keeps its ``=`` text), ``fmt`` (per-cell format) and ``vals`` (what the page last computed for the
formula cells: the formula engine runs in the page only). Inserting or deleting rows and columns
moves the cells and rewrites the A1 references of every formula in the workbook that points there.

State lives in ``<artifact>/sheet/state.json``, outside the artifact's versions; publishing a new
version (sheet.json) starts the workbook again from it.
"""

from __future__ import annotations

import copy
import json
import logging
import math
import os
import re
import secrets
import threading
import time
from collections import Counter
from contextlib import contextmanager
from functools import lru_cache
from pathlib import Path
from typing import Optional

from . import calc, parts, store

logger = logging.getLogger(__name__)

_LOCK = globals().get("_LOCK") or threading.RLock()  # the same one after a reload: an edit under way may hold it
MAX_SHEETS = 20
MAX_ROWS = 5000
MAX_COLS = 100
MAX_SPREAD = 4 * MAX_ROWS * MAX_COLS  # cells one sheet's formats, or one edit's, are put on: a whole sheet four times over
MAX_TEXT = 4000
MAX_LOG = 400
MAX_LOG_CELLS = 200
MAX_CHARTS = 20
CHART_W, CHART_H = 380, 240   # a chart card's px at 100 % when it has no w and h of its own; 4 px inset comes to each
CHART_ROW, COL_W = 20, 96     # the shortest row (compact rows: the most rows a card covers); a column's default width
MAX_OPS = 500
MAX_PAGE_OPS = 5000  # the page's: a paste or an undo has one per run of equal formats
FMT_PAD = 200          # range formats reach this far below the used range
MAX_OPTIONS, MAX_OPTION = 50, 60   # a dropdown: this many options, each this long
MAX_LISTS = 100        # different dropdown lists one sheet keeps
MAX_RULES, MAX_RULE = 50, 500      # conditional formats of a sheet; the length of a rule's formula
MAX_MERGES = 500       # merged cells of a sheet
PILLS = ("gray", "red", "orange", "yellow", "green", "teal", "blue", "purple", "magenta")  # a dropdown option's colour
BORDERS = ("all", "outer", "inner", "horizontal", "vertical", "top", "bottom", "left", "right", "none")  # horizontal, vertical: the inner lines one way
MAX_BANDS = 500  # runs of hidden rows or columns
FONT_SIZES = (6, 96)
AGENT_ROWS, AGENT_COLS = 200, 30
READ_REST = 4_000      # of parts.READ_MAX, what one answer to Hermes keeps for everything but cells and formats
ACTIVE_SECS = 300      # Hermes counts as at work in a sheet this long after its last change there
_BAD_NAME = re.compile(r"[\[\]:*?/\\'!]")


class SheetError(Exception):
    def __init__(self, code: str, message: str, **extra):
        super().__init__(message)
        self.code, self.message, self.extra = code, message, extra


# ----------------------------------------------------------------------------- A1 names

@lru_cache(maxsize=4096)
def col_name(c: int) -> str:
    s, c = "", c + 1
    while c:
        c, r = divmod(c - 1, 26)
        s = chr(65 + r) + s
    return s


@lru_cache(maxsize=4096)
def col_index(name: str) -> int:
    n = 0
    for ch in name.upper():
        n = n * 26 + ord(ch) - 64
    return n - 1


_KEY = re.compile(r"^\$?([A-Za-z]{1,3})\$?([1-9][0-9]{0,6})$")


@lru_cache(maxsize=1 << 20)
def parse_key(key: str) -> Optional[tuple]:
    """'B2' -> (1, 1): (row, col), 0-based; None when it is no cell name."""
    m = _KEY.match(key)
    return (int(m.group(2)) - 1, col_index(m.group(1))) if m else None


def key(r: int, c: int) -> str:
    return col_name(c) + str(r + 1)


def range_name(r1: int, c1: int, r2: int, c2: int) -> str:
    a, b = key(r1, c1), key(r2, c2)
    return a if a == b else f"{a}:{b}"


def used(sh: dict) -> tuple:
    """(rows, cols) the sheet's values reach, counted from A1; what a pivot table shows (in vals alone) too."""
    nr = nc = 0
    for k in (*sh["cells"], *sh["vals"]) if _pivots(sh) else sh["cells"]:
        r, c = parse_key(k)
        if r >= nr:
            nr = r + 1
        if c >= nc:
            nc = c + 1
    return nr, nc


class _Extent:
    """used(sh) for the whole rows and columns of many ops: counted when first asked for, then kept with what each op changed."""

    def __init__(self, sh: dict):
        self.sh, self.counted = sh, None

    def __call__(self) -> tuple:
        if self.counted is None:
            self.pivots = set(_pivots(self.sh))
            self.counted = {*self.sh["cells"], *(self.sh["vals"] if self.pivots else ())}
            lines = [parse_key(k) for k in self.counted]
            self.rows, self.cols = Counter(r for r, _ in lines), Counter(c for _, c in lines)
        return max(self.rows, default=-1) + 1, max(self.cols, default=-1) + 1

    def update(self, keys) -> None:
        """These cells may have got or lost their value."""
        if self.counted is None:
            return
        if any((k in self.pivots) != _is_pivot(self.sh["cells"].get(k)) for k in keys):
            self.counted = None  # a pivot table came or went, and with it what it shows
            return
        shown = self.sh["vals"] if self.pivots else ()
        for k in keys:
            there = k in self.sh["cells"] or k in shown
            if there == (k in self.counted):
                continue
            (self.counted.add if there else self.counted.remove)(k)
            for counts, line in zip((self.rows, self.cols), parse_key(k)):
                counts[line] += 1 if there else -1
                if not counts[line]:
                    del counts[line]


_RANGE = re.compile(r"^\$?([A-Za-z]{1,3})?\$?([0-9]{1,7})?(?::\$?([A-Za-z]{1,3})?\$?([0-9]{1,7})?)?$")


def parse_range(text, extent=(MAX_ROWS, MAX_COLS)) -> tuple:
    """'B2', 'B2:D9', 'B:B', '2:4' -> (r1, c1, r2, c2), 0-based, inclusive. A whole column or row
    reaches ``extent``: (rows, cols), or what gives them (counting a sheet's cells takes time: only when needed)."""
    s = str(text or "").strip()
    if "!" in s:
        s = s.rsplit("!", 1)[1]
    m = _RANGE.match(s)
    if not s or not m:
        raise SheetError("invalid", f"bad range {text!r} (like A1, B2:D9, B:B or 2:4)")
    a, r, b, r2 = m.groups()
    two = ":" in s
    if a and r and (not two or (b and r2)):           # cells
        r1_, c1_ = int(r) - 1, col_index(a)
        r2_, c2_ = (int(r2) - 1, col_index(b)) if two else (r1_, c1_)
    elif a and not r and two and b and not r2:          # whole columns
        r1_, r2_, c1_, c2_ = 0, max((extent() if callable(extent) else extent)[0], 1) - 1, col_index(a), col_index(b)
    elif r and not a and two and r2 and not b:          # whole rows
        r1_, r2_, c1_, c2_ = int(r) - 1, int(r2) - 1, 0, max((extent() if callable(extent) else extent)[1], 1) - 1
    else:
        raise SheetError("invalid", f"bad range {text!r} (like A1, B2:D9, B:B or 2:4)")
    r1_, r2_ = sorted((r1_, r2_))
    c1_, c2_ = sorted((c1_, c2_))
    if r1_ < 0 or c1_ < 0 or r2_ >= MAX_ROWS or c2_ >= MAX_COLS:
        raise SheetError("invalid", f"range {text!r} is outside {MAX_ROWS} rows x {MAX_COLS} columns")
    return r1_, c1_, r2_, c2_


# ----------------------------------------------------------------------------- formula references

_STR = re.compile(r'"(?:[^"]|"")*"?')
_EP = r"\$?[A-Za-z]{1,3}\$?[0-9]{1,7}"
_REF = re.compile(
    r"(?<![\w.$'!#])"
    r"(?:'((?:[^']|'')+)'!|([^\W\d][\w.]*)!)?"          # sheet: 'My sheet'! or Costs!
    r"(?:(" + _EP + r")(?::(" + _EP + r"))?"              # A1 or A1:B2
    r"|(\$?[A-Za-z]{1,3}):(\$?[A-Za-z]{1,3})"             # A:B
    r"|(\$?[0-9]{1,7}):(\$?[0-9]{1,7}))"                  # 1:3
    r"(?![\w(!])")
_EPP = re.compile(r"^(\$?)([A-Za-z]{1,3})?(\$?)([0-9]+)?$")


def _ep(text: str) -> list:
    """An endpoint as [col absolute, col | None, row absolute, row | None] (0-based)."""
    return list(_ep_parsed(text))


@lru_cache(maxsize=1 << 16)
def _ep_parsed(text: str) -> tuple:
    m = _EPP.match(text)
    ca, c, ra, r = m.groups()
    if c is None and ca:  # "$3": the $ belongs to the row
        ca, ra = "", "$"
    return (bool(ca), col_index(c) if c else None, bool(ra), int(r) - 1 if r else None)


def _ep_text(e: list) -> str:
    out = ""
    if e[1] is not None:
        out += ("$" if e[0] else "") + col_name(e[1])
    if e[3] is not None:
        out += ("$" if e[2] else "") + str(e[3] + 1)
    return out


def quote_name(name: str) -> str:
    if re.fullmatch(r"[A-Za-z_][A-Za-z0-9_.]*", name) and not re.fullmatch(r"[A-Za-z]{1,3}[0-9]+|TRUE|FALSE", name, re.I):
        return name
    return "'" + name.replace("'", "''") + "'"


def map_refs(formula: str, cb) -> str:
    """Rewrite the references of a formula, outside its string literals. ``cb(sheet, kind, e1, e2)``
    (sheet: the name written before ``!`` or None; kind: cells | cols | rows) returns None to keep
    the reference, "#REF!" to replace it whole, or (new prefix | None, new ref text | None)."""
    def one(m):
        groups = m.groups()
        sheet = groups[0].replace("''", "'") if groups[0] is not None else groups[1]
        if groups[2] is not None:
            kind, a, b, at = "cells", groups[2], groups[3], m.start(3)
        elif groups[4] is not None:
            kind, a, b, at = "cols", groups[4], groups[5], m.start(5)
        else:
            kind, a, b, at = "rows", groups[6], groups[7], m.start(7)
        e1, e2 = _ep(a), (_ep(b) if b else None)
        if any(e is not None and e[3] is not None and e[3] < 0 for e in (e1, e2)):
            return m.group(0)  # row 0: no reference
        res = cb(sheet, kind, e1, e2)
        if res is None:
            return m.group(0)
        if res == "#REF!":
            return "#REF!"
        prefix, ref = res
        whole = m.group(0)
        cut = at - m.start()
        return (prefix if prefix is not None else whole[:cut]) + (ref if ref is not None else whole[cut:])

    out, pos = [], 0
    for s in _STR.finditer(formula):
        out.append(_REF.sub(one, formula[pos:s.start()]))
        out.append(s.group(0))
        pos = s.end()
    out.append(_REF.sub(one, formula[pos:]))
    return "".join(out)


def _ref_text(e1: list, e2: Optional[list]) -> str:
    return _ep_text(e1) + (":" + _ep_text(e2) if e2 is not None else "")


def shift_refs(formula: str, dr: int, dc: int) -> str:
    """Relative references moved by (dr, dc), as when a formula is copied; $-absolute parts stay.
    One pushed off the sheet becomes #REF!."""
    def cb(sheet, kind, e1, e2):
        new = []
        for e in (e1, e2):
            if e is None:
                new.append(None)
                continue
            e = list(e)
            if e[1] is not None and not e[0]:
                e[1] += dc
            if e[3] is not None and not e[2]:
                e[3] += dr
            if (e[1] is not None and e[1] < 0) or (e[3] is not None and e[3] < 0):
                return "#REF!"
            new.append(e)
        return None if new == [e1, e2] else (None, _ref_text(*new))
    return map_refs(formula, cb) if (dr or dc) else formula


def _span(a1: int, a2: int, m: dict) -> Optional[tuple]:
    """An interval [a1, a2] after the move ``m`` (see _mover) along its axis; None: gone."""
    at, n = m["at"], abs(m["by"])
    if "to" in m:
        return _span_moved(a1, a2, m)
    if m["by"] > 0:
        return (a1 + n if a1 >= at else a1, a2 + n if a2 >= at else a2)
    end = at + n
    if a1 >= at and a2 < end:
        return None
    return (a1 if a1 < at else (at if a1 < end else a1 - n),
            a2 if a2 < at else (at - 1 if a2 < end else a2 - n))


def _span_moved(a1: int, a2: int, m: dict) -> tuple:
    """_span for lines that changed places: one that loses its first or last line ends at the next line it still has."""
    at, n, to = m["at"], m["n"], m["to"]

    def place(x: int) -> int:
        if at <= x < at + n:
            return x - at + to
        return x + n if to <= x < at else x - n if at + n <= x < to + n else x
    first_in, last_in = at <= a1 < at + n, at <= a2 < at + n
    if first_in == last_in:
        inside = not first_in and a1 <= min(at, to) and a2 >= max(at, to) + n - 1
        return (a1, a2) if inside else (place(a1), place(a2))
    if a1 <= min(at, to) and a2 >= max(at, to) + n - 1:
        return a1, a2
    return (place(at + n), place(a2)) if first_in else (place(a1), place(at - 1))


def _shift_one(x: int, m: dict) -> Optional[int]:
    res = _span(x, x, m)
    return res[0] if res else None


def _struct_cb(target: str, own: str, m: dict):
    target, own = target.casefold(), own.casefold()
    axis = m["axis"]
    idx = 3 if axis == "row" else 1

    def cb(sheet, kind, e1, e2):
        if (sheet.casefold() if sheet is not None else own) != target:
            return None
        if (axis == "row" and kind == "cols") or (axis == "col" and kind == "rows"):
            return None
        a1, a2 = e1[idx], (e2 or e1)[idx]
        lo, hi = min(a1, a2), max(a1, a2)
        res = _span(lo, hi, m)
        if res is None:
            return "#REF!"
        if res == (lo, hi):
            return None
        n1, n2 = list(e1), (list(e2) if e2 else None)
        if n2 is None:
            n1[idx] = res[0]
        elif a1 <= a2:
            n1[idx], n2[idx] = res
        else:
            n2[idx], n1[idx] = res
        return None, _ref_text(n1, n2)
    return cb


def _is_formula(v) -> bool:
    return isinstance(v, str) and v.startswith("=") and len(v) > 1


def _is_pivot(v) -> bool:
    return isinstance(v, str) and v[:7].upper() == "=PIVOT("


def _pivots(sh: dict) -> list:
    """The cells that hold a pivot table's formula. What it shows spills right and down: in the sheet's vals, not its cells."""
    return [k for k, v in sh["cells"].items() if v.__class__ is str and v[:2] in ("=P", "=p") and _is_pivot(v)]  # every edit asks: cheap tests first


# ----------------------------------------------------------------------------- names: ranges and tables a formula can name

_NAME = re.compile(r"'(?:[^']|'')*'!?|(?<![\w.$!#])[^\W\d][\w.]*(?![\w(!])")
_GOOD_NAME = re.compile(r"[^\W\d]\w{0,39}")


def map_names(formula: str, cb) -> str:
    """The words of a formula, outside its texts, that could be names: ``cb(word)`` gives what stands there, None: as it is."""
    def one(m):
        return m.group(0) if m.group(0).startswith("'") else cb(m.group(0)) or m.group(0)
    out, pos = [], 0
    for s in _STR.finditer(formula):
        out += [_NAME.sub(one, formula[pos:s.start()]), s.group(0)]
        pos = s.end()
    return "".join(out + [_NAME.sub(one, formula[pos:])])


def column_word(text) -> str:
    """A table column's header as a formula writes it after the table's name: Costs.Unit_price."""
    return re.sub(r"\W+", "_", str(text)).strip("_").casefold()


def _names(st: dict) -> dict:
    """{name, or table.column, in small letters: the range it stands for}; a table also as "name(": with its header, for PIVOT."""
    out = {}
    for sh in st["sheets"]:
        look, prefix = sh.get("look") or {}, quote_name(sh["name"]) + "!"

        def ref(r1, c1, r2, c2):
            return f"{prefix}${col_name(c1)}${r1 + 1}:${col_name(c2)}${r2 + 1}"
        for name, rng in (look.get("names") or {}).items():
            out[name.casefold()] = ref(*parse_range(rng))
        for name, t in (look.get("tables") or {}).items():
            r1, c1, r2, c2 = parse_range(t["range"])
            last = r2 - 1 if t.get("total") else r2
            out[name.casefold()], out[name.casefold() + "("] = ref(r1 + 1, c1, last, c2), ref(r1, c1, last, c2)
            for c in range(c2, c1 - 1, -1):  # of two columns with one header the first
                word = column_word(sh["cells"].get(key(r1, c), ""))
                if word:
                    out[f"{name.casefold()}.{word}"] = ref(r1 + 1, c, last, c)
    return out


_PLAIN: dict = {"names": {}, "formulas": {}}  # the names last used, {formula: it with their ranges}: most stay as they were between two edits


def _calculate(st: dict) -> bool:
    """Every formula computed (calc.refresh), its names written as the ranges they stand for. Under _LOCK."""
    names = _names(st)
    if names != _PLAIN["names"] or len(_PLAIN["formulas"]) > 200_000:
        _PLAIN.update(names=names, formulas={})
    known = _PLAIN["formulas"]

    def plain(v):
        if not _is_formula(v):
            return v
        if v not in known:
            whole = "(" if _is_pivot(v) else ""
            known[v] = map_names(v, lambda word: names.get(word.casefold() + whole) or names.get(word.casefold()))
        return known[v]
    sheets = [{**s, "cells": {k: plain(v) for k, v in s["cells"].items()}} for s in st["sheets"]] if names else st["sheets"]
    done = calc.refresh({**st, "sheets": sheets}, value=_value, parse_key=parse_key, limit=MAX_ROWS * MAX_COLS,
                        is_formula=lambda v: _is_formula(v) or v is None)  # an empty cell: a pivot table shows there
    if done and names:
        for s, computed in zip(st["sheets"], sheets):
            s["vals"], s["vals_at"] = computed["vals"], computed["vals_at"]
    return done


# ----------------------------------------------------------------------------- values and formats

_FMT_BOOL = ("bold", "italic", "underline", "strike", "wrap", "clip", "progress")
_FMT_KEYS = _FMT_BOOL + ("align", "valign", "size", "num", "bg", "fg", "options", "colors", "check", "border", "border_color", "border_width", "link")
_COLOR = re.compile(r"^#[0-9a-fA-F]{6}$")
_LINK = re.compile(r"(?:https?://[^\s/]|mailto:[^\s@]+@|#)\S*(?: \S+)*", re.I)  # as the page's kit.safeLink; "#Costs!B2": a place in the workbook


def _value(v, where: str):
    """A cell's raw value checked: number, boolean, text or None."""
    if v is None or isinstance(v, bool):
        return v
    if isinstance(v, (int, float)):
        if isinstance(v, float) and not math.isfinite(v):
            raise SheetError("invalid", f"{where}: a number must be finite")
        return int(v) if isinstance(v, float) and v.is_integer() and abs(v) < 1e15 else v
    if isinstance(v, str):
        if len(v) > MAX_TEXT:
            raise SheetError("too_large", f"{where}: a cell holds at most {MAX_TEXT} characters")
        return v
    raise SheetError("invalid", f"{where}: a cell is a number, text, true/false or null")


def clean_fmt(d, where: str, allow_null: bool = False) -> dict:
    """Format keys checked; with ``allow_null`` a null value means: remove that key."""
    if not isinstance(d, dict):
        raise SheetError("invalid", f"{where}: a format is an object")
    out = {}
    for k, v in d.items():
        if v is None and allow_null:
            out[k] = None
            if k not in _FMT_KEYS + ("bd",):
                raise SheetError("invalid", f"{where}: unknown format key {k!r}")
            if k == "border":
                out[k] = "none"
            continue
        if k == "options":
            out[k] = _clean_options(v, where)
        elif k == "colors":
            if not isinstance(v, list) or len(v) > MAX_OPTIONS or any(c is not None and c not in PILLS for c in v):
                raise SheetError("invalid", f"{where}: colors is a list, one for each option, of {', '.join(PILLS)} or null")
            v = list(v)
            while v and v[-1] is None:
                v.pop()
            out[k] = v or None
        elif k == "border":
            if v not in BORDERS:
                raise SheetError("invalid", f"{where}: border is one of {', '.join(BORDERS)}")
            out[k] = v
        elif k == "bd":  # the edges a cell draws, as the page and an imported file give them
            if not isinstance(v, str) or any(ch not in "tblr" for ch in v):
                raise SheetError("invalid", f"{where}: bd is a cell's edges out of t, b, l, r")
            out[k] = "".join(ch for ch in "tblr" if ch in v) or None
        elif k == "check":
            if not isinstance(v, bool):
                raise SheetError("invalid", f"{where}: check is true or false")
            if v:
                out[k] = True
            elif allow_null:
                out[k] = None  # false takes the checkboxes away
        elif k in _FMT_BOOL:
            if not isinstance(v, bool):
                raise SheetError("invalid", f"{where}: {k} is true or false")
            out[k] = v
        elif k == "align":
            if v not in ("left", "center", "right"):
                raise SheetError("invalid", f"{where}: align is left, center or right")
            out[k] = v
        elif k == "valign":
            if v not in ("top", "middle", "bottom"):
                raise SheetError("invalid", f"{where}: valign is top, middle or bottom")
            out[k] = v
        elif k == "size":
            if isinstance(v, bool) or not isinstance(v, int) or not FONT_SIZES[0] <= v <= FONT_SIZES[1]:
                raise SheetError("invalid", f"{where}: size is a whole number {FONT_SIZES[0]}-{FONT_SIZES[1]} (10 is the usual one)")
            out[k] = v
        elif k == "border_width":
            if v not in (1, 2, 3) or isinstance(v, bool):
                raise SheetError("invalid", f"{where}: border_width is 1, 2 or 3")
            out[k] = v
        elif k == "num":
            if not isinstance(v, str) or not 0 < len(v) <= 80:
                raise SheetError("invalid", f"{where}: num is a number-format string")
            out[k] = v
        elif k == "link":
            if not isinstance(v, str) or len(v) > 2000 or not _LINK.fullmatch(v.strip()):
                raise SheetError("invalid", f"{where}: link is an address starting with https://, http:// or mailto:, or a place like #Costs!B2")
            out[k] = v.strip()
        elif k in ("bg", "fg", "border_color"):
            if not isinstance(v, str) or not _COLOR.match(v):
                raise SheetError("invalid", f"{where}: {k} is a colour like #1f6feb")
            out[k] = v.lower()
        else:
            raise SheetError("invalid", f"{where}: unknown format key {k!r} ({', '.join(_FMT_KEYS)})")
    if not allow_null:
        out = {k: v for k, v in out.items() if v is not None}
    return out


def _clean_options(v, where: str) -> list:
    """A dropdown's options: 1-50 different texts."""
    if not isinstance(v, list) or not v:
        raise SheetError("invalid", f"{where}: options is a list of texts like [\"To do\", \"Done\"] (null removes the dropdown)")
    out = []
    for o in v:
        if isinstance(o, (int, float)) and not isinstance(o, bool):
            o = str(_value(o, where))
        if not isinstance(o, str) or not o.strip() or len(o.strip()) > MAX_OPTION or "\n" in o.strip():
            raise SheetError("invalid", f"{where}: an option is a text of 1-{MAX_OPTION} characters on one line")
        if o.strip() not in out:
            out.append(o.strip())
    if len(out) > MAX_OPTIONS:
        raise SheetError("too_large", f"{where}: a dropdown holds at most {MAX_OPTIONS} options")
    return out


def _bind(sh: dict, f: dict) -> dict:
    """A checked format as it is stored: ``options`` becomes ``opt``, the id of that list in the
    sheet's ``lists`` ({id: [options]}), so a column of dropdowns keeps its options once; the
    ``colors`` given with them are that list's, in ``list_colors`` ({id: [colour | None]}). Ids are
    never used again, so a snapshot's cells still find their list. ``colors`` without ``options``
    stays in the format: the caller gives them to the dropdowns already there (_recolor)."""
    if "options" not in f:
        return f
    f = dict(f)
    opts, cols = f.pop("options"), f.pop("colors", None)
    f["opt"] = None if opts is None else _list_id(sh, opts, cols)
    return f


def _list_id(sh: dict, opts: list, cols: Optional[list]) -> str:
    """The id of the dropdown list with these options and colours, made when the sheet has none."""
    cols = list(cols or [])[:len(opts)]
    while cols and cols[-1] is None:
        cols.pop()
    lists, colors = sh.setdefault("lists", {}), sh.get("list_colors") or {}
    for i, have in lists.items():
        if have == opts and colors.get(i, []) == cols:
            return i
    if len(lists) >= MAX_LISTS:  # make room: the lists no cell points at any more (the newest id stays taken)
        live = {x["opt"] for x in sh["fmt"].values() if "opt" in x}
        top = str(max(map(int, lists)))
        for i in [i for i in lists if i not in live and i != top]:
            del lists[i]
            colors.pop(i, None)
        if len(lists) >= MAX_LISTS:
            raise SheetError("too_large", f"a sheet holds at most {MAX_LISTS} different dropdown lists")
    i = str(max(map(int, lists), default=0) + 1)
    lists[i] = opts
    if cols:
        sh.setdefault("list_colors", {})[i] = cols
    return i


def _recolor(sh: dict, new: dict, memo: dict) -> None:
    """``colors`` given without ``options`` (still in ``new``): the dropdown the cell already is takes them."""
    cols, i = new.pop("colors"), new.get("opt")
    if i in (sh.get("lists") or {}):
        if i not in memo:
            memo[i] = _list_id(sh, sh["lists"][i], cols)
        new["opt"] = memo[i]


def _apply_border(fmt: dict, kind: str, r1: int, c1: int, r2: int, c2: int, log: Optional[set] = None) -> None:
    """A range's ``border`` as the edges each of its cells draws (fmt ``bd``: a subset of "tblr").
    ``none`` also takes the facing edges of the cells around the range."""
    def put(r, c, add="", drop=""):
        if r < 0 or c < 0 or r >= MAX_ROWS or c >= MAX_COLS:
            return
        k = key(r, c)
        f = fmt.get(k, {})
        have = f.get("bd", "")
        bd = "".join(ch for ch in "tblr" if (ch in have or ch in add) and ch not in drop)
        if bd == have:
            return
        f = {**f, "bd": bd}
        if not bd:
            del f["bd"]
        if f:
            fmt[k] = f
        else:
            fmt.pop(k, None)
        if log is not None:
            log.add(k)

    if kind == "none":
        for r in range(r1, r2 + 1):
            for c in range(c1, c2 + 1):
                put(r, c, drop="tblr")
            put(r, c1 - 1, drop="r")
            put(r, c2 + 1, drop="l")
        for c in range(c1, c2 + 1):
            put(r1 - 1, c, drop="b")
            put(r2 + 1, c, drop="t")
        return
    for r in range(r1, r2 + 1):
        for c in range(c1, c2 + 1):
            if kind == "all":
                e = "tblr"
            elif kind in ("inner", "horizontal", "vertical"):
                e = (("t" if r > r1 else "") + ("b" if r < r2 else "") if kind != "vertical" else "") \
                    + (("l" if c > c1 else "") + ("r" if c < c2 else "") if kind != "horizontal" else "")
            else:
                e = ("t" if kind in ("outer", "top") and r == r1 else "") + ("b" if kind in ("outer", "bottom") and r == r2 else "") \
                    + ("l" if kind in ("outer", "left") and c == c1 else "") + ("r" if kind in ("outer", "right") and c == c2 else "")
            if e:
                put(r, c, add=e)


def _spread(sh: dict, f: dict, r1: int, c1: int, r2: int, c2: int, log: Optional[set] = None) -> None:
    """A checked, bound format (clean_fmt, _bind) put on every cell of a range; a null value takes that key away."""
    f = dict(f)
    border, memo, fmt = f.pop("border", None), {}, sh["fmt"]
    alone = "colors" in f
    made: dict = {}  # id of a format -> (it, what it becomes): cells that look the same share one, so none is changed in place
    names = [col_name(c) for c in range(c1, c2 + 1)]
    for r in map(str, range(r1 + 1, r2 + 2) if f else ()):
        for name in names:
            k = name + r
            old = fmt.get(k)
            if id(old) not in made:
                new = {**(old or {}), **f}
                if alone:
                    _recolor(sh, new, memo)
                new = {a: b for a, b in new.items() if b is not None}
                made[id(old)] = old, old if new == (old or {}) else new
            new = made[id(old)][1]
            if new is not old:
                if new:
                    fmt[k] = new
                else:
                    fmt.pop(k, None)
                if log is not None:
                    log.add(k)
    if border:
        _apply_border(fmt, border, r1, c1, r2, c2, log)


def _spend(spread: int, r1: int, c1: int, r2: int, c2: int, where: str) -> int:
    """``spread`` and the cells of one more format's range; refused past MAX_SPREAD."""
    spread += (r2 - r1 + 1) * (c2 - c1 + 1)
    if spread > MAX_SPREAD:
        raise SheetError("too_large", f"{where}: the ranges cover more than {MAX_SPREAD} cells in all, counted again where they "
                                      "overlap: give each cell its format once")
    return spread


# ----------------------------------------------------------------------------- conditional formats, merged cells

def _clean_rules(v, where: str) -> list:
    """A sheet's conditional formats: {range, if: "=formula", bg, fg, bold, strike} (the formula
    as written for the range's top-left cell), {range, scale: [low, (mid,) high]} or {range, bar: colour}."""
    if not isinstance(v, list) or len(v) > MAX_RULES:
        raise SheetError("invalid", f"{where}: rules is a list of at most {MAX_RULES} rules")
    out = []
    for i, r in enumerate(v):
        w = f"{where}[{i}]"
        if not isinstance(r, dict):
            raise SheetError("invalid", f"{w}: a rule is {{range, if, bg}}, {{range, scale}} or {{range, bar}}")
        one = {"range": range_name(*parse_range(r.get("range")))}
        if "scale" in r:
            sc = r["scale"]
            if not isinstance(sc, list) or len(sc) not in (2, 3) or not all(isinstance(c, str) and _COLOR.match(c) for c in sc) \
                    or set(r) - {"range", "scale"}:
                raise SheetError("invalid", f"{w}: scale is 2 or 3 colours like [\"#ffffff\", \"#57bb8a\"] (low, mid, high), "
                                            "with range and nothing else")
            one["scale"] = [c.lower() for c in sc]
        elif "bar" in r:
            if not isinstance(r["bar"], str) or not _COLOR.match(r["bar"]) or set(r) - {"range", "bar"}:
                raise SheetError("invalid", f"{w}: bar is a colour like #57bb8a (a bar in each cell, as long as its number), "
                                            "with range and nothing else")
            one["bar"] = r["bar"].lower()
        else:
            f = r.get("if")
            if not _is_formula(f) or len(f) > MAX_RULE:
                raise SheetError("invalid", f"{w}: if is a formula like \"=C3<TODAY()\" (at most {MAX_RULE} characters), "
                                            "written for the range's top-left cell")
            one["if"] = f
            for k, x in r.items():
                if k in ("range", "if") or x is None or x is False:
                    continue
                if k in ("bg", "fg") and isinstance(x, str) and _COLOR.match(x):
                    one[k] = x.lower()
                elif k in ("bold", "strike") and x is True:
                    one[k] = True
                else:
                    raise SheetError("invalid", f"{w}: a rule formats with bg, fg (#rrggbb), bold, strike (true), not {k!r}")
            if len(one) == 2:
                raise SheetError("invalid", f"{w}: a rule needs a format: bg, fg, bold or strike")
        out.append(one)
    return out


def _boxes(sh: dict) -> list:
    return [parse_range(m) for m in sh.get("merges") or ()]


def _merge(sh: dict, rng, extent: _Extent, log: set) -> None:
    """Merge a range into one cell: its top-left cell keeps its content, the others are emptied
    (put in ``log``). Merged cells wholly inside it become part of it."""
    r1, c1, r2, c2 = parse_range(rng, extent)
    if (r1, c1) == (r2, c2):
        raise SheetError("invalid", f"merge needs a range of two or more cells, not {rng!r}")
    keep = []
    for m in sh.get("merges") or ():
        a, b, c, d = parse_range(m)
        if r1 <= a and c1 <= b and c <= r2 and d <= c2:
            continue
        if not (c < r1 or a > r2 or d < c1 or b > c2):
            raise SheetError("invalid", f"{range_name(r1, c1, r2, c2)} cuts across the merged cell {m}: unmerge that first")
        keep.append(m)
    if len(keep) >= MAX_MERGES:
        raise SheetError("too_large", f"a sheet holds at most {MAX_MERGES} merged cells")
    for k in _keys_in(sh["cells"], r1, c1, r2, c2):
        if k != key(r1, c1):
            del sh["cells"][k]
            sh["vals"].pop(k, None)
            log.add(k)
    sh["merges"] = keep + [range_name(r1, c1, r2, c2)]


def _unmerge(sh: dict, rng, extent: _Extent) -> None:
    """Every merged cell that reaches into the range is cells again."""
    r1, c1, r2, c2 = parse_range(rng, extent)
    keep = [m for m, (a, b, c, d) in zip(sh.get("merges") or (), _boxes(sh)) if c < r1 or a > r2 or d < c1 or b > c2]
    if keep:
        sh["merges"] = keep
    else:
        sh.pop("merges", None)


def _check_name(name, where: str) -> str:
    if not isinstance(name, str) or not 1 <= len(name.strip()) <= 40 or _BAD_NAME.search(name):
        raise SheetError("invalid", f"{where}: a sheet name is 1-40 characters, none of [ ] : * ? / \\ ' !")
    return name.strip()


CHART_KINDS = ("bar", "line", "pie", "hbar", "timeline", "board", "kpi", "funnel", "progress", "waterfall", "heatmap", "sparklines")  # chartkinds.js


def _clean_chart(ch, where: str, sh_charts: list) -> dict:
    if not isinstance(ch, dict):
        raise SheetError("invalid", f"{where}: a chart is an object")
    if ch.get("type") not in CHART_KINDS:
        raise SheetError("invalid", f"{where}: chart type is one of {', '.join(CHART_KINDS)}")
    r1, c1, r2, c2 = parse_range(ch.get("range"))
    out = {"id": _chart_id(sh_charts), "type": ch["type"], "range": range_name(r1, c1, r2, c2),
           "title": str(ch.get("title") or "")}
    for side, low, high in (("w", 200, 1600), ("h", 120, 1200)):
        if ch.get(side) is not None:
            if isinstance(ch[side], bool) or not isinstance(ch[side], (int, float)):
                raise SheetError("invalid", f"{where}: {side} is the chart's size in px ({low}-{high})")
            out[side] = int(min(high, max(low, ch[side])))
    if ch.get("at"):
        p = parse_key(str(ch["at"]).replace("$", ""))
        if not p or p[0] >= MAX_ROWS or p[1] >= MAX_COLS:
            raise SheetError("invalid", f"{where}: at is a cell like F2")
        out["at"] = key(*p)
    else:
        out["at"] = key(r1, min(c2 + 2, MAX_COLS - 1))
    return out


def chart_box(sh: dict, at: str, w: int = CHART_W, h: int = CHART_H) -> tuple:
    """The cells a chart anchored at ``at`` covers: (r1, c1, r2, c2), from its card's size and the columns' widths."""
    r, c = parse_key(at) or (0, 0)
    x, c2 = 0, c
    while c2 < MAX_COLS and x < w + 8:
        x += min(800, max(24, sh["cols"].get(col_name(c2)) or COL_W))
        c2 += 1
    return r, c, r - (-(h + 8) // CHART_ROW) - 1, c2 - 1


def _place_chart(sh: dict, new: dict) -> str:
    """The new chart's ``at``, or the nearest anchor from it where the chart covers no other chart: below one before beside it."""
    def size(ch):
        return ch.get("w", CHART_W), ch.get("h", CHART_H)
    at, boxes = new["at"], [chart_box(sh, ch["at"], *size(ch)) for ch in sh["charts"]]
    r0, c0 = parse_key(at)
    todo, seen = [(r0, c0)], set()
    while todo:
        todo.sort(key=lambda p: (p[0] - r0) + 4 * (p[1] - c0), reverse=True)  # a column is about four rows wide
        p = todo.pop()
        if p in seen:
            continue
        seen.add(p)
        b = chart_box(sh, key(*p), *size(new))
        hits = [x for x in boxes if b[0] <= x[2] and x[0] <= b[2] and b[1] <= x[3] and x[1] <= b[3]]
        if not hits:
            return key(*p)
        for x in hits:
            for q in ((x[2] + 1, p[1]), (p[0], x[3] + 1)):
                if q[0] + b[2] - b[0] < MAX_ROWS and q[1] < MAX_COLS:
                    todo.append(q)
    return at


MAX_VIEWS, MAX_VIEW_NAME = 30, 60  # saved views of a sheet, characters of a view's name
LOOK_KEYS = ("heights", "hidden", "gridlines", "view", "views", "system", "format", "groups", "hidden_sheet", "names", "tables", "protect")
FILTER_OPS = ("is", "isnt", "has", "hasnt", "starts", "ends", "blank", "nblank", "gt", "ge", "lt", "le", "before", "after", "dup", "err",
              "true", "false")


def _bands(v, axis: str, where: str) -> list:
    """["3:5", "8"] (rows) or ["C:D"] (columns), each checked and written as first:last, neighbours as one."""
    out = []
    for a, b in sorted(_band(x, axis) for x in v) if isinstance(v, list) and len(v) <= MAX_ROWS else ():
        if out and a <= out[-1][1] + 1:
            out[-1][1] = max(out[-1][1], b)
        else:
            out.append([a, b])
    if not isinstance(v, list) or len(v) > MAX_ROWS or len(out) > MAX_BANDS:
        raise SheetError("invalid", f"{where}: a list of at most {MAX_BANDS} like {['3:5'] if axis == 'row' else ['C:D']}")
    return [_band_name(axis, a, b) for a, b in out]


def _band(text, axis: str) -> tuple:
    ends = str(text).replace("$", "").split(":")
    if axis == "row":
        got = [int(x) - 1 for x in ends if re.fullmatch(r"[1-9][0-9]{0,6}", x)]
    else:
        got = [col_index(x.upper()) for x in ends if re.fullmatch(r"[A-Za-z]{1,3}", x)]
    if len(got) != len(ends) or len(got) > 2 or max(got) >= (MAX_ROWS if axis == "row" else MAX_COLS):
        raise SheetError("invalid", f"{text!r} is not {'rows like 3:5' if axis == 'row' else 'columns like C:D'}")
    return min(got), max(got)


def _band_name(axis: str, a: int, b: int) -> str:
    return f"{a + 1}:{b + 1}" if axis == "row" else f"{col_name(a)}:{col_name(b)}"


def _clean_view(v, where: str) -> dict:
    """What the sheet opens with for everyone: {filter: [{col, values?, conds?: [{op, val}]}], sort: [{col, desc}]}."""
    if not isinstance(v, dict) or set(v) - {"filter", "sort"}:
        raise SheetError("invalid", f"{where}: view is {{filter: [{{col, values}}], sort: [{{col, desc}}]}}, or null for none")
    out = {}
    for i, f in enumerate(_list(v, "filter", where)):
        w = f"{where}.filter[{i}]"
        if not isinstance(f, dict):
            raise SheetError("invalid", f"{w}: {{col, values: [...]}} or {{col, conds: [{{op, val}}]}}")
        one = {"col": col_name(_col_at(f.get("col"), w + ".col"))}
        if isinstance(f.get("values"), list):
            one["values"] = [str(x) for x in f["values"]]
        conds = _list(f, "conds", w)
        if any(not isinstance(c, dict) or c.get("op") not in FILTER_OPS for c in conds):
            raise SheetError("invalid", f"{w}: a condition's op is one of {', '.join(FILTER_OPS)}")
        if conds:
            one["conds"] = [{"op": c["op"], "val": str(c.get("val") or "")} for c in conds]
        if len(one) == 1:
            raise SheetError("invalid", f"{w}: values (the ones shown) or conds")
        out.setdefault("filter", []).append(one)
    for i, k in enumerate(_list(v, "sort", where)):
        if not isinstance(k, dict):
            raise SheetError("invalid", f"{where}.sort[{i}]: {{col, desc}}")
        out.setdefault("sort", []).append({"col": col_name(_col_at(k.get("col"), f"{where}.sort[{i}].col")), "desc": bool(k.get("desc"))})
    return out


def _clean_views(v, had: dict, where: str) -> dict:
    """The saved views {name: view} after a patch of them: the ones not named stay, null takes one away."""
    if not isinstance(v, dict):
        raise SheetError("invalid", f"{where}: an object, by name")
    out = dict(had)
    for name, view in v.items():
        if view is None:
            out.pop(name, None)
        elif name != name.strip() or not 0 < len(name) <= MAX_VIEW_NAME:
            raise SheetError("invalid", f"{where}: a view's name is 1-{MAX_VIEW_NAME} characters, no space at its ends")
        else:
            out[name] = _clean_view(view, f"{where}.{name}")
    if len(out) > MAX_VIEWS:
        raise SheetError("invalid", f"{where}: at most {MAX_VIEWS} views on a sheet")
    return out


def _clean_groups(v, where: str) -> dict:
    """{rows: [{at: "5:8", closed}], cols: [{at: "C:D"}]}: outline groups, one inside another or apart."""
    if not isinstance(v, dict) or set(v) - {"rows", "cols"}:
        raise SheetError("invalid", f"{where}: {{rows: [{{\"at\": \"5:8\", \"closed\": true}}], cols: [...]}}")
    out = {}
    for name, axis in (("rows", "row"), ("cols", "col")):
        spans, given = {}, _list(v, name, where)
        if len(given) > MAX_BANDS:
            raise SheetError("too_large", f"{where}.{name}: at most {MAX_BANDS} groups")
        for g in given:
            g = g if isinstance(g, dict) else {"at": g}
            spans[_band(g.get("at"), axis)] = bool(g.get("closed"))
        for a, b in spans:
            if any(a < c <= b < d for c, d in spans):
                raise SheetError("invalid", f"{where}: {_band_name(axis, a, b)} cuts across another group")
        if spans:
            out[name] = [{"at": _band_name(axis, a, b), **({"closed": True} if spans[a, b] else {})} for a, b in sorted(spans)]
    return out


def _clean_protect(v, where: str):
    """True: the whole sheet; or the ranges, each once."""
    if isinstance(v, bool):
        return v or None
    if not isinstance(v, list) or len(v) > 100:
        raise SheetError("invalid", f"{where}: true (the whole sheet) or ranges like [\"D2:D9\"]")
    return list(dict.fromkeys(range_name(*parse_range(x)) for x in v)) or None


def _good_name(name: str, where: str) -> str:
    if not _GOOD_NAME.fullmatch(name) or parse_key(name) or re.fullmatch(r"true|false|r|c", name, re.I):
        raise SheetError("invalid", f"{where}: {name!r} is no name: letters, digits and _, not starting with a digit, not like a cell (B2)")
    return name


def _clean_named(k: str, name: str, v, where: str):
    """A named range's "B2:B14", or a table's {range, total}."""
    _good_name(name, where)
    if k == "names":
        return range_name(*parse_range(v))
    if not isinstance(v, dict) or set(v) - {"range", "total"}:
        raise SheetError("invalid", f"{where}.{name}: {{\"range\": \"A1:F14\", \"total\": true}} (its first row is the header; total: its last row holds the totals)")
    r1, c1, r2, c2 = parse_range(v.get("range"))
    if r2 - r1 < (2 if v.get("total") else 1):
        raise SheetError("invalid", f"{where}.{name}: a table has a header row and at least one row of data")
    return {"range": range_name(r1, c1, r2, c2), **({"total": True} if v.get("total") else {})}


def _check_names(st: dict) -> None:
    """Names are the workbook's: each used once; tables do not overlap; one sheet stays in view."""
    seen = set()
    for sh in st["sheets"]:
        look = sh.get("look") or {}
        for name in (*(look.get("names") or {}), *(look.get("tables") or {})):
            if name.casefold() in seen:
                raise SheetError("invalid", f"the name {name!r} is taken in this workbook")
            seen.add(name.casefold())
        boxes = [(name, parse_range(t["range"])) for name, t in (look.get("tables") or {}).items()]
        for i, (name, a) in enumerate(boxes):
            for other, b in boxes[:i]:
                if _meet(a, b):
                    raise SheetError("invalid", f"the table {name!r} would overlap {other!r}")
    if all((sh.get("look") or {}).get("hidden_sheet") for sh in st["sheets"]):
        raise SheetError("invalid", "a workbook keeps at least one sheet in view")


def _meet(a: tuple, b: tuple) -> bool:
    return a[0] <= b[2] and b[0] <= a[2] and a[1] <= b[3] and b[1] <= a[3]


def _set_look(sh: dict, patch: dict, where: str) -> None:
    """How a sheet is shown: ``heights`` ({row: px}, null: as usual; the rows not named stay), ``hidden`` ({rows: ["3:5"],
    cols: ["C:D"]}), ``gridlines`` (false: none), ``view`` (_clean_view), ``views`` (the saved ones, by name: _clean_views), ``system`` (a design-system artifact's id), ``format`` (what
    cells without a format of their own look like), ``groups`` (_clean_groups), ``hidden_sheet``, ``names`` and ``tables`` (by name,
    as heights: the ones not named stay) and ``protect`` (_clean_protect); each given one replaces what was there, null takes it away."""
    unknown = set(patch) - set(LOOK_KEYS)
    if unknown or not patch:
        raise SheetError("invalid", f"{where}: takes {', '.join(LOOK_KEYS)}" + (f", not {', '.join(sorted(unknown))}" if unknown else ""))
    look = dict(sh.get("look") or {})
    for k, v in patch.items():
        w = f"{where}.{k}"
        if v is None:
            new = None
        elif k == "heights":
            if not isinstance(v, dict):
                raise SheetError("invalid", f"{w}: like {{\"5\": 40}}")
            new = dict(look.get(k) or {})
            for row, px in v.items():
                name = str(_band(row, "row")[0] + 1)
                if px is None:
                    new.pop(name, None)
                elif isinstance(px, bool) or not isinstance(px, (int, float)):
                    raise SheetError("invalid", f"{w}: a row's height is in px (16-400)")
                else:
                    new[name] = int(min(400, max(16, px)))
        elif k == "hidden":
            if not isinstance(v, dict) or set(v) - {"rows", "cols"}:
                raise SheetError("invalid", f"{w}: {{rows: [\"3:5\"], cols: [\"C:D\"]}}")
            new = {name: got for name, axis in (("rows", "row"), ("cols", "col")) if (got := _bands(v.get(name) or [], axis, w))}
        elif k in ("gridlines", "hidden_sheet"):
            if not isinstance(v, bool):
                raise SheetError("invalid", f"{w}: true or false")
            new = v if v == (k == "hidden_sheet") else None
        elif k == "format":
            new = clean_fmt(v, w)
            if set(new) & {"options", "colors", "check", "border", "link"}:
                raise SheetError("invalid", f"{w}: text and number formats, alignment and colours only")
        elif k == "groups":
            new = _clean_groups(v, w)
        elif k == "protect":
            new = _clean_protect(v, w)
        elif k in ("names", "tables"):
            if not isinstance(v, dict):
                raise SheetError("invalid", f"{w}: an object, by name")
            new = dict(look.get(k) or {})
            for name, one in v.items():
                if one is None:
                    new.pop(name, None)
                else:
                    new[name] = _clean_named(k, name, one, w)
        elif k == "view":
            new = _clean_view(v, w)
        elif k == "views":
            new = _clean_views(v, look.get(k) or {}, w)
        else:
            if not isinstance(v, str) or (store.peek_meta(v) or {}).get("type") != "design-system":
                raise SheetError("invalid", f"{w}: the id of a design-system artifact, or null for none")
            new = v
        if new is None or new == {}:
            look.pop(k, None)
        else:
            look[k] = new
    if look:
        sh["look"] = look
    else:
        sh.pop("look", None)


def _moved_range(rng: str, m: dict) -> Optional[str]:
    b, i = list(parse_range(rng)), 0 if m["axis"] == "row" else 1
    last = (MAX_ROWS if i == 0 else MAX_COLS) - 1
    got = _span(b[i], b[i + 2], m)
    if not got or got[0] > last:
        return None
    b[i], b[i + 2] = got[0], min(got[1], last)
    return range_name(*b)


def _moved_view(view: dict, m: dict) -> dict:
    """A view's columns after columns moved; one that went takes its filter and sort along."""
    moved = {part: [{**x, "col": col_name(to)} for x in items
                    if (to := _shift_one(col_index(x["col"]), m)) is not None and to < MAX_COLS] for part, items in view.items()}
    return {part: items for part, items in moved.items() if items}


def _move_look(look: dict, m: dict) -> dict:
    """What a look op names, after rows or columns moved (see _mover); a sort leaves it."""
    if m["axis"] == "sort":
        return look
    out, axis = dict(look), m["axis"]
    if out.get("heights") and axis == "row":
        out["heights"] = {str(to + 1): px for row, px in out["heights"].items()
                          if (to := _shift_one(int(row) - 1, m)) is not None and to < MAX_ROWS}
    name = axis + "s"
    if (out.get("hidden") or {}).get(name):
        spans = [_span(*_band(x, axis), m) for x in out["hidden"][name]]
        last = (MAX_ROWS if axis == "row" else MAX_COLS) - 1
        kept = [_band_name(axis, x[0], min(x[1], last)) for x in spans if x and x[0] <= last]
        out["hidden"] = {k: v for k, v in {**out["hidden"], name: kept}.items() if v}
    if (out.get("groups") or {}).get(name):
        kept = [{**g, "at": _band_name(axis, x[0], min(x[1], last))} for g in out["groups"][name]
                if (x := _span(*_band(g["at"], axis), m)) and x[0] <= (last := (MAX_ROWS if axis == "row" else MAX_COLS) - 1)]
        out["groups"] = {k: v for k, v in {**out["groups"], name: kept}.items() if v}
    if isinstance(out.get("protect"), list):
        out["protect"] = [x for x in (_moved_range(x, m) for x in out["protect"]) if x]
    if out.get("names"):
        out["names"] = {k: x for k, v in out["names"].items() if (x := v and _moved_range(v, m)) or v is None}
    if out.get("tables"):
        out["tables"] = {k: v and {**v, "range": x} for k, v in out["tables"].items() if v is None or (x := _moved_range(v["range"], m))}
    if out.get("view") and axis == "col":
        out["view"] = _moved_view(out["view"], m)
    if out.get("views") and axis == "col":
        out["views"] = {name: view and _moved_view(view, m) for name, view in out["views"].items()}
    return out


def _chart_id(charts: list) -> str:
    n = 1
    have = {c.get("id") for c in charts}
    while f"c{n}" in have:
        n += 1
    return f"c{n}"


def _new_id() -> str:
    return "s" + secrets.token_hex(3)


def sheet_from_spec(spec, where: str, taken: list, unspread: Optional[list] = None) -> dict:
    """One sheet of sheet.json (or an add_sheet op) as live state. ``unspread``: of a file stored before MAX_SPREAD was,
    takes a note of the formats past it, which are left out; without it they are refused."""
    if not isinstance(spec, dict):
        raise SheetError("invalid", f"{where}: a sheet is an object with name and rows")
    name = _check_name(spec.get("name"), where + ".name")
    if name.casefold() in (t.casefold() for t in taken):
        raise SheetError("invalid", f"{where}: two sheets are named {name!r}")
    rows = spec.get("rows")
    rows = [] if rows is None else rows
    if not isinstance(rows, list):
        raise SheetError("invalid", f"{where}.rows: a list of rows, each a list of cells")
    if len(rows) > MAX_ROWS:
        raise SheetError("too_large", f"{where}: at most {MAX_ROWS} rows")
    cells = {}
    for r, row in enumerate(rows):
        if row is None:
            continue
        if not isinstance(row, list):
            raise SheetError("invalid", f"{where}.rows[{r}]: a row is a list of cells")
        if len(row) > MAX_COLS:
            raise SheetError("too_large", f"{where}.rows[{r}]: at most {MAX_COLS} columns")
        for c, v in enumerate(row):
            v = _value(v, f"{where}.rows[{r}][{c}]")
            if v is not None and v != "":
                cells[key(r, c)] = v
    sh = {"id": _new_id(), "name": name, "rev": 1, "cells": cells, "fmt": {}, "vals": {}, "cols": {},
          "freeze": {"rows": 0, "cols": 0}, "charts": [], "vals_at": 0}
    extent, spread = _Extent(sh), 0
    nr, nc = used(sh)
    formats = spec.get("formats") or {}
    if not isinstance(formats, dict):
        raise SheetError("invalid", f"{where}.formats: an object of range -> format")
    boxes, past = {}, []
    for rng in formats:
        r1, c1, r2, c2 = parse_range(rng, (nr, nc))
        box = r1, c1, min(r2, max(nr, r1 + 1) + FMT_PAD - 1, MAX_ROWS - 1), c2
        try:
            spread = _spend(spread, *box, where + ".formats")
        except SheetError:
            if unspread is None:
                raise
            past.append(rng)
            continue
        boxes[rng] = box
    if past:
        unspread.append(f"{name}: {len(past)} of {len(formats)} formats, from {past[0]} on (they cover too many cells); every value is there")
    for rng, box in boxes.items():
        _spread(sh, _bind(sh, clean_fmt(formats[rng], f"{where}.formats[{rng!r}]")), *box)
    for m in _list(spec, "merges", where):
        emptied: set = set()
        _merge(sh, m, extent, emptied)
        extent.update(emptied)
    if spec.get("rules"):
        sh["rules"] = _clean_rules(spec["rules"], where + ".rules")
    cols = spec.get("cols") or {}
    if not isinstance(cols, dict):
        raise SheetError("invalid", f"{where}.cols: an object like {{\"A\": 180}}")
    for k, w in cols.items():
        if not re.fullmatch(r"[A-Za-z]{1,3}", str(k)) or col_index(str(k)) >= MAX_COLS \
                or isinstance(w, bool) or not isinstance(w, (int, float)):
            raise SheetError("invalid", f"{where}.cols: column letter -> width in px, like {{\"A\": 180}}")
        sh["cols"][str(k).upper()] = int(min(800, max(40, w)))
    fr = spec.get("freeze") or {}
    if not isinstance(fr, dict):
        raise SheetError("invalid", f"{where}.freeze: like {{\"rows\": 1, \"cols\": 0}}")
    sh["freeze"] = _clean_freeze(fr.get("rows"), fr.get("cols"), where + ".freeze")
    if spec.get("look"):
        if not isinstance(spec["look"], dict):
            raise SheetError("invalid", f"{where}.look: an object with {', '.join(LOOK_KEYS)}")
        _set_look(sh, spec["look"], where + ".look")
    charts = spec.get("charts") or []
    if not isinstance(charts, list) or len(charts) > MAX_CHARTS:
        raise SheetError("invalid", f"{where}.charts: a list of at most {MAX_CHARTS} charts")
    for i, ch in enumerate(charts):
        ch = _clean_chart(ch, f"{where}.charts[{i}]", sh["charts"])
        ch["at"] = _place_chart(sh, ch)  # never over another chart, as an added one (V6l: two at F2, one hidden)
        sh["charts"].append(ch)
    return sh


def _list(spec: dict, name: str, where: str) -> list:
    v = spec.get(name) or []
    if not isinstance(v, list):
        raise SheetError("invalid", f"{where}.{name}: a list")
    return v


def _clean_freeze(rows, cols, where: str) -> dict:
    out = {}
    for k, v in (("rows", rows), ("cols", cols)):
        v = 0 if v is None else v
        if isinstance(v, bool) or not isinstance(v, int) or not 0 <= v <= (MAX_ROWS if k == "rows" else MAX_COLS):
            raise SheetError("invalid", f"{where}: {k} is a count of {k} to keep in view")
        out[k] = v
    return out


def from_spec(spec, unspread: Optional[list] = None) -> list:
    """sheet.json as live sheets; SheetError with what is wrong. ``unspread``: see sheet_from_spec."""
    if not isinstance(spec, dict) or not isinstance(spec.get("sheets"), list) or not spec["sheets"]:
        raise SheetError("invalid", 'sheet.json: {"title": ..., "sheets": [{"name": ..., "rows": [[...]]}]}')
    if len(spec["sheets"]) > MAX_SHEETS:
        raise SheetError("too_large", f"sheet.json: at most {MAX_SHEETS} sheets")
    out = []
    for i, s in enumerate(spec["sheets"]):
        out.append(sheet_from_spec(s, f"sheets[{i}]", [x["name"] for x in out], unspread))
    _check_names({"sheets": out})
    return out


def check_file(path: Path) -> None:
    """Publish-time check of a sheet's sheet.json (ValueError with what is wrong)."""
    try:
        spec = json.loads(Path(path).read_text(encoding="utf-8-sig"))
    except FileNotFoundError:
        return  # the store says the entry file is missing
    except (ValueError, UnicodeDecodeError) as e:
        raise ValueError(f"sheet.json is not valid JSON: {e}")
    try:
        from_spec(spec)
    except SheetError as e:
        raise ValueError(e.message if e.message.startswith("sheet.json") else "sheet.json: " + e.message)


# ----------------------------------------------------------------------------- state

_CACHE: dict = {}  # aid -> ((mtime_ns, size, inode), state): a big workbook is parsed once, not on every read;
# at most store.STATES_KEPT, the least recently used dropped first


def _state_path(aid: str) -> Path:
    return store._dir(aid) / "sheet" / "state.json"


def _fresh(aid: str, meta: dict) -> dict:
    sheets, left_out, unspread = None, None, []
    try:
        spec = json.loads(store.read_file(aid, "sheet.json").decode("utf-8-sig"))
        sheets, left_out = from_spec(spec, unspread), spec.get("left_out")
    except (FileNotFoundError, ValueError, UnicodeDecodeError, SheetError):
        pass
    if not sheets:
        sheets = [sheet_from_spec({"name": "Sheet1", "rows": []}, "sheets[0]", [])]
    return {"version": meta["versions"][-1]["n"], "updated": time.time(), "hermes_at": time.time(),
            "edits": 0, "log": [], "seq": 0, "snaps": [], "books": [], "windows": {}, "sheets": sheets,
            **({"left_out": left_out} if left_out else {}), **({"formats_left_out": unspread} if unspread else {})}


def _kept_state(aid: str) -> tuple:
    """(its meta, the state on disk; None: none, or of another version)."""
    meta = store.get_meta(aid)
    if not meta or meta.get("type") != "sheet":
        raise SheetError("absent", "not a sheet")
    p = _state_path(aid)
    stamp = _stamp(p)
    if stamp[0] is None:
        return meta, None
    hit = _CACHE.get(aid)
    st = hit[1] if hit and hit[0] == stamp else _read_state(p)
    if st is None or st.get("version") != meta["versions"][-1]["n"]:
        return meta, None
    store._cache_put(_CACHE, store.STATES_KEPT, aid, stamp, st)  # (a hit too: it goes last)
    return meta, st


def load(aid: str) -> dict:
    with _LOCK:
        meta, st = _kept_state(aid)
        if st is None or "snaps" not in st:
            with store._meta_lock():
                meta, st = _kept_state(aid)  # another process may have made it meanwhile
                if st is None:
                    _drop_journal(_state_path(aid))  # the edits of what is replaced: never played over the new state
                    st = _fresh(aid, meta)
                    _save(aid, st)
                elif "snaps" not in st:
                    _split_history(aid, st)
        st.setdefault("books", [])  # a plugin before 0.21 kept each sheet's states on their own
        return st


@contextmanager
def _writing(aid: str):
    """The locks for a change of the workbook's state (their order: store._meta_lock): load it inside. On any error the
    state in memory (perhaps half changed) is dropped, and the next load reads the files again."""
    with _LOCK, store._meta_lock():
        try:
            yield
        except BaseException:
            _CACHE.pop(aid, None)
            raise


# An edit costs what changed: it is appended to edits.jsonl (one JSON record a line, fsynced, and the same line in
# edits.jsonl.bak), and state.json, written whole, takes them all in once they pass JOURNAL_MAX. Records are numbered:
# those state.json already holds are skipped, and a line cut short by a crash (never answered) is no JSON.
JOURNAL_MAX = 256 * 1024
_CELL_MAPS = ("cells", "fmt", "vals")


def _journals(p: Path) -> tuple:
    return p.with_name("edits.jsonl"), p.with_name("edits.jsonl.bak")


def _drop_journal(p: Path) -> None:
    for j in _journals(p):
        try:
            j.unlink(missing_ok=True)
        except OSError:  # held open by another program: its records are older than state.json, so skipped
            logger.warning("could not remove %s", j, exc_info=True)


def _stamp(p: Path) -> tuple:
    out = []
    for f in (p, _journals(p)[0]):
        try:
            s = f.stat()
            out.append((s.st_mtime_ns, s.st_size, s.st_ino))
        except FileNotFoundError:
            out.append(None)
    return tuple(out)


def _records(journal: Path) -> list:
    try:
        lines = journal.read_bytes().split(b"\n")
    except OSError:
        return []
    out = []
    for line in lines:
        try:
            out.append(json.loads(line))
        except ValueError:
            continue  # blank, or cut short
    return out


def _read_state(p: Path) -> Optional[dict]:
    st = store.load_state(p)
    if st is not None:
        for rec in max((_records(j) for j in _journals(p)), key=len):
            if rec["seq"] == st.get("seq", 0) + 1:
                _replay(st, rec)
            elif rec["seq"] > st.get("seq", 0):
                logger.warning("%s: edits missing before record %s", p, rec["seq"])
                break
    return st


def _replay(st: dict, rec: dict) -> None:
    st["seq"] = rec["seq"]
    sh = next((s for s in st["sheets"] if s["id"] == rec["head"]["id"]), None)
    if sh is None:  # two processes wrote at once (before edits took store._meta_lock): the rest of the workbook opens
        logger.warning("an edit of the sheet %s, which is gone, is left out", rec["head"]["id"])
        return
    st.update(rec["top"])
    if "log" in rec:
        _log(st, rec["log"])
    for name in _CELL_MAPS:
        for k, v in rec[name].items():
            if v is None:
                sh[name].pop(k, None)
            else:
                sh[name][k] = v
    if rec.get("whole"):
        for k in [k for k in sh if k not in _CELL_MAPS and k not in rec["head"]]:
            del sh[k]
    sh.update(rec["head"])


def _append(aid: str, st: dict, sh: dict, keys, *, whole: bool, entry: Optional[dict] = None, snaps: bool = False,
            durable: bool = True) -> None:
    """Keep an edit of the cells ``keys`` of one sheet; ``whole``: of the sheet's other settings too."""
    p = _state_path(aid)
    journal, copy_ = _journals(p)
    try:
        full = journal.stat().st_size > JOURNAL_MAX
    except FileNotFoundError:
        full = False
    if full:
        return _save(aid, st)
    st["updated"], st["seq"] = time.time(), st.get("seq", 0) + 1
    head = {k: v for k, v in sh.items() if k not in _CELL_MAPS} if whole else {k: sh[k] for k in ("id", "rev", "vals_at") if k in sh}
    rec = {"seq": st["seq"], "top": {k: st[k] for k in ("updated", "hermes_at", "edits", "windows")}, "head": head,
           **{name: {k: sh[name].get(k) for k in keys} for name in _CELL_MAPS}}
    if whole:
        rec["whole"] = True
    if snaps:
        rec["top"].update(snaps=st["snaps"], books=st["books"])
    if entry:
        rec["log"] = entry
    line = b"\n" + json.dumps(rec, ensure_ascii=False, separators=(",", ":")).encode("utf-8") + b"\n"
    for j in (journal, copy_):
        with open(j, "ab") as f:
            f.write(line)
            if durable:
                f.flush()
                os.fsync(f.fileno())
    os.utime(p)  # who watches state.json alone (a refused tool call's fingerprint) sees that the sheet changed
    store._cache_put(_CACHE, store.STATES_KEPT, aid, _stamp(p), st)


def _save(aid: str, st: dict) -> None:
    p = _state_path(aid)
    p.parent.mkdir(parents=True, exist_ok=True)
    st["updated"] = time.time()
    store.write_atomic(p, json.dumps(st, ensure_ascii=False, separators=(",", ":")), backup=True)
    _drop_journal(p)
    store._cache_put(_CACHE, store.STATES_KEPT, aid, _stamp(p), st)


MAX_MOVES_KEPT = 30  # log entries that keep how they moved rows or columns (a sort's order can be long)


def _log(st: dict, entry: dict) -> None:
    st["log"].append(entry)
    del st["log"][:-MAX_LOG]
    moved = [e for e in st["log"] if "moves" in e]
    for e in moved[:-MAX_MOVES_KEPT]:
        del e["moves"]
        e["struct"] = True  # a sort too: where its cells went is no longer known


def _sheet(st: dict, sheet: Optional[str]) -> dict:
    if not sheet:
        return st["sheets"][0]
    for s in st["sheets"]:
        if s["id"] == sheet:
            return s
    for s in st["sheets"]:
        if s["name"].casefold() == str(sheet).casefold():
            return s
    raise SheetError("absent", f"no sheet {sheet!r} (the sheets there are in sheets)",  # their names: data
                     sheets=[{"id": s["id"], "name": s["name"]} for s in st["sheets"]][:50])


def overview(st: dict) -> list:
    out = []
    for s in st["sheets"]:
        nr, nc, _ = _facts(s)
        out.append({"id": s["id"], "name": s["name"], "rev": s["rev"], "rows": nr, "cols": nc,
                    **({"hidden": True} if (s.get("look") or {}).get("hidden_sheet") else {})})
    return out


_FACTS: dict = {}  # (sheet id, rev, cells) -> (rows, cols, whether it holds a formula): every poll asks for them


def _facts(sh: dict) -> tuple:
    k = (sh["id"], sh["rev"], len(sh["cells"]), len(sh["vals"]))
    if k not in _FACTS:
        if len(_FACTS) > 200:
            _FACTS.clear()
        _FACTS[k] = (*used(sh), any(_is_formula(v) for v in sh["cells"].values()))
    return _FACTS[k]


def outline(aid: str) -> dict:
    """What a just-published sheet hands Hermes: each sheet's id, name and rev."""
    st = load(aid)
    return {"sheets": [{"id": s["id"], "name": s["name"], "rev": s["rev"]} for s in st["sheets"]],
            **({"left_out": st["left_out"]} if st.get("left_out") else {})}  # of a workbook file: see xlsx_in


def _stale(st: dict, sh: dict) -> bool:
    """Formula values not computed since Hermes last changed the workbook: the open page computes
    them, and a read by Hermes does when no page has (calc.refresh)."""
    return st.get("hermes_at", 0) > sh.get("vals_at", 0) and _facts(sh)[2]


def _grid(sh: dict, r1: int, c1: int, r2: int, c2: int) -> list:
    """Raw values of a block, trailing empty cells and rows trimmed."""
    if r2 < r1 or c2 < c1:
        return []
    h, w = r2 - r1 + 1, c2 - c1 + 1
    cells = sh["cells"]
    rows = [None] * h
    if h * w <= len(cells) * 4:
        for i in range(h):
            row = [cells.get(key(r1 + i, c1 + j)) for j in range(w)]
            rows[i] = row
    else:
        for k, v in cells.items():
            r, c = parse_key(k)
            if r1 <= r <= r2 and c1 <= c <= c2:
                if rows[r - r1] is None:
                    rows[r - r1] = [None] * w
                rows[r - r1][c - c1] = v
    out = []
    for row in rows:
        row = row or []
        while row and row[-1] is None:
            row.pop()
        out.append(row)
    while out and not out[-1]:
        out.pop()
    return out


def _inside(m: dict, r1: int, c1: int, r2: int, c2: int) -> dict:
    out = {}
    for k, v in m.items():
        r, c = parse_key(k)
        if r1 <= r <= r2 and c1 <= c <= c2:
            out[k] = v
    return out


def _fit(sh: dict, r1: int, c1: int, r2: int, c2: int, room: int) -> tuple:
    """The last row and column of the block that ``room`` characters hold: whole rows, or a part of the first one."""
    used_up = empty = 0  # empty cells count once a filled one follows: _grid trims the last ones
    for r in range(r1, r2 + 1):
        for c in range(c1, c2 + 1):
            k = key(r, c)
            if k not in sh["cells"]:
                empty += len("null,")
                if k in sh["vals"]:  # of a pivot table
                    used_up += len(k) + len(json.dumps(sh["vals"][k], ensure_ascii=False)) + 4
                    if used_up > room:
                        return (r1, max(c1, c - 1)) if r == r1 else (r - 1, c2)
                continue
            used_up += empty + len(json.dumps(sh["cells"][k], ensure_ascii=False)) + 1
            empty = 0
            if k in sh["vals"]:
                used_up += len(k) + len(json.dumps(sh["vals"][k], ensure_ascii=False)) + 4
            if used_up > room:
                return (r1, max(c1, c - 1)) if r == r1 else (r - 1, c2)
        used_up, empty = used_up + len("[],"), 0
    return r2, c2


def _view(st: dict, sh: dict, rng: Optional[str], agent: bool, full: bool, extent: Optional[tuple] = None,
          room: Optional[int] = None) -> dict:
    """The cells of a range. ``agent``: at most AGENT_ROWS x AGENT_COLS, and what ``room`` characters hold."""
    nr, nc = extent or used(sh)
    if rng:
        r1, c1, r2, c2 = parse_range(rng, (nr, nc))
    else:
        r1, c1, r2, c2 = 0, 0, max(nr, 1) - 1, max(nc, 1) - 1
    out = {}
    if agent:
        asked = (r2, c2)
        r2, c2 = min(r2, r1 + AGENT_ROWS - 1), min(c2, c1 + AGENT_COLS - 1)
        r2, c2 = _fit(sh, r1, c1, r2, c2, parts.READ_MAX - READ_REST if room is None else room)
        if (r2, c2) != asked:
            out["more"] = f"{range_name(r1, c1, *asked)} is larger: pass range"
    out["range"] = range_name(r1, c1, r2, c2)
    out["rows"] = _grid(sh, r1, c1, r2, c2)
    out["values"] = _inside(sh["vals"], r1, c1, r2, c2)
    out["stale"] = _stale(st, sh)
    if full:
        out["fmt"] = _inside(sh["fmt"], r1, c1, r2, c2) if rng else sh["fmt"]
        out["cols"], out["freeze"], out["charts"] = sh["cols"], sh["freeze"], sh["charts"]
        out["rules"], out["merges"], out["look"] = sh.get("rules") or [], sh.get("merges") or [], sh.get("look") or {}
    return out


def left(st: dict) -> int:
    """Whole seconds until Hermes no longer counts as at work in the workbook (0: not now)."""
    return max(0, math.ceil(ACTIVE_SECS - (time.time() - st.get("hermes_at", 0))))


def ago(st: dict) -> float:
    """Seconds since Hermes last changed it (publishing included): the page tells from it whether that change
    came in the run now in flight (kit.hermesWork), so its "Hermes is working" ends with the run."""
    return round(max(0.0, time.time() - st.get("hermes_at", 0)), 1)


def read(aid: str, sheet: Optional[str] = None, range: Optional[str] = None, *, since_rev: Optional[int] = None,
         search: Optional[str] = None, agent: bool = False) -> dict:
    """A sheet's cells (2D, from the range's top-left), or what changed since ``since_rev``, or the
    cells holding ``search``. ``agent``: capped at 200 rows x 30 columns and parts.READ_MAX characters, with
    the dropdowns (``lists``) and _extras there; else the page's read, which also carries fmt, cols, freeze and charts, and before it the formula values nobody computed since
    Hermes' last change are computed and kept (no page needed; ``stale`` stays true if that fails)."""
    if range and "!" in str(range) and not sheet:
        sheet = str(range).rsplit("!", 1)[0].strip("'").replace("''", "'")
    with _LOCK:
        st = load(aid)
        sh = _sheet(st, sheet)
        if agent and _stale(st, sh):
            st = _calculate_and_keep(aid, st)
            sh = _sheet(st, sheet)
    out = {"sheet": sh["id"], "name": sh["name"], "rev": sh["rev"], "edits": st.get("edits", 0),
           "hermes_active": time.time() - st.get("hermes_at", 0) < ACTIVE_SECS, "sheets": overview(st)}
    if not agent:  # the page hides its pill on its own when these run out
        out["hermes_left"], out["hermes_ago"] = left(st), ago(st)
    if since_rev is not None:
        since = int(since_rev)
        mine = [e for e in st["log"] if e["sheet"] == sh["id"]]
        newer = [e for e in mine if e["rev"] > since]
        oldest = min((e["rev"] for e in mine), default=None)
        lost = since < sh["rev"] and (oldest is None or oldest > since + 1)
        if lost or any(e.get("struct") or e.get("many") or not agent and "moves" in e for e in newer):
            out["since"] = "unavailable"
            if not agent and not lost and all("moves" in e for e in newer if e.get("struct")):
                out["moves"] = [{"rev": e["rev"], "moves": e["moves"]} for e in newer if "moves" in e]
                out["theirs"] = _theirs(newer)
        else:
            keys = set()
            for e in newer:
                keys.update(e.get("cells", []))
            cells = sh["cells"]
            out["changed"] = {k: cells[k] for k in sorted(keys) if k in cells}
            out["removed"] = sorted(k for k in keys if k not in cells)
            if not agent:
                out["fmt"] = {k: sh["fmt"].get(k) for k in sorted(keys)}
                out["cols"], out["freeze"], out["charts"] = sh["cols"], sh["freeze"], sh["charts"]
                out["rules"], out["merges"], out["look"] = sh.get("rules") or [], sh.get("merges") or [], sh.get("look") or {}
                out["theirs"] = _theirs(newer)
            out["values"] = {k: sh["vals"][k] for k in keys if k in sh["vals"]}
            out["stale"] = _stale(st, sh)
            if not agent or _size({k: out[k] for k in ("changed", "removed", "values")}) <= parts.READ_MAX - READ_REST:
                return out
            for k in ("changed", "removed", "values", "stale"):
                del out[k]
            out["since"] = "unavailable"
    if search:
        q = str(search).casefold()
        found = []
        for k, v in sh["cells"].items():
            shown = sh["vals"].get(k, v) if _is_formula(v) else v
            if q in str(v).casefold() or q in str(shown).casefold():
                found.append({"cell": k, "value": _cut(v) if agent else v})
        found += [{"cell": k, "value": _cut(v) if agent else v} for k, v in sh["vals"].items()
                  if k not in sh["cells"] and q in str(v).casefold()]
        found.sort(key=lambda f: parse_key(f["cell"]))
        out["found"] = found[:100]
        if len(found) > 100:
            out["more"] = f"{len(found)} found: search narrower"
        return out
    mine = next(o for o in out["sheets"] if o["id"] == sh["id"])  # used(sh), counted for the overview
    extent = (mine["rows"], mine["cols"])
    if not agent:
        return {**out, **_view(st, sh, range, False, True, extent)}

    def beside(rng):
        lists = _dropdowns(sh, rng)
        return {**({"lists": lists} if lists else {}), **_extras(sh, rng)}
    if st.get("formats_left_out") and not range:
        out["formats_left_out"] = st["formats_left_out"]
    asked = beside(range)
    out.update(_view(st, sh, range, True, False, extent, parts.READ_MAX - READ_REST - _size(asked)))
    read_ = beside(out["range"])  # of the cells read alone; a part can name more formats than the whole had room for
    return {**out, **(read_ if _size(read_) <= _size(asked) else asked)}


def _size(x) -> int:
    return len(json.dumps(x, ensure_ascii=False))


def _theirs(entries: list) -> Optional[list]:
    """The cells Hermes changed in these log entries, by where they are now; None: too many to name."""
    cells: set = set()
    for e in entries:
        for m in e.get("moves", ()):
            to = _mover(m)
            cells = {key(*at) for at in (to(*parse_key(k)) for k in cells) if at}
        if e["by"] == "hermes" and not e.get("follow"):
            if "box" in e or e.get("many") and "moves" not in e:
                return None
            cells.update(e["wrote"] if "moves" in e else e["cells"])
    return sorted(cells)


def snapshot(aid: str) -> dict:
    """The live workbook (ha_read without a path): each sheet as capped rows, all of them within parts.READ_MAX."""
    with _LOCK:
        st = load(aid)
        if any(_stale(st, s) for s in st["sheets"]):
            st = _calculate_and_keep(aid, st)
    meta = store.get_meta(aid) or {}
    sheets, room = [], parts.READ_MAX - READ_REST
    for i, sh in enumerate(st["sheets"]):
        share = room // (len(st["sheets"]) - i)  # what a small sheet leaves, the ones after it get
        extras = next((x for x in (_extras(sh, None, True), _extras(sh, None)) if _size(x) <= share * 2 // 3),
                      {"formats": "too many to list here: ha_live_read"})
        extent = None if _pivots(sh) else _facts(sh)[:2]  # what a pivot table shows can change without the sheet's rev
        v = _view(st, sh, None, True, False, extent, share - _size(extras))
        one = {"id": sh["id"], "name": sh["name"], "rev": sh["rev"], "range": v["range"], "rows": v["rows"]}
        if v["values"]:
            one["values"] = v["values"]
        if v.get("more"):
            one["more"] = v["more"]
        one.update(extras)
        sheets.append(one)
        room -= _size(one)
    return {"title": meta.get("title", aid), "sheets": sheets}


def with_lists(aid: str, out: dict) -> dict:
    """The page's read or history state, with the sheet's dropdown lists ({id: [options]}: what the
    ``opt`` of a cell's fmt names) when it has any."""
    sh = _sheet(load(aid), out.get("sheet"))
    if sh.get("lists"):
        out["lists"] = sh["lists"]
        if sh.get("list_colors"):
            out["list_colors"] = sh["list_colors"]
    return out


def _extras(sh: dict, rng: Optional[str], whole: bool = False) -> dict:
    """What Hermes' read adds, each only when there is any: ``merges`` (the merged ranges reaching into what was asked,
    at most 20), ``rules`` (the sheet's rules, all of them as the ``rules`` op replaces them all; just their count
    past 10: ha_read lists them), ``formats`` ({range: format} in what was asked, at most 20), ``cols`` (widths),
    ``freeze`` and ``charts``. ``whole``: ha_read's, with every merge and rule and up to 100 formats."""
    out, extent = {}, _Extent(sh)
    if sh.get("merges"):
        r1, c1, r2, c2 = parse_range(rng, extent) if rng else (0, 0, MAX_ROWS, MAX_COLS)
        m = [x for x, (a, b, c, d) in zip(sh["merges"], _boxes(sh)) if not (c < r1 or a > r2 or d < c1 or b > c2)]
        if m:
            out["merges"] = m if whole or len(m) <= 20 else m[:20] + [f"+{len(m) - 20}"]
    if sh.get("rules"):
        out["rules"] = sh["rules"] if whole or len(sh["rules"]) <= 10 else len(sh["rules"])
    areas = _areas(sh, parse_range(rng, extent) if rng else (0, 0, MAX_ROWS, MAX_COLS), _look)
    if areas:
        most = 100 if whole else 20
        out["formats"] = {rng_: json.loads(look) for rng_, look in areas[:most]}
        if len(areas) > most:
            out["formats"]["more"] = f"{len(areas) - most} more: pass a smaller range"
    if sh["cols"]:
        out["cols"] = sh["cols"]
    if any(sh["freeze"].values()):
        out["freeze"] = sh["freeze"]
    if sh["charts"]:
        out["charts"] = sh["charts"]
    if sh.get("look"):
        out["look"] = sh["look"]
        if _size(sh["look"].get("views")) > MAX_VIEWS_READ:  # long lists of values: the views' names only
            out["look"] = {**sh["look"], "views": list(sh["look"]["views"])}
    return out


MAX_VIEWS_READ = 3_000  # characters of saved views in one read
_EDGES = {"t": "top", "b": "bottom", "l": "left", "r": "right"}


def _look(f: dict) -> Optional[str]:
    """A cell's format as the ``format`` op takes it (its dropdown is in ``lists``), as JSON; None without one."""
    out = {k: v for k, v in f.items() if k not in ("opt", "bd")}
    if len(f.get("bd", "")) == 4:
        out["border"] = "all"
    elif f.get("bd"):
        out["edges"] = [_EDGES[e] for e in f["bd"]]  # the lines each cell draws: not a border of the whole range
    return json.dumps(out, ensure_ascii=False, sort_keys=True) if out else None


MAX_LISTS_READ = 4_000  # characters of dropdown options in one read


def _dropdowns(sh: dict, rng: Optional[str] = None) -> dict:
    """{range: [options]} of the dropdown cells of a sheet (inside ``rng``), for Hermes' read: at
    most 20 ranges and MAX_LISTS_READ characters, none for a sheet without dropdowns."""
    lists = sh.get("lists")
    if not lists:
        return {}
    r1, c1, r2, c2 = parse_range(rng, _Extent(sh)) if rng else (0, 0, MAX_ROWS, MAX_COLS)
    areas = _areas(sh, (r1, c1, r2, c2), lambda f: f.get("opt") if f.get("opt") in lists else None)
    out, size = {}, 0
    for n, (cells, i) in enumerate(areas):
        size += _size(lists[i])
        if n == 20 or size > MAX_LISTS_READ:
            out["more"] = f"{len(areas) - n} more: pass a smaller range"
            break
        out[cells] = lists[i]
    return out


def _areas(sh: dict, box: tuple, of) -> list:
    """[(range, value)] of the cells inside ``box`` whose format gives ``of(format)`` a value: equal neighbours as one."""
    r1, c1, r2, c2 = box
    cols: dict = {}
    for k, f in sh["fmt"].items():
        v = of(f)
        if v is None:
            continue
        r, c = parse_key(k)
        if r1 <= r <= r2 and c1 <= c <= c2:
            cols.setdefault(c, []).append((r, v))
    runs: dict = {}  # (first row, last row, value) -> its columns
    for c, cells in cols.items():
        cells.sort()
        a = 0
        for b in range(1, len(cells) + 1):
            if b == len(cells) or cells[b] != (cells[b - 1][0] + 1, cells[a][1]):
                runs.setdefault((cells[a][0], cells[b - 1][0], cells[a][1]), []).append(c)
                a = b
    out = []
    for (ra, rb, v), cs in sorted(runs.items()):
        cs.sort()
        a = 0
        for b in range(1, len(cs) + 1):  # neighbouring columns with the same run: one block
            if b == len(cs) or cs[b] != cs[b - 1] + 1:
                out.append((range_name(ra, cs[a], rb, cs[b - 1]), v))
                a = b
    return out


# ----------------------------------------------------------------------------- edits

_GUARDED =("set", "clear", "delete_rows", "delete_cols", "sort", "delete_sheet", "merge")
_CELL_OPS = ("set", "clear", "format", "insert_rows", "delete_rows", "insert_cols", "delete_cols", "sort", "merge", "unmerge",
             "move_rows", "move_cols")


def _int(v, what: str, lo: int, hi: int) -> int:
    if isinstance(v, bool) or not isinstance(v, (int, float)) or int(v) != v or not lo <= int(v) <= hi:
        raise SheetError("invalid", f"{what} is a whole number from {lo} to {hi}")
    return int(v)


def _col_at(v, what: str) -> int:
    """A column as a letter ("C") or a 1-based number -> 0-based index."""
    if isinstance(v, str) and re.fullmatch(r"[A-Za-z]{1,3}", v.strip()):
        c = col_index(v.strip())
    elif isinstance(v, (int, float)) and not isinstance(v, bool) and int(v) == v:
        c = int(v) - 1
    else:
        raise SheetError("invalid", f"{what} is a column letter like \"C\"")
    if not 0 <= c < MAX_COLS:
        raise SheetError("invalid", f"{what}: at most {MAX_COLS} columns (A to {col_name(MAX_COLS - 1)})")
    return c


def _block(values) -> list:
    if not isinstance(values, list):
        return [[values]]
    if values and not any(isinstance(r, list) for r in values):
        return [values]
    return [r if isinstance(r, list) else [r] for r in values]


def _keys_in(m: dict, r1: int, c1: int, r2: int, c2: int) -> list:
    if (r2 - r1 + 1) * (c2 - c1 + 1) <= len(m):
        return [k for k in (key(r, c) for r in range(r1, r2 + 1) for c in range(c1, c2 + 1)) if k in m]
    return [k for k in m if r1 <= parse_key(k)[0] <= r2 and c1 <= parse_key(k)[1] <= c2]


def _touched(sh: dict, o: dict, extent: _Extent) -> tuple:
    """(cell keys an op writes over, whether any of them holds a value) for the guards."""
    kind = o.get("op")
    cells = sh["cells"]
    if kind == "set":
        r0, c0 = parse_range(o.get("range"))[:2]
        keys = set()
        for i, row in enumerate(_block(o.get("values"))):
            for j, v in enumerate(row):
                if v is not None and r0 + i < MAX_ROWS and c0 + j < MAX_COLS:
                    keys.add(key(r0 + i, c0 + j))
        return keys, any(k in cells for k in keys)
    if kind in ("clear", "sort"):
        r1, c1, r2, c2 = parse_range(o.get("range"), extent)
        keys = set(_keys_in(cells, r1, c1, r2, c2))
        return keys, bool(keys)
    if kind == "merge":  # empties every cell but the top-left one
        r1, c1, r2, c2 = parse_range(o.get("range"), extent)
        keys = set(_keys_in(cells, r1, c1, r2, c2)) - {key(r1, c1)}
        return keys, bool(keys)
    if kind in ("delete_rows", "delete_cols"):
        n = o.get("n", 1)
        n = n if isinstance(n, int) and not isinstance(n, bool) and n > 0 else 1
        if kind == "delete_rows":
            at = o.get("at")
            at = int(at) - 1 if isinstance(at, (int, float)) and not isinstance(at, bool) else -1
            keys = {k for k in cells if at <= parse_key(k)[0] < at + n}
        else:
            try:
                at = _col_at(o.get("at"), "at")
            except SheetError:
                at = -1
            keys = {k for k in cells if at <= parse_key(k)[1] < at + n}
        return keys, bool(keys)
    if kind == "delete_sheet":
        return set(cells), bool(cells)
    return set(), False


def _parts(sh: dict, o: dict) -> set:
    """What an op changes or takes away beside cells, as the log names it: "rules", "chart <id>", "look <key>"."""
    kind = o.get("op")
    if kind == "rules":
        return {"rules"}
    if kind == "look":
        return {f"look {k}" for k in o if k != "op"}
    if kind in ("change_chart", "delete_chart"):
        return {f"chart {o.get('id')}"}
    if kind in ("delete_rows", "delete_cols"):  # the charts whose cells all go
        try:
            m = _line_move(o)
        except (TypeError, ValueError, SheetError):
            return set()  # _one says what is wrong
        return {f"chart {c['id']}" for c in sh["charts"] if map_refs(c["range"], _struct_cb(sh["name"], sh["name"], m)) == "#REF!"}
    return set()


def _follow_others(st: dict, e: dict) -> list:
    """The ops of a batch's entry, their formulas following the rows and columns other sheets got or lost since the page
    read them."""
    own, ops, seen = _sheet(st, str(e.get("sheet") or "")), e.get("ops"), e["seen"]
    if not isinstance(seen, dict) or not isinstance(ops, list) or not all(isinstance(o, dict) for o in ops):
        raise SheetError("invalid", "seen is {sheet id: rev}")
    for other in st["sheets"]:
        rev = seen.get(other["id"])
        if not isinstance(rev, int) or other is own:
            continue
        moves = _moves_since(st, other, rev)
        if moves is None:
            raise SheetError("moved", f"the sheet {other['name']!r} changed too much since")
        for m in moves:
            if m["axis"] != "sort":
                follow = _struct_cb(other["name"], own["name"], m)
                ops = [_with_formulas(o, lambda f: map_refs(f, follow)) for o in ops]
    return ops


def _with_formulas(o: dict, change) -> dict:
    if o.get("op") == "set" and isinstance(o.get("values"), list):
        return {**o, "values": [[change(v) if _is_formula(v) else v for v in row] if isinstance(row, list) else row for row in o["values"]]}
    if o.get("op") == "rules" and isinstance(o.get("rules"), list):
        return {**o, "rules": [{**x, "if": change(x["if"])} if isinstance(x, dict) and _is_formula(x.get("if")) else x for x in o["rules"]]}
    return o


def _apply_batch(aid: str, entries) -> dict:
    """The page's edits in the order they were made, each {cid, sheet, base, ops, seen} atomic and answered on its own:
    as ``apply`` does, or {"refused": why}. ``seen``: the revs of the other sheets its formulas name, as the page had them. One sent twice (its answer got lost) is done once: its cid is in the log."""
    if not isinstance(entries, list) or not all(isinstance(e, dict) for e in entries):
        raise SheetError("invalid", "entries is a list of {cid, sheet, base, ops}")
    answers = []
    with _LOCK:
        for e in entries:
            cid = str(e.get("cid") or "")[:40]
            try:
                with _writing(aid):
                    done = next((x for x in reversed(load(aid)["log"]) if cid and x.get("cid") == cid), None)
                    if done:
                        answers.append({"ok": True, "sheet": done["sheet"], "rev": done["rev"], "repeat": True,
                                        **{k: done[k] for k in ("moves", "left", "dropped") if k in done}})
                        continue
                    ops = _follow_others(load(aid), e) if e.get("seen") else e.get("ops")
                    answers.append(apply(aid, ops, by="user", sheet=str(e.get("sheet") or ""), base_rev=e.get("base"), cid=cid))
            except SheetError as err:
                answers.append({"refused": err.message, "code": err.code})
            except (TypeError, ValueError, KeyError, AttributeError) as err:  # one malformed entry never stops the others
                logger.warning("sheet %s: an edit could not be read: %s", aid, type(err).__name__)
                answers.append({"refused": "this edit could not be read", "code": "invalid"})
        return {"ok": True, "batch": answers, "sheets": overview(load(aid))}


def apply(aid: str, ops: list, *, by: str, sheet: Optional[str] = None, base_rev: Optional[int] = None, cid: str = "") -> dict:
    """Apply edits to one sheet, atomically (see the ops in sheet.json's guide). With ``base_rev``, what someone else
    changed after that rev is not written over: Hermes' edit is refused (code "conflict"); a person's is fitted to
    where its cells are now and made without the cells Hermes changed (``left``: {cell: what the person typed})."""
    if isinstance(ops, dict):
        ops = [ops]
    if not isinstance(ops, list) or not ops or not all(isinstance(o, dict) for o in ops):
        raise SheetError("invalid", "ops must be a non-empty list of {op: ...} objects")
    if by == "user" and ops[0].get("op") == "batch":
        return _apply_batch(aid, ops[0].get("entries"))
    most = MAX_OPS if by == "hermes" else MAX_PAGE_OPS
    if len(ops) > most:
        raise SheetError("too_large", f"at most {most} ops in one edit")
    if by not in ("user", "hermes"):
        raise SheetError("invalid", "bad author")
    with _writing(aid):
        st = load(aid)
        return _apply(aid, st, _sheet(st, sheet), ops, by, base_rev, cid)


ERRORS_TOLD = 10  # new error cells an edit's answer names


def errors(aid: str) -> dict:
    """{(sheet id, cell): error} of the formula cells as last computed."""
    return {(s["id"], k): v["error"] for s in load(aid)["sheets"] for k, v in s["vals"].items() if isinstance(v, dict) and v.get("error")}


def _calculate_and_keep(aid: str, st: dict) -> dict:
    """_calculate (under _LOCK alone: it can take seconds), its values saved. The state as it is now: another one when
    another process changed the workbook meanwhile, whose values are then computed when next read."""
    was = [s["vals"] for s in st["sheets"]]
    if not _calculate(st):
        return st
    changed = [[k for k, v in s["vals"].items() if v is not old.get(k)] + [k for k in old if k not in s["vals"]]
               for s, old in zip(st["sheets"], was)]
    try:
        with store._meta_lock():
            now = load(aid)
            if now is st and sum(map(len, changed)) > MAX_JOURNAL_CELLS:
                _save(aid, st)
            elif now is st:
                for s, keys in zip(st["sheets"], changed):
                    _append(aid, st, s, keys, whole=False, durable=False)  # computed again if lost
            return now
    except OSError:
        _CACHE.pop(aid, None)  # not kept: this read still shows them, the next computes again
        return st


def new_errors(aid: str, had: dict) -> dict:
    """``errors`` for the answer to Hermes' edit: the cells in error now that were not in ``had`` (errors() before it).
    The values computed for it are kept, so the read that follows does not compute them again."""
    with _LOCK:
        st = load(aid)
        if not any(_stale(st, s) for s in st["sheets"]):
            return {}
        st = _calculate_and_keep(aid, st)
        names = {s["id"]: s["name"] for s in st["sheets"]}
        new = [(f"{names[sid]}!{k}", v) for (sid, k), v in errors(aid).items() if (sid, k) not in had]
    out = dict(new[:ERRORS_TOLD])
    if len(new) > ERRORS_TOLD:
        out["more"] = f"{len(new)} in all: ha_live_read shows them"
    return {"errors": out} if out else {}


CONFLICT_CELLS = 50  # cells a conflict hands back
CELL_CHARS = 200  # of each cell's value or formula, there and in what a search finds


def _cut(v):
    return v[:CELL_CHARS] + "…" if isinstance(v, str) and len(v) > CELL_CHARS else v


def _conflict(aid: str, sh: dict, keys: list, base: int) -> SheetError:
    """Hermes' edit met the user's: the cells as they are now ({"B4": {"v": value, "f": "=formula"}})."""
    current = None
    if len(keys) <= CONFLICT_CELLS:
        current = {}
        for k in keys:
            raw = sh["cells"].get(k)
            current[k] = {"v": _cut(sh["vals"].get(k)), "f": _cut(raw)} if _is_formula(raw) else {"v": _cut(raw)}
    return store.conflict(SheetError, "cells", keys, base, sh["rev"], current,
                          f"ha_live_read id={aid} tab=<tab> range=<ids>", tab=sh["id"])


def _changed_there(aid: str, sh: dict, base: int, what: str, read: str = "") -> SheetError:
    """Hermes' edit met a change of the user's that has no cells to hand back."""
    err = SheetError("conflict", f"the user changed {what} after rev {base}", rev=sh["rev"], ids=[], tab=sh["id"])
    err.next = f"ha_live_read id={aid} tab=<tab>{read}, then redo your ops on what is there with its rev as base_rev in one call"
    err.dont = store.CONFLICT_DONT
    return err


_NEEDS = {"set": ("range", "values"), "clear": ("range",), "format": ("range",), "merge": ("range",), "unmerge": ("range",), "sort": ("range",),
          "delete": ("at",), "move": ("at", "to")}


def _reach(sh: dict, o: dict) -> Optional[tuple]:
    """The box of cells an op changes; None: none."""
    kind = str(o.get("op"))
    if not set(_NEEDS.get(kind.partition("_")[0], ())) <= set(o):
        return None  # _one says what is missing
    if kind == "set":
        r, c = parse_range(o.get("range"))[:2]
        rows = _block(o.get("values"))
        return r, c, r + max(len(rows), 1) - 1, c + max([len(x) for x in rows] + [1]) - 1
    if kind in ("clear", "format", "merge", "unmerge", "sort"):
        return parse_range(o.get("range"))
    if kind in _LINE_OPS and not kind.startswith("insert"):
        try:
            m = _line_move(o)
        except (TypeError, ValueError):
            return None
        a, b = (min(m["at"], m["to"]), max(m["at"], m["to"]) + m["n"] - 1) if "to" in m else (m["at"], m["at"] - m["by"] - 1)
        return (a, 0, b, MAX_COLS - 1) if m["axis"] == "row" else (0, a, MAX_ROWS - 1, b)
    return None


def _keep_out(sh: dict, o: dict, pivots: list) -> None:
    """Refuses Hermes' op on protected cells, or over what a pivot table (``pivots``: _pivots(sh)) shows."""
    kind, held = str(o.get("op")), (sh.get("look") or {}).get("protect")
    box = _reach(sh, o)
    if held:
        lift = "only the user can lift it (the cell or sheet menu > Unprotect): say what you wanted to change there"
        new = o["protect"] if kind == "look" and "protect" in o else held
        if new is not True and (held is True or not set(held) <= set(_clean_protect(new or [], "protect") or ())) and new is not held:
            raise SheetError("protected", f"the protection of {sh['name']} stays: {lift}")
        whole = held is True and (box or kind in _LINE_OPS + ("rules", "delete_sheet", "add_chart", "change_chart", "delete_chart"))
        hit = whole or kind == "delete_sheet" or box and next((x for x in held if _meet(box, parse_range(x))), None)
        if hit:
            raise SheetError("protected", f"{hit if isinstance(hit, str) else 'the sheet ' + sh['name']} is protected: {lift}")
    if box and kind in ("set", "merge", "sort") and pivots:
        r0, c0 = box[:2]
        for i, row in enumerate(_block(o.get("values"))) if kind == "set" else ():
            for j, v in enumerate(row):
                k = key(r0 + i, c0 + j)
                if v in (None, "") or k in sh["cells"] and not (k in pivots and not _is_pivot(v)) or k not in sh["vals"]:
                    continue
                raise SheetError("pivot", f"{k} belongs to a pivot table (its formula: {', '.join(pivots)}): change that =PIVOT(...) formula, or clear it first")
        if kind != "set" and any(k not in sh["cells"] for k in _keys_in(sh["vals"], *box)):
            raise SheetError("pivot", f"{range_name(*box)} belongs to a pivot table ({', '.join(pivots)}): its formula gives the order and the cells")


def _grow_tables(sh: dict, keys: set) -> bool:
    """A table takes in what was written right under it (without a totals row) or, in its header's row, right beside it."""
    tables, grown = (sh.get("look") or {}).get("tables") or {}, {}
    at = {parse_key(k) for k in keys if k in sh["cells"]}
    for name, t in tables.items():
        r1, c1, r2, c2 = parse_range(t["range"])
        now = r2, c2
        while (r1, c2 + 1) in at:
            c2 += 1
        while not t.get("total") and any((r2 + 1, c) in at for c in range(c1, c2 + 1)):
            r2 += 1
        box = r1, c1, r2, c2
        if (r2, c2) != now and not any(_meet(box, parse_range(o["range"])) for other, o in tables.items() if other != name):
            grown[name] = {**t, "range": range_name(*box)}
    if grown:
        sh["look"] = {**sh["look"], "tables": {**tables, **grown}}
    return bool(grown)


def _apply(aid: str, st: dict, sh: dict, ops: list, by: str, base_rev: Optional[int], cid: str) -> dict:
    left: dict = {}
    extent = _Extent(sh)
    if by == "user" and base_rev is not None:
        ops = _rebase(st, sh, ops, int(base_rev), left, extent)
        if ops is None:
            raise SheetError("moved", "rows, columns or cells it is about were changed meanwhile")
        left = {key(*k): v for k, v in left.items()}
        if not ops:
            return {"ok": True, "sheet": sh["id"], "rev": sh["rev"], "changed": [], "left": left}
    touched, nonempty, parts_ = set(), False, set()
    for o in ops:
        t, ne = _touched(sh, o, extent)
        touched |= t
        nonempty |= ne and o.get("op") in _GUARDED
        parts_ |= _parts(sh, o)
    whole = any(o.get("op") == "delete_sheet" for o in ops)
    replaced = whole or "rules" in parts_ and sh.get("rules") or any(f"chart {c['id']}" in parts_ for c in sh["charts"])
    if by == "hermes" and base_rev is None and (nonempty or replaced):
        raise SheetError("missing_guard", "writing over cells that hold values, replacing rules, changing a chart and deleting a sheet "
                                          "need base_rev: the rev you read (ha_live_read)", rev=sh["rev"])
    if by == "hermes" and touched:  # a cell the user is typing in (its editor open), not saved yet
        busy = store.typing_hits(aid, [f"{sh['id']}!{k}" for k in touched])
        if busy:
            raise store.typing_conflict(SheetError, "cells", [b.split("!", 1)[1] for b in busy], sh["rev"],
                                        f"ha_live_read id={aid} tab=<tab> range=<ids>", tab=sh["id"])
    if by == "hermes" and base_rev is not None:
        base = int(base_rev)
        cell_ops = any(o.get("op") in _CELL_OPS for o in ops)
        log = [e for e in st["log"] if e["sheet"] == sh["id"] and e["rev"] > base]
        if base < sh["rev"] and (not log or log[0]["rev"] > base + 1) and (cell_ops or parts_ or whole):
            raise _changed_there(aid, sh, base, "perhaps some of it (too many edits ago to tell)")
        for e in log:
            if e["by"] == by:
                continue
            if e.get("struct") and cell_ops:  # cell addresses moved
                raise _changed_there(aid, sh, base, "rows, columns or the sheet, so cell addresses moved,", f" since_rev={base}")
            theirs = parts_ & set(e.get("parts", ()))
            if theirs:
                raise _changed_there(aid, sh, base, "the " + ", ".join(sorted(theirs)))
            if whole and not e.get("follow") and not touched & set(e.get("cells", ())):
                raise _changed_there(aid, sh, base, "the sheet")
            if not e.get("v", True):
                continue  # formats only
            hit = touched if e.get("many") else touched & set(e.get("cells", []))
            if hit:
                raise _conflict(aid, sh, sorted(hit, key=parse_key), base)
    if by == "hermes":
        pivots = _pivots(sh)
        for o in ops:
            _keep_out(sh, o, pivots)
    new_window = _open_window(aid, st, by)
    _seen_by(st, sh["id"], by)
    ctx = {"vals": set(), "fmt": set(), "struct": False, "outline": False, "new": None, "deleted": False, "skipped": {}, "charts": [], "by": by,
           "moves": [], "wrote": set(), "rewrote": {}, "aid": aid,
           "extent": extent, "spread": 0}
    place = st["sheets"].index(sh)
    for o in ops:
        so_far, ctx["vals"], moves = ctx["vals"], set(), len(ctx["moves"])
        _one(st, sh, o, ctx)
        for m in ctx["moves"][moves:]:
            to = _mover(m)
            ctx["wrote"] = {key(*k) for k in (to(*parse_key(k)) for k in ctx["wrote"]) if k}
        if o.get("op") in ("set", "clear", "merge"):
            ctx["wrote"] |= ctx["vals"]
        if by == "hermes" and o.get("op") == "set" and _grow_tables(sh, ctx["vals"]):  # the page sends its own growth as an op
            ctx["grown"] = True
        if o.get("op") in ("set", "clear", "merge", "unmerge", "format"):
            extent.update(ctx["vals"])
        else:
            extent.counted = None  # cells may have changed places: counted again when asked for
        ctx["vals"] |= so_far
    if not ctx["moves"]:
        ctx["vals"] |= set(ctx["rewrote"].get(sh["id"], ()))  # its own formulas, with the sheet's or a range's new name
    sh["rev"] += 1
    st["edits"] = st.get("edits", 0) + (1 if by == "user" else 0)
    if by == "hermes":
        st["hermes_at"] = time.time()
    changed = sorted(ctx["vals"] | ctx["fmt"], key=parse_key)
    entry = {"sheet": sh["id"], "rev": sh["rev"], "by": by, "cells": changed[:MAX_LOG_CELLS], "at": time.time()}
    if not ctx["vals"]:
        entry["v"] = False
    if len(changed) > MAX_LOG_CELLS:
        entry["many"] = True
    if ctx["struct"]:
        entry["struct"] = True
    if ctx["moves"]:
        entry["moves"] = ctx["moves"]
    if len(ctx["wrote"]) > MAX_LOG_CELLS:
        at = [parse_key(k) for k in ctx["wrote"]]
        entry["box"] = [min(r for r, _ in at), min(c for _, c in at), max(r for r, _ in at), max(c for _, c in at)]
    elif ctx["moves"]:
        entry["wrote"] = sorted(ctx["wrote"])
    if any(o.get("op") == "rules" for o in ops):
        entry["rules"] = True
    parts_ |= {f"chart {c['id']}" for c in ctx["charts"]}
    if parts_:
        entry["parts"] = sorted(parts_)
    if ctx["skipped"] and by == "user":
        entry["dropped"] = ctx["skipped"]
    if cid:
        entry["cid"] = cid
    if left:
        entry["left"] = left
    _log(st, entry)
    ctx["rewrote"].pop(sh["id"], None)
    for other in st["sheets"]:
        keys = ctx["rewrote"].get(other["id"])
        if keys:
            other["rev"] += 1
            _seen_by(st, other["id"], by)
            _log(st, {"sheet": other["id"], "rev": other["rev"], "by": by, "cells": sorted(keys)[:MAX_LOG_CELLS], "at": time.time(),
                      "follow": True,  # references that followed the edit: nobody wrote these cells
                      **({"many": True} if len(keys) > MAX_LOG_CELLS else {})})
    if ctx["deleted"]:  # kept whole, so that taking the deletion back is possible (restore_sheet)
        now_ = {s["id"]: s["cells"] for s in st["sheets"]}
        _keep_snap(aid, st, sh, gone=True, place=place, others={s["id"]: [s["name"], s["rev"]] for s in st["sheets"]},
                   refs={i: {k: [was, now_[i][k]] for k, was in keys.items()} for i, keys in ctx["rewrote"].items() if i in now_})
        st["windows"].pop(sh["id"], None)
    if ctx["struct"] or ctx["outline"] or len(changed) > MAX_JOURNAL_CELLS:
        _save(aid, st)
    else:
        _append(aid, st, sh, changed, whole="grown" in ctx or any(o.get("op") not in ("set", "clear") for o in ops), entry=entry, snaps=new_window)
    store.edited(aid)  # the gallery's Last edited
    if ctx["moves"]:
        _move_comments(aid, sh["id"], ctx["moves"])
    out = {"ok": True, "sheet": sh["id"], "rev": sh["rev"], "changed": changed[:MAX_LOG_CELLS]}
    if len(changed) > MAX_LOG_CELLS:
        out["changed_count"] = len(changed)
    if ctx["skipped"]:
        more = len(ctx["skipped"]) - 10
        out["skipped"] = f"{', '.join(list(ctx['skipped'])[:10])}{f' and {more} more' if more > 0 else ''} not written: inside a merged cell (write its top-left cell)"
        if by == "user":
            out["dropped"] = ctx["skipped"]  # {cell: what the person typed}, for the page to say and offer to copy
    if ctx["new"]:
        out["new_sheet"] = ctx["new"]
    if ctx["charts"]:  # where each new chart is; "asked": its spot held another chart, so it went to the next free one
        out["charts"] = ctx["charts"]
    if ctx["struct"] or ctx["outline"]:
        out["sheets"] = overview(st)
    if left:
        out["left"] = left
    if ctx["moves"]:  # Hermes' own are taken off before the answer reaches it (_doc_edit)
        out["moves"] = ctx["moves"]
    return out


MAX_JOURNAL_CELLS = 2000  # an edit of more cells writes state.json whole


# A move is how rows, columns or a sort's cells changed places: {axis: "row" | "col", at, by} (by rows or columns put in
# before ``at``; by < 0: that many taken out from it), {axis, at, n, to, by: 0} (n of them put elsewhere, the first one now
# at ``to``) or {axis: "sort", r1, c1, c2, order} (order: the row each came from). The page has the same (types/sheet/moves.js); tests/test_sheet_moves.py holds the two together.
def _mover(m: dict):
    """(row, col) -> where that cell is after the move, or None when it is gone."""
    if m["axis"] == "sort":
        to = {src: m["r1"] + i for i, src in enumerate(m["order"])}
        return lambda r, c: (to.get(r, r), c) if m["c1"] <= c <= m["c2"] else (r, c)

    def cell(r: int, c: int) -> Optional[tuple]:
        x = _shift_one(r if m["axis"] == "row" else c, m)
        return None if x is None else (x, c) if m["axis"] == "row" else (r, x)
    return cell


def _move_comments(aid: str, sid: str, moves: list) -> None:
    """The comments on the sheet's cells go where their cells went. One whose cell is deleted stays at that place,
    marked, so that an undo that puts the rows or columns back finds it there."""
    prefix, moved = f"cell:{sid}!", False
    with store._meta_lock():
        comments = store.comments_list(aid)
        for anchor in (c.get("anchor") or {} for c in comments):
            selector = str(anchor.get("selector") or "")
            was = parse_key(selector[len(prefix):]) if selector.startswith(prefix) else None
            if not was:
                continue
            at, gone = was, bool(anchor.get("gone"))
            for m in moves:
                index = at[0] if m["axis"] == "row" else at[1]
                if gone and m["axis"] != "sort" and m["at"] <= index < m["at"] + m["by"]:
                    gone = False
                    continue
                to = _mover(m)(*at)
                at, gone = to or at, gone or to is None
            if at == was and gone == bool(anchor.get("gone")):
                continue
            moved = True
            anchor["selector"] = prefix + key(*at)
            for words in ("text", "label"):
                if anchor.get(words):
                    anchor[words] = re.sub(rf"\b{key(*was)}\b", key(*at), anchor[words], count=1)
            anchor.pop("gone", None)
            if gone:
                anchor["gone"] = True
        if moved:
            store._write_json(store._comments_path(aid), comments, backup=True)


def _move_formula(f: str, name: str, m: dict, rows: int) -> str:
    """A formula of the sheet ``name`` after the move; rows: how far a sort took its own cell."""
    if m["axis"] == "sort":
        return shift_refs(f, rows, 0)
    return map_refs(f, _struct_cb(name, name, m))


def _set_ops(values: dict) -> list:
    """{(row, col): value} as set ops: a run of cells in a row each, equal runs under each other in one."""
    blocks, last = [], {}
    for r, c in sorted(values):
        b = blocks[-1] if blocks else None
        if b and b[0] == r and b[1] + len(b[2]) == c:
            b[2].append(values[r, c])
        else:
            blocks.append([r, c, [values[r, c]]])
    ops = []
    for r, c, row in blocks:
        above = last.get((c, len(row)))
        if above and above[0] == r - 1:
            above[0] = r
            above[1]["values"].append(row)
        else:
            op = {"op": "set", "range": key(r, c), "values": [row]}
            ops.append(op)
            last[c, len(row)] = [r, op]
    return ops


def _move_op(o: dict, m: dict, name: str, left: dict) -> Optional[list]:
    """An op made for the sheet before the move, as ops for the sheet after it; None: it cannot follow. ``left`` takes
    the typed cells that are gone."""
    kind = o.get("op")
    sort, row = m["axis"] == "sort", m["axis"] == "row"
    if kind == "set":
        to, out = _mover(m), {}
        r0, c0 = parse_range(o.get("range"))[:2]
        for i, line in enumerate(_block(o.get("values"))):
            for j, v in enumerate(line):
                if v is None:
                    continue
                at = to(r0 + i, c0 + j)
                if at is None or at[0] >= MAX_ROWS or at[1] >= MAX_COLS:
                    left[r0 + i, c0 + j] = v
                    continue
                out[at] = _move_formula(v, name, m, at[0] - r0 - i) if _is_formula(v) else v
        return _set_ops(out)
    if kind in ("clear", "format", "merge", "unmerge", "sort", "add_chart", "change_chart") and o.get("range"):
        r1, c1, r2, c2 = parse_range(o["range"])
        if sort:
            s1, s2 = m["r1"], m["r1"] + len(m["order"]) - 1
            if r1 > s2 or r2 < s1 or c1 > m["c2"] or c2 < m["c1"] or (r1 <= s1 and r2 >= s2) or kind.endswith("chart"):
                return [o]
            if kind not in ("clear", "format"):
                return None
            to, out = _mover(m), []
            for r in range(r1, r2 + 1):
                for a, b in ((c1, min(c2, m["c1"] - 1)), (max(c1, m["c1"]), min(c2, m["c2"])), (max(c1, m["c2"] + 1), c2)):
                    if a <= b:
                        out.append({**o, "range": range_name(*to(r, a), to(r, b)[0], b)})
            return out
        a, b = (r1, r2) if row else (c1, c2)
        got = _span(a, b, m)
        lim = MAX_ROWS if row else MAX_COLS
        if got is None or got[0] >= lim:
            return []
        a, b = got[0], min(got[1], lim - 1)
        o = {**o, "range": range_name(a, c1, b, c2) if row else range_name(r1, a, r2, b)}
        if kind == "sort" and o.get("col") is not None and not row:
            c = _shift_one(_col_at(o["col"], "col"), m)
            if c is None:
                return None
            o["col"] = col_name(c)
        if kind.endswith("chart") and o.get("at"):
            p = parse_key(o["at"])
            at = _mover(m)(*p) or ((m["at"], p[1]) if row else (p[0], m["at"]))
            o["at"] = key(min(at[0], MAX_ROWS - 1), min(at[1], MAX_COLS - 1))
        return [o]
    if kind in _LINE_OPS:
        if sort:
            return [o] if kind.startswith("insert") else None if kind.startswith("delete") or _tangled(_line_move(o), m) else [o]
        if kind.endswith("rows") != row:
            return [o]
        if "to" in m or "to" in o:
            moved = _line_past(_line_move(o), m)
            return None if moved is None else [_line_op(moved)] if moved else []
        at = int(o["at"]) - 1 if row else _col_at(o["at"], "at")
        n = o.get("n", 1)
        if kind.startswith("insert"):
            x = _shift_one(at, m)
            at = m["at"] if x is None else x
        else:
            if m["by"] > 0 and at < m["at"] < at + n:
                return None  # rows someone else put in between
            got = _span(at, at + n - 1, m)
            if got is None:
                return []
            at, n = got[0], got[1] - got[0] + 1
        return [{**o, "at": at + 1 if row else col_name(at), "n": n}]
    if kind == "col_width" and m["axis"] == "col":
        c = _shift_one(_col_at(o.get("col"), "col"), m)
        return [] if c is None else [{**o, "col": col_name(c)}]
    if kind == "look":
        return [_move_look(o, m)]
    if kind == "rules" and not sort:
        rules = []
        for r in o.get("rules") or []:
            for x in _move_op({"op": "clear", "range": r.get("range")}, m, name, {}):
                rules.append({**r, "range": x["range"], **({"if": _move_formula(r["if"], name, m, 0)} if "if" in r else {})})
        return [{**o, "rules": rules}]
    return [o]


_LINE_OPS = ("insert_rows", "delete_rows", "insert_cols", "delete_cols", "move_rows", "move_cols")


def _line_move(o: dict) -> dict:
    """An op of _LINE_OPS as the move it makes."""
    kind, axis = o["op"].split("_")
    spot = (lambda v: int(v) - 1) if axis == "rows" else (lambda v: _col_at(v, "at"))
    m = {"axis": axis[:-1], "at": spot(o["at"])}
    n = o.get("n", 1)
    return {**m, "by": 0, "n": n, "to": spot(o["to"])} if kind == "move" else {**m, "by": n if kind == "insert" else -n}


def _line_op(m: dict) -> dict:
    name = (lambda x: x + 1) if m["axis"] == "row" else col_name
    o = {"op": f"{'move' if 'to' in m else 'insert' if m['by'] > 0 else 'delete'}_{m['axis']}s", "at": name(m["at"]), "n": m.get("n") or abs(m["by"])}
    return {**o, "to": name(m["to"])} if "to" in m else o


def _line_past(a: dict, b: dict) -> Optional[dict]:
    """Of two moves of the same sheet along one axis, one of them to another place: ``a`` as it is after ``b``.
    {}: nothing is left of it; None: the two are tangled."""
    at = a["at"]
    if "to" in a:
        if "to" in b:
            return None
        n, end = a["n"], at + a["n"]
        got = _span(at, end - 1, b)
        if got is None:
            return {}
        if got[1] - got[0] != n - 1:
            return None
        follower = a["to"] if a["to"] < at else a["to"] + n  # the line it was put before
        place = _shift_one(follower, b)
        place = b["at"] if place is None else place
        return {**a, "at": got[0], "to": place if place <= got[0] else place - n}
    n, t = b["n"], b["to"]
    if a["by"] > 0:  # new lines stay before the line they were put before
        if at == (t if t < b["at"] else t + n):
            return {**a, "at": t}
        return {**a, "at": _shift_one(at + n if at == b["at"] else at, b)}
    last = at - a["by"] - 1
    first, end = _shift_one(at, b), _shift_one(last, b)
    whole = end - first == last - at and (last < b["at"] or at >= b["at"] + n or (at >= b["at"] and last < b["at"] + n))
    return {**a, "at": first} if whole else None


def _tangled(line: dict, m: dict) -> bool:
    """Whether lines put elsewhere touch the rows or columns of the sort ``m``."""
    a, b = (m["r1"], m["r1"] + len(m["order"]) - 1) if line["axis"] == "row" else (m["c1"], m["c2"])
    return min(line["at"], line["to"]) <= b and max(line["at"], line["to"]) + line["n"] - 1 >= a


def _move_past(m: dict, o: dict) -> Optional[dict]:
    """A move of the sheet before the op ``o``, as a move of the sheet after it; None: the two are tangled."""
    kind = o.get("op")
    if kind not in _LINE_OPS:
        return m
    if kind.startswith("move") or "to" in m:
        line = _line_move(o)
        if m["axis"] == "sort":
            return None if _tangled(line, m) else m
        return m if line["axis"] != m["axis"] else _line_past(m, line) or None
    axis = "row" if kind.endswith("rows") else "col"
    q, n = int(o["at"]) - 1 if axis == "row" else _col_at(o["at"], "at"), o.get("n", 1)
    insert = kind.startswith("insert")
    if m["axis"] == "sort":
        a, b = (m["r1"], m["r1"] + len(m["order"]) - 1) if axis == "row" else (m["c1"], m["c2"])
        if (q <= a if insert else q + n <= a):
            by = n if insert else -n
            return {**m, "r1": m["r1"] + by, "order": [r + by for r in m["order"]]} if axis == "row" else {**m, "c1": a + by, "c2": b + by}
        return m if q > b else None
    if m["axis"] != axis:
        return m
    h, k = m["at"], -m["by"]
    if insert:
        if k > 0 and h < q < h + k:
            return None
        return {**m, "at": h + n} if (h >= q if k > 0 else h > q) else m
    if k <= 0:
        return {**m, "at": h if h <= q else max(q, h - n)}
    both = max(0, min(h + k, q + n) - max(h, q))
    return {**m, "at": h if h <= q else max(q, h - n), "by": both - k}


def _move_ops(ops: list, m: dict, name: str, left: dict) -> Optional[list]:
    out = []
    for o in ops:
        if m is None:
            return None
        got = _move_op(o, m, name, left)
        if got is None:
            return None
        out += got
        m = _move_past(m, o)
    return out


def _rebase(st: dict, sh: dict, ops: list, base: int, left: dict, extent: _Extent) -> Optional[list]:
    """The person's ops, made on the sheet as it was at ``base``, for the sheet as it is; without the cells Hermes
    wrote since (they go into ``left``). None: they cannot be fitted (their rows went, or are Hermes' now)."""
    log = [e for e in st["log"] if e["sheet"] == sh["id"] and e["rev"] > base]
    if base < sh["rev"] and (not log or log[0]["rev"] > base + 1):
        return None  # too long ago to know what changed since
    for e in log:
        if e.get("struct") and "moves" not in e:
            return None
        for m in e.get("moves", ()):
            ops = _move_ops(ops, m, sh["name"], left)
            if ops is None:
                return None
            to = _mover(m)
            moved = [(to(*k) or k, v) for k, v in left.items()]
            left.clear()
            left.update(moved)
        if e["by"] == "hermes" and not e.get("follow"):
            ops = _without(sh, ops, e, left, extent)
            if ops is None:
                return None
    return ops


def _without(sh: dict, ops: list, e: dict, left: dict, extent: _Extent) -> Optional[list]:
    """``ops`` without the cells the log entry ``e`` wrote."""
    if "box" in e:
        r1, c1, r2, c2 = e["box"]
    else:
        wrote = set(e.get("wrote", ()) if "moves" in e else e.get("cells", ()) if e.get("v", True) else ())

    def theirs(k: str) -> bool:
        if "box" not in e:
            return k in wrote
        r, c = parse_key(k)
        return r1 <= r <= r2 and c1 <= c <= c2
    out = []
    for o in ops:
        kind = o.get("op")
        if kind == "rules" and e.get("rules"):
            return None
        hit = {k for k in _touched(sh, o, extent)[0] if theirs(k)} if kind in _GUARDED else ()
        if not hit:
            out.append(o)
        elif kind == "set":
            r0, c0 = parse_range(o.get("range"))[:2]
            mine = {}
            for i, line in enumerate(_block(o.get("values"))):
                for j, v in enumerate(line):
                    if v is not None and key(r0 + i, c0 + j) not in hit:
                        mine[r0 + i, c0 + j] = v
                    elif v is not None and sh["cells"].get(key(r0 + i, c0 + j), "") != v:
                        left[r0 + i, c0 + j] = v
            out += _set_ops(mine)
        elif kind == "clear":
            mine = [k for k in _touched(sh, o, extent)[0] if k not in hit]
            left.update((parse_key(k), "") for k in hit)
            out += _set_ops({parse_key(k): "" for k in mine})
        else:
            return None
    return out


def _one(st: dict, sh: dict, o: dict, ctx: dict) -> None:
    kind = o.get("op")
    cells, vals = sh["cells"], sh["vals"]
    if kind == "set":
        r0, c0 = parse_range(o.get("range"))[:2]
        if "values" not in o:
            raise SheetError("invalid", "set needs values: [[...], ...] from the range's top-left cell")
        boxes = _boxes(sh)
        for i, row in enumerate(_block(o.get("values"))):
            for j, v in enumerate(row):
                if v is None:
                    continue
                r, c = r0 + i, c0 + j
                if r >= MAX_ROWS or c >= MAX_COLS:
                    raise SheetError("too_large", f"values reach past {MAX_ROWS} rows x {MAX_COLS} columns")
                v = _value(v, key(r, c))
                k = key(r, c)
                if v == "":
                    if k in cells:
                        del cells[k]
                        ctx["vals"].add(k)
                    if vals.pop(k, None) is not None:
                        ctx["extent"].update([k])
                    continue
                if boxes and any(a <= r <= b2 and b <= c <= d and (r, c) != (a, b) for a, b, b2, d in boxes):
                    ctx["skipped"][k] = v  # a merged cell holds content in its top-left cell only
                    continue
                if cells.get(k, None) != v or type(cells.get(k)) is not type(v):
                    cells[k] = v
                    ctx["vals"].add(k)
                if not _is_formula(v):
                    vals.pop(k, None)
    elif kind == "clear":
        r1, c1, r2, c2 = parse_range(o.get("range"), ctx["extent"])
        for k in _keys_in(cells, r1, c1, r2, c2):
            del cells[k]
            vals.pop(k, None)
            ctx["vals"].add(k)
    elif kind == "format":
        f = _bind(sh, clean_fmt({k: v for k, v in o.items() if k not in ("op", "range")}, "format", allow_null=True))
        if not f:
            raise SheetError("invalid", "format needs keys to set: " + ", ".join(_FMT_KEYS))
        r1, c1, r2, c2 = parse_range(o.get("range"), lambda: (ctx["extent"]()[0] + FMT_PAD, ctx["extent"]()[1]))
        ctx["spread"] = _spend(ctx["spread"], r1, c1, r2, c2, "format")
        _spread(sh, f, r1, c1, r2, c2, ctx["fmt"])
    elif kind == "rules":
        rules = _clean_rules(o.get("rules"), "rules")
        if rules:
            sh["rules"] = rules
        else:
            sh.pop("rules", None)
    elif kind == "merge":
        _merge(sh, o.get("range"), ctx["extent"], ctx["vals"])
    elif kind == "unmerge":
        _unmerge(sh, o.get("range"), ctx["extent"])
    elif kind in ("insert_rows", "delete_rows", "insert_cols", "delete_cols"):
        axis = "row" if kind.endswith("rows") else "col"
        insert = kind.startswith("insert")
        lim = MAX_ROWS if axis == "row" else MAX_COLS
        at = _int(o.get("at"), "at (1-based row)", 1, MAX_ROWS) - 1 if axis == "row" else _col_at(o.get("at"), "at")
        n = _int(o.get("n", 1), "n", 1, lim)
        _structural(st, sh, {"axis": axis, "at": at, "by": n if insert else -n}, ctx)
    elif kind in ("move_rows", "move_cols"):
        _move_lines(st, sh, o, ctx)
    elif kind == "col_width":
        c = _col_at(o.get("col"), "col")
        w = o.get("w")
        if w is None:
            sh["cols"].pop(col_name(c), None)
        else:
            if isinstance(w, bool) or not isinstance(w, (int, float)):
                raise SheetError("invalid", "w is a width in px (40-800)")
            sh["cols"][col_name(c)] = int(min(800, max(40, w)))
    elif kind == "look":
        _set_look(sh, {k: v for k, v in o.items() if k != "op"}, "look")
        if {"names", "tables", "hidden_sheet"} & set(o):
            _check_names(st)
            ctx["outline"] = "hidden_sheet" in o
    elif kind == "rename_name":
        _rename_name(st, sh, o, ctx)
    elif kind == "freeze":
        cur = sh["freeze"]
        sh["freeze"] = _clean_freeze(o.get("rows", cur.get("rows", 0)), o.get("cols", cur.get("cols", 0)), "freeze")
    elif kind == "sort":
        _sort(sh, o, ctx)
    elif kind in ("add_chart", "change_chart") and len(str(o.get("title") or "")) > MAX_TEXT:
        raise SheetError("too_large", f"{kind}: a chart's title is at most {MAX_TEXT} characters")
    elif kind == "add_chart":
        if len(sh["charts"]) >= MAX_CHARTS:
            raise SheetError("too_large", f"at most {MAX_CHARTS} charts in a sheet")
        ch = _clean_chart({k: v for k, v in o.items() if k != "op"}, "add_chart", sh["charts"])
        if ctx["by"] == "user" and re.fullmatch(r"c[0-9a-z]{1,16}", str(o.get("id"))) and all(c["id"] != o["id"] for c in sh["charts"]):
            ch["id"] = o["id"]  # the page names its own, so a chart taken away and put back is the same one
        # never over another chart; one the person puts (a drag, its undo) stays where it is put, over another or not
        # (V6m: dropped near another, it went 620 px away)
        asked, ch["at"] = ch["at"], ch["at"] if ctx["by"] == "user" else _place_chart(sh, ch)
        sh["charts"].append(ch)
        ctx["charts"].append({"id": ch["id"], "at": ch["at"], **({"asked": asked} if asked != ch["at"] else {})})
    elif kind in ("change_chart", "delete_chart"):
        cid = o.get("id")
        old = next((c for c in sh["charts"] if c["id"] == cid), None)
        if not old:
            raise SheetError("absent", f"no chart {cid!r} in this sheet (it has {', '.join(c['id'] for c in sh['charts']) or 'none'})")
        new = [] if kind == "delete_chart" else [{**_clean_chart({**old, **{k: v for k, v in o.items() if k != "op"}}, kind, []), "id": cid}]
        i = sh["charts"].index(old)
        sh["charts"] = sh["charts"][:i] + new + sh["charts"][i + 1:]
    elif kind == "add_sheet":
        if len(st["sheets"]) >= MAX_SHEETS:
            raise SheetError("too_large", f"at most {MAX_SHEETS} sheets")
        new = sheet_from_spec({k: v for k, v in o.items() if k != "op"}, "add_sheet", [s["name"] for s in st["sheets"]])
        st["sheets"].append(new)
        ctx["new"], ctx["outline"] = new["id"], True
    elif kind == "rename_sheet":
        name = _check_name(o.get("name"), "rename_sheet")
        if any(s is not sh and s["name"].casefold() == name.casefold() for s in st["sheets"]):
            raise SheetError("invalid", f"a sheet is already named {name!r}")
        old = sh["name"].casefold()
        if name != sh["name"]:
            def cb(sheet, k, e1, e2):
                return (quote_name(name) + "!", None) if sheet is not None and sheet.casefold() == old else None
            _rewrite_all(st, lambda s: cb, ctx["rewrote"])
            sh["name"] = name
        ctx["outline"] = True
    elif kind == "delete_sheet":
        if len(st["sheets"]) == 1:
            raise SheetError("invalid", "a workbook keeps at least one sheet")
        st["sheets"] = [s for s in st["sheets"] if s is not sh]
        _rewrite_all(st, lambda s: _any_ref(sh["name"], "#REF!"), ctx["rewrote"])
        ctx["outline"] = ctx["deleted"] = ctx["struct"] = True
        if all((s.get("look") or {}).get("hidden_sheet") for s in st["sheets"]):
            _set_look(st["sheets"][0], {"hidden_sheet": False}, "look")
    elif kind == "restore_sheet":
        if ctx["by"] == "hermes":
            raise SheetError("invalid", "bringing a deleted sheet back is the user's to do")
        new = _restored(ctx["aid"], st, o.get("id"))
        ctx["new"], ctx["outline"] = new["id"], True
    elif kind == "move_sheet":
        to = _int(o.get("to"), "to (0-based position)", 0, len(st["sheets"]) - 1)
        st["sheets"].remove(sh)
        st["sheets"].insert(to, sh)
        ctx["outline"] = True
    elif kind == "duplicate_sheet":
        if len(st["sheets"]) >= MAX_SHEETS:
            raise SheetError("too_large", f"at most {MAX_SHEETS} sheets")
        name = _check_name(o.get("name"), "duplicate_sheet")
        if any(s["name"].casefold() == name.casefold() for s in st["sheets"]):
            raise SheetError("invalid", f"a sheet is already named {name!r}")
        new = _duplicate(sh, name, _names(st))
        st["sheets"].insert(st["sheets"].index(sh) + 1, new)
        ctx["new"], ctx["outline"] = new["id"], True
    else:
        raise SheetError("invalid", f"unknown op {kind!r} (set, clear, format, insert_rows, delete_rows, insert_cols, "
                                    "delete_cols, move_rows, move_cols, col_width, freeze, look, sort, merge, unmerge, rules, add_chart, change_chart, delete_chart, add_sheet, "
                                    "rename_sheet, delete_sheet, move_sheet, duplicate_sheet, rename_name)")


def _rename_name(st: dict, sh: dict, o: dict, ctx: dict) -> None:
    """A named range's or a table's other name, in every formula that uses it."""
    old, new = str(o.get("name")), _good_name(str(o.get("to")), "to")
    look = sh.get("look") or {}
    part = next((k for k in ("names", "tables") if old in (look.get(k) or {})), None)
    if not part:
        raise SheetError("absent", f"this sheet has no named range or table {old!r}")
    sh["look"] = {**look, part: {new if k == old else k: v for k, v in look[part].items()}}
    _check_names(st)
    _rewrite_all(st, lambda s: None, ctx["rewrote"], lambda f: map_names(f, _renamer({old: new})))
    ctx["outline"] = True


def _renamer(names: dict):
    """A map_names callback: a name (or the table before a column) as another."""
    to = {k.casefold(): v for k, v in names.items()}

    def cb(word):
        head, dot, column = word.partition(".")
        return to[head.casefold()] + dot + column if head.casefold() in to else None
    return cb


def _restored(aid: str, st: dict, sid) -> dict:
    """A deleted sheet back in its place, and the formulas that named it as they were (those not changed since). What
    happened to the other sheets meanwhile happens to its formulas now."""
    x = next((x for x in reversed(st["snaps"]) if x["sheet"] == sid and x.get("gone")), None)
    if not x or any(s["id"] == sid for s in st["sheets"]):
        raise SheetError("absent", f"no deleted sheet {sid!r}")
    if len(st["sheets"]) >= MAX_SHEETS:
        raise SheetError("too_large", f"at most {MAX_SHEETS} sheets")
    was = _kept(aid, x)
    refs, place, others = was.pop("refs", {}), was.pop("place", len(st["sheets"])), was.pop("others", {})
    taken, name, n = {s["name"].casefold() for s in st["sheets"]}, was["name"], 2
    while name.casefold() in taken:
        name, n = f"{was['name'][:36]} {n}", n + 1
    new = {"id": sid, "rev": x["rev"] + 1, "vals": {}, **was}
    live, called = {s["id"]: s for s in st["sheets"]}, {was["name"].casefold(): name}
    moves = {i: _moves_since(st, live[i], rev) if i in live else None for i, (_, rev) in others.items()}
    for i, (old, _) in others.items():
        if moves[i] is None:  # gone, or no longer known where its cells went: an error to see, never another cell
            _rewrite_all({"sheets": [new]}, lambda s, old=old: _any_ref(old, "#REF!"))
            continue
        for m in moves[i]:
            if m["axis"] != "sort":
                _rewrite_all({"sheets": [new]}, lambda s, old=old, m=m: _struct_cb(old, s["name"], m))
        called[old.casefold()] = live[i]["name"]
    _rewrite_all({"sheets": [new]}, lambda s: lambda sheet, k, e1, e2: (
        (quote_name(called[sheet.casefold()]) + "!", None) if sheet is not None and called.get(sheet.casefold(), sheet) != sheet else None))
    new["name"] = name
    st["sheets"].insert(place, new)
    _check_names(st)
    if name == was["name"]:
        for s in st["sheets"]:
            if moves.get(s["id"]) is None:
                continue
            back = {}
            for k, (old, broken) in refs.get(s["id"], {}).items():
                at = parse_key(k)
                for m in moves[s["id"]]:
                    at = at and _mover(m)(*at)
                if at and s["cells"].get(key(*at)) == broken:
                    back[key(*at)] = old
            if back:
                s["cells"].update(back)
                s["rev"] += 1
                _log(st, {"sheet": s["id"], "rev": s["rev"], "by": "user", "cells": sorted(back)[:MAX_LOG_CELLS], "at": time.time(),
                          **({"many": True} if len(back) > MAX_LOG_CELLS else {})})
    return new


def _any_ref(name: str, to):
    """A map_refs callback: every reference that names the sheet ``name`` becomes ``to``."""
    return lambda sheet, k, e1, e2: to if sheet is not None and sheet.casefold() == name.casefold() else None


def _moves_since(st: dict, sh: dict, rev: int) -> Optional[list]:
    """How the sheet's rows, columns and cells changed places after ``rev``; None: no longer known."""
    log = [e for e in st["log"] if e["sheet"] == sh["id"] and e["rev"] > rev]
    if sh["rev"] > rev and (not log or log[0]["rev"] > rev + 1) or any(e.get("struct") and "moves" not in e for e in log):
        return None
    return [m for e in log for m in e.get("moves", ())]


def _duplicate(sh: dict, name: str, taken: dict) -> dict:
    """A copy of a sheet (cells, formats, widths, merges, rules, charts) named ``name``: a formula that names
    the sheet itself names the copy; references to other sheets stay as they are. A table gets a name of its own; a
    named range stays the first sheet's."""
    new = copy.deepcopy(sh)
    new.update(id=_new_id(), name=name, rev=1)
    own = sh["name"].casefold()

    def to_copy(sheet, k, e1, e2):
        return (quote_name(name) + "!", None) if sheet is not None and sheet.casefold() == own else None
    _rewrite_all({"sheets": [new]}, lambda s: to_copy)
    look = new.get("look") or {}
    look.pop("names", None)
    look.pop("hidden_sheet", None)
    if look.get("tables"):
        names = {}
        for t in look["tables"]:
            n = 2
            while f"{t}_{n}".casefold() in taken:
                n += 1
            names[t] = f"{t}_{n}"
        look["tables"] = {names[k]: v for k, v in look["tables"].items()}
        _rewrite_all({"sheets": [new]}, lambda s: None, None, lambda f: map_names(f, _renamer(names)))
    return new


def _rewrite_all(st: dict, cb_for, rewrote: Optional[dict] = None, change=None) -> None:
    """Run a reference rewrite over every formula of the workbook; ``cb_for(sheet)`` gives the
    map_refs callback for the formulas of that sheet (unprefixed references point into it).
    ``rewrote`` takes what changed: {sheet id: {cell: the formula before}}; ``change``: another rewrite in its place."""
    for s in st["sheets"]:
        cb = cb_for(s)
        anew = change or (lambda f, cb=cb: map_refs(f, cb))
        for k, v in s["cells"].items():
            if _is_formula(v):
                nv = anew(v)
                if nv != v:
                    s["cells"][k] = nv
                    if rewrote is not None:
                        rewrote.setdefault(s["id"], {}).setdefault(k, v)
        if s.get("rules"):  # new rule objects: a snapshot may share the old ones
            s["rules"] = [{**r, "if": anew(r["if"])} if "if" in r else r for r in s["rules"]]


def _move_lines(st: dict, sh: dict, o: dict, ctx: dict) -> None:
    """Rows or columns put elsewhere: {at, n, to} (to: where the first of them is afterwards)."""
    rows = o["op"] == "move_rows"
    lim, words = (MAX_ROWS, "rows") if rows else (MAX_COLS, "columns")
    n = _int(o.get("n", 1), "n", 1, lim)
    at, to = (_int(o.get(k), f"{k} (1-based row)", 1, MAX_ROWS) - 1 if rows else _col_at(o.get(k), k) for k in ("at", "to"))
    if max(at, to) + n > lim:
        raise SheetError("invalid", f"there are only {lim} {words}")
    if at == to:
        return
    first, last = min(at, to), max(at, to) + n - 1
    for name, box in zip(sh.get("merges") or (), _boxes(sh)):
        a, b = (box[0], box[2]) if rows else (box[1], box[3])
        if a <= last and b >= first and a != b and not (at <= a and b < at + n) and not (first <= a and b <= last and (b < at or a >= at + n)):
            raise SheetError("invalid", f"the merged cell {name} is in the way of moving {words}: unmerge it first")
    _structural(st, sh, {"axis": "row" if rows else "col", "at": at, "by": 0, "n": n, "to": to}, ctx)


def _structural(st: dict, sh: dict, move: dict, ctx: dict) -> None:
    axis, at, n, insert = move["axis"], move["at"], abs(move["by"]), move["by"] > 0
    nr, nc = used(sh)
    lim = MAX_ROWS if axis == "row" else MAX_COLS
    if insert and (nr if axis == "row" else nc) + n > lim:
        raise SheetError("too_large", f"a sheet holds at most {MAX_ROWS} rows x {MAX_COLS} columns")
    i = 0 if axis == "row" else 1

    places: dict = {}  # of each row or column, worked out once

    def carry(m: dict, log: Optional[set]) -> dict:
        out = {}
        for k, v in m.items():
            p = parse_key(k)
            x = p[i]
            if x not in places:
                places[x] = _shift_one(x, move)
            y = places[x]
            if y is None:
                if log is not None:
                    log.add(k)
            elif y < lim:
                out[key(y, p[1]) if axis == "row" else key(p[0], y)] = v
        return out

    sh["cells"] = carry(sh["cells"], ctx["vals"])
    sh["fmt"] = carry(sh["fmt"], None)
    if insert and 0 < at and at + n < lim:
        # Rows or columns put inside a run of dropdowns or checkboxes are that too.
        fmt = sh["fmt"]
        for k, f in list(fmt.items()):
            p = parse_key(k)
            if p[i] != at - 1 or ("opt" not in f and "check" not in f):
                continue
            after = fmt.get(key(at + n, p[1]) if axis == "row" else key(p[0], at + n)) or {}
            keep = {a: f[a] for a in ("opt", "check") if a in f and after.get(a) == f[a]}
            for y in range(at, at + n) if keep else ():
                fmt[key(y, p[1]) if axis == "row" else key(p[0], y)] = dict(keep)
    sh["vals"] = carry(sh["vals"], None)
    if axis == "col":
        widths = {}
        for name, w in sh["cols"].items():
            y = _shift_one(col_index(name), move)
            if y is not None and y < MAX_COLS:
                widths[col_name(y)] = w
        sh["cols"] = widths
    f = sh["freeze"]["rows" if axis == "row" else "cols"]
    if insert and at < f:
        f += n
    elif not insert:
        f -= max(0, min(f, at + n) - at)
    sh["freeze"]["rows" if axis == "row" else "cols"] = f

    def moved(rng: str) -> Optional[tuple]:
        """A range after the move: (its box, how far its first row or column was cut off) or None when all of it went."""
        b = list(parse_range(rng))
        res = _span(b[i], b[i + 2], move)
        if res is None or res[0] >= lim:
            return None
        cut = at + n - b[i] if at <= b[i] < at + n and not insert else 0
        b[i], b[i + 2] = res[0], min(res[1], lim - 1)
        return tuple(b), cut

    merges = []
    for m in sh.get("merges") or ():
        got = moved(m)
        if got and (got[0][0], got[0][1]) != (got[0][2], got[0][3]):
            merges.append(range_name(*got[0]))
    if merges:
        sh["merges"] = merges
    else:
        sh.pop("merges", None)
    rules = []
    for r in sh.get("rules") or ():
        got = moved(r["range"])
        if not got:
            continue
        r = {**r, "range": range_name(*got[0])}
        if got[1] and "if" in r:  # its first rows or columns went: the formula is now written for the first one left
            r["if"] = shift_refs(r["if"], got[1] if axis == "row" else 0, got[1] if axis == "col" else 0)
        rules.append(r)
    if rules:
        sh["rules"] = rules
    else:
        sh.pop("rules", None)

    if sh.get("look"):
        sh["look"] = {k: v for k, v in _move_look(sh["look"], move).items() if v not in ({}, None)}
    _rewrite_all(st, lambda s: _struct_cb(sh["name"], s["name"], move), ctx["rewrote"])
    charts = []
    for ch in sh["charts"]:
        rng = map_refs(ch["range"], _struct_cb(sh["name"], sh["name"], move))
        if rng == "#REF!":
            continue
        p = parse_key(ch.get("at") or "A1")
        y = _shift_one(p[i], move)
        y = min(at if y is None else y, lim - 1)
        charts.append({**ch, "range": rng, "at": key(y, p[1]) if axis == "row" else key(p[0], y)})
    sh["charts"] = charts
    ctx["struct"] = True
    ctx["moves"].append(move)


def _sort_key(sh: dict, k: str):
    v = sh["cells"].get(k)
    if _is_formula(v):
        v = sh["vals"].get(k)
    if v is None or v == "":
        return None
    if isinstance(v, bool):
        return (2, int(v), "")
    if isinstance(v, (int, float)):
        return (0, v, "")
    return (1, 0, str(v.get("error") if isinstance(v, dict) else v).casefold())


def _sort(sh: dict, o: dict, ctx: dict) -> None:
    nr, nc = used(sh)
    r1, c1, r2, c2 = parse_range(o.get("range"), (nr, nc))
    kc = _col_at(o.get("col"), "col") if o.get("col") is not None else c1
    if not c1 <= kc <= c2:
        raise SheetError("invalid", f"col {col_name(kc)} is outside the range {range_name(r1, c1, r2, c2)}")
    for m, (a, b, c, d) in zip(sh.get("merges") or (), _boxes(sh)):
        if not (c < r1 or a > r2 or d < c1 or b > c2):
            raise SheetError("invalid", f"the merged cell {m} is in the way of sorting {range_name(r1, c1, r2, c2)}: unmerge it first")
    rows = list(range(r1, r2 + 1))
    keyed = [(r, _sort_key(sh, key(r, kc))) for r in rows]
    full = sorted((x for x in keyed if x[1] is not None), key=lambda x: x[1], reverse=bool(o.get("desc")))
    order = [r for r, _ in full] + [r for r, kk in keyed if kk is None]
    if order == rows:
        return
    dest = {src: new_r for new_r, src in zip(rows, order) if new_r != src}
    moved = {}
    for i, m in enumerate((sh["cells"], sh["fmt"], sh["vals"])):
        for k in _keys_in(m, r1, c1, r2, c2):
            r, c = parse_key(k)
            if r in dest:
                moved.setdefault((r, c), [None, None, None])[i] = m.pop(k)
    for (r, c), (v, f, val) in moved.items():
        to = dest[r]
        k = key(to, c)
        if v is not None:
            sh["cells"][k] = shift_refs(v, to - r, 0) if _is_formula(v) else v
            ctx["vals"].update((k, key(r, c)))
        if f is not None:
            sh["fmt"][k] = f
            ctx["fmt"].update((k, key(r, c)))
        if val is not None:
            sh["vals"][k] = val
    ctx["moves"].append({"axis": "sort", "r1": r1, "c1": c1, "c2": c2, "order": order})


# ----------------------------------------------------------------------------- the page's computed values

def set_vals(aid: str, sheet: Optional[str], rev, vals) -> dict:
    """What the page computed for the formula cells, merged in (null drops one). Ignored unless
    ``rev`` is the sheet's current rev. No rev bump: values are not edits."""
    if not isinstance(vals, dict):
        raise SheetError("invalid", "vals is {cell: value}")
    with _writing(aid):
        st = load(aid)
        sh = _sheet(st, sheet)
        if rev is None or int(rev) != sh["rev"]:
            return {"ok": False, "ignored": True, "rev": sh["rev"]}
        calc.merge(sh["vals"], vals, _value, parse_key, MAX_ROWS * MAX_COLS)  # the check the server's own values pass too
        spills = bool(_pivots(sh))
        for k in vals:
            if not _is_formula(sh["cells"].get(k)) and not (spills and k not in sh["cells"]):
                sh["vals"].pop(k, None)
        sh["vals_at"] = time.time()
        _append(aid, st, sh, [k for k in vals if parse_key(k)], whole=False, durable=False)  # computed again if lost
        return {"ok": True, "rev": sh["rev"]}


# ----------------------------------------------------------------------------- history
MAX_SNAPS = 60            # versions of a workbook
MAX_SNAP_CELLS = 200_000  # all snapshots together keep at most this many cells
SNAP_GAP = 120            # seconds: edits by the same author closer than this share one version


def _forget(aid: str, d: Path) -> None:
    _CACHE.pop(aid, None)


store.on_forget(_forget)


# The edits of a workbook by one author make a window of at most SNAP_GAP; the workbook as a window left it is kept, once,
# when the next one opens: a version, {n, by, at, sheets: [[id, rev], ...] in their order} in the state's "books". Each sheet
# in it is a file (history/<sheet>-<rev>.json, listed in "snaps"), written once however many versions hold it. The
# window still open is the workbook itself. "windows": the open one ("book"), and who last changed each sheet (by its id).
def _snap_path(aid: str, x: dict) -> Path:
    return store._dir(aid) / "sheet" / "history" / f"{x['sheet']}-{x['rev']}.json"


_SNAP_KEYS = ("cells", "fmt", "cols", "freeze", "charts", "rules", "merges", "look", "lists", "list_colors")


def _keep_snap(aid: str, st: dict, sh: dict, gone: bool = False, **more) -> None:
    """The sheet as it is, in a file; gone: it was just deleted (kept for restore_sheet)."""
    if not gone and any(x["sheet"] == sh["id"] and x["rev"] == sh["rev"] for x in st["snaps"]):
        return
    w = st["windows"].get(sh["id"]) or {"by": "start", "at": time.time()}
    x = {"sheet": sh["id"], "rev": sh["rev"], "by": w["by"], "at": w["at"], "cells": len(sh["cells"]), **({"gone": True} if gone else {})}
    _write_snap(aid, st, x, {"name": sh["name"], **{k: sh[k] for k in _SNAP_KEYS if sh.get(k) is not None}, **more})


def _write_snap(aid: str, st: dict, x: dict, content: dict) -> None:
    p = _snap_path(aid, x)
    p.parent.mkdir(parents=True, exist_ok=True)
    store.write_atomic(p, json.dumps(content, ensure_ascii=False, separators=(",", ":")))
    st["snaps"] = [y for y in st["snaps"] if (y["sheet"], y["rev"]) != (x["sheet"], x["rev"])] + [x]


def _drop_old(aid: str, st: dict) -> None:
    """The oldest versions and snapshots go until the rest is within the limits; the newest two versions stay."""
    snaps, books = list(st["snaps"]), list(st["books"])
    while len(books) >= MAX_SNAPS or sum(x["cells"] for x in snaps) > MAX_SNAP_CELLS:
        held = {(sid, rev) for b in books for sid, rev in b["sheets"]}
        alone = next((x for x in snaps if (x["sheet"], x["rev"]) not in held and x["at"] < books[0]["at"]), None)
        if alone:  # of a deleted sheet, or an older plugin's
            gone = [alone]
        elif len(books) > 2:
            first = books.pop(0)
            held = {(sid, rev) for b in books for sid, rev in b["sheets"]}
            gone = [x for x in snaps if [x["sheet"], x["rev"]] in first["sheets"] and (x["sheet"], x["rev"]) not in held]
        else:
            break
        for x in gone:
            snaps.remove(x)
            _snap_path(aid, x).unlink(missing_ok=True)
    st["snaps"], st["books"] = snaps, books


def _open_window(aid: str, st: dict, by: str, anew: bool = False) -> bool:
    """Before an edit by ``by``: keeps the workbook as it is when that edit starts a new window; whether it does."""
    windows, now = st["windows"], time.time()
    w = windows.get("book") or max(windows.values(), key=lambda x: x["at"], default=None)
    if "book" in windows and not anew and w["by"] == by and now - w["start"] < SNAP_GAP:
        w["at"] = now
        return False
    for sh in st["sheets"]:
        _keep_snap(aid, st, sh)
    n = st["books"][-1]["n"] + 1 if st["books"] else 1
    st["books"] = st["books"] + [{"n": n, "by": w["by"] if w else "start", "at": w["at"] if w else now,
                                  "sheets": [[sh["id"], sh["rev"]] for sh in st["sheets"]]}]
    _drop_old(aid, st)
    windows["book"] = {"by": by, "start": now, "at": now}
    return True


def _seen_by(st: dict, sid: str, by: str) -> None:
    now = time.time()
    st["windows"][sid] = {"by": by, "start": now, "at": now}


def _split_history(aid: str, st: dict) -> None:
    """The snapshots of an older version of the plugin (all in history.json) as files of their own."""
    old = store._dir(aid) / "sheet" / "history.json"
    try:
        h = json.loads(old.read_text(encoding="utf-8"))
        snaps = h["snaps"] if h.get("version") == st["version"] else []
    except (OSError, ValueError, KeyError):
        snaps = []
    st["snaps"], st["books"], st["windows"] = [], [], {}
    revs = {s["id"]: s["rev"] for s in st["sheets"]}
    for x in snaps:
        if revs.get(x["sheet"]) == x["rev"]:
            st["windows"][x["sheet"]] = {"by": x["by"], "start": x["at"], "at": x["at"]}
        else:
            _write_snap(aid, st, {**{k: x[k] for k in ("sheet", "rev", "by", "at")}, "cells": len(x["cells"])},
                        {k: v for k, v in x.items() if k in ("name", *_SNAP_KEYS)})
    _save(aid, st)
    old.unlink(missing_ok=True)


def history(aid: str, sheet: Optional[str] = None) -> dict:
    """The sheet's states, newest first: {rev, by, at, cells (count)}; ``book``: the workbook's versions with this sheet
    in them, newest first: {n, by, at}. -n stands for one where a rev is asked for (at_rev, restore)."""
    st = load(aid)
    sh = _sheet(st, sheet)
    held = {(sid, rev) for b in st["books"] for sid, rev in b["sheets"]}
    old = [{"n": -x["rev"], "by": x["by"], "at": x["at"]} for x in st["snaps"]  # an older plugin's: of this sheet alone
           if x["sheet"] == sh["id"] and not x.get("gone") and (sh["id"], x["rev"]) not in held]
    book = old + [{k: b[k] for k in ("n", "by", "at")} for b in st["books"] if any(sid == sh["id"] for sid, _ in b["sheets"])]
    return {"sheet": sh["id"], "rev": sh["rev"], "book": book[::-1],
            "snaps": [{k: x[k] for k in ("rev", "by", "at", "cells")} for x in reversed(_states(st, sh))]}


def _states(st: dict, sh: dict) -> list:
    out = [x for x in st["snaps"] if x["sheet"] == sh["id"] and not x.get("gone")]
    w = st["windows"].get(sh["id"])
    return out + [{"sheet": sh["id"], "rev": sh["rev"], "by": w["by"], "at": w["at"], "cells": len(sh["cells"])}] \
        if w and not (out and out[-1]["rev"] == sh["rev"]) else out


def _kept(aid: str, x: dict) -> dict:
    try:
        return json.loads(_snap_path(aid, x).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        raise SheetError("absent", f"the snapshot of rev {x['rev']} cannot be read") from None


def _book(st: dict, n: int) -> dict:
    book = next((b for b in st["books"] if b["n"] == n), None)
    if not book:
        raise SheetError("absent", "that version is no longer kept")
    return book


def _snap_at(aid: str, st: dict, sh: dict, rev: int) -> dict:
    if int(rev) < 0:
        book = _book(st, -int(rev))
        rev = next((r for sid, r in book["sheets"] if sid == sh["id"]), 0)
        return {**_snap_at(aid, st, sh, rev), "by": book["by"], "at": book["at"]}
    cands = [x for x in _states(st, sh) if x["rev"] <= int(rev)]
    if not cands:
        raise SheetError("absent", f"no snapshot at or before rev {rev}")
    x = cands[-1]
    if x["rev"] == sh["rev"]:
        return {**sh, **x, "cells": dict(sh["cells"])}
    return {**x, **_kept(aid, x)}


def at_rev(aid: str, sheet: Optional[str], rev: int, *, agent: bool = False, range: Optional[str] = None) -> dict:
    """The sheet as it was at ``rev`` (the newest snapshot at or before it; -n: in that version of the workbook), in the
    shape of a read."""
    st = load(aid)
    sh = _sheet(st, sheet)
    x = _snap_at(aid, st, sh, rev)
    then = {"id": sh["id"], "rev": -x["rev"], "name": x["name"], "cells": x["cells"], "fmt": x["fmt"], "vals": {},
            "cols": x["cols"], "freeze": x["freeze"], "charts": x["charts"], "vals_at": time.time(),
            "rules": x.get("rules"), "merges": x.get("merges"), "look": x.get("look")}
    out = {"sheet": sh["id"], "name": x["name"], "rev": x["rev"], "current_rev": sh["rev"], "by": x["by"], "at": x["at"]}
    v = _view(st, then, range, agent, not agent)
    v.pop("values", None)
    v.pop("stale", None)
    out.update(v)
    if int(rev) < 0 and not agent:  # what its formulas read, as it was then: the page computes them
        live = {s["id"]: s for s in st["sheets"]}
        out["book"] = [{"id": sid} if sid == sh["id"] or sid in live and live[sid]["rev"] == r else
                       {"id": sid, **{k: v for k, v in _kept(aid, {"sheet": sid, "rev": r}).items() if k in ("name", "cells", "look")}}
                       for sid, r in _book(st, -int(rev))["sheets"]]
    return out


def restore(aid: str, sheet: Optional[str], rev: int) -> dict:
    """Bring the workbook back to a version of it (``rev``: -n, see history), every sheet, their names and their order, by the
    person; the version made just before it undoes it. A ``rev`` of the sheet: that sheet alone, from an older plugin,
    which kept one sheet at a time. ``ok`` false, why "links": formulas between the sheets would then point to the
    wrong cells."""
    with _writing(aid):
        st = load(aid)
        sh = _sheet(st, sheet)
        if int(rev) < 0:
            then = _book(st, -int(rev))["sheets"]
            live = {s["id"]: s for s in st["sheets"]}
            kept = {sid: _kept(aid, {"sheet": sid, "rev": r}) for sid, r in then if sid not in live or live[sid]["rev"] != r}
            _open_window(aid, st, "restore", anew=True)
            st["sheets"] = [_as_it_was(st, sid, kept[sid], live.get(sid)) if sid in kept else live[sid] for sid, _ in then]
            for s in st["sheets"]:
                if s["id"] in kept:
                    _restored_rev(st, s, next(r for sid, r in then if sid == s["id"]))
            sh = next((s for s in st["sheets"] if s["id"] == sh["id"]), st["sheets"][0])
        else:
            x = _snap_at(aid, st, sh, rev)
            if not any([sh["id"], x["rev"]] in b["sheets"] for b in st["books"]) and _links_moved(st, sh, x):
                return {"ok": False, "why": "links"}
            _open_window(aid, st, "restore", anew=True)
            back = _as_it_was(st, sh["id"], x, sh)
            st["sheets"][st["sheets"].index(sh)] = sh = {**back, "name": sh["name"], "vals": {k: v for k, v in sh["vals"].items() if _is_formula(back["cells"].get(k))}}
            _restored_rev(st, sh, x["rev"])
        for s in st["sheets"]:
            s["vals_at"] = 0  # computed again: what a formula reads may be on another sheet
        st["edits"] = st.get("edits", 0) + 1
        _save(aid, st)
        store.edited(aid)
        return {"ok": True, "sheet": sh["id"], "rev": sh["rev"], "restored": int(rev), "sheets": overview(st)}


def _as_it_was(st: dict, sid: str, x: dict, now: Optional[dict]) -> dict:
    """A sheet of a snapshot's content, its rev the last one it had."""
    x = copy.deepcopy(x)
    revs = [y["rev"] for y in st["snaps"] + st["log"] if y["sheet"] == sid] + [now["rev"] if now else 0]
    out = {"id": sid, "name": x["name"], "rev": max(revs), "vals": {}, "vals_at": 0, **{k: x[k] for k in _SNAP_KEYS if x.get(k) is not None}}
    for k in ("lists", "list_colors"):  # a snapshot of an older plugin has none; ids are never used again, so both have room
        if now and now.get(k):
            out[k] = {**now[k], **(out.get(k) or {})}
    lists = out.get("lists") or {}
    for k in [k for k, f in out["fmt"].items() if "opt" in f and f["opt"] not in lists]:
        out["fmt"][k] = {a: v for a, v in out["fmt"][k].items() if a != "opt"}  # (a new one: cells share theirs)
        if not out["fmt"][k]:
            del out["fmt"][k]
    return out


def _restored_rev(st: dict, sh: dict, was: int) -> None:
    sh["rev"] += 1
    _seen_by(st, sh["id"], "restore")
    _log(st, {"sheet": sh["id"], "rev": sh["rev"], "by": "user", "cells": [], "at": time.time(), "struct": True, "restored": was})


def _links_moved(st: dict, sh: dict, x: dict) -> bool:
    """Whether the sheet's state ``x`` and the other sheets as they are may name each other's cells by where they are not."""
    others = [s for s in st["sheets"] if s is not sh]
    named = set()

    def note(sheet, k, e1, e2):
        named.add(sheet.casefold() if sheet is not None else "")

    def names(cells):
        named.clear()
        for v in cells.values():
            if _is_formula(v):
                map_refs(v, note)
        return set(named)
    linked = any(sh["name"].casefold() in names(s["cells"]) for s in others) or names(x["cells"]) - {"", sh["name"].casefold(), x["name"].casefold()}
    known = len(st["log"]) < MAX_LOG or st["log"][0]["at"] <= x["at"]
    return bool(linked) and not (known and not any(e["at"] > x["at"] and (e.get("struct") or "moves" in e) for e in st["log"]))
