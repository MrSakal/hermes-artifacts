"""A spreadsheet file (.xlsx, .csv, .tsv) as a sheet artifact's sheet.json, with the standard library only.

xlsx: values, formulas (shared ones expanded), sheet names, column widths, frozen rows/columns,
text looks, fills, alignment and number formats, dropdowns (list validations written inline), cell borders (as thin
lines), merged cells, conditional formats (expression rules and colour scales); dates become ``YYYY-MM-DD``
text; tables, defined names, row and column groups, hidden sheets, links, whole-sheet protection and 0-1 data bars
(progress). What a file holds beyond that is named in ``left_out``.
csv/tsv: the separator is sniffed (, ; tab), UTF-8 with or without BOM, else cp1250; numbers,
booleans and dates are typed.
"""

from __future__ import annotations

import csv
import datetime as _dt
import io
import posixpath
import re
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

from .sheets import (_BAD_NAME, _GOOD_NAME, _LINK, _is_formula, column_word, MAX_COLS, MAX_MERGES, MAX_OPTION, MAX_OPTIONS, MAX_BANDS, MAX_ROWS, MAX_RULES,
                     MAX_SHEETS, MAX_TEXT, col_name, key, parse_key, range_name, shift_refs)

MAX_XML_BYTES = 200 * 1024 * 1024  # all the parts read together, unpacked


def to_sheet_json(path) -> dict:
    p = Path(path)
    ext = p.suffix.lower()
    if ext == ".xlsx":
        return _xlsx(p)
    if ext in (".csv", ".tsv", ".txt"):
        return _csv(p, "\t" if ext == ".tsv" else None)
    raise ValueError(f"a sheet is made from .xlsx, .csv or .tsv, not {ext or 'this file'}")


def _title(p: Path) -> str:
    return (p.stem.replace("_", " ").strip() or "Sheet")


def _name(raw: str, taken: list) -> str:
    base = _BAD_NAME.sub("_", str(raw or "")).strip()[:40] or "Sheet"
    name, i = base, 2
    while name.casefold() in (t.casefold() for t in taken):
        suffix = f" ({i})"
        name, i = base[: 40 - len(suffix)] + suffix, i + 1
    return name


def _shorten(cells: dict, name: str, left_out: list) -> None:
    """Texts cut to what a cell holds; a formula that long is left out, half of it would be another formula."""
    long = [k for k, v in cells.items() if isinstance(v, str) and len(v) > MAX_TEXT]
    for k in long:
        if _is_formula(cells[k]):
            del cells[k]
        else:
            cells[k] = cells[k][:MAX_TEXT]
    if long:
        left_out.append(f"{name}: what is past {MAX_TEXT} characters in {', '.join(long[:10])}"
                        + (f" and {len(long) - 10} more cells" if len(long) > 10 else ""))


def _rows(cells: dict) -> list:
    nr = nc = 0
    for k in cells:
        r, c = parse_key(k)
        nr, nc = max(nr, r + 1), max(nc, c + 1)
    rows = [[None] * nc for _ in range(nr)]
    for k, v in cells.items():
        r, c = parse_key(k)
        rows[r][c] = v
    for row in rows:
        while row and row[-1] is None:
            row.pop()
    return rows


# ----------------------------------------------------------------------------- CSV

_NUM = re.compile(r"^[+-]?(\d+([.,]\d+)?|\d{1,3}([  .,]\d{3})+([.,]\d+)?)([eE][+-]?\d+)?$")


def _typed(s: str, sep: str):
    t = s.strip()
    if t == "":
        return None
    if t.upper() in ("TRUE", "FALSE", "IGAZ", "HAMIS"):
        return t.upper() in ("TRUE", "IGAZ")
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?)?", t):
        return t[:16]
    m = re.fullmatch(r"(\d{4})\.\s?(\d{1,2})\.\s?(\d{1,2})\.?", t)
    if m:
        try:
            return _dt.date(int(m[1]), int(m[2]), int(m[3])).isoformat()
        except ValueError:
            return s
    if _NUM.match(t) and not re.match(r"0\d|\+\d{8}", t):  # 0123, +36301234567: a code, a phone number, kept as text
        n = t.replace(" ", "").replace(" ", "")
        # The decimal mark: "," when the file separates with ";" (or "," is the last mark and "." groups).
        if "," in n and "." in n:
            n = n.replace(".", "").replace(",", ".") if n.rfind(",") > n.rfind(".") else n.replace(",", "")
        elif "," in n:
            n = n.replace(",", ".") if sep != "," and n.count(",") == 1 else n.replace(",", "")
        try:
            f = float(n)
            return int(f) if f.is_integer() and abs(f) < 1e15 and "e" not in n.lower() else f
        except ValueError:
            pass
    return s[1:] if re.match(r"'[+\-@]", s) else s  # the ' an export puts before text that would run as a formula


