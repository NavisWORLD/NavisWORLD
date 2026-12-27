// Spark signal wiring contract: published spark_signal vector36 into
// condition slots 18-53 on Talk (54 and 62 pins), HER54 hash
// features 19-53 masked out, stale or absent feeds exact zeros,
// labels exact, columns note manifest-driven (trained live at pin
// 54,704, norm 0.046310), Onyxx console counters present, no new
// polling interval, governor guard with the one bounded first-turn
// LIGHT_TALK fetch exception.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  evaluateSparkSignal,
  applySparkSignalToCondition54,
  sparkSignalReceiptLine,
  SPARK_SIGNAL_STALE_AFTER_SECONDS,
  SPARK_SIGNAL_LABEL,
} from '../docs/zeref-brain/spark-signal.mjs';
import { maskCondition54, generate, COND54_LABEL } from '../docs/zeref-brain/core.mjs';

assert.equal(SPARK_SIGNAL_STALE_AFTER_SECONDS, 480, 'producer 180s plus 300s poll slack');
assert.equal(SPARK_SIGNAL_LABEL,
  'spark state/derivative SIMULATED (rigetti.sim.qvm, not QPU); respark RECORDED-derived');
assert.ok(COND54_LABEL.startsWith('HER54 DERIVED'), 'HER54 part labelled DERIVED, not hash54');
assert.ok(!COND54_LABEL.includes('hash54'), 'misnamed hash54 label gone from core receipt label');

// Published block shape, exact field names from onyxx-meta.json.
const vector36 = Array.from({ length: 36 }, (_, i) => (i - 18) / 40);
const block = {
  schema: 'beastbox-spark-signal/v1',
  applied: true,
  presence: 'PRESENT',
  slots: '18-53',
  vector36,
  mask36: Array(36).fill(true),
  norm: 2.968,
  saturation_fraction: 0,
  tick: 84963,
  tick_age_seconds: 34.9,
  label: SPARK_SIGNAL_LABEL,
  blocks: {
    state: { norm: 2.072, presence: 'PRESENT', source: 'SIMULATED', slots: '18-29' },
    derivative: { norm: 1.951, presence: 'PRESENT', source: 'SIMULATED', slots: '30-41' },
    respark: { norm: 0.843, presence: 'PRESENT', source: 'RECORDED-derived', slots: '42-53' },
  },
};
const publishedAtMs = 1_700_000_000_000;

// Fresh: applied, exact vector, exact placement into slots 18-53.
const liveManifest = { conditioning: { input: 'condition54', dimensions: 54,
  path: 'cond54_direct', spark_slots_18_53_live: true,
  cond_in_column_norms: { slots_18_53: 0.04631038010120392 } } };
const fresh = evaluateSparkSignal(block,
  { publishedAtMs, nowMs: publishedAtMs + 60_000, manifest: liveManifest });
assert.equal(fresh.status, 'fresh');
assert.equal(fresh.applied, true);
assert.deepEqual(fresh.vector36, vector36);
assert.equal(fresh.tick, 84963);
assert.ok(Math.abs(fresh.ageSeconds - 94.9) < 1e-9, 'age is tick age plus time since publish');
assert.deepEqual(fresh.blockNorms, { state: 2.072, derivative: 1.951, respark: 0.843 });

const her54 = Array.from({ length: 54 }, (_, i) => (i + 1) / 100);
const placed = applySparkSignalToCondition54(her54, fresh);
assert.deepEqual(placed.slice(0, 18), her54.slice(0, 18), 'HER54 DERIVED slots 0-17 kept');
assert.deepEqual(placed.slice(18), vector36, 'vector36 placed exactly into slots 18-53');
assert.ok(placed.slice(19).every((value, i) => value === vector36[i + 1]),
  'HER54 hash features 19-53 overwritten by spark, never fed');

// Mask: default zeros 18-53 even for a spark-placed vector; only the
// spark-labelled path keeps them. Raw HER54 hash features never pass.
const maskedDefault = maskCondition54(placed);
assert.ok(Array.from(maskedDefault.slice(18)).every((value) => value === 0),
  'default mask zeros slots 18-53');
assert.deepEqual(Array.from(maskCondition54(her54).slice(18)), Array(36).fill(0),
  'HER54 hash features 19-53 masked out by default');
