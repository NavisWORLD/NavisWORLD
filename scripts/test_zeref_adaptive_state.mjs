import assert from 'node:assert/strict';
import { generate } from '../docs/zeref-brain/core.mjs';
import { restoreHebbianFastState, saveHebbianFastState } from '../docs/zeref-brain/adaptive-state.mjs';

// Minimal asynchronous IndexedDB test double with structured-clone semantics.
const dbs = new Map();
class Req {}
class DB {
  constructor(name) { this.name = name; this.objectStoreNames = { contains: (key) => dbs.get(name)?.has(key) || false }; }
  createObjectStore(name, options) { dbs.get(this.name).set(name, { keyPath: options.keyPath, records: new Map() }); }
  transaction(names, mode) { return new Tx(dbs.get(this.name), names, mode); }
  close() {}
}
class Tx {
  constructor(stores, names, mode) { this.stores = stores; this.names = Array.isArray(names) ? names : [names]; this.mode = mode; this.error = null; this.aborted = false; setTimeout(() => { if (!this.aborted) this.oncomplete?.(); }, 10); }
  abort() { this.aborted = true; setTimeout(() => this.onabort?.(), 0); }
  objectStore(name) {
    const store = this.stores.get(name);
    if (!store || !this.names.includes(name)) throw new Error('object store is not in this transaction: ' + name);
    const write = (record, insertOnly) => {
      if (this.mode !== 'readwrite') throw new Error('readonly transaction');
      const req = new Req();
      setTimeout(() => {
        const key = record[store.keyPath];
        if (insertOnly && store.records.has(key)) { req.error = new Error('duplicate key'); req.onerror?.(); return; }
        store.records.set(key, structuredClone(record)); req.result = key; req.onsuccess?.();
      }, 0);
      return req;
    };
    return {
      put: (record) => write(record, false),
      add: (record) => write(record, true),
      get: (key) => { const req = new Req(); setTimeout(() => { req.result = structuredClone(store.records.get(key)); req.onsuccess?.(); }, 0); return req; },
      getAll: () => { const req = new Req(); setTimeout(() => { req.result = Array.from(store.records.values(), (v) => structuredClone(v)); req.onsuccess?.(); }, 0); return req; },
    };
  }
}
globalThis.indexedDB = { open(name) {
  const req = new Req();
  setTimeout(() => {
    if (!dbs.has(name)) dbs.set(name, new Map());
    const db = new DB(name); req.result = db;
    if (!db.objectStoreNames.contains('hebbian_fast_state')) req.onupgradeneeded?.({ target: { result: db } });
    req.onsuccess?.();
  }, 0);
  return req;
} };

const sessionKey = 'bb-deada969';
assert.equal((await restoreHebbianFastState()).status, 'EMPTY');
assert.equal(dbs.get('zeref_session_context_v1')?.has('conversation_transcript') || false, true);
const small = new Float32Array([0.1, 0.2, 0.3, 0.4]);
await saveHebbianFastState({ checkpointPin: 48304, stepCount: 7, fastState: small });
const restored = await restoreHebbianFastState({ expectedCheckpointPin: 48304 });
assert.equal(restored.status, 'OK');
assert.equal(restored.stepCount, 7);
assert.deepEqual(Array.from(restored.fastState), Array.from(small));
assert.equal((await restoreHebbianFastState({ sessionKey, expectedCheckpointPin: 45744 })).status, 'PIN_MISMATCH');

// 3,000,000 Float32 values occupy 12 MB.
const large = new Float32Array(3_000_000); large[0] = 1.25; large[1_500_000] = -2.5; large[2_999_999] = 3.75;
await saveHebbianFastState({ sessionKey: 'large-test', checkpointPin: 48304, stepCount: 8, fastState: large });
const largeBack = await restoreHebbianFastState({ sessionKey: 'large-test', expectedCheckpointPin: 48304 });
assert.equal(largeBack.status, 'OK');
assert.equal(largeBack.fastState.byteLength, 12_000_000);
assert.equal(largeBack.fastState[1_500_000], -2.5);

// A new restore after saving represents a reload while the IndexedDB database persists.
const afterReload = await restoreHebbianFastState({ sessionKey, expectedCheckpointPin: 48304 });
assert.equal(afterReload.status, 'OK');
assert.deepEqual(Array.from(afterReload.fastState), Array.from(small));

// Tamper with one byte and require checksum rejection.
const stored = dbs.get('zeref_session_context_v1').get('hebbian_fast_state').records.get(sessionKey);
new Uint8Array(stored.buffer)[0] ^= 0xff;
dbs.get('zeref_session_context_v1').get('hebbian_fast_state').records.set(sessionKey, stored);
assert.equal((await restoreHebbianFastState({ sessionKey, expectedCheckpointPin: 48304 })).status, 'TAMPER_DETECTED');

