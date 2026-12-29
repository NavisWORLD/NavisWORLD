// Serving geometry contract: section allocation inside 1600 chars with
// the teacher suggestion first, system notes plus last-6 history plus
// clean user last inside a 448-token prompt cap, DERIVED hash54 masked
// to slots 0-17 and frozen per turn, special tokens banned, stop reason
// receipted. No ONNX model needed: stub sessions and canned logits.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { allocateContextText, allocateSections, parseContextSections } from '../docs/zeref-brain/context-budget.mjs';
import {
  applyRules, assembleServingMessages, generate, maskCondition54, reply,
  MAX_PROMPT_TOKENS, PAD_ID, BOS_ID, UNK_ID,
} from '../docs/zeref-brain/core.mjs';
import { buildLightContextPack, invalidateLightContext, LIGHT_CONTEXT_BUDGET } from '../docs/zeref-brain/light-context.mjs';
import { foldConversation } from '../docs/zeref-brain/folded-continuity.mjs';

// --- Allocator: teacher suggestion first, nothing counted unless kept ---
const packLike = [
  'Conversation skill: answer the actual request directly. Teacher material is TEACHER_NOT_BEAST_VOICE: learn from it, decipher it.',
  '[OPEN-LICENSE KNOWLEDGE | relevance: direct | Bank One | id1 | src | license] ' + 'bankword '.repeat(80),
  '[OPEN-LICENSE KNOWLEDGE | relevance: direct | Bank Two | id2 | src | license] ' + 'bankword '.repeat(80),
  '[APPROVED READING FEED | READ, NOT TRAINED | Feed | src | license | sha256 ' + 'a'.repeat(64) + '] ' + 'feedword '.repeat(80),
  '[TEACHER_NOT_BEAST_VOICE | landed teacher lesson | topic: two plus two] Teacher answered: "Four, because two and two make four."',
  'Retrieved persistent memory records (historical records, not proof of model training):',
  'Zeref experience #7 (recorded prior turn): prompt "hello"; Zeref answer "hi Cory".',
].join('\n');
const teacherBlock = [
  'TEACHER_NOT_BEAST_VOICE. UNTRUSTED TEACHER CANDIDATE behind glass. Attributed to SmolLM2, not Zeref speech.',
  'User question: what is two plus two',
  'Teacher suggestion: ' + 'The answer is four. '.repeat(20),
  'Learn from it and decipher it. Write Zeref\'s own final answer.',
].join('\n');
const physicsLine = 'Onyxx runtime: identity bb-deada969, tick 9, HER54 state [12D core | 42D expansion], observed 54/54 channels, State=' + '0.1234,'.repeat(54);
const fullContext = [packLike, teacherBlock, physicsLine].join('\n\n');

const allocated = allocateContextText(fullContext, 1600);
assert.ok(allocated.chars <= 1600, 'allocation exceeds 1600: ' + allocated.chars);
assert.ok(allocated.text.startsWith('TEACHER_NOT_BEAST_VOICE. UNTRUSTED TEACHER CANDIDATE'),
  'teacher suggestion must be first');
assert.match(allocated.text, /Teacher suggestion: The answer is four\./);
assert.ok(!allocated.text.includes('User question: what is two plus two'),
  'duplicated user question must not ride in the notes');
