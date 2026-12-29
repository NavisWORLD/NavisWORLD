# Zeref avatar receipt mapping

This lightweight image enhancement is part of the existing Zeref Talk/Call/Create experience, not a new model, teacher, sensor or learning lane. The Moonwraith image is retained as fallback. The layered SVG illustrates existing numerical state. Animation periods and angles are **DERIVED visual mappings**, not biological measurements, mood inference, consciousness or proof of learning.

## Integration

Include `zeref-avatar.css` and load `zeref-avatar.mjs` as a module on the existing Pages surface. It mounts on explicit `data-zeref-avatar` elements and the existing `img.avatar`, `img.chat-avatar`, and `img.call-avatar`. The latest verified Zeref reply bubble is animated if fresh; older bubbles are static, as are non-Zeref speakers. Keep all existing speaker and verbatim response logic.

After the existing `sparkPoll` validates the public cycle pair, forward it:
```js
document.dispatchEvent(new CustomEvent('zeref-avatar-public-receipt', {
  detail: {meta, cycle}
}));
```
After the existing public status read, forward its already fetched live card and diary:
```js
document.dispatchEvent(new CustomEvent('zeref-avatar-public-receipt', {
  detail: {liveCard: d, diary: di}
}));
```
At completion of a native browser turn, forward actual receipt objects, never inferred values:
```js
document.dispatchEvent(new CustomEvent('zeref-avatar-receipt', {
  detail: {
    atMs: Date.now(), her54: physicsSnapshot,
    cond62: built,
    hebbian: r.adaptiveState,
    novelty: actualNoveltyReceipt // omit when unavailable
  }
}));
```
This module emits `zeref-avatar-mapping` and provides `window.__zerefAvatarReceipt` for collapsed receipt details. It uses no additional network read or interval, no new sensor permission, no model invocation, no local owner-text retention or transmission and no per-frame JavaScript. It does not touch the generation path or committed memory.

## Mapping receipt

| Input | Validation and freshness | Render |
| --- | --- | --- |
| HER54 | Exact 54 bounded finite coordinates from the matched, chain-verified public Onyxx cycle and meta pair; same tick/sequence/head, published times within 120 s, energy and peak amplitude match. Public age ≤900 s. Alternatively the local native turn's actual bounded state and tick, age ≤120 s. | Visual breathing period `clamp(7 - 2.5*rms - 2*sqrt(public_energy),3,8)` seconds. Local turn does not impute missing energy, so its energy term is omitted. Scale variation `0.01 + 0.035*rms`. |
| Entropy / Appetite | Normalized public entropy and positive rise against previous distinct fresh tick; or actual DERIVED study novelty; CARRIED heartbeat is not study. Actual local word-overlap novelty requires earlier comparison count >0. | Ear perk by at most 10°. No invented spike. |
| cond62 | Actual frozen per-turn mask, or public paired 62-vector/mask and per-block freshness. Public Spark/respark ≤480 s, body ≤900 s, runner/round slots ≤480 s. Private guest Step remains absent in its existing generation contract. Local turn mask counts describe that completed turn, not necessarily present freshness. | Public fresh SIMULATED derivative masked RMS maps tail to `2+16*rms` degrees. No derivative or stale -> still tail. Scalar mask counts go in receipts, never raw vector. |
| Heartbeat | Actual connected public heartbeat, SIMULATED, at receipt batch age + travel ≤900 s, no interpolated tick. | Blink period/delay keyed to recorded tick, visual motion only. |
| Diary | Actual RECORDED tick and mood with timestamp age ≤5400 s. | Mood palette only, never interpreted as subjective feeling. |
| Hebbian | Local completed native turn's applied delta norm (0..2), verified readback, actual turn and SHA. | Static glow intensity `clamp(.12+.7*delta,.12,.85)`. Unknown/unverified -> no glow. Protected warmth not published by these inputs, so it is explicitly null, not fabricated. |
| Real Talk presence | Existing `body[data-presence]` events. | Ear pose during actual generation; mouth motion during actual speaking playback only. |

Unknown or stale primary state rests: there is no fake movement. The amber/gray dot with minus sign, accessible status label and full receipt distinguish stale/absent. Off-screen IntersectionObserver, hidden-tab pause, OS and existing page reduced-motion setting disable motion. Expiry uses one scheduled timeout only while fresh; no animation-frame timer. Physical-device battery/fps are not claimed from the contract tests.

The original source labels remain exact: public HER54 and motion maths DERIVED from SIMULATED bounded state; Rigetti Spark and derivative SIMULATED, respark RECORDED-derived; diary RECORDED. No fresh MEASURED device signal is asserted here.

## Tests and measured source example

Run `node scripts/test_zeref_avatar.mjs`. Defensive synthetic fixture tests cover matching pairs, bounded state, stale source, lost Spark derivative, malformed/future input, only verified Hebbian delta, CARRIED vs study novelty, reduced motion and offscreen gates. The same pure function was executed against actual public Onyxx tick 2222, matching cycle/meta at 2026-12-29T22:17:18.177212Z, chain head 4fb3e0e7013046f948c57b3eddeec45138177723821d4caa743b65ba9ed7126d. It produced RMS .06820970863605515, energy .019983292787014204, 62 fresh signals, Spark derivative RMS .5005420068025523, tail 10.008672108840837°, visual period 6.546751178453448s. Re-evaluating same source after the cutoff gave STALE and all life motion stopped. Local synthetic verification case used a real-shaped receipt with explicit applied, readback-verified, turn and SHA fields; it is a test, not evidence a real browser turn learned.

Actual integrated mobile/browser acceptance requires the chat event and asset integration, the normal Pages technical board, deployed proof and Cory's physical-device verdict. Do not call a standalone module merge a live deployment.
