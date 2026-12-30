// Persistent browser-side RAWRPHOS Hebbian fast state.
// Only state returned by a real ONNX inference is persisted in IndexedDB.
const DB = 'zeref_session_context_v1';
const VERSION = 5;
const STORE = 'hebbian_fast_state';
const ARCHIVE_STORE = 'hebbian_fast_state_archive';
const DEFAULT_SESSION_KEY = 'bb-deada969';
const STATE_V2 = 'zeref-hebbian-fast/v2';
const validSha = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);

function identity(pinValue, stepValue) {
  const pin = Number(pinValue), step = Number(stepValue);
  if (!Number.isSafeInteger(pin) || pin < 1) throw new Error('invalid checkpoint pin');
  if (!Number.isSafeInteger(step) || step < 0) throw new Error('invalid inference step count');
  return { pin, step };
}
async function hashState(pin, step, buffer, binding = null) {
  const id = identity(pin, step);
  if (!(buffer instanceof ArrayBuffer)) throw new Error('fast state must be an ArrayBuffer');
  // Legacy records retain their original digest. New live native records
  // bind the exact checkpoint, local identity, and predecessor in the hash.
  const header = binding === null ? id.pin + ':' + id.step + ':'
    : JSON.stringify([STATE_V2,binding.sessionKey,id.pin,id.step,binding.checkpointSha256,binding.predecessorSha256])+':';
  const head = new TextEncoder().encode(header);
  const bytes = new Uint8Array(head.length + buffer.byteLength);
  bytes.set(head);
  bytes.set(new Uint8Array(buffer), head.length);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}
