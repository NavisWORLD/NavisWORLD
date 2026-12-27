import assert from 'node:assert/strict';
import { pairReader, matched } from '../docs/zeref-brain/onyxx-pair.mjs';
import { evaluateSparkSignal } from '../docs/zeref-brain/spark-signal.mjs';
const now = Date.UTC(2026, 11, 27, 7);
const sha = '1'.repeat(40);
function pair(tick, age) {
  const link = {tick, chain_seq: tick - 1, chain_head: 'a'.repeat(64)};
  return [
    {...link, schema:'zeref-onyxx-layer-cycle/v1', chain_verified:true,
      world_spark:{info:{steps:tick,p:0.4}}},
    {...link, schema:'zeref-onyxx-live-meta/v1', ledger:{verified:true},
      generated_at_utc:new Date(now - age*1000).toISOString(),
      world_spark:{steps:tick,gain_p:0.4},
      spark_signal:{tick_at_epoch:now/1000-age-10,tick_age_seconds:10,
        schema:'beastbox-spark-signal/v1',presence:'PRESENT',applied:true,vector36:Array(36).fill(0.1)},
      step_signal:{runner_age_seconds:45,mask8:Array(8).fill(true)}}];
}
const old = pair(50, 500), live = pair(51, 10);
const reads = [];
const lookup = async url => {
  reads.push(url);
  if (url.includes('/git/ref/')) return {object:{type:'commit',sha}};
  return url.endsWith('latest.json') ? live[0] : live[1];
};
const select = pairReader();
assert.equal((await select(...live,lookup,now)).source, 'branch');
assert.equal(reads.length, 0);
assert.equal((await select(...old,lookup,now)).meta.tick, 51);
assert.equal(matched(old[0],live[1]), false);
assert.equal(matched(live[0],{...live[1],ledger:{verified:false}}),false);
assert.equal(matched(live[0],{...live[1],world_spark:{steps:51,gain_p:0.6}}),false);
const recover = pairReader();
const [p,q] = await Promise.all([recover(...old,lookup,now),recover(...old,lookup,now)]);
assert.equal(p.meta,q.meta);
assert.equal(p.source,sha);
assert.equal(reads.length,3);
assert.ok(reads.slice(1).every(url=>url.includes('/'+sha+'/zeref/')));
assert.equal(p.meta.generated_at_utc,live[1].generated_at_utc);
const clock = {publishedAtMs: Date.parse(p.meta.generated_at_utc), nowMs:now};
assert.equal(evaluateSparkSignal(p.meta.spark_signal,clock).status,'fresh');
const fail = async () => {throw new Error('rate limited');};
const expired = await recover(...old,fail,now+500000);
assert.equal(expired.meta.tick,51);
assert.deepEqual(evaluateSparkSignal(expired.meta.spark_signal,{...clock,nowMs:now+500000}).vector36,Array(36).fill(0));
assert.equal((await pairReader()(old[0],live[1],fail,now)).meta,null);
const mixed = await pairReader()(...old, url => url.endsWith('meta.json') ? old[1] : lookup(url),now);
assert.equal(mixed.meta.tick,50);
const bad = await pairReader()(...old,async url=>url.includes('/git/ref/')
  ? {object:{type:'commit',sha:'../bad'}} : null,now);
assert.equal(bad.source,'branch');
const repair = pairReader();
const stamp = new Date(now-9000).toISOString();
const runner=async url=>url==='live/zeref_pin_weights.json'
  ? {schema:'onyxx-her54-receipt/v1', phase2:{status:'PASS'}, spark_live_step:123456789,spark_live_step_at:stamp,generated_at_utc:stamp}
  : fail();
assert.equal((await repair(...old,runner,now)).receipt.spark_live_step_at,stamp);
console.log('Onyxx pair PASS: original clocks, immutable recovery, single flight, no rollback, runner fallback');

const {readIndependentRunnerReceipt,evaluateStepSignal} = await import('../docs/zeref-brain/step-signal.mjs');
const {createHash,webcrypto} = await import('node:crypto');
if (!globalThis.crypto) globalThis.crypto = webcrypto;
const checkpoint = {schema:'zeref-runner-checkpoint/v2',source:'forever-checkpoint',
  label:'RECORDED-derived',clock_source:'checkpoint_payload',pin_scope:'pin-independent-runner',
  state_sha256:'a'.repeat(64),checkpoint_sha256:'b'.repeat(64),parent_state_sha256:null,
  live_step:123456789,step_at:stamp,generated_at_utc:stamp};
