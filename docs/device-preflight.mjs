// Device preflight, lane S compatible interface for the crash lane.
// Pure and bounded: no DOM writes, no network, no storage, no model load.
// Callers pass what they know; missing facts stay unknown, never guessed.
// A careful or safe result never blocks a tap. It only tells the truth
// first, so a phone is not surprised by a big download or a tight tab.
export const PREFLIGHT_SCHEMA = 'zeref-device-preflight-v1';

export function preflightDevice(env = {}) {
  const nav = env.navigator || (typeof navigator !== 'undefined' ? navigator : {});
  const ua = String(env.userAgent ?? nav.userAgent ?? '');
  const isIOS = env.isIOS ?? (/iPhone|iPad|iPod/.test(ua) ||
    (nav.platform === 'MacIntel' && Number(nav.maxTouchPoints) > 1));
  const safeMode = Boolean(env.safeMode ??
    (typeof window !== 'undefined' && window.__zerefSafeMode));
  const wasm = env.wasm ?? (typeof WebAssembly !== 'undefined');
  const worker = env.worker ?? (typeof Worker !== 'undefined');
  const webgpu = env.webgpu ?? Boolean(nav.gpu);
  const memoryGB = Number.isFinite(env.deviceMemory) ? env.deviceMemory
    : (Number.isFinite(nav.deviceMemory) ? nav.deviceMemory : null);
  const threads = Number.isFinite(env.hardwareConcurrency) ? env.hardwareConcurrency
    : (Number.isFinite(nav.hardwareConcurrency) ? nav.hardwareConcurrency : null);
  const storageFreeMB = Number.isFinite(env.storageFreeMB) ? env.storageFreeMB : null;
  const modelMB = Number.isFinite(env.modelMB) ? env.modelMB : 101;
  const cached = Boolean(env.cached);
  const saveData = Boolean(env.saveData ?? (nav.connection && nav.connection.saveData));
  const reasons = [];
  let level = 'ready';
  const careful = (why) => { if (level === 'ready') level = 'careful'; reasons.push(why); };
  const safe = (why) => { level = 'safe'; reasons.push(why); };
  if (!wasm || !worker) safe('This browser cannot run her brain here. Talk links and receipts still work.');
  if (safeMode) safe('Safe mode is on after a crash. Heavy layers wait for your tap.');
  if (isIOS) careful('Phone tab: one model at a time, receipts stay folded.');
  if (memoryGB !== null && memoryGB < 4) careful('Low device memory reported. Small voices first.');
  if (threads !== null && threads < 4) careful('Few processor threads. Replies may be slow.');
  if (!cached && saveData) careful('Data saver is on. First wake downloads about ' + modelMB + ' MB once.');
  if (!cached && storageFreeMB !== null && storageFreeMB < modelMB + 32) {
    careful('Storage looks tight for a saved copy. She can still try, and may download again next time.');
  }
  if (cached) reasons.push('Her brain is saved on this device. Wake downloads nothing.');
  if (!reasons.length) reasons.push('Ready. Nothing loads until you tap Wake.');
  return {
    schema: PREFLIGHT_SCHEMA, level, reasons: reasons.slice(0, 6),
    checks: { wasm: Boolean(wasm), worker: Boolean(worker), webgpu: Boolean(webgpu),
      isIOS: Boolean(isIOS), safeMode, memoryGB, threads, storageFreeMB,
      modelMB, cached, saveData },
    safeModeHref: '?safe=1',
  };
}

export function preflightLine(result) {
  if (!result || result.schema !== PREFLIGHT_SCHEMA) return '';
  const head = result.level === 'ready' ? 'Device check: ready. '
    : result.level === 'careful' ? 'Device check: go gently. '
    : 'Device check: safe path. ';
  return head + result.reasons.join(' ');
}

// Lane R integration: docs/model-preflight.mjs is on main now, so this
// adapter uses its real planModelPreflight and collectDeviceInputs.
// Bounded checks above stay as the fallback if that import ever fails.
export async function preflightWithModel(env = {}) {
  try {
    const r = await import('./model-preflight.mjs');
    const facts = await r.collectDeviceInputs();
    const modelBytes = Number.isFinite(env.onnxBytes) ? env.onnxBytes
      : Math.round((env.modelMB || 101) * 1048576);
    const plan = r.planModelPreflight({ ...facts, kind: 'pinned', modelBytes,
      cachedBytes: env.cached ? modelBytes : 0,
      safeMode: Boolean(typeof window !== 'undefined' && window.__zerefSafeMode) });
    const level = plan.allowed ? (plan.status === 'tight' ? 'careful' : 'ready') : 'safe';
    return { schema: PREFLIGHT_SCHEMA, level, reasons: [r.preflightText(plan)],
      plan, checks: { cached: Boolean(env.cached) }, safeModeHref: '?safe=1' };
  } catch (e) { return preflightDevice(env); }
}