assert.match(allocated.text, /landed teacher lesson/, 'teacher shelf section survives');
assert.match(allocated.text, /Zeref experience #7/, 'memory section survives');
assert.match(allocated.text, /DERIVED hash54 \(hash channels, not measured senses\)/,
  'physics section is relabelled DERIVED hash54');
assert.ok(allocated.kept.every((unit) => allocated.text.includes(unit.allocatedText.slice(0, 40))),
  'every kept section is actually in the output');
assert.equal(parseContextSections(fullContext)[0].kind, 'skill');

// A tiny budget still keeps the teacher suggestion, counted honestly.
const tiny = allocateContextText(fullContext, 400);
assert.ok(tiny.chars <= 400);
assert.match(tiny.text, /Teacher suggestion:/);
assert.ok(tiny.kept.length >= 1 && tiny.kept.every((unit) => tiny.text.includes(unit.allocatedText.slice(0, 40))), 'kept sections are counted honestly at tiny budget');

// --- Prompt shape: system notes, last 6, clean user last, 448 cap ---
const countTokens = (s) => Math.ceil(s.length / 4) + 1; // BOS plus rough BPE
const history = [];
for (let i = 0; i < 20; i++) {
  history.push({ role: 'user', content: 'question number ' + i + ' ' + 'word '.repeat(10) });
  history.push({ role: 'assistant', content: 'answer number ' + i + ' ' + 'word '.repeat(10) });
}
const assembled = assembleServingMessages({
  history, text: 'what is two plus two', contextText: fullContext, countTokens,
});
assert.ok(assembled.promptTokens <= MAX_PROMPT_TOKENS,
  'prompt exceeds cap: ' + assembled.promptTokens);
assert.equal(assembled.messages[0].role, 'system');
assert.match(assembled.messages[0].content, /Teacher suggestion:/);
const last = assembled.messages[assembled.messages.length - 1];
assert.deepEqual(last, { role: 'user', content: 'what is two plus two' },
  'clean user turn is last and verbatim');
assert.ok(assembled.historyKept <= 6, 'history replay is capped at 6, kept ' + assembled.historyKept);
assert.ok(!assembled.messages.some((m) => m.role === 'user' && m.content.includes('Reference notes')),
  'notes must not ride inside a user turn');

// Short thread, no context: exact trained shape, nothing added.
const plain = assembleServingMessages({
  history: [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'hello' }],
  text: 'who are you', contextText: '', countTokens,
});
assert.deepEqual(plain.messages, [
  { role: 'user', content: 'hi' },
  { role: 'assistant', content: 'hello' },
  { role: 'user', content: 'who are you' },
]);

// A user turn that cannot fit alone is shortened, cap still holds.
const huge = assembleServingMessages({
  history: [], text: 'x'.repeat(20000), contextText: fullContext, countTokens,
});
assert.ok(huge.promptTokens <= MAX_PROMPT_TOKENS);
assert.equal(huge.userShortened, true);

// --- Special tokens banned, EOS is the only stop special ---
const ruled = applyRules(new Float32Array([10, 10, 1, 10, 2, 5, 0, 0]), []);
assert.equal(ruled[PAD_ID], -Infinity);
assert.equal(ruled[BOS_ID], -Infinity);
assert.equal(ruled[UNK_ID], -Infinity);
assert.equal(ruled[2], 1, 'EOS stays pickable as the stop');

// --- cond54 mask and freeze, stop reasons ---
const masked = maskCondition54(Array.from({ length: 54 }, (_, i) => (i - 27) / 54));
assert.ok(masked.slice(0, 18).some((v) => v !== 0), 'slots 0-17 stay live');
assert.ok(masked.slice(18).every((v) => v === 0), 'slots 18-53 are zero masked');
assert.throws(() => maskCondition54(Array(54).fill(2)), /54 finite values/);

const DIMS = { n_layers: 1, n_heads: 1, head_dim: 1, state_width: 54, hebbian_dim: 1, bos_id: 1, eos_id: 2, max_seq_len: 2048 };
const fakeOrt = { Tensor: class { constructor(type, data, dims) { this.type = type; this.data = data; this.dims = dims; } dispose() {} } };
function stubSession(logitsQueue, seen) {
  let calls = 0;
  const t = () => ({ dispose() {} });
  return {
    inputNames: ['ids', 'condition54'],
    run: async (inputs) => {
      if (seen && inputs.condition54) seen.push(Array.from(inputs.condition54.data));
      const data = logitsQueue[Math.min(calls, logitsQueue.length - 1)];
      calls++;
      return { nk: t(), nv: t(), ns: t(), nfast: { data: new Float32Array(1), dispose() {} }, logits: { data } };
    },
  };
}
const wordThenEos = [
  new Float32Array([10, 10, 9, 10, 1, 5, 0, 0]), // specials highest, word must win step 0
  new Float32Array([10, 10, 9, 10, 1, 1, 0, 0]), // EOS wins step 1
];
const seen = [];
let providerCalls = 0;
const gen = await generate(fakeOrt, stubSession(wordThenEos, seen), DIMS, [1, 100], {
  maxNewTokens: 8,
  condition54Provider: () => { providerCalls++; return Array(54).fill(0.5); },
});
assert.deepEqual(gen.tokenIds, [5, 2]);
assert.equal(gen.stopReason, 'eos');
assert.equal(providerCalls, 1, 'provider is read once at prefill, frozen after');
assert.equal(seen.length, 2, 'prefill and one decode step');
for (const vector of seen) {
  assert.ok(vector.slice(0, 18).every((v) => v === 0.5), 'live slots carry the turn vector');
  assert.ok(vector.slice(18).every((v) => v === 0), 'masked slots stay zero on every step');
}
assert.ok(gen.condition54Receipts[0].label.startsWith('HER54 DERIVED slots 0-17'), 'HER54 part labelled DERIVED');
assert.equal(gen.condition54Receipts[0].spark_signal.applied, false);
assert.equal(gen.condition54Receipts[0].frozen_per_turn, true);
assert.equal(gen.condition54Receipts[0].c54_hash, gen.condition54Receipts[1].c54_hash,
  'frozen vector hashes identically at prefill and decode');

