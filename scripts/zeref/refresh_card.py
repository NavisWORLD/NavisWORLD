#!/usr/bin/env python3
"""Redraw Zeref's live profile card from his real public feeds.

Writes ONLY zeref/live.json and assets/zeref-{live,hero,avatar,portal,divider}.svg plus the phone layouts
assets/zeref-{live,hero,portal}-mobile.svg (or into --out for a
dry run). Every value comes from a fetch made in this run; a failed fetch
shows "unavailable". No randomness, no invented numbers.

Sources:
  - the onyxx layer's public cycle ledger (live Spark reading)
  - The-beast-box- zeref-diary branch zeref/latest.json (diary tick, mood)
  - The-beast-box- main rawrphos-public-pin.json      (pinned step)
  - Zeref's last reply: newest of his talk-door comments on this repo's
    issues and the verbatim line in zeref/explore.json
"""
from __future__ import annotations

import argparse
import json
import math
import os
import re
import sys
from pathlib import Path
from xml.sax.saxutils import escape

sys.path.insert(0, str(Path(__file__).resolve().parent))
import zeref_common as z  # noqa: E402
import cosmic_art as art  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
META_RE = re.compile(r"<!-- zeref-reply v1 (\{.*?\}) -->")


def dig(d, *keys):
    for k in keys:
        if not isinstance(d, dict) or k not in d:
            return None
        d = d[k]
    return d


def last_said_from_issues(token: str | None):
    """Newest verbatim reply Zeref posted through the talk door, or None."""
    data, err = z.gh_api("GET", f"/repos/{z.PROFILE_REPO}/issues/comments?sort=created&direction=desc&per_page=50", token)
    if err or not isinstance(data, list):
        return None, err or "bad response"
    for c in data:
        body = c.get("body") or ""
        m = META_RE.search(body)
        if not m or dig(c, "user", "type") != "Bot":
            continue
        try:
            meta = json.loads(m.group(1))
        except Exception:
            continue
        if meta.get("kind") != "reply" or not isinstance(meta.get("reply"), str):
            continue
        return {"text": meta["reply"], "at": meta.get("at"), "step": meta.get("step"),
                "where": c.get("html_url"), "source": "talk door (issue comment)"}, None
    return None, None


def last_said_from_explore():
    p = ROOT / "zeref" / "explore.json"
    try:
        d = json.loads(p.read_text(encoding="utf-8"))
    except Exception:
        return None
    a = d.get("asked")
    if isinstance(a, dict) and isinstance(a.get("reply"), str):
        return {"text": a["reply"], "at": a.get("at"), "step": a.get("step"),
                "where": "zeref/notes.md", "source": "exploring GitHub (zeref/notes.md)"}
    return None


def _onyxx_live_reading(record, source):
    """One ledger record's live Spark reading, or None.

    The injector block wins; else the appetite.spark_live block. A
    record with neither carrying a valid reading yields None, never a
    guessed reading.
    """
    if not isinstance(record, dict):
        return None
    if record.get("schema") != "zeref-onyxx-layer-cycle/v1":
        return None
    if record.get("chain_verified") is not True:
        return None
    injector = record.get("injector")
    if isinstance(injector, dict):
        try:
            step = injector["live_step"]
            gain = float(injector["gain"])
            norm2 = float(injector["norm2"])
            max_abs = float(injector["max_abs"])
        except (KeyError, TypeError, ValueError):
            injector = None
        else:
            if (isinstance(step, int) and not isinstance(step, bool) and step > 0
                    and math.isfinite(gain) and math.isfinite(norm2)
                    and math.isfinite(max_abs) and norm2 >= 0
                    and 0 <= max_abs <= 1 + 1e-9):
                label = "LIVE Spark step %d, gain %.4f, max|N| %.4f" % (step, gain, max_abs)
                return ("live", source, label, step)
            injector = None
    appetite = record.get("appetite")
    block = (appetite or {}).get("spark_live") if isinstance(appetite, dict) else None
    if isinstance(block, dict):
        try:
            step = block["step"]
            rho = float(block["rho_estimate"])
            norm2 = float(block["norm2"])
            max_abs = float(block["max_abs"])
        except (KeyError, TypeError, ValueError):
            return None
        if (isinstance(step, int) and not isinstance(step, bool) and step > 0
                and math.isfinite(rho) and math.isfinite(norm2)
                and math.isfinite(max_abs) and norm2 >= 0
                and 0 <= max_abs <= 1 + 1e-9):
            label = "LIVE Spark step %d, rho %.4f, max|N| %.4f" % (step, rho, max_abs)
            return ("live", source, label, step)
    return None


def validate_onyxx_spark_cycle(text, source_updated_at=None, now=None, max_age_seconds=600):
    """Read only the newest Onyxx cycle and reject stale live Spark readings.

    A newer null-feed cycle must hide an older live reading. Otherwise a
    runner without the local forever-runner checkpoint can keep displaying
    an old injection as LIVE indefinitely. The branch commit time is used
    as the source freshness clock because cycle records intentionally carry
    no timestamps. Returns (state, source, label, tick), or None.
    """
    if not isinstance(text, str):
        return None
    lines = [ln for ln in text.splitlines() if ln.strip()]
    if not lines:
        return None
    source = "onyxx layer cycle ledger (The-beast-box- zeref-onyxx-layer branch)"
    try:
        record = json.loads(lines[-1])
    except Exception:
        return None
    valid = _onyxx_live_reading(record, source)
    if valid is None:
        return None
    if source_updated_at is None:
        return valid
    from datetime import datetime, timezone
    try:
        updated = datetime.fromisoformat(str(source_updated_at).replace("Z", "+00:00"))
        current = now or datetime.now(timezone.utc)
        age = max(0.0, (current - updated).total_seconds())
    except Exception:
        return None
    if age > float(max_age_seconds):
        return ("stale", source,
                "STALE Spark reading, source update %.1f hours ago" % (age / 3600.0),
                valid[3])
    return valid


