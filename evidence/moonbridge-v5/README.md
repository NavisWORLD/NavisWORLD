# Moonbridge V5

Research and architecture by Cory Shane Davis, Cosmic Synapse Theory. Browser changes only. The Pages and Beast Box pins both reported step 61,744, cycle 136 at development time. No change to the checkpoint, graph, cond62, trained channel meanings, teacher, device permissions or private memory schema.

Tap the hanging bridge in the illustrated clearing, open the island name and choose **Walk the moonbridge**, or focus the scene and press **B**. Use B again to turn back. On the deck, tap ahead or behind to set direction. The local toy stays on shore. Flights remain in the destination panel. The next path goes from Luna Meadow to Firefly Wood, Amethyst Grotto, Ribbon Falls and back through Sunseed Isle if unlocked. Reach a crystal in the grotto to open that last path.

[Mobile](moonbridge.png) · [3D](meshphone.png) · [Checksums](SHA256SUMS) · [Control traces](controls.jsonl)

## What the simulation controls

- At 10 Hz the existing policy receives a route target and a walk/run score bonus. Existing movement masks, learned weights, HER54 inputs, fatigue, gestures and speech still apply. At the existing autonomous travel decision, a next-shore destination, energy above 0.48 and HER54 body feedback coordinate 11 above 0.15 select walking. Otherwise the original flight remains available. These thresholds are design choices.
- The body approaches an obstacle-resolved shore gate. On the deck x is fractional progress and y is fixed at the centreline. Physical speed uses the 8 m floor scale divided by the horizontal span. World elevation uses the same profile as the planks and paw IK. Landing changes the local coordinate frame, clears velocity and commits the visited bit. Closing midway restores the last landed island. Reverse direction without recording a false visit.
- Outcomes are SIMULATED. Route, span in metres, progress, elevation and destination reach the existing outcome packet. Body bias still clamps to ±0.35. No browser action, device sample, fetch or inference is initiated by a movement choice.
- The mobile path scrolls an illustrated canyon and deck at different speeds. Reduced motion uses fixed planes. Full 3D uses the existing Moonwraith and two reusable instance batches. Automatic lightweight mode protects the resident model. These are connected island routes with a constrained bridge lane. The distant silhouettes are scenery.

## Reproduce

Run from repository root with Node and Python Playwright Chromium. PLAYWRIGHT_CHROMIUM_EXECUTABLE can select the browser.

    node scripts/test_moonbridge.mjs
    node scripts/test_micro_continuity.mjs
    python scripts/test_moonbridge_browser.py --shots
    python scripts/test_sensor_call_browser.py
    python scripts/test_world_v2_browser.py
    python scripts/test_call_native_turn.py
    sha256sum -c evidence/moonbridge-v5/SHA256SUMS

The first fixture covers 25 starts per island, five depleted starts, all five spans, turn-back and speech. The second compares one 2,400-tick unprompted trajectory with the body return present versus omitted. 1,695 action ticks diverged. Only the closed run crossed the bridge. Other inputs, prior route history and learned outcomes can lead to different results. This is simulation evidence, with no claims of independent statistical samples or language learning.

[Hosted mobile](mobile.json) used a 390 × 844 viewport, a 1 GiB device hint and a peak-pressure event. [Forced WebGPU](software-webgpu.json) was very slow under software emulation. The measurement includes setup, interaction and capture. Draw submissions do not measure displayed FPS. Heap samples exclude process, WASM and GPU memory. No physical iPhone evidence. Revert this merge using its first parent for rollback. No storage migration.