const maskedSpark = maskCondition54(placed, { sparkSignal: true });
assert.deepEqual(Array.from(maskedSpark.slice(18)), Array.from(Float32Array.from(vector36)),
  'spark-labelled mask keeps vector36 exact');
assert.deepEqual(Array.from(maskedSpark.slice(0, 18)), Array.from(Float32Array.from(her54.slice(0, 18))));

// Stale: exact zeros, receipt says stale, never faked.
const stale = evaluateSparkSignal(block, {
  publishedAtMs, nowMs: publishedAtMs + (480 - 34.9 + 1) * 1000,
});
assert.equal(stale.status, 'stale');
assert.equal(stale.applied, false);
assert.deepEqual(stale.vector36, Array(36).fill(0));
assert.deepEqual(applySparkSignalToCondition54(her54, stale).slice(18), Array(36).fill(0),
  'stale feeds exact zeros in slots 18-53');
// Boundary: exactly 480 seconds total age is still fresh.
const boundary = evaluateSparkSignal(block, {
  publishedAtMs, nowMs: publishedAtMs + (480 - 34.9) * 1000,
});
assert.equal(boundary.status, 'fresh', 'age at the 480s threshold is fresh');

// Absent and malformed: exact zeros, absent status.
for (const bad of [null, undefined, {}, { ...block, applied: false },
  { ...block, presence: 'ABSENT' }, { ...block, vector36: [0.1] },
  { ...block, schema: 'other/v1' }]) {
  const evaluation = evaluateSparkSignal(bad, { publishedAtMs, nowMs: publishedAtMs });
  assert.equal(evaluation.applied, false);
  assert.equal(evaluation.status, 'absent');
  assert.deepEqual(evaluation.vector36, Array(36).fill(0));
  assert.deepEqual(applySparkSignalToCondition54(her54, evaluation).slice(18), Array(36).fill(0));
}
// Age unavailable or publish stamp ahead of the clock: stale zeros.
assert.equal(evaluateSparkSignal(block, { publishedAtMs: null, nowMs: publishedAtMs }).status, 'stale');
assert.equal(evaluateSparkSignal(block, { publishedAtMs, nowMs: publishedAtMs - 120_000 }).status, 'stale');
// mask36 false entries feed zero, the rest exact.
const partial = evaluateSparkSignal(
  { ...block, mask36: Array.from({ length: 36 }, (_, i) => i !== 0) },
  { publishedAtMs, nowMs: publishedAtMs });
assert.equal(partial.vector36[0], 0);
assert.equal(partial.vector36[1], vector36[1]);

// Receipt lines: applied, norm, saturation, tick, age, labels exact,
// columns-live note present in both states.
const freshLine = sparkSignalReceiptLine(fresh);
for (const needle of ['spark_signal: applied true', 'norm 2.968', 'saturation 0.000',
  'tick 84963', 'age 95s',
  'state/derivative SIMULATED (rigetti.sim.qvm, not QPU), respark RECORDED-derived',
  'columns 18-53 are trained live in the served pin',
  'spark_slots_18_53_live true', '0.046310']) {
  assert.ok(freshLine.includes(needle), 'fresh receipt line carries: ' + needle);
}
const staleLine = sparkSignalReceiptLine(stale);
for (const needle of ['applied false, stale, slots 18-53 exact zero', 'tick 84963',
  'stale after 480s: producer 180s plus 300s poll slack',
  'SIMULATED (rigetti.sim.qvm, not QPU)', 'RECORDED-derived']) {
  assert.ok(staleLine.includes(needle), 'stale receipt line carries: ' + needle);
}
assert.ok(sparkSignalReceiptLine(null).includes('applied false, absent, slots 18-53 exact zero'));

