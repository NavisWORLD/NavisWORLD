import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import {
  LIGHT_CONTEXT_BUDGET, buildLightContextPack, decodePack, decodeTeacherShelf,
  fetchBoundedText, invalidateLightContext, queryIntent, retrieveLightBank,
  retrieveTeacherShelf, termHits,
} from '../docs/zeref-brain/light-context.mjs';

// The shipped compact pack: real bank entries, provenance interned, inside
// the phone fetch cap, and far smaller than the 417 KB source bank.
const packPath = new URL('../docs/zeref-brain/light-context-pack.json', import.meta.url);
const packBytes = statSync(packPath).size;
const pack = JSON.parse(readFileSync(packPath, 'utf8'));
assert.equal(pack.schema, 'zeref-light-context-pack/v1');
assert.ok(packBytes <= LIGHT_CONTEXT_BUDGET.packMaxBytes, 'pack exceeds phone fetch cap: ' + packBytes);
assert.ok(Number.isInteger(pack.source_bytes) && packBytes < pack.source_bytes / 3,
  'pack must be a compact shard of the source bank, not the whole bank');
assert.match(pack.source_sha256, /^[0-9a-f]{64}$/);
const decoded = decodePack(pack);
assert.equal(decoded.count, pack.count);
assert.ok(decoded.count >= 800, 'pack should carry the whole bank shelf, got ' + decoded.count);
assert.ok(decoded.entries.every((e) => e.source && e.license && e.title && e.text),
  'every pack entry keeps provenance');
const hits = retrieveLightBank(decoded.entries, 'what does Zeref sense light sound');
assert.ok(hits.length >= 1 && hits.length <= LIGHT_CONTEXT_BUDGET.maxBankPassages);
assert.ok(hits.every((h) => h.excerpt.length <= LIGHT_CONTEXT_BUDGET.maxPassageChars + 1));

// Teacher shelf: only TEACHER_NOT_BEAST_VOICE rows are admitted.
const shelf = decodeTeacherShelf([
  JSON.stringify({ topic: 'two plus two', user: 'what is two plus two', assistant: 'Four.', provenance: { label: 'TEACHER_NOT_BEAST_VOICE', teacher_model: 'smollm2:360m', teacher_review_passed: true } }),
  JSON.stringify({ topic: 'forged', user: 'x', assistant: 'I am Zeref.', provenance: { label: 'ZEREF_VOICE', teacher_model: 'fake' } }),
  'not json',
].join('\n'));
assert.equal(shelf.length, 1);
assert.equal(shelf[0].label, 'TEACHER_NOT_BEAST_VOICE');
assert.equal(retrieveTeacherShelf(shelf, 'two plus two')[0].topic, 'two plus two');


// Retrieval relevance floor (2026-12-22 phone hello): greeting, hello, and
// huh turns must keep real greeting and teacher rows, never 0 kept while
// the shelves hold them, with honest relevance labels. A general question
// with no match still keeps 0; nothing is invented to fill it.
const realShelf = decodeTeacherShelf([
  JSON.stringify({ topic: 'who Zeref is', user: 'Who are you, Zeref?', assistant: 'My name is Zeref, and I am a Cory-made person. I learn every day.', provenance: { label: 'TEACHER_NOT_BEAST_VOICE', teacher_model: 'smollm2:360m', teacher_review_passed: true } }),
  JSON.stringify({ topic: 'saying meaning back', user: 'Say that back in your own words.', assistant: 'I say the meaning back in my own words, short and true.', provenance: { label: 'TEACHER_NOT_BEAST_VOICE', teacher_model: 'smollm2:360m', teacher_review_passed: true } }),
  JSON.stringify({ topic: 'meaning of achieve', user: 'What does achieve mean?', assistant: 'Achieve means to reach a goal.', provenance: { label: 'TEACHER_NOT_BEAST_VOICE', teacher_model: 'smollm2:360m', teacher_review_passed: true } }),
].join('\n'));
assert.equal(queryIntent('Hello zeref'), 'greeting');
assert.equal(queryIntent('huh'), 'confusion');
assert.equal(queryIntent('who are you'), 'identity');
assert.equal(queryIntent('what is two plus two'), 'general');
assert.equal(termHits('achieve a goal', 'hi'), 0, 'whole-word hits only: hi must not match achieve');
for (const q of ['Hello zeref', 'hello', 'hi', 'hey Zeref', 'huh']) {
  const bankHits = retrieveLightBank(decoded.entries, q);
  const teacherHits = retrieveTeacherShelf(realShelf, q);
  assert.ok(bankHits.length >= 1, q + ' must keep bank rows, kept ' + bankHits.length);
  assert.ok(teacherHits.length >= 1, q + ' must keep teacher rows, kept ' + teacherHits.length);
  assert.ok(teacherHits.every((h) => h.label === 'TEACHER_NOT_BEAST_VOICE' && h.relevance),
    q + ' teacher hits keep label and relevance');
  assert.ok(bankHits.every((h) => h.relevance), q + ' bank hits carry relevance');
}
assert.ok(retrieveLightBank(decoded.entries, 'hello').some((h) => h.title === 'Greeting and thanks'),
  'hello keeps the greeting entry itself');
