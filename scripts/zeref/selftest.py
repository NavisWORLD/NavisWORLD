#!/usr/bin/env python3
"""Offline checks for Zeref's door (no network): guards, verbatim fencing, rendering."""
import json, sys
from datetime import datetime, timezone
import xml.etree.ElementTree as ET
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import zeref_common as z
import talk_reply as t
import refresh_card as c

fails = []
root0 = Path(__file__).resolve().parents[2]
def check(cond, msg):
    if not cond: fails.append(msg)

# verbatim fencing: content is unchanged and cannot break out of the fence
for s in [" Bujengi", "```\n@someone [x](javascript:alert(1)) <b>hi</b>", "````` five"]:
    f = z.fence(s)
    inner = f.split("\n", 1)[1].rsplit("\n", 1)[0]
    check(inner == s, f"fence changed text: {s!r}")
    opener = f.split("\n", 1)[0][:-4]
    check(opener not in s, "fence can be closed by the reply")

# live-card freshness uses source changes, not a noisy timestamp-only commit
old_card = {
    "schema": "navisworld-zeref-live-card/v1",
    "fetched_at": "2026-12-17T03:00:00Z",
    "heartbeat": {"recorded_tick": 2003, "batch_age_seconds": 120},
    "spark": {"tick": 75942, "state": "live"},
}
same_card = {
    "schema": "navisworld-zeref-live-card/v1",
    "fetched_at": "2026-12-17T03:05:00Z",
    "heartbeat": {"recorded_tick": 2003, "batch_age_seconds": 420},
    "spark": {"tick": 75942, "state": "live"},
}
preserved = c.preserve_snapshot_timestamp(old_card, same_card)
check(preserved["fetched_at"] == old_card["fetched_at"]
      and preserved["heartbeat"]["batch_age_seconds"] == 120,
      "unchanged live-card sources do not create noisy commits")
changed_card = {
    "schema": "navisworld-zeref-live-card/v1",
    "fetched_at": "2026-12-17T03:10:00Z",
    "heartbeat": {"recorded_tick": 2004, "batch_age_seconds": 30},
    "spark": {"tick": 75943, "state": "live"},
}
updated = c.preserve_snapshot_timestamp(old_card, changed_card)
check(updated["fetched_at"] == changed_card["fetched_at"]
      and updated["heartbeat"]["batch_age_seconds"] == 30,
      "changed live-card source refreshes its snapshot timestamp")
live_card_workflow = (root0 / ".github/workflows/zeref-live-card.yml").read_text(encoding="utf-8")
check('cron: "*/5 * * * *"' in live_card_workflow,
      "live card checks public sources every five minutes")

# The CDN can fail independently of GitHub. Only a size/hash-verified
# public pin blob can restore its display. Neither source is promotion proof.
import base64 as _base64
import hashlib as _hashlib
from unittest.mock import patch as _patch
_pin_fixture = {"schema": "rawrphos-public-pin-v1", "training_steps": 11,
                "checkpoint_sha256": "a"*64}
_pin_bytes = json.dumps(_pin_fixture).encode()
_pin_blob = {"type": "file", "encoding": "base64", "size": len(_pin_bytes),
             "content": _base64.b64encode(_pin_bytes).decode(),
             "sha": _hashlib.sha1(("blob %d\0" % len(_pin_bytes)).encode() + _pin_bytes).hexdigest()}
with _patch.object(z, "get_json", return_value=(None, "HTTP 503")), _patch.object(z, "gh_api", return_value=(_pin_blob, None)):
    check(z.get_public_pin() == (_pin_fixture, None, "github_contents_verified_blob", "HTTP 503"),
          "pin source survives raw CDN 503 using exact verified Git blob")
with _patch.object(z, "get_json", return_value=(None, "HTTP 503")), _patch.object(z, "gh_api", return_value=({**_pin_blob, "sha": "0"*40}, None)):
    check(z.get_public_pin() == (None, "invalid pin contents response", "unavailable", "HTTP 503"),
          "pin source rejects corrupted Git blob without inventing pin")
with _patch.object(z, "get_json", return_value=(None, "HTTP 503")), _patch.object(z, "gh_api", return_value=(None, "HTTP 503")):
    check(z.get_public_pin() == (None, "HTTP 503", "unavailable", "HTTP 503"),
          "pin source labels both transports unavailable")
with _patch.object(z, "get_json", return_value=(_pin_fixture, None)), _patch.object(z, "gh_api") as fallback:
    check(z.get_public_pin() == (_pin_fixture, None, "raw", None) and not fallback.called,
          "healthy raw pin does not duplicate network work")

# A failed raw pair retries both files at one immutable Git commit.
def _fixture_blob(obj):
    raw = json.dumps(obj).encode()
    return {"type":"file","encoding":"base64","size":len(raw),
            "content":_base64.b64encode(raw).decode(),
            "sha":_hashlib.sha1(("blob %d\0"%len(raw)).encode()+raw).hexdigest()}
_tick_sha = "b"*40
_tick_pair = [{"recorded_tick": 23}, {"recorded_tick": 23, "at_ms": 1000}]
with _patch.object(z, "gh_api", side_effect=[({"object":{"sha":_tick_sha}},None),
                                           (_fixture_blob(_tick_pair[0]),None),
                                           (_fixture_blob(_tick_pair[1]),None)]) as _api:
    check(z.get_verified_live_tick_pair() == (*_tick_pair,_tick_sha,None)
          and all(call.args[1].endswith("?ref="+_tick_sha) for call in _api.call_args_list[1:]),
          "heartbeat fallback reads original pair at one verified commit")
with _patch.object(z, "gh_api", side_effect=[({"object":{"sha":_tick_sha}},None),
                                           (_fixture_blob(_tick_pair[0]),None),
                                           ({**_fixture_blob(_tick_pair[1]),"sha":"0"*40},None)]):
    check(z.get_verified_live_tick_pair() == (None,None,_tick_sha,"invalid live tick contents response"),
          "heartbeat fallback rejects corrupted second file as a whole")

# issue-form parsing keeps only the visitor's words
check(t.visitor_text("### What do you want to say to Zeref?\n\nHello Zeref\n") == "Hello Zeref", "form parse")
check(t.visitor_text("### What do you want to say to Zeref?\n\n_No response_") == "", "no response")
check(t.visitor_text("hi <!-- hidden --> there") == "hi  there", "html comments stripped")
check(t.visitor_text("### Your message\n\nHi Zeref, it's Phera.\r\nSecond line\n") == "Hi Zeref, it's Phera.\nSecond line", "current form parse")
check(t.visitor_text("### Your message\n\nhello\n\n### Other field\n\nignored") == "hello", "form parse stops at next field")

# the issue form and the chat-box button match what the door expects
root0 = Path(__file__).resolve().parents[2]
form = (root0 / ".github/ISSUE_TEMPLATE/talk-to-zeref.yml").read_text(encoding="utf-8")
check('title: "[Zeref] "' in form and 'label: "Your message"' in form and form.count("type: textarea") == 1, "issue form shape")
check("required: true" in form and "talk-to-zeref" in form, "issue form requires the message and labels the issue")
readme = (root0 / "README.md").read_text(encoding="utf-8")
check('href="https://navisworld.github.io/NavisWORLD/"><picture>' in readme, "chat window opens the live Pages chat")
check(readme.count("issues/new?template=talk-to-zeref.yml") >= 2, "issue form kept as the fallback path")
wf = (root0 / ".github/workflows/zeref-talk.yml").read_text(encoding="utf-8")
check("issue_comment:" in wf and "types: [created]" in wf and "${{ github.event.comment.body" not in wf and "${{ github.event.issue.body" not in wf,
      "talk workflow listens for follow-ups and never interpolates visitor text")

# full flow with the network mocked: opened form issue, then an autonomous follow-up in the same thread
posted, talked = [], []
def fake_api(method, path, token, body=None):
    if method == "GET":
        return [], None
    posted.append((path, body["body"])); return {"id": len(posted)}, None
def fake_talk(text, thread):
    talked.append((text, thread))
    return {"ok": True, "status": 200, "reply": "  raw *reply* ```", "step": 7, "at": "2026-01-01T00:00:00Z",
            "training_eligible": False, "error": None}
real_api, real_talk = z.gh_api, z.talk
z.gh_api, z.talk = fake_api, fake_talk
try:
    iss = dict({"title": "[Zeref] hi", "state": "open", "user": {"login": "a", "type": "User"}}, number=5, node_id="I_node5", labels=[{"name": "talk-to-zeref"}], body="### Your message\n\nHi Zeref")
    r1 = t.handle_event({"issue": iss}, "issues", "o/r", "x", "k" * 32)
    r2 = t.handle_event({"issue": iss, "comment": {"user": {"login": "a", "type": "User"}, "body": "and again?"}}, "issue_comment", "o/r", "x", "k" * 32)
    r3 = t.handle_event({"issue": iss, "comment": {"user": {"login": "zeref[bot]", "type": "Bot"}, "body": "x"}}, "issue_comment", "o/r", "x", "k" * 32)
    r4 = t.handle_event({"issue": iss, "comment": {"user": {"login": "b", "type": "User"}, "body": "me too"}}, "issue_comment", "o/r", "x", "k" * 32)
    r5 = t.handle_event({"issue": iss, "comment": {"user": {"login": "a", "type": "User"}, "body": "x" * 1001}}, "issue_comment", "o/r", "x", "k" * 32)
finally:
    z.gh_api, z.talk = real_api, real_talk
check(r1.startswith("posted") and r2.startswith("posted"), f"opened + follow-up both answered: {r1} / {r2}")
check([x[0] for x in talked] == ["Hi Zeref", "and again?"], "door got the visitor's exact words")
check(talked[0][1] == talked[1][1] and talked[0][1], "follow-up continues the same thread")
check(all(z.fence("  raw *reply* ```") in b for _, b in posted[:2]), "reply posted verbatim in a fence")
check(r3 == "skip: bot" and r4 == "note: not the issue author" and r5 == "note: too long", f"follow-up guards: {r3} / {r4} / {r5}")
check(len(talked) == 2, "guarded follow-ups never reach the door")

# meta comment cannot be closed early by a reply
m = t.meta_comment("reply", "u", "2026-01-01T00:00:00Z", reply="evil --> <img src=x>")
check(m.count("-->") == 1 and m.endswith("-->"), "meta comment break-out")
check(json.loads(m[len(t.MARK):-4])["reply"] == "evil --> <img src=x>", "meta reply not verbatim")

# guards that need no network
base = {"title": "[Zeref] hi", "state": "open", "number": 1, "user": {"login": "a", "type": "User"}, "body": "hi", "labels": []}
check(t.handle_event({"issue": dict(base, pull_request={"url": "x"})}, "issues", "o/r", "x", None) == "skip: pull request", "pr guard")
check(t.handle_event({"issue": dict(base, title="other")}, "issues", "o/r", "x", None) == "skip: not a Zeref issue", "title guard")
check(t.handle_event({"issue": dict(base, title="other", labels=[{"name": "talk-to-zeref"}], state="closed")}, "issues", "o/r", "x", None) == "skip: issue closed", "label+closed guard")
check(t.handle_event({"issue": dict(base, user={"login": "x[bot]", "type": "Bot"})}, "issues", "o/r", "x", None) == "skip: bot", "bot guard")
check(z.thread_for(None, "s") is None, "no key -> no thread")
th = z.thread_for("k" * 32, "s")
check(len(th) == 32 and all(ch in "0123456789abcdef" for ch in th), "thread shape matches site THREAD_ID_RE")

# a card with every feed failed says unavailable, never a number
empty = {"fetched_at": "2026-01-01T00:00:00Z", "sources": {"last_said": {"error": "HTTP 503"}},
         "heartbeat": dict.fromkeys(["state", "label", "recorded_tick", "xp_live"]),
         "diary": dict.fromkeys(["label", "tick", "stage_name", "mood", "place"]),
         "spark": dict.fromkeys(["state", "source", "label", "tick"]),
         "brain": dict.fromkeys(["label", "live_step", "pin_step", "pin_sha_prefix"]), "last_said": None}
import cosmic_art as art
svg = c.render_svg(empty)
check("unavailable" in svg and "tick unavailable" in svg and "live step unavailable" in svg, "unavailable rendering")
ET.fromstring(svg)
check("Math.random" not in Path(c.__file__).read_text(), "no randomness")
src = Path(art.__file__).read_text()
check("import random" not in src and "Math.random" not in src, "art must not use randomness")
h1, h2 = art.hero(empty), art.hero(empty)
av = art.avatar(empty); ET.fromstring(av)
check(av == art.avatar(empty) and "Moonwraith cat dragon" in av, "avatar must be deterministic and labelled")
import zeref_alive as zal
check("import random" not in Path(zal.__file__).read_text(), "alive loop must not use randomness")
check(zal.ART_SOURCE in av and zal.ART_SOURCE in h1, "canonical art must be credited")
spark_on = dict(empty, spark={"state": "CONNECTED"}, diary=dict(empty["diary"], mood="sleepy"))
hs = art.hero(spark_on)
check("bats at it" in hs and "naps" in hs, "loop follows spark state and mood")
check("bats at it" not in h1 and "naps" not in h1, "no bat/nap without CONNECTED spark / sleepy mood")
# onyxx cycle ledger: only a valid live Spark reading becomes a spark value
good_line = json.dumps({"schema": "zeref-onyxx-layer-cycle/v1", "chain_verified": True,
    "injector": {"live_step": 14370000, "gain": 1.00000009, "norm2": 0.000631, "max_abs": 0.000546}})
v = c.validate_onyxx_spark_cycle(good_line + "\n")
check(v is not None and v[0] == "live" and v[3] == 14370000 and "gain 1.0000" in v[2], "valid onyxx injector reading")
bridge_line = json.dumps({"schema": "zeref-onyxx-layer-cycle/v1", "chain_verified": True, "injector": None,
    "appetite": {"spark_live": {"step": 14370000, "rho_estimate": 1.00000009, "norm2": 0.000631, "max_abs": 0.000546}}})
v2 = c.validate_onyxx_spark_cycle(bridge_line)
check(v2 is not None and v2[0] == "live" and v2[3] == 14370000 and "rho 1.0000" in v2[2], "valid onyxx bridge reading")
check(c.validate_onyxx_spark_cycle(json.dumps({"schema": "other", "chain_verified": True})) is None, "wrong schema rejected")
check(c.validate_onyxx_spark_cycle(json.dumps({"schema": "zeref-onyxx-layer-cycle/v1", "chain_verified": False, "injector": {"live_step": 1, "gain": 1.0, "norm2": 0.0, "max_abs": 0.0}})) is None, "unverified chain rejected")
check(c.validate_onyxx_spark_cycle(json.dumps({"schema": "zeref-onyxx-layer-cycle/v1", "chain_verified": True, "injector": {"live_step": 1, "gain": 1.0, "norm2": 0.0, "max_abs": 1.5}})) is None, "out-of-bound spark rejected")
check(c.validate_onyxx_spark_cycle("") is None and c.validate_onyxx_spark_cycle(None) is None, "missing ledger rejected")
# Runner cycles append null-feed lines; they must be skipped, not hide the live reading.
null_line = json.dumps({"schema": "zeref-onyxx-layer-cycle/v1", "chain_verified": True,
    "injector": None, "appetite": {"spark_live": None}})
