// Step signal into condition62 slots 54-61.
//
// Producer contract (Beast lane): the Onyxx meta publishes a
// step_signal block {schema beastbox-step-signal/v1, vector8, mask8,
// counters {pin_step, cycle, runner_t, lessons, applied_in_round},
// labels, generated_at and/or age_seconds, presence}. Talk reads it
// from the same meta fetch sparkPoll already makes; no new polling.
//
// Slot map and labels are canonical here and never upgraded from the
// block's own label strings:
//   54 pin_step_log        DERIVED            tanh(log10(pin_step/14000))
//   55 cycle_log           DERIVED            tanh(log10(cycle/10))
//   56 runner_t_log        RECORDED-derived   tanh((log10(runner_t)-9)/2)
//   57 runner_phase_sin    RECORDED-derived   0.5 sin(2pi (t mod 1e6)/1e6)
//   58 runner_phase_cos    RECORDED-derived   0.5 cos(2pi (t mod 1e6)/1e6)
//   59 round_phase_sin     DERIVED            0.5 sin(2pi (applied mod 320)/320)
//   60 round_phase_cos     DERIVED            0.5 cos(2pi (applied mod 320)/320)
//   61 lessons_log         DERIVED            tanh(log10(lessons/1000))
//
// Freshness: runner and round slots (56-60) are fed only while the
// block is at most 480 seconds old, the same threshold as spark
// (producer age plus poll slack). Stale, absent, or invalid feeds
// exact zeros in 56-60 and the receipt says so. Pin, cycle, and
// lessons are slow counters: when the block is absent or stale they
// are computed client-side from the served manifest provenance and
// ledger (or a live card when the caller supplies one), labelled
// DERIVED with the source age shown. Runner t is never faked from a
// display counter. The one other runner source allowed is a HER54
// receipt spark_live_step whose own generated_at stamp is fresh
// inside 480 seconds, labelled RECORDED-derived; round slots stay
// exact zero ABSENT in that path because no applied counter rides it.
import { stepColumnsNote } from './conditioning.mjs?v=step1';

export const STEP_SIGNAL_SCHEMA = 'beastbox-step-signal/v1';
export const STEP_SIGNAL_STALE_AFTER_SECONDS = 480;

export const STEP_SLOT_MAP = Object.freeze([
  Object.freeze({ slot: 54, name: 'pin_step_log', label: 'DERIVED', counter: 'pin_step' }),
  Object.freeze({ slot: 55, name: 'cycle_log', label: 'DERIVED', counter: 'cycle' }),
  Object.freeze({ slot: 56, name: 'runner_t_log', label: 'RECORDED-derived', counter: 'runner_t' }),
  Object.freeze({ slot: 57, name: 'runner_phase_sin', label: 'RECORDED-derived', counter: 'runner_t' }),
  Object.freeze({ slot: 58, name: 'runner_phase_cos', label: 'RECORDED-derived', counter: 'runner_t' }),
  Object.freeze({ slot: 59, name: 'round_phase_sin', label: 'DERIVED', counter: 'applied_in_round' }),
  Object.freeze({ slot: 60, name: 'round_phase_cos', label: 'DERIVED', counter: 'applied_in_round' }),
  Object.freeze({ slot: 61, name: 'lessons_log', label: 'DERIVED', counter: 'lessons' }),
]);

const finite = (value) => typeof value === 'number' && Number.isFinite(value);
const zeros8 = () => Array(8).fill(0);
const noMask = () => Array(8).fill(false);

// The contract transforms. A counter that is missing or out of domain
// leaves its slots masked off (exact zero when fed), never guessed.
// applied_in_round may be 0: phase zero is a real value (sin 0, cos
// 0.5), so its mask is on. Pin, cycle, lessons, and runner_t must be
// positive for their log transforms.
export function stepSignalVectorFromCounters(counters) {
  const c = counters && typeof counters === 'object' ? counters : {};
  const vector8 = zeros8();
  const mask8 = noMask();
  const set = (index, value) => {
    if (finite(value) && Math.abs(value) <= 1) {
      vector8[index] = value;
      mask8[index] = true;
    }
  };
  if (finite(c.pin_step) && c.pin_step > 0) {
    set(0, Math.tanh(Math.log10(c.pin_step / 14000)));
  }
  if (finite(c.cycle) && c.cycle > 0) {
    set(1, Math.tanh(Math.log10(c.cycle / 10)));
  }
  if (finite(c.runner_t) && c.runner_t > 0) {
    set(2, Math.tanh((Math.log10(c.runner_t) - 9) / 2));
    const phase = 2 * Math.PI * ((c.runner_t % 1e6) / 1e6);
    set(3, 0.5 * Math.sin(phase));
    set(4, 0.5 * Math.cos(phase));
  }
  if (finite(c.applied_in_round) && c.applied_in_round >= 0) {
    const phase = 2 * Math.PI * ((c.applied_in_round % 320) / 320);
    set(5, 0.5 * Math.sin(phase));
    set(6, 0.5 * Math.cos(phase));
  }
  if (finite(c.lessons) && c.lessons > 0) {
    set(7, Math.tanh(Math.log10(c.lessons / 1000)));
  }
  return { vector8, mask8 };
}

