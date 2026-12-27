import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generate } from '../docs/zeref-brain/core.mjs';

const tensors = [];
class TestTensor {
  constructor(type, data, dims) {
    this.type = type;
    this.data = data;
    this.dims = dims;
    this.disposed = false;
    tensors.push(this);
  }
  dispose() { this.disposed = true; }
}

const ort = { Tensor: TestTensor };
const dims = {
  n_layers: 1,
  n_heads: 1,
  head_dim: 2,
  state_width: 54,
  hebbian_dim: 1,
  eos_id: 2,
  max_seq_len: 32,
};
const condition54 = Array.from({ length: 54 }, (_, i) => (i - 27) / 54);
// Serving geometry: slots 0-17 live, slots 18-53 masked to zero (the
// trained support), frozen for the whole turn.
const expectedCondition54 = Array.from(Float32Array.from(condition54))
  .map((value, i) => (i < 18 ? value : 0));
const received = [];
const session = {
  async run(inputs) {
    assert.ok(inputs.condition54, 'condition54 must be present on every ONNX step');
    assert.deepEqual(Array.from(inputs.condition54.data), expectedCondition54);
    received.push(Array.from(inputs.condition54.data));
    const logits = received.length === 1
      ? new Float32Array([0, 0, 0, 0, 0, 5, 0, 0])
      : new Float32Array([0, 0, 5, 0, 0, 0, 0, 0]);
    return {
      logits: new TestTensor('float32', logits, [1, 4]),
      nk: new TestTensor('float32', new Float32Array(0), [1, 1, 1, 0, 2]),
      nv: new TestTensor('float32', new Float32Array(0), [1, 1, 1, 0, 2]),
      ns: new TestTensor('float32', new Float32Array(0), [1, 1, 0, 54]),
      nfast: new TestTensor('float32', new Float32Array([0.25]), [1, 1, 1]),
    };
  },
};

const result = await generate(ort, session, dims, [1], {
  maxNewTokens: 4,
  initialCondition54: condition54,
});
assert.deepEqual(result.tokenIds, [5, 2]);
assert.equal(result.stopReason, 'eos');
assert.equal(received.length, 2, 'prefill and next-token step must both receive HER54');
assert.equal(received[0].length, 54);
assert.equal(received[1].length, 54);

const vectorA = Array(54).fill(0.2);
const vectorB = Array(54).fill(-0.2);
const dynamicInputs = [];
const providerCalls = [];
const dynamicSession = {
  async run(inputs) {
    const values = Array.from(inputs.condition54.data);
    dynamicInputs.push(values);
    const zero = values.every((value) => value === 0);
    const positive = values.reduce((sum, value) => sum + value, 0) > 0;
    const logits = zero
      ? new Float32Array([0, 0, 0, 0, 0, 4, 0, 0])
      : positive
        ? new Float32Array([0, 0, 0, 0, 0, 5, 0, 0])
        : new Float32Array([0, 0, 5, 0, 0, 0, 0, 0]);
    return {
      logits: new TestTensor('float32', logits, [1, 4]),
      nk: new TestTensor('float32', new Float32Array(0), [1, 1, 1, 0, 2]),
      nv: new TestTensor('float32', new Float32Array(0), [1, 1, 1, 0, 2]),
      ns: new TestTensor('float32', new Float32Array(0), [1, 1, 0, 54]),
      nfast: new TestTensor('float32', new Float32Array([0.5]), [1, 1, 1]),
    };
  },
};
const dynamic = await generate(ort, dynamicSession, dims, [1], {
  maxNewTokens: 2,
  initialCondition54: vectorA,
  condition54Provider: ({ stage, tokenIds }) => {
    providerCalls.push({ stage, tokenIds: tokenIds.slice() });
    return stage === 'prefill' ? vectorA : vectorB;
  },
  condition54Diagnostics: true,
});
// Frozen vector: the decode step sees the same positive state, so the
// word repeats and the cap stops the turn. The old per-token feed would
// have flipped to vectorB and emitted EOS here.
assert.deepEqual(dynamic.tokenIds, [5, 5]);
assert.equal(dynamic.stopReason, 'cap');
assert.deepEqual(providerCalls.map((call) => call.stage), ['prefill'],
  'provider is read once at prefill; the vector is frozen per turn');
