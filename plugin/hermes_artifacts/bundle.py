"""Turn a multi-file artifact version into one self-contained HTML document.

Hermes Desktop renders an artifact as a ``data:`` URL inside a sandboxed frame (that is what works
when the desktop talks to a remote Hermes server), so relative references can't load. This inlines
them: ``<script src>`` and stylesheet ``<link>`` become inline blocks, and ``src``/``href``/``poster``
of media plus CSS ``url()`` become ``data:`` URIs. Absolute URLs (``https:``, ``data:``, ``//``) are
left alone. Links to another ``.html`` of the artifact get ``data-hermes-page`` so the bridge can ask
the host to open that page.
"""

from __future__ import annotations

import base64
import mimetypes
import posixpath
import re
from pathlib import Path

_EXTERNAL = re.compile(r"^(?:[a-z][a-z0-9+.-]*:|//|#)", re.I)
_IN_TAG = r"""(?:"[^"]*"|'[^']*'|[^'">])*"""
# The pieces of a document, so that a file named in a script, a comment or the page's own words stays as written.
_PIECE = re.compile(rf"<!--.*?-->|(?P<script><script\b{_IN_TAG}>)(?P<code>.*?)</script\s*>"
                    rf"|(?P<style><style\b{_IN_TAG}>)(?P<css>.*?)</style\s*>|(?P<tag><[a-z]{_IN_TAG}>)", re.I | re.S)
_ATTR = re.compile(r"""(\s)([^\s=>"'/]+)\s*=\s*("[^"]*"|'[^']*')""")
_SCRIPT_SRC = re.compile(r"<script\b([^>]*?)\bsrc\s*=\s*([\"'])([^\"']+)\2([^>]*)>\s*</script\s*>", re.I)
_LINK_CSS = re.compile(r"<link\b", re.I)
_CSS_URL = re.compile(r"url\(\s*([\"']?)([^\"')]+)\1\s*\)", re.I)
_CSS_IMPORT = re.compile(r"@import\s+([\"'])([^\"']+)\1\s*;", re.I)
MAX_INLINE = 16 * 1024 * 1024

mimetypes.add_type("font/woff2", ".woff2")
mimetypes.add_type("font/woff", ".woff")
mimetypes.add_type("image/svg+xml", ".svg")
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/javascript", ".mjs")


class _Ctx:
    def __init__(self, root: Path):
        self.root = root.resolve()
        self.total = 0
        self.seen: set[Path] = set()  # every local file the document pulled in

    def resolve(self, base_rel: str, ref: str) -> Path | None:
        ref = ref.split("#", 1)[0].split("?", 1)[0].strip()
        if not ref or _EXTERNAL.match(ref):
            return None
        rel = posixpath.normpath(posixpath.join(posixpath.dirname(base_rel), ref)).lstrip("/")
        p = (self.root / rel).resolve()
        if self.root not in p.parents or not p.is_file():  # a prefix test would let v1/ reach v10/
            return None
        self.seen.add(p)
        return p

    def data_uri(self, p: Path) -> str:
        raw = p.read_bytes()
        self.total += len(raw)
        if self.total > MAX_INLINE:
            raise ValueError("inlined assets exceed 16 MB")
        mime = mimetypes.guess_type(p.name)[0] or "application/octet-stream"
        if mime == "text/css":
            raw = self.css(raw.decode("utf-8", "replace"), self.rel(p)).encode("utf-8")
        return f"data:{mime};base64,{base64.b64encode(raw).decode()}"

    def rel(self, p: Path) -> str:
        return p.relative_to(self.root).as_posix()

    def css(self, text: str, base_rel: str, depth: int = 0) -> str:
        def imp(m):
            p = self.resolve(base_rel, m.group(2))
            if not p or depth > 4:
                return m.group(0)
            return self.css(p.read_text("utf-8", "replace"), self.rel(p), depth + 1)

        def url(m):
            p = self.resolve(base_rel, m.group(2))
            return f'url("{self.data_uri(p)}")' if p else m.group(0)

        return _CSS_URL.sub(url, _CSS_IMPORT.sub(imp, text))


