export function createDeviceModelProfile(input = {}) {
  const isIOS = input.isIOS === true;
  const lowMemory = input.lowMemory === true;
  const smallScreen = input.smallScreen === true;
  const hasWebGPU = input.hasWebGPU === true;
  const deviceMemory = Number.isFinite(input.deviceMemory) ? input.deviceMemory : null;
  const constrained = isIOS || lowMemory || smallScreen;
  let conservativeModelMB = 4096;
  if (isIOS) conservativeModelMB = 300;
  else if (lowMemory) conservativeModelMB = 400;
  else if (smallScreen) conservativeModelMB = 450;
  else if (deviceMemory !== null) conservativeModelMB = Math.max(512, Math.min(4096, Math.floor(deviceMemory * 256)));
  return Object.freeze({ isIOS, lowMemory, smallScreen, hasWebGPU, deviceMemory, constrained, maxModelMB: conservativeModelMB, conservativeModelMB });
}

export function estimateModelMB(model) {
  if (Number.isFinite(model && model.sizeMB) && model.sizeMB > 0) return Math.ceil(model.sizeMB);
  if (Number.isFinite(model && model.params) && model.params > 0) return Math.ceil(model.params * 0.55 / 1e6);
  return Infinity;
}

// Unknown size is the only automatic block. A size estimate is a warning,
// not a proof that a model cannot run. The user explicitly chooses to try
// large models, and the worker reports actual download/runtime failures.
export function modelBlockReason(model) {
  const size = estimateModelMB(model);
  if (!Number.isFinite(size)) return 'model size is unknown; refusing an unbounded download';
  return '';
}

export function modelLoadWarning(model, profile) {
  const size = estimateModelMB(model);
  if (!Number.isFinite(size)) return '';
  if (size > profile.conservativeModelMB) {
    return 'Estimated ' + size + ' MB is above this device\'s conservative ' + profile.conservativeModelMB + ' MB budget. You can try it, but the browser may run out of memory or close this tab.';
  }
  return '';
}

export function modelLoadAttempts(model, profile) {
  const attempts = [];
  // WebGPU is a capability, not a desktop-only feature. Try it whenever the
  // browser exposes it, including recent mobile Safari implementations.
  if (profile.hasWebGPU) attempts.push({ dtype: 'q4f16', device: 'webgpu' });
  if (profile.constrained) {
    // Never fall back to fp32 on constrained devices. q4 and q8 are attempted
    // only after the user explicitly chooses a model in the shelf.
    attempts.push({ dtype: 'q4', device: 'wasm' }, { dtype: 'q8', device: 'wasm' });
    return attempts;
  }
  const preferred = profile.hasWebGPU ? 'webgpu' : 'wasm';
  attempts.push({ dtype: 'q4', device: preferred });
  if (preferred !== 'wasm') attempts.push({ dtype: 'q4', device: 'wasm' });
  attempts.push({ dtype: 'q8', device: 'wasm' }, { dtype: 'fp32', device: 'wasm' });
  return attempts;
}
