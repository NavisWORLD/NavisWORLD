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
