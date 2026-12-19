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
export function modelBlockReason(model, profile = null) {
  const size = estimateModelMB(model);
  if (!Number.isFinite(size)) return 'model size is unknown; refusing an unbounded download';
  if (profile && profile.constrained && Number.isFinite(profile.maxModelMB) && size > profile.maxModelMB) {
    return 'estimated model files are ' + size + ' MB, above this device\'s ' + profile.maxModelMB + ' MB safe model budget; choose a smaller voice to avoid a browser memory reset';
  }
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

export function modelLoadAttempts(model, profile, availableDtypes = null) {
  const attempts = [];
  const add = (dtype, device) => {
    if (!Array.isArray(availableDtypes) || availableDtypes.includes(dtype)) attempts.push({ dtype, device });
  };
  // Prefer the model's actual published low-bit variants. The physics runtime
  // coordinates this order; ModelRegistry is the authority on file existence.
  if (profile.hasWebGPU) {
    add('q4f16', 'webgpu');
    add('q4', 'webgpu');
    add('q2f16', 'webgpu');
    add('q2', 'webgpu');
    add('q1f16', 'webgpu');
    add('q1', 'webgpu');
    add('fp16', 'webgpu');
    if (!profile.constrained) add('fp32', 'webgpu');
  }
  add('q4', 'wasm');
  add('q2', 'wasm');
  add('q1', 'wasm');
  add('q8', 'wasm');
  add('int8', 'wasm');
  add('uint8', 'wasm');
  if (!profile.constrained) add('fp32', 'wasm');
  return attempts;
}
