import fs from'node:fs';import {Worker as NodeWorker} from'node:worker_threads';import crypto from'node:crypto';import * as ort from '../docs/zeref-brain/ort/ort.wasm.min.mjs';import{createIsolatedSession}from'../docs/zeref-brain/isolated-session.mjs';import{generate,resolveConditioningSpec}from'../docs/zeref-brain/core.mjs';
ort.env.wasm.wasmPaths=new URL('../docs/zeref-brain/ort/',import.meta.url).href;ort.env.wasm.numThreads=1;ort.env.wasm.proxy=false;
const man=JSON.parse(fs.readFileSync(new URL('../docs/zeref-brain/manifest.json',import.meta.url))),hash=x=>crypto.createHash('sha256').update(x).digest('hex'),bytes=()=>{let b=Buffer.concat(man.onnx.chunks.map(x=>{let v=fs.readFileSync(new URL('../docs/zeref-brain/'+x.file,import.meta.url));if(hash(v)!==x.sha256)throw Error('chunk mismatch');return v}));if(hash(b)!==man.onnx.sha256)throw Error('aggregate mismatch');return new Uint8Array(b)};
const opts={executionProviders:['wasm'],graphOptimizationLevel:'disabled',executionMode:'sequential',intraOpNumThreads:1,interOpNumThreads:1,enableCpuMemArena:false,enableMemPattern:false};
const workerFactory=()=>{const w=new NodeWorker(new URL('data:text/javascript,'+encodeURIComponent("import{parentPort}from'node:worker_threads';globalThis.self=globalThis;globalThis.postMessage=(v,t)=>parentPort.postMessage(v,t);await import("+JSON.stringify(new URL('../docs/zeref-brain/session-worker.mjs',import.meta.url).href)+");parentPort.on('message',data=>globalThis.onmessage({data}));")));const o={postMessage:(...a)=>w.postMessage(...a),terminate:()=>w.terminate()};w.on('message',data=>o.onmessage?.({data}));w.on('error',e=>{console.error(e);o.onerror?.(e)});return o};
let all=[];
for(const isolated of [false,true]){
 const s=isolated?await createIsolatedSession(bytes(),opts,{workerFactory}):await ort.InferenceSession.create(bytes(),opts);console.log('SESSION',isolated,s.inputNames,s.outputNames);
 const rows=[];
 for(const prompt of [[1,123,45,678],[1,54,36,85,91]]){
  const r=await generate(ort,s,man.dims,prompt,{maxNewTokens:5,conditioning:resolveConditioningSpec(man),initialCondition:Array(62).fill(.1),commitFinalToken:true,loop46:man.loop46??null});
  const result={tokenIds:r.tokenIds,fast:hash(new Uint8Array(r.fastState.buffer)),accounting:r.hebbianAccounting};console.log(isolated,JSON.stringify(result));rows.push(result)
 }
 await s.release();all.push(rows);
}
console.log('MATCH',JSON.stringify(all[0])===JSON.stringify(all[1]));
if(JSON.stringify(all[0])!==JSON.stringify(all[1]))process.exit(1);
