"""Publish-time structure checks for the types whose entry store.validate only parses: what each type's
viewer would stop on or silently drop, never style. Sources: motion.js validate() (a bad scene list stops the
whole film), slides.js and layouts.js (a slide without a valid id is skipped, an unknown layout draws as
bullets, a chart's lists are mapped), dashboard.js loadRaw (an unknown source kind or a missing file fails the
source), docs._fresh (a doc.json it can't read is ignored whole) and dsbuild (a token family that is a
name-to-value map shows empty).

Run after store.validate, so a file that does not parse, or an entry shape it refuses, is reported by that
first. A file kept unchanged from the version before was accepted then and is not judged again. Refusals name
the file and the field by position; names read from files go only in ``names``."""

import json
import re
from pathlib import Path
from typing import Optional

from .store import Refusal, _json_object, _kept, safe_rel

SCENE_ID = re.compile(r"[a-z][a-z0-9-]{0,31}")
MAX_SCENES = 24
MAX_FILM_SECONDS = 300
SLIDE_ID = re.compile(r"[A-Za-z0-9_-]{1,64}")
SLIDE_LAYOUTS = ("title", "section", "text", "bullets", "kpis", "table", "two-col", "quote", "image", "chart", "blank",
                 "closing")
SOURCE_KINDS = ("call", "query", "rows", "file")


def _bad(rel: str, field: str, problem: str, **extra) -> Refusal:
    return Refusal(f"{rel} {field} {problem}", next=f"fix {field} in {rel} and publish again", code="bad_entry",
                   **extra)


def _changed_object(vdir: Path, rel: str, prev: Optional[Path]) -> Optional[dict]:
    """The JSON object in ``rel`` when this publish brings it, else None (absent, or kept from before)."""
    if not (vdir / rel).is_file() or _kept(vdir / rel, prev, rel):
        return None
    return _json_object(vdir, rel)


def _is_number(value) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _has_file(vdir: Path, rel) -> bool:
    try:
        return isinstance(rel, str) and (vdir / safe_rel(rel)).is_file()
    except ValueError:
        return False


def _motion(vdir: Path, prev: Optional[Path]) -> None:
    rel = "modules/scenes.json"
    film = _changed_object(vdir, rel, prev)
    if film is None or not isinstance(film.get("scenes"), list) or (vdir / "modules/script.js").is_file():
        return  # (a film its script.js defines draws no scene list)
    scenes = film["scenes"]
    if len(scenes) > MAX_SCENES:
        raise _bad(rel, "scenes", f"has {len(scenes)} scenes; the player takes at most {MAX_SCENES}")
    seen, total = set(), 0.0
    for i, scene in enumerate(scenes):
        sid = scene.get("id") if isinstance(scene, dict) else None
        if not isinstance(sid, str) or not SCENE_ID.fullmatch(sid):
            raise _bad(rel, f"scenes[{i}].id", "must be lower-case letters, digits or -, a letter first, at most 32")
        if sid in seen:
            raise _bad(rel, f"scenes[{i}].id", "repeats an earlier scene's id; each scene needs its own")
        seen.add(sid)
        if not _is_number(scene.get("dur")) or not scene["dur"] > 0:
            raise _bad(rel, f"scenes[{i}].dur", "must be a number of seconds above 0")
        total += scene["dur"]
    if total > MAX_FILM_SECONDS:
        raise _bad(rel, "scenes", f"last {total:g} s together; the player loads at most {MAX_FILM_SECONDS} s")


