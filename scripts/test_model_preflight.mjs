// Contract: model load preflight, one resident model, cache eviction,
// safe mode after repeated failures, storage quota path.
// Root fixed here: the pinned load held three copies of the weights at
// the session-build peak (about 464 MB against a 450 MB phone budget)
// and teacher loads started with no storage or memory check at all.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MIB, PHONE_PEAK_BUDGET_MB, kvBytes, pinnedPeakEstimate, teacherPeakMB,
  planModelLoad, gatherDeviceFacts, evictStaleModelCaches,
  evictReceiptText, swapResident,
} from '../docs/model-preflight.mjs';

const dims = { n_layers: 46, n_heads: 4, head_dim: 64 };
const onnxBytes = 100849358; // pin 56,304 manifest bytes
assert.equal(Math.round(kvBytes(dims, 512) / MIB), 46, 'KV at 512 tokens about 46 MiB');
const lean = pinnedPeakEstimate({ onnxBytes, dims, seqTokens: 512, copies: 2 });
const oldPath = pinnedPeakEstimate({ onnxBytes, dims, seqTokens: 512, copies: 3 });
assert.ok(lean.peakMB <= PHONE_PEAK_BUDGET_MB, 'lean pinned peak fits phone budget: ' + lean.peakMB);
assert.ok(oldPath.peakMB > PHONE_PEAK_BUDGET_MB, 'old three-copy peak crossed the budget: ' + oldPath.peakMB);
assert.equal(oldPath.peakMB - lean.peakMB, 96, 'one whole weight copy is the difference');

// Teacher peaks: SmolLM2 135M fits, 360M and up refuse on a phone with
// a smaller choice named instead of a crash.
assert.ok(teacherPeakMB(182) <= PHONE_PEAK_BUDGET_MB);
assert.ok(teacherPeakMB(273) > PHONE_PEAK_BUDGET_MB);
const bigTeacher = planModelLoad({
  kind: 'teacher', name: 'SmolLM2 360M Instruct', modelBytes: 273 * MIB,
  peakMB: teacherPeakMB(273), budgetMB: PHONE_PEAK_BUDGET_MB, constrained: true,
  storage: { quota: 4 * 1024 * MIB, usage: 200 * MIB },
  smallerName: 'SmolLM2 135M Instruct (about 182 MB)',
});
assert.equal(bigTeacher.decision, 'refuse');
assert.equal(bigTeacher.reason, 'memory');
assert.match(bigTeacher.status, /SmolLM2 135M Instruct/);
assert.match(bigTeacher.status, /was not started/);
const smallTeacher = planModelLoad({
  kind: 'teacher', name: 'SmolLM2 135M Instruct', modelBytes: 182 * MIB,
  peakMB: teacherPeakMB(182), budgetMB: PHONE_PEAK_BUDGET_MB, constrained: true,
  storage: { quota: 4 * 1024 * MIB, usage: 200 * MIB },
});
assert.equal(smallTeacher.decision, 'go');

// Storage quota: a fresh download that does not fit refuses before any
// byte moves; the same model already saved still opens.
const noSpace = planModelLoad({
  kind: 'pinned', name: 'Her brain', modelBytes: onnxBytes, peakMB: lean.peakMB,
  budgetMB: PHONE_PEAK_BUDGET_MB, constrained: true,
  storage: { quota: 300 * MIB, usage: 290 * MIB }, alreadyCachedBytes: 0,
});
assert.equal(noSpace.decision, 'refuse');
assert.equal(noSpace.reason, 'storage');
assert.match(noSpace.status, /Not enough free space/);
assert.match(noSpace.status, /Nothing was downloaded and nothing crashed/);
const savedOpens = planModelLoad({
  kind: 'pinned', name: 'Her brain', modelBytes: onnxBytes, peakMB: lean.peakMB,
  budgetMB: PHONE_PEAK_BUDGET_MB, constrained: true,
  storage: { quota: 300 * MIB, usage: 290 * MIB }, alreadyCachedBytes: onnxBytes,
});
assert.equal(savedOpens.decision, 'go-lean');
assert.match(savedOpens.status, /already saved on this device/);

// Unknown storage stays labelled unknown, never invented.
const unknownStorage = planModelLoad({
  kind: 'pinned', name: 'Her brain', modelBytes: onnxBytes, peakMB: lean.peakMB,
  budgetMB: PHONE_PEAK_BUDGET_MB, constrained: true,
  storage: { quota: null, usage: null }, alreadyCachedBytes: onnxBytes,
});
assert.equal(unknownStorage.storageKnown, false);
assert.match(unknownStorage.status, /does not report free space/);