def _csv(p: Path, sep) -> dict:
    raw = p.read_bytes()
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = raw.decode("cp1250", errors="replace")
    if sep is None:
        sample = text[:20000]
        try:
            sep = csv.Sniffer().sniff(sample, delimiters=",;\t").delimiter
        except csv.Error:
            first = sample.split("\n", 1)[0]
            sep = max((",", ";", "\t"), key=first.count)
    cells, name, left_out = {}, _name(p.stem, []), []
    for r, row in enumerate(csv.reader(io.StringIO(text, newline=""), delimiter=sep)):
        if r >= MAX_ROWS:
            raise ValueError(f"{p.name}: more than {MAX_ROWS} rows (a sheet holds {MAX_ROWS} x {MAX_COLS})")
        if len(row) > MAX_COLS and any(x.strip() for x in row[MAX_COLS:]):
            raise ValueError(f"{p.name}: more than {MAX_COLS} columns (a sheet holds {MAX_ROWS} x {MAX_COLS})")
        for c, s in enumerate(row[:MAX_COLS]):
            v = _typed(s, sep)
            if v is not None:
                cells[key(r, c)] = v
    _shorten(cells, name, left_out)
    return {"title": _title(p), "sheets": [{"name": name, "rows": _rows(cells),
                                            **({"freeze": {"rows": 1}} if cells else {})}],
            **({"left_out": left_out} if left_out else {})}


# ----------------------------------------------------------------------------- xlsx

def _local(tag) -> str:
    return str(tag).rsplit("}", 1)[-1]


def _kids(el, name):
    return [c for c in el if _local(c.tag) == name]


def _kid(el, name):
    return next((c for c in el if _local(c.tag) == name), None)


def _attr(el, name, default=None):
    for k, v in el.attrib.items():
        if _local(k) == name:
            return v
    return default


class _Zip:
    def __init__(self, path: Path):
        self.z = zipfile.ZipFile(path)
        self.names = {n.lower(): n for n in self.z.namelist()}
        self.read_bytes = 0

    def xml(self, name: str):
        real = self.names.get(name.lstrip("/").lower())
        if real is None:
            return None
        info = self.z.getinfo(real)
        self.read_bytes += info.file_size
        if self.read_bytes > MAX_XML_BYTES:
            raise ValueError("the workbook is too large to import")
        data = self.z.read(real)
        if b"\0" in data[:64]:  # UTF-16, where the next check would see nothing
            raise ValueError("the workbook's parts are not UTF-8: not imported")
        if re.search(rb"<!DOCTYPE", data, re.I):
            raise ValueError("the workbook holds a DOCTYPE: not imported")
        return ET.fromstring(data)


def _rels(zf: _Zip, part: str) -> dict:
    d, f = posixpath.split(part)
    root = zf.xml(posixpath.join(d, "_rels", f + ".rels"))
    out = {}
    for r in (root if root is not None else []):
        tgt = _attr(r, "Target") or ""
        out[_attr(r, "Id")] = tgt.lstrip("/") if tgt.startswith("/") else posixpath.normpath(posixpath.join(d, tgt))
    return out


def _links_and_tables(zf: _Zip, part: str) -> tuple:
    """A sheet's outside addresses ({relation id: address}) and its tables: [{name, box, total, heads}]."""
    d, f = posixpath.split(part)
    root = zf.xml(posixpath.join(d, "_rels", f + ".rels"))
    links, tables = {}, []
    for r in (root if root is not None else []):
        kind, target = (_attr(r, "Type") or "").rsplit("/", 1)[-1], _attr(r, "Target") or ""
        if kind == "hyperlink" and _attr(r, "TargetMode") == "External":
            links[_attr(r, "Id")] = target
        elif kind == "table":
            t = zf.xml(target.lstrip("/") if target.startswith("/") else posixpath.normpath(posixpath.join(d, target)))
            m = _SQREF.match(_attr(t, "ref") or "") if t is not None else None
            if not m or _attr(t, "headerRowCount") == "0":
                continue
            a, b = parse_key(m[1]), parse_key(m[2] or m[1])
            cols = _kid(t, "tableColumns")
            tables.append({"name": _attr(t, "displayName") or _attr(t, "name") or "", "box": (*a, *b), "total": int(_attr(t, "totalsRowCount") or 0) > 0,
                           "heads": [(_attr(c, "name") or "").lower() for c in (cols if cols is not None else [])]})
    return links, tables


