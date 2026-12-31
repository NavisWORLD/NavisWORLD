import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyLoop46} from './loop46.mjs';
import {generate} from './core.mjs';

const sha = 'a'.repeat(64);
const dims = {n_layers:46, state_width:54, hebbian_dim:32, cond_width:62,
  n_heads:1, head_dim:1, eos_id:2, max_seq_len:2048};
const loop46 = {schema:'zeref-loop46/v1', contract:'zeref-loop46-her54/v1',
  output:'loop46_depth', checkpoint_sha256:sha, after_layer:46, before:'hebbian_memory',
  label:'DERIVED', her54_written:false, hebbian_writes_per_token:1, k_max:4,
  tau:.99, executed_passes:4, probe_parity:true, updates:0, coupled_bound:.75,
  output_norm:0, identity_output:true, bootstrap:true};
const manifest = {dims, provenance:{checkpoint_sha256:sha}, loop46};
const names = ['loop46_depth'];

test('legacy and integrated graph contracts are distinct and pin-bound', () => {
  assert.equal(verifyLoop46({}, []), null);
  assert.equal(verifyLoop46(manifest, names), loop46);
  assert.throws(() => verifyLoop46({}, names));
  assert.throws(() => verifyLoop46(manifest, []));
  for (const change of [{checkpoint_sha256:'b'.repeat(64)}, {updates:1}, {output_norm:.2},
    {probe_parity:false}, {her54_written:true}, {hebbian_writes_per_token:4}]) {
    assert.throws(() => verifyLoop46({...manifest, loop46:{...loop46,...change}}, names));
  }
});

test('mixed stop depths count once per token and release graph tensors', async () => {
  const ort = {Tensor:class { dispose() {} }};
  let freed = 0;
  const run = depths => generate(ort, {outputNames:names, run:async () => ({
    logits:{data:new Float32Array([0,0,0,0,0,10])}, nk:{}, nv:{}, ns:{},
    nfast:{data:new Float32Array(1024)},
    loop46_depth:{data:Float32Array.from(depths), dispose(){freed++;}}
  })}, {...dims,cond_width:undefined}, [1,5], {maxNewTokens:1,loop46});
  const result = await run([1,4]);
  assert.deepEqual(result.loop46.depthHistogram,[1,0,0,1]);
  assert.equal(result.loop46.selectedPasses,5);
  assert.equal(result.loop46.executedPasses,8);
  assert.equal(result.loop46.hebbianWrites,2);
  for (const bad of [[0,4],[1.5,3],[1],[1,5]]) await assert.rejects(run(bad), /depth/);
  assert.equal(freed,5);
});

test('a graph without declaration or a missing output fails before allocating cache', async () => {
  const ort = {Tensor:class { constructor() { throw new Error('allocated prematurely'); } }};
  const d = {...dims,cond_width:undefined};
  await assert.rejects(generate(ort,{outputNames:names},d,[1],{maxNewTokens:1}), /declared loop46/);
  await assert.rejects(generate(ort,{outputNames:[]},d,[1],{maxNewTokens:1,loop46}), /declared loop46/);
});


test('genuine split pass counts are measured and fail closed; legacy keeps four', async () => {
  const ort = {Tensor:class { dispose() {} }};
  const declaration={...loop46,executed_output:'loop46_executed'};
  const graphNames=[...names,'loop46_executed'];
  let freed=0;
  const run=(arr, declared=declaration, outs=graphNames)=>generate(ort,{outputNames:outs,run:async()=>({
    logits:{data:new Float32Array([0,0,0,0,0,10])},nk:{},nv:{},ns:{},
    nfast:{data:new Float32Array(1024)},
    loop46_depth:{data:Int32Array.from([1,3]),dispose(){freed++;}},
    ...(arr===null?{}:{loop46_executed:{data:Int32Array.from(arr),dispose(){freed++;}}})
  })},{...dims,cond_width:undefined},[1,5],{maxNewTokens:1,loop46:declared});
  const x=await run([1,3]);assert.equal(x.loop46.executedPasses,4);assert.equal(x.loop46.selectedPasses,4);
  assert.equal(x.loop46.executedPassesMeasured,true);
  for(const bad of [[0,3],[1,2],[1,5],[1],null]) await assert.rejects(run(bad),/executed-pass/);
  await assert.rejects(run([1,3],loop46),/declared loop46 executed/);
  await assert.rejects(run([1,3],declaration,names),/declared loop46 executed/);
  assert.equal(freed,11);
});