function sanitizedCounters(counters) {
  const c = counters && typeof counters === 'object' ? counters : {};
  const out = {};
  for (const key of ['pin_step', 'cycle', 'runner_t', 'lessons', 'applied_in_round']) {
    out[key] = finite(c[key]) && c[key] >= 0 ? c[key] : null;
  }
  return out;
}

function stampMs(value) {
  if (finite(value)) return value > 1e12 ? value : value * 1000;
  const parsed = Date.parse(value || '');
  return Number.isFinite(parsed) ? parsed : null;
}

// Age of a published block in seconds, or null when no honest age can
// be computed. age_seconds on the block is its age at publish (the
// spark tick_age_seconds pattern), so time since the publish stamp
// adds to it. Without age_seconds, age is time since generated_at.
// A stamp more than 60 seconds ahead of this device clock is a feed
// or clock mismatch and returns null, which the caller treats stale.
function blockAgeSeconds(block, publishedAtMs, nowMs) {
  const generatedMs = stampMs(block.generated_at ?? block.generated_at_utc
    ?? block.published_at ?? block.published_at_utc);
  const publishMs = finite(publishedAtMs) ? publishedAtMs : generatedMs;
  const declaredAge = finite(block.age_seconds) && block.age_seconds >= 0
    ? block.age_seconds
    : (finite(block.source_age_seconds) && block.source_age_seconds >= 0
      ? block.source_age_seconds : null);
  if (!finite(nowMs)) return null;
  if (publishMs !== null && finite(publishMs)) {
    const elapsed = (nowMs - publishMs) / 1000;
    if (elapsed < -60) return null;
    return (declaredAge ?? 0) + Math.max(0, elapsed);
  }
  return declaredAge;
}

function cycleFromManifest(manifest) {
  const conditioning = manifest && manifest.conditioning;
  if (conditioning && Number.isInteger(conditioning.cycle) && conditioning.cycle > 0) {
    return conditioning.cycle;
  }
  const provenance = manifest && manifest.provenance;
  if (provenance && Number.isInteger(provenance.cycle) && provenance.cycle > 0) {
    return provenance.cycle;
  }
  const tag = provenance && typeof provenance.release_tag === 'string'
    ? provenance.release_tag : '';
  const match = /cycle-(\d+)/.exec(tag);
  return match ? Number(match[1]) : null;
}

// Slow-counter fallback sources, in priority order per counter. The
// served manifest is first for pin and lessons because those slots
// describe the pin actually answering; a live card is the fallback
// and its age is shown either way.
function fallbackCounters(manifest, liveCard, nowMs) {
  const provenance = (manifest && manifest.provenance) || {};
  const conditioning = (manifest && manifest.conditioning) || {};
  const ledger = (manifest && manifest.ledger_accounting) || {};
  const manifestAge = (() => {
    const exportedMs = stampMs(provenance.exported_at);
    return exportedMs !== null && finite(nowMs)
      ? Math.max(0, (nowMs - exportedMs) / 1000) : null;
  })();
  const cardAge = (() => {
    if (!liveCard || typeof liveCard !== 'object') return null;
    const cardMs = stampMs(liveCard.generated_at ?? liveCard.generated_at_utc
      ?? liveCard.at ?? liveCard.updated_at);
    return cardMs !== null && finite(nowMs)
      ? Math.max(0, (nowMs - cardMs) / 1000) : null;
  })();
  const card = liveCard && typeof liveCard === 'object' ? liveCard : {};
  const pick = (candidates) => {
    for (const candidate of candidates) {
      if (finite(candidate.value) && candidate.value > 0) return candidate;
    }
    return { value: null, source: null, ageSeconds: null };
  };
  return {
    pin_step: pick([
      { value: provenance.training_steps, source: 'manifest provenance.training_steps', ageSeconds: manifestAge },
      { value: conditioning.trained_steps, source: 'manifest conditioning.trained_steps', ageSeconds: manifestAge },
      { value: card.pin_step ?? card.pinStep ?? card.training_steps, source: 'live card pin_step', ageSeconds: cardAge },
    ]),
    cycle: pick([
      { value: cycleFromManifest(manifest), source: 'manifest provenance release_tag cycle', ageSeconds: manifestAge },
      { value: card.cycle, source: 'live card cycle', ageSeconds: cardAge },
    ]),
    lessons: pick([
      { value: ledger.S_taught_lessons, source: 'manifest ledger_accounting.S_taught_lessons', ageSeconds: manifestAge },
      { value: conditioning.lessons, source: 'manifest conditioning.lessons', ageSeconds: manifestAge },
      { value: card.lessons ?? card.lesson_count, source: 'live card lessons', ageSeconds: cardAge },
    ]),
  };
}

