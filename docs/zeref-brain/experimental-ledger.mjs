// Experimental Zeref memory is deliberately stored in a separate IndexedDB database.
// This module has no import or write path to zeref_session_context_v1.
const DB_NAME = 'zeref_exp_ledger_v1';
const DB_VERSION = 1;
const TURNS = 'turns';
const META = 'meta';
const GENESIS = '0'.repeat(64);
const IDENTITY = 'bb-deada969';
let appendQueue = Promise.resolve();

export const CANONICAL_MEMORY_BOUNDARY = Object.freeze({
  database: 'zeref_session_context_v1',
  identity: IDENTITY,
  read: false,
  write: false,
});

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function stableJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(stableJson).join(',') + ']';
  return '{' + Object.keys(value).sort().map((key) => JSON.stringify(key) + ':' + stableJson(value[key])).join(',') + '}';
}

async function sha256(value) {
  const bytes = new TextEncoder().encode(stableJson(value));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function openDB() {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) return reject(new Error('IndexedDB is unavailable'));
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(TURNS)) db.createObjectStore(TURNS, { keyPath: 'entryHash' });
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META, { keyPath: 'key' });
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(request.error || new Error('experimental ledger open failed'));
    request.onblocked = () => reject(new Error('experimental ledger upgrade is blocked'));
  });
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error || new Error('experimental ledger transaction failed'));
    tx.onabort = () => reject(tx.error || new Error('experimental ledger transaction aborted'));
  });
}

async function readRows(db) {
  const tx = db.transaction([TURNS], 'readonly');
  const done = txDone(tx);
  const request = tx.objectStore(TURNS).getAll();
  const rows = await new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error || new Error('experimental ledger read failed'));
  });
  await done;
  return rows.sort((a, b) => a.sequence - b.sequence);
}

async function verifyRows(rows) {
  let previous = GENESIS;
  for (let index = 0; index < rows.length; index++) {
    const row = rows[index];
    const { entryHash, ...payload } = row;
    if (!isRecord(row) || row.schema !== 'zeref-experimental-turn-v1'
      || row.sequence !== index + 1 || row.prevHash !== previous
      || row.canonicalMemoryRead !== false || row.canonicalMemoryWrite !== false
      || row.identity !== IDENTITY) {
      return { valid: false, checked: index, reason: 'identity, sequence, or previous-hash mismatch' };
    }
    if (await sha256(payload) !== entryHash)
      return { valid: false, checked: index, reason: 'entry SHA-256 mismatch' };
    previous = entryHash;
  }
  return { valid: true, checked: rows.length, head: previous };
}

async function appendOne({ prompt, primaryReply, observerReflection, c54Hash, condition54Receipts = [], condition54Used = false }) {
  for (const [name, value] of Object.entries({ prompt, primaryReply, observerReflection })) {
    if (typeof value !== 'string' || !value.trim()) throw new Error(name + ' must be non-empty text');
    if (new TextEncoder().encode(value).byteLength > 16000) throw new Error(name + ' exceeds 16000 bytes');
  }
  if (typeof c54Hash !== 'string' || !/^[a-f0-9]{64}$/.test(c54Hash))
    throw new Error('c54Hash must be a lowercase SHA-256 digest');
  if (!Array.isArray(condition54Receipts) || condition54Receipts.length > 512)
    throw new Error('condition54Receipts must be an array of at most 512 entries');
  const safeReceipts = condition54Receipts.map((receipt) => {
    if (!isRecord(receipt) || typeof receipt.stage !== 'string'
      || typeof receipt.c54_hash !== 'string' || !/^[a-f0-9]{64}$/.test(receipt.c54_hash)
      || (receipt.max_logit_shift !== null && (!Number.isFinite(receipt.max_logit_shift) || receipt.max_logit_shift < 0)))
      throw new Error('invalid condition54 step receipt');
    return {
      stage: receipt.stage,
      stepIndex: Number.isInteger(receipt.stepIndex) ? receipt.stepIndex : null,
      c54_hash: receipt.c54_hash,
      max_logit_shift: receipt.max_logit_shift,
      logit_shift_measured: receipt.logit_shift_measured === true,
    };
  });
  const db = await openDB();
  try {
    for (let attempt = 0; attempt < 8; attempt++) {
      const readTx = db.transaction(META, 'readonly');
      const readDone = txDone(readTx);
      const request = readTx.objectStore(META).get('head');
      const head = await new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result || null);
        request.onerror = () => reject(request.error || new Error('experimental head read failed'));
      });
      await readDone;
      const prevHash = head ? head.hash : GENESIS;
      const sequence = head ? head.sequence + 1 : 1;
      const payload = {
        schema: 'zeref-experimental-turn-v1',
        identity: IDENTITY,
        sequence,
        prevHash,
        prompt,
        primaryReply,
        observerReflection,
        c54Hash,
        condition54Used: condition54Used === true,
        condition54Receipts: safeReceipts,
        reflectionMode: 'caller-supplied-observer-output',
        canonicalUntouched: IDENTITY,
        canonicalMemoryRead: false,
        canonicalMemoryWrite: false,
      };
      const entryHash = await sha256(payload);
      const tx = db.transaction([TURNS, META], 'readwrite');
      const done = txDone(tx);
      const latestRequest = tx.objectStore(META).get('head');
      let conflict = false;
      latestRequest.onsuccess = () => {
        const latest = latestRequest.result || null;
        if ((latest ? latest.hash : GENESIS) !== prevHash) {
          conflict = true;
          tx.abort();
          return;
        }
        tx.objectStore(TURNS).add({ ...payload, entryHash });
        tx.objectStore(META).put({ key: 'head', hash: entryHash, sequence });
      };
      try {
        await done;
        return { ...payload, entryHash };
      } catch (error) {
        if (!conflict) throw error;
      }
    }
    throw new Error('experimental ledger changed too frequently; retry this turn');
  } finally {
    db.close();
  }
}

