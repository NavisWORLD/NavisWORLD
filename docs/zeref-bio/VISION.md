# Existing Beast Box local object classification, Pages shadow

CST design and original pipeline: Cory Shane Davis, NavisWORLD/The-beast-box-
[`apps/beastbox-cloud/lib/vision-classifier.ts`](https://github.com/NavisWORLD/The-beast-box-/blob/d4b8b6e7a86fd9ae6375fa31649f69cbbee258c7/apps/beastbox-cloud/lib/vision-classifier.ts)
and [SENSORY_VISION_SPEECH.md](https://github.com/NavisWORLD/The-beast-box-/blob/d4b8b6e7a86fd9ae6375fa31649f69cbbee258c7/apps/beastbox-cloud/bridge/SENSORY_VISION_SPEECH.md).
Earlier COSMOS code has COCO-SSD and CLIP/BLIP integration; neither is
silently substituted for the existing lightweight device classifier.

The exact original EfficientNet-Lite0 ImageNet float32 model is fetched from
Google (18,582,189 bytes, SHA256
`6c7ab0a6e5dcbf38a8c33b960996a55a3b4300b36a018c4545801de3a3c8bde0`).
The same pinned MediaPipe Tasks Vision 0.10.21 SDK/WASM as existing Pages
face geometry is verified before use. Total 28,372,699 bytes; this is
download size, not peak RAM. No model binary is redistributed here.

Permissions > One-frame object preview reuses the active, opted-in camera
on an explicit tap only. It requires an exclusive model lease and no
resident native mouth, local helper, or other detector. One downsampled
frame is transferred into an opaque-origin blob-only worker; the worker
returns a category estimate and uncalibrated model score, then is torn
down. Uniform images and scores below the original .32 threshold yield no
estimate; results expire after 15 seconds and are cleared on capture
revocation or hidden page. No raw image or prediction is uploaded, saved,
or handed to another provider. There is no cond62 change, automatic
training or native Talk injection in this first shadow stage. Do not label
model predictions MEASURED.

Real CPU exploratory smoke, exact tensor bytes, ImageNet label metadata,
[-1,1] diagnostic preprocessing: green apple top Granny Smith .8726
(original resize), red apple top Granny Smith .1775 below gate, first
sofa top shoji .3938 (wrong), second sofa top studio couch .9597
(256-pixel pre-resize). These four public diagnostic photos are not a
held-out evaluation set. The actual browser fixture logs all four outcomes
and verifies two known smoke positives, covered frame, no consent, revoke,
asset tamper, expiry and offline classifier boundary. No physical iPhone
RAM/latency claim. No guarantee that this closed-vocabulary classifier can
identify any given object, scene, face or emotion.

CC0 fixture sources (retrieved only for tests, no training):
- [Red apple on white background](https://commons.wikimedia.org/wiki/File:Red_apple_on_white_background.jpg)
- [Granny Smith apples 2017 A](https://commons.wikimedia.org/wiki/File:Granny_Smith_apples_2017_A.jpg) by Fructibus
- [Sofa file 1434](https://commons.wikimedia.org/wiki/File:Sofa_file_1434.jpg)
- [IMG Sofa](https://commons.wikimedia.org/wiki/File:IMG_Sofa.jpg)

Next stage: attach a separately consented, fresh, local estimate to the
native sensory turn, compare correct, swapped, absent and stale cases,
verify one durable Hebbian commit, no private sensor data in public teacher
or training routes, and evaluate verbatim responses. A teacher's scene
interpretation is not independent native visual understanding.

CI received HTTP 429 from Wikimedia fetching the original diagnostic photos (run 52999579093). The same four CC0 originals were independently retrieved and hash-verified, then RGB-converted and resized with Pillow bilinear to a maximum side of 256 pixels, saved as lossless PNG. The derived fixed fixtures are committed under `scripts/fixtures/zeref-vision/` so CI does not depend on Wikimedia availability. All four original outcomes and the two smoke assertions remain unchanged; the browser results are measured on these bounded derived images, not claimed as the exact CPU scores above.

Original SHA256, derived SHA256, respectively:

- red_apple.png: `d4a7d9c025a0606b8ac1b79b3685b82e09990ea6c2a200932b479f95d7c8ff8f` → `dedf5eca3315107596ffa1e2b39155eb3a44a96c423c8b65a18563c11ed7e3e0`
- green_apple.png: `d9f20ff03819374556a6f34d9cf8865c753393d42611a3e4555572c402516e6a` → `b28d3bbd5596229660a2585faffe1859814d6a3018651d0c3f1e9d3802aaabe4`
- sofa1.png: `32ef85e045ff48d56192f5d713b9f5a8af171f02d3b4344da03e78ee40cf0713` → `dd8aba6acd24a388ea758cea726a4f8a39c2f0ef483873759e9184be287a1f8a`
- sofa2.png: `e35b9b0403ee4257e79d42a8754c6416575446213e6954317115e24adb618d86` → `ca292247f075a3ec0cf4da7070331f9b6aecfeb8d98a32914cc1f87e07eef123`

## Selected native-turn routing (v2)

The separate **Ask Zeref about this estimate** button arms one fresh local
classification and asks a single explicit question through the normal native
Talk path. An explicit tap may wake the verified cached mouth after the
classifier releases its exclusive slot. If the model takes too long to load,
consent is revoked, page hides, or 15-second source age is exceeded, the
selected estimate is unavailable; no fabricated object answer is generated.
One-shot take clears the category state. The normal reply is written by
Zeref's own pinned weights and may contain a mistaken estimate. No extra
cloud/borrowed teacher request, no additional independent thought or idle
study, no new cond62 slot or standalone Hebbian write. Existing ordinary
local conversation memory may contain her generated reply; the raw frame,
category estimate and score themselves are not separately persisted or sent
to a teacher, and there is no automatic public curriculum admission.

The native grounding section says ESTIMATE and uncertainty, not MEASURED
object or identity. Prompt assembly tests correct, swapped, absent, stale,
invalid and unrelated questions and context budget. The real browser fixture
checks selected state using the same public apple image through a local media
stream, explicit choice, one-use consumption and revocation. This is not a
physical-device or semantic accuracy measurement; native correct-vs-swapped
free-generation evaluation is still required.
