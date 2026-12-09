import assert from 'node:assert/strict';
import { createHeartbeatRecord } from '../docs/zeref-brain/heartbeat.mjs';

const before = {
  identity: 'bb-deada969',
  tick: 4,
  dimensions: 54,
  coreDimensions: 12,
  expansionDimensions: 42,
  observed: 54,
  gain: 1.2,
  state: Array(54).fill(0.1),
};
const after = { ...before, tick: 5, state: Array.from({ length: 54 }, (_, i) => Math.sin(0.1 * 1.2 + i / 100)) };
const condition54 = after.state;
const record = await createHeartbeatRecord({
  kind: 'zeref',
  inputText: 'hello',
  outputText: 'world',
  physicsBefore: before,
  physicsAfter: after,
  model: { id: 'pinned-zeref', source: 'browser-onnx', conditioning: 'prompt_only' },
  condition54,
  feedback: { runtimeAdvanced: true, independentThought: true },
  versions: { test: 'unit' },
});
assert.equal(record.schema, 'zeref-heartbeat/v1');
assert.equal(record.identity, 'bb-deada969');
assert.equal(record.tick, 5);
assert.equal(record.state.dimensions, 54);
assert.equal(record.state.coreDimensions, 12);
assert.equal(record.state.expansionDimensions, 42);
assert.equal(record.state.after.length, 54);
assert.equal(record.recurrence.equation, 'N_next = sin(p*N + u)');
assert.equal(record.model.conditioning, 'prompt_only');
assert.equal(record.model.condition54Sha256, null);
const conditioned = await createHeartbeatRecord({
  model: { conditioning: 'onnx_condition54' },
  condition54,
});
assert.equal(conditioned.model.condition54Sha256.length, 64);
assert.equal(record.body.status, 'not_connected_to_this_chat_turn');
assert.equal(record.feedback.runtimeAdvanced, true);
assert.equal(record.input.sha256.length, 64);
assert.equal(record.output.sha256.length, 64);
await assert.rejects(() => createHeartbeatRecord({ identity: 'random-id' }), /canonical Zeref identity/);
await assert.rejects(() => createHeartbeatRecord({ kind: 'unknown' }), /unsupported heartbeat kind/);
const invalidCondition = await createHeartbeatRecord({ condition54: Array(54).fill(2) });
assert.equal(invalidCondition.model.condition54Sha256, null);
assert.equal(invalidCondition.state.after, null);
console.log('Zeref CNS heartbeat: identity, HER54 dimensions, recurrence, model conditioning, hashes, and disconnected body status passed.');