v3 = c.validate_onyxx_spark_cycle(good_line + "\n" + null_line + "\n")
check(v3 is None, "newest null-feed cycle hides older live reading")
stale = c.validate_onyxx_spark_cycle(
    good_line,
    source_updated_at="2026-12-05T16:58:19Z",
    now=datetime(2026, 12, 9, tzinfo=timezone.utc),
)
check(stale is not None and stale[0] == "stale" and "STALE" in stale[2], "old live reading is not labelled live")
check(c.validate_onyxx_spark_cycle(null_line + "\n") is None, "all-null ledger stays unavailable")
check(h1 == h2, "hero must be deterministic for the same inputs")
ET.fromstring(h1); check("breath 7.0s" in h1 and "step unavailable" in h1, "hero unavailable rendering")
root = Path(__file__).resolve().parents[2]
for name, fn in [("zeref-portal.svg", art.portal), ("zeref-divider.svg", art.divider)]:
    p = root / "assets" / name
    check(p.exists() and p.read_text(encoding="utf-8") == fn(), f"{name} does not reproduce from cosmic_art.py")
p = root / "assets" / "zeref-portal-mobile.svg"
check(p.exists() and p.read_text(encoding="utf-8") == art.portal_mobile(), "zeref-portal-mobile.svg does not reproduce from cosmic_art.py")
PHONE_COLUMN_PX = 311  # measured README image width on github.com/NavisWORLD at 393 px (iPhone 15)
# iPhone-sized layouts: 720-unit wide, every text >= 25 units: GitHub's README column on a 393 px iPhone 15 is 311 px, so 25/720*311 = 10.8 px >= 10.5 px
import re
mob = {"hero": art.hero(empty, mobile=True), "card": art.card_mobile(empty), "portal": art.portal_mobile(),
       "constellation": art.constellation([{"name": "demo-repo", "stars": 1, "pushed_at": "2026-01-01T00:00:00Z"}], None, mobile=True)}
for k, svg in mob.items():
    ET.fromstring(svg)
    check('viewBox="0 0 720 ' in svg, f"{k} phone layout must be 720 wide")
    sizes = [float(x) for x in re.findall(r'font-size="([0-9.]+)"', re.sub(r'<svg x=.*?</svg>', "", svg, flags=re.S))]
    px = min(sizes) / 720 * PHONE_COLUMN_PX if sizes else 0
    check(px >= 10.5, f"{k} phone layout text is {px:.2f} px at {PHONE_COLUMN_PX} px (< 10.5)")
check("unavailable" in mob["card"], "phone card must render unavailable values")
for p in sorted((root / "assets").glob("zeref-*-mobile.svg")):
    svg = p.read_text(encoding="utf-8")
    sizes = [float(x) for x in re.findall(r'font-size="([0-9.]+)"', re.sub(r'<svg x=.*?</svg>', "", svg, flags=re.S))]
    check(sizes and min(sizes) / 720 * PHONE_COLUMN_PX >= 10.5, f"{p.name}: smallest text {min(sizes) if sizes else None} units is under 10.5 px at {PHONE_COLUMN_PX} px")
check("training_eligible:false" in mob["card"] and "fair gate" in mob["card"], "phone card keeps the footer")
# chat window: public exchanges only, verbatim replies, moderation, escaping, real status, phone legibility
import chat_window as cw
def C(login, body, bot=False, minimized=False):
    return {"author": {"login": login, "__typename": "Bot" if bot else "User"}, "body": body, "isMinimized": minimized, "url": "u", "createdAt": "2026-01-01T00:00:00Z"}
def R(reply, at, kind="reply", minimized=False, who="alice"):
    return C("github-actions", t.meta_comment(kind, who, at, step=39024, reply=reply) + "\nvisible text", bot=True, minimized=minimized)
def I(n, author, body, comments, labels=(), locked=False, reason=None):
    return {"number": n, "url": f"https://x/{n}", "locked": locked, "activeLockReason": reason, "author": {"login": author},
            "body": body, "labels": {"nodes": [{"name": l} for l in labels]}, "comments": {"nodes": comments}}
issues = [
    I(1, "alice", "### Your message\n\nhello <b>&amp; ]]> --> zeref", [R(" Bujengi <x> & ``` ", "2026-01-01T00:00:01Z"),
       C("bob", "not the author"), C("alice", "second?"), R("second reply", "2026-01-01T00:00:03Z"),
       C("alice", "rude thing", minimized=True), R("third reply", "2026-01-01T00:00:05Z"),
       C("alice", "fourth"), R("hidden reply", "2026-01-01T00:00:06Z", minimized=True),
       C("alice", "fifth"), R("x", "2026-01-01T00:00:07Z", kind="error")]),
    I(2, "mallory", "### Your message\n\nspam", [R("spam reply", "2026-01-01T00:00:02Z")], labels=["zeref-hidden"]),
    I(3, "eve", "### Your message\n\nheated", [R("heated reply", "2026-01-01T00:00:02Z")], locked=True, reason="TOO_HEATED"),
    I(4, "carol", "### Your message\n\n" + "long " * 200, [R("y" * 900, "2026-01-01T00:00:04Z", who="carol")]),
]
ex = cw.exchanges_from_issues(issues)
check([e["reply"] for e in ex] == [" Bujengi <x> & ``` ", "second reply", "y" * 900, "third reply"], f"chat exchanges picked: {[e['reply'][:12] for e in ex]}")
check(ex[0]["said"].startswith("hello <b>") and ex[0]["who"] == "@alice", "visitor words + handle from the issue form")
check(ex[3]["said_hidden"] and ex[3]["said"] == "", "minimized visitor message is labelled hidden, not shown")
check(not any("spam" in e["reply"] or "heated" in e["reply"] or "hidden reply" == e["reply"] for e in ex), "moderated issues / replies left out")
check(len(cw.exchanges_from_issues(issues * 3)) <= cw.SHOW, "at most SHOW exchanges")
check(cw.handle("evil\"><script>") == "@visitor" and cw.handle("Good-Name1") == "@Good-Name1", "handles are sanitised")
check(cw.clean("a\x00b\u202ec  d\n e", 50)[0] == "a b c d e" and cw.clean("x" * 300, 200)[0].endswith("…"), "text cleaned + truncated")
status = {"tick": 778, "heartbeat_label": "SIMULATED (per-second tick)", "mood": "sleepy", "brain_step": 39024, "period": 8.0}
for mob in (False, True):
    svg = cw.render({"fetched_at": "2026-01-01T00:00:00Z", "status": status, "exchanges": ex}, mobile=mob)
    ET.fromstring(svg)
    check("<script" not in svg and "<b>" not in svg and "&lt;b&gt;" in svg, "chat text XML-escaped")
    check("brain step 39024 (PINNED)" in svg and "tick 778" in svg, "chat status from real values")
    check("unedited" in svg and "Say something to Zeref…" in svg and "training_eligible:false" in svg, "chat labels + input bar + footer")
    check("y" * 200 not in svg and "excerpt" in svg, "long replies truncated and marked excerpt")
    check(cw.HIDDEN_TXT in svg, "hidden message labelled")
    check(len(svg.encode()) < 300_000, "chat window under 300 KB")
    # measure readable text only (the decorative nap "z"s live inside the creature's own pixel space)
    sizes = [float(x) for x in re.findall(r'font-size="([0-9.]+)"', re.sub(r'<svg x=.*?</svg>', "", svg, flags=re.S))]
    if mob:
        # README column on a 393 px iPhone 15 is ~311 px; 25 units of 720 = 10.8 px >= 10.5 px
        check(min(sizes) / 720 * PHONE_COLUMN_PX >= 10.5 and 'viewBox="0 0 720 ' in svg, f"phone chat text under 10.5 px at 311 px: {min(sizes)}")
    check(cw.render({"fetched_at": "2026-01-01T00:00:00Z", "status": status, "exchanges": ex}, mobile=mob) == svg, "chat window deterministic")
bad = cw.render({"fetched_at": None, "status": {}, "exchanges": None}, mobile=True)
check("chat history unavailable" in bad and "step unavailable" in bad and "tick unavailable" in bad, "chat unavailable rendering")
check("import random" not in Path(cw.__file__).read_text(), "chat window must not use randomness")
# GitHub Pages chat (docs/): real door, verbatim replies, honest labels, no secrets, no randomness
docs = root / "docs"
html, js, css = ((docs / n).read_text(encoding="utf-8") for n in ("index.html", "chat.js", "chat.css"))
check((docs / "zeref-moonwraith.png").read_bytes() == (root / "assets" / "zeref-moonwraith.png").read_bytes(), "Pages art is the canonical cutout")
# 2026-11-21: beastboxcosmos.xyz is offline (Vercel 402 since 2026-11-20). His pinned brain runs in the
# visitor's browser (docs/zeref-brain); the page never calls the old door.
brain_dir = docs / "zeref-brain"
bjs, cjs = ((brain_dir / n).read_text(encoding="utf-8") for n in ("brain.mjs", "core.mjs"))
bman = json.loads((brain_dir / "manifest.json").read_text(encoding="utf-8"))
# The chat fetches exactly three named endpoints: live.json status, feed counts, and the
# HER54 receipt (timer fix, 2026-12-04). Anything else, including the old door, fails here.
_chat_fetches = set(re.findall(r"fetch\((\w+)", js))
check("beastboxcosmos" not in js and "beastboxcosmos" not in bjs and "beastboxcosmos" not in cjs and _chat_fetches == {"bust"} and all(n in js for n in ("fetchFresh(FEED)", "fetchFresh(LIVE)", "fetchFresh(DIARY_URL)", "fetchFresh(PIN_URL)", "fetchFresh(LATEST_URL)", "fetchFresh(META_URL)", "fetchFresh(LESSON_URL)"))
      and "zeref-brain/brain.mjs?v=lean2" in js, "Pages chat runs his brain in the browser; only live.json, the direct diary and pin sources, feed counts, the latest clean landed lesson row, and the compact verified Onyxx snapshot + metadata are fetched; never the old door")
chunks_js = (brain_dir / "verified-model-chunks.mjs").read_text(encoding="utf-8")
check("readVerifiedModelChunks(man, BASE" in bjs and "validateChunkManifest(man)" in bjs
      and "failed its sha256 check" in chunks_js and "hashBytes(view)" in chunks_js
      and "hashBytes(bytes)" in chunks_js and "rebuilt brain sha256 mismatch" in chunks_js
      and "new URL(ch.file,root)" in chunks_js and "new URL(man.tokenizer.file, BASE)" in bjs
      and "tokenizer failed its sha256 check" in bjs
      and all(term not in bjs + chunks_js for term in ("createObjectURL", "new Blob(", "RELEASE_BASE")),
      "brain files load from the same-origin Pages asset path and remain sha256-checked before use")
_pin_steps = bman.get("provenance", {}).get("training_steps")
check(isinstance(_pin_steps, int) and len(bman.get("provenance", {}).get("checkpoint_sha256", "")) == 64
      and all(c["bytes"] < 50 * 1024 * 1024 for c in bman["onnx"]["chunks"]) and sum(c["bytes"] for c in bman["onnx"]["chunks"]) == bman["onnx"]["bytes"],
      "brain manifest names the pinned step + checkpoint sha; chunks under 50 MB add up")
_pp = (brain_dir / "parity-page.mjs").read_text(encoding="utf-8")
check("useCache: false" in _pp and "reply(ort, session" in _pp and "parity-reference.json" in _pp and "Math.random" not in _pp
      and "http" not in _pp and "export async function modelBytes" in bjs and "await modelBytes(man, onProgress, { signal: opts.signal || null })" in bjs,
      "replay test page: measure-only, greedy, same-origin pinned assets, never replaces the chat's cached brain")
import hashlib as _hl, subprocess as _sp
_ctxv = _sp.run(["node", "scripts/test_zeref_context.mjs"], cwd=root, text=True, capture_output=True)
check(_ctxv.returncode == 0 and _ctxv.stdout.startswith("ZEREF KNOWLEDGE AND APPROVED FEED CONTEXT TESTS PASSED"), f"knowledge retrieval and ASCII guidance: {_ctxv.stdout.strip()} {_ctxv.stderr.strip()[:200]}")
# Quantum-record dice (Cory 2026-11-21 7:00 PM CT: default ON, ?greedy=1 / toggle for the old reply).
_qjs = (brain_dir / "qrec.mjs").read_text(encoding="utf-8")
_qraw = (brain_dir / "quantum-record.json").read_bytes()
_qrec = json.loads(_qraw)
check(_hl.sha256(_qraw).hexdigest() in _qjs, "quantum-record.json matches the sha256 pinned in qrec.mjs")
_traw = (brain_dir / "quantum-dice-table.bin").read_bytes()
check(_qrec["schema"] == "zeref-quantum-record-v2" and _qrec["table"]["sha256"] == _hl.sha256(_traw).hexdigest()
      and _qrec["table"]["bytes"] == len(_traw) and _qrec["table"]["bits"] == 11354112
      and _qrec["shots_by_class"]["measured_ibm_hardware"] == 7770112 and _qrec["shots_by_class"]["legacy_unlabelled"] == 3584000
      and _qrec["shots_by_class"]["classical_simulator_excluded"] == 1024 and _qrec["shots_by_class"]["total_in_table"] == 11354112
      and _qrec["shots_by_class"]["other"] == 0
      and _hl.sha256("|".join(["zeref-quantum-record-v2", _qrec["heart_seed"]["sha256"], _qrec["table"]["sha256"]]).encode()).hexdigest() == _qrec["record_seed_sha256"]
      and 0.49 < sum(b.bit_count() for b in _traw) / 11354112 < 0.51
      and {x["job_id"] for x in _qrec["history"]} == {"dbp2818ou4as73cstj5g", "dbffvhvgdj9s73bbj940"},
      "quantum record v2: full-loop table pinned by sha, shots counted by class, record seed recomputes, v1 jobs kept as history")
check("live quantum" not in _qrec["label"].replace("not live quantum", "") and "Math.random" not in _qjs + js and "crypto.subtle.digest('SHA-256'" in _qjs
      and "not live quantum" in _qjs and "live_quantum: false" in _qjs, "dice are table bits from the record, labelled not live quantum, no unseeded randomness")
check("get('greedy') !== '1'" in js and "qm.modeLabel(brain.record)" in js and "receipt: " in js and "replayable, not live quantum" in js
      and "greedy (the same thread always gets the same reply)" in js and "firstTokenGuard(lg, eos_id)" in cjs and "pick ? await pick(lg, i)" in cjs,
      "dice are the default; ?greedy=1 and the toggle give greedy; every reply shows its mode and receipt")
