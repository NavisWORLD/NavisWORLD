// Token Infinity browser archive for Zeref's canonical conversation.
 // Immutable, content-addressed turn pages live in IndexedDB. This is storage,
 // not a neural tokenizer, embedding table, or model-weight update.
'use strict';

const DB_NAME = 'zeref_session_context_v1';
const DB_VERSION = 4;
const IDENTITY = 'bb-deada969';
const NODES = 'transcript_nodes';
const ROOTS = 'transcript_roots';
const HEADS = 'transcript_heads';
const GENESIS = '0'.repeat(64);
export const MAX_PAGE_TOKENS = 2048;
const SCHEMA = 'zeref-token-infinity-page/v1';
const ROOT_SCHEMA = 'zeref-token-infinity-root/v1';
let appendQueue = Promise.resolve();

function stableJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(stableJson).join(',') + ']';
  return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + stableJson(value[key])).join(',') + '}';
}

async function sha256(value) {
  const bytes = new TextEncoder().encode(typeof value === 'string' ? value : stableJson(value));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

function identityKey(value = IDENTITY) {
  if (typeof value !== 'string' || !value.trim() || value.length > 160) throw new Error('invalid transcript identity');
  return value;
}

function cleanMessages(value) {
  if (!Array.isArray(value)) throw new TypeError('turn messages must be an array');
  const messages = value.filter(message =>
    message && (message.role === 'user' || message.role === 'assistant') && typeof message.content === 'string'
  ).map(message => ({ role: message.role, content: message.content }));
  if (!messages.length || messages.length !== value.length) throw new Error('turn contains unsupported or empty messages');
  return messages;
}

function checkedCondition54(value) {
  if (value === null || value === undefined) return null;
  const state = Array.from(value, Number);
  if (state.length !== 54 || !state.every(number => Number.isFinite(number) && Math.abs(number) <= 1)) {
    throw new Error('transcript HER54 state must contain 54 finite values in [-1,1]');
  }
  return state;
}

function promptText(messages) {
  return messages.map(message => message.role + ': ' + message.content).join('\n') + '\nassistant:';
}

function transactionDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error || new Error('Token Infinity transaction failed'));
    tx.onabort = () => reject(tx.error || new Error('Token Infinity transaction aborted'));
  });
}

function requestValue(request, label) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error || new Error(label + ' failed'));
  });
}

function openDB() {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) return reject(new Error('IndexedDB is unavailable'));
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('hebbian_fast_state')) db.createObjectStore('hebbian_fast_state', { keyPath: 'sessionKey' });
      if (!db.objectStoreNames.contains('conversation_transcript')) db.createObjectStore('conversation_transcript', { keyPath: 'sessionKey' });
      if (!db.objectStoreNames.contains('memory_events')) db.createObjectStore('memory_events', { keyPath: 'hash' });
      if (!db.objectStoreNames.contains('memory_meta')) db.createObjectStore('memory_meta', { keyPath: 'key' });
      if (!db.objectStoreNames.contains(NODES)) db.createObjectStore(NODES, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(ROOTS)) db.createObjectStore(ROOTS, { keyPath: 'rootHash' });
      if (!db.objectStoreNames.contains(HEADS)) db.createObjectStore(HEADS, { keyPath: 'sessionKey' });
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(request.error || new Error('IndexedDB open failed'));
    request.onblocked = () => reject(new Error('IndexedDB upgrade is blocked'));
  });
}

async function readHead(db, sessionKey) {
  const tx = db.transaction(HEADS, 'readonly');
  const done = transactionDone(tx);
  const result = await requestValue(tx.objectStore(HEADS).get(sessionKey), 'transcript head read');
  await done;
  return result;
}

export async function readTranscriptHead({ sessionKey = IDENTITY } = {}) {
  const key = identityKey(sessionKey);
  const db = await openDB();
  try { return await readHead(db, key); }
  finally { db.close(); }
}

async function readNode(db, id) {
  const tx = db.transaction(NODES, 'readonly');
  const done = transactionDone(tx);
  const result = await requestValue(tx.objectStore(NODES).get(id), 'transcript page read');
  await done;
  return result;
}

function rootBody(sessionKey, epoch, headNodeId, pageCount, messageCount, turnCount) {
  return { schema: ROOT_SCHEMA, identity: sessionKey, epoch, headNodeId, pageCount, messageCount, turnCount };
}

