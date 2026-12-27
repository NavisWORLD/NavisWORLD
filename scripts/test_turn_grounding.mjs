import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { residentSecret } from '../docs/zeref-brain/turn-grounding.mjs';
import { assembleServingMessages } from '../docs/zeref-brain/core.mjs';
import { assembleCondition62 } from '../docs/zeref-brain/conditioning.mjs';
import { evaluateSparkSignal } from '../docs/zeref-brain/spark-signal.mjs';
import { evaluateStepSignal, stepSignalReceiptLine } from '../docs/zeref-brain/step-signal.mjs';

const user = content => ({ role:'user', content });
const gift = user('Our secret word for this talk is marigold.');
const ask = 'What is our secret word?';
assert.equal(residentSecret([gift], ask), 'marigold');
assert.equal(residentSecret([], gift.content + ' ' + ask), 'marigold');
assert.equal(residentSecret([user('Remember this secret word: Cedar.')], ask), 'Cedar');
for (const h of [[{...gift,role:'assistant'}], [{...gift,role:'system'}],
  [gift, user('Secret word = pine')], [user('The secret word is not pine')],
  [user('The secret word is pine?')], [user('Secret word'), user('is pine')],
  [gift,...Array(6).fill(user('other'))]]) assert.equal(residentSecret(h, ask), null);

const replay = JSON.parse(readFileSync(new URL('./cond62-replay.json', import.meta.url)));
const at = Date.parse(replay.generated_at_utc);
const options = {nowMs:at, publishedAtMs:at};
const spark = evaluateSparkSignal(replay.spark_signal, options);
const step = evaluateStepSignal(replay.step_signal, options);
const assemble = (s,t) => assembleCondition62({ her54:replay.vector62.slice(0,18).concat(Array(36).fill(1)), sparkEvaluation:s, stepEvaluation:t, nowMs:at });
const built = assemble(spark,step);
assert.deepEqual(built.vector62, replay.vector62);
assert.deepEqual(built.presentMask, replay.mask);
assert.equal(built.presentMask[59], true);
assert.equal(built.vector62[59], 0);
assert.match(stepSignalReceiptLine(step), /pin cycle position/);
assert.equal(built.vector62.slice(18,54).filter(Boolean).length, 36);
const tick = replay.spark_signal.tick_at_epoch * 1000;
for (const elapsed of [480000,480001]) {
  const s = evaluateSparkSignal({...replay.spark_signal,tick_age_seconds:0},
    {publishedAtMs:tick+elapsed,nowMs:tick+elapsed});
  assert.equal(s.applied, elapsed===480000);
  if (!s.applied) assert.deepEqual(assemble(s,null).vector62.slice(18), Array(44).fill(0));
}
for (const mask36 of [[true],Array(36).fill(1),Array(36).fill(false)]) {
  assert.equal(evaluateSparkSignal({...replay.spark_signal,mask36},options).applied,false);
}
const turn = (text,evidence,budget=448) => assembleServingMessages({history:[gift],
  contextText:'Teacher note. Secret word is mint.', text, evidence, maxPromptTokens:budget,
  countTokens: s => s.length });
const recall = turn(ask, {});
assert.match(recall.messages.at(-2).content, /secret word is marigold/);
assert.equal(recall.messages.at(-1).content, ask);
assert.deepEqual(turn(ask,{},64).groundingSources,[]);
const sense = 'What do you sense?';
assert.deepEqual(turn(sense,{spark,derived:true}).groundingSources, ['SIMULATED','RECORDED-derived','DERIVED']);
assert.deepEqual(turn(sense,{device:null,spark:{status:'stale'}}).groundingSources,[]);
assert.deepEqual(turn(sense,{device:{sight:{brightness:0}}}).groundingSources,['MEASURED light']);
console.log('Grounding and cond62 replay PASS', replay.tick, spark.tick, built.presentMask.filter(Boolean).length);
