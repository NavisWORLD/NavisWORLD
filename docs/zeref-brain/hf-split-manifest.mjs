// Optional native HF split route. No model download, activation or persistence
// until the caller explicitly selects it and the exact current pin matches.
import {validateChunkManifest,hashBytes,cachedVerifiedPartBytes} from './verified-model-chunks.mjs?v=parts-only1-pages1-range2-hffamily1';
const HEX=/^[0-9a-f]{64}$/;
const SOURCE='3347ba877d70f90deb4921e9f8858462ba6eb79f';
const SOURCE_SHA='09736aaa6daeb5f4d775dc888f6ace70b356935860ac08a473da3dfbeb76cd35';
const ROOT=new URL('./hf-split/',import.meta.url);
const sameDims=(a,b)=>JSON.stringify(Object.keys(a??{}).sort().map(k=>[k,a[k]]))===JSON.stringify(Object.keys(b??{}).sort().map(k=>[k,b[k]]));
export function validateHFSplitManifest(man,base){
  const p=base?.provenance,sha=p?.checkpoint_sha256;
  if(!HEX.test(sha||'')||man?.schema!=='zeref-hf-split-release/v1'||man.checkpoint_sha256!==sha||
     man.training_steps!==p.training_steps||man.release_tag!==`zeref-hf-split-${p.training_steps}-${sha.slice(0,12)}`||
     man.tokenizer_sha256!==base.tokenizer?.sha256||man.monolithic_onnx_sha256!==base.onnx?.sha256||
     !sameDims(man.dims,base.dims)||man.hf_source_revision!==SOURCE||man.hf_source_sha256!==SOURCE_SHA||
     man.sidecar_parameters!==622679||!Number.isSafeInteger(man.base_parameters)||man.total_parameters!==man.base_parameters+man.sidecar_parameters||
     man.mode!=='hard'||man.passes!==4||man.tau!==.9||man.production_routed!==false||
     man.dims?.n_layers!==46||man.dims?.n_heads!==4||man.dims?.head_dim!==64||man.dims?.state_width!==54||man.dims?.cond_width!==62||man.dims?.hebbian_dim!==32||
     !Array.isArray(man.aggregate?.order)||man.aggregate.order.join(',')!=='pre,pass,post'||!HEX.test(man.aggregate.sha256||'')||
     Object.keys(man.graphs??{}).sort().join(',')!=='pass,post,pre')throw Error('HF split pin or contract mismatch');
  const pr=man.proof;
  if(pr?.worker_file!=='worker-proof.json'||!HEX.test(pr.worker_sha256||'')||
     !/^[0-9]+$/.test(pr.run_id||'')||!/^[0-9a-f]{40}$/.test(pr.head_sha||'')||
     !/^[0-9a-f]{40}$/.test(man.worker_revision||'')||
     pr.worker_cases!==2||pr.worker_selected_tokens_evaluated!==8||
     pr.guest_isolated!==true||pr.terminal_core_verified!==true||pr.staged_worker_transfer!==true||
     pr.physical_iphone_verified!==false||pr.durable_writes!==0)throw Error('HF split worker proof missing');
  let total=0;
  for(const name of man.aggregate.order){
    const g=validateChunkManifest({onnx:man.graphs[name]});
    if(g.chunks.length>32||g.chunks.some((c,i)=>c.file!==`hf-${name}.onnx.part${String(i).padStart(2,'0')}`||c.bytes>32*1024*1024))throw Error('HF split chunk inventory');
    total+=g.bytes;
  }
  if(total!==man.aggregate.bytes||!Number.isSafeInteger(total)||total>512*1024*1024)throw Error('HF split aggregate bytes');
  return man;
}
async function smallBytes(r,limit){
  const announced=Number(r.headers?.get?.('content-length')||0);
  if(Number.isFinite(announced)&&announced>limit)throw Error('HF split metadata too large');
  if(!r.body?.getReader){const b=new Uint8Array(await r.arrayBuffer());if(b.length>limit)throw Error('HF split metadata too large');return b;}
  const reader=r.body.getReader();let got=0;const chunks=[];
  try{
    while(true){const x=await reader.read();if(x.done)break;got+=x.value.length;if(got>limit){await reader.cancel();throw Error('HF split metadata too large');}chunks.push(x.value);}
    const out=new Uint8Array(got);let off=0;for(const x of chunks){out.set(x,off);off+=x.length;}return out;
  }finally{reader.releaseLock?.();}
}
export async function readHFSplitManifest(base,{signal=null,fetcher=globalThis.fetch}={}){
  const r=await fetcher(new URL('manifest.json',ROOT),{cache:'no-cache',signal:signal||undefined});
  if(r.status===404)return null;
  if(!r.ok)throw Error('HF split manifest HTTP '+r.status);
  const m=validateHFSplitManifest(JSON.parse(new TextDecoder().decode(await smallBytes(r,65536))),base);
  const pr=await fetcher(new URL('worker-proof.json',ROOT),{cache:'no-cache',signal:signal||undefined});
  if(!pr.ok)throw Error('HF split worker proof unavailable');
  const bytes=await smallBytes(pr,128*1024);
  if(bytes.byteLength>128*1024||await hashBytes(bytes)!==m.proof.worker_sha256)throw Error('HF split worker proof SHA');
  const w=JSON.parse(new TextDecoder().decode(bytes));
  if(w.error||w.checkpoint!==m.checkpoint_sha256||w.workerRevision!==m.worker_revision||w.guestIsolation!==true||
     w.realmTeardown!==true||w.stagedTransfer!==true||w.durableWrites!==0||w.productionRouted!==false||
     !Array.isArray(w.results)||w.results.length!==2||w.results.reduce((a,r)=>a+r.selectedTokensEvaluated,0)!==8||
     w.core?.scratchEqual!==true||w.core?.initialUnchanged!==true||
     w.core?.accounting?.evaluatedSelectedTokens!==w.core?.accounting?.selectedTokens||
     w.core?.loop46?.executedPassesMeasured!==true)throw Error('HF split worker proof invalid');
  return m;
}
export function splitBase(){return new URL(ROOT.href)}
export async function splitCachedBytes(man){
  let n=0;
  for(const name of ['pass','post','pre'])n+=await cachedVerifiedPartBytes({onnx:man.graphs[name]},ROOT);
  return n;
}
export function splitWorkerSpec(m){
  return {schema:'zeref-hf-split-worker/v1',shadowOnly:false,checkpoint_sha256:m.checkpoint_sha256,training_steps:m.training_steps,
    release_tag:m.release_tag,proof_sha256:m.proof.worker_sha256,graphs:Object.fromEntries(Object.entries(m.graphs).map(([n,g])=>[n,{bytes:g.bytes,sha256:g.sha256}])),mode:m.mode,passes:m.passes,tau:m.tau};
}
export function splitLoopContract(m){
  return {schema:'zeref-hf-causal-loop46/v1',contract:'zeref-hf-causal-loop46-her54/v1',output:'loop46_depth',executed_output:'loop46_executed',
    checkpoint_sha256:m.checkpoint_sha256,after_layer:46,before:'hebbian_memory',label:'DERIVED',her54_written:false,hebbian_writes_per_token:1,k_max:4,tau:m.tau,source_revision:m.hf_source_revision,source_sha256:m.hf_source_sha256};
}
