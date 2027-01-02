import { carryExchange,isNativeExchange,validLived,INDEX_KEY } from './lived-exchange.mjs?v=1';
import { classifyTalkIntent } from './talk-intent.mjs?v=repair1-focus1';
// Append-only, Git-exportable memory ledger for the canonical Zeref identity.
// This stores experience records; it does not change HER54 recurrence or model weights.
'use strict';

const DB_NAME = 'zeref_session_context_v1';
const DB_VERSION = 5;
const IDENTITY = 'bb-deada969';
const EVENTS = 'memory_events';
const META = 'memory_meta';
const GENESIS = '0'.repeat(64);
let appendQueue = Promise.resolve();

function openDB() {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) return reject(new Error('IndexedDB is unavailable'));
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('hebbian_fast_state')) {
        db.createObjectStore('hebbian_fast_state', { keyPath: 'sessionKey' });
      }
      if (!db.objectStoreNames.contains('hebbian_fast_state_archive')) db.createObjectStore('hebbian_fast_state_archive', { keyPath: 'archiveKey' });
      if (!db.objectStoreNames.contains('conversation_transcript')) {
        db.createObjectStore('conversation_transcript', { keyPath: 'sessionKey' });
      }
      if (!db.objectStoreNames.contains(EVENTS)) db.createObjectStore(EVENTS, { keyPath: 'hash' });
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META, { keyPath: 'key' });
      if (!db.objectStoreNames.contains('transcript_nodes')) db.createObjectStore('transcript_nodes', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('transcript_roots')) db.createObjectStore('transcript_roots', { keyPath: 'rootHash' });
      if (!db.objectStoreNames.contains('transcript_heads')) db.createObjectStore('transcript_heads', { keyPath: 'sessionKey' });
    };
    req.onsuccess = () => {
      req.result.onversionchange = () => req.result.close();
      resolve(req.result);
    };
    req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
    req.onblocked = () => reject(new Error('IndexedDB upgrade is blocked'));
  });
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error || new Error('memory transaction failed'));
    tx.onabort = () => reject(tx.error || new Error('memory transaction aborted'));
  });
}

function stableJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(stableJson).join(',') + ']';
  return '{' + Object.keys(value).sort().map((key) => JSON.stringify(key) + ':' + stableJson(value[key])).join(',') + '}';
}

