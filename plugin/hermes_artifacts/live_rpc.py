"""A dashboard's live queries over Hermes' plugin RPC, for a profile whose HTTP API cannot run them.

Hermes serves every profile but the launch one from a plugin host that never calls register(), so live.py has no
ctx.call_mcp there and answers ``no_ctx`` (live.home_tag). Hermes Desktop then sends the same op here, where
register() did run: ``dataset.start`` {artifact, op, args, home} gives {job}, ``dataset.result`` {job} gives
{pending} or, once, {value | error}. A job, because Hermes answers one socket's RPCs one after the other and a slow
query would hold up the user's chat. It goes through api.handle like the HTTP route: same approval, rules and allowlist.
"""

from __future__ import annotations

import contextvars
import threading
import time
import uuid

from . import live, store

OPS = ("dataset.run", "dataset.call", "dataset.test")  # never one that allows a query: that is the host dialog's
AT_ONCE = 8
KEEP_S = 300  # an answer nobody fetched is dropped after this long

_slots = threading.BoundedSemaphore(AT_ONCE)
_lock = threading.Lock()
_jobs: dict = {}  # job id -> None while it runs, then {"at", "answer"}


def start(params, *, session_id=None, **kwargs) -> dict:
    op, aid, args = params.get("op"), params.get("artifact"), params.get("args")
    if op not in OPS:
        raise ValueError(f"only {', '.join(OPS)} run here")
    if params.get("home") != live.home_tag():
        raise ValueError("this is another profile than the one that shows the dashboard")
    if not isinstance(aid, str) or not store.get_meta(aid):
        raise ValueError("unknown artifact")
    job = uuid.uuid4().hex

    def run():
        try:
            from . import api  # here: register() runs at every Hermes start, and api loads most of the package
            with _slots:
                answer = {"value": api.handle("POST", f"artifacts/{aid}/op", {}, {"op": op, "args": args})}
        except Exception as e:
            answer = {"error": str(e)[:300] or type(e).__name__}
        with _lock:
            _jobs[job] = {"at": time.monotonic(), "answer": answer}

    with _lock:
        now = time.monotonic()
        for old in [k for k, v in _jobs.items() if v and now - v["at"] > KEEP_S]:
            del _jobs[old]
        _jobs[job] = None
    try:
        # copy_context: the thread keeps the call's profile, which the store, the allowlist and the MCP client read
        threading.Thread(target=contextvars.copy_context().run, args=(run,), daemon=True).start()
    except Exception:
        with _lock:
            _jobs.pop(job, None)
        raise
    return {"job": job}


def result(params, *, session_id=None, **kwargs) -> dict:
    job = params.get("job")
    with _lock:
        if not isinstance(job, str) or job not in _jobs:
            raise ValueError("unknown job")
        if _jobs[job] is None:
            return {"pending": True}
        return _jobs.pop(job)["answer"]


def register(ctx) -> bool:
    """False on a Hermes without plugin RPC: the page then shows live.py's own message."""
    if not callable(getattr(ctx, "register_rpc", None)):
        return False
    ctx.register_rpc("dataset.start", start)
    ctx.register_rpc("dataset.result", result)
    return True
