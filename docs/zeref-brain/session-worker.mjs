// Own the entire native WASM lifetime. The page holds only small CPU
// tensors and handles to KV/state tensors, never an initialized WASM heap.
import * as ort from './ort/ort.wasm.min.mjs';
ort.env.wasm.wasmPaths=new URL('./ort/',import.meta.url).href;
ort.env.wasm.numThreads=1;
ort.env.wasm.proxy=false;
let session=null, next=1;
const held=new Map();
const retained=new Set(['nk','nv','ns','nfast']);
const drop=id=>{const t=held.get(id);held.delete(id);try{t?.dispose()}catch{}};
self.onmessage=async({data:m})=>{
 if(m.kind==='drop'){drop(m.handle);return}
 const reply=(value,transfers=[])=>self.postMessage({id:m.id,value},transfers);
 try{
  if(m.kind==='init'){
   if(session)throw Error('Session already initialized');
   session=await ort.InferenceSession.create(m.bytes,m.options);
   reply({inputNames:session.inputNames,outputNames:session.outputNames});return;
  }
  if(m.kind==='release'){
   for(const id of held.keys())drop(id);
   if(session)await session.release();session=null;reply(true);return;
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
