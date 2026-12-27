// One shared cond62 builder contract, JavaScript mirror of
// beastbox/cond62.py in The-beast-box- repo. Same inputs give a
// bit-identical float32 vector on browser Talk, server Talk, guest,
// Onyxx/live-math, and training.
//
// Slots 0-11 dyn12, 12-17 HER54 body, 18-29 spark state SIMULATED,
// 30-41 spark derivative SIMULATED, 42-53 respark RECORDED-derived,
// 54-61 step. Every slot carries a present mask: a legitimate
// present zero (mask true, value 0) is distinct from an absent or
// stale zero (mask false, value exactly 0, presence ABSENT or
// STALE). Freshness ages at use time from an injected nowMs so
// tests are deterministic. Canonical bounds: dyn12 and HER54 body
// 900 s, spark 480 s, step runner and round 480 s.

export const COND62_SCHEMA = 'beastbox-cond62/v1';
export const COND62_WIDTH = 62;
export const DYN12_STALE_AFTER_S = 900;
export const HER54_BODY_STALE_AFTER_S = 900;
export const SPARK_PRODUCER_STALE_AFTER_S = 180;
export const SPARK_TRANSPORT_SLACK_S = 300;
// Consumer bound: producer bound plus transport slack for the 300
// to 600 s Onyxx meta cadence, the bound browser Talk already
// contracted. Age always receipted; past 480 s exact zeros mask
// false labelled STALE, every route.
export const SPARK_STALE_AFTER_S =
  SPARK_PRODUCER_STALE_AFTER_S + SPARK_TRANSPORT_SLACK_S;
export const STEP_RUNNER_STALE_AFTER_S = 480;
export const STEP_ROUND_STALE_AFTER_S = 480;

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const f32 = (v) => Math.fround(Math.max(-1, Math.min(1, v)));

function finiteList(values, width) {
  if (!Array.isArray(values) || values.length !== width) return null;
  if (!values.every(finite)) return null;
  return values.map(Number);
}
function maskList(mask, width) {
  if (mask === null || mask === undefined) return Array(width).fill(true);
  if (!Array.isArray(mask) || mask.length !== width) return null;
  if (!mask.every((v) => typeof v === 'boolean')) return null;
  return [...mask];
}
function ageOf(v) {
  return finite(v) && v >= 0 ? Number(v) : null;
}
export function parseEpochSeconds(value) {
  if (finite(value)) return Number(value);
  if (typeof value === 'string' && value) {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms / 1000 : null;
  }
  return null;
}

function blockReceipt(start, width, label, source, presence, mask, values, ageS, staleAfterS, reason) {
  const r = {
    slots: start + '-' + (start + width - 1),
    presence,
    applied: mask.some(Boolean),
    mask: [...mask],
    source,
    label,
    age_seconds: ageS,
    stale_after_s: staleAfterS,
    norm: Math.round(Math.sqrt(values.reduce((a, v) => a + v * v, 0)) * 1e6) / 1e6,
    nonzero: values.filter((v) => v !== 0).length,
    present_count: mask.filter(Boolean).length,
  };
  if (reason) r.reason = reason;
  return r;
}

function simpleBlock(block, width, staleAfterS) {
  if (!block || typeof block !== 'object') {
    return { values: Array(width).fill(0), mask: Array(width).fill(false),
      presence: 'ABSENT', ageS: null, source: 'NONE', label: null, reason: 'block absent' };
  }
  const source = String(block.source || 'unnamed');
  const label = block.label ?? null;
  const ageS = ageOf(block.age_s ?? block.age_seconds);
  if (block.values === null || block.values === undefined) {
    return { values: Array(width).fill(0), mask: Array(width).fill(false),
      presence: 'ABSENT', ageS, source, label, reason: 'block values absent' };
  }
  const values = finiteList(block.values, width);
  const mask = maskList(block.mask, width);
  if (!values || !mask) {
    return { values: Array(width).fill(0), mask: Array(width).fill(false),
      presence: 'INVALID', ageS, source, label, reason: 'values or mask malformed' };
  }
  if (ageS === null) {
    return { values: Array(width).fill(0), mask: Array(width).fill(false),
      presence: 'ABSENT', ageS: null, source, label,
      reason: 'age unprovable; never held as fresh' };
  }
  if (staleAfterS !== null && ageS > staleAfterS) {
    return { values: Array(width).fill(0), mask: Array(width).fill(false),
      presence: 'STALE', ageS, source, label, reason: 'age exceeds the freshness bound' };
  }
  return { values, mask, presence: mask.some(Boolean) ? 'PRESENT' : 'ABSENT',
    ageS, source, label, reason: null };
}