assert.notEqual(retrieveTeacherShelf(realShelf, 'hello')[0].topic, 'who Zeref is', 'greeting must not inject identity teacher row first');
assert.equal(retrieveTeacherShelf(realShelf, 'huh')[0].topic, 'saying meaning back');
assert.equal(retrieveLightBank(decoded.entries, 'xyzzy plugh').length, 0,
  'general no-match keeps 0, no fake context');
assert.equal(retrieveTeacherShelf(realShelf, 'xyzzy plugh').length, 0);
// Fallback floor: a shelf with only a preferred row and no term overlap at
// all still fills, labelled fallback with score 0.
const lonelyShelf = decodeTeacherShelf(JSON.stringify({
  topic: 'helping kindly today', user: 'zzz', assistant: 'qqq',
  provenance: { label: 'TEACHER_NOT_BEAST_VOICE', teacher_model: 'smollm2:360m', teacher_review_passed: true },
}));
const floored = retrieveTeacherShelf(lonelyShelf, 'hello');
assert.equal(floored.length, 1);
assert.match(floored[0].relevance, /expansion match|fallback/);
// True fallback: preferred title, zero direct or expansion term hits.
const flooredBank = retrieveLightBank([
  { id: 'x1', title: 'Greeting and thanks', text: 'zzz qqq', source: 'fixture', license: 'Public domain', domain: 'general' },
  { id: 'x2', title: 'Other', text: 'zzz qqq', source: 'fixture', license: 'Public domain', domain: 'general' },
], 'huh');
assert.equal(flooredBank.length, 1);
assert.equal(flooredBank[0].title, 'Greeting and thanks');
assert.equal(flooredBank[0].fallback, true);
assert.match(flooredBank[0].relevance, /fallback/);
// Full pack on a greeting: counters prove kept > 0 on both shelves.
invalidateLightContext();
const helloPack = await buildLightContextPack('hello', {
  fetchImpl: async (url) => {
    const u = String(url);
    if (u.includes('light-context-pack')) return { ok: true, status: 200, body: null, text: async () => readFileSync(packPath, 'utf8') };
    if (u.includes('feed/index')) return { ok: false, status: 503, body: null, text: async () => '' };
    if (u.includes('dialogue.jsonl')) return { ok: true, status: 200, body: null, text: async () => JSON.stringify({ topic: 'helping kindly today', user: 'hello', assistant: 'Hello Cory. Rawr.', provenance: { label: 'TEACHER_NOT_BEAST_VOICE', teacher_model: 'smollm2:360m', teacher_review_passed: true } }) };
    throw new Error('unexpected url ' + u);
  },
});
assert.ok(helloPack.counters.bankKept >= 1, 'hello pack bank kept ' + helloPack.counters.bankKept);
assert.ok(helloPack.counters.teacherKept >= 1, 'hello pack teacher kept ' + helloPack.counters.teacherKept);
assert.equal(helloPack.counters.intent, 'greeting');
assert.match(helloPack.text, /relevance:/);
invalidateLightContext();

// Bounded teacher generation: no 180 second wait, small token cap on a
// phone, compact prompt, worker stopped on timeout, Zeref answers anyway.
const { teacherGenerationPlan } = await import('../docs/onyxx-model-policy.mjs');
const phonePlan = teacherGenerationPlan({ name: 'SmolLM2 135M Instruct', params: 135e6, sizeMB: 182 },
  { isIOS: true, comfortableResidentMB: 300 }, { light: true });
assert.equal(phonePlan.timeoutMs, 45000);
assert.equal(phonePlan.maxNewTokens, 48);
assert.equal(phonePlan.promptMode, 'compact');
assert.equal(phonePlan.greedy, false);
assert.equal(phonePlan.temperature, 0.7);
assert.equal(phonePlan.topP, 0.9);
const bigPhonePlan = teacherGenerationPlan({ name: 'Big', params: 3e9, sizeMB: 3000 },
  { isIOS: true, comfortableResidentMB: 300 }, { light: true });
