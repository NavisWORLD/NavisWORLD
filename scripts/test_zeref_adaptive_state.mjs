import assert from 'node:assert/strict';
import { generate } from '../docs/zeref-brain/core.mjs';
import { restoreHebbianFastState, saveHebbianFastState, measureFastTurn, saveVerifiedHebbianTurn } from '../docs/zeref-brain/adaptive-state.mjs';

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
const migrated = await restoreHebbianFastState({ sessionKey, expectedCheckpointPin: 45744, expectedLength: small.length });
assert.equal(migrated.status, 'MIGRATED');
assert.equal(migrated.previousPin, 48304);
assert.deepEqual(Array.from(migrated.fastState), Array.from(small));
assert.equal(dbs.get('zeref_session_context_v1').get('hebbian_fast_state_archive').records.size, 1);
const archivedOnly = await restoreHebbianFastState({ sessionKey, expectedCheckpointPin: 45744, expectedLength: 99 });
assert.equal(archivedOnly.status, 'PIN_MISMATCH_ARCHIVED');
assert.equal(archivedOnly.fastState, null);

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
process.stdout.write('ZEREF INDEXEDDB HEBBIAN AND GIT MEMORY TESTS PASSED\n');


// An equal norm is not a zero update: measure the actual matrix delta,
// and accept persistence only after reading the same committed bytes.
const from = new Float32Array([0.5, 0, 0, 0]);
const to = new Float32Array([0, 0.5, 0, 0]);
const growth = measureFastTurn(from, to);
assert.equal(growth.weight_norm_before, growth.weight_norm_after);
assert.equal(growth.applied_delta_norm, Math.sqrt(0.5));
assert.equal(growth.intended_delta_norm, null);
assert.throws(() => measureFastTurn(from, new Float32Array([2,0,0,0])), /cap violated/);
const verifiedTurn = await saveVerifiedHebbianTurn({sessionKey: 'verified-test', checkpointPin: 56624, stepCount: 1, before: from, after: to});
assert.equal(verifiedTurn.readback_verified, true);
assert.equal(verifiedTurn.growth.applied_delta_norm, Math.sqrt(0.5));
assert.equal((await restoreHebbianFastState({sessionKey: 'verified-test'})).sha256, verifiedTurn.sha256);
assert.equal((await restoreHebbianFastState({sessionKey: 'other-test'})).status, 'EMPTY');
console.log('FAST TURN DELTA AND READBACK VERIFIED');


