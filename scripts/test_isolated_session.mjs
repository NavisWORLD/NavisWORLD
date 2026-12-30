import assert from 'node:assert/strict';
import {createIsolatedSession} from '../docs/zeref-brain/isolated-session.mjs';
let worker;
class FakeWorker {
 constructor(){this.messages=[];this.closed=0}
 postMessage(msg, transfers=[]){
  const m=structuredClone(msg,{transfer:transfers});this.messages.push(m);
  if(m.kind==='drop')return;
  let value=m.kind==='init'?{inputNames:['ids','pk'],outputNames:['nk','logits']}:m.kind==='release'?true:
    {nk:{type:'float32',dims:[1,2],handle:99},logits:{type:'float32',dims:[1,1],data:new Float32Array([2])}};
  queueMicrotask(()=>this.onmessage({data:{id:m.id,value}}));
 }
 terminate(){this.closed++}
}
const bytes=new Uint8Array([1,2,3]);
const s=await createIsolatedSession(bytes,{}, {workerFactory:()=>worker=new FakeWorker()});
assert.equal(bytes.byteLength,0,'entire verified input transferred, not duplicated');
assert.equal(s.isolatedWorker,true);
const out=await s.run({ids:{type:'int64',dims:[1,1],data:new BigInt64Array([1n])}});
assert.equal(out.nk.data,undefined);
await s.run({pk:out.nk});assert.deepEqual(worker.messages.at(-1).feeds.pk,{handle:99});
out.nk.dispose();out.nk.dispose();assert.equal(worker.messages.filter(m=>m.kind==='drop').length,1);
await s.release();await s.release();assert.equal(worker.closed,1);
await assert.rejects(s.run({}),/closed/);
const c=new AbortController();c.abort();await assert.rejects(createIsolatedSession(new Uint8Array(2),{},{signal:c.signal,workerFactory:()=>worker=new FakeWorker()}),/stopped/);assert.equal(worker.closed,1);
console.log('Isolated native session: ownership transfer, remote cache handles, idempotent drop/release, abort and closed-session rejection passed');