def _place(sheet: str, r1: int, c1: int, r2: int, c2: int) -> str:
    return "'" + sheet.replace("'", "''") + f"'!${col_name(c1)}${r1 + 1}:${col_name(c2)}${r2 + 1}"


_STRUCTURED = re.compile(r'''"(?:[^"]|"")*"|'(?:[^']|'')*'|([^\W\d][\w.]*)\[((?:[^\[\]']|'.|\[(?:[^\[\]']|'.)*\])*)\]''')


def structured(f: str, tables: dict, row: int) -> str:
    """A file's structured references as ours: Costs[Unit price] -> Costs.unit_price, Costs[[#This Row],[Qty]] -> B7 (``row``:
    the formula's, from 0); the page's reader has the same (xlsx.js). tables: {name in small letters: {name, sheet, box, total, heads}}."""
    def one(m):
        t = tables.get((m[1] or "").lower())
        if not t:
            return m[0]
        inner, (r1, c1, r2, c2), heads = m[2], t["box"], t["heads"]
        if inner in ("", "#Data"):
            return t["name"]
        if inner == "#All":
            return _place(t["sheet"], *t["box"])
        this_row = re.fullmatch(r"\[#This Row\],\[((?:[^\[\]']|'.)*)\]", inner)
        alone = re.fullmatch(r"\[((?:[^\[\]']|'.)*)\]", inner)
        head = re.sub(r"'(.)", r"\1", (this_row or alone or [None, inner])[1]).lower()
        if head not in heads:
            return m[0]
        c = heads.index(head)
        if this_row:
            return key(row, c1 + c)
        words = [column_word(h) for h in heads]
        if words[c] and words.index(words[c]) == c:
            return t["name"] + "." + words[c]
        return _place(t["sheet"], r1 + 1, c1 + c, r2 - t["total"], c1 + c)
    return _STRUCTURED.sub(one, f) if "[" in f else f


def _groups(level: dict, closed_after: set, gone: set, limit: int) -> list:
    """Lines' outline levels ({line from 0: 1-7}) as groups [(first, last, closed)], the outer ones first."""
    out = {}
    for depth in range(1, 8):
        start = None
        for n in range(limit + 1):
            inside = n < limit and level.get(n, 0) >= depth
            if inside and start is None:
                start = n
            elif not inside and start is not None:
                out.setdefault((start, n - 1), n in closed_after and all(i in gone for i in range(start, n)))
                start = None
    return [(a, b, closed) for (a, b), closed in out.items()]


def _on_attr(el, name: str) -> bool:
    return _attr(el, name) in ("1", "true")


def _outline(ws, data) -> tuple:
    """The groups look of a sheet, and the rows and columns (from 0) its closed ones hide."""
    look, shut = {}, {"rows": set(), "cols": set()}
    lines = {"rows": ({}, set(), set()), "cols": ({}, set(), set())}
    cols = _kid(ws, "cols")
    for name, el, first, last in (
            *(("rows", r, int(_attr(r, "r") or 0), int(_attr(r, "r") or 0)) for r in (data if data is not None else [])),
            *(("cols", c, int(_attr(c, "min") or 0), min(int(_attr(c, "max") or 0), MAX_COLS + 1)) for c in (cols if cols is not None else []))):
        level, closed_after, gone = lines[name]
        for n in range(first - 1, last):
            if int(_attr(el, "outlineLevel") or 0):
                level[n] = int(_attr(el, "outlineLevel"))
            if _on_attr(el, "collapsed"):
                closed_after.add(n)
            if _on_attr(el, "hidden"):
                gone.add(n)
    for name, limit, text in (("rows", MAX_ROWS, lambda n: str(n + 1)), ("cols", MAX_COLS, col_name)):
        if not lines[name][0]:
            continue
        found = _groups(*lines[name], limit)
        for a, b, closed in found:
            if closed:
                shut[name].update(range(a, b + 1))
        look[name] = [{"at": f"{text(a)}:{text(b)}", **({"closed": True} if closed else {})} for a, b, closed in found]
    return look, shut


