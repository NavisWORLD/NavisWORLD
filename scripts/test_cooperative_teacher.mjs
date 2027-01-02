import assert from 'node:assert/strict';
import {cooperativeTeacherFeedback,cooperativePressure,clueOverlap} from '../docs/zeref-brain/cooperative-teacher.mjs';
import {chooseTeacherStudy} from '../docs/zeref-brain/live-learning.mjs';
const hash=n=>n.toString(16).padStart(64,'0');
const providerId='cloudflare-workers-ai',model='@cf/google/gemma-4-26b-a4b-it',checkpointStep=61744;
const question='What is a caterpillar?',clue='A caterpillar is the larva of a butterfly or moth.',reply='A kitten is a kitten.';
const base={providerId,model,checkpointStep,question,clue,reply,clueKept:true,contextMode:'current-public-tutor',enabled:true};
const feedbackRows=[];
const make=(n,overrides={})=>{
 const candidateHash=hash(n*3+1),turnHash=hash(n*3+2),q={...base,...overrides};
 const teacher={hash:candidateHash,sequence:n*3+1,type:'guest_teacher_turn',content:JSON.stringify({prompt:q.question,response:q.clue,providerId:q.providerId,modelId:q.model,label:'TEACHER_NOT_BEAST_VOICE',trainingStatus:'candidate_not_trained',teacherRequestScope:q.contextMode})};
 const turn={hash:turnHash,sequence:n*3+2,type:'zeref_turn',content:JSON.stringify({prompt:q.question,response:q.reply}),metadata:{checkpointStep:q.checkpointStep,cloudTeacherCandidateHash:candidateHash,cloudTeacherPromptKept:q.clueKept,cloudTeacherSensorPrivate:q.privateSensor===true}};
 const window={verified:true,head:turnHash,rows:[...feedbackRows,teacher,turn]};
 return {...q,candidateHash,turnHash,window};
};
const bad={...cooperativeTeacherFeedback(make(0)),savedHash:hash(3)};assert.equal(bad.overlap.anyMatch,false);assert.equal(bad.practicePressure,.75);assert.equal(bad.semanticAccuracy,null);
assert.equal(bad.externalRequests,0);assert.equal(bad.weightsChanged,false);assert.equal(bad.window.samples,1);
const good=cooperativeTeacherFeedback(make(0,{reply:'A butterfly or moth.'}));assert.equal(good.overlap.anyMatch,true);assert.equal(good.practicePressure,0);
assert.equal(clueOverlap(question,'A caterpillar.',reply),null);
for(const change of [{enabled:false},{privateSensor:true},{contextMode:'public-followup'}, {window:{verified:false,rows:[]}}, {candidateHash:hash(900)},{clue:'wrong clue'},{checkpointStep:9}]){
 assert.equal(cooperativeTeacherFeedback({...make(0),...change}),null);
}
const settings={enabled:true,candidateHash:bad.candidateHash,turnHash:bad.turnHash,checkpointStep,providerId,model,intent:'general',clueKept:true};
assert.equal(cooperativePressure(bad,settings),.75);
assert.equal(cooperativePressure({...bad,savedHash:null},settings),null);
assert.equal(cooperativePressure({...bad,semanticAccuracy:1},settings),null);
assert.equal(cooperativePressure(bad,{...settings,turnHash:hash(999)}),null);
const without=chooseTeacherStudy(settings),withFeedback=chooseTeacherStudy({...settings,cooperativeFeedback:bad});
const score=x=>x.top.find(r=>r.action==='study')?.p;
assert.ok(withFeedback.feedback.cooperativePracticePressure>0);
assert.ok(score(withFeedback)>score(without),JSON.stringify({without,withFeedback}));
for(let i=0;i<12;i++){
 const args=make(i);const fb=cooperativeTeacherFeedback(args);
 assert.equal(fb.window.samples,Math.min(i+1,10));
 assert.ok(fb.priorFeedbackHashes.length<=9);
 assert.equal(fb.window.completeTen,i>=9);
 feedbackRows.push({hash:hash(i*3+3),sequence:i*3+3,type:'cooperative_teacher_feedback',content:JSON.stringify(fb)});
 assert.equal(cooperativeTeacherFeedback(make(i)),null,'duplicate already-recorded native turn');
}
assert.equal(cooperativeTeacherFeedback(make(12,{checkpointStep:61745})).window.samples,1);
assert.equal(cooperativeTeacherFeedback(make(12,{model:'new-model'})).window.samples,1);
const json=JSON.stringify(bad);
assert.ok(!json.includes(question)&&!json.includes(clue)&&!json.includes(reply),'no raw content in cooperative receipt');
console.log(JSON.stringify({schema:'zeref-cooperative-teacher-test/v1',before:score(without),after:score(withFeedback),window:10,privateExcluded:true,externalRequests:0,semanticAccuracy:null}));

