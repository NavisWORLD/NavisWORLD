import assert from 'node:assert/strict';
import fs from 'node:fs';
import {BEAST_SHELF_LIMIT,readBeastShelf} from '../docs/galaxy-beasts.mjs';
import {isHelperModelFile,deleteHelperModelCache,HELPER_CACHE} from '../docs/onyxx-model-cache.mjs';
const files=[
 'https://huggingface.co/owner/model/resolve/main/onnx/model_q4.onnx',
 'https://huggingface.co/owner/model/resolve/main/tokenizer.json',
 'https://huggingface.co/owner/model-extra/resolve/main/onnx/model_q4.onnx',
 'https://navisworld.github.io/NavisWORLD/zeref-brain/zeref-step.onnx',
 'https://example.com/owner/model/resolve/main/tokenizer.json'
];
assert.deepEqual(files.map(url=>isHelperModelFile(url,'owner/model')),[true,true,false,false,false]);
assert.equal(isHelperModelFile(files[0],'owner/../model'),false);
const keys=files.map(url=>({url}));let opened=[];
const storage={keys:async()=>[HELPER_CACHE,'zeref-pinned-brain'],open:async name=>{
 opened.push(name);return {keys:async()=>keys.slice(),delete:async request=>{const i=keys.indexOf(request);if(i<0)return false;keys.splice(i,1);return true}}}};
assert.deepEqual(await deleteHelperModelCache('owner/model',storage),{matched:2,deleted:2,remaining:0});
assert.deepEqual(opened,[HELPER_CACHE]);assert.deepEqual(keys.map(x=>x.url),files.slice(2));
assert.deepEqual(await deleteHelperModelCache('owner/model',storage),{matched:0,deleted:0,remaining:0});
let actualRead=0;
const database={open(name){
 assert.equal(name,'zeref-galaxy-v1');const req={};queueMicrotask(()=>{
  req.result={objectStoreNames:{contains:x=>x==='beasts'},close(){},transaction(store,mode){
   assert.equal(store,'beasts');assert.equal(mode,'readonly');const tx={};
   return Object.assign(tx,{objectStore(){return {openCursor(){const cursor={};let index=0;
    function read(){actualRead++;cursor.result={value:{name:'Beast '+index,total:index,private:'never return'},continue(){index++;queueMicrotask(read)}};cursor.onsuccess();if(index===BEAST_SHELF_LIMIT-1)queueMicrotask(()=>tx.oncomplete())}
    queueMicrotask(read);return cursor}}}})
  }};req.onsuccess()
 });return req
}};
const shelf=await readBeastShelf(database);
assert.equal(shelf.length,BEAST_SHELF_LIMIT);assert.equal(actualRead,BEAST_SHELF_LIMIT);
assert.deepEqual(shelf[0],{name:'Beast 0',total:0});
const read=p=>fs.readFileSync(new URL('../docs/'+p,import.meta.url),'utf8');
const main=read('index.html'),onyxx=read('onyxx-console.html'),live=read('live-math.html'),chat=read('chat.js'),consoleJs=read('onyxx-console.js'),boot=read('boot-guard.js'),models=read('onyxx-models.mjs');
for(const html of [main,onyxx,live]){
 assert.match(html,/galaxy-shell\.css/);
 assert.match(html,/Your beasts/);
 assert.match(html,/51481554108/);
 assert.doesNotMatch(html,/\bDOTs?\b|—/);
}
assert.match(main,/data-section="call"/);assert.match(main,/href="live-math.html"[^>]*>[\s\S]*?Live Math/);
assert.match(main,/A LIVING CREATURE, LEARNING IN PUBLIC/);assert.match(main,/Talk first\. Numbers one tap away\./);
const nav=html=>[...(html.match(/<nav class="section-bar(?: tabs)?"[\s\S]*?<\/nav>/)||[''])[0].matchAll(/>([^<>]+)<\/(?:button|a)>/g)].map(m=>m[1]);
const expected=['Guide','Talk','Call','Create','Senses','Growth','Eternity','Receipts','Settings'];assert.deepEqual(nav(main),[...expected.slice(0,7),'Skill receipts',...expected.slice(7)]);assert.deepEqual(nav(onyxx),expected);
assert.match(main, /<nav class="section-bar tabs"[^>]* hidden>/);
const mainNav = main.match(/<nav class="habit-nav"[\s\S]*?<\/nav>/)?.[0];
assert.equal((mainNav.match(/class="habit-item"/g)||[]).length,4);
assert.match(main,/id="panel-create" role="tabpanel"/);
assert.match(live,/tabs=\['Guide','Talk','Call','Create','Senses','Growth','Eternity','Receipts','Settings'\]/);
assert.match(chat,/name === 'call' && scroll/);assert.match(chat,/renderBeastShelf/);
assert.match(onyxx,/data-cosmic-tab="create"/);assert.match(onyxx,/data-cosmic-tab="receipts"/);
assert.match(consoleJs,/const learning = wanted === 'learning'/);
assert.match(consoleJs,/groups.includes\(wanted\)/);
assert.match(boot,/advanced-providers/);assert.match(boot,/advanced-memory/);
assert.match(live,/buildLightContextPack\(d.text/);
assert.match(live,/TAUGHT \/ READ, NOT TRAINED/);
assert.match(live,/planModelPreflight/);
assert.match(live,/collectDeviceInputs/);
const preflight=read('model-preflight.mjs');assert.match(preflight,/nav.connection\?\.saveData/);assert.match(preflight,/batteryLevel<=\.15/);
assert.match(live,/host-use/);assert.match(live,/host-stop/);
assert.match(live,/resolveSparkTransport\(m.spark_signal/);assert.match(live,/evaluateSparkSignal\(direct.block/);assert.match(live,/const stepBlock=m.step_signal/);assert.match(live,/evaluateStepSignal\(stepBlock/);
assert.match(models,/deleteHelperModelCache\(m.id\)/);
assert.match(models,/window.confirm/);
console.log('Galaxy host contracts: PASS (10 unique routes, bounded read-only shelf, exact helper cache deletion, opt-in/stop guards, shared signal and context wires)');
