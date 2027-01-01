# Zeref · Living Trails V4

Research and architecture by Cory Shane Davis, Cosmic Synapse Theory.

In Call, tap open ground, lead the star across the winding blue stream or point at the pink mushroom. A crossing makes ripples and a spring contact can trigger an energy-gated jump. Get close to a crystal in Amethyst Grotto to open Sunseed Isle. Tap Zeref to call her back. The hanging bridge and distant floating islands are scenery. Travel between the five playable floors uses the existing island menu and autonomous flight.

[Meadow](meadow.png) · [Grotto](cavern.png) · [File hashes](SHA256SUMS)

## Connection and scope

Browser base 5d3e716e8874658312c1a5a1f1c1f2a3cf9d4b94, upstream Beast Box 6725cef. Pinned step 61,424, checkpoint 3cd6213c4f75f31550a9a0ef6af2f14c23342ffe793745deea314722be4c4443, joined ONNX 46900a6281b554bab271ee8721079e3e43a0721387e3bf9dd93d46d311796c85. Native graph, cond62, loop46, checkpoint, ledger schema and permissions unchanged.

- One 10 Hz simulation, with 8 m island edges. The sprite and skeletal gait phases advance with traveled distance, one cycle per 0.212 floor widths. The original walk rows, jump poses, voice, blink and 16-way gaze stay local. Lightweight rendering uses projected illustrated layers. Full 3D uses the original skinned rig. No new model or external art.
- Local steering uses a lateral waypoint around an intersecting landmark. The contact solver still enforces its radius. The stream follows y = 0.42 + 0.13 cos(6x + 0.4) with half width 0.054. The cap radius is 0.084 at (0.64,0.46). A spring requests the existing masked jump with an 18 tick cooldown. Surface is SIMULATED. Brook entry resets novelty and current brook or spring adds 0.016 or 0.025 respectively inside the existing bounded body bias. Fold and grounding consume the outcome. A visual effect cannot issue a capability or set the speech phase.
- Different palettes and some different landmarks share one terrain layout. The sky, suspended islands, plant motion, moths and weather are illustrative effects. Footprints are transient and bounded. Memory pressure sheds the 3D surface and optional weather canvas. Reduced motion keeps a fixed pose and suppresses decorative motion. Safe mode retains the older emergency background. Other private memory, sensor opt-in and deletion behavior is unchanged.

## Reproduction

Run from the project root with Node and Python Playwright Chromium. PLAYWRIGHT_CHROMIUM_EXECUTABLE may specify the executable. Use disposable browser profiles. The captures are hosted Chromium during development. No physical iPhone or real microphone, speaker or Safari crash guarantee.

```sh
sha256sum -c evidence/living-trails-v4/SHA256SUMS
node scripts/test_pocket.mjs
node scripts/test_micro_continuity.mjs
python scripts/test_living_trails.py --shots
python scripts/test_world_v2_browser.py
python scripts/test_sensor_call_browser.py
python scripts/test_call_world_browser.py
python scripts/test_call_native_turn.py
python scripts/bench_world_v2.py
python scripts/bench_pocket.py phone gpu test
```

- [Trace](simulation.jsonl) reached all five places in 2,400 ticks, 280 counted landmark contacts, worst penetration 6.94e-17. 3,969 projection round trips with maximum error 4.01e-16 or less. The tap trial launched once, landed on tick 19 and a zero-energy control could not jump.
- [Atlas and camera](mobile.json) observed 16 distinct walk frames, 50 camera transforms and 15 track events in a low-memory fixture. See [keyboard and scroll](layout.json), [denial](media.json), [revoke, restore, isolation and delete](sensor-restore.jsonl), and [native speech callback](native.json). The real model can reply off topic.
- [Automatic modes](automatic.jsonl) versus [earlier V3 results](../pocket-v3/automatic.jsonl) at 390 × 844. Tap-to-look 226 vs 114 ms in lightweight perspective and 166 vs 122 ms with a 1 GiB hint. Median browser callback spacing 16.7 ms in both. Sampled JS heap up to 21.14 MB. [Busy host](concurrent.jsonl) reached 509 ms with concurrent tests before the small-screen layer caching hint. Different host loads, single trials, no causal speedup claim.
- [Forced software WebGPU](webgpu.json) observed 34 draw submissions in 53.975 s including UI and screenshots. Slow on this host. Draws and callbacks do not measure displayed FPS. JS heap excludes native process, WASM and GPU allocations. No observed reload across the successful trials.

For rollback revert this change through Pages with the first parent of the merge. No data migration or graph reversal.