// End to end through generate(): fresh spark reaches the ONNX feed in
// slots 18-53 frozen per turn, receipt labelled exact; without the
// spark evaluation the same vector is masked to zeros.
const DIMS = { n_layers: 1, n_heads: 1, head_dim: 1, state_width: 1, hebbian_dim: 1, eos_id: 2, max_seq_len: 2048 };
const fakeOrt = { Tensor: class { constructor(type, data, dims) { this.type = type; this.data = data; this.dims = dims; } dispose() {} } };
function stubSession(seen) {
  const t = () => ({ dispose() {} });
  let calls = 0;
  return {
    inputNames: ['ids', 'condition54'],
    run: async (inputs) => {
      seen.push(Array.from(inputs.condition54.data));
      calls++;
      return {
        nk: t(), nv: t(), ns: t(),
        nfast: { data: new Float32Array(1), dispose() {} },
        logits: { data: calls === 1
          ? new Float32Array([0, 0, 0, 0, 0, 5, 0, 0])
          : new Float32Array([0, 0, 5, 0, 0, 0, 0, 0]) },
      };
    },
  };
}
const seenSpark = [];
const genSpark = await generate(fakeOrt, stubSession(seenSpark), DIMS, [1, 100], {
  maxNewTokens: 4,
  initialCondition54: placed,
  condition54SparkSignal: fresh,
});
assert.equal(seenSpark.length, 2, 'prefill and decode both fed');
for (const vector of seenSpark) {
  assert.deepEqual(vector.slice(18), Array.from(Float32Array.from(vector36)),
    'spark vector36 fed exact on every step');
  assert.deepEqual(vector.slice(0, 18), Array.from(Float32Array.from(her54.slice(0, 18))));
}
assert.equal(genSpark.condition54Receipts[0].label,
  'HER54 DERIVED slots 0-17; spark_signal slots 18-53: state/derivative SIMULATED (rigetti.sim.qvm, not QPU), respark RECORDED-derived');
assert.equal(genSpark.condition54Receipts[0].live_slots, 54);
assert.equal(genSpark.condition54Receipts[0].spark_signal.applied, true);
assert.equal(genSpark.condition54Receipts[0].spark_signal.tick, 84963);
assert.ok(genSpark.condition54Receipts[0].spark_signal.columns_note.includes('trained live'));
assert.ok(!genSpark.condition54Receipts[0].spark_signal.columns_note.includes('function-preserving'));

const seenNoSpark = [];
const genNoSpark = await generate(fakeOrt, stubSession(seenNoSpark), DIMS, [1, 100], {
  maxNewTokens: 4,
  initialCondition54: placed,
});
for (const vector of seenNoSpark) {
  assert.ok(vector.slice(18).every((value) => value === 0),
    'no spark evaluation means slots 18-53 exact zero at the feed');
}
assert.ok(genNoSpark.condition54Receipts[0].label.startsWith('HER54 DERIVED'));
assert.equal(genNoSpark.condition54Receipts[0].masked_slots, '18-53 zero');
assert.equal(genNoSpark.condition54Receipts[0].spark_signal.applied, false);

// Source contracts: Talk reuses the existing sparkPoll, no new
// interval, governor untouched, receipts collapsed, console panel ids.
const chat = readFileSync(new URL('../docs/chat.js', import.meta.url), 'utf8');
const consoleJs = readFileSync(new URL('../docs/onyxx-console.js', import.meta.url), 'utf8');
const consoleHtml = readFileSync(new URL('../docs/onyxx-console.html', import.meta.url), 'utf8');
assert.ok(chat.includes('meta.spark_signal'), 'Talk reads spark_signal from the meta block sparkPoll already fetches');
assert.ok(chat.includes('sparkSignalForTurn'), 'turn evaluates the published block');
assert.ok(chat.includes('condition54SparkSignal: sparkEvaluation'), 'evaluation reaches the brain');
assert.ok(chat.includes('sparkSignalReceiptLine(sparkEvaluation)'), 'collapsed receipt line pushed');
assert.ok(chat.includes('receiptDetails('), 'receipts stay collapsed behind details');
assert.equal((chat.match(/setInterval/g) || []).length >= 1, true);
assert.ok(!chat.includes('SPARK_SIGNAL_POLL'), 'no new spark signal polling interval');
assert.ok(chat.includes('const modelResident ='), 'resident governor still present');
assert.ok(chat.includes('if (!allowPeakOnce && (peakBusy() || modelResident())) return Promise.resolve();'),
  'sparkPoll governor guard with bounded pre-turn exception');