function contents(row) {
  const raw=Buffer.from(JSON.stringify(row));
  return {type:'file',encoding:'base64',path:'zeref/runner-step.json',size:raw.length,
    content:raw.toString('base64'),sha:createHash('sha1').update(Buffer.from('blob '+raw.length+'\0')).update(raw).digest('hex')};
}
const urls=[];
let file=contents(checkpoint);
const exact = async url => {
  urls.push(url);
  if(url.includes('matching-refs'))return [{ref:'refs/heads/zeref-runner-heartbeat',object:{type:'commit',sha}}];
  assert.ok(url.endsWith('?ref='+sha));return file;
};
const verified = await readIndependentRunnerReceipt(exact,now);
assert.equal(verified.live_step,checkpoint.live_step);
assert.equal(verified.transport.source_commit,sha);
assert.equal(verified.transport.source_blob_sha,file.sha);
assert.equal(urls.length,2);
assert.equal(verified.phase2,undefined);
const staleBlock = {schema:'beastbox-step-signal/v1',presence:'PRESENT',applied:true,
  counters:{pin_step:57264,cycle:122,runner_t:123400000,lessons:6485,applied_in_round:1},
  vector8:Array(8).fill(0.3),mask8:Array(8).fill(true),runner_age_seconds:481};
const recovered = evaluateStepSignal(staleBlock,{nowMs:now,publishedAtMs:now,her54Receipt:verified});
assert.deepEqual(recovered.mask8,Array(8).fill(true));
assert.equal(recovered.slots[2].ageSeconds,9);
assert.equal(recovered.slots[2].source,'verified independent runner checkpoint');
const lost=evaluateStepSignal(staleBlock,{nowMs:now+481000,publishedAtMs:now,her54Receipt:verified});
assert.deepEqual(lost.mask8.slice(2,5),[false,false,false]);
assert.deepEqual(lost.vector8.slice(2,5),[0,0,0]);
file={...file,sha:'0'.repeat(40)};
assert.equal(await readIndependentRunnerReceipt(exact,now),null);
file=contents({...checkpoint,pin_scope:'foreign-pin'});
assert.equal(await readIndependentRunnerReceipt(exact,now),null);
file=contents({...checkpoint,step_at:new Date(now-481000).toISOString()});
assert.equal(await readIndependentRunnerReceipt(exact,now),null);
assert.equal(await readIndependentRunnerReceipt(async()=>[],now),null);
console.log('Independent runner v2 PASS: immutable bytes, fresh recovery, stale exact zeros, wrong hash/scope refused');

const priorSha='2'.repeat(40);
const legacy={schema:'zeref-runner-checkpoint/v1',source:'forever-checkpoint',label:'RECORDED-derived',
  state_sha256:'c'.repeat(64),live_step:123456789,step_at:stamp,generated_at_utc:stamp};
const priorLegacy={...legacy,state_sha256:'d'.repeat(64),live_step:123400000,
  step_at:new Date(now-181000).toISOString(),generated_at_utc:new Date(now-180000).toISOString()};
const legacyRead=async url=>{
  if(url.includes('matching-refs')) return [{ref:'refs/heads/zeref-runner-heartbeat',object:{type:'commit',sha}}];
  if(url.includes('/git/commits/')) return {sha,parents:[{sha:priorSha}]};
  return contents(url.endsWith('?ref='+priorSha)?priorLegacy:legacy);
};
const bounded=await readIndependentRunnerReceipt(legacyRead,now);
assert.equal(bounded.schema,'zeref-runner-checkpoint-observed/v1');
assert.equal(bounded.step_at,priorLegacy.generated_at_utc);
assert.equal(bounded.transport.parent_commit,priorSha);
assert.equal(evaluateStepSignal(staleBlock,{nowMs:now,publishedAtMs:now,her54Receipt:bounded}).slots[2].ageSeconds,180);
legacy.live_step=priorLegacy.live_step;
assert.equal(await readIndependentRunnerReceipt(legacyRead,now),null);
console.log('Legacy transition PASS: two immutable observations required, conservative age, no repeated-step refresh');
