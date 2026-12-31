# Moon Valley · Embodied World V2

Research and architecture by Cory Shane Davis, Cosmic Synapse Theory. This is a browser change in NavisWORLD/NavisWORLD. Baseline a1d595c834d611a97206d7421264388d1551f036. Backend inspected at NavisWORLD/The-beast-box- c2f874b53cbb4e43a6102c01656e110635ea90d2. The same cycle 132 model at step 60,464 ran both interfaces.

- Checkpoint SHA-256 e7350f7288c0031cadbba1b56e5e461fdc787c2405789a7b32710a864cfdf069
- Concatenated ONNX SHA-256 8b0e2badcae22fbb4a2035e84e31795f3ae26d46902207f4b71578a42890515c, 206,285,266 bytes

## Try it

Open Call. Tap the floor to look and approach, drag the gold star, or tap Zeref to bring her back. Focus the scene to use arrow keys or Enter. Orbit and zoom under Settings. Request the moon bed, a gesture or a movement rating there. Replay is in the dock. Typed Call input stays separate from Talk. Mic uses the existing browser dictation path, which can use a device provider. The separate teaching switch controls local sensory learning. No new permissions, teacher, model session, remote inference path, biometric estimates or shared training.

In Talk, a new message can bring the original verified atlas to its outside edge. A second ledge depends on the body policy. The controller checks only the last eight message boxes and their visible gutters. It skips obstructed or small spaces and uses separate hops rather than crossing text. It never focuses or activates a control. Scroll, input, hidden documents and peak work return her to the header. Settings → Advanced motion settings can keep her there. OS reduced motion also disables visits.

## Model boundary

The [V1 state, receipt and action contract](../call-body-v1/README.md) continues to apply. The native HER54 recurrence and trained 62-slot condition, memory ledger, dynamic loop configuration and checkpoint are unchanged. Call's existing 10 Hz simulation consumes masked coordinates, permitted fresh summaries and feedback, then supplies SIMULATED outcomes to the existing folded clock. A bed is a target on the floor. Approach remains subject to the usual energy mask and contact enables rest. Talk reads the same policy and tab preferences with no learning writes. It neither reads the text for emotion nor changes the prompt. Sensor labels in the fixtures refer to fake tracks. The archive is RECORDED-derived. Simulation has no device authority.

The renderer projects a 5.6 m square height field through a perspective camera. These metres are virtual. The atlas is a camera-facing sprite with existing directional, blink, tail, ear and pose frames. There is no new skeletal character mesh or independent face animation. Ring, trees and sky are scenery. Crystals and the bed are contact regions, not solid walls. Floor edges are hard bounds. Camera rotation is bounded to ±0.36 rad and zoom to 0.76–1.12. The same camera intersects pointer rays with the terrain. A cropped toy keeps a draggable handle near the edge. Terrain repaint is limited to about 9 Hz on changes with a lower resolution and cadence after repeated slow draws. Sprite painting is separate, capped around 30 Hz, 15 Hz under pressure or 5 Hz in calm mode. A peak signal releases the canvas synchronously. Hidden or offscreen worlds stop. The existing 2D route remains available with no terrain import on low-memory hints or calm startup.

## Measurements

Hosted Chromium 158.0.8127.0 on Linux, 390 × 844 CSS px, network outside localhost blocked. One short run per cell. The 1 GiB and 8 GiB deviceMemory values are synthetic hints. No physical iPhone, WebKit, hardware keyboard, memory-pressure kill or real microphone was tested here.

| Hint | View | rAF median / p95 ms | Largest sampled JS heap bytes | Tap to observed look ms |
| --- | --- | --- | ---: | ---: |
| 8 GiB | V1 | 16.7 / 16.8 | 16,560,536 | 95 |
| 8 GiB | V2 perspective | 16.7 / 16.8 | 18,181,392 | 104 |
| 1 GiB | V1 | 16.7 / 16.7 | 16,495,820 | 71 |
| 1 GiB | V2 2D | 16.7 / 16.8 | 16,018,052 | 100 |

Each sample spans about 5.5 seconds. The interval is browser callback spacing, independent of scene repaint rate. Seven CDP heap samples per cell exclude process, raster, GPU and full model memory. The tap poll runs every 50 ms. This small sample cannot establish a speedup. Each benchmark saw one navigation. Native tests separately compare document time origins and assert one durable matrix write on the inspected turns, exact spoken segment assembly, muted typed input, Talk draft survival and native routing. See the unedited model outputs in the two native JSON files. Their wording can be irrelevant or incomplete. A grounded input receipt does not prove accurate answers or recall.

The layout fixture checks disjoint geometry, scroll, stationary mode, keyboard inset, arrow input, camera, bed, peak shedding, fallback persistence and recovery. Media tests include 320 × 568 and 844 × 390 denial, 390 × 844 revocation, no remaining tracks, hidden suspension, and valid hash-linked folds. The policy replay matched [the complete V1 traces and ablations](../call-body-v1/traces.json) as parsed JSON. Across 100 matched probes, 44 choices changed after learning versus 0 in the no-learning control. The camera suite round-trips 7,260 rays.

## Reproduction and rollback

Use Node 22+, Python with Playwright and Chromium from the repository root. PLAYWRIGHT_CHROMIUM_EXECUTABLE optionally selects a browser binary. Set WORLD_DOCS to a separate baseline docs checkout for the before benchmark. For the native comparison run the same native test script under each checkout's scripts directory.

```sh
sha256sum -c evidence/world-v2/SHA256SUMS
cat docs/zeref-brain/zeref-step.onnx.part* | sha256sum
node scripts/test_valley_projection.mjs
node scripts/test_call_body.mjs
node scripts/test_zeref_condition54.mjs
node scripts/test_micro_continuity.mjs
python scripts/bench_world_v2.py
python scripts/test_world_v2_browser.py
python scripts/test_call_world_browser.py
python scripts/test_sensor_call_browser.py
python scripts/test_call_native_turn.py
```

For a local fallback use Switch to 2D and keep the Talk avatar in the header. For release rollback revert this PR's merge commit with mainline parent 1 and run the same checks before redeploying Pages. No migration or checkpoint reversal is required. V2 adds only local display preferences zeref-world-flat-v2 and zeref-header-only-v2. The existing tab-scoped weights remain readable by V1.
