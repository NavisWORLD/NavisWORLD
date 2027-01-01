import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createOnyxxRuntime} from '../docs/onyxx-physics-runtime.mjs';
import {buildCond62,her54BodySummary} from '../docs/zeref-brain/cond62.mjs';
import {createMicroContinuityClock,validateMicroPublicPair,microObservation} from '../docs/zeref-brain/micro-continuity.mjs';
import {readFileSync} from 'node:fs';

const at=Date.parse('2026-12-30T00:00:10Z'),baseAt=new Date(at-1000).toISOString();
const head='a'.repeat(64), vector=Array(54).fill(.1),dyn12=Array(12).fill(.2);
const spark={applied:true,presence:'PRESENT',tick_at_epoch:at/1000-30,vector36:Array(36).fill(.1),mask36:Array(36).fill(true)};
const step={vector8:Array(8).fill(.1),mask8:Array(8).fill(true),runner_age_seconds:40,generated_at_utc:baseAt};
const cycle={schema:'zeref-onyxx-layer-cycle/v1',chain_verified:true,tick:10,chain_seq:10,chain_head:head,generated_at_utc:baseAt,
  cns:{roles:{dyn12}},her54:{output_condition54:vector},spark_signal:spark,step_signal:step,world_spark:{info:{steps:1234}}};
const b=buildCond62({scope:'onyxx',nowMs:at,dyn12:{values:dyn12,age_s:1,source:'owner:onyxx_cns_dyn12',label:'DERIVED (Onyxx CNS dyn12, SIMULATED sensorium)'},her54Body:her54BodySummary(vector,{age_s:1,source:'owner:onyxx_her54_output_condition54_12_17'}),spark,step:{...step,source:'onyxx_record_step_signal',generated_age_seconds:1}});
const meta={schema:'zeref-onyxx-live-meta/v1',ledger:{verified:true},tick:10,chain_seq:10,chain_head:head,generated_at_utc:new Date(at).toISOString(),
  cond62:{...b.receipt,width:62,vector62:b.vector62,present_mask:b.presentMask},world_spark:{gain_p:.8},
  her54:{condition54_max_abs:.1,measurement_v2:{condition:{amplitude_rms:.1}},entropy54:3.5,polarity_entropy8:1.9}};
const pair=validateMicroPublicPair(meta,cycle);
assert.ok(pair);
assert.equal(validateMicroPublicPair({...meta,chain_head:'b'.repeat(64)},cycle),null);
assert.equal(validateMicroPublicPair({...meta,cond62:{...meta.cond62,vector_sha256:head}},cycle),null);
assert.equal(microObservation(pair,null,null,at+300000).source.publicPresentMask.filter(Boolean).length,62);
const stale=microObservation(pair,null,null,at+480000);
assert.equal(stale.source.sparkPresent,0);assert.equal(stale.source.stepPresent,3);
assert.equal(stale.observation.ledger.gain,undefined);assert.equal(stale.observation.sparkStep,undefined);
assert.equal(microObservation(pair,null,null,at+900000).source.publicPresentMask.filter(Boolean).length,3);
assert.equal(microObservation(pair,null,null,at-3000).source.publicPresentMask.filter(Boolean).length,0);
const runtime=createOnyxxRuntime(),zero=runtime.advanceMicro();
assert.equal(zero.computedChannels,0);assert.equal(zero.snapshot.state.every(v=>v===null),true);
const first=runtime.advanceMicro(microObservation(pair,null,null,at).observation);
assert.ok(first.computedChannels>0);assert.equal(first.inputMask.slice(19).some(Boolean),false,'no fabricated token text');
const second=runtime.advanceMicro();
assert.equal(second.inputMask.some(Boolean),false);assert.deepEqual(second.previousMask,first.snapshot.state.map(Number.isFinite));
assert.equal(second.snapshot.tick,first.snapshot.tick+1);assert.notDeepEqual(second.snapshot.state,first.snapshot.state);
assert.ok(second.snapshot.state.every(v=>v===null||Math.abs(v)<=1));
const saved=second.snapshot, alt=createOnyxxRuntime();assert.equal(alt.restore(saved),true);
assert.deepEqual(alt.advanceMicro().snapshot,runtime.advanceMicro().snapshot);

let visible=true,storageOK=false,persistCalls=0,now=at,receipts=[],blocks=[],scheduled=0,cancelled=0;
const clock=createMicroContinuityClock({blockSize:2,canRun:()=>visible,prepare:async()=>{},
  read:t=>microObservation(pair,null,null,t),
  advance:o=>runtime.advanceMicro(o),snapshot:()=>runtime.snapshot(),
  persist:async block=>{persistCalls++;if(!storageOK)throw Error('fixture unavailable');blocks.push(block);return {hash:head,sequence:1}},
  onReceipt:r=>receipts.push(r),now:()=>now,monotonic:()=>now,
  hash:async v=>createHash('sha256').update(JSON.stringify(v)).digest('hex'),
  setTimer:()=>++scheduled,clearTimer:()=>{cancelled++}});