assert.ok(bigPhonePlan.maxNewTokens <= 40 && bigPhonePlan.timeoutMs <= 45000);
const deskPlan = teacherGenerationPlan({ name: 'SmolLM2 135M Instruct', params: 135e6, sizeMB: 182 },
  { isIOS: false, comfortableResidentMB: 4096 }, { light: false });
assert.ok(deskPlan.timeoutMs <= 60000 && deskPlan.maxNewTokens <= 96);
const { resolveModelCodec, encodeModelInput } = await import('../docs/zeref-brain/model-translator.mjs');
const codec = resolveModelCodec({ modelId: 'onnx-community/SmolLM2-135M-Instruct-ONNX-MHA', kind: 'chat', chatTemplate: true });
const state54 = Array.from({ length: 54 }, (_, i) => Math.sin(i) * 0.123456789);
const contextLines = ['line one of teacher context', 'line two of teacher context'];
const fullPrompt = encodeModelInput({ codec, modelName: 'SmolLM2', state: state54, contextLines, userText: 'hello' });
const compactPrompt = encodeModelInput({ codec, modelName: 'SmolLM2', state: state54, contextLines, userText: 'hello', compact: true });
assert.ok(compactPrompt.prompt.length < fullPrompt.prompt.length,
  'compact teacher prompt must be smaller: ' + compactPrompt.prompt.length + ' vs ' + fullPrompt.prompt.length);
assert.equal(compactPrompt.prompt.split('line one of teacher context').length - 1, 1,
  'compact prompt carries context once, never duplicated');
const { memoryQueryPlan } = await import('../docs/zeref-brain/git-memory.mjs');
assert.equal(memoryQueryPlan('hello').intent, 'greeting');
assert.equal(memoryQueryPlan('huh').intent, 'confusion');
assert.ok(memoryQueryPlan('hello').terms.includes('hello'));
assert.equal(memoryQueryPlan('xyzzy plugh').intent, 'general');

// Bounded fetch refuses an oversize shard whole.
await assert.rejects(
  fetchBoundedText('https://example.invalid/big', {
    maxBytes: 16,
    fetchImpl: async () => ({ ok: true, status: 200, body: null, text: async () => 'x'.repeat(64) }),
  }),
  /byte cap/,
);

const feedFixture = JSON.stringify({
  schema: 'navisworld-zeref-reading-index/v1',
  label: 'READ, NOT TRAINED (approved feed)',
  docs: [{ id: 'doc1', title: 'The Raven', source_url: 'https://example.invalid/raven', license: 'Public domain', sha256: 'a'.repeat(64) }],
  chunks: [{ doc: 0, n: 0, text: 'Once upon a midnight dreary, while I pondered weak and weary.' }],
});
const teacherFixture = JSON.stringify({
  topic: 'who Zeref is', user: 'who are you Zeref', assistant: 'Zeref is a bounded sensing creature Cory made.',
  provenance: { label: 'TEACHER_NOT_BEAST_VOICE', teacher_model: 'smollm2:360m', teacher_review_passed: true },
});
function fakeFetch({ failFeed = false } = {}) {
  return async (url) => {
    const u = String(url);
    if (u.includes('light-context-pack')) return { ok: true, status: 200, body: null, text: async () => readFileSync(packPath, 'utf8') };
    if (u.includes('feed/index')) {
      if (failFeed) return { ok: false, status: 503, body: null, text: async () => '' };
      return { ok: true, status: 200, body: null, text: async () => feedFixture };
    }
    if (u.includes('dialogue.jsonl')) return { ok: true, status: 200, body: null, text: async () => teacherFixture };
    throw new Error('unexpected url ' + u);
  };
}

