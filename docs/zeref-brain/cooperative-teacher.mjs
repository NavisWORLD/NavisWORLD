// CST cooperative teacher feedback. Local, bounded, verified ledger only.
// Original COSMOS swarm used cooperative rewards and ten-event consolidation;
// this is a narrow delivery/content-overlap measurement, NOT semantic truth,
// raw model weights, instruction authority, or cross-provider data sharing.
const HASH=/^[0-9a-f]{64}$/;
const STOP=new Set('about after also answer does from have into just like more most only other question said same should some such that their them then there these they this those through what when where which while with would your zeref cory rawr teacher clue user lesson'.split(' '));
const words=(v)=>[...new Set((String(v||'').toLowerCase().match(/[\p{L}\p{N}]+/gu)||[]).filter(w=>w.length>=3&&!STOP.has(w)))];
const bounded=(v)=>typeof v==='string'&&v.length>0&&v.length<=180;
const valid=(x)=>typeof x==='string'&&HASH.test(x);
const SCHEMA='zeref-cooperative-teacher-feedback/v1';
export function clueOverlap(question,clue,reply){
  const ignore=new Set(words(question));const terms=words(clue).filter(w=>!ignore.has(w)).slice(0,24);
  if(!terms.length||!String(reply||'').trim())return null;
  const seen=new Set(words(reply));const shared=terms.filter(w=>seen.has(w)).length;
  return {termCount:terms.length,matchedCount:shared,anyMatch:shared>0,coverage:shared/terms.length,lexicalOnly:true};
}
function body(row){try{return typeof row.content==='string'?JSON.parse(row.content):row.content;}catch{return null;}}
function compatible(x,providerId,model,pin){
  return x?.schema===SCHEMA&&x.label==='DERIVED'&&x.checkpointStep===pin&&x.providerId===providerId&&x.model===model&&
    valid(x.turnHash)&&valid(x.candidateHash)&&typeof x.clueKept==='boolean'&&
    (x.overlap===null||(x.overlap?.lexicalOnly===true&&Number.isSafeInteger(x.overlap.termCount)&&x.overlap.termCount>0&&Number.isSafeInteger(x.overlap.matchedCount)&&x.overlap.matchedCount>=0&&x.overlap.matchedCount<=x.overlap.termCount&&x.overlap.anyMatch===(x.overlap.matchedCount>0)));
}
export function cooperativeTeacherFeedback({window,candidateHash,turnHash,checkpointStep,providerId,model,question,clue,reply,clueKept,contextMode,privateSensor=false,enabled=false}={}){
  if(!enabled||privateSensor||!['current-public-tutor','current-public-only'].includes(contextMode)||!window?.verified||!Array.isArray(window.rows)||
    !valid(window.head)||!valid(candidateHash)||!valid(turnHash)||!Number.isSafeInteger(checkpointStep)||checkpointStep<1||
    !bounded(providerId)||!bounded(model)||typeof clueKept!=='boolean')return null;
  const teacher=window.rows.find(x=>x.hash===candidateHash&&x.type==='guest_teacher_turn');
  const native=window.rows.find(x=>x.hash===turnHash&&x.type==='zeref_turn');
  const td=teacher&&body(teacher),nd=native&&body(native);
  if(!td||!nd||teacher.sequence>=native.sequence||td.label!=='TEACHER_NOT_BEAST_VOICE'||
    td.trainingStatus!=='candidate_not_trained'||td.providerId!==providerId||td.modelId!==model||
    td.teacherRequestScope!==contextMode||td.prompt!==question||td.response!==clue||nd.prompt!==question||nd.response!==reply||
    native.metadata?.checkpointStep!==checkpointStep||native.metadata?.cloudTeacherCandidateHash!==candidateHash||
    native.metadata?.cloudTeacherSensorPrivate===true||native.metadata?.cloudTeacherPromptKept!==clueKept)return null;
  const history=window.rows.filter(x=>x.type==='cooperative_teacher_feedback').map(r=>({r,x:body(r)})).filter(({r,x})=>
      valid(r.hash)&&compatible(x,providerId,model,checkpointStep));
  if(history.some(({x})=>x.turnHash===turnHash))return null;
  const distinct=new Set();const recent=[];
  for(const item of history.reverse()){
    if(!distinct.has(item.x.turnHash)){recent.push(item);distinct.add(item.x.turnHash);}
    if(recent.length===9)break;
  }
  const overlap=clueKept?clueOverlap(question,clue,reply):null;
  const current={schema:SCHEMA,label:'DERIVED',providerId,model,checkpointStep,candidateHash,turnHash,clueKept,overlap};
  const samples=[...recent.map(t=>t.x),current],
    delivered=samples.filter(t=>t.clueKept).length,
    scored=samples.filter(t=>t.overlap!==null),
    missed=scored.filter(t=>!t.overlap.anyMatch).length;
  // Missed delivery or zero informative overlap can suggest practice, never
  // correctness/incorrectness. A paraphrase can legitimately score zero.
  const missRatio=scored.length?missed/scored.length:0;
  const pressure=Math.min(1,(!clueKept ? .25 : 0)+(overlap&&!overlap.anyMatch ? .5 : 0)+.25*missRatio);
  return {...current,chainHead:window.head,priorFeedbackHashes:recent.map(t=>t.r.hash).reverse(),
    window:{samples:samples.length,delivered,lexicallyScored:scored.length,zeroOverlap:missed,completeTen:samples.length===10},
    practicePressure:pressure,semanticAccuracy:null,externalRequests:0,weightsChanged:false,trainingStatus:'candidate_not_trained'};
}
export function cooperativePressure(feedback,{candidateHash,turnHash,checkpointStep,providerId,model}={}){
  return valid(feedback?.savedHash)&&compatible(feedback,providerId,model,checkpointStep)&&feedback.candidateHash===candidateHash&&feedback.turnHash===turnHash&&
    feedback.semanticAccuracy===null&&feedback.externalRequests===0&&feedback.weightsChanged===false&&
    Number.isFinite(feedback.practicePressure)&&feedback.practicePressure>=0&&feedback.practicePressure<=1?feedback.practicePressure:null;
}