async function makeRoot(sessionKey, epoch, headNodeId, pageCount, messageCount, turnCount) {
  const body = rootBody(sessionKey, epoch, headNodeId, pageCount, messageCount, turnCount);
  return { ...body, rootHash: await sha256(body) };
}

async function makePage(sessionKey, sequence, previousDigest, messages, condition54, tokenCount) {
  const body = { schema: SCHEMA, identity: sessionKey, sequence, previousDigest, messages, condition54, tokenCount };
  const digest = await sha256(body);
  return { ...body, id: digest, digest };
}

async function appendOne(input) {
  const sessionKey = identityKey(input.sessionKey);
  const messages = cleanMessages(input.messages);
  const condition54 = checkedCondition54(input.condition54);
  const tokenCount = input.tokenCount;
  if (!Number.isInteger(tokenCount) || tokenCount < 1 || tokenCount > MAX_PAGE_TOKENS) {
    throw new Error('each stored turn must fit within the 2048-token page limit');
  }
  const db = await openDB();
  try {
    for (let attempt = 0; attempt < 8; attempt++) {
      const previous = await readHead(db, sessionKey);
      const epoch = previous ? previous.epoch : 0;
      const sequence = previous ? previous.pageCount + 1 : 1;
      const previousDigest = previous && previous.headNodeId ? previous.headNodeId : GENESIS;
      const page = await makePage(sessionKey, sequence, previousDigest, messages, condition54, tokenCount);
      const messageCount = (previous ? previous.messageCount : 0) + messages.length;
      const turnCount = (previous ? previous.turnCount : 0) + 1;
      const root = await makeRoot(sessionKey, epoch, page.id, sequence, messageCount, turnCount);
      const tx = db.transaction([NODES, ROOTS, HEADS], 'readwrite');
      const done = transactionDone(tx);
      const headRequest = tx.objectStore(HEADS).get(sessionKey);
      let conflict = false;
      headRequest.onsuccess = () => {
        const current = headRequest.result || null;
        if ((current && current.rootHash) !== (previous && previous.rootHash)) {
          conflict = true;
          tx.abort();
          return;
        }
        tx.objectStore(NODES).add(page);
        tx.objectStore(ROOTS).add(root);
        tx.objectStore(HEADS).put({ ...root, sessionKey });
      };
      try {
        await done;
        return {
          rootHash: root.rootHash, pageDigest: page.digest, pageCount: root.pageCount,
          messageCount: root.messageCount, turnCount: root.turnCount,
          newNodes: 1, droppedMessages: 0, pageTokens: tokenCount, maxPageTokens: MAX_PAGE_TOKENS,
        };
      } catch (error) {
        if (!conflict) throw error;
      }
    }
    throw new Error('transcript head changed too frequently; retry this turn');
  } finally {
    db.close();
  }
}

export function appendTurn(input) {
  const run = appendQueue.then(() => appendOne(input));
  appendQueue = run.catch(() => {});
  return run;
}