// Evaluate the published step_signal block for one turn.
// Options: publishedAtMs (meta generated_at_utc in epoch ms), nowMs,
// manifest (served browser manifest, for the slow-counter fallback
// and the columns note), liveCard (optional), her54Receipt (optional,
// spark_live_step used only when its stamp is fresh inside 480s).
export function evaluateStepSignal(block, {
  publishedAtMs = null,
  nowMs = Date.now(),
  manifest = null,
  liveCard = null,
  her54Receipt = null,
} = {}) {
  const vector8 = zeros8();
  const mask8 = noMask();
  const slotSources = Array(8).fill(null);
  const slotAges = Array(8).fill(null);
  const slotStatus = Array(8).fill('absent');
  let counters = sanitizedCounters(null);
  let presence = null;
  let ageSeconds = null;
  let blockStatus = 'absent';
  let source = 'absent';

  const validBlock = block && typeof block === 'object'
    && block.schema === STEP_SIGNAL_SCHEMA;
  if (validBlock) {
    presence = typeof block.presence === 'string' ? block.presence : null;
    counters = sanitizedCounters(block.counters);
    ageSeconds = blockAgeSeconds(block, publishedAtMs, nowMs);
    const vectorValid = Array.isArray(block.vector8) && block.vector8.length === 8
      && block.vector8.every((value) => finite(value) && Math.abs(value) <= 1);
    const maskValid = Array.isArray(block.mask8) && block.mask8.length === 8
      && block.mask8.every((value) => typeof value === 'boolean');
    if (block.applied === false || presence === 'ABSENT') {
      blockStatus = 'absent';
    } else if (ageSeconds === null || ageSeconds > STEP_SIGNAL_STALE_AFTER_SECONDS) {
      blockStatus = 'stale';
    } else if (vectorValid && maskValid) {
      blockStatus = 'fresh';
      source = 'step_signal_block';
      for (let i = 0; i < 8; i++) {
        if (block.mask8[i] === true) {
          vector8[i] = block.vector8[i];
          mask8[i] = true;
          slotSources[i] = 'step_signal block vector8';
          slotAges[i] = ageSeconds;
          slotStatus[i] = 'fresh';
        }
      }
    } else if (Object.values(counters).some((value) => value !== null)) {
      // Fresh block, unusable vector: recompute from its own counters
      // with the contract transforms rather than feeding bad values.
      blockStatus = 'fresh';
      source = 'step_signal_counters_recomputed';
      const recomputed = stepSignalVectorFromCounters(counters);
      for (let i = 0; i < 8; i++) {
        if (recomputed.mask8[i]) {
          vector8[i] = recomputed.vector8[i];
          mask8[i] = true;
          slotSources[i] = 'step_signal block counters, contract transforms';
          slotAges[i] = ageSeconds;
          slotStatus[i] = 'fresh';
        }
      }
    } else {
      blockStatus = 'invalid';
    }
  }

  // A fresh publish stamp does not make an old recorded runner fresh.
  // New producers carry runner_age_seconds separately, at publish time.
  // Legacy blocks without that optional field retain their age contract.
  if (blockStatus === 'fresh' && Object.hasOwn(block, 'runner_age_seconds')) {
    const runnerAge = finite(block.runner_age_seconds) && block.runner_age_seconds >= 0
      ? block.runner_age_seconds + ageSeconds : null;
    for (let i = 2; i <= 4; i++) {
      if (!mask8[i]) continue;
      slotAges[i] = runnerAge;
      if (runnerAge === null || runnerAge > STEP_SIGNAL_STALE_AFTER_SECONDS) {
        vector8[i] = 0;
        mask8[i] = false;
        slotStatus[i] = 'stale';
      }
    }
  }

  if (blockStatus !== 'fresh') {
    // Runner and round slots stay exact zero. Slow counters are
    // computed from the manifest or live card, labelled with age.
    for (let i = 2; i <= 6; i++) slotStatus[i] = blockStatus === 'stale' ? 'stale' : 'absent';
    const fallback = fallbackCounters(manifest, liveCard, nowMs);
    const slow = [
      [0, fallback.pin_step, 'pin_step'],
      [1, fallback.cycle, 'cycle'],
      [7, fallback.lessons, 'lessons'],
    ];
    let anySlow = false;
    for (const [index, picked, key] of slow) {
      if (picked.value !== null) {
        const computed = stepSignalVectorFromCounters({ [key]: picked.value });
        if (computed.mask8[index]) {
          vector8[index] = computed.vector8[index];
          mask8[index] = true;
          slotSources[index] = picked.source;
          slotAges[index] = picked.ageSeconds;
          slotStatus[index] = 'derived_fallback';
          counters[key] = picked.value;
          anySlow = true;
        }
      }
    }
    if (anySlow) source = 'manifest_fallback';

  }
  // A deployment window may expose a newer backend pin than the actual
  // browser weights. Never condition one checkpoint with another pin's
  // identity/cycle/round counters. Preserve the independently fresh runner.
  const servedPin = manifest?.provenance?.training_steps ?? manifest?.conditioning?.trained_steps;
  const carrierPin = sanitizedCounters(block?.counters).pin_step;
  const pinMismatch = finite(servedPin) && servedPin > 0
    && finite(carrierPin) && carrierPin > 0 && carrierPin !== servedPin;
  if (pinMismatch) {
    const fallback = fallbackCounters(manifest, null, nowMs);
    for (const [i, picked, key] of [
      [0, fallback.pin_step, 'pin_step'], [1, fallback.cycle, 'cycle'],
      [7, fallback.lessons, 'lessons'],
    ]) {
      const computed = stepSignalVectorFromCounters({ [key]: picked.value });
      mask8[i] = computed.mask8[i];
      vector8[i] = mask8[i] ? computed.vector8[i] : 0;
      slotSources[i] = mask8[i] ? picked.source : null;
      slotAges[i] = mask8[i] ? picked.ageSeconds : null;
      slotStatus[i] = mask8[i] ? 'derived_fallback' : 'absent';
      counters[key] = mask8[i] ? picked.value : null;
    }
    for (const i of [5, 6]) {
      vector8[i] = 0;
      mask8[i] = false;
      slotStatus[i] = 'pin_mismatch';
      slotSources[i] = null;
      slotAges[i] = null;
    }
    counters.applied_in_round = null;
    source = 'served_manifest_pin_mismatch';
  }

  // A runner can expire before its carrier. Repair only a missing
  // triple, never substitute a display counter or renew round slots.
  {
    // A verified independent checkpoint can replace stale or older
    // runner slots without touching the pin/cycle/round/lesson slots.
    const receipt = validRunnerReceipt(her54Receipt, nowMs) ? her54Receipt : null;
    const fields = runnerFields(receipt);
    const receiptStep = fields?.step ?? null;
    const receiptAge = fields ? (nowMs-Date.parse(fields.at))/1000 : null;
    const completeRunner = mask8.slice(2,5).every(Boolean);
    const advancing = !finite(counters.runner_t) || receiptStep > counters.runner_t;
    if (receiptStep !== null && (!finite(counters.runner_t) || receiptStep >= counters.runner_t)
        && (!completeRunner || (advancing && (slotAges[2] === null || receiptAge < slotAges[2])))) {
      const computed = stepSignalVectorFromCounters({ runner_t: receiptStep });
      for (let i = 2; i <= 4; i++) {
        vector8[i] = computed.vector8[i];
        mask8[i] = true;
        slotSources[i] = fields.source;
        slotAges[i] = Math.max(0, receiptAge);
        slotStatus[i] = 'fresh';
      }
      counters.runner_t = receiptStep;
      source = (source === 'manifest_fallback' || source === 'served_manifest_pin_mismatch' || blockStatus === 'fresh')
        ? source + (receipt.schema !== 'onyxx-her54-receipt/v1' ? '+independent_runner' : '+her54_receipt')
        : (receipt.schema !== 'onyxx-her54-receipt/v1' ? 'independent_runner' : 'her54_receipt');
    }
  }

  const applied = mask8.some(Boolean);
  const runnerLive = mask8[2] || mask8[3] || mask8[4];
  const status = blockStatus === 'fresh'
    ? (mask8.every(Boolean) ? 'fresh' : 'partial')
    : (applied ? 'partial' : blockStatus);
  const slots = STEP_SLOT_MAP.map((slot, i) => ({
    slot: slot.slot,
    name: slot.name,
    label: slot.label,
    value: mask8[i] ? vector8[i] : 0,
    masked: mask8[i],
    status: slotStatus[i],
    source: slotSources[i],
    ageSeconds: slotAges[i],
  }));
  return {
    applied,
    status,
    blockStatus,
    presence,
    vector8: vector8.map((value, i) => (mask8[i] ? value : 0)),
    mask8,
    counters,
    ageSeconds,
    staleAfterSeconds: STEP_SIGNAL_STALE_AFTER_SECONDS,
    source,
    runnerLive,
    pinMismatch,
    servedPin: pinMismatch ? servedPin : null,
    carrierPin: pinMismatch ? carrierPin : null,
    phaseSource: blockStatus === 'fresh' && !pinMismatch ? block?.counters?.round_phase_source : null,
    slots,
    columnsNote: stepColumnsNote(manifest),
  };
}