// Restored fast state must feed the next ONNX inference.
class Tensor { constructor(type, data, dims) { this.type = type; this.data = data; this.dims = dims; } dispose() {} }
let seen = null;
let runs = 0;
const session = { async run(inputs) {
  // Prefill emits a word piece, the decode step emits EOS, so the fast
  // state advances twice: once over the prompt, once over her word.
  if (seen === null) seen = Array.from(inputs.fast.data);
  runs++;
  return {
    nk: new Tensor('float32', new Float32Array(0), [1]), nv: new Tensor('float32', new Float32Array(0), [1]),
    ns: new Tensor('float32', new Float32Array(0), [1]),
    nfast: new Tensor('float32', Float32Array.from(inputs.fast.data, (v) => v + 1), [1, 2, 2]),
    logits: new Tensor('float32', runs === 1
      ? new Float32Array([0, 0, 0, 0, 0, 5, 0, 0])
      : new Float32Array([0, 0, 5, 0, 0, 0, 0, 0]), [1, 8]),
  };
} };
const generated = await generate({ Tensor }, session, {
  n_layers: 1, n_heads: 1, head_dim: 1, state_width: 1, hebbian_dim: 2, bos_id: 1, eos_id: 2, max_seq_len: 8,
}, [1], { maxNewTokens: 4, initialFastState: restored.fastState });
assert.deepEqual(generated.tokenIds, [5, 2]);
assert.equal(generated.stopReason, 'eos');
assert.deepEqual(seen, Array.from(small));
assert.deepEqual(Array.from(generated.fastState), Array.from(Float32Array.from(small, (v) => v + 2)));
const memory = await import('../docs/zeref-brain/git-memory.mjs');
const firstEvent = await memory.appendMemoryEvent({
  type: 'zeref_turn',
  content: { prompt: 'hello', response: 'hello back' },
  metadata: { checkpointStep: 50544 },
  sessionKey,
});
const secondEvent = await memory.appendMemoryEvent({
  type: 'guest_teacher_turn',
  content: { prompt: 'explain recurrence', response: 'bounded map' },
  metadata: { model: 'GPT-Neo 125M', trainingStatus: 'candidate_not_trained' },
  sessionKey,
});
assert.equal(firstEvent.sequence, 1);
assert.equal(secondEvent.sequence, 2);
const verified = await memory.verifyMemoryLedger();
assert.equal(verified.valid, true);
assert.equal(verified.checked, 2);
const bundle = await memory.exportGitMemoryBundle();
const lines = bundle.trim().split(/\r?\n/).map((line) => JSON.parse(line));
assert.equal(lines[0].schema, 'zeref-git-memory-bundle-v1');
assert.equal(lines[0].eventCount, 2);
assert.equal(lines[2].hash, secondEvent.hash);
const restoredBundle = await memory.importGitMemoryBundle(bundle);
assert.equal(restoredBundle.imported, 0);
assert.equal(restoredBundle.total, 2);
const recalled = await memory.retrieveMemoryContext('recurrence');
assert.match(recalled, /Guest teacher candidate/);
assert.match(recalled, /not Zeref, not trained/);
const tampered = lines.slice(1).map((event) => ({ ...event }));
tampered[0].content = 'tampered';
assert.equal((await memory.verifyMemoryLedger(tampered)).valid, false);
// Persist one synthetic completed-step receipt through the same append-only
// memory contract; the two older records must keep their exact chain hashes.
const { createHeartbeatRecord } = await import('../docs/zeref-brain/heartbeat.mjs');
const proofHash = 'c'.repeat(64);
const heartbeat = await createHeartbeatRecord({
  model: { conditioning: 'onnx_condition62', checkpoint: 55984 },
  conditionReceipts: [
    { input: 'condition62', dimensions: 62, stage: 'prefill_seq_gt_1',
      stepIndex: 0, frozen_per_turn: true, per_token_dynamic: false, condition_hash: proofHash },
    { input: 'condition62', dimensions: 62, stage: 'decode_step_1',
      stepIndex: 1, frozen_per_turn: true, per_token_dynamic: false, condition_hash: proofHash },
  ],
});
const thirdEvent = await memory.appendMemoryEvent({
  type: 'zeref_heartbeat', content: heartbeat,
  metadata: { cycle: 'sense_transduce_integrate_infer_act_remember' }, sessionKey,
});
assert.equal(thirdEvent.sequence, 3);
assert.equal(thirdEvent.previousHash, secondEvent.hash);
const afterHeartbeat = await memory.verifyMemoryLedger();
assert.equal(afterHeartbeat.valid, true);
assert.equal(afterHeartbeat.checked, 3);
const storedBundle = (await memory.exportGitMemoryBundle()).trim().split(/\r?\n/).map(JSON.parse);
assert.equal(storedBundle[1].hash, firstEvent.hash);
assert.equal(storedBundle[2].hash, secondEvent.hash);
assert.equal(storedBundle[3].hash, thirdEvent.hash);
assert.deepEqual(JSON.parse(storedBundle[3].content).model.conditionEvidence,
  heartbeat.model.conditionEvidence, 'evidence survives chain append and export exactly');
console.log('STUB IndexedDB downstream receipt: width 62, frozen hash preserved, sequence 3, prior chain unchanged.');
process.stdout.write('ZEREF INDEXEDDB HEBBIAN AND GIT MEMORY TESTS PASSED\n');