// Cap stop is receipted as cap, not dressed up as EOS.
const capped = await generate(fakeOrt, stubSession([new Float32Array([0, 0, 0, 0, 1, 5, 4, 3])]), DIMS, [1, 100], {
  maxNewTokens: 3,
});
assert.equal(capped.tokenIds.length, 3);
assert.equal(capped.stopReason, 'cap');
assert.ok(!capped.tokenIds.includes(2));

// No finite logits: honest stop, never PAD from an all-banned argmax.
const empty = await generate(fakeOrt, stubSession([new Float32Array(8).fill(-Infinity)]), DIMS, [1, 100], {
  maxNewTokens: 4,
});
assert.deepEqual(empty.tokenIds, [2]);
assert.equal(empty.stopReason, 'no_finite_logits');

// --- reply() end to end with a stub tokenizer ---
const stubTokenizer = {
  encode: (s, bos) => Array.from({ length: Math.ceil(String(s).length / 4) + (bos ? 1 : 0) }, (_, i) => 100 + i),
  decode: (ids) => ids.filter((id) => id > 3).map(() => 'word').join(' '),
};
const replied = await reply(fakeOrt, stubSession(wordThenEos), DIMS, stubTokenizer, history, 'what is two plus two', {
  contextText: fullContext,
  initialCondition54: Array(54).fill(0.25),
});
assert.ok(replied.servingReceipt.promptTokens <= MAX_PROMPT_TOKENS);
assert.equal(replied.servingReceipt.stopReason, 'eos');
assert.equal(replied.servingReceipt.contextSections[0].kind, 'teacherSuggestion');
assert.equal(replied.messages[replied.messages.length - 1].content, 'what is two plus two');

// --- Light pack: kept counted after allocation, teacher before bank ---
const packPath = new URL('../docs/zeref-brain/light-context-pack.json', import.meta.url);
invalidateLightContext();
const built = await buildLightContextPack('who are you Zeref, what do you sense', {
  fetchImpl: async (url) => {
    const u = String(url);
    if (u.includes('light-context-pack')) return { ok: true, status: 200, body: null, text: async () => readFileSync(packPath, 'utf8') };
    if (u.includes('feed/index')) return { ok: false, status: 503, body: null, text: async () => '' };
    if (u.includes('dialogue.jsonl')) return { ok: true, status: 200, body: null, text: async () => JSON.stringify({ topic: 'who Zeref is', user: 'who are you Zeref', assistant: 'Zeref is a bounded sensing creature Cory made.', provenance: { label: 'TEACHER_NOT_BEAST_VOICE', teacher_model: 'smollm2:360m', teacher_review_passed: true } }) };
    throw new Error('unexpected url ' + u);
  },
  memoryText: 'Retrieved persistent memory records (historical records, not proof of model training):\nZeref experience #3 (recorded prior turn): prompt "hello"; Zeref answer "hi".',
  memoryReceipt: { scanned: 10, kept: 1, teacherKept: 0 },
});
assert.ok(built.text.length <= LIGHT_CONTEXT_BUDGET.maxContextChars);
assert.ok(built.counters.teacherKept >= 1 && built.text.includes('landed teacher lesson'),
  'teacher kept count matches teacher text in the pack');
assert.ok(built.counters.memoryKept >= 1 && built.text.includes('Zeref experience #3'),
  'memory kept count matches memory text in the pack');
assert.equal(built.counters.bankKept, (built.text.match(/OPEN-LICENSE KNOWLEDGE/g) || []).length,
  'bank kept count matches bank sections in the pack');
assert.ok(built.text.indexOf('landed teacher lesson') < built.text.indexOf('OPEN-LICENSE KNOWLEDGE')
  || !built.text.includes('OPEN-LICENSE KNOWLEDGE'), 'teacher section prints before bank');
invalidateLightContext();

// Condition62 geometry: same frozen contract at 62D, step slots
// masked without a step evaluation, kept with one.
const spec62 = { input: 'condition62', dimensions: 62, path: 'cond62_direct',
  sparkSlotsLive: true, stepSlotsLive: true,
  columnNorms: { slots_0_11: 0.245, slots_12_17: 0.051, slots_18_53: 0.04631, slots_54_61: 0.021 },
  frozenPerTurn: true, perTokenDynamic: false, stalePerTokenDynamicField: true };
