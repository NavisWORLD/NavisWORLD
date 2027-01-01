# Zeref · Pocket Universe v3

Research and architecture by Cory Shane Davis, Cosmic Synapse Theory.

Open Call and press the name of the island. Fly to Amethyst Grotto and bring Zeref beside a crystal to open Sunseed Isle. Tap to point, drag the star or use Place a star, and use the orbit, zoom and follow controls in Settings. The island menu and simulation remain available with the lightweight character. Eligible accelerated browsers load the original skinned Moonwraith in Call. On software rendering use Settings → Enter Pocket Universe to try enhanced graphics if available. Turn on reduced motion or switch to 2D to keep the sprite.

![Luna Meadow in hosted Chromium](meadow-webgl2.png)

[Portrait meadow](meadow-webgpu.png) · [Portrait grotto](grotto-webgpu.png)

## What runs

- The five 8 m × 8 m islands share a continuous 3D coordinate space. Local body x,y in [0,1] map to ground X,Z. Height is a deterministic surface plus the bounded jump or flight offset in meters. Hard boundaries and circular exclusion zones for landmarks apply before the existing reward calculation. Smaller scenery is decorative. Flight is a constrained 26-tick arc with 4.4 m of lift over eased interpolation, not free flight. Ground motion uses the existing 10 Hz body integrator. No time catch-up while hidden. The day lasts about 262 visible simulation seconds.
- HER54 modulates simulated wind, light, showers and destination ranking. Discovery and weather affect action scores. The existing masked jump initiates a trip. The existing investigate choice can request travel once the cooldown elapses. The world receipt augments the SIMULATED outcome with place, destination, elevation, daylight, crystal bits and rain. Bounded body bias in [-0.35,0.35] reaches the existing one-second folded update. Native turn context gets the simulated location. DERIVED engine state, MEASURED fresh opted-in summaries and RECORDED-derived archive inputs retain their separate paths. No model invocation from painting.
- A local pocket_visit event contains the current island, visited and bloom bit sets and five toy positions. The private ledger and its index update together. The local guest model skips recall and commits. Deleting private memory removes the index with the ledger. No new cloud sync, sensor access or shared training. Body preferences retain their session scope. The day clock and individual limb positions restart on entry.
- Original [rig and credits](../../docs/moonwraith/CREDITS.md). Single-link hind leg IK fits the existing bone structure. Posture, tail spring, wings, facial morphs and gait express the body state. Rest uses the closed-eye pose. Desktop WebGL2 adds shell fur. WebGPU uses the skinned materials. Three.js 0.180.0 webgpu build copied from npm, covered by the [vendored MIT license](../../docs/robot/vendor/LICENSE). Hardware shadows on the high tier. Environment-map reflections, fog, translucent shafts and additive halos approximate atmospheric scattering, volumetrics and bloom. No ray marching or full-screen bloom pass.
- Browser baseline b831fba9e47c6308c6e292faa405f2999cc8a9c9. Integrated upstream vision harness at 4738bcf6662cca53b7e09acce66787d51007ef60 after captures. Beast Box reviewed at 0f116b2d696f5fb4d6ede270ea9ad9fee4f444ce. All changes stay in the Pages repository. Graph, cond62 layout, loop46 and training unchanged. Cycle 133 step 60784. Checkpoint f7fac5cecba6506da70309f9b5140f1cd4e3b08a7325f87aa83705b7c4c2cfba. Joined ONNX SHA256 5f5d9e26396853ee645b71c205024dee4d627dadbe9fa86d8d6f576de1f16b38 (206285266 bytes).

## Reproduce from the repository root

Use Node and Python with Playwright Chromium. Set PLAYWRIGHT_CHROMIUM_EXECUTABLE to override the executable. Browser tests use temporary profiles. Screenshots are from the local Pages build during development, before the final travel menu lock timing fix.

```sh
sha256sum -c evidence/pocket-v3/SHA256SUMS
node scripts/test_call_body.mjs
node scripts/test_pocket.mjs
python scripts/test_pocket_browser.py
python scripts/test_world_v2_browser.py
python scripts/test_call_world_browser.py
python scripts/test_sensor_call_browser.py
python scripts/test_call_native_turn.py
python scripts/bench_world_v2.py
python scripts/bench_pocket.py desktop
python scripts/bench_pocket.py phone gpu test
```

- [World trace](trace.json) records decision/landing tuples of tick, action, island index, contact, energy and bias. 2,400 simulated ticks visited all five places including two requested trips. 200 ticks in flight and 328 counted crystal/tree/rock contact ticks. Maximum penetration 6.94e-17 normalized units, below the 1e-7 tolerance. See also [body controls](../call-body-v1/) for the underlying frozen, shuffled and zero-state comparison. Simulation feedback does not establish language learning.
- [Persistence](persistence.json), [layout](layout.json), [media](media.json), [summaries](sensors.json) and [native turns](native.json) use isolated hosted Chromium. The actual native Call output matched the text handed to simulated synthesis. Replies can be off topic. Recognition, media hardware, viewport keyboard and device memory are fixtures. No automatic refresh observed in these tests. No physical iPhone or mobile Safari proof.
- [Automatic](automatic.jsonl) vs [previous V2 run](../world-v2/after.jsonl) on a 390 × 844 viewport. Median rAF callback interval stayed 16.7 ms. Tap-to-look changed from 104 to 114 ms in lightweight perspective and 100 to 122 ms with the 1 GiB hint. Maximum sampled JS heap changed from 18.18 to 19.65 MB and 16.02 to 17.04 MB respectively. Single observations, no statistical claim. One navigation includes the initial page load.
- [Explicit enhanced software rendering](enhanced.jsonl) was very slow. Desktop WebGL2 submitted 2 observed draws over 23.844 s. Portrait WebGPU submitted 44 over 47.961 s. These windows include interaction, compilation and screenshot stalls. Draws exclude the initial render. Callback samples are capped at 100 and do not measure presented FPS. Both dropped the canvas under simulated peak pressure. Heap samples exclude GPU, WASM and process memory. No hardware frame rate or peak RAM guarantee. Software renderers default to lightweight mode.

## Rollback

Switch to 2D in Call for device relief. To withdraw v3, revert this PR's merge against its first parent and publish that change through Pages. No model rollback or IndexedDB schema downgrade is needed. Older readers ignore the new event type. Keep existing ledger rows intact to preserve the chain.