async function sha256(value) {
  const bytes = new TextEncoder().encode(typeof value === 'string' ? value : stableJson(value));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function cleanMetadata(metadata) {
  const value = metadata && typeof metadata === 'object' && !Array.isArray(metadata) ? metadata : {};
  const clean = {};
  for (const [key, item] of Object.entries(value)) {
    if (item === null || ['string', 'number', 'boolean'].includes(typeof item)) {
      if (typeof item !== 'number' || Number.isFinite(item)) clean[key] = item;
    }
  }
  return clean;
}

// Atomic local pointer to a verified native exchange in the existing ledger.
// No extra DB or owner state. The ledger head CAS also protects this pointer.
async function readLivedIndex(db){
  const tx=db.transaction([META,EVENTS],'readonly'),done=txDone(tx);
  const row=await new Promise((resolve,reject)=>{
    const req=tx.objectStore(META).get(INDEX_KEY);
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>{
      if(!req.result){resolve(null);return;}
      const q=tx.objectStore(EVENTS).get(req.result.hash);
      q.onsuccess=()=>q.result?resolve(q.result):reject(Error('lived index event missing'));
      q.onerror=()=>reject(q.error);
    };
  });
  await done;
  if(!row)return null;
  const {hash,...event}=row,data=JSON.parse(event.content);
  if(event.identity!==IDENTITY||await sha256(event)!==hash||!isNativeExchange(event.type,event.metadata,data)||!validLived(data.livedExchange))throw Error('lived index integrity mismatch');
  return {hash,lived:data.livedExchange};
}
export async function latestLocalLivedExchange(){
  if(globalThis.__zerefPrivateDeletionActive)return null;
  const db=await openDB();
  try{return await readLivedIndex(db);}finally{db.close();}
}
async function appendOne({ type, content, metadata = {}, sessionKey = IDENTITY, expectedPreviousHash = null, authorize = null }) {
  if (sessionKey !== IDENTITY) throw new Error('memory identity must be the canonical Zeref key');
  if(['memory_garden_skill','cst_retention_attempt'].includes(type)&&(typeof authorize!=='function'||!authorize()))throw Error('local study consent not active');
  if (typeof type !== 'string' || !/^[a-z][a-z0-9_]{1,47}$/.test(type)) throw new Error('invalid memory event type');
  const baseBody=typeof content === 'string' ? content : stableJson(content);
  if (!baseBody || new TextEncoder().encode(baseBody).byteLength > 65536) throw new Error('memory event must contain 1 to 65536 bytes');
  const db = await openDB();
  try {
    for (let attempt = 0; attempt < 8; attempt++) {
      const readTx = db.transaction(META, 'readonly');
      const readDone = txDone(readTx);
      const get = readTx.objectStore(META).get('head');
      const current = await new Promise((resolve, reject) => {
        get.onsuccess = () => resolve(get.result || null);
        get.onerror = () => reject(get.error || new Error('memory head read failed'));
      });
      await readDone;
      const previousHash = current ? current.hash : GENESIS;
      if(expectedPreviousHash!==null&&previousHash!==expectedPreviousHash)throw Error('memory garden window changed; retry from fresh head');
      const sequence = current ? current.sequence + 1 : 1;
      let body=baseBody,lived=null;
      if(type==='zeref_turn'||type==='zeref_autonomous_turn'){
        let data=null;try{data=JSON.parse(baseBody);}catch{}
        if(data&&typeof data==='object'&&!Array.isArray(data)){
        // Do not admit a caller-supplied snapshot. Only the carried state
        // reconstructed from the verified local index can be committed.
        delete data.livedExchange;
        body=stableJson(data);
        if(isNativeExchange(type,metadata,data)&&!globalThis.__zerefPrivateDeletionActive){
          try{
            const prior=await readLivedIndex(db);
            lived=await carryExchange(prior?.lived.snapshot??null,prior?.hash??null,type,metadata,data);
            const extended=stableJson({...data,livedExchange:lived});
            if(new TextEncoder().encode(extended).byteLength<=65536)body=extended;
            else lived=null; // retain original turn when near the event cap
          }catch{lived=null;} // bad index cannot alter the original native turn
        }
        }
      }
      const event = {
        schema: 'zeref-memory-event-v1',
        identity: IDENTITY,
        sequence,
        previousHash,
        timestamp: new Date().toISOString(),
        type,
        content: body,
        metadata: cleanMetadata(metadata),
      };
      const hash = await sha256(event);
      const writeTx = db.transaction([EVENTS, META], 'readwrite');
      const done = txDone(writeTx);
      const headReq = writeTx.objectStore(META).get('head');
      let conflict = false;
      headReq.onsuccess = () => {
        const latest = headReq.result || null;
        const latestHash = latest ? latest.hash : GENESIS;
        if (latestHash !== previousHash) {
          conflict = true;
          writeTx.abort();
          return;
        }
        if(['memory_garden_skill','cst_retention_attempt'].includes(type)&&(globalThis.__zerefPrivateDeletionActive||!authorize())){writeTx.abort();return;}
        if(type==='pocket_visit'){
          if(globalThis.__zerefPrivateDeletionActive){writeTx.abort();return;}
          writeTx.objectStore(META).put({key:'pocket-v3',hash});
        }
        if(lived){
          if(globalThis.__zerefPrivateDeletionActive){writeTx.abort();return;}
          writeTx.objectStore(META).put({key:INDEX_KEY,hash});
        }
        writeTx.objectStore(EVENTS).add({ ...event, hash });
        writeTx.objectStore(META).put({ key: 'head', hash, sequence });
      };
      try {
        await done;
        return { hash, sequence, previousHash, identity: IDENTITY, ...(lived?{livedExchange:{step:lived.snapshot.step,applied:lived.receipts.filter(x=>x.applied).length,productionRouted:false}}:{}) };
      } catch (err) {
        if (!conflict) throw err;
      }
    }
    throw new Error('memory ledger changed too frequently; retry this event');
  } finally {
    db.close();
  }
}

export function appendMemoryEvent(event) {
  const run = appendQueue.then(() => appendOne(event));
  appendQueue = run.catch(() => {});
  return run;
}

// Walk the append-only chain newest first from the meta head. The old
// bounded scans used openCursor on a store keyed by hash, so they read
// an arbitrary hash-ordered slice, not recent turns, and lowercased
// whole event bodies including physics snapshots. Chain walking is
// bounded, recent, and one row resident at a time.
async function walkRecentEvents(db, maxScan, visit) {
  const metaTx = db.transaction(META, 'readonly');
  const metaDone = txDone(metaTx);
  const headReq = metaTx.objectStore(META).get('head');
  const head = await new Promise((resolve, reject) => {
    headReq.onsuccess = () => resolve(headReq.result || null);
    headReq.onerror = () => reject(headReq.error || new Error('memory head read failed'));
  });
  await metaDone;
  let cursorHash = head && head.hash ? head.hash : null;
  let scanned = 0;
  while (cursorHash && cursorHash !== GENESIS && scanned < maxScan) {
    const tx = db.transaction(EVENTS, 'readonly');
    const done = txDone(tx);
    const req = tx.objectStore(EVENTS).get(cursorHash);
    const row = await new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error || new Error('memory event read failed'));
    });
    await done;
    if (!row) break;
    scanned += 1;
    if (visit(row, scanned) === false) break;
    cursorHash = row.previousHash;
    if (scanned % 50 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
  }
  return scanned;
}

