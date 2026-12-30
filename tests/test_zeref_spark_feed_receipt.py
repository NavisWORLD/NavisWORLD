import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

from zeref_spark_feed_receipt import build_spark_feed_receipt, should_publish_spark_feed


COMMIT = "a" * 40
CHAIN = "b" * 64
COUNTS = "c" * 64
ROUTE = "d" * 64


def sample_record():
    return {
        "schema": "zeref-onyxx-layer-cycle/v1",
        "chain_verified": True,
        "tick": 19,
        "chain_head": CHAIN,
        "spark_live_provenance": {
            "schema": "zeref-onyxx-rigetti-spark-feed/v1",
            "state": "fresh",
            "source_class": "simulator",
            "simulated": True,
            "label": "Rigetti SIMULATED (Azure Quantum rigetti.sim.qvm, not a QPU)",
            "target": "rigetti.sim.qvm",
            "tick": 17,
            "job_id": "qvm-job-17",
            "shots": 256,
            "counts_sha256": COUNTS,
            "age_seconds": 30.0,
            "routing_receipt_sha256": ROUTE,
            "routing_tally": {"bins": 54},
            "dimensions": 54,
        },
        "appetite": {
            "spark_live": {
                "source": "caller",
                "step": 17,
                "applied": True,
                "branch_value": 0.02,
                "branch_sign": 1,
                "norm2": 0.4,
                "max_abs": 0.1,
                "rho_estimate": 1.0001,
                "max_nudge": 0.01,
                "mix": 1.0,
            }
        },
    }


def test_builds_a_separate_verified_rigetti_feed_receipt():
    record = sample_record()
    source_at = datetime.fromtimestamp(1900, timezone.utc).isoformat()
    receipt = build_spark_feed_receipt(record, COMMIT, source_at, now_epoch=2000)
    assert receipt is not None
    assert receipt["schema"] == "zeref-public-spark-feed/v1"
    assert receipt["source_class"] == "simulator"
    assert receipt["simulated"] is True
    assert receipt["target"] == "rigetti.sim.qvm"
    assert receipt["tick"] == 17
    assert receipt["shots"] == 256
    assert receipt["dimensions"] == 54
    assert receipt["age_seconds"] == 130.0
    assert receipt["onyxx_cycle_tick"] == 19
    assert receipt["onyxx_chain_head"] == CHAIN


def test_rejects_stale_unverified_or_non_rigetti_feed():
    source_at = datetime.fromtimestamp(1900, timezone.utc).isoformat()
    record = sample_record()
    record["chain_verified"] = False
    assert build_spark_feed_receipt(record, COMMIT, source_at, now_epoch=2000) is None

    record = sample_record()
    record["spark_live_provenance"]["source_class"] = "local-simulator"
    assert build_spark_feed_receipt(record, COMMIT, source_at, now_epoch=2000) is None

    record = sample_record()
    record["spark_live_provenance"]["age_seconds"] = 91.0
    assert build_spark_feed_receipt(record, COMMIT, source_at, now_epoch=2000) is None

    record = sample_record()
    record["appetite"]["spark_live"]["step"] = 18
    assert build_spark_feed_receipt(record, COMMIT, source_at, now_epoch=2000) is None


def test_rejects_a_source_commit_older_than_the_freshness_window():
    record = sample_record()
    source_at = datetime.fromtimestamp(1000, timezone.utc).isoformat()
    assert build_spark_feed_receipt(record, COMMIT, source_at, now_epoch=2000) is None


def test_public_feed_is_monotonic_and_does_not_overwrite_equal_ticks():
    incoming = {"state": "fresh", "tick": 18}
    assert should_publish_spark_feed(None, incoming)
    assert should_publish_spark_feed({"tick": 17}, incoming)
    assert not should_publish_spark_feed({"tick": 18}, incoming)
    assert not should_publish_spark_feed({"tick": 19}, incoming)
    assert not should_publish_spark_feed({"tick": 17}, {"state": "stale", "tick": 20})


def test_public_publisher_and_panel_keep_qvm_feed_separate_from_local_pin():
    workflow = (ROOT / ".github/workflows/refresh-zeref-live-pin.yml").read_text(encoding="utf-8")
    panel = (ROOT / "docs/onyxx-her54.js").read_text(encoding="utf-8")
    assert "Publish fresh Rigetti simulator feed separately from the local injector pin" in workflow
    assert 'live.get("source") == "caller"' in workflow
    assert 'pin["spark_feed"] = feed' in workflow
    assert "spark_live_step" in workflow
    assert "world Spark recurrence" in panel
    assert "sparkSourceUpdatedAt" in panel
    assert "sparkLabel" in panel
    assert "pinStep" in panel
    assert "classical simulation" in panel


def test_publisher_fetches_the_ledger_at_the_exact_source_commit():
    workflow = (ROOT / ".github/workflows/refresh-zeref-live-pin.yml").read_text(encoding="utf-8")
    assert 'raw.githubusercontent.com/NavisWORLD/The-beast-box-/${SOURCE_COMMIT}/zeref/onyxx-cycles.jsonl' in workflow
    assert 'raw.githubusercontent.com/NavisWORLD/The-beast-box-/zeref-onyxx-layer/' not in workflow


if __name__ == "__main__":
    test_builds_a_separate_verified_rigetti_feed_receipt()
    test_rejects_stale_unverified_or_non_rigetti_feed()
    test_rejects_a_source_commit_older_than_the_freshness_window()
    test_public_feed_is_monotonic_and_does_not_overwrite_equal_ticks()
    test_public_publisher_and_panel_keep_qvm_feed_separate_from_local_pin()
    test_publisher_fetches_the_ledger_at_the_exact_source_commit()
    print("Zeref public Spark feed receipt contract: PASS")
