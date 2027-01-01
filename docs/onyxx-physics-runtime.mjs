// Onyxx Physics-First Runtime
// Deterministic 54-channel HER54 state coordinator for browser
// guest-model adapters. This runtime is HER54 only: step_signal
// slots 54-61 on a condition62 pin are assembled in Talk from the
// published step block (zeref-brain/step-signal.mjs) and never enter
// this recurrence. Core slots 8 (world steps), 9 (diary tick), and
// 10 (pin step) keep their trained tanh scales here; at current
// counters slots 8 and 10 sit near zero by that scale, which is
// exactly why the step counters also ride their own log-scaled
// slots 54-61 instead of being read out of HER54.
// Transformers.js receives a compact state context in its prompt. This adapter
// does not claim to inject tensors into model weights or ONNX internals.

import {checkedBodyFeedback} from './zeref-bio/private-body-feedback.mjs?v=1';

function finite(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function bounded(value, scale) {
  return finite(value) ? Math.tanh(value / scale) : null;
}

// Fresh device producers already normalize luma, motion and RMS to [0,1].
// Only the explicitly MEASURED numeric contract changes scale. Legacy or
// unlabelled callers retain their existing path, and out-of-range measured
// values are absent rather than clipped into a fabricated measurement.
function observedUnit(block, key, legacyScale) {
  const value=block?.[key];
  if(block?.label!=='MEASURED')return bounded(value,legacyScale);
  return finite(value)&&value>=0&&value<=1?Math.tanh(value):null;
}

function hashFeatures(value, count) {
  const bytes = new TextEncoder().encode(String(value || ''));
  if (!bytes.length) return Array(count).fill(null);
  const out = [];
  let hash = 0x811c9dc5;
  for (let i = 0; i < count; i++) {
    for (let j = 0; j < bytes.length; j++) {
      hash ^= bytes[(j + i) % bytes.length];
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    out.push((hash / 4294967296) * 2 - 1);
  }
  return out;
}

function projectObservation(observation, message) {
  const o = observation || {};
  const ledger = o.ledger || {};
  const receipt = o.receipt || {};
  const card = o.card || {};
  const senses = o.senses || {};
  const sight = senses.sight || {};
  const sound = senses.sound || {};
  const messageBias = finite(o.messageBias) ? o.messageBias : null;

  const core = [
    bounded(ledger.gain, 10),
    bounded(o.rho, 2),
    bounded(ledger.condition54Max ?? receipt.condition54Max, 10),
    bounded(ledger.condition54Rms, 10),
    bounded(receipt.energyDelta, 2),
    bounded(receipt.breathing, 2),
    bounded(receipt.h54, 10),
    bounded(receipt.h8, 10),
    finite(o.sparkStep) ? Math.tanh(o.sparkStep / 1000000) : null,
    finite(card.diaryTick) ? Math.tanh(card.diaryTick / 10000) : null,
    finite(card.pinStep) ? Math.tanh(card.pinStep / 1000000) : null,
    messageBias,
  ];

  // Add bounded virtual feedback to the existing scalar internal bias
  // before the sine. Never assign simulated motion to a device coordinate.
  if (o.body?.schema === 'cst-call-body/v1' && o.body.label === 'SIMULATED' &&
      finite(o.bodyBias) && Math.abs(o.bodyBias) <= .35) {
    core[11] = Math.max(-1,Math.min(1,(messageBias ?? 0) + o.bodyBias));
  }
  // Explicit local body estimate modulates the existing bounded scalar bias only.
  const privateBody=checkedBodyFeedback(o.privateBody);
  if(privateBody)core[11]=Math.max(-1,Math.min(1,(core[11]??0)+privateBody.drive));
  // The local v1 selector attaches explicit frame evidence. Keep legacy
  // unlabeled callers unchanged, but undefined hue, first-frame motion,
  // stationary centroid and undetected pitch are not new observations.
  const hasFrameEvidence = sight.label === 'MEASURED' && Object.hasOwn(sight,'motionObserved');
  const hueKnown = !hasFrameEvidence || (finite(sight.saturation) && sight.saturation >= .15);
  const motionKnown = !hasFrameEvidence || sight.motionObserved === true;
  const centroidKnown = !hasFrameEvidence || (motionKnown && sight.motion > 0);
  const pitchKnown = sound.label !== 'MEASURED' || (finite(sound.pitchHz) && sound.pitchHz > 0);
  const senseValues = [
    observedUnit(sight, "brightness", 255),
    hueKnown ? bounded(sight.hue, 360) : null,
    motionKnown ? observedUnit(sight, "motion", 10) : null,
    centroidKnown ? bounded(sight.gazeX, 1) : null,
    centroidKnown ? bounded(sight.gazeY, 1) : null,
    observedUnit(sound, "loudness", 255),
    pitchKnown ? bounded(sound.pitchHz, 4000) : null,
  ];
  const textFeatures = hashFeatures(message, 35);
  return [...core, ...senseValues, ...textFeatures];
}

export function createOnyxxRuntime(options = {}) {
  const identity = options.identity || 'bb-deada969';
  const initial = Array.isArray(options.initialState) && options.initialState.length === 54
    ? options.initialState.slice()
    : Array(54).fill(null);
  let state = initial.map((v) => finite(v) ? Math.max(-1, Math.min(1, v)) : null);
  let tick = 0;
  let gain = finite(options.gain) ? options.gain : 1;

  function setGain(next) {
    if (finite(next) && next >= 0) gain = next;
  }

  function advance(input) {
    const next = state.slice();
    for (let i = 0; i < 54; i++) {
      if (!finite(input[i])) continue;
      const previous = finite(state[i]) ? state[i] : 0;
      next[i] = Math.sin(gain * previous + input[i]);
    }
    state = next;
    tick += 1;
    return snapshot();
  }

  function observe(observation, message) {
    const projected = projectObservation(observation, message);
    if (observation && finite(observation.ledger && observation.ledger.gain)) {
      setGain(observation.ledger.gain);
    }
    return advance(projected);
  }

  // Visible idle microstep: reuse the existing bounded recurrence with a
  // zero drive on already observed coordinates when their source is absent.
  // Unobserved coordinates remain null, and no text/token feature is made up.
  // This is a DERIVED state update, not a native model invocation or weight write.
  function advanceMicro(observation = {}) {
    const projected = projectObservation({ ...observation, messageBias: null }, '');
    const privateBodyDelta=checkedBodyFeedback(observation.privateBody)?(projected[11]??0)-(projectObservation({...observation,privateBody:null,messageBias:null},'')[11]??0):null;
    const inputMask = projected.map(finite);
    const previousMask = state.map(finite);
    if (finite(observation.ledger?.gain)) setGain(observation.ledger.gain);
    const before = state.slice();
    state = before.map((v, i) => {
      if (!previousMask[i] && !inputMask[i]) return null;
      return Math.sin(gain * (previousMask[i] ? v : 0) + (inputMask[i] ? projected[i] : 0));
    });
    tick += 1;
    return { snapshot: snapshot(), inputMask, previousMask,...(privateBodyDelta===null?{}:{privateBodyDelta}),
      computedChannels: state.filter(finite).length,
      deltaL2: Math.sqrt(state.reduce((sum, v, i) => sum + (finite(v) ? (v - (previousMask[i] ? before[i] : 0)) ** 2 : 0), 0)) };
  }

  function feedback(text) {
    const features = hashFeatures(text, 42);
    const input = Array(54).fill(null);
    for (let i = 0; i < 42; i++) input[i + 12] = features[i];
    return advance(input);
  }

  // A generated token is fed back through all 54 channels before the next decode step.
  // The token piece is encoded deterministically; this advances state, not model weights.
  function feedbackToken(tokenText) {
    return advance(hashFeatures(tokenText, 54));
  }

  function restore(saved) {
    if (!saved || saved.identity !== identity || saved.dimensions !== 54
      || !Array.isArray(saved.state) || saved.state.length !== 54) return false;
    state = saved.state.map((v) => finite(v) ? Math.max(-1, Math.min(1, v)) : null);
    tick = Number.isInteger(saved.tick) && saved.tick >= 0 ? saved.tick : 0;
    if (finite(saved.gain) && saved.gain >= 0) gain = saved.gain;
    return true;
  }

  function snapshot() {
    return {
      identity,
      tick,
      gain,
      dimensions: 54,
      coreDimensions: 12,
      expansionDimensions: 42,
      state: state.slice(),
      observed: state.filter(finite).length,
      conditioning: 'prompt',
    };
  }

  function context() {
    const s = snapshot();
    const vector = s.state.map((v) => finite(v) ? v.toFixed(4) : '_').join(',');
    return 'Onyxx runtime: identity ' + identity + ', tick ' + tick
      + ', HER54 state [12D core | 42D expansion], observed ' + s.observed
      + '/54 channels, recurrence N_next = sin(p*N + input), p=' + gain
      + '. Adapter mode: prompt-conditioned; no model weights changed. State=' + vector;
  }

  return Object.freeze({ observe, feedback, feedbackToken, advanceMicro, snapshot, context, setGain, restore });
}

export { projectObservation };
