// Model load preflight: check this device before any model starts.
//
// Root cause this guards (2026-12-26 iPhone "A problem repeatedly
// occurred" while loading a model): the pinned brain load held three
// copies of the 96 MiB weights at once (the Blob parts, the whole-file
// copy the runtime fetched from the blob URL, and the weights inside
// the runtime), on top of the page, the compiled runtime, and the KV
// cache. That peak crossed the phone tab budget and Safari killed the
// tab, then the same tap repeated the same peak. Teacher loads had no
// storage or memory check at all before starting, and old model caches
// were never cleaned, so saved copies quietly ate the space a new load
// needed.
//
// This module is pure math plus small device reads, so contract tests
// can prove every refuse and downshift case without a phone. Unknown
// device facts stay labelled unknown. Nothing here loads a model.

export const MIB = 1024 * 1024;
// The phone tab budget the governor already used: 300 MB comfort guide
// times 1.5. Estimates are labelled about, never exact.
export const PHONE_PEAK_BUDGET_MB = 450;
export const STORAGE_HEADROOM_BYTES = 16 * MIB;
// Compiled runtime allowance: the ORT wasm file is 14.8 MB on disk and
// compiles to more in memory. 40 MiB is the planning allowance.
export const RUNTIME_ALLOWANCE_MB = 40;
export const PAGE_BASE_MB = 70;

// KV cache bytes for a decoder: layers x heads x head_dim, K and V,
// float32. Zeref dims (46 layers, 4 heads, head_dim 64) at 512 tokens
// is about 46 MiB, which is real memory beside the weights.
export function kvBytes(dims, seqTokens) {
  const layers = Number(dims && dims.n_layers) || 0;
  const heads = Number(dims && dims.n_heads) || 0;
  const headDim = Number(dims && dims.head_dim) || 0;
  const seq = Number(seqTokens) || 0;
  if (!layers || !heads || !headDim || !seq) return 0;
  return layers * heads * headDim * 2 * 4 * seq;
}

// Peak estimate for the pinned brain. copies counts whole-weight copies
// alive at the session-build moment: the lean path holds 2 (the bytes
// handed to the runtime plus the weights inside it). The old blob URL
// path held 3, which is the extra 96 MiB that killed the tab.
export function pinnedPeakEstimate({ onnxBytes, dims, seqTokens = 512, copies = 2 } = {}) {
  const modelMB = (Number(onnxBytes) || 0) / MIB;
  const kvMB = kvBytes(dims, seqTokens) / MIB;
  const activationMB = 16; // prefill activations plus logits, planning allowance
  const peakMB = Math.ceil(
    PAGE_BASE_MB + RUNTIME_ALLOWANCE_MB + modelMB * copies + kvMB + activationMB,
  );
  return Object.freeze({
    schema: 'zeref-pinned-peak/v1',
    modelMB: Math.round(modelMB * 10) / 10,
    copies,
    kvMB: Math.round(kvMB * 10) / 10,
    seqTokens,
    runtimeMB: RUNTIME_ALLOWANCE_MB,
    pageBaseMB: PAGE_BASE_MB,
    activationMB,
    peakMB,
  });
}

// Teacher peak mirrors the policy module formula: size times 1.8 plus
// 110 MB for the page, the worker library, dequantized buffers, and KV.
export function teacherPeakMB(sizeMB) {
  const size = Number(sizeMB);
  if (!Number.isFinite(size) || size <= 0) return Infinity;
  return Math.ceil(size * 1.8 + 110);
}

function mbText(bytes) {
  if (!Number.isFinite(bytes)) return 'unknown';
  if (bytes >= 1024 * MIB) return (bytes / (1024 * MIB)).toFixed(1) + ' GB';
  return Math.round(bytes / MIB) + ' MB';
}

