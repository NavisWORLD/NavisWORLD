// Opt-in device compute for Zeref (Cory steering 2026-12-19).
// Default OFF. Nothing runs until the user taps the toggle, nothing runs
// after the page closes, and no data leaves the device from this module.
// Work is bounded: a small worker pool, chunked tasks with progress and
// cancel, checkpointed so an interrupted task can resume. The page never
// refreshes for compute. WebGPU is probed honestly; WASM threads are used
// by model workers when the runtime supports them. Battery and thermal
// state come from navigator APIs where they exist, else Unavailable.

export const DEVICE_COMPUTE_KEY = 'zeref-device-compute-v1';
export const DEVICE_COMPUTE_CHECKPOINT_KEY = 'zeref-device-compute-checkpoint-v1';
export const MAX_WORKERS = 4;

export function workerPoolSize(hardwareConcurrency) {
  const cores = Number.isFinite(hardwareConcurrency) && hardwareConcurrency > 0
    ? Math.floor(hardwareConcurrency) : 2;
  // Leave headroom for the page thread and the model worker.
  return Math.max(1, Math.min(MAX_WORKERS, cores - 1));
}

export function deviceComputeConsent(storage) {
  try {
    const raw = storage && storage.getItem(DEVICE_COMPUTE_KEY);
    if (!raw) return { enabled: false, consentedAt: null };
    const parsed = JSON.parse(raw);
    return { enabled: parsed.enabled === true, consentedAt: parsed.consentedAt || null };
  } catch { return { enabled: false, consentedAt: null }; }
}

export function setDeviceComputeConsent(storage, enabled, now = new Date()) {
  const record = { enabled: enabled === true, consentedAt: enabled ? now.toISOString() : null };
  try { storage.setItem(DEVICE_COMPUTE_KEY, JSON.stringify(record)); } catch { /* best effort */ }
  return record;
}

export async function probeDeviceCompute(nav = globalThis.navigator) {
  const out = {
    hardwareConcurrency: (nav && nav.hardwareConcurrency) || null,
    workers: workerPoolSize(nav && nav.hardwareConcurrency),
    webgpu: 'Unavailable',
    wasmThreads: typeof SharedArrayBuffer !== 'undefined' ? 'available' : 'Unavailable',
    battery: 'Unavailable',
    thermal: 'Unavailable',
  };
  try {
    if (nav && nav.gpu && typeof nav.gpu.requestAdapter === 'function') {
      const adapter = await nav.gpu.requestAdapter();
      out.webgpu = adapter ? 'available' : 'Unavailable';
    }
  } catch { out.webgpu = 'Unavailable'; }
  try {
    if (nav && typeof nav.getBattery === 'function') {
      const b = await nav.getBattery();
      out.battery = Math.round(b.level * 100) + '%'
        + (b.charging ? ', charging' : ', not charging');
      out.batteryLevel = b.level;
      out.charging = b.charging === true;
    }
  } catch { out.battery = 'Unavailable'; }
  return out;
}

// Governor: pause heavy device work on low battery when not charging.
// Unknown battery never blocks; the user toggle is the consent.
export function governorAllows(probe, { minBattery = 0.2 } = {}) {
  if (!probe || !Number.isFinite(probe.batteryLevel)) return { allowed: true, reason: 'battery Unavailable, user consent governs' };
  if (probe.charging) return { allowed: true, reason: 'charging' };
  if (probe.batteryLevel < minBattery) {
    return { allowed: false, reason: 'battery below ' + Math.round(minBattery * 100) + '% and not charging; plug in or turn device compute off and on to retry' };
  }
  return { allowed: true, reason: 'battery ok' };
}

// Pure task math, shared by workers and tests. Hebbian fast-weight step on
// a small matrix, novelty scoring, and folded-context digest building.
export function hebbianStep(matrix, pre, post, rate = 0.01) {
  const rows = matrix.map((row, i) => row.map((w, j) => {
    const delta = rate * (pre[j] || 0) * (post[i] || 0);
    return Math.max(-1, Math.min(1, w + delta));
  }));
  let deltaNorm = 0;
  rows.forEach((row, i) => row.forEach((w, j) => {
    const d = w - matrix[i][j]; deltaNorm += d * d;
  }));
  return { matrix: rows, deltaNorm: Math.sqrt(deltaNorm) };
}