// A real learning turn evaluates the selected terminal token even when
// no next token will be sampled. Preview/diagnostic decoding remains
// unchanged. Count positions accepted by the graph, not text length.
const terminalProbe = async (eos, commitFinalToken, conditionDiagnostics = false) => {
  const calls = [];
  const mock = { ...(conditionDiagnostics ? {inputNames:['condition54']} : {}), async run(inputs) {
    const tokenIds = Array.from(inputs.ids.data, Number);
    calls.push({ tokenIds, condition: inputs.condition54 ? Array.from(inputs.condition54.data) : null });
    // First pass chooses lexical token 5; evaluating it yields EOS if
    // requested. The terminal pass is deliberately not sampled.
    const last = tokenIds.at(-1);
    const logits = eos && last === 5
      ? new Float32Array([0, 0, 6, 0, 0, 1, 0, 0])
      : new Float32Array([0, 0, 0, 0, 0, 6, 0, 0]);
    return {
      nk:new Tensor('float32',new Float32Array(0),[1]),nv:new Tensor('float32',new Float32Array(0),[1]),
      ns:new Tensor('float32',new Float32Array(0),[1]),
      nfast:new Tensor('float32',Float32Array.from(inputs.fast.data,x => x+.01*tokenIds.length),[1,2,2]),
      logits:new Tensor('float32',logits,[1,8]),
    };
  }};
  const res=await generate({Tensor},mock,{
    n_layers:1,n_heads:1,head_dim:1,state_width:1,hebbian_dim:2,bos_id:1,eos_id:2,max_seq_len:8,
  },[1,4],{
    maxNewTokens:eos?4:1, initialFastState:new Float32Array(4),
    commitFinalToken, ...(conditionDiagnostics?{initialCondition54:new Array(54).fill(.1),conditionDiagnostics:true}:{}),
  });
  return {res,calls};
};
for (const eos of [false,true]) {
  const preview = await terminalProbe(eos,false);
  const commit = await terminalProbe(eos,true);
  const expected = eos ? [5,2] : [5];
  assert.deepEqual(preview.res.tokenIds,expected);
  assert.deepEqual(commit.res.tokenIds,expected);
  assert.deepEqual(commit.calls.map(x=>x.tokenIds),eos?[[1,4],[5],[2]]:[[1,4],[5]]);
  assert.equal(commit.res.hebbianAccounting.selectedTokens,expected.length);
  assert.equal(commit.res.hebbianAccounting.evaluatedSelectedTokens,expected.length);
  assert.equal(commit.res.hebbianAccounting.evaluatedPositions,2+expected.length);
  assert.equal(commit.res.hebbianAccounting.terminalCommitted,true);
  assert.equal(preview.res.hebbianAccounting.terminalCommitted,false);
  assert.equal(preview.res.hebbianAccounting.evaluatedSelectedTokens,expected.length-1);
  assert.ok(measureFastTurn(preview.res.fastState,commit.res.fastState).applied_delta_norm>0);
}
const diagnostic = await terminalProbe(true,true,true);
assert.equal(diagnostic.res.hebbianAccounting.evaluatedPositions,4);
assert.equal(diagnostic.res.hebbianAccounting.diagnosticPositions,4);
assert.equal(diagnostic.calls.length,6);
assert.equal(diagnostic.res.hebbianAccounting.selectedTokens,2);
console.log('Terminal cap and real EOS each evaluated once; scratch and diagnostic positions separate');

// A stale local turn must not overwrite a later committed matrix. The
// supplied predecessor is checked under the same readwrite transaction.
const casKey='cas-isolated-test';
const casState = await saveVerifiedHebbianTurn({sessionKey:casKey,checkpointPin:56624,stepCount:1,
  before:new Float32Array(4),after:from,expectedPreviousSha256:null});
assert.equal(casState.predecessor_checked,true);
const newer=await saveVerifiedHebbianTurn({sessionKey:casKey,checkpointPin:56624,stepCount:2,
  before:from,after:to,expectedPreviousSha256:casState.sha256});
await assert.rejects(saveVerifiedHebbianTurn({sessionKey:casKey,checkpointPin:56624,stepCount:2,
  before:from,after:new Float32Array([0,0,.5,0]),expectedPreviousSha256:casState.sha256}),/stale turn not committed/);
const verifiedNewer=await restoreHebbianFastState({sessionKey:casKey,expectedCheckpointPin:56624,expectedLength:4});
assert.equal(verifiedNewer.sha256,newer.sha256);
assert.deepEqual(Array.from(verifiedNewer.fastState),Array.from(to));
const badShape=await restoreHebbianFastState({sessionKey:casKey,expectedCheckpointPin:56624,expectedLength:9});
assert.equal(badShape.status,'SHAPE_MISMATCH_ARCHIVED');
assert.equal(badShape.fastState,null);
assert.ok(badShape.archiveKey);
assert.equal((await restoreHebbianFastState({sessionKey:casKey})).sha256,newer.sha256);
console.log('Readwrite predecessor check refused stale state; shape mismatch archived without replacing source');


// Bind legacy matrices to the exact verified current checkpoint via an
// archive/readback migration of identical bytes, not a learned turn.
const bindingKey='pin-binding-test', exactA='a'.repeat(64), exactB='b'.repeat(64);
const legacy=await saveHebbianFastState({sessionKey:bindingKey,checkpointPin:59504,stepCount:5,fastState:from});
const migratedExact=await restoreHebbianFastState({sessionKey:bindingKey,expectedCheckpointPin:59504,
  expectedCheckpointSha256:exactA,expectedLength:4});