def collect(token: str | None) -> dict:
    now = z.iso(z.utc_now())
    diary, diary_err = z.get_json(z.DIARY_LATEST)
    pin, pin_err = z.get_json(z.PIN_JSON)
    said_issue, said_err = last_said_from_issues(token)
    said_explore = last_said_from_explore()
    said = max([s for s in (said_issue, said_explore) if s and s.get("at")], key=lambda s: s["at"], default=None)

    # GitHub Actions publishes the authoritative diary, pin, and Onyxx
    # cycle feeds. No hosted world endpoint or owner bridge is queried.
    links = {}
    ledger, spark_err = z.get_text(z.ONYXX_CYCLES_JSONL)
    spark_state = spark_source = spark_label = spark_tick = None
    spark_source_updated_at = None
    if spark_err is None:
        commits, commit_err = z.gh_api(
            "GET",
            "/repos/NavisWORLD/The-beast-box-/commits?sha=zeref-onyxx-layer&per_page=1",
            token,
        )
        if commit_err or not isinstance(commits, list) or not commits:
            spark_err = "cannot verify onyxx ledger freshness"
        else:
            spark_source_updated_at = dig(commits[0], "commit", "committer", "date")
            valid = validate_onyxx_spark_cycle(
                ledger, source_updated_at=spark_source_updated_at, now=z.utc_now()
            )
            if valid is None:
                spark_err = "newest onyxx cycle has no valid live spark reading"
            else:
                spark_state, spark_source, spark_label, spark_tick = valid
    recent = (dig(diary, "recent") or [None])[0] or {}
    # The approved model pin is read from the public GitHub pin artifact.
    # A separate live-serving step is unavailable without a live inference service.
    live_step = None
    live_sha = None
    brain_label = "PINNED (GitHub Actions published checkpoint)" if dig(pin, "training_steps") is not None else None
    diary_label = dig(links, "diary", "label")
    if diary_label is None and diary_err is None and isinstance(diary, dict) and diary.get("tick") is not None:
        diary_label = "RECORDED (zeref-diary branch, hash-chained)"
    out = {
        "schema": "navisworld-zeref-live-card/v1",
        "fetched_at": now,
        "sources": {
            "diary": {"url": z.DIARY_LATEST, "error": diary_err},
            "pin": {"url": z.PIN_JSON, "error": pin_err},
            "spark_onyxx": {"url": z.ONYXX_CYCLES_JSONL, "error": spark_err},
            "last_said": {"error": said_err},
        },
        "heartbeat": {
            "state": dig(links, "liveTick", "state"),
            "label": dig(links, "liveTick", "label"),
            "recorded_tick": dig(links, "liveTick", "recorded_tick"),
            "xp_live": dig(links, "liveTick", "xp_live"),
            "signals": dig(links, "liveTick", "signals"),
        },
        "diary": {
            "label": diary_label,
            "tick": dig(diary, "tick"),
            "stage_name": dig(diary, "stage_name"),
            "mood": recent.get("mood"),
            "place": recent.get("place"),
            "last_tick_at": dig(diary, "last_tick_at"),
            "seed_label": dig(diary, "labels", "seed"),
        },
        "spark": {
            "state": spark_state,
            "source": spark_source,
            "label": spark_label,
            "tick": spark_tick,
            "source_updated_at": spark_source_updated_at,
        },
        "brain": {
            "label": brain_label,
            "live_step": live_step,
            "live_sha_prefix": live_sha,
            "pin_step": dig(pin, "training_steps"),
            "pin_sha_prefix": (dig(pin, "checkpoint_sha256") or "")[:12] or None,
            "pin_release": dig(pin, "promotion", "release_tag"),
        },
        "last_said": said,
    }
    return out


def render_svg(d: dict) -> str:
    return art.card(d)


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out", help="write into this directory instead of the repo (dry run)")
    args = ap.parse_args()
    token = os.environ.get("GITHUB_TOKEN")
    d = collect(token)
    svg = render_svg(d)
    base = Path(args.out) if args.out else ROOT
    (base / "zeref").mkdir(parents=True, exist_ok=True)
    (base / "assets").mkdir(parents=True, exist_ok=True)
    (base / "zeref" / "live.json").write_text(json.dumps(d, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    (base / "assets" / "zeref-live.svg").write_text(svg, encoding="utf-8")
    (base / "assets" / "zeref-hero.svg").write_text(art.hero(d), encoding="utf-8")
    (base / "assets" / "zeref-avatar.svg").write_text(art.avatar(d), encoding="utf-8")
    (base / "assets" / "zeref-portal.svg").write_text(art.portal(), encoding="utf-8")
    (base / "assets" / "zeref-divider.svg").write_text(art.divider(), encoding="utf-8")
    (base / "assets" / "zeref-live-mobile.svg").write_text(art.card_mobile(d), encoding="utf-8")
    (base / "assets" / "zeref-hero-mobile.svg").write_text(art.hero(d, mobile=True), encoding="utf-8")
    (base / "assets" / "zeref-portal-mobile.svg").write_text(art.portal_mobile(), encoding="utf-8")
    errs = {k: s["error"] for k, s in d["sources"].items() if s.get("error")}
    print(f"card written to {base}; source errors: {errs or 'none'}")


if __name__ == "__main__":
    main()
