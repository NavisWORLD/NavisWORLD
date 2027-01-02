// Bounded phone context for Zeref Talk (light talk governor lane).
//
// Root cause this fixes: on iOS the governor blanket-paused every context
// source, so her pinned turn ran with no retrieved context, no persistent
// memory, and no teacher memory at all. The heavy paths were heavy in
// specific ways: the knowledge bank is a 417 KB JSON whose retrieval
// tokenized every entry into word arrays and frequency maps on every turn,
// and memory retrieval read the whole append-only ledger into memory twice
// per turn. None of that is needed to give her real context on a phone.
//
// This module serves the same sources inside a hard byte budget:
//   - a compact same-origin pack of the open-license bank (interned
//     provenance strings, excerpt-bounded text, about 99 KB for 856
//     entries) with the live bank as a bounded streamed fallback,
//   - the approved reading feed index (about 12 KB, READ, NOT TRAINED),
//   - the landed teacher shelf (dialogue.jsonl, about 81 KB, every row
//     labelled TEACHER_NOT_BEAST_VOICE in its own provenance),
//   - bounded persistent memory through git-memory cursor retrieval.
// Every shard is fetched with a timeout and a streamed byte cap, scored by
// term overlap without materializing per-entry word maps, and trimmed to a
// fixed character budget before it reaches her prompt. A shard that fails
// is labelled unavailable in the receipt and the rest of the pack is still
// served. Nothing here is invented context, and teacher text is never
// presented as her voice: it rides in labelled TEACHER_NOT_BEAST_VOICE and
// her pinned brain writes the only visible reply, verbatim.

import { allocateSections } from './context-budget.mjs?v=payload1-dictionary2';
import { classifyTalkIntent, focusTalkQuery,isDefinitionQuery } from './talk-intent.mjs?v=senses2-focus1';

export const LIGHT_CONTEXT_BUDGET = Object.freeze({
  packMaxBytes: 262144,        // compact pack fetch cap (actual pack about 99 KB)
  bankFallbackMaxBytes: 786432, // live bank fallback cap (actual about 417 KB)
  feedMaxBytes: 131072,         // approved feed index cap (actual about 12 KB)
  teacherShelfMaxBytes: 262144, // landed dialogue cap (actual about 81 KB)
  fetchTimeoutMs: 6000,
  maxContextChars: 1150,        // inside core's 1600-char section budget, leaving headroom for the teacher suggestion and DERIVED hash54 physics appended after the pack
  maxBankPassages: 2,
  maxFeedPassages: 1,
  maxTeacherRows: 1,
  maxPassageChars: 240,
  cacheMs: 5 * 60 * 1000,
});

const PACK_URL = 'zeref-brain/light-context-pack.json';
const BANK_URL = 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/main/apps/beastbox-cloud/public/knowledge-bank/bank.json';
const FEED_URL = 'https://raw.githubusercontent.com/NavisWORLD/NavisWORLD/main/zeref/feed/index/index.json';
const TEACHER_SHELF_URL = 'https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/main/evidence/zeref-talk-lessons/dialogue.jsonl';

const STOP = new Set(['about', 'after', 'again', 'also', 'and', 'are', 'because', 'been', 'being', 'between', 'could', 'does', 'each', 'from', 'have', 'here', 'into', 'just', 'more', 'most', 'only', 'other', 'over', 'same', 'some', 'such', 'than', 'that', 'their', 'them', 'then', 'there', 'these', 'they', 'this', 'those', 'through', 'under', 'very', 'want', 'what', 'when', 'where', 'which', 'while', 'with', 'would', 'your']);

const QUERY_GRAMMAR=new Set(['is','am','was','were','be','to','of','in','it','on','as','at','by','or','an','we','me','us','my','you','he','she','if','do','did','can','should','the','for','not','tell','explain','define','describe','calculate','list','help','please','mean','meaning']);
export function lightTerms(value) {
  return [...new Set((focusTalkQuery(value).toLocaleLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || [])
    .filter((t) => !STOP.has(t)&&!QUERY_GRAMMAR.has(t)))].slice(0, 24);
}