def bundle(root: Path, entry: str = "index.html", seen: set | None = None) -> str:
    """Return ``entry`` with every local reference under ``root`` inlined.

    ``seen``, when given, receives the path of every file that went into the result (the entry too)."""
    ctx = _Ctx(root)
    if seen is not None:
        ctx.seen = seen
        seen.add((ctx.root / entry).resolve())
    html = (root / entry).read_text("utf-8", "replace")

    def script(m):
        p = ctx.resolve(entry, m.group(3))
        if not p:
            return m.group(0)
        js = p.read_text("utf-8", "replace").replace("</script", "<\\/script")
        ctx.total += len(js)
        return f"<script{m.group(1)}{m.group(4)}>{js}</script>"

    def stylesheet(m):
        tag = m.group("tag")
        if not re.search(r"\brel\s*=\s*[\"']?stylesheet", tag, re.I):
            return with_files(tag)
        h = re.search(r"\bhref\s*=\s*([\"'])([^\"']+)\1", tag, re.I)
        p = ctx.resolve(entry, h.group(2)) if h else None
        if not p:
            return with_files(tag)
        css = ctx.css(p.read_text("utf-8", "replace"), ctx.rel(p)).replace("</style", "<\\/style")
        return f"<style>{css}</style>"

    def attr(m):
        space, name, q, ref = m.group(1), m.group(2), m.group(3)[0], m.group(3)[1:-1]
        if name.lower() == "srcset":
            return f"{space}{name}={q}{srcset(ref)}{q}"
        p = ctx.resolve(entry, ref) if name.lower() in ("src", "poster", "href", "data-src") else None
        if not p:
            return m.group(0)
        if name.lower() == "href" and p.suffix.lower() in (".html", ".htm"):
            return f'{space}{name}={q}#{q} data-hermes-page={q}{ctx.rel(p)}{q}'
        return f"{space}{name}={q}{ctx.data_uri(p)}{q}"

    def srcset(candidates):
        parts = []
        for item in candidates.split(","):
            bits = item.strip().split(None, 1)
            if not bits:
                continue
            p = ctx.resolve(entry, bits[0])
            parts.append(" ".join([ctx.data_uri(p) if p else bits[0], *bits[1:]]))
        return ", ".join(parts)

    def with_files(tag):
        return _ATTR.sub(attr, tag)

    def piece(m):
        if m.group("script"):
            whole = _SCRIPT_SRC.fullmatch(m.group(0))
            return script(whole) if whole else with_files(m.group("script")) + m.group(0)[len(m.group("script")):]
        if m.group("style"):
            return m.group("style") + ctx.css(m.group("css"), entry) + "</style>"
        if m.group("tag"):
            return stylesheet(m) if _LINK_CSS.match(m.group("tag")) else with_files(m.group("tag"))
        return m.group(0)

    return _PIECE.sub(piece, html)


# What an exported page finds as window.hermes: nothing leaves the page and nobody answers. Stored values last as long
# as the page is open, a download is the browser's own, and what needs Hermes is refused as when no host answers.
# (The charset again before it: a browser looks for that in a file's first 1024 bytes only.)
_STAND_IN = """<meta charset="utf-8"><script>
window.hermes = window.hermes || (function () {
  var stored = new Map();
  function refuse() { var e = new Error("not available in an exported page"); e.code = "unavailable"; return Promise.reject(e); }
  function nothing() {}
  function withRefusals(known) { return new Proxy(known, { get: function (o, name) { return name in o || typeof name !== "string" || name === "then" ? o[name] : refuse; } }); }
  return withRefusals({
    platform: "export", version: 2,
    storage: {
      get: function (key) { return Promise.resolve(stored.has(key) ? JSON.parse(stored.get(key)) : null); },
      set: function (key, value) { if (value == null) stored.delete(key); else stored.set(key, JSON.stringify(value)); return Promise.resolve(); },
      remove: function (key) { stored.delete(key); return Promise.resolve(); },
      list: function () { return Promise.resolve(Array.from(stored.keys()).sort()); }
    },
    files: withRefusals({ list: function () { return Promise.resolve([]); } }),
    hot: { data: null, snapshot: nothing, ready: function (start) { setTimeout(function () { start(null); }, 0); } },
    download: function (name, content, type) {
      var link = document.createElement("a"), url = URL.createObjectURL(new Blob([content], { type: type || "application/octet-stream" }));
      link.href = url; link.download = String(name); link.click();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      return Promise.resolve({ ok: true });
    },
    on: function () { return nothing; },
    locate: nothing, hover: nothing, moved: nothing, comment: nothing, pick: nothing, ready: nothing
  });
})();
</script>"""
_USES_HERMES = re.compile(r"\bhermes\s*(?:\?\.|[.\[])|\bwindow\.hermes\b")
_START = re.compile(rf"<!--.*?-->|(<head\b{_IN_TAG}>)|(<html\b{_IN_TAG}>(?!\s*<head\b)|<!doctype[^>]*>(?!\s*<(?:html|head)\b))", re.I | re.S)


def standalone(html: str) -> str:
    """A bundled page for a file of its own: one that uses window.hermes gets a stand-in for it before its scripts."""
    if not _USES_HERMES.search(html):
        return html
    start = next((m.end() for m in _START.finditer(html[:4096]) if m.group(1) or m.group(2)), 0)
    return html[:start] + _STAND_IN + html[start:]