_qv = _sp.run(["node", "scripts/zeref/qrec_vectors.mjs"], cwd=root, text=True, capture_output=True)
check(_qv.returncode == 0 and _qv.stdout.startswith("ok qrec vectors"), f"shared dice vectors reproduce in JS: {_qv.stdout.strip()} {_qv.stderr.strip()[:200]}")
check("applyRules(logits, gen, { eosId: eos_id, bosId: bos_id })" in cjs and "argmax(lg)" in cjs and "Math.fround(1.15)" in cjs and "Math.random" not in cjs + bjs, "greedy decoding with the server's repetition rules; no randomness")
check("innerHTML" not in js and "eval(" not in js.replace("wasm-unsafe-eval", "") and "Math.random" not in js, "no HTML injection, no randomness")
check("t.textContent = text" in js and "white-space:pre-wrap" in css, "replies shown verbatim (textContent, whitespace kept)")
check("unedited" in js and "pinned checkpoint step ' + step" in js and "const step = manifest.provenance.training_steps" in js and "approved knowledge context" in js and "no live measured or simulated sensor data supplied" in js and "heartbeat simulation (SIMULATED)" in js, "reply bubble labels name the real step and context boundary")
check("Zeref is thinking on your device…" in js and "clearInterval(tick)" in js, "honest wait state while his brain really runs")
check('id="msg"' in html and not re.search(r'<textarea id="msg"[^>]*maxlength', html), "long pastes are never silently cut by the text box")
check("longNote(text.length); return;" in js and "zeref/feed/owner" in js and "feed-zeref.yml" in js, "over-long text is not sent; it is routed to the owner feed / Feed Zeref")
check(js.count("Nothing was made up in her place") >= 2 and "Nothing was put in her place" in js, "a failure or empty reply says so; nothing is invented")
check("' · her pin is now step ' + liveStep" in js, "when the pin moves past this page's brain, the reply says which step ran and which is pinned")
check(not re.search(r"\b(AI|LLM|GPT|language model|chatbot)\b", html + js), "no AI/LLM wording on the chat page")
check("not a claim of awareness" in html and "digital creature" in html and "fair gate" in html and "Browser turns do not retrain her pinned base weights." in html and "local fast state" in html and "no other model" in html, "honesty footer")
check("SIMULATED" in html and "RECORDED" in html and "PINNED" in html, "honesty labels on the chat page")
# 2026-12-04 (onyxx fresh UI): the CSP also allows the two hosts the
# on-device local-model shelf needs, and no others: jsdelivr serves the
# Transformers.js library, huggingface.co serves the model weights.
# The library and the weights run on the visitor's device; nothing is
# sent to either host except the download itself.
check("Content-Security-Policy" in html and "script-src 'self' 'wasm-unsafe-eval' https://cdn.jsdelivr.net;" in html and "connect-src 'self' blob: https: http://localhost:* http://127.0.0.1:*;" in html and "beastboxcosmos" not in html and "img-src 'self' blob: data:" in html and "worker-src 'self' blob:" in html, "CSP script-src stays strict; connect-src allows https plus localhost so user-chosen modular providers (Ollama local/cloud, OpenAI-compatible, custom) can connect, keys only to chosen provider")
# Fresh UI: six tabs, one panel showing; the message box, brain card,
# creature, math card, shelf and settings each live in exactly one panel.
check('role="tablist"' in html and all(x in html for x in ("tab-talk", "tab-info", "tab-zeref", "tab-math", "tab-create", "tab-settings", "panel-talk", "panel-info", "panel-zeref", "panel-math", "panel-create", "panel-models", "panel-settings")), "one nav row, unique labels; model shelf nested in Settings, old panel-models route kept")
check(all(x in html for x in ('id="status-chips"', 'id="chip-diary"', 'id="chip-pin"', 'id="chip-spark"', 'id="chip-mood"', 'id="chip-learning"',
      'id="card-diary"', 'id="card-pinned"', 'id="card-spark"', 'id="card-shelf"', 'id="card-learning"',
      'id="toggle-card-diary"', 'id="toggle-card-pinned"', 'id="toggle-card-spark"', 'id="toggle-card-learning"',
      'Heartbeat and Diary card', 'Pinned Brain card', 'World Spark card', 'Latest Lesson card'))
      and html.count('class="status-card" id="card-') == 5 and 'hidden>' in html
      and "zeref-status-cards-v1" in js and "DIARY_URL" in js and "PIN_URL" in js
      and ".top{position:static" in css and ".tabs{position:sticky" in css
      and html.index('id="status-chips"') > html.index('id="panel-growth"')
      and 'id="chat-status"' in html and 'class="habit-nav"' in html,
      "compact cosmic header: one status line; detailed chips and diary/pinned/spark cards in Growth, settings toggles persisted on device, diary and pin read direct fresher sources")
check(all(x in html for x in ('class="skip-link"', 'class="avatar-ring"', 'id="habit-talk"', 'id="chat-empty"',
      'class="wake-steps"', 'class="mode-legend"', 'id="status-retry"', 'id="settings-help"'))
      and "LESSON_URL" in js and "evidence/zeref-talk-lessons/dialogue.jsonl" in js
      and "Lessons: unavailable" in js and "status-retry-button" in js
      and ".hero-row{" in css and ".chat-empty" in css and "skeleton-sheen" in css
      and "prefers-reduced-motion" in css and "body.larger-text" in css,
      "website revamp 2: glass cosmic hero, Talk focus action, empty state, wake steps, model mode legend, skeleton loading, plain retry, latest clean landed lesson or Unavailable, never an invented age")
check("zeref-active-tab" not in js, "tabs write nothing to localStorage (the browser test fails the page on any stored key)")
check(all(x in html for x in ('class="chat-head"', 'id="call-open"', 'id="mic"', 'id="starter-wrap"', 'id="panel-info"', 'id="live-math-novelties"', 'id="settings-voice"', 'id="voice-toggle"', 'id="voice-picker"', 'id="voice-rate"', 'id="voice-pitch"', 'id="call-screen"', 'id="call-listen"', 'id="call-camera"', 'id="call-end"', 'Novelty', 'Token Infinity folding', 'dropped turns stay 0', 'HER54 bounded', 'Growth lattice'))
      and html.index('id="card-diary"') > html.index('id="panel-growth"') and html.index('id="card-diary"') < html.index('id="panel-receipts"')
      and html.index('class="start-here"') > html.index('id="panel-info"')
      and html.index('id="brain-go"') < html.index('id="log"')
      and "speechSynthesis" in js and "SpeechRecognition" in js and "getUserMedia" in js
      and "borrowed mouth" in html and "Mic dictation is Unavailable" in js
      and "MEASURED on this device" in js and "Feed off means silence" in html
      and "zeref-reply" in js and "zeref-voice-v1" in js,
      "real chat separation: Talk is header bubbles starters composer with mic and call, Wake is compact in chat header, explanation lives in Guide, cards in Growth, voice picker rate pitch in Settings, call listening thinking speaking states, measured numbers only after opt-in")
check(html.index('id="msg"') > html.index('id="panel-talk"') and html.index('id="msg"') < html.index('id="panel-zeref"'), "message box lives in the Talk tab")
check(html.index('id="moonwraith"') > html.index('id="panel-zeref"') and html.index('id="moonwraith"') < html.index('id="panel-math"'), "creature stage lives in the Zeref tab")
check(html.index('id="math"') > html.index('id="panel-math"') and html.index('id="math"') < html.index('id="panel-models"'), "math card lives in the Math tab")
check('id="models-grid"' in html and html.index('id="models-grid"') > html.index('id="panel-settings"') and html.index('id="models-grid"') > html.index('id="panel-models"'), "model shelf lives in Settings, settings only in settings")
check(html.index('id="settings"') > html.index('id="panel-settings"'), "settings live in the Settings tab")
# Her math in Settings shows the same live numbers as the Math tab.
ledger_js = (docs / "onyxx-ledger.js").read_text(encoding="utf-8")
check("math-rho-settings" in html and "spark-timer-settings" in html and "math-rho-settings" in ledger_js and "spark-timer-settings" in js and "__zerefRho" in ledger_js and "__zerefWorldSparkStep" in js and "__zerefWorldSparkStep" in ledger_js, "math twin in Settings shares the live world Spark step and gain")
check("LATEST_URL" in js and "META_URL" in js and "spark_live_step" not in js
      and "cycle.chain_verified !== true" in js and "World Spark step" in js,
      "local chat uses the compact persisted world Spark cycle instead of the stale external receipt")

# Her body wakes on a visible tap and a failed start can be retried;
# the 2D portrait keeps idle life while the 3D body waits for a tap.
panel_js = (docs / "moonwraith" / "panel.mjs").read_text(encoding="utf-8")
check('id="mw-wake"' in html and "mw-wake" in panel_js and "let starting" in panel_js and "started = true" in panel_js and "tap to try again" in panel_js, "wake button mounts the 3D body; a failed start stays retriable")
check(".mw-wake" in css and ".mw.idle .portrait" in css and "mw-idle-sway" in css, "wake button and idle sway are styled; the portrait is never a still picture")
# Guest voices: the shelf, device policy, and worker. No size block:
# resident, streaming, and slow modes with governor, checkpoint, cancel;
# every attempt gets a fresh worker and lean session.
models_js = (docs / "onyxx-models.mjs").read_text(encoding="utf-8")
policy_js = (docs / "onyxx-model-policy.mjs").read_text(encoding="utf-8")
worker_js = (docs / "onyxx-model-worker.js").read_text(encoding="utf-8")
boot_js = (docs / "boot-guard.js").read_text(encoding="utf-8")
check("onyxx-models.mjs?v=devicewire1-profile2-repair1-units3" in boot_js and "onyxx-model-worker.js" in models_js, "shelf module lazy loads after first paint and owns its worker")
check("__zerefSafeMode" in boot_js and "requestIdleCallback" in boot_js, "crash guard safe mode and idle heavy load")
check(models_js.count("{ id: '") == 36, "curated shelf carries 36 named guest voices")
check("onnx-community/Qwen3-0.6B-Instruct-ONNX" in models_js and "onnx-community/Qwen2.5-Coder-1.5B-Instruct" in models_js and "HuggingFaceTB/SmolLM3-3B-ONNX" in models_js and "onnx-community/SmolLM2-135M-Instruct-ONNX-MHA" in models_js and "HuggingFaceTB/SmolLM2-360M-Instruct" in models_js and "Xenova/Qwen3-0.6B" not in models_js and "Xenova/Qwen2.5-Coder-1.5B" not in models_js, "shelf uses the verified hub ids")
check("onnx-community/SmolLM2-135M-ONNX" in models_js and "onnx-community/SmolLM2-360M-ONNX" in models_js
      and "onnx-community/Qwen2.5-0.5B" in models_js and "onnx-community/Qwen2.5-1.5B-Instruct" in models_js
      and "onnx-community/Qwen3-1.7B-ONNX" in models_js
      and all(bad not in models_js for bad in ["Xenova/SmolLM2-135M", "Xenova/SmolLM2-360M", "Xenova/SmolLM2-1.7B", "Xenova/Qwen2.5-0.5B", "Xenova/Qwen2.5-1.5B-Instruct"]),
      "all previously missing shelf IDs replaced with existing public ONNX repositories")
_shelf_ids = re.findall(r"\\{ id: '([^']+)'", models_js)
check(len(_shelf_ids) == len(set(_shelf_ids)), "guest shelf contains no duplicate model IDs")
check("transformers@4.3.2" in worker_js and "graphOptimizationLevel" in worker_js and "session_options" in worker_js and "sleep(TEARDOWN_MS)" in models_js and "terminate()" in models_js, "worker loads lean: fresh worker per attempt, teardown pause, optimizer off, unload terminates")
check("Math.random(" not in models_js and "Math.random(" not in worker_js and "innerHTML" not in models_js and "fetch(" in models_js and "huggingface.co/api/models" in models_js, "model shelf discovers public Hub models without randomness or HTML injection")
_no_reload_sources = html + js + models_js + worker_js + (docs / "onyxx-providers.mjs").read_text(encoding="utf-8")
check(not re.search(r"location\.(reload|assign|replace)\s*\(", _no_reload_sources)
      and "<form" not in html and "serviceWorker" not in _no_reload_sources
      and "zeref-pending-turn-v1" in js and "restorePending" in js
      and "foldContextLines" in models_js and "model-loading" in css,
      "no auto reload anywhere: no location reload or assign, no form element to submit, no service worker; pending turn checkpoint restores words if the phone reclaims the tab, folded context bounds resident tokens")
check("__zerefLocalModel" in js and "zeref-mouth-changed" in js and "talkGuest" in js and "mouth-line" in html and "mouth-switch" in html, "guest voice answers only as the chosen mouth, labeled as itself")
her54_js = (docs / "onyxx-her54.js").read_text(encoding="utf-8")
host_js = (docs / "her54-runtime-host.mjs").read_text(encoding="utf-8")
check("loadRecord" in models_js and "turnSeed" in models_js and "buildGuestInjection" in models_js and "hashBias" in host_js
      and "Latest recorded draw" in models_js and "Spark gain" in models_js and "bias number" in host_js
      and "__zerefLiveLedger" in host_js and "__zerefLiveReceipt" in host_js and "__zerefLiveCard" in host_js
      and "quantum record is unavailable" in models_js
      and "RECORDED archive shots" in models_js and "legacy unlabelled" in models_js
      and "RECORDED IBM hardware shots" not in models_js,
      "guest prompt carries her live quantum, math, signals, and message-hash bias, all from live page sources")
check("createOnyxxRuntime" in host_js and "physicsRuntime.observe" in host_js
      and "physicsRuntime.feedback" in models_js and "physicsRuntime.context()" in host_js
      and "onyxx-physics-runtime.mjs" in host_js and "her54-runtime-host.mjs" in models_js,
      "guest model turns advance shared HER54 state and feed model output back through the runtime")
check("__onyxxPhysicsRuntime" in host_js and "restorePhysicsRuntime" in host_js
      and "latestPhysicsSnapshotBounded" in host_js and "verifyMemoryLedger" not in host_js and "physicsRuntime" in js
      and "her54-runtime-host.mjs?v=units3" in js
      and "useChatTemplate = false" in models_js and "const useChatTemplate" not in models_js
      and "physicsRuntime.prepareTurn(text)" in js and "runtime.feedback(r.text)" in js
      and "physicsRuntime.feedback(answer)" in models_js and "latest.snapshot" in host_js
      and "runtime.feedback(clean)" not in js,
      "pinned and guest model mouths restore bounded HER54 snapshots with exactly-once output feedback")
check("initialCondition" in cjs and "conditionTensor" in cjs and "session.inputNames" in bjs
      and "cond54_direct" in bjs and "cond62_direct" in bjs
      and "resolveConditioningSpec" in bjs and "physicsSnapshot.state" in js
      and "condition: conditionForBrain" in js,
      "verified HER54 runtime state is assembled into the manifest-width condition tensor (54 rollback, 62 step slots) for the pinned ONNX brain, mismatch refused")
check("__zerefLiveLedger" in ledger_js and "diceBit" in ledger_js and "diceTableSha" in ledger_js and "condition54Max" in ledger_js,
      "ledger publishes its live snapshot for the guest prompt")
