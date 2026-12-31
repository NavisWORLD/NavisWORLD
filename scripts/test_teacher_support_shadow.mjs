import {boundedTeacherSupport,teacherReadSession,teacherSupport} from '../docs/zeref-brain/teacher-support-shadow.mjs';

import assert from 'node:assert/strict';
const z=new Float32Array(4),u=Float32Array.of(1,0,0,0);
let bounded=boundedTeacherSupport(z,u,2);assert.equal(bounded.state[0],.5);assert.equal(z[0],0);assert.equal(bounded.receipt.durableWrites,0);
assert.throws(()=>boundedTeacherSupport(z,Float32Array.of(2,0,0,0),2));
assert.throws(()=>boundedTeacherSupport(z,u,2,1.1));
assert.throws(()=>boundedTeacherSupport(z,Float32Array.of(NaN,0,0,0),2));
let calls=[],disposed=0;
class Tensor{constructor(type,data,dims){Object.assign(this,{type,data,dims})}dispose(){disposed++}}
const ort={Tensor},base={inputNames:['ids','fast','pk','pv','ps'],outputNames:['logits','nk','nv','ns','nfast'],async run(x){calls.push({ids:Array.from(x.ids.data,Number),fast:Array.from(x.fast.data)});return Object.fromEntries(this.outputNames.map(k=>[k,new Tensor('float32',z,[1,2,2])]))}};
let ss=teacherReadSession(ort,base,bounded.state,2),fast=new Tensor('float32',z,[1,2,2]),ids=new Tensor('int64',BigInt64Array.of(1n,2n,3n),[1,3]);
await ss.run({ids,fast});await ss.run({ids:new Tensor('int64',BigInt64Array.of(4n),[1,1]),fast});
assert.deepEqual(calls.map(x=>x.ids),[[1,2],[3],[4]]);assert.deepEqual(calls.map(x=>x.fast[0]),[0,.5,0]);assert.equal(disposed,8);assert.equal(z[0],0);
const tokenizer={encode:()=>[1,2,3]},dims={max_seq_len:128,hebbian_dim:2};let opts;
const result=await teacherSupport({generate:async(o,s,d,i,v)=>(opts=v,{fastState:u,hebbianAccounting:{evaluatedPositions:3,evaluatedSelectedTokens:0}}),ort,session:base,dims,tokenizer,candidate:{label:'TEACHER_NOT_BEAST_VOICE',trainingStatus:'candidate_not_trained',text:'one'},question:'test?',common:{commitFinalToken:true},origin:z});
assert.equal(opts.commitFinalToken,false);assert.equal(result.receipt.supportPositions,3);
console.log('shadow support module tests passed');