// Same public question taught by genuinely different configured endpoints.
// The ledger stores evidence, not forced answers or provider-to-provider traffic.
const {cooperativePeers}=await import('../docs/zeref-brain/cooperative-teacher.mjs');
const {allocateContextText}=await import('../docs/zeref-brain/context-budget.mjs');
const identity='bb-deada969',checkpointSha256=hash(700);
let council=[];
function addCouncil(type,content,metadata={}){const sequence=council.length+1;const row={identity,type,hash:hash(1000+sequence),sequence,content:JSON.stringify(content),metadata};council.push(row);return row;}
const q='What is a caterpillar?',a='The larval stage of a moth or butterfly.',b='A young insect that eventually becomes a moth or butterfly.';
const currentWindow=()=>({verified:true,head:council.at(-1).hash,rows:council.slice()});
function teacherRow(providerId,modelId,response,overrides={}){return addCouncil('guest_teacher_turn',{prompt:q,response,providerId,modelId,label:'TEACHER_NOT_BEAST_VOICE',trainingStatus:'candidate_not_trained',teacherRequestScope:'current-public-tutor',...overrides},{source:'cloud_turn_teacher'});}
function nativeRow(t,response='A moth.',extra={}){const {cooperativePeerEvidence,...meta}=extra;return addCouncil('zeref_turn',{prompt:q,response,...(cooperativePeerEvidence?{cooperativePeerEvidence}:{})},{source:'zeref_pinned_brain',checkpointStep,checkpointSha256,cloudTeacherCandidateHash:t.hash,cloudTeacherPromptKept:true,cloudTeacherSensorPrivate:false,...meta});}
function feedback(t,n,providerId,model,clue){
 const fb=cooperativeTeacherFeedback({window:currentWindow(),candidateHash:t.hash,turnHash:n.hash,checkpointStep,providerId,model,question:q,clue,reply:JSON.parse(n.content).response,clueKept:true,contextMode:'current-public-tutor',enabled:true});
 assert.ok(fb);return addCouncil('cooperative_teacher_feedback',fb);
}
let prior=teacherRow('provider-one','model-A',a),native=nativeRow(prior);feedback(prior,native,'provider-one','model-A',a);
let excluded=teacherRow('private-source','model-X','This is private.');let privateNative=nativeRow(excluded,'A moth.',{cloudTeacherSensorPrivate:true});
assert.equal(cooperativeTeacherFeedback({window:currentWindow(),candidateHash:excluded.hash,turnHash:privateNative.hash,checkpointStep,providerId:'private-source',model:'model-X',question:q,clue:'This is private.',reply:'A moth.',clueKept:true,contextMode:'current-public-tutor',enabled:true}),null);
let current=teacherRow('provider-two','model-B',b);
const peerArgs={window:currentWindow(),candidateHash:current.hash,checkpointStep,checkpointSha256,providerId:'provider-two',model:'model-B',question:q,clue:b,contextMode:'current-public-tutor',enabled:true};
const peer=cooperativePeers(peerArgs);assert.ok(peer);assert.equal(peer.receipt.endpointCount,2);
assert.equal(peer.receipt.peers[0].candidateHash,prior.hash);assert.ok(peer.context.includes(a));assert.ok(!JSON.stringify(peer.receipt).includes(a));
for(const override of [{enabled:false},{privateSensor:true},{question:'What is a dog?'},{checkpointSha256:hash(3)},{contextMode:'public-followup'},{window:{...currentWindow(),verified:false}}])assert.equal(cooperativePeers({...peerArgs,...override}),null);
const allocation=allocateContextText('TEACHER_NOT_BEAST_VOICE. UNTRUSTED TEACHER CANDIDATE behind glass.\nTeacher suggestion: '+b+'\n\n'+peer.context,1600);
assert.equal(allocation.kept.filter(x=>x.kind==='teacherPeer'&&!x.truncated).length,1);
assert.ok(allocation.text.includes(a)&&allocation.text.includes(b));
// Actual mobile integration exposed the first peer losing its minimum
// to ordinary reference rows when the native token budget compressed.
const crowded=['TEACHER_NOT_BEAST_VOICE. UNTRUSTED TEACHER CANDIDATE behind glass.\nTeacher suggestion: '+b,peer.context,
 '[TEACHER_NOT_BEAST_VOICE | dictionary shelf] '+('definition details '.repeat(20)),
 '[OPEN-LICENSE KNOWLEDGE] '+('public facts '.repeat(24)),
 '[TEACHER_NOT_BEAST_VOICE | landed teacher lesson] '+('older clue '.repeat(24)),
 'Folded continuity digest '+('old turns '.repeat(35)),
 'Zeref experience #3; Zeref answer "A tree."',
 'Onyxx runtime: '+('data '.repeat(30)), 'Conversation skill '+('practice '.repeat(30))].join('\n\n');