// Decide before any download or session build. Returns one of:
//   go          load as planned
//   go-lean     load the pinned brain only, lean settings
//   refuse      do not start; status says why in plain words and what
//               to use instead (smaller teacher, or Talk Zeref only)
// Storage rule: a load that needs new saved space refuses when the
// browser reports less free space than the model plus headroom. A load
// already saved on this device still opens when space is tight, with a
// warning, because opening needs memory, not new storage.
export function planModelLoad(input = {}) {
  const kind = input.kind === 'teacher' ? 'teacher' : 'pinned';
  const name = input.name || (kind === 'teacher' ? 'that teacher model' : 'her brain');
  const modelBytes = Number(input.modelBytes) || 0;
  const peakMB = Number(input.peakMB);
  const budgetMB = Number(input.budgetMB) || PHONE_PEAK_BUDGET_MB;
  const constrained = input.constrained === true;
  const safeMode = input.safeMode === true;
  const failures = Number(input.failures) || 0;
  const storage = input.storage || {};
  const quota = Number.isFinite(storage.quota) ? storage.quota : null;
  const usage = Number.isFinite(storage.usage) ? storage.usage : null;
  const alreadyCachedBytes = Math.max(0, Number(input.alreadyCachedBytes) || 0);
  const freeBytes = quota !== null && usage !== null ? Math.max(0, quota - usage) : null;
  const needBytes = Math.max(0, modelBytes - alreadyCachedBytes) + STORAGE_HEADROOM_BYTES;
  const storageKnown = freeBytes !== null;
  const storageTight = storageKnown && freeBytes < needBytes;
  const alreadySaved = modelBytes > 0 && alreadyCachedBytes >= modelBytes;
  const base = {
    schema: 'zeref-model-preflight/v1', kind, name, peakMB, budgetMB,
    storageKnown, freeBytes, needBytes, alreadySaved,
    deviceMemoryGB: Number.isFinite(input.deviceMemoryGB) ? input.deviceMemoryGB : null,
    hardwareConcurrency: Number.isFinite(input.hardwareConcurrency) ? input.hardwareConcurrency : null,
    webgpu: input.webgpu || 'unknown',
  };
  if (safeMode && kind === 'teacher') {
    return Object.freeze({ ...base, decision: 'refuse', reason: 'safe-mode',
      status: 'Safe mode is on because model loads kept crashing this tab, so teacher models stay off for now. Talk to Zeref only: tap Wake and she answers on her own. Reset safe mode from the note at the top when you are ready to try a teacher again.' });
  }
  if (failures >= 2 && kind === 'teacher') {
    return Object.freeze({ ...base, decision: 'refuse', reason: 'repeated-failures',
      status: 'Model loads failed twice in a row on this device, so ' + name + ' will not start again right now. That stops the crash loop. Talk to Zeref only: tap Wake and she answers on her own.' });
  }
  if (storageTight && !alreadySaved) {
    return Object.freeze({ ...base, decision: 'refuse', reason: 'storage',
      status: 'Not enough free space on this device for ' + name + '. It needs about ' + mbText(needBytes) + ' free and this browser reports about ' + mbText(freeBytes) + ' free. Nothing was downloaded and nothing crashed. Free up space, or tap Wake to talk to Zeref only with the copy already saved here.' });
  }
  if (constrained && Number.isFinite(peakMB) && peakMB > budgetMB) {
    if (kind === 'teacher') {
      const smaller = input.smallerName
        ? ' Use ' + input.smallerName + ' instead, it fits this phone, or tap Wake to talk to Zeref only.'
        : ' Tap Wake to talk to Zeref only, her brain fits this phone.';
      return Object.freeze({ ...base, decision: 'refuse', reason: 'memory',
        status: name + ' needs about ' + peakMB + ' MB of memory at its biggest moment, and this phone tab budget is about ' + budgetMB + ' MB, so it would likely crash the page. It was not started.' + smaller });
    }
    return Object.freeze({ ...base, decision: 'go-lean', reason: 'memory-lean',
      status: 'Her brain needs about ' + peakMB + ' MB at its biggest moment against a phone budget of about ' + budgetMB + ' MB, so it loads the lean way: one model only, no dice table, shorter memory of the chat. Talk Zeref only, no teacher beside her.' });
  }
  const lean = safeMode || failures >= 2 || (constrained && kind === 'pinned');
  return Object.freeze({ ...base, decision: lean ? 'go-lean' : 'go',
    reason: lean ? 'lean' : 'fits',
    status: (alreadySaved
      ? name + ' is already saved on this device, so nothing downloads. '
      : name + ' needs about ' + mbText(modelBytes) + ' of space. ')
      + 'Biggest memory moment about ' + (Number.isFinite(peakMB) ? peakMB + ' MB' : 'unknown')
      + ' against a budget of about ' + budgetMB + ' MB. One model at a time.'
      + (storageTight ? ' Space is tight, so a new saved copy may not stick, but the saved copy still opens.' : '')
      + (storageKnown ? ' Free space about ' + mbText(freeBytes) + '.' : ' This browser does not report free space, so that part is unknown.') });
}

