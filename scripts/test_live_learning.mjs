import assert from 'node:assert/strict';
import {
  classifyLiveIntent, extractOwnerCorrection, correctionContext, bindOwnerCorrection,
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
const sourceTurn={identity:'bb-deada969',hash:'a'.repeat(64),sequence:7};
const provenance={training_steps:59504,checkpoint_sha256:'b'.repeat(64)};
const linked=bindOwnerCorrection(correction,sourceTurn,provenance);
assert.equal(linked.content.sourceTurnHash,sourceTurn.hash);
assert.equal(linked.content.sourceTurnSequence,7);
assert.equal(linked.content.sourceCheckpointSha256,provenance.checkpoint_sha256);
assert.equal(linked.metadata.checkpointSha256,provenance.checkpoint_sha256);
assert.equal(bindOwnerCorrection(correction,null,provenance),null);
assert.equal(bindOwnerCorrection(correction,{...sourceTurn,identity:'guest'},provenance),null);
assert.equal(bindOwnerCorrection(correction,sourceTurn,{...provenance,checkpoint_sha256:'unknown'}),null);
assert.match(liveLearningReceipt({ correction, signals }), /not queued/);
assert.match(liveLearningReceipt({ correction, correctionReceipt:{hash:'c'.repeat(64)}, signals }), /queued TAUGHT locally/);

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

// Exact user report: instruction, frustration, greeting repair and recall
// are detected without fabricating a teacher lesson or a response.
const { memoryQueryPlan } = await import('../docs/zeref-brain/git-memory.mjs');
for (const [text, intent] of [
  ['Ugh','frustration'], ["It's time to grow up zeref",'growth'], ['Stop repeating','repair'],
  ['Heya','greeting'], ['Why not say hello to me','why'], ['Are you scared of me','feeling'],
  ['What color did I tell you?','recall'], ['What are you','identity'],
]) {
  assert.equal(classifyLiveIntent(text),intent);
  assert.equal(queryIntent(text),intent);
  assert.equal(memoryQueryPlan(text).intent,intent);
  assert.ok(memoryQueryPlan(text).terms.length);
}
for (const text of ['Ugh',"It's time to grow up zeref",'Stop repeating','Why not say hello to me']) {
  assert.equal(extractOwnerCorrection(text),null,'no fabricated teacher answer');
}
const same='I am glad you are. Rawr.';
const exactRepeat=detectLearningSignals({userText:'Stop repeating',replyText:same,recentReplies:[same,same]});
assert.equal(exactRepeat.repeated,true);
assert.equal(exactRepeat.thirdIdentical,true);
assert.equal(exactRepeat.repeatCount,2);
assert.equal(exactRepeat.needsStudy,true);
assert.equal(detectLearningSignals({userText:'Ugh',replyText:'No.',recentReplies:['No!']}).repeated,true);
assert.equal(detectLearningSignals({userText:'What are you?',replyText:'My name is Zeref.'}).identityLoop,false);
assert.equal(detectLearningSignals({userText:'Ugh',replyText:'My name is Zeref.'}).identityLoop,true);
assert.equal(detectLearningSignals({userText:'Are you scared?',replyText:'I am scared because I am uncertain.'}).unsolicitedScared,false);
assert.equal(detectLearningSignals({userText:'Heya',replyText:'I am scared because I am uncertain.'}).unsolicitedScared,true);
console.log('Exact reported turn intent and repetition proxies passed, not free recall proof');

const { selectRepeatRepair, repeatRepairPick }=await import('../docs/zeref-brain/talk-intent.mjs');
const primary = { tokenIds:[1], fastState:[0.1], conditionReceipts:[{condition_hash:'same'}] };
const other = { tokenIds:[2], fastState:[0.2], conditionReceipts:[{condition_hash:'same'}] };
const opts = {decode:ids=>ids[0]===1?'I am glad you are. Rawr.':'I can try a different answer.',
  history:[{role:'assistant',content:'I am glad you are. Rawr.'}],text:'Stop repeating',enabled:true};
let calls=0;
let selected=await selectRepeatRepair(primary,{...opts,generateScratch:async()=>{calls++;return other;}});
assert.equal(calls,1);
assert.equal(selected.result,other,'native candidate returned unchanged');
assert.equal(selected.receipt.repeatAfter,false);
assert.equal(selected.receipt.scratchCommits,0);
assert.equal(selected.receipt.committedFastStatesExpected,1);
selected=await selectRepeatRepair(primary,{...opts,generateScratch:async()=>primary});
assert.equal(selected.result,primary,'failed retry remains honestly repeated');
assert.equal(selected.receipt.repeatAfter,true);
selected=await selectRepeatRepair(primary,{...opts,history:[],generateScratch:async()=>{throw Error('must not run')}});
assert.equal(selected.receipt.attempted,false);
const pick=repeatRepairPick([1,2,3]);
assert.equal(pick(Float32Array.from([-Infinity,2,-Infinity])),1);
console.log('Sequential native scratch reply selection tested');

selected=await selectRepeatRepair(primary,{...opts,text:'Heya',generateScratch:async()=>other});
assert.equal(selected.result,primary,'avoid replacing an off-topic repeated greeting with another off-topic sentence');
assert.equal(selected.receipt.attempted,true);
assert.equal(selected.receipt.repeatAfter,true);


// Explicit category teaching and immediate pronoun correction. No inference
// from generated words, older unrelated topics or ambiguous questions.
const category=extractOwnerCorrection('lol a pear is something you eat');
assert.equal(category.kind,'category_definition');
assert.equal(category.user,'What is a pear?');
assert.equal(category.assistant,'something you eat');
const followup=extractOwnerCorrection("No it’s a fruit",[{role:'user',content:'A pear is something you eat'},{role:'assistant',content:'I am Zeref.'}]);
assert.equal(followup.kind,'category_followup');
assert.equal(followup.trigger,'pear');
assert.equal(followup.assistant,'a fruit');
assert.equal(followup.antecedentText,'A pear is something you eat');
assert.match(correctionContext(followup),/What is a pear\? Owner-taught answer: a fruit/);
assert.equal(extractOwnerCorrection('No it is a fruit',[{role:'assistant',content:'A pear is something you eat'}]),null);
assert.equal(extractOwnerCorrection('No it is a fruit',[{role:'user',content:'A pear is something you eat'},{role:'user',content:'Hello'}]),null);
for(const text of ['Is a pear something you eat?', 'A pear is something you eat?', 'A password is a secret', 'A pear is something you eat. Another sentence', 'I am a person'])assert.equal(extractOwnerCorrection(text),null);
console.log('Explicit and adjacent category corrections passed; local candidates only');

const {chooseTeacherStudy}=await import('../docs/zeref-brain/live-learning.mjs');
const studyChoice=chooseTeacherStudy({enabled:true,candidateHash:'b'.repeat(64),turnHash:'0'.repeat(64)});
const restChoice=chooseTeacherStudy({enabled:true,candidateHash:'b'.repeat(64),turnHash:'f'.repeat(64)});
assert.equal(studyChoice.chosen,'study');
assert.equal(restChoice.chosen,'rest');
assert.equal(studyChoice.executed,false);
assert.equal(studyChoice.dispatched,false);
assert.deepEqual(new Set(studyChoice.top.map(x=>x.action)),new Set(['study','rest']));
assert.equal(chooseTeacherStudy({enabled:false,candidateHash:'b'.repeat(64),turnHash:'0'.repeat(64)}),null);
assert.equal(chooseTeacherStudy({enabled:true,candidateHash:'bad',turnHash:'0'.repeat(64)}),null);
console.log('Bounded saved-candidate choice: study/rest, no execution claimed at selection');

const {studyNoteForDisplay}=await import('../docs/zeref-brain/live-learning.mjs');
const nativeNote={source:'zeref-autonomous-study',trainingStatus:'candidate_not_trained',committed:false,nativeRawCandidate:' I am learning how apples grow. Rawr.',accepted:true};
const noteArgs={event:nativeNote,savedHash:'a'.repeat(64),enabled:true,visible:true};
assert.equal(studyNoteForDisplay(noteArgs),nativeNote.nativeRawCandidate);
for(const patch of [{enabled:false},{visible:false},{savedHash:'bad'},{event:{...nativeNote,accepted:false}},{event:{...nativeNote,source:'cloud-teacher'}},{event:{...nativeNote,committed:true}},{event:{...nativeNote,nativeRawCandidate:'I am Zeref. Rawr.'}}])assert.equal(studyNoteForDisplay({...noteArgs,...patch}),null);
console.log('Opt-in native study display is verbatim, local, saved and screened');

const {bindTeacherStudyFeedback}=await import('../docs/zeref-brain/live-learning.mjs');
const now=1000000, nativeStudy={source:'zeref-autonomous-study',trainingStatus:'candidate_not_trained',
  committed:false,conditionCoreVerified:true,teacherCandidatePromptKept:true,accepted:false,
  sourceTurnHash:'1'.repeat(64),teacherCandidateHash:'2'.repeat(64),intent:'general',nativeRawCandidate:'private fixture'};
const bindArgs={event:nativeStudy,savedHash:'3'.repeat(64),checkpointStep:61104,providerId:'cloudflare',model:'test',now};
const feedback=bindTeacherStudyFeedback(bindArgs);
assert.equal(feedback.screenAccepted,false);
assert.equal(feedback.studyHash,bindArgs.savedHash);
assert.ok(!JSON.stringify(feedback).includes('private fixture'));
for(const patch of [{savedHash:'bad'},{event:{...nativeStudy,teacherCandidatePromptKept:false}},{event:{...nativeStudy,conditionCoreVerified:false}},{event:{...nativeStudy,committed:true}},{event:{...nativeStudy,accepted:null}}])assert.equal(bindTeacherStudyFeedback({...bindArgs,...patch}),null);
const choiceArgs={enabled:true,candidateHash:'4'.repeat(64),turnHash:'8'.repeat(64),checkpointStep:61104,providerId:'cloudflare',model:'test',intent:'general',clueKept:true,now:now+100};
const control=chooseTeacherStudy(choiceArgs);
const received=chooseTeacherStudy({...choiceArgs,priorFeedback:feedback});
const passed=chooseTeacherStudy({...choiceArgs,priorFeedback:{...feedback,screenAccepted:true}});
const displaced=chooseTeacherStudy({...choiceArgs,clueKept:false});
const studyP=x=>x.top.find(y=>y.action==='study').p;
assert.ok(studyP(received)>studyP(control));
assert.ok(studyP(displaced)>studyP(control));
assert.equal(studyP(passed),studyP(control));
assert.equal(received.feedback.priorStudyHash,feedback.studyHash);
assert.equal(received.feedback.deliveryAndScreenErrorProxy,.5);
assert.equal(received.feedback.semanticAccuracy,null);
assert.equal(received.feedback.weightsChanged,false);
assert.equal(received.feedback.externalRequests,0);
assert.equal(received.executed,false);
for(const patch of [{model:'different'},{providerId:'other'},{intent:'why'},{checkpointStep:61105},{now:now+300001},{now:now-1},{turnHash:feedback.sourceTurnHash}]){
  const stale=chooseTeacherStudy({...choiceArgs,priorFeedback:feedback,...patch});
  assert.equal(stale.feedback.priorStudyHash,null);
}
assert.equal(chooseTeacherStudy({...choiceArgs,enabled:false,priorFeedback:feedback}),null);
console.log(JSON.stringify({schema:'zeref-teacher-study-feedback/v1',control:studyP(control),screenMiss:studyP(received),clueDisplaced:studyP(displaced),screenPass:studyP(passed),samePinAndProvider:true,semanticAccuracy:null,extraRequests:0}));
