import assert from 'node:assert/strict';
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
const conditionTensor = tensors.find((tensor) => tensor.dims.join(',') === '1,54');
assert.ok(conditionTensor && conditionTensor.disposed, 'condition tensor should be released after generation');

await assert.rejects(
  () => generate(ort, session, dims, [1], {
    maxNewTokens: 2,
    initialCondition54: Array(54).fill(2),
  }),
  /condition54 must contain 54 finite values in \[-1,1\]/,
);

console.log('Zeref browser condition54 tensor test passed: prefill + decode, 54 values, bounds, disposal');