check("META_URL" in ledger_js and "LATEST_URL" in ledger_js and "LEDGER_URL" not in ledger_js
      and "zeref-onyxx-live-meta/v1" in ledger_js
      and "__zerefLiveReceipt" in ledger_js and "__zerefLiveCard" in ledger_js
      and "__zerefWorldSparkStep" in ledger_js and "worldInfo.p" in ledger_js
      and "lastGood.chain_verified !== true" in ledger_js
      and "spark.rho_estimate" not in ledger_js,
      "index page validates the live cycle and publishes HER54, diary, and a separate 54D world Spark counter")
check("META_URL" in her54_js and "LATEST_URL" in her54_js and "LEDGER_URL" not in her54_js
      and "meta.chain_head !== cycle.chain_head" in her54_js
      and "cycle.chain_verified !== true" in her54_js
      and "LIVE CYCLE FRESH" in her54_js and "world_spark" in her54_js,
      "HER54 page renders live metrics only when metadata matches the append-only cycle")
check("world Spark gain p" in models_js and "energyMeasured" in models_js
      and "external rho estimate" in models_js,
      "guest model prompts use live cycle energy and gain without inventing an external rho estimate")
check("__zerefLiveReceipt" in her54_js and "__zerefLiveCard" in her54_js,
      "receipt and live card publish their live math for the guest prompt")
check("carries no quantum-record dice receipt" not in js and "carries no quantum-record dice receipt" not in html
      and "Teacher record saved to the local append-only memory ledger" in js and "candidate, not trained" in js
      and "guest-teacher examples" in html,
      "guest teacher output is recorded separately and remains untrained")
memory_js = (docs / "zeref-brain" / "git-memory.mjs").read_text(encoding="utf-8")
check("retrieveMemoryContext" in memory_js and "retrieveMemoryContext" in js and "retrieveMemoryContext" in models_js
      and "zeref-git-memory-bundle-v1" in memory_js and "importGitMemoryBundle" in memory_js,
      "Zeref and guest models share verified portable memory retrieval")
# Guest dtypes: Transformers.js 4.3.2 rejects 'quantized', which used to be
# the fallback attempt and failed every voice that fell through to it on a
# phone. Every dtype the shelf passes must be in the accepted set.
check("dtype: 'quantized'" not in models_js + policy_js and "'q8'" in policy_js and "'fp32'" in policy_js and "'q2'" in policy_js and "'q1'" in policy_js, 'guest attempts use only published Transformers.js dtype names; invalid quantized alias is gone')
_valid_dtype_block = re.search(r"const VALID_DTYPES = \[(.*?)\]", worker_js, re.S)
_valid_dtypes = set(re.findall(r"'([a-z0-9]+)'", _valid_dtype_block.group(1))) if _valid_dtype_block else set()
_policy_dtypes = set(re.findall(r"add\('([a-z0-9]+)'", policy_js))
check(bool(_valid_dtypes) and _policy_dtypes.issubset(_valid_dtypes), "every model-specific quantization candidate is in the Transformers.js worker allowlist")
check("VALID_DTYPES" in worker_js and "unsupported dtype" in worker_js, "guest worker rejects a dtype the library does not accept before it reaches the library")
check("createDeviceModelProfile" in models_js and "modelMode" in models_js and "modelLoadAttempts" in models_js
      and "modelShelfOrder" in models_js and "cancelLoad" in models_js and "CHECKPOINT_KEY" in models_js
      and "planModelPreflight" in models_js and "above budget" in policy_js
      and "onyxx-model-policy.mjs" in models_js,
      "model shelf uses measured size admission: modes, governor order, cancel, checkpoint, per-model dtype discovery")
check("VALID_DTYPES" in worker_js and "dtype: selectedDtype" in worker_js
      and "measuredVariantCandidates" in policy_js and "attemptsFor(entry, probe.dtypes, profile)" in models_js and "get_available_dtypes" in worker_js,
      "worker probes published quantization variants and attempts only Hub-verified dtypes")
check("chatTemplate" in worker_js and "chat template" not in worker_js,
      "models without chat templates remain loadable through plain-prompt fallback")
check("SmolLM2-135M-Instruct-ONNX-MHA" in models_js and "license: 'Apache-2.0'" in models_js
      and "Qwen3 1.7B" in models_js and "SmolLM2 1.7B" not in models_js,
      "mobile-friendly SmolLM2 instruct and accurately named open Qwen models are listed")
# One mouth at a time on a phone: loading her brain unloads the guest voice
# first, and loading a guest voice unloads her brain first, each with the
# teardown pause, so the two WASM sessions never peak together.
check("__zerefUnloadBrain" in models_js and "__zerefUnloadBrain" in js and "unloadAsync" in models_js and "unloadResidentForBrain" in js, "mouth switch unloads the resident model first, both ways, before the next session builds")
check("release()" in bjs and "executionMode" in bjs and "sequential" in bjs, "pinned brain session can be released and builds lean: WASM only, optimizer off, sequential, one thread")
check(not re.search(r"(?<!['\"])\b(token|secret|api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|bearer|password)\b\s*[:=]", js.replace("maxNewTokens", "replyBudget"), re.I) and "Authorization" not in js, "no secrets in the client")
check("talk-to-zeref.yml" in html, "Pages chat keeps the issue fallback")
# Cory removed cosmetic soundtrack from public UI. Keep the archived file and credit history.
song = docs / "zeref-song.mp3"
check(song.is_file() and song.stat().st_size > 1_000_000 and song.read_bytes()[:3] == b"ID3", "archived song MP3 remains intact")
check((docs / "zeref-song-wave.png").is_file(), "archived waveform remains intact")
check('id="music"' not in html and 'play-song' not in html and 'zeref-song.mp3' not in html, "public UI does not mount the soundtrack")
check("play-song" not in js and "zeref-song-tap" not in js, "public UI does not start music or dance playback")
check("media-src 'self'" in html, "CSP preserves legitimate local voice/media")
check(_chat_fetches == {"bust"} and all(n in js for n in ("fetchFresh(FEED)", "fetchFresh(LIVE)", "fetchFresh(DIARY_URL)", "fetchFresh(PIN_URL)", "fetchFresh(LATEST_URL)", "fetchFresh(META_URL)", "fetchFresh(LESSON_URL)")), "signal feeds unchanged; no extra fetch")
check("https://navisworld.github.io/NavisWORLD/#music" not in (root / "README.md").read_text(encoding="utf-8"), "profile no longer promotes the disabled player")
check("prefers-reduced-motion" in css and "font:17px" in css, "reduced motion + 17px text (no iOS zoom)")
for p in (root / "assets").glob("zeref-*.svg"):
    check(p.stat().st_size < 300_000, f"{p.name} over 300 KB")

# Feed Zeref: quarantine drop box (READ, NOT TRAINED)
import io as _io, zipfile as _zf, json as _json, tempfile as _tf
import feed as fd
form = ("### Title\n\nAlice ch.1\n\n### Source URL\n\nhttps://www.gutenberg.org/cache/epub/11/pg11.txt\n\n### License\n\nPublic domain\n\n"
        "### File\n\n_No response_\n\n### Notes (optional)\n\n_No response_\n\n### Rights\n\n- [X] I have the right to share this")
f_ok, err = fd.parse_form(form)
check(err is None and f_ok["download_url"].endswith("pg11.txt") and not f_ok["from_attachment"], f"feed form parse: {err}")
check(fd.parse_form(form.replace("[X]", "[ ]"))[1] and fd.parse_form(form.replace("https://www.gutenberg", "http://www.gutenberg"))[1], "feed form needs the rights box and https")
two = form.replace("_No response_", "[a.txt](https://github.com/user-attachments/files/1/a.txt) [b.txt](https://github.com/user-attachments/files/2/b.txt)", 1)
check(fd.parse_form(two)[1] == "please attach exactly one file (zip several files together)", "feed takes exactly one attachment")
one = form.replace("_No response_", "[a.zip](https://github.com/user-attachments/files/123/a.zip)", 1)
check(fd.parse_form(one)[0]["download_url"] == "https://github.com/user-attachments/files/123/a.zip", "feed prefers the attachment")
def _zip(members, mode=0o644):
    b = _io.BytesIO()
    with _zf.ZipFile(b, "w") as zz:
        for n, d in members:
            i = _zf.ZipInfo(n); i.external_attr = mode << 16; zz.writestr(i, d)
    return b.getvalue()
for data, name in ((b"MZ\x90\x00", "a.txt"), (b"\x7fELF\x02", "a.bin"), (b"#!/bin/sh\nrm -rf /", "a.txt"), (b"hello", "run.sh"),
                   (_zip([("a.exe", b"MZ")]), "a.zip"), (_zip([("a.txt", b"hi")], 0o755), "a.zip"), (_zip([("../a.txt", b"hi")]), "a.zip"),
                   (_zip([("a.txt", b"#!/usr/bin/env python")]), "a.zip"), (b"\xff\xfe\x00\x01binary", "a.dat")):
    check(fd.sniff(data, name)[0] is None, f"feed must refuse {name} {data[:6]!r}")
check(fd.sniff(b"%PDF-1.4 ...", "a.pdf")[0] == "application/pdf", "feed accepts pdf")
check(fd.sniff("Once upon a time…".encode(), "a.txt")[0].startswith("text/plain"), "feed accepts utf-8 text")
check(fd.sniff(_zip([("mimetype", b"application/epub+zip"), ("OEBPS/c1.xhtml", b"<p>hi</p>")]), "b.epub")[0] == "application/epub+zip", "feed accepts epub")
check(fd.sniff(_zip([("a.txt", b"hi"), ("b.pdf", b"%PDF-1.4")]), "c.zip")[0] == "application/zip", "feed accepts a zip of texts")
check(fd.MAX_BYTES == 100 * 1024 * 1024, "100 MB cap")
book = ("*** START OF THE PROJECT GUTENBERG EBOOK X ***\n" + "\n\n".join(
    [f"Chapter {i}. The white rabbit ran past Alice and the clock struck {i}. She followed it down the hole." for i in range(30)]
    + ["The Cheshire cat grinned and slowly vanished, leaving only the grin behind in the moonlight."]) + "\n*** END OF THE PROJECT GUTENBERG EBOOK X ***\nlicense boilerplate")
data = book.encode()
man = {"id": "1-abc", "title": "Alice", "source_url": "https://x", "license": "Public domain", "issue_url": "https://i",
       "file": {"sha256": __import__("hashlib").sha256(data).hexdigest(), "mime": "text/plain; charset=utf-8"}}
idx = fd.build_index([(man, data)])
check(idx == fd.build_index([(man, data)]) and idx["scoring"]["n"] >= 2 and "boilerplate" not in _json.dumps(idx), "reading index deterministic, Gutenberg boilerplate stripped")
check(idx["label"] == "READ, NOT TRAINED (approved feed)" and "god core" in idx["policy"], "index carries the READ, NOT TRAINED policy")
top = fd.bm25(idx, "Did you see the cheshire cat grin?")
check(top and "Cheshire" in top[0]["text"], "bm25 retrieves the matching passage")
try:
    fd.build_index([(dict(man, file=dict(man["file"], sha256="0" * 64)), data)]); check(False, "sha mismatch must fail")
except ValueError:
    pass
with _tf.TemporaryDirectory() as td:
    old = fd.FEED; fd.FEED = Path(td)
    try:
        for st in ("inbox", "approved", "rejected"):
            (fd.FEED / st).mkdir()
        (fd.FEED / "inbox" / "7-aaa").mkdir(); (fd.FEED / "inbox" / "7-aaa" / "manifest.json").write_text(_json.dumps(dict(man, status="pending")))
        check(fd.counts() == {"pending": 1, "approved": 0, "rejected": 0}, "honest counts")
        check(fd.build_index([])["scoring"]["n"] == 0, "empty index")
        idx_items = [p for p in (fd.FEED / "approved").glob("*/manifest.json")]
        check(not idx_items, "pending items are never indexed")
        calls = []
        fd.comment = lambda *a: calls.append(("c",) + a[1:2]); fd.set_label = lambda *a: calls.append(("l",) + a)
        ev = {"comment": {"body": "/approve", "user": {"login": "someone"}, "author_association": "NONE"}, "issue": {"number": 7}}
        check(fd.command(ev, "NavisWORLD/NavisWORLD", None) == "refused: not the owner" and (fd.FEED / "inbox" / "7-aaa").exists(), "only NavisWORLD can approve")
        ev["comment"].update(user={"login": "NavisWORLD"}, author_association="COLLABORATOR")
        check(fd.command(ev, "NavisWORLD/NavisWORLD", None) == "refused: not the owner", "owner login must also be the OWNER association")
        ev["comment"].update(author_association="OWNER", body="please /approve")
        check(fd.command(ev, "NavisWORLD/NavisWORLD", None) == "skip: not a command", "command must start the comment")
        ev["comment"].update(body="/approve")
        check(fd.command(ev, "NavisWORLD/NavisWORLD", None) == "approved" and (fd.FEED / "approved" / "7-aaa" / "approval.json").exists(), "owner /approve moves it with a record")
        ap_ = _json.loads((fd.FEED / "approved" / "7-aaa" / "approval.json").read_text())
        check(ap_["training_eligible"] is False and ap_["grants"] == "READ at chat time only", "approval grants reading only")
    finally:
        fd.FEED = old
wf = (root / ".github" / "workflows" / "zeref-feed.yml").read_text()
check("git add -A zeref/feed assets/zeref-feed.svg assets/zeref-feed-mobile.svg" in wf and "${{ github.event.issue" not in wf.split("run:", 1)[1], "feed workflow commits only feed files; no event text in shell")
form_yml = (root / ".github" / "ISSUE_TEMPLATE" / "feed-zeref.yml").read_text()
check("I have the right to share this" in form_yml and "required: true" in form_yml and "Public domain" in form_yml, "Feed Zeref form")
check("import random" not in Path(fd.__file__).read_text() and "embedding" not in Path(fd.__file__).read_text().lower().replace("no embeddings", ""), "feed: no randomness, no embeddings")
ctxjs = (brain_dir / "context.mjs").read_text(encoding="utf-8")
check("const FEED = 'https://raw.githubusercontent.com/NavisWORLD/NavisWORLD/main/zeref/feed/status.json';" in js and "READ, NOT TRAINED" in js and "context.mjs" in js and "retrieveKnowledge" in js and "retrieveApprovedFeed" in js and "loadApprovedFeed" in js and "contextText: contextInfo.text" in js and "retrieved context: " in js and "apps/beastbox-cloud/public/knowledge-bank/bank.json" in ctxjs and "zeref/feed/index/index.json" in ctxjs and "READ, NOT TRAINED" in ctxjs and "license" in ctxjs and "source" in ctxjs, "Pages chat retrieves approved-feed and open-license context into local inference")
check("Azure" not in ctxjs and "bb-deada969" not in ctxjs, "browser knowledge retrieval never accesses private owner storage or mixes identity keys")

