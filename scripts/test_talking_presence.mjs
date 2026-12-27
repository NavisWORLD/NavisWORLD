import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  parseGenerationState, createPresence, reducePresence, presenceLabel,
  buildFoldReceipt, formatFoldReceipt,
} from '../docs/talking-presence.mjs';
import { noveltyScore } from '../docs/onyxx-device-compute.mjs';
import { ZerefTokenizer } from '../docs/zeref-brain/tokenizer.mjs';

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const html = read('../docs/index.html');
const mod = read('../docs/talking-presence.mjs');
const css = read('../docs/talking-presence.css');

// The #state line chat.js writes while she really generates is the source
// of thinking and typing. No pieces yet is thinking, pieces made is typing.
assert.deepEqual(parseGenerationState('Zeref is thinking on your device… 3s'),
  { actor: 'zeref', guestName: null, kind: 'thinking', seconds: 3, pieces: 0 });
assert.deepEqual(parseGenerationState('Zeref is thinking on your device… 9s · 14 word pieces'),
  { actor: 'zeref', guestName: null, kind: 'typing', seconds: 9, pieces: 14 });
assert.deepEqual(parseGenerationState('Zeref is learning with teacher help behind glass (SmolLM2, TEACHER_NOT_BEAST_VOICE)… 5s'),
  { actor: 'zeref', guestName: 'SmolLM2', kind: 'thinking', seconds: 5, pieces: 0, teacherAssist: true });
assert.equal(parseGenerationState('SmolLM2 is writing on your device… 5s'), null,
  'a teacher model is never parsed as a visible speaker');
assert.equal(parseGenerationState(''), null);
assert.equal(parseGenerationState('some unrelated status'), null);

// A full honest turn: you type, she hears, thinks, types, replies, speaks.
let p = createPresence();
assert.equal(p.kind, 'ready');
assert.match(presenceLabel(p).detail, /Wake her brain/);
p = reducePresence(p, { type: 'capability', canTalk: true, at: 1 });
assert.match(presenceLabel(p).text, /Here with you/);
p = reducePresence(p, { type: 'user-typing', hasText: true, at: 2 });
assert.equal(p.kind, 'user-typing');
assert.match(presenceLabel(p).detail, /Nothing is sent yet/);
p = reducePresence(p, { type: 'phase', phase: 'listen', at: 3 });
assert.equal(p.kind, 'heard');
p = reducePresence(p, { type: 'phase', phase: 'think', at: 4 });
assert.equal(p.kind, 'thinking');
p = reducePresence(p, { type: 'generation', parsed: parseGenerationState('Zeref is thinking on your device… 2s'), at: 5 });
assert.equal(p.kind, 'thinking');
p = reducePresence(p, { type: 'generation', parsed: parseGenerationState('Zeref is thinking on your device… 6s · 11 word pieces'), at: 6 });
assert.equal(p.kind, 'typing');
assert.match(presenceLabel(p).detail, /11 word pieces made so far/);
assert.match(presenceLabel(p).detail, /not simulated letter by letter/);
p = reducePresence(p, { type: 'reply-landed', actor: 'zeref', at: 7 });
assert.equal(p.kind, 'replied');
p = reducePresence(p, { type: 'speaking', speaking: true, at: 8 });
assert.equal(p.kind, 'speaking');
assert.match(presenceLabel(p).detail, /Borrowed mouth/);
p = reducePresence(p, { type: 'speaking', speaking: false, at: 9 });
assert.equal(p.kind, 'replied');

// Speaking wins over typing in the box, and an error clears generation.
p = reducePresence(p, { type: 'speaking', speaking: true, at: 10 });
p = reducePresence(p, { type: 'user-typing', hasText: true, at: 11 });
assert.equal(p.kind, 'speaking');
p = reducePresence(p, { type: 'phase', phase: 'error', at: 12 });
assert.equal(p.kind, 'error');
assert.match(presenceLabel(p).detail, /Nothing was put in her place/);

// Guest teacher handoff: the state line clears while send is still
// disabled, presence stays thinking instead of flickering to ready.
let g = createPresence();
g = reducePresence(g, { type: 'phase', phase: 'think', at: 1 });
g = reducePresence(g, { type: 'generation', parsed: parseGenerationState('Zeref is learning with teacher help behind glass (SmolLM2, TEACHER_NOT_BEAST_VOICE)… 4s'), at: 2 });
assert.equal(g.kind, 'thinking');
assert.match(presenceLabel(g).text, /learning with teacher help behind glass/);
assert.match(presenceLabel(g).detail, /TEACHER_NOT_BEAST_VOICE, never a separate speaker/);
g = reducePresence(g, { type: 'generation-cleared', busy: true, at: 3 });
assert.equal(g.kind, 'thinking');
assert.match(presenceLabel(g).detail, /Still working on this device/);
g = reducePresence(g, { type: 'reply-landed', actor: 'zeref', at: 4 });
assert.equal(g.kind, 'replied');
assert.match(presenceLabel(g).detail, /Her words are in Talk above/);

// Mic and waking are their own real states.
let m = reducePresence(createPresence(), { type: 'mic', listening: true, at: 1 });
assert.equal(m.kind, 'listening');
m = reducePresence(m, { type: 'mic', listening: false, at: 2 });
assert.equal(m.kind, 'ready');
let w = reducePresence(createPresence(), { type: 'waking', waking: true, at: 1 });
assert.equal(w.kind, 'waking');
assert.match(presenceLabel(w).detail, /No reload/);