assert.ok(chat.includes('if (sparkFlight) return sparkFlight;'), 'concurrent polls share one flight');
assert.ok(chat.includes('shouldRefreshTurnSignals'), 'long idle turns can refresh');
assert.ok(chat.includes('meta.step_signal'), 'step signal rides the same meta poll');
assert.ok(chat.includes('TEACHER_NOT_BEAST_VOICE'), 'teacher behind glass unchanged');
for (const id of ['spark-signal-applied', 'spark-signal-norm', 'spark-signal-blocks',
  'spark-signal-saturation', 'spark-signal-tick', 'spark-signal-age',
  'spark-signal-labels', 'spark-signal-detail', 'spark-signal-age-tag']) {
  assert.ok(consoleHtml.includes('id="' + id + '"'), 'console panel id present: ' + id);
  assert.ok(consoleJs.includes(id), 'console renders: ' + id);
}
assert.ok(consoleJs.includes('meta.spark_signal'), 'console counters read the meta block');
assert.ok(consoleHtml.includes('SIMULATED (Rigetti rigetti.sim.qvm, not QPU)'));
assert.ok(consoleHtml.includes('RECORDED-derived'));
assert.ok(!chat.includes('\u2014') && !consoleJs.includes('\u2014') && !consoleHtml.includes('\u2014'),
  'no em dashes');

console.log('Spark signal test passed: fresh vector36 exact into slots 18-53, HER54 hash masked, stale/absent exact zeros, labels exact, console counters, poll reuse');

// The latest matched Onyxx pair may still carry a stale simulator tick.
// The separate pointer is accepted only with its exact source tick and
// original clock, from the same producer's hash-chained window.
const {directSparkReader,DIRECT_SPARK_URL} = await import('../docs/zeref-brain/spark-signal.mjs');
const directNow = Date.UTC(2026,11,27,9,30);
const direct = {...block, source:'rigetti_producer_direct', transform:'spark-signal-homeostatic-v1',
  tick:90000, tick_at_epoch:directNow/1000-10, tick_age_seconds:10,
  generated_at_epoch:directNow/1000, source_head_tick:90000,
  source_head_sha256:'a'.repeat(64),source_tick_sha256:'a'.repeat(64),
  source_tail_sha256:'b'.repeat(64),source_tail_rows:600};
const carrier = {...block,tick_at_epoch:directNow/1000-481};
let fetchCount=0;
const choose=directSparkReader();
const wrapper=b=>({schema:"zeref-spark-latest/v1",beast_id:"bb-deada969",simulated:true,target:"rigetti.sim.qvm",tick:direct.source_head_tick,hash:direct.source_head_sha256,cond62_spark:b});
const reader=async url=>{assert.equal(url,DIRECT_SPARK_URL);fetchCount++;return wrapper(direct)};
const [a,b]=await Promise.all([choose(carrier,directNow-1000,reader,directNow),choose(carrier,directNow-1000,reader,directNow)]);
assert.equal(fetchCount,1);
assert.equal(a.block,b.block);
const directEval=evaluateSparkSignal(a.block,{publishedAtMs:a.publishedAtMs,nowMs:directNow});
assert.equal(directEval.source,'rigetti_producer_direct');
assert.equal(directEval.sourceTick,direct.source_tick_sha256);
assert.deepEqual(directEval.mask36,Array(36).fill(true));
assert.equal(directEval.ageSeconds,10);
assert.equal((await choose({...block,tick_at_epoch:directNow/1000-2},directNow,reader,directNow)).block.tick,block.tick);
assert.equal(fetchCount,1);
const expired=await choose(carrier,directNow-1000,async()=>{throw Error('offline')},directNow+481000);
assert.equal(expired.block,carrier);
assert.deepEqual(evaluateSparkSignal(expired.block,{publishedAtMs:expired.publishedAtMs,nowMs:directNow+481000}).vector36,Array(36).fill(0));
for(const bad of [{...direct,source_tick_sha256:'z'},{...direct,source_head_sha256:'c'.repeat(64)},
  {...direct,generated_at_epoch:directNow/1000+1},{...direct,label:'MEASURED'}]){
  assert.equal((await directSparkReader()(carrier,directNow-1000,async()=>wrapper(bad),directNow)).block,carrier);
}
console.log('Direct spark transport: one bounded fetch, original age, source hash and stale fail-closed PASS');

assert.equal((await directSparkReader()(carrier,directNow-1000,async()=>wrapper(undefined),directNow)).block,carrier);
assert.equal((await directSparkReader()(carrier,directNow-1000,async()=>({...wrapper(direct),hash:"b".repeat(64)}),directNow)).block,carrier);
