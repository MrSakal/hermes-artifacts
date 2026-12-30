"""The WebAssembly half of web-ifc 0.0.81, which reads .ifc files in a model's page. The plugin ships no binary: this
machine downloads it once from npm, the package's own registry, and only after the person agreed in the page (api.py's
op ifc.reader with fetch). The address is fixed, nothing about the user goes along, and only the very file npm
published for that version is kept: the package and the file in it are checked by SHA-256, the kept file again at every read."""

from __future__ import annotations

import contextlib
import hashlib
import http.client
import io
import ssl
import tarfile
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Optional

from . import store

URL = "https://registry.npmjs.org/web-ifc/-/web-ifc-0.0.81.tgz"
PACKAGE_BYTES = 3_660_141
PACKAGE_SHA256 = "c16e089790de608d34bbe07c4a85ce115ee8877612e4ebb34632777e289a7c96"
MEMBER = "package/web-ifc.wasm"
WASM_SHA256 = "401f95450d584a8ccacfa7f59572c520e92c87cac3c5842479a7af2a9ecb7569"
SILENT_S = 20  # the longest wait for the next bytes
TOTAL_S = 90  # for the whole download (plugin.js waits a little longer for the answer)
_LOCK = globals().get("_LOCK") or threading.Lock()  # the same one after a reload: a download may be under way


class Failed(Exception):
    """No reader: offline (npm not reached, or too slow), refused (npm answered no, or sent us elsewhere), wrong (not the
    published file) or disk (it could not be kept). The page has a sentence for each."""


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *_):
        return None  # urllib then raises the 3xx answer as an HTTPError


def _path() -> Path:
    return store.root() / store.TOOLS / "web-ifc-0.0.81.wasm"


def _is(data: bytes, sha256: str) -> bool:
    return hashlib.sha256(data).hexdigest() == sha256


def _kept() -> Optional[bytes]:
    """The file kept here, or None; one that is not npm's any more (cut short, changed) is removed."""
    try:
        data = _path().read_bytes()
    except OSError:
        return None
    if _is(data, WASM_SHA256):
        return data
    with contextlib.suppress(OSError):
        _path().unlink()
    return None


def _download() -> bytes:
    opener = urllib.request.build_opener(urllib.request.HTTPSHandler(context=ssl.create_default_context()), _NoRedirect)
    request = urllib.request.Request(URL, headers={"User-Agent": "hermes-artifacts"})
    until = time.monotonic() + TOTAL_S
    package = bytearray()
    try:
        with opener.open(request, timeout=SILENT_S) as answer:
            while chunk := answer.read1(65536):
                package += chunk
                if len(package) > PACKAGE_BYTES:
                    raise Failed("wrong")
                if time.monotonic() > until:
                    raise Failed("offline")
    except urllib.error.HTTPError as e:
        e.close()
        raise Failed("refused")
    except (OSError, http.client.HTTPException):
        raise Failed("offline")
    if not _is(package, PACKAGE_SHA256):
        raise Failed("wrong")
    with tarfile.open(fileobj=io.BytesIO(package), mode="r:gz") as files:
        data = files.extractfile(MEMBER).read()
    if not _is(data, WASM_SHA256):
        raise Failed("wrong")
    return data


def wasm(fetch: bool = False) -> Optional[bytes]:
    """The reader's bytes, or None when they are not here. ``fetch``: the person agreed to the download."""
    data = _kept()
    if data or not fetch:
        return data
    with _LOCK:  # a second request waits for the first one's download and finds its file
        data = _kept()
        if data:
            return data
        data = _download()
        try:
            _path().parent.mkdir(exist_ok=True)
            store.write_atomic(_path(), data)
        except OSError:
            raise Failed("disk")
        return data