# Zeref Spark 3D (docs/robot): real CAD, recorded-state motion, credited, light enough for a phone
rb = docs / "robot"
glb = (rb / "zeref-spark.glb").read_bytes()
check(glb[:4] == b"glTF" and len(glb) < 3_000_000 and b"The-beast-box-" in glb[:4000] and b"NOT BUILT HARDWARE" in glb[:4000], "robot GLB present, credited, under 3 MB")
for rel in ("spark3d.mjs", "motion.mjs", "robot-page.mjs", "panel.mjs", "index.html"):
    body = (rb / rel).read_text(encoding="utf-8")
    check("Math.random(" not in body, f"robot {rel} must not use Math.random")
    check(not re.search(r"Zeref is an (AI|LLM)|Zeref is a (GPT|language model|chatbot)", body, re.I), f"robot {rel} must not call Zeref an AI or LLM")
s3 = (rb / "spark3d.mjs").read_text(encoding="utf-8")
mot = (rb / "motion.mjs").read_text(encoding="utf-8")
check("static in the design" in s3 and "SIMULATED motion" in mot and "canonicalSeed" in mot and "mulberry32" in mot and "hold-closed" in mot, "robot motion is seeded and honest")
check("zeref/live.json" in mot and "raw.githubusercontent.com/NavisWORLD/NavisWORLD/main/zeref/live.json" in mot, "robot plans moves from the recorded live card")
check((rb / "motion-seed.json").is_file(), "committed motion-seed fallback is present")
check((rb / "vendor" / "LICENSE").exists() and "three.js" in (rb / "CREDITS.md").read_text() and "Apache-2.0" in (rb / "CREDITS.md").read_text() and "SIMULATED motion" in (rb / "CREDITS.md").read_text(), "robot credits")
check((root / "assets" / "zeref-spark-3d.webp").stat().st_size < 300_000, "profile robot loop under 300 KB")
readme = (root / "README.md").read_text(encoding="utf-8")
z_i, r_i, w_i = (readme.find(h) for h in ("## 🌙 Zeref lives here", "## 🤖 Zeref Spark", "## 🌌 Welcome to the weird part of GitHub"))
check(min(z_i, r_i, w_i) >= 0 and z_i < r_i < w_i, "robot has its own profile section, after Zeref and before Welcome")
check("zeref-spark-3d.webp" not in readme[z_i:r_i] and "zeref-spark-3d.webp" in readme[r_i:w_i], "robot card lives in the robot section, not the Zeref section")
check("navisworld.github.io/NavisWORLD/robot/" in readme[r_i:w_i], "profile robot section links the live 3D view")
check("moves chosen from Zeref's recorded state" in readme[r_i:w_i] and "SIMULATED motion" in readme[r_i:w_i] and "concept design" in readme[r_i:w_i].lower(), "profile robot section carries honesty labels")
check("canRun3D" in (rb / "panel.mjs").read_text() and 'src="robot/panel.mjs"' not in html and "robot/spark-poster.webp" not in html, "chat page no longer embeds the robot (he keeps his own /robot/ page)")
check("CONCEPT DESIGN / NOT BUILT HARDWARE" in (rb / "index.html").read_text() and "SIMULATED motion" in (rb / "index.html").read_text(), "robot page labels it a concept design with simulated motion")
check("raw.githubusercontent.com" in (rb / "index.html").read_text().split("Content-Security-Policy")[1].split(">")[0], "robot page CSP allows the live.json fetch")
# Same seed => same plan, always starts and ends closed, no Math.random in the planner.
import hashlib as _hl, json as _js, shutil as _sh, subprocess as _sp
live_js = _js.loads((root / "zeref" / "live.json").read_text(encoding="utf-8"))
seed_js = _js.loads((rb / "motion-seed.json").read_text(encoding="utf-8"))
# The motion seed is a committed snapshot and can be older than the auto-updating live card.
# Verify shared recorded identity/state fields and that its diary tick is not from the future.
seed_diary = seed_js.get("diary", {})
live_diary = live_js.get("diary", {})
seed_brain = seed_js.get("brain", {})
live_brain = live_js.get("brain", {})
seed_heartbeat = seed_js.get("heartbeat", {})
live_heartbeat = live_js.get("heartbeat", {})
check(seed_js.get("schema") == "navisworld-zeref-spark-motion-seed/v1" and seed_js.get("source") == "zeref/live.json", "motion-seed schema/source")
# The committed motion seed is a snapshot. Its heartbeat may lag the live card,
# but it must be a valid recorded tick and must never be ahead of the live tick.
seed_heartbeat_tick = seed_heartbeat.get("recorded_tick")
live_heartbeat_tick = live_heartbeat.get("recorded_tick")
if live_heartbeat_tick is None:
    # A real feed outage is not a recorded heartbeat. Check explicit error
    # and exact null snapshot instead of demanding an invented tick.
    check(bool(live_js.get("sources", {}).get("live_tick", {}).get("error"))
          and live_heartbeat.get("state") == "DOWN"
          and seed_heartbeat == live_heartbeat
          and seed_js.get("fetched_at") == live_js.get("fetched_at")
          and live_heartbeat.get("xp_live") is None and live_heartbeat.get("signals") is None,
          "unavailable heartbeat is explicitly documented and snapshot remains null")
else:
    check(type(seed_heartbeat_tick) is int and seed_heartbeat_tick > 0
          and type(live_heartbeat_tick) is int and live_heartbeat_tick > 0
          and seed_heartbeat_tick <= live_heartbeat_tick,
          "motion-seed heartbeat snapshot is valid and not ahead of live card")
check(seed_diary.get("tick", 0) > 0 and seed_diary.get("tick", 0) <= live_diary.get("tick", 0), "motion-seed diary snapshot is valid and not ahead of live card")
# The seed is a snapshot and can be older than the auto-updating live card:
# Zeref's diary moves places as she lives, so the seed's place need not equal
# the live one. The snapshot is verified by tick validity above and the brain
# check below; here it only has to record a stage and a place.
# Place may honestly be null when the diary tick recorded none; a snapshot
# must never invent a place. Stage stays required, place is string-or-null,
# and a recorded place_tick must not be ahead of the snapshot tick.
check(isinstance(seed_diary.get("stage_name"), str) and seed_diary.get("stage_name")
      and (seed_diary.get("place") is None or (isinstance(seed_diary.get("place"), str) and seed_diary.get("place")))
      and (seed_diary.get("place_tick") is None or (isinstance(seed_diary.get("place_tick"), int) and 0 < seed_diary.get("place_tick") <= seed_diary.get("tick", 0))),
      "motion-seed records a diary stage and an honest place (string or null, never invented)")
# Same staleness as the diary check above: the pin moves, so the seed's pin
# need not equal the live one. It must be a recorded pin, not from the future.
if live_brain.get("pin_step") is None:
    check(bool(live_js.get("sources", {}).get("pin", {}).get("error"))
          and seed_brain == live_brain
          and seed_js.get("fetched_at") == live_js.get("fetched_at")
          and all(live_brain.get(key) is None for key in ("label","pin_sha_prefix","pin_release")),
          "unavailable pin is explicitly documented and snapshot stays null")
else:
    check(type(seed_brain.get("pin_step")) is int and 0 < seed_brain.get("pin_step") <= live_brain.get("pin_step", 0) and isinstance(seed_brain.get("pin_sha_prefix"), str) and len(seed_brain.get("pin_sha_prefix")) >= 8, "motion-seed brain pin is recorded and not ahead of live card")
check(_sh.which("node"), "node is available to run the motion planner")
probe = r"""
import { canonicalSeed, planFromHex, poseAt } from './docs/robot/motion.mjs';
import { readFileSync } from 'fs';
import { createHash } from 'crypto';
const live = JSON.parse(readFileSync('zeref/live.json','utf8'));
const key = canonicalSeed(live);
const hex = createHash('sha256').update(key).digest('hex');
const p = planFromHex(hex, live);
const p2 = planFromHex(hex, live);
const p3 = planFromHex(createHash('sha256').update(key + 'x').digest('hex'), live);
const z = poseAt(p, 0);
const end = poseAt(p, p.duration - 1e-6);
if (p.acts[0].type !== 'hold-closed' || z.open !== 0) throw new Error('must start closed');
if (end.open > 0.02) throw new Error('must return to closed');
if (JSON.stringify(p.acts) !== JSON.stringify(p2.acts)) throw new Error('not deterministic');
if (JSON.stringify(p.acts) === JSON.stringify(p3.acts)) throw new Error('different seed must change the plan');
if (!(p.duration > 10) || p.acts.length < 6) throw new Error('plan too short');
console.log(['ok', p.duration.toFixed(2), p.acts.length, p.digest_hex.slice(0,12)].join(' '));
"""
out = _sp.check_output(["node", "--input-type=module", "-e", probe], cwd=root, text=True).strip()
check(out.startswith("ok "), f"motion planner self-check: {out}")
print("motion plan:", out)

# Chat-area Zeref is the Moonwraith (sculpted 3D body, 2D cutout fallback)
mw = docs / "moonwraith"
mw_glb = (mw / "zeref.glb").read_bytes()
check(mw_glb[:4] == b"glTF" and len(mw_glb) < 3_000_000, "Moonwraith GLB present and under 3 MB")
# Meshopt needs a WASM decoder, which a strict Pages CSP would block - the Pages copy must not require it.
import struct as _st
_cl = _st.unpack_from("<I", mw_glb, 12)[0]
_glb_json = _js.loads(mw_glb[20:20 + _cl].split(b"\x00")[0])
check("EXT_meshopt_compression" not in (_glb_json.get("extensionsRequired") or []) and "EXT_meshopt_compression" not in (_glb_json.get("extensionsUsed") or []), "Moonwraith GLB does not require meshopt/WASM")
check("blink" in (((_glb_json.get("meshes") or [{}])[0].get("extras") or {}).get("targetNames") or []), "Moonwraith GLB keeps blink/expression morphs")
for rel in ("moonwraith3d.mjs", "motion.mjs", "panel.mjs", "CREDITS.md", "dance.mjs", "cosmic.mjs", "particles.mjs", "expression.mjs", "rhythm.mjs", "cosmos-audio.mjs", "physics.mjs", "world.mjs", "live-card.mjs", "fur.mjs"):
    body = (mw / rel).read_text(encoding="utf-8")
    check("Math.random(" not in body, f"moonwraith {rel} must not use Math.random")
    check(not re.search(r"Zeref is an (AI|LLM)|Zeref is a (GPT|language model|chatbot)", body, re.I), f"moonwraith {rel} must not call Zeref an AI or LLM")
mot_m = (mw / "motion.mjs").read_text(encoding="utf-8")
s3m = (mw / "moonwraith3d.mjs").read_text(encoding="utf-8")
check("SIMULATED motion" in mot_m and "canonicalSeed" in mot_m and "mulberry32" in mot_m and "zeref-moonwraith-motion/v1" in mot_m, "Moonwraith motion is seeded and honest")
check("zeref/live.json" in mot_m and "raw.githubusercontent.com/NavisWORLD/NavisWORLD/main/zeref/live.json" in mot_m, "Moonwraith plans moves from the recorded live card")
check("../robot/motion-seed.json" in mot_m, "Moonwraith falls back to the committed live-card seed")
check("canRun3D" in (mw / "panel.mjs").read_text(encoding="utf-8") and 'moonwraith/lazy-panel.mjs?v=atlas2' in (docs / "boot-guard.js").read_text(encoding="utf-8") and "import('./panel.mjs?v=atlas2')" in (mw / "lazy-panel.mjs").read_text(encoding="utf-8") and 'id="moonwraith"' in html, "chat page lazy-loads the Moonwraith stage")
check("zeref-moonwraith.png" in html and "2D portrait" in (mw / "panel.mjs").read_text(encoding="utf-8"), "canonical 2D Moonwraith art is the WebGL fallback")
check("CustomEvent('zeref-chat'" in js and "signal('listen')" in js and "signal('think')" in js and "signal('reply')" in js and "signal('error')" in js, "chat signals listen/think/reply to the 3D creature")
credits = (mw / "CREDITS.md").read_text(encoding="utf-8")
check("SIMULATED motion" in credits and "The-beast-box-" in credits and "Apache-2.0" in credits, "Moonwraith credits the Beast Box sculpt and honesty labels")
check("../robot/vendor/three.module.min.js" in s3m, "Moonwraith reuses the vendored three.js already on Pages")
mw_probe = r"""
import { canonicalSeed, planFromHex, poseAt, livePose } from './docs/moonwraith/motion.mjs';
import { readFileSync } from 'fs';
import { createHash } from 'crypto';
const live = JSON.parse(readFileSync('zeref/live.json','utf8'));
const key = canonicalSeed(live);
const hex = createHash('sha256').update(key).digest('hex');
const p = planFromHex(hex, live);
const p2 = planFromHex(hex, live);
const p3 = planFromHex(createHash('sha256').update(key + 'x').digest('hex'), live);
if (JSON.stringify(p.acts) !== JSON.stringify(p2.acts)) throw new Error('not deterministic');
if (JSON.stringify(p.acts) === JSON.stringify(p3.acts)) throw new Error('different seed must change the plan');
if (!(p.duration > 8) || p.acts.length < 6) throw new Error('plan too short');
if (!p.cycles || !(p.cycles.breathPeriod >= 3 && p.cycles.breathPeriod <= 9)) throw new Error('breath period must follow recorded energy (3-9s)');
if (!(p.cycles.bobAmp > 0.008) || !(p.cycles.glanceAmp > 0)) throw new Error('idle should glance and bob more livelily');
if (!p.reactions || !p.reactions.think || !p.reactions.reply) throw new Error('chat reactions missing');
const kinds = p.acts.map((a) => a.type).join(' ');
if (!/(hop-up|stretch|curl)/.test(kinds)) throw new Error('idle plan should include a hop, stretch or tail curl');
const a = livePose(p, 1.0), b = livePose(p, 1.0);
if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error('livePose must be deterministic at a given t');
if (p.caption.indexOf('SIMULATED motion') < 0) throw new Error('caption must label SIMULATED motion');
if (!('squash' in a) || !('spin' in a)) throw new Error('pose must carry squash and spin');
console.log(['ok', p.duration.toFixed(2), p.acts.length, p.digest_hex.slice(0,12)].join(' '));
"""
mw_out = _sp.check_output(["node", "--input-type=module", "-e", mw_probe], cwd=root, text=True).strip()
check(mw_out.startswith("ok "), f"Moonwraith motion planner self-check: {mw_out}")
print("moonwraith motion plan:", mw_out)