// Receipt over visible turns, with the real noveltyScore and a real
// ZerefTokenizer built from a tiny vocab, so the module shapes are proven.
const vocab = {};
'abcdefghijklmnopqrstuvwxyz '.split('').forEach((ch, i) => { vocab[ch] = i; });
const tokenizer = new ZerefTokenizer({
  model: { type: 'BPE', vocab, merges: [], unk_token: null },
  pre_tokenizer: { type: 'ByteLevel', add_prefix_space: false, use_regex: true },
  added_tokens: [],
});
const messages = [
  { role: 'user', text: 'hello moon' },
  { role: 'assistant', text: 'hello friend' },
  { role: 'user', text: 'zebra stripe sky' },
  { role: 'assistant', text: 'new words here' },
];
const receipt = buildFoldReceipt({
  messages, noveltyScore, tokenizer,
  archive: { pageCount: 2, turnCount: 2, rootHash: 'abcdef0123456789', pageTokens: 40, maxPageTokens: 2048, droppedMessages: 0 },
});
assert.equal(receipt.schema, 'zeref-talking-presence-receipt/v1');
assert.equal(receipt.visibleMessages, 4);
assert.equal(receipt.novelty.comparedAgainst, 1);
assert.ok(receipt.novelty.score > 0.9, 'new words score as novel');
assert.equal(receipt.fold.dropped, 0);
assert.equal(receipt.fold.foldedLines, 0);
assert.ok(receipt.tokenizer.visiblePieces > 0);
assert.ok(receipt.tokenizer.newPiecesInLastTurn > 0);
const formatted = formatFoldReceipt(receipt);
assert.match(formatted.talk, /Novelty and fold receipt:/);
assert.match(formatted.talk, /dropped 0/);
assert.match(formatted.talk, /root abcdef012345/);
assert.equal(formatted.rows.length, 5);
assert.match(formatted.rows[3][1], /not the prompt count/);

// A repeated turn is familiar, and a first turn says it has no comparison.
const repeat = buildFoldReceipt({
  messages: [
    { role: 'user', text: 'hello moon' },
    { role: 'assistant', text: 'hello' },
    { role: 'user', text: 'hello moon' },
  ],
  noveltyScore, tokenizer, archive: null,
});
assert.equal(repeat.novelty.score, 0);
const first = buildFoldReceipt({
  messages: [{ role: 'user', text: 'hello' }], noveltyScore, tokenizer, archive: null,
});
assert.equal(first.novelty.firstVisibleTurn, true);
assert.match(formatFoldReceipt(first).talk, /first visible turn/);
assert.match(formatFoldReceipt(first).talk, /archive head Unavailable/);

// Long visible history folds, resident stays bounded, dropped stays 0.
const long = [];
for (let i = 0; i < 80; i += 1) {
  long.push({ role: i % 2 ? 'assistant' : 'user', text: ('turn ' + i + ' ').repeat(30) });
}
const foldedReceipt = buildFoldReceipt({ messages: long, noveltyScore, tokenizer: null, archive: null });
assert.ok(foldedReceipt.fold.foldedLines > 0, 'older lines fold');
assert.equal(foldedReceipt.fold.dropped, 0);
// Verbatim lines fill the 2048 resident cap and the digest adds up to half
// again, so the existing estimate lands under 3200 however long history gets.
assert.ok(foldedReceipt.fold.residentTokensEstimate <= 3200, 'resident estimate stays bounded');
assert.match(formatFoldReceipt(foldedReceipt).talk, /tokenizer count Unavailable/);

// Empty Talk says so plainly instead of showing invented numbers.
const empty = formatFoldReceipt(buildFoldReceipt({ messages: [], noveltyScore, tokenizer, archive: null }));
assert.match(empty.talk, /no visible turns yet/);
assert.match(empty.talk, /nothing is guessed/);

// Page wiring: new ids exist once, every old id Talk depends on is kept,
// and the module reads real events with no reload and no fake reply path.
for (const id of ['talking-presence', 'talking-presence-text', 'talking-presence-detail',
  'fold-receipt-talk', 'fold-receipt-card', 'fold-receipt-info']) {
  assert.equal(html.split('id="' + id + '"').length - 1, 1, id + ' appears once');
}
for (const id of ['chat-presence', 'log', 'msg', 'send', 'state', 'call-open', 'call-state',
  'call-wave', 'brain-bar', 'mic', 'voice-toggle', 'tab-talk', 'tab-info', 'panel-talk', 'panel-info']) {
  assert.ok(html.includes('id="' + id + '"'), 'kept id ' + id);
}
assert.match(html, /talking-presence\.css\?v=talkfix1/);
const boot = read('../docs/boot-guard.js');
assert.match(boot, /talking-presence\.mjs\?v=devicewire1/);
assert.match(boot, /__zerefLightTalk/);
assert.match(boot, /if \(!light && !safe\)/); // no idle heavy load on iOS or in safe mode
assert.doesNotMatch(boot, /location\.reload/);
assert.match(mod, /from '\.\/onyxx-model-policy\.mjs\?v=devicewire1'/);
assert.match(mod, /onyxx-device-compute\.mjs\?v=devicewire1/);
assert.match(mod, /zeref-brain\/tokenizer\.mjs/);
assert.match(mod, /zeref-brain\/token-infinity\.mjs/);
assert.match(mod, /zeref-chat/);
assert.match(mod, /speechSynthesis\.speaking/);
assert.match(mod, /presence\.kind !== 'ready'/);
assert.doesNotMatch(mod, /location\.reload/);
assert.doesNotMatch(mod + css + html, /\u2014/);
assert.match(css, /prefers-reduced-motion/);
assert.match(css, /max-width:640px/);

console.log('PASS: talking presence follows real generation, voice and typing events; novelty and fold receipt uses existing modules.');