def _name_things(zf: _Zip, wb, sheets: list, tables_of: list, left_out: list) -> None:
    """The workbook's tables and named ranges into its sheets' looks, and its formulas' structured references as ours."""
    taken, tables = set(), {}

    def good(name):
        return bool(_GOOD_NAME.fullmatch(name)) and not parse_key(name) and name.lower() not in taken | {"true", "false", "r", "c"}
    for sh, found in zip(sheets, tables_of):
        kept = []
        for t in found:
            r1, c1, r2, c2 = t["box"]
            if (not good(t["name"]) or r2 >= MAX_ROWS or c2 >= MAX_COLS or r2 - r1 < 1 + t["total"]
                    or any(a[0] <= r2 and r1 <= a[2] and a[1] <= c2 and c1 <= a[3] for a in kept)):
                left_out.append(f"{sh['name']}: the table {t['name'] or '?'} (its cells are there)")
                continue
            taken.add(t["name"].lower())
            kept.append(t["box"])
            sh.setdefault("look", {}).setdefault("tables", {})[t["name"]] = {"range": range_name(r1, c1, r2, c2), **({"total": True} if t["total"] else {})}
            tables[t["name"].lower()] = {**t, "sheet": sh["name"]}
    defined = _kid(wb, "definedNames")
    for d in (defined if defined is not None else []):
        m = re.fullmatch(r"('(?:[^']|'')+'|[^'!]+)!(\S+)", (d.text or "").strip())
        box, name = m and _sqref(m[2]), _attr(d, "name") or ""
        sh = next((s for s in sheets if m and s["name"] == m[1].strip("'").replace("''", "'")), None)
        if box and sh and good(name):
            taken.add(name.lower())
            sh.setdefault("look", {}).setdefault("names", {})[name] = range_name(*box)
    if tables:
        for sh in sheets:
            for r, row in enumerate(sh["rows"]):
                for c, v in enumerate(row):
                    if _is_formula(v):
                        row[c] = structured(v, tables, r)


def _text(si) -> str:
    """A shared or inline string: its <t>, or its runs' <t>s (phonetic runs left out)."""
    t = _kid(si, "t")
    if t is not None:
        return t.text or ""
    return "".join((_kid(r, "t").text or "") for r in _kids(si, "r") if _kid(r, "t") is not None)


_BUILTIN = {1: "0", 2: "0.00", 3: "#,##0", 4: "#,##0.00", 9: "0%", 10: "0.00%", 11: "0.00E+00",
            14: "yyyy-mm-dd", 15: "yyyy-mm-dd", 16: "yyyy-mm-dd", 17: "yyyy-mm-dd", 18: "hh:mm",
            19: "hh:mm", 20: "hh:mm", 21: "hh:mm", 22: "yyyy-mm-dd hh:mm", 45: "hh:mm", 46: "hh:mm",
            47: "hh:mm", 49: "@"}


def _is_date(code: str) -> bool:
    bare = re.sub(r'"[^"]*"|\[[^\]]*\]|\\.', "", code or "").lower()
    return bool(re.search(r"[yd]", bare)) or ("m" in bare and "h" not in bare and "s" not in bare and "0" not in bare)


def _rgb(el) -> str | None:
    """A <color rgb="FFRRGGBB"> as #rrggbb (a theme or indexed colour: None)."""
    v = _attr(el, "rgb") if el is not None else None
    return "#" + v[-6:].lower() if v and re.fullmatch(r"[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8}", v) else None


def _dxfs(root) -> list:
    """The differential formats conditional formats point at, as a rule's format keys."""
    out = []
    dxfs = _kid(root, "dxfs")
    for d in (dxfs if dxfs is not None else []):
        f = {}
        font, fill = _kid(d, "font"), _kid(d, "fill")
        if font is not None:
            for tag, name in (("b", "bold"), ("strike", "strike")):
                el = _kid(font, tag)
                if el is not None and _attr(el, "val", "1") not in ("0", "false"):
                    f[name] = True
            fg = _rgb(_kid(font, "color"))
            if fg:
                f["fg"] = fg
        pf = _kid(fill, "patternFill") if fill is not None else None
        bg = (_rgb(_kid(pf, "bgColor")) or _rgb(_kid(pf, "fgColor"))) if pf is not None else None
        if bg:
            f["bg"] = bg
        out.append(f)
    return out


def _on(el) -> bool:
    return el is not None and _attr(el, "val", "1") not in ("0", "false", "none")


