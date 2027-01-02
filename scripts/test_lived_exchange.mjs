import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {recordedTransition,genesis,carryExchange,validLived,isNativeExchange,RULE} from '../docs/zeref-brain/lived-exchange.mjs';
const fixtures=JSON.parse(readFileSync(new URL('./fixtures/zeref-lived-exchange-reference.json',import.meta.url)));
let maxError=0;
function check(actual,expected){
 if(typeof expected==='number'){const err=Math.abs(actual-expected);maxError=Math.max(err,maxError);assert.ok(err<=1e-12,JSON.stringify({actual,expected,err}));}
 else if(Array.isArray(expected)){assert.equal(actual.length,expected.length);expected.forEach((x,i)=>check(actual[i],x));}
 else if(expected&&typeof expected==='object'){for(const [k,v] of Object.entries(expected))check(actual[k],v);}
 else assert.equal(actual,expected);
}
for(const c of fixtures.cases)check(await recordedTransition(c.before.state,c.before.weights,c.text,c.dt,c.step,{rule:c.rule,useWeights:c.useWeights,sparkFactor:c.factor}),c.result);
const type='zeref_turn',meta={source:'zeref_pinned_brain'},data={prompt:'Quartz fixture',response:'A mineral fixture'};
let first=await carryExchange(null,null,type,meta,data);
assert.ok(validLived(first));assert.equal(first.snapshot.step,2);assert.ok(first.receipts[1].applied_delta_norm>0);
const hash='a'.repeat(64),second=await carryExchange(first.snapshot,hash,type,meta,data);
assert.equal(second.previous,hash);assert.equal(second.fromStep,2);assert.equal(second.snapshot.step,4);
const without=await recordedTransition(first.snapshot.state12,first.snapshot.weights,data.prompt,.05,3,{useWeights:false});
const withWeights=await recordedTransition(first.snapshot.state12,first.snapshot.weights,data.prompt,.05,3);
const feedback=Math.hypot(...withWeights.state12.map((v,i)=>v-without.state12[i]));assert.ok(feedback>1e-12);
const own=await carryExchange(second.snapshot,'b'.repeat(64),'zeref_autonomous_turn',{source:'zeref_autonomous_speech'},{prompt:null,response:'A thought',autonomousIntent:{schema:'zeref-autonomous-speech/v1'}});
assert.deepEqual(own.roles,['assistant']);assert.equal(own.snapshot.step,5);
assert.equal(await carryExchange(null,null,'guest_teacher_turn',{source:'cloud_turn_teacher'},data),null);
assert.equal(await carryExchange(null,null,type,{},data),null);
assert.equal(isNativeExchange('zeref_autonomous_turn',{source:'zeref_autonomous_speech'},{...data,autonomousIntent:{schema:'zeref-autonomous-speech/v1'}}),false);
assert.equal(validLived({...own,productionRouted:true}),false);
assert.equal(validLived({...own,snapshot:{...own.snapshot,weights:Array(12).fill(Array(12).fill(2))}}),false);
assert.equal(genesis().weights.flat().every(x=>x===0),true);
await assert.rejects(()=>carryExchange(first.snapshot,null,type,meta,data));
console.log('LIVED_EXCHANGE_PARITY '+JSON.stringify({cases:fixtures.cases.length,maxError,feedback,nonzeroApplied:first.receipts[1].applied_delta_norm,guestExcluded:true,productionRouted:false,pinnedWeightsChanged:false}));
