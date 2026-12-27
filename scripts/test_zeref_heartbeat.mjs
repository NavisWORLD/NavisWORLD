import assert from 'node:assert/strict';
import { createHeartbeatRecord, conditionEvidenceLine } from '../docs/zeref-brain/heartbeat.mjs';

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

// New evidence is optional so old v1 heartbeat records and guest callers
// preserve their shape. A declared graph or raw HER54 snapshot is not proof.
assert.equal(Object.hasOwn(record.model, 'conditionEvidence'), false);
assert.equal(Object.hasOwn(conditioned.model, 'conditionEvidence'), false);
const evidenceFor = async (receipts, mode = 'onnx_condition62') =>
  (await createHeartbeatRecord({
    model: { conditioning: mode }, condition54, conditionReceipts: receipts,
  })).model.conditionEvidence;
const hash = 'a'.repeat(64);
const prefill = { stage: 'prefill_seq_gt_1', stepIndex: 0,
  input: 'condition62', dimensions: 62, condition_hash: hash,
  frozen_per_turn: true, per_token_dynamic: false };
const decode = { ...prefill, stage: 'decode_step_1', stepIndex: 1 };
const passed = await evidenceFor([prefill, decode]);
assert.deepEqual(passed, {
  schema: 'zeref-condition-evidence/v1', label: 'DERIVED',
  scope: 'primary_pinned_talk', present: true, input: 'condition62', width: 62,
  sha256: hash, hashEncoding: 'float32_bytes_sha256',
  prefillSteps: 1, decodeSteps: 1, frozenPerTurn: true, reason: null,
});
assert.match(conditionEvidenceLine(passed), /condition62 present true, width 62, prefill 1, decode 1/);
assert.equal((await evidenceFor([prefill])).decodeSteps, 0);
for (const [receipts, mode, reason] of [
  [[], 'onnx_condition62', 'no_completed_step_receipts'],
  [null, 'onnx_condition62', 'no_completed_step_receipts'],
  [[prefill], 'prompt_only', 'not_onnx_conditioned'],
  [[prefill], 'onnx_condition54', 'receipt_geometry_or_order_mismatch'],
  [[{ ...prefill, dimensions: 54 }], 'onnx_condition62', 'receipt_geometry_or_order_mismatch'],
  [[decode], 'onnx_condition62', 'receipt_geometry_or_order_mismatch'],
  [[prefill, { ...decode, stepIndex: 3 }], 'onnx_condition62', 'receipt_geometry_or_order_mismatch'],
  [[prefill, { ...decode, condition_hash: 'b'.repeat(64) }], 'onnx_condition62', 'condition_hash_changed'],
  [[{ ...prefill, condition_hash: 'invalid' }], 'onnx_condition62', 'condition_hash_missing_or_invalid'],
  [[{ ...prefill, frozen_per_turn: false }], 'onnx_condition62', 'receipt_not_frozen'],
  [[{ ...prefill, per_token_dynamic: true }], 'onnx_condition62', 'receipt_not_frozen'],
  [Array(257).fill(prefill), 'onnx_condition62', 'receipt_bound_exceeded'],
]) {
  const rejected = await evidenceFor(receipts, mode);
  assert.equal(rejected.present, false);
  assert.equal(rejected.width, null);
  assert.equal(rejected.sha256, null);
  assert.equal(rejected.reason, reason);
  assert.match(conditionEvidenceLine(rejected), /present false, width unavailable/);
}
console.log('Condition evidence contract: exact 62 receipt, prefill-only scope, 12 invalid or absent cases, legacy shape preserved.');