def _styles(zf: _Zip, part: str) -> tuple:
    """(per cell style index: (number format code | None, the format keys it sets), the dxf formats)."""
    root = zf.xml(part) if part else None
    if root is None:
        return [], []

    def items(tag):
        el = _kid(root, tag)
        return el if el is not None else []

    codes = dict(_BUILTIN)
    for f in items("numFmts"):
        try:
            codes[int(_attr(f, "numFmtId"))] = _attr(f, "formatCode") or ""
        except (TypeError, ValueError):
            pass
    fonts, fills, borders, usual = [], [], [], 0
    for f in items("fonts"):
        look = {name: True for tag, name in (("b", "bold"), ("i", "italic"), ("u", "underline"), ("strike", "strike"))
                if _on(_kid(f, tag))}
        fg = _rgb(_kid(f, "color"))
        if fg and fg != "#000000":
            look["fg"] = fg
        try:
            size = round(float(_attr(_kid(f, "sz"), "val")))
        except (AttributeError, TypeError, ValueError):
            size = 0
        usual = usual or size or 11  # the file's own usual size, its first font's, is ours
        if size != usual and 6 <= size <= 96:
            look["size"] = size
        fonts.append(look)
    for f in items("fills"):
        pf = _kid(f, "patternFill")
        bg = _rgb(_kid(pf, "fgColor")) if pf is not None and _attr(pf, "patternType") == "solid" else None
        fills.append({"bg": bg} if bg and bg != "#ffffff" else {})
    for b in items("borders"):
        lines = [(ch, _kid(b, tag)) for ch, tag in zip("tblr", ("top", "bottom", "left", "right"))
                 if _kid(b, tag) is not None and _attr(_kid(b, tag), "style", "none") != "none"]
        look = {"bd": "".join(ch for ch, _ in lines)} if lines else {}
        if lines:  # the first edge's thickness and colour for all
            style, ink = _attr(lines[0][1], "style"), _rgb(_kid(lines[0][1], "color"))
            if style.startswith("medium") or style == "thick":
                look["border_width"] = 3 if style == "thick" else 2
            if ink:
                look["border_color"] = ink
        borders.append(look)
    out = []
    for x in items("cellXfs"):
        look = {}
        for of, attr in ((fonts, "fontId"), (fills, "fillId"), (borders, "borderId")):
            try:
                look.update(of[int(_attr(x, attr, "0"))])
            except (ValueError, IndexError):
                pass
        al = _kid(x, "alignment")
        if al is not None:
            side = (_attr(al, "horizontal") or "").replace("centerContinuous", "center")
            if side in ("left", "center", "right"):
                look["align"] = side
            if _attr(al, "wrapText") in ("1", "true"):
                look["wrap"] = True
            if _attr(al, "vertical") in ("top", "center"):
                look["valign"] = {"top": "top", "center": "middle"}[_attr(al, "vertical")]
        try:
            num = codes.get(int(_attr(x, "numFmtId", "0")))
        except ValueError:
            num = None
        out.append((num if num and num.lower() != "general" else None, look))
    return out, _dxfs(root)


def _serial_date(v: float, with_time: bool) -> str:
    d = _dt.datetime(1899, 12, 30) + _dt.timedelta(days=v)
    return d.strftime("%Y-%m-%dT%H:%M") if with_time and (v % 1) else d.strftime("%Y-%m-%d")


def _num(s: str):
    f = float(s)
    return int(f) if f.is_integer() and abs(f) < 1e15 else f


def _formula(f: str) -> str:
    f = re.sub(r"_xlfn\.(_xlws\.)?", "", f or "")
    return "=" + f


