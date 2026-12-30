"""Live-card chat freshness contract (lane C, 2026-12-26).

The chat card showed Dec 19 step 50864 exchanges under a fresh
fetched_at with brain_step null, while pin fields were current.
status_from_live must fall back to pin_step, and history age must be
computed and labelled stale, never hardcoded.
"""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts" / "zeref"))
import chat_window  # noqa: E402


def test_brain_step_falls_back_to_pin_step():
    status = chat_window.status_from_live({
        "heartbeat": {"recorded_tick": 2376, "label": "SIMULATED"},
        "diary": {"mood": "exploring"},
        "brain": {"live_step": None, "pin_step": 55664},
    })
    assert status["brain_step"] == 55664
    assert status["pin_step"] == 55664


def test_history_freshness_labels_stale_dec19_words():
    fresh = chat_window.history_freshness(
        [{"at": "2026-12-19T05:20:07.820151Z", "step": 50864}],
        "2026-12-26T23:28:20Z")
    assert fresh["newest_exchange_at"].startswith("2026-12-19")
    assert fresh["history_age_days"] > 7.0
    assert fresh["history_stale"] is True


def test_history_freshness_fresh_and_empty():
    fresh = chat_window.history_freshness(
        [{"at": "2026-12-26T20:00:00Z"}], "2026-12-26T23:28:20Z")
    assert fresh["history_stale"] is False
    empty = chat_window.history_freshness([], "2026-12-26T23:28:20Z")
    assert empty["newest_exchange_at"] is None
    assert empty["history_stale"] is False


def test_render_carries_stale_line_and_pin_step():
    chat = {
        "fetched_at": "2026-12-26T23:28:20Z",
        "status": {"tick": 2376, "heartbeat_label": "SIMULATED",
                   "mood": "exploring", "brain_step": 55664, "period": 5.6},
        "exchanges": [{"who": "@NavisWORLD", "said": "hello",
                       "said_hidden": False, "reply": "Because it is a word.",
                       "at": "2026-12-19T05:20:07.820151Z", "step": 50864}],
    }
    svg = chat_window.render(chat)
    assert "history above is from 2026-12-19" in svg
    assert "55664" in svg


if __name__ == "__main__":
    test_brain_step_falls_back_to_pin_step()
    test_history_freshness_labels_stale_dec19_words()
    test_history_freshness_fresh_and_empty()
    test_render_carries_stale_line_and_pin_step()
    print("chat window freshness contract ok")
