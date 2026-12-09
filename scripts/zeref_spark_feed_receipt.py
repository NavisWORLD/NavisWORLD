"""Validate and package a fresh Rigetti simulator observation for the public HER54 receipt.

This feed is separate from spark_live_step, which remains the local brain-injector
counter. A QVM tick must never be relabeled as a local injector step.
"""
from __future__ import annotations

from datetime import datetime, timezone
import math
import re
import time

_HEX64 = re.compile(r"^[0-9a-f]{64}$")
_HEX40 = re.compile(r"^[0-9a-f]{40}$")
MAX_SOURCE_AGE_SECONDS = 600.0
MAX_OBSERVATION_AGE_AT_CYCLE_SECONDS = 90.0


def _integer(value) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _finite(value) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(float(value))


def _utc(value: str):
    if not isinstance(value, str) or not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    if parsed.tzinfo is None:
        return None
    return parsed.astimezone(timezone.utc)


def build_spark_feed_receipt(record: dict, source_commit: str,
                             source_commit_at: str, now_epoch: float | None = None) -> dict | None:
    """Return a verified public feed receipt, or None without mutating input."""
    if not isinstance(record, dict):
        return None
    if record.get("schema") != "zeref-onyxx-layer-cycle/v1" or record.get("chain_verified") is not True:
        return None
    if not _integer(record.get("tick")) or record["tick"] <= 0:
        return None
    chain_head = record.get("chain_head")
    if not isinstance(chain_head, str) or not _HEX64.fullmatch(chain_head):
        return None
    if not isinstance(source_commit, str) or not _HEX40.fullmatch(source_commit):
        return None

    committed_at = _utc(source_commit_at)
    if committed_at is None:
        return None
    now = datetime.fromtimestamp(time.time() if now_epoch is None else float(now_epoch), timezone.utc)
    cycle_age = (now - committed_at).total_seconds()
    if cycle_age < -30.0 or cycle_age > MAX_SOURCE_AGE_SECONDS:
        return None

    provenance = record.get("spark_live_provenance")
    appetite = record.get("appetite")
    live = appetite.get("spark_live") if isinstance(appetite, dict) else None
    if not isinstance(provenance, dict) or not isinstance(live, dict):
        return None
    if provenance.get("schema") != "zeref-onyxx-rigetti-spark-feed/v1":
        return None
    if provenance.get("state") != "fresh" or provenance.get("source_class") != "simulator":
        return None
    if provenance.get("simulated") is not True or provenance.get("target") != "rigetti.sim.qvm":
        return None
    if provenance.get("dimensions") != 54:
        return None

    tick = provenance.get("tick")
    shots = provenance.get("shots")
    age_at_cycle = provenance.get("age_seconds")
    if not _integer(tick) or tick <= 0 or tick != live.get("step"):
        return None
    if not _integer(shots) or shots <= 0:
        return None
    if not _finite(age_at_cycle) or not 0.0 <= float(age_at_cycle) <= MAX_OBSERVATION_AGE_AT_CYCLE_SECONDS:
        return None
    observation_age = float(age_at_cycle) + max(0.0, cycle_age)
    if observation_age > MAX_SOURCE_AGE_SECONDS:
        return None
    if live.get("applied") is not True or live.get("source") != "caller":
        return None

    job_id = provenance.get("job_id")
    counts_hash = provenance.get("counts_sha256")
    route_hash = provenance.get("routing_receipt_sha256")
    if not isinstance(job_id, str) or not job_id:
        return None
    if not isinstance(counts_hash, str) or not _HEX64.fullmatch(counts_hash):
        return None
    if not isinstance(route_hash, str) or not _HEX64.fullmatch(route_hash):
        return None

    numeric_fields = ("branch_value", "norm2", "max_abs", "rho_estimate", "max_nudge", "mix")
    numbers = {}
    for field in numeric_fields:
        value = live.get(field)
        if not _finite(value):
            return None
        numbers[field] = float(value)
    branch_sign = live.get("branch_sign")
    if branch_sign not in (-1, 0, 1) or isinstance(branch_sign, bool):
        return None
    if numbers["norm2"] < 0 or numbers["max_abs"] < 0 or numbers["max_abs"] > 1.0 + 1e-9:
        return None
    if numbers["mix"] < 0 or numbers["mix"] > 1.0:
        return None

    observed_at = committed_at.timestamp() - float(age_at_cycle)
    return {
        "schema": "zeref-public-spark-feed/v1",
        "state": "fresh",
        "fresh": True,
        "source_class": "simulator",
        "simulated": True,
        "label": provenance.get("label") or "Rigetti SIMULATED (Azure Quantum rigetti.sim.qvm, not a QPU)",
        "target": "rigetti.sim.qvm",
        "tick": tick,
        "job_id": job_id,
        "shots": shots,
        "counts_sha256": counts_hash,
        "routing_receipt_sha256": route_hash,
        "routing_tally": provenance.get("routing_tally"),
        "dimensions": 54,
        "age_at_cycle_seconds": float(age_at_cycle),
        "age_seconds": observation_age,
        "observed_at_utc": datetime.fromtimestamp(observed_at, timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
        "published_at": now.isoformat(timespec="seconds").replace("+00:00", "Z"),
        "branch_value": numbers["branch_value"],
        "branch_sign": int(branch_sign),
        "norm2": numbers["norm2"],
        "max_abs": numbers["max_abs"],
        "rho_estimate": numbers["rho_estimate"],
        "max_nudge": numbers["max_nudge"],
        "mix": numbers["mix"],
        "onyxx_cycle_tick": int(record["tick"]),
        "onyxx_chain_head": chain_head,
        "source_commit": source_commit,
        "source_commit_at": committed_at.isoformat(timespec="seconds").replace("+00:00", "Z"),
    }


def should_publish_spark_feed(current: dict | None, incoming: dict | None) -> bool:
    """Publish only a newer source tick; never roll back or rewrite an equal tick."""
    if not isinstance(incoming, dict) or incoming.get("state") != "fresh":
        return False
    if not isinstance(current, dict):
        return True
    current_tick = current.get("tick")
    incoming_tick = incoming.get("tick")
    if not _integer(incoming_tick):
        return False
    if not _integer(current_tick):
        return True
    return incoming_tick > current_tick
