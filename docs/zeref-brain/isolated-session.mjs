// A dedicated worker makes session teardown a realm teardown, not just
// ORT release in a long-lived page whose WebAssembly.Memory cannot shrink.
export async function createIsolatedSession(bytes,options,{signal,workerFactory=()=>new Worker(new URL('./session-worker.mjs?v=hf-split-live1',import.meta.url),{type:'module'}),split=null}={}){
 const worker=workerFactory(), pending=new Map(), owner=Symbol('session');
 let next=1,closed=false,tail=Promise.resolve();
 const close=(reason)=>{if(closed)return;closed=true;worker.terminate();for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error(reason))}pending.clear()};
 const request=(kind,arg={},transfer=[])=>new Promise((resolve,reject)=>{
  if(closed){reject(Error('Native worker is closed'));return}
  const id=next++,timer=setTimeout(()=>close('Native worker timed out'),180000);
  pending.set(id,{resolve,reject,timer});
  try{worker.postMessage({id,kind,...arg},transfer)}catch(e){close(String(e?.message||e))}
 });
 worker.onmessage=({data:m})=>{const p=pending.get(m.id);if(!p)return;pending.delete(m.id);clearTimeout(p.timer);if(m.error)p.reject(Error(m.error));else p.resolve(m.value)};
 worker.onerror=()=>close('Native worker failed');worker.onmessageerror=()=>close('Native worker response could not be decoded');
 const aborted=()=>close('Native worker load stopped');
 signal?.addEventListener('abort',aborted,{once:true});
 let metadata;
 try{
  if(signal?.aborted)throw Error('Native worker load stopped');
  // modelBytes returns an exact preallocated buffer. A defensive copy
  // only if the caller supplied a slice, never detach unrelated storage.
  if(split){
    const {spec,loadGraph}=split;
    await request('split-begin',{spec,options});
    // Tiny pass/head first, native prefix last. Never hold all graph byte
    // buffers in the page; each verified chunk aggregate transfers once.
    for(const name of ['pass','post','pre']){
      if(signal?.aborted)throw Error('Native worker load stopped');
      const supplied=await loadGraph(name,signal);
      if(!(supplied instanceof Uint8Array))throw Error('HF split loader must return verified bytes');
      const input=supplied.byteOffset===0&&supplied.byteLength===supplied.buffer.byteLength?supplied:supplied.slice();
      await request('split-graph',{name,bytes:input},[input.buffer]);
    }
    metadata=await request('split-complete');
  }else{
    const input=bytes.byteOffset===0&&bytes.byteLength===bytes.buffer.byteLength?bytes:bytes.slice();
    metadata=await request('init',{bytes:input,options},[input.buffer]);
  }
 }catch(e){close('Native worker load failed');throw e}
 finally{signal?.removeEventListener('abort',aborted)}
 const tensor=v=>{
  if(v.handle===undefined)return {...v,dispose(){}};
  let disposed=false;
  return {...v,[owner]:true,dispose(){if(disposed)return;disposed=true;if(!closed)worker.postMessage({kind:'drop',handle:v.handle})}};
 };
 return {
  ...metadata,isolatedWorker:true,
  run(feeds){
   const task=async()=>{
    const encoded={};
    for(const [key,t] of Object.entries(feeds))encoded[key]=t[owner]?{handle:t.handle}:{type:t.type,dims:t.dims,data:t.data};
    const result=await request('run',{feeds:encoded});
    return Object.fromEntries(Object.entries(result).map(([key,v])=>[key,tensor(v)]));
   };
   const p=tail.then(task);tail=p.catch(()=>{});return p;
  },
  async release(){await tail;try{if(!closed)await request('release')}finally{close('Native worker released')}}
 };
}


// Explicit alternate opener. A validated release or isolated shadow fixture
// supplies one verified graph aggregate at a time.
export function createIsolatedSplitSession(spec,loadGraph,options,opts={}){
 const shadow=spec?.schema==='zeref-hf-split-worker-shadow/v1'&&spec.shadowOnly===true;
 const live=spec?.schema==='zeref-hf-split-worker/v1'&&spec.shadowOnly===false&&
  /^[0-9a-f]{64}$/.test(spec.proof_sha256||'')&&Number.isInteger(spec.training_steps)&&
  spec.release_tag===`zeref-hf-split-${spec.training_steps}-${String(spec.checkpoint_sha256||'').slice(0,12)}`;
 if((!shadow&&!live)||typeof loadGraph!=='function')
  throw Error('HF split shadow or verified release contract required');
 return createIsolatedSession(null,options,{...opts,split:{spec,loadGraph}});
}