// Place an evaluated step signal into a condition62 vector. Slots
// 0-53 keep their values; slots 54-61 become the masked vector8.
export function applyStepSignalToCondition62(condition62, evaluation) {
  if (!Array.isArray(condition62) || condition62.length !== 62
      || !condition62.every((value) => finite(value) && Math.abs(value) <= 1)) {
    throw new Error('condition62 must contain 62 finite values in [-1,1]');
  }
  const out = condition62.slice();
  const vector = evaluation && evaluation.applied === true
    && Array.isArray(evaluation.vector8) && evaluation.vector8.length === 8
    ? evaluation.vector8 : zeros8();
  const mask = evaluation && Array.isArray(evaluation.mask8)
    && evaluation.mask8.length === 8 ? evaluation.mask8 : null;
  for (let i = 0; i < 8; i++) out[54 + i] = mask && mask[i] !== true ? 0 : vector[i];
  return out;
}

// Bounded pre-turn refresh policy; not a background interval. Refresh when
// either signal is unavailable/partial or nearing the existing age limit.
// A failed request is rate-limited too. Fresh data is never re-dated.
export function shouldRefreshTurnSignals(spark, step, lastAttemptMs, nowMs) {
  if (!finite(nowMs)) return false;
  if (finite(lastAttemptMs) && nowMs >= lastAttemptMs && nowMs - lastAttemptMs < 30000) return false;
  return spark?.status !== 'fresh' || step?.status !== 'fresh'
    || !finite(spark.ageSeconds) || spark.ageSeconds >= 300
    || !finite(step.ageSeconds) || step.ageSeconds >= 300
    || step.slots?.some(slot => slot.masked && finite(slot.ageSeconds) && slot.ageSeconds >= 300) === true;
}