// Safe mode and repeated failures: teacher refused, pinned lean only.
for (const extra of [{ safeMode: true }, { failures: 2 }]) {
  const teacher = planModelLoad({
    kind: 'teacher', name: 'SmolLM2 135M Instruct', modelBytes: 182 * MIB,
    peakMB: teacherPeakMB(182), budgetMB: PHONE_PEAK_BUDGET_MB, constrained: true,
    storage: { quota: 4 * 1024 * MIB, usage: 0 }, ...extra,
  });
  assert.equal(teacher.decision, 'refuse');
  assert.match(teacher.status, /Talk to Zeref only/);
  const pinned = planModelLoad({
    kind: 'pinned', name: 'Her brain', modelBytes: onnxBytes, peakMB: lean.peakMB,
    budgetMB: PHONE_PEAK_BUDGET_MB, constrained: true,
    storage: { quota: 4 * 1024 * MIB, usage: 0 }, alreadyCachedBytes: onnxBytes, ...extra,
  });
  assert.equal(pinned.decision, 'go-lean');
}

// Device facts: missing APIs stay unknown.
const facts = await gatherDeviceFacts({ navigator: { userAgent: 'iPhone', platform: 'iPhone', maxTouchPoints: 5 } });
assert.equal(facts.isIOS, true);
assert.equal(facts.deviceMemoryGB, null);
assert.equal(facts.storage.quota, null);
assert.equal(facts.webgpu, 'unavailable');
const facts2 = await gatherDeviceFacts({
  navigator: {
    userAgent: 'desktop', deviceMemory: 8, hardwareConcurrency: 8,
    storage: { estimate: async () => ({ quota: 1000, usage: 250 }), persisted: async () => true },
    gpu: { requestAdapter: async () => ({ limits: { maxBufferSize: 256 * MIB } }) },
  },
});
assert.equal(facts2.storage.quota, 1000);
assert.equal(facts2.webgpu, 'available');
assert.equal(facts2.webgpuMaxBufferMB, 256);

// Cache eviction: stale brain pins, old brain caches, and other
// teacher copies go; the current brain and chosen teacher stay.
function fakeCaches() {
  const store = new Map();
  const add = (name, urls) => store.set(name, new Map(urls.map((u) => [u, 1000])));
  add('zeref-brain-v1', [
    'https://x/zeref-step.onnx?sha256=current',
    'https://x/zeref-step.onnx?sha256=oldpin',
  ]);
  add('zeref-brain-v0', ['https://x/zeref-step.onnx?sha256=ancient']);
  add('transformers-cache', [
    'https://huggingface.co/onnx-community/SmolLM2-135M/resolve/main/onnx/model_q4.onnx',
    'https://huggingface.co/Xenova/gpt2/resolve/main/onnx/model_q4.onnx',
  ]);
  return {
    store,
    keys: async () => [...store.keys()],
    delete: async (name) => store.delete(name),
    open: async (name) => ({
      keys: async () => [...store.get(name).keys()].map((url) => ({ url })),
      match: async (req) => ({ headers: { get: () => String(store.get(name).get(req.url)) } }),
      delete: async (req) => store.get(name).delete(req.url),
    }),
  };
}
{
  const fake = fakeCaches();
  const receipt = await evictStaleModelCaches({
    cachesImpl: fake, keepBrainSha: 'current',
    keepTeacherId: 'onnx-community/SmolLM2-135M', teacherMode: 'others',
  });
  assert.equal(receipt.deletedEntries, 2, 'old pin plus other teacher');
  assert.equal(receipt.deletedCaches, 1, 'old brain cache set');
  assert.ok(fake.store.get('zeref-brain-v1').has('https://x/zeref-step.onnx?sha256=current'));
  assert.equal(fake.store.get('transformers-cache').size, 1, 'chosen teacher kept');
  assert.match(evictReceiptText(receipt), /Cleaned old saved model copies/);
  assert.match(evictReceiptText(receipt), /were kept/);
}

// Unload-before-load order, and a failed unload blocks the load so two
// sessions can never be resident at once.
{
  const order = [];
  await swapResident({
    unload: async () => { await new Promise((r) => setTimeout(r, 5)); order.push('unloaded'); },
    load: async () => { order.push('loaded'); },
    log: (step) => order.push(step),
  });
  assert.deepEqual(order, ['unload-start', 'unloaded', 'unload-done', 'load-start', 'loaded', 'load-done']);
  let loadCalled = false;
  await assert.rejects(swapResident({
    unload: async () => { throw new Error('still answering'); },
    load: async () => { loadCalled = true; },
  }));
  assert.equal(loadCalled, false, 'no load after a failed unload');
}

// Source contracts: lean brain path, preflight wiring, one resident
// claim, cancel, no object URL copy, no reload path.
const brain = readFileSync(new URL('../docs/zeref-brain/brain.mjs', import.meta.url), 'utf8');
assert.ok(!brain.includes('createObjectURL'), 'no blob URL third copy in the brain load');
assert.ok(!brain.includes('new Blob('), 'no Blob parts copy in the brain load');
assert.match(brain, /getReader\(\)/, 'chunks stream into one buffer');
assert.match(brain, /InferenceSession\.create\(bytes, sessionOptions\)/);
assert.match(brain, /load_cancelled/, 'download can be cancelled');
const chat = readFileSync(new URL('../docs/chat.js', import.meta.url), 'utf8');
assert.match(chat, /model-preflight\.mjs\?v=loadfix2/);
assert.match(chat, /Checking this device first/);
assert.match(chat, /__zerefClaimResident\('brain'\)/);
assert.match(chat, /Cancel loading/);
assert.ok(chat.indexOf('plan.decision') < chat.indexOf('unloadResidentForBrain();\n    })'),
  'preflight refuses before anything unloads');