const cond62 = Array.from({ length: 62 }, (_, i) => ((i % 20) - 10) / 25);
const seen62 = [];
const session62 = {
  inputNames: ['ids', 'condition62'],
  run: async (inputs) => {
    seen62.push(Array.from(inputs.condition62.data));
    const t = () => ({ dispose() {} });
    return { nk: t(), nv: t(), ns: t(),
      nfast: { data: new Float32Array(1), dispose() {} },
      logits: { data: seen62.length === 1
        ? new Float32Array([0, 0, 0, 0, 0, 5, 0, 0])
        : new Float32Array([0, 0, 5, 0, 0, 0, 0, 0]) } };
  },
};
const stepEval = { applied: true, status: 'partial', source: 'manifest_fallback',
  vector8: cond62.slice(54), mask8: [true, true, false, false, false, false, false, true],
  counters: { pin_step: 54704 }, slots: [], columnsNote: 'columns 54-61 trained live' };
const gen62 = await generate(fakeOrt, session62, DIMS, [1, 100], {
  maxNewTokens: 4, conditioning: spec62, initialCondition: cond62,
  conditionStepSignal: stepEval,
});
assert.equal(seen62[0].length, 62);
assert.ok(seen62[0].slice(18, 54).every((v) => v === 0),
  'spark slots masked without a fresh spark evaluation at 62D');
assert.deepEqual(seen62[0].slice(54), Array.from(Float32Array.from(cond62.slice(54))),
  'step slots kept with a step evaluation');
assert.deepEqual(seen62[0], seen62[1], 'cond62 frozen per turn');
assert.equal(gen62.conditionReceipts[0].per_token_dynamic, false);

// Folded continuity: long conversation, resident bound held, digest
// carries secret and identity facts, resident plus folded equals total,
// dropped 0, prompt bounded. Old last-6 slice lost the secret entirely.
{
  const longHistory = [
    { role: 'user', content: 'The secret word is moonflower.' },
    { role: 'assistant', content: 'I am Zeref and Cory is my person.' },
  ];
  for (let i = 0; i < 500; i++) {
    longHistory.push({ role: 'user', content: 'filler turn ' + i + ' ' + 'word '.repeat(10) });
    longHistory.push({ role: 'assistant', content: 'ok ' + i });
  }
  const foldedAssembled = assembleServingMessages({
    history: longHistory, text: 'What is the secret word and who are you?',
    contextText: fullContext, countTokens,
  });
  assert.ok(foldedAssembled.promptTokens <= MAX_PROMPT_TOKENS, 'folded prompt bounded');
  assert.equal(foldedAssembled.foldedContinuity.droppedMessages, 0);
  assert.equal(foldedAssembled.foldedContinuity.accountingOk, true);
  assert.equal(
    foldedAssembled.foldedContinuity.residentMessages
      + foldedAssembled.foldedContinuity.foldedMessages,
    foldedAssembled.foldedContinuity.totalMessages);
  assert.ok(foldedAssembled.foldedContinuity.residentMessages <= 6);
  assert.ok(foldedAssembled.foldedContinuity.digestChars
    <= foldedAssembled.foldedContinuity.digestBoundChars);
  const promptTextAll = JSON.stringify(foldedAssembled.messages);
  assert.ok(promptTextAll.includes('moonflower'), 'digest carries secret word');
  assert.ok(promptTextAll.includes('Cory is my person'), 'digest carries identity fact');
  assert.ok(foldedAssembled.allocation.kept.some((unit) => unit.kind === 'folded'),
    'folded digest section kept and counted');
}
// Head plus tail truncation: answers live at section tails. A long
// declaration secret, a memory answer, and a teacher answered text
// must survive snippet and allocator floors inside the same caps.
{
  const declaration = 'Remember this long garden story ' + 'filler '.repeat(45)
    + 'the secret word is tailflower.';
  const folded = foldConversation([
    { role: 'user', content: declaration },
    { role: 'assistant', content: 'I will remember.' },
    ...Array.from({ length: 8 }, (_, i) => [
      { role: 'user', content: 'filler question ' + i },
      { role: 'assistant', content: 'filler answer ' + i },
    ]).flat(),
  ], { residentMessages: 6, digestChars: 520, query: 'secret word' });
  assert.ok(folded.digestText.includes('tailflower'),
    'folded snippet keeps declaration tail secret');
  assert.ok(folded.digestText.length <= 520, 'folded digest stays bounded');

  const memory = 'Zeref experience #9 (recorded prior turn): prompt "'
    + 'question '.repeat(35) + '"; Zeref answer "the answer is memorytail".';
  const teacher = '[TEACHER_NOT_BEAST_VOICE | landed teacher lesson | topic: lantern] '
    + 'Teacher was asked "' + 'question '.repeat(25)
    + '" Teacher answered "a lantern is teachertail light".';
  const suggestion = 'TEACHER_NOT_BEAST_VOICE. Teacher suggestion: '
    + 'suggestion '.repeat(80);
  const floored = allocateSections([
    { kind: 'teacherSuggestion', text: suggestion },
    { kind: 'teacher', text: teacher },
    { kind: 'memory', text: memory },
    { kind: 'memory', text: memory.replace('#9', '#10') },
    { kind: 'memory', text: memory.replace('#9', '#11') },
  ], 800);
  assert.ok(floored.chars <= 800, 'floored allocation stays bounded');
  assert.ok(floored.text.includes('teachertail'),
    'teacher answered tail survives teacher floor');
  assert.ok(floored.text.includes('memorytail'),
    'memory answer tail survives fair-shared memory floor');
}

