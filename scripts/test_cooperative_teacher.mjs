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
