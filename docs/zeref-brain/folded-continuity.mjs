// Folded continuity for Talk: bounded resident window, extractive folded
// digest, exact accounting. Resident plus folded equals total, dropped 0.
// The archive keeps every message; only the prompt resident set is bounded.
// Digest selection is salient first, not head first: a secret word or an
// identity fact stated early in a long thread must survive folding even
// when thousands of filler turns follow it. Selection is deterministic,
// extractive, and labelled. Nothing here invents a summary.
'use strict';

const SALIENT = [
  [/\b(secret|password|code word|remember this|do not forget|never forget)\b/i, 100],
  [/\b(my name is|i am zeref|i'm zeref|you are zeref|cory is|my person|identity)\b/i, 90],
  [/\b(remember|preference|prefer|favorite|favourite|i like|i love|i hate|allergic|birthday)\b/i, 60],
  [/\b(promise|agreed|decision|decided|rule|always|never)\b/i, 35],
];

function cleanMessages(messages) {
  return (Array.isArray(messages) ? messages : [])
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant')
      && typeof m.content === 'string')
    .map((m) => ({ role: m.role, content: m.content }));
}

function queryTerms(query) {
  return [...new Set(String(query || '').toLowerCase().match(/[a-z0-9]{3,}/g) || [])]
    .filter((t) => !['what', 'when', 'where', 'which', 'that', 'this', 'with', 'from', 'your', 'yours', 'about', 'there', 'their', 'word', 'words', 'tell', 'said', 'say', 'please'].includes(t))
    .slice(0, 16);
}

export function foldedSnippetScore(message, query = '', index = 0, total = 1) {
  const text = String((message && message.content) || '');
  let score = 0;
  for (const [pattern, weight] of SALIENT) if (pattern.test(text)) score += weight;
  const lower = text.toLowerCase();
  for (const term of queryTerms(query)) if (lower.includes(term)) score += 25;
  if (message && message.role === 'user') score += 5;
  // Mild recency tiebreak only. It can never outrank a salient fact.
  score += total > 1 ? (index / (total - 1)) * 4 : 0;
  return score;
}

function snippet(message, cap = 150) {
  const text = String(message.content || '').replace(/\s+/g, ' ').trim();
  if (text.length <= cap) return message.role + ': ' + text;
  // Head plus tail inside the same cap. Planted facts often sit at
  // the tail of a long declaration; head-only truncation cut them
  // before allocation even ran.
  const marker = ' [...] ';
  const room = Math.max(20, cap - marker.length);
  const headChars = Math.floor(room * 0.6);
  const tailChars = room - headChars;
  const head = text.slice(0, headChars).replace(/\s+\S*$/, '').trim()
    || text.slice(0, headChars).trim();
  const tailRaw = text.slice(-tailChars).trim();
  const tail = tailRaw.replace(/^\S+\s+/, '').trim() || tailRaw;
  return message.role + ': ' + head + marker + tail;
}

// A bounded local candidate reservoir, not a positional encoding or a
// second archive. Its source coordinates are the actual transcript page
// and message index. Ranking is recomputed for the current query.
export const FOLD_INDEX_MAX = 32;
export const FOLD_INDEX_CHARS = 6144;

function sourceOrder(a, b) {
  if (Number.isSafeInteger(a.pageSequence) && Number.isSafeInteger(b.pageSequence)) {
    return a.pageSequence - b.pageSequence || a.messageIndex - b.messageIndex;
  }
  return (a.order || 0) - (b.order || 0);
}

function rankCandidates(candidates, query = '') {
  const terms = queryTerms(query);
  const hits = (c) => terms.filter(term => c.text.toLowerCase().includes(term)).length;
  const rank = (Array.isArray(candidates) ? candidates : [])
    .filter(c => c && typeof c.text === 'string' && c.text.trim())
    .sort((a, b) => hits(b) - hits(a)
      || (b.baseScore ?? b.score ?? 0) - (a.baseScore ?? a.score ?? 0)
      || Number(Number.isSafeInteger(b.pageSequence)) - Number(Number.isSafeInteger(a.pageSequence))
      || sourceOrder(a, b));
  const seen = new Set();
  // Deduplicate AFTER ranking so an earlier low-value duplicate cannot
  // suppress the higher-quality extract.
  return rank.filter(c => {
    const key = c.text.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function keepRanked(candidates, digestChars, limit, query) {
  const cap = Math.max(0, Math.floor(digestChars) || 0);
  const kept = [];
  let used = 0;
  for (const candidate of rankCandidates(candidates, query)) {
    const extra = candidate.text.length + (kept.length ? 3 : 0);
    if (used + extra > cap) continue;
    kept.push(candidate);
    used += extra;
    if (kept.length >= limit) break;
  }
  return { candidates: kept, text: kept.map(c => c.text).join(' | '), chars: used };
}

// Final prompt digest stays at eight snippets. The existing accelerator
// keeps at most 32 small extracts so current-query ranking has options.
export function mergeFoldedCandidates(candidates, digestChars = 520, query = '') {
  return keepRanked(candidates, digestChars, 8, query);
}

export function retainFoldedIndexCandidates(candidates, query = '') {
  return keepRanked(candidates, FOLD_INDEX_CHARS, FOLD_INDEX_MAX, query).candidates;
}

export function candidateFromFoldedPage(candidate, lastFoldedSequence) {
  // Legacy v1 extract placement used sequence*2. Preserve it until its
  // verified page is backfilled; never treat a resident page as folded.
  const sequence = Number.isSafeInteger(candidate?.pageSequence)
    ? candidate.pageSequence : Math.floor((candidate?.order || 0) / 2);
  return sequence > 0 && sequence <= lastFoldedSequence;
}

export function foldedCandidatesFromMessages(messages, { query = '', orderOffset = 0, pageSequence = null } = {}) {
  const list = Array.isArray(messages) ? messages : [];
  return list.flatMap((message, index) => {
    if (!message || !['user', 'assistant'].includes(message.role)
        || typeof message.content !== 'string' || !message.content.trim()) return [];
    const baseScore = foldedSnippetScore(message, '', index, list.length);
    const score = foldedSnippetScore(message, query, index, list.length);
    if (score < 20) return [];
    return [{
      text: snippet(message), score, baseScore, order: orderOffset + index,
      ...(Number.isSafeInteger(pageSequence) && pageSequence > 0
        ? { pageSequence, messageIndex:index } : {}),
    }];
  });
}

export function foldConversation(messages, {
  residentMessages = 6,
  digestChars = 520,
  query = '',
  totalMessages = null,
  foldedMessagesBefore = 0,
  priorCandidates = [],
} = {}) {
  const list = cleanMessages(messages);
  const residentCap = Math.max(0, Math.floor(residentMessages) || 0);
  let resident = residentCap ? list.slice(-residentCap) : [];
  while (resident.length && resident[0].role !== 'user') resident = resident.slice(1);
  const foldedHere = list.slice(0, list.length - resident.length);
  const foldedCount = Math.max(0, Math.floor(foldedMessagesBefore) || 0) + foldedHere.length;
  const total = Number.isInteger(totalMessages) ? totalMessages : foldedCount + resident.length;
  const cap = Math.max(0, Math.floor(digestChars) || 0);
  const fullHeader = 'Folded continuity digest (older conversation, extractive, query matches then salient facts, '
    + foldedCount + ' messages folded, ' + resident.length + ' resident, '
    + total + ' total, dropped 0; full archive stays on this device): ';
  const shortHeader = 'Folded continuity digest (extractive): ';
  const header = foldedCount > 0
    ? (fullHeader.length <= cap ? fullHeader : shortHeader.length <= cap ? shortHeader : '')
    : '';
  // The bound includes the real header, rather than a guessed overhead.
  // If even the label cannot fit, omit the digest and record why.
  const merged = mergeFoldedCandidates([
    ...(Array.isArray(priorCandidates) ? priorCandidates : []),
    ...foldedCandidatesFromMessages(foldedHere, { query }),
  ], header ? cap - header.length : 0, query);
  const fallback = 'no salient fact extracted from the folded messages';
  const digestText = header
    ? (header + (merged.text || (header.length + fallback.length <= cap ? fallback : ''))).trimEnd()
    : '';
  return {
    resident,
    digestText,
    candidates: merged.candidates,
    receipt: {
      schema: 'zeref-folded-continuity/v1',
      totalMessages: total,
      residentMessages: resident.length,
      foldedMessages: foldedCount,
      droppedMessages: 0,
      accountingOk: resident.length + foldedCount === total,
      digestChars: digestText.length,
      digestBoundChars: cap,
      digestOmittedByBudget: foldedCount > 0 && !header,
      salientSnippetsKept: merged.candidates.length,
    },
  };
}
