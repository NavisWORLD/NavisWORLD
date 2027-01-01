import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import { appendMemoryEvent, exportGitMemoryBundle, exportBoundedPrivateBundle, readMemoryHead } from '../docs/zeref-brain/git-memory.mjs';
import { createLivePrivateBrainSettings, createPrivateBrainSettingsShadow, inspectPrivateLedgerBundle,
  mountPrivateBrainSettingsShadow, PRIVATE_BRAIN_LIMITS } from '../docs/zeref-brain/private-brain-settings-shadow.mjs';

const OWNER = 'zeref.privateBrainCapability.v1';
const CONSENT = 'zeref.privateBrainConsent.v1';
const TOKEN = 'zpb1.' + 'a'.repeat(64), ZERO = '0'.repeat(64);
const base = 'https://zeref-private-brain.fixture.workers.dev';
const resetLocal = () => { globalThis.indexedDB = new IDBFactory(); };
const memoryStorage = () => {
  const map = new Map();
  return { getItem: k => map.get(k) ?? null, setItem: (k,v) => map.set(k,String(v)), removeItem:k => map.delete(k) };
};
const reply = (data, status = 200) => new Response(JSON.stringify(data), { status });
const fakeBackend = () => {
  let owner = false, ledger = null, revision = 1, head = ZERO, eventCount = 0;
  const calls = [];
  let hook = null, deletePending = false;
  const status = () => ({ ok:true, active:true, revision, head, eventCount });
  return {
    calls, get ledger() { return ledger; },
    get owner() { return owner; },
    setHook(fn) { hook = fn; },
    pendingDelete(value) { deletePending = value; },
    fixtureFetch: async (url, options) => {
      assert.ok(url.startsWith(base));
      assert.equal(options.credentials,'omit'); assert.equal(options.cache,'no-store');
      assert.equal(options.redirect,'error'); assert.equal(options.referrerPolicy,'no-referrer');
      const path = new URL(url).pathname;
      const body = options.body === undefined ? null : JSON.parse(options.body);
      calls.push([options.method,path]);
      if (hook) await hook(options.method,path,body);
      if (options.method === 'POST') {
        assert.equal(path,'/v1/session'); assert.equal(options.headers.Authorization,undefined);
        assert.deepEqual(body,{consent:true,schema:'zeref-pages-private-consent/v1'});
        owner = true; return reply({...status(),token:TOKEN},201);
      }
      assert.equal(options.headers.Authorization,'Bearer '+TOKEN);
      if (options.method === 'DELETE') {
        assert.deepEqual(body,{confirm:true});
        if (deletePending) return reply({ok:false,status:'ERASURE_PENDING'},502);
        owner=false; ledger=null; return reply({ok:true,revoked:true,activeRecordAbsent:true});
      }
      if (!owner) return reply({ok:false,status:'PRIVATE_SESSION_REQUIRED'},401);
      if (options.method === 'GET') return reply(path === '/v1/ledger' ? {...status(),bundle:ledger} : status());
      assert.equal(options.method,'PUT'); assert.equal(path,'/v1/ledger'); assert.equal(body.revision,revision);
      const info=await inspectPrivateLedgerBundle(body.bundle);
      if (ledger) {
        const previous=ledger.trim().split('\n').slice(1).map(JSON.parse), after=body.bundle.trim().split('\n').slice(1).map(JSON.parse);
        if (previous.length > after.length || !previous.every((x,i)=>x.hash===after[i].hash))
          return reply({ok:false,status:'LEDGER_PREFIX_CONFLICT'},409);
      }
      ledger=body.bundle; revision++; head=info.head; eventCount=info.eventCount; return reply(status());
    },
  };
};
const gate = async fn => fn();
function controller(server,storage,more={}) {
  return createPrivateBrainSettingsShadow({fixtureFetch:server.fixtureFetch,storage,withOwnerLock:gate,withQuiescedLedger:gate,...more});
}
async function sample() {
  await appendMemoryEvent({type:'memory_note',content:'synthetic fact alpha',metadata:{fixture:true}});
  await appendMemoryEvent({type:'correction_lesson',content:{user:'synthetic fact',assistant:'beta'},metadata:{fixture:true}});
}
function deferred() { let resolve; const promise=new Promise(r=>{resolve=r;}); return {promise,resolve}; }

// Block all live networking: even a programming error cannot leak data to real endpoints.
globalThis.fetch = () => { throw Error('LIVE NETWORK FORBIDDEN'); };

