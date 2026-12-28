// One shared cond62 builder contract, JavaScript mirror of
// beastbox/cond62.py in The-beast-box- repo. Same inputs give a
// bit-identical float32 vector on browser Talk, server Talk, guest,
// Onyxx/live-math, and training.
//
// Slots 0-11 dyn12, 12-17 declared semantics (contract
// beastbox-cond62-slots12-17/v1), 18-29 spark state SIMULATED,
// 30-41 spark derivative SIMULATED, 42-53 respark RECORDED-derived,
// 54-61 step. Slots 12-17 are HER54 body DERIVED on the browser
// and owner/onyxx HER54 routes and routed band DERIVED on the
// owner routed route; the guest and training routes are the
// quantum band exception, SIMULATED, never HER54 body. Every slot
// carries a present mask: a legitimate present zero (mask true,
// value 0) is distinct from an absent or stale zero (mask false,
// value exactly 0, presence ABSENT or STALE). Freshness ages at
// use time from an injected nowMs so tests are deterministic.
// Canonical bounds: dyn12 and slots 12-17 900 s, spark 480 s,
// step runner and round 480 s.

export const COND62_SCHEMA = 'beastbox-cond62/v1';
export const COND62_WIDTH = 62;
export const HER54_BODY_SUMMARY_CONTRACT = 'beastbox-her54-body-summary/v1';
const HER54_BODY_SUMMARY_SOURCES = new Set([
  'owner:onyxx_her54_output_condition54_12_17',
  'browser:local_her54_runtime_body_12_17',
  'training:recorded_her54_body_12_17',
]);
export const SLOTS_12_17_SEMANTICS_CONTRACT =
  'beastbox-cond62-slots12-17/v1';
export const SLOTS_12_17_SEMANTICS = Object.freeze([
  'quantum_band_simulated', 'routed_band_derived',
  'her54_body_derived', 'absent',
]);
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
// Exact coordinate selector for the named HER54 readout. Legacy routed
// bands are not silently relabelled; the guest has no private body input.
export function her54BodySummary(condition54, { age_s, source, mask54 = null } = {}) {
  if (!HER54_BODY_SUMMARY_SOURCES.has(source)) throw new Error('HER54 body summary source not authorized');
  let values = finiteList(condition54, 54);
  let mask = maskList(mask54, 54);
  if (!values || !mask || values.some(v => Math.abs(v) > 1)) { values = null; mask = null; }
  return {
    values: values ? values.slice(12, 18) : null,
    mask: mask ? mask.slice(12, 18) : null,
    age_s, source, label: 'DERIVED (HER54 body state)', semantics: 'her54_body_derived',
    body_summary_contract: HER54_BODY_SUMMARY_CONTRACT,
    body_summary_state_sha256: values ? vectorSha256(values) : null,
  };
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

// Synchronous pure JS SHA-256 over little-endian float32 bytes.
// DataView.setFloat32 with littleEndian true matches Python
// struct.pack('<f', value) per slot, including negative zero,
// whose sign bit setFloat32 preserves. Exported for parity tests
// against beastbox cond62 vector_sha256.
const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

export function vectorSha256(vector) {
  const bytes = new Uint8Array(vector.length * 4);
  const view = new DataView(bytes.buffer);
  vector.forEach((value, i) => {
    view.setFloat32(i * 4, value, true);
  });
  const bitLength = bytes.length * 8;
  const paddedLength = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLength);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const paddedView = new DataView(padded.buffer);
  paddedView.setUint32(paddedLength - 4, bitLength >>> 0, false);
  paddedView.setUint32(paddedLength - 8, Math.floor(bitLength / 4294967296), false);
  const h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const w = new Array(64).fill(0);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let chunk = 0; chunk < paddedLength; chunk += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = paddedView.getUint32(chunk + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const sum1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const choose = (e & f) ^ (~e & g);
      const temp1 = (hh + sum1 + choose + SHA256_K[i] + w[i]) >>> 0;
      const sum0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const majority = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (sum0 + majority) >>> 0;
      hh = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0;
    h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0;
    h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + hh) >>> 0;
  }
  return h.map((x) => x.toString(16).padStart(8, '0')).join('');
}