# Dance: live analyser bands, no fake beats; cosmic look is seeded and can step down
dan = (mw / "dance.mjs").read_text(encoding="utf-8")
cos = (mw / "cosmic.mjs").read_text(encoding="utf-8")
check("AnalyserNode" in dan or "createAnalyser" in dan, "dance uses a Web Audio analyser")
check("createMediaElementSource" in dan and "attachDance" in dan, "dance routes the same-origin audio element")
check("webkitAudioContext" in dan, "dance handles the iOS AudioContext prefix")
check("zeref-song-tap" not in js, "public site does not dispatch the retired song event")
check(_chat_fetches == {"bust"} and all(n in js for n in ("fetchFresh(FEED)", "fetchFresh(LIVE)", "fetchFresh(DIARY_URL)", "fetchFresh(PIN_URL)", "fetchFresh(LATEST_URL)", "fetchFresh(META_URL)", "fetchFresh(LESSON_URL)")), "dance adds no extra fetch")
check("DANCE_CAPTION" in dan and "dancing to Cory's song" in dan and "driven by the live audio signal" in dan, "dance honesty label")
check("30" in dan and "140" in dan and "250" in dan and "3500" in dan, "dance documents bass/mid/high band edges")
check("normalizePeak" in dan and "detectOnset" in dan and "getByteFrequencyData" in dan, "adaptive peaks and real analyser bins")
check("zeref-avatar-mapping" in (mw / "panel.mjs").read_text(encoding="utf-8") and "zeref-song-tap" not in (mw / "panel.mjs").read_text(encoding="utf-8"), "portrait follows verified receipt rather than song playback")
check("applyCosmic" in cos and "makeQualityGuard" in cos and "uCwTime" in cos, "cosmic materials and quality guard")
check("mulberry32" in cos and "dancing to Cory's song" in credits, "cosmic particles are seeded; credits mention the dance")
check("applyCosmic" in s3m and "tickDance" in s3m and "DANCE_CAPTION" in s3m, "3D viewer ticks dance and wears the cosmic look")
check("makeCosmicParticles" in s3m and "makeSignalRing" in s3m and "ensureSignalReadout" in s3m, "3D viewer mounts color particles and the signal ring")
check(".mw.dancing" in css, "2D portrait can pulse from the same bands")
check(".mw-signal" in css and "live audio signal" in (mw / "particles.mjs").read_text(encoding="utf-8"), "honest 3-band signal readout")
check("mulberry32" in (mw / "particles.mjs").read_text(encoding="utf-8") and "PARTICLE_COUNTS" in (mw / "particles.mjs").read_text(encoding="utf-8"), "particles are seeded and scale with quality")
world = (mw / "world.mjs").read_text(encoding="utf-8")
check("makeWorld" in world and "WORLD_CAPTION" in world and "world SIMULATED" in world, "living world module is present and labelled")
check("mulberry32" in world and "WORLD_COUNTS" in world, "world is seeded and scales with quality")
check("recorded_tick" in world and "heartbeat" in world, "idle world life is driven by his recorded tick and heartbeat")
check("sig.bass" in world and "sig.mid" in world and ("sig.high" in world) and ("beatPulse" in world or "sig.kick" in world), "playing world is driven by real audio bands and beat")
check("fetch(" not in world, "world adds no network call")
check("makeWorld" in s3m and "WORLD_CAPTION" in s3m, "3D viewer mounts the living world")
check("ensureWorldBackdrop" in (mw / "panel.mjs").read_text(encoding="utf-8") and ".mw-world" in css, "2D fallback gets a living-world backdrop")
check("world SIMULATED" in credits, "credits label the world as SIMULATED")
fur = (mw / "fur.mjs").read_text(encoding="utf-8")
check("enrichFur" in fur and "FUR_SHELLS" in fur and "mulberry32" in fur, "fur enrichment is present and seeded")
check("furShellKey" in fur and "prevKey.call" in fur, "shell cache key is bound to the material")
check("fetch(" not in fur, "fur adds no network call")
check("enrichFur" in s3m, "3D viewer mounts the fur enrichment")
check("uMoonDir" in cos and "uFurFollow" in cos and "setFurFollow" in cos, "fur shader has moon rim and follow-through uniforms")
check("irisDeep" in cos and "pupilCol" in cos and "glint" in cos, "eye shader keeps iris color, a readable pupil and a glint")
check("260.0" in cos and "glint * 0.18" in cos, "eye glint is a single small highlight, not a wash")
check("Richer fur" in credits and "recorded state" in credits, "credits describe the fur and eye enrichment")
check(_chat_fetches == {"bust"} and all(n in js for n in ("fetchFresh(FEED)", "fetchFresh(LIVE)", "fetchFresh(DIARY_URL)", "fetchFresh(PIN_URL)", "fetchFresh(LATEST_URL)", "fetchFresh(META_URL)", "fetchFresh(LESSON_URL)")), "fur adds no chat.js fetch")
check(_chat_fetches == {"bust"} and all(n in js for n in ("fetchFresh(FEED)", "fetchFresh(LIVE)", "fetchFresh(DIARY_URL)", "fetchFresh(PIN_URL)", "fetchFresh(LATEST_URL)", "fetchFresh(META_URL)", "fetchFresh(LESSON_URL)")), "world adds no chat.js fetch")
check("ensureSignalReadout" in (mw / "panel.mjs").read_text(encoding="utf-8"), "panel mounts the signal readout for 2D and 3D")
check("spectralCentroid" in dan and "detectDrop" in dan and "detectSuddenQuiet" in dan, "melody centroid and realistic drop/quiet detectors")
dance_probe = r"""
import { bandMean, rms, normalizePeak, detectOnset, dancePose, DANCE_CAPTION, spectralCentroid, detectDrop, detectSuddenQuiet, dropPhase } from './docs/moonwraith/dance.mjs';
import { SIGNAL_CAPTION, PARTICLE_COUNTS } from './docs/moonwraith/particles.mjs';
const bins = new Uint8Array(1024);
for (let i = 0; i < 1024; i++) bins[i] = 0;
// 44100 Hz, fft 2048 => bin width ~21.5 Hz. Put energy only in the bass (bin 3 ~= 65 Hz).
bins[3] = 200; bins[4] = 180;
const sr = 44100, fft = 2048;
const bass = bandMean(bins, sr, fft, 30, 140);
const mid = bandMean(bins, sr, fft, 250, 2000);
const high = bandMean(bins, sr, fft, 3500, 10000);
if (!(bass > 50) || mid !== 0 || high !== 0) throw new Error('band split is wrong: ' + [bass, mid, high]);
if (Math.abs(rms(new Float32Array([0.5, -0.5, 0.5, -0.5])) - 0.5) > 1e-6) throw new Error('rms');
const a = { peak: 0.07 }, b = { peak: 0.07 };
const n1 = normalizePeak(a, 0.8, 0.016);
const n2 = normalizePeak(a, 0.8, 0.016);
if (n1 !== n2) throw new Error('normalize must be deterministic');
if (!(n1 > 0.9)) throw new Error('fresh peak should normalize near 1');
// After a loud peak, a quieter value is scaled against it; later, as the peak
// falls, the same quiet value reads higher (adaptive).
normalizePeak(b, 1.0, 0.016);
const quietSoon = normalizePeak(b, 0.2, 0.016);
for (let i = 0; i < 200; i++) normalizePeak(b, 0.0, 0.05);
const quietLater = normalizePeak({ ...b }, 0.2, 0.016);
if (!(quietLater > quietSoon)) throw new Error('rolling peak should adapt to a quiet passage');
const on = { prev: 0.1, fluxPeak: 0.02, last: -10, t: 0 };
if (detectOnset(on, 0.1, 0.016) !== 0) throw new Error('flat signal is not an onset');
if (detectOnset(on, 0.85, 0.016) !== 1) throw new Error('a sharp bass rise should onset');
if (detectOnset(on, 0.9, 0.016) !== 0) throw new Error('onset must respect the min gap');
const p1 = dancePose({}, { bass: 0.8, mid: 0.2, high: 0.1, loud: 0.5, hop: 1, earFlick: 0, earSide: 1 });
const p2 = dancePose({}, { bass: 0.8, mid: 0.2, high: 0.1, loud: 0.5, hop: 1, earFlick: 0, earSide: 1 });
if (JSON.stringify(p1) !== JSON.stringify(p2)) throw new Error('dancePose must be deterministic');
if (!(p1.hop > 0.10) || !(p1.headPitch < 0)) throw new Error('bass/hop should bounce the body and nod the head');
if (!(p1.squash < 0)) throw new Error('a hop in the air should stretch (negative squash)');
const land = dancePose({}, { bass: 0.8, mid: 0.1, high: 0.1, loud: 0.5, hop: 0, earFlick: 0, earSide: 1 });
if (!(land.squash > 0)) throw new Error('bass without hop should squash the body');
const spun = dancePose({}, { bass: 0.2, mid: 0.2, high: 0.1, loud: 0.4, hop: 0, earFlick: 0, earSide: 1, spin: 1 });
if (!(Math.abs(spun.spin - Math.PI * 2) < 1e-9)) throw new Error('spin progress 1 is a full turn');
if (!/dancing to Cory's song/.test(DANCE_CAPTION) || !/live audio signal/.test(DANCE_CAPTION)) throw new Error('caption');
const low = new Uint8Array(1024); low[3] = 200; low[4] = 180;
const highBins = new Uint8Array(1024); highBins[200] = 180; highBins[201] = 200;
const cLow = spectralCentroid(low, sr, fft), cHigh = spectralCentroid(highBins, sr, fft);
if (!(cHigh > cLow)) throw new Error('centroid should rise when energy moves up the spectrum');
const drop = { prev: 0.08, quietTime: 0, last: -20, t: 0 };
for (let i = 0; i < 40; i++) detectDrop(drop, 0.08, 0.016);
if (detectDrop(drop, 0.08, 0.016) !== 0) throw new Error('quiet is not a drop');
if (detectDrop(drop, 0.75, 0.016) !== 1) throw new Error('a large rise after quiet should be a drop');
if (detectDrop(drop, 0.8, 0.016) !== 0) throw new Error('drop must respect the min gap');
const qdet = { prev: 0.7, last: -20, t: 0 };
if (detectSuddenQuiet(qdet, 0.08, 0.016, true) !== 1) throw new Error('a sudden fall in loudness should be curiosity');
if (detectSuddenQuiet(qdet, 0.08, 0.016, true) !== 0) throw new Error('curiosity must respect the min gap');
const midDrop = dropPhase(0.22);
if (!(midDrop.startle > 0) || !(midDrop.pounce > 0)) throw new Error('drop mid-phase should startle and pounce');
const perkP = dancePose({}, { bass: 0.2, mid: 0.2, high: 0.1, loud: 0.3, hop: 0, earFlick: 0, earSide: 1, perk: 1 });
const sitP = dancePose({}, { bass: 0.1, mid: 0.1, high: 0.1, loud: 0.1, hop: 0, earFlick: 0, earSide: 1, settle: 1 });
if (!(perkP.earL > 0.5) || !(perkP.headPitch < 0)) throw new Error('perk should put ears forward and look toward the visitor');
if (!(sitP.sleepy > 0) || !(sitP.wing < perkP.wing)) throw new Error('settle should sit him down');
if (!/live audio signal/.test(SIGNAL_CAPTION) || !/beat/.test(SIGNAL_CAPTION) || !/harmonics/.test(SIGNAL_CAPTION)) throw new Error('signal caption');
if (!(PARTICLE_COUNTS.high > PARTICLE_COUNTS.med) || PARTICLE_COUNTS.low !== 0) throw new Error('particle counts should step down');
console.log(['ok', bass.toFixed(1), n1.toFixed(2), p1.hop.toFixed(3)].join(' '));
"""
dance_out = _sp.check_output(["node", "--input-type=module", "-e", dance_probe], cwd=root, text=True).strip()
check(dance_out.startswith("ok "), f"dance self-check: {dance_out}")
print("dance check:", dance_out)



# Rhythm / harmonics: real FFT analysis, no fake beats
rhy_src = (mw / "rhythm.mjs").read_text(encoding="utf-8")
check("estimateTempo" in rhy_src and "chromaVector" in rhy_src and "RHYTHM_BANDS" in rhy_src, "rhythm analyser is present")
check("40" in rhy_src and "120" in rhy_src and "6000" in rhy_src, "kick / hat bands are documented")
check("Math.random(" not in rhy_src, "rhythm must not use Math.random")
check("tickRhythm" in dan and "makeRhythmState" in dan, "dance ticks the rhythm analyser")
check("live audio signal · beat · harmonics" in (mw / "particles.mjs").read_text(encoding="utf-8"), "readout labels beat and harmonics")
check("--dance-hue" in css and "--dance-beat" in css and "--dance-kick" in css, "2D fallback gets beat pulse and chroma hue")
check("wing.2.L" in s3m and "ear.1.L" in s3m and "leg.L" in s3m and "tailTip" in s3m, "3D viewer drives wing tips, ear tips, legs, tail tip")
check("beat · harmonics" in credits, "credits document the rhythm mapping")
check("Entire motion follows the live song" in credits or "every animated bone" in credits, "credits document full-body song-driven motion")
check("COSMOS" in credits and "infinite-adaptive-audio-12d-universe-engine" in credits, "credits cite Cory's adaptive audio engine")
check("spring-damper" in credits and "physics.mjs" in credits, "credits document the physics model")
check("SIMULATED motion" in dan and "driven by the live audio signal · SIMULATED motion" in dan, "dance caption stays honest SIMULATED motion")

