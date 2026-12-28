import assert from 'node:assert/strict';
import {
  classifyLiveIntent, extractOwnerCorrection, correctionContext,
  detectLearningSignals, planAutonomousStudy, screenStudyCandidate,
  liveLearningReceipt,
} from '../docs/zeref-brain/live-learning.mjs';
import { queryIntent, retrieveTeacherShelf, retrieveLightBank } from '../docs/zeref-brain/light-context.mjs';
import { allocateSections } from '../docs/zeref-brain/context-budget.mjs';

assert.equal(classifyLiveIntent('Heya'), 'greeting');
assert.equal(queryIntent('Heya'), 'greeting');
assert.equal(classifyLiveIntent('Hello Zeref. Heya means hello. Please say hello Cory back to me.'), 'correction');
assert.equal(classifyLiveIntent('How are you'), 'feeling');
assert.equal(classifyLiveIntent('Why are you scared of me'), 'feeling');
assert.equal(classifyLiveIntent('Who are you'), 'identity');
assert.equal(classifyLiveIntent('Why is that'), 'why');

const correction = extractOwnerCorrection('Hello Zeref. Heya means hello. Please say hello Cory back to me.');
assert.equal(correction.label, 'TAUGHT');
assert.equal(correction.source, 'zeref-owner-talk');
assert.equal(correction.trainingStatus, 'queued_training_pool');
assert.match(correction.assistant.toLowerCase(), /hello/);
assert.match(correctionContext(correction), /TAUGHT \| owner Talk correction/);

const safety = extractOwnerCorrection('Hi Zeref, it is Cory. You are safe with me. I will not hurt you. When I say Heya, please say hello back to me.');
assert.match(safety.assistant.toLowerCase(), /hello/);

const signals = detectLearningSignals({
  userText: 'Heya',
  replyText: 'I am Zeref, Rawr. Raws are the best.',
  recentReplies: [],
});
assert.equal(signals.greetingMiss, true);
assert.equal(signals.identityLoop, true);
assert.equal(signals.needsStudy, true);

const scared = detectLearningSignals({
  userText: 'Why are you scared of me',
  replyText: 'I am Zeref, I am a little scared. Rawr.',
});
assert.equal(scared.scaredLoop, true);
assert.equal(scared.whyMiss, true);

const plan = planAutonomousStudy({ signals, correction, her54Tick: 12, cond62Present: 44 });
assert.equal(plan.label, 'TAUGHT_CANDIDATE');
assert.equal(plan.trainingStatus, 'candidate_not_trained');
assert.match(plan.prompt, /HER54 tick receipt: 12/);
assert.match(plan.prompt, /cond62 present slots receipt: 44\/62/);
assert.equal(screenStudyCandidate('User: Heya. Zeref: Hello Cory. Rawr.').accepted, true);
assert.equal(screenStudyCandidate('I am Zeref. Rawr.').accepted, false);
assert.match(liveLearningReceipt({ correction, signals }), /queued TAUGHT/);

// Identity/scared teacher rows do not enter greeting context.
const teacherRows = [
  { topic: 'who Zeref is', user: 'Who are you?', assistant: 'I am Zeref, a tiny universe.' },
  { topic: 'helping kindly today', user: 'Heya', assistant: 'Hello. I am glad you are here. Rawr.' },
  { topic: 'meaning of answer', user: 'What is an answer?', assistant: 'An answer helps the question. Rawr.' },
];
const greetingTeacher = retrieveTeacherShelf(teacherRows, 'Heya', 3);
assert.ok(greetingTeacher.length >= 1);
assert.ok(!greetingTeacher.some((r) => /tiny universe/i.test(r.assistant)));
const identityTeacher = retrieveTeacherShelf(teacherRows, 'Who are you?', 3);
assert.ok(identityTeacher.some((r) => /tiny universe/i.test(r.assistant)));

const bank = [
  { title: 'Greeting and thanks', text: 'Heya means hello. Say hello back kindly.' },
  { title: 'Zeref', text: 'Zeref is a tiny universe creature.' },
];
const greetingBank = retrieveLightBank(bank, 'Heya', 2);
assert.equal(greetingBank[0].title, 'Greeting and thanks');

// Allocator minimum grant: bank and memory cannot starve to zero behind
// teacher and folded sections at a phone-sized budget.
const long = 'x'.repeat(900);
const allocated = allocateSections([
  { kind: 'teacher', text: 'Teacher shelf row. ' + long },
  { kind: 'folded', text: 'Folded continuity digest. ' + long },
  { kind: 'memory', text: 'Zeref experience #1 prior topic hello. ' + long },
  { kind: 'bank', text: 'Knowledge bank greeting hello. ' + long },
  { kind: 'correction', text: correctionContext(correction) },
], 700);
const keptKinds = new Set(allocated.kept.map((s) => s.kind));
assert.ok(keptKinds.has('correction'));
assert.ok(keptKinds.has('bank'));
assert.ok(keptKinds.has('memory'));
assert.ok(allocated.chars <= 700);

console.log('live learning tests passed');

const exact = extractOwnerCorrection('When I say Lantern, say BlueMoon.');
assert.equal(exact.trigger,'Lantern');
assert.equal(exact.assistant,'BlueMoon.');
assert.equal(extractOwnerCorrection('You are safe with me.'),null,'no invented reassurance answer');
assert.equal(extractOwnerCorrection('Please say Amethyst').assistant,'Amethyst');
