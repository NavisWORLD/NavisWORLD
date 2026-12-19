import assert from 'node:assert/strict';
import { createDeviceModelProfile, estimateModelMB, modelBlockReason, modelLoadWarning, modelLoadAttempts } from '../docs/onyxx-model-policy.mjs';
import { compareLedgerRows } from '../docs/zeref-brain/git-sync.mjs';

const iphone = createDeviceModelProfile({ isIOS: true, hasWebGPU: false, deviceMemory: 6 });
assert.equal(iphone.constrained, true);
assert.equal(iphone.maxModelMB, 300);
const small = { params: 135e6, sizeMB: 182 };
assert.equal(estimateModelMB(small), 182);
assert.equal(modelBlockReason(small, iphone), '');
const smol360 = { params: 360e6, sizeMB: 369 };
assert.match(modelBlockReason(smol360, iphone), /above this device's 300 MB safe model budget/);
assert.equal(modelBlockReason(smol360, createDeviceModelProfile({ hasWebGPU: true, deviceMemory: 16 })), '');
assert.equal(modelBlockReason({ params: 500e6, sizeMB: 786 }), '');
assert.match(modelLoadWarning({ params: 500e6, sizeMB: 786 }, iphone), /blocked here to avoid browser memory pressure/);
assert.deepEqual(modelLoadAttempts(small, iphone), [
  { dtype: 'q4', device: 'wasm' },
  { dtype: 'q2', device: 'wasm' },
  { dtype: 'q1', device: 'wasm' },
  { dtype: 'q8', device: 'wasm' },
  { dtype: 'int8', device: 'wasm' },
  { dtype: 'uint8', device: 'wasm' },
]);
assert.ok(!modelLoadAttempts(small, iphone).some(x => x.dtype === 'fp32'));

const desktop = createDeviceModelProfile({ hasWebGPU: true, deviceMemory: 16 });
assert.equal(desktop.maxModelMB, 4096);
assert.deepEqual(modelLoadAttempts({ webgpuOnly: true }, desktop), [
  { dtype: 'q4f16', device: 'webgpu' },
  { dtype: 'q4', device: 'webgpu' },
  { dtype: 'q2f16', device: 'webgpu' },
  { dtype: 'q2', device: 'webgpu' },
  { dtype: 'q1f16', device: 'webgpu' },
  { dtype: 'q1', device: 'webgpu' },
  { dtype: 'fp16', device: 'webgpu' },
  { dtype: 'fp32', device: 'webgpu' },
  { dtype: 'q4', device: 'wasm' },
  { dtype: 'q2', device: 'wasm' },
  { dtype: 'q1', device: 'wasm' },
  { dtype: 'q8', device: 'wasm' },
  { dtype: 'int8', device: 'wasm' },
  { dtype: 'uint8', device: 'wasm' },
  { dtype: 'fp32', device: 'wasm' },
]);

const desktopCpu = createDeviceModelProfile({ hasWebGPU: false, deviceMemory: 8 });
assert.deepEqual(modelLoadAttempts({ webgpuOnly: true }, desktopCpu), [
  { dtype: 'q4', device: 'wasm' },
  { dtype: 'q2', device: 'wasm' },
  { dtype: 'q1', device: 'wasm' },
  { dtype: 'q8', device: 'wasm' },
  { dtype: 'int8', device: 'wasm' },
  { dtype: 'uint8', device: 'wasm' },
  { dtype: 'fp32', device: 'wasm' },
]);
assert.match(modelBlockReason({}), /size is unknown/);
assert.equal(modelLoadWarning({ params: 135e6, sizeMB: 182 }, iphone), '');

const mobileGpu = createDeviceModelProfile({ isIOS: true, hasWebGPU: true, deviceMemory: null });
assert.deepEqual(modelLoadAttempts(small, mobileGpu), [
  { dtype: 'q4f16', device: 'webgpu' },
  { dtype: 'q4', device: 'webgpu' },
  { dtype: 'q2f16', device: 'webgpu' },
  { dtype: 'q2', device: 'webgpu' },
  { dtype: 'q1f16', device: 'webgpu' },
  { dtype: 'q1', device: 'webgpu' },
  { dtype: 'fp16', device: 'webgpu' },
  { dtype: 'q4', device: 'wasm' },
  { dtype: 'q2', device: 'wasm' },
  { dtype: 'q1', device: 'wasm' },
  { dtype: 'q8', device: 'wasm' },
  { dtype: 'int8', device: 'wasm' },
  { dtype: 'uint8', device: 'wasm' },
]);
assert.deepEqual(modelLoadAttempts({}, desktop).slice(0, 2), [
  { dtype: 'q4f16', device: 'webgpu' },
  { dtype: 'q4', device: 'webgpu' },
]);

assert.deepEqual(modelLoadAttempts(small, iphone, ['q8']), [{ dtype: 'q8', device: 'wasm' }]);
assert.deepEqual(modelLoadAttempts(small, iphone, ['fp32']), []);
assert.deepEqual(modelLoadAttempts(small, mobileGpu, ['q2f16', 'q1', 'fp32']), [
  { dtype: 'q2f16', device: 'webgpu' },
  { dtype: 'q1', device: 'webgpu' },
  { dtype: 'q1', device: 'wasm' },
]);
assert.deepEqual(modelLoadAttempts(small, desktop, ['q4f16', 'q8']), [
  { dtype: 'q4f16', device: 'webgpu' },
  { dtype: 'q8', device: 'wasm' },
]);
const event = (hash) => ({ hash });
assert.equal(compareLedgerRows([event('a')], [event('a')]), 'equal');
assert.equal(compareLedgerRows([event('a'), event('b')], [event('a')]), 'push');
assert.equal(compareLedgerRows([event('a')], [event('a'), event('b')]), 'pull');
assert.equal(compareLedgerRows([event('a'), event('x')], [event('a'), event('b')]), 'diverged');

console.log('Onyxx model policy: model-specific dtype filtering, large-model attempts, mobile WebGPU detection, and no constrained fp32 fallback passed. Git memory sync: append-only prefix and fork checks passed.');