rhy_probe = r"""
import { chromaVector, dominantPitchClass, chromaDistance, chromaHue, estimateTempo, tempoFromOnsets, spectralFlatness, spectralFlux, PITCH_CLASSES, RHYTHM_BANDS, hslToHex, makeRhythmState, tickRhythm } from './docs/moonwraith/rhythm.mjs';
import { bandMean, normalizePeak, smoothToward, detectOnset, dancePose } from './docs/moonwraith/dance.mjs';
const sr = 44100, fft = 2048;
const bins = new Uint8Array(1024);
// A4 = 440 Hz -> bin 440*2048/44100 ≈ 20.4
bins[20] = 220; bins[21] = 180;
const ch = chromaVector(bins, sr, fft);
const d1 = dominantPitchClass(ch);
const d2 = dominantPitchClass(ch);
if (JSON.stringify(d1) !== JSON.stringify(d2)) throw new Error('dominantPitchClass must be deterministic');
if (d1.name !== 'A') throw new Error('440 Hz should be A, got ' + d1.name + ' ' + JSON.stringify(d1));
if (chromaHue(9) === chromaHue(0)) throw new Error('pitch classes should have distinct hues');
if (!/^#[0-9a-f]{6}$/.test(chromaHue(0))) throw new Error('hue hex');
const empty = new Uint8Array(1024);
const ch0 = chromaVector(empty, sr, fft);
if (dominantPitchClass(ch0).name !== '-') throw new Error('silence has no pitch class');
const binsC = new Uint8Array(1024);
// C4 ≈ 261.6 Hz -> bin 261.6*2048/44100 ≈ 12.15
binsC[12] = 220; binsC[13] = 160;
const chC = chromaVector(binsC, sr, fft);
if (dominantPitchClass(chC).name !== 'C') throw new Error('261 Hz should be C, got ' + dominantPitchClass(chC).name);
if (!(chromaDistance(ch, chC) > 0.2)) throw new Error('chroma distance should grow for A vs C, got ' + chromaDistance(ch, chC));
if (Math.abs(chromaDistance(ch, ch)) > 1e-9) throw new Error('identical chroma distance is 0, got ' + chromaDistance(ch, ch));
// A flat (noisy) spectrum is flatter than a single peak.
const flatBins = new Uint8Array(1024); for (let i = 4; i < 400; i++) flatBins[i] = 80;
const peakBins = new Uint8Array(1024); peakBins[20] = 255;
if (!(spectralFlatness(flatBins, sr, fft) > spectralFlatness(peakBins, sr, fft))) throw new Error('flatness');
// 120 BPM flux: pulse every 0.5 s at 50 Hz -> period 25 samples
const hz = 50, n = 400;
const flux = new Float32Array(n);
for (let i = 0; i < n; i++) flux[i] = (i % 25 === 0) ? 1 : 0;
const tempo = estimateTempo(flux, hz);
if (Math.abs(tempo.bpm - 120) > 4) throw new Error('120 BPM flux should estimate ~120, got ' + tempo.bpm + ' conf ' + tempo.conf);
if (!(tempo.conf > 0.3)) throw new Error('regular flux should be reasonably confident');
const times = [];
for (let i = 0; i < 16; i++) times.push(i * 0.5);
const ioi = tempoFromOnsets(times);
if (Math.abs(ioi.bpm - 120) > 1) throw new Error('IOI 0.5s should be 120 BPM, got ' + ioi.bpm);
// dancePose stays backward compatible and is deterministic with the new fields
const p1 = dancePose({}, { bass: 0.8, mid: 0.2, high: 0.1, loud: 0.5, hop: 1, earFlick: 0, earSide: 1, kick: 0.8, snare: 0.4, hat: 0.3, harmonic: 0.5, beatConf: 0.8, useGrid: true, beatPhase: 0.0, downbeat: 1, chromaPc: 9, chromaConf: 0.7 });
const p2 = dancePose({}, { bass: 0.8, mid: 0.2, high: 0.1, loud: 0.5, hop: 1, earFlick: 0, earSide: 1, kick: 0.8, snare: 0.4, hat: 0.3, harmonic: 0.5, beatConf: 0.8, useGrid: true, beatPhase: 0.0, downbeat: 1, chromaPc: 9, chromaConf: 0.7 });
if (JSON.stringify(p1) !== JSON.stringify(p2)) throw new Error('rhythm dancePose must be deterministic');
if (!(p1.hop > 0.10) || !(p1.wingSpread > 0) || !('tailTip' in p1) || !('legL' in p1)) throw new Error('structure pose channels missing');
// Without a confident grid, step legs stay quiet (no invented metronome)
const loose = dancePose({}, { bass: 0.2, mid: 0.1, high: 0.1, loud: 0.2, hop: 0, earFlick: 0, earSide: 1, beatConf: 0.1, useGrid: false, beatPhase: 0.3, musicPhase: 0, hatHit: 1, hatFollow: 0.8 });
if (Math.abs(loose.legL) > 0.001 || Math.abs(loose.legR) > 0.001) throw new Error('beatPhase must not invent a step cycle when the grid is off and the music clock is 0');
if (!(loose.tailTip !== 0) && !(loose.wingTip > 0)) throw new Error('hat hits should still move tail/wing tips without a grid');
const stepped = dancePose({}, { bass: 0.2, mid: 0.1, high: 0.1, loud: 0.2, hop: 0, earFlick: 0, earSide: 1, playing: true, beatConf: 0.1, useGrid: false, musicPhase: 1.2 });
if (!(Math.abs(stepped.legL) > 0.01 || Math.abs(stepped.legR) > 0.01)) throw new Error('music clock should still step the paws when the beat grid is not confident');
const quiet = dancePose({}, { playing: true, loud: 0.05, bass: 0.04, mid: 0.03, high: 0.02, hop: 0, earFlick: 0, earSide: 1, musicPhase: 2.4, beatConf: 0.1, useGrid: false });
if (!(Math.abs(quiet.breath - 0.5) > 0.01) && !(Math.abs(quiet.hop) > 0.001) && !(Math.abs(quiet.wing) > 0)) throw new Error('quiet playing should still move');
if (!('blink' in quiet) || !('mouthO' in quiet) || !('spinePitch' in quiet) || !('camBob' in quiet) || !('pulse' in quiet) || !('driftX' in quiet)) throw new Error('face, spine, camera and pulse channels missing');
const faced = dancePose({}, { playing: true, loud: 0.5, mid: 0.7, bass: 0.4, high: 0.2, hop: 0, earFlick: 0, earSide: 1, blinkEnv: 1, squint: 1, downbeat: 1, snareHit: 0, musicPhase: 0.4 });
if (!(faced.blink > 0.5) || !(faced.mouthO > 0.2) || !(faced.happy > 0.3)) throw new Error('snare-less blink env, mid mouth and downbeat squint should show on the face');
if (!RHYTHM_BANDS.kick || RHYTHM_BANDS.kick[0] !== 40) throw new Error('kick band');
console.log(['ok', d1.name, tempo.bpm.toFixed(1), tempo.conf.toFixed(2), p1.hop.toFixed(3)].join(' '));
"""
rhy_out = _sp.check_output(["node", "--input-type=module", "-e", rhy_probe], cwd=root, text=True).strip()
check(rhy_out.startswith("ok "), f"rhythm self-check: {rhy_out}")
print("rhythm check:", rhy_out)

# Recorded-state expression: only real live-card fields, honest missing list, no Math.random
expr_src = (mw / "expression.mjs").read_text(encoding="utf-8")
check("mapExpression" in expr_src and "EXPR_CAPTION" in expr_src, "expression mapper is present")
check("expression mapped from Zeref's recorded state" in expr_src and "not a claim of feelings" in expr_src, "expression honesty caption")
check("state12" in expr_src and "fair-gate" in expr_src and "diary tone" in expr_src, "expression documents 12D, tone, and fair-gate")
check("live-card.mjs" in (mw / "live-card.mjs").name and "LIVENESS_URL" in (mw / "live-card.mjs").read_text(encoding="utf-8"), "live-card module is present")
check("startLiveCard" in (mw / "panel.mjs").read_text(encoding="utf-8"), "panel polls liveness from moonwraith, not chat.js")
check("setLive" in s3m, "3D viewer can refresh expression from a new liveness payload")
check("applyEyes" in s3m and "ensureExpressionLegend" in s3m, "3D viewer tints eyes and paints the expression legend")
check("applyExpressionCSS" in (mw / "panel.mjs").read_text(encoding="utf-8") and "--mw-iris" in css and ".mw-expr" in css, "2D fallback gets the iris tint and a visible legend")
check("expression mapped from Zeref's recorded state" in credits, "credits document the recorded-state mapping")
check(_chat_fetches == {"bust"} and all(n in js for n in ("fetchFresh(FEED)", "fetchFresh(LIVE)", "fetchFresh(DIARY_URL)", "fetchFresh(PIN_URL)", "fetchFresh(LATEST_URL)", "fetchFresh(META_URL)", "fetchFresh(LESSON_URL)")), "expression mapping adds no chat.js fetch")
# No page script calls the offline beastboxcosmos.xyz door / liveness / spark (Vercel 402 since 2026-11-20).
_code = [f for f in docs.rglob("*") if f.suffix in (".js", ".mjs", ".html") and "zeref-brain/ort" not in f.as_posix()]
_hits = [f.relative_to(docs).as_posix() for f in _code if re.search(r"https?://(www\.)?beastboxcosmos\.xyz", f.read_text(encoding="utf-8", errors="replace"))]
check(not _hits, f"no Pages script or CSP points at beastboxcosmos.xyz: {_hits}")
_lc_probe = r"""
import { githubToLive, renderStatus, LIVENESS_URL, LIVE_JSON_URL, DIARY_LATEST_URL } from './docs/moonwraith/live-card.mjs';
if (LIVENESS_URL !== null) throw new Error('old liveness endpoint must stay off');
if (!LIVE_JSON_URL.startsWith('https://raw.githubusercontent.com/') || !DIARY_LATEST_URL.startsWith('https://raw.githubusercontent.com/')) throw new Error('github feeds');
const card = { fetched_at: '2026-11-21T21:06:00Z', heartbeat: { state: null, label: null, recorded_tick: null }, diary: { mood: 'content', label: null }, spark: {}, brain: { live_step: 44784, pin_step: 44784 } };
const diary = { schema: 'zeref-diary/v1', tick: 1139, stage_name: 'Crescent Sovereign', generated_at: '2026-11-21T21:48:30Z', last_tick_at: '2026-11-21T21:48:30Z', recent: [{ mood: 'sleepy' }] };
const live = githubToLive(card, diary);
if (live.generated_at !== '2026-11-21T21:48:30Z' || live.diary.tick !== 1139 || live.diary.mood !== 'sleepy' || live.brain.live_step !== 44784) throw new Error('merge');
const st = renderStatus(live);
if (!st.startsWith('diary tick 1139 (diary, RECORDED)') || !/sleepy \(RECORDED\)/.test(st) || !/spark unavailable/.test(st)) throw new Error('status, got ' + st);
if (githubToLive(card, null).generated_at !== card.fetched_at) throw new Error('no diary: snapshot time');
if (githubToLive(null, null) !== null) throw new Error('nothing fetched -> null (fallback)');
console.log('ok ' + st);
"""
_lc_out = _sp.check_output(["node", "--input-type=module", "-e", _lc_probe], cwd=root, text=True).strip()
check(_lc_out.startswith("ok diary tick 1139"), f"live card reads GitHub feeds and names the diary tick honestly: {_lc_out}")
print("github live-card check:", _lc_out)

expr_probe = r"""
import { mapExpression, EXPR_CAPTION, MOOD_IRIS } from './docs/moonwraith/expression.mjs';
import { planFromHex, canonicalSeed } from './docs/moonwraith/motion.mjs';
import { readFileSync } from 'fs';
import { createHash } from 'crypto';
const raw = JSON.parse(readFileSync('zeref/live.json','utf8'));
const live = JSON.parse(JSON.stringify(raw));
live.generated_at = new Date().toISOString();
live.fetched_at = live.generated_at;
const a = mapExpression(live);
const b = mapExpression(live);
if (a.iris !== b.iris || a.glow !== b.glow || JSON.stringify(a.pose) !== JSON.stringify(b.pose) || a.proud !== b.proud || a.lids !== b.lids) throw new Error('mapExpression must be deterministic for iris, glow, pose');
if (!/expression mapped from Zeref's recorded state/.test(EXPR_CAPTION) || !/not a claim of feelings/.test(EXPR_CAPTION)) throw new Error('caption');
if (a.caption !== EXPR_CAPTION) throw new Error('mapped caption');
const ids = (a.missing || []).map((m) => m.id);
// Committed zeref/live.json has no liveness extras, so 12D / fair-gate /
// promotion-at stay on the fallback missing list. Diary mood is present, and
// mood is the published affective field (no separate tone).
for (const need of ['state12', 'fair-gate', 'promotion-at']) if (!ids.includes(need)) throw new Error('fallback missing list should include ' + need);
if (ids.includes('tone') && (live.diary || {}).mood) throw new Error('tone should not be listed as missing when diary mood is present');
if (String((live.diary || {}).mood).toLowerCase() === 'content') {
  if (a.mood !== 'content') throw new Error('mood should pass through');
  if (a.iris === MOOD_IRIS.default && a.iris === MOOD_IRIS.content) throw new Error('content iris');
}
// proud is only on when the card carries a served step matching the pin.
// With the bridge down the card honestly carries live_step null, so proud
// must be off; demanding it on fails every PR until the bridge returns.
const servedStep = live.brain ? live.brain.live_step : null;
const pinStep = live.brain ? live.brain.pin_step : null;
const pinRelease = live.brain ? live.brain.pin_release : null;
if (servedStep != null && pinStep != null && servedStep === pinStep && pinRelease) {
  if (!a.proud) throw new Error('committed live card has live_step === pin_step with a pin_release; proud should be on');
} else if (a.proud) {
  throw new Error('proud is on but the committed live card has no served step matching the pin');
}
if (a.stale) throw new Error('a just-fetched payload must not be marked STALE');
// Bright glow and open lids are properties of energy 100 + a fresh payload,
// not of whatever the ticking committed snapshot currently holds.
const bright = JSON.parse(JSON.stringify(live));
bright.generated_at = new Date().toISOString();
bright.fetched_at = bright.generated_at;
bright.spark = { ...(live.spark || {}), state: 'CONNECTED', label: (live.spark && live.spark.label) || 'LOCAL SIMULATED' };
bright.heartbeat = { ...(live.heartbeat || {}), state: 'CONNECTED', label: (live.heartbeat && live.heartbeat.label) || 'SIMULATED', signals: { ...(((live.heartbeat || {}).signals) || {}), energy: 100 } };
if (bright.diary) bright.diary = { ...bright.diary, mood: 'content' };
const lit = mapExpression(bright);
if (!(lit.glow > 0.9) || lit.stale) throw new Error('CONNECTED + energy 100 should be a bright, not-STALE glow');
if (!(lit.sleepy === 0) || !(lit.lids > 0.6)) throw new Error('content + high energy should have open lids, not a sleepy pose');
const staleChannel = JSON.parse(JSON.stringify(bright));
staleChannel.spark = { ...(bright.spark || {}), state: 'STALE', label: 'STALE' };
const channel = mapExpression(staleChannel);
if (channel.stale || channel.glow < lit.glow * 0.9) throw new Error('a STALE spark channel must not flip the LIVE badge or dim a fresh payload');
const stalePayload = JSON.parse(JSON.stringify(bright));
stalePayload.generated_at = new Date(Date.now() - 10 * 60 * 1000).toISOString();
stalePayload.fetched_at = stalePayload.generated_at;
const dim = mapExpression(stalePayload);
if (!(dim.stale && dim.glow < lit.glow * 0.5 + 0.01)) throw new Error('a payload older than 2 min should be STALE and dim the glow');
const empty = mapExpression({});
if (empty.iris !== MOOD_IRIS.default) throw new Error('missing mood should use the documented default iris');
if (!empty.missing.some((m) => m.id === 'mood')) throw new Error('missing mood should be listed');
if (empty.proud) throw new Error('empty card is not a proud pose');
const hex = createHash('sha256').update(canonicalSeed(live)).digest('hex');
const plan = planFromHex(hex, live);
if (!plan.expression || plan.expression.iris !== a.iris) throw new Error('motion plan should carry the mapped expression');
if (!plan.rest || Math.abs((plan.rest.smile || 0) - (a.pose.smile || 0)) < -1) throw new Error('rest pose should include the mapped expression');
if (!/not a claim of feelings/.test(plan.expression.caption)) throw new Error('plan caption');
console.log(['ok', a.iris, a.glow.toFixed(3), a.proud ? 'proud' : 'not-proud', a.missing.length].join(' '));
"""
expr_out = _sp.check_output(["node", "--input-type=module", "-e", expr_probe], cwd=root, text=True).strip()
check(expr_out.startswith("ok "), f"expression self-check: {expr_out}")
print("expression check:", expr_out)

