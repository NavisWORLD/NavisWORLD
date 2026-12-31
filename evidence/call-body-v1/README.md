# Zeref in the moonlit clearing

Research and architecture by Cory Shane Davis, Cosmic Synapse Theory. Browser integration for the native Moonwraith. Tested against NavisWORLD/NavisWORLD at 2ccdf2cddf359d3a553b5d589dba36d424e25bb3 and The-beast-box- at 6427fc0a02a5c7d1df873f4cf0a76568c4283a77.

## Try it

Open Call. Tap the clearing for directional gaze and approach. Drag the gold star for pursuit and play. Tap Zeref or use Come here to request a return and wave. Settings contains the last choices, scores, contact, enabled signals and preference feedback. Wake the native model from Talk first for spoken turns. Call never opens a second inference session. Use Settings to enable local summary learning separately. Browser dictation may use a provider. Voice playback uses the selected device voice.

## What runs

The browser policy acts inside the clearing only. It extends the local autonomous microclock and reuses the outer-choice eligibility function. The server autonomous pulse, shadow outer choices, publishing capabilities, native token writes, teacher routing, public receipts, decoder and weights remain unchanged. The score projection is engineered and deterministic. The native decoder does not emit motor tokens.

* The shared browser recurrence remains N' = sin(pN + b) on 54 bounded coordinates with scalar p from the existing runtime. It is the browser specialization P = pI. No new coupling matrix is claimed. Local finite state and the verified, age-masked public Spark and Step blocks form a decision view of width 62. Absent channels contribute zero. Slots 0–17 retain browser HER54 semantics, 18–53 retain Spark, 54–61 retain Step. The last 12 Spark coordinates are RECORDED-derived when present. No live quantum claim.
* A visible rAF clock runs fixed 100 ms simulation steps with no hidden catch-up. Paint is capped near 30 Hz, about 15 Hz under memory pressure and 5 Hz with reduced motion, without interpolated motion in reduced mode. One existing verified 1024 × 1529 WebP atlas is shared. One RGBA decode would be 6,262,784 bytes. This estimate excludes compositor copies and cache overhead.
* F advances normalized x and y in [0,1], forward depth increasing with y. Velocity is in floor lengths/s, at most 0.65. Each step blends 52% previous velocity and 48% target velocity, limits travel near the goal, clamps the floor and cancels outward velocity. Height is a unit parabola. Angle is radians, gaze is 0–15 clockwise from up, pose is action plus phase tick. The two crystals are touchable beacons. Edges are solid. Contact, novelty, attention, energy, last 12 actions, 30 saturating visit counts and bounded eligibility form the short history.
* The actions table specifies duration, full energy cost (negative for recovery) and speed for all 19 choices. A null score denotes an infeasible action. Speak, listen and think are expressive states only. A gesture cannot enable a device. Novel cells, travel and contact reward successful movement. Boundary hits and energy use cost reward. Explicit ratings are signed. Reward-modulated updates use the existing bounded eligibility recurrence and clip each of 19 preferences to [-1,1]. Only preferences are checkpointed to this tab's sessionStorage every six updates and on pause. No transfer to public training, owner profiles or other devices. Counterfactual scoring has no persistence handle.
* The one-second HER54 clock samples the latest virtual outcome, labelled SIMULATED. A bounded DERIVED scalar in [-0.35,0.35] contributes to the existing internal bias drive before the sine at coordinate 11. The synchronous advance follows the state guard. The hashed step includes the virtual outcome and bias. Existing 16-step folds and backpressure apply. A Call turn freezes an outcome for native context, heartbeat observation and scalar drive. Token feedback and the standard condition builder still handle generation. Short actions can fall between samples.
* Call uses existing permitted mic, camera and motion summaries only. Future or older-than-three-second readings are rejected. The motion feature is an acceleration magnitude departure from gravity. No face geometry, emotion or identity classifier runs in this layer. Existing bio preview remains separate. Sensor-active actions skip automatic preference writes without teaching consent. Unchecking stops Call media and motion. Existing independent opt-ins elsewhere remain under their own controls. Summary exposure to the existing HER54 context is distinct from teaching movement. No raw tracks, frames or biometric templates are in the motor state.

## Evidence and limits

Run from the repository root with Node 22+, Python Playwright Chromium and the same onnxruntime-web 1.31.1 as parity CI.

    node scripts/test_call_body.mjs
    python scripts/test_call_world_browser.py
    node scripts/probe_call_grounding.mjs

traces.json contains the deterministic simulation. Each trace row records tick, choice, x, y, contact and last reward. Each arm has 1,200 body ticks, 120 numerical microticks and seven complete hash folds. The folded ledger sink is in memory. The closed arm visited 30/30 cells versus 9/30 without learning in this fixture. Removing the return bias changed choices. Replaying 100 matched state probes with restored preferences changed 44 decisions versus zero in the no-learning arm. One deterministic fixture cannot establish generalization or independent recall.

browser.json reports Chromium, fake devices or denied requests, a 1 GiB deviceMemory hint, three viewport sizes, tap-to-observed-choice latency including test overhead and the largest of four CDP JS heap samples per viewport. No physical iPhone, process peak, OS memory pressure, or concurrent model-load guarantee. The browser test covers hidden suspension, draft continuity, tracks ended at revoke, and the actual micro receipt.

native.json records eight real greedy WASM generations from the verified cycle 131 graph. Four action prompts reached the assembled input. Exact one-verb grounding scored 0/4 with feedback and 0/4 without. No template replaced any answer. The manifest and graph expose no verified loop46 output on this pin. Existing loop46 verification stays in place for compatible exports. These results support a closed motor loop only.

Rollback by reverting this change. There is no model migration. The tab-scoped cst-call-motion-v1 key is ignored by earlier code.