def _slides(vdir: Path, prev: Optional[Path]) -> None:
    rel = "deck.json"
    deck = _changed_object(vdir, rel, prev)
    if deck is None or deck.get("slides") is None:
        return
    if not isinstance(deck["slides"], list):
        raise _bad(rel, "slides", "must be a list of slide objects [{id, layout, ...}]")
    seen = set()
    for i, slide in enumerate(deck["slides"]):
        where = f"slides[{i}]"
        if not isinstance(slide, dict):
            raise _bad(rel, where, "must be an object {id, layout, ...}")
        sid = slide.get("id")
        if not isinstance(sid, str) or not SLIDE_ID.fullmatch(sid):
            raise _bad(rel, f"{where}.id", "must be 1-64 letters, digits, _ or -")
        if sid in seen:
            raise _bad(rel, f"{where}.id", "repeats an earlier slide's id; each slide needs its own")
        seen.add(sid)
        if (vdir / "slides" / f"{sid}.html").is_file():
            continue  # its own HTML file is drawn, not the layout
        layout = slide.get("layout")
        if layout is not None and layout not in SLIDE_LAYOUTS:
            raise _bad(rel, f"{where}.layout", "must be one of " + ", ".join(SLIDE_LAYOUTS))
        if layout == "chart":
            for key in ("labels", "values", "series"):
                if key in slide and not isinstance(slide[key], list):
                    raise _bad(rel, f"{where}.{key}", "must be a list")
            for j, series in enumerate(slide.get("series") or []):
                if not isinstance(series, dict) or not isinstance(series.get("values"), list):
                    raise _bad(rel, f"{where}.series[{j}]", "must be {name, values: [numbers]}")
        image = slide.get("image")
        if layout == "image" and isinstance(image, str) and ":" not in image and not _has_file(vdir, image):
            raise Refusal(f"{rel} {where}.image names a file this version does not have",
                          next="add the image to files (as {\"base64\": ...}) or fix the path, and publish again",
                          code="bad_entry")


def _dashboard(vdir: Path, prev: Optional[Path]) -> None:
    rel = "dashboard.json"
    dash = _changed_object(vdir, rel, prev)
    if dash is None or not isinstance(dash.get("datasets"), dict):
        return
    for n, (name, dataset) in enumerate(dash["datasets"].items(), 1):
        where = f"dataset {n} (its id is in names)"
        source = dataset.get("source") if isinstance(dataset, dict) else None
        kind = source.get("kind") if isinstance(source, dict) else None
        if kind not in SOURCE_KINDS:
            raise _bad(rel, f"{where} source.kind", "must be call, rows or file", names=[name])
        if kind == "rows" and not isinstance(source.get("rows"), list):
            raise _bad(rel, f"{where} source.rows", "must be a list of row objects", names=[name])
        if kind == "file" and not _has_file(vdir, source.get("path")):
            raise Refusal(f"{rel} {where} source.path names a file this version does not have",
                          next="add the data file to files or fix the path, and publish again", code="bad_entry",
                          names=[name])


def _doc(vdir: Path, prev: Optional[Path]) -> None:
    rel = "doc.json"
    doc = _changed_object(vdir, rel, prev)
    if doc is None or doc.get("tabs") is None:
        return
    from .docs import MAX_TAB_TITLE
    if not isinstance(doc["tabs"], list):
        raise _bad(rel, "tabs", "must be a list [{title, markdown}, ...]")
    for i, tab in enumerate(doc["tabs"]):
        if not isinstance(tab, dict):
            raise _bad(rel, f"tabs[{i}]", "must be an object {title, markdown}")
        if not isinstance(tab.get("markdown", ""), str):
            raise _bad(rel, f"tabs[{i}].markdown", "must be the tab's Markdown text")
        if len(str(tab.get("title") or "")) > MAX_TAB_TITLE:
            raise _bad(rel, f"tabs[{i}].title", f"is at most {MAX_TAB_TITLE} characters")
    for options in doc["selects"].values() if isinstance(doc.get("selects"), dict) else ():
        if isinstance(options, list) and any("{" in str(o) or "}" in str(o) for o in options):
            raise _bad(rel, "selects", "a dropdown's option holds no { or }")


def _design_system(vdir: Path, prev: Optional[Path]) -> None:
    rel = "tokens.json"
    tokens = _changed_object(vdir, rel, prev)
    if tokens is None:
        return
    from .dsbuild import SKIP  # meta, name, … are not families
    for key, family in tokens.items():
        if key == "type" or key in SKIP or not isinstance(family, dict) or not family or isinstance(family.get("tokens"), list):
            continue
        if key == "color" and isinstance(family.get("themes"), list):
            continue
        raise Refusal(f"{rel}: a token family (its key is in names) is a name-to-value map, which the page shows "
                      "empty", next='rewrite it as {"tokens": [{"name", "value", "usage"}, ...]} and publish again',
                      code="bad_entry", names=[key])


_CHECKS = {"motion": _motion, "slides": _slides, "dashboard": _dashboard, "doc": _doc,
           "design-system": _design_system}


def check(vdir: Path, kind: str, prev: Optional[Path] = None) -> None:
    """Refuse (code bad_entry) a version whose type's viewer would stop on or drop what it holds."""
    if kind in _CHECKS:
        _CHECKS[kind](vdir, prev)
