// Verified resumable byte chunks for the existing single-resident ONNX loader.
// This does not page executable transformer layers or change tensor order.
const PART_CACHE='zeref-verified-parts-v1';
const HEX=/^[0-9a-f]{64}$/;
// Small independent storage pages avoid a model-release chunk becoming a
// large CacheStorage entry. The original release SHA remains authoritative.
const STORAGE_PAGE_BYTES=4*1024*1024;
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
const pageKey=(key,index)=>key+'&page='+index;
function pagePlan(ch,key){
  if(ch.bytes<=STORAGE_PAGE_BYTES)return [{key,offset:0,bytes:ch.bytes}];
  const out=[];
  for(let offset=0,index=0;offset<ch.bytes;offset+=STORAGE_PAGE_BYTES,index++)out.push({key:pageKey(key,index),offset,bytes:Math.min(STORAGE_PAGE_BYTES,ch.bytes-offset)});
  return out;
}
async function storedPartBytes(cache,ch,key){
  const hit=await cache.match(key); // Existing complete release-chunk entry remains supported.
  if(hit&&Number(hit.headers?.get('content-length'))===ch.bytes)return ch.bytes;
  if(ch.bytes<=STORAGE_PAGE_BYTES)return 0;
  let n=0;
  for(const page of pagePlan(ch,key)){
    const saved=await cache.match(page.key);
    if(saved&&Number(saved.headers?.get('content-length'))===page.bytes)n+=page.bytes;
  }
  return n;
}
async function removePart(cache,ch,key){
  for(const page of pagePlan(ch,key)){try{await cache.delete(page.key);}catch{}}
  try{await cache.delete(key);}catch{}
}
async function readPart(cache,ch,key,view,signal){
  const hit=await cache.match(key);
  if(hit){await fill(hit,view,signal,()=>{});return {whole:true,reusedBytes:ch.bytes,missing:[]};}
  const missing=[],present=[];let reusedBytes=0;
  for(const page of pagePlan(ch,key)){
    const saved=await cache.match(page.key);
    if(!saved){missing.push(page);continue;}
    try{
      await fill(saved,view.subarray(page.offset,page.offset+page.bytes),signal,()=>{});
      present.push({...page,sha256:await hashBytes(view.subarray(page.offset,page.offset+page.bytes))});
      reusedBytes+=page.bytes;
    }catch(e){stopped(signal);try{await cache.delete(page.key);}catch{}missing.push(page);}
  }
  return {whole:missing.length===0,reusedBytes,missing,present};
}
// Adjacent missing pages are a single HTTP range, not one request per page.
// Only exact HTTP 206 geometry is accepted. If the server ignores Range,
// its HTTP 200 body supplies the whole chunk, still verified by the manifest.
function missingRuns(pages){
  const runs=[];
  for(const p of pages){
    const last=runs.at(-1);
    if(last&&last.offset+last.bytes===p.offset){last.bytes+=p.bytes;last.pages.push(p);}
    else runs.push({offset:p.offset,bytes:p.bytes,pages:[p]});
  }
  return runs;
}
async function rangedPart(ch,root,view,missing,fetcher,signal,onBytes,stats){
  let full=false;const runs=missingRuns(missing);
  for(const r of runs){
    const first=r.offset,last=r.offset+r.bytes-1;
    const url=new URL(ch.file,root);
    // Avoid shared intermediary caches returning an earlier different range
    // under the same URL. The public digest and offsets are not credentials.
    url.searchParams.set('zeref-range',first+'-'+last);
    url.searchParams.set('sha256',ch.sha256);
    stats.rangeAttempts++;
    let response;
    try{response=await fetcher(url,{cache:'no-store',signal:signal||undefined,headers:{Range:'bytes='+first+'-'+last}});}catch(e){stopped(signal);throw Object.assign(Error('range network failure'),{rangeFault:'Network'});}
    if(response.status===200){
      await fill(response,view,signal,onBytes);stats.networkBytes+=ch.bytes;full=true;break;
    }
    if(response.status!==206||response.headers?.get('content-range')!=='bytes '+first+'-'+last+'/'+ch.bytes){
      try{await response.body?.cancel();}catch{}
      throw Object.assign(Error('model range geometry mismatch'),{rangeFault:response.status!==206?'HTTP_'+(Number.isInteger(response.status)?response.status:'unknown'):'RangeGeometry'});
    }
    try{await fill(response,view.subarray(first,last+1),signal,n=>onBytes(first+n));}catch(e){stopped(signal);throw Object.assign(Error('range payload failed'),{rangeFault:'RangeSizeOrRead'});}
    stats.networkBytes+=r.bytes;stats.rangeRequests++;
  }
  return full;
}
async function savePart(cache,ch,key,view,signal,stats,pages=pagePlan(ch,key)){
  for(const page of pages){
    stopped(signal);
    try{
      await cache.put(page.key,new Response(view.subarray(page.offset,page.offset+page.bytes),{headers:{'Content-Type':'application/octet-stream','Content-Length':String(page.bytes)}}));
      stats.savedPages++;stats.writtenBytes+=page.bytes;
    }catch(e){
      stats.failedPages++;
      // Report only the standard error category, never exception text/URLs.
      const name=String(e?.name||'Error');
      const category=['QuotaExceededError','SecurityError','NotAllowedError','TypeError','AbortError'].includes(name)?name:'Error';
      stats.failures[category]=(stats.failures[category]||0)+1;
    }
  }
}
const belongs=(url,base,model)=>{try{const u=new URL(url);return u.origin===base.origin&&u.pathname===new URL('verified-part',base).pathname&&u.searchParams.get('model')===model;}catch{return false;}};
async function partCache(base,model,storage,keepModels=[]){
  if(!storage)return null;
  try{
    const cache=await storage.open(PART_CACHE);
    // Keep the exact current graph family. Normal and split paths have independent
    // bounded disk caches, never resident sessions. A split graph must not evict its siblings.
    const keep=[model,...keepModels];
    const path=new URL('verified-part',base).pathname;
    for(const req of await cache.keys()){
      const u=new URL(req.url);
      if(u.origin===base.origin&&u.pathname===path&&!keep.some(sha=>belongs(req.url,base,sha)))await cache.delete(req);
    }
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
      bytes+=await storedPartBytes(cache,ch,partKey(root,spec.sha256,i,ch));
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
  useCache=true,signal=null,fetcher=globalThis.fetch,storage=globalThis.caches,keepModels=[],
}={}){
  stopped(signal);const spec=validateChunkManifest(man),root=new URL(base);
  if(!Array.isArray(keepModels)||keepModels.length>3||keepModels.some(x=>!HEX.test(x)))throw Error('invalid model cache family');
  const cache=useCache?await partCache(root,spec.sha256,storage,keepModels):null;
  stopped(signal);const bytes=new Uint8Array(spec.bytes);let off=0,resumedChunks=0,downloadedChunks=0;
  const cacheStats={storagePageBytes:STORAGE_PAGE_BYTES,opened:!!cache,savedPages:0,writtenBytes:0,failedPages:0,failures:{},networkBytes:0,reusedBytes:0,rangeRequests:0,rangeAttempts:0,rangeFallbacks:0,rangeFaults:{}};
  for(const [i,ch] of spec.chunks.entries()){
    stopped(signal);const view=bytes.subarray(off,off+ch.bytes),key=partKey(root,spec.sha256,i,ch);
    let restored=false,partial=null;
    if(cache){
      try{
        partial=await readPart(cache,ch,key,view,signal);
        if(partial.whole){
          stopped(signal);
          if(await hashBytes(view)!==ch.sha256)throw Error('saved model part digest mismatch');
          restored=true;resumedChunks++;cacheStats.reusedBytes+=ch.bytes;
          onProgress({phase:'verified saved model part',loaded:off+ch.bytes,total:spec.bytes,resumedChunks,downloadedChunks});
        }
      }catch(e){
        stopped(signal);await removePart(cache,ch,key);partial=null;
      }
    }
    if(!restored){
      const progress=got=>onProgress({phase:'downloading',loaded:off+got,total:spec.bytes,resumedChunks,downloadedChunks});
      let rangeComplete=false,usedRange=false;
      // Incomplete pages are never trusted individually as a model. Fetch
      // only missing ranges and authenticate the complete release chunk.
      // If any cached page was corrupt, discard the mixture and obtain the
      // whole authoritative chunk once. No counterfactual model execution.
      if(partial&&partial.reusedBytes>0&&partial.missing.length){
        try{
          const gotFull=await rangedPart(ch,root,view,partial.missing,fetcher,signal,progress,cacheStats);
          stopped(signal);
          if(await hashBytes(view)!==ch.sha256)throw Object.assign(Error('mixed range digest mismatch'),{rangeFault:'RangeDigest'});
          rangeComplete=true;usedRange=!gotFull;
          if(usedRange)cacheStats.reusedBytes+=partial.reusedBytes;
        }catch(e){
          stopped(signal);cacheStats.rangeFallbacks++;const fault=e?.rangeFault||'FullRangeRead';cacheStats.rangeFaults[fault]=(cacheStats.rangeFaults[fault]||0)+1;
        }
      }
      if(!rangeComplete){
        const r=await fetcher(new URL(ch.file,root),{cache:'no-cache',signal:signal||undefined});
        await fill(r,view,signal,progress);cacheStats.networkBytes+=ch.bytes;
        stopped(signal);if(await hashBytes(view)!==ch.sha256)throw Error(ch.file+' failed its sha256 check');
      }
      downloadedChunks++;
      // Write just missing pages after a verified successful range fill;
      // previously saved pages are not rewritten when quota is tight.
      if(cache){
        let write=pagePlan(ch,key);
        if(usedRange)write=partial.missing;
        else if(partial?.present?.length){
          // The full authoritative chunk has now passed SHA. Compare each
          // saved page's prior digest, and preserve the correct pages even
          // when the network range protocol was unavailable.
          const good=new Set();
          for(const p of partial.present){
            if(await hashBytes(view.subarray(p.offset,p.offset+p.bytes))===p.sha256)good.add(p.key);
          }
          write=write.filter(p=>!good.has(p.key));
        }
        await savePart(cache,ch,key,view,signal,cacheStats,write);
      }
    }
    off+=ch.bytes;await new Promise(resolve=>setTimeout(resolve,0));
  }
  stopped(signal);if(off!==spec.bytes)throw Error('rebuilt brain size mismatch');
  onProgress({phase:'checking sha256',loaded:off,total:spec.bytes,resumedChunks,downloadedChunks});
  if(await hashBytes(bytes)!==spec.sha256)throw Error('rebuilt brain sha256 mismatch');
  // Keep the verified parts as the sole new persistent representation. A
  // second full-file Response doubles storage and temporarily copies weights.
  onProgress({phase:'checking saved storage pages',loaded:off,total:spec.bytes,resumedChunks,downloadedChunks});
  // Cache presence is optional; a stalled browser cache must not hold a verified graph hostage.
  let readbackTimer;
  const savedBytes=useCache?await Promise.race([
    cachedVerifiedPartBytes(man,root,storage),
    new Promise(resolve=>{readbackTimer=setTimeout(()=>{cacheStats.readbackTimedOut=true;resolve(0);},15000);}),
  ]).finally(()=>clearTimeout(readbackTimer)):0;
  const cacheComplete=useCache&&savedBytes===spec.bytes;
  cacheStats.savedBytes=savedBytes;
  stopped(signal);return {bytes,buf:bytes,blob:null,from:downloadedChunks===0?'cache':'download',resumedChunks,downloadedChunks,cacheComplete,cacheStats};
}