// Constant-size head readback for the live settings screen. This checks the
// latest stored event, not the entire historical chain.
export async function readMemoryHead() {
  const db = await openDB();
  try {
    const tx = db.transaction([META, EVENTS], 'readonly');
    const done = txDone(tx);
    const result = new Promise((resolve, reject) => {
      const head = tx.objectStore(META).get('head');
      head.onerror = () => reject(head.error);
      head.onsuccess = () => {
        const meta = head.result;
        if (!meta) { resolve(null); return; }
        const req = tx.objectStore(EVENTS).get(meta.hash);
        req.onerror = () => reject(req.error);
        req.onsuccess = () => resolve({meta, row:req.result});
      };
    });
    const [found] = await Promise.all([result, done]);
    if (!found) return {sequence:0,head:GENESIS,verified:true};
    if (!found.row) throw new Error('memory head event missing');
    const {hash,...row} = found.row;
    if (row.identity !== IDENTITY || found.meta.sequence !== row.sequence ||
        found.meta.hash !== hash || await sha256(row) !== hash) throw new Error('memory head readback mismatch');
    return {sequence:row.sequence,head:hash,verified:true};
  } finally { db.close(); }
}

// Bounded chain window. Validate every event actually read and its binding
// to the head, not a false assertion that all older history was checked.
export async function readGardenWindow(limit=96){
  if(!Number.isSafeInteger(limit)||limit<1||limit>96)throw Error('invalid garden window limit');
  const head=await readMemoryHead(),db=await openDB(),rows=[];
  try{await walkRecentEvents(db,limit,row=>{rows.push(row);});}finally{db.close();}
  let cursor=head.head,seq=head.sequence;
  for(const row of rows){
    const {hash,...event}=row;
    if(hash!==cursor||event.sequence!==seq||event.identity!==IDENTITY||await sha256(event)!==hash)throw Error('garden window integrity mismatch');
    cursor=event.previousHash;seq--;
  }
  if((seq===0&&cursor!==GENESIS)||(seq>0&&rows.length!==limit)||seq<0)throw Error('garden window incomplete');
  return {verified:true,head:head.head,sequence:head.sequence,complete:seq===0,rows:rows.reverse()};
}
export async function readMemoryEvents() {
  const db = await openDB();
  try {
    const tx = db.transaction(EVENTS, 'readonly');
    const done = txDone(tx);
    const req = tx.objectStore(EVENTS).getAll();
    const events = await new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error || new Error('memory events read failed'));
    });
    await done;
    return events.sort((a, b) => a.sequence - b.sequence);
  } finally {
    db.close();
  }
}