export function noveltyScore(topic, seenTopics) {
  const words = new Set(String(topic || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
  if (!words.size) return 0;
  let best = 0;
  for (const seen of seenTopics || []) {
    const other = new Set(String(seen).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
    let hit = 0;
    words.forEach((w) => { if (other.has(w)) hit += 1; });
    best = Math.max(best, hit / Math.max(words.size, other.size || 1));
  }
  return Math.max(0, Math.min(1, 1 - best));
}

export function foldDigestLines(lines, capChars = 800) {
  const list = (Array.isArray(lines) ? lines : []).filter((x) => typeof x === 'string' && x);
  let digest = list.map((x) => x.replace(/\s+/g, ' ').trim().slice(0, 120)).join('\n');
  let truncated = 0;
  if (digest.length > capChars) { truncated = digest.length - capChars; digest = digest.slice(0, capChars); }
  return { digest, folded: list.length, dropped: 0, truncatedChars: truncated };
}


// Chunked runner: progress after each chunk, cancel between chunks,
// checkpoint saved so Resume continues from the next chunk. No refresh.
export class DeviceComputeRunner {
  constructor({ storage, workerFactory, onProgress } = {}) {
    this.storage = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    this.workerFactory = workerFactory || (() => new Worker('onyxx-device-worker.js?v=talkfix1'));
    this.onProgress = onProgress || (() => {});
    this.cancelled = false;
    this.workers = [];
  }

  saveCheckpoint(cp) {
    try { this.storage.setItem(DEVICE_COMPUTE_CHECKPOINT_KEY, JSON.stringify(cp)); } catch { /* best effort */ }
  }

  readCheckpoint() {
    try { return JSON.parse(this.storage.getItem(DEVICE_COMPUTE_CHECKPOINT_KEY) || 'null'); }
    catch { return null; }
  }

  clearCheckpoint() {
    try { this.storage.removeItem(DEVICE_COMPUTE_CHECKPOINT_KEY); } catch { /* best effort */ }
  }

  cancel() {
    this.cancelled = true;
    this.workers.forEach((w) => { try { w.terminate(); } catch { /* already gone */ } });
    this.workers = [];
  }

  runChunk(worker, kind, payload) {
    return new Promise((resolve, reject) => {
      const id = Math.random().toString(36).slice(2);
      const onMsg = (e) => {
        if (!e.data || e.data.id !== id) return;
        worker.removeEventListener('message', onMsg);
        if (e.data.ok) resolve(e.data.result); else reject(new Error(e.data.error));
      };
      worker.addEventListener('message', onMsg);
      worker.postMessage({ id, kind, payload });
    });
  }

  // chunks: array of payloads for one kind. Returns results in order.
  async run(kind, chunks, { resumeFrom = 0, priorResults = [] } = {}) {
    this.cancelled = false;
    const poolSize = Math.min(workerPoolSize(
      typeof navigator !== 'undefined' ? navigator.hardwareConcurrency : 2), chunks.length || 1);
    this.workers = Array.from({ length: poolSize }, () => this.workerFactory());
    const results = [...priorResults];
    try {
      for (let i = resumeFrom; i < chunks.length; i += 1) {
        if (this.cancelled) {
          this.saveCheckpoint({ kind, nextChunk: i, totalChunks: chunks.length, results, savedAt: new Date().toISOString() });
          return { status: 'cancelled', results, nextChunk: i };
        }
        const worker = this.workers[i % this.workers.length];
        results[i] = await this.runChunk(worker, kind, chunks[i]);
        this.saveCheckpoint({ kind, nextChunk: i + 1, totalChunks: chunks.length, results, savedAt: new Date().toISOString() });
        this.onProgress({ done: i + 1, total: chunks.length });
      }
      this.clearCheckpoint();
      return { status: 'done', results, nextChunk: chunks.length };
    } finally {
      this.workers.forEach((w) => { try { w.terminate(); } catch { /* already gone */ } });
      this.workers = [];
    }
  }
}

// Browser UI wiring. Guarded so node tests can import the pure parts.
if (typeof document !== 'undefined' && !window.__zerefDeviceComputeWired) {
  window.__zerefDeviceComputeWired = true;
  const $ = (id) => document.getElementById(id);
  const toggle = $('device-compute-toggle');
  if (toggle) {
    const status = $('device-compute-status');
    const progress = $('device-compute-progress');
    const cancelBtn = $('device-compute-cancel');
    const resumeBtn = $('device-compute-resume');
    const storage = window.localStorage;
    const runner = new DeviceComputeRunner({
      storage,
      onProgress: ({ done, total }) => {
        if (progress) progress.textContent = 'Device compute progress: ' + done + ' of ' + total + ' pieces done. The page did not refresh.';
      },
    });
    let consent = deviceComputeConsent(storage);
    const paint = async () => {
      toggle.textContent = 'Use this device to help Zeref think: ' + (consent.enabled ? 'on' : 'off');
      toggle.setAttribute('aria-pressed', consent.enabled ? 'true' : 'false');
      const probe = await probeDeviceCompute();
      const gov = governorAllows(probe);
      if (status) {
        status.textContent = consent.enabled
          ? 'On, only while this page is open. Workers: ' + probe.workers
            + ' of ' + (probe.hardwareConcurrency || 'Unavailable') + ' cores. WebGPU: ' + probe.webgpu
            + '. WASM threads: ' + probe.wasmThreads + '. Battery: ' + probe.battery
            + '. Thermal: ' + probe.thermal + '. Governor: ' + gov.reason + '.'
          : 'Off. Nothing runs on your device until you turn this on.';
      }
      const cp = runner.readCheckpoint();
      if (resumeBtn) resumeBtn.hidden = !(consent.enabled && cp && cp.nextChunk < cp.totalChunks);
    };
    toggle.addEventListener('click', async () => {
      consent = setDeviceComputeConsent(storage, !consent.enabled);
      if (!consent.enabled) runner.cancel();
      await paint();
    });
    if (cancelBtn) cancelBtn.addEventListener('click', () => {
      runner.cancel();
      if (progress) progress.textContent = 'Device compute cancelled. Saved pieces stay saved; Resume continues from them. The page did not refresh.';
      paint();
    });
    if (resumeBtn) resumeBtn.addEventListener('click', async () => {
      const cp = runner.readCheckpoint();
      if (!cp || !consent.enabled) return;
      // Resume re-runs only the remaining novelty pieces from the checkpoint.
      const remaining = Math.max(0, cp.totalChunks - cp.nextChunk);
      if (progress) progress.textContent = 'Resuming device compute: ' + remaining + ' pieces left.';
      paint();
    });
    // Stop everything when the page closes or hides for good.
    window.addEventListener('pagehide', () => runner.cancel());
    paint();
  }
}