function bindingForRecord(record) {
  if (record.stateSchema === STATE_V2) {
    if (!validSha(record.checkpointSha256) ||
        !(record.predecessorSha256 === null || validSha(record.predecessorSha256)) ||
        !Number.isSafeInteger(record.checkpointPin) || !Number.isSafeInteger(record.stepCount))
      throw new Error('invalid exact checkpoint binding');
    return {sessionKey:record.sessionKey,checkpointSha256:record.checkpointSha256,
      predecessorSha256:record.predecessorSha256};
  }
  if ((record.stateSchema !== undefined && record.stateSchema !== 'zeref-hebbian-fast/v1') ||
      record.checkpointSha256 != null || record.predecessorSha256 != null)
    throw new Error('unknown Hebbian state schema');
  return null;
}
async function verifiedRecordDigest(record, sessionKey) {
  if (record.sessionKey !== sessionKey || !validSha(record.sha256) ||
      !(record.buffer instanceof ArrayBuffer) || !Number.isSafeInteger(record.length) || record.length<1 ||
      record.buffer.byteLength !== record.length*Float32Array.BYTES_PER_ELEMENT)
    throw new Error('invalid stored matrix shape or identity');
  const actual=await hashState(record.checkpointPin,record.stepCount,record.buffer,bindingForRecord(record));
  if(actual!==record.sha256) throw new Error('stored matrix digest mismatch');
  return actual;
}
function openDB() {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) return reject(new Error('IndexedDB is unavailable'));
    const req = indexedDB.open(DB, VERSION);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'sessionKey' });
      if (!req.result.objectStoreNames.contains(ARCHIVE_STORE)) req.result.createObjectStore(ARCHIVE_STORE, { keyPath: 'archiveKey' });
      if (!req.result.objectStoreNames.contains('conversation_transcript')) req.result.createObjectStore('conversation_transcript', { keyPath: 'sessionKey' });
      if (!req.result.objectStoreNames.contains('memory_events')) req.result.createObjectStore('memory_events', { keyPath: 'hash' });
      if (!req.result.objectStoreNames.contains('memory_meta')) req.result.createObjectStore('memory_meta', { keyPath: 'key' });
      if (!req.result.objectStoreNames.contains('transcript_nodes')) req.result.createObjectStore('transcript_nodes', { keyPath: 'id' });
      if (!req.result.objectStoreNames.contains('transcript_roots')) req.result.createObjectStore('transcript_roots', { keyPath: 'rootHash' });
      if (!req.result.objectStoreNames.contains('transcript_heads')) req.result.createObjectStore('transcript_heads', { keyPath: 'sessionKey' });
    };
    req.onsuccess = () => { req.result.onversionchange = () => req.result.close(); resolve(req.result); };
    req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
    req.onblocked = () => reject(new Error('IndexedDB upgrade is blocked'));
  });
}
function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
  });
}
export async function saveHebbianFastState({ sessionKey = DEFAULT_SESSION_KEY, checkpointPin, checkpointSha256 = null, stepCount, fastState, expectedPreviousSha256 = undefined }) {
  if (typeof sessionKey !== 'string' || !sessionKey.trim()) throw new Error('invalid session key');
  const id = identity(checkpointPin, stepCount);
  const typed = fastState instanceof Float32Array ? fastState : Float32Array.from(fastState || []);
  if (!typed.length || !typed.every(Number.isFinite)) throw new Error('fast state must be a non-empty finite Float32Array');
  const buffer = typed.buffer.slice(typed.byteOffset, typed.byteOffset + typed.byteLength);
  if(expectedPreviousSha256!==undefined && expectedPreviousSha256!==null&&!validSha(expectedPreviousSha256))
    throw new Error('invalid expected Hebbian predecessor');
  if(checkpointSha256!==null&&(!validSha(checkpointSha256)||expectedPreviousSha256===undefined))
    throw new Error('exact checkpoint SHA requires verified predecessor');
  const binding=checkpointSha256===null?null:{sessionKey,checkpointSha256,predecessorSha256:expectedPreviousSha256};
  const sha256 = await hashState(id.pin, id.step, buffer, binding);
  const db = await openDB();
  try {
    const tx = db.transaction(STORE, 'readwrite'), done = txDone(tx);
    const store = tx.objectStore(STORE);
    const record = { sessionKey, checkpointPin: id.pin, stepCount: id.step, length: typed.length, buffer, sha256, updatedAt: new Date().toISOString(),
      ...(binding ? {stateSchema:STATE_V2,checkpointSha256,predecessorSha256:binding.predecessorSha256} : {}) };
    let conflict = null;
    // Read and compare under the SAME IndexedDB readwrite transaction.
    // A stale tab cannot replace a newer matrix with its own branch.
    const req = store.get(sessionKey);
    req.onsuccess = () => {
      if(req.result?.stateSchema===STATE_V2 && binding===null){
        conflict='Hebbian exact checkpoint binding required: legacy overwrite refused';
      } else if(expectedPreviousSha256!==undefined && (req.result?req.result.sha256:null)!==expectedPreviousSha256){
        conflict='Hebbian predecessor changed: stale turn not committed';
      }
      if(conflict){tx.abort();return;}
      store.put(record);
    };
    try { await done; }
    catch (error) {
      if (conflict) throw new Error(conflict);
      throw error;
    }
    return { sessionKey, checkpointPin: id.pin, checkpointSha256, stepCount: id.step, sha256, length: typed.length };
  } finally { db.close(); }
}
async function archiveHebbianRecord(record, reason) {
  if (!record || typeof record.sessionKey !== 'string') throw new Error('invalid archive source');
  const archiveKey = record.sessionKey + ':' + record.checkpointPin + ':' + record.sha256;
  const db = await openDB();
  try {
    const tx = db.transaction(ARCHIVE_STORE, 'readwrite'), done = txDone(tx);
    const store=tx.objectStore(ARCHIVE_STORE),req=store.get(archiveKey);
    req.onsuccess=()=>{
      if(!req.result) store.add({...record,archiveKey,reason,archivedAt:new Date().toISOString()});
    };
    await done;
    // Archive append must be durable and hash-valid before the active
    // pointer is migrated. An existing archive is never overwritten.
    const readTx=db.transaction(ARCHIVE_STORE,'readonly'), readDone=txDone(readTx);
    const readReq=readTx.objectStore(ARCHIVE_STORE).get(archiveKey);
    const read=new Promise((resolve,reject)=>{
      readReq.onsuccess=()=>resolve(readReq.result);
      readReq.onerror=()=>reject(readReq.error||new Error('archive readback failed'));
    });
    const [archived]=await Promise.all([read,readDone]);
    if(!archived||await verifiedRecordDigest(archived,record.sessionKey)!==record.sha256)
      throw new Error('Hebbian archive integrity/readback failed');
    return archiveKey;
  } finally { db.close(); }
}