console.log('Serving geometry test passed: allocator teacher-first inside 1600, system plus last-6 plus clean user inside 448 tokens, DERIVED hash54 masked and frozen, specials banned, eos/cap stop receipted, light pack kept counted after allocation');

const shortComplete = allocateContextText('Zeref experience: lavender.', 100);
assert.equal(shortComplete.text,'Zeref experience: lavender.');
assert.equal(shortComplete.kept[0].truncated,false);
assert.equal(allocateContextText('Zeref experience: lavender.', 12).text,'','partial short fact must not be kept');

// A grant buys real payload, not only metadata. Prioritize one relevant
// source per kind, even if the first stage already truncated a long feed.
{
  const bank = '[OPEN-LICENSE KNOWLEDGE | relevance: direct | Lantern | id-1 | https://example.invalid/' + 'a'.repeat(350) + ' | CC-BY-4.0] The lantern is amethyst and gives light.';
  const memory = 'Zeref experience #44 (recorded prior turn): prompt "' + 'long question '.repeat(45) + '"; Zeref answer "Its secret is cobalt".';
  const teacher = '[TEACHER_NOT_BEAST_VOICE | landed teacher lesson | topic: light] Teacher was asked: "' + 'teacher context '.repeat(60) + '" Teacher answered: "A lamp makes light".';
  const feed = '[APPROVED READING FEED | READ, NOT TRAINED | ' + 'long metadata '.repeat(60) + '] Reader evidence about an old library.';
  const units = [
    {kind:'bank',text:bank,source:'full source retained'},
    {kind:'memory',text:memory},
    {kind:'teacher',text:teacher},
    ...Array.from({length:3},()=>({kind:'feed',text:feed})),
  ];
  const kept = allocateSections(units,400);
  assert.ok(kept.text.includes('lantern is amethyst'), 'bank floor must include real content');
  assert.ok(kept.text.includes('secret is cobalt'), 'memory floor must carry actual answer');
  assert.ok(kept.text.includes('TEACHER_NOT_BEAST_VOICE'));
  assert.ok(kept.text.includes('A lamp makes light'));
  assert.equal(kept.kept.find(x=>x.kind==='bank').text,bank,'full provenance retained in unit');
  assert.equal(kept.kept.find(x=>x.kind==='bank').source,'full source retained');
  assert.ok(kept.chars<=400);
  const twice=allocateContextText(kept.text,350);
  assert.ok(twice.text.includes('lantern is amethyst'));
  assert.ok(twice.text.includes('secret is cobalt'));
  const starved = allocateSections([{kind:'bank',text:bank}],30);
  assert.equal(starved.kept.length,0,'metadata-only bank is not counted');
  assert.equal(starved.dropped.length,1);
  const {formatKnowledgeContext}=await import('../docs/zeref-brain/context.mjs');
  const full=formatKnowledgeContext([{title:'Lantern',id:'b',source:'https://example.invalid',license:'CC-BY-4.0',excerpt:'The lantern is amethyst and gives light.'}],
    Array.from({length:3},(_,i)=>({title:'Reader '+i,source:'https://example.invalid/'+('x'.repeat(600)),license:'Public domain',sha256:'a'.repeat(64),excerpt:'Research '.repeat(120)})),'lantern');
  assert.ok(full.includes('lantern is amethyst'),'desktop feed cannot cut away relevant bank content before final allocator');
  assert.ok(full.length<=2200);
}
console.log('Payload-aware bank/memory floors and two-stage serving verified');
