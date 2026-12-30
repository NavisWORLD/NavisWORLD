// Verified resumable byte chunks for the existing single-resident ONNX loader.
// This does not page executable transformer layers or change tensor order.
const PART_CACHE='zeref-verified-parts-v1';
const HEX=/^[0-9a-f]{64}$/;
export function validateChunkManifest(man){
  const spec=man?.onnx,chunks=spec?.chunks;
  if(!Number.isSafeInteger(spec?.bytes)||spec.bytes<=0||!HEX.test(spec?.sha256||'')
    ||!Array.isArray(chunks)||!chunks.length||chunks.length>4096)throw Error('invalid model chunk manifest');
  let total=0;const names=new Set();
  for(const ch of chunks){
    if(typeof ch?.file!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(ch.file)||names.has(ch.file)
      ||!Number.isSafeInteger(ch.bytes)||ch.bytes<=0||!HEX.test(ch.sha256||''))throw Error('invalid model chunk entry');
    names.add(ch.file);total+=ch.bytes;
    if(!Number.isSafeInteger(total)||total>spec.bytes)throw Error('model chunk length exceeds declared total');
  }
  if(total!==spec.bytes)throw Error('model chunk lengths do not match declared total');
  return spec;
}
export async function hashBytes(bytes){
  const digest=new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',bytes));
  return Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('');
}
const stopped=signal=>{if(signal?.aborted)throw Error('Stopped before model verification');};
const partKey=(base,model,index,ch)=>new URL('verified-part?model='+model+'&part='+index+'&sha256='+ch.sha256,base).href;
const belongs=(url,base,model)=>{try{const u=new URL(url);return u.origin===base.origin&&u.pathname===new URL('verified-part',base).pathname&&u.searchParams.get('model')===model;}catch{return false;}};
async function partCache(base,model,storage){
  if(!storage)return null;
  try{
    const cache=await storage.open(PART_CACHE);
    for(const req of await cache.keys())if(!belongs(req.url,base,model))await cache.delete(req);
    return cache;
  }catch{return null;}
}
// Header-only storage estimate for admission; not verification. The actual
// loader rehashes all bytes before using any cached part.
export async function cachedVerifiedPartBytes(man,base,storage=globalThis.caches){
  try{
    const spec=validateChunkManifest(man);
    if(!storage||!(await storage.keys()).includes(PART_CACHE))return 0;
    const cache=await storage.open(PART_CACHE),root=new URL(base);let bytes=0;
    for(const [i,ch] of spec.chunks.entries()){
      const hit=await cache.match(partKey(root,spec.sha256,i,ch));
      if(hit&&Number(hit.headers?.get('content-length'))===ch.bytes)bytes+=ch.bytes;
    }
    return bytes;
  }catch{return 0;}
}
export async function dropVerifiedParts(man,base,storage=globalThis.caches){
  if(!storage||!HEX.test(man?.onnx?.sha256||''))return;
  try{
    if(!(await storage.keys()).includes(PART_CACHE))return;
    const cache=await storage.open(PART_CACHE);
    for(const req of await cache.keys())if(belongs(req.url,base,man.onnx.sha256))await cache.delete(req);
  }catch{/* denied storage must not prevent loading verified weights */}
}
async function fill(response,view,signal,onBytes){
  stopped(signal);if(!response?.ok)throw Error('model part HTTP '+(response?.status??'unavailable'));
  let got=0;
  if(response.body&&typeof response.body.getReader==='function'){
    const reader=response.body.getReader();
    try{
      for(;;){
        stopped(signal);const {done,value}=await reader.read();if(done)break;
        stopped(signal);if(!value||got+value.byteLength>view.byteLength)throw Error('model part size mismatch');
        view.set(value,got);got+=value.byteLength;onBytes(got);
      }
    }finally{try{await reader.cancel();}catch{}}
  }else{
    const part=new Uint8Array(await response.arrayBuffer());stopped(signal);
    if(part.byteLength!==view.byteLength)throw Error('model part size mismatch');
    view.set(part);got=part.byteLength;onBytes(got);
  }
  if(got!==view.byteLength)throw Error('model part size mismatch');
}
// Each part is copied into its declared slice of exactly one preallocated
// aggregate buffer. No separate full model or second session is allocated.
// Partial cache entries are optional, exact SHA-scoped and always rehashed.
export async function readVerifiedModelChunks(man,base,onProgress=()=>{},{
  useCache=true,signal=null,fetcher=globalThis.fetch,storage=globalThis.caches,
}={}){
  stopped(signal);const spec=validateChunkManifest(man),root=new URL(base);
  const cache=useCache?await partCache(root,spec.sha256,storage):null;
  stopped(signal);const bytes=new Uint8Array(spec.bytes);let off=0,resumedChunks=0,downloadedChunks=0;
  for(const [i,ch] of spec.chunks.entries()){
    stopped(signal);const view=bytes.subarray(off,off+ch.bytes),key=partKey(root,spec.sha256,i,ch);
    let restored=false;
    if(cache){
      try{
        const hit=await cache.match(key);
        if(hit){
          await fill(hit,view,signal,()=>{});
          stopped(signal);
          if(await hashBytes(view)!==ch.sha256)throw Error('saved model part digest mismatch');
          restored=true;resumedChunks++;
          onProgress({phase:'verified saved model part',loaded:off+ch.bytes,total:spec.bytes,resumedChunks,downloadedChunks});
        }
      }catch(e){
        stopped(signal);try{await cache.delete(key);}catch{}
      }
    }
    if(!restored){
      const r=await fetcher(new URL(ch.file,root),{cache:'no-cache',signal:signal||undefined});
      await fill(r,view,signal,got=>onProgress({phase:'downloading',loaded:off+got,total:spec.bytes,resumedChunks,downloadedChunks}));
      stopped(signal);if(await hashBytes(view)!==ch.sha256)throw Error(ch.file+' failed its sha256 check');
      downloadedChunks++;
      // Save only fully verified parts. Abort or quota errors do not mark
      // an unverified part usable; previously completed parts remain reusable.
      if(cache){try{await cache.put(key,new Response(view,{headers:{'Content-Type':'application/octet-stream','Content-Length':String(view.byteLength)}}));}catch{}}
    }
    off+=ch.bytes;await new Promise(resolve=>setTimeout(resolve,0));
  }
  stopped(signal);if(off!==spec.bytes)throw Error('rebuilt brain size mismatch');
  onProgress({phase:'checking sha256',loaded:off,total:spec.bytes,resumedChunks,downloadedChunks});
  if(await hashBytes(bytes)!==spec.sha256)throw Error('rebuilt brain sha256 mismatch');
  // Keep the verified parts as the sole new persistent representation. A
  // second full-file Response doubles storage and temporarily copies weights.
  const cacheComplete=useCache&&await cachedVerifiedPartBytes(man,root,storage)===spec.bytes;
  stopped(signal);return {bytes,buf:bytes,blob:null,from:downloadedChunks===0?'cache':'download',resumedChunks,downloadedChunks,cacheComplete};
}