def _xlsx(p: Path) -> dict:
    try:
        zf = _Zip(p)
    except zipfile.BadZipFile:
        raise ValueError(f"{p.name} is not an .xlsx workbook")
    with zf.z:
        wb_part = "xl/workbook.xml"
        for tgt in _rels(zf, "").values():
            if tgt.lower().endswith("workbook.xml"):
                wb_part = tgt
        wb = zf.xml(wb_part)
        if wb is None:
            raise ValueError(f"{p.name}: no workbook inside")
        rels = _rels(zf, wb_part)
        shared = []
        styles_part = None
        for tgt in rels.values():
            low = tgt.lower()
            if low.endswith("sharedstrings.xml"):
                sst = zf.xml(tgt)
                shared = [_text(si) for si in (sst if sst is not None else [])]
            elif low.endswith("styles.xml"):
                styles_part = tgt
        styles, dxfs = _styles(zf, styles_part)
        props = _kid(wb, "workbookPr")
        epoch = 1462 if props is not None and _attr(props, "date1904") in ("1", "true") else 0  # days from 1900 to 1904
        out, names, tables_of, extra, left_out = [], [], [], [], []
        styles_root = zf.xml(styles_part) if styles_part else None
        some_open = any(_local(el.tag) == "protection" and _attr(el, "locked") in ("0", "false") for el in styles_root.iter()) if styles_root is not None else False
        sheets_el = _kid(wb, "sheets")
        for s in (sheets_el if sheets_el is not None else []):
            if len(out) >= MAX_SHEETS:
                extra.append(_attr(s, "name") or "Sheet")
                continue
            part = rels.get(_attr(s, "id"))
            ws = zf.xml(part) if part else None
            if ws is None:
                continue
            name = _name(_attr(s, "name") or "Sheet", names)
            names.append(name)
            links, tables = _links_and_tables(zf, part)
            sh = _sheet(ws, name, shared, styles, dxfs, epoch, left_out, links)
            guard, look = _kid(ws, "sheetProtection"), {}
            if _attr(s, "state") in ("hidden", "veryHidden"):
                look["hidden_sheet"] = True
            if guard is not None and _on_attr(guard, "sheet"):
                if some_open:
                    left_out.append(f"{name}: its protection (it leaves some cells open)")
                else:
                    look["protect"] = True
            if look:
                sh["look"] = {**sh.get("look", {}), **look}
            out.append(sh)
            tables_of.append(tables)
        if not out:
            raise ValueError(f"{p.name}: no sheet with cells inside")
        if all(sh.get("look", {}).get("hidden_sheet") for sh in out):  # a workbook keeps one in view
            del out[0]["look"]["hidden_sheet"]
        _name_things(zf, wb, out, tables_of, left_out)
        if extra:
            left_out.insert(0, f"sheets past the first {MAX_SHEETS}: " + ", ".join(extra))
        return {"title": _title(p), "sheets": out, **({"left_out": left_out} if left_out else {})}


_SQREF = re.compile(r"^(\$?[A-Za-z]{1,3}\$?[1-9][0-9]{0,6})(?::(\$?[A-Za-z]{1,3}\$?[1-9][0-9]{0,6}))?$")


def _sqref(ref: str):
    """One range of a sqref as a box (r1, c1, r2, c2) cut to the sheet, or None."""
    m = _SQREF.match(ref)
    if not m:
        return None
    a, b = parse_key(m[1]), parse_key(m[2] or m[1])
    if a[0] >= MAX_ROWS or a[1] >= MAX_COLS:
        return None
    return a[0], a[1], min(b[0], MAX_ROWS - 1), min(b[1], MAX_COLS - 1)


def _rules(ws, dxfs: list) -> tuple:
    """Conditional formats we model: expression rules with a fill, a font colour, bold or strike, and
    2- or 3-colour scales, and how many are left out. The file's highest priority (lowest number) comes last:
    later rules win. Third: the boxes of data bars from 0 to 1, which are progress bars."""
    found, lost, progress = [], 0, []
    for cf in _kids(ws, "conditionalFormatting"):
        boxes = [b for b in map(_sqref, (_attr(cf, "sqref") or "").split()) if b]
        for rule in _kids(cf, "cfRule") if boxes else ():
            try:
                prio = int(_attr(rule, "priority", "0"))
            except ValueError:
                prio = 0
            one = None
            if _attr(rule, "type") == "expression":
                f = _kid(rule, "formula")
                try:
                    look = dxfs[int(_attr(rule, "dxfId", "-1"))]
                except (ValueError, IndexError):
                    look = None
                if f is not None and (f.text or "").strip() and look:
                    one = {"if": _formula(f.text.strip()), **look}
            elif _attr(rule, "type") == "colorScale":
                cs = _kid(rule, "colorScale")
                cols = [_rgb(c) for c in _kids(cs, "color")] if cs is not None else []
                if len(cols) in (2, 3) and all(cols):
                    one = {"scale": cols}
            elif _attr(rule, "type") == "dataBar":
                bar = _kid(rule, "dataBar")
                ends = [(_attr(e, "type"), _attr(e, "val")) for e in _kids(bar, "cfvo")] if bar is not None else []
                if ends == [("num", "0"), ("num", "1")]:
                    progress += boxes
                    continue
                ink = _rgb(_kid(bar, "color")) if bar is not None and _kid(bar, "color") is not None else None
                if ink:
                    one = {"bar": ink}
            lost += one is None
            for box in boxes if one else ():
                r = {"range": range_name(*box), **one}
                if "if" in r:  # the formula is written for the first range's first cell
                    r["if"] = shift_refs(r["if"], box[0] - boxes[0][0], box[1] - boxes[0][1])
                    if len(r["if"]) > 500:
                        lost += 1
                        continue
                found.append((prio, len(found), r))
    return ([r for _, _, r in sorted(found, key=lambda x: (-x[0], x[1]))][-MAX_RULES:],
            lost + max(0, len(found) - MAX_RULES), progress)


