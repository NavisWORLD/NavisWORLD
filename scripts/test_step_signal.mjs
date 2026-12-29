// Step signal and conditioning geometry contract: condition54 pins
// still load (rollback), condition62 pins assemble HER54 0-17 plus
// spark 18-53 plus step 54-61, mismatched manifest and graph refuse,
// runner and round slots fresh-gated at 480 seconds, absent block
// falls back to manifest pin/cycle/lessons labelled DERIVED with age,
// runner t never faked from a display counter, HER54 receipt runner
// step only with a fresh stamp, columns notes manifest-driven, and
// the vector frozen per turn whatever per_token_dynamic says.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  resolveConditioningSpec, assembleConditionVector, capturePrefillCondition62,
  sparkColumnsNote, stepColumnsNote,
} from '../docs/zeref-brain/conditioning.mjs';
import {
  evaluateStepSignal, stepSignalVectorFromCounters,
  stepSignalReceiptLine, applyStepSignalToCondition62,
  STEP_SIGNAL_SCHEMA, STEP_SIGNAL_STALE_AFTER_SECONDS, STEP_SLOT_MAP, shouldRefreshTurnSignals,
} from '../docs/zeref-brain/step-signal.mjs';
import { evaluateSparkSignal } from '../docs/zeref-brain/spark-signal.mjs';
import { generate, maskCondition62, maskConditionVector } from '../docs/zeref-brain/core.mjs';

assert.equal(STEP_SIGNAL_STALE_AFTER_SECONDS, 480);
assert.deepEqual(STEP_SLOT_MAP.map((slot) => slot.slot), [54, 55, 56, 57, 58, 59, 60, 61]);
assert.deepEqual(STEP_SLOT_MAP.map((slot) => slot.label), [
  'DERIVED', 'DERIVED', 'RECORDED-derived', 'RECORDED-derived',
  'RECORDED-derived', 'DERIVED', 'DERIVED', 'DERIVED',
]);

const manifest54 = {
  provenance: { training_steps: 54704, release_tag: 'zeref-006-cycle-114-ade3a6f07cf0',
    exported_at: '2026-12-25T16:34:17+0000' },
  conditioning: { input: 'condition54', dimensions: 54, path: 'cond54_direct',
    spark_slots_18_53_live: true,
    cond_in_column_norms: { slots_0_11: 0.245, slots_12_17: 0.051, slots_18_53: 0.04631038010120392 },
    per_token_dynamic: true },
  ledger_accounting: { S_taught_lessons: 5749 },
};
const manifest62 = {
  ...manifest54,
  conditioning: { input: 'condition62', dimensions: 62, path: 'cond62_direct',
    spark_slots_18_53_live: true, step_slots_54_61_live: true,
    cond_in_column_norms: { slots_0_11: 0.245, slots_12_17: 0.051,
      slots_18_53: 0.04631038010120392, slots_54_61: 0.021 },
    step_slot_map: { '54': 'pin_step_log', '61': 'lessons_log' },
    per_token_dynamic: true },
};

// Geometry resolution: 54 rollback and 62 acceptance, frozen contract
// corrected even when the manifest field claims per-token dynamic.
const spec54 = resolveConditioningSpec(manifest54);
assert.equal(spec54.dimensions, 54);
assert.equal(spec54.path, 'cond54_direct');
assert.equal(spec54.frozenPerTurn, true);
assert.equal(spec54.perTokenDynamic, false);
assert.equal(spec54.stalePerTokenDynamicField, true);
const spec62 = resolveConditioningSpec(manifest62);
assert.equal(spec62.dimensions, 62);
assert.equal(spec62.stepSlotsLive, true);
assert.equal(resolveConditioningSpec({}), null, 'no conditioning declared resolves null');
assert.equal(resolveConditioningSpec(null), null);