export async function verifyMemoryLedger(events = null) {
  const rows = events || await readMemoryEvents();
  let previousHash = GENESIS;
  let sequence = 0;
  for (const row of rows) {
    const { hash, ...event } = row;
    if (event.identity !== IDENTITY || event.sequence !== sequence + 1 || event.previousHash !== previousHash) {
      return { valid: false, checked: sequence, reason: 'identity, sequence, or previous-hash mismatch' };
    }
    if (await sha256(event) !== hash) return { valid: false, checked: sequence, reason: 'event SHA-256 mismatch' };
    previousHash = hash;
    sequence = event.sequence;
  }
  return { valid: true, checked: sequence, head: previousHash };
}

function memoryTerms(value) {
  return String(value || '').toLowerCase().match(/[a-z0-9]{3,}/g) || [];
}

// Same intent floor as the light context pack: a greeting or a confused
// short turn must not scan the whole ledger and keep nothing just because
// "hello" and "huh" are rare in stored turns. Expansion terms widen the
// match honestly, and if still nothing matches, the most recent real turn
// is kept and labelled as a fallback. General questions keep 0 on no match.
export function memoryQueryPlan(query) {
  const direct = Array.from(new Set(memoryTerms(query))).slice(0, 24);
  const intent = classifyTalkIntent(query);
  const expansionByIntent = {
    greeting: ['hello', 'heya', 'cory', 'kind', 'answer'],
    correction: ['hello', 'heya', 'taught', 'correction', 'answer'],
    feeling: ['scared', 'safe', 'feel', 'cory', 'love', 'kind'],
    why: ['because', 'reason', 'answer', 'question'],
    confusion: ['meaning', 'answer', 'ask', 'question', 'words'],
    repair: ['answer', 'different', 'question', 'repeat'],
    frustration: ['kind', 'help', 'answer', 'question'],
    growth: ['learn', 'practice', 'knowledge', 'understand'],
    recall: ['remember', 'earlier', 'memory'],
    question_back: ['ask', 'question'],
    senses: ['sense', 'senses', 'light', 'sound'],
    identity: ['zeref', 'name', 'cory', 'emeth', 'learn'],
    general: [],
  };
  const expansion = expansionByIntent[intent].filter((t) => !direct.includes(t));
  return { intent, direct, expansion, terms: [...direct, ...expansion] };
}

// Restore the old creation -> ledger -> recall return path without treating
// model-generated words as a user's statement or an approved teaching fact.
export function autonomousRecollection(query,data) {
  if(data?.prompt!==null||data?.autonomousIntent?.schema!=='zeref-autonomous-speech/v1'||typeof data.response!=='string'||!data.response.trim())return false;
  // Explicit recollection of prior speech only; no generic identity fallback.
  if(!/\b(?:remember|recall|earlier|previously|what did you say|you said)\b/i.test(String(query||'')))return false;
  const utterance=memoryTerms(data.response.slice(0,1200));
  const terms=memoryTerms(query).filter(x=>!['remember','recall','earlier','previously','what','did','you','say','said','zeref','about','your','the','that','this'].includes(x));
  return terms.length?terms.some(x=>utterance.includes(x)):true;
}
export function autonomousMemoryLine(sequence,data,max=360){
  return 'Zeref autonomous experience #'+sequence+' (prior native speech; no user prompt; not taught or verified fact): '+String(data.response||'').slice(0,max);
}