export async function migrateMessages(value, { countTokens, sessionKey = IDENTITY } = {}) {
  const key = identityKey(sessionKey);
  if (typeof countTokens !== 'function') throw new TypeError('migration requires the verified tokenizer');
  const messages = cleanMessages(value);
  const db = await openDB();
  try {
    const existing = await readHead(db, key);
    if (existing) return { status: 'already_migrated', rootHash: existing.rootHash, pageCount: existing.pageCount, messageCount: existing.messageCount, droppedMessages: 0 };
    const pages = [];
    let previousDigest = GENESIS;
    let messageCount = 0;
    let turnCount = 0;
    for (let offset = 0; offset < messages.length; offset += 2) {
      const pair = messages.slice(offset, offset + 2);
      const tokenCount = countTokens(promptText(pair));
      if (!Number.isInteger(tokenCount) || tokenCount < 1 || tokenCount > MAX_PAGE_TOKENS) {
        throw new Error('legacy transcript contains a turn larger than the 2048-token page limit');
      }
      const page = await makePage(key, pages.length + 1, previousDigest, pair, null, tokenCount);
      pages.push(page);
      previousDigest = page.id;
      messageCount += pair.length;
      if (pair.some(message => message.role === 'assistant')) turnCount++;
    }
    let root = null;
    const roots = [];
    let accumulatedMessages = 0;
    let accumulatedTurns = 0;
    for (const page of pages) {
      accumulatedMessages += page.messages.length;
      if (page.messages.some(message => message.role === 'assistant')) accumulatedTurns++;
      root = await makeRoot(key, 0, page.id, page.sequence, accumulatedMessages, accumulatedTurns);
      roots.push(root);
    }
    const finalRoot = root || await makeRoot(key, 0, null, 0, 0, 0);
    const tx = db.transaction([NODES, ROOTS, HEADS], 'readwrite');
    const done = transactionDone(tx);
    const headRequest = tx.objectStore(HEADS).get(key);
    let conflict = false;
    headRequest.onsuccess = () => {
      if (headRequest.result) {
        conflict = true;
        tx.abort();
        return;
      }
      for (const page of pages) tx.objectStore(NODES).add(page);
      if (roots.length) for (const item of roots) tx.objectStore(ROOTS).add(item);
      else tx.objectStore(ROOTS).add(finalRoot);
      tx.objectStore(HEADS).put({ ...finalRoot, sessionKey: key });
    };
    try { await done; }
    catch (error) {
      if (!conflict) throw error;
      const head = await readHead(db, key);
      return { status: 'already_migrated', rootHash: head.rootHash, pageCount: head.pageCount, messageCount: head.messageCount, droppedMessages: 0 };
    }
    return {
      status: 'migrated', rootHash: finalRoot.rootHash, pageCount: finalRoot.pageCount,
      messageCount, turnCount, droppedMessages: 0, newNodes: pages.length,
    };
  } finally {
    db.close();
  }
}

export async function readPage(id) {
  const db = await openDB();
  try {
    const page = await readNode(db, id);
    if (!page) throw new Error('transcript page is missing');
    const { id: storedId, digest, ...body } = page;
    if (storedId !== digest || await sha256(body) !== digest) throw new Error('transcript page digest mismatch');
    return page;
  } finally { db.close(); }
}

export async function readRecentMessages({ countTokens, maxTokens = 1984, sessionKey = IDENTITY } = {}) {
  if (typeof countTokens !== 'function') throw new TypeError('bounded prompt read requires the verified tokenizer');
  const key = identityKey(sessionKey);
  const db = await openDB();
  try {
    const head = await readHead(db, key);
    if (!head || !head.headNodeId) return { messages: [], stats: { rootHash: head && head.rootHash || null, pageCount: 0, messageCount: 0, turnCount: 0, materializedPages: 0, materializedMessages: 0, omittedFromPrompt: 0, droppedMessages: 0 } };
    const budget = Math.min(MAX_PAGE_TOKENS, Math.max(1, Math.floor(maxTokens)));
    let cursor = head.headNodeId;
    let messages = [];
    let materializedPages = 0;
    while (cursor && cursor !== GENESIS) {
      const page = await readNode(db, cursor);
      if (!page) throw new Error('transcript page chain is incomplete');
      const { id, digest, ...body } = page;
      if (id !== digest || await sha256(body) !== digest) throw new Error('transcript page digest mismatch');
      const candidate = [...page.messages, ...messages];
      if (countTokens(promptText(candidate)) > budget) break;
      messages = candidate;
      materializedPages++;
      cursor = page.previousDigest;
    }
    return {
      messages,
      stats: {
        rootHash: head.rootHash, pageCount: head.pageCount, messageCount: head.messageCount,
        turnCount: head.turnCount, materializedPages, materializedMessages: messages.length,
        omittedFromPrompt: Math.max(0, head.messageCount - messages.length), droppedMessages: 0,
        promptTokens: countTokens(promptText(messages)), maxPromptTokens: budget,
      },
    };
  } finally { db.close(); }
}

export async function readAllMessages({ sessionKey = IDENTITY, maxMessages = 1000000 } = {}) {
  const key = identityKey(sessionKey);
  const db = await openDB();
  try {
    const head = await readHead(db, key);
    if (!head || !head.headNodeId) return { messages: [], head };
    const pages = [];
    let cursor = head.headNodeId;
    while (cursor && cursor !== GENESIS) {
      if (pages.length >= maxMessages) throw new Error('transcript read quota exceeded');
      const page = await readNode(db, cursor);
      if (!page) throw new Error('transcript page chain is incomplete');
      const { id, digest, ...body } = page;
      if (id !== digest || await sha256(body) !== digest) throw new Error('transcript page digest mismatch');
      pages.push(page);
      cursor = page.previousDigest;
    }
    pages.reverse();
    return { messages: pages.flatMap(page => page.messages), head, pages };
  } finally { db.close(); }
}