const fmtAge = (seconds) => (finite(seconds) ? Math.round(seconds) + 's' : 'age unavailable');

// One collapsed-receipt line naming every step slot with its value,
// label, status, and age. The summary shape of the Talk receipt is
// unchanged; this line rides inside the expandable body.
export function stepSignalReceiptLine(evaluation) {
  const e = evaluation && typeof evaluation === 'object' ? evaluation : null;
  if (!e || !Array.isArray(e.slots)) {
    return 'step_signal: applied false, absent, slots 54-61 exact zero'
      + ' · pin/cycle/lessons DERIVED, runner RECORDED-derived, round DERIVED'
      + ' · frozen per turn';
  }
  const slotText = e.slots.map((slot) => slot.slot + ' ' + slot.name + '='
    + slot.value.toFixed(3) + ' ' + slot.label + ' ' + slot.status.toUpperCase()
    + ' ' + fmtAge(slot.ageSeconds)).join('; ');
  return 'step_signal: applied ' + (e.applied === true) + ', ' + e.status
    + ', source ' + e.source
    + ' · slots 54-61 [' + slotText + ']'
    + (e.pinMismatch ? ' · served pin ' + e.servedPin + ' differs from authority '
      + e.carrierPin + '; served pin counters only, round phase masked' : '')
    + (e.mask8?.[5] && e.mask8?.[6]
      ? (e.phaseSource === 'pin_cycle_position' ? ' · 59-60 DERIVED pin cycle position, not training progress' : '')
      : ' · 59-60 zero, round phase missing or stale')
    + (e.runnerLive ? '' : ' · 56-58 zero, runner missing or stale')
    + ' · runner/round stale after ' + STEP_SIGNAL_STALE_AFTER_SECONDS + 's'
    + ' · ' + e.columnsNote
    + ' · frozen per turn';
}

