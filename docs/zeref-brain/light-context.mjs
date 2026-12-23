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

export const LIGHT_CONTEXT_BUDGET = Object.freeze({
  packMaxBytes: 262144,        // compact pack fetch cap (actual pack about 99 KB)
  bankFallbackMaxBytes: 786432, // live bank fallback cap (actual about 417 KB)
  feedMaxBytes: 131072,         // approved feed index cap (actual about 12 KB)
  teacherShelfMaxBytes: 262144, // landed dialogue cap (actual about 81 KB)
  fetchTimeoutMs: 6000,
  maxContextChars: 2000,        // core.mjs slices contextText at 2400; stay under it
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

export function lightTerms(value) {
  return [...new Set((String(value || '').toLocaleLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || [])
    .filter((t) => !STOP.has(t)))].slice(0, 24);
}

// Term overlap score without building word arrays or frequency maps for the
// whole corpus: one lowercased haystack per candidate, counted in place.
export function overlapScore(haystack, terms) {
  if (!terms.length) return 0;
  const text = String(haystack || '').toLocaleLowerCase();
  let score = 0;
  for (const term of terms) {
    let at = text.indexOf(term);
    let hits = 0;
    while (at !== -1 && hits < 3) { hits += 1; at = text.indexOf(term, at + term.length); }
    if (hits) score += 1 + Math.log(hits);
  }
  return score;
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

export function retrieveLightBank(entries, query, k = LIGHT_CONTEXT_BUDGET.maxBankPassages) {
  const terms = lightTerms(query);
  if (!terms.length || !Array.isArray(entries)) return [];
  return topByScore(entries, terms, k, (e) => e.title + ' ' + e.text)
    .map(({ item, score }) => ({
      id: item.id, title: item.title, excerpt: excerpt(item.text),
      source: item.source, license: item.license, domain: item.domain,
      score: Number(score.toFixed(3)), kind: 'OPEN_LICENSE_KNOWLEDGE',
    }));
}

export function retrieveLightFeed(feed, query, k = LIGHT_CONTEXT_BUDGET.maxFeedPassages) {
  const terms = lightTerms(query);
  if (!terms.length || !feed || !feed.chunks.length) return [];
  return topByScore(feed.chunks, terms, k, (c) => c.text)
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
  const terms = lightTerms(query);
  if (!terms.length || !Array.isArray(rows)) return [];
  return topByScore(rows, terms, k, (r) => r.topic + ' ' + r.user + ' ' + r.assistant)
    .map(({ item, score }) => ({ ...item, score: Number(score.toFixed(3)) }));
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
    contextChars: 0,
  };
  const lines = [
    'Conversation skill: answer the user\'s actual request directly, use the recent conversation for continuity, and distinguish sourced facts from uncertainty. Teacher material below is labelled TEACHER_NOT_BEAST_VOICE: learn from it, decipher it, and answer in your own words. Never present teacher words as your own.',
  ];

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

  if (bankResult.status === 'fulfilled') {
    const { bank, bytes, via } = bankResult.value;
    counters.packBytes = bytes;
    counters.bankEntries = bank.count;
    counters.bankVia = via;
    const hits = retrieveLightBank(bank.entries, query);
    counters.bankKept = hits.length;
    for (const h of hits) {
      lines.push('[OPEN-LICENSE KNOWLEDGE | ' + h.title + ' | ' + h.id + ' | ' + h.source + ' | ' + h.license + '] ' + h.excerpt);
      sources.push('open-license · ' + h.title + ' · ' + h.id + ' · ' + h.source + ' · ' + h.license);
    }
    sources.push('light context pack: ' + bank.count.toLocaleString('en-US') + ' bank entries via ' + via + ', ' + bytes.toLocaleString('en-US') + ' bytes fetched, ' + hits.length + ' kept');
  } else {
    errors.push('knowledge bank unavailable (' + (bankResult.reason && bankResult.reason.message ? bankResult.reason.message : 'fetch failed') + ')');
  }

  if (feedResult.status === 'fulfilled') {
    const { feed, bytes } = feedResult.value;
    counters.feedBytes = bytes;
    counters.feedChunks = feed.chunks.length;
    const hits = retrieveLightFeed(feed, query);
    counters.feedKept = hits.length;
    for (const h of hits) {
      lines.push('[APPROVED READING FEED | READ, NOT TRAINED | ' + h.title + ' | ' + h.source + ' | ' + h.license + ' | sha256 ' + h.sha256 + '] ' + h.excerpt);
      sources.push('READ, NOT TRAINED · ' + h.title + ' · ' + h.source + ' · ' + h.license + ' · sha256 ' + h.sha256.slice(0, 12));
    }
  } else {
    errors.push('approved feed unavailable (' + (feedResult.reason && feedResult.reason.message ? feedResult.reason.message : 'fetch failed') + ')');
  }

  if (teacherResult.status === 'fulfilled') {
    const { rows, bytes } = teacherResult.value;
    counters.teacherShelfBytes = bytes;
    counters.teacherRows = rows.length;
    const hits = retrieveTeacherShelf(rows, query);
    counters.teacherKept = hits.length;
    for (const h of hits) {
      lines.push('[TEACHER_NOT_BEAST_VOICE | landed teacher lesson | topic: ' + h.topic + ' | teacher: ' + h.teacherModel + ' | review ' + (h.reviewPassed ? 'PASS' : 'state unavailable') + '] Teacher was asked: "' + excerpt(h.user, 160) + '" Teacher answered: "' + excerpt(h.assistant, 280) + '"');
      sources.push('TEACHER_NOT_BEAST_VOICE · landed teacher lesson · ' + h.topic + ' · teacher ' + h.teacherModel);
    }
    sources.push('teacher shelf: ' + rows.length.toLocaleString('en-US') + ' TEACHER_NOT_BEAST_VOICE rows, ' + bytes.toLocaleString('en-US') + ' bytes fetched, ' + hits.length + ' kept');
  } else {
    errors.push('teacher shelf unavailable (' + (teacherResult.reason && teacherResult.reason.message ? teacherResult.reason.message : 'fetch failed') + ')');
  }

  if (memoryText) {
    lines.push(memoryText);
    sources.push('persistent memory: ' + counters.memoryScanned.toLocaleString('en-US') + ' ledger events scanned bounded, ' + counters.memoryKept + ' kept, ' + counters.teacherMemoryKept + ' teacher records (TEACHER_NOT_BEAST_VOICE)');
  }

  const text = lines.join('\n').slice(0, LIGHT_CONTEXT_BUDGET.maxContextChars);
  counters.contextChars = text.length;
  return { text, sources, errors, counters };
}
