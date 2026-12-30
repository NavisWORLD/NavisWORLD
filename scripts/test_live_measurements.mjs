import assert from 'node:assert/strict';
import {readPublicMeasurement,recollectionCounts} from '../docs/zeref-live-measurements.mjs';
import {vectorSha256} from '../docs/zeref-brain/cond62.mjs';
const head='a'.repeat(64),vector=Array(62).fill(0),hash=vectorSha256(vector);
const c={schema:'zeref-onyxx-layer-cycle/v1',chain_verified:true,tick:2,chain_seq:2,chain_head:head};
const meta={schema:'zeref-onyxx-live-meta/v1',tick:2,chain_seq:2,chain_head:head,generated_at_utc:'2026-12-29T00:00:10Z',
recorded_scan:{schema:'qc67-coverage/v1',total:11354112,unique_processed:11354112,replayed:8,dropped:0,lifetime_bytes:1419265,table_sha256:head},
cond62:{width:62,vector62:vector,present_mask:Array(62).fill(true),vector_sha256:hash},
tick_synapse:{archive_synapse:{source_pin_step:59504,source_checkpoint_sha256:head,checkpoint_restore_verified:true,live_heartbeat_weight_write:false,candidate_training_receipt:{applied:128,attempted:128,actual_archive_slot_delta_path:.007}}}};
const manifest={provenance:{training_steps:59504,checkpoint_sha256:head}};
const m=readPublicMeasurement(meta,c,manifest,{tick:1,at:Date.parse('2026-12-29T00:00:00Z'),total:11354112,table:head});
assert.equal(m.rate,.8);assert.equal(m.vectors.present,62);assert.equal(m.archive.delta,.007);
assert.equal(readPublicMeasurement({...meta,chain_head:'b'.repeat(64)},c,manifest),null);
assert.equal(readPublicMeasurement({...meta,cond62:{...meta.cond62,vector_sha256:head}},c,manifest).vectors,null);
assert.equal(readPublicMeasurement(meta,c,{provenance:{training_steps:1}},null).archive,null);
assert.deepEqual(recollectionCounts([{pin_step:1,checks:[{kind:'recollection_taught',verdict:'miss'},{kind:'recollection_control',verdict:'not_run'}]}],2).control,{pass:0,total:0});
console.log('Live measurement matching, real counter delta, pin and vector fail-closed, scored denominators PASS');