// Mismatch refusal at resolve time.
for (const bad of [
  { conditioning: { input: 'condition62', dimensions: 54, path: 'cond62_direct' } },
  { conditioning: { input: 'condition54', dimensions: 62, path: 'cond54_direct' } },
  { conditioning: { input: 'condition62', dimensions: 62, path: 'cond54_direct' } },
  { conditioning: { input: 'condition99', dimensions: 99, path: 'cond99_direct' } },
  { conditioning: { input: 'condition54', dimensions: 54, path: 'cond54_direct',
    step_slots_54_61_live: true } },
  { conditioning: { input: 'condition62', dimensions: 62, path: 'cond62_direct',
    cond_in_column_norms: { slots_54_61: -1 } } },
]) {
  assert.throws(() => resolveConditioningSpec(bad), /refusing|must be/,
    'contradictory manifest refused: ' + JSON.stringify(bad.conditioning));
}

// Columns notes are manifest-driven, never the old fixed zero claim.
assert.ok(sparkColumnsNote(manifest54).includes('trained live'));
assert.ok(sparkColumnsNote(manifest54).includes('0.046310'));
assert.ok(!sparkColumnsNote(manifest54).includes('function-preserving'));
assert.ok(stepColumnsNote(manifest62).includes('trained live'));
assert.ok(stepColumnsNote(manifest54).includes('no step slots'));
assert.ok(sparkColumnsNote(null).includes('no zero-column claim'));
const deadManifest = { conditioning: { input: 'condition54', dimensions: 54,
  path: 'cond54_direct', spark_slots_18_53_live: false,
  cond_in_column_norms: { slots_18_53: 0 } } };
assert.ok(sparkColumnsNote(deadManifest).includes('function-preserving for this pin'));

// Contract transforms, exact formulas.
const counters = { pin_step: 54704, cycle: 114, runner_t: 123456789,
  lessons: 5749, applied_in_round: 37 };
const transformed = stepSignalVectorFromCounters(counters);
assert.deepEqual(transformed.mask8, Array(8).fill(true));
assert.ok(Math.abs(transformed.vector8[0] - Math.tanh(Math.log10(54704 / 14000))) < 1e-12);
assert.ok(Math.abs(transformed.vector8[1] - Math.tanh(Math.log10(114 / 10))) < 1e-12);
assert.ok(Math.abs(transformed.vector8[2]
  - Math.tanh((Math.log10(123456789) - 9) / 2)) < 1e-12);
assert.ok(Math.abs(transformed.vector8[3]
  - 0.5 * Math.sin(2 * Math.PI * ((123456789 % 1e6) / 1e6))) < 1e-12);
assert.ok(Math.abs(transformed.vector8[5]
  - 0.5 * Math.sin(2 * Math.PI * (37 / 320))) < 1e-12);
assert.ok(Math.abs(transformed.vector8[7] - Math.tanh(Math.log10(5749 / 1000))) < 1e-12);
const emptyCounters = stepSignalVectorFromCounters({});
assert.deepEqual(emptyCounters.mask8, Array(8).fill(false));
assert.deepEqual(emptyCounters.vector8, Array(8).fill(0));
const roundZero = stepSignalVectorFromCounters({ applied_in_round: 0 });
assert.equal(roundZero.mask8[5], true, 'round phase zero is a real value');
assert.equal(roundZero.vector8[6], 0.5);

const nowMs = Date.parse('2026-12-25T17:34:17Z');
const freshBlock = {
  schema: STEP_SIGNAL_SCHEMA, presence: 'PRESENT',
  vector8: transformed.vector8, mask8: transformed.mask8, counters,
  generated_at: new Date(nowMs - 60000).toISOString(),
};
const fresh = evaluateStepSignal(freshBlock,
  { publishedAtMs: nowMs - 60000, nowMs, manifest: manifest62 });
assert.equal(fresh.status, 'fresh');
assert.equal(fresh.applied, true);
assert.deepEqual(fresh.vector8, transformed.vector8);
assert.equal(fresh.ageSeconds, 60);
assert.ok(fresh.slots.every((slot) => slot.status === 'fresh'));
// During a split deployment, the browser still serves older weights.
// Do not feed a newer checkpoint's pin/cycle/lesson or round slots.
const newAuthority = { ...counters, pin_step: 56944, cycle: 121, lessons: 6500 };
const remote = stepSignalVectorFromCounters(newAuthority);
const mismatch = evaluateStepSignal(
  {...freshBlock, counters: newAuthority, vector8: remote.vector8, mask8: remote.mask8},
  {publishedAtMs: nowMs - 60000, nowMs, manifest: manifest62});