test('no unconfigured live factory, no mount-time network, explicit consent auto owner and exact actual ledger round trip',async()=>{
  resetLocal(); await sample();
  const server=fakeBackend(), storage=memoryStorage(), c=controller(server,storage);
  assert.throws(()=>createLivePrivateBrainSettings(),/PRIVATE_BRIDGE_NOT_DEPLOYED/);
  assert.throws(()=>createPrivateBrainSettingsShadow({storage}),/SHADOW_FIXTURE_REQUIRED/);
  assert.equal(server.calls.length,0);
  await assert.rejects(c.enable(false),/EXPLICIT_CLOUD_CONSENT_REQUIRED/);
  await assert.rejects(c.sync(),/EXPLICIT_CLOUD_CONSENT_REQUIRED/);
  assert.equal(server.calls.length,0);
  const enabled=await c.enable(true);
  assert.equal(enabled.enabled,true); assert.equal(enabled.busy,false);
  assert.equal(storage.getItem(OWNER),TOKEN); assert.equal(storage.getItem(CONSENT),'1');
  assert.equal(JSON.stringify(enabled).includes(TOKEN),false);
  assert.deepEqual(server.calls,[['POST','/v1/session']]);
  const original=await readMemoryHead();
  const synced=await c.sync();
  assert.equal(synced.remote.head,original.head); assert.equal(synced.remote.eventCount,2);
  assert.equal(synced.local.head,original.head); assert.ok(synced.local.bytes>0);
  assert.deepEqual(server.calls.slice(1),[['GET','/v1/session'],['PUT','/v1/ledger'],['GET','/v1/session']]);
  assert.equal((await inspectPrivateLedgerBundle(server.ledger)).head,original.head);
  c.pause(); assert.equal(c.state().enabled,false); assert.equal(storage.getItem(OWNER),TOKEN);
  await assert.rejects(c.restore(true),/EXPLICIT_CLOUD_CONSENT_REQUIRED/);
  await c.enable(true); // same owner; no extra issuance
  assert.equal(server.calls.filter(x=>x[0]==='POST').length,1);
  resetLocal(); // synthetic fresh IndexedDB for restoration under the same owner
  await assert.rejects(c.restore(false),/EXPLICIT_RESTORE_REQUIRED/);
  const restored=await c.restore(true);
  assert.equal(restored.local.head,original.head);
  assert.deepEqual(await readMemoryHead(),original);
  const reexport=await inspectPrivateLedgerBundle(await exportGitMemoryBundle());
  assert.equal(reexport.head,original.head); assert.equal(reexport.eventCount,2);
  await assert.rejects(c.revoke(false),/EXPLICIT_ERASURE_REQUIRED/);
  server.pendingDelete(true);
  await assert.rejects(c.revoke(true),/ERASURE_PENDING/);
  assert.equal(storage.getItem(OWNER),TOKEN); assert.equal(c.state().enabled,false);
  server.pendingDelete(false); const removed=await c.revoke(true);
  assert.equal(removed.erased,true); assert.equal(removed.hasPrivateOwner,false);
  assert.equal(server.owner,false); assert.equal(storage.getItem(OWNER),null);
  assert.deepEqual(await readMemoryHead(),original); // remote deletion never deletes local history
});

test('tampered/capped/conflicting backup cannot import; original ledger preserved',async()=>{
  resetLocal(); await sample();
  const good=await exportGitMemoryBundle(), details=await inspectPrivateLedgerBundle(good);
  const tampered=good.replace('synthetic fact alpha','synthetic fact altered');
  await assert.rejects(inspectPrivateLedgerBundle(tampered),/LEDGER_HASH_MISMATCH/);
  await assert.rejects(inspectPrivateLedgerBundle('x'.repeat(PRIVATE_BRAIN_LIMITS.bytes+1)),/LEDGER_CAP/);
  const server=fakeBackend(), storage=memoryStorage(), c=controller(server,storage);
  await c.enable(true); await c.sync();
  assert.equal(c.state().remote.head,details.head);
  resetLocal(); await appendMemoryEvent({type:'memory_note',content:'other synthetic history'});
  const before=await readMemoryHead();
  await assert.rejects(c.restore(true),/LOCAL_RESTORE_CONFLICT/);
  assert.deepEqual(await readMemoryHead(),before);
  const capped=controller(server,storage,{ledger:{head:async()=>({verified:true,sequence:1025,head:ZERO}),exportBundle:async()=>{throw Error('must not export oversized history');},importBundle:async()=>{}}});
  const beforeCalls=server.calls.length;
  await assert.rejects(capped.sync(),/LEDGER_CAP/);
  assert.equal(server.calls.length,beforeCalls);
});

test('pause in another controller during pending status blocks subsequent upload',async()=>{
  resetLocal(); await sample();
  const server=fakeBackend(), storage=memoryStorage(), c=controller(server,storage), other=controller(server,storage);
  await c.enable(true);
  const entered=deferred(), unblock=deferred();
  server.setHook(async(method,path)=>{if(method==='GET' && path==='/v1/session'){entered.resolve();await unblock.promise;}});
  const pending=c.sync(); await entered.promise;
  other.pause(); unblock.resolve();
  await assert.rejects(pending,/CLOUD_PAUSED/);
  assert.equal(server.calls.filter(x=>x[0]==='PUT').length,0);
  assert.equal(c.state().enabled,false);
});