export function appendExperimentalTurn(turn) {
  const run = appendQueue.then(() => appendOne(turn));
  appendQueue = run.catch(() => {});
  return run;
}

export async function verifyExperimentalLedger() {
  const db = await openDB();
  try {
    const rows = await readRows(db);
    return verifyRows(rows);
  } finally {
    db.close();
  }
}

function terms(value) {
  return String(value || '').toLowerCase().match(/[a-z0-9]{2,}/g) || [];
}

export async function retrieveExperimentalTurns(query, c54Hash = null, limit = 5, { maxScan = 120 } = {}) {
  if (typeof query !== 'string' || !query.trim()) throw new Error('query must be non-empty text');
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error('limit must be in [1,100]');
  if (c54Hash !== null && (typeof c54Hash !== 'string' || !/^[a-f0-9]{64}$/.test(c54Hash)))
    throw new Error('c54Hash must be a lowercase SHA-256 digest');
  const scanCap = Math.max(1, Math.min(500, Math.floor(maxScan) || 120));
  const db = await openDB();
  try {
    // Bounded newest-first chain walk. The old path getAll plus full
    // hash verification of every experimental row on every Talk turn,
    // beside a resident brain, growing without bound. Scanned rows are
    // hash verified and chain checked; full verification remains the
    // separate verifyExperimentalLedger pass.
    const metaTx = db.transaction(META, 'readonly');
    const metaDone = txDone(metaTx);
    const headReq = metaTx.objectStore(META).get('head');
    const head = await new Promise((resolve, reject) => {
      headReq.onsuccess = () => resolve(headReq.result || null);
      headReq.onerror = () => reject(headReq.error || new Error('experimental head read failed'));
    });
    await metaDone;
    const rows = [];
    let cursorHash = head && head.hash ? head.hash : null;
    let expectedSequence = head && Number.isInteger(head.sequence) ? head.sequence : null;
    while (cursorHash && cursorHash !== GENESIS && rows.length < scanCap) {
      const tx = db.transaction(TURNS, 'readonly');
      const done = txDone(tx);
      const req = tx.objectStore(TURNS).get(cursorHash);
      const row = await new Promise((resolve, reject) => {
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error || new Error('experimental row read failed'));
      });
      await done;
      if (!row) throw new Error('experimental ledger chain is incomplete');
      const { entryHash, ...payload } = row;
      if (!isRecord(row) || row.schema !== 'zeref-experimental-turn-v1'
        || entryHash !== cursorHash
        || (expectedSequence !== null && row.sequence !== expectedSequence)
        || row.canonicalMemoryRead !== false || row.canonicalMemoryWrite !== false
        || row.identity !== IDENTITY || await sha256(payload) !== entryHash) {
        throw new Error('experimental ledger scanned-row verification failed');
      }
      rows.push(row);
      expectedSequence = row.sequence - 1;
      cursorHash = row.prevHash;
      if (rows.length % 50 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
    }
    const queryTerms = new Set(terms(query));
    const matches = rows.map((row) => {
      const text = [row.prompt, row.primaryReply, row.observerReflection].join(' ');
      const overlap = terms(text).filter((term) => queryTerms.has(term)).length;
      const stateMatch = c54Hash !== null && row.c54Hash === c54Hash;
      return { row, overlap, stateMatch };
    }).filter((item) => item.overlap > 0 || item.stateMatch)
      .sort((a, b) => Number(b.stateMatch) - Number(a.stateMatch) || b.overlap - a.overlap || b.row.sequence - a.row.sequence)
      .slice(0, limit);
    return {
      schema: 'zeref-experimental-retrieval-v1',
      ledgerEntriesVerified: rows.length,
      ledgerEntriesScannedBounded: rows.length,
      fullLedgerVerified: false,
      matches: matches.map((item) => ({ ...item.row, lexicalOverlap: item.overlap, c54StateMatch: item.stateMatch })),
      canonicalUntouched: IDENTITY,
      canonicalMemoryRead: false,
      canonicalMemoryWrite: false,
    };
  } finally {
    db.close();
  }
}
