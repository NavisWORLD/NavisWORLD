import assert from 'node:assert/strict';
import { createDeviceModelProfile, estimateModelMB, modelBlockReason, modelLoadAttempts, selectAvailableDtype } from '../docs/onyxx-model-policy.mjs';

const iphone = createDeviceModelProfile({ isIOS: true, hasWebGPU: false, deviceMemory: 6 });
assert.equal(iphone.constrained, true);
assert.equal(iphone.maxModelMB, 300);
const small = { params: 135e6, sizeMB: 182 };
assert.equal(estimateModelMB(small), 182);
assert.equal(modelBlockReason(small, iphone), '');
assert.match(modelBlockReason({ params: 500e6, sizeMB: 786 }, iphone), /exceeds/);
assert.deepEqual(modelLoadAttempts(small, iphone), [
  { dtype: 'q4', device: 'wasm' },
  { dtype: 'q8', device: 'wasm' },
]);
assert.ok(!modelLoadAttempts(small, iphone).some(x => x.dtype === 'fp32'));

const desktop = createDeviceModelProfile({ hasWebGPU: true, deviceMemory: 16 });
assert.equal(desktop.maxModelMB, 4096);
assert.deepEqual(modelLoadAttempts({ webgpuOnly: true }, desktop), [
  { dtype: 'q4f16', device: 'webgpu' },
  { dtype: 'q4', device: 'webgpu' },
  { dtype: 'q4', device: 'wasm' },
  { dtype: 'q8', device: 'wasm' },
  { dtype: 'fp32', device: 'wasm' },
]);

const desktopCpu = createDeviceModelProfile({ hasWebGPU: false, deviceMemory: 8 });
assert.deepEqual(modelLoadAttempts({ webgpuOnly: true }, desktopCpu), [
  { dtype: 'q4', device: 'wasm' },
  { dtype: 'q8', device: 'wasm' },
  { dtype: 'fp32', device: 'wasm' },
]);
assert.match(modelBlockReason({}, desktop), /size is unknown/);
assert.deepEqual(modelLoadAttempts({}, desktop).slice(0, 2), [
  { dtype: 'q4f16', device: 'webgpu' },
  { dtype: 'q4', device: 'webgpu' },
]);

assert.equal(selectAvailableDtype('q4', ['q8', 'fp32'], 'wasm'), 'q8');
assert.equal(selectAvailableDtype('q4', ['q4f16', 'q8'], 'webgpu'), 'q4f16');
assert.equal(selectAvailableDtype('q4', ['q4f16'], 'wasm'), null);
assert.equal(selectAvailableDtype('q4', ['fp32'], 'wasm'), 'fp32');
assert.equal(selectAvailableDtype('q4', [], 'wasm'), null);
assert.equal(selectAvailableDtype('q4', ['fp32'], 'wasm', false), null);
assert.equal(selectAvailableDtype('q4', ['fp32'], 'wasm', true), 'fp32');
console.log('Onyxx model policy: mobile limits, no phone fp32 fallback, WebGPU fallback, and size guards passed.');
