import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  workerPoolSize, deviceComputeConsent, setDeviceComputeConsent,
  probeDeviceCompute, governorAllows, hebbianStep, noveltyScore,
  foldDigestLines, DeviceComputeRunner, MAX_WORKERS,
} from '../docs/onyxx-device-compute.mjs';

// Pool bounded by cores, capped, leaves headroom.
assert.equal(workerPoolSize(8), MAX_WORKERS);
assert.equal(workerPoolSize(4), 3);
assert.equal(workerPoolSize(1), 1);
assert.equal(workerPoolSize(undefined), 1);

// Consent default off, persisted only on explicit toggle.
const store = new Map();
const storage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, v),
  removeItem: (k) => store.delete(k),
};
assert.equal(deviceComputeConsent(storage).enabled, false);
setDeviceComputeConsent(storage, true, new Date('2026-12-19T00:00:00Z'));
assert.equal(deviceComputeConsent(storage).enabled, true);
assert.equal(deviceComputeConsent(storage).consentedAt, '2026-12-19T00:00:00.000Z');
setDeviceComputeConsent(storage, false);
assert.equal(deviceComputeConsent(storage).enabled, false);

// Probe honest Unavailable without APIs.
const probe = await probeDeviceCompute({ hardwareConcurrency: 6 });
assert.equal(probe.workers, 4);
assert.equal(probe.webgpu, 'Unavailable');
assert.equal(probe.battery, 'Unavailable');
assert.equal(probe.thermal, 'Unavailable');
const gpuProbe = await probeDeviceCompute({
  hardwareConcurrency: 4,
  gpu: { requestAdapter: async () => ({}) },
  getBattery: async () => ({ level: 0.5, charging: false }),
});
assert.equal(gpuProbe.webgpu, 'available');
assert.equal(gpuProbe.battery, '50%, not charging');

// Governor: low battery pauses, charging or unknown allows.
assert.equal(governorAllows({ batteryLevel: 0.1, charging: false }).allowed, false);
assert.equal(governorAllows({ batteryLevel: 0.1, charging: true }).allowed, true);
assert.equal(governorAllows({}).allowed, true);

// Task math.
const h = hebbianStep([[0, 0], [0, 0]], [1, 0], [1, 0], 0.1);
assert.ok(h.deltaNorm > 0);
assert.equal(h.matrix[0][0], 0.1);
assert.equal(noveltyScore('moon light', ['moon light']), 0);
assert.ok(noveltyScore('zebra stripe', ['moon light']) > 0.9);
const fold = foldDigestLines(['a '.repeat(100), 'short'], 50);
assert.equal(fold.dropped, 0);
assert.equal(fold.folded, 2);

// Runner: progress, checkpoint, cancel, resume with a fake worker.
class FakeWorker {
  constructor() { this.listeners = []; }
  addEventListener(kind, fn) { if (kind === 'message') this.listeners.push(fn); }
  removeEventListener(kind, fn) { this.listeners = this.listeners.filter((f) => f !== fn); }
  postMessage(msg) {
    const result = { scores: [msg.payload.topics.length] };
    queueMicrotask(() => this.listeners.forEach((f) => f({ data: { id: msg.id, ok: true, result } })));
  }
  terminate() {}
}
setDeviceComputeConsent(storage,true);
let progress = [];
const runner = new DeviceComputeRunner({
  storage, workerFactory: () => new FakeWorker(),
  onProgress: (p) => progress.push(p.done),
});
const done = await runner.run('novelty', [{ topics: ['a'], seen: [] }, { topics: ['b', 'c'], seen: [] }]);
assert.equal(done.status, 'done');
assert.deepEqual(progress, [1, 2]);
assert.equal(runner.readCheckpoint(), null);

const runner2 = new DeviceComputeRunner({ storage, workerFactory: () => new FakeWorker() });
const cancelled = await runner2.run('novelty',
  [{ topics: ['a'], seen: [] }, { topics: ['b'], seen: [] }], { resumeFrom: 2, priorResults: [{ scores: [1] }, { scores: [1] }] });
assert.equal(cancelled.status, 'done');

// Index contract: consent words, default off, no refresh language.
const html = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');
assert.match(html, /settings-device-compute/);
assert.match(html, /Use this device to help Zeref think: off/);
assert.match(html, /only while this page is open/);
assert.match(html, /battery and make the device warm/);
assert.match(html, /Nothing runs in the background/);
assert.match(html, /No data leaves this device/);
const boot = readFileSync(new URL('../docs/boot-guard.js', import.meta.url), 'utf8');
assert.match(boot, /onyxx-device-compute\.mjs/);
const mod = readFileSync(new URL('../docs/onyxx-device-compute.mjs', import.meta.url), 'utf8');
assert.doesNotMatch(mod, /location\.reload/);

console.log('test_onyxx_device_compute PASS');

// Consent is enforced by the actual runner. Cancel settles an in-flight
// worker even if it never replies, and records the completed prefix.
setDeviceComputeConsent(storage,false);
const denied=await runner.run('novelty',[{topics:['x'],seen:[]}]);
assert.equal(denied.status,'denied');assert.equal(runner.workers.length,0);
setDeviceComputeConsent(storage,true);
class HangingWorker extends FakeWorker {postMessage(){} terminate(){this.stopped=true;}}
const w=new HangingWorker();
const waiting=new DeviceComputeRunner({storage,workerFactory:()=>w});
const task=waiting.run('novelty',[{topics:['x'],seen:[]}]);waiting.cancel();
assert.equal((await task).status,'cancelled');assert.equal(waiting.readCheckpoint().nextChunk,0);
assert.equal(w.stopped,true);assert.equal(waiting.pending.size,0);
const chat=readFileSync(new URL('../docs/chat.js',import.meta.url),'utf8');
const models=readFileSync(new URL('../docs/onyxx-models.mjs',import.meta.url),'utf8');
assert.match(chat,/hostConsent:m.deviceHostConsent\(\)/);
assert.match(chat,/__zerefStopDeviceModels=async/);
assert.match(chat,/brainLoadAbort\?\.abort\(\)/);
assert.match(models,/if\(loading\)cancelLoad\(\)/);
assert.match(mod,/await window.__zerefStopDeviceModels\?\.\(\)/);
assert.match(mod,/physical free RAM unavailable/);
console.log('Device consent and stop: real allocator, release, interrupted worker, truthful availability PASS');
