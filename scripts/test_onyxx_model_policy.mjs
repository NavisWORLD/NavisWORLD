import assert from 'node:assert/strict';
import { createDeviceModelProfile, estimateModelMB, modelBlockReason, modelRiskReason, modelLoadAttempts } from '../docs/onyxx-model-policy.mjs';

const iphone = createDeviceModelProfile({ isIOS: true, hasWebGPU: false, deviceMemory: 6 });
assert.equal(iphone.constrained, true);
assert.equal(iphone.maxModelMB, 300);
const small = { params: 135e6, sizeMB: 182 };
assert.equal(estimateModelMB(small), 182);
assert.equal(modelBlockReason(small, iphone), '');
assert.match(modelRiskReason({ params: 500e6, sizeMB: 786 }, iphone), /above this device profile/);
assert.match(modelBlockReason({ params: 500e6, sizeMB: 786 }, iphone), /above this device profile/);
assert.equal(modelBlockReason({ params: 500e6, sizeMB: 786 }, iphone, true), '');
assert.deepEqual(modelLoadAttempts(small, iphone), [
  { dtype: 'q4', device: 'wasm' },
  { dtype: 'q8', device: 'wasm' },
]);
assert.ok(!modelLoadAttempts(small, iphone).some(x => x.dtype === 'fp32'));

const iphoneGpu = createDeviceModelProfile({ isIOS: true, hasWebGPU: true, deviceMemory: 6 });
assert.deepEqual(modelLoadAttempts({ sizeMB: 997 }, iphoneGpu), [
  { dtype: 'q4f16', device: 'webgpu' },
  { dtype: 'q4', device: 'wasm' },
  { dtype: 'q8', device: 'wasm' },
]);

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
assert.match(modelBlockReason({}, desktop, true), /size is unknown/);
assert.deepEqual(modelLoadAttempts({}, desktop).slice(0, 2), [
  { dtype: 'q4f16', device: 'webgpu' },
  { dtype: 'q4', device: 'webgpu' },
]);

console.log('Onyxx model policy: mobile risk override, constrained WebGPU, quantized fallbacks, and size guards passed.');