const maskedA = Array.from(Float32Array.from(vectorA)).map((value, i) => (i < 18 ? value : 0));
assert.deepEqual(dynamicInputs[0], maskedA, 'prefill receives slots 0-17 live, 18-53 zero');
assert.deepEqual(dynamicInputs[1], Array(54).fill(0));
assert.deepEqual(dynamicInputs[2], maskedA, 'decode receives the same frozen masked vector, not vectorB');
assert.deepEqual(dynamicInputs[3], Array(54).fill(0));
assert.equal(dynamic.condition54Receipts.length, 2);
assert.equal(dynamic.condition54Receipts[0].stage, 'prefill_seq_gt_1');
assert.equal(dynamic.condition54Receipts[1].stage, 'decode_step_1');
assert.equal(dynamic.condition54Receipts[0].c54_hash, dynamic.condition54Receipts[1].c54_hash,
  'frozen vector hashes identically across the turn');
assert.ok(dynamic.condition54Receipts.every((receipt) => receipt.label.startsWith('HER54 DERIVED slots 0-17')
  && receipt.frozen_per_turn === true && receipt.masked_slots === '18-53 zero'
  && receipt.spark_signal.applied === false));
assert.ok(dynamic.condition54Receipts.every((receipt) => receipt.logit_shift_measured));
assert.ok(dynamic.condition54Receipts.every((receipt) => receipt.max_logit_shift > 0));

const conditionTensor = tensors.find((tensor) => tensor.dims.join(',') === '1,54');
assert.ok(conditionTensor && conditionTensor.disposed, 'condition tensor should be released after generation');

await assert.rejects(
  () => generate(ort, session, dims, [1], {
    maxNewTokens: 2,
    initialCondition54: Array(54).fill(2),
  }),
  /condition54 must contain 54 finite values in \[-1,1\]/,
);

const browserSource = readFileSync(new URL('../docs/zeref-brain/brain.mjs', import.meta.url), 'utf8');
const chatSource = readFileSync(new URL('../docs/chat.js', import.meta.url), 'utf8');
const physicsSource = readFileSync(new URL('../docs/onyxx-physics-runtime.mjs', import.meta.url), 'utf8');
const modelAdapterSource = readFileSync(new URL('../docs/her54-runtime-host.mjs', import.meta.url), 'utf8');
const guestShelfSource = readFileSync(new URL('../docs/onyxx-models.mjs', import.meta.url), 'utf8');
assert.ok(guestShelfSource.includes("from './her54-runtime-host.mjs?v=talkfix1'"));
assert.ok(!browserSource.includes("conditionSpec.per_token_dynamic !== true"),
  'per-token dynamic feed is outside training support and must not be required');
assert.ok(browserSource.includes('frozen for the whole turn'));
assert.ok(browserSource.includes("rawConditioning.direct_weight_std"));
assert.ok(browserSource.includes("rawConditioning.direct_weight_spectral_norm"));
assert.ok(!browserSource.includes('refusing static-only conditioning'),
  'static frozen conditioning is the trained geometry, not a refusal case');
assert.ok(browserSource.includes("decodeTokenIds: (ids) => tokenizer.decode(ids)"));
assert.ok(chatSource.includes("runtime.feedbackToken(tokenText)"));
assert.ok(chatSource.includes("conditionProvider: condition54 ? makeTokenConditionProvider"));
assert.ok(browserSource.includes("condition62"), '62 geometry accepted beside 54 rollback');
assert.ok(chatSource.includes("conditionStepSignal: stepEvaluation"));
assert.ok(physicsSource.includes("function feedbackToken(tokenText)"));
assert.ok(modelAdapterSource.includes("feedbackToken(tokenText) {"));
assert.ok(modelAdapterSource.includes("return physicsRuntime.feedbackToken(tokenText);"));
assert.ok(chatSource.includes("experimental.appendExperimentalTurn"));
assert.ok(chatSource.includes("experimental.retrieveExperimentalTurns"));