assert.equal(mismatch.pinMismatch, true);
assert.equal(mismatch.servedPin, 54704);
assert.equal(mismatch.carrierPin, 56944);
assert.equal(mismatch.status, 'partial');
assert.deepEqual(mismatch.mask8, [true,true,true,true,true,false,false,true]);
assert.deepEqual(mismatch.vector8.slice(0,5), transformed.vector8.slice(0,5));
assert.deepEqual(mismatch.vector8.slice(5,7), [0,0]);
assert.equal(mismatch.vector8[7], transformed.vector8[7]);
assert.equal(mismatch.slots[5].status, 'pin_mismatch');
assert.equal(mismatch.counters.applied_in_round, null);
assert.ok(stepSignalReceiptLine(mismatch).includes('served pin 54704 differs from authority 56944'));

// A new publish cannot renew the age of the earlier hardware runner.
const runnerOld = evaluateStepSignal({...freshBlock, runner_age_seconds: 421},
  {publishedAtMs: nowMs - 60000, nowMs, manifest: manifest62});
assert.equal(runnerOld.status, 'partial');
assert.deepEqual(runnerOld.vector8.slice(2, 5), [0, 0, 0]);
assert.deepEqual(runnerOld.mask8.slice(2, 5), [false, false, false]);
assert.equal(runnerOld.slots[2].ageSeconds, 481);
assert.equal(runnerOld.slots[2].status, 'stale');
assert.equal(runnerOld.slots[5].status, 'fresh');
const runnerBoundary = evaluateStepSignal({...freshBlock, runner_age_seconds: 420},
  {publishedAtMs: nowMs - 60000, nowMs, manifest: manifest62});
assert.equal(runnerBoundary.status, 'fresh');
assert.equal(runnerBoundary.slots[2].ageSeconds, 480);
const badRunner = evaluateStepSignal({...freshBlock, runner_age_seconds: -1},
  {publishedAtMs: nowMs - 60000, nowMs, manifest: manifest62});
assert.deepEqual(badRunner.vector8.slice(2, 5), [0, 0, 0]);
const freshSpark = {status:'fresh', ageSeconds: 60};
assert.equal(shouldRefreshTurnSignals(freshSpark, fresh, null, nowMs), false);
assert.equal(shouldRefreshTurnSignals(freshSpark, runnerOld, null, nowMs), true);
assert.equal(shouldRefreshTurnSignals(freshSpark, runnerOld, nowMs - 29999, nowMs), false);
assert.equal(shouldRefreshTurnSignals(freshSpark, runnerOld, nowMs - 30000, nowMs), true);
assert.equal(shouldRefreshTurnSignals({...freshSpark, ageSeconds: 301}, fresh, null, nowMs), true);
assert.equal(shouldRefreshTurnSignals(freshSpark, runnerBoundary, null, nowMs), true);
assert.equal(shouldRefreshTurnSignals(null, null, null, nowMs), true);
const freshLine = stepSignalReceiptLine(fresh);
for (const needle of ['54 pin_step_log=', 'DERIVED', '56 runner_t_log=',
  'RECORDED-derived', '59 round_phase_sin=', '61 lessons_log=',
  'frozen per turn', 'trained live']) {
  assert.ok(freshLine.includes(needle), 'step receipt carries: ' + needle);
}

// Mask applied: masked slots feed exact zero even with values present.
const partialBlock = { ...freshBlock,
  mask8: [true, true, false, false, false, true, true, true] };
const partial = evaluateStepSignal(partialBlock,
  { publishedAtMs: nowMs - 60000, nowMs, manifest: manifest62 });
assert.equal(partial.status, 'partial');
assert.deepEqual(partial.vector8.slice(2, 5), [0, 0, 0]);
assert.equal(partial.runnerLive, false);

