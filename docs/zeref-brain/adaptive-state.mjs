// Persistent browser-side RAWRPHOS Hebbian fast state.
// Only state returned by a real ONNX inference is persisted in IndexedDB.
const DB = 'zeref_session_context_v1';
const VERSION = 5;
const STORE = 'hebbian_fast_state';
const ARCHIVE_STORE = 'hebbian_fast_state_archive';
const DEFAULT_SESSION_KEY = 'bb-deada969';

function identity(pinValue, stepValue) {
  const pin = Number(pinValue), step = Number(stepValue);
  if (!Number.isSafeInteger(pin) || pin < 1) throw new Error('invalid checkpoint pin');
  if (!Number.isSafeInteger(step) || step < 0) throw new Error('invalid inference step count');
  return { pin, step };
}
async function hashState(pin, step, buffer) {
  const id = identity(pin, step);
  if (!(buffer instanceof ArrayBuffer)) throw new Error('fast state must be an ArrayBuffer');
  const head = new TextEncoder().encode(id.pin + ':' + id.step + ':');
  const bytes = new Uint8Array(head.length + buffer.byteLength);
  bytes.set(head);
  bytes.set(new Uint8Array(buffer), head.length);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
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
export async function saveHebbianFastState({ sessionKey = DEFAULT_SESSION_KEY, checkpointPin, stepCount, fastState, expectedPreviousSha256 = undefined }) {
  if (typeof sessionKey !== 'string' || !sessionKey.trim()) throw new Error('invalid session key');
  const id = identity(checkpointPin, stepCount);
  const typed = fastState instanceof Float32Array ? fastState : Float32Array.from(fastState || []);
  if (!typed.length || !typed.every(Number.isFinite)) throw new Error('fast state must be a non-empty finite Float32Array');
  const buffer = typed.buffer.slice(typed.byteOffset, typed.byteOffset + typed.byteLength);
  const sha256 = await hashState(id.pin, id.step, buffer);
  const db = await openDB();
  try {
    const tx = db.transaction(STORE, 'readwrite'), done = txDone(tx);
    const store = tx.objectStore(STORE);
    const record = { sessionKey, checkpointPin: id.pin, stepCount: id.step, length: typed.length, buffer, sha256, updatedAt: new Date().toISOString() };
    let conflict = false;
    if (expectedPreviousSha256 === undefined) store.put(record);
    else {
      // Read and compare under the SAME IndexedDB readwrite transaction.
      // A stale tab must not replace a newer matrix with its own branch.
      const req = store.get(sessionKey);
      req.onsuccess = () => {
        if ((req.result ? req.result.sha256 : null) !== expectedPreviousSha256) {
          conflict = true;
          tx.abort();
          return;
        }
        store.put(record);
      };
    }
    try { await done; }
    catch (error) {
      if (conflict) throw new Error('Hebbian predecessor changed: stale turn not committed');
      throw error;
    }
    return { sessionKey, checkpointPin: id.pin, stepCount: id.step, sha256, length: typed.length };
  } finally { db.close(); }
}
async function archiveHebbianRecord(record, reason) {
  if (!record || typeof record.sessionKey !== 'string') return null;
  const archiveKey = record.sessionKey + ':' + record.checkpointPin + ':' + record.sha256;
  const db = await openDB();
  try {
    const tx = db.transaction(ARCHIVE_STORE, 'readwrite'), done = txDone(tx);
    tx.objectStore(ARCHIVE_STORE).put({
      archiveKey,
      sessionKey: record.sessionKey,
      checkpointPin: record.checkpointPin,
      stepCount: record.stepCount,
      length: record.length,
      buffer: record.buffer,
      sha256: record.sha256,
      reason,
      archivedAt: new Date().toISOString(),
    });
    await done;
    return archiveKey;
  } finally { db.close(); }
}

export async function restoreHebbianFastState({ sessionKey = DEFAULT_SESSION_KEY, expectedCheckpointPin = null, expectedLength = null } = {}) {
  if (typeof sessionKey !== 'string' || !sessionKey.trim()) throw new Error('invalid session key');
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
  if (!(record.buffer instanceof ArrayBuffer) || !Number.isSafeInteger(record.length) || record.length < 1 ||
      record.buffer.byteLength !== record.length * Float32Array.BYTES_PER_ELEMENT) return { status: 'TAMPER_DETECTED', fastState: null };
  let actual;
  try { actual = await hashState(record.checkpointPin, record.stepCount, record.buffer); }
  catch { return { status: 'TAMPER_DETECTED', fastState: null }; }
  if (actual !== record.sha256) return { status: 'TAMPER_DETECTED', fastState: null };
  const fastState = new Float32Array(record.buffer.slice(0));
  if (!fastState.every(Number.isFinite)) return { status: 'TAMPER_DETECTED', fastState: null };
  if (expectedCheckpointPin !== null && Number(record.checkpointPin) !== Number(expectedCheckpointPin)) {
    // Pin migration, never silent reset. Archive the old pin state first.
    // Compatible shape migrates into the new pin; incompatible shape stays
    // archived and labelled while a fresh state starts.
    const archiveKey = await archiveHebbianRecord(record, 'pin_migration');
    if (expectedLength !== null && record.length !== expectedLength) {
      return { status: 'PIN_MISMATCH_ARCHIVED', fastState: null, previousPin: record.checkpointPin,
        stepCount: record.stepCount, sha256: actual, archiveKey };
    }
    return { status: 'MIGRATED', checkpointPin: Number(expectedCheckpointPin),
      previousPin: record.checkpointPin, stepCount: record.stepCount,
      sha256: actual, archiveKey, fastState };
  }
  if (expectedLength !== null && record.length !== expectedLength) {
    const archiveKey = await archiveHebbianRecord(record, 'shape_mismatch');
    return { status: 'SHAPE_MISMATCH_ARCHIVED', fastState: null, previousPin: record.checkpointPin,
      stepCount: record.stepCount, sha256: actual, archiveKey };
  }
  return { status: 'OK', checkpointPin: record.checkpointPin, stepCount: record.stepCount, sha256: actual, fastState };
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
export async function saveVerifiedHebbianTurn({sessionKey, checkpointPin, stepCount, before, after, expectedPreviousSha256 = undefined}) {
  const growth = measureFastTurn(before, after);
  const saved = await saveHebbianFastState({sessionKey, checkpointPin, stepCount, fastState: after, expectedPreviousSha256});
  const readback = await restoreHebbianFastState({sessionKey, expectedCheckpointPin: checkpointPin});
  if (readback.status !== 'OK' || readback.stepCount !== stepCount ||
      readback.sha256 !== saved.sha256 || readback.fastState.length !== after.length) {
    throw new Error('Hebbian IndexedDB readback did not match committed turn');
  }
  return {...saved, growth, readback_verified: true,
    predecessor_sha256: expectedPreviousSha256 === undefined ? null : expectedPreviousSha256,
    predecessor_checked: expectedPreviousSha256 !== undefined};
}