// Slots 12-17 semantics contract beastbox-cond62-slots12-17/v1.
// The declared semantics must pair with scope and source, and
// with the label prefix when a label is supplied. Validation
// runs before freshness and fails closed with exact zeros and
// mask false; it never raises. Guest provenance violations
// still raise in buildCond62 before this runs. The absent
// semantics is only for no body values and never masks true.
const SLOTS_12_17_LABEL_PREFIX = {
  quantum_band_simulated: 'SIMULATED',
  routed_band_derived: 'DERIVED',
  her54_body_derived: 'DERIVED',
};
const SLOTS_12_17_PAIRINGS = [
  { scopes: ['training'], source: 'training:routed_quantum_band_12_17',
    semantics: 'quantum_band_simulated' },
  { scopes: ['training'], source: 'training:recorded_her54_body_12_17',
    semantics: 'her54_body_derived' },
  { scopes: ['guest'], source: 'guest:routed_quantum_band',
    producer: 'routed_quantum_band', semantics: 'quantum_band_simulated' },
  { scopes: ['owner'], source: 'owner:routed_band_12_17',
    semantics: 'routed_band_derived' },
  { scopes: ['owner', 'onyxx'],
    source: 'owner:onyxx_her54_output_condition54_12_17',
    semantics: 'her54_body_derived' },
  { scopes: ['browser'], source: 'browser:local_her54_runtime_body_12_17',
    semantics: 'her54_body_derived' },
];