// Term overlap score without building word arrays or frequency maps for the
// whole corpus: one lowercased haystack per candidate, counted in place.
// Whole-word hits only. The old substring count matched "hi" inside
// "achieve" and "hello" inside nothing at all on the teacher shelf, so a
// greeting kept the wrong row or no row. Terms are letter/digit runs, so a
// bounded regex per term is exact and cheap at this corpus size.
export function termHits(haystack, term) {
  const text = String(haystack || '').toLocaleLowerCase();
  const needle = String(term || '').toLocaleLowerCase();
  if (!needle) return 0;
  const re = new RegExp('(^|[^\\p{L}\\p{N}])' + needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?=$|[^\\p{L}\\p{N}])', 'gu');
  let hits = 0;
  while (re.exec(text) && hits < 3) hits += 1;
  return hits;
}
export function overlapScore(haystack, terms) {
  if (!terms.length) return 0;
  let score = 0;
  for (const term of terms) {
    const hits = termHits(haystack, term);
    if (hits) score += 1 + Math.log(hits);
  }
  return score;
}

// Short social turns are the common phone case and the old exact-term
// scoring starved them: "hello" appears in zero teacher rows and "huh" in
// zero rows anywhere, so both kept 0 of 856 and 0 of 97 while the receipt
// implied the shelves were empty. Intent expansion plus an honest
// fallback floor fixes the shape: greeting, confusion, and identity turns
// always keep real greeting and teacher rows when the shelves hold them,
// labelled as fallback relevance, never dressed up as a direct match.
// A general question with no match still keeps 0. Nothing is invented.
export function queryIntent(query) { return classifyTalkIntent(query); }
const INTENT_EXPANSION = Object.freeze({
  greeting: ['greeting', 'greet', 'hello', 'welcome', 'kind', 'thanks', 'answer'],
  correction: ['hello', 'greeting', 'meaning', 'answer', 'kind'],
  feeling: ['scared', 'safe', 'feel', 'feeling', 'kind', 'help', 'love', 'breath'],
  why: ['because', 'reason', 'answer', 'question', 'meaning'],
  confusion: ['meaning', 'answer', 'ask', 'question', 'again', 'words', 'help'],
  repair: ['answer', 'different', 'question', 'clarify', 'meaning'],
  frustration: ['frustration', 'kind', 'help', 'listen', 'question'],
  growth: ['learn', 'practice', 'knowledge', 'understand', 'question'],
  recall: ['remember', 'memory', 'earlier', 'recall', 'answer'],
  question_back: ['ask', 'question', 'kind', 'help'],
  senses: ['sense', 'senses', 'light', 'sound', 'label', 'derived', 'measured'],
  identity: ['zeref', 'name', 'who', 'cory', 'emeth', 'creature', 'learn'],
  general: [],
});
// Preferred real rows for the fallback floor, in order. Only rows the
// shelf actually holds are used; a missing title simply does not fill.
const BANK_FALLBACK_TITLES = Object.freeze({
  greeting: ['Greeting and thanks', 'Short good answer', 'Questions'],
  correction: ['Greeting and thanks', 'Short good answer', 'Questions'],
  feeling: ['Kind: Is it okay to feel scared sometimes?', 'Kind: What helps when you feel nervous?', 'Kind: What helps when you feel lonely?', 'Short good answer'],
  why: ['Short good answer', 'Questions'],
  confusion: ['Short good answer', 'Questions', 'Greeting and thanks'],
  repair: ['Short good answer', 'Questions'],
  frustration: ['Short good answer', 'Questions', 'Greeting and thanks'],
  growth: ['How Zeref learns', 'Questions', 'Short good answer'],
  recall: ['Short good answer', 'Questions'],
  question_back: ['Questions', 'Short good answer', 'Greeting and thanks'],
  senses: ['Short good answer', 'Questions'],
  identity: ['Lore: Who is Zeref?', 'Zeref', "Zeref's name", 'How Zeref learns'],
  general: [],
});
const TEACHER_FALLBACK_TOPICS = Object.freeze({
  greeting: ['helping kindly today', 'asking questions back', 'saying meaning back', 'meaning of answer'],
  correction: ['saying meaning back', 'meaning of answer', 'helping kindly today'],
  feeling: ['helping kindly today', 'asking questions back', 'meaning of home'],
  why: ['meaning of answer', 'saying meaning back', 'asking questions back'],
  confusion: ['saying meaning back', 'asking questions back', 'meaning of answer'],
  repair: ['saying meaning back', 'meaning of answer', 'asking questions back'],
  frustration: ['helping kindly today', 'asking questions back'],
  growth: ['saying meaning back', 'asking questions back', 'meaning of answer'],
  recall: ['saying meaning back', 'asking questions back'],
  question_back: ['asking questions back', 'helping kindly today'],
  senses: ['what she senses', 'saying meaning back'],
  identity: ['who Zeref is', 'what she is', 'Cory and Emeth'],
  general: [],
});
export function expandedTerms(query) {
  const intent = queryIntent(query);
  const direct = lightTerms(query);
  const expansion = INTENT_EXPANSION[intent].filter((t) => !direct.includes(t));
  return { intent, direct, expansion };
}