test('pause during issuance saves capability but leaves consent off; failed response is sanitized',async()=>{
  resetLocal(); const server=fakeBackend(), storage=memoryStorage(), c=controller(server,storage);
  const entered=deferred(), unblock=deferred();
  server.setHook(async method=>{if(method==='POST'){entered.resolve();await unblock.promise;}});
  const pending=c.enable(true); await entered.promise; c.pause(); unblock.resolve();
  await assert.rejects(pending,/CLOUD_PAUSED/);
  assert.equal(storage.getItem(OWNER),TOKEN); assert.equal(c.state().enabled,false);
  const broken=controller({fixtureFetch:async()=>reply({ok:false,status:'https://secret.invalid/key=example'},502)},storage);
  await assert.rejects(broken.enable(true),/PRIVATE_BRIDGE_UNAVAILABLE/);
  assert.equal(JSON.stringify(broken.state()).includes('secret.invalid'),false);
});

class NodeFixture {
  constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.handlers={};this.checked=false;this.textContent='';this.disabled=false;}
  append(n){this.children.push(n);}
  prepend(n){this.children.unshift(n);}
  setAttribute(){}
  addEventListener(name,fn){this.handlers[name]=fn;}
  async fire(name){if(name==='click' && this.disabled) return;await this.handlers[name]?.();}
}
test('unmounted settings renderer requires explicit checkboxes; no key input or automatic request',async()=>{
  resetLocal(); const server=fakeBackend(), c=controller(server,memoryStorage());
  const doc={createElement:tag=>new NodeFixture(tag)},root=new NodeFixture('root');
  const {section}=mountPrivateBrainSettingsShadow(root,c,doc);
  const find=(tag,text)=>section.children.find(n=>n.tagName===tag && n.textContent===text);
  const labels=section.children.filter(n=>n.tagName==='label');
  const [consent,restore,erase]=labels.map(n=>n.children[0]);
  assert.equal(section.children.filter(n=>n.tagName==='input').length,0);
  assert.ok([consent,restore,erase].every(n=>n.type==='checkbox' && !n.checked));
  const enable=find('button','Enable private brain'),sync=find('button','Sync verified local memory');
  const eraseButton=find('button','Revoke and delete cloud memory');
  assert.equal(enable.disabled,true); assert.equal(sync.disabled,true); assert.equal(eraseButton.disabled,true);
  await enable.fire('click'); assert.equal(server.calls.length,0);
  consent.checked=true; await consent.fire('change'); await enable.fire('click');
  assert.equal(c.state().enabled,true); assert.equal(sync.disabled,false); assert.equal(eraseButton.disabled,true);
  erase.checked=true; await erase.fire('change'); await eraseButton.fire('click');
  assert.equal(c.state().erased,true);
});

test('fixed production endpoint controller: no network until opt in, actual bounded ledger round trip and pause/erase',async()=>{
 resetLocal();await sample();
 const server=fakeBackend(),storage=memoryStorage(),previousFetch=globalThis.fetch;
 const nav=globalThis.navigator,descriptor=Object.getOwnPropertyDescriptor(nav,'locks');
 let locked=0;
 Object.defineProperty(nav,'locks',{configurable:true,value:{request:async(name,fn)=>{assert.match(name,/^zeref-/);locked++;return fn();}}});
 globalThis.fetch=(url,opts)=>{assert.ok(url.startsWith('https://zeref-private-brain.pheras-king.workers.dev/'));return server.fixtureFetch(url.replace('https://zeref-private-brain.pheras-king.workers.dev',base),opts);};
 try{
  const c=createLivePrivateBrainSettings({storage});assert.equal(c.state().shadow,false);assert.equal(server.calls.length,0);
  await assert.rejects(c.enable(false),/EXPLICIT_CLOUD_CONSENT_REQUIRED/);assert.equal(server.calls.length,0);
  await c.enable(true);assert.equal(c.state().enabled,true);
  const expected=await readMemoryHead();await c.sync();assert.equal(c.state().remote.head,expected.head);
  c.pause();const count=server.calls.length;await assert.rejects(c.sync(),/EXPLICIT_CLOUD_CONSENT_REQUIRED/);assert.equal(server.calls.length,count);
  await c.enable(true);resetLocal();await c.restore(true);assert.deepEqual(await readMemoryHead(),expected);
  await c.revoke(true);assert.equal(c.state().hasPrivateOwner,false);assert.ok(locked>=5);
 }finally{globalThis.fetch=previousFetch;if(descriptor)Object.defineProperty(nav,'locks',descriptor);else delete nav.locks;}
});
test('bounded private backup fails before whole-history allocation at the byte cap',async()=>{
 resetLocal();
 for(let n=0;n<5;n++)await appendMemoryEvent({type:'memory_note',content:String(n)+'x'.repeat(60000)});
 await assert.rejects(exportBoundedPrivateBundle(),/LEDGER_CAP/);
 assert.equal((await readMemoryHead()).sequence,5);
});
