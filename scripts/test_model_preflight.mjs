import assert from 'node:assert/strict';
import fs from 'node:fs';
import {MIB,deviceBudget,planModelPreflight,collectDeviceInputs,cachedPinnedBytes,cachedHelperBytes,helperKVEstimate,evictStaleModelCaches,evictReceiptText} from '../docs/model-preflight.mjs';
const phone={isIOS:true,modelBytes:100849358,quota:1024*MIB,usage:200*MIB,kind:'pinned',contextTokens:448,device:'wasm'};
const pinned=planModelPreflight(phone);
assert.equal(pinned.allowed,true);assert.equal(pinned.status,'tight');assert.equal(pinned.threads,1);
assert.equal(pinned.deviceMemory,null);assert.equal(pinned.thermal,'unavailable; stop if warm');
assert.ok(pinned.parts.kvMB>0&&pinned.parts.domReceiptsMB>0&&pinned.parts.runtimeMB>0);
const huge=planModelPreflight({...phone,kind:'helper',modelBytes:786*MIB});
assert.equal(huge.allowed,false);assert.match(huge.reason,/above this device budget/);
const tiny=planModelPreflight({...phone,kind:'helper',modelBytes:45*MIB});
assert.equal(tiny.allowed,true);
// Smallest chat helper end to end at admission: SmolLM2 135M q4f16
// measured about 115 MiB loads tight inside the default iPhone budget;
// the q4 WASM variant needs device-help consent; 360M q4f16 loads tight
// only with consent. Comfortable is never claimed above 300 MB peak.
const smol135=planModelPreflight({...phone,kind:'helper',modelBytes:115*MIB});
assert.equal(smol135.allowed,true);assert.equal(smol135.status,'tight');assert.equal(smol135.peakMB,434);
const smol135q4=planModelPreflight({...phone,kind:'helper',modelBytes:170*MIB});
assert.equal(smol135q4.allowed,false);assert.match(smol135q4.reason,/Use this device to help Zeref think in Settings/);
assert.equal(planModelPreflight({...phone,kind:'helper',modelBytes:170*MIB,hostConsent:true}).allowed,true);
const smol360=planModelPreflight({...phone,kind:'helper',modelBytes:251*MIB});
assert.equal(smol360.allowed,false);
const smol360c=planModelPreflight({...phone,kind:'helper',modelBytes:251*MIB,hostConsent:true});
assert.equal(smol360c.allowed,true);assert.equal(smol360c.status,'tight');assert.equal(smol360c.budgetMB,900);
const py14=planModelPreflight({...phone,kind:'helper',modelBytes:23*MIB});
assert.equal(py14.status,'fits');
for(const v of [
 {...phone,quota:210*MIB}, {...phone,quota:null}, {...phone,saveData:true},
 {...phone,batteryLevel:.15,charging:false}, {...phone,modelBytes:0},
 {...phone,deviceMemory:1}, {...phone,kind:'helper',safeMode:true,modelBytes:40*MIB},
 {...phone,kind:'helper',safeMode:true,allowSmallHelper:true,modelBytes:90*MIB},
 {...phone,device:'webgpu',gpuMaxBuffer:10*MIB,gpuMaxStorageBinding:8*MIB,largestFileBytes:20*MIB},
]) assert.equal(planModelPreflight(v).allowed,false,JSON.stringify(v));
assert.equal(planModelPreflight({...phone,quota:null,cachedBytes:phone.modelBytes}).allowed,true);
assert.equal(planModelPreflight({...phone,kind:'helper',safeMode:true,allowSmallHelper:true,modelBytes:40*MIB}).allowed,true);
assert.equal(deviceBudget({isIOS:true,deviceMemory:1}),256);
assert.equal(deviceBudget({isIOS:true,hostConsent:true,jsHeapLimit:1024*MIB,jsHeapUsed:1024*MIB}),0);
assert.equal(deviceBudget({isIOS:true,jsHeapLimit:1024*MIB,jsHeapUsed:1025*MIB}),0);
assert.equal(planModelPreflight({...phone,jsHeapLimit:1024*MIB,jsHeapUsed:1024*MIB}).allowed,false);
const d=await collectDeviceInputs({nav:{userAgent:'iPhone',hardwareConcurrency:6,storage:{estimate:async()=>({quota:1024*MIB,usage:10*MIB})},getBattery:async()=>({level:.1,charging:false})}});
assert.equal(d.isIOS,true);assert.equal(d.hardwareConcurrency,6);assert.equal(d.batteryLevel,.1);assert.equal(d.usage,10*MIB);
const sha='abc',model={onnx:{sha256:sha,bytes:phone.modelBytes}};
const cache={keys:async()=>['zeref-brain-v1'],open:async()=>({match:async()=>new Response('',{headers:{'x-zeref-bytes':String(phone.modelBytes)}})})};
assert.equal(await cachedPinnedBytes(model,'https://example.com/zeref-brain/',cache),phone.modelBytes);
assert.equal(await cachedPinnedBytes(model,'https://example.com/zeref-brain/',{keys:async()=>[]}),0);
const helpers={keys:async()=>['transformers-cache'],open:async()=>({match:async key=>key.endsWith('/tokenizer.json')?new Response('',{headers:{'content-length':'25'}}):null})};
assert.equal(await cachedHelperBytes('owner/model',[{path:'tokenizer.json',bytes:25},{path:'onnx/model.onnx',bytes:100}],helpers),25);
const read=f=>fs.readFileSync(new URL('../docs/'+f,import.meta.url),'utf8');
const chat=read('chat.js'),modelJs=read('onyxx-models.mjs'),boot=read('boot-guard.js'),brain=read('zeref-brain/brain.mjs'),live=read('live-math.html'),chunks=read('zeref-brain/verified-model-chunks.mjs');
// The load path must refuse, release, check cancellation, and take the lease
// before the exact brain module is imported, independent of cache version.
function guardedBrainImport(source) {
  const begin = source.indexOf("let modelLoadStage='preflight';");
  const end = source.indexOf('}).then((m) => m.loadBrain(target', begin);
  if (begin < 0 || end < 0) return false;
  const block = source.slice(begin, end);
  const stages = [
    block.indexOf('if(!plan.allowed)throw'),
    block.indexOf('return unloadResidentForBrain()'),
    block.indexOf('if (!freed) throw'),
    block.indexOf('if(document.hidden||brainLoadAbort.signal.aborted)throw'),
    block.indexOf("!await window.__zerefAcquireModelLease('brain')"),
    block.search(/return import\(['"]\.\/zeref-brain\/brain\.mjs(?:\?v=[A-Za-z0-9_-]+)?['"]\)/),
  ];
  return stages.every((at,i) => at >= 0 && (!i || stages[i-1] < at));
}
assert.ok(guardedBrainImport(chat),'preflight, teardown, cancellation and lease precede pinned brain import');
for (const missing of ['if(!plan.allowed)throw', 'return unloadResidentForBrain()', 'if (!freed) throw',
  'if(document.hidden||brainLoadAbort.signal.aborted)throw', "!await window.__zerefAcquireModelLease('brain')",
  './zeref-brain/brain.mjs']) {
  assert.equal(guardedBrainImport(chat.replace(missing,'REMOVED')),false,missing);
}
assert.match(chat,/await brain.release\(\)/);assert.match(brain,/await session.release\(\)/);
assert.match(chat,/brainLoadAbort\?\.abort/);assert.match(chat,/45000/);
assert.match(modelJs,/attempts=attempts.filter\(a=>a.preflight.allowed\)/);
assert.ok(modelJs.indexOf('attempts=attempts.filter(a=>a.preflight.allowed)')<modelJs.indexOf('const result = await tryLoad'));
assert.match(modelJs,/preflight: attempt.preflight/);
assert.match(modelJs,/window\.__zerefAllowSmallHelperOnce=false/);
assert.match(boot,/var safe = !!interrupted/);
assert.match(boot,/navigator.locks.request\('zeref-model-resident-v1'/);
assert.match(chat,/__zerefAcquireModelLease\('brain'\)/);
assert.match(modelJs,/__zerefAcquireModelLease\('guest'\)/);
assert.match(boot,/if \(safe && name==='models' && !window\.__zerefAllowSmallHelperOnce\)/);
assert.match(live,/if\(!plan.allowed\)\{revokeHost\(\);return\}/);
// Lean pinned load: no Blob, no object URL, no third weight copy at
// the session-build peak. That peak was the iPhone tab kill.
assert.ok(!brain.includes('createObjectURL'),'no blob URL third copy in the brain load');
assert.ok(!brain.includes('new Blob('),'no Blob parts copy in the brain load');
assert.match(brain,/readVerifiedModelChunks\(man, BASE/,'brain uses verified chunk stream');
assert.match(chunks,/getReader\(\)/,'chunks stream into one buffer');
assert.match(chunks,/new Uint8Array\(spec.bytes\)/,'exact one aggregate buffer');
assert.doesNotMatch(chunks,/createObjectURL|new Blob\(/,'no third model-sized copy');
assert.match(brain,/InferenceSession\.create\(bytes, sessionOptions\)/);
assert.match(chat,/evictStaleModelCaches/);
assert.doesNotMatch(modelJs,/await evictStaleModelCaches/);
assert.match(chat,/settings-evict-models/);
assert.ok(!modelJs.includes("plan.peakPlan + ' MB'"),'peak plan object print fixed');
// Cache eviction: stale brain pins, old brain caches, and other
// teacher copies go; current brain and chosen teacher stay.
{
  const store=new Map();
  const add=(name,urls)=>store.set(name,new Map(urls.map(u=>[u,1000])));
  add('zeref-brain-v1',['https://x/zeref-step.onnx?sha256=current','https://x/zeref-step.onnx?sha256=oldpin']);
  add('zeref-brain-v0',['https://x/zeref-step.onnx?sha256=ancient']);
  add('zeref-verified-parts-v1',['https://x/verified-part?model=current&part=0','https://x/verified-part?model=oldpin&part=0']);
  add('transformers-cache',[
    'https://huggingface.co/onnx-community/SmolLM2-135M/resolve/main/onnx/model_q4.onnx',
    'https://huggingface.co/Xenova/gpt2/resolve/main/onnx/model_q4.onnx']);
  const fake={keys:async()=>[...store.keys()],delete:async n=>store.delete(n),
    open:async n=>({keys:async()=>[...store.get(n).keys()].map(url=>({url})),
      match:async req=>({headers:{get:()=>String(store.get(n).get(req.url))}}),
      delete:async req=>store.get(n).delete(req.url)})};
  const receipt=await evictStaleModelCaches({cachesImpl:fake,keepBrainSha:'current',
    keepTeacherId:'onnx-community/SmolLM2-135M',teacherMode:'others'});
  assert.equal(receipt.deletedEntries,3,'old pin plus other teacher and stale verified chunk');
  assert.ok(store.get('zeref-verified-parts-v1').has('https://x/verified-part?model=current&part=0'));
  assert.equal(receipt.deletedCaches,1,'old brain cache set');
  assert.ok(store.get('zeref-brain-v1').has('https://x/zeref-step.onnx?sha256=current'));
  assert.equal(store.get('transformers-cache').size,1,'chosen teacher kept');
  assert.match(evictReceiptText(receipt),/Cleaned old saved model copies/);
  assert.match(evictReceiptText(receipt),/were kept/);
}
console.log('Model preflight: PASS pinned budget, oversized refusal, storage/cache, GPU limits, battery/data, one measured variant and crash recovery contracts');

const smallConfig={num_hidden_layers:6,num_attention_heads:4,num_key_value_heads:4,hidden_size:256};
assert.equal(helperKVEstimate(smallConfig,512),16);
const narrow=planModelPreflight({...phone,kind:'helper',architecture:smallConfig,modelBytes:33015605});assert.equal(narrow.allowed,true);
assert.equal(helperKVEstimate({},512),null);
// Unload order and plain receipt contracts in the shelf loader.
{
  const unloadAt = modelJs.indexOf('await window.__zerefUnloadBrain()');
  const leaseAt = modelJs.indexOf("await window.__zerefAcquireModelLease('guest')");
  const probeAt = modelJs.indexOf('const probe = await probeModel(entry, worker)');
  const loadAt = modelJs.indexOf('const result = await tryLoad');
  assert.ok(unloadAt > 0 && unloadAt < leaseAt && leaseAt < probeAt && probeAt < loadAt, 'pinned unload awaited, lease, probe, then load');
  assert.match(modelJs, /Not loaded\. Plain receipt:/);
  assert.match(modelJs, /Smaller helper to check/);
  assert.match(modelJs, /hostConsentOn\(\)/);
  assert.ok(!modelJs.includes('HAS_WEBGPU && !IS_IOS'), 'WebGPU not disabled on iPhone');
  assert.ok(!modelJs.includes('fits this device comfortably'), 'no false comfort claim in shelf');
}
console.log('Smallest helper admission, consent budget, unload order, plain receipt contracts passed.');