// Same strict original clocks and PASS provenance as the server builder.
const RUNNER_API = 'https://api.github.com/repos/NavisWORLD/The-beast-box-';
const RUNNER_REF = 'refs/heads/zeref-runner-heartbeat';
const RUNNER_PATH = 'zeref/runner-step.json';
const HASH64 = /^[0-9a-f]{64}$/;
const HASH40 = /^[0-9a-f]{40}$/;
function runnerFields(r) {
  if (r?.schema === 'onyxx-her54-receipt/v1' && r.phase2?.status === 'PASS')
    return {step:r.spark_live_step, at:r.spark_live_step_at, source:'HER54 receipt spark_live_step'};
  const observed = r?.schema === 'zeref-runner-checkpoint-observed/v1';
  if ((r?.schema === 'zeref-runner-checkpoint/v2' || observed)
      && r.source === 'forever-checkpoint' && r.label === 'RECORDED-derived'
      && r.clock_source === (observed?'prior_verified_observation':'checkpoint_payload') && r.pin_scope === 'pin-independent-runner'
      && HASH64.test(r.state_sha256 || '') && (observed || HASH64.test(r.checkpoint_sha256 || ''))
      && (!observed || (HASH40.test(r.transport?.parent_commit || '') && HASH40.test(r.transport?.parent_blob_sha || '')
          && HASH64.test(r.transport?.parent_bytes_sha256 || '') && finite(Date.parse(r.observed_checkpoint_at))
          && Date.parse(r.step_at)<=Date.parse(r.observed_checkpoint_at) && Date.parse(r.observed_checkpoint_at)<=Date.parse(r.generated_at_utc)))
      && (r.parent_state_sha256 === null || HASH64.test(r.parent_state_sha256 || ''))
      && r.transport?.method === 'github_checkpoint_blob_verified'
      && HASH40.test(r.transport.source_commit || '') && HASH40.test(r.transport.source_blob_sha || '')
      && HASH64.test(r.transport.source_bytes_sha256 || ''))
    return {step:r.live_step, at:r.step_at, source:'verified independent runner checkpoint'};
  return null;
}
function validRunnerReceipt(r, nowMs) {
  const f = runnerFields(r);
  if (!f || !Number.isSafeInteger(f.step) || f.step <= 0 || !finite(nowMs)) return false;
  const original = f.at, generated = r.generated_at_utc;
  if (typeof original !== 'string' || typeof generated !== 'string'
      || !/(Z|[+-]\d{2}:\d{2})$/.test(original) || !/(Z|[+-]\d{2}:\d{2})$/.test(generated))
    return false;
  const a = Date.parse(original), b = Date.parse(generated);
  return finite(a) && finite(b) && a <= b && b <= nowMs
    && (nowMs-a)/1000 <= STEP_SIGNAL_STALE_AFTER_SECONDS;
}
export function newestRunnerReceipt(candidates, nowMs) {
  // An independently attested checkpoint takes precedence for the same t,
  // because observation time is not a new checkpoint time.
  return candidates.filter(r => validRunnerReceipt(r, nowMs))
    .sort((a,b) => runnerFields(b).step - runnerFields(a).step
      || Number(b.schema !== 'onyxx-her54-receipt/v1') - Number(a.schema !== 'onyxx-her54-receipt/v1')
      || Date.parse(runnerFields(b).at) - Date.parse(runnerFields(a).at))[0] || null;
}
function hex(bytes) {
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2,'0')).join('');
}
export async function readIndependentRunnerReceipt(read, nowMs = Date.now()) {
  // matching-refs returns [] before activation; no 404 probe or token in browser.
  try {
    const refs = await read(RUNNER_API + '/git/matching-refs/heads/zeref-runner-heartbeat');
    const ref = Array.isArray(refs) ? refs.find(r => r.ref === RUNNER_REF) : null;
    const commit = ref?.object?.sha;
    if (ref?.object?.type !== 'commit' || !HASH40.test(commit || '')) return null;
    async function blobAt(refSha) {
      const file = await read(RUNNER_API + '/contents/' + RUNNER_PATH + '?ref=' + refSha);
      if (file?.type !== 'file' || file.encoding !== 'base64' || file.path !== RUNNER_PATH
          || !Number.isInteger(file.size) || file.size <= 0 || file.size > 4096
          || typeof file.content !== 'string' || file.content.length > 8192) throw Error('receipt metadata');
      const raw = Uint8Array.from(atob(file.content.replace(/\s/g,'')), c => c.charCodeAt(0));
      if (raw.length !== file.size) throw Error('receipt size');
      const prefix = new TextEncoder().encode('blob ' + raw.length + '\0');
      const blob = new Uint8Array(prefix.length+raw.length); blob.set(prefix); blob.set(raw,prefix.length);
      const sha = hex(await crypto.subtle.digest('SHA-1',blob));
      if (sha !== file.sha) throw Error('receipt hash');
      return {data:JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw)),sha,
        digest:hex(await crypto.subtle.digest('SHA-256',raw))};
    }
    const current = await blobAt(commit);
    let data = current.data;
    const transport = {method:'github_checkpoint_blob_verified', source_commit:commit,
      source_blob_sha:current.sha, source_bytes_sha256:current.digest, read_at:new Date(nowMs).toISOString()};
    if (data?.schema === 'zeref-runner-checkpoint/v1') {
      const validLegacy = r => r?.schema === 'zeref-runner-checkpoint/v1' && r.source === 'forever-checkpoint'
        && r.label === 'RECORDED-derived' && Number.isSafeInteger(r.live_step) && r.live_step>0
        && HASH64.test(r.state_sha256 || '') && /(Z|[+-]\d{2}:\d{2})$/.test(r.step_at || '')
        && /(Z|[+-]\d{2}:\d{2})$/.test(r.generated_at_utc || '')
        && finite(Date.parse(r.step_at)) && finite(Date.parse(r.generated_at_utc))
        && Date.parse(r.step_at)<=Date.parse(r.generated_at_utc) && Date.parse(r.generated_at_utc)<=nowMs;
      if (!validLegacy(data)) return null;
      const parentDoc = await read(RUNNER_API + '/git/commits/' + commit);
      const parentCommit = parentDoc?.parents?.[0]?.sha;
      if (parentDoc?.sha!==commit || parentDoc?.parents?.length!==1 || !HASH40.test(parentCommit || '')) return null;
      const prior = await blobAt(parentCommit);
      if (!validLegacy(prior.data) || data.live_step<=prior.data.live_step
          || data.state_sha256===prior.data.state_sha256
          || Date.parse(prior.data.generated_at_utc)>Date.parse(data.step_at)
          || Date.parse(data.generated_at_utc)<=Date.parse(prior.data.generated_at_utc)) return null;
      // Conservative clock at the prior verified observation. It is
      // never the legacy file's current mtime alone, nor a v2 timestamp.
      Object.assign(transport,{parent_commit:parentCommit,parent_blob_sha:prior.sha,parent_bytes_sha256:prior.digest});
      data = {...data,schema:'zeref-runner-checkpoint-observed/v1',observed_checkpoint_at:data.step_at,
        step_at:prior.data.generated_at_utc,clock_source:'prior_verified_observation',
        parent_state_sha256:prior.data.state_sha256,pin_scope:'pin-independent-runner'};
    }
    data.transport=transport;
    return validRunnerReceipt(data, nowMs) ? data : null;
  } catch { return null; }
}
export async function readRunnerFallback(read, legacyUrl, nowMs = Date.now()) {
  const [direct, legacy] = await Promise.all([
    readIndependentRunnerReceipt(read, nowMs),
    Promise.resolve().then(() => read(legacyUrl)).catch(() => null),
  ]);
  return newestRunnerReceipt([direct, legacy],nowMs);
}