function excerpt(value, cap = LIGHT_CONTEXT_BUDGET.maxPassageChars) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  return text.length <= cap ? text : text.slice(0, cap).replace(/\s+\S*$/, '').trim();
}

// Streamed, byte-capped, timed fetch. A shard larger than its cap is
// refused whole and labelled, never partially parsed into fake context.
export async function fetchBoundedText(url, { maxBytes, timeoutMs = LIGHT_CONTEXT_BUDGET.fetchTimeoutMs, fetchImpl = null } = {}) {
  const doFetch = fetchImpl || ((u, o) => fetch(u, o));
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    const response = await doFetch(url, { cache: 'no-cache', signal: ctrl ? ctrl.signal : undefined });
    if (!response || !response.ok) throw new Error('HTTP ' + (response ? response.status : 'no response'));
    if (response.body && typeof response.body.getReader === 'function') {
      const reader = response.body.getReader();
      const chunks = [];
      let total = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > maxBytes) {
          try { await reader.cancel(); } catch { /* already closed */ }
          throw new Error('shard exceeds ' + maxBytes + ' byte cap');
        }
        chunks.push(value);
      }
      const merged = new Uint8Array(total);
      let at = 0;
      for (const chunk of chunks) { merged.set(chunk, at); at += chunk.byteLength; }
      return { text: new TextDecoder().decode(merged), bytes: total };
    }
    const text = await response.text();
    const bytes = new TextEncoder().encode(text).byteLength;
    if (bytes > maxBytes) throw new Error('shard exceeds ' + maxBytes + ' byte cap');
    return { text, bytes };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function decodePack(pack) {
  if (!pack || pack.schema !== 'zeref-light-context-pack/v1' || !Array.isArray(pack.entries)
      || !Array.isArray(pack.sources) || !Array.isArray(pack.licenses) || !Array.isArray(pack.domains)
      || pack.entries.length !== pack.count) {
    throw new Error('light context pack shape or count is invalid');
  }
  const entries = [];
  for (const row of pack.entries) {
    if (!Array.isArray(row) || row.length < 6) continue;
    const [id, title, text, s, l, d] = row;
    if (typeof id !== 'string' || typeof title !== 'string' || typeof text !== 'string') continue;
    if (typeof pack.sources[s] !== 'string' || typeof pack.licenses[l] !== 'string' || !pack.licenses[l].trim()) continue;
    entries.push({ id, title, text, source: pack.sources[s], license: pack.licenses[l], domain: pack.domains[d] || 'general' });
  }
  if (!entries.length) throw new Error('light context pack has no provenance-complete entries');
  return {
    entries,
    count: entries.length,
    declaredCount: pack.count,
    sourceSha256: typeof pack.source_sha256 === 'string' ? pack.source_sha256 : null,
    sourceBytes: Number.isInteger(pack.source_bytes) ? pack.source_bytes : null,
  };
}

export function decodeBank(bank) {
  if (!bank || !Array.isArray(bank.entries) || bank.entries.length !== bank.count) {
    throw new Error('knowledge bank shape or count is invalid');
  }
  const entries = bank.entries.filter((e) => e && typeof e.id === 'string' && typeof e.title === 'string'
    && typeof e.text === 'string' && typeof e.source === 'string'
    && typeof e.license === 'string' && e.license.trim())
    .map((e) => ({ id: e.id, title: e.title, text: e.text.slice(0, 280), source: e.source, license: e.license, domain: e.domain || 'general' }));
  if (!entries.length) throw new Error('knowledge bank has no provenance-complete entries');
  return { entries, count: entries.length, declaredCount: bank.count, sourceSha256: null, sourceBytes: null };
}