export async function retrieveMemoryContext(query, limit = 5) {
  const terms = Array.from(new Set(memoryTerms(query)));
  if (!terms.length) return '';
  const rows = await readMemoryEvents();
  const candidates = rows.filter((row) => ['zeref_turn','zeref_autonomous_turn','guest_teacher_turn','guest_model_load','zeref_heartbeat','correction_lesson','self_study_event','live_learning_event'].includes(row.type));
  const scored = candidates.map((row) => {
    let data = {};
    try { data = JSON.parse(row.content); } catch { data = { response: row.content }; }
    const searchable = memoryTerms([data.prompt, data.response, data.trigger, data.assistant, data.ownerText, data.topic, data.candidate, data.additionalThought, data.modelId, data.modelName, data.dtype, data.device, data.outcome, data.kind, data.tick, data.model && data.model.name, data.model && data.model.conditioning, data.body && data.body.status, row.metadata && row.metadata.model].join(' '));
    let overlap = terms.reduce((count, term) => count + (searchable.includes(term) ? 1 : 0), 0);
    if (row.type === 'zeref_autonomous_turn') { if(!autonomousRecollection(query,data))return {row,data,score:0}; overlap=Math.max(1,overlap); }
    return { row, data, score: overlap * 10 + row.sequence / Math.max(1, rows.length) };
  }).filter((item) => item.score > 1).sort((a, b) => b.score - a.score || b.row.sequence - a.row.sequence).slice(0, Math.max(1, Math.min(10, limit)));
  if (!scored.length) return '';
  return 'Retrieved persistent memory records (historical records, not proof of model training):\\n' + scored.map(({ row, data }) => {
    const prompt = String(data.prompt || '').slice(0, 500);
    const response = String(data.response || '').slice(0, 900);
    if (row.type === 'zeref_heartbeat') {
      const state = data.state || {};
      const model = data.model || {};
      return 'CNS heartbeat #' + row.sequence + ': ' + String(data.kind || 'unknown') + ', tick ' + String(data.tick ?? 'unavailable') +
        ', HER54 ' + String(state.dimensions ?? 'unavailable') + 'D (' + String(state.observed ?? 'unavailable') + ' observed), model ' +
        String(model.name || model.id || 'unavailable') + ', conditioning ' + String(model.conditioning || 'unavailable') +
        ', body ' + String((data.body && data.body.status) || 'unavailable') + '. Input SHA ' + String((data.input && data.input.sha256) || 'unavailable') +
        ', output SHA ' + String((data.output && data.output.sha256) || 'unavailable') + '.';
    }
    if (row.type === 'guest_model_load') {
      const state = data.physicsRuntime || {};
      return 'Guest model load observation #' + row.sequence + ': ' + String(data.modelId || 'unknown model') + ', dtype ' + String(data.dtype || 'unknown') + ', device ' + String(data.device || 'unknown') + ', outcome ' + String(data.outcome || 'unknown') + '. HER54 state tick ' + String(state.tick ?? 'unavailable') + ', observed ' + String(state.observed ?? 'unavailable') + '/54, gain ' + String(state.gain ?? 'unavailable') + '. ' + String(data.detail || '').slice(0, 300);
    }
    if (row.type === 'guest_teacher_turn') {
      const model = data.modelName || (row.metadata && row.metadata.model) || 'unnamed guest model';
      const state = data.physicsRuntime || {};
      return '[TEACHER_NOT_BEAST_VOICE] Guest teacher candidate #' + row.sequence + ' from ' + model + ' (not Zeref, not trained): prompt "' + prompt + '"; candidate answer "' + response + '"; HER54 tick ' + String(state.tick ?? 'unavailable') + ', observed ' + String(state.observed ?? 'unavailable') + '/54.';
    }
    if (row.type === 'correction_lesson') {
      return '[TAUGHT | owner Talk correction | queued for training pool] Correction #' + row.sequence
        + ': when Cory says "' + String(data.trigger || data.user || '').slice(0, 160)
        + '", taught answer "' + String(data.assistant || '').slice(0, 240) + '".';
    }
    if (row.type === 'self_study_event' || row.type === 'live_learning_event') {
      return '[TAUGHT_CANDIDATE | autonomous study | candidate_not_trained] Study #' + row.sequence
        + ': topic "' + String(data.topic || '').slice(0, 180)
        + '"; candidate "' + String(data.candidate || data.response || '').slice(0, 360) + '".';
    }
    if (row.type === 'zeref_autonomous_turn') return autonomousMemoryLine(row.sequence,data,900);
    const state = data.physicsRuntime || {};
    return 'Zeref experience #' + row.sequence + ' (recorded prior turn): prompt "' + prompt + '"; Zeref answer "' + response + '"; HER54 tick ' + String(state.tick ?? 'unavailable') + ', observed ' + String(state.observed ?? 'unavailable') + '/54.';
  }).join('\\n');
}


