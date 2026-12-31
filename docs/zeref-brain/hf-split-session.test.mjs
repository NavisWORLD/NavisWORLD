import test from 'node:test';
import assert from 'node:assert/strict';
import {createHFSplitSession} from './hf-split-session.mjs';
import {createIsolatedSplitSession} from './isolated-session.mjs';
import {generate} from './core.mjs';

const size=d=>d.reduce((a,b)=>a*b,1);
let disposed=0;
class Tensor{
 constructor(type,data,dims){this.type=type;this.data=data;this.dims=dims;this.dead=false;assert.equal(data.length,size(dims));}
 dispose(){if(this.dead)return;this.dead=true;disposed++;}
}
const ort={Tensor};
const fl=(d,v=0)=>new Tensor('float32',new Float32Array(size(d)).fill(v),d);
const ids=a=>new Tensor('int64',BigInt64Array.from(a,BigInt),[1,a.length]);
function empty(c=0){return {pk:fl([46,1,4,0,64]),pv:fl([46,1,4,0,64]),ps:fl([46,1,0,54]),fast:fl([1,32,32]),condition62:fl([1,62],c)};}
const next=(r,c)=>({pk:r.nk,pv:r.nv,ps:r.ns,fast:r.nfast,condition62:c});
function graphs(){
 const g={released:0,passCalls:0,postFail:false,pre:{
  async run({ids,pk}){const t=ids.dims[1],p=pk.dims[3];
   return {h0:fl([1,t,256],Number(ids.data[0])),s0:fl([1,t,54]),nk:fl([46,1,4,p+t,64]),nv:fl([46,1,4,p+t,64]),ns:fl([46,1,p+t,54])};
  }},
  pass:{async run({h0,pass_id,past_key,past_value,past_state,condition62}){
   g.passCalls++;const k=Number(pass_id.data[0]),p=past_key.dims[2]+1;
   const lam=condition62.data[0]>0?.99:k<2?.1:.99;
   // Each pass uses distinct values. Hard skip must carry current token
   // suffix into deeper cache, not overwrite previous positions.
   const key=fl([1,4,p,64],k+1),value=fl([1,4,p,64],k+11),state=fl([1,p,54],k+21);
   for(let h=0;h<4;h++){
    key.data.set(past_key.data.subarray(h*(p-1)*64,(h+1)*(p-1)*64),h*p*64);
    value.data.set(past_value.data.subarray(h*(p-1)*64,(h+1)*(p-1)*64),h*p*64);
   }
   state.data.set(past_state.data);
   return {h_new:fl([1,1,256],k+1),s_new:fl([1,1,54]),omega:fl([1,1]),lambda:fl([1,1],lam),output_delta:fl([1,1,256],k+1),present_key:key,present_value:value,present_state:state};
  }},
  post:{async run({h,fast}){
   if(g.postFail)throw Error('fixture post failure');
   const logits=fl([1,4096]);logits.data[5]=10;
   return {logits,nf:fl([1,32,32],fast.data[0]+h.dims[1])};
  }}
 };
 for(const x of [g.pre,g.pass,g.post])x.release=async()=>{g.released++};
 return g;
}

test('split full-prefill/decode, durable isolation, actual skip, rollback and cleanup',async()=>{
 const ortGraph=graphs(),s=createHFSplitSession(ort,ortGraph,{mode:'hard',passes:4,tau:.9});
 const a=empty(.5),b=empty(0);
 const one=await s.run({ids:ids([2,3]),...a});
 assert.deepEqual([...one.loop46_executed.data],[1,1]);assert.equal(s.activeCacheCount,1);
 const other=await s.run({ids:ids([4]),...b});
 assert.deepEqual([...other.loop46_executed.data],[3]);assert.equal(s.activeCacheCount,2);
 await assert.rejects(s.run({ids:ids([5]),...empty(0)}),/budget/);
 await assert.rejects(s.run({ids:ids([5]),...next(one,b.condition62)}),/scope or condition/);
 await assert.rejects(s.run({ids:ids([5]),...next(one,a.condition62),pv:other.nv}),/tensor contract|scope/);
 ortGraph.postFail=true;
 await assert.rejects(s.run({ids:ids([5]),...next(one,a.condition62)}),/fixture post/);
 assert.equal(s.activeCacheCount,2);ortGraph.postFail=false;
 const r=await s.run({ids:ids([5]),...next(one,a.condition62)});
 assert.equal(r.nfast.data[0],3);assert.equal(other.nfast.data[0],1);
 assert.equal(r.nk.dims[3],3);assert.deepEqual([...r.loop46_executed.data],[1]);
 s.dropCache(one.nk);s.dropCache(other.nk);s.dropCache(r.nk);assert.equal(s.activeCacheCount,0);
 await s.release();assert.equal(ortGraph.released,3);
});

test('current native core generate can consume split output; primary and diagnostics separate',async()=>{
 const g=graphs(),s=createHFSplitSession(ort,g,{mode:'hard',passes:4,tau:.9});
 // Production dedicated worker calls dropCache when its handle drops;
 // model this in the fixture so the contract, not GC, controls memory.
 const real=s.run.bind(s);
 s.run=async x=>{
   const r=await real(x),old=r.nk.dispose.bind(r.nk);
   r.nk.dispose=()=>{s.dropCache(r.nk);old();};return r;
 };
 const dims={n_layers:46,n_heads:4,head_dim:64,state_width:54,hebbian_dim:32,eos_id:2,max_seq_len:2048};
 const c=new Float32Array(62);c[0]=.5;
 const r=await generate(ort,s,dims,[2,3],{loop46:{executed_output:'loop46_executed'},initialCondition:Array.from(c),conditionDiagnostics:true,maxNewTokens:1,commitFinalToken:true});
 assert.equal(r.hebbianAccounting.evaluatedPositions,3);
 assert.equal(r.hebbianAccounting.evaluatedSelectedTokens,1);
 assert.equal(r.hebbianAccounting.diagnosticPositions,3);
 assert.equal(r.loop46.executedPasses,3);
 assert.equal(r.loop46.hebbianWrites,3);
 assert.equal(s.activeCacheCount,0);
 await s.release();
});

test('isolated worker opener stages pass/post/pre one graph at a time',async()=>{
 const order=[],buffers=[];let dropped=false;
 const worker={postMessage(m,transfer=[]){
   m=structuredClone(m,{transfer});
   order.push([m.kind,m.name??null,transfer.length]);
   if(m.kind==='split-graph')assert.equal(transfer.length,1);
   queueMicrotask(()=>worker.onmessage({data:{id:m.id,value:m.kind==='split-complete'?{inputNames:['ids'],outputNames:['logits']}:true}}));
 },terminate(){dropped=true;}};
 const spec={schema:'zeref-hf-split-worker-shadow/v1',shadowOnly:true};
 const called=[];
 const s=await createIsolatedSplitSession(spec,async n=>{assert.ok(buffers.every(b=>b.byteLength===0));called.push(n);const b=new Uint8Array([0,1]);buffers.push(b);return b;},{},{workerFactory:()=>worker});
 assert.ok(buffers.every(b=>b.byteLength===0));
 assert.deepEqual(called,['pass','post','pre']);
 assert.deepEqual(order.map(x=>x[0]),['split-begin','split-graph','split-graph','split-graph','split-complete']);
 await s.release();assert.equal(dropped,true);
 assert.throws(()=>createIsolatedSplitSession({...spec,shadowOnly:false},()=>{},{}),/shadow/);
});