export async function restoreHebbianFastState({ sessionKey = DEFAULT_SESSION_KEY, expectedCheckpointPin = null,
  expectedCheckpointSha256 = null, expectedLength = null, allowMigration = true } = {}) {
  if (typeof sessionKey !== 'string' || !sessionKey.trim()) throw new Error('invalid session key');
  if(expectedCheckpointSha256!==null&&(!validSha(expectedCheckpointSha256)||
      expectedCheckpointPin===null||!Number.isSafeInteger(Number(expectedCheckpointPin))||Number(expectedCheckpointPin)<1))
    throw new Error('invalid expected exact checkpoint binding');
  const db = await openDB();
  let record;
  try {
    const tx = db.transaction(STORE, 'readonly'), done = txDone(tx), req = tx.objectStore(STORE).get(sessionKey);
    const result = new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error || new Error('IndexedDB read failed'));
    });
    [record] = await Promise.all([result, done]);
  } finally { db.close(); }
  if (!record) return { status: 'EMPTY', fastState: null };
  let actual, binding;
  try { actual = await verifiedRecordDigest(record,sessionKey); binding=bindingForRecord(record); }
  catch { return { status: 'TAMPER_DETECTED', fastState: null }; }
  const fastState = new Float32Array(record.buffer.slice(0));
  if (!fastState.every(Number.isFinite)) return { status: 'TAMPER_DETECTED', fastState: null };
  const oldSha=binding?.checkpointSha256??null;
  const pinMismatch=expectedCheckpointPin!==null&&Number(record.checkpointPin)!==Number(expectedCheckpointPin);
  const exactMismatch=expectedCheckpointSha256!==null&&oldSha!==expectedCheckpointSha256;
  const shapeMismatch=expectedLength!==null&&record.length!==expectedLength;
  const original={previousPin:record.checkpointPin,previousCheckpointSha256:oldSha,
    stepCount:record.stepCount,sha256:actual};
  if(!pinMismatch&&!exactMismatch&&!shapeMismatch)
    return {status:'OK',checkpointPin:record.checkpointPin,checkpointSha256:oldSha,stepCount:record.stepCount,
      sha256:actual,fastState,binding:binding?'exact':'legacy_unbound'};
  if(!allowMigration)return {status:'BINDING_MISMATCH',fastState:null,...original};
  // Equal numeric pin with a different known SHA is not a promotion:
  // refuse to use that matrix. Archive it intact and start a new lane
  // explicitly, rather than silently treating different weights as equal.
  const conflictingSamePin=!pinMismatch&&exactMismatch&&oldSha!==null;
  const reason=shapeMismatch?'shape_mismatch':conflictingSamePin?'checkpoint_collision':
    pinMismatch?'pin_migration':'legacy_checkpoint_binding';
  const archiveKey=await archiveHebbianRecord(record,reason);
  if(shapeMismatch||conflictingSamePin)return {...original,archiveKey,fastState:null,
    status:conflictingSamePin?'CHECKPOINT_MISMATCH_ARCHIVED':
      pinMismatch?'PIN_MISMATCH_ARCHIVED':'SHAPE_MISMATCH_ARCHIVED'};
  // Legacy callers without an exact checkpoint keep their old view-only
  // migration behavior. The native mouth always supplies the exact SHA.
  if(expectedCheckpointSha256===null)return {status:'MIGRATED',checkpointPin:Number(expectedCheckpointPin),
    ...original,archiveKey,fastState,binding:'view_only_unbound'};
  // Do not carry a historically out-of-bounds matrix into the capped
  // native graph. It remains available in its verified archive.
  if(Math.sqrt(fastState.reduce((sum,v)=>sum+v*v,0))>1.00001)
    return {...original,status:'WEIGHT_CAP_MISMATCH_ARCHIVED',archiveKey,fastState:null};
  const migrated=await saveHebbianFastState({sessionKey,checkpointPin:Number(expectedCheckpointPin),
    checkpointSha256:expectedCheckpointSha256,stepCount:record.stepCount,fastState,
    expectedPreviousSha256:actual});
  const readback=await restoreHebbianFastState({sessionKey,expectedCheckpointPin,expectedCheckpointSha256,
    expectedLength:record.length,allowMigration:false});
  if(readback.status!=='OK'||readback.sha256!==migrated.sha256||readback.stepCount!==record.stepCount||
     !readback.fastState.every((v,i)=>Object.is(v,fastState[i])))
    throw new Error('Hebbian checkpoint migration readback failed');
  return {...readback,status:'MIGRATED',previousPin:record.checkpointPin,previousCheckpointSha256:oldSha,
    archiveKey,migration:{reason,archiveKey,archive_verified:true,readback_verified:true,matrix_preserved:true,
      previousStateSha256:actual,previousCheckpointSha256:oldSha,checkpointSha256:expectedCheckpointSha256,
      legacySourceUnbound:oldSha===null,learnedTurn:false}};
}


