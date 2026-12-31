// Own the entire native WASM lifetime. The page holds only small CPU
// tensors and handles to KV/state tensors, never an initialized WASM heap.
import * as ort from './ort/ort.wasm.min.mjs';
ort.env.wasm.wasmPaths=new URL('./ort/',import.meta.url).href;
ort.env.wasm.numThreads=1;
ort.env.wasm.proxy=false;
let session=null, next=1, split=null;
const held=new Map();
const retained=new Set(['nk','nv','ns','nfast']);
const drop=id=>{const t=held.get(id);held.delete(id);try{session?.dropCache?.(t)}catch{}try{t?.dispose()}catch{}};
self.onmessage=async({data:m})=>{
 if(m.kind==='drop'){drop(m.handle);return}
 const reply=(value,transfers=[])=>self.postMessage({id:m.id,value},transfers);
 try{
  if(m.kind==='init'){
   if(session||split)throw Error('Session already initialized');
   session=await ort.InferenceSession.create(m.bytes,m.options);
   reply({inputNames:session.inputNames,outputNames:session.outputNames});return;
  }
  if(m.kind==='split-begin'){
   if(session||split)throw Error('Session already initialized');
   const spec=m.spec,keys=['pass','post','pre'];
   const shadow=spec?.schema==='zeref-hf-split-worker-shadow/v1'&&spec.shadowOnly===true;
   const live=spec?.schema==='zeref-hf-split-worker/v1'&&spec.shadowOnly===false&&
      /^[0-9a-f]{64}$/.test(spec.proof_sha256||'')&&Number.isInteger(spec.training_steps)&&
      spec.release_tag===`zeref-hf-split-${spec.training_steps}-${String(spec.checkpoint_sha256||'').slice(0,12)}`;
   if((!shadow&&!live)||
      !/^[0-9a-f]{64}$/.test(spec.checkpoint_sha256||'')||!spec.graphs||
      Object.keys(spec.graphs).length!==3||keys.some(n=>!Number.isInteger(spec.graphs[n]?.bytes)||spec.graphs[n].bytes<1||spec.graphs[n].bytes>512*1024*1024||!/^[0-9a-f]{64}$/.test(spec.graphs[n].sha256||''))||
      !['hard','fixed','soft'].includes(spec.mode)||!Number.isInteger(spec.passes)||spec.passes<1||spec.passes>4||
      !Number.isFinite(spec.tau)||spec.tau<=0||spec.tau>1)
    throw Error('HF split shadow spec mismatch');
   split={spec,options:m.options,graphs:{},index:0};reply(true);return;
  }
  if(m.kind==='split-graph'){
   if(!split||session||m.name!==['pass','post','pre'][split.index])throw Error('HF split graph order');
   const expected=split.spec.graphs[m.name],buf=m.bytes;
   if(!(buf instanceof Uint8Array)||buf.byteLength!==expected.bytes)throw Error('HF split graph byte count');
   const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buf)),x=>x.toString(16).padStart(2,'0')).join('');
   if(digest!==expected.sha256)throw Error('HF split graph digest mismatch');
   split.graphs[m.name]=await ort.InferenceSession.create(buf,split.options);
   split.index++;reply(true);return;
  }
  if(m.kind==='split-complete'){
   if(!split||session||split.index!==3)throw Error('Incomplete HF split session');
   const {createHFSplitSession}=await import('./hf-split-session.mjs?v=1');
   session=createHFSplitSession(ort,split.graphs,split.spec);split=null;
   reply({inputNames:session.inputNames,outputNames:session.outputNames});return;
  }
  if(m.kind==='release'){
   for(const id of held.keys())drop(id);
   if(session)await session.release();
   else if(split)for(const graph of Object.values(split.graphs))await graph.release();
   session=null;split=null;reply(true);return;
  }
  if(m.kind!=='run'||!session)throw Error('No native session');
  const owned=[],feeds={},created=[];
  try{
   for(const [key,value] of Object.entries(m.feeds)){
    if(value.handle!==undefined){const t=held.get(value.handle);if(!t)throw Error('Unknown native tensor handle');feeds[key]=t}
    else {const t=new ort.Tensor(value.type,value.data,value.dims);owned.push(t);feeds[key]=t}
   }
   const out=await session.run(feeds), result={}, transfers=[];
   try{
    for(const [key,t] of Object.entries(out)){
     const item={type:t.type,dims:t.dims};
     if(retained.has(key)){item.handle=next++;held.set(item.handle,t);created.push(item.handle)}
     // Main loop uses these data values; large K/V/s remain inside worker.
     if(!retained.has(key)||key==='nfast'){item.data=t.data.slice();transfers.push(item.data.buffer)}
     result[key]=item;
    }
    reply(result,transfers);
   }catch(error){for(const id of created)drop(id);throw error}
   finally{for(const [key,t] of Object.entries(out))if(!retained.has(key)||!Object.values(result).some(v=>v.handle!==undefined&&held.get(v.handle)===t))try{t.dispose()}catch{}}
  }finally{for(const t of owned)try{t.dispose()}catch{}}
 }catch(error){self.postMessage({id:m.id,error:String(error?.message||error)})}
};

