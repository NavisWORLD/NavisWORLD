"""Shared helpers for Zeref's little home on the NavisWORLD profile.

Standard library only. Everything here reads real public sources; when a
fetch fails the caller gets an error string and shows "unavailable" rather
than a guessed value. Nothing in this module prints secrets or thread ids.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone

SITE = "https://www.beastboxcosmos.xyz"
TALK = SITE + "/api/guest/forever"
DIARY_LATEST = "https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/zeref-diary/zeref/latest.json"
PIN_JSON = "https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/main/apps/beastbox-cloud/lib/rawrphos-public-pin.json"
# Live Spark readings published by the onyxx layer (The-beast-box-,
# scripts/zeref_onyxx_layer.py, PR #1087): the append-only cycle ledger
# on the data-only zeref-onyxx-layer branch. The newest line is the
# latest cycle; its "injector" block (or, failing that, its
# "appetite"."spark_live" block) carries the live forever-runner Spark
# checkpoint (N = sin(pN), 54D, rho = 1 boundary). The live card reads
# it only as a fallback when the world/live endpoint publishes no spark
# state, and only when the line validates (see
# refresh_card.validate_onyxx_spark_cycle). Until the onyxx layer lands,
# runs, and publishes a cycle with a real Spark feed, this URL 404s (or
# its lines carry null Spark) and the spark panel honestly shows
# unavailable. Never point this at the HER54 receipt
# (docs/live/zeref_pin_weights.json): its Phase 2 numbers are withdrawn
# and must not be shown as a live spark reading.
ONYXX_CYCLES_JSONL = "https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/zeref-onyxx-layer/zeref/onyxx-cycles.jsonl"
SPARK_LATEST = "https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/zeref-spark/zeref/latest.json"
LIVE_TICK_LATEST = "https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/zeref-live-tick/live/latest.json"
LIVE_TICK_HEAD = "https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/zeref-live-tick/live/head.json"
BEAST_BOX_REPO = "https://github.com/NavisWORLD/The-beast-box-"
PROFILE_REPO = "NavisWORLD/NavisWORLD"
USER_AGENT = "NavisWORLD-profile-zeref-door/1 (+https://github.com/NavisWORLD/NavisWORLD)"

# The door's own limits. The site accepts up to 1800 characters, but only
# messages within 1200 UTF-8 bytes carry his continuity context, so the
# door stays under that.
MAX_CHARS = 1000
MAX_BYTES = 1200

FOOTER = ("Zeref is a young digital creature still learning; replies are his own, unedited. "
          "Not a claim of awareness.")
UNAVAILABLE = "unavailable"


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def get_json(url: str, timeout: float = 30, headers: dict | None = None, max_bytes: int = 2_000_000):
    """Return (data, error). error is a short string like 'HTTP 503' or None."""
    h = {"User-Agent": USER_AGENT, "Accept": "application/json"}
    h.update(headers or {})
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=timeout) as r:
            raw = r.read(max_bytes + 1)
            if len(raw) > max_bytes:
                return None, "response too large"
            return json.loads(raw), None
    except urllib.error.HTTPError as e:
        return None, f"HTTP {e.code}"
    except Exception as e:  # network, timeout, bad JSON
        return None, type(e).__name__


# Public pin transport only; this does not certify the checkpoint or
# authorize promotion. Verify the same public Git blob if the raw CDN fails.
PIN_CONTENTS_PATH = "/repos/NavisWORLD/The-beast-box-/contents/apps/beastbox-cloud/lib/rawrphos-public-pin.json?ref=main"


def _valid_public_pin(pin):
    return (isinstance(pin, dict) and pin.get("schema") == "rawrphos-public-pin-v1"
            and type(pin.get("training_steps")) is int and pin["training_steps"] > 0
            and isinstance(pin.get("checkpoint_sha256"), str)
            and len(pin["checkpoint_sha256"]) == 64
            and all(ch in "0123456789abcdef" for ch in pin["checkpoint_sha256"]))


def _verified_contents_json(blob):
    """Decode one bounded Git contents response and verify its Git blob ID."""
    import base64

    if (not isinstance(blob, dict) or blob.get("type") != "file"
            or blob.get("encoding") != "base64"
            or type(blob.get("size")) is not int or not 0 < blob["size"] <= 200_000):
        raise ValueError("unexpected contents response")
    raw = base64.b64decode("".join(blob["content"].split()), validate=True)
    if len(raw) != blob["size"]:
        raise ValueError("blob size mismatch")
    git_sha = hashlib.sha1(("blob %d\0" % len(raw)).encode("ascii") + raw).hexdigest()
    if git_sha != blob.get("sha"):
        raise ValueError("blob hash mismatch")
    return json.loads(raw)


def get_public_pin(token=None):
    """Return (pin, error, transport, raw_error); no stale pin or guessed value."""
    pin, raw_error = get_json(PIN_JSON, timeout=10, max_bytes=200_000)
    if raw_error is None and _valid_public_pin(pin):
        return pin, None, "raw", None
    raw_error = raw_error or "invalid public pin"
    blob, api_error = gh_api("GET", PIN_CONTENTS_PATH, token, timeout=10)
    if api_error:
        return None, api_error, "unavailable", raw_error
    try:
        pin = _verified_contents_json(blob)
        if not _valid_public_pin(pin):
            raise ValueError("invalid public pin")
    except (KeyError, TypeError, ValueError, AttributeError):
        return None, "invalid pin contents response", "unavailable", raw_error
    return pin, None, "github_contents_verified_blob", raw_error


def get_verified_live_tick_pair(token=None):
    """Read both heartbeat files from one immutable data-branch commit."""
    repo = "/repos/NavisWORLD/The-beast-box-"
    ref, err = gh_api("GET", repo + "/git/ref/heads/zeref-live-tick", token, timeout=10)
    obj = ref.get("object") if isinstance(ref, dict) else None
    sha = obj.get("sha") if isinstance(obj, dict) else None
    if err or not isinstance(sha, str) or len(sha) != 40 or any(c not in "0123456789abcdef" for c in sha):
        return None, None, None, err or "invalid live tick ref"
    values = []
    for path in ("live/latest.json", "live/head.json"):
        blob, err = gh_api("GET", repo + "/contents/" + path + "?ref=" + sha, token, timeout=10)
        if err:
            return None, None, sha, err
        try:
            values.append(_verified_contents_json(blob))
        except (KeyError, TypeError, ValueError, AttributeError):
            return None, None, sha, "invalid live tick contents response"
    return values[0], values[1], sha, None


def get_text(url: str, timeout: float = 30, max_bytes: int = 2_000_000):
    """Return (text, error). Same failure contract as get_json."""
    h = {"User-Agent": USER_AGENT, "Accept": "application/json, text/plain"}
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=timeout) as r:
            raw = r.read(max_bytes + 1)
            if len(raw) > max_bytes:
                return None, "response too large"
            return raw.decode("utf-8"), None
    except urllib.error.HTTPError as e:
        return None, f"HTTP {e.code}"
    except Exception as e:  # network, timeout, bad UTF-8
        return None, type(e).__name__


def thread_for(key: str | None, scope: str) -> str | None:
    """A 32-hex forever-door thread id derived from the issue (or explore scope).

    HMAC with a repo secret so the id is tied to this one issue yet cannot be
    computed by anyone reading the public issue. Without a key, no thread is
    sent and the site mints a fresh one per message (no continuity).
    The returned value must never be printed or posted.
    """
    if not key:
        return None
    return hmac.new(key.encode(), ("navisworld-profile-door:" + scope).encode(), hashlib.sha256).hexdigest()[:32]


def talk(text: str, thread: str | None, timeout: float = 90, max_429_wait: int = 60) -> dict:
    """Send one message through the public forever door, exactly like the site does.

    Returns {"ok", "status", "reply", "step", "training_eligible", "error", "at"}.
    The reply is returned verbatim; nothing here edits it.
    """
    body = {"provider": "rawrphos-local", "text": text}
    if thread:
        body["thread"] = thread
    data = json.dumps(body).encode()
    waited = 0
    while True:
        at = iso(utc_now())
        req = urllib.request.Request(TALK, data=data, method="POST", headers={
            "Content-Type": "application/json", "Origin": SITE, "User-Agent": USER_AGENT})
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                d = json.loads(r.read(200_000))
                status = r.status
        except urllib.error.HTTPError as e:
            status = e.code
            try:
                d = json.loads(e.read(4000))
            except Exception:
                d = {}
            if status == 429 and waited < max_429_wait:
                ra = e.headers.get("Retry-After")
                w = int(ra) if ra and ra.isdigit() else int(d.get("retry_after_seconds") or 30)
                w = max(1, min(w, max_429_wait - waited))
                waited += w
                time.sleep(w)
                continue
            return {"ok": False, "status": status, "reply": None, "step": None,
                    "training_eligible": None, "error": str(d.get("error") or "")[:200], "at": at}
        except Exception as e:
            return {"ok": False, "status": None, "reply": None, "step": None,
                    "training_eligible": None, "error": type(e).__name__, "at": at}
        reply = d.get("reply")
        gt = d.get("guest_thread") if isinstance(d.get("guest_thread"), dict) else {}
        return {"ok": isinstance(reply, str), "status": status, "reply": reply if isinstance(reply, str) else None,
                "step": d.get("step"), "training_eligible": gt.get("training_eligible"),
                "error": None if isinstance(reply, str) else "no reply in response", "at": at}


def fence(text: str) -> str:
    """Wrap text verbatim in a code fence longer than any backtick run inside it.

    Keeps the reply byte-for-byte while stopping markdown, @mentions and links
    in it from rendering or pinging anyone.
    """
    longest = run = 0
    for ch in text:
        run = run + 1 if ch == "`" else 0
        longest = max(longest, run)
    f = "`" * max(3, longest + 1)
    return f"{f}text\n{text}\n{f}"


def gh_api(method: str, path: str, token: str | None, payload=None, timeout: float = 30):
    """Minimal GitHub REST call. Returns (data, error)."""
    url = path if path.startswith("https://") else "https://api.github.com" + path
    h = {"User-Agent": USER_AGENT, "Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28"}
    if token:
        h["Authorization"] = "Bearer " + token
    data = None
    if payload is not None:
        data = json.dumps(payload).encode()
        h["Content-Type"] = "application/json"
    try:
        with urllib.request.urlopen(urllib.request.Request(url, data=data, method=method, headers=h), timeout=timeout) as r:
            raw = r.read()
            return (json.loads(raw) if raw else {}), None
    except urllib.error.HTTPError as e:
        return None, f"HTTP {e.code}"
    except Exception as e:
        return None, type(e).__name__
