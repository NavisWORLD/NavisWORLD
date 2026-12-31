import test from 'node:test';
import assert from 'node:assert/strict';
import {hashBytes} from '../docs/zeref-brain/verified-model-chunks.mjs';
import {validateHFSplitManifest,readHFSplitManifest,splitWorkerSpec,splitLoopContract} from '../docs/zeref-brain/hf-split-manifest.mjs';
const sha='a'.repeat(64);
const dims={n_layers:46,n_heads:4,head_dim:64,state_width:54,cond_width:62,hebbian_dim:32,max_seq_len:2048};
const base={provenance:{checkpoint_sha256:sha,training_steps:60464},tokenizer:{sha256:'b'.repeat(64)},onnx:{sha256:'c'.repeat(64)},dims};
const proof={checkpoint:sha,workerRevision:'d'.repeat(40),guestIsolation:true,realmTeardown:true,stagedTransfer:true,durableWrites:0,productionRouted:false,results:[{selectedTokensEvaluated:4},{selectedTokensEvaluated:4}],core:{scratchEqual:true,initialUnchanged:true,accounting:{evaluatedSelectedTokens:4,selectedTokens:4},loop46:{executedPassesMeasured:true}}};
const proofBytes=new TextEncoder().encode(JSON.stringify(proof));
const manifest={schema:'zeref-hf-split-release/v1',checkpoint_sha256:sha,training_steps:60464,release_tag:'zeref-hf-split-60464-'+sha.slice(0,12),base_parameters:49994832,sidecar_parameters:622679,total_parameters:50617511,hf_source_revision:'3347ba877d70f90deb4921e9f8858462ba6eb79f',hf_source_sha256:'09736aaa6daeb5f4d775dc888f6ace70b356935860ac08a473da3dfbeb76cd35',worker_revision:proof.workerRevision,mode:'hard',passes:4,tau:.9,dims,tokenizer_sha256:base.tokenizer.sha256,monolithic_onnx_sha256:base.onnx.sha256,graphs:Object.fromEntries(['pre','pass','post'].map(n=>[n,{bytes:3,sha256:'e'.repeat(64),chunks:[{file:`hf-${n}.onnx.part00`,bytes:3,sha256:'e'.repeat(64)}]}])),aggregate:{bytes:9,sha256:'f'.repeat(64),order:['pre','pass','post']},proof:{worker_file:'worker-proof.json',worker_sha256:await hashBytes(proofBytes),run_id:'1234',head_sha:'1'.repeat(40),worker_cases:2,worker_selected_tokens_evaluated:8,guest_isolated:true,terminal_core_verified:true,staged_worker_transfer:true,physical_iphone_verified:false,durable_writes:0},production_routed:false};
test('exact pin, original HF source and graph inventory fail closed',()=>{
 assert.equal(validateHFSplitManifest(manifest,base),manifest);
 for(const x of [{checkpoint_sha256:'b'.repeat(64)},{tokenizer_sha256:'a'.repeat(64)},{production_routed:true},{aggregate:{...manifest.aggregate,bytes:8}},{proof:{...manifest.proof,guest_isolated:false}},{hf_source_sha256:'2'.repeat(64)}])assert.throws(()=>validateHFSplitManifest({...manifest,...x},base));
 assert.throws(()=>validateHFSplitManifest({...manifest,graphs:{...manifest.graphs,pre:{...manifest.graphs.pre,chunks:[{file:'../secret',bytes:3,sha256:'e'.repeat(64)}]}}},base));
});
test('only exact proof opens route; absent/stale option never uses normal weights',async()=>{
 const calls=[];const fetcher=async u=>{calls.push(u.pathname);return u.pathname.endsWith('manifest.json')?new Response(JSON.stringify(manifest)):new Response(proofBytes)};
 const m=await readHFSplitManifest(base,{fetcher});
 assert.equal(m.release_tag,manifest.release_tag);assert.equal(calls.length,2);
 assert.equal(splitWorkerSpec(m).shadowOnly,false);assert.equal(splitWorkerSpec(m).proof_sha256,manifest.proof.worker_sha256);
 assert.equal(splitLoopContract(m).executed_output,'loop46_executed');
 assert.equal(await readHFSplitManifest(base,{fetcher:async()=>new Response('',{status:404})}),null);
 await assert.rejects(readHFSplitManifest(base,{fetcher:async u=>u.pathname.endsWith('manifest.json')?new Response(JSON.stringify(manifest)):new Response('tampered')}),/proof SHA/);
});
