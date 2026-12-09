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

export function modelBlockReason(model, profile) {
  const size = estimateModelMB(model);
  if (!Number.isFinite(size)) return 'model size is unknown; refusing an unbounded download';
  if (size > profile.maxModelMB) {
    return 'estimated ' + size + ' MB exceeds this device profile limit of ' + profile.maxModelMB + ' MB';
  }
  return '';
}

export function modelLoadAttempts(model, profile) {
  const attempts = [];
  if (model && model.webgpuOnly && profile.hasWebGPU && !profile.constrained) {
    attempts.push({ dtype: 'q4f16', device: 'webgpu' });
  }
  if (profile.constrained) {
    // Avoid an fp32 fallback on phones: it can multiply the memory footprint
    // after a quantized download has already failed.
    attempts.push({ dtype: 'q4', device: 'wasm' }, { dtype: 'q8', device: 'wasm' });
    return attempts;
  }
  const preferred = profile.hasWebGPU ? 'webgpu' : 'wasm';
  attempts.push({ dtype: 'q4', device: preferred });
  if (preferred !== 'wasm') attempts.push({ dtype: 'q4', device: 'wasm' });
  attempts.push({ dtype: 'q8', device: 'wasm' }, { dtype: 'fp32', device: 'wasm' });
  return attempts;
}

export function selectAvailableDtype(requested, available, device, allowFp32 = true) {
  const shipped = Array.isArray(available) ? available : [];
  const compatible = device === 'webgpu'
    ? ['q4f16', 'q4', 'q8', 'fp16', 'fp32']
    : ['q4', 'q8', 'int8', 'uint8', ...(allowFp32 ? ['fp16', 'fp32'] : [])];
  if (device === 'webgpu' && shipped.includes('q4f16')) return 'q4f16';
  if (requested && shipped.includes(requested) && compatible.includes(requested)) return requested;
  return compatible.find((dtype) => shipped.includes(dtype)) || null;
}
