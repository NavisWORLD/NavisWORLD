import {cachedVerifiedPartBytes} from './zeref-brain/verified-model-chunks.mjs?v=parts-only1-pages1-range1';
// Browser model admission. Quota is origin quota, deviceMemory is coarse,
// and neither Safari nor WebGPU exposes free RAM/thermal pressure. Unknown
// inputs remain unknown; the conservative cap is a policy, not measured RAM.
export const MIB = 1048576;
export const DEVICE_HOST_KEY='zeref-device-compute-v1';
export function deviceHostConsent(storage){
 try{if(globalThis.window?.__zerefDeviceHelpRevoked===true)return false;if(storage===undefined)storage=globalThis.localStorage;return JSON.parse(storage?.getItem(DEVICE_HOST_KEY)||'null')?.enabled===true;}catch{return false;}
}
const valid = x => typeof x === 'number' && Number.isFinite(x) && x >= 0;
export function deviceBudget({isIOS=false,smallScreen=false,deviceMemory=null,jsHeapLimit=null,jsHeapUsed=null,hostConsent=false}={}) {
  const mobile = isIOS || smallScreen;
  // Default cap protects an unknown phone. The larger cap exists only
  // behind the explicit device-help consent in Settings (whole device
  // helping: CPU, GPU, storage, RAM), still one model resident, pinned
  // brain unloaded first, abort any time, safe mode after a crash.
  let budget = isIOS ? (hostConsent ? 900 : 450) : mobile ? (hostConsent ? 1000 : 550) : 1600;
  if(valid(deviceMemory) && deviceMemory>0) budget=Math.min(mobile?budget:4096,Math.floor(deviceMemory*1024*.25));
  if(valid(jsHeapLimit)&&valid(jsHeapUsed))
    budget=Math.min(budget,Math.max(0,Math.floor((jsHeapLimit-jsHeapUsed)/MIB)));
  return Math.max(0,budget);
}
// Exact KV formula from a published, validated model config (float32 upper
// estimate). Unknown architecture uses the prior conservative reserve.
export function helperKVEstimate(config,contextTokens,replyTokens=48){
 const c=config||{},layers=c.num_hidden_layers??c.n_layer,heads=c.num_attention_heads??c.n_head;
 const kvHeads=c.num_key_value_heads??heads,hidden=c.hidden_size??c.n_embd;
 const dim=c.head_dim??(Number.isFinite(hidden)&&Number.isFinite(heads)?hidden/heads:null);
 if(![layers,heads,kvHeads,dim].every(v=>Number.isInteger(v)&&v>0&&v<=4096)||kvHeads>heads)return null;
 return Math.max(16,Math.ceil(2*layers*kvHeads*dim*(contextTokens+replyTokens)*4/MIB));
}
export function planModelPreflight(input={}) {
  const kind=input.kind==='pinned'?'pinned':'helper';
  const bytes=valid(input.modelBytes)&&input.modelBytes>0?input.modelBytes:null;
  const cached=valid(input.cachedBytes)&&bytes!==null?Math.min(input.cachedBytes,bytes):0;
  const missing=bytes===null?null:bytes-cached;
  const storageAvailable=valid(input.quota)&&valid(input.usage)&&input.quota>=input.usage?input.quota-input.usage:null;
  const mobile=input.isIOS===true||input.smallScreen===true;
  const budgetMB=deviceBudget(input);
  // Bound the maximum build phase, not just the quantized file size.
  // Lean sequencing is the contract that makes one extra copy honest:
  // pinned brain unloaded and awaited first, one model resident, stale
  // saved copies evicted, download streamed to cache with progress and
  // cancel. Peak then holds the file buffer plus the session weights:
  // two copies total, never three. The old helper plan counted three
  // copies (weights plus two build copies) against a 450 MB cap, which
  // refused chat helpers on iPhone while the card contradicted admission. One formula now feeds card and admission.
  const weightsMB=bytes===null?null:Math.ceil(bytes/MIB);
  const contextTokens=kind==='pinned'?Math.min(512,Math.max(1,input.contextTokens||448)):Math.min(mobile?512:2048,Math.max(1,input.contextTokens||512));
  const kvMB=kind==='pinned'
    ? Math.ceil((2*46*4*64*(contextTokens+64)*4+54*(contextTokens+64)*4)/MIB)
    : (helperKVEstimate(input.architecture,contextTokens,mobile?48:96)??(mobile?64:128));
  const parts={weightsMB,buildCopiesMB:weightsMB,
    kvMB,tokenizerMB:12,runtimeMB:56,domReceiptsMB:40,headroomMB:32,
    // Previous and next ORT KV outputs overlap until session.run returns.
    nextKvMB:kind==='pinned'?kvMB:0, activationsMB:kind==='pinned'?16:0};
  const peakMB=weightsMB===null?null:Object.values(parts).reduce((a,b)=>a+b,0);
  const reserve=missing===null?null:missing>0?Math.ceil(missing*1.25)+64*MIB:0;
  const why=[];
  if(input.device==='wasm' && input.wasmAvailable===false)why.push('WASM unavailable');
  if(input.hardwareConcurrency===0)why.push('No worker CPU available');
  if(bytes===null)why.push('Model size is not verified');
  const comfortMB=valid(input.comfortMB)&&input.comfortMB>0?Math.floor(input.comfortMB):input.isIOS?300:mobile?450:4096;
  if(peakMB!==null&&peakMB>budgetMB)why.push('Estimated peak '+peakMB+' MB is above this device budget '+budgetMB+' MB. Pick a smaller helper'+(mobile&&input.hostConsent!==true?', or turn on Use this device to help Zeref think in Settings for the larger device-help budget':'')+'. Zeref alone always works');
  if(reserve>0&&(storageAvailable===null||storageAvailable<reserve))why.push(storageAvailable===null?'Storage quota unavailable for a new download':'Not enough reported storage for download and verification');
  if(input.saveData===true&&missing>0)why.push('Data saver is on');
  if(valid(input.batteryLevel)&&input.batteryLevel<=.15&&input.charging===false)why.push('Battery is low; plug in first');
  if(input.device==='webgpu'){
    if(!valid(input.gpuMaxBuffer)||!valid(input.gpuMaxStorageBinding)||!valid(input.largestFileBytes))why.push('WebGPU buffer limits or model file size unavailable');
    else if(input.largestFileBytes>Math.min(input.gpuMaxBuffer,input.gpuMaxStorageBinding))why.push('Model file exceeds conservative WebGPU buffer limit');
  }
  if(kind==='helper'&&input.safeMode===true&&input.allowSmallHelper!==true)why.push('Crash recovery: Zeref only until you choose a smaller helper');
  if(kind==='helper'&&input.safeMode===true&&bytes!==null&&bytes>75*MIB)why.push('Crash recovery permits only a very small helper');
  return Object.freeze({schema:'zeref-model-preflight/v1',allowed:why.length===0,status:why.length?'too big / unavailable':peakMB<=Math.min(comfortMB,budgetMB)?'fits':'tight',comfortMB,hostConsent:input.hostConsent===true,
    reason:why.join('; '),kind,modelBytes:bytes,cachedBytes:cached,downloadBytes:missing,storageAvailable,reserveBytes:reserve,
    budgetMB,peakMB,parts,contextTokens,
    peakBasis:'MiB estimate, not resident RAM. Build copy also covers hashing. Helper dequantization and activations are runtime dependent.',
    dequantizationMB:kind==='pinned'?0:null,actualResidentMB:null,threads:1,hardwareConcurrency:valid(input.hardwareConcurrency)?input.hardwareConcurrency:null,kvBasis:kind==='pinned'?'pinned manifest geometry':helperKVEstimate(input.architecture,contextTokens,mobile?48:96)!==null?'published configuration, float32 estimate':'conservative reserve; architecture unavailable',
    deviceMemory:valid(input.deviceMemory)?input.deviceMemory:null,wasmMemory:'estimated, not measured',thermal:'unavailable; stop if warm',
    gpuMaxBuffer:valid(input.gpuMaxBuffer)?input.gpuMaxBuffer:null,gpuMaxStorageBinding:valid(input.gpuMaxStorageBinding)?input.gpuMaxStorageBinding:null});
}
// Canonical peak estimate shared by the shelf card and admission, so
// the words on the card and the load decision can never disagree.
// weightsMB is the measured variant size; overhead is KV, tokenizer,
// runtime, page and headroom from the same parts planModelPreflight uses.
export function estimatePeakMBForWeights(weightsMB,{mobile=true,architecture=null,contextTokens=mobile?512:2048}={}){
  if(!valid(weightsMB)||weightsMB<=0)return Infinity;
  return Math.ceil(weightsMB)*2+(helperKVEstimate(architecture,contextTokens,mobile?48:96)??(mobile?64:128))+12+56+40+32;
}
export async function collectDeviceInputs({nav=globalThis.navigator,perf=globalThis.performance,wantGPU=false}={}){
  nav=nav||{};
  const isIOS=/iP(hone|ad|od)/.test(nav.userAgent||'')||(nav.platform==='MacIntel'&&(nav.maxTouchPoints||0)>1);
  const d={isIOS,smallScreen:typeof innerWidth==='number'&&innerWidth<768,deviceMemory:nav.deviceMemory,
    hardwareConcurrency:nav.hardwareConcurrency,saveData:nav.connection?.saveData===true,
    jsHeapLimit:perf?.memory?.jsHeapSizeLimit,jsHeapUsed:perf?.memory?.usedJSHeapSize};
  const bounded=(p)=>Promise.race([Promise.resolve(p),new Promise(r=>setTimeout(()=>r(null),1500))]);
  try{const e=await bounded(nav.storage?.estimate?.());if(e){d.quota=e.quota;d.usage=e.usage}}catch{}
  try{const b=await bounded(nav.getBattery?.());if(b){d.batteryLevel=b.level;d.charging=b.charging}}catch{}
  if(wantGPU)try{const a=await bounded(nav.gpu?.requestAdapter?.());if(a){d.gpuMaxBuffer=a.limits.maxBufferSize;d.gpuMaxStorageBinding=a.limits.maxStorageBufferBindingSize}}catch{}
  d.wasmAvailable=typeof WebAssembly==='object' && typeof WebAssembly.instantiate==='function';
  return d;
}
// Only use header-verified cache sizes. No full model read before admission.
export async function cachedPinnedBytes(man, base, storage=globalThis.caches){
  if(!storage||!man?.onnx?.sha256)return 0;
  try{
    if((await storage.keys()).includes('zeref-brain-v1')){
      const c=await storage.open('zeref-brain-v1'),key=new URL('zeref-step.onnx?sha256='+man.onnx.sha256,base).href;
      const hit=await c.match(key);
      if(hit&&Number(hit.headers.get('x-zeref-bytes'))===man.onnx.bytes)return man.onnx.bytes;
    }
  }catch{}
  return cachedVerifiedPartBytes(man,base,storage);
}
export async function cachedHelperBytes(modelId,files,storage=globalThis.caches){
  if(!storage||!/^([\w.-]+)\/([\w.-]+)$/.test(modelId)||!Array.isArray(files))return 0;
  try{
    if(!(await storage.keys()).includes('transformers-cache'))return 0;
    const c=await storage.open('transformers-cache');let bytes=0;
    for(const file of files){
      if(!valid(file?.bytes)||typeof file.path!=='string')continue;
      const url='https://huggingface.co/'+modelId+'/resolve/main/'+file.path.split('/').map(encodeURIComponent).join('/');
      const hit=await c.match(url);
      if(hit&&Number(hit.headers.get('content-length'))===file.bytes)bytes+=file.bytes;
    }
    return bytes;
  }catch{return 0}
}
export function preflightText(r){
  return r.status+' · peak estimate '+(r.peakMB??'unknown')+' MiB, comfort guide '+r.comfortMB+' MiB, budget '+r.budgetMB+' MiB'+(r.hostConsent?' with device help on':'')+' · download '+(r.downloadBytes===null?'unknown':Math.ceil(r.downloadBytes/MIB)+' MiB')+' · storage '+(r.storageAvailable===null?'unknown':Math.floor(r.storageAvailable/MIB)+' MiB free in origin quota')+(r.reason?' · '+r.reason:'')+'.';
}