// Stale block: runner and round exact zero stale, slow counters from
// the manifest labelled DERIVED with the manifest age.
const stale = evaluateStepSignal(freshBlock,
  { publishedAtMs: nowMs - 600000, nowMs, manifest: manifest62 });
assert.equal(stale.blockStatus, 'stale');
assert.deepEqual(stale.vector8.slice(2, 7), Array(5).fill(0));
assert.deepEqual(stale.mask8, [true, true, false, false, false, false, false, true]);
assert.equal(stale.slots[2].status, 'stale');
assert.equal(stale.slots[0].status, 'derived_fallback');
assert.ok(Math.abs(stale.vector8[0] - transformed.vector8[0]) < 1e-12,
  'pin slot recomputed from manifest provenance');
assert.ok(stale.slots[0].ageSeconds > 3000, 'manifest age shown, not hidden');

// Absent block on a 62 manifest: same fallback, runner ABSENT.
const absent = evaluateStepSignal(null, { nowMs, manifest: manifest62 });
assert.equal(absent.status, 'partial');
assert.equal(absent.source, 'manifest_fallback');
assert.deepEqual(absent.vector8.slice(2, 7), Array(5).fill(0));
assert.equal(absent.slots[5].status, 'absent');
assert.equal(absent.counters.runner_t, null, 'runner t never faked');
assert.ok(stepSignalReceiptLine(absent).includes('ABSENT'));

// Absent block and no manifest: exact zeros, applied false.
const nothing = evaluateStepSignal(null, { nowMs });
assert.equal(nothing.applied, false);
assert.deepEqual(nothing.vector8, Array(8).fill(0));

// Invalid vector with fresh counters: recomputed from counters.
const invalidVector = evaluateStepSignal(
  { ...freshBlock, vector8: [2, 0, 0, 0, 0, 0, 0, 0], mask8: Array(8).fill(true) },
  { publishedAtMs: nowMs - 60000, nowMs, manifest: manifest62 });
assert.equal(invalidVector.source, 'step_signal_counters_recomputed');
assert.deepEqual(invalidVector.vector8, transformed.vector8);

// HER54 receipt runner step: fresh stamp only, round stays absent.
const her54Fresh = evaluateStepSignal(null, { nowMs, manifest: manifest62,
  her54Receipt: {schema:"onyxx-her54-receipt/v1",phase2:{status:"PASS"},spark_live_step:123456789,
    spark_live_step_at:new Date(nowMs-120000).toISOString(),generated_at_utc:new Date(nowMs-120000).toISOString()} });
assert.equal(her54Fresh.mask8[2], true);
assert.ok(Math.abs(her54Fresh.vector8[2] - transformed.vector8[2]) < 1e-12);
assert.equal(her54Fresh.slots[2].source, 'HER54 receipt spark_live_step');
assert.deepEqual(her54Fresh.vector8.slice(5, 7), [0, 0], 'round slots stay absent');
const her54Stale = evaluateStepSignal(null, { nowMs, manifest: manifest62,
  her54Receipt: {schema:"onyxx-her54-receipt/v1",phase2:{status:"PASS"},spark_live_step:123456789,
    spark_live_step_at:new Date(nowMs-600000).toISOString(),generated_at_utc:new Date(nowMs-600000).toISOString()} });
assert.equal(her54Stale.mask8[2], false, 'stale HER54 receipt runner step refused');
assert.equal(her54Stale.vector8[2], 0);

// Vector assembly: 54 rollback length, 62 length, hash features gone.
const her54 = Array.from({ length: 54 }, (_, i) => (i + 1) / 100);
const sparkBlock = {
  schema: 'beastbox-spark-signal/v1', applied: true, presence: 'PRESENT',
  vector36: Array.from({ length: 36 }, (_, i) => (i - 18) / 40),
  mask36: Array(36).fill(true), norm: 2.968, saturation_fraction: 0,
  tick: 84963, tick_age_seconds: 10,
};
const sparkFresh = evaluateSparkSignal(sparkBlock,
  { publishedAtMs: nowMs, nowMs, manifest: manifest62 });