const models = readFileSync(new URL('../docs/onyxx-models.mjs', import.meta.url), 'utf8');
assert.match(models, /model-preflight\.mjs\?v=loadfix2/);
assert.match(models, /__zerefClaimResident\('guest'\)/);
assert.ok(!models.includes("plan.peakPlan + ' MB'"), 'peak plan object print fixed');
assert.ok(models.indexOf('planModelLoad') < models.indexOf('saveCheckpoint(entry, mode)'),
  'teacher preflight runs before the load checkpoint');
const boot = readFileSync(new URL('../docs/boot-guard.js', import.meta.url), 'utf8');
assert.match(boot, /zeref-load-guard-v1/);
assert.match(boot, /safe=0/, 'clear reset path');
assert.match(boot, /Talk to Zeref only/);
assert.ok(!/location\.reload/.test(chat + models + boot), 'no reload path');
for (const [name, src] of [['brain', brain], ['chat', chat], ['models', models], ['boot', boot]]) {
  assert.ok(!src.includes('\u2014'), name + ' has no em dash');
}

// Boot guard simulation: two loads that kill the tab engage safe mode,
// a clean exit during a load does not, and ?safe=0 resets.
{
  const vm = await import('node:vm');
  const runBoot = (session, local, search = '') => {
    const sessionStore = new Map(session ? [['zeref-boot-v1', session]] : []);
    const localStore = new Map(local ? [['zeref-load-guard-v1', local]] : []);
    const el = () => ({
      addEventListener: () => {}, textContent: '', appendChild: () => {},
      classList: { add: () => {}, toggle: () => {} },
    });
    const sandbox = {
      console, Date, JSON, Math,
      sessionStorage: { getItem: (k) => sessionStore.get(k) || null, setItem: (k, v) => sessionStore.set(k, v) },
      localStorage: { getItem: (k) => localStore.get(k) || null, setItem: (k, v) => localStore.set(k, v), removeItem: (k) => localStore.delete(k) },
      location: { search, pathname: '/NavisWORLD/' },
      navigator: { userAgent: 'iPhone', platform: 'iPhone', maxTouchPoints: 5 },
      document: {
        hidden: false, body: el(),
        documentElement: { classList: { add: () => {} } },
        getElementById: () => el(),
        createElement: () => ({}),
      },
      setInterval: () => 0, setTimeout: () => 0,
    };
    sandbox.window = sandbox;
    sandbox.window.addEventListener = () => {};
    vm.createContext(sandbox);
    vm.runInContext(boot, sandbox);
    return { sandbox, sessionStore, localStore };
  };
  const unclean = JSON.stringify({ at: Date.now(), clean: false, crashes: 0 });
  const diedOnce = JSON.stringify({ failures: [], attempt: { kind: 'teacher', at: Date.now() }, cleanExit: false });
  const first = runBoot(unclean, diedOnce);
  assert.equal(first.sandbox.__zerefLoadGuard.state().failures, 1, 'killed load counted');
  assert.equal(first.sandbox.__zerefSafeMode, false);
  first.sandbox.__zerefLoadGuard.begin('pinned');
  const second = runBoot(unclean, first.localStore.get('zeref-load-guard-v1'));
  assert.equal(second.sandbox.__zerefLoadGuard.state().failures, 2, 'second killed load counted');
  assert.equal(second.sandbox.__zerefSafeMode, true, 'safe mode after two failed loads');
  const reset = runBoot(unclean, second.localStore.get('zeref-load-guard-v1'), '?safe=0');
  assert.equal(reset.sandbox.__zerefLoadGuard.state().failures, 0, 'reset path clears failures');
  assert.equal(reset.sandbox.__zerefSafeMode, false);
  const cleanExit = JSON.stringify({ failures: [], attempt: { kind: 'pinned', at: Date.now() }, cleanExit: true });
  const clean = runBoot(unclean, cleanExit);
  assert.equal(clean.sandbox.__zerefLoadGuard.state().failures, 0, 'clean exit is not a failure');
  // One resident claim: a second owner is refused until release.
  const claim = runBoot(null, null);
  assert.equal(claim.sandbox.__zerefClaimResident('brain'), true);
  assert.equal(claim.sandbox.__zerefClaimResident('guest'), false, 'no duplicate resident');
  claim.sandbox.__zerefSetModelResident(false, 'brain');
  assert.equal(claim.sandbox.__zerefClaimResident('guest'), true);
}

console.log('MODEL PREFLIGHT CONTRACT PASS leanPeakMB=' + lean.peakMB
  + ' oldPeakMB=' + oldPath.peakMB + ' budgetMB=' + PHONE_PEAK_BUDGET_MB);
