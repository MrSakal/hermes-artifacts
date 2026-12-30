"""Two edits of one file put together: what the page's user typed (mine) and what came meanwhile (theirs), both made on
the same base. Used for a dashboard's, a film's, a design's or a design system's save over a newer version (api._save_over). Raises Clash where both changed the
same part: the caller then keeps the user's edit as a version of its own.
"""

import json
import re
from difflib import SequenceMatcher
from typing import Any, Optional

from .dsbuild import README_MARK


class Clash(Exception):
    """Both sides changed the same part, differently."""


_GONE = object()  # a key one side does not have


def merge_file(rel: str, base: str, mine: str, theirs: str) -> str:
    """A .json file is merged key by key and entry by entry, an artboard element by element, any other text line by line."""
    if rel.endswith(".json"):
        try:
            whole = merge_values(json.loads(base), json.loads(mine), json.loads(theirs))
        except ValueError as e:
            raise Clash(f"{rel} is not valid JSON") from e
        return json.dumps(whole, ensure_ascii=False, indent=2)
    if rel.endswith(".dc.html"):
        return _markup(merge_lists(*(_elements(side.replace("\r\n", "\n")) for side in (base, mine, theirs))))
    lines = merge_lists(base.splitlines(True), mine.splitlines(True), theirs.splitlines(True))
    return "".join(lines)


_ATTRS = r"""(?:[^>"']|"[^"]*"|'[^']*')*>"""
# What stays in one piece (a comment, a script, a style sheet, the doctype), a closing tag (its name), an opening one (its name)
_TAG = re.compile(rf"<!--.*?-->|<(script|style)\b{_ATTRS}.*?</\1\s*>|<![^>]*>|</([a-z][^\s/>]*)\s*>|<([a-z][^\s/>]*){_ATTRS}", re.S | re.I)
_VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}
_DEEPEST = 200


def _elements(text: str) -> list:
    """An artboard as nested entries for merge_lists: a text or a whole script is a string, an element a dict. Its
    ``own`` part (its tag and its words) is one value: changed on both sides, it is a clash. Raises Clash where the tags
    do not pair up."""
    top: dict = {"type": None, "children": []}
    open_now, at = [top], 0

    def close(element, tag):
        element["close"] = tag
        element["own"] = _key([element["open"], [c for c in element["children"] if isinstance(c, str) and c.strip()]])
    for m in _TAG.finditer(text):
        inside = open_now[-1]["children"]
        if m.start() > at:
            inside.append(text[at:m.start()])
        at = m.end()
        closing, opening = m[2], m[3]
        if opening:
            element = {"type": opening.lower(), "open": m[0], "children": []}
            inside.append(element)
            if element["type"] in _VOID or m[0].endswith("/>"):
                close(element, "")
            elif len(open_now) > _DEEPEST:
                raise Clash("nested too deep")
            else:
                open_now.append(element)
        elif not closing:
            inside.append(m[0])
        elif closing.lower() != open_now[-1]["type"]:
            raise Clash(f"</{closing}> closes nothing")
        else:
            close(open_now.pop(), m[0])
    if len(open_now) > 1:
        raise Clash(f"<{open_now[-1]['type']}> is not closed")
    return top["children"] + ([text[at:]] if at < len(text) else [])


def _markup(entries: list) -> str:
    return "".join(e if isinstance(e, str) else e["open"] + _markup(e["children"]) + e["close"] for e in entries)


def merge_system_file(rel: str, base: str, mine: str, theirs: str) -> str:
    """A design system's file. Every save writes who changed the index last, and the server the README's end: neither is
    an edit of its own, so neither clashes."""
    base, mine, theirs = (text.replace("\r\n", "\n") for text in (base, mine, theirs))
    if rel == "design-system.json":
        sides = [json.loads(text) for text in (base, mine, theirs)]
        if not all(isinstance(side, dict) for side in sides):
            raise Clash(f"{rel} is no index")
        last_change = sides[1].get("lastChange")
        whole = merge_values(*({k: v for k, v in side.items() if k != "lastChange"} for side in sides))
        return json.dumps({**whole, **({"lastChange": last_change} if last_change else {})}, ensure_ascii=False, indent=2) + "\n"
    if rel == "README.md":
        authored = [text.split("\n---\n" + README_MARK)[0].rstrip() for text in (base, mine, theirs)]
        base, mine, theirs = (text + "\n" if text else "" for text in authored)
    return merge_file(rel, base, mine, theirs)


# A film's records of hand changes (modules/<name>.json): the list each holds, and what an entry of it is known by.
_RECORD_LISTS = {"modules/retyped.json": ("lines", ("scene", "was")), "modules/recolored.json": ("colors", ("name",)),
                 "modules/recut.json": ("scenes", ("id",)), "modules/retouched.json": ("layers", ("id",)),
                 "modules/added.json": ("items", ("id",))}
# Entries a page numbers itself ("lamp~2", "item-3"), and what stands before the number.
_NUMBERED = {"modules/recut.json": "~", "modules/added.json": "-"}


