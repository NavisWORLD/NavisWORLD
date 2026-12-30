// Spark signal into condition slots 18-53 (condition54 and condition62).
//
// Producer: beastbox/spark_signal.py (Beast PR #1423) publishes a
// spark_signal block in zeref/onyxx-latest.json and zeref/onyxx-meta.json
// on branch zeref-onyxx-layer. Exact published fields used here:
// schema, applied, presence, vector36, mask36, norm,
// saturation_fraction, tick, tick_age_seconds, label, and blocks
// {state, derivative, respark} each with norm, presence, source, label.
// Slots 18-29 are spark state, 30-41 derivative, 42-53 respark.
//
// Labels are exact and never upgraded: state and derivative are
// SIMULATED (Rigetti rigetti.sim.qvm, not QPU); respark is
// RECORDED-derived. There is no live quantum link in this feed.
//
// Honest bound: whether columns 18-53 are trained live is read from
// the served manifest (spark_slots_18_53_live and the cond_in column
// norm), never asserted from a fixed string. At pin 54,704 the norm
// is 0.046310 and the columns are live, so the old fixed zero-column
// note was false and is gone. Nothing here forces promotion.
//
// Freshness: the producer zeroes the signal when its tick is older than
// 180 seconds at publish time. Talk adds 300 seconds of poll slack (the
// Onyxx cycle cadence and the light Talk poll are both 300 seconds), so
// a published block is fed only while its total age, tick_age_seconds
// at publish plus time since the meta generated_at_utc stamp, is at
// most 480 seconds. Stale, absent, or invalid blocks feed exact zeros
// in slots 18-53 and the receipt says so. Nothing is faked.
import { sparkColumnsNote } from './conditioning.mjs?v=step1';

export const SPARK_SIGNAL_SCHEMA = 'beastbox-spark-signal/v1';
export const SPARK_SIGNAL_PRODUCER_STALE_SECONDS = 180;
export const SPARK_SIGNAL_POLL_SLACK_SECONDS = 300;
export const SPARK_SIGNAL_STALE_AFTER_SECONDS =
  SPARK_SIGNAL_PRODUCER_STALE_SECONDS + SPARK_SIGNAL_POLL_SLACK_SECONDS;
export const SPARK_SIGNAL_LABEL =
  'spark state/derivative SIMULATED (rigetti.sim.qvm, not QPU); respark RECORDED-derived';
export { sparkColumnsNote };
// Default when no manifest is supplied: unavailable, not a zero claim.
export const SPARK_SIGNAL_COLUMNS_NOTE = sparkColumnsNote(null);

const finite = (value) => typeof value === 'number' && Number.isFinite(value);
const zeros36 = () => Array(36).fill(0);

function blockNorm(blocks, name) {
  const block = blocks && typeof blocks === 'object' ? blocks[name] : null;
  return block && finite(block.norm) ? block.norm : null;
}

