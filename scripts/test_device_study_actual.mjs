import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {DeviceComputeRunner,setDeviceComputeConsent,prepareDeviceStudy,WORLD_STUDY_DOMAINS} from '../docs/onyxx-device-compute.mjs';
import {planAutonomousStudy} from '../docs/zeref-brain/live-learning.mjs';
const map=new Map(),storage={getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
const uri=new URL('../docs/onyxx-device-worker.js',import.meta.url).href;
class WorkerAdapter{
  constructor(){
    this.worker=new Worker("const {parentPort}=require('node:worker_threads');globalThis.self={postMessage:x=>parentPort.postMessage(x)};import("+JSON.stringify(uri)+").then(()=>{parentPort.on('message',data=>self.onmessage({data}));parentPort.postMessage({ready:true})});",{eval:true});
    this.listeners=new Map();this.ready=new Promise(resolve=>this.worker.once('message',resolve));
  }
  addEventListener(kind,fn){let wrapped=kind==='message'?data=>fn({data}):e=>fn(e);this.listeners.set(fn,wrapped);this.worker.on(kind,wrapped)}
  removeEventListener(kind,fn){const x=this.listeners.get(fn);if(x)this.worker.off(kind,x)}
  postMessage(x){this.ready.then(()=>this.worker.postMessage(x))}
  terminate(){this.worker.terminate()}
}
const runner=new DeviceComputeRunner({storage,workerFactory:()=>new WorkerAdapter()});
assert.equal(await prepareDeviceStudy(runner),null);
setDeviceComputeConsent(storage,true);
const one=await prepareDeviceStudy(runner,[WORLD_STUDY_DOMAINS[0]]);
assert.equal(one.parityVerified,true);assert.equal(one.scores[0],0);assert.notEqual(one.topic,WORLD_STUDY_DOMAINS[0]);
const plan=planAutonomousStudy({signals:{intent:'general',needsStudy:false},deviceProposal:one});
assert.equal(plan.deviceStudyProposal,one);assert.ok(plan.prompt.includes(one.topic));
assert.equal(plan.trainingStatus,'candidate_not_trained');
const correction=planAutonomousStudy({signals:{intent:'why',needsStudy:true},deviceProposal:one});
assert.equal(correction.deviceStudyProposal,null);assert.ok(!correction.prompt.includes(one.topic));
setDeviceComputeConsent(storage,false);
assert.equal(await prepareDeviceStudy(runner),null);
console.log(JSON.stringify({schema:one.schema,label:one.label,topic:one.topic,workerTasks:one.workerTasks,elapsedMs:one.elapsedMs,parity:one.parityVerified,consumedByNativeStudyPlanner:true,trainingStatus:one.trainingStatus}));