// Bounded persistent memory retrieval for the phone light-talk lane.
// The desktop path above reads the whole ledger into memory (getAll) and
// parses every event. On a phone beside a resident model that is the peak
// the governor was protecting against, so it paused retrieval entirely and
// her pinned turn got no memory at all. This path walks the store with a
// cursor one row at a time, scores the raw content string without parsing
// it, and keeps only the top few candidates resident. Only kept rows are
// JSON-parsed and formatted. Teacher records keep their label:
// TEACHER_NOT_BEAST_VOICE, never her voice. The ledger itself is untouched:
// append-only, nothing deleted, no cap on what she remembers, only a cap on
// what one phone turn holds in RAM at once.
export async function retrieveMemoryContextBounded(query, { limit = 3, maxScan = 320 } = {}) {
  const plan = memoryQueryPlan(query);
  const terms = plan.terms;
  const empty = { text: '', scanned: 0, kept: 0, teacherKept: 0, intent: plan.intent, fallbackKept: 0 };
  if (!terms.length) return empty;
  const keep = Math.max(1, Math.min(5, limit));
  const scanCap = Math.max(1, Math.min(2000, Math.floor(maxScan) || 320));
  const db = await openDB();
  try {
    const keptRows = [];
    let fallbackRow = null;
    const scanned = await walkRecentEvents(db, scanCap, (row) => {
      if (!row || !['zeref_turn','zeref_autonomous_turn','guest_teacher_turn','correction_lesson','self_study_event','live_learning_event'].includes(row.type)) return;
      let data = {};
      try { data = JSON.parse(row.content); } catch { data = { response: row.content }; }
      if (row.type === 'zeref_autonomous_turn' && !autonomousRecollection(query,data)) return;
      // Score only bounded prompt and response fields. Whole-body
      // lowercasing copied physics snapshots on every phone turn.
      const haystack = [data.prompt, data.response, data.trigger, data.assistant, data.ownerText, data.topic, data.candidate, data.modelName, data.modelId]
        .map((value) => String(value || '').slice(0, 1200)).join(' ').toLowerCase();
      let overlap = 0;
      for (const term of terms) if (haystack.includes(term)) overlap += 1;
      if(row.type==='zeref_autonomous_turn')overlap=Math.max(1,overlap);
      const score = overlap * 10 + (row.type === 'correction_lesson' ? 25 : row.type === 'self_study_event' ? 8 : 0) + (Number.isInteger(row.sequence) ? row.sequence / 100000 : 0);
      if (plan.intent !== 'general' && row.type !== 'zeref_autonomous_turn' && !fallbackRow) fallbackRow = row;
      if (overlap > 0) {
        keptRows.push({ row, score });
        keptRows.sort((a, b) => b.score - a.score || b.row.sequence - a.row.sequence);
        if (keptRows.length > keep) keptRows.length = keep;
      }
    });
    let fallbackKept = 0;
    if (!keptRows.length && fallbackRow) {
      keptRows.push({ row: fallbackRow, score: 0, fallback: true });
      fallbackKept = 1;
    }
    if (!keptRows.length) return { text: '', scanned, kept: 0, teacherKept: 0, intent: plan.intent, fallbackKept: 0 };
    let teacherKept = 0;
    const lines = keptRows.map(({ row, fallback }) => {
      const relevance = fallback ? ' Relevance: ' + plan.intent + ' fallback, most recent real turn, no direct term match.' : '';
      let data = {};
      try { data = JSON.parse(row.content); } catch { data = { response: row.content }; }
      const prompt = String(data.prompt || '').slice(0, 240);
      const response = String(data.response || '').slice(0, 360);
      if (row.type === 'guest_teacher_turn') {
        teacherKept += 1;
        const model = data.modelName || (row.metadata && row.metadata.model) || 'unnamed guest model';
        return '[TEACHER_NOT_BEAST_VOICE] Guest teacher candidate #' + row.sequence + ' from ' + model
          + ' (teacher help behind glass, not Zeref, not trained): prompt "' + prompt
          + '"; candidate answer "' + response + '".' + relevance;
      }
      if (row.type === 'correction_lesson') {
        return '[TAUGHT | owner Talk correction | queued for training pool] Correction #' + row.sequence
          + ': when Cory says "' + String(data.trigger || data.user || '').slice(0, 160)
          + '", taught answer "' + String(data.assistant || '').slice(0, 240) + '".' + relevance;
      }
      if (row.type === 'self_study_event' || row.type === 'live_learning_event') {
        return '[TAUGHT_CANDIDATE | autonomous study | candidate_not_trained] Study #' + row.sequence
          + ': topic "' + String(data.topic || '').slice(0, 180)
          + '"; candidate "' + String(data.candidate || data.response || '').slice(0, 360) + '".' + relevance;
      }
      if (row.type === 'zeref_autonomous_turn') return autonomousMemoryLine(row.sequence,data,360);
      return 'Zeref experience #' + row.sequence + ' (recorded prior turn): prompt "' + prompt
        + '"; Zeref answer "' + response + '".' + relevance;
    });
    return {
      text: 'Retrieved persistent memory records (historical records, not proof of model training):\n' + lines.join('\n'),
      scanned,
      kept: keptRows.length,
      teacherKept,
      intent: plan.intent,
      fallbackKept,
    };
  } finally {
    db.close();
  }
}