// Shared cond62 builder golden parity with beastbox/cond62.py
// (tests/test_cond62.py in The-beast-box-). Same inputs, injected
// now, bit-identical float32 vector and present mask.
{
  const { buildCond62 } = await import('../docs/zeref-brain/cond62.mjs');
  const { assembleCondition62 } = await import('../docs/zeref-brain/conditioning.mjs');
  const dyn12 = [0.1, -0.2, 0.0, 0.3, -0.4, 0.5, -0.6, 0.7, -0.8, 0.9, -1.0, 0.25];
  const body = [0.0, 0.11, -0.22, 0.33, -0.44, 0.55];
  const spark = Array.from({ length: 36 }, (_, i) => ((i % 7) - 3) / 10);
  const step = [0.1, 0.2, 0.3, 0.0, -0.5, 0.0, 0.5, -0.1];
  const built = buildCond62({
    scope: 'browser', nowMs: 1000000000,
    dyn12: { values: dyn12, age_s: 10, source: 'browser:test', label: 'DERIVED' },
    her54Body: { values: body, age_s: 10, source: 'browser:test', label: 'DERIVED' },
    spark: { vector36: spark, mask36: Array(36).fill(true), applied: true,
      presence: 'PRESENT', tick: 42, tick_at_epoch: 999990, source: 'test' },
    step: { vector8: step, mask8: Array(8).fill(true),
      slot_presence: Array(8).fill('PRESENT'), runner_age_seconds: 100,
      age_seconds: 10, source: 'test' },
  });
  assert.equal(built.vector62.length, 62);
  assert.deepEqual(built.presentMask, Array(62).fill(true));
  assert.deepEqual(built.vector62.slice(0, 18),
    [...dyn12, ...body].map((v) => Math.fround(v)));
  assert.equal(built.vector62[12], 0, 'present zero body slot stays present');
  assert.equal(built.presentMask[12], true);
  assert.equal(built.receipt.blocks.step.slot_ages_seconds[2], 110);
  assert.equal(built.receipt.blocks.respark.label, 'RECORDED-derived');
  const stale = buildCond62({
    scope: 'browser', nowMs: 1000000000,
    her54Body: { values: body, age_s: 901, source: 'browser:test' },
  });
  assert.deepEqual(stale.vector62.slice(12, 18), Array(6).fill(0));
  assert.deepEqual(stale.presentMask.slice(12, 18), Array(6).fill(false));
  assert.deepEqual(stale.slotPresence.slice(12, 18), Array(6).fill('STALE'));
  assert.throws(() => buildCond62({
    scope: 'guest', nowMs: 0,
    dyn12: { values: dyn12, age_s: 0, source: 'guest:routed_public_d12' },
  }), /provenance/, 'source name alone does not authorize guest data');
  const { guestBlock } = await import('../docs/zeref-brain/cond62.mjs');
  const guestBuilt = buildCond62({
    scope: 'guest', nowMs: 1000000000,
    dyn12: guestBlock({ values: dyn12, age_s: 10, producer: 'guest_routed_d12' }),
    her54Body: guestBlock({ values: body, age_s: 10, producer: 'routed_quantum_band' }),
  });
  assert.deepEqual(guestBuilt.vector62.slice(0, 18), built.vector62.slice(0, 18));
  assert.throws(() => guestBlock({ values: dyn12, age_s: 0, producer: 'owner_her54' }),
    /allowlist/);
  const assembled = assembleCondition62({
    her54: [...dyn12, ...body, ...Array(36).fill(0)], nowMs: 1000 });
  assert.deepEqual(assembled.vector62.slice(0, 18),
    [...dyn12, ...body].map((v) => Math.fround(v)));
  assert.equal(assembled.receipt.blocks.her54_body.presence, 'PRESENT');
}

console.log('Zeref browser condition54 tensor test passed: HER54 DERIVED masked to slots 0-17 without spark, frozen per turn, state hashes, logit shifts, trained-weight gate, isolated retrieval, bounds, disposal');
