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

// Live cloud-browser observed only the 17.5 MB final release chunk resume;
// four 47.2 MB entries did not persist. Model an entry ceiling (not a claim
// that this is the actual browser's quota) and prove bounded paging recovers.
const largeData=[new Uint8Array(11*1024*1024),new Uint8Array(6*1024*1024)];
largeData[0].fill(1);largeData[1].fill(2);
const all=new Uint8Array(largeData[0].length+largeData[1].length);all.set(largeData[0]);all.set(largeData[1],largeData[0].length);
const large={onnx:{bytes:all.length,sha256:hash(all),chunks:largeData.map((b,i)=>({file:'large'+i,bytes:b.length,sha256:hash(b)}))}};
const pageStore=new Map();let pageWrites=0,network=0;
const limited={async keys(){return ['zeref-verified-parts-v1'];},async open(){return {async keys(){return [...pageStore.keys()].map(url=>({url}));},async match(k){let v=pageStore.get(k);return v?new Response(v,{headers:{'content-length':String(v.length)}}):undefined;},async put(k,r){let v=new Uint8Array(await r.arrayBuffer());if(v.length>5*1024*1024)throw new DOMException('entry too large','QuotaExceededError');pageWrites++;pageStore.set(k,v);},async delete(k){return pageStore.delete(typeof k==='string'?k:k.url);}};}};
const fetchLarge=async u=>{network++;return new Response(largeData[u.pathname.endsWith('large0')?0:1]);};
let firstLoad=await readVerifiedModelChunks(large,base,()=>{},{fetcher:fetchLarge,storage:limited});
assert.equal(firstLoad.cacheStats.savedPages,5);assert.equal(firstLoad.cacheStats.failedPages,0);
assert.equal(firstLoad.cacheStats.savedBytes,all.length);assert.equal(firstLoad.cacheComplete,true);assert.equal(network,2);assert.equal(pageWrites,5);
let secondLoad=await readVerifiedModelChunks(large,base,()=>{},{fetcher:fetchLarge,storage:limited});
assert.equal(secondLoad.resumedChunks,2);assert.equal(secondLoad.downloadedChunks,0);assert.equal(network,2);assert.equal(hash(secondLoad.bytes),hash(all));
let corruptPage=[...pageStore.keys()].find(x=>x.includes('part=0')&&x.includes('page=1'));
pageStore.get(corruptPage)[0]^=1;
let repairedPaged=await readVerifiedModelChunks(large,base,()=>{},{fetcher:fetchLarge,storage:limited});
assert.equal(repairedPaged.resumedChunks,1);assert.equal(repairedPaged.downloadedChunks,1);assert.equal(hash(repairedPaged.bytes),hash(all));
assert.ok(partialFailure.cacheStats.failedPages===3&&partialFailure.cacheStats.failures.Error===3);
console.log('Bounded storage pages: entry-ceiling fixture, zero-fetch warm load and corrupt page fail-closed PASS');