// Bounded HER54 restore: cursor-scan for the newest saved physics
// snapshot, keeping one candidate resident. The old restore read the
// whole ledger into memory (getAll) and hash-verified every event on the
// first turn, beside a resident model: exactly the peak that gets a
// phone tab reclaimed. Ledger verification stays its own gated pass.
export async function latestPhysicsSnapshotBounded({ maxScan = 320 } = {}) {
  const scanCap = Math.max(1, Math.min(2000, Math.floor(maxScan) || 320));
  const db = await openDB();
  try {
    let best = null;
    await walkRecentEvents(db, scanCap, (row) => {
      const content = row && typeof row.content === 'string' ? row.content : '';
      if (!content.includes('physicsRuntime')) return;
      try {
        const data = JSON.parse(content);
        const saved = data.physicsRuntime || (row.metadata && row.metadata.physicsRuntime);
        if (saved) {
          best = { sequence: row.sequence || 0, snapshot: saved };
          return false; // newest first: first hit is the latest snapshot
        }
      } catch { /* unreadable row cannot restore state */ }
    });
    return best;
  } finally {
    db.close();
  }
}

export async function exportGitMemoryBundle() {
  const events = await readMemoryEvents();
  const verification = await verifyMemoryLedger(events);
  if (!verification.valid) throw new Error('memory ledger verification failed: ' + verification.reason);
  const header = {
    schema: 'zeref-git-memory-bundle-v1',
    identity: IDENTITY,
    eventCount: events.length,
    head: verification.head,
    exportedAt: new Date().toISOString(),
  };
  return [stableJson(header), ...events.map(stableJson)].join('\n') + '\n';
}

