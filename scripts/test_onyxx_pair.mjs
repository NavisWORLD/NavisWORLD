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
