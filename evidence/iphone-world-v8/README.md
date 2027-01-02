# Moonwraith on iPhone

Research and architecture by Cory Shane Davis, Cosmic Synapse Theory.

Open Call and Settings → World view. The 3D world on iPhone defaults to the original animated Moonwraith portrait projected at the rig's world coordinates. The renderer follows terrain, camera, bridge, flight and jump height. This is a 2D character in a 3D world. There is no depth occlusion on the character layer. Choose Full 3D model for the skinned version. The existing GLB stays intact. The renderer refines the eyes and horns in memory, adds cheek locks and turns toward the camera during social poses.

Previously, a model peak removed 3D and the resident flag kept it off after inference. The UI could also hide the 3D switch. Now, even with a resident brain, the phone can return to WebGL2 using the original atlas without the GLB, skin or face morphs. The smaller drawing buffer targets 265k pixels while resident, down from 430k before residency. A peak still releases the canvas. The full mesh preference resumes after unloading. The 3D switch is available when automatic hardware detection fails. Safe mode, reduced motion, low memory and guest controls still apply. Memory pressure keeps the light view for the remainder of that call. A 2D choice stays on that device in the existing setting. Safari tabs and Home Screen apps may have separate storage.

## Reproduce

Run python scripts/test_iphone_world.py --capture locally or add --live for Pages. Requires Playwright WebKit with WebGL2 support. The hosted iPhone 15 Pro profiles exercise a Safari-style tab at scale 1 and a simulated standalone flag at scale 3. They simulate the resident and busy flags and memory pressure, verify actual WebGL2 buffers, travel, draft and navigation, and check for unwanted GLB downloads. They do not run iOS, install the app or measure real iPhone memory. Run python scripts/test_call_native_turn.py separately for the pinned graph with simulated speech callbacks. Revert this merge to roll back. No model, permission or memory migration is required.
