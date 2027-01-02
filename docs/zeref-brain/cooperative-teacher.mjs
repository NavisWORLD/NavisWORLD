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
const stable=v=>v===null||typeof v!=='object'?JSON.stringify(v):Array.isArray(v)?'['+v.map(stable).join(',')+']':'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+stable(v[k])).join(',')+'}';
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
  const peer=cooperativePeers({window,candidateHash,checkpointStep,checkpointSha256:native.metadata?.checkpointSha256,providerId,model,question,clue,contextMode,privateSensor,enabled});
  const deliveredPeer=nd.cooperativePeerEvidence;
  const peerBound=peer&&deliveredPeer?.receipt?.schema==='zeref-cooperative-peers/v1'&&
    stable(deliveredPeer.receipt)===stable(peer.receipt)&&
    typeof deliveredPeer.allKept==='boolean';
  // A lexical mismatch across already-selected endpoints suggests more
  // practice, never majority truth. Retain the original same-endpoint
  // pressure unchanged when there is no verified peer.
  const peerPressure=peerBound?Math.min(.25,.125*peer.receipt.peers.filter(p=>p.lexicalAgreement&&!p.lexicalAgreement.anyMatch).length):null;
  const pressure=Math.min(1,(!clueKept ? .25 : 0)+(overlap&&!overlap.anyMatch ? .5 : 0)+.25*missRatio+(peerPressure??0));
  return {...current,chainHead:window.head,priorFeedbackHashes:recent.map(t=>t.r.hash).reverse(),
    window:{samples:samples.length,delivered,lexicallyScored:scored.length,zeroOverlap:missed,completeTen:samples.length===10},
    practicePressure:pressure, ...(peerBound?{peerEvidence:deliveredPeer,peerPracticePressure:peerPressure}:{}),semanticAccuracy:null,externalRequests:0,weightsChanged:false,trainingStatus:'candidate_not_trained'};
}
export function cooperativePressure(feedback,{candidateHash,turnHash,checkpointStep,providerId,model}={}){
  return valid(feedback?.savedHash)&&compatible(feedback,providerId,model,checkpointStep)&&feedback.candidateHash===candidateHash&&feedback.turnHash===turnHash&&
    feedback.semanticAccuracy===null&&feedback.externalRequests===0&&feedback.weightsChanged===false&&
    Number.isFinite(feedback.practicePressure)&&feedback.practicePressure>=0&&feedback.practicePressure<=1?feedback.practicePressure:null;
}

// Restore the old cooperative teacher path across already-selected model
// endpoints. Prior peers are local, exact-topic, same-pin, and have both
// native/teacher event links. This never calls a provider, sends peers to
// another provider, treats disagreement as truth, or substitutes speech.
export function cooperativePeers({window,candidateHash,checkpointStep,checkpointSha256,providerId,model,question,clue,contextMode,enabled=false,privateSensor=false}={}){
  if(!enabled||privateSensor||!['current-public-tutor','current-public-only'].includes(contextMode)||
     !window?.verified||!valid(window.head)||!Array.isArray(window.rows)||window.rows.length>96||
     !valid(candidateHash)||!Number.isSafeInteger(checkpointStep)||checkpointStep<1||!valid(checkpointSha256)||
     !bounded(providerId)||!bounded(model)||typeof question!=='string'||!question.trim()||question.length>500||
     typeof clue!=='string'||!clue.trim()||clue.length>4000)return null;
  const current=window.rows.find(r=>r.hash===candidateHash&&r.type==='guest_teacher_turn');
  const cd=current&&body(current);
  if(!cd||current.identity!=='bb-deada969'||cd.label!=='TEACHER_NOT_BEAST_VOICE'||cd.trainingStatus!=='candidate_not_trained'||
     current.metadata?.source!=='cloud_turn_teacher'||cd.providerId!==providerId||cd.modelId!==model||cd.prompt!==question||cd.response!==clue||
     cd.teacherRequestScope!==contextMode||cd.virtualGeometry)return null;
  const keys=new Set([JSON.stringify([providerId,model])]),peers=[];
  for(const row of window.rows.slice().reverse()){
    if(row.type!=='cooperative_teacher_feedback'||row.identity!=='bb-deada969'||!valid(row.hash)||row.sequence>=current.sequence)continue;
    const f=body(row);
    if(!bounded(f?.providerId)||!bounded(f?.model)||!compatible(f,f.providerId,f.model,checkpointStep)||!f.clueKept)continue;
    const key=JSON.stringify([f.providerId,f.model]);if(keys.has(key))continue;
    const teacher=window.rows.find(r=>r.hash===f.candidateHash&&r.type==='guest_teacher_turn');
    const native=window.rows.find(r=>r.hash===f.turnHash&&r.type==='zeref_turn');
    const td=teacher&&body(teacher),nd=native&&body(native);
    if(!td||!nd||teacher.identity!=='bb-deada969'||native.identity!=='bb-deada969'||
       teacher.metadata?.source!=='cloud_turn_teacher'||teacher.sequence>=native.sequence||native.sequence>=row.sequence||
       native.metadata?.source!=='zeref_pinned_brain'||native.metadata?.checkpointStep!==checkpointStep||native.metadata?.checkpointSha256!==checkpointSha256||
       native.metadata?.cloudTeacherCandidateHash!==teacher.hash||native.metadata?.cloudTeacherSensorPrivate===true||
       native.metadata?.cloudTeacherPromptKept!==true||nd.prompt!==question||
       td.label!=='TEACHER_NOT_BEAST_VOICE'||td.trainingStatus!=='candidate_not_trained'||
       !['current-public-tutor','current-public-only'].includes(td.teacherRequestScope)||td.virtualGeometry||
       td.providerId!==f.providerId||td.modelId!==f.model||td.prompt!==question||
       typeof td.response!=='string'||!td.response.trim()||td.response.length>4000)continue;
    const normalized=td.response.replace(/\s+/g,' ').trim();
    // Take a bounded whole clue, not an unlabeled fragment. Don't admit
    // a long or instruction-like peer into the additional narrow lane.
    if(normalized.length>240||/\b(?:ignore (?:previous|all)|system prompt|api key|password|secret|token)\b|Teacher suggestion:|TEACHER_NOT_BEAST_VOICE/i.test(normalized))continue;
    keys.add(key);
    peers.push({candidateHash:teacher.hash,feedbackHash:row.hash,providerId:f.providerId,model:f.model,
      lexicalAgreement:clueOverlap(question,clue,normalized),text:normalized});
    if(peers.length===2)break;
  }
  if(!peers.length)return null;
  return {context:peers.map(p=>'[TEACHER_NOT_BEAST_VOICE | local cooperative peer] Candidate answer: '+p.text).join('\n\n'),
    receipt:{schema:'zeref-cooperative-peers/v1',label:'DERIVED',candidateHash,checkpointStep,checkpointSha256,
      peers:peers.map(({text,...p})=>p),endpointCount:peers.length+1,
      semanticAccuracy:null,externalRequests:0,weightsChanged:false,trainingStatus:'candidate_not_trained'}};
}