function sparkParts(block, nowS) {
  const absent = (presence, ageS, source, reason, tick) => ({
    values: Array(36).fill(0), mask: Array(36).fill(false),
    presence, ageS, source, reason, tick: tick ?? null });
  if (!block || typeof block !== 'object') return absent('ABSENT', null, 'NONE', 'spark block absent');
  const source = String(block.source || 'spark_signal_block');
  const values = finiteList(block.vector36 ?? block.values, 36);
  const mask = maskList(block.mask36 ?? block.mask, 36);
  const tick = block.tick ?? null;
  if (!values || !mask) return absent('INVALID', null, source, 'vector36 or mask36 malformed', tick);
  if (block.applied !== true || ['ABSENT', 'STALE', 'INVALID'].includes(block.presence)) {
    const presence = ['STALE', 'INVALID'].includes(block.presence) ? block.presence : 'ABSENT';
    return absent(presence, null, source, 'producer block not applied', tick);
  }
  let ageS = null;
  const tickEpoch = parseEpochSeconds(block.tick_at_epoch);
  if (tickEpoch !== null && nowS !== null) {
    ageS = Math.max(0, nowS - tickEpoch);
  } else {
    const baseAge = ageOf(block.tick_age_seconds ?? block.age_seconds);
    const published = parseEpochSeconds(block.generated_at_epoch ?? block.generated_at_utc);
    if (baseAge !== null && published !== null && nowS !== null) {
      ageS = baseAge + Math.max(0, nowS - published);
    } else if (baseAge !== null && block.age_is_at_use === true) {
      ageS = baseAge;
    }
  }
  if (ageS === null) return absent('STALE', null, source, 'spark age unprovable; fail closed stale', tick);
  if (ageS > SPARK_STALE_AFTER_S) return absent('STALE', ageS, source, 'spark tick age exceeds the freshness bound', tick);
  return { values, mask, presence: 'PRESENT', ageS, source, reason: null, tick };
}