function slots1217Part(scope, block, staleAfterS) {
  const zero = (presence, semantics, reason, source, label, ageS) => ({
    values: Array(6).fill(0), mask: Array(6).fill(false),
    presence, semantics, reason, source, label, ageS });
  if (!block || typeof block !== 'object') {
    return zero('ABSENT', 'absent', 'block absent', 'NONE', null, null);
  }
  const source = String(block.source || 'unnamed');
  const label = block.label ?? null;
  const ageS = ageOf(block.age_s ?? block.age_seconds);
  const declared = typeof block.semantics === 'string' && block.semantics
    ? block.semantics : null;
  const hasValues = block.values !== null && block.values !== undefined;
  if (!hasValues && (declared === null || declared === 'absent')) {
    return zero('ABSENT', 'absent', 'block values absent', source, label, ageS);
  }
  const known = declared !== null
    && Object.prototype.hasOwnProperty.call(SLOTS_12_17_LABEL_PREFIX, declared);
  if (!known && declared !== 'absent') {
    return zero('INVALID', declared ?? 'unknown',
      'slots_12_17_semantics_unknown', source, label, ageS);
  }
  if (declared === 'absent') {
    return zero('INVALID', 'absent',
      'slots_12_17_semantics_mismatch', source, label, ageS);
  }
  const pairing = SLOTS_12_17_PAIRINGS.find((p) => p.scopes.includes(scope)
    && p.source === source && p.semantics === declared);
  const producerOk = !pairing || !pairing.producer || !block.provenance
    || block.provenance.producer === pairing.producer;
  const labelOk = label === null || (typeof label === 'string'
    && label.startsWith(SLOTS_12_17_LABEL_PREFIX[declared]));
  if (!pairing || !producerOk || !labelOk) {
    return zero('INVALID', declared,
      'slots_12_17_semantics_mismatch', source, label, ageS);
  }
  if (!hasValues) {
    return zero('ABSENT', declared, 'block values absent', source, label, ageS);
  }
  return { ...simpleBlock(block, 6, staleAfterS), semantics: declared };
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
    ageS = nowS - tickEpoch;
    if (ageS < 0) return absent('INVALID', ageS, source, 'spark tick ahead of consumer clock', tick);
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
export function guestBlock({ values, age_s, producer, label = null,
    mask = null, semantics = null } = {}) {
  if (!PUBLIC_GUEST_PRODUCERS.has(producer)) {
    throw new Error('guest producer ' + JSON.stringify(producer ?? null)
      + ' is not on the public allowlist');
  }
  const provenance = { data_scope: 'guest', private_signals: false,
    producer, authorization: 'public_route_no_private_store' };
  guestProvenanceBrand.add(provenance);
  return { values, mask, age_s, source: 'guest:' + producer, label,
    semantics, provenance };
}

// Build the cond62 vector, present mask, and receipt. nowMs is
// injected epoch milliseconds; deterministic in tests.
export function buildCond62({ scope, nowMs = null, dyn12 = null,
    her54Body = null, spark = null, step = null, bodySummaryOnly = false } = {}) {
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
  const bodySummaryDeclared = her54Body?.body_summary_contract === HER54_BODY_SUMMARY_CONTRACT
    && HER54_BODY_SUMMARY_SOURCES.has(her54Body.source);
  if (bodySummaryOnly && !bodySummaryDeclared) her54Body = null;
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

  let slots1217Semantics = 'absent';
  for (const [name, start, width, label, bound, block] of [
    ['dyn12', 0, 12, 'DERIVED', DYN12_STALE_AFTER_S, dyn12],
    ['her54_body', 12, 6, 'DERIVED', HER54_BODY_STALE_AFTER_S, her54Body],
  ]) {
    const part = name === 'her54_body'
      ? slots1217Part(scope, block, bound)
      : simpleBlock(block, width, bound);
    place(start, part.values, part.mask, part.presence);
    const receiptLabel = name === 'her54_body'
      ? part.label || SLOTS_12_17_LABEL_PREFIX[part.semantics] || null
      : part.label || label;
    blocks[name] = blockReceipt(start, width, receiptLabel, part.source,
      part.presence, part.mask, vector.slice(start, start + width),
      part.ageS, bound, part.reason);
    if (name === 'her54_body') {
      slots1217Semantics = part.semantics;
      blocks[name].semantics = part.semantics;
    }
  }

  const bodyBlock = blocks.her54_body;
  let bodySummaryStatus = 'absent';
  if (bodySummaryDeclared && bodyBlock.presence !== 'INVALID') {
    bodySummaryStatus = 'canonical_her54_body';
    bodyBlock.body_summary_contract = HER54_BODY_SUMMARY_CONTRACT;
    bodyBlock.body_summary_state_sha256 = her54Body.body_summary_state_sha256;
  } else if (['quantum_band_simulated','routed_band_derived','her54_body_derived'].includes(slots1217Semantics)) {
    bodySummaryStatus = 'legacy_' + slots1217Semantics;
  }
  bodyBlock.body_summary_status = bodySummaryStatus;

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
    vector_sha256: vectorSha256(vector),
    slots_12_17_semantics: slots1217Semantics,
    slots_12_17_semantics_contract: SLOTS_12_17_SEMANTICS_CONTRACT,
    body_summary_profile: bodySummaryOnly ? HER54_BODY_SUMMARY_CONTRACT : 'legacy_compatible',
    body_summary_status: bodySummaryStatus,
    blocks,
    label: 'cond62: dyn12 DERIVED, slots 12-17 ' + slots1217Semantics
      + (SLOTS_12_17_LABEL_PREFIX[slots1217Semantics]
        ? ' ' + SLOTS_12_17_LABEL_PREFIX[slots1217Semantics] : '')
      + ', spark state/derivative SIMULATED, respark RECORDED-derived, '
      + 'step DERIVED/RECORDED-derived per slot; absent or stale slots '
      + 'exact zeros with mask false',
  };
  return { vector62: vector, presentMask, slotPresence, receipt };
}