assert.equal(migratedExact.status,'MIGRATED');
assert.equal(migratedExact.binding,'exact');
assert.equal(migratedExact.stepCount,5);
assert.equal(migratedExact.checkpointSha256,exactA);
assert.equal(migratedExact.previousCheckpointSha256,null);
assert.equal(migratedExact.migration.legacySourceUnbound,true);
assert.equal(migratedExact.migration.learnedTurn,false);
assert.equal(migratedExact.migration.archive_verified,true);
assert.equal(migratedExact.migration.readback_verified,true);
assert.equal(migratedExact.migration.previousStateSha256,legacy.sha256);
assert.deepEqual(Array.from(migratedExact.fastState),Array.from(from));
assert.notEqual(migratedExact.sha256,legacy.sha256);
const exactRecord=await restoreHebbianFastState({sessionKey:bindingKey,expectedCheckpointPin:59504,expectedCheckpointSha256:exactA,expectedLength:4});
assert.equal(exactRecord.status,'OK');
assert.equal(exactRecord.sha256,migratedExact.sha256);
// A same-number/different-checkpoint request must never get that
// matrix. Preserve it in an archive and leave the active record intact.
const wrongExact=await restoreHebbianFastState({sessionKey:bindingKey,expectedCheckpointPin:59504,
  expectedCheckpointSha256:exactB,expectedLength:4});
assert.equal(wrongExact.status,'CHECKPOINT_MISMATCH_ARCHIVED');
assert.equal(wrongExact.fastState,null);
assert.equal(wrongExact.previousCheckpointSha256,exactA);
assert.ok(wrongExact.archiveKey);
assert.equal((await restoreHebbianFastState({sessionKey:bindingKey})).sha256,exactRecord.sha256);
await assert.rejects(saveHebbianFastState({sessionKey:bindingKey,checkpointPin:59504,stepCount:6,fastState:to}),/legacy overwrite refused/);
// A legitimate next pin can preserve compatible verified bytes by a
// separate archive-first exact migration, not a new learning step.
const promoted=await restoreHebbianFastState({sessionKey:bindingKey,expectedCheckpointPin:59824,
  expectedCheckpointSha256:exactB,expectedLength:4});
assert.equal(promoted.status,'MIGRATED');
assert.equal(promoted.previousCheckpointSha256,exactA);
assert.equal(promoted.checkpointSha256,exactB);
assert.equal(promoted.stepCount,5);
assert.deepEqual(Array.from(promoted.fastState),Array.from(from));
assert.equal(promoted.migration.learnedTurn,false);
const liveBound=await saveVerifiedHebbianTurn({sessionKey:bindingKey,checkpointPin:59824,checkpointSha256:exactB,
  stepCount:6,before:promoted.fastState,after:to,expectedPreviousSha256:promoted.sha256});
assert.equal(liveBound.readback_verified,true);
const confirmed=await restoreHebbianFastState({sessionKey:bindingKey,expectedCheckpointPin:59824,
  expectedCheckpointSha256:exactB,expectedLength:4});
assert.equal(confirmed.sha256,liveBound.sha256);
assert.deepEqual(Array.from(confirmed.fastState),Array.from(to));
const boundStore=dbs.get('zeref_session_context_v1').get('hebbian_fast_state').records;
const forged=boundStore.get(bindingKey);
boundStore.set('forged-session',{...forged,sessionKey:'forged-session'});
assert.equal((await restoreHebbianFastState({sessionKey:'forged-session'})).status,'TAMPER_DETECTED');
boundStore.set(bindingKey,{...forged,checkpointSha256:exactA});
assert.equal((await restoreHebbianFastState({sessionKey:bindingKey})).status,'TAMPER_DETECTED');
boundStore.set(bindingKey,forged);
console.log('Exact SHA binding, hash-verified legacy archive migration, same-pin collision refusal, and identity isolation verified');
