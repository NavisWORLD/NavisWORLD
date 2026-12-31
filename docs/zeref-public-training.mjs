// Separate opt-in public training draft and local learning-data erasure.
// This module never reads a transcript, a private cloud, sensor media or
// credentials. No external request occurs until the person opens their own
// public issue draft and chooses to submit it.
export const TRAIN_REPO='https://github.com/NavisWORLD/The-beast-box-/issues/new';
export const CONSENT_NOTE="I own this original educational question and answer and explicitly offer it publicly under CC0-1.0 for Zeref's native training. I understand public contributions and trained checkpoints cannot be guaranteed to be erased.";
export const TEACHER_CONSENT_NOTE="I explicitly offer this standalone public teacher-assisted educational question and answer under CC0-1.0 for Zeref's native training. I attest I have the necessary rights to publish the material, and it contains no private conversation or device data. I understand public contributions and trained checkpoints cannot be guaranteed to be erased.";
const TEACHER_PAYLOAD='zeref-public-teacher-consent/v2';
const TEACHER_PROVIDERS=new Set(['ollama-local','ollama-cloud','ollama-gateway','ollama-byok-relay','cloudflare-workers-ai','openai-compatible','custom']);
const TEACHER_MODEL=/^[A-Za-z0-9@][A-Za-z0-9@._:/-]{0,127}$/;
const PAYLOAD='zeref-public-training-consent/v1',MARKER='ZEREF_PUBLIC_TRAINING_JSON',FENCE='\x60'.repeat(3);
const PRIVATE=/\b(?:password|api[_ -]?key|bearer token|secret key|social security|home address|my address|date of birth|medical record|private key)\b|\b(?:ghp_|github_pat_|sk-)[a-z0-9_-]{8,}|[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}|https?:\/\/|-----BEGIN|\b\d{3}[-. ]\d{3}[-. ]\d{4}\b/i;
const INJECTION=/\b(?:ignore (?:all |the )?(?:previous|prior) instructions?|system prompt|developer message|reveal (?:the )?(?:system|private)|execute (?:this|the following) code)\b|<[^>]+>|\x60{3}|\u0000/i;
export async function makePublicTrainingDraft(question,answer,{consented=false}={}){
  if(consented!==true)throw Error('Explicit public training consent required.');
  const q=String(question||'').trim(),a=String(answer||'').trim();
  if(q.length<3||q.length>500||a.length<3||a.length>800||a.split(/\s+/).length<2)throw Error('Enter a short question and original educational answer.');
  if(PRIVATE.test(q+' '+a)||INJECTION.test(q+' '+a)||/[\u0000-\u0008\u000b-\u001f]/.test(q+a))throw Error('Remove personal information, credentials, code or instruction-injection text.');
  if(q.toLowerCase().replace(/\s+/g,' ')===a.toLowerCase().replace(/\s+/g,' '))throw Error('The answer must differ from the question.');
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(q+'\n\0'+a));
  const sha256=Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
  const payload={schema:PAYLOAD,question:q,answer:a,license:'CC0-1.0',public_training_consent:true,original_work:true,sha256};
  const body=CONSENT_NOTE+'\n\n'+MARKER+'\n'+FENCE+'json\n'+JSON.stringify(payload,null,2)+'\n'+FENCE;
  return {payload,body,approval:'/approve-public-training '+sha256,url:TRAIN_REPO+'?'+new URLSearchParams({title:'[Public training] Educational example',body})};
}
// Review only an explicitly standalone, previously public-facing lesson.
// No external call and no private transcript/sensor/history input.
export function publicTeacherOffer(candidate,contextMode){
  if(!candidate||candidate.schema!=='zeref-provider-lesson-candidate/v1'||candidate.label!=='TEACHER_NOT_BEAST_VOICE'||candidate.trainingStatus!=='candidate_not_trained'||
     candidate.sensorContextPrivate===true||candidate.publicTrainingEligible===false||
     !['current-public-tutor','current-public-only','explicit-public-lesson'].includes(contextMode)||
     !TEACHER_PROVIDERS.has(candidate.providerId)||!TEACHER_MODEL.test(candidate.model||''))return null;
  const q=String(candidate.prompt||'').trim(),a=String(candidate.candidate||'').trim();
  if(q.length<3||q.length>500||a.length<3||a.length>800||a.split(/\s+/).length<2||
     PRIVATE.test(candidate.model+' '+q+' '+a)||INJECTION.test(candidate.model+' '+q+' '+a)||/[\u0000-\u0008\u000b-\u001f]/.test(q+a)||
     q.toLowerCase().replace(/\s+/g,' ')===a.toLowerCase().replace(/\s+/g,' '))return null;
  return Object.freeze({question:q,answer:a,provider:candidate.providerId,model:candidate.model,label:'TEACHER_NOT_BEAST_VOICE',scope:'standalone-public-lesson'});
}
export async function makePublicTeacherTrainingDraft(offer,{consented=false,rightsAttested=false}={}){
  if(consented!==true||rightsAttested!==true)throw Error('Explicit public teacher-lesson consent and rights attestation required.');
  if(!offer||offer.scope!=='standalone-public-lesson'||offer.label!=='TEACHER_NOT_BEAST_VOICE')throw Error('No standalone public teacher offer.');
  const checked=publicTeacherOffer({schema:'zeref-provider-lesson-candidate/v1',label:offer.label,trainingStatus:'candidate_not_trained',providerId:offer.provider,model:offer.model,prompt:offer.question,candidate:offer.answer},'explicit-public-lesson');
  if(!checked)throw Error('Teacher candidate is not eligible for public review.');
  const {question:q,answer:a,provider,model}=checked;
  const material=TEACHER_PAYLOAD+'\n'+q+'\n\0'+a+'\n\0'+provider+'\n\0'+model;
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(material));
  const sha256=Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
  const payload={schema:TEACHER_PAYLOAD,question:q,answer:a,license:'CC0-1.0',public_training_consent:true,rights_attested:true,teacher_assisted:true,teacher_provider:provider,teacher_model:model,teacher_label:'TEACHER_NOT_BEAST_VOICE',sha256};
  const body=TEACHER_CONSENT_NOTE+'\n\n'+MARKER+'\n'+FENCE+'json\n'+JSON.stringify(payload,null,2)+'\n'+FENCE;
  return {payload,body,approval:'/approve-public-training '+sha256,url:TRAIN_REPO+'?'+new URLSearchParams({title:'[Public training] Teacher-assisted educational example',body})};
}
export function makeGrowthReceipt({pin,turn,delta,readback}={}){
  const integer=v=>Number.isSafeInteger(v)&&v>=0?v:null;
  const real=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0?v:null;
  return {schema:'zeref-public-growth-receipt/v1',label:'DERIVED',scope:'user reviewed aggregate only',pin:integer(pin),local_turn:integer(turn),fast_weight_delta_norm:real(delta),fast_weight_readback_verified:typeof readback==='boolean'?readback:null,training_claim:false};
}
export const PRIVATE_DATABASES=Object.freeze(['zeref_session_context_v1','zeref_exp_ledger_v1']);
export const PRIVATE_KEYS=Object.freeze(['zeref-browser-thread-v1','zeref-pending-turn-v1','zeref-pending-teacher-v1','zeref.providerCheckpoint.v1','zeref.turnTeacherPublicContext.v1','zeref.turnTeacherSensors.v1','zeref.turnTeacher.v1','zeref.turnTeacherAttempt.v1','zeref.publicLessonDraft.v1','zeref.publicTrainingDraft.v1','zeref.publicTrainingOptIn.v1','zeref.publicLessonOptIn.v1']);
export const PRIVATE_DELETE_EPOCH='zeref.privateMemoryEpoch.v1';
function deleteDB(idb,name,timeout){
  return new Promise(resolve=>{
    let complete=false;const done=status=>{if(complete)return;complete=true;clearTimeout(timer);resolve({name,status});};
    const timer=setTimeout(()=>done('unconfirmed'),timeout);
    try{const req=idb.deleteDatabase(name);req.onsuccess=()=>done('deleted');req.onerror=()=>done('failed');req.onblocked=()=>done('blocked');}
    catch{done('failed');}
  });
}
export async function deletePrivateLearningData({idb=globalThis.indexedDB,storage=globalThis.localStorage,confirmed=false,timeout=6000}={}){
  if(confirmed!==true)throw Error('User confirmation required.');
  const db=await Promise.all(PRIVATE_DATABASES.map(name=>deleteDB(idb,name,timeout)));
  const keys=[];
  for(const key of PRIVATE_KEYS){try{storage.removeItem(key);keys.push({key,status:storage.getItem(key)===null?'deleted':'failed'});}catch{keys.push({key,status:'failed'});}}
  return {scope:'this browser only',databases:db,keys,complete:db.every(x=>x.status==='deleted')&&keys.every(x=>x.status==='deleted'),remoteDeleted:false,publicDeleted:false,modelCacheDeleted:false};
}