def _sheet(ws, name: str, shared: list, styles: list, dxfs: list, epoch: int, left_out: list, links: dict) -> dict:
    cells, fmts, masters, heights, hidden = {}, {}, {}, {}, {"rows": [], "cols": []}
    data = _kid(ws, "sheetData")
    try:
        groups, shut = _outline(ws, data)
    except ValueError:
        groups, shut = {}, {"rows": set(), "cols": set()}
    for row in (data if data is not None else []):
        try:
            n, high = int(_attr(row, "r", "0")), float(_attr(row, "ht", "0"))
        except ValueError:
            n = high = 0
        if 0 < n <= MAX_ROWS:
            if high > 0 and _attr(row, "customHeight") in ("1", "true"):
                heights[str(n)] = round(high / 0.75)
            if _attr(row, "hidden") in ("1", "true") and n - 1 not in shut["rows"]:
                last = hidden["rows"][-1].split(":") if hidden["rows"] else ["0", "0"]
                if int(last[1]) == n - 1 and n > 1 and hidden["rows"]:
                    hidden["rows"][-1] = f"{last[0]}:{n}"
                else:
                    hidden["rows"].append(f"{n}:{n}")
        for c in _kids(row, "c"):
            ref = _attr(c, "r")
            pos = parse_key(ref) if ref else None
            if not pos:
                continue
            if pos[0] >= MAX_ROWS or pos[1] >= MAX_COLS:
                raise ValueError(f"sheet {name!r} reaches {ref}: a sheet holds {MAX_ROWS} rows x {MAX_COLS} columns")
            t = _attr(c, "t", "n")
            try:
                num, look = styles[int(_attr(c, "s", "0"))]
            except (ValueError, IndexError):
                num, look = None, {}
            f, v = _kid(c, "f"), _kid(c, "v")
            val = None
            if f is not None:
                ftxt = f.text or ""
                if _attr(f, "t") == "shared":
                    si = _attr(f, "si")
                    if ftxt:
                        masters[si] = (pos, ftxt)
                    elif si in masters:
                        (r0, c0), base = masters[si]
                        ftxt = shift_refs("=" + base, pos[0] - r0, pos[1] - c0)[1:]
                if ftxt:
                    val = _formula(ftxt)
            if val is None:
                if t == "s" and v is not None:
                    try:
                        val = shared[int(v.text)]
                    except (ValueError, IndexError, TypeError):
                        val = None
                elif t == "inlineStr":
                    isel = _kid(c, "is")
                    val = _text(isel) if isel is not None else None
                elif t == "b" and v is not None:
                    val = (v.text or "").strip() == "1"
                elif t in ("str", "e") and v is not None:
                    val = v.text
                elif v is not None and v.text not in (None, ""):
                    try:
                        val = _num(v.text)
                    except ValueError:
                        val = v.text
                    if num and isinstance(val, (int, float)) and _is_date(num) and 0 < val + epoch < 2958466:
                        val = _serial_date(val + epoch, "h" in num.lower())
                        num = None
                if _is_formula(val):  # text that starts with "=": the ' keeps it text
                    val = "'" + val
            k = key(*pos)
            if val is not None and val != "":
                cells[k] = val
            f_ = dict(look) if k in cells else {name: look[name] for name in ("bg", "bd", "border_width", "border_color") if name in look}
            if num and len(num) <= 80 and k in cells:
                f_["num"] = num
            if f_:
                fmts[k] = f_
    _shorten(cells, name, left_out)
    merges = []
    mcs = _kid(ws, "mergeCells")
    for mc in (mcs if mcs is not None else []):
        box = _sqref(_attr(mc, "ref") or "")
        if box and (box[0], box[1]) != (box[2], box[3]):
            merges.append(range_name(*box))
    rules, lost_rules, progress = _rules(ws, dxfs)
    if progress:
        for k in cells:
            r, c = parse_key(k)
            if any(top <= r <= bottom and left <= c <= right for top, left, bottom, right in progress):
                fmts.setdefault(k, {})["progress"] = True
    hyperlinks = _kid(ws, "hyperlinks")
    lost_links = 0
    for el in (hyperlinks if hyperlinks is not None else []):
        rid = next((v for k, v in el.attrib.items() if _local(k) == "id"), None)
        box, to, inside = _sqref(_attr(el, "ref") or ""), links.get(rid), _attr(el, "location")
        link = to + ("#" + inside if inside else "") if to else "#" + inside if inside else ""
        if box and _LINK.fullmatch(link) and len(link) <= 2000:
            f = fmts.setdefault(key(box[0], box[1]), {})
            f["link"] = link
            if f.get("fg") == "#0563c1":  # how a workbook shows a link; the page has its own way
                f.pop("fg"), f.pop("underline", None)
        elif link:
            lost_links += 1
    lost_lists = 0
    dvs = _kid(ws, "dataValidations")
    for dv in (dvs if dvs is not None else []):  # dropdowns: list validations with their items written inline
        f1 = _kid(dv, "formula1")
        src = (f1.text or "").strip() if f1 is not None else ""
        if _attr(dv, "type") != "list" or len(src) < 3 or src[0] != '"' or src[-1] != '"':
            lost_lists += 1
            continue
        opts = []
        for o in src[1:-1].replace('""', '"').split(","):
            o = o.strip()
            if o and o not in opts:
                opts.append(o)
        if len(opts) > MAX_OPTIONS or any(len(o) > MAX_OPTION for o in opts):
            lost_lists += 1  # whole: a part of the options would refuse what the workbook takes
            continue
        for ref in (_attr(dv, "sqref") or "").split() if opts else ():
            m = _SQREF.match(ref)
            if not m:
                continue
            a, b = parse_key(m[1]), parse_key(m[2] or m[1])
            if a[0] >= MAX_ROWS or a[1] >= MAX_COLS:
                continue
            rng = range_name(a[0], a[1], min(b[0], MAX_ROWS - 1), min(b[1], MAX_COLS - 1))
            fmts[rng] = {**fmts.get(rng, {}), "options": opts}
    lost = [f"{n} {what}" for n, what in ((len(_kids(ws, "drawing")), "drawing (charts, pictures)"),
                                          (lost_rules, "conditional formats"), (lost_lists, "dropdowns or input checks"), (lost_links, "links"),
                                          (max(0, len(merges) - MAX_MERGES), "merged cells")) if n]
    if lost:
        left_out.append(f"{name}: " + ", ".join(lost))
    merges = merges[:MAX_MERGES]
    out = {"name": name, "rows": _rows(cells)}
    if fmts:
        out["formats"] = fmts
    if merges:
        out["merges"] = merges
    if rules:
        out["rules"] = rules
    cols = {}
    cols_el = _kid(ws, "cols")
    for col in (cols_el if cols_el is not None else []):
        try:
            lo, hi, w = int(_attr(col, "min")), int(_attr(col, "max")), float(_attr(col, "width", "0"))
        except (TypeError, ValueError):
            continue
        if _attr(col, "hidden") in ("1", "true") and lo <= MAX_COLS and lo - 1 not in shut["cols"]:
            hidden["cols"].append(f"{col_name(lo - 1)}:{col_name(min(hi, MAX_COLS) - 1)}")
        if w <= 0:
            continue
        for i in range(lo - 1, min(hi, MAX_COLS)):
            px = int(round(w * 7 + 5))
            if px != 69:  # Excel's default width needs no entry
                cols[col_name(i)] = min(800, max(40, px))
    if cols:
        out["cols"] = cols
    views = _kid(ws, "sheetViews")
    view = _kid(views, "sheetView") if views is not None else None
    if len(hidden["rows"]) > MAX_BANDS:
        left_out.append(f"{name}: hidden rows past the first {MAX_BANDS} runs of them")
    for lines, of_it in groups.items():
        if len(of_it) > MAX_BANDS:
            left_out.append(f"{name}: {len(of_it) - MAX_BANDS} groups of {lines}")
            groups[lines] = of_it[:MAX_BANDS]
    look = {"heights": heights, "groups": groups, "hidden": {k: v[:MAX_BANDS] for k, v in hidden.items() if v}}
    if view is not None and _attr(view, "showGridLines") in ("0", "false"):
        look["gridlines"] = False
    if look := {k: v for k, v in look.items() if v != {}}:
        out["look"] = look
    pane = _kid(view, "pane") if view is not None else None
    if pane is not None and _attr(pane, "state") in ("frozen", "frozenSplit"):
        try:
            fr = {"rows": min(MAX_ROWS, int(float(_attr(pane, "ySplit", "0")))),
                  "cols": min(MAX_COLS, int(float(_attr(pane, "xSplit", "0"))))}
            if fr["rows"] or fr["cols"]:
                out["freeze"] = fr
        except ValueError:
            pass
    return out