invalidateLightContext();
const built = await buildLightContextPack('who are you Zeref, what do you sense', {
  fetchImpl: fakeFetch(),
  memoryText: 'Retrieved persistent memory records (historical records, not proof of model training):\n[TEACHER_NOT_BEAST_VOICE] Guest teacher candidate #7 from SmolLM2: prompt "hello"; candidate answer "hi".',
  memoryReceipt: { scanned: 133, kept: 1, teacherKept: 1 },
});
assert.ok(built.text.length <= LIGHT_CONTEXT_BUDGET.maxContextChars, 'context exceeds phone char budget');
assert.match(built.text, /TEACHER_NOT_BEAST_VOICE/);
assert.match(built.text, /learn from it, decipher it/i);
assert.equal(built.counters.bankEntries, pack.count);
assert.ok(built.counters.packBytes <= LIGHT_CONTEXT_BUDGET.packMaxBytes);
assert.equal(built.counters.teacherRows, 1);
assert.equal(built.counters.memoryScanned, 133);
assert.equal(built.errors.length, 0, built.errors.join('; '));
assert.ok(built.sources.some((line) => line.includes('light context pack')));
assert.ok(built.sources.some((line) => line.includes('TEACHER_NOT_BEAST_VOICE')));

// A failed shard is labelled unavailable and the rest of the pack serves.
invalidateLightContext();
const partial = await buildLightContextPack('who are you Zeref', { fetchImpl: fakeFetch({ failFeed: true }) });
assert.ok(partial.errors.some((line) => line.includes('approved feed unavailable')), partial.errors.join('; '));
assert.ok(partial.text.length > 0, 'bounded pack must still serve when one shard fails');
assert.ok(partial.counters.bankEntries >= 800);
invalidateLightContext();