function stepParts(block, nowS) {
  const empty = (presence, source, reason) => ({
    values: Array(8).fill(0), mask: Array(8).fill(false),
    slotPresence: Array(8).fill(presence), slotAges: Array(8).fill(null),
    source, reason, counters: null, runnerAgeS: null, blockAgeS: null });
  if (!block || typeof block !== 'object') return empty('ABSENT', 'NONE', 'step block absent');
  const source = String(block.source || 'step_signal_block');
  const values = finiteList(block.vector8 ?? block.values, 8);
  const mask = maskList(block.mask8 ?? block.mask, 8);
  if (!values || !mask) return empty('INVALID', source, 'vector8 or mask8 malformed');
  let producerPresence = block.slot_presence;
  if (!Array.isArray(producerPresence) || producerPresence.length !== 8
      || !producerPresence.every((v) => typeof v === 'string')) {
    producerPresence = mask.map((m) => (m ? 'PRESENT' : 'ABSENT'));
  }
  let blockAgeS = ageOf(block.age_seconds ?? block.age_s);
  const published = parseEpochSeconds(block.generated_at_epoch ?? block.generated_at_utc);
  if (published !== null && nowS !== null) {
    const elapsed = Math.max(0, nowS - published);
    blockAgeS = blockAgeS === null ? elapsed : blockAgeS + elapsed;
  }
  if (blockAgeS === null) blockAgeS = ageOf(block.generated_age_seconds);
  let runnerAgeS = ageOf(block.runner_age_seconds);
  if (runnerAgeS !== null && blockAgeS !== null) runnerAgeS += blockAgeS;
  const slotAges = Array(8).fill(blockAgeS);
  for (const i of [2, 3, 4]) slotAges[i] = runnerAgeS;
  const outValues = Array(8).fill(0);
  const outMask = Array(8).fill(false);
  const outPresence = Array(8).fill('ABSENT');
  for (let i = 0; i < 8; i++) {
    if (!mask[i]) { outPresence[i] = producerPresence[i]; continue; }
    if (i >= 2 && i <= 4) {
      if (runnerAgeS === null) { outPresence[i] = 'ABSENT'; continue; }
      if (runnerAgeS > STEP_RUNNER_STALE_AFTER_S) { outPresence[i] = 'STALE'; continue; }
    }
    if (i === 5 || i === 6) {
      if (blockAgeS === null) { outPresence[i] = 'ABSENT'; continue; }
      if (blockAgeS > STEP_ROUND_STALE_AFTER_S) { outPresence[i] = 'STALE'; continue; }
    }
    outValues[i] = values[i];
    outMask[i] = true;
    outPresence[i] = 'PRESENT';
  }
  return { values: outValues, mask: outMask, slotPresence: outPresence,
    slotAges, source, reason: null, counters: block.counters ?? null,
    runnerAgeS, blockAgeS };
}

// Guest isolation by data provenance, not source names. Only
// guestBlock() at a public producer boundary mints branded
// provenance; a hand-made block with a guest-looking source name
// is refused by buildCond62 in guest scope.
const guestProvenanceBrand = new WeakSet();
export const PUBLIC_GUEST_PRODUCERS = new Set([
  'live_routing_public', 'routed_quantum_band', 'guest_routed_d12',
]);
export function guestBlock({ values, age_s, producer, label = null, mask = null } = {}) {
  if (!PUBLIC_GUEST_PRODUCERS.has(producer)) {
    throw new Error('guest producer ' + JSON.stringify(producer ?? null)
      + ' is not on the public allowlist');
  }
  const provenance = { data_scope: 'guest', private_signals: false,
    producer, authorization: 'public_route_no_private_store' };
  guestProvenanceBrand.add(provenance);
  return { values, mask, age_s, source: 'guest:' + producer, label, provenance };
}

