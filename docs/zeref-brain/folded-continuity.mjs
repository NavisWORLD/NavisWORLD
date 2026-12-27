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
      && typeof m.content === 'string' && m.content.trim())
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

// Merge candidate snippets into a bounded digest. Candidates are
// { text, score, order }. Highest score survives; output is score order
// so a later prompt-budget truncation keeps the strongest facts first.
export function mergeFoldedCandidates(candidates, digestChars = 520) {
  const cap = Math.max(0, Math.floor(digestChars) || 0);
  const seen = new Set();
  const ranked = (Array.isArray(candidates) ? candidates : [])
    .filter((c) => c && typeof c.text === 'string' && c.text.trim())
    .filter((c) => {
      const key = c.text.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => (b.score || 0) - (a.score || 0) || (a.order || 0) - (b.order || 0));
  const kept = [];
  let used = 0;
  for (const candidate of ranked) {
    const extra = candidate.text.length + (kept.length ? 3 : 0);
    if (used + extra > cap) continue;
    kept.push(candidate);
    used += extra;
    if (kept.length >= 8) break;
  }
  return { candidates: kept, text: kept.map((c) => c.text).join(' | '), chars: used };
}

export function foldedCandidatesFromMessages(messages, { query = '', orderOffset = 0 } = {}) {
  const list = cleanMessages(messages);
  return list.map((message, index) => ({
    text: snippet(message),
    score: foldedSnippetScore(message, query, index, list.length),
    order: orderOffset + index,
  })).filter((candidate) => candidate.score >= 20);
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
  // digestChars bounds the whole digest line, header included, so the
  // prompt allocator sees a hard resident bound with no hidden overhead.
  const snippetBudget = Math.max(0, (Math.floor(digestChars) || 0) - 200);
  const merged = mergeFoldedCandidates([
    ...(Array.isArray(priorCandidates) ? priorCandidates : []),
    ...foldedCandidatesFromMessages(foldedHere, { query }),
  ], snippetBudget);
  const digestText = foldedCount > 0
    ? 'Folded continuity digest (older conversation, extractive, salient facts first, '
      + foldedCount + ' messages folded, ' + resident.length + ' resident, '
      + total + ' total, dropped 0; full archive stays on this device): '
      + (merged.text || 'no salient fact extracted from the folded messages')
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
      digestBoundChars: Math.max(0, Math.floor(digestChars) || 0),
      salientSnippetsKept: merged.candidates.length,
    },
  };
}
