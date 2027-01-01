// One visible-document clock. It never fetches, opens a model, requests a
// sensor or creates a token. Every executed state transition has a receipt;
// fold blocks are appended to the existing local ledger, never uploaded.
import {bodyFeedbackReceipt,scorePrivateBodyChoice} from '../zeref-bio/private-body-feedback.mjs?v=1';
import {buildCond62,her54BodySummary,vectorSha256} from './cond62.mjs';
import {chooseOuterAction,idleFeatures,entropyProxy} from './outer-choice.mjs';
const finite = Number.isFinite;
const hex = value => typeof value==='string' && /^[a-f0-9]{64}$/.test(value);
const vec = (value, n) => Array.isArray(value) && value.length===n && value.every(x=>finite(x)&&Math.abs(x)<=1);
const same = (a,b) => JSON.stringify(a)===JSON.stringify(b);
const age = (now,at) => finite(now)&&finite(at)&&now>=at?(now-at)/1000:null;
const present = mask=>mask.filter(Boolean).length;
function rebuild(cycle,now) {
  const elapsed=age(now,Date.parse(cycle?.generated_at_utc));
  if(elapsed===null||!vec(cycle?.cns?.roles?.dyn12,12)||!vec(cycle?.her54?.output_condition54,54))return null;
  return buildCond62({scope:'onyxx',nowMs:now,
    dyn12:{values:cycle.cns.roles.dyn12,age_s:elapsed,source:'owner:onyxx_cns_dyn12',label:'DERIVED (Onyxx CNS dyn12, SIMULATED sensorium)'},
    her54Body:her54BodySummary(cycle.her54.output_condition54,{age_s:elapsed,source:'owner:onyxx_her54_output_condition54_12_17'}),
    spark:cycle.spark_signal,
    step:{...cycle.step_signal,source:cycle.step_signal?.source||'onyxx_record_step_signal',generated_age_seconds:elapsed}});
}
export function validateMicroPublicPair(meta,cycle) {
  if(meta?.schema!=='zeref-onyxx-live-meta/v1'||cycle?.schema!=='zeref-onyxx-layer-cycle/v1'||cycle.chain_verified!==true||
    meta.ledger?.verified!==true||!Number.isSafeInteger(meta.tick)||meta.tick!==cycle.tick||meta.chain_seq!==cycle.chain_seq||!hex(meta.chain_head)||meta.chain_head!==cycle.chain_head)return null;
  const at=Date.parse(meta.generated_at_utc), elapsed=age(at,Date.parse(cycle.generated_at_utc)), c=meta.cond62;
  if(elapsed===null||elapsed>120||!c||!vec(c.vector62,62)||!Array.isArray(c.present_mask)||!hex(c.vector_sha256))return null;
  const b=rebuild(cycle,at);
  if(!b||!same(b.vector62,c.vector62)||!same(b.presentMask,c.present_mask)||b.receipt.vector_sha256!==c.vector_sha256||
    vectorSha256(cycle.her54.output_condition54)!==c.blocks?.her54_body?.body_summary_state_sha256)return null;
  return {meta,cycle,at};
}
export function microObservation(pair,senses,card,now) {
  const publicAge=pair?age(now,pair.at):null;
  const b=pair&&publicAge!==null?rebuild(pair.cycle,now):null;
  const mask=b?.presentMask??Array(62).fill(false);
  const bodyFresh=publicAge!==null&&publicAge<=900&&present(mask.slice(0,18))===18;
  const sparkFresh=publicAge!==null&&publicAge<=480&&present(mask.slice(18,54))===36;
  const meta=pair?.meta, c=pair?.cycle;
  const freshCard=age(now,Date.parse(card?.fetchedAt));
  // Same existing HER54 observation meanings and scales. Do not substitute
  // public cond62 coordinates for the local recurrence's trained source slots.
  const observation={senses:senses?.summary??null,ledger:{},receipt:{},card:{}};
  if(sparkFresh) {
    observation.ledger.gain=meta?.world_spark?.gain_p;
    observation.sparkStep=c?.world_spark?.info?.steps;
  }
  if(bodyFresh) {
    observation.ledger.condition54Max=meta.her54?.condition54_max_abs;
    observation.ledger.condition54Rms=meta.her54?.measurement_v2?.condition?.amplitude_rms;
    observation.receipt.h54=meta.her54?.entropy54;
    observation.receipt.h8=meta.her54?.polarity_entropy8;
  }
  if(freshCard!==null&&freshCard<=900) {
    observation.card.pinStep=card?.pinStep;
    if((age(now,Date.parse(card?.diaryUpdatedAt))??Infinity)<=5400)observation.card.diaryTick=card?.diaryTick;
  }
  return {observation,condition:b?.vector62??null,source:{publicTick:pair?.meta.tick??null,publicAgeS:publicAge,publicChainHead:pair?.meta.chain_head??null,
    publicVectorAtReceipt:pair?.meta.cond62?.vector_sha256??null,publicVectorAtUse:b?.receipt.vector_sha256??null,
    publicPresentMask:mask.map(Boolean),sparkPresent:present(mask.slice(18,54)),stepPresent:present(mask.slice(54)),resparkEntropy:b?entropyProxy(b.vector62.slice(42,54),mask.slice(42,54)):null,sight:senses?.receipt?.sight??null,sound:senses?.receipt?.sound??null}};
}
const defaultHash = async value => Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value)))),b=>b.toString(16).padStart(2,'0')).join('');
// A step with outer choice and motor feedback exceeds 4 KiB. Eight
// records leave space for source masks and the snapshot under the existing
// 65,536-byte event limit. The chain and retry behavior are unchanged.
export function createMicroContinuityClock({prepare=async()=>{},canRun,read,advance,snapshot,persist,onReceipt=()=>{},now=Date.now,
  monotonic=()=>performance.now(),hash=defaultHash,setTimer=setTimeout,clearTimer=clearTimeout,blockSize=8,choiceCapabilities=()=>({})}={}) {
  if(!Number.isInteger(blockSize)||blockSize<1||blockSize>32||![canRun,read,advance,snapshot,persist].every(f=>typeof f==='function'))throw new Error('invalid bounded micro clock');
  let timer=null,wanted=false,inFlight=false,pending=[],count=0,folded=0,head=null,lastState=null,last=null,ledgerHead=null,storageError=null;
  const status=()=>({schema:'zeref-micro-continuity-status/v1',label:'DERIVED',scope:'local-document',intervalMs:1000,blockSize,
    running:wanted,active:wanted&&canRun(),inFlight,executed:count,persisted:folded,pending:pending.length,head,ledgerHead,storageError,last,
    nativeModelInvocations:0,nativeTokensGenerated:0,committedHebbianTokenWrites:0,
    note:'Idle numerical recurrence only; pending microticks are not durable and may be lost on abrupt process termination.'});
  function schedule(delay=1000) {
    if(wanted&&timer===null&&!inFlight)timer=setTimer(()=>{timer=null;void step();},delay);
  }
  async function flush() {
    if(pending.length<blockSize)return true;
    const records=pending.slice();
    try {
      const out=await persist({schema:'zeref-micro-continuity-fold/v1',label:'DERIVED',scope:'local-document',
        first:records[0].microIndex,last:records.at(-1).microIndex,previous:records[0].previousMicroHash,
        head:records.at(-1).receiptSha256,records,physicsRuntime:lastState,
        nativeModelInvocations:0,nativeTokensGenerated:0,committedHebbianTokenWrites:0});
      if(!hex(out?.hash)||!Number.isSafeInteger(out.sequence))throw Error('local ledger append not verified');
      folded+=records.length;pending=[];ledgerHead=out.hash;storageError=null;return true;
    }catch{storageError='fold append unavailable; bounded pending block retained, next step paused until retry';return false;}
  }
  async function step() {
    if(!wanted||inFlight)return;
    inFlight=true;const start=monotonic();
    try{
      if(!canRun())return;
      await prepare();if(!wanted||!canRun())return;
      if(!await flush()||!wanted||!canRun())return;
      const at=now(),before=snapshot(),source=read(at),beforeHash=await hash({state:before.state,tick:before.tick,gain:before.gain});
      if(!wanted||!canRun())return;
      // A native turn may have changed state while the hash was in flight.
      const current=snapshot();
      if(current.tick!==before.tick||current.gain!==before.gain||!same(current.state,before.state))return;
      const computeStart=monotonic();
      // Sample at commit, after the asynchronous state guard. Do not retain a
      // revoked Call observation across the await above.
      if(source.refresh) Object.assign(source,source.refresh());
      const result=advance(source.observation);
      const computeMs=Math.max(0,monotonic()-computeStart);
      const after=result.snapshot;
      const afterHash=await hash({state:after.state,tick:after.tick,gain:after.gain});
      // Same microtick and existing append. The outer choice is shadow only.
      let choice={schema:'zeref-outer-choice/v1',policy:'shadow',status:'unavailable',executed:false};
      try {
        const choiceSeed=await hash({chainHead:source.source.publicChainHead??head??beforeHash,fromTick:before.tick,toTick:after.tick});
        const choiceValues=idleFeatures({observation:source.observation,source:source.source,stateDelta:result.deltaL2});
        choice=chooseOuterAction({mode:'idle',values:choiceValues,capabilities:{...choiceCapabilities(),sense:choiceValues.sensorFreshness===1},seed:choiceSeed,source:{chainHash:source.source.publicChainHead??head??beforeHash,tick:after.tick}});
      } catch { /* Shadow policy never suppresses the original receipt. */ }
      const privateInput=source.observation.privateBody;
      const privateBody=privateInput?bodyFeedbackReceipt(privateInput,await hash(privateInput),result.privateBodyDelta):null;
      const privateChoice=privateBody?await scorePrivateBodyChoice(choice,privateInput,hash).catch(()=>null):null;
      const data={schema:'zeref-micro-continuity-step/v1',label:'DERIVED',microIndex:count+1,atMs:at,observedIntervalMs:last&&at>=last.atMs?at-last.atMs:null,computeMs,
        previousMicroHash:head??beforeHash,stateBeforeSha256:beforeHash,stateAfterSha256:afterHash,
        fromTick:before.tick,toTick:after.tick,computedChannels:result.computedChannels,deltaL2:result.deltaL2,
        ...(source.observation.body ? {virtualBody:source.observation.body,bodyBias:source.observation.bodyBias} : {}),
        inputMask:result.inputMask,previousStateMask:result.previousMask,publicPresentMask:source.source.publicPresentMask,
        publicTick:source.source.publicTick,publicAgeS:source.source.publicAgeS,publicChainHead:source.source.publicChainHead,
        publicVectorAtReceipt:source.source.publicVectorAtReceipt,publicVectorAtUse:source.source.publicVectorAtUse,
        sparkPresent:source.source.sparkPresent,stepPresent:source.source.stepPresent,
        sight:source.source.sight,sound:source.source.sound,outerChoice:choice,
        ...(privateBody?{privateBodyFeedback:privateBody,privateBodyChoice:privateChoice}:{}),
        nativeModelInvocations:0,nativeTokensGenerated:0,committedHebbianTokenWrites:0};
      const receiptSha256=await hash(data);
      last={...data,receiptSha256};head=receiptSha256;lastState=after;count++;pending.push(last);
      if(wanted&&canRun())await flush();
    }catch{storageError='micro continuity step could not be receipted; clock paused';wanted=false;}
    finally{inFlight=false;onReceipt(status());schedule(Math.max(25,1000-(monotonic()-start)));}
  }
  return Object.freeze({start(){if(wanted)return;wanted=true;onReceipt(status());schedule();},
    pause(){wanted=false;if(timer!==null){clearTimer(timer);timer=null;}onReceipt(status());},status,
    // Tests and visible lifecycle use the same single-flight execution path.
    step});
}