export async function verifyTranscript({ sessionKey = IDENTITY } = {}) {
  const key = identityKey(sessionKey);
  const db = await openDB();
  try {
    const head = await readHead(db, key);
    if (!head) return { valid: true, checkedPages: 0, pageCount: 0, messageCount: 0, rootHash: null, droppedMessages: 0 };
    const rootTx = db.transaction(ROOTS, 'readonly');
    const rootDone = transactionDone(rootTx);
    const root = await requestValue(rootTx.objectStore(ROOTS).get(head.rootHash), 'root record read');
    await rootDone;
    if (!root || root.rootHash !== head.rootHash || root.identity !== key) return { valid: false, checkedPages: 0, reason: 'root record mismatch' };
    const storedRootBody = rootBody(root.identity, root.epoch, root.headNodeId, root.pageCount, root.messageCount, root.turnCount);
    const headRootBody = rootBody(key, head.epoch, head.headNodeId, head.pageCount, head.messageCount, head.turnCount);
    if (stableJson(storedRootBody) !== stableJson(headRootBody)
        || await sha256(storedRootBody) !== head.rootHash) {
      return { valid: false, checkedPages: 0, reason: 'root hash mismatch' };
    }
    let cursor = head.headNodeId;
    let expectedSequence = head.pageCount;
    let messages = 0;
    let turns = 0;
    let checkedPages = 0;
    while (cursor && cursor !== GENESIS) {
      const page = await readNode(db, cursor);
      if (!page) return { valid: false, checkedPages, reason: 'page missing' };
      const { id, digest, ...body } = page;
      const validCondition = page.condition54 === null
        || (Array.isArray(page.condition54) && page.condition54.length === 54
          && page.condition54.every(value => Number.isFinite(value) && Math.abs(value) <= 1));
      if (id !== cursor || digest !== cursor || page.sequence !== expectedSequence
          || !Number.isInteger(page.tokenCount) || page.tokenCount < 1 || page.tokenCount > MAX_PAGE_TOKENS
          || !Array.isArray(page.messages) || !validCondition || await sha256(body) !== digest) {
        return { valid: false, checkedPages, reason: 'page digest, token bound, or sequence mismatch' };
      }
      messages += page.messages.length;
      if (page.messages.some(message => message.role === 'assistant')) turns++;
      checkedPages++;
      expectedSequence--;
      cursor = page.previousDigest;
    }
    const valid = expectedSequence === 0 && checkedPages === head.pageCount
      && messages === head.messageCount && turns === head.turnCount;
    return { valid, checkedPages, pageCount: head.pageCount, messageCount: messages, turnCount: turns,
      rootHash: head.rootHash, droppedMessages: 0, reason: valid ? null : 'page, message, or turn count mismatch' };
  } finally { db.close(); }
}

export async function resetTranscript({ sessionKey = IDENTITY } = {}) {
  const key = identityKey(sessionKey);
  const db = await openDB();
  try {
    const previous = await readHead(db, key);
    const epoch = previous ? previous.epoch + 1 : 1;
    const root = await makeRoot(key, epoch, null, 0, 0, 0);
    const tx = db.transaction([ROOTS, HEADS], 'readwrite');
    const done = transactionDone(tx);
    tx.objectStore(ROOTS).add(root);
    tx.objectStore(HEADS).put({ ...root, sessionKey: key });
    await done;
    return { rootHash: root.rootHash, pageCount: 0, messageCount: 0, turnCount: 0, archivedPreviousRoot: previous && previous.rootHash || null, droppedMessages: 0 };
  } finally { db.close(); }
}

export function formatPromptMessages(messages) {
  return promptText(cleanMessages(messages));
}

if (typeof window !== 'undefined') {
  window.__zerefTokenInfinity = {
    identity: IDENTITY,
    appendTurn,
    migrateMessages,
    readRecentMessages,
    readTranscriptHead,
    readAllMessages,
    readPage,
    verifyTranscript,
    resetTranscript,
  };
}
