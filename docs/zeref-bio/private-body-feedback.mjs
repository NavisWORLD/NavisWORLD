import {chooseOuterAction} from '../zeref-brain/outer-choice.mjs';
// Optional local-only projection of already consented estimates.
// Never derives a human emotion, deception score, medical status, or identity.
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const unit=x=>finite(x)&&x>=0&&x<=1;
const signed=x=>finite(x)&&x>=-1&&x<=1;
const fresh=(v,max)=>finite(v)&&v>=0&&v<=max;
let enabled=false;
export const BODY_FEEDBACK_SCHEMA='zeref-private-body-feedback/v1';
export function setBodyFeedbackConsent(value){enabled=value===true;return enabled;}
export function bodyFeedbackConsent(){return enabled;}
export function deriveBodyFeedback({consent=false,face=null,bio=null,now=Date.now()}={}){
 if(consent!==true||!finite(now))return null;
 const summary=face?.active===true?face.summary:null;
 const validFace=summary?.label==='ESTIMATE'&&fresh(now-summary.atMs,1500)&&unit(summary.phaseUnit)&&
  finite(summary.phaseRad)&&summary.phaseRad>=0&&summary.phaseRad<=Math.PI/2&&Math.abs(summary.phaseUnit-2*summary.phaseRad/Math.PI)<1e-6;
 const vector=bio?.active===true&&bio.estimate?.label==='ESTIMATE'?bio.vector:null;
 const validPulse=vector?.schema==='zeref-private-bio-preview/v1'&&fresh(vector.ageMs,2500)&&fresh(now-bio.estimateAtMs,2500)&&Math.abs(now-bio.estimateAtMs-vector.ageMs)<=500&&
  Array.isArray(vector.values)&&vector.values.length===12&&Array.isArray(vector.mask)&&vector.mask.length===12&&vector.mask[0]===true&&
  vector.labels?.[0]==='ESTIMATE'&&signed(vector.values[0])&&unit(vector.confidence)&&vector.confidence>=.4;
 if(!validFace&&!validPulse)return null;
 // Existing scalar internal body/message-bias path: average available normalized
 // signed observations and tanh at Cory's scale 16. Never add cond62 coordinates.
 const observations=[];
 if(validFace)observations.push(summary.phaseUnit*2-1);
 if(validPulse)observations.push(vector.values[0]*vector.confidence);
 const drive=Math.tanh(observations.reduce((a,b)=>a+b,0)/(observations.length*16));
 const jitter=validFace&&finite(summary.phaseRateRadS)?Math.tanh(Math.abs(summary.phaseRateRadS)/16):null;
 return Object.freeze({schema:BODY_FEEDBACK_SCHEMA,label:'DERIVED from ESTIMATE',facePresent:!!validFace,pulsePresent:!!validPulse,
  drive,jitter,bioConfidence:validPulse?vector.confidence:null});
}
export function checkedBodyFeedback(input){
 if(input?.schema!==BODY_FEEDBACK_SCHEMA||input.label!=='DERIVED from ESTIMATE'||!finite(input.drive)||Math.abs(input.drive)>Math.tanh(1/16)+1e-12||
  typeof input.facePresent!=='boolean'||typeof input.pulsePresent!=='boolean'||(!input.facePresent&&!input.pulsePresent)||
 (input.jitter!==null&&!unit(input.jitter))||(input.pulsePresent?!unit(input.bioConfidence):input.bioConfidence!==null))return null;
 return input;
}
export function bodyFeedbackReceipt(input,inputHash,delta=null){
 const v=checkedBodyFeedback(input);if(!v||typeof inputHash!=='string'||!/^[a-f0-9]{64}$/.test(inputHash))return null;
 return {schema:BODY_FEEDBACK_SCHEMA,label:'DERIVED from ESTIMATE',facePresent:v.facePresent,pulsePresent:v.pulsePresent,
  inputSha256:inputHash,slot:11,driveScale:16,applied:true,biasChanged:finite(delta)?Math.abs(delta)>1e-12:null,rawValuesPersisted:false,trainedBioChannel:false};
}
export async function scorePrivateBodyChoice(base,input,hash){
 const v=checkedBodyFeedback(input);if(!v||!base||base.policy!=='shadow'||typeof hash!=='function')return null;
 const values={...base.features,sensorFreshness:1,bioConfidence:v.pulsePresent?v.bioConfidence:null,
  sensorChange:v.jitter===null?base.features.sensorChange:Math.max(base.features.sensorChange??0,v.jitter)};
 const result=chooseOuterAction({mode:base.mode,values,capabilities:{...base.capabilities,sense:true},seed:base.seed,source:base.source});
 return {schema:'zeref-private-body-choice/v1',label:'DERIVED from ESTIMATE',policy:'shadow',executed:false,chosen:result.chosen,probabilities:result.probabilities,inputSha256:await hash(values),featureValuesPersisted:false};
}
if(typeof window!=='undefined'&&typeof document!=='undefined'){
 document.addEventListener('visibilitychange',()=>{if(document.hidden)setBodyFeedbackConsent(false);});
 document.addEventListener('zeref-body-revoke',()=>setBodyFeedbackConsent(false));window.addEventListener('pagehide',()=>setBodyFeedbackConsent(false));
}