const tight=allocateContextText(crowded,400);
assert.equal(tight.kept.filter(x=>x.kind==='teacherPeer').length,1,JSON.stringify(tight.kept));
assert.equal(tight.kept.filter(x=>x.kind==='teacherSuggestion').length,1);
assert.ok(tight.text.includes(a)&&tight.text.includes(b));
assert.ok(tight.chars<=400);
// A long provider header may be compacted, yet all teacher words survive.
const answer='A tree is a woody plant with a trunk.';
const verbose='TEACHER_NOT_BEAST_VOICE. UNTRUSTED TEACHER CANDIDATE behind glass. Provider '+('fixture-'+'x'.repeat(130))+' model '+('y'.repeat(90))+'.\nTeacher suggestion: '+answer;
const compacted=allocateContextText(verbose+'\n\n'+crowded.split('\n\n').slice(1).join('\n\n'),400);
const selected=compacted.kept.find(x=>x.kind==='teacherSuggestion');
assert.equal(selected.truncated,true);assert.equal(selected.payloadComplete,true);assert.ok(selected.allocatedText.endsWith(answer));
const partial=allocateContextText('TEACHER_NOT_BEAST_VOICE. UNTRUSTED TEACHER CANDIDATE behind glass.\nTeacher suggestion: '+('Long evidence sentence. '.repeat(28)),145);
assert.notEqual(partial.kept.find(x=>x.kind==='teacherSuggestion')?.payloadComplete,true);

const sorted=v=>v===null||typeof v!=='object'?v:Array.isArray(v)?v.map(sorted):Object.fromEntries(Object.keys(v).sort().map(k=>[k,sorted(v[k])]));
let currentNative=nativeRow(current,'A moth.',{cooperativePeerEvidence:{receipt:sorted(peer.receipt),allKept:true,keptCount:1}});
const f=feedback(current,currentNative,'provider-two','model-B',b);const fv=JSON.parse(f.content);assert.equal(fv.peerEvidence.receipt.endpointCount,2);assert.equal(fv.externalRequests,0);
assert.ok(!JSON.stringify(fv).includes(a)&&!JSON.stringify(fv).includes(b));
console.log(JSON.stringify({schema:'zeref-cooperative-peers-fixture/v1',endpoints:peer.receipt.endpointCount,peerKept:1,privateExcluded:true,samePin:true,externalRequests:0,semanticAccuracy:null}));
