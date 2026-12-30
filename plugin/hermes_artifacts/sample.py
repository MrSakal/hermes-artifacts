"""window.hermes.sample: a page asks the model one question.

Hermes Desktop calls this plugin's RPC method ``page.sample`` (register below) for the page; the handler makes
one ``ctx.llm`` call on the plugin's own auxiliary task (no tools, no web search, no chat history) and sends the
answer to the session as the event ``page.sampled`` {job, text | json | error}. Only for an artifact the user
allowed in Hermes Desktop's own dialog (store.sample_granted), at most PER_MINUTE calls a minute and BUSY_MAX
at once per artifact. Error codes: not_granted, rate_limited, unavailable.
"""

from __future__ import annotations

import contextvars
import threading
import time
import uuid

from . import store

TASK = "page_sample"
EVENT = "page.sampled"
PROMPT_MAX = 20000
SYSTEM_MAX = 4000
TOKENS_MAX = 4000
PER_MINUTE = 10
BUSY_MAX = 2

_lock = threading.Lock()
_started: dict = {}  # artifact id -> monotonic start times within the last minute
_busy: dict = {}  # artifact id -> calls running


def check(params) -> dict:
    """The page's request, bounded; ValueError for anything else."""
    p = params if isinstance(params, dict) else {}
    aid, prompt, system = p.get("artifact"), p.get("prompt"), p.get("system") or ""
    if not isinstance(aid, str) or not isinstance(prompt, str) or not isinstance(system, str):
        raise ValueError("page.sample takes {artifact, prompt, system?, json?, max_tokens?}")
    if not 0 < len(prompt) <= PROMPT_MAX or len(system) > SYSTEM_MAX:
        raise ValueError(f"a prompt of 1-{PROMPT_MAX} characters and a system text of at most {SYSTEM_MAX}")
    tokens = p.get("max_tokens")
    if tokens is not None and (not isinstance(tokens, int) or isinstance(tokens, bool) or not 0 < tokens <= TOKENS_MAX):
        raise ValueError(f"max_tokens is 1-{TOKENS_MAX}")
    store.get_meta(aid)  # a valid id, or ValueError
    return {"artifact": aid, "prompt": prompt, "system": system, "json": p.get("json") is True,
            "max_tokens": tokens or 1000}


def take(aid: str, now: float) -> bool:
    """A slot for one more call of this artifact (False: over the rate or too many at once)."""
    with _lock:
        recent = [t for t in _started.get(aid, []) if now - t < 60]
        _started[aid] = recent
        if len(recent) >= PER_MINUTE or _busy.get(aid, 0) >= BUSY_MAX:
            return False
        recent.append(now)
        _busy[aid] = _busy.get(aid, 0) + 1
        return True


def release(aid: str) -> None:
    with _lock:
        left = _busy.get(aid, 0) - 1
        if left > 0:
            _busy[aid] = left
        else:
            _busy.pop(aid, None)


def ask(llm, req: dict) -> dict:
    """One call; the user's text is redacted of secrets first."""
    try:
        from agent.redact import redact_sensitive_text  # Hermes' public plugin API
    except ImportError:
        def redact_sensitive_text(text, force=True):
            return text
    prompt = redact_sensitive_text(req["prompt"], force=True)
    system = redact_sensitive_text(req["system"], force=True)
    common = {"max_tokens": req["max_tokens"], "task": TASK, "purpose": "hermes-artifacts.page-sample"}
    if req["json"]:
        r = llm.complete_structured(instructions=system or "Answer with JSON only.",
                                    input=[{"type": "text", "text": prompt}], json_mode=True, **common)
        if r.parsed is None:
            return {"error": "unavailable", "detail": "the model did not answer with JSON"}
        return {"json": r.parsed}
    messages = ([{"role": "system", "content": system}] if system else []) + [{"role": "user", "content": prompt}]
    return {"text": llm.complete(messages=messages, **common).text}


def register(ctx) -> bool:
    """Registers page.sample when this Hermes offers plugin RPC and ctx.llm (else pages get "unavailable")."""
    needed = ("register_rpc", "emit_to_session", "register_auxiliary_task")
    if not all(callable(getattr(ctx, n, None)) for n in needed) or getattr(ctx, "llm", None) is None:
        return False
    ctx.register_auxiliary_task(TASK, display_name="Artifact pages",
                                description="Questions an artifact page asks the model (hermes.sample).")

    def handle(params, *, session_id=None, **kwargs):
        if not session_id:
            raise ValueError("page.sample needs a session_id")
        req = check(params)
        if not store.sample_granted(req["artifact"]):
            return {"error": "not_granted"}
        if not take(req["artifact"], time.monotonic()):
            return {"error": "rate_limited"}
        job = uuid.uuid4().hex

        def run():
            try:
                payload = ask(ctx.llm, req)
            except Exception as e:  # the provider's own failure: the page hears "unavailable"
                payload = {"error": "unavailable", "detail": str(e)[:300]}
            finally:
                release(req["artifact"])
            ctx.emit_to_session(session_id, EVENT, {"job": job, **payload})

        try:
            # copy_context: the thread keeps the call's agent scope, which ctx.llm reads
            threading.Thread(target=contextvars.copy_context().run, args=(run,), daemon=True).start()
        except Exception:
            release(req["artifact"])
            raise
        return {"job": job}

    ctx.register_rpc("page.sample", handle)
    return True