// Real Pages returned HTTP 206 with exact Content-Range for a public ONNX
// part. Reuse partial 4 MiB cache pages even if a whole part did not fit.
const missing=[...pageStore.keys()].find(x=>x.includes('part=0')&&x.includes('page=1'));
pageStore.delete(missing);
let rangeCalls=[];
const rangeFetcher=async(u,init)=>{
  const idx=u.pathname.endsWith('large0')?0:1,src=largeData[idx];
  if(!init.headers?.Range){rangeCalls.push('full');return new Response(src);}
  const [,lo,hi]=init.headers.Range.match(/bytes=(\d+)-(\d+)/).map(Number);
  rangeCalls.push([idx,lo,hi]);
  return new Response(src.slice(lo,hi+1),{status:206,headers:{'Content-Range':'bytes '+lo+'-'+hi+'/'+src.length}});
};
const mixed=await readVerifiedModelChunks(large,base,()=>{},{fetcher:rangeFetcher,storage:limited});
assert.deepEqual(rangeCalls,[[0,4*1024*1024,8*1024*1024-1]]);
assert.equal(mixed.cacheStats.networkBytes,4*1024*1024);assert.equal(mixed.cacheStats.reusedBytes,all.length-4*1024*1024);
assert.equal(mixed.cacheStats.rangeRequests,1);assert.equal(mixed.cacheComplete,true);assert.equal(hash(mixed.bytes),hash(all));
const wrongKey=[...pageStore.keys()].find(x=>x.includes('part=0')&&x.includes('page=0'));
pageStore.get(wrongKey)[0]^=1;pageStore.delete(missing);rangeCalls=[];
const repairedMixed=await readVerifiedModelChunks(large,base,()=>{},{fetcher:rangeFetcher,storage:limited});
assert.equal(repairedMixed.cacheStats.rangeFallbacks,1);
assert.equal(rangeCalls.at(-1),'full');assert.equal(hash(repairedMixed.bytes),hash(all));
pageStore.delete(missing);rangeCalls=[];
const noRange=await readVerifiedModelChunks(large,base,()=>{},{fetcher:async(u,init)=>{rangeCalls.push(init.headers?.Range||'full');return new Response(largeData[u.pathname.endsWith('large0')?0:1]);},storage:limited});
assert.equal(rangeCalls.length,1);assert.equal(noRange.cacheStats.networkBytes,largeData[0].length);assert.equal(hash(noRange.bytes),hash(all));
console.log('Partial cache exact-range reuse, mixed corruption full fallback, Range-ignored full response PASS');
// Invalid intermediary range geometry must not evict/rewrite correct
// pages under a tight total quota; distinct query isolates range identities.
pageStore.delete(missing);
const previousWrites=pageWrites;let attemptedURL=null;
const invalidGeometry=await readVerifiedModelChunks(large,base,()=>{},{fetcher:async(u,init)=>{
  if(init.headers?.Range){
    attemptedURL=u;
    return new Response(new Uint8Array(1),{status:206,headers:{'Content-Range':'bytes 0-0/1'}});
  }
  return new Response(largeData[u.pathname.endsWith('large0')?0:1]);
},storage:limited});
assert.equal(attemptedURL.searchParams.get('zeref-range'),'4194304-8388607');
assert.equal(attemptedURL.searchParams.get('sha256'),large.onnx.chunks[0].sha256);
assert.equal(invalidGeometry.cacheStats.rangeAttempts,1);
assert.equal(invalidGeometry.cacheStats.rangeFaults.RangeGeometry,1);
assert.equal(invalidGeometry.cacheStats.rangeFallbacks,1);
assert.equal(pageWrites-previousWrites,1); // good existing pages preserved
assert.equal(hash(invalidGeometry.bytes),hash(all));
console.log('Range-specific URLs and exact fallback cache retention PASS');

// Split graph siblings share a bounded family, with canonical cache independent.
const familyBase=new URL('hf-split/',base);
const family=[new Uint8Array([21]),new Uint8Array([22,23]),new Uint8Array([24,25,26])].map((bytes,i)=>({bytes,man:{onnx:{bytes:bytes.length,sha256:hash(bytes),chunks:[{file:'hf'+i,bytes:bytes.length,sha256:hash(bytes)}]}}}));
const keepModels=family.map(g=>g.man.onnx.sha256);let familyFetches=0;
const canon=await readVerifiedModelChunks(man,base,()=>{},{fetcher:ok,storage});assert.equal(canon.cacheComplete,true);
for(const f of family)await readVerifiedModelChunks(f.man,familyBase,()=>{},{storage,keepModels,fetcher:async()=>{familyFetches++;return new Response(f.bytes);}});
assert.equal(familyFetches,3);assert.equal(await cachedVerifiedPartBytes(man,base,storage),full.length);
for(const f of family){assert.equal(await cachedVerifiedPartBytes(f.man,familyBase,storage),f.bytes.length);const r=await readVerifiedModelChunks(f.man,familyBase,()=>{},{storage,keepModels,fetcher:async()=>{familyFetches++;return new Response(f.bytes);}});assert.equal(r.from,'cache');assert.equal(r.cacheComplete,true);}
assert.equal(familyFetches,3);await readVerifiedModelChunks(man,base,()=>{},{fetcher:ok,storage});
for(const f of family)assert.equal(await cachedVerifiedPartBytes(f.man,familyBase,storage),f.bytes.length);
const next=family[0];await readVerifiedModelChunks(next.man,familyBase,()=>{},{storage,keepModels:[next.man.onnx.sha256],fetcher:async()=>new Response(next.bytes)});
assert.equal(await cachedVerifiedPartBytes(family[1].man,familyBase,storage),0);assert.equal(await cachedVerifiedPartBytes(man,base,storage),full.length);
console.log('HF cache family: all 3 graphs warm, no sibling eviction or native-cache deletion; stale split graph removed PASS');