// The ONNX mouth returns the capped fast matrix, not the pre-cap
// candidate. Measure actual movement in that matrix; do not infer an
// intended delta from a norm difference or invent a pre-cap value.
export function measureFastTurn(before, after) {
  if (!before?.length || before.length !== after?.length) throw new Error('fast weight shape mismatch');
  let b = 0, a = 0, d = 0;
  for (let i = 0; i < before.length; ++i) {
    const x = before[i], y = after[i];
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('nonfinite fast weight');
    b += x*x; a += y*y; d += (y-x)*(y-x);
  }
  const normBefore = Math.sqrt(b), normAfter = Math.sqrt(a), appliedDelta = Math.sqrt(d);
  if (normAfter > 1.00001) throw new Error('ONNX fast weight cap violated');
  return { schema: 'zeref-browser-fast-turn/v1', label: 'DERIVED',
    intended_delta_norm: null, intended_status: 'pre-cap matrix not exported by ONNX',
    applied_delta_norm: appliedDelta, applied: appliedDelta > 0,
    weight_norm_before: normBefore, weight_norm_after: normAfter, frobenius_cap: 1 };
}

// Verify the actual durable readback before a turn is called persisted.
// No additional model, no tensor retention, only the bounded fast matrix.
export async function saveVerifiedHebbianTurn({sessionKey, checkpointPin, checkpointSha256 = null, stepCount, before, after, expectedPreviousSha256 = undefined}) {
  const growth = measureFastTurn(before, after);
  const saved = await saveHebbianFastState({sessionKey, checkpointPin, checkpointSha256, stepCount, fastState: after, expectedPreviousSha256});
  const readback = await restoreHebbianFastState({sessionKey, expectedCheckpointPin:checkpointPin,
    expectedCheckpointSha256:checkpointSha256,expectedLength:after.length,allowMigration:false});
  if (readback.status !== 'OK' || readback.stepCount !== stepCount ||
      readback.sha256 !== saved.sha256 || readback.fastState.length !== after.length) {
    throw new Error('Hebbian IndexedDB readback did not match committed turn');
  }
  return {...saved, growth, readback_verified: true,
    predecessor_sha256: expectedPreviousSha256 === undefined ? null : expectedPreviousSha256,
    predecessor_checked: expectedPreviousSha256 !== undefined};
}