// Evaluate one published spark_signal block. publishedAtMs is the meta
// generated_at_utc stamp in epoch milliseconds; nowMs is the turn time.
// Returns a receipt-ready evaluation. vector36 is the exact vector to
// feed into slots 18-53: the published vector (mask36 applied) when
// fresh, exact zeros otherwise.
export function evaluateSparkSignal(block, { publishedAtMs = null, nowMs = Date.now(), manifest = null } = {}) {
  const base = {
    applied: false,
    status: 'absent',
    presence: null,
    vector36: zeros36(),
    mask36: Array(36).fill(false),
    norm: null,
    saturationFraction: null,
    tick: null,
    ageSeconds: null,
    tickAgeSeconds: null,
    staleAfterSeconds: SPARK_SIGNAL_STALE_AFTER_SECONDS,
    label: SPARK_SIGNAL_LABEL,
    blockNorms: { state: null, derivative: null, respark: null },
    columnsNote: sparkColumnsNote(manifest),
    source: 'onyxx_cycle',
  };
  if (!block || typeof block !== 'object' || block.schema !== SPARK_SIGNAL_SCHEMA) return base;
  base.presence = typeof block.presence === 'string' ? block.presence : null;
  base.tick = Number.isInteger(block.tick) ? block.tick : null;
  base.tickAgeSeconds = finite(block.tick_age_seconds) && block.tick_age_seconds >= 0
    ? block.tick_age_seconds : null;
  base.norm = finite(block.norm) ? block.norm : null;
  base.saturationFraction = finite(block.saturation_fraction) ? block.saturation_fraction : null;
  base.blockNorms = {
    state: blockNorm(block.blocks, 'state'),
    derivative: blockNorm(block.blocks, 'derivative'),
    respark: blockNorm(block.blocks, 'respark'),
  };
  const vector = block.vector36;
  const vectorValid = Array.isArray(vector) && vector.length === 36
    && vector.every((value) => finite(value) && Math.abs(value) <= 1);
  if (block.applied !== true || block.presence !== 'PRESENT' || !vectorValid) {
    // Producer said absent (or the block is malformed): exact zeros.
    base.status = 'absent';
    return base;
  }
  if (base.tickAgeSeconds === null || !finite(publishedAtMs) || !finite(nowMs)) {
    base.status = 'stale';
    return base;
  }
  const elapsedSeconds = (nowMs - publishedAtMs) / 1000;
  if (elapsedSeconds < -60) {
    // Publish stamp ahead of this device clock: a feed or clock
    // mismatch, never fresh.
    base.status = 'stale';
    return base;
  }
  base.ageSeconds = base.tickAgeSeconds + Math.max(0, elapsedSeconds);
  // A republished block cannot renew the original tick. Epoch is
  // authoritative on the shared Python/JS builder when available.
  if (block.tick_at_epoch != null) {
    const original = finite(block.tick_at_epoch) ? nowMs / 1000 - block.tick_at_epoch : NaN;
    if (!finite(original) || original < 0) { base.status = 'stale'; return base; }
    base.ageSeconds = original;
  }
  if (base.ageSeconds > SPARK_SIGNAL_STALE_AFTER_SECONDS) {
    base.status = 'stale';
    return base;
  }
  const mask = Array.isArray(block.mask36) && block.mask36.length === 36 ? block.mask36 : null;
  if (block.mask36 != null && (!mask || !mask.every(v => typeof v === 'boolean')
      || !mask.some(Boolean))) return base;
  base.mask36 = mask ? mask.map((v) => v === true) : Array(36).fill(true);
  base.vector36 = vector.map((value, i) => (mask && mask[i] !== true ? 0 : value));
  if (base.norm === null) {
    base.norm = Math.sqrt(base.vector36.reduce((sum, value) => sum + value * value, 0));
  }
  base.applied = true;
  base.status = 'fresh';
  if (block.source === 'rigetti_producer_direct' && validDirectSpark(block, nowMs)) {
    base.source = block.source;
    base.sourceHead = block.source_head_sha256;
    base.sourceTick = block.source_tick_sha256;
    base.sourceTail = block.source_tail_sha256;
  }
  return base;
}

// Place an evaluated spark signal into a condition54 vector. Slots
// 0-17 keep the
// HER54 DERIVED values. Slots 18-53 become the spark vector36 when the
// evaluation applied, exact zeros otherwise. HER54 hash features in
// slots 19-53 are always overwritten here, never fed to the brain.
export function applySparkSignalToCondition54(condition54, evaluation) {
  if (!Array.isArray(condition54) || condition54.length !== 54
      || !condition54.every((value) => finite(value) && Math.abs(value) <= 1)) {
    throw new Error('condition54 must contain 54 finite values in [-1,1]');
  }
  const out = condition54.slice();
  const vector = evaluation && evaluation.applied === true
    && Array.isArray(evaluation.vector36) && evaluation.vector36.length === 36
    ? evaluation.vector36 : zeros36();
  for (let i = 0; i < 36; i++) out[18 + i] = vector[i];
  return out;
}

const fmt = (value, digits) => (finite(value) ? value.toFixed(digits) : 'unavailable');

// One collapsed-receipt line. Applied, norm, saturation, tick, age,
// labels, and the columns-live note ride every Talk receipt.
export function sparkSignalReceiptLine(evaluation) {
  const e = evaluation && typeof evaluation === 'object' ? evaluation : { status: 'absent' };
  const age = finite(e.ageSeconds) ? Math.round(e.ageSeconds) + 's' : 'unavailable';
  const tick = Number.isInteger(e.tick) ? String(e.tick) : 'unavailable';
  if (e.applied === true && e.status === 'fresh') {
    return 'spark_signal: applied true, slots 18-53 fed from ' + (e.source === 'rigetti_producer_direct' ? 'direct Rigetti producer · tick hash ' + e.sourceTick : 'the published Onyxx block')
      + ' · present ' + (e.mask36 || []).filter(Boolean).length + '/36'
      + ' · norm ' + fmt(e.norm, 3)
      + ' · saturation ' + fmt(e.saturationFraction, 3)
      + ' · tick ' + tick
      + ' · age ' + age
      + ' · state/derivative SIMULATED (rigetti.sim.qvm, not QPU), respark RECORDED-derived'
      + ' · ' + (e.columnsNote || SPARK_SIGNAL_COLUMNS_NOTE);
  }
  const status = e.status === 'stale' ? 'stale' : 'absent';
  return 'spark_signal: applied false, ' + status + ', slots 18-53 exact zero'
    + ' · norm ' + fmt(e.norm, 3)
    + ' · saturation ' + fmt(e.saturationFraction, 3)
    + ' · tick ' + tick
    + ' · age ' + age
    + ' (stale after ' + SPARK_SIGNAL_STALE_AFTER_SECONDS + 's: producer '
    + SPARK_SIGNAL_PRODUCER_STALE_SECONDS + 's plus '
    + SPARK_SIGNAL_POLL_SLACK_SECONDS + 's poll slack)'
    + ' · state/derivative SIMULATED (rigetti.sim.qvm, not QPU), respark RECORDED-derived'
    + ' · ' + (e.columnsNote || SPARK_SIGNAL_COLUMNS_NOTE);
}


