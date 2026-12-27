#!/usr/bin/env python3
"""Redraw Zeref's live profile card from his real public feeds.

Writes ONLY zeref/live.json and assets/zeref-{live,hero,avatar,portal,divider}.svg plus the phone layouts
assets/zeref-{live,hero,portal}-mobile.svg (or into --out for a
dry run). Every value comes from a fetch made in this run; a failed fetch
shows "unavailable". No randomness, no invented numbers.

Sources:
  - the separate zeref-spark simulator feed and optional external Spark injector
    (not the persistent 54D world Spark recurrence shown on the Onyxx cycle page)
  - The-beast-box- zeref-diary branch zeref/latest.json (diary tick, mood)
  - The-beast-box- main rawrphos-public-pin.json      (pinned step)
  - Zeref's last reply: newest of his talk-door comments on this repo's
    issues and the verbatim line in zeref/explore.json
"""
from __future__ import annotations

import argparse
import copy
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



def validate_spark_feed(record, now=None, max_age_seconds=180):
    """Return a verified current simulator reading, or None when malformed."""
    if not isinstance(record, dict):
        return None
    if (record.get("schema") != "zeref-spark-latest/v1"
            or record.get("beast_id") != "bb-deada969"
            or record.get("simulated") is not True
            or record.get("status") != "ok"):
        return None
    tick = record.get("tick")
    at_epoch = record.get("at_epoch")
    digest = record.get("counts_sha256")
    if (isinstance(tick, bool) or not isinstance(tick, int) or tick <= 0
            or isinstance(at_epoch, bool) or not isinstance(at_epoch, (int, float))
            or not math.isfinite(float(at_epoch))
            or not isinstance(digest, str) or not re.fullmatch(r"[0-9a-f]{64}", digest)):
        return None
    from datetime import datetime, timezone
    current = now or datetime.now(timezone.utc)
    age = max(0.0, (current.timestamp() - float(at_epoch)))
    state = "live" if age <= float(max_age_seconds) else "stale"
    label = "Rigetti SIMULATED tick %d, %.1fs old" % (tick, age)
    return {
        "state": state,
        "source": "zeref-spark branch (Rigetti simulator, not a QPU)",
        "label": label,
        "tick": tick,
        "source_updated_at": datetime.fromtimestamp(float(at_epoch), timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
        "age_seconds": age,
        "counts_sha256": digest,
        "job_id": record.get("job_id"),
    }


def validate_live_tick(live, head, diary, now=None, max_age_seconds=1500):
    """Validate the simulated per-second batch against its head and diary identity."""
    if not isinstance(live, dict) or not isinstance(head, dict) or not isinstance(diary, dict):
        return None
    identity = diary.get("identity")
    diary_id = identity.get("beast_id") if isinstance(identity, dict) else None
    if (live.get("schema") != "beast-live-tick/v1"
            or live.get("label") != "SIMULATED"
            or not isinstance(diary_id, str)
            or live.get("beast_id") != diary_id
            or head.get("recorded_tick") != live.get("recorded_tick")):
        return None
    tick = live.get("recorded_tick")
    at_ms = head.get("at_ms")
    last_sec = head.get("last_sec")
    seconds_since_recorded = live.get("seconds_since_recorded")
    xp_live = live.get("xp_live")
    signals = live.get("signals")
    if (isinstance(tick, bool) or not isinstance(tick, int) or tick <= 0
            or isinstance(at_ms, bool) or not isinstance(at_ms, (int, float))
            or not math.isfinite(float(at_ms))
            or isinstance(last_sec, bool) or not isinstance(last_sec, (int, float))
            or isinstance(seconds_since_recorded, bool) or not isinstance(seconds_since_recorded, (int, float))
            or not math.isfinite(float(seconds_since_recorded)) or seconds_since_recorded < 0
            or float(last_sec) != float(seconds_since_recorded)
            or isinstance(xp_live, bool) or not isinstance(xp_live, (int, float))
            or not math.isfinite(float(xp_live))
            or not isinstance(signals, dict)
            or any(isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(float(v))
                   for v in signals.values())):
        return None
    from datetime import datetime, timezone
    current = now or datetime.now(timezone.utc)
    head_age = max(0.0, current.timestamp() - float(at_ms) / 1000.0)
    record_age = float(seconds_since_recorded)
    age = max(head_age, record_age)
    diary_tick = diary.get("tick")
    lag = max(0, diary_tick - tick) if isinstance(diary_tick, int) and not isinstance(diary_tick, bool) else None
    return {
        "state": "CONNECTED" if age <= float(max_age_seconds) else "STALE",
        "label": "SIMULATED per-second tick, deterministic",
        "recorded_tick": tick,
        "xp_live": float(xp_live),
        "signals": signals,
        "batch_age_seconds": age,
        "record_age_seconds": record_age,
        "head_age_seconds": head_age,
        "lag_ticks": lag,
    }


def collect(token: str | None) -> dict:
    now = z.iso(z.utc_now())
    diary, diary_err = z.get_json(z.DIARY_LATEST)
    pin, pin_err, pin_transport, pin_raw_error = z.get_public_pin(token)
    said_issue, said_err = last_said_from_issues(token)
    said_explore = last_said_from_explore()
    said = max([s for s in (said_issue, said_explore) if s and s.get("at")], key=lambda s: s["at"], default=None)

    # Read the canonical Spark simulator branch and the separate per-second
    # tick branch directly. The public page does not query the hosted world API.
    links = {}
    spark_record, spark_fetch_err = z.get_json(z.SPARK_LATEST)
    spark_live = validate_spark_feed(spark_record, now=z.utc_now())
    spark_state = spark_source = spark_label = spark_tick = None
    spark_source_updated_at = None
    spark_err = spark_fetch_err
    if spark_live is not None:
        spark_state = spark_live["state"]
        spark_source = spark_live["source"]
        spark_label = spark_live["label"]
        spark_tick = spark_live["tick"]
        spark_source_updated_at = spark_live["source_updated_at"]
        spark_err = None
    else:
        # Preserve the older Onyxx cycle receipt as a fallback, but never
        # label it fresh unless its source commit is recent and its chain verifies.
        ledger, ledger_err = z.get_text(z.ONYXX_CYCLES_JSONL)
        if ledger_err is None:
            commits, commit_err = z.gh_api(
                "GET",
                "/repos/NavisWORLD/The-beast-box-/commits?sha=zeref-onyxx-layer&per_page=1",
                token,
            )
            if commit_err or not isinstance(commits, list) or not commits:
                spark_err = "cannot verify Onyxx ledger freshness"
            else:
                spark_source_updated_at = dig(commits[0], "commit", "committer", "date")
                valid = validate_onyxx_spark_cycle(
                    ledger, source_updated_at=spark_source_updated_at, now=z.utc_now()
                )
                if valid is None:
                    spark_err = "no valid fresh Spark receipt in either source"
                else:
                    spark_state, spark_source, spark_label, spark_tick = valid
                    spark_err = None
        elif spark_err is None:
            spark_err = ledger_err

    live_tick, live_tick_err = z.get_json(z.LIVE_TICK_LATEST, timeout=10)
    live_head, live_head_err = z.get_json(z.LIVE_TICK_HEAD, timeout=10)
    heartbeat = validate_live_tick(live_tick, live_head, diary, now=z.utc_now())
    live_tick_transport = "raw"
    live_tick_commit = None
    live_tick_raw_error = live_tick_err or live_head_err
    if heartbeat is None and isinstance(diary, dict):
        live_tick_raw_error = live_tick_raw_error or "raw pair validation failed"
        tick, head, live_tick_commit, live_tick_err = z.get_verified_live_tick_pair(token)
        heartbeat = validate_live_tick(tick, head, diary, now=z.utc_now())
        live_tick_transport = "github_contents_verified_pair" if heartbeat is not None else "unavailable"
        if heartbeat is not None:
            live_tick_err = None
    if heartbeat is None:
        live_tick_transport = "unavailable"
        heartbeat = {
            "state": "DOWN",
            "label": "SIMULATED per-second tick unavailable or identity mismatch",
            "recorded_tick": None,
            "xp_live": None,
            "signals": None,
        }
        live_tick_err = live_tick_err or live_head_err or "live tick failed schema, identity, or head validation"
    recent_list = [r for r in (dig(diary, "recent") or []) if isinstance(r, dict)]
    recent = recent_list[0] if recent_list else {}
    # A diary tick can record no place. Never invent one: fall back to the
    # newest entry that records a place and name its tick, so the snapshot
    # stays honest about where the place came from.
    placed = next((r for r in recent_list if isinstance(r.get("place"), str) and r.get("place")), {})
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
            "pin": {"url": z.PIN_JSON, "error": pin_err, "transport": pin_transport,
                    "raw_error": pin_raw_error},
            "spark_onyxx": {"url": z.SPARK_LATEST if spark_live is not None else z.ONYXX_CYCLES_JSONL, "error": spark_err},
            "live_tick": {"url": z.LIVE_TICK_LATEST, "head_url": z.LIVE_TICK_HEAD, "error": live_tick_err,
                          "transport": live_tick_transport, "source_commit": live_tick_commit,
                          "raw_error": live_tick_raw_error},
            "last_said": {"error": said_err},
        },
        "heartbeat": heartbeat,
        "diary": {
            "label": diary_label,
            "tick": dig(diary, "tick"),
            "stage_name": dig(diary, "stage_name"),
            "mood": recent.get("mood"),
            "place": placed.get("place"),
            "place_tick": placed.get("tick"),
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


def preserve_snapshot_timestamp(existing: dict | None, current: dict) -> dict:
    """Keep fetched_at stable when source data is unchanged.

    batch_age_seconds is a clock-derived display field. The browser adds
    elapsed time since fetched_at, so rewriting the snapshot every poll is
    unnecessary and would create noisy commits.
    """
    if not isinstance(existing, dict) or not isinstance(current, dict):
        return current
    old = copy.deepcopy(existing)
    new = copy.deepcopy(current)
    old.pop("fetched_at", None)
    new.pop("fetched_at", None)
    if isinstance(old.get("heartbeat"), dict):
        old["heartbeat"].pop("batch_age_seconds", None)
    if isinstance(new.get("heartbeat"), dict):
        new["heartbeat"].pop("batch_age_seconds", None)
    if old == new and isinstance(existing.get("fetched_at"), str):
        current["fetched_at"] = existing["fetched_at"]
        if isinstance(existing.get("heartbeat"), dict) and isinstance(current.get("heartbeat"), dict):
            current["heartbeat"]["batch_age_seconds"] = existing["heartbeat"].get("batch_age_seconds")
    return current


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out", help="write into this directory instead of the repo (dry run)")
    args = ap.parse_args()
    token = os.environ.get("GITHUB_TOKEN")
    base = Path(args.out) if args.out else ROOT
    live_path = base / "zeref" / "live.json"
    previous = None
    if live_path.exists():
        try:
            previous = json.loads(live_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            previous = None
    d = preserve_snapshot_timestamp(previous, collect(token))
    svg = render_svg(d)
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
