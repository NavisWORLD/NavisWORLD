import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {validateChunkManifest,readVerifiedModelChunks,dropVerifiedParts,cachedVerifiedPartBytes} from '../docs/zeref-brain/verified-model-chunks.mjs';
const base=new URL('https://example.test/zeref-brain/');
const hash=b=>createHash('sha256').update(b).digest('hex');
const data=[new Uint8Array([1,2,3]),new Uint8Array([4,5]),new Uint8Array([6,7,8,9])];
const full=new Uint8Array(data.flatMap(x=>[...x]));
const man={onnx:{bytes:full.length,sha256:hash(full),chunks:data.map((b,i)=>({file:'part0'+i,bytes:b.length,sha256:hash(b)}))}};
const stores=new Map();
const storage={async open(name){if(!stores.has(name))stores.set(name,new Map());const m=stores.get(name);return {async keys(){return [...m.keys()].map(url=>({url}));},async match(k){const v=m.get(k);return v?new Response(v,{headers:{'content-length':String(v.length)}}):undefined;},async put(k,r){m.set(k,new Uint8Array(await r.arrayBuffer()));},async delete(k){return m.delete(typeof k==='string'?k:k.url);}};},async keys(){return [...stores.keys()];}};
let requests=[],progress=[];
const ok=async u=>{const i=man.onnx.chunks.findIndex(x=>u.pathname.endsWith('/'+x.file));requests.push(i);return new Response(data[i]);};
const interrupted=async u=>{if(u.pathname.endsWith('/part01')){requests.push(1);throw Error('network interrupted');}return ok(u);};
assert.equal(validateChunkManifest(man),man.onnx);
await assert.rejects(readVerifiedModelChunks(man,base,p=>progress.push(p),{fetcher:interrupted,storage}),/network interrupted/);
assert.deepEqual(requests,[0,1]);
assert.equal(stores.get('zeref-verified-parts-v1').size,1);
assert.equal(await cachedVerifiedPartBytes(man,base,storage),3);
requests=[];progress=[];
const resumed=await readVerifiedModelChunks(man,base,p=>progress.push(p),{fetcher:ok,storage});
assert.deepEqual([...resumed.bytes],[...full]);assert.deepEqual(requests,[1,2]);
assert.equal(resumed.resumedChunks,1);assert.equal(resumed.downloadedChunks,2);assert.equal(resumed.cacheComplete,true);
assert.ok(progress.some(x=>x.phase==='verified saved model part'));
assert.equal(stores.get('zeref-verified-parts-v1').size,3);
assert.equal(await cachedVerifiedPartBytes(man,base,storage),full.length);
requests=[];const allCached=await readVerifiedModelChunks(man,base,()=>{},{fetcher:ok,storage});assert.equal(allCached.from,'cache');assert.equal(allCached.cacheComplete,true);assert.equal(allCached.resumedChunks,3);assert.equal(allCached.downloadedChunks,0);assert.deepEqual(requests,[]);
// A cached part is never trusted merely because its key and size match.
const parts=stores.get('zeref-verified-parts-v1'),first=[...parts.keys()][0];
parts.set(first,new Uint8Array([9,9,9]));requests=[];
const repaired=await readVerifiedModelChunks(man,base,()=>{},{fetcher:ok,storage});
assert.deepEqual(requests,[0]);assert.equal(repaired.resumedChunks,2);
assert.deepEqual([...repaired.bytes],[...full]);
requests=[];
await readVerifiedModelChunks(man,base,()=>{},{fetcher:ok,storage,useCache:false});
assert.deepEqual(requests,[0,1,2]);assert.equal(parts.size,3);
await storage.open('unrelated-model-cache');await dropVerifiedParts(man,base,storage);
assert.equal(parts.size,0);assert.ok(stores.has('unrelated-model-cache'));
// Abort during next request keeps prior verified parts, never writes partial.
const controller=new AbortController();requests=[];
await assert.rejects(readVerifiedModelChunks(man,base,()=>{},{storage,signal:controller.signal,fetcher:async u=>{
 if(u.pathname.endsWith('/part01')){controller.abort();return new Response(data[1]);}
 return ok(u);}}),/Stopped/);assert.equal(parts.size,1);
await dropVerifiedParts(man,base,storage);
// Malformed declared geometry fails before fetch/allocation.
for(const invalid of [
 {onnx:{...man.onnx,bytes:full.length+1}},
 {onnx:{...man.onnx,chunks:[{...man.onnx.chunks[0],file:'../part'},...man.onnx.chunks.slice(1)]}},
 {onnx:{...man.onnx,chunks:[man.onnx.chunks[0],man.onnx.chunks[0],man.onnx.chunks[2]]}},
]){requests=[];await assert.rejects(readVerifiedModelChunks(invalid,base,()=>{},{fetcher:ok,storage}),/chunk/);assert.equal(requests.length,0);}
const wrong={onnx:{...man.onnx,sha256:'0'.repeat(64)}};
await assert.rejects(readVerifiedModelChunks(wrong,base,()=>{},{fetcher:ok,storage,useCache:false}),/rebuilt brain sha256 mismatch/);
const denied={async open(){throw Error('quota');}};
const noCache=await readVerifiedModelChunks(man,base,()=>{},{fetcher:ok,storage:denied});
assert.equal(noCache.resumedChunks,0);assert.equal(noCache.cacheComplete,false);assert.deepEqual([...noCache.bytes],[...full]);
const denyWrite={async keys(){return ['zeref-verified-parts-v1']},async open(){return {async keys(){return []},async match(){return undefined},async put(){throw Error('quota')}}}};
const partialFailure=await readVerifiedModelChunks(man,base,()=>{},{fetcher:ok,storage:denyWrite});assert.equal(partialFailure.cacheComplete,false);assert.equal(partialFailure.downloadedChunks,3);
console.log('Verified model chunk stream/resume: exact 3-part SHA, interrupted retry, corrupt cache rejection, abort, manifest bounds and cache isolation PASS');
