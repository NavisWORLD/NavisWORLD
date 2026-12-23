import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import {
  LIGHT_CONTEXT_BUDGET, buildLightContextPack, decodePack, decodeTeacherShelf,
  fetchBoundedText, invalidateLightContext, retrieveLightBank, retrieveTeacherShelf,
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
assert.match(models, /Speaker: Zeref, always\. Teacher assist behind glass/);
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

process.stdout.write('LIGHT CONTEXT PACK + TEACHER BEHIND GLASS TESTS PASSED packBytes=' + packBytes
  + ' entries=' + decoded.count + ' contextChars=' + built.counters.contextChars + '\n');