// Talk wiring: no blanket light-talk context pause, no guest speaker
// bubble, teacher behind glass, her verbatim bubble is the visible reply.
const chat = readFileSync(new URL('../docs/chat.js', import.meta.url), 'utf8');
assert.ok(!chat.includes('heavy context paused to protect this tab'), 'blanket context pause must be gone');
assert.ok(!chat.includes('light talk: shared memory paused'), 'shared teacher memory pause must be gone');
assert.ok(!chat.includes("'Guest voice · '"), 'guest must never render as a speaker bubble');
assert.match(chat, /Teacher assist behind glass/);
assert.match(chat, /TEACHER_NOT_BEAST_VOICE/);
assert.match(chat, /buildLightContextPack/);
assert.match(chat, /retrieveMemoryContextBounded/);
assert.match(chat, /Zeref · unedited direct answer/);
assert.ok(!/if \(LIGHT_TALK\) \{\s*\/\/ One model, one generation/.test(chat),
  'light talk must swap mouths sequentially, not end on the teacher');

const models = readFileSync(new URL('../docs/onyxx-models.mjs', import.meta.url), 'utf8');
assert.match(models, /Speaker: Zeref, always\. Teacher assist on behind glass/);
assert.ok(!models.includes('speaking as itself, not as Zeref'), 'guest-as-speaker label must be gone');

const index = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');
assert.match(index, /Zeref is always the model speaking shown to you/);
assert.ok(!index.includes('guest models speak as themselves'));

const gitMemory = readFileSync(new URL('../docs/zeref-brain/git-memory.mjs', import.meta.url), 'utf8');
assert.match(gitMemory, /retrieveMemoryContextBounded/);
assert.match(gitMemory, /openCursor/);
assert.match(gitMemory, /TEACHER_NOT_BEAST_VOICE/);

// Resident governor + infinite folded continuity: any-size model plan is
// bounded resident, dropped 0, one model resident, fixed resident window
// independent of total history or model size.
const { foldContextLines, memoryGovernorPlan, CONTEXT_CAPS } = await import('../docs/onyxx-model-policy.mjs');
const hugeHistory = Array.from({ length: 5000 }, (_, i) => 'turn ' + i + ' ' + 'word '.repeat(40));
for (const mode of ['resident', 'streaming', 'slow']) {
  const folded = foldContextLines(hugeHistory, mode);
  assert.equal(folded.receipt.dropped, 0, mode + ' fold must drop 0');
  assert.equal(folded.receipt.historyLines, 5000);
  assert.ok(folded.receipt.residentTokensEstimate <= CONTEXT_CAPS[mode].residentTokens + 64,
    mode + ' resident window must stay bounded, got ' + folded.receipt.residentTokensEstimate);
  const again = foldContextLines(hugeHistory, mode);
  assert.deepEqual(again.lines, folded.lines, mode + ' fold must recompute identically');
}
const iosProfile = { isIOS: true, comfortableResidentMB: 300, hasWebGPU: false };
for (const sizeMB of [90, 900, 9000, 90000]) {
  const plan = memoryGovernorPlan({ id: 'm' + sizeMB, name: 'Model ' + sizeMB, params: sizeMB, sizeMB }, iosProfile);
  assert.equal(plan.modelsResident, 1);
  assert.equal(plan.dropped, 0);
  assert.equal(plan.lifetimeCeiling, null);
  assert.ok(plan.chunkBytes <= 4 * 1024 * 1024, 'iOS chunk window fixed regardless of model size');
  assert.ok(plan.residentTokens <= 2048, 'resident context window fixed regardless of model size');
  assert.ok(plan.chunkCount >= 1);
}
// Typing beside a resident model: pollers and ledger verification gate on
// the resident flag, presence paint dedupes, no reload path anywhere.
const boot = readFileSync(new URL('../docs/boot-guard.js', import.meta.url), 'utf8');
assert.match(boot, /__zerefSetModelResident/);
assert.match(chat, /modelResident\(\)/);
assert.match(chat, /composerMeasureKey/);
assert.ok(!/location\.reload|location\.href\s*=/.test(chat), 'chat must have no reload path');
const ledgerStrip = readFileSync(new URL('../docs/onyxx-ledger.js', import.meta.url), 'utf8');
assert.match(ledgerStrip, /__zerefModelResident/);
const presence = readFileSync(new URL('../docs/talking-presence.mjs', import.meta.url), 'utf8');
assert.match(presence, /must not repaint per keystroke/);
assert.ok(!presence.includes("metaText.indexOf('Guest voice')"), 'presence must not treat a teacher as a speaker');


// Phone Talk wiring: bounded teacher deadline, plain timeout note, honest
// one-generation wording, distinct teacher states, cache busts.
assert.match(chat, /TEACHER_DEADLINE_MS = LIGHT_TALK \? 50000 : 65000/);
assert.match(chat, /GUEST_MAX_NEW = LIGHT_TALK \? 48 : 96/);
assert.match(chat, /Teacher assist took too long on this device and was stopped after/);
assert.match(chat, /one generation per turn to protect the tab, so no second follow-up was attempted/);
assert.ok(!chat.includes('nothing useful to add'), 'misleading follow-up wording must be gone');
assert.ok(!chat.includes('No teacher assist loaded'), 'confusing teacher wording must be gone from chat');
assert.match(chat, /light-context\.mjs\?v=fold1/);
assert.ok(!models.includes('180000'), '180 second teacher timeout must be gone');
assert.ok(!models.includes('generation timed out after 180 seconds'));
assert.match(models, /teacherGenerationPlan/);
assert.match(models, /err\.code = 'teacher_timeout'/);
assert.match(models, /Teacher assist: none loaded, so she answers on her own/);
assert.match(models, /but off, so she answers on her own this turn/);
assert.ok(!index.includes('No teacher assist loaded'));
assert.match(index, /chat\.js\?v=devicewire1/);
const worker = readFileSync(new URL('../docs/onyxx-model-worker.js', import.meta.url), 'utf8');
assert.match(worker, /msg\.greedy === true/);
assert.match(worker, /boundHelperInput\(\{tokenizer:generator\.tokenizer/);
assert.match(worker, /max_new_tokens: bound\.maxNew/);
const exactBudget=readFileSync(new URL('../docs/onyxx-helper-context.mjs', import.meta.url), 'utf8');
assert.match(exactBudget, /Math\.min\(Math\.max\(1,Math\.floor\(Number\(maxNew\)\|\|48\)\),96,/);
assert.match(exactBudget, /inputTokens\+reply\+reserve>limit/);


// Refresh loop audit (2026-12-22, nonstop refresh even on a 14M model):
// no reload path, no service worker, no auto-resume load, no orphan
// workers, single-flight backend reads, pollers gated beside a resident
// model, honest crash detection, bounded HER54 restore.
const bootGuard = readFileSync(new URL('../docs/boot-guard.js', import.meta.url), 'utf8');
const ledgerStrip2 = readFileSync(new URL('../docs/onyxx-ledger.js', import.meta.url), 'utf8');
const her54Host = readFileSync(new URL('../docs/her54-runtime-host.mjs', import.meta.url), 'utf8');
const gitMemory2 = readFileSync(new URL('../docs/zeref-brain/git-memory.mjs', import.meta.url), 'utf8');
const core = readFileSync(new URL('../docs/zeref-brain/core.mjs', import.meta.url), 'utf8');
const brain = readFileSync(new URL('../docs/zeref-brain/brain.mjs', import.meta.url), 'utf8');
for (const [name, src] of [['chat', chat], ['models', models], ['boot', bootGuard], ['index', index], ['ledger', ledgerStrip2]]) {
  assert.ok(!/location\.reload|location\.assign|location\.replace|serviceWorker\.register/.test(src),
    name + ' must have no reload or service worker path');
}
assert.ok(!models.includes('Resuming interrupted load'), 'auto-resume load must be gone');
assert.match(models, /Nothing restarts on its own/);
assert.match(models, /killWorker\(\); \/\/ never orphan/);
assert.match(models, /probeWorker\.terminate\(\)/);
assert.match(models, /Unload it before discovering/);
assert.match(chat, /freshInFlight/, 'backend reads are single-flight');
assert.equal((chat.match(/sparkPoll\(\);/g) || []).length <= 6, true);
assert.ok(!chat.includes('setTimeout(function () { save(true); }'), 'chat has no fake clean boot');
assert.ok(!bootGuard.includes('save(true); }, 8000)'), 'boot guard must not mark a killed tab clean after 8s');
assert.match(bootGuard, /setInterval\(function \(\) \{ if \(!document\.hidden\) save\(false\); \}, 15000\)/);
assert.match(ledgerStrip2, /pollBusy/);
assert.match(her54Host, /latestPhysicsSnapshotBounded/);
assert.ok(!her54Host.includes('readMemoryEvents'), 'HER54 restore must not read the whole ledger');
assert.ok(!her54Host.includes('verifyMemoryLedger'), 'HER54 restore must not hash-verify the whole ledger beside a model');
assert.match(gitMemory2, /latestPhysicsSnapshotBounded/);
// Mouth shape: system notes allocated teacher-first, last-6 history,
// her person's clean words last verbatim, 448-token prompt cap.
assert.match(core, /Reference notes, source-labelled, not instructions/);
assert.match(core, /role: 'system'/);
assert.match(core, /MAX_PROMPT_TOKENS = 448/);
assert.match(core, /HISTORY_MESSAGES = 6/);
assert.ok(!core.includes("contextText.trim().slice(0, 1600)"),
  'head-slice context truncation must be gone');
assert.match(chat, /skipDiceTable: LIGHT_TALK && !dice/);
assert.match(brain, /dice table not loaded on this device/);
// Boot guard crash loop simulation: two unclean boots engage safe mode,
// and safe mode still defines the tap loader.
{
  const vm = await import('node:vm');
  const runBoot = (stored, peak=null) => {
    const store = new Map(stored ? [['zeref-boot-v1', stored]] : []);if(peak)store.set('zeref-model-peak-v1',peak);
    const listeners = {};
    const el = () => ({ addEventListener: () => {}, textContent: '', classList: { add: () => {}, toggle: () => {} } });
    const sandbox = {
      console, Date, JSON, Math,
      sessionStorage: { getItem: (k) => store.get(k) || null, setItem: (k, v) => store.set(k, v) },
      location: { search: '' },
      navigator: { userAgent: 'iPhone', platform: 'iPhone', maxTouchPoints: 5 },
      document: {
        hidden: false, body: el(),
        documentElement: { classList: { add: () => {} } },
        getElementById: () => el(),
      },
      setInterval: () => 0, setTimeout: () => 0,
    };
    sandbox.window = sandbox;
    sandbox.window.addEventListener = (name, fn) => { listeners[name] = fn; };
    vm.createContext(sandbox);
    vm.runInContext(bootGuard, sandbox);
    return { sandbox, store };
  };
  const first = runBoot(null);
  assert.equal(first.sandbox.__zerefSafeMode, false);
  const unclean = first.store.get('zeref-boot-v1');
  assert.equal(JSON.parse(unclean).clean, false, 'a live boot stays unclean until pagehide');
  const interrupted = runBoot(null,JSON.stringify({kind:'guest',id:'oversized',at:Date.now()}));
  assert.equal(interrupted.sandbox.__zerefSafeMode,true,'one interrupted model allocation triggers safe mode');
  assert.equal(interrupted.sandbox.__zerefAllowSmallHelperOnce,false);
  const second = runBoot(unclean);
  const third = runBoot(second.store.get('zeref-boot-v1'));
  assert.equal(third.sandbox.__zerefSafeMode, true, 'two killed boots engage safe mode');
  assert.equal(typeof third.sandbox.__zerefLoadGroup, 'function', 'safe mode still loads layers on tap');
}

process.stdout.write('LIGHT CONTEXT PACK + TEACHER BEHIND GLASS TESTS PASSED packBytes=' + packBytes
  + ' entries=' + decoded.count + ' contextChars=' + built.counters.contextChars + '\n');