clock.start();clock.start();assert.equal(scheduled,1,'single timer even repeated start');
await Promise.all([clock.step(),clock.step()]);assert.equal(clock.status().executed,1);
now+=1000;await clock.step();assert.equal(clock.status().pending,2);assert.equal(clock.status().persisted,0);
now+=1000;await clock.step();assert.equal(clock.status().executed,2,'blocked storage pauses bounded block');assert.equal(persistCalls,2);
storageOK=true;await clock.step();assert.equal(clock.status().executed,3);assert.equal(clock.status().persisted,2);assert.equal(clock.status().pending,1);
assert.equal(blocks[0].records.length,2);assert.equal(blocks[0].records[1].previousMicroHash,blocks[0].records[0].receiptSha256);
assert.equal(blocks[0].head,blocks[0].records[1].receiptSha256);assert.equal(blocks[0].committedHebbianTokenWrites,0);
assert.equal(clock.status().last.outerChoice.schema,'zeref-outer-choice/v1');assert.equal(clock.status().last.outerChoice.executed,false);assert.equal(blocks[0].records[0].outerChoice.policy,'shadow');
assert.equal(clock.status().last.nativeTokensGenerated,0);assert.equal(clock.status().last.committedHebbianTokenWrites,0);
const t=runtime.snapshot().tick;visible=false;await clock.step();assert.equal(runtime.snapshot().tick,t);
clock.pause();assert.ok(cancelled>0);visible=true;await clock.step();assert.equal(runtime.snapshot().tick,t);
clock.start();assert.equal(clock.status().running,true);clock.pause();
const host=readFileSync(new URL('../docs/her54-runtime-host.mjs',import.meta.url),'utf8');
const boot=readFileSync(new URL('../docs/boot-guard.js',import.meta.url),'utf8');
assert.match(host,/type:'her54_micro_fold'/);assert.match(host,/canRun:\(\)=>!document.hidden && !window.__zerefSafeMode && !window.__zerefPrivateDeletionActive && \(!window.__zerefPeakBusy/);assert.match(host,/bodyFeedbackConsent\(\)&&window.__zerefFaceOnlyPeak\?\.\(\)===true&&!window.__zerefModelResident&&!window.__zerefLocalModel\?\.active/);
assert.match(host,/document.addEventListener\('visibilitychange',microVisibility\)/);
assert.match(boot,/import\('\.\/her54-runtime-host\.mjs\?v=units3/);
console.log('Micro continuity: exact public source parity, freshness, bounded DERIVED recurrence, single-flight, stopped hidden, verified local fold, no token writes.');
// 1,000 actual numerical recurrence steps using a time-advanced SIMULATED
// receipt fixture, not a physical/live idle observation. The source is left
// to age naturally; no fake inputs or new tokens are manufactured.
const longRuntime=createOnyxxRuntime();let fixtureNow=at;let foldCount=0,foldHead=null,choiceCount={};
const longClock=createMicroContinuityClock({blockSize:16,canRun:()=>true,read:t=>microObservation(pair,null,null,t),
  advance:o=>longRuntime.advanceMicro(o),snapshot:()=>longRuntime.snapshot(),
  persist:async block=>{foldCount+=block.records.length;for(const rec of block.records){assert.equal(rec.outerChoice.executed,false);assert.equal(rec.committedHebbianTokenWrites,0);}foldHead=createHash('sha256').update(JSON.stringify(block)).digest('hex');return {hash:foldHead,sequence:foldCount/16};},
  now:()=>fixtureNow,monotonic:()=>fixtureNow,hash:async v=>createHash('sha256').update(JSON.stringify(v)).digest('hex'),
  setTimer:()=>1,clearTimer:()=>{}});
longClock.start();for(let i=0;i<1000;i++){await longClock.step();const r=longClock.status().last;choiceCount[r.outerChoice.chosen]=(choiceCount[r.outerChoice.chosen]||0)+1;fixtureNow+=1000;}longClock.pause();
const long=longClock.status();assert.equal(long.executed,1000);assert.equal(foldCount,992);assert.equal(long.pending,8);assert.equal(long.nativeModelInvocations,0);
console.log(JSON.stringify({label:'SIMULATED',test:'1000 actual numerical microticks using aged fixture, sensorless and mouthless',executed:long.executed,persisted:foldCount,pending:long.pending,choices:choiceCount,nativeTokens:0,committedWrites:0}));

// Committed virtual feedback and matched no-write controls use this same clock.
await import('./test_call_body.mjs');

await import('./test_pocket.mjs');
