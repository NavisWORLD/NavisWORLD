import assert from 'node:assert/strict';
import fs from 'node:fs';
import {MIB,deviceBudget,planModelPreflight,collectDeviceInputs,cachedPinnedBytes,cachedHelperBytes} from '../docs/model-preflight.mjs';
const phone={isIOS:true,modelBytes:100849358,quota:1024*MIB,usage:200*MIB,kind:'pinned',contextTokens:448,device:'wasm'};
const pinned=planModelPreflight(phone);
assert.equal(pinned.allowed,true);assert.equal(pinned.status,'tight');assert.equal(pinned.threads,1);
assert.equal(pinned.deviceMemory,null);assert.equal(pinned.thermal,'unavailable; stop if warm');
assert.ok(pinned.parts.kvMB>0&&pinned.parts.domReceiptsMB>0&&pinned.parts.runtimeMB>0);
const huge=planModelPreflight({...phone,kind:'helper',modelBytes:786*MIB});
assert.equal(huge.allowed,false);assert.match(huge.reason,/RAM peak/);
const tiny=planModelPreflight({...phone,kind:'helper',modelBytes:45*MIB});
assert.equal(tiny.allowed,true);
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
const d=await collectDeviceInputs({nav:{userAgent:'iPhone',hardwareConcurrency:6,storage:{estimate:async()=>({quota:1024*MIB,usage:10*MIB})},getBattery:async()=>({level:.1,charging:false})}});
assert.equal(d.isIOS,true);assert.equal(d.hardwareConcurrency,6);assert.equal(d.batteryLevel,.1);assert.equal(d.usage,10*MIB);
const sha='abc',model={onnx:{sha256:sha,bytes:phone.modelBytes}};
const cache={keys:async()=>['zeref-brain-v1'],open:async()=>({match:async()=>new Response('',{headers:{'x-zeref-bytes':String(phone.modelBytes)}})})};
assert.equal(await cachedPinnedBytes(model,'https://example.com/zeref-brain/',cache),phone.modelBytes);
assert.equal(await cachedPinnedBytes(model,'https://example.com/zeref-brain/',{keys:async()=>[]}),0);
const helpers={keys:async()=>['transformers-cache'],open:async()=>({match:async key=>key.endsWith('/tokenizer.json')?new Response('',{headers:{'content-length':'25'}}):null})};
assert.equal(await cachedHelperBytes('owner/model',[{path:'tokenizer.json',bytes:25},{path:'onnx/model.onnx',bytes:100}],helpers),25);
const read=f=>fs.readFileSync(new URL('../docs/'+f,import.meta.url),'utf8');
const chat=read('chat.js'),modelJs=read('onyxx-models.mjs'),boot=read('boot-guard.js'),brain=read('zeref-brain/brain.mjs'),live=read('live-math.html');
assert.ok(chat.indexOf('if(!plan.allowed)throw')<chat.indexOf("import('./zeref-brain/brain.mjs?v=preflight1')"));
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
console.log('Model preflight: PASS pinned budget, oversized refusal, storage/cache, GPU limits, battery/data, one measured variant and crash recovery contracts');