assert.ok(sparkFresh.columnsNote.includes('trained live'),
  'spark evaluation carries the manifest-driven columns note');
const assembled54 = assembleConditionVector({ dimensions: 54, her54,
  sparkEvaluation: sparkFresh, stepEvaluation: fresh });
assert.equal(assembled54.length, 54, '54 pin assembles 54, step slots dropped');
assert.deepEqual(assembled54.slice(0, 18), her54.slice(0, 18).map((v) => Math.fround(v)));
assert.deepEqual(assembled54.slice(18), sparkBlock.vector36.map((v) => Math.fround(v)));
const assembled62 = assembleConditionVector({ dimensions: 62, her54,
  sparkEvaluation: sparkFresh, stepEvaluation: fresh });
assert.equal(assembled62.length, 62);
assert.deepEqual(assembled62.slice(54), transformed.vector8.map((v) => Math.fround(v)));
const assembledStale = assembleConditionVector({ dimensions: 62, her54,
  sparkEvaluation: null, stepEvaluation: stale });
assert.deepEqual(assembledStale.slice(18, 54), Array(36).fill(0),
  'no fresh spark means slots 18-53 exact zero, hash features never fed');
assert.deepEqual(assembledStale.slice(56, 61), Array(5).fill(0));
assert.throws(() => assembleConditionVector({ dimensions: 61, her54 }), /54 or 62/);
assert.deepEqual(applyStepSignalToCondition62(assembled62, stale).slice(54),
  stale.vector8);

// Mask: step slots survive only with the step-labelled path.
assert.deepEqual(Array.from(maskCondition62(assembled62).slice(18)), Array(44).fill(0));
assert.deepEqual(
  Array.from(maskCondition62(assembled62, { sparkSignal: true, stepSignal: true }).slice(54)),
  Array.from(Float32Array.from(transformed.vector8)));
assert.throws(() => maskConditionVector(Array(62).fill(2), { dimensions: 62 }),
  /condition62 must contain 62/);

// End to end through generate(): 62 graph fed exact frozen vector,
// 54 rollback graph fed 54, mismatched spec and graph refused.
const DIMS = { n_layers: 1, n_heads: 1, head_dim: 1, state_width: 54,
  hebbian_dim: 1, eos_id: 2, max_seq_len: 2048 };
const fakeOrt = { Tensor: class {
  constructor(type, data, dims) { this.type = type; this.data = data; this.dims = dims; }
  dispose() {}
} };
function stubSession(inputNames, seen) {
  const t = () => ({ dispose() {} });
  let calls = 0;
  return {
    inputNames,
    run: async (inputs) => {
      const name = inputNames.find((n) => n.startsWith('condition'));
      seen.push({ name, dims: inputs[name].dims.slice(),
        data: Array.from(inputs[name].data) });
      calls++;
      return { nk: t(), nv: t(), ns: t(),
        nfast: { data: new Float32Array(1), dispose() {} },
        logits: { data: calls === 1
          ? new Float32Array([0, 0, 0, 0, 0, 5, 0, 0])
          : new Float32Array([0, 0, 5, 0, 0, 0, 0, 0]) } };
    },
  };
}
const frozenPrefill = capturePrefillCondition62({ her54, sparkEvaluation: sparkFresh,
  stepEvaluation: fresh, nowMs });
const afterExpiry = capturePrefillCondition62({ her54, sparkEvaluation: null,
  stepEvaluation: stale, nowMs: nowMs + 600000 });
assert.deepEqual(frozenPrefill.vector62, assembled62);
assert.equal(frozenPrefill.capturedAtMs, nowMs);
assert.notEqual(frozenPrefill.receipt.vector_sha256, afterExpiry.receipt.vector_sha256);
assert.equal(frozenPrefill.presentMask.slice(18,54).filter(Boolean).length, 36);
assert.equal(afterExpiry.presentMask.slice(18,54).filter(Boolean).length, 0);
assert.throws(() => { frozenPrefill.vector62[18] = 0; }, TypeError);
const seen62 = [];
const gen62 = await generate(fakeOrt, stubSession(['ids', 'condition62'], seen62),
  DIMS, [1, 100], { maxNewTokens: 4, conditioning: spec62,
    initialCondition: assembledStale,
    conditionProvider: ({ stage }) => {
      assert.equal(stage, 'prefill');
      return frozenPrefill.vector62.slice();
    },
    conditionSparkSignal: sparkFresh, conditionStepSignal: fresh });
