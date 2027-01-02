import { allocateContextText } from './context-budget.mjs?v=payload1-dictionary2';
import { focusTalkQuery,isDefinitionQuery } from './talk-intent.mjs?v=focus1';
// Approved, provenance-labelled context for Zeref's local browser brain.
// The neural checkpoint still advances only through the reviewed pin-promotion path.
// Reading context is separate: open-license bank passages and owner-approved feed passages
// are retrieved at chat time, with the feed permanently labelled READ, NOT TRAINED.
const BANK_URL = 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/main/apps/beastbox-cloud/public/knowledge-bank/bank.json';
const FEED_URL = 'https://raw.githubusercontent.com/NavisWORLD/NavisWORLD/main/zeref/feed/index/index.json';
const MAX_PASSAGES = 3;
const MAX_FEED_PASSAGES = 2;
const MAX_PASSAGE_CHARS = 280;
const CACHE_MS = 5 * 60 * 1000;
let cachedBank = null, cachedBankAt = 0, bankPending = null;
let cachedFeed = null, cachedFeedAt = 0, feedPending = null;

const STOP = new Set(['about','after','again','also','and','are','because','been','being','between','could','does','each','from','have','here','into','just','more','most','only','other','over','same','some','such','than','that','their','them','then','there','these','they','this','those','through','under','very','want','what','when','where','which','while','with','would','your']);
function tokens(value) {
  return String(value || '').toLocaleLowerCase().match(/[\p{L}\p{N}]{2,}/gu)?.filter(t => !STOP.has(t)) || [];
}
const QUERY_GRAMMAR=new Set(['is','am','was','were','be','to','of','in','it','on','as','at','by','or','an','we','me','us','my','you','he','she','if','do','did','can','should','the','for','not','tell','explain','define','describe','calculate','list','help','please','mean','meaning']);
export function knowledgeQueryTerms(value){return [...new Set(tokens(focusTalkQuery(value)).filter(t=>!QUERY_GRAMMAR.has(t)))];}
function excerpt(value) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  if (text.length <= MAX_PASSAGE_CHARS) return text;
  const head = text.slice(0, MAX_PASSAGE_CHARS);
  const stop = Math.max(head.lastIndexOf('. '), head.lastIndexOf('! '), head.lastIndexOf('? '));
  return (stop > 100 ? head.slice(0, stop + 1) : head.replace(/\s+\S*$/, '')).trim();
}
async function readJson(url, label) {
  const response = await fetch(url, { cache: 'no-cache' });
  if (!response.ok) throw new Error(label + ' HTTP ' + response.status);
  return response.json();
}
function validateBank(value) {
  if (!value || !Array.isArray(value.entries) || !Number.isInteger(value.count) || value.entries.length !== value.count) {
    throw new Error('knowledge bank shape or count is invalid');
  }
  const entries = value.entries.filter(e =>
    e && typeof e.id === 'string' && typeof e.title === 'string' &&
    typeof e.text === 'string' && typeof e.source === 'string' &&
    typeof e.license === 'string' && e.license.trim()
  );
  if (!entries.length) throw new Error('knowledge bank has no provenance-complete entries');
  return entries;
}
function validateFeed(value) {
  if (value?.schema !== 'navisworld-zeref-reading-index/v1' ||
      !String(value.label || '').includes('READ, NOT TRAINED') ||
      !Array.isArray(value.docs) || !Array.isArray(value.chunks) || !value.docs.length) {
    throw new Error('approved feed index schema or policy is invalid');
  }
  const docs = value.docs.filter(d => d && typeof d.title === 'string' &&
    typeof d.source_url === 'string' && typeof d.license === 'string' &&
    typeof d.sha256 === 'string' && /^[0-9a-f]{64}$/.test(d.sha256));
  if (!docs.length) throw new Error('approved feed has no provenance-complete documents');
  return { docs, chunks: value.chunks.filter(c => c && Number.isInteger(c.doc) && typeof c.text === 'string' && docs[c.doc]) };
}
export async function loadKnowledgeBank({ force = false } = {}) {
  if (!force && cachedBank && Date.now() - cachedBankAt < CACHE_MS) return cachedBank;
  if (bankPending) return bankPending;
  bankPending = (async () => {
    const parsed = await readJson(BANK_URL, 'knowledge bank');
    const entries = validateBank(parsed);
    cachedBank = { entries, count: entries.length, declaredCount: parsed.count };
    cachedBankAt = Date.now();
    return cachedBank;
  })();
  try { return await bankPending; } finally { bankPending = null; }
}
export async function loadApprovedFeed({ force = false } = {}) {
  if (!force && cachedFeed && Date.now() - cachedFeedAt < CACHE_MS) return cachedFeed;
  if (feedPending) return feedPending;
  feedPending = (async () => {
    const parsed = await readJson(FEED_URL, 'approved reading feed');
    cachedFeed = validateFeed(parsed);
    cachedFeedAt = Date.now();
    return cachedFeed;
  })();
  try { return await feedPending; } finally { feedPending = null; }
}
export function retrieveKnowledge(bank, query, { k = MAX_PASSAGES } = {}) {
  if (!bank?.entries?.length) return [];
  const terms = knowledgeQueryTerms(query);
  if (!terms.length) return [];
  const docs = bank.entries.map(entry => ({ entry, words: tokens(entry.title + ' ' + entry.text) }));
  const df = new Map();
  for (const term of terms) df.set(term, docs.reduce((n, d) => n + (d.words.includes(term) ? 1 : 0), 0));
  const definition=isDefinitionQuery(query);
  const titled=definition&&docs.some(({entry})=>tokens(entry.title).some(t=>terms.includes(t)));
  const scored = docs.map(({ entry, words }) => {
    const freq = new Map();
    for (const word of words) freq.set(word, (freq.get(word) || 0) + 1);
    let score = 0;
    for (const term of terms) {
      const n = df.get(term) || 0, tf = freq.get(term) || 0;
      if (!n || !tf) continue;
      const idf = Math.log(1 + (docs.length - n + 0.5) / (n + 0.5));
      score += idf * (tf * 2.2) / (tf + 1.2);
    }
    const titleMatch=definition&&tokens(entry.title).some(t=>terms.includes(t));
    return { entry, score: titled&&!titleMatch?0:score+(titleMatch?2:0) };
  }).filter(x => x.score >= 1.5).sort((a, b) => b.score - a.score || a.entry.id.localeCompare(b.entry.id));
  return scored.slice(0, k).map(({ entry, score }) => ({
    id: entry.id, domain: entry.domain || 'general', title: entry.title,
    excerpt: excerpt(entry.text), source: entry.source, license: entry.license,
    version: entry.version ?? null, score: Number(score.toFixed(3)), kind: 'OPEN_LICENSE_KNOWLEDGE',
  }));
}
export function retrieveApprovedFeed(feed, query, { k = MAX_FEED_PASSAGES } = {}) {
  if (!feed?.docs?.length || !feed?.chunks?.length) return [];
  const terms = knowledgeQueryTerms(query);
  if (!terms.length) return [];
  const definition=isDefinitionQuery(query);
  const rows = feed.chunks.map(chunk => ({ chunk, doc: feed.docs[chunk.doc], words: tokens(chunk.text) })).filter(row=>!definition||tokens(row.doc.title).some(t=>terms.includes(t)));
  const df = new Map();
  for (const term of terms) df.set(term, rows.reduce((n, row) => n + (row.words.includes(term) ? 1 : 0), 0));
  const scored = rows.map(row => {
    const freq = new Map();
    for (const word of row.words) freq.set(word, (freq.get(word) || 0) + 1);
    let score = 0;
    for (const term of terms) {
      const n = df.get(term) || 0, tf = freq.get(term) || 0;
      if (!n || !tf) continue;
      const idf = Math.log(1 + (rows.length - n + 0.5) / (n + 0.5));
      score += idf * (tf * 2.2) / (tf + 1.2);
    }
    return { ...row, score };
  }).filter(x => x.score >= 0.25)
    .sort((a, b) => b.score - a.score || a.doc.title.localeCompare(b.doc.title) || a.chunk.n - b.chunk.n);
  const seen = new Set(), out = [];
  for (const row of scored) {
    const key = row.doc.sha256 + ':' + String(row.chunk.text).replace(/\s+/g,' ').trim();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: row.doc.id, title: row.doc.title, excerpt: excerpt(row.chunk.text),
      source: row.doc.source_url, license: row.doc.license, sha256: row.doc.sha256,
      label: 'READ, NOT TRAINED', kind: 'APPROVED_FEED',
      score: Number(row.score.toFixed(3)),
    });
    if (out.length >= k) break;
  }
  return out;
}
export function formatKnowledgeContext(bankHits, feedHits, query = '') {
  const bank = Array.isArray(bankHits) ? bankHits : [];
  const feed = Array.isArray(feedHits) ? feedHits : [];
  const asciiIntent = /\b(ascii|draw|drawing|sketch|diagram|text art)\b/i.test(String(query));
  const guidance = asciiIntent
    ? 'Task skill: the user asked for text-based art. Create the requested picture with printable ASCII characters, preserve spacing in a code block, make it recognizable, and follow requested edits. Do not replace the drawing with a description.'
    : 'Conversation skill: answer the user\'s actual request directly, use the recent conversation for continuity, and distinguish sourced facts from uncertainty.';
  const feedNotes = feed.map(h => '[APPROVED READING FEED | READ, NOT TRAINED | ' + h.title + ' | ' + h.source + ' | ' + h.license + ' | sha256 ' + h.sha256 + '] ' + h.excerpt);
  const bankNotes = bank.map(h => '[OPEN-LICENSE KNOWLEDGE | ' + h.title + ' | ' + h.id + ' | ' + h.source + ' | ' + h.license + '] ' + h.excerpt);
  return allocateContextText([guidance, ...bankNotes, ...feedNotes].join('\n'), 2200).text;
}
export function knowledgeReceipt(bankHits, feedHits) {
  const feed = (Array.isArray(feedHits) ? feedHits : []).map(h => 'READ, NOT TRAINED · ' + h.title + ' · ' + h.source + ' · ' + h.license + ' · sha256 ' + h.sha256.slice(0, 12));
  const bank = (Array.isArray(bankHits) ? bankHits : []).map(h => 'open-license · ' + h.title + ' · ' + h.id + ' · ' + h.source + ' · ' + h.license);
  return [...feed, ...bank];
}
export function invalidateKnowledgeBank() {
  cachedBank = null; cachedBankAt = 0; cachedFeed = null; cachedFeedAt = 0;
}