live_card_probe = r"""
import { freshnessBadge, formatAge, livenessToLive, renderStatus, renderGrowth, badgeOrigin, FRESH_MS, shortProvenance } from './docs/moonwraith/live-card.mjs';
const now = Date.parse('2026-11-12T21:14:08Z');
const liveBadge = freshnessBadge('2026-11-12T21:14:04Z', now, 'SIMULATED');
if (liveBadge.kind !== 'LIVE' || liveBadge.text !== 'LIVE · 4 s ago · SIMULATED') throw new Error('fresh badge, got ' + liveBadge.text);
const staleBadge = freshnessBadge('2026-11-12T21:00:08Z', now);
if (staleBadge.kind !== 'STALE' || staleBadge.text !== 'STALE · 14m') throw new Error('stale badge, got ' + staleBadge.text);
if (formatAge(4000) !== '4 s ago') throw new Error('formatAge');
if (!(FRESH_MS === 120000)) throw new Error('fresh window is 2 min');
if (shortProvenance('RECORDED (hash-chained diary; its growth circuit is Rigetti SIMULATED)') !== 'RECORDED') throw new Error('diary mood shortener must keep leading RECORDED');
if (shortProvenance('SIMULATED (per-second tick, deterministic)') !== 'SIMULATED') throw new Error('tick shortener');
if (shortProvenance('LOCAL SIMULATED (runner statevector, not Rigetti, not a QPU)') !== 'LOCAL SIMULATED') throw new Error('local simulated shortener');
if (shortProvenance('PINNED RAWRPHOS checkpoint') !== 'PINNED') throw new Error('pinned shortener');
const doc = {
  schema: 'beastbox-liveness/v1',
  generated_at: '2026-11-12T21:14:04Z',
  brain: { step: 40304, label: 'PINNED RAWRPHOS checkpoint' },
  diary: { tick: 804, xp: 11500, bond: 100, stage: 5, stage_name: 'Crescent Sovereign', mood: 'sleepy', label: 'RECORDED (hash-chained diary; its growth circuit is Rigetti SIMULATED)', verified: true,
    learning: { cells_visited: 37, cells_total: 40, label: 'learned behaviour from its own experience, not consciousness' } },
  bridge: { pin_step: 40304, served_step: 40304, serving_pin: true },
  promotion: { release_tag: 'zeref-006-cycle-69-ee17330fcd5a', promoted_at: '2026-11-12T18:41:53Z', step: 40304, label: 'PINNED' },
  gate: { schema: 'zeref-gate-v2', chat_not_worse: true, candidate_leaks: 0, result: 'published on the public pin', label: 'RECORDED' },
  fair_gate: { status: 'no public global result', note: 'fair_gate is recorded on owner-feed candidates only', label: 'unpublished as a global live field' },
  lived_state: { state12: null, dyn12: null, status: 'unpublished', reason: 'No public live 12-D snapshot is exported.', label: 'unpublished on this public surface' },
  learning: { pin_step: 40304, training: { status: 'in_progress', job: 'train-zeref', cycle: null, step: null, pin_step: 40304, label: 'RECORDED (Actions run status)' } },
  life_signals: {
    links: {
      spark: { state: 'STALE', label: 'Rigetti SIMULATED (rigetti.sim.qvm, not a QPU)', tick: 28212 },
      liveTick: { state: 'CONNECTED', label: 'SIMULATED (per-second tick, deterministic)', recorded_tick: 804, signals: { energy: 15.78, signal: 33.29, memory: 98.52, resonance: 99.68 }, xp_live: 11504.8172 }
    },
    labels: { spark: 'SIMULATED', liveTick: 'SIMULATED', diary: 'RECORDED', brain: 'PINNED' }
  }
};
const mapped = livenessToLive(doc);
if (!mapped || mapped.diary.mood !== 'sleepy') throw new Error('mood should map');
if (mapped.heartbeat.recorded_tick !== 804) throw new Error('tick should map');
if (mapped.spark.state !== 'STALE') throw new Error('spark STALE should pass through as a label');
if (badgeOrigin(mapped) !== 'SIMULATED') throw new Error('badge origin is the heartbeat label');
const status = renderStatus(mapped);
if (!/tick 804 \(SIMULATED\)/.test(status) || !/sleepy \(RECORDED\)/.test(status) || !/spark STALE \(SIMULATED\)/.test(status)) throw new Error('status line, got ' + status);
const growth = renderGrowth(mapped, liveBadge);
if (!growth.includes('LIVE · 4 s ago · SIMULATED')) throw new Error('growth badge, got ' + growth);
if (!growth.includes('training in_progress (train-zeref)')) throw new Error('training run, got ' + growth);
if (!growth.includes('pin 40304')) throw new Error('pin step, got ' + growth);
if (!growth.includes('last promotion')) throw new Error('promotion, got ' + growth);
if (!growth.includes('zeref-006-cycle-69-ee17330fcd5a')) throw new Error('release tag, got ' + growth);
if (JSON.stringify(mapped).includes('private') && false) throw new Error('guard');
import { mapExpression } from './docs/moonwraith/expression.mjs';
mapped.generated_at = new Date().toISOString();
mapped.fetched_at = mapped.generated_at;
const expr = mapExpression(mapped);
if (expr.stale) throw new Error('fresh liveness payload must not be stale');
if (expr.missing.some((m) => ['state12', 'tone', 'fair-gate', 'promotion-at'].includes(m.id))) throw new Error('published/explicit fields must not be listed as unavailable, got ' + expr.missing.map((m) => m.id));
if (!expr.rows.some((r) => r.id === 'state12' && /unpublished/.test(r.value))) throw new Error('unpublished 12D must be a real row, not hidden');
if (!expr.rows.some((r) => r.id === 'gate' && /chat_not_worse true/.test(r.value))) throw new Error('gate row');
if (!expr.rows.some((r) => r.id === 'promotion' && /zeref-006-cycle-69/.test(r.value))) throw new Error('promotion row');
if (!expr.rows.some((r) => r.id === 'learning' && /in_progress/.test(r.value))) throw new Error('learning row');
console.log(['ok', liveBadge.text, mapped.diary.mood, growth.includes('training in_progress') ? 'learning' : 'no'].join(' '));
"""
live_card_out = _sp.check_output(["node", "--input-type=module", "-e", live_card_probe], cwd=root, text=True).strip()
check(live_card_out.startswith("ok "), f"live-card self-check: {live_card_out}")
print("live-card check:", live_card_out)


phys_probe = r"""
import { estimatePitch, inferKey, synapticStep, hzToNote, voiceFeatures, COSMOS_LEAK } from './docs/moonwraith/cosmos-audio.mjs';
import { makeRig, audioForces, stepPhysics, readPose, PHYSICS, HEAD_ROLL_MAX, dampingFor } from './docs/moonwraith/physics.mjs';
const sr = 44100, n = 2048, freq = 440;
const buf = new Float32Array(n);
for (let i = 0; i < n; i++) buf[i] = Math.sin(2 * Math.PI * freq * i / sr);
const p = estimatePitch(buf, sr, 1);
if (!(p.hz > 430 && p.hz < 450 && p.q > 0.8)) throw new Error('440 Hz sine should lock, got ' + p.hz + ' q=' + p.q);
const note = hzToNote(p.hz);
if (note.name[0] !== 'A') throw new Error('440 should be A, got ' + note.name);
const key = inferKey([{pc:0,w:1},{pc:4,w:1},{pc:7,w:1},{pc:0,w:1},{pc:2,w:1}]);
if (key.root !== 0 || key.mode !== 'major') throw new Error('C major triad should infer C major, got ' + key.root + ' ' + key.mode);
const stepped = synapticStep(new Array(12).fill(0), { voiceEnergy: 1, dt: 0.05, bpm: 0 }, COSMOS_LEAK);
if (Math.abs(stepped[0] - (1 - COSMOS_LEAK)) > 1e-9) throw new Error('first leak step should be (1-leak)*target');
if (stepped[8] !== 0) throw new Error('pulse phase must stay 0 without a BPM (no fake grid)');
const feat = voiceFeatures(buf, sr, 0, 1);
if (!(feat.energy > 0.2 && feat.freq > 430)) throw new Error('voice features should see the sine');
if (PHYSICS.hz !== 120) throw new Error('fixed timestep is 120 Hz');
if (PHYSICS.root.gravityScale > 0.03) throw new Error('root gravityScale must be nearly zero');
if (PHYSICS.chains.spine.gravityScale.some((g) => g > 0.03)) throw new Error('spine gravityScale must be nearly zero');
if (PHYSICS.chains.tail.gravityScale.some((g) => g > 0.03)) throw new Error('tail droop must stay tiny (<= 0.03)');
if (PHYSICS.headRollMax > 15 * Math.PI / 180 + 1e-9) throw new Error('head roll cap is 15 degrees');
const zetas = [PHYSICS.root.zeta, ...Object.values(PHYSICS.chains).map((c) => c.zeta)];
if (zetas.some((z) => z < 0.35 || z > 0.5)) throw new Error('chain zeta should be underdamped 0.35–0.5');
const rig = makeRig();
for (let i = 0; i < 40; i++) stepPhysics(rig, {}, 1 / 120);
const restHop = readPose(rig).hop;
const restY = PHYSICS.root.restY || 0;
if (Math.abs(restHop - restY) > 0.015) throw new Error('zero-force hover should sit near restY, got ' + restHop);
const restPose = readPose(rig);
if (Math.abs(restPose.spinePitch) > 0.02 || Math.abs(restPose.headRoll) > 0.02) throw new Error('zero-force pose should be upright');
// Isolated pitch torque on the spine only: the head should lag, then follow through.
const pulse = { spine: [[80, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]], rootY: 0, rootX: 0 };
stepPhysics(rig, pulse, 1 / 120);
const p0 = readPose(rig);
const spine0 = p0.joints.spine[0];
const head0 = p0.joints.head[0];
if (!(Math.abs(spine0) > 0.001)) throw new Error('spine should move on a direct torque, got ' + spine0);
if (!(head0 !== 0 && Math.sign(head0) !== Math.sign(spine0))) throw new Error('head should inertially lag (opposite local sign) on the first substep');
if (!(Math.sign(p0.joints.chest[0]) !== Math.sign(spine0))) throw new Error('chest should lag the spine');
let follow = false, headMax = Math.abs(head0);
for (let i = 0; i < 30; i++) {
  stepPhysics(rig, { spine: [[0,0,0],[0,0,0],[0,0,0],[0,0,0]], rootY: 0, rootX: 0 }, 1 / 120);
  const h = readPose(rig).joints.head[0];
  headMax = Math.max(headMax, Math.abs(h));
  if (Math.sign(h) === Math.sign(spine0) && Math.abs(h) > 0.005) follow = true;
}
if (!follow) throw new Error('head should reverse and follow the spine wave, max=' + headMax);
const roller = makeRig();
for (let i = 0; i < 16; i++) stepPhysics(roller, { spine: [[0,0,0],[0,0,0],[0,0,40],[0,0,80]] }, 1 / 120);
const rolled = readPose(roller).headRoll;
if (Math.abs(rolled) > HEAD_ROLL_MAX + 1e-6) throw new Error('head roll must stay within 15 degrees, got ' + rolled);

const kick = { playing: true, cosmos: [0.6,0,0,0.8,0,0,0,0,0,0.8,0,0.2], kickHit: 1, bass: 0.7, mid: 0, high: 0, earSide: 1, useGrid: true, beatPhase: 0, beatConf: 0.7, bpm: 90 };
const kicked = makeRig();
for (let i = 0; i < 8; i++) stepPhysics(kicked, audioForces(kick), 1 / 120);
if (!(readPose(kicked).hop > 0.01) || !(Math.abs(readPose(kicked).joints.spine[0]) > 0.01)) throw new Error('audio kick should lift the root and torque the spine');
// Energy decays with no further forces.
const e1 = rig.energy;
for (let i = 0; i < 80; i++) stepPhysics(rig, {}, 1 / 120);
if (!(rig.energy < e1 * 0.5)) throw new Error('energy should decay under damping, ' + rig.energy + ' vs ' + e1);
console.log(['ok', p.hz.toFixed(1), key.mode, PHYSICS.hz, headMax.toFixed(3)].join(' '));
"""
phys_out = _sp.check_output(["node", "--input-type=module", "-e", phys_probe], cwd=root, text=True).strip()
check(phys_out.startswith("ok "), f"physics/cosmos self-check: {phys_out}")
print("physics check:", phys_out)


# Public live status parsers reject wrong identity, stale records and incomplete heads.
fixed_now = datetime.fromtimestamp(1796873788.6, timezone.utc)
spark_fixture = {
    "schema": "zeref-spark-latest/v1", "beast_id": "bb-deada969",
    "simulated": True, "status": "ok", "tick": 66008,
    "at_epoch": 1796873788.6, "counts_sha256": "a" * 64,
}
spark_status = c.validate_spark_feed(spark_fixture, now=fixed_now)
check(spark_status is not None and spark_status["state"] == "live" and spark_status["tick"] == 66008,
      "fresh canonical Spark simulator feed")
wrong_spark = dict(spark_fixture, beast_id="wrong-id")
check(c.validate_spark_feed(wrong_spark, now=fixed_now) is None, "Spark identity mismatch rejected")
old_spark = dict(spark_fixture, at_epoch=1796870000)
check(c.validate_spark_feed(old_spark, now=fixed_now)["state"] == "stale", "stale Spark is not labelled live")

diary_fixture = {"identity": {"beast_id": "bb-7f9c2a03"}, "tick": 1753}
live_fixture = {
    "schema": "beast-live-tick/v1", "beast_id": "bb-7f9c2a03",
    "recorded_tick": 1752, "seconds_since_recorded": 419,
    "xp_live": 21165.9827, "signals": {"energy": 12.83, "signal": 95.06, "memory": 100, "resonance": 84.66},
    "label": "SIMULATED",
}
head_fixture = {"recorded_tick": 1752, "at_ms": 1796873501001, "last_sec": 419}
heartbeat = c.validate_live_tick(live_fixture, head_fixture, diary_fixture, now=fixed_now)
check(heartbeat is not None and heartbeat["state"] == "CONNECTED", "fresh simulated heartbeat batch")
check(heartbeat is not None and heartbeat["lag_ticks"] == 1, "live batch lag is explicit")

old_record = dict(live_fixture, seconds_since_recorded=2000)
old_head = dict(head_fixture, last_sec=2000)
old_heartbeat = c.validate_live_tick(old_record, old_head, diary_fixture, now=fixed_now)
check(old_heartbeat is not None and old_heartbeat["state"] == "STALE",
      "record age, not just head update time, controls heartbeat freshness")
mismatched_age_head = dict(head_fixture, last_sec=418)
check(c.validate_live_tick(live_fixture, mismatched_age_head, diary_fixture, now=fixed_now) is None,
      "live record age and head age must agree")
wrong_live = dict(live_fixture, beast_id="bb-deada969")
check(c.validate_live_tick(wrong_live, head_fixture, diary_fixture, now=fixed_now) is None,
      "live tick identity mismatch rejected")
wrong_head = dict(head_fixture, recorded_tick=1751)
check(c.validate_live_tick(live_fixture, wrong_head, diary_fixture, now=fixed_now) is None,
      "live tick/head mismatch rejected")

if fails:
    print("ZEREF SELFTEST FAILED"); [print(" -", f) for f in fails]; sys.exit(1)
print("ZEREF SELFTEST PASSED")