// Delete stale saved model copies and report what went, in plain
// counts. Stale means old pinned brain copies that are not the current
// checkpoint, whole old brain caches, and teacher copies for models
// other than the one about to load (or all teacher copies when the
// caller asks, before a pinned download that needs the space). Sizes
// come from saved headers only; a missing size stays unknown and is
// never guessed. The current brain copy and the chosen teacher copy
// are never deleted here. Saved copies quietly eating the space and
// quota a new load needs was part of the iPhone load crash.
export async function evictStaleModelCaches(opts={}){
  const cachesImpl=opts.cachesImpl||(typeof caches!=='undefined'?caches:null);
  const receipt={deletedEntries:0,deletedCaches:0,freedBytesKnown:0,unknownSizes:0};
  if(!cachesImpl||typeof cachesImpl.keys!=='function')return receipt;
  const keepBrainSha=opts.keepBrainSha||null;
  const keepTeacherId=opts.keepTeacherId||null;
  const teacherMode=opts.teacherMode||'others'; // others, all, none
  const sizeOf=async(cache,req)=>{
    try{
      const hit=await cache.match(req);
      const len=hit&&hit.headers&&typeof hit.headers.get==='function'
        ?Number(hit.headers.get('content-length')||hit.headers.get('x-zeref-bytes')):NaN;
      if(Number.isFinite(len)&&len>0)receipt.freedBytesKnown+=len;
      else receipt.unknownSizes+=1;
    }catch{receipt.unknownSizes+=1}
  };
  try{
    for(const name of await cachesImpl.keys()){
      if(/zeref-brain/.test(name)&&name!=='zeref-brain-v1'){
        if(await cachesImpl.delete(name))receipt.deletedCaches+=1;
        continue;
      }
      if(name==='zeref-brain-v1'&&keepBrainSha){
        const cache=await cachesImpl.open(name);
        for(const req of await cache.keys()){
          if(!String(req.url||req).endsWith(keepBrainSha)){
            await sizeOf(cache,req);
            if(await cache.delete(req))receipt.deletedEntries+=1;
          }
        }
      }
      if(name==='zeref-verified-parts-v1'&&keepBrainSha){
        const cache=await cachesImpl.open(name);
        for(const req of await cache.keys()){
          let keep=false;try{keep=new URL(String(req.url||req)).searchParams.get('model')===keepBrainSha;}catch{}
          if(!keep){await sizeOf(cache,req);if(await cache.delete(req))receipt.deletedEntries+=1;}
        }
      }
      if(name==='transformers-cache'&&teacherMode!=='none'){
        const cache=await cachesImpl.open(name);
        for(const req of await cache.keys()){
          const url=String(req.url||req);
          const keep=teacherMode==='others'&&keepTeacherId
            &&(url.includes('/'+keepTeacherId+'/resolve/')||url.includes('/'+encodeURIComponent(keepTeacherId)+'/resolve/'));
          if(!keep){
            await sizeOf(cache,req);
            if(await cache.delete(req))receipt.deletedEntries+=1;
          }
        }
      }
    }
  }catch{/* cache cleanup is best effort; the load check still runs */}
  return receipt;
}
export function evictReceiptText(receipt){
  if(!receipt||(!receipt.deletedEntries&&!receipt.deletedCaches))return '';
  const freed=receipt.freedBytesKnown>0
    ?' about '+Math.round(receipt.freedBytesKnown/MIB)+' MB freed':'';
  return 'Cleaned old saved model copies from this device: '
    +receipt.deletedEntries+' saved pieces'
    +(receipt.deletedCaches?' and '+receipt.deletedCaches+' old saved sets':'')
    +freed+'. The current brain and the model you picked were kept.';
}