export function decodeFeed(feed) {
  if (!feed || feed.schema !== 'navisworld-zeref-reading-index/v1'
      || !String(feed.label || '').includes('READ, NOT TRAINED')
      || !Array.isArray(feed.docs) || !Array.isArray(feed.chunks) || !feed.docs.length) {
    throw new Error('approved feed index schema or policy is invalid');
  }
  const docs = feed.docs.filter((d) => d && typeof d.title === 'string' && typeof d.source_url === 'string'
    && typeof d.license === 'string' && typeof d.sha256 === 'string' && /^[0-9a-f]{64}$/.test(d.sha256));
  if (!docs.length) throw new Error('approved feed has no provenance-complete documents');
  return { docs, chunks: feed.chunks.filter((c) => c && Number.isInteger(c.doc) && typeof c.text === 'string' && docs[c.doc]) };
}

// Landed teacher shelf rows. Only rows whose own provenance carries the
// TEACHER_NOT_BEAST_VOICE label are admitted, so teacher help can never be
// relabelled as her voice by this path.
export function decodeTeacherShelf(jsonl) {
  const rows = [];
  for (const line of String(jsonl || '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    let row;
    try { row = JSON.parse(line); } catch { continue; }
    const prov = row && row.provenance;
    if (!prov || prov.label !== 'TEACHER_NOT_BEAST_VOICE') continue;
    if (typeof row.user !== 'string' || typeof row.assistant !== 'string') continue;
    rows.push({
      topic: typeof row.topic === 'string' ? row.topic : 'landed lesson',
      user: row.user.slice(0, 300),
      assistant: row.assistant.slice(0, 400),
      teacherModel: typeof prov.teacher_model === 'string' ? prov.teacher_model : 'teacher unavailable',
      reviewPassed: prov.teacher_review_passed === true,
      label: 'TEACHER_NOT_BEAST_VOICE',
    });
  }
  if (!rows.length) throw new Error('teacher shelf has no TEACHER_NOT_BEAST_VOICE rows');
  return rows;
}

function scoredTop(items, query, k, haystackOf, titleOf, fallbackNames) {
  const { intent, direct, expansion } = expandedTerms(query);
  const kept = [];
  const titled=isDefinitionQuery(query)&&items.some(item=>direct.some(term=>termHits(titleOf(item),term)));
  for (const item of items) {
    const hay = haystackOf(item);
    const title = titleOf(item);
    let score = 0;
    let directHits = 0;
    let expansionHits = 0;
    for (const term of direct) {
      const hits = termHits(hay, term);
      if (hits) { directHits += 1; score += 2 * (1 + Math.log(hits)); }
      if (termHits(title, term)) score += 1.5;
    }
    for (const term of expansion) {
      const hits = termHits(hay, term);
      if (hits) { expansionHits += 1; score += 0.6 * (1 + Math.log(hits)); }
      if (termHits(title, term)) score += 1;
    }
    // Preferred real rows for this shape of turn rank first, so a greeting
    // keeps the greeting entry itself, not only rows that mention her name.
    const preferredAt = (fallbackNames[intent] || []).indexOf(title);
    if (preferredAt !== -1) score += 7 - preferredAt * 1.5;
    if (score <= 0 || titled&&!direct.some(term=>termHits(title,term))) continue;
    kept.push({
      item, score,
      relevance: directHits ? 'direct term match'
        : (expansionHits ? intent + ' expansion match' : intent + ' fallback (no direct term match)'),
      fallback: !directHits && !expansionHits,
    });
  }
  kept.sort((a, b) => b.score - a.score);
  const top = kept.slice(0, k);
  // Fallback floor: a greeting, confusion, or identity turn must not keep
  // 0 while the shelf holds real rows for that shape of turn. Fill only
  // from the preferred real rows, labelled fallback, score 0.
  if (intent !== 'general' && top.length < k) {
    const have = new Set(top.map((h) => h.item));
    for (const name of fallbackNames[intent] || []) {
      if (top.length >= k) break;
      const item = items.find((it) => titleOf(it) === name && !have.has(it));
      if (item) {
        top.push({ item, score: 0, relevance: intent + ' fallback (no direct term match)', fallback: true });
        have.add(item);
      }
    }
  }
  return top;
}

export function retrieveLightBank(entries, query, k = LIGHT_CONTEXT_BUDGET.maxBankPassages) {
  if (!Array.isArray(entries) || !entries.length) return [];
  if (!lightTerms(query).length && queryIntent(query) === 'general') return [];
  return scoredTop(entries, query, k, (e) => e.title + ' ' + e.text, (e) => e.title, BANK_FALLBACK_TITLES)
    .map(({ item, score, relevance, fallback }) => ({
      id: item.id, title: item.title, excerpt: excerpt(item.text),
      source: item.source, license: item.license, domain: item.domain,
      score: Number(score.toFixed(3)), relevance, fallback, kind: 'OPEN_LICENSE_KNOWLEDGE',
    }));
}

export function retrieveLightFeed(feed, query, k = LIGHT_CONTEXT_BUDGET.maxFeedPassages) {
  const terms = lightTerms(query);
  if (!terms.length || !feed || !feed.chunks.length) return [];
  const candidates=isDefinitionQuery(query)?feed.chunks.filter(c=>terms.some(t=>termHits(feed.docs[c.doc].title,t))):feed.chunks;
  return topByScore(candidates, terms, k, (c) => c.text)
    .map(({ item, score }) => {
      const doc = feed.docs[item.doc];
      return {
        id: doc.id, title: doc.title, excerpt: excerpt(item.text),
        source: doc.source_url, license: doc.license, sha256: doc.sha256,
        label: 'READ, NOT TRAINED', kind: 'APPROVED_FEED', score: Number(score.toFixed(3)),
      };
    });
}

export function retrieveTeacherShelf(rows, query, k = LIGHT_CONTEXT_BUDGET.maxTeacherRows) {
  if (!Array.isArray(rows) || !rows.length) return [];
  const intent = queryIntent(query);
  if (!lightTerms(query).length && intent === 'general') return [];
  const eligible = rows.filter((r) => {
    const hay = (r.topic + ' ' + r.user + ' ' + r.assistant).toLocaleLowerCase();
    if (intent !== 'identity' && /\b(who zeref is|what she is|i am zeref|i['’]m zeref|my name is zeref)\b/.test(hay)) return false;
    if (intent !== 'feeling' && /\b(little scared|i am scared)\b/.test(hay)) return false;
    return true;
  });
  return scoredTop(eligible, query, k, (r) => r.topic + ' ' + r.user + ' ' + r.assistant, (r) => r.topic, TEACHER_FALLBACK_TOPICS)
    .map(({ item, score, relevance, fallback }) => ({
      ...item, score: Number(score.toFixed(3)), relevance, fallback,
    }));
}

function topByScore(items, terms, k, haystackOf) {
  const kept = [];
  for (const item of items) {
    const score = overlapScore(haystackOf(item), terms);
    if (score <= 0) continue;
    kept.push({ item, score });
    kept.sort((a, b) => b.score - a.score);
    if (kept.length > k) kept.length = k;
  }
  return kept;
}

const shardCache = new Map();
async function cachedShard(key, loader) {
  const hit = shardCache.get(key);
  if (hit && Date.now() - hit.at < LIGHT_CONTEXT_BUDGET.cacheMs) return hit.value;
  const value = await loader();
  shardCache.set(key, { at: Date.now(), value });
  return value;
}
export function invalidateLightContext() { shardCache.clear(); }

// Assemble the bounded pack for one pinned turn. Every shard settles on its
// own: a failed shard is named in errors and the rest still serves. Memory
// retrieval is injected by the caller (git-memory bounded cursor) so this
// module stays testable without IndexedDB.
export async function buildLightContextPack(query, { fetchImpl = null, memoryText = '', memoryReceipt = null } = {}) {
  const errors = [];
  const sources = [];
  const counters = {
    packBytes: 0, bankEntries: 0, bankKept: 0, bankVia: null,
    feedBytes: 0, feedChunks: 0, feedKept: 0,
    teacherShelfBytes: 0, teacherRows: 0, teacherKept: 0,
    memoryScanned: memoryReceipt && Number.isInteger(memoryReceipt.scanned) ? memoryReceipt.scanned : 0,
    memoryKept: memoryReceipt && Number.isInteger(memoryReceipt.kept) ? memoryReceipt.kept : 0,
    teacherMemoryKept: memoryReceipt && Number.isInteger(memoryReceipt.teacherKept) ? memoryReceipt.teacherKept : 0,
    contextChars: 0, intent: queryIntent(query),
    bankFallbackKept: 0, teacherFallbackKept: 0, bankTruncated: 0, teacherTruncated: 0, memoryTruncated: 0,
  };
  // Candidate sections, not yet kept. The allocator below decides what
  // actually reaches her prompt inside the char budget, teacher first,
  // and every kept counter and source line is counted after allocation.
  // The old head-slice kept bank and feed whole and cut teacher and
  // memory off the tail while the receipt still counted them.
  const units = [{
    kind: 'skill',
    text: 'Conversation skill: answer the actual request directly. Teacher material is TEACHER_NOT_BEAST_VOICE: learn from it, decipher it, answer in your own words, never present teacher words as your own.',
  }];

  const [bankResult, feedResult, teacherResult] = await Promise.allSettled([
    cachedShard('bank', async () => {
      try {
        const got = await fetchBoundedText(PACK_URL, { maxBytes: LIGHT_CONTEXT_BUDGET.packMaxBytes, fetchImpl });
        return { bank: decodePack(JSON.parse(got.text)), bytes: got.bytes, via: 'compact pack' };
      } catch (packErr) {
        const got = await fetchBoundedText(BANK_URL, { maxBytes: LIGHT_CONTEXT_BUDGET.bankFallbackMaxBytes, fetchImpl });
        return { bank: decodeBank(JSON.parse(got.text)), bytes: got.bytes, via: 'live bank fallback (pack unavailable: ' + (packErr && packErr.message ? packErr.message : 'fetch failed') + ')' };
      }
    }),
    cachedShard('feed', async () => {
      const got = await fetchBoundedText(FEED_URL, { maxBytes: LIGHT_CONTEXT_BUDGET.feedMaxBytes, fetchImpl });
      return { feed: decodeFeed(JSON.parse(got.text)), bytes: got.bytes };
    }),
    cachedShard('teacher', async () => {
      const got = await fetchBoundedText(TEACHER_SHELF_URL, { maxBytes: LIGHT_CONTEXT_BUDGET.teacherShelfMaxBytes, fetchImpl });
      return { rows: decodeTeacherShelf(got.text), bytes: got.bytes };
    }),
  ]);

  let bankMeta = null;
  if (bankResult.status === 'fulfilled') {
    const { bank, bytes, via } = bankResult.value;
    counters.packBytes = bytes;
    counters.bankEntries = bank.count;
    counters.bankVia = via;
    bankMeta = { count: bank.count, bytes, via };
    for (const h of retrieveLightBank(bank.entries, query)) {
      units.push({
        kind: 'bank', fallback: !!h.fallback,
        text: '[OPEN-LICENSE KNOWLEDGE | relevance: ' + h.relevance + ' | ' + h.title + ' | ' + h.id + ' | ' + h.source + ' | ' + h.license + '] ' + h.excerpt,
        source: 'open-license \u00b7 ' + h.title + ' \u00b7 relevance: ' + h.relevance + ' \u00b7 ' + h.id + ' \u00b7 ' + h.source + ' \u00b7 ' + h.license,
      });
    }
  } else {
    errors.push('knowledge bank unavailable (' + (bankResult.reason && bankResult.reason.message ? bankResult.reason.message : 'fetch failed') + ')');
  }

  if (feedResult.status === 'fulfilled') {
    const { feed, bytes } = feedResult.value;
    counters.feedBytes = bytes;
    counters.feedChunks = feed.chunks.length;
    for (const h of retrieveLightFeed(feed, query)) {
      units.push({
        kind: 'feed',
        text: '[APPROVED READING FEED | READ, NOT TRAINED | ' + h.title + ' | ' + h.source + ' | ' + h.license + ' | sha256 ' + h.sha256 + '] ' + h.excerpt,
        source: 'READ, NOT TRAINED \u00b7 ' + h.title + ' \u00b7 ' + h.source + ' \u00b7 ' + h.license + ' \u00b7 sha256 ' + h.sha256.slice(0, 12),
      });
    }
  } else {
    errors.push('approved feed unavailable (' + (feedResult.reason && feedResult.reason.message ? feedResult.reason.message : 'fetch failed') + ')');
  }

  let teacherMeta = null;
  if (teacherResult.status === 'fulfilled') {
    const { rows, bytes } = teacherResult.value;
    counters.teacherShelfBytes = bytes;
    counters.teacherRows = rows.length;
    teacherMeta = { count: rows.length, bytes };
    for (const h of retrieveTeacherShelf(rows, query)) {
      units.push({
        kind: 'teacher', fallback: !!h.fallback,
        text: '[TEACHER_NOT_BEAST_VOICE | landed teacher lesson | relevance: ' + h.relevance + ' | topic: ' + h.topic + ' | teacher: ' + h.teacherModel + ' | review ' + (h.reviewPassed ? 'PASS' : 'state unavailable') + '] Teacher was asked: "' + excerpt(h.user, 160) + '" Teacher answered: "' + excerpt(h.assistant, 280) + '"',
        source: 'TEACHER_NOT_BEAST_VOICE \u00b7 landed teacher lesson \u00b7 ' + h.topic + ' \u00b7 relevance: ' + h.relevance + ' \u00b7 teacher ' + h.teacherModel,
      });
    }
  } else {
    errors.push('teacher shelf unavailable (' + (teacherResult.reason && teacherResult.reason.message ? teacherResult.reason.message : 'fetch failed') + ')');
  }

  if (memoryText) for (const line of String(memoryText).split('\n')) {
    const text = line.trim();
    if (!text || /^Retrieved persistent memory records/.test(text)) continue;
    units.push({ kind: 'memory', text, teacherMemory: text.includes('TEACHER_NOT_BEAST_VOICE') });
  }

  const allocation = allocateSections(units, LIGHT_CONTEXT_BUDGET.maxContextChars);
  const keptOf = (kind) => allocation.kept.filter((unit) => unit.kind === kind);
  counters.bankKept = keptOf('bank').length;
  counters.bankFallbackKept = keptOf('bank').filter((unit) => unit.fallback).length;
  counters.feedKept = keptOf('feed').length;
  counters.teacherKept = keptOf('teacher').length;
  counters.teacherFallbackKept = keptOf('teacher').filter((unit) => unit.fallback).length;
  counters.bankTruncated = keptOf('bank').filter((unit) => unit.truncated).length;
  counters.teacherTruncated = keptOf('teacher').filter((unit) => unit.truncated).length;
  counters.memoryTruncated = keptOf('memory').filter((unit) => unit.truncated).length;
  counters.memoryKept = keptOf('memory').length;
  counters.teacherMemoryKept = keptOf('memory').filter((unit) => unit.teacherMemory).length;
  for (const unit of allocation.kept) if (unit.source) sources.push(unit.source);
  if (bankMeta) {
    sources.push('light context pack: ' + bankMeta.count.toLocaleString('en-US') + ' bank entries via ' + bankMeta.via + ', ' + bankMeta.bytes.toLocaleString('en-US') + ' bytes fetched, ' + counters.bankKept + ' kept');
  }
  if (teacherMeta) {
    sources.push('teacher shelf: ' + teacherMeta.count.toLocaleString('en-US') + ' TEACHER_NOT_BEAST_VOICE rows, ' + teacherMeta.bytes.toLocaleString('en-US') + ' bytes fetched, ' + counters.teacherKept + ' kept');
  }
  if (keptOf('memory').length) {
    sources.push('persistent memory: ' + counters.memoryScanned.toLocaleString('en-US') + ' ledger events scanned bounded, ' + counters.memoryKept + ' kept, ' + counters.teacherMemoryKept + ' teacher records (TEACHER_NOT_BEAST_VOICE)');
  }
  counters.contextChars = allocation.chars;
  counters.sectionsKept = allocation.kept.map((unit) => unit.kind);
  counters.sectionsDropped = allocation.dropped.map((unit) => unit.kind);
  return { text: allocation.text, sources, errors, counters };
}