def merge_record(rel: str, base: Optional[str], mine: Optional[str], theirs: Optional[str]) -> Optional[str]:
    """A film's record, entry by entry; None: no such file, on any side or as the outcome."""
    list_key, known_by = _RECORD_LISTS.get(rel, ("slots", None))

    def read(text: Optional[str]) -> dict:
        record = json.loads(text) if text else {}
        if not isinstance(record, dict):
            raise Clash(f"{rel} is no record")
        entries = record.get(list_key) or {}
        if known_by:
            entries = {_key([entry.get(k) for k in known_by]): entry for entry in entries if isinstance(entry, dict)}
        return {**record, list_key: entries}
    try:
        sides = [read(base), read(mine), read(theirs)]
        if rel in _NUMBERED:
            sides[1][list_key] = _numbered_on(_NUMBERED[rel], *(side[list_key] for side in sides))
        whole = merge_values(*sides)
    except (ValueError, TypeError) as e:
        raise Clash(f"{rel} is not a valid record") from e
    entries = whole[list_key]
    if not entries:
        return None
    return json.dumps({"v": 1, **whole, list_key: list(entries.values()) if known_by else entries}, ensure_ascii=False, indent=1)


def _numbered_on(mark: str, base: dict, mine: dict, theirs: dict) -> dict:
    """Mine, where an entry got the number theirs gave to another one: it takes the next free one, and what comes after it
    (a clip of the cut) follows."""
    number = re.compile(rf"(.+{mark})(\d{{1,6}})")
    taken = [m for side in (mine, theirs) for entry in side.values() if (m := number.fullmatch(str(entry.get("id"))))]
    renamed = {}
    for key, entry in mine.items():
        m = number.fullmatch(str(entry.get("id")))
        if m and key not in base and key in theirs and not _same(entry, theirs[key]):
            highest = max([int(t[2]) for t in taken if t[1] == m[1]] + [int(new[len(m[1]):]) for new in renamed.values() if new.startswith(m[1])])
            renamed[entry["id"]] = f"{m[1]}{highest + 1}"
    numbered = {}
    for entry in mine.values():
        entry = {k: renamed.get(v, v) if k in ("id", "after") and isinstance(v, str) else v for k, v in entry.items()}
        numbered[_key([entry.get("id")])] = entry
    return numbered


def _same(a: Any, b: Any) -> bool:
    # Not a == b alone: 1 == True and 1 == 1.0 there
    return a is b or (type(a) is type(b) and _key(a) == _key(b))


def _key(value: Any) -> str:
    return value if isinstance(value, str) else json.dumps(value, sort_keys=True, default=id)


def merge_values(base: Any, mine: Any, theirs: Any) -> Any:
    if _same(mine, theirs) or _same(base, theirs):
        return mine
    if _same(base, mine):
        return theirs
    if all(isinstance(side, dict) for side in (base, mine, theirs)):
        merged = {}
        for key in [*theirs, *(k for k in mine if k not in theirs)]:
            value = merge_values(base.get(key, _GONE), mine.get(key, _GONE), theirs.get(key, _GONE))
            if value is not _GONE:
                merged[key] = value
        return merged
    if all(isinstance(side, list) for side in (base, mine, theirs)):
        return merge_lists(base, mine, theirs)
    raise Clash("the same value changed on both sides")


def _name(entry: Any) -> str:
    """What stays the same of a block, a figure or a column while it is edited: enough to know it again."""
    if not isinstance(entry, dict):
        return _key(entry)
    return _key([entry.get(k) for k in ("type", "id", "name", "param", "field", "source")])


def _changes(base: list, side: list, key=_key) -> list:
    """What side did to base: [(from, to, entries put there)], an entry changed in its place on its own."""
    matcher = SequenceMatcher(None, [key(x) for x in base], [key(x) for x in side], autojunk=False)
    changes = []
    for tag, a, b, c, d in matcher.get_opcodes():
        one_for_one = b - a == d - c and (key is _name or tag == "replace" and _in_place(base[a:b], side[c:d]))
        if one_for_one:
            changes += [(a + i, a + i + 1, [side[c + i]]) for i in range(b - a)]
        elif tag == "replace" and key is _key:  # one changed beside one gone or new: told apart by their names
            changes += [(a + start, a + end, put) for start, end, put in _changes(base[a:b], side[c:d], _name)]
        elif tag != "equal":
            changes.append((a, b, side[c:d]))
    return changes


def _in_place(before: list, after: list) -> bool:
    """No entry of ``before`` stands at another's place in ``after``: they were changed, not moved."""
    names = [_name(entry) for entry in before]
    known = set(names)
    return all(name == was or name not in known for was, name in zip(names, map(_name, after)))


def merge_lists(base: list, mine: list, theirs: list) -> list:
    """Both sides' changes applied to base; entries both added at one place all stay, theirs first."""
    merged, at = [], 0
    changes_of_mine, changes_of_theirs = _changes(base, mine), _changes(base, theirs)
    while changes_of_mine or changes_of_theirs:
        a = changes_of_mine[0] if changes_of_mine else None
        b = changes_of_theirs[0] if changes_of_theirs else None
        if a and b and _touch(a, b):
            changes_of_mine.pop(0)
            changes_of_theirs.pop(0)
            start, end = min(a[0], b[0]), max(a[1], b[1])
            if a[:2] == b[:2] and _same(a[2], b[2]):
                entries = a[2]
            elif a[0] == a[1] and b[0] == b[1]:
                entries = b[2] + a[2]
            elif a[:2] == b[:2] and len(a[2]) == len(b[2]) == a[1] - a[0]:
                entries = [merge_values(base[start + i], a[2][i], b[2][i]) for i in range(end - start)]
            else:
                raise Clash("the same entries changed on both sides")
        else:
            first = a if b is None or (a and a[:2] < b[:2]) else b
            (changes_of_mine if first is a else changes_of_theirs).pop(0)
            start, end, entries = first
        merged += base[at:start] + entries
        at = end
    return merged + base[at:]


def _touch(a: tuple, b: tuple) -> bool:
    if a[0] == a[1] and b[0] == b[1]:
        return a[0] == b[0]
    return a[0] < b[1] and b[0] < a[1]
