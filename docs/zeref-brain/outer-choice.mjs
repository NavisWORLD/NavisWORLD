// CST outer-system policy v1. Pure, deterministic, shadow-only.
// Input values are receipts or explicitly identified proxies, never human emotion.
// Decisions do not trigger hardware, external research, training, writes or a reply.
export const SCHEMA='zeref-outer-choice/v1';
export const FEATURES=Object.freeze(['novelty','predictionError','appetite','eligibility','resparkEntropy','interferenceRisk','topicContinuity','correction','sensorFreshness','sensorChange','bioConfidence','warmth','bond','invalidCandidate']);
export const ACTIONS=Object.freeze(['sense','attend','answer','ask_back','learn','study','research','consolidate','shape','reject','rest','play','grow']);
const W={
 sense:{sensorChange:.90,sensorFreshness:.50,bioConfidence:.15,interferenceRisk:-.20},
 attend:{sensorChange:.65,sensorFreshness:.55,novelty:.35,topicContinuity:.40},
 answer:{topicContinuity:.70,predictionError:-.40,sensorFreshness:.15},
 ask_back:{novelty:.40,topicContinuity:.65,predictionError:.25},
 learn:{correction:1.40,predictionError:.65,eligibility:.45,appetite:.30,interferenceRisk:-.35},
 study:{predictionError:.65,appetite:.70,novelty:.45,correction:.30},
 research:{novelty:.85,predictionError:.50,appetite:.60,resparkEntropy:.20},
 consolidate:{eligibility:.90,topicContinuity:.30,interferenceRisk:-.70,correction:.15},
 shape:{novelty:.35,eligibility:.60,interferenceRisk:-.55,bioConfidence:.15},
 reject:{invalidCandidate:1.5,interferenceRisk:.60},
 rest:{interferenceRisk:.80,sensorFreshness:-.20,appetite:-.15,correction:-.45},
 play:{warmth:.45,bond:.45,resparkEntropy:.40,predictionError:-.25},
 grow:{appetite:.45,eligibility:.40,interferenceRisk:-.65}
};
export const WEIGHTS=Object.freeze(Object.fromEntries(Object.entries(W).map(([a,w])=>[a,Object.freeze(w)])));
const finite=(x)=>typeof x==='number'&&Number.isFinite(x);
const unit=x=>finite(x)&&x>=0&&x<=1?x:null;
const clamp=x=>Math.max(0,Math.min(1,x));
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
export function normalizedFeatures(values={}){
 const features={},mask={};
 for(const k of FEATURES){features[k]=unit(values[k]);mask[k]=features[k]!==null;}
 return {features,mask};
}
export function consolidationGate(v){
 const {features:f}=normalizedFeatures(v);
 if(f.eligibility===null||f.interferenceRisk===null)return null;
 const inputs=[f.novelty,f.predictionError,f.eligibility,f.resparkEntropy].filter(x=>x!==null);
 return clamp(inputs.reduce((s,x)=>s+x,0)/inputs.length*(1-f.interferenceRisk));
}
// Scalar envelope only, not a learned memory proof. For |pre|,|post|<=1,
// starting |e|<=10 the 0.9 recurrence keeps |e'|<=10.
export function eligibilityUpdate(e,pre,post){
 if(![e,pre,post].every(finite)||Math.abs(e)>10||Math.abs(pre)>1||Math.abs(post)>1)throw Error('invalid eligibility input');
 return .9*e+pre*post;
}
export const SLOW_DECAY=.9995;
export function decayEnvelope(t){if(!Number.isSafeInteger(t)||t<0)throw Error('invalid interval');return SLOW_DECAY**t;}
export function actionEligibility(mode,cap={},values={}){
 const f=normalizedFeatures(values).features, active=mode==='turn';
 if(!['idle','turn'].includes(mode))throw Error('invalid choice mode');
 return {
 sense:cap.sense===true&&f.sensorFreshness!==null&&f.sensorFreshness>0,
 attend:f.sensorFreshness!==null&&f.sensorFreshness>0,
 answer:active, ask_back:active&&cap.native===true,
 learn:f.correction===1||(cap.pendingLesson===true&&f.eligibility!==null),
 study:cap.study===true&&[f.novelty,f.predictionError,f.appetite,f.correction].some(x=>x!==null&&x>0),
 research:cap.research===true&&[f.novelty,f.predictionError,f.appetite].some(x=>x!==null&&x>0),
 consolidate:f.eligibility!==null&&f.interferenceRisk!==null,
 shape:f.eligibility!==null&&f.interferenceRisk!==null,
 reject:f.invalidCandidate===1,
 rest:true, play:cap.play===true&&f.resparkEntropy!==null,
 grow:cap.grow===true&&f.eligibility!==null&&f.interferenceRisk!==null
 };
}
export function chooseOuterAction({mode,values={},capabilities={},seed,source={}}={}){
 if(!hex(seed))throw Error('verified shadow choice seed required');
 const {features,mask}=normalizedFeatures(values), eligible=actionEligibility(mode,capabilities,features);
 const tau=features.resparkEntropy===null?.50:.30+.40*features.resparkEntropy;
 const scores=Object.fromEntries(ACTIONS.map(a=>[a,eligible[a]?Object.entries(WEIGHTS[a]).reduce((s,[k,w])=>s+w*(features[k]??0),0):null]));
 const max=Math.max(...ACTIONS.filter(a=>eligible[a]).map(a=>scores[a]));
 const unnorm=ACTIONS.map(a=>eligible[a]?Math.exp((scores[a]-max)/tau):0),z=unnorm.reduce((a,b)=>a+b,0);
 const probabilities=Object.fromEntries(ACTIONS.map((a,i)=>[a,unnorm[i]/z]));
 const draw=parseInt(seed.slice(0,8),16)/4294967296;
 let cum=0,chosen='rest';for(const a of ACTIONS){cum+=probabilities[a];if(eligible[a]&&draw<cum){chosen=a;break;}}
 const top=ACTIONS.filter(a=>eligible[a]).sort((a,b)=>scores[b]-scores[a]||ACTIONS.indexOf(a)-ACTIONS.indexOf(b)).slice(0,3).map(a=>({action:a,score:scores[a],p:probabilities[a]}));
 return {schema:SCHEMA,label:'DERIVED',mode,policy:'shadow',executed:false,seed,draw,tau,features,mask,eligible,scores,probabilities,chosen,top,gate:consolidationGate(features),
  capabilities:Object.fromEntries(['sense','native','study','research','play','pendingLesson','grow'].map(k=>[k,capabilities[k]===true])),
  source:{chainHash:hex(source.chainHash)?source.chainHash:null,tick:Number.isSafeInteger(source.tick)?source.tick:null,checkpointStep:Number.isSafeInteger(source.checkpointStep)?source.checkpointStep:null},
  protected:{noHardwareRequest:true,noExternalResearch:true,noNewTokens:true,noCommittedHebbianWrites:true,doesNotSuppressOwnerCorrection:true,doesNotChangeGrowth:true},
  reason:'Proposed '+chosen+' from bounded receipt features; no action executed.'};
}
export function entropyProxy(v,mask){
 if(!Array.isArray(v)||v.length!==12||!Array.isArray(mask)||mask.length!==12||!mask.every(x=>x===true)||v.some(x=>!finite(x)||Math.abs(x)>1))return null;
 return v.reduce((s,x)=>{const p=(x+1)/2;return s+(p===0||p===1?0:-p*Math.log2(p)-(1-p)*Math.log2(1-p));},0)/12;
}
export function idleFeatures({observation,source,stateDelta}={}){
 const sensed=observation?.senses;
 const sight=sensed?.sight,sound=sensed?.sound;
 const fresh=!!((sight?.label==='MEASURED'&&sensed?.optin?.sight===true)||(sound?.label==='MEASURED'&&sensed?.optin?.sound===true));
 return {novelty:finite(stateDelta)&&stateDelta>=0?clamp(stateDelta/(2*Math.sqrt(54))):null,
  sensorFreshness:fresh?1:null,sensorChange:fresh&&sight?.motionObserved===true?unit(sight.motion):null,
  resparkEntropy:unit(source?.resparkEntropy)};
}
export function turnFeatures({signals,correction,adaptive,device}={}){
 const fresh=!!(device?.sight?.label==='MEASURED'||device?.sound?.label==='MEASURED');
 const verified=adaptive?.readback_verified===true;
 return {predictionError:signals?Number(signals.needsStudy===true):null,correction:correction?1:0,
  // proxies: lexical repetition is not a semantic loss; weight norm is not an eligibility trace.
  interferenceRisk:signals?.repetitionReceipt?Number(signals.repetitionReceipt.exact_recent_repeat===true):null,
  sensorFreshness:fresh?1:null,sensorChange:device?.sight?.label==='MEASURED'&&device.sight.motionObserved===true?unit(device.sight.motion):null,
  novelty:verified&&finite(adaptive.growth?.applied_delta_norm)?clamp(adaptive.growth.applied_delta_norm/2):null};
}

// Ephemeral, same-receipt bio quality interventions. Do not persist this object.
// The quality number never enters the trained mouth or a durable choice receipt.
export function previewBioChoice(base,quality,consent){
 if(consent!==true||base?.schema!==SCHEMA||base.policy!=='shadow'||base.executed!==false||unit(quality)===null||!hex(base.seed))return null;
 const run=value=>chooseOuterAction({mode:base.mode,values:{...base.features,bioConfidence:value},capabilities:base.capabilities||{},seed:base.seed,source:base.source});
 const authentic=run(quality),zero=run(0),absent=run(null);
 return {label:'DERIVED',scope:'private ephemeral quality-only shadow',authentic:authentic.chosen,zero:zero.chosen,absent:absent.chosen,
  senseProbabilityDelta:authentic.probabilities.sense-zero.probabilities.sense,shuffled:null,shuffledReason:'no independently consented shuffled bio window',cond62Changed:false,persisted:false,executed:false};
}
