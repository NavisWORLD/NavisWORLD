import fs from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {spawnSync} from 'node:child_process';
const html=fs.readFileSync('docs/live-math.html','utf8');
const scripts=[...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
assert.equal(scripts.length,4);
for(const js of scripts.slice(1)){
 const r=spawnSync(process.execPath,['--input-type=module','--check'],{input:js});
 assert.equal(r.status,0,String(r.stderr));
}
const app=scripts.at(-1);
const ctx={};vm.runInNewContext(app.slice(app.indexOf('function fold('),app.indexOf('function stat(')),ctx);
let d={total:0,resident:[],digest:[],blocks:0};
for(let n=1;n<=10000;n++){
 d=ctx.fold(d,{n,user:'a'.repeat(700),reply:'b'.repeat(180)});
 assert.equal(d.total,d.blocks+d.digest.length+d.resident.length);
 assert.ok(d.resident.length<=3&&d.digest.length<=4);
}
assert.equal(d.blocks,9993);
assert.ok(JSON.stringify(d).length<5000);
assert.equal(ctx.secret(null,'Our secret word for this talk is hazel.'),'hazel');
assert.equal(ctx.secret('hazel','What is our secret word?'),'hazel');
assert.equal(ctx.secret('hazel','Secret word is lime.'),'?');
const brain=fs.readFileSync('docs/zeref-brain/brain.mjs','utf8');
assert.ok(brain.includes('ort.env.wasm.numThreads = 1'));
assert.ok(scripts[2].includes('/brain.mjs?v=lean2'));
assert.ok(scripts[2].includes('adaptiveStore:{restore:restoreLocalState,save:stageLocalState}'));
assert.ok(scripts[2].includes('result.adaptiveState.staged'));
assert.ok(brain.includes('sessionKey = custom?opts.sessionKey:'));
assert.ok(brain.includes('persisted: !custom && saved.readback_verified === true'))
assert.ok(brain.includes('staged: !!custom'));
assert.ok(scripts[2].includes('conditionStepSignal:step'));
assert.ok(!app.includes('location.reload'));
const engine=await import('data:text/javascript;base64,'+Buffer.from(scripts[1]).toString('base64'));
const input={seed:'test',text:'A calm orbit.',state:{her54:[.2]}};
assert.deepEqual(engine.deriveProsody(input),engine.deriveProsody(input));
assert.notEqual(engine.deriveProsody(input).receipt,engine.deriveProsody({...input,seed:'other'}).receipt);
console.log('10,000 bounded folds, recall provenance, voice replay and syntax passed.');