export async function importGitMemoryBundle(text) {
  const lines = String(text || '').trim().split(/\r?\n/);
  if (lines.length < 1) throw new Error('memory bundle is empty');
  let header, rows;
  try {
    header = JSON.parse(lines[0]);
    rows = lines.slice(1).filter(Boolean).map((line) => JSON.parse(line));
  } catch {
    throw new Error('memory bundle is not valid JSONL');
  }
  if (!header || header.schema !== 'zeref-git-memory-bundle-v1' || header.identity !== IDENTITY ||
      header.eventCount !== rows.length) throw new Error('memory bundle header or identity is invalid');
  const importedCheck = await verifyMemoryLedger(rows);
  if (!importedCheck.valid || importedCheck.head !== header.head) throw new Error('imported memory bundle failed its hash-chain check');
  // Validate the additive snapshot lineage before updating the local pointer.
  // Old bundles without this feature retain their existing import semantics.
  let lastLived=null;
  for(const event of rows){
    if(!['zeref_turn','zeref_autonomous_turn'].includes(event.type))continue;
    let data;try{data=JSON.parse(event.content);}catch{continue;}
    const lived=data?.livedExchange;if(!lived)continue;
    if(!isNativeExchange(event.type,event.metadata,data)||!validLived(lived)||lived.previous!==(lastLived?.hash??null)||lived.fromStep!==(lastLived?.snapshot.step??0))throw Error('imported lived exchange lineage mismatch');
    const replay=await carryExchange(lastLived?.snapshot??null,lastLived?.hash??null,event.type,event.metadata,data);
    const near=(a,b)=>Math.abs(a-b)<=1e-12;
    if(!replay||!replay.snapshot.state12.every((v,i)=>near(v,lived.snapshot.state12[i]))||!replay.snapshot.weights.every((row,i)=>row.every((v,j)=>near(v,lived.snapshot.weights[i][j])))||!replay.roles.every((v,i)=>v===lived.roles[i])||!replay.receipts.every((r,i)=>r.applied===lived.receipts[i].applied&&near(r.intended_delta_norm,lived.receipts[i].intended_delta_norm)&&near(r.applied_delta_norm,lived.receipts[i].applied_delta_norm)))throw Error('imported lived exchange replay mismatch');
    lastLived={hash:event.hash,snapshot:lived.snapshot};
  }
  const db = await openDB();
  try {
    const readTx = db.transaction(EVENTS, 'readonly');
    const readDone = txDone(readTx);
    const get = readTx.objectStore(EVENTS).getAll();
    const existing = await new Promise((resolve, reject) => {
      get.onsuccess = () => resolve((get.result || []).sort((a, b) => a.sequence - b.sequence));
      get.onerror = () => reject(get.error || new Error('existing memory read failed'));
    });
    await readDone;
    if (existing.length > rows.length) throw new Error('local ledger is ahead of this Git bundle');
    for (let i = 0; i < existing.length; i++) {
      if (existing[i].hash !== rows[i].hash) throw new Error('Git bundle conflicts with local memory at sequence ' + (i + 1));
    }
    const missing = rows.slice(existing.length);
    if (!missing.length) return { imported: 0, total: rows.length, head: importedCheck.head };
    const tx = db.transaction([EVENTS, META], 'readwrite');
    const done = txDone(tx);
    const store = tx.objectStore(EVENTS);
    for (const event of missing) {
      store.add(event);
      if(event.type==='pocket_visit')tx.objectStore(META).put({key:'pocket-v3',hash:event.hash});
    }
    if(lastLived)tx.objectStore(META).put({key:INDEX_KEY,hash:lastLived.hash});
    tx.objectStore(META).put({ key: 'head', hash: importedCheck.head, sequence: rows.length });
    await done;
    return { imported: missing.length, total: rows.length, head: importedCheck.head };
  } finally {
    db.close();
  }
}

export async function downloadGitMemoryBundle() {
  const text = await exportGitMemoryBundle();
  const blob = new Blob([text], { type: 'application/x-ndjson' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'zeref-git-memory-' + new Date().toISOString().replace(/[:.]/g, '-') + '.jsonl';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { bytes: new TextEncoder().encode(text).byteLength };
}

if (typeof window !== 'undefined') {
  window.__zerefGitMemory = {
    identity: IDENTITY,
    append: appendMemoryEvent,
    read: readMemoryEvents,
    verify: verifyMemoryLedger,
    exportBundle: exportGitMemoryBundle,
    importBundle: importGitMemoryBundle,
    retrieveContext: retrieveMemoryContext,
    retrieveBounded: retrieveMemoryContextBounded,
    downloadBundle: downloadGitMemoryBundle,
  };
}

// Local-only O(1) index into the same append-only ledger, erased with it.
export async function latestPocketVisit(){
 const db=await openDB();
 try {
   const tx=db.transaction([META,EVENTS],'readonly');
   const row=await new Promise((resolve,reject)=>{
     const q=tx.objectStore(META).get('pocket-v3');
     tx.onabort=()=>reject(tx.error);
     q.onsuccess=()=>{
       if(!q.result)return resolve(null);
       const e=tx.objectStore(EVENTS).get(q.result.hash);
       e.onsuccess=()=>resolve(e.result);
     };
   });
   if(row?.type!=='pocket_visit')return null;
   const {hash,...event}=row;
   if(hash!==await sha256(event))return null;
   return JSON.parse(event.content);
 }finally{db.close()}
}