assert.equal(seen62.length, 2);
for (const feed of seen62) {
  assert.equal(feed.name, 'condition62');
  assert.deepEqual(feed.dims, [1, 62]);
  assert.deepEqual(feed.data, Array.from(Float32Array.from(assembled62)),
    'fixed nonzero cond62 fed exact at prefill and decode, frozen');
}
assert.equal(gen62.conditionReceipts[0].dimensions, 62);
assert.equal(gen62.conditionReceipts[0].frozen_per_turn, true);
assert.equal(gen62.conditionReceipts[0].per_token_dynamic, false);
assert.equal(gen62.conditionReceipts[0].step_signal.applied, true);
assert.equal(gen62.conditionReceipts[0].step_signal.slots.length, 8);
assert.ok(gen62.conditionReceipts[0].spark_signal.columns_note.includes('trained live'));
assert.equal(gen62.conditionReceipts[0].condition_hash,
  gen62.conditionReceipts[1].condition_hash, 'frozen hash across the turn');
assert.equal(gen62.conditionReceipts[0].condition_hash, frozenPrefill.receipt.vector_sha256, 'actual core hash matches historical prefill capture after expiry');

const seen54 = [];
const gen54 = await generate(fakeOrt, stubSession(['ids', 'condition54'], seen54),
  DIMS, [1, 100], { maxNewTokens: 4, conditioning: spec54,
    initialCondition: assembled54, conditionSparkSignal: sparkFresh });
assert.deepEqual(seen54[0].dims, [1, 54], 'old 54 pin still served at 54');
assert.equal(gen54.conditionReceipts[0].step_signal, null);

await assert.rejects(
  () => generate(fakeOrt, stubSession(['ids', 'condition54'], []), DIMS, [1, 100],
    { conditioning: spec62, initialCondition: assembled62 }),
  /refusing a mismatched conditioning geometry/,
  '62 manifest into a 54 graph refused');
await assert.rejects(
  () => generate(fakeOrt, stubSession(['ids', 'condition62'], []), DIMS, [1, 100],
    { conditioning: spec54, initialCondition: assembled54 }),
  /refusing a mismatched conditioning geometry/,
  '54 manifest into a 62 graph refused');
await assert.rejects(
  () => generate(fakeOrt,
    stubSession(['ids', 'condition54', 'condition62'], []), DIMS, [1, 100], {}),
  /ambiguous/, 'both condition inputs refused');

// Source contracts: Talk reads step_signal from the same meta poll,
// one bounded first-turn fetch on LIGHT_TALK, receipts collapsed with
// step line inside, console step card ids, cache busts bumped.
const chat = readFileSync(new URL('../docs/chat.js', import.meta.url), 'utf8');
const consoleJs = readFileSync(new URL('../docs/onyxx-console.js', import.meta.url), 'utf8');
const consoleHtml = readFileSync(new URL('../docs/onyxx-console.html', import.meta.url), 'utf8');
const index = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');
assert.ok(chat.includes('meta.step_signal'), 'Talk reads step_signal from the meta poll');
assert.ok(chat.includes('conditionStepSignal: stepEvaluation'));
assert.ok(chat.includes('capturePrefillCondition62') && chat.includes("capturePrefill && stage === 'prefill'") && chat.includes('source age at prefill') && chat.includes('corePrefill?.condition_hash === built.receipt.vector_sha256'));
assert.ok(chat.includes('stepSignalReceiptLine(stepEvaluation)'));
assert.ok(chat.includes('shouldRefreshTurnSignals'), 'bounded refresh policy is wired');
assert.ok(chat.includes('sparkPoll(true)'), 'bounded first-turn fetch bypasses governor once');
assert.ok(chat.includes('sleep(2500)'), 'first-turn wait bounded');
assert.ok(chat.includes("step-signal.mjs?v=step3-clock"), 'step module cache bust');
assert.ok(chat.includes("brain.mjs?v=lean2"), 'brain cache bust');
assert.ok(index.includes('chat.js?v=devicewire1'), 'chat cache bust');
assert.ok(consoleHtml.includes('onyxx-console.js?v=galaxy3'), 'console cache bust');
assert.ok(!chat.includes('spark1') && !index.includes('spark1')
  && !consoleHtml.includes('spark1'), 'stale spark1 cache bust gone');