// Small independent pointer, written in the same data-branch commit as
// the Rigetti tick. No extra model, timer, or unbounded JSONL in browser.
export const DIRECT_SPARK_URL = 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/zeref-spark/zeref/latest.json';
const hash64 = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
function validDirectSpark(b, nowMs) {
  return b?.schema === SPARK_SIGNAL_SCHEMA && b.source === 'rigetti_producer_direct'
    && b.transform === 'spark-signal-homeostatic-v1'
    && b.presence === 'PRESENT' && b.applied === true
    && b.label === SPARK_SIGNAL_LABEL
    && Number.isSafeInteger(b.tick) && b.tick > 0
    && Number.isSafeInteger(b.source_head_tick) && b.source_head_tick >= b.tick
    && hash64(b.source_tick_sha256) && hash64(b.source_head_sha256) && hash64(b.source_tail_sha256)
    && (b.source_head_tick !== b.tick || b.source_head_sha256 === b.source_tick_sha256)
    && Number.isSafeInteger(b.source_tail_rows) && b.source_tail_rows >= 50 && b.source_tail_rows <= 600
    && finite(b.tick_at_epoch) && finite(b.generated_at_epoch)
    && b.tick_at_epoch <= b.generated_at_epoch && b.generated_at_epoch <= nowMs/1000
    && nowMs/1000 - b.tick_at_epoch <= SPARK_SIGNAL_STALE_AFTER_SECONDS
    && Array.isArray(b.mask36) && b.mask36.length === 36 && b.mask36.every(x=>typeof x==='boolean')
    && b.mask36.some(Boolean) && Array.isArray(b.vector36) && b.vector36.length === 36
    && b.vector36.every((x,i)=>finite(x)&&Math.abs(x)<=1&&(b.mask36[i]||x===0));
}
export function directSparkReader() {
  let cached = null, lastRead = -Infinity, flight = null;
  return async (carrier, publishedAtMs, read, nowMs = Date.now()) => {
    const original = {block:carrier, publishedAtMs};
    const carrierAge = finite(carrier?.tick_at_epoch) ? nowMs/1000-carrier.tick_at_epoch : Infinity;
    // Fresh carrier is sufficient; do not increase first-paint traffic.
    if (carrier?.applied === true && carrier.presence === 'PRESENT' && carrierAge >= 0 && carrierAge < 300)
      return original;
    if (!flight && (nowMs < lastRead || nowMs-lastRead >= 30000)) {
      lastRead = nowMs;
      flight = Promise.resolve().then(()=>read(DIRECT_SPARK_URL)).then(latest=>{
        // Older producers have no embedded pointer. Existing latest.json
        // is always present: do not probe an unpublished optional file.
        const b = latest?.cond62_spark;
        if (latest?.schema !== 'zeref-spark-latest/v1' || latest.beast_id !== 'bb-deada969'
            || latest.simulated !== true || latest.target !== 'rigetti.sim.qvm'
            || latest.tick !== b?.source_head_tick || latest.hash !== b?.source_head_sha256)
          return;
        if (validDirectSpark(b, nowMs) && (!cached || b.tick_at_epoch > cached.tick_at_epoch))
          cached = b;
      }).catch(()=>{}).finally(()=>{flight=null;});
    }
    if (flight) await flight;
    if (!validDirectSpark(cached, nowMs)) return original;
    if (carrier?.applied === true && finite(carrier.tick_at_epoch) && cached.tick_at_epoch < carrier.tick_at_epoch)
      return original;
    return {block:cached,publishedAtMs:cached.generated_at_epoch*1000};
  };
}
export const resolveSparkTransport = directSparkReader();