// Build the cond62 vector, present mask, and receipt. nowMs is
// injected epoch milliseconds; deterministic in tests.
export function buildCond62({ scope, nowMs = null, dyn12 = null,
    her54Body = null, spark = null, step = null } = {}) {
  if (!['owner', 'guest', 'training', 'onyxx', 'browser'].includes(scope)) {
    throw new Error('unknown cond62 scope ' + JSON.stringify(scope ?? null));
  }
  if (scope === 'guest') {
    for (const [name, block] of [['dyn12', dyn12], ['her54Body', her54Body]]) {
      if (block && typeof block === 'object' && block.values != null) {
        const prov = block.provenance;
        const ok = prov && typeof prov === 'object'
          && guestProvenanceBrand.has(prov)
          && prov.data_scope === 'guest'
          && prov.private_signals === false
          && PUBLIC_GUEST_PRODUCERS.has(prov.producer);
        if (!ok) {
          throw new Error('guest cond62 ' + name + ' lacks public data '
            + 'provenance; source names do not authorize guest data and '
            + 'owner signals never enter a guest vector');
        }
      }
    }
  }
  const nowS = finite(nowMs) ? nowMs / 1000 : null;
  const vector = Array(COND62_WIDTH).fill(0);
  const presentMask = Array(COND62_WIDTH).fill(false);
  const slotPresence = Array(COND62_WIDTH).fill('ABSENT');
  const blocks = {};
  const place = (start, values, mask, presence) => {
    values.forEach((value, i) => {
      const slot = start + i;
      presentMask[slot] = Boolean(mask[i]);
      slotPresence[slot] = mask[i] ? presence
        : (['STALE', 'INVALID'].includes(presence) ? presence : 'ABSENT');
      vector[slot] = mask[i] ? f32(value) : 0;
    });
  };

  for (const [name, start, width, label, bound, block] of [
    ['dyn12', 0, 12, 'DERIVED', DYN12_STALE_AFTER_S, dyn12],
    ['her54_body', 12, 6, 'DERIVED', HER54_BODY_STALE_AFTER_S, her54Body],
  ]) {
    const part = simpleBlock(block, width, bound);
    place(start, part.values, part.mask, part.presence);
    blocks[name] = blockReceipt(start, width, part.label || label, part.source,
      part.presence, part.mask, vector.slice(start, start + width),
      part.ageS, bound, part.reason);
  }

  const sparkPart = sparkParts(spark, nowS);
  for (const [offset, name, label] of [
    [0, 'spark_state', 'SIMULATED'],
    [12, 'spark_derivative', 'SIMULATED'],
    [24, 'respark', 'RECORDED-derived'],
  ]) {
    const subValues = sparkPart.values.slice(offset, offset + 12);
    const subMask = sparkPart.mask.slice(offset, offset + 12);
    const subPresence = subMask.some(Boolean) ? sparkPart.presence
      : (['STALE', 'INVALID'].includes(sparkPart.presence) ? sparkPart.presence : 'ABSENT');
    place(18 + offset, subValues, subMask, subPresence);
    const receipt = blockReceipt(18 + offset, 12, label, sparkPart.source,
      subPresence, subMask, vector.slice(18 + offset, 30 + offset),
      sparkPart.ageS, SPARK_STALE_AFTER_S, sparkPart.reason);
    receipt.tick = sparkPart.tick;
    blocks[name] = receipt;
  }

  const stepPart = stepParts(step, nowS);
  stepPart.values.forEach((value, i) => {
    place(54 + i, [value], [stepPart.mask[i]], stepPart.slotPresence[i]);
  });
  const stepPresence = stepPart.mask.every(Boolean) ? 'PRESENT'
    : stepPart.mask.some(Boolean) ? 'PARTIAL' : stepPart.slotPresence[0];
  const stepReceipt = blockReceipt(54, 8, 'DERIVED/RECORDED-derived per slot',
    stepPart.source, stepPresence, stepPart.mask, vector.slice(54, 62),
    stepPart.blockAgeS, null, stepPart.reason);
  stepReceipt.slot_names = ['pin_step', 'cycle', 'runner_t', 'runner_phase_sin',
    'runner_phase_cos', 'round_phase_sin', 'round_phase_cos', 'lessons'];
  stepReceipt.labels = stepReceipt.slot_labels = ['DERIVED', 'DERIVED', 'RECORDED-derived',
    'RECORDED-derived', 'RECORDED-derived', 'DERIVED', 'DERIVED', 'DERIVED'];
  stepReceipt.slot_presence = stepPart.slotPresence;
  stepReceipt.slot_ages_seconds = stepPart.slotAges;
  stepReceipt.runner_age_seconds = stepPart.runnerAgeS;
  stepReceipt.runner_stale_after_s = STEP_RUNNER_STALE_AFTER_S;
  stepReceipt.round_stale_after_s = STEP_ROUND_STALE_AFTER_S;
  stepReceipt.counters = stepPart.counters;
  blocks.step = stepReceipt;

  const receipt = {
    schema: COND62_SCHEMA,
    scope,
    width: COND62_WIDTH,
    present: presentMask.some(Boolean),
    present_mask: [...presentMask],
    slot_presence: [...slotPresence],
    blocks,
    label: 'cond62: dyn12 DERIVED, HER54 body DERIVED, spark state/derivative '
      + 'SIMULATED, respark RECORDED-derived, step DERIVED/RECORDED-derived '
      + 'per slot; absent or stale slots exact zeros with mask false',
  };
  return { vector62: vector, presentMask, slotPresence, receipt };
}