for (const id of ['step-signal-applied', 'step-signal-detail', 'step-signal-vector',
  'step-signal-counters', 'step-signal-age', 'step-signal-labels',
  'step-signal-columns', 'step-signal-age-tag']) {
  assert.ok(consoleHtml.includes('id="' + id + '"'), 'console step card id: ' + id);
  assert.ok(consoleJs.includes(id), 'console renders: ' + id);
}
assert.ok(consoleJs.includes('meta.step_signal'));
assert.ok(!chat.includes('columns 18-53 are zero until'));
assert.ok(!consoleHtml.includes('columns 18-53 are zero until')
  && !consoleHtml.includes('Columns 18-53 are zero until'));
assert.ok(!chat.includes('\u2014') && !consoleJs.includes('\u2014')
  && !consoleHtml.includes('\u2014'), 'no em dashes');

console.log('Step signal test passed: 54 rollback and 62 acceptance, mismatch refusal, '
  + 'fresh vector8 exact, stale and absent runner zeros, manifest fallback labelled, '
  + 'HER54 receipt gate, columns notes manifest-driven, frozen per turn, console card');
await import('./test_turn_grounding.mjs');

await import('./test_onyxx_pair.mjs');
const independent = {schema:'onyxx-her54-receipt/v1',phase2:{status:'PASS'},spark_live_step:123500000,
  spark_live_step_at:new Date(nowMs - 10000).toISOString(),
  generated_at_utc:new Date(nowMs).toISOString()};
for (const elapsed of [60,600]) {
  const recovered = evaluateStepSignal({...freshBlock,runner_age_seconds:430},
    {nowMs, publishedAtMs:nowMs-1000*elapsed,manifest:manifest62,her54Receipt:independent});
  assert.equal(recovered.runnerLive,true);
  assert.equal(recovered.slots[2].ageSeconds,10);
  assert.equal(recovered.slots[2].label,'RECORDED-derived');
  assert.equal(recovered.mask8[5],elapsed===60);
  const sent = assembleConditionVector({dimensions:62,her54,stepEvaluation:recovered,nowMs});
  assert.deepEqual(sent.slice(54),recovered.vector8.map(Math.fround));
}
for (const age of [481,-1,null]) {
  const r = evaluateStepSignal({...freshBlock,runner_age_seconds:430},
    {nowMs,publishedAtMs:nowMs-60000,manifest:manifest62,
      her54Receipt:{...independent,spark_live_step_at:age===null ? null : new Date(nowMs-age*1000).toISOString()}});
  assert.deepEqual(r.mask8.slice(2,5),[false,false,false]);
  assert.deepEqual(r.vector8.slice(2,5),[0,0,0]);
}
for(const js of [chat,consoleJs]) assert.ok(js.includes('reader.freshestPair('));

const {newestRunnerReceipt} = await import('../docs/zeref-brain/step-signal.mjs');
const nextRunner = {...independent, spark_live_step_at:new Date(nowMs - 5000).toISOString()};
const futureRunner = {...independent, spark_live_step_at:new Date(nowMs + 5000).toISOString()};
assert.equal(newestRunnerReceipt([independent,nextRunner,futureRunner], nowMs), nextRunner);
assert.equal(newestRunnerReceipt([null, futureRunner], nowMs), null);

assert.equal(newestRunnerReceipt([{...independent,phase2:{status:'FAIL'}}],nowMs),null);
assert.equal(newestRunnerReceipt([{...independent,generated_at_utc:new Date(nowMs-11000).toISOString()}],nowMs),null);
