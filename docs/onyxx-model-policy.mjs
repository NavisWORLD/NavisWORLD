export function createDeviceModelProfile(input = {}) {
  const isIOS = input.isIOS === true;
  const lowMemory = input.lowMemory === true;
  const smallScreen = input.smallScreen === true;
  const hasWebGPU = input.hasWebGPU === true;
  const deviceMemory = Number.isFinite(input.deviceMemory) ? input.deviceMemory : null;
  const constrained = isIOS || lowMemory || smallScreen;
  let maxModelMB = 4096;
  if (isIOS) maxModelMB = 300;
  else if (lowMemory) maxModelMB = 400;
  else if (smallScreen) maxModelMB = 450;
  else if (deviceMemory !== null) maxModelMB = Math.max(512, Math.min(4096, Math.floor(deviceMemory * 256)));
  return Object.freeze({ isIOS, lowMemory, smallScreen, hasWebGPU, deviceMemory, constrained, maxModelMB });
}

export function estimateModelMB(model) {
  if (Number.isFinite(model && model.sizeMB) && model.sizeMB > 0) return Math.ceil(model.sizeMB);
  if (Number.isFinite(model && model.params) && model.params > 0) return Math.ceil(model.params * 0.55 / 1e6);
  return Infinity;
}

export function modelRiskReason(model, profile) {
  const size = estimateModelMB(model);
  if (!Number.isFinite(size)) return 'model size is unknown; refusing an unbounded download';
  if (size > profile.maxModelMB) {
    return 'estimated ' + size + ' MB is above this device profile\'s recommended ' + profile.maxModelMB + ' MB budget';
  }
  return '';
}

export function modelBlockReason(model, profile, allowRisky = false) {
  const size = estimateModelMB(model);
  if (!Number.isFinite(size)) return 'model size is unknown; refusing an unbounded download';
  if (allowRisky) return '';
  return modelRiskReason(model, profile);
}

export function modelLoadAttempts(model, profile) {
  const attempts = [];
  // WebGPU is worth trying even on a constrained device when it is exposed.
  // q4f16 is the low-footprint LLM path; WASM remains the compatibility fallback.
  if (profile.hasWebGPU) attempts.push({ dtype: 'q4f16', device: 'webgpu' });
  if (profile.constrained) {
    // Never fall back to fp32 on a constrained device. The user can explicitly
    // opt into a larger model, but we still keep its execution quantized.
    attempts.push({ dtype: 'q4', device: 'wasm' }, { dtype: 'q8', device: 'wasm' });
    return attempts;
  }
  if (profile.hasWebGPU) attempts.push({ dtype: 'q4', device: 'webgpu' });
  attempts.push({ dtype: 'q4', device: 'wasm' }, { dtype: 'q8', device: 'wasm' }, { dtype: 'fp32', device: 'wasm' });
  return attempts;
}