// Read what this browser will tell us. Every missing fact stays null or
// unknown and the status words say so. iOS Safari does not report
// deviceMemory, and WebGPU limits vary, so neither is ever invented.
export async function gatherDeviceFacts(env = globalThis) {
  const nav = (env && env.navigator) || {};
  const facts = {
    isIOS: /iPhone|iPad|iPod/.test(nav.userAgent || '')
      || (nav.platform === 'MacIntel' && (nav.maxTouchPoints || 0) > 1),
    deviceMemoryGB: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null,
    hardwareConcurrency: typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : null,
    storage: { quota: null, usage: null, persisted: null },
    webgpu: 'unknown',
    webgpuMaxBufferMB: null,
  };
  try {
    if (nav.storage && typeof nav.storage.estimate === 'function') {
      const est = await nav.storage.estimate();
      if (est && Number.isFinite(est.quota)) facts.storage.quota = est.quota;
      if (est && Number.isFinite(est.usage)) facts.storage.usage = est.usage;
    }
    if (nav.storage && typeof nav.storage.persisted === 'function') {
      facts.storage.persisted = await nav.storage.persisted();
    }
  } catch { /* storage facts unknown in this browser */ }
  try {
    if (nav.gpu && typeof nav.gpu.requestAdapter === 'function') {
      const adapter = await Promise.race([
        nav.gpu.requestAdapter(),
        new Promise((resolve) => setTimeout(() => resolve(null), 1500)),
      ]);
      if (adapter) {
        facts.webgpu = 'available';
        const maxBuffer = adapter.limits && adapter.limits.maxBufferSize;
        if (Number.isFinite(maxBuffer)) facts.webgpuMaxBufferMB = Math.round(maxBuffer / MIB);
      } else {
        facts.webgpu = 'unavailable';
      }
    } else {
      facts.webgpu = 'unavailable';
    }
  } catch { facts.webgpu = 'unknown'; }
  return facts;
}

// Delete stale saved model copies and report what went, in plain
// counts. Stale means: old pinned brain copies that are not the current
// checkpoint, whole old brain caches, and teacher copies for models
// other than the one about to load (or all teacher copies when the
// caller asks, before a pinned download that needs the space). Sizes
// come from saved headers only; a missing size stays unknown and is
// never guessed. The current brain copy and the chosen teacher copy
// are never deleted here.
export async function evictStaleModelCaches(opts = {}) {
  const cachesImpl = opts.cachesImpl
    || (typeof caches !== 'undefined' ? caches : null);
  const receipt = { deletedEntries: 0, deletedCaches: 0, freedBytesKnown: 0, unknownSizes: 0 };
  if (!cachesImpl || typeof cachesImpl.keys !== 'function') return receipt;
  const keepBrainSha = opts.keepBrainSha || null;
  const keepTeacherId = opts.keepTeacherId || null;
  const teacherMode = opts.teacherMode || 'others'; // others, all, none
  const sizeOf = async (cache, req) => {
    try {
      const hit = await cache.match(req);
      const len = hit && hit.headers && typeof hit.headers.get === 'function'
        ? Number(hit.headers.get('content-length')) : NaN;
      if (Number.isFinite(len) && len > 0) receipt.freedBytesKnown += len;
      else receipt.unknownSizes += 1;
    } catch { receipt.unknownSizes += 1; }
  };
  try {
    for (const name of await cachesImpl.keys()) {
      if (/zeref-brain/.test(name) && name !== 'zeref-brain-v1') {
        if (await cachesImpl.delete(name)) receipt.deletedCaches += 1;
        continue;
      }
      if (name === 'zeref-brain-v1' && keepBrainSha) {
        const cache = await cachesImpl.open(name);
        for (const req of await cache.keys()) {
          if (!String(req.url || req).endsWith(keepBrainSha)) {
            await sizeOf(cache, req);
            if (await cache.delete(req)) receipt.deletedEntries += 1;
          }
        }
      }
      if (name === 'transformers-cache' && teacherMode !== 'none') {
        const cache = await cachesImpl.open(name);
        for (const req of await cache.keys()) {
          const url = String(req.url || req);
          const keep = teacherMode === 'others' && keepTeacherId
            && (url.includes(keepTeacherId) || url.includes(encodeURIComponent(keepTeacherId)));
          if (!keep) {
            await sizeOf(cache, req);
            if (await cache.delete(req)) receipt.deletedEntries += 1;
          }
        }
      }
    }
  } catch { /* cache cleanup is best effort; the load check still runs */ }
  return receipt;
}

export function evictReceiptText(receipt) {
  if (!receipt || (!receipt.deletedEntries && !receipt.deletedCaches)) return '';
  const freed = receipt.freedBytesKnown > 0
    ? ' about ' + mbText(receipt.freedBytesKnown) + ' freed' : '';
  return 'Cleaned old saved model copies from this device: '
    + receipt.deletedEntries + ' saved pieces'
    + (receipt.deletedCaches ? ' and ' + receipt.deletedCaches + ' old saved sets' : '')
    + freed + '. The current brain and the model you picked were kept.';
}

// One resident model, proven in order: the old model is fully unloaded
// and awaited before the new load is even called. If unload fails, the
// new load never starts, so two sessions can never sit in memory at
// once and stack their peaks.
export async function swapResident({ unload, load, log } = {}) {
  const note = typeof log === 'function' ? log : () => {};
  if (typeof unload === 'function') {
    note('unload-start');
    await unload();
    note('unload-done');
  }
  note('load-start');
  const result = await load();
  note('load-done');
  return result;
}
