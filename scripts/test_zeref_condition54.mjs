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
const expectedCondition54 = Array.from(Float32Array.from(condition54));
const received = [];
const session = {
  async run(inputs) {
    assert.ok(inputs.condition54, 'condition54 must be present on every ONNX step');
    assert.deepEqual(Array.from(inputs.condition54.data), expectedCondition54);
    received.push(Array.from(inputs.condition54.data));
    const logits = received.length === 1
      ? new Float32Array([0, 0, 0, 5])
      : new Float32Array([0, 0, 5, 0]);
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
assert.deepEqual(result.tokenIds, [3, 2]);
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
      ? new Float32Array([0, 5, 0, 0])
      : positive
        ? new Float32Array([0, 0, 0, 5])
        : new Float32Array([0, 0, 5, 0]);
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
assert.deepEqual(dynamic.tokenIds, [3, 2]);
assert.deepEqual(providerCalls.map((call) => call.stage), ['prefill', 'decode_step_1']);
assert.deepEqual(dynamicInputs[0], Array.from(Float32Array.from(vectorA)));
assert.deepEqual(dynamicInputs[1], Array(54).fill(0));
assert.deepEqual(dynamicInputs[2], Array.from(Float32Array.from(vectorB)));
assert.deepEqual(dynamicInputs[3], Array(54).fill(0));
assert.equal(dynamic.condition54Receipts.length, 2);
assert.equal(dynamic.condition54Receipts[0].stage, 'prefill_seq_gt_1');
assert.equal(dynamic.condition54Receipts[1].stage, 'decode_step_1');
assert.notEqual(dynamic.condition54Receipts[0].c54_hash, dynamic.condition54Receipts[1].c54_hash);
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
assert.ok(guestShelfSource.includes("from './her54-runtime-host.mjs?v=teacher2'"));
assert.ok(browserSource.includes("conditionSpec.per_token_dynamic !== true"));
assert.ok(browserSource.includes("conditionSpec.direct_weight_std"));
assert.ok(browserSource.includes("conditionSpec.direct_weight_spectral_norm"));
assert.ok(browserSource.includes("typeof opts.condition54Provider !== 'function'"));
assert.ok(browserSource.includes("decodeTokenIds: (ids) => tokenizer.decode(ids)"));
assert.ok(chatSource.includes("runtime.feedbackToken(tokenText)"));
assert.ok(chatSource.includes("condition54Provider: condition54 ? makeTokenConditionProvider"));
assert.ok(physicsSource.includes("function feedbackToken(tokenText)"));
assert.ok(modelAdapterSource.includes("feedbackToken(tokenText) {"));
assert.ok(modelAdapterSource.includes("return physicsRuntime.feedbackToken(tokenText);"));
assert.ok(chatSource.includes("experimental.appendExperimentalTurn"));
assert.ok(chatSource.includes("experimental.retrieveExperimentalTurns"));

console.log('Zeref browser condition54 tensor test passed: dynamic per-token feedback, state hashes, logit shifts, trained-weight gate, isolated retrieval, bounds, disposal');
